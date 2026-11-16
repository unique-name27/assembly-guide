// Small meshes built in code for the unit tests (not used by the converter itself).

/**
 * An irregular tetrahedron with outward-wound faces and per-face (hard-edge) normals.
 * Nothing about it is symmetric, so a wrong mirror or a flipped face shows up.
 */
export function tetrahedron() {
  const corners = [[0, 0, 0], [30, 0, 0], [0, 6, 0], [0, 0, 20]];
  const faces = [[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]];
  const positions = [];
  const normals = [];
  const indices = [];
  for (const face of faces) {
    const [a, b, c] = face.map((i) => corners[i]);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const length = Math.hypot(...n);
    for (const corner of [a, b, c]) {
      indices.push(positions.length / 3);
      positions.push(...corner);
      normals.push(n[0] / length, n[1] / length, n[2] / length);
    }
  }
  return { positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint32Array(indices) };
}

/** A closed, smooth UV sphere with shared vertices: 2 * segments * (rings - 1) triangles. */
export function sphere(radius, segments, rings) {
  const positions = [0, 0, radius];
  const normals = [0, 0, 1];
  for (let r = 1; r < rings; r++) {
    const polar = (Math.PI * r) / rings;
    for (let s = 0; s < segments; s++) {
      const around = (2 * Math.PI * s) / segments;
      const n = [Math.sin(polar) * Math.cos(around), Math.sin(polar) * Math.sin(around), Math.cos(polar)];
      normals.push(...n);
      positions.push(n[0] * radius, n[1] * radius, n[2] * radius);
    }
  }
  positions.push(0, 0, -radius);
  normals.push(0, 0, -1);
  const south = positions.length / 3 - 1;
  const at = (r, s) => 1 + (r - 1) * segments + (s % segments);
  const indices = [];
  for (let s = 0; s < segments; s++) {
    indices.push(0, at(1, s), at(1, s + 1));
    indices.push(south, at(rings - 1, s + 1), at(rings - 1, s));
    for (let r = 1; r < rings - 1; r++) {
      indices.push(at(r, s), at(r + 1, s), at(r + 1, s + 1));
      indices.push(at(r, s), at(r + 1, s + 1), at(r, s + 1));
    }
  }
  return { positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint32Array(indices) };
}

/** A closed box from the origin to (x, y, z) with outward faces and per-face (hard-edge) normals. */
export function cuboid(x, y, z) {
  const corners = [[0, 0, 0], [x, 0, 0], [x, y, 0], [0, y, 0], [0, 0, z], [x, 0, z], [x, y, z], [0, y, z]];
  // Each face as four corners counter-clockwise seen from outside, with its outward normal.
  const faces = [
    [[0, 3, 2, 1], [0, 0, -1]],
    [[4, 5, 6, 7], [0, 0, 1]],
    [[0, 1, 5, 4], [0, -1, 0]],
    [[2, 3, 7, 6], [0, 1, 0]],
    [[1, 2, 6, 5], [1, 0, 0]],
    [[3, 0, 4, 7], [-1, 0, 0]],
  ];
  const positions = [];
  const normals = [];
  const indices = [];
  for (const [quad, normal] of faces) {
    const first = positions.length / 3;
    for (const corner of quad) {
      positions.push(...corners[corner]);
      normals.push(...normal);
    }
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  return { positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint32Array(indices) };
}

/** A closed box between two corners. */
export function slab(x0, y0, z0, x1, y1, z1) {
  const mesh = cuboid(x1 - x0, y1 - y0, z1 - z0);
  for (let i = 0; i < mesh.positions.length; i += 3) {
    mesh.positions[i] += x0;
    mesh.positions[i + 1] += y0;
    mesh.positions[i + 2] += z0;
  }
  return mesh;
}

/** A closed cylinder around the line x = cx, y = cy, from z0 to z1, with outward faces. */
export function cylinder(radius, z0, z1, segments = 12, cx = 0, cy = 0) {
  const positions = [];
  const normals = [];
  const indices = [];
  const rim = (k) => [cx + radius * Math.cos((2 * Math.PI * k) / segments), cy + radius * Math.sin((2 * Math.PI * k) / segments)];
  for (let k = 0; k < segments; k++) {
    const [ax, ay] = rim(k);
    const [bx, by] = rim(k + 1);
    const mid = (2 * Math.PI * (k + 0.5)) / segments;
    let first = positions.length / 3;
    positions.push(ax, ay, z0, bx, by, z0, bx, by, z1, ax, ay, z1);
    for (let i = 0; i < 4; i++) normals.push(Math.cos(mid), Math.sin(mid), 0);
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    first = positions.length / 3;
    positions.push(cx, cy, z1, ax, ay, z1, bx, by, z1, cx, cy, z0, bx, by, z0, ax, ay, z0);
    normals.push(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, -1, 0, 0, -1);
    indices.push(first, first + 1, first + 2, first + 3, first + 4, first + 5);
  }
  return { positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint32Array(indices) };
}

/** Several meshes as one (their shells are kept as they are, not fused). */
export function merged(...meshes) {
  const positions = [];
  const normals = [];
  const indices = [];
  for (const mesh of meshes) {
    const offset = positions.length / 3;
    positions.push(...mesh.positions);
    normals.push(...mesh.normals);
    for (const index of mesh.indices) indices.push(index + offset);
  }
  return { positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint32Array(indices) };
}

/** A mesh with nothing in it: what the reader writes for a shape that has no faces. */
export function emptyMesh() {
  return { positions: new Float32Array(0), normals: new Float32Array(0), indices: new Uint32Array(0) };
}

/** The bytes of a raw proto .bin for a mesh (layout documented in ocp_mesh.py). */
export function protoBytes(mesh) {
  const header = new Uint32Array([mesh.positions.length / 3, mesh.indices.length / 3]);
  return Buffer.concat([header, mesh.positions, mesh.normals, mesh.indices].map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength)));
}
