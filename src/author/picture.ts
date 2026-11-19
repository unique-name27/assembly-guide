/**
 * The one thing the writing screens call to point at parts in the 3D picture.
 *
 *   mark(ids, what)   says which parts are meant, without moving the camera
 *   show(ids, what)   marks them and brings them into view
 *   frame(ids)        brings parts into view without changing what is marked; with a piece named as
 *                     the one on show (Previous part / Next part) the camera only moves when that
 *                     piece is not in sight from where the row is held
 *   one(id)           brings one part into view (an engine that cannot mark a whole set)
 *   wide()            goes back to the whole model (a card with nothing to mark)
 *
 * The engine marks the whole set (`markParts`) and frames it (`frameParts`). With an engine that
 * cannot (an older one, or a test's stand-in), the fallback is the selection: `mark` only records
 * what was asked for, and `show`, `frame` and `one` select one part, which rings and frames it.
 *
 * Parts are counted the way the author's file counts them: by pieces (`options.pieces`: the part
 * ids of each piece). "8 x GPU module" is 8 parts and 8 rings, one round each ready-built piece,
 * although the model holds more parts inside them. Without `pieces` every id is a piece of its own.
 *
 * Nothing is told by colour alone: `words` is the sentence the page shows for what is marked
 * ("16 parts marked: Memory module. The first: rear left, at the top."), and the page rings each
 * of the first RINGS_MOST marked pieces. A piece whose middle is behind another part, as the
 * camera sees it, is told by the engine (the event `markSpots`): its mark is drawn dashed, and
 * the sentence says how many there are, and when the parts in front of them are drawn faint. One
 * piece can be the one "on show" (Previous part, Next part): its mark is drawn heavier and
 * carries its number, and the sentence says which it is. Nothing here runs per frame.
 */
import { signal, type ReadonlySignal } from '@preact/signals';

/** A ring is drawn on this many marked pieces at most (the engine's own limit). */
export const RINGS_MOST = 24;

/** The little of the engine that is used; the marking calls are optional. */
export interface PictureEngine {
  selectPart(id: string | null): void;
  selected(): string | null;
  markParts?(ids: readonly string[] | null, pieces?: readonly (readonly string[])[]): void;
  marked?(): string[];
  frameParts?(ids: readonly string[], pieces?: readonly (readonly string[])[], focus?: number, faint?: boolean): void;
  /**
   * Tells where the marked pieces are on the picture (`spot`, in CSS pixels; `pin`, where the pin of
   * a piece whose middle is not on it stands), which of them are behind another part, and for which
   * of those the parts in front are drawn faint; only `markSpots` is listened to.
   */
  on?(type: 'markSpots', listener: (spots: readonly { id: string; behind: boolean; faint?: boolean; spot?: { x: number; visible: boolean }; pin?: { x: number } }[]) => void): () => void;
  /** `keepView`: a named view the whole model is already held in stays that view (see the engine). */
  frameAll?(keepView?: boolean): void;
  takeClicks?(taker: ((id: string) => boolean) | null): void;
}

export interface MarkOptions {
  /** What the parts are, in the author's or the CAD file's words: "Memory module". */
  what?: string;
  /** The parts are in a set order: the rings carry their numbers, 1 for the first piece. */
  numbered?: boolean;
  /** The part ids of each piece, in order: one ring goes round each. Left out: every id is a piece. */
  pieces?: readonly (readonly string[])[];
  /** The parts are not the row's yet: they are what the row is asked about, and the sentence says so. */
  asked?: boolean;
  /** Which of the pieces is the one on show (counted from 0): its mark is heavier and carries its number. Left out: none. */
  shown?: number;
}

/** What the sentence about the marked parts is made from. */
export interface MarkFacts {
  /** How many pieces are marked. */
  count: number;
  /** The id of the first part of the first piece. */
  first: string;
  what: string | null;
  asked: boolean;
  /** How many of the pieces that carry a mark are behind another part, as the camera sees them now. */
  behind: number;
  /** How many dashed marks the page draws for those (pieces that stand close together share one mark, with their count); null when the page has not said. */
  behindMarks: number | null;
  /** The piece on show carries a mark although it is not among the first RINGS_MOST. */
  shownBeyond: boolean;
  /** The parts in front of the pieces that are behind are drawn faint. */
  faint: boolean;
  /** The piece on show: the id of its first part and its number (counted from 1); null when none is. */
  shown: { id: string; number: number } | null;
  /** The id of the first part of every piece, in order. */
  heads: readonly string[];
  /**
   * Where each piece that carries a mark and is in the picture stands across it, as the camera sees
   * it now (CSS pixels from the left), by the id of its first part. The machine's left can be the
   * picture's right (a picture taken from the rear): the sentence about the piece on show says so.
   */
  across: ReadonlyMap<string, number>;
}

export interface Picture {
  mark(ids: readonly string[], options?: MarkOptions): void;
  show(ids: readonly string[], options?: MarkOptions): void;
  /**
   * Brings these parts into view; what is marked stays as it is. `pieces`: the part ids of each piece, so that the side is taken from which most pieces are in sight.
   * `focus`: the piece on show, by its place in `pieces`: while it is in sight from where the row is held, the camera stays.
   * `faint` false: the parts in front of pieces that stay behind are not drawn faint (a whole card's parts; faint parts are for the row the author is on).
   */
  frame(ids: readonly string[], pieces?: readonly (readonly string[])[], focus?: number, faint?: boolean): void;
  one(id: string): void;
  /** Back to the whole model, as it stands now. */
  wide(): void;
  /** True from when the camera was last sent to parts (show, frame, one) until it is sent back to the whole model (wide). */
  holding(): boolean;
  clear(): void;
  /** The part ids marked now. */
  marked(): string[];
  /** How many pieces are marked now (what the sentence counts, and what gets a ring). */
  pieces(): number;
  /**
   * While a taker is set, a pointer press on a part is handed to it and selects nothing (null puts
   * things back). Only ever an extra: every list this serves does the same by keyboard.
   */
  takeClicks(taker: ((id: string) => boolean) | null): void;
  /** True when the engine marks the whole set; false while one part at a time is selected. */
  readonly whole: boolean;
  /** What is marked, as the sentence the page shows; empty when nothing is. */
  readonly words: ReadonlySignal<string>;
  /** The number each ring carries (by the id of the piece's first part), when the marked pieces are in a set order; empty otherwise. */
  readonly numbers: ReadonlySignal<ReadonlyMap<string, number>>;
  /** The piece on show, by the id of its first part, and its number (counted from 1); null when none is. */
  readonly shown: ReadonlySignal<{ id: string; number: number } | null>;
  /** How many of the pieces that carry a mark are behind another part, as the camera sees them now. */
  behind(): number;
  /** True while the parts in front of the marked pieces that are behind are drawn faint. */
  faint(): boolean;
  /** Where each piece that carries a mark stands across the picture as the engine last said (see MarkFacts.across). */
  across(): ReadonlyMap<string, number>;
  /**
   * The page says how many dashed marks it has drawn for the pieces that are behind other parts
   * (it draws pieces that stand closer together than a mark is wide as one mark with their count).
   * The sentence then counts the marks as they are drawn.
   */
  drawn(behindMarks: number): void;
}

/** `describe` makes the sentence for what is marked. */
export function createPicture(engine: PictureEngine, describe: (facts: MarkFacts) => string = () => ''): Picture {
  let asked: string[] = [];
  let count = 0;
  const whole = typeof engine.markParts === 'function' && typeof engine.frameParts === 'function';
  const words = signal('');
  const numbers = signal<ReadonlyMap<string, number>>(new Map());
  const shown = signal<{ id: string; number: number } | null>(null);
  const none: ReadonlyMap<string, number> = new Map();
  /** The pieces the engine last said are behind another part, by the id of their first part. */
  let behindIds = new Set<string>();
  /** The parts in front of those are drawn faint. */
  let faintNow = false;
  /** What is marked now: the pieces that carry a mark (by the id of their first part), and the rest of what the sentence is made from. */
  let now: { ringed: string[]; facts: Omit<MarkFacts, 'behind' | 'faint' | 'behindMarks' | 'across'> } | null = null;
  /** Where the engine last said each marked piece is across the picture (see MarkFacts.across). */
  let acrossNow: ReadonlyMap<string, number> = new Map();
  /** The pieces in sight in the order they stand from the left of the picture: the sentence is made again only when it changes. */
  let orderNow = '';
  /** The camera was last sent to parts, and has not been sent back to the whole model since. */
  let onParts = false;
  /** How many dashed marks the page last drew (see drawn); null until it says. */
  let dashedMarks: number | null = null;
  const behindNow = (): number => (now ? now.ringed.reduce((sum, id) => sum + (behindIds.has(id) ? 1 : 0), 0) : 0);
  const say = () => {
    const held = now;
    words.value = held ? describe({ ...held.facts, behind: behindNow(), behindMarks: dashedMarks, faint: faintNow && behindNow() > 0, across: acrossNow }) : '';
  };
  /** The pieces handed to the engine: the first RINGS_MOST get a mark, so a piece on show that comes later takes the last of those places. */
  const ringedPieces = (pieces: readonly (readonly string[])[], at: number | undefined): readonly (readonly string[])[] => {
    const one = at === undefined ? undefined : pieces[at];
    return at === undefined || at < RINGS_MOST || !one ? pieces : [...pieces.slice(0, RINGS_MOST - 1), one, ...pieces.slice(RINGS_MOST - 1).filter((piece) => piece !== one)];
  };
  const note = (ids: readonly string[], options: MarkOptions | undefined) => {
    asked = [...ids];
    // The first part of each piece stands for the piece: its ring carries that id.
    const heads = options?.pieces ? options.pieces.map((piece) => piece[0] ?? '').filter((id) => id !== '') : ids;
    count = ids.length > 0 ? heads.length : 0;
    const at = options?.shown !== undefined && options.shown >= 0 && options.shown < heads.length ? options.shown : undefined;
    const ringed = (options?.pieces ? ringedPieces(options.pieces, at).map((piece) => piece[0] ?? '').filter((id) => id !== '') : [...ids]).slice(0, RINGS_MOST);
    const head = at === undefined ? undefined : heads[at];
    now =
      ids.length > 0
        ? { ringed, facts: { count, first: heads[0] ?? ids[0] ?? '', what: options?.what?.trim() || null, asked: options?.asked === true, shownBeyond: at !== undefined && at >= RINGS_MOST, shown: head !== undefined && at !== undefined ? { id: head, number: at + 1 } : null, heads: [...heads] } }
        : null;
    say();
    numbers.value = options?.numbered && heads.length > 1 ? new Map(heads.map((id, index) => [id, index + 1])) : none;
    const was = shown.peek();
    if (head === undefined || at === undefined) {
      if (was !== null) shown.value = null;
    } else if (was?.id !== head || was.number !== at + 1) shown.value = { id: head, number: at + 1 };
  };
  const markAll = (ids: readonly string[], options: MarkOptions | undefined) => {
    if (ids.length === 0) engine.markParts?.(null);
    else if (options?.pieces) engine.markParts?.(ids, ringedPieces(options.pieces, options.shown));
    else engine.markParts?.(ids);
  };
  // The engine says which of the marked pieces are behind another part (when the marks change, and
  // when the picture comes to rest from another side): the sentence then says how many.
  // And where they stand across the picture: when the camera has come round to the other side, the
  // piece the sentence calls "the left one" (the machine's left) is drawn on the right, and the
  // sentence says so. It is made again only when the order from the left changes, not as the view moves.
  engine.on?.('markSpots', (spots) => {
    const next = new Set(spots.filter((each) => each.behind).map((each) => each.id));
    const faint = spots.some((each) => each.behind && each.faint === true);
    const across = new Map<string, number>();
    for (const each of spots) if (each.spot?.visible) across.set(each.id, each.pin?.x ?? each.spot.x);
    const order = [...across].sort((a, b) => a[1] - b[1]).map(([id]) => id).join('\n');
    acrossNow = across;
    if (order === orderNow && faint === faintNow && next.size === behindIds.size && [...next].every((id) => behindIds.has(id))) return;
    orderNow = order;
    behindIds = next;
    faintNow = faint;
    say();
  });
  const selectFirst = (ids: readonly string[]) => {
    const first = ids[0];
    // (The same part again is not selected again: the camera is already on it.)
    if (first === undefined) engine.selectPart(null);
    else if (engine.selected() !== first) engine.selectPart(first);
  };
  return {
    whole,
    words,
    numbers,
    shown,
    behind: behindNow,
    across: () => acrossNow,
    faint: () => faintNow && behindNow() > 0,
    drawn(behindMarks) {
      const next = Number.isFinite(behindMarks) && behindMarks >= 0 ? Math.round(behindMarks) : null;
      if (next === dashedMarks) return;
      dashedMarks = next;
      say();
    },
    mark(ids, options) {
      note(ids, options);
      if (whole) markAll(ids, options);
    },
    show(ids, options) {
      note(ids, options);
      if (ids.length > 0) onParts = true;
      if (whole) {
        markAll(ids, options);
        if (ids.length > 0) engine.frameParts?.(ids, options?.pieces);
        return;
      }
      selectFirst(ids);
    },
    frame(ids, pieces, focus, faint) {
      if (ids.length === 0) return;
      onParts = true;
      if (!whole) selectFirst(ids);
      else if (faint === false) engine.frameParts?.(ids, pieces, focus, false);
      else if (focus === undefined) engine.frameParts?.(ids, pieces);
      else engine.frameParts?.(ids, pieces, focus);
    },
    one(id) {
      onParts = true;
      if (whole) {
        engine.frameParts?.([id]);
        return;
      }
      if (engine.selected() !== id) engine.selectPart(id);
    },
    wide() {
      // (The view the whole model is held in is kept: the author's own side is taken from it when the camera next goes to marked parts.)
      onParts = false;
      engine.frameAll?.(true);
    },
    holding: () => onParts,
    clear() {
      note([], undefined);
      if (whole) engine.markParts?.(null);
      else if (engine.selected() !== null) engine.selectPart(null);
    },
    takeClicks(taker) {
      engine.takeClicks?.(taker);
    },
    marked: () => (whole ? (engine.marked?.() ?? [...asked]) : [...asked]),
    pieces: () => count,
  };
}
