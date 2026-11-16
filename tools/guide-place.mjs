// Puts a finished guide file beside its model, safely. There is no server: "Write the steps" saves
// a file (standin-4u.guide.2026-11-14.json) and whoever looks after the site runs
//
//   npm run guide:place -- <path to the file> [--replace]
//
// It reads the file, runs the checks the viewer itself runs (the guide against the model's
// parts.json, and "is this finished?"), prints every sentence, and only with no failure copies the
// file to
//
//   public/guides/<id>/guide.json      when <id> is on the list "pages.guides" in package.json
//   guides-private/<id>/guide.json     otherwise (real CAD never goes under public/)
//
// It never replaces a guide without being told. With --replace the old file is first kept as
// guides-private/_replaced/<id>.guide.<date and time>.json, and the tool says where.
// Nothing is published by this: "npm run deploy -- --dry", then "npm run deploy", is a later step.
//
// The checks are TypeScript, which a node script cannot import, so the command line runs them
// through vitest (src/author/place.test.ts), as "npm run check:guides" does. placeGuide() itself
// takes the checks as a function, so a test can run all of it in a temporary folder.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(here, '..');

/** "2026-11-14T09-05-33": a date and time that can stand in a file name. */
export function stamp(now = new Date()) {
  const two = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}T${two(now.getHours())}-${two(now.getMinutes())}-${two(now.getSeconds())}`;
}

/**
 * Places the guide in `file` beside its model under `root`.
 *
 *   root      the project folder (it holds package.json, public/guides and guides-private)
 *   replace   put this guide in the place of the one that is there (which is kept as a dated copy first)
 *   check     (guide, parts) => string[]: the sentences of every failure; an empty list lets the guide through
 *   now       the time the dated copy is named after
 *
 * Returns { ok, sentences, placedAt?, keptAt? }. Nothing is written unless ok is true; and with
 * ok true and no placedAt, the file was already the guide and nothing had to change.
 */
export function placeGuide(file, { root, replace = false, check, now = new Date() }) {
  const say = [];
  const stop = (sentence) => ({ ok: false, sentences: [...say, sentence] });
  const from = resolve(file);
  if (!existsSync(from)) return stop(`There is no file at ${from}.`);
  let text;
  let guide;
  try {
    text = readFileSync(from, 'utf8');
    guide = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return stop('The file is damaged: it cannot be read. Save the finished guide again from "Write the steps".');
  }
  if (typeof guide !== 'object' || guide === null || Array.isArray(guide)) return stop('This file is not a guide.');
  if (guide.kind !== undefined || guide.draftV !== undefined) return stop('This file is a draft, not a finished guide. Open it in "Write the steps", finish it, and use "Save the finished guide".');
  const id = guide.id;
  if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id) || id.startsWith('_')) return stop('The file does not say which model it is for (its "id" is missing or is not a plain name).');

  let listed = [];
  try {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    if (Array.isArray(pkg.pages?.guides)) listed = pkg.pages.guides;
  } catch {
    return stop(`There is no package.json that can be read in ${root}.`);
  }
  const isPublic = listed.includes(id);
  const folder = isPublic ? join(root, 'public', 'guides', id) : join(root, 'guides-private', id);
  const shown = (path) => relative(root, path).split('\\').join('/');
  const partsFile = join(folder, 'parts.json');
  if (!existsSync(partsFile)) return stop(`There is no converted model for "${id}": ${shown(partsFile)} is missing. Convert the model first.`);
  let parts;
  try {
    parts = JSON.parse(readFileSync(partsFile, 'utf8'));
  } catch {
    return stop(`The model's ${shown(partsFile)} is damaged: it cannot be read. Convert the model again.`);
  }

  const failures = check(guide, parts);
  if (failures.length > 0) return { ok: false, sentences: [...say, ...failures, 'Nothing was changed.'] };

  const target = join(folder, 'guide.json');
  if (resolve(target) === from) return { ok: true, sentences: [`${shown(target)} is this file already. Nothing was changed.`] };
  let keptAt;
  if (existsSync(target)) {
    if (readFileSync(target, 'utf8') === text) return { ok: true, sentences: [`The guide for "${id}" is already this file. Nothing was changed.`] };
    if (!replace) return stop(`There is already a guide for "${id}". Nothing was changed. Add --replace to put this one in its place; the old one is then kept as a dated copy.`);
    const keep = join(root, 'guides-private', '_replaced');
    mkdirSync(keep, { recursive: true });
    keptAt = join(keep, `${id}.guide.${stamp(now)}.json`);
    // (Two replacements in one second: the first copy is never written over.)
    for (let n = 2; existsSync(keptAt); n++) keptAt = join(keep, `${id}.guide.${stamp(now)}-${n}.json`);
    copyFileSync(target, keptAt);
    say.push(`The guide that was there is kept as ${shown(keptAt)}.`);
  }
  copyFileSync(from, target);
  say.push(`The guide for "${id}" is now ${shown(target)}${isPublic ? '' : ' (a private model: it is not part of the public site)'}.`);
  say.push('Nothing has been published. To publish: npm run deploy -- --dry, then npm run deploy.');
  return { ok: true, sentences: say, placedAt: target, ...(keptAt ? { keptAt } : {}) };
}

/** The checks, run by vitest on src/author/place.test.ts (which prints each sentence). A failure gives one sentence that points at them. */
function checkThroughVitest(file, partsFile) {
  const vitest = resolve(projectRoot, 'node_modules', 'vitest', 'vitest.mjs');
  const run = spawnSync(process.execPath, [vitest, 'run', 'src/author/place.test.ts', '--no-file-parallelism', '--reporter=dot'], {
    cwd: projectRoot,
    stdio: 'inherit',
    env: { ...process.env, GUIDE_PLACE_FILE: file, GUIDE_PLACE_PARTS: partsFile },
  });
  return run.status === 0 ? [] : ['The guide did not pass its checks (each problem is listed above, in plain words).'];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const unknown = args.filter((arg) => arg.startsWith('--') && arg !== '--replace');
  const [file] = args.filter((arg) => !arg.startsWith('--'));
  if (!file || unknown.length > 0) {
    console.error('Say which file:  npm run guide:place -- <path to the finished guide file> [--replace]');
    process.exit(2);
  }
  const from = resolve(process.cwd(), file);
  const result = placeGuide(from, {
    root: projectRoot,
    replace: args.includes('--replace'),
    check: (guide) => {
      const listed = JSON.parse(readFileSync(join(projectRoot, 'package.json'), 'utf8')).pages?.guides ?? [];
      const folder = listed.includes(guide.id) ? join(projectRoot, 'public', 'guides', guide.id) : join(projectRoot, 'guides-private', guide.id);
      return checkThroughVitest(from, join(folder, 'parts.json'));
    },
  });
  for (const sentence of result.sentences) (result.ok ? console.log : console.error)(sentence);
  if (!result.ok) console.error('Not placed.');
  process.exit(result.ok ? 0 : 1);
}
