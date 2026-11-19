/**
 * Sounds, off unless a person switches them on ("Sounds" in More). Three short, quiet cues and
 * nothing else: no tune, nothing at the end of the guide beyond the cue of the last step.
 *
 *   seat      a soft click when a piece reaches its place (numbered pieces one by one)
 *   settled   one short neutral tone when a step has finished moving
 *   warning   a low two-note sound when a step that holds an unconfirmed warning comes on screen
 *
 * A sound is never the only signal: the page shows and says everything the cues mark.
 *
 * As the live region does (announce.ts), the cues come from changes of the player's state:
 * `cuesFor` is a pure function of two moments of the player and the plan. The moments carry the
 * engine's own `t` while a step plays, so a piece is heard as it arrives, not when the step ends.
 *
 * What makes the sound sits behind `SoundOutput`, so tests use a fake. The real one (WebAudio
 * oscillators, no audio files) makes no audio object at all while the setting is off: its audio
 * context is made only by a person's own press, the switch itself or, when the setting was saved
 * on from an earlier visit, the first key or press of this one. A context the browser suspended
 * is resumed on the next key or press.
 */
import type { GuidePlan } from '../guide/compile';
import type { PlayerState } from './reduce';

export type Cue = 'seat' | 'settled' | 'warning';

/** What the cues are worked out from: the player's state, with `t` and `playing` as the engine has them while a step plays. */
export type SoundMoment = Pick<PlayerState, 'mode' | 'showing' | 'held' | 't' | 'playing'>;

/** When a piece of step `n` is in its place, as a share of the step: where its own stretch ends. */
function seatTimes(plan: GuidePlan, n: number): number[] {
  return (plan.steps[n]?.movers ?? []).map((mover) => Math.min(1, Math.max(0, mover.begin + mover.span)));
}

/**
 * The cues between two moments of the player, in the order they are heard.
 *   - `warning` when a step comes on screen held by a warning that is not confirmed;
 *   - one `seat` for each piece that reached its place between the two moments of a play
 *     (a step put in place without playing, by the slider or under reduced motion, clicks for none);
 *   - `settled` when a step that moves comes to rest in place.
 * Nothing in "Look around", nothing for the finished card.
 */
export function cuesFor(before: SoundMoment, after: SoundMoment, plan: GuidePlan): Cue[] {
  if (after.mode !== 'build') return [];
  const count = plan.steps.length;
  if (after.showing >= count) return [];
  const arrived = before.mode !== 'build' || before.showing !== after.showing;
  if (arrived) return after.held ? ['warning'] : [];
  const cues: Cue[] = [];
  const moves = (plan.steps[after.showing]?.durationMs ?? 0) > 0;
  if (!moves || !(after.t > before.t)) return cues;
  if (before.playing || after.playing) {
    for (const at of seatTimes(plan, after.showing)) if (at > before.t && at <= after.t) cues.push('seat');
  }
  if (after.t >= 1 && before.t < 1) cues.push('settled');
  return cues;
}

/** Makes the sounds. The page's own is WebAudio (createWebSound); tests use a fake. */
export interface SoundOutput {
  /** Plays a cue, or nothing when sounds are off or cannot be made. */
  play(cue: Cue): void;
  /**
   * The setting changed. `chosen`: a person switched it just now (a press, so the audio may be
   * made), and on: the click is played once, so they hear what they chose. Not chosen: the
   * setting as it was saved, when the page opens; nothing is made until their first key or press.
   */
  setOn(on: boolean, chosen: boolean): void;
}

/** A sound output that never makes a sound: for pages and tests that want none. */
export const SILENT: SoundOutput = { play() {}, setOn() {} };

/**
 * Feeds the moments of the player to an output: remembers the last moment and plays the cues of
 * each change. With the setting off nothing reaches the output at all.
 */
export function createCueFollower(output: SoundOutput, isOn: () => boolean): { feed(moment: SoundMoment, plan: GuidePlan | null): Cue[] } {
  let last: SoundMoment | null = null;
  return {
    feed(moment, plan) {
      const before = last;
      last = { mode: moment.mode, showing: moment.showing, held: moment.held, t: moment.t, playing: moment.playing };
      if (!before || !plan || !isOn()) return [];
      const cues = cuesFor(before, last, plan);
      for (const cue of cues) output.play(cue);
      return cues;
    },
  };
}

/** Clicks closer together than this are left out: never more than about eight a second. */
export const SEAT_GAP_S = 0.125;
/** The tone of a step at rest waits this long after a click, so the two are heard apart. */
const AFTER_SEAT_S = 0.09;
/** Every cue is quiet: its loudest is this share of full volume. */
const QUIET = 0.08;

/** What the page's own output is doing, for the test hook. */
export interface WebSoundState {
  on: boolean;
  /** How many audio contexts this page has made (0 until sounds are switched on and a key or press came). */
  made: number;
  /** The audio context: none, running, suspended or closed. */
  context: 'none' | AudioContextState;
  /** The cues it was asked to play, sounded or not, in order. */
  asked: Cue[];
  /** The cues it really sounded. */
  sounded: Cue[];
}

export interface WebSound extends SoundOutput {
  state(): WebSoundState;
  dispose(): void;
}

type ContextMaker = new () => AudioContext;

function contextMaker(): ContextMaker | null {
  if (typeof window === 'undefined') return null;
  const own = window as unknown as { AudioContext?: ContextMaker; webkitAudioContext?: ContextMaker };
  return own.AudioContext ?? own.webkitAudioContext ?? null;
}

/** The page's sound: WebAudio oscillators, quiet and short. Makes nothing until it is switched on by a person. */
export function createWebSound(): WebSound {
  let on = false;
  let context: AudioContext | null = null;
  let made = 0;
  let lastSeat = -Infinity;
  const asked: Cue[] = [];
  const sounded: Cue[] = [];
  let listening = false;

  const make = (): AudioContext | null => {
    if (context) return context;
    const Maker = contextMaker();
    if (!Maker) return null;
    try {
      context = new Maker();
      made += 1;
    } catch {
      context = null;
    }
    return context;
  };

  const wake = () => {
    if (!on) return;
    const now = make();
    if (now && now.state === 'suspended') void now.resume().catch(() => {});
  };
  const onPress = () => wake();
  const listen = (yes: boolean) => {
    if (typeof window === 'undefined' || yes === listening) return;
    listening = yes;
    const how = { capture: true, passive: true } as const;
    if (yes) {
      window.addEventListener('keydown', onPress, how);
      window.addEventListener('pointerdown', onPress, how);
    } else {
      window.removeEventListener('keydown', onPress, how);
      window.removeEventListener('pointerdown', onPress, how);
    }
  };

  /** One note: a wave of `hz` from `at` (audio clock), `length` seconds, rising fast and falling away. */
  const note = (audio: AudioContext, type: OscillatorType, hz: number, at: number, length: number, loud: number) => {
    const wave = audio.createOscillator();
    const gain = audio.createGain();
    wave.type = type;
    wave.frequency.setValueAtTime(hz, at);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(loud, at + Math.min(0.01, length / 4));
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    wave.connect(gain);
    gain.connect(audio.destination);
    wave.start(at);
    wave.stop(at + length + 0.02);
    wave.onended = () => {
      wave.disconnect();
      gain.disconnect();
    };
  };

  const sound = (cue: Cue): boolean => {
    const audio = context;
    if (!on || !audio || audio.state !== 'running') return false;
    const now = audio.currentTime;
    try {
      if (cue === 'seat') {
        if (now - lastSeat < SEAT_GAP_S) return false;
        lastSeat = now;
        note(audio, 'triangle', 1500, now, 0.035, QUIET * 0.7);
      } else if (cue === 'settled') {
        const at = Math.max(now, lastSeat + AFTER_SEAT_S);
        note(audio, 'sine', 660, at, 0.16, QUIET * 0.6);
      } else {
        note(audio, 'sine', 330, now, 0.14, QUIET);
        note(audio, 'sine', 247, now + 0.17, 0.2, QUIET);
      }
      return true;
    } catch {
      return false;
    }
  };

  return {
    play(cue) {
      asked.push(cue);
      if (sound(cue)) sounded.push(cue);
    },
    setOn(next, chosen) {
      on = next;
      listen(next);
      if (!next) {
        // With the setting off no audio object exists at all.
        const old = context;
        context = null;
        lastSeat = -Infinity;
        if (old) void old.close().catch(() => {});
        return;
      }
      if (!chosen) return;
      const audio = make();
      if (!audio) return;
      // A context made by a press may still start suspended for a moment: the click is played once it runs.
      const click = () => {
        if (on && context === audio && sound('seat')) sounded.push('seat');
      };
      if (audio.state === 'running') click();
      else void audio.resume().then(click, () => {});
    },
    state: () => ({ on, made, context: context ? context.state : 'none', asked: [...asked], sounded: [...sounded] }),
    dispose() {
      listen(false);
      on = false;
      const old = context;
      context = null;
      if (old) void old.close().catch(() => {});
    },
  };
}
