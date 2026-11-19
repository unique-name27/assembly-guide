// Checks the cues of sound.ts over a walk through the stand-in's 14-step guide (one click per piece
// fitted, one tone per step that moves, the low sound only where a warning is not confirmed yet,
// nothing with the setting off), and that the page's own output makes no audio object until a
// person switches sounds on.
import { afterEach, describe, expect, it } from 'vitest';
import { compileGuide } from '../guide/compile';
import { standin } from '../guide/testfiles';
import { initialState, reduce, type PlayerEvent, type PlayerState } from './reduce';
import { createCueFollower, createWebSound, cuesFor, type Cue, type SoundMoment, type SoundOutput } from './sound';

const files = standin();
const plan = compileGuide(files.guide, files.parts);
const COUNT = plan.steps.length;

/** Collects what it is asked to play. */
function fakeOutput(): SoundOutput & { heard: Cue[] } {
  const heard: Cue[] = [];
  return { heard, play: (cue) => void heard.push(cue), setOn() {} };
}

/**
 * Walks the whole guide as a person does: Start, then for each step "I have read this" where a
 * warning holds it, the move played to its end (frames of the engine, 60 to a step), then Next.
 * Feeds every moment to the follower, as the player does. Gives the cues heard on each step.
 */
function walk(on: boolean, reduced = false): { heard: Cue[]; byStep: Cue[][]; held: number[] } {
  const held: number[] = [];
  const output = fakeOutput();
  const follower = createCueFollower(output, () => on);
  const byStep: Cue[][] = Array.from({ length: COUNT + 1 }, () => []);
  let state: PlayerState = initialState(COUNT, { reduced });
  const feed = (moment: SoundMoment) => {
    const cues = follower.feed(moment, plan);
    byStep[moment.showing]?.push(...cues);
  };
  const atRest = (now: PlayerState): SoundMoment => ({ ...now, playing: false });
  /** The engine playing the step from where it is to its end. */
  const play = () => {
    const from = state.t;
    for (let frame = 1; frame <= 60; frame++) {
      const t = from + ((1 - from) * frame) / 60;
      feed({ mode: state.mode, showing: state.showing, held: state.held, t, playing: frame < 60 });
    }
    state = reduce(state, { type: 'ended' }, plan).state;
    feed(atRest(state));
  };
  const act = (event: PlayerEvent) => {
    const before = state;
    state = reduce(state, event, plan).state;
    if (state.held && (state.showing !== before.showing || before.mode !== 'build')) held.push(state.showing);
    feed(atRest(state));
    if (state.playing) play();
  };
  feed(atRest(state));
  act({ type: 'start', at: 0 });
  for (let n = 0; n < COUNT; n++) {
    if (state.held) act({ type: 'ack' });
    act({ type: 'next' });
  }
  return { heard: output.heard, byStep, held };
}

const count = (cues: readonly Cue[], cue: Cue): number => cues.filter((each) => each === cue).length;

describe('the cues over a walk through the stand-in', () => {
  const { heard, byStep, held } = walk(true);

  it('click once for every piece fitted, and on each step once for each of its pieces', () => {
    const pieces = plan.steps.reduce((sum, step) => sum + step.movers.length, 0);
    expect(pieces).toBeGreaterThan(20);
    expect(count(heard, 'seat')).toBe(pieces);
    plan.steps.forEach((step, n) => expect(count(byStep[n] ?? [], 'seat')).toBe(step.movers.length));
  });

  it('give one tone at rest for each step that moves, and none for a step that moves nothing or for the finished card', () => {
    const moving = plan.steps.filter((step) => step.durationMs > 0).length;
    expect(count(heard, 'settled')).toBe(moving);
    plan.steps.forEach((step, n) => expect(count(byStep[n] ?? [], 'settled')).toBe(step.durationMs > 0 ? 1 : 0));
    expect(byStep[COUNT]).toEqual([]);
  });

  it('give the low sound only on the steps held by a warning not confirmed yet, once each, before anything else of the step', () => {
    // A warning confirmed on an earlier step does not hold a later step that carries it again.
    expect(held.length).toBeGreaterThan(0);
    expect(held.length).toBeLessThanOrEqual(plan.steps.filter((step) => step.gates.length > 0).length);
    plan.steps.forEach((step, n) => {
      const cues = byStep[n] ?? [];
      const holds = held.includes(n);
      if (holds) expect(step.gates.length).toBeGreaterThan(0);
      expect(count(cues, 'warning')).toBe(holds ? 1 : 0);
      if (holds) expect(cues[0]).toBe('warning');
    });
  });

  it('play nothing at all with the setting off', () => {
    const off = walk(false);
    expect(off.heard).toEqual([]);
    expect(off.byStep.flat()).toEqual([]);
  });

  it('under reduced motion: no clicks and no tones (nothing plays), the warnings still sound', () => {
    const still = walk(true, true);
    expect(count(still.heard, 'seat')).toBe(0);
    expect(count(still.heard, 'settled')).toBe(0);
    expect(count(still.heard, 'warning')).toBe(still.held.length);
    expect(still.held).toEqual(held);
  });
});

describe('cuesFor', () => {
  const moving = plan.steps.findIndex((step) => step.durationMs > 0 && step.gates.length === 0 && step.movers.length > 1);
  const at = (t: number, playing: boolean, extra: Partial<SoundMoment> = {}): SoundMoment => ({ mode: 'build', showing: moving, held: false, t, playing, ...extra });

  it('a frame that covers many arrivals clicks for each of them', () => {
    expect(count(cuesFor(at(0, true), at(1, false), plan), 'seat')).toBe(plan.steps[moving]?.movers.length);
  });

  it('a step put in place by the slider clicks for none, and is heard at rest once', () => {
    expect(cuesFor(at(0, false), at(1, false), plan)).toEqual(['settled']);
    expect(cuesFor(at(1, false), at(1, false), plan)).toEqual([]);
  });

  it('going back (a replay starts again from 0) is silent', () => {
    expect(cuesFor(at(1, false), at(0, false), plan)).toEqual([]);
  });

  it('nothing in "Look around", and the same step again is not a new arrival', () => {
    expect(cuesFor(at(0, true), at(1, false, { mode: 'look' }), plan)).toEqual([]);
    const held = plan.steps.findIndex((step) => step.gates.length > 0);
    expect(cuesFor({ mode: 'look', showing: 0, held: false, t: 0, playing: false }, { mode: 'build', showing: held, held: true, t: 0, playing: false }, plan)).toEqual(['warning']);
    expect(cuesFor({ mode: 'build', showing: held, held: true, t: 0, playing: false }, { mode: 'build', showing: held, held: true, t: 0, playing: false }, plan)).toEqual([]);
    // Confirmed already: no sound on arriving.
    expect(cuesFor({ mode: 'look', showing: 0, held: false, t: 0, playing: false }, { mode: 'build', showing: held, held: false, t: 0, playing: false }, plan)).toEqual([]);
  });
});

/** A stand-in for the browser's audio, counting what is made. */
class FakeContext {
  static made = 0;
  static last: FakeContext | null = null;
  state: AudioContextState = 'running';
  currentTime = 0;
  destination = {};
  notes = 0;
  constructor() {
    FakeContext.made += 1;
    FakeContext.last = this;
  }
  createOscillator() {
    this.notes += 1;
    return { type: 'sine', frequency: { setValueAtTime() {} }, connect() {}, disconnect() {}, start() {}, stop() {}, onended: null };
  }
  createGain() {
    return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, disconnect() {} };
  }
  resume() {
    this.state = 'running';
    return Promise.resolve();
  }
  close() {
    this.state = 'closed';
    return Promise.resolve();
  }
}

describe('the page output', () => {
  const listeners = new Map<string, () => void>();
  const own = globalThis as unknown as { window?: unknown };
  const install = () => {
    FakeContext.made = 0;
    listeners.clear();
    own.window = {
      AudioContext: FakeContext,
      addEventListener: (type: string, listener: () => void) => listeners.set(type, listener),
      removeEventListener: (type: string) => listeners.delete(type),
    };
  };
  afterEach(() => {
    delete own.window;
  });

  it('makes no audio object while sounds are off, whatever it is asked to play', () => {
    install();
    const sound = createWebSound();
    sound.setOn(false, false);
    for (const cue of ['seat', 'settled', 'warning'] as const) sound.play(cue);
    expect(FakeContext.made).toBe(0);
    expect(sound.state()).toMatchObject({ on: false, made: 0, context: 'none', sounded: [] });
    expect(listeners.size).toBe(0);
  });

  it('saved on from an earlier visit: nothing is made until the first key or press', () => {
    install();
    const sound = createWebSound();
    sound.setOn(true, false);
    sound.play('seat');
    expect(FakeContext.made).toBe(0);
    listeners.get('keydown')?.();
    expect(FakeContext.made).toBe(1);
    sound.play('warning');
    expect(sound.state().sounded).toEqual(['warning']);
  });

  it('switched on by a person: made at once, and the click is played once; switched off: nothing is left', () => {
    install();
    const sound = createWebSound();
    sound.setOn(true, true);
    expect(FakeContext.made).toBe(1);
    expect(sound.state()).toMatchObject({ on: true, made: 1, context: 'running', sounded: ['seat'] });
    sound.setOn(false, true);
    expect(sound.state()).toMatchObject({ on: false, context: 'none' });
    expect(listeners.size).toBe(0);
  });

  it('never more than about eight clicks a second', () => {
    install();
    const sound = createWebSound();
    sound.setOn(true, true);
    for (let i = 0; i < 10; i++) sound.play('seat');
    // The audio clock has not moved: only the switch's own click sounded.
    expect(sound.state().sounded).toEqual(['seat']);
    expect(sound.state().asked.length).toBe(10);
  });

  it('a suspended context is resumed on the next key or press', () => {
    install();
    const sound = createWebSound();
    sound.setOn(true, true);
    const context = FakeContext.last;
    if (!context) throw new Error('no context was made');
    context.state = 'suspended';
    sound.play('warning');
    expect(sound.state().sounded).toEqual(['seat']);
    listeners.get('pointerdown')?.();
    expect(FakeContext.made).toBe(1);
    expect(context.state).toBe('running');
    sound.play('warning');
    expect(sound.state().sounded).toEqual(['seat', 'warning']);
  });

  it('without WebAudio nothing happens and nothing throws', () => {
    own.window = { addEventListener() {}, removeEventListener() {} };
    const sound = createWebSound();
    expect(() => {
      sound.setOn(true, true);
      sound.play('seat');
    }).not.toThrow();
    expect(sound.state()).toMatchObject({ made: 0, context: 'none', sounded: [] });
  });
});
