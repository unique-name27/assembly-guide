// A big model and a long sheet: the stand-in copied 20 times in memory (2,860 parts, one kind of
// 840 screws) and a made-up step spreadsheet of 300 rows in 60 steps.
//
// The budgets are for this PC, set once from a first measurement (printed by the test) with room
// to spare: a new draft 1.5 s, one action with the open questions and the check of the built
// guide 300 ms. Undo must hold one changed step per step taken, not a copy of the draft.
import { describe, expect, it } from 'vitest';
import { checkGuide } from '../guide/check';
import { standin } from '../guide/testfiles';
import { repeatBundle } from '../guide/testkit';
import { gridFromRows } from '../ingest/grid';
import { findHeader, mapColumns } from '../ingest/headers';
import { kindsOf } from '../ingest/kinds';
import { readStepSheet } from '../ingest/stepSheet';
import { buildGuide } from './build';
import { newDraft, type DraftFile } from './draft';
import { openQuestions } from './questions';
import { reduceDraft } from './reduce';
import { SEED } from './testkit';

const COPIES = 20;
const STEPS = 60;
const big = repeatBundle(standin().parts, COPIES);
const kinds = kindsOf(big);

/** Every part number of the stand-in that one row can take whole, with how many one copy has: one of these per step, for the first steps. */
const WHOLE: readonly [pn: string, name: string, each: number][] = [
  ['FAN-0218L4', 'Fan', 6],
  ['M321R8GA0BB0-CQKZJ', 'Memory module', 16],
  ['PK8071305072902', 'Processor', 2],
  ['SNK-P0088AP4', 'Heatsink', 2],
  ['MZWLO1T9HCJR-00A07', 'Drive', 8],
  ['PWS-3K01A-1R', 'Power supply', 4],
  ['900-21010-0040', 'GPU module', 8],
  ['MBD-X13DEG-QT', 'Mainboard', 1],
  ['MCP-210-41808-0B', 'Front panel', 1],
  ['MCX623106AN-CDAT', 'Network card', 1],
  ['PDB-4U8G-R2', 'Power board', 1],
  ['BPN-NVME5-208N', 'Drive board', 1],
];

/** Five rows a step: the screws (which exist 840 times), one part taken whole or a name the tool is not sure of, and three more by name. */
function madeUpSheet() {
  const rows: string[][] = [['Step', 'Instruction', 'Part number', 'Part name', 'Quantity', 'Tool', 'Warning', 'Check']];
  for (let step = 1; step <= STEPS; step++) {
    rows.push([String(step), `Fit group ${step} of the parts`, 'MS-0304-ZN', 'Screw M3 x 4 mm', '9', 'Phillips screwdriver, size 1', 'Static can damage the boards.', `Group ${step} is in.`]);
    const whole = WHOLE[step - 1];
    rows.push(whole ? ['', '', whole[0], whole[1], String(whole[2] * COPIES), '', '', ''] : ['', '', '', `Bracket for group ${step}`, '2', '', '', '']);
    rows.push(['', '', '', 'Lid', '1', '', '', '']);
    rows.push(['', '', '', 'Rack rail', '2', '', '', '']);
    rows.push(['', '', '', 'Air cover', '1', '', '', '']);
  }
  const grid = gridFromRows(rows, { sheet: 'Steps' });
  const header = findHeader(grid);
  if (!header) throw new Error('no heading row');
  return readStepSheet(grid, mapColumns(grid, header, 'steps'), { name: 'made-up.xlsx', type: 'xlsx', sheet: 'Steps' });
}

const clock = (): number => performance.now();

describe('a model of 2,860 parts and a sheet of 300 rows', () => {
  const intake = madeUpSheet();
  let draft: DraftFile;

  it('is what it says it is', () => {
    expect(big.parts.length).toBe(143 * COPIES);
    expect(kinds.find((kind) => kind.id === 'k:pn|MS-0304-ZN')?.pieces.length).toBe(42 * COPIES);
    expect(intake.steps.length).toBe(STEPS);
    expect(intake.lines.length).toBe(STEPS * 5);
  });

  it('a new draft is made within its budget', () => {
    // The first time: nothing about this model's groups or these names has been worked out before.
    const start = clock();
    draft = newDraft(intake, big, { ...SEED, name: 'made-up.xlsx' });
    const took = clock() - start;
    const again = clock();
    newDraft(intake, big, { ...SEED, name: 'made-up.xlsx' });
    const second = clock() - again;
    process.stdout.write(`\nscale: newDraft of 300 rows against 2,860 parts took ${took.toFixed(0)} ms the first time, ${second.toFixed(0)} ms the second (budget 1500 ms)\n`);
    expect(draft.rows.length).toBe(STEPS * 5);
    // The twelve parts taken whole are settled by the tool; the screws and the names are asked about.
    expect(draft.rows.filter((row) => row.by === 'tool').length).toBe(WHOLE.length);
    expect(took).toBeLessThan(1500);
  });

  it('one action, with the open questions and the check of the built guide, is done within its budget', () => {
    const row = draft.rows[151]?.key ?? '';
    let worst = 0;
    let now = draft;
    for (let n = 0; n < 5; n++) {
      const start = clock();
      now = reduceDraft(now, { type: 'name', row, name: `Renamed ${n}` }, { parts: big, kinds }).draft;
      const questions = openQuestions(now, big, kinds);
      const problems = checkGuide(buildGuide(now, big, 'preview').guide, big);
      worst = Math.max(worst, clock() - start);
      expect(questions.length).toBeGreaterThan(0);
      expect(problems.filter((problem) => problem.level === 'fail')).toEqual([]);
    }
    process.stdout.write(`scale: one action + openQuestions + check of the built guide took at most ${worst.toFixed(0)} ms (budget 300 ms)\n`);
    expect(worst).toBeLessThan(300);
  });

  it('200 undo steps hold one changed step each, not 200 drafts', () => {
    const drafts: DraftFile[] = [draft];
    let now = draft;
    for (let n = 0; n < 200; n++) {
      const step = now.steps[n % STEPS]?.id ?? '';
      now = reduceDraft(now, { type: 'step-words', step, field: 'text', value: `Changed ${n}.` }, { parts: big, kinds }).draft;
      drafts.push(now);
    }
    expect(drafts.length).toBe(201);
    const steps = new Set(drafts.flatMap((each) => each.steps));
    const rows = new Set(drafts.flatMap((each) => each.rows));
    // 60 steps to start with, and one new step object per action. No row was touched, so the 300 rows are shared by all 201 drafts.
    expect(steps.size).toBe(STEPS + 200);
    expect(rows.size).toBe(STEPS * 5);
    expect(new Set(drafts.map((each) => each.intake)).size).toBe(1);
    expect(new Set(drafts.map((each) => each.tools)).size).toBe(1);
    // Undo is the draft before: the first draft still says what it said.
    expect(draft.steps.every((step) => step.text === undefined)).toBe(true);
    expect(now.steps[0]?.text).toBe('Changed 180.');
  });
});
