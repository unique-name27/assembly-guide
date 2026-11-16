// Checks where a guide file comes from: a missing file is "no instructions" (not a fault), a file
// that cannot be downloaded or read is said in plain words, and a good one is handed over as it is.
// Also the step from a file to a plan: a guide with a failure gives no plan.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { staticStore } from './guideStore';
import { readGuide } from './session';
import { kitGuide, kitParts, withFault } from './testkit';

type Answer = Response | Error;
const json = (text: string) => new Response(text, { status: 200, headers: { 'content-type': 'application/json' } });
const appPage = () => new Response('<!doctype html><title>app</title>', { status: 200, headers: { 'content-type': 'text/html' } });

function serve(answer: Answer): string[] {
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (input: string) => {
    asked.push(input);
    if (answer instanceof Error) throw answer;
    return answer;
  });
  return asked;
}

afterEach(() => vi.unstubAllGlobals());

describe('staticStore', () => {
  const signal = () => new AbortController().signal;

  it('reads guide.json from the folder of the bundle', async () => {
    const asked = serve(json(JSON.stringify({ v: 1, id: 'demo' })));
    expect(await staticStore().load('demo', signal())).toEqual({ state: 'ok', value: { v: 1, id: 'demo' } });
    expect(asked).toHaveLength(1);
    expect(asked[0]?.endsWith('guides/demo/guide.json')).toBe(true);
  });

  it('counts a missing file as "this model has no instructions"', async () => {
    serve(new Response('', { status: 404 }));
    expect(await staticStore().load('demo', signal())).toEqual({ state: 'none' });
    // A dev or preview server answers a file that is not there with the app's own page.
    serve(appPage());
    expect(await staticStore().load('demo', signal())).toEqual({ state: 'none' });
  });

  it('says so when the file cannot be downloaded', async () => {
    serve(new Response('', { status: 503 }));
    expect(await staticStore().load('demo', signal())).toEqual({ state: 'unreadable', why: 'The step-by-step instructions could not be downloaded: the site answered with an error (code 503).' });
    serve(new TypeError('network down'));
    expect(await staticStore().load('demo', signal())).toEqual({ state: 'unreadable', why: 'The step-by-step instructions could not be downloaded: the connection dropped or the site did not answer.' });
  });

  it('says so when the file is not JSON', async () => {
    serve(json('{ "v": 1, '));
    expect(await staticStore().load('demo', signal())).toEqual({ state: 'unreadable', why: 'The step-by-step instructions file is damaged: it cannot be read.' });
  });

  it('rejects only when the load was given up', async () => {
    const abort = new AbortController();
    vi.stubGlobal('fetch', async () => {
      abort.abort();
      throw new DOMException('aborted', 'AbortError');
    });
    let thrown: unknown = null;
    try {
      await staticStore().load('demo', abort.signal);
    } catch (error) {
      thrown = error;
    }
    expect(thrown instanceof DOMException).toBe(true);
  });
});

describe('readGuide', () => {
  it('gives a sound guide a plan', () => {
    const read = readGuide(kitGuide(), kitParts());
    expect(read.result).toBe('pass');
    expect(read.problems).toEqual([]);
    expect(read.plan?.steps).toHaveLength(6);
  });

  it('gives a guide with warnings a plan too, and keeps the warnings with it', () => {
    const { guide, parts } = withFault('TORQUE_NO_TOOL');
    const read = readGuide(guide, parts);
    expect(read.result).toBe('warn');
    expect(read.plan?.problems).toEqual(read.problems);
  });

  it('gives a guide with a failure no plan: the steps stay off', () => {
    const { guide, parts } = withFault('QTY_MISMATCH');
    const read = readGuide(guide, parts);
    expect(read.result).toBe('fail');
    expect(read.plan).toBeNull();
    expect(readGuide('not a guide', parts).plan).toBeNull();
  });
});
