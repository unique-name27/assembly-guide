/**
 * The torque reader.
 *
 * It is built the other way round from a search: it does not look through a text for something
 * that looks like a value and take it. It reads a text by a small grammar, and a torque is written
 * only when the grammar has accounted for what stands around the value.
 *
 *  - A Torque CELL of a step spreadsheet (parseTorqueCell) must be accounted for to the last
 *    character: values, units, the joins the grammar knows, the limit and note words it knows, the
 *    same value again in another unit, a turn. Anything left over, of any kind, makes the whole
 *    cell a question, and nothing is written from it.
 *  - PROSE (readPiece and judgeStep; parseTorqueSentence for one sentence) is judged by short CLOSED
 *    lists of what is understood, never by lists of what to distrust:
 *      R1  a value is read only when its own clause is, in full, a tightening clause (a tightening
 *          verb, what is tightened, a lead-in, the value), a label ("Torque: 0.6 Nm", "M3 screws:
 *          0.6 Nm") or the value alone;
 *      R2  before the clause, in its sentence, stand only clauses that begin as an instruction does;
 *      R3  behind the value stand only the end, a bracket or a note word the grammar knows, a tail
 *          of a closed list, or a break and a clause that begins as an instruction does;
 *      R4  behind a torque, every sentence of the step begins as an instruction does (or is a
 *          warning, a note or a check) and holds nothing that may bear on the torque;
 *      R5  every number before a torque unit anywhere in the step is one of the torques read.
 *    There are two kinds of question. Kind A, "could not be read" (any TORQUE_... code but
 *    TORQUE_CHECK): R1, R2, R3 or R5 failed, and the author types the value. Kind B, "check this
 *    torque" (TORQUE_CHECK): the torque's own sentence was understood in full and something else
 *    in the step may bear on it (R4); it carries the reading, and the torque is not written until
 *    the author answers.
 *
 * Nothing is repaired and nothing is converted. A wrong torque is the worst thing this tool can
 * do; a question too many costs the author one key press.
 */
import type { Torque } from '../schema/guide';
import { ABBREVIATIONS, COUNT_UNITS, FASTENER_WORDS, MEASURE_UNITS, NON_PART_NOUNS, NUMBER_WORDS, PACK_WORDS, SIGNAL_WORDS, TOOL_NOUNS } from './lexicon';

/** What a question of kind B carries: what was read, the whole sentence it was read from, and the sentence or line that raised the question. */
export interface TorqueCheck {
  reading: { value: number; unit: Torque['unit']; note?: string };
  sentence: string;
  other: string;
}

/**
 * A torque read from a text, or the reason it was refused. `from` and `to` are the characters of the text it was read from.
 * A refusal shows `seen`: a whole cell, or a whole sentence as the author wrote it, never a stretch from inside one. `part` is
 * the value in it that the refusal is about ("06 Nm"), when that is less than the whole. `check` is on a refusal of kind B.
 */
export type TorqueRead =
  | { ok: true; value: { value: number; unit: Torque['unit']; note?: string }; rule: string; from: number; to: number; /** Codes of things to tell the author: DECIMAL_COMMA. */ notes?: string[] }
  | { ok: false; code: string; seen: string; part?: string; check?: TorqueCheck };

const refuse = (code: string, seen: string): { ok: false; code: string; seen: string } => ({ ok: false, code, seen });

// ---- units ----

/** How much one of each unit is in newton metres. Used only to see whether two stated values agree; nothing is ever converted. */
const IN_NM: Readonly<Record<Torque['unit'], number>> = { Nm: 1, cNm: 0.01, 'in-lb': 0.1129848, 'ft-lb': 1.355818, 'kgf-cm': 0.0980665 };

/**
 * Unit spellings, most particular first. null: a unit this tool does not carry.
 * (A letter in front of "Nm" belongs to the unit only when it is written against it: "0.6 c Nm" is not centinewton metres.)
 */
const UNIT_FORMS: readonly [string, Torque['unit'] | null][] = [
  ['newton[\\s-]?met(?:re|er)s?', 'Nm'],
  ['cN[\\s.·•-]?m', 'cNm'],
  ['N[\\s.·•-]?cm', 'cNm'],
  ['mN[\\s.·•-]?m', null],
  ['kN[\\s.·•-]?m', null],
  ['kgf?[\\s.·•-]?cm', 'kgf-cm'],
  ['kgf?[\\s.·•-]?m', null],
  ['ozf?\\.?[\\s.·•-]?in(?:ch(?:es)?)?\\.?', null],
  ['in\\.?[\\s·•-]?ozf?\\.?', null],
  ['inch[\\s-](?:pounds?|lbf?s?\\.?)', 'in-lb'],
  ['foot[\\s-](?:pounds?|lbf?s?\\.?)', 'ft-lb'],
  ['pounds?[\\s-]inch(?:es)?', 'in-lb'],
  ['pounds?[\\s-](?:feet|foot)', 'ft-lb'],
  ['in\\.?[\\s·•-]?lbf?s?\\.?', 'in-lb'],
  ['lbf?s?\\.?[\\s·•-]?in(?:ch(?:es)?)?\\.?', 'in-lb'],
  ['ft\\.?[\\s·•-]?lbf?s?\\.?', 'ft-lb'],
  ['lbf?s?\\.?[\\s·•-]?ft\\.?', 'ft-lb'],
  ['N[\\s.·•-]?m', 'Nm'],
  // (Newton metres and kilogram-force centimetres in Cyrillic letters: known to be a torque, and not shown.)
  ['Н[\\s.·•-]?м', null],
  ['кгс[\\s.·•-]?см', null],
];
const UNIT = `(?:${UNIT_FORMS.map(([form]) => form).join('|')})(?![A-Za-z])`;
/** Each spelling as a pattern for a whole text, made once (a heading row is asked about every cell of it). */
const UNIT_WHOLE: readonly (readonly [RegExp, Torque['unit'] | null])[] = UNIT_FORMS.map(([form, unit]) => [new RegExp(`^${form}$`, 'i'), unit] as const);
const NUMBER = '\\d+(?:[.,]\\d+)?';

/**
 * What is only another way to write a plain character, one for one, so that the text keeps its
 * length and every place in it stays true: full-width letters, digits and signs, the spaces that
 * are not the space bar's, and two dots that are written for "·". Nothing else is changed: a
 * raised "¹", a circled "①" and a "½" stay what they are, and are never read as digits.
 */
export function foldWidth(text: string): string {
  return text.replace(/[！-～\u00A0\u2000-\u200A\u202F\u205F\u3000∙⋅]/g, (char) => {
    const code = char.charCodeAt(0);
    if (code >= 0xff01 && code <= 0xff5e) return String.fromCharCode(code - 0xfee0);
    return code === 0x2219 || code === 0x22c5 ? '·' : ' ';
  });
}

/** The guide's unit for a unit as written; null for one this tool does not carry or for anything that is not a unit. */
export function foldTorqueUnit(text: string): Torque['unit'] | null {
  const work = text.normalize('NFKC').trim();
  if (work === '') return null;
  for (const [form, unit] of UNIT_WHOLE) if (form.test(work)) return unit;
  return null;
}

/** A unit as the author wrote it is a torque unit this tool knows or knows of ("Nm", "oz-in"). */
export function looksLikeTorqueUnit(text: string): boolean {
  const work = text.normalize('NFKC').trim();
  return work !== '' && UNIT_WHOLE.some(([form]) => form.test(work));
}

/** True when two torques are the same torque: within 3 in 100 of each other, whatever their units. Nothing is converted for the guide; this only compares. */
export function torquesAgree(a: { value: number; unit: Torque['unit'] }, b: { value: number; unit: Torque['unit'] }): boolean {
  const x = a.value * IN_NM[a.unit];
  const y = b.value * IN_NM[b.unit];
  return a.unit === b.unit ? a.value === b.value : Math.abs(x - y) <= 0.03 * Math.max(x, y);
}

/** Every "number unit" of a text, as written, with the guide's unit for it (null: one this tool does not carry). For the sentences about a refused torque. */
export function unitValues(text: string): { number: string; unit: Torque['unit'] | null }[] {
  const each = new RegExp(`(?<![\\p{L}\\p{N}.,])(${NUMBER})\\s*(${UNIT})`, 'giu');
  return [...foldWidth(text).matchAll(each)].map((match) => ({ number: match[1] ?? '', unit: foldTorqueUnit(match[2] ?? '') }));
}

/** Every torque unit a text names, each once, in the order they stand (null: one this tool does not carry). For a heading: "Torque Nm (in-lb)" names two. */
export function unitsNamed(text: string): (Torque['unit'] | null)[] {
  const each = new RegExp(`(?<![\\p{L}\\p{N}])(${UNIT})(?![\\p{N}])`, 'giu');
  const out: (Torque['unit'] | null)[] = [];
  for (const match of foldWidth(text).matchAll(each)) {
    const unit = foldTorqueUnit(match[1] ?? '');
    if (!out.includes(unit)) out.push(unit);
  }
  return out;
}

/** A text with every torque unit it names taken out (a space is left where each stood). For a heading: what "Torque max (Nm)" says beside its unit. */
export function withoutUnits(text: string): string {
  const each = new RegExp(`(?<![\\p{L}\\p{N}])(${UNIT})(?![\\p{N}])`, 'giu');
  return foldWidth(text).replace(each, ' ');
}

/** Whether a note of a torque says it is the least or the most: "max", "not to exceed", "or more", "± 0.05, min". null for a note that says neither. */
export function limitOfNote(note: string | undefined): 'min' | 'max' | null {
  for (const part of (note ?? '').split(',')) {
    const limit = limitOf(part.trim());
    if (limit) return limit;
  }
  return null;
}

/**
 * The one torque unit this tool knows that a text names, when it names exactly one and no other: "5-7 in-lb" names in-lb,
 * "0;6 Nm" names N·m. null when it names none ("0.6"), two ("0.6 Nm (9 in-lb)") or one this tool cannot show ("6 kNm").
 * For the answer to a torque question: a unit is chosen for the author only when the text they are shown leaves no doubt of it.
 */
export function oneUnitOf(text: string): Torque['unit'] | null {
  const units = new Set<Torque['unit'] | null>();
  for (const tok of scan(text).toks) if (tok.k === 'unit') units.add(tok.unit);
  const [only] = [...units];
  return units.size === 1 && only !== undefined ? only : null;
}

// ---- the pieces of a text ----

type Tok =
  | { k: 'ws'; from: number; to: number }
  /** One clean number: plain digits, or full-width digits, with at most one point or comma inside. */
  | { k: 'num'; from: number; to: number; raw: string }
  /** Something like a number that is not a clean one: "0.6¹", "1'500", "①", ".6", "1.2.3". */
  | { k: 'bad'; from: number; to: number }
  /** A fraction: "½", "1½", "3⁄4". */
  | { k: 'frac'; from: number; to: number }
  | { k: 'unit'; from: number; to: number; unit: Torque['unit'] | null }
  /** Letters only. */
  | { k: 'word'; from: number; to: number; low: string }
  /** Letters and digits together: "M3", "T20", "4x", "MS-0304-ZN". A name or a size, never a value. */
  | { k: 'name'; from: number; to: number; low: string }
  | { k: 'mark'; from: number; to: number; c: string };

interface Scan {
  /** The text as written. */
  text: string;
  /** The same text, the same length, with full-width forms and odd spaces folded. */
  work: string;
  toks: Tok[];
  /** The piece that starts at a place. */
  at: Map<number, number>;
}

const UNIT_AT = new RegExp(`(?:${UNIT_FORMS.map(([form]) => form).join('|')})(?![\\p{L}])`, 'iuy');
/** Digits of any kind, with single marks between them that are written inside numbers. */
const NUM_RUN = /[\p{N}]+(?:[.,·'’‘`´′ʹ˙•^_\u2044\u066B\u2E31][\p{N}]+)*/uy;
const WORD_RUN = /[\p{L}\p{N}]+(?:[-./×'’·_][\p{L}\p{N}]+)*/uy;
const PLAIN = /^[0-9]+(?:[.,][0-9]+)?$/;
const FULL_WIDTH = /^[０-９]+(?:[.,．，][０-９]+)?$/;
const FRACTION = /^(?:[0-9]+)?[¼-¾\u2150-\u215E\u2189]$|^[0-9]+\u2044[0-9]+$/;

const sticky = (re: RegExp, text: string, at: number): RegExpExecArray | null => {
  re.lastIndex = at;
  return re.exec(text);
};

/** A torque unit that starts at a place, or null. "nm" is nanometres, and "lbs in total" is a weight. */
function unitAt(work: string, at: number, afterNumber: boolean): { to: number; unit: Torque['unit'] | null } | null {
  const match = sticky(UNIT_AT, work, at);
  if (!match) return null;
  const written = match[0];
  // ("nm" is nanometres, and "nM" is not a way to write newton metres either.)
  if (/^n[\s.·•-]?[mM]$/.test(written)) return null;
  if (/^lbf?s?\.?\s+in$/i.test(written) && /^\s+[a-z]/.test(work.slice(at + written.length))) return null;
  // Away from a number, only a unit written in one piece is taken for one ("in lb" in the middle of a sentence is two words),
  // and the two that cannot be anything else: "newton metres" and "N m".
  if (!afterNumber && /\s/.test(written) && !/^newton/i.test(written) && !/^N m$/.test(written)) return null;
  return { to: at + written.length, unit: foldTorqueUnit(written) };
}

function scan(text: string): Scan {
  const work = foldWidth(text);
  const toks: Tok[] = [];
  let i = 0;
  /** The last piece so far that is not white space (`skip` 1: the one before that). */
  const lastReal = (skip = 0): Tok | undefined => {
    let left = skip;
    for (let k = toks.length - 1; k >= 0; k -= 1) {
      if (toks[k]?.k === 'ws') continue;
      if (left === 0) return toks[k];
      left -= 1;
    }
    return undefined;
  };
  while (i < work.length) {
    const char = work[i] ?? '';
    if (/\s/.test(char)) {
      let end = i + 1;
      while (end < work.length && /\s/.test(work[end] ?? '')) end += 1;
      toks.push({ k: 'ws', from: i, to: end });
      i = end;
      continue;
    }
    // A number, or something like one. A point or a comma that leads straight into digits belongs to it (".6").
    const leads = (char === '.' || char === ',') && /\p{N}/u.test(work[i + 1] ?? '') && !/[\p{N}\p{L}.,]/u.test(work[i - 1] ?? '');
    if (/\p{N}/u.test(char) || leads) {
      const run = sticky(NUM_RUN, work, leads ? i + 1 : i);
      const end = (leads ? i + 1 : i) + (run?.[0].length ?? 1);
      if (/\p{L}/u.test(work[end] ?? '')) {
        const unit = unitAt(work, end, true);
        if (!unit) {
          // Digits that run on into letters are a name or a size: "4x", "6e-1", "2nd".
          const word = sticky(WORD_RUN, work, end);
          let to = end + (word?.[0].length ?? 1);
          // (When they end in a unit written against a digit, "6e-1N·m", "0x6Nm", the unit is a piece of its own: no value is read
          // with it, and it is asked about.)
          for (let k = end + 1; k < to; k += 1) {
            if (/\d/.test(work[k - 1] ?? '') && unitAt(work, k, true)?.to === to) {
              to = k;
              break;
            }
          }
          toks.push({ k: 'name', from: i, to, low: work.slice(i, to).toLowerCase() });
          i = to;
          continue;
        }
      }
      const written = text.slice(i, end);
      const folded = work.slice(i, end);
      if (FRACTION.test(written)) toks.push({ k: 'frac', from: i, to: end });
      else if (!leads && PLAIN.test(folded) && (PLAIN.test(written) || FULL_WIDTH.test(written))) toks.push({ k: 'num', from: i, to: end, raw: folded });
      else toks.push({ k: 'bad', from: i, to: end });
      i = end;
      continue;
    }
    if (/\p{L}/u.test(char)) {
      const before = lastReal();
      // (Behind a number, or behind what closes one: "%", "°", a closing bracket, "max" or "min", digits with letters in them.
      // "0.6 (0.8) in. lbs", "0.6 min / 0.8 max in. lbs" and "5x7 in. lbs" name a unit, and are asked about.)
      const afterNumber =
        before !== undefined &&
        (before.k === 'num' ||
          before.k === 'bad' ||
          before.k === 'frac' ||
          (before.k === 'mark' && /[%°]/.test(before.c)) ||
          // (A bracket that closes on a number: "0.6 (0.8) in. lbs". Not "(as is) in lbs".)
          (before.k === 'mark' && /[)\]]/.test(before.c) && isNumberish(lastReal(1))) ||
          (before.k === 'word' && /^(?:max|min|maximum|minimum)$/.test(before.low)) ||
          (before.k === 'name' && /\d$/.test(before.low)));
      const unit = unitAt(work, i, afterNumber);
      if (unit) {
        toks.push({ k: 'unit', from: i, to: unit.to, unit: unit.unit });
        i = unit.to;
        continue;
      }
      const word = sticky(WORD_RUN, work, i);
      let to = i + (word?.[0].length ?? 1);
      for (let k = i + 1; k < to - 1; k += 1) {
        if (/[-./×'’·_]/.test(work[k] ?? '') && (unitAt(work, k + 1, false)?.to ?? -1) >= to) {
          to = k;
          break;
        }
      }
      const low = work.slice(i, to).toLowerCase();
      toks.push(/\p{N}/u.test(low) ? { k: 'name', from: i, to, low } : { k: 'word', from: i, to, low });
      i = to;
      continue;
    }
    const size = (work.codePointAt(i) ?? 0) > 0xffff ? 2 : 1;
    toks.push({ k: 'mark', from: i, to: i + size, c: work.slice(i, i + size) });
    i += size;
  }
  // "1 ¾": a whole number, a space and a fraction sign are one fraction.
  for (let k = 0; k + 2 < toks.length; k += 1) {
    const [a, b, c] = [toks[k], toks[k + 1], toks[k + 2]];
    if (a?.k === 'num' && /^\d+$/.test(a.raw) && b?.k === 'ws' && /^ +$/.test(work.slice(b.from, b.to)) && c?.k === 'frac' && c.to - c.from === 1) toks.splice(k, 3, { k: 'frac', from: a.from, to: c.to });
  }
  const at = new Map<number, number>();
  toks.forEach((tok, index) => at.set(tok.from, index));
  return { text, work, toks, at };
}

const isNumberish = (tok: Tok | undefined): tok is Extract<Tok, { k: 'num' | 'bad' | 'frac' }> => tok !== undefined && (tok.k === 'num' || tok.k === 'bad' || tok.k === 'frac');
const isMark = (tok: Tok | undefined, chars: string): tok is Extract<Tok, { k: 'mark' }> => tok !== undefined && tok.k === 'mark' && chars.includes(tok.c);
const skipWs = (s: Scan, i: number): number => (s.toks[i]?.k === 'ws' ? i + 1 : i);
/** The place a piece starts at (the end of the text for the piece after the last). */
const placeOf = (s: Scan, i: number): number => s.toks[i]?.from ?? s.work.length;

/** A pattern tried at piece `i`. It counts only when it ends where a piece ends. */
function rx(s: Scan, re: RegExp, i: number): { match: RegExpExecArray; next: number; end: number } | null {
  if (i > s.toks.length) return null;
  const from = placeOf(s, i);
  const match = sticky(re, s.work, from);
  if (!match) return null;
  const end = from + match[0].length;
  const next = end === s.work.length ? s.toks.length : s.at.get(end);
  return next === undefined ? null : { match, next, end };
}

// ---- words the grammar knows ----

/** Words in front of a value that say it is a limit or not exact. Each is kept with the value, as it is written. */
const LIMIT_WORDS =
  'max\\.?|maximum|min\\.?|minimum|up\\s+to|at\\s+most|at\\s+least|no\\s+more\\s+than|not\\s+more\\s+than|no\\s+less\\s+than|not\\s+less\\s+than|less\\s+than|more\\s+than|greater\\s+than|' +
  'not\\s+to\\s+exceed|do\\s+not\\s+exceed|must\\s+not\\s+exceed|never\\s+exceed|not\\s+exceeding|under|below|over|above|lower\\s+limit|upper\\s+limit|lsl|usl|' +
  'approx\\.?|approximately|about|around|roughly|circa|ca\\.?|nominal(?:ly)?|nom\\.?|typ\\.?|typical(?:ly)?';
/** A limit word and what may stand between it and its value: "max 0.8", "Max: 0.8", "max. torque 0.8", "Maximum torque: 0.8", "Torque (max): 0.8". */
const LIMIT_FRONT = new RegExp(`(?:(${LIMIT_WORDS})(?![\\p{L}\\p{N}])(?:\\s+torque(?![\\p{L}\\p{N}]))?|torque\\s*\\(\\s*(${LIMIT_WORDS})\\s*\\))\\s*[:=]?\\s*`, 'iuy');
const limitOf = (word: string): 'min' | 'max' | null =>
  /^(?:min|at\s+least|no\s+less|not\s+less|more\s+than|greater|over|above|(?:or|and)\s+(?:more|above|over|higher|greater|up)|lower|lsl)/i.test(word)
    ? 'min'
    : /^(?:max|up\s+to|at\s+most|no\s+more|not\s+more|less\s+than|under|below|not\s+to|do\s+not|must\s+not|never|not\s+exceeding|(?:or|and)\s+(?:less|below|under|lower)|upper|usl)/i.test(word)
      ? 'max'
      : null;

/**
 * The same kind of word after the value: "0.8 Nm max", "0.6 Nm (min)", "0.6 Nm approx.", "0.6 Nm or less", "0.6 Nm and above",
 * "0.6 Nm at most". ("or less", "and above" and their like only where the words end there: "0.6 Nm and above the fan" is a place.)
 */
const AFTER_WORDS =
  'maximum|max|minimum|min|approximately|approx|nominal|nom|typical|typ|(?:or|and)\\s+(?:less|more|above|below|over|under|higher|lower|greater|up)(?=\\s*(?:[.,;:)\\]]|$))|at\\s+most|at\\s+least';
const AFTER_PAREN = new RegExp(`\\s*\\(\\s*(${AFTER_WORDS})\\.?\\s*\\)`, 'iuy');
const AFTER_PLAIN = new RegExp(`(\\s*[,–-]\\s*|\\s*)(${AFTER_WORDS})(?![\\p{L}\\p{N}])`, 'iuy');

/**
 * A turn after the torque: "+ 90°", "then 90°", "then turn a further 90°", "plus 90 degrees",
 * "+ 1/4 turn", "then a quarter turn", and how often ("twice", "2 times"). Kept with the value as
 * it is written; never worked out.
 */
const TURN = new RegExp(
  // (The joining word ends where the word ends: "and thena further 90°" is not "and then a further 90°".)
  '\\s*(?:,\\s*)?(\\+|(?:plus|and\\s+then|then|and\\s+(?:a\\s+)?further|followed\\s+by)(?![\\p{L}]))\\s*' +
    '((?:(?:turn|rotate|tighten)\\s+)?(?:(?:it|them)\\s+)?(?:by\\s+)?(?:an?\\s+)?(?:(?:further|additional|another|extra)\\s+)?)' +
    `(?:(${NUMBER})\\s*(°|deg\\.?|degrees?)(?![\\p{L}\\p{N}])|(?:\\d+\\s*/\\s*\\d+|${NUMBER}|[\\u00BC-\\u00BE]|one\\s+(?:quarter|half)|half\\s+a|quarter|half)(?:\\s+of\\s+a)?[\\s-]*turns?(?![\\p{L}\\p{N}]))` +
    '(\\s+(?:twice|(?:two|three|four|\\d)\\s+times)(?![\\p{L}\\p{N}]))?',
  'iuy',
);
const OPEN_PAREN = /\s*\(\s*/y;
const CLOSE_PAREN = /\s*\)/y;

/** Words that only say "the same again" between a value and the same value in another unit. */
const SAME_WORD =
  /(?:i\.?\s?e\.?|that\s+is|which\s+is|this\s+is|is|equals?|equal\s+to|equivalent\s+to|equiv\.?|the\s+same\s+as|same\s+as|about|approx\.?|approximately|roughly|around|circa|ca\.?|converted|corresponds\s+to|corresponding\s+to|namely|viz\.?|also|in\s+other\s+words|respectively|resp\.?)(?![\p{L}\p{N}])/iuy;
/** Words that join two numbers as a range. */
const RANGE_WORD = /(?:to|through|thru|up\s+to|upto|till|until|bis)(?![\p{L}\p{N}])/iuy;
const AND_WORD = /and(?![\p{L}\p{N}])/iuy;
const OR_WORD = /or(?![\p{L}\p{N}])/iuy;
/** A sign with a letter or two between two values: "0.6 Nm < T < 0.8 Nm". */
const BETWEEN_SIGNS = /[<>≤≥]=?\s*(?:\p{L}{1,3}\s*[<>≤≥]=?\s*)?/uy;

/** A thread size: "M3", "M2.5", "M3x8". The name of the thing a torque is for; the grammar knows it and passes over it. */
const SIZE = /^m\d{1,2}(?:[.,]\d)?(?:[x×]\d{1,3}(?:[.,]\d+)?)?$/;
/** Words that make the number after them a name, not a value: "step 3", "table 2", "P/N 1234". */
const LABELS = new Set(['step', 'steps', 'fig', 'figure', 'table', 'page', 'item', 'items', 'pos', 'position', 'rev', 'revision', 'section', 'note', 'size', 'kit', 'bag', 'slot', 'bay', 'hole', 'holes', 'no', 'nr', 'number', 'qty', 'quantity', 'pn', 'p/n', 'part', 'ref', 'stage']);
/** Words after a number that are not the noun it counts: they join it to the next number, or to the rest of the sentence ("5 for steel"). */
const NOT_NOUNS = new Set(['to', 'and', 'or', 'through', 'thru', 'until', 'till', 'bis', 'upto', 'max', 'min', 'maximum', 'minimum', 'for', 'is', 'are', 'if', 'as', 'than']);
/** What a number that is not whole may be a measure of. */
const MEASURES = new Set<string>([...MEASURE_UNITS, 's', 'sec', 'secs', 'second', 'seconds', 'mins', 'minute', 'minutes', 'h', 'hr', 'hrs', 'hour', 'hours', 'rpm', 'v', 'w', 'a', 'hz', 'khz', 'bar', 'psi', 'n', 'kn']);

// ---- one value with what belongs to it ----

interface Note {
  k: 'tol' | 'limit' | 'word' | 'turn';
  t: string;
}

interface Atom {
  /** Where it starts: its sign or its limit word, else its number. */
  start: number;
  numFrom: number;
  /** The end of the number, its tolerance and its unit. */
  coreEnd: number;
  /** The end of the words and turns that belong to it. */
  end: number;
  /** The piece to go on from. */
  next: number;
  tok: Extract<Tok, { k: 'num' | 'bad' | 'frac' }>;
  /** undefined: no unit is written with it. null: a unit this tool does not carry. */
  unit: Torque['unit'] | null | undefined;
  limit: 'min' | 'max' | null;
  notes: Note[];
  sign: boolean;
  /** A limit word stands in front of it. */
  front: boolean;
  /** A code when something touches the number or its tolerance that makes it unsafe to read. */
  odd: string | null;
}

const squeeze = (text: string): string => text.replace(/\s+/g, ' ').trim();
/** A word written in mixed case ("MAx", "NOm", "aPprox"): not a word of the grammar. ("Max", "MAX" and "max" are.) */
const mixedCase = (text: string): boolean => /\p{Ll}\p{Lu}|\p{Lu}{2}\p{Ll}/u.test(text);

/**
 * "± 0.05", "+/- 10 %", "+0.5/-0.2" at piece `i`. `amounts` are the amounts as numbers, and `of` says what they are amounts of:
 * the value itself, a share of it in per cent, or degrees.
 */
function parseTolerance(s: Scan, i: number): { note: string; next: number; end: number; /** NaN for an amount that could be read two ways ("± 010%"). */ amounts: number[]; of: 'value' | '%' | '°' } | null {
  let j = skipWs(s, i);
  const sign = rx(s, /(?:±|\+\/-)/y, j);
  if (sign) {
    j = skipWs(s, sign.next);
    const amount = s.toks[j];
    if (amount?.k !== 'num') return null;
    let next = j + 1;
    let end = amount.to;
    let tail = '';
    const k = skipWs(s, next);
    const mark = s.toks[k];
    if (isMark(mark, '%°')) {
      tail = mark.c;
      next = k + 1;
      end = mark.to;
    }
    return { note: `± ${amount.raw}${tail}`, next, end, amounts: [numberOf(amount.raw).unclear ? NaN : Number(amount.raw.replace(',', '.'))], of: tail === '%' ? '%' : tail === '°' ? '°' : 'value' };
  }
  // "+0.5/-0.2": the two sides are not the same. Kept as written.
  if (!isMark(s.toks[j], '+')) return null;
  const upAt = skipWs(s, j + 1);
  const up = s.toks[upAt];
  if (up?.k !== 'num') return null;
  const slashAt = skipWs(s, upAt + 1);
  if (!isMark(s.toks[slashAt], '/')) return null;
  const minusAt = skipWs(s, slashAt + 1);
  if (!isMark(s.toks[minusAt], '-−–')) return null;
  const downAt = skipWs(s, minusAt + 1);
  const down = s.toks[downAt];
  if (down?.k !== 'num') return null;
  return { note: `+${up.raw}/-${down.raw}`, next: downAt + 1, end: down.to, amounts: [up, down].map((each) => (numberOf(each.raw).unclear ? NaN : Number(each.raw.replace(',', '.')))), of: 'value' };
}

/** The words and turns behind a value, from piece `i`. */
function parseBehind(s: Scan, i: number, hasUnit: boolean, hasLimit: boolean): { notes: Note[]; limit: 'min' | 'max' | null; next: number; end: number | null; /** A least word and a most word stand behind the one value. */ clash: boolean } {
  const notes: Note[] = [];
  let limit: 'min' | 'max' | null = null;
  let clash = false;
  let next = i;
  let end: number | null = null;
  const turnsFrom = (from: number): { next: number; end: number } | null => {
    let at = from;
    let last: number | null = null;
    for (let turn = rx(s, TURN, at); turn; turn = rx(s, TURN, at)) {
      const m = turn.match;
      // The number of the turn must be a clean one too: "+ 9⁰0°" is not a turn this reader understands.
      if (s.toks.slice(at, turn.next).some((tok) => tok.k === 'bad' || tok.k === 'unit')) break;
      // And its last word must end there: "90 deg]rees" and "2 turn;s" are not understood.
      if (/^[^\s\p{L}\p{N}]\p{L}/u.test(s.work.slice(turn.end))) break;
      const plain = m[1] === '+' && (m[2] ?? '') === '' && m[3] !== undefined;
      const written = squeeze(s.text.slice(placeOf(s, at), turn.end).replace(/^\s*,?\s*/, ''))
        .replace(/\s+°/g, '°')
        .replace(/\s*\/\s*/g, '/')
        .replace(/[\s-]+(turns?)$/i, ' $1')
        .replace(/(\d\s*)degree$/i, '$1degrees');
      notes.push({ k: 'turn', t: plain ? `+ ${m[3]}${m[4] === '°' ? '°' : ` ${/^degree$/i.test(m[4] ?? '') ? 'degrees' : m[4]}`}${m[5] ? ` ${squeeze(m[5])}` : ''}` : written });
      at = turn.next;
      last = turn.end;
    }
    return last === null ? null : { next: at, end: last };
  };
  for (;;) {
    const paren = rx(s, AFTER_PAREN, next);
    const plain = paren ? null : rx(s, AFTER_PLAIN, next);
    const word = paren?.match[1] ?? plain?.match[2];
    const found = paren ?? plain;
    if (found && word) {
      const rest = s.work.slice(found.end);
      const isLimit = /^(?:max|min)/i.test(word);
      const leadsOn = /^\.?\s*\d/.test(rest);
      const separated = plain !== null && /[,–-]/.test(plain.match[1] ?? '');
      // A word that is followed by ":" or "=" belongs to the value after it ("Min: 0.6 Nm Max: 0.8 Nm"), and so does one that leads on to a number.
      // ("min. 0.6 Nm max. 0.8 Nm": a value that has its limit word in front does not take the next one's.)
      // And a word with a mark glued behind it and letters behind the mark is the head of a longer word ("nom?inal", "max;imum"): not understood.
      // (And a word in mixed case is not a note word: "0.5 NOm" is a slip of the key in "Nm", not "nom.".)
      const mine = !/^\.?\s*[:=]/.test(rest) && !/^[^\s\p{L}\p{N}]\p{L}/u.test(rest) && !(leadsOn && (!isLimit || separated || !hasUnit || hasLimit)) && !mixedCase(s.text.slice(s.work.lastIndexOf(word, found.end), found.end));
      if (mine) {
        const at = s.work.lastIndexOf(word, found.end);
        notes.push({ k: limitOf(word) ? 'limit' : 'word', t: squeeze(s.text.slice(at, at + word.length)) });
        if (limit !== null && limitOf(word) !== null && limitOf(word) !== limit) clash = true;
        limit ??= limitOf(word);
        end = found.end;
        next = found.next;
        // The full stop of "max." and "approx." belongs to the word.
        if (!paren && isMark(s.toks[next], '.') && /^(?:max|min|approx|nom|typ)$/i.test(word)) next += 1;
        continue;
      }
    }
    const turns = turnsFrom(next);
    if (turns) {
      next = turns.next;
      end = turns.end;
      continue;
    }
    // "(+ 90°)", "(then 90°)": a turn in brackets.
    const open = rx(s, OPEN_PAREN, next);
    if (open) {
      const mark = notes.length;
      const inside = turnsFrom(open.next);
      const close = inside ? rx(s, CLOSE_PAREN, inside.next) : null;
      if (inside && close) {
        next = close.next;
        end = close.end;
        continue;
      }
      notes.length = mark;
    }
    return { notes, limit, next, end, clash };
  }
}

/** One value at piece `i`: its sign or limit word, its number, tolerance and unit, and what stands behind it. null when no number stands there. */
function parseAtom(s: Scan, i: number): Atom | null {
  let j = i;
  const first = s.toks[j];
  if (!first) return null;
  const start = first.from;
  let sign = false;
  let front = false;
  const notes: Note[] = [];
  let limit: 'min' | 'max' | null = null;
  if (isMark(first, '<>≤≥~≈')) {
    sign = true;
    j += 1;
    if (isMark(s.toks[j], '=')) j += 1;
    j = skipWs(s, j);
  } else if (isMark(first, '-+−±') && isNumberish(s.toks[j + 1])) {
    sign = true;
    j += 1;
  } else if (first.k === 'word') {
    const lead = rx(s, LIMIT_FRONT, j);
    if (!lead) return null;
    const written = lead.match[1] ?? lead.match[2] ?? '';
    if (mixedCase(s.text.slice(lead.match.index, lead.end))) return null;
    const at = s.work.indexOf(written, lead.match.index);
    notes.push({ k: limitOf(written) ? 'limit' : 'word', t: squeeze(s.text.slice(at, at + written.length)) });
    limit = limitOf(written);
    front = true;
    j = lead.next;
  }
  const tok = s.toks[j];
  if (!isNumberish(tok)) return null;
  j += 1;
  let odd: string | null = null;
  let coreEnd = tok.to;
  const limitNote = notes.splice(0);

  // Marks glued to the number in front of its unit: "0.6* Nm", "5. Nm", "6% Nm". The number is not safe to read.
  {
    let k = j;
    while (k - j < 3 && s.toks[k]?.k === 'mark' && !isMark(s.toks[k], '±+()[]')) k += 1;
    if (k > j && s.toks[skipWs(s, k)]?.k === 'unit') {
      odd = 'TORQUE_UNCLEAR';
      j = k;
    }
  }
  /**
   * A tolerance must be one: more than nothing, and less than the value it is the tolerance of (in per cent: no more than 100).
   * "1±2 Nm" is not 1 N·m give or take 2; it is something this reader does not understand.
   */
  const sound = (tolerance: NonNullable<ReturnType<typeof parseTolerance>>): boolean => {
    // (Degrees are a turn, not a tolerance of a torque: "0.6 ± 0.05° Nm" is not understood.)
    if (tolerance.of === '°') return false;
    if (tok.k !== 'num') return true;
    if (!tolerance.amounts.every((amount) => amount > 0)) return false;
    return tolerance.amounts.every((amount) => (tolerance.of === '%' ? amount <= 100 : amount < numberOf(tok.raw).value));
  };
  const before = parseTolerance(s, j);
  if (before) {
    notes.push({ k: 'tol', t: before.note });
    j = before.next;
    coreEnd = before.end;
    if (!sound(before)) odd ??= before.of === '°' ? 'TORQUE_UNREADABLE' : 'TORQUE_UNCLEAR';
  }
  let unit: Torque['unit'] | null | undefined;
  const unitTok = s.toks[skipWs(s, j)];
  if (unitTok?.k === 'unit') {
    unit = unitTok.unit;
    coreEnd = unitTok.to;
    j = skipWs(s, j) + 1;
    if (!before) {
      const after = parseTolerance(s, j);
      if (after) {
        notes.push({ k: 'tol', t: after.note });
        j = after.next;
        coreEnd = after.end;
        if (!sound(after)) odd ??= after.of === '°' ? 'TORQUE_UNREADABLE' : 'TORQUE_UNCLEAR';
        // "5 Nm ± 0.5 Nm": the unit said again. Another unit there is not understood.
        const again = s.toks[skipWs(s, j)];
        if (again?.k === 'unit') {
          if (again.unit !== unit || unit === null) odd ??= 'TORQUE_UNREADABLE';
          j = skipWs(s, j) + 1;
          coreEnd = again.to;
        }
      }
    }
    // A footnote mark on the unit: "0.6 Nm¹", "0.6 Nm*". (Not "²" or "³": "Nm²" is another unit, not a note.)
    const foot = s.toks[j]?.from === coreEnd ? rx(s, /[¹\u2074-\u2079*†‡§]+(?![\p{N}])/uy, j) : null;
    if (foot) j = foot.next;
  }
  notes.push(...limitNote);
  const behind = parseBehind(s, j, unit !== undefined, limit !== null);
  notes.push(...behind.notes);
  // One value that is said to be the least and the most ("max: 0.8 Nm min") is not one torque.
  if (behind.clash || (limit !== null && behind.limit !== null && limit !== behind.limit)) odd ??= 'TORQUE_RANGE';
  return { start, numFrom: tok.from, coreEnd, end: behind.end ?? coreEnd, next: behind.next, tok, unit, limit: limit ?? behind.limit, notes, sign, front, odd };
}

// ---- what joins one value to the next ----

interface Join {
  next: number;
  /** A word or a sign that says "the same again": "i.e.", "equals", "=". */
  same: boolean;
  /** A dash, "to", "and", dots: the two are the ends of a range. */
  range: boolean;
  /** "/", "or", "~", "≈": a range, unless the two are written in different units. */
  soft: boolean;
  /** "<", "≤" between two values. */
  compare: boolean;
  opens: number;
  closes: number;
  /** Nothing at all stands between the two. */
  glued: boolean;
}

function parseJoin(s: Scan, i: number): Join {
  const join: Join = { next: i, same: false, range: false, soft: false, compare: false, opens: 0, closes: 0, glued: false };
  let j = i;
  for (;;) {
    const tok = s.toks[j];
    if (!tok) break;
    if (tok.k === 'ws') {
      j += 1;
      continue;
    }
    if (tok.k === 'mark') {
      const c = tok.c;
      const nextTok = s.toks[j + 1];
      if ((c === '-' || c === '=') && isMark(nextTok, '>')) j += 2; // an arrow
      else if (',;:|&→\\'.includes(c)) j += 1;
      else if ('=≙'.includes(c)) {
        join.same = true;
        j += 1;
      } else if ('≈~/'.includes(c)) {
        join.soft = true;
        j += 1;
      } else if ('-–—−÷…'.includes(c)) {
        join.range = true;
        j += 1;
      } else if (c === '.' && isMark(nextTok, '.')) {
        join.range = true;
        j += 2;
        while (isMark(s.toks[j], '.')) j += 1;
      } else if ('([{'.includes(c)) {
        join.opens += 1;
        j += 1;
      } else if (')]}'.includes(c)) {
        join.closes += 1;
        j += 1;
      } else if ('<>≤≥'.includes(c)) {
        const signs = rx(s, BETWEEN_SIGNS, j);
        if (!signs) break;
        join.compare = true;
        j = signs.next;
      } else if (isNumberish(s.toks[j - 1]) && isNumberish(nextTok)) {
        // A mark this reader does not understand, glued between two numbers: "0*6", "4×0.6", "3#6". The two are read as neither.
        j += 1;
      } else break;
      continue;
    }
    if (tok.k === 'word') {
      const same = rx(s, SAME_WORD, j);
      if (same) {
        join.same = true;
        j = same.next;
        if (isMark(s.toks[j], '.')) j += 1;
        continue;
      }
      const range = rx(s, RANGE_WORD, j) ?? rx(s, AND_WORD, j);
      if (range) {
        join.range = true;
        j = range.next;
        continue;
      }
      const or = rx(s, OR_WORD, j);
      if (or) {
        join.soft = true;
        j = or.next;
        continue;
      }
    }
    break;
  }
  join.next = j;
  join.glued = j === i;
  return join;
}

// ---- values that stand together ----

interface Group {
  start: number;
  end: number;
  next: number;
  atoms: Atom[];
  joins: Join[];
  /** What stands behind a closing bracket: it is about the first value. */
  tail: { notes: Note[]; limit: 'min' | 'max' | null; /** A least word and a most word stand there. */ clash: boolean };
  /** A bracket closes between two of the values that was never opened: "5 Nm ± 0.1)5 Nm". */
  unbalanced: boolean;
}

/** The values that stand together from piece `i`: one value, and every further one that only known joins lead to. */
function parseGroup(s: Scan, i: number, inSentence = false, inBracket = false): Group | null {
  let atom = parseAtom(s, i);
  if (!atom) return null;
  const atoms: Atom[] = [];
  const joins: Join[] = [];
  const tail: Group['tail'] = { notes: [], limit: null, clash: false };
  // (In a sentence the bracket may have opened just before the group: "(0.6 Nm) max".)
  let depth = inBracket ? 1 : 0;
  let unbalanced = false;
  let end = atom.end;
  let next = atom.next;
  for (;;) {
    atoms.push(atom);
    end = atom.end;
    next = atom.next;
    while (depth > 0) {
      const k = skipWs(s, next);
      const close = s.toks[k];
      if (!isMark(close, ')]}')) break;
      depth -= 1;
      next = k + 1;
      end = close.to;
      const behind = parseBehind(s, next, true, false);
      tail.notes.push(...behind.notes);
      if (behind.clash || (tail.limit !== null && behind.limit !== null && tail.limit !== behind.limit)) tail.clash = true;
      tail.limit ??= behind.limit;
      next = behind.next;
      end = behind.end ?? end;
    }
    const join = parseJoin(s, next);
    const following = parseAtom(s, join.next);
    if (!following) break;
    // In a sentence, a number that is something else the grammar knows ("0.6 Nm, 2 at a time", "6 Nm 5 mm hex") is not a second value.
    // (Not one that is glued to the value before it, and not one whose "noun" is a note word: "0.6 Nm 5 approx." is not five of anything.)
    if (inSentence && !join.glued && following.unit === undefined && !following.front && !following.sign && following.notes.length === 0 && accounted(s, s.at.get(following.numFrom) ?? -1) && !NOTE_BEHIND.test(s.work.slice(following.coreEnd).trimStart())) break;
    if (depth + join.opens - join.closes < 0) unbalanced = true;
    depth = Math.max(0, depth + join.opens - join.closes);
    joins.push(join);
    atom = following;
  }
  return { start: atoms[0]?.start ?? 0, end, next, atoms, joins, tail, unbalanced };
}

/** What a group comes to: a torque or a refusal, with what the readers above need to know of it. */
interface Outcome {
  read: TorqueRead;
  start: number;
  end: number;
  limit: 'min' | 'max' | null;
  /** The group names a unit somewhere. */
  hasUnit: boolean;
}

/**
 * A number as written. Unclear: one to three digits, a comma or a point, and exactly three digits
 * ("1,000", "1.500"): one and a half to one reader, fifteen hundred to another. ("0.600" is not:
 * nothing is counted in thousands of nought.) And a number that begins with a nought and goes on
 * with a digit ("06", "012"): six to one reader, and 0.6 with its point left out to another.
 */
function numberOf(raw: string): { value: number; comma: boolean; unclear: boolean } {
  const comma = raw.includes(',');
  const value = Number(raw.replace(',', '.'));
  // (And a number with more digits that count than a number here can hold, 15, or one that is no finite number at all: it
  // would be written rounded, or as nothing. It is asked about.)
  const tooLong = raw.replace(/[.,]/, '').replace(/^0+/, '').length > 15 || !Number.isFinite(value);
  return { value, comma, unclear: tooLong || /^\d{1,3},\d{3}$/.test(raw) || /^[1-9]\d{0,2}\.\d{3}$/.test(raw) || /^0\d/.test(raw) };
}

interface Context {
  /** A cell: a number with no unit is the value, in the heading's unit when there is one. */
  cell: boolean;
  hint?: Torque['unit'] | undefined;
}

function classify(s: Scan, group: Group, context: Context): Outcome {
  const { atoms, joins } = group;
  const seen = (from: number, to: number): string => s.text.slice(from, to).trim();
  const whole = seen(group.start, group.end);
  const hasUnit = atoms.some((atom) => atom.unit !== undefined);
  const out = (read: TorqueRead, limit: 'min' | 'max' | null = null): Outcome => ({ read, start: group.start, end: group.end, limit, hasUnit });
  const first = atoms[0];
  if (!first || group.unbalanced) return out(refuse('TORQUE_UNREADABLE', whole));

  /** What is wrong with one value by itself, or null. */
  const fault = (atom: Atom, unit: Torque['unit'] | null | undefined): TorqueRead | null => {
    const core = seen(atom.numFrom, atom.coreEnd);
    if (atom.tok.k === 'frac') return unit === undefined ? refuse('TORQUE_UNREADABLE', whole) : refuse('TORQUE_FRACTION', core);
    if (atom.tok.k === 'bad') return unit === undefined ? refuse('TORQUE_UNREADABLE', whole) : refuse('TORQUE_UNCLEAR', core);
    if (atom.odd) return refuse(atom.odd, atom.odd === 'TORQUE_RANGE' ? whole : core);
    if (unit === null) return refuse('TORQUE_UNIT_UNKNOWN', core);
    const number = numberOf(atom.tok.raw);
    if (number.unclear) return refuse('TORQUE_UNCLEAR', core);
    if (!(number.value > 0)) return refuse('TORQUE_ZERO', atoms.length > 1 ? whole : core);
    return null;
  };
  const noteOf = (parts: readonly Note[]): string | undefined => (parts.length > 0 ? parts.map((part) => part.t).join(', ') : undefined);

  if (atoms.some((atom) => atom.sign)) return out(refuse('TORQUE_SIGN', atoms.length === 1 ? seen(first.start, first.coreEnd) : whole));

  if (atoms.length === 1) {
    const bad = fault(first, first.unit);
    if (bad) return out(bad);
    if (first.tok.k !== 'num') return out(refuse('TORQUE_UNREADABLE', whole));
    const number = numberOf(first.tok.raw);
    const comma = number.comma ? { notes: ['DECIMAL_COMMA'] } : {};
    const note = noteOf([...first.notes, ...group.tail.notes]);
    const limit = first.limit ?? group.tail.limit;
    if (group.tail.clash || (first.limit && group.tail.limit && first.limit !== group.tail.limit)) return out(refuse('TORQUE_RANGE', whole));
    if (first.unit === undefined) {
      // A bare number is a torque only in a cell, in the unit of the heading or of the unit column.
      if (!context.cell) return out(refuse('TORQUE_UNREADABLE', whole));
      if (!context.hint) return out(refuse(first.notes.every((part) => part.k === 'tol') ? 'TORQUE_NO_UNIT' : 'TORQUE_UNREADABLE', whole));
      // With a limit word or a turn and no unit of its own, it is asked about.
      if (first.notes.some((part) => part.k !== 'tol')) return out(refuse('TORQUE_UNREADABLE', whole));
      return out({ ok: true, value: note ? { value: number.value, unit: context.hint, note } : { value: number.value, unit: context.hint }, rule: 'torque.heading-unit', from: first.numFrom, to: first.coreEnd, ...comma }, limit);
    }
    if (first.unit === null) return out(refuse('TORQUE_UNIT_UNKNOWN', seen(first.numFrom, first.coreEnd)));
    return out({ ok: true, value: note ? { value: number.value, unit: first.unit, note } : { value: number.value, unit: first.unit }, rule: 'torque.value-unit', from: first.numFrom, to: first.coreEnd, ...comma }, limit);
  }

  // Two values or more. First: how each stands to the next.
  const units: (Torque['unit'] | null | undefined)[] = atoms.map((atom) => atom.unit);
  type Relation = 'same' | 'range' | 'unclear' | 'unreadable' | 'two';
  const relations: Relation[] = [];
  const sameValue = (a: Atom, b: Atom): boolean => a.tok.k === 'num' && b.tok.k === 'num' && numberOf(a.tok.raw).value === numberOf(b.tok.raw).value;
  for (let i = 0; i + 1 < atoms.length; i += 1) {
    const a = atoms[i];
    const b = atoms[i + 1];
    const join = joins[i];
    if (!a || !b || !join) continue;
    const aHas = a.unit !== undefined;
    const bHas = b.unit !== undefined;
    const hint = context.cell ? context.hint : undefined;
    let relation: Relation;
    if (join.glued) relation = 'unclear';
    else if (join.compare) relation = 'range';
    else if (join.same) {
      if (aHas && bHas) relation = 'same';
      else if (hint && (aHas || bHas)) {
        relation = 'same';
        if (!aHas) units[i] = hint;
        else units[i + 1] = hint;
      } else relation = 'unreadable';
    } else if (join.range) relation = 'range';
    else if (join.soft) relation = aHas && bHas && a.unit !== b.unit ? 'same' : 'range';
    else if (aHas && bHas) {
      if (a.unit !== b.unit) relation = 'same';
      else relation = sameValue(a, b) || a.tok.k !== 'num' || b.tok.k !== 'num' || join.opens > 0 ? 'same' : 'two';
    } else if (join.opens > 0 && hint && (aHas || bHas)) {
      relation = 'same';
      if (!aHas) units[i] = hint;
      else units[i + 1] = hint;
    } else if (!aHas && bHas && b.front) {
      // "0.6 max 0.8 Nm": a number, then a limit word and a value.
      relation = b.limit ? 'range' : 'unreadable';
    } else if (!aHas && bHas && join.opens === 0 && join.closes === 0) relation = 'unclear';
    else relation = 'unreadable';
    relations.push(relation);
  }

  // The least and the most in one group are a range, whatever stands between them.
  const limits = new Set(atoms.map((atom) => atom.limit).filter((limit) => limit !== null));
  if (group.tail.limit) limits.add(group.tail.limit);
  if (limits.size > 1 || group.tail.clash || relations.includes('range')) return out(refuse('TORQUE_RANGE', whole));
  // Two numbers with nothing between them that parts them: "1 500 Nm", "0.6, 0.8 Nm", "0;6 Nm". Read as neither.
  if (relations.includes('unclear')) return out(refuse(hasUnit ? 'TORQUE_UNCLEAR' : 'TORQUE_UNREADABLE', whole));
  // Two values of which one has no unit, with nothing known that makes them one.
  if (relations.includes('unreadable')) return out(refuse('TORQUE_UNREADABLE', whole));
  // A number that is not one, a fraction, a unit this tool does not carry: said of the value itself.
  const faults = atoms.map((atom, index) => fault(atom, units[index]));
  const exact = faults.find((bad) => bad !== null && !bad.ok && bad.code !== 'TORQUE_UNREADABLE');
  if (exact) return out(exact);
  if (faults.some((bad) => bad !== null)) return out(refuse('TORQUE_UNREADABLE', whole));
  if (relations.includes('two')) return out(refuse('TORQUE_UNITS_DISAGREE', whole));

  // One torque said twice or more: every one must agree with the first.
  const firstUnit = units[0];
  if (first.tok.k !== 'num' || firstUnit === undefined || firstUnit === null) return out(refuse('TORQUE_UNREADABLE', whole));
  const value = numberOf(first.tok.raw);
  const said = { value: value.value, unit: firstUnit };
  for (let i = 1; i < atoms.length; i += 1) {
    const atom = atoms[i];
    const unit = units[i];
    if (!atom || atom.tok.k !== 'num' || unit === undefined || unit === null) return out(refuse('TORQUE_UNREADABLE', whole));
    if (!torquesAgree(said, { value: numberOf(atom.tok.raw).value, unit })) return out(refuse('TORQUE_UNITS_DISAGREE', whole));
  }
  // A limit word that leads in to a later saying ("0.6 Nm, under 5.3 in-lb") is not moved to the first: the two are asked about.
  if (atoms.slice(1).some((atom) => atom.front && atom.limit !== null)) return out(refuse('TORQUE_UNREADABLE', whole));
  // What is said with a later one is the torque's when it is a limit or a turn the first does not have; "approx." there is about that value only.
  const parts = [...first.notes];
  for (const atom of atoms.slice(1)) {
    for (const part of atom.notes) if (part.k !== 'word' && !parts.some((had) => had.k === part.k && had.t === part.t)) parts.push(part);
  }
  for (const part of group.tail.notes) if (!parts.some((had) => had.k === part.k && had.t === part.t)) parts.push(part);
  const note = noteOf(parts);
  const last = atoms[atoms.length - 1];
  // The torque covers every reading of it, with the bracket that closes the last.
  const closed = /^\s*[)\]}]/.exec(s.work.slice(last?.coreEnd ?? group.end, group.end));
  const to = closed ? (last?.coreEnd ?? group.end) + closed[0].length : (last?.coreEnd ?? group.end);
  return out(
    {
      ok: true,
      value: note ? { ...said, note } : said,
      rule: first.unit === undefined ? 'torque.heading-unit' : 'torque.value-unit',
      from: first.numFrom,
      to,
      ...(value.comma ? { notes: ['DECIMAL_COMMA'] } : {}),
    },
    [...limits][0] ?? null,
  );
}

/** True when a group may start at piece `i`: a number, a sign in front of one, or a limit word in front of one. */
function startsGroup(s: Scan, i: number): boolean {
  const tok = s.toks[i];
  if (!tok) return false;
  if (isNumberish(tok)) return true;
  if (tok.k === 'mark') {
    // The head of an arrow is not a sign.
    if ('<>'.includes(tok.c) && isMark(s.toks[i - 1], '-=')) return false;
    if ('<>≤≥~≈'.includes(tok.c)) return isNumberish(s.toks[skipWs(s, isMark(s.toks[i + 1], '=') ? i + 2 : i + 1)]);
    if ('-+−±'.includes(tok.c)) return isNumberish(s.toks[i + 1]);
    return false;
  }
  if (tok.k === 'word') {
    const front = rx(s, LIMIT_FRONT, i);
    return front !== null && isNumberish(s.toks[front.next]);
  }
  return false;
}

/** Every group of a text, wherever it stands, each read as in a cell with no heading unit. For saying what is wrong with a cell that was not understood. */
function looseOutcomes(s: Scan): Outcome[] {
  const found: Outcome[] = [];
  for (let i = 0; i < s.toks.length; ) {
    const group = startsGroup(s, i) ? parseGroup(s, i) : null;
    if (group && group.next > i) {
      found.push(classify(s, group, { cell: true }));
      i = group.next;
    } else i += 1;
  }
  return found;
}

const SPECIFIC = new Set(['TORQUE_UNCLEAR', 'TORQUE_FRACTION', 'TORQUE_RANGE', 'TORQUE_UNITS_DISAGREE', 'TORQUE_UNIT_UNKNOWN', 'TORQUE_SIGN', 'TORQUE_ZERO']);

/**
 * A whole Torque cell of a step spreadsheet.
 *
 * Every character must be accounted for: a value (a bare number takes `unitHint`, the unit of the
 * heading or of the unit column), its unit, a tolerance, a limit word, a turn, the same value again
 * in another unit, and a thread size that names what the torque is for ("M3: 0.6 Nm; M4: 1.2 Nm").
 * The result is torques only, or refusals only: when anything in the cell was not understood,
 * nothing is read from the rest of it. An empty cell gives an empty list.
 */
export function parseTorqueCell(text: string, unitHint?: Torque['unit']): TorqueRead[] {
  const whole = text.trim();
  if (whole === '') return [];
  const s = scan(text);
  const { toks } = s;
  /** The cell was not understood: the most exact thing that can be said of it. */
  const notUnderstood = (): TorqueRead[] => {
    // A cell that is one whole sentence ("Tighten the 4 screws to 0.6 Nm.") is read as a sentence is, by the closed rules of prose.
    const parts = sentences(text, true);
    const only = parts.length === 1 ? parts[0] : undefined;
    if (only && s.toks.some((tok) => tok.k === 'word')) {
      const piece = readPiece(only.text, 'sentence');
      // (A label and a value alone are the cell grammar's own business: only a whole tightening clause is read here.)
      const reads = piece.sayings.every((saying) => !saying.leans) ? stepReads([piece], [only.from], false) : [];
      if (reads.length > 0 && reads.every((read) => read.ok)) return reads;
    }
    const loose = looseOutcomes(s);
    const exact = loose.find((each) => each.hasUnit && !each.read.ok && SPECIFIC.has(each.read.code));
    if (exact) return [exact.read];
    const reads = loose.flatMap((each) => (each.read.ok && each.hasUnit ? [each.read.value] : []));
    const one = reads[0];
    if (one && reads.some((other) => other.unit !== one.unit && !torquesAgree(one, other))) return [refuse('TORQUE_UNITS_DISAGREE', whole)];
    return [refuse('TORQUE_UNREADABLE', whole)];
  };

  let i = skipWs(s, 0);
  let end = toks.length;
  while (end > 0 && toks[end - 1]?.k === 'ws') end -= 1;
  // One pair of quotes or brackets round the whole cell.
  const opener = toks[i];
  const closer = toks[end - 1];
  if (opener?.k === 'mark' && closer?.k === 'mark' && end - 1 > i) {
    const pairs = ['()', '[]', '""', '“”', "''", '‘’'];
    if (pairs.includes(`${opener.c}${closer.c}`)) {
      i += 1;
      end -= 1;
      // (A bare number in brackets or quotes is not a plain value: "(0.6)" under a unit heading is asked about.)
      if (toks.slice(i, end).every((tok) => tok.k === 'ws' || isNumberish(tok))) return notUnderstood();
    }
  }
  const outcomes: Outcome[] = [];
  /** The thread size each torque is for, as written ("M3", "M3x8"), or null. */
  const sizes: (string | null)[] = [];
  for (let n = 0; ; n += 1) {
    i = skipWs(s, i);
    // What the torque is for: a thread size ("M3", "M3x8:"), or the word "torque" itself.
    const label = toks[i];
    let named = false;
    if (label?.k === 'name' && SIZE.test(label.low)) {
      named = true;
      sizes[n] = text.slice(label.from, label.to);
      i = skipWs(s, i + 1);
      if (isMark(toks[i], ':')) i = skipWs(s, i + 1);
    } else if (n === 0 && label?.k === 'word' && label.low === 'torque' && isMark(toks[skipWs(s, i + 1)], ':=')) i = skipWs(s, skipWs(s, i + 1) + 1);
    if (n > 0 && !named) return notUnderstood();
    const group = i < end && startsGroup(s, i) ? parseGroup(s, i) : null;
    if (!group || group.next > end) return notUnderstood();
    outcomes.push(classify(s, group, { cell: true, hint: unitHint }));
    const between = toks[group.next];
    i = skipWs(s, group.next);
    if (i >= end) break;
    // A full stop that closes the cell: only behind a unit, a note word or a closing bracket. Straight behind a number it may be
    // the point of a number that was not finished ("6." for "6.5").
    if (isMark(toks[i], '.') && skipWs(s, i + 1) >= end) {
      const closed = toks[i - 1];
      if (closed !== undefined && (closed.k === 'unit' || closed.k === 'word' || isMark(closed, ')]'))) break;
      return notUnderstood();
    }
    // A second torque for a second named thing: after ";", ",", "/", "and", or on a line of its own.
    if (isMark(toks[i], ';,/')) i += 1;
    else if (toks[i]?.k === 'word' && (toks[i] as { low: string }).low === 'and') i += 1;
    else if (!(between?.k === 'ws' && /\n/.test(s.work.slice(between.from, between.to)))) return notUnderstood();
  }
  const refused = outcomes.filter((each) => !each.read.ok);
  if (refused.length > 0) return refused.map((each) => each.read);
  // The same size with the same torque twice ("M3: 0.6 Nm; M3: 0.6 Nm") is one torque.
  for (let n = outcomes.length - 1; n > 0; n -= 1) {
    const read = outcomes[n]?.read;
    const twin = outcomes.findIndex((each, at) => at < n && read?.ok === true && each.read.ok && (sizes[at] ?? '').toLowerCase() === (sizes[n] ?? '').toLowerCase() && each.read.value.value === read.value.value && each.read.value.unit === read.value.unit && (each.read.value.note ?? '') === (read.value.note ?? ''));
    if (twin >= 0) {
      outcomes.splice(n, 1);
      sizes.splice(n, 1);
    }
  }
  if (outcomes.length < 2) return outcomes.map((each) => each.read);
  // Two torques or more in one cell: each keeps the size it is for as the head of its note ("M3: 0.6 Nm; M4: 1.2 Nm" is 0.6 N·m "M3"
  // and 1.2 N·m "M4"). Without its size a torque would no longer say which screws it is for; one with no size is asked about.
  if (outcomes.some((_, n) => !sizes[n])) return notUnderstood();
  return outcomes.map((each, n): TorqueRead => {
    const read = each.read;
    if (!read.ok) return read;
    return { ...read, value: { ...read.value, note: read.value.note !== undefined ? `${sizes[n] ?? ''}, ${read.value.note}` : (sizes[n] ?? '') } };
  });
}

/**
 * A Torque unit cell: a unit this tool knows, and perhaps a limit or note word with it ("Nm max", "Nm (max)", "max. Nm").
 * The word is the torque's note. null for anything else.
 */
export function parseUnitCell(text: string): { unit: Torque['unit']; note?: string } | null {
  const plain = foldTorqueUnit(text);
  if (plain) return { unit: plain };
  const s = scan(text);
  let i = skipWs(s, 0);
  const notes: string[] = [];
  if (s.toks[i]?.k === 'word') {
    const lead = rx(s, LIMIT_FRONT, i);
    const written = lead?.match[1] ?? '';
    if (!lead || written === '' || mixedCase(s.text.slice(lead.match.index, lead.end))) return null;
    notes.push(squeeze(written));
    i = lead.next;
  }
  const unit = s.toks[i];
  if (unit?.k !== 'unit' || unit.unit === null) return null;
  const behind = parseBehind(s, i + 1, true, notes.length > 0);
  if (behind.clash || behind.notes.some((note) => note.k === 'turn' || note.k === 'tol')) return null;
  notes.push(...behind.notes.map((note) => note.t));
  let rest = skipWs(s, behind.next);
  if (isMark(s.toks[rest], '.')) rest = skipWs(s, rest + 1);
  if (rest < s.toks.length || notes.length !== 1) return null;
  return { unit: unit.unit, note: notes[0] ?? '' };
}

// ---- the sentences of a text ----

/**
 * The sentences of a text, each with its place in it. A sentence ends at ". ", "! " or "? " and at
 * a line break; not inside a number (0.6), not after an abbreviation (No., approx., e.g., i.e.,
 * Fig., min., max., Rev.), and not before a word that starts in lower case.
 *
 * `fine` is for the torque reader: a stop and a space end a sentence also before a word in lower
 * case ("Put the lid on. max. 0.8 Nm" is two), so that what stands behind a stop is never taken
 * for the rest of what stands before it.
 */
export function sentences(text: string, fine = false): { text: string; from: number; to: number }[] {
  const out: { text: string; from: number; to: number }[] = [];
  let start = 0;
  const push = (end: number) => {
    let from = start;
    let to = end;
    while (from < to && /\s/.test(text[from] ?? '')) from += 1;
    while (to > from && /\s/.test(text[to - 1] ?? '')) to -= 1;
    if (to > from) out.push({ text: text.slice(from, to), from, to });
    start = end;
  };
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i] ?? '';
    if (char === '\n') {
      push(i + 1);
      continue;
    }
    if (char !== '.' && char !== '!' && char !== '?') continue;
    // Closing brackets and quotes belong to the sentence they close.
    let end = i + 1;
    while (end < text.length && /[)\]"'”’]/.test(text[end] ?? '')) end += 1;
    if (end < text.length && !/\s/.test(text[end] ?? '')) continue; // "0.6", "e.g.", "file.txt"
    let next = end;
    while (next < text.length && (text[next] === ' ' || text[next] === '\t')) next += 1;
    if (next >= text.length || text[next] === '\n') continue; // the end of the line ends it anyway
    if (char === '.') {
      const word = /([\p{L}.]+)$/u.exec(text.slice(start, i))?.[1]?.toLowerCase() ?? '';
      // (For the torque reader a limit word with its stop ends a sentence when a capital letter follows: "0.8 Nm max. No more.")
      const closes = fine && /^(?:max|min|approx|nom|typ|tol)$/.test(word) && /^\p{Lu}/u.test(text.slice(next));
      if (ABBREVIATIONS.includes(word) && !closes) continue;
      if (!fine && /^\p{Ll}/u.test(text.slice(next))) continue;
      // (A stop inside a torque unit is not the end of a sentence: "6 in. lbs", "4 ft. lb".)
      const unit = sticky(UNIT_AT, text, i - word.length);
      if (fine && word !== '' && unit !== null && unit[0].length > word.length + 1) continue;
    }
    push(end);
  }
  push(text.length);
  return out;
}

// ---- a sentence ----

/** The piece before `i` that is not white space. */
const before = (s: Scan, i: number): { tok: Tok | undefined; index: number } => {
  let k = i - 1;
  while (k >= 0 && s.toks[k]?.k === 'ws') k -= 1;
  return { tok: k >= 0 ? s.toks[k] : undefined, index: k };
};
const after = (s: Scan, i: number): { tok: Tok | undefined; index: number } => {
  const k = skipWs(s, i + 1);
  return { tok: s.toks[k], index: k };
};

/** True when the number at piece `i` is named by the word in front of it: "step 3", "table 2", "No. 6", "P/N 1234", "#4". */
function labelled(s: Scan, i: number): boolean {
  let prev = before(s, i);
  if (isMark(prev.tok, '#')) return true;
  if (isMark(prev.tok, '.:')) prev = before(s, prev.index);
  const tok = prev.tok;
  return tok !== undefined && (tok.k === 'word' || tok.k === 'name') && LABELS.has(tok.low);
}

/** True when the number at piece `i` is something else the grammar knows: a count and its noun, a measure, a temperature, a named number. */
function accounted(s: Scan, i: number): boolean {
  const tok = s.toks[i];
  if (tok?.k !== 'num') return false;
  if (labelled(s, i)) return true;
  const prev = before(s, i);
  // "x 2", "× 2": how often.
  if ((prev.tok?.k === 'word' && prev.tok.low === 'x') || isMark(prev.tok, '×')) return true;
  const next = s.toks[i + 1];
  const follows = after(s, i);
  // "nine (9)": the count said again in digits.
  if (isMark(prev.tok, '(') && isMark(follows.tok, ')')) {
    const word = before(s, prev.index).tok;
    if (word?.k === 'word' && NUMBER_WORDS[word.low] !== undefined) return true;
  }
  // "20 °C"
  if (isMark(follows.tok, '°')) {
    const scale = s.toks[follows.index + 1];
    return scale?.k === 'word' && /^[cf]$/.test(scale.low) && scale.from === follows.tok.to;
  }
  if (isMark(follows.tok, '×')) return /^\d{1,4}$/.test(tok.raw);
  if (next?.k !== 'ws' || !follows.tok || (follows.tok.k !== 'word' && follows.tok.k !== 'name')) return false;
  const word = follows.tok.low;
  if (NOT_NOUNS.has(word)) return false;
  // "5.3 in", "0.6 N", "5 lb" with nothing behind it, or with a mark or a dash: the head of a torque unit that was broken ("5.3 in;-lb", "0.6 N<m").
  if (UNIT_HEAD.test(word)) {
    const behind = s.toks[follows.index + 1];
    const further = s.toks[follows.index + 2];
    if (behind === undefined || (behind.k === 'mark' && !(',.;:)'.includes(behind.c) && (further === undefined || further.k === 'ws'))) || (behind.k === 'ws' && (further === undefined || further.k === 'mark'))) return false;
  }
  if (/^\d{1,4}$/.test(tok.raw)) return true;
  // ("1.2 in the second pass": a number with a point before "in" and more words is not a length in inches.)
  if (word === 'in') return false;
  return MEASURES.has(word);
}

/** Words for a measure that are also the head of a torque unit: newtons, inches, feet, pounds, ounces, kilograms. */
const UNIT_HEAD = /^(?:[ckm]?n|newtons?|in|inch|inches|ft|foot|feet|lbf?s?|pounds?|ozf?|kgf?|kp|kpm|g)$/;

/** What a bracket behind a value may point to: "(see table 2)", "(page 12)", "(fig. 3)". */
const REFERENCE = new Set(['fig', 'figure', 'table', 'page', 'step', 'steps', 'section', 'item', 'pos', 'position', 'drawing', 'sheet', 'ref', 'stage']);
/** What a count behind a value may count: "(4 places)", "to 4 corners". */
const COUNT_NOUNS = new Set<string>([...NON_PART_NOUNS, ...FASTENER_WORDS, ...COUNT_UNITS, ...PACK_WORDS, 'standoff', 'screw', 'bolt', 'nut', 'pass', 'notch', 'stage', 'location', 'rail', 'bracket', 'clip', 'tab']);
const isCountNoun = (word: string): boolean => COUNT_NOUNS.has(word) || COUNT_NOUNS.has(word.replace(/e?s$/, '')) || COUNT_NOUNS.has(word.replace(/s$/, '')) || /^(?:times|passes|notches|percent|degrees?|deg|x|people)$/.test(word);
const NOTES_BEHIND = ['maximum', 'max', 'minimum', 'min', 'approximately', 'approx', 'nominal', 'nom', 'typical', 'typ', 'or less', 'or more', 'at most', 'at least', 'twice'];
const NOTE_BEHIND = new RegExp(`^(?:${NOTES_BEHIND.map((word) => word.replace(/ /g, '\\s+')).join('|')})(?![\\p{L}])`, 'iu');

// ---- the closed lists of the sentence reader ----
//
// Prose is judged by what is understood, never by what is distrusted. Each list below is CLOSED: a torque is written from a
// sentence only when every piece of its clause is in one of them (rules R1 to R3), and the rest of its step holds nothing that
// may bear on it (R4, R5). A word that is in no list is not passed over: it makes the torque a question. Each list is written
// here once, and nothing else in this file decides what a sentence may hold.

/**
 * CLOSED (R1a). The verbs of a tightening clause, each with the form it has behind "are", "must be" and their like. After any
 * other verb ("strips at", "fails at", "are at", "starts at around") a value is never read.
 */
const TIGHTENING_VERBS: ReadonlyMap<string, string> = new Map([
  ['tighten', 'tightened'],
  ['retighten', 'retightened'],
  ['re-tighten', 're-tightened'],
  ['torque', 'torqued'],
  ['fasten', 'fastened'],
  ['secure', 'secured'],
  ['snug', 'snugged'],
]);
/** CLOSED (R1a). The tightening verbs of two words: "tighten down", "screw down" (and "tightened down", "screwed down"). */
const DOWN_VERBS: ReadonlyMap<string, string> = new Map([
  ['tighten', 'tightened'],
  ['screw', 'screwed'],
]);
const TIGHTENED = new Set<string>([...TIGHTENING_VERBS.values(), ...DOWN_VERBS.values()]);
/** CLOSED (R1a). What stands between the thing that is tightened and "tightened": "the screws ARE tightened to", "MUST BE torqued to". Longest first. */
const PASSIVE_LEADS: readonly (readonly string[])[] = [['are', 'to', 'be'], ['is', 'to', 'be'], ['must', 'be'], ['should', 'be'], ['shall', 'be'], ['are'], ['is']];
/** CLOSED (R1a). What may be set to a value: "set the torque to", "set the driver to", "set the screwdriver to". */
const SET_NOUNS = new Set(['torque', 'driver', 'screwdriver']);
/** CLOSED (R1a). The lead-ins of more than one word. The others are "to", "at" and a colon. Longest first. */
const LONG_LEAD_INS: readonly (readonly string[])[] = [
  ['to', 'a', 'final', 'torque', 'of'],
  ['to', 'a', 'torque', 'of'],
  ['with', 'a', 'torque', 'of'],
];
/** CLOSED (R1a). A lead-in that is its own clause: "apply a torque of 0.6 Nm", "use a torque of 0.6 Nm". */
const APPLY_LEADS: readonly (readonly string[])[] = [
  ['apply', 'a', 'torque', 'of'],
  ['use', 'a', 'torque', 'of'],
];
/** CLOSED (R1a). The words a clause may open with. Longest first. ("Using a T10 driver," and "With the driver," are the other openers: see toolOpener.) */
const OPENERS: readonly (readonly string[])[] = [['and', 'then'], ['after', 'that'], ['then'], ['and'], ['next'], ['now'], ['finally'], ['lastly'], ['first'], ['afterwards']];
/** CLOSED (R1a). What may stand straight before the verb: "evenly tighten", "hand tighten", "finger-tighten". */
const VERB_ADVERBS = new Set(['evenly', 'fully', 'finally', 'lightly', 'gently', 'carefully', 'firmly', 'hand', 'finger']);
/** CLOSED (R1b). The fastener nouns of a label, and of what a torque is for. */
const FASTENER_NOUNS = new Set(['screw', 'screws', 'bolt', 'bolts', 'nut', 'nuts', 'fastener', 'fasteners', 'standoff', 'standoffs', 'thumbscrew', 'thumbscrews']);
/** CLOSED (R1b). The labels that say "torque". Longest first. */
const TORQUE_LABELS: readonly (readonly string[])[] = [['tightening', 'torque'], ['final', 'torque'], ['screw', 'torque'], ['torque', 'value'], ['torque', 'setting'], ['torque']];
/** CLOSED (R3). The shapes and kinds of "in a cross pattern", "in a diagonal sequence", "in a star order". */
const TAIL_SHAPES = new Set(['cross', 'diagonal', 'star', 'criss-cross', 'crisscross']);
const TAIL_KINDS = new Set(['pattern', 'sequence', 'order']);
/**
 * CLOSED (R2, R3, R4). The verbs an instruction begins with: what is done to a part, a cable, a tool or the work itself.
 * None of them turns, tightens or loosens anything (not turn, rotate, screw, loosen, release, undo).
 */
const INSTRUCTION_VERBS = new Set([
  'fit', 'refit', 'install', 'reinstall', 'place', 'replace', 'seat', 'reseat', 'insert', 'reinsert', 'slide', 'lower', 'lift', 'raise', 'align', 'attach', 'reattach', 'mount',
  'connect', 'reconnect', 'plug', 'route', 'close', 'open', 'remove', 'hold', 'press', 'push', 'pull', 'start', 'position', 'put', 'lay', 'hook', 'engage', 'lock', 'check',
  'ensure', 'verify', 'confirm', 'inspect', 'repeat', 'locate', 'guide', 'feed', 'clip', 'snap', 'use', 'apply', 'keep', 'leave', 'wait', 'clean', 'wipe', 'peel', 'work',
  'support', 'rest', 'drop', 'fold', 'tuck', 'tie', 'cover', 'slot', 'set', 'make', 'take', 'move', 'bring', 'carry', 'hang', 'stand', 'tilt', 'pass', 'run', 'mark', 'note',
  'read', 'see', 'follow', 'continue', 'go', 'proceed', 'stop', 'line',
]);
/** CLOSED. Words that say "no". */
const NO_WORD = /^(?:not|no|never|none|nothing|nobody|nowhere|neither|nor|hardly|barely|scarcely|seldom|without|cannot|dont|cant|wont|\p{L}+n['’]t)$/u;
/** CLOSED. Words that put a value in doubt. */
const DOUBT_WORDS = new Set([
  'old', 'was', 'were', 'former', 'formerly', 'previous', 'previously', 'instead', 'wrong', 'avoid', 'except', 'unless', 'rather', 'obsolete', 'superseded', 'longer', 'tbc', 'tbd',
  'tba', 'unconfirmed', 'confirmed', 'provisional', 'pending', 'draft', 'maybe', 'probably', 'perhaps', 'possibly', 'supposedly', 'think', 'believe', 'guess', 'remember',
  'reference', 'unknown', 'unsure', 'ignore', 'incorrect', 'outdated', 'deprecated', 'cancelled', 'withdrawn',
]);
/** CLOSED. Limit words that say a limit and nothing else. */
const LIMIT_PURE = new Set([
  'max', 'maximum', 'min', 'minimum', 'limit', 'limits', 'most', 'least', 'exceed', 'exceeds', 'exceeded', 'exceeding', 'approx', 'approximately', 'roughly', 'circa', 'ca',
  'nominal', 'nominally', 'nom', 'typ', 'typical', 'typically', 'tolerance', 'tol', 'lsl', 'usl', 'upwards', 'upward', 'than',
]);
/** CLOSED. Limit words that are also everyday words of place and amount ("the screws under the fan", "the upper screws"). */
const LIMIT_PLACE = new Set(['up', 'over', 'under', 'above', 'below', 'about', 'around', 'more', 'less', 'greater', 'higher', 'lower', 'upper', 'beyond']);
/** CLOSED (R1a). Words of how much, how far and how often: none of them may stand in what is tightened ("the screws only", "them almost", "the nuts twice"). */
const AMOUNT_WORDS = new Set(['only', 'just', 'almost', 'nearly', 'exactly', 'half', 'double', 'triple', 'twice', 'thrice', 'once', 'initially', 'partly', 'partially', 'turn', 'turns', 'rotation', 'rotations', 'revolution', 'revolutions']);
/** CLOSED (R1a). Behind the fastener noun of what is tightened only a place may follow: "the screws ON the cover", "the nuts OF each heatsink", "the screws AND the nuts". */
const PLACE_WORDS = new Set(['on', 'of', 'in', 'at', 'for', 'from', 'under', 'behind', 'along', 'around', 'near', 'beside', 'inside', 'through', 'across', 'above', 'below', 'between', 'holding', 'securing', 'retaining', 'fixing', 'and']);
/** CLOSED (R4). The nouns that speak of the value itself. */
const VALUE_NOUNS = new Set(['torque', 'torques', 'value', 'values', 'figure', 'figures', 'setting', 'settings', 'spec', 'specs', 'specification', 'specifications']);
/** CLOSED. Small words that name nothing: a number behind one of them is not a number behind a noun. */
const SMALL_WORDS = new Set([
  'to', 'at', 'of', 'and', 'or', 'then', 'by', 'with', 'from', 'for', 'in', 'on', 'onto', 'into', 'is', 'are', 'be', 'per', 'as', 'if', 'the', 'a', 'an', 'x', 'its', 'their',
  'this', 'that', 'these', 'those', 'each', 'every', 'all', 'both', 'through', 'thru', 'until', 'plus', 'further', 'another', 'again',
]);
/** CLOSED. Words that begin a thing and are not its name: "the screws", "all four screws". */
const THING_STARTS = new Set(['the', 'a', 'an', 'all', 'each', 'both', 'every', 'these', 'those', 'its', 'their', 'your', 'this', 'that']);
/** The most values one sentence may hold. A sentence with more is not read value by value: it is asked about once. */
const MOST_VALUES = 40;

const TOOL_NOUN = new Set<string>(TOOL_NOUNS.flatMap((noun) => [noun, `${noun}s`]));
/** A tightening verb in any of its forms, anywhere in a text: for a sentence about tightening whose number has no unit. */
const TIGHTENING = new RegExp(`(?:^|[^\\p{L}])(?:${[...TIGHTENING_VERBS.keys(), ...TIGHTENED, 'tightening', 'torquing', 'fastening', 'securing', 'tightens', 'fastens', 'secures'].join('|')})(?![\\p{L}])`, 'iu');

// ---- the pieces of a sentence, without the white space ----

type Sig = Exclude<Tok, { k: 'ws' }>;
interface Line {
  s: Scan;
  /** The pieces that are not white space. */
  t: Sig[];
  /** For each of them, its place among all the pieces of the scan. */
  ix: number[];
  /** The piece that starts at a character. */
  at: Map<number, number>;
}

function lineOf(s: Scan): Line {
  const t: Sig[] = [];
  const ix: number[] = [];
  const at = new Map<number, number>();
  s.toks.forEach((tok, index) => {
    if (tok.k === 'ws') return;
    at.set(tok.from, t.length);
    t.push(tok);
    ix.push(index);
  });
  return { s, t, ix, at };
}

/** The word at a place, in lower case; '' for anything that is not a plain word. */
const lw = (tok: Tok | undefined): string => (tok !== undefined && tok.k === 'word' ? tok.low : '');
/** True when the words stand at `j`, one after the other. */
const seq = (l: Line, j: number, words: readonly string[]): boolean => j >= 0 && words.every((word, n) => lw(l.t[j + n]) === word);

/** A whole number of one to three digits, straight behind a noun ("slot 3"), or in a run of such numbers behind one ("screws 1 to 4", "holes 1, 2 and 3"). `run` is how many numbers the run has up to this one. */
function behindNoun(s: Scan, i: number): { run: number } | null {
  let k = i;
  let run = 1;
  for (;;) {
    const tok = s.toks[k];
    if (tok?.k !== 'num' || !/^(?:0|[1-9]\d{0,2})$/.test(tok.raw)) return null;
    const prev = before(s, k);
    if (!prev.tok) return null;
    if (prev.tok.k === 'word' && s.toks[k - 1]?.k === 'ws') {
      if (isNounWord(prev.tok.low)) return { run };
      if (!/^(?:to|and|or|through|thru)$/.test(prev.tok.low)) return null;
    } else if (!isMark(prev.tok, ',-–&')) return null;
    let back = before(s, prev.index);
    // ("1, 2, 3 and 4": a comma, and then "and".)
    if (isMark(back.tok, ',') && prev.tok.k === 'word') back = before(s, back.index);
    if (back.tok?.k !== 'num') return null;
    k = back.index;
    run += 1;
  }
}
const isNounWord = (word: string): boolean =>
  word.length >= 3 && !SMALL_WORDS.has(word) && !LIMIT_PURE.has(word) && !LIMIT_PLACE.has(word) && !NO_WORD.test(word) && !DOUBT_WORDS.has(word) && !TIGHTENING_VERBS.has(word) && !TIGHTENED.has(word) && !VALUE_NOUNS.has(word) && !INSTRUCTION_VERBS.has(word);

/** A number the grammar can place (R2, R3, R4): a count with its noun, a measure, a named number ("step 3"), a number behind a noun ("slot 3", "screws 1 to 4"). */
function placedNumber(l: Line, j: number): boolean {
  const tok = l.t[j];
  if (tok?.k !== 'num') return false;
  // ("0.6 N", "5.3 in", "5 lb": the head of a torque unit may be a torque unit that was broken. Not "2 in each bay".)
  const next = lw(l.t[j + 1]);
  if (UNIT_HEAD.test(next) && !(next === 'in' && /^\d{1,4}$/.test(tok.raw) && l.t[j + 2]?.k === 'word')) return false;
  return accounted(l.s, l.ix[j] ?? -1) || behindNoun(l.s, l.ix[j] ?? -1) !== null;
}

/** A name as a part number or a tool size is written: plain letters and digits, with a digit among them, joined by dashes, dots or slashes. ("ma６x" and "¹max" are not.) */
const plainName = (written: string): boolean => /^[A-Za-z0-9]+(?:[-./][A-Za-z0-9]+)*$/.test(written) && /\d/.test(written);

/** A thread size at `j`, with its length when it has one: "M3", "M3x8", "M3 x 4", "M3 x 4 mm". The place behind it, or `j` when no size stands there. */
function sizeAt(l: Line, j: number): number {
  const tok = l.t[j];
  if (tok?.k !== 'name' || !SIZE.test(tok.low)) return j;
  const by = l.t[j + 1];
  if ((lw(by) === 'x' || isMark(by, '×')) && l.t[j + 2]?.k === 'num') return lw(l.t[j + 3]) === 'mm' ? j + 4 : j + 3;
  return j + 1;
}

/**
 * CLOSED (R3). A tail at `j`: "each", "evenly", "alternately", "in a cross pattern", "in the order shown", "in numbered order", "in sequence",
 * "using a T10 driver", "with the 7 mm socket wrench" (up to four words). The place behind it, or `j` when no tail stands there.
 * ("by hand" is not one.)
 */
function tailAt(l: Line, j: number, b: number): number {
  const w = (n: number): string => (j + n < b ? lw(l.t[j + n]) : '');
  if (w(0) === 'each' || w(0) === 'evenly' || w(0) === 'alternately') return j + 1;
  if (w(0) === 'in') {
    if (w(1) === 'sequence') return j + 2;
    if (w(1) === 'numbered' && w(2) === 'order') return j + 3;
    if (w(1) === 'the' && w(2) === 'order' && w(3) === 'shown') return j + 4;
    if ((w(1) === 'a' || w(1) === 'an') && TAIL_SHAPES.has(w(2)) && TAIL_KINDS.has(w(3))) return j + 4;
    return j;
  }
  if ((w(0) === 'using' || w(0) === 'with') && (w(1) === 'a' || w(1) === 'an' || w(1) === 'the')) {
    // ("with a torque of" is a lead-in, not a tool.)
    if (w(2) === 'torque' && w(3) === 'of') return j;
    let k = j + 2;
    let words = 0;
    while (k < b && words < 4) {
      const tok = l.t[k];
      if (!tok) break;
      if (tok.k === 'word') {
        const low = tok.low;
        if (/^(?:to|at|and|then|in|each|evenly|using|with)$/.test(low) || NO_WORD.test(low) || DOUBT_WORDS.has(low) || LIMIT_PURE.has(low)) break;
        // (The nouns of the value itself are not the words of a tool, but for "a torque screwdriver" and "a torque setting".)
        if (VALUE_NOUNS.has(low) && !(low === 'torque' && (TOOL_NOUN.has(lw(l.t[k + 1])) || lw(l.t[k + 1]) === 'setting')) && !(low === 'setting' && lw(l.t[k - 1]) === 'torque')) break;
      } else if (tok.k === 'num') {
        if (!placedNumber(l, k)) break;
      } else if (tok.k !== 'name') break;
      k += 1;
      words += 1;
    }
    return words > 0 ? k : j;
  }
  return j;
}

/** A bracket behind a value that points somewhere or counts: "(see table 2)", "(page 12)", "(x4)", "(4 places)". The place of the bracket that closes it, or -1. */
function placedBracket(l: Line, open: number): number {
  const closes = (j: number): number => (isMark(l.t[j], ')]') ? j : -1);
  let j = open + 1;
  let tok = l.t[j];
  if (tok?.k === 'name' && /^(?:x\d{1,3}|\d{1,3}x)$/.test(tok.low)) return closes(j + 1);
  if (lw(tok) === 'x' && l.t[j + 1]?.k === 'num') return closes(j + 2);
  if (tok?.k === 'num' && /^\d{1,3}$/.test(tok.raw)) {
    const noun = lw(l.t[j + 1]);
    return noun !== '' && isCountNoun(noun) ? closes(j + 2) : -1;
  }
  if (lw(tok) === 'see' || lw(tok) === 'per') {
    j += 1;
    tok = l.t[j];
  }
  if (!REFERENCE.has(lw(tok))) return -1;
  j += 1;
  if (isMark(l.t[j], '.')) j += 1;
  return l.t[j]?.k === 'num' || l.t[j]?.k === 'name' ? closes(j + 1) : -1;
}

/** Behind a value: the tails and the brackets the grammar knows, one after the other. The place behind the last of them. */
function skipTails(l: Line, from: number, b: number): number {
  let j = from;
  for (;;) {
    const tail = tailAt(l, j, b);
    if (tail > j) {
      j = tail;
      continue;
    }
    if (isMark(l.t[j], ',') && tailAt(l, j + 1, b) > j + 1) {
      j = tailAt(l, j + 1, b);
      continue;
    }
    if (isMark(l.t[j], '([') && j < b) {
      const close = placedBracket(l, j);
      if (close >= 0 && close < b) {
        j = close + 1;
        continue;
      }
    }
    return j;
  }
}

/** What is tightened, or what a torque is for: "the 4 screws", "M3 screws", "them evenly", "the nine M3 x 4 mm screws (P/N MS-0304-ZN)". */
interface Thing {
  pieces: number;
  /** Its thread size, as written. */
  size: string | null;
  /** It names a fastener. */
  noun: boolean;
  /** The fastener noun it names, as written ("screws"); '' when it names none. */
  named: string;
}

/**
 * CLOSED (R1a). The thing between the verb and the lead-in: at most six pieces, each a plain word, a count with what it
 * counts, a thread size or a part number, and none of them a "no" word, a word of doubt or a limit word. A tail the grammar
 * knows may stand among them ("the screws in a cross pattern") and is not counted. null when anything else stands there.
 */
function readThing(l: Line, a: number, b: number): Thing | null {
  let pieces = 0;
  let size: string | null = null;
  let named = '';
  let last: 'word' | 'count' | 'other' | null = null;
  let lastLow = '';
  /** A fastener noun was said, and no place behind it yet. */
  let closed = false;
  /** The last piece is a count in words: "all four", "both". It may end the thing; a count in digits may not ("the 4" before "to 0.6 Nm"). */
  let inWords = false;
  const piece = (kind: 'word' | 'count' | 'other', low = ''): void => {
    pieces += 1;
    last = kind;
    lastLow = low;
    // (The fastener a thing names is its last word: "the lid screws". With more behind it, "the screw s", "the screws on the cover", it is not said to be what the torque is for.)
    named = '';
    inWords = false;
  };
  const written = (tok: Tok): string => l.s.text.slice(tok.from, tok.to);
  for (let j = a; j < b; ) {
    const tail = tailAt(l, j, b);
    if (tail > j) {
      j = tail;
      continue;
    }
    const tok = l.t[j];
    if (!tok) return null;
    if (tok.k === 'word') {
      const low = tok.low;
      if (NO_WORD.test(low) || DOUBT_WORDS.has(low) || LIMIT_PURE.has(low) || TIGHTENED.has(low) || AMOUNT_WORDS.has(low) || degreesAt(l, j)) return null;
      // One word of how, of the list of those that may stand before the verb, may stand in what is tightened: "the screws firmly", "them fully".
      if (VERB_ADVERBS.has(low) && low !== 'hand' && low !== 'finger') {
        j += 1;
        continue;
      }
      // A word that begins a thing stands at its head, behind another such word ("all the") or behind a place ("on the"): "again the screws" and "highest the screws" are no thing.
      if (THING_STARTS.has(low) && pieces > 0 && !(THING_STARTS.has(lastLow) || PLACE_WORDS.has(lastLow))) return null;
      // Behind the fastener noun only a place may follow, and the place begins as a thing does: "the screws on the cover", "the
      // screws of step 3", "the screws and the nuts". ("the screws only", "the nuts per screw", "the screws used to be" are not read.)
      if (closed) {
        const next = l.t[j + 1];
        const begins = j + 1 < b && next !== undefined && (THING_STARTS.has(lw(next)) || FASTENER_NOUNS.has(lw(next)) || NUMBER_WORDS[lw(next)] !== undefined || next.k === 'name' || next.k === 'num' || (next.k === 'word' && l.t[j + 2]?.k === 'num' && j + 2 < b));
        if (!PLACE_WORDS.has(low) || !begins) return null;
        closed = false;
      }
      // A plain word is letters, with a dash inside it at most ("anti-static"; "P/N" is the one other). "t'he" and "N·m" are not.
      if (!/^\p{L}+(?:-\p{L}+)*$/u.test(written(tok)) && low !== 'p/n') return null;
      // A limit word straight behind "to" or "at" is the limit of a value ("to less", "at about"), and so is "up to".
      if (LIMIT_PLACE.has(low) && /^(?:to|at)$/.test(lastLow)) return null;
      if (low === 'to' && lastLow === 'up') return null;
      if (NUMBER_WORDS[low] !== undefined && !low.includes(' ')) {
        // "nine", "nine (9)", "both": a count in words.
        let to = j + 1;
        if (isMark(l.t[to], '(') && l.t[to + 1]?.k === 'num' && isMark(l.t[to + 2], ')') && to + 2 < b) to += 3;
        piece('count', low);
        inWords = true;
        j = to;
        continue;
      }
      piece('word', low);
      if (FASTENER_NOUNS.has(low)) {
        named = written(tok);
        closed = true;
      }
      j += 1;
    } else if (tok.k === 'name') {
      // A name is written as a part number, a tool size or a thread size is: plain letters and digits.
      if (!plainName(written(tok))) return null;
      const end = Math.min(sizeAt(l, j), b);
      if (end > j) {
        size ??= squeeze(l.s.text.slice(tok.from, l.t[end - 1]?.to ?? tok.to));
        piece('other');
        j = end;
      } else {
        piece('other');
        j += 1;
      }
    } else if (tok.k === 'num') {
      // A count with what it counts ("4 screws", "4 M3 screws"), or a measure ("7 mm").
      // (A named number is a name: "the screws of step 3".)
      const isNamed = labelled(l.s, l.ix[j] ?? -1);
      if ((!isNamed && j + 1 >= b) || !accounted(l.s, l.ix[j] ?? -1) || numberOf(tok.raw).unclear) return null;
      piece(!isNamed && /^[1-9]\d{0,3}$/.test(tok.raw) ? 'count' : 'other');
      j += 1;
    } else if (isMark(tok, '(')) {
      // "(P/N MS-0304-ZN)", "(MS-0304-ZN)": a part number in brackets.
      let k = j + 1;
      if (/^(?:p\/n|pn)$/.test(lw(l.t[k]))) k += 1;
      if (isMark(l.t[k], ':')) k += 1;
      const name = l.t[k];
      if (name?.k !== 'name' || !plainName(l.s.text.slice(name.from, name.to)) || !isMark(l.t[k + 1], ')') || k + 1 >= b) return null;
      piece('other');
      j = k + 2;
    } else return null;
  }
  if (pieces > 6 || (last === 'count' && !inWords)) return null;
  // (The piece straight before the lead-in must not leave something open: "the screws up" before "to 0.8 Nm" is "up to".)
  if (last === 'word' && (/^(?:to|at|of|and|or)$/.test(lastLow) || LIMIT_PLACE.has(lastLow))) return null;
  return { pieces, size, noun: named !== '', named };
}

/** The base form of a word that ends in "ing", when that is a verb of an instruction: "starting", "making", "fitting". */
function ingVerb(word: string): boolean {
  if (!word.endsWith('ing') || word.length < 6) return false;
  const stem = word.slice(0, -3);
  return INSTRUCTION_VERBS.has(stem) || INSTRUCTION_VERBS.has(`${stem}e`) || (/([b-df-hj-np-tv-z])\1$/.test(stem) && INSTRUCTION_VERBS.has(stem.slice(0, -1)));
}

/** "hand-tighten", "finger-tighten": the word before the verb, written against it. */
const adverbVerb = (word: string): boolean => {
  const cut = word.indexOf('-');
  return cut > 0 && VERB_ADVERBS.has(word.slice(0, cut)) && TIGHTENING_VERBS.has(word.slice(cut + 1));
};

/**
 * True when what stands at `a` begins as an instruction does (R2, R3, R4): an opener or two ("Then", "Finally,"), one word of how
 * ("carefully"), and a verb of the closed list, or a tightening verb. `ing` lets the verb stand in its "-ing" form, for a clause
 * that goes on from the one before it ("..., starting from the centre").
 */
function instructionStart(l: Line, a: number, b: number, ing: boolean): boolean {
  let j = a;
  for (let n = 0; n < 2; n += 1) {
    const opener = OPENERS.find((words) => j + words.length <= b && seq(l, j, words));
    if (!opener) break;
    j += opener.length;
    if (isMark(l.t[j], ',')) j += 1;
  }
  if (j < b && VERB_ADVERBS.has(lw(l.t[j])) && j + 1 < b) j += 1;
  if (j >= b) return false;
  const word = lw(l.t[j]);
  return INSTRUCTION_VERBS.has(word) || TIGHTENING_VERBS.has(word) || adverbVerb(word) || (word === 'screw' && lw(l.t[j + 1]) === 'down') || (ing && ingVerb(word));
}

/** True when a degree sign stands at `j` that is not a temperature, or the word "degrees" behind a number. */
const degreesAt = (l: Line, j: number): boolean => {
  const tok = l.t[j];
  if (isMark(tok, '°')) {
    const scale = l.t[j + 1];
    return !(scale?.k === 'word' && /^[cf]$/.test(scale.low) && scale.from === tok.to);
  }
  return /^(?:deg|degs|degree|degrees)$/.test(lw(tok)) && isNumberish(l.t[j - 1]);
};

/** What a clause that goes with a torque may not hold (R2, R3): a torque unit, a question mark, degrees, a number the grammar cannot place. */
function holdsOdd(l: Line, a: number, b: number): boolean {
  for (let j = a; j < b; j += 1) {
    const tok = l.t[j];
    if (!tok) continue;
    if (tok.k === 'unit' || tok.k === 'bad' || tok.k === 'frac' || isMark(tok, '?') || degreesAt(l, j)) return true;
    if (tok.k === 'num' && !placedNumber(l, j)) return true;
  }
  return false;
}

/** The pieces from `j` on are only what ends a sentence: a stop, a closing bracket or quote. */
const endsAt = (l: Line, j: number): boolean => l.t.slice(j).every((tok) => isMark(tok, '.!)]"”’\''));

/**
 * Takes the openers off the end of what stands before a clause: "..., then", "... and", "Finally,", "Using a T10 driver,".
 * `b` is where what is left ends, and `joined` says a joining word ("and", "then") was among them.
 */
function stripOpeners(l: Line, a: number, end: number): { b: number; joined: boolean } {
  let b = end;
  let joined = false;
  for (;;) {
    const comma = b > a && isMark(l.t[b - 1], ',') ? 1 : 0;
    const opener = OPENERS.find((words) => b - comma - words.length >= a && seq(l, b - comma - words.length, words));
    if (opener) {
      b -= comma + opener.length;
      if (opener.includes('and') || opener.includes('then')) joined = true;
      continue;
    }
    // "Using a T10 driver,", "With the driver,": using or with, a or the, up to four words, a comma.
    if (comma === 1) {
      let k = b - 2;
      let words = 0;
      while (k >= a && words < 4 && (l.t[k]?.k === 'name' || (l.t[k]?.k === 'word' && !/^(?:a|an|the)$/.test(lw(l.t[k]))) || placedNumber(l, k))) {
        k -= 1;
        words += 1;
      }
      if (words > 0 && k - 1 >= a && /^(?:a|an|the)$/.test(lw(l.t[k])) && /^(?:using|with)$/.test(lw(l.t[k - 1])) && tailAt(l, k - 1, b - 1) === b - 1) {
        b = k - 1;
        continue;
      }
    }
    return { b, joined };
  }
}

/**
 * CLOSED (R2). What stands before a torque's clause in its sentence: clauses that each begin as an instruction does, and hold
 * no torque unit, no question mark and no number the grammar cannot place. A part of the sentence behind a comma or "and" that
 * does not begin with a verb is one more thing of the clause before it ("Fit the lid, the bezel and the rail"), and must be a
 * thing as readThing knows one.
 */
function instructions(l: Line, a: number, b: number): boolean {
  if (a >= b || holdsOdd(l, a, b)) return false;
  let from = a;
  let first = true;
  let depth = 0;
  const part = (to: number): boolean => {
    if (to <= from) return false;
    const fine = (to - from >= 2 && instructionStart(l, from, to, true)) || (!first && THING_STARTS.has(lw(l.t[from])) && readThing(l, from, to) !== null);
    first = false;
    return fine;
  };
  for (let j = a; j < b; j += 1) {
    const tok = l.t[j];
    if (isMark(tok, '([')) depth += 1;
    else if (isMark(tok, ')]')) depth -= 1;
    if (depth !== 0) continue;
    const joins = (lw(tok) === 'and' || lw(tok) === 'then') && j > from && instructionStart(l, j, b, true);
    if (isMark(tok, ',;') || joins) {
      if (!part(j)) return false;
      from = joins ? j : j + 1;
    }
  }
  return part(b);
}

/** CLOSED (R1). The verbs of the one instruction a value in closing brackets may stand behind, beside the tightening verbs: "Fit the rail with three M5 screws (2.5 Nm)." */
const FITTING_VERBS = new Set(['fit', 'refit', 'install', 'reinstall', 'secure', 'attach', 'reattach', 'mount', 'fasten']);

/**
 * CLOSED (R1). A value in brackets that close an instruction is a torque only when the last instruction before it puts fasteners
 * in: it begins with a fitting or tightening verb and names a fastener or a thread size behind that verb, and nothing before the
 * bracket says "no", doubts, limits, or speaks of a value or an amount. "Remove the old screws (0.8 Nm)", "Fit the servo (1.2 Nm)",
 * "Fit the lid with no screws (0.6 Nm)" and "Open the lid (0.6 Nm)" are not this: the value there is asked about.
 */
function fitsFasteners(l: Line, a: number, b: number): boolean {
  let fitting = false;
  let fastener = false;
  for (let j = a; j < b; j += 1) {
    const tok = l.t[j];
    if (tok?.k === 'name' && SIZE.test(tok.low)) fastener = true;
    const low = lw(tok);
    if (low === '') continue;
    if (NO_WORD.test(low) || DOUBT_WORDS.has(low) || LIMIT_PURE.has(low) || VALUE_NOUNS.has(low) || AMOUNT_WORDS.has(low)) return false;
    const before = l.t[j - 1];
    const starts = j === a || isMark(before, ',;') || lw(before) === 'and' || lw(before) === 'then';
    if (starts && (FITTING_VERBS.has(low) || TIGHTENING_VERBS.has(low) || INSTRUCTION_VERBS.has(low))) {
      fitting = FITTING_VERBS.has(low) || TIGHTENING_VERBS.has(low);
      fastener = false;
    } else if (FASTENER_NOUNS.has(low)) fastener = true;
  }
  return fitting && fastener;
}

/** One torque of a sentence, as its clause gives it: where the clause starts, and what the torque is for. */
interface Clause {
  /** Where the clause begins among the pieces of the sentence, without its openers. */
  start: number;
  kind: 'tighten' | 'label' | 'alone' | 'bracket';
  size: string | null;
  /** What it is for, when that names a fastener: "front screws". */
  noun: string | null;
}

/** The lead-in that ends straight before `g`: where it starts, or -1. CLOSED (R1a): "to", "at", a colon, "to a torque of", "to a final torque of", "with a torque of". */
function leadInBefore(l: Line, g: number, floor: number): number {
  for (const words of LONG_LEAD_INS) if (g - words.length >= floor && seq(l, g - words.length, words)) return g - words.length;
  if (g - 1 < floor) return -1;
  const prev = l.t[g - 1];
  return lw(prev) === 'to' || lw(prev) === 'at' || isMark(prev, ':') ? g - 1 : -1;
}

/**
 * CLOSED (R1a). What is tightened begins as a thing does ("the screws", "all 4 screws", "M3", "them"), or ends in a fastener
 * noun ("lid screws"), or is not said at all; one word of how may stand before it ("firmly"). "Tighten almost to", "Tighten
 * again to" and "Tighten highest to" are not this clause.
 */
function headed(l: Line, a: number, b: number, thing: Thing): boolean {
  const tails = (from: number): number => {
    let j = from;
    for (let tail = tailAt(l, j, b); tail > j; tail = tailAt(l, j, b)) j = tail;
    return j;
  };
  let j = tails(a);
  if (j < b && VERB_ADVERBS.has(lw(l.t[j])) && !/^(?:hand|finger)$/.test(lw(l.t[j]))) j = tails(j + 1);
  if (j >= b || thing.noun || thing.size !== null) return true;
  const head = l.t[j];
  const low = lw(head);
  return THING_STARTS.has(low) || low === 'them' || low === 'it' || NUMBER_WORDS[low] !== undefined || head?.k === 'num' || head?.k === 'name';
}

/**
 * CLOSED (R1a). A tightening clause that ends in the value at `g`: a tightening verb, what is tightened, a lead-in. Or its
 * plain passive ("the screws must be tightened to"), "set the torque to", "apply a torque of". null when the clause is not one
 * of these in full.
 */
function tighteningClause(l: Line, g: number, floor: number): Clause | null {
  for (const words of APPLY_LEADS) if (g - words.length >= floor && seq(l, g - words.length, words)) return { start: g - words.length, kind: 'tighten', size: null, noun: null };
  const lead = leadInBefore(l, g, floor);
  if (lead < 0) return null;
  // "set the torque to 0.6 Nm"
  if (lw(l.t[lead]) === 'to' && lead - 3 >= floor && lw(l.t[lead - 3]) === 'set' && lw(l.t[lead - 2]) === 'the' && SET_NOUNS.has(lw(l.t[lead - 1]))) return { start: lead - 3, kind: 'tighten', size: null, noun: null };
  // "set the torque driver to 0.6 Nm", "set the torque screwdriver to 0.6 Nm"
  if (lw(l.t[lead]) === 'to' && lead - 4 >= floor && lw(l.t[lead - 4]) === 'set' && lw(l.t[lead - 3]) === 'the' && lw(l.t[lead - 2]) === 'torque' && SET_NOUNS.has(lw(l.t[lead - 1])) && lw(l.t[lead - 1]) !== 'torque') return { start: lead - 4, kind: 'tighten', size: null, noun: null };
  const clause = (start: number, thing: Thing): Clause => ({ start, kind: 'tighten', size: thing.size, noun: thing.noun ? thing.named : null });
  // The verb nearest to the lead-in. (A comma or a semicolon ends the search: the clause does not reach over one.)
  for (let k = lead - 1; k >= floor; k -= 1) {
    const tok = l.t[k];
    if (isMark(tok, ',;')) return null;
    const low = lw(tok);
    if (low === '') continue;
    // ("the torque driver", "a torque of": the noun, not the verb.)
    if (low === 'torque' && (/^(?:a|an|the|of|final|tightening|this|that|its)$/.test(lw(l.t[k - 1])) || TOOL_NOUN.has(lw(l.t[k + 1])) || /^(?:setting|value|of)$/.test(lw(l.t[k + 1])))) continue;
    const down = lw(l.t[k + 1]) === 'down' && k + 1 < lead;
    // ("Torque x: 0.8 Nm": before a colon, "torque" is the head of a label, and this one is not a label of the closed list.)
    if (low === 'torque' && isMark(l.t[lead], ':')) return null;
    if (TIGHTENING_VERBS.has(low) || adverbVerb(low) || (low === 'screw' && down)) {
      const from = k + (down && DOWN_VERBS.has(low) ? 2 : 1);
      const thing = readThing(l, from, lead);
      if (!thing || !headed(l, from, lead, thing)) return null;
      return clause(k > floor && VERB_ADVERBS.has(lw(l.t[k - 1])) ? k - 1 : k, thing);
    }
    if (TIGHTENED.has(low)) {
      // "The screws must be tightened evenly to": behind the participle only a tail; before it "are", "must be" and their like; before that the thing.
      const behind = readThing(l, k + (down ? 2 : 1), lead);
      if (!behind || behind.pieces > 0) return null;
      const verb = k > floor && VERB_ADVERBS.has(lw(l.t[k - 1])) ? k - 1 : k;
      const lead2 = PASSIVE_LEADS.find((words) => verb - words.length >= floor && seq(l, verb - words.length, words));
      if (!lead2) return null;
      const to = verb - lead2.length;
      let from = to;
      while (from > floor && !isMark(l.t[from - 1], ',;')) from -= 1;
      // (The thing begins as a thing does: "The screws", "All 4 screws", "M3 screws". "If the screws are tightened to ..." is not this clause.)
      const head = l.t[from];
      const begins = THING_STARTS.has(lw(head)) || FASTENER_NOUNS.has(lw(head)) || NUMBER_WORDS[lw(head)] !== undefined || head?.k === 'num' || sizeAt(l, from) > from;
      const thing = begins ? readThing(l, from, to) : null;
      return thing && thing.pieces > 0 ? clause(from, thing) : null;
    }
  }
  return null;
}

/**
 * CLOSED (R1b). A label that ends in the value at `g`: "Torque", "Tightening torque", "Final torque", "Screw torque", "Torque
 * value", "Torque setting" (with "The" before it), a thread size with or without a fastener noun, a count and a fastener noun,
 * or a fastener noun; then a colon, an equals sign, a dash, an arrow, "to", "at" or "is", or nothing.
 */
function labelClause(l: Line, g: number, floor: number): Clause | null {
  let k = g - 1;
  const mark = l.t[k];
  if (isMark(mark, '>') && isMark(l.t[k - 1], '-=')) k -= 2;
  else if (isMark(mark, ':=-–—→')) k -= 1;
  else if (/^(?:to|at|is)$/.test(lw(mark))) k -= 1;
  if (k < floor) return null;
  const head = TORQUE_LABELS.find((words) => k + 1 - words.length >= floor && seq(l, k + 1 - words.length, words));
  if (head) {
    let start = k + 1 - head.length;
    if (start - 1 >= floor && lw(l.t[start - 1]) === 'the') start -= 1;
    return { start, kind: 'label', size: null, noun: null };
  }
  // A fastener noun ("captive screws"), a thread size before it or by itself, and a count before a noun.
  let end = k + 1;
  let noun = false;
  let nounText: string | null = null;
  const last = l.t[end - 1];
  if (last && FASTENER_NOUNS.has(lw(last))) {
    noun = true;
    nounText = l.s.text.slice(last.from, last.to);
    end -= 1;
    if (end - 1 >= floor && lw(l.t[end - 1]) === 'captive') end -= 1;
  }
  let size: string | null = null;
  for (const span of [4, 3, 1]) {
    const from = end - span;
    if (from >= floor && sizeAt(l, from) === end) {
      size = squeeze(l.s.text.slice(l.t[from]?.from ?? 0, l.t[end - 1]?.to ?? 0));
      end = from;
      break;
    }
  }
  if (!noun && size === null) return null;
  const count = l.t[end - 1];
  if (noun && end - 1 >= floor && ((count?.k === 'num' && /^[1-9]\d{0,3}$/.test(count.raw)) || (NUMBER_WORDS[lw(count)] !== undefined && lw(count) !== ''))) end -= 1;
  return { start: end, kind: 'label', size, noun: nounText };
}

// ---- what a sentence says ----

/** A torque as its sentence says it, before the torques of the step are held against each other. */
interface Saying {
  read: Extract<TorqueRead, { ok: true }>;
  limit: 'min' | 'max' | null;
  /** The thread size it is for, as written. */
  size: string | null;
  /** The fastener it is for, as written. */
  noun: string | null;
  /** It was read from a label ("M3 screws: 0.6 Nm"). */
  label: boolean;
  /** It stands by itself, or in a label: with no verb of its own, it leans on what stands before it. */
  leans: boolean;
}

/** A sentence, or a line, as the author wrote it, for showing: without the stop that closes it. */
export const shownOf = (text: string): string => text.trim().replace(/[.!]+$/, '').trim();

/** What a sentence gives: the torques it says, or why none is read from it. Never both. */
interface SentenceSaid {
  sayings: Saying[];
  refused: Extract<TorqueRead, { ok: false }>[];
  /** Where the values and the torque units of the sentence stand. */
  spans: [number, number][];
}

/** True when the brackets of a text are opened and closed in turn. */
function balanced(l: Line): boolean {
  let depth = 0;
  for (const tok of l.t) {
    if (isMark(tok, '([')) depth += 1;
    else if (isMark(tok, ')]')) depth -= 1;
    if (depth < 0) return false;
  }
  return depth === 0;
}

/**
 * CLOSED (P3). True when a sentence leaves something open at its end, so that a value in the next sentence may be the rest of
 * it. Only its last word is looked at: a number the grammar cannot place, a single letter, a short form with its stop, a
 * lead-in (to, at, of), a join (and, or), a limit word, a "no" word; or a mark that is not the end of a sentence.
 */
function leftOpen(s: Scan): boolean {
  let k = s.toks.length - 1;
  let stop = -1;
  for (; k >= 0; k -= 1) {
    const tok = s.toks[k];
    if (tok?.k === 'ws' || isMark(tok, ')]}"”’\'')) continue;
    if (isMark(tok, '.!?')) {
      stop = k;
      continue;
    }
    break;
  }
  const tok = s.toks[k];
  if (!tok) return false;
  if (tok.k === 'unit') return false;
  // (A name must be written as one is: "SNK-1", "4x". Letters with a raised or a full-width digit among them may be a word that was broken.)
  if (tok.k === 'name') return !plainName(s.text.slice(tok.from, tok.to));
  if (tok.k === 'num') return !(labelled(s, k) || (behindNoun(s, k)?.run ?? 0) >= 2);
  if (tok.k !== 'word') return true;
  const low = tok.low;
  // A single letter, a short form with its stop ("approx."), and a word with a stop inside it ("e.g", "maxe.g").
  if (low.length === 1 || (stop === k + 1 && ABBREVIATIONS.includes(low)) || low.includes('.')) return true;
  // A lead-in ("to", "at", "of", and "torque" or "value" as a label is one), a join, a "no" word, a limit word.
  if (/^(?:to|at|of|and|or)$/.test(low) || VALUE_NOUNS.has(low) || NO_WORD.test(low) || LIMIT_PURE.has(low)) return true;
  // A word of place that is also a limit word ("from above", "lift it up") ends a finished instruction; by itself it may be the limit word of the value.
  if (LIMIT_PLACE.has(low)) return !INSTRUCTION_VERBS.has(lw(s.toks[skipWs(s, 0)])) || s.toks.filter((each) => each.k === 'word').length < 3;
  return false;
}

/** True when a text says only a doubt, a limit or a "no", in a word or three: "TBC", "To be confirmed", "Max.", "No more". */
function loneWords(s: Scan): boolean {
  const words = s.toks.filter((tok) => tok.k !== 'ws' && tok.k !== 'mark');
  return words.length > 0 && words.length <= 3 && words.every((tok) => tok.k === 'word' && (DOUBT_WORDS.has(tok.low) || LIMIT_PURE.has(tok.low) || LIMIT_PLACE.has(tok.low) || NO_WORD.test(tok.low) || /^(?:to|be)$/.test(tok.low)));
}

/**
 * True when a sentence is about tightening, gave no torque, and never came to its value: behind its tightening verb stands "to"
 * or "at", and what follows that does not begin as a thing does ("Tighten the bracket to the chassis." is finished; "Tighten to
 * c'a.", "Tighten the screws to max (see note)." and "Tighten to m 15 mm ax." are not).
 */
function unfinished(piece: StepPiece): boolean {
  if (piece.sayings.length > 0) return false;
  const words = piece.s.toks.filter((tok) => tok.k !== 'ws');
  const verb = words.findIndex((tok) => TIGHTENING_VERBS.has(lw(tok)) || TIGHTENED.has(lw(tok)) || adverbVerb(lw(tok)));
  if (verb < 0) return false;
  const lead = words.findIndex((tok, index) => index > verb && /^(?:to|at)$/.test(lw(tok)));
  return lead >= 0 && !THING_STARTS.has(lw(words[lead + 1]));
}

/** CLOSED (P3). The small words a finished sentence that begins with no verb may end in: "Lid on.", "Cover off.", "Push it in." */
const END_WORDS = new Set(['on', 'in', 'off', 'out', 'down', 'back', 'home', 'it', 'them']);

/** True when a text begins as an instruction does. (Not with "Torque": at the head of a sentence that gives no value it may be the label of the value, "Torque approx.") */
function beginsInstruction(s: Scan): boolean {
  const l = lineOf(s);
  const verb = l.t.find((tok) => tok.k !== 'word' || !(OPENERS.some((words) => words.includes(tok.low)) || VERB_ADVERBS.has(tok.low)));
  return instructionStart(l, 0, l.t.length, false) && lw(verb) !== 'torque';
}

/** True when a text ends in one of the small words a sentence may end in, and holds no limit word, "no" word or word of doubt. */
function endsSmall(s: Scan): boolean {
  const words = s.toks.filter((tok) => tok.k === 'word' || tok.k === 'name' || isNumberish(tok) || tok.k === 'unit');
  const last = words[words.length - 1];
  return last !== undefined && END_WORDS.has(lw(last)) && !words.some((tok) => LIMIT_PURE.has(lw(tok)) || LIMIT_PLACE.has(lw(tok)) || NO_WORD.test(lw(tok)) || DOUBT_WORDS.has(lw(tok)));
}

/** True when a text is no heading of its own but may go on from the line above it: it says only a doubt or a limit ("TBC", "Max"), or does not begin with a capital letter ("(max)", "and a further 90°", "s"). */
export const goesOnFromAbove = (text: string): boolean => loneWords(scan(text)) || !/^\p{Lu}/u.test(text.trim());

/** True when a text is a label of the closed list that says "torque" and nothing else, with a colon or without: "Torque", "Tightening torque:". */
function isLabelLine(s: Scan): boolean {
  const l = lineOf(s);
  const end = isMark(l.t[l.t.length - 1], ':') ? l.t.length - 1 : l.t.length;
  return TORQUE_LABELS.some((words) => words.length === end && seq(l, 0, words));
}

/** True when a text reads as a whole sentence: two words or more, and the first a word of two letters or more that begins with a capital letter. */
function wholeSentence(s: Scan): boolean {
  const pieces = s.toks.filter((tok) => tok.k !== 'ws' && !isMark(tok, '"“”\'‘’(['));
  const first = pieces[0];
  return first !== undefined && first.k === 'word' && first.low.length >= 2 && /^\p{Lu}/u.test(s.text.slice(first.from)) && pieces.filter((tok) => tok.k === 'word' || tok.k === 'name').length >= 2;
}

/**
 * Every torque of one sentence, by the closed rules R1 to R3.
 *
 *  R1  A value is read only when its own clause is, in full: a tightening clause (an opener, one word of how, a tightening
 *      verb, what is tightened, a lead-in, the value); a label ("Torque: 0.6 Nm", "M3 screws: 0.6 Nm"); or the value alone. (And
 *      a value or a label in brackets that end an instruction: "Fit the rail with three M5 screws (2.5 Nm).")
 *  R2  Before the clause, in the same sentence: nothing, or clauses that each begin as an instruction does.
 *  R3  Behind the value: the end; a bracket or a note word the grammar knows; a tail of the closed list; or a break and a
 *      clause that begins as an instruction does.
 *
 * Anything else makes the sentence a question (`refused`), and then nothing at all is read from it. A second torque in the
 * sentence must stand in a clause of its own; whether each says what it is for is judged for the whole step (judgeStep).
 */
function readSentence(sentence: string, s: Scan, prev: StepPiece | null): SentenceSaid {
  const { toks, work } = s;
  const whole = shownOf(sentence);
  const shown = whole;
  const spans: [number, number][] = [];
  const refuse1 = (code: string, value = whole): SentenceSaid => {
    // (The value the refusal is about, without the stop that closes the sentence: "5-7 in-lb", not "5-7 in-lb.".)
    const part = whole.endsWith(shownOf(value)) ? shownOf(value) : value;
    return { sayings: [], refused: [{ ok: false, code, seen: whole, ...(part !== whole ? { part } : {}) }], spans };
  };

  // The values with a unit, the numbers with none, and the units with no number.
  const items: { group: Group; outcome: Outcome }[] = [];
  const strays: number[] = [];
  let orphan = false;
  for (let i = 0; i < toks.length; ) {
    const tok = toks[i];
    if (!tok) break;
    if (startsGroup(s, i) && !(tok.k === 'num' && (labelled(s, i) || behindNoun(s, i) !== null))) {
      const group = parseGroup(s, i, true, isMark(before(s, i).tok, '(['));
      if (group && group.atoms.some((atom) => atom.unit !== undefined)) {
        items.push({ group, outcome: classify(s, group, { cell: false }) });
        spans.push([group.start, group.end]);
        // One sentence with very many values is not read value by value.
        if (items.length > MOST_VALUES) return refuse1('TORQUE_UNREADABLE');
        i = group.next > i ? group.next : i + 1;
        continue;
      }
      const number = group ? s.at.get(group.atoms[0]?.numFrom ?? -1) : undefined;
      if (number !== undefined) {
        strays.push(number);
        i = number + 1;
        continue;
      }
    }
    if (isNumberish(tok)) strays.push(i);
    else if (tok.k === 'unit') {
      orphan = true;
      spans.push([tok.from, tok.to]);
    }
    i += 1;
  }

  /**
   * In a sentence about tightening, a number straight after "to" or "torque" with no unit the reader knows: "Tighten to 0.6",
   * "Torque: 6 Nxm", "Tighten to 6 lbs.", "Tighten to 0.6 N x2 m". The value of a torque is there, and its unit is not one the reader knows.
   */
  const unitLess = (): boolean => {
    if (!TIGHTENING.test(work)) return false;
    for (const index of strays) {
      const tok = toks[index];
      if (tok?.k !== 'num' || labelled(s, index)) continue;
      const front = work.slice(0, tok.from);
      // ("holes 1 to 4": a number before "to" makes the two a run of things, not a torque.)
      const lead = (/(?:^|[^\p{L}\p{N}])(?:to|at)\s+$/iu.test(front) && !/(?:^|[^\p{L}\p{N}.,])[\p{N}]+\s*(?:to|at)\s+$/iu.test(front)) || /(?:^|[^\p{L}\p{N}])torque(?:\s+(?:of|is|to|at))?\s*[:=]?\s*$/iu.test(front);
      if (!lead) continue;
      const follows = after(s, index);
      const spaced = toks[index + 1]?.k === 'ws';
      const word = follows.tok && (follows.tok.k === 'word' || follows.tok.k === 'name') ? follows.tok : null;
      // "to 5 mm", "to 2 turns", "to 3 clicks", "at 4 corners" are other things: a measure, or a whole number of something that is counted.
      // (Not newtons, inches, feet, pounds, ounces or kilograms: they are the heads of torque units, and "to 5 in" may be "5 in-lb" broken in two.)
      if (word !== null && spaced && MEASURES.has(word.low) && !UNIT_HEAD.test(word.low)) continue;
      if (word !== null && spaced && /^\d{1,4}$/.test(tok.raw) && !UNIT_HEAD.test(word.low) && isCountNoun(word.low)) continue;
      if (isMark(follows.tok, '°%×')) continue;
      return true;
    }
    return false;
  };

  if (items.length === 0) {
    // A torque unit that no value was read with: "six Nm", "Nm 0.6", "M10.6 Nm". And a unit in two words on a line of its own ("in. lbs").
    if (orphan || (/\s/.test(sentence.trim()) && looksLikeTorqueUnit(sentence.trim().replace(/[.!]$/, '')))) return refuse1('TORQUE_UNREADABLE');
    if (unitLess()) return refuse1('TORQUE_UNREADABLE');
    // "6 lbs of torque", "6 pounds of torque": a torque in a unit this reader does not know, said outright.
    if (/(?<![\p{L}\p{N}.,])\d+(?:[.,]\d+)?\s+\p{L}[\p{L}.\s-]{0,14}?\s+of\s+torque(?![\p{L}])/iu.test(work)) return refuse1('TORQUE_UNREADABLE');
    return { sayings: [], refused: [], spans };
  }

  const l = lineOf(s);
  if (orphan || !balanced(l) || unitLess()) return refuse1('TORQUE_UNREADABLE');

  // R5, inside the sentence: every number before a torque unit must be a torque that was read.
  for (const { group, outcome } of items) {
    if (outcome.read.ok) continue;
    // A range is said to be one only when it is written as one: "0.5 to 0.7 Nm", "5-7 in-lb", "min 0.5 Nm, max 0.7 Nm". A number
    // with no unit behind the value ("2 Nm and 1/4 turn") is something this reader could not read, and it says no more than that.
    // (And only where it stands at the start or behind a lead-in: "Tighten all 4 to 6 Nm" may be four screws to 6 N·m.)
    const prior = before(s, s.at.get(group.start) ?? 0).tok;
    const led = prior === undefined || prior.k === 'mark' || (prior.k === 'word' && (/^(?:to|at|from|between|of|is|torque)$/.test(prior.low) || TIGHTENING_VERBS.has(prior.low) || TIGHTENED.has(prior.low)));
    // (Values that each have their unit are a range wherever they stand: "range 0.2 Nm to 1.5 Nm".)
    const clean = group.atoms.every((atom) => atom.unit !== undefined) || (led && group.atoms[group.atoms.length - 1]?.unit !== undefined && !/^\s*[/\d]/.test(work.slice(group.end)));
    const code = outcome.read.code === 'TORQUE_RANGE' && !clean ? 'TORQUE_UNREADABLE' : outcome.read.code;
    return refuse1(code, code === outcome.read.code ? outcome.read.seen : whole);
  }

  /**
   * A second value of the sentence that has no clause of its own, behind a first one that has: the more exact thing to say is
   * that the sentence gives two torques that are not the same ("2 Nm, then 4 Nm", "Tighten to 0.6 Nm instead of 0.8 Nm"). When
   * the two do say the same, it could not be read, and no more is said.
   */
  const second = (index: number): SentenceSaid => {
    const span = (a: number, b: number): string => shownOf(sentence.slice(items[a]?.group.start ?? 0, items[b]?.group.end ?? sentence.length));
    // (The least and the most in one sentence are a range, whatever stands between them and however each is led in.)
    const least = items.findIndex((item) => item.outcome.limit !== null);
    const most = items.findIndex((item) => item.outcome.limit !== null && item.outcome.limit !== items[least]?.outcome.limit);
    if (least >= 0 && most > least) return refuse1('TORQUE_RANGE', span(least, most));
    const first = items[0]?.outcome.read;
    const here = items[index]?.outcome.read;
    if (index === 0 || !first?.ok || !here?.ok || torquesAgree(first.value, here.value)) return refuse1('TORQUE_UNREADABLE');
    return refuse1('TORQUE_UNITS_DISAGREE', span(0, index));
  };

  // The clause of each value, and what stands between them.
  const n = l.t.length;
  const sayings: Saying[] = [];
  let prevEnd = 0;
  let prevKind: Clause['kind'] | null = null;
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    if (!item || !item.outcome.read.ok) return refuse1('TORQUE_UNREADABLE');
    const g = l.at.get(item.group.start) ?? -1;
    const e = l.at.get(placeOf(s, skipWs(s, item.group.next))) ?? n;
    if (g < 0) return refuse1('TORQUE_UNREADABLE');
    let clause: Clause | null = tighteningClause(l, g, prevEnd);
    let closes = e;
    if (index === 0) {
      clause ??= labelClause(l, g, prevEnd);
      const opened = isMark(l.t[(clause?.kind === 'label' ? clause.start : g) - 1], '([');
      if (clause === null && l.t.slice(0, g).every((tok) => isMark(tok, '"“”\'‘’(['))) clause = { start: 0, kind: 'alone', size: null, noun: null };
      else if (opened && (clause === null || clause.kind === 'label')) {
        // A value or a label in brackets that end the sentence, behind an instruction: "Fit the rail with three M5 screws (2.5 Nm)."
        const open = (clause?.kind === 'label' ? clause.start : g) - 1;
        if (clause?.kind === 'label') {
          if (!isMark(l.t[e], ')]')) return refuse1('TORQUE_UNREADABLE');
          closes = e + 1;
        }
        if (!instructions(l, 0, open) || !fitsFasteners(l, 0, open)) return refuse1('TORQUE_UNREADABLE');
        clause = { start: open, kind: 'bracket', size: clause?.size ?? null, noun: clause?.noun ?? null };
      }
    }
    if (index > 0 && clause === null && prevKind === 'tighten') {
      // "... and the rear screws to 1.2 Nm": the verb of the clause before is carried on to a second thing, which must say what it is.
      const lead = leadInBefore(l, g, prevEnd);
      if (lead >= 0 && (lw(l.t[lead]) === 'to' || lw(l.t[lead]) === 'at')) {
        let from = skipTails(l, prevEnd, lead);
        if (isMark(l.t[from], ',;')) from += 1;
        if (lw(l.t[from]) === 'and') from += 1;
        const thing = lead > from ? readThing(l, from, lead) : null;
        // The second thing must begin as a thing does: "and the rear screws to", "and M4 to", "and 2 nuts to". Any other first word
        // may be another verb, and then the value is not one to tighten to: "... and loosen M4 screws to 0.2 Nm", "... and leave M4 screws at 0.3 Nm".
        const head = l.t[from];
        const low = lw(head);
        const begins = THING_STARTS.has(low) || NUMBER_WORDS[low] !== undefined || FASTENER_NOUNS.has(low) || head?.k === 'num' || (head?.k === 'name' && SIZE.test(head.low));
        if (begins && thing && thing.pieces > 0 && (thing.size !== null || thing.noun)) clause = { start: from, kind: 'tighten', size: thing.size, noun: thing.noun ? thing.named : null };
      }
    }
    if (index > 0) clause ??= labelClause(l, g, prevEnd);
    if (clause === null) return second(index);

    // What stands before the clause.
    if (clause.kind !== 'alone' && clause.kind !== 'bracket') {
      if (index === 0) {
        const lead = stripOpeners(l, 0, clause.start);
        if (lead.b > 0) {
          // R2: instructions, and then a break: a comma, a semicolon, "and" or "then".
          const comma = isMark(l.t[lead.b - 1], ',;') ? 1 : 0;
          if ((comma === 0 && !lead.joined) || !instructions(l, 0, lead.b - comma)) return refuse1('TORQUE_UNREADABLE');
        }
      } else {
        // Behind the value before it: its tails, and then a break.
        const from = prevKind === 'tighten' ? skipTails(l, prevEnd, clause.start) : prevEnd;
        const lead = stripOpeners(l, from, clause.start);
        const comma = lead.b - from === 1 && isMark(l.t[from], ',;');
        if (!(comma || (lead.b === from && lead.joined))) return second(index);
      }
    }
    prevEnd = closes;
    prevKind = clause.kind;
    sayings.push({ read: item.outcome.read, limit: item.outcome.limit, size: clause.size, noun: clause.noun, label: clause.kind === 'label', leans: clause.kind !== 'tighten' });
  }

  // R3: behind the last value.
  {
    const from = prevKind === 'tighten' ? skipTails(l, prevEnd, n) : prevEnd;
    if (!endsAt(l, from)) {
      // Only a tightening clause goes on: a break, and a clause that begins as an instruction does.
      if (prevKind !== 'tighten') return refuse1('TORQUE_UNREADABLE');
      let k = from;
      let broke = false;
      if (isMark(l.t[k], ',;')) {
        k += 1;
        broke = true;
      }
      if (lw(l.t[k]) === 'and' || lw(l.t[k]) === 'then') broke = true;
      let end = n;
      while (end > k && isMark(l.t[end - 1], '.!)]"”’\'')) end -= 1;
      // (The clause that goes on must not speak of the value itself or of a turn: "..., then fit the lid and double the torque", "..., then turn a further 2 turns".)
      const goesOn: Line = { ...l, t: l.t.slice(k, end), ix: l.ix.slice(k, end) };
      if (!broke || !instructionStart(l, k, end, true) || holdsOdd(l, k, end) || valueNouns(goesOn) || turnSaid(goesOn)) return refuse1('TORQUE_UNREADABLE');
    }
  }

  // P3: the sentence before must be finished, or the value here may be the rest of what it began ("Tighten to 0." and "6 Nm").
  if (prev !== null) {
    // (A line that says only a doubt or a limit, "TBC", "Max.", is looked past: what stands before it must be finished too.)
    let earlier: StepPiece | null = prev;
    while (earlier !== null && earlier !== undefined && loneWords(earlier.s)) earlier = earlier.before;
    // A value by itself, or a label, leans on what stands before it: that must be a whole sentence, two words or more that begin
    // with a capital letter. ("ap prox." before "0.6 Nm" is a limit word that was broken, not a sentence.)
    // And neither that sentence nor the one before it may leave something open, in its last word or as a tightening sentence that
    // never came to its value ("Tighten to c'a." before "0.6 Nm").
    const leans = sayings.some((saying) => saying.leans);
    const second = prev.before;
    // (A sentence that gave a torque of its own is finished: "Min 0.6 Nm", then "Max 0.8 Nm".)
    const isWhole = (piece: StepPiece): boolean => piece.kind !== 'sentence' || piece.sayings.length > 0 || wholeSentence(piece.s);
    // And the sentence straight before the value must be one the reader knows the kind of: it begins as an instruction does ("Fit the
    // lid with 4 screws."), or it ends in one of a few small words and holds no limit word, "no" word or word of doubt ("Lid on.").
    // ("The pprox." before "0.6 Nm" is neither: it may be a limit word that was broken.)
    const known = (piece: StepPiece): boolean => piece.kind !== 'sentence' || piece.sayings.length > 0 || beginsInstruction(piece.s) || endsSmall(piece.s);
    const leaning = leans && (!isWhole(prev) || !known(prev) || unfinished(prev) || (second !== null && (leftOpen(second.s) || !isWhole(second))));
    // A label on a line of its own and its value on the next are the label clause: "Torque:", then "0.6 Nm". (Only a label of the closed list,
    // whole: "Max torque:" is not one, and the value under it is asked about.)
    const labelAbove = sayings.length === 1 && sayings[0]?.leans === true && !sayings[0].label && isLabelLine(prev.s);
    if (labelAbove) return { sayings, refused: [], spans };
    // (The number of a list before a tightening clause, "1. Tighten to 0.6 Nm.", is not the head of its value: a verb stands between.)
    const listed = !leans && prev.before === null && /^\(?\d{1,3}[.)]$/.test(prev.text.trim());
    if ((leftOpen(prev.s) && !listed) || leaning || (earlier !== null && earlier !== undefined && earlier !== prev && leftOpen(earlier.s))) {
      const both = `${prev.text.trim()} ${shown}`;
      // (A number, a stop, and the value: "0. 6 Nm" may be 0.6 with a space in it. Said as a number that could be read two ways.)
      const number = /[\p{N}.,'’·]*\p{N}[.,]?\s*$/u.exec(prev.text);
      const cut = number !== null && sayings.some((saying) => saying.leans) ? `${number[0].trim()} ${shown}` : null;
      return { sayings: [], refused: [cut !== null ? { ok: false, code: 'TORQUE_UNCLEAR', seen: both, ...(cut !== both ? { part: cut } : {}) } : { ok: false, code: 'TORQUE_UNREADABLE', seen: both }], spans };
    }
  }
  return { sayings, refused: [], spans };
}

// ---- a step ----

/** What a piece of a step is: a sentence of its words, a line the reader took as a warning, caution or note, or a check. */
export type PieceKind = 'sentence' | 'note' | 'check';

/** One sentence or line of a step, as the torque reader read it. Made by readPiece; the pieces of a step are judged together by judgeStep. */
export interface StepPiece {
  text: string;
  kind: PieceKind;
  /** The torques the sentence says, each with the characters of `text` it was read from. Empty for a note and for a check: nothing is read from them. */
  reads: Extract<TorqueRead, { ok: true }>[];
  /** Why nothing was read from it. */
  refused: Extract<TorqueRead, { ok: false }>[];
  /** Where the values and the torque units of a sentence stand in `text`, read or not: no other reader takes a count or a name from there. */
  spans: [number, number][];
  /** For the reader itself. */
  s: Scan;
  sayings: Saying[];
  /** The piece before it in its step. */
  before: StepPiece | null;
}

/**
 * Reads one piece of a step. `prev` is the piece before it in the step. `alone` says the piece is the whole text: only then
 * is a bare number said to have no unit.
 */
export function readPiece(text: string, kind: PieceKind, prev: StepPiece | null = null, alone = false): StepPiece {
  const s = scan(text);
  if (kind !== 'sentence') return { text, kind, reads: [], refused: [], spans: [], s, sayings: [], before: prev };
  // A text that is one bare number or one bare range and nothing else: said as for a cell with no unit ("0.6" has no unit).
  if (alone && !s.toks.some((tok) => tok.k === 'unit')) {
    const i = skipWs(s, 0);
    const group = startsGroup(s, i) ? parseGroup(s, i) : null;
    if (group) {
      let rest = skipWs(s, group.next);
      if (isMark(s.toks[rest], '.')) rest = skipWs(s, rest + 1);
      const read = classify(s, group, { cell: true }).read;
      if (rest >= s.toks.length && !read.ok) return { text, kind, reads: [], refused: [read], spans: [[group.start, group.end]], s, sayings: [], before: prev };
    }
  }
  const said = readSentence(text, s, prev);
  return { text, kind, reads: said.sayings.map((saying) => saying.read), refused: said.refused, spans: said.spans, s, sayings: said.sayings, before: prev };
}

/** True when a text names a torque unit, in any spelling the reader knows or knows of. */
export const namesTorqueUnit = (text: string): boolean => scan(text).toks.some((tok) => tok.k === 'unit');

/** A torque of a step that is written. `piece` is the piece it was read from, and `read` says where in it. */
export interface StepTorque {
  piece: number;
  read: Extract<TorqueRead, { ok: true }>;
  /** The torque, with what it is for as the head of its note when the step has two torques or more ("M3"). */
  value: { value: number; unit: Torque['unit']; note?: string };
}

/**
 * A question about the torque of a step.
 *  - kind 'A' (could not be read): the author types the value. `code` is one of the TORQUE_... codes.
 *  - kind 'B' (check this torque, code TORQUE_CHECK): the torque's own sentence was understood in full, and something else in
 *    the step may bear on it. `reading` is what was read, `sentence` the whole sentence it was read from, and `other` the
 *    sentence or line that raised the question. The torque is not written until the author answers.
 */
export type StepAsk =
  | { kind: 'A'; piece: number; code: string; seen: string; part?: string }
  | { kind: 'B'; piece: number; code: 'TORQUE_CHECK'; reading: { value: number; unit: Torque['unit']; note?: string }; read: Extract<TorqueRead, { ok: true }>; sentence: string; other: string };

/** The code of a question of kind A about two torques or more of one step that do not each say what they are for. */
export const TORQUE_TWO = 'TORQUE_TWO';
/** The code of a question of kind B. Every other TORQUE_... code is of kind A. */
export const TORQUE_CHECK = 'TORQUE_CHECK';

const APPROX = /^(?:approx\.?|approximately|about|around|roughly|circa|ca\.?)$/i;

/** The values with a torque unit in a line that is not read for torques (a warning, a check): each as a torque, or null for one that is not a clean value. */
function valuesIn(s: Scan): ({ value: number; unit: Torque['unit'] } | null)[] {
  const out: ({ value: number; unit: Torque['unit'] } | null)[] = [];
  for (let i = 0; i < s.toks.length; ) {
    const tok = s.toks[i];
    const group = tok && startsGroup(s, i) && !(tok.k === 'num' && labelled(s, i)) ? parseGroup(s, i, true, isMark(before(s, i).tok, '([')) : null;
    if (group && group.atoms.some((atom) => atom.unit !== undefined)) {
      const read = classify(s, group, { cell: false }).read;
      out.push(read.ok ? { value: read.value.value, unit: read.value.unit } : null);
      if (out.length > MOST_VALUES) return out;
      i = group.next > i ? group.next : i + 1;
    } else i += 1;
  }
  return out;
}

/**
 * True when a piece speaks of the value itself (R4): the nouns torque, value, figure, setting, spec. Not "a torque screwdriver",
 * "with a torque setting" on a tool, or "figure 3". ("Use a screwdriver with a higher torque setting" does speak of it: a limit
 * word stands in the piece.)
 */
function valueNouns(l: Line): boolean {
  const tool = /^(?:use|using)$/.test(lw(l.t[0])) && l.t.some((tok) => TOOL_NOUN.has(lw(tok))) && !l.t.some((tok) => LIMIT_PURE.has(lw(tok)) || LIMIT_PLACE.has(lw(tok)) || AMOUNT_WORDS.has(lw(tok)));
  return l.t.some((tok, j) => {
    const low = lw(tok);
    if (!VALUE_NOUNS.has(low)) return false;
    const next = l.t[j + 1];
    if (low === 'torque' && (TOOL_NOUN.has(lw(next)) || (tool && lw(next) === 'setting'))) return false;
    if (low === 'setting' && tool && lw(l.t[j - 1]) === 'torque') return false;
    if ((low === 'figure' || low === 'figures') && (next?.k === 'num' || next?.k === 'name' || lw(next).length === 1)) return false;
    return true;
  });
}

/** True when a piece says a turn with a number or a fraction: "a quarter turn", "2 turns", "half a rotation", "one more turn". */
const turnSaid = (l: Line): boolean =>
  l.t.some((tok, j) => /^(?:turns?|rotations?|revolutions?)$/.test(lw(tok)) && [1, 2, 3].some((back) => isNumberish(l.t[j - back]) || /^(?:quarter|half|one|two|three|four|five|six|further|another|more|extra|full|whole)$/.test(lw(l.t[j - back]))));

/** The pieces of a signal word at the head of a line and the mark behind it ("NOTE:", "Caution!", "Important -"): 2, or 0 when there is none. */
const signalHead = (l: Line): number => (l.t[0]?.k === 'word' && SIGNAL_WORDS[l.t[0].low] !== undefined && isMark(l.t[1], ':!-–—') ? 2 : 0);

/** True when a piece is a limit word and nothing else: "Max.", "No more.", "Do not exceed." Or a doubt and nothing else: "TBC". */
const loneLimit = (l: Line): boolean => {
  // (A signal word at the head of the line is no word of it: "NOTE: max", "Caution! No more.")
  const t = l.t.slice(signalHead(l));
  const says = (low: string): boolean => LIMIT_PURE.has(low) || LIMIT_PLACE.has(low) || NO_WORD.test(low) || DOUBT_WORDS.has(low) || AMOUNT_WORDS.has(low);
  const words = t.filter((tok) => tok.k === 'word' || tok.k === 'name');
  return words.length > 0 && words.length <= 4 && t.every((tok) => tok.k === 'mark' || (tok.k === 'word' && (says(tok.low) || /^(?:to|at|do|must|this|that|it|is|the|a|or|be)$/.test(tok.low)))) && words.some((tok) => says(lw(tok)));
};

/**
 * R4, behind a torque: a sentence must begin as an instruction does, or be a line the reader took as a warning, a note or a
 * check; and it must hold none of: a torque unit, the nouns of the value, degrees, a turn with a number, a question mark, a
 * number the grammar cannot place, a limit word standing alone. True when the piece does not pass.
 * (`units` false: the torque units of the piece were looked at already. A check may say the torque of the step again.)
 */
function bearsBehind(piece: StepPiece, units: boolean): boolean {
  const l = lineOf(piece.s);
  if (l.t.length === 0) return false;
  let end = l.t.length;
  while (end > 0 && isMark(l.t[end - 1], '.!)]"”’\'')) end -= 1;
  if (piece.kind === 'sentence' && !instructionStart(l, 0, end, false)) return true;
  if (units && l.t.some((tok) => tok.k === 'unit')) return true;
  // (The number of a value the piece may hold, a check that says the torque of the step again, is no stray number.)
  const ofValue = (j: number): boolean => !units && l.t[j + 1]?.k === 'unit';
  return valueNouns(l) || turnSaid(l) || loneLimit(l) || loneWords(piece.s) || l.t.some((tok, j) => isMark(tok, '?') || degreesAt(l, j) || tok.k === 'bad' || tok.k === 'frac' || (tok.k === 'num' && !placedNumber(l, j) && !ofValue(j)));
}

/** R4, before the first torque: a question mark, or the nouns of the value together with a word of doubt or a "no" word. Cautions and descriptions before a torque are ordinary. */
function bearsBefore(piece: StepPiece): boolean {
  const l = lineOf(piece.s);
  return l.t.some((tok) => isMark(tok, '?')) || (valueNouns(l) && l.t.some((tok) => NO_WORD.test(lw(tok)) || DOUBT_WORDS.has(lw(tok))));
}

/**
 * The torques of a step, from its pieces in order (rules R4 and R5, and how the torques of a step stand to each other).
 *
 *  - One torque said twice, in its own unit or in another that agrees, is written once. The least and the most are a range.
 *  - Two torques or more are written only when each says what it is for, a thread size or a fastener noun, which is then the
 *    head of its note ("M3", "nuts"): all by their size or all by their noun, and no two the same. A thread size of a label
 *    stays with its torque also when the step has one torque (not in a cell: `labelSizes` false).
 *  - R5: every number before a torque unit anywhere in the step is one of the torques that were read. A sentence that was not
 *    understood (kind A), or a value in a warning, a note or a check that is no torque of the step (kind A), stops every torque
 *    of the step from being written: each torque that was understood is then asked about (kind B), so that it is neither
 *    written unseen nor lost.
 *  - R4: behind a torque, every sentence up to the end of the step must begin as an instruction does, or be a warning, a note
 *    or a check, and hold nothing that may bear on the torque; before the first torque a sentence must not put the value in
 *    doubt. Otherwise each torque of the step is asked about (kind B), with that sentence.
 */
export function judgeStep(pieces: readonly StepPiece[], labelSizes = true): { torques: StepTorque[]; asks: StepAsk[] } {
  const asks: StepAsk[] = [];
  const shown = (index: number): string => shownOf(pieces[index]?.text ?? '');
  const seenA = new Set<string>();
  const askA = (piece: number, code: string, seen: string, part?: string): void => {
    if (seenA.has(`${code}|${seen}`)) return;
    seenA.add(`${code}|${seen}`);
    asks.push({ kind: 'A', piece, code, seen, ...(part !== undefined ? { part } : {}) });
  };

  interface Held {
    piece: number;
    saying: Saying;
    /** Every piece that says it. */
    pieces: number[];
    size: string | null;
    noun: string | null;
    labelSize: boolean;
  }
  let held: Held[] = [];
  let refusedBefore = false;
  pieces.forEach((piece, index) => {
    for (const refusal of piece.refused) askA(index, refusal.code, refusal.seen, refusal.part);
    // (P7) Behind a sentence that was not understood, a value or a label that leans on what stands before it is not read either.
    const leaning = refusedBefore && piece.sayings.some((saying) => saying.leans);
    if (leaning) askA(index, 'TORQUE_UNREADABLE', shown(index));
    refusedBefore = piece.refused.length > 0 || leaning;
    if (leaning) return;
    for (const saying of piece.sayings) {
      const value = saying.read.value;
      const both = (other: Held): string => [...new Set([...other.pieces, index])].sort((a, b) => a - b).map((each) => (pieces[each]?.text ?? '').trim()).join(' ').replace(/[.!]+$/, '');
      const opposite = held.find((had) => had.saying.limit !== null && saying.limit !== null && had.saying.limit !== saying.limit);
      if (opposite) {
        askA(opposite.piece, 'TORQUE_RANGE', both(opposite));
        held = held.filter((had) => had !== opposite);
        continue;
      }
      const same = held.find((had) => torquesAgree(had.saying.read.value, value) && !(had.size !== null && saying.size !== null && had.size.toLowerCase() !== saying.size.toLowerCase()));
      if (same) {
        // Said again with a limit word or a turn that the first one does not have: asked about, never dropped unsaid. ("about" with the second saying is about that number only.)
        if (value.note === undefined || value.note === same.saying.read.value.note || APPROX.test(value.note)) {
          if (!same.pieces.includes(index)) same.pieces.push(index);
          same.size ??= saying.size;
          same.noun ??= saying.noun;
          if (saying.label && saying.size !== null) same.labelSize = true;
          continue;
        }
        askA(same.piece, 'TORQUE_UNREADABLE', both(same));
        held = held.filter((had) => had !== same);
        continue;
      }
      held.push({ piece: index, saying, pieces: [index], size: saying.size, noun: saying.noun, labelSize: saying.label && saying.size !== null });
    }
  });

  // Two torques or more: each must say what it is for, and no two the same thing.
  const forOf = (each: Held): string => each.size ?? each.noun ?? '';
  const mixed = new Set(held.map((each) => each.size !== null)).size > 1;
  if (held.length > 1 && (mixed || held.some((each) => forOf(each) === '') || new Set(held.map((each) => forOf(each).toLowerCase().replace(/s$/, ''))).size < held.length)) {
    const all = [...new Set(held.flatMap((each) => each.pieces))].sort((a, b) => a - b);
    // (A value by itself in another unit would be the first one said again: said as two that are not the same.)
    const again = held.length === 2 && held[0]?.saying.read.value.unit !== held[1]?.saying.read.value.unit && held.some((each) => each.saying.leans);
    askA(all[0] ?? 0, again ? 'TORQUE_UNITS_DISAGREE' : TORQUE_TWO, all.map((each) => (pieces[each]?.text ?? '').trim()).join(' ').replace(/[.!]+$/, ''));
    held = [];
  }
  const many = held.length > 1;
  const torques: StepTorque[] = held.map((each) => {
    const value = each.saying.read.value;
    const head = many ? forOf(each) : each.labelSize && labelSizes ? (each.size ?? '') : '';
    const note = [head, value.note ?? ''].filter((part) => part !== '').join(', ');
    return { piece: each.piece, read: each.saying.read, value: { value: value.value, unit: value.unit, ...(note !== '' ? { note } : {}) } };
  });

  // R5 for the lines that are not read: a value with a torque unit there must be a torque of the step.
  let other: number | null = asks.length > 0 ? (asks[0]?.piece ?? null) : null;
  const said = new Set(held.flatMap((each) => each.pieces));
  if (asks.length === 0) {
    pieces.forEach((piece, index) => {
      if (piece.kind === 'sentence' || !piece.s.toks.some((tok) => tok.k === 'unit')) return;
      const values = valuesIn(piece.s);
      if (values.every((value) => value !== null && torques.some((torque) => torquesAgree(torque.value, value)))) return;
      askA(index, 'TORQUE_UNREADABLE', shown(index));
      other ??= index;
    });
  }

  // R4: what stands before the first torque and behind it.
  if (other === null && torques.length > 0) {
    const first = Math.min(...said);
    for (let index = 0; index < pieces.length && other === null; index += 1) {
      const piece = pieces[index];
      if (!piece || said.has(index)) continue;
      // (A check may say the torque of the step again; that it is one of them was seen above. A note may not.)
      if (index < first ? bearsBefore(piece) : bearsBehind(piece, piece.kind !== 'check')) other = index;
    }
  }
  if (other === null) return { torques, asks };
  // (P6) A step with more sentences that were not understood than one sentence may hold values is asked about once, with the first of them.
  const typed = asks.filter((ask) => ask.kind === 'A');
  if (typed.length > MOST_VALUES && typed[0]) return { torques: [], asks: [typed[0]] };
  for (const torque of torques) asks.push({ kind: 'B', piece: torque.piece, code: TORQUE_CHECK, reading: torque.value, read: torque.read, sentence: shown(torque.piece), other: shown(other) });
  return { torques: [], asks };
}

/**
 * Every torque of one sentence, read by itself as a step of one sentence (see readSentence and judgeStep). `beforeText` is
 * what stands before it: only its last sentence is looked at, for whether it is finished. `alone` says the sentence is the
 * whole text: only then is a bare number said to have no unit.
 *
 * The result is torques only, or refusals only.
 */
export function parseTorqueSentence(sentence: string, beforeText = '', alone = false): TorqueRead[] {
  const last = sentences(beforeText, true).pop();
  const prev = last ? readPiece(last.text, 'sentence') : null;
  return stepReads([readPiece(sentence, 'sentence', prev, alone)], [0]);
}

/** What judgeStep gives for some pieces, as the reads of a text: each torque where it stands (`starts` is where each piece begins in the text), then each question. */
export function stepReads(pieces: readonly StepPiece[], starts: readonly number[], labelSizes = true): TorqueRead[] {
  const verdict = judgeStep(pieces, labelSizes);
  const out: { piece: number; from: number; read: TorqueRead }[] = [];
  for (const torque of verdict.torques) {
    const at = starts[torque.piece] ?? 0;
    out.push({ piece: torque.piece, from: torque.read.from, read: { ...torque.read, value: torque.value, from: torque.read.from + at, to: torque.read.to + at } });
  }
  for (const ask of verdict.asks) {
    if (ask.kind === 'A') out.push({ piece: ask.piece, from: 0, read: { ok: false, code: ask.code, seen: ask.seen, ...(ask.part !== undefined ? { part: ask.part } : {}) } });
    else out.push({ piece: ask.piece, from: ask.read.from, read: { ok: false, code: ask.code, seen: ask.sentence, check: { reading: ask.reading, sentence: ask.sentence, other: ask.other } } });
  }
  return out.sort((a, b) => a.piece - b.piece || a.from - b.from).map((each) => each.read);
}
