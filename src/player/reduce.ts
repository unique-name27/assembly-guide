/**
 * The step-by-step player as a pure state machine: what a press of Next, Back, the play button,
 * "I have read this" and the rest does, as a new state and a list of commands for the controller
 * to carry out (controller.ts). Nothing here touches the page, the engine or a clock.
 *
 * Steps are counted from 0 everywhere in this file; `count` (one past the last step) is the
 * finished card. Only the wording a person reads counts from 1.
 *
 * Two rules shape everything:
 *   - Place and peek. `place` is the saved step (what resume returns to). It moves only on Start,
 *     Next, Back and "Continue from here". Every other way of getting to a step is a peek: the page
 *     says where the place is and offers to return to it, so looking something up never loses it.
 *   - A warning is read before anything moves. A step with a warning that has not been confirmed
 *     is held at t = 0. Next does not walk past it: it points at the warning and offers
 *     "Skip this step".
 */
import type { GuidePlan } from '../guide/compile';
import type { StepRef } from '../route';
import { doneSentence, inPlaceSentence, pausedSentence, peekSentence, shownOutSentence, stepSentence } from './announce';

export interface PlayerState {
  mode: 'look' | 'build';
  count: number;
  /** Step on screen, 0-based; `count` is the finished card. */
  showing: number;
  /** The saved place, or null before the first start. */
  place: number | null;
  peek: boolean;
  /** The moment inside the step where it rests, and whether it is playing. (While it plays, the live moment is the engine's.) */
  t: number;
  playing: boolean;
  /** A warning on this step is not confirmed. */
  held: boolean;
  /** Next was pressed while held: the sentence and **Skip this step** are showing. */
  nudged: boolean;
  /** Warning keys confirmed this visit. */
  acks: ReadonlySet<string>;
  reduced: boolean;
  /** One visible sentence (a link out of range, a resume note), or null. */
  notice: string | null;
}

export type PlayerEvent =
  | { type: 'start'; at: number; notice?: string | null }
  | { type: 'next' }
  | { type: 'back' }
  | { type: 'goto'; n: number; via: 'list' | 'link' | 'where'; notice?: string | null }
  /** Confirms the warnings of the step on screen: the one named, or all of them. */
  | { type: 'ack'; key?: string }
  | { type: 'skip' }
  /** The play button. `at` is the moment the step is at right now (the engine's), when it is known. */
  | { type: 'toggle'; at?: number }
  | { type: 'pause'; at?: number }
  | { type: 'seek'; t: number }
  | { type: 'ended' }
  | { type: 'return' }
  | { type: 'adopt' }
  | { type: 'leave' }
  | { type: 'motion'; reduced: boolean };

export type Command =
  | { type: 'enter' }
  | { type: 'leave' }
  /** Put step `n` (0-based; `count` is finished) on screen at the moment `t`. */
  | { type: 'show'; n: number; t: number }
  | { type: 'held'; value: boolean }
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'seek'; t: number }
  /** Write the place (and so the resume point) to storage. */
  | { type: 'save' }
  /** The address bar: step `n` (0-based), the finished card, or no step. `push` adds a history entry, so the browser's Back button leaves the steps. */
  | { type: 'address'; n: number | 'done' | null; push: boolean }
  | { type: 'say'; text: string }
  /**
   * Where the keyboard goes once the card has been drawn: the heading of the unread warning, the
   * step's title, or 'keep': it stays where it is when that is still in the page and in view, and
   * goes to the step otherwise. Every arrival carries one, so a change of step never leaves the
   * keyboard on a control that has gone.
   */
  | { type: 'focus'; target: 'warning' | 'title' | 'keep' };

export const READ_FIRST = 'Read the warning first.';
export const WARNING_READ = 'Warning read.';

/** The state before anything has been started: "Look around". */
export function initialState(count: number, options: { place?: number | null; reduced?: boolean; acks?: Iterable<string> } = {}): PlayerState {
  const place = options.place ?? null;
  return {
    mode: 'look',
    count,
    showing: 0,
    place: place === null ? null : clampStep(place, count),
    peek: false,
    t: 0,
    playing: false,
    held: false,
    nudged: false,
    acks: new Set(options.acks ?? []),
    reduced: options.reduced ?? false,
    notice: null,
  };
}

const clampStep = (n: number, count: number): number => Math.min(count, Math.max(0, Math.round(Number.isFinite(n) ? n : 0)));
const clamp01 = (t: number): number => (Number.isFinite(t) ? Math.min(1, Math.max(0, t)) : 0);

/** Warning keys of step `n` that hold it until confirmed. None for the finished card. */
export const gatesOf = (plan: GuidePlan, n: number): readonly string[] => plan.steps[n]?.gates ?? [];
/** Whether anything in step `n` moves (a step with no shape, and the finished card, do not). */
export const movesAt = (plan: GuidePlan, n: number): boolean => (plan.steps[n]?.durationMs ?? 0) > 0;
/** Warning keys of step `n` that have not been confirmed this visit. */
export const unreadGates = (plan: GuidePlan, n: number, acks: ReadonlySet<string>): string[] => gatesOf(plan, n).filter((key) => !acks.has(key));

/**
 * Which step a link means in this guide, and what to say when it does not name one exactly: a
 * number out of range gives the nearest step, an unknown name gives step 1.
 */
export function resolveStepRef(ref: StepRef, plan: GuidePlan): { n: number; notice: string | null } {
  const count = plan.steps.length;
  if (ref.kind === 'done') return { n: count, notice: null };
  if (ref.kind === 'id') {
    const at = plan.steps.findIndex((step) => step.id === ref.id);
    return at >= 0 ? { n: at, notice: null } : { n: 0, notice: `The link names a step ("${ref.id}") that is not in this guide. This is step 1.` };
  }
  if (ref.n < 1) return { n: 0, notice: `There is no step ${ref.n}. This is step 1, the first one.` };
  if (ref.n > count) return { n: Math.max(0, count - 1), notice: `This guide has ${count} steps, so there is no step ${ref.n}. This is step ${count}, the last one.` };
  return { n: ref.n - 1, notice: null };
}

interface Arrival {
  /** True when this arrival is a look at another step than the place. */
  peek: boolean;
  place: number | null;
  notice?: string | null;
  /** Put the keyboard on the step's title (a step chosen from a list, a peek, "Show where it goes"). */
  focusTitle?: boolean;
  /** Add a history entry (entering the steps from "Look around" by a button). */
  push?: boolean;
  save?: boolean;
}

/** Every way of getting to a step ends here, so every arrival is the same. */
function arrive(state: PlayerState, n: number, plan: GuidePlan, how: Arrival): { state: PlayerState; commands: Command[] } {
  const count = plan.steps.length;
  const to = clampStep(n, count);
  const finished = to >= count;
  const moves = movesAt(plan, to);
  const held = unreadGates(plan, to, state.acks).length > 0;
  const plays = !finished && moves && !held && !state.reduced;
  const commands: Command[] = [];
  if (state.mode !== 'build') commands.push({ type: 'enter' });
  commands.push({ type: 'held', value: held });
  commands.push({ type: 'show', n: to, t: finished || !moves ? 1 : 0 });
  if (how.save) commands.push({ type: 'save' });
  commands.push({ type: 'address', n: finished ? 'done' : to, push: how.push === true && state.mode !== 'build' });
  const words = finished ? doneSentence(count) : stepSentence(plan, to, held);
  commands.push({ type: 'say', text: how.peek ? `${peekSentence(to, how.place, count)} ${words}` : words });
  commands.push({ type: 'focus', target: how.focusTitle ? 'title' : 'keep' });
  if (plays) commands.push({ type: 'play' });
  return {
    state: {
      ...state,
      mode: 'build',
      count,
      showing: to,
      place: how.place,
      peek: how.peek,
      t: finished || !moves ? 1 : 0,
      playing: plays,
      held,
      nudged: false,
      notice: how.notice ?? null,
    },
    commands,
  };
}

const same = (state: PlayerState): { state: PlayerState; commands: Command[] } => ({ state, commands: [] });

export function reduce(state: PlayerState, event: PlayerEvent, plan: GuidePlan): { state: PlayerState; commands: Command[] } {
  const count = plan.steps.length;
  const building = state.mode === 'build';

  switch (event.type) {
    case 'start': {
      const at = clampStep(event.at, count);
      return arrive(state, at, plan, { peek: false, place: at, notice: event.notice ?? null, push: true, save: true, focusTitle: true });
    }

    case 'goto': {
      const n = clampStep(event.n, count);
      // A link opened with no place saved simply starts there (a phone that scanned a step's code).
      if (event.via === 'link' && state.place === null) return arrive(state, n, plan, { peek: false, place: n, notice: event.notice ?? null, save: true });
      return arrive(state, n, plan, { peek: n !== state.place, place: state.place, notice: event.notice ?? null, focusTitle: event.via !== 'link', push: event.via !== 'link' });
    }

    case 'motion': {
      if (event.reduced === state.reduced) return same(state);
      const next = { ...state, reduced: event.reduced };
      // Less motion was asked for while a step was playing: it stops where it is.
      if (building && event.reduced && state.playing) return { state: { ...next, playing: false }, commands: [{ type: 'pause' }, { type: 'say', text: pausedSentence(state.showing) }] };
      return same(next);
    }
  }

  if (!building) return same(state);

  switch (event.type) {
    case 'next': {
      if (state.showing >= count) return same(state);
      if (state.held) {
        // Nothing moves. The warning is pointed at, and "Skip this step" is offered.
        return { state: { ...state, nudged: true }, commands: [{ type: 'say', text: READ_FIRST }, { type: 'focus', target: 'warning' }] };
      }
      const to = state.showing + 1;
      if (state.peek) return arrive(state, to, plan, { peek: to !== state.place, place: state.place });
      return arrive(state, to, plan, { peek: false, place: to, save: true });
    }

    case 'skip': {
      if (!state.nudged || !state.held || state.showing >= count) return same(state);
      // Nothing is confirmed: the warning holds again whenever this step is shown.
      const to = state.showing + 1;
      if (state.peek) return arrive(state, to, plan, { peek: to !== state.place, place: state.place });
      return arrive(state, to, plan, { peek: false, place: to, save: true });
    }

    case 'back': {
      if (state.showing <= 0) return same(state);
      const to = state.showing - 1;
      if (state.peek) return arrive(state, to, plan, { peek: to !== state.place, place: state.place });
      return arrive(state, to, plan, { peek: false, place: to, save: true });
    }

    case 'ack': {
      if (!state.held) return same(state);
      const gates = gatesOf(plan, state.showing);
      const acks = new Set(state.acks);
      for (const key of gates) if (event.key === undefined || key === event.key) acks.add(key);
      const held = gates.some((key) => !acks.has(key));
      const commands: Command[] = [{ type: 'say', text: WARNING_READ }];
      if (held) return { state: { ...state, acks }, commands };
      commands.unshift({ type: 'held', value: false });
      const plays = movesAt(plan, state.showing) && !state.reduced;
      if (plays) commands.push({ type: 'play' });
      return { state: { ...state, acks, held: false, nudged: false, playing: plays }, commands };
    }

    case 'toggle': {
      if (state.held || !movesAt(plan, state.showing)) return same(state);
      const at = event.at === undefined ? state.t : clamp01(event.at);
      if (state.playing) return { state: { ...state, playing: false, t: at }, commands: [{ type: 'pause' }, { type: 'say', text: pausedSentence(state.showing) }] };
      // Under reduced motion nothing plays: the step is shown in place, or out again, and that is said
      // (with motion the end of the play says it; here nothing else would).
      if (state.reduced) {
        const to = at >= 1 ? 0 : 1;
        return { state: { ...state, t: to }, commands: [{ type: 'seek', t: to }, { type: 'say', text: to === 1 ? inPlaceSentence(state.showing) : shownOutSentence(state.showing) }] };
      }
      if (at >= 1) return { state: { ...state, playing: true, t: 0 }, commands: [{ type: 'seek', t: 0 }, { type: 'play' }] };
      return { state: { ...state, playing: true, t: at }, commands: [{ type: 'play' }] };
    }

    case 'pause': {
      if (!state.playing) return same(state);
      return { state: { ...state, playing: false, t: event.at === undefined ? state.t : clamp01(event.at) }, commands: [{ type: 'pause' }, { type: 'say', text: pausedSentence(state.showing) }] };
    }

    case 'seek': {
      if (state.held || !movesAt(plan, state.showing)) return same(state);
      const t = clamp01(event.t);
      return { state: { ...state, playing: false, t }, commands: [{ type: 'seek', t }] };
    }

    case 'ended': {
      if (!state.playing) return same(state);
      return { state: { ...state, playing: false, t: 1 }, commands: [{ type: 'say', text: inPlaceSentence(state.showing) }] };
    }

    case 'return': {
      if (state.place === null) return reduce(state, { type: 'leave' }, plan);
      return arrive(state, state.place, plan, { peek: false, place: state.place, focusTitle: true });
    }

    case 'adopt': {
      if (!state.peek && state.place === state.showing) return same(state);
      return {
        state: { ...state, place: state.showing, peek: false },
        commands: [{ type: 'save' }, { type: 'say', text: state.showing >= count ? `Your place is now the end of the guide.` : `Your place is now step ${state.showing + 1}.` }, { type: 'focus', target: 'title' }],
      };
    }

    case 'leave': {
      return {
        state: { ...state, mode: 'look', peek: false, playing: false, held: false, nudged: false, notice: null },
        commands: [{ type: 'leave' }, { type: 'address', n: null, push: false }, { type: 'say', text: 'You have left the steps. This is Look around.' }],
      };
    }
  }
}
