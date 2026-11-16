/**
 * The timing of the blow-up that plays by itself after a guide has loaded: how long the assembled
 * model is shown first, and how long the blow-up then takes. Plain numbers in and out.
 *
 * On the first load the whole thing has to be over within ten seconds of the page starting to
 * load, so a slow download leaves a shorter pause and a shorter blow-up, and a very slow one leaves
 * none: the model is then shown blown apart at once.
 */

/** The assembled model is shown this long first... */
export const AUTOPLAY_HOLD_MS = 700;
/** ...then the blow-up takes this long. */
export const AUTOPLAY_MS = 5200;
/** On the first load the blow-up should be over this long after the page started to load... */
export const AUTOPLAY_AIM_MS = 9000;
/** ...and is planned to be over by this at the very latest, which leaves a few slow frames to spare inside ten seconds. */
export const AUTOPLAY_LATEST_MS = 9600;
/** While there is time, a blow-up is not made shorter than this... */
export const AUTOPLAY_MIN_MS = 1500;
/** ...and one that would have to be shorter than this is not played at all. */
export const AUTOPLAY_SHORTEST_MS = 600;

export interface AutoplayPlan {
  /** How long to show the assembled model before the blow-up starts. */
  holdMs: number;
  /** How long the blow-up takes. 0 means there is no time left to play it: show the model blown apart at once. */
  playMs: number;
}

/**
 * Plans the blow-up for a guide that has just come on screen. `nowMs` is the time since the page
 * started to load (performance.now()); `firstLoad` is false for a guide opened later in the same
 * visit, which has no deadline.
 */
export function planAutoplay(nowMs: number, firstLoad: boolean): AutoplayPlan {
  if (!firstLoad) return { holdMs: AUTOPLAY_HOLD_MS, playMs: AUTOPLAY_MS };
  const room = AUTOPLAY_AIM_MS - nowMs;
  if (room >= AUTOPLAY_HOLD_MS + AUTOPLAY_MS) return { holdMs: AUTOPLAY_HOLD_MS, playMs: AUTOPLAY_MS };
  // Less room: a shorter blow-up first, then a shorter pause before it.
  let playMs = Math.max(AUTOPLAY_MIN_MS, room - AUTOPLAY_HOLD_MS);
  const holdMs = Math.min(AUTOPLAY_HOLD_MS, Math.max(0, room - playMs));
  // Later still: whatever fits before the latest end, and nothing at all when that is too short to follow.
  playMs = Math.min(playMs, AUTOPLAY_LATEST_MS - nowMs - holdMs);
  if (playMs < AUTOPLAY_SHORTEST_MS) return { holdMs: 0, playMs: 0 };
  return { holdMs, playMs };
}
