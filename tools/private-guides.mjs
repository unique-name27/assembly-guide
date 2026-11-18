// Dev server only: opens a private guide at the usual address without a copy under public/.
//
// A real model and its guide live in guides-private/<id>/ (never committed, never published). With
// "npm run dev" running, http://localhost:8840/#/g/<id> and #/g/<id>/write then work for it as for
// any other guide: a request for /guides/<id>/<file> is answered from guides-private/<id>/<file>.
//
// The rules, each one a test in tools/private-guides.test.mjs:
//   - Only in the dev server ("apply: serve"). "vite build" and "vite preview" never run this, so
//     a built site holds nothing of guides-private and has no way to ask for it.
//   - Only while the dev server listens on this computer alone (no --host), and only for a request
//     that comes from this computer. Otherwise the dev server says once why private guides are not
//     served, and serves none.
//   - public/guides/<id> wins: when it exists, the request goes on to it untouched.
//   - Only the four files of a guide: model.glb, parts.json, _report.json and guide.json. Only an id
//     made of lower-case letters, digits and dashes (the converter's rule), so "_replaced" and the
//     work folder of resume_check.mjs are never served.
//   - A path that tries to climb out ("..", a backslash, an encoded slash, a drive letter) is refused
//     with 403, whatever folder it names.
//   - A model a conversion was stopped while writing (_writing.json is beside it) is refused with
//     409, and the dev server says why.
//   - Nothing else of guides-private or of .cache (the converter's work files) is ever answered:
//     Vite serves the whole project folder, so without this rule /guides-private/<anything> and
//     /@fs/<full path> would hand out the STEP file itself. Such a request gets 403, from any
//     computer, with or without --host, however the address is written (other case, encoded, a
//     short Windows name, a folder link): the file the address would reach is looked up, and its
//     real place on the disk decides.
//   - A folder link (junction) inside guides-private that leads out of it is not followed.
//   - Only to this page: a GET or HEAD whose Host is this computer, and whose Origin, when the
//     browser sends one, is this same address. Another page open on this computer (another dev
//     server on another port) gets 403, and no answer for a private guide is ever marked as
//     readable from another site.
//   - Every file it serves carries the answer header X-Assembly-Guide-Private: this-computer, which
//     is how the page knows to say "private" (src/engine/bundleFiles.ts), and is never cached.
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';

export const PRIVATE_FOLDER = 'guides-private';
export const PRIVATE_HEADER = 'X-Assembly-Guide-Private';
export const PRIVATE_VALUE = 'this-computer';
export const PRIVATE_FILES = ['model.glb', 'parts.json', '_report.json', 'guide.json'];
/** Folders of the project the dev server never answers from directly. */
export const KEPT_OFF = [PRIVATE_FOLDER, '.cache'];
export const KEPT_OFF_WHY = 'This folder holds private models and is never served. A private guide opens at #/g/<its name>.';
const GUIDE_ID = /^[a-z0-9][a-z0-9-]*$/;
const TYPES = { glb: 'model/gltf-binary', json: 'application/json; charset=utf-8' };

/** True for an address that is this computer. */
export function isLoopback(address) {
  if (typeof address !== 'string') return false;
  const plain = address.replace(/^::ffff:/i, '');
  return plain === '::1' || plain === 'localhost' || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(plain);
}

/** True when the dev server's "host" setting keeps it to this computer (left out, or a loopback name). */
export function hostIsLocal(host) {
  return host === undefined || host === null || host === false || (typeof host === 'string' && isLoopback(host));
}

/** Where a path really is on the disk (links followed, true spelling), or null when nothing is there. */
function realPlace(path) {
  try {
    return realpathSync.native(path);
  } catch {
    return null;
  }
}

const sameCase = (text) => (process.platform === 'win32' ? text.toLowerCase() : text);
const inside = (path, folder) => sameCase(path) === sameCase(folder) || sameCase(path).startsWith(sameCase(folder) + sep);

/**
 * True when a request would reach a file in one of the KEPT_OFF folders by any way other than
 * /guides/<id>/<file>. Judged twice: by the words of the address (any piece that is one of the
 * folder names, in any case, decoded up to three times), and by the real place on the disk of
 * every file the address could stand for (under the project, under public/, or a full path behind
 * /@fs/ or /@id/).
 */
export function reachesPrivate(url, root, real = realPlace) {
  let path = String(url ?? '').split(/[?#]/)[0] ?? '';
  for (let i = 0; i < 3; i += 1) {
    let next;
    try {
      next = decodeURIComponent(path);
    } catch {
      break;
    }
    if (next === path) break;
    path = next;
  }
  if (path.includes('\0')) return true;
  // Windows drops dots and spaces at the end of a name, and a colon starts a stream of the same file.
  const names = path.split(/[\\/]+/).map((piece) => (piece.split(':')[0] ?? '').replace(/[. ]+$/, '').toLowerCase());
  if (names.some((name) => KEPT_OFF.includes(name))) return true;
  // The same words in what follows "?" (the dev server has addresses that take a file's path there, such as "open in editor").
  let asked = String(url ?? '').split('#')[0].split('?').slice(1).join('?');
  try {
    asked = decodeURIComponent(asked);
  } catch {
    // Left as it came.
  }
  if (asked.split(/[\\/=&?,;]+/).some((piece) => KEPT_OFF.includes((piece.split(':')[0] ?? '').replace(/[. ]+$/, '').toLowerCase()))) return true;
  const kept = KEPT_OFF.map((name) => real(resolve(root, name))).filter(Boolean);
  if (kept.length === 0) return false;
  const places = [join(root, path), join(root, 'public', path)];
  const full = /^\/@(?:fs|id)\/(.*)$/.exec(path);
  if (full) places.push(full[1], `/${full[1]}`);
  return places.some((place) => {
    const actual = real(place);
    return actual !== null && kept.some((folder) => inside(actual, folder));
  });
}

/**
 * What to do with one request.
 *   url    the request's address as it came in (path and query, still %-encoded)
 *   root   the project folder
 *   exists a stand-in for fs.existsSync, for the tests
 *   real   a stand-in for the real place of a path on the disk, for the tests
 * Returns { action: 'pass' } (not ours: Vite answers it as usual), { action: 'refuse', status, why },
 * or { action: 'serve', file, type }.
 */
export function privateGuideAnswer(url, root, exists = existsSync, real = realPlace) {
  const path = String(url ?? '').split(/[?#]/)[0] ?? '';
  if (!path.startsWith('/guides/')) return { action: 'pass' };
  const raw = path.slice('/guides/'.length).split('/');
  let parts;
  try {
    parts = raw.map((piece) => decodeURIComponent(piece));
  } catch {
    return { action: 'refuse', status: 403, why: 'The address of a guide file could not be read.' };
  }
  if (parts.some((piece) => piece === '..' || piece === '.' || /[\\/:\0]/.test(piece))) return { action: 'refuse', status: 403, why: 'An address that climbs out of the guides folder is refused.' };
  if (parts.length !== 2) return { action: 'pass' };
  const [id, name] = parts;
  if (!id || !name || !GUIDE_ID.test(id) || !PRIVATE_FILES.includes(name)) return { action: 'pass' };
  if (exists(join(root, 'public', 'guides', id))) return { action: 'pass' };
  const folder = resolve(root, PRIVATE_FOLDER, id);
  const file = resolve(folder, name);
  if (!file.startsWith(resolve(root, PRIVATE_FOLDER) + sep)) return { action: 'refuse', status: 403, why: 'An address that climbs out of the guides folder is refused.' };
  if (!exists(file)) return { action: 'pass' };
  // A folder link inside guides-private that leads somewhere else is not followed.
  const actual = real(file);
  const home = real(resolve(root, PRIVATE_FOLDER));
  if (actual === null || home === null || !inside(actual, home)) return { action: 'refuse', status: 403, why: `The private guide "${id}" is a link to a folder outside ${PRIVATE_FOLDER}, so it is not served.` };
  if (exists(join(folder, '_writing.json'))) return { action: 'refuse', status: 409, why: `The private guide "${id}" is not complete: a conversion was stopped while it was writing the files. Convert it again.` };
  return { action: 'serve', file, type: TYPES[name.split('.').pop() ?? ''] ?? 'application/octet-stream' };
}

/**
 * Why a request for a private guide's file is not from this page itself, or null when it is.
 * The page asks with GET (or HEAD), names this server on this computer as its host, and, when the
 * browser says where the request comes from (Origin, Sec-Fetch-Site), it comes from this same
 * address. Anything else is another page or tool on this computer, and gets nothing.
 */
export function notThisPage(req) {
  const method = String(req.method ?? 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') return 'A private guide is only read, never written or asked for in another way.';
  const headers = req.headers ?? {};
  const host = String(headers.host ?? '');
  const name = host.startsWith('[') ? host.slice(1, host.indexOf(']')) : host.split(':')[0];
  if (host === '' || !isLoopback(name)) return 'A private guide is only shown at an address of this computer (localhost).';
  const origin = headers.origin;
  if (origin !== undefined && origin !== `http://${host}` && origin !== `https://${host}`) return 'A private guide is only shown to its own page, not to another page open on this computer.';
  const site = headers['sec-fetch-site'];
  if (site !== undefined && site !== 'same-origin' && site !== 'none') return 'A private guide is only shown to its own page, not to another page open on this computer.';
  return null;
}

/** The Vite plugin. `root` defaults to the folder Vite runs in. */
export function privateGuides({ root } = {}) {
  return {
    name: 'assembly-guide:private-guides',
    apply: 'serve',
    configureServer(server) {
      const project = resolve(root ?? server.config.root);
      const host = server.config.server.host;
      // First, and for every computer: nothing of the kept-off folders is answered directly.
      server.middlewares.use((req, res, next) => {
        if (!reachesPrivate(req.url, project)) return next();
        res.statusCode = 403;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(KEPT_OFF_WHY);
      });
      if (!hostIsLocal(host)) {
        server.config.logger.warn(`Private guides (${PRIVATE_FOLDER}) are not served: this dev server is open to other computers (host "${String(host)}"). Start it without --host to see them.`);
        return;
      }
      const warned = new Set();
      server.middlewares.use((req, res, next) => {
        const answer = privateGuideAnswer(req.url, project);
        if (answer.action === 'pass') return next();
        if (!isLoopback(req.socket?.remoteAddress)) return next();
        if (answer.action === 'refuse') {
          if (!warned.has(answer.why)) {
            warned.add(answer.why);
            server.config.logger.warn(answer.why);
          }
          res.statusCode = answer.status;
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(answer.why);
          return;
        }
        // Only this page may have it: another page open on this computer (another dev server, a local
        // tool) must not be able to read a private guide through this one.
        const stranger = notThisPage(req);
        // Whatever the answer, it is never marked as readable by another site.
        for (const header of ['Access-Control-Allow-Origin', 'Access-Control-Allow-Credentials', 'Access-Control-Expose-Headers']) res.removeHeader?.(header);
        if (stranger) {
          res.statusCode = 403;
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(stranger);
          return;
        }
        const bytes = readFileSync(answer.file);
        res.statusCode = 200;
        res.setHeader('Content-Type', answer.type);
        res.setHeader('Content-Length', String(bytes.byteLength));
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
        res.setHeader(PRIVATE_HEADER, PRIVATE_VALUE);
        res.end(req.method === 'HEAD' ? undefined : bytes);
      });
    },
  };
}
