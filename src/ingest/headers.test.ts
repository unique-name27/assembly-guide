// Finding the heading row and saying which column is what, from the headings alone.
import { describe, expect, it } from 'vitest';
import { gridFromRows } from './grid';
import { findHeader, looksLike, mapColumns, normHeading, verifyColumns } from './headers';

const roles = (map: ReturnType<typeof mapColumns>) => map.columns.map((column) => column.role);

describe('normHeading', () => {
  const table: [string, string, string | null][] = [
    ['Part number', 'part number', null],
    ['  PART   NUMBER ', 'part number', null],
    ['P/N', 'p n', null],
    ["Q'ty", 'q ty', null],
    ['No. off', 'no off', null],
    ['Part #', 'part #', null],
    ['#', '#', null],
    ['Torque (Nm)', 'torque', 'Nm'],
    ['Torque [in-lb]', 'torque', 'in-lb'],
    ['Sign-off', 'sign off', null],
    ['Ｓｔｅｐ', 'step', null],
    ['(Nm)', 'nm', null],
  ];
  for (const [written, words, unit] of table) {
    it(`"${written}" is compared as "${words}"${unit ? ` with the unit ${unit}` : ''}`, () => {
      expect(normHeading(written)).toEqual({ words, unit });
    });
  }
});

describe('findHeader', () => {
  it('finds headings under a title block', () => {
    const grid = gridFromRows([
      ['4U GPU server: assembly procedure'],
      ['Rev C, for the pilot build'],
      [],
      ['Op', 'P/N', 'Description', 'QTY'],
      [1, 'MBD-X13DEG-QT', 'Mainboard', 1],
    ]);
    expect(findHeader(grid)).toEqual({ row: 4, rows: 1 });
  });

  it('gives the spreadsheet\'s own row number when the grid does not start at row 1', () => {
    const grid = gridFromRows([['title'], ['Step', 'Part name']], { firstRow: 10 });
    expect(findHeader(grid)).toEqual({ row: 11, rows: 1 });
  });

  it('takes the upper of two rows that would both do', () => {
    const grid = gridFromRows([
      ['Step', 'Part name', 'Quantity'],
      ['Step', 'Part name', 'Quantity'],
    ]);
    expect(findHeader(grid)).toEqual({ row: 1, rows: 1 });
  });

  it('needs two known headings: a row with one is not a heading row', () => {
    expect(findHeader(gridFromRows([['Step', 'Colour', 'Owner'], ['1', 'red', 'me']]))).toBeNull();
    expect(findHeader(gridFromRows([['1', 'Mainboard'], ['2', 'Lid']]))).toBeNull();
  });

  it('looks at the first 30 rows that are not empty, and no further', () => {
    const filler = Array.from({ length: 30 }, (_, i) => [`line ${i}`]);
    expect(findHeader(gridFromRows([...filler, ['Step', 'Part name']]))).toBeNull();
    expect(findHeader(gridFromRows([...filler.slice(0, 29), ['Step', 'Part name']]))).toEqual({ row: 30, rows: 1 });
    // Empty rows do not count towards the 30.
    expect(findHeader(gridFromRows([[], [], [], ...filler.slice(0, 29), ['Step', 'Part name']]))).toEqual({ row: 33, rows: 1 });
  });

  it('reads headings that stand in two rows', () => {
    const grid = gridFromRows(
      [
        ['Step', 'Part name', 'Cable from', null, 'Cable to', null],
        [null, null, 'part', 'label', 'part', 'label'],
        [6, 'Drive data cable', 'Mainboard', 'DATA 1', 'Drive board', 'DATA'],
      ],
      { merges: [[0, 2, 0, 3], [0, 4, 0, 5], [0, 0, 1, 0], [0, 1, 1, 1]] },
    );
    const header = findHeader(grid);
    expect(header).toEqual({ row: 1, rows: 2 });
    expect(roles(mapColumns(grid, { row: 1, rows: 2 }, 'steps'))).toEqual(['step', 'name', 'cableFromPart', 'cableFromLabel', 'cableToPart', 'cableToLabel']);
  });

  it('does not take the first data row for a second heading row', () => {
    const grid = gridFromRows([
      ['Step', 'Instruction', 'Part number', 'Quantity'],
      ['1', 'Check the torque', 'MS-0304-ZN', '9'],
    ]);
    expect(findHeader(grid)).toEqual({ row: 1, rows: 1 });
  });
});

describe('mapColumns', () => {
  it('takes the unit off "Torque (Nm)" and keeps it as a hint', () => {
    const map = mapColumns(gridFromRows([['Step', 'Part name', 'Torque (Nm)']]), { row: 1, rows: 1 }, 'steps');
    expect(map.columns[2]).toMatchObject({ role: 'torque', unitHint: 'Nm', unsure: false });
  });

  it('reads a heading that is only a unit as the torque, in that unit', () => {
    const map = mapColumns(gridFromRows([['Step', 'Part name', 'in-lb']]), { row: 1, rows: 1 }, 'steps');
    expect(map.columns[2]).toMatchObject({ role: 'torque', unitHint: 'in-lb' });
    const nm = mapColumns(gridFromRows([['Step', 'Part name', 'Nm']]), { row: 1, rows: 1 }, 'steps');
    expect(nm.columns[2]).toMatchObject({ role: 'torque', unitHint: 'Nm' });
  });

  it('reads "Unit" as the torque\'s unit only straight after the Torque column', () => {
    expect(roles(mapColumns(gridFromRows([['Step', 'Part name', 'Torque', 'Unit']]), { row: 1, rows: 1 }, 'steps'))).toEqual(['step', 'name', 'torque', 'torqueUnit']);
    expect(roles(mapColumns(gridFromRows([['Step', 'Part name', 'Torque', 'UoM']]), { row: 1, rows: 1 }, 'steps'))).toEqual(['step', 'name', 'torque', 'torqueUnit']);
    expect(roles(mapColumns(gridFromRows([['Step', 'Unit', 'Part name', 'Torque']]), { row: 1, rows: 1 }, 'steps'))).toEqual(['step', null, 'name', 'torque']);
  });

  it('gives an unknown heading no role, and does not guess from the values under it', () => {
    const grid = gridFromRows([
      ['Step', 'Thing', 'Howmany'],
      ['1', 'MS-0304-ZN', '9'],
      ['2', 'FAN-0218L4', '6'],
    ]);
    expect(roles(mapColumns(grid, { row: 1, rows: 1 }, 'steps'))).toEqual(['step', null, null]);
  });

  it('reads "Description" as the part name when the sheet has an instruction column', () => {
    const map = mapColumns(gridFromRows([['Op', 'Action', 'P/N', 'Description', 'QTY']]), { row: 1, rows: 1 }, 'steps');
    expect(roles(map)).toEqual(['step', 'title', 'pn', 'name', 'qty']);
    expect(map.columns[3]?.unsure).toBe(false);
  });

  it('reads "Description" as the instruction when the sheet has another part-name column', () => {
    const map = mapColumns(gridFromRows([['Step', 'Description', 'Part', 'Qty']]), { row: 1, rows: 1 }, 'steps');
    expect(roles(map)).toEqual(['step', 'title', 'name', 'qty']);
  });

  it('leaves "Description" for the author when the sheet has both an instruction and a part name', () => {
    const map = mapColumns(gridFromRows([['Step', 'Instruction', 'Part name', 'Description']]), { row: 1, rows: 1 }, 'steps');
    expect(map.columns[3]).toMatchObject({ role: null, unsure: true });
  });

  it('reads "Description" in a parts list as the part name', () => {
    expect(roles(mapColumns(gridFromRows([['Item', 'Part number', 'Description', 'Qty'], ['1', 'A-1', 'x', '1']]), { row: 1, rows: 1 }, 'bom'))).toEqual(['line', 'pn', 'name', 'qty']);
  });

  it('reads a parts list\'s "Item" column as names when fewer than 6 cells in 10 are whole numbers', () => {
    const names = gridFromRows([['Item', 'Qty'], ['Mainboard', '1'], ['Lid', '1'], ['Fan', '6']]);
    expect(mapColumns(names, { row: 1, rows: 1 }, 'bom').columns[0]).toMatchObject({ role: 'name', unsure: true });
    const numbers = gridFromRows([['Item', 'Description', 'Qty'], ['1', 'Mainboard', '1'], ['2', 'Lid', '1'], ['3', 'Fan', '6']]);
    expect(mapColumns(numbers, { row: 1, rows: 1 }, 'bom').columns[0]).toMatchObject({ role: 'line', unsure: false });
    // Exactly 6 in 10 are numbers: still a line number.
    const sixInTen = gridFromRows([['#', 'Description'], ...['1', '2', '3', '4', '5', '6', 'a', 'b', 'c', 'd'].map((value) => [value, 'x'])]);
    expect(mapColumns(sixInTen, { row: 1, rows: 1 }, 'bom').columns[0]?.role).toBe('line');
    const fiveInTen = gridFromRows([['#', 'Qty'], ...['1', '2', '3', '4', '5', 'a', 'b', 'c', 'd', 'e'].map((value) => [value, '1'])]);
    expect(mapColumns(fiveInTen, { row: 1, rows: 1 }, 'bom').columns[0]?.role).toBe('name');
  });

  it('gives a hidden column no role', () => {
    const grid = gridFromRows([['Step', 'Part name', 'Quantity']], { hiddenCols: [2] });
    expect(roles(mapColumns(grid, { row: 1, rows: 1 }, 'steps'))).toEqual(['step', 'name', null]);
  });

  it('uses one column per role: an exact heading wins, the other is set aside and both are marked', () => {
    const map = mapColumns(gridFromRows([['Step', 'Part name', 'Qty 4-GPU', 'Qty']]), { row: 1, rows: 1 }, 'steps');
    expect(map.columns.map((column) => [column.role, column.unsure, column.was ?? null])).toEqual([
      ['step', false, null],
      ['name', false, null],
      [null, true, 'qty'],
      ['qty', true, null],
    ]);
  });

  it('keeps every Warning column: a step may have several', () => {
    const map = mapColumns(gridFromRows([['Step', 'Part name', 'Warning', 'Safety']]), { row: 1, rows: 1 }, 'steps');
    expect(roles(map)).toEqual(['step', 'name', 'warning', 'warning']);
    expect(map.columns.some((column) => column.unsure)).toBe(false);
  });
});

describe('verifyColumns', () => {
  it('stops when no column holds the part number or the part name', () => {
    const grid = gridFromRows([['Step', 'Instruction', 'Quantity'], ['1', 'Do it', '2']]);
    const notes = verifyColumns(grid, mapColumns(grid, { row: 1, rows: 1 }, 'steps'));
    expect(notes).toEqual([{ code: 'COLUMN_MISSING', level: 'stop', message: 'Choose which column holds the part number or the part name.' }]);
  });

  it('says so when two columns look like the quantity', () => {
    const grid = gridFromRows([['Step', 'Part name', 'Qty 4-GPU', 'Qty 8-GPU'], ['1', 'GPU module', '4', '8']]);
    const notes = verifyColumns(grid, mapColumns(grid, { row: 1, rows: 1 }, 'steps'));
    expect(notes).toEqual([{ code: 'COLUMN_TWICE', level: 'check', message: 'Two columns look like the quantity: columns C and D. Choose one.' }]);
    // (By letter, not by heading: the note is kept in the draft, and only one of the two columns is used.)
    expect(JSON.stringify(notes)).not.toContain('GPU');
  });

  it('says so when a column headed "Qty" does not hold quantities', () => {
    const grid = gridFromRows([
      ['Step', 'Part name', 'Qty'],
      ['1', 'Mainboard', 'left side'],
      ['2', 'Lid', 'on top'],
      ['3', 'Fan', 'rear'],
      ['4', 'Drive', '8'],
    ]);
    const notes = verifyColumns(grid, mapColumns(grid, { row: 1, rows: 1 }, 'steps'));
    expect(notes).toEqual([{ code: 'COLUMN_ODD', level: 'check', message: 'Column C is headed "Qty", but most of its cells are not quantities.' }]);
  });

  it('does not call a quantity column odd for holding "AR", "DNP" or "1,000": those are quantities that need an answer', () => {
    const grid = gridFromRows([['Item', 'Description', 'Qty'], ['1', 'Paste', 'AR'], ['2', 'Label', 'DNP'], ['3', 'Screw', '1,000'], ['4', 'Lid', '1']]);
    expect(verifyColumns(grid, mapColumns(grid, { row: 1, rows: 1 }, 'bom'))).toEqual([]);
  });

  it('lists the columns that are not used, by name, for the screen', () => {
    const grid = gridFromRows([['Step', 'Part name', 'Unit price', 'Supplier', 'Lead time'], ['1', 'Lid', '4.50', 'Acme', '3 weeks']]);
    const notes = verifyColumns(grid, mapColumns(grid, { row: 1, rows: 1 }, 'steps'));
    expect(notes).toEqual([{ code: 'COLUMN_UNUSED', level: 'info', message: '3 columns are not used and not kept: "Unit price", "Supplier", "Lead time".' }]);
  });
});

describe('looksLike', () => {
  const kind = (headings: string[], input: 'steps' | 'bom') => looksLike(mapColumns(gridFromRows([headings]), { row: 1, rows: 1 }, input));

  it('a sheet with a Step or an Instruction column is a step spreadsheet', () => {
    expect(kind(['Step', 'Part name', 'Quantity'], 'steps')).toBe('steps');
    expect(kind(['Instruction', 'Part number'], 'steps')).toBe('steps');
    expect(kind(['Op', 'Action'], 'steps')).toBe('steps');
  });

  it('a sheet with neither, and a part number or a name, is a parts list', () => {
    expect(kind(['Item', 'Part number', 'Description', 'Qty'], 'steps')).toBe('bom');
    expect(kind(['Item', 'Part number', 'Description', 'Qty'], 'bom')).toBe('bom');
    expect(kind(['Part name', 'Quantity'], 'steps')).toBe('bom');
  });

  it('a sheet with none of them is neither', () => {
    expect(kind(['Colour', 'Owner'], 'steps')).toBe('neither');
    expect(kind(['Quantity', 'Found in'], 'bom')).toBe('neither');
  });
});
