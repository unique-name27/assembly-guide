/**
 * A workbook, as the spreadsheet library hands it over, to plain Grids.
 *
 * This file imports no library: it takes the workbook object (SheetJS's shape) and reads the few
 * fields it needs. The workbook must have been read with `cellStyles: true` (or the library does
 * not report hidden rows and columns) and `cellDates: true` (so that a date cell says it is one).
 * READ_OPTIONS holds exactly that.
 */
import { COLS_MARGIN, MOST_COLS, MOST_ROWS, type Cell, type Grid } from './grid';
import { lowerDigits, raiseDigits } from './table';

/** The options every workbook is read with. */
export const READ_OPTIONS = { type: 'array', cellStyles: true, cellDates: true, cellNF: true, cellText: true } as const;

export { MOST_ROWS };
/** How many rows from the top are handed to `headedWidth`: the headings are looked for in the first 30 rows that are not empty. */
const TOP_ROWS = 60;
/** How far to the right the headings are looked for. */
const TOP_COLS = 1024;

export interface CellLike {
  /** b boolean, n number, e error, s text, d date, z empty. */
  t?: string;
  v?: unknown;
  /** The text the sheet shows. */
  w?: string;
  /** The number format. */
  z?: unknown;
  /** Text cells: the cell's runs as HTML, with <sup> and <sub> round what is raised or lowered. */
  h?: unknown;
}
export interface SheetLike {
  '!ref'?: string;
  '!merges'?: { s: { r: number; c: number }; e: { r: number; c: number } }[];
  '!rows'?: ({ hidden?: boolean } | null | undefined)[];
  '!cols'?: ({ hidden?: boolean } | null | undefined)[];
  [address: string]: unknown;
}
export interface WorkbookLike {
  SheetNames: string[];
  Sheets: Record<string, SheetLike | undefined>;
  Workbook?: { Sheets?: ({ name?: string; Hidden?: number } | undefined)[] };
}

function columnIndex(letters: string): number {
  let n = 0;
  for (const letter of letters) n = n * 26 + (letter.charCodeAt(0) - 64);
  return n - 1;
}

function columnLetters(c: number): string {
  let letters = '';
  for (let n = c; n >= 0; n = Math.floor(n / 26) - 1) letters = String.fromCharCode(65 + (n % 26)) + letters;
  return letters;
}

function rangeOf(ref: string | undefined): { r0: number; c0: number; r1: number; c1: number } | null {
  const match = /^\$?([A-Z]+)\$?(\d+)(?::\$?([A-Z]+)\$?(\d+))?$/.exec(ref ?? '');
  if (!match) return null;
  const c0 = columnIndex(match[1] ?? 'A');
  const r0 = Number(match[2]) - 1;
  return { r0, c0, r1: match[4] ? Number(match[4]) - 1 : r0, c1: match[3] ? columnIndex(match[3]) : c0 };
}

/** A number format that shows a date or a time: it has a day, month, year, hour or second letter outside quotes and brackets. */
function isDateFormat(format: unknown): boolean {
  if (typeof format !== 'string' || /^general$/i.test(format)) return false;
  const bare = format.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').replace(/\\./g, '');
  return /[dmyhs]/i.test(bare);
}

/**
 * The text of a cell that has raised or lowered runs in it (a footnote mark typed as a small "1"),
 * with the digits of those runs written as raised or lowered characters, so that "0.6" and a
 * raised "1" never read as 0.61. `html` is the library's own rendering of the cell's runs. Null
 * when the cell has no such run, or when what comes out is not the cell's own text.
 */
function raisedText(html: unknown, shown: string): string | null {
  if (typeof html !== 'string' || !/<su[pb]>/i.test(html)) return null;
  let out = '';
  const raised: ('sup' | 'sub')[] = [];
  const scan = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)[^>]*>|([^<]+)/g;
  for (let match = scan.exec(html); match; match = scan.exec(html)) {
    const text = match[3];
    if (text !== undefined) {
      const plain = text.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/gi, (whole, name: string) => {
        const low = name.toLowerCase();
        if (low === 'amp') return '&';
        if (low === 'lt') return '<';
        if (low === 'gt') return '>';
        if (low === 'quot') return '"';
        if (low === 'apos') return "'";
        const code = low.startsWith('#x') ? Number.parseInt(low.slice(2), 16) : Number(low.slice(1));
        return Number.isInteger(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
      });
      const how = raised[raised.length - 1];
      out += how ? raiseDigits(plain, how) : plain;
      continue;
    }
    const tag = (match[2] ?? '').toLowerCase();
    if (tag === 'sup' || tag === 'sub') {
      if (match[1] === '/') raised.pop();
      else raised.push(tag);
    } else if (tag === 'br') out += '\n';
  }
  const text = out.trim();
  const squeeze = (value: string) => value.replace(/\s+/g, ' ');
  return text !== shown && squeeze(lowerDigits(text)) === squeeze(shown) ? text : null;
}

function toCell(cell: CellLike | undefined): Cell {
  if (!cell || cell.t === 'z' || cell.v === undefined || cell.v === null) return { text: '', type: 'empty' };
  const plain = (typeof cell.w === 'string' ? cell.w : cell.v instanceof Date ? cell.v.toISOString().slice(0, 10) : String(cell.v)).trim();
  const shown = (cell.t === 's' ? raisedText(cell.h, plain) : null) ?? plain;
  if (cell.t === 'e') return { text: shown === '' ? '#ERROR' : shown, type: 'error' };
  if (shown === '') return { text: '', type: 'empty' };
  if (cell.t === 'd' || cell.v instanceof Date) return { text: shown, type: 'date' };
  if (cell.t === 'n') return { text: shown, type: isDateFormat(cell.z) ? 'date' : 'number' };
  if (cell.t === 'b') return { text: shown, type: 'bool' };
  return { text: shown, type: 'text' };
}

/**
 * Every sheet of a workbook that is not hidden, as a Grid; the names of the hidden sheets; and
 * the sheets that are longer than this tool reads (they are cut at MOST_ROWS rows, and the
 * caller must say so). Empty rows at the end of a sheet are dropped BEFORE the limit is applied,
 * so a sheet whose formatting runs to row 1,048,576 is not "too long".
 *
 * Every row is built as wide as the sheet is read, so one filled cell far to the right (a stray
 * mark in column XFD) would make every row sixteen thousand cells wide. The width is therefore
 * limited: `headedWidth` is given the top of the sheet (each row only as far as it is filled) and
 * says how many columns carry headings; the sheet is read that far plus COLS_MARGIN columns. With
 * no such answer it is read to MOST_COLS columns. A sheet that was cut is listed in `tooWide`
 * (`known`: the limit came from its headings, so nothing that is used was lost).
 */
export function workbookToGrids(
  book: WorkbookLike,
  headedWidth?: (top: Grid) => number | null,
): { grids: Grid[]; hiddenSheets: string[]; tooLong: { sheet: string; rows: number }[]; tooWide: { sheet: string; cols: number; read: number; known: boolean }[] } {
  const grids: Grid[] = [];
  const hiddenSheets: string[] = [];
  const tooLong: { sheet: string; rows: number }[] = [];
  const tooWide: { sheet: string; cols: number; read: number; known: boolean }[] = [];
  book.SheetNames.forEach((name, index) => {
    if ((book.Workbook?.Sheets?.[index]?.Hidden ?? 0) !== 0) {
      hiddenSheets.push(name);
      return;
    }
    const sheet = book.Sheets[name];
    const range = rangeOf(sheet?.['!ref']);
    if (!sheet || !range) {
      grids.push({ sheet: name, cells: [], firstRow: 1, hiddenRows: [], hiddenCols: [] });
      return;
    }
    // Find the last row and column that show anything, without building the empty ones.
    let lastRow = -1;
    let lastCol = -1;
    /** For each of the top rows: the last column that shows anything. */
    const topLast: number[] = [];
    for (const address of Object.keys(sheet)) {
      if (address.startsWith('!')) continue;
      const at = /^([A-Z]+)(\d+)$/.exec(address);
      if (!at) continue;
      if (toCell(sheet[address] as CellLike).type === 'empty') continue;
      const r = Number(at[2]) - 1;
      const c = columnIndex(at[1] ?? 'A');
      lastRow = Math.max(lastRow, r);
      lastCol = Math.max(lastCol, c);
      if (r < TOP_ROWS) topLast[r] = Math.max(topLast[r] ?? -1, c);
    }
    if (lastRow < 0) {
      grids.push({ sheet: name, cells: [], firstRow: 1, hiddenRows: [], hiddenCols: [] });
      return;
    }
    let rows = lastRow + 1;
    if (rows > MOST_ROWS) {
      tooLong.push({ sheet: name, rows });
      rows = MOST_ROWS;
    }
    const allLetters: string[] = [];
    const letterOf = (c: number): string => (allLetters[c] ??= columnLetters(c));
    const rowTo = (r: number, width: number): Cell[] => Array.from({ length: width }, (_, c) => toCell(sheet[`${letterOf(c)}${r + 1}`] as CellLike | undefined));
    const merges = sheet['!merges'] ?? [];
    // How wide the sheet is read. Asked of the top rows, each built only as far as it is filled.
    let width = lastCol + 1;
    let known = false;
    if (width > COLS_MARGIN) {
      let headed: number | null = null;
      if (headedWidth) {
        const top: Cell[][] = [];
        for (let r = 0; r < Math.min(rows, TOP_ROWS); r += 1) top.push(rowTo(r, Math.min((topLast[r] ?? -1) + 1, TOP_COLS)));
        for (const merge of merges) {
          for (let r = merge.s.r; r <= Math.min(merge.e.r, top.length - 1); r += 1) {
            const row = top[r];
            if (!row) continue;
            for (let c = merge.s.c; c <= Math.min(merge.e.c, row.length - 1); c += 1) {
              if (r !== merge.s.r || c !== merge.s.c) row[c] = { text: '', type: 'empty', from: { r: merge.s.r, c: merge.s.c } };
            }
          }
        }
        headed = headedWidth({ sheet: name, cells: top, firstRow: 1, hiddenRows: [], hiddenCols: [] });
      }
      known = headed !== null;
      width = Math.min(width, headed !== null ? headed + COLS_MARGIN : MOST_COLS);
    }
    if (width < lastCol + 1) tooWide.push({ sheet: name, cols: lastCol + 1, read: width, known });
    const widest = width - 1;
    const cells: Cell[][] = [];
    for (let r = 0; r < rows; r += 1) cells.push(rowTo(r, width));
    for (const merge of merges) {
      for (let r = merge.s.r; r <= Math.min(merge.e.r, rows - 1); r += 1) {
        for (let c = merge.s.c; c <= Math.min(merge.e.c, widest); c += 1) {
          if (r === merge.s.r && c === merge.s.c) continue;
          const row = cells[r];
          if (row) row[c] = { text: '', type: 'empty', from: { r: merge.s.r, c: merge.s.c } };
        }
      }
    }
    const hiddenRows: number[] = [];
    (sheet['!rows'] ?? []).forEach((row, r) => {
      if (row?.hidden && r < rows) hiddenRows.push(r + 1);
    });
    const hiddenCols: number[] = [];
    (sheet['!cols'] ?? []).forEach((col, c) => {
      if (col?.hidden && c <= widest) hiddenCols.push(c);
    });
    const cut = { ...(lastRow + 1 > rows ? { rows: lastRow + 1 } : {}), ...(width < lastCol + 1 ? { cols: lastCol + 1 } : {}) };
    grids.push({ sheet: name, cells, firstRow: 1, hiddenRows, hiddenCols, ...(Object.keys(cut).length > 0 ? { cut } : {}) });
  });
  return { grids, hiddenSheets, tooLong, tooWide };
}
