// The milestone's acceptance, without a page: each generated instruction file of the stand-in is
// read, asks exactly the questions written down for it, takes the decisions written down for it,
// is ready, and builds its own expected guide, which must satisfy its oracle.
//
// The three files per input are in fixtures/standin-4u/instructions/expected/:
//   <name>.questions.json   written by the code once (`npm run fixtures:expected`) and read by a person;
//                           the sentences each seeded error must produce are typed by hand below.
//   <name>.decisions.json   what an author presses: the script of fixtureDecisions.ts, as actions.
//   <name>.guide.json       the guide it then builds.
// Run with no remembered names (no aliases).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { checkGuide } from '../guide/check';
import { compileGuide } from '../guide/compile';
import type { Binding, GuideFile } from '../schema/guide';
import { buildGuide } from './build';
import { draftText } from './draftFile';
import { Author, SCRIPTS } from './fixtureDecisions';
import { reviewOpen } from './publishGuard';
import { isReady, openQuestions, worthChecking } from './questions';
import type { DraftAction } from './reduce';
import { applyAll, bytesOf, comparable, draftOfFixture, expectedDir, fixturesDir, handwritten, jsonOf, standinModel, withoutNotes } from './testkit';

const WRITE = process.env.M5_WRITE_EXPECTED === '1';
const TODAY = '2026-11-14';
const model = standinModel();
const { parts, kinds } = model;
const hand = handwritten();

const INPUTS = [
  { name: 'steps-clean', file: 'steps-clean.xlsx' },
  { name: 'steps-clean.csv', file: 'steps-clean.csv' },
  { name: 'steps-messy', file: 'steps-messy.xlsx' },
  { name: 'bom-clean', file: 'bom-clean.xlsx' },
  { name: 'bom-messy', file: 'bom-messy.csv' },
  { name: 'procedure-clean', file: 'procedure-clean.docx' },
  { name: 'procedure-messy', file: 'procedure-messy.docx' },
  { name: 'procedure-messy.txt', file: 'procedure-messy.txt' },
] as const;
type Name = (typeof INPUTS)[number]['name'];

/** The sentences each seeded error must produce, typed by hand from the specification. */
const NEAR_MEMORY = 'Part number M321R8GA0BB0-CQKZI is not in the model. M321R8GA0BB0-CQKZJ is, and one character is different. It may be the same part with a typing slip, or another part.';
const SEEDED: Readonly<Record<Name, readonly { code: string; message?: string; about?: string }[]>> = {
  'steps-clean': [],
  'steps-clean.csv': [],
  'steps-messy': [
    { code: 'ROW_PN_NEAR', message: NEAR_MEMORY },
    { code: 'ROW_QTY_DIFFERS', message: 'Your file says 8. In the model, 9 of these hold down the mainboard.' },
    { code: 'ROW_PN_NAME_DISAGREE', message: 'The part number SNK-P0088AP4 belongs to the heatsinks in the model, but the name "Processor" fits PK8071305072902_CPU.' },
  ],
  'bom-clean': [],
  'bom-messy': [
    { code: 'ROW_PN_NEAR', message: 'Part number MCP-21O-41808-0B is not in the model. MCP-210-41808-0B is, and differs only by a letter O where the model has a zero. It may be the same part with a typing slip, or another part.' },
    { code: 'ROW_QTY_DIFFERS', message: 'Your file says 12. The model has 16 of these.' },
    { code: 'ROW_PN_NEAR', about: 'MS-0306-ZN' },
    { code: 'ROW_NO_MATCH', about: 'MS-0408-ZN' },
    // (The specification expected ROW_NO_MATCH on the rail kit. By its own score rule "Rail kit" scores 61 in 100 on
    // RAIL-BRACKET, so the row is asked with that candidate shown. Its number is not in the model, so it can never be accepted.)
    { code: 'ROW_PN_NOT_FOUND', about: 'MCP-290-00053-0N' },
    { code: 'ROW_NO_MATCH', about: 'Power cord' },
    { code: 'ROW_QTY_MISSING', about: 'Fan' },
    { code: 'ROW_PN_NOT_FOUND', about: 'CBL-PWEX-1136' },
  ],
  'procedure-clean': [],
  'procedure-messy': [
    { code: 'ROW_PN_NEAR', message: NEAR_MEMORY },
    { code: 'ROW_QTY_DIFFERS', message: 'Your file says 12. The model has 16 of these.' },
    { code: 'ROW_VALUE', message: '"nine (8)" gives two quantities. Type the right one.' },
    { code: 'STEP_TORQUE' },
    { code: 'STEP_REFERS' },
    { code: 'CALLOUT_PLACED' },
  ],
  'procedure-messy.txt': [
    { code: 'ROW_PN_NEAR', message: NEAR_MEMORY },
    { code: 'ROW_QTY_DIFFERS', message: 'Your file says 12. The model has 16 of these.' },
    { code: 'ROW_VALUE', message: '"nine (8)" gives two quantities. Type the right one.' },
    { code: 'STEP_TORQUE' },
    { code: 'STEP_REFERS' },
    { code: 'CALLOUT_PLACED' },
  ],
};

const file = (name: string, what: 'questions' | 'decisions' | 'guide'): string => resolve(expectedDir, `${name}.${what}.json`);
const pretty = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;
const asked = (draft: Parameters<typeof openQuestions>[0]) => openQuestions(draft, parts, kinds).map((question) => ({ code: question.code, ...(question.step !== undefined ? { step: question.step } : {}), ...(question.row !== undefined ? { row: question.row } : {}), message: question.message }));

/** Runs one input through: its questions, its decisions, its guide. In write mode the three files are written first. */
async function through(name: Name, fileName: string) {
  const { draft, intake } = await draftOfFixture(fileName);
  const questions = asked(draft);
  if (WRITE) {
    mkdirSync(expectedDir, { recursive: true });
    writeFileSync(file(name, 'questions'), pretty(questions));
    const script = SCRIPTS[name];
    if (!script) throw new Error(`No script for ${name}`);
    const author = new Author(draft, model);
    script(author);
    writeFileSync(file(name, 'decisions'), pretty(author.actions));
    const state = isReady(author.draft, parts, kinds);
    if (!state.ready) process.stdout.write(`\n${name} is NOT ready:\n${state.open.map((each) => `  ${each.code} ${each.row ?? each.step ?? ''}: ${each.message}`).join('\n')}\n${state.faults.map((each) => `  FAULT ${each.code}: ${each.message}`).join('\n')}\n`);
    writeFileSync(file(name, 'guide'), pretty(buildGuide(author.draft, parts, 'final', { today: TODAY }).guide));
  }
  const decisions = jsonOf(file(name, 'decisions')) as DraftAction[];
  // Everything that is asked on the way: before any decision, and after each one.
  const everAsked = [...questions];
  let done = draft;
  for (const action of decisions) {
    done = applyAll(done, [action], model);
    for (const question of asked(done)) if (!everAsked.some((each) => each.code === question.code && each.row === question.row && each.message === question.message)) everAsked.push(question);
  }
  const built = buildGuide(done, parts, 'final', { today: TODAY }).guide;
  return { draft, intake, questions, everAsked, decisions, done, built };
}

const bindingByName = (guide: GuideFile, name: string, pn?: string): Binding[] => Object.entries(guide.bindings).filter(([key, binding]) => !key.startsWith('_') && binding.name === name && (pn === undefined || binding.pn === pn)).map(([, binding]) => binding);
const partSet = (binding: Binding): string => ('pieces' in binding ? JSON.stringify([...binding.pieces.flat()].sort()) : 'no shape');
const review = (value: unknown): Record<string, unknown> | undefined => (value as { _review?: Record<string, unknown> })._review;

describe.each(INPUTS)('$name', ({ name, file: fileName }) => {
  it.skipIf(WRITE ? SCRIPTS[name] === undefined : !existsSync(file(name, 'decisions')))('asks its questions, takes its decisions, is ready and builds its expected guide', async () => {
    const run = await through(name, fileName);
    // The questions before any decision.
    expect(run.questions).toEqual(jsonOf(file(name, 'questions')));
    for (const seeded of SEEDED[name]) {
      // (A row shows one question at a time: "12 where the model has 16" on a row whose number is also wrong shows once the number is answered.)
      const hit = run.everAsked.find((question) => {
        if (question.code !== seeded.code) return false;
        if (seeded.message !== undefined) return question.message === seeded.message;
        if (seeded.about === undefined) return true;
        const row = run.draft.rows.find((each) => each.key === question.row);
        return row !== undefined && (row.said.pn === seeded.about || (row.said.name ?? '').startsWith(seeded.about));
      });
      expect(hit, `${seeded.code} ${seeded.message ?? seeded.about ?? ''}`).toBeDefined();
    }
    // The decisions, then: nothing open, the checker has no failure, and the guide is the expected one.
    const state = isReady(run.done, parts, kinds);
    expect(state.open.map((question) => `${question.code}: ${question.message}`)).toEqual([]);
    expect(state.faults).toEqual([]);
    expect(state.ready).toBe(true);
    expect(run.built).toEqual(jsonOf(file(name, 'guide')));
    expect(checkGuide(run.built, parts).filter((problem) => problem.level === 'fail')).toEqual([]);
    // A finished guide passes the publish guard, and carries nothing of the file but places.
    expect(reviewOpen(run.built)).toEqual([]);
    expect(JSON.stringify(run.built)).not.toContain(fileName);
    // The draft can be saved as text and names no column the author did not map.
    expect(draftText(run.done).length).toBeGreaterThan(100);
  });
});

describe.runIf(WRITE)('writing', () => {
  it.each(INPUTS)('$name: its questions before any decision', async ({ name, file: fileName }) => {
    const { draft } = await draftOfFixture(fileName);
    mkdirSync(expectedDir, { recursive: true });
    writeFileSync(file(name, 'questions'), pretty(asked(draft)));
    expect(readFileSync(file(name, 'questions'), 'utf8').length).toBeGreaterThan(2);
  });
});

describe('steps-clean: the oracle is the hand-written guide', () => {
  it.skipIf(!existsSync(file('steps-clean', 'guide')))('the clean step spreadsheet gives the hand-written guide in everything a spreadsheet and the review can state', async () => {
    const { built } = await through('steps-clean', 'steps-clean.xlsx');
    expect(comparable(built, parts)).toEqual(comparable(hand, parts));
    // The same parts are fitted at the same step, all 143 of them.
    expect([...compileGuide(built, parts).fitAt]).toEqual([...compileGuide(hand, parts).fitAt]);
    expect(compileGuide(built, parts).fitAt.length).toBe(parts.parts.length);
  });

  it.skipIf(!existsSync(file('steps-clean.csv', 'guide')))('the CSV gives the same guide as the workbook, apart from where each fact stood', async () => {
    const workbook = await through('steps-clean', 'steps-clean.xlsx');
    const csv = await through('steps-clean.csv', 'steps-clean.csv');
    expect(withoutNotes(csv.built)).toEqual(withoutNotes(workbook.built));
  });
});

const rowName = (run: Awaited<ReturnType<typeof through>>, key: string | undefined): string => run.draft.rows.find((row) => row.key === key)?.name ?? '';
const saidNotes = (guide: GuideFile): Record<string, unknown>[] =>
  Object.entries(guide.bindings)
    .filter(([key, binding]) => !key.startsWith('_') && review(binding)?.said !== undefined)
    .map(([, binding]) => ({ name: binding.name, parts: 'pieces' in binding ? binding.pieces.length : binding.noShape.qty, said: review(binding)?.said }));
const ready = (name: Name): boolean => existsSync(file(name, 'guide'));

describe('steps-messy: the oracle is the clean one', () => {
  it.skipIf(!ready('steps-messy') || !ready('steps-clean'))('after its decisions the guide is the clean guide; only what the file said about its three seeded rows is noted', async () => {
    const clean = await through('steps-clean', 'steps-clean.xlsx');
    const messy = await through('steps-messy', 'steps-messy.xlsx');
    expect(withoutNotes(messy.built)).toEqual(withoutNotes(clean.built));
    expect(saidNotes(clean.built)).toEqual([]);
    expect(saidNotes(messy.built)).toEqual([
      { name: 'Screw M3 x 4 mm', parts: 9, said: { qty: 8 } },
      { name: 'Processor', parts: 2, said: { pn: 'SNK-P0088AP4' } },
      { name: 'Memory module', parts: 16, said: { pn: 'M321R8GA0BB0-CQKZI' } },
    ]);
  });

  it.skipIf(!ready('steps-messy') || !ready('steps-clean'))('before any decision it asks what the clean file asks, its three seeded questions and the hidden row, and nothing else', async () => {
    const clean = await through('steps-clean', 'steps-clean.xlsx');
    const messy = await through('steps-messy', 'steps-messy.xlsx');
    const signs = (run: Awaited<ReturnType<typeof through>>): string[] => run.questions.map((question) => `${question.code}|${rowName(run, question.row)}`);
    const inClean = signs(clean);
    const inMessy = signs(messy);
    const only = (from: string[], other: string[]): string[] => {
      const left = [...other];
      return from.filter((sign) => {
        const at = left.indexOf(sign);
        if (at < 0) return true;
        left.splice(at, 1);
        return false;
      });
    };
    expect(only(inMessy, inClean)).toEqual(['ROW_QTY_DIFFERS|Screw M3 x 4 mm', 'ROW_PN_NAME_DISAGREE|Processor', 'ROW_PN_NEAR|Memory module', 'NOTE_CHECK|']);
    // The one question of the clean file it does not ask: the offer of nine screws, which here is the question about eight.
    expect(only(inClean, inMessy)).toEqual(['ROW_WHICH_OFFER|Screw M3 x 4 mm']);
    expect(messy.questions.find((question) => question.code === 'NOTE_CHECK')?.message).toBe('1 hidden row was left out (row 41).');
  });

  it.skipIf(!ready('steps-messy'))('the columns the author did not map, and what stood in them, are nowhere in the draft', async () => {
    const messy = await through('steps-messy', 'steps-messy.xlsx');
    const text = draftText(messy.done);
    const book = XLSX.read(bytesOf(resolve(fixturesDir, 'steps-messy.xlsx')), { cellStyles: true });
    const sheet = book.Sheets[book.SheetNames.find((each) => each !== 'About') ?? ''];
    if (!sheet) throw new Error('no sheet');
    const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, raw: false, defval: '' });
    const head = rows.findIndex((row) => row.includes('Unit price'));
    const dropped = ['Unit price', 'Supplier', 'Owner'];
    const columns = dropped.map((heading) => rows[head]?.indexOf(heading) ?? -1);
    expect(columns.every((column) => column >= 0)).toBe(true);
    const values = new Set<string>();
    for (const row of rows.slice(head + 1)) for (const column of columns) if (String(row[column] ?? '').trim() !== '') values.add(String(row[column]).trim());
    expect(values.size).toBeGreaterThan(3);
    for (const heading of dropped) expect(text).not.toContain(heading);
    // (A value is looked for only when it could not also be something the author did map: a word, or a price with pence.)
    for (const value of values) if (/[A-Za-z]/.test(value) || /^\d+\.\d\d$/.test(value)) expect(text, value).not.toContain(`"${value}"`);
    for (const value of values) if (/[A-Za-z]{4}/.test(value)) expect(text, value).not.toContain(value);
  });
});

/** A binding's parts (or, for something with no shape, its name in lower case): what a name stands for, whatever its key. */
const standsFor = (guide: GuideFile, key: string): string => {
  const binding = guide.bindings[key];
  if (!binding) return `unknown:${key}`;
  return 'pieces' in binding ? partSet(binding) : `no shape: ${binding.name.toLowerCase()}`;
};

describe('bom-clean: its oracles', () => {
  it.skipIf(!ready('bom-clean'))('the order is the one typed by hand from the rule, before the code ran', async () => {
    const { built } = await through('bom-clean', 'bom-clean.xlsx');
    const order = jsonOf(resolve(expectedDir, 'bom-clean.order.json')) as { fitted: string[]; steps: { row: string }[] };
    expect(built.base.map((key) => built.bindings[key]?.name)).toEqual(order.fitted);
    // Each step's instruction is its part's name ("Use the part name as the instruction"), so the titles are the order.
    expect(built.steps.map((step) => step.title)).toEqual(order.steps.map((step) => step.row));
  });

  it.skipIf(!ready('bom-clean'))('every name holds the same parts as the hand-written name of the same number and name, and every hand-written name is there', async () => {
    const { built } = await through('bom-clean', 'bom-clean.xlsx');
    for (const [key, binding] of Object.entries(built.bindings)) {
      const theirs = bindingByName(hand, binding.name, binding.pn);
      expect(theirs.length, binding.name).toBeGreaterThan(0);
      expect(theirs.map((each) => ('pieces' in each ? partSet(each) : `no shape: ${each.name.toLowerCase()}`)), key).toContain(standsFor(built, key));
    }
    const mine = new Set(Object.keys(built.bindings).map((key) => standsFor(built, key)));
    for (const [key, binding] of Object.entries(hand.bindings)) expect(mine.has(standsFor(hand, key)), `${key} (${binding.name})`).toBe(true);
    expect(Object.keys(built.bindings).length).toBe(Object.keys(hand.bindings).length);
  });

  it.skipIf(!ready('bom-clean'))('no step has a text, a tool, a torque, a callout or a section, and every step is the tool\'s suggestion, confirmed', async () => {
    const { built } = await through('bom-clean', 'bom-clean.xlsx');
    expect(Object.keys(built.callouts)).toEqual([]);
    expect(Object.keys(built.meta.tools)).toEqual([]);
    for (const step of built.steps) {
      expect(Object.keys(withoutNotes(step) as object).sort().filter((key) => !['id', 'title', 'items', 'at'].includes(key)), step.id).toEqual([]);
      expect(review(step)).toEqual({ from: 'suggested', confirmed: true });
    }
  });
});

describe('bom-messy: the oracle is the clean one', () => {
  it.skipIf(!ready('bom-messy') || !ready('bom-clean'))('the same names hold the same parts, apart from what its mess names', async () => {
    const clean = await through('bom-clean', 'bom-clean.xlsx');
    const messy = await through('bom-messy', 'bom-messy.csv');
    const table = (guide: GuideFile): Record<string, unknown> => Object.fromEntries(Object.keys(guide.bindings).map((key) => [standsFor(guide, key), withoutNotes(guide.bindings[key])]));
    const want = table(clean.built) as Record<string, Record<string, unknown>>;
    // The two brackets are both called "Bracket" in the messy list, and the paste comes as one syringe.
    for (const binding of Object.values(want)) {
      if (binding.name === 'Side bracket for the GPU board' || binding.name === 'Cradle for the network card') binding.name = 'Bracket';
      if (binding.name === 'Thermal paste') binding.noShape = { qty: 1, unit: 'syringe' };
    }
    expect(table(messy.built)).toEqual(want);
    // What the file said, where the author settled on something else.
    expect(saidNotes(messy.built)).toEqual([
      { name: 'Front panel', parts: 1, said: { pn: 'MCP-21O-41808-0B' } },
      { name: 'Screw M3 x 4 mm', parts: 6, said: { qty: 25 } },
      { name: 'Memory module', parts: 16, said: { qty: 12 } },
      { name: 'GPU power cable', parts: 1, said: { qty: 2 } },
    ]);
    // Left out: the two other kinds of screw, the rail kit and the power cords.
    expect((messy.built as unknown as { _review: { leftOut: number } })._review.leftOut).toBe(4);
    for (const name of ['Screw M3 x 6 mm', 'Screw M4 x 8 mm', 'Rail kit', 'Power cord 2 m – C19']) expect(bindingByName(messy.built, name)).toEqual([]);
    // The same steps, each named after its part.
    const titles = (guide: GuideFile): string[] => guide.steps.map((step) => step.title).sort();
    expect(titles(messy.built)).toEqual(titles(clean.built).map((title) => (title === 'Side bracket for the GPU board' || title === 'Cradle for the network card' ? 'Bracket' : title)).sort());
  });

  it.skipIf(!ready('bom-messy'))('says, without holding anything up, that the screws add up to more than the model has', async () => {
    const messy = await through('bom-messy', 'bom-messy.csv');
    // The column the author did not map is nowhere in the draft: not its heading, and not a price.
    const text = draftText(messy.done);
    for (const dropped of ['Unit price', '174.75', '201.25', '38.00']) expect(text, dropped).not.toContain(dropped);
    // Typed by hand: 25 + 12 + 7 screws under three numbers, against the 42 of the model.
    expect(worthChecking(messy.draft, parts, kinds).filter((each) => each.code === 'TOTAL_DIFFERS').map((each) => each.message)).toEqual(['Your file lists 44 screws under three part numbers. The model has 42, all MS-0304-ZN.']);
  });
});

/** What a procedure can state, step by step: the title, the parts and how many, the torques, the cable ends, the callouts and the checks. */
function gist(guide: GuideFile): unknown {
  return guide.steps.map((step) => ({
    title: step.title,
    items: step.items.map((item) => {
      const binding = guide.bindings[item.use];
      return {
        parts: standsFor(guide, item.use),
        count: binding ? ('pieces' in binding ? binding.pieces.length : binding.noShape.qty) : 0,
        ...(item.cable ? { cable: [standsFor(guide, item.cable.from.on), item.cable.from.label, standsFor(guide, item.cable.to.on), item.cable.to.label] } : {}),
      };
    }),
    torque: (step.torque ?? []).map((torque) => [torque.value, torque.unit]),
    callouts: (step.before ?? []).map((key) => `${guide.callouts[key]?.level}: ${guide.callouts[key]?.text}`).sort(),
    checks: step.checks ?? [],
  }));
}

describe('procedure-clean: its oracles', () => {
  it.skipIf(!ready('procedure-clean'))('14 steps with the hand-written titles, and per step the same parts, quantities, torques, cable ends, callouts and checks', async () => {
    const { built } = await through('procedure-clean', 'procedure-clean.docx');
    expect(built.steps.map((step) => step.title)).toEqual(hand.steps.map((step) => step.title));
    expect(gist(built)).toEqual(gist(hand));
    for (const step of built.steps) expect(review(step)).toEqual({ from: 'read', confirmed: true });
  });
});

describe('procedure-messy: the oracle is the clean one', () => {
  type StepGist = { title: string; callouts: string[] };
  it.skipIf(!ready('procedure-messy') || !ready('procedure-clean'))('the Word file gives what the clean one gives, apart from what its mess names', async () => {
    const clean = await through('procedure-clean', 'procedure-clean.docx');
    const messy = await through('procedure-messy', 'procedure-messy.docx');
    const want = gist(clean.built) as StepGist[];
    // Seeded (b): the text says "Push in the 12 memory modules", and that is the author's title.
    const memory = want[4];
    if (memory) memory.title = 'Push in the 12 memory modules';
    expect(gist(messy.built)).toEqual(want);
    // The range was answered with one value on the lid screws; the warning that stood between two steps is at step 14; the "repeat" sentence is kept as written.
    expect(messy.built.steps[11]?.torque?.map((torque) => [torque.value, torque.unit, standsFor(messy.built, torque.on ?? '')])).toEqual([[0.6, 'Nm', standsFor(messy.built, messy.built.steps[11]?.items[1]?.use ?? '')]]);
    expect(messy.built.steps[1]?.text).toContain('Repeat for the second processor');
    expect(messy.built.steps[13]?.text).toContain('Do not connect power');
    expect(saidNotes(messy.built)).toEqual([{ name: 'memory modules', parts: 16, said: { pn: 'M321R8GA0BB0-CQKZI', qty: 12 } }]);
  });

  it.skipIf(!ready('procedure-messy') || !ready('procedure-messy.txt'))('the pasted text gives the same guide as the Word file, apart from the one warning only Word marks (in bold)', async () => {
    const word = await through('procedure-messy', 'procedure-messy.docx');
    const text = await through('procedure-messy.txt', 'procedure-messy.txt');
    const wordGist = gist(word.built) as StepGist[];
    const textGist = gist(text.built) as StepGist[];
    const boldWarning = 'warning: Do not touch the gold pins in the socket or the gold pads under the processor. A bent pin cannot be repaired.';
    expect(wordGist[1]?.callouts).toEqual([boldWarning]);
    expect(textGist[1]?.callouts).toEqual([]);
    expect(text.built.steps[1]?.text).toContain('Do not touch the gold pins in the socket');
    const second = textGist[1];
    if (second) second.callouts = [boldWarning];
    expect(textGist).toEqual(wordGist);
  });
});

/** Every string in a value, at any depth. */
function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const each of value) strings(each, out);
  else if (typeof value === 'object' && value !== null) for (const each of Object.values(value)) strings(each, out);
  return out;
}
const wordsOf = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Everything a reader of the guide sees: names, titles, sentences and labels. Not keys, ids or notes. */
function readerSees(guide: GuideFile): string[] {
  const out: string[] = [guide.title, guide.meta.intro ?? ''];
  for (const tool of Object.values(guide.meta.tools)) out.push(tool.name, tool.note ?? '');
  for (const callout of Object.values(guide.callouts)) out.push(callout.text);
  for (const binding of Object.values(guide.bindings)) out.push(binding.name, binding.pn ?? '', binding.found ?? '', 'noShape' in binding ? (binding.noShape.unit ?? '') : '');
  for (const step of guide.steps) {
    out.push(step.title, step.section ?? '', step.text ?? '', step.way ?? '', ...(step.checks ?? []));
    for (const torque of step.torque ?? []) out.push(torque.note ?? '');
    for (const item of step.items) out.push(item.order ?? '', item.cable?.from.label ?? '', item.cable?.to.label ?? '');
  }
  return out.filter((text) => text !== '');
}

describe.each(INPUTS)('$name: what the tool may do by itself', ({ name, file: fileName }) => {
  it.skipIf(!ready(name))('T3, nothing is silently guessed: every row the tool settled had an exact number, an exact CAD name, a name that scores 0.85 or more, or the file\'s own word that it has no shape; and the tool chose "which ones" only where there was no choice', async () => {
    const { draft } = await through(name, fileName);
    const byTool = draft.rows.filter((row) => row.by === 'tool');
    expect(byTool.length).toBeGreaterThan(0);
    for (const row of byTool) {
      const use = row.use;
      if (use?.as === 'noShape') {
        // Only because the file said so, in its "Not in the 3D model" column.
        expect(draft.intake?.lines.find((line) => line.key === row.key)?.noShape?.value, row.name).toBe(true);
        continue;
      }
      expect(use?.as, row.name).toBe('parts');
      if (use?.as !== 'parts') continue;
      expect(['pn', 'cad-name', 'name'], row.name).toContain(use.how);
      if (use.how === 'name') expect(use.score ?? 0, row.name).toBeGreaterThanOrEqual(0.85);
      // Every one of the kind (or the one there is): never a group the tool picked, never an offer taken for the author.
      const kind = kinds.find((each) => each.id === use.kind);
      expect(use.which, row.name).toBe('all');
      expect(use.offered, row.name).toBe(false);
      expect(use.pieces.length, row.name).toBe(kind?.pieces.length);
      expect(row.edited, row.name).toEqual([]);
    }
    // What the model suggests is only ever offered: it holds nothing until the author presses.
    for (const row of draft.rows) if (row.use?.as === 'parts' && row.use.which === 'holds') expect([row.use.offered, row.by], row.name).toEqual([true, null]);
    // No name was accepted for a part inside a ready-built piece, or against a number that is not the part's.
    for (const row of byTool) {
      if (row.use?.as !== 'parts' || row.use.how !== 'name') continue;
      const kind = kinds.find((each) => each.id === (row.use as { kind: string }).kind);
      expect(kind?.inside, row.name).toBeNull();
      expect(row.said.pn, row.name).toBeUndefined();
    }
  });

  it.skipIf(!ready(name))('T4, the tool never writes a word a reader sees: every word of every name, title, sentence and label in the finished guide stands in the author\'s file, or was typed by the author', async () => {
    const { intake, decisions, built, draft } = await through(name, fileName);
    const allowed = new Set([...strings(intake), ...strings(decisions)].flatMap(wordsOf));
    for (const text of readerSees(built)) for (const word of wordsOf(text)) expect(allowed.has(word), `"${word}" in "${text.slice(0, 60)}"`).toBe(true);
    // Before the author has done anything, a parts list has no instruction at all, and no step has words the file did not give.
    if (intake.input === 'bom') expect(draft.steps.map((step) => step.title).filter((title) => title !== '')).toEqual([]);
    const fileWords = new Set(strings(intake).flatMap(wordsOf));
    for (const step of draft.steps) for (const word of wordsOf(`${step.title} ${step.text ?? ''} ${step.way ?? ''} ${step.section ?? ''} ${step.checks.join(' ')}`)) expect(fileWords.has(word), word).toBe(true);
    for (const row of draft.rows) for (const word of wordsOf(row.name)) expect(fileWords.has(word), word).toBe(true);
    // And a name is never a CAD name the file did not say.
    for (const binding of Object.values(built.bindings)) {
      const cadNames = kinds.map((kind) => kind.cad).filter((cad): cad is string => cad !== null);
      if (cadNames.includes(binding.name)) expect(strings(intake).some((text) => text.includes(binding.name)) || strings(decisions).includes(binding.name), binding.name).toBe(true);
    }
  });
});
