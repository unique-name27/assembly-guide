/**
 * The one way in: bytes of a file (or of pasted text) to an Intake.
 *
 * It looks at what the bytes are, never at the file's name, and then runs the right chain:
 *
 *   a workbook           grids, the heading row, the columns, then readStepSheet or readBom
 *   text that is a table the same, through this project's own CSV reader
 *   a Word file          blocks, then readProcedure
 *   any other text       blocks, then readProcedure
 *
 * The two libraries (the spreadsheet reader and the Word reader) are passed in by the caller, so
 * that nothing here imports them and the page loads each only when it is needed. Nothing in this
 * folder makes a network request of any kind.
 */
import { textToBlocks, type Block } from './blocks';
import { readBom } from './bom';
import { csvToGrid, decodeText, sniffDelimiter } from './csv';
import { docxToBlocks, type MammothLike } from './docx';
import { colLetter, COLS_MARGIN, withHiddenShown, type Grid } from './grid';
import { findHeader, looksLike, mapColumns, verifyColumns, type ColumnMap } from './headers';
import { emptyIntake, type Intake, type IntakeNote } from './intake';
import { NOTE_WORDS } from './noteWords';
import { readProcedure, type ReadOptions } from './procedure';
import { isCutZip, sniffFile } from './sniff';
import { readStepSheet } from './stepSheet';
import { MOST_ROWS, READ_OPTIONS, workbookToGrids, type WorkbookLike } from './xlsxGrid';
import { zipIsWhole } from './zipCheck';

export type { ReadOptions, Vocabulary } from './procedure';

/** The one thing used of the spreadsheet library. */
export interface XlsxLike {
  read(data: Uint8Array, options: Record<string, unknown>): WorkbookLike;
}

/** The libraries, passed in. One that is missing gives READER_MISSING when a file needs it. */
export interface Readers {
  xlsx?: XlsxLike;
  mammoth?: MammothLike;
}

/** The most bytes of one file that are read: 10 MB. */
export const MOST_BYTES = 10 * 1024 * 1024;

export type ReadResult =
  | {
      state: 'read';
      intake: Intake;
      /** Spreadsheets: every sheet that is not hidden, for the "What we found" screen. Never stored. */
      grids?: Grid[];
      /** Spreadsheets: the columns as they were read. */
      map?: ColumnMap;
      /** Spreadsheets: notes for the screen only, which name columns that are not used (COLUMN_UNUSED). */
      screenNotes?: IntakeNote[];
    }
  | { state: 'refused'; note: IntakeNote };

const refused = (code: string, message: string): ReadResult => ({ state: 'refused', note: { code, level: 'stop', message } });

const megabytes = (bytes: number): string => `${Math.ceil(bytes / (1024 * 1024))} MB`;

/** What is said about how a text file was decoded: a guess is listed; damage is something the author must look at. */
function encodingNotes(encoding: string, damaged: number | undefined, unsure = false): IntakeNote[] {
  if (damaged !== undefined && damaged > 0) return [{ code: 'ENCODING_DAMAGED', level: 'check', message: NOTE_WORDS.encodingDamaged(damaged) }];
  if (unsure) return [{ code: 'ENCODING_UNSURE', level: 'check', message: NOTE_WORDS.encodingUnsure() }];
  return encoding === 'windows-1252' ? [{ code: 'ENCODING_GUESSED', level: 'info', message: NOTE_WORDS.encodingGuessed() }] : [];
}

/**
 * How many columns of a sheet carry headings: one more than the last filled cell of the row of
 * headings, whether this tool knows that heading or not (the author may still choose it on "What
 * we found"). Null when no row of headings is found. (The sheet is then read that far and a little
 * further, so that one stray cell far to the right does not widen every row.)
 *
 * The headings are followed to the right from the last one this tool knows, over gaps of up to
 * COLS_MARGIN empty columns. A cell that stands alone further out than that (a stray mark in column
 * XFD of the heading row) is not a heading of this table.
 */
export function headedWidth(top: Grid): number | null {
  const header = findHeader(top);
  if (!header) return null;
  let last = -1;
  const filled = new Set<number>();
  for (const input of ['steps', 'bom'] as const) {
    for (const column of mapColumns(top, header, input).columns) {
      filled.add(column.c);
      if (column.role !== null || column.was !== undefined) last = Math.max(last, column.c);
    }
  }
  if (last < 0) return null;
  for (const c of [...filled].sort((a, b) => a - b)) {
    if (c <= last) continue;
    if (c - last > COLS_MARGIN + 1) break;
    last = c;
  }
  return last + 1;
}

/** What is said when a table was cut because it is longer or wider than this tool reads. */
function cutNotes(grid: Grid, known: boolean): IntakeNote[] {
  const out: IntakeNote[] = [];
  const width = grid.cells.reduce((most, row) => Math.max(most, row.length), 0);
  if (grid.cut?.rows !== undefined) out.push({ code: 'SHEET_TOO_LONG', level: 'check', message: `${NOTE_WORDS.sheetTooLong(grid.sheet, grid.cut.rows, MOST_ROWS)} The rows after that were not read.` });
  // Past the last heading nothing is used, so nothing was lost: it is only said. With no headings to go by, the author must look.
  if (grid.cut?.cols !== undefined) out.push({ code: 'SHEET_TOO_WIDE', level: known ? 'info' : 'check', message: NOTE_WORDS.sheetTooWide(grid.sheet, colLetter(grid.cut.cols - 1), colLetter(Math.max(0, width - 1)), known, COLS_MARGIN) });
  return out;
}

/** Reads one sheet (a workbook's, or a text table) as a step spreadsheet or a parts list. */
export function readGrid(grids: Grid[], file: Intake['file'], options: ReadOptions = {}, early: IntakeNote[] = []): ReadResult {
  const named = (name: string) => grids.find((grid) => grid.sheet.toLowerCase() === name);
  const about = named('about') ?? named('guide');
  const headed = (grid: Grid) => grid !== about && findHeader(grid) !== null;
  const chosen = (options.sheet !== undefined ? grids.find((grid) => grid.sheet === options.sheet) : undefined) ?? grids.find(headed) ?? grids.find((grid) => grid !== about && grid.cells.length > 0) ?? grids[0];
  const input: Intake['input'] = options.input ?? options.map?.input ?? 'steps';
  if (!chosen || chosen.cells.length === 0) {
    const code = file.type === 'csv' ? 'FILE_EMPTY' : 'SHEET_EMPTY';
    return { state: 'read', intake: emptyIntake(input, file, [...early, { code, level: 'stop', message: NOTE_WORDS.sheetEmpty(chosen?.sheet ?? '') }]), grids };
  }
  const grid = options.includeHidden ? withHiddenShown(chosen) : chosen;

  let map = options.map;
  if (!map) {
    const header = findHeader(grid);
    if (!header) {
      return { state: 'read', intake: emptyIntake(input, { ...file, ...(grid.sheet === '' ? {} : { sheet: grid.sheet }) }, [...early, { code: 'HEADER_NOT_FOUND', level: 'stop', message: NOTE_WORDS.headerNotFound() }]), grids };
    }
    const asSteps = mapColumns(grid, header, 'steps');
    const kind = options.input ?? (looksLike(asSteps) === 'steps' ? 'steps' : 'bom');
    map = kind === 'steps' ? asSteps : mapColumns(grid, header, 'bom');
  }

  const checks = verifyColumns(grid, map);
  // (For the screen only: the notes that name a column that is not used by its heading, or quote a cell of it. Nothing of such a column is kept.)
  const forScreen = (note: IntakeNote): boolean => note.code === 'COLUMN_UNUSED' || note.code === 'COLUMN_LIKE_TORQUE_SHOWN';
  const screenNotes = checks.filter(forScreen);
  const forIntake = checks.filter((note) => !forScreen(note));
  if (forIntake.some((note) => note.level === 'stop')) {
    return { state: 'read', intake: emptyIntake(map.input, { ...file, ...(grid.sheet === '' ? {} : { sheet: grid.sheet }), headerRow: map.headerRow }, [...early, ...forIntake]), grids, map, screenNotes };
  }
  const intake = map.input === 'steps' ? readStepSheet(grid, map, file, about !== grid ? about : undefined) : readBom(grid, map, file);
  intake.notes.unshift(...early, ...forIntake);
  return { state: 'read', intake, grids, map, screenNotes };
}

/** Reads a document's blocks. A document with no steps that holds one table of parts or steps is read as that table. */
function readBlocks(blocks: Block[], file: Intake['file'], options: ReadOptions, early: IntakeNote[]): ReadResult {
  const intake = readProcedure(blocks, file, options);
  if (intake.steps.length === 0 && !options.everyParagraph) {
    const tables = blocks.filter((block): block is Extract<Block, { kind: 'table' }> => block.kind === 'table');
    const only = tables.length === 1 ? tables[0] : undefined;
    if (only && findHeader(only.grid)) {
      const asTable = readGrid([only.grid], file, options, early);
      if (asTable.state === 'read' && !asTable.intake.notes.some((note) => note.level === 'stop')) return asTable;
    }
  }
  intake.notes.unshift(...early);
  return { state: 'read', intake };
}

/**
 * Reads the author's file. `name` is only shown back to the author; it is never used to decide
 * what the file is and never written into a finished guide.
 *
 * 'refused': the file cannot be read at all (a PDF, too big, protected, damaged, empty, or its
 * reader did not load). The note says why in one sentence.
 * 'read': an Intake, perhaps with a `stop` note (no heading row found, no part column, no steps
 * found) that the author settles on the "What we found" screen.
 */
export async function readInstructions(bytes: Uint8Array, name: string, readers: Readers, options: ReadOptions = {}): Promise<ReadResult> {
  if (bytes.length > MOST_BYTES) return refused('FILE_TOO_BIG', `This file is ${megabytes(bytes.length)}. The most this tool reads is ${megabytes(MOST_BYTES)}.`);
  const kind = sniffFile(bytes);
  switch (kind) {
    case 'empty':
      return refused('FILE_EMPTY', 'This file is empty.');
    case 'pdf':
      return refused('FILE_KIND', 'This is a PDF. Copy the text out of it and paste it, or bring the Word file.');
    case 'old-office':
      return refused('FILE_KIND', 'This is an old Word or Excel file (.doc or .xls). Open it and save it as .docx or .xlsx, then bring that file.');
    case 'office-protected':
      return refused('FILE_PROTECTED', 'This file is protected with a password. Save a copy without one.');
    case 'draft-json':
      return refused('FILE_KIND', 'This is a draft saved from this page, not an instruction file. Open it with "Open a draft file" instead.');
    case 'guide-json':
      return refused('FILE_KIND', 'This is a finished guide, not an instruction file. Open it with "Open a draft file" to change it.');
    case 'other':
      if (isCutZip(bytes)) return refused('FILE_DAMAGED', 'This file could not be opened. It may be damaged or still open in another program.');
      return refused('FILE_KIND', 'This file is not a spreadsheet, a Word document or text. Bring an .xlsx, .csv or .docx file, or paste the text.');
    case 'xlsx': {
      if (!zipIsWhole(bytes)) return refused('FILE_DAMAGED', 'This file could not be opened. It may be damaged or still open in another program.');
      if (!readers.xlsx) return refused('READER_MISSING', 'The part of this page that reads Excel files did not load. Check the connection once, reload the page, and try again. Nothing was sent.');
      let book: WorkbookLike;
      try {
        book = readers.xlsx.read(bytes, { ...READ_OPTIONS });
      } catch {
        return refused('FILE_DAMAGED', 'This file could not be opened. It may be damaged or still open in another program.');
      }
      const { grids, hiddenSheets, tooWide } = workbookToGrids(book, headedWidth);
      if (grids.length === 0) return refused('FILE_EMPTY', 'Every sheet of this workbook is hidden or empty.');
      const early: IntakeNote[] = grids.flatMap((grid) => cutNotes(grid, tooWide.find((wide) => wide.sheet === grid.sheet)?.known ?? false));
      // A hidden sheet is not read, and not named: its name is not the author's to give away by accident.
      if (hiddenSheets.length > 0) early.push({ code: 'SHEET_HIDDEN', level: 'info', message: `${hiddenSheets.length === 1 ? '1 hidden sheet was' : `${hiddenSheets.length} hidden sheets were`} not read.` });
      return readGrid(grids, { name, type: 'xlsx' }, options, early);
    }
    case 'docx': {
      if (!zipIsWhole(bytes)) return refused('FILE_DAMAGED', 'This file could not be opened. It may be damaged or still open in another program.');
      if (!readers.mammoth) return refused('READER_MISSING', 'The part of this page that reads Word files did not load. Check the connection once, reload the page, and try again. Nothing was sent.');
      try {
        const { blocks, notes } = await docxToBlocks(bytes, readers.mammoth);
        return readBlocks(blocks, { name, type: 'docx' }, options, notes);
      } catch {
        return refused('FILE_DAMAGED', 'This file could not be opened. It may be damaged or still open in another program.');
      }
    }
    case 'table-text': {
      const { text, encoding, damaged, unsure } = decodeText(bytes);
      const early = encodingNotes(encoding, damaged, unsure);
      const grid = csvToGrid(text, sniffDelimiter(text));
      early.push(...cutNotes(grid, false));
      return readGrid([grid], { name, type: 'csv', encoding }, options, early);
    }
    case 'prose-text': {
      const { text, encoding, damaged, unsure } = decodeText(bytes);
      const early = encodingNotes(encoding, damaged, unsure);
      return readBlocks(textToBlocks(text), { name, type: 'text', encoding }, options, early);
    }
  }
}

/** Pasted text, read the same way as a text file. */
export function readPastedText(text: string, readers: Readers = {}, options: ReadOptions = {}): Promise<ReadResult> {
  return readInstructions(new TextEncoder().encode(text), 'Pasted text', readers, options);
}
