import { describe, expect, it } from 'vitest';
import { colourHex, linearToSrgb } from './colour.mjs';

/** What the STEP reader writes for an authored hex colour: linear light, rounded to 4 places. */
function asRead(hex) {
  return [1, 3, 5].map((at) => {
    const s = parseInt(hex.slice(at, at + 2), 16) / 255;
    const linear = s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    return Math.round(linear * 1e4) / 1e4;
  });
}

describe('colourHex', () => {
  it('gives back the colour the CAD author chose, not a darkened one', () => {
    for (const hex of ['#e8731a', '#151518', '#1f6b3a', '#aeb4bb', '#4f8fcf', '#17171a', '#000000', '#ffffff', '#010203']) {
      expect(colourHex(asRead(hex))).toBe(hex);
    }
  });

  it('survives the 4-place rounding for every 8-bit level', () => {
    for (let level = 0; level < 256; level++) {
      const hex = `#${level.toString(16).padStart(2, '0').repeat(3)}`;
      expect(colourHex(asRead(hex))).toBe(hex);
    }
  });

  it('returns null for a part with no colour and clamps out-of-range values', () => {
    expect(colourHex(null)).toBeNull();
    expect(colourHex([-0.2, 0.5, 1.7])).toBe('#00bcff');
  });
});

describe('linearToSrgb', () => {
  it('keeps the ends fixed and brightens the middle', () => {
    expect(linearToSrgb(0)).toBe(0);
    expect(linearToSrgb(1)).toBeCloseTo(1, 12);
    expect(linearToSrgb(0.5)).toBeCloseTo(0.7354, 4);
  });
});
