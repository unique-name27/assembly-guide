/**
 * Which side the camera takes when it goes to marked pieces of "Write the steps" (frameParts in
 * engine.ts): for "Show in the picture", for "Previous part" and "Next part", and on arriving at
 * a card. ONE rule for all of them.
 *
 * The viewer counts, for the author's own side and for a fixed set of others (see markSides in
 * framing.ts), how many of the pieces are in plain sight from there (`plain`: the very count the
 * marks are then drawn by) and what share of the free area is filled by parts that stand in front
 * of all of them (`front`, 0 to 1). This picks one. Plain numbers in, a place in the list out;
 * worked out once per call, never per frame.
 */

/** What was counted from one side. */
export interface SideSeen {
  /** How many of the pieces are in plain sight. */
  plain: number;
  /** The share of the free area in which the first thing seen stands in front of everything that is marked. */
  front: number;
  /** For one piece alone: the share of its surface that is in sight (0 to 1). Whether one piece is in sight or not says too little about a board with a cover over half of it. */
  seen?: number;
  /** Whether the piece on show (Previous part, Next part) is in plain sight; left out when no piece is on show. */
  focus?: boolean;
  /**
   * For two pieces: how many of them have their own middle in sight, a marked neighbour in front
   * of it counting as in front (0 to 2). Two parts seen one behind the other are both "in plain
   * sight", and read as one part with two marks.
   */
  middles?: number;
  /** For two pieces: how far apart their two marks stand on the picture (CSS pixels). */
  apart?: number;
}

/** From this share on, what stands in front fills the picture and the camera stands further back: 7 of the 24 spots that are asked. */
export const FRONT_FILLED = 7 / 24;
/**
 * With more than this share still filled by what stands in front (9 of the 24 spots), after standing back or where
 * standing back is refused, another side that shows as many of the pieces and is clearly less filled is taken.
 */
export const FRONT_MUCH = 9 / 24;
/** Two marks nearer to each other than this (CSS pixels) read as two marks on one part. */
export const MARKS_APART = 40;
/** Of two sides that show both of two pieces, the one whose marks stand this many times further apart is clearly better. */
export const APART_BETTER = 1.5;

/** Of two other sides that show as many pieces, the later one is only taken for this much less in front. */
export const FRONT_BETTER = 0.1;
/** One piece seen along at least this share of the lines of sight to it is in plain view. */
export const SEEN_PLAINLY = 0.85;
/** One piece: another side is only taken instead of the author's own when this much more of the piece is seen from it. */
export const SEEN_BETTER = 0.15;
/** Two sides that show the same share of one piece to within this count as equally good. */
export const SEEN_SAME = 0.04;

/** True when what stands in front fills the picture (see FRONT_FILLED; a hair of slack for the division). */
export function frontFills(front: number): boolean {
  return front >= FRONT_FILLED - 1e-9;
}

/**
 * True when the first side (the author's own) needs no second look: every piece is in plain sight, the piece on show among
 * them, and one piece alone is seen nearly whole. Of two pieces both middles are in sight and their marks stand apart.
 */
export function sideIsFine(own: SideSeen, total: number): boolean {
  if (!(own.plain >= total && own.focus !== false && (own.seen === undefined || own.seen >= SEEN_PLAINLY))) return false;
  if (own.middles !== undefined && own.middles < Math.min(total, 2)) return false;
  return own.apart === undefined || own.apart >= MARKS_APART;
}

/**
 * The place in `tried` to take. The first is the author's own side.
 *
 * - The piece on show comes first: a side from which it is in plain sight beats one from which it is not.
 * - Then the side with the most pieces in plain sight. One more piece is enough, whether few or
 *   most of them are in sight from the author's own side.
 * - The author's own side wins ties. For one piece alone a tie is broken by how much of the piece
 *   is seen: another side is taken when it shows clearly more of it.
 * - Of two other sides that tie, the one that shows more of one piece, then the one with clearly
 *   less standing in front; of equals, the one that comes first in the list.
 * - Two pieces: of sides that show both, the one from which more of their own middles are in
 *   sight; then, when their marks stand close together from the side held, one from which they
 *   stand clearly further apart. (Two parts seen one behind the other read as one.)
 */
export function chooseMarkSide(tried: readonly SideSeen[], total: number): number {
  void total;
  let best = 0;
  for (let at = 1; at < tried.length; at++) {
    const each = tried[at];
    const now = tried[best];
    if (!each || !now) continue;
    if ((each.focus === false) !== (now.focus === false)) {
      if (now.focus === false) best = at;
      continue;
    }
    if (each.plain !== now.plain) {
      if (each.plain > now.plain) best = at;
      continue;
    }
    // Two pieces: more of their own middles in sight; then marks that stand clearly further apart.
    if (each.middles !== undefined && now.middles !== undefined && each.middles !== now.middles) {
      if (each.middles > now.middles) best = at;
      continue;
    }
    if (each.apart !== undefined && now.apart !== undefined) {
      const crowded = now.apart < MARKS_APART;
      if (crowded && each.apart >= now.apart * APART_BETTER) {
        best = at;
        continue;
      }
      // (A side from which the marks stand closer together than from the one held is never taken for another reason.)
      if (each.apart < MARKS_APART && each.apart < now.apart) continue;
    }
    const more = (each.seen ?? 0) - (now.seen ?? 0);
    if (best === 0) {
      // Against the author's own side: only for clearly more of one piece that is not seen plainly from there.
      if (each.seen !== undefined && now.seen !== undefined && now.seen < SEEN_PLAINLY && more >= SEEN_BETTER) best = at;
    } else if (more > SEEN_SAME) best = at;
    else if (more >= -SEEN_SAME && each.front <= now.front - FRONT_BETTER) best = at;
  }
  return best;
}

/** One place to stand further back, and what is seen from there. */
export interface StandSeen {
  /** How many times further back than the closest place allowed. */
  back: number;
  plain: number;
  front: number;
}

/**
 * How far back the camera stands when what is in front of the marked pieces fills the picture.
 * `closest` is what is seen from the closest place allowed, `further` the places tried behind it,
 * nearest first. The first from which the picture is no longer filled is taken, or the one from
 * which it is filled least when that is clearly less; never one from which fewer pieces are in
 * plain sight than from the closest place (the count the side was chosen by is the count the
 * marks are drawn by). Gives the `back` to take: 1 for the closest place.
 */
export function chooseStand(closest: Omit<StandSeen, 'back'>, further: readonly StandSeen[]): number {
  if (!frontFills(closest.front)) return 1;
  let least = closest.front;
  let stand = 1;
  for (const each of further) {
    if (each.plain < closest.plain) continue;
    if (each.front < least) {
      least = each.front;
      stand = each.back;
    }
    if (!frontFills(each.front)) break;
  }
  return stand !== 1 && (!frontFills(least) || least <= closest.front - FRONT_BETTER) ? stand : 1;
}
