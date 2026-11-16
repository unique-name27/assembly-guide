// Mirror baking: a mirrored placement (negative determinant) would render inside-out in the
// viewer, so the mirror moves out of the matrix and into a geometry variant instead.
//
// With D = diag(-1, 1, 1):  M · p  ==  (M · D) · (D · p).  The variant stores D · p, the part
// keeps M · D, which has a positive determinant, and every vertex lands exactly where it did.

/** D · geometry: reflect X, flip triangle winding so faces still point outward, fix normals. */
export function mirrorGeometryX({ positions, normals, indices }) {
  const outPositions = new Float32Array(positions);
  const outNormals = new Float32Array(normals);
  for (let i = 0; i < outPositions.length; i += 3) {
    outPositions[i] = 0 - outPositions[i]; // "0 - x" rather than "-x": never leaves a -0 behind
    outNormals[i] = 0 - outNormals[i];
  }
  const outIndices = new Uint32Array(indices.length);
  for (let i = 0; i < indices.length; i += 3) {
    outIndices[i] = indices[i];
    outIndices[i + 1] = indices[i + 2];
    outIndices[i + 2] = indices[i + 1];
  }
  return { positions: outPositions, normals: outNormals, indices: outIndices };
}

/** M · D for a row-major 3x4 matrix: negate the first column. */
export function bakeMirrorMatrix(m) {
  const out = m.slice();
  out[0] = -m[0] + 0;
  out[4] = -m[4] + 0;
  out[8] = -m[8] + 0;
  return out;
}

/** Name of the mirrored variant of a geometry key. */
export function mirroredKey(key) {
  return `${key}m`;
}
