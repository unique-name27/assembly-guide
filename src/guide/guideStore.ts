/**
 * Where a guide file comes from. Today there is one place: guide.json beside the bundle, on the
 * same site. A draft kept in the browser, or a server, can stand in later without anything that
 * uses a GuideStore changing.
 */
// (Not from loader.ts: that file brings three.js with it, and nothing in src/guide may.)
import { classifyAnswer, guideUrl } from '../engine/bundleFiles';

export type GuideAnswer =
  /** The file was read; `value` is whatever JSON it holds, not yet checked. `draft`: it is a preview of a draft, with how many rows are not in it yet. */
  | { state: 'ok'; value: unknown; draft?: { id: string; leftOut: number } }
  /** This model has no instructions. Not a fault: it opens as before, with no steps. */
  | { state: 'none' }
  /** There are instructions, but they could not be downloaded or are not JSON; `why` says which, in plain words. */
  | { state: 'unreadable'; why: string };

export interface GuideStore {
  /** Rejects only when `signal` was aborted. */
  load(guideId: string, signal: AbortSignal): Promise<GuideAnswer>;
}

/**
 * A store that answers with a preview while there is one, and asks the published store otherwise.
 * "Write the steps" hands in `preview`: null except while the author is looking at a draft in the
 * player. The preview is never stored anywhere.
 *
 * Coming back from a preview, the published guide is the one that was open before it: that answer
 * is given again from memory and nothing is downloaded. So the mode keeps working with the
 * network switched off, as its start screen says. (Only then: a guide that is opened afresh is
 * always asked for again.)
 */
export function switchStore(published: GuideStore, preview: () => GuideAnswer | null): GuideStore {
  /** The last answer the published store gave that was not a failed download. */
  let last: { guideId: string; answer: GuideAnswer } | null = null;
  /** The guide whose preview was the last thing answered. */
  let previewed: string | null = null;
  return {
    load(guideId, signal) {
      const answer = preview();
      if (answer) {
        previewed = guideId;
        return Promise.resolve(answer);
      }
      const back = previewed === guideId && last?.guideId === guideId ? last.answer : null;
      previewed = null;
      if (back) return Promise.resolve(back);
      return published.load(guideId, signal).then((got) => {
        last = got.state === 'unreadable' ? null : { guideId, answer: got };
        return got;
      });
    },
  };
}

/** One draft in the list of drafts. */
export interface DraftInfo {
  id: string;
  guideId: string;
  name: string;
  savedAt: string;
  /** How many things still need the author. */
  open: number;
  rev: number;
}

/** Where drafts are kept: this browser today; a server could stand in later. */
export interface DraftShelf {
  list(guideId: string): Promise<DraftInfo[]>;
  read(id: string): Promise<unknown | null>;
  /** `fromRev`: the revision this copy was loaded at. A newer one in the shelf is never overwritten. */
  write(draft: { id: string; rev: number }, fromRev: number | null, info: DraftInfo): Promise<{ ok: true; rev: number; kept: 'browser' | 'memory' } | { ok: false; why: 'newer-elsewhere' }>;
  remove(id: string): Promise<void>;
}

/** Reads guides/<id>/guide.json from the site the page came from. A missing file is 'none'. */
export function staticStore(): GuideStore {
  return {
    async load(guideId, signal) {
      let response: Response;
      try {
        response = await fetch(guideUrl(guideId, 'guide.json'), { signal });
      } catch (error) {
        if (signal.aborted) throw error;
        return { state: 'unreadable', why: 'The step-by-step instructions could not be downloaded: the connection dropped or the site did not answer.' };
      }
      const answer = classifyAnswer(response.status, response.headers.get('content-type'));
      if (answer === 'missing') return { state: 'none' };
      if (answer === 'unreachable') return { state: 'unreadable', why: `The step-by-step instructions could not be downloaded: the site answered with an error (code ${response.status}).` };
      let text: string;
      try {
        text = await response.text();
      } catch (error) {
        if (signal.aborted) throw error;
        return { state: 'unreadable', why: 'The step-by-step instructions stopped downloading part of the way through.' };
      }
      try {
        return { state: 'ok', value: JSON.parse(text) as unknown };
      } catch {
        return { state: 'unreadable', why: 'The step-by-step instructions file is damaged: it cannot be read.' };
      }
    },
  };
}
