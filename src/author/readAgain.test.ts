// "Read the file again" on a file that really changed: what is kept, what is asked again, and
// what is taken from the file as it is now. (The same file again is in fromGuide.test.ts.)
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { vocabularyOf } from '../ingest/match';
import { readInstructions } from '../ingest/read';
import { buildGuide } from './build';
import { carryDecisions } from './fromGuide';
import { isReady, openQuestions } from './questions';
import type { DraftAction } from './reduce';
import { applyAll, draftOfFixture, expectedDir, fixturesDir, jsonOf, readers, standinModel } from './testkit';

const model = standinModel();
const { parts, kinds } = model;
const csv = readFileSync(resolve(fixturesDir, 'steps-clean.csv'), 'utf8');
const TODAY = { today: '2026-11-14' };

const decidedCsv = async () => {
  const { draft } = await draftOfFixture('steps-clean.csv');
  return applyAll(draft, jsonOf(resolve(expectedDir, 'steps-clean.csv.decisions.json')) as DraftAction[], model);
};
/** The changed text, read as the page reads a file. */
const readAgain = async (text: string) => {
  if (text === csv) throw new Error('the change did not apply');
  const result = await readInstructions(new TextEncoder().encode(text), 'steps-clean.csv', readers, { vocabulary: vocabularyOf(kinds) });
  if (result.state !== 'read') throw new Error(result.note.message);
  return result.intake;
};
const swap = (text: string, a: string, b: string) => text.split(a).join('\u0000').split(b).join(a).split('\u0000').join(b);
const cells = (line: string) => line.split(',');
const headings = cells(csv.split('\n')[5] ?? '');
const withoutPlaces = (value: unknown) => JSON.parse(JSON.stringify(value, (key, each: unknown) => (key === 'where' ? undefined : each))) as unknown;

describe('carryDecisions: the whole line is compared, not three cells', () => {
  it('two rows with the same number, name and quantity swap their cable ends: both are asked again, and neither keeps the other\'s cable', async () => {
    const decided = await decidedCsv();
    const changed = swap(swap(csv, 'GPU PWR 1, on the side facing the front', 'GPU PWR 2, on the side facing the front'), 'PWR IN 1, front edge, on top', 'PWR IN 2, front edge, on top');
    const carried = carryDecisions(decided, await readAgain(changed), parts);
    expect(carried).toMatchObject({ kept: 35, reopened: 2, gone: 0 });
    const cables = carried.draft.rows.filter((row) => row.name === 'GPU power cable');
    expect(cables.map((row) => [row.by, row.use?.as === 'parts' ? row.use.pieces : 'not parts', row.cable?.from.label])).toEqual([
      [null, [], 'GPU PWR 2, on the side facing the front'],
      [null, [], 'GPU PWR 1, on the side facing the front'],
    ]);
    expect(openQuestions(carried.draft, parts, kinds).filter((question) => question.code === 'ROW_WHICH').map((question) => question.row)).toEqual(cables.map((row) => row.key));
    expect(isReady(carried.draft, parts, kinds).ready).toBe(false);
    // The keys in the guide are made once: the two rows keep theirs.
    expect(cables.map((row) => row.bindingKey)).toEqual(decided.rows.filter((row) => row.name === 'GPU power cable').map((row) => row.bindingKey));
  });

  it('a row newly marked "not in the 3D model" no longer holds the parts it held', async () => {
    const decided = await decidedCsv();
    const noShape = headings.findIndex((heading) => /not in the 3d model/i.test(heading));
    const lines = csv.split('\n');
    const at = lines.findIndex((line) => line.startsWith('fitted,,,,,FAN-0218L4,Fan,6'));
    expect(noShape).toBeGreaterThan(0);
    const fan = cells(lines[at] ?? '');
    fan[noShape] = 'yes';
    const carried = carryDecisions(decided, await readAgain(lines.map((line, n) => (n === at ? fan.join(',') : line)).join('\n')), parts);
    // The row changed, and the tool settled it by itself (the file says it has no shape): nothing is open on it, so it is not
    // counted as needing the author again.
    expect(carried).toMatchObject({ kept: 37, reopened: 0, gone: 0 });
    expect(carried.draft.rows.find((row) => row.name === 'Fan')?.use).toEqual({ as: 'noShape', qty: 6 });
    expect(carried.draft.rows.find((row) => row.name === 'Fan')?.by).not.toBeNull();
  });

  it('where a part is found, a torque and the minutes are taken from the file as it is now', async () => {
    const decided = await decidedCsv();
    const changed = csv.replace('MS-0304-ZN,Screw M3 x 4 mm,9,Screw bag A,,0.6 Nm', 'MS-0304-ZN,Screw M3 x 4 mm,9,Screw bag Z,,0.9 Nm').replace('Minutes: 50', 'Minutes: 65');
    const carried = carryDecisions(decided, await readAgain(changed), parts);
    expect(carried).toMatchObject({ kept: 37, reopened: 0, gone: 0 });
    expect(isReady(carried.draft, parts, kinds).ready).toBe(true);
    const guide = buildGuide(carried.draft, parts, 'final', TODAY).guide;
    const before = buildGuide(decided, parts, 'final', TODAY).guide;
    const screws = Object.keys(before.bindings).find((key) => before.bindings[key]?.found === 'Screw bag A') ?? '';
    expect(guide.bindings[screws]).toMatchObject({ found: 'Screw bag Z', pieces: (before.bindings[screws] as { pieces: unknown }).pieces });
    expect(JSON.stringify(guide)).not.toContain('Screw bag A');
    expect(guide.steps[0]?.torque).toMatchObject([{ value: 0.9, unit: 'Nm', on: screws }]);
    expect(guide.meta.minutes).toBe(65);
    // Nothing else moved.
    expect(guide.steps.map((step) => step.items)).toEqual(before.steps.map((step) => step.items));
  });

  it('what the author changed stays the author\'s: a typed "found in" and typed minutes are not overwritten by the file', async () => {
    const decided = await decidedCsv();
    const screws = decided.rows.find((row) => row.found === 'Screw bag A')?.key ?? '';
    const mine = applyAll(decided, [{ type: 'found', row: screws, found: 'The small red bag' }, { type: 'about', minutes: 70 }], model);
    const changed = csv.replace('MS-0304-ZN,Screw M3 x 4 mm,9,Screw bag A', 'MS-0304-ZN,Screw M3 x 4 mm,9,Screw bag Z').replace('Minutes: 50', 'Minutes: 65');
    const carried = carryDecisions(mine, await readAgain(changed), parts);
    expect(carried.draft.rows.find((row) => row.key === screws)?.found).toBe('The small red bag');
    expect(carried.draft.about.minutes).toBe(70);
  });

  it('a tightening order that was rewritten is taken and asked about again; the parts chosen stay', async () => {
    const decided = await decidedCsv();
    const changed = csv.replace('Start with the middle screw.', 'Start with the front left screw.');
    const carried = carryDecisions(decided, await readAgain(changed), parts);
    expect(carried).toMatchObject({ kept: 36, reopened: 1, gone: 0 });
    const was = decided.rows.find((row) => row.numbered);
    const row = carried.draft.rows.find((each) => each.key === was?.key);
    expect(row).toMatchObject({ numbered: false, orderAnswered: false, by: null, use: was?.use });
    expect(row?.order).toMatch(/^Start with the front left screw\./);
    expect(row?.edited).not.toContain('order');
    expect(openQuestions(carried.draft, parts, kinds).filter((question) => question.row === row?.key).map((question) => question.code)).toEqual(['ROW_ORDER_WORDS']);
  });
});

describe('carryDecisions: a row is found again by what it says, not by its row number', () => {
  it('one row deleted: every other row keeps its decisions under its new row number', async () => {
    const decided = await decidedCsv();
    const lines = csv.split('\n');
    const gone = lines.findIndex((line) => line.startsWith('fitted,,,,,,Rack rail,2'));
    const carried = carryDecisions(decided, await readAgain(lines.filter((_, n) => n !== gone).join('\n')), parts);
    expect(carried).toMatchObject({ kept: 36, reopened: 0, gone: 1 });
    // The rail is listed as left out under a key of its own; its row number now belongs to the row that stood below it.
    const rail = carried.draft.rows.filter((row) => row.name === 'Rack rail');
    expect(rail.map((row) => [row.use, row.key.startsWith('a:')])).toEqual([[{ as: 'out' }, true]]);
    expect(new Set(carried.draft.rows.map((row) => row.key)).size).toBe(carried.draft.rows.length);
    // Every other row holds exactly what it held, under the key it had in the guide, and the cables still plug into the same rows.
    const before = buildGuide(decided, parts, 'final', TODAY).guide;
    const after = buildGuide(carried.draft, parts, 'final', TODAY).guide;
    const railKey = decided.rows.find((row) => row.name === 'Rack rail')?.bindingKey ?? '';
    const { [railKey]: _rail, ...others } = before.bindings;
    expect(withoutPlaces(after.bindings)).toEqual(withoutPlaces(others));
    expect(withoutPlaces(after.steps)).toEqual(withoutPlaces(before.steps));
    expect(after.base).toEqual(before.base.filter((key) => key !== railKey));
    // The one thing left to ask: the two rails are parts of the model that the file no longer names.
    expect(openQuestions(carried.draft, parts, kinds).map((question) => [question.code, question.message])).toEqual([['PARTS_NOT_MENTIONED', '2 parts of the model are not in your file.']]);
    // The row keys are the file's new row numbers.
    const numberOf = (key: string | undefined) => Number(/!(\d+)$/.exec(key ?? '')?.[1]);
    expect(numberOf(carried.draft.rows.find((row) => row.name === 'GPU power cable')?.key)).toBe(numberOf(decided.rows.find((row) => row.name === 'GPU power cable')?.key) - 1);
  });

  it('one row added at the top: the new row is asked about, and nothing else is', async () => {
    const decided = await decidedCsv();
    const lines = csv.split('\n');
    const first = lines.findIndex((line) => line.startsWith('fitted,,,,,,Case,1'));
    const added = cells(lines[first] ?? '')
      .map((cell) => (cell === 'Case' ? 'Washer' : cell === '1' ? '4' : cell))
      .join(',');
    const carried = carryDecisions(decided, await readAgain([...lines.slice(0, first), added, ...lines.slice(first)].join('\n')), parts);
    // (A row that is new in the file is counted on its own: no row "changed".)
    expect(carried).toMatchObject({ kept: 37, reopened: 0, added: 1, gone: 0 });
    expect(openQuestions(carried.draft, parts, kinds).map((question) => [question.code, carried.draft.rows.find((row) => row.key === question.row)?.name])).toEqual([['ROW_NO_MATCH', 'Washer']]);
  });

  it('a row deleted and the instruction of a step rewritten in the same edit: the rows of that step are still found', async () => {
    const decided = await decidedCsv();
    const lines = csv.split('\n');
    const gone = lines.findIndex((line) => line.startsWith('fitted,,,,,,Rack rail,2'));
    const changed = lines
      .filter((_, n) => n !== gone)
      .join('\n')
      .replace('Fit the air cover over the processors and memory', 'Fit the air cover');
    const carried = carryDecisions(decided, await readAgain(changed), parts);
    expect(carried).toMatchObject({ kept: 36, reopened: 0, gone: 1 });
    expect(carried.draft.steps.map((step) => step.id)).toEqual(decided.steps.map((step) => step.id));
    expect(carried.draft.steps.find((step) => step.title === 'Fit the air cover')?.rows.map((key) => carried.draft.rows.find((row) => row.key === key)?.use)).toEqual(
      decided.steps.find((step) => /^Fit the air cover/.test(step.title))?.rows.map((key) => decided.rows.find((row) => row.key === key)?.use),
    );
  });

  it('the same parts list again after one row was deleted keeps the order the author left', async () => {
    const { draft } = await draftOfFixture('bom-messy.csv');
    const decided = applyAll(draft, jsonOf(resolve(expectedDir, 'bom-messy.decisions.json')) as DraftAction[], model);
    // (The file is in Windows-1252: it is changed byte for byte.)
    const text = readFileSync(resolve(fixturesDir, 'bom-messy.csv'), 'latin1');
    const lines = text.split('\n');
    const gone = lines.findIndex((line) => /Lifting handle/i.test(line));
    expect(gone).toBeGreaterThan(0);
    const result = await readInstructions(new Uint8Array(Buffer.from(lines.filter((_, n) => n !== gone).join('\n'), 'latin1')), 'bom-messy.csv', readers, { vocabulary: vocabularyOf(kinds) });
    if (result.state !== 'read') throw new Error(result.note.message);
    const carried = carryDecisions(decided, result.intake, parts);
    expect(carried).toMatchObject({ kept: decided.rows.filter((row) => !row.key.startsWith('a:')).length - 1, reopened: 0, gone: 1 });
    // The steps the author confirmed, in the order the author left them, each with the rows it had; the step of the row that is gone went with it.
    const handle = decided.rows.find((row) => /Lifting handle/i.test(row.name))?.bindingKey;
    const names = (from: typeof decided) => from.steps.map((step) => step.rows.map((key) => from.rows.find((row) => row.key === key)?.bindingKey).filter((key) => key !== handle)).filter((list) => list.length > 0);
    expect(names(carried.draft)).toEqual(names(decided));
    expect(carried.draft.fitted.map((key) => carried.draft.rows.find((row) => row.key === key)?.bindingKey)).toEqual(decided.fitted.map((key) => decided.rows.find((row) => row.key === key)?.bindingKey).filter((key) => key !== handle));
    expect(carried.draft.steps.every((step) => step.confirmed)).toBe(true);
    expect(openQuestions(carried.draft, parts, kinds).map((question) => question.code)).toEqual(['PARTS_NOT_MENTIONED']);
  });
});
