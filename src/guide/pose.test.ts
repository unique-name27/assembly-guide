// Checks the pose rule: where every part is for a step and a moment inside it.
import { describe, expect, it } from 'vitest';
import { compileGuide, type GuidePlan } from './compile';
import { newStepPose, newWorldPose, poseKey, restT, stepPoseAt, worldAt } from './pose';
import { standin } from './testfiles';
import { kitGuide, kitParts } from './testkit';
import { LOOK_SHARE } from './timeline';

const files = standin();
const plans: [string, GuidePlan][] = [
  ['the stand-in', compileGuide(files.guide, files.parts)],
  ['the made-up kit', compileGuide(kitGuide(), kitParts())],
];
const moments = (many: number): number[] => Array.from({ length: many + 1 }, (_, at) => at / many);

for (const [name, plan] of plans) {
  const count = plan.steps.length;

  describe(`worldAt on ${name}`, () => {
    it('draws what is built and this step\'s pieces, and nothing fitted later', () => {
      for (let step = 0; step <= count; step++) {
        const pose = worldAt(plan, step, 0.5);
        for (let part = 0; part < plan.count; part++) {
          const fitted = plan.fitAt[part] ?? -1;
          expect(pose.shown[part]).toBe(fitted <= step ? 1 : 0);
          // Only this step's pieces are ever away from their seats.
          if (fitted !== step) expect([pose.offsets[part * 3], pose.offsets[part * 3 + 1], pose.offsets[part * 3 + 2], pose.opacity[part]]).toEqual([0, 0, 0, 1]);
        }
      }
    });

    it('has every piece exactly at its seat, and solid, at t = 1', () => {
      for (let step = 0; step < count; step++) {
        const pose = worldAt(plan, step, 1);
        expect([...pose.offsets].every((value) => Object.is(value, 0))).toBe(true);
        expect([...pose.opacity].every((value) => value === 1)).toBe(true);
      }
    });

    it('ends a step where the next one begins, for every part the next step does not fit', () => {
      for (let step = 0; step < count; step++) {
        const end = worldAt(plan, step, 1);
        const next = worldAt(plan, step + 1, 0);
        for (let part = 0; part < plan.count; part++) {
          if (plan.fitAt[part] === step + 1) continue;
          expect(next.shown[part]).toBe(end.shown[part]);
          expect([next.offsets[part * 3], next.offsets[part * 3 + 1], next.offsets[part * 3 + 2], next.opacity[part]]).toEqual([end.offsets[part * 3], end.offsets[part * 3 + 1], end.offsets[part * 3 + 2], end.opacity[part]]);
        }
      }
    });

    it('is the assembled model when the guide is finished, whatever t says', () => {
      const assembled = poseKey(worldAt(plan, count, 0));
      expect(assembled).toBe(`${Array.from({ length: plan.count }, () => '=').join(' ')}|${plan.cables.map(() => '1000').join(' ')}`);
      expect(poseKey(worldAt(plan, count, 0.37))).toBe(assembled);
      expect(poseKey(worldAt(plan, count, 1))).toBe(assembled);
      // A step number past the end, or nonsense, is not a way to another picture.
      expect(poseKey(worldAt(plan, count + 5, 0.5))).toBe(assembled);
      expect(poseKey(worldAt(plan, NaN, NaN))).toBe(poseKey(worldAt(plan, 0, 0)));
    });

    it('never lets a piece go backwards as t rises', () => {
      for (let step = 0; step < count; step++) {
        const pose = newStepPose(plan, step);
        const before = new Float32Array(pose.progress.length);
        for (const t of moments(200)) {
          stepPoseAt(plan, step, t, pose);
          pose.progress.forEach((value, mover) => {
            expect(value).toBeGreaterThanOrEqual(before[mover] ?? 0);
            before[mover] = value;
          });
        }
        expect([...before].every((value) => value === 1)).toBe(true);
      }
    });

    it('moves every part of a ready-built piece by the same amount, at every moment', () => {
      for (let step = 0; step < count; step++) {
        const planned = plan.steps[step];
        const pose = newStepPose(plan, step);
        for (const t of moments(20)) {
          stepPoseAt(plan, step, t, pose);
          for (const mover of planned?.movers ?? []) {
            const first = [pose.offsets[mover.slot * 3], pose.offsets[mover.slot * 3 + 1], pose.offsets[mover.slot * 3 + 2]];
            for (let part = 1; part < mover.parts.length; part++) {
              const slot = (mover.slot + part) * 3;
              expect([pose.offsets[slot], pose.offsets[slot + 1], pose.offsets[slot + 2]]).toEqual(first);
            }
          }
        }
      }
    });

    it('holds a piece out at its full distance until its turn comes', () => {
      for (let step = 0; step < count; step++) {
        const planned = plan.steps[step];
        const pose = stepPoseAt(plan, step, 0, newStepPose(plan, step));
        for (const mover of planned?.movers ?? []) {
          const ridden = mover.rides >= 0 ? planned?.movers[mover.rides] : undefined;
          for (let axis = 0; axis < 3; axis++) {
            const want = (mover.dir[axis] ?? 0) * mover.dist + (ridden ? (ridden.dir[axis] ?? 0) * ridden.dist : 0);
            expect(pose.offsets[mover.slot * 3 + axis]).toBeCloseTo(want, 9);
          }
        }
      }
    });

    it('keeps a fastener that rides a piece over its hole: no jump anywhere on the way in', () => {
      for (let step = 0; step < count; step++) {
        const planned = plan.steps[step];
        const riders = (planned?.movers ?? []).filter((mover) => mover.rides >= 0);
        if (riders.length === 0) continue;
        const pose = newStepPose(plan, step);
        const last = new Map<number, number[]>();
        for (const t of moments(2000)) {
          stepPoseAt(plan, step, t, pose);
          for (const mover of riders) {
            const now = [pose.offsets[mover.slot * 3] ?? 0, pose.offsets[mover.slot * 3 + 1] ?? 0, pose.offsets[mover.slot * 3 + 2] ?? 0];
            const before = last.get(mover.slot);
            // Two thousand looks at a move of a few hundred millimetres: no look is more than a few millimetres from the last.
            if (before) expect(Math.hypot(now[0]! - before[0]!, now[1]! - before[1]!, now[2]! - before[2]!)).toBeLessThan(3);
            last.set(mover.slot, now);
          }
        }
      }
    });

    it('gives a step that moves nothing one picture for every t', () => {
      plan.steps.forEach((planned, step) => {
        if (planned.durationMs > 0) return;
        const still = poseKey(worldAt(plan, step, 0));
        for (const t of [0.01, 0.3, 0.99, 1]) expect(poseKey(worldAt(plan, step, t))).toBe(still);
      });
      expect(plan.steps.some((planned) => planned.durationMs === 0)).toBe(true);
    });

    it('agrees with stepPoseAt on the step\'s own parts', () => {
      for (let step = 0; step < count; step++) {
        const planned = plan.steps[step];
        const pose = newStepPose(plan, step);
        const world = newWorldPose(plan);
        for (const t of [0, 0.11, 0.5, 0.83, 1]) {
          stepPoseAt(plan, step, t, pose);
          worldAt(plan, step, t, world);
          planned?.active.forEach((part, slot) => {
            expect([world.offsets[part * 3], world.offsets[part * 3 + 1], world.offsets[part * 3 + 2], world.opacity[part]]).toEqual([pose.offsets[slot * 3], pose.offsets[slot * 3 + 1], pose.offsets[slot * 3 + 2], pose.opacity[slot]]);
          });
          planned?.cables.forEach((cable, at) => expect(world.cableDrawn[cable]).toBe(pose.cableDrawn[at]));
        }
      }
    });
  });
}

describe('the marks of a step', () => {
  const plan = plans[0]![1];
  const stepOf = (id: string) => plan.steps.findIndex((step) => step.id === id);

  it('shows the see-through copy and the dashed line while a piece is out, and neither once it is in', () => {
    const step = stepOf('fit-memory');
    const out = stepPoseAt(plan, step, 0, newStepPose(plan, step));
    expect([...out.ghost].every((value) => value === 1)).toBe(true);
    expect([...out.trail].every((value) => value === 1)).toBe(true);
    expect([...out.outline].every((value) => value === 1)).toBe(true);
    const inPlace = stepPoseAt(plan, step, 1, newStepPose(plan, step));
    expect([...inPlace.ghost, ...inPlace.trail, ...inPlace.outline].every((value) => value === 0)).toBe(true);
  });

  it('swells the marks once, in the first 8% of the step, and never at rest', () => {
    const step = stepOf('fit-memory');
    const pose = newStepPose(plan, step);
    expect(stepPoseAt(plan, step, 0, pose).look).toBe(0);
    expect(stepPoseAt(plan, step, LOOK_SHARE / 2, pose).look).toBeCloseTo(1, 9);
    expect(stepPoseAt(plan, step, LOOK_SHARE, pose).look).toBe(0);
    expect(stepPoseAt(plan, step, 1, pose).look).toBe(0);
  });

  it('counts the numbered screws in, one at a time', () => {
    const step = stepOf('fit-mainboard');
    const pose = newStepPose(plan, step);
    expect([stepPoseAt(plan, step, 0, pose).current, pose.done]).toEqual([1, 0]);
    const screws = plan.steps[step]?.movers.filter((mover) => mover.number > 0) ?? [];
    const fifth = screws[4];
    // Just after the fourth screw has arrived the fifth is the one going in.
    const fourth = screws[3];
    stepPoseAt(plan, step, (fourth?.begin ?? 0) + (fourth?.span ?? 0) + 1e-6, pose);
    expect([pose.current, pose.done]).toEqual([fifth?.number, 4]);
    expect([stepPoseAt(plan, step, 1, pose).current, pose.done]).toEqual([0, 9]);
    // A step with no numbered screws counts nothing.
    const lid = stepOf('close-lid');
    const lidPose = stepPoseAt(plan, lid, 0.5, newStepPose(plan, lid));
    expect([lidPose.current, lidPose.done]).toEqual([0, 0]);
  });

  it('draws a cable on along its route: ends first, then the line, then the cable itself', () => {
    const step = stepOf('drive-data-cable');
    const pose = newStepPose(plan, step);
    stepPoseAt(plan, step, 0, pose);
    // The still at t = 0 already shows both ends (at half strength), and no cable yet.
    expect([pose.cableEnds[0], pose.cableDrawn[0], pose.cableLine[0], pose.opacity[0]]).toEqual([0.5, 0, 1, 0]);
    stepPoseAt(plan, step, 0.5, pose);
    expect(pose.cableEnds[0]).toBe(1);
    expect(pose.cableDrawn[0]).toBeGreaterThan(0.2);
    expect(pose.cableDrawn[0]).toBeLessThan(0.8);
    stepPoseAt(plan, step, 1, pose);
    expect([pose.cableEnds[0], pose.cableDrawn[0], pose.cableLine[0], pose.opacity[0]]).toEqual([1, 1, 0, 1]);
    // A cable drawn from its route alone keeps its line.
    const floor = stepOf('floor-cables');
    const floorPose = stepPoseAt(plan, floor, 1, newStepPose(plan, floor));
    expect([...floorPose.cableLine]).toEqual([1, 1]);
    expect([...floorPose.cableDrawn]).toEqual([1, 1]);
    // The second cable of a step waits for the first.
    stepPoseAt(plan, floor, 0.5, floorPose);
    expect(floorPose.cableDrawn[0]).toBeGreaterThan(floorPose.cableDrawn[1] ?? 1);
  });
});

describe('poseKey', () => {
  const plan = plans[1]![1];

  it('is the same text for the same pose and another text for any other', () => {
    const key = poseKey(worldAt(plan, 0, 0.5));
    expect(poseKey(worldAt(plan, 0, 0.5))).toBe(key);
    expect(poseKey(worldAt(plan, 0, 0.51))).not.toBe(key);
    expect(poseKey(worldAt(plan, 1, 0.5))).not.toBe(key);
    const pose = worldAt(plan, 0, 0.5);
    pose.shown[0] = 0;
    expect(poseKey(pose)).not.toBe(key);
  });

  it('counts a part that is wholly see-through as not drawn', () => {
    const pose = worldAt(plan, 5, 1);
    const key = poseKey(pose);
    pose.opacity[11] = 0;
    const unseen = poseKey(pose);
    pose.opacity[11] = 1;
    pose.shown[11] = 0;
    expect(poseKey(pose)).toBe(unseen);
    expect(unseen).not.toBe(key);
  });
});

describe('restT', () => {
  it('rests a step at 0 while it is held or motion is reduced, else at 1', () => {
    expect(restT({ held: false, reduced: false, moves: true })).toBe(1);
    expect(restT({ held: true, reduced: false, moves: true })).toBe(0);
    expect(restT({ held: false, reduced: true, moves: true })).toBe(0);
    expect(restT({ held: true, reduced: true, moves: true })).toBe(0);
  });

  it('has nothing to wait for on a step that moves nothing', () => {
    expect(restT({ held: true, reduced: true, moves: false })).toBe(1);
  });
});
