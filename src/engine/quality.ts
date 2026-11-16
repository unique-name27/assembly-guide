/**
 * Quality tiers: how much drawing work the guide asks of the device. The tier is chosen from frame
 * times measured on the device itself while something is moving (the page draws nothing at rest),
 * or forced with ?q=low|medium|high in the address. Everything here is plain numbers in and out;
 * the stage does the measuring and applies the result.
 */

export const TIER_NAMES = ['low', 'medium', 'high'] as const;
export type Tier = (typeof TIER_NAMES)[number];

export interface TierSpec {
  /** Most device pixels drawn per CSS pixel. */
  pixelRatioCap: number;
  /** Most pixels drawn in all, so a very large window never costs more than about a 4K screen. */
  maxPixels: number;
  /** Smoothing of jagged edges (samples per pixel); 0 for none. */
  msaa: number;
  /** True when the picture goes through extra full-screen passes after it is drawn. */
  post: boolean;
  /** Soft darkening where parts meet (ambient occlusion). */
  occlusion: boolean;
  /** Size of the shadow map; 0 for none (a soft patch under the model stands in for the shadow). */
  shadowMap: number;
  /** The clear lacquer on boards. */
  coat: boolean;
}

/**
 * Low must run on a weak built-in graphics chip and when the browser draws 3D without one: the
 * picture is drawn straight to the screen, once, at no more than one device pixel per CSS pixel.
 */
export const TIERS: Record<Tier, TierSpec> = {
  low: { pixelRatioCap: 1, maxPixels: 3.0e6, msaa: 0, post: false, occlusion: false, shadowMap: 0, coat: false },
  medium: { pixelRatioCap: 1.5, maxPixels: 5.2e6, msaa: 4, post: true, occlusion: false, shadowMap: 2048, coat: true },
  high: { pixelRatioCap: 2, maxPixels: 8.3e6, msaa: 4, post: true, occlusion: true, shadowMap: 2048, coat: true },
};

/**
 * Edge smoothing is only used up to about 2560 x 1440 drawn pixels: beyond that its buffers take
 * hundreds of megabytes of graphics memory and it buys little at that density.
 */
const MSAA_MAX_PIXELS = 3.7e6;
const MSAA_MAX_RATIO = 1.75;

export function tierNamed(name: string | null | undefined): Tier | null {
  const wanted = name?.trim().toLowerCase();
  return TIER_NAMES.find((tier) => tier === wanted) ?? null;
}

/** The tier forced in the address (?q=low|medium|high), or null to choose automatically. */
export function forcedTier(search: string): Tier | null {
  try {
    return tierNamed(new URLSearchParams(search).get('q'));
  } catch {
    return null;
  }
}

/** Device pixels drawn per CSS pixel on a tier, for a screen's own ratio and a canvas of `cssPixels`. */
export function pixelRatioFor(tier: Tier, devicePixelRatio: number, cssPixels: number): number {
  const spec = TIERS[tier];
  const screen = devicePixelRatio > 0 ? devicePixelRatio : 1;
  const budget = Math.sqrt(spec.maxPixels / Math.max(1, cssPixels));
  return Math.max(0.5, Math.min(screen, spec.pixelRatioCap, budget));
}

/** Edge-smoothing samples on a tier at a pixel ratio; 0 when the tier has none, the canvas is too big, or it was turned off. */
export function msaaFor(tier: Tier, pixelRatio: number, cssPixels: number, turnedOff = false): number {
  const spec = TIERS[tier];
  if (!spec.msaa || turnedOff || pixelRatio >= MSAA_MAX_RATIO || cssPixels * pixelRatio * pixelRatio > MSAA_MAX_PIXELS) return 0;
  return spec.msaa;
}

/** True when the name of the graphics device says the browser is drawing 3D on the processor, without a graphics chip. */
export function isSoftwareRenderer(gpuName: string): boolean {
  return /swiftshader|llvmpipe|softpipe|software|basic render|warp/i.test(gpuName);
}

/** Written after a remembered tier that was only judged from the time between frames (see tierToRemember). */
const UNSURE_MARK = '?';

/**
 * What to remember for the next visit. A tier the device was moved to from the time between frames
 * alone (the browser does not report graphics time: Safari, Firefox) is marked as unsure, because a
 * battery saver or a slow screen gives the same reading as a slow graphics chip.
 */
export function tierToRemember(tier: Tier, unsure: boolean): string {
  return unsure ? `${tier}${UNSURE_MARK}` : tier;
}

/**
 * The tier to start on when none is forced: low when there is no graphics chip, else the tier this
 * browser settled on last time, else high (a device that cannot keep up is moved down within its
 * first second of motion, and that is remembered).
 *
 * A remembered tier that is marked unsure is not kept for good: the visit starts one tier above
 * it, and comes down again only if this visit's frames are slow too.
 *
 * With reduced motion and nothing remembered the start is medium: little on the page moves then, so
 * there are few frames to judge a slow device by, and medium is the safer place to wait.
 */
export function startTier(gpuName: string, remembered: string | null, reducedMotion = false): Tier {
  if (isSoftwareRenderer(gpuName)) return 'low';
  const text = remembered?.trim() ?? '';
  const unsure = text.endsWith(UNSURE_MARK);
  const tier = tierNamed(unsure ? text.slice(0, -UNSURE_MARK.length) : text);
  if (!tier) return reducedMotion ? 'medium' : 'high';
  return unsure ? (TIER_NAMES[TIER_NAMES.indexOf(tier) + 1] ?? tier) : tier;
}

/** One frame drawn while something was moving. */
export interface FrameSample {
  /** How long the device took over the frame, in milliseconds: see motionSample(). */
  frameMs: number;
  /** Time the graphics chip spent on a recent frame, when the browser can measure it; else null. */
  gpuMs: number | null;
}

/** When a frame was asked for and drawn, as the stage sees it. */
export interface FrameTiming {
  /** True when the frame before this one asked for it (an animation, a camera move): the frames follow one another as fast as the device can draw them. */
  chained: boolean;
  /** Time since the frame before it, in milliseconds. */
  gapMs: number;
  /** How long this frame waited between being asked for and being drawn, in milliseconds. */
  waitedMs: number;
  /** How long after the frame before it this one was asked for, in milliseconds. */
  askedAfterMs: number;
  /** Time the graphics chip spent on a recent frame, when the browser can measure it; else null. */
  gpuMs: number | null;
}

/**
 * A frame that was asked for this soon after the one before it belongs to the same stretch of
 * motion (the view is being dragged, a key is held down, the wheel is turning), even though no
 * animation asked for it.
 */
export const FOLLOW_MS = 100;

/**
 * What a drawn frame says about the device's speed, or null when it says nothing.
 *
 * A frame that the one before it asked for (an animation) is judged by the gap between the two:
 * such frames follow one another as fast as the device draws.
 *
 * A frame that something else asked for (a turn of the mouse wheel, a held arrow key, a drag) is
 * NOT judged by that gap. The gap is then how fast the input arrives: a notched wheel, a slow key
 * repeat or a slow hand give gaps of 40 to 100 ms on the fastest computer, and reading them as
 * slow drawing would step a good device down for good. Such a frame is judged by how long it
 * waited between being asked for and being drawn: on a quick device that is one screen refresh at
 * most, however the input is spaced, and on a device that cannot keep up it is long. It only
 * counts when it was asked for soon after the frame before it; a frame after a pause says nothing.
 */
export function motionSample(timing: FrameTiming): FrameSample | null {
  if (timing.chained) return { frameMs: timing.gapMs, gpuMs: timing.gpuMs };
  if (!(timing.askedAfterMs < FOLLOW_MS)) return null;
  return { frameMs: Math.max(0, timing.waitedMs), gpuMs: timing.gpuMs };
}

export type Verdict = 'down' | 'up' | null;

export interface Governor {
  /** Takes one frame of motion and says whether to change tier. */
  add(sample: FrameSample, tier: Tier): Verdict;
  /** True when the last verdict was reached from the time between frames alone, with no graphics time to go by. */
  lastVerdictUntimed(): boolean;
  /** Forgets what was measured: call after a tier change, a new look or a new model, whose first frames are slow for other reasons. */
  reset(): void;
  /** Smoothed frame time and graphics time so far (null when not measured), and how many frames went into them. */
  reading(): { frameMs: number | null; gpuMs: number | null; frames: number };
}

/** Frames ignored after a reset: the first ones compile shaders and draw shadows. */
const WARM_UP_FRAMES = 3;
/**
 * A tier is called too slow when most of the last frames were slow, not when their average is: one
 * long frame (the browser tidying memory, a part list being built) must not cost a good computer
 * its tier. "Most" is 9 of the last 12; very slow is every one of the last 4.
 */
const SLOW_WINDOW_FRAMES = 12;
const SLOW_IN_WINDOW = 9;
const VERY_SLOW_AFTER_FRAMES = 4;
/** Frames needed (many more) before a tier is called too easy. */
const FAST_AFTER_FRAMES = 90;
/** Slower than about 38 frames a second is too slow; slower than about 12 is very slow. */
const SLOW_FRAME_MS = 26;
const VERY_SLOW_FRAME_MS = 80;
/**
 * Without the graphics chip's own time, the time between frames is all there is, and a phone in a
 * power-saving mode, a 30 Hz screen or a remote desktop caps it at 33 ms however fast the chip is.
 * So there a frame only counts as slow when it is clearly worse than 30 frames a second.
 */
export const SLOW_FRAME_MS_UNTIMED = 40;
/** With the graphics chip's own time: more than this is too slow, less than the second leaves room for the next tier up. */
const SLOW_GPU_MS = 12;
const FAST_GPU_MS = 4;
/** How much each new frame counts in the smoothed times. */
const SMOOTHING = 0.15;

/**
 * Decides when to step a tier down or up. Down: most recent frames took too long (by the graphics
 * chip's own time when the browser reports it, else by the time between frames, and then only when
 * they are clearly worse than 30 frames a second). Up: only when
 * the graphics chip's own time is known and leaves plenty of room, and never back above a tier
 * that already proved too slow in this visit.
 */
export function createGovernor(): Governor {
  let frames = 0;
  let frameMs: number | null = null;
  let gpuMs: number | null = null;
  /** The highest tier still allowed in this visit. */
  let ceiling: Tier = 'high';
  /** The last few frames, newest last. */
  const recent: FrameSample[] = [];
  let untimed = false;

  const reset = () => {
    frames = 0;
    frameMs = null;
    gpuMs = null;
    recent.length = 0;
  };

  return {
    add(sample, tier) {
      frames += 1;
      if (frames <= WARM_UP_FRAMES) return null;
      if (Number.isFinite(sample.frameMs) && sample.frameMs > 0) frameMs = frameMs === null ? sample.frameMs : frameMs + (sample.frameMs - frameMs) * SMOOTHING;
      if (sample.gpuMs !== null && Number.isFinite(sample.gpuMs)) gpuMs = gpuMs === null ? sample.gpuMs : gpuMs + (sample.gpuMs - gpuMs) * SMOOTHING;
      const counted = frames - WARM_UP_FRAMES;
      const at = TIER_NAMES.indexOf(tier);
      recent.push(sample);
      if (recent.length > SLOW_WINDOW_FRAMES) recent.shift();

      // Very slow: every one of the last few frames, and not because of something other than drawing.
      const lastFew = recent.slice(-VERY_SLOW_AFTER_FRAMES);
      const verySlow = lastFew.length === VERY_SLOW_AFTER_FRAMES && lastFew.every((one) => one.frameMs > VERY_SLOW_FRAME_MS && (one.gpuMs === null || one.gpuMs > SLOW_GPU_MS));
      // Slow: most of the last frames, judged by the graphics time when nearly all of them have one.
      const timed = recent.filter((one) => one.gpuMs !== null);
      const slowByGraphics = timed.filter((one) => (one.gpuMs ?? 0) > SLOW_GPU_MS).length >= SLOW_IN_WINDOW;
      const slowByFrames = timed.length === 0 && recent.filter((one) => one.frameMs > SLOW_FRAME_MS_UNTIMED).length >= SLOW_IN_WINDOW;
      const slow = recent.length >= SLOW_WINDOW_FRAMES && (slowByGraphics || slowByFrames);
      if ((verySlow || slow) && at > 0) {
        // Judged without graphics time when none of the frames that decided it carried one.
        untimed = slowByGraphics ? false : (verySlow ? lastFew : recent).every((one) => one.gpuMs === null);
        ceiling = TIER_NAMES[at - 1] ?? 'low';
        reset();
        return 'down';
      }
      const fast = counted >= FAST_AFTER_FRAMES && gpuMs !== null && gpuMs < FAST_GPU_MS && frameMs !== null && frameMs < SLOW_FRAME_MS;
      if (fast && at < TIER_NAMES.indexOf(ceiling)) {
        untimed = false;
        reset();
        return 'up';
      }
      return null;
    },
    lastVerdictUntimed: () => untimed,
    reset,
    reading: () => ({ frameMs, gpuMs, frames: Math.max(0, frames - WARM_UP_FRAMES) }),
  };
}

/** The frame times of one stretch of motion, for the debug read-out. */
export interface MotionReading {
  frames: number;
  averageMs: number;
  worstMs: number;
}

export interface MotionMeter {
  /** A frame that followed the one before it without a pause. */
  add(frameMs: number): void;
  /** The motion stopped: the next frame starts a new stretch. */
  end(): void;
  /** The stretch in progress, or the last one finished; null before any motion. */
  last(): MotionReading | null;
}

export function createMotionMeter(): MotionMeter {
  let open: { frames: number; total: number; worst: number } | null = null;
  let done: MotionReading | null = null;
  const read = (run: { frames: number; total: number; worst: number }): MotionReading => ({ frames: run.frames, averageMs: run.total / run.frames, worstMs: run.worst });
  return {
    add(frameMs) {
      open ??= { frames: 0, total: 0, worst: 0 };
      open.frames += 1;
      open.total += frameMs;
      open.worst = Math.max(open.worst, frameMs);
    },
    end() {
      // A stretch of one or two frames (a click, a tint) says nothing about smoothness.
      if (open && open.frames >= 3) done = read(open);
      open = null;
    },
    last: () => (open && open.frames >= 3 ? read(open) : done),
  };
}
