/**
 * Is this file a finished guide? Read by whatever places a guide beside a model, and by the
 * deploy guard. A hand-written guide (which has no review notes) passes, as it does today.
 * Pure: it looks only at the value it is given.
 */

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Plain sentences, one per reason the file must not be published. Empty for a hand-written guide and for a finished one. */
export function reviewOpen(guide: unknown): string[] {
  const out: string[] = [];
  if (!isObj(guide)) return ['This file is not a guide.'];
  if (guide.kind !== undefined || guide.draftV !== undefined) return ['This file is a draft, not a finished guide.'];
  const review = guide._review;
  if (review !== undefined) {
    const open = isObj(review) && typeof review.open === 'number' ? review.open : NaN;
    const state = isObj(review) ? review.state : undefined;
    if (state !== 'ready' || !(open === 0)) {
      const count = Number.isFinite(open) && open > 0 ? open : null;
      out.push(count === null ? 'These instructions were saved before they were finished.' : `These instructions were saved with ${count} ${count === 1 ? 'thing' : 'things'} still open.`);
    }
  }
  if (Array.isArray(guide.steps)) {
    guide.steps.forEach((step, index) => {
      const note = isObj(step) ? step._review : undefined;
      if (!isObj(note)) return;
      if ((note.from === 'suggested' || note.from === 'read') && note.confirmed !== true) {
        out.push(note.from === 'suggested' ? `Step ${index + 1} was suggested by the tool and never confirmed.` : `Step ${index + 1} was read from text by the tool and never confirmed.`);
      }
    });
  }
  return out;
}
