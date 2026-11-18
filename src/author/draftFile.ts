/**
 * A draft and a finished guide as files: the text that is saved, and what is made of a file that
 * is opened. Nothing here touches the network or the disk: the page hands the text to the browser.
 *
 * A draft file holds the wording of the author's instructions. It is never a guide: it has `kind`
 * and no `v`, so the viewer, the guide check and the deploy guard each refuse it.
 */
import { checkGuide, rebindMarks } from '../guide/check';
import type { GuideFile } from '../schema/guide';
import type { PartsFile } from '../schema/parts';
import { kindsOf } from '../ingest/kinds';
import { buildGuide } from './build';
import { DRAFT_KIND, DRAFT_VERSION, type DraftFile } from './draft';
import { draftFault } from './draftShape';
import { draftFromGuide, recheckModel } from './fromGuide';
import { isReady, worthChecking } from './questions';
import { reduceDraft } from './reduce';

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string';

/**
 * A value with the keys of every object in alphabetical order, so the same draft is always the
 * same text. Three things keep the order they have, because it becomes the order of the finished
 * guide: the table of tools, the table of warnings (`keepOrder`), and everything under `carry`
 * (the fields of a guide opened for editing, which go back into it exactly as they were).
 */
function ordered(value: unknown, keepOrder = false): unknown {
  if (Array.isArray(value)) return value.map((each) => ordered(each));
  if (!isObj(value)) return value;
  const out: Obj = {};
  for (const key of keepOrder ? Object.keys(value) : Object.keys(value).sort()) out[key] = key === 'carry' ? value[key] : ordered(value[key]);
  return out;
}

/** The whole draft: its own fields in alphabetical order, the two tables in the order they were made. */
function orderedDraft(draft: DraftFile): unknown {
  const out = ordered(draft) as Obj;
  out.tools = ordered(draft.tools, true);
  out.callouts = ordered(draft.callouts, true);
  return out;
}

/** The text of a draft file. Stable: the same draft gives the same text. */
export function draftText(draft: DraftFile): string {
  return `${JSON.stringify(orderedDraft(draft), null, 1)}\n`;
}

/** The text of a finished guide file: as a hand-written guide is laid out. */
export function guideText(guide: GuideFile): string {
  return `${JSON.stringify(guide, null, 2)}\n`;
}

/** "standin-4u.draft.json", "standin-4u.guide.2026-11-14.json". */
export function fileNameFor(what: 'draft' | 'guide', guideId: string, today: string): string {
  const safe = guideId.replace(/[^A-Za-z0-9._-]+/g, '-') || 'guide';
  return what === 'draft' ? `${safe}.draft.json` : `${safe}.guide.${today.slice(0, 10)}.json`;
}

const NOT_OURS = 'This is not a draft or a guide made by this page.';
const DAMAGED = 'This draft file is damaged, so it cannot be opened';

/**
 * A trial run of everything the page does with a draft, before the page is given it: what is still
 * open, whether it is ready, the preview and the finished guide, "Worth checking", the text it is
 * saved as, and one change. A draft whose parts are each of the right kind can still be one that
 * does not hold together (a hand-edited file); if any of this throws, the draft is not whole.
 * A draft made for an earlier conversion of the model is tried as the page would open it: with its
 * rows checked against the model as it is now.
 */
export function draftRuns(draft: DraftFile, parts: PartsFile): boolean {
  try {
    const kinds = kindsOf(parts);
    const tried = draft.for.sha256 !== parts.source.sha256 ? recheckModel(draft, parts).draft : draft;
    // (isReady asks every open question first.)
    isReady(tried, parts, kinds);
    buildGuide(tried, parts, 'preview');
    buildGuide(tried, parts, 'final');
    worthChecking(tried, parts, kinds);
    draftText(tried);
    const first = tried.rows[0];
    if (first) reduceDraft(tried, { type: 'name', row: first.key, name: first.name || 'A name' }, { parts, kinds });
    reduceDraft(tried, { type: 'about', title: tried.title }, { parts, kinds });
    return true;
  } catch {
    return false;
  }
}

/**
 * What a file that was opened is: a draft to carry on with, or a finished guide (which opens with
 * every row done). Anything else gives plain sentences, and never an error thrown. A draft that is
 * given back has been looked at all the way down (draftShape.ts) and tried out (draftRuns): no
 * later function throws on it.
 */
export function readDraftFile(value: unknown, parts: PartsFile, seed: { id: string; now: string } = { id: `guide-${parts.id}`, now: '' }): { ok: true; draft: DraftFile; was: 'draft' | 'guide' } | { ok: false; problems: string[] } {
  try {
    if (!isObj(value)) return { ok: false, problems: [NOT_OURS] };
    if (value.kind === DRAFT_KIND || value.draftV !== undefined) {
      if (value.kind !== DRAFT_KIND || typeof value.draftV !== 'number') return { ok: false, problems: [NOT_OURS] };
      if (value.draftV > DRAFT_VERSION) return { ok: false, problems: ['This draft was made by a newer version of this page.'] };
      const fault = draftFault(value);
      if (fault !== '') return { ok: false, problems: [`${DAMAGED}: ${fault}.`] };
      const made = value.for as { guideId: string };
      if (made.guideId !== parts.id) return { ok: false, problems: [`This draft is for "${made.guideId}". This model is "${parts.id}". Open that model first.`] };
      // Judged whole before it is handed on: whoever asked may store it.
      if (!draftRuns(value as unknown as DraftFile, parts)) return { ok: false, problems: [`${DAMAGED}: its parts do not fit together.`] };
      return { ok: true, draft: value as unknown as DraftFile, was: 'draft' };
    }
    if (value.v !== undefined && Array.isArray(value.steps) && isObj(value.bindings)) {
      if (isText(value.id) && value.id !== parts.id) return { ok: false, problems: [`This guide is for "${value.id}". This model is "${parts.id}". Open that model first.`] };
      const failures = checkGuide(value, parts).filter((problem) => problem.level === 'fail');
      // Written for another conversion: which rows still fit is only known by comparing the two models.
      if (failures[0]?.code === 'BUILT_FOR_OTHER') return { ok: false, problems: [STALE_GUIDE] };
      // A copy written by guide:rebind whose notes were changed by hand: what is still open cannot be told.
      if (failures.some((problem) => problem.code === 'REBIND_DAMAGED')) return { ok: false, problems: [REBIND_DAMAGED_GUIDE] };
      // A copy written by guide:rebind: it opens with the rows it marked open again (each binding's own mark, with its reasons),
      // and everything else as it was.
      if (failures.length === 1 && failures[0]?.code === 'REBIND_OPEN') {
        const marks = rebindMarks(value);
        if (!marks.consistent) return { ok: false, problems: [REBIND_DAMAGED_GUIDE] };
        const opened = recheckModel(draftFromGuide(value as unknown as GuideFile, parts, seed), parts, marks.bindings).draft;
        if (!draftRuns(opened, parts)) return { ok: false, problems: ['This guide file cannot be opened here: its parts do not fit together.'] };
        return { ok: true, draft: opened, was: 'guide' };
      }
      if (failures.length > 0) return { ok: false, problems: ['This guide file cannot be opened here, because it does not pass the check a guide must pass:', ...failures.slice(0, 5).map((problem) => problem.message)] };
      const opened = draftFromGuide(value as unknown as GuideFile, parts, seed);
      if (!draftRuns(opened, parts)) return { ok: false, problems: ['This guide file cannot be opened here: its parts do not fit together.'] };
      return { ok: true, draft: opened, was: 'guide' };
    }
    return { ok: false, problems: [NOT_OURS] };
  } catch {
    return { ok: false, problems: [`${DAMAGED}.`] };
  }
}

/** Why a finished guide written for another conversion of the model does not open here as it is. */
export const STALE_GUIDE =
  'This guide was written for another conversion of this model (the CAD file has changed since), so it cannot be opened as it is: a row could point at the wrong part. Run "npm run guide:rebind -- <this guide.json> --to <the model folder> --from <the old model folder> --write <new file>", then open the file it writes: the rows that changed are open again, and every word is kept.';

/** Why a copy written by guide:rebind does not open when its notes were changed by hand. */
export const REBIND_DAMAGED_GUIDE =
  'This guide file cannot be opened here, because the notes guide:rebind left in it do not agree with each other (one was deleted or changed by hand): run "npm run guide:rebind" again with --write to make a fresh copy, and open that.';

/** The sentence the page shows when a finished guide was opened. */
export const OPENED_GUIDE = 'This is a finished guide. It opens here with every row done, so you can change it.';
