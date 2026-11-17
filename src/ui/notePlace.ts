/**
 * Where the note about numbers behind a part goes on the picture (see PictureMarks.tsx): at an
 * edge of the area the page's panels leave free, clear of every mark and of the tag that says
 * which way the front is. The bottom edge first, then the top edge (what a step shows is in the
 * middle of the picture, so that is where a note covers least), and along an edge the place
 * nearest to the numbers it is about; the left and the right edge only when neither has room.
 * When no place at an edge is clear the note is not shown: a number is never covered by words
 * about a number (the card's line "In the picture" says the same, and is what is read out).
 * Plain numbers in and out, in CSS pixels. A few dozen places are tried, once per change of the
 * marks; nothing here depends on how many parts the model has.
 */
import type { Rect } from './marker';

export interface NoteSize {
  width: number;
  height: number;
}

export interface NotePlace {
  /** The top-left corner of the note. */
  left: number;
  top: number;
  /** Which of the sizes offered was taken (the note is drawn narrower, on two lines, when the wide one finds no room). */
  size: number;
}

/** The note keeps this far inside the free area... */
export const NOTE_EDGE_PX = 4;
/** ...and this far from every mark and from the tag. */
export const NOTE_CLEAR_PX = 4;
/** Places along an edge are tried this far apart. */
const NOTE_STEP_PX = 8;

const meets = (a: Rect, b: Rect, clear: number): boolean => a.left < b.right + clear && a.right > b.left - clear && a.top < b.bottom + clear && a.bottom > b.top - clear;

/**
 * `area`: the free part of the window. `sizes`: how big the note is drawn, widest first. `taken`:
 * what must not be covered (each mark with its ring, the tag). `near`: the middle of the numbers the
 * note is about. Null when no size has a clear place at an edge.
 */
export function notePlace(area: Rect, sizes: readonly NoteSize[], taken: readonly Rect[], near: { x: number; y: number }): NotePlace | null {
  /** The clear place nearest to the numbers, of those offered. (The first of two equally near wins: the same marks always give the same place.) */
  const nearest = (places: readonly [number, number][], size: NoteSize, index: number): NotePlace | null => {
    let best: NotePlace | null = null;
    let least = Infinity;
    for (const [x, y] of places) {
      const box: Rect = { left: x, top: y, right: x + size.width, bottom: y + size.height };
      if (taken.some((each) => meets(box, each, NOTE_CLEAR_PX))) continue;
      const far = Math.hypot(x + size.width / 2 - near.x, y + size.height / 2 - near.y);
      if (far < least - 0.01) {
        least = far;
        best = { left: x, top: y, size: index };
      }
    }
    return best;
  };
  /** The places a size has along each edge: bottom, top, then the two sides. Null when the area is smaller than the note. */
  const edges = (size: NoteSize): [number, number][][] | null => {
    const left = area.left + NOTE_EDGE_PX;
    const top = area.top + NOTE_EDGE_PX;
    const right = area.right - NOTE_EDGE_PX - size.width;
    const bottom = area.bottom - NOTE_EDGE_PX - size.height;
    if (!(size.width > 0) || !(size.height > 0) || right < left || bottom < top) return null;
    const xs: number[] = [];
    for (let x = left; x < right; x += NOTE_STEP_PX) xs.push(x);
    xs.push(right);
    const ys: number[] = [];
    for (let y = top + NOTE_STEP_PX; y < bottom; y += NOTE_STEP_PX) ys.push(y);
    return [xs.map((x): [number, number] => [x, bottom]), xs.map((x): [number, number] => [x, top]), ys.flatMap((y): [number, number][] => [[left, y], [right, y]])];
  };
  const all = sizes.map(edges);
  // Bottom, then top, each size in turn; the sides last.
  for (const which of [0, 1, 2]) {
    for (const [index, size] of sizes.entries()) {
      const places = all[index]?.[which];
      const place = places ? nearest(places, size, index) : null;
      if (place) return place;
    }
  }
  return null;
}
