// Checks the timing of the blow-up that plays by itself: it is always over within ten seconds of
// the page starting to load, however late the model arrives.
import { describe, expect, it } from 'vitest';
import { AUTOPLAY_HOLD_MS, AUTOPLAY_LATEST_MS, AUTOPLAY_MIN_MS, AUTOPLAY_MS, AUTOPLAY_SHORTEST_MS, planAutoplay } from './autoplay';

/** When the blow-up ends, in milliseconds since the page started to load. */
const endOf = (nowMs: number): number => {
  const plan = planAutoplay(nowMs, true);
  return nowMs + plan.holdMs + plan.playMs;
};

describe('planAutoplay', () => {
  it('plays the full blow-up after the full pause when the model arrives early', () => {
    expect(planAutoplay(1200, true)).toEqual({ holdMs: AUTOPLAY_HOLD_MS, playMs: AUTOPLAY_MS });
    expect(planAutoplay(3100, true)).toEqual({ holdMs: AUTOPLAY_HOLD_MS, playMs: AUTOPLAY_MS });
  });

  it('shortens the blow-up, then the pause, as the model arrives later', () => {
    const at4s = planAutoplay(4000, true);
    expect(at4s.holdMs).toBe(AUTOPLAY_HOLD_MS);
    expect(at4s.playMs).toBeLessThan(AUTOPLAY_MS);
    expect(at4s.playMs).toBeGreaterThan(AUTOPLAY_MIN_MS);
    const at7s = planAutoplay(7000, true);
    expect(at7s.playMs).toBe(AUTOPLAY_MIN_MS);
    expect(at7s.holdMs).toBeLessThan(AUTOPLAY_HOLD_MS);
    expect(at7s.holdMs).toBeGreaterThan(0);
    expect(planAutoplay(7600, true)).toEqual({ holdMs: 0, playMs: AUTOPLAY_MIN_MS });
  });

  it('plays a shorter blow-up still when the model arrives after 8.1 seconds', () => {
    const late = planAutoplay(8600, true);
    expect(late.holdMs).toBe(0);
    expect(late.playMs).toBe(AUTOPLAY_LATEST_MS - 8600);
    expect(late.playMs).toBeGreaterThanOrEqual(AUTOPLAY_SHORTEST_MS);
    expect(late.playMs).toBeLessThan(AUTOPLAY_MIN_MS);
  });

  it('plays nothing when there is no time left: the model is shown blown apart at once', () => {
    expect(planAutoplay(AUTOPLAY_LATEST_MS - AUTOPLAY_SHORTEST_MS + 1, true)).toEqual({ holdMs: 0, playMs: 0 });
    expect(planAutoplay(9500, true)).toEqual({ holdMs: 0, playMs: 0 });
    expect(planAutoplay(25000, true)).toEqual({ holdMs: 0, playMs: 0 });
  });

  it('is over within ten seconds of the page starting to load, whenever the model arrives before then', () => {
    for (let nowMs = 0; nowMs < 10000; nowMs += 50) {
      const plan = planAutoplay(nowMs, true);
      expect(plan.holdMs).toBeGreaterThanOrEqual(0);
      expect(plan.playMs === 0 || plan.playMs >= AUTOPLAY_SHORTEST_MS).toBe(true);
      // 400 ms to spare for the last frames to be drawn.
      expect(endOf(nowMs)).toBeLessThanOrEqual(Math.max(nowMs, AUTOPLAY_LATEST_MS));
      expect(endOf(nowMs)).toBeLessThanOrEqual(10000);
    }
  });

  it('does not end sooner for a model that arrived a little later, while there is still a blow-up to play', () => {
    let last = 0;
    for (let nowMs = 0; nowMs <= AUTOPLAY_LATEST_MS - AUTOPLAY_SHORTEST_MS; nowMs += 25) {
      expect(endOf(nowMs)).toBeGreaterThanOrEqual(last - 1e-9);
      last = endOf(nowMs);
    }
  });

  it('has no deadline for a guide opened later in the same visit', () => {
    expect(planAutoplay(60000, false)).toEqual({ holdMs: AUTOPLAY_HOLD_MS, playMs: AUTOPLAY_MS });
  });
});
