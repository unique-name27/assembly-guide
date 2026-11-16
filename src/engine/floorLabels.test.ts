// Checks how tall the FRONT and REAR words are drawn in a free area of a given width.
import { describe, expect, it } from 'vitest';
import { labelHeightPx, narrowShare } from './floorLabels';

describe('narrowShare', () => {
  it('is 0 in a free area of ordinary width and 1 on a phone held upright, with a smooth change between', () => {
    expect(narrowShare(644)).toBe(0);
    expect(narrowShare(480)).toBe(0);
    expect(narrowShare(400)).toBe(1);
    expect(narrowShare(375)).toBe(1);
    expect(narrowShare(440)).toBeCloseTo(0.5, 9);
    let last = 1;
    for (let width = 300; width <= 600; width += 10) {
      expect(narrowShare(width)).toBeLessThanOrEqual(last);
      last = narrowShare(width);
    }
    // Not told a usable width: an ordinary area.
    expect(narrowShare(0)).toBe(0);
    expect(narrowShare(Number.NaN)).toBe(0);
  });
});

describe('labelHeightPx', () => {
  it('is the full size in a free area of ordinary width', () => {
    expect(labelHeightPx(644)).toBe(30); // the wide layout at 960 x 540
    expect(labelHeightPx(484)).toBe(30); // 768 x 900, beside the side panel
    expect(labelHeightPx(480)).toBe(30);
    expect(labelHeightPx(2000)).toBe(30);
  });

  it('is smaller in proportion in a narrow one, so the words take less of the picture from the machine', () => {
    expect(labelHeightPx(400)).toBe(25);
    expect(labelHeightPx(440)).toBeCloseTo(27.5, 9);
    let last = 0;
    for (let width = 200; width <= 700; width += 20) {
      expect(labelHeightPx(width)).toBeGreaterThanOrEqual(last);
      last = labelHeightPx(width);
    }
  });

  it('never goes under 24 px, where its letters would be too small to read (a phone held upright)', () => {
    expect(labelHeightPx(375)).toBe(24);
    expect(labelHeightPx(320)).toBe(24);
    expect(labelHeightPx(1)).toBe(24);
  });

  it('falls back to the full size when it is not told a usable width', () => {
    expect(labelHeightPx(0)).toBe(30);
    expect(labelHeightPx(-5)).toBe(30);
    expect(labelHeightPx(Number.NaN)).toBe(30);
  });
});
