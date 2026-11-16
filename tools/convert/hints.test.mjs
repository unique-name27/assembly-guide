// The hints file: reading it, refusing what the format does not allow, and finding it beside the STEP file.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { hintsBeside, hintsLine, loadHints, parseHints } from './hints.mjs';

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

  it('stops on a named file that is missing or broken, and names the file', () => {
    expect(() => loadHints({ option: join(work, 'nowhere.json') })).toThrow(/^No such hints file: .*nowhere\.json$/);
    writeFileSync(join(work, 'server.hints.json'), '{ "base": [');
    expect(() => loadHints({ stepFile: step() })).toThrow(/server\.hints\.json could not be read: it is not valid JSON/);
  });
});
