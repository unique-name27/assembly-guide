/**
 * One Tab stop for a list of rows: the arrow keys, Home and End move through it, and typing the
 * first letters of a row jumps to it. Page Up and Page Down are never taken: they scroll, as they
 * do everywhere else. The rows are ordinary buttons; only the active one can be reached with Tab.
 *
 * The two functions that decide where a key goes are pure, so they are tested without a page.
 */
import { useRef } from 'preact/hooks';

/** The row a key moves to (0-based), or null when the key is not one the list takes. */
export function listKeyTarget(key: string, current: number, count: number): number | null {
  if (count <= 0) return null;
  const last = count - 1;
  const at = Math.min(last, Math.max(0, current));
  if (key === 'ArrowDown') return Math.min(last, at + 1);
  if (key === 'ArrowUp') return Math.max(0, at - 1);
  if (key === 'Home') return 0;
  if (key === 'End') return last;
  return null;
}

/**
 * The row that typed letters jump to: the next row after `current` (going round to the top) whose
 * words start with them; a single letter typed again moves on to the next match. Null when no row
 * starts with them. Upper and lower case are the same.
 */
export function typeAheadTarget(typed: string, labels: readonly string[], current: number): number | null {
  const wanted = typed.trim().toLowerCase();
  if (wanted === '' || labels.length === 0) return null;
  // One letter repeated ("mmm") steps through the rows that start with it.
  const repeated = wanted.length > 1 && [...wanted].every((letter) => letter === wanted[0]);
  const prefix = repeated ? (wanted[0] ?? wanted) : wanted;
  const stepsOn = repeated || wanted.length === 1;
  for (let offset = stepsOn ? 1 : 0; offset < labels.length + (stepsOn ? 1 : 0); offset++) {
    const index = (current + offset + labels.length) % labels.length;
    if ((labels[index] ?? '').toLowerCase().startsWith(prefix)) return index;
  }
  return null;
}

/** Letters typed one after another within this long are one word. */
export const TYPE_AHEAD_MS = 700;

/** Collects letters typed in quick succession. `feed` gives the word so far. */
export function createTypeAhead(): { feed(letter: string, timeMs: number): string; clear(): void } {
  let word = '';
  let last = -Infinity;
  return {
    feed(letter, timeMs) {
      word = timeMs - last > TYPE_AHEAD_MS ? letter : word + letter;
      last = timeMs;
      return word;
    },
    clear() {
      word = '';
      last = -Infinity;
    },
  };
}

/** True for a key that types one visible character (not a named key, not with Ctrl, Alt or the Windows or Command key). */
const typesALetter = (event: KeyboardEvent): boolean => event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey;

/**
 * The key handler for a list. `labels` are the rows' words, for type-ahead (left out: no
 * type-ahead, for a list beside a search box where letters belong to the box). `move` puts the
 * keyboard on a row. `leaveUp` is called for Arrow Up on the first row (to go back to a search box).
 */
export function useListKeys(options: { count: number; active: number; labels?: readonly string[]; move(index: number): void; leaveUp?(): void }): (event: KeyboardEvent) => void {
  const typed = useRef(createTypeAhead()).current;
  return (event) => {
    if (event.defaultPrevented) return;
    const to = listKeyTarget(event.key, options.active, options.count);
    if (to !== null) {
      event.preventDefault();
      if (event.key === 'ArrowUp' && options.active <= 0 && options.leaveUp) options.leaveUp();
      else options.move(to);
      return;
    }
    if (!options.labels || !typesALetter(event)) return;
    const jump = typeAheadTarget(typed.feed(event.key, event.timeStamp), options.labels, options.active);
    if (jump === null) return;
    event.preventDefault();
    event.stopPropagation(); // a letter typed in a list is not a shortcut key
    options.move(jump);
  };
}
