// Checks the "where it sits" drawing: the part's place in the machine, and where that lands in the picture.
import { describe, expect, it } from 'vitest';
import type { PartsFile } from '../schema/parts';
import { MAP_PAD, partPlace, whereDrawing } from './locator';

// The stand-in server: 448 wide (x), 800 deep (y, front at the low end), 176 tall (z).
const machine: Pick<PartsFile, 'bbox' | 'up' | 'front'> = {
  bbox: [
    [0, 0, 0],
    [448, 800, 176],
  ],
  up: '+Z',
  front: '-Y',
};
const place = (min: [number, number, number], max: [number, number, number], file = machine) => partPlace({ bbox: [min, max] }, file);

describe('partPlace', () => {
  it('measures from the left side, the front and the bottom', () => {
    // A lid screw at the front left, on top. Front is -y, so a person facing it has low x on their left.
    const screw = place([8, 40, 168], [16, 48, 176]);
    expect(screw?.size).toEqual({ across: 448, deep: 800, tall: 176 });
    expect(screw?.across.to).toBeLessThan(0.11); // left
    expect(screw?.deep.from).toBeCloseTo(0.05, 12); // just behind the front
    expect(screw?.tall.to).toBe(1); // at the very top
  });

  it('swaps left and right, and front and rear, when the front is at the other end', () => {
    const turned = { ...machine, front: '+Y' as const };
    const screw = place([8, 40, 168], [16, 48, 176], turned);
    expect(screw?.across.from).toBeGreaterThan(0.89); // now on the right
    expect(screw?.deep.to).toBeCloseTo(0.95, 12); // and near the rear
  });

  it('keeps a part that sticks out of the machine inside the picture', () => {
    const handle = place([438, -40, 60], [478, 0, 120]);
    expect(handle?.deep).toEqual({ from: 0, to: 0 });
    expect(handle?.across.to).toBe(1);
  });

  it('gives no answer when the file does not say which way round the machine is', () => {
    expect(place([0, 0, 0], [1, 1, 1], { ...machine, up: '+Z', front: '+Z' })).toBeNull();
    expect(place([0, 0, 0], [1, 1, 1], { ...machine, bbox: [[0, 0, 0], [448, 0, 176]] })).toBeNull();
  });
});

describe('whereDrawing', () => {
  const inside = (inner: { x: number; y: number; width: number; height: number }, outer: { x: number; y: number; width: number; height: number }) =>
    inner.x >= outer.x - 1e-9 && inner.y >= outer.y - 1e-9 && inner.x + inner.width <= outer.x + outer.width + 1e-9 && inner.y + inner.height <= outer.y + outer.height + 1e-9;

  it('draws the machine to scale, the side view under the plan and lined up with it', () => {
    const chassis = place([0, 0, 0], [448, 800, 176]);
    const drawing = chassis && whereDrawing(chassis, 100, 100);
    expect(drawing?.plan.width).toBeCloseTo(100, 9); // 800 deep fills the width
    expect(drawing?.plan.height).toBeCloseTo(56, 9); // 448 across at the same scale
    expect(drawing?.side.height).toBeCloseTo(22, 9); // 176 tall at the same scale
    expect(drawing?.side.x).toBe(drawing?.plan.x);
    expect(drawing?.side.y).toBeGreaterThan((drawing?.plan.y ?? 0) + (drawing?.plan.height ?? 0));
    // The chassis is the whole machine: no ring is needed to find it.
    expect(drawing?.planRing).toBeNull();
    expect(drawing?.planSpot).toEqual(drawing?.plan);
  });

  it('puts a front-left screw at the left end of the plan, on the far side, and at the top of the side view', () => {
    const screw = place([8, 40, 168], [16, 48, 176]);
    const drawing = screw && whereDrawing(screw, 100, 100);
    if (!drawing) throw new Error('no drawing');
    const { plan, side, planSpot, sideSpot } = drawing;
    expect(planSpot.x + planSpot.width / 2).toBeLessThan(plan.x + plan.width * 0.1); // front is on the left
    expect(planSpot.y + planSpot.height / 2).toBeLessThan(plan.y + plan.height * 0.15); // the machine's left is the far (top) edge
    expect(sideSpot.y).toBeCloseTo(side.y, 9); // top of the machine
    expect(inside(planSpot, plan)).toBe(true);
    expect(inside(sideSpot, side)).toBe(true);
  });

  it('never draws a part too small to see, and rings it', () => {
    const screw = place([8, 40, 168], [16, 48, 176]);
    const drawing = screw && whereDrawing(screw);
    expect(drawing?.planSpot.width).toBeGreaterThanOrEqual(3);
    expect(drawing?.planSpot.height).toBeGreaterThanOrEqual(3);
    expect(drawing?.planRing?.r).toBeGreaterThanOrEqual(6);
    expect(drawing?.sideRing?.cx).toBe(drawing?.planRing?.cx);
    // The ring stays inside the picture, in the room left round the machine.
    const ring = drawing?.planRing;
    expect(ring && ring.cx - ring.r).toBeGreaterThanOrEqual(0);
    expect(ring && ring.cy - ring.r).toBeGreaterThanOrEqual(0);
    expect(MAP_PAD).toBeGreaterThanOrEqual(6);
  });

  it('keeps the side view thick enough to see for a very flat machine', () => {
    const flat = partPlace({ bbox: [[0, 0, 0], [10, 10, 1]] }, { bbox: [[0, 0, 0], [400, 800, 4]], up: '+Z', front: '-Y' });
    const drawing = flat && whereDrawing(flat);
    expect(drawing?.side.height).toBeGreaterThanOrEqual(8);
  });
});
