/**
 * One Tab stop for a list whose rows can be ticked: the arrow keys, Home and End move through it
 * (as in every other list of the page), and Space ticks or clears the row with the highlight.
 * A row that is taken by something else cannot be ticked. Alt with an arrow is never taken here:
 * it belongs to whoever moves things (a step in the list of steps).
 *
 * Pure key logic, so it is tested without a page.
 */
import { listKeyTarget } from '../listbox';

export interface TickKey {
  key: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
}

export type TickMove =
  /** The highlight goes to this row (counted from 0). */
  | { type: 'move'; to: number }
  /** This row is ticked or cleared. */
  | { type: 'toggle'; row: number }
  /** Space on a row that cannot be ticked: nothing changes, and the page says why. */
  | { type: 'refused'; row: number };

/** What a key does in a tick list; null when the list does not take the key. `taken[i]` is true for a row that cannot be ticked. */
export function tickListKey(event: TickKey, active: number, taken: readonly boolean[]): TickMove | null {
  const count = taken.length;
  if (count === 0 || event.altKey || event.ctrlKey || event.metaKey) return null;
  const at = Math.min(count - 1, Math.max(0, active));
  if (event.key === ' ' || event.key === 'Spacebar') return taken[at] ? { type: 'refused', row: at } : { type: 'toggle', row: at };
  const to = listKeyTarget(event.key, at, count);
  return to === null ? null : { type: 'move', to };
}

/** The chosen rows after one is ticked or cleared: a ticked row goes to the end, so the order is the order of ticking. */
export function toggled(chosen: readonly number[], row: number): number[] {
  return chosen.includes(row) ? chosen.filter((each) => each !== row) : [...chosen, row];
}

/** A chosen row moved one place earlier (-1) or later (1) in the order; unchanged at either end. */
export function movedInOrder(chosen: readonly number[], row: number, by: -1 | 1): number[] {
  const at = chosen.indexOf(row);
  const to = at + by;
  if (at < 0 || to < 0 || to >= chosen.length) return [...chosen];
  const out = [...chosen];
  out.splice(at, 1);
  out.splice(to, 0, row);
  return out;
}
