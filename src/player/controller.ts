/**
 * Runs the step-by-step player: takes what a person does (Next, Back, the play button, a link),
 * asks the state machine (reduce.ts) what follows, and carries out its commands on the engine,
 * the address bar, storage, the live region and the keyboard focus. The page reads `state` and the
 * other signals and calls the methods; nothing else decides which step is on screen.
 *
 * The order "warning first, then motion" is built in, not timed: a command to play (or to move the
 * keyboard) is held back until the step card has been drawn with the new step, which the card
 * reports by calling `rendered()`.
 */
import { signal, type ReadonlySignal } from '@preact/signals';
import type { Engine } from '../engine/engine';
import { onMotionChange, reducedMotion, setPageReducedMotion } from '../engine/motion';
import type { GuidePlan } from '../guide/compile';
import { parseRoute, routeHash, type StepRef } from '../route';
import type { PartsFile } from '../schema/parts';
import { arrivalWords, hasNumbers } from './announce';
import { CARD_ID, focusStep, keyboardLost, keyboardPlaced, watchKeyboard } from './keyboard';
import { initialState, reduce, resolveStepRef, type Command, type PlayerEvent, type PlayerState } from './reduce';
import { stepLink } from './shareLink';
import { createCueFollower, SILENT, type SoundMoment, type SoundOutput } from './sound';
import { browserLocal, browserSession, createAckStore, createPageSettings, createProgressStore, type KeyValue, type ResumePoint } from './stores';

/** The places the keyboard is sent to (see StepCard.tsx and keyboard.ts). */
export { CARD_ID, TITLE_ID } from './keyboard';
export const WARNING_HEADING_CLASS = 'callout-heading';

/** How long settled() gives the page to draw its panels and tell the camera, when the browser is not drawing frames (a hidden tab). */
const PAGE_DRAWN_LIMIT_MS = 250;
/** How many times a step's sentence waits for the page to be drawn again while the numbers behind a part are still changing. */
const ARRIVAL_ROUNDS = 4;
/** Settles once the page has been drawn: its panels are measured, and the camera has been told where they are. */
const pageDrawn = (): Promise<void> =>
  new Promise((done) => {
    let frames = 3;
    const limit = window.setTimeout(done, PAGE_DRAWN_LIMIT_MS);
    // (Where nothing draws frames at all, the limit alone ends the wait.)
    if (typeof requestAnimationFrame !== 'function') return;
    const next = () => {
      frames -= 1;
      if (frames > 0) {
        requestAnimationFrame(next);
        return;
      }
      window.clearTimeout(limit);
      done();
    };
    requestAnimationFrame(next);
  });

export interface LiveMoment {
  /** The moment inside the step right now, as the engine has it: it changes on every frame of a play. */
  t: number;
  playing: boolean;
}

export interface Player {
  readonly state: ReadonlySignal<PlayerState>;
  /** The compiled guide of the open model, or null when it has none that can be used. */
  readonly plan: ReadonlySignal<GuidePlan | null>;
  /** Rises every time a step is put on screen, the same step again included: the card goes back to its top. */
  readonly arrivals: ReadonlySignal<number>;
  /** Only the slider reads this: it is the one thing in the page that follows a play frame by frame. */
  readonly live: ReadonlySignal<LiveMoment>;
  /** The text of the live region: the last thing said. */
  readonly spoken: ReadonlySignal<string>;
  /** Where "Continue" would go, or null when nothing was saved. */
  readonly resume: ReadonlySignal<ResumePoint | null>;
  /** Rises whenever a tick box was ticked or cleared. */
  readonly ticks: ReadonlySignal<number>;
  readonly settings: ReadonlySignal<{ reduceMotion: boolean; sounds: boolean; singleKeys: boolean }>;
  /** The id of the draft being previewed, or null for a published guide. */
  readonly draft: ReadonlySignal<string | null>;

  /**
   * A model was opened (or closed, or its instructions arrived): the player starts afresh for it, in "Look around".
   * `options.draft`: the plan is a preview of that draft. The address is then never written, and the
   * place, the tick boxes and the confirmed warnings are kept under "draft:<id>", never under the
   * guide's own name: a preview does not touch a reader's place in the published guide.
   */
  setGuide(guideId: string, parts: PartsFile | null, plan: GuidePlan | null, options?: { draft?: string }): void;
  /** The address names this step (a cold link, or the address was changed by hand or by the browser's Back button). */
  onRoute(step: StepRef | null): void;

  start(at?: number): void;
  next(): void;
  back(): void;
  /** `n` counts from 0; the number of steps is the finished card. */
  goTo(n: number, via: 'list' | 'link' | 'where'): void;
  ack(key?: string): void;
  skip(): void;
  /** The play button. */
  toggle(): void;
  pause(): void;
  seek(t: number): void;
  returnToPlace(): void;
  adopt(): void;
  leave(): void;
  /** "Show where it goes": looks at the step that fits the part, with the part selected. A part that arrives fitted is framed where it sits. */
  where(partId: string): void;
  /** The same for a row of the kit list (a name of the guide). */
  whereBinding(key: string): void;
  /** "Frame this step": brings what is built and the piece in hand back into view. */
  frame(): void;
  /** The step card has been drawn with the state as it is now: anything held back for that (playing, moving the keyboard) goes ahead. */
  rendered(): void;

  /** The tick boxes of step `n` (counted from 0). */
  checks(n: number): boolean[];
  setCheck(n: number, index: number, value: boolean): void;
  setReduceMotion(on: boolean): void;
  /** "Sounds": switched by a person (a press), so on it plays the click once (see sound.ts). */
  setSounds(on: boolean): void;
  setSingleKeys(on: boolean): void;

  /** The address of step `n` (counted from 1), as "Share this step" shows it. */
  link(n: number | 'done'): string;
  /** Everything the live region has said since the page opened. */
  said(): string[];
  clearResume(): void;
  /** Settles when nothing is waiting to be drawn, playing, flying or fading. */
  settled(): Promise<void>;
  dispose(): void;
}

export interface PlayerOptions {
  engine: Engine;
  /** Storage that lasts (the place, the settings) and storage for this tab only (warnings read). Left out: the browser's own. */
  local?: KeyValue;
  session?: KeyValue;
  /** What plays the cues of sound.ts while "Sounds" is on. Left out: no sound at all. */
  sound?: SoundOutput;
}

export function createPlayer({ engine, local = browserLocal(), session = browserSession(), sound = SILENT }: PlayerOptions): Player {
  const progress = createProgressStore(local);
  const acks = createAckStore(session);
  const pageSettings = createPageSettings(local);

  const state = signal<PlayerState>(initialState(0));
  const plan = signal<GuidePlan | null>(null);
  const live = signal<LiveMoment>({ t: 0, playing: false });
  const arrivals = signal(0);
  const spoken = signal('');
  const resume = signal<ResumePoint | null>(null);
  const ticks = signal(0);
  const settings = signal({ reduceMotion: pageSettings.reduceMotion(), sounds: pageSettings.sounds(), singleKeys: pageSettings.singleKeys() });
  const draft = signal<string | null>(null);

  // The setting as it was saved: nothing is made yet (see sound.ts), only after a key or press.
  sound.setOn(settings.peek().sounds, false);
  const cues = createCueFollower(sound, () => settings.peek().sounds);
  /**
   * The player's moment for the cues: its own state, with the engine's `t` while the engine shows
   * that same step (during a play `t` changes on every frame; the player's state does not).
   */
  const feedCues = () => {
    const current = state.peek();
    const now = engine.steps.state();
    const same = now.active && now.step === current.showing;
    const moment: SoundMoment = { mode: current.mode, showing: current.showing, held: current.held, t: same ? now.t : current.t, playing: same ? now.playing : false };
    cues.feed(moment, plan.peek());
  };

  let guideId = '';
  /** The name the place, the tick boxes and the confirmed warnings are kept under: the guide's, or "draft:<id>" for a preview. */
  let storeKey = '';
  let parts: PartsFile | null = null;
  let model = '';
  /** A step named by the address before the instructions had arrived. */
  let wanted: StepRef | null = null;
  const log: string[] = [];

  /** Held back until the step card has been drawn. */
  let pendingPlay = false;
  let pendingFocus: 'warning' | 'title' | 'keep' | null = null;
  /** How many times the keyboard is about to be placed (see flush). */
  let placing = 0;
  let pendingTimer = 0;
  const waiting = new Set<() => void>();
  /** "Show where it goes" keeps the part it is about selected through the change of step. */
  let keepSelection = false;

  // The page's own "Reduce motion" adds to the system setting, from the first frame.
  setPageReducedMotion(settings.peek().reduceMotion);

  const sayNow = (text: string) => {
    log.push(text);
    // The same sentence twice in a row is still read twice: the second differs by a space that is not shown.
    spoken.value = spoken.peek() === text ? `${text} ` : text;
  };

  /**
   * The sentence of a step with numbered pieces that has just come on screen, held back until the
   * picture has its place: which numbers stay behind a part (the card's line "In the picture") is
   * known only once the card is drawn, the panels are measured and the camera is told where they
   * are, and the sentence ends with that line. A few frames, never a fixed time; it is said at once
   * when anything else is about to be said, so nothing is ever said out of order or left unsaid.
   */
  let arriving: { words: string; n: number; rear: boolean; changed: boolean } | null = null;
  /** Rises with every arrival that is held back: a wait that belongs to an earlier one gives up. */
  let arrivingRound = 0;
  const sayArrival = () => {
    const held = arriving;
    if (!held) return;
    arriving = null;
    const current = state.peek();
    // Only numbers of the step that is still on show: the engine's list is for that step.
    const behind = current.mode === 'build' && current.showing === held.n ? engine.stepBehind() : [];
    sayNow(arrivalWords(held.words, held.rear, behind));
  };
  const holdArrival = (words: string, n: number, rear: boolean) => {
    sayArrival();
    arriving = { words, n, rear, changed: false };
    const round = (arrivingRound += 1);
    void (async () => {
      // The card first (it reports by rendered(), or the wait in holdBack gives up), then the page around it;
      // once more for as long as the list of numbers was still changing (a phone, where the card settles its height).
      for (let turn = 0; turn < ARRIVAL_ROUNDS; turn++) {
        if (pendingPlay || pendingFocus || placing > 0) await new Promise<void>((done) => waiting.add(done));
        await pageDrawn();
        if (round !== arrivingRound || !arriving) return;
        if (!arriving.changed) break;
        arriving.changed = false;
      }
      if (round === arrivingRound) sayArrival();
    })();
  };
  const say = (text: string) => {
    sayArrival();
    sayNow(text);
  };

  watchKeyboard();
  const focusNow = (target: 'warning' | 'title' | 'keep') => {
    if (target === 'warning') {
      const heading = document.querySelector<HTMLElement>(`.callout[data-unread='true'] .${WARNING_HEADING_CLASS}`);
      if (heading && heading.getClientRects().length > 0) {
        // The warnings come straight under the title: the card goes back to where it starts (its
        // top, or its first warning on a card too short for the title as well: see StepCard.tsx),
        // so the whole warning shows, not only its heading. The heading is then brought into view
        // only if it still is not: a very short window where the page itself scrolls. (Asked for by
        // itself, because a heading that already has the keyboard would not be scrolled to by focus().)
        const card = document.getElementById(CARD_ID);
        card?.scrollTo(0, Number(card.dataset.lead) || 0);
        heading.focus({ preventScroll: true });
        heading.scrollIntoView({ block: 'nearest' });
        if (document.activeElement === heading) {
          keyboardPlaced();
          return;
        }
      }
      // No warning to point at after all: the keyboard is still not left on nothing.
      target = 'keep';
    }
    // 'keep': the keyboard stays where it is, as long as that is still in the page and can be seen
    // (Next that was pressed, a warning's button that is still there). An open dialog has it to itself.
    if (target === 'keep' && (!keyboardLost() || document.querySelector('dialog[open]'))) return;
    // The step gets the keyboard without the card scrolling: the card stays at its top, where the
    // warning is. The title when it can be seen, else the card (see keyboard.ts).
    if (focusStep()) keyboardPlaced();
  };

  const flush = () => {
    window.clearTimeout(pendingTimer);
    pendingTimer = 0;
    const focus = pendingFocus;
    const play = pendingPlay;
    pendingFocus = null;
    pendingPlay = false;
    if (play) engine.steps.play();
    const done = () => {
      for (const each of [...waiting]) each();
      waiting.clear();
    };
    if (!focus) {
      done();
      return;
    }
    // The keyboard is placed once the whole page has been drawn, not only the card: whether the
    // step's title can be seen depends on the layout the page settles into (which the page sets
    // after its panels are drawn) and on whether the band with the tool and the torque rests over
    // it. This runs after everything that is being drawn right now, and before anything else happens.
    placing += 1;
    queueMicrotask(() => {
      placing -= 1;
      focusNow(focus);
      if (placing === 0 && !pendingPlay && !pendingFocus) done();
    });
  };
  const holdBack = () => {
    if (pendingTimer) return;
    // The card reports as soon as it has drawn. Should it not be on the page at all, nothing waits for ever.
    pendingTimer = window.setTimeout(flush, 400);
  };

  const writeAddress = (n: number | 'done' | null, push: boolean) => {
    // A preview of a draft has no address: the address bar and the browser's history are left alone.
    if (draft.peek() !== null) return;
    try {
      const address = new URL(window.location.href);
      // "Write the steps" has the address to itself. It is entered from More while a step is on, and the
      // steps are left for it: the address that was just set to it must not be written back to the guide's own.
      if (parseRoute(address.hash).write === true) return;
      const hash = routeHash(guideId, n === null || n === 'done' ? n : n + 1);
      if (address.hash === hash) return;
      address.hash = hash;
      if (push) window.history.pushState(window.history.state, '', address);
      else window.history.replaceState(window.history.state, '', address);
    } catch {
      // An address that cannot be rewritten is left alone.
    }
  };

  const run = (commands: readonly Command[]) => {
    const now = plan.peek();
    /** The step these commands put on screen, when they do. */
    let arrivedAt: number | null = null;
    for (const command of commands) {
      switch (command.type) {
        case 'enter':
          break; // the engine enters build mode with the first step it is asked to show
        case 'leave':
          pendingPlay = false;
          engine.steps.setHeld(false);
          engine.steps.leave();
          break;
        case 'held':
          pendingPlay = false;
          engine.steps.setHeld(command.value);
          break;
        case 'show':
          pendingPlay = false;
          // A change of step starts with nothing selected, unless it is "Show where it goes".
          if (!keepSelection && engine.selected() !== null) engine.selectPart(null);
          engine.steps.show(command.n, command.t);
          arrivals.value = arrivals.peek() + 1;
          arrivedAt = command.n;
          break;
        case 'play':
          pendingPlay = true;
          holdBack();
          break;
        case 'pause':
          pendingPlay = false;
          engine.steps.pause();
          break;
        case 'seek':
          pendingPlay = false;
          engine.steps.seek(command.t);
          break;
        case 'save': {
          const place = state.peek().place;
          if (now && place !== null) {
            progress.savePlace(storeKey, now, model, place);
            resume.value = progress.resume(storeKey, now, model);
          }
          break;
        }
        case 'address':
          writeAddress(command.n, command.push);
          break;
        case 'say': {
          if (arrivedAt === null) {
            say(command.text);
            break;
          }
          // On arriving at a step that is shown from the rear, that is said too: the card's left and right are the other way round in the picture.
          const rear = engine.stepSeenFrom(arrivedAt) === 'rear';
          // A step with numbers on its picture says which of them stay behind a part as well, once that is known (see holdArrival).
          if (now && hasNumbers(now, arrivedAt)) holdArrival(command.text, arrivedAt, rear);
          else say(arrivalWords(command.text, rear, []));
          break;
        }
        case 'focus':
          pendingFocus = command.target;
          holdBack();
          break;
      }
    }
  };

  const dispatch = (event: PlayerEvent) => {
    const now = plan.peek();
    if (!now) return;
    const before = state.peek();
    const { state: next, commands } = reduce(before, event, now);
    if (next === before && commands.length === 0) return;
    state.value = next;
    if (next.acks !== before.acks) acks.write(storeKey, next.acks);
    run(commands);
    feedCues();
  };

  const stopStep = engine.on('step', (now) => {
    const was = live.peek();
    if (was.t !== now.t || was.playing !== now.playing) live.value = { t: now.t, playing: now.playing };
    feedCues();
    const current = state.peek();
    if (!current.playing || now.playing || pendingPlay || !now.active) return;
    // The engine has stopped: at the end of the move, or part of the way (something else stopped it).
    if (now.t >= 1) dispatch({ type: 'ended' });
    else if (was.playing) dispatch({ type: 'pause', at: now.t });
  });

  // The list of numbers behind a part changed while a step's sentence waits for it: the wait goes one more round.
  const stopBehind = engine.on('behind', () => {
    if (arriving) arriving.changed = true;
  });

  const stopMotion = onMotionChange(() => dispatch({ type: 'motion', reduced: reducedMotion() }));

  const partIndex = (partId: string): number => parts?.parts.findIndex((part) => part.id === partId) ?? -1;

  const whereIndex = (index: number, partId: string | null) => {
    const now = plan.peek();
    if (!now) return;
    const fit = index >= 0 ? (now.fitAt[index] ?? -1) : -1;
    if (fit < 0) {
      // Already there when the kit arrives: it is framed where it sits.
      if (partId !== null) engine.selectPart(partId);
      const name = now.bindings[now.bindingOf[index] ?? -1]?.name;
      say(`${name ?? 'This part'} is already fitted when the kit arrives.`);
      return;
    }
    keepSelection = true;
    try {
      dispatch({ type: 'goto', n: fit, via: 'where' });
    } finally {
      keepSelection = false;
    }
    if (partId === null) return;
    // The piece is selected (ringed and named), and the view is the whole step, not a close-up of the
    // piece where it waits: "where it goes" is its seat, and the piece is about to travel there.
    engine.selectPart(partId);
    engine.frameAll();
  };

  const onRoute = (step: StepRef | null) => {
    const now = plan.peek();
    if (!now) {
      wanted = step;
      return;
    }
    const current = state.peek();
    if (step === null) {
      if (current.mode === 'build') dispatch({ type: 'leave' });
      return;
    }
    const { n, notice } = resolveStepRef(step, now);
    if (current.mode === 'build' && current.showing === n && !notice) return;
    dispatch({ type: 'goto', n, via: 'link', notice });
  };

  return {
    state,
    plan,
    arrivals,
    live,
    spoken,
    resume,
    ticks,
    settings,
    draft,

    setGuide(id, file, next, options = {}) {
      window.clearTimeout(pendingTimer);
      pendingTimer = 0;
      pendingPlay = false;
      pendingFocus = null;
      // A sentence still waiting belongs to the guide that is being left: it is not said into the next one.
      arriving = null;
      arrivingRound += 1;
      guideId = id;
      storeKey = options.draft !== undefined ? `draft:${options.draft}` : id;
      draft.value = options.draft ?? null;
      parts = file;
      model = file?.source.sha256 ?? '';
      plan.value = next;
      const saved = next ? progress.resume(storeKey, next, model) : null;
      resume.value = saved;
      state.value = initialState(next?.steps.length ?? 0, { place: saved?.state === 'found' ? saved.n : null, reduced: reducedMotion(), acks: acks.read(storeKey) });
      live.value = { t: 0, playing: false };
      // Another guide, in "Look around": the cues start again from here (nothing is heard for this).
      feedCues();
      if (next && wanted) {
        const step = wanted;
        wanted = null;
        onRoute(step);
      }
    },

    onRoute,

    start: (at = 0) => dispatch({ type: 'start', at }),
    next: () => dispatch({ type: 'next' }),
    back: () => dispatch({ type: 'back' }),
    goTo: (n, via) => dispatch({ type: 'goto', n, via }),
    ack: (key) => dispatch(key === undefined ? { type: 'ack' } : { type: 'ack', key }),
    skip: () => dispatch({ type: 'skip' }),
    toggle: () => dispatch({ type: 'toggle', at: engine.steps.state().t }),
    pause: () => dispatch({ type: 'pause', at: engine.steps.state().t }),
    seek: (t) => dispatch({ type: 'seek', t }),
    returnToPlace: () => dispatch({ type: 'return' }),
    adopt: () => dispatch({ type: 'adopt' }),
    leave: () => dispatch({ type: 'leave' }),

    where(partId) {
      whereIndex(partIndex(partId), partId);
    },

    whereBinding(key) {
      const now = plan.peek();
      const binding = now?.bindings.find((each) => each.key === key);
      if (!now || !binding) return;
      const first = binding.pieces[0]?.[0];
      if (first !== undefined) {
        whereIndex(first, parts?.parts[first]?.id ?? null);
        return;
      }
      // Something with no shape (thermal paste): the first step that uses it.
      const step = binding.usedBy[0];
      if (step !== undefined) dispatch({ type: 'goto', n: step, via: 'where' });
    },

    frame() {
      if (state.peek().mode === 'build') engine.frameAll();
    },

    rendered() {
      if (pendingPlay || pendingFocus) flush();
    },

    checks(n) {
      const now = plan.peek();
      const step = now?.guide.steps[n];
      return step ? progress.checks(storeKey, step.id, step.checks?.length ?? 0) : [];
    },

    setCheck(n, index, value) {
      const step = plan.peek()?.guide.steps[n];
      if (!step) return;
      progress.setCheck(storeKey, model, step.id, index, value);
      ticks.value = ticks.peek() + 1;
    },

    setReduceMotion(on) {
      pageSettings.setReduceMotion(on);
      settings.value = { ...settings.peek(), reduceMotion: on };
      setPageReducedMotion(on); // tells the state machine through onMotionChange when the answer changed
    },

    setSounds(on) {
      pageSettings.setSounds(on);
      settings.value = { ...settings.peek(), sounds: on };
      sound.setOn(on, true);
    },

    setSingleKeys(on) {
      pageSettings.setSingleKeys(on);
      settings.value = { ...settings.peek(), singleKeys: on };
    },

    link: (n) => stepLink(window.location.href, guideId, n),

    said: () => [...log],

    clearResume() {
      progress.clear(storeKey);
      resume.value = null;
      const current = state.peek();
      if (current.mode === 'look') state.value = { ...current, place: null };
    },

    async settled() {
      // Until nothing is waiting: the card drawn (and with it the keyboard placed and the play begun),
      // the panels measured and the camera told, then the picture itself at rest.
      for (let round = 0; round < 4; round++) {
        if (pendingPlay || pendingFocus || placing > 0) await new Promise<void>((done) => waiting.add(done));
        await pageDrawn();
        await engine.steps.settled();
        if (!pendingPlay && !pendingFocus) break;
      }
      // The picture is at rest: a step's sentence that was waiting for it is said now at the latest.
      sayArrival();
    },

    dispose() {
      window.clearTimeout(pendingTimer);
      arriving = null;
      arrivingRound += 1;
      stopStep();
      stopBehind();
      stopMotion();
      sound.setOn(false, false);
    },
  };
}
