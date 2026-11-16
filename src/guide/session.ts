/**
 * Brings the step-by-step instructions to a model that has just opened: fetches the guide file
 * that sits beside the bundle, checks it, and (when it has no failure) compiles it and hands the
 * plan to the engine. A model with no guide file, or with one that fails its check, opens exactly
 * as before: the model, the blow-up, no steps.
 */
import type { Engine } from '../engine/engine';
import type { GuideFile } from '../schema/guide';
import type { PartsFile } from '../schema/parts';
import { checkGuide, guideResult, type GuideProblem } from './check';
import { compileGuide, type GuidePlan } from './compile';
import { staticStore, type GuideStore } from './guideStore';

/**
 * What became of the instructions for the open model:
 *   loading     the model is open and its guide file is on the way (or no model is open yet)
 *   none        this model has no instructions
 *   unreadable  there is a guide file, but it could not be downloaded or is not JSON
 *   checked     the file was read; `result` is its check, and `plan` is there unless it failed
 */
export type GuideLoad =
  | { state: 'loading' }
  | { state: 'none' }
  | { state: 'unreadable'; why: string }
  | { state: 'checked'; result: 'pass' | 'warn' | 'fail'; problems: GuideProblem[]; plan: GuidePlan | null; draft?: { id: string; leftOut: number } };

export interface GuideSession {
  /** Settles when the guide file of the model that is open now has been fetched, checked and (if usable) compiled. Never rejects. */
  ready(): Promise<void>;
  /** Loads the instructions again for the model that is open (a preview of a draft has begun or ended). Settles like ready(). */
  reload(): Promise<void>;
  current(): GuideLoad;
  /** Calls the listener whenever current() changes. Returns how to stop. */
  onChange(listener: (load: GuideLoad) => void): () => void;
  dispose(): void;
}

/** Checks a guide file against its bundle and compiles it when it has no failure. Pure. */
export function readGuide(value: unknown, parts: PartsFile): { result: 'pass' | 'warn' | 'fail'; problems: GuideProblem[]; plan: GuidePlan | null } {
  const problems = checkGuide(value, parts);
  const result = guideResult(problems);
  return { result, problems, plan: result === 'fail' ? null : compileGuide(value as GuideFile, parts, problems) };
}

/** From now on, every model the engine opens gets its instructions. */
export function followGuides(engine: Pick<Engine, 'on' | 'steps'>, store: GuideStore = staticStore()): GuideSession {
  let load: GuideLoad = { state: 'loading' };
  let fetching: AbortController | null = null;
  let done: Promise<void> = Promise.resolve();
  const listeners = new Set<(load: GuideLoad) => void>();
  const set = (next: GuideLoad) => {
    load = next;
    for (const listener of [...listeners]) listener(next);
  };

  /** The model that is open, for reload(). */
  let open: PartsFile | null = null;
  const loadFor = (parts: PartsFile) => {
    open = parts;
    fetching?.abort();
    const abort = new AbortController();
    fetching = abort;
    set({ state: 'loading' });
    done = (async () => {
      let next: GuideLoad;
      try {
        const answer = await store.load(parts.id, abort.signal);
        if (abort.signal.aborted) return;
        if (answer.state === 'ok') next = { state: 'checked', ...readGuide(answer.value, parts), ...(answer.draft ? { draft: answer.draft } : {}) };
        else next = answer;
      } catch (error) {
        if (abort.signal.aborted) return; // another model was opened meanwhile; its own load is the one that counts
        next = { state: 'unreadable', why: `The step-by-step instructions could not be used (${(error as Error).message}).` };
      }
      engine.steps.setPlan(next.state === 'checked' ? next.plan : null);
      set(next);
    })();
  };
  const stop = engine.on('loaded', ({ parts }) => loadFor(parts));

  return {
    ready: () => done,
    reload() {
      if (open) loadFor(open);
      return done;
    },
    current: () => load,
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      stop();
      fetching?.abort();
      listeners.clear();
    },
  };
}
