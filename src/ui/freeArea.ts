/**
 * Works out which part of the window is free for the 3D picture: the biggest rectangle that none
 * of the page's panels cover. The camera frames things inside it, so a framed part is never under
 * a panel, whatever the layout. Plain numbers in and out, in CSS pixels.
 */
import type { Insets } from '../engine/camera';
import type { Rect } from './marker';

/** A free rectangle narrower than this is no use for showing a model. */
const MIN_SIDE = 96;
/**
 * ...nor one shorter than this. Lower than the width: on a short window (a phone held sideways with
 * its panels open) a band of this height across the window still shows a framed part, and framing
 * it there beats giving up and showing it behind the panels.
 */
const MIN_HEIGHT = 48;
/** Panels are compared with this much slack, so a hairline overlap from rounding does not count. */
const SLACK = 0.5;

/**
 * The margins, from each edge of the window, of the best free rectangle. "Best" is the biggest,
 * with long thin strips marked down: a part is easier to see in a squarer area. All zeros when
 * the panels leave no usable room.
 */
export function freeArea(view: { width: number; height: number }, panels: readonly Rect[]): Insets {
  const none: Insets = { left: 0, top: 0, right: 0, bottom: 0 };
  if (!(view.width > 0) || !(view.height > 0)) return none;
  // Only the part of each panel that is inside the window matters.
  const covered = panels
    .map((panel) => ({ left: Math.max(0, panel.left), top: Math.max(0, panel.top), right: Math.min(view.width, panel.right), bottom: Math.min(view.height, panel.bottom) }))
    .filter((panel) => panel.right - panel.left > SLACK && panel.bottom - panel.top > SLACK);
  if (covered.length === 0) return none;

  // The best rectangle always has each side on a window edge or on a panel edge.
  const edges = (low: (panel: Rect) => number, high: (panel: Rect) => number, size: number): number[] =>
    [...new Set([0, size, ...covered.flatMap((panel) => [low(panel), high(panel)])])].sort((a, b) => a - b);
  const xs = edges(
    (panel) => panel.left,
    (panel) => panel.right,
    view.width,
  );
  const ys = edges(
    (panel) => panel.top,
    (panel) => panel.bottom,
    view.height,
  );

  let best: Insets | null = null;
  let bestScore = 0;
  for (let a = 0; a < xs.length; a++) {
    for (let b = a + 1; b < xs.length; b++) {
      const left = xs[a] ?? 0;
      const right = xs[b] ?? 0;
      const width = right - left;
      if (width < MIN_SIDE) continue;
      for (let c = 0; c < ys.length; c++) {
        for (let d = c + 1; d < ys.length; d++) {
          const top = ys[c] ?? 0;
          const bottom = ys[d] ?? 0;
          const height = bottom - top;
          if (height < MIN_HEIGHT) continue;
          const score = width * height * Math.sqrt(Math.min(width, height) / Math.max(width, height));
          if (score <= bestScore) continue;
          const clear = covered.every((panel) => panel.right <= left + SLACK || panel.left >= right - SLACK || panel.bottom <= top + SLACK || panel.top >= bottom - SLACK);
          if (!clear) continue;
          bestScore = score;
          best = { left, top, right: view.width - right, bottom: view.height - bottom };
        }
      }
    }
  }
  return best ?? none;
}
