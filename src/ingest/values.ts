/**
 * The value readers: a quantity, a torque, a yes, a side, a list, sentences, a callout.
 *
 * Each one reads what is written exactly, or refuses with a code. None of them repairs: "1,000"
 * is not read as 1000 or as 1, it is refused as unclear, and the author is asked.
 */
import { wordTable } from './table';
import type { Callout, Direction, Torque } from '../schema/guide';
import { foldWidth, namesTorqueUnit, parseTorqueCell, readPiece, sentences, stepReads, type StepPiece, type TorqueRead } from './torque';
import { AS_REQUIRED_WORDS, COUNT_UNITS, MEASURE_UNITS, NOT_FITTED_WORDS, NUMBER_WORDS, PACK_WORDS, SIGNAL_WORDS } from './lexicon';

/** A value read from a text, or the reason it was refused. `from` and `to` are the characters of `text` it was read from. */
export type Read<T> =
  | { ok: true; value: T; rule: string; from: number; to: number; /** Codes of things to tell the author: DECIMAL_COMMA. */ notes?: string[] }
  | { ok: false; code: string; seen: string };

const refuse = (code: string, seen: string): { ok: false; code: string; seen: string } => ({ ok: false, code, seen });

const singular = (word: string): string => (word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word);

/**
 * A quantity: a whole number of parts.
 *
 *   4, 04, 4.0, x4, 4x, ×16, (4), Qty: 4     qty.number
 *   4 ea, 4EA., 4 pcs, 4 off                 qty.number-unit
 *   two, both, a pair ... twenty             qty.word        ("nine (9)" when the two agree)
 *   1 syringe, 2 bags                        qty.pack        (with the unit, singular)
 * Refused: 1,000 and 1.000 (QTY_UNCLEAR), 0 (QTY_ZERO), AR, as required, TBD, -, 1.5 m, 0.5, 5 ml
 * (QTY_NOT_COUNT), DNP, not fitted (QTY_NOT_FITTED), 4-6, 4 to 6 (QTY_RANGE), 2 per GPU, 2/unit
 * (QTY_PER), nine (8) (QTY_TWO_VALUES), anything else (QTY_UNREADABLE).
 */
export function parseQty(text: string): Read<{ n: number; unit: string | null }> {
  const seen = text.trim();
  // Full-width digits are digits; a raised "²" and a circled "①" are not, and are never read as one ("4²" is not 42).
  let work = foldWidth(seen).toLowerCase();
  if (work === '') return refuse('QTY_UNREADABLE', seen);
  if (NOT_FITTED_WORDS.includes(work)) return refuse('QTY_NOT_FITTED', seen);
  if (AS_REQUIRED_WORDS.includes(work)) return refuse('QTY_NOT_COUNT', seen);
  const done = (n: number, rule: string, unit: string | null = null): Read<{ n: number; unit: string | null }> =>
    n === 0 ? refuse('QTY_ZERO', seen) : { ok: true, value: { n, unit }, rule, from: text.indexOf(seen), to: text.indexOf(seen) + seen.length };

  work = work.replace(/^(?:qty|quantity|count)\s*[:=.]?\s*/, '');
  const wrapped = /^\((.*)\)$/.exec(work);
  if (wrapped) work = (wrapped[1] ?? '').trim();

  // "nine (9)" and "9 (nine)": both must say the same.
  const twice = /^([a-z][a-z ]*?)\s*\(\s*(\d+)\s*\)$/.exec(work) ?? /^(\d+)\s*\(\s*([a-z][a-z ]*?)\s*\)$/.exec(work);
  if (twice) {
    const [first, second] = [twice[1] ?? '', twice[2] ?? ''];
    const word = /^\d+$/.test(first) ? second : first;
    const digits = Number(/^\d+$/.test(first) ? first : second);
    const worth = NUMBER_WORDS[word];
    if (worth === undefined) return refuse('QTY_UNREADABLE', seen);
    return worth === digits ? done(worth, 'qty.word') : refuse('QTY_TWO_VALUES', seen);
  }

  if (/^\d+(?:[.,]\d+)?\s*(?:-|–|—|to)\s*\d+(?:[.,]\d+)?(?:\s*[a-z.]+)?$/.test(work)) return refuse('QTY_RANGE', seen);
  if (/\bper\b/.test(work) || /^\d+\s*\/\s*[a-z]/.test(work)) return refuse('QTY_PER', seen);
  if (/^\d{1,3}[.,]\d{3}$/.test(work)) return refuse('QTY_UNCLEAR', seen);

  const times = /^[x×]\s*(\d+)$/.exec(work) ?? /^(\d+)\s*[x×]$/.exec(work);
  if (times) return done(Number(times[1]), 'qty.number');
  if (/^\d+$/.test(work)) return done(Number(work), 'qty.number');
  if (/^\d+\.0+$/.test(work)) return done(Math.trunc(Number(work)), 'qty.number');
  if (/^\d+[.,]\d+$/.test(work)) return refuse('QTY_NOT_COUNT', seen);

  const worth = NUMBER_WORDS[work];
  if (worth !== undefined) return done(worth, 'qty.word');

  const withUnit = /^(\d+(?:[.,]\d+)?|[a-z]+)\s*([a-z][a-z.]*)$/.exec(work);
  if (withUnit) {
    const amount = withUnit[1] ?? '';
    const unit = (withUnit[2] ?? '').replace(/\.+$/, '').replace(/\./g, '');
    const whole = /^\d+$/.test(amount) ? Number(amount) : NUMBER_WORDS[amount];
    if (MEASURE_UNITS.includes(unit)) return /^\d/.test(amount) ? refuse('QTY_NOT_COUNT', seen) : refuse('QTY_UNREADABLE', seen);
    if (whole === undefined) return /^\d/.test(amount) && (COUNT_UNITS.includes(unit) || PACK_WORDS.includes(singular(unit))) ? refuse('QTY_NOT_COUNT', seen) : refuse('QTY_UNREADABLE', seen);
    if (COUNT_UNITS.includes(unit)) return done(whole, /^\d/.test(amount) ? 'qty.number-unit' : 'qty.word');
    if (PACK_WORDS.includes(singular(unit))) return done(whole, 'qty.pack', singular(unit));
  }
  return refuse('QTY_UNREADABLE', seen);
}

// ---- torque ----

export { foldTorqueUnit, foldWidth, goesOnFromAbove, instructionWord, judgeStep, torqueLabelIn, torqueValuesIn, limitOfNote, looksLikeTorqueUnit, namesTorqueUnit, oneUnitOf, parseTorqueCell, parseTorqueSentence, parseUnitCell, readPiece, sentences, shownOf, stepReads, TORQUE_CHECK, torquesAgree, unitValues, unitsNamed, withoutUnits } from './torque';
export type { PieceKind, StepAsk, StepPiece, StepTorque, TorqueCheck, TorqueRead } from './torque';

/**
 * Every torque of a text, in order. The reader itself is in torque.ts: it reads by a grammar, and
 * writes a torque only when the grammar has accounted for what stands around the value.
 *
 * With `unitHint` (the unit of a heading or of a unit column) the text is a Torque cell of a step
 * spreadsheet, and every character of it must be accounted for (parseTorqueCell). Without one the
 * text is read as the words of one step: sentence by sentence by the closed rules of prose (R1 to
 * R3: readPiece), and then the sentences are judged together (R4 and R5: judgeStep). One torque
 * said twice is written once; the least and the most are a range; two torques are written only
 * when each says what it is for.
 *
 * The unit is folded to one of the guide's five and never converted. "0,6" is read as 0.6 and says
 * so (notes: DECIMAL_COMMA). "0.6 ± 0.05 Nm" keeps "± 0.05" as the torque's note, "max 0.8 Nm"
 * keeps "max", and "2 Nm + 90°" keeps the turn. "0.6 N·m (5.3 in-lb)" is one torque, in the first
 * unit, when the two agree within 3 in 100.
 *
 * Refused, never guessed. Kind A, "could not be read": a range (TORQUE_RANGE), no unit
 * (TORQUE_NO_UNIT), a unit this tool does not carry (TORQUE_UNIT_UNKNOWN), a number that could be
 * read two ways (TORQUE_UNCLEAR), two values that are not the same (TORQUE_UNITS_DISAGREE), zero
 * (TORQUE_ZERO), a fraction (TORQUE_FRACTION), a sign in front (TORQUE_SIGN), and anything else
 * that holds a torque unit and was not understood (TORQUE_UNREADABLE). Kind B, "check this torque"
 * (TORQUE_CHECK): the torque's own sentence was understood and another sentence of the text may
 * bear on it; the refusal carries the reading (`check`). A text with no torque unit in it: an
 * empty list.
 */
export function parseTorque(text: string, unitHint?: Torque['unit']): TorqueRead[] {
  if (unitHint) return parseTorqueCell(text, unitHint);
  // (The number of a list at the head of a line, with a sentence behind it that names no torque, is no sentence: "1. Fit the lid."
  // Not "1. 5 Nm" and not "1. Max. 2 Nm": there the number may be the head of the value.)
  const parts = sentences(text, true).filter((part, index, all) => {
    const next = all[index + 1];
    const heads = /^\(?\d{1,3}[.)]$/.test(part.text) && /^\s*$/.test(text.slice(text.lastIndexOf('\n', part.from - 1) + 1, part.from));
    return !(heads && next !== undefined && !text.slice(part.to, next.from).includes('\n') && /^\p{L}/u.test(next.text) && !namesTorqueUnit(next.text));
  });
  const pieces: StepPiece[] = [];
  for (const part of parts) pieces.push(readPiece(part.text, 'sentence', pieces[pieces.length - 1] ?? null, parts.length === 1));
  return stepReads(
    pieces,
    parts.map((part) => part.from),
  );
}

// ---- small readers ----

/** A cell that holds several values: one per line, and for tools also one per semicolon. Never split at a comma. */
export function splitList(text: string, on: 'lines' | 'lines-and-semicolons'): string[] {
  return text
    .split(on === 'lines' ? /\r?\n/ : /\r?\n|;/)
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter((part) => part !== '');
}

/** yes, y, true, x, 1 are true; no, n, false, 0 and "-" are false; anything else (an empty cell too) is null. */
export function parseYes(text: string): boolean | null {
  const work = text.normalize('NFKC').trim().toLowerCase();
  if (['yes', 'y', 'true', 'x', '1', '✓', '✔'].includes(work)) return true;
  if (['no', 'n', 'false', '0', '-'].includes(work)) return false;
  return null;
}

const SIDES: Readonly<Record<string, Direction>> = wordTable({ above: 'above', top: 'above', below: 'below', bottom: 'below', underneath: 'below', front: 'front', rear: 'rear', back: 'rear', left: 'left', right: 'right' });

/** The side a part comes in from: above/top, below/bottom, front, rear/back, left, right ("from the front" too). */
export function parseSide(text: string): Direction | null {
  const work = text
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/^from\s+/, '')
    .replace(/^the\s+/, '')
    .replace(/[.\s]+$/, '');
  return SIDES[work] ?? null;
}

const SIGNAL = new RegExp(`^(\\s*)(${Object.keys(SIGNAL_WORDS).join('|')})\\b(\\s*[:!]+|\\s+[-–—](?=\\s))?\\s*`, 'i');

/**
 * A warning, caution or note at the start of a text: a signal word (WARNING, DANGER; CAUTION,
 * ATTENTION, IMPORTANT; NOTE, NOTICE, TIP) that is followed by a colon, "!" or a dash, or is in
 * capitals (rule callout.word), or is in bold (rule callout.bold). `text` is what follows the
 * word, and `at` is where that starts.
 *
 * Deliberately not: "Note the arrow on the label.", "Warning lights show amber."
 */
export function calloutAt(text: string, bold: readonly (readonly [number, number])[]): { level: Callout['level']; text: string; rule: string; at: number } | null {
  const match = SIGNAL.exec(text);
  if (!match) return null;
  const word = match[2] ?? '';
  const level = SIGNAL_WORDS[word.toLowerCase()];
  const rest = text.slice(match[0].length).trim();
  if (!level || rest === '') return null;
  const from = (match[1] ?? '').length;
  const to = from + word.length;
  let rule: string | null = null;
  if (match[3] !== undefined || word === word.toUpperCase()) rule = 'callout.word';
  else if (bold.some(([a, b]) => a <= from && b >= to)) rule = 'callout.bold';
  if (!rule) return null;
  return { level, text: rest, rule, at: text.length - text.slice(match[0].length).trimStart().length };
}

