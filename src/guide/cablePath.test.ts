// Checks the centre line of a cable: rounded corners, lengths, points along it, and where an end is.
import { describe, expect, it } from 'vitest';
import type { Box3, Vec3 } from '../schema/parts';
import { cablePath, endPosition, pointAt } from './cablePath';

const at = (points: Float64Array, index: number): number[] => [points[index * 3] ?? NaN, points[index * 3 + 1] ?? NaN, points[index * 3 + 2] ?? NaN];

describe('cablePath', () => {
  it('keeps a straight run as it is', () => {
    const path = cablePath([[0, 0, 0], [100, 0, 0]], 10);
    expect([...path.points]).toEqual([0, 0, 0, 100, 0, 0]);
    expect([...path.lengths]).toEqual([0, 100]);
    expect(path.total).toBe(100);
  });

  it('rounds a corner with four short segments that start and end on the two stretches', () => {
    const path = cablePath([[0, 0, 0], [100, 0, 0], [100, 100, 0]], 10);
    // Two ends, and five points round the corner.
    expect(path.lengths.length).toBe(7);
    expect(at(path.points, 0)).toEqual([0, 0, 0]);
    expect(at(path.points, 1)).toEqual([90, 0, 0]);
    expect(at(path.points, 5)).toEqual([100, 10, 0]);
    expect(at(path.points, 6)).toEqual([100, 100, 0]);
    // The corner itself is cut: no point of the line is at it, and the line is shorter than the sharp one.
    for (let index = 0; index < 7; index++) expect(at(path.points, index)).not.toEqual([100, 0, 0]);
    expect(path.total).toBeLessThan(200);
    expect(path.total).toBeGreaterThan(190);
    // Lengths only ever grow, and end at the total.
    path.lengths.forEach((length, index) => {
      if (index > 0) expect(length).toBeGreaterThan(path.lengths[index - 1] ?? Infinity);
    });
    expect(path.lengths[6]).toBe(path.total);
  });

  it('never rounds over more than half of a short stretch', () => {
    const path = cablePath([[0, 0, 0], [10, 0, 0], [10, 6, 0], [40, 6, 0]], 50);
    // The middle stretch is 6 long: each corner takes 3 of it, and they meet in its middle.
    expect([...path.points].every(Number.isFinite)).toBe(true);
    const middle = [...Array(path.lengths.length).keys()].map((index) => at(path.points, index)).filter((point) => point[0] === 10 && point[1] === 3);
    expect(middle).toHaveLength(1);
  });

  it('leaves the corners sharp with no radius, and copes with a point given twice', () => {
    expect(cablePath([[0, 0, 0], [10, 0, 0], [10, 10, 0]], 0).lengths.length).toBe(3);
    expect(cablePath([[0, 0, 0], [0, 0, 0], [10, 0, 0]], 5).total).toBe(10);
    expect(cablePath([], 5).total).toBe(0);
  });
});

describe('pointAt', () => {
  const path = cablePath([[0, 0, 0], [100, 0, 0], [100, 50, 0]], 0);

  it('finds the point a share of the way along', () => {
    const out: Vec3 = [0, 0, 0];
    expect(pointAt(path, 0, out)).toEqual([0, 0, 0]);
    expect(pointAt(path, 1, out)).toEqual([100, 50, 0]);
    expect(pointAt(path, 1 / 3, out)).toEqual([50, 0, 0]);
    expect(pointAt(path, 2 / 3, out)).toEqual([100, 0, 0]);
    expect(pointAt(path, 0.8, out)[1]).toBeCloseTo(20, 9);
  });

  it('stays on the path for a share outside 0 to 1', () => {
    const out: Vec3 = [9, 9, 9];
    expect(pointAt(path, -3, out)).toEqual([0, 0, 0]);
    expect(pointAt(path, 7, out)).toEqual([100, 50, 0]);
    expect(pointAt(path, NaN, out)).toEqual([0, 0, 0]);
    expect(pointAt(cablePath([], 0), 0.5, out)).toEqual([0, 0, 0]);
  });
});

describe('endPosition', () => {
  const box: Box3 = [[0, 0, 0], [10, 20, 30]];
  const route: Vec3[] = [[1, 2, 3], [50, 2, 3], [50, 60, 3]];

  it('uses the position the guide gives', () => {
    expect(endPosition({ on: 'a', label: 'J1', at: [4, 5, 6] }, 'from', route, box, [0, 0, 0])).toEqual({ at: [4, 5, 6], rough: false });
  });

  it('else the first point of the route for the first end and the last for the other', () => {
    expect(endPosition({ on: 'a', label: 'J1' }, 'from', route, box, [0, 0, 0])).toEqual({ at: [1, 2, 3], rough: false });
    expect(endPosition({ on: 'a', label: 'J1' }, 'to', route, box, [0, 0, 0])).toEqual({ at: [50, 60, 3], rough: false });
  });

  it('else the spot on the part nearest the cable, and says that is rough', () => {
    expect(endPosition({ on: 'a', label: 'J1' }, 'from', undefined, box, [100, 10, -5])).toEqual({ at: [10, 10, 0], rough: true });
    expect(endPosition({ on: 'a', label: 'J1' }, 'to', [], box, [5, 5, 5])).toEqual({ at: [5, 5, 5], rough: true });
  });
});
