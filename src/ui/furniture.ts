/**
 * Keeps track of where the page's panels are (the "furniture" lying over the 3D picture), so
 * nothing has to measure them while the picture is moving. Each panel registers itself with
 * useFurniture(); the positions are measured again only when a panel appears, goes, or changes
 * size, or when the window does.
 *
 * A panel says whether it is "lasting": there for as long as the guide is open (the parts list,
 * the dock), as opposed to one that comes and goes (the details of the selected part, the move
 * buttons). The camera chooses its angled view for the room the lasting panels leave.
 */
import { signal } from '@preact/signals';
import { useCallback, useRef } from 'preact/hooks';
import type { Rect } from './marker';

/** Each tracked panel, and whether it is a lasting one. */
const tracked = new Map<Element, boolean>();
let rects: Rect[] = [];
let lasting: Rect[] = [];
let lastKey = '';

/** Rises every time the panels' positions (or the window's size) changed. */
export const furnitureVersion = signal(0);

function measure(): void {
  const next: Rect[] = [];
  const nextLasting: Rect[] = [];
  for (const [element, isLasting] of tracked) {
    const box = element.getBoundingClientRect();
    if (!(box.width > 0 && box.height > 0)) continue;
    // Only the part of a panel that shows counts. A panel inside an area that scrolls (the step card in
    // a window too short for a card under a picture, where the page is one scrolling column under a strip
    // of picture) covers what that area shows of it, wherever the column is scrolled to: so the picture
    // keeps its strip, and does not jump under the column as the column is scrolled.
    let { left, top, right, bottom } = box;
    for (let up = element.parentElement; up && up !== document.body && up !== document.documentElement; up = up.parentElement) {
      const style = getComputedStyle(up);
      if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
      const area = up.getBoundingClientRect();
      left = Math.max(left, area.left);
      top = Math.max(top, area.top);
      right = Math.min(right, area.right);
      bottom = Math.min(bottom, area.bottom);
    }
    if (!(right - left > 0 && bottom - top > 0)) continue;
    next.push({ left, top, right, bottom });
    if (isLasting) nextLasting.push({ left, top, right, bottom });
  }
  const key = `${window.innerWidth}x${window.innerHeight}|${next.map((rect) => `${Math.round(rect.left)},${Math.round(rect.top)},${Math.round(rect.right)},${Math.round(rect.bottom)}`).join('|')}`;
  if (key === lastKey) return;
  lastKey = key;
  rects = next;
  lasting = nextLasting;
  furnitureVersion.value = furnitureVersion.peek() + 1;
}

// A panel that changes size usually moves its neighbours too, so one change measures them all.
const observer = new ResizeObserver(measure);
window.addEventListener('resize', measure);

/** Where every panel was when last measured, in CSS pixels. */
export const furnitureRects = (): readonly Rect[] => rects;

/** The same for the lasting panels only. */
export const lastingRects = (): readonly Rect[] => lasting;

/** Measures the panels right now; for the rare change nothing else would notice. */
export const remeasureFurniture = measure;

function track(element: Element, isLasting: boolean): () => void {
  tracked.set(element, isLasting);
  observer.observe(element);
  measure();
  return () => {
    tracked.delete(element);
    observer.unobserve(element);
    measure();
  };
}

/**
 * Gives a `ref` for a panel's outermost element: the panel is tracked for as long as it is on the
 * page. Pass true for a lasting panel (see the top of this file).
 */
export function useFurniture<T extends Element>(isLasting = false): (element: T | null) => void {
  const stop = useRef<(() => void) | null>(null);
  return useCallback(
    (element: T | null) => {
      stop.current?.();
      stop.current = element ? track(element, isLasting) : null;
    },
    [isLasting],
  );
}
