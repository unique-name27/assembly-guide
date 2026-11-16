// Checks the click-versus-drag decision: it must look at the whole gesture, not just its two ends.
import { describe, expect, it } from 'vitest';
import { CLICK_SLOP_PX, isClick, startPress, trackPress } from './press';

describe('press', () => {
  it('is a click when the pointer does not move', () => {
    const press = startPress(1, 100, 100);
    trackPress(press, 100, 100);
    expect(isClick(press)).toBe(true);
  });

  it('is a click when the pointer only trembles', () => {
    const press = startPress(1, 100, 100);
    for (const [x, y] of [[102, 101], [99, 97], [103, 103], [100, 100]] as const) trackPress(press, x, y);
    expect(press.travel).toBeLessThanOrEqual(CLICK_SLOP_PX);
    expect(isClick(press)).toBe(true);
  });

  it('is a drag when the pointer goes away and comes back to where it started', () => {
    const press = startPress(1, 100, 100);
    for (const [x, y] of [[140, 110], [180, 100], [140, 95], [101, 100]] as const) trackPress(press, x, y);
    expect(press.travel).toBe(80);
    expect(isClick(press)).toBe(false);
  });

  it('is a drag when it ends far from its start', () => {
    const press = startPress(1, 100, 100);
    trackPress(press, 100, 130);
    expect(isClick(press)).toBe(false);
  });

  it('counts exactly the slop distance as a click and anything more as a drag', () => {
    const edge = startPress(1, 0, 0);
    trackPress(edge, CLICK_SLOP_PX, 0);
    expect(isClick(edge)).toBe(true);
    const over = startPress(1, 0, 0);
    trackPress(over, CLICK_SLOP_PX + 0.5, 0);
    expect(isClick(over)).toBe(false);
  });

  it('measures travel as a straight-line distance in any direction', () => {
    const press = startPress(1, 10, 10);
    trackPress(press, 13, 14); // 3-4-5 triangle
    expect(press.travel).toBe(5);
    trackPress(press, 10, 10);
    expect(press.travel).toBe(5); // never shrinks
  });
});
