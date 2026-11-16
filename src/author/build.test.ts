// From a draft to a guide.json. The first test is the contract seen from the far end: three rows
// of a step spreadsheet typed by hand, and the guide they must become, typed by hand.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { checkGuide } from '../guide/check';
import { csvToGrid } from '../ingest/csv';
import { gridFromRows } from '../ingest/grid';
import { findHeader, mapColumns } from '../ingest/headers';
import { readStepSheet } from '../ingest/stepSheet';
import type { GuideFile } from '../schema/guide';
import { buildGuide } from './build';
import { newDraft, type DraftFile } from './draft';
import { isReady, openQuestions } from './questions';
import { randomAction, seeded } from './randomActions';
import { reduceDraft, type DraftAction } from './reduce';
import { applyAll, draftOfFixture, fixturesDir, SEED, standinModel, withoutNotes } from './testkit';

const model = standinModel();
const { parts, kinds } = model;
const SHA = parts.source.sha256;

/** Three rows typed by hand. */
function threeRows(): DraftFile {
  const grid = gridFromRows(
    [
      ['Step', 'Instruction', 'Part number', 'Part name', 'Quantity', 'Found in', 'Tool', 'Torque', 'Warning', 'Check'],
      ['1', 'Lower the mainboard onto its nine posts and screw it down', 'MBD-X13DEG-QT', 'Mainboard', '1', 'Large flat box', 'Anti-static wrist strap', '', 'Static can damage the boards.', 'The board does not rock.'],
      ['', '', 'MS-0304-ZN', 'Screw M3 x 4 mm', '9', 'Screw bag A', 'Phillips screwdriver, size 1', '0.6 Nm', '', ''],
      ['2', 'Seat both processors', 'PK8071305072902', 'Processor', '2', '', '', '', 'Do not touch the gold pins.', 'Each processor sits flat.'],
    ],
    { sheet: 'Steps' },
  );
  const header = findHeader(grid);
  if (!header) throw new Error('no heading row');
  const intake = readStepSheet(grid, mapColumns(grid, header, 'steps'), { name: 'three-rows.xlsx', type: 'xlsx', sheet: 'Steps' });
  return newDraft(intake, parts, { ...SEED, name: 'three-rows.xlsx' });
}

/** The guide those three rows must become, typed by hand. The nine screws are the ones parts.json says hold the mainboard, in its order. */
const THREE_ROWS_GUIDE = {
  v: 1,
  id: 'standin-4u',
  title: 'Test server',
  builtFor: { sha256: SHA, parts: 143 },
  meta: {
    tools: {
      'anti-static-wrist-strap': { name: 'Anti-static wrist strap' },
      'phillips-screwdriver-size-1': { name: 'Phillips screwdriver, size 1' },
    },
  },
  callouts: {
    'static-can-damage-the': { level: 'warning', text: 'Static can damage the boards.' },
    'do-not-touch-the': { level: 'warning', text: 'Do not touch the gold pins.' },
  },
  bindings: {
    mainboard: { name: 'Mainboard', pn: 'MBD-X13DEG-QT', found: 'Large flat box', pieces: ['standin-4u#0/mainboard#0'] },
    'screw-m3-x-4-mm': {
      name: 'Screw M3 x 4 mm',
      pn: 'MS-0304-ZN',
      found: 'Screw bag A',
      pieces: ['standin-4u#0/screw-16#0', 'standin-4u#0/screw-17#0', 'standin-4u#0/screw-18#0', 'standin-4u#0/screw-19#0', 'standin-4u#0/screw-20#0', 'standin-4u#0/screw-21#0', 'standin-4u#0/screw-22#0', 'standin-4u#0/screw-23#0', 'standin-4u#0/screw-24#0'],
    },
    processor: { name: 'Processor', pn: 'PK8071305072902', pieces: ['standin-4u#0/cpu-0#0', 'standin-4u#0/cpu-1#0'] },
  },
  base: [],
  unlisted: 'fitted',
  steps: [
    {
      id: 'lower-mainboard-onto-its',
      title: 'Lower the mainboard onto its nine posts and screw it down',
      before: ['static-can-damage-the'],
      tools: ['anti-static-wrist-strap', 'phillips-screwdriver-size-1'],
      torque: [{ value: 0.6, unit: 'Nm', on: 'screw-m3-x-4-mm' }],
      items: [
        { use: 'mainboard', qty: 1 },
        { use: 'screw-m3-x-4-mm', qty: 9 },
      ],
      checks: ['The board does not rock.'],
    },
    {
      id: 'seat-both-processors',
      title: 'Seat both processors',
      before: ['do-not-touch-the'],
      items: [{ use: 'processor', qty: 2 }],
      checks: ['Each processor sits flat.'],
    },
  ],
};

const screws = (draft: DraftFile) => draft.rows.find((row) => row.name === 'Screw M3 x 4 mm');
const finishThree = (): DraftFile => {
  const draft = threeRows();
  return applyAll(draft, [{ type: 'yes', row: screws(draft)?.key ?? '' }, { type: 'about', title: 'Test server' }, { type: 'rest-fitted' }], model);
};

describe('three rows typed by hand', () => {
  it('ask exactly what the author must still say: which screws, a name for the guide, and the parts the file never mentions', () => {
    const codes = openQuestions(threeRows(), parts, kinds).map((question) => question.code);
    expect(codes).toEqual(['ROW_WHICH_OFFER', 'GUIDE_NO_TITLE', 'PARTS_NOT_MENTIONED']);
  });

  it('become the guide typed by hand, once the author has pressed "Yes, these 9", named the guide and said the rest arrives fitted', () => {
    const draft = finishThree();
    expect(isReady(draft, parts, kinds).ready).toBe(true);
    const { guide, leftOut } = buildGuide(draft, parts, 'final', { today: '2026-11-14' });
    expect(leftOut).toEqual({ rows: 0, steps: 0 });
    expect(withoutNotes(guide)).toEqual(THREE_ROWS_GUIDE);
    expect(checkGuide(guide, parts).filter((problem) => problem.level === 'fail')).toEqual([]);
  });

  it('carry the notes of the contract, and nothing of the file but places and rule ids', () => {
    const { guide } = buildGuide(finishThree(), parts, 'final', { today: '2026-11-14' });
    const notes = guide as GuideFile & Record<string, unknown>;
    expect(notes._source).toEqual({ notes: 1, tool: 'write@1', input: 'steps', readAt: '2026-11-14' });
    expect(notes._review).toEqual({ state: 'ready', open: 0, rows: 3, byNumber: 3, byName: 0, byAuthor: 0, leftOut: 0, at: '2026-11-14' });
    const binding = guide.bindings['screw-m3-x-4-mm'] as unknown as Record<string, unknown>;
    expect(binding._source).toEqual({ where: 'sheet "Steps", row 3', pn: 'MS-0304-ZN', name: 'Screw M3 x 4 mm', qty: 9 });
    expect(binding._review).toEqual({ how: 'pn', which: 'holds', by: 'author' });
    expect(binding._seen).toEqual([{ cad: 'MS-0304-ZN_SCREW-M3X4', pn: 'MS-0304-ZN', class: 'fastener', parts: 9 }]);
    const mainboard = guide.bindings.mainboard as unknown as Record<string, unknown>;
    expect(mainboard._review).toEqual({ how: 'pn', which: 'all', by: 'tool' });
    // The built piece is seen as what it is made of: one board, two sockets, two blocks of memory slots.
    expect(mainboard._seen).toEqual([
      { cad: 'MBD-X13DEG-QT_MAINBOARD-PCB', pn: 'MBD-X13DEG-QT', class: 'pcb', parts: 1 },
      { cad: 'CPU-SOCKET-LGA4677', pn: null, class: 'pcb', parts: 2 },
      { cad: 'DIMM-SLOT-BLOCK', pn: null, class: 'pcb', parts: 2 },
    ]);
    const step = guide.steps[0] as unknown as Record<string, unknown>;
    expect(step._source).toEqual({ where: 'sheet "Steps", row 2' });
    expect(step._review).toEqual({ from: 'file', confirmed: true });
    expect((guide.steps[0]?.torque?.[0] as unknown as Record<string, unknown>)._source).toEqual({ where: 'sheet "Steps", row 3', rule: 'torque.value-unit' });
    expect((guide.callouts['static-can-damage-the'] as unknown as Record<string, unknown>)._source).toEqual({ where: 'sheet "Steps", row 2', rule: 'cell.warning' });
    expect((guide.meta.tools['anti-static-wrist-strap'] as unknown as Record<string, unknown>)._source).toEqual({ where: 'sheet "Steps", row 2', rule: 'cell.tool' });
    expect((guide.steps[0]?.items[1] as unknown as Record<string, unknown>)._source).toEqual({ where: 'sheet "Steps", row 3', rule: 'cell.name' });
    // No wording without the tick box, and nowhere the file's name.
    const text = JSON.stringify(guide);
    expect(text).not.toContain('"text":"1 |');
    expect(text).not.toContain('three-rows');
    expect(text).not.toMatch(/"_source":\{[^}]*"text"/);
  });

  it('keep the original wording only with the tick box, cut at 300 characters, and still never the file name', () => {
    const { guide } = buildGuide(finishThree(), parts, 'final', { keepWording: true, today: '2026-11-14' });
    const binding = guide.bindings.mainboard as unknown as { _source: { text: string } };
    expect(binding._source.text).toContain('MBD-X13DEG-QT | Mainboard | 1');
    expect(binding._source.text.length).toBeLessThanOrEqual(300);
    expect(JSON.stringify(guide)).not.toContain('three-rows');
  });

  it('a preview carries no notes, leaves out what is not done, and says how much', () => {
    const draft = threeRows();
    const { guide, leftOut } = buildGuide(draft, parts, 'preview');
    expect(leftOut).toEqual({ rows: 1, steps: 0 });
    expect(JSON.stringify(guide)).not.toContain('"_');
    expect(guide.unlisted).toBe('fitted');
    // The torque was on the screws, which are not in the preview yet: it stays, for the whole step.
    expect(guide.steps[0]?.torque).toEqual([{ value: 0.6, unit: 'Nm' }]);
    expect(guide.steps[0]?.items).toEqual([{ use: 'mainboard', qty: 1 }]);
    expect(checkGuide(guide, parts).filter((problem) => problem.level === 'fail')).toEqual([]);
  });
});

describe('the thin slice: the template', () => {
  it('the two rows of template-steps.csv become the worked step of the specification', () => {
    const grid = csvToGrid(readFileSync(resolve(fixturesDir, 'template-steps.csv'), 'utf8'));
    const header = findHeader(grid);
    if (!header) throw new Error('no heading row');
    const intake = readStepSheet(grid, mapColumns(grid, header, 'steps'), { name: 'template-steps.csv', type: 'csv' });
    let draft = newDraft(intake, parts, { ...SEED, name: 'template-steps.csv' });
    const row = screws(draft)?.key ?? '';
    // "Yes, these 9", then "Keep the words only".
    draft = applyAll(draft, [{ type: 'yes', row }, { type: 'order-words-only', row }], model);
    const { guide } = buildGuide(draft, parts, 'preview');
    const step = guide.steps[0];
    expect(Object.keys(guide.bindings)).toEqual(['mainboard', 'screw-m3-x-4-mm']);
    expect(guide.bindings.mainboard).toEqual({ name: 'Mainboard', pn: 'MBD-X13DEG-QT', found: 'Large flat box', pieces: ['standin-4u#0/mainboard#0'] });
    expect(step?.id).toBe('lower-mainboard-onto-its');
    expect(step?.section).toBe('Mainboard');
    expect(step?.before).toEqual(['static-can-damage-the', 'fit-all-nine-screws']);
    expect(step?.tools).toEqual(['anti-static-wrist-strap', 'phillips-screwdriver-size-1']);
    expect(step?.torque).toEqual([{ value: 0.6, unit: 'Nm', on: 'screw-m3-x-4-mm' }]);
    expect(step?.items).toEqual([
      { use: 'mainboard', qty: 1 },
      { use: 'screw-m3-x-4-mm', qty: 9 },
    ]);
    // The order sentence went into the details, because the pieces were not put in order.
    expect(step?.text?.endsWith('Start with the middle screw. Then left, right, front and rear. Then the four corners: front left, rear right, rear left, front right.')).toBe(true);
    expect(step?.text?.startsWith('Hold the board by its edges')).toBe(true);

    // After "Put them in order" it is numbered, with its order, and leaves the details.
    const pieces = (guide.bindings['screw-m3-x-4-mm'] as { pieces: string[] }).pieces;
    const ordered = reduceDraft(draft, { type: 'pieces', row, pieces: [...pieces].reverse(), ordered: true }, model).draft;
    const again = buildGuide(ordered, parts, 'preview').guide;
    expect(again.steps[0]?.items[1]).toEqual({ use: 'screw-m3-x-4-mm', qty: 9, numbered: true, order: 'Start with the middle screw. Then left, right, front and rear. Then the four corners: front left, rear right, rear left, front right.' });
    expect(again.steps[0]?.text?.includes('Start with the middle screw')).toBe(false);
    expect((again.bindings['screw-m3-x-4-mm'] as { pieces: string[] }).pieces).toEqual([...pieces].reverse());
  });
});

describe('keys', () => {
  it('are unique, stable through a rename and a move, and never all digits or "done"', () => {
    const draft = finishThree();
    const row = screws(draft)?.key ?? '';
    const moved = applyAll(draft, [{ type: 'name', row, name: 'Pan head screw' }, { type: 'move-step', step: 'seat-both-processors', by: -1 }, { type: 'step-words', step: 'seat-both-processors', field: 'title', value: '2' }], model);
    const { guide } = buildGuide(moved, parts, 'final');
    expect(Object.keys(guide.bindings)).toEqual(['mainboard', 'screw-m3-x-4-mm', 'processor']);
    expect(guide.steps.map((step) => step.id)).toEqual(['seat-both-processors', 'lower-mainboard-onto-its']);
    expect((guide.bindings['screw-m3-x-4-mm'] as { name: string }).name).toBe('Pan head screw');
    for (const step of guide.steps) {
      expect(step.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(step.id).not.toMatch(/^\d+$/);
      expect(step.id).not.toBe('done');
    }
  });
});

const FORBIDDEN = ['GUIDE_SHAPE', 'FIELD_UNKNOWN', 'FIELD_TYPE', 'KEY_UNKNOWN', 'BINDING_SHAPE', 'STEP_ID_BAD', 'STEP_ID_REPEATED', 'PART_TWICE', 'FITTED_TWICE', 'MOVE_ON_CABLE', 'CABLE_NOT_ONE'];

describe('after 300 random legal actions', () => {
  const names = ['steps-clean.xlsx', 'steps-messy.xlsx', 'bom-clean.xlsx', 'bom-messy.csv', 'procedure-clean.docx', 'procedure-messy.docx', 'procedure-messy.txt'];
  const drafts = new Map<string, DraftFile>();
  beforeAll(async () => {
    for (const name of names) drafts.set(name, (await draftOfFixture(name)).draft);
  });

  it.each(names)('%s: a preview never has a failure the builder itself must prevent, and one with a step to show has none at all', (name) => {
    let draft = drafts.get(name);
    if (!draft) throw new Error(`no draft of ${name}`);
    const random = seeded(names.indexOf(name) + 1);
    let shown = 0;
    for (let n = 0; n < 300; n++) {
      const action: DraftAction = randomAction(draft, model, random);
      draft = reduceDraft(draft, action, model).draft;
      if (n % 10 !== 9) continue;
      const { guide } = buildGuide(draft, parts, 'preview');
      const failures = checkGuide(guide, parts).filter((problem) => problem.level === 'fail');
      if (guide.steps.length > 0) {
        shown += 1;
        expect(failures.map((problem) => `${problem.code}: ${problem.message}`), `after action ${n + 1} (${JSON.stringify(action)})`).toEqual([]);
      } else expect(failures.map((problem) => problem.code).filter((code) => FORBIDDEN.includes(code) && code !== 'GUIDE_SHAPE')).toEqual([]);
    }
    expect(shown).toBeGreaterThan(0);
  });
});
