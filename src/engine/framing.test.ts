// Checks the camera-distance arithmetic used when a part is selected.
import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  addToLimits,
  ANGLED_TALL,
  ANGLED_TALL_APART,
  ANGLED_WIDE,
  ANGLED_WIDE_APART,
  angledView,
  distanceForSpan,
  fitCentredFor,
  fitDistanceFor,
  fitEdges,
  fitFromLimits,
  liftedView,
  noLimits,
  otherSides,
  reachOfBoxes,
  selectionDistance,
  spanAtDistance,
  spanLimit,
  spanTarget,
  tiltOfView,
  turnedView,
  type SideTries,
  type ViewDirection,
} from './framing';

const FOV = 32; // the viewer's camera
const HEIGHT = 540;

describe('spanAtDistance and distanceForSpan', () => {
  it('are each other\'s inverse', () => {
    const distance = distanceForSpan(10, 140, FOV, HEIGHT);
    expect(spanAtDistance(10, distance, FOV, HEIGHT)).toBeCloseTo(140, 9);
  });

  it('match the camera geometry: at 1 unit away with a 90 degree view, 2 units fill the height', () => {
    expect(spanAtDistance(2, 1, 90, 600)).toBeCloseTo(600, 9);
    expect(distanceForSpan(2, 600, 90, 600)).toBeCloseTo(1, 9);
  });

  it('halve the size on screen when the distance doubles', () => {
    expect(spanAtDistance(10, 200, FOV, HEIGHT)).toBeCloseTo(spanAtDistance(10, 100, FOV, HEIGHT) / 2, 9);
  });

  it('give no limit when a size, span or view height is missing', () => {
    expect(distanceForSpan(0, 140, FOV, HEIGHT)).toBe(Infinity);
    expect(distanceForSpan(10, 0, FOV, HEIGHT)).toBe(Infinity);
    expect(distanceForSpan(10, 140, FOV, 0)).toBe(Infinity);
  });
});

describe('spanTarget', () => {
  it('keeps the wanted size on a normal screen', () => {
    expect(spanTarget(140, 632, 474)).toBe(140);
  });
  it('asks for less on a small screen, so one screw does not fill it', () => {
    expect(spanTarget(140, 360, 300)).toBeCloseTo(105, 9);
  });
  it('keeps the wanted size when the free area is not known yet', () => {
    expect(spanTarget(140, 0, 0)).toBe(140);
  });
});

describe('selectionDistance', () => {
  it('keeps the surroundings for an ordinary part', () => {
    // The part is already big enough at the context distance, so nothing changes.
    expect(selectionDistance(300, 900, 2500)).toBe(900);
  });
  it('moves in on a small part until it is big enough', () => {
    expect(selectionDistance(20, 900, 66)).toBe(66);
  });
  it('never goes closer than the room the part needs', () => {
    expect(selectionDistance(80, 900, 66)).toBe(80);
  });
  it('leaves the framing alone when there is no span to aim for', () => {
    expect(selectionDistance(20, 900, Infinity)).toBe(900);
  });
});

describe('a small screw in a rack-sized model', () => {
  // The stand-in's M3 screw is about 5.6 mm across and 6 mm long, in a box 9.9 mm corner to corner,
  // in a model 934 mm corner to corner. Framed with 40% of the model around it, it used to be about
  // 8 pixels wide.
  const across = 5.594; // what the camera sees: the screw's real width
  const boxDiagonal = Math.hypot(5.594, 5.594, 6);
  const contextDistance = 1100; // roughly where 40% of the model fits a 960 x 540 view
  const wanted = spanTarget(44, 352, 416); // the free area with the details card showing
  const roomDistance = distanceForSpan(boxDiagonal, 280, FOV, HEIGHT); // the closest allowed: the screw's whole box still fits the free area

  it('was a speck at the old distance', () => {
    expect(spanAtDistance(across, contextDistance, FOV, HEIGHT)).toBeLessThan(10);
  });

  it('asks for the part itself to be 44 pixels across in that free area', () => {
    expect(wanted).toBe(44);
  });

  it('is that size when the camera measures the screw itself', () => {
    const distance = selectionDistance(roomDistance, contextDistance, distanceForSpan(across, wanted, FOV, HEIGHT));
    expect(spanAtDistance(across, distance, FOV, HEIGHT)).toBeCloseTo(wanted, 6);
    // ...and the view still shows several screw-widths of the model around it.
    expect(spanAtDistance(across, distance, FOV, HEIGHT)).toBeLessThan(HEIGHT / 3);
  });

  it('stops while a good share of the machine is still in view, because 44 pixels of screw leaves almost none', () => {
    // At the distance where the screw is 44 px across, the 352 px wide free area shows this much machine:
    const shown = (352 / 44) * across;
    expect(shown).toBeLessThan(50); // millimetres, of a machine 800 mm long
    // So the engine gives the camera a floor: room for a quarter of the model (about 230 mm of a 934 mm model).
    const floorDistance = distanceForSpan(934 * 0.25, 352 * 0.92, FOV, HEIGHT);
    const distance = selectionDistance(floorDistance, contextDistance, distanceForSpan(across, wanted, FOV, HEIGHT));
    expect(distance).toBe(floorDistance);
    // The screw is then small but well clear of a speck, and its ring and name tag mark it.
    expect(spanAtDistance(across, distance, FOV, HEIGHT)).toBeGreaterThan(5);
    expect(spanAtDistance(across, distance, FOV, HEIGHT)).toBeLessThan(wanted);
  });

  it('came out a third too small when the box diagonal was measured instead', () => {
    const distance = selectionDistance(roomDistance, contextDistance, distanceForSpan(boxDiagonal, wanted, FOV, HEIGHT));
    expect(spanAtDistance(across, distance, FOV, HEIGHT)).toBeLessThan(wanted * 0.7);
  });
});

describe('fitDistanceFor', () => {
  // Checked against three.js's own camera: at the distance returned every point is inside the
  // window, and a little closer at least one is outside.
  const target = new Vector3(40, 120, -30);
  const direction = new Vector3(0.8, 0.62, 1).normalize();
  const cloud = (count: number, spread: number): Vector3[] => {
    let seed = 7;
    const next = (): number => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647 - 0.5;
    };
    return Array.from({ length: count }, () => new Vector3(target.x + next() * spread, target.y + next() * spread * 0.4, target.z + next() * spread * 1.6));
  };

  const setUp = (width: number, height: number, shift: { x: number; y: number }) => {
    const camera = new PerspectiveCamera(FOV, width / height, 1, 1e6);
    if (shift.x !== 0 || shift.y !== 0) camera.setViewOffset(width, height, -shift.x, -shift.y, width, height);
    camera.updateProjectionMatrix();
    camera.position.copy(target).addScaledVector(direction, 1000);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const e = camera.matrixWorld.elements;
    const right = new Vector3(e[0], e[1], e[2]);
    const up = new Vector3(e[4], e[5], e[6]);
    const p = camera.projectionMatrix.elements;
    const lens = { scaleX: p[0] ?? 0, scaleY: p[5] ?? 0, shiftX: p[8] ?? 0, shiftY: p[9] ?? 0 };
    const relative = (points: Vector3[]): number[] =>
      points.flatMap((point) => {
        const from = point.clone().sub(target);
        return [from.dot(right), from.dot(up), from.dot(direction)];
      });
    const allInside = (points: Vector3[], distance: number, window: { minX: number; maxX: number; minY: number; maxY: number }): boolean => {
      camera.position.copy(target).addScaledVector(direction, distance);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      const slack = 1e-9;
      return points.every((point) => {
        const seen = point.clone().project(camera);
        return seen.x >= window.minX - slack && seen.x <= window.maxX + slack && seen.y >= window.minY - slack && seen.y <= window.maxY + slack;
      });
    };
    return { lens, relative, allInside };
  };

  it('finds the closest distance from which every point is in the whole picture', () => {
    const { lens, relative, allInside } = setUp(960, 540, { x: 0, y: 0 });
    const window = { minX: -1, maxX: 1, minY: -1, maxY: 1 };
    const points = cloud(400, 500);
    const distance = fitDistanceFor(relative(points), points.length, lens, window);
    expect(distance).not.toBeNull();
    expect(allInside(points, distance ?? 0, window)).toBe(true);
    expect(allInside(points, (distance ?? 0) * 0.999, window)).toBe(false);
  });

  it('does the same for a window off to one side of a picture that is pushed aside (panels on the left and at the bottom)', () => {
    // 328 px of panel on the left and 130 px of dock at the bottom of a 960 x 540 canvas, with a margin.
    const insets = { left: 328, right: 0, top: 0, bottom: 130 };
    const shift = { x: (insets.left - insets.right) / 2, y: (insets.top - insets.bottom) / 2 };
    const { lens, relative, allInside } = setUp(960, 540, shift);
    const window = { minX: -1 + (2 * insets.left) / 960 + 0.1, maxX: 1 - 0.1, minY: -1 + (2 * insets.bottom) / 540 + 0.08, maxY: 1 - 0.08 };
    const points = cloud(400, 800);
    const distance = fitDistanceFor(relative(points), points.length, lens, window);
    expect(distance).not.toBeNull();
    expect(allInside(points, distance ?? 0, window)).toBe(true);
    expect(allInside(points, (distance ?? 0) * 0.999, window)).toBe(false);
  });

  it('needs twice the distance for points twice as far to the side', () => {
    const { lens } = setUp(960, 540, { x: 0, y: 0 });
    const window = { minX: -1, maxX: 1, minY: -1, maxY: 1 };
    // Two points level with the target, one to each side of it along the camera's own right.
    const pair = (half: number): number[] => [-half, 0, 0, half, 0, 0];
    const near = fitDistanceFor(pair(100), 2, lens, window) ?? 0;
    const far = fitDistanceFor(pair(200), 2, lens, window) ?? 0;
    expect(near).toBeGreaterThan(0);
    expect(far).toBeCloseTo(near * 2, 9);
  });

  it('gives no answer when the window does not hold the spot the camera looks at', () => {
    const { lens } = setUp(960, 540, { x: 0, y: 0 });
    expect(fitDistanceFor([0, 0, 0], 1, lens, { minX: 0.2, maxX: 1, minY: -1, maxY: 1 })).toBeNull();
    expect(fitDistanceFor([0, 0, 0], 1, lens, { minX: -1, maxX: 1, minY: -1, maxY: -0.1 })).toBeNull();
  });

  it('is 0 for no points at all', () => {
    const { lens } = setUp(960, 540, { x: 0, y: 0 });
    expect(fitDistanceFor([], 0, lens, { minX: -1, maxX: 1, minY: -1, maxY: 1 })).toBe(0);
  });
});

describe('fitCentredFor', () => {
  // Checked against three.js's own camera: with the camera slid as told, every point is inside
  // the window, the points touch both edges of the window in the direction that limits the fit,
  // and it is never further away than the fit that cannot slide.
  const target = new Vector3(40, 120, -30);
  const direction = new Vector3(0.9, 0.75, 1).normalize();
  const cloud = (count: number, spread: number): Vector3[] => {
    let seed = 11;
    const next = (): number => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647 - 0.5;
    };
    // Lopsided on purpose: most of it lies to one side of the target and above it.
    return Array.from({ length: count }, () => new Vector3(target.x + (next() + 0.3) * spread, target.y + (next() + 0.4) * spread * 0.6, target.z + next() * spread * 1.8));
  };

  const setUp = (width: number, height: number, shift: { x: number; y: number }) => {
    const camera = new PerspectiveCamera(FOV, width / height, 1, 1e6);
    if (shift.x !== 0 || shift.y !== 0) camera.setViewOffset(width, height, -shift.x, -shift.y, width, height);
    camera.updateProjectionMatrix();
    camera.position.copy(target).addScaledVector(direction, 1000);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const e = camera.matrixWorld.elements;
    const right = new Vector3(e[0], e[1], e[2]);
    const up = new Vector3(e[4], e[5], e[6]);
    const p = camera.projectionMatrix.elements;
    const lens = { scaleX: p[0] ?? 0, scaleY: p[5] ?? 0, shiftX: p[8] ?? 0, shiftY: p[9] ?? 0 };
    const relative = (points: Vector3[]): number[] =>
      points.flatMap((point) => {
        const from = point.clone().sub(target);
        return [from.dot(right), from.dot(up), from.dot(direction)];
      });
    /** Where the points land in the picture with the camera `distance` away and slid by `across` and `upward`. */
    const seen = (points: Vector3[], distance: number, across: number, upward: number) => {
      const lookAt = target.clone().addScaledVector(right, across).addScaledVector(up, upward);
      camera.position.copy(lookAt).addScaledVector(direction, distance);
      camera.lookAt(lookAt);
      camera.updateMatrixWorld();
      const xs = points.map((point) => point.clone().project(camera).x);
      const ys = points.map((point) => point.clone().project(camera).y);
      return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
    };
    return { lens, relative, seen, right, up };
  };

  const cases = [
    { name: 'the whole picture', size: [960, 540] as const, shift: { x: 0, y: 0 }, window: { minX: -1, maxX: 1, minY: -1, maxY: 1 } },
    {
      name: 'a window beside a panel on the left and above a dock, in a picture pushed aside',
      size: [960, 540] as const,
      shift: { x: 158, y: -63 },
      window: { minX: -1 + (2 * 316) / 960 + 0.05, maxX: 1 - 0.05, minY: -1 + (2 * 126) / 540 + 0.03, maxY: 1 - 0.03 },
    },
    { name: 'a tall phone-sized window', size: [375, 812] as const, shift: { x: 0, y: -123 }, window: { minX: -0.92, maxX: 0.92, minY: -1 + (2 * 246) / 812 + 0.05, maxY: 0.95 } },
  ];

  for (const each of cases) {
    it(`fits lopsided points tightly into ${each.name}`, () => {
      const { lens, relative, seen } = setUp(each.size[0], each.size[1], each.shift);
      const points = cloud(300, 700);
      const fit = fitCentredFor(relative(points), points.length, lens, each.window);
      expect(fit).not.toBeNull();
      if (!fit) return;
      const box = seen(points, fit.distance, fit.across, fit.upward);
      const slack = 1e-9;
      expect(box.minX).toBeGreaterThanOrEqual(each.window.minX - slack);
      expect(box.maxX).toBeLessThanOrEqual(each.window.maxX + slack);
      expect(box.minY).toBeGreaterThanOrEqual(each.window.minY - slack);
      expect(box.maxY).toBeLessThanOrEqual(each.window.maxY + slack);
      // The points reach both edges of the window across it, or both edges up and down: no slack is left to take out.
      const fillsAcross = Math.abs(box.minX - each.window.minX) < 1e-6 && Math.abs(box.maxX - each.window.maxX) < 1e-6;
      const fillsUpward = Math.abs(box.minY - each.window.minY) < 1e-6 && Math.abs(box.maxY - each.window.maxY) < 1e-6;
      expect(fillsAcross || fillsUpward).toBe(true);
      // It is never further away than the fit that keeps the camera looking at the same spot.
      const plain = fitDistanceFor(relative(points), points.length, lens, each.window);
      if (plain !== null) expect(fit.distance).toBeLessThanOrEqual(plain + 1e-9);
    });
  }

  it('needs a third of the distance for two points that both lie to one side of the target', () => {
    const { lens } = setUp(960, 540, { x: 0, y: 0 });
    const window = { minX: -1, maxX: 1, minY: -1, maxY: 1 };
    // Level with the target, 100 and 300 to its right: without sliding the far one sets the distance;
    // with the camera slid over to the middle of the two, each is only 100 from the middle.
    const pair = [100, 0, 0, 300, 0, 0];
    const fit = fitCentredFor(pair, 2, lens, window);
    const plain = fitDistanceFor(pair, 2, lens, window) ?? 0;
    expect(plain).toBeGreaterThan(0);
    expect(fit?.distance).toBeCloseTo(plain / 3, 9);
    expect(fit?.across).toBeCloseTo(200, 9);
    expect(fit?.upward).toBeCloseTo(0, 9);
  });

  it('slides to a single point and stops in front of it', () => {
    const { lens } = setUp(960, 540, { x: 0, y: 0 });
    const fit = fitCentredFor([120, -40, 30], 1, lens, { minX: -1, maxX: 1, minY: -1, maxY: 1 });
    expect(fit?.across).toBeCloseTo(120, 9);
    expect(fit?.upward).toBeCloseTo(-40, 9);
    expect(fit?.distance).toBeCloseTo(30, 9);
  });

  it('gives no answer for a window with no size, and nothing to do for no points', () => {
    const { lens } = setUp(960, 540, { x: 0, y: 0 });
    expect(fitCentredFor([0, 0, 0], 1, lens, { minX: 0.4, maxX: 0.4, minY: -1, maxY: 1 })).toBeNull();
    expect(fitCentredFor([], 0, lens, { minX: -1, maxX: 1, minY: -1, maxY: 1 })).toEqual({ distance: 0, across: 0, upward: 0 });
  });

  it('fits a crowd of boxes from how far they reach along four directions, exactly as from all their corners', () => {
    // What the camera does for a model of thousands of parts: no corner is listed, and the four
    // numbers stay the same when the camera slides.
    const { lens, relative, right, up } = setUp(960, 540, { x: 158, y: -63 });
    const window = { minX: -1 + (2 * 316) / 960 + 0.05, maxX: 1 - 0.05, minY: -1 + (2 * 126) / 540 + 0.03, maxY: 1 - 0.03 };
    const edges = fitEdges(lens, window);
    expect(edges).not.toBeNull();
    if (!edges) return;
    let seed = 5;
    const next = (): number => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const boxes: number[] = [];
    const corners: Vector3[] = [];
    for (let i = 0; i < 400; i++) {
      const low = [target.x + (next() - 0.2) * 900, target.y + (next() - 0.1) * 500, target.z + (next() - 0.5) * 1400];
      const high = [(low[0] ?? 0) + next() * 120, (low[1] ?? 0) + next() * 60, (low[2] ?? 0) + next() * 200];
      boxes.push(...low, ...high);
      for (let corner = 0; corner < 8; corner++) corners.push(new Vector3((corner & 1 ? high : low)[0], (corner & 2 ? high : low)[1], (corner & 4 ? high : low)[2]));
    }
    const fromCorners = fitCentredFor(relative(corners), corners.length, lens, window);
    const directions = [
      right.clone().addScaledVector(direction, edges.right),
      right.clone().negate().addScaledVector(direction, edges.left),
      up.clone().addScaledVector(direction, edges.top),
      up.clone().negate().addScaledVector(direction, edges.bottom),
    ];
    const reach: number[] = [];
    expect(reachOfBoxes(boxes, 400, directions.flatMap((each) => each.toArray()), reach)).toBe(true);
    // Measured from the point the camera looks at.
    const from = directions.map((each, index) => (reach[index] ?? 0) - target.dot(each));
    const fromReach = fitFromLimits({ lowAcross: from[0] ?? 0, highAcross: -(from[1] ?? 0), lowUpward: from[2] ?? 0, highUpward: -(from[3] ?? 0) }, edges);
    expect(fromReach.distance).toBeCloseTo(fromCorners?.distance ?? -1, 6);
    expect(fromReach.across).toBeCloseTo(fromCorners?.across ?? -1, 6);
    expect(fromReach.upward).toBeCloseTo(fromCorners?.upward ?? -1, 6);
    expect(fromReach.distance).toBeGreaterThan(500);
    // More points join one at a time (the words on the floor), and no boxes means no answer.
    const limits = noLimits();
    addToLimits(limits, edges, 120, -40, 30);
    expect(fitFromLimits(limits, edges)).toEqual(fitCentredFor([120, -40, 30], 1, lens, window));
    expect(fitFromLimits(noLimits(), edges)).toEqual({ distance: 0, across: 0, upward: 0 });
    expect(reachOfBoxes([], 0, [1, 0, 0], reach)).toBe(false);
  });
});

describe('angledView as the model is blown apart', () => {
  it('is the assembled view at 0 and the blown-apart view at 1', () => {
    expect(angledView(644, 414, 0)).toEqual(angledView(644, 414));
    expect(angledView(644, 414, 1)).toEqual({ turn: ANGLED_WIDE_APART.turn, tilt: ANGLED_WIDE_APART.tilt });
    expect(angledView(375, 566, 1)).toEqual({ turn: ANGLED_TALL_APART.turn, tilt: ANGLED_TALL_APART.tilt });
  });

  it('in a wide area comes further round to the side and a little higher, without ever looking from the back or from straight above', () => {
    expect(ANGLED_WIDE_APART.turn).toBeGreaterThan(ANGLED_WIDE.turn);
    expect(ANGLED_WIDE_APART.turn).toBeLessThan(85);
    expect(ANGLED_WIDE_APART.tilt).toBeGreaterThanOrEqual(ANGLED_WIDE.tilt);
    expect(ANGLED_WIDE_APART.tilt).toBeLessThan(50);
  });

  it('swings smoothly: every step of the slider turns the camera a little, never back, and never by a jump', () => {
    let last = angledView(644, 414, 0);
    let biggest = 0;
    for (let i = 1; i <= 100; i++) {
      const now = angledView(644, 414, i / 100);
      expect(now.turn).toBeGreaterThanOrEqual(last.turn);
      expect(now.tilt).toBeGreaterThanOrEqual(last.tilt);
      biggest = Math.max(biggest, now.turn - last.turn, now.tilt - last.tilt);
      last = now;
    }
    // Twenty degrees over a hundred steps: no step is more than a third of a degree.
    expect(biggest).toBeLessThan(0.34);
    // It starts and stops gently: the first and last hundredths barely move it.
    expect(angledView(644, 414, 0.01).turn - angledView(644, 414, 0).turn).toBeLessThan(0.02);
    expect(angledView(644, 414, 1).turn - angledView(644, 414, 0.99).turn).toBeLessThan(0.02);
  });

  it('gives a tall area a blown-apart view of its own: round towards the side, but less far than a wide area, and no higher', () => {
    // From in front, the row of cards at the back of a blown-apart machine is half under its lid.
    expect(ANGLED_TALL_APART.turn).toBeGreaterThanOrEqual(ANGLED_TALL.turn + 15);
    // The machine's length then runs across a narrow picture: every degree further round draws it smaller.
    expect(ANGLED_TALL_APART.turn).toBeLessThan(ANGLED_WIDE_APART.turn);
    // From higher up the lifted lid covers the first cards of the row again.
    expect(ANGLED_TALL_APART.tilt).toBeLessThanOrEqual(ANGLED_TALL.tilt);
    expect(ANGLED_TALL_APART.tilt).toBeGreaterThan(25);
    // It swings there with the model, never back, starting and stopping gently.
    let last = angledView(375, 566, 0);
    expect(last).toEqual(angledView(375, 566));
    for (let i = 1; i <= 100; i++) {
      const now = angledView(375, 566, i / 100);
      expect(now.turn).toBeGreaterThanOrEqual(last.turn);
      expect(now.turn - last.turn).toBeLessThan(0.34);
      last = now;
    }
    expect(angledView(375, 566, 0.01).turn - angledView(375, 566, 0).turn).toBeLessThan(0.02);
    // A window between the two shapes gets a view between the two.
    const between = angledView(550, 500, 1);
    expect(between.turn).toBeGreaterThan(ANGLED_TALL_APART.turn);
    expect(between.turn).toBeLessThan(ANGLED_WIDE_APART.turn);
  });

  it('treats an amount it cannot use as assembled', () => {
    expect(angledView(644, 414, Number.NaN)).toEqual(angledView(644, 414));
    expect(angledView(644, 414, 7)).toEqual(angledView(644, 414, 1));
    expect(angledView(644, 414, -2)).toEqual(angledView(644, 414, 0));
  });
});

describe('spanLimit', () => {
  it('is half the short side of the free area, whichever way round it is', () => {
    expect(spanLimit(353, 415)).toBe(176.5);
    expect(spanLimit(375, 560)).toBe(187.5);
    expect(spanLimit(800, 200, 0.25)).toBe(50);
  });

  it('sets no limit when there is no free area to speak of', () => {
    expect(spanLimit(0, 400)).toBe(Infinity);
    expect(spanLimit(-5, -5)).toBe(Infinity);
  });
});

describe('angledView', () => {
  it('looks more from the side in a wide free area and more from the front, and from higher, in a tall one', () => {
    const wide = angledView(644, 414);
    const tall = angledView(375, 566);
    expect(wide).toEqual({ turn: ANGLED_WIDE.turn, tilt: ANGLED_WIDE.tilt });
    expect(tall).toEqual({ turn: ANGLED_TALL.turn, tilt: ANGLED_TALL.tilt });
    expect(wide.turn).toBeGreaterThan(tall.turn);
    expect(tall.tilt).toBeGreaterThan(wide.tilt);
  });

  it('is high enough everywhere for the layers of a blow-up to read as layers, and never straight down', () => {
    for (const [width, height] of [
      [300, 900],
      [375, 566],
      [500, 500],
      [644, 414],
      [1600, 500],
    ] as const) {
      const { turn, tilt } = angledView(width, height);
      expect(tilt).toBeGreaterThanOrEqual(34);
      expect(tilt).toBeLessThanOrEqual(45);
      expect(turn).toBeGreaterThanOrEqual(25);
      expect(turn).toBeLessThanOrEqual(60);
    }
  });

  it('changes smoothly in between, and has an answer before the free area is known', () => {
    const middle = angledView(550, 500);
    expect(middle.turn).toBeGreaterThan(ANGLED_TALL.turn);
    expect(middle.turn).toBeLessThan(ANGLED_WIDE.turn);
    expect(angledView(0, 0)).toEqual({ turn: ANGLED_WIDE.turn, tilt: ANGLED_WIDE.tilt });
  });
});

describe('looking at a part from another side', () => {
  // The machine's right-hand side is +x, its front +z, up +y.
  const RIGHT: ViewDirection = [1, 0, 0];
  const rad = (deg: number): number => (deg * Math.PI) / 180;
  /** The direction towards a camera `turn` degrees round from straight in front and `tilt` degrees up. */
  const from = (turn: number, tilt: number): ViewDirection => [Math.sin(rad(turn)) * Math.cos(rad(tilt)), Math.sin(rad(tilt)), Math.cos(rad(turn)) * Math.cos(rad(tilt))];
  const turnOf = (direction: ViewDirection): number => (Math.atan2(direction[0], direction[2]) * 180) / Math.PI;
  const where = (direction: ViewDirection): [number, number] => [Math.round(turnOf(direction)), Math.round(tiltOfView(direction))];
  const TRIES: SideTries = { lifts: [-12, 12, -24, 24], lowest: 10, highest: 75, turns: [45, -45], planDeg: 78 };

  it('knows how high a view is', () => {
    expect(tiltOfView(from(72, 40))).toBeCloseTo(40, 9);
    expect(tiltOfView([0, 1, 0])).toBe(90);
    expect(tiltOfView([0, 0, 1])).toBe(0);
  });

  it('tries a little lower and higher first, then round to either side, then the same place on the other side of the machine', () => {
    const sides = otherSides(from(72, 40), RIGHT, TRIES);
    expect(sides.map(where)).toEqual([
      [72, 28],
      [72, 52],
      [72, 16],
      [72, 64],
      [117, 40],
      [27, 40],
      [-72, 40],
    ]);
    for (const side of sides) expect(Math.hypot(...side)).toBeCloseTo(1, 12);
  });

  it('never sends the camera lower or higher than its limits, and does not try the same height twice', () => {
    // From 70 degrees up: 12 and 24 higher are both held to 75, which is tried once.
    expect(otherSides(from(72, 70), RIGHT, TRIES).map(where)).toEqual([
      [72, 58],
      [72, 75],
      [72, 46],
      [117, 70],
      [27, 70],
      [-72, 70],
    ]);
    // From 12 degrees up: lower is held to 10, which is as good as where the camera already is.
    expect(otherSides(from(72, 12), RIGHT, TRIES).map(where)).toEqual([
      [72, 24],
      [72, 36],
      [117, 12],
      [27, 12],
      [-72, 12],
    ]);
  });

  it('leaves out the other side of the machine for a view from nearly straight in front or behind: it is nearly the same view', () => {
    expect(otherSides(from(10, 40), RIGHT, TRIES).map(where)).toEqual([
      [10, 28],
      [10, 52],
      [10, 16],
      [10, 64],
      [55, 40],
      [-35, 40],
    ]);
    expect(turnedView(from(10, 40), 'mirror', RIGHT)).toBeNull();
    expect(where(turnedView(from(170, 40), 45, RIGHT) ?? [0, 0, 1])).toEqual([-145, 40]);
  });

  it('tries nothing for a view from straight above: the person chose a plan, and it stays one', () => {
    expect(otherSides(from(30, 78), RIGHT, TRIES)).toEqual([]);
    expect(otherSides(from(30, 85), RIGHT, TRIES)).toEqual([]);
    expect(otherSides([0, 1, 0], RIGHT, TRIES)).toEqual([]);
    expect(otherSides(from(30, 77), RIGHT, TRIES).length).toBeGreaterThan(0);
    expect(liftedView([0, 1, 0], 30)).toBeNull();
    expect(turnedView([0, 1, 0], 45, RIGHT)).toBeNull();
  });

  it('turns and lifts a view without changing anything else about it', () => {
    const start = from(72, 40);
    const same = turnedView(start, 0, RIGHT) ?? [0, 0, 0];
    for (let k = 0; k < 3; k++) expect(same[k]).toBeCloseTo(start[k] ?? 0, 12);
    // Mirrored twice it is back where it was; so is a turn there and back.
    const mirrored = turnedView(start, 'mirror', RIGHT) ?? [0, 0, 0];
    expect(where(mirrored)).toEqual([-72, 40]);
    const back = turnedView(mirrored, 'mirror', RIGHT) ?? [0, 0, 0];
    const round = turnedView(turnedView(start, 45, RIGHT) ?? [0, 0, 1], -45, RIGHT) ?? [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      expect(back[k]).toBeCloseTo(start[k] ?? 0, 12);
      expect(round[k]).toBeCloseTo(start[k] ?? 0, 12);
    }
    // A machine that lies the other way round on the stage: its right-hand side is -z.
    expect(where(turnedView(from(20, 40), 'mirror', [0, 0, -1]) ?? [0, 0, 1])).toEqual([160, 40]);
    expect(where(liftedView(start, 60) ?? [0, 0, 1])).toEqual([72, 60]);
  });
});
