// Checks which way a piece comes in and how far out it starts.
import { describe, expect, it } from 'vitest';
import type { Direction } from '../schema/guide';
import type { Box3 } from '../schema/parts';
import { arrivalDirection, directionVector, overlapAlong, reachAlong, startDistance } from './approach';
import { kitParts } from './testkit';

describe('directionVector', () => {
  const sides: Direction[] = ['above', 'below', 'front', 'rear', 'left', 'right'];

  it('reads all six words for a model with +Z up and its front at -Y', () => {
    const frame = { up: '+Z', front: '-Y' } as const;
    expect(sides.map((side) => directionVector(side, frame))).toEqual([
      [0, 0, 1],
      [0, 0, -1],
      [0, -1, 0],
      [0, 1, 0],
      [-1, 0, 0],
      [1, 0, 0],
    ]);
  });

  it('reads them for a model with +Y up and its front at +Z', () => {
    const frame = { up: '+Y', front: '+Z' } as const;
    expect(sides.map((side) => directionVector(side, frame))).toEqual([
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
      [-1, 0, 0],
      [1, 0, 0],
    ]);
  });
});

describe('arrivalDirection', () => {
  const parts = kitParts();

  it('prefers the guide\'s vector, then its word, then the way the part leaves in the blow-up, then straight up', () => {
    // The drive (part 7) leaves towards the front in the blow-up.
    expect(arrivalDirection([7], { vector: [0, 3, 4], from: 'left' }, parts)).toEqual({ dir: [0, 0.6, 0.8], guessed: false });
    expect(arrivalDirection([7], { from: 'left' }, parts)).toEqual({ dir: [-1, 0, 0], guessed: false });
    expect(arrivalDirection([7], undefined, parts)).toEqual({ dir: [0, -1, 0], guessed: false });
    // The power unit (part 8) has no blow-up data: a guess, and it says so.
    expect(arrivalDirection([8], undefined, parts)).toEqual({ dir: [0, 0, 1], guessed: true });
    expect(arrivalDirection([8], { dist: 50 }, parts).guessed).toBe(true);
  });

  it('goes by the largest part of a piece', () => {
    // The chip (6) comes from above; the drive (7) is far bigger and comes from the front.
    expect(arrivalDirection([6], undefined, parts).dir).toEqual([0, 0, 1]);
    expect(arrivalDirection([6, 7], undefined, parts).dir).toEqual([0, -1, 0]);
  });
});

describe('startDistance', () => {
  const tub: Box3 = [[0, 0, 0], [200, 300, 100]];
  const board: Box3 = [[20, 100, 10], [180, 200, 14]];
  const diag = 400;

  it('uses the distance the guide gives, when it gives one', () => {
    expect(startDistance({ box: board, dir: [0, 0, 1], diag, fitted: [tub], fastener: false, override: 12 })).toBe(12);
  });

  it('starts a fastener eight of its own lengths out, and never nearer than 4% of the model', () => {
    const screw: Box3 = [[0, 0, 0], [5, 5, 6]];
    expect(startDistance({ box: screw, dir: [0, 0, 1], diag, fitted: [tub], fastener: true })).toBe(48);
    expect(startDistance({ box: screw, dir: [0, 0, 1], diag: 2000, fitted: [], fastener: true })).toBe(80);
  });

  it('never starts a fastener further out than half the model, however long it is', () => {
    // A long stud: eight of its lengths would be 960 mm, far outside a model 400 mm across.
    const stud: Box3 = [[0, 0, 0], [8, 8, 120]];
    expect(startDistance({ box: stud, dir: [0, 0, 1], diag, fitted: [tub], fastener: true })).toBe(diag / 2);
    // A big piece wrongly handed over as a fastener stays in the picture too.
    const supply: Box3 = [[0, 0, 0], [80, 192, 40]];
    expect(startDistance({ box: supply, dir: [0, 1, 0], diag: 934, fitted: [], fastener: true })).toBe(467);
  });

  it('starts a piece clear of everything that is in line with it', () => {
    // From above: past the top of the tub (100) from the underside of the board (10), plus 4% of the model.
    expect(startDistance({ box: board, dir: [0, 0, 1], diag, fitted: [tub], fastener: false })).toBe(90 + 16);
    // A box beside the way in is not in the way.
    const beside: Box3 = [[300, 0, 0], [320, 300, 500]];
    expect(startDistance({ box: board, dir: [0, 0, 1], diag, fitted: [tub, beside], fastener: false })).toBe(106);
    // A box that only touches the piece's outline is not in the way either.
    const touching: Box3 = [[180, 100, 0], [190, 200, 500]];
    expect(startDistance({ box: board, dir: [0, 0, 1], diag, fitted: [touching], fastener: false })).toBe(40);
  });

  it('starts a piece that comes in from the side clear of the far wall', () => {
    const drive: Box3 = [[60, 0, 20], [140, 90, 60]];
    const fromFront = startDistance({ box: drive, dir: [0, -1, 0], diag, fitted: [tub], fastener: false });
    // Its far end (y = 90) has to clear the front wall (y = 0).
    expect(fromFront).toBe(90 + 16);
    expect(90 - fromFront).toBeLessThan(0);
    const fromRight = startDistance({ box: drive, dir: [1, 0, 0], diag, fitted: [tub], fastener: false });
    expect(60 + fromRight).toBeGreaterThan(200);
  });

  it('never starts nearer than a quarter of the piece, nor further than half the model', () => {
    const lid: Box3 = [[0, 0, 100], [200, 300, 102]];
    expect(startDistance({ box: lid, dir: [0, 0, 1], diag, fitted: [tub], fastener: false })).toBe(75);
    const deep: Box3 = [[0, 0, 0], [10, 10, 10]];
    const tower: Box3 = [[0, 0, 0], [10, 10, 5000]];
    expect(startDistance({ box: deep, dir: [0, 0, 1], diag, fitted: [tower], fastener: false })).toBe(200);
  });

  it('copes with a slanted way in', () => {
    const dir: [number, number, number] = [0, 0.6, 0.8];
    expect(overlapAlong(board, tub, dir)).toBe(true);
    expect(overlapAlong(board, [[300, 0, 0], [320, 300, 500]], dir)).toBe(false);
    const dist = startDistance({ box: board, dir, diag, fitted: [tub], fastener: false });
    // Far enough that the whole board is past the furthest corner of the tub along the way in.
    const [near] = reachAlong(board, dir);
    const [, far] = reachAlong(tub, dir);
    expect(near + dist).toBeGreaterThan(far);
    expect(dist).toBeLessThanOrEqual(200);
  });
});
