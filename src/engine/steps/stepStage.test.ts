// Checks the step stage without a browser: a store that only keeps what it is told stands in for
// the 3D one, and a host that counts stands in for the engine.
import { describe, expect, it } from 'vitest';
import { compileGuide, type GuidePlan } from '../../guide/compile';
import { poseKey, worldAt } from '../../guide/pose';
import { standin } from '../../guide/testfiles';
import { kitGuide, kitParts, repeatBundle } from '../../guide/testkit';
import { STUDIO } from '../looks/studio';
import { createStepStage, type StepHost, type StepState } from './stepStage';
import { createPartStyler } from './styler';

/** A store that keeps what it is told and counts how much work it was given. */
function fakeStore(count: number) {
  const offsets = new Float64Array(count * 3);
  const visible = new Uint8Array(count).fill(1);
  const opacity = new Float32Array(count).fill(1);
  const tinted = new Set<number>();
  const work = { fullMoves: 0, listedMoves: 0, partsListed: 0, settles: 0, styleCalls: 0 };
  return {
    offsets,
    visible,
    opacity,
    tinted,
    work,
    setOffsets(next: ArrayLike<number>) {
      work.fullMoves += 1;
      for (let at = 0; at < offsets.length; at++) offsets[at] = next[at] ?? 0;
    },
    setOffsetsFor(indices: ArrayLike<number>, next: ArrayLike<number>) {
      work.listedMoves += 1;
      work.partsListed += indices.length;
      for (let listed = 0; listed < indices.length; listed++) for (let axis = 0; axis < 3; axis++) offsets[(indices[listed] ?? 0) * 3 + axis] = next[listed * 3 + axis] ?? 0;
    },
    motionSettled: () => void (work.settles += 1),
    setVisible(part: number, show: boolean) {
      work.styleCalls += 1;
      visible[part] = show ? 1 : 0;
    },
    setTint(part: number, colour: unknown) {
      work.styleCalls += 1;
      if (colour === null) tinted.delete(part);
      else tinted.add(part);
    },
    setOpacity(part: number, value: number) {
      work.styleCalls += 1;
      opacity[part] = value;
    },
    setMute: () => void (work.styleCalls += 1),
  };
}

function rig(plan: GuidePlan | null, count = plan?.count ?? 0) {
  const store = fakeStore(count);
  const styler = createPartStyler(store, count, STUDIO);
  const seen = { entering: 0, placed: [] as number[], rested: [] as number[], left: 0, frames: 0, states: [] as StepState[] };
  let ticker: (nowMs: number) => boolean = () => false;
  let rest: () => void = () => {};
  const flags = { reduced: false, open: true };
  const host: StepHost = {
    guide: () => (flags.open ? { store, styler, count } : null),
    entering: () => void (seen.entering += 1),
    placed: (_plan, step) => void seen.placed.push(step),
    rested: (_plan, step) => void seen.rested.push(step),
    left: () => void (seen.left += 1),
    addTicker(next) {
      ticker = next;
      return () => {};
    },
    onRest(listener) {
      rest = listener;
      return () => {};
    },
    invalidate: () => void (seen.frames += 1),
    wake: () => {},
    reducedMotion: () => flags.reduced,
    atRest: () => Promise.resolve(),
    emit: (state) => void seen.states.push(state),
  };
  const stage = createStepStage(host);
  stage.setPlan(plan);
  /** What the store really shows, as one text. */
  const shownKey = () => poseKey({ shown: store.visible, offsets: store.offsets, opacity: store.opacity, cableDrawn: stage.cableDrawn() });
  return { stage, store, styler, seen, flags, frame: (nowMs: number) => ticker(nowMs), rest: () => rest(), shownKey };
}

/** The same numbers every run. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const files = standin();
const standinPlan = compileGuide(files.guide, files.parts);
const kitPlan = compileGuide(kitGuide(), kitParts());

describe("the step stage: a piece's own line", () => {
  it('is asked for the pieces of the step that read as one block, for the whole step, and for no other', () => {
    const { stage, styler } = rig(standinPlan);
    const idOf = (index: number) => files.parts.parts[index]?.id ?? '';
    const withLine = () => [...(styler.state.stepLines ?? [])].flatMap((flag, index) => (flag === 1 ? [idOf(index)] : []));
    const heatsinks = standinPlan.steps.findIndex((step) => step.id === 'fit-heatsinks');
    for (const t of [0, 0.5, 1]) {
      stage.show(heatsinks, t);
      expect(withLine()).toEqual(['standin-4u#0/heatsink-0#0', 'standin-4u#0/heatsink-1#0']);
    }
    stage.seek(0.3);
    expect(withLine()).toHaveLength(2);
    // The memory modules stand as a row of things: none.
    stage.show(standinPlan.steps.findIndex((step) => step.id === 'fit-memory'));
    expect(styler.state.stepLines ?? null).toBeNull();
    stage.show(heatsinks);
    stage.leave();
    expect(styler.state.stepLines ?? null).toBeNull();
  });
});

describe('the step stage: what is on show', () => {
  it('starts in "Look around", with nothing touched', () => {
    const { stage, store, seen } = rig(kitPlan);
    expect(stage.state()).toEqual({ active: false, step: 0, count: 6, t: 0, playing: false, held: false, moves: false });
    expect(store.work).toEqual({ fullMoves: 0, listedMoves: 0, partsListed: 0, settles: 0, styleCalls: 0 });
    expect(seen.entering).toBe(0);
    expect(stage.pose()).toBeNull();
  });

  it('shows a step exactly as the pose rule says, for every step and several moments', () => {
    const { stage, shownKey, seen } = rig(standinPlan);
    for (let step = 0; step <= standinPlan.steps.length; step++) {
      for (const t of [0, 0.5, 1]) {
        stage.show(step, t);
        expect(shownKey()).toBe(poseKey(worldAt(standinPlan, step, t)));
      }
    }
    // One way in, however many steps were shown.
    expect(seen.entering).toBe(1);
    expect(seen.placed).toHaveLength((standinPlan.steps.length + 1) * 3);
  });

  it('tints the step\'s own pieces and nothing else', () => {
    const { stage, store } = rig(kitPlan);
    stage.show(0, 0);
    expect([...store.tinted].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5]);
    stage.show(1, 0);
    expect([...store.tinted]).toEqual([6]);
    stage.show(6);
    expect([...store.tinted]).toEqual([]);
  });

  it('ends on the right picture after 200 jumps and seeks in any order', () => {
    const { stage, shownKey } = rig(standinPlan);
    const random = seeded(20261113);
    stage.show(0);
    for (let move = 0; move < 200; move++) {
      if (random() < 0.5) stage.show(Math.floor(random() * (standinPlan.steps.length + 1)), random() < 0.3 ? undefined : random());
      else stage.seek(random());
      const now = stage.state();
      expect(shownKey()).toBe(poseKey(worldAt(standinPlan, now.step, now.t)));
    }
  });

  it('reaches the same picture of a step whichever way it came', () => {
    const cold = rig(standinPlan);
    cold.stage.show(6, 0);
    const forwards = rig(standinPlan);
    for (let step = 0; step <= 6; step++) forwards.stage.show(step, step === 6 ? 0 : 1);
    const backwards = rig(standinPlan);
    backwards.stage.show(14);
    for (let step = 13; step >= 6; step--) backwards.stage.show(step, 0);
    const played = rig(standinPlan);
    played.stage.show(5, 0.2);
    played.stage.play();
    played.frame(0);
    played.frame(1e6);
    played.stage.show(6, 0.7);
    played.stage.seek(0);
    expect(forwards.shownKey()).toBe(cold.shownKey());
    expect(backwards.shownKey()).toBe(cold.shownKey());
    expect(played.shownKey()).toBe(cold.shownKey());
  });

  it('takes a step number out of range to the nearest end', () => {
    const { stage } = rig(kitPlan);
    stage.show(99);
    expect(stage.state().step).toBe(6);
    stage.show(-4);
    expect(stage.state().step).toBe(0);
  });

  it('leaves build mode with every part drawn, solid, untinted and in place', () => {
    const { stage, store, seen, styler } = rig(kitPlan);
    stage.show(3, 0.4);
    stage.leave();
    expect(stage.state().active).toBe(false);
    expect([...store.visible].every((value) => value === 1)).toBe(true);
    expect([...store.opacity].every((value) => value === 1)).toBe(true);
    expect([...store.offsets].every((value) => value === 0)).toBe(true);
    expect(store.tinted.size).toBe(0);
    expect(styler.state.mode).toBe('look');
    expect(seen.left).toBe(1);
    expect([...stage.cableDrawn()]).toEqual([0, 0]);
    expect(stage.pose()).toBeNull();
    // enter() comes back to the step it was on, at rest.
    stage.enter();
    expect(stage.state()).toEqual({ active: true, step: 3, count: 6, t: 1, playing: false, held: false, moves: true });
    expect(seen.entering).toBe(2);
  });

  it('does nothing without a plan, and does not use a plan made for another model', () => {
    const none = rig(null, 14);
    none.stage.show(2);
    none.stage.enter();
    expect(none.stage.state().active).toBe(false);
    expect(none.seen.entering).toBe(0);
    const wrong = rig(kitPlan, 99);
    expect(wrong.stage.plan()).toBeNull();
    expect(wrong.stage.state().count).toBe(0);
  });

  it('leaves build mode when the plan is taken away', () => {
    const { stage, seen, store } = rig(kitPlan);
    stage.show(2);
    stage.setPlan(null);
    expect(stage.state()).toEqual({ active: false, step: 0, count: 0, t: 0, playing: false, held: false, moves: false });
    expect(seen.left).toBe(1);
    expect([...store.visible].every((value) => value === 1)).toBe(true);
  });
});

describe('the step stage: moving', () => {
  it('plays a step evenly with time, from where it is to the end, then rests', () => {
    const { stage, frame, seen, store } = rig(kitPlan);
    stage.show(1, 0);
    const ms = kitPlan.steps[1]?.durationMs ?? 0;
    stage.play();
    expect(stage.state().playing).toBe(true);
    expect(frame(5000)).toBe(true); // the first frame starts the clock
    expect(stage.state().t).toBe(0);
    expect(frame(5000 + ms / 4)).toBe(true);
    expect(stage.state().t).toBeCloseTo(0.25, 9);
    expect(frame(5000 + ms / 2)).toBe(true);
    expect(stage.state().t).toBeCloseTo(0.5, 9);
    const settlesBefore = store.work.settles;
    expect(frame(5000 + ms + 1)).toBe(false);
    expect(stage.state()).toEqual({ active: true, step: 1, count: 6, t: 1, playing: false, held: false, moves: true });
    expect(store.work.settles).toBe(settlesBefore + 1);
    expect(seen.rested).toEqual([1]);
    expect([...store.offsets].every((value) => value === 0)).toBe(true);
    // At rest nothing runs.
    expect(frame(99999)).toBe(false);
  });

  it('plays from part of the way in, and from the start again once it has arrived', () => {
    const { stage, frame } = rig(kitPlan);
    const ms = kitPlan.steps[1]?.durationMs ?? 0;
    stage.show(1, 0.5);
    stage.play();
    frame(0);
    frame(ms / 4);
    expect(stage.state().t).toBeCloseTo(0.75, 9);
    frame(ms);
    expect(stage.state().t).toBe(1);
    stage.play();
    expect(stage.state().t).toBe(0);
    expect(stage.state().playing).toBe(true);
  });

  it('can be paused, and settles when it stops', async () => {
    const { stage, frame, store } = rig(kitPlan);
    stage.show(1, 0);
    stage.play();
    frame(0);
    frame(300);
    let settled = false;
    const waiting = stage.settled().then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);
    const settlesBefore = store.work.settles;
    stage.pause();
    await waiting;
    expect(settled).toBe(true);
    expect(stage.state().playing).toBe(false);
    expect(stage.state().t).toBeGreaterThan(0);
    expect(stage.state().t).toBeLessThan(1);
    expect(store.work.settles).toBe(settlesBefore + 1);
    expect(frame(600)).toBe(false);
  });

  it('seeks at once, and brings the store\'s bounds up to date when the picture next rests', () => {
    const { stage, store, rest, seen, shownKey } = rig(kitPlan);
    stage.show(0, 0);
    const settlesBefore = store.work.settles;
    stage.seek(0.3);
    stage.seek(0.6);
    expect(stage.state().t).toBe(0.6);
    expect(shownKey()).toBe(poseKey(worldAt(kitPlan, 0, 0.6)));
    expect(store.work.settles).toBe(settlesBefore);
    rest();
    expect(store.work.settles).toBe(settlesBefore + 1);
    expect(seen.rested).toEqual([0]);
    rest(); // nothing moved since
    expect(store.work.settles).toBe(settlesBefore + 1);
  });

  it('holds a step at 0 while it is held: no play, no seek, whatever was asked', () => {
    const { stage, frame } = rig(kitPlan);
    stage.setHeld(true);
    stage.show(0, 0.8);
    expect(stage.state()).toEqual({ active: true, step: 0, count: 6, t: 0, playing: false, held: true, moves: true });
    stage.seek(0.5);
    stage.play();
    expect(frame(0)).toBe(false);
    expect(stage.state().t).toBe(0);
    stage.setHeld(false);
    stage.play();
    expect(stage.state().playing).toBe(true);
    // Holding again stops the play and puts the piece back out.
    frame(0);
    frame(500);
    stage.setHeld(true);
    expect(stage.state()).toEqual({ active: true, step: 0, count: 6, t: 0, playing: false, held: true, moves: true });
  });

  it('under reduced motion rests a step at 0 and jumps to the end instead of playing', () => {
    const { stage, flags, frame } = rig(kitPlan);
    flags.reduced = true;
    stage.show(1);
    expect(stage.state().t).toBe(0);
    stage.play();
    expect(stage.state()).toEqual({ active: true, step: 1, count: 6, t: 1, playing: false, held: false, moves: true });
    expect(frame(0)).toBe(false);
    flags.reduced = false;
    stage.show(1);
    expect(stage.state().t).toBe(1);
  });

  it('has nothing to play or seek on a step that moves nothing', () => {
    const { stage, shownKey, frame } = rig(kitPlan);
    stage.show(2, 0.3);
    expect(stage.state()).toEqual({ active: true, step: 2, count: 6, t: 1, playing: false, held: false, moves: false });
    const before = shownKey();
    stage.seek(0.5);
    stage.play();
    expect(frame(0)).toBe(false);
    expect(shownKey()).toBe(before);
  });

  it('says what changed, once per change', () => {
    const { stage, seen } = rig(kitPlan);
    seen.states.length = 0;
    stage.show(1, 0);
    stage.show(1, 0);
    stage.seek(0.5);
    stage.seek(0.5);
    expect(seen.states.map((state) => `${state.active} ${state.step} ${state.t}`)).toEqual(['true 1 0', 'true 1 0.5']);
  });
});

describe('the step stage: what a frame costs', () => {
  /** The work one frame of a step gives the store: calls and parts, for a model of any size. */
  const frameWork = (plan: GuidePlan, step: number) => {
    const { stage, store, frame } = rig(plan);
    stage.show(step, 0);
    const before = { ...store.work };
    stage.play();
    frame(0);
    const frames = 12;
    const ms = plan.steps[step]?.durationMs ?? 0;
    for (let at = 1; at <= frames; at++) frame((ms * at) / (frames + 1));
    const writes = stage.writes();
    stage.pause();
    return {
      frames: frames + 1,
      fullMoves: store.work.fullMoves - before.fullMoves,
      listedMoves: store.work.listedMoves - before.listedMoves,
      partsListed: store.work.partsListed - before.partsListed,
      styleCalls: store.work.styleCalls - before.styleCalls,
      writes,
    };
  };

  it('is the same for the stand-in and for the stand-in repeated 21 times (3,003 parts), for step 11', () => {
    const big = repeatBundle(files.parts, 21);
    expect(big.parts).toHaveLength(3003);
    const bigPlan = compileGuide(files.guide, big);
    expect(bigPlan.steps[10]?.id).toBe('gpu-modules');
    expect(bigPlan.steps[10]?.active.length).toBe(24);
    const small = frameWork(standinPlan, 10);
    const large = frameWork(bigPlan, 10);
    expect(large).toEqual(small);
    // One call per frame, the step's own 24 parts each time, and never a pass over the whole model.
    expect(small).toEqual({ frames: 13, fullMoves: 0, listedMoves: 13, partsListed: 13 * 24, styleCalls: 0, writes: 24 });
  });

  it('touches the style of a cable that is fading in, and of nothing else', () => {
    // Step 6 of the stand-in fits one cable with a shape.
    const work = frameWork(standinPlan, 5);
    expect(work.fullMoves).toBe(0);
    expect(work.partsListed).toBe(work.frames);
    expect(work.styleCalls).toBeGreaterThan(0);
    // Never more than a few calls a frame: the cable's own opacity, and once whether it is drawn.
    expect(work.styleCalls).toBeLessThanOrEqual(work.frames * 2);
  });

  it('reports how many parts the last frame of a move handed over, and 0 after a change of step', () => {
    const { stage } = rig(standinPlan);
    stage.show(10, 0);
    expect(stage.writes()).toBe(0);
    stage.seek(0.4);
    expect(stage.writes()).toBe(24);
    stage.show(11, 0);
    expect(stage.writes()).toBe(0);
  });
});
