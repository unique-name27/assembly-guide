// A draft meets something that already exists: a finished guide, the author's file read again,
// the model converted again.
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkGuide } from '../guide/check';
import { kindsOf } from '../ingest/kinds';
import type { GuideFile } from '../schema/guide';
import type { PartsFile } from '../schema/parts';
import { buildGuide } from './build';
import { guideText } from './draftFile';
import { carryDecisions, draftFromGuide, recheckModel } from './fromGuide';
import { isReady, openQuestions } from './questions';
import { applyAll, draftOfFixture, expectedDir, fixturesDir, handwritten, intakeOfFile, jsonOf, SEED, sheetDraft, standinModel, typed } from './testkit';
import type { DraftAction } from './reduce';
import { readFileSync } from 'node:fs';

const model = standinModel();
const { parts, kinds } = model;
const hand = handwritten();
const P = 'standin-4u#0';

describe('draftFromGuide', () => {
  const draft = draftFromGuide(hand, parts, SEED);

  it('the published guide opened as a draft and built again is the same file, key for key', () => {
    const { guide, leftOut } = buildGuide(draft, parts, 'final');
    expect(leftOut).toEqual({ rows: 0, steps: 0 });
    expect(guide).toEqual(hand);
    // Key for key, in the same order: the text is the file's own text.
    expect(guideText(guide)).toBe(readFileSync(resolve(process.cwd(), 'fixtures', 'standin-4u', 'guide.handwritten.json'), 'utf8').replace(/\r\n/g, '\n'));
  });

  it('carries what this tool has no control for: the cable routes, the camera, its note, and the tool\'s extra line', () => {
    const { guide } = buildGuide(draft, parts, 'final');
    const step = guide.steps[5] as GuideFile['steps'][number] & { _camera?: string };
    expect(step.camera).toEqual({ view: 'top' });
    expect(step._camera).toMatch(/^From straight above/);
    expect(step.items[0]?.cable?.route?.length).toBe(5);
    expect(guide.steps[7]?.items[0]?.cable?.radius).toBe(4);
    expect(guide.meta.tools['wrist-strap']).toEqual({ name: 'Anti-static wrist strap', note: 'Clip it to bare metal on the case.' });
    expect(guide.unlisted).toBe('fitted');
    expect(draft.rows.find((row) => row.bindingKey === 'drive-data-cable')?.carry?.item).toEqual({ cable: { route: step.items[0]?.cable?.route } });
    expect(draft.steps[5]?.carry).toEqual({ camera: { view: 'top' }, _camera: step._camera });
  });

  it('opens with every row done, nothing to ask, and its own keys and step ids', () => {
    expect(openQuestions(draft, parts, kinds)).toEqual([]);
    expect(isReady(draft, parts, kinds).ready).toBe(true);
    expect(draft.rows.every((row) => row.by === 'author')).toBe(true);
    expect(draft.rows.map((row) => row.bindingKey)).toEqual(Object.keys(hand.bindings));
    expect(draft.steps.map((step) => step.id)).toEqual(hand.steps.map((step) => step.id));
    expect(draft.intake).toBeNull();
    // A hand-written guide has no notes, and none are added to it.
    expect(JSON.stringify(buildGuide(draft, parts, 'final').guide).includes('"_source"')).toBe(false);
  });

  it('a change made here is the only change in the file that is saved', () => {
    const id = draft.steps[1]?.id ?? '';
    const changed = applyAll(draft, [{ type: 'step-words', step: id, field: 'title', value: 'Seat the two processors' }], model);
    const { guide } = buildGuide(changed, parts, 'final');
    expect(guide.steps[1]).toEqual({ ...hand.steps[1], title: 'Seat the two processors' });
    expect({ ...guide, steps: [] }).toEqual({ ...hand, steps: [] });
    expect(guide.steps.filter((_, at) => at !== 1)).toEqual(hand.steps.filter((_, at) => at !== 1));
    expect(checkGuide(guide, parts).filter((problem) => problem.level === 'fail')).toEqual([]);
  });

  it('a finished guide made by this tool, opened again, builds the same guide, notes and all', () => {
    const made = jsonOf(resolve(expectedDir, 'steps-clean.guide.json')) as GuideFile;
    const again = buildGuide(draftFromGuide(made, parts, SEED), parts, 'final').guide;
    expect(again).toEqual(made);
    expect(guideText(again)).toBe(guideText(made));
  });

  it('something with no shape that two steps use is two rows under one name', () => {
    const twice: GuideFile = JSON.parse(JSON.stringify(hand)) as GuideFile;
    twice.steps[3]?.items.push({ use: 'thermal-paste', qty: 1 });
    expect(checkGuide(twice, parts).filter((problem) => problem.level === 'fail')).toEqual([]);
    const opened = draftFromGuide(twice, parts, SEED);
    expect(opened.rows.filter((row) => row.bindingKey === 'thermal-paste').length).toBe(2);
    expect(buildGuide(opened, parts, 'final').guide).toEqual(twice);
  });
});

describe('carryDecisions: the file was read again', () => {
  it('keeps every decision on a row that did not change, and reopens a row whose number, name or quantity did', async () => {
    const { draft } = await draftOfFixture('steps-clean.xlsx');
    const decided = applyAll(draft, jsonOf(resolve(expectedDir, 'steps-clean.decisions.json')) as DraftAction[], model);
    expect(isReady(decided, parts, kinds).ready).toBe(true);

    // The same file again: everything is kept, and the guide is the same guide.
    const same = await intakeOfFile(resolve(fixturesDir, 'steps-clean.xlsx'), 'steps-clean.xlsx', kinds);
    const again = carryDecisions(decided, same, parts);
    expect(again).toMatchObject({ kept: same.lines.length, reopened: 0, gone: 0 });
    expect(isReady(again.draft, parts, kinds).ready).toBe(true);
    expect(buildGuide(again.draft, parts, 'final', { today: '2026-11-14' }).guide).toEqual(buildGuide(decided, parts, 'final', { today: '2026-11-14' }).guide);

    // The file with one row changed (the lid screws are 15 now), one row gone (the air cover) and one new (a washer).
    const edited = JSON.parse(JSON.stringify(same)) as typeof same;
    const lidScrews = edited.lines.find((line) => line.step === edited.steps[11]?.key && line.name?.value === 'Screw M3 x 4 mm');
    if (!lidScrews?.qty) throw new Error('no lid screws');
    lidScrews.qty.value = 15;
    const cover = edited.lines.findIndex((line) => line.name?.value === 'Air cover');
    const [gone] = edited.lines.splice(cover, 1);
    const last = edited.lines[edited.lines.length - 1];
    if (!last || !gone) throw new Error('no rows');
    edited.lines.push({ key: 'r:Steps!99', step: last.step, at: { ...last.at, row: 99, place: 'sheet "Steps", row 99', text: 'Washer | 4' }, name: { value: 'Washer', at: last.at, rule: 'cell.name' }, qty: { value: 4, at: last.at, rule: 'qty.number' } });
    const carried = carryDecisions(decided, edited, parts);
    // (A row that is new in the file is counted on its own, not with the rows that changed.)
    expect(carried).toMatchObject({ kept: same.lines.length - 2, reopened: 1, added: 1, gone: 1 });
    const open = openQuestions(carried.draft, parts, kinds);
    expect(open.map((question) => [question.code, carried.draft.rows.find((row) => row.key === question.row)?.name])).toEqual(
      expect.arrayContaining([
        ['ROW_QTY_DIFFERS', 'Screw M3 x 4 mm'],
        ['ROW_NO_MATCH', 'Washer'],
      ]),
    );
    // The lid screws are asked again; what was chosen for every other row stands, in its hand-set order.
    expect(carried.draft.rows.find((row) => row.key === lidScrews.key)).toMatchObject({ by: null, bindingKey: 'screw-m3-x-4-mm-close-lid' });
    expect(carried.draft.rows.find((row) => row.name === 'Screw M3 x 4 mm' && row.numbered)?.use).toMatchObject({ pieces: [`${P}/screw-20#0`, `${P}/screw-17#0`, `${P}/screw-23#0`, `${P}/screw-19#0`, `${P}/screw-21#0`, `${P}/screw-16#0`, `${P}/screw-24#0`, `${P}/screw-18#0`, `${P}/screw-22#0`] });
    // The row that is no longer in the file is listed as left out, not lost.
    // (It is no longer a row of the file, so it has a key of its own, and the file's key is free for a row that takes its place.)
    expect(carried.draft.rows.filter((row) => row.name === 'Air cover')).toMatchObject([{ name: 'Air cover', use: { as: 'out' } }]);
    expect(carried.draft.rows.find((row) => row.name === 'Air cover')?.key).toMatch(/^a:\d+$/);
    expect(carried.draft.rows.some((row) => row.key === gone.key)).toBe(false);
    // Step ids are made once: reading again changes none.
    expect(carried.draft.steps.map((step) => step.id)).toEqual(decided.steps.map((step) => step.id));
    expect(carried.draft.tools['anti-static-wrist-strap']?.note).toBe('Clip it to bare metal on the case.');
  });

  it('keeps what the author answered about the file\'s notes, and the confirmation of a step whose text did not change', async () => {
    const { draft } = await draftOfFixture('procedure-messy.docx');
    const decided = applyAll(draft, jsonOf(resolve(expectedDir, 'procedure-messy.decisions.json')) as DraftAction[], model);
    const same = await intakeOfFile(resolve(fixturesDir, 'procedure-messy.docx'), 'procedure-messy.docx', kinds);
    const again = carryDecisions(decided, same, parts);
    expect(again.reopened).toBe(0);
    expect(openQuestions(again.draft, parts, kinds).map((question) => question.code)).toEqual([]);
    expect(again.draft.steps.every((step) => step.confirmed)).toBe(true);
  });
});

describe('recheckModel: the model was converted again', () => {
  const draft = sheetDraft([
    [1, 'Fit the fans', 'FAN-0218L4', 'Fan', 6],
    [2, 'Fit the heatsinks', 'SNK-P0088AP4', 'Heatsink', 2],
    [3, 'Close the lid', '', 'Lid', 1, 'TOP-LID'],
  ]);
  const converted = (change: (file: PartsFile) => PartsFile): PartsFile => change({ ...parts, source: { ...parts.source, sha256: 'converted-again' } });

  it('the same model again: nothing is reopened', () => {
    const out = recheckModel(draft, converted((file) => file));
    expect(out.reopened).toEqual([]);
    expect(out.draft.for.sha256).toBe('converted-again');
    expect(out.draft.rows.map((row) => row.use)).toEqual(draft.rows.map((row) => row.use));
  });

  it('ids that are gone: those rows are reopened, and nothing is pointed anywhere else', () => {
    const again = converted((file) => ({ ...file, parts: file.parts.filter((part) => part.inst !== 'fan-5') }));
    const out = recheckModel(draft, again);
    expect(out.reopened).toEqual([typed(1)]);
    expect(out.draft.rows[0]).toMatchObject({ use: null, by: null });
    expect(out.draft.reopened).toEqual([typed(1)]);
    // The other rows hold exactly what they held.
    expect(out.draft.rows.slice(1).map((row) => row.use)).toEqual(draft.rows.slice(1).map((row) => row.use));
    const open = openQuestions(out.draft, again, kindsOf(again));
    expect(open[0]?.code).toBe('MODEL_CHANGED');
    // Once the author has answered, the reminder goes.
    const answered = applyAll(out.draft, [{ type: 'yes', row: typed(1) }, { type: 'use-all', row: typed(1) }], { parts: again, kinds: kindsOf(again) });
    expect(openQuestions(answered, again, kindsOf(again)).some((question) => question.code === 'MODEL_CHANGED')).toBe(false);
    expect(answered.reopened).toBeUndefined();
  });

  it('an id that still resolves, but to another kind of part: reopened all the same', () => {
    // The CAD was revised: what used to be heatsink-1 is now a bracket that took its place in the tree, under the same id.
    const again = converted((file) => ({ ...file, parts: file.parts.map((part) => (part.inst === 'heatsink-1' ? { ...part, name: 'HEATSINK-BRACKET', pn: null, class: 'sheet' as const } : part)) }));
    const out = recheckModel(draft, again);
    expect(out.reopened).toEqual([typed(2)]);
    expect(out.draft.rows[1]).toMatchObject({ use: null, by: null, said: { pn: 'SNK-P0088AP4' } });
    // It is asked again, not matched again behind the author's back: the number now finds one heatsink only.
    expect(openQuestions(out.draft, again, kindsOf(again)).find((question) => question.row === typed(2))?.code).toBe('ROW_UNSURE');
    expect(out.draft.rows[0]?.use).toEqual(draft.rows[0]?.use);
  });
});
