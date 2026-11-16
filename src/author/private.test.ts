// Nothing the author loads ever leaves the browser. This test reads the source of everything that
// handles an instruction file (src/ingest, src/author and, once it exists, src/ui/write) and fails
// on anything that could make a network request. The screens engineers keep it passing.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(process.cwd(), 'src');
const FOLDERS = ['ingest', 'author', join('ui', 'write')];

function sources(folder: string): string[] {
  if (!existsSync(folder)) return [];
  const out: string[] = [];
  for (const name of readdirSync(folder)) {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) out.push(...sources(path));
    else if (/\.(ts|tsx|js|mjs|css)$/.test(name)) out.push(path);
  }
  return out;
}

/** The source without its comments and without what stands inside quotes, so that a sentence that says "nothing is fetched" is not a finding. */
function codeOf(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1 ')
    .replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g, "''");
}

/** What may never appear in code that handles an instruction file. */
const FORBIDDEN: [RegExp, string][] = [
  [/\bfetch\s*\(/, 'fetch'],
  [/\bXMLHttpRequest\b/, 'XMLHttpRequest'],
  [/\bsendBeacon\b/, 'sendBeacon'],
  [/\bWebSocket\b/, 'WebSocket'],
  [/\bEventSource\b/, 'EventSource'],
  [/\bnavigator\s*\.\s*connection\b/, 'navigator.connection'],
  [/\bimportScripts\s*\(/, 'importScripts'],
  [/\bnew\s+Image\s*\(/, 'new Image'],
  [/\bnew\s+(?:Shared)?Worker\s*\(/, 'a worker'],
  [/\bserviceWorker\b/, 'a service worker'],
];

const files = FOLDERS.flatMap((folder) => sources(join(root, folder)));
const shipped = files.filter((file) => !/\.test\.tsx?$/.test(file));
const name = (file: string): string => relative(root, file).replace(/\\/g, '/');

describe('nothing in src/ingest, src/author or src/ui/write can make a network request', () => {
  it('there is source to look at', () => {
    expect(shipped.length).toBeGreaterThan(30);
    expect(shipped.map(name)).toEqual(expect.arrayContaining(['ingest/read.ts', 'ingest/match.ts', 'author/build.ts', 'author/reduce.ts', 'author/draftFile.ts']));
  });

  it.each(FORBIDDEN)('no file uses %s', (pattern, what) => {
    const found = files.filter((file) => file !== resolve(root, 'author', 'private.test.ts') && pattern.test(codeOf(readFileSync(file, 'utf8')))).map(name);
    expect(found, `${what} is used in`).toEqual([]);
  });

  it('nothing is imported from an address, statically or dynamically', () => {
    const found: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, ' ');
      for (const hit of text.matchAll(/\b(?:import|from)\s*\(?\s*['"`]([^'"`]+)['"`]/g)) if (/^(?:https?:)?\/\//.test(hit[1] ?? '')) found.push(`${name(file)}: ${hit[1]}`);
    }
    expect(found).toEqual([]);
  });

  it('the only dynamic imports are the two reader libraries and the page\'s own chunks', () => {
    const found: string[] = [];
    for (const file of shipped) {
      const text = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1 ');
      for (const hit of text.matchAll(/\bimport\s*\(\s*([^)]*)\)/g)) {
        const what = (hit[1] ?? '').trim();
        const literal = /^['"`]([^'"`]+)['"`]$/.exec(what)?.[1];
        const allowed = literal !== undefined && (literal === 'xlsx' || literal === 'mammoth' || literal.startsWith('mammoth/') || literal.startsWith('./') || literal.startsWith('../'));
        if (!allowed) found.push(`${name(file)}: import(${what})`);
      }
    }
    expect(found).toEqual([]);
  });

  it('the shipped code of these folders imports no test helper and no node module', () => {
    const found: string[] = [];
    const TEST_ONLY = ['testkit', 'randomActions', 'fixtureDecisions'];
    for (const file of shipped) {
      if (TEST_ONLY.some((helper) => file.endsWith(`${helper}.ts`))) continue;
      const text = readFileSync(file, 'utf8');
      for (const hit of text.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)) {
        const from = hit[1] ?? '';
        if (from.startsWith('node:') || TEST_ONLY.some((helper) => from.endsWith(`/${helper}`)) || from === 'xlsx' || from === 'mammoth' || from === 'vitest') found.push(`${name(file)}: ${from}`);
      }
    }
    expect(found).toEqual([]);
  });

  it('this check does find what it looks for', () => {
    expect(FORBIDDEN.filter(([pattern]) => pattern.test(codeOf('const a = await fetch(url); new WebSocket(u); navigator.connection.type; navigator.sendBeacon(u); new XMLHttpRequest(); new EventSource(u)'))).length).toBe(6);
    // A sentence about it, in a comment or in quotes, is not a finding.
    expect(FORBIDDEN.some(([pattern]) => pattern.test(codeOf("// nothing is fetched: no fetch( here\nconst say = 'This page never calls fetch(url) or WebSocket';")))).toBe(false);
  });
});
