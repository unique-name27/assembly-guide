// Says what a guide makes of a model that was converted again, after the CAD changed:
//
//   npm run guide:rebind -- <guide.json> --to <folder of the new model> [--from <folder of the old model>] [--write <new guide file>]
//
// It prints what changed in the model (added, removed, renamed, moved, changed shape, a name that
// now points at another part, a count that changed; this part needs --from), then one line for every
// step: "still fits", or exactly what no longer fits. It never points a binding somewhere else by
// itself. Without --write it changes nothing. With --write it writes a copy of the guide in which
// only the bindings proven unchanged are carried over (a part with the same id, shape and place; or,
// with --from, a part that was only renamed), every other step is marked for the author, and the
// new conversion is named. While steps are marked the page refuses to play that copy: open it in
// "Write the steps", settle what is marked, and save the finished guide.
//
// Exit codes: 0 every step still fits, 1 a step needs the author, 2 bad arguments or unreadable files.
// The logic is in rebind.mjs, so tests can call it.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from './convert/cli_args.mjs';
import { insideReal, plainPath } from './real-place.mjs';
import { rebind, rebindCopy } from './rebind.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const USAGE = 'Usage: npm run guide:rebind -- <guide.json> --to <folder of the new model> [--from <folder of the old model>] [--write <new guide file>]';

function stop(sentence) {
  console.error(sentence);
  console.error(USAGE);
  process.exit(2);
}

function readJson(path, what) {
  if (!existsSync(path)) stop(`There is no ${what} at ${path}.`);
  try {
    return JSON.parse(readFileSync(path, 'utf8').replace(/^﻿/, ''));
  } catch {
    stop(`The ${what} at ${path} cannot be read: it is damaged or not JSON.`);
  }
}

function bundle(folder, what) {
  const dir = resolve(folder);
  if (existsSync(join(dir, '_writing.json'))) stop(`The ${what} in ${dir} was stopped while it was being written. Run the conversion again first.`);
  const file = existsSync(dir) && !dir.toLowerCase().endsWith('.json') ? join(dir, 'parts.json') : dir;
  const parts = readJson(file, `${what} (parts.json)`);
  if (!parts || !Array.isArray(parts.parts) || !Array.isArray(parts.geos)) stop(`${file} is not a parts.json made by the converter.`);
  return parts;
}

function main() {
  let parsed;
  try {
    parsed = parseArgs(process.argv.slice(2), ['to', 'from', 'write']);
  } catch (error) {
    stop(error.message);
  }
  const { positionals, options } = parsed;
  if (positionals.length !== 1) stop('Name one guide file.');
  if (typeof options.to !== 'string') stop('Say where the new model is: --to <folder>.');
  const guide = readJson(resolve(positionals[0]), 'guide file');
  if (!guide || typeof guide !== 'object' || !Array.isArray(guide.steps) || typeof guide.bindings !== 'object') stop('That file is not a finished guide. (A draft is opened in "Write the steps", which checks it against the model by itself.)');
  const to = bundle(options.to, 'new model');
  const from = typeof options.from === 'string' ? bundle(options.from, 'old model') : null;
  let out = null;
  if (typeof options.write === 'string') {
    out = resolve(options.write);
    if (!out.toLowerCase().endsWith('.json')) stop('--write must name a .json file.');
    if (existsSync(out)) stop(`There is already a file at ${out}. Name a new file; nothing is ever written over.`);
    if (!plainPath(options.write)) stop(`Not written: --write ${options.write} is not a plain file path. Give a file with a drive letter or a relative one, with no double slash at the start and no colon in a name.`);
    // Under public/ only when everything is the project's own: the new model is under public/, and the guide
    // that was given is under public/ or fixtures/. Judged by where the files really are (tools/real-place.mjs).
    const ownGuide = plainPath(positionals[0]) && (insideReal(resolve(positionals[0]), join(ROOT, 'public')) || insideReal(resolve(positionals[0]), join(ROOT, 'fixtures')));
    const ownModel = plainPath(options.to) && insideReal(resolve(options.to), join(ROOT, 'public'));
    for (const closed of [join(ROOT, 'public'), join(ROOT, 'dist'), join(ROOT, 'fixtures')])
      if (insideReal(out, closed) && !(ownGuide && ownModel && closed === join(ROOT, 'public'))) stop(`Not written: a guide for a private model never goes under ${closed}. Write it under guides-private instead.`);
  }

  const result = rebind(guide, to, from);
  for (const line of result.lines) console.log(line);
  if (out) {
    const copy = rebindCopy(guide, result, to, new Date().toISOString());
    writeFileSync(out, `${JSON.stringify(copy, null, 2)}\n`, 'utf8');
    const steps = copy._rebind ? copy._rebind.steps.length : 0;
    const rows = copy._rebind ? copy._rebind.bindings.length : 0;
    console.log('');
    console.log(
      `Wrote ${out}: a copy for the model "${to.id}".` +
        (copy._rebind
          ? ` ${steps} ${steps === 1 ? 'step' : 'steps'} and ${rows} ${rows === 1 ? 'entry of the parts list are' : 'entries of the parts list are'} marked as needing you. The page will not play it until they are settled in "Write the steps".`
          : ' Every binding was carried over, and it plays as it is.'),
    );
    console.log('The guide you gave was not changed.');
  }
  process.exit(result.fits ? 0 : 1);
}

main();
