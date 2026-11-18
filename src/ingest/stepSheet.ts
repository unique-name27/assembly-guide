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
import { NO_TORQUE_CELL, torqueLikeColumns, type ColumnMap, type MappedColumn } from './headers';
import { OTHER_LABEL, type Intake, type IntakeLine, type IntakeNote, type IntakeStep, type Said, type Where } from './intake';
import { FITTED_WORDS, PACK_WORDS, SKIP_ROW_WORDS } from './lexicon';
import { NOTE_WORDS, qtyRefused, torqueCheck, torqueRefused, torqueUnitOf } from './noteWords';
import { calloutAt, foldTorqueUnit, limitOfNote, looksLikeTorqueUnit, namesTorqueUnit, parseQty, parseSide, parseTorqueCell, parseUnitCell, parseYes, shownOf, splitList, TORQUE_CHECK, torquesAgree, torqueValuesIn } from './values';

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
  let noTorque = 0;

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
    if (readTorque(read, r, build.step, line) === 'none') noTorque += 1;
  }

  // A column that is not used and whose cells all read as torques: said, by its letter only (nothing of such a column is kept).
  for (const column of torqueLikeColumns(grid, map)) notes.push({ code: 'COLUMN_LIKE_TORQUE', level: 'check', message: NOTE_WORDS.columnLikeTorque(colLetter(column.c)) });
  // Rows whose Torque cell is a dash or "n/a": they give no torque, and are counted once.
  if (noTorque > 0) notes.push({ code: 'NO_TORQUE_ROWS', level: 'info', message: NOTE_WORDS.noTorqueRows(noTorque) });
  if (restartRow !== null) notes.push({ code: 'NUMBERING_RESTARTS', level: 'info', message: NOTE_WORDS.numberingRestarts(restartRow, intake.steps.length) });
  closingNotes(read, hidden);
  return intake;
}

/** The note of a torque's own cell and the Torque note cell of its row, as one note: "max. Four nuts on each heatsink". (A note that ends in a stop, "max.", is not given a second one.) */
const joinNotes = (own: string | undefined, rowNote: string): string => {
  const parts = [own, rowNote].filter((part): part is string => part !== undefined && part !== '');
  return parts.reduce((joined, part) => (joined === '' ? part : `${joined}${/[.!?]$/.test(joined) ? ' ' : '. '}${part}`), '');
};

/** A torque a Torque cell gave, ready for the step. */
interface CellTorque {
  value: { value: number; unit: Torque['unit']; note?: string };
  from: number;
  to: number;
  rule: string;
  comma: boolean;
}

/**
 * One Torque cell of a row, read by itself: its torques, or the questions about it (never both).
 * `unitText` is the row's Torque unit cell. A limit word of the heading ("Torque max") goes into the note of each torque; a
 * heading that says something this tool does not understand ("Torque (old)") makes the cell a question, whatever is in it.
 */
function readTorqueCell(read: SheetRead, r: number, column: MappedColumn, unitText: string): { torques: CellTorque[]; asked: { code: string; message: string; unit: Torque['unit'] | null }[]; text: string; at: Where } {
  const cell = cellAt(read.grid, r, column.c);
  const at = whereCell(read, r, column.c);
  /** A question about the cell. `quoted` is the text its sentence shows: the unit it names, when it names one, goes with the question. */
  const ask = (code: string, message: string, quoted: string) => ({ torques: [], asked: [{ code, message, ...torqueUnitOf(quoted) }], text: cell.text, at });
  // Nothing is read in silence under a heading that was not understood: the heading and the cell are shown together.
  if (column.torqueAsk) return ask('TORQUE_UNREADABLE', torqueRefused('TORQUE_UNREADABLE', `${squeeze(column.heading)}: ${cell.text}`), `${column.heading}: ${cell.text}`);
  // A unit cell may hold a limit or note word beside its unit ("Nm max"): the word is the torque's note, as a limit word of the heading is.
  const unitRead = unitText !== '' ? parseUnitCell(unitText) : null;
  // A unit column that is filled with something this tool does not carry is never passed over for the heading's unit. A unit this
  // tool knows of and cannot show ("kNm") is said as that; anything else in the unit cell ("Nm TBC", "Nm?", "pcs", "-") is said as
  // what it is, a cell that holds no unit this tool knows, and no unit is chosen for the author from it.
  if (unitText !== '' && unitRead === null) {
    if (looksLikeTorqueUnit(unitText)) return ask('TORQUE_UNIT_UNKNOWN', torqueRefused('TORQUE_UNIT_UNKNOWN', `${cell.text} ${unitText}`), `${cell.text} ${unitText}`);
    return { torques: [], asked: [{ code: 'TORQUE_UNIT_UNKNOWN', message: NOTE_WORDS.torqueUnitCellNot(unitText), unit: null }], text: cell.text, at };
  }
  const unitCell = unitRead?.unit ?? null;
  const hint: Torque['unit'] | undefined = unitCell ?? column.unitHint;
  // The cell is read whole: every character of it must be accounted for, or nothing is written from it.
  const got = parseTorqueCell(cell.text, hint);
  if (got.length === 0) return ask('TORQUE_UNREADABLE', torqueRefused('TORQUE_UNREADABLE', cell.text), cell.text);
  // The cell gives its own unit and the unit column gives another: the two cells disagree, and neither is taken.
  if (unitCell !== null && got.some((one) => one.ok && one.rule === 'torque.value-unit' && one.value.unit !== unitCell)) return ask('TORQUE_UNITS_DISAGREE', NOTE_WORDS.torqueUnitCell(cell.text, unitText), `${cell.text} ${unitText}`);
  // One cell is one thing to understand. Two values in different units inside it are the same torque said twice, whatever
  // stands between them: one torque when they agree, a question when they do not.
  const understood = got.filter((one) => one.ok);
  const first = understood[0];
  let taken = got;
  if (first?.ok && understood.some((one) => one.ok && one.value.unit !== first.value.unit)) {
    if (!understood.every((one) => one.ok && torquesAgree(first.value, one.value))) return ask('TORQUE_UNITS_DISAGREE', torqueRefused('TORQUE_UNITS_DISAGREE', cell.text), cell.text);
    taken = got.filter((one) => !one.ok || one === first);
  }
  // And when any part of the cell was not understood, nothing is written from the rest of it: the author is asked about the cell.
  const refused = taken.flatMap((one) => (one.ok ? [] : [{ code: one.code, message: torqueRefused(one.code, one.seen), ...torqueUnitOf(one.seen) }]));
  if (refused.length > 0) return { torques: [], asked: refused, text: cell.text, at };
  const torques: CellTorque[] = [];
  for (const one of taken) {
    if (!one.ok) continue;
    // The heading's limit word and the cell's own: the least and the most on one value are a range.
    const headed = column.torqueNote;
    const own = one.value.note;
    if (headed !== undefined && limitOfNote(headed) !== null && limitOfNote(own) !== null && limitOfNote(headed) !== limitOfNote(own)) {
      return ask('TORQUE_RANGE', torqueRefused('TORQUE_RANGE', `${squeeze(column.heading)}: ${cell.text}`), `${column.heading}: ${cell.text}`);
    }
    // (And the word of the unit cell against the two: "0.6 min" beside "Nm max" is a range.)
    const united = unitRead?.note;
    const said = [headed, own].find((part) => limitOfNote(part) !== null);
    if (united !== undefined && limitOfNote(united) !== null && said !== undefined && limitOfNote(said) !== limitOfNote(united)) {
      return ask('TORQUE_RANGE', torqueRefused('TORQUE_RANGE', `${cell.text} ${unitText}`), `${cell.text} ${unitText}`);
    }
    const had = `${headed ?? ''}, ${own ?? ''}`.toLowerCase();
    const note = [headed !== undefined && !(own ?? '').toLowerCase().includes(headed) ? headed : undefined, own, united !== undefined && !had.includes(united.toLowerCase()) ? united : undefined].filter((part) => part !== undefined && part !== '').join(', ');
    torques.push({ value: { value: one.value.value, unit: one.value.unit, ...(note !== '' ? { note } : {}) }, from: one.from, to: one.to, rule: one.rule, comma: one.notes?.includes('DECIMAL_COMMA') === true });
  }
  return { torques, asked: [], text: cell.text, at };
}

/**
 * The Torque cells of a row: on the row's part when it has one, else for the whole step.
 *
 * A sheet may have two torque columns or more ("Torque min | Torque max", "Torque (Nm) | Torque (in-lb)"). Each filled cell
 * is read by itself, and the cells of one row are then held against each other as two values in one cell are: the least and
 * the most are one range question; the same torque in two units that agree is one torque (the first); two that are not the
 * same are one question. When any cell of the row was not understood, nothing is written from the others.
 */
function readTorque(read: SheetRead, r: number, step: IntakeStep, line: IntakeLine | null): 'none' | undefined {
  const filled = read.cols('torque').filter((column) => {
    const cell = cellAt(read.grid, r, column.c);
    return cell.text !== '' && cell.type !== 'date' && cell.type !== 'error';
  });
  // A cell that is only a dash, "n/a", "na", "none" or "no" says the row has no torque: no torque, and no question.
  const columns = filled.filter((column) => !NO_TORQUE_CELL.test(cellAt(read.grid, r, column.c).text.trim()));
  if (columns.length === 0) return filled.length > 0 ? 'none' : undefined;
  const unitText = read.text('torqueUnit', r);
  const refs = { step: step.key, ...(line ? { line: line.key } : {}) };
  const noteText = read.text('torqueNote', r);
  // The least and the most in two columns ("Torque min | Torque max"), also as bare numbers with no unit: one range question for
  // the row, or, when the two are the same, one torque.
  const pair = pairOf(read, r, columns, unitText);
  if (pair) {
    if (pair.ask) read.notes.push({ code: pair.ask.code, level: 'check', message: torqueRefused(pair.ask.code, pair.ask.seen), ...torqueUnitOf(pair.ask.seen), at: pair.at, ...refs });
    else if (pair.torque) step.torque.push({ value: { ...pair.torque, ...(noteText !== '' ? { note: noteText } : {}), line: line ? line.key : null }, at: pair.at, rule: pair.rule });
    return undefined;
  }
  const cells = columns.map((column) => ({ column, ...readTorqueCell(read, r, column, unitText) }));
  const firstCell = cells[0];
  if (!firstCell) return undefined;
  const asked = cells.flatMap((cell) => cell.asked.map((each) => ({ ...each, at: cell.at })));
  if (asked.length > 0) {
    // (The same thing said of two cells, as a unit column this tool does not know is, is said once.)
    asked.forEach((each, index) => {
      if (asked.findIndex((other) => other.code === each.code && other.message === each.message) === index) read.notes.push({ code: each.code, level: 'check', message: each.message, unit: each.unit, at: each.at, ...refs });
    });
    return;
  }
  let written = firstCell.torques;
  if (cells.length > 1) {
    /** A cell as it is shown in a question about two cells: with its heading's limit word and its unit. */
    const shown = (cell: (typeof cells)[number]): string => {
      const one = cell.torques[0];
      const bare = one !== undefined && one.rule === 'torque.heading-unit';
      return `${cell.column.torqueNote ? `${cell.column.torqueNote} ` : ''}${cell.text}${bare && one ? ` ${one.value.unit}` : ''}`;
    };
    const all = cells.map(shown).join(', ');
    // Each cell must be one torque: "M3: 0.6 Nm; M4: 1.2 Nm" beside another torque column is more than this reader holds together.
    if (cells.some((cell) => cell.torques.length !== 1)) {
      read.notes.push({ code: 'TORQUE_UNREADABLE', level: 'check', message: torqueRefused('TORQUE_UNREADABLE', all), ...torqueUnitOf(all), at: firstCell.at, ...refs });
      return;
    }
    const ones = cells.map((cell) => cell.torques[0] as CellTorque);
    const limits = new Set(ones.map((one) => limitOfNote(one.value.note)).filter((limit) => limit !== null));
    const first = ones[0] as CellTorque;
    if (limits.size > 1) {
      read.notes.push({ code: 'TORQUE_RANGE', level: 'check', message: torqueRefused('TORQUE_RANGE', all), ...torqueUnitOf(all), at: firstCell.at, ...refs });
      return;
    }
    if (!ones.every((one) => torquesAgree(first.value, one.value))) {
      const both = ones.map((one) => `${one.value.value} ${one.value.unit}`).join(', ');
      read.notes.push({ code: 'TORQUE_UNITS_DISAGREE', level: 'check', message: torqueRefused('TORQUE_UNITS_DISAGREE', both), ...torqueUnitOf(both), at: firstCell.at, ...refs });
      return;
    }
    // The same torque said in each column: written once, with every note that the first does not have.
    const notes = [...new Set(ones.flatMap((one) => (one.value.note ?? '').split(', ').filter((part) => part !== '')))];
    written = [{ ...first, value: { value: first.value.value, unit: first.value.unit, ...(notes.length > 0 ? { note: notes.join(', ') } : {}) } }];
  }
  // A column that goes with the torque (Angle, Turn, Then, Tolerance, Limit, Min/Max) with something in it on this row: the torque
  // is not written. It is asked about ("check this torque"), with that cell.
  const withCells = read.cols('torqueWith').flatMap((column) => {
    const text = cellAt(read.grid, r, column.c).text.trim();
    return text === '' ? [] : [`${squeeze(column.heading)}: ${text}`];
  });
  // And a Check, Note, Caution, Warning or Details cell of the row that names a torque other than the row's own (a value with a
  // torque unit that is not this torque, or a torque unit with no value): the torque is asked about with that cell, as a
  // sentence of a step that names another torque makes its torque a question. A cell that says the row's torque again does not.
  for (const role of ['check', 'note', 'caution', 'warning', 'text'] as const) {
    for (const column of read.cols(role)) {
      const text = squeeze(cellAt(read.grid, r, column.c).text);
      if (text === '' || !namesTorqueUnit(text)) continue;
      const values = torqueValuesIn(text);
      if (values.length > 0 && values.every((value) => value !== null && written.some((one) => torquesAgree(one.value, value)))) continue;
      // (Quoted as a sentence is: without the stop that closes it.)
      withCells.push(`${squeeze(column.heading)}: ${shownOf(text)}`);
    }
  }
  if (withCells.length > 0) {
    for (const one of written) {
      const note = joinNotes(one.value.note, noteText);
      const reading = { value: one.value.value, unit: one.value.unit, ...(note !== '' ? { note } : {}) };
      // (A cell that holds no unit of its own is quoted as written, with the heading of its column: the unit is that heading's, or
      // the one in the row's unit cell. "0.6 Nm" was quoted before, words the file does not hold.)
      const unitColumn = unitText !== '' ? read.cols('torqueUnit')[0] : undefined;
      const bare = one.rule === 'torque.heading-unit' ? { heading: squeeze(firstCell.column.heading), ...(unitColumn ? { unitHeading: squeeze(unitColumn.heading) } : {}) } : {};
      const check = { reading, sentence: firstCell.text.trim(), other: withCells.join(', '), ...bare };
      read.notes.push({ code: TORQUE_CHECK, level: 'check', message: torqueCheck(check), unit: one.value.unit, check: { ...check, rule: one.rule }, at: { ...firstCell.at, from: one.from, to: one.to }, ...refs });
    }
    return undefined;
  }
  for (const one of written) {
    const note = joinNotes(one.value.note, noteText);
    step.torque.push({
      value: { value: one.value.value, unit: one.value.unit, ...(note !== '' ? { note } : {}), line: line ? line.key : null },
      at: { ...firstCell.at, from: one.from, to: one.to },
      rule: one.rule,
    });
    if (one.comma) read.notes.push({ code: 'DECIMAL_COMMA', level: 'info', message: NOTE_WORDS.decimalComma(firstCell.text.slice(one.from, one.to).trim(), one.value.value), at: firstCell.at, ...refs });
  }
}

/**
 * The least and the most of a row in two columns or more ("Torque min | Torque max", with "Torque nom" between them or not).
 * null when the row is not that: its columns do not say the least and the most, or a cell is more than one plain value.
 * Else one question for the whole row (`ask`): a range, or a torque with no unit; or, when every cell says the same value, the
 * one torque (`torque`), with no limit word.
 */
function pairOf(read: SheetRead, r: number, columns: readonly MappedColumn[], unitText: string): { at: Where; rule: string; ask?: { code: string; seen: string }; torque?: { value: number; unit: Torque['unit'] } } | null {
  const limits = new Set(columns.map((column) => limitOfNote(column.torqueNote)).filter((limit) => limit !== null));
  if (columns.length < 2 || limits.size < 2 || columns.some((column) => column.torqueAsk)) return null;
  const unitRead = unitText !== '' ? parseUnitCell(unitText) : null;
  if (unitText !== '' && (unitRead === null || unitRead.note !== undefined)) return null;
  const values: { column: MappedColumn; text: string; value: number; unit: Torque['unit'] | null; own: boolean }[] = [];
  for (const column of columns) {
    const text = cellAt(read.grid, r, column.c).text.trim();
    const got = parseTorqueCell(text, unitRead?.unit ?? column.unitHint);
    const one = got.length === 1 ? got[0] : undefined;
    if (one?.ok && one.value.note === undefined) values.push({ column, text, value: one.value.value, unit: one.value.unit, own: one.rule === 'torque.value-unit' });
    // (A bare number with no unit anywhere: its value is known, its unit is not.)
    else if (one && !one.ok && one.code === 'TORQUE_NO_UNIT' && /^\d+(?:[.,]\d+)?$/.test(text)) values.push({ column, text, value: Number(text.replace(',', '.')), unit: null, own: false });
    else return null;
  }
  const first = values[0];
  if (!first) return null;
  const at = whereCell(read, r, first.column.c);
  const units = [...new Set(values.map((each) => each.unit).filter((unit) => unit !== null))];
  const shown = values.map((each) => `${each.column.torqueNote ? `${each.column.torqueNote} ` : ''}${each.text}${each.unit !== null && !each.own ? ` ${each.unit}` : ''}`).join(', ');
  const same = values.every((each) => each.value === first.value) && units.length <= 1;
  if (!same) return { at, rule: 'torque.value-unit', ask: { code: 'TORQUE_RANGE', seen: shown } };
  const unit = units[0];
  if (unit === undefined || unit === null) return { at, rule: 'torque.value-unit', ask: { code: 'TORQUE_NO_UNIT', seen: first.text } };
  return { at: { ...at, from: 0, to: first.text.length }, rule: first.own ? 'torque.value-unit' : 'torque.heading-unit', torque: { value: first.value, unit } };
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
