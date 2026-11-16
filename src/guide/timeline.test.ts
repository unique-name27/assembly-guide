// Checks the timeline inside a step: weights, the stretch each item gets, when each piece sets off.
import { describe, expect, it } from 'vitest';
import { itemWeight, itemWindows, LOOK_SHARE, pieceTiming, stepDurationMs } from './timeline';

describe('itemWeight', () => {
  it('follows the rules for each kind of item', () => {
    expect(itemWeight('body', 1)).toBe(1);
    expect(itemWeight('body', 2)).toBe(1.25);
    expect(itemWeight('body', 16)).toBe(3);
    expect(itemWeight('numbered', 1)).toBe(1);
    expect(itemWeight('numbered', 9)).toBeCloseTo(4.05, 10);
    expect(itemWeight('numbered', 40)).toBe(6);
    expect(itemWeight('fasteners', 16)).toBeCloseTo(2.8, 10);
    expect(itemWeight('fasteners', 100)).toBe(3);
    expect(itemWeight('cable', 1)).toBe(2);
    expect(itemWeight('cable', 0)).toBe(2); // a cable with no shape still takes its time
    expect(itemWeight('none', 1)).toBe(0);
  });
});

describe('itemWindows', () => {
  it('shares the step after the first 8% in proportion to the weights, in the order written', () => {
    const windows = itemWindows([1, 4.05]);
    expect(windows[0]?.[0]).toBe(LOOK_SHARE);
    expect(windows[0]?.[1]).toBeCloseTo(0.08 + 0.92 / 5.05, 12);
    expect(windows[1]?.[0]).toBe(windows[0]?.[1]);
    expect(windows[1]?.[1]).toBe(1);
  });

  it('fills [0.08, 1] exactly, whatever the weights', () => {
    for (const weights of [[1], [2, 2], [1, 2, 2], [3, 0, 1.25], [0.3, 0.3, 0.3, 0.1], [0, 2]]) {
      const windows = itemWindows(weights);
      const filled = windows.filter(([from, to]) => to > from);
      expect(filled[0]?.[0]).toBe(LOOK_SHARE);
      expect(filled[filled.length - 1]?.[1]).toBe(1);
      filled.forEach((window, at) => {
        if (at > 0) expect(window[0]).toBe(filled[at - 1]?.[1]);
      });
    }
  });

  it('gives an item with no shape an empty stretch where its turn would be', () => {
    expect(itemWindows([3, 0, 1])[1]).toEqual([itemWindows([3, 0, 1])[0]?.[1], itemWindows([3, 0, 1])[0]?.[1]]);
    expect(itemWindows([0])).toEqual([[LOOK_SHARE, LOOK_SHARE]]);
    expect(itemWindows([])).toEqual([]);
  });
});

describe('pieceTiming', () => {
  const window: [number, number] = [0.2, 0.9];

  it('gives a single piece, and a cable, the whole stretch', () => {
    expect(pieceTiming('body', window, 1, 0)).toEqual({ begin: 0.2, span: 0.9 - 0.2 });
    expect(pieceTiming('cable', window, 1, 0)).toEqual({ begin: 0.2, span: 0.9 - 0.2 });
    expect(pieceTiming('none', window, 1, 0)).toEqual({ begin: 0.2, span: 0 });
  });

  it('sends numbered pieces strictly one after another, the last ending exactly at the end of the stretch', () => {
    const k = 9;
    const timings = Array.from({ length: k }, (_, piece) => pieceTiming('numbered', window, k, piece));
    const unit = 0.7 / (k + 0.33);
    timings.forEach((timing, piece) => {
      expect(timing.begin).toBeCloseTo(0.2 + piece * unit, 12);
      expect(timing.span).toBeCloseTo(1.33 * unit, 12);
      // Each sets off as the one before it is two thirds in, and not before.
      if (piece > 0) expect(timing.begin).toBeGreaterThan((timings[piece - 1]?.begin ?? 0) + 0.6 * (timings[piece - 1]?.span ?? 0));
    });
    const last = timings[k - 1];
    expect((last?.begin ?? 0) + (last?.span ?? 0)).toBeCloseTo(0.9, 14);
  });

  it('sends the pieces of a body off as a ripple over the first 45% of the stretch', () => {
    const k = 16;
    const timings = Array.from({ length: k }, (_, piece) => pieceTiming('body', window, k, piece));
    expect(timings[0]?.begin).toBe(0.2);
    expect(timings[k - 1]?.begin).toBeCloseTo(0.2 + 0.45 * 0.7, 12);
    timings.forEach((timing) => expect(timing.span).toBeCloseTo(0.55 * 0.7, 12));
    const last = timings[k - 1];
    expect((last?.begin ?? 0) + (last?.span ?? 0)).toBeCloseTo(0.9, 14);
    expect(pieceTiming('fasteners', window, k, 3)).toEqual(timings[3]);
  });
});

describe('stepDurationMs', () => {
  it('is 0 for a step where nothing moves, and between 1.4 and 5 seconds otherwise', () => {
    expect(stepDurationMs(0)).toBe(0);
    expect(stepDurationMs(0.5)).toBe(1400);
    expect(stepDurationMs(1)).toBe(1400);
    expect(stepDurationMs(1.25)).toBe(1475);
    expect(stepDurationMs(5.05)).toBe(4135);
    expect(stepDurationMs(9)).toBe(5000);
  });
});
