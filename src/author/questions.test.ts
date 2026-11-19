// Every question, from a small draft typed here, with its exact sentence and its answers; what
// "ready" means; and that each failure of the viewer's checker is headed off by a question.
import { describe, expect, it } from 'vitest';
import { checkGuide } from '../guide/check';
import { gridFromRows } from '../ingest/grid';
import { findHeader, mapColumns } from '../ingest/headers';
import { kindsOf } from '../ingest/kinds';
import { readStepSheet } from '../ingest/stepSheet';
import type { PartsFile } from '../schema/parts';
import { buildGuide } from './build';
import { newDraft, type DraftFile } from './draft';
import { recheckModel } from './fromGuide';
import { aliasOffer, cableEndChoices, isReady, lookAtChoices, namedProblem, openQuestions, partsNotMentioned, worthChecking, type Question } from './questions';
import { reduceDraft, type DraftAction } from './reduce';
import { applyAll, SEED, sheetDraft, standinModel, textDraft, typed } from './testkit';

const model = standinModel();
const { parts, kinds } = model;
const P = 'standin-4u#0';
const asked = (draft: DraftFile): Question[] => openQuestions(draft, parts, kinds);
const about = (draft: DraftFile, n: number): Question | undefined => asked(draft).find((question) => question.row === typed(n));
const coded = (draft: DraftFile, code: string): Question | undefined => asked(draft).find((question) => question.code === code);
const labels = (question: Question | undefined): string[] => question?.answers.map((answer) => answer.label) ?? [];
const act = (draft: DraftFile, ...actions: DraftAction[]): DraftFile => applyAll(draft, actions, model);
const failures = (draft: DraftFile, mode: 'final' | 'preview'): string[] => checkGuide(buildGuide(draft, parts, mode).guide, parts).filter((problem) => problem.level === 'fail').map((problem) => problem.code);
const CABLE = ['Step', 'Instruction', 'Part number', 'Part name', 'Quantity', 'Cable from part', 'Cable from label', 'Cable to part', 'Cable to label', 'Not in the 3D model'];

describe('what a row is', () => {
  it('ROW_NO_MATCH', () => {
    const question = about(sheetDraft([[1, 'Fit it', '', 'Wobble plate', 1]]), 1);
    expect(question).toMatchObject({ code: 'ROW_NO_MATCH', message: 'Nothing in the model matches "Wobble plate".' });
    expect(labels(question)).toEqual(['Choose a part', 'It is not in the 3D model', 'Leave this row out']);
    // The first answer opens the chooser; the others act at once, and say what readers will be told.
    expect(question?.answers[0]).toEqual({ id: 'choose', label: 'Choose a part', opens: 'chooser' });
    expect(question?.answers[1]).toMatchObject({ tells: 'The guide will list it with no picture.', action: { type: 'no-shape', row: typed(1), qty: 1 } });
    expect(question?.answers[2]).toMatchObject({ tells: 'The guide will not mention it.', action: { type: 'out', row: typed(1) } });
  });

  it('ROW_PN_NOT_FOUND', () => {
    const question = about(sheetDraft([[1, 'Plug it in', 'CBL-PWEX-1136', 'Mainboard power cable', 1]]), 1);
    expect(question).toMatchObject({ code: 'ROW_PN_NOT_FOUND', message: 'Part number CBL-PWEX-1136 is not in the model. By name this could be CBL-PWEX-1040_CABLE-GPU-POWER (67 in 100).' });
    expect(labels(question)).toEqual(['It is not in the 3D model', 'Choose a part', 'Leave this row out']);
  });

  it('ROW_UNSURE: one likely part, or a tie', () => {
    const lid = about(sheetDraft([[1, 'Close the lid', '', 'Lid', 1]]), 1);
    expect(lid).toMatchObject({ code: 'ROW_UNSURE', message: '"Lid" looks like TOP-LID (75 in 100). Is that right?' });
    expect(labels(lid)).toEqual(['Yes, it is TOP-LID', 'Choose another part']);
    const bracket = about(sheetDraft([[1, 'Fit the brackets', '', 'Bracket', 2]]), 1);
    expect(bracket).toMatchObject({ code: 'ROW_UNSURE', message: '"Bracket" could be BRACKET (2 in the model, the first: rear left, at the bottom) or BRACKET (1 in the model, rear right, at the bottom). Choose one.' });
    // (Two parts of one name: each answer says what tells it from the other, as the sentence does.)
    expect(labels(bracket)).toEqual(['BRACKET, 2 in the model, the first: rear left, at the bottom', 'BRACKET, 1 in the model, rear right, at the bottom', 'Choose another part']);
  });

  it('ROW_PN_NEAR: one character, a look-alike, an ending', () => {
    const tail = ' It may be the same part with a typing slip, or another part.';
    const oneOff = about(sheetDraft([[1, 'Fit the memory', 'M321R8GA0BB0-CQKZI', 'Memory module', 16]]), 1);
    expect(oneOff).toMatchObject({ code: 'ROW_PN_NEAR', message: `Part number M321R8GA0BB0-CQKZI is not in the model. M321R8GA0BB0-CQKZJ is, and one character is different.${tail}` });
    expect(labels(oneOff)).toEqual(["It is this part. Use the model's number", 'It is this part. Keep my number', 'It is another part']);
    expect(about(sheetDraft([[1, 'Fit the panel', 'MCP-21O-41808-0B', 'Front panel', 1]]), 1)?.message).toBe(`Part number MCP-21O-41808-0B is not in the model. MCP-210-41808-0B is, and differs only by a letter O where the model has a zero.${tail}`);
    expect(about(sheetDraft([[1, 'Fit the fans', 'FAN-O218L4', 'Fan', 6]]), 1)?.message).toBe(`Part number FAN-O218L4 is not in the model. FAN-0218L4 is, and differs only by a letter O where the model has a zero.${tail}`);
    expect(about(sheetDraft([[1, 'Fit the panel', 'MCP-210-41808', 'Front panel', 1]]), 1)?.message).toBe(`Part number MCP-210-41808 is not in the model. MCP-210-41808-0B is, and the model's number is the same with "-0B" on the end.${tail}`);
    expect(about(sheetDraft([[1, 'Fit the panel', 'MCP-210-41808-0B-X1', 'Front panel', 1]]), 1)?.message).toBe(`Part number MCP-210-41808-0B-X1 is not in the model. MCP-210-41808-0B is, and your number is the same with "-X1" on the end.${tail}`);
  });

  it('ROW_PN_NAME_DISAGREE', () => {
    const draft = sheetDraft([[1, 'Seat both processors', 'SNK-P0088AP4', 'Processor', 2]]);
    const question = about(draft, 1);
    expect(question).toMatchObject({ code: 'ROW_PN_NAME_DISAGREE', message: 'The part number SNK-P0088AP4 belongs to the heatsinks in the model, but the name "Processor" fits PK8071305072902_CPU.' });
    expect(labels(question)).toEqual(['It is the processor: the number is wrong', 'It is the heatsink: the name is wrong', 'Choose another part']);
    // "The number is wrong": the processors, under the model's own number; what the file said is kept.
    const fixed = act(draft, question?.answers[0]?.action as DraftAction);
    expect(fixed.rows[0]).toMatchObject({ pn: 'PK8071305072902', pnFrom: 'model', said: { pn: 'SNK-P0088AP4' }, by: 'author', use: { kind: 'k:pn|PK8071305072902', pieces: [`${P}/cpu-0#0`, `${P}/cpu-1#0`] } });
    // "The name is wrong": the heatsinks, with the number as written.
    const other = act(draft, question?.answers[1]?.action as DraftAction);
    expect(other.rows[0]).toMatchObject({ pn: 'SNK-P0088AP4', pnFrom: 'file', use: { kind: 'k:pn|SNK-P0088AP4' } });
  });

  it('ROW_INSIDE_BUILT', () => {
    const question = about(sheetDraft([[1, 'Lower the GPU board', '', 'GPU board', 1]]), 1);
    expect(question).toMatchObject({ code: 'ROW_INSIDE_BUILT', message: '"GPU board" matches GPU-PCB, which is part of 900-21010-0040_GPU-MODULE. The model treats that as one ready-built piece.' });
    expect(labels(question)).toEqual(['Choose another part', 'Use the whole ready-built piece', 'It is not in the 3D model']);
    expect(question?.answers[1]?.action).toEqual({ type: 'bind', row: typed(1), kind: 'k:built|pn|900-21010-0040' });
  });

  it('ROW_NO_NAME, with the CAD name as a hint only', () => {
    const draft = sheetDraft([[1, 'Fit the fans', 'FAN-0218L4', '', 6]]);
    const question = about(draft, 1);
    expect(question).toMatchObject({ code: 'ROW_NO_NAME', message: 'This row has a part number but no name. Type the name people will read. In the CAD file it is called FAN-0218L4_FAN-MODULE.' });
    expect(question?.answers).toEqual([{ id: 'name', label: 'Use this name', opens: 'field' }]);
    // The tool never writes the name itself: the row stays open until the author types one.
    expect(draft.rows[0]).toMatchObject({ name: '', by: null });
    expect(about(act(draft, { type: 'name', row: typed(1), name: 'Fan' }), 1)).toBeUndefined();
  });

  it('ROW_VALUE: a quantity that could not be read as a number of parts', () => {
    const draft = sheetDraft([[1, 'Fit the fans', 'FAN-0218L4', 'Fan', '1,000']]);
    const question = about(draft, 1);
    expect(question?.code).toBe('ROW_VALUE');
    expect(question?.message).toBe(draft.intake?.notes.find((note) => note.code.startsWith('QTY_'))?.message);
    expect(question?.message).toContain('"1,000"');
    expect(labels(question)).toEqual(['Use this', 'It is not in the 3D model']);
    // Typing the number answers it, and the row then goes on to its own questions.
    const typedIn = act(draft, { type: 'set-qty', row: typed(1), qty: 6 });
    expect(about(typedIn, 1)).toBeUndefined();
    expect(typedIn.rows[0]).toMatchObject({ want: 6, by: 'author' });
    expect(about(sheetDraft([[1, 'Grease it', '', 'Grease', 'as required']]), 1)?.message).toContain('as required');
  });
});

describe('which ones, and the order', () => {
  it('ROW_QTY_DIFFERS, ROW_QTY_MISSING, ROW_WHICH_OFFER, ROW_WHICH, ROW_SHARED', () => {
    expect(about(sheetDraft([[1, 'Fit the memory', 'M321R8GA0BB0-CQKZJ', 'Memory module', 12]]), 1)).toMatchObject({ code: 'ROW_QTY_DIFFERS', message: 'Your file says 12. The model has 16 of these.' });
    expect(about(sheetDraft([[1, 'Fit the memory', 'M321R8GA0BB0-CQKZJ', 'Memory module', 18]]), 1)).toMatchObject({ code: 'ROW_QTY_DIFFERS', message: 'Your file says 18. The model has 16 of these.' });
    expect(about(sheetDraft([[1, 'Fit the fans', 'FAN-0218L4', 'Fan', '']]), 1)).toMatchObject({ code: 'ROW_QTY_MISSING', message: 'Your file gives no quantity for this row. The model has 6 of these.' });
    const board = sheetDraft([
      [1, 'Fit the mainboard', 'MBD-X13DEG-QT', 'Mainboard', 1],
      ['', '', 'MS-0304-ZN', 'Screw M3 x 4 mm', 9],
      [2, 'Fit six more', 'MS-0304-ZN', 'Screw M3 x 4 mm', 6],
    ]);
    expect(about(board, 2)).toMatchObject({ code: 'ROW_WHICH_OFFER', message: 'The model says these 9 hold down the mainboard, which this step fits.' });
    expect(about(board, 3)).toMatchObject({ code: 'ROW_WHICH', message: 'This row needs 6 of the 42 in the model. Choose which.' });
    expect(labels(about(board, 3))).toEqual(['Choose which']);
    // The author gives the second row screws the first row has already been given.
    const clash = act(board, { type: 'yes', row: typed(2) }, { type: 'pieces', row: typed(3), pieces: [16, 17, 18, 25, 26, 27].map((n) => `${P}/screw-${n}#0`) });
    expect(about(clash, 3)).toMatchObject({ code: 'ROW_SHARED', message: '3 of these are already used by step 1: "Screw M3 x 4 mm". A part is fitted once.' });
    expect(labels(about(clash, 3))).toEqual(['Choose other parts', 'Go to that row']);
  });

  it('ROW_ORDER_WORDS: the tool never numbers parts', () => {
    const draft = sheetDraft(
      [
        [1, 'Fit the mainboard', 'MBD-X13DEG-QT', 'Mainboard', 1, ''],
        ['', '', 'MS-0304-ZN', 'Screw M3 x 4 mm', 9, 'Middle first, then the corners.'],
      ],
      ['Step', 'Instruction', 'Part number', 'Part name', 'Quantity', 'Tightening order'],
    );
    const chosen = act(draft, { type: 'yes', row: typed(2) });
    const question = about(chosen, 2);
    expect(question).toMatchObject({ code: 'ROW_ORDER_WORDS', message: 'Your file gives an order in words. The picture can number the 9 parts only if you put them in that order.' });
    expect(question?.answers.map((answer) => [answer.label, answer.tells, answer.opens])).toEqual([
      ['Keep the words only', 'The sentence will be added to the details of the step.', undefined],
      ['Put them in order', undefined, 'which'],
    ]);
    expect(chosen.rows[1]).toMatchObject({ numbered: false, by: null });
    const kept = act(chosen, { type: 'order-words-only', row: typed(2) });
    expect(buildGuide(kept, parts, 'preview').guide.steps[0]).toMatchObject({ text: 'Middle first, then the corners.', items: [{ use: 'mainboard', qty: 1 }, { use: 'screw-m3-x-4-mm', qty: 9 }] });
  });
});

describe('cables', () => {
  it('ROW_CABLE_MANY', () => {
    const question = about(sheetDraft([[1, 'Plug in the cables', 'CBL-PWEX-1040', 'GPU power cable', 2]]), 1);
    expect(question).toMatchObject({ code: 'ROW_CABLE_MANY', message: 'This row is 2 cables. A cable step shows one cable at a time.' });
    expect(labels(question)).toEqual(['Make 2 rows', 'This is not a cable']);
  });

  it('ROW_CABLE_ENDS: both connectors, each a part and what is printed there', () => {
    const none = about(sheetDraft([[1, 'Plug in the fan cable', '', 'Fan cable', 1]]), 1);
    expect(none).toMatchObject({ code: 'ROW_CABLE_ENDS', message: 'A cable needs both of its connectors named: the part and what is printed there. This row names neither.' });
    expect(labels(none)).toEqual(['Name both connectors', 'Leave this cable out', 'It arrives fitted']);
    const one = sheetDraft(
      [
        [1, 'Fit the mainboard', 'MBD-X13DEG-QT', 'Mainboard', 1, '', '', '', '', ''],
        [2, 'Plug in the fan cable', '', 'Fan cable', 1, 'Mainboard', 'FAN', '', '', ''],
      ],
      CABLE,
    );
    expect(about(one, 2)?.message).toBe('A cable needs both of its connectors named: the part and what is printed there. This row names one.');
    // A cable that arrives fitted is not drawn by a step, so it needs no connectors.
    expect(about(act(one, { type: 'row-to-step', row: typed(2), step: 'fitted' }), 2)).toBeUndefined();
  });

  const cableSheet = (toPart: string): DraftFile =>
    sheetDraft(
      [
        [1, 'Fit the mainboard', 'MBD-X13DEG-QT', 'Mainboard', 1, '', '', '', '', ''],
        [2, 'Paste', '', 'Thermal paste', 1, '', '', '', '', 'yes'],
        [3, 'Plug in the fan cable', '', 'Fan cable', 1, 'Mainboard', 'FAN', toPart, 'IN', ''],
        [4, 'Lower the GPU board', '', 'GPU board', 1, '', '', '', '', ''],
      ],
      CABLE,
    );

  it('an end that names exactly one row of the draft is tied to it, with no question', () => {
    const draft = cableSheet('Mainboard');
    expect(draft.rows[2]?.cable).toEqual({ from: { row: typed(1), label: 'FAN' }, to: { row: typed(1), label: 'IN' } });
    expect(about(draft, 3)).toBeUndefined();
  });

  it('ROW_CABLE_END_UNKNOWN', () => {
    const question = about(cableSheet('PDB'), 3);
    expect(question).toMatchObject({ code: 'ROW_CABLE_END_UNKNOWN', message: '"PDB" is not a part this guide has fitted by this step. Choose the part the cable plugs into.', about: 'to' });
    expect(labels(question)).toEqual(['Use this part']);
  });

  it('ROW_CABLE_END_NO_SHAPE', () => {
    expect(about(cableSheet('Thermal paste'), 3)).toMatchObject({ code: 'ROW_CABLE_END_NO_SHAPE', message: 'This cable plugs into "Thermal paste", which is not in the 3D model. Choose a part the picture can show.' });
  });

  it('ROW_CABLE_END_LATER, said in the author\'s own names before the checker would say it', () => {
    const draft = act(cableSheet('GPU board'), { type: 'bind', row: typed(4), kind: 'k:name|GPU-BASEBOARD|g0024' });
    const question = about(draft, 3);
    expect(question).toMatchObject({ code: 'ROW_CABLE_END_LATER', message: 'This cable plugs into "GPU board", which is only fitted in step 4.' });
    expect(labels(question)).toEqual(['Go to step 4', 'Move this row to step 4']);
    const moved = act(draft, question?.answers[1]?.action as DraftAction);
    expect(about(moved, 3)).toBeUndefined();
    expect(moved.steps[3]?.rows).toEqual([typed(4), typed(3)]);
  });
});

describe('steps and the whole guide', () => {
  it('STEP_SUGGESTED, STEP_NO_INSTRUCTION and FITTED_SUGGESTED, for a parts list', () => {
    const draft = sheetDraft(
      [
        ['', 'Case', 1],
        ['FAN-0218L4', 'Fan', 6],
      ],
      ['Part number', 'Description', 'Qty'],
      'bom',
    );
    expect(coded(draft, 'FITTED_SUGGESTED')).toMatchObject({ message: 'The tool suggests this arrives already fitted: Case.' });
    expect(labels(coded(draft, 'FITTED_SUGGESTED'))).toEqual(['Yes, it arrives fitted', 'Move it to a step']);
    const none = coded(draft, 'STEP_NO_INSTRUCTION');
    expect(none).toMatchObject({ step: 'step-1', message: 'This step has no instruction yet. Type one, or use the part name.' });
    expect(none?.answers.map((answer) => [answer.label, answer.tells])).toEqual([['Use this', undefined], ['Use the part name as the instruction', 'It will read: Fan.']]);
    expect(coded(draft, 'STEP_SUGGESTED')).toMatchObject({ message: 'This step was put here by the tool, not taken from your file. Check it, then press "This step is right".' });
    expect(labels(coded(draft, 'STEP_SUGGESTED'))).toEqual(['This step is right']);
    expect(coded(draft, 'GUIDE_NO_TITLE')).toMatchObject({ message: 'The guide needs a name people will read, such as "4U GPU server".' });
    // The tool never writes an instruction: the title is empty until the author presses or types.
    expect(draft.steps[0]?.title).toBe('');
    expect(act(draft, { type: 'title-from-part', step: 'step-1' }).steps[0]?.title).toBe('Fan');
  });

  it('STEP_READ, STEP_REFERS and CALLOUT_PLACED, for text read by patterns', () => {
    const draft = textDraft(['Fan swap', '', '1. Insert the fans (P/N FAN-0218L4). Repeat for the second fan wall.', '', 'WARNING: Keep fingers clear of the blades.', '', '2. Close the lid.'].join('\n'));
    expect(draft.steps.map((step) => step.title)).toEqual(['Insert the fans', 'Close the lid']);
    expect(coded(draft, 'STEP_READ')).toMatchObject({ message: 'This step was read from your text. Check its title, parts, tool, torque and warnings against your document, then press "This step is right".' });
    const refers = coded(draft, 'STEP_REFERS');
    expect(refers?.message).toMatch(/^This step says "Repeat for the second fan wall\.?"\. The guide cannot repeat or jump between steps by itself\.$/);
    expect(labels(refers)).toEqual(['Edit the words', 'Keep it as written']);
    const placed = coded(draft, 'CALLOUT_PLACED');
    expect(placed).toMatchObject({ step: draft.steps[1]?.id, message: 'A warning stood between steps 1 and 2 in your file. It is shown at step 2.' });
    expect(labels(placed)).toEqual(['Yes, at step 2', 'Show it at step 1']);
    // "Show it at step 1" moves it and answers the question.
    const moved = act(draft, placed?.answers[1]?.action as DraftAction);
    expect(moved.steps.map((step) => step.before.length)).toEqual([1, 0]);
    expect(coded(moved, 'CALLOUT_PLACED')).toBeUndefined();
    // "Keep it as written" answers the other.
    expect(coded(act(draft, refers?.answers[1]?.action as DraftAction), 'STEP_REFERS')).toBeUndefined();
    // So does editing the words.
    expect(coded(act(draft, { type: 'step-words', step: draft.steps[0]?.id ?? '', field: 'text', value: 'Do the same on the other side.' }), 'STEP_REFERS')).toBeUndefined();
  });

  it('STEP_WHERE: nothing in the step has a shape, or what it looks at is fitted later', () => {
    const draft = sheetDraft(
      [
        [1, 'Put on the paste', '', 'Thermal paste', 1, 'yes'],
        [2, 'Seat both processors', 'PK8071305072902', 'Processor', 2, ''],
      ],
      ['Step', 'Instruction', 'Part number', 'Part name', 'Quantity', 'Not in the 3D model'],
    );
    expect(coded(draft, 'STEP_WHERE')).toMatchObject({ step: draft.steps[0]?.id, message: 'Nothing in this step has a shape in the model. Choose what the picture should look at.' });
    expect(labels(coded(draft, 'STEP_WHERE'))).toEqual(['Look at this']);
    // The author points it at the processors, which are only fitted in step 2.
    const later = act(draft, { type: 'step-at', step: draft.steps[0]?.id ?? '', rows: [typed(2)] });
    expect(coded(later, 'STEP_WHERE')?.message).toBe('Step 1 looks at "Processor", which is now fitted later.');
    // With the steps the other way round it is answered.
    expect(coded(act(later, { type: 'move-step', step: later.steps[0]?.id ?? '', by: 1 }), 'STEP_WHERE')).toBeUndefined();
  });

  it('STEP_TORQUE: a torque that could not be read as one value', () => {
    const draft = sheetDraft([[1, 'Close the lid', '', 'Lid', 1, 'TOP-LID', '0.5 to 0.7 Nm']], ['Step', 'Instruction', 'Part number', 'Part name', 'Quantity', 'Name in the CAD file', 'Torque']);
    const question = coded(draft, 'STEP_TORQUE');
    expect(question?.message).toContain('0.5 to 0.7 Nm');
    expect(question?.message).toContain('range');
    // (Sixth round, screens: the answer that writes no torque is called by what it does; in a spreadsheet the words stood in a cell. It was 'Remove the torque'.)
    expect(labels(question)).toEqual(['Use this', 'No torque from this cell']);
    expect(question?.answers[1]?.tells).toBe('The guide will show no torque from it.');
    expect(draft.steps[0]?.torque).toEqual([]);
    // Typing one value answers it; so does "No torque from this cell".
    const one = act(draft, { type: 'torque', step: draft.steps[0]?.id ?? '', index: 0, value: { value: 0.6, unit: 'Nm', row: null } });
    expect(coded(one, 'STEP_TORQUE')).toBeUndefined();
    expect(one.steps[0]?.torque).toMatchObject([{ value: 0.6, unit: 'Nm', row: null }]);
    expect(coded(act(draft, question?.answers[1]?.action as DraftAction), 'STEP_TORQUE')).toBeUndefined();
  });

  it('NOTE_CHECK: what the reader noted and the author must have seen', () => {
    const grid = gridFromRows(
      [
        ['Step', 'Instruction', 'Part number', 'Part name', 'Quantity'],
        ['1', 'Fit the fans', 'FAN-0218L4', 'Fan', '6'],
        ['2', 'Old step', 'FAN-0218L4', 'Fan', '6'],
      ],
      { sheet: 'Steps', hiddenRows: [3] },
    );
    const header = findHeader(grid);
    if (!header) throw new Error('no heading row');
    const draft = newDraft(readStepSheet(grid, mapColumns(grid, header, 'steps'), { name: 'hidden.xlsx', type: 'xlsx', sheet: 'Steps' }), parts, { ...SEED, name: 'hidden.xlsx' });
    const question = coded(draft, 'NOTE_CHECK');
    expect(question).toMatchObject({ message: '1 hidden row was left out (row 3).' });
    expect(labels(question)).toEqual(['I have seen this']);
    expect(coded(act(draft, question?.answers[0]?.action as DraftAction), 'NOTE_CHECK')).toBeUndefined();
  });

  it('PARTS_NOT_MENTIONED: an open list, and "All the rest arrive fitted"', () => {
    const draft = sheetDraft([[1, 'Fit the fans', 'FAN-0218L4', 'Fan', 6]]);
    // The model has 143 parts; the file names the six fans.
    expect(coded(draft, 'PARTS_NOT_MENTIONED')).toMatchObject({ message: '137 parts of the model are not in your file.' });
    expect(labels(coded(draft, 'PARTS_NOT_MENTIONED'))).toEqual(['All the rest arrive fitted']);
    const list = partsNotMentioned(draft, parts, kinds);
    expect(list.reduce((sum, each) => sum + each.parts.length, 0)).toBe(137);
    expect(list.find((each) => each.cad === 'MS-0304-ZN_SCREW-M3X4')).toMatchObject({ pieces: 42, pn: 'MS-0304-ZN' });
    expect(list.some((each) => each.cad === 'FAN-0218L4_FAN-MODULE')).toBe(false);
    const rest = act(draft, { type: 'rest-fitted' });
    expect(coded(rest, 'PARTS_NOT_MENTIONED')).toBeUndefined();
    expect(buildGuide(rest, parts, 'final').guide.unlisted).toBe('fitted');
  });

  it('a part a step\'s text mentions while none of its rows uses it must be answered before "All the rest arrive fitted"', () => {
    const draft = textDraft(['Lid', '', '1. Close the lid (P/N MS-0304-ZN is the screw). Mind the top lid as it comes down.'].join('\n'));
    const tagged = partsNotMentioned(draft, parts, kinds).filter((each) => each.mentioned);
    expect(tagged.map((each) => [each.cad, each.mentioned?.number, each.mentioned?.answered])).toContainEqual(['TOP-LID', 1, false]);
    const question = coded(draft, 'PARTS_NOT_MENTIONED');
    expect(question?.answers[0]).toMatchObject({ label: 'All the rest arrive fitted', tells: 'Answer the parts a step mentions first.' });
    expect(question?.answers[0]?.action).toBeUndefined();
  });

  it('GUIDE_NO_STEPS: a file in which everything arrives fitted', () => {
    const fittedOnly = sheetDraft([['fitted', '', 'FAN-0218L4', 'Fan', 6]]);
    expect(coded(fittedOnly, 'GUIDE_NO_STEPS')).toMatchObject({ message: 'The guide has no steps yet. Add a step, or move a part out of "arrives fitted".' });
    expect(labels(coded(fittedOnly, 'GUIDE_NO_STEPS'))).toEqual(['Add a step']);
    expect(coded(act(fittedOnly, { type: 'add-step', after: null }), 'GUIDE_NO_STEPS')).toBeUndefined();
  });
});

describe('ready', () => {
  it('only when nothing is open and the checker has no failure', () => {
    const draft = sheetDraft([[1, 'Fit the fans', 'FAN-0218L4', 'Fan', 6]]);
    expect(isReady(draft, parts, kinds)).toMatchObject({ ready: false, faults: [] });
    expect(isReady(draft, parts, kinds).open.map((question) => question.code)).toEqual(['GUIDE_NO_TITLE', 'PARTS_NOT_MENTIONED']);
    const done = act(draft, { type: 'about', title: 'Fan swap' }, { type: 'rest-fitted' });
    expect(isReady(done, parts, kinds)).toEqual({ ready: true, open: [], faults: [] });
    expect(failures(done, 'final')).toEqual([]);
  });
});

describe('each failure of the checker is headed off by a question', () => {
  /** The question is open, so the guide cannot be saved; and neither build of the draft carries the failure. */
  const headedOff = (draft: DraftFile, code: string, failure: string[]): void => {
    expect(asked(draft).map((question) => question.code)).toContain(code);
    expect(isReady(draft, parts, kinds).ready).toBe(false);
    for (const mode of ['final', 'preview'] as const) for (const each of failure) expect(failures(draft, mode), `${each} in the ${mode} build`).not.toContain(each);
  };

  it('STEP_NOTHING_TO_SHOW and AT_NOT_FITTED: STEP_WHERE', () => {
    const draft = sheetDraft(
      [
        [1, 'Seat both processors', 'PK8071305072902', 'Processor', 2, ''],
        [2, 'Put on the paste', '', 'Thermal paste', 1, 'yes'],
      ],
      ['Step', 'Instruction', 'Part number', 'Part name', 'Quantity', 'Not in the 3D model'],
    );
    expect(failures(draft, 'final')).toContain('STEP_NOTHING_TO_SHOW'); // what the checker would say, if the draft could be saved as it is
    headedOff(act(draft, { type: 'about', title: 'T' }), 'STEP_WHERE', []);
    const early = act(draft, { type: 'move-step', step: draft.steps[1]?.id ?? '', by: -1 }, { type: 'step-at', step: draft.steps[1]?.id ?? '', rows: [typed(1)] });
    expect(failures(early, 'final')).toContain('AT_NOT_FITTED');
    headedOff(early, 'STEP_WHERE', []);
    expect(failures(early, 'preview')).not.toContain('AT_NOT_FITTED');
  });

  it('CABLE_ENDS: ROW_CABLE_ENDS and ROW_CABLE_END_NO_SHAPE', () => {
    headedOff(sheetDraft([[1, 'Plug in the fan cable', '', 'Fan cable', 1]]), 'ROW_CABLE_ENDS', ['CABLE_ENDS']);
    const noShape = sheetDraft(
      [
        [1, 'Paste', '', 'Thermal paste', 1, '', '', '', '', 'yes'],
        [2, 'Plug in the fan cable', '', 'Fan cable', 1, 'Thermal paste', 'A', 'Thermal paste', 'B', ''],
      ],
      CABLE,
    );
    headedOff(noShape, 'ROW_CABLE_END_NO_SHAPE', ['CABLE_ENDS']);
  });

  it('CABLE_END_NOT_FITTED: ROW_CABLE_END_LATER', () => {
    const draft = sheetDraft(
      [
        [1, 'Plug in the fan cable', '', 'Fan cable', 1, 'Mainboard', 'FAN', 'Mainboard', 'IN', ''],
        [2, 'Fit the mainboard', 'MBD-X13DEG-QT', 'Mainboard', 1, '', '', '', '', ''],
      ],
      CABLE,
    );
    headedOff(draft, 'ROW_CABLE_END_LATER', ['CABLE_END_NOT_FITTED']);
  });

  it('CABLE_NOT_ONE: ROW_CABLE_MANY', () => {
    headedOff(sheetDraft([[1, 'Plug in the cables', 'CBL-PWEX-1040', 'GPU power cable', 2]]), 'ROW_CABLE_MANY', ['CABLE_NOT_ONE']);
  });

  it('PART_TWICE: ROW_SHARED', () => {
    const draft = act(
      sheetDraft([
        [1, 'Fit the heatsinks', 'SNK-P0088AP4', 'Heatsink', 2],
        [2, 'Fit them again', 'SNK-P0088AP4', 'Heatsink (again)', 2],
      ]),
      { type: 'pieces', row: typed(1), pieces: [`${P}/heatsink-0#0`, `${P}/heatsink-1#0`] },
      { type: 'pieces', row: typed(2), pieces: [`${P}/heatsink-0#0`, `${P}/heatsink-1#0`] },
    );
    headedOff(draft, 'ROW_SHARED', ['PART_TWICE']);
  });

  it('BINDING_ID_UNKNOWN: MODEL_CHANGED', () => {
    const draft = sheetDraft([[1, 'Fit the fans', 'FAN-0218L4', 'Fan', 6]]);
    const again: PartsFile = { ...parts, source: { ...parts.source, sha256: 'another' }, parts: parts.parts.map((part) => (part.inst === 'fan-3' ? { ...part, id: `${P}/fan-wall#0/blower-3#0` } : part)) };
    // What the checker would say about the guide as it was: written for another conversion, so not played at all;
    // and, were it written for this one, a part it names is missing.
    expect(checkGuide(buildGuide(draft, parts, 'preview').guide, again).map((problem) => problem.code)).toEqual(['BUILT_FOR_OTHER']);
    const sameConversion = { ...buildGuide(draft, parts, 'preview').guide, builtFor: { sha256: 'another', parts: again.parts.length } };
    expect(checkGuide(sameConversion, again).map((problem) => problem.code)).toContain('BINDING_ID_UNKNOWN');
    const { draft: checked, reopened } = recheckModel(draft, again);
    expect(reopened).toEqual([typed(1)]);
    const questions = openQuestions(checked, again, kindsOf(again));
    expect(questions[0]).toMatchObject({ code: 'MODEL_CHANGED', message: 'The model was converted again since this draft was started. 1 row no longer finds the same parts and needs you again, in step 1 "Fit the fans". Every word you wrote is kept.' });
    expect(questions[0]?.answers).toEqual([{ id: 'first', label: 'Show me the first', opens: 'row', target: typed(1) }]);
    // The row is asked again, with what it found before; nothing was pointed anywhere else.
    expect(questions[1]).toMatchObject({ code: 'ROW_UNSURE', row: typed(1), message: '"Fan" found FAN-0218L4_FAN-MODULE before the model was converted again. Is that still right?' });
    expect(checked.rows[0]).toMatchObject({ use: null, by: null });
    expect(checkGuide(buildGuide(checked, again, 'preview').guide, again).map((problem) => problem.code)).not.toContain('BINDING_ID_UNKNOWN');
  });

  it('FIELD_TYPE: an empty title or name, a quantity that is not a whole number, a torque of 0', () => {
    const draft = sheetDraft([[1, '', 'FAN-0218L4', '', 6]]);
    const codes = asked(draft).map((question) => question.code);
    expect(codes).toEqual(expect.arrayContaining(['GUIDE_NO_TITLE', 'STEP_NO_INSTRUCTION', 'ROW_NO_NAME']));
    for (const action of [
      { type: 'set-qty', row: typed(1), qty: 1.5 },
      { type: 'set-qty', row: typed(1), qty: 0 },
      { type: 'no-shape', row: typed(1), qty: -2 },
      { type: 'torque', step: draft.steps[0]?.id ?? '', index: 0, value: { value: 0, unit: 'Nm', row: null } },
      { type: 'name', row: typed(1), name: '   ' },
    ] as DraftAction[]) {
      const out = reduceDraft(draft, action, model);
      expect(out.draft).toBe(draft);
      expect(out.say).toBe('Nothing was changed.');
    }
  });

  it('QTY_MISMATCH: the builder writes the settled count, and keeps what the file said in a note', () => {
    const draft = act(sheetDraft([[1, 'Fit the memory', 'M321R8GA0BB0-CQKZJ', 'Memory module', 12]]), { type: 'use-all', row: typed(1) }, { type: 'about', title: 'T' }, { type: 'rest-fitted' });
    const { guide } = buildGuide(draft, parts, 'final');
    expect(guide.steps[0]?.items[0]).toMatchObject({ use: 'memory-module', qty: 16 });
    expect((guide.bindings['memory-module'] as unknown as { _review: unknown })._review).toEqual({ how: 'pn', which: 'all', by: 'author', said: { qty: 12 } });
    expect(failures(draft, 'final')).toEqual([]);
  });
});

describe('namedProblem and "Worth checking"', () => {
  const draft = act(
    sheetDraft([[1, 'Fit the memory', 'M321R8GA0BB0-CQKZI', 'Memory module', 16, '', '0.6 Nm']], ['Step', 'Instruction', 'Part number', 'Part name', 'Quantity', 'Name in the CAD file', 'Torque']),
    { type: 'bind', row: typed(1), kind: 'k:pn|M321R8GA0BB0-CQKZJ', pn: 'file' },
    { type: 'about', title: 'Memory' },
    { type: 'rest-fitted' },
  );

  it('the checker\'s own sentences, with the row\'s and the step\'s names in place of keys', () => {
    const problems = checkGuide(buildGuide(draft, parts, 'final').guide, parts);
    // "Keep my number": the checker's own PN_DIFFERS, under "Worth checking".
    const differs = problems.find((problem) => problem.code === 'PN_DIFFERS');
    expect(differs?.message).toBe('"memory-module" says part number M321R8GA0BB0-CQKZI; the CAD file says M321R8GA0BB0-CQKZJ.');
    expect(namedProblem(differs ?? problems[0]!, draft)).toBe('"Memory module" says part number M321R8GA0BB0-CQKZI; the CAD file says M321R8GA0BB0-CQKZJ.');
    const tool = problems.find((problem) => problem.code === 'TORQUE_NO_TOOL');
    expect(tool?.message).toBe('Step 1 ("fit-memory") gives a torque but names no tool.');
    expect(namedProblem(tool ?? problems[0]!, draft)).toBe('Step 1 gives a torque but names no tool.');
    for (const problem of problems) {
      const sentence = namedProblem(problem, draft);
      expect(sentence).not.toContain('memory-module');
      expect(sentence).not.toContain('fit-memory');
    }
  });

  it('lists the checker\'s warnings, rows matched by name, and what the reader noted; none of it holds anything up', () => {
    expect(isReady(draft, parts, kinds).ready).toBe(true);
    const worth = worthChecking(draft, parts, kinds);
    expect(worth.map((each) => each.code)).toEqual(expect.arrayContaining(['PN_DIFFERS', 'TORQUE_NO_TOOL']));
    expect(worth.find((each) => each.code === 'PN_DIFFERS')).toMatchObject({ row: typed(1), message: '"Memory module" says part number M321R8GA0BB0-CQKZI; the CAD file says M321R8GA0BB0-CQKZJ.' });
    const byName = worthChecking(sheetDraft([[1, 'Fit the heatsinks', '', 'Heatsink', 2]]), parts, kinds).find((each) => each.code === 'MATCHED_BY_NAME');
    expect(byName).toMatchObject({ row: typed(1), message: '"Heatsink" was matched by name to SNK-P0088AP4_HEATSINK (100 in 100).' });
  });
});

describe('"Worth checking": a row said to have no shape, against the names an exporter writes', () => {
  // The two lift handles renamed as some exporters name a bought part: the vendor's number inside the name, a version at the end.
  const handle = 'cots_Alder-Brandt_GN_425-8-88-BT v4';
  const exported: PartsFile = { ...parts, parts: parts.parts.map((part) => (part.name === 'LIFT-HANDLE' ? { ...part, name: handle } : part)) };
  const exportedKinds = kindsOf(exported);
  const HEADINGS = ['Step', 'Instruction', 'Part number', 'Part name', 'Quantity', 'Name in the CAD file', 'Not in the 3D model'];
  const draftOf = (rows: (string | number)[][]): DraftFile => {
    const grid = gridFromRows([HEADINGS, ...rows.map((row) => row.map(String))], { sheet: 'Steps' });
    const header = findHeader(grid);
    if (!header) throw new Error('a heading row');
    return newDraft(readStepSheet(grid, mapColumns(grid, header, 'steps'), { name: 'typed.xlsx', type: 'xlsx', sheet: 'Steps' }), exported, { ...SEED, name: 'typed.xlsx' });
  };
  const said = (draft: DraftFile) => worthChecking(draft, exported, exportedKinds).filter((each) => each.code === 'NOSHAPE_BUT_IN_MODEL').map((each) => [each.row, each.message]);

  it('the number written inside the CAD name, or the CAD name without its version: the line is given', () => {
    // (Before: neither row was given the line. The number was looked for only among the model's own numbers, and the
    // name only as written, version and all.)
    const draft = draftOf([
      [1, 'Fit the handles', 'GN 425-8-88-BT', 'Handle', 2, '', 'yes'],
      [2, 'Fit the handles again', '', 'Grip', 2, 'cots_Alder-Brandt_GN_425-8-88-BT', 'yes'],
      [3, 'Stick on the label', 'LBL-20417', 'Warranty label', 1, '', 'yes'],
    ]);
    expect(draft.rows.map((row) => row.use?.as)).toEqual(['noShape', 'noShape', 'noShape']);
    expect(said(draft)).toEqual([
      [typed(1), `Your file says "Handle" is not in the 3D model, but the model has 2 parts called ${handle}.`],
      [typed(2), `Your file says "Grip" is not in the 3D model, but the model has 2 parts called ${handle}.`],
    ]);
  });
});

describe('helpers for the screens', () => {
  it('after a hand match the page may ask, once, whether to remember the name', () => {
    const draft = sheetDraft([
      [1, 'Fit the air cover', '', 'Air cover', 1],
      [2, 'Fit the fans', 'FAN-0218L4', 'Fan', 6],
    ]);
    expect(aliasOffer(draft, typed(1), kinds)).toBeNull(); // not matched yet
    expect(aliasOffer(draft, typed(2), kinds)).toBeNull(); // matched by the tool, by its number
    const matched = act(draft, { type: 'yes', row: typed(1) });
    expect(aliasOffer(matched, typed(1), kinds)).toEqual({
      message: 'Remember that "Air cover" means AIR-SHROUD in this draft?',
      yes: { type: 'alias', row: typed(1), remember: true },
      no: { type: 'alias', row: typed(1), remember: false },
    });
    expect(aliasOffer(act(matched, { type: 'alias', row: typed(1), remember: false }), typed(1), kinds)).toBeNull();
    expect(aliasOffer(act(matched, { type: 'alias', row: typed(1), remember: true }), typed(1), kinds)).toBeNull();
  });

  it('lists what a step can look at and what a cable can plug into: rows with a shape that are in place by then', () => {
    const draft = sheetDraft([
      [1, 'Fit the mainboard', 'MBD-X13DEG-QT', 'Mainboard', 1],
      [2, 'Plug in the fan cable', '', 'Fan cable', 1],
      [3, 'Fit the fans', 'FAN-0218L4', 'Fan', 6],
    ]);
    expect(cableEndChoices(draft, parts, kinds, typed(2))).toEqual([{ row: typed(1), name: 'Mainboard' }]);
    expect(lookAtChoices(draft, parts, kinds, draft.steps[1]?.id ?? '')).toEqual([{ row: typed(1), name: 'Mainboard' }, { row: typed(2), name: 'Fan cable' }]);
    expect(lookAtChoices(draft, parts, kinds, 'no-such-step')).toEqual([]);
  });
});

describe('an indented parts list', () => {
  it('BOM_CHILD: a row under a ready-built piece that names a part inside it is kept, makes no step, and is said', () => {
    const draft = sheetDraft(
      [
        [1, '900-21010-0040', 'GPU module', 8],
        [2, '', 'GPU PCB', 8],
        [2, '', 'GPU shroud', 8],
        [1, 'FAN-0218L4', 'Fan', 6],
      ],
      ['Level', 'Part number', 'Description', 'Qty'],
      'bom',
    );
    const children = draft.rows.filter((row) => row.name === 'GPU PCB' || row.name === 'GPU shroud');
    expect(children.map((row) => [row.use, row.by])).toEqual([[{ as: 'out' }, 'tool'], [{ as: 'out' }, 'tool']]);
    // They are in no step, and nothing is asked about them.
    expect(draft.steps.flatMap((step) => step.rows).some((key) => children.some((row) => row.key === key))).toBe(false);
    expect(asked(draft).some((question) => children.some((row) => row.key === question.row))).toBe(false);
    expect(worthChecking(draft, parts, kinds).filter((each) => each.code === 'BOM_CHILD').map((each) => each.message)).toEqual(['Rows 3 and 4 are parts of 900-21010-0040_GPU-MODULE, which comes ready built.']);
    // The same name with no ready-built piece above it is a question like any other.
    const flat = sheetDraft([['', 'GPU PCB', 8]], ['Part number', 'Description', 'Qty'], 'bom');
    expect(asked(flat).find((question) => question.row === flat.rows[0]?.key)?.code).toBe('ROW_INSIDE_BUILT');
  });
});
