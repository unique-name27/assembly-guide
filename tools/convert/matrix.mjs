// Row-major 3x4 affine matrix and bounding-box helpers shared by the packer and the bundle check.
// A matrix is 12 numbers: [r00 r01 r02 tx, r10 r11 r12 ty, r20 r21 r22 tz].

export const IDENTITY = Object.freeze([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);

/** Determinant of the 3x3 part. Negative means the placement mirrors the part. */
export function det3(m) {
  return (
    m[0] * (m[5] * m[10] - m[6] * m[9]) -
    m[1] * (m[4] * m[10] - m[6] * m[8]) +
    m[2] * (m[4] * m[9] - m[5] * m[8])
  );
}

/** a·b: apply b first, then a. */
export function multiply(a, b) {
  const out = new Array(12);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      out[r * 4 + c] =
        a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0);
    }
  }
  return out;
}

export function transformPoint(m, [x, y, z]) {
  return [
    m[0] * x + m[1] * y + m[2] * z + m[3],
    m[4] * x + m[5] * y + m[6] * z + m[7],
    m[8] * x + m[9] * y + m[10] * z + m[11],
  ];
}

/** Axis-aligned box around the eight transformed corners of `box`. */
export function transformBox(m, [min, max]) {
  let out = emptyBox();
  for (let corner = 0; corner < 8; corner++) {
    const p = [corner & 1 ? max[0] : min[0], corner & 2 ? max[1] : min[1], corner & 4 ? max[2] : min[2]];
    out = growBox(out, transformPoint(m, p));
  }
  return out;
}

export function emptyBox() {
  return [
    [Infinity, Infinity, Infinity],
    [-Infinity, -Infinity, -Infinity],
  ];
}

export function growBox([min, max], p) {
  return [
    [Math.min(min[0], p[0]), Math.min(min[1], p[1]), Math.min(min[2], p[2])],
    [Math.max(max[0], p[0]), Math.max(max[1], p[1]), Math.max(max[2], p[2])],
  ];
}

export function unionBox(a, b) {
  return growBox(growBox(a, b[0]), b[1]);
}

export function boxDiagonal([min, max]) {
  return Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
}

/** Box of a flat xyz array, optionally after transforming every point by `m`. */
export function boxOfPositions(positions, m = null) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    let p = [positions[i], positions[i + 1], positions[i + 2]];
    if (m) p = transformPoint(m, p);
    for (let k = 0; k < 3; k++) {
      if (p[k] < min[k]) min[k] = p[k];
      if (p[k] > max[k]) max[k] = p[k];
    }
  }
  return [min, max];
}

/** Round to `places` decimals; never returns -0, which would print as "-0" in JSON. */
export function round(value, places) {
  const scale = 10 ** places;
  return Math.round(value * scale) / scale + 0;
}

export function roundAll(values, places) {
  return values.map((v) => round(v, places));
}

export function roundBox([min, max], places) {
  return [roundAll(min, places), roundAll(max, places)];
}

/** Largest per-axis difference between two boxes. */
export function boxDifference(a, b) {
  let worst = 0;
  for (let side = 0; side < 2; side++) {
    for (let k = 0; k < 3; k++) worst = Math.max(worst, Math.abs(a[side][k] - b[side][k]));
  }
  return worst;
}
