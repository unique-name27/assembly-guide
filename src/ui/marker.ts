/**
 * Works out where to draw the mark on the selected part: a ring round it (or a pin on its centre
 * when it is too big to ring), a short leader line, and a name label at the end of the line. The
 * label goes to whichever corner keeps it on screen and clear of the page's panels; on a screen
 * too narrow for any corner (a long name on a phone) it goes straight above or below the part,
 * slid sideways to fit. Plain numbers in and out, in CSS pixels.
 */

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface MarkerLayout {
  /** "ring" circles the whole part; "pin" marks the centre of a part too big to circle. */
  kind: 'ring' | 'pin';
  ringRadius: number;
  line: { x1: number; y1: number; x2: number; y2: number };
  /** Top-left corner of the label. */
  label: { left: number; top: number };
  /**
   * False when no place for the label is both on screen and clear of the page's panels: it is then
   * left out (with its leader line) rather than drawn half under a panel. The ring stays, and the
   * selected part's card names the part.
   */
  labelClear: boolean;
}

/** Space between the part and its ring. */
export const RING_GAP = 6;
/** The ring never gets smaller than this, so it stays easy to see round a tiny part. */
export const RING_MIN_RADIUS = 14;
/** A part wider than this on screen gets a pin on its centre instead of a ring round it. */
export const RING_MAX_RADIUS = 96;
export const PIN_RADIUS = 9;
/** Length of the leader line, measured along each axis. */
export const LEADER = 24;
/** Smallest gap between the label and the edge of the window. */
const VIEW_MARGIN = 4;

const DIAGONAL = Math.SQRT1_2;
/** Corners tried for the label, in order of preference: up-right, up-left, down-right, down-left. */
const CORNERS: [number, number][] = [
  [1, -1],
  [-1, -1],
  [1, 1],
  [-1, 1],
];

const overlaps = (a: Rect, b: Rect): boolean => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

export function layoutMarker(
  spot: { x: number; y: number; radius: number },
  label: { width: number; height: number },
  view: { width: number; height: number },
  obstacles: readonly Rect[],
): MarkerLayout {
  const kind = spot.radius + RING_GAP > RING_MAX_RADIUS ? 'pin' : 'ring';
  const ringRadius = kind === 'pin' ? PIN_RADIUS : Math.max(spot.radius + RING_GAP, RING_MIN_RADIUS);

  const candidates = CORNERS.map(([dx, dy]) => {
    const x1 = spot.x + dx * ringRadius * DIAGONAL;
    const y1 = spot.y + dy * ringRadius * DIAGONAL;
    const x2 = x1 + dx * LEADER;
    const y2 = y1 + dy * LEADER;
    const left = dx > 0 ? x2 : x2 - label.width;
    const top = dy > 0 ? y2 : y2 - label.height;
    const box: Rect = { left, top, right: left + label.width, bottom: top + label.height };
    const onScreen = box.left >= VIEW_MARGIN && box.top >= VIEW_MARGIN && box.right <= view.width - VIEW_MARGIN && box.bottom <= view.height - VIEW_MARGIN;
    const clear = !obstacles.some((obstacle) => overlaps(box, obstacle));
    return { line: { x1, y1, x2, y2 }, label: { left, top }, onScreen, clear };
  });
  // Straight above and straight below, with the label slid sideways until it is on screen.
  const slack = Math.max(view.width - label.width - VIEW_MARGIN * 2, 0);
  const slidLeft = VIEW_MARGIN + Math.min(Math.max(spot.x - label.width / 2 - VIEW_MARGIN, 0), slack);
  for (const dy of [-1, 1]) {
    const y1 = spot.y + dy * ringRadius;
    const y2 = y1 + dy * LEADER;
    const top = dy > 0 ? y2 : y2 - label.height;
    const box: Rect = { left: slidLeft, top, right: slidLeft + label.width, bottom: top + label.height };
    const onScreen = box.left >= VIEW_MARGIN && box.top >= VIEW_MARGIN && box.right <= view.width - VIEW_MARGIN && box.bottom <= view.height - VIEW_MARGIN;
    const clear = !obstacles.some((obstacle) => overlaps(box, obstacle));
    // The leader ends on the label, as near to straight up or down as the label allows.
    const x2 = Math.min(Math.max(spot.x, box.left + Math.min(8, label.width / 2)), box.right - Math.min(8, label.width / 2));
    candidates.push({ line: { x1: spot.x, y1, x2, y2 }, label: { left: slidLeft, top }, onScreen, clear });
  }
  const chosen = candidates.find((candidate) => candidate.onScreen && candidate.clear) ?? candidates.find((candidate) => candidate.onScreen) ?? candidates[0];
  // CORNERS is never empty, so there is always a first candidate; the fallback only satisfies the type checker.
  return {
    kind,
    ringRadius,
    line: chosen?.line ?? { x1: spot.x, y1: spot.y, x2: spot.x, y2: spot.y },
    label: chosen?.label ?? { left: spot.x, top: spot.y },
    labelClear: !!chosen && chosen.onScreen && chosen.clear,
  };
}
