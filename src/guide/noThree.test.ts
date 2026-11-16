// Checks a promise of the design: nothing in src/guide loads three.js, however indirectly, so the
// guide checker, the plan and the pose can run in plain Node (the publish check, a converter, a
// test) without a 3D library. Every file of src/guide (tests and test helpers aside) is followed
// through everything it imports at run time; type-only imports are dropped by the compiler and
// do not count.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const here = resolve(process.cwd(), 'src', 'guide');
const TEST_ONLY = /(\.test\.ts|testkit\.ts|testfiles\.ts)$/;

/** What a file imports at run time: the names after "from" of every import and export that is not type-only, and of every import(). */
function runtimeImports(source: string): string[] {
  const found: string[] = [];
  const statement = /(?:^|\n)\s*(import|export)\s+(type\s+)?([^;'"]*?)\s*from\s*['"]([^'"]+)['"]/g;
  for (let match = statement.exec(source); match; match = statement.exec(source)) {
    if (match[2]) continue; // import type ... / export type ...
    // "import { type A, type B } from": every name is a type, so nothing is loaded.
    const names = /^\{([^}]*)\}$/.exec((match[3] ?? '').trim())?.[1];
    if (names !== undefined && names.split(',').every((name) => name.trim() === '' || name.trim().startsWith('type '))) continue;
    found.push(match[4] ?? '');
  }
  for (const match of source.matchAll(/(?:^|\n)\s*import\s*['"]([^'"]+)['"]/g)) found.push(match[1] ?? '');
  for (const match of source.matchAll(/import\(\s*['"]([^'"]+)['"]\s*\)/g)) found.push(match[1] ?? '');
  return found;
}

/** Every file reached from `start`, and every package named on the way, each with the chain of files that led to it. */
function reach(start: string): { files: Set<string>; packages: Map<string, string> } {
  const files = new Set<string>();
  const packages = new Map<string, string>();
  const walk = (file: string, chain: string) => {
    if (files.has(file)) return;
    files.add(file);
    for (const name of runtimeImports(readFileSync(file, 'utf8'))) {
      if (!name.startsWith('.')) {
        if (!packages.has(name)) packages.set(name, chain);
        continue;
      }
      const base = resolve(dirname(file), name);
      // (A stylesheet or a JSON file loads no script; a folder is entered through its index.ts.)
      const target = [`${base}.ts`, `${base}.tsx`, resolve(base, 'index.ts'), base].find((path) => /\.tsx?$/.test(path) && existsSync(path));
      if (target) walk(target, `${chain} > ${relative(process.cwd(), target).replace(/\\/g, '/')}`);
    }
  };
  walk(start, relative(process.cwd(), start).replace(/\\/g, '/'));
  return { files, packages };
}

describe('src/guide', () => {
  const sources = readdirSync(here).filter((name) => name.endsWith('.ts') && !TEST_ONLY.test(name));

  it('has its files where this test looks for them', () => {
    expect(sources).toEqual(expect.arrayContaining(['approach.ts', 'check.ts', 'compile.ts', 'guideStore.ts', 'pose.ts', 'session.ts', 'timeline.ts', 'tray.ts', 'words.ts']));
  });

  for (const name of sources) {
    it(`${name} loads no 3D library, directly or through anything it imports`, () => {
      const { packages } = reach(resolve(here, name));
      const three = [...packages].filter(([pack]) => pack === 'three' || pack.startsWith('three/') || pack.startsWith('three-'));
      expect(three.map(([pack, chain]) => `${pack} through ${chain}`)).toEqual([]);
    });
  }

  it('would notice: the loader of the 3D model is seen to load three.js', () => {
    const { packages } = reach(resolve(process.cwd(), 'src', 'engine', 'loader.ts'));
    expect([...packages.keys()].some((pack) => pack === 'three')).toBe(true);
  });
});
