// Proves that a conversion that is stopped can be continued by running the same command again,
// and that the result is byte for byte the same as a conversion that was never stopped.
//
//   node tools/convert/resume_check.mjs [<step file>] [--work <folder>] [--slice <seconds>] [--keep]
//
// <step file> defaults to the stand-in (fixtures/standin-4u/standin-4u.step). Use it on a real file
// to see how that file behaves before you rely on it. It is HEAVY: it converts the file about eight
// times, one after the other (never two at once). It is not part of "npm test" for that reason.
//
// What it does, in order:
//   1. Copies the STEP file into the work folder with one comment line added near the top. The
//      copy reads exactly like the original, but its fingerprint (hash) differs, so it gets a
//      conversion cache of its own (.cache/convert/<hash of the copy>) and every case below
//      really meshes the file instead of finding the work already done. A hints file beside the
//      original (<name>.hints.json) is copied beside the copy too.
//   2. ref  converts the copy once, from an empty cache, with nothing stopped. Everything else is
//           compared with this.
//   3. a    empty cache; runs with --max-seconds <slice> (0.2 when not given) again and again
//           until it finishes. Each run must stop with exit code 3 and the last one must end with 0.
//           At least two stops are required, or the case fails (use a smaller --slice).
//   4. b    empty cache; kills the whole process tree (the command and the Python reader under
//           it) in the middle of meshing: as soon as about a third of the part shapes are done.
//           Then runs the same command again. A small file (under 500 part shapes) meshes faster
//           than a kill lands, so for this case the reader waits 0.15 s after each shape
//           (ASSEMBLY_GUIDE_TEST_MESH_DELAY; it changes nothing that is written).
//           The kill only counts when the reader had not finished: the case fails otherwise.
//   The one moment no case can hit on purpose (the few milliseconds in which the three bundle
//   files are swapped in) is covered by the unit tests in tools/convert/resume.test.mjs.
//   5. c    finished cache; kills the process tree while it packs the model and works out the
//           blow-up, then runs the same command again.
//   6. c2   like c, but the output folder already holds a finished guide: after the kill that
//           guide must be exactly as it was.
//   7. d    finished cache; two runs one after the other with different --out folders.
//   For every case it checks: the exit codes; that a stopped run left no model.glb, parts.json or
//   _report.json in an empty output folder (nothing half-written that looks finished), and no
//   "_writing.json" mark of a run stopped while writing; and that model.glb and parts.json are
//   byte for byte the same as the ref run's (_report.json is compared too and printed, but it is
//   not required to match).
//
// --work   where the copy, the output folders and the logs go. Default: guides-private/_resume-check
//          (private and never committed, because a real file's copy is as confidential as the file).
//          The folder is removed at the end unless --keep is given or it was there before.
// --keep   keep the work folder (the logs of every run are in <work>/logs).
// The cache of the copy is removed at the end; the cache of the original file is never touched.
//
// Exit codes: 0 every case passed, 1 a case failed (the table says which), 2 bad arguments.
// Windows: the tree is killed with "taskkill /T /F", exactly what closing the window does.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from './cli_args.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const CONVERT = join(HERE, 'convert.mjs');
const BUNDLE = ['model.glb', 'parts.json', '_report.json'];
const WRITING = '_writing.json';
const ID = 'resume-check';

/** The text of a STEP file with a comment line after its first line: read the same, hashed differently. */
export function withComment(text) {
  const end = text.indexOf('\n');
  if (!text.startsWith('ISO-10303-21;') || end === -1) throw new Error('This does not look like a STEP file: it does not start with "ISO-10303-21;".');
  const eol = text[end - 1] === '\r' ? '\r\n' : '\n';
  return `${text.slice(0, end + 1)}/* copy made by resume_check.mjs: same model, its own cache */${eol}${text.slice(end + 1)}`;
}

function sha16(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex').slice(0, 16);
}

/** Runs the convert command; resolves with { code, log }. `watch(child, text)` sees the output as it comes and may kill the tree. */
function convert(step, out, extra = [], watch = null, env = {}) {
  return new Promise((done) => {
    const child = spawn(process.execPath, [CONVERT, step, '--id', ID, '--out', out, ...extra], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32', env: { ...process.env, ...env } });
    let log = '';
    const take = (chunk) => {
      log += chunk.toString();
      if (watch) watch(child, log);
    };
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    child.on('close', (code, signal) => done({ code: code ?? (signal ? `killed (${signal})` : null), log }));
    if (watch) watch(child, log);
  });
}

/** Kills the command and everything it started (the Python reader), at once and without warning. */
function killTree(child) {
  if (child.exitCode !== null || child.killed) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else process.kill(-child.pid, 'SIGKILL');
}

function protosDone(cacheDir) {
  const dir = join(cacheDir, 'raw', 'protos');
  return existsSync(dir) ? readdirSync(dir).filter((name) => name.endsWith('.bin')).length : 0;
}

/** Bundle files an output folder holds (and the mark of a run stopped while writing). */
function finishedFiles(out) {
  return [...BUNDLE, WRITING].filter((name) => existsSync(join(out, name)));
}

function same(a, b) {
  return existsSync(a) && existsSync(b) && readFileSync(a).equals(readFileSync(b));
}

async function main() {
  let parsed;
  try {
    parsed = parseArgs(process.argv.slice(2), ['work', 'slice'], ['keep']);
    if (parsed.positionals.length > 1) throw new Error('Give at most one STEP file.');
    if (parsed.options.slice !== undefined && !(Number(parsed.options.slice) > 0)) throw new Error('--slice must be a number of seconds above 0.');
  } catch (error) {
    console.error(`${error.message}\nUsage: node tools/convert/resume_check.mjs [<step file>] [--work <folder>] [--slice <seconds>] [--keep]`);
    return 2;
  }
  const original = resolve(parsed.positionals[0] ?? join(ROOT, 'fixtures', 'standin-4u', 'standin-4u.step'));
  if (!existsSync(original)) {
    console.error(`No such file: ${original}`);
    return 2;
  }
  const slice = Number(parsed.options.slice ?? 0.2);
  const work = resolve(parsed.options.work ?? join(ROOT, 'guides-private', '_resume-check'));
  const workExisted = existsSync(work);
  mkdirSync(join(work, 'logs'), { recursive: true });
  const step = join(work, basename(original));
  writeFileSync(step, withComment(readFileSync(original, 'latin1')), 'latin1');
  const hints = original.replace(/\.(step|stp)$/i, '.hints.json');
  if (hints !== original && existsSync(hints)) copyFileSync(hints, step.replace(/\.(step|stp)$/i, '.hints.json'));
  const cacheDir = join(ROOT, '.cache', 'convert', sha16(step));
  if (cacheDir === join(ROOT, '.cache', 'convert', sha16(original))) throw new Error('The copy has the same hash as the original; refusing to touch its cache.');
  const emptyCache = () => rmSync(cacheDir, { recursive: true, force: true });
  const outOf = (name) => join(work, 'out', name);
  const logOf = (name, text) => writeFileSync(join(work, 'logs', `${name}.log`), text);
  console.log(`Checking that a stopped conversion carries on and gives the same files: ${relative(ROOT, original) || original}`);
  console.log(`  copy and output: ${work}`);
  console.log(`  cache of the copy: ${relative(ROOT, cacheDir)} (emptied before cases ref, a and b, removed at the end)`);

  const rows = [];
  const row = (name, what, codes, notes, outName) => {
    const out = outOf(outName ?? name);
    const glb = name === 'ref' ? 'ref' : same(join(out, 'model.glb'), join(outOf('ref'), 'model.glb')) ? 'same' : 'DIFFERENT';
    const parts = name === 'ref' ? 'ref' : same(join(out, 'parts.json'), join(outOf('ref'), 'parts.json')) ? 'same' : 'DIFFERENT';
    const report = name === 'ref' ? 'ref' : same(join(out, '_report.json'), join(outOf('ref'), '_report.json')) ? 'same' : 'differs';
    const left = finishedFiles(out).filter((f) => f === WRITING);
    const problems = [...notes.filter((n) => n.startsWith('FAIL')), ...(glb === 'DIFFERENT' || parts === 'DIFFERENT' ? ['FAIL: the files differ from the run that was never stopped'] : []), ...(left.length ? [`FAIL: ${WRITING} left behind`] : [])];
    rows.push({ name, what, codes: codes.join(' -> '), glb, parts, report, ok: problems.length === 0, notes: [...notes, ...problems.filter((p) => !notes.includes(p))] });
    console.log(`  case ${name} (${what}): ${problems.length === 0 ? 'ok' : 'FAILED'}`);
  };

  // ref: never stopped.
  emptyCache();
  let run = await convert(step, outOf('ref'));
  logOf('ref', run.log);
  if (run.code !== 0) {
    console.error(`The run that was never stopped did not succeed (exit code ${run.code}); see ${join(work, 'logs', 'ref.log')}. Nothing else was checked.`);
    return 1;
  }
  const total = Number(/(\d+) unique part shapes/.exec(run.log)?.[1] ?? 0);
  const packing = /Packing time: loading and welding ([\d.]+)s, simplifying ([\d.]+)s, working out the blow-up ([\d.]+)s, compressing ([\d.]+)s/.exec(run.log);
  const packSeconds = packing ? packing.slice(1).reduce((sum, v) => sum + Number(v), 0) : 1;
  row('ref', 'never stopped', [run.code], [`${total} part shapes; packing took ${packSeconds.toFixed(2)} s`]);

  // a: stopped by --max-seconds, again and again.
  emptyCache();
  {
    const codes = [];
    const notes = [];
    let log = '';
    for (let i = 0; i < Math.max(60, total + 5); i++) {
      run = await convert(step, outOf('a'), ['--max-seconds', String(slice)]);
      codes.push(run.code);
      log += `\n===== run ${i + 1} =====\n${run.log}`;
      if (run.code === 3) {
        const leftHere = finishedFiles(outOf('a'));
        if (leftHere.length) notes.push(`FAIL: after a stop, the output folder holds ${leftHere.join(', ')}`);
        continue;
      }
      break;
    }
    logOf('a', log);
    const stops = codes.filter((c) => c === 3).length;
    if (stops < 2) notes.push(`FAIL: only ${stops} stop(s); give a smaller --slice`);
    if (codes[codes.length - 1] !== 0) notes.push(`FAIL: the last run ended with ${codes[codes.length - 1]}, not 0`);
    if (/EXPLODE_FALLBACK|blow-up was not worked out/.test(run.log)) notes.push('FAIL: the last run left the blow-up out');
    const shown = codes.length > 6 ? [...codes.slice(0, 2), `… ${codes.length - 3} more …`, codes[codes.length - 1]] : codes;
    row('a', `--max-seconds ${slice}, run until done`, shown, [`${stops} stops, then ${codes[codes.length - 1]}`, ...notes]);
  }

  // b: the tree killed in the middle of meshing.
  emptyCache();
  {
    const notes = [];
    const target = Math.max(1, Math.floor(total / 3));
    let killedAt = null;
    let timer = null;
    // A small file meshes in under a second, faster than a kill lands. The reader then waits a
    // little after each shape (ASSEMBLY_GUIDE_TEST_MESH_DELAY, read only by read_ocp.py and changing
    // nothing it writes), so that the kill really comes in the middle. A big file needs no help.
    const delay = total < 500 ? 0.15 : 0;
    run = await convert(step, outOf('b'), [], (child) => {
      if (timer) return;
      timer = setInterval(() => {
        const done = protosDone(cacheDir);
        if (done >= target && done < total) {
          killedAt = done;
          clearInterval(timer);
          killTree(child);
        }
      }, 2);
      child.on('close', () => clearInterval(timer));
    }, delay ? { ASSEMBLY_GUIDE_TEST_MESH_DELAY: String(delay) } : {});
    const first = run;
    const after = protosDone(cacheDir);
    if (killedAt === null || /read_ocp: complete in/.test(first.log) || after >= total) notes.push('FAIL: the meshing ended before the kill could happen');
    else notes.push(`killed with ${killedAt} of ${total} part shapes meshed (${after} on disk once it had stopped${delay ? `; the reader waited ${delay} s after each shape` : ''})`);
    const leftHere = finishedFiles(outOf('b'));
    if (leftHere.length) notes.push(`FAIL: after the kill, the output folder holds ${leftHere.join(', ')}`);
    run = await convert(step, outOf('b'));
    logOf('b', `${first.log}\n===== after the kill =====\n${run.log}`);
    const reused = /(\d+) of (\d+) part shapes were already made/.exec(run.log);
    if (reused) notes.push(`the next run reused ${reused[1]} of ${reused[2]}`);
    if (run.code !== 0) notes.push(`FAIL: the run after the kill ended with ${run.code}`);
    row('b', 'tree killed while meshing', [first.code, run.code], notes);
  }

  // c and c2: the tree killed while packing and working out the blow-up (the cache is finished now).
  for (const name of ['c', 'c2']) {
    const notes = [];
    const out = outOf(name);
    // A small model packs in half a second, and a kill aimed at the middle of that can land after
    // it. That says nothing about stopping and carrying on, so the kill is tried again at other
    // moments; only when none of them lands inside the packing is the case left untried.
    const moments = [0.5, 0.35, 0.65, 0.25, 0.75, 0.15];
    let landed = false;
    let first = null;
    for (const share of moments) {
      rmSync(out, { recursive: true, force: true });
      if (name === 'c2') cpSync(outOf('ref'), out, { recursive: true });
      let killedIn = null;
      let armed = false;
      first = await convert(step, out, [], (child, log) => {
        if (armed || !/read_ocp: complete in/.test(log)) return;
        armed = true;
        // The blow-up is nearly all of the packing.
        setTimeout(() => {
          killedIn = /Wrote model\.glb/.test(log) ? 'too late' : 'packing';
          killTree(child);
        }, Math.max(50, packSeconds * 1000 * share));
      });
      landed = !/Wrote model\.glb/.test(first.log) && killedIn === 'packing';
      if (landed) break;
    }
    if (!landed) {
      rmSync(out, { recursive: true, force: true });
      rows.push({ name, what: name === 'c' ? 'tree killed while packing' : 'killed while packing over a guide', codes: 'not tried', glb: '-', parts: '-', report: '-', ok: true, untried: true, notes: [`not tried: the packing takes only ${packSeconds.toFixed(2)} s, too short to stop in the middle (${moments.length} tries)`] });
      console.log(`  case ${name}: could not be tried (the packing is too short to stop in the middle)`);
      continue;
    }
    notes.push('killed while packing');
    if (name === 'c') {
      const leftHere = finishedFiles(out);
      if (leftHere.length) notes.push(`FAIL: after the kill, the output folder holds ${leftHere.join(', ')}`);
    } else {
      const changed = BUNDLE.filter((f) => !same(join(out, f), join(outOf('ref'), f)));
      notes.push(changed.length ? `FAIL: the guide already there was changed (${changed.join(', ')})` : 'the guide already there was left as it was');
    }
    const stray = existsSync(out) ? readdirSync(out).filter((f) => f.endsWith('.tmp')) : [];
    if (stray.length) notes.push(`left ${stray.join(', ')} behind (not a finished file)`);
    run = await convert(step, out);
    logOf(name, `${first.log}\n===== after the kill =====\n${run.log}`);
    if (run.code !== 0) notes.push(`FAIL: the run after the kill ended with ${run.code}`);
    row(name, name === 'c' ? 'tree killed while packing' : 'killed while packing over a guide', [first.code, run.code], notes);
  }

  // d: two runs one after the other into different folders.
  {
    const one = await convert(step, outOf('d1'));
    const two = await convert(step, outOf('d2'));
    logOf('d', `${one.log}\n===== second run =====\n${two.log}`);
    const notes = [];
    if (one.code !== 0 || two.code !== 0) notes.push('FAIL: a run did not end with 0');
    if (!same(join(outOf('d1'), 'model.glb'), join(outOf('d2'), 'model.glb')) || !same(join(outOf('d1'), 'parts.json'), join(outOf('d2'), 'parts.json'))) notes.push('FAIL: the two folders differ');
    row('d', 'two runs, two --out folders', [one.code, two.code], notes, 'd2');
  }

  console.log('');
  console.log('case  what                                    exit codes      model.glb  parts.json  _report.json  result');
  for (const r of rows) {
    console.log(`${r.name.padEnd(5)} ${r.what.padEnd(39)} ${r.codes.padEnd(15)} ${r.glb.padEnd(10)} ${r.parts.padEnd(11)} ${r.report.padEnd(13)} ${r.untried ? 'not tried' : r.ok ? 'ok' : 'FAILED'}`);
    for (const note of r.notes) console.log(`        ${note}`);
  }
  const failed = rows.filter((r) => !r.ok).length;
  const untried = rows.filter((r) => r.untried).length;
  console.log('');
  if (failed) console.log(`${failed} case(s) FAILED. The log of every run is in ${join(work, 'logs')}.`);
  else if (untried) console.log(`Every case that could be tried passed: a stopped conversion carries on when the same command is run again, and gives the same files. ${untried} case(s) could not be tried, because this model packs too quickly to be stopped in the middle; a larger model tries them.`);
  else console.log('Every case passed: a stopped conversion carries on when the same command is run again, and gives the same files.');

  rmSync(cacheDir, { recursive: true, force: true });
  if (!parsed.options.keep && !workExisted) rmSync(work, { recursive: true, force: true });
  else console.log(`The copy, the output folders and the logs are in ${work}.`);
  return failed ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(
    (code) => process.exit(code),
    (error) => {
      console.error(`resume_check: ${error.stack ?? error.message}`);
      process.exit(1);
    },
  );
}
