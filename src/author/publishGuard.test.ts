// Is this file a finished guide? A hand-written one passes as it does today; a draft, a guide
// saved with something open, and a step the tool put there and nobody confirmed, each do not.
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { GuideFile } from '../schema/guide';
import { buildGuide } from './build';
import { draftText } from './draftFile';
import { reviewOpen } from './publishGuard';
import { openQuestions } from './questions';
import { draftOfFixture, expectedDir, handwritten, jsonOf, sheetDraft, standinModel, textDraft } from './testkit';

const { parts, kinds } = standinModel();

describe('reviewOpen', () => {
  it('the hand-written guide passes', () => {
    expect(reviewOpen(handwritten())).toEqual([]);
  });

  it.each(['steps-clean', 'steps-messy', 'bom-clean', 'bom-messy', 'procedure-clean', 'procedure-messy', 'procedure-messy.txt'])('the finished guide of %s passes', (name) => {
    expect(reviewOpen(jsonOf(resolve(expectedDir, `${name}.guide.json`)))).toEqual([]);
  });

  it('a draft does not', () => {
    const draft = sheetDraft([[1, 'Fit the fans', 'FAN-0218L4', 'Fan', 6]]);
    expect(reviewOpen(JSON.parse(draftText(draft)))).toEqual(['This file is a draft, not a finished guide.']);
    expect(reviewOpen({ ...handwritten(), draftV: 1 })).toEqual(['This file is a draft, not a finished guide.']);
  });

  it('a guide saved with things still open does not, and says how many', async () => {
    // What a final build of a draft that is not ready would be, if it could be saved: rows of the messy sheet are still open.
    // (The number said is everything that still needs the author, which is never fewer than the rows left out:
    // the review of this layer found that a note not yet seen, or parts not yet accounted for, were not counted.)
    const { draft } = await draftOfFixture('steps-messy.xlsx');
    const { guide, leftOut } = buildGuide(draft, parts, 'final');
    expect(leftOut.rows).toBeGreaterThan(0);
    const open = openQuestions(draft, parts, kinds).length;
    expect(open).toBeGreaterThanOrEqual(leftOut.rows);
    expect(reviewOpen(guide)).toEqual([`These instructions were saved with ${open} things still open.`]);
    const one = { ...handwritten(), _review: { state: 'ready', open: 1 } };
    expect(reviewOpen(one)).toEqual(['These instructions were saved with 1 thing still open.']);
    expect(reviewOpen({ ...handwritten(), _review: { state: 'draft', open: 0 } })).toEqual(['These instructions were saved before they were finished.']);
    expect(reviewOpen({ ...handwritten(), _review: 'ready' })).toEqual(['These instructions were saved before they were finished.']);
  });

  it('a step the tool suggested or read, and nobody confirmed, does not', () => {
    const made = jsonOf(resolve(expectedDir, 'bom-clean.guide.json')) as GuideFile;
    const unconfirmed = JSON.parse(JSON.stringify(made)) as GuideFile;
    (unconfirmed.steps[3] as unknown as { _review: Record<string, unknown> })._review = { from: 'suggested' };
    expect(reviewOpen(unconfirmed)).toEqual(['Step 4 was suggested by the tool and never confirmed.']);
    // A procedure whose steps were never confirmed: the top-level count says so, and each step does.
    const read = textDraft(['1. Insert the fans (P/N FAN-0218L4).', '2. Close the lid.'].join('\n'));
    const sentences = reviewOpen(buildGuide(read, parts, 'final').guide);
    expect(sentences).toContain('Step 1 was read from text by the tool and never confirmed.');
    expect(sentences).toContain('Step 2 was read from text by the tool and never confirmed.');
    expect(sentences[0]).toMatch(/^These instructions were saved with \d+ things still open\.$/);
  });

  it('something that is not a guide at all does not', () => {
    for (const value of [null, 7, 'guide', []]) expect(reviewOpen(value)).toEqual(['This file is not a guide.']);
  });
});
