/**
 * How the marks on the marked pieces of "Write the steps" are drawn. Plain numbers in and out, in
 * CSS pixels: where each piece is on the canvas and the circle that holds it.
 *
 * One piece on its own gets a ring round it, or a pin on its middle when it is too big to ring
 * (the rule of the ring on a selected part). Among several marks:
 *
 * - A ring is kept small (MARK_RING_MOST): a wide ring round a long or a flat piece holds mostly
 *   other parts, and reads as a mark on those. Such a piece gets a pin.
 * - A ring that would cross another mark (their middles are nearer than their two radii
 *   together) is drawn as a pin: rings that cross are a knot nobody can count, a row of pins can
 *   be told apart and counted.
 * - Marks that stand closer together than a pin is wide (MARK_GROUP_PX) are drawn as ONE mark
 *   with their count beside it: sixteen pins in a heap cannot be counted either. Pieces in plain
 *   sight and pieces behind other parts are never drawn together: they are told apart by shape.
 * - A piece whose middle is covered while enough of it is in sight (`onSpot`) gets a pin on a spot
 *   of it that is in sight: the engine gives that spot as its place.
 * - A piece that is behind another part (`behind`) gets a small ring where it is, or a pin when
 *   that ring would cross another mark; the page draws it dashed and hollow. A ring round its
 *   whole outline would be drawn on the part in front.
 * - The one piece that is "on show" (`shown`, by its place in the list) is drawn heavier by the
 *   page, with its number beside it. It gets a ring big enough to stand out, as long as that ring
 *   holds and crosses no other mark; among close neighbours the ring shrinks, and where there is
 *   no room for a ring it is a bigger pin.
 */
import { PIN_RADIUS, RING_GAP, RING_MAX_RADIUS, RING_MIN_RADIUS } from '../marker';

/** Among the marks of "Write the steps" a ring is never wider than this (CSS pixels, its radius): a wider one holds mostly other parts. */
export const MARK_RING_MOST = 48;
/** The ring of the piece on show is this big when it has the room, so that it stands out among pins... */
export const SHOWN_RING_LEAST = 18;
/** ...and never smaller than this: with less room it is a pin of SHOWN_PIN_RADIUS. */
export const SHOWN_RING_SMALLEST = 12;
export const SHOWN_PIN_RADIUS = 11;
/** The mark of the piece on show keeps this far from the next mark. */
export const SHOWN_CLEAR = 2;
/** Marks whose middles are nearer than this are drawn as one mark with their count. */
export const MARK_GROUP_PX = 12;
/** The one mark of such a group: a pin this big. */
export const GROUP_PIN_RADIUS = 11;

export interface RingSpot {
  x: number;
  y: number;
  radius: number;
  visible: boolean;
  /** The middle of the piece is behind another part as the camera sees it. */
  behind?: boolean;
  /** The place given is a spot of the piece that is in sight, not its middle (which is covered): the mark is a pin there. */
  onSpot?: boolean;
  /** The middle of the piece is not on the piece (a cable, a bracket): when its mark is a pin, the pin stands here, on a spot of the piece that is in sight. */
  pin?: { x: number; y: number };
}

export interface RingShape {
  kind: 'ring' | 'pin';
  radius: number;
  /** Not drawn: this piece is counted in the one mark of the group it stands in (the first of the group carries it). */
  hidden?: boolean;
  /** This mark stands for so many pieces that stand closer together than a mark is wide; it is drawn at `x`, `y` (their middle). */
  count?: number;
  x?: number;
  y?: number;
}

/** How a ring is drawn for a piece at `spot` when nothing else is near: round it, or as a pin on its middle when it is too big to ring. */
export function ringOf(spot: Pick<RingSpot, 'radius'>): RingShape {
  const pin = spot.radius + RING_GAP > RING_MAX_RADIUS;
  return { kind: pin ? 'pin' : 'ring', radius: pin ? PIN_RADIUS : Math.max(spot.radius + RING_GAP, RING_MIN_RADIUS) };
}

/** A pin for a piece: on its middle, or on the spot the engine names for a piece whose middle is not on it. */
const pinFor = (spot: RingSpot | undefined, radius = PIN_RADIUS): RingShape => ({ kind: 'pin', radius, ...(spot?.pin ? { x: spot.pin.x, y: spot.pin.y } : {}) });

/**
 * How the marks of all the marked pieces are drawn together, one for each spot, in the same order
 * (see the head of this file for the rules). At most a few dozen spots are ever given (the engine
 * marks 24 pieces at most), so every pair is looked at.
 */
export function ringsOf(spots: readonly RingSpot[], shown = -1): RingShape[] {
  const alone = spots.map(ringOf);
  const seen = (index: number): boolean => spots[index]?.visible === true;
  // Each on its own first: behind another part, a small ring where the piece is; on a spot, a pin; too wide a ring, a pin.
  const drawn: RingShape[] = alone.map((shape, index) => {
    const spot = spots[index];
    if (!spot || !spot.visible) return shape;
    if (spot.behind) return { kind: 'ring', radius: RING_MIN_RADIUS };
    if (spot.onSpot || shape.kind === 'pin') return pinFor(spot);
    return shape.radius > MARK_RING_MOST ? pinFor(spot) : shape;
  });
  // Marks that stand closer together than a pin is wide: one mark for the group, with its count. The piece on show keeps its own.
  const groupOf = spots.map((_, index) => index);
  const find = (index: number): number => {
    let at = index;
    while ((groupOf[at] ?? at) !== at) at = groupOf[at] ?? at;
    return at;
  };
  for (let a = 0; a < spots.length; a++) {
    const one = spots[a];
    if (!one || !seen(a) || a === shown) continue;
    for (let b = a + 1; b < spots.length; b++) {
      const other = spots[b];
      if (!other || !seen(b) || b === shown || !!other.behind !== !!one.behind) continue;
      if (Math.hypot(other.x - one.x, other.y - one.y) < MARK_GROUP_PX) groupOf[Math.max(find(a), find(b))] = Math.min(find(a), find(b));
    }
  }
  const members = new Map<number, number[]>();
  spots.forEach((_, index) => {
    if (!seen(index) || index === shown) return;
    const lead = find(index);
    members.set(lead, [...(members.get(lead) ?? []), index]);
  });
  for (const [lead, group] of members) {
    if (group.length < 2) continue;
    const x = group.reduce((sum, index) => sum + (spots[index]?.x ?? 0), 0) / group.length;
    const y = group.reduce((sum, index) => sum + (spots[index]?.y ?? 0), 0) / group.length;
    for (const index of group) drawn[index] = { kind: 'pin', radius: 0, hidden: true };
    drawn[lead] = { kind: 'pin', radius: GROUP_PIN_RADIUS, count: group.length, x, y };
  }
  const placeOf = (index: number): { x: number; y: number } => ({ x: drawn[index]?.x ?? spots[index]?.x ?? 0, y: drawn[index]?.y ?? spots[index]?.y ?? 0 });
  const apart = (a: number, b: number): number => Math.hypot(placeOf(a).x - placeOf(b).x, placeOf(a).y - placeOf(b).y);
  const others = (index: number): number[] => spots.map((_, other) => other).filter((other) => other !== index && seen(other) && !drawn[other]?.hidden);
  // A ring that would cross another mark becomes a pin. Looked at for all of them as they stand now, then done: two rings that cross are both pins.
  // (Against the piece on show it is asked for the smallest mark that one can have: its ring then takes the room that is left.)
  const crossing = drawn.map((shape, index) => seen(index) && index !== shown && shape.kind === 'ring' && others(index).some((other) => apart(index, other) < shape.radius + (other === shown ? SHOWN_PIN_RADIUS : (drawn[other]?.radius ?? 0))));
  crossing.forEach((crosses, index) => {
    // (A piece that is behind another part keeps its mark where the piece is.)
    if (crosses) drawn[index] = spots[index]?.behind ? { kind: 'pin', radius: PIN_RADIUS } : pinFor(spots[index]);
  });
  // The piece on show: a ring big enough to stand out, as long as it holds and crosses no other mark.
  if (shown >= 0 && seen(shown)) {
    const own = drawn[shown];
    const wanted = Math.max(own?.kind === 'ring' ? own.radius : 0, SHOWN_RING_LEAST);
    const room = Math.min(Infinity, ...others(shown).map((other) => apart(shown, other) - (drawn[other]?.radius ?? 0) - SHOWN_CLEAR));
    drawn[shown] = room >= wanted ? { kind: 'ring', radius: wanted } : room >= SHOWN_RING_SMALLEST ? { kind: 'ring', radius: Math.floor(room) } : spots[shown]?.behind ? { kind: 'pin', radius: SHOWN_PIN_RADIUS } : pinFor(spots[shown], SHOWN_PIN_RADIUS);
  }
  return drawn;
}
