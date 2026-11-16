/**
 * Look-ups over one draft: where each row stands, which parts it holds, and who has taken what.
 * Worked out once per draft (a draft is never changed in place), in time that grows with the
 * rows and the parts they use, not with the whole model.
 */
import { indexParts, type PartIndex } from '../guide/resolve';
import type { IntakeLine, IntakeNote, IntakeStep } from '../ingest/intake';
import { kindIndex, type Kind, type KindIndex } from '../ingest/kinds';
import type { Piece } from '../schema/guide';
import type { PartsFile } from '../schema/parts';
import type { DraftFile, DraftRow, DraftStep } from './draft';

export interface Context {
  parts: PartsFile;
  kinds: readonly Kind[];
}

export interface View extends Context {
  draft: DraftFile;
  index: KindIndex;
  ids: PartIndex;
  rows: Map<string, DraftRow>;
  /** -1 for a row that arrives fitted, else the index of its step. Not set for a row that is in neither. */
  stepOf: Map<string, number>;
  /** The row's place inside its step, or inside the fitted list. */
  placeOf: Map<string, number>;
  /** Every row in the order people see: fitted, then step by step, then rows that are in neither. */
  inOrder: DraftRow[];
  /** Part index to the key of the settled row that holds it (the first in order). */
  taken: Map<number, string>;
  /** Row key to the keys of settled rows earlier in the order that hold some of its parts, with how many. */
  shared: Map<string, { row: string; parts: number }[]>;
  /** Kind id to the keys of the rows bound to it (left-out rows not counted). */
  rowsOfKind: Map<string, string[]>;
  lines: Map<string, IntakeLine>;
  fileSteps: Map<string, IntakeStep>;
  /** The file's `check` notes with their place in the list: "n:<index>". */
  notes: { id: string; note: IntakeNote }[];
  partsOf(row: DraftRow): number[];
}

const partIndexes = new WeakMap<PartsFile, PartIndex>();
export function idsOf(parts: PartsFile): PartIndex {
  let ids = partIndexes.get(parts);
  if (!ids) {
    ids = indexParts(parts);
    partIndexes.set(parts, ids);
  }
  return ids;
}

/** The part indices a list of pieces names. An id the model does not have gives nothing. */
export function piecesParts(pieces: readonly Piece[], ids: PartIndex): number[] {
  const out: number[] = [];
  for (const piece of pieces) {
    for (const id of typeof piece === 'string' ? [piece] : piece) {
      const part = ids.partOfId.get(id);
      if (part !== undefined) out.push(part);
      else out.push(...(ids.partsOfGroup.get(id) ?? []));
    }
  }
  return out;
}

/** True when a row holds its parts for good: bound, chosen, and not merely offered. */
export const isSettledUse = (row: DraftRow): boolean => row.use?.as === 'parts' && !row.use.offered && row.use.pieces.length > 0;

/** Builds the look-ups. Not cached: `viewOf` is the cached way in. */
export function makeView(draft: DraftFile, context: Context): View {
  const { parts, kinds } = context;
  const ids = idsOf(parts);
  const rows = new Map(draft.rows.map((row) => [row.key, row]));
  const stepOf = new Map<string, number>();
  const placeOf = new Map<string, number>();
  const inOrder: DraftRow[] = [];
  const place = (key: string, step: number, at: number) => {
    const row = rows.get(key);
    if (!row || stepOf.has(key)) return;
    stepOf.set(key, step);
    placeOf.set(key, at);
    inOrder.push(row);
  };
  draft.fitted.forEach((key, at) => place(key, -1, at));
  draft.steps.forEach((step, index) => step.rows.forEach((key, at) => place(key, index, at)));
  for (const row of draft.rows) if (!stepOf.has(row.key)) inOrder.push(row);

  const memo = new Map<string, number[]>();
  const partsOf = (row: DraftRow): number[] => {
    let list = memo.get(row.key);
    if (!list) {
      list = row.use?.as === 'parts' ? piecesParts(row.use.pieces, ids) : [];
      memo.set(row.key, list);
    }
    return list;
  };

  const taken = new Map<number, string>();
  const shared = new Map<string, { row: string; parts: number }[]>();
  const rowsOfKind = new Map<string, string[]>();
  for (const row of inOrder) {
    if (row.use?.as !== 'parts') continue;
    const list = rowsOfKind.get(row.use.kind);
    if (list) list.push(row.key);
    else rowsOfKind.set(row.use.kind, [row.key]);
    if (!isSettledUse(row)) continue;
    const clash = new Map<string, number>();
    for (const part of partsOf(row)) {
      const other = taken.get(part);
      if (other === undefined) taken.set(part, row.key);
      else if (other !== row.key) clash.set(other, (clash.get(other) ?? 0) + 1);
    }
    if (clash.size > 0) shared.set(row.key, [...clash].map(([other, count]) => ({ row: other, parts: count })));
  }

  const lines = new Map((draft.intake?.lines ?? []).map((line) => [line.key, line]));
  const fileSteps = new Map((draft.intake?.steps ?? []).map((step) => [step.key, step]));
  const notes = (draft.intake?.notes ?? []).map((note, at) => ({ id: `n:${at}`, note })).filter((each) => each.note.level === 'check');
  return { draft, parts, kinds, index: kindIndex(kinds), ids, rows, stepOf, placeOf, inOrder, taken, shared, rowsOfKind, lines, fileSteps, notes, partsOf };
}

const views = new WeakMap<DraftFile, { parts: PartsFile; view: View }>();

/** The look-ups of a draft, worked out once. */
export function viewOf(draft: DraftFile, parts: PartsFile, kinds: readonly Kind[]): View {
  const known = views.get(draft);
  if (known && known.parts === parts) return known.view;
  const view = makeView(draft, { parts, kinds });
  views.set(draft, { parts, view });
  return view;
}

/** The step a row is in; undefined for a row that arrives fitted or is in no step. */
export function stepOfRow(view: View, rowKey: string): DraftStep | undefined {
  const at = view.stepOf.get(rowKey);
  return at === undefined || at < 0 ? undefined : view.draft.steps[at];
}

/** True when row `a` is in place before row `b` is fitted: it arrives fitted, is in an earlier step, or stands earlier in the same step. */
export function fittedBefore(view: View, a: string, b: string): boolean {
  const stepA = view.stepOf.get(a);
  const stepB = view.stepOf.get(b);
  if (stepA === undefined) return true; // in no step: the viewer shows it as fitted from the start
  if (stepB === undefined) return false;
  if (stepA !== stepB) return stepA < stepB;
  return (view.placeOf.get(a) ?? 0) < (view.placeOf.get(b) ?? 0);
}

/** How many pieces of a kind no settled row but `except` holds. */
export function freePieces(view: View, kind: Kind, except: string | null): number[] {
  const free: number[] = [];
  kind.partsOf.forEach((indices, piece) => {
    if (indices.every((part) => (view.taken.get(part) ?? except) === except)) free.push(piece);
  });
  return free;
}
