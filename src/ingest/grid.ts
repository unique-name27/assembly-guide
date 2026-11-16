/**
 * A table as every spreadsheet reader sees it: rows of cells, each with the text the sheet shows.
 * A workbook sheet, a CSV file and a table inside a Word document all become a Grid, so nothing
 * after this file knows which it was.
 */

export interface Cell {
  /** What the sheet shows, trimmed. '' for an empty cell and for every cell of a merge but its first. */
  text: string;
  type: 'text' | 'number' | 'date' | 'bool' | 'error' | 'empty';
  /** Set on every cell of a merged block except its top-left one: where that top-left cell is (indices into `cells`). */
  from?: { r: number; c: number };
}

export interface Grid {
  /** The sheet's name. '' for a CSV file and for a table in a document. */
  sheet: string;
  cells: Cell[][];
  /** The spreadsheet's own number of `cells[0]` (1 unless rows above were cut). */
  firstRow: number;
  /** Hidden rows, as the spreadsheet's own row numbers. */
  hiddenRows: number[];
  /** Hidden columns, counted from 0. */
  hiddenCols: number[];
  /**
   * Set only when the table is longer or wider than this tool reads and was cut: how many rows
   * and columns it really has. Whoever reads the grid must say so to the author.
   */
  cut?: { rows?: number; cols?: number };
}

/** The most rows of one table that are read. Empty rows at the end do not count. */
export const MOST_ROWS = 5000;
/** The most columns of one table that are read when nothing says where its headings end. */
export const MOST_COLS = 256;
/** How many columns to the right of the last heading this tool knows are still read. */
export const COLS_MARGIN = 16;

const NOTHING: Cell = Object.freeze({ text: '', type: 'empty' }) as Cell;

/** The cell at a row and column of `cells`; an empty cell when there is none. */
export function cellAt(grid: Grid, r: number, c: number): Cell {
  return grid.cells[r]?.[c] ?? NOTHING;
}

/** The spreadsheet's own number of row `r` of `cells`. */
export function rowNumber(grid: Grid, r: number): number {
  return grid.firstRow + r;
}

/** The widest row. */
export function widthOf(grid: Grid): number {
  let width = 0;
  for (const row of grid.cells) width = Math.max(width, row.length);
  return width;
}

/** "A" for 0, "Z" for 25, "AA" for 26. */
export function colLetter(c: number): string {
  let letters = '';
  for (let n = c; n >= 0; n = Math.floor(n / 26) - 1) letters = String.fromCharCode(65 + (n % 26)) + letters;
  return letters;
}

/** True when no cell of the row shows anything. */
export function isBlankRow(grid: Grid, r: number): boolean {
  return (grid.cells[r] ?? []).every((cell) => cell.text === '');
}

type Loose = string | number | boolean | null | undefined | Cell;

function toCell(value: Loose): Cell {
  if (value === null || value === undefined) return { text: '', type: 'empty' };
  if (typeof value === 'object') return { ...value };
  if (typeof value === 'number') return { text: String(value), type: 'number' };
  if (typeof value === 'boolean') return { text: value ? 'TRUE' : 'FALSE', type: 'bool' };
  const text = value.trim();
  return text === '' ? { text: '', type: 'empty' } : { text, type: 'text' };
}

/**
 * A Grid from plain rows, for tests and for the tables of a document. A string is a text cell, a
 * number a number cell, null an empty one; a ready-made Cell is taken as it is. `merges` lists
 * merged blocks as [first row, first column, last row, last column], counted from 0.
 */
export function gridFromRows(
  rows: readonly (readonly Loose[])[],
  options: { sheet?: string; firstRow?: number; hiddenRows?: number[]; hiddenCols?: number[]; merges?: readonly (readonly [number, number, number, number])[] } = {},
): Grid {
  const width = rows.reduce((most, row) => Math.max(most, row.length), 0);
  const cells = rows.map((row) => Array.from({ length: width }, (_, c) => toCell(row[c])));
  for (const [r0, c0, r1, c1] of options.merges ?? []) {
    for (let r = r0; r <= r1; r += 1) {
      for (let c = c0; c <= c1; c += 1) {
        if (r === r0 && c === c0) continue;
        const row = cells[r];
        if (row && c < row.length) row[c] = { text: '', type: 'empty', from: { r: r0, c: c0 } };
      }
    }
  }
  return { sheet: options.sheet ?? '', cells, firstRow: options.firstRow ?? 1, hiddenRows: options.hiddenRows ?? [], hiddenCols: options.hiddenCols ?? [] };
}

/**
 * The same grid with every cell of a merged block showing what its first cell shows (the `from`
 * mark is kept, so a reader can still tell a filled cell from a merged one).
 */
export function fillMerges(grid: Grid): Grid {
  const cells = grid.cells.map((row) =>
    row.map((cell) => {
      if (!cell.from) return cell;
      const anchor = cellAt(grid, cell.from.r, cell.from.c);
      return { text: anchor.text, type: anchor.type, from: cell.from };
    }),
  );
  return { ...grid, cells };
}

/** How many cells of row `r` are merged with the cell at column `c` (that cell included). */
export function mergeWidth(grid: Grid, r: number, c: number): number {
  let width = 1;
  for (const cell of grid.cells[r] ?? []) if (cell.from && cell.from.r === r && cell.from.c === c) width += 1;
  return width;
}

/** The grid with nothing marked hidden: what "Read the hidden rows too" passes on. */
export function withHiddenShown(grid: Grid): Grid {
  return { ...grid, hiddenRows: [], hiddenCols: [] };
}
