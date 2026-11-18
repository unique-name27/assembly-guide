/**
 * What every reader of an instruction file returns: the Intake.
 *
 * An Intake is plain JSON and knows nothing about the 3D model. It is made once from the author's
 * file and never edited afterwards: every value in it carries the place it stood in the file and
 * the id of the rule that read it (`Said`), so that anything the tool shows can be traced back.
 * Columns the author did not map are not in it, and nowhere else.
 */
import type { Callout, Direction, Torque } from '../schema/guide';
import type { Role } from './columns';

/** Where a fact stands in the author's file. */
export interface Where {
  /** Ready to show: 'sheet "Steps", row 9' or 'paragraph 12'. */
  place: string;
  sheet?: string;
  /** The spreadsheet's own row number, counted from 1. */
  row?: number;
  /** The column letter ("C"). */
  col?: string;
  /** The paragraph number shown to the author. */
  para?: number;
  /** Character span inside `text`. */
  from?: number;
  to?: number;
  /** The cell, row (mapped cells joined by " | ") or paragraph exactly as written. */
  text: string;
}

/** One fact read from the file: the value, where it stood, and the rule that read it. */
export interface Said<T> {
  value: T;
  at: Where;
  rule: string;
}

export interface Intake {
  v: 1;
  input: 'steps' | 'bom' | 'procedure';
  /** No path and no hash: the name is shown to the author and stays in the draft only. */
  file: { name: string; type: 'xlsx' | 'csv' | 'docx' | 'text'; sheet?: string; headerRow?: number; encoding?: string };
  /** Spreadsheets: which column was read as what. Unmapped columns are not here and nowhere else. */
  columns?: { col: string; heading: string; role: Role; by: 'synonym' | 'author'; unitHint?: string }[];
  about: { title?: Said<string>; minutes?: Said<number>; people?: Said<number>; intro?: Said<string>; tools: Said<string>[] };
  /** In file order. Empty for a parts list. */
  steps: IntakeStep[];
  /** In file order: every mention of a part. `step` is null for a parts-list row. */
  lines: IntakeLine[];
  notes: IntakeNote[];
}

export interface IntakeStep {
  /** "s:Steps!7" or "s:p37": its place, stable when the file is read again. */
  key: string;
  at: Where;
  /** The number as written ("5a"); '' when the tool numbered it. */
  label: string;
  /** A spreadsheet row, or picked out of sentences. */
  by: 'file' | 'read';
  section?: Said<string>;
  title?: Said<string>;
  details: Said<string>[];
  way?: Said<string>;
  tools: Said<string>[];
  torque: Said<{ value: number; unit: Torque['unit']; note?: string; line: string | null }>[];
  callouts: Said<{ level: Callout['level']; text: string; placed?: 'between' | 'first' }>[];
  checks: Said<string>[];
  goesOn?: Said<string>;
  flags: Said<'refers' | 'condition' | 'two-cables'>[];
}

export interface IntakeLine {
  /** "r:Steps!8", "p:37#2", "r:BOM!12". */
  key: string;
  /** IntakeStep.key; null for a parts-list row and for a row that arrives fitted. */
  step: string | null;
  at: Where;
  pn?: Said<string>;
  name?: Said<string>;
  cadName?: Said<string>;
  qty?: Said<number>;
  unit?: Said<string>;
  found?: Said<string>;
  fitted?: Said<true>;
  noShape?: Said<true>;
  order?: Said<string>;
  from?: Said<Direction>;
  cable?: { fromPart?: Said<string>; fromLabel?: Said<string>; toPart?: Said<string>; toLabel?: Said<string> };
  /** Indented parts list: how deep the row is, and the key of the row it stands under. */
  level?: number;
  parent?: string;
}

export interface IntakeNote {
  code: string;
  /** 'stop' keeps the author on the start or "What we found" screen; 'check' becomes an open item; 'info' is listed. */
  level: 'stop' | 'check' | 'info';
  message: string;
  at?: Where;
  step?: string;
  line?: string;
  /**
   * On a note about a torque that was refused (code TORQUE_...): the one torque unit this tool knows that the text the
   * note quotes names, when it names exactly one and no other ("5-7 in-lb": in-lb). null when it names none, two, or one
   * this tool cannot show. Only then may the answer start on a unit: anywhere else the author chooses it.
   */
  unit?: Torque['unit'] | null;
  /**
   * On a note about a torque that could not be read (kind A, code TORQUE_... but TORQUE_CHECK): the sentence it quotes holds no
   * tightening verb, no participle of one and no torque label, so the value in it may not be the torque to tighten to ("The
   * thread strips at 1.2 Nm"). The safe answer, no torque from this sentence, comes first, and `unit` is null.
   */
  mayNotBeTorque?: true;
  /**
   * On a torque question of kind B (code TORQUE_CHECK, "check this torque"): the torque's own sentence or cell was understood in
   * full, and something else in the step may bear on it. `reading` is what was read, `sentence` the whole sentence (or cell) it
   * was read from, `other` the sentence, line or cell that raised the question, and `rule` the rule that read the torque. The
   * torque is NOT in the step's `torque` list: it is written only when the author keeps it. The note's `at` is where the torque
   * stands, and its `line` the row it is on.
   * `self` (the self check): nothing else in the step raised the question. The torque's own sentence is not one of the forms the
   * reader reads without asking, and the question is about that sentence alone; `other` is then ''.
   * `heading` (a cell of a step sheet that holds no unit of its own): the heading of its column; `sentence` is then the cell as
   * written ("0.6"), and the unit is the heading's ("Torque (Nm)"), or the one in the cell of the column `unitHeading` ("Unit").
   */
  check?: { reading: { value: number; unit: Torque['unit']; note?: string }; sentence: string; other: string; rule: string; self?: true; heading?: string; unitHeading?: string };
}

/** The end of the rule of a guide's name that was read from a line with another label than "Title" ("Name:", "Product:"). */
export const OTHER_LABEL = '.other-label';

/** An Intake with nothing read: what a reader returns beside a `stop` note. */
export function emptyIntake(input: Intake['input'], file: Intake['file'], notes: IntakeNote[] = []): Intake {
  return { v: 1, input, file, about: { tools: [] }, steps: [], lines: [], notes };
}
