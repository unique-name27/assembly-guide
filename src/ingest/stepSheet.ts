/**
 * Reads a step spreadsheet: one row per part used, rows that follow each other with the same or
 * an empty Step cell are one step, and the file's order is the order.
 *
 * Nothing is repaired. A cell that cannot be read exactly becomes a note with a code, a plain
 * sentence and its place. Only the columns that have a role are looked at: nothing of any other
 * column reaches the Intake, not even its heading.
 */
import { wordTable } from './table';
import type { Callout, Direction, Torque } from '../schema/guide';
import { columnDef, type Role } from './columns';
import { cellAt, colLetter, isBlankRow, mergeWidth, rowNumber, widthOf, type Grid } from './grid';
import type { ColumnMap, MappedColumn } from './headers';
import { OTHER_LABEL, type Intake, type IntakeLine, type IntakeNote, type IntakeStep, type Said, type Where } from './intake';
import { FITTED_WORDS, PACK_WORDS, SKIP_ROW_WORDS } from './lexicon';
import { NOTE_WORDS, qtyRefused, torqueRefused } from './noteWords';
import { calloutAt, foldTorqueUnit, parseQty, parseSide, parseTorqueCell, parseYes, splitList, torquesAgree } from './values';

/** What a reader of one sheet works with. Shared with the parts-list reader. */
export interface SheetRead {
  grid: Grid;
  map: ColumnMap;
  /** The name used in keys: the sheet's, or "csv". */
  keyName: string;
  notes: IntakeNote[];
  /** The used column of a role (the first, when a role may have several). */
  col(role: Role): MappedColumn | undefined;
  cols(role: Role): MappedColumn[];
  /** The text of a role's cell in row `r` ('' when the sheet has no such column). */
  text(role: Role, r: number): string;
}

export function sheetRead(grid: Grid, map: ColumnMap): SheetRead {
  const used = map.columns.filter((column) => column.role !== null && !grid.hiddenCols.includes(column.c));
  const cols = (role: Role) => used.filter((column) => column.role === role);
  const col = (role: Role) => cols(role)[0];
  return {
    grid,
    map,
    keyName: grid.sheet === '' ? 'csv' : grid.sheet,
    notes: [],
    col,
    cols,
    text: (role, r) => {
      const column = col(role);
      return column ? cellAt(grid, r, column.c).text : '';
    },
  };
}

/** 'sheet "Steps", row 9', or 'row 9' for a file with no sheets. */
export function placeOf(grid: Grid, r: number): string {
  const row = rowNumber(grid, r);
  return grid.sheet === '' ? `row ${row}` : `sheet "${grid.sheet}", row ${row}`;
}

/** Where a whole row stands: its used cells, joined by " | ". */
export function whereRow(read: SheetRead, r: number): Where {
  const cells = read.map.columns
    .filter((column) => column.role !== null && !read.grid.hiddenCols.includes(column.c))
    .map((column) => cellAt(read.grid, r, column.c).text)
    .filter((text) => text !== '');
  return { place: placeOf(read.grid, r), ...(read.grid.sheet === '' ? {} : { sheet: read.grid.sheet }), row: rowNumber(read.grid, r), text: cells.join(' | ') };
}

/** Where one cell stands. */
export function whereCell(read: SheetRead, r: number, c: number): Where {
  return { place: placeOf(read.grid, r), ...(read.grid.sheet === '' ? {} : { sheet: read.grid.sheet }), row: rowNumber(read.grid, r), col: colLetter(c), text: cellAt(read.grid, r, c).text };
}

/** A fact from the cell of a role in row `r`; undefined when the cell is empty or the sheet has no such column. */
export function saidCell(read: SheetRead, role: Role, r: number, rule = `cell.${role}`): Said<string> | undefined {
  const column = read.col(role);
  if (!column) return undefined;
  const text = cellAt(read.grid, r, column.c).text;
  return text === '' ? undefined : { value: text, at: whereCell(read, r, column.c), rule };
}

const squeeze = (text: string) => text.replace(/\s+/g, ' ').trim();
const same = (a: string, b: string) => squeeze(a).toLowerCase() === squeeze(b).toLowerCase();

/** A token that has the shape of a part number: a digit, six characters or more, groups joined by dashes. */
const PN_SHAPED = /(?<![\p{L}\p{N}-])(?=[A-Z0-9-]*\d)[A-Z0-9]+(?:-[A-Z0-9]+)+(?![\p{L}\p{N}-])/giu;

/** True when a Part number or Part name cell names several parts. Such a cell is said, never split. */
export function namesSeveralParts(pn: string, name: string): boolean {
  const numbers = (text: string) => (text.match(PN_SHAPED) ?? []).filter((token) => token.length >= 6).length;
  if (numbers(pn) >= 2 || numbers(name) >= 2) return true;
  if (/[;\n]|,\s|\s\/\s|\s&\s|\sand\s/i.test(pn) && squeeze(pn).split(/[;\n,/&]|\sand\s/i).filter((part) => part.trim() !== '').length >= 2) return true;
  return (name.match(/\(\s*\d+\s*\)/g) ?? []).length >= 2;
}

/** A row that starts with "Total", "Prepared by", "Page": why it is skipped, or null. */
export function skipReason(firstText: string): string | null {
  const work = firstText.toLowerCase().replace(/[:.]+$/, '').trim();
  for (const [word, why] of Object.entries(SKIP_ROW_WORDS)) if (work === word || work.startsWith(`${word} `) || work.startsWith(`${word}:`)) return why;
  return null;
}

/**
 * The cells every part row has, in a step spreadsheet and in a parts list alike: number, name,
 * CAD name, quantity, where found, arrives fitted, not in the 3D model. Refusals become notes.
 */
export function readPartCells(read: SheetRead, r: number, line: IntakeLine, qtyRole: 'qty' | 'qtyTotal' = 'qty'): void {
  const { grid, notes } = read;
  const row = rowNumber(grid, r);
  const pnText = read.text('pn', r);
  const nameText = read.text('name', r);

  if (namesSeveralParts(pnText, nameText)) {
    notes.push({ code: 'CELL_MANY_PARTS', level: 'check', message: NOTE_WORDS.manyParts(row), at: line.at, line: line.key });
  } else {
    const pn = saidCell(read, 'pn', r);
    if (pn) {
      line.pn = pn;
      const cell = cellAt(grid, r, read.col('pn')?.c ?? -1);
      if (cell.type === 'number') notes.push({ code: 'PN_WAS_NUMBER', level: 'check', message: NOTE_WORDS.pnWasNumber(), at: pn.at, line: line.key });
      if (/^\d(?:[.,]\d+)?E\+?\d+$/i.test(cell.text)) notes.push({ code: 'PN_SHORTENED', level: 'check', message: NOTE_WORDS.pnShortened(cell.text), at: pn.at, line: line.key });
    }
    const name = saidCell(read, 'name', r);
    if (name) line.name = name;
  }
  const cadName = saidCell(read, 'cadName', r);
  if (cadName) line.cadName = cadName;
  const found = saidCell(read, 'found', r);
  if (found) line.found = found;

  const qtyColumn = read.col(qtyRole) ?? read.col('qty');
  const qtyText = qtyColumn ? cellAt(grid, r, qtyColumn.c).text : '';
  if (qtyColumn && qtyText !== '' && cellAt(grid, r, qtyColumn.c).type !== 'date' && cellAt(grid, r, qtyColumn.c).type !== 'error') {
    const at = whereCell(read, r, qtyColumn.c);
    const got = parseQty(qtyText);
    if (got.ok) {
      line.qty = { value: got.value.n, at: { ...at, from: got.from, to: got.to }, rule: got.rule };
      if (got.value.unit) line.unit = { value: got.value.unit, at, rule: got.rule };
    } else {
      notes.push({ code: got.code, level: 'check', message: qtyRefused(got.code, got.seen), at, line: line.key });
    }
  }

  const fittedColumn = read.col('fitted');
  if (fittedColumn && parseYes(cellAt(grid, r, fittedColumn.c).text) === true) line.fitted = { value: true, at: whereCell(read, r, fittedColumn.c), rule: 'cell.fitted' };

  const shapeColumn = read.col('noShape');
  if (shapeColumn) {
    const text = cellAt(grid, r, shapeColumn.c).text;
    const at = whereCell(read, r, shapeColumn.c);
    if (parseYes(text) === true) line.noShape = { value: true, at, rule: 'cell.noShape' };
    else if (text !== '' && parseYes(text) === null) {
      // A word for what one of them comes in ("syringe", "bags") also says yes. Anything else is
      // neither yes nor no: the row is left as it is and the author is asked, never guessed.
      const unit = text.normalize('NFKC').trim().toLowerCase().replace(/\.+$/, '');
      const pack = PACK_WORDS.find((word) => unit === word || unit === `${word}s`);
      if (pack) {
        line.noShape = { value: true, at, rule: 'cell.noShape-unit' };
        line.unit = { value: pack, at, rule: 'cell.noShape-unit' };
      } else {
        read.notes.push({ code: 'NOSHAPE_UNCLEAR', level: 'check', message: NOTE_WORDS.noShapeUnclear(rowNumber(grid, r), text), at, line: line.key });
      }
    }
  }
}

/** Notes for cells that Excel changed or could not work out, in the columns where that matters. */
export function noteOddCells(read: SheetRead, r: number, line: string | undefined): void {
  const { grid, notes } = read;
  const row = rowNumber(grid, r);
  for (const column of read.map.columns) {
    if (!column.role || grid.hiddenCols.includes(column.c)) continue;
    const cell = cellAt(grid, r, column.c);
    const heading = columnDef(column.role).heading;
    if (cell.type === 'error') notes.push({ code: 'CELL_ERROR', level: 'check', message: NOTE_WORDS.cellError(row, heading, cell.text), at: whereCell(read, r, column.c), ...(line ? { line } : {}) });
    if (cell.type === 'date' && ['step', 'pn', 'qty', 'qtyTotal', 'torque'].includes(column.role)) {
      notes.push({ code: 'CELL_IS_DATE', level: 'check', message: NOTE_WORDS.cellIsDate(row, heading, cell.text), at: whereCell(read, r, column.c), ...(line ? { line } : {}) });
    }
  }
}

/** The notes every sheet reader ends with: hidden rows and columns, and how many columns are not used. */
export function closingNotes(read: SheetRead, hiddenRows: readonly number[]): void {
  const { grid, map, notes } = read;
  if (hiddenRows.length > 0) notes.push({ code: 'ROW_HIDDEN', level: 'check', message: NOTE_WORDS.hiddenRows(hiddenRows) });
  const hiddenCols = map.columns.filter((column) => grid.hiddenCols.includes(column.c));
  if (hiddenCols.length > 0) notes.push({ code: 'COLUMN_HIDDEN', level: 'check', message: NOTE_WORDS.hiddenCols(hiddenCols.map((column) => colLetter(column.c))) });
  const unused = map.columns.filter((column) => column.role === null && !grid.hiddenCols.includes(column.c));
  if (unused.length > 0) notes.push({ code: 'COLUMN_UNUSED', level: 'info', message: NOTE_WORDS.unusedCols(unused.length) });
}

/** Which column was read as what, for the Intake. */
export function columnsOf(read: SheetRead): NonNullable<Intake['columns']> {
  return read.map.columns
    .filter((column) => column.role !== null && !read.grid.hiddenCols.includes(column.c))
    .map((column) => ({ col: colLetter(column.c), heading: column.heading, role: column.role as Role, by: column.by, ...(column.unitHint ? { unitHint: column.unitHint } : {}) }));
}

// ---- "About this guide" ----

const ABOUT_FIELDS: Readonly<Record<string, 'title' | 'minutes' | 'people' | 'intro'>> = wordTable({
  title: 'title',
  name: 'title',
  product: 'title',
  minutes: 'minutes',
  time: 'minutes',
  'estimated time': 'minutes',
  'time needed': 'minutes',
  people: 'people',
  persons: 'people',
  'people needed': 'people',
  intro: 'intro',
  introduction: 'intro',
  'before you start': 'intro',
});

/**
 * Puts one "field: value" pair into About this guide. A value that is not a number where one is needed is left out.
 * The guide's name comes from a "Title" line. With none, a "Name" or "Product" line is used and marked
 * (its rule ends in OTHER_LABEL), so that the author is told where the name came from; a "Title" line wins over it wherever it stands.
 */
export function takeAbout(about: Intake['about'], field: string, value: string, at: Where, rule: string): boolean {
  const label = field.toLowerCase().replace(/[:\s]+$/, '').trim();
  const key = ABOUT_FIELDS[label];
  if (!key || value === '') return false;
  if (key === 'title') {
    const isTitle = label === 'title';
    if (!about.title || (isTitle && about.title.rule.endsWith(OTHER_LABEL))) about.title = { value, at, rule: isTitle ? rule : `${rule}${OTHER_LABEL}` };
    return true;
  }
  if (key === 'intro') {
    if (!about[key]) about[key] = { value, at, rule };
    return true;
  }
  const number = /^(\d+)(?:\s*(?:min|mins|minutes|people|persons|person))?\.?$/i.exec(value.trim());
  if (!number) return false;
  if (!about[key]) about[key] = { value: Number(number[1]), at, rule };
  return true;
}

/** Lines above the headings of the form "Title: ...", "Minutes: 50" (in one cell, or as a field cell and a value cell). */
function readPreamble(read: SheetRead, headerIndex: number, about: Intake['about']): void {
  for (let r = 0; r < headerIndex; r += 1) {
    const filled = (read.grid.cells[r] ?? []).map((cell, c) => ({ cell, c })).filter(({ cell }) => cell.text !== '');
    const first = filled[0];
    if (!first) continue;
    const inOne = /^([A-Za-z ]+?)\s*:\s*(.+)$/s.exec(first.cell.text);
    if (inOne && filled.length === 1) takeAbout(about, inOne[1] ?? '', (inOne[2] ?? '').trim(), whereCell(read, r, first.c), 'meta.preamble');
    else if (filled.length === 2 && filled[1]) takeAbout(about, first.cell.text, filled[1].cell.text, whereCell(read, r, filled[1].c), 'meta.preamble');
  }
}

/** A sheet named About or Guide with two columns, Field and Value. */
function readAboutSheet(grid: Grid, about: Intake['about']): void {
  const read = sheetRead(grid, { input: 'steps', headerRow: grid.firstRow, rows: 1, columns: [] });
  for (let r = 0; r < grid.cells.length; r += 1) {
    const field = cellAt(grid, r, 0).text;
    const value = cellAt(grid, r, 1).text;
    if (field !== '' && value !== '') takeAbout(about, field, value, whereCell(read, r, 1), 'meta.about-sheet');
  }
}

// ---- the Step cell ----

/** A Step cell: "3", "03", "Step 3", "S3", "3a", "3.1" give the label as written; "fitted", "pre-fitted", "already fitted" and "0" mean the row arrives fitted. */
export function readStepCell(text: string): { kind: 'fitted' } | { kind: 'step'; label: string; number: number | null } | null {
  const work = squeeze(text);
  if (work === '') return null;
  if (FITTED_WORDS.includes(work.toLowerCase())) return { kind: 'fitted' };
  const match = /^(?:step|s|op|operation)?\s*\.?\s*#?\s*(\d+)((?:\.\d+)*[a-z]?)$/i.exec(work);
  if (match) return { kind: 'step', label: `${Number(match[1])}${match[2] ?? ''}`, number: Number(match[1]) + (/^\.\d+$/.test(match[2] ?? '') ? Number(match[2]) : 0) };
  return { kind: 'step', label: work, number: null };
}

// ---- the reader ----

interface StepBuild {
  step: IntakeStep;
  firstRow: number;
  rows: number[];
  values: Partial<Record<'section' | 'title' | 'text' | 'way' | 'goesOn', { text: string; row: number }>>;
}

const CALLOUT_ROLES: readonly ('warning' | 'caution' | 'note')[] = ['warning', 'caution', 'note'];

/**
 * Reads the rows under the headings of a step spreadsheet.
 *
 * `map` says which column is what (from mapColumns, or the author's own choices). `about` is the
 * workbook's "About" sheet, when it has one.
 */
export function readStepSheet(grid: Grid, map: ColumnMap, file: Intake['file'], about?: Grid): Intake {
  const read = sheetRead(grid, map);
  const { notes } = read;
  const intake: Intake = {
    v: 1,
    input: 'steps',
    file: { ...file, ...(grid.sheet === '' ? {} : { sheet: grid.sheet }), headerRow: map.headerRow },
    columns: columnsOf(read),
    about: { tools: [] },
    steps: [],
    lines: [],
    notes,
  };
  const headerIndex = map.headerRow - grid.firstRow;
  readPreamble(read, headerIndex, intake.about);
  if (about) readAboutSheet(about, intake.about);

  const stepColumn = read.col('step');
  const titleColumn = read.col('title');
  const width = widthOf(grid);
  const builds: StepBuild[] = [];
  const hidden: number[] = [];
  let current: StepBuild | 'fitted' | null = null;
  let banner: Said<string> | null = null;
  let restartRow: number | null = null;
  const labelRows = new Map<string, number>();
  let firstNumber: number | null = null;
  let lastNumber: number | null = null;

  const open = (r: number, label: string): StepBuild => {
    const at = whereRow(read, r);
    const build: StepBuild = {
      step: { key: `s:${read.keyName}!${rowNumber(grid, r)}`, at, label, by: 'file', details: [], tools: [], torque: [], callouts: [], checks: [], flags: [] },
      firstRow: rowNumber(grid, r),
      rows: [],
      values: {},
    };
    if (banner) {
      build.step.section = banner;
      banner = null;
    }
    builds.push(build);
    intake.steps.push(build.step);
    return build;
  };

  /** One value per step: the first row that has one wins; a different one later is said. */
  const single = (build: StepBuild, field: 'section' | 'title' | 'text' | 'way' | 'goesOn', r: number): void => {
    const fact = saidCell(read, field, r);
    if (!fact) return;
    const had = build.values[field];
    const row = rowNumber(grid, r);
    if (!had) {
      build.values[field] = { text: fact.value, row };
      if (field === 'text') build.step.details.push(fact);
      else build.step[field] = fact;
      return;
    }
    if (same(had.text, fact.value)) return;
    const appended = field === 'title';
    if (appended) build.step.details.push({ ...fact, rule: 'step.second-instruction' });
    const what = { section: 'sections', title: 'instructions', text: 'details', way: '"which way round" sentences', goesOn: '"goes on" parts' }[field];
    notes.push({
      code: 'STEP_VALUE_DIFFERS',
      level: 'check',
      message: NOTE_WORDS.valueDiffers(build.step.label === '' ? String(builds.indexOf(build) + 1) : build.step.label, what, [had.row, row], appended),
      at: fact.at,
      step: build.step.key,
    });
  };

  for (let r = headerIndex + map.rows; r < grid.cells.length; r += 1) {
    const row = rowNumber(grid, r);
    if (grid.hiddenRows.includes(row)) {
      if (!isBlankRow(grid, r)) hidden.push(row);
      continue;
    }
    if (isBlankRow(grid, r)) continue;

    // What the row shows, in every column (to tell a heading line or a total from a part row).
    // The text of a column with no role is looked at here and nowhere kept.
    const shown = (grid.cells[r] ?? []).map((cell, c) => ({ cell, c })).filter(({ cell, c }) => cell.text !== '' && !grid.hiddenCols.includes(c));
    const first = shown[0];
    if (!first) continue;
    const why = skipReason(first.cell.text);
    if (why) {
      notes.push({ code: 'ROW_SKIPPED', level: 'info', message: NOTE_WORDS.skipped(row, why), at: { place: placeOf(grid, r), ...(grid.sheet === '' ? {} : { sheet: grid.sheet }), row, text: '' } });
      continue;
    }

    const roleAt = (c: number) => map.columns.find((column) => column.c === c)?.role ?? null;
    const stepCell = stepColumn ? cellAt(grid, r, stepColumn.c) : null;
    const stepRead = stepCell && stepCell.type !== 'date' && stepCell.type !== 'error' ? readStepCell(stepCell.text) : null;

    // A section heading: one filled cell that is not a part, an instruction or a step number, or a cell merged across the sheet.
    if (shown.length === 1) {
      const role = roleAt(first.c);
      const partRoles: (Role | null)[] = ['pn', 'name', 'qty', 'cadName', 'title', 'text', 'tool', 'warning', 'caution', 'note', 'check', 'torque'];
      const isNumber = role === 'step' && stepRead !== null && (stepRead.kind === 'fitted' || stepRead.number !== null);
      const acrossSheet = mergeWidth(grid, r, first.c) >= Math.max(2, Math.ceil(width / 2));
      // A lone cell is kept only when it stands in a column that is used. Under a heading that is not used,
      // or in a column that has no heading at all, it is not kept, whatever it says: its text goes nowhere.
      const usedColumn = map.columns.some((column) => column.c === first.c && column.role !== null);
      if (!usedColumn) {
        notes.push({ code: 'ROW_SKIPPED', level: 'info', message: NOTE_WORDS.skipped(row, 'nothing in it is in a column that is used'), at: whereRow(read, r) });
        continue;
      }
      if (acrossSheet || (!partRoles.includes(role) && !isNumber)) {
        banner = { value: first.cell.text, at: { ...whereRow(read, r), text: first.cell.text }, rule: 'section.banner' };
        continue;
      }
    }

    // Which step the row belongs to.
    const titleText = titleColumn ? cellAt(grid, r, titleColumn.c).text : '';
    const sectionText = read.text('section', r);
    if (stepColumn) {
      if (stepRead?.kind === 'fitted') current = 'fitted';
      else if (stepRead) {
        const own = !stepCell?.from;
        const sameLabel = current !== null && current !== 'fitted' && current.step.label === stepRead.label;
        const mergedAbove = sameLabel && current !== null && current !== 'fitted' && current.rows.some((rowAbove) => cellAt(grid, rowAbove - grid.firstRow, stepColumn.c).from !== undefined);
        const newSection = sameLabel && current !== null && current !== 'fitted' && sectionText !== '' && current.values.section !== undefined && !same(current.values.section.text, sectionText);
        if (!sameLabel || (own && mergedAbove) || newSection) {
          // Numbering that starts again, and a number used twice.
          if (stepRead.number !== null) {
            const before = labelRows.get(stepRead.label);
            if (lastNumber !== null && stepRead.number <= lastNumber) {
              if (before !== undefined && stepRead.number !== firstNumber && restartRow === null) {
                notes.push({ code: 'STEP_NUMBER_REPEATS', level: 'check', message: NOTE_WORDS.numberRepeats(stepRead.label, before, row), at: whereRow(read, r) });
              } else if (restartRow === null) restartRow = row;
            }
            if (before === undefined) labelRows.set(stepRead.label, row);
            if (firstNumber === null) firstNumber = stepRead.number;
            lastNumber = stepRead.number;
          }
          current = open(r, stepRead.label);
        }
      } else if (current === null && (titleText !== '' || read.text('pn', r) !== '' || read.text('name', r) !== '')) {
        // Rows before any Step cell: a step with no number.
        current = open(r, '');
      }
    } else if (titleText !== '' && !(current !== null && current !== 'fitted' && current.values.title !== undefined && same(current.values.title.text, titleText))) {
      // With no Step column, a row whose Instruction is not empty (and not the one above again) starts a step.
      current = open(r, '');
    } else if (current === null && (read.text('pn', r) !== '' || read.text('name', r) !== '')) {
      current = open(r, '');
    }

    const build: StepBuild | null = current === 'fitted' ? null : current;
    const hasPart = read.text('pn', r) !== '' || read.text('name', r) !== '' || read.text('cadName', r) !== '';
    const stepLevel: Role[] = ['title', 'text', 'way', 'section', 'goesOn', 'tool', 'warning', 'caution', 'note', 'check', 'torque'];
    const hasStepValue = stepLevel.some((role) => read.cols(role).some((column) => cellAt(grid, r, column.c).text !== ''));
    if (!hasPart && !(build && hasStepValue)) {
      notes.push({ code: 'ROW_SKIPPED', level: 'info', message: NOTE_WORDS.skipped(row, 'it names no part and gives no instruction'), at: whereRow(read, r) });
      continue;
    }

    // The part of the row.
    let line: IntakeLine | null = null;
    if (hasPart) {
      line = { key: `r:${read.keyName}!${row}`, step: build ? build.step.key : null, at: whereRow(read, r) };
      readPartCells(read, r, line);
      if (current === 'fitted' && stepColumn && !line.fitted) line.fitted = { value: true, at: whereCell(read, r, stepColumn.c), rule: 'step.fitted' };
      // A part that arrives fitted is used by no step, wherever its row stands.
      if (line.fitted) line.step = null;
      const order = saidCell(read, 'order', r);
      if (order) line.order = order;
      const fromColumn = read.col('from');
      const fromText = fromColumn ? cellAt(grid, r, fromColumn.c).text : '';
      if (fromColumn && fromText !== '') {
        const side: Direction | null = parseSide(fromText);
        if (side) line.from = { value: side, at: whereCell(read, r, fromColumn.c), rule: 'cell.from' };
        else notes.push({ code: 'SIDE_UNREADABLE', level: 'check', message: NOTE_WORDS.sideUnreadable(fromText), at: whereCell(read, r, fromColumn.c), line: line.key });
      }
      readCable(read, r, line);
      intake.lines.push(line);
    }
    noteOddCells(read, r, line?.key);
    if (!build) continue;
    build.rows.push(row);

    // What the row says about its step.
    for (const field of ['section', 'title', 'text', 'way', 'goesOn'] as const) single(build, field, r);

    for (const column of read.cols('tool')) {
      const at = whereCell(read, r, column.c);
      for (const tool of splitList(at.text, 'lines-and-semicolons')) {
        if (!build.step.tools.some((had) => same(had.value, tool))) build.step.tools.push({ value: tool, at, rule: 'cell.tool' });
      }
    }
    for (const role of CALLOUT_ROLES) {
      for (const column of read.cols(role)) {
        const at = whereCell(read, r, column.c);
        for (const part of splitList(at.text, 'lines')) {
          // "CAUTION: ..." in the Warning column says what it is itself.
          const prefixed = calloutAt(part, []);
          const marked = prefixed && /^\s*[A-Za-z]+\s*(?:[:!]|\s[-–—]\s)/.test(part) ? prefixed : null;
          const level: Callout['level'] = marked ? marked.level : role;
          const text = marked ? marked.text : part;
          if (!build.step.callouts.some((had) => had.value.level === level && same(had.value.text, text))) {
            build.step.callouts.push({ value: { level, text }, at, rule: marked ? 'callout.prefix' : `cell.${role}` });
          }
        }
      }
    }
    for (const column of read.cols('check')) {
      const at = whereCell(read, r, column.c);
      for (const check of splitList(at.text, 'lines')) {
        if (!build.step.checks.some((had) => same(had.value, check))) build.step.checks.push({ value: check, at, rule: 'cell.check' });
      }
    }
    readTorque(read, r, build.step, line);
  }

  if (restartRow !== null) notes.push({ code: 'NUMBERING_RESTARTS', level: 'info', message: NOTE_WORDS.numberingRestarts(restartRow, intake.steps.length) });
  closingNotes(read, hidden);
  return intake;
}

/** The Torque cell of a row: on the row's part when it has one, else for the whole step. */
function readTorque(read: SheetRead, r: number, step: IntakeStep, line: IntakeLine | null): void {
  const column = read.col('torque');
  if (!column) return;
  const cell = cellAt(read.grid, r, column.c);
  if (cell.text === '' || cell.type === 'date' || cell.type === 'error') return;
  const at = whereCell(read, r, column.c);
  const unitText = read.text('torqueUnit', r);
  const refs = { step: step.key, ...(line ? { line: line.key } : {}) };
  // A unit column that is filled with something this tool does not carry is never passed over for the heading's unit.
  if (unitText !== '' && foldTorqueUnit(unitText) === null) {
    read.notes.push({ code: 'TORQUE_UNIT_UNKNOWN', level: 'check', message: torqueRefused('TORQUE_UNIT_UNKNOWN', `${cell.text} ${unitText}`), at, ...refs });
    return;
  }
  const hint: Torque['unit'] | undefined = (unitText !== '' ? foldTorqueUnit(unitText) : null) ?? column.unitHint;
  const noteText = read.text('torqueNote', r);
  // The cell is read whole: every character of it must be accounted for, or nothing is written from it.
  const got = parseTorqueCell(cell.text, hint);
  if (got.length === 0) {
    read.notes.push({ code: 'TORQUE_UNREADABLE', level: 'check', message: torqueRefused('TORQUE_UNREADABLE', cell.text), at, ...refs });
    return;
  }
  // The cell gives its own unit and the unit column gives another: the two cells disagree, and neither is taken.
  const unitCell = unitText !== '' ? foldTorqueUnit(unitText) : null;
  if (unitCell !== null && got.some((one) => one.ok && one.rule === 'torque.value-unit' && one.value.unit !== unitCell)) {
    read.notes.push({ code: 'TORQUE_UNITS_DISAGREE', level: 'check', message: NOTE_WORDS.torqueUnitCell(cell.text, unitText), at, ...refs });
    return;
  }
  // One cell is one thing to understand. Two values in different units inside it are the same torque said twice, whatever
  // stands between them: one torque when they agree, a question when they do not.
  const understood = got.filter((one) => one.ok);
  const first = understood[0];
  let taken = got;
  if (first?.ok && understood.some((one) => one.ok && one.value.unit !== first.value.unit)) {
    if (!understood.every((one) => one.ok && torquesAgree(first.value, one.value))) {
      read.notes.push({ code: 'TORQUE_UNITS_DISAGREE', level: 'check', message: torqueRefused('TORQUE_UNITS_DISAGREE', cell.text), at, ...refs });
      return;
    }
    taken = got.filter((one) => !one.ok || one === first);
  }
  // And when any part of the cell was not understood, nothing is written from the rest of it: the author is asked about the cell.
  const refusedAny = taken.some((one) => !one.ok);
  for (const one of taken) {
    if (!one.ok) {
      read.notes.push({ code: one.code, level: 'check', message: torqueRefused(one.code, one.seen), at, ...refs });
      continue;
    }
    if (refusedAny) continue;
    const note = [one.value.note, noteText].filter((part) => part !== undefined && part !== '').join('. ');
    step.torque.push({
      value: { value: one.value.value, unit: one.value.unit, ...(note !== '' ? { note } : {}), line: line ? line.key : null },
      at: { ...at, from: one.from, to: one.to },
      rule: one.rule,
    });
    if (one.notes?.includes('DECIMAL_COMMA')) read.notes.push({ code: 'DECIMAL_COMMA', level: 'info', message: NOTE_WORDS.decimalComma(cell.text.slice(one.from, one.to).trim(), one.value.value), at, ...refs });
  }
}

/** The four cable cells. With only the part cells, "part: label" is split at the first colon. */
function readCable(read: SheetRead, r: number, line: IntakeLine): void {
  const cable: NonNullable<IntakeLine['cable']> = {};
  const sides = [
    ['cableFromPart', 'cableFromLabel', 'fromPart', 'fromLabel'],
    ['cableToPart', 'cableToLabel', 'toPart', 'toLabel'],
  ] as const;
  for (const [partRole, labelRole, partKey, labelKey] of sides) {
    const part = saidCell(read, partRole, r);
    const label = saidCell(read, labelRole, r);
    if (part && !label && !read.col(labelRole) && part.value.includes(':')) {
      const cut = part.value.indexOf(':');
      const before = part.value.slice(0, cut).trim();
      const after = part.value.slice(cut + 1).trim();
      if (before !== '') cable[partKey] = { value: before, at: { ...part.at, from: 0, to: cut }, rule: 'cable.colon' };
      if (after !== '') cable[labelKey] = { value: after, at: { ...part.at, from: cut + 1, to: part.value.length }, rule: 'cable.colon' };
      continue;
    }
    if (part) cable[partKey] = part;
    if (label) cable[labelKey] = label;
  }
  if (Object.keys(cable).length > 0) line.cable = cable;
}
