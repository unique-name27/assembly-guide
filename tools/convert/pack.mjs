// Packer: turns the STEP reader's raw output (<cacheDir>/raw/) into a guide bundle:
// model.glb + parts.json + _report.json, as specified in src/schema/parts.ts.
//
// Usage:  node tools/convert/pack.mjs <cacheDir> <outDir> --id <guideId> [--up +Z] [--front -Y]
//                                    [--hints <file>] [--max-seconds N]
//
// --hints names a small JSON file that says which parts are the base and which move as one piece
// (format: top of explode.mjs). --max-seconds is the time the blow-up analysis may take (600 when
// not given); when it runs out the guide is still written, with every part left in place.
//
// What a consumer of the bundle can rely on:
//  - model.glb holds one node per geometry, named with the geometry key, with an IDENTITY matrix.
//    Draw a part by placing geometry `PartEntry.g` with matrix `PartEntry.m` (if a node matrix
//    were ever not identity, the placement would be PartEntry.m · nodeMatrix).
//  - POSITION is float32 in millimetres; NORMAL is 8-bit octahedral. The file needs
//    EXT_meshopt_compression and KHR_mesh_quantization.
//  - totals.tris / totals.verts count what is DRAWN (each geometry times the parts that use it).
//  - PartEntry.bbox is the box around the part's own vertices after placing them with `m`, and
//    PartsFile.bbox is the box around all of those. Neither is the geometry box moved by `m`,
//    which is too big for any part that is turned at an angle.
//  - Part shapes that are identical triangle for triangle share one geometry, even when the CAD
//    file lists them as different products.
//  - Every part carries `explode`: which way it leaves the assembly, in which layer, and how far
//    it travels when the model is blown apart. How that is decided is written up in explode.mjs.
//    The one exception: when the analysis ran out of time (or broke), no part carries `explode`
//    and the report says so in EXPLODE_FALLBACK.
//  - Every fastener's `explode` says whether it has a host (`host`: the id of the part it rides
//    with, or null); no other part carries that key. For a fastener with a host, its own travel
//    less the host's is the move that takes it clear of its hole, along its own axis.
//
// A run whose report says FAIL never replaces a guide that is already there: model.glb, parts.json
// and _report.json are left exactly as they were and the failing report goes to
// _report.failed.json instead. A run that does not fail removes a stale _report.failed.json and
// says so. A file with no parts at all fails, so it can never replace a guide either.
// A run that is stopped (closed, killed, the computer turned off) never leaves a finished-looking
// guide that is not one: see writeBundle and its mark, _writing.json.

import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { classify } from './classify.mjs';
import { parseArgs } from './cli_args.mjs';
import { colourHex } from './colour.mjs';
import { EXPLODE, explodeAnalysis, resolveHints } from './explode.mjs';
import { meshHash, readProto, reorderForCompression, simplifyToCap, snapPositions, triangleCap, weld } from './geometry.mjs';
import { encodeGlb } from './glb.mjs';
import { hintsLine, loadHints } from './hints.mjs';
import { assignIds, duplicateIds, unnamedSlugger } from './ids.mjs';
import { boxDiagonal, boxOfPositions, det3, emptyBox, roundAll, roundBox, unionBox } from './matrix.mjs';
import { bakeMirrorMatrix, mirrorGeometryX, mirroredKey } from './mirror.mjs';
import { recognisePartNumber } from './partnumber.mjs';
import { buildReport, formatReport } from './report.mjs';

export const PACKER = 'pack@5';
export const UP_VALUES = ['+Z', '+Y'];
export const FRONT_VALUES = ['-Y', '+Y', '-X', '+X', '-Z', '+Z'];
export const BUNDLE_FILES = ['model.glb', 'parts.json', '_report.json'];
export const FAILED_REPORT = '_report.failed.json';
/** Lies in the output folder only while the bundle files are being swapped in (see writeBundle). */
export const WRITING_MARK = '_writing.json';
const WRITING_NOTE = 'A conversion was writing this guide. If this file is still here, it was stopped part of the way through: the files beside it may be a mix of old and new. Run the conversion again.';
const GUIDE_ID = /^[a-z0-9][a-z0-9-]*$/;

/**
 * The front used when --front is not given. With Z up (most CAD) a person faces the product
 * looking along +Y, so its front points to -Y; with Y up the usual convention is a front on +Z.
 */
export function defaultFront(up) {
  return up === '+Y' ? '+Z' : '-Y';
}

export function checkOptions({ id, up, front }) {
  if (!GUIDE_ID.test(id ?? '')) throw new Error(`--id must be lower-case letters, digits and dashes (got "${id}")`);
  if (!UP_VALUES.includes(up)) throw new Error(`--up must be one of ${UP_VALUES.join(', ')} (got "${up}")`);
  if (!FRONT_VALUES.includes(front)) throw new Error(`--front must be one of ${FRONT_VALUES.join(', ')} (got "${front}")`);
  if (front[1] === up[1]) {
    const sideways = FRONT_VALUES.filter((value) => value[1] !== up[1]);
    throw new Error(`--front ${front} points along the up direction (--up ${up}), so the model would have no front. Pick a sideways direction instead: ${sideways.join(', ')}.`);
  }
}

/**
 * One line for the terminal: which way is up, which side is the front, and how to change the front.
 * Which side is the front cannot be worked out from the shapes, so the person has to look.
 * @param {{ up: string, front: string }} settings  after withDefaults
 * @param {{ up?: string, front?: string }} given    the options as typed
 */
export function directionLine({ up, front }, given = {}) {
  const sideways = FRONT_VALUES.filter((value) => value[1] !== up[1]);
  const byDefault = (key) => (given[key] === undefined ? ' (the default)' : '');
  return `Up is ${up}${byDefault('up')} and the front faces ${front}${byDefault('front')}. The FRONT label on the floor of the viewer goes on that side. If it is on the wrong side, convert again with --front and one of ${sideways.join(', ')}.`;
}

/** Fills in the defaults for options that were left out: up +Z, and the front that goes with the up axis. */
export function withDefaults({ id, up, front }) {
  const resolvedUp = up ?? '+Z';
  return { id, up: resolvedUp, front: front ?? defaultFront(resolvedUp) };
}

/**
 * Loads every finished part shape: snapped and welded. Keyed by proto key.
 * Protos whose meshes are identical share ONE record (and so one geometry in model.glb); the
 * record keeps the key of the first proto that had that mesh.
 */
function loadShapes(tree, rawDir) {
  const shapes = new Map();
  const byMesh = new Map();
  for (const proto of tree.protos) {
    if (!/^p\d{4,}$/.test(proto.key)) throw new Error(`Unexpected proto key "${proto.key}" in tree.json`);
    const raw = readProto(join(rawDir, proto.file));
    const positions = snapPositions(raw.positions);
    const geometry = weld({ positions, normals: raw.normals, indices: raw.indices });
    const fingerprint = geometry.indices.length ? meshHash(geometry) : null;
    const twin = fingerprint === null ? undefined : byMesh.get(fingerprint);
    if (twin) {
      twin.protos.push(proto.key);
      shapes.set(proto.key, twin);
      continue;
    }
    const shape = {
      g: `g${proto.key.slice(1)}`,
      name: proto.productName,
      protos: [proto.key],
      trisOriginal: raw.indices.length / 3,
      trisWelded: geometry.indices.length / 3,
      geometry,
      bbox: boxOfPositions(geometry.positions),
      cap: 0,
    };
    if (fingerprint !== null) byMesh.set(fingerprint, shape);
    shapes.set(proto.key, shape);
  }
  return shapes;
}

/** What went wrong while meshing a part shape, or null when every face came through. */
function meshFault(proto) {
  const mesh = proto?.mesh;
  if (!mesh || (!mesh.error && !(mesh.skippedFaces > 0))) return null;
  return { faces: mesh.faces ?? 0, skippedFaces: mesh.skippedFaces ?? 0, error: mesh.error ?? null };
}

/** parts.json with one geometry, group or part per line: readable and friendly to diffs. */
function partsJson(file) {
  const rows = (list) => (list.length ? `[\n${list.map((entry) => `    ${JSON.stringify(entry)}`).join(',\n')}\n  ]` : '[]');
  const lines = Object.entries(file).map(([key, value]) =>
    ['geos', 'groups', 'parts'].includes(key) ? `  ${JSON.stringify(key)}: ${rows(value)}` : `  ${JSON.stringify(key)}: ${JSON.stringify(value)}`,
  );
  return `{\n${lines.join(',\n')}\n}\n`;
}

/**
 * Writes the three bundle files so that a run stopped half-way never leaves anything that looks
 * like a finished guide: each file is written whole under "<name>.tmp" first (the guide already
 * there is untouched meanwhile), then _writing.json is put down, then the three are swapped in,
 * then _writing.json is removed. A run stopped during the swap leaves _writing.json beside a mix
 * of old and new files; every tool that reads a bundle refuses a folder that holds it, and the
 * next conversion writes the bundle again and removes it.
 *
 * `rename` is there for the tests, which stop it part of the way through.
 * @returns {{ interruptedBefore: boolean }} whether an earlier run had been stopped while writing here.
 */
export function writeBundle(outDir, contents, { rename = renameSync } = {}) {
  const marker = join(outDir, WRITING_MARK);
  const interruptedBefore = existsSync(marker);
  for (const name of BUNDLE_FILES) writeFileSync(join(outDir, `${name}.tmp`), contents[name]);
  writeFileSync(marker, `${JSON.stringify({ note: WRITING_NOTE }, null, 2)}\n`);
  for (const name of BUNDLE_FILES) rename(join(outDir, `${name}.tmp`), join(outDir, name));
  rmSync(marker, { force: true });
  return { interruptedBefore };
}

/**
 * The time the blow-up analysis may take. --max-seconds is mainly the limit on one run's meshing,
 * which a later run carries on from; the blow-up cannot be carried on, so a small limit would leave
 * it out of a guide that is otherwise finished. It therefore never gets less than the usual 600
 * seconds; a larger --max-seconds gives it more.
 */
export function blowUpSeconds(maxSeconds) {
  return maxSeconds === undefined || !(maxSeconds > EXPLODE.maxSeconds) ? EXPLODE.maxSeconds : maxSeconds;
}

/** What an output folder holds: no guide, a finished guide, or one a stopped run was writing. */
export function bundleState(dir) {
  if (existsSync(join(dir, WRITING_MARK))) return 'interrupted';
  return BUNDLE_FILES.every((name) => existsSync(join(dir, name))) ? 'complete' : BUNDLE_FILES.some((name) => existsSync(join(dir, name))) ? 'partial' : 'none';
}

/** The plain sentence every tool gives for a folder that holds _writing.json. */
export function interruptedSentence(where) {
  return `The guide in ${where} is not complete: a conversion was stopped while it was writing the files (${WRITING_MARK} is there). Run the conversion again; it writes the guide again and removes that file.`;
}

/**
 * @param {{ rawDir: string, outDir: string, id: string, up?: string, front?: string,
 *           hints?: { base: string[], units: (string | string[])[] } | null, hintsFile?: string | null, maxSeconds?: number }} options
 *   hints: the parsed hints file (hints.mjs), hintsFile: its path, for the report; maxSeconds: the
 *   time the blow-up analysis may take.
 * @returns {Promise<{ parts: object, report: object, written: boolean, kept: string[], removedFailedReport: boolean, seconds: { load: number, simplify: number, explode: number, encode: number } }>}
 *   the PartsFile and ReportFile that were built and how long each stage took. `written` is false
 *   when the report failed: then nothing in the bundle was touched, `kept` lists the bundle files
 *   that were already there, and the report is in <outDir>/_report.failed.json.
 *   `removedFailedReport` is true when a good run cleared away the report of an earlier failed one.
 */
export async function pack({ rawDir, outDir, id, up = '+Z', front = defaultFront(up), hints = null, hintsFile = null, maxSeconds = EXPLODE.maxSeconds }) {
  checkOptions({ id, up, front });
  const tree = JSON.parse(readFileSync(join(rawDir, 'tree.json'), 'utf8'));
  await MeshoptSimplifier.ready;
  await MeshoptEncoder.ready;

  const clock = [performance.now()];
  const shapes = loadShapes(tree, rawDir);
  clock.push(performance.now());
  const protoOf = new Map(tree.protos.map((proto) => [proto.key, proto]));
  const hasTriangles = (shape) => shape && shape.geometry.indices.length > 0;
  const partNodes = tree.nodes.filter((node) => node.kind === 'part');

  // The triangle cap depends on how big a shape is next to the whole assembly, so measure that
  // first, from the placed vertices themselves. How often a shape is used helps to class it.
  let assemblyBox = emptyBox();
  const usesOfShape = new Map();
  for (const node of partNodes) {
    const shape = shapes.get(node.proto);
    if (!hasTriangles(shape)) continue;
    assemblyBox = unionBox(assemblyBox, boxOfPositions(shape.geometry.positions, node.world));
    usesOfShape.set(shape, (usesOfShape.get(shape) ?? 0) + 1);
  }
  const assemblyDiagonal = Number.isFinite(assemblyBox[0][0]) ? boxDiagonal(assemblyBox) : 0;

  for (const shape of new Set(shapes.values())) {
    if (!hasTriangles(shape)) continue;
    shape.cap = triangleCap(boxDiagonal(shape.bbox), assemblyDiagonal);
    shape.geometry = reorderForCompression(simplifyToCap(shape.geometry, shape.cap, MeshoptSimplifier), MeshoptEncoder);
    shape.bbox = boxOfPositions(shape.geometry.positions);
  }
  clock.push(performance.now());

  // A geometry is written once per handedness actually used: "g0002" and/or "g0002m".
  const variants = new Map();
  const variantFor = (shape, mirrored) => {
    const key = mirrored ? mirroredKey(shape.g) : shape.g;
    if (!variants.has(key)) {
      const geometry = mirrored ? mirrorGeometryX(shape.geometry) : shape.geometry;
      variants.set(key, { key, shape, geometry, bbox: roundBox(boxOfPositions(geometry.positions), 3), uses: 0 });
    }
    return variants.get(key);
  };

  const childCount = new Map();
  for (const node of tree.nodes) if (node.parent >= 0) childCount.set(node.parent, (childCount.get(node.parent) ?? 0) + 1);

  const ids = assignIds(tree.nodes, unnamedSlugger(tree.protos));
  const groups = [];
  const parts = [];
  const pendingIds = []; // shape not read yet (the run ran out of time)
  const emptyIds = []; // the CAD file gives the part no surfaces at all
  const notMeshedIds = []; // the part has surfaces but the converter could not mesh any of them
  const holedIds = []; // the part is in the bundle, with some faces missing
  const emptyGroupIds = [];
  const faultyShapes = new Map(); // proto key -> what went wrong, for the report
  for (const node of tree.nodes) {
    const nodeId = ids[node.idx];
    const parent = node.parent < 0 ? null : ids[node.parent];
    if (node.kind === 'assembly') {
      groups.push({ id: nodeId, name: node.productName, inst: node.instanceName, parent });
      if (!childCount.get(node.idx)) emptyGroupIds.push(nodeId);
      continue;
    }
    const shape = shapes.get(node.proto);
    if (!shape) {
      pendingIds.push(nodeId);
      continue;
    }
    const proto = protoOf.get(node.proto);
    const fault = meshFault(proto);
    if (fault) faultyShapes.set(node.proto, { name: proto.productName, ...fault });
    if (!hasTriangles(shape)) {
      (fault ? notMeshedIds : emptyIds).push(nodeId);
      continue;
    }
    if (fault) holedIds.push(nodeId);
    const mirrored = det3(node.world) < 0;
    const variant = variantFor(shape, mirrored);
    variant.uses += 1;
    const m = roundAll(mirrored ? bakeMirrorMatrix(node.world) : node.world, 6);
    if (!(det3(m) > 0)) throw new Error(`Part ${nodeId} has a placement that flattens it to nothing (determinant ${det3(m)})`);
    // The reader resolves a colour for each occurrence; a tree without that falls back to the shape's.
    const colour = 'colour' in node ? node.colour : proto.colour;
    parts.push({
      id: nodeId,
      name: node.productName,
      inst: node.instanceName,
      pn: recognisePartNumber(node.productName),
      parent,
      g: variant.key,
      m,
      colour: colourHex(colour),
      class: classify({ name: node.productName, inst: node.instanceName, diagonal: boxDiagonal(variant.bbox), uses: usesOfShape.get(shape) }),
      // The box of the vertices where `m` puts them, not the geometry's box moved by `m`.
      bbox: roundBox(boxOfPositions(variant.geometry.positions, m), 3),
      mirrored,
    });
  }

  // The blow-up: direction, layer and distance for every part, from the meshes as they are written.
  clock.push(performance.now());
  let blowUp;
  try {
    blowUp = explodeAnalysis({ parts, groups, geometries: new Map([...variants].map(([key, variant]) => [key, variant.geometry])), up, hints, maxSeconds });
    for (const part of parts) part.explode = blowUp.byId.get(part.id);
  } catch (error) {
    // A fault here, or running out of time, must not cost the whole conversion: the guide still
    // works with every part left in place (the viewer does that for a part without `explode`),
    // and the report says so.
    blowUp = { info: error.code === 'EXPLODE_TIMEOUT' ? { timedOut: true, maxSeconds } : { error: error.message } };
  }
  // What the hints say is checked against the parts here as well, so that a wrong id is reported
  // even when the analysis itself did not finish.
  const hinted = resolveHints(parts, groups, hints);
  clock.push(performance.now());

  const geoList = [...variants.values()].sort((a, b) => a.key.localeCompare(b.key, 'en', { numeric: true }));
  const glb = await encodeGlb(geoList.map((v) => ({ key: v.key, ...v.geometry })));
  clock.push(performance.now());

  const geos = geoList.map((v) => ({ g: v.key, tris: v.geometry.indices.length / 3, verts: v.geometry.positions.length / 3, bbox: v.bbox }));
  const usesOf = new Map(geoList.map((v) => [v.key, v.uses]));
  const partsFile = {
    v: 1,
    id,
    units: 'mm',
    up,
    front,
    source: { ...tree.source, converter: `${tree.source.converter}+${PACKER}` },
    bbox: parts.length ? roundBox(parts.map((p) => p.bbox).reduce(unionBox), 3) : [[0, 0, 0], [0, 0, 0]],
    totals: {
      parts: parts.length,
      groups: groups.length,
      geos: geos.length,
      tris: geos.reduce((sum, g) => sum + g.tris * usesOf.get(g.g), 0),
      verts: geos.reduce((sum, g) => sum + g.verts * usesOf.get(g.g), 0),
      glbBytes: glb.byteLength,
    },
    geos,
    groups,
    parts,
  };

  const report = buildReport({
    id,
    complete: tree.complete === true,
    shapes: { done: tree.protos.length, total: tree.progress?.protosTotal ?? new Set(partNodes.map((n) => n.proto)).size },
    pendingIds,
    emptyIds,
    notMeshedIds,
    holedIds,
    faultyShapes: [...faultyShapes.values()],
    emptyGroupIds,
    assemblyDiagonal: parts.length ? boxDiagonal(partsFile.bbox) : 0,
    assemblySize: parts.length ? partsFile.bbox[1].map((max, k) => max - partsFile.bbox[0][k]) : null,
    parts,
    geos: geoList.map((v) => ({
      g: v.key,
      shape: v.shape.g,
      name: v.shape.name,
      tris: v.geometry.indices.length / 3,
      uses: v.uses,
      trisOriginal: v.shape.trisOriginal,
      trisWelded: v.shape.trisWelded,
      cap: v.shape.cap,
    })),
    duplicateIds: duplicateIds(ids),
    glbBytes: glb.byteLength,
    explode: blowUp.info,
    up,
    groupIds: groups.map((group) => group.id),
    subAssemblies: groups.filter((group) => group.parent !== null).length,
    hints: { used: hints !== null, file: hintsFile === null ? null : basename(hintsFile), baseParts: hinted.baseIds.size, units: hinted.units, unknownIds: hinted.unknownIds, problems: hinted.problems },
  });

  const seconds = (from, to) => (clock[to] - clock[from]) / 1000;
  const timings = { load: seconds(0, 1), simplify: seconds(1, 2), explode: seconds(3, 4), encode: seconds(4, 5) };
  const reportText = `${JSON.stringify(report, null, 2)}\n`;
  mkdirSync(outDir, { recursive: true });
  // Half-written copies left by a run that was stopped while writing them: never a finished file.
  for (const name of BUNDLE_FILES) rmSync(join(outDir, `${name}.tmp`), { force: true });
  if (report.result === 'fail') {
    // A failed run must never replace a guide that works: leave the bundle alone.
    writeFileSync(join(outDir, FAILED_REPORT), reportText);
    const kept = BUNDLE_FILES.filter((name) => existsSync(join(outDir, name)));
    return { parts: partsFile, report, written: false, kept, removedFailedReport: false, interrupted: existsSync(join(outDir, WRITING_MARK)), seconds: timings };
  }
  const { interruptedBefore } = writeBundle(outDir, { 'model.glb': glb, 'parts.json': partsJson(partsFile), '_report.json': reportText });
  const removedFailedReport = existsSync(join(outDir, FAILED_REPORT));
  rmSync(join(outDir, FAILED_REPORT), { force: true });
  return { parts: partsFile, report, written: true, kept: [], removedFailedReport, interruptedBefore, seconds: timings };
}

/** How far the reader got, from the tree.json it writes at the end of every run: { done, total }, or null. */
export function readProgress(cacheDir) {
  try {
    const tree = JSON.parse(readFileSync(join(cacheDir, 'raw', 'tree.json'), 'utf8'));
    const { protosDone, protosTotal } = tree.progress ?? {};
    return Number.isInteger(protosDone) && Number.isInteger(protosTotal) ? { done: protosDone, total: protosTotal } : null;
  } catch {
    return null;
  }
}

/** What the command says when --max-seconds ran out while the part shapes were being meshed. */
export function notFinishedLine(progress, maxSeconds) {
  const limit = maxSeconds === undefined ? 'The time limit' : `The time limit (--max-seconds ${maxSeconds})`;
  const howFar = progress ? `${progress.done} of ${progress.total} part shapes are turned into triangles so far, and they are kept` : 'The part shapes turned into triangles so far are kept';
  return `Not finished yet. ${limit} ran out. ${howFar}. Nothing was written to the output folder.`;
}

/** One line saying where the packer's time went. */
export function packTimeLine(seconds) {
  return `Packing time: loading and welding ${seconds.load.toFixed(2)}s, simplifying ${seconds.simplify.toFixed(2)}s, working out the blow-up ${seconds.explode.toFixed(2)}s, compressing ${seconds.encode.toFixed(2)}s`;
}

/** What happened to the output folder, in words, for the terminal. `where` is how to name the folder. */
export function outcomeLines({ written, kept, removedFailedReport, interruptedBefore = false, interrupted = false }, where) {
  if (written) {
    const lines = [`Wrote model.glb, parts.json and _report.json to ${where}`];
    if (interruptedBefore) lines.push(`An earlier run was stopped while it was writing these files. They have now been written whole, and ${join(where, WRITING_MARK)} is gone.`);
    if (removedFailedReport) lines.push(`Removed ${join(where, FAILED_REPORT)}: it was left by an earlier run that failed, and this run did not fail.`);
    return lines;
  }
  const lines = [
    interrupted
      ? `The checks failed, so nothing was written. ${interruptedSentence(where)}`
      : kept.length
        ? `The checks failed, so the guide already in ${where} was left exactly as it was (${kept.join(', ')} not touched).`
        : `The checks failed, so no guide was written to ${where}.`,
  ];
  lines.push(`The failing report is in ${join(where, FAILED_REPORT)}. Fix the problems listed above and convert again.`);
  return lines;
}

async function main() {
  const { positionals, options } = parseArgs(process.argv.slice(2), ['id', 'up', 'front', 'hints', 'max-seconds']);
  const maxSeconds = options['max-seconds'];
  if (positionals.length !== 2 || !options.id || (maxSeconds !== undefined && !(Number(maxSeconds) >= 0))) {
    console.error('Usage: node tools/convert/pack.mjs <cacheDir> <outDir> --id <guideId> [--up +Z] [--front -Y] [--hints <file>] [--max-seconds N]');
    process.exit(2);
  }
  const outDir = resolve(positionals[1]);
  const hinted = loadHints({ option: options.hints });
  console.log(hintsLine(hinted));
  const result = await pack({
    rawDir: join(resolve(positionals[0]), 'raw'),
    outDir,
    ...withDefaults(options),
    hints: hinted.hints,
    hintsFile: hinted.path,
    ...(maxSeconds === undefined ? {} : { maxSeconds: Number(maxSeconds) }),
  });
  for (const line of formatReport(result.report)) console.log(line);
  console.log(packTimeLine(result.seconds));
  for (const line of outcomeLines(result, outDir)) console.log(line);
  process.exit(result.report.result === 'fail' ? 1 : 0);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`pack: ${error.message}`);
    process.exit(2);
  });
}
