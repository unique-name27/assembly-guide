/**
 * The arithmetic behind "how far away should the camera be": plain numbers in, plain numbers out,
 * so it can be checked without a browser. Sizes are in model units (millimetres), spans in CSS
 * pixels, and the field of view is the camera's vertical angle in degrees.
 */

/** How many pixels across something `size` wide is drawn, seen square-on from `distance` away. */
export function spanAtDistance(size: number, distance: number, fovDeg: number, viewHeightPx: number): number {
  if (!(distance > 0)) return Infinity;
  return (size * viewHeightPx) / (2 * distance * Math.tan((fovDeg * Math.PI) / 360));
}

/** The distance from which something `size` wide is drawn `spanPx` pixels across. Infinity when that cannot be worked out. */
export function distanceForSpan(size: number, spanPx: number, fovDeg: number, viewHeightPx: number): number {
  if (!(size > 0) || !(spanPx > 0) || !(viewHeightPx > 0)) return Infinity;
  return (size * viewHeightPx) / (2 * spanPx * Math.tan((fovDeg * Math.PI) / 360));
}

/**
 * The span to aim for on this screen: the wanted number of pixels, but never more than a share of
 * the free area's short side, so a small phone screen is not filled by one screw and there is
 * always about twice as much of the surroundings as of the part across the view.
 */
export function spanTarget(wantedPx: number, freeWidthPx: number, freeHeightPx: number, share = 0.35): number {
  const shortSide = Math.min(freeWidthPx, freeHeightPx);
  return shortSide > 0 ? Math.min(wantedPx, shortSide * share) : wantedPx;
}

/**
 * Where to put the camera for a selected part, given three candidate distances:
 *   contextDistance  shows the part with a good share of the model around it
 *   spanDistance     draws the part itself at a comfortable size; work it out from the part's
 *                    real width as the camera sees it, not from the corner-to-corner length of
 *                    its box, which is about half as big again for a small round part
 *   roomDistance     the closest that still leaves room around the part
 * Context wins for ordinary parts. A small part would be a speck at that distance, so the camera
 * moves in until the part is a comfortable size, but never closer than its room allows.
 */
export function selectionDistance(roomDistance: number, contextDistance: number, spanDistance: number): number {
  return Math.max(roomDistance, Math.min(contextDistance, spanDistance));
}

/**
 * The part of the picture things must stay inside, in the camera's own coordinates: -1 is the left
 * or bottom edge of the canvas, 1 the right or top edge.
 */
export interface FitWindow {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/**
 * How a perspective camera maps what it sees onto the picture: the four numbers of its projection
 * that matter here. `scaleX` and `scaleY` are elements 0 and 5 of the projection matrix; `shiftX`
 * and `shiftY` are elements 8 and 9 (not zero when the picture is pushed aside to clear a panel).
 */
export interface FitLens {
  scaleX: number;
  scaleY: number;
  shiftX: number;
  shiftY: number;
}

/**
 * The smallest distance between the camera and the point it looks at from which every point lands
 * inside the window. It is worked out exactly, in one pass over the points: each point, for each
 * edge of the window, needs the camera at least so far back, and the answer is the largest of
 * those. So it is cheap enough to run on every frame of a blow-up, however many parts there are.
 *
 * `points` holds three numbers per point, `count` points in all: how far the point is from the
 * point the camera looks at, measured to the camera's right, upwards, and towards the camera.
 *
 * Returns null when the window does not hold the spot the camera looks at (nothing can be fitted
 * round a spot that is itself out of bounds).
 */
export function fitDistanceFor(points: ArrayLike<number>, count: number, lens: FitLens, window: FitWindow): number | null {
  // The camera looks straight at its target, which is drawn at (-shiftX, -shiftY).
  const left = window.minX + lens.shiftX;
  const right = window.maxX + lens.shiftX;
  const bottom = window.minY + lens.shiftY;
  const top = window.maxY + lens.shiftY;
  if (!(left < 0 && right > 0 && bottom < 0 && top > 0)) return null;
  let need = 0;
  for (let index = 0; index < count; index++) {
    const across = (points[index * 3] ?? 0) * lens.scaleX;
    const upward = (points[index * 3 + 1] ?? 0) * lens.scaleY;
    // A point `depth` in front of the camera is drawn at across / depth, so it is inside the window from this depth on.
    const sideways = across >= 0 ? across / right : across / left;
    const upDown = upward >= 0 ? upward / top : upward / bottom;
    const distance = (points[index * 3 + 2] ?? 0) + Math.max(sideways, upDown);
    if (distance > need) need = distance;
  }
  return need;
}

/** The tightest framing found by fitCentredFor. */
export interface CentredFit {
  /** Distance between the camera and the point it looks at. */
  distance: number;
  /** How far to slide the point the camera looks at (and the camera with it): to the camera's right, and upwards. */
  across: number;
  upward: number;
}

/**
 * Like fitDistanceFor, but the camera may also slide sideways and up or down (without turning), so
 * the points end up in the middle of the window instead of merely inside it. Seen at an angle, a
 * model is never even about the point the camera looks at: its near end is drawn bigger than its
 * far end. Sliding takes that slack out, so the model is drawn as big as the window allows.
 *
 * It is exact and takes one pass. A point `a` to the right of the target and `z` towards the camera
 * is inside the right-hand edge once the slide is at least a + R z - R d (R is how far the edge is
 * from the middle, per unit of depth) and inside the left-hand edge while it is at most
 * a - L z + L d. Every point gives such a pair; a slide exists once the largest lower limit is no
 * more than the smallest upper limit, which gives the distance. The same goes for up and down.
 *
 * `points`, `lens` and `window` are as for fitDistanceFor. Returns null when the window has no size.
 */
export function fitCentredFor(points: ArrayLike<number>, count: number, lens: FitLens, window: FitWindow): CentredFit | null {
  const edges = fitEdges(lens, window);
  if (!edges) return null;
  if (count <= 0) return { distance: 0, across: 0, upward: 0 };
  const limits = noLimits();
  for (let index = 0; index < count; index++) addToLimits(limits, edges, points[index * 3] ?? 0, points[index * 3 + 1] ?? 0, points[index * 3 + 2] ?? 0);
  return fitFromLimits(limits, edges);
}

/**
 * The edges of the window measured from where the point the camera looks at is drawn, in model
 * units per unit of depth: how far to the right, to the left, up and down the picture reaches one
 * unit in front of the camera.
 */
export interface FitEdges {
  right: number;
  left: number;
  top: number;
  bottom: number;
}

/** The window's edges for a lens; null when the window has no size. */
export function fitEdges(lens: FitLens, window: FitWindow): FitEdges | null {
  const right = (window.maxX + lens.shiftX) / lens.scaleX;
  const left = -(window.minX + lens.shiftX) / lens.scaleX;
  const top = (window.maxY + lens.shiftY) / lens.scaleY;
  const bottom = -(window.minY + lens.shiftY) / lens.scaleY;
  return right + left > 0 && top + bottom > 0 ? { right, left, top, bottom } : null;
}

/**
 * All that fitCentredFor needs to know about a crowd of points: the four numbers that the points
 * furthest out towards each edge of the window give (see fitCentredFor). The largest of
 * `a + right z` and of `u + top z`, the smallest of `a - left z` and of `u - bottom z`.
 *
 * Each of the four is the furthest reach of the points along one fixed direction, so for a model
 * made of boxes they can be had from the boxes directly, without listing any corner, and they stay
 * the same when the camera slides: that is what lets the camera fit a model of thousands of parts
 * again on every frame of a blow-up.
 */
export interface FitLimits {
  lowAcross: number;
  highAcross: number;
  lowUpward: number;
  highUpward: number;
}

/** The limits of no points at all. */
export function noLimits(): FitLimits {
  return { lowAcross: -Infinity, highAcross: Infinity, lowUpward: -Infinity, highUpward: Infinity };
}

/** Takes one more point into the limits: `a` to the camera's right of the point it looks at, `u` upwards, `z` towards the camera. */
export function addToLimits(limits: FitLimits, edges: FitEdges, a: number, u: number, z: number): void {
  if (a + edges.right * z > limits.lowAcross) limits.lowAcross = a + edges.right * z;
  if (a - edges.left * z < limits.highAcross) limits.highAcross = a - edges.left * z;
  if (u + edges.top * z > limits.lowUpward) limits.lowUpward = u + edges.top * z;
  if (u - edges.bottom * z < limits.highUpward) limits.highUpward = u - edges.bottom * z;
}

/** The tightest framing for points with these limits: what fitCentredFor returns. */
export function fitFromLimits(limits: FitLimits, edges: FitEdges): CentredFit {
  const { right, left, top, bottom } = edges;
  const { lowAcross, highAcross, lowUpward, highUpward } = limits;
  if (!Number.isFinite(lowAcross + highAcross + lowUpward + highUpward)) return { distance: 0, across: 0, upward: 0 }; // no points
  const distance = Math.max((lowAcross - highAcross) / (right + left), (lowUpward - highUpward) / (top + bottom), 0);
  // Any slide between the two limits keeps everything inside; the middle one leaves the same room on both sides.
  return {
    distance,
    across: (lowAcross - right * distance + highAcross + left * distance) / 2,
    upward: (lowUpward - top * distance + highUpward + bottom * distance) / 2,
  };
}

/**
 * How far a crowd of boxes reaches along each of some directions: for every direction, the largest
 * value of (corner . direction) over every corner of every box. One pass over the boxes, a few
 * multiplications each, and no corner is ever listed: the corner of a box that is furthest along a
 * direction is known from the signs of the direction alone.
 *
 * `boxes` holds six numbers per box (lowest x, y, z, then highest), `count` boxes in all;
 * `directions` three numbers per direction; `out` gets one number per direction. Returns false
 * (and leaves `out` alone) when there are no boxes.
 */
export function reachOfBoxes(boxes: ArrayLike<number>, count: number, directions: ArrayLike<number>, out: number[]): boolean {
  if (count <= 0) return false;
  const many = Math.floor(directions.length / 3);
  for (let d = 0; d < many; d++) {
    const x = directions[d * 3] ?? 0;
    const y = directions[d * 3 + 1] ?? 0;
    const z = directions[d * 3 + 2] ?? 0;
    // Which end of the box counts on each axis: its high side when the direction points that way.
    const atX = x > 0 ? 3 : 0;
    const atY = y > 0 ? 4 : 1;
    const atZ = z > 0 ? 5 : 2;
    let best = -Infinity;
    for (let at = 0, end = count * 6; at < end; at += 6) {
      const reach = (boxes[at + atX] ?? 0) * x + (boxes[at + atY] ?? 0) * y + (boxes[at + atZ] ?? 0) * z;
      if (reach > best) best = reach;
    }
    out[d] = best;
  }
  return true;
}

/** The angled view for a free area this much wider than it is tall (or more), and for one this tall (or taller). */
export const ANGLED_WIDE = { aspect: 1.4, turn: 52, tilt: 36 };
export const ANGLED_TALL = { aspect: 0.8, turn: 30, tilt: 41 };
/**
 * The same two for the model fully blown apart. In a wide area the camera comes further round to
 * the side and a little higher: the layers of a machine lifted apart stand one behind the other
 * when seen from the front (the fans in front of the processors, the processors in front of the
 * cards), and side by side when seen from the side; and the stack, which is now taller than the
 * area, is drawn bigger with its length across the picture. In a tall area (a phone) the camera
 * comes round towards the side as well, for the same reason: from in front the row of cards at
 * the back is half under the lid and the fans stand in front of the processors. It comes round
 * less far than in a wide area, and a little lower: the machine's length then runs across a
 * narrow picture, and every degree further round draws it smaller (at 64 degrees it was three
 * quarters of the size it has at 50, with nothing more to see); and from higher up the lifted lid
 * covers the first cards of the row again. At 50 degrees round the open machine still took up
 * little more than half the height of a phone's picture (56%), with empty bands above and below
 * it; at 45 it takes up nearly two thirds (64%), with the eight cards of the back row side by
 * side and clear of the lid and both words on the floor in plain sight. Nearer the front it would
 * be bigger still (72% at 40, 80% at 30), but the word REAR goes behind the machine (an eighth of
 * it at 40, most of it at 30), and at 30 the lid covers the first cards.
 */
export const ANGLED_WIDE_APART = { turn: 72, tilt: 40 };
export const ANGLED_TALL_APART = { turn: 45, tilt: 40 };

/**
 * The "Angled" view: from the front and to the right, looking down. How far round and how high
 * depends on the shape of the free area, because a blown-apart machine is a tall stack on a long
 * footprint: in a wide area it is seen more from the side, so its length runs across the picture;
 * in a tall area (a phone) more from the front and from higher up, so its length runs up the
 * picture. It also depends on how far open the model stands (`apart`, 0 to 1: the share of the
 * height it gains when blown apart that it has gained so far): the camera swings smoothly from the
 * view that suits the closed machine to the one that suits the open one, and has arrived by the
 * time the model has stopped growing, so that it never comes closer again while parts still move.
 * Angles in degrees: `turn` round from straight in front, `tilt` above the floor.
 */
export function angledView(freeWidthPx: number, freeHeightPx: number, apart = 0): { turn: number; tilt: number } {
  const aspect = freeWidthPx > 0 && freeHeightPx > 0 ? freeWidthPx / freeHeightPx : ANGLED_WIDE.aspect;
  const share = Math.min(1, Math.max(0, (aspect - ANGLED_TALL.aspect) / (ANGLED_WIDE.aspect - ANGLED_TALL.aspect)));
  // Slow start, slow stop, so the swing is not felt to begin or end.
  const open = Math.min(1, Math.max(0, Number.isFinite(apart) ? apart : 0));
  const swing = open * open * (3 - 2 * open);
  const wide = { turn: ANGLED_WIDE.turn + (ANGLED_WIDE_APART.turn - ANGLED_WIDE.turn) * swing, tilt: ANGLED_WIDE.tilt + (ANGLED_WIDE_APART.tilt - ANGLED_WIDE.tilt) * swing };
  const tall = { turn: ANGLED_TALL.turn + (ANGLED_TALL_APART.turn - ANGLED_TALL.turn) * swing, tilt: ANGLED_TALL.tilt + (ANGLED_TALL_APART.tilt - ANGLED_TALL.tilt) * swing };
  return { turn: tall.turn + (wide.turn - tall.turn) * share, tilt: tall.tilt + (wide.tilt - tall.tilt) * share };
}

/** A direction to look from, on screen axes (y is up), of length 1: from the thing looked at towards the camera. */
export type ViewDirection = readonly [number, number, number];

/** How high a viewing direction is above the floor, in degrees: 0 level, 90 from straight above. */
export function tiltOfView(direction: ViewDirection): number {
  return (Math.atan2(direction[1], Math.hypot(direction[0], direction[2])) * 180) / Math.PI;
}

/** The same side as `direction`, from `tiltDeg` degrees above the floor. Null for a direction that is straight up or down (it has no side). */
export function liftedView(direction: ViewDirection, tiltDeg: number): [number, number, number] | null {
  const flat = Math.hypot(direction[0], direction[2]);
  if (flat < 1e-3) return null;
  const high = (tiltDeg * Math.PI) / 180;
  return [(direction[0] / flat) * Math.cos(high), Math.sin(high), (direction[2] / flat) * Math.cos(high)];
}

/**
 * `direction` from another side, at the same height: `turn` degrees round the upright, or (with
 * 'mirror') the same place on the other side of the machine, mirrored in the upright sheet that
 * runs from its front to its rear; `right` is the direction towards the machine's right-hand side.
 * Null for a direction that is straight up or down, and for the mirror image of a view from nearly
 * straight in front or behind (it is nearly the same view).
 */
export function turnedView(direction: ViewDirection, turn: number | 'mirror', right: ViewDirection): [number, number, number] | null {
  const flat = Math.hypot(direction[0], direction[2]);
  if (flat < 1e-3) return null;
  let x = direction[0] / flat;
  let z = direction[2] / flat;
  if (turn === 'mirror') {
    const across = x * right[0] + z * right[2];
    if (Math.abs(across) <= 0.35) return null;
    x -= 2 * across * right[0];
    z -= 2 * across * right[2];
  } else {
    const angle = (turn * Math.PI) / 180;
    [x, z] = [x * Math.cos(angle) + z * Math.sin(angle), z * Math.cos(angle) - x * Math.sin(angle)];
  }
  return [x * flat, direction[1], z * flat];
}

/** What otherSides() tries. */
export interface SideTries {
  /** Heights to try, in degrees up (or, negative, down) from the height now. */
  lifts: readonly number[];
  /** The lowest and highest the camera is sent for that, in degrees above the floor. */
  lowest: number;
  highest: number;
  /** Turns round the upright to try, in degrees. */
  turns: readonly number[];
  /** From this many degrees above the floor a view is a plan, chosen by the person: nothing else is tried. */
  planDeg: number;
}

/**
 * The other places to look at a part from when it cannot be seen plainly from `direction`, nearest
 * first: a little lower and higher, then round to either side, then the same place on the other
 * side of the machine. None for a view from straight above.
 */
export function otherSides(direction: ViewDirection, right: ViewDirection, tries: SideTries): [number, number, number][] {
  const tilt = tiltOfView(direction);
  if (Math.hypot(direction[0], direction[2]) < 1e-3 || tilt >= tries.planDeg) return [];
  const out: [number, number, number][] = [];
  const heights: number[] = [];
  for (const lift of tries.lifts) {
    const to = Math.min(tries.highest, Math.max(tries.lowest, tilt + lift));
    // (A height the limits bring back to nearly where the camera already is, or to one already tried, is not another place.)
    if (Math.abs(to - tilt) < 3 || heights.some((tried) => Math.abs(tried - to) < 0.5)) continue;
    const lifted = liftedView(direction, to);
    if (!lifted) continue;
    heights.push(to);
    out.push(lifted);
  }
  for (const turn of [...tries.turns, 'mirror' as const]) {
    const turned = turnedView(direction, turn, right);
    if (turned) out.push(turned);
  }
  return out;
}

/**
 * The furthest a selected part may be drawn across, in CSS pixels: a share of the short side of
 * the free area. A part that fills the view (a long card on a phone) says nothing about where on
 * the machine it is; held to this, there is always about as much machine round it as part.
 */
export function spanLimit(freeWidthPx: number, freeHeightPx: number, share = 0.5): number {
  const shortSide = Math.min(freeWidthPx, freeHeightPx);
  return shortSide > 0 ? shortSide * share : Infinity;
}

/** The low height the camera tries for marked pieces, in degrees above the floor: from here it looks between the layers of a machine that is blown apart. */
export const MARK_LOW_TILT = 17;
/** The sides tried for marked pieces are this many degrees of turn apart. */
export const MARK_TURN_STEP = 45;
/** A side this close (degrees) to one that is tried already is the same view, and is left out. */
export const MARK_SAME_VIEW = 10;

/** The machine's own directions on screen axes, each of length 1. */
export interface MachineDirections {
  front: ViewDirection;
  right: ViewDirection;
  up: ViewDirection;
}

/**
 * The sides the camera judges when it goes to marked pieces of "Write the steps", besides the
 * author's own (`direction`): a fixed, wide set that does not depend on small steps from where the
 * camera is. Every turn of MARK_TURN_STEP degrees round the machine, the author's own side
 * included, from a low height (MARK_LOW_TILT, which looks between the layers of a machine that is
 * blown apart); every such turn at the author's own height; and the view from above. Nearest to
 * the author's own side first, the view from above last. From `planDeg` degrees up the author is
 * looking at a plan: the turns are then taken at the low height only.
 */
export function markSides(direction: ViewDirection, axes: MachineDirections, planDeg = 78, lowTilt = MARK_LOW_TILT): [number, number, number][] {
  const dot = (a: ViewDirection, b: ViewDirection): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const length = Math.hypot(direction[0], direction[1], direction[2]);
  if (!(length > 1e-9)) return [];
  const own: [number, number, number] = [direction[0] / length, direction[1] / length, direction[2] / length];
  const ownTilt = (Math.asin(Math.min(1, Math.max(-1, dot(own, axes.up)))) * 180) / Math.PI;
  const flat = Math.hypot(dot(own, axes.front), dot(own, axes.right));
  const ownTurn = flat < 1e-3 ? 0 : (Math.atan2(dot(own, axes.right), dot(own, axes.front)) * 180) / Math.PI;
  const at = (turn: number, tilt: number): [number, number, number] => {
    const round = (turn * Math.PI) / 180;
    const high = (tilt * Math.PI) / 180;
    const f = Math.cos(round) * Math.cos(high);
    const r = Math.sin(round) * Math.cos(high);
    const u = Math.sin(high);
    return [axes.front[0] * f + axes.right[0] * r + axes.up[0] * u, axes.front[1] * f + axes.right[1] * r + axes.up[1] * u, axes.front[2] * f + axes.right[2] * r + axes.up[2] * u];
  };
  const apart = (a: ViewDirection, b: ViewDirection): number => (Math.acos(Math.min(1, Math.max(-1, dot(a, b)))) * 180) / Math.PI;
  const tilts = ownTilt < planDeg && Math.abs(ownTilt - lowTilt) > MARK_SAME_VIEW / 2 ? [lowTilt, ownTilt] : [lowTilt];
  const round: [number, number, number][] = [];
  for (const tilt of tilts) {
    for (let turn = 0; turn < 360; turn += MARK_TURN_STEP) {
      const side = at(ownTurn + turn, tilt);
      if (apart(side, own) < MARK_SAME_VIEW || round.some((tried) => apart(tried, side) < MARK_SAME_VIEW)) continue;
      round.push(side);
    }
  }
  round.sort((a, b) => apart(a, own) - apart(b, own));
  // From above, a hair towards the front, so that the front edge ends up at the bottom of the picture.
  const above = at(0, 89.9);
  if (apart(above, own) >= MARK_SAME_VIEW) round.push(above);
  return round;
}
