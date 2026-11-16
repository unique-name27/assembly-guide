import { describe, expect, it } from 'vitest';
import { det3, multiply, transformPoint } from './matrix.mjs';
import { isClosed, normalAgreement, signedVolume } from './meshcheck.mjs';
import { bakeMirrorMatrix, mirrorGeometryX, mirroredKey } from './mirror.mjs';
import { tetrahedron } from './testmeshes.mjs';

// Mirrored placements as they arrive from CAD: a plain mirror across x = 100, and a mirror
// combined with a rotation about a tilted axis plus a translation.
const MIRROR_ACROSS_X100 = [-1, 0, 0, 200, 0, 1, 0, 0, 0, 0, 1, 4];
const ROTATION = [0.888657, -0.439624, 0.13046, 0, 0.45439, 0.882504, -0.121309, 0, -0.061801, 0.167082, 0.984004, 0];
const MIRROR_Y_THEN_MOVE = [1, 0, 0, 800, 0, -1, 0, 800, 0, 0, 1, 5];
const MIRRORED_AND_ROTATED = multiply(MIRROR_Y_THEN_MOVE, ROTATION);

describe('mirror bake', () => {
  it.each([
    ['plain mirror', MIRROR_ACROSS_X100],
    ['mirror with rotation', MIRRORED_AND_ROTATED],
  ])('%s: the baked matrix has a positive determinant', (_label, original) => {
    expect(det3(original)).toBeLessThan(0);
    const baked = bakeMirrorMatrix(original);
    expect(det3(baked)).toBeGreaterThan(0);
    expect(det3(baked)).toBeCloseTo(-det3(original), 12);
  });

  it.each([
    ['plain mirror', MIRROR_ACROSS_X100],
    ['mirror with rotation', MIRRORED_AND_ROTATED],
  ])('%s: every vertex lands exactly where the original placement put it', (_label, original) => {
    const plain = tetrahedron();
    const variant = mirrorGeometryX(plain);
    const baked = bakeMirrorMatrix(original);
    for (let i = 0; i < plain.positions.length; i += 3) {
      const before = transformPoint(original, [plain.positions[i], plain.positions[i + 1], plain.positions[i + 2]]);
      const after = transformPoint(baked, [variant.positions[i], variant.positions[i + 1], variant.positions[i + 2]]);
      for (let k = 0; k < 3; k++) expect(after[k]).toBeCloseTo(before[k], 9);
    }
  });

  it('keeps the variant a closed solid facing outward, with the same volume', () => {
    const plain = tetrahedron();
    const variant = mirrorGeometryX(plain);
    expect(isClosed(variant)).toBe(true);
    expect(signedVolume(plain)).toBeCloseTo(600, 6); // 30 * 6 * 20 / 6
    expect(signedVolume(variant)).toBeCloseTo(600, 6);
    expect(normalAgreement(variant)).toBe(1);
  });

  it('would be inside-out without the winding flip', () => {
    const plain = tetrahedron();
    const reflectedOnly = { ...plain, positions: plain.positions.map((v, i) => (i % 3 === 0 ? -v : v)) };
    expect(signedVolume(reflectedOnly)).toBeCloseTo(-600, 6);
  });

  it('reflects positions and normals in X and leaves the input untouched', () => {
    const plain = tetrahedron();
    const copy = { positions: Float32Array.from(plain.positions), normals: Float32Array.from(plain.normals), indices: Uint32Array.from(plain.indices) };
    const variant = mirrorGeometryX(plain);
    expect(plain).toEqual(copy);
    for (let i = 0; i < plain.positions.length; i += 3) {
      expect(variant.positions[i]).toBe(0 - plain.positions[i]);
      expect(variant.normals[i]).toBe(0 - plain.normals[i]);
      expect(variant.positions[i + 1]).toBe(plain.positions[i + 1]);
      expect(variant.positions[i + 2]).toBe(plain.positions[i + 2]);
      expect(variant.normals[i + 1]).toBe(plain.normals[i + 1]);
      expect(variant.normals[i + 2]).toBe(plain.normals[i + 2]);
    }
    expect(Array.from(variant.positions).some((v) => Object.is(v, -0))).toBe(false);
  });

  it('mirroring twice gives the original back', () => {
    const plain = tetrahedron();
    const twice = mirrorGeometryX(mirrorGeometryX(plain));
    expect(Array.from(twice.indices)).toEqual(Array.from(plain.indices));
    expect(Array.from(twice.positions)).toEqual(Array.from(plain.positions));
    expect(Array.from(twice.normals)).toEqual(Array.from(plain.normals));
    expect(bakeMirrorMatrix(bakeMirrorMatrix(MIRROR_ACROSS_X100))).toEqual(MIRROR_ACROSS_X100);
  });

  it('names the variant "<key>m"', () => {
    expect(mirroredKey('g0002')).toBe('g0002m');
  });
});
