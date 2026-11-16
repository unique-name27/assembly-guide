// Checks which keys move the camera while the 3D view has focus.
import { describe, expect, it } from 'vitest';
import { cameraKeyMove, createRepeatGate, REPEAT_INTERVAL_MS } from './keys';

describe('createRepeatGate', () => {
  it('counts every fresh press, however close together', () => {
    const counts = createRepeatGate();
    expect(counts(false, 1000)).toBe(true);
    expect(counts(false, 1010)).toBe(true);
    expect(counts(false, 1020)).toBe(true);
  });

  it('thins the repeats of a held key to one per interval', () => {
    const counts = createRepeatGate();
    expect(counts(false, 0)).toBe(true); // the press itself
    let moved = 0;
    for (let ms = 33; ms <= 1000; ms += 33) if (counts(true, ms)) moved++; // a second of key repeat
    expect(moved).toBeGreaterThanOrEqual(4);
    expect(moved).toBeLessThanOrEqual(Math.ceil(1000 / REPEAT_INTERVAL_MS));
  });

  it('lets a repeat through once the interval has passed', () => {
    const counts = createRepeatGate(100);
    expect(counts(false, 0)).toBe(true);
    expect(counts(true, 50)).toBe(false);
    expect(counts(true, 99)).toBe(false);
    expect(counts(true, 100)).toBe(true);
    expect(counts(true, 150)).toBe(false);
    expect(counts(true, 200)).toBe(true);
  });
});

describe('cameraKeyMove', () => {
  it('turns with the left and right arrows', () => {
    expect(cameraKeyMove('ArrowLeft')).toEqual({ turn: -1 });
    expect(cameraKeyMove('ArrowRight')).toEqual({ turn: 1 });
  });
  it('tilts with the up and down arrows', () => {
    expect(cameraKeyMove('ArrowUp')).toEqual({ tilt: 1 });
    expect(cameraKeyMove('ArrowDown')).toEqual({ tilt: -1 });
  });
  it('zooms with plus and minus, with or without Shift', () => {
    expect(cameraKeyMove('+')).toEqual({ zoom: 1 });
    expect(cameraKeyMove('=')).toEqual({ zoom: 1 });
    expect(cameraKeyMove('-')).toEqual({ zoom: -1 });
    expect(cameraKeyMove('_')).toEqual({ zoom: -1 });
  });
  it('leaves every other key alone', () => {
    for (const key of ['a', 'Enter', 'Escape', 'Tab', '/', ' ', 'toString', 'constructor']) expect(cameraKeyMove(key)).toBeNull();
  });
});
