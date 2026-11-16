/**
 * Says what a file is by looking at its content. The file's name is never used: a spreadsheet
 * renamed ".txt" is still a spreadsheet, and a PDF renamed ".docx" is still a PDF.
 */
import { csvToGrid, decodeText, sniffDelimiter } from './csv';
import { findHeader } from './headers';

export type FileKind = 'xlsx' | 'docx' | 'table-text' | 'prose-text' | 'draft-json' | 'guide-json' | 'office-protected' | 'old-office' | 'pdf' | 'other' | 'empty';

const startsWith = (bytes: Uint8Array, start: readonly number[]): boolean => start.every((byte, i) => bytes[i] === byte);

/** True when the bytes hold this text, one byte per character (file names inside a zip) or two (names inside an old Office file). */
function holds(bytes: Uint8Array, text: string, wide = false): boolean {
  const step = wide ? 2 : 1;
  const last = bytes.length - text.length * step;
  outer: for (let i = 0; i <= last; i += 1) {
    for (let k = 0; k < text.length; k += 1) {
      if (bytes[i + k * step] !== text.charCodeAt(k)) continue outer;
      if (wide && bytes[i + k * step + 1] !== 0) continue outer;
    }
    return true;
  }
  return false;
}

/** True for a zip file (every .xlsx and .docx is one) whose end is missing: a download that was cut short, or a file still being written. */
export function isCutZip(bytes: Uint8Array): boolean {
  if (!startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) return false;
  // A whole zip ends with a record that starts "PK\x05\x06", within its last 64 KB or so.
  for (let i = bytes.length - 4; i >= Math.max(0, bytes.length - 70_000); i -= 1) {
    if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) return false;
  }
  return true;
}

/** Whether a text is a table: most of its lines split into the same number of cells, and a row of column headings is found. */
export function isTableText(text: string): boolean {
  const delimiter = sniffDelimiter(text);
  const grid = csvToGrid(text.slice(0, 200_000), delimiter);
  const rows = grid.cells.filter((row) => row.some((cell) => cell.text !== '')).slice(0, 50);
  if (rows.length < 2) return false;
  const counts = new Map<number, number>();
  for (const row of rows) {
    let last = -1;
    row.forEach((cell, c) => {
      if (cell.text !== '') last = c;
    });
    counts.set(last + 1, (counts.get(last + 1) ?? 0) + 1);
  }
  let usual = 0;
  let times = 0;
  for (const [cells, n] of counts) {
    if (cells >= 2 && n > times) {
      usual = cells;
      times = n;
    }
  }
  if (usual < 2) return false;
  // Sentences have commas too: a table also needs a row of headings this tool knows...
  const header = findHeader(grid);
  if (!header) return false;
  // ...and most of what follows the headings must be rows of that table. (A procedure pasted from
  // Word may hold a small parts table, and its numbered lines have a tab after the number.)
  const lastFilled = (row: (typeof grid.cells)[number]): number => row.reduce((last, cell, c) => (cell.text !== '' ? c : last), -1);
  const need = Math.min(lastFilled(grid.cells[header.row - grid.firstRow] ?? []) + 1, 3);
  const after = grid.cells.slice(header.row - grid.firstRow + header.rows).filter((row) => row.some((cell) => cell.text !== ''));
  if (after.length === 0) return true;
  const wide = after.filter((row) => lastFilled(row) + 1 >= need).length;
  return wide >= after.length * 0.6;
}

/**
 * What the bytes are:
 *   xlsx, docx        a zip that holds a workbook or a Word document
 *   table-text        text whose lines are rows of a table (comma, semicolon or tab separated)
 *   prose-text        any other text: a procedure, pasted or saved as a text file
 *   draft-json        a draft saved from "Write the steps"
 *   guide-json        a finished guide.json
 *   office-protected  an Office file saved with a password (an old-style container holding "EncryptedPackage")
 *   old-office        a .doc or .xls
 *   pdf, other, empty
 */
export function sniffFile(bytes: Uint8Array): FileKind {
  if (bytes.length === 0) return 'empty';
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46])) return 'pdf'; // %PDF
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]) || startsWith(bytes, [0x50, 0x4b, 0x05, 0x06])) {
    if (holds(bytes, 'word/document.xml')) return 'docx';
    if (holds(bytes, 'xl/workbook.xml') || holds(bytes, 'xl/workbook.bin')) return 'xlsx';
    return 'other';
  }
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return holds(bytes, 'EncryptedPackage', true) ? 'office-protected' : 'old-office';

  const { text, encoding } = decodeText(bytes);
  // Bytes that are not text: control characters that no text file holds, and places that are no letters at all.
  // (A short text file with a few damaged places is still text: up to four such places are let through whatever its
  // length, so that it is read, shown with its damage, and the author is asked to look. One damaged letter shows as
  // two or three signs in a row: that is one place.)
  let control = 0;
  let damaged = 0;
  let places = 0;
  const sample = text.slice(0, 4000);
  for (let i = 0; i < sample.length; i += 1) {
    const code = sample.charCodeAt(i);
    if (code < 9 || (code > 13 && code < 32)) control += 1;
    else if (code === 0xfffd) {
      damaged += 1;
      if (sample.charCodeAt(i - 1) !== 0xfffd) places += 1;
    }
  }
  const odd = control + damaged;
  if (control > sample.length * 0.02 || (odd > sample.length * 0.02 && places > 4) || (encoding === 'windows-1252' && odd > 0)) return 'other';
  const trimmed = text.trim();
  if (trimmed === '') return 'empty';

  if (trimmed.startsWith('{')) {
    try {
      const value = JSON.parse(trimmed) as Record<string, unknown>;
      if (value.kind === 'assembly-guide-draft' || 'draftV' in value) return 'draft-json';
      if ('v' in value && 'steps' in value && 'bindings' in value) return 'guide-json';
      return 'other';
    } catch {
      // Not JSON after all: text that happens to start with a brace.
    }
  }
  return isTableText(text) ? 'table-text' : 'prose-text';
}
