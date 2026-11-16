// The publish guard: every guide.json under public/guides must be readable, must pass its
// check against the bundle beside it, and must be finished (not a draft of "Write the steps", not
// saved with something still open, no step the tool put there that nobody confirmed). "npm run check:guides" runs this file alone, and
// tools/deploy-pages.mjs runs that before it builds: a guide with a failure stops the publish.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { reviewOpen } from '../author/publishGuard';
import type { PartsFile } from '../schema/parts';
import { checkGuide } from './check';
import { guidesDir, guidesWithSteps, readJson } from './testfiles';

describe('the step-by-step instructions that would be published', () => {
  const ids = guidesWithSteps();

  // The public demo is the stand-in's walkthrough: without its guide.json there is nothing to
  // publish. (tools/deploy-pages.mjs says so when this stops a publish; keep the two in step.)
  it('include the stand-in', () => {
    expect(ids, 'The stand-in (public/guides/standin-4u) has no guide.json. Its step-by-step walkthrough is the public demo, so the site cannot be published without it: put the file back').toContain('standin-4u');
  });

  for (const id of ids) {
    it(`${id}: guide.json can be read and has no failure`, () => {
      const partsFile = resolve(guidesDir, id, 'parts.json');
      expect(existsSync(partsFile), `The guide "${id}" has step-by-step instructions but no parts.json. Convert it first.`).toBe(true);
      let guide: unknown;
      try {
        guide = readJson(resolve(guidesDir, id, 'guide.json'));
      } catch {
        throw new Error(`The step-by-step instructions of "${id}" (guide.json) are damaged: the file cannot be read.`);
      }
      const failures = checkGuide(guide, readJson(partsFile) as PartsFile).filter((problem) => problem.level === 'fail');
      // Every failure is printed, in the plain sentences the page itself would show.
      expect(
        failures.map((problem) => problem.message),
        `The step-by-step instructions of "${id}" have ${failures.length} problem(s) that must be put right before publishing`,
      ).toEqual([]);
    });

    // A guide made in "Write the steps" says of itself whether it was finished. A hand-written
    // guide carries no such note and passes, as it always did.
    it(`${id}: guide.json is finished, not a draft`, () => {
      let guide: unknown;
      try {
        guide = readJson(resolve(guidesDir, id, 'guide.json'));
      } catch {
        throw new Error(`The step-by-step instructions of "${id}" (guide.json) are damaged: the file cannot be read.`);
      }
      expect(reviewOpen(guide), `The step-by-step instructions of "${id}" are not finished, so they cannot be published`).toEqual([]);
    });
  }
});
