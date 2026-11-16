// Checks how the address bar is read, and when a change of address means opening a guide.
import { describe, expect, it } from 'vitest';
import { DEFAULT_GUIDE, guideIdFromHash, needsOpening, parseRoute, routeHash } from './route';

describe('guideIdFromHash', () => {
  it('reads the guide name', () => {
    expect(guideIdFromHash('#/g/standin-4u')).toBe('standin-4u');
  });
  it('ignores a step number after the name', () => {
    expect(guideIdFromHash('#/g/standin-4u?s=3')).toBe('standin-4u');
    expect(guideIdFromHash('#/g/standin-4u/?s=3')).toBe('standin-4u');
  });
  it('falls back to the default guide', () => {
    expect(guideIdFromHash('')).toBe(DEFAULT_GUIDE);
    expect(guideIdFromHash('#/somewhere-else')).toBe(DEFAULT_GUIDE);
  });
});

describe('needsOpening', () => {
  it('opens a different guide', () => {
    expect(needsOpening('spike', 'standin-4u', 'ready')).toBe(true);
    expect(needsOpening('standin-4u', '', 'loading')).toBe(true);
  });
  it('does not open the guide that is already on screen (the step number changed)', () => {
    expect(needsOpening('standin-4u', 'standin-4u', 'ready')).toBe(false);
  });
  it('does not start a second download of the guide that is still loading', () => {
    expect(needsOpening('standin-4u', 'standin-4u', 'loading')).toBe(false);
  });
  it('tries again when the guide failed to open', () => {
    expect(needsOpening('standin-4u', 'standin-4u', 'error')).toBe(true);
  });
});

describe('parseRoute', () => {
  it('reads a step number, counted from 1', () => {
    expect(parseRoute('#/g/standin-4u?s=7')).toEqual({ guideId: 'standin-4u', step: { kind: 'number', n: 7 } });
    expect(parseRoute('#/g/standin-4u/?s=40')).toEqual({ guideId: 'standin-4u', step: { kind: 'number', n: 40 } });
    expect(parseRoute('#/g/standin-4u?s=0')).toEqual({ guideId: 'standin-4u', step: { kind: 'number', n: 0 } });
  });
  it("reads a step's own name", () => {
    expect(parseRoute('#/g/standin-4u?s=fit-memory')).toEqual({ guideId: 'standin-4u', step: { kind: 'id', id: 'fit-memory' } });
  });
  it('reads "done" as the finished card', () => {
    expect(parseRoute('#/g/standin-4u?s=done')).toEqual({ guideId: 'standin-4u', step: { kind: 'done' } });
  });
  it('gives no step when the link names none', () => {
    expect(parseRoute('#/g/standin-4u')).toEqual({ guideId: 'standin-4u', step: null });
    expect(parseRoute('#/g/standin-4u?s=')).toEqual({ guideId: 'standin-4u', step: null });
    expect(parseRoute('#/g/standin-4u?look=night')).toEqual({ guideId: 'standin-4u', step: null });
    expect(parseRoute('')).toEqual({ guideId: DEFAULT_GUIDE, step: null });
    expect(parseRoute('#/somewhere-else?s=3')).toEqual({ guideId: DEFAULT_GUIDE, step: null });
  });
  it('treats anything that is not a whole number or "done" as a name, to be looked up later', () => {
    expect(parseRoute('#/g/standin-4u?s=-3')).toEqual({ guideId: 'standin-4u', step: { kind: 'id', id: '-3' } });
    expect(parseRoute('#/g/standin-4u?s=7.5')).toEqual({ guideId: 'standin-4u', step: { kind: 'id', id: '7.5' } });
  });
});

describe('routeHash', () => {
  it('writes the guide alone, a step number, or the finished card', () => {
    expect(routeHash('standin-4u', null)).toBe('#/g/standin-4u');
    expect(routeHash('standin-4u', 7)).toBe('#/g/standin-4u?s=7');
    expect(routeHash('standin-4u', 'done')).toBe('#/g/standin-4u?s=done');
  });
  it('is read back as it was written', () => {
    for (const step of [1, 7, 14, 'done', null] as const) {
      const read = parseRoute(routeHash('a guide/with odd#letters', step));
      expect(read.guideId).toBe('a guide/with odd#letters');
      expect(read.step).toEqual(step === null ? null : step === 'done' ? { kind: 'done' } : { kind: 'number', n: step });
    }
  });
});

describe('"Write the steps" in the address', () => {
  it('is read', async () => {
    const { parseRoute, writeHash } = await import('./route');
    expect(parseRoute('#/g/standin-4u/write')).toEqual({ guideId: 'standin-4u', step: null, write: true });
    expect(parseRoute('#/g/standin-4u/write/')).toEqual({ guideId: 'standin-4u', step: null, write: true });
    expect(parseRoute(writeHash('standin-4u'))).toEqual({ guideId: 'standin-4u', step: null, write: true });
  });
  it('is written, and a guide name is unchanged by it', async () => {
    const { guideIdFromHash, writeHash } = await import('./route');
    expect(writeHash('standin-4u')).toBe('#/g/standin-4u/write');
    expect(guideIdFromHash(writeHash('standin-4u'))).toBe('standin-4u');
    expect(guideIdFromHash(writeHash('a guide/with odd?letters'))).toBe('a guide/with odd?letters');
  });
  it('a step after it is ignored', async () => {
    const { parseRoute } = await import('./route');
    expect(parseRoute('#/g/standin-4u/write?s=3')).toEqual({ guideId: 'standin-4u', step: null, write: true });
  });
  it('an address without it is not "Write the steps"', async () => {
    const { parseRoute } = await import('./route');
    expect(parseRoute('#/g/standin-4u').write).toBeUndefined();
    expect(parseRoute('#/g/standin-4u?s=3')).toEqual({ guideId: 'standin-4u', step: { kind: 'number', n: 3 } });
    // A guide that is itself called "write", and a guide whose name only starts that way.
    expect(parseRoute('#/g/write')).toEqual({ guideId: 'write', step: null });
    expect(parseRoute('#/g/standin-4u/writer').write).toBeUndefined();
    expect(parseRoute('').write).toBeUndefined();
  });
});
