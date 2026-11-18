// A conversion that is stopped and run again: the small pieces of logic behind it. The heavy proof,
// with real conversions that are stopped and killed, is tools/convert/resume_check.mjs (not part of
// this suite: it converts a file about eight times).
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renameSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { placeGuide } from '../guide-place.mjs';
import { publishProblems } from '../deploy-pages.mjs';
import { BUNDLE_FILES, WRITING_MARK, blowUpSeconds, bundleState, interruptedSentence, notFinishedLine, outcomeLines, readProgress, writeBundle } from './pack.mjs';
import { withComment } from './resume_check.mjs';

const made = [];
function scratch() {
  const dir = mkdtempSync(join(tmpdir(), 'assembly-guide-resume-'));
  made.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const contents = (tag) => ({ 'model.glb': Buffer.from(`glb ${tag}`), 'parts.json': `{"tag":"${tag}"}\n`, '_report.json': `{"result":"pass","tag":"${tag}"}\n` });

describe('writing the three bundle files', () => {
  it('writes them whole, and leaves no .tmp copy and no mark behind', () => {
    const dir = scratch();
    expect(bundleState(dir)).toBe('none');
    expect(writeBundle(dir, contents('one'))).toEqual({ interruptedBefore: false });
    expect(readdirSync(dir).sort()).toEqual([...BUNDLE_FILES].sort());
    expect(readFileSync(join(dir, 'parts.json'), 'utf8')).toBe('{"tag":"one"}\n');
    expect(bundleState(dir)).toBe('complete');
  });

  it('stopped half-way through swapping the files in, it leaves the mark; the next run writes them all and removes it', () => {
    const dir = scratch();
    writeBundle(dir, contents('old'));
    let calls = 0;
    const stopsAfterOne = (from, to) => {
      calls += 1;
      if (calls === 2) throw new Error('stopped here, as a killed process would be');
      renameSync(from, to);
    };
    expect(() => writeBundle(dir, contents('new'), { rename: stopsAfterOne })).toThrow('stopped here');
    // A mix of old and new is on disk, and the folder says so.
    expect(readFileSync(join(dir, 'model.glb'), 'utf8')).toBe('glb new');
    expect(readFileSync(join(dir, 'parts.json'), 'utf8')).toBe('{"tag":"old"}\n');
    expect(existsSync(join(dir, WRITING_MARK))).toBe(true);
    expect(bundleState(dir)).toBe('interrupted');
    expect(JSON.parse(readFileSync(join(dir, WRITING_MARK), 'utf8')).note).toMatch(/stopped part of the way through/);

    expect(writeBundle(dir, contents('new'))).toEqual({ interruptedBefore: true });
    expect(bundleState(dir)).toBe('complete');
    expect(readdirSync(dir).sort()).toEqual([...BUNDLE_FILES].sort());
    for (const name of BUNDLE_FILES) expect(readFileSync(join(dir, name)).equals(Buffer.from(contents('new')[name]))).toBe(true);
  });

  it('stopped while still writing the .tmp copies, the guide that was there is untouched and there is no mark', () => {
    const dir = scratch();
    writeBundle(dir, contents('old'));
    writeFileSync(join(dir, 'model.glb.tmp'), 'glb ne'); // cut short
    expect(bundleState(dir)).toBe('complete');
    expect(readFileSync(join(dir, 'model.glb'), 'utf8')).toBe('glb old');
  });

  it('a folder with only some of the files is not a finished guide', () => {
    const dir = scratch();
    writeFileSync(join(dir, 'model.glb'), 'x');
    expect(bundleState(dir)).toBe('partial');
  });

  it('says in words what happened', () => {
    expect(outcomeLines({ written: true, kept: [], removedFailedReport: false, interruptedBefore: true }, 'out')).toEqual([
      'Wrote model.glb, parts.json and _report.json to out',
      `An earlier run was stopped while it was writing these files. They have now been written whole, and ${join('out', WRITING_MARK)} is gone.`,
    ]);
    expect(outcomeLines({ written: true, kept: [], removedFailedReport: false }, 'out')).toEqual(['Wrote model.glb, parts.json and _report.json to out']);
    expect(outcomeLines({ written: false, kept: ['model.glb'], removedFailedReport: false, interrupted: true }, 'out')[0]).toBe(`The checks failed, so nothing was written. ${interruptedSentence('out')}`);
  });
});

describe('the time limit', () => {
  it('a small --max-seconds limits the meshing only; the blow-up always gets at least its usual 600 seconds', () => {
    expect(blowUpSeconds(undefined)).toBe(600);
    expect(blowUpSeconds(0)).toBe(600);
    expect(blowUpSeconds(0.2)).toBe(600);
    expect(blowUpSeconds(600)).toBe(600);
    expect(blowUpSeconds(2400)).toBe(2400);
  });

  it('a run that ran out of time says how far it got, that it kept that, and that nothing was written', () => {
    const cache = scratch();
    expect(readProgress(cache)).toBeNull();
    mkdirSync(join(cache, 'raw'));
    writeFileSync(join(cache, 'raw', 'tree.json'), JSON.stringify({ complete: false, progress: { protosDone: 12, protosTotal: 35 } }));
    expect(readProgress(cache)).toEqual({ done: 12, total: 35 });
    expect(notFinishedLine(readProgress(cache), '0.2')).toBe('Not finished yet. The time limit (--max-seconds 0.2) ran out. 12 of 35 part shapes are turned into triangles so far, and they are kept. Nothing was written to the output folder.');
    expect(notFinishedLine(null, undefined)).toBe('Not finished yet. The time limit ran out. The part shapes turned into triangles so far are kept. Nothing was written to the output folder.');
  });
});

describe('a guide a stopped run was writing is refused by the tools that read it', () => {
  it('guide:place will not place a guide beside it', () => {
    const root = scratch();
    writeFileSync(join(root, 'package.json'), JSON.stringify({ pages: { guides: [] } }));
    const folder = join(root, 'guides-private', 'secret');
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'parts.json'), '{}');
    writeFileSync(join(folder, WRITING_MARK), '{}');
    const file = join(root, 'secret.guide.json');
    writeFileSync(file, JSON.stringify({ v: 1, id: 'secret' }));
    const result = placeGuide(file, { root, check: () => [] });
    expect(result).toEqual({ ok: false, sentences: ['The converted model for "secret" in guides-private/secret is not complete: a conversion was stopped while it was writing the files. Convert the model again first.'] });
    expect(existsSync(join(folder, 'guide.json'))).toBe(false);
  });

  it('the publish stops', () => {
    const site = scratch();
    writeFileSync(join(site, 'index.html'), '<!doctype html>');
    const guide = join(site, 'guides', 'demo');
    mkdirSync(guide, { recursive: true });
    writeBundle(guide, contents('one'));
    expect(publishProblems(site, ['demo'])).toEqual([]);
    writeFileSync(join(guide, WRITING_MARK), '{}');
    expect(publishProblems(site, ['demo'])).toContain('The guide "demo" is not complete: a conversion was stopped while it was writing the files. Convert it again.');
  });
});

describe('the copy resume_check.mjs converts', () => {
  it('is the STEP file with one comment line after its first line, line endings kept', () => {
    expect(withComment('ISO-10303-21;\nHEADER;\n')).toBe('ISO-10303-21;\n/* copy made by resume_check.mjs: same model, its own cache */\nHEADER;\n');
    expect(withComment('ISO-10303-21;\r\nHEADER;\r\n')).toBe('ISO-10303-21;\r\n/* copy made by resume_check.mjs: same model, its own cache */\r\nHEADER;\r\n');
    expect(() => withComment('solid cube\n')).toThrow(/does not look like a STEP file/);
  });
});
