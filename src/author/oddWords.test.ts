// A word such as "constructor", "toString", "valueOf" or "__proto__" is a member every plain
// object is born with. Looked up in a plain table, such a word is "found" though nobody listed it:
// a part named "Constructor plate" threw, and a Quantity cell "constructor" counted as read.
// Here each of those words stands in every place a word of the author's file is looked up, and
// the file goes all the way: read, made into a draft, asked about, built, saved as text, re-read.
import { describe, expect, it } from 'vitest';
import { htmlToBlocks } from '../ingest/blocks';
import { kindsOf } from '../ingest/kinds';
import { NAME_LEXICON, NAME_PHRASES, NUMBER_WORDS, SIGNAL_WORDS, SKIP_ROW_WORDS, SLOT_WORDS } from '../ingest/lexicon';
import { vocabularyOf } from '../ingest/match';
import { nameWords } from '../ingest/names';
import { suggestOrder } from '../ingest/order';
import { findMentions, findSide, readProcedure } from '../ingest/procedure';
import { readInstructions } from '../ingest/read';
import { readStepCell, skipReason, takeAbout } from '../ingest/stepSheet';
import { isBornWith, ownOf, wordTable } from '../ingest/table';
import { calloutAt, parseQty, parseSide } from '../ingest/values';
import type { Intake } from '../ingest/intake';
import type { PartsFile } from '../schema/parts';
import { buildGuide } from './build';
import { newDraft, type DraftFile } from './draft';
import { draftRuns, draftText, readDraftFile } from './draftFile';
import { carryDecisions, recheckModel } from './fromGuide';
import { aliasOffer, isReady, openQuestions, worthChecking } from './questions';
import { reduceDraft } from './reduce';
import { bindingKeyFor, stepIdFor, uniqueKey, wordKeyFor } from './slug';
import { readers, SEED, standinModel } from './testkit';

const WORDS = ['constructor', 'toString', 'valueOf', '__proto__', 'hasOwnProperty', 'Constructor', 'constructors', 'tostring', '__defineGetter__', 'isPrototypeOf'];
const { parts, kinds } = standinModel();
const vocabulary = vocabularyOf(kinds);
const bytes = (text: string) => new TextEncoder().encode(text);

async function intakeOf(text: string, name: string): Promise<Intake> {
  const result = await readInstructions(bytes(text), name, readers, { vocabulary });
  if (result.state !== 'read') throw new Error(`${name} was refused: ${result.note.message}`);
  return result.intake;
}

/** Everything the page does with a file after it was read. Throws if any of it throws; gives the draft's text. */
function allTheWay(intake: Intake, model: PartsFile = parts): { draft: DraftFile; text: string } {
  const modelKinds = model === parts ? kinds : kindsOf(model);
  let draft = newDraft(intake, model, { ...SEED, name: 'typed' });
  const questions = openQuestions(draft, model, modelKinds);
  expect(Array.isArray(questions)).toBe(true);
  isReady(draft, model, modelKinds);
  buildGuide(draft, model, 'preview');
  buildGuide(draft, model, 'final');
  worthChecking(draft, model, modelKinds);
  for (const row of draft.rows) aliasOffer(draft, row.key, modelKinds);
  // A row matched by hand and remembered, then every row named by the word and remembered.
  const first = draft.rows[0];
  if (first) {
    const top = modelKinds[0];
    if (top) draft = reduceDraft(draft, { type: 'bind', row: first.key, kind: top.id }, { parts: model, kinds: modelKinds }).draft;
    aliasOffer(draft, first.key, modelKinds);
    draft = reduceDraft(draft, { type: 'alias', row: first.key, remember: true }, { parts: model, kinds: modelKinds }).draft;
  }
  openQuestions(draft, model, modelKinds);
  recheckModel(draft, { ...model, source: { ...model.source, sha256: 'another' } });
  const carried = carryDecisions(draft, intake, model);
  openQuestions(carried.draft, model, modelKinds);
  expect(draftRuns(draft, model)).toBe(true);
  const text = draftText(draft);
  // The text opens again as the same draft.
  const again = readDraftFile(JSON.parse(text) as unknown, model);
  expect(again.ok, again.ok ? '' : again.problems.join(' ')).toBe(true);
  return { draft, text };
}

/** Nothing a table was born with has leaked into what is kept. */
function clean(text: string): void {
  expect(text).not.toContain('[native code]');
  expect(text).not.toMatch(/function\s*\w*\s*\(/);
}

describe('the word tables answer only for the words that are in them', () => {
  it('a table made by wordTable has no member it was born with', () => {
    const table = wordTable({ one: 1 });
    for (const word of WORDS) expect(table[word], word).toBeUndefined();
    expect(table.one).toBe(1);
    expect(Object.keys(table)).toEqual(['one']);
    expect(ownOf({ a: 1 } as Record<string, number>, 'constructor')).toBeUndefined();
    expect(ownOf({ a: 1 } as Record<string, number>, 'a')).toBe(1);
    expect(isBornWith('constructor')).toBe(true);
    expect(isBornWith('lid')).toBe(false);
  });

  it('every list the readers look a word up in is such a table', () => {
    for (const table of [NAME_LEXICON, NAME_PHRASES, NUMBER_WORDS, SIGNAL_WORDS, SKIP_ROW_WORDS, SLOT_WORDS] as Readonly<Record<string, unknown>>[]) {
      for (const word of WORDS) expect(table[word], word).toBeUndefined();
      for (const word of WORDS) expect(table[`${word} ${word}`], word).toBeUndefined();
    }
  });

  for (const word of WORDS) {
    it(`"${word}" is not a number, a side, a field, a signal word, a step word or a reason to skip a row`, () => {
      expect(parseQty(word).ok, 'quantity').toBe(false);
      expect(parseQty(`${word} (4)`).ok).toBe(false);
      expect(parseQty(`4 (${word})`).ok).toBe(false);
      expect(parseQty(`${word} pcs`).ok).toBe(false);
      expect(parseSide(word), 'side').toBeNull();
      expect(parseSide(`from the ${word}`)).toBeNull();
      const about: Intake['about'] = { tools: [] };
      expect(takeAbout(about, word, 'A value', { place: 'row 1', text: '' }, 'meta.preamble')).toBe(false);
      expect(about).toEqual({ tools: [] });
      expect(calloutAt(`${word}: mind the edge`, [])).toBeNull();
      expect(skipReason(word)).toBeNull();
      expect(readStepCell(word)).toEqual({ kind: 'step', label: word, number: null });
      expect(findSide(`Slide it in from the ${word}.`)).toBeNull();
    });

    it(`"${word}" in a name is a word like any other`, () => {
      const got = nameWords(`${word} plate`);
      expect(got.every((each) => typeof each === 'string')).toBe(true);
      expect(got).toContain('plate');
      expect(nameWords(word).every((each) => typeof each === 'string')).toBe(true);
      expect(nameWords(`${word} ${word}`).every((each) => typeof each === 'string')).toBe(true);
      expect(() => findMentions(`Install ${word} screws. Fit the ${word} bracket. Secure with ${word} (9) screws.`)).not.toThrow();
      for (const mention of findMentions(`Install ${word} screws.`)) expect(typeof (mention.qty?.value ?? 0)).toBe('number');
    });

    it(`"${word}" is never the key of a name, a step, a tool or a warning`, () => {
      for (const key of [uniqueKey(word, []), bindingKeyFor(word, []), stepIdFor(word, [], 1), wordKeyFor(word, [], 'tool')]) {
        expect(isBornWith(key), key).toBe(false);
        expect(key).not.toBe('');
      }
    });
  }

  it('an entity that is not one stays as it was written', () => {
    const blocks = htmlToBlocks('<p>Fit the &constructor; plate &amp; the &toString; lid.</p>');
    expect(blocks.map((block) => ('text' in block ? block.text : ''))).toEqual(['Fit the &constructor; plate & the &toString; lid.']);
  });

  it('the suggested order of a parts list does not find a place for such a word', () => {
    const draft = newDraft({ v: 1, input: 'bom', file: { name: 'typed.csv', type: 'csv' }, about: { tools: [] }, steps: [], lines: [], notes: [] }, parts, { ...SEED, name: 'typed' });
    expect(() => suggestOrder(draft.rows, kinds)).not.toThrow();
  });
});

describe('a file with such a word in it goes all the way through', () => {
  const HEAD = 'Step,Section,Instruction,Details,Part number,Part name,Quantity,Found in,Tool,Torque,Warning,Check,Comes in from,Name in the CAD file,Not in the 3D model';
  for (const word of WORDS) {
    it(`a step spreadsheet with "${word}" in every cell of a row, in a heading and in the lines above the headings`, async () => {
      const text = [
        `${word}: 5`,
        `Title: ${word}`,
        '',
        `${HEAD},${word}`,
        `1,${word},Fit the ${word} plate,Follow the ${word} manual.,,${word} plate,1,${word},${word},,${word}: mind the edge,${word},${word},,,${word}`,
        `,,,,${word},${word},${word},,,,,,,${word},${word},`,
        `${word},,${word},,,Top lid,${word},,,,,,,,,`,
        `3,,Close the lid,,,${word},2,,${word} screwdriver,0.6 Nm,${word},,,,,`,
        `${word},${word},${word},${word},${word},${word},${word},${word},${word},${word},${word},${word},${word},${word},${word},${word}`,
      ].join('\n');
      const intake = await intakeOf(text, 'typed.csv');
      expect(intake.input).toBe('steps');
      // A Quantity cell that says the word is not a number, and the author is told.
      expect(intake.lines.every((line) => line.qty === undefined || typeof line.qty.value === 'number')).toBe(true);
      expect(intake.notes.some((note) => note.code === 'QTY_UNREADABLE' && note.message.includes(word))).toBe(true);
      expect(intake.notes.some((note) => note.code === 'SIDE_UNREADABLE' && note.message.includes(word))).toBe(true);
      expect(intake.lines.every((line) => line.from === undefined || typeof line.from.value === 'string')).toBe(true);
      // The word above the headings is not a field of "About this guide".
      expect(intake.about.title?.value).toBe(word);
      expect(Object.keys(intake.about).sort()).toEqual(['title', 'tools']);
      const { draft, text: saved } = allTheWay(intake);
      clean(saved);
      expect(draft.rows.some((row) => row.name === `${word} plate`)).toBe(true);
      for (const row of draft.rows) expect(isBornWith(row.bindingKey), row.bindingKey).toBe(false);
      for (const key of [...Object.keys(draft.tools), ...Object.keys(draft.callouts), ...draft.steps.map((step) => step.id)]) expect(isBornWith(key), key).toBe(false);
    });

    it(`a parts list with "${word}" as a description, a number and a quantity`, async () => {
      const text = ['Item,Part number,Description,Qty', `1,,${word} kit,1`, `2,${word},${word},2`, `3,,Top lid,${word}`, `${word},,Mainboard,1`].join('\n');
      const intake = await intakeOf(text, 'typed.csv');
      expect(intake.input).toBe('bom');
      const { text: saved } = allTheWay(intake);
      clean(saved);
    });

    it(`pasted text with "${word}" as a part, a count, a tool, a heading, a cable end and in plain sentences`, () => {
      const text = [
        `${word}`,
        '',
        `${word}: 50 minutes`,
        '',
        'Tools',
        '',
        `- ${word} screwdriver`,
        '',
        `1. Fit the ${word} bracket to the chassis. Follow the ${word}'s manual. Use a ${word} wrench.`,
        `2. Install ${word} screws. Secure with ${word} (9) M3 screws. Tighten to 0.6 Nm.`,
        `${word}: keep your fingers clear.`,
        `3. Connect the ${word} cable from ${word} on the mainboard to ${word} on the ${word}.`,
        `4. Slide in the eight drives from the ${word}. Push in the 16 ${word} modules.`,
        `Check: the ${word} is level.`,
      ].join('\n');
      const pasted = readProcedure(htmlToBlocks(text.split('\n').map((line) => `<p>${line}</p>`).join('')), { name: 'Pasted text', type: 'text' }, { vocabulary });
      expect(pasted.lines.every((line) => line.qty === undefined || typeof line.qty.value === 'number')).toBe(true);
      const { text: saved } = allTheWay(pasted);
      clean(saved);
    });

    it(`a model with "${word}" as a CAD name, a product name and a part number can be opened and matched against`, async () => {
      const changed: PartsFile = {
        ...parts,
        source: { ...parts.source, sha256: `model-with-${word}` },
        parts: parts.parts.map((part, at) => (at === 5 ? { ...part, name: word, pn: word } : at === 6 ? { ...part, name: `${word}-PLATE` } : part)),
      };
      const changedKinds = kindsOf(changed);
      expect(changedKinds.length).toBeGreaterThan(0);
      expect(vocabularyOf(changedKinds).pnKeys.every((key) => typeof key === 'string')).toBe(true);
      const result = await readInstructions(bytes(`Step,Instruction,Part number,Part name,Quantity,Name in the CAD file\n1,Fit it,${word},${word},1,\n2,Fit the plate,,${word} plate,1,${word}-PLATE\n`), 'typed.csv', readers, { vocabulary: vocabularyOf(changedKinds) });
      if (result.state !== 'read') throw new Error(result.note.message);
      const { text: saved } = allTheWay(result.intake, changed);
      clean(saved);
    });
  }

  it('a row renamed to "constructor" can be remembered, and the draft still runs', () => {
    const intake: Intake = {
      v: 1,
      input: 'steps',
      file: { name: 'typed.csv', type: 'csv' },
      about: { tools: [] },
      steps: [{ key: 's:csv!2', at: { place: 'row 2', text: '' }, label: '1', by: 'file', title: { value: 'Fit the lid', at: { place: 'row 2', text: '' }, rule: 'cell.title' }, details: [], tools: [], torque: [], callouts: [], checks: [], flags: [] }],
      lines: [{ key: 'r:csv!2', step: 's:csv!2', at: { place: 'row 2', text: '' }, name: { value: 'Something', at: { place: 'row 2', text: '' }, rule: 'cell.name' } }],
      notes: [],
    };
    let draft = newDraft(intake, parts, { ...SEED, name: 'typed' });
    const key = draft.rows[0]?.key ?? '';
    const lid = kinds.find((kind) => kind.cad === 'TOP-LID') ?? kinds[0];
    for (const word of WORDS) {
      draft = reduceDraft(draft, { type: 'name', row: key, name: word }, { parts, kinds }).draft;
      draft = reduceDraft(draft, { type: 'bind', row: key, kind: lid?.id ?? '' }, { parts, kinds }).draft;
      expect(() => aliasOffer(draft, key, kinds)).not.toThrow();
      draft = reduceDraft(draft, { type: 'alias', row: key, remember: true }, { parts, kinds }).draft;
      expect(() => recheckModel(draft, { ...parts, source: { ...parts.source, sha256: 'another' } })).not.toThrow();
      expect(() => carryDecisions(draft, intake, parts)).not.toThrow();
      expect(draftRuns(draft, parts)).toBe(true);
    }
    clean(draftText(draft));
  });
});
