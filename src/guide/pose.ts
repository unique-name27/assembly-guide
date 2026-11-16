/**
 * The step pose: where every part is, and how strongly every mark shows, for a step `s` and a
 * moment `t` inside it (0 the piece is held out, 1 it is in place). A pure function of the plan,
 * the step and `t`: the same answer however the step was reached, and nothing runs on a clock.
 *
 *   a part fitted before step s    drawn, exactly at its seat
 *   a part fitted after step s     not drawn
 *   a part fitted by step s        drawn, `dir * dist * (1 - progress)` from its seat, exactly 0 at t = 1
 *
 * `s` runs from 0 to the number of steps; the last value is "finished": the assembled model.
 */
import { ease } from '../engine/explode';
import type { GuidePlan, PlanMover } from './compile';
import { LOOK_SHARE } from './timeline';

export interface WorldPose {
  /** Per part: 1 drawn, 0 not. */
  shown: Uint8Array;
  /** Three per part, CAD millimetres. */
  offsets: Float64Array;
  /** Per part: 1, except a cable fading in or a piece that appears where it sits. */
  opacity: Float32Array;
  /** Per cable of the plan: 0 not yet, 1 complete. */
  cableDrawn: Float32Array;
}

export interface StepPose {
  /** Three per part of `step.active`. */
  offsets: Float64Array;
  /** Per part of `step.active`. */
  opacity: Float32Array;
  /** Per mover: 0 held out, 1 in place. */
  progress: Float32Array;
  /** Per mover: the see-through copy at the seat, 1 until the piece is 60% in, 0 on arrival. */
  ghost: Float32Array;
  /**
   * Per mover: the dashed outline at the seat, 1 while the piece is out, falling to 0 as it
   * arrives. (What draws it keeps the look's own rest strength under that.)
   */
  outline: Float32Array;
  /** Per mover: the dashed line from the piece to its seat; it goes as the piece arrives. */
  trail: Float32Array;
  /** 0 to 1 to 0 over the first LOOK_SHARE of the step: a single swell of the marks. */
  look: number;
  /** Per cable of the step: how much of its route is drawn, 0 to 1. */
  cableDrawn: Float32Array;
  /** Per cable of the step: strength of its A and B marks. Never below a half, so a still at t = 0 shows both ends. */
  cableEnds: Float32Array;
  /** Per cable of the step: strength of the line along its route. A cable with a shape lets go of it as the cable itself shows. */
  cableLine: Float32Array;
  /** Number of the fastener going in now (or next), 0 when none. */
  current: number;
  /** How many numbered fasteners are in. */
  done: number;
}

/** The see-through copy at the seat stays whole until the piece is this far in. */
const GHOST_UNTIL = 0.6;
/** The dashed line to the seat goes over the last stretch of the way in. */
const TRAIL_UNTIL = 0.85;
/** Inside a cable's own stretch: the end marks come up, the route draws on, the cable itself shows, the route line goes. */
const ENDS_BY = 0.2;
const DRAW_FROM = 0.2;
const DRAW_TO = 0.8;
const SOLID_FROM = 0.45;
const LINE_UNTIL = 0.85;
/** The end marks of a cable waiting its turn show at this strength. */
const ENDS_WAITING = 0.5;

const clamp01 = (value: number): number => (value > 0 ? (value < 1 ? value : 1) : 0);
const clampT = (t: number): number => (Number.isFinite(t) ? clamp01(t) : 0);
/** How far through its own stretch something is at `t`: exactly 0 before it, exactly 1 at its end and at t = 1. */
const shareOf = (t: number, begin: number, span: number): number => {
  if (t >= 1) return 1;
  if (!(span > 0)) return t >= begin ? 1 : 0;
  return clamp01((t - begin) / span);
};

/** Which numbered fastener of a step is the one "going in" at a moment: the one answer for the marks on the picture and for the words over the slider. */
export interface NumberedNow {
  /** Number of the fastener going in now (or next), 0 when none is left or the step numbers nothing. */
  current: number;
  /** How many numbered fasteners are in. */
  done: number;
  /** True when `current` has set off (it is on its way in), false while it still waits its turn. */
  moving: boolean;
  /** The highest number of the step, 0 when it numbers nothing. */
  of: number;
}
const NUMBERS: NumberedNow = { current: 0, done: 0, moving: false, of: 0 };

/**
 * The numbered fasteners of a step at `t`: the first one that is not yet in is the one going in,
 * the ones that are in are done. Fasteners overlap a little on the way (the next sets off before
 * this one is down), and it is always the earlier one that is named until it is in. O(movers of
 * the step); makes nothing when `out` is given.
 */
export function numberedAt(plan: GuidePlan, step: number, t: number, out: NumberedNow = { current: 0, done: 0, moving: false, of: 0 }): NumberedNow {
  out.current = 0;
  out.done = 0;
  out.moving = false;
  out.of = 0;
  const planned = plan.steps[step];
  if (!planned) return out;
  const at = clampT(t);
  for (const mover of planned.movers) {
    if (!(mover.number > 0)) continue;
    if (mover.number > out.of) out.of = mover.number;
    const share = shareOf(at, mover.begin, mover.span);
    const progress = mover.how === 'cable' ? share : ease(share);
    if (progress >= 1) out.done += 1;
    else if (out.current === 0) {
      out.current = mover.number;
      out.moving = at > mover.begin;
    }
  }
  return out;
}

export function newStepPose(plan: GuidePlan, step: number): StepPose {
  const planned = plan.steps[step];
  const parts = planned?.active.length ?? 0;
  const movers = planned?.movers.length ?? 0;
  const cables = planned?.cables.length ?? 0;
  return {
    offsets: new Float64Array(parts * 3),
    opacity: new Float32Array(parts).fill(1),
    progress: new Float32Array(movers),
    ghost: new Float32Array(movers),
    outline: new Float32Array(movers),
    trail: new Float32Array(movers),
    look: 0,
    cableDrawn: new Float32Array(cables),
    cableEnds: new Float32Array(cables),
    cableLine: new Float32Array(cables),
    current: 0,
    done: 0,
  };
}

/**
 * Only this step's parts. The work grows with the parts in the step, never with the model, and
 * nothing new is made: this is what runs on every frame of a move. `out` must come from
 * newStepPose() for the same step. `step` equal to the number of steps (finished) leaves `out` empty.
 */
export function stepPoseAt(plan: GuidePlan, step: number, t: number, out: StepPose): StepPose {
  const planned = plan.steps[step];
  out.look = 0;
  out.current = 0;
  out.done = 0;
  if (!planned) return out;
  const at = clampT(t);
  out.look = at > 0 && at < LOOK_SHARE ? Math.sin((Math.PI * at) / LOOK_SHARE) : 0;
  const movers = planned.movers;
  for (let index = 0; index < movers.length; index++) {
    const mover = movers[index] as PlanMover;
    const share = shareOf(at, mover.begin, mover.span);
    const progress = mover.how === 'cable' ? share : ease(share);
    out.progress[index] = progress;
    let x = 0;
    let y = 0;
    let z = 0;
    let opacity = 1;
    if (mover.how === 'slide') {
      // Exactly 0 on arrival, never a sum that is nearly 0.
      if (progress < 1) {
        const out1 = mover.dist * (1 - progress);
        x = mover.dir[0] * out1;
        y = mover.dir[1] * out1;
        z = mover.dir[2] * out1;
      }
      if (mover.rides >= 0) {
        // A fastener waiting its turn stays over its hole in the piece it rides, all the way in.
        const slot = (movers[mover.rides] as PlanMover).slot * 3;
        x += out.offsets[slot] ?? 0;
        y += out.offsets[slot + 1] ?? 0;
        z += out.offsets[slot + 2] ?? 0;
      }
      out.ghost[index] = progress <= GHOST_UNTIL ? 1 : (1 - progress) / (1 - GHOST_UNTIL);
      out.outline[index] = 1 - progress;
      out.trail[index] = progress <= TRAIL_UNTIL ? 1 : (1 - progress) / (1 - TRAIL_UNTIL);
    } else {
      opacity = mover.how === 'cable' ? clamp01((share - SOLID_FROM) / (1 - SOLID_FROM)) : progress;
      out.ghost[index] = 0;
      out.outline[index] = 1 - progress;
      out.trail[index] = 0;
    }
    for (let part = 0; part < mover.parts.length; part++) {
      const slot = (mover.slot + part) * 3;
      out.offsets[slot] = x;
      out.offsets[slot + 1] = y;
      out.offsets[slot + 2] = z;
      out.opacity[mover.slot + part] = opacity;
    }
  }
  const numbers = numberedAt(plan, step, at, NUMBERS);
  out.current = numbers.current;
  out.done = numbers.done;
  for (let index = 0; index < planned.cables.length; index++) {
    const cable = plan.cables[planned.cables[index] ?? -1];
    if (!cable) continue;
    const share = shareOf(at, cable.begin, cable.span);
    out.cableEnds[index] = ENDS_WAITING + (1 - ENDS_WAITING) * clamp01(share / ENDS_BY);
    out.cableDrawn[index] = share >= 1 ? 1 : clamp01((share - DRAW_FROM) / (DRAW_TO - DRAW_FROM));
    out.cableLine[index] = cable.part >= 0 && share > LINE_UNTIL ? (1 - share) / (1 - LINE_UNTIL) : 1;
  }
  return out;
}

export function newWorldPose(plan: GuidePlan): WorldPose {
  return { shown: new Uint8Array(plan.count), offsets: new Float64Array(plan.count * 3), opacity: new Float32Array(plan.count).fill(1), cableDrawn: new Float32Array(plan.cables.length) };
}

/**
 * Every part. The work grows with the number of parts: for tests, step changes and checks, not
 * for every frame. `step` may be the number of steps (finished): the assembled model.
 */
export function worldAt(plan: GuidePlan, step: number, t: number, out: WorldPose = newWorldPose(plan)): WorldPose {
  const s = Math.min(plan.steps.length, Math.max(0, Math.floor(Number.isFinite(step) ? step : 0)));
  for (let index = 0; index < plan.count; index++) out.shown[index] = (plan.fitAt[index] ?? -1) < s ? 1 : 0;
  out.offsets.fill(0);
  out.opacity.fill(1);
  for (let index = 0; index < plan.cables.length; index++) out.cableDrawn[index] = (plan.cables[index]?.step ?? 0) < s ? 1 : 0;
  const planned = plan.steps[s];
  if (!planned) return out;
  const pose = stepPoseAt(plan, s, t, newStepPose(plan, s));
  for (let slot = 0; slot < planned.active.length; slot++) {
    const index = planned.active[slot] ?? -1;
    if (index < 0) continue;
    out.shown[index] = 1;
    out.offsets[index * 3] = pose.offsets[slot * 3] ?? 0;
    out.offsets[index * 3 + 1] = pose.offsets[slot * 3 + 1] ?? 0;
    out.offsets[index * 3 + 2] = pose.offsets[slot * 3 + 2] ?? 0;
    out.opacity[index] = pose.opacity[slot] ?? 1;
  }
  planned.cables.forEach((cable, at) => {
    out.cableDrawn[cable] = pose.cableDrawn[at] ?? 0;
  });
  return out;
}

/**
 * One short text for a whole pose: for each part, whether it is drawn (a part that is wholly
 * see-through counts as not drawn), its offset to 0.01 mm and its opacity to 0.001; then how much
 * of each cable is drawn. Two poses are the same picture exactly when their texts are equal.
 */
export function poseKey(pose: WorldPose): string {
  const out: string[] = [];
  for (let index = 0; index < pose.shown.length; index++) {
    const opacity = pose.opacity[index] ?? 1;
    if (!pose.shown[index] || !(opacity > 0)) {
      out.push('-');
      continue;
    }
    const x = Math.round((pose.offsets[index * 3] ?? 0) * 100);
    const y = Math.round((pose.offsets[index * 3 + 1] ?? 0) * 100);
    const z = Math.round((pose.offsets[index * 3 + 2] ?? 0) * 100);
    const solid = Math.round(opacity * 1000);
    // The usual case (in place and solid) is one character, so the text of a big model stays short.
    out.push(x === 0 && y === 0 && z === 0 && solid === 1000 ? '=' : `${x + 0},${y + 0},${z + 0},${solid}`);
  }
  const cables: string[] = [];
  for (let index = 0; index < pose.cableDrawn.length; index++) cables.push(String(Math.round((pose.cableDrawn[index] ?? 0) * 1000)));
  return `${out.join(' ')}|${cables.join(' ')}`;
}

/**
 * Where a step rests, however it was reached: at t = 0 while a warning on it is not confirmed and
 * under reduced motion (the still with the piece held out says which part, where and which way
 * round); otherwise at t = 1, in place. A step that moves nothing has one picture for every t.
 */
export function restT(input: { held: boolean; reduced: boolean; moves: boolean }): 0 | 1 {
  if (!input.moves) return 1;
  return input.held || input.reduced ? 0 : 1;
}
