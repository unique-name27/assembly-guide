/**
 * The outline of a piece on the canvas, for the question "does this tag lie over the piece in
 * hand?": the piece's box has eight corners, and where those are on the picture the outline is the
 * tightest line round them (their convex hull). A board seen at an angle is a slanted four- or
 * six-sided shape; the upright rectangle round it has empty corners, and in a strip of picture
 * those corners are the room there is, so the rectangle is the wrong thing to keep off. Spots
 * dotted over the piece are the wrong thing too: a tag can lie between two of them and still
 * cover the corner of the board.
 *
 * Pure numbers, CSS pixels. A handful of points per piece, asked when the view has come to rest.
 */

/** Points as x, y, x, y, ... */
export type Flat = readonly number[];

/**
 * The outline round a set of points: its corners in order, going round once (x, y, x, y, ...).
 * Fewer than three points that differ, or points all on one line, give what there is (a point or
 * the two ends of the line).
 */
export function outlineOf(points: Flat): number[] {
  const count = Math.floor(points.length / 2);
  const order = Array.from({ length: count }, (_, index) => index).sort((a, b) => (points[a * 2] ?? 0) - (points[b * 2] ?? 0) || (points[a * 2 + 1] ?? 0) - (points[b * 2 + 1] ?? 0));
  const x = (index: number): number => points[index * 2] ?? 0;
  const y = (index: number): number => points[index * 2 + 1] ?? 0;
  /** More than 0 when c is to the left of the way from a to b. */
  const turn = (a: number, b: number, c: number): number => (x(b) - x(a)) * (y(c) - y(a)) - (y(b) - y(a)) * (x(c) - x(a));
  const half = (list: readonly number[]): number[] => {
    const out: number[] = [];
    for (const index of list) {
      while (out.length >= 2 && turn(out[out.length - 2] ?? 0, out[out.length - 1] ?? 0, index) <= 1e-9) out.pop();
      out.push(index);
    }
    out.pop();
    return out;
  };
  // The same point twice is one point.
  const unique = order.filter((index, at) => at === 0 || x(index) !== x(order[at - 1] ?? 0) || y(index) !== y(order[at - 1] ?? 0));
  if (unique.length < 3) return unique.flatMap((index) => [x(index), y(index)]);
  const round = [...half(unique), ...half([...unique].reverse())];
  // All on one line: its two ends.
  const corners = round.length >= 3 ? round : [unique[0] ?? 0, unique[unique.length - 1] ?? 0];
  return corners.flatMap((index) => [x(index), y(index)]);
}

/** True when the two stretches a-b and c-d cross or touch. */
function crosses(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): boolean {
  const side = (px: number, py: number, qx: number, qy: number, rx: number, ry: number): number => (qx - px) * (ry - py) - (qy - py) * (rx - px);
  const d1 = side(cx, cy, dx, dy, ax, ay);
  const d2 = side(cx, cy, dx, dy, bx, by);
  const d3 = side(ax, ay, bx, by, cx, cy);
  const d4 = side(ax, ay, bx, by, dx, dy);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  const on = (px: number, py: number, qx: number, qy: number, rx: number, ry: number): boolean => rx >= Math.min(px, qx) && rx <= Math.max(px, qx) && ry >= Math.min(py, qy) && ry <= Math.max(py, qy);
  return (d1 === 0 && on(cx, cy, dx, dy, ax, ay)) || (d2 === 0 && on(cx, cy, dx, dy, bx, by)) || (d3 === 0 && on(ax, ay, bx, by, cx, cy)) || (d4 === 0 && on(ax, ay, bx, by, dx, dy));
}

/** True when a point is inside an outline (as outlineOf gives it) or on its edge. */
export function insideOutline(outline: Flat, px: number, py: number): boolean {
  const count = Math.floor(outline.length / 2);
  if (count < 3) return false;
  let sign = 0;
  for (let at = 0; at < count; at++) {
    const ax = outline[at * 2] ?? 0;
    const ay = outline[at * 2 + 1] ?? 0;
    const bx = outline[((at + 1) % count) * 2] ?? 0;
    const by = outline[((at + 1) % count) * 2 + 1] ?? 0;
    const side = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
    if (side === 0) continue;
    if (sign === 0) sign = side > 0 ? 1 : -1;
    else if (side > 0 !== sign > 0) return false;
  }
  return true;
}

/**
 * True when an upright rectangle (a tag) and an outline (a piece on the picture) share any part of
 * the canvas: a corner of either inside the other, or an edge of one across an edge of the other.
 */
export function boxMeetsOutline(outline: Flat, left: number, top: number, right: number, bottom: number): boolean {
  const count = Math.floor(outline.length / 2);
  if (count === 0) return false;
  const inBox = (px: number, py: number): boolean => px >= left && px <= right && py >= top && py <= bottom;
  for (let at = 0; at < count; at++) if (inBox(outline[at * 2] ?? 0, outline[at * 2 + 1] ?? 0)) return true;
  const corners = [left, top, right, top, right, bottom, left, bottom];
  for (let at = 0; at < 4; at++) if (insideOutline(outline, corners[at * 2] ?? 0, corners[at * 2 + 1] ?? 0)) return true;
  if (count < 2) return false;
  for (let at = 0; at < count; at++) {
    const ax = outline[at * 2] ?? 0;
    const ay = outline[at * 2 + 1] ?? 0;
    const bx = outline[((at + 1) % count) * 2] ?? 0;
    const by = outline[((at + 1) % count) * 2 + 1] ?? 0;
    for (let edge = 0; edge < 4; edge++) {
      const cx = corners[edge * 2] ?? 0;
      const cy = corners[edge * 2 + 1] ?? 0;
      const dx = corners[((edge + 1) % 4) * 2] ?? 0;
      const dy = corners[((edge + 1) % 4) * 2 + 1] ?? 0;
      if (crosses(ax, ay, bx, by, cx, cy, dx, dy)) return true;
    }
  }
  return false;
}
