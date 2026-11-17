// The step spreadsheet reader. Every grid is built in code, and each test holds one mess.
import { describe, expect, it } from 'vitest';
import { gridFromRows, type Cell, type Grid } from './grid';
import { findHeader, mapColumns } from './headers';
import type { Intake } from './intake';
import { namesSeveralParts, readStepCell, readStepSheet } from './stepSheet';

type Loose = string | number | null | Cell;

function read(rows: Loose[][], options: Parameters<typeof gridFromRows>[1] = {}, about?: Grid): Intake {
  const grid = gridFromRows(rows, options);
  const header = findHeader(grid);
  if (!header) throw new Error('the test grid has no heading row');
  return readStepSheet(grid, mapColumns(grid, header, 'steps'), { name: 'test.xlsx', type: 'xlsx' }, about);
}

const stepsOf = (intake: Intake) => intake.steps.map((step) => [step.key, step.label, step.title?.value ?? null]);
const linesOf = (intake: Intake) => intake.lines.map((line) => [line.key, line.step, line.name?.value ?? line.pn?.value ?? null]);
const codes = (intake: Intake) => intake.notes.map((note) => `${note.level} ${note.code}`);

const HEAD = ['Step', 'Instruction', 'Part number', 'Part name', 'Quantity'];

describe('readStepCell', () => {
  const table: [string, string | null, number | null][] = [
    ['3', '3', 3],
    ['03', '3', 3],
    ['Step 3', '3', 3],
    ['S3', '3', 3],
    ['3a', '3a', 3],
    ['3.1', '3.1', 3.1],
    ['Op 12', '12', 12],
    ['Prep', 'Prep', null],
  ];
  for (const [text, label, number] of table) {
    it(`"${text}" is step ${label}`, () => {
      expect(readStepCell(text)).toEqual({ kind: 'step', label, number });
    });
  }
  for (const text of ['fitted', 'Fitted', 'pre-fitted', 'already fitted', '0']) {
    it(`"${text}" means the row arrives fitted`, () => {
      expect(readStepCell(text)).toEqual({ kind: 'fitted' });
    });
  }
  it('an empty cell is nothing', () => {
    expect(readStepCell('  ')).toBeNull();
  });
});

describe('readStepSheet: which rows are one step', () => {
  it('rows with the same Step cell, or an empty one, are one step', () => {
    const intake = read([
      HEAD,
      [1, 'Fit the mainboard', 'MBD-1', 'Mainboard', 1],
      [null, null, 'MS-1', 'Screw', 9],
      [1, null, 'W-1', 'Washer', 9],
      [2, 'Fit the lid', null, 'Lid', 1],
    ]);
    expect(stepsOf(intake)).toEqual([
      ['s:csv!2', '1', 'Fit the mainboard'],
      ['s:csv!5', '2', 'Fit the lid'],
    ]);
    expect(linesOf(intake)).toEqual([
      ['r:csv!2', 's:csv!2', 'Mainboard'],
      ['r:csv!3', 's:csv!2', 'Screw'],
      ['r:csv!4', 's:csv!2', 'Washer'],
      ['r:csv!5', 's:csv!5', 'Lid'],
    ]);
    expect(intake.notes).toEqual([]);
  });

  it('a Step cell merged over its part rows is one step', () => {
    const intake = read(
      [HEAD, [1, 'Fit the mainboard', 'MBD-1', 'Mainboard', 1], [null, null, 'MS-1', 'Screw', 9], [2, 'Fit the lid', null, 'Lid', 1]],
      { merges: [[1, 0, 2, 0], [1, 1, 2, 1]] },
    );
    expect(stepsOf(intake)).toEqual([
      ['s:csv!2', '1', 'Fit the mainboard'],
      ['s:csv!4', '2', 'Fit the lid'],
    ]);
    expect(intake.lines.map((line) => line.step)).toEqual(['s:csv!2', 's:csv!2', 's:csv!4']);
  });

  it('with no Step column, a row whose Instruction is not empty starts a step', () => {
    const intake = read([
      ['Instruction', 'Part name', 'Quantity'],
      ['Fit the mainboard', 'Mainboard', 1],
      [null, 'Screw', 9],
      ['Fit the lid', 'Lid', 1],
      ['Fit the lid', 'Lid screw', 16],
    ]);
    expect(stepsOf(intake)).toEqual([
      ['s:csv!2', '', 'Fit the mainboard'],
      ['s:csv!4', '', 'Fit the lid'],
    ]);
    expect(intake.lines.map((line) => line.step)).toEqual(['s:csv!2', 's:csv!2', 's:csv!4', 's:csv!4']);
  });

  it('step numbers that start again stay separate steps, in the order of the file, and it is said once', () => {
    const intake = read([
      [...HEAD, 'Section'],
      [1, 'Fit the mainboard', null, 'Mainboard', 1, 'Mainboard'],
      [2, 'Fit the heatsink', null, 'Heatsink', 2, 'Mainboard'],
      [1, 'Connect the fan cable', null, 'Fan cable', 1, 'Cables'],
      [2, 'Connect the data cable', null, 'Data cable', 1, 'Cables'],
      [1, 'Close the lid', null, 'Lid', 1, 'Close up'],
    ]);
    expect(stepsOf(intake)).toEqual([
      ['s:csv!2', '1', 'Fit the mainboard'],
      ['s:csv!3', '2', 'Fit the heatsink'],
      ['s:csv!4', '1', 'Connect the fan cable'],
      ['s:csv!5', '2', 'Connect the data cable'],
      ['s:csv!6', '1', 'Close the lid'],
    ]);
    expect(intake.notes).toEqual([{ code: 'NUMBERING_RESTARTS', level: 'info', message: 'The step numbers start again at row 4. The steps are kept in the order of the file and numbered 1 to 5 here.' }]);
  });

  it('two steps numbered 1 one after the other are two steps when the section changes', () => {
    const intake = read([
      [...HEAD, 'Section'],
      [1, 'Fit the mainboard', null, 'Mainboard', 1, 'Mainboard'],
      [1, 'Seat the processors', null, 'Processor', 2, 'Processors'],
    ]);
    expect(stepsOf(intake).map((step) => step[2])).toEqual(['Fit the mainboard', 'Seat the processors']);
  });

  it('two steps numbered 1 one after the other are two steps when each has its own merged Step cell', () => {
    const intake = read(
      [HEAD, [1, 'Fit the mainboard', null, 'Mainboard', 1], [null, null, null, 'Screw', 9], [1, 'Seat the processors', null, 'Processor', 2]],
      { merges: [[1, 0, 2, 0]] },
    );
    expect(stepsOf(intake).map((step) => step[2])).toEqual(['Fit the mainboard', 'Seat the processors']);
  });

  it('the same number on rows that are not neighbours is two steps, and the author is asked', () => {
    const intake = read([
      HEAD,
      [4, 'Fit the fan', null, 'Fan', 6],
      [5, 'Fit the duct', null, 'Duct', 1],
      [6, 'Fit the cover', null, 'Cover', 1],
      [5, 'Fit the lid', null, 'Lid', 1],
      [7, 'Slide in the drives', null, 'Drive', 8],
    ]);
    expect(intake.steps.map((step) => step.label)).toEqual(['4', '5', '6', '5', '7']);
    expect(intake.notes.map((note) => [note.code, note.level, note.message])).toEqual([
      ['STEP_NUMBER_REPEATS', 'check', 'Step number 5 is used at row 3 and again at row 5. They are two steps here. Join them if they are one.'],
    ]);
  });

  it('"fitted" in the Step cell puts the row in "arrives fitted", with no step', () => {
    const intake = read([
      HEAD,
      ['fitted', null, null, 'Case', 1],
      [null, null, 'FAN-1', 'Fan', 6],
      [1, 'Fit the lid', null, 'Lid', 1],
    ]);
    expect(stepsOf(intake)).toEqual([['s:csv!4', '1', 'Fit the lid']]);
    expect(intake.lines.map((line) => [line.name?.value, line.step, line.fitted?.value ?? false, line.fitted?.rule ?? null])).toEqual([
      ['Case', null, true, 'step.fitted'],
      ['Fan', null, true, 'step.fitted'],
      ['Lid', 's:csv!4', false, null],
    ]);
  });

  it('the "Arrives fitted" column does the same for one row', () => {
    const intake = read([
      [...HEAD, 'Arrives fitted'],
      [1, 'Fit the lid', null, 'Lid', 1, null],
      [null, null, null, 'Hinge', 2, 'yes'],
    ]);
    expect(intake.lines.map((line) => [line.name?.value, line.fitted?.value ?? false, line.step])).toEqual([
      ['Lid', false, 's:csv!2'],
      ['Hinge', true, null],
    ]);
  });
});

describe('readStepSheet: rows that are not parts', () => {
  it('a row with one filled cell that is not a part or an instruction is a section heading for the steps below', () => {
    const intake = read([
      HEAD,
      ['CABLES'],
      [1, 'Connect the fan cable', null, 'Fan cable', 1],
      [2, 'Connect the data cable', null, 'Data cable', 1],
    ]);
    expect(intake.steps.map((step) => [step.label, step.section?.value ?? null, step.section?.rule ?? null])).toEqual([
      ['1', 'CABLES', 'section.banner'],
      ['2', null, null],
    ]);
    expect(intake.notes).toEqual([]);
  });

  it('a cell merged across the sheet is a section heading', () => {
    const intake = read([HEAD, [null, 'Close up', null, null, null], [1, 'Close the lid', null, 'Lid', 1]], { merges: [[1, 1, 1, 4]] });
    expect(intake.steps.map((step) => [step.title?.value, step.section?.value])).toEqual([['Close the lid', 'Close up']]);
  });

  it('a row with only an instruction is a step with no part, not a heading', () => {
    const intake = read([HEAD, [1, 'Check that nothing rattles', null, null, null], [2, 'Close the lid', null, 'Lid', 1]]);
    expect(stepsOf(intake).map((step) => step[2])).toEqual(['Check that nothing rattles', 'Close the lid']);
    expect(intake.lines).toHaveLength(1);
  });

  it('totals, sign-off lines and empty rows are skipped, and the skipped ones are said without their words', () => {
    const intake = read([
      [...HEAD, 'Unit price'],
      [1, 'Fit the lid', null, 'Lid', 1, '12.50'],
      [],
      ['Total', null, null, null, 17, '999.99'],
      ['Prepared by: A. Person'],
      ['Page 1 of 2'],
    ]);
    expect(intake.lines).toHaveLength(1);
    expect(intake.notes.map((note) => [note.code, note.level, note.message])).toEqual([
      ['ROW_SKIPPED', 'info', 'Row 4 was skipped: it is a total.'],
      ['ROW_SKIPPED', 'info', 'Row 5 was skipped: it is a sign-off line.'],
      ['ROW_SKIPPED', 'info', 'Row 6 was skipped: it is a page number.'],
      ['COLUMN_UNUSED', 'info', '1 column is not used and not kept.'],
    ]);
    expect(JSON.stringify(intake)).not.toContain('999.99');
    expect(JSON.stringify(intake)).not.toContain('A. Person');
  });

  it('a row with no part and no instruction is skipped', () => {
    const intake = read([HEAD, [1, 'Fit the lid', null, 'Lid', 1], [null, null, null, null, 4]]);
    expect(codes(intake)).toEqual(['info ROW_SKIPPED']);
    expect(intake.notes[0]?.message).toBe('Row 3 was skipped: it names no part and gives no instruction.');
  });

  it('hidden rows are left out and said; hidden columns too', () => {
    const rows: Loose[][] = [HEAD, [1, 'Fit the lid', null, 'Lid', 1], [null, null, null, 'Old lid screw', 12], [null, null, null, 'Lid screw', 16]];
    const intake = read(rows, { hiddenRows: [3], hiddenCols: [4] });
    expect(intake.lines.map((line) => [line.name?.value, line.qty?.value ?? null])).toEqual([
      ['Lid', null],
      ['Lid screw', null],
    ]);
    expect(intake.notes.map((note) => [note.code, note.level, note.message])).toEqual([
      ['ROW_HIDDEN', 'check', '1 hidden row was left out (row 3).'],
      ['COLUMN_HIDDEN', 'check', '1 hidden column was left out (column E).'],
    ]);
    expect(JSON.stringify(intake)).not.toContain('Old lid screw');
  });

  it('several hidden rows are said as a range', () => {
    const intake = read([HEAD, [1, 'Fit the lid', null, 'Lid', 1], [null, null, null, 'a', 1], [null, null, null, 'b', 1], [null, null, null, 'c', 1]], { hiddenRows: [3, 4, 5] });
    expect(intake.notes.map((note) => note.message)).toEqual(['3 hidden rows were left out (rows 3 to 5).']);
  });
});

describe('readStepSheet: what a step says', () => {
  it('tools, warnings, cautions, notes and checks are the union over the rows of the step, repeats dropped', () => {
    const intake = read([
      [...HEAD, 'Tool', 'Warning', 'Caution', 'Note', 'Check'],
      [1, 'Fit the mainboard', null, 'Mainboard', 1, 'Wrist strap; Phillips screwdriver, size 1', 'Static can damage the boards.', null, 'Keep the bag.', 'The board sits flat.\nNo post is bent.'],
      [null, null, null, 'Screw', 9, 'Phillips screwdriver,  size 1', 'Static  can damage the boards.', 'Fit them loosely first.', null, 'The board sits flat.'],
    ]);
    const step = intake.steps[0];
    expect(step?.tools.map((said) => said.value)).toEqual(['Wrist strap', 'Phillips screwdriver, size 1']);
    expect(step?.callouts.map((said) => [said.value.level, said.value.text, said.rule])).toEqual([
      ['warning', 'Static can damage the boards.', 'cell.warning'],
      ['note', 'Keep the bag.', 'cell.note'],
      ['caution', 'Fit them loosely first.', 'cell.caution'],
    ]);
    expect(step?.checks.map((said) => said.value)).toEqual(['The board sits flat.', 'No post is bent.']);
    expect(intake.notes).toEqual([]);
  });

  it('a cell that starts with another signal word and a mark takes that level', () => {
    const intake = read([
      [...HEAD, 'Warning'],
      [1, 'Fit the lid', null, 'Lid', 1, 'CAUTION: The edge is sharp.\nWARNING: The fan may start.\nNote the arrow on the label.'],
    ]);
    expect(intake.steps[0]?.callouts.map((said) => [said.value.level, said.value.text, said.rule])).toEqual([
      ['caution', 'The edge is sharp.', 'callout.prefix'],
      ['warning', 'The fan may start.', 'callout.prefix'],
      ['warning', 'Note the arrow on the label.', 'cell.warning'],
    ]);
  });

  it('a second, different Instruction in a step is noted and added to the details', () => {
    const intake = read([
      [...HEAD, 'Details'],
      [4, 'Fit the heatsinks', null, 'Heatsink', 2, 'Lower them straight down.'],
      [4, 'Tighten the nuts', null, 'Nut', 8, null],
      [4, 'Fit the heatsinks', null, 'Washer', 8, null],
    ]);
    const step = intake.steps[0];
    expect(intake.steps).toHaveLength(1);
    expect(step?.title?.value).toBe('Fit the heatsinks');
    expect(step?.details.map((said) => [said.value, said.rule])).toEqual([
      ['Lower them straight down.', 'cell.text'],
      ['Tighten the nuts', 'step.second-instruction'],
    ]);
    expect(intake.notes.map((note) => [note.code, note.level, note.message, note.step])).toEqual([
      ['STEP_VALUE_DIFFERS', 'check', 'Step 4 has two different instructions (rows 2 and 3). The second was added to the details.', 's:csv!2'],
    ]);
  });

  it('a second, different "Which way round" is noted and the first is used', () => {
    const intake = read([
      [...HEAD, 'Which way round'],
      [1, 'Fit the fan', null, 'Fan', 1, 'The arrow points to the rear.'],
      [null, null, null, 'Fan screw', 4, 'The label faces up.'],
    ]);
    expect(intake.steps[0]?.way?.value).toBe('The arrow points to the rear.');
    expect(intake.notes[0]?.message).toBe('Step 1 has two different "which way round" sentences (rows 2 and 3). The first is used.');
  });

  it('a torque on a row with a part is on that part; on a row with none it is for the whole step', () => {
    const intake = read([
      [...HEAD, 'Torque', 'Torque note'],
      [1, 'Fit the heatsink', 'SNK-1', 'Heatsink', 2, null, null],
      [null, null, 'N-1', 'Nut', 8, '0.9 Nm', 'A little at a time.'],
      [2, 'Tighten the frame', null, null, null, '5 in-lb', null],
    ]);
    expect(intake.steps.map((step) => step.torque.map((said) => said.value))).toEqual([
      [{ value: 0.9, unit: 'Nm', note: 'A little at a time.', line: 'r:csv!3' }],
      [{ value: 5, unit: 'in-lb', line: null }],
    ]);
    expect(intake.steps[0]?.torque[0]?.rule).toBe('torque.value-unit');
  });

  it('a bare number under "Torque (Nm)" takes the heading\'s unit, and "0,6" is said to have been read as 0.6', () => {
    const intake = read([
      ['Op', 'Action', 'Description', 'QTY', 'Torque (Nm)'],
      [1, 'Fit the lid', 'Lid screw', 16, '0,6'],
      [2, 'Fit the cover', 'Cover screw', 4, 0.6],
    ]);
    expect(intake.steps.map((step) => step.torque.map((said) => [said.value.value, said.value.unit, said.rule]))).toEqual([[[0.6, 'Nm', 'torque.heading-unit']], [[0.6, 'Nm', 'torque.heading-unit']]]);
    expect(intake.notes.map((note) => [note.code, note.level, note.message, note.line])).toEqual([['DECIMAL_COMMA', 'info', '0,6 was read as 0.6.', 'r:csv!2']]);
  });

  it('a bare number takes the unit of the "Unit" column straight after Torque', () => {
    const intake = read([
      ['Step', 'Part name', 'Torque', 'Unit'],
      [1, 'Lid screw', '5.3', 'in-lb'],
    ]);
    expect(intake.steps[0]?.torque[0]?.value).toEqual({ value: 5.3, unit: 'in-lb', line: 'r:csv!2' });
  });

  it('a torque that cannot be read exactly is refused with its own sentence, and nothing is made up', () => {
    const intake = read([
      [...HEAD, 'Torque'],
      [1, 'a', null, 'Screw A', 1, '0.5 to 0.7 Nm'],
      [2, 'b', null, 'Screw B', 1, '0.6'],
      [3, 'c', null, 'Screw C', 1, '35 oz-in'],
      [4, 'd', null, 'Screw D', 1, '0.6 N·m (6.3 in-lb)'],
      [5, 'e', null, 'Screw E', 1, 'hand tight'],
    ]);
    expect(intake.steps.flatMap((step) => step.torque)).toEqual([]);
    expect(intake.notes.map((note) => [note.code, note.level, note.message, note.line])).toEqual([
      ['TORQUE_RANGE', 'check', '"0.5 to 0.7 Nm" is a range. Type the one value to show, or remove the torque.', 'r:csv!2'],
      ['TORQUE_NO_UNIT', 'check', 'The torque "0.6" has no unit. Type the value and choose its unit, or remove the torque.', 'r:csv!3'],
      ['TORQUE_UNIT_UNKNOWN', 'check', '"35 oz-in" is in a unit this tool cannot show. Type the value in N·m, cN·m, in-lb, ft-lb or kgf·cm, or remove the torque.', 'r:csv!4'],
      ['TORQUE_UNITS_DISAGREE', 'check', 'Your file says 0.6 N·m and 6.3 in-lb. Those are not the same: 0.6 N·m is 5.3 in-lb. Type the one value to show and choose its unit, or remove the torque.', 'r:csv!5'],
      ['TORQUE_UNREADABLE', 'check', '"hand tight" could not be read as a torque. Type the value and its unit, or remove the torque.', 'r:csv!6'],
    ]);
  });

  it('a quantity that cannot be read exactly is refused, and the row keeps no quantity', () => {
    const intake = read([HEAD, [1, 'a', null, 'Screw', '1,000'], [2, 'b', null, 'Paste', 'as required'], [3, 'c', null, 'Clip', 'nine (8)'], [4, 'd', null, 'Paste', '1 syringe']]);
    expect(intake.lines.map((line) => [line.qty?.value ?? null, line.unit?.value ?? null])).toEqual([
      [null, null],
      [null, null],
      [null, null],
      [1, 'syringe'],
    ]);
    expect(intake.notes.map((note) => [note.code, note.message, note.line])).toEqual([
      ['QTY_UNCLEAR', '"1,000" could be 1 or 1000. Type the number.', 'r:csv!2'],
      ['QTY_NOT_COUNT', '"as required" is not a number of parts.', 'r:csv!3'],
      ['QTY_TWO_VALUES', '"nine (8)" gives two quantities. Type the right one.', 'r:csv!4'],
    ]);
  });

  it('reads the cable cells, the tightening order, "Comes in from", "Goes on" and "Not in the 3D model"', () => {
    const intake = read([
      ['Step', 'Instruction', 'Part name', 'Tightening order', 'Comes in from', 'Goes on', 'Not in the 3D model', 'Cable from part', 'Cable from label', 'Cable to part', 'Cable to label'],
      [1, 'Slide in the drives', 'Drive', null, 'front', null, null, null, null, null, null],
      [2, 'Put paste on the processors', 'Thermal paste', null, null, 'Processor', 'syringe', null, null, null, null],
      [3, 'Fit the screws', 'Screw', 'Middle first, then the corners.', 'sideways', null, null, null, null, null, null],
      [4, 'Connect the power cable', 'Power cable', null, null, null, 'yes', 'Power board', 'MB PWR, left-hand end', 'Mainboard', 'PWR 1, rear edge'],
    ]);
    expect(intake.lines[0]?.from).toMatchObject({ value: 'front', rule: 'cell.from' });
    expect(intake.steps[1]?.goesOn?.value).toBe('Processor');
    expect([intake.lines[1]?.noShape?.value, intake.lines[1]?.unit?.value]).toEqual([true, 'syringe']);
    expect(intake.lines[2]?.order?.value).toBe('Middle first, then the corners.');
    expect(intake.lines[2]?.from).toBeUndefined();
    expect(intake.lines[3]?.noShape?.value).toBe(true);
    expect(intake.lines[3]?.unit).toBeUndefined();
    expect(Object.fromEntries(Object.entries(intake.lines[3]?.cable ?? {}).map(([key, said]) => [key, said.value]))).toEqual({
      fromPart: 'Power board',
      fromLabel: 'MB PWR, left-hand end',
      toPart: 'Mainboard',
      toLabel: 'PWR 1, rear edge',
    });
    expect(intake.notes.map((note) => [note.code, note.message])).toEqual([['SIDE_UNREADABLE', '"sideways" is not a side. Write above, below, front, rear, left or right.']]);
  });

  it('with only the two part cells, "part: label" is split at the first colon', () => {
    const intake = read([
      ['Step', 'Part name', 'Cable from part', 'Cable to part'],
      [1, 'Fan cable', 'Mainboard: FAN, front edge', 'Fan wall: FAN IN: left of the middle'],
    ]);
    const cable = intake.lines[0]?.cable;
    expect([cable?.fromPart?.value, cable?.fromLabel?.value, cable?.toPart?.value, cable?.toLabel?.value]).toEqual(['Mainboard', 'FAN, front edge', 'Fan wall', 'FAN IN: left of the middle']);
    expect(cable?.fromPart?.rule).toBe('cable.colon');
  });
});

describe('readStepSheet: cells that name several parts, and cells Excel changed', () => {
  const several: [string, string][] = [
    ['MS-0304-ZN, MS-0306-ZN', ''],
    ['MS-0304-ZN / FAN-0218L4', ''],
    ['', 'Mainboard (1), Screw M3 x 4 mm (9)'],
    ['MS-0304-ZN; MS-0306-ZN', 'Screws'],
  ];
  for (const [pn, name] of several) {
    it(`"${pn}" / "${name}" names several parts`, () => {
      expect(namesSeveralParts(pn, name)).toBe(true);
    });
  }
  const one: [string, string][] = [
    ['MS-0304-ZN', 'Screw M3 x 4 mm'],
    ['M321R8GA0BB0-CQKZJ', 'Memory module'],
    ['', 'Phillips screwdriver, size 1'],
    ['900-21010-0040', 'GPU module (ready built)'],
    ['', 'Cradle for the network card'],
  ];
  for (const [pn, name] of one) {
    it(`"${pn}" / "${name}" names one part`, () => {
      expect(namesSeveralParts(pn, name)).toBe(false);
    });
  }

  it('a row that names several parts in one cell is said and stays, with nothing to match it on', () => {
    const intake = read([HEAD, [1, 'Fit the board', 'MBD-X13DEG-QT, MS-0304-ZN', 'Mainboard and screws', 10]]);
    expect(intake.lines).toHaveLength(1);
    expect(intake.lines[0]?.pn).toBeUndefined();
    expect(intake.lines[0]?.name).toBeUndefined();
    expect(intake.lines[0]?.at.text).toContain('MBD-X13DEG-QT, MS-0304-ZN');
    expect(intake.notes.map((note) => [note.code, note.level, note.message, note.line])).toEqual([['CELL_MANY_PARTS', 'check', 'Row 2 names several parts in one cell. Give each part its own row.', 'r:csv!2']]);
  });

  it('a number cell in the Part number column keeps its text and says zeros may be missing', () => {
    const intake = read([HEAD, [1, 'Fit', { text: '304', type: 'number' }, 'Screw', 9]]);
    expect(intake.lines[0]?.pn?.value).toBe('304');
    expect(intake.notes.map((note) => [note.code, note.level, note.message])).toEqual([['PN_WAS_NUMBER', 'check', 'Excel stored this part number as a number, so zeros at the front may be missing.']]);
  });

  it('a part number Excel shortened to 9.0021E+11 is said', () => {
    const intake = read([HEAD, [1, 'Fit', '9.0021E+11', 'GPU module', 8]]);
    expect(intake.notes.map((note) => note.code)).toEqual(['PN_SHORTENED']);
  });

  it('a date cell in the Step, Part number, Quantity or Torque column is said', () => {
    const intake = read([
      [...HEAD, 'Torque'],
      [1, 'Fit', { text: '2-Jan', type: 'date' }, 'Clip', { text: '1-Feb', type: 'date' }, { text: '6-Mar', type: 'date' }],
    ]);
    expect(intake.notes.map((note) => [note.code, note.level, note.message])).toEqual([
      ['CELL_IS_DATE', 'check', 'Row 2, Part number shows a date (2-Jan). Excel may have changed what was typed. Type it again here.'],
      ['CELL_IS_DATE', 'check', 'Row 2, Quantity shows a date (1-Feb). Excel may have changed what was typed. Type it again here.'],
      ['CELL_IS_DATE', 'check', 'Row 2, Torque shows a date (6-Mar). Excel may have changed what was typed. Type it again here.'],
    ]);
    expect(intake.lines[0]?.qty).toBeUndefined();
    expect(intake.steps[0]?.torque).toEqual([]);
  });

  it('an error cell is said', () => {
    const intake = read([HEAD, [1, 'Fit', null, 'Clip', { text: '#REF!', type: 'error' }]]);
    expect(intake.notes.map((note) => [note.code, note.message])).toEqual([['CELL_ERROR', 'Row 2, Quantity shows an Excel error (#REF!).']]);
    expect(intake.lines[0]?.qty).toBeUndefined();
  });
});

describe('readStepSheet: what is kept, and what is not', () => {
  it('nothing of a column that is not used reaches the Intake: not its cells, not its heading', () => {
    const intake = read([
      ['Step', 'Instruction', 'Part number', 'Part name', 'Quantity', 'Unit price', 'Supplier', 'Owner'],
      [1, 'Fit the lid', 'LID-9', 'Lid', 1, '1234.56', 'Acme Sheet Metal', 'Pat Example'],
      [null, null, 'MS-0304-ZN', 'Screw', 16, '0.0375', 'Bolt Brothers', 'Pat Example'],
      [null, null, null, null, null, '1235.16', null, null],
    ]);
    const text = JSON.stringify(intake);
    for (const secret of ['1234.56', '0.0375', '1235.16', 'Acme', 'Bolt Brothers', 'Pat Example', 'Unit price', 'Supplier', 'Owner']) expect(text, secret).not.toContain(secret);
    expect(intake.columns?.map((column) => [column.col, column.heading, column.role, column.by])).toEqual([
      ['A', 'Step', 'step', 'synonym'],
      ['B', 'Instruction', 'title', 'synonym'],
      ['C', 'Part number', 'pn', 'synonym'],
      ['D', 'Part name', 'name', 'synonym'],
      ['E', 'Quantity', 'qty', 'synonym'],
    ]);
    expect(intake.notes.map((note) => note.message)).toEqual(['Row 4 was skipped: nothing in it is in a column that is used.', '3 columns are not used and not kept.']);
  });

  it('a lone cell under a heading that is not used is not taken for a section heading', () => {
    const intake = read([
      ['Step', 'Part name', 'Supplier'],
      [null, null, 'Confidential Supplier Ltd'],
      [1, 'Lid', null],
    ]);
    expect(intake.steps[0]?.section).toBeUndefined();
    expect(JSON.stringify(intake)).not.toContain('Confidential');
  });

  it('every fact carries the sheet, the spreadsheet\'s own row number, the column and the cell as written', () => {
    const intake = read([['Assembly'], [], ['Step', 'Part name', 'Quantity'], [1, 'Lid', 'x16']], { sheet: 'Steps', firstRow: 5 });
    expect(intake.file).toEqual({ name: 'test.xlsx', type: 'xlsx', sheet: 'Steps', headerRow: 7 });
    expect(intake.steps[0]?.key).toBe('s:Steps!8');
    expect(intake.lines[0]?.key).toBe('r:Steps!8');
    expect(intake.lines[0]?.at).toEqual({ place: 'sheet "Steps", row 8', sheet: 'Steps', row: 8, text: '1 | Lid | x16' });
    expect(intake.lines[0]?.qty).toEqual({ value: 16, at: { place: 'sheet "Steps", row 8', sheet: 'Steps', row: 8, col: 'C', text: 'x16', from: 0, to: 3 }, rule: 'qty.number' });
  });

  it('is plain JSON: reading it back gives the same thing', () => {
    const intake = read([HEAD, [1, 'Fit the lid', 'LID-9', 'Lid', 1]]);
    expect(JSON.parse(JSON.stringify(intake))).toEqual(intake);
  });
});

describe('readStepSheet: About this guide', () => {
  it('reads "Title: ...", "Minutes: 50", "People: 2" and "Intro: ..." above the headings', () => {
    const intake = read([['Title: 4U GPU server'], ['Minutes: 50'], ['People: 2'], ['Intro: Work on a clear bench: the lid is off.'], ['Rev: C'], HEAD, [1, 'Fit the lid', null, 'Lid', 1]]);
    expect(intake.about.title).toMatchObject({ value: '4U GPU server', rule: 'meta.preamble' });
    expect(intake.about.minutes?.value).toBe(50);
    expect(intake.about.people?.value).toBe(2);
    expect(intake.about.intro?.value).toBe('Work on a clear bench: the lid is off.');
    expect(JSON.stringify(intake.about)).not.toContain('Rev');
  });

  it('reads a sheet named About with Field and Value columns', () => {
    const about = gridFromRows([['Field', 'Value'], ['Title', '4U GPU server'], ['Minutes', 50], ['People', 1], ['Intro', 'Work on a clear bench.']], { sheet: 'About' });
    const intake = read([HEAD, [1, 'Fit the lid', null, 'Lid', 1]], { sheet: 'Steps' }, about);
    expect([intake.about.title?.value, intake.about.minutes?.value, intake.about.people?.value, intake.about.intro?.value]).toEqual(['4U GPU server', 50, 1, 'Work on a clear bench.']);
    expect(intake.about.title?.at).toEqual({ place: 'sheet "About", row 2', sheet: 'About', row: 2, col: 'B', text: '4U GPU server' });
    expect(intake.about.title?.rule).toBe('meta.about-sheet');
  });
});
