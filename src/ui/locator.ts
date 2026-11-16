/**
 * Works out the small "where it sits" drawing shown with a selected part: the whole machine seen
 * from above and from the side, with the part's place marked in both. The 3D view moves right in
 * on a small part, so this is what still shows where on the machine it is. It always shows the
 * part's seat in the assembled machine, however far the model is blown apart. Plain numbers in
 * and out.
 */
import type { PartEntry, PartsFile } from '../schema/parts';
import { machineAxes } from './labels';

/** A stretch along one direction of the machine, as shares of its whole length (0 to 1). */
export interface Reach {
  from: number;
  to: number;
}

export interface PartPlace {
  /** The machine's size in millimetres: side to side, front to rear, bottom to top. */
  size: { across: number; deep: number; tall: number };
  /** Side to side: 0 is the left side for a person facing the front, 1 the right side. */
  across: Reach;
  /** Front to rear: 0 is the front, 1 the rear. */
  deep: Reach;
  /** Bottom to top: 0 is the bottom, 1 the top. */
  tall: Reach;
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/** Where a part sits in the assembled machine; null when the file does not say which way round the machine is. */
export function partPlace(part: Pick<PartEntry, 'bbox'>, file: Pick<PartsFile, 'bbox' | 'up' | 'front'>): PartPlace | null {
  const axes = machineAxes(file);
  if (!axes) return null;
  const length = (axis: number): number => (file.bbox[1][axis] ?? 0) - (file.bbox[0][axis] ?? 0);
  // The part's stretch along an axis, counted from the end that `sign` points away from.
  const reach = (axis: number, sign: number): Reach | null => {
    const low = file.bbox[0][axis] ?? 0;
    const whole = length(axis);
    if (!(whole > 0)) return null;
    const a = clamp01(((part.bbox[0][axis] ?? 0) - low) / whole);
    const b = clamp01(((part.bbox[1][axis] ?? 0) - low) / whole);
    const from = Math.min(a, b);
    const to = Math.max(a, b);
    return sign > 0 ? { from, to } : { from: 1 - to, to: 1 - from };
  };
  const across = reach(axes.rightAxis, axes.rightSign);
  const deep = reach(axes.frontAxis, -axes.frontSign);
  const tall = reach(axes.upAxis, axes.upSign);
  if (!across || !deep || !tall) return null;
  return { size: { across: length(axes.rightAxis), deep: length(axes.frontAxis), tall: length(axes.upAxis) }, across, deep, tall };
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Ring {
  cx: number;
  cy: number;
  r: number;
}

export interface WhereDrawing {
  width: number;
  height: number;
  /** The machine from above: front on the left, rear on the right, its right-hand side nearest the bottom. */
  plan: Box;
  /** The machine from its right-hand side, under the plan and lined up with it: front on the left, top at the top. */
  side: Box;
  planSpot: Box;
  sideSpot: Box;
  /** A ring round the part where it is too small to pick out by itself; null where it is big enough. */
  planRing: Ring | null;
  sideRing: Ring | null;
}

/** Room round the drawing for a ring that reaches past the machine's edge. */
export const MAP_PAD = 8;
/** Height of the line of words (FRONT, REAR) above the plan: room for 12 px letters. */
export const MAP_WORDS = 16;
const MAP_GAP = 7;
/** A part is never drawn smaller than this, so it can always be seen. */
const SPOT_MIN = 3;
/** A part drawn smaller than this gets a ring round it. */
const RING_BELOW = 16;
const RING_MIN = 6;
/** The side view is never thinner than this, however flat the machine. */
const SIDE_MIN = 8;

/** Lays the drawing out so the plan fits inside `maxWidth` by `maxPlanHeight` (CSS pixels). */
export function whereDrawing(place: PartPlace, maxWidth = 96, maxPlanHeight = 46): WhereDrawing {
  const scale = Math.min(maxWidth / place.size.deep, maxPlanHeight / place.size.across);
  const planWidth = place.size.deep * scale;
  const planHeight = place.size.across * scale;
  const sideHeight = Math.max(place.size.tall * scale, SIDE_MIN);
  const plan: Box = { x: MAP_PAD, y: MAP_WORDS + MAP_PAD / 2, width: planWidth, height: planHeight };
  const side: Box = { x: MAP_PAD, y: plan.y + planHeight + MAP_GAP, width: planWidth, height: sideHeight };

  // A stretch of the machine as pixels inside a drawing, at least SPOT_MIN long and kept inside it.
  const stretch = (start: number, size: number, from: number, to: number): [number, number] => {
    const length = Math.min(size, Math.max((to - from) * size, SPOT_MIN));
    const middle = start + ((from + to) / 2) * size;
    const low = Math.min(Math.max(middle - length / 2, start), start + size - length);
    return [low, length];
  };
  const [spotX, spotWidth] = stretch(plan.x, planWidth, place.deep.from, place.deep.to);
  const [planY, planSpotHeight] = stretch(plan.y, planHeight, place.across.from, place.across.to);
  // Up the machine is up the page, so the top of the part is the smaller y.
  const [sideY, sideSpotHeight] = stretch(side.y, sideHeight, 1 - place.tall.to, 1 - place.tall.from);
  const planSpot: Box = { x: spotX, y: planY, width: spotWidth, height: planSpotHeight };
  const sideSpot: Box = { x: spotX, y: sideY, width: spotWidth, height: sideSpotHeight };

  const ring = (spot: Box): Ring | null =>
    Math.max(spot.width, spot.height) >= RING_BELOW ? null : { cx: spot.x + spot.width / 2, cy: spot.y + spot.height / 2, r: Math.max(RING_MIN, Math.hypot(spot.width, spot.height) / 2 + 2.5) };

  return { width: planWidth + MAP_PAD * 2, height: side.y + sideHeight + MAP_PAD / 2, plan, side, planSpot, sideSpot, planRing: ring(planSpot), sideRing: ring(sideSpot) };
}
