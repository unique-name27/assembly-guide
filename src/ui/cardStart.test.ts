// Where the step card starts, and whether the band with the tool and the torque rests at its foot.
// The heights are the ones measured on the stand-in's first step (a title of two lines, a warning,
// a caution, the band), in CSS pixels.
import { describe, expect, it } from 'vitest';
import { cardIsTight, placeCard, ROOMY_NEEDS_PX, TIGHT_NEEDS_PX, TIGHT_WINDOW_PX } from './cardFit';
import { cardStart, type CardMeasure } from './cardStart';

/** Step 1 at 960 x 540: air 8, title 39, a gap of 6, a warning of 116; the band is 70. */
const step1 = (room: number): CardMeasure => ({ room, air: 8, titleBottom: 47, warningsTop: 53, warningsBottom: 169, band: 70, gap: 4, hasWarning: true });

describe('cardStart', () => {
  it('starts at the top with the band resting at the foot when the title, the warning and the band fit', () => {
    expect(cardStart(step1(339))).toEqual({ lead: 0, pin: true });
    // Exactly enough room: 169 + 4 + 70.
    expect(cardStart(step1(243))).toEqual({ lead: 0, pin: true });
  });

  it('lets the title give way, never the warning or the band: the card starts at its first warning', () => {
    const start = cardStart(step1(242));
    expect(start.pin).toBe(true);
    // The whole title is out of sight (47 px), and the warning starts just under the top edge.
    expect(start.lead).toBe(47);
    expect(53 - start.lead).toBeLessThanOrEqual(8);
    // Still enough for the warning and the band from there: 169 - 47 + 74 = 196.
    expect(cardStart(step1(196))).toEqual({ lead: 47, pin: true });
  });

  it('short by less than the air above the warning: the air gives way before the band does', () => {
    // 169 - 47 + 74 = 196 does not fit 195; with the warning 2 px under the top edge (lead 51) it needs 192.
    // (Before this rule the band left the foot here, and the tool and the torque were below the fold: 640 x 360, step 1 after Next.)
    expect(cardStart(step1(195))).toEqual({ lead: 51, pin: true });
    expect(cardStart(step1(192))).toEqual({ lead: 51, pin: true });
    // The warning's own edge is never flush with the card's.
    expect(53 - cardStart(step1(192)).lead).toBe(2);
  });

  it('on a card too short even for that, still starts at the warning with its air; the band then scrolls with the rest', () => {
    expect(cardStart(step1(191))).toEqual({ lead: 47, pin: false });
    expect(cardStart(step1(60))).toEqual({ lead: 47, pin: false });
  });

  it('never cuts a line of the title in half: the lead is at least the bottom of the title', () => {
    // A card with a lot of air above its first line.
    const start = cardStart({ ...step1(200), air: 20 });
    expect(start.lead).toBeGreaterThanOrEqual(47);
  });

  it('with no band, starts at the top when the title and the warning fit, else at the warning', () => {
    const noBand: CardMeasure = { ...step1(254), band: 0 };
    expect(cardStart(noBand)).toEqual({ lead: 0, pin: false });
    expect(cardStart({ ...noBand, room: 123 })).toEqual({ lead: 47, pin: false });
  });

  it('with no warning, always starts at the top: the band rests at the foot when the title leaves it room', () => {
    const noWarning: CardMeasure = { room: 213, air: 8, titleBottom: 28, warningsTop: 28, warningsBottom: 28, band: 77, gap: 4, hasWarning: false };
    expect(cardStart(noWarning)).toEqual({ lead: 0, pin: true });
    expect(cardStart({ ...noWarning, room: 100 })).toEqual({ lead: 0, pin: false });
    expect(cardStart({ ...noWarning, band: 0 })).toEqual({ lead: 0, pin: false });
  });
});

describe('placeCard', () => {
  it('stands above the dock, or above the open move buttons, while the tight card fits there', () => {
    // No move buttons: the dock is the floor.
    expect(placeCard(657, 591, null, 316)).toEqual({ layout: 'roomy', floorPx: 591, rightPx: null });
    expect(placeCard(540, 474, null, 316)).toEqual({ layout: 'tight', floorPx: 474, rightPx: null });
    // 1280 x 720 and 1366 x 657 with the buttons open: tight, above them.
    expect(placeCard(720, 654, { topPx: 437, leftPx: 1078 }, 316)).toEqual({ layout: 'tight', floorPx: 437, rightPx: null });
    expect(placeCard(657, 591, { topPx: 435, leftPx: 1164 }, 316)).toEqual({ layout: 'tight', floorPx: 435, rightPx: null });
    // Exactly enough room above the buttons: still above them.
    expect(placeCard(657, 591, { topPx: TIGHT_NEEDS_PX + 24, leftPx: 1164 }, 316).rightPx).toBeNull();
  });

  it('stands beside the open move buttons, down to the dock, when even the tight card has no room above them', () => {
    // 960 x 540: 292 px above the buttons, 450 beside them.
    expect(placeCard(540, 474, { topPx: 316, leftPx: 758 }, 316)).toEqual({ layout: 'tight', floorPx: 474, rightPx: 750 });
    // 1280 x 600.
    expect(placeCard(600, 534, { topPx: 376, leftPx: 1078 }, 316)).toEqual({ layout: 'tight', floorPx: 534, rightPx: 1070 });
    expect(placeCard(657, 591, { topPx: TIGHT_NEEDS_PX + 23, leftPx: 1164 }, 316).rightPx).toBe(1156);
  });

  it('stays above the move buttons where there is no width beside them', () => {
    // The panel ends at 316; the card needs 300 px and a gap on both sides.
    expect(placeCard(540, 474, { topPx: 316, leftPx: 631 }, 316)).toEqual({ layout: 'tight', floorPx: 316, rightPx: null });
    expect(placeCard(540, 474, { topPx: 316, leftPx: 632 }, 316).rightPx).toBe(624);
    // A narrow window, where the panel is not at the side and nothing is beside anything.
    expect(placeCard(540, 474, { topPx: 316, leftPx: 300 }, Infinity).rightPx).toBeNull();
  });
});

describe('cardIsTight', () => {
  it('is tight on every window that is not tall, whatever room the card has', () => {
    expect(cardIsTight(540, 428)).toBe(true);
    expect(cardIsTight(TIGHT_WINDOW_PX, 2000)).toBe(true);
  });

  it('is tight on a taller window whose card has less room than the roomy layout needs (the move buttons open at 1280 x 720)', () => {
    // The floor is the top of the move buttons: the card has 413 px.
    expect(cardIsTight(720, 437)).toBe(true);
    // With the move buttons put away the floor is the top of the dock.
    expect(cardIsTight(720, 640)).toBe(false);
    expect(cardIsTight(900, 24 + ROOMY_NEEDS_PX)).toBe(false);
    expect(cardIsTight(900, 24 + ROOMY_NEEDS_PX - 1)).toBe(true);
  });
});
