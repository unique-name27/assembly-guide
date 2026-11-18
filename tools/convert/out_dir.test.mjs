// Where a conversion writes (tools/convert/out_dir.mjs): a private model never lands under public/.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { chooseOut } from './out_dir.mjs';

const root = resolve('/project');
const there = new Set([join(root, 'public', 'guides', 'spike')]);
const OWN = join(root, 'fixtures', 'standin-4u', 'a.step');
const PRIVATE = join(root, 'guides-private', 'cad', 'server.step');
const ELSEWHERE = resolve('/Users/someone/Downloads/server.step');
const choose = (id, out, stepFile = OWN) => chooseOut({ root, id, out, stepFile, published: ['standin-4u'], exists: (path) => there.has(resolve(path)) });

describe('where a conversion writes', () => {
  it('a published guide made from one of the project\'s own STEP files goes under public/guides when --out is left out', () => {
    expect(choose('standin-4u')).toEqual({ dir: join(root, 'public', 'guides', 'standin-4u'), note: null });
    expect(choose('spike', undefined, join(root, 'tools', 'spike', 'out', 'spike.step'))).toEqual({ dir: join(root, 'public', 'guides', 'spike'), note: null });
  });

  it('any other guide goes to guides-private when --out is left out, and the command says why', () => {
    expect(choose('server-x1')).toEqual({
      dir: join(root, 'guides-private', 'server-x1'),
      note: 'No --out was given, and "server-x1" is not a guide this project publishes (package.json, "pages" -> "guides"), so the guide is written to guides-private\\server-x1 (private: never in git, never published).',
    });
  });

  it('a STEP file that is not the project\'s own is written to guides-private, even under a published id', () => {
    const kept = choose('standin-4u', undefined, PRIVATE);
    expect(kept.dir).toBe(join(root, 'guides-private', 'standin-4u'));
    expect(kept.note).toBe('No --out was given, and the STEP file is in guides-private, so the guide is written to guides-private\\standin-4u (private: never in git, never published).');
    const downloaded = choose('standin-4u', undefined, ELSEWHERE);
    expect(downloaded.dir).toBe(join(root, 'guides-private', 'standin-4u'));
    expect(downloaded.note).toContain("the STEP file is not one of this project's own");
    // Neither does a file elsewhere in the project (src, docs, the project folder itself).
    expect(choose('standin-4u', undefined, join(root, 'server.step')).dir).toBe(join(root, 'guides-private', 'standin-4u'));
  });

  it('--out under public/ is refused for a guide that is not published, however the folder is written', () => {
    for (const out of [join(root, 'public', 'guides', 'server-x1'), join(root, 'public'), join(root, 'public', 'x', '..', 'guides', 'server-x1'), join(root, 'src', '..', 'public', 'guides', 'server-x1'), join(root, 'PUBLIC', 'Guides', 'server-x1')])
      expect(() => choose('server-x1', out), out).toThrow(/^Not converted: --out .* is under public\\, which goes into the public website, and "server-x1" is not a guide this project publishes/);
  });

  it('--out under public/ is refused for a STEP file that is not the project\'s own, whatever the id', () => {
    const out = join(root, 'public', 'guides', 'standin-4u');
    expect(() => choose('standin-4u', out, PRIVATE)).toThrow('Not converted: --out ' + out + ' is under public\\, which goes into the public website, and the STEP file is in guides-private. Use --out guides-private\\standin-4u.');
    expect(() => choose('standin-4u', out, ELSEWHERE)).toThrow(/and the STEP file is not one of this project's own/);
    expect(() => choose('spike', join(root, 'public', 'guides', 'spike'), ELSEWHERE)).toThrow(/^Not converted/);
  });

  it('--out anywhere else is taken as given', () => {
    expect(choose('server-x1', join(root, 'guides-private', 'server-x1'), PRIVATE)).toEqual({ dir: join(root, 'guides-private', 'server-x1'), note: null });
    expect(choose('server-x1', resolve('/elsewhere/out'), ELSEWHERE)).toEqual({ dir: resolve('/elsewhere/out'), note: null });
    expect(choose('standin-4u', join(root, 'public', 'guides', 'standin-4u'))).toEqual({ dir: join(root, 'public', 'guides', 'standin-4u'), note: null });
    // A folder whose name only begins like public/ is not public/.
    expect(choose('server-x1', join(root, 'public-notes', 'x')).dir).toBe(join(root, 'public-notes', 'x'));
  });

  it('--out in another spelling of a folder is refused outright: long forms, network forms, a colon in a name', () => {
    for (const out of [
      `\\\\?\\${join(root, 'public', 'guides', 'server-x1')}`,
      `\\\\.\\${join(root, 'public', 'guides', 'server-x1')}`,
      '\\\\localhost\\E$\\project\\public\\guides\\server-x1',
      '//127.0.0.1/e$/project/public/guides/server-x1',
      'public::$INDEX_ALLOCATION\\guides\\server-x1',
      'public:stream\\guides\\server-x1',
      join(root, 'guides-private', 'x:y'),
    ]) {
      expect(() => choose('server-x1', out, PRIVATE), out).toThrow(/^Not converted: --out .* is not a plain folder path\./);
      expect(() => choose('standin-4u', out), out).toThrow(/is not a plain folder path/);
    }
  });

  it('a STEP file given in a long or network form is never taken for one of the project\'s own', () => {
    const got = choose('standin-4u', undefined, `\\\\?\\${OWN}`);
    expect(got.dir).toBe(join(root, 'guides-private', 'standin-4u'));
    expect(() => choose('standin-4u', join(root, 'public', 'guides', 'standin-4u'), `\\\\?\\${OWN}`)).toThrow(/^Not converted/);
  });

  it('a folder link elsewhere that leads into public/ is public/: judged by where the folder really is', () => {
    const project = mkdtempSync(join(tmpdir(), 'assembly-guide-out-'));
    const elsewhere = mkdtempSync(join(tmpdir(), 'assembly-guide-out-link-'));
    try {
      for (const folder of [['public', 'guides', 'standin-4u'], ['fixtures', 'standin-4u'], ['guides-private', 'cad']]) mkdirSync(join(project, ...folder), { recursive: true });
      const own = join(project, 'fixtures', 'standin-4u', 'a.step');
      const real = join(project, 'guides-private', 'cad', 'server.step');
      writeFileSync(own, 'ISO-10303-21;');
      writeFileSync(real, 'ISO-10303-21;');
      // Junctions need no special rights on Windows.
      symlinkSync(join(project, 'public', 'guides'), join(elsewhere, 'looks-harmless'), 'junction');
      symlinkSync(join(project, 'guides-private'), join(project, 'fixtures', 'linked'), 'junction');
      const pick = (id, out, stepFile) => chooseOut({ root: project, id, out, stepFile, published: ['standin-4u'], exists: existsSync });
      // Through the link: refused for somebody's real file, under a new id and under the stand-in's.
      for (const id of ['server-x1', 'standin-4u']) {
        expect(() => pick(id, join(elsewhere, 'looks-harmless', id), real), id).toThrow(/is under public\\, which goes into the public website, and the STEP file is in guides-private/);
        expect(() => pick(id, join(elsewhere, 'looks-harmless', 'deeper', 'still', id), real), id).toThrow(/^Not converted/);
      }
      // The stand-in's own file may still go there, by either way in.
      expect(pick('standin-4u', join(elsewhere, 'looks-harmless', 'standin-4u'), own).dir).toBe(join(elsewhere, 'looks-harmless', 'standin-4u'));
      // A STEP file reached through a link out of fixtures/ is where it really is: in guides-private.
      const linked = join(project, 'fixtures', 'linked', 'cad', 'server.step');
      expect(pick('standin-4u', undefined, linked).dir).toBe(join(project, 'guides-private', 'standin-4u'));
      expect(() => pick('standin-4u', join(project, 'public', 'guides', 'standin-4u'), linked)).toThrow(/the STEP file is in guides-private/);
      // Somewhere else entirely is still taken as given.
      expect(pick('server-x1', join(elsewhere, 'out'), real)).toEqual({ dir: join(elsewhere, 'out'), note: null });
    } finally {
      rmSync(join(elsewhere, 'looks-harmless'), { recursive: false, force: true });
      rmSync(join(project, 'fixtures', 'linked'), { recursive: false, force: true });
      rmSync(project, { recursive: true, force: true });
      rmSync(elsewhere, { recursive: true, force: true });
    }
  });

  it('the command itself refuses, with exit code 2, before it reads anything', () => {
    const step = join(process.cwd(), 'fixtures', 'standin-4u', 'standin-4u.step');
    const run = spawnSync(process.execPath, [join(process.cwd(), 'tools', 'convert', 'convert.mjs'), step, '--id', 'zz-not-published', '--out', join(process.cwd(), 'public', 'guides', 'zz-not-published')], { encoding: 'utf8' });
    expect(run.status).toBe(2);
    expect(run.stderr).toContain('Not converted: --out');
    expect(run.stdout).toBe('');
    expect(existsSync(join(process.cwd(), 'public', 'guides', 'zz-not-published'))).toBe(false);
  });
});
