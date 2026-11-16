// Mesh clean-up for one part shape: read the raw proto file, weld, cap the triangle count.
// A geometry here is { positions: Float32Array, normals: Float32Array, indices: Uint32Array }.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

/** Reads a raw proto .bin (layout documented in ocp_mesh.py). Throws when the file is cut short. */
export function readProto(path) {
  const bytes = readFileSync(path);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const verts = view.getUint32(0, true);
  const tris = view.getUint32(4, true);
  const expected = 8 + verts * 24 + tris * 12;
  if (bytes.byteLength !== expected) {
    throw new Error(`${path}: expected ${expected} bytes for ${verts} vertices and ${tris} triangles, found ${bytes.byteLength}`);
  }
  // Copy out: the file buffer is not guaranteed to be 4-byte aligned.
  const body = bytes.buffer.slice(bytes.byteOffset + 8, bytes.byteOffset + expected);
  return {
    positions: new Float32Array(body, 0, verts * 3),
    normals: new Float32Array(body, verts * 12, verts * 3),
    indices: new Uint32Array(body, verts * 24, tris * 3),
  };
}

/**
 * Merges vertices whose position AND normal are bit-identical, then drops triangles that have
 * collapsed to a line or point. Vertices on a hard edge keep their different normals, so the
 * edge stays hard. Unused vertices are removed.
 */
export function weld({ positions, normals, indices }) {
  const count = positions.length / 3;
  const posBits = new Uint32Array(positions.buffer, positions.byteOffset, count * 3);
  const nrmBits = new Uint32Array(normals.buffer, normals.byteOffset, count * 3);
  const sameVertex = (a, b) => {
    for (let k = 0; k < 3; k++) {
      if (posBits[a * 3 + k] !== posBits[b * 3 + k] || nrmBits[a * 3 + k] !== nrmBits[b * 3 + k]) return false;
    }
    return true;
  };
  const samePosition = (a, b) =>
    positions[a * 3] === positions[b * 3] &&
    positions[a * 3 + 1] === positions[b * 3 + 1] &&
    positions[a * 3 + 2] === positions[b * 3 + 2];

  // Open-addressing hash table of first-seen vertex indices.
  let tableSize = 16;
  while (tableSize < count * 2) tableSize *= 2;
  const table = new Int32Array(tableSize).fill(-1);
  const canonical = new Uint32Array(count);
  for (let v = 0; v < count; v++) {
    let h = 0x811c9dc5;
    for (let k = 0; k < 3; k++) {
      h = Math.imul(h ^ posBits[v * 3 + k], 0x01000193);
      h = Math.imul(h ^ nrmBits[v * 3 + k], 0x01000193);
    }
    let slot = (h ^ (h >>> 15)) & (tableSize - 1);
    while (table[slot] !== -1 && !sameVertex(table[slot], v)) slot = (slot + 1) & (tableSize - 1);
    if (table[slot] === -1) table[slot] = v;
    canonical[v] = table[slot];
  }

  const kept = [];
  for (let t = 0; t < indices.length; t += 3) {
    const a = canonical[indices[t]];
    const b = canonical[indices[t + 1]];
    const c = canonical[indices[t + 2]];
    if (samePosition(a, b) || samePosition(b, c) || samePosition(a, c)) continue;
    kept.push(a, b, c);
  }
  return compact({ positions, normals, indices: Uint32Array.from(kept) });
}

/** Drops vertices no triangle uses and renumbers the rest in first-use order. */
export function compact({ positions, normals, indices }) {
  const remap = new Int32Array(positions.length / 3).fill(-1);
  const outIndices = new Uint32Array(indices.length);
  let next = 0;
  for (let i = 0; i < indices.length; i++) {
    const v = indices[i];
    if (remap[v] === -1) remap[v] = next++;
    outIndices[i] = remap[v];
  }
  const outPositions = new Float32Array(next * 3);
  const outNormals = new Float32Array(next * 3);
  for (let v = 0; v < remap.length; v++) {
    const to = remap[v];
    if (to === -1) continue;
    for (let k = 0; k < 3; k++) {
      outPositions[to * 3 + k] = positions[v * 3 + k];
      outNormals[to * 3 + k] = normals[v * 3 + k];
    }
  }
  return { positions: outPositions, normals: outNormals, indices: outIndices };
}

/**
 * Fingerprint of a whole mesh: every vertex position, every normal and every triangle, in order.
 * Two part shapes with the same fingerprint are the same geometry and can share one entry in
 * model.glb, whatever the products that use them are called. Positions must already be snapped
 * (snapPositions) so that -0 and 0 cannot tell two equal meshes apart.
 */
export function meshHash({ positions, normals, indices }) {
  const hash = createHash('sha256').update(`${positions.length}:${normals.length}:${indices.length}:`);
  for (const array of [positions, normals, indices]) hash.update(new Uint8Array(array.buffer, array.byteOffset, array.byteLength));
  return hash.digest('hex');
}

/** Parts smaller than this corner to corner get the flat fastener cap. */
export const FASTENER_DIAGONAL_MM = 6;
export const FASTENER_CAP = 150;

/**
 * Triangle allowance for one part shape, scaled by how big it is next to the whole assembly:
 * clamp(round(40000 * (geoDiag / assemblyDiag) ** 1.2), 300, 60000); tiny fasteners get 150.
 */
export function triangleCap(geoDiagonal, assemblyDiagonal) {
  if (geoDiagonal < FASTENER_DIAGONAL_MM) return FASTENER_CAP;
  const share = assemblyDiagonal > 0 ? geoDiagonal / assemblyDiagonal : 1;
  return Math.min(Math.max(Math.round(40000 * share ** 1.2), 300), 60000);
}

/** How far a simplified surface may drift, as a share of the part's size. */
const SIMPLIFY_MAX_ERROR = 0.05;

/**
 * A shape this little over its cap is left exactly as tessellated. Shaving a tenth of the
 * triangles off a screw saves nothing worth having and knocks corners off its round head, which
 * shows when a step zooms in on it.
 */
export const SIMPLIFY_SLACK = 1.25;

/**
 * Reduces the geometry towards `cap` triangles when it is well over (see SIMPLIFY_SLACK), keeping
 * open borders in place.
 * The simplifier stops early rather than exceed SIMPLIFY_MAX_ERROR, so the result can stay above
 * the cap; it is never accepted below half the cap (the original is kept instead).
 * `simplifier` is meshoptimizer's MeshoptSimplifier, already awaited (`await MeshoptSimplifier.ready`).
 */
export function simplifyToCap(geometry, cap, simplifier) {
  const before = geometry.indices.length / 3;
  if (before <= cap * SIMPLIFY_SLACK) return geometry;
  const [indices] = simplifier.simplifyWithAttributes(
    geometry.indices,
    geometry.positions,
    3,
    geometry.normals,
    3,
    [0.5, 0.5, 0.5],
    null,
    cap * 3,
    SIMPLIFY_MAX_ERROR,
    ['LockBorder'],
  );
  if (indices.length / 3 < cap / 2) return geometry;
  return compact({ positions: geometry.positions, normals: geometry.normals, indices });
}

/**
 * Reorders triangles and vertices so the meshopt codec compresses them well and the GPU reads
 * them cache-friendly. Shape and vertex data are unchanged. `encoder` is meshoptimizer's
 * MeshoptEncoder, already awaited.
 */
export function reorderForCompression({ positions, normals, indices }, encoder) {
  if (indices.length === 0) return { positions, normals, indices };
  const outIndices = new Uint32Array(indices);
  const [remap] = encoder.reorderMesh(outIndices, true, true); // rewrites outIndices in place
  const outPositions = new Float32Array(positions.length);
  const outNormals = new Float32Array(normals.length);
  for (let v = 0; v < remap.length; v++) {
    const to = remap[v];
    for (let k = 0; k < 3; k++) {
      outPositions[to * 3 + k] = positions[v * 3 + k];
      outNormals[to * 3 + k] = normals[v * 3 + k];
    }
  }
  return { positions: outPositions, normals: outNormals, indices: outIndices };
}

/**
 * Positions are snapped to this grid before anything else. 1/64 mm (about 0.016 mm) is far finer
 * than the tessellation tolerance, and floats on a power-of-two grid compress about a quarter
 * smaller, which lets model.glb keep plain float positions and identity node matrices.
 */
export const POSITION_GRID_MM = 1 / 64;

export function snapPositions(positions) {
  const out = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i++) out[i] = Math.round(positions[i] / POSITION_GRID_MM) * POSITION_GRID_MM + 0;
  return out;
}
