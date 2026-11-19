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
 * Does the mesh bound a volume, so that "inside" and "outside" mean something? True when every
 * edge is used as often one way round as the other (and at least once each way). That is wider
 * than isClosed: a part made of two solid bodies that touch or overlap (a panel drawn as two
 * bodies in one CAD part, a solid with a hollow inside it) shares edges between four or more
 * triangles and is not "closed", yet it has an inside all the same. A real exporter's file is
 * full of such parts; a mesh with a face missing (an edge used one way only) still fails.
 * Vertices are matched by position (to 0.0001 mm), as in isClosed.
 */
export function boundsAVolume({ positions, indices }) {
  const pointIds = new Map();
  const idOf = (v) => {
    const key = `${Math.round(positions[v * 3] * 1e4)},${Math.round(positions[v * 3 + 1] * 1e4)},${Math.round(positions[v * 3 + 2] * 1e4)}`;
    let id = pointIds.get(key);
    if (id === undefined) pointIds.set(key, (id = pointIds.size));
    return id;
  };
  const edges = new Map(); // "low>high" -> uses from low to high minus uses from high to low
  for (let t = 0; t < indices.length; t += 3) {
    const corner = [idOf(indices[t]), idOf(indices[t + 1]), idOf(indices[t + 2])];
    for (let k = 0; k < 3; k++) {
      const from = corner[k];
      const to = corner[(k + 1) % 3];
      // A triangle squeezed to a line by the matching uses the same edge both ways: it adds nothing.
      if (from === to) continue;
      const key = from < to ? `${from}>${to}` : `${to}>${from}`;
      edges.set(key, (edges.get(key) ?? 0) + (from < to ? 1 : -1));
    }
  }
  if (edges.size === 0) return false;
  for (const balance of edges.values()) if (balance !== 0) return false;
  return true;
}

/** A solid thinner than this share of its own box (volume against the cube of the box's corner-to-corner size) has no inside worth the name. */
export const SOLID_MIN_FILL = 1e-7;

/**
 * Which side of the mesh's triangles is the outside, for a test of what a ray ENTERS:
 *    1  the triangles are wound counter-clockwise seen from outside (the usual solid)
 *   -1  the solid is inside-out
 *    0  there is no inside: an open surface, a mesh with faces missing, or a sheet listed twice
 *       back to back (every edge balances, but the two copies enclose nothing). A ray that crosses
 *       such a mesh from either side counts.
 */
export function solidSide(geometry) {
  if (!boundsAVolume(geometry)) return 0;
  const { positions } = geometry;
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      if (positions[i + k] < lo[k]) lo[k] = positions[i + k];
      if (positions[i + k] > hi[k]) hi[k] = positions[i + k];
    }
  }
  const diagonal = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  const volume = signedVolume(geometry);
  if (!(Math.abs(volume) > SOLID_MIN_FILL * diagonal ** 3)) return 0;
  return volume > 0 ? 1 : -1;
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
