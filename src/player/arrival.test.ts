// What the page says on arriving at a step, whole. A step with numbers on its picture ends its
// sentence with the card's line "In the picture" (which numbers stay behind a part): the player
// holds that sentence back until the picture has its place, a few drawn frames, and never says
// anything out of order or leaves the sentence unsaid.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { compileGuide } from '../guide/compile';
import { standin } from '../guide/testfiles';
import { arrivalWords, hasNumbers, SEEN_FROM_REAR_SENTENCE, stepSentence } from './announce';
import type { KeyValue } from './stores';

const files = standin();
const plan = compileGuide(files.guide, files.parts);
const REAR = SEEN_FROM_REAR_SENTENCE;
const LINE_7 = 'In the picture: Number 7 is behind another part. Its mark is fainter, with a dashed edge.';

describe('arrivalWords', () => {
  it('is the step sentence alone for a step seen from the front with every number in plain sight', () => {
    expect(arrivalWords('Step 2 of 14. Seat both processors.', false, [])).toBe('Step 2 of 14. Seat both processors.');
  });

  it('adds that the picture is seen from the rear, then the line of the card about numbers behind a part, led by its name on the card', () => {
    expect(arrivalWords('Step 1 of 14.', true, [])).toBe(`Step 1 of 14. ${REAR}`);
    expect(arrivalWords('Step 1 of 14.', true, [7])).toBe(`Step 1 of 14. ${REAR} ${LINE_7}`);
    expect(arrivalWords('Step 1 of 14.', false, [9, 3, 7])).toBe('Step 1 of 14. In the picture: Numbers 3, 7 and 9 are behind other parts. Their marks are fainter, with a dashed edge.');
  });
});

describe('hasNumbers', () => {
  it('is true only for a step with numbered pieces (the first step of the stand-in, and no step past the end)', () => {
    expect(plan.steps.map((_, n) => hasNumbers(plan, n))).toEqual(plan.steps.map((step) => step.movers.some((mover) => mover.number > 0)));
    expect(hasNumbers(plan, 0)).toBe(true);
    expect(hasNumbers(plan, 1)).toBe(false);
    expect(hasNumbers(plan, plan.steps.length)).toBe(false);
  });
});

function memory(): KeyValue {
  const held = new Map<string, string>();
  return { getItem: (key) => held.get(key) ?? null, setItem: (key, value) => void held.set(key, value), removeItem: (key) => void held.delete(key) };
}

/** A page whose frames and timers run only when the test says so. */
function page() {
  let frames: (() => void)[] = [];
  let timers: { id: number; run: () => void }[] = [];
  let ids = 0;
  return {
    window: {
      setTimeout: (run: () => void) => {
        ids += 1;
        timers.push({ id: ids, run });
        return ids;
      },
      clearTimeout: (id: number) => void (timers = timers.filter((timer) => timer.id !== id)),
      location: { href: 'http://localhost/#/g/standin-4u' },
      history: { state: null, pushState: () => undefined, replaceState: () => undefined },
      innerWidth: 960,
      innerHeight: 540,
    },
    requestAnimationFrame: (run: () => void) => {
      frames.push(run);
      return frames.length;
    },
    /** One drawn frame, then whatever follows from it. */
    async frame() {
      const due = frames;
      frames = [];
      for (const run of due) run();
      for (let i = 0; i < 6; i++) await Promise.resolve();
    },
    /** Every timer that is waiting goes off (the page gave up waiting for the card or for frames). */
    async timeout() {
      const due = timers;
      timers = [];
      for (const timer of due) timer.run();
      for (let i = 0; i < 6; i++) await Promise.resolve();
    },
  };
}

/** The little of the engine the player uses; `behind` is what the picture says right now, `tell` says that it changed. */
function fakeEngine() {
  const listeners: Record<string, ((value: unknown) => void)[]> = {};
  const engine = {
    behind: [] as number[],
    rear: true,
    tell(numbers: number[]) {
      engine.behind = numbers;
      for (const each of listeners.behind ?? []) each(numbers);
    },
    on: (name: string, listener: (value: unknown) => void) => {
      (listeners[name] ??= []).push(listener);
      return () => undefined;
    },
    selected: () => null,
    selectPart: () => undefined,
    frameAll: () => undefined,
    stepSeenFrom: () => (engine.rear ? 'rear' : 'front'),
    stepBehind: () => [...engine.behind],
    steps: { play: () => undefined, pause: () => undefined, seek: () => undefined, show: () => undefined, leave: () => undefined, setHeld: () => undefined, state: () => ({ t: 0, playing: false, active: true, step: 0 }), settled: () => Promise.resolve() },
  };
  return engine;
}

describe('the sentence said on arriving at a step', () => {
  let host = page();
  beforeEach(() => {
    host = page();
    vi.stubGlobal('window', host.window);
    vi.stubGlobal('requestAnimationFrame', host.requestAnimationFrame);
    vi.stubGlobal('document', { addEventListener: () => undefined, querySelector: () => null, getElementById: () => null, activeElement: null, body: null, documentElement: null, hasFocus: () => true });
  });
  afterEach(() => vi.unstubAllGlobals());

  async function start() {
    const { createPlayer } = await import('./controller');
    const engine = fakeEngine();
    const player = createPlayer({ engine: engine as never, local: memory(), session: memory() });
    player.setGuide('standin-4u', files.parts, plan);
    return { engine, player };
  }
  const held = `${stepSentence(plan, 0, true)} ${REAR}`;

  it('a step with numbers waits for the picture: nothing is said until the card is drawn and three frames have passed, then one sentence that ends with the line of the card', async () => {
    const { engine, player } = await start();
    player.start(0);
    expect(player.said()).toEqual([]);
    // The picture takes its place while the page settles: the list is known a frame or two after the step came on.
    engine.tell([3, 7, 9]);
    player.rendered();
    await host.frame();
    await host.frame();
    expect(player.said()).toEqual([]);
    await host.frame();
    // The list changed while the sentence waited: one more round of frames.
    expect(player.said()).toEqual([]);
    engine.tell([7]);
    await host.frame();
    await host.frame();
    await host.frame();
    expect(player.said()).toEqual([]);
    for (let i = 0; i < 3; i++) await host.frame();
    expect(player.said()).toEqual([`${held} ${LINE_7}`]);
    expect(player.spoken.peek()).toBe(`${held} ${LINE_7}`);
    // Said once: more frames, and a later change of the list, say nothing more.
    engine.tell([3, 7]);
    for (let i = 0; i < 8; i++) await host.frame();
    await host.timeout();
    expect(player.said()).toHaveLength(1);
  });

  it('with every number in plain sight the sentence has no such line', async () => {
    const { player } = await start();
    player.start(0);
    player.rendered();
    for (let i = 0; i < 3; i++) await host.frame();
    expect(player.said()).toEqual([held]);
  });

  it('whatever is said next comes after it: the sentence is said at once when something else is about to be said', async () => {
    const { engine, player } = await start();
    engine.behind = [7];
    player.start(0);
    expect(player.said()).toEqual([]);
    // Next before the warning is confirmed: "Read the warning first."
    player.next();
    expect(player.said()).toEqual([`${held} ${LINE_7}`, 'Read the warning first.']);
    for (let i = 0; i < 8; i++) await host.frame();
    await host.timeout();
    expect(player.said()).toHaveLength(2);
  });

  it('a step left before its sentence was said still has it said, without numbers that belong to another picture', async () => {
    const { engine, player } = await start();
    engine.behind = [7];
    player.start(0);
    player.goTo(1, 'list');
    const said = player.said();
    expect(said).toHaveLength(2);
    expect(said[0]).toBe(held);
    expect(said[1]).toContain('Step 2 of 14.');
    expect(said.join(' ')).not.toContain('In the picture');
    for (let i = 0; i < 8; i++) await host.frame();
    expect(player.said()).toHaveLength(2);
  });

  it('where no frames are drawn (a hidden tab) the wait ends by itself', async () => {
    const { engine, player } = await start();
    engine.behind = [7];
    player.start(0);
    await host.timeout();
    await host.timeout();
    expect(player.said()).toEqual([`${held} ${LINE_7}`]);
  });

  it('settled() does not return before the sentence is said', async () => {
    const { engine, player } = await start();
    engine.behind = [7];
    player.start(0);
    player.rendered();
    const done = player.settled();
    for (let i = 0; i < 12; i++) await host.frame();
    await done;
    expect(player.said()).toEqual([`${held} ${LINE_7}`]);
  });

  it('a step without numbers is said at once, as before', async () => {
    const { engine, player } = await start();
    engine.rear = false;
    engine.behind = [7];
    player.start(1);
    expect(player.said()).toEqual([stepSentence(plan, 1, true)]);
  });
});
