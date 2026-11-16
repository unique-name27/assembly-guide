/**
 * Reads and writes the address of a guide. Links look like `#/g/<guideId>`, with `?s=<step>`
 * after it for a step: a number counted from 1 (what the page writes), a step's own name
 * (`?s=fit-memory`, which survives a step being added before it), or `done` for the finished card.
 * `#/g/<guideId>/write` is the same guide in "Write the steps"; anything after it is ignored.
 */
export const DEFAULT_GUIDE = 'standin-4u';

/** Which step a link points at, exactly as written. Whether the guide has such a step is decided later (see player/reduce.ts). */
export type StepRef = { kind: 'number'; n: number } | { kind: 'id'; id: string } | { kind: 'done' };

export function guideIdFromHash(hash: string): string {
  const segment = /^#\/g\/([^/?#]+)/.exec(hash)?.[1];
  if (!segment) return DEFAULT_GUIDE;
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** The guide and the step a link names. `step` is null when the link names none: the guide then opens in "Look around". */
/** `write` is there (and true) only for an address that names "Write the steps"; for every other address the answer has just the guide and the step, as before. */
export function parseRoute(hash: string): { guideId: string; step: StepRef | null; write?: true } {
  const guideId = guideIdFromHash(hash);
  // "Write the steps" names no step: a "?s=" after "/write" is ignored.
  if (/^#\/g\/[^/?#]+\/write(?:[/?#]|$)/.test(hash)) return { guideId, step: null, write: true };
  const found = parseStep(hash);
  return { guideId, step: found };
}

function parseStep(hash: string): StepRef | null {
  const mark = hash.indexOf('?');
  if (mark < 0 || !/^#\/g\//.test(hash)) return null;
  let written: string | null = null;
  try {
    written = new URLSearchParams(hash.slice(mark + 1)).get('s');
  } catch {
    written = null;
  }
  const text = written?.trim() ?? '';
  if (text === '') return null;
  if (/^\d{1,9}$/.test(text)) return { kind: 'number', n: Number(text) };
  if (text === 'done') return { kind: 'done' };
  return { kind: 'id', id: text };
}

/** The address of a guide in "Write the steps": "#/g/standin-4u/write". */
export function writeHash(guideId: string): string {
  return `#/g/${encodeURIComponent(guideId)}/write`;
}

/** The address of a guide, or of one step of it: "#/g/standin-4u?s=7". `step` counts from 1. */
export function routeHash(guideId: string, step: number | 'done' | null): string {
  const base = `#/g/${encodeURIComponent(guideId)}`;
  return step === null ? base : `${base}?s=${step === 'done' ? 'done' : Math.round(step)}`;
}

/**
 * Whether a change of address means a guide has to be opened. The address also changes for
 * reasons that keep the same guide (the step number), and those must not load it again. A guide
 * that failed to open is tried again, so fixing the link or the connection and going back works.
 */
export function needsOpening(nextId: string, currentId: string, status: 'loading' | 'ready' | 'error'): boolean {
  return nextId !== currentId || status === 'error';
}
