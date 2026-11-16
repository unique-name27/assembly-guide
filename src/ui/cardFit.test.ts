import { describe, expect, it } from 'vitest';
import { placeCard, TIGHT_NEEDS_PX } from './cardFit';

// The figures are the ones the page measures on the stand-in (dock top, the open move buttons, the panel's right edge).
describe('where the selected part\'s card goes', () => {
  it('960 x 540: above the dock, tight; beside the open move buttons, down to the dock', () => {
    expect(placeCard(540, 414, null, 316, true)).toEqual({ layout: 'tight', floorPx: 414, rightPx: null });
    expect(placeCard(540, 414, { topPx: 257, leftPx: 750 }, 316, true)).toEqual({ layout: 'tight', floorPx: 414, rightPx: 742 });
  });

  it('900 x 540, the dock on three rows: the card has 342 px wherever it stands, so it is the strip, buttons open or put away', () => {
    // Before: tight with floorPx 366 in both cases, 342 px for a card that needs 372.
    expect(placeCard(540, 366, null, 316, true)).toEqual({ layout: 'strip', floorPx: 366, rightPx: null });
    // Beside the open buttons, so that what "More" opens has the height down to the dock.
    expect(placeCard(540, 366, { topPx: 209, leftPx: 706 }, 316, true)).toEqual({ layout: 'strip', floorPx: 366, rightPx: 698 });
  });

  it('800 x 500, and 760 x 490 (no width beside the buttons either): the strip', () => {
    expect(placeCard(500, 326, { topPx: 169, leftPx: 610 }, 284, true)).toEqual({ layout: 'strip', floorPx: 326, rightPx: 602 });
    // No width beside the buttons: across the whole width, stopping above them.
    expect(placeCard(490, 316, { topPx: 159, leftPx: 570 }, 284, true)).toEqual({ layout: 'strip', floorPx: 159, rightPx: null });
    expect(placeCard(490, 316, null, 284, true).layout).toBe('strip');
  });

  it('is decided from the height the card gets after it is placed: beside the buttons with room enough stays a card', () => {
    const place = placeCard(600, 474, { topPx: 317, leftPx: 814 }, 316, true);
    expect(place).toEqual({ layout: 'tight', floorPx: 474, rightPx: 806 });
    expect(place.floorPx - 24).toBeGreaterThanOrEqual(TIGHT_NEEDS_PX);
    // One pixel less room than the tight card needs: the strip.
    expect(placeCard(540, TIGHT_NEEDS_PX + 23, null, 316, true).layout).toBe('strip');
    expect(placeCard(540, TIGHT_NEEDS_PX + 24, null, 316, true).layout).toBe('tight');
  });

  it('a tall window keeps the roomy card, and the tight one above open buttons', () => {
    expect(placeCard(900, 726, null, 316, true).layout).toBe('roomy');
    expect(placeCard(720, 594, { topPx: 437, leftPx: 1070 }, 316, true)).toEqual({ layout: 'tight', floorPx: 437, rightPx: null });
  });

  it('where the strip is not allowed (the other modes, a short window) nothing changes', () => {
    expect(placeCard(540, 366, null, 316)).toEqual({ layout: 'tight', floorPx: 366, rightPx: null });
    expect(placeCard(540, 366, { topPx: 209, leftPx: 706 }, 316)).toEqual({ layout: 'tight', floorPx: 366, rightPx: 698 });
  });
});
