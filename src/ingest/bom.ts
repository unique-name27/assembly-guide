/**
 * Reads a parts list (BOM): one row is one line of the kit. It gives parts and quantities and
 * nothing else: no step, no instruction, no order.
 *
 * What the model treats as ready built is not known here. An indented list keeps each row's level
 * and the row it stands under, and the matcher decides what that means.
 */
import { cellAt, isBlankRow, rowNumber, type Grid } from './grid';
import type { ColumnMap } from './headers';
import type { Intake, IntakeLine } from './intake';
import { MEASURE_UNITS, PACK_WORDS } from './lexicon';
import { NOTE_WORDS, qtyRefused } from './noteWords';
import { closingNotes, columnsOf, noteOddCells, placeOf, readPartCells, saidCell, sheetRead, skipReason, whereCell, whereRow } from './stepSheet';
import { parseQty } from './values';

/** A level cell: "1", ".2", "..3", "1.2.1" (its depth), "2". Null when it is not a level. */
export function readLevel(text: string): number | null {
  const work = text.trim();
  const dotted = /^(\.*)\s*(\d+)$/.exec(work);
  if (dotted) return Number(dotted[2]);
  if (/^\d+(?:\.\d+)+$/.test(work)) return work.split('.').length;
  return null;
}

const squeeze = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * Reads the rows under the headings of a parts list.
 *
 *  - A row whose quantity is 0, DNP, DNF or "not fitted" is skipped, and said.
 *  - A quantity that is not a count (AR, "as required", 5 ml, a unit of ml, g or m) is refused
 *    (QTY_NOT_COUNT): the row stays, with no quantity.
 *  - Two rows with one part number and one name (under the same row of an indented list) are
 *    added together, and said.
 *  - With a Level column, the top row of a list of one product is skipped ("the whole product").
 *  - A "Total quantity" column is used in place of Quantity.
 */
export function readBom(grid: Grid, map: ColumnMap, file: Intake['file']): Intake {
  const read = sheetRead(grid, map);
  const { notes } = read;
  const intake: Intake = {
    v: 1,
    input: 'bom',
    file: { ...file, ...(grid.sheet === '' ? {} : { sheet: grid.sheet }), headerRow: map.headerRow },
    columns: columnsOf(read),
    about: { tools: [] },
    steps: [],
    lines: [],
    notes,
  };
  const headerIndex = map.headerRow - grid.firstRow;
  const levelColumn = read.col('level');
  const unitColumn = read.col('unit');
  const qtyRole = read.col('qtyTotal') ? 'qtyTotal' : 'qty';
  const hidden: number[] = [];
  /** The rows above the current one, by level, for `parent`. */
  const trail: { level: number; line: IntakeLine; rowIndex: number }[] = [];
  const rowOf = new Map<string, number>();

  for (let r = headerIndex + map.rows; r < grid.cells.length; r += 1) {
    const row = rowNumber(grid, r);
    if (grid.hiddenRows.includes(row)) {
      if (!isBlankRow(grid, r)) hidden.push(row);
      continue;
    }
    if (isBlankRow(grid, r)) continue;
    const first = (grid.cells[r] ?? []).find((cell, c) => cell.text !== '' && !grid.hiddenCols.includes(c));
    const why = first ? skipReason(first.text) : null;
    if (why) {
      notes.push({ code: 'ROW_SKIPPED', level: 'info', message: NOTE_WORDS.skipped(row, why), at: { place: placeOf(grid, r), ...(grid.sheet === '' ? {} : { sheet: grid.sheet }), row, text: '' } });
      continue;
    }
    if (read.text('pn', r) === '' && read.text('name', r) === '' && read.text('cadName', r) === '') {
      notes.push({ code: 'ROW_SKIPPED', level: 'info', message: NOTE_WORDS.skipped(row, 'it names no part'), at: whereRow(read, r) });
      continue;
    }

    const line: IntakeLine = { key: `r:${read.keyName}!${row}`, step: null, at: whereRow(read, r) };

    // Not fitted: the row is left out, and said. (Looked at before anything else is read from it.)
    const qtyColumn = read.col(qtyRole) ?? read.col('qty');
    const qtyText = qtyColumn ? cellAt(grid, r, qtyColumn.c).text : '';
    const qtyRead = qtyText === '' ? null : parseQty(qtyText);
    if (qtyRead && !qtyRead.ok && (qtyRead.code === 'QTY_ZERO' || qtyRead.code === 'QTY_NOT_FITTED')) {
      notes.push({
        code: 'ROW_SKIPPED',
        level: 'info',
        message: NOTE_WORDS.skipped(row, qtyRead.code === 'QTY_ZERO' ? 'its quantity is 0' : `its quantity is "${qtyRead.seen}" (not fitted)`),
        at: whereRow(read, r),
      });
      continue;
    }

    // A unit that measures (ml, g, m) means the quantity is not a number of parts, whatever it says.
    const unitText = unitColumn ? cellAt(grid, r, unitColumn.c).text : '';
    const unit = unitText.toLowerCase().replace(/\.+$/, '');
    const measured = unit !== '' && MEASURE_UNITS.includes(unit);
    if (measured && qtyColumn && qtyText !== '') {
      const seen = `${qtyText} ${unitText}`;
      notes.push({ code: 'QTY_NOT_COUNT', level: 'check', message: qtyRefused('QTY_NOT_COUNT', seen), at: whereCell(read, r, qtyColumn.c), line: line.key });
      // Read everything but the quantity.
      const without = sheetRead(grid, { ...map, columns: map.columns.map((column) => (column.role === 'qty' || column.role === 'qtyTotal' ? { ...column, role: null } : column)) });
      without.notes = notes;
      readPartCells(without, r, line);
    } else {
      readPartCells(read, r, line, qtyRole);
    }
    if (unitColumn && unitText !== '' && !line.unit) {
      const pack = PACK_WORDS.find((word) => unit === word || unit === `${word}s`);
      if (measured) line.unit = { value: unitText, at: whereCell(read, r, unitColumn.c), rule: 'cell.unit' };
      else if (pack) line.unit = { value: pack, at: whereCell(read, r, unitColumn.c), rule: 'cell.unit' };
    }
    noteOddCells(read, r, line.key);

    let onTrail = false;
    if (levelColumn) {
      const level = readLevel(cellAt(grid, r, levelColumn.c).text);
      if (level !== null) {
        line.level = level;
        while (trail.length > 0 && (trail[trail.length - 1]?.level ?? 0) >= level) trail.pop();
        const above = trail[trail.length - 1];
        if (above) line.parent = above.line.key;
        trail.push({ level, line, rowIndex: r });
        onTrail = true;
      }
    }

    // The same part twice under the same row: one line, the quantities added.
    const twin = intake.lines.find(
      (other) =>
        other.pn !== undefined &&
        line.pn !== undefined &&
        other.name !== undefined &&
        line.name !== undefined &&
        squeeze(other.pn.value) === squeeze(line.pn.value) &&
        squeeze(other.name.value) === squeeze(line.name.value) &&
        other.parent === line.parent &&
        other.qty !== undefined &&
        line.qty !== undefined,
    );
    if (twin?.qty && line.qty) {
      const total = twin.qty.value + line.qty.value;
      twin.qty = { ...twin.qty, value: total, rule: 'qty.added' };
      const rows = [rowOf.get(twin.key) ?? 0, row];
      notes.push({ code: 'ROWS_ADDED', level: 'info', message: NOTE_WORDS.rowsAdded(rows, total), at: twin.at, line: twin.key });
      if (onTrail) trail.pop();
      continue;
    }
    rowOf.set(line.key, row);
    intake.lines.push(line);
  }

  // A list of one product: its top row is the product itself, not a part of the kit.
  if (levelColumn && intake.lines.length > 1) {
    const top = Math.min(...intake.lines.map((line) => line.level ?? Number.POSITIVE_INFINITY));
    const tops = intake.lines.filter((line) => line.level === top);
    const product = tops[0];
    if (tops.length === 1 && product && intake.lines.some((line) => line.parent === product.key)) {
      intake.lines = intake.lines.filter((line) => line !== product);
      for (const line of intake.lines) if (line.parent === product.key) delete line.parent;
      intake.notes = notes.filter((note) => note.line !== product.key);
      intake.notes.push({ code: 'ROW_SKIPPED', level: 'info', message: NOTE_WORDS.wholeProduct(rowOf.get(product.key) ?? 0), at: product.at });
      read.notes = intake.notes;
    }
  }

  if (!read.col('qty') && !read.col('qtyTotal')) read.notes.push({ code: 'QTY_COLUMN_MISSING', level: 'info', message: NOTE_WORDS.noQuantities() });
  closingNotes(read, hidden);
  return intake;
}

/** For the procedure reader: the item number of each row of a parts table inside a document ("item 7"). */
export function itemNumbers(grid: Grid, map: ColumnMap): Map<string, string> {
  const read = sheetRead(grid, map);
  const out = new Map<string, string>();
  for (let r = map.headerRow - grid.firstRow + map.rows; r < grid.cells.length; r += 1) {
    const item = saidCell(read, 'line', r);
    if (item) out.set(`r:${read.keyName}!${rowNumber(grid, r)}`, item.value);
  }
  return out;
}
