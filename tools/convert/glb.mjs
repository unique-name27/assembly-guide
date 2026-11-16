// Writes and reads model.glb: one mesh per geometry, each on its own node named after the
// geometry key, all directly under one scene. No assembly tree, no materials; placement and
// colour live in parts.json.
//
// Compression: EXT_meshopt_compression in FILTER mode. POSITION stays float32 and node matrices
// stay identity, so a viewer can use PartEntry.m as it is. NORMAL is stored as 8-bit octahedral,
// which needs KHR_mesh_quantization. A loader must support both extensions (three.js does, once
// GLTFLoader.setMeshoptDecoder is called).

import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

async function createIO() {
  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;
  return new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
}

/**
 * @param {{ key: string, positions: Float32Array, normals: Float32Array, indices: Uint32Array }[]} geometries
 * @returns {Promise<Uint8Array>} the GLB file contents
 */
export async function encodeGlb(geometries) {
  const doc = new Document();
  doc.getRoot().getAsset().generator = 'assembly-guide tools/convert/pack.mjs';
  const buffer = doc.createBuffer();
  const scene = doc.createScene('geometry');
  for (const geo of geometries) {
    const vertexCount = geo.positions.length / 3;
    const indices = vertexCount > 65535 ? geo.indices : Uint16Array.from(geo.indices);
    const primitive = doc
      .createPrimitive()
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(geo.positions).setBuffer(buffer))
      .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(geo.normals).setBuffer(buffer))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(indices).setBuffer(buffer));
    const mesh = doc.createMesh(geo.key).addPrimitive(primitive);
    scene.addChild(doc.createNode(geo.key).setMesh(mesh));
  }
  doc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  // The octahedral filter stores NORMAL as normalised bytes, which glTF only allows with this.
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  const io = await createIO();
  return io.writeBinary(doc);
}

/**
 * Decodes a GLB written by encodeGlb back into plain arrays, with each node's matrix applied
 * (so the result is what a viewer would draw before PartEntry.m).
 * @returns {Promise<{ geometries: Map<string, { positions: Float32Array, normals: Float32Array, indices: Uint32Array }>, identityNodes: boolean, extensionsRequired: string[] }>}
 */
export async function decodeGlb(bytes) {
  const io = await createIO();
  const doc = await io.readBinary(bytes);
  const geometries = new Map();
  let identityNodes = true;
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const m = node.getMatrix(); // column-major 4x4
    const isIdentity = m.every((v, i) => Math.abs(v - (i % 5 === 0 ? 1 : 0)) < 1e-12);
    if (!isIdentity) identityNodes = false;
    const [primitive] = mesh.listPrimitives();
    const positionAccessor = primitive.getAttribute('POSITION');
    const normalAccessor = primitive.getAttribute('NORMAL');
    const count = positionAccessor.getCount();
    const positions = new Float32Array(count * 3);
    const normals = new Float32Array(count * 3);
    const p = [0, 0, 0];
    const n = [0, 0, 0];
    for (let v = 0; v < count; v++) {
      positionAccessor.getElement(v, p); // getElement undoes integer normalisation, getArray would not
      normalAccessor.getElement(v, n);
      for (let k = 0; k < 3; k++) {
        positions[v * 3 + k] = isIdentity ? p[k] : m[k] * p[0] + m[4 + k] * p[1] + m[8 + k] * p[2] + m[12 + k];
        normals[v * 3 + k] = isIdentity ? n[k] : m[k] * n[0] + m[4 + k] * n[1] + m[8 + k] * n[2];
      }
      const length = Math.hypot(normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2]) || 1;
      for (let k = 0; k < 3; k++) normals[v * 3 + k] /= length;
    }
    geometries.set(node.getName(), { positions, normals, indices: Uint32Array.from(primitive.getIndices().getArray()) });
  }
  const extensionsRequired = doc
    .getRoot()
    .listExtensionsRequired()
    .map((ext) => ext.extensionName);
  return { geometries, identityNodes, extensionsRequired };
}
