// The parts of the engine's pictures that need no browser: the size asked for, fitting some
// points into a picture, the marks as shares of the picture, and one picture at a time.
import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { anyDrawn, createPictureQueue, fitPicture, markShares, PART_FOV_DEG, PICTURE_LEAST, PICTURE_MOST, pictureSize, stepLayout, threeQuarterDirection } from './pictures';
import { viewAxes } from './space';
import type { StepMark } from './steps/marks';

/** The eight corners of a box, three numbers each. */
function corners(low: [number, number, number], high: [number, number, number]): number[] {
  const out: number[] = [];
  for (let at = 0; at < 8; at++) out.push(at & 1 ? high[0] : low[0], at & 2 ? high[1] : low[1], at & 4 ? high[2] : low[2]);
  return out;
}

/** Where the points land on a picture of this aspect from the fitted place, as -1 to 1 across and up. */
function landed(points: number[], fit: NonNullable<ReturnType<typeof fitPicture>>, aspect: number) {
  const camera = new PerspectiveCamera(PART_FOV_DEG, aspect, fit.near, fit.far);
  camera.position.copy(fit.position);
  camera.lookAt(fit.target);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  const out: { x: number; y: number; z: number }[] = [];
  for (let at = 0; at < points.length; at += 3) {
    const seen = new Vector3(points[at], points[at + 1], points[at + 2]).project(camera);
    out.push({ x: seen.x, y: seen.y, z: seen.z });
  }
  return out;
}

describe('the size of a picture', () => {
  it('is whole pixels within the limits', () => {
    expect(pictureSize(640.4, 359.6)).toEqual({ width: 640, height: 360 });
    expect(pictureSize(2, 99999)).toEqual({ width: PICTURE_LEAST, height: PICTURE_MOST });
  });

  it('is no size at all for nothing, nought, less than nought or not a number', () => {
    for (const [width, height] of [
      [0, 100],
      [100, -1],
      [Number.NaN, 100],
      [100, Number.POSITIVE_INFINITY],
      ['640', 360],
      [undefined, undefined],
    ]) {
      expect(pictureSize(width, height)).toBeNull();
    }
  });

  it('lays a step out as a window half as big, with two drawing pixels to each of its pixels', () => {
    expect(stepLayout({ width: 1200, height: 801 })).toEqual({ width: 600, height: 400.5, ratio: 2 });
    // A picture too small for that is laid out at its own size.
    expect(stepLayout({ width: 20, height: 400 })).toEqual({ width: 20, height: 400, ratio: 1 });
  });
});

describe('the marks over a step picture', () => {
  const mark = (over: Partial<StepMark>): StepMark => ({ kind: 'number', label: '1', state: 'now', x: 0, y: 0, visible: true, strength: 1, covered: false, ...over });

  it('are shares of the picture from the top left, and only those on it', () => {
    const marks = [
      mark({ label: '1', x: 150, y: 100 }),
      mark({ label: '2', x: 600, y: 400, state: 'todo', covered: true }),
      mark({ label: '3', x: 10, y: 10, visible: false }),
      mark({ label: '4', x: 601, y: 10 }),
      mark({ kind: 'end', label: 'A', state: 'a', x: 300, y: 200, spotX: 330, spotY: 180 }),
      mark({ kind: 'here', label: 'Here', state: 'here', x: 300, y: 100, width: 120, height: 40 }),
    ];
    expect(markShares(marks, 600, 400)).toEqual([
      { kind: 'number', label: '1', x: 0.25, y: 0.25, state: 'now', covered: false },
      { kind: 'number', label: '2', x: 1, y: 1, state: 'todo', covered: true },
      { kind: 'end', label: 'A', x: 0.5, y: 0.5, state: 'a', covered: false, spotX: 0.55, spotY: 0.45 },
      { kind: 'here', label: 'Here', x: 0.5, y: 0.25, state: 'here', covered: false, width: 0.2, height: 0.1 },
    ]);
  });

  it('are none for a picture with no size', () => {
    expect(markShares([mark({ x: 1, y: 1 })], 0, 400)).toEqual([]);
  });
});

describe('fitting parts into a picture', () => {
  const box = corners([-50, 0, -20], [50, 30, 20]);
  const axes = viewAxes({ up: '+Y', front: '+Z' });

  for (const [width, height] of [
    [160, 120],
    [120, 160],
    [300, 60],
  ] as const) {
    it(`keeps every corner inside a ${width} x ${height} picture, and fills it as far as the margin lets it`, () => {
      const aspect = width / height;
      const direction = threeQuarterDirection(axes, width, height);
      const fit = fitPicture(box, direction, PART_FOV_DEG, aspect, 0.05);
      expect(fit).not.toBeNull();
      if (!fit) return;
      const seen = landed(box, fit, aspect);
      const inside = 1 - 2 * 0.05 + 1e-6;
      for (const point of seen) {
        expect(Math.abs(point.x)).toBeLessThanOrEqual(inside);
        expect(Math.abs(point.y)).toBeLessThanOrEqual(inside);
        // In front of the camera and inside its near and far planes.
        expect(point.z).toBeGreaterThan(-1);
        expect(point.z).toBeLessThan(1);
      }
      // Tight: the box reaches the margin at both ends of one way across the picture.
      const left = Math.min(...seen.map((point) => point.x));
      const right = Math.max(...seen.map((point) => point.x));
      const bottom = Math.min(...seen.map((point) => point.y));
      const top = Math.max(...seen.map((point) => point.y));
      const acrossFull = -left > inside - 0.001 && right > inside - 0.001;
      const upFull = -bottom > inside - 0.001 && top > inside - 0.001;
      expect(acrossFull || upFull).toBe(true);
    });
  }

  it('sees the parts from the front, a little to the right and from above', () => {
    const direction = threeQuarterDirection(axes, 160, 120);
    expect(direction.length()).toBeCloseTo(1, 9);
    expect(direction.dot(axes.front)).toBeGreaterThan(0);
    expect(direction.dot(axes.right)).toBeGreaterThan(0);
    expect(direction.dot(axes.up)).toBeGreaterThan(0);
  });

  it('stands back a little from a single point, and gives up on nothing or a picture with no size', () => {
    const one = fitPicture([5, 5, 5], new Vector3(0, 0, 1), PART_FOV_DEG, 1);
    expect(one?.distance).toBeGreaterThan(0);
    expect(one?.target.toArray()).toEqual([5, 5, 5]);
    expect(fitPicture([], new Vector3(0, 0, 1), PART_FOV_DEG, 1)).toBeNull();
    expect(fitPicture(box, new Vector3(0, 0, 1), PART_FOV_DEG, 0)).toBeNull();
    expect(fitPicture(box, new Vector3(0, 0, 0), PART_FOV_DEG, 1)).toBeNull();
  });

  it('can look from straight above', () => {
    const fit = fitPicture(box, new Vector3(0, 1, 0), PART_FOV_DEG, 1);
    expect(fit).not.toBeNull();
    if (fit) for (const point of landed(box, fit, 1)) expect(Math.abs(point.x)).toBeLessThanOrEqual(1);
  });
});

describe('one picture at a time', () => {
  it('runs each job after the one before it has finished, and turns a failure into the fallback', async () => {
    const queue = createPictureQueue();
    const order: string[] = [];
    let release = () => {};
    const first = queue(
      () =>
        new Promise<string>((done) => {
          order.push('first starts');
          release = () => {
            order.push('first ends');
            done('one');
          };
        }),
      'none',
    );
    const second = queue(() => {
      order.push('second starts');
      throw new Error('no context');
    }, 'none');
    const third = queue(() => {
      order.push('third starts');
      return 'three';
    }, 'none');
    await Promise.resolve();
    await Promise.resolve();
    expect(order).toEqual(['first starts']);
    release();
    expect(await Promise.all([first, second, third])).toEqual(['one', 'none', 'three']);
    expect(order).toEqual(['first starts', 'first ends', 'second starts', 'third starts']);
  });
});

describe('a picture of parts with nothing in it', () => {
  it('is told apart from one with something drawn', () => {
    expect(anyDrawn(new Uint8Array(16))).toBe(false);
    const pixels = new Uint8Array(16);
    pixels[11] = 1;
    expect(anyDrawn(pixels)).toBe(true);
  });
});
