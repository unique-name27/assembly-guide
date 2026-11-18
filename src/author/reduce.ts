/**
 * Every change an author can make to a draft, as one pure function.
 *
 * `reduceDraft` never changes the draft it is given. It gives back a new draft that shares every
 * row and step it did not touch with the old one, so that undo is simply the draft before and
 * two hundred undo steps cost two hundred changed rows, not two hundred drafts.
 *
 * An action that cannot apply (a row that is not there, a quantity that is not a whole number)
 * changes nothing and says so. Keys are made once: no action renames a binding key or a step id.
 */
import { kindIndex, seenOf, type Kind } from '../ingest/kinds';
import { nameWords } from '../ingest/names';
import { groupsOf } from '../ingest/clusters';
import { pnKey } from '../ingest/partNumber';
import { ownOf } from '../ingest/table';
import type { Callout, Piece, Torque } from '../schema/guide';
import type { PartsFile } from '../schema/parts';
import { calloutKeyFor, rowFromLine, sameWords, toolKeyFor, type DraftFile, type DraftRow, type DraftStep, type DraftTorque, type RowUse } from './draft';
import { askedAgain, countOf, torqueCodeOf } from './questions';
import { matchRow, modelSpelling, settleAll, useFor } from './settle';
import { bindingKeyFor, stepIdFor } from './slug';
import { freePieces, makeView, piecesParts, type View } from './view';
import { words } from './words';

export type DraftAction =
  /** Accepts the first candidate, or the tool's offer. */
  | { type: 'yes'; row: string }
  /** `pn`: also take the model's part number for the row, or keep the file's. */
  | { type: 'bind'; row: string; kind: string; pn?: 'model' | 'file' }
  | { type: 'bind-group'; row: string; group: string }
  | { type: 'pieces'; row: string; pieces: Piece[]; ordered?: boolean; orderWords?: string }
  | { type: 'use-all'; row: string }
  | { type: 'rest-no-shape'; row: string }
  | { type: 'set-qty'; row: string; qty: number }
  | { type: 'pn'; row: string; use: 'model' | 'file' }
  | { type: 'no-shape'; row: string; qty: number; unit?: string }
  | { type: 'out'; row: string }
  | { type: 'put-back'; row: string }
  | { type: 'name'; row: string; name: string }
  | { type: 'found'; row: string; found: string }
  | { type: 'order-words-only'; row: string }
  | { type: 'is-cable'; row: string; value: boolean }
  | { type: 'split-cables'; row: string }
  | { type: 'cable-end'; row: string; side: 'from' | 'to'; on: string | { part: string; name: string } | null; label: string }
  | { type: 'split-by-holds'; row: string }
  | { type: 'move-row'; row: string; by: -1 | 1 }
  | { type: 'row-to-step'; row: string; step: string | 'fitted' | 'new-after' }
  | { type: 'add-row'; step: string; name: string }
  | { type: 'move-step'; step: string; by: -1 | 1 }
  | { type: 'step-to'; step: string; position: number }
  | { type: 'join-step'; step: string }
  | { type: 'add-step'; after: string | null }
  | { type: 'remove-step'; step: string }
  | { type: 'confirm-step'; step: string; value: boolean }
  | { type: 'step-words'; step: string; field: 'title' | 'text' | 'way' | 'section'; value: string }
  | { type: 'title-from-part'; step: string }
  | { type: 'step-list'; step: string; list: 'tools' | 'checks' | 'before'; values: string[] }
  | { type: 'step-at'; step: string; rows: string[] }
  /** `about`: the torque question this answers (the id of its note), when the page knows it. A reading that is kept keeps its place in the file and its rule. */
  | { type: 'torque'; step: string; index: number; value: { value: number; unit: Torque['unit']; row: string | null; note?: string } | null; about?: string }
  | { type: 'callout'; key: string; level: Callout['level']; text: string }
  | { type: 'callout-place'; key: string; step: string }
  | { type: 'tool-note'; key: string; note: string }
  /** "Keep it as written", "I have seen this", "Remove the torque", "It is only mentioned". */
  | { type: 'answer'; code: string; about: string }
  | { type: 'fitted-ok' }
  | { type: 'rest-fitted' }
  | { type: 'add-fitted'; kind: string; name: string }
  | { type: 'alias'; row: string; remember: boolean }
  | { type: 'drop-alias'; said: string }
  | { type: 'about'; title?: string; minutes?: number | null; people?: number | null; intro?: string }
  /** "Put back what the file said": `about` is a row key, a step id or 'guide'. */
  | { type: 'put-back-file'; about: string; field: string };

export interface Reduced {
  draft: DraftFile;
  /** One sentence for the live region. */
  say: string;
  /** Row keys and step ids that changed. */
  changed: string[];
}

type PartsUse = Extract<RowUse, { as: 'parts' }>;
const UNITS: readonly string[] = ['Nm', 'cNm', 'in-lb', 'ft-lb', 'kgf-cm'];
const LEVELS: readonly string[] = ['warning', 'caution', 'note'];
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 100000;
const plus = (list: readonly string[], ...more: string[]): string[] => [...new Set([...list, ...more])];

/** The next key for a row that is not a line of the file. */
function nextRowKey(draft: DraftFile, taken: readonly string[] = []): string {
  let most = 0;
  for (const key of [...draft.rows.map((row) => row.key), ...taken]) {
    const found = /^a:(\d+)$/.exec(key);
    if (found) most = Math.max(most, Number(found[1]));
  }
  return `a:${most + 1}`;
}

const blankRow = (key: string, bindingKey: string, name: string): DraftRow => ({
  key,
  bindingKey,
  name,
  pn: null,
  pnFrom: null,
  found: null,
  said: {},
  want: null,
  match: { band: 'none', candidates: [], tie: false, question: 'ROW_NO_MATCH' },
  use: null,
  by: null,
  numbered: false,
  order: null,
  orderAnswered: false,
  from: null,
  cable: null,
  edited: [],
});

export function reduceDraft(draft: DraftFile, action: DraftAction, context: { parts: PartsFile; kinds: readonly Kind[] }): Reduced {
  const { parts, kinds } = context;
  const index = kindIndex(kinds);
  const nothing: Reduced = { draft, say: words.say.nothing(), changed: [] };
  // (An action that is not one, from a damaged file or the test hook, changes nothing.)
  if (typeof action !== 'object' || action === null) return nothing;
  const rowAt = (key: string): DraftRow | undefined => draft.rows.find((row) => row.key === key);
  const stepAt = (id: string): number => draft.steps.findIndex((step) => step.id === id);
  let view: View | null = null;
  const look = (): View => (view ??= makeView(draft, context));

  /** Ends the action: lets the tool settle what it may, and says what changed. */
  const finish = (next: DraftFile, say: string, options: { rematch?: boolean } = {}): Reduced => {
    const settled = settleAll(next, context, options);
    const out = settled.draft;
    const changed: string[] = [];
    const before = new Map(draft.rows.map((row) => [row.key, row]));
    for (const row of out.rows) if (before.get(row.key) !== row) changed.push(row.key);
    for (const row of draft.rows) if (!out.rows.some((each) => each.key === row.key)) changed.push(row.key);
    const stepsBefore = new Map(draft.steps.map((step) => [step.id, step]));
    for (const step of out.steps) if (stepsBefore.get(step.id) !== step) changed.push(step.id);
    for (const step of draft.steps) if (!out.steps.some((each) => each.id === step.id)) changed.push(step.id);
    const withdrawn = settled.withdrawn.map((key) => words.say.offerWithdrawn(out.rows.find((row) => row.key === key)?.name ?? '')).join('');
    return { draft: out, say: say + withdrawn, changed };
  };
  const setRow = (key: string, change: (row: DraftRow) => DraftRow, from: DraftFile = draft): DraftFile => ({ ...from, rows: from.rows.map((row) => (row.key === key ? change(row) : row)) });
  const setStep = (id: string, change: (step: DraftStep) => DraftStep, from: DraftFile = draft): DraftFile => ({ ...from, steps: from.steps.map((step) => (step.id === id ? change(step) : step)) });
  const whereWords = (rowKey: string, from: DraftFile): string => {
    const at = from.steps.findIndex((step) => step.rows.includes(rowKey));
    return at >= 0 ? `step ${at + 1}` : 'what arrives fitted';
  };
  /** Puts a new row straight after another one, in the same step or in the fitted list. */
  const insertAfter = (from: DraftFile, after: string, row: DraftRow): DraftFile => {
    const rows = [...from.rows];
    rows.splice(rows.findIndex((each) => each.key === after) + 1, 0, row);
    const put = (list: readonly string[]): string[] => {
      const at = list.indexOf(after);
      return at < 0 ? [...list] : [...list.slice(0, at + 1), row.key, ...list.slice(at + 1)];
    };
    return { ...from, rows, fitted: from.fitted.includes(after) ? put(from.fitted) : from.fitted, steps: from.steps.map((step) => (step.rows.includes(after) ? { ...step, rows: put(step.rows) } : step)) };
  };
  const stepIdOf = (rowKey: string, from: DraftFile): string | undefined => from.steps.find((step) => step.rows.includes(rowKey))?.id;
  const newKeyFor = (name: string, from: DraftFile, rowKey: string): string =>
    bindingKeyFor(name || 'part', new Set(from.rows.map((row) => row.bindingKey)), { ...(stepIdOf(rowKey, from) !== undefined ? { step: stepIdOf(rowKey, from) } : {}), fitted: from.fitted.includes(rowKey) });
  const kindOf = (row: DraftRow): Kind | undefined => (row.use?.as === 'parts' ? index.byId.get(row.use.kind) : undefined);
  const cadOf = (kindId: string): string => (kindId.startsWith('g:') ? (index.groups.find((group) => group.id === kindId)?.cad ?? 'a sub-assembly') : (index.byId.get(kindId)?.cad ?? 'a part with no name in the CAD file'));
  /** A part that can be bound to a row: one the model has, and never one inside a ready-built piece (the piece is taken whole). */
  const knownKind = (kindId: string): boolean => (kindId.startsWith('g:') ? index.groups.some((group) => group.id === kindId) : index.byId.has(kindId) && index.byId.get(kindId)?.inside == null);
  const freshOrder = (row: DraftRow): Pick<DraftRow, 'numbered' | 'orderAnswered'> => ({ numbered: false, orderAnswered: row.numbered ? false : row.orderAnswered });
  /** The row of the file a row split off `row` comes from: the row itself when it is one, else the row it was split off. */
  const splitOf = (row: DraftRow): { splitOf?: string } => {
    const from = row.splitOf ?? (row.key.startsWith('a:') ? undefined : row.key);
    return from !== undefined ? { splitOf: from } : {};
  };
  /** A row the author has given parts by hand: what it found before the model was converted again is no longer asked about. */
  const dropAgain = (row: DraftRow): DraftRow => {
    if (row.again === undefined) return row;
    const { again: _was, ...rest } = row;
    return rest;
  };
  const dropSeen = (row: DraftRow): DraftRow => {
    if (!row.carry?.binding) return row;
    const { _seen: _a, _review: _b, ...rest } = row.carry.binding;
    return { ...row, carry: { ...row.carry, binding: rest } };
  };

  switch (action.type) {
    case 'yes': {
      const row = rowAt(action.row);
      if (!row) return nothing;
      if (row.use === null) {
        const first = row.match.candidates[0];
        // "Yes" answers one suggestion. Where two parts fit equally well there is none to say yes to: the author chooses one.
        if (!first || !knownKind(first.kind) || row.match.tie) return nothing;
        const how = first.how === 'pn-near' ? 'author' : first.how;
        const next = setRow(row.key, (each) => dropSeen({ ...each, ...modelSpelling(each, first.kind, look()), use: useFor(first.kind, how, first.score ?? undefined, look()), edited: plus(each.edited, 'use') }));
        return finish(next, words.say.matched(row.name || row.pn || '', cadOf(first.kind)));
      }
      if (row.use.as === 'parts' && row.use.offered && row.use.pieces.length > 0) {
        const use = row.use;
        const count = use.pieces.length;
        const next = setRow(row.key, (each) => ({ ...each, use: { ...use, offered: false }, want: count, edited: plus(each.edited, 'which', ...(each.want !== count ? ['qty'] : [])) }));
        return finish(next, words.say.chose(row.name, count));
      }
      // A row kept from before the model was converted again: the author says it is still the right part.
      if (row.use.as === 'parts' && askedAgain(row)) {
        const { again: _was, ...rest } = row;
        const next = setRow(row.key, () => ({ ...rest, edited: plus(row.edited, 'use') }));
        return finish(next, words.say.keptAgain(row.name || row.pn || '', cadOf(row.use.kind)));
      }
      return nothing;
    }
    case 'bind': {
      const row = rowAt(action.row);
      if (!row || !knownKind(action.kind)) return nothing;
      const kind = index.byId.get(action.kind);
      const pn = action.pn === 'model' && kind?.pn ? { pn: kind.pn, pnFrom: 'model' as const } : modelSpelling(row, action.kind, look());
      const next = setRow(row.key, (each) => dropAgain(dropSeen({ ...each, ...pn, ...freshOrder(each), use: useFor(action.kind, 'author', undefined, look()), edited: plus(each.edited, 'use', ...(action.pn === 'model' && kind?.pn ? ['pn'] : [])) })));
      return finish(next, words.say.matched(row.name || row.pn || '', cadOf(action.kind)));
    }
    case 'bind-group': {
      const row = rowAt(action.row);
      const id = action.group.startsWith('g:') ? action.group : `g:${action.group}`;
      if (!row || !knownKind(id)) return nothing;
      const next = setRow(row.key, (each) => dropAgain(dropSeen({ ...each, ...freshOrder(each), use: useFor(id, 'author', undefined, look()), edited: plus(each.edited, 'use') })));
      return finish(next, words.say.matched(row.name || row.pn || '', cadOf(id)));
    }
    case 'pieces': {
      const row = rowAt(action.row);
      if (!row || action.pieces.length === 0) return nothing;
      const v = look();
      const indices = piecesParts(action.pieces, v.ids);
      // Every piece must be in the model, and the pieces must be of one kind (the row's, when it has one).
      const expect = action.pieces.reduce((sum, piece) => sum + (typeof piece === 'string' ? (v.ids.partsOfGroup.get(piece)?.length ?? 1) : piece.length), 0);
      if (indices.length !== expect || new Set(indices).size !== indices.length) return nothing;
      const first = indices[0];
      const firstKind = first !== undefined ? kinds[index.ofPart[first] ?? -1] : undefined;
      const kindId = row.use?.as === 'parts' ? row.use.kind : firstKind?.id;
      if (kindId === undefined) return nothing;
      // The pieces must all be of the row's part: a processor is never put under the heatsinks' name.
      if (!kindId.startsWith('g:') && indices.some((part) => kinds[index.ofPart[part] ?? -1]?.id !== kindId)) return nothing;
      const how = row.use?.as === 'parts' ? row.use.how : 'author';
      const score = row.use?.as === 'parts' ? row.use.score : undefined;
      const use: PartsUse = { as: 'parts', kind: kindId, pieces: action.pieces, how, ...(score !== undefined ? { score } : {}), which: 'author', offered: false, seen: seenOf(parts, indices) };
      const count = action.pieces.length;
      const ordered = action.ordered === true;
      const next = setRow(row.key, (each) =>
        dropAgain(dropSeen({
          ...each,
          use,
          want: count,
          numbered: ordered,
          order: ordered ? (action.orderWords?.trim() ? action.orderWords.trim() : each.order) : each.order,
          orderAnswered: ordered ? true : each.numbered ? false : each.orderAnswered,
          edited: plus(each.edited, 'which', ...(row.use === null ? ['use'] : []), ...(each.want !== count ? ['qty'] : []), ...(ordered ? ['order'] : [])),
        })),
      );
      return finish(next, ordered ? words.say.choseInOrder(row.name, count) : words.say.chose(row.name, count));
    }
    case 'use-all':
    case 'rest-no-shape': {
      const row = rowAt(action.row);
      const kind = row ? kindOf(row) : undefined;
      if (!row || !kind || row.use?.as !== 'parts') return nothing;
      const v = look();
      const free = freePieces(v, kind, row.key);
      if (free.length === 0) return nothing;
      const pieces = free.map((piece) => kind.pieces[piece] ?? '');
      const use: PartsUse = { ...row.use, pieces, which: 'all', offered: false, seen: seenOf(parts, piecesParts(pieces, v.ids)) };
      const wanted = row.want ?? 0;
      let next = setRow(row.key, (each) => dropSeen({ ...each, ...freshOrder(each), use, want: pieces.length, edited: plus(each.edited, 'which', ...(each.want !== pieces.length ? ['qty'] : [])) }));
      if (action.type === 'use-all') return finish(next, words.say.useAll(row.name, pieces.length));
      const rest = wanted - pieces.length;
      if (rest < 1) return nothing;
      const key = nextRowKey(draft);
      const extra: DraftRow = { ...blankRow(key, newKeyFor(row.name, next, row.key), row.name), pn: row.pn, pnFrom: row.pnFrom, found: row.found, want: rest, use: { as: 'noShape', qty: rest }, edited: ['use', 'qty'], ...splitOf(row) };
      next = insertAfter(next, row.key, extra);
      return finish(next, words.say.restNoShape(row.name, pieces.length, rest));
    }
    case 'set-qty': {
      const row = rowAt(action.row);
      if (!row || !isCount(action.qty)) return nothing;
      const next = setRow(row.key, (each) => {
        const base = { ...each, want: action.qty, edited: plus(each.edited, 'qty') };
        if (each.use?.as === 'noShape') return { ...base, use: { ...each.use, qty: action.qty } };
        if (each.use?.as === 'parts' && !each.use.kind.startsWith('g:') && each.use.pieces.length !== action.qty) return { ...base, ...freshOrder(each), use: { ...each.use, pieces: [], offered: false, which: 'all' as const, seen: [] } };
        return base;
      });
      return finish(next, words.say.qty(row.name, action.qty));
    }
    case 'pn': {
      const row = rowAt(action.row);
      const kind = row ? kindOf(row) : undefined;
      if (!row) return nothing;
      const pn = action.use === 'model' ? (kind?.pn ?? null) : (row.said.pn ?? null);
      if (pn === null) return nothing;
      const next = setRow(row.key, (each) => ({ ...each, pn, pnFrom: action.use, edited: plus(each.edited, 'pn') }));
      return finish(next, words.say.pn(row.name, action.use, pn));
    }
    case 'no-shape': {
      const row = rowAt(action.row);
      if (!row || !isCount(action.qty)) return nothing;
      const unit = action.unit?.trim();
      const next = setRow(row.key, (each) => dropSeen({ ...each, ...freshOrder(each), want: action.qty, use: { as: 'noShape', qty: action.qty, ...(unit ? { unit } : {}) }, edited: plus(each.edited, 'use', ...(each.want !== action.qty ? ['qty'] : [])) }));
      return finish(next, words.say.noShape(row.name || row.pn || ''));
    }
    case 'out': {
      const row = rowAt(action.row);
      if (!row) return nothing;
      const next = setRow(row.key, (each) => ({ ...each, use: { as: 'out' }, edited: plus(each.edited, 'use') }));
      return finish(next, words.say.out(row.name || row.pn || ''));
    }
    case 'put-back': {
      const row = rowAt(action.row);
      if (!row) return nothing;
      const line = draft.intake?.lines.find((each) => each.key === row.key);
      const fresh = line ? rowFromLine(line, row.bindingKey) : { ...blankRow(row.key, row.bindingKey, row.name), pn: row.pn, pnFrom: row.pnFrom, found: row.found, want: row.want, ...(row.splitOf !== undefined ? { splitOf: row.splitOf } : {}) };
      const start = setRow(row.key, () => fresh);
      const matched = setRow(row.key, (each) => ({ ...each, match: matchRow(each, makeView(start, context)) }), start);
      return finish(matched, words.say.putBack(fresh.name || fresh.pn || ''));
    }
    case 'name': {
      const row = rowAt(action.row);
      const name = action.name.trim().replace(/\s+/g, ' ');
      if (!row || name === '') return nothing;
      return finish(setRow(row.key, (each) => ({ ...each, name, edited: plus(each.edited, 'name') })), words.say.named(name));
    }
    case 'found': {
      const row = rowAt(action.row);
      if (!row) return nothing;
      const found = action.found.trim();
      return finish(setRow(row.key, (each) => ({ ...each, found: found === '' ? null : found, edited: plus(each.edited, 'found') })), words.say.found(row.name));
    }
    case 'order-words-only': {
      const row = rowAt(action.row);
      if (!row || row.order === null) return nothing;
      return finish(setRow(row.key, (each) => ({ ...each, numbered: false, orderAnswered: true, edited: plus(each.edited, 'order') })), words.say.wordsOnly(row.name));
    }
    case 'is-cable': {
      const row = rowAt(action.row);
      if (!row) return nothing;
      const next = setRow(row.key, (each) => ({ ...each, cable: action.value ? (each.cable ?? { from: { row: null, label: '' }, to: { row: null, label: '' } }) : null, from: action.value ? null : each.from, edited: plus(each.edited, 'cable') }));
      return finish(next, words.say.isCable(row.name, action.value));
    }
    case 'split-cables': {
      const row = rowAt(action.row);
      if (!row || row.use === null || row.use.as === 'out') return nothing;
      const count = countOf(row);
      if (count < 2 || count > 50) return nothing;
      const one = (each: DraftRow): DraftRow =>
        each.use?.as === 'noShape' ? { ...each, want: 1, use: { ...each.use, qty: 1 } } : each.use?.as === 'parts' ? { ...each, want: 1, numbered: false, use: { ...each.use, pieces: [], offered: false, which: 'all', seen: [] } } : each;
      let next = setRow(row.key, (each) => ({ ...one(each), edited: plus(each.edited, 'qty') }));
      const made: string[] = [];
      let after = row.key;
      for (let n = 1; n < count; n++) {
        const key = nextRowKey(next, made);
        made.push(key);
        const copy: DraftRow = { ...one(row), key, bindingKey: newKeyFor(row.name, next, row.key), said: {}, by: null, edited: plus(row.edited, 'qty'), match: row.match, ...splitOf(row) };
        delete copy.carry;
        next = insertAfter(next, after, copy);
        after = key;
      }
      return finish(next, words.say.splitCables(row.name, count));
    }
    case 'cable-end': {
      const row = rowAt(action.row);
      if (!row) return nothing;
      let next = draft;
      let on: string | null = null;
      if (typeof action.on === 'string') {
        if (!rowAt(action.on) || action.on === row.key) return nothing;
        on = action.on;
      } else if (action.on !== null) {
        // A part of the model that no row names yet: it becomes a new row that arrives fitted, under the name the author typed.
        const name = action.on.name.trim();
        if (name === '' || !knownKind(action.on.part)) return nothing;
        const key = nextRowKey(draft);
        const added: DraftRow = { ...blankRow(key, bindingKeyFor(name, new Set(draft.rows.map((each) => each.bindingKey)), { fitted: true }), name), use: useFor(action.on.part, 'author', undefined, look()), edited: ['use'] };
        next = { ...draft, rows: [...draft.rows, added], fitted: [...draft.fitted, key] };
        on = key;
      }
      const label = action.label.trim();
      next = setRow(
        row.key,
        (each) => {
          const cable = each.cable ?? { from: { row: null, label: '' }, to: { row: null, label: '' } };
          return { ...each, from: null, cable: { ...cable, [action.side]: { row: on, label } }, edited: plus(each.edited, `cable.${action.side}`) };
        },
        next,
      );
      return finish(next, words.say.cableEnd(row.name, action.side));
    }
    case 'split-by-holds': {
      const row = rowAt(action.row);
      const kind = row ? kindOf(row) : undefined;
      if (!row || !kind || row.use?.as !== 'parts') return nothing;
      const v = look();
      const mine = row.use.pieces.length > 0 && !row.use.offered ? new Set(row.use.pieces.map((piece) => kind.pieces.findIndex((each) => JSON.stringify(each) === JSON.stringify(piece)))) : new Set(freePieces(v, kind, row.key));
      const shares: { host: string; at: number[] }[] = [];
      for (const group of groupsOf(kind, parts)) {
        if (group.why !== 'holds' || group.host === null) continue;
        const host = v.taken.get(group.host);
        if (host === undefined || host === row.key) continue;
        const at = group.pieces.filter((piece) => mine.has(piece));
        if (at.length === 0) continue;
        const known = shares.find((share) => share.host === host);
        if (known) known.at.push(...at);
        else shares.push({ host, at });
      }
      if (shares.length === 0) return nothing;
      const gone = new Set(shares.flatMap((share) => share.at));
      const stay = [...mine].filter((piece) => !gone.has(piece)).sort((a, b) => a - b);
      const pick = (at: readonly number[]): Piece[] => at.map((piece) => kind.pieces[piece] ?? '');
      const use = row.use;
      let next = draft;
      const said: string[] = [];
      const made: string[] = [];
      shares.forEach((share, n) => {
        const pieces = pick(share.at);
        const settledUse: PartsUse = { ...use, pieces, which: 'holds', offered: false, seen: seenOf(parts, piecesParts(pieces, v.ids)) };
        said.push(`${pieces.length} with ${v.rows.get(share.host)?.name ?? 'a part'}`);
        if (stay.length === 0 && n === 0) {
          // Nothing stays behind: the row itself goes with the first part it holds.
          next = { ...next, fitted: next.fitted.filter((key) => key !== row.key), steps: next.steps.map((step) => (step.rows.includes(row.key) ? { ...step, rows: step.rows.filter((key) => key !== row.key) } : step)), rows: next.rows.filter((each) => each.key !== row.key) };
          next = insertAfter(next, share.host, { ...row, ...freshOrder(row), use: settledUse, want: pieces.length, edited: plus(row.edited, 'which', 'qty') });
          return;
        }
        const key = nextRowKey(next, made);
        made.push(key);
        const added: DraftRow = { ...blankRow(key, newKeyFor(row.name, next, share.host), row.name), pn: row.pn, pnFrom: row.pnFrom, found: row.found, want: pieces.length, match: row.match, use: settledUse, order: row.order, edited: ['which', 'qty'], ...splitOf(row) };
        next = insertAfter(next, share.host, added);
      });
      if (stay.length > 0) {
        const pieces = pick(stay);
        said.push(`${pieces.length} with no part to go with`);
        next = setRow(row.key, (each) => ({ ...each, ...freshOrder(each), use: { ...use, pieces, which: 'all', offered: false, seen: seenOf(parts, piecesParts(pieces, v.ids)) }, want: pieces.length, edited: plus(each.edited, 'which', 'qty') }), next);
      }
      return finish(next, words.say.splitHolds(said));
    }
    case 'move-row': {
      const move = (list: readonly string[]): string[] | null => {
        const at = list.indexOf(action.row);
        const to = at + action.by;
        if (at < 0 || to < 0 || to >= list.length) return null;
        const out = [...list];
        out.splice(at, 1);
        out.splice(to, 0, action.row);
        return out;
      };
      const row = rowAt(action.row);
      if (!row) return nothing;
      const fitted = move(draft.fitted);
      if (fitted) return finish({ ...draft, fitted }, words.say.rowMoved(row.name, fitted.indexOf(row.key) + 1, fitted.length, 'what arrives fitted'));
      const at = draft.steps.findIndex((step) => step.rows.includes(action.row));
      const moved = at >= 0 ? move(draft.steps[at]?.rows ?? []) : null;
      if (!moved) return nothing;
      const next = { ...draft, steps: draft.steps.map((step, n) => (n === at ? { ...step, rows: moved } : step)) };
      return finish(next, words.say.rowMoved(row.name, moved.indexOf(row.key) + 1, moved.length, `step ${at + 1}`));
    }
    case 'row-to-step': {
      const row = rowAt(action.row);
      if (!row) return nothing;
      const from = draft.steps.findIndex((step) => step.rows.includes(row.key));
      const without = { ...draft, fitted: draft.fitted.filter((key) => key !== row.key), steps: draft.steps.map((step) => (step.rows.includes(row.key) ? { ...step, rows: step.rows.filter((key) => key !== row.key) } : step)) };
      let next: DraftFile;
      if (action.step === 'fitted') {
        if (draft.fitted.includes(row.key)) return nothing;
        next = { ...without, fitted: [...without.fitted, row.key] };
      } else if (action.step === 'new-after') {
        const id = stepIdFor('', new Set(draft.steps.map((step) => step.id)), draft.steps.length + 1);
        const added: DraftStep = { id, from: null, origin: 'author', confirmed: true, title: '', rows: [row.key], at: [], before: [], tools: [], torque: [], checks: [], edited: [] };
        const steps = [...without.steps];
        steps.splice(from + 1, 0, added);
        next = { ...without, steps };
      } else {
        const to = stepAt(action.step);
        if (to < 0 || to === from) return nothing;
        next = { ...without, steps: without.steps.map((step, n) => (n === to ? { ...step, rows: [...step.rows, row.key] } : step)) };
      }
      const where = whereWords(row.key, next);
      const list = next.fitted.includes(row.key) ? next.fitted : (next.steps.find((step) => step.rows.includes(row.key))?.rows ?? []);
      return finish(next, words.say.rowMoved(row.name, list.indexOf(row.key) + 1, list.length, where));
    }
    case 'add-row': {
      const name = action.name.trim().replace(/\s+/g, ' ');
      const to = action.step === 'fitted' ? -1 : stepAt(action.step);
      if (name === '' || (action.step !== 'fitted' && to < 0)) return nothing;
      const key = nextRowKey(draft);
      const stepId = to >= 0 ? draft.steps[to]?.id : undefined;
      const added = blankRow(key, bindingKeyFor(name, new Set(draft.rows.map((row) => row.bindingKey)), { ...(stepId !== undefined ? { step: stepId } : {}), fitted: to < 0 }), name);
      const start: DraftFile = { ...draft, rows: [...draft.rows, added], fitted: to < 0 ? [...draft.fitted, key] : draft.fitted, steps: draft.steps.map((step, n) => (n === to ? { ...step, rows: [...step.rows, key] } : step)) };
      const matched = setRow(key, (each) => ({ ...each, match: matchRow(each, makeView(start, context)) }), start);
      return finish(matched, words.say.rowAdded(name, to < 0 ? 'what arrives fitted' : `step ${to + 1}`));
    }
    case 'move-step':
    case 'step-to': {
      const at = stepAt(action.step);
      const to = action.type === 'move-step' ? at + action.by : action.position - 1;
      if (at < 0 || !Number.isInteger(to) || to < 0 || to >= draft.steps.length || to === at) return nothing;
      const steps = [...draft.steps];
      const [moved] = steps.splice(at, 1);
      if (!moved) return nothing;
      steps.splice(to, 0, moved);
      return finish({ ...draft, steps }, words.say.stepMoved(at + 1, to + 1, moved.title));
    }
    case 'join-step': {
      const at = stepAt(action.step);
      const step = draft.steps[at];
      const into = draft.steps[at - 1];
      if (at < 1 || !step || !into) return nothing;
      const text = [into.text ?? '', step.title, step.text ?? ''].filter((each) => each.trim() !== '').join(' ');
      const joined: DraftStep = {
        ...into,
        ...(text !== '' ? { text } : {}),
        rows: [...into.rows, ...step.rows],
        at: plus(into.at, ...step.at),
        before: plus(into.before, ...step.before),
        tools: plus(into.tools, ...step.tools),
        torque: [...into.torque, ...step.torque],
        checks: plus(into.checks, ...step.checks),
        edited: plus(into.edited, 'rows', ...(step.title.trim() !== '' || step.text ? ['text'] : [])),
      };
      const steps = draft.steps.filter((_, n) => n !== at).map((each) => (each.id === into.id ? joined : each));
      return finish({ ...draft, steps }, words.say.stepJoined(at));
    }
    case 'add-step': {
      const after = action.after === null ? -1 : stepAt(action.after);
      if (action.after !== null && after < 0) return nothing;
      const id = stepIdFor('', new Set(draft.steps.map((step) => step.id)), draft.steps.length + 1);
      const added: DraftStep = { id, from: null, origin: 'author', confirmed: true, title: '', rows: [], at: [], before: [], tools: [], torque: [], checks: [], edited: [] };
      const steps = [...draft.steps];
      steps.splice(after + 1, 0, added);
      return finish({ ...draft, steps }, words.say.stepAdded(after + 2));
    }
    case 'remove-step': {
      const at = stepAt(action.step);
      const step = draft.steps[at];
      if (!step) return nothing;
      const mine = new Set(step.rows);
      const next: DraftFile = {
        ...draft,
        steps: draft.steps.filter((_, n) => n !== at).map((each) => (each.at.some((key) => mine.has(key)) ? { ...each, at: each.at.filter((key) => !mine.has(key)) } : each)),
        rows: draft.rows.map((row) => (mine.has(row.key) && row.use?.as !== 'out' ? { ...row, use: { as: 'out' as const }, edited: plus(row.edited, 'use') } : row)),
      };
      return finish(next, words.say.stepRemoved(at + 1, step.rows.length));
    }
    case 'confirm-step': {
      const at = stepAt(action.step);
      if (at < 0) return nothing;
      return finish(setStep(action.step, (step) => ({ ...step, confirmed: action.value })), words.say.stepConfirmed(at + 1, action.value));
    }
    case 'step-words': {
      const at = stepAt(action.step);
      const step = draft.steps[at];
      if (!step || !['title', 'text', 'way', 'section'].includes(action.field)) return nothing;
      const value = action.value.trim();
      let next = setStep(action.step, (each) => {
        const { [action.field]: _old, ...rest } = each;
        return { ...(rest as DraftStep), ...(value !== '' || action.field === 'title' ? { [action.field]: value } : {}), edited: plus(each.edited, action.field) };
      });
      if (action.field === 'title' || action.field === 'text') {
        // The words that pointed at another step were edited: that question is answered.
        const flags = step.from !== null ? (draft.intake?.steps.find((each) => each.key === step.from)?.flags ?? []) : [];
        const answered = { ...next.answered };
        flags.forEach((flag, n) => {
          if (flag.value === 'refers') answered[`STEP_REFERS|f:${step.id}:${n}`] ??= 'edited';
        });
        next = { ...next, answered };
      }
      return finish(next, words.say.stepWords(at + 1, action.field));
    }
    case 'title-from-part': {
      const at = stepAt(action.step);
      const step = draft.steps[at];
      const first = step?.rows.map((key) => rowAt(key)).find((row) => row !== undefined && row.use?.as !== 'out' && row.name.trim() !== '');
      if (!step || !first) return nothing;
      return finish(setStep(action.step, (each) => ({ ...each, title: first.name, edited: plus(each.edited, 'title') })), words.say.stepWords(at + 1, 'title'));
    }
    case 'step-list': {
      const at = stepAt(action.step);
      if (at < 0 || !Array.isArray(action.values)) return nothing;
      const values = action.values.map((value) => String(value).trim()).filter((value) => value !== '');
      if (action.list === 'checks') return finish(setStep(action.step, (step) => ({ ...step, checks: [...new Set(values)], edited: plus(step.edited, 'checks') })), words.say.stepList(at + 1, 'checks'));
      if (action.list === 'before') {
        const keys = [...new Set(values)].filter((key) => ownOf(draft.callouts, key) !== undefined);
        return finish(setStep(action.step, (step) => ({ ...step, before: keys, edited: plus(step.edited, 'before') })), words.say.stepList(at + 1, 'warnings, cautions and notes'));
      }
      const tools = Object.fromEntries(Object.entries(draft.tools).map(([key, tool]) => [key, { ...tool, at: [...tool.at] }]));
      const keys = [...new Set(values.map((name) => toolKeyFor(tools, name, null)))];
      const added = Object.keys(tools).length !== Object.keys(draft.tools).length;
      const next = setStep(action.step, (step) => ({ ...step, tools: keys, edited: plus(step.edited, 'tools') }), added ? { ...draft, tools } : draft);
      return finish(next, words.say.stepList(at + 1, 'tools'));
    }
    case 'step-at': {
      const at = stepAt(action.step);
      if (at < 0 || !Array.isArray(action.rows)) return nothing;
      const rows = [...new Set(action.rows)].filter((key) => rowAt(key) !== undefined);
      return finish(setStep(action.step, (step) => ({ ...step, at: rows, edited: plus(step.edited, 'at') })), words.say.stepAt(at + 1));
    }
    case 'torque': {
      const at = stepAt(action.step);
      const step = draft.steps[at];
      if (!step || !Number.isInteger(action.index) || action.index < 0) return nothing;
      if (action.value === null) {
        if (action.index >= step.torque.length) return nothing;
        return finish(setStep(action.step, (each) => ({ ...each, torque: each.torque.filter((_, n) => n !== action.index), edited: plus(each.edited, 'torque') })), words.say.torque(at + 1, true));
      }
      const { value, unit, row, note } = action.value;
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || !UNITS.includes(unit) || (row !== null && !rowAt(row))) return nothing;
      const old = step.torque[action.index];
      // The torque questions of this step that are still open. A torque that is added answers the one the action names, or the first of them.
      const notes = (draft.intake?.notes ?? []).map((each, n) => ({ id: `n:${n}`, note: each }));
      const openNotes = notes.filter(({ id, note: each }) => each.level === 'check' && each.code.startsWith('TORQUE_') && (each.step === step.from || (each.line !== undefined && step.rows.includes(each.line))) && draft.answered[`${torqueCodeOf(each)}|${id}`] === undefined);
      const open = action.index >= step.torque.length ? (action.about !== undefined ? openNotes.find(({ id }) => id === action.about) : openNotes[0]) : undefined;
      // A reading that the author keeps as it was read ("check this torque") keeps where it stood in the file and the rule that read it.
      // (It is the author's, like a torque that was typed: when the file is read again it is carried over, with the answer.)
      const kept = open?.note.check;
      const asRead = kept !== undefined && kept.reading.value === value && kept.reading.unit === unit && (kept.reading.note ?? '') === (note ?? '').trim();
      const entry: DraftTorque = {
        value,
        unit,
        row,
        ...(note !== undefined && note.trim() !== '' ? { note: note.trim() } : {}),
        at: old?.at ?? (asRead ? (open?.note.at ?? null) : null),
        ...(old?.rule ? { rule: old.rule } : asRead && kept ? { rule: kept.rule } : {}),
        ...(old?.carry ? { carry: old.carry } : {}),
      };
      let next = setStep(action.step, (each) => ({ ...each, torque: action.index < each.torque.length ? each.torque.map((torque, n) => (n === action.index ? entry : torque)) : [...each.torque, entry], edited: plus(each.edited, 'torque') }));
      if (open) next = { ...next, answered: { ...next.answered, [`${torqueCodeOf(open.note)}|${open.id}`]: asRead ? 'kept' : 'typed' } };
      return finish(next, words.say.torque(at + 1, false));
    }
    case 'callout': {
      const text = action.text.trim();
      if (text === '' || !LEVELS.includes(action.level) || action.key.trim() === '' || action.key.startsWith('_')) return nothing;
      const old = ownOf(draft.callouts, action.key);
      const key = old ? action.key : calloutKeyFor({ ...draft.callouts }, action.level, text, null);
      const callouts = { ...draft.callouts, [old ? action.key : key]: old ? { ...old, level: action.level, text } : (ownOf(draft.callouts, key) ?? { level: action.level, text, at: [] }) };
      return finish({ ...draft, callouts }, words.say.callout());
    }
    case 'callout-place': {
      const to = stepAt(action.step);
      const callout = ownOf(draft.callouts, action.key);
      if (to < 0 || !callout) return nothing;
      const holders = draft.steps.map((step, n) => (step.before.includes(action.key) ? n : -1)).filter((n) => n >= 0);
      const from = holders.includes(to) ? to : holders.includes(to + 1) ? to + 1 : (holders[0] ?? -1);
      const steps = draft.steps.map((step, n) => {
        if (n === to && !step.before.includes(action.key)) return { ...step, before: [...step.before, action.key], edited: plus(step.edited, 'before') };
        if (n === from && n !== to) return { ...step, before: step.before.filter((key) => key !== action.key), edited: plus(step.edited, 'before') };
        return step;
      });
      return finish({ ...draft, steps, callouts: { ...draft.callouts, [action.key]: { ...callout, placedOk: true } } }, words.say.calloutPlaced(to + 1));
    }
    case 'tool-note': {
      const tool = ownOf(draft.tools, action.key);
      if (!tool) return nothing;
      const note = action.note.trim();
      const { note: _old, ...rest } = tool;
      return finish({ ...draft, tools: { ...draft.tools, [action.key]: note === '' ? rest : { ...rest, note } } }, words.say.toolNote(tool.name));
    }
    case 'answer': {
      if (action.code.trim() === '' || action.about.trim() === '') return nothing;
      return finish({ ...draft, answered: { ...draft.answered, [`${action.code}|${action.about}`]: 'kept' } }, words.say.answered());
    }
    case 'fitted-ok': {
      if (draft.fittedConfirmed) return nothing;
      return finish({ ...draft, fittedConfirmed: true }, words.say.fittedOk(draft.fitted.length));
    }
    case 'rest-fitted': {
      if (draft.restFitted) return nothing;
      const v = look();
      let count = 0;
      for (let part = 0; part < parts.parts.length; part++) if (!v.taken.has(part)) count += 1;
      return finish({ ...draft, restFitted: true }, words.say.restFitted(count));
    }
    case 'add-fitted': {
      const name = action.name.trim().replace(/\s+/g, ' ');
      if (name === '' || !knownKind(action.kind)) return nothing;
      const key = nextRowKey(draft);
      const kind = index.byId.get(action.kind);
      const added: DraftRow = { ...blankRow(key, bindingKeyFor(name, new Set(draft.rows.map((row) => row.bindingKey)), { fitted: true }), name), use: useFor(action.kind, 'author', undefined, look()), want: kind ? freePieces(look(), kind, key).length : null, edited: ['use'] };
      return finish({ ...draft, rows: [...draft.rows, added], fitted: [...draft.fitted, key] }, words.say.addFitted(name));
    }
    case 'alias': {
      const row = rowAt(action.row);
      const kind = row ? kindOf(row) : undefined;
      if (!row) return nothing;
      if (!action.remember) return finish({ ...draft, answered: { ...draft.answered, [`ALIAS|${row.key}`]: 'no' } }, words.say.aliasNo());
      if (!kind || kind.inside !== null) return nothing;
      const rowWords = nameWords(row.said.name ?? row.name);
      const said = rowWords.length > 0 ? rowWords.join(' ') : pnKey(row.said.pn ?? '');
      if (said === '') return nothing;
      const alias = { said, from: rowWords.length > 0 ? ('name' as const) : ('pn' as const), to: kind.pn ? { pn: kind.pn } : { ...(kind.cad !== null ? { cad: kind.cad } : {}), ...(kind.shape !== null ? { shape: kind.shape } : {}) } };
      if (alias.to.pn === undefined && alias.to.cad === undefined) return nothing;
      const next: DraftFile = { ...draft, aliases: [...draft.aliases.filter((each) => !(each.said === said && each.from === alias.from)), alias], answered: { ...draft.answered, [`ALIAS|${row.key}`]: 'yes' } };
      const out = finish(next, words.say.alias(row.name || row.pn || '', kind.cad ?? ''), { rematch: true });
      const also = out.draft.rows.filter((each) => each.key !== row.key && each.use?.as === 'parts' && each.use.how === 'alias' && draft.rows.find((old) => old.key === each.key)?.use === null).length;
      return also > 0 ? { ...out, say: out.say + words.say.matchedAlso(also) } : out;
    }
    case 'drop-alias': {
      if (!draft.aliases.some((alias) => alias.said === action.said)) return nothing;
      const aliases = draft.aliases.filter((alias) => alias.said !== action.said);
      // Rows the tool matched through a remembered name go back to being asked.
      const rows = draft.rows.map((row) => (row.use?.as === 'parts' && row.use.how === 'alias' && !row.edited.includes('use') ? { ...row, use: null, numbered: false } : row));
      return finish({ ...draft, aliases, rows }, words.say.aliasDropped(action.said), { rematch: true });
    }
    case 'about': {
      const about = { ...draft.about };
      if (action.minutes !== undefined) {
        if (action.minutes === null) delete about.minutes;
        else if (typeof action.minutes === 'number' && Number.isFinite(action.minutes) && action.minutes > 0) about.minutes = action.minutes;
        else return nothing;
      }
      if (action.people !== undefined) {
        if (action.people === null) delete about.people;
        else if (isCount(action.people)) about.people = action.people;
        else return nothing;
      }
      if (action.intro !== undefined) {
        if (action.intro.trim() === '') delete about.intro;
        else about.intro = action.intro.trim();
      }
      return finish({ ...draft, about, ...(action.title !== undefined ? { title: action.title.trim() } : {}) }, words.say.about());
    }
    case 'put-back-file': {
      const intake = draft.intake;
      if (!intake) return nothing;
      if (action.about === 'guide') {
        const about = { ...draft.about };
        if (action.field === 'title') return finish({ ...draft, title: intake.about.title?.value ?? '' }, words.say.putBackFile('name of the guide'));
        if (action.field === 'minutes' || action.field === 'people' || action.field === 'intro') {
          const said = intake.about[action.field];
          if (said) Object.assign(about, { [action.field]: said.value });
          else delete about[action.field];
          return finish({ ...draft, about }, words.say.putBackFile(action.field));
        }
        return nothing;
      }
      const line = intake.lines.find((each) => each.key === action.about);
      const row = rowAt(action.about);
      if (line && row) {
        const without = row.edited.filter((field) => field !== action.field);
        if (action.field === 'name') return finish(setRow(row.key, (each) => ({ ...each, name: line.name?.value ?? '', edited: without })), words.say.putBackFile('name'));
        if (action.field === 'found') return finish(setRow(row.key, (each) => ({ ...each, found: line.found?.value ?? null, edited: without })), words.say.putBackFile('place it is found'));
        if (action.field === 'pn') return finish(setRow(row.key, (each) => ({ ...each, pn: line.pn?.value ?? null, pnFrom: line.pn ? 'file' : null, edited: without })), words.say.putBackFile('part number'));
        if (action.field === 'qty') {
          // The file's quantity again: which parts are meant is then asked again, unless the number still fits what was chosen.
          const want = line.qty?.value ?? null;
          const next = setRow(row.key, (each) => {
            const base = { ...each, want, edited: without };
            if (each.use?.as === 'noShape' && want !== null) return { ...base, use: { ...each.use, qty: want } };
            if (each.use?.as === 'parts' && !each.use.kind.startsWith('g:') && each.use.pieces.length !== want) return { ...base, numbered: false, use: { ...each.use, pieces: [], offered: false, which: 'all' as const, seen: [] } };
            return base;
          });
          return finish(next, words.say.putBackFile('quantity'));
        }
        return nothing;
      }
      const step = draft.steps.find((each) => each.id === action.about);
      const fileStep = step && step.from !== null ? intake.steps.find((each) => each.key === step.from) : undefined;
      if (step && fileStep) {
        const without = step.edited.filter((field) => field !== action.field);
        const text = fileStep.details.map((detail) => detail.value).join(' ');
        const put = (change: Partial<DraftStep>, drop: (keyof DraftStep)[] = []): Reduced => {
          const next = setStep(step.id, (each) => {
            const copy = { ...each, ...change, edited: without } as DraftStep;
            for (const key of drop) delete copy[key];
            return copy;
          });
          return finish(next, words.say.putBackFile(action.field));
        };
        if (action.field === 'title') return put({ title: fileStep.title?.value ?? '' });
        if (action.field === 'text') return text !== '' ? put({ text }) : put({}, ['text']);
        if (action.field === 'way') return fileStep.way ? put({ way: fileStep.way.value }) : put({}, ['way']);
        if (action.field === 'section') return fileStep.section ? put({ section: fileStep.section.value }) : put({}, ['section']);
        if (action.field === 'checks') return put({ checks: fileStep.checks.map((check) => check.value) });
        if (action.field === 'torque') return put({ torque: fileStep.torque.map((torque) => ({ value: torque.value.value, unit: torque.value.unit, row: torque.value.line, ...(torque.value.note !== undefined ? { note: torque.value.note } : {}), at: torque.at, rule: torque.rule })) });
        if (action.field === 'tools') {
          const keys = fileStep.tools.map((tool) => Object.entries(draft.tools).find(([, each]) => sameWords(each.name) === sameWords(tool.value))?.[0]).filter((key): key is string => key !== undefined);
          return put({ tools: [...new Set(keys)] });
        }
        if (action.field === 'before') {
          const keys = fileStep.callouts.map((callout) => Object.entries(draft.callouts).find(([, each]) => each.level === callout.value.level && sameWords(each.text) === sameWords(callout.value.text))?.[0]).filter((key): key is string => key !== undefined);
          return put({ before: [...new Set(keys)] });
        }
      }
      return nothing;
    }
    default:
      return nothing;
  }
}
