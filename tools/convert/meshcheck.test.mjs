import { describe, expect, it } from 'vitest';
import { boundsAVolume, isClosed, normalAgreement, signedVolume, solidSide } from './meshcheck.mjs';
import { cuboid, emptyMesh, merged, slab, sphere, tetrahedron } from './testmeshes.mjs';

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

describe('boundsAVolume and solidSide: which side of a part is its inside', () => {
  // A flat 10 x 10 square in z = 0, wound to face up, as two triangles.
  const sheet = () => ({
    positions: new Float32Array([0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0]),
    normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
  });
  const withoutFace = (mesh) => ({ ...mesh, indices: mesh.indices.subarray(6) });

  it('sees one closed solid the right way out, and inside-out', () => {
    expect(boundsAVolume(cuboid(10, 20, 30))).toBe(true);
    expect(solidSide(cuboid(10, 20, 30))).toBe(1);
    expect(solidSide(tetrahedron())).toBe(1);
    expect(boundsAVolume(flipped(cuboid(10, 20, 30)))).toBe(true);
    expect(solidSide(flipped(cuboid(10, 20, 30)))).toBe(-1);
  });

  it('still sees an inside in two bodies of one part that share a whole face, which the strict closed test does not', () => {
    // Edges of the shared face are used by four triangles: not "closed", but every edge is balanced.
    const touching = merged(slab(0, 0, 0, 10, 10, 10), slab(10, 0, 0, 20, 10, 10));
    expect(isClosed(touching)).toBe(false);
    expect(boundsAVolume(touching)).toBe(true);
    expect(solidSide(touching)).toBe(1);
  });

  it('still sees an inside in a body listed twice on top of itself, the same way round', () => {
    const twice = merged(cuboid(10, 20, 30), cuboid(10, 20, 30));
    expect(isClosed(twice)).toBe(false);
    expect(boundsAVolume(twice)).toBe(true);
    expect(solidSide(twice)).toBe(1);
  });

  it('sees no inside in a solid with one face missing', () => {
    const open = withoutFace(cuboid(10, 20, 30));
    expect(boundsAVolume(open)).toBe(false);
    expect(solidSide(open)).toBe(0);
  });

  it('sees no inside in a flat sheet listed twice back to back: every edge balances, but nothing is enclosed', () => {
    const backToBack = merged(sheet(), flipped(sheet()));
    expect(boundsAVolume(backToBack)).toBe(true);
    expect(solidSide(backToBack)).toBe(0);
    // One copy alone is an open surface.
    expect(boundsAVolume(sheet())).toBe(false);
  });

  it('sees no inside in an empty mesh', () => {
    expect(boundsAVolume(emptyMesh())).toBe(false);
    expect(solidSide(emptyMesh())).toBe(0);
  });
});
