// A preview of a draft stands in for the published guide: the store answers from the preview
// while there is one and from the published store otherwise; the session loads again for the open
// model when asked, hands the new plan to the engine, and carries the draft's id with the load.
import { describe, expect, it } from 'vitest';
import type { PartsFile } from '../schema/parts';
import type { GuidePlan } from './compile';
import { switchStore, type GuideAnswer, type GuideStore } from './guideStore';
import { followGuides, type GuideLoad } from './session';
import { kitGuide, kitParts } from './testkit';

const never = new AbortController().signal;

function published(answer: GuideAnswer): GuideStore & { asked: string[] } {
  const asked: string[] = [];
  return { asked, load: (guideId) => (asked.push(guideId), Promise.resolve(answer)) };
}

describe('switchStore', () => {
  it('answers from the published store while there is no preview', async () => {
    const store = published({ state: 'ok', value: { from: 'published' } });
    const both = switchStore(store, () => null);
    expect(await both.load('kit', never)).toEqual({ state: 'ok', value: { from: 'published' } });
    expect(store.asked).toEqual(['kit']);
  });

  it('answers from the preview while there is one, and does not ask the published store', async () => {
    const store = published({ state: 'none' });
    let preview: GuideAnswer | null = { state: 'ok', value: { from: 'draft' }, draft: { id: 'd1', leftOut: 2 } };
    const both = switchStore(store, () => preview);
    expect(await both.load('kit', never)).toEqual({ state: 'ok', value: { from: 'draft' }, draft: { id: 'd1', leftOut: 2 } });
    expect(store.asked).toEqual([]);
    // The preview ends: the published answer is back.
    preview = null;
    expect(await both.load('kit', never)).toEqual({ state: 'none' });
    expect(store.asked).toEqual(['kit']);
  });

  it('coming back from a preview gives the published answer again without asking for it (the network may be off)', async () => {
    const store = published({ state: 'ok', value: { from: 'published' } });
    let preview: GuideAnswer | null = null;
    const both = switchStore(store, () => preview);
    expect(await both.load('kit', never)).toEqual({ state: 'ok', value: { from: 'published' } });
    preview = { state: 'ok', value: { from: 'draft' }, draft: { id: 'd1', leftOut: 0 } };
    expect((await both.load('kit', never)).state).toBe('ok');
    preview = null;
    expect(await both.load('kit', never)).toEqual({ state: 'ok', value: { from: 'published' } });
    expect(store.asked).toEqual(['kit']);
    // Only straight after a preview: the guide opened afresh is asked for again.
    expect(await both.load('kit', never)).toEqual({ state: 'ok', value: { from: 'published' } });
    expect(store.asked).toEqual(['kit', 'kit']);
  });

  it('another guide, or a published file that could not be downloaded, is never answered from memory', async () => {
    let answer: GuideAnswer = { state: 'unreadable', why: 'The file could not be downloaded.' };
    const asked: string[] = [];
    const store: GuideStore = { load: (guideId) => (asked.push(guideId), Promise.resolve(answer)) };
    let preview: GuideAnswer | null = null;
    const both = switchStore(store, () => preview);
    await both.load('kit', never);
    preview = { state: 'ok', value: {} };
    await both.load('kit', never);
    preview = null;
    answer = { state: 'none' };
    // What was remembered was a failed download: it is asked for again.
    expect(await both.load('kit', never)).toEqual({ state: 'none' });
    expect(asked).toEqual(['kit', 'kit']);
    preview = { state: 'ok', value: {} };
    await both.load('kit', never);
    preview = null;
    // Another guide after a preview of this one.
    expect(await both.load('other', never)).toEqual({ state: 'none' });
    expect(asked).toEqual(['kit', 'kit', 'other']);
  });
});

/** The little of the engine a session uses. */
function fakeEngine() {
  const listeners: ((loaded: { parts: PartsFile }) => void)[] = [];
  const plans: (GuidePlan | null)[] = [];
  return {
    plans,
    open: (parts: PartsFile) => listeners.forEach((listener) => listener({ parts })),
    engine: {
      on: (_event: string, listener: (loaded: { parts: PartsFile }) => void) => {
        listeners.push(listener);
        return () => undefined;
      },
      steps: { setPlan: (plan: GuidePlan | null) => void plans.push(plan) },
    } as unknown as Parameters<typeof followGuides>[0],
  };
}

describe('a session that is asked to load again', () => {
  it('loads again for the open model, hands the new plan to the engine, and carries the draft', async () => {
    const parts = kitParts();
    const guide = kitGuide();
    const draftGuide = { ...guide, title: 'A draft of the kit' };
    let preview: GuideAnswer | null = null;
    const store = published({ state: 'ok', value: guide });
    const { engine, open, plans } = fakeEngine();
    const session = followGuides(engine, switchStore(store, () => preview));
    const seen: GuideLoad[] = [];
    session.onChange((load) => seen.push(load));

    // Nothing is open yet: asking to load again does nothing, and never rejects.
    await session.reload();
    expect(plans).toEqual([]);

    open(parts);
    await session.ready();
    const first = session.current();
    expect(first.state).toBe('checked');
    expect(first.state === 'checked' && first.plan?.guide.title).toBe(guide.title);
    expect(first.state === 'checked' && first.draft).toBeFalsy();
    expect(plans.length).toBe(1);

    // A preview begins: the same model, the draft's guide, and the load says which draft it is.
    preview = { state: 'ok', value: draftGuide, draft: { id: 'd1', leftOut: 3 } };
    await session.reload();
    const second = session.current();
    expect(second.state === 'checked' && second.plan?.guide.title).toBe('A draft of the kit');
    expect(second.state === 'checked' && second.draft).toEqual({ id: 'd1', leftOut: 3 });
    expect(plans.length).toBe(2);
    expect(plans[1]?.guide.title).toBe('A draft of the kit');
    expect(store.asked).toEqual([parts.id]);

    // The preview ends: the published guide is back, with no draft named.
    preview = null;
    await session.reload();
    const third = session.current();
    expect(third.state === 'checked' && third.plan?.guide.title).toBe(guide.title);
    expect(third.state === 'checked' && third.draft).toBeFalsy();
    expect(plans.length).toBe(3);
    // Every load passed through "loading" first, so whoever listens can tell a new plan is on its way.
    expect(seen.map((load) => load.state)).toEqual(['loading', 'checked', 'loading', 'checked', 'loading', 'checked']);
  });

  it('a preview that fails its check gives no plan', async () => {
    const parts = kitParts();
    const { engine, open, plans } = fakeEngine();
    const session = followGuides(engine, switchStore(published({ state: 'none' }), () => ({ state: 'ok', value: { v: 1 }, draft: { id: 'd1', leftOut: 0 } })));
    open(parts);
    await session.ready();
    const load = session.current();
    expect(load.state === 'checked' && load.result).toBe('fail');
    expect(load.state === 'checked' && load.plan).toBeNull();
    expect(plans).toEqual([null]);
  });
});
