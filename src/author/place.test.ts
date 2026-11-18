// Putting a finished guide beside its model (tools/guide-place.mjs, "npm run guide:place").
//
// Two jobs in one file:
//
// 1. The ordinary test run: placeGuide() in a temporary folder, with the real checks. Nothing
//    under this project's public/ or guides-private/ is ever written: the "project" these tests
//    place into is a made-up one in the system's temporary folder, with a model called "demo"
//    (the stand-in's parts under another name) and one called "secret" that is not on the public list.
//
// 2. The command line's checks. tools/guide-place.mjs sets GUIDE_PLACE_FILE and GUIDE_PLACE_PARTS
//    and runs this file with vitest, because a node script cannot import the TypeScript. The one
//    test that then runs prints every failure in the sentence the page itself would show.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { placeGuide, stamp } from '../../tools/guide-place.mjs';
import { checkGuide } from '../guide/check';
import type { GuideFile } from '../schema/guide';
import type { PartsFile } from '../schema/parts';
import { draftText } from './draftFile';
import { reviewOpen } from './publishGuard';
import { expectedDir, handwritten, jsonOf, sheetDraft, standinModel } from './testkit';

/** Every sentence that must stop a guide from being placed: the checker's failures, then whether it is finished. */
export function placeProblems(guide: unknown, parts: unknown): string[] {
  const failures = checkGuide(guide, parts as PartsFile)
    .filter((problem) => problem.level === 'fail')
    .map((problem) => problem.message);
  return [...failures, ...reviewOpen(guide)];
}

const asked = process.env.GUIDE_PLACE_FILE;

describe.skipIf(!asked)('npm run guide:place: the checks of the file that was named', () => {
  it('the guide passes the check against its model, and it is finished', () => {
    const guide = JSON.parse(readFileSync(asked ?? '', 'utf8').replace(/^﻿/, '')) as unknown;
    const parts = JSON.parse(readFileSync(process.env.GUIDE_PLACE_PARTS ?? '', 'utf8')) as unknown;
    const problems = placeProblems(guide, parts);
    // The command line reads the sentences from this file and prints them alone, without the test runner's own lines.
    if (process.env.GUIDE_PLACE_OUT) writeFileSync(process.env.GUIDE_PLACE_OUT, JSON.stringify(problems));
    else for (const sentence of problems) console.error(`  ${sentence}`);
    expect(problems, `${problems.length} problem(s) must be put right before this guide can be placed`).toEqual([]);
  });
});

describe.skipIf(!!asked)('placeGuide', () => {
  let root = '';
  const when = new Date(2026, 10, 14, 9, 5, 33);
  /** The stand-in's finished guide from the clean step spreadsheet, for the model called `id`. */
  const finished = (id: string): GuideFile => ({ ...(jsonOf(resolve(expectedDir, 'steps-clean.guide.json')) as GuideFile), id });
  const write = (name: string, value: unknown): string => {
    const file = join(root, 'incoming', name);
    mkdirSync(join(root, 'incoming'), { recursive: true });
    writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value, null, 2));
    return file;
  };
  const place = (file: string, replace = false) => placeGuide(file, { root, replace, check: placeProblems, now: when });
  const model = (folder: string, id: string) => {
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'parts.json'), JSON.stringify({ ...standinModel().parts, id }));
  };
  /** Every file under the made-up project, so that a test can say "nothing was changed". */
  const everything = (dir = root): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? everything(join(dir, entry.name)) : [`${join(dir, entry.name)}:${readFileSync(join(dir, entry.name), 'utf8').length}`]));

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'assembly-guide-place-'));
    writeFileSync(join(root, 'package.json'), JSON.stringify({ pages: { guides: ['demo'] } }));
    model(join(root, 'public', 'guides', 'demo'), 'demo');
    model(join(root, 'guides-private', 'secret'), 'secret');
  });
  afterAll(() => {
    if (root !== '' && root.startsWith(tmpdir())) rmSync(root, { recursive: true, force: true });
  });

  it('works in a temporary folder, never in this project', () => {
    expect(resolve(root).startsWith(resolve(process.cwd()))).toBe(false);
    expect(existsSync(join(root, 'public', 'guides', 'standin-4u'))).toBe(false);
  });

  it('a finished guide for a model on the public list goes to public/guides/<id>/guide.json, and nothing is said to be published', () => {
    const file = write('demo.guide.2026-11-14.json', finished('demo'));
    const result = place(file);
    expect(result.ok).toBe(true);
    expect(result.placedAt).toBe(join(root, 'public', 'guides', 'demo', 'guide.json'));
    expect(readFileSync(result.placedAt ?? '', 'utf8')).toBe(readFileSync(file, 'utf8'));
    expect(result.sentences).toEqual(['The guide for "demo" is now public/guides/demo/guide.json.', 'Nothing has been published. To publish: npm run deploy -- --dry, then npm run deploy.']);
  });

  it('the same file again changes nothing', () => {
    const before = everything();
    const result = place(join(root, 'incoming', 'demo.guide.2026-11-14.json'));
    expect(result).toEqual({ ok: true, sentences: ['The guide for "demo" is already this file. Nothing was changed.'] });
    expect(everything()).toEqual(before);
  });

  it('another guide for the same model stops, unless told to replace; the old one is then kept as a dated copy first', () => {
    const other = finished('demo');
    other.title = 'Another title';
    const file = write('demo.guide.2026-11-15.json', other);
    const old = readFileSync(join(root, 'public', 'guides', 'demo', 'guide.json'), 'utf8');
    const before = everything();
    const refused = place(file);
    expect(refused).toEqual({ ok: false, sentences: ['There is already a guide for "demo". Nothing was changed. Add --replace to put this one in its place; the old one is then kept as a dated copy.'] });
    expect(everything()).toEqual(before);

    const replaced = place(file, true);
    expect(replaced.ok).toBe(true);
    const kept = join(root, 'guides-private', '_replaced', `demo.guide.${stamp(when)}.json`);
    expect(replaced.keptAt).toBe(kept);
    expect(stamp(when)).toBe('2026-11-14T09-05-33');
    expect(readFileSync(kept, 'utf8')).toBe(old);
    expect(readFileSync(join(root, 'public', 'guides', 'demo', 'guide.json'), 'utf8')).toBe(readFileSync(file, 'utf8'));
    expect(replaced.sentences[0]).toBe(`The guide that was there is kept as guides-private/_replaced/demo.guide.${stamp(when)}.json.`);

    // A second replacement in the same second never writes over the first copy.
    const back = place(join(root, 'incoming', 'demo.guide.2026-11-14.json'), true);
    expect(back.keptAt).toBe(join(root, 'guides-private', '_replaced', `demo.guide.${stamp(when)}-2.json`));
    expect(readFileSync(kept, 'utf8')).toBe(old);
  });

  it('a model that is not on the public list is placed under guides-private, and the tool says it is private', () => {
    const result = place(write('secret.guide.json', finished('secret')));
    expect(result.ok).toBe(true);
    expect(result.placedAt).toBe(join(root, 'guides-private', 'secret', 'guide.json'));
    expect(existsSync(join(root, 'public', 'guides', 'secret'))).toBe(false);
    expect(result.sentences).toEqual([
      'The guide for "secret" is now guides-private/secret/guide.json (a private model: it is not part of the public site).',
      // Never "to publish: npm run deploy": a private guide is never published, so that would not be true.
      'It is never published. To look at it on this computer: npm run dev, then open http://localhost:8840/#/g/secret',
    ]);
  });

  describe('what is refused, with nothing changed', () => {
    const cases: [string, () => string, string | RegExp][] = [
      ['a draft file', () => write('demo.draft.json', draftText(sheetDraft([[1, 'Fit the fans', 'FAN-0218L4', 'Fan', 6]]))), 'This file is a draft, not a finished guide. Open it in "Write the steps", finish it, and use "Save the finished guide".'],
      ['a file that is not JSON', () => write('cut.json', '{"v": 1, "id": "demo", "steps": ['), 'The file is damaged: it cannot be read. Save the finished guide again from "Write the steps".'],
      ['a guide for a model that was never converted', () => write('nowhere.json', finished('nowhere')), 'There is no converted model for "nowhere": guides-private/nowhere/parts.json is missing. Convert the model first.'],
      ['a guide whose id is a path', () => write('path.json', finished('../demo')), 'The file does not say which model it is for (its "id" is missing or is not a plain name).'],
      ['a file that is not there', () => join(root, 'incoming', 'missing.json'), /^There is no file at /],
    ];
    it.each(cases)('%s', (_what, make, sentence) => {
      const file = make();
      const before = everything();
      const result = place(file, true);
      expect(result.ok).toBe(false);
      const last = result.sentences[result.sentences.length - 1] ?? '';
      if (typeof sentence === 'string') expect(last).toBe(sentence);
      else expect(last).toMatch(sentence);
      expect(result.placedAt).toBeUndefined();
      expect(everything()).toEqual(before);
    });

    it('a guide that fails its check against the model: every sentence, then "Nothing was changed."', () => {
      const broken = finished('demo') as unknown as { steps: Record<string, unknown>[] };
      broken.steps[1] = { ...broken.steps[1], torqe: [] };
      const file = write('broken.json', broken);
      const before = everything();
      const result = place(file, true);
      expect(result.ok).toBe(false);
      expect(result.sentences.length).toBeGreaterThan(1);
      expect(result.sentences[result.sentences.length - 1]).toBe('Nothing was changed.');
      expect(result.sentences.slice(0, -1)).toEqual(placeProblems(broken, { ...standinModel().parts, id: 'demo' }));
      expect(result.sentences[0]).toContain('torqe');
      expect(everything()).toEqual(before);
    });

    it('a binding to a part that is not in the model: the sentence, then whether the model changed since, then "Nothing was changed."', () => {
      const broken = finished('demo');
      const key = Object.keys(broken.bindings)[0] ?? '';
      const binding = broken.bindings[key];
      if (!binding || !('pieces' in binding)) throw new Error('the fixture has no binding with pieces');
      broken.bindings[key] = { ...binding, pieces: ['standin-4u#0/no-such-part#0', ...binding.pieces.slice(1)] };
      const brokenFile = write('missing-part.json', broken);
      const olderFile = write('older.json', { ...broken, builtFor: { ...broken.builtFor, sha256: '0'.repeat(64) } });
      const before = everything();
      const same = place(brokenFile, true);
      expect(same.ok).toBe(false);
      expect(same.sentences[0]).toContain('standin-4u#0/no-such-part#0');
      expect(same.sentences.slice(-2)).toEqual([
        'These instructions were written for exactly this model (the same CAD file), so the model has not changed: the instructions themselves need putting right. Open them in "Write the steps", fix what is listed above, and save the finished guide again.',
        'Nothing was changed.',
      ]);
      // Written for another conversion: refused before anything else is looked at, in one sentence that says what to run.
      const older = place(olderFile, true).sentences;
      expect(older).toHaveLength(2);
      expect(older[0]).toMatch(/^These steps were written for another conversion of this model .*npm run guide:rebind -- <this guide\.json> --to/);
      expect(older[1]).toBe('Nothing was changed.');
      expect(everything()).toEqual(before);
    });

    it('a guide saved with something still open, and one with a step nobody confirmed', () => {
      const open = { ...finished('demo'), _review: { state: 'ready', open: 3 } };
      expect(place(write('open.json', open), true).sentences).toEqual(['These instructions were saved with 3 things still open.', 'Nothing was changed.']);
      const suggested = jsonOf(resolve(expectedDir, 'bom-clean.guide.json')) as { id: string; steps: Record<string, unknown>[] };
      suggested.id = 'demo';
      suggested.steps[0] = { ...suggested.steps[0], _review: { from: 'suggested' } };
      expect(place(write('suggested.json', suggested), true).sentences).toEqual(['Step 1 was suggested by the tool and never confirmed.', 'Nothing was changed.']);
    });
  });

  it('the hand-written guide of the stand-in passes the same checks (it is never placed by a test)', () => {
    expect(placeProblems(handwritten(), standinModel().parts)).toEqual([]);
    // The published file is the hand-written one, byte for byte the fixture's copy of it.
    const published = resolve(process.cwd(), 'public', 'guides', 'standin-4u', 'guide.json');
    const copy = resolve(process.cwd(), 'fixtures', 'standin-4u', 'guide.handwritten.json');
    expect(readFileSync(published, 'utf8')).toBe(readFileSync(copy, 'utf8'));
  });
});
