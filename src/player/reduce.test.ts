// Checks the player's state machine against the stand-in's 14-step guide: where a step rests on
// arrival, what Next does at a warning, skipping, peeking and the saved place, the play button in
// each of its states, and links.
import { describe, expect, it } from 'vitest';
import { compileGuide } from '../guide/compile';
import { standin } from '../guide/testfiles';
import { gatesOf, initialState, movesAt, READ_FIRST, reduce, resolveStepRef, unreadGates, WARNING_READ, type Command, type PlayerEvent, type PlayerState } from './reduce';

const files = standin();
const plan = compileGuide(files.guide, files.parts);
const COUNT = plan.steps.length;
// Steps of the stand-in, counted from 0: step 1 and 2 have a warning each; step 3 (paste) moves nothing; step 4 has neither.
const HELD = 0;
const NO_SHAPE = 2;
const PLAIN = 3;

const types = (commands: Command[]): string[] => commands.map((command) => command.type);
const find = <T extends Command['type']>(commands: Command[], type: T): Extract<Command, { type: T }> | undefined => commands.find((command): command is Extract<Command, { type: T }> => command.type === type);
/** Feeds events one after another; gives the last state and the commands of the last event. */
function run(state: PlayerState, ...events: PlayerEvent[]): { state: PlayerState; commands: Command[] } {
  let now = { state, commands: [] as Command[] };
  for (const event of events) now = reduce(now.state, event, plan);
  return now;
}
const fresh = (options: Parameters<typeof initialState>[1] = {}) => initialState(COUNT, options);
/** In build mode at step `n` (0-based) with every warning of the guide already confirmed, and the move played to its end. */
const at = (n: number, options: Parameters<typeof initialState>[1] = {}) => {
  const all = plan.steps.flatMap((step) => step.gates);
  return run(fresh({ acks: all, ...options }), { type: 'start', at: n }, { type: 'ended' }).state;
};

describe('the stand-in guide, as these checks assume it', () => {
  it('has 14 steps: warnings on steps 1, 2, 10, 11 and 14, and step 3 moves nothing', () => {
    expect(COUNT).toBe(14);
    expect(plan.steps.map((step, index) => (step.gates.length > 0 ? index + 1 : 0)).filter(Boolean)).toEqual([1, 2, 10, 11, 14]);
    expect(movesAt(plan, NO_SHAPE)).toBe(false);
    expect(movesAt(plan, PLAIN)).toBe(true);
    expect(movesAt(plan, COUNT)).toBe(false);
    expect(gatesOf(plan, COUNT)).toEqual([]);
  });
});

describe('arriving at a step', () => {
  it('a step with a warning that has not been confirmed is held at t = 0 and does not play', () => {
    const { state, commands } = run(fresh(), { type: 'start', at: HELD });
    expect(state.mode).toBe('build');
    expect(state.showing).toBe(HELD);
    expect(state.held).toBe(true);
    expect(state.t).toBe(0);
    expect(state.playing).toBe(false);
    expect(types(commands)).not.toContain('play');
    expect(find(commands, 'held')?.value).toBe(true);
    expect(find(commands, 'show')).toEqual({ type: 'show', n: HELD, t: 0 });
    // The hold is set before the step is shown.
    expect(types(commands).indexOf('held')).toBeLessThan(types(commands).indexOf('show'));
    expect(find(commands, 'say')?.text).toMatch(/^Warning: Static can damage the boards\./);
    expect(find(commands, 'say')?.text).toMatch(/Read the warning, then press I have read this, to see the move\.$/);
  });

  it('a step with nothing to confirm plays once, from t = 0', () => {
    const { state, commands } = run(fresh(), { type: 'start', at: PLAIN });
    expect(state.held).toBe(false);
    expect(state.playing).toBe(true);
    expect(find(commands, 'show')).toEqual({ type: 'show', n: PLAIN, t: 0 });
    expect(types(commands).at(-1)).toBe('play');
  });

  it('under reduced motion it rests at t = 0 and does not play', () => {
    const { state, commands } = run(fresh({ reduced: true }), { type: 'start', at: PLAIN });
    expect(state.t).toBe(0);
    expect(state.playing).toBe(false);
    expect(types(commands)).not.toContain('play');
  });

  it('a step that moves nothing has one picture and does not play', () => {
    const { state, commands } = run(fresh(), { type: 'start', at: NO_SHAPE });
    expect(state.playing).toBe(false);
    expect(find(commands, 'show')).toEqual({ type: 'show', n: NO_SHAPE, t: 1 });
    expect(types(commands)).not.toContain('play');
  });

  it('a warning confirmed earlier in the visit does not hold a later step that shows it again', () => {
    // Step 11 shows the same "static" warning as step 1.
    const { state } = run(fresh({ acks: ['static'] }), { type: 'start', at: 10 });
    expect(gatesOf(plan, 10)).toEqual(['static']);
    expect(state.held).toBe(false);
    expect(state.playing).toBe(true);
  });

  it('starting pushes one history entry and saves the place', () => {
    const { state, commands } = run(fresh(), { type: 'start', at: PLAIN });
    expect(find(commands, 'address')).toEqual({ type: 'address', n: PLAIN, push: true });
    expect(types(commands)).toContain('save');
    expect(types(commands)[0]).toBe('enter');
    expect(state.place).toBe(PLAIN);
    expect(state.peek).toBe(false);
  });
});

describe('the keyboard after a change of step', () => {
  const focusOf = (commands: Command[]) => commands.filter((command) => command.type === 'focus').map((command) => (command.type === 'focus' ? command.target : ''));

  it('every way of arriving at a step says where the keyboard goes, exactly once', () => {
    const placed = at(6);
    const held = run(fresh(), { type: 'start', at: HELD }, { type: 'next' }).state;
    const peeking = run(placed, { type: 'goto', n: 8, via: 'list' }).state;
    const arrivals: [string, PlayerState, PlayerEvent, string][] = [
      ['Start', fresh(), { type: 'start', at: 0 }, 'title'],
      ['Next', placed, { type: 'next' }, 'keep'],
      ['Back', placed, { type: 'back' }, 'keep'],
      ['Next after the last step', at(COUNT - 1), { type: 'next' }, 'keep'],
      ['Skip', held, { type: 'skip' }, 'keep'],
      ['the Steps list', placed, { type: 'goto', n: 8, via: 'list' }, 'title'],
      ['Show where it goes', placed, { type: 'goto', n: 2, via: 'where' }, 'title'],
      ['a link, with a place saved', placed, { type: 'goto', n: 3, via: 'link' }, 'keep'],
      ['a link, with none saved', fresh(), { type: 'goto', n: 3, via: 'link' }, 'keep'],
      ['Next while looking', peeking, { type: 'next' }, 'keep'],
      ['Back while looking', peeking, { type: 'back' }, 'keep'],
      ['Return', peeking, { type: 'return' }, 'title'],
    ];
    for (const [name, state, event, target] of arrivals) {
      const { state: after, commands } = run(state, event);
      expect(types(commands), name).toContain('show');
      expect(focusOf(commands), name).toEqual([target]);
      // The keyboard is moved after the step is on screen, and before anything plays.
      expect(types(commands).indexOf('focus'), name).toBeGreaterThan(types(commands).indexOf('show'));
      if (after.playing) expect(types(commands).at(-1), name).toBe('play');
    }
  });

  it('"Continue from here" takes its own button off the page, so the keyboard goes to the step', () => {
    const peeking = run(at(6), { type: 'goto', n: 8, via: 'list' }).state;
    expect(focusOf(run(peeking, { type: 'adopt' }).commands)).toEqual(['title']);
  });

  it('nothing that leaves the step where it is moves the keyboard, except Next at a warning', () => {
    const playing = run(fresh(), { type: 'start', at: PLAIN }).state;
    for (const event of [{ type: 'toggle', at: 0.3 }, { type: 'pause', at: 0.3 }, { type: 'seek', t: 0.5 }, { type: 'ended' }] as PlayerEvent[]) expect(focusOf(run(playing, event).commands)).toEqual([]);
    const held = run(fresh(), { type: 'start', at: HELD }).state;
    expect(focusOf(run(held, { type: 'ack' }).commands)).toEqual([]);
    expect(focusOf(run(held, { type: 'next' }).commands)).toEqual(['warning']);
  });
});

describe('Next at a warning', () => {
  const held = run(fresh(), { type: 'start', at: HELD }).state;

  it('changes nothing but "nudged": it points at the warning', () => {
    const { state, commands } = run(held, { type: 'next' });
    expect(state).toEqual({ ...held, nudged: true });
    expect(commands).toEqual([
      { type: 'say', text: READ_FIRST },
      { type: 'focus', target: 'warning' },
    ]);
  });

  it('pressed again and again it still does not advance', () => {
    const { state } = run(held, { type: 'next' }, { type: 'next' }, { type: 'next' });
    expect(state.showing).toBe(HELD);
    expect(state.place).toBe(HELD);
  });

  it('Skip (only after Next) goes on, confirms nothing, and the warning holds again on return', () => {
    expect(run(held, { type: 'skip' }).state).toBe(held); // not offered yet
    const skipped = run(held, { type: 'next' }, { type: 'skip' });
    expect(skipped.state.showing).toBe(HELD + 1);
    expect(skipped.state.place).toBe(HELD + 1);
    expect([...skipped.state.acks]).toEqual([]);
    expect(unreadGates(plan, HELD, skipped.state.acks)).toEqual(['static']);
    const back = run(skipped.state, { type: 'back' });
    expect(back.state.showing).toBe(HELD);
    expect(back.state.held).toBe(true);
    expect(back.state.nudged).toBe(false);
  });

  it('confirming releases the step and plays it', () => {
    const { state, commands } = run(held, { type: 'next' }, { type: 'ack' });
    expect(state.held).toBe(false);
    expect(state.nudged).toBe(false);
    expect([...state.acks]).toEqual(['static']);
    expect(state.playing).toBe(true);
    expect(commands).toEqual([{ type: 'held', value: false }, { type: 'say', text: WARNING_READ }, { type: 'play' }]);
  });

  it('confirming under reduced motion releases the step and leaves it at t = 0', () => {
    const start = run(fresh({ reduced: true }), { type: 'start', at: HELD }).state;
    const { state, commands } = run(start, { type: 'ack' });
    expect(state.held).toBe(false);
    expect(state.playing).toBe(false);
    expect(types(commands)).not.toContain('play');
  });

  it('Back is never blocked by a warning', () => {
    const second = run(fresh(), { type: 'start', at: 1 }).state;
    expect(second.held).toBe(true);
    expect(run(second, { type: 'back' }).state.showing).toBe(0);
  });
});

describe('Next and Back', () => {
  it('move the place with them and save it', () => {
    const next = run(at(PLAIN), { type: 'next' });
    expect(next.state.showing).toBe(PLAIN + 1);
    expect(next.state.place).toBe(PLAIN + 1);
    expect(types(next.commands)).toContain('save');
    expect(find(next.commands, 'address')).toEqual({ type: 'address', n: PLAIN + 1, push: false });
    const back = run(next.state, { type: 'back' });
    expect(back.state.place).toBe(PLAIN);
    expect(types(back.commands)).toContain('save');
  });

  it('Back does nothing on the first step', () => {
    const first = at(0);
    expect(run(first, { type: 'back' })).toEqual({ state: first, commands: [] });
  });

  it('Next after the last step is the finished card; Next there does nothing', () => {
    const done = run(at(COUNT - 1), { type: 'next' });
    expect(done.state.showing).toBe(COUNT);
    expect(done.state.place).toBe(COUNT);
    expect(done.state.playing).toBe(false);
    expect(find(done.commands, 'show')).toEqual({ type: 'show', n: COUNT, t: 1 });
    expect(find(done.commands, 'address')).toEqual({ type: 'address', n: 'done', push: false });
    expect(find(done.commands, 'say')?.text).toBe('All 14 steps are done.');
    expect(run(done.state, { type: 'next' })).toEqual({ state: done.state, commands: [] });
    expect(run(done.state, { type: 'back' }).state.showing).toBe(COUNT - 1);
  });
});

describe('looking at another step (a peek)', () => {
  const placed = at(6);

  it('a step chosen in the list is shown, the place stays, and nothing is saved', () => {
    const { state, commands } = run(placed, { type: 'goto', n: 8, via: 'list' });
    expect(state.showing).toBe(8);
    expect(state.place).toBe(6);
    expect(state.peek).toBe(true);
    expect(types(commands)).not.toContain('save');
    expect(types(commands)).toContain('focus');
    expect(find(commands, 'say')?.text).toMatch(/^You are looking at step 9\. Your place is step 7\./);
  });

  it('Next and Back while peeking move the step on screen, never the place', () => {
    const peeking = run(placed, { type: 'goto', n: 8, via: 'list' }).state;
    const on = run(peeking, { type: 'next' });
    expect(on.state.showing).toBe(9);
    expect(on.state.place).toBe(6);
    expect(types(on.commands)).not.toContain('save');
    // Walking back onto the place ends the peek.
    const home = run(peeking, { type: 'back' }, { type: 'back' });
    expect(home.state.showing).toBe(6);
    expect(home.state.peek).toBe(false);
  });

  it('Return goes back to the place', () => {
    const { state, commands } = run(placed, { type: 'goto', n: 2, via: 'where' }, { type: 'return' });
    expect(state.showing).toBe(6);
    expect(state.peek).toBe(false);
    expect(types(commands)).not.toContain('save');
  });

  it('"Continue from here" makes the step on screen the place, and saves it', () => {
    const { state, commands } = run(placed, { type: 'goto', n: 2, via: 'list' }, { type: 'adopt' });
    expect(state.place).toBe(2);
    expect(state.peek).toBe(false);
    expect(types(commands)).toContain('save');
  });

  it('choosing the place itself in the list is not a peek', () => {
    expect(run(placed, { type: 'goto', n: 6, via: 'list' }).state.peek).toBe(false);
  });

  it('a link opened with no place saved sets the place; with one saved it is a peek', () => {
    const cold = run(fresh(), { type: 'goto', n: 6, via: 'link' });
    expect(cold.state.place).toBe(6);
    expect(cold.state.peek).toBe(false);
    expect(types(cold.commands)).toContain('save');
    expect(find(cold.commands, 'address')?.push).toBe(false);
    const kept = run(fresh({ place: 3 }), { type: 'goto', n: 6, via: 'link' });
    expect(kept.state.place).toBe(3);
    expect(kept.state.peek).toBe(true);
    expect(types(kept.commands)).not.toContain('save');
  });

  it('"Show where it goes" before any start is a peek with no place; Return then leaves the steps', () => {
    const looking = run(fresh(), { type: 'goto', n: 4, via: 'where' });
    expect(looking.state.mode).toBe('build');
    expect(looking.state.place).toBeNull();
    expect(looking.state.peek).toBe(true);
    expect(find(looking.commands, 'address')?.push).toBe(true);
    const out = run(looking.state, { type: 'return' });
    expect(out.state.mode).toBe('look');
    expect(types(out.commands)).toContain('leave');
  });

  it('carries a notice (a link out of range) and drops it on the next arrival', () => {
    const noticed = run(fresh(), { type: 'goto', n: 13, via: 'link', notice: 'There is no step 40.' });
    expect(noticed.state.notice).toBe('There is no step 40.');
    expect(run(noticed.state, { type: 'ack' }, { type: 'back' }).state.notice).toBeNull();
  });
});

describe('the play button', () => {
  it('while playing: pauses where the step is', () => {
    const playing = run(fresh(), { type: 'start', at: PLAIN }).state;
    const { state, commands } = run(playing, { type: 'toggle', at: 0.4 });
    expect(state.playing).toBe(false);
    expect(state.t).toBe(0.4);
    expect(commands).toEqual([{ type: 'pause' }, { type: 'say', text: 'Step 4 is paused.' }]);
  });

  it('pausing by Escape (or anything else that stops the move part of the way) is said too', () => {
    const playing = run(fresh(), { type: 'start', at: PLAIN }).state;
    const { state, commands } = run(playing, { type: 'pause', at: 0.6 });
    expect(state.playing).toBe(false);
    expect(state.t).toBe(0.6);
    expect(commands).toEqual([{ type: 'pause' }, { type: 'say', text: 'Step 4 is paused.' }]);
    // Nothing is said twice: a step that is not playing has nothing to pause.
    expect(run(state, { type: 'pause', at: 0.6 })).toEqual({ state, commands: [] });
  });

  it('at rest in place: goes back to the start and plays again', () => {
    const { state, commands } = run(at(PLAIN), { type: 'toggle', at: 1 });
    expect(state.playing).toBe(true);
    expect(commands).toEqual([{ type: 'seek', t: 0 }, { type: 'play' }]);
  });

  it('at rest part of the way: plays on from there', () => {
    const paused = run(fresh(), { type: 'start', at: PLAIN }, { type: 'toggle', at: 0.4 }).state;
    const { state, commands } = run(paused, { type: 'toggle', at: 0.4 });
    expect(state.playing).toBe(true);
    expect(commands).toEqual([{ type: 'play' }]);
  });

  it('under reduced motion: jumps between out and in place', () => {
    const still = run(fresh({ reduced: true }), { type: 'start', at: PLAIN }).state;
    const shown = run(still, { type: 'toggle', at: 0 });
    // Nothing plays, so nothing would say the picture changed: each jump is said in words.
    expect(shown.commands).toEqual([{ type: 'seek', t: 1 }, { type: 'say', text: 'Step 4 is in place.' }]);
    expect(shown.state.t).toBe(1);
    expect(shown.state.playing).toBe(false);
    expect(run(shown.state, { type: 'toggle', at: 1 }).commands).toEqual([{ type: 'seek', t: 0 }, { type: 'say', text: 'Step 4 is shown with its parts out.' }]);
  });

  it('is ignored while a warning holds the step, and when nothing moves', () => {
    const held = run(fresh(), { type: 'start', at: HELD }).state;
    expect(run(held, { type: 'toggle', at: 0 })).toEqual({ state: held, commands: [] });
    const still = run(fresh(), { type: 'start', at: NO_SHAPE }).state;
    expect(run(still, { type: 'toggle', at: 1 })).toEqual({ state: still, commands: [] });
  });

  it('the end of a play is said once', () => {
    const playing = run(fresh(), { type: 'start', at: PLAIN }).state;
    const ended = run(playing, { type: 'ended' });
    expect(ended.state.playing).toBe(false);
    expect(ended.state.t).toBe(1);
    expect(ended.commands).toEqual([{ type: 'say', text: 'Step 4 is in place.' }]);
    expect(run(ended.state, { type: 'ended' }).commands).toEqual([]);
  });
});

describe('the slider', () => {
  it('moves the step and stops a play', () => {
    const playing = run(fresh(), { type: 'start', at: PLAIN }).state;
    const { state, commands } = run(playing, { type: 'seek', t: 0.25 });
    expect(state.playing).toBe(false);
    expect(state.t).toBe(0.25);
    expect(commands).toEqual([{ type: 'seek', t: 0.25 }]);
    expect(run(playing, { type: 'seek', t: 7 }).state.t).toBe(1);
  });

  it('is ignored while a warning holds the step', () => {
    const held = run(fresh(), { type: 'start', at: HELD }).state;
    expect(run(held, { type: 'seek', t: 0.5 })).toEqual({ state: held, commands: [] });
  });
});

describe('leaving and motion', () => {
  it('leaving goes back to Look around and takes the step out of the address; the place is kept', () => {
    const { state, commands } = run(at(5), { type: 'leave' });
    expect(state.mode).toBe('look');
    expect(state.place).toBe(5);
    expect(types(commands).slice(0, 2)).toEqual(['leave', 'address']);
    expect(find(commands, 'address')).toEqual({ type: 'address', n: null, push: false });
  });

  it('in Look around the player ignores everything but a start, a jump and the motion setting', () => {
    const looking = fresh();
    for (const event of [{ type: 'next' }, { type: 'back' }, { type: 'ack' }, { type: 'skip' }, { type: 'toggle' }, { type: 'seek', t: 1 }, { type: 'ended' }, { type: 'return' }, { type: 'adopt' }, { type: 'leave' }] as PlayerEvent[]) {
      expect(run(looking, event)).toEqual({ state: looking, commands: [] });
    }
    expect(run(looking, { type: 'motion', reduced: true }).state.reduced).toBe(true);
  });

  it('asking for less motion while a step plays stops it', () => {
    const playing = run(fresh(), { type: 'start', at: PLAIN }).state;
    const { state, commands } = run(playing, { type: 'motion', reduced: true });
    expect(state.reduced).toBe(true);
    expect(state.playing).toBe(false);
    expect(commands).toEqual([{ type: 'pause' }, { type: 'say', text: 'Step 4 is paused.' }]);
  });
});

describe('resolveStepRef', () => {
  it('reads a number counted from 1, a name, and "done"', () => {
    expect(resolveStepRef({ kind: 'number', n: 7 }, plan)).toEqual({ n: 6, notice: null });
    expect(resolveStepRef({ kind: 'id', id: 'fit-memory' }, plan)).toEqual({ n: 4, notice: null });
    expect(resolveStepRef({ kind: 'done' }, plan)).toEqual({ n: COUNT, notice: null });
  });

  it('gives the nearest step for a number out of range, and says so', () => {
    expect(resolveStepRef({ kind: 'number', n: 40 }, plan)).toEqual({ n: 13, notice: 'This guide has 14 steps, so there is no step 40. This is step 14, the last one.' });
    expect(resolveStepRef({ kind: 'number', n: 0 }, plan)).toEqual({ n: 0, notice: 'There is no step 0. This is step 1, the first one.' });
  });

  it('gives step 1 for a name that is not in the guide, and says so', () => {
    expect(resolveStepRef({ kind: 'id', id: 'no-such-step' }, plan)).toEqual({ n: 0, notice: 'The link names a step ("no-such-step") that is not in this guide. This is step 1.' });
  });
});
