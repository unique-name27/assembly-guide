// Checks the one place that says whether motion is reduced: the system setting or the page's own.
import { describe, expect, it } from 'vitest';
import { createMotionSetting, onMotionChange, reducedMotion, setPageReducedMotion } from './motion';

/** Stands in for the browser's "prefers reduced motion" setting. */
function fakeSystem(on: boolean) {
  const listeners: (() => void)[] = [];
  const system = {
    matches: on,
    addEventListener: (_type: 'change', listener: () => void) => void listeners.push(listener),
  };
  return {
    system,
    set(next: boolean) {
      system.matches = next;
      for (const listener of listeners) listener();
    },
  };
}

describe('the motion setting', () => {
  it('follows the system setting', () => {
    const fake = fakeSystem(false);
    const motion = createMotionSetting(fake.system);
    expect(motion.reducedMotion()).toBe(false);
    fake.set(true);
    expect(motion.reducedMotion()).toBe(true);
  });

  it('is reduced when the page asks for it, whatever the system says', () => {
    const motion = createMotionSetting(fakeSystem(false).system);
    motion.setPageReducedMotion(true);
    expect(motion.reducedMotion()).toBe(true);
    motion.setPageReducedMotion(false);
    expect(motion.reducedMotion()).toBe(false);
  });

  it('cannot be switched back on by the page when the system asks for less motion', () => {
    const motion = createMotionSetting(fakeSystem(true).system);
    motion.setPageReducedMotion(false);
    expect(motion.reducedMotion()).toBe(true);
  });

  it('tells its listeners when the answer changes, and only then', () => {
    const fake = fakeSystem(false);
    const motion = createMotionSetting(fake.system);
    let told = 0;
    const stop = motion.onMotionChange(() => (told += 1));
    motion.setPageReducedMotion(true);
    expect(told).toBe(1);
    // The system now asks for the same thing: the answer does not change.
    fake.set(true);
    motion.setPageReducedMotion(true);
    expect(told).toBe(1);
    motion.setPageReducedMotion(false);
    expect(told).toBe(1);
    fake.set(false);
    expect(told).toBe(2);
    stop();
    motion.setPageReducedMotion(true);
    expect(told).toBe(2);
  });

  it('works with no browser to ask: motion is not reduced until the page says so', () => {
    const motion = createMotionSetting(null);
    expect(motion.reducedMotion()).toBe(false);
    motion.setPageReducedMotion(true);
    expect(motion.reducedMotion()).toBe(true);
  });

  it('is shared by the whole page through the module itself', () => {
    let told = 0;
    const stop = onMotionChange(() => (told += 1));
    expect(reducedMotion()).toBe(false);
    setPageReducedMotion(true);
    expect(reducedMotion()).toBe(true);
    setPageReducedMotion(false);
    expect(reducedMotion()).toBe(false);
    expect(told).toBe(2);
    stop();
  });
});
