// "Continue" on "What we found", and "Read the file again": an error nobody foresaw while the
// draft is made never leaves a dead screen. One plain sentence is said and shown, and the author
// is where they were. (Here the makers of a draft are made to throw on a file whose title is
// "THROW"; every other file goes through them untouched.)
import { resolve } from 'node:path';
import { signal } from '@preact/signals';
import { describe, expect, it, vi } from 'vitest';
import { compileGuide } from '../guide/compile';
import type { GuidePlan } from '../guide/compile';
import type { KeyValue } from '../player/stores';
import { createWriter } from './controller';
import { draftShelf, memoryKv } from './shelf';
import { bytesOf, fixturesDir, handwritten, readers, SEED, standinModel } from './testkit';

vi.mock('./draft', async (original) => {
  const real = await original<typeof import('./draft')>();
  return {
    ...real,
    newDraft: (...args: Parameters<typeof real.newDraft>) => {
      if (args[0].about.title?.value === 'THROW') throw new TypeError('an error nobody foresaw');
      return real.newDraft(...args);
    },
  };
});
vi.mock('./fromGuide', async (original) => {
  const real = await original<typeof import('./fromGuide')>();
  return {
    ...real,
    carryDecisions: (...args: Parameters<typeof real.carryDecisions>) => {
      if (args[1].about.title?.value === 'THROW AGAIN') throw new TypeError('an error nobody foresaw');
      return real.carryDecisions(...args);
    },
  };
});

const { parts } = standinModel();

function rig() {
  const held = new Map<string, string>();
  const tab: KeyValue = { getItem: (key) => held.get(key) ?? null, setItem: (key, value) => void held.set(key, value), removeItem: (key) => void held.delete(key) };
  const state = signal<{ mode: 'look' | 'build'; showing: number }>({ mode: 'look', showing: 0 });
  const plan = signal<GuidePlan | null>(compileGuide(handwritten(), parts, []));
  const shelf = draftShelf(memoryKv());
  let selected: string | null = null;
  let amount = 0;
  const writer = createWriter({
    engine: { selectPart: (id) => void (selected = id), selected: () => selected, explodeTo: (to) => void (amount = to), explodeState: () => ({ amount }) },
    session: { reload: () => Promise.resolve() },
    player: { start: (at = 0) => void (state.value = { mode: 'build', showing: at }), leave: () => void (state.value = { mode: 'look', showing: 0 }), state, plan },
    shelf,
    parts: () => parts,
    readers: () => Promise.resolve({ readers, missing: [], workbook: null }),
    save: () => true,
    tab,
    now: () => SEED.now,
  });
  return { writer, shelf };
}

const sheet = (title: string) => new TextEncoder().encode(`Title: ${title}\n\nStep,Instruction,Part number,Part name,Quantity\n1,Fit the fans,FAN-0218L4,Fan,6\n`);

describe('"Continue" when making the draft throws', () => {
  it('says one plain sentence, shows it with what stops "Continue", keeps nothing, and leaves the author on "What we found"', async () => {
    const { writer, shelf } = rig();
    await writer.setRoute(true);
    expect(await writer.takeFile(sheet('THROW'), 'steps.csv')).toBe(true);
    expect(writer.screen.peek()).toBe('found');
    expect(() => writer.continueFound()).not.toThrow();
    expect(writer.continueFound()).toBe(false);
    expect(writer.screen.peek()).toBe('found');
    expect(writer.draft.peek()).toBeNull();
    const sentence = 'The steps could not be made from this file: something in it is not as this page expects. Nothing was changed. Go back and choose the file again, or try another file.';
    expect(writer.hook.said().at(-1)).toBe(sentence);
    expect(writer.stopNotes().map((note) => [note.code, note.level, note.message])).toContainEqual(['DRAFT_NOT_MADE', 'stop', sentence]);
    expect(await shelf.list(parts.id)).toEqual([]);
    // The way back works, and another file goes through.
    writer.backFromFound();
    expect(writer.screen.peek()).toBe('start');
    expect(await writer.takeFile(sheet('4U server'), 'steps.csv')).toBe(true);
    expect(writer.continueFound()).toBe(true);
    expect(writer.screen.peek()).toBe('review');
    expect(writer.draft.peek()?.title).toBe('4U server');
  });

  it('"Read the file again": the draft is as it was, and the author is still on the screen that asked for the file', async () => {
    const { writer } = rig();
    await writer.setRoute(true);
    expect(await writer.takeFile(bytesOf(resolve(fixturesDir, 'steps-clean.csv')), 'steps-clean.csv')).toBe(true);
    expect(writer.continueFound()).toBe(true);
    await writer.hook.settled();
    const before = writer.draft.peek();
    writer.readAgain();
    expect(await writer.takeFile(sheet('THROW AGAIN'), 'steps-clean.csv')).toBe(true);
    expect(() => writer.continueFound()).not.toThrow();
    expect(writer.continueFound()).toBe(false);
    expect(writer.screen.peek()).toBe('found');
    expect(writer.again.peek()).toBe(true);
    expect(writer.draft.peek()).toBe(before);
    expect(writer.undoLabel.peek()).toBeNull();
    expect(writer.hook.said().at(-1)).toBe('This file could not be read into your draft: something in it is not as this page expects. Your draft is as it was.');
    // Back from there: the review, on the draft as it was.
    writer.backFromFound();
    expect(writer.screen.peek()).toBe('review');
    expect(writer.draft.peek()).toBe(before);
  });
});
