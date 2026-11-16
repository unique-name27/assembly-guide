// Checks the CAD-to-screen conventions the whole viewer rests on: matrix layout, which way is up,
// and where "front" and "right" end up.
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { boxFromTuple, lineMeetsBox, matrixFromMat34, uprightRotation, viewAxes } from './space';

const near = (actual: Vector3, expected: [number, number, number]) => {
  expect(actual.x).toBeCloseTo(expected[0], 9);
  expect(actual.y).toBeCloseTo(expected[1], 9);
  expect(actual.z).toBeCloseTo(expected[2], 9);
};

describe('matrixFromMat34', () => {
  it('reads the 12 numbers row by row, with the translation in the fourth column', () => {
    // Quarter turn about Z (x -> y, y -> -x), then move by (10, 20, 30).
    const matrix = matrixFromMat34([0, -1, 0, 10, 1, 0, 0, 20, 0, 0, 1, 30]);
    near(new Vector3(1, 0, 0).applyMatrix4(matrix), [10, 21, 30]);
    near(new Vector3(0, 1, 0).applyMatrix4(matrix), [9, 20, 30]);
    near(new Vector3(0, 0, 5).applyMatrix4(matrix), [10, 20, 35]);
  });
});

describe('boxFromTuple', () => {
  it('keeps min and max', () => {
    const box = boxFromTuple([
      [1, 2, 3],
      [4, 5, 6],
    ]);
    near(box.min, [1, 2, 3]);
    near(box.max, [4, 5, 6]);
  });
});

describe('uprightRotation', () => {
  it('turns CAD +Z into screen-up without mirroring', () => {
    const rotation = uprightRotation('+Z');
    near(new Vector3(0, 0, 1).applyQuaternion(rotation), [0, 1, 0]);
    near(new Vector3(1, 0, 0).applyQuaternion(rotation), [1, 0, 0]);
    near(new Vector3(0, -1, 0).applyQuaternion(rotation), [0, 0, 1]);
  });

  it('leaves a +Y-up model alone', () => {
    near(new Vector3(1, 2, 3).applyQuaternion(uprightRotation('+Y')), [1, 2, 3]);
  });
});

describe('viewAxes', () => {
  it('puts a -Y front towards the default camera side, with CAD +X on the viewer’s right', () => {
    const axes = viewAxes({ up: '+Z', front: '-Y' });
    near(axes.front, [0, 0, 1]);
    near(axes.right, [1, 0, 0]);
    near(axes.up, [0, 1, 0]);
  });

  it('follows a front on another side', () => {
    const axes = viewAxes({ up: '+Z', front: '+X' });
    near(axes.front, [1, 0, 0]);
    near(axes.right, [0, 0, -1]);
  });

  it('still gives a usable front when the file names the up axis as the front', () => {
    const axes = viewAxes({ up: '+Z', front: '+Z' });
    expect(Math.abs(axes.front.dot(axes.up))).toBeLessThan(1e-9);
    expect(axes.right.length()).toBeCloseTo(1, 9);
  });
});

describe('lineMeetsBox', () => {
  // Two boxes in one list: a 10 mm cube at the origin corner, and a flat plate well away from it.
  const boxes = [0, 0, 0, 10, 10, 10, 100, 100, 50, 300, 200, 52];
  const line = (from: [number, number, number], to: [number, number, number], at = 0, slack = 0): boolean => lineMeetsBox(boxes, at, new Vector3(...from), new Vector3(...to), slack);

  it('finds a line that passes through a box, ends inside it or starts inside it', () => {
    expect(line([-5, 5, 5], [15, 5, 5])).toBe(true);
    expect(line([-5, 5, 5], [5, 5, 5])).toBe(true);
    expect(line([5, 5, 5], [50, 60, 70])).toBe(true);
    expect(line([-5, -5, -5], [15, 15, 15])).toBe(true); // corner to corner
    expect(line([200, 150, 500], [200, 150, -500], 6)).toBe(true); // straight down through the plate
  });

  it('does not find a line that passes beside a box, stops short of it or starts past it', () => {
    expect(line([-5, 11, 5], [15, 11, 5])).toBe(false);
    expect(line([-5, 5, 5], [-1, 5, 5])).toBe(false);
    expect(line([11, 5, 5], [30, 5, 5])).toBe(false);
    expect(line([-5, 5, 5], [5, 16, 5])).toBe(false); // cuts across in front of a corner without touching it
    expect(line([200, 150, 500], [200, 150, 53], 6)).toBe(false); // stops above the plate
    expect(line([-5, 5, 5], [15, 5, 5], 6)).toBe(false); // the other box
  });

  it('counts a near miss as a touch when given some slack', () => {
    expect(line([-5, 10.04, 5], [15, 10.04, 5])).toBe(false);
    expect(line([-5, 10.04, 5], [15, 10.04, 5], 0, 0.05)).toBe(true);
    expect(line([200, 150, 500], [200, 150, 52.03], 6, 0.05)).toBe(true);
  });

  it('handles a line that runs along an axis, and one with no length', () => {
    expect(line([5, 5, -20], [5, 5, 20])).toBe(true);
    expect(line([5, 12, -20], [5, 12, 20])).toBe(false);
    expect(line([5, 5, 5], [5, 5, 5])).toBe(true);
    expect(line([50, 5, 5], [50, 5, 5])).toBe(false);
  });
});
