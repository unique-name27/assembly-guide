// The repository has no commit, so the hand-written guide of the stand-in (and its six cable
// routes) would exist in one place only. fixtures/standin-4u/guide.handwritten.json is its second
// copy and the oracle of the "same guide" tests of milestone 5. This test keeps the two in step:
// whoever changes one must change the other, on purpose.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const published = resolve(process.cwd(), 'public', 'guides', 'standin-4u', 'guide.json');
const kept = resolve(process.cwd(), 'fixtures', 'standin-4u', 'guide.handwritten.json');

describe('the hand-written guide of the stand-in', () => {
  it('has a second copy under fixtures/ that is the same text, byte for byte', () => {
    const a = readFileSync(published);
    const b = readFileSync(kept);
    expect(b.length, 'The copy under fixtures/ has a different length from public/guides/standin-4u/guide.json').toBe(a.length);
    expect(b.equals(a), 'fixtures/standin-4u/guide.handwritten.json and public/guides/standin-4u/guide.json differ. Copy the one you meant to change over the other.').toBe(true);
  });

  it('is a guide with steps, bindings and cable routes (the copy is not an empty or cut file)', () => {
    const guide = JSON.parse(readFileSync(kept, 'utf8')) as { steps: { items: { cable?: { route?: unknown[] } }[] }[]; bindings: Record<string, unknown> };
    expect(guide.steps.length).toBeGreaterThan(0);
    expect(Object.keys(guide.bindings).length).toBeGreaterThan(0);
    const routes = guide.steps.flatMap((step) => step.items).filter((item) => (item.cable?.route?.length ?? 0) >= 2);
    expect(routes.length).toBeGreaterThan(0);
  });
});
