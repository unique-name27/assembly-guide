// Private guides in the dev server (tools/private-guides.mjs), and the guard that a build holds
// nothing of guides-private.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { PRIVATE_HEADER as PAGE_HEADER, PRIVATE_VALUE as PAGE_VALUE } from '../src/engine/bundleFiles';
import { KEPT_OFF_WHY, PRIVATE_FILES, PRIVATE_HEADER, PRIVATE_VALUE, hostIsLocal, isLoopback, notThisPage, privateGuideAnswer, privateGuides, reachesPrivate } from './private-guides.mjs';

/**
 * Removes the planted test guides of an earlier run that died before it could (this PC sometimes
 * kills a test worker). Only folders with a test's own name pattern, and only in guides-private.
 */
function sweepCanaries() {
  const home = join(process.cwd(), 'guides-private');
  if (!existsSync(home)) return;
  for (const name of readdirSync(home)) if (/^zz-(?:build|serve)-canary-[0-9a-f]{8}$/.test(name)) rmSync(join(home, name), { recursive: true, force: true });
}
sweepCanaries();

const root = resolve('/project');
/** A made-up project: public/guides/open-one exists; guides-private holds secret (finished) and halfway (stopped while writing). */
const on = new Set([
  join(root, 'public', 'guides', 'open-one'),
  ...PRIVATE_FILES.map((f) => join(root, 'guides-private', 'secret', f)),
  join(root, 'guides-private', 'open-one', 'parts.json'),
  join(root, 'guides-private', 'halfway', 'parts.json'),
  join(root, 'guides-private', 'halfway', '_writing.json'),
  join(root, 'guides-private', '_replaced', 'parts.json'),
]);
const exists = (path) => on.has(resolve(path));
const answer = (url) => privateGuideAnswer(url, root, exists, (path) => resolve(path));

describe('which requests the dev server answers from guides-private', () => {
  it('the four files of a private guide, with their types', () => {
    expect(answer('/guides/secret/parts.json')).toEqual({ action: 'serve', file: join(root, 'guides-private', 'secret', 'parts.json'), type: 'application/json; charset=utf-8' });
    expect(answer('/guides/secret/model.glb?t=1')).toEqual({ action: 'serve', file: join(root, 'guides-private', 'secret', 'model.glb'), type: 'model/gltf-binary' });
    expect(answer('/guides/secret/_report.json').action).toBe('serve');
    expect(answer('/guides/secret/guide.json').action).toBe('serve');
  });

  it('public/guides wins: a guide that is there is never answered from guides-private', () => {
    expect(answer('/guides/open-one/parts.json')).toEqual({ action: 'pass' });
  });

  it('anything else goes on to Vite as before', () => {
    for (const url of ['/', '/index.html', '/src/main.tsx', '/guides/secret/other.json', '/guides/secret/_report.failed.json', '/guides/nothing/parts.json', '/guides/_replaced/parts.json', '/guides/Secret/parts.json', '/guides/secret', '/guides/secret/sub/parts.json'])
      expect(answer(url), url).toEqual({ action: 'pass' });
  });

  it('a path that climbs out is refused, however it is written', () => {
    for (const url of ['/guides/../package.json', '/guides/secret/..', '/guides/%2e%2e/parts.json', '/guides/secret%2f..%2f..%2fpackage.json/parts.json', '/guides/secret/..%5c..%5cpackage.json', '/guides/C:%5cWindows/parts.json', '/guides/secret/%E0%A4%A.json', '/guides/./secret/parts.json'])
      expect(answer(url).action, url).toBe('refuse');
    expect(answer('/guides/../package.json')).toEqual({ action: 'refuse', status: 403, why: 'An address that climbs out of the guides folder is refused.' });
  });

  it('a guide a conversion was stopped while writing is refused, in words', () => {
    expect(answer('/guides/halfway/parts.json')).toEqual({ action: 'refuse', status: 409, why: 'The private guide "halfway" is not complete: a conversion was stopped while it was writing the files. Convert it again.' });
  });

  it('only on this computer', () => {
    for (const address of ['127.0.0.1', '::1', '::ffff:127.0.0.1', '127.8.9.10', 'localhost']) expect(isLoopback(address), address).toBe(true);
    for (const address of ['192.168.4.43', '10.0.0.1', '::ffff:192.168.1.2', '0.0.0.0', '', undefined, '1127.0.0.1']) expect(isLoopback(address), String(address)).toBe(false);
    for (const host of [undefined, false, 'localhost', '127.0.0.1', '::1']) expect(hostIsLocal(host), String(host)).toBe(true);
    for (const host of [true, '0.0.0.0', '192.168.4.43', '::']) expect(hostIsLocal(host), String(host)).toBe(false);
  });

  it('is a dev-server plugin only, and the page reads the same header the plugin sends', () => {
    expect(privateGuides().apply).toBe('serve');
    expect([PRIVATE_HEADER, PRIVATE_VALUE]).toEqual([PAGE_HEADER, PAGE_VALUE]);
  });

  it('a dev server open to other computers serves no private guide, and says why', () => {
    const said = [];
    const used = [];
    const server = { config: { root, server: { host: true }, logger: { warn: (text) => said.push(text) } }, middlewares: { use: (fn) => used.push(fn) } };
    privateGuides().configureServer(server);
    expect(said).toEqual(['Private guides (guides-private) are not served: this dev server is open to other computers (host "true"). Start it without --host to see them.']);
    // The one thing it still does: refuse the private folders. A guide address is passed on, to find nothing.
    expect(used.length).toBe(1);
    const call = (url) => {
      const res = { headers: {}, statusCode: 0, body: null, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b; } };
      let passed = false;
      used[0]({ url, socket: { remoteAddress: '192.168.4.43' } }, res, () => (passed = true));
      return { passed, res };
    };
    expect(call('/guides/secret/parts.json').passed).toBe(true);
    const refused = call('/guides-private/secret/parts.json');
    expect(refused.passed).toBe(false);
    expect(refused.res.statusCode).toBe(403);
    expect(refused.res.body).toBe(KEPT_OFF_WHY);
  });

  it('the private folders are never answered directly, however the address is written', () => {
    const none = () => null;
    for (const url of [
      '/guides-private/secret/model.step',
      '/guides-private/cad/server.step?raw',
      '/guides-private/secret/guide.json?import',
      '/guides-private',
      '/Guides-Private/secret/parts.json',
      '/GUIDES-PRIVATE/secret/parts.json',
      '/guides%2Dprivate/secret/parts.json',
      '/guides%252Dprivate/secret/parts.json',
      '/guides-private./secret/parts.json',
      '/guides-private%20/secret/parts.json',
      '/guides-private::$DATA/secret/parts.json',
      '/src/../guides-private/secret/parts.json',
      '/src/..%2Fguides-private%2Fsecret%2Fparts.json',
      '/x%5Cguides-private%5Csecret%5Cparts.json',
      '/@fs/E:/work/project/guides-private/secret/parts.json',
      '/@fs/E:%5Cwork%5Cproject%5CGuides-Private%5Csecret%5Cparts.json',
      '/@id/E:/work/project/guides-private/secret/parts.json',
      '/.cache/convert/0123456789abcdef/raw/tree.json',
      '/.CACHE/convert/0123456789abcdef/raw/tree.json',
      '/guides-private/secret/parts.json%00.js',
      '/__open-in-editor?file=guides-private/cad/server.step',
      '/__open-in-editor?file=E%3A%5Cwork%5Cproject%5CGuides-Private%5Ccad%5Cserver.step:1:1',
      '/x?a=1&file=.cache/convert/tree.json',
    ])
      expect(reachesPrivate(url, root, none), url).toBe(true);
    for (const url of ['/', '/index.html', '/src/main.tsx', '/guides/secret/parts.json', '/guides/standin-4u/model.glb', '/@vite/client', '/node_modules/.vite/deps/preact.js', '/src/guides-private-note.ts', '/docs/cache.md', undefined])
      expect(reachesPrivate(url, root, none), String(url)).toBe(false);
  });

  it('an address with none of those words that still ends in a private folder is refused by where the file really is', () => {
    const project = mkdtempSync(join(tmpdir(), 'assembly-guide-kept-off-'));
    try {
      mkdirSync(join(project, 'guides-private', 'secret'), { recursive: true });
      mkdirSync(join(project, '.cache', 'convert'), { recursive: true });
      mkdirSync(join(project, 'public'), { recursive: true });
      mkdirSync(join(project, 'src'), { recursive: true });
      writeFileSync(join(project, 'guides-private', 'secret', 'model.step'), 'ISO-10303-21;');
      writeFileSync(join(project, '.cache', 'convert', 'tree.json'), '{}');
      writeFileSync(join(project, 'src', 'main.ts'), '');
      // Folder links (junctions need no special rights on Windows) under other names.
      symlinkSync(join(project, 'guides-private'), join(project, 'src', 'shortcut'), 'junction');
      symlinkSync(join(project, '.cache'), join(project, 'public', 'work'), 'junction');
      expect(reachesPrivate('/src/shortcut/secret/model.step', project)).toBe(true);
      expect(reachesPrivate('/work/convert/tree.json', project)).toBe(true);
      expect(reachesPrivate(`/@fs/${join(project, 'src', 'shortcut', 'secret', 'model.step').split('\\').join('/')}`, project)).toBe(true);
      expect(reachesPrivate('/src/main.ts', project)).toBe(false);
      expect(reachesPrivate('/src/shortcut/secret/nothing-here.step', project)).toBe(false);
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it('a folder link inside guides-private that leads out of it is not followed', () => {
    const project = mkdtempSync(join(tmpdir(), 'assembly-guide-link-'));
    const outside = mkdtempSync(join(tmpdir(), 'assembly-guide-outside-'));
    try {
      mkdirSync(join(project, 'guides-private', 'inside'), { recursive: true });
      writeFileSync(join(project, 'guides-private', 'inside', 'parts.json'), '{"id":"inside"}');
      writeFileSync(join(outside, 'parts.json'), '{"canary":"OUTSIDE"}');
      symlinkSync(outside, join(project, 'guides-private', 'linked'), 'junction');
      expect(privateGuideAnswer('/guides/inside/parts.json', project).action).toBe('serve');
      expect(privateGuideAnswer('/guides/linked/parts.json', project)).toEqual({ action: 'refuse', status: 403, why: 'The private guide "linked" is a link to a folder outside guides-private, so it is not served.' });
    } finally {
      rmSync(project, { recursive: true, force: true });
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it('a real dev server refuses the private folders and still opens a private guide', async () => {
    const project = process.cwd();
    const id = `zz-serve-canary-${randomBytes(4).toString('hex')}`;
    const folder = join(project, 'guides-private', id);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'parts.json'), `{"id":"${id}"}`);
    writeFileSync(join(folder, 'server.step'), 'ISO-10303-21; canary');
    const { createServer } = await import('vite');
    const server = await createServer({ root: project, configFile: join(project, 'vite.config.ts'), logLevel: 'silent', server: { host: '127.0.0.1', port: 8846, strictPort: false, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
    try {
      await server.listen();
      const { port } = server.httpServer.address();
      const get = async (path) => {
        const answer = await fetch(`http://127.0.0.1:${port}${path}`);
        return { status: answer.status, header: answer.headers.get(PRIVATE_HEADER), text: await answer.text() };
      };
      const full = folder.split('\\').join('/');
      for (const path of [`/guides-private/${id}/server.step`, `/guides-private/${id}/parts.json`, `/Guides-Private/${id}/server.step`, `/guides%2Dprivate/${id}/server.step`, `/guides-private/${id}/server.step?raw`, `/guides-private/${id}/parts.json?import`, `/@fs/${full}/server.step`, `/@fs/${full}/parts.json?import`, '/.cache/convert/']) {
        const got = await get(path);
        expect(got.status, path).toBe(403);
        expect(got.text.includes('canary'), path).toBe(false);
        expect(got.text.includes(id), path).toBe(false);
      }
      const guide = await get(`/guides/${id}/parts.json`);
      expect(guide).toEqual({ status: 200, header: PRIVATE_VALUE, text: `{"id":"${id}"}` });
      expect((await get('/index.html')).status).toBe(200);
      expect((await get('/guides/standin-4u/parts.json')).header).toBe(null);
      // Another page open on this computer (another dev server, a local tool) cannot read it through this one.
      const ask = async (init) => {
        const answer = await fetch(`http://127.0.0.1:${port}/guides/${id}/parts.json`, init);
        return { status: answer.status, shared: answer.headers.get('access-control-allow-origin'), text: await answer.text() };
      };
      for (const origin of ['http://localhost:9999', 'http://127.0.0.1:5173', `http://localhost:${port}`, 'https://example.com', 'null']) {
        const got = await ask({ headers: { Origin: origin } });
        expect(got.status, origin).toBe(403);
        expect(got.shared, origin).toBe(null);
        expect(got.text.includes(id), origin).toBe(false);
      }
      const own = await ask({ headers: { Origin: `http://127.0.0.1:${port}` } });
      expect([own.status, own.shared, own.text]).toEqual([200, null, `{"id":"${id}"}`]);
      for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
        const got = await ask({ method });
        expect(got.status, method).toBe(403);
        expect(got.text.includes(id), method).toBe(false);
      }
      const head = await fetch(`http://127.0.0.1:${port}/guides/${id}/parts.json`, { method: 'HEAD' });
      expect([head.status, head.headers.get(PRIVATE_HEADER), await head.text()]).toEqual([200, PRIVATE_VALUE, '']);
    } finally {
      await server.close();
      rmSync(folder, { recursive: true, force: true });
    }
  }, 60_000);

  it('a private guide is given only to its own page: GET or HEAD, this computer as host, and no other page as origin', () => {
    const req = (method, headers) => ({ method, headers });
    for (const ok of [req('GET', { host: 'localhost:8840' }), req('HEAD', { host: '127.0.0.1:8840' }), req('GET', { host: '[::1]:8840' }), req('GET', { host: 'localhost:8840', origin: 'http://localhost:8840', 'sec-fetch-site': 'same-origin' }), req('GET', { host: 'localhost:8840', 'sec-fetch-site': 'none' })])
      expect(notThisPage(ok), JSON.stringify(ok)).toBe(null);
    for (const no of [
      req('POST', { host: 'localhost:8840' }),
      req('PROPFIND', { host: 'localhost:8840' }),
      req('GET', {}),
      req('GET', { host: 'evil.example' }),
      req('GET', { host: 'localhost.evil.example:8840' }),
      req('GET', { host: '192.168.4.43:8840' }),
      req('GET', { host: 'localhost:8840', origin: 'http://localhost:9999' }),
      req('GET', { host: 'localhost:8840', origin: 'http://127.0.0.1:8840' }),
      req('GET', { host: 'localhost:8840', origin: 'null' }),
      req('GET', { host: 'localhost:8840', 'sec-fetch-site': 'same-site' }),
      req('GET', { host: 'localhost:8840', 'sec-fetch-site': 'cross-site' }),
    ])
      expect(typeof notThisPage(no), JSON.stringify(no)).toBe('string');
  });

  it('a request from another computer is passed on, even to a local dev server', () => {
    const used = [];
    const server = { config: { root, server: {}, logger: { warn: () => {} } }, middlewares: { use: (fn) => used.push(fn) } };
    const project = mkdtempSync(join(tmpdir(), 'assembly-guide-private-'));
    try {
      mkdirSync(join(project, 'guides-private', 'secret'), { recursive: true });
      writeFileSync(join(project, 'guides-private', 'secret', 'parts.json'), '{"id":"secret"}');
      privateGuides({ root: project }).configureServer(server);
      // used[0] refuses the private folders themselves; used[1] answers a guide's address.
      expect(used.length).toBe(2);
      const handle = used[1];
      const call = (remoteAddress) => {
        const res = { headers: {}, statusCode: 0, body: null, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b; } };
        let passed = false;
        handle({ url: '/guides/secret/parts.json', method: 'GET', headers: { host: 'localhost:8840' }, socket: { remoteAddress } }, res, () => (passed = true));
        return { passed, res };
      };
      expect(call('192.168.4.43').passed).toBe(true);
      const here = call('127.0.0.1');
      expect(here.passed).toBe(false);
      expect(here.res.statusCode).toBe(200);
      expect(here.res.headers[PRIVATE_HEADER]).toBe(PRIVATE_VALUE);
      expect(here.res.headers['Cache-Control']).toBe('no-store');
      expect(String(here.res.body)).toBe('{"id":"secret"}');
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });
});

/** Every file under `dir`, relative, with forward slashes. */
function filesUnder(dir, base = dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? filesUnder(full, base) : [full.slice(base.length + 1).split('\\').join('/')];
  });
}
const sha = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');

describe('vite build holds nothing of guides-private', () => {
  const project = process.cwd();
  const canaryId = `zz-build-canary-${randomBytes(4).toString('hex')}`;
  const canaryDir = join(project, 'guides-private', canaryId);
  const token = `canary-${randomBytes(12).toString('hex')}`;
  const out = mkdtempSync(join(tmpdir(), 'assembly-guide-build-'));
  afterAll(() => {
    rmSync(canaryDir, { recursive: true, force: true });
    if (out.startsWith(tmpdir())) rmSync(out, { recursive: true, force: true });
  });

  it('a private guide planted for this test, and every file already in guides-private, stays out of the built site', async () => {
    // A private guide made only for this test (removed again after it), so the guard means something on a computer with none.
    mkdirSync(canaryDir, { recursive: true });
    for (const name of PRIVATE_FILES) writeFileSync(join(canaryDir, name), `{"id":"${canaryId}","token":"${token}"}`);
    const { build } = await import('vite');
    await build({ root: project, configFile: join(project, 'vite.config.ts'), logLevel: 'silent', build: { outDir: out, emptyOutDir: true } });

    const built = filesUnder(out);
    expect(built).toContain('index.html');
    // The only guide folders are the ones under public/guides.
    const guideFolders = [...new Set(built.filter((f) => f.startsWith('guides/')).map((f) => f.split('/')[1]))].sort();
    expect(guideFolders).toEqual(readdirSync(join(project, 'public', 'guides')).sort());
    // No file holds the planted text, the folder's name or the planted id.
    for (const f of built) {
      const bytes = readFileSync(join(out, f));
      expect(bytes.includes(token), f).toBe(false);
      expect(bytes.includes(canaryId), f).toBe(false);
      expect(bytes.includes('guides-private'), f).toBe(false);
    }
    // No file is a copy of a file in guides-private, unless that same file is also published on purpose under public/
    // (the rehearsal of the stand-in has the stand-in's model.glb, byte for byte).
    const publicHashes = new Set(filesUnder(join(project, 'public')).map((f) => sha(join(project, 'public', f))));
    const privateHashes = new Set(filesUnder(join(project, 'guides-private')).map((f) => sha(join(project, 'guides-private', f))).filter((h) => !publicHashes.has(h)));
    const copies = built.filter((f) => privateHashes.has(sha(join(out, f))));
    expect(copies).toEqual([]);
  }, 180_000);
});
