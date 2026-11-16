// The parts-list reader: parts and quantities, and nothing else.
import { describe, expect, it } from 'vitest';
import { readBom, readLevel } from './bom';
import { gridFromRows, type Cell } from './grid';
import { findHeader, mapColumns } from './headers';
import type { Intake } from './intake';

type Loose = string | number | null | Cell;

function read(rows: Loose[][], options: Parameters<typeof gridFromRows>[1] = {}): Intake {
  const grid = gridFromRows(rows, options);
  const header = findHeader(grid);
  if (!header) throw new Error('the test grid has no heading row');
  return readBom(grid, mapColumns(grid, header, 'bom'), { name: 'bom.csv', type: 'csv' });
}

const rowsOf = (intake: Intake) => intake.lines.map((line) => [line.key, line.pn?.value ?? null, line.name?.value ?? null, line.qty?.value ?? null]);
const notesOf = (intake: Intake) => intake.notes.map((note) => [note.code, note.level, note.message]);

const HEAD = ['Item', 'Part number', 'Description', 'Qty'];

describe('readBom', () => {
  it('reads one row as one line of the kit: no step, no instruction, nothing added', () => {
    const intake = read([HEAD, [1, 'MBD-X13DEG-QT', 'Mainboard', 1], [2, 'MS-0304-ZN', 'Screw M3 x 4 mm', 42], [3, null, 'Lid', 1]]);
    expect(intake.input).toBe('bom');
    expect(intake.steps).toEqual([]);
    expect(rowsOf(intake)).toEqual([
      ['r:csv!2', 'MBD-X13DEG-QT', 'Mainboard', 1],
      ['r:csv!3', 'MS-0304-ZN', 'Screw M3 x 4 mm', 42],
      ['r:csv!4', null, 'Lid', 1],
    ]);
    expect(intake.lines.every((line) => line.step === null)).toBe(true);
    expect(intake.notes).toEqual([]);
    expect(intake.columns?.map((column) => column.role)).toEqual(['line', 'pn', 'name', 'qty']);
  });

  it('finds the headings in row 3, under a title', () => {
    const intake = read([['Kit list, 4U GPU server'], [], HEAD, [1, 'FAN-0218L4', 'Fan', 6]]);
    expect(intake.file.headerRow).toBe(3);
    expect(rowsOf(intake)).toEqual([['r:csv!4', 'FAN-0218L4', 'Fan', 6]]);
  });

  it('skips a row whose quantity is 0, DNP, DNF or "not fitted", and says so', () => {
    const intake = read([HEAD, [1, 'A-100200', 'Bracket', 2], [2, 'A-100201', 'Label', 'DNP'], [3, 'A-100202', 'Clip', 0], [4, 'A-100203', 'Cover', 'not fitted'], [5, 'A-100204', 'Foot', 'DNF']]);
    expect(rowsOf(intake)).toEqual([['r:csv!2', 'A-100200', 'Bracket', 2]]);
    expect(notesOf(intake)).toEqual([
      ['ROW_SKIPPED', 'info', 'Row 3 was skipped: its quantity is "DNP" (not fitted).'],
      ['ROW_SKIPPED', 'info', 'Row 4 was skipped: its quantity is 0.'],
      ['ROW_SKIPPED', 'info', 'Row 5 was skipped: its quantity is "not fitted" (not fitted).'],
      ['ROW_SKIPPED', 'info', 'Row 6 was skipped: its quantity is "DNF" (not fitted).'],
    ]);
  });

  it('refuses a quantity that is not a count ("AR", "as required", "5 ml"): the row stays, with no quantity', () => {
    const intake = read([HEAD, [1, null, 'Thermal paste', 'AR'], [2, null, 'Thread lock', 'as required'], [3, null, 'Grease', '5 ml'], [4, null, 'Paste', '1 syringe']]);
    expect(intake.lines.map((line) => [line.name?.value, line.qty?.value ?? null, line.unit?.value ?? null])).toEqual([
      ['Thermal paste', null, null],
      ['Thread lock', null, null],
      ['Grease', null, null],
      ['Paste', 1, 'syringe'],
    ]);
    expect(notesOf(intake)).toEqual([
      ['QTY_NOT_COUNT', 'check', '"AR" is not a number of parts.'],
      ['QTY_NOT_COUNT', 'check', '"as required" is not a number of parts.'],
      ['QTY_NOT_COUNT', 'check', '"5 ml" is not a number of parts.'],
    ]);
    expect(intake.notes.map((note) => note.line)).toEqual(['r:csv!2', 'r:csv!3', 'r:csv!4']);
  });

  it('refuses a quantity whose unit measures (ml, g, m), whatever the number', () => {
    const intake = read([[...HEAD, 'Unit'], [1, 'W-1', 'Wire', 2, 'm'], [2, 'S-1', 'Screw', 4, 'ea'], [3, 'P-1', 'Paste', 1, 'syringe']]);
    expect(intake.lines.map((line) => [line.name?.value, line.qty?.value ?? null, line.unit?.value ?? null])).toEqual([
      ['Wire', null, 'm'],
      ['Screw', 4, null],
      ['Paste', 1, 'syringe'],
    ]);
    expect(notesOf(intake)).toEqual([['QTY_NOT_COUNT', 'check', '"2 m" is not a number of parts.']]);
  });

  it('says once that a file with no Quantity column gives no quantities', () => {
    const intake = read([['Item', 'Part number', 'Description'], [1, 'FAN-0218L4', 'Fan'], [2, null, 'Lid']]);
    expect(intake.lines.map((line) => line.qty)).toEqual([undefined, undefined]);
    expect(notesOf(intake)).toEqual([['QTY_COLUMN_MISSING', 'info', 'Your file gives no quantities, so they could not be checked against the model.']]);
  });

  it('adds together two rows with one part number and one name, and says so', () => {
    const intake = read([HEAD, [1, 'MS-0304-ZN', 'Screw M3 x 4 mm', 25], [2, 'FAN-0218L4', 'Fan', 6], [3, 'ms-0304-zn', 'Screw  M3 x 4 mm', 17], [4, 'MS-0304-ZN', 'Screw M3 x 6 mm', 2]]);
    expect(rowsOf(intake)).toEqual([
      ['r:csv!2', 'MS-0304-ZN', 'Screw M3 x 4 mm', 42],
      ['r:csv!3', 'FAN-0218L4', 'Fan', 6],
      ['r:csv!5', 'MS-0304-ZN', 'Screw M3 x 6 mm', 2],
    ]);
    expect(intake.lines[0]?.qty?.rule).toBe('qty.added');
    expect(notesOf(intake)).toEqual([['ROWS_ADDED', 'info', 'Rows 2 and 4 have the same part number and name. They were added together: 42.']]);
  });

  it('uses "Total qty" in place of Quantity when both are there', () => {
    const intake = read([['Item', 'Description', 'Qty', 'Ext qty'], [1, 'GPU module', 1, 8], [2, 'Screw', 2, 16]]);
    expect(intake.lines.map((line) => [line.name?.value, line.qty?.value, line.qty?.at.col])).toEqual([
      ['GPU module', 8, 'D'],
      ['Screw', 16, 'D'],
    ]);
    expect(intake.columns?.map((column) => column.role)).toEqual(['line', 'name', 'qty', 'qtyTotal']);
  });

  it('skips totals and rows that name no part', () => {
    const intake = read([[...HEAD, 'Unit price'], [1, 'LID-9', 'Lid', 1, '12.50'], ['Total', null, null, 43, '1,999.00'], [null, null, null, 3, null]]);
    expect(rowsOf(intake)).toEqual([['r:csv!2', 'LID-9', 'Lid', 1]]);
    expect(notesOf(intake)).toEqual([
      ['ROW_SKIPPED', 'info', 'Row 3 was skipped: it is a total.'],
      ['ROW_SKIPPED', 'info', 'Row 4 was skipped: it names no part.'],
      ['COLUMN_UNUSED', 'info', '1 column is not used and not kept.'],
    ]);
    expect(JSON.stringify(intake)).not.toContain('1,999.00');
    expect(JSON.stringify(intake)).not.toContain('12.50');
    expect(JSON.stringify(intake)).not.toContain('Unit price');
  });

  it('leaves hidden rows out and says so', () => {
    const intake = read([HEAD, [1, 'LID-9', 'Lid', 1], [2, 'OLD-1', 'Old lid', 1]], { hiddenRows: [3] });
    expect(rowsOf(intake)).toHaveLength(1);
    expect(notesOf(intake)).toEqual([['ROW_HIDDEN', 'check', '1 hidden row was left out (row 3).']]);
  });
});

describe('readBom: an indented list', () => {
  const levels: [string, number | null][] = [
    ['1', 1],
    ['2', 2],
    ['.2', 2],
    ['..3', 3],
    ['1.2.1', 3],
    ['', null],
    ['top', null],
  ];
  for (const [text, level] of levels) {
    it(`a level cell "${text}" is ${level === null ? 'not a level' : `level ${level}`}`, () => {
      expect(readLevel(text)).toBe(level);
    });
  }

  const LEVELLED = ['Level', 'Part number', 'Description', 'Qty'];

  it('keeps each row\'s level and the row it stands under, and skips the one top row as the whole product', () => {
    const intake = read([
      LEVELLED,
      ['1', 'SYS-4U8G', '4U GPU server', 1],
      ['.2', 'MBD-X13DEG-QT', 'Mainboard', 1],
      ['.2', '900-21010-0040', 'GPU module', 8],
      ['..3', 'GPU-PCB-1', 'GPU board', 1],
      ['..3', 'GPU-SHR-1', 'GPU shroud', 1],
      ['.2', 'FAN-0218L4', 'Fan', 6],
    ]);
    expect(intake.lines.map((line) => [line.name?.value, line.level ?? null, line.parent ?? null])).toEqual([
      ['Mainboard', 2, null],
      ['GPU module', 2, null],
      ['GPU board', 3, 'r:csv!4'],
      ['GPU shroud', 3, 'r:csv!4'],
      ['Fan', 2, null],
    ]);
    expect(notesOf(intake)).toEqual([['ROW_SKIPPED', 'info', 'Row 2 is the whole product. It was left out.']]);
  });

  it('keeps every top row when the list has several', () => {
    const intake = read([LEVELLED, ['1', 'A-100', 'Chassis kit', 1], ['2', 'A-101', 'Rail', 2], ['1', 'B-100', 'Board kit', 1], ['2', 'B-101', 'Mainboard', 1]]);
    expect(intake.lines.map((line) => [line.name?.value, line.level, line.parent ?? null])).toEqual([
      ['Chassis kit', 1, null],
      ['Rail', 2, 'r:csv!2'],
      ['Board kit', 1, null],
      ['Mainboard', 2, 'r:csv!4'],
    ]);
    expect(intake.notes).toEqual([]);
  });

  it('does not add together the same part under two different rows', () => {
    const intake = read([LEVELLED, ['1', 'A-100', 'Left module', 1], ['2', 'MS-0304-ZN', 'Screw', 2], ['1', 'B-100', 'Right module', 1], ['2', 'MS-0304-ZN', 'Screw', 2]]);
    expect(intake.lines.filter((line) => line.name?.value === 'Screw').map((line) => [line.qty?.value, line.parent])).toEqual([
      [2, 'r:csv!2'],
      [2, 'r:csv!4'],
    ]);
  });
});
