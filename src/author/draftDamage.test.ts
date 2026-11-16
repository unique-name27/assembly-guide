// A draft file that was cut short or edited by hand: either it is refused when it is opened, with
// the "damaged" sentence, or everything the page then does with it works. Never accepted first
// and broken later. (The run is the verifier's own: one value at a time, at every place of a real
// draft, is changed to each of twelve wrong things or taken out.)
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildGuide } from './build';
import type { DraftFile } from './draft';
import { draftRuns, draftText, readDraftFile } from './draftFile';
import { carryDecisions, draftFromGuide, recheckModel } from './fromGuide';
import { isReady, openQuestions, worthChecking } from './questions';
import { reduceDraft, type DraftAction } from './reduce';
import { applyAll, draftOfFixture, expectedDir, handwritten, jsonOf, SEED, sheetDraft, standinModel, typed } from './testkit';

const model = standinModel();
const { parts, kinds } = model;
type Obj = Record<string, unknown>;

const WRONG: unknown[] = [null, 0, -1, 1.5, '', 'x', [], {}, true, [null], { a: 1 }, 'DELETE'];
/** The four that find the most, for the longer runs (all twelve with M5_DEEP=1; this PC must not be worked hard for long). */
const WRONG_FEW: unknown[] = process.env.M5_DEEP === '1' ? WRONG : [null, 'x', [null], 'DELETE'];

/** Every place of a value, down to `deep` levels; of a list, its first three entries. `intake` is walked whole when `wholeIntake` is set. */
function placesOf(value: unknown, deep: number, wholeIntake: boolean): (string | number)[][] {
  const out: (string | number)[][] = [];
  const walk = (each: unknown, path: (string | number)[], depth: number): void => {
    if (depth > deep) return;
    if (path.length > 0) out.push(path);
    if (Array.isArray(each)) each.slice(0, 3).forEach((entry, at) => walk(entry, [...path, at], depth + 1));
    else if (typeof each === 'object' && each !== null) {
      for (const key of Object.keys(each as Obj).slice(0, 40)) if (wholeIntake || !(path[0] === 'intake' && depth > 2)) walk((each as Obj)[key], [...path, key], depth + 1);
    }
  };
  walk(value, [], 0);
  return out;
}

function changed(good: Obj, path: readonly (string | number)[], value: unknown): Obj {
  const copy = JSON.parse(JSON.stringify(good)) as Obj;
  let at: unknown = copy;
  for (const key of path.slice(0, -1)) at = (at as Obj)[key as string];
  const last = path[path.length - 1] as string;
  if (value === 'DELETE') {
    if (Array.isArray(at)) at.splice(Number(last), 1);
    else delete (at as Obj)[last];
  } else (at as Obj)[last] = value;
  return copy;
}

/** What the page does with a draft it was given. Each must work on a draft that was accepted. */
const LATER: [string, (draft: DraftFile) => void][] = [
  ['openQuestions', (draft) => void openQuestions(draft, parts, kinds)],
  ['buildGuide preview', (draft) => void buildGuide(draft, parts, 'preview')],
  ['buildGuide final', (draft) => void buildGuide(draft, parts, 'final')],
  ['isReady', (draft) => void isReady(draft, parts, kinds)],
  ['worthChecking', (draft) => void worthChecking(draft, parts, kinds)],
  ['draftText', (draft) => void draftText(draft)],
  ['reduce name', (draft) => void reduceDraft(draft, { type: 'name', row: draft.rows[0]?.key ?? 'x', name: 'Y' }, model)],
  ['reduce yes', (draft) => void reduceDraft(draft, { type: 'yes', row: draft.rows[1]?.key ?? 'x' }, model)],
  ['reduce put-back', (draft) => void reduceDraft(draft, { type: 'put-back', row: draft.rows[0]?.key ?? 'x' }, model)],
  ['reduce step-words', (draft) => void reduceDraft(draft, { type: 'step-words', step: draft.steps[0]?.id ?? 'x', field: 'title', value: 'Z' }, model)],
  ['reduce confirm-step', (draft) => void reduceDraft(draft, { type: 'confirm-step', step: draft.steps[0]?.id ?? 'x', value: true }, model)],
  ['reduce rest-fitted', (draft) => void reduceDraft(draft, { type: 'rest-fitted' }, model)],
];

function mutationRun(good: Obj, deep: number, wholeIntake: boolean, wrong: readonly unknown[] = WRONG): { tries: number; refused: number; accepted: number; sentences: Set<string>; threw: string[] } {
  const threw: string[] = [];
  const sentences = new Set<string>();
  let tries = 0;
  let refused = 0;
  let accepted = 0;
  for (const path of placesOf(good, deep, wholeIntake)) {
    for (const value of wrong) {
      tries += 1;
      const where = `${path.join('.')} = ${JSON.stringify(value)}`;
      let read: ReturnType<typeof readDraftFile>;
      try {
        read = readDraftFile(changed(good, path, value), parts);
      } catch (error) {
        threw.push(`readDraftFile threw at ${where}: ${String(error).slice(0, 100)}`);
        continue;
      }
      if (!read.ok) {
        refused += 1;
        for (const problem of read.problems) sentences.add(problem);
        continue;
      }
      accepted += 1;
      for (const [name, run] of LATER) {
        try {
          run(read.draft);
        } catch (error) {
          threw.push(`${name} threw on an accepted draft with ${where}: ${String(error).slice(0, 100)}`);
        }
      }
    }
  }
  return { tries, refused, accepted, sentences, threw };
}

describe('a damaged draft file', () => {
  it('the verifier\'s run on a half-decided step spreadsheet: no accepted draft makes a later function throw', async () => {
    const { draft } = await draftOfFixture('steps-clean.xlsx');
    const done = applyAll(draft, (jsonOf(resolve(expectedDir, 'steps-clean.decisions.json')) as DraftAction[]).slice(0, 8), model);
    const good = JSON.parse(draftText(done)) as Obj;
    expect(readDraftFile(good, parts).ok).toBe(true);
    const run = mutationRun(good, 6, false);
    console.log(`draft damage, steps-clean: ${run.tries} tries, refused ${run.refused}, accepted ${run.accepted}, later throws ${run.threw.length}`);
    expect(run.threw).toEqual([]);
    expect(run.tries).toBeGreaterThan(5000);
    // Every refusal is the "damaged" sentence (or says it is no draft of this page, of another model, or of a newer page).
    for (const sentence of run.sentences) expect(sentence).toMatch(/^This draft file is damaged, so it cannot be opened|^This is not a draft or a guide made by this page\.$|^This draft is for "|^This draft was made by a newer version of this page\.$/);
    // What is accepted is what does no harm: a number or a word in place of another, a list made shorter.
    expect(run.accepted).toBeGreaterThan(200);
  }, 120000);

  it('the same with what was read from the file walked all the way down, and on a parts list and a procedure', async () => {
    for (const [file, name, upTo, deep] of [
      ['steps-messy.xlsx', 'steps-messy', 6, 8],
      ['bom-messy.csv', 'bom-messy', 12, 5],
      ['procedure-messy.docx', 'procedure-messy', 5, 5],
    ] as const) {
      const { draft } = await draftOfFixture(file);
      const done = applyAll(draft, (jsonOf(resolve(expectedDir, `${name}.decisions.json`)) as DraftAction[]).slice(0, upTo), model);
      const good = JSON.parse(draftText(done)) as Obj;
      // (A smaller draft, so that the run stays short: the first rows and steps are the ones that are walked.)
      const run = mutationRun(good, deep, true, WRONG_FEW);
      console.log(`draft damage, ${name}: ${run.tries} tries, refused ${run.refused}, accepted ${run.accepted}, later throws ${run.threw.length}`);
      expect(run.threw, name).toEqual([]);
    }
  }, 300000);

  it.each([
    ['about.intro', (value: Obj) => ((value.about as Obj).intro = null), 'what it says about the guide cannot be read'],
    ['intake.lines', (value: Obj) => ((value.intake as Obj).lines = [null]), 'what was read from the file cannot be read'],
    ['intake.notes', (value: Obj) => ((value.intake as Obj).notes = [null]), 'what was read from the file cannot be read'],
    ['rows[0].pn', (value: Obj) => (((value.rows as Obj[])[0] as Obj).pn = -1), 'one of its rows cannot be read'],
    ['rows[0].use.pieces', (value: Obj) => ((((value.rows as Obj[])[0] as Obj).use as Obj).pieces = [null]), 'one of its rows cannot be read'],
    ['rows[0].said.qty', (value: Obj) => ((((value.rows as Obj[])[0] as Obj).said as Obj).qty = 'six'), 'one of its rows cannot be read'],
    ['steps[0].torque', (value: Obj) => (((value.steps as Obj[])[0] as Obj).torque = [{ value: '0.6', unit: 'Nm', row: null, at: null }]), 'one of its steps cannot be read'],
    ['steps[0].origin', (value: Obj) => (((value.steps as Obj[])[0] as Obj).origin = 'me'), 'one of its steps cannot be read'],
    ['aliases', (value: Obj) => (value.aliases = [{ said: 'lid' }]), 'one of the names it remembers cannot be read'],
    ['answered', (value: Obj) => (value.answered = { 'NOTE_CHECK|n:1': true }), 'a part of it cannot be read'],
  ])('the cases the verifier named are each refused with the "damaged" sentence: %s', (_where, spoil, why) => {
    const good = JSON.parse(draftText(sheetDraft([[1, 'Fit the fans', 'FAN-0218L4', 'Fan', 6]]))) as Obj;
    expect(readDraftFile(good, parts).ok).toBe(true);
    spoil(good);
    expect(readDraftFile(good, parts)).toEqual({ ok: false, problems: [`This draft file is damaged, so it cannot be opened: ${why}.`] });
  });

  it('a draft whose parts are each of the right kind but do not fit together is refused by the trial run, not accepted', () => {
    const good = sheetDraft([[1, 'Fit the fans', 'FAN-0218L4', 'Fan', 6]]);
    expect(draftRuns(good, parts)).toBe(true);
    // (A getter that throws stands in for whatever a later version of a function may trip over.)
    const trap = { ...good, rows: good.rows.map((row) => Object.defineProperty({ ...row }, 'name', { get: () => { throw new Error('broken'); }, enumerable: true })) } as DraftFile;
    expect(draftRuns(trap, parts)).toBe(false);
  });

  it('a draft the tool itself saved is never refused: every fixture, before and after its decisions', async () => {
    for (const [file, name] of [
      ['steps-clean.xlsx', 'steps-clean'],
      ['steps-clean.csv', 'steps-clean.csv'],
      ['steps-messy.xlsx', 'steps-messy'],
      ['bom-clean.xlsx', 'bom-clean'],
      ['bom-messy.csv', 'bom-messy'],
      ['procedure-clean.docx', 'procedure-clean'],
      ['procedure-messy.docx', 'procedure-messy'],
      ['procedure-messy.txt', 'procedure-messy.txt'],
    ] as const) {
      const { draft } = await draftOfFixture(file);
      const decisions = jsonOf(resolve(expectedDir, `${name}.decisions.json`)) as DraftAction[];
      for (const upTo of [0, Math.floor(decisions.length / 2), decisions.length]) {
        const now = applyAll(draft, decisions.slice(0, upTo), model);
        const read = readDraftFile(JSON.parse(draftText(now)), parts);
        expect(read.ok ? 'read' : read.problems.join(' '), `${name} after ${upTo} decisions`).toBe('read');
      }
    }
  });

  it('nor is a draft made from a finished guide, one whose file was read again, one whose model was converted again, or one with rows split off', async () => {
    const reads = (draft: DraftFile, what: string) => {
      const read = readDraftFile(JSON.parse(draftText(draft)), parts);
      expect(read.ok ? 'read' : read.problems.join(' '), what).toBe('read');
      if (read.ok) expect(read.draft, what).toEqual(JSON.parse(JSON.stringify(draft)));
    };
    reads(draftFromGuide(handwritten(), parts, SEED), 'a finished guide opened as a draft');
    const { draft, intake } = await draftOfFixture('steps-clean.csv');
    const decided = applyAll(draft, jsonOf(resolve(expectedDir, 'steps-clean.csv.decisions.json')) as DraftAction[], model);
    const fewer = { ...intake, lines: intake.lines.filter((line) => line.name?.value !== 'Rack rail') };
    reads(carryDecisions(decided, fewer, parts).draft, 'the file read again with a row gone');
    const sheet = sheetDraft([
      [1, 'Fit the fans', 'FAN-0218L4', 'Fan', 6],
      [2, 'Fit the heatsinks', 'SNK-P0088AP4', 'Heatsink', 3],
    ]);
    reads(recheckModel(sheet, { ...parts, source: { ...parts.source, sha256: 'converted-again' }, parts: parts.parts.filter((part) => part.inst !== 'fan-5') }).draft, 'the model converted again');
    reads(applyAll(sheet, [{ type: 'rest-no-shape', row: typed(2) }], model), 'a row split off another');
  });
});
