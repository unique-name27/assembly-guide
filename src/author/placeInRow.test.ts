// Where one piece stands among the pieces of its row, counted along the way the row runs ("second from the left").
import { describe, expect, it } from 'vitest';
import { machineAxes } from '../ui/labels';
import { ACROSS_APART_PX, placeAcross, placeInRow } from './controller';
import { standinModel } from './testkit';

// A machine with z up and its front towards -y: a person facing the front has +x on the right.
const axes = machineAxes({ up: '+Z', front: '-Y' });

describe('the place of a piece in its row', () => {
  it('counts from the left along a row that runs from side to side', () => {
    if (!axes) throw new Error('no axes');
    const row = [0, 1, 2, 3].map((n) => [100 + n * 40, 300, 50]);
    expect(row.map((_, at) => placeInRow(row, at, axes))).toEqual([1, 2, 3, 4].map((rank) => ({ rank, from: 'left' })));
    // The order the pieces are listed in does not matter: the place is where the piece stands.
    const mixed = [row[2], row[0], row[3], row[1]] as number[][];
    expect(mixed.map((_, at) => placeInRow(mixed, at, axes)?.rank)).toEqual([3, 1, 4, 2]);
  });

  it('counts from the front along a row that runs from front to rear, and from the top along a stack', () => {
    if (!axes) throw new Error('no axes');
    const deep = [0, 1, 2].map((n) => [100, 300 + n * 60, 50]);
    // (The front is towards -y: the lowest y is the first from the front.)
    expect(deep.map((_, at) => placeInRow(deep, at, axes))).toEqual([1, 2, 3].map((rank) => ({ rank, from: 'front' })));
    const stack = [0, 1, 2].map((n) => [100, 300, 50 + n * 30]);
    expect(stack.map((_, at) => placeInRow(stack, at, axes))).toEqual([3, 2, 1].map((rank) => ({ rank, from: 'top' })));
  });

  it('gives nothing for pieces that do not stand in one row: two would have the same place', () => {
    if (!axes) throw new Error('no axes');
    // Two banks of four: along the longer way two pieces stand at each place.
    const banks = [0, 1, 2, 3].flatMap((n) => [
      [100 + n * 40, 300, 50],
      [100 + n * 40, 380, 50],
    ]);
    expect(placeInRow(banks, 0, axes)).toBe(null);
    // Screws at the four corners of a board.
    const corners = [
      [0, 0, 0],
      [200, 0, 0],
      [0, 150, 0],
      [200, 150, 0],
    ];
    expect(placeInRow(corners, 1, axes)).toBe(null);
    expect(placeInRow([[1, 2, 3]], 0, axes)).toBe(null);
    expect(placeInRow([[1, 2, 3], [1, 2, 3]], 0, axes)).toBe(null);
  });

  it('where a piece stands from the left of the picture: by where the camera sees each piece now', () => {
    const heads = ['a', 'b', 'c'];
    // Seen from the front: the same order as the machine's own.
    expect(heads.map((_, at) => placeAcross(heads, at, new Map([['a', 100], ['b', 160], ['c', 220]])))).toEqual([1, 2, 3]);
    // Seen from the rear: the other way round.
    expect(heads.map((_, at) => placeAcross(heads, at, new Map([['a', 220], ['b', 160], ['c', 100]])))).toEqual([3, 2, 1]);
    // The two heatsinks at 320 x 568, as "Write the steps" drew them: the one on show (the machine's left one) at x 168, the other at 152.
    expect(placeAcross(['left', 'right'], 0, new Map([['left', 168.3], ['right', 152]]))).toBe(2);
    // Not known: a piece out of the picture, or two that stand one behind the other as the camera sees them.
    expect(placeAcross(heads, 0, new Map([['a', 100], ['b', 160]]))).toBe(null);
    expect(placeAcross(heads, 0, new Map([['a', 100], ['b', 100 + ACROSS_APART_PX / 2], ['c', 220]]))).toBe(null);
    expect(placeAcross(heads, 0, new Map())).toBe(null);
  });

  it('the eight GPU modules of the stand-in stand in one row, counted from the left', () => {
    const { parts } = standinModel();
    const real = machineAxes(parts);
    if (!real) throw new Error('the stand-in has no axes');
    const modules = parts.parts.filter((part) => /^gpu-\d+-pcb$|gpu.*pcb/i.test(part.id.split('/').pop() ?? '')).slice(0, 8);
    if (modules.length < 8) return;
    const middles = modules.map((part) => [0, 1, 2].map((axis) => ((part.bbox[0][axis] ?? 0) + (part.bbox[1][axis] ?? 0)) / 2));
    const places = middles.map((_, at) => placeInRow(middles, at, real));
    expect(places.every((place) => place !== null)).toBe(true);
    expect([...places.map((place) => place?.rank ?? 0)].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});
