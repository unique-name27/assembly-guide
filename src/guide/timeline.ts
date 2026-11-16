/**
 * The timeline inside one step: which stretch of the step each item gets, when each piece of an
 * item sets off and how long it travels, and how long the whole step plays.
 *
 * Everything here is a share of the step (0 at its start, 1 at its end). Milliseconds appear in
 * one place only, stepDurationMs(); playing moves `t` evenly with time.
 */
import { STAGGER } from '../engine/explode';

/** Nothing moves for the first 8% of a step: "look here". */
export const LOOK_SHARE = 0.08;
/** A numbered piece sets off as the one before it is two thirds in. */
export const NUMBERED_OVERLAP = 0.33;

/**
 *   body       pieces that are placed (a board, sixteen memory modules)
 *   numbered   pieces that go in strictly one after another, each with its number
 *   fasteners  screws that are not numbered: they go in as a ripple
 *   cable      one cable run, drawn along its route
 *   none       something with no shape (thermal paste): it takes no time
 */
export type ItemKind = 'body' | 'numbered' | 'fasteners' | 'cable' | 'none';

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** How much of the step an item deserves, next to the other items of the step. */
export function itemWeight(kind: ItemKind, pieces: number): number {
  const k = Math.max(0, Math.floor(pieces));
  if (kind === 'none') return 0;
  if (kind === 'cable') return 2;
  if (k === 0) return 0;
  if (kind === 'numbered') return clamp(0.45 * k, 1, 6);
  if (kind === 'fasteners') return Math.min(3, 1 + 0.12 * (k - 1));
  return Math.min(3, 1 + 0.25 * (k - 1));
}

/**
 * The stretch of the step each item gets: the items share [LOOK_SHARE, 1] in the order written,
 * in proportion to their weights. An item of weight 0 gets an empty stretch where its turn would
 * be. The last stretch that is not empty ends exactly at 1.
 */
export function itemWindows(weights: readonly number[]): [begin: number, end: number][] {
  const total = weights.reduce((sum, weight) => sum + Math.max(0, weight), 0);
  const windows: [number, number][] = [];
  let lastFilled = -1;
  weights.forEach((weight, index) => {
    if (weight > 0) lastFilled = index;
  });
  let at = LOOK_SHARE;
  weights.forEach((weight, index) => {
    const share = total > 0 ? (Math.max(0, weight) / total) * (1 - LOOK_SHARE) : 0;
    const end = index === lastFilled ? 1 : at + share;
    windows.push([at, share > 0 ? end : at]);
    if (share > 0) at = end;
  });
  return windows;
}

/** When one piece of an item sets off and how long it travels, as shares of the step. */
export function pieceTiming(kind: ItemKind, window: readonly [number, number], pieces: number, piece: number): { begin: number; span: number } {
  const [from, to] = window;
  const length = Math.max(0, to - from);
  const k = Math.max(1, Math.floor(pieces));
  const j = clamp(Math.floor(piece), 0, k - 1);
  if (kind === 'none') return { begin: from, span: 0 };
  if (kind === 'cable' || k === 1) return { begin: from, span: length };
  if (kind === 'numbered') {
    // Strictly in order: each sets off as the one before it is two thirds in.
    const unit = length / (k + NUMBERED_OVERLAP);
    const begin = from + j * unit;
    return { begin, span: j === k - 1 ? to - begin : (1 + NUMBERED_OVERLAP) * unit };
  }
  // A ripple: the pieces set off one after another over the first part of the stretch, and each travels for the rest.
  const begin = from + (j / (k - 1)) * STAGGER * length;
  return { begin, span: j === k - 1 ? to - begin : (1 - STAGGER) * length };
}

/** How long a step plays, in milliseconds; 0 when nothing in it moves. The only place milliseconds appear. */
export function stepDurationMs(totalWeight: number): number {
  if (!(totalWeight > 0)) return 0;
  return Math.round(clamp(600 + 700 * totalWeight, 1400, 5000));
}
