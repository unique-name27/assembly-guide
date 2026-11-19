// Checks what the player remembers: the place and the tick boxes, the warnings read this visit,
// the two page settings; and that a browser which refuses storage costs nothing but the memory.
import { describe, expect, it } from 'vitest';
import { compileGuide } from '../guide/compile';
import { kitGuide, kitParts } from '../guide/testkit';
import { createAckStore, createPageSettings, createProgressStore, DONE_ID, safeStorage, type KeyValue } from './stores';

const plan = compileGuide(kitGuide(), kitParts());
const MODEL = 'sha-of-the-model';

/** A storage that works, and counts what is written to it. */
function fakeStorage(): KeyValue & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value), removeItem: (key) => void data.delete(key) };
}
/** A storage that refuses everything, as a private window can. */
const refusing: KeyValue = {
  getItem() {
    throw new Error('refused');
  },
  setItem() {
    throw new Error('refused');
  },
  removeItem() {
    throw new Error('refused');
  },
};

describe('safeStorage', () => {
  it('passes through to a storage that works', () => {
    const real = fakeStorage();
    const safe = safeStorage(() => real);
    safe.setItem('a', '1');
    expect(real.data.get('a')).toBe('1');
    expect(safe.getItem('a')).toBe('1');
    safe.removeItem('a');
    expect(safe.getItem('a')).toBeNull();
  });

  it('keeps things in memory when the storage refuses, with no error', () => {
    const safe = safeStorage(() => refusing);
    safe.setItem('a', '1');
    expect(safe.getItem('a')).toBe('1');
    safe.removeItem('a');
    expect(safe.getItem('a')).toBeNull();
    expect(safe.getItem('never-set')).toBeNull();
  });

  it('does the same when even asking for the storage throws, or there is none', () => {
    const thrown = safeStorage(() => {
      throw new Error('no storage here');
    });
    thrown.setItem('a', '1');
    expect(thrown.getItem('a')).toBe('1');
    const none = safeStorage(() => null);
    none.setItem('b', '2');
    expect(none.getItem('b')).toBe('2');
  });
});

describe('the saved place', () => {
  it('is nothing until something is saved', () => {
    const store = createProgressStore(fakeStorage());
    expect(store.read('kit')).toBeNull();
    expect(store.resume('kit', plan, MODEL)).toBeNull();
  });

  it('is found again by the step, with its number, model and time', () => {
    const storage = fakeStorage();
    const store = createProgressStore(storage);
    store.savePlace('kit', plan, MODEL, 2, 1234);
    const id = plan.steps[2]?.id ?? '';
    expect(store.read('kit')).toEqual({ v: 1, stepId: id, n: 2, sha256: MODEL, checks: {}, at: 1234 });
    expect(store.resume('kit', plan, MODEL)).toEqual({ state: 'found', n: 2, stepId: id, modelChanged: false });
    // Another object on the same storage (a later visit) reads the same.
    expect(createProgressStore(storage).resume('kit', plan, MODEL)).toEqual({ state: 'found', n: 2, stepId: id, modelChanged: false });
    // Each guide has its own place.
    expect(store.resume('another-guide', plan, MODEL)).toBeNull();
  });

  it('follows the step when the guide was reordered: it is looked up by name, not by number', () => {
    const store = createProgressStore(fakeStorage());
    store.savePlace('kit', plan, MODEL, 2);
    const reordered = { ...plan, steps: [plan.steps[2], plan.steps[0], plan.steps[1], ...plan.steps.slice(3)].filter((step) => !!step) };
    expect(store.resume('kit', reordered, MODEL)).toEqual({ state: 'found', n: 0, stepId: plan.steps[2]?.id, modelChanged: false });
  });

  it('says so when the model was converted again since', () => {
    const store = createProgressStore(fakeStorage());
    store.savePlace('kit', plan, MODEL, 1);
    expect(store.resume('kit', plan, 'another-sha')).toEqual({ state: 'found', n: 1, stepId: plan.steps[1]?.id, modelChanged: true });
  });

  it('says the place is lost when its step is no longer in the guide', () => {
    const store = createProgressStore(fakeStorage());
    store.savePlace('kit', plan, MODEL, 1);
    const without = { ...plan, steps: plan.steps.filter((_, index) => index !== 1) };
    expect(store.resume('kit', without, MODEL)).toEqual({ state: 'lost', modelChanged: false });
  });

  it('keeps "finished" as a place of its own', () => {
    const store = createProgressStore(fakeStorage());
    store.savePlace('kit', plan, MODEL, plan.steps.length);
    expect(store.read('kit')?.stepId).toBe(DONE_ID);
    expect(store.resume('kit', plan, MODEL)).toEqual({ state: 'found', n: plan.steps.length, stepId: DONE_ID, modelChanged: false });
  });

  it('works for the visit when storage is refused', () => {
    const store = createProgressStore(safeStorage(() => refusing));
    store.savePlace('kit', plan, MODEL, 3);
    expect(store.resume('kit', plan, MODEL)?.state).toBe('found');
    store.clear('kit');
    expect(store.resume('kit', plan, MODEL)).toBeNull();
  });

  it('ignores what it cannot read', () => {
    const storage = fakeStorage();
    const store = createProgressStore(storage);
    storage.setItem('ag-progress:kit', 'not json');
    expect(store.read('kit')).toBeNull();
    storage.setItem('ag-progress:kit', JSON.stringify({ v: 2, stepId: 'x', n: 0, sha256: '' }));
    expect(store.read('kit')).toBeNull();
  });
});

describe('tick boxes', () => {
  it('are kept per step, and survive the place moving', () => {
    const store = createProgressStore(fakeStorage());
    const id = plan.steps[0]?.id ?? '';
    expect(store.checks('kit', id, 3)).toEqual([false, false, false]);
    store.setCheck('kit', MODEL, id, 1, true);
    expect(store.checks('kit', id, 3)).toEqual([false, true, false]);
    // Ticking a box before any start saves no place.
    expect(store.resume('kit', plan, MODEL)).toBeNull();
    store.savePlace('kit', plan, MODEL, 2);
    expect(store.checks('kit', id, 3)).toEqual([false, true, false]);
    store.setCheck('kit', MODEL, id, 1, false);
    expect(store.checks('kit', id, 2)).toEqual([false, false]);
    expect(store.resume('kit', plan, MODEL)?.state).toBe('found');
  });
});

describe('warnings read this visit', () => {
  it('are kept per guide, once each', () => {
    const store = createAckStore(fakeStorage());
    expect(store.read('kit')).toEqual([]);
    store.write('kit', ['static', 'static', 'pins']);
    expect(store.read('kit')).toEqual(['static', 'pins']);
    expect(store.read('another-guide')).toEqual([]);
  });

  it('read as none when what was kept is not a list', () => {
    const storage = fakeStorage();
    storage.setItem('ag-acks:kit', '{"a":1}');
    expect(createAckStore(storage).read('kit')).toEqual([]);
    storage.setItem('ag-acks:kit', 'oops');
    expect(createAckStore(storage).read('kit')).toEqual([]);
  });
});

describe('page settings', () => {
  it('start with "Reduce motion" off and the single keys on, and remember a change', () => {
    const storage = fakeStorage();
    const settings = createPageSettings(storage);
    expect(settings.reduceMotion()).toBe(false);
    expect(settings.singleKeys()).toBe(true);
    settings.setReduceMotion(true);
    settings.setSingleKeys(false);
    const later = createPageSettings(storage);
    expect(later.reduceMotion()).toBe(true);
    expect(later.singleKeys()).toBe(false);
  });

  it('start with "Sounds" off, keep it under ag-sounds, and remember it either way', () => {
    const storage = fakeStorage();
    const settings = createPageSettings(storage);
    expect(settings.sounds()).toBe(false);
    settings.setSounds(true);
    expect(storage.getItem('ag-sounds')).toBe('1');
    expect(createPageSettings(storage).sounds()).toBe(true);
    settings.setSounds(false);
    expect(storage.getItem('ag-sounds')).toBe('0');
    expect(createPageSettings(storage).sounds()).toBe(false);
    // Anything else kept there is off.
    storage.setItem('ag-sounds', 'yes');
    expect(createPageSettings(storage).sounds()).toBe(false);
  });
});
