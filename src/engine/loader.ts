/**
 * Loads one guide bundle from guides/<guideId>/: parts.json, model.glb (meshopt-compressed unique
 * geometry) and _report.json. Reports byte progress for the model and returns its geometries keyed
 * by geometry key, each with the matrix of the GLB node that held it.
 */
import { Matrix4, type BufferGeometry, type Material, type Mesh, type Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { PartsFile, ReportFile } from '../schema/parts';
import { classifyAnswer, guideUrl, isPrivateAnswer } from './bundleFiles';
import { partsFileProblem } from './partsCheck';
import { usableReport } from './reportCheck';

export interface LoadedGeometry {
  geometry: BufferGeometry;
  /** Matrix of the GLB node (identity today; a quantising converter would put its scale here). */
  nodeMatrix: Matrix4;
}

/**
 * What became of the bundle's _report.json:
 *   ok          it was read and every check in it can be shown
 *   missing     the guide was published without one
 *   unreadable  one was there, but it could not be downloaded or cannot be used
 */
export type ReportState = 'ok' | 'missing' | 'unreadable';

export interface LoadedBundle {
  parts: PartsFile;
  /** Null unless `reportState` is "ok". */
  report: ReportFile | null;
  reportState: ReportState;
  geometries: Map<string, LoadedGeometry>;
  glbBytes: number;
  /** The guide is kept on this computer only: the dev server said so (see bundleFiles.ts). */
  privateHere: boolean;
}

export type Progress = { loaded: number; total: number };

/**
 * Why a bundle could not be opened:
 *   missing      there is no such guide at this address
 *   unreachable  the guide may well exist, but it could not be downloaded (no connection, server error)
 *   invalid      the files arrived but the viewer cannot use them
 */
export type BundleErrorKind = 'missing' | 'unreachable' | 'invalid';

export class BundleError extends Error {
  constructor(
    readonly kind: BundleErrorKind,
    readonly guideId: string,
    /** Every address that was asked for, in order. */
    readonly tried: string[],
    message: string,
  ) {
    super(message);
    this.name = 'BundleError';
  }
}

const GLB_MAGIC = 0x46546c67; // "glTF"
const GUIDE_ID = /^[a-z0-9][a-z0-9-]*$/; // the converter's own rule for --id

// (These two live in bundleFiles.ts, which does not bring three.js with it; they are handed on from here as before.)
export { classifyAnswer, guideUrl };

type Fetched = { state: 'ok'; response: Response } | { state: 'missing' } | { state: 'unreachable'; why: string };

async function fetchFile(url: string, signal: AbortSignal): Promise<Fetched> {
  let response: Response;
  try {
    response = await fetch(url, { signal });
  } catch (error) {
    if (signal.aborted) throw error;
    return { state: 'unreachable', why: 'The connection dropped or the site did not answer.' };
  }
  const state = classifyAnswer(response.status, response.headers.get('content-type'));
  if (state === 'ok') return { state, response };
  if (state === 'missing') return { state };
  return { state, why: `The site answered with an error (code ${response.status}).` };
}

async function readBytes(response: Response, expected: number, onProgress: (p: Progress) => void): Promise<Uint8Array> {
  const total = expected || Number(response.headers.get('content-length')) || 0;
  if (!response.body) {
    const all = new Uint8Array(await response.arrayBuffer());
    onProgress({ loaded: all.byteLength, total: all.byteLength });
    return all;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    onProgress({ loaded, total: Math.max(total, loaded) });
  }
  const all = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    all.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return all;
}

function firstMesh(object: Object3D): Mesh | null {
  let found: Mesh | null = null;
  object.traverse((child) => {
    if (!found && (child as Mesh).isMesh) found = child as Mesh;
  });
  return found;
}

async function parseGeometries(bytes: Uint8Array): Promise<Map<string, LoadedGeometry>> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const gltf = await loader.parseAsync(buffer, '');
  gltf.scene.updateMatrixWorld(true);

  // Read names from the file itself: the loader renames objects to keep its own names unique.
  const nodes = (gltf.parser.json as { nodes?: { name?: string; mesh?: number }[] }).nodes ?? [];
  const geometries = new Map<string, LoadedGeometry>();
  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index];
    if (!node || node.mesh === undefined || !node.name) continue;
    const object = (await gltf.parser.getDependency('node', index)) as Object3D;
    const mesh = firstMesh(object);
    if (!mesh) continue;
    geometries.set(node.name, { geometry: mesh.geometry, nodeMatrix: new Matrix4().copy(mesh.matrixWorld) });
  }
  // Only the geometry is kept; the placeholder materials the loader made are never drawn.
  gltf.scene.traverse((child) => {
    const material = (child as Mesh).material as Material | Material[] | undefined;
    for (const one of Array.isArray(material) ? material : material ? [material] : []) one.dispose();
  });
  return geometries;
}

/** A download that stops half way is a connection problem, not a damaged file. */
async function download<T>(what: string, read: () => Promise<T>, signal: AbortSignal, fail: (kind: BundleErrorKind, message: string) => BundleError): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (signal.aborted) throw error;
    throw fail('unreachable', `The ${what} for this guide stopped downloading part of the way through.`);
  }
}

/** Fetches and checks parts.json, the first file of a bundle. Throws BundleError as loadBundle does. */
async function readPartsList(guideId: string, signal: AbortSignal): Promise<{ file: PartsFile; privateHere: boolean }> {
  const partsUrl = guideUrl(guideId, 'parts.json');
  // Guide names are folder names; anything else cannot exist and must not be turned into a path.
  if (!GUIDE_ID.test(guideId)) {
    throw new BundleError('missing', guideId, [], `"${guideId}" is not a guide name. Guide names use lower-case letters, digits and dashes only.`);
  }
  const fail = (kind: BundleErrorKind, message: string) => new BundleError(kind, guideId, [partsUrl], message);
  const partsAnswer = await fetchFile(partsUrl, signal);
  if (partsAnswer.state === 'missing') throw fail('missing', `There is no guide called "${guideId}" here.`);
  if (partsAnswer.state === 'unreachable') throw fail('unreachable', `The parts list for this guide could not be downloaded. ${partsAnswer.why}`);
  const partsText = await download('parts list', () => partsAnswer.response.text(), signal, fail);
  let parts: unknown;
  try {
    parts = JSON.parse(partsText);
  } catch {
    throw fail('invalid', 'The parts list for this guide is damaged: it cannot be read as a parts list. The guide needs converting again.');
  }
  const problem = partsFileProblem(parts);
  if (problem) throw fail('invalid', `The parts list for this guide ${problem}. The guide needs converting again.`);
  return { file: parts as PartsFile, privateHere: isPrivateAnswer(partsAnswer.response.headers) };
}

/**
 * The parts list of a guide alone, checked exactly as loadBundle checks it, with no model: for the
 * print page in a browser that cannot draw 3D, whose words need the names and not the shapes.
 */
export async function loadPartsList(guideId: string, signal: AbortSignal): Promise<{ parts: PartsFile; privateHere: boolean }> {
  const { file, privateHere } = await readPartsList(guideId, signal);
  return { parts: file, privateHere };
}

export async function loadBundle(guideId: string, onProgress: (p: Progress) => void, signal: AbortSignal): Promise<LoadedBundle> {
  const partsUrl = guideUrl(guideId, 'parts.json');
  const modelUrl = guideUrl(guideId, 'model.glb');
  const reportUrl = guideUrl(guideId, '_report.json');
  const { file, privateHere } = await readPartsList(guideId, signal);
  const tried = [partsUrl];
  const fail = (kind: BundleErrorKind, message: string) => new BundleError(kind, guideId, [...tried], message);
  onProgress({ loaded: 0, total: file.totals.glbBytes });

  tried.push(modelUrl);
  const modelAnswer = await fetchFile(modelUrl, signal);
  if (modelAnswer.state === 'missing') throw fail('invalid', 'The parts list for this guide was found, but its 3D model file is missing. The guide needs publishing again.');
  if (modelAnswer.state === 'unreachable') throw fail('unreachable', `The 3D model file for this guide could not be downloaded. ${modelAnswer.why}`);
  const bytes = await download('3D model file', () => readBytes(modelAnswer.response, file.totals.glbBytes, onProgress), signal, fail);
  if (bytes.byteLength < 12 || new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0, true) !== GLB_MAGIC) {
    throw fail('invalid', 'The 3D model file for this guide is damaged or is not a model file.');
  }

  let geometries: Map<string, LoadedGeometry>;
  try {
    geometries = await parseGeometries(bytes);
  } catch (error) {
    throw fail('invalid', `The 3D model file for this guide could not be read (${(error as Error).message}).`);
  }
  const disposeGeometries = () => {
    for (const loaded of geometries.values()) loaded.geometry.dispose();
  };
  const absent = file.parts.filter((part) => !geometries.has(part.g));
  if (absent.length) {
    disposeGeometries();
    throw fail('invalid', `The 3D model file does not match the parts list: ${absent.length} of ${file.parts.length} parts have no shape in it. Convert the guide again.`);
  }

  // The report only feeds the "Model check" section, so a guide still opens without it, and a
  // report with an entry the page could not show is not used at all.
  let report: ReportFile | null = null;
  let reportState: ReportState = 'unreadable';
  try {
    const reportAnswer = await fetchFile(reportUrl, signal);
    if (reportAnswer.state === 'missing') reportState = 'missing';
    else if (reportAnswer.state === 'ok') {
      report = usableReport(await reportAnswer.response.json());
      if (report) reportState = 'ok';
    }
  } catch (error) {
    if (signal.aborted) {
      disposeGeometries();
      throw error;
    }
    report = null;
    reportState = 'unreadable';
  }

  return { parts: file, report, reportState, geometries, glbBytes: bytes.byteLength, privateHere };
}
