/**
 * Which way a piece comes in, and how far out it starts.
 *
 * The path is a straight line. Nothing here claims the path is free of clashes: boxes cannot judge
 * parts that nest inside one another.
 */
import type { Direction, Move } from '../schema/guide';
import type { Box3, PartsFile, Vec3 } from '../schema/parts';

const AXES: Record<PartsFile['front'], Vec3> = {
  '+X': [1, 0, 0],
  '-X': [-1, 0, 0],
  '+Y': [0, 1, 0],
  '-Y': [0, -1, 0],
  '+Z': [0, 0, 1],
  '-Z': [0, 0, -1],
};

/** A fastener starts this many times its own length above its hole... */
const FASTENER_LENGTHS = 8;
/** ...and every piece starts at least this share of the model's size clear of what is in its way. */
const CLEAR_SHARE = 0.04;
/** A piece never starts nearer than this share of the model's size, or this share of its own longest side... */
const NEAR_SHARE = 0.06;
const NEAR_OWN = 0.25;
/** ...nor further than this share of the model's size. */
const FAR_SHARE = 0.5;
/** Boxes that only touch (or overlap by less than this, millimetres) are not in each other's way. */
const TOUCH = 0.5;

const negate = (v: Vec3): Vec3 => [-v[0] + 0, -v[1] + 0, -v[2] + 0];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1] + 0, a[2] * b[0] - a[0] * b[2] + 0, a[0] * b[1] - a[1] * b[0] + 0];

/**
 * The side a direction word means, as a unit vector in the CAD frame: where a piece that comes
 * "from the rear" starts, seen from its seat. 'above' is the bundle's up; 'front' is the side a
 * person faces; left and right are as that person sees them (the same convention as
 * machineAxes in src/ui/labels.ts: the viewer's right is "up" crossed with "front").
 */
export function directionVector(from: Direction, parts: Pick<PartsFile, 'up' | 'front'>): Vec3 {
  const up = AXES[parts.up];
  const front = AXES[parts.front];
  const right = cross(up, front);
  switch (from) {
    case 'above':
      return [...up];
    case 'below':
      return negate(up);
    case 'front':
      return [...front];
    case 'rear':
      return negate(front);
    case 'right':
      return right;
    case 'left':
      return negate(right);
  }
}

const volume = (box: Box3): number => Math.max(box[1][0] - box[0][0], 0.1) * Math.max(box[1][1] - box[0][1], 0.1) * Math.max(box[1][2] - box[0][2], 0.1);

/**
 * The direction a piece arrives from (a unit vector pointing from its seat to where it starts).
 * The first of these that exists: `move.vector`, `move.from`, the direction the piece's largest
 * part leaves in when the model is blown apart, straight up (`guessed: true`).
 */
export function arrivalDirection(piece: readonly number[], move: Move | undefined, parts: PartsFile): { dir: Vec3; guessed: boolean } {
  const vector = move?.vector;
  if (vector) {
    const length = Math.hypot(vector[0], vector[1], vector[2]);
    if (length > 1e-9) return { dir: [vector[0] / length, vector[1] / length, vector[2] / length], guessed: false };
  }
  if (move?.from) return { dir: directionVector(move.from, parts), guessed: false };
  let largest = -1;
  let most = -1;
  for (const index of piece) {
    const part = parts.parts[index];
    if (!part) continue;
    const size = volume(part.bbox);
    if (size > most) {
      most = size;
      largest = index;
    }
  }
  const entry = parts.parts[largest]?.explode;
  if (entry && entry.dist > 0 && Array.isArray(entry.axis) && entry.axis.length === 3) {
    const length = Math.hypot(entry.axis[0], entry.axis[1], entry.axis[2]);
    if (length > 1e-9) return { dir: [entry.axis[0] / length, entry.axis[1] / length, entry.axis[2] / length], guessed: false };
  }
  return { dir: directionVector('above', parts), guessed: true };
}

/** The lowest and highest reach of a box along a direction. */
export function reachAlong(box: Box3, dir: Vec3): [low: number, high: number] {
  let low = 0;
  let high = 0;
  for (let k = 0; k < 3; k++) {
    const a = (box[0][k] ?? 0) * (dir[k] ?? 0);
    const b = (box[1][k] ?? 0) * (dir[k] ?? 0);
    low += Math.min(a, b);
    high += Math.max(a, b);
  }
  return [low, high];
}

/**
 * True when two boxes overlap as seen along `dir`: sliding `box` along the line of `dir` (either
 * way, as far as it takes) would run it into `other`.
 */
export function overlapAlong(box: Box3, other: Box3, dir: Vec3): boolean {
  let enter = -Infinity;
  let leave = Infinity;
  for (let k = 0; k < 3; k++) {
    const d = dir[k] ?? 0;
    const still = Math.abs(d) < 1e-9;
    // Across the way in, boxes that only touch do not count; along it, any meeting does.
    const low = (other[0][k] ?? 0) - (box[1][k] ?? 0) + (still ? TOUCH : 0);
    const high = (other[1][k] ?? 0) - (box[0][k] ?? 0) - (still ? TOUCH : 0);
    if (still) {
      // No travel along this axis: the boxes must already overlap on it.
      if (!(low < 0 && high > 0)) return false;
      continue;
    }
    const a = low / d;
    const b = high / d;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
    if (!(enter < leave)) return false;
  }
  return true;
}

/**
 * How far out a piece starts, in millimetres. The first that applies:
 *   1. `override` (the guide's own `move.dist`).
 *   2. A fastener: eight times its length along the way in, and at least 4% of the model's size,
 *      so it starts just above its hole; never further than half the model's size (a long stud
 *      or a piece wrongly taken for a screw does not leave the picture).
 *   3. Clear of what is built: past the far face of every fitted box that is in line with the
 *      piece, plus 4% of the model's size; never nearer than 6% of the model's size or a quarter
 *      of the piece's own longest side, never further than half the model's size.
 */
export function startDistance(input: {
  box: Box3;
  dir: Vec3;
  /** Corner-to-corner size of the model, millimetres. */
  diag: number;
  /** Boxes of every part fitted before this item: from the start, by earlier steps, by earlier items of this step. */
  fitted: readonly Box3[];
  fastener: boolean;
  override?: number;
}): number {
  const { box, dir, diag, fitted, fastener, override } = input;
  if (override !== undefined && Number.isFinite(override) && override > 0) return override;
  const [near, far] = reachAlong(box, dir);
  if (fastener) return Math.min(FAR_SHARE * diag, Math.max(FASTENER_LENGTHS * (far - near), CLEAR_SHARE * diag));
  let need = 0;
  for (const other of fitted) {
    if (!overlapAlong(box, other, dir)) continue;
    const reach = reachAlong(other, dir)[1] - near;
    if (reach > need) need = reach;
  }
  const longest = Math.max(box[1][0] - box[0][0], box[1][1] - box[0][1], box[1][2] - box[0][2]);
  return Math.min(FAR_SHARE * diag, Math.max(need + CLEAR_SHARE * diag, NEAR_SHARE * diag, NEAR_OWN * longest));
}
