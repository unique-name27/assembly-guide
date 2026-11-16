/**
 * The one place that says whether motion is reduced: the system setting ("prefers reduced
 * motion") or the page's own "Reduce motion" switch. Everything that would move by itself (camera
 * flights, the blow-up that plays by itself, a step that plays on arrival, fades) asks here.
 */

/** What is needed of the browser's own setting: whether it is on, and a word when it changes. */
export interface SystemMotion {
  readonly matches: boolean;
  addEventListener(type: 'change', listener: () => void): void;
}

export interface MotionSetting {
  /** True when the system setting OR the page's own setting asks for less motion. */
  reducedMotion(): boolean;
  /** The page's own "Reduce motion" switch. It adds to the system setting; it cannot switch that off. */
  setPageReducedMotion(on: boolean): void;
  /** Calls the listener whenever the answer of reducedMotion() has changed. Returns how to stop. */
  onMotionChange(listener: () => void): () => void;
}

/** `system` is the browser's setting, or null where there is none to ask (a test without a page). */
export function createMotionSetting(system: SystemMotion | null): MotionSetting {
  let pageSetting = false;
  const listeners = new Set<() => void>();
  const answer = (): boolean => pageSetting || (system?.matches ?? false);
  let last = answer();
  const tellIfChanged = () => {
    const now = answer();
    if (now === last) return;
    last = now;
    for (const listener of [...listeners]) listener();
  };
  system?.addEventListener('change', tellIfChanged);
  return {
    reducedMotion: answer,
    setPageReducedMotion(on) {
      pageSetting = on;
      tellIfChanged();
    },
    onMotionChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const setting = createMotionSetting(typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null);

export const reducedMotion = setting.reducedMotion;
export const setPageReducedMotion = setting.setPageReducedMotion;
export const onMotionChange = setting.onMotionChange;
