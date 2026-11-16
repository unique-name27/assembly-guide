/**
 * Test only: an author who presses things at random. Every action it gives is one the page
 * could send: an answer to an open question, or a control of a row, a step or the whole guide.
 * The same seed always gives the same actions.
 */
import { kindIndex, type Kind } from '../ingest/kinds';
import type { Piece } from '../schema/guide';
import type { PartsFile } from '../schema/parts';
import type { DraftFile } from './draft';
import { openQuestions } from './questions';
import type { DraftAction } from './reduce';
import { freePieces, viewOf } from './view';

/** A small repeatable random number generator (mulberry32). */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomAction(draft: DraftFile, model: { parts: PartsFile; kinds: readonly Kind[] }, random: () => number): DraftAction {
  const { parts, kinds } = model;
  const pick = <T>(list: readonly T[]): T | undefined => list[Math.floor(random() * list.length)];
  const whole = (most: number): number => 1 + Math.floor(random() * most);
  const answers = openQuestions(draft, parts, kinds).flatMap((question) => question.answers.map((answer) => answer.action).filter((action): action is DraftAction => action !== undefined));
  if (answers.length > 0 && random() < 0.5) return pick(answers) ?? { type: 'fitted-ok' };

  const row = pick(draft.rows)?.key ?? 'none';
  const other = pick(draft.rows)?.key ?? 'none';
  const step = pick(draft.steps)?.id ?? 'none';
  const kind = pick(kinds.filter((each) => each.inside === null));
  const group = pick(kindIndex(kinds).groups);
  const view = viewOf(draft, parts, kinds);
  const rowNow = view.rows.get(row);
  const rowKind = rowNow?.use?.as === 'parts' ? view.index.byId.get(rowNow.use.kind) : kind;
  const somePieces = (): Piece[] => {
    if (!rowKind) return [];
    const free = freePieces(view, rowKind, row);
    const count = Math.min(free.length, whole(4));
    const start = Math.floor(random() * Math.max(1, free.length - count + 1));
    return free.slice(start, start + count).map((piece) => rowKind.pieces[piece] ?? '');
  };
  const sides = ['from', 'to'] as const;
  const units = ['Nm', 'cNm', 'in-lb', 'ft-lb', 'kgf-cm'] as const;
  const levels = ['warning', 'caution', 'note'] as const;
  const makers: (() => DraftAction)[] = [
    () => ({ type: 'yes', row }),
    () => ({ type: 'bind', row, kind: kind?.id ?? 'none', ...(random() < 0.3 ? { pn: 'model' as const } : {}) }),
    () => ({ type: 'bind-group', row, group: group?.id ?? 'none' }),
    () => ({ type: 'pieces', row, pieces: somePieces(), ...(random() < 0.3 ? { ordered: true, orderWords: 'Left to right.' } : {}) }),
    () => ({ type: 'use-all', row }),
    () => ({ type: 'rest-no-shape', row }),
    () => ({ type: 'set-qty', row, qty: whole(20) }),
    () => ({ type: 'pn', row, use: random() < 0.5 ? 'model' : 'file' }),
    () => ({ type: 'no-shape', row, qty: whole(3), ...(random() < 0.3 ? { unit: 'bag' } : {}) }),
    () => ({ type: 'out', row }),
    () => ({ type: 'put-back', row }),
    () => ({ type: 'name', row, name: random() < 0.2 ? 'done' : `Part ${whole(9)}` }),
    () => ({ type: 'found', row, found: random() < 0.5 ? '' : 'Bag C' }),
    () => ({ type: 'order-words-only', row }),
    () => ({ type: 'is-cable', row, value: random() < 0.5 }),
    () => ({ type: 'split-cables', row }),
    () => ({ type: 'cable-end', row, side: pick(sides) ?? 'from', on: random() < 0.2 ? null : random() < 0.2 && kind ? { part: kind.id, name: 'A part the cable plugs into' } : other, label: random() < 0.2 ? '' : 'J1' }),
    () => ({ type: 'split-by-holds', row }),
    () => ({ type: 'move-row', row, by: random() < 0.5 ? -1 : 1 }),
    () => ({ type: 'row-to-step', row, step: random() < 0.2 ? 'fitted' : random() < 0.2 ? 'new-after' : step }),
    () => ({ type: 'add-row', step: random() < 0.2 ? 'fitted' : step, name: pick(['Heatsink', 'Lid', 'Washer', '123', 'Mystery part']) ?? 'Lid' }),
    () => ({ type: 'move-step', step, by: random() < 0.5 ? -1 : 1 }),
    () => ({ type: 'step-to', step, position: whole(Math.max(1, draft.steps.length)) }),
    () => ({ type: 'join-step', step }),
    () => ({ type: 'add-step', after: random() < 0.3 ? null : step }),
    () => ({ type: 'remove-step', step }),
    () => ({ type: 'confirm-step', step, value: random() < 0.8 }),
    () => ({ type: 'step-words', step, field: pick(['title', 'text', 'way', 'section'] as const) ?? 'title', value: pick(['Fit it', '', '12', 'done', 'Push it in until it clicks.']) ?? '' }),
    () => ({ type: 'title-from-part', step }),
    () => ({ type: 'step-list', step, list: 'checks', values: ['It sits flat.'] }),
    () => ({ type: 'step-list', step, list: 'tools', values: random() < 0.5 ? [] : ['Torx T30 screwdriver', 'Spudger'] }),
    () => ({ type: 'step-list', step, list: 'before', values: Object.keys(draft.callouts).slice(0, whole(3)) }),
    () => ({ type: 'step-at', step, rows: random() < 0.3 ? [] : [other] }),
    () => ({ type: 'torque', step, index: Math.floor(random() * 3), value: random() < 0.3 ? null : { value: random() < 0.1 ? 0 : 1.2, unit: pick(units) ?? 'Nm', row: random() < 0.5 ? null : other } }),
    () => ({ type: 'callout', key: random() < 0.5 ? (pick(Object.keys(draft.callouts)) ?? 'new') : 'new', level: pick(levels) ?? 'note', text: random() < 0.1 ? '' : 'Mind your fingers.' }),
    () => ({ type: 'callout-place', key: pick(Object.keys(draft.callouts)) ?? 'none', step }),
    () => ({ type: 'tool-note', key: pick(Object.keys(draft.tools)) ?? 'none', note: random() < 0.3 ? '' : 'Keep it clean.' }),
    () => ({ type: 'answer', code: 'NOTE_CHECK', about: `n:${Math.floor(random() * 5)}` }),
    () => ({ type: 'fitted-ok' }),
    () => ({ type: 'rest-fitted' }),
    () => ({ type: 'add-fitted', kind: kind?.id ?? 'none', name: 'Something that arrives fitted' }),
    () => ({ type: 'alias', row, remember: random() < 0.7 }),
    () => ({ type: 'drop-alias', said: pick(draft.aliases)?.said ?? 'none' }),
    () => ({ type: 'about', ...(random() < 0.5 ? { title: random() < 0.2 ? '' : 'A server' } : {}), ...(random() < 0.3 ? { minutes: random() < 0.3 ? null : 40 } : {}), ...(random() < 0.3 ? { people: 2 } : {}) }),
    () => ({ type: 'put-back-file', about: random() < 0.3 ? 'guide' : random() < 0.5 ? row : step, field: pick(['title', 'name', 'text', 'pn', 'tools', 'before', 'torque', 'checks', 'minutes']) ?? 'title' }),
  ];
  return (pick(makers) ?? makers[0] ?? (() => ({ type: 'fitted-ok' }) as DraftAction))();
}
