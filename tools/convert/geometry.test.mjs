import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { beforeAll, describe, expect, it } from 'vitest';
import { POSITION_GRID_MM, compact, meshHash, readProto, reorderForCompression, simplifyToCap, snapPositions, triangleCap, weld } from './geometry.mjs';
import { boxOfPositions } from './matrix.mjs';
import { isClosed, signedVolume } from './meshcheck.mjs';
import { sphere, tetrahedron } from './testmeshes.mjs';

beforeAll(async () => {
  await MeshoptSimplifier.ready;
  await MeshoptEncoder.ready;
});

/** Triangles as sorted "x,y,z|x,y,z|x,y,z" strings, so meshes compare whatever their vertex order. */
function triangleSet({ positions, indices }) {
  const out = [];
  for (let t = 0; t < indices.length; t += 3) {
    const corners = [0, 1, 2].map((k) => Array.from(positions.subarray(indices[t + k] * 3, indices[t + k] * 3 + 3)).join(','));
    const first = corners.indexOf([...corners].sort()[0]);
    out.push([corners[first], corners[(first + 1) % 3], corners[(first + 2) % 3]].join('|')); // rotation keeps winding
  }
  return out.sort();
}

describe('readProto', () => {
  it('reads the raw layout and rejects a file that was cut short', () => {
    const dir = mkdtempSync(join(tmpdir(), 'proto-'));
    try {
      const mesh = tetrahedron();
      const header = new Uint32Array([mesh.positions.length / 3, mesh.indices.length / 3]);
      const bytes = Buffer.concat([header, mesh.positions, mesh.normals, mesh.indices].map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength)));
      writeFileSync(join(dir, 'ok.bin'), bytes);
      writeFileSync(join(dir, 'short.bin'), bytes.subarray(0, bytes.length - 4));
      expect(readProto(join(dir, 'ok.bin'))).toEqual(mesh);
      expect(() => readProto(join(dir, 'short.bin'))).toThrow(/expected 344 bytes/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('weld', () => {
  it('merges vertices that share position and normal', () => {
    // A flat square as two separate triangles: 6 vertices, 4 distinct.
    const up = [0, 0, 1];
    const soup = {
      positions: new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0]),
      normals: new Float32Array([...up, ...up, ...up, ...up, ...up, ...up]),
      indices: new Uint32Array([0, 1, 2, 3, 4, 5]),
    };
    const welded = weld(soup);
    expect(welded.positions.length / 3).toBe(4);
    expect(welded.indices.length / 3).toBe(2);
    expect(triangleSet(welded)).toEqual(triangleSet(soup));
  });

  it('keeps hard edges: same position with a different normal is not merged', () => {
    const welded = weld(tetrahedron());
    expect(welded.positions.length / 3).toBe(12);
    expect(welded.indices.length / 3).toBe(4);
  });

  it('drops triangles collapsed to a line and the vertices only they used', () => {
    const up = [0, 0, 1];
    const welded = weld({
      positions: new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 5, 5, 5, 5, 5, 5, 9, 9, 9]),
      normals: new Float32Array([...up, ...up, ...up, ...up, 1, 0, 0, ...up]),
      indices: new Uint32Array([0, 1, 2, 3, 4, 5]),
    });
    expect(welded.indices.length / 3).toBe(1);
    expect(welded.positions.length / 3).toBe(3);
  });

  it('copes with an empty mesh', () => {
    const empty = weld({ positions: new Float32Array(0), normals: new Float32Array(0), indices: new Uint32Array(0) });
    expect(empty.indices.length).toBe(0);
    expect(empty.positions.length).toBe(0);
  });
});

describe('meshHash', () => {
  const prepared = (mesh) => weld({ ...mesh, positions: snapPositions(mesh.positions) });

  it('is the same for two copies of one mesh and different for any change to it', () => {
    const base = meshHash(prepared(tetrahedron()));
    expect(base).toMatch(/^[0-9a-f]{64}$/);
    expect(meshHash(prepared(tetrahedron()))).toBe(base);

    const moved = tetrahedron();
    moved.positions[3] += 0.5; // one corner half a millimetre along
    expect(meshHash(prepared(moved))).not.toBe(base);

    const rewound = tetrahedron();
    [rewound.indices[1], rewound.indices[2]] = [rewound.indices[2], rewound.indices[1]]; // same points, one triangle flipped
    expect(meshHash(prepared(rewound))).not.toBe(base);

    const tilted = tetrahedron();
    tilted.normals.set([0, 1, 0], 0); // same points and triangles, one normal changed
    expect(meshHash(tilted)).not.toBe(meshHash(tetrahedron()));
  });

  it('is blind to noise far below the position grid, which snapping removes', () => {
    const noisy = tetrahedron();
    noisy.positions[3] += 0.001;
    expect(meshHash(prepared(noisy))).toBe(meshHash(prepared(tetrahedron())));
  });
});

describe('compact', () => {
  it('removes unused vertices and renumbers in first-use order', () => {
    const out = compact({
      positions: new Float32Array([9, 9, 9, 0, 0, 0, 1, 0, 0, 0, 1, 0]),
      normals: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
      indices: new Uint32Array([3, 1, 2]),
    });
    expect(Array.from(out.indices)).toEqual([0, 1, 2]);
    expect(Array.from(out.positions)).toEqual([0, 1, 0, 0, 0, 0, 1, 0, 0]);
  });
});

describe('triangleCap', () => {
  it('scales with the share of the assembly a part spans', () => {
    expect(triangleCap(1000, 1000)).toBe(40000);
    expect(triangleCap(100, 1000)).toBe(2524); // 40000 * 0.1 ** 1.2
  });

  it('clamps to 300..60000', () => {
    expect(triangleCap(6, 1000)).toBe(300);
    expect(triangleCap(2000, 1000)).toBe(60000);
  });

  it('gives fasteners under 6 mm a flat 150', () => {
    expect(triangleCap(5.99, 1000)).toBe(150);
    expect(triangleCap(5.99, 6)).toBe(150);
  });
});

describe('simplifyToCap', () => {
  it('returns the same mesh when it is already within the cap', () => {
    const mesh = sphere(50, 24, 12);
    expect(simplifyToCap(mesh, 528, MeshoptSimplifier)).toBe(mesh);
  });

  it('leaves a mesh alone when it is only slightly over the cap', () => {
    const mesh = sphere(50, 24, 12);
    const tris = mesh.indices.length / 3;
    expect(simplifyToCap(mesh, Math.ceil(tris / 1.25), MeshoptSimplifier)).toBe(mesh);
    expect(simplifyToCap(mesh, Math.floor(tris / 1.3), MeshoptSimplifier)).not.toBe(mesh);
  });

  it('reduces to the cap, never below half of it, and keeps a closed outward solid', () => {
    const mesh = sphere(50, 96, 48);
    expect(mesh.indices.length / 3).toBe(9024);
    const cap = 1000;
    const out = simplifyToCap(mesh, cap, MeshoptSimplifier);
    const tris = out.indices.length / 3;
    expect(tris).toBeLessThanOrEqual(cap);
    expect(tris).toBeGreaterThanOrEqual(cap / 2);
    expect(out.positions.length / 3).toBeLessThan(mesh.positions.length / 3);
    expect(Math.max(...out.indices)).toBe(out.positions.length / 3 - 1);
    expect(isClosed(out)).toBe(true);
    const exact = (4 / 3) * Math.PI * 50 ** 3;
    expect(signedVolume(out)).toBeGreaterThan(exact * 0.95);
    expect(signedVolume(out)).toBeLessThan(exact);
  });
});

describe('snapPositions', () => {
  it('moves every coordinate to the 1/64 mm grid, by at most half a step', () => {
    const input = new Float32Array([50.8, -0.001, 123.456, 0.0078, -17.3333, 1e-9]);
    const out = snapPositions(input);
    for (let i = 0; i < out.length; i++) {
      expect(Number.isInteger(out[i] / POSITION_GRID_MM)).toBe(true);
      expect(Math.abs(out[i] - input[i])).toBeLessThanOrEqual(POSITION_GRID_MM / 2 + 1e-6);
      expect(Object.is(out[i], -0)).toBe(false);
    }
    expect(out[0]).toBe(50.796875);
  });
});

describe('reorderForCompression', () => {
  it('keeps exactly the same triangles and bounds', () => {
    const mesh = sphere(50, 24, 12);
    const out = reorderForCompression(mesh, MeshoptEncoder);
    expect(out.positions.length).toBe(mesh.positions.length);
    expect(triangleSet(out)).toEqual(triangleSet(mesh));
    expect(boxOfPositions(out.positions)).toEqual(boxOfPositions(mesh.positions));
    expect(Array.from(mesh.indices.subarray(0, 3))).toEqual([0, 1, 2]); // input untouched
  });
});
