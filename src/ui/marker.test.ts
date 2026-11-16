// Checks where the ring, leader line and name label of the selected part are put.
import { describe, expect, it } from 'vitest';
import { layoutMarker, LEADER, PIN_RADIUS, RING_GAP, RING_MAX_RADIUS, RING_MIN_RADIUS } from './marker';

const VIEW = { width: 960, height: 540 };
const LABEL = { width: 120, height: 26 };

describe('layoutMarker', () => {
  it('rings a small part with a little space round it', () => {
    const layout = layoutMarker({ x: 500, y: 300, radius: 40 }, LABEL, VIEW, []);
    expect(layout.kind).toBe('ring');
    expect(layout.ringRadius).toBe(40 + RING_GAP);
  });

  it('never draws a ring too small to see', () => {
    expect(layoutMarker({ x: 500, y: 300, radius: 2 }, LABEL, VIEW, []).ringRadius).toBe(RING_MIN_RADIUS);
  });

  it('pins the centre of a part too big to ring', () => {
    const layout = layoutMarker({ x: 500, y: 300, radius: RING_MAX_RADIUS }, LABEL, VIEW, []);
    expect(layout.kind).toBe('pin');
    expect(layout.ringRadius).toBe(PIN_RADIUS);
  });

  it('puts the label up and to the right when there is room, joined to the ring by the leader', () => {
    const layout = layoutMarker({ x: 500, y: 300, radius: 40 }, LABEL, VIEW, []);
    const edge = (40 + RING_GAP) * Math.SQRT1_2;
    expect(layout.line.x1).toBeCloseTo(500 + edge, 9);
    expect(layout.line.y1).toBeCloseTo(300 - edge, 9);
    expect(layout.line.x2).toBeCloseTo(500 + edge + LEADER, 9);
    expect(layout.line.y2).toBeCloseTo(300 - edge - LEADER, 9);
    // The label's bottom-left corner sits on the end of the leader.
    expect(layout.label.left).toBeCloseTo(layout.line.x2, 9);
    expect(layout.label.top + LABEL.height).toBeCloseTo(layout.line.y2, 9);
  });

  it('moves the label to another corner rather than under a panel', () => {
    const card = { left: 668, top: 12, right: 948, bottom: 215 };
    const layout = layoutMarker({ x: 644, y: 237, radius: 60 }, LABEL, VIEW, [card]);
    // Up-right would land on the card, so it goes up-left.
    expect(layout.line.x2).toBeLessThan(644);
    expect(layout.line.y2).toBeLessThan(237);
    expect(layout.label.left + LABEL.width).toBeCloseTo(layout.line.x2, 9);
  });

  it('keeps the label on screen near an edge', () => {
    const topRight = layoutMarker({ x: 930, y: 20, radius: 10 }, LABEL, VIEW, []);
    expect(topRight.label.left).toBeGreaterThanOrEqual(0);
    expect(topRight.label.left + LABEL.width).toBeLessThanOrEqual(VIEW.width);
    expect(topRight.label.top).toBeGreaterThanOrEqual(0);
    expect(topRight.label.top + LABEL.height).toBeLessThanOrEqual(VIEW.height);
  });

  it('puts a long name above the part on a phone, where no corner has room for it', () => {
    const phone = { width: 375, height: 812 };
    const long = { width: 190, height: 26 };
    const layout = layoutMarker({ x: 188, y: 283, radius: 71 }, long, phone, [{ left: 8, top: 566, right: 367, bottom: 804 }]);
    // The whole label is on the screen...
    expect(layout.label.left).toBeGreaterThanOrEqual(0);
    expect(layout.label.left + long.width).toBeLessThanOrEqual(phone.width);
    // ...above the ring, with the leader running from the top of the ring to the label.
    expect(layout.label.top + long.height).toBeCloseTo(283 - (71 + RING_GAP) - LEADER, 9);
    expect(layout.line.x1).toBe(188);
    expect(layout.line.y1).toBeCloseTo(283 - (71 + RING_GAP), 9);
    expect(layout.line.x2).toBeGreaterThanOrEqual(layout.label.left);
    expect(layout.line.x2).toBeLessThanOrEqual(layout.label.left + long.width);
  });

  it('slides that label sideways to stay on screen when the part is near an edge', () => {
    const phone = { width: 375, height: 812 };
    const long = { width: 300, height: 26 };
    const layout = layoutMarker({ x: 300, y: 400, radius: 71 }, long, phone, []);
    // Centred on the part it would run off the right-hand side, so it stops just short of the edge.
    expect(layout.label.left + long.width).toBeCloseTo(371, 9);
    expect(layout.label.left).toBeGreaterThanOrEqual(0);
    expect(layout.line.x2).toBe(300);
  });

  it('still gives an answer when every corner is blocked', () => {
    const everything = { left: 0, top: 0, right: 960, bottom: 540 };
    const layout = layoutMarker({ x: 500, y: 300, radius: 40 }, LABEL, VIEW, [everything]);
    expect(layout.kind).toBe('ring');
    expect(Number.isFinite(layout.label.left)).toBe(true);
  });

  it('says whether the label has a place that is on screen and clear of the panels, so it can be left out when it has none', () => {
    expect(layoutMarker({ x: 500, y: 300, radius: 40 }, LABEL, VIEW, []).labelClear).toBe(true);
    // A panel on the best corner: another corner is clear.
    expect(layoutMarker({ x: 500, y: 300, radius: 40 }, LABEL, VIEW, [{ left: 520, top: 0, right: 960, bottom: 290 }]).labelClear).toBe(true);
    // A short band between a strip above and a sheet below (a phone held sideways): no room for the label at all.
    const strip = { left: 8, top: 8, right: 659, bottom: 64 };
    const sheet = { left: 8, top: 150, right: 659, bottom: 367 };
    expect(layoutMarker({ x: 330, y: 105, radius: 20 }, LABEL, { width: 667, height: 375 }, [strip, sheet]).labelClear).toBe(false);
    expect(layoutMarker({ x: 500, y: 300, radius: 40 }, LABEL, VIEW, [{ left: 0, top: 0, right: 960, bottom: 540 }]).labelClear).toBe(false);
  });
});
