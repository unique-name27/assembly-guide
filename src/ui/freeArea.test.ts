// Checks that the free area for the 3D picture keeps clear of every panel, on the wide layout
// and on the phone layout.
import { describe, expect, it } from 'vitest';
import { freeArea } from './freeArea';
import type { Rect } from './marker';

const rect = (left: number, top: number, right: number, bottom: number): Rect => ({ left, top, right, bottom });

/** The free rectangle itself, from the margins freeArea() returns. */
const freeRect = (view: { width: number; height: number }, panels: Rect[]): Rect => {
  const insets = freeArea(view, panels);
  return rect(insets.left, insets.top, view.width - insets.right, view.height - insets.bottom);
};
const overlaps = (a: Rect, b: Rect): boolean => a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;

describe('freeArea', () => {
  const wide = { width: 960, height: 540 };
  const panel = rect(12, 12, 316, 528);
  const dock = rect(340, 416, 948, 528);
  const details = rect(668, 12, 948, 250);
  const pad = rect(752, 258, 948, 408);

  it('is the whole window when there are no panels', () => {
    expect(freeArea(wide, [])).toEqual({ left: 0, top: 0, right: 0, bottom: 0 });
  });

  it('starts beside a left-hand panel and above a bottom dock', () => {
    expect(freeArea(wide, [panel, dock])).toEqual({ left: 316, top: 0, right: 0, bottom: 124 });
  });

  it('keeps clear of the details card when a part is selected', () => {
    const free = freeRect(wide, [panel, dock, details]);
    for (const one of [panel, dock, details]) expect(overlaps(free, one)).toBe(false);
    // The room left of the card is better than the low strip under it.
    expect(free).toEqual(rect(316, 0, 668, 416));
  });

  it('keeps clear of the move buttons as well', () => {
    const all = [panel, dock, details, pad];
    const free = freeRect(wide, all);
    for (const one of all) expect(overlaps(free, one)).toBe(false);
    expect(free.right - free.left).toBeGreaterThanOrEqual(300);
    expect(free.bottom - free.top).toBeGreaterThanOrEqual(300);
  });

  it('gives the phone the screen above the bottom stack', () => {
    const phone = { width: 375, height: 812 };
    const strip = rect(8, 560, 367, 620);
    const phoneDock = rect(8, 626, 367, 738);
    const sheet = rect(8, 744, 367, 804);
    expect(freeArea(phone, [phoneDock, sheet])).toEqual({ left: 0, top: 0, right: 0, bottom: 186 });
    expect(freeArea(phone, [strip, phoneDock, sheet])).toEqual({ left: 0, top: 0, right: 0, bottom: 252 });
  });

  it('ignores panels that are outside the window or have no size', () => {
    expect(freeArea(wide, [rect(-400, 0, -10, 540), rect(100, 100, 100, 300), rect(2000, 0, 2400, 540)])).toEqual({ left: 0, top: 0, right: 0, bottom: 0 });
  });

  it('prefers a squarer area to a long thin strip of the same size', () => {
    // A panel across the middle leaves a 960 x 150 strip above and a 500 x 300 block below-left.
    const free = freeRect(wide, [rect(0, 150, 960, 240), rect(500, 240, 960, 540)]);
    expect(free).toEqual(rect(0, 240, 500, 540));
  });

  it('uses a short band across the window rather than giving up (a phone held sideways with its panels open)', () => {
    const small = { width: 480, height: 320 };
    // A strip, a dock and the handle of the parts sheet leave 76 px above them.
    expect(freeArea(small, [rect(8, 76, 472, 312)])).toEqual({ left: 0, top: 0, right: 0, bottom: 244 });
    // Under 48 px there is nothing to show a part in.
    expect(freeArea(small, [rect(0, 40, 480, 320)])).toEqual({ left: 0, top: 0, right: 0, bottom: 0 });
    // A narrow sliver beside a panel is still no use, however tall.
    expect(freeArea(small, [rect(0, 0, 400, 320)])).toEqual({ left: 0, top: 0, right: 0, bottom: 0 });
  });

  it('gives up cleanly when nothing usable is left', () => {
    expect(freeArea(wide, [rect(0, 0, 960, 540)])).toEqual({ left: 0, top: 0, right: 0, bottom: 0 });
    expect(freeArea({ width: 0, height: 0 }, [panel])).toEqual({ left: 0, top: 0, right: 0, bottom: 0 });
  });
});
