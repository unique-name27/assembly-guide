// Checks the blow-up pose: layer order, units moving as one, screws riding with the part they
// hold down, the exact end pose, and that the pose depends on the amount alone.
import { describe, expect, it } from 'vitest';
import standIn from '../../public/guides/standin-4u/parts.json';
import type { Box3, ExplodeEntry, PartsFile, Vec3 } from '../schema/parts';
import { clampAmount, ease, explodeOffsets, LAYER_LEAD, moverProgress, planExplode, poseAt, SEEN_LAYER, SHORT_LAYER, STAGGER, type ExplodeSource } from './explode';

const entry = (layer: number, axis: Vec3, dist: number, unit: string | null = null): ExplodeEntry => ({ axis, layer, dist, unit, source: 'auto' });
const part = (layer: number, axis: Vec3, dist: number, unit: string | null = null): ExplodeSource => ({ explode: entry(layer, axis, dist, unit) });

// A base, two lid screws (layer 1), a lid (layer 2), a two-part unit (layer 3) and a part with no data.
const PARTS: ExplodeSource[] = [
  part(0, [0, 0, 1], 0), // 0 base
  part(1, [0, 0, 1], 120), // 1 screw
  part(1, [0, 0, 1], 120), // 2 screw
  part(2, [0, 0, 1], 80), // 3 lid
  part(3, [0, -1, 0], 200, 'gpu'), // 4 unit
  part(3, [0, -1, 0], 200, 'gpu'), // 5 unit
  {}, // 6 converted before blow-up data existed
];

const offset = (pose: Float64Array, index: number): number[] => [...pose.slice(index * 3, index * 3 + 3)];
const length = (pose: Float64Array, index: number): number => Math.hypot(...offset(pose, index));

describe('ease', () => {
  it('is exact at both ends and rises all the way', () => {
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    expect(ease(-3)).toBe(0);
    expect(ease(7)).toBe(1);
    let last = 0;
    for (let p = 0; p <= 1; p += 0.01) {
      expect(ease(p)).toBeGreaterThanOrEqual(last);
      last = ease(p);
    }
  });
});

describe('planExplode', () => {
  const plan = planExplode(PARTS);

  it('leaves the base and parts without data where they are', () => {
    expect(plan.moverOf[0]).toBe(-1);
    expect(plan.moverOf[6]).toBe(-1);
  });

  it('carries every part of a unit on one mover', () => {
    expect(plan.moverOf[4]).toBe(plan.moverOf[5]);
    expect(plan.movers[plan.moverOf[4] ?? -1]?.parts).toEqual([4, 5]);
    expect(plan.movers).toHaveLength(4);
  });

  it('starts the first layer at 0 and ends the last layer at 1', () => {
    expect(plan.layers).toEqual([1, 2, 3]);
    expect(Math.min(...plan.movers.map((mover) => mover.start))).toBe(0);
    expect(Math.max(...plan.movers.map((mover) => mover.start + mover.span))).toBeCloseTo(1, 12);
  });

  it('ignores gaps in the layer numbers', () => {
    const gappy = planExplode([part(1, [1, 0, 0], 10), part(7, [1, 0, 0], 10)]);
    const even = planExplode([part(1, [1, 0, 0], 10), part(2, [1, 0, 0], 10)]);
    expect(gappy.movers.map((mover) => [mover.start, mover.span])).toEqual(even.movers.map((mover) => [mover.start, mover.span]));
  });

  it('gives a layer of long moves a longer stretch than a layer of shorter ones', () => {
    // 200 is above the floor for short layers (SHORT_LAYER of the layer before), so the stretches follow the distances.
    const uneven = planExplode([part(1, [0, 0, 1], 300), part(2, [0, 0, 1], 200)]);
    const [far, near] = uneven.movers;
    expect(far && near && far.span).toBeCloseTo((near?.span ?? 0) * 1.5, 12);
    // So half way along, the long first layer is still on its way and the second has not left.
    const half = poseAt(uneven, 0.5);
    expect(length(half, 0)).toBeGreaterThan(0);
    expect(length(half, 0)).toBeLessThan(300);
    expect(length(half, 1)).toBe(0);
  });

  it('still gives a layer of tiny moves a stretch of its own, and never lets it finish early', () => {
    const tiny = planExplode([part(1, [0, 0, 1], 400), part(2, [0, 0, 1], 2), part(3, [0, 0, 1], 400)]);
    const [first, second, third] = tiny.movers;
    expect(second?.span).toBeCloseTo((first?.span ?? 0) * SHORT_LAYER, 12);
    const end = (mover: typeof first): number => (mover?.start ?? 0) + (mover?.span ?? 0);
    expect(end(second)).toBeGreaterThan(end(first));
    expect(end(third)).toBeGreaterThan(end(second));
    expect(end(third)).toBeCloseTo(1, 12);
  });

  it('does not let short layers at the end hold up the slider: their floor is the layer before, not the longest', () => {
    // A lid that lifts 600, then three layers of short moves (a board out of its tray, standoffs).
    const plan = planExplode([part(1, [0, 0, 1], 600), part(2, [0, 0, 1], 200), part(3, [0, 0, 1], 100), part(4, [0, 0, 1], 5)]);
    const spans = plan.movers.map((mover) => mover.span);
    expect(spans[1]).toBeCloseTo((spans[0] ?? 0) * SHORT_LAYER, 12); // 200 is under 0.56 of 600
    expect(spans[2]).toBeCloseTo((spans[1] ?? 0) * SHORT_LAYER, 12);
    expect(spans[3]).toBeCloseTo((spans[0] ?? 0) * SEEN_LAYER, 12); // 5 is so short that the "seen at all" floor is the higher one
    // The lid has well over a third of the slider; with a floor of 0.56 of the longest for all three it had under a third.
    expect(spans[0]).toBeGreaterThan(0.4);
    // ...and the last layer sets off late: the slider's last tenth is not all there is left for it.
    expect(plan.movers[3]?.start).toBeGreaterThan(0.85);
  });

  it('still shows a first layer of tiny moves: it gets a share of the longest stretch', () => {
    const plan = planExplode([part(1, [0, 0, 1], 1), part(2, [0, 0, 1], 500)]);
    const [first, second] = plan.movers;
    expect(first?.span).toBeCloseTo((second?.span ?? 0) * SEEN_LAYER, 12);
  });

  it('treats unusable numbers as "stays put"', () => {
    const bad = planExplode([part(1, [0, 0, 1], Number.NaN), part(1, [Number.POSITIVE_INFINITY, 0, 0], 5), part(-1, [0, 0, 1], 5), part(1, [0, 0, 1], 0)]);
    expect(bad.movers).toHaveLength(0);
    expect([...poseAt(bad, 1)]).toEqual(new Array(12).fill(0));
  });
});

describe('poseAt', () => {
  const plan = planExplode(PARTS);

  it('is all zeros when assembled', () => {
    expect([...poseAt(plan, 0)]).toEqual(new Array(PARTS.length * 3).fill(0));
  });

  it('is exactly axis times distance when fully blown apart', () => {
    const pose = poseAt(plan, 1);
    expect(offset(pose, 0)).toEqual([0, 0, 0]);
    expect(offset(pose, 1)).toEqual([0, 0, 120]);
    expect(offset(pose, 3)).toEqual([0, 0, 80]);
    expect(offset(pose, 4)).toEqual([0, -200, 0]);
    expect(offset(pose, 5)).toEqual([0, -200, 0]);
    expect(offset(pose, 6)).toEqual([0, 0, 0]);
  });

  it('keeps the exact end pose for an axis that is not a round number', () => {
    const axis: Vec3 = [0.6, 0, 0.8];
    const pose = explodeOffsets([part(1, axis, 37.5)], 1);
    expect([...pose]).toEqual([0.6 * 37.5, 0, 0.8 * 37.5]);
  });

  it('peels in layer order: layer 1 leaves first, the highest layer last', () => {
    // Early on only layer 1 has moved.
    const early = poseAt(plan, 0.12);
    expect(length(early, 1)).toBeGreaterThan(0);
    expect(length(early, 3)).toBe(0);
    expect(length(early, 4)).toBe(0);
    // Late on, layer 1 has arrived and the last layer is still on its way.
    const late = poseAt(plan, 0.9);
    expect(length(late, 1)).toBe(120);
    expect(length(late, 3)).toBe(80);
    expect(length(late, 4)).toBeGreaterThan(0);
    expect(length(late, 4)).toBeLessThan(200);
  });

  it('overlaps neighbouring layers a little, so the motion flows', () => {
    const lid = plan.movers[plan.moverOf[3] ?? -1];
    const lastScrew = plan.movers[plan.moverOf[2] ?? -1];
    expect(lid && lastScrew && lid.start < lastScrew.start + lastScrew.span).toBe(true);
    // ...and at the moment the lid sets off, a screw is still moving.
    const justAfter = poseAt(plan, (lid?.start ?? 0) + 0.02);
    expect(length(justAfter, 3)).toBeGreaterThan(0);
    expect(length(justAfter, 2)).toBeLessThan(120);
  });

  it('sets parts of one layer off one after another', () => {
    const first = plan.movers[plan.moverOf[1] ?? -1];
    const second = plan.movers[plan.moverOf[2] ?? -1];
    expect(first && second && first.start < second.start).toBe(true);
    const pose = poseAt(plan, 0.1);
    expect(length(pose, 1)).toBeGreaterThan(length(pose, 2));
  });

  it('moves the parts of a unit by exactly the same amount at every step', () => {
    for (let t = 0; t <= 1; t += 0.05) {
      const pose = poseAt(plan, t);
      expect(offset(pose, 4)).toEqual(offset(pose, 5));
    }
  });

  it('never moves a part backwards as the amount rises', () => {
    let last = poseAt(plan, 0);
    for (let step = 1; step <= 200; step++) {
      const pose = poseAt(plan, step / 200);
      for (let index = 0; index < PARTS.length; index++) expect(length(pose, index)).toBeGreaterThanOrEqual(length(last, index));
      last = pose;
    }
  });

  it('gives the same pose for the same amount, whatever came before', () => {
    const fresh = [...poseAt(plan, 0.5)];
    const scratch = new Float64Array(PARTS.length * 3);
    poseAt(plan, 1, scratch);
    expect([...poseAt(plan, 0.5, scratch)]).toEqual(fresh); // reached from fully blown apart
    poseAt(plan, 0, scratch);
    expect([...poseAt(plan, 0.5, scratch)]).toEqual(fresh); // reached from assembled
    expect([...explodeOffsets(PARTS, 0.5)]).toEqual(fresh); // worked out from scratch
  });

  it('clamps amounts outside 0 to 1', () => {
    expect([...poseAt(plan, -2)]).toEqual([...poseAt(plan, 0)]);
    expect([...poseAt(plan, 5)]).toEqual([...poseAt(plan, 1)]);
    expect([...poseAt(plan, Number.NaN)]).toEqual([...poseAt(plan, 0)]);
  });
});

describe('moverProgress and clampAmount', () => {
  it('reports a single mover as moving for the whole blow-up', () => {
    const plan = planExplode([part(1, [1, 0, 0], 10)]);
    const mover = plan.movers[0];
    expect(mover && moverProgress(mover, 0.5)).toBe(0.5);
  });

  it('keeps amounts inside 0 to 1', () => {
    expect(clampAmount(-1)).toBe(0);
    expect(clampAmount(0.25)).toBe(0.25);
    expect(clampAmount(9)).toBe(1);
    expect(clampAmount(Number.NaN)).toBe(0);
  });
});

describe('the peel stays in layer order all the way', () => {
  const arrival = (mover: { start: number; span: number }): number => mover.start + mover.span;
  // Tiny slack for rounding: the shares are sums of fractions.
  const SLACK = 1e-12;

  /** Pairs of pieces where one from a later layer sets off or arrives before one from an earlier layer. */
  const outOfOrder = (plan: ReturnType<typeof planExplode>): string[] => {
    const found: string[] = [];
    for (const early of plan.movers) {
      for (const late of plan.movers) {
        if (late.layer <= early.layer) continue;
        if (late.start < early.start - SLACK) found.push(`layer ${late.layer} sets off at ${late.start.toFixed(4)}, before layer ${early.layer} at ${early.start.toFixed(4)}`);
        if (arrival(late) < arrival(early) - SLACK) found.push(`layer ${late.layer} arrives at ${arrival(late).toFixed(4)}, before layer ${early.layer} at ${arrival(early).toFixed(4)}`);
      }
    }
    return found;
  };

  it('has a floor for short layers that is high enough for the stagger inside a layer', () => {
    expect(SHORT_LAYER).toBeGreaterThanOrEqual((1 - LAYER_LEAD) / (1 - STAGGER));
    expect(SHORT_LAYER).toBeLessThan(1);
    expect(SEEN_LAYER).toBeGreaterThan(0);
    expect(SEEN_LAYER).toBeLessThan(SHORT_LAYER);
  });

  it('holds for layers that get shorter and shorter, each on the floor set by the one before', () => {
    const crowd = (layer: number, dist: number): ExplodeSource[] => Array.from({ length: 9 }, () => part(layer, [0, 0, 1], dist));
    const plan = planExplode([...crowd(1, 600), ...crowd(2, 300), ...crowd(3, 100), ...crowd(4, 20), ...crowd(5, 2), ...crowd(6, 400)]);
    expect(outOfOrder(plan)).toEqual([]);
  });

  it('holds for the worst case: a crowded long layer followed by a crowded layer of tiny moves', () => {
    const crowd = (layer: number, dist: number): ExplodeSource[] => Array.from({ length: 12 }, () => part(layer, [0, 0, 1], dist));
    const plan = planExplode([...crowd(1, 600), ...crowd(2, 1), ...crowd(3, 600), ...crowd(4, 1), part(5, [0, 0, 1], 1)]);
    expect(outOfOrder(plan)).toEqual([]);
  });

  it('holds for the stand-in guide as it is published', () => {
    const file = standIn as unknown as PartsFile;
    const plan = planExplode(file.parts);
    expect(plan.movers.length).toBeGreaterThan(50);
    expect(plan.layers.length).toBeGreaterThan(3);
    expect(outOfOrder(plan)).toEqual([]);
    // The parts of a unit named after one of its own parts (not after a group) still move as one piece.
    const groupIds = new Set(file.groups.map((group) => group.id));
    const partUnits = [...new Set(file.parts.map((entry) => entry.explode?.unit).filter((unit): unit is string => !!unit && !groupIds.has(unit)))];
    for (const unit of partUnits) {
      const members = file.parts.map((entry, index) => (entry.explode?.unit === unit ? index : -1)).filter((index) => index >= 0);
      expect(members.length).toBeGreaterThan(1);
      expect(new Set(members.map((index) => plan.moverOf[index])).size).toBe(1);
    }
  });
});

describe('a screw that rides with the part it holds down', () => {
  const hosted = (id: string, layer: number, axis: Vec3, dist: number, host: string | null): ExplodeSource => ({ id, explode: { ...entry(layer, axis, dist), host } });
  const named = (id: string, layer: number, axis: Vec3, dist: number, unit: string | null = null): ExplodeSource => ({ id, explode: entry(layer, axis, dist, unit) });
  // A base, two lid screws (layer 1) that hold the lid (layer 2), a handle that leaves sideways in
  // layer 1, and a board with its socket (a unit, layer 3) held by one more screw of layer 1.
  const SCENE: ExplodeSource[] = [
    named('base', 0, [0, 0, 1], 0), // 0
    hosted('screw-a', 1, [0, 0, 1], 620, 'lid'), // 1
    hosted('screw-b', 1, [0, 0, 1], 620, 'lid'), // 2
    named('lid', 2, [0, 0, 1], 600), // 3
    named('handle', 1, [0, -1, 0], 280), // 4
    named('board', 3, [0, 0, 1], 200, 'board'), // 5
    named('socket', 3, [0, 0, 1], 200, 'board'), // 6
    hosted('board-screw', 1, [0, 0, 1], 215, 'socket'), // 7
  ];
  const plan = planExplode(SCENE);
  const mover = (index: number) => plan.movers[plan.moverOf[index] ?? -1];
  const arrival = (index: number): number => (mover(index)?.start ?? 0) + (mover(index)?.span ?? 0);

  it('knows which part each screw rides with, also when that part is inside a unit', () => {
    expect([...plan.hostOf]).toEqual([-1, 3, 3, -1, -1, -1, -1, 6]);
    expect(mover(1)?.host).toBe(plan.moverOf[3]);
    expect(mover(7)?.host).toBe(plan.moverOf[5]); // the unit that the socket belongs to
    expect(mover(3)?.host).toBe(-1);
    // Its own share is its travel less the host's: 20 mm out of the hole, not 620 mm into the air.
    expect(offset(plan.own, 1)).toEqual([0, 0, 20]);
    expect(offset(plan.own, 7)).toEqual([0, 0, 15]);
    expect(mover(1)?.travel).toBe(20);
  });

  it('first comes out of its hole in its own time, while the part it held is still in place', () => {
    const lid = mover(3);
    // By the time the lid sets off, the first screw has made all of its own move and nothing more.
    expect(arrival(1)).toBeLessThanOrEqual(lid?.start ?? 0);
    const pose = poseAt(plan, lid?.start ?? 0);
    expect(offset(pose, 1)).toEqual([0, 0, 20]);
    expect(offset(pose, 3)).toEqual([0, 0, 0]);
  });

  it('then goes on exactly in step with that part, hovering over its hole all the way', () => {
    const above = (pose: Float64Array, screw: number, host: number): number => (pose[screw * 3 + 2] ?? 0) - (pose[host * 3 + 2] ?? 0);
    let lifted = 0;
    for (let step = 0; step <= 400; step++) {
      const t = step / 400;
      const pose = poseAt(plan, t);
      for (const [screw, host, share] of [
        [1, 3, 20],
        [2, 3, 20],
        [7, 6, 15],
      ] as const) {
        const m = mover(screw);
        // Over the hole by its own share of the way, as far as its own move has got; never further, never below.
        expect(above(pose, screw, host)).toBeCloseTo(share * (m ? moverProgress(m, t) : 0), 9);
        expect(above(pose, screw, host)).toBeGreaterThanOrEqual(0);
        expect(above(pose, screw, host)).toBeLessThanOrEqual(share + 1e-9);
      }
      // While the lid is on its way, so is its screw: the same distance further on.
      if (t > arrival(1) && length(pose, 3) > 0 && length(pose, 3) < 600) {
        lifted += 1;
        expect(length(pose, 1)).toBeCloseTo(length(pose, 3) + 20, 9);
      }
    }
    expect(lifted).toBeGreaterThan(20);
  });

  it('is exactly at axis times distance when fully blown apart, also for a screw set at an angle', () => {
    const pose = poseAt(plan, 1);
    expect(offset(pose, 1)).toEqual([0, 0, 620]);
    expect(offset(pose, 7)).toEqual([0, 0, 215]);
    // The numbers of the stand-in's air-duct screws: a screw at an angle, a host that lifts straight up.
    const axis: Vec3 = [0.009099, -0.024998, 0.999646];
    const tilted = [named('vane', 2, [0, 0, 1], 299.554), hosted('duct-screw', 1, axis, 317.797, 'vane')];
    expect([...explodeOffsets(tilted, 1)].slice(3)).toEqual([axis[0] * 317.797, axis[1] * 317.797, axis[2] * 317.797]);
    expect([...explodeOffsets(tilted, 0)]).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it('gives the same pose for the same amount, whatever came before', () => {
    for (const t of [0.07, 0.3, 0.5, 0.81]) {
      const fresh = [...poseAt(plan, t)];
      const scratch = new Float64Array(SCENE.length * 3);
      poseAt(plan, 1, scratch);
      expect([...poseAt(plan, t, scratch)]).toEqual(fresh);
      poseAt(plan, 0, scratch);
      expect([...poseAt(plan, t, scratch)]).toEqual(fresh);
      expect([...explodeOffsets(SCENE, t)]).toEqual(fresh);
    }
  });

  it('never moves a part backwards as the amount rises', () => {
    let last = poseAt(plan, 0);
    for (let step = 1; step <= 300; step++) {
      const pose = poseAt(plan, step / 300);
      for (let index = 0; index < SCENE.length; index++) expect(length(pose, index)).toBeGreaterThanOrEqual(length(last, index) - 1e-9);
      last = pose;
    }
  });

  it('moves a screw as before when it names no host, an unknown one, itself, the base, or a part that does not move', () => {
    const plainScene = (host: string | null | undefined): ExplodeSource[] => [
      named('base', 0, [0, 0, 1], 0),
      host === undefined ? named('screw', 1, [0, 0, 1], 620) : hosted('screw', 1, [0, 0, 1], 620, host),
      named('lid', 2, [0, 0, 1], 600),
      { id: 'old' }, // no blow-up data
    ];
    const before = planExplode(plainScene(undefined));
    for (const host of [null, 'nobody', 'screw', 'base', 'old']) {
      const now = planExplode(plainScene(host));
      expect([...now.hostOf]).toEqual([-1, -1, -1, -1]);
      expect(now.movers).toEqual(before.movers);
      for (const t of [0, 0.2, 0.5, 0.9, 1]) expect([...poseAt(now, t)]).toEqual([...poseAt(before, t)]);
    }
    // A screw that is part of a unit moves with its unit, whatever host it names.
    const inUnit = planExplode([named('lid', 2, [0, 0, 1], 600), { id: 'screw', explode: { ...entry(1, [0, 0, 1], 620, 'pack'), host: 'lid' } }, named('washer', 1, [0, 0, 1], 620, 'pack')]);
    expect([...inUnit.hostOf]).toEqual([-1, -1, -1]);
    expect(inUnit.moverOf[1]).toBe(inUnit.moverOf[2]);
    // A host that itself rides with something is not followed (no chains).
    const chain = planExplode([named('lid', 3, [0, 0, 1], 600), hosted('nut', 2, [0, 0, 1], 610, 'lid'), hosted('cap', 1, [0, 0, 1], 615, 'nut')]);
    expect([...chain.hostOf]).toEqual([-1, 0, -1]);
  });

  it('gives the layer of such screws a stretch for the way out of the holes, not for the long ride', () => {
    // Only a screw in layer 1: 20 mm of its own. The lid's 600 mm is the long layer.
    const short = planExplode([hosted('screw', 1, [0, 0, 1], 620, 'lid'), named('lid', 2, [0, 0, 1], 600)]);
    const [screw, lid] = short.movers;
    // (It is done by the time the lid's layer sets off, LAYER_LEAD of the way through its own.)
    expect(screw?.span).toBeCloseTo((lid?.span ?? 0) * SEEN_LAYER * LAYER_LEAD, 12);
    expect((screw?.start ?? 0) + (screw?.span ?? 0)).toBeCloseTo(lid?.start ?? 0, 12);
    // The same screw with no host is a 620 mm flight, and its layer the longest.
    const long = planExplode([named('screw', 1, [0, 0, 1], 620), named('lid', 2, [0, 0, 1], 600)]);
    expect(long.movers[0]?.span).toBeGreaterThan(long.movers[1]?.span ?? 0);
  });

  it('sets such screws off first in their layer, so they are out before the part they held lifts', () => {
    const handle = mover(4);
    for (const screw of [1, 2, 7]) expect(mover(screw)?.start).toBeLessThan(handle?.start ?? 0);
    // Among themselves the order of the parts list is kept; the last of them leave together, so that all are out in time.
    expect(mover(1)?.start).toBeLessThan(mover(2)?.start ?? 0);
    expect(mover(2)?.start).toBeLessThanOrEqual(mover(7)?.start ?? 0);
    for (const screw of [1, 2, 7]) expect(arrival(screw)).toBeLessThanOrEqual((plan.movers.find((each) => each.layer === 2)?.start ?? 0) + 1e-12);
  });
});

describe('parts that have to set off together', () => {
  const boxed = (id: string, layer: number, dist: number, bbox: Box3, axis: Vec3 = [0, 0, 1]): ExplodeSource => ({ id, bbox, explode: entry(layer, axis, dist) });
  const board: Box3 = [
    [0, 0, 50],
    [400, 300, 74],
  ];
  // A cable plugged into the board's edge: partly inside the board's box, same travel.
  const cable = boxed('cable', 1, 382, [
    [100, -14, 26],
    [108, 130, 68],
  ]);
  const start = (plan: ReturnType<typeof planExplode>, index: number): number => plan.movers[plan.moverOf[index] ?? -1]?.start ?? -1;

  it('starts a cable together with the board it is plugged into, wherever they are in the list', () => {
    const fan = boxed('fan', 1, 400, [
      [500, 0, 0],
      [560, 60, 60],
    ]);
    const duct = boxed('duct', 1, 300, [
      [600, 0, 0],
      [660, 60, 60],
    ]);
    for (const list of [
      [boxed('board', 1, 382, board), fan, duct, cable],
      [cable, fan, duct, boxed('board', 1, 382, board)],
    ]) {
      const plan = planExplode(list);
      const boardAt = list.findIndex((each) => each.id === 'board');
      const cableAt = list.findIndex((each) => each.id === 'cable');
      expect(start(plan, cableAt)).toBe(start(plan, boardAt));
      // So they keep their distance at every amount: neither passes through the other.
      for (let t = 0; t <= 1; t += 0.01) {
        const pose = poseAt(plan, t);
        expect(offset(pose, cableAt)).toEqual(offset(pose, boardAt));
      }
      // The other pieces still set off one after another, with no gap left by the shared turn.
      const starts = [...new Set(plan.movers.map((mover) => mover.start))].sort((a, b) => a - b);
      expect(starts).toHaveLength(3);
      expect((starts[2] ?? 0) - (starts[1] ?? 0)).toBeCloseTo((starts[1] ?? 0) - (starts[0] ?? 0), 12);
    }
  });

  it('leaves pieces apart that travel differently, only touch, are in different layers, or have no box', () => {
    const base = boxed('board', 1, 382, board);
    const apart = (other: ExplodeSource): boolean => {
      const plan = planExplode([base, other]);
      return start(plan, 0) !== start(plan, 1);
    };
    expect(apart(cable)).toBe(false);
    expect(apart({ ...cable, explode: entry(1, [0, 0, 1], 486) })).toBe(true); // goes further
    expect(apart({ ...cable, explode: entry(1, [0, -1, 0], 382) })).toBe(true); // goes another way
    const beside: Box3 = [
      [400, 0, 50],
      [800, 300, 74],
    ];
    expect(apart(boxed('next', 1, 382, beside))).toBe(true); // side by side, touching
    expect(apart({ id: 'bare', explode: entry(1, [0, 0, 1], 382) })).toBe(true); // no box to judge by
    const layered = planExplode([base, { ...cable, explode: entry(2, [0, 0, 1], 382) }]);
    expect(start(layered, 1)).toBeGreaterThan(start(layered, 0));
  });
});

describe('the screws and cables of the stand-in guide as it is published', () => {
  const file = standIn as unknown as PartsFile;
  const plan = planExplode(file.parts);
  const indexOf = new Map(file.parts.map((each, index) => [each.id, index]));

  it('has every screw that names a host riding with it, and no other part', () => {
    const named = file.parts.filter((each) => typeof each.explode?.host === 'string');
    expect(named.length).toBeGreaterThan(0);
    for (const each of named) expect(each.class).toBe('fastener');
    file.parts.forEach((each, index) => {
      const host = each.explode?.host;
      expect(plan.hostOf[index]).toBe(typeof host === 'string' ? (indexOf.get(host) ?? -1) : -1);
    });
  });

  it('keeps each of those screws just over its hole all the way: never further from its host than its own share', () => {
    const riders = file.parts.map((_, index) => index).filter((index) => (plan.hostOf[index] ?? -1) >= 0);
    const share = (index: number): number => Math.hypot(...offset(plan.own, index));
    for (const index of riders) {
      // The bundle gives a screw a short way out of its hole: far less than the ride with its host.
      expect(share(index)).toBeGreaterThan(1);
      expect(share(index)).toBeLessThan(60);
      expect(share(index)).toBeLessThan(Math.hypot(...offset(plan.full, plan.hostOf[index] ?? 0)) / 4);
    }
    for (let step = 0; step <= 200; step++) {
      const pose = poseAt(plan, step / 200);
      for (const index of riders) {
        const host = plan.hostOf[index] ?? 0;
        const apart = Math.hypot((pose[index * 3] ?? 0) - (pose[host * 3] ?? 0), (pose[index * 3 + 1] ?? 0) - (pose[host * 3 + 1] ?? 0), (pose[index * 3 + 2] ?? 0) - (pose[host * 3 + 2] ?? 0));
        expect(apart).toBeLessThanOrEqual(share(index) + 1e-9);
      }
    }
    // ...and each is out of its hole before the part it held sets off.
    for (const index of riders) {
      const screw = plan.movers[plan.moverOf[index] ?? -1];
      const host = plan.movers[plan.moverOf[plan.hostOf[index] ?? -1] ?? -1];
      expect((screw?.start ?? 0) + (screw?.span ?? 0)).toBeLessThanOrEqual((host?.start ?? 0) + 1e-12);
    }
    const end = poseAt(plan, 1);
    file.parts.forEach((each, index) => {
      const e = each.explode;
      expect(offset(end, index)).toEqual(e && e.layer > 0 ? [e.axis[0] * e.dist, e.axis[1] * e.dist, e.axis[2] * e.dist] : [0, 0, 0]);
    });
  });

  it('starts the cables that are plugged into a board together with that board, and nothing else together', () => {
    const together = new Map<string, string[]>();
    plan.movers.forEach((mover) => {
      if (mover.host >= 0) return;
      const key = `${mover.layer}|${mover.start}`;
      together.set(key, [...(together.get(key) ?? []), file.parts[mover.parts[0] ?? -1]?.id ?? '']);
    });
    const shared = [...together.values()].filter((ids) => ids.length > 1).map((ids) => ids.map((id) => id.split('/').pop()).sort());
    expect(shared).toEqual([['gpu-baseboard#0', 'gpu-power-0#0', 'gpu-power-1#0']]);
  });
});

describe('a piece that leads the pieces that follow it later the same way', () => {
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Box3 => [
    [x0, y0, z0],
    [x1, y1, z1],
  ];
  const boxed = (id: string, bbox: Box3, layer: number, axis: Vec3, dist: number, extra: Partial<ExplodeEntry> = {}): ExplodeSource => ({ id, bbox, explode: { ...entry(layer, axis, dist), ...extra } });
  // A base; a lid that lifts 800 (layer 1) with a screw that rides on it; under the lid a card that
  // lifts 450 (layer 2) and under the card a board that lifts 200 (layer 3); a handle that leaves
  // sideways with the lid's layer.
  const STACK: ExplodeSource[] = [
    { id: 'base', bbox: box(0, 0, 0, 100, 100, 10) }, // 0
    boxed('lid', box(0, 0, 90, 100, 100, 92), 1, [0, 0, 1], 800), // 1
    boxed('card', box(10, 10, 30, 90, 90, 80), 2, [0, 0, 1], 450), // 2
    boxed('board', box(0, 0, 10, 100, 100, 20), 3, [0, 0, 1], 200), // 3
    boxed('handle', box(-10, 40, 40, 0, 60, 60), 1, [-1, 0, 0], 120), // 4
    boxed('lid-screw', box(5, 5, 90, 8, 8, 95), 1, [0, 0, 1], 820, { host: 'lid' }), // 5
  ];
  const plan = planExplode(STACK);
  const mover = (index: number, of = plan) => of.movers[of.moverOf[index] ?? -1];
  const up = (pose: Float64Array, index: number): number => pose[index * 3 + 2] ?? 0;

  it('finds it: the piece at the front of a stack leads what follows it; one that itself follows another does not', () => {
    expect(plan.leaders).toEqual([plan.moverOf[1]]);
    expect(mover(1)?.leads).toEqual([plan.moverOf[2], plan.moverOf[3]]);
    // Its own share of the way is the gap it ends up with over the one that follows it furthest.
    expect(mover(1)?.total).toBe(800);
    expect(mover(1)?.rides).toBe(450);
    expect(mover(1)?.travel).toBe(350);
    // The card is followed by the board, but follows the lid itself: it goes its whole way in its own time.
    expect(mover(2)?.leads).toEqual([]);
    expect(mover(2)?.travel).toBe(450);
    expect(mover(4)?.leads).toEqual([]);
    expect(mover(5)?.leads).toEqual([]);
  });

  it('goes only its own share of the way in its own time, then rises in step with whatever under it has risen furthest', () => {
    const lid = mover(1);
    const card = mover(2);
    const board = mover(3);
    if (!lid || !card || !board) throw new Error('the stack has no lid, card or board');
    // Its own move is over before the card has gone far: it waits 350 up, not 800.
    const waiting = poseAt(plan, lid.start + lid.span);
    expect(up(waiting, 1)).toBeCloseTo(350 + up(waiting, 2), 9);
    expect(up(waiting, 1)).toBeLessThan(450);
    let riding = 0;
    for (let step = 0; step <= 400; step++) {
      const t = step / 400;
      const pose = poseAt(plan, t);
      const expected = 350 * moverProgress(lid, t) + Math.max(450 * moverProgress(card, t), 200 * moverProgress(board, t));
      expect(up(pose, 1)).toBeCloseTo(expected, 9);
      // Never nearer to what follows it than it is when assembled.
      expect(up(pose, 1)).toBeGreaterThanOrEqual(up(pose, 2) - 1e-9);
      expect(up(pose, 1)).toBeGreaterThanOrEqual(up(pose, 3) - 1e-9);
      if (moverProgress(lid, t) === 1 && up(pose, 2) > 0 && up(pose, 2) < 450) {
        riding += 1;
        expect(up(pose, 1) - up(pose, 2)).toBeCloseTo(350, 9); // exactly its gap ahead, all the way up
      }
    }
    expect(riding).toBeGreaterThan(20);
  });

  it('is exactly at axis times distance when fully blown apart, and never moves a part backwards', () => {
    const end = poseAt(plan, 1);
    expect(offset(end, 1)).toEqual([0, 0, 800]);
    expect(offset(end, 2)).toEqual([0, 0, 450]);
    expect(offset(end, 5)).toEqual([0, 0, 820]);
    expect([...poseAt(plan, 0)]).toEqual(new Array(STACK.length * 3).fill(0));
    let last = poseAt(plan, 0);
    for (let step = 1; step <= 400; step++) {
      const pose = poseAt(plan, step / 400);
      for (let index = 0; index < STACK.length; index++) expect(length(pose, index)).toBeGreaterThanOrEqual(length(last, index) - 1e-9);
      last = pose;
    }
    // The same amount gives the same pose, whatever came before.
    const scratch = new Float64Array(STACK.length * 3);
    poseAt(plan, 1, scratch);
    expect([...poseAt(plan, 0.4, scratch)]).toEqual([...poseAt(plan, 0.4)]);
  });

  it('carries a screw that rides on it along: over its hole all the way', () => {
    const screw = mover(5);
    for (let step = 0; step <= 200; step++) {
      const t = step / 200;
      const pose = poseAt(plan, t);
      expect(up(pose, 5) - up(pose, 1)).toBeCloseTo(20 * (screw ? moverProgress(screw, t) : 0), 9);
    }
  });

  it('gives its layer a stretch for its own share of the way, not for the whole ride', () => {
    // The same parts without their boxes: nobody can tell who follows whom, so nobody leads.
    const plain = planExplode(STACK.map(({ id, explode }) => ({ ...(id === undefined ? {} : { id }), ...(explode ? { explode } : {}) })));
    expect(plain.leaders).toEqual([]);
    expect(mover(1, plain)?.travel).toBe(800);
    expect(mover(1)?.span).toBeLessThan(mover(1, plain)?.span ?? 0);
    // ...which leaves more of the slider to what comes after it.
    expect(mover(2)?.span).toBeGreaterThan(mover(2, plain)?.span ?? Infinity);
  });

  it('leaves alone a piece that goes another way, lies beside it or in front of it, travels as far, has no box, or is not along an axis', () => {
    const lid = boxed('lid', box(0, 0, 90, 100, 100, 92), 1, [0, 0, 1], 800);
    const leadsOf = (follower: ExplodeSource): number => {
      const tried = planExplode([lid, follower]);
      return tried.movers[tried.moverOf[0] ?? -1]?.leads.length ?? -1;
    };
    expect(leadsOf(boxed('under', box(10, 10, 30, 90, 90, 80), 2, [0, 0, 1], 450))).toBe(1);
    expect(leadsOf(boxed('sideways', box(10, 10, 30, 90, 90, 80), 2, [0, 1, 0], 450))).toBe(0);
    expect(leadsOf(boxed('other way', box(10, 10, 30, 90, 90, 80), 2, [0, 0, -1], 450))).toBe(0);
    expect(leadsOf(boxed('beside', box(200, 10, 30, 290, 90, 80), 2, [0, 0, 1], 450))).toBe(0);
    expect(leadsOf(boxed('through it', box(10, 10, 60, 90, 90, 95), 2, [0, 0, 1], 450))).toBe(0);
    expect(leadsOf(boxed('above', box(10, 10, 100, 90, 90, 120), 2, [0, 0, 1], 450))).toBe(0);
    expect(leadsOf(boxed('as far', box(10, 10, 30, 90, 90, 80), 2, [0, 0, 1], 800))).toBe(0);
    expect(leadsOf(boxed('same layer', box(10, 10, 30, 90, 90, 80), 1, [0, 0, 1], 450))).toBe(0);
    expect(leadsOf({ id: 'no box', explode: entry(2, [0, 0, 1], 450) })).toBe(0);
    const tilted = planExplode([boxed('lid', box(0, 0, 90, 100, 100, 92), 1, [0.6, 0, 0.8], 800), boxed('under', box(10, 10, 30, 90, 90, 80), 2, [0.6, 0, 0.8], 450)]);
    expect(tilted.leaders).toEqual([]);
  });

  it('keeps pieces that set off together together: a cable plugged into a board that leads, leads the same pieces', () => {
    const together = planExplode([
      boxed('board', box(0, 0, 50, 100, 100, 60), 1, [0, 0, 1], 400), // 0
      boxed('cable', box(0, 0, 55, 10, 100, 70), 1, [0, 0, 1], 400), // 1: plugged into the board, travels alike
      boxed('bracket', box(50, 0, 0, 90, 100, 40), 2, [0, 0, 1], 150), // 2: under the board, not under the cable
    ]);
    const of = (index: number) => together.movers[together.moverOf[index] ?? -1];
    expect(of(0)?.leads).toEqual([together.moverOf[2]]);
    expect(of(1)?.leads).toEqual([together.moverOf[2]]);
    expect(of(0)?.travel).toBe(250);
    expect(of(1)?.travel).toBe(250);
    for (let step = 0; step <= 100; step++) {
      const pose = poseAt(together, step / 100);
      expect(offset(pose, 1)).toEqual(offset(pose, 0));
    }
  });

  it('holds on the stand-in guide as it is published: the lid leads, and never comes nearer to anything that follows it', () => {
    const file = standIn as unknown as PartsFile;
    const published = planExplode(file.parts);
    const lidIndex = file.parts.findIndex((each) => each.id.endsWith('/lid#0'));
    const lid = published.movers[published.moverOf[lidIndex] ?? -1];
    expect(lidIndex).toBeGreaterThanOrEqual(0);
    expect(published.leaders).toContain(published.moverOf[lidIndex]);
    expect(lid?.leads.length).toBeGreaterThan(20);
    expect(lid?.travel).toBeLessThan((lid?.total ?? 0) * 0.6);
    // Every leader is at the front of its stack: none of them follows another.
    const led = new Set(published.leaders.flatMap((at) => published.movers[at]?.leads ?? []));
    for (const at of published.leaders) expect(led.has(at)).toBe(false);
    const upAxis = 'XYZ'.indexOf(file.up[1] ?? 'Z');
    const followers = (lid?.leads ?? []).flatMap((at) => published.movers[at]?.parts ?? []);
    for (let step = 0; step <= 200; step++) {
      const pose = poseAt(published, step / 200);
      const lidUp = pose[lidIndex * 3 + upAxis] ?? 0;
      for (const part of followers) expect(lidUp).toBeGreaterThanOrEqual((pose[part * 3 + upAxis] ?? 0) - 1e-9);
    }
    // And at the end every part is exactly where the bundle says.
    const end = poseAt(published, 1);
    file.parts.forEach((each, index) => {
      // (Adding 0 makes a "minus nothing" plain nothing on both sides.)
      const move = each.explode ? each.explode.axis.map((a) => a * (each.explode?.dist ?? 0) + 0) : [0, 0, 0];
      expect(offset(end, index).map((value) => value + 0)).toEqual(move);
    });
  });
});
