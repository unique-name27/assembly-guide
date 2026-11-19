// Headless-Chrome screenshot harness for the assembly guide (raw DevTools protocol, no dependencies).
//
//   node tools/shot.mjs <url> <outDir> [--size 960x540] [--steps steps.json | --step "<js>|<waitMs>|<name>" ...]
//                                      [--from N] [--count M] [--force] [--gpu] [--nowait]
//
// It opens the page, waits for window.__guide.ready, then runs the steps in order. Each step
// evaluates JS in the page (awaited if it returns a promise; a throw counts as a failure), does its
// click, drag and key presses, waits waitMs, then saves <outDir>/<name>.png (leave the name out to
// skip the screenshot). It finishes by printing window.__guide.stats(). A failed step, a console
// error or an uncaught exception is printed and makes the exit code 1, always.
//
// In a steps file a step is { "when": "<js>", "name": ..., "touch": ..., "safeArea": ..., "size": ..., "media": ..., "throttle": ..., "offline": ..., "webgl": ..., "reload": true, "eval": "<js>",
// "files": ..., "click": ..., "drag": ..., "key": ..., "keys": ..., "wait": ms, "shot": "<name>" }, every key optional, done in that order:
//   "when"   "<js giving true or false>": the step is only done when this gives true in the page as
//            it is before the step; otherwise the whole step is left out (and the log says so).
//            For a second try that is only needed when the first one could not be checked
//   "name"   a few words saying what the step is for; printed with its result in place of the
//            start of its JS, so the log can be read
//   "size"   [width, height]: changes the window size from this step on (CSS pixels), to check
//            that the page follows a resize or to look at another layout in the same run
//   "media"  { "prefers-reduced-motion": "reduce" }: what the page is told the person prefers,
//            from this step on ({} goes back to the defaults). "type": "print" in it shows the page
//            as it is printed (its print stylesheet), for pictures of the paper
//   "touch"  true: from this step on the page is told it is on a touch screen (touch points, a coarse
//            pointer, the window counted as a phone's); false goes back to a mouse
//   "safeArea" { "bottom": 34 }: what env(safe-area-inset-*) gives from this step on, as on a phone with a
//            home bar or a notch (top, right, bottom, left in CSS pixels; {} goes back to none)
//   "throttle" kilobits per second: slows every download to that speed and switches the browser's
//            cache off, from this step on (0 goes back to normal), to see what a slow first load
//            looks like
//   "offline" true: takes the network away from the page from this step on (false gives it back),
//            as a person does by switching it off. While it is away every request the page still
//            tries is printed as "[request]", and one to an http(s) address is a failure: a page
//            that says it keeps working without the network must not ask it for anything
//   "webgl"  false: from the next load of the page on, the browser behaves as one that cannot draw 3D
//            (a canvas gives no WebGL or WebGL 2 context); true gives 3D back, again from the next
//            load. Put a "reload" in the same step; a page with no 3D has no window.__guide.ready
//            to wait for, so use "reload": "nowait" and wait in the next step's eval
//   "reload" true: loads the page again from scratch and waits for the guide, for checks of what
//            happens on a cold load. "nowait": starts loading it again and goes straight on, so the
//            steps after it (their "wait" and "shot" only: the page may not be there yet for an
//            "eval") can take pictures while it is still loading
//   "files"  { "selector": "#write-file", "paths": ["C:/.../steps.xlsx"] }: puts those files into
//            that file input, as if a person had chosen them in the browser's own file window
//            (which a headless browser cannot show)
//   "click"  [x, y] or "<js giving {x, y}>": presses and releases the real left mouse button at
//            that point (CSS pixels), e.g. "click": "window.__guide.screenPos('<part id>')"
//   "drag"   [[x, y], [x, y], ...] or "<js giving such a list>": presses at the first point, moves
//            through the others and releases at the last one
//   "key"    "ArrowLeft" or ["Shift+Tab", "+"]: presses real keys, one after the other (the names are in
//            KEYS below; "Enter (held)" and "n (held)" hold the key down so that it repeats).
//            A name of one character that is not in KEYS (a letter, a digit, a space) is typed as
//            that character; "Alt+ArrowUp", "Alt+ArrowDown" and "Control+z" hold the modifier
//   "keys"   "<js giving a list of key names>": worked out in the page as it is after the step's
//            eval, then pressed for real, one after the other, exactly as "key" presses them. For a
//            run that has to find its way by Tab through a page whose content is not known when
//            the step list is written. Up to 400 keys
//   "gap"    milliseconds between the key presses of this step (30 when left out). 0 sends them with
//            no pause at all, without waiting for the page to answer each one, as a tool that
//            sends keys does
//
//   --from N --count M   take screenshots only for steps N .. N+M-1 (N counts from 0), for short
//                        batches. Steps before N are replayed (see below) so the page is in the
//                        state step N expects.
//   resume               a screenshot that <outDir>/_progress.json records as done by an earlier
//                        run WITH THE SAME address, size and steps, OF THE SAME SITE AND GUIDE (a
//                        hash of the page's index.html, which names the built script and style
//                        files, and of the guide's parts.json are kept in _progress.json), and
//                        that is still on disk, is not taken again. Its step is still replayed: the eval (so its checks),
//                        click, drag and keys all run, because later steps depend on what they
//                        did; only the screenshot is left out, and the wait is cut short as soon
//                        as the page has stopped drawing. If the address, size, steps, site or
//                        guide changed (or the site could not be read to check), or with --force,
//                        every screenshot is taken again.
//   --gpu                try GPU-backed headless Chrome (ANGLE on Direct3D 11); if Chrome will not
//                        start that way, fall back to the default software renderer (SwiftShader)
//   --nowait             do not wait for window.__guide.ready (for pages that are not the guide)
//
// Serve the built site over http first (npx vite preview --port 8841 --strictPort) and stop that
// server afterwards. Keep runs short: this PC's CPU is unstable under sustained load.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const USAGE = 'usage: node tools/shot.mjs <url> <outDir> [--size WxH] [--steps file.json | --step "js|ms|name" ...] [--from N] [--count M] [--force] [--gpu] [--nowait]';

const argv = process.argv.slice(2);
const url = argv[0];
const outDir = argv[1];
if (!url || !outDir || url.startsWith('--') || outDir.startsWith('--')) {
  console.error(USAGE);
  process.exit(2);
}
let size = [960, 540];
let waitForGuide = true;
let from = 0;
let count = Infinity;
let force = false;
let gpu = false;
const steps = [];
for (let i = 2; i < argv.length; i++) {
  const arg = argv[i];
  if (arg === '--size') size = argv[++i].split('x').map(Number);
  else if (arg === '--nowait') waitForGuide = false;
  else if (arg === '--from') from = Number(argv[++i]);
  else if (arg === '--count') count = Number(argv[++i]);
  else if (arg === '--force') force = true;
  else if (arg === '--gpu') gpu = true;
  else if (arg === '--steps') steps.push(...JSON.parse(readFileSync(argv[++i], 'utf8')));
  else if (arg === '--step') {
    // The JS itself may contain "|", so the wait and the name are taken from the right.
    const raw = argv[++i];
    const a = raw.lastIndexOf('|');
    const b = raw.lastIndexOf('|', a - 1);
    steps.push({ eval: raw.slice(0, b), wait: Number(raw.slice(b + 1, a)), shot: raw.slice(a + 1) });
  } else {
    console.error(`unknown option ${arg}\n${USAGE}`);
    process.exit(2);
  }
}
if (!(size[0] > 0 && size[1] > 0) || !(from >= 0) || !(count > 0)) {
  console.error(USAGE);
  process.exit(2);
}
if (!steps.length) steps.push({ eval: '', wait: 500, shot: 'page' });
mkdirSync(outDir, { recursive: true });

const progressFile = join(outDir, '_progress.json');
const shotFile = (name) => join(outDir, `${name}.png`);
// Screenshots are only worth keeping if they were made from the same address, at the same size, by the same steps...
const stepsHash = createHash('sha256').update(JSON.stringify(steps)).digest('hex').slice(0, 16);

// ...and of the same site showing the same guide. The built index.html names the script and style
// files by their content, so its hash changes whenever the viewer was built again; parts.json
// changes whenever the guide was converted again. A file that cannot be read gives null, which
// never matches, so the run starts afresh rather than trusting old pictures.
const DEFAULT_GUIDE = 'standin-4u'; // the guide the viewer opens when the address names none (src/route.ts)
async function hashOf(address) {
  try {
    const response = await fetch(address, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) return null;
    return createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex').slice(0, 16);
  } catch {
    return null;
  }
}
async function siteHashes() {
  let page;
  try {
    page = new URL(url);
  } catch {
    return { index: null, parts: null };
  }
  const guideId = /^#\/g\/([^/?#]+)/.exec(page.hash)?.[1] ?? DEFAULT_GUIDE;
  page.hash = '';
  const index = await hashOf(page.href);
  // A page that is not the guide (--nowait) has no parts list to compare.
  const parts = waitForGuide ? await hashOf(new URL(`guides/${guideId}/parts.json`, page.href).href) : 'none';
  return { index, parts };
}
const site = await siteHashes();
const siteKnown = site.index !== null && site.parts !== null;

const progress = { url, size: size.join('x'), steps: steps.length, stepsHash, site, done: {}, lastRun: null };
if (!force && existsSync(progressFile)) {
  try {
    const earlier = JSON.parse(readFileSync(progressFile, 'utf8'));
    const sameRun = earlier.url === url && earlier.size === progress.size && earlier.stepsHash === stepsHash && earlier.done;
    const sameSite = siteKnown && earlier.site?.index === site.index && earlier.site?.parts === site.parts;
    if (sameRun && sameSite) Object.assign(progress.done, earlier.done);
    else if (!sameRun) console.log('[resume] the earlier run in this folder used a different address, size or steps, so every screenshot is taken again');
    else if (!siteKnown) console.log('[resume] the site could not be read to check that it is unchanged, so every screenshot is taken again');
    else console.log('[resume] the site or the guide has changed since the earlier run in this folder, so every screenshot is taken again');
  } catch {
    console.log('[resume] the record of the earlier run could not be read, so every screenshot is taken again');
  }
}
const saveProgress = () => writeFileSync(progressFile, `${JSON.stringify(progress, null, 2)}\n`);
// True when an earlier, matching run recorded this step's screenshot and the file is still there.
const alreadyShot = (step) => !force && !!step.shot && !!progress.done[step.shot] && existsSync(shotFile(step.shot));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const SOFTWARE_FLAGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox'];
const GPU_FLAGS = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'];

/** Starts headless Chrome and resolves with its process, profile folder and DevTools address. */
function launch(renderFlags) {
  const profile = mkdtempSync(join(tmpdir(), 'guide-shot-'));
  const chrome = spawn(
    CHROME,
    [
      '--headless=new',
      ...renderFlags,
      '--mute-audio',
      '--no-first-run',
      '--no-default-browser-check',
      '--hide-scrollbars',
      `--user-data-dir=${profile}`,
      '--remote-debugging-port=0',
      `--window-size=${size[0]},${size[1]}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  return new Promise((resolve, reject) => {
    let output = '';
    const fail = (reason) => {
      clearTimeout(timer);
      chrome.kill();
      try {
        rmSync(profile, { recursive: true, force: true });
      } catch {
        // the profile folder is in the temp directory; a locked file there is not worth failing over
      }
      reject(new Error(reason));
    };
    const timer = setTimeout(() => fail('chrome did not start within 45 s'), 45000);
    chrome.once('error', (error) => fail(`chrome could not be started: ${error.message}`));
    chrome.once('exit', (code) => fail(`chrome exited at once (code ${code})`));
    chrome.stderr.on('data', (data) => {
      output += data;
      const match = output.match(/DevTools listening on (ws:\/\/\S+)/);
      if (!match) return;
      clearTimeout(timer);
      chrome.removeAllListeners('exit');
      resolve({ chrome, profile, wsUrl: match[1] });
    });
  });
}

let browser;
if (gpu) {
  try {
    browser = await launch(GPU_FLAGS);
    console.log('[chrome] started with the GPU renderer (ANGLE d3d11)');
  } catch (error) {
    console.log(`[chrome] GPU start failed (${error.message}); using the software renderer`);
  }
}
if (!browser) {
  try {
    browser = await launch(SOFTWARE_FLAGS);
  } catch (error) {
    console.error(`[harness-error] ${error.message}`);
    process.exit(1);
  }
}
const { chrome, profile, wsUrl } = browser;

const ws = new WebSocket(wsUrl);
await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }));
let nextId = 1;
const pending = new Map();
const listeners = [];
ws.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  } else if (message.method) listeners.forEach((listener) => listener(message));
});
// Every call times out, so a dropped DevTools socket cannot leave the script hanging on an unsettled await.
const send = (method, params = {}, sessionId) =>
  new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`${method} timed out`));
    }, 90000);
    pending.set(id, {
      resolve: (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      reject: (error) => {
        clearTimeout(timer);
        reject(error);
      },
    });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });
ws.addEventListener('close', () => {
  for (const { reject } of pending.values()) reject(new Error('DevTools socket closed'));
  pending.clear();
});

// Waits for the hook to exist, then for the guide to load. A guide that cannot be opened rejects `ready`.
const WAIT_FOR_GUIDE = `(async () => {
  const started = Date.now();
  while (!window.__guide) {
    if (Date.now() - started > 30000) throw new Error('window.__guide never appeared');
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  await Promise.race([
    window.__guide.ready,
    new Promise((_, reject) => setTimeout(() => reject(new Error('window.__guide.ready did not settle within 60 s')), 60000)),
  ]);
  return true;
})()`;
// Run in every new document while "webgl" is false: a canvas answers no WebGL context, as in a browser without 3D.
const NO_WEBGL = `(() => {
  const own = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
    return /webgl/i.test(String(kind)) ? null : own.call(this, kind, ...rest);
  };
})();`;
const WEBGL_RENDERER = `(() => {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return 'WebGL 2 is not available';
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return name;
})()`;

// Real key presses: what the browser needs to know about each key that steps may use.
const KEYS = {
  Tab: { code: 'Tab', vk: 9 },
  'Shift+Tab': { key: 'Tab', code: 'Tab', vk: 9, shift: true },
  Enter: { code: 'Enter', vk: 13, text: '\r' },
  Escape: { code: 'Escape', vk: 27 },
  ArrowLeft: { code: 'ArrowLeft', vk: 37 },
  ArrowUp: { code: 'ArrowUp', vk: 38 },
  ArrowRight: { code: 'ArrowRight', vk: 39 },
  ArrowDown: { code: 'ArrowDown', vk: 40 },
  '+': { code: 'Equal', vk: 187, text: '+', shift: true },
  '-': { code: 'Minus', vk: 189, text: '-' },
  '/': { code: 'Slash', vk: 191, text: '/' },
  // For the step-by-step player: its single keys, Space, the ends of a slider or a list, and a
  // key that is held down (the first press, then `held` repeats as a keyboard sends them, then the release).
  n: { code: 'KeyN', vk: 78, text: 'n' },
  b: { code: 'KeyB', vk: 66, text: 'b' },
  r: { code: 'KeyR', vk: 82, text: 'r' },
  s: { code: 'KeyS', vk: 83, text: 's' },
  k: { code: 'KeyK', vk: 75, text: 'k' },
  w: { code: 'KeyW', vk: 87, text: 'w' },
  f: { code: 'KeyF', vk: 70, text: 'f' },
  '?': { code: 'Slash', vk: 191, text: '?', shift: true },
  Space: { key: ' ', code: 'Space', vk: 32, text: ' ' },
  Home: { code: 'Home', vk: 36 },
  End: { code: 'End', vk: 35 },
  // For "Write the steps": its single keys, moving a step, and Undo.
  t: { code: 'KeyT', vk: 84, text: 't' },
  d: { code: 'KeyD', vk: 68, text: 'd' },
  p: { code: 'KeyP', vk: 80, text: 'p' },
  'Alt+ArrowUp': { key: 'ArrowUp', code: 'ArrowUp', vk: 38, alt: true },
  'Alt+ArrowDown': { key: 'ArrowDown', code: 'ArrowDown', vk: 40, alt: true },
  'Control+z': { key: 'z', code: 'KeyZ', vk: 90, control: true },
  Backspace: { code: 'Backspace', vk: 8 },
  'Enter (held)': { key: 'Enter', code: 'Enter', vk: 13, text: '\r', held: 3 },
  'n (held)': { key: 'n', code: 'KeyN', vk: 78, text: 'n', held: 3 },
};

let failures = 0;
let ran = 0;
let replayed = 0;
let skipped = 0;
try {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const page = (method, params) => send(method, params, sessionId);
  const describe = (details) => details.exception?.description || details.text;
  listeners.push((message) => {
    if (message.sessionId !== sessionId) return;
    if (message.method === 'Runtime.consoleAPICalled') {
      const text = message.params.args.map((arg) => arg.value ?? arg.description ?? arg.type).join(' ');
      const level = message.params.type;
      console.log(`[console.${level}] ${text}`);
      if (level === 'error') failures++;
    } else if (message.method === 'Runtime.exceptionThrown') {
      const details = message.params.exceptionDetails;
      console.log(`[exception] ${describe(details)} @${details.url || ''}:${details.lineNumber}`);
      failures++;
    } else if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
      console.log(`[log.error] ${message.params.entry.text} ${message.params.entry.url || ''}`);
      failures++;
    }
  });
  // While the network is switched off ("offline": true), what the page still asks for.
  let offline = false;
  listeners.push((message) => {
    if (message.sessionId !== sessionId || !offline || message.method !== 'Network.requestWillBeSent') return;
    const asked = message.params.request?.url ?? '';
    if (/^(data|blob):/i.test(asked)) return;
    console.log(`[request] with the network switched off the page asked for ${asked}`);
    failures++;
  });
  await page('Runtime.enable');
  await page('Log.enable');
  await page('Page.enable');
  // With "touch" on, every window counts as a phone's or a tablet's, whichever way round it is held.
  let touch = false;
  // The script that takes 3D away (see "webgl"), while it is on.
  let noWebgl = null;
  let lastSize = size;
  const setSize = ([width, height]) => ((lastSize = [width, height]), page('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: touch || width < height }));
  await setSize(size);
  // Key presses go to the focused page, so make sure this one counts as focused.
  await page('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
  await page('Page.bringToFront').catch(() => {});
  const evaluate = (expression) => page('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  // Loads the page (the first time, or again) and waits until the guide is ready.
  let loadWaiters = [];
  listeners.push((message) => {
    if (message.method !== 'Page.loadEventFired' || message.sessionId !== sessionId) return;
    for (const resolve of loadWaiters) resolve();
    loadWaiters = [];
  });
  const openPage = async (start) => {
    const loaded = new Promise((resolve) => loadWaiters.push(resolve));
    await start();
    await Promise.race([loaded, sleep(15000)]);
    if (!waitForGuide) return true;
    const ready = await evaluate(WAIT_FOR_GUIDE);
    if (!ready.exceptionDetails) return true;
    console.log(`[ready-error] ${describe(ready.exceptionDetails)}`);
    failures++;
    return false;
  };
  await openPage(() => page('Page.navigate', { url }));
  const renderer = await evaluate(WEBGL_RENDERER);
  console.log(`[webgl] ${renderer.result?.value ?? 'unknown'}`);

  const isPoint = (point) => !!point && Number.isFinite(point.x) && Number.isFinite(point.y);
  const toPoint = (value) => (Array.isArray(value) ? { x: value[0], y: value[1] } : value);
  const mouse = (type, point, button, extra = {}) => page('Input.dispatchMouseEvent', { type, x: point.x, y: point.y, button, ...extra });

  // Stands in for a step's wait when the step is only replayed: returns as soon as the page has
  // drawn nothing new for a moment, and never waits longer than the step itself would.
  const settle = async (maxMs) => {
    if (!maxMs) return;
    if (!waitForGuide) return sleep(maxMs);
    const started = Date.now();
    let last = -1;
    let still = 0;
    while (Date.now() - started < maxMs) {
      const frames = (await evaluate('window.__guide ? window.__guide.frames() : -1')).result?.value;
      if (frames === last) still++;
      else still = 0;
      last = frames;
      if (still >= 4) return; // nothing drawn for about 400 ms
      await sleep(100);
    }
  };

  // Does everything in a step that changes the page: the eval, then the click, drag and keys.
  // Returns false when any of it failed.
  const act = async (step, index) => {
    let ok = true;
    const fail = (message) => {
      console.log(`[step-error] step ${index}${step.name ? ` (${step.name})` : ''}: ${message}`);
      failures++;
      ok = false;
    };
    if (step.touch !== undefined) {
      try {
        touch = step.touch === true;
        await page('Emulation.setTouchEmulationEnabled', { enabled: touch, maxTouchPoints: touch ? 5 : 1 });
        // The pointer the page is told of: a finger is coarse and cannot hover.
        await page('Emulation.setEmulatedMedia', { media: '', features: touch ? [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }, { name: 'hover', value: 'none' }, { name: 'any-hover', value: 'none' }] : [] });
        if (!step.size) await setSize(lastSize);
        console.log(`[touch] step ${index}: ${touch ? 'a touch screen' : 'a mouse'}`);
      } catch (error) {
        fail(`could not switch touch ${touch ? 'on' : 'off'}: ${error.message}`);
      }
    }
    if (step.safeArea) {
      const insets = { top: 0, right: 0, bottom: 0, left: 0, ...step.safeArea };
      try {
        await page('Emulation.setSafeAreaInsetsOverride', { insets: { top: insets.top, topMax: insets.top, left: insets.left, leftMax: insets.left, bottom: insets.bottom, bottomMax: insets.bottom, right: insets.right, rightMax: insets.right } });
        console.log(`[safe-area] step ${index}: ${JSON.stringify(insets)}`);
      } catch (error) {
        fail(`could not set the safe area: ${error.message}`);
      }
    }
    if (step.size) {
      if (!Array.isArray(step.size) || !(step.size[0] > 0 && step.size[1] > 0)) fail(`size needs [width, height], got ${JSON.stringify(step.size)}`);
      else {
        await setSize(step.size);
        console.log(`[size] step ${index}: ${step.size[0]}x${step.size[1]}`);
      }
    }
    if (step.media) {
      const features = Object.entries(step.media)
        .filter(([name]) => name !== 'type')
        .map(([name, value]) => ({ name, value: String(value) }));
      // A touch screen stays one (see "touch").
      if (touch) features.push(...[['pointer', 'coarse'], ['any-pointer', 'coarse'], ['hover', 'none'], ['any-hover', 'none']].filter(([name]) => !(name in step.media)).map(([name, value]) => ({ name, value })));
      await page('Emulation.setEmulatedMedia', { media: step.media.type ? String(step.media.type) : '', features });
      console.log(`[media] step ${index}: ${JSON.stringify(step.media)}`);
    }
    if (step.throttle !== undefined) {
      const slow = step.throttle > 0;
      try {
        await page('Network.enable');
        await page('Network.setCacheDisabled', { cacheDisabled: slow });
        await page('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: slow ? step.throttle * 125 : -1, uploadThroughput: -1 });
        console.log(`[throttle] step ${index}: ${slow ? `downloads slowed to ${step.throttle} kbit/s, cache off` : 'downloads back to normal'}`);
      } catch (error) {
        fail(`could not change the download speed: ${error.message}`);
      }
    }
    if (step.offline !== undefined) {
      try {
        await page('Network.enable');
        offline = step.offline === true;
        await page('Network.emulateNetworkConditions', { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
        console.log(`[offline] step ${index}: ${offline ? 'the network is switched off' : 'the network is back'}`);
      } catch (error) {
        fail(`could not switch the network ${step.offline ? 'off' : 'on'}: ${error.message}`);
      }
    }
    if (step.webgl !== undefined) {
      try {
        if (step.webgl === false && !noWebgl) noWebgl = (await page('Page.addScriptToEvaluateOnNewDocument', { source: NO_WEBGL })).identifier;
        else if (step.webgl !== false && noWebgl) {
          await page('Page.removeScriptToEvaluateOnNewDocument', { identifier: noWebgl });
          noWebgl = null;
        }
        console.log(`[webgl] step ${index}: ${noWebgl ? 'no 3D from the next load on' : '3D back from the next load on'}`);
      } catch (error) {
        fail(`could not switch 3D ${step.webgl === false ? 'off' : 'on'}: ${error.message}`);
      }
    }
    if (step.reload === 'nowait') {
      // Not awaited: the answer only comes once the page has loaded, and the point is not to wait for that.
      page('Page.reload', { ignoreCache: true }).catch(() => {});
      console.log(`[reload] step ${index}: loading the page again, not waiting for it`);
    } else if (step.reload) {
      if (!(await openPage(() => page('Page.reload', { ignoreCache: false })))) ok = false;
      console.log(`[reload] step ${index}: the page was loaded again`);
    }
    if (step.eval) {
      const result = await evaluate(step.eval);
      if (result.exceptionDetails) fail(describe(result.exceptionDetails));
      else if (result.result && result.result.value !== undefined) {
        console.log(`[step] ${index}: ${step.name ?? step.eval.replace(/\s+/g, ' ').slice(0, 70)} => ${JSON.stringify(result.result.value).slice(0, 2400)}`);
      }
    }
    if (step.click) {
      // A real mouse press and release, so the page sees the same pointer events a person causes.
      const point = toPoint(typeof step.click === 'string' ? (await evaluate(step.click)).result?.value : step.click);
      if (!isPoint(point)) fail(`click needs a point, got ${JSON.stringify(point ?? null)}`);
      else {
        await mouse('mouseMoved', point, 'none');
        await mouse('mousePressed', point, 'left', { clickCount: 1 });
        await mouse('mouseReleased', point, 'left', { clickCount: 1 });
        console.log(`[click] step ${index}: ${Math.round(point.x)}, ${Math.round(point.y)}`);
      }
    }
    if (step.drag) {
      // Press, move through every point with the button held, release at the last one.
      const raw = typeof step.drag === 'string' ? (await evaluate(step.drag)).result?.value : step.drag;
      const points = Array.isArray(raw) ? raw.map(toPoint) : [];
      if (points.length < 2 || !points.every(isPoint)) fail(`drag needs two or more points, got ${JSON.stringify(raw ?? null)}`);
      else {
        await mouse('mouseMoved', points[0], 'none');
        await mouse('mousePressed', points[0], 'left', { clickCount: 1 });
        for (const point of points.slice(1)) {
          await mouse('mouseMoved', point, 'left', { buttons: 1 });
          await sleep(30);
        }
        await mouse('mouseReleased', points[points.length - 1], 'left', { clickCount: 1 });
        console.log(`[drag] step ${index}: ${points.map((point) => `${Math.round(point.x)},${Math.round(point.y)}`).join(' -> ')}`);
      }
    }
    if (step.files) {
      // The files go into the input as if they had been chosen in the browser's own file window.
      const { selector, paths } = step.files;
      const found = await page('Runtime.evaluate', { expression: `document.querySelector(${JSON.stringify(selector)})` });
      const objectId = found.result?.objectId;
      if (!objectId || !Array.isArray(paths) || !paths.every((path) => typeof path === 'string' && existsSync(path))) fail(`files needs a file input and files that exist, got ${JSON.stringify(step.files)}`);
      else {
        try {
          await page('DOM.setFileInputFiles', { files: paths, objectId });
          console.log(`[files] step ${index}: ${paths.join(', ')} into ${selector}`);
        } catch (error) {
          fail(`could not put the files into ${selector}: ${error.message}`);
        }
      }
    }
    let pressed = step.key ? [step.key].flat() : [];
    if (step.keys) {
      // The keys are worked out in the page as it is now, and then pressed for real.
      const worked = await evaluate(step.keys);
      const list = worked.result?.value;
      if (worked.exceptionDetails) fail(describe(worked.exceptionDetails));
      else if (!Array.isArray(list) || list.length > 400 || !list.every((name) => typeof name === 'string')) fail(`keys needs a list of up to 400 key names, got ${JSON.stringify(list ?? null).slice(0, 200)}`);
      else pressed = [...pressed, ...list];
    }
    // "gap": the pause after each key, in ms (30 when it is not given). With 0 the keys are sent with no
    // pause at all, as a tool that sends keys does: each press is handed to the browser without
    // waiting for the page to answer the one before, and only then are the answers waited for.
    const gap = Number.isFinite(step.gap) && step.gap >= 0 ? step.gap : 30;
    const unanswered = [];
    for (const name of pressed) {
      // A single character that has no entry of its own is typed as that character.
      const typed = name.length === 1 && !KEYS[name] ? { key: name, code: /[a-z]/i.test(name) ? `Key${name.toUpperCase()}` : /\d/.test(name) ? `Digit${name}` : '', vk: /[a-z0-9 ]/i.test(name) ? name.toUpperCase().charCodeAt(0) : 0, text: name, shift: /[A-Z]/.test(name) } : null;
      const key = KEYS[name] ?? typed;
      if (!key) {
        fail(`unknown key "${name}" (known: ${Object.keys(KEYS).join(' ')}, and any single character)`);
        continue;
      }
      const base = { key: key.key ?? name, code: key.code, windowsVirtualKeyCode: key.vk, nativeVirtualKeyCode: key.vk, modifiers: (key.alt ? 1 : 0) | (key.control ? 2 : 0) | (key.shift ? 8 : 0) };
      if (gap === 0 && !key.held) {
        unanswered.push(page('Input.dispatchKeyEvent', { type: key.text ? 'keyDown' : 'rawKeyDown', text: key.text, ...base }), page('Input.dispatchKeyEvent', { type: 'keyUp', ...base }));
        console.log(`[key] step ${index}: ${name} (no pause)`);
        continue;
      }
      await page('Input.dispatchKeyEvent', { type: key.text ? 'keyDown' : 'rawKeyDown', text: key.text, ...base });
      for (let repeat = 0; repeat < (key.held ?? 0); repeat++) {
        await sleep(30);
        await page('Input.dispatchKeyEvent', { type: key.text ? 'keyDown' : 'rawKeyDown', text: key.text, autoRepeat: true, ...base });
      }
      await page('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
      console.log(`[key] step ${index}: ${name}`);
      await sleep(gap);
    }
    if (unanswered.length > 0) await Promise.all(unanswered);
    return ok;
  };

  // Every run starts at step 0, whatever --from says: a step's eval, click, drag and keys set up
  // the page for the steps after it, and its checks must be able to fail the run.
  const end = Math.min(steps.length, from + count);
  for (let index = 0; index < end; index++) {
    const step = steps[index];
    if (step.when) {
      const wanted = await evaluate(step.when);
      if (wanted.exceptionDetails) {
        console.log(`[step-error] step ${index}${step.name ? ` (${step.name})` : ''}: its "when" could not be worked out: ${describe(wanted.exceptionDetails)}`);
        failures++;
        continue;
      }
      if (!wanted.result?.value) {
        console.log(`[skip] step ${index}${step.name ? ` (${step.name})` : ''}: not needed`);
        skipped++;
        continue;
      }
    }
    const replay = index < from || alreadyShot(step);
    const ok = await act(step, index);
    if (replay) {
      await settle(step.wait);
      if (step.shot && !ok) delete progress.done[step.shot]; // its picture can no longer be trusted
      console.log(`[replay] step ${index}: ${index < from ? 'before --from' : `${shotFile(step.shot)} is already there`}; ran it without taking a screenshot`);
      replayed++;
      continue;
    }
    if (step.wait) await sleep(step.wait);
    if (step.shot) {
      const { data } = await page('Page.captureScreenshot', { format: 'png' });
      writeFileSync(shotFile(step.shot), Buffer.from(data, 'base64'));
      // A screenshot from a failed step is kept to look at, but not recorded as done, so the next run takes it again.
      if (ok) progress.done[step.shot] = new Date().toISOString();
      else delete progress.done[step.shot];
      console.log(`[shot] ${shotFile(step.shot)}${ok ? '' : ' (the step failed, so this is not recorded as done)'}`);
      saveProgress(); // after every screenshot, so a killed run still leaves an accurate record
    }
    ran++;
  }

  if (waitForGuide) {
    const stats = await evaluate('window.__guide ? window.__guide.stats() : null');
    console.log(`[stats] ${JSON.stringify(stats.result?.value ?? null)}`);
  }
} catch (error) {
  console.log(`[harness-error] ${error.message}`);
  failures++;
} finally {
  try {
    await Promise.race([send('Browser.close'), sleep(3000)]);
  } catch {
    // the browser may already be gone; it is killed below either way
  }
  ws.close();
  chrome.kill();
  await sleep(300);
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {
    // Chrome can hold the profile folder for a moment after exit; it is in the temp directory
  }
}
progress.lastRun = { from, count: Number.isFinite(count) ? count : null, ran, replayed, failures, at: new Date().toISOString() };
saveProgress();
console.log(`[done] ${ran} step(s) run in full, ${replayed} replayed without a screenshot${skipped ? `, ${skipped} left out as not needed` : ''}, ${failures} failure(s)`);
process.exit(failures ? 1 : 0);
