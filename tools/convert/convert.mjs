// The command people run: STEP file in, guide bundle out.
//
//   node tools/convert/convert.mjs <step file> --id <guideId>
//        [--out <folder>] [--max-seconds N] [--up +Z] [--front -Y] [--hints <file> | --hints none]
//
// WHERE IT WRITES. A guide this project publishes on purpose (its id is in package.json under
// "pages" -> "guides", or its folder is already under public/guides) goes to public/guides/<id>.
// Every other guide goes to guides-private/<id>, and --out under public/ is refused for it
// (out_dir.mjs): a real model can not be put into the public website by leaving a word out.
//
// Steps: hash the STEP file, read it with the Python/OCCT reader into .cache/convert/<hash>/,
// pack that into <out>/model.glb + parts.json + _report.json, print the report.
// --up is +Z (the default) or +Y. --front defaults to -Y with Z up and to +Z with Y up, and must
// not point along the up direction. --max-seconds limits the meshing time of one run (the time
// it takes to open the file is not counted); the meshes made so far are kept, and the same command
// run again carries on. The blow-up analysis cannot be carried on, so its own limit is 600 seconds,
// or --max-seconds when that is larger (a small --max-seconds never cuts the blow-up short). When
// the blow-up runs out of time the guide is still written, with every part left in place, and the
// report says so.
//
// STOPPING AND CARRYING ON. A run may be stopped at any moment (--max-seconds, Ctrl+C, closing the
// window, killing it): running the same command again carries on from the meshes already made,
// and the guide it writes is byte for byte the one a run that was never stopped writes.
// tools/convert/resume_check.mjs proves that on any STEP file. Nothing half-written ever looks
// finished: meshes and bundle files are written under a .tmp name and swapped in whole, and a run
// stopped in the middle of swapping the three bundle files in leaves _writing.json, which every
// tool that reads a bundle refuses, until the next conversion writes the guide again.
//
// THE HINTS FILE (optional) says what cannot always be worked out from the shapes: which parts
// are the base that everything else is taken off, and which parts move as one piece.
//
//   { "base":  ["<part id or group id>", ...],
//     "units": ["<group id>", ["<part id>", "<part id>", ...], ...] }
//
//   base   parts that stay put (a chassis made of a floor and separate walls). A group id stands
//          for every part in that group. Left out: one part is picked, and the report names it.
//   units  a whole group (its id), or a list of parts, that move as one piece (a board with the
//          sockets soldered to it). Left out: only sub-assemblies used more than once are units.
//   Ids are the ones in parts.json; convert once without hints to get them. --hints <file> names
//   the file; without it, <step file stem>.hints.json beside the STEP file is used when it is
//   there; --hints none uses no hints file at all, not even that one. The command prints which
//   hints file it used, or that it used none. An id that matches nothing fails the checks (a typo
//   is never ignored), and nothing is written.
//   When the report suggests sets of parts that are fitted as one piece (EXPLODE_UNITS_SUGGESTED),
//   the command writes them as a ready hints file, .cache/convert/<hash>/suggested.hints.json, and
//   prints the command line that converts again with it (hints.mjs suggestionLines). When the
//   checks failed it writes no file and prints no command, only the sets' ids. A run without a
//   suggestion removes that file, unless it is the hints file the run was given.
// Exit codes: 0 pass or warnings, 1 failed checks (or the file could not be read),
// 3 ran out of --max-seconds (run the same command again to continue), 2 bad arguments.
// When the checks fail, a guide that is already in the output folder is left exactly as it was
// and the failing report is written next to it as _report.failed.json. A file with no parts to
// show counts as failed. A later run that does not fail removes that file and says so.
// Every part in the bundle also gets its blow-up data (which way it leaves, in which layer, how
// far it travels); explode.mjs explains how that is worked out.
// Nothing is ever deleted outside the cache folder and those four files in the output folder
// (and their half-written .tmp copies and _writing.json).

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from './cli_args.mjs';
import { hintsLine, loadHints, suggestionLines } from './hints.mjs';
import { chooseOut } from './out_dir.mjs';
import { blowUpSeconds, checkOptions, directionLine, notFinishedLine, outcomeLines, pack, packTimeLine, readProgress, withDefaults } from './pack.mjs';
import { formatReport } from './report.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const PYTHON = join(ROOT, '.venv', 'Scripts', 'python.exe');
const READER = join(HERE, 'read_ocp.py');
const USAGE = [
  'Usage: node tools/convert/convert.mjs <step file> --id <guideId> [--out <folder>] [--max-seconds N] [--up +Z] [--front -Y] [--hints <file> | --hints none]',
  '  --out <folder>  where the guide is written. Left out: guides-private/<guideId>, or public/guides/<guideId> for a guide this project publishes.',
  '  --hints <file>  a JSON file naming the base and the parts that move as one piece:',
  '                  { "base": ["<part or group id>", ...], "units": ["<group id>", ["<part id>", "<part id>", ...], ...] }',
  '                  Without it, <step file stem>.hints.json beside the STEP file is used when it exists.',
  '  --hints none    use no hints file at all, not even one beside the STEP file (a file really called "none": --hints ./none).',
].join('\n');

function sha256OfFile(path) {
  return new Promise((done, fail) => {
    const hash = createHash('sha256');
    createReadStream(path)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => done(hash.digest('hex')))
      .on('error', fail);
  });
}

async function main() {
  let parsed;
  try {
    parsed = parseArgs(process.argv.slice(2), ['id', 'out', 'max-seconds', 'up', 'front', 'hints']);
  } catch (error) {
    console.error(`${error.message}\n${USAGE}`);
    return 2;
  }
  const { positionals, options } = parsed;
  const settings = withDefaults(options);
  const maxSeconds = options['max-seconds'];
  try {
    if (positionals.length !== 1) throw new Error('Give exactly one STEP file.');
    checkOptions(settings);
    if (maxSeconds !== undefined && !(Number(maxSeconds) >= 0)) throw new Error(`--max-seconds must be a number (got "${maxSeconds}")`);
  } catch (error) {
    console.error(`${error.message}\n${USAGE}`);
    return 2;
  }
  const stepFile = resolve(positionals[0]);
  if (!existsSync(stepFile)) {
    console.error(`No such file: ${stepFile}`);
    return 2;
  }
  if (!existsSync(PYTHON)) {
    console.error(`The Python environment is missing (${PYTHON}). Set it up as described in the project plan, then run this again.`);
    return 2;
  }
  let outDir;
  let outNote;
  try {
    const published = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).pages?.guides ?? [];
    ({ dir: outDir, note: outNote } = chooseOut({ root: ROOT, id: settings.id, out: options.out, stepFile, published, exists: existsSync }));
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  let hinted;
  try {
    hinted = loadHints({ option: options.hints, stepFile });
  } catch (error) {
    console.error(error.message);
    return 2;
  }

  const sha = await sha256OfFile(stepFile);
  const cacheDir = join(ROOT, '.cache', 'convert', sha.slice(0, 16));
  console.log(`Converting ${relative(ROOT, stepFile) || stepFile}`);
  console.log(`  cache:  ${relative(ROOT, cacheDir)}`);
  console.log(`  output: ${relative(ROOT, outDir) || outDir}`);
  if (outNote) console.log(`  ${outNote}`);
  console.log(`  ${hintsLine(hinted, stepFile)}`);
  console.log(`  ${directionLine(settings, options)}`);

  const readerArgs = [READER, stepFile, cacheDir];
  if (maxSeconds !== undefined) readerArgs.push('--max-seconds', String(maxSeconds));
  const readStarted = performance.now();
  const reader = spawnSync(PYTHON, readerArgs, { stdio: 'inherit' });
  const readSeconds = (performance.now() - readStarted) / 1000;
  if (reader.error) {
    console.error(`Could not start the STEP reader: ${reader.error.message}`);
    return 1;
  }
  if (reader.status === 3) {
    console.log(notFinishedLine(readProgress(cacheDir), maxSeconds));
    console.log('Run the same command again; it carries on from where it stopped.');
    return 3;
  }
  if (reader.status === 2) {
    console.error('The STEP file could not be read (the reason is on the line above). Nothing was written to the output folder.');
    return 1;
  }
  if (reader.status !== 0) {
    console.error(`The STEP reader stopped with an error (exit code ${reader.status}). Nothing was written to the output folder.`);
    return 1;
  }

  const result = await pack({
    rawDir: join(cacheDir, 'raw'),
    outDir,
    ...settings,
    hints: hinted.hints,
    hintsFile: hinted.path,
    maxSeconds: blowUpSeconds(maxSeconds === undefined ? undefined : Number(maxSeconds)),
  });
  for (const line of formatReport(result.report)) console.log(line);
  console.log(`Reading time: ${readSeconds.toFixed(1)}s including starting Python (the reader's "time:" line above splits the rest)`);
  console.log(packTimeLine(result.seconds));
  for (const line of outcomeLines(result, relative(ROOT, outDir) || outDir)) console.log(line);
  for (const line of suggestionLines({ report: result.report, parts: result.parts, cacheDir, stepFile, outDir, settings, options, hinted })) console.log(line);
  return result.report.result === 'fail' ? 1 : 0;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(`convert: ${error.stack ?? error.message}`);
    process.exit(1);
  },
);
