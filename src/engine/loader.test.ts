// Checks that the loader tells apart a guide that is not there, one that could not be downloaded
// and one whose files cannot be used. The network is replaced by a table of canned answers.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BundleError, classifyAnswer, guideUrl, loadBundle, loadPartsList } from './loader';

const goodParts = {
  v: 1,
  id: 'demo',
  units: 'mm',
  up: '+Z',
  front: '-Y',
  source: { file: 'demo.step', sha256: 'x', schema: null, sourceUnits: 'mm', converter: 'test' },
  bbox: [
    [0, 0, 0],
    [10, 20, 30],
  ],
  totals: { parts: 0, groups: 0, geos: 0, tris: 0, verts: 0, glbBytes: 16 },
  geos: [],
  groups: [],
  parts: [],
};

type Answer = Response | Error;
const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200, headers: { 'content-type': 'application/json' } });
const status = (code: number) => new Response('', { status: code, headers: { 'content-type': 'text/plain' } });
const appPage = () => new Response('<!doctype html><title>app</title>', { status: 200, headers: { 'content-type': 'text/html' } });

/** Replaces fetch with answers looked up by the file name at the end of the address. */
function serve(answers: Record<string, Answer>): string[] {
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (input: string) => {
    asked.push(input);
    const answer = answers[input.slice(input.lastIndexOf('/') + 1)];
    if (!answer) return status(404);
    if (answer instanceof Error) throw answer;
    return answer;
  });
  return asked;
}

async function failure(guideId = 'demo'): Promise<BundleError> {
  try {
    await loadBundle(guideId, () => {}, new AbortController().signal);
  } catch (error) {
    if (error instanceof BundleError) return error;
    throw error;
  }
  throw new Error('loadBundle did not fail');
}

afterEach(() => vi.unstubAllGlobals());

describe('classifyAnswer', () => {
  it('treats 404 and 410 as not there', () => {
    expect(classifyAnswer(404, 'text/plain')).toBe('missing');
    expect(classifyAnswer(410, null)).toBe('missing');
  });
  it("treats the app's own page as not there (dev and preview servers answer that way)", () => {
    expect(classifyAnswer(200, 'text/html; charset=utf-8')).toBe('missing');
  });
  it('treats server errors and refusals as could-not-download', () => {
    for (const code of [500, 502, 503, 403, 401, 429, 302]) expect(classifyAnswer(code, 'application/json')).toBe('unreachable');
  });
  it('accepts an ordinary answer', () => {
    expect(classifyAnswer(200, 'application/json')).toBe('ok');
    expect(classifyAnswer(200, null)).toBe('ok');
    expect(classifyAnswer(206, 'model/gltf-binary')).toBe('ok');
  });
});

describe('loadBundle', () => {
  it('refuses a name that cannot be a guide without asking the network', async () => {
    const asked = serve({});
    const error = await failure('../secret');
    expect(error.kind).toBe('missing');
    expect(asked).toEqual([]);
  });

  it('reports a guide that is not there as missing', async () => {
    serve({ 'parts.json': status(404) });
    const error = await failure();
    expect(error.kind).toBe('missing');
    expect(error.message).toBe('There is no guide called "demo" here.');
    expect(error.tried).toEqual([guideUrl('demo', 'parts.json')]);
  });

  it("reports the app's own page in place of the parts list as missing", async () => {
    serve({ 'parts.json': appPage() });
    expect((await failure()).kind).toBe('missing');
  });

  it('reports a dropped connection as could-not-download, not as missing', async () => {
    serve({ 'parts.json': new TypeError('Failed to fetch') });
    const error = await failure();
    expect(error.kind).toBe('unreachable');
    expect(error.message).toContain('could not be downloaded');
  });

  it('reports a server error as could-not-download, with the code', async () => {
    serve({ 'parts.json': status(503) });
    const error = await failure();
    expect(error.kind).toBe('unreachable');
    expect(error.message).toContain('code 503');
  });

  it('reports a parts list that is not JSON as damaged, not as missing', async () => {
    serve({ 'parts.json': new Response('{"v": 1, "parts": [', { status: 200, headers: { 'content-type': 'application/json' } }) });
    const error = await failure();
    expect(error.kind).toBe('invalid');
    expect(error.message).toContain('damaged');
  });

  it('reports a bad entry by name before asking for the model', async () => {
    const asked = serve({ 'parts.json': json({ ...goodParts, front: 'sideways' }) });
    const error = await failure();
    expect(error.kind).toBe('invalid');
    expect(error.message).toContain('unknown front direction ("sideways"');
    expect(asked).toHaveLength(1);
  });

  it('reports a missing model file as a guide that needs publishing again', async () => {
    serve({ 'parts.json': json(goodParts), 'model.glb': appPage() });
    const error = await failure();
    expect(error.kind).toBe('invalid');
    expect(error.message).toContain('3D model file is missing');
    expect(error.tried).toEqual([guideUrl('demo', 'parts.json'), guideUrl('demo', 'model.glb')]);
  });

  it('reports a model file the server could not send as could-not-download', async () => {
    serve({ 'parts.json': json(goodParts), 'model.glb': status(500) });
    const error = await failure();
    expect(error.kind).toBe('unreachable');
    expect(error.message).toContain('code 500');
  });

  it('reports a model file that is not a model as damaged', async () => {
    serve({ 'parts.json': json(goodParts), 'model.glb': new Response(new Uint8Array(32), { status: 200, headers: { 'content-type': 'model/gltf-binary' } }) });
    const error = await failure();
    expect(error.kind).toBe('invalid');
    expect(error.message).toContain('damaged or is not a model file');
  });

  it('passes on the abort when a newer load takes over', async () => {
    const abort = new AbortController();
    vi.stubGlobal('fetch', async () => {
      abort.abort();
      throw new DOMException('aborted', 'AbortError');
    });
    const error: unknown = await loadBundle('demo', () => {}, abort.signal).catch((reason: unknown) => reason);
    expect(error).not.toBeInstanceOf(BundleError);
    expect((error as Error).name).toBe('AbortError');
  });
});

describe('loadPartsList', () => {
  it('reads the parts list alone, never asking for the model', async () => {
    const asked = serve({ 'parts.json': json(goodParts), 'model.glb': appPage() });
    const { parts, privateHere } = await loadPartsList('demo', new AbortController().signal);
    expect(parts.id).toBe('demo');
    expect(privateHere).toBe(false);
    expect(asked).toEqual([guideUrl('demo', 'parts.json')]);
  });

  it('fails as loadBundle fails, with the same words', async () => {
    serve({ 'parts.json': status(404) });
    const error = await loadPartsList('demo', new AbortController().signal).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(BundleError);
    expect((error as BundleError).kind).toBe('missing');
    expect((error as BundleError).message).toBe((await failure()).message);
  });
});
