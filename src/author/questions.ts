/**
 * Everything that still needs the author, as questions with their answers, and what "ready" means.
 *
 * A question is open until the author answers it; nothing here expires or settles by itself. The
 * order is the order of the review: what arrives fitted, then each step (its rows, then its own
 * questions, then its confirmation), then the whole guide.
 */
import { checkGuide, type GuideProblem } from '../guide/check';
import { offerIn } from '../ingest/clusters';
import { OTHER_LABEL, type IntakeNote } from '../ingest/intake';
import { kindIndex, plainName, type Kind } from '../ingest/kinds';
import { cadNameIs, kindsWithPnInName } from '../ingest/match';
import { nameWords } from '../ingest/names';
import { qtyRefused } from '../ingest/noteWords';
import { lookAlikeAt, pnKey, pnRevision, sameSpelling } from '../ingest/partNumber';
import { ownOf } from '../ingest/table';
import type { Torque } from '../schema/guide';
import type { PartsFile } from '../schema/parts';
import { partWhere } from '../ui/labels';
import { buildGuide } from './build';
import type { DraftFile, DraftRow, DraftStep } from './draft';
import type { DraftAction } from './reduce';
import { fittedBefore, freePieces, viewOf, type View } from './view';
import { sourceWord, words } from './words';

export interface Answer {
  id: string;
  label: string;
  /** What readers will be told, shown under the button. */
  tells?: string;
  /** What pressing it does. Left out when the page must first ask for something (`opens`). */
  action?: DraftAction;
  /** What the page opens: the part chooser, "Which ones", "Edit the words", a field or a list, or another row or step. */
  opens?: 'chooser' | 'which' | 'words' | 'field' | 'row' | 'step';
  /** For 'row' and 'step': the row key or step id to go to. */
  target?: string;
}

export interface Question {
  code: string;
  message: string;
  /** The step id it stands under. Left out for what arrives fitted and for the whole guide. */
  step?: string;
  /** The row key it is about. */
  row?: string;
  /** What an `answer` action names: the note, flag or callout the question is about. */
  about?: string;
  /**
   * On a torque question (STEP_TORQUE): the one torque unit this tool knows that the text the question quotes names, when it
   * names exactly one and no other ("5-7 in-lb" is in-lb); null otherwise, and for a draft made before the readers said it.
   * The answer may start on this unit. With null the author must choose the unit: the tool has no ground to choose one.
   */
  unit?: Torque['unit'] | null;
  /**
   * On a torque question of kind B (STEP_TORQUE_CHECK, "check this torque"): what was read, the whole sentence or cell it was read
   * from, and the sentence, line or cell that raised the question. The torque is not in the step until the author answers: the
   * first answer ("keep") writes exactly this reading.
   * `self` (the self check): nothing else in the step raised the question. The torque's own sentence is not one of the forms the
   * reader reads without asking; the question is about that sentence alone ("Is that right?"), and `other` is ''.
   * `heading` (a cell of a step sheet with no unit of its own): the heading of its column; `sentence` is the cell as written, and
   * the unit is the heading's, or the one in the row's cell of the column `unitHeading`.
   */
  check?: { reading: { value: number; unit: Torque['unit']; note?: string }; sentence: string; other: string; self?: true; heading?: string; unitHeading?: string };
  /**
   * On a torque question of kind A (STEP_TORQUE): the sentence it quotes holds no tightening verb and no torque label, so the
   * value in it may not be the torque to tighten to ("The thread strips at 1.2 Nm"). Its first answer is then the safe one, no
   * torque from this sentence (id "remove"); the typed value comes second, and `unit` is null: no unit is chosen for the author.
   */
  mayNotBeTorque?: true;
  answers: Answer[];
}

/** The code of a torque question of kind A ("could not be read": the author types the value). */
export const STEP_TORQUE = 'STEP_TORQUE';
/** The code of a torque question of kind B ("check this torque": one press keeps the reading). */
export const STEP_TORQUE_CHECK = 'STEP_TORQUE_CHECK';
/** The code under which a torque note is answered: by its kind. */
export const torqueCodeOf = (note: IntakeNote): string => (note.code === 'TORQUE_CHECK' ? STEP_TORQUE_CHECK : STEP_TORQUE);

const A = words.answer;
/** A note of a torque longer than this many characters is not written on the button that keeps the torque (it is in the line under it). */
const LONG_NOTE = 16;
const cadOf = (kind: Kind | undefined): string => kind?.cad ?? 'a part with no name in the CAD file';
const isQtyNote = (note: IntakeNote): boolean => note.code.startsWith('QTY_');
const isTorqueNote = (note: IntakeNote): boolean => note.code.startsWith('TORQUE_');

/** True when the row is a cable: its part is one, or the file gave it connectors, or the author said so. */
export function isCableRow(row: DraftRow, view: View): boolean {
  if (row.cable !== null) return true;
  if (row.edited.includes('cable')) return false;
  return row.use?.as === 'parts' && view.index.byId.get(row.use.kind)?.class === 'cable';
}

/** The text the file gave for the part at one end of a cable. */
export function cableEndText(row: DraftRow, side: 'from' | 'to', view: View): string {
  const cable = view.lines.get(row.key)?.cable;
  return (side === 'from' ? cable?.fromPart?.value : cable?.toPart?.value) ?? '';
}

/** How many a row stands for now. */
export function countOf(row: DraftRow): number {
  if (row.use?.as === 'noShape') return row.use.qty;
  if (row.use?.as === 'parts' && row.use.pieces.length > 0) return row.use.pieces.length;
  return row.want ?? 1;
}

/**
 * True while a row kept from before the model was converted again (a guide marked by guide:rebind) waits for the author: its old
 * part is still in the model and is its proposed match, and the author has neither said yes nor chosen something else.
 */
export function askedAgain(row: DraftRow): boolean {
  return row.again !== undefined && !row.again.gone && row.use?.as === 'parts' && !row.edited.includes('use') && !row.edited.includes('which');
}

/** The question a row has open, if any. One at a time: the next shows once this one is answered. */
/**
 * What tells a part from others that have the same name in the CAD file: its part number when
 * the others have another (or none), else where its first piece is in the machine. Null when
 * neither is known.
 */
function apartOf(view: View, kindId: string, twins: readonly string[]): string | null {
  const kind = view.index.byId.get(kindId);
  if (!kind) return null;
  if (kind.pn && twins.every((id) => view.index.byId.get(id)?.pn !== kind.pn)) return words.apartByNumber(kind.pn);
  const first = kind.partsOf[0]?.[0];
  const part = first === undefined ? undefined : view.parts.parts[first];
  return part ? words.apartByPlace(partWhere(part, view.parts), kind.pieces.length) : null;
}

export function rowQuestions(row: DraftRow, view: View): Question[] {
  if (row.use?.as === 'out') return [];
  const { draft } = view;
  const stepAt = view.stepOf.get(row.key);
  const step = stepAt !== undefined && stepAt >= 0 ? draft.steps[stepAt] : undefined;
  const ask = (code: string, message: string, answers: Answer[], about?: string): Question[] => [{ code, message, ...(step ? { step: step.id } : {}), row: row.key, ...(about !== undefined ? { about } : {}), answers }];
  const askRow = ask;
  const label = row.name || row.pn || '';
  const noShape: Answer = row.want !== null ? { id: 'no-shape', label: A.noShape, tells: words.tells.noShape, action: { type: 'no-shape', row: row.key, qty: row.want, ...(view.lines.get(row.key)?.unit ? { unit: view.lines.get(row.key)?.unit?.value } : {}) } } : { id: 'no-shape', label: A.noShape, tells: words.tells.noShape, opens: 'field' };
  const out: Answer = { id: 'out', label: A.out, tells: words.tells.out, action: { type: 'out', row: row.key } };
  const chooser = (text: string): Answer => ({ id: 'choose', label: text, opens: 'chooser' });

  // A quantity the file gave that could not be read as a number of parts.
  if (row.want === null) {
    const shapeless = row.use?.as === 'noShape';
    const unread = view.notes.find((each) => each.note.line === row.key && isQtyNote(each.note) && draft.answered[`ROW_VALUE|${each.id}`] === undefined);
    if (unread) return ask('ROW_VALUE', words.value(unread.note.message), [{ id: 'value', label: A.useThis, opens: 'field' }, ...(shapeless ? [] : [{ id: 'no-shape', label: A.noShape, tells: words.tells.noShape, opens: 'field' as const }])], unread.id);
    // Something with no shape and no quantity at all: how many is the author's to say, never 1 by the tool.
    if (shapeless) return ask('ROW_VALUE', words.noShapeHowMany(), [{ id: 'value', label: A.useThis, opens: 'field' }]);
  }
  // A quantity of 0 that the file gave (in a draft made before the readers refused it, or edited by hand) is
  // no parts at all: the number is asked for, and "Choose 0 of the 42" is never offered.
  if (row.want !== null && row.want < 1 && row.said.qty !== undefined && row.said.qty < 1) return ask('ROW_VALUE', qtyRefused('QTY_ZERO', String(row.want)), [{ id: 'value', label: A.useThis, opens: 'field' }, out]);

  // WHAT it is.
  if (row.use === null) {
    const match = row.match;
    const first = match.candidates[0];
    const firstKind = first ? view.index.byId.get(first.kind) : undefined;
    const reopened = draft.reopened?.includes(row.key) ?? false;
    // The part a guide marked by guide:rebind found before, now gone from the model: every question of the row says what it was.
    const gone = row.again?.gone === true ? row.again : undefined;
    const goneWas = gone ? words.again.goneWas(gone.was) : '';
    const ask = (code: string, message: string, answers: Answer[], about?: string): Question[] => askRow(code, gone && !message.includes(goneWas) ? `${goneWas} ${message}` : message, answers, about);
    if (first && match.band === 'sure') {
      // A row the tool was sure of and that has no part all the same: it lost its part when the model was converted again.
      const message = gone ? words.rowGoneLike(gone.was, cadOf(firstKind)) : reopened ? words.rowAgain(label, cadOf(firstKind)) : words.rowUnsure(label, cadOf(firstKind), first.how === 'name' ? first.score : null);
      return ask('ROW_UNSURE', message, [{ id: 'yes', label: A.yesIs(cadOf(firstKind)), action: { type: 'yes', row: row.key } }, chooser(A.chooseAnother)]);
    }
    switch (match.question) {
      case 'ROW_PN_NEAR': {
        const modelPn = firstKind?.pn ?? '';
        const mine = pnKey(row.said.pn ?? row.pn ?? '');
        const theirs = pnKey(modelPn);
        const near = first?.near ?? 'one-off';
        const detail: Parameters<typeof words.rowPnNear>[3] = {};
        if (near === 'look-alike') {
          const at = lookAlikeAt(mine, theirs);
          if (at) Object.assign(detail, at);
        } else if (near === 'ending') {
          const [short, long] = mine.length <= theirs.length ? [mine, theirs] : [theirs, mine];
          const rawLong = mine.length <= theirs.length ? modelPn : (row.said.pn ?? '');
          // The ending as it is written, with its dash, when the written number ends the same way.
          let ending = long.slice(short.length);
          for (let cut = rawLong.length - 1; cut >= 0; cut--) {
            if (pnKey(rawLong.slice(cut)) === ending && pnKey(rawLong.slice(0, cut)) === short) {
              let from = cut;
              while (from > 0 && /[^A-Za-z0-9]/.test(rawLong.charAt(from - 1))) from -= 1;
              ending = rawLong.slice(from);
              break;
            }
          }
          Object.assign(detail, { ending, longer: mine.length <= theirs.length ? 'model' : 'file' });
        }
        return ask('ROW_PN_NEAR', words.rowPnNear(row.said.pn ?? row.pn ?? '', modelPn, near, detail), [
          { id: 'near-model', label: A.nearModel, action: { type: 'bind', row: row.key, kind: first?.kind ?? '', pn: 'model' } },
          { id: 'near-file', label: A.nearFile, action: { type: 'bind', row: row.key, kind: first?.kind ?? '', pn: 'file' } },
          chooser(A.nearOther),
        ]);
      }
      case 'ROW_PN_NAME_DISAGREE': {
        const second = match.candidates[1];
        const nameKind = second ? view.index.byId.get(second.kind) : undefined;
        return ask('ROW_PN_NAME_DISAGREE', words.rowPnNameDisagree(row.said.pn ?? '', { plain: firstKind ? plainName(firstKind) : 'part', count: firstKind?.pieces.length ?? 1 }, row.name, cadOf(nameKind)), [
          { id: 'number-wrong', label: A.numberWrong(row.name), action: { type: 'bind', row: row.key, kind: second?.kind ?? '', pn: 'model' } },
          { id: 'name-wrong', label: A.nameWrong(firstKind ? plainName(firstKind) : 'part'), action: { type: 'bind', row: row.key, kind: first?.kind ?? '' } },
          chooser(A.chooseAnother),
        ]);
      }
      case 'ROW_INSIDE_BUILT': {
        const built = firstKind?.inside ? view.index.byId.get(firstKind.inside) : undefined;
        return ask('ROW_INSIDE_BUILT', words.rowInsideBuilt(label, cadOf(firstKind), cadOf(built)), [chooser(A.chooseAnother), ...(built ? [{ id: 'whole', label: A.wholeBuilt, action: { type: 'bind', row: row.key, kind: built.id } as DraftAction }] : []), noShape]);
      }
      case 'ROW_PN_NOT_FOUND':
        return ask('ROW_PN_NOT_FOUND', words.rowPnNotFound(row.said.pn ?? row.pn ?? '', first && first.score !== null ? { cad: cadOf(firstKind), score: first.score } : null), [noShape, chooser(A.choose), out]);
      case 'ROW_UNSURE': {
        if (match.tie) {
          const all = match.candidates.filter((each) => each.score === first?.score).slice(0, 4);
          // A part inside a ready-built piece is never offered as an answer: the piece is taken whole, or another part is chosen.
          const tied = all.filter((each) => view.index.byId.get(each.kind)?.inside == null);
          if (tied.length === 0 && firstKind?.inside) {
            const built = view.index.byId.get(firstKind.inside);
            return ask('ROW_INSIDE_BUILT', words.rowInsideBuilt(label, cadOf(firstKind), cadOf(built)), [chooser(A.chooseAnother), ...(built ? [{ id: 'whole', label: A.wholeBuilt, action: { type: 'bind', row: row.key, kind: built.id } as DraftAction }] : []), noShape]);
          }
          if (tied.length === 1 && tied[0]) {
            const only = view.index.byId.get(tied[0].kind);
            return ask('ROW_UNSURE', words.rowUnsure(label, cadOf(only), tied[0].how === 'name' ? tied[0].score : null), [{ id: 'yes', label: A.yesIs(cadOf(only)), action: { type: 'bind', row: row.key, kind: tied[0].kind } }, chooser(A.chooseAnother)]);
          }
          const named = tied.map((each) => ({ id: each.kind, cad: cadOf(view.index.byId.get(each.kind)), count: view.index.byId.get(each.kind)?.pieces.length ?? 0 }));
          // Two parts with one name in the CAD file cannot be told apart by that name: each then says its part number, or where it is in the machine.
          const shown = named.map((each) => {
            const twins = named.filter((other) => other.id !== each.id && other.cad === each.cad);
            const apart = twins.length > 0 ? apartOf(view, each.id, twins.map((other) => other.id)) : null;
            return apart === null ? each : { ...each, apart };
          });
          const [a, b] = shown;
          return ask('ROW_UNSURE', a && b ? words.rowUnsureTie(label, a, b) : words.rowNoMatch(label), [
            ...shown.map((each, at) => ({ id: `use-${at + 1}`, label: words.tieAnswer(each.cad, each.count, 'apart' in each ? each.apart : undefined), action: { type: 'bind', row: row.key, kind: each.id } as DraftAction })),
            chooser(A.chooseAnother),
          ]);
        }
        return ask('ROW_UNSURE', words.rowUnsure(label, cadOf(firstKind), first?.score ?? null), [{ id: 'yes', label: A.yesIs(cadOf(firstKind)), action: { type: 'yes', row: row.key } }, chooser(A.chooseAnother)]);
      }
      default:
        return ask('ROW_NO_MATCH', gone ? words.rowGone(label, gone.was) : words.rowNoMatch(label), [chooser(A.choose), noShape, out]);
    }
  }

  // Kept from before the model was converted again: the same part, asked about with the reason guide:rebind gave.
  if (askedAgain(row) && row.use.as === 'parts' && row.again) {
    const use = row.use;
    const kind = view.index.byId.get(use.kind);
    const cad = use.kind.startsWith('g:') ? (view.index.groups.find((group) => group.id === use.kind)?.cad ?? 'a sub-assembly') : cadOf(kind);
    return ask('ROW_AGAIN', words.rowAgainWhy(label, row.again.was ?? cad, row.again.why), [
      { id: 'yes', label: A.yesStill, action: { type: 'yes', row: row.key } },
      ...(kind && kind.pieces.length > 1 ? [{ id: 'which', label: A.chooseWhich, opens: 'which' as const }] : []),
      chooser(A.chooseAnother),
    ]);
  }

  // WHICH ones.
  if (row.use.as === 'parts') {
    const use = row.use;
    if (use.pieces.length === 0 || use.offered) {
      const offer = offerIn(row, view);
      const want = row.want ?? 0;
      const which = (text: string): Answer => ({ id: 'which', label: text, opens: 'which' });
      switch (offer.question) {
        case 'ROW_WHICH_OFFER':
          return ask('ROW_WHICH_OFFER', offer.why, [{ id: 'yes', label: A.yesThese(offer.pieces.length), action: { type: 'yes', row: row.key } }, which(A.chooseOthers)]);
        case 'ROW_QTY_DIFFERS': {
          if (offer.state === 'offer') {
            const n = offer.pieces.length;
            return ask('ROW_QTY_DIFFERS', offer.why, [{ id: 'use-all', label: A.useAll(n), tells: words.tells.fit(n), action: { type: 'yes', row: row.key } }, ...(want < n ? [which(A.chooseOf(want, n))] : []), chooser(A.chooseAnother)]);
          }
          const useAll: Answer = { id: 'use-all', label: A.useAll(offer.free), tells: words.tells.fit(offer.free), action: { type: 'use-all', row: row.key } };
          if (want > offer.free) {
            return ask('ROW_QTY_DIFFERS', offer.why, [
              ...(offer.free > 0 ? [useAll, { id: 'rest-no-shape', label: A.restNoShape(want - offer.free), tells: words.tells.withAndWithout(offer.free, want - offer.free), action: { type: 'rest-no-shape', row: row.key } as DraftAction }] : []),
              chooser(A.chooseAnother),
            ]);
          }
          return ask('ROW_QTY_DIFFERS', offer.why, [useAll, which(A.chooseOf(want, offer.free)), chooser(A.chooseAnother)]);
        }
        case 'ROW_QTY_MISSING':
          return ask('ROW_QTY_MISSING', offer.why, [...(offer.alone && offer.free > 0 ? [{ id: 'use-all', label: A.useAll(offer.free), tells: words.tells.fit(offer.free), action: { type: 'use-all', row: row.key } as DraftAction }] : []), which(A.chooseWhich)]);
        case 'ROW_SHARED':
          return ask('ROW_SHARED', offer.why, [which(A.chooseOtherParts), ...(offer.blocker ? [{ id: 'go', label: A.goToRow, opens: 'row' as const, target: offer.blocker }] : []), chooser(A.chooseAnother)]);
        case 'ROW_WHICH': {
          // Other rows may have taken some of these since the file was read: the sentence says the real numbers and who has
          // the others. When exactly as many are left as the row wants there is nothing to choose, and one answer takes them.
          const kind = view.index.byId.get(use.kind);
          const taken = offer.total - offer.free;
          const exact = kind !== undefined && want > 0 && want === offer.free;
          const holders = new Set<string>();
          if (kind) for (const indices of kind.partsOf) for (const part of indices) if (view.taken.has(part) && view.taken.get(part) !== row.key) holders.add(view.taken.get(part) ?? '');
          const only = holders.size === 1 ? [...holders][0] : undefined;
          const onlyAt = only !== undefined ? view.stepOf.get(only) : undefined;
          const by = only !== undefined && onlyAt !== undefined ? { name: view.rows.get(only)?.name || view.rows.get(only)?.pn || 'a row with no name', step: onlyAt < 0 ? null : onlyAt + 1 } : null;
          const message = taken > 0 ? words.whichLeft(want, offer.total, taken, offer.free, by) : exact ? words.whichAll(want) : offer.why;
          const left: Answer[] = exact && kind ? [{ id: 'left', label: taken > 0 ? A.yesLeft(want) : A.yesThese(want), action: { type: 'pieces', row: row.key, pieces: freePieces(view, kind, row.key).map((piece) => kind.pieces[piece] ?? '') } }] : [];
          return ask('ROW_WHICH', message, [...left, which(A.chooseWhich)]);
        }
        default:
          break; // done: the settle pass takes it up
      }
    }
    const clash = view.shared.get(row.key)?.[0];
    if (clash) {
      const other = view.rows.get(clash.row);
      const otherStep = view.stepOf.get(clash.row);
      return ask('ROW_SHARED', words.shared(clash.parts, other?.name ?? '', otherStep === undefined || otherStep < 0 ? null : otherStep + 1), [{ id: 'which', label: A.chooseOtherParts, opens: 'which' }, { id: 'go', label: A.goToRow, opens: 'row', target: clash.row }]);
    }
  }

  if (row.name.trim() === '') {
    const kind = row.use.as === 'parts' ? view.index.byId.get(row.use.kind) : undefined;
    return ask('ROW_NO_NAME', words.rowNoName(kind?.cad ?? null), [{ id: 'name', label: A.useName, opens: 'field' }]);
  }

  if (row.order !== null && !row.orderAnswered && !row.numbered && row.use.as === 'parts') {
    return ask('ROW_ORDER_WORDS', words.orderWords(row.use.pieces.length), [
      { id: 'words-only', label: A.wordsOnly, tells: words.tells.wordsOnly, action: { type: 'order-words-only', row: row.key } },
      { id: 'in-order', label: A.inOrder, opens: 'which' },
    ]);
  }

  // A cable in a step: one cable, both connectors named, each on a part that is already there.
  if (step && isCableRow(row, view)) {
    const count = countOf(row);
    if (count > 1) return ask('ROW_CABLE_MANY', words.cableMany(count), [{ id: 'split', label: A.makeRows(count), action: { type: 'split-cables', row: row.key } }, { id: 'not-cable', label: A.notCable, action: { type: 'is-cable', row: row.key, value: false } }]);
    const ends = (['from', 'to'] as const).map((side) => ({ side, on: row.cable?.[side].row ?? null, label: row.cable?.[side].label ?? '', text: cableEndText(row, side, view) }));
    const named = ends.filter((end) => (end.on !== null || end.text !== '') && end.label.trim() !== '').length;
    if (named < 2) {
      return ask('ROW_CABLE_ENDS', words.cableEnds(named), [
        { id: 'ends', label: 'Name both connectors', opens: 'field' },
        { id: 'out', label: A.cableOut, tells: words.tells.out, action: { type: 'out', row: row.key } },
        { id: 'fitted', label: A.cableFitted, action: { type: 'row-to-step', row: row.key, step: 'fitted' } },
      ]);
    }
    for (const end of ends) {
      if (end.on === null) return ask('ROW_CABLE_END_UNKNOWN', words.cableEndUnknown(end.text), [{ id: 'part', label: A.usePart, opens: 'field' }], end.side);
      const other = view.rows.get(end.on);
      if (!other || other.use?.as === 'noShape' || other.use?.as === 'out') return ask('ROW_CABLE_END_NO_SHAPE', words.cableEndNoShape(other?.name ?? ''), [{ id: 'part', label: A.usePart, opens: 'field' }], end.side);
      if (!fittedBefore(view, end.on, row.key)) {
        const at = view.stepOf.get(end.on) ?? 0;
        const later = draft.steps[at];
        if (at === stepAt || !later) return ask('ROW_CABLE_END_LATER', words.cableEndLaterSameStep(other.name), [{ id: 'part', label: A.usePart, opens: 'field' }], end.side);
        return ask('ROW_CABLE_END_LATER', words.cableEndLater(other.name, at + 1), [
          { id: 'go', label: A.goToStep(at + 1), opens: 'step', target: later.id },
          { id: 'move', label: A.moveToStep(at + 1), action: { type: 'row-to-step', row: row.key, step: later.id } },
        ], end.side);
      }
    }
  }

  // Anything else the reader said about this row.
  for (const each of view.notes) {
    if (each.note.line !== row.key || isQtyNote(each.note) || isTorqueNote(each.note)) continue;
    if (draft.answered[`NOTE_CHECK|${each.id}`] !== undefined) continue;
    return ask('NOTE_CHECK', each.note.message, [{ id: 'seen', label: A.seen, action: { type: 'answer', code: 'NOTE_CHECK', about: each.id } }], each.id);
  }
  return [];
}

/** True when a row can be looked at by the picture of a step: it has parts, and they are in place by then. */
function canLookAt(view: View, rowKey: string, stepIndex: number): boolean {
  const row = view.rows.get(rowKey);
  if (!row) return false;
  // A row that is still being asked about is not yet a reason to ask where to look: it has its own question.
  if (row.use === null || (row.use.as === 'parts' && (row.use.pieces.length === 0 || row.use.offered))) return true;
  if (row.use.as !== 'parts') return false;
  const at = view.stepOf.get(rowKey);
  return at === undefined || at <= stepIndex;
}

/** The questions of a step itself, without its rows': words, where to look, notes, a placed warning, and last its confirmation. */
export function stepQuestions(step: DraftStep, index: number, view: View): Question[] {
  const { draft } = view;
  const out: Question[] = [];
  const ask = (code: string, message: string, answers: Answer[], about?: string, more: Partial<Question> = {}) => out.push({ code, message, step: step.id, ...(about !== undefined ? { about } : {}), ...more, answers });
  const live = step.rows.map((key) => view.rows.get(key)).filter((row): row is DraftRow => row !== undefined && row.use?.as !== 'out');

  if (step.title.trim() === '') {
    const first = live.find((row) => row.name.trim() !== '');
    ask('STEP_NO_INSTRUCTION', words.stepNoInstruction(), [{ id: 'title', label: A.useThis, opens: 'field' }, ...(first ? [{ id: 'part-name', label: A.partName, tells: words.tells.titleWillRead(first.name), action: { type: 'title-from-part', step: step.id } as DraftAction }] : [])]);
  }

  // Where the picture looks when nothing in the step has a shape.
  // (A cable is drawn between its two connectors even when it has no shape of its own, so the picture knows where to look.)
  const shaped = live.some((row) => row.use?.as === 'parts' || row.use === null || isCableRow(row, view));
  if (!shaped) {
    const bad = step.at.find((key) => !canLookAt(view, key, index));
    if (step.at.length === 0) ask('STEP_WHERE', words.stepWhere(), [{ id: 'at', label: A.lookAt, opens: 'field' }]);
    else if (bad !== undefined) {
      const row = view.rows.get(bad);
      const later = row?.use?.as === 'parts' && (view.stepOf.get(bad) ?? -1) > index;
      ask('STEP_WHERE', later ? words.stepWhereLater(index + 1, row?.name ?? '') : words.stepWhereGone(index + 1, row?.name ?? ''), [{ id: 'at', label: A.lookAt, opens: 'field' }]);
    }
  }

  const fileStep = step.from !== null ? view.fileSteps.get(step.from) : undefined;
  fileStep?.flags.forEach((flag, at) => {
    if (flag.value === 'condition') return;
    const about = `f:${step.id}:${at}`;
    const code = flag.value === 'refers' ? 'STEP_REFERS' : 'NOTE_CHECK';
    if (draft.answered[`${code}|${about}`] !== undefined) return;
    const phrase = flag.at.from !== undefined && flag.at.to !== undefined ? flag.at.text.slice(flag.at.from, flag.at.to) : flag.at.text;
    if (flag.value === 'refers') {
      ask('STEP_REFERS', words.stepRefers(phrase), [{ id: 'edit', label: A.editWords, opens: 'words' }, { id: 'keep', label: A.keepWritten, action: { type: 'answer', code: 'STEP_REFERS', about } }], about);
    } else ask('NOTE_CHECK', words.stepTwoCables(), [{ id: 'seen', label: A.seen, action: { type: 'answer', code: 'NOTE_CHECK', about } }], about);
  });

  for (const each of view.notes) {
    const { note, id } = each;
    const mine = note.step !== undefined ? note.step === step.from : note.line !== undefined && step.rows.includes(note.line) && isTorqueNote(note);
    if (!mine || step.from === null) continue;
    if (isTorqueNote(note)) {
      const code = torqueCodeOf(note);
      if (draft.answered[`${code}|${id}`] !== undefined) continue;
      const typed: Answer = { id: 'value', label: A.useThis, opens: 'field' };
      // The answer that writes no torque says under itself that the guide will show none. It is called by what it does, "No torque
      // from this sentence" (in a spreadsheet: "this cell"): the step never held one from it. So for both kinds: a torque that could
      // not be read, and one that was read and is held back until it is checked (that one was called "Remove the torque").
      const from = sourceWord(draft.intake);
      const removed: Answer = { id: 'remove', label: A.noTorqueFrom(draft.intake?.input !== 'procedure'), tells: words.tells.noTorque, action: { type: 'answer', code, about: id } };
      if (note.check) {
        // Kind B, "check this torque": the first answer keeps the reading, exactly as it was read; then: type another, or remove it.
        const { reading, sentence, other } = note.check;
        const where = { ...(note.check.heading !== undefined ? { heading: note.check.heading } : {}), ...(note.check.unitHeading !== undefined ? { unitHeading: note.check.unitHeading } : {}) };
        const row = note.line !== undefined && step.rows.includes(note.line) ? note.line : null;
        // The button names the value and the unit it keeps, as the guide's own player will print them; so does the question, which is
        // worded here (not by the reader's note) so that the torque reads the same in every line of the card.
        // (A note that ends in a stop, "max.", "... printed on it.", is handed to the sentences without that stop: each sentence ends
        // in its own, and none ends in two. What "keep" writes is the reading as it was read, stop and all.)
        const said = { ...reading, ...(reading.note !== undefined ? { note: reading.note.replace(/\.+$/, '') } : {}) };
        const shown = words.torqueShown(said.value, said.unit, said.note);
        // (The button stays value and unit, with a short note such as "max"; a long note, a whole sentence of a sheet's Torque
        // note column, stands in the line under the button only.)
        const onButton = said.note !== undefined && said.note.length > LONG_NOTE ? words.torqueShown(said.value, said.unit) : shown;
        const kept: Answer = { id: 'keep', label: A.keepTorque(onButton), tells: words.tells.torqueWill(shown), action: { type: 'torque', step: step.id, index: step.torque.length, value: { ...reading, row }, about: id } };
        const another: Answer = { ...typed, label: A.useOtherTorque };
        const self = note.check.self === true;
        // (The self check has no other sentence to quote: its question is about the torque's own sentence, and asks "Is that right?".)
        const message = words.torqueCheck({ reading: said, sentence, other, ...(self ? { self: true as const } : {}), ...where }, from);
        ask(STEP_TORQUE_CHECK, message, [kept, another, removed], id, { unit: reading.unit, check: { reading, sentence, other, ...(self ? { self: true as const } : {}), ...where } });
      } else if (note.mayNotBeTorque) {
        // The sentence may not be about tightening at all: the safe answer comes first, and no unit is chosen from it.
        ask(STEP_TORQUE, note.message, [removed, typed], id, { unit: null, mayNotBeTorque: true });
      } else ask(STEP_TORQUE, note.message, [typed, removed], id, { unit: note.unit ?? null });
    } else if (note.line === undefined || !view.rows.has(note.line)) {
      if (draft.answered[`NOTE_CHECK|${id}`] !== undefined) continue;
      ask('NOTE_CHECK', note.message, [{ id: 'seen', label: A.seen, action: { type: 'answer', code: 'NOTE_CHECK', about: id } }], id);
    }
  }

  for (const key of step.before) {
    const callout = ownOf(draft.callouts, key);
    if (!callout || callout.placed === undefined || callout.placedOk) continue;
    if (callout.placed === 'first' || index === 0) {
      ask('CALLOUT_PLACED', words.calloutFirst(callout.level), [{ id: 'yes', label: A.yesAtStep(index + 1), action: { type: 'callout-place', key, step: step.id } }], key);
    } else {
      const before = draft.steps[index - 1];
      ask('CALLOUT_PLACED', words.calloutPlaced(callout.level, index, index + 1), [
        { id: 'yes', label: A.yesAtStep(index + 1), action: { type: 'callout-place', key, step: step.id } },
        ...(before ? [{ id: 'before', label: A.showAtStep(index), action: { type: 'callout-place', key, step: before.id } as DraftAction }] : []),
      ], key);
    }
  }

  if (!step.confirmed && (step.origin === 'suggested' || step.origin === 'read')) {
    ask(step.origin === 'suggested' ? 'STEP_SUGGESTED' : 'STEP_READ', step.origin === 'suggested' ? words.stepSuggested() : words.stepRead(), [{ id: 'right', label: A.stepRight, action: { type: 'confirm-step', step: step.id, value: true } }]);
  }
  return out;
}

export interface UnnamedKind {
  /** The kind's id. */
  kind: string;
  cad: string | null;
  pn: string | null;
  /** Part indices no row holds. */
  parts: number[];
  /** Pieces of the kind no row holds. */
  pieces: number;
  /** A step whose text mentions this part while none of its rows uses it. */
  mentioned?: { step: string; number: number; answered: boolean };
}

/**
 * After the author matches a row by hand to a whole kind of part, the page asks once whether the
 * name should be remembered in this draft. Null when there is nothing to ask: the row was not
 * matched by hand, it is a sub-assembly or a part inside a ready-built piece, the name is already
 * remembered, or the question was answered.
 */
export function aliasOffer(draft: DraftFile, rowKey: string, kinds: readonly Kind[]): { message: string; yes: DraftAction; no: DraftAction } | null {
  const row = draft.rows.find((each) => each.key === rowKey);
  if (!row || row.use?.as !== 'parts' || !row.edited.includes('use') || draft.answered[`ALIAS|${row.key}`] !== undefined) return null;
  const kind = kindIndex(kinds).byId.get(row.use.kind);
  if (!kind || kind.inside !== null) return null;
  const rowWords = nameWords(row.said.name ?? row.name);
  const said = rowWords.length > 0 ? rowWords.join(' ') : pnKey(row.said.pn ?? '');
  if (said === '' || draft.aliases.some((alias) => alias.said === said)) return null;
  return { message: words.aliasAsk(row.name || row.pn || '', kind.cad ?? 'this part'), yes: { type: 'alias', row: row.key, remember: true }, no: { type: 'alias', row: row.key, remember: false } };
}

/** The rows a step's picture can look at: those with a shape that are in place by that step. For the list under STEP_WHERE. */
export function lookAtChoices(draft: DraftFile, parts: PartsFile, kinds: readonly Kind[], stepId: string): { row: string; name: string }[] {
  const view = viewOf(draft, parts, kinds);
  const index = draft.steps.findIndex((step) => step.id === stepId);
  if (index < 0) return [];
  return view.inOrder.filter((row) => row.use?.as === 'parts' && row.use.pieces.length > 0 && !row.use.offered && (view.stepOf.get(row.key) ?? -1) <= index).map((row) => ({ row: row.key, name: row.name }));
}

/** The rows a cable can plug into: those with a shape that are in place before the cable. For the lists under the cable questions. */
export function cableEndChoices(draft: DraftFile, parts: PartsFile, kinds: readonly Kind[], cableRow: string): { row: string; name: string }[] {
  const view = viewOf(draft, parts, kinds);
  return view.inOrder.filter((row) => row.key !== cableRow && row.use?.as === 'parts' && row.use.pieces.length > 0 && !row.use.offered && fittedBefore(view, row.key, cableRow)).map((row) => ({ row: row.key, name: row.name }));
}

/** The parts of the model no row holds, kind by kind, for the open list "parts not in your file". */
export function partsNotMentioned(draft: DraftFile, parts: PartsFile, kinds: readonly Kind[]): UnnamedKind[] {
  const view = viewOf(draft, parts, kinds);
  const out: UnnamedKind[] = [];
  const stepWords = draft.intake?.input === 'procedure' ? draft.steps.map((step) => new Set(nameWords(`${step.title} ${step.text ?? ''}`))) : [];
  for (const kind of kinds) {
    if (kind.inside !== null) continue;
    const free: number[] = [];
    let pieces = 0;
    kind.partsOf.forEach((indices) => {
      const open = indices.filter((part) => !view.taken.has(part));
      if (open.length === 0) return;
      free.push(...open);
      pieces += 1;
    });
    if (free.length === 0) continue;
    const entry: UnnamedKind = { kind: kind.id, cad: kind.cad, pn: kind.pn, parts: free, pieces };
    for (let at = 0; at < stepWords.length && !entry.mentioned; at++) {
      const said = stepWords[at];
      const step = draft.steps[at];
      if (!said || !step) continue;
      const named = kind.names.some((list) => list.length > 0 && list.every((word) => said.has(word)));
      const used = step.rows.some((key) => view.rows.get(key)?.use?.as === 'parts' && (view.rows.get(key)?.use as { kind: string }).kind === kind.id);
      if (named && !used) entry.mentioned = { step: step.id, number: at + 1, answered: draft.answered[`MENTIONED|${kind.id}|${step.id}`] !== undefined };
    }
    out.push(entry);
  }
  return out;
}

/** Where the rows that need the author again are: the steps by number and title, and "what arrives fitted". */
function reopenedPlaces(draft: DraftFile, keys: readonly string[]): string[] {
  const open = new Set(keys);
  const out: string[] = [];
  if (draft.fitted.some((key) => open.has(key))) out.push('what arrives fitted');
  draft.steps.forEach((step, i) => {
    if (step.rows.some((key) => open.has(key))) out.push(`step ${i + 1} "${step.title}"`);
  });
  return out;
}

/** Every open question of a draft, in the order of the review. */
export function openQuestions(draft: DraftFile, parts: PartsFile, kinds: readonly Kind[]): Question[] {
  const view = viewOf(draft, parts, kinds);
  kindIndex(kinds);
  const out: Question[] = [];

  const reopened = (draft.reopened ?? []).filter((key) => view.rows.get(key)?.by === null);
  if (reopened.length > 0) out.push({ code: 'MODEL_CHANGED', message: words.modelChanged(reopened.length, reopenedPlaces(draft, reopened)), answers: [{ id: 'first', label: A.showFirst, opens: 'row', target: reopened[0] ?? '' }] });

  // What arrives fitted.
  const fitted = draft.fitted.map((key) => view.rows.get(key)).filter((row): row is DraftRow => row !== undefined && row.use?.as !== 'out');
  if (!draft.fittedConfirmed && fitted.length > 0) {
    out.push({ code: 'FITTED_SUGGESTED', message: words.fittedSuggested(fitted.map((row) => row.name || row.pn || 'a row with no name')), answers: [{ id: 'yes', label: A.yesFitted(fitted.length), action: { type: 'fitted-ok' } }, { id: 'move', label: A.moveToAStep, opens: 'row', target: fitted[0]?.key ?? '' }] });
  }
  for (const row of fitted) out.push(...rowQuestions(row, view));

  // Step by step.
  draft.steps.forEach((step, index) => {
    for (const key of step.rows) {
      const row = view.rows.get(key);
      if (row) out.push(...rowQuestions(row, view));
    }
    out.push(...stepQuestions(step, index, view));
  });

  // The whole guide.
  for (const row of draft.rows) if (!view.stepOf.has(row.key)) out.push(...rowQuestions(row, view));
  if (draft.title.trim() === '') out.push({ code: 'GUIDE_NO_TITLE', message: words.guideNoTitle(), answers: [{ id: 'title', label: A.useName, opens: 'field' }] });
  if (draft.steps.length === 0) out.push({ code: 'GUIDE_NO_STEPS', message: words.guideNoSteps(), answers: [{ id: 'add', label: A.addStep, action: { type: 'add-step', after: null } }] });
  const stepKeys = new Set(draft.steps.map((step) => step.from));
  for (const { id, note } of view.notes) {
    const aboutRow = note.line !== undefined && view.rows.has(note.line);
    const aboutStep = note.step !== undefined && stepKeys.has(note.step);
    if (aboutRow || aboutStep || isQtyNote(note) || draft.answered[`NOTE_CHECK|${id}`] !== undefined) continue;
    if (isTorqueNote(note) && note.line !== undefined) continue;
    out.push({ code: 'NOTE_CHECK', message: note.message, about: id, answers: [{ id: 'seen', label: A.seen, action: { type: 'answer', code: 'NOTE_CHECK', about: id } }] });
  }
  if (!draft.restFitted) {
    const unnamed = partsNotMentioned(draft, parts, kinds);
    const count = unnamed.reduce((sum, each) => sum + each.parts.length, 0);
    if (count > 0) {
      const waiting = unnamed.some((each) => each.mentioned && !each.mentioned.answered);
      out.push({ code: 'PARTS_NOT_MENTIONED', message: words.partsNotMentioned(count), answers: [waiting ? { id: 'rest', label: A.restFitted, tells: 'Answer the parts a step mentions first.', opens: 'field' } : { id: 'rest', label: A.restFitted, action: { type: 'rest-fitted' } }] });
    }
  }
  return out;
}

/** One open item as a line of a list in which no card is in sight: what it is about first, then what is open. */
export interface OpenLine {
  text: string;
  question: Question;
  /** Its place among the open questions. */
  index: number;
}

/** Many steps with the same thing open, as one line of a list; each of them is still listed under it. */
export interface OpenGroup {
  text: string;
  code: string;
  items: OpenLine[];
}

const GROUPED = ['STEP_NO_INSTRUCTION', 'STEP_SUGGESTED', 'STEP_READ'];

/**
 * The line of one open item for "To do" and "Finish": "Arrives fitted – Screw M3 x 4 mm: This row
 * needs 6 of the 42 in the model.", "Step 7 – no instruction yet". A sentence about the whole guide
 * names what it is about by itself, and stands as it is.
 */
/**
 * What a step is called in a list in which its card is not in sight ("Steps", the lists of steps
 * to move to, "To do", "Finish"): its instruction, or, while it has none, its first row:
 * "Mainboard (no instruction yet)". In a parts-list draft no step has an instruction at first, and
 * the steps could not be told apart. `lead`: the name starts a line.
 */
export function stepName(draft: DraftFile, index: number, lead = false): string {
  const step = draft.steps[index];
  if (!step) return '';
  if (step.title.trim() !== '') return step.title;
  return words.list.stepUntitled(firstRowName(draft, index), lead);
}

/** The name of the first row of a step that has one ('' when the step has no row, or none with a name or a number). */
function firstRowName(draft: DraftFile, index: number): string {
  for (const key of draft.steps[index]?.rows ?? []) {
    const row = draft.rows.find((each) => each.key === key);
    const name = row?.name.trim() || row?.pn || '';
    if (name !== '') return name;
  }
  return '';
}

export function openLine(draft: DraftFile, question: Question): string {
  const L = words.list;
  const stepAt = question.step !== undefined ? draft.steps.findIndex((step) => step.id === question.step) : -1;
  if (question.row !== undefined) {
    const row = draft.rows.find((each) => each.key === question.row);
    const at = draft.steps.findIndex((step) => step.rows.includes(question.row ?? ''));
    const where = draft.fitted.includes(question.row) ? L.fitted : at >= 0 ? L.step(at + 1) : L.noStep;
    return L.row(where, row?.name || row?.pn || '', question.message);
  }
  const step = stepAt >= 0 ? draft.steps[stepAt] : undefined;
  if (!step) return question.message;
  if (question.code === 'STEP_NO_INSTRUCTION') return L.stepNoInstruction(stepAt + 1, firstRowName(draft, stepAt));
  if (question.code === 'STEP_SUGGESTED') return L.stepSuggested(stepAt + 1, stepName(draft, stepAt));
  if (question.code === 'STEP_READ') return L.stepRead(stepAt + 1, stepName(draft, stepAt));
  return L.stepItem(stepAt + 1, stepName(draft, stepAt), question.message);
}

/** Every open item as a line, in the order of the review. */
export function openLines(draft: DraftFile, questions: readonly Question[]): OpenLine[] {
  return questions.map((question, index) => ({ text: openLine(draft, question), question, index }));
}

/**
 * The same lines with the ones that repeat from step to step drawn together: "32 steps have no
 * instruction yet" is one line, and stands where the first of them stood. Fewer than `least` of
 * a sort are left as they are.
 */
export function groupedLines(draft: DraftFile, questions: readonly Question[], least = 3): (OpenLine | OpenGroup)[] {
  const lines = openLines(draft, questions);
  const count = new Map<string, number>();
  for (const line of lines) if (GROUPED.includes(line.question.code)) count.set(line.question.code, (count.get(line.question.code) ?? 0) + 1);
  const groups = new Map<string, OpenGroup>();
  const out: (OpenLine | OpenGroup)[] = [];
  for (const line of lines) {
    const code = line.question.code;
    const n = count.get(code) ?? 0;
    if (n < least) {
      out.push(line);
      continue;
    }
    let group = groups.get(code);
    if (!group) {
      group = { text: words.list.group(code, n), code, items: [] };
      groups.set(code, group);
      out.push(group);
    }
    group.items.push(line);
  }
  return out;
}

/** The checker's sentence with the row's and the step's own names in place of binding keys and step ids. */
export function namedProblem(problem: GuideProblem, draft: DraftFile): string {
  let text = problem.message;
  const swap = (from: string, to: string) => {
    if (from !== '') text = text.split(from).join(to);
  };
  for (const step of draft.steps) swap(` ("${step.id}")`, '');
  const named: [string, string][] = [];
  for (const row of draft.rows) named.push([row.bindingKey, row.name || row.pn || 'a row with no name']);
  for (const step of draft.steps) named.push([step.id, step.title || 'a step with no instruction']);
  for (const [key, tool] of Object.entries(draft.tools)) named.push([key, tool.name]);
  for (const [key, callout] of Object.entries(draft.callouts)) named.push([key, callout.text]);
  named.sort((a, b) => b[0].length - a[0].length);
  for (const [key, name] of named) swap(`"${key}"`, `"${name}"`);
  return text;
}

/** Ready: no open question, and the finished guide passes the viewer's own check. */
export function isReady(draft: DraftFile, parts: PartsFile, kinds: readonly Kind[]): { ready: boolean; open: Question[]; faults: GuideProblem[] } {
  const open = openQuestions(draft, parts, kinds);
  if (open.length > 0) return { ready: false, open, faults: [] };
  const faults = checkGuide(buildGuide(draft, parts, 'final').guide, parts).filter((problem) => problem.level === 'fail');
  return { ready: faults.length === 0, open, faults };
}

const squeezedName = (text: string): string =>
  text
    .normalize('NFKC')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

/**
 * What the model has for a row, whatever the row was made: the kinds that carry its part number;
 * else the kinds whose CAD name holds that number (as the matcher finds it); else the one kind or
 * sub-assembly its "Name in the CAD file" cell names exactly (an exporter's ending set aside); else, for a row
 * with no number, the one kind whose name is the row's name, word for word. `pieces` is how many of it the model has
 * (a ready-built piece counts once), `said` what the model calls it. Null when the model has none.
 */
function inModel(row: DraftRow, cadName: string | undefined, view: View): { by: 'pn' | 'cad-name' | 'name'; said: string; pieces: number } | null {
  const count = (kinds: readonly Kind[]): number => kinds.reduce((sum, kind) => sum + kind.pieces.length, 0);
  const key = row.said.pn !== undefined ? pnKey(row.said.pn) : '';
  const byNumber = key === '' ? [] : (view.index.byPn.get(key) ?? []).filter((kind) => kind.inside === null);
  if (byNumber.length > 0 && row.said.pn !== undefined) return { by: 'pn', said: row.said.pn, pieces: count(byNumber) };
  const loose = view.kinds.filter((kind) => kind.inside === null);
  // (As the matcher: else the number written inside the CAD name of one kind of part.)
  const inName = key === '' || row.said.pn === undefined ? [] : kindsWithPnInName(row.said.pn, loose);
  const holder = inName[0];
  if (inName.length === 1 && holder) return { by: 'cad-name', said: holder.cad ?? row.said.pn ?? '', pieces: holder.pieces.length };
  if (inName.length > 1 && row.said.pn !== undefined) return { by: 'pn', said: row.said.pn, pieces: count(inName) };
  const asked = cadName !== undefined ? squeezedName(cadName) : '';
  if (asked !== '' && cadName !== undefined) {
    // (As the matcher reads that cell: the CAD name, the CAD name without the part number it starts with, or the name of one piece,
    // each also with the exporter's ending set aside.)
    const same = cadNameIs(cadName);
    const tail = (kind: Kind): string => (kind.cad !== null && kind.pn !== null && kind.cad.toUpperCase().startsWith(kind.pn.toUpperCase()) ? squeezedName(kind.cad.slice(kind.pn.length)) : '');
    const hits = loose.filter((kind) => (kind.cad !== null && (same(kind.cad) || tail(kind) === asked)) || kind.inst.some((inst) => inst !== null && same(inst)));
    const hit = hits[0];
    if (hits.length === 1 && hit) return { by: 'cad-name', said: hit.cad ?? cadName ?? '', pieces: hit.pieces.length };
    const groups = hits.length === 0 ? view.index.groups.filter((group) => (group.cad !== null && squeezedName(group.cad) === asked) || (group.inst !== null && squeezedName(group.inst) === asked)) : [];
    const group = groups[0];
    if (groups.length === 1 && group) return { by: 'cad-name', said: group.cad ?? cadName ?? '', pieces: 1 };
  }
  // By name only for a row that gives no number: a number that is not the model's is never overruled by a name (as in the matcher).
  const mine = key === '' ? nameWords(row.said.name ?? row.name) : [];
  if (mine.length === 0) return null;
  const sign = [...mine].sort().join(' ');
  const named = loose.filter((kind) => kind.names.some((list) => [...list].sort().join(' ') === sign));
  const one = named[0];
  return named.length === 1 && one ? { by: 'name', said: one.cad ?? plainName(one), pieces: one.pieces.length } : null;
}

/** What is worth a look and holds nothing up: the checker's warnings, rows matched by name, conditions, and what the reader noted. */
export function worthChecking(draft: DraftFile, parts: PartsFile, kinds: readonly Kind[]): { code: string; message: string; step?: string; row?: string }[] {
  const view = viewOf(draft, parts, kinds);
  const out: { code: string; message: string; step?: string; row?: string }[] = [];
  const keyRow = new Map(draft.rows.map((row) => [row.bindingKey, row.key]));
  // The number is the model's with something more that the model's does not have (a revision, a label): it stays as the file wrote it.
  const spelling = new Map<string, { code: string; message: string }>();
  for (const row of draft.rows) {
    if (row.use?.as !== 'parts' || row.pn === null || row.pnFrom !== 'file') continue;
    const modelPn = view.index.byId.get(row.use.kind)?.pn;
    if (!modelPn || pnKey(row.pn) !== pnKey(modelPn) || sameSpelling(row.pn, modelPn)) continue;
    const revision = pnRevision(row.pn);
    spelling.set(row.key, { code: revision !== null ? 'PN_REVISION' : 'PN_WRITTEN_OTHERWISE', message: revision !== null ? words.pnRevision(row.pn, modelPn) : words.pnWrittenOtherwise(row.pn, modelPn) });
  }
  const built = buildGuide(draft, parts, 'preview').guide;
  if (built.steps.length > 0) {
    for (const problem of checkGuide(built, parts)) {
      if (problem.level !== 'warn') continue;
      const row = problem.binding !== undefined ? keyRow.get(problem.binding) : undefined;
      // (The checker's "the part number differs" is said once: by the line that says how it differs.)
      if (problem.code === 'PN_DIFFERS' && row !== undefined && spelling.has(row)) continue;
      out.push({ code: problem.code, message: namedProblem(problem, draft), ...(problem.step !== undefined ? { step: problem.step } : {}), ...(row !== undefined ? { row } : {}) });
    }
  }
  for (const row of view.inOrder) {
    if (row.use?.as !== 'parts' || row.use.how !== 'name' || row.by !== 'tool') continue;
    const at = view.stepOf.get(row.key);
    const step = at !== undefined && at >= 0 ? draft.steps[at] : undefined;
    out.push({ code: 'MATCHED_BY_NAME', message: words.matchedByName(row.name, view.index.byId.get(row.use.kind)?.cad ?? '', row.use.score ?? 0), ...(step ? { step: step.id } : {}), row: row.key });
  }
  draft.steps.forEach((step, index) => {
    const fileStep = step.from !== null ? view.fileSteps.get(step.from) : undefined;
    for (const flag of fileStep?.flags ?? []) {
      if (flag.value !== 'condition') continue;
      const phrase = flag.at.from !== undefined && flag.at.to !== undefined ? flag.at.text.slice(flag.at.from, flag.at.to) : flag.at.text;
      out.push({ code: 'CONDITION', message: words.condition(index + 1, phrase), step: step.id });
    }
  });
  for (const row of draft.rows) {
    const line = view.lines.get(row.key);
    if (line?.from && line.cable) out.push({ code: 'CABLE_FROM_IGNORED', message: words.cableFromIgnored(row.name), row: row.key });
    const at = view.stepOf.get(row.key);
    const step = at !== undefined && at >= 0 ? draft.steps[at] : undefined;
    const where = { ...(step ? { step: step.id } : {}), row: row.key };
    // The file's own word made the row "not in the 3D model", yet the model has it: by its number (a ready-built piece
    // carries its number on the piece, not on the parts inside it), by its "Name in the CAD file" cell, or by its exact name.
    // How many the model has is counted in pieces: a ready-built piece is one.
    if (row.use?.as === 'noShape' && line?.noShape) {
      const has = inModel(row, line.cadName?.value, view);
      if (has?.by === 'pn') out.push({ code: 'NOSHAPE_BUT_IN_MODEL', message: words.noShapeButInModel(row.name || has.said, has.said, has.pieces), ...where });
      else if (has) out.push({ code: 'NOSHAPE_BUT_IN_MODEL', message: words.noShapeButNamed(row.name || has.said, has.said, has.pieces), ...where });
    }
    const written = spelling.get(row.key);
    if (written) out.push({ ...written, ...where });
  }
  // The guide's name came from a line that is not a "Title:" line, and is still that name.
  const title = draft.intake?.about.title;
  if (title && title.rule.endsWith(OTHER_LABEL) && draft.title === title.value) out.push({ code: 'TITLE_FROM_LABEL', message: words.titleFromLabel(title.at.place, title.at.text) });
  for (const note of draft.intake?.notes ?? []) if (note.level === 'info') out.push({ code: note.code, message: note.message, ...(note.line !== undefined ? { row: note.line } : {}) });
  out.push(...modelNotes(draft, view));
  return out;
}

/** The two notes about a parts list that need the model: rows that are parts of a ready-built piece, and a total that differs. */
function modelNotes(draft: DraftFile, view: View): { code: string; message: string; row?: string }[] {
  const out: { code: string; message: string; row?: string }[] = [];
  if (draft.intake?.input !== 'bom') return out;
  // Rows that stand under a ready-built piece and name a part inside it: the tool set them aside, and says so.
  const inside = new Map<string, number[]>();
  for (const row of draft.rows) {
    const first = row.match.candidates[0];
    const kind = first ? view.index.byId.get(first.kind) : undefined;
    const line = view.lines.get(row.key);
    if (!kind?.inside || row.use?.as !== 'out' || row.by !== 'tool' || line?.parent === undefined || line.at.row === undefined) continue;
    const list = inside.get(kind.inside);
    if (list) list.push(line.at.row);
    else inside.set(kind.inside, [line.at.row]);
  }
  for (const [built, rows] of inside) out.push({ code: 'BOM_CHILD', message: words.bomChild(rows, view.index.byId.get(built)?.cad ?? 'a ready-built piece') });
  // Fasteners listed under several numbers whose total is not the model's.
  const heads = new Map<string, { sum: number; numbers: Set<string> }>();
  for (const line of draft.intake.lines) {
    const head = nameWords(line.name?.value ?? '').find((word) => ['screw', 'bolt', 'nut', 'washer', 'standoff', 'rivet'].includes(word));
    if (!head || !line.pn || !line.qty) continue;
    const entry = heads.get(head) ?? { sum: 0, numbers: new Set<string>() };
    entry.sum += line.qty.value;
    entry.numbers.add(pnKey(line.pn.value));
    heads.set(head, entry);
  }
  for (const [head, entry] of heads) {
    if (entry.numbers.size < 2) continue;
    const mine = view.kinds.filter((kind) => kind.inside === null && kind.class === 'fastener' && kind.names.some((list) => list.includes(head)));
    const have = mine.reduce((sum, kind) => sum + kind.pieces.length, 0);
    if (have === 0 || have === entry.sum) continue;
    const pns = [...new Set(mine.map((kind) => kind.pn))];
    out.push({ code: 'TOTAL_DIFFERS', message: words.totalDiffers(entry.sum, head, entry.numbers.size, have, pns.length === 1 ? (pns[0] ?? null) : null) });
  }
  return out;
}
