// Runs ONE pass of the screenshot checks against the built site, and leaves nothing running.
//
//   node tools/shots/run.mjs <wide|mid|phone|looks|big|walk-pose|walk-cost|walk-ui|walk-links|walk-phone|walk-faults|walk-pictures|walk-routes|walk-big> <outDir> [options]
//   node tools/shots/run.mjs <write-keys|write-wide|write-draft|write-preview|write-fixes|write-second|write-third|write-fourth|write-fourth-picture|write-fifth|write-fifth-small|write-sixth|write-sixth-small|write-sixth-stills|write-stills-torque|write-inputs|write-picture|write-phone|write-big|write-private|write-faults|write-stills|write-marks> <outDir> [options]
//   node tools/shots/run.mjs <m7-touch|m7-keys|m7-scan|m7-print> <outDir> [options]   (tools/shots/m7-steps.mjs says what each holds)
//   node tools/shots/run.mjs own-lines <outDir> [options]   (tools/shots/own-lines.mjs says what it holds)
//   node tools/shots/run.mjs <steps.json> <outDir> --size 960x540 [options]
//
// It builds nothing itself: run "npm run build" first. It starts the preview server on port 8841
// (serving dist), runs tools/shot.mjs once with the step list, and always stops the server again,
// whether the checks passed, failed or were interrupted. The exit code is shot.mjs's own (0 only
// when every step passed and the page logged no error), or 2 when the run could not start.
//
// With a name (wide, mid, phone, looks, big, walk-pose, walk-cost, walk-ui, walk-links, walk-phone, walk-faults, walk-pictures, walk-routes, walk-big;
// write-keys, write-wide, write-draft, write-preview, write-fixes, write-second, write-third, write-fourth, write-fourth-picture, write-fifth, write-fifth-small, write-sixth, write-sixth-small, write-sixth-stills, write-stills-torque, write-inputs, write-picture, write-phone, write-big, write-private, write-faults,
// write-stills, write-marks) the step list is first written by tools/shots/make-steps.mjs
// into <outDir>, from the parts.json the built site serves, and the window size is the one that
// goes with the name. With a file, give the size yourself.
//
// "big", "walk-cost", "walk-big" and "write-big" time the viewer on a model of thousands of parts: the stand-in copied 20 times. That
// guide is written into a copy of the built site inside <outDir> (which must be outside the
// repository), and the copy is what is served; dist and public are never written to.
// "walk-faults" and "write-faults" do the same for guides whose guide.json must not be used (one fault; cut short; a draft file in its place).
//
// Options:
//   --size WxH      window size in CSS pixels (needed with a steps file)
//   --dist <dir>    serve this folder instead of dist (a scratch copy of the built site)
//   --guide <id>    open this guide instead of the stand-in (#/g/<id>); steps files only
//   --query <text>  put this after "?" in the address, e.g. "q=low&debug=1"; steps files only
//   --from N, --count M, --force, --gpu   passed on to tools/shot.mjs (see its header)
//
// The runs of "Write the steps" (write-keys, write-wide, write-draft, write-preview, write-fixes, write-second, write-third, write-fourth, write-fourth-picture, write-fifth, write-fifth-small, write-sixth, write-sixth-small, write-sixth-stills, write-stills-torque, write-inputs, write-picture,
// write-phone, write-big, write-private, write-faults, write-stills, write-marks) are named runs too: tools/shots/make-steps.mjs lists them all.
//
// The preview's port is 8841; set SHOTS_PORT to use another one when 8841 is taken by something else.
// Keep to one run at a time: this PC is unstable under sustained load.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { connect } from 'node:net';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// 8841 unless SHOTS_PORT names another (for when something that is not ours already has 8841).
const PORT = Number(process.env.SHOTS_PORT) || 8841;
/** A whole run that takes longer than this has hung; it is stopped. (The longest run, "wide", takes about six minutes.) */
const RUN_LIMIT_MS = Number(process.env.SHOTS_RUN_LIMIT_MS) || 12 * 60 * 1000;
const projectDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const USAGE = 'usage: node tools/shots/run.mjs <wide|mid|phone|looks|big|walk-pose|walk-cost|walk-ui|walk-links|walk-phone|walk-faults|walk-pictures|walk-routes|walk-big|write-keys|write-wide|write-draft|write-preview|write-fixes|write-second|write-third|write-fourth|write-fourth-picture|write-fifth|write-fifth-small|write-sixth|write-sixth-small|write-sixth-stills|write-stills-torque|write-inputs|write-picture|write-phone|write-big|write-private|write-faults|write-stills|write-marks|own-lines|m7-touch|m7-keys|m7-scan|m7-print|steps.json> <outDir> [--size WxH] [--dist dir] [--guide id] [--query text] [--from N] [--count M] [--force] [--gpu]';

const argv = process.argv.slice(2);
const [what, outArg] = argv;
if (!what || !outArg || what.startsWith('--') || outArg.startsWith('--')) {
  console.error(USAGE);
  process.exit(2);
}
let size = null;
let distDir = join(projectDir, 'dist');
let guide = null;
let query = '';
const passOn = [];
for (let i = 2; i < argv.length; i++) {
  const arg = argv[i];
  if (arg === '--size') size = argv[++i];
  else if (arg === '--dist') distDir = resolve(argv[++i]);
  else if (arg === '--guide') guide = argv[++i];
  else if (arg === '--query') query = argv[++i];
  else if (arg === '--from' || arg === '--count') passOn.push(arg, argv[++i]);
  else if (arg === '--force' || arg === '--gpu') passOn.push(arg);
  else {
    console.error(`unknown option ${arg}\n${USAGE}`);
    process.exit(2);
  }
}
const outDir = isAbsolute(outArg) ? outArg : resolve(outArg);
mkdirSync(outDir, { recursive: true });

if (!existsSync(join(distDir, 'index.html'))) {
  console.error(`[runner] there is no built site in ${distDir}. Run "npm run build" first.`);
  process.exit(2);
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const listeningOn = (host) =>
  new Promise((done) => {
    const socket = connect({ port: PORT, host });
    socket.once('connect', () => {
      socket.destroy();
      done(true);
    });
    socket.once('error', () => done(false));
    socket.setTimeout(1000, () => {
      socket.destroy();
      done(false);
    });
  });
// The preview server may listen on IPv6 only (::1), so both addresses are tried.
const listening = async () => (await listeningOn('127.0.0.1')) || (await listeningOn('::1'));

// The step list: written now for a named run, or the file that was given.
let stepsFile;
let address = `http://localhost:${PORT}/`;
if (/\.json$/i.test(what)) {
  stepsFile = resolve(what);
  if (!existsSync(stepsFile)) {
    console.error(`[runner] the steps file ${stepsFile} does not exist.`);
    process.exit(2);
  }
  if (!size) {
    console.error(`[runner] a steps file needs a window size, for example --size 960x540.`);
    process.exit(2);
  }
  address += `${query ? `?${query}` : ''}${guide ? `#/g/${guide}` : ''}`;
} else {
  const { RUNS, makeBigGuide, makeFaultyGuides, writeSteps } = await import('./make-steps.mjs');
  const run = RUNS[what];
  if (!run) {
    console.error(`[runner] "${what}" is not a run. The runs are: ${Object.keys(RUNS).join(', ')}; or give a steps .json file.`);
    process.exit(2);
  }
  if (guide || query) {
    console.error('[runner] --guide and --query only go with a steps file; the named runs set their own address.');
    process.exit(2);
  }
  try {
    stepsFile = writeSteps(outDir, { distDir })[what];
    // The big guide goes into a scratch copy of the built site, and that copy is served.
    if (run.big) distDir = makeBigGuide(distDir, outDir);
    // The two guides that must not be used go into a scratch copy too.
    if (run.faulty) distDir = makeFaultyGuides(distDir, outDir);
  } catch (error) {
    console.error(`[runner] the steps could not be written: ${error.message}`);
    process.exit(2);
  }
  size ??= run.size;
}

if (await listening()) {
  console.error(`[runner] something is already listening on port ${PORT}; stop it first. Nothing was started.`);
  process.exit(2);
}

const preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort', '--outDir', distDir], { cwd: projectDir, stdio: ['ignore', 'pipe', 'pipe'] });
let previewOutput = '';
preview.stdout.on('data', (data) => (previewOutput += data));
preview.stderr.on('data', (data) => (previewOutput += data));
let previewExited = false;
preview.once('exit', () => (previewExited = true));

let shot = null;
// Stops a process and everything it started. shot.mjs starts a browser, and on Windows stopping
// a process does not stop its children, so the whole tree is taken down by name of its root.
const stopTree = (child) => {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32' && child.pid) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill();
};
const stopAll = () => {
  stopTree(shot);
  stopTree(preview);
};
// Ctrl+C, a closed terminal or a kill still takes the server and the browser run down with it.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.once(signal, () => {
    stopAll();
    process.exit(130);
  });
}
process.once('exit', stopAll);

let code = 2;
try {
  let up = false;
  for (let i = 0; i < 60 && !up && !previewExited; i++) {
    await sleep(250);
    up = await listening();
  }
  if (!up) throw new Error(`the preview server did not start: ${previewOutput.trim() || 'no output'}`);
  console.log(`[runner] preview is up on ${PORT}, serving ${distDir}`);
  console.log(`[runner] ${address}  at ${size}  steps ${stepsFile}`);
  shot = spawn(process.execPath, ['tools/shot.mjs', address, outDir, '--size', size, '--steps', stepsFile, ...passOn], { cwd: projectDir, stdio: 'inherit' });
  const limit = setTimeout(() => {
    console.log(`[runner] the run took longer than ${RUN_LIMIT_MS / 60000} minutes and was stopped`);
    stopTree(shot);
  }, RUN_LIMIT_MS);
  code = await new Promise((done) => shot.once('exit', (exitCode) => done(exitCode ?? 1)));
  clearTimeout(limit);
  shot = null;
  console.log(`[runner] shot.mjs exit code ${code}`);
} catch (error) {
  console.log(`[runner] ${error.message}`);
} finally {
  stopTree(preview);
  for (let i = 0; i < 30 && !previewExited; i++) await sleep(100);
  await sleep(300);
  console.log(`[runner] preview stopped: ${previewExited}; still listening on ${PORT}: ${await listening()}`);
}
process.exit(code);
