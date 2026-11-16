/**
 * WHICH ones: when the model has more of a part than a row uses.
 *
 * The tool never decides which parts of many a row means. It groups them (by the part each one
 * holds down, else by the part it touches, else by where it is), and where the model itself says
 * that a group of exactly the right size holds down a part of the same step, it OFFERS that
 * group, with its reason, for one press. Nothing is worked out from "what is left" among rows
 * that name the same part, or from "the nearest".
 */
import type { DraftFile, DraftRow } from '../author/draft';
import { freePieces, viewOf, type View } from '../author/view';
import { words } from '../author/words';
import { unionBox } from '../guide/resolve';
import type { Piece } from '../schema/guide';
import type { Box3, PartsFile } from '../schema/parts';
import { partWhere } from '../ui/labels';
import type { Kind } from './kinds';

export interface PieceGroup {
  /** "9 that hold down MBD-X13DEG-QT_MAINBOARD-PCB", "6 that touch DRIVE-CAGE", "3 at the front left, at the bottom". */
  label: string;
  why: 'holds' | 'touches' | 'where';
  /** The part (index) that is held down or touched; null for a group by place. */
  host: number | null;
  /** Indices into `kind.pieces`. */
  pieces: number[];
}

/** Boxes this close, millimetres, count as touching. */
export const TOUCH_MM = 1;

const gap = (a: Box3, b: Box3): number => Math.hypot(...[0, 1, 2].map((k) => Math.max((a[0][k] ?? 0) - (b[1][k] ?? 0), 0, (b[0][k] ?? 0) - (a[1][k] ?? 0))));

const groupsMemo = new WeakMap<Kind, { parts: PartsFile; groups: PieceGroup[] }>();

/** The pieces of a kind in groups a person can tell apart, for the "Which ones" list and for offers. */
export function groupsOf(kind: Kind, parts: PartsFile): PieceGroup[] {
  const known = groupsMemo.get(kind);
  if (known && known.parts === parts) return known.groups;
  const idOfPart = new Map<string, number>();
  const holds = new Map<number, number[]>();
  const loose: number[] = [];
  kind.partsOf.forEach((indices, piece) => {
    const only = indices.length === 1 ? parts.parts[indices[0] ?? -1] : undefined;
    const hostId = only?.explode?.host;
    if (typeof hostId === 'string') {
      if (idOfPart.size === 0) parts.parts.forEach((part, index) => idOfPart.set(part.id, index));
      const host = idOfPart.get(hostId);
      if (host !== undefined) {
        const list = holds.get(host);
        if (list) list.push(piece);
        else holds.set(host, [piece]);
        return;
      }
    }
    loose.push(piece);
  });

  const mine = new Set(kind.partsOf.flat());
  const hasLayers = parts.parts.some((part) => part.explode !== undefined);
  const touches = new Map<number, number[]>();
  const places = new Map<string, number[]>();
  for (const piece of loose) {
    const box = unionBox(parts, kind.partsOf[piece] ?? []);
    let nearest = -1;
    let least = Infinity;
    if (box && hasLayers) {
      parts.parts.forEach((part, index) => {
        if (mine.has(index) || (part.explode?.layer ?? 0) === 0) return;
        const distance = gap(box, part.bbox);
        if (distance <= TOUCH_MM && distance < least) {
          least = distance;
          nearest = index;
        }
      });
    }
    if (nearest >= 0) {
      const list = touches.get(nearest);
      if (list) list.push(piece);
      else touches.set(nearest, [piece]);
      continue;
    }
    const where = box ? partWhere({ bbox: box }, parts) : 'Not known';
    const list = places.get(where);
    if (list) list.push(piece);
    else places.set(where, [piece]);
  }

  const cad = (index: number): string => parts.parts[index]?.name ?? parts.parts[index]?.inst ?? 'a part with no name';
  const groups: PieceGroup[] = [];
  for (const [host, pieces] of holds) groups.push({ label: `${pieces.length} that ${pieces.length === 1 ? 'holds' : 'hold'} down ${cad(host)}`, why: 'holds', host, pieces });
  for (const [host, pieces] of touches) groups.push({ label: `${pieces.length} that ${pieces.length === 1 ? 'touches' : 'touch'} ${cad(host)}`, why: 'touches', host, pieces });
  for (const [where, pieces] of places) groups.push({ label: `${pieces.length}: ${where.charAt(0).toLowerCase()}${where.slice(1)}`, why: 'where', host: null, pieces });
  groupsMemo.set(kind, { parts, groups });
  return groups;
}

export interface Offer {
  /** 'done': settled by the tool. 'offer': the tool's suggestion, which needs a press. 'ask': the author chooses. */
  state: 'done' | 'offer' | 'ask';
  pieces: Piece[];
  which: 'all' | 'holds';
  /** The question that is open: ROW_WHICH_OFFER, ROW_QTY_DIFFERS, ROW_QTY_MISSING, ROW_WHICH, ROW_SHARED; null when done. */
  question: string | null;
  /** The sentence that says why. */
  why: string;
  /** How many pieces the model has of this kind, and how many no other row holds. */
  total: number;
  free: number;
  /** Only this row names the kind. */
  alone: boolean;
  /** The row whose part the offered pieces hold down. */
  hostRow?: string;
  /** For ROW_SHARED: the row that holds the parts this one wants. */
  blocker?: string;
}

/**
 * Works out "which ones" for a row whose kind is known. Looks only at what the model says and at
 * rows that are settled; never at what would be left over for a row among others of its kind.
 */
export function offerPieces(row: DraftRow, draft: DraftFile, kinds: readonly Kind[], parts: PartsFile): Offer {
  return offerIn(row, viewOf(draft, parts, kinds));
}

export function offerIn(row: DraftRow, view: View): Offer {
  const none: Offer = { state: 'ask', pieces: [], which: 'all', question: 'ROW_WHICH', why: '', total: 0, free: 0, alone: true };
  if (row.use?.as !== 'parts') return none;
  const kind = view.index.byId.get(row.use.kind);
  if (!kind) return none;
  const total = kind.pieces.length;
  const freeAt = freePieces(view, kind, row.key);
  const free = freeAt.length;
  const used = total - free;
  const others = (view.rowsOfKind.get(kind.id) ?? []).filter((key) => key !== row.key);
  const alone = others.length === 0;
  const want = row.want;
  const base = { total, free, alone };
  const pick = (at: readonly number[]): Piece[] => at.map((piece) => kind.pieces[piece] ?? '');
  const blocker = (): string | undefined => {
    for (const indices of kind.partsOf) for (const part of indices) if (view.taken.has(part) && view.taken.get(part) !== row.key) return view.taken.get(part);
    return undefined;
  };
  const sharedWords = (count: number): { why: string; blocker?: string } => {
    const by = blocker();
    const other = by !== undefined ? view.rows.get(by) : undefined;
    const step = by !== undefined ? view.stepOf.get(by) : undefined;
    return { why: words.shared(count, other?.name ?? '', step === undefined || step < 0 ? null : step + 1), ...(by !== undefined ? { blocker: by } : {}) };
  };

  // One of them in the model.
  if (total === 1) {
    if (want !== null && want > 1) return { ...base, state: 'ask', pieces: [], which: 'all', question: 'ROW_QTY_DIFFERS', why: words.qtyDiffers(want, free, used) };
    if (free === 1) return { ...base, state: 'done', pieces: pick(freeAt), which: 'all', question: null, why: '' };
    return { ...base, state: 'ask', pieces: [], which: 'all', question: 'ROW_SHARED', ...sharedWords(1) };
  }
  if (want === null) return { ...base, state: 'ask', pieces: [], which: 'all', question: 'ROW_QTY_MISSING', why: words.qtyMissing(free) };
  if (want > free) {
    if (want > total) return { ...base, state: 'ask', pieces: [], which: 'all', question: 'ROW_QTY_DIFFERS', why: words.qtyDiffers(want, free, used) };
    return { ...base, state: 'ask', pieces: [], which: 'all', question: 'ROW_SHARED', ...sharedWords(want - free) };
  }
  // Every one of them, and no other row names this part.
  if (want === free && alone) return { ...base, state: 'done', pieces: pick(freeAt), which: 'all', question: null, why: '' };

  // A group the model says holds down a part of this same step (or both arrive fitted).
  const myStep = view.stepOf.get(row.key);
  const isFree = new Set(freeAt);
  const candidates: { at: number[]; hostRow: string; fitted: boolean }[] = [];
  if (myStep !== undefined) {
    for (const group of groupsOf(kind, view.parts)) {
      if (group.why !== 'holds' || group.host === null) continue;
      const hostRow = view.taken.get(group.host);
      if (hostRow === undefined || hostRow === row.key || view.stepOf.get(hostRow) !== myStep) continue;
      // Only a whole group is offered: once another row holds some of it, the model no longer says which ones are meant.
      if (group.pieces.every((piece) => isFree.has(piece))) candidates.push({ at: group.pieces, hostRow, fitted: myStep < 0 });
    }
  }
  const exact = candidates.filter((each) => each.at.length === want);
  const hostName = (key: string): string => view.rows.get(key)?.name || 'a part of this step';
  if (exact.length === 1 && exact[0]) {
    const offer = exact[0];
    return { ...base, state: 'offer', pieces: pick(offer.at), which: 'holds', question: 'ROW_WHICH_OFFER', why: words.whichOffer(want, hostName(offer.hostRow), offer.fitted), hostRow: offer.hostRow };
  }
  if (exact.length === 0 && candidates.length === 1 && candidates[0]) {
    const offer = candidates[0];
    // Not when another row of this step asks for exactly that group: it is theirs to be offered.
    const wanted = others.some((key) => {
      const other = view.rows.get(key);
      return other !== undefined && view.stepOf.get(key) === myStep && other.want === offer.at.length && !(other.use?.as === 'parts' && !other.use.offered && other.use.pieces.length > 0);
    });
    if (!wanted) return { ...base, state: 'offer', pieces: pick(offer.at), which: 'holds', question: 'ROW_QTY_DIFFERS', why: words.qtyDiffersHolds(want, offer.at.length, hostName(offer.hostRow)), hostRow: offer.hostRow };
  }
  if (alone) return { ...base, state: 'ask', pieces: [], which: 'all', question: 'ROW_QTY_DIFFERS', why: words.qtyDiffers(want, free, used) };
  return { ...base, state: 'ask', pieces: [], which: 'all', question: 'ROW_WHICH', why: words.which(want, free) };
}

/** The free pieces of a kind, nearest first: box to box from the parts in `around`. */
export function nearestFree(kind: Kind, around: readonly number[], taken: ReadonlySet<number>, parts: PartsFile): { piece: number; mm: number }[] {
  const boxes = around.map((index) => parts.parts[index]?.bbox).filter((box): box is Box3 => box !== undefined);
  const out: { piece: number; mm: number }[] = [];
  kind.partsOf.forEach((indices, piece) => {
    if (indices.some((part) => taken.has(part))) return;
    const box = unionBox(parts, indices);
    if (!box) return;
    const mm = boxes.length === 0 ? 0 : Math.min(...boxes.map((other) => gap(box, other)));
    out.push({ piece, mm });
  });
  return out.sort((a, b) => a.mm - b.mm || a.piece - b.piece);
}
