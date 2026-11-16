// A preview of a draft runs in the real player. With a draft the player writes no address, and it
// reads and writes the place, the tick boxes and the confirmed warnings under "draft:<id>" only:
// a reader's place in the published guide, their ticks and what they confirmed are never touched.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { compileGuide } from '../guide/compile';
import { kitGuide, kitParts } from '../guide/testkit';
import type { KeyValue } from './stores';

function memory(): KeyValue & { keys(): string[]; dump(): Record<string, string> } {
  const held = new Map<string, string>();
  return {
    getItem: (key) => held.get(key) ?? null,
    setItem: (key, value) => void held.set(key, value),
    removeItem: (key) => void held.delete(key),
    keys: () => [...held.keys()].sort(),
    dump: () => Object.fromEntries(held),
  };
}

/** The little of the engine the player uses. */
function fakeEngine() {
  return {
    on: () => () => undefined,
    selected: () => null,
    selectPart: () => undefined,
    frameAll: () => undefined,
    stepSeenFrom: () => 'front',
    stepBehind: () => [],
    steps: { play: () => undefined, pause: () => undefined, seek: () => undefined, show: () => undefined, leave: () => undefined, setHeld: () => undefined, state: () => ({ t: 0, playing: false, active: true }), settled: () => Promise.resolve() },
  };
}

const history = { state: null, pushState: vi.fn(), replaceState: vi.fn() };

beforeEach(() => {
  history.pushState.mockClear();
  history.replaceState.mockClear();
  vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => undefined, location: { href: 'http://localhost/#/g/kit/write' }, history, innerWidth: 960, innerHeight: 540 });
  vi.stubGlobal('document', { addEventListener: () => undefined, querySelector: () => null, getElementById: () => null, activeElement: null, body: null, documentElement: null, hasFocus: () => true });
});
afterEach(() => vi.unstubAllGlobals());

async function playerFor(local: KeyValue, session: KeyValue) {
  const { createPlayer } = await import('./controller');
  return createPlayer({ engine: fakeEngine() as never, local, session });
}

describe('the player on a preview of a draft', () => {
  const parts = kitParts();
  const plan = compileGuide(kitGuide(), parts, []);
  const published = parts.id;

  it('writes no address', async () => {
    const player = await playerFor(memory(), memory());
    player.setGuide(published, parts, plan, { draft: 'd1' });
    expect(player.draft.peek()).toBe('d1');
    player.start(0);
    player.skip();
    player.next();
    player.goTo(1, 'list');
    expect(player.state.peek().mode).toBe('build');
    expect(history.pushState).not.toHaveBeenCalled();
    expect(history.replaceState).not.toHaveBeenCalled();
  });

  it('the same moves on the published guide do write the address', async () => {
    // (The published guide is walked through at its own address, not at that of "Write the steps".)
    vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => undefined, location: { href: 'http://localhost/#/g/kit?s=1' }, history, innerWidth: 960, innerHeight: 540 });
    const player = await playerFor(memory(), memory());
    player.setGuide(published, parts, plan);
    expect(player.draft.peek()).toBeNull();
    player.start(0);
    player.goTo(1, 'list');
    expect(history.pushState.mock.calls.length + history.replaceState.mock.calls.length).toBeGreaterThan(0);
  });

  it('leaves the address alone while it asks for "Write the steps": the steps are left for it, and the address stays', async () => {
    vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => undefined, location: { href: 'http://localhost/#/g/kit?s=2' }, history, innerWidth: 960, innerHeight: 540 });
    const player = await playerFor(memory(), memory());
    player.setGuide(published, parts, plan);
    player.start(1);
    expect(player.state.peek().mode).toBe('build');
    history.pushState.mockClear();
    history.replaceState.mockClear();
    // More, "Write or change the steps": the address now names the mode, and the page tells the player that it names no step.
    vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => undefined, location: { href: 'http://localhost/#/g/kit/write' }, history, innerWidth: 960, innerHeight: 540 });
    player.onRoute(null);
    expect(player.state.peek().mode).toBe('look');
    expect(history.pushState).not.toHaveBeenCalled();
    expect(history.replaceState).not.toHaveBeenCalled();
  });

  it('keeps the place, the tick boxes and the confirmed warnings under the draft only', async () => {
    const local = memory();
    const session = memory();
    const player = await playerFor(local, session);
    // A reader's place and ticks in the published guide, saved earlier.
    player.setGuide(published, parts, plan);
    player.start(0);
    player.goTo(1, 'list');
    player.adopt();
    player.setCheck(0, 0, true);
    const before = { local: local.dump(), session: session.dump() };
    expect(Object.keys(before.local)).toContain(`ag-progress:${published}`);

    // The same model as a preview of a draft: everything the player keeps goes under "draft:d1".
    player.setGuide(published, parts, plan, { draft: 'd1' });
    expect(player.resume.peek()).toBeNull();
    expect(player.checks(0)).toEqual(player.checks(0).map(() => false));
    player.start(0);
    player.ack();
    player.skip();
    player.next();
    player.goTo(plan.steps.length - 1, 'list');
    player.adopt();
    player.setCheck(0, 0, true);
    player.clearResume();
    player.start(1);

    // What was there under the published guide's name is exactly as it was.
    for (const [key, value] of Object.entries(before.local)) expect(local.getItem(key), key).toBe(value);
    for (const [key, value] of Object.entries(before.session)) expect(session.getItem(key), key).toBe(value);
    // And every key written since is the draft's.
    const added = [...local.keys(), ...session.keys()].filter((key) => !(key in before.local) && !(key in before.session));
    expect(added.length).toBeGreaterThan(0);
    for (const key of added) expect(key.endsWith(':draft:d1'), key).toBe(true);

    // Back on the published guide: the reader's place and tick are still there.
    player.setGuide(published, parts, plan);
    expect(player.draft.peek()).toBeNull();
    expect(player.resume.peek()).toMatchObject({ state: 'found' });
    expect(player.checks(0)[0]).toBe(true);
  });
});
