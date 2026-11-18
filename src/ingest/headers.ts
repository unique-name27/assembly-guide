/**
 * Finds the row of column headings in a sheet and says which column is what.
 *
 * A heading is matched on its words only (lower case, punctuation turned into spaces), against
 * the one table in columns.ts. It is never guessed from the values under it. A heading that
 * matches nothing has no role: its column is "Not used", and nothing of it is kept.
 */
import type { Torque } from '../schema/guide';
import { COLUMNS, NOT_USED, NOT_USED_BOM, type Role } from './columns';
import { cellAt, colLetter, fillMerges, rowNumber, widthOf, type Grid } from './grid';
import type { IntakeNote } from './intake';
import { SKIP_ROW_WORDS } from './lexicon';
import { NOTE_WORDS } from './noteWords';
import { foldTorqueUnit, parseQty, parseTorqueCell, unitsNamed, withoutUnits } from './values';

export type { Role } from './columns';

export interface MappedColumn {
  /** Column, counted from 0. */
  c: number;
  /** The heading as written (two heading rows joined by a space). */
  heading: string;
  role: Role | null;
  by: 'synonym' | 'author';
  /** The tool is not sure of this column: the screen says "Please check". */
  unsure: boolean;
  /** The unit a heading carries: "Torque (Nm)". */
  unitHint?: Torque['unit'];
  /** A limit word in a torque heading: "Torque max", "Max torque (Nm)", "Torque (min)". It goes into the note of every torque of the column. */
  torqueNote?: string;
  /**
   * A torque heading that says something more that this tool does not understand: "Torque (old)", "Torque (do not use)",
   * "Torque min/max", "Torque ±10%". Nothing is read from the column in silence: every filled cell is asked about.
   */
  torqueAsk?: boolean;
  /** Set on a second column of a role that takes one column: the role it would have had. Its own role is null. */
  was?: Role | null;
}

export interface ColumnMap {
  /** What the sheet was mapped as. */
  input: 'steps' | 'bom';
  /** The spreadsheet's own number of the (upper) heading row. */
  headerRow: number;
  /** 2 when the headings stand in two rows ("Cable from" over "part" and "label"). */
  rows: 1 | 2;
  columns: MappedColumn[];
}

/**
 * A heading as it is compared: NFKC, lower case, a unit in brackets at the end taken off and kept
 * ("Torque (Nm)" gives the words "torque" and the unit "Nm"), punctuation turned into spaces
 * (the "#" is kept: "Part #" is not "Part"), spaces squeezed.
 */
export function normHeading(text: string): { words: string; unit: string | null } {
  let work = text.normalize('NFKC').trim();
  let unit: string | null = null;
  const bracket = /[([]([^()[\]]*)[)\]]\s*$/.exec(work);
  if (bracket && bracket.index > 0) {
    unit = (bracket[1] ?? '').trim() || null;
    work = work.slice(0, bracket.index);
  }
  const words = work
    .toLowerCase()
    .replace(/[^\p{L}\p{N}#]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return { words, unit };
}

/** Synonym tables, one per kind of sheet: normalised heading to role. */
function tableFor(input: 'steps' | 'bom'): Map<string, Role> {
  const table = new Map<string, Role>();
  const add = (heading: string, role: Role) => {
    const key = normHeading(heading).words;
    if (key !== '' && !table.has(key)) table.set(key, role);
  };
  // A parts list's own columns come first, so that "#" and "item" are its line number there.
  const defs = input === 'bom' ? [...COLUMNS.filter((def) => def.on === 'bom'), ...COLUMNS.filter((def) => def.on !== 'bom' && def.bom)] : COLUMNS.filter((def) => def.steps);
  for (const def of defs) {
    add(def.heading, def.role);
    for (const other of def.also) add(other, def.role);
  }
  if (input === 'bom') {
    add('description', 'name');
    add('desc', 'name');
    add('unit', 'unit');
  }
  return table;
}

const TABLES = { steps: tableFor('steps'), bom: tableFor('bom') } as const;

/** Headings that may carry more words after them and still be read, marked "Please check": "Qty 8-GPU". */
const PREFIXES: readonly [string, Role][] = [
  ['quantity', 'qty'],
  ['qty', 'qty'],
  ['torque', 'torque'],
  ['part number', 'pn'],
  ['part no', 'pn'],
  ['part name', 'name'],
];

const hasWords = (heading: string, words: string): boolean => ` ${heading} `.includes(` ${words} `);

function notUsed(words: string, input: 'steps' | 'bom'): boolean {
  if (NOT_USED.some((term) => hasWords(words, term))) return true;
  return input === 'bom' && NOT_USED_BOM.some((term) => words === term);
}

/** The role a heading has by its words alone. `description` and a bare unit are settled by mapColumns. */
function roleOfWords(words: string, input: 'steps' | 'bom'): { role: Role | null; unsure: boolean } {
  const exact = TABLES[input].get(words);
  if (exact) return { role: exact, unsure: false };
  // A heading of a step sheet that holds the word "torque" is never "not used", whatever else it says ("Torque rev A"): what its
  // other words say is looked at by torqueHeading, and when they are not understood every filled cell of the column is asked about.
  if (input === 'steps' && hasWords(words, 'torque')) return { role: 'torque', unsure: true };
  if (words === '' || notUsed(words, input)) return { role: null, unsure: false };
  // "Stage 2", "Pass 1": a further stage of the torque. It goes with the torque (where the sheet has a Torque column: see mapColumns).
  if (input === 'steps' && /^(?:stage|pass) \d{1,2}$/.test(words)) return { role: 'torqueWith', unsure: true };
  for (const [prefix, role] of PREFIXES) {
    if (words.startsWith(`${prefix} `) && (input === 'steps' || role !== 'torque')) return { role, unsure: true };
  }
  return { role: null, unsure: false };
}

/** Words of a torque heading that say nothing about the value. */
const TORQUE_PLAIN = new Set(['torque', 'value', 'values', 'spec', 'specification', 'setting', 'tightening', 'final', 'required', 'target', 'screw', 'bolt', 'nut', 'fastener']);
/** And small words that say nothing either, once no limit word was found with them ("Tighten to", "Torque of the screw"). */
const TORQUE_SMALL = new Set(['tighten', 'to', 'the', 'of', 'in', 'for']);
/** A limit word a torque heading may carry, whole. */
const TORQUE_LIMIT = /^(?:max|maximum|min|minimum|at most|at least|up to|not to exceed|do not exceed|no more than|not more than|no less than|not less than|upper limit|lower limit|nominal|nom|typ|typical|approx|approximately)$/;

/**
 * What a torque heading says beside "torque" and its unit. Nothing ("Torque (Nm)", "Tightening torque", "Torque value"); a limit
 * word the tool knows (`note`: "Torque max", "Max torque (Nm)", "Torque (min)", "Torque not to exceed"), which goes into the note
 * of every torque of the column; or something else (`ask`: "Torque (old)", "Torque (do not use)", "Torque min/max (Nm)",
 * "Torque ±10%", "Torque limit"), and then nothing of the column is read in silence.
 */
export function torqueHeading(heading: string): { note?: string; ask: boolean } {
  const rest = withoutUnits(heading.normalize('NFKC'))
    .toLowerCase()
    .replace(/[()[\]{}:;,./|&–—-]+/g, ' ')
    .split(/\s+/)
    .filter((word) => word !== '' && !TORQUE_PLAIN.has(word));
  if (rest.length === 0) return { ask: false };
  const said = rest.join(' ');
  if (TORQUE_LIMIT.test(said)) return { note: said, ask: false };
  return { ask: rest.some((word) => !TORQUE_SMALL.has(word)) };
}

/** The headings of a candidate heading row: one text per column (two rows joined). */
function headingsAt(filled: Grid, r: number, rows: 1 | 2): string[] {
  const width = widthOf(filled);
  const out: string[] = [];
  for (let c = 0; c < width; c += 1) {
    const upper = cellAt(filled, r, c).text;
    if (rows === 1) {
      // A merged heading names its first column only.
      out.push(cellAt(filled, r, c).from ? '' : upper);
      continue;
    }
    const lowerCell = cellAt(filled, r + 1, c);
    const lower = lowerCell.from && lowerCell.from.r === r ? '' : lowerCell.text;
    out.push(lower === '' ? (cellAt(filled, r, c).from ? '' : upper) : `${upper} ${lower}`.trim());
  }
  return out;
}

function rolesIn(headings: readonly string[]): number {
  let best = 0;
  for (const input of ['steps', 'bom'] as const) {
    const seen = new Set<Role>();
    for (const heading of headings) {
      // (An empty cell is no heading. Passing over it keeps a row that is filled far to the right cheap to look at.)
      if (heading === '') continue;
      const { words, unit } = normHeading(heading);
      const role = TABLES[input].get(words) ?? (input === 'steps' && words === 'description' ? 'name' : null) ?? (foldTorqueUnit(heading) && !unit && input === 'steps' ? 'torque' : null);
      if (role) seen.add(role);
    }
    best = Math.max(best, seen.size);
  }
  return best;
}

/**
 * The row of column headings: the best of the first 30 rows that are not empty, with two roles or
 * more. Ties go to the upper row, and to one heading row over two. `row` is the spreadsheet's own
 * row number.
 */
export function findHeader(grid: Grid): { row: number; rows: 1 | 2 } | null {
  const filled = fillMerges(grid);
  let best: { row: number; rows: 1 | 2; count: number } | null = null;
  let seen = 0;
  for (let r = 0; r < grid.cells.length && seen < 30; r += 1) {
    if ((grid.cells[r] ?? []).every((cell) => cell.text === '')) continue;
    seen += 1;
    const one = rolesIn(headingsAt(filled, r, 1));
    const two = r + 1 < grid.cells.length ? rolesIn(headingsAt(filled, r, 2)) : 0;
    const below = r + 1 < grid.cells.length ? rolesIn(headingsAt(filled, r + 1, 1)) : 0;
    const candidate: { rows: 1 | 2; count: number } = two > one && two > below ? { rows: 2, count: two } : { rows: 1, count: one };
    if (candidate.count >= 2 && (!best || candidate.count > best.count)) best = { row: rowNumber(grid, r), ...candidate };
  }
  return best ? { row: best.row, rows: best.rows } : null;
}

/** How many of a column's filled cells are whole numbers, as a share from 0 to 1 (1 when it has none). */
function wholeNumberShare(grid: Grid, firstDataRow: number, c: number): number {
  let filled = 0;
  let whole = 0;
  for (let r = firstDataRow; r < grid.cells.length; r += 1) {
    const text = cellAt(grid, r, c).text;
    // A totals or sign-off line at the foot of the list is not one of the column's values.
    if (text === '' || Object.keys(SKIP_ROW_WORDS).some((word) => text.toLowerCase().startsWith(word))) continue;
    filled += 1;
    if (/^\d+$/.test(text)) whole += 1;
  }
  return filled === 0 ? 1 : whole / filled;
}

/**
 * Says which column is what, from the headings alone. Every column with a heading is listed, in
 * sheet order; one with no role is "Not used". Hidden columns get no role.
 *
 * Two things look past a single heading:
 *  - "Description" is the part name, unless the sheet has another part-name column and no
 *    instruction column, when it is the instruction. With both it is left for the author.
 *  - "Unit" straight after the Torque column is the torque's unit.
 * In a parts list, a line-number column ("Item", "#") of which fewer than 6 cells in 10 are whole
 * numbers holds names, not numbers, and is read as the part name.
 */
export function mapColumns(grid: Grid, header: { row: number; rows: 1 | 2 }, input: 'steps' | 'bom'): ColumnMap {
  const filled = fillMerges(grid);
  const r = header.row - grid.firstRow;
  const headings = headingsAt(filled, r, header.rows);
  const columns: MappedColumn[] = [];
  headings.forEach((heading, c) => {
    if (heading === '') return;
    const { words, unit } = normHeading(heading);
    // (A heading that is only "+/-" or "±" has no words: it is the tolerance, and goes with the torque.)
    const plusMinus = input === 'steps' && /^(?:\+\s*\/\s*-|±)$/.test(heading.normalize('NFKC').trim());
    const found: { role: Role | null; unsure: boolean } = grid.hiddenCols.includes(c) ? { role: null, unsure: false } : plusMinus ? { role: 'torqueWith', unsure: true } : roleOfWords(words, input);
    const column: MappedColumn = { c, heading, role: found.role, by: 'synonym', unsure: found.unsure };
    // A heading that is only a unit ("Nm", "in-lb") is the torque, in that unit.
    const bare = foldTorqueUnit(heading);
    if (!column.role && bare && input === 'steps' && !grid.hiddenCols.includes(c)) {
      column.role = 'torque';
      column.unitHint = bare;
    }
    // A heading this tool has no role for that names one torque unit is a torque column all the same ("Drehmoment (Nm)", "Moment [in-lb]").
    // Its other words are not understood, so every cell of it is asked about (see torqueHeading).
    if (!column.role && input === 'steps' && !grid.hiddenCols.includes(c) && unitsNamed(heading).length === 1 && unitsNamed(heading)[0] !== null && !notUsed(words, input)) {
      column.role = 'torque';
      column.unsure = true;
    }
    if (column.role === 'torque' && unit) {
      const hint = foldTorqueUnit(unit);
      if (hint) column.unitHint = hint;
    }
    if (column.role === 'torque' && !bare) {
      // The unit may stand in the heading with no brackets: "Max torque Nm".
      const named = unitsNamed(heading);
      if (!column.unitHint && named.length === 1 && named[0]) column.unitHint = named[0];
      const said = torqueHeading(heading);
      if (said.note) {
        column.torqueNote = said.note;
        column.unsure = true;
      }
      if (said.ask) {
        column.torqueAsk = true;
        column.unsure = true;
        delete column.unitHint;
      }
    }
    // A heading that names two different torque units ("Torque Nm (in-lb)", "Torque N·m [lbf·in]") does not say which of them
    // a bare number is in: the column gets no unit, so that every bare number in it is asked about, and it is marked "Please check".
    if (column.role === 'torque' && unitsNamed(heading).length > 1) {
      delete column.unitHint;
      column.unsure = true;
    }
    columns.push(column);
  });

  const has = (role: Role) => columns.some((column) => column.role === role);
  for (const column of columns) {
    const { words } = normHeading(column.heading);
    if (grid.hiddenCols.includes(column.c)) continue;
    if (input === 'steps' && (words === 'description' || words === 'desc')) {
      const instruction = has('title');
      const partName = has('name');
      if (instruction && partName) column.unsure = true;
      else if (partName) column.role = 'title';
      else {
        column.role = 'name';
        column.unsure = !instruction;
      }
    }
    if (input === 'steps' && (words === 'unit' || words === 'uom')) {
      const before = columns.find((other) => other.c === column.c - 1);
      if (before?.role === 'torque') column.role = 'torqueUnit';
    }
    if (column.role === 'torqueWith') column.unsure = true;
    if (input === 'bom' && column.role === 'line' && wholeNumberShare(grid, r + header.rows, column.c) < 0.6) {
      column.role = has('name') ? null : 'name';
      column.unsure = true;
    }
  }

  // A column headed Angle, Final angle, Angle of turn, Degrees, Deg, Turn, Then, Tolerance, Tol, +/-, Limit, Min, Max, Min/Max,
  // Passes, Stage N or Pass N goes with the torque wherever it stands in a sheet that has exactly ONE torque column: a row with
  // a torque and something in such a column is asked about. In a sheet with two torque columns or more it goes with the torque
  // only where it stands beside the torque's columns (the Torque column, its unit, its note, or another such column that does);
  // and in a sheet with no torque column the heading says something else.
  const torqueColumns = columns.filter((column) => column.role === 'torque').length;
  if (torqueColumns !== 1) {
    const family = new Set<Role>(['torque', 'torqueUnit', 'torqueNote']);
    const beside = new Set<number>(columns.filter((column) => column.role !== null && family.has(column.role)).map((column) => column.c));
    for (let grew = true; grew; ) {
      grew = false;
      for (const column of columns) {
        if (column.role !== 'torqueWith' || beside.has(column.c) || !(beside.has(column.c - 1) || beside.has(column.c + 1))) continue;
        beside.add(column.c);
        grew = true;
      }
    }
    for (const column of columns) {
      if (column.role === 'torqueWith' && !beside.has(column.c)) {
        column.role = null;
        column.unsure = false;
      }
    }
  }

  // One column per role, except where every value of a step is kept. An exact heading wins over
  // "Qty 8-GPU"; among equals the left one is used, and both are marked for the author.
  const many = new Set<Role>(COLUMNS.filter((def) => def.per === 'step-many').map((def) => def.role));
  const byRole = new Map<Role, MappedColumn[]>();
  for (const column of columns) {
    // (Two torque columns are both read, and held against each other row by row: the least and the most, or the same torque in two units.)
    if (!column.role || many.has(column.role) || column.role === 'torque' || column.role === 'torqueWith') continue;
    byRole.set(column.role, [...(byRole.get(column.role) ?? []), column]);
  }
  const twins = new Set<MappedColumn>();
  for (const [, same] of byRole) {
    if (same.length < 2) continue;
    const keep = same.find((column) => !column.unsure) ?? same[0];
    for (const column of same) {
      column.unsure = true;
      if (column !== keep) twins.add(column);
    }
  }
  for (const column of twins) {
    column.was = column.role;
    column.role = null;
  }
  return { input, headerRow: header.row, rows: header.rows, columns };
}

/** What the mapped sheet is: a step spreadsheet has a Step or an Instruction column; a parts list has neither, and a part number or a part name. */
export function looksLike(map: ColumnMap): 'steps' | 'bom' | 'neither' {
  const has = (role: Role) => map.columns.some((column) => column.role === role);
  if (has('step') || has('title')) return 'steps';
  if (has('pn') || has('name')) return 'bom';
  return 'neither';
}

const quoted = (text: string) => `"${text}"`;

/**
 * The columns of a step sheet that are not used and whose filled cells all read as torques by the cell grammar ("Tq", "Spec",
 * "Driver setting" over "0.6 Nm" and "5.3 in-lb"): each with one of its cells. Nothing is read from such a column; the author is told.
 */
export function torqueLikeColumns(grid: Grid, map: ColumnMap): { c: number; heading: string; example: string }[] {
  if (map.input !== 'steps') return [];
  const first = map.headerRow - grid.firstRow + map.rows;
  const out: { c: number; heading: string; example: string }[] = [];
  for (const column of map.columns) {
    if (column.role || column.was || grid.hiddenCols.includes(column.c)) continue;
    let example: string | null = null;
    let all = true;
    for (let r = first; r < grid.cells.length && all; r += 1) {
      const text = cellAt(grid, r, column.c).text.trim();
      if (text === '' || NO_TORQUE_CELL.test(text) || grid.hiddenRows.includes(rowNumber(grid, r))) continue;
      const reads = parseTorqueCell(text);
      if (reads.length === 0 || !reads.every((read) => read.ok)) all = false;
      else example ??= text;
    }
    if (all && example !== null) out.push({ c: column.c, heading: column.heading, example });
  }
  return out;
}

/** A Torque cell that says the step has no torque: a dash, "n/a", "na", "none", "no". */
export const NO_TORQUE_CELL = /^(?:[-–—]|n\/a|na|none|no)$/i;

function listed(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1] ?? ''}`;
}

/**
 * Notes about the column choices, for the "What we found" screen: a column that is missing
 * (stop), two columns that look like the same thing (by their letters), a quantity column that does
 * not hold quantities (check), and the columns that are not used (info, by name).
 *
 * The note that names the unused columns is for the screen only. The readers put a note without
 * the names into the Intake, because nothing of an unused column is kept, its heading included.
 */
export function verifyColumns(grid: Grid, map: ColumnMap): IntakeNote[] {
  const notes: IntakeNote[] = [];
  const has = (role: Role) => map.columns.some((column) => column.role === role);
  if (!has('pn') && !has('name')) notes.push({ code: 'COLUMN_MISSING', level: 'stop', message: 'Choose which column holds the part number or the part name.' });

  const wanted = new Map<Role, MappedColumn[]>();
  for (const column of map.columns) {
    const role = column.role ?? column.was ?? null;
    if (!role || (!column.was && !map.columns.some((other) => other.was === role))) continue;
    wanted.set(role, [...(wanted.get(role) ?? []), column]);
  }
  for (const [role, same] of wanted) {
    // The columns are named by their letters only. This note goes into the Intake, and only one of the columns is used:
    // the heading of the other must not be kept, like everything else of a column that is not used.
    const letters = same.map((column) => colLetter(column.c));
    const what = COLUMNS.find((def) => def.role === role)?.heading.toLowerCase() ?? role;
    notes.push({ code: 'COLUMN_TWICE', level: 'check', message: `${same.length === 2 ? 'Two' : String(same.length)} columns look like the ${what}: columns ${listed(letters)}. Choose one.` });
  }

  const first = map.headerRow - grid.firstRow + map.rows;
  for (const column of map.columns) {
    if (column.role !== 'qty' && column.role !== 'qtyTotal') continue;
    let filledCells = 0;
    let quantities = 0;
    for (let r = first; r < grid.cells.length; r += 1) {
      const text = cellAt(grid, r, column.c).text;
      if (text === '') continue;
      filledCells += 1;
      const read = parseQty(text);
      if (read.ok || read.code !== 'QTY_UNREADABLE') quantities += 1;
    }
    if (filledCells >= 3 && quantities * 2 < filledCells) {
      notes.push({ code: 'COLUMN_ODD', level: 'check', message: `Column ${colLetter(column.c)} is headed ${quoted(column.heading)}, but most of its cells are not quantities.` });
    }
  }

  const unused = map.columns.filter((column) => !column.role && !column.was && !grid.hiddenCols.includes(column.c));
  // A column of a step sheet that is not used, and every filled cell of it reads as a torque ("Tq", "Spec", "Driver setting" over
  // "0.6 Nm"): nothing is read from it, and the author is told. This note is for the screen only: it quotes the heading and one cell.
  // (The sheet reader puts a note into the Intake that names the column by its letter and no more: nothing of a column that is
  // not used is kept.)
  for (const column of torqueLikeColumns(grid, map)) notes.push({ code: 'COLUMN_LIKE_TORQUE_SHOWN', level: 'check', message: NOTE_WORDS.columnLikeTorqueShown(colLetter(column.c), column.heading, column.example) });
  if (unused.length > 0) {
    notes.push({
      code: 'COLUMN_UNUSED',
      level: 'info',
      message: `${unused.length === 1 ? '1 column is' : `${unused.length} columns are`} not used and not kept: ${unused.map((column) => quoted(column.heading)).join(', ')}.`,
    });
  }
  return notes;
}
