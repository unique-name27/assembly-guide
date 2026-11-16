/**
 * Tells a click (or tap) from a drag. A press is a click only when the pointer stayed close to
 * where it went down for the WHOLE gesture: a drag that wanders off to turn the model and happens
 * to end near its start is still a drag.
 */

/** A press that travels further than this from where it started, in CSS pixels, is a drag. */
export const CLICK_SLOP_PX = 6;

export interface Press {
  /** Which pointer (mouse, finger or pen) went down. */
  id: number;
  x: number;
  y: number;
  /** The furthest the pointer has been from (x, y) so far, in CSS pixels. */
  travel: number;
}

export function startPress(id: number, x: number, y: number): Press {
  return { id, x, y, travel: 0 };
}

/** Records where the pointer is now; call it for every move and for the release. */
export function trackPress(press: Press, x: number, y: number): void {
  press.travel = Math.max(press.travel, Math.hypot(x - press.x, y - press.y));
}

/** True when the press never left the small area around its start. */
export function isClick(press: Press, slopPx = CLICK_SLOP_PX): boolean {
  return press.travel <= slopPx;
}
