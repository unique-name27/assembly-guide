import { describe, expect, it } from 'vitest';
import { IDENTITY, boxDiagonal, boxDifference, boxOfPositions, det3, multiply, round, roundAll, transformBox, transformPoint, unionBox } from './matrix.mjs';

// 90 degrees about Z, then move by (10, 20, 30).
const TURN = [0, -1, 0, 10, 1, 0, 0, 20, 0, 0, 1, 30];
const MIRROR_X = [-1, 0, 0, 200, 0, 1, 0, 0, 0, 0, 1, 4];

describe('matrix helpers', () => {
  it('det3 is +1 for a rotation and -1 for a mirror', () => {
    expect(det3(IDENTITY)).toBe(1);
    expect(det3(TURN)).toBe(1);
    expect(det3(MIRROR_X)).toBe(-1);
  });

  it('transformPoint applies rotation then translation', () => {
    expect(transformPoint(TURN, [1, 0, 0])).toEqual([10, 21, 30]);
    expect(transformPoint(MIRROR_X, [30, 6, 20])).toEqual([170, 6, 24]);
  });

  it('multiply(a, b) applies b first', () => {
    const p = [3, 4, 5];
    expect(transformPoint(multiply(TURN, MIRROR_X), p)).toEqual(transformPoint(TURN, transformPoint(MIRROR_X, p)));
    expect(multiply(TURN, IDENTITY)).toEqual(TURN);
    expect(det3(multiply(TURN, MIRROR_X))).toBe(-1);
  });

  it('transformBox returns the box around all eight moved corners', () => {
    const box = [[0, 0, 0], [30, 6, 20]];
    expect(transformBox(TURN, box)).toEqual([[4, 20, 30], [10, 50, 50]]);
    expect(transformBox(MIRROR_X, box)).toEqual([[170, 0, 4], [200, 6, 24]]);
  });

  it('measures and combines boxes', () => {
    expect(boxDiagonal([[0, 0, 0], [3, 4, 12]])).toBe(13);
    expect(unionBox([[0, 0, 0], [1, 1, 1]], [[-2, 0.5, 0], [0.5, 3, 1]])).toEqual([[-2, 0, 0], [1, 3, 1]]);
    expect(boxOfPositions(new Float32Array([1, 2, 3, -1, 5, 0]))).toEqual([[-1, 2, 0], [1, 5, 3]]);
    expect(boxOfPositions(new Float32Array([1, 0, 0]), TURN)).toEqual([[10, 21, 30], [10, 21, 30]]);
    expect(boxDifference([[0, 0, 0], [1, 1, 1]], [[0, 0.25, 0], [1, 1, 0.5]])).toBe(0.5);
  });

  it('rounds without ever producing -0', () => {
    expect(round(1.23456789, 3)).toBe(1.235);
    expect(Object.is(round(-0.0000001, 3), 0)).toBe(true);
    expect(roundAll([0.1234567, -2.5], 6)).toEqual([0.123457, -2.5]);
  });
});
