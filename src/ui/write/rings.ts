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
 *   together) first shrinks, down to RING_SMALLEST, as long as it still holds its piece: a small
 *   ring shows the screw inside it, a pin is a plate that covers it. Only where there is no room
 *   for that is it drawn as a pin: rings that cross are a knot nobody can count, a row of pins can
 *   be told apart and counted.
 * - Marks that stand closer together than a pin is wide (MARK_GROUP_PX) are drawn as ONE mark
 *   with their count beside it: sixteen pins in a heap cannot be counted either. Pieces in plain
 *   sight and pieces behind other parts are never drawn together: they are told apart by shape.
 * - A piece whose middle is covered while enough of it is in sight (`onSpot`) gets a pin on a spot
 *   of it that is in sight: the engine gives that spot as its place.
 * - The pin of a thin piece (a cable) is hollow: a filled plate would cover most of what is in
 *   sight of the very piece it marks.
 * - The plate beside a mark (its number, or how many pieces it stands for) goes to the corner of
 *   its mark that is furthest from every other mark and plate (see plateSpots).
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
/** A ring that would cross another mark shrinks, but never below this (CSS pixels, its radius): a smaller one is no ring to the eye. */
export const RING_SMALLEST = 8;
/** A ring that shrank keeps this far from the next mark, line to line. */
export const RING_CLEAR = 4;
/** A ring that shrank still holds its piece with this much room. */
export const RING_HOLDS = 2;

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
  /** The piece is thin (a cable): its pin is drawn hollow, so that the piece shows through its own mark. */
  thin?: boolean;
}

export interface RingShape {
  kind: 'ring' | 'pin';
  radius: number;
  /** Not drawn: this piece is counted in the one mark of the group it stands in (the first of the group carries it). */
  hidden?: boolean;
  /** This mark stands for so many pieces that stand closer together than a mark is wide; it is drawn at `x`, `y` (their middle). */
  count?: number;
  /** A pin with no plate: a small whole circle with its dot (the pin of a thin piece). */
  hollow?: boolean;
  x?: number;
  y?: number;
}

/** How a ring is drawn for a piece at `spot` when nothing else is near: round it, or as a pin on its middle when it is too big to ring. */
export function ringOf(spot: Pick<RingSpot, 'radius'>): RingShape {
  const pin = spot.radius + RING_GAP > RING_MAX_RADIUS;
  return { kind: pin ? 'pin' : 'ring', radius: pin ? PIN_RADIUS : Math.max(spot.radius + RING_GAP, RING_MIN_RADIUS) };
}

/** A pin for a piece: on its middle, or on the spot the engine names for a piece whose middle is not on it. */
const pinFor = (spot: RingSpot | undefined, radius = PIN_RADIUS): RingShape => ({ kind: 'pin', radius, ...(spot?.pin ? { x: spot.pin.x, y: spot.pin.y } : {}), ...(spot?.thin ? { hollow: true } : {}) });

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
  // A ring that would cross another mark first shrinks, as far as RING_SMALLEST and never so far that it no longer holds its
  // piece (a dashed ring, which stands where its piece is and not round it, may always go that small). Two rings that cross
  // both give way: each takes half the way between them, less RING_CLEAR; beside a mark that does not give way (a pin, the
  // piece on show) a ring takes what that mark leaves. Looked at once, for all of them as they stand.
  const canShrink = (index: number): boolean => seen(index) && index !== shown && drawn[index]?.kind === 'ring' && !drawn[index]?.hidden;
  const radiusOf = (index: number): number => (index === shown ? SHOWN_PIN_RADIUS : (drawn[index]?.radius ?? 0));
  const crowded = spots.map((_, index) => canShrink(index) && others(index).some((other) => apart(index, other) < radiusOf(index) + radiusOf(other)));
  const shrunk = spots.map((spot, index) => {
    const shape = drawn[index];
    if (!shape || !crowded[index]) return null;
    const room = Math.min(...others(index).map((other) => (crowded[other] ? (apart(index, other) - RING_CLEAR) / 2 : apart(index, other) - radiusOf(other) - RING_CLEAR)));
    const least = spot.behind ? RING_SMALLEST : Math.max(RING_SMALLEST, spot.radius + RING_HOLDS);
    const next = Math.min(shape.radius, Math.floor(room));
    return next >= least ? next : null;
  });
  shrunk.forEach((radius, index) => {
    const shape = drawn[index];
    if (shape && radius !== null) drawn[index] = { ...shape, radius };
  });
  // A ring that still crosses another mark becomes a pin. Looked at for all of them as they stand now, then done: two rings that cross are both pins.
  // (Against the piece on show it is asked for the smallest mark that one can have: its ring then takes the room that is left.)
  const crossing = drawn.map((shape, index) => seen(index) && index !== shown && shape.kind === 'ring' && others(index).some((other) => apart(index, other) < shape.radius + (other === shown ? SHOWN_PIN_RADIUS : (drawn[other]?.radius ?? 0))));
  crossing.forEach((crosses, index) => {
    // (A piece that is behind another part keeps its mark where the piece is.)
    if (crosses) drawn[index] = spots[index]?.behind ? { kind: 'pin', radius: PIN_RADIUS } : pinFor(spots[index]);
  });
  // (A ring that shrank for a neighbour which then became a pin has more room than it took: it is left small. It crosses nothing.)
  // The piece on show: a ring big enough to stand out, as long as it holds and crosses no other mark.
  if (shown >= 0 && seen(shown)) {
    const own = drawn[shown];
    const wanted = Math.max(own?.kind === 'ring' ? own.radius : 0, SHOWN_RING_LEAST);
    const room = Math.min(Infinity, ...others(shown).map((other) => apart(shown, other) - (drawn[other]?.radius ?? 0) - SHOWN_CLEAR));
    drawn[shown] = room >= wanted ? { kind: 'ring', radius: wanted } : room >= SHOWN_RING_SMALLEST ? { kind: 'ring', radius: Math.floor(room) } : spots[shown]?.behind ? { kind: 'pin', radius: SHOWN_PIN_RADIUS } : pinFor(spots[shown], SHOWN_PIN_RADIUS);
  }
  return drawn;
}

/** A plate that wants a place: the mark it belongs to (its place in the list of marks) and how big it is drawn (CSS pixels). */
export interface PlateAsk {
  mark: number;
  width: number;
  height: number;
}

/** A plate keeps this far from the circle of its own mark. */
export const PLATE_GAP = 2;

/**
 * Where the plates beside the marks go: for each, its top left corner (CSS pixels), in the order
 * asked. A plate stands at one of the four corners of its own mark: the one that is furthest from
 * every other mark and from the plates placed before it, so that it lies over no neighbour and it
 * is plain which mark it belongs to. Up and to the right wins ties (where a lone mark has always
 * had its number). `marks`: every mark that is drawn (null for none); `area`: the size of the
 * picture, which no plate leaves when another corner is inside it.
 */
export function plateSpots(marks: readonly ({ x: number; y: number; radius: number } | null)[], asks: readonly PlateAsk[], area?: { width: number; height: number }): { x: number; y: number }[] {
  const placed: { left: number; top: number; right: number; bottom: number }[] = [];
  const toBox = (box: { left: number; top: number; right: number; bottom: number }, x: number, y: number): number => Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom));
  return asks.map((ask) => {
    const mine = marks[ask.mark];
    if (!mine) return { x: 0, y: 0 };
    const out = mine.radius * Math.SQRT1_2 + PLATE_GAP;
    const corners = [
      { left: mine.x + out, top: mine.y - out - ask.height },
      { left: mine.x - out - ask.width, top: mine.y - out - ask.height },
      { left: mine.x + out, top: mine.y + out },
      { left: mine.x - out - ask.width, top: mine.y + out },
    ].map((corner) => ({ ...corner, right: corner.left + ask.width, bottom: corner.top + ask.height }));
    let best = corners[0];
    let bestRoom = -Infinity;
    for (const corner of corners) {
      let room = Infinity;
      marks.forEach((other, index) => {
        if (other && index !== ask.mark) room = Math.min(room, toBox(corner, other.x, other.y) - other.radius);
      });
      for (const plate of placed) room = Math.min(room, Math.max(plate.left - corner.right, corner.left - plate.right, plate.top - corner.bottom, corner.top - plate.bottom));
      // (More room than a plate is wide is all the same: the corner that comes first then wins.)
      room = Math.min(room, 40);
      if (area && (corner.left < 0 || corner.top < 0 || corner.right > area.width || corner.bottom > area.height)) room -= 1000;
      if (room > bestRoom + 0.5) {
        bestRoom = room;
        best = corner;
      }
    }
    if (!best) return { x: 0, y: 0 };
    placed.push(best);
    return { x: best.left, y: best.top };
  });
}
