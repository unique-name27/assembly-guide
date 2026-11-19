// The hints file: reading it, refusing what the format does not allow, and finding it beside the STEP file.

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { commandLine, hintsBeside, hintsLine, loadHints, parseHints, slashes, suggestedHints, suggestionLines } from './hints.mjs';

let work;
beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), 'hints-test-'));
});
afterEach(() => {
  rmSync(work, { recursive: true, force: true });
});

describe('parseHints', () => {
  it('reads a base and units, and fills in whichever is left out', () => {
    expect(parseHints('{ "base": ["a#0/floor#0", "a#0/walls#0"], "units": ["a#0/kit#0", ["a#0/board#0", "a#0/socket#0"]] }')).toEqual({
      base: ['a#0/floor#0', 'a#0/walls#0'],
      units: ['a#0/kit#0', ['a#0/board#0', 'a#0/socket#0']],
    });
    expect(parseHints('{ "units": [["x", "y"]] }')).toEqual({ base: [], units: [['x', 'y']] });
    expect(parseHints('{}')).toEqual({ base: [], units: [] });
  });

  it('refuses, in plain words, a file that is not JSON or not the right shape', () => {
    expect(() => parseHints('{ base: [] }', 'The hints file demo.hints.json')).toThrow(/^The hints file demo\.hints\.json could not be read: it is not valid JSON/);
    expect(() => parseHints('[]')).toThrow('The hints file must hold one object: { "base": [...], "units": [...] }.');
    expect(() => parseHints('{ "base": "a#0/floor#0" }')).toThrow('"base" must be a list of part ids or group ids');
    expect(() => parseHints('{ "base": [1] }')).toThrow('"base" must be a list');
    expect(() => parseHints('{ "units": [[]] }')).toThrow('"units" must be a list in which every entry is a group id, or a list of part ids.');
    expect(() => parseHints('{ "units": [["a", 2]] }')).toThrow('"units" must be a list');
  });

  it('refuses a key it does not know, so a misspelt "units" is never passed over', () => {
    expect(() => parseHints('{ "unit": [["a", "b"]] }')).toThrow('has a key "unit" that is not understood. Only "base" and "units" are allowed.');
  });
});

describe('loadHints', () => {
  const step = () => join(work, 'server.step');
  const write = (name, value) => {
    writeFileSync(join(work, name), JSON.stringify(value));
    return join(work, name);
  };

  it('uses the file named with --hints', () => {
    const path = write('mine.json', { base: ['a#0/tub#0'] });
    write('server.hints.json', { units: ['a#0/other#0'] });
    const found = loadHints({ option: path, stepFile: step() });
    expect(found).toEqual({ hints: { base: ['a#0/tub#0'], units: [] }, path, how: 'given' });
    expect(hintsLine(found, step())).toBe(`Hints file: ${path} (given with --hints)`);
  });

  it('picks up <step file stem>.hints.json beside the STEP file when no file is named', () => {
    const path = write('server.hints.json', { units: [['a#0/board#0', 'a#0/socket#0']] });
    expect(hintsBeside(step())).toBe(path);
    const found = loadHints({ stepFile: step() });
    expect(found).toEqual({ hints: { base: [], units: [['a#0/board#0', 'a#0/socket#0']] }, path, how: 'beside' });
    expect(hintsLine(found, step())).toBe(`Hints file: ${path} (found beside the STEP file)`);
  });

  it('says so when there is none', () => {
    const none = loadHints({ stepFile: step() });
    expect(none).toEqual({ hints: null, path: null, how: 'none' });
    expect(hintsLine(none, step())).toBe('Hints file: none (no --hints given, and there is no server.hints.json beside the STEP file)');
    expect(hintsLine(loadHints(), undefined)).toBe('Hints file: none (give one with --hints <file> to name the base or parts that move as one piece)');
  });

  it('uses no hints file at all with --hints none, even when one lies beside the STEP file', () => {
    write('server.hints.json', { units: [['a#0/board#0', 'a#0/socket#0']] });
    const off = loadHints({ option: 'none', stepFile: step() });
    expect(off).toEqual({ hints: null, path: null, how: 'off' });
    expect(hintsLine(off, step())).toBe('Hints file: none (--hints none was given, so not even a hints file beside the STEP file is used)');
    // A file that is really called "none" is still reached by its path.
    const path = write('none', { base: ['a#0/tub#0'] });
    expect(loadHints({ option: path, stepFile: step() })).toMatchObject({ path, how: 'given' });
  });

  it('stops on a named file that is missing or broken, and names the file', () => {
    expect(() => loadHints({ option: join(work, 'nowhere.json') })).toThrow(/^No such hints file: .*nowhere\.json$/);
    writeFileSync(join(work, 'server.hints.json'), '{ "base": [');
    expect(() => loadHints({ stepFile: step() })).toThrow(/server\.hints\.json could not be read: it is not valid JSON/);
  });
});

describe('the suggested hints file', () => {
  const set = ['a#0/lid#0', 'a#0/fan#0', 'a#0/screw#0'];

  it('lists the suggested sets under "units", after what the given hints already say', () => {
    expect(suggestedHints(null, [set], new Set())).toEqual({ units: [set] });
    const given = { base: ['a#0/floor#0'], units: ['a#0/kit#0'] };
    expect(suggestedHints(given, [set], new Set(['a#0/floor#0', 'a#0/kit#0/board#0']))).toEqual({ base: ['a#0/floor#0'], units: ['a#0/kit#0', set] });
    // What comes out is a hints file the converter reads.
    expect(parseHints(JSON.stringify(suggestedHints(given, [set], new Set())))).toEqual({ base: ['a#0/floor#0'], units: ['a#0/kit#0', set] });
  });

  it('writes nothing when a suggested set takes in a part the given hints already name', () => {
    expect(suggestedHints({ base: [], units: [['a#0/fan#0', 'a#0/grille#0']] }, [set], new Set(['a#0/fan#0', 'a#0/grille#0']))).toBe(null);
  });

  it('gives a command line that can be pasted into PowerShell and into Git Bash as it stands', () => {
    expect(commandLine(['node', 'tools/convert/convert.mjs', 'C:/cad/box.step', '--id', 'box', '--front', '+X'])).toBe("node tools/convert/convert.mjs C:/cad/box.step --id box --front '+X'");
    // Spaces, brackets and a dollar sign: in single quotes, which both shells take as they are.
    expect(commandLine(['node', 'my files/box.step'])).toBe("node 'my files/box.step'");
    expect(commandLine(['node', 'box (rev 2)/[old].step'])).toBe("node 'box (rev 2)/[old].step'");
    expect(commandLine(['node', 'cost$5/box.step'])).toBe("node 'cost$5/box.step'");
    expect(commandLine(['node', ''])).toBe("node ''");
    // A single quote: in double quotes, which both shells read the same while nothing else in it is special.
    expect(commandLine(['node', "Bob's files/box.step"])).toBe('node "Bob\'s files/box.step"');
    // A single quote with a dollar sign: the quote is written twice, as PowerShell reads it.
    expect(commandLine(['node', "Bob's $5/box.step"])).toBe("node 'Bob''s $5/box.step'");
  });

  it('writes paths with forward slashes', () => {
    expect(slashes(join('cad', 'rev 2', 'box.step'))).toBe('cad/rev 2/box.step');
  });
});

describe('suggestionLines: the ready hints file and the command that uses it', () => {
  const set = ['a#0/lid#0', 'a#0/fan#0', 'a#0/screw#0'];
  const report = (result, { units = [set], unknownIds = [] } = {}) => ({
    result,
    checks: [
      ...(unknownIds.length ? [{ code: 'EXPLODE_HINTS', level: 'fail', data: { file: 'x', unknownIds, problems: [] } }] : []),
      ...(units.length ? [{ code: 'EXPLODE_UNITS_SUGGESTED', level: 'warn', data: { ids: units.flat(), units } }] : []),
    ],
  });
  const parts = { parts: set.map((id) => ({ id, explode: { source: 'auto' } })) };
  // A folder with a space, a STEP file in a folder with brackets: every path the command prints.
  const run = (rep, hinted = { hints: null, path: null }) => {
    const cacheDir = join(work, 'cache dir');
    mkdirSync(cacheDir, { recursive: true });
    const lines = suggestionLines({
      report: rep,
      parts,
      cacheDir,
      stepFile: join(work, 'CAD (rev 2)', 'box.step'),
      outDir: join(work, 'out'),
      settings: { id: 'box' },
      options: { front: '+X' },
      hinted,
      here: work,
      script: join(work, 'tools', 'convert', 'convert.mjs'),
    });
    return { lines, file: join(cacheDir, 'suggested.hints.json') };
  };

  it('writes the file and prints a command with forward slashes and quoted paths', () => {
    const { lines, file } = run(report('warn'));
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ units: [set] });
    expect(lines[0]).toBe('The suggested set is written as a ready hints file: cache dir/suggested.hints.json. To try it, run:');
    expect(lines[1]).toBe("  node tools/convert/convert.mjs 'CAD (rev 2)/box.step' --id box --out out --front '+X' --hints 'cache dir/suggested.hints.json'");
    expect(lines[2]).toContain("To keep it, copy it first to CAD (rev 2)/box.hints.json: there the next conversion uses it by itself.");
  });

  it('writes no file and prints no command when the checks failed, or the hints name ids not in the model: only the ids', () => {
    for (const rep of [report('fail'), report('fail', { unknownIds: ['a#0/old-v10#0/lid#0'] }), report('warn', { unknownIds: ['a#0/old-v10#0/lid#0'] })]) {
      // A file an earlier run left there goes too: it is not this run's suggestion.
      mkdirSync(join(work, 'cache dir'), { recursive: true });
      writeFileSync(join(work, 'cache dir', 'suggested.hints.json'), '{"units":[["stale"]]}');
      const { lines, file } = run(rep, { hints: { base: [], units: [['a#0/old-v10#0/lid#0']] }, path: join(work, 'old.json') });
      expect(existsSync(file)).toBe(false);
      expect(lines.some((line) => line.includes('node '))).toBe(false);
      expect(lines[0]).toMatch(/^Because the checks failed, no hints file was written for the suggested set, and no command is given to try it/);
      expect(lines.slice(1)).toEqual(set.map((id) => `    ${id}`));
    }
  });

  it('keeps the file when it is the hints file this run was given, so the printed command works when run twice', () => {
    const first = run(report('warn'));
    const given = { hints: JSON.parse(readFileSync(first.file, 'utf8')), path: first.file };
    // Run with the file and nothing left to suggest: the file stays.
    expect(run(report('pass', { units: [] }), given).lines).toEqual([]);
    expect(existsSync(first.file)).toBe(true);
    // A run with no suggestion that is not using it clears the stale file away.
    expect(run(report('pass', { units: [] }), { hints: null, path: join(work, 'other.json') }).lines).toEqual([]);
    expect(existsSync(first.file)).toBe(false);
  });
});
