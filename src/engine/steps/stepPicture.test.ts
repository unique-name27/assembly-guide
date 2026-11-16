// What the step stage tells the picture round it: the marks to draw for each pose, the wait for the
// camera before a step plays, and a part a step takes off the picture. No browser.
import { describe, expect, it } from 'vitest';
import { compileGuide, type GuidePlan } from '../../guide/compile';
import type { StepPose } from '../../guide/pose';
import { kitGuide, kitParts } from '../../guide/testkit';
import { STUDIO } from '../looks/studio';
import { createStepStage, type StepHost } from './stepStage';
import { createPartStyler, wantedStyle } from './styler';

function rig(plan: GuidePlan) {
  const count = plan.count;
  const visible = new Uint8Array(count).fill(1);
  const store = {
    setOffsets: () => {},
    setOffsetsFor: () => {},
    motionSettled: () => {},
    setVisible: (part: number, show: boolean) => void (visible[part] = show ? 1 : 0),
    setTint: () => {},
    setOpacity: () => {},
    setMute: () => {},
  };
  const styler = createPartStyler(store, count, STUDIO);
  const seen = { order: [] as string[], poses: [] as (StepPose | null)[] };
  const flags = { flying: false };
  let ticker: (nowMs: number) => boolean = () => false;
  const host: StepHost = {
    guide: () => ({ store, styler, count }),
    entering: () => {},
    placed: (_plan, step) => void seen.order.push(`placed ${step}`),
    posed: (_plan, step, pose) => {
      seen.order.push(`posed ${step}`);
      seen.poses.push(pose);
    },
    flying: () => flags.flying,
    rested: () => {},
    left: () => void seen.order.push('left'),
    addTicker(next) {
      ticker = next;
      return () => {};
    },
    onRest: () => () => {},
    invalidate: () => {},
    wake: () => {},
    reducedMotion: () => false,
    atRest: () => Promise.resolve(),
    emit: () => {},
  };
  const stage = createStepStage(host);
  stage.setPlan(plan);
  return { stage, styler, visible, seen, flags, frame: (nowMs: number) => ticker(nowMs) };
}

const plan = compileGuide(kitGuide(), kitParts());

describe('the step stage and the picture', () => {
  it('hands over the marks after a step is put on show, and on every frame of a move', () => {
    const { stage, seen } = rig(plan);
    stage.show(1, 0);
    expect(seen.order).toEqual(['placed 1', 'posed 1']);
    expect(seen.poses[0]?.ghost[0]).toBe(1);
    stage.seek(0.5);
    stage.seek(1);
    expect(seen.order).toEqual(['placed 1', 'posed 1', 'posed 1', 'posed 1']);
    expect(seen.poses[2]?.ghost[0]).toBe(0);
    // The pose handed over is the one the stage reports.
    expect(seen.poses[2]).toBe(stage.pose());
  });

  it('says there are no marks once the guide is finished', () => {
    const { stage, seen } = rig(plan);
    stage.show(plan.steps.length);
    expect(seen.order).toEqual([`placed ${plan.steps.length}`, `posed ${plan.steps.length}`]);
    expect(seen.poses[0]).toBeNull();
    stage.leave();
    expect(seen.order[seen.order.length - 1]).toBe('left');
  });

  it('waits for the camera to arrive before a step starts to play', () => {
    const { stage, flags, frame } = rig(plan);
    stage.show(1, 0);
    flags.flying = true;
    stage.play();
    // Frames go by while the camera flies: the step stays where it is, and more frames are asked for.
    expect(frame(1000)).toBe(true);
    expect(frame(1400)).toBe(true);
    expect(stage.state()).toMatchObject({ t: 0, playing: true });
    // The camera arrives: the play starts with that frame, not with the first one.
    flags.flying = false;
    frame(2000);
    expect(stage.state().t).toBe(0);
    frame(2000 + (plan.steps[1]?.durationMs ?? 0) / 2);
    expect(stage.state().t).toBeCloseTo(0.5, 6);
    frame(2000 + (plan.steps[1]?.durationMs ?? 0));
    expect(stage.state()).toMatchObject({ t: 1, playing: false });
  });

  it('can be paused while it waits for the camera', () => {
    const { stage, flags, frame } = rig(plan);
    stage.show(1, 0);
    flags.flying = true;
    stage.play();
    frame(1000);
    stage.pause();
    expect(stage.state()).toMatchObject({ t: 0, playing: false });
    expect(frame(1100)).toBe(false);
  });

  it('takes a part off the picture when the step asks for it, and only for that step', () => {
    const guide = kitGuide();
    const chip = guide.steps.find((step) => step.id === 'fit-chip');
    if (chip) chip.hide = ['feet'];
    const hiding = compileGuide(guide, kitParts());
    const feet = [...(hiding.steps[1]?.hide ?? [])];
    expect(feet).toHaveLength(2);
    const { stage, visible, styler } = rig(hiding);
    stage.show(0, 0);
    expect(feet.map((part) => visible[part])).toEqual([1, 1]);
    stage.show(1, 0);
    expect(feet.map((part) => visible[part])).toEqual([0, 0]);
    expect(wantedStyle(feet[0] ?? 0, styler.state).visible).toBe(false);
    stage.show(2);
    expect(feet.map((part) => visible[part])).toEqual([1, 1]);
    stage.show(1, 1);
    stage.leave();
    expect(feet.map((part) => visible[part])).toEqual([1, 1]);
    expect(styler.state.hidden ?? null).toBeNull();
  });
});
