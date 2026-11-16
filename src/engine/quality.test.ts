import { describe, expect, it } from 'vitest';
import { createGovernor, createMotionMeter, FOLLOW_MS, forcedTier, isSoftwareRenderer, motionSample, msaaFor, pixelRatioFor, SLOW_FRAME_MS_UNTIMED, startTier, tierNamed, tierToRemember, TIERS, type FrameTiming, type Tier, type Verdict } from './quality';

/** Feeds the same frame over and over and returns the first verdict, with the frame it came on. */
function feed(governor: ReturnType<typeof createGovernor>, tier: Tier, frameMs: number, gpuMs: number | null, frames: number): { verdict: Verdict; after: number } {
  for (let i = 1; i <= frames; i++) {
    const verdict = governor.add({ frameMs, gpuMs }, tier);
    if (verdict) return { verdict, after: i };
  }
  return { verdict: null, after: frames };
}

describe('the tiers', () => {
  it('low draws straight to the screen: no extra passes, no edge smoothing, no shadow map, one pixel per pixel', () => {
    expect(TIERS.low).toMatchObject({ post: false, msaa: 0, shadowMap: 0, occlusion: false, pixelRatioCap: 1, coat: false });
  });

  it('medium adds shadows and edge smoothing; high adds the soft shading and a pixel ratio up to 2', () => {
    expect(TIERS.medium.shadowMap).toBeGreaterThan(0);
    expect(TIERS.medium.msaa).toBeGreaterThan(0);
    expect(TIERS.medium.occlusion).toBe(false);
    expect(TIERS.high.occlusion).toBe(true);
    expect(TIERS.high.pixelRatioCap).toBe(2);
  });

  it('reads a forced tier from the address', () => {
    expect(forcedTier('?q=low')).toBe('low');
    expect(forcedTier('?look=night&q=HIGH')).toBe('high');
    expect(forcedTier('?q=ultra')).toBeNull();
    expect(forcedTier('')).toBeNull();
    expect(tierNamed(' medium ')).toBe('medium');
  });
});

describe('pixel ratio and edge smoothing', () => {
  const HD = 1920 * 1080;

  it('never draws more than one pixel per pixel on low, whatever the screen', () => {
    expect(pixelRatioFor('low', 3, HD)).toBe(1);
    expect(pixelRatioFor('low', 1, HD)).toBe(1);
  });

  it('follows the screen up to the tier cap', () => {
    expect(pixelRatioFor('high', 1, HD)).toBe(1);
    expect(pixelRatioFor('high', 1.5, HD)).toBe(1.5);
    expect(pixelRatioFor('high', 3, HD)).toBe(2);
    expect(pixelRatioFor('medium', 3, HD)).toBe(1.5);
  });

  it('comes down on a very large window so the pixels drawn stay within the tier budget', () => {
    const huge = 5120 * 1440;
    const ratio = pixelRatioFor('high', 2, huge);
    expect(ratio).toBeLessThan(2);
    expect(huge * ratio * ratio).toBeLessThanOrEqual(TIERS.high.maxPixels * 1.0001);
  });

  it('smooths edges only where it is affordable', () => {
    expect(msaaFor('low', 1, HD)).toBe(0);
    expect(msaaFor('medium', 1, HD)).toBe(4);
    expect(msaaFor('high', 1, HD)).toBe(4);
    expect(msaaFor('high', 2, HD)).toBe(0); // dense enough already, and four times the pixels
    expect(msaaFor('high', 1, 3840 * 2160)).toBe(0); // too many pixels
    expect(msaaFor('high', 1, HD, true)).toBe(0);
  });
});

describe('where a device starts', () => {
  it('starts on low when the browser draws 3D without a graphics chip', () => {
    expect(isSoftwareRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)')).toBe(true);
    expect(isSoftwareRenderer('llvmpipe (LLVM 15.0.7, 256 bits)')).toBe(true);
    expect(isSoftwareRenderer('ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0)')).toBe(true);
    expect(isSoftwareRenderer('ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe(false);
    expect(startTier('SwiftShader', 'high')).toBe('low');
  });

  it('starts where this browser settled last time, else on high', () => {
    const intel = 'ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)';
    expect(startTier(intel, 'medium')).toBe('medium');
    expect(startTier(intel, null)).toBe('high');
    expect(startTier(intel, 'nonsense')).toBe('high');
  });

  it('starts on medium with reduced motion when nothing is remembered, because little moves to judge the device by', () => {
    const intel = 'ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)';
    expect(startTier(intel, null, true)).toBe('medium');
    expect(startTier(intel, 'nonsense', true)).toBe('medium');
    // What was remembered still counts, and no graphics chip still means low.
    expect(startTier(intel, 'high', true)).toBe('high');
    expect(startTier(intel, 'low', true)).toBe('low');
    expect(startTier('SwiftShader', null, true)).toBe('low');
  });

  it('does not keep for good a tier that was judged without graphics time: the next visit starts one tier above it', () => {
    const apple = 'Apple GPU';
    expect(tierToRemember('low', false)).toBe('low');
    expect(tierToRemember('low', true)).toBe('low?');
    expect(startTier(apple, tierToRemember('low', true))).toBe('medium');
    expect(startTier(apple, tierToRemember('medium', true))).toBe('high');
    expect(startTier(apple, tierToRemember('high', true))).toBe('high');
    // A tier judged with graphics time is where the next visit starts.
    expect(startTier(apple, tierToRemember('low', false))).toBe('low');
    expect(startTier(apple, ' medium? ')).toBe('high');
    expect(startTier(apple, '?')).toBe('high');
  });
});

describe('the governor', () => {
  it('leaves a tier alone while frames are quick', () => {
    expect(feed(createGovernor(), 'high', 16.7, null, 600).verdict).toBeNull();
    expect(feed(createGovernor(), 'high', 8, 6, 600).verdict).toBeNull();
  });

  it('steps down within about a quarter of a second of slow frames', () => {
    const { verdict, after } = feed(createGovernor(), 'high', 34, 14, 100);
    expect(verdict).toBe('down');
    expect(after).toBeLessThanOrEqual(15);
    const untimed = feed(createGovernor(), 'high', 50, null, 100);
    expect(untimed.verdict).toBe('down');
    expect(untimed.after).toBeLessThanOrEqual(15);
  });

  it('without graphics time, does not call a steady 30 frames a second slow (a power-saving phone, a 30 Hz screen)', () => {
    expect(SLOW_FRAME_MS_UNTIMED).toBeGreaterThan(1000 / 30 + 5);
    // 33.3 ms a frame for a minute, with the odd frame a little late: the tier stays, on every tier.
    for (const tier of ['high', 'medium'] as const) {
      const governor = createGovernor();
      let verdict: Verdict = null;
      for (let i = 0; i < 1800 && !verdict; i++) verdict = governor.add({ frameMs: i % 7 === 0 ? 36 : 33.4, gpuMs: null }, tier);
      expect(verdict).toBeNull();
    }
    // The same cadence with the graphics chip really busy is still slow.
    expect(feed(createGovernor(), 'high', 33.4, 20, 100).verdict).toBe('down');
    // Clearly worse than 30 a second (about 22 a second) is slow, graphics time or not.
    expect(feed(createGovernor(), 'high', 45, null, 100).verdict).toBe('down');
  });

  it('says when a step down was judged without graphics time', () => {
    const plain = createGovernor();
    expect(plain.lastVerdictUntimed()).toBe(false);
    expect(feed(plain, 'high', 60, null, 100).verdict).toBe('down');
    expect(plain.lastVerdictUntimed()).toBe(true);
    const verySlow = createGovernor();
    expect(feed(verySlow, 'medium', 250, null, 100).verdict).toBe('down');
    expect(verySlow.lastVerdictUntimed()).toBe(true);
    const timed = createGovernor();
    expect(feed(timed, 'high', 16.7, 14, 100).verdict).toBe('down');
    expect(timed.lastVerdictUntimed()).toBe(false);
    // A later step up (only possible with graphics time) clears it.
    expect(feed(plain, 'low', 16.7, 1.5, 2000).verdict).toBe('up');
    expect(plain.lastVerdictUntimed()).toBe(false);
  });

  it('steps down after a handful of frames when they are very slow (no graphics chip)', () => {
    const { verdict, after } = feed(createGovernor(), 'medium', 250, null, 100);
    expect(verdict).toBe('down');
    expect(after).toBeLessThanOrEqual(7);
  });

  it('ignores the first frames after a reset, which compile shaders', () => {
    const governor = createGovernor();
    expect(feed(governor, 'high', 400, null, 3).verdict).toBeNull();
    expect(governor.reading().frames).toBe(0);
    expect(feed(governor, 'high', 16.7, null, 200).verdict).toBeNull();
  });

  it('trusts the graphics time over the frame time when the browser reports it', () => {
    // Frames 33 ms apart because the screen or the input is slow, while the chip is nearly idle: not slow.
    expect(feed(createGovernor(), 'high', 33, 3, 60).verdict).toBeNull();
    // Frames on time but the chip working 14 ms of every 16: too close to the edge.
    expect(feed(createGovernor(), 'high', 16.7, 14, 60).verdict).toBe('down');
  });

  it('does not let one long frame cost a good computer its tier', () => {
    // No graphics time: 400 ms once (the browser was busy with something else), quick frames around it.
    const plain = createGovernor();
    expect(feed(plain, 'high', 16.7, null, 8).verdict).toBeNull();
    expect(plain.add({ frameMs: 400, gpuMs: null }, 'high')).toBeNull();
    expect(feed(plain, 'high', 16.7, null, 60).verdict).toBeNull();
    // With graphics time: one frame where the chip took 100 ms (new shaders), then 5 ms again.
    const timed = createGovernor();
    expect(feed(timed, 'high', 16.7, 5, 8).verdict).toBeNull();
    expect(timed.add({ frameMs: 120, gpuMs: 100 }, 'high')).toBeNull();
    expect(feed(timed, 'high', 16.7, 5, 60).verdict).toBeNull();
    // Three slow frames in a row are still not "every one of the last four".
    const three = createGovernor();
    expect(feed(three, 'high', 16.7, null, 8).verdict).toBeNull();
    expect(feed(three, 'high', 300, null, 3).verdict).toBeNull();
    expect(feed(three, 'high', 16.7, null, 60).verdict).toBeNull();
  });

  it('does not blame the tier for slow frames when the graphics chip is nearly idle', () => {
    // Frames 200 ms apart, the chip working 3 ms of each: something else is slow, and a lower tier would not help.
    expect(feed(createGovernor(), 'high', 200, 3, 60).verdict).toBeNull();
  });

  it('never goes below low', () => {
    expect(feed(createGovernor(), 'low', 400, null, 200).verdict).toBeNull();
  });

  it('steps up only when the graphics time is known and leaves plenty of room', () => {
    expect(feed(createGovernor(), 'medium', 16.7, null, 1000).verdict).toBeNull();
    const { verdict, after } = feed(createGovernor(), 'medium', 16.7, 1.5, 1000);
    expect(verdict).toBe('up');
    expect(after).toBeGreaterThan(60);
    expect(feed(createGovernor(), 'high', 16.7, 1.5, 1000).verdict).toBeNull();
  });

  it('does not climb back to a tier that proved too slow in this visit', () => {
    const governor = createGovernor();
    expect(feed(governor, 'high', 60, null, 100).verdict).toBe('down');
    expect(feed(governor, 'medium', 16.7, 1.5, 2000).verdict).toBeNull();
    // ...but below that ceiling it may still move up.
    expect(feed(governor, 'low', 16.7, 1.5, 2000).verdict).toBe('up');
  });
});

describe('what a frame says about the speed of the device', () => {
  /** Feeds the governor the same frame over and over, as the stage does, and returns the first verdict. */
  const run = (timing: FrameTiming, frames: number, tier: Tier = 'high'): { verdict: Verdict; counted: number } => {
    const governor = createGovernor();
    let counted = 0;
    for (let i = 0; i < frames; i++) {
      const sample = motionSample(timing);
      if (!sample) continue;
      counted += 1;
      const verdict = governor.add(sample, tier);
      if (verdict) return { verdict, counted };
    }
    return { verdict: null, counted };
  };

  it('judges a frame that the one before it asked for by the gap between the two', () => {
    expect(motionSample({ chained: true, gapMs: 16.7, waitedMs: 16.7, askedAfterMs: 0, gpuMs: null })).toEqual({ frameMs: 16.7, gpuMs: null });
    expect(run({ chained: true, gapMs: 16.7, waitedMs: 16.7, askedAfterMs: 0, gpuMs: null }, 600).verdict).toBeNull();
    expect(run({ chained: true, gapMs: 50, waitedMs: 50, askedAfterMs: 0, gpuMs: null }, 100).verdict).toBe('down');
  });

  it('does not take the pace of the input for the pace of the device: 15 frames 60 ms apart that each waited a moment give no verdict', () => {
    // A notched mouse wheel, a held arrow key with a slow key repeat, a slow drag: one frame for
    // each event, 60 ms apart, each drawn within a screen refresh of being asked for. No graphics time.
    const wheel: FrameTiming = { chained: false, gapMs: 60, waitedMs: 6, askedAfterMs: 54, gpuMs: null };
    expect(motionSample(wheel)).toEqual({ frameMs: 6, gpuMs: null });
    expect(run(wheel, 15)).toEqual({ verdict: null, counted: 15 });
    // Not after a minute of it either, on any tier, and not at the slowest key repeat that still counts as one stretch.
    expect(run(wheel, 1000).verdict).toBeNull();
    expect(run(wheel, 1000, 'medium').verdict).toBeNull();
    expect(run({ chained: false, gapMs: 99, waitedMs: 16.7, askedAfterMs: 82, gpuMs: null }, 1000).verdict).toBeNull();
    // Judged by the gap, as it used to be, the same frames cost the device its tier within 15 of them.
    expect(run({ chained: true, gapMs: 60, waitedMs: 6, askedAfterMs: 54, gpuMs: null }, 15).verdict).toBe('down');
  });

  it('does call the device slow when such frames each waited 50 ms to be drawn', () => {
    // The view is being dragged and the device cannot keep up: every frame is asked for at once and drawn 50 ms later.
    const drag: FrameTiming = { chained: false, gapMs: 52, waitedMs: 50, askedAfterMs: 2, gpuMs: null };
    const { verdict, counted } = run(drag, 100);
    expect(verdict).toBe('down');
    expect(counted).toBeLessThanOrEqual(15);
    // A device slower than ten frames a second is judged too (its frames are more than 100 ms apart).
    const crawl = run({ chained: false, gapMs: 180, waitedMs: 175, askedAfterMs: 5, gpuMs: null }, 100, 'medium');
    expect(crawl.verdict).toBe('down');
    expect(crawl.counted).toBeLessThanOrEqual(7);
  });

  it('says nothing about a frame that was asked for after a pause', () => {
    // Separate key presses: each frame is asked for long after the one before it.
    expect(motionSample({ chained: false, gapMs: 400, waitedMs: 8, askedAfterMs: 392, gpuMs: null })).toBeNull();
    expect(motionSample({ chained: false, gapMs: FOLLOW_MS + 60, waitedMs: 60, askedAfterMs: FOLLOW_MS, gpuMs: 3 })).toBeNull();
    // Even a long wait then says nothing: the page may have been busy with something else.
    expect(run({ chained: false, gapMs: 700, waitedMs: 300, askedAfterMs: 400, gpuMs: null }, 100)).toEqual({ verdict: null, counted: 0 });
  });

  it('still goes by the graphics time when the browser reports it', () => {
    // Wheel notches 60 ms apart with the chip working 14 ms on each frame: too slow, whatever the wait.
    expect(run({ chained: false, gapMs: 60, waitedMs: 6, askedAfterMs: 54, gpuMs: 14 }, 100).verdict).toBe('down');
    // The same with the chip nearly idle: fine, and after enough of them there is room for the next tier up.
    expect(run({ chained: false, gapMs: 60, waitedMs: 6, askedAfterMs: 54, gpuMs: 2 }, 60).verdict).toBeNull();
    expect(run({ chained: false, gapMs: 60, waitedMs: 6, askedAfterMs: 54, gpuMs: 2 }, 1000, 'medium').verdict).toBe('up');
    // A wait that the clock puts a hair before the asking counts as no wait.
    expect(motionSample({ chained: false, gapMs: 20, waitedMs: -0.4, askedAfterMs: 20, gpuMs: null })).toEqual({ frameMs: 0, gpuMs: null });
  });
});

describe('the motion meter', () => {
  it('reports the average and the worst frame of the last stretch of motion', () => {
    const meter = createMotionMeter();
    expect(meter.last()).toBeNull();
    for (const frame of [10, 20, 30, 20]) meter.add(frame);
    expect(meter.last()).toEqual({ frames: 4, averageMs: 20, worstMs: 30 });
    meter.end();
    expect(meter.last()).toEqual({ frames: 4, averageMs: 20, worstMs: 30 });
  });

  it('keeps the last real stretch when one or two stray frames follow', () => {
    const meter = createMotionMeter();
    for (const frame of [8, 8, 8]) meter.add(frame);
    meter.end();
    meter.add(500);
    meter.end();
    expect(meter.last()).toEqual({ frames: 3, averageMs: 8, worstMs: 8 });
  });
});
