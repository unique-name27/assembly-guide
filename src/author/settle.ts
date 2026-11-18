/**
 * What the tool itself may settle after every change, and nothing more:
 *
 *   - a row the matcher is sure of gets its kind of part (an exact number, an exact CAD name, a
 *     name the author remembered, or a name with its backing);
 *   - a row whose kind is known gets its parts when there is no choice to make, or an OFFER (not
 *     yet pressed) when the model says which ones hold down a part of the same step;
 *   - a cable end or a "goes on" that names exactly one row of the draft, word for word, is tied
 *     to that row;
 *   - `by` says who settled each row, and is null while anything about it is open.
 *
 * It never changes a choice the author made, and it gives back the same row and step objects
 * wherever nothing changed, so that undo keeps sharing them.
 */
import { offerIn } from '../ingest/clusters';
import { seenOf } from '../ingest/kinds';
import { DETERMINERS, NUMBER_WORDS } from '../ingest/lexicon';
import { matchLine, type Match } from '../ingest/match';
import { nameWords } from '../ingest/names';
import { pnKey, sameSpelling } from '../ingest/partNumber';
import type { DraftFile, DraftRow, DraftStep, RowUse } from './draft';
import { rowQuestions } from './questions';
import { freePieces, makeView, piecesParts, type Context, type View } from './view';
import { whereOf } from './where';

const sameMatch = (a: Match, b: Match): boolean => JSON.stringify(a) === JSON.stringify(b);
const samePieces = (a: readonly unknown[], b: readonly unknown[]): boolean => JSON.stringify(a) === JSON.stringify(b);
const SKIP = new Set([...DETERMINERS, ...Object.keys(NUMBER_WORDS)]);

/** The words a row is looked up by when a cable end or a "goes on" names it: its name without "the", "both", "two". */
export function lookupKey(text: string): string {
  return nameWords(text)
    .filter((word) => !SKIP.has(word))
    .join(' ');
}

/** The match of a row against the model as the draft stands. */
export function matchRow(row: DraftRow, view: View): Match {
  const said = <T>(value: T | undefined | null) => (value === undefined || value === null ? undefined : { value, at: { place: '', text: '' }, rule: '' });
  const line = view.lines.get(row.key);
  return matchLine({ pn: said(row.said.pn), name: said(row.said.name ?? (row.name || undefined)), cadName: line?.cadName, qty: said(row.want) }, view.kinds, view.draft.aliases, (kind) => freePieces(view, kind, row.key).length);
}

/** The use a row gets when it is bound to a kind or a sub-assembly and nothing is chosen yet. */
export function useFor(kind: string, how: Extract<RowUse, { as: 'parts' }>['how'], score: number | undefined, view: View): Extract<RowUse, { as: 'parts' }> {
  if (kind.startsWith('g:')) {
    const group = kind.slice(2);
    return { as: 'parts', kind, pieces: [group], how, which: 'all', offered: false, seen: seenOf(view.parts, piecesParts([group], view.ids)) };
  }
  return { as: 'parts', kind, pieces: [], how, ...(score !== undefined && how === 'name' ? { score } : {}), which: 'all', offered: false, seen: [] };
}

/**
 * The row's part number in the model's own spelling, when the two differ in upper and lower case,
 * spaces and dashes alone ("ms 0304 zn" is MS-0304-ZN). The number is still the file's: only how
 * it is written changes. Anything more (a revision, a label in front) is not a way of writing: the
 * row keeps the number as the file wrote it, and "Worth checking" says so (questions.ts).
 */
export function modelSpelling(row: DraftRow, kind: string, view: View): Partial<DraftRow> {
  const pn = view.index.byId.get(kind)?.pn;
  return pn && row.pn !== null && row.pn !== pn && sameSpelling(row.pn, pn) ? { pn } : {};
}

export interface SettleOptions {
  /** Match again every row that has no part yet and that the author has not touched (a new draft, a remembered name added or dropped). */
  rematch?: boolean;
}

export interface Settled {
  draft: DraftFile;
  /** Rows whose offer was withdrawn because their parts were taken. */
  withdrawn: string[];
}

export function settleAll(draft: DraftFile, context: Context, options: SettleOptions = {}): Settled {
  let work = draft;
  const withdrawn: string[] = [];

  // 1. What each row is.
  {
    const view = makeView(work, context);
    let changed = false;
    const rows = work.rows.map((row) => {
      if (row.use !== null || row.edited.includes('use')) return row;
      let next = row;
      if (options.rematch) {
        const match = matchRow(row, view);
        if (!sameMatch(match, row.match)) next = { ...next, match };
      }
      const first = next.match.candidates[0];
      if (next.match.band === 'sure' && first && first.how !== 'pn-near' && !(work.reopened ?? []).includes(row.key)) {
        next = { ...next, ...modelSpelling(next, first.kind, view), use: useFor(first.kind, first.how, first.score ?? undefined, view) };
      }
      if (next !== row) changed = true;
      return next;
    });
    if (changed) work = { ...work, rows };
  }

  // 2. Which ones: until nothing moves (a row that takes its parts can leave another with no choice to make).
  for (let pass = 0; pass < 8; pass++) {
    const view = makeView(work, context);
    let changed = false;
    const rows = work.rows.map((row) => {
      const use = row.use;
      if (use?.as !== 'parts' || use.kind.startsWith('g:') || !(use.pieces.length === 0 || use.offered)) return row;
      const offer = offerIn(row, view);
      const pieces = offer.state === 'ask' ? [] : offer.pieces;
      const offered = offer.state === 'offer';
      const which = offer.state === 'ask' ? use.which : offer.which;
      if (samePieces(pieces, use.pieces) && offered === use.offered && which === use.which) return row;
      if (use.offered && !offered && pieces.length === 0) withdrawn.push(row.key);
      changed = true;
      return { ...row, use: { ...use, pieces, offered, which, seen: pieces.length > 0 ? seenOf(view.parts, piecesParts(pieces, view.ids)) : [] } };
    });
    if (!changed) break;
    work = { ...work, rows };
  }

  // 3. Cable ends and "goes on" that name exactly one row of the draft.
  {
    const view = makeView(work, context);
    const byName = new Map<string, string[]>();
    const note = (key: string, row: string) => {
      if (key === '') return;
      const list = byName.get(key);
      if (list) list.push(row);
      else byName.set(key, [row]);
    };
    for (const row of work.rows) {
      if (row.use?.as === 'out') continue;
      note(lookupKey(row.name), row.key);
      if (row.pn) note(`#${pnKey(row.pn)}`, row.key);
    }
    const find = (text: string, except: string | null): string | null => {
      if (text.trim() === '') return null;
      const hits = [...(byName.get(lookupKey(text)) ?? []), ...(byName.get(`#${pnKey(text)}`) ?? [])].filter((key, at, all) => key !== except && all.indexOf(key) === at);
      return hits.length === 1 ? (hits[0] ?? null) : null;
    };
    let changed = false;
    const rows = work.rows.map((row) => {
      if (row.cable === null) return row;
      const cable = view.lines.get(row.key)?.cable;
      if (!cable) return row;
      let next = row.cable;
      for (const side of ['from', 'to'] as const) {
        if (next[side].row !== null || row.edited.includes(`cable.${side}`)) continue;
        const hit = find((side === 'from' ? cable.fromPart?.value : cable.toPart?.value) ?? '', row.key);
        if (hit !== null) next = { ...next, [side]: { ...next[side], row: hit } };
      }
      if (next === row.cable) return row;
      changed = true;
      return { ...row, cable: next };
    });
    if (changed) work = { ...work, rows };
    let stepsChanged = false;
    const steps = work.steps.map((step: DraftStep) => {
      if (step.at.length > 0 || step.edited.includes('at') || step.from === null) return step;
      const goesOn = view.fileSteps.get(step.from)?.goesOn?.value;
      if (!goesOn) return step;
      const live = step.rows.map((key) => view.rows.get(key)).filter((row) => row !== undefined && row.use?.as !== 'out');
      if (live.length === 0 || !live.every((row) => row?.use?.as === 'noShape')) return step;
      const hit = find(goesOn, null);
      if (hit === null) return step;
      stepsChanged = true;
      return { ...step, at: [hit] };
    });
    if (stepsChanged) work = { ...work, steps };
  }

  // 4. Who settled each row.
  {
    const view = makeView(work, context);
    let changed = false;
    const rows = work.rows.map((row) => {
      const open = row.use === null || (row.use.as === 'parts' && (row.use.pieces.length === 0 || row.use.offered)) || rowQuestions(row, view).length > 0;
      const by: DraftRow['by'] = open ? null : row.edited.length > 0 ? 'author' : 'tool';
      if (by === row.by) return row;
      changed = true;
      return { ...row, by };
    });
    if (changed) work = { ...work, rows };
    const still = (work.reopened ?? []).filter((key) => rows.find((row) => row.key === key)?.by === null);
    if (work.reopened && still.length !== work.reopened.length) {
      const { reopened: _gone, ...rest } = work;
      work = still.length > 0 ? { ...rest, reopened: still } : rest;
    }
  }

  // 5. Where each bound row's parts are (where.ts), for when the model is converted again.
  {
    const view = makeView(work, context);
    let changed = false;
    const rows = work.rows.map((row) => {
      const use = row.use;
      if (use?.as !== 'parts') return row;
      const where = use.pieces.length > 0 ? whereOf(view.parts, piecesParts(use.pieces, view.ids)) : '';
      if ((use.where ?? '') === where) return row;
      changed = true;
      const { where: _old, ...rest } = use;
      return { ...row, use: where === '' ? rest : { ...rest, where } };
    });
    if (changed) work = { ...work, rows };
  }
  return { draft: work, withdrawn };
}

/** The draft with everything the tool may settle, settled. */
export function settle(draft: DraftFile, context: Context, options: SettleOptions = {}): DraftFile {
  return settleAll(draft, context, options).draft;
}
