/**
 * The step stage: puts the pose of a step on screen. It reads the compiled guide (the plan), asks
 * pose.ts where every part is for a step and a moment `t`, and writes that through the part store
 * and the styler. The picture round it (the camera for the step, the marks at the seats, the
 * cables, the fading of parts in the way) is the host's: it is told when a step is put on show
 * (`placed`) and whenever the marks of the step change (`posed`).
 *
 * Two modes, never mixed: outside build mode the step pose is zero and the blow-up owns the
 * offsets; in build mode the blow-up is held at 0 and this stage owns them.
 *
 * What costs what:
 *   show(step)    once per change of step: every part is reconciled (drawn or not, tint, place)
 *   a frame of a move (play, seek)    only the step's own parts are touched, however big the model
 *   at rest       nothing runs
 */
import type { GuidePlan } from '../../guide/compile';
import { newStepPose, newWorldPose, restT, stepPoseAt, worldAt, type StepPose, type WorldPose } from '../../guide/pose';
import type { PartStore } from '../partStore';
import { readAsOne } from './oneBlock';
import type { PartStyler } from './styler';

export interface StepState {
  /** True in build mode. */
  active: boolean;
  /** The step on show, counted from 0; equal to `count` when the guide is finished. */
  step: number;
  /** How many steps the guide has; 0 when there is no usable guide. */
  count: number;
  /** The moment inside the step: 0 the piece is held out, 1 it is in place. */
  t: number;
  playing: boolean;
  /** True while the step is held at t = 0 (a warning on it is not confirmed yet). */
  held: boolean;
  /** False when nothing in the step moves: there is nothing to play or to seek. */
  moves: boolean;
}

export interface StepStage {
  /** The compiled guide, or null for none. Leaves build mode. */
  setPlan(plan: GuidePlan | null): void;
  plan(): GuidePlan | null;
  /** The one way in: stops the blow-up and its auto-play, sets the blow-up to 0, clears the selection and its fades; then shows the step it was last on, at rest. */
  enter(): void;
  /** The one way out: step offsets to 0, every part drawn, bounds refreshed, the whole model framed. */
  leave(): void;
  /**
   * Goes to a step (0 to count) at `t`; enters build mode first if need be. Every part is
   * reconciled, once. Stops any play. Left out, `t` is where the step rests (0 while held or under
   * reduced motion, else 1). While held, the step is shown at 0 whatever `t` says.
   */
  show(step: number, t?: number): void;
  /** Moves the step on show to a moment `t`, at once. Refused while held. Stops any play. */
  seek(t: number): void;
  /** Plays from where `t` is to 1 (from 0 when it is already at 1). Refused while held. Under reduced motion it jumps to 1. */
  play(): void;
  pause(): void;
  /** While true the step stays at t = 0: play() and seek() do nothing. */
  setHeld(held: boolean): void;
  state(): StepState;
  /** Settles when nothing is playing, flying or fading. */
  settled(): Promise<void>;
  /** The marks of the step on show (how strongly each one shows right now); null outside build mode or when finished. */
  pose(): StepPose | null;
  /** How much of each cable of the plan is drawn right now, 0 to 1 (all 0 outside build mode). */
  cableDrawn(): Float32Array;
  /** How many parts the last frame of a move (play or seek) handed to the store; 0 after a change of step. */
  writes(): number;
  dispose(): void;
}

/** What the step stage needs from the engine. A test can stand in for all of it. */
export interface StepHost {
  /** The open guide's store and styler; null while no guide is open. */
  guide(): { store: Pick<PartStore, 'setOffsets' | 'setOffsetsFor' | 'motionSettled'>; styler: PartStyler; count: number } | null;
  /** Build mode is about to begin: stop the blow-up, set it to 0, clear the selection. */
  entering(): void;
  /** A step has just been put on show: bounds, the floor words and the camera's limits follow from its boxes. */
  placed(plan: GuidePlan, step: number): void;
  /** The pieces of the step on show have stopped moving (after a play or a seek). */
  rested(plan: GuidePlan, step: number): void;
  /**
   * The marks of the step on show are to be drawn for this pose: after a change of step (following
   * `placed`) and on every frame of a move. Null when the guide is finished. Left out: no marks.
   */
  posed?(plan: GuidePlan, step: number, pose: StepPose | null): void;
  /** True while the camera is still on its way to the step: a play waits for it to arrive. Left out: never. */
  flying?(): boolean;
  /** Build mode has ended and every part is back in place. */
  left(): void;
  addTicker(ticker: (nowMs: number) => boolean): () => void;
  /** Calls the listener whenever the picture has come to rest. Returns how to stop. */
  onRest(listener: () => void): () => void;
  invalidate(): void;
  wake(): void;
  reducedMotion(): boolean;
  /** Settles once the picture has come to rest (no flight, no fade, no frame waiting). */
  atRest(): Promise<void>;
  emit(state: StepState): void;
}

const clamp01 = (value: number): number => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0);

export function createStepStage(host: StepHost): StepStage {
  let plan: GuidePlan | null = null;
  let active = false;
  let step = 0;
  let t = 0;
  let playing = false;
  let held = false;
  /** Everything the plan needs room for; made once per plan. */
  let world: WorldPose | null = null;
  let inStep = new Uint8Array(0);
  /** Per part: 1 for a part the step on show takes off the picture. */
  let hidden = new Uint8Array(0);
  /** Per part: 1 for a piece of the step on show that carries its own line (see styler.ts). */
  let stepLines = new Uint8Array(0);
  let cableDrawn = new Float32Array(0);
  /** The parts whose opacity changed in a frame: room for the biggest step. */
  let changed = new Int32Array(0);
  /** Made once per change of step. */
  let pose: StepPose | null = null;
  let writes = 0;
  /** Where a play started: the moment `t` it started from and the time of its first frame (null until that frame). */
  let playFrom = 0;
  let playStartMs: number | null = null;
  /** True after a seek: the store's cached bounds are brought up to date when the picture next rests. */
  let unsettled = false;
  const waiting = new Set<() => void>();

  const planned = () => (plan ? plan.steps[step] : undefined);
  const moves = () => (planned()?.durationMs ?? 0) > 0;
  const state = (): StepState => ({ active, step, count: plan?.steps.length ?? 0, t, playing, held, moves: active && moves() });
  let lastEmitted = '';
  const emit = () => {
    const now = state();
    const key = `${now.active}|${now.step}|${now.count}|${now.t}|${now.playing}|${now.held}|${now.moves}`;
    if (key === lastEmitted) return;
    lastEmitted = key;
    host.emit(now);
  };
  const stopWaiting = () => {
    for (const done of [...waiting]) done();
    waiting.clear();
  };
  /** The motion has stopped: cached bounds are brought up to date and the engine is told where the pieces are. */
  const settle = () => {
    unsettled = false;
    const guide = host.guide();
    if (!guide || !plan || !active) return;
    guide.store.motionSettled();
    host.rested(plan, step);
  };
  const stopPlaying = () => {
    if (!playing) return;
    playing = false;
    playStartMs = null;
    settle();
    stopWaiting();
  };

  /** One frame of a move: only this step's parts are touched. */
  const applyT = (next: number) => {
    const guide = host.guide();
    const current = planned();
    if (!guide || !plan || !pose || !current) return;
    t = clamp01(next);
    stepPoseAt(plan, step, t, pose);
    guide.store.setOffsetsFor(current.active, pose.offsets);
    const solid = guide.styler.state.poseOpacity;
    let many = 0;
    for (let slot = 0; slot < current.active.length; slot++) {
      const part = current.active[slot] ?? -1;
      const want = pose.opacity[slot] ?? 1;
      if (solid[part] === want) continue;
      solid[part] = want;
      changed[many] = part;
      many += 1;
    }
    if (many > 0) guide.styler.applyFor(changed, many);
    for (let index = 0; index < current.cables.length; index++) cableDrawn[current.cables[index] ?? -1] = pose.cableDrawn[index] ?? 0;
    writes = current.active.length;
    host.posed?.(plan, step, pose);
    host.invalidate();
  };

  const removeTicker = host.addTicker((nowMs) => {
    const current = planned();
    if (!playing || !current || !active) return false;
    // The move plays when the camera has arrived: a piece that sets off while the view is still
    // swinging round is not seen leaving.
    if (playStartMs === null && host.flying?.()) return true;
    // The time stamp of the first frame can be from before play() was called: the play starts with that frame.
    if (playStartMs === null) playStartMs = nowMs;
    const next = current.durationMs > 0 ? playFrom + Math.max(0, nowMs - playStartMs) / current.durationMs : 1;
    applyT(next >= 1 ? 1 : next);
    if (t >= 1) stopPlaying();
    emit();
    return playing;
  });
  const removeRest = host.onRest(() => {
    if (unsettled) settle();
  });

  const reconcile = (to: number, wanted: number | undefined) => {
    const guide = host.guide();
    if (!plan || !world || !guide) return;
    if (playing) {
      playing = false;
      playStartMs = null;
      stopWaiting();
    }
    step = Math.min(plan.steps.length, Math.max(0, Math.round(Number.isFinite(to) ? to : 0)));
    const current = planned();
    const canMove = (current?.durationMs ?? 0) > 0;
    // A step that moves nothing has one picture; a held step waits at 0 whatever was asked.
    t = !current || !canMove ? 1 : held ? 0 : wanted === undefined ? restT({ held, reduced: host.reducedMotion(), moves: canMove }) : clamp01(wanted);
    worldAt(plan, step, t, world);
    inStep.fill(0);
    if (current) for (let slot = 0; slot < current.active.length; slot++) inStep[current.active[slot] ?? -1] = 1;
    const style = guide.styler.state;
    style.mode = 'build';
    style.shown = world.shown;
    style.inStep = inStep;
    hidden.fill(0);
    if (current) for (let listed = 0; listed < current.hide.length; listed++) hidden[current.hide[listed] ?? -1] = 1;
    style.hidden = current && current.hide.length > 0 ? hidden : null;
    // The pieces that read as one block with another of the step's pieces carry their own line.
    // Where they sit decides it, once per step: they travel together, and the answer must not
    // flicker on and off on the way in. (A cable is marked by its route, not by a line round it.)
    stepLines.fill(0);
    let anyLine = false;
    if (current) {
      const flags = readAsOne(current.movers.map((mover) => (mover.how === 'cable' ? null : mover.seat)));
      current.movers.forEach((mover, index) => {
        if (!flags[index]) return;
        for (const part of mover.parts) stepLines[part] = 1;
        anyLine = true;
      });
    }
    style.stepLines = anyLine ? stepLines : null;
    style.poseOpacity.set(world.opacity);
    guide.styler.apply();
    // Every part, once: right whatever was on show before.
    guide.store.setOffsets(world.offsets);
    guide.store.motionSettled();
    cableDrawn.set(world.cableDrawn);
    pose = current ? stepPoseAt(plan, step, t, newStepPose(plan, step)) : null;
    writes = 0;
    unsettled = false;
    host.placed(plan, step);
    host.posed?.(plan, step, pose);
    host.invalidate();
    emit();
  };

  const begin = (): boolean => {
    if (active) return true;
    if (!plan || !host.guide()) return false;
    host.wake();
    host.entering();
    active = true;
    return true;
  };

  const leave = () => {
    if (!active) return;
    playing = false;
    playStartMs = null;
    active = false;
    pose = null;
    writes = 0;
    unsettled = false;
    cableDrawn.fill(0);
    const guide = host.guide();
    if (guide && world) {
      const style = guide.styler.state;
      style.mode = 'look';
      style.shown = null;
      style.inStep = null;
      style.hidden = null;
      style.stepLines = null;
      style.poseOpacity.fill(1);
      guide.styler.apply();
      world.offsets.fill(0);
      guide.store.setOffsets(world.offsets);
      guide.store.motionSettled();
    }
    stopWaiting();
    host.left();
    host.invalidate();
    emit();
  };

  return {
    setPlan(next) {
      leave();
      const guide = host.guide();
      // A plan made for another model (a guide that was closed meanwhile) is not used.
      plan = next && guide && next.count === guide.count ? next : null;
      step = 0;
      t = 0;
      held = false;
      world = plan ? newWorldPose(plan) : null;
      inStep = new Uint8Array(plan?.count ?? 0);
      hidden = new Uint8Array(plan?.count ?? 0);
      stepLines = new Uint8Array(plan?.count ?? 0);
      cableDrawn = new Float32Array(plan?.cables.length ?? 0);
      changed = new Int32Array(plan ? Math.max(0, ...plan.steps.map((each) => each.active.length)) : 0);
      emit();
    },

    plan: () => plan,

    enter() {
      if (active || !begin()) return;
      reconcile(step, undefined);
    },

    leave,

    show(to, wanted) {
      if (!begin()) return;
      host.wake();
      reconcile(to, wanted);
    },

    seek(next) {
      if (!active || held || !moves()) return;
      host.wake();
      if (playing) {
        playing = false;
        playStartMs = null;
        stopWaiting();
      }
      applyT(next);
      unsettled = true;
      emit();
    },

    play() {
      if (!active || held || !moves() || playing) return;
      host.wake();
      if (host.reducedMotion()) {
        applyT(1);
        settle();
        emit();
        return;
      }
      if (t >= 1) applyT(0);
      playing = true;
      playFrom = t;
      playStartMs = null;
      host.invalidate();
      emit();
    },

    pause() {
      if (!playing) return;
      stopPlaying();
      emit();
    },

    setHeld(next) {
      if (next === held) return;
      held = next;
      if (held && active) {
        if (playing) {
          playing = false;
          playStartMs = null;
          stopWaiting();
        }
        if (moves() && t !== 0) {
          applyT(0);
          settle();
        }
      }
      emit();
    },

    state,

    settled: () => (playing ? new Promise<void>((done) => waiting.add(done)) : Promise.resolve()).then(() => host.atRest()),

    pose: () => (active ? pose : null),

    cableDrawn: () => cableDrawn,

    writes: () => writes,

    dispose() {
      leave();
      removeTicker();
      removeRest();
      plan = null;
      world = null;
    },
  };
}
