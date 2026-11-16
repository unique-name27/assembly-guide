// Mesh sanity measurements used by the bundle check: is a geometry a closed solid, and do its
// triangles face outward?

/**
 * A mesh is closed when every edge is used exactly once in each direction. Vertices are matched
 * by position (to 0.0001 mm), because vertices on hard edges are duplicated with different normals.
 */
export function isClosed({ positions, indices }) {
  const pointIds = new Map();
  const idOf = (v) => {
    const key = `${Math.round(positions[v * 3] * 1e4)},${Math.round(positions[v * 3 + 1] * 1e4)},${Math.round(positions[v * 3 + 2] * 1e4)}`;
    let id = pointIds.get(key);
    if (id === undefined) pointIds.set(key, (id = pointIds.size));
    return id;
  };
  const edges = new Map(); // "from>to" -> times used
  for (let t = 0; t < indices.length; t += 3) {
    const corner = [idOf(indices[t]), idOf(indices[t + 1]), idOf(indices[t + 2])];
    for (let k = 0; k < 3; k++) {
      const key = `${corner[k]}>${corner[(k + 1) % 3]}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  if (edges.size === 0) return false;
  for (const [key, count] of edges) {
    const [from, to] = key.split('>');
    if (count !== 1 || edges.get(`${to}>${from}`) !== 1) return false;
  }
  return true;
}

/**
 * Signed volume in cubic millimetres. Positive when triangles are wound counter-clockwise seen
 * from outside; negative means the solid is inside-out. Only meaningful for a closed mesh.
 */
export function signedVolume({ positions, indices }) {
  // Measure from the first vertex rather than the origin to keep the sum well-conditioned.
  const [ox, oy, oz] = [positions[0] ?? 0, positions[1] ?? 0, positions[2] ?? 0];
  let six = 0;
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 3;
    const b = indices[t + 1] * 3;
    const c = indices[t + 2] * 3;
    const ax = positions[a] - ox, ay = positions[a + 1] - oy, az = positions[a + 2] - oz;
    const bx = positions[b] - ox, by = positions[b + 1] - oy, bz = positions[b + 2] - oz;
    const cx = positions[c] - ox, cy = positions[c + 1] - oy, cz = positions[c + 2] - oz;
    six += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  return six / 6;
}

/** Share of triangles whose stored vertex normals agree with the triangle's own facing (0..1). */
export function normalAgreement({ positions, normals, indices }) {
  let agree = 0;
  const total = indices.length / 3;
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 3;
    const b = indices[t + 1] * 3;
    const c = indices[t + 2] * 3;
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    const nx = normals[a] + normals[b] + normals[c];
    const ny = normals[a + 1] + normals[b + 1] + normals[c + 1];
    const nz = normals[a + 2] + normals[b + 2] + normals[c + 2];
    if (fx * nx + fy * ny + fz * nz > 0) agree += 1;
  }
  return total ? agree / total : 1;
}
