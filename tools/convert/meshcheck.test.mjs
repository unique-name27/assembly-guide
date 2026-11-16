import { describe, expect, it } from 'vitest';
import { isClosed, normalAgreement, signedVolume } from './meshcheck.mjs';
import { sphere, tetrahedron } from './testmeshes.mjs';

const flipped = (mesh) => {
  const indices = Uint32Array.from(mesh.indices);
  for (let t = 0; t < indices.length; t += 3) [indices[t + 1], indices[t + 2]] = [indices[t + 2], indices[t + 1]];
  return { ...mesh, indices };
};

describe('meshcheck', () => {
  it('recognises a closed solid even though hard-edge vertices are duplicated', () => {
    expect(isClosed(tetrahedron())).toBe(true);
    expect(isClosed(sphere(10, 12, 6))).toBe(true);
  });

  it('recognises an open surface', () => {
    const mesh = tetrahedron();
    expect(isClosed({ ...mesh, indices: mesh.indices.subarray(0, 9) })).toBe(false);
    expect(isClosed({ positions: new Float32Array(0), normals: new Float32Array(0), indices: new Uint32Array(0) })).toBe(false);
  });

  it('gives a positive volume for outward winding and a negative one when inside-out', () => {
    expect(signedVolume(tetrahedron())).toBeCloseTo(600, 6);
    expect(signedVolume(flipped(tetrahedron()))).toBeCloseTo(-600, 6);
    const moved = tetrahedron();
    for (let i = 0; i < moved.positions.length; i++) moved.positions[i] += 1000;
    expect(signedVolume(moved)).toBeCloseTo(600, 3);
  });

  it('measures whether normals agree with the triangle facing', () => {
    expect(normalAgreement(tetrahedron())).toBe(1);
    expect(normalAgreement(flipped(tetrahedron()))).toBe(0);
  });
});
