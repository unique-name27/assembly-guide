// A draft and a finished guide as files.
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkGuide } from '../guide/check';
import type { GuideFile } from '../schema/guide';
import { buildGuide } from './build';
import type { DraftFile } from './draft';
import { draftText, fileNameFor, guideText, OPENED_GUIDE, readDraftFile } from './draftFile';
import { isReady } from './questions';
import type { DraftAction } from './reduce';
import { applyAll, draftOfFixture, expectedDir, handwritten, jsonOf, sheetDraft, standinModel } from './testkit';

const model = standinModel();
const { parts, kinds } = model;

describe('draftText and readDraftFile', () => {
  it('a draft saved as text and read back is the same draft, at any point of the work', async () => {
    const { draft } = await draftOfFixture('steps-messy.xlsx');
    const decisions = jsonOf(resolve(expectedDir, 'steps-messy.decisions.json')) as DraftAction[];
    for (const upTo of [0, 5, decisions.length]) {
      const now = applyAll(draft, decisions.slice(0, upTo), model);
      const text = draftText(now);
      const read = readDraftFile(JSON.parse(text), parts);
      expect(read.ok && read.was).toBe('draft');
      if (!read.ok) throw new Error(read.problems.join(' '));
      expect(read.draft).toEqual(now);
      // Stable: the same draft is the same text, whatever order its keys were made in.
      expect(draftText(read.draft)).toBe(text);
      expect(isReady(read.draft, parts, kinds).ready).toBe(upTo === decisions.length);
    }
  });

  it('a draft file is not a guide: it has "kind" and no "v", and the viewer\'s checker says so', () => {
    const draft = sheetDraft([[1, 'Fit the fans', 'FAN-0218L4', 'Fan', 6]]);
    const value = JSON.parse(draftText(draft)) as Record<string, unknown>;
    expect(value.kind).toBe('assembly-guide-draft');
    expect(value.draftV).toBe(1);
    expect('v' in value).toBe(false);
    expect(checkGuide(value, parts)).toEqual([{ code: 'GUIDE_IS_DRAFT', level: 'fail', message: 'This file is a draft, not finished instructions. Open it in "Write the steps" to finish it.' }]);
  });

  it('a finished guide opens with every row done, and builds the same guide', () => {
    const hand = handwritten();
    const read = readDraftFile(hand, parts);
    expect(read.ok && read.was).toBe('guide');
    if (!read.ok) throw new Error(read.problems.join(' '));
    expect(buildGuide(read.draft, parts, 'final').guide).toEqual(hand);
    expect(isReady(read.draft, parts, kinds).ready).toBe(true);
    expect(OPENED_GUIDE).toBe('This is a finished guide. It opens here with every row done, so you can change it.');
    // The same through text, as the page reads a file.
    const made = jsonOf(resolve(expectedDir, 'bom-messy.guide.json')) as GuideFile;
    const again = readDraftFile(JSON.parse(guideText(made)), parts);
    if (!again.ok) throw new Error(again.problems.join(' '));
    expect(buildGuide(again.draft, parts, 'final').guide).toEqual(made);
  });

  it('a draft or a guide for another model is refused, naming both', () => {
    const draft = sheetDraft([[1, 'Fit the fans', 'FAN-0218L4', 'Fan', 6]]);
    const other: DraftFile = { ...draft, for: { ...draft.for, guideId: 'rack-9' } };
    expect(readDraftFile(JSON.parse(draftText(other)), parts)).toEqual({ ok: false, problems: ['This draft is for "rack-9". This model is "standin-4u". Open that model first.'] });
    expect(readDraftFile({ ...handwritten(), id: 'rack-9' }, parts)).toEqual({ ok: false, problems: ['This guide is for "rack-9". This model is "standin-4u". Open that model first.'] });
  });

  it('a draft from a newer version of this page is refused', () => {
    const draft = sheetDraft([[1, 'Fit the fans', 'FAN-0218L4', 'Fan', 6]]);
    expect(readDraftFile({ ...draft, draftV: 2 }, parts)).toEqual({ ok: false, problems: ['This draft was made by a newer version of this page.'] });
  });

  it('a guide that does not pass the viewer\'s check is refused with the checker\'s own sentences', () => {
    const broken = JSON.parse(JSON.stringify(handwritten())) as GuideFile;
    broken.steps[0]?.items.push({ use: 'no-such-name' });
    const read = readDraftFile(broken, parts);
    expect(read.ok).toBe(false);
    if (read.ok) return;
    expect(read.problems[0]).toBe('This guide file cannot be opened here, because it does not pass the check a guide must pass:');
    expect(read.problems[1]).toContain('"no-such-name"');
  });

  it.each([
    ['nothing', null],
    ['a number', 7],
    ['text', 'a draft'],
    ['a list', []],
    ['an empty object', {}],
    ['a guide with no steps', { v: 1, id: 'standin-4u' }],
    ['something with a kind of its own', { kind: 'something-else', draftV: 1 }],
    ['a draft version that is not a number', { kind: 'assembly-guide-draft', draftV: 'one' }],
  ])('%s is not a draft or a guide, said in one sentence and never thrown', (_what, value) => {
    expect(readDraftFile(value, parts)).toEqual({ ok: false, problems: ['This is not a draft or a guide made by this page.'] });
  });

  it('a draft with a part of it missing or of the wrong kind gives a sentence, whatever is wrong', () => {
    const draft = JSON.parse(draftText(sheetDraft([[1, 'Fit the fans', 'FAN-0218L4', 'Fan', 6]]))) as Record<string, unknown>;
    expect(readDraftFile(draft, parts).ok).toBe(true);
    const spoil = (change: (value: Record<string, unknown>) => void): string[] => {
      const copy = JSON.parse(JSON.stringify(draft)) as Record<string, unknown>;
      change(copy);
      const read = readDraftFile(copy, parts);
      return read.ok ? ['(it was read)'] : read.problems;
    };
    const cases: [(value: Record<string, unknown>) => void, string][] = [
      [(value) => delete value.rows, 'its rows or steps are missing'],
      [(value) => (value.rows = 'none'), 'its rows or steps are missing'],
      [(value) => (value.steps = {}), 'its rows or steps are missing'],
      [(value) => (value.fitted = [1, 2]), 'its rows or steps are missing'],
      [(value) => delete value.for, 'it does not say which model it is for'],
      [(value) => (value.for = { guideId: 7 }), 'it does not say which model it is for'],
      [(value) => delete value.title, 'its name, title or date is missing'],
      [(value) => (value.rev = 'three'), 'its revision number is missing'],
      [(value) => (value.intake = 'a file'), 'what was read from the file is missing'],
      [(value) => (value.tools = null), 'a part of it is missing'],
      [(value) => delete value.restFitted, 'a part of it is missing'],
      [(value) => ((value.rows as unknown[])[0] = 'a row'), 'one of its rows cannot be read'],
      [(value) => (((value.rows as Record<string, unknown>[])[0] ?? {}).use = { as: 'parts' }), 'one of its rows cannot be read'],
      [(value) => (((value.rows as Record<string, unknown>[])[0] ?? {}).match = null), 'one of its rows cannot be read'],
      [(value) => (value.rows as unknown[]).push((value.rows as unknown[])[0]), 'two of its rows have the same key'],
      [(value) => (((value.steps as Record<string, unknown>[])[0] ?? {}).rows = 'r:1'), 'one of its steps cannot be read'],
      [(value) => (value.steps as unknown[]).push((value.steps as unknown[])[0]), 'two of its steps have the same name'],
      [(value) => ((value.tools as Record<string, unknown>).broken = 'a tool'), 'one of its tools cannot be read'],
      [(value) => ((value.callouts as Record<string, unknown>).broken = { level: 'warning' }), 'one of its warnings cannot be read'],
    ];
    for (const [change, why] of cases) expect(spoil(change)).toEqual([`This draft file is damaged, so it cannot be opened: ${why}.`]);
  });
});

describe('file names and the guide\'s text', () => {
  it('names the files after the model and the day', () => {
    expect(fileNameFor('draft', 'standin-4u', '2026-11-14')).toBe('standin-4u.draft.json');
    expect(fileNameFor('guide', 'standin-4u', '2026-11-14T10:22:00.000Z')).toBe('standin-4u.guide.2026-11-14.json');
    expect(fileNameFor('guide', 'a/b c', '2026-11-14')).toBe('a-b-c.guide.2026-11-14.json');
  });

  it('a finished guide is laid out as a hand-written one, and reads back as itself', () => {
    const hand = handwritten();
    const text = guideText(hand);
    expect(text.endsWith('}\n')).toBe(true);
    expect(text).toContain('\n  "title": "4U GPU server",\n');
    expect(JSON.parse(text)).toEqual(hand);
  });
});
