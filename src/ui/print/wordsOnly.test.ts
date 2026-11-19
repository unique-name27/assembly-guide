// The print page in a browser that cannot draw 3D: the guide is read without an engine and the
// document is all there in words. The network is replaced by a table of canned answers.
import { h, type VNode } from 'preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BundleError } from '../../engine/loader';
import { standin } from '../../guide/testfiles';
import { PrintDocument } from './PrintDocument';
import { progressWords } from './PrintPage';
import { wordsOnly } from './wordsOnly';

const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200, headers: { 'content-type': 'application/json' } });
const missing = () => new Response('', { status: 404, headers: { 'content-type': 'text/plain' } });

/** Replaces fetch with answers looked up by the file name at the end of the address. Gives the addresses asked for. */
function serve(answers: Record<string, () => Response>): string[] {
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (input: string) => {
    asked.push(input);
    const answer = answers[input.slice(input.lastIndexOf('/') + 1)];
    return answer ? answer() : missing();
  });
  return asked;
}

/** The text of a tree of plain components (no hooks), and the tags of its elements. */
function draw(node: unknown): { text: string; tags: string[] } {
  const tags: string[] = [];
  const walk = (value: unknown): string => {
    if (value === null || value === undefined || typeof value === 'boolean') return '';
    if (typeof value === 'string' || typeof value === 'number') return String(value);
    if (Array.isArray(value)) return value.map(walk).join('');
    const vnode = value as VNode<Record<string, unknown>>;
    if (typeof vnode.type === 'function') return walk((vnode.type as (props: unknown) => unknown)(vnode.props));
    tags.push(vnode.type as string);
    return ` ${walk(vnode.props.children)} `;
  };
  return { text: walk(node).replace(/\s+/g, ' '), tags };
}

afterEach(() => vi.unstubAllGlobals());

describe('the print page with no 3D', () => {
  const { parts, guide } = standin();

  it('reads the parts list and the guide without the model, and the document has every step in words and no picture', async () => {
    const asked = serve({ 'parts.json': () => json(parts), 'guide.json': () => json(guide) });
    const { answer, parts: got, privateHere } = await wordsOnly('standin-4u');
    expect(asked.some((address) => address.endsWith('model.glb'))).toBe(false);
    expect(privateHere).toBe(false);
    expect(answer.state).toBe('checked');
    const plan = answer.state === 'checked' ? answer.plan : null;
    expect(plan).not.toBeNull();
    const { text, tags } = draw(h(PrintDocument, { plan: plan!, file: got, where: { kind: 'private' }, pictures: false, stepShots: [], partShots: {}, newPages: false }));
    guide.steps.forEach((step, index) => {
      expect(text).toContain(`Step ${index + 1} of ${guide.steps.length}`);
      expect(text).toContain(step.title);
    });
    expect(tags).not.toContain('img');
  });

  it('says a guide with no guide file has none, and a guide that is not there is missing', async () => {
    serve({ 'parts.json': () => json(parts) });
    expect((await wordsOnly('standin-4u')).answer.state).toBe('none');
    serve({});
    const error = await wordsOnly('standin-4u').catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(BundleError);
    expect((error as BundleError).kind).toBe('missing');
  });

  it('says beside "Print" why there are no pictures', () => {
    const line = progressWords({ wanted: 0, drawn: 0, failed: 0, drawing: false }, false, false);
    expect(line).toContain('cannot draw 3D pictures');
    expect(line).toContain('words only');
  });
});
