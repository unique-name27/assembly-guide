/**
 * What the player remembers: the place in a guide and its ticked boxes (in this browser, so a
 * later visit can continue), the warnings confirmed during this visit (in this tab only, so a
 * phone that scans a step's code is asked again), and three page settings. A browser that refuses
 * storage (a private window, a locked-down profile) gets the same behaviour for as long as the
 * page is open, and no error: everything falls back to memory.
 */
import type { GuidePlan } from '../guide/compile';

/** The little of the browser's storage that is used. */
export interface KeyValue {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * Wraps a storage that may refuse (or not exist): whatever cannot be written there is kept in
 * memory instead, and read back from there. `open` is called each time, because merely touching
 * `window.localStorage` can throw.
 */
export function safeStorage(open: () => KeyValue | null | undefined): KeyValue {
  const memory = new Map<string, string | null>();
  const real = (): KeyValue | null => {
    try {
      return open() ?? null;
    } catch {
      return null;
    }
  };
  return {
    getItem(key) {
      if (memory.has(key)) return memory.get(key) ?? null;
      try {
        return real()?.getItem(key) ?? null;
      } catch {
        return null;
      }
    },
    setItem(key, value) {
      try {
        const store = real();
        if (store) {
          store.setItem(key, value);
          memory.delete(key);
          return;
        }
      } catch {
        // Refused: kept in memory below.
      }
      memory.set(key, value);
    },
    removeItem(key) {
      try {
        real()?.removeItem(key);
        memory.delete(key);
      } catch {
        memory.set(key, null); // it could not be removed there, so it is hidden from here on
      }
    },
  };
}

/** What is kept per guide. `stepId` is "done" for the finished card and empty when only tick boxes were saved. */
export interface SavedProgress {
  v: 1;
  stepId: string;
  /** The step's number when it was saved, counted from 0; -1 when there is no place. */
  n: number;
  /** The model the place was saved against (`PartsFile.source.sha256`). */
  sha256: string;
  checks: Record<string, boolean[]>;
  /** When it was saved, milliseconds since 1970. Information only. */
  at: number;
}

export type ResumePoint =
  /** The place was found (by the step's own name, so a reordered guide resumes at the right step). `n` counts from 0; the number of steps means finished. */
  | { state: 'found'; n: number; stepId: string; modelChanged: boolean }
  /** A place was saved, but its step is no longer in the guide. */
  | { state: 'lost'; modelChanged: boolean };

export interface ProgressStore {
  read(guideId: string): SavedProgress | null;
  /** Saves the place: step `place` counted from 0, or the number of steps for "finished". */
  savePlace(guideId: string, plan: GuidePlan, model: string, place: number, now?: number): void;
  /** Where to continue, or null when nothing was saved for this guide. */
  resume(guideId: string, plan: GuidePlan, model: string): ResumePoint | null;
  /** The tick boxes of one step, `count` of them (false where nothing was saved). */
  checks(guideId: string, stepId: string, count: number): boolean[];
  setCheck(guideId: string, model: string, stepId: string, index: number, value: boolean, now?: number): void;
  clear(guideId: string): void;
}

const PROGRESS_KEY = 'ag-progress:';
export const DONE_ID = 'done';

function usable(value: unknown): SavedProgress | null {
  if (typeof value !== 'object' || value === null) return null;
  const saved = value as Partial<SavedProgress>;
  if (saved.v !== 1 || typeof saved.stepId !== 'string' || typeof saved.n !== 'number' || typeof saved.sha256 !== 'string') return null;
  const checks: Record<string, boolean[]> = {};
  if (typeof saved.checks === 'object' && saved.checks !== null) {
    for (const [stepId, boxes] of Object.entries(saved.checks)) if (Array.isArray(boxes)) checks[stepId] = boxes.map((box) => box === true);
  }
  return { v: 1, stepId: saved.stepId, n: saved.n, sha256: saved.sha256, checks, at: typeof saved.at === 'number' ? saved.at : 0 };
}

export function createProgressStore(storage: KeyValue): ProgressStore {
  const read = (guideId: string): SavedProgress | null => {
    const text = storage.getItem(PROGRESS_KEY + guideId);
    if (!text) return null;
    try {
      return usable(JSON.parse(text));
    } catch {
      return null;
    }
  };
  const write = (guideId: string, saved: SavedProgress) => storage.setItem(PROGRESS_KEY + guideId, JSON.stringify(saved));
  return {
    read,
    savePlace(guideId, plan, model, place, now = Date.now()) {
      const n = Math.min(plan.steps.length, Math.max(0, Math.round(place)));
      write(guideId, { v: 1, stepId: plan.steps[n]?.id ?? DONE_ID, n, sha256: model, checks: read(guideId)?.checks ?? {}, at: now });
    },
    resume(guideId, plan, model) {
      const saved = read(guideId);
      if (!saved || saved.stepId === '') return null;
      const modelChanged = saved.sha256 !== model;
      if (saved.stepId === DONE_ID) return { state: 'found', n: plan.steps.length, stepId: DONE_ID, modelChanged };
      const at = plan.steps.findIndex((step) => step.id === saved.stepId);
      return at >= 0 ? { state: 'found', n: at, stepId: saved.stepId, modelChanged } : { state: 'lost', modelChanged };
    },
    checks(guideId, stepId, count) {
      const saved = read(guideId)?.checks[stepId] ?? [];
      return Array.from({ length: count }, (_, index) => saved[index] === true);
    },
    setCheck(guideId, model, stepId, index, value, now = Date.now()) {
      const saved = read(guideId) ?? { v: 1 as const, stepId: '', n: -1, sha256: model, checks: {}, at: now };
      const boxes = [...(saved.checks[stepId] ?? [])];
      while (boxes.length <= index) boxes.push(false);
      boxes[index] = value;
      write(guideId, { ...saved, checks: { ...saved.checks, [stepId]: boxes }, at: now });
    },
    clear(guideId) {
      storage.removeItem(PROGRESS_KEY + guideId);
    },
  };
}

/** The warnings confirmed during this visit, per guide. */
export interface AckStore {
  read(guideId: string): string[];
  write(guideId: string, keys: Iterable<string>): void;
}

const ACK_KEY = 'ag-acks:';

export function createAckStore(storage: KeyValue): AckStore {
  return {
    read(guideId) {
      try {
        const value: unknown = JSON.parse(storage.getItem(ACK_KEY + guideId) ?? '[]');
        return Array.isArray(value) ? value.filter((key): key is string => typeof key === 'string') : [];
      } catch {
        return [];
      }
    },
    write(guideId, keys) {
      storage.setItem(ACK_KEY + guideId, JSON.stringify([...new Set(keys)]));
    },
  };
}

/** The page's own settings: "Reduce motion" (off at first), "Sounds" (off at first) and "Single-key shortcuts" (on at first). */
export interface PageSettings {
  reduceMotion(): boolean;
  setReduceMotion(on: boolean): void;
  sounds(): boolean;
  setSounds(on: boolean): void;
  singleKeys(): boolean;
  setSingleKeys(on: boolean): void;
}

const MOTION_KEY = 'ag-reduce-motion';
const SOUNDS_KEY = 'ag-sounds';
const KEYS_KEY = 'ag-single-keys';

export function createPageSettings(storage: KeyValue): PageSettings {
  return {
    reduceMotion: () => storage.getItem(MOTION_KEY) === '1',
    setReduceMotion: (on) => storage.setItem(MOTION_KEY, on ? '1' : '0'),
    sounds: () => storage.getItem(SOUNDS_KEY) === '1',
    setSounds: (on) => storage.setItem(SOUNDS_KEY, on ? '1' : '0'),
    singleKeys: () => storage.getItem(KEYS_KEY) !== '0',
    setSingleKeys: (on) => storage.setItem(KEYS_KEY, on ? '1' : '0'),
  };
}

/** The browser's own stores, wrapped so that a refusal is never an error. */
export const browserLocal = (): KeyValue => safeStorage(() => (typeof window === 'undefined' ? null : window.localStorage));
export const browserSession = (): KeyValue => safeStorage(() => (typeof window === 'undefined' ? null : window.sessionStorage));
