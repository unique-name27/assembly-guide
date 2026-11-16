/**
 * What the picture marks for a row or for a card of "Write the steps".
 *
 * A row's parts are counted the way the author's file counts them: by PIECES. "8 x GPU module" is
 * 8, although each module is a ready-built piece of several parts of the model. So what is marked
 * has two lists: `ids`, every part of the model that is tinted, and `pieces`, one list of part
 * ids per piece: what is counted, stepped through and ringed.
 *
 * A row that has no part yet marks the part its question is about: the one its first answer that
 * names a part would take ("Yes, it is MAINBOARD-ASSY"), and `asked` says so.
 *
 * Pure: a draft's look-ups in, plain lists out.
 */
import type { Piece } from '../schema/guide';
import type { DraftRow } from './draft';
import type { Question } from './questions';
import { piecesParts, type View } from './view';

export interface Marks {
  /** Every part of the model that is meant, for the tint. */
  ids: string[];
  /** One list of part ids per piece: what is counted and what a ring goes round. */
  pieces: string[][];
  /** What they are, in the author's or the CAD file's words. */
  what: string;
  /** The pieces are in a set order: the rings carry their numbers. */
  numbered: boolean;
  /** The row has no part yet: these are the parts its question is about. */
  asked: boolean;
}

export const NO_MARKS: Marks = { ids: [], pieces: [], what: '', numbered: false, asked: false };

const idsOf = (view: View, indices: readonly number[]): string[] => indices.map((part) => view.parts.parts[part]?.id ?? '').filter((id) => id !== '');

/** The part ids of each piece; a piece the model does not have gives nothing. */
export function piecesIds(view: View, pieces: readonly Piece[]): string[][] {
  return pieces.map((piece) => idsOf(view, piecesParts([piece], view.ids))).filter((list) => list.length > 0);
}

/** Everything the model has of one part (or the one sub-assembly taken as a ready-built piece): its pieces and its CAD name. */
export function piecesOfKind(view: View, kindId: string): { pieces: string[][]; cad: string | null } | null {
  if (kindId.startsWith('g:')) {
    const group = view.index.groups.find((each) => each.id === kindId);
    return group ? { pieces: [idsOf(view, group.parts)].filter((list) => list.length > 0), cad: group.cad ?? group.inst } : null;
  }
  const kind = view.index.byId.get(kindId);
  return kind ? { pieces: kind.partsOf.map((indices) => idsOf(view, indices)).filter((list) => list.length > 0), cad: kind.cad } : null;
}

/**
 * The part a row with no chosen parts is asked about: the part it is matched to while "which
 * ones" is open; else the part its first answer that names one would take; else the first
 * suggestion, when the question's own sentence names it. Null when the row is asked about no part.
 */
export function askedPart(view: View, row: DraftRow, question: Question | null | undefined): string | null {
  if (row.use?.as === 'parts') return row.use.kind;
  if (row.use !== null) return null;
  const first = row.match.candidates[0];
  for (const answer of question?.answers ?? []) {
    const action = answer.action;
    if (!action) continue;
    if (action.type === 'bind' && action.row === row.key && action.kind !== '') return action.kind;
    if (action.type === 'bind-group' && action.row === row.key) return action.group.startsWith('g:') ? action.group : `g:${action.group}`;
    if (action.type === 'yes' && action.row === row.key && first) return first.kind;
  }
  if (!question || !first) return null;
  const cad = view.index.byId.get(first.kind)?.cad;
  return cad && question.message.includes(cad) ? first.kind : null;
}

/** What the picture marks for one row. `question`: the row's open question, if it has one. */
export function marksOfRow(view: View, row: DraftRow, question: Question | null | undefined): Marks {
  if (row.use?.as === 'parts' && row.use.pieces.length > 0) {
    const pieces = piecesIds(view, row.use.pieces);
    if (pieces.length === 0) return NO_MARKS;
    return { ids: pieces.flat(), pieces, what: row.name || row.pn || view.index.byId.get(row.use.kind)?.cad || '', numbered: row.numbered, asked: false };
  }
  const kindId = askedPart(view, row, question);
  const got = kindId === null ? null : piecesOfKind(view, kindId);
  if (!got || got.pieces.length === 0) return NO_MARKS;
  return { ids: got.pieces.flat(), pieces: got.pieces, what: got.cad ?? row.name ?? '', numbered: false, asked: true };
}

/**
 * What the picture marks for a whole card: the chosen parts of its rows. One row with parts gives
 * that row's name and order; several give `cardWords` ("the parts of this card").
 */
export function marksOfCard(view: View, rowKeys: readonly string[], cardWords: string): Marks {
  const ids: string[] = [];
  const pieces: string[][] = [];
  const withParts: DraftRow[] = [];
  for (const key of rowKeys) {
    const row = view.rows.get(key);
    if (!row || row.use?.as !== 'parts' || row.use.pieces.length === 0) continue;
    const own = piecesIds(view, row.use.pieces);
    if (own.length === 0) continue;
    withParts.push(row);
    pieces.push(...own);
    ids.push(...own.flat());
  }
  if (ids.length === 0) return NO_MARKS;
  const only = withParts.length === 1 ? withParts[0] : undefined;
  return { ids, pieces, what: only ? only.name || only.pn || '' : cardWords, numbered: only ? only.numbered : false, asked: false };
}
