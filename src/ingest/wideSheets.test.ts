// A table that is far wider or longer than its content: one stray cell far to the right must not
// make every row sixteen thousand cells wide, and a text table has the same row limit as a sheet.
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { csvToGrid } from './csv';
import { colLetter, COLS_MARGIN, MOST_COLS, MOST_ROWS, type Grid } from './grid';
import { headedWidth, readInstructions, type Readers, type XlsxLike } from './read';
import { workbookToGrids, type WorkbookLike } from './xlsxGrid';

const readers: Readers = { xlsx: XLSX as unknown as XlsxLike };
const HEAD = ['Step', 'Instruction', 'Part number', 'Part name', 'Quantity'];
const body = (rows: number): (string | number)[][] => Array.from({ length: rows }, (_, n) => [n + 1, `Fit part ${n + 1}`, '', `Part ${n + 1}`, 1]);
const cellsOf = (grid: Grid | undefined): number => (grid?.cells ?? []).reduce((sum, row) => sum + row.length, 0);

/**
 * A workbook with the headings in row 1, `rows` rows under them, and whatever `stray` adds (address to text).
 * `like` is the workbook as the library hands it over; `bytes()` is the file (the library itself is slow to
 * write a sheet that runs to column XFD, so the files are kept short).
 */
function book(rows: number, stray: Record<string, string>, head: readonly string[] = HEAD): { bytes: () => Uint8Array; like: WorkbookLike } {
  const sheet = XLSX.utils.aoa_to_sheet([[...head], ...body(rows)]);
  let lastCol = head.length - 1;
  let lastRow = rows;
  for (const [address, text] of Object.entries(stray)) {
    sheet[address] = { t: 's', v: text };
    const at = XLSX.utils.decode_cell(address);
    lastCol = Math.max(lastCol, at.c);
    lastRow = Math.max(lastRow, at.r);
  }
  sheet['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: lastRow, c: lastCol } });
  const bytes = (): Uint8Array => {
    const made = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(made, sheet, 'Steps');
    return new Uint8Array(XLSX.write(made, { type: 'buffer', bookType: 'xlsx' }) as ArrayBufferLike);
  };
  return { bytes, like: { SheetNames: ['Steps'], Sheets: { Steps: sheet as unknown as WorkbookLike['Sheets'][string] } } };
}

describe('a sheet with a stray cell far to the right', () => {
  it('is read as far as its headings and a little further, not as far as the stray cell', () => {
    const { like } = book(600, { XFD1: 'x' });
    const got = workbookToGrids(like, headedWidth);
    const grid = got.grids[0];
    expect(got.tooWide).toEqual([{ sheet: 'Steps', cols: 16384, read: HEAD.length + COLS_MARGIN, known: true }]);
    expect(grid?.cut).toEqual({ cols: 16384 });
    expect(grid?.cells).toHaveLength(601);
    // 601 rows of 21 cells: about twelve thousand cells, where there were nearly ten million.
    expect(cellsOf(grid)).toBe(601 * (HEAD.length + COLS_MARGIN));
    expect(grid?.cells[600]?.slice(0, 5).map((cell) => cell.text)).toEqual(['600', 'Fit part 600', '', 'Part 600', '1']);
  });

  it('the same wherever the stray cell stands, and with several of them', () => {
    const strays: Record<string, string>[] = [{ XFD300: 'x' }, { ZZ2: 'a', XFD601: 'b', AAA40: 'c' }];
    for (const stray of strays) {
      const got = workbookToGrids(book(600, stray).like, headedWidth);
      expect(cellsOf(got.grids[0])).toBe(601 * (HEAD.length + COLS_MARGIN));
      expect(got.tooWide[0]?.known).toBe(true);
    }
  });

  it('the file is read with the same steps and rows as without the stray cell, and says what was not read', async () => {
    const clean = await readInstructions(book(40, {}).bytes(), 'a.xlsx', readers);
    const wide = await readInstructions(book(40, { XFD1: 'call Bob about the discount' }).bytes(), 'a.xlsx', readers);
    if (clean.state !== 'read' || wide.state !== 'read') throw new Error('refused');
    expect(wide.intake.steps.length).toBe(40);
    expect(wide.intake.lines).toEqual(clean.intake.lines);
    expect(wide.intake.steps).toEqual(clean.intake.steps);
    expect(wide.intake.notes.filter((note) => note.code === 'SHEET_TOO_WIDE')).toEqual([{ code: 'SHEET_TOO_WIDE', level: 'info', message: 'The sheet "Steps" has something as far right as column XFD, more than 16 columns past the last heading that was read. Columns after U were not read.' }]);
    // What stood out there is in nothing that is kept.
    expect(JSON.stringify(wide.intake)).not.toContain('Bob');
  });

  it('with no row of headings to go by, the sheet is read to the fixed limit and the author is told to look', async () => {
    const { like, bytes } = book(20, { XFD3: 'x' }, ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon']);
    const got = workbookToGrids(like, headedWidth);
    expect(got.tooWide).toEqual([{ sheet: 'Steps', cols: 16384, read: MOST_COLS, known: false }]);
    expect(cellsOf(got.grids[0])).toBe(21 * MOST_COLS);
    const read = await readInstructions(bytes(), 'a.xlsx', readers);
    if (read.state !== 'read') throw new Error('refused');
    expect(read.intake.notes.filter((note) => note.code === 'SHEET_TOO_WIDE')).toEqual([{ code: 'SHEET_TOO_WIDE', level: 'check', message: 'The sheet "Steps" has something as far right as column XFD. Columns after IV were not read.' }]);
  });

  it('a sheet that is simply wide is not cut: headings this tool knows far to the right are still read', () => {
    const head = [...HEAD, ...Array.from({ length: 40 }, (_, n) => `Extra ${n + 1}`), 'Found in'];
    const { like } = book(20, {}, head);
    const got = workbookToGrids(like, headedWidth);
    expect(got.tooWide).toEqual([]);
    expect(got.grids[0]?.cut).toBeUndefined();
    expect(got.grids[0]?.cells[0]).toHaveLength(head.length);
  });

  it('40 headed columns, the ones this tool knows on the left: all 40 reach the grid, and so "What we found"', async () => {
    // (Headings in another language: this tool knows none of the 35 on the right, and the author must still be able to choose them.)
    const head = [...HEAD, ...Array.from({ length: 35 }, (_, n) => `Spalte ${n + 1}`)];
    expect(head).toHaveLength(40);
    expect(headedWidth({ sheet: 'Steps', cells: [head.map((text) => ({ text, type: 'text' as const }))], firstRow: 1, hiddenRows: [], hiddenCols: [] })).toBe(40);
    const plain = book(20, {}, head);
    const got = workbookToGrids(plain.like, headedWidth);
    expect(got.tooWide).toEqual([]);
    expect(got.grids[0]?.cut).toBeUndefined();
    expect(got.grids[0]?.cells[0]?.map((cell) => cell.text)).toEqual(head);
    // With a stray cell far out as well: the 40 headed columns and the margin are read, and only the stray cell is not.
    const stray = book(20, { XFD9: 'x', AM3: '0.6 Nm' }, head);
    const cut = workbookToGrids(stray.like, headedWidth);
    expect(cut.tooWide).toEqual([{ sheet: 'Steps', cols: 16384, read: 40 + COLS_MARGIN, known: true }]);
    expect(cut.grids[0]?.cells[0]?.slice(0, 40).map((cell) => cell.text)).toEqual(head);
    expect(cut.grids[0]?.cells[2]?.[38]?.text).toBe('0.6 Nm');
    const read = await readInstructions(stray.bytes(), 'a.xlsx', readers);
    if (read.state !== 'read') throw new Error('refused');
    expect(read.grids?.[0]?.cells[0]?.slice(0, 40).map((cell) => cell.text)).toEqual(head);
    expect(read.map?.columns.map((column) => column.heading)).toEqual(head);
    expect(read.intake.notes.filter((note) => note.code === 'SHEET_TOO_WIDE')).toEqual([{ code: 'SHEET_TOO_WIDE', level: 'info', message: 'The sheet "Steps" has something as far right as column XFD, more than 16 columns past the last heading that was read. Columns after BD were not read.' }]);
    // A column the author then chooses is read: the one under "Spalte 34" (AM) as the torque.
    const chosen = await readInstructions(stray.bytes(), 'a.xlsx', readers, { map: { ...read.map!, columns: read.map!.columns.map((column) => (column.heading === 'Spalte 34' ? { ...column, role: 'torque' as const, by: 'author' as const } : column)) } });
    if (chosen.state !== 'read') throw new Error('refused');
    expect(chosen.intake.steps[1]?.torque.map((torque) => [torque.value.value, torque.value.unit])).toEqual([[0.6, 'Nm']]);
  });

  it('a parts list of 33 headed columns with the known ones in A to C is read whole', () => {
    const head = ['Part number', 'Description', 'Qty', ...Array.from({ length: 30 }, (_, n) => `Kolonne ${n + 1}`)];
    const sheet = XLSX.utils.aoa_to_sheet([head, ...Array.from({ length: 5 }, (_, n) => [`PN-${n}`, `Part ${n}`, 1, ...Array.from({ length: 30 }, (_, c) => `v${c}`)])]);
    const got = workbookToGrids({ SheetNames: ['BOM'], Sheets: { BOM: sheet as unknown as WorkbookLike['Sheets'][string] } }, headedWidth);
    expect(got.tooWide).toEqual([]);
    expect(got.grids[0]?.cells[0]).toHaveLength(33);
    expect(got.grids[0]?.cells[5]?.[32]?.text).toBe('v29');
  });

  it('the headings are followed over small gaps, and a lone cell far out in the heading row is not one of them', () => {
    const row = (cells: Record<number, string>, width: number) => Array.from({ length: width }, (_, c) => ({ text: cells[c] ?? '', type: cells[c] ? ('text' as const) : ('empty' as const) }));
    const top = (cells: Record<number, string>, width: number): Grid => ({ sheet: 'Steps', cells: [row(cells, width)], firstRow: 1, hiddenRows: [], hiddenCols: [] });
    const known = { 0: 'Step', 1: 'Instruction', 2: 'Part name', 3: 'Quantity' };
    expect(headedWidth(top(known, 4))).toBe(4);
    // A gap of 16 empty columns is followed; a gap of 17 is not.
    expect(headedWidth(top({ ...known, [3 + COLS_MARGIN + 1]: 'Bemerkung' }, 40))).toBe(3 + COLS_MARGIN + 2);
    expect(headedWidth(top({ ...known, [3 + COLS_MARGIN + 2]: 'Bemerkung' }, 40))).toBe(4);
    expect(headedWidth(top({ ...known, 1000: 'x' }, 1001))).toBe(4);
    // A known heading far to the right is always reached, and the headings after it are followed from there.
    expect(headedWidth(top({ ...known, 200: 'Torque', 205: 'Anything' }, 300))).toBe(206);
    expect(headedWidth(top({ 0: 'Alpha', 1: 'Beta' }, 2))).toBeNull();
  });

  it('a narrow sheet is never asked about its headings, and a sheet read without the question keeps the fixed limit', () => {
    let asked = 0;
    const narrow = workbookToGrids(book(5, {}).like, () => {
      asked += 1;
      return null;
    });
    expect(asked).toBe(0);
    expect(narrow.grids[0]?.cells[0]).toHaveLength(HEAD.length);
    const plain = workbookToGrids(book(5, { XFD1: 'x' }).like);
    expect(plain.grids[0]?.cells[0]).toHaveLength(MOST_COLS);
  });
});

describe('a text table that is too long or too wide', () => {
  it('has the row limit of a sheet, and says how many rows it really has', async () => {
    const text = `${HEAD.join(',')}\n${body(MOST_ROWS + 1000)
      .map((row) => row.join(','))
      .join('\n')}\n`;
    const grid = csvToGrid(text, ',');
    expect(grid.cells).toHaveLength(MOST_ROWS);
    expect(grid.cut).toEqual({ rows: MOST_ROWS + 1001 });
    const read = await readInstructions(new TextEncoder().encode(text), 'long.csv', readers);
    if (read.state !== 'read') throw new Error('refused');
    expect(read.intake.steps.length).toBe(MOST_ROWS - 1);
    expect(read.intake.notes.filter((note) => note.code === 'SHEET_TOO_LONG')).toEqual([{ code: 'SHEET_TOO_LONG', level: 'check', message: 'The file has 6,001 rows. The most this tool reads is 5,000. The rows after that were not read.' }]);
  });

  it('one line with thousands of separators does not make every row that wide', async () => {
    const text = `${HEAD.join(',')}\n1,Fit the lid,,Lid,1${','.repeat(20000)}x\n${body(1000)
      .slice(1)
      .map((row) => row.join(','))
      .join('\n')}\n`;
    const grid = csvToGrid(text, ',');
    expect(grid.cut).toEqual({ cols: 20005 });
    expect(cellsOf(grid)).toBe(1001 * MOST_COLS);
    const read = await readInstructions(new TextEncoder().encode(text), 'wide.csv', readers);
    if (read.state !== 'read') throw new Error('refused');
    expect(read.intake.steps.length).toBe(1000);
    expect(read.intake.notes.filter((note) => note.code === 'SHEET_TOO_WIDE')).toEqual([{ code: 'SHEET_TOO_WIDE', level: 'check', message: `The file has something as far right as column ${colLetter(20004)}. Columns after IV were not read.` }]);
  });

  it('a table of ordinary size is as it was: no cut, every cell', () => {
    const grid = csvToGrid('a,b,c\n1,2\n\n4,5,6,7\n');
    expect(grid.cut).toBeUndefined();
    expect(grid.cells.map((row) => row.map((cell) => cell.text))).toEqual([
      ['a', 'b', 'c', ''],
      ['1', '2', '', ''],
      ['', '', '', ''],
      ['4', '5', '6', '7'],
    ]);
  });
});
