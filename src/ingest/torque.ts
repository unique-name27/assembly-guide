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
 *  - In a SENTENCE (parseTorqueSentence) a torque is read where it stands in a form the grammar
 *    knows: after "to", "at", "torque", "torque of", "torque:", a limit word, an opening bracket,
 *    or at the start. The number is one clean number directly before the unit. Every other number
 *    of the sentence must be something else the grammar knows (a thread size, a count and its
 *    noun, a measure, "step 3"), or the sentence is a question. A torque unit from which no torque
 *    was read is a question too, never silence.
 *
 * Nothing is repaired and nothing is converted. A wrong torque is the worst thing this tool can
 * do; a question too many costs the author one key press.
 */
import type { Torque } from '../schema/guide';
import { ADVERBS, MEASURE_UNITS, NUMBER_WORDS, ORDER_WORDS } from './lexicon';

/** A torque read from a text, or the reason it was refused. `from` and `to` are the characters of the text it was read from. */
export type TorqueRead =
  | { ok: true; value: { value: number; unit: Torque['unit']; note?: string }; rule: string; from: number; to: number; /** Codes of things to tell the author: DECIMAL_COMMA. */ notes?: string[] }
  | { ok: false; code: string; seen: string };

const refuse = (code: string, seen: string): { ok: false; code: string; seen: string } => ({ ok: false, code, seen });

// ---- units ----

/** How much one of each unit is in newton metres. Used only to see whether two stated values agree; nothing is ever converted. */
const IN_NM: Readonly<Record<Torque['unit'], number>> = { Nm: 1, cNm: 0.01, 'in-lb': 0.1129848, 'ft-lb': 1.355818, 'kgf-cm': 0.0980665 };

/** Unit spellings, most particular first. null: a unit this tool does not carry. */
const UNIT_FORMS: readonly [string, Torque['unit'] | null][] = [
  ['newton[\\s-]?met(?:re|er)s?', 'Nm'],
  ['c\\s?N[\\s.·•-]?m', 'cNm'],
  ['N[\\s.·•-]?cm', 'cNm'],
  ['m\\s?N[\\s.·•-]?m', null],
  ['k\\s?N[\\s.·•-]?m', null],
  ['kgf?[\\s.·•-]?cm', 'kgf-cm'],
  ['kgf?[\\s.·•-]?m', null],
  ['ozf?\\.?[\\s.·•-]?in(?:ch(?:es)?)?\\.?', null],
  ['in\\.?[\\s·•-]?ozf?\\.?', null],
  ['inch[\\s-]pounds?', 'in-lb'],
  ['foot[\\s-]pounds?', 'ft-lb'],
  ['in\\.?[\\s·•-]?lbf?s?\\.?', 'in-lb'],
  ['lbf?s?\\.?[\\s·•-]?in(?:ch(?:es)?)?\\.?', 'in-lb'],
  ['ft\\.?[\\s·•-]?lbf?s?\\.?', 'ft-lb'],
  ['lbf?s?\\.?[\\s·•-]?ft\\.?', 'ft-lb'],
  ['N[\\s.·•-]?m', 'Nm'],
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
  if (/^n[\s.·•-]?m$/.test(written)) return null;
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
  const lastReal = (): Tok | undefined => {
    for (let k = toks.length - 1; k >= 0; k -= 1) if (toks[k]?.k !== 'ws') return toks[k];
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
          const to = end + (word?.[0].length ?? 1);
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
      const afterNumber = before !== undefined && (before.k === 'num' || before.k === 'bad' || before.k === 'frac' || (before.k === 'mark' && /[%°]/.test(before.c)));
      const unit = unitAt(work, i, afterNumber);
      if (unit) {
        toks.push({ k: 'unit', from: i, to: unit.to, unit: unit.unit });
        i = unit.to;
        continue;
      }
      const word = sticky(WORD_RUN, work, i);
      let to = i + (word?.[0].length ?? 1);
      for (let k = i + 1; k < to - 1; k += 1) {
        if (/[-./×'’·_]/.test(work[k] ?? '') && unitAt(work, k + 1, false)?.to === to) {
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
/** A line that ends in a limit word: the value on the next line would lose it. */
const LIMIT_ABOVE = new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${LIMIT_WORDS})\\s*\\)?(?:\\s*torque)?\\s*[:=]?$`, 'iu');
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
  '\\s*(?:,\\s*)?(\\+|plus|and\\s+then|then|and\\s+(?:a\\s+)?further|followed\\s+by)\\s*' +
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
/** Words after a number that are not the noun it counts: they join it to the next number. */
const NOT_NOUNS = new Set(['to', 'and', 'or', 'through', 'thru', 'until', 'till', 'bis', 'upto', 'max', 'min', 'maximum', 'minimum']);
/** What a number that is not whole may be a measure of. */
const MEASURES = new Set<string>([...MEASURE_UNITS, 's', 'sec', 'secs', 'second', 'seconds', 'mins', 'minute', 'minutes', 'h', 'hr', 'hrs', 'hour', 'hours', 'rpm', 'v', 'w', 'a', 'hz', 'khz', 'bar', 'psi', 'n', 'kn']);
/** Words that put a torque in doubt: it may be the one not to use, or the one that used to be. */
const DOUBT = /^(?:not|never|no|none|don't|don’t|dont|cannot|can't|can’t|without|old|was|were|former|formerly|previous|previously|instead|wrong|avoid|except|unless|rather|obsolete|superseded|longer)$/;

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

/**
 * "± 0.05", "+/- 10 %", "+0.5/-0.2" at piece `i`. `amounts` are the amounts as numbers, and `of` says what they are amounts of:
 * the value itself, a share of it in per cent, or degrees.
 */
function parseTolerance(s: Scan, i: number): { note: string; next: number; end: number; amounts: number[]; of: 'value' | '%' | '°' } | null {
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
    return { note: `± ${amount.raw}${tail}`, next, end, amounts: [Number(amount.raw.replace(',', '.'))], of: tail === '%' ? '%' : tail === '°' ? '°' : 'value' };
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
  return { note: `+${up.raw}/-${down.raw}`, next: downAt + 1, end: down.to, amounts: [Number(up.raw.replace(',', '.')), Number(down.raw.replace(',', '.'))], of: 'value' };
}

/** The words and turns behind a value, from piece `i`. */
function parseBehind(s: Scan, i: number, hasUnit: boolean, hasLimit: boolean): { notes: Note[]; limit: 'min' | 'max' | null; next: number; end: number | null } {
  const notes: Note[] = [];
  let limit: 'min' | 'max' | null = null;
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
      const mine = !/^\.?\s*[:=]/.test(rest) && !/^[^\s\p{L}\p{N}]\p{L}/u.test(rest) && !(leadsOn && (!isLimit || separated || !hasUnit || hasLimit));
      if (mine) {
        const at = s.work.lastIndexOf(word, found.end);
        notes.push({ k: limitOf(word) ? 'limit' : 'word', t: squeeze(s.text.slice(at, at + word.length)) });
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
    return { notes, limit, next, end };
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
    if (tok.k !== 'num' || tolerance.of === '°') return true;
    const total = tolerance.amounts.reduce((sum, amount) => sum + amount, 0);
    if (!(total > 0)) return false;
    return tolerance.amounts.every((amount) => (tolerance.of === '%' ? amount <= 100 : amount < numberOf(tok.raw).value));
  };
  const before = parseTolerance(s, j);
  if (before) {
    notes.push({ k: 'tol', t: before.note });
    j = before.next;
    coreEnd = before.end;
    if (!sound(before)) odd ??= 'TORQUE_UNCLEAR';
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
        if (!sound(after)) odd ??= 'TORQUE_UNCLEAR';
        // "5 Nm ± 0.5 Nm": the unit said again. Another unit there is not understood.
        const again = s.toks[skipWs(s, j)];
        if (again?.k === 'unit') {
          if (again.unit !== unit || unit === null) odd ??= 'TORQUE_UNREADABLE';
          j = skipWs(s, j) + 1;
          coreEnd = again.to;
        }
      }
    }
    // A footnote mark on the unit: "0.6 Nm¹", "0.6 Nm*".
    const foot = s.toks[j]?.from === coreEnd ? rx(s, /[\u2070¹²³\u2074-\u2079*†‡§]+(?![\p{N}])/uy, j) : null;
    if (foot) j = foot.next;
  }
  notes.push(...limitNote);
  const behind = parseBehind(s, j, unit !== undefined, limit !== null);
  notes.push(...behind.notes);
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
  tail: { notes: Note[]; limit: 'min' | 'max' | null };
}

/** The values that stand together from piece `i`: one value, and every further one that only known joins lead to. */
function parseGroup(s: Scan, i: number, inSentence = false, inBracket = false): Group | null {
  let atom = parseAtom(s, i);
  if (!atom) return null;
  const atoms: Atom[] = [];
  const joins: Join[] = [];
  const tail: Group['tail'] = { notes: [], limit: null };
  // (In a sentence the bracket may have opened just before the group: "(0.6 Nm) max".)
  let depth = inBracket ? 1 : 0;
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
    depth = Math.max(0, depth + join.opens - join.closes);
    joins.push(join);
    atom = following;
  }
  return { start: atoms[0]?.start ?? 0, end, next, atoms, joins, tail };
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
 * nothing is counted in thousands of nought.)
 */
function numberOf(raw: string): { value: number; comma: boolean; unclear: boolean } {
  const comma = raw.includes(',');
  return { value: Number(raw.replace(',', '.')), comma, unclear: /^\d{1,3},\d{3}$/.test(raw) || /^[1-9]\d{0,2}\.\d{3}$/.test(raw) };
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
  if (!first) return out(refuse('TORQUE_UNREADABLE', whole));

  /** What is wrong with one value by itself, or null. */
  const fault = (atom: Atom, unit: Torque['unit'] | null | undefined): TorqueRead | null => {
    const core = seen(atom.numFrom, atom.coreEnd);
    if (atom.tok.k === 'frac') return unit === undefined ? refuse('TORQUE_UNREADABLE', whole) : refuse('TORQUE_FRACTION', core);
    if (atom.tok.k === 'bad') return unit === undefined ? refuse('TORQUE_UNREADABLE', whole) : refuse('TORQUE_UNCLEAR', core);
    if (atom.odd) return refuse(atom.odd, core);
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
    if (first.limit && group.tail.limit && first.limit !== group.tail.limit) return out(refuse('TORQUE_RANGE', whole));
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
  if (limits.size > 1 || relations.includes('range')) return out(refuse('TORQUE_RANGE', whole));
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
  // What is said with a later one is the torque's when it is a limit or a turn the first does not have; "approx." there is about that value only.
  const parts = [...first.notes];
  for (const atom of atoms.slice(1)) {
    for (const part of atom.notes) if (part.k !== 'word' && !parts.some((had) => had.k === part.k)) parts.push(part);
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
    }
  }
  const outcomes: Outcome[] = [];
  for (let n = 0; ; n += 1) {
    i = skipWs(s, i);
    // What the torque is for: a thread size ("M3", "M3x8:"), or the word "torque" itself.
    const label = toks[i];
    let named = false;
    if (label?.k === 'name' && SIZE.test(label.low)) {
      named = true;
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
    if (isMark(toks[i], '.') && skipWs(s, i + 1) >= end) break;
    // A second torque for a second named thing: after ";", ",", "/", "and", or on a line of its own.
    if (isMark(toks[i], ';,/')) i += 1;
    else if (toks[i]?.k === 'word' && (toks[i] as { low: string }).low === 'and') i += 1;
    else if (!(between?.k === 'ws' && /\n/.test(s.work.slice(between.from, between.to)))) return notUnderstood();
  }
  const refused = outcomes.filter((each) => !each.read.ok);
  if (refused.length > 0) return refused.map((each) => each.read);
  return outcomes.map((each) => each.read);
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
  return MEASURES.has(word);
}

/** Words for a measure that are also the head of a torque unit: newtons, inches, feet, pounds, ounces, kilograms. */
const UNIT_HEAD = /^(?:[ckm]?n|newtons?|in|inch|inches|ft|foot|feet|lbf?s?|ozf?|kgf?|g)$/;

type Lead = 'start' | 'own' | 'word' | 'limit' | 'bracket' | 'mark' | 'count';

/** What leads in to the group that starts at a place: the lead-ins the reader knows, or null. */
function leadOf(s: Scan, group: Group): Lead | null {
  const text = s.work.slice(0, group.start);
  // A limit word that was written wrongly in front of the value ("u p to 0.8 Nm", "n;ot more than 0.8 Nm", "cir ca 0.6 Nm"):
  // the limit would be lost or turned round. The value is asked about.
  if (brokenLimit(s.work.slice(0, group.atoms[0]?.numFrom ?? group.start))) return null;
  if (group.atoms[0]?.front) return /(?:^|[\s(\["“])$/.test(text) ? 'limit' : null;
  if (/^[\s"“”'‘’([]*$/.test(text)) return 'start';
  const own = /(?:^|[^\p{L}\p{N}])(?:to|at)\s+$/iu.exec(text);
  if (own) {
    // What stands before "to" must be a plain word or a name, with a space after it (or nothing at all): "up ;to 0.8 Nm" is not that.
    const head = text.slice(0, own.index + (/^[^\p{L}]/u.test(own[0]) ? 1 : 0));
    if (head !== '' && !/\s$/.test(head)) return null;
    const prior = /(\S+)\s*$/u.exec(head)?.[1] ?? '';
    if (prior !== '' && !/^["“(]?[\p{L}0-9][\p{L}0-9'’./×-]*[\p{L}0-9)\]"”]?,?$/u.test(prior)) return null;
    if (/^\p{L}$/u.test(prior)) return null;
    return 'own';
  }
  const torque = /(?:^|[^\p{L}\p{N}])torque(?:\s+(?:of|is|to|at|value|setting))?\s*[:=]?\s*$/iu.exec(text);
  if (torque) {
    // And what stands before "torque" must be a word that says nothing about the value: "Mxax torque: 0.8 Nm" is a broken "Max torque".
    const head = text.slice(0, torque.index + (/^[^\p{L}]/u.test(torque[0]) ? 1 : 0));
    if (head !== '' && !/\s$/.test(head)) return null;
    const prior = /(\S+)\s*$/u.exec(head)?.[1] ?? '';
    return prior === '' || BEFORE_TORQUE.test(prior) ? 'word' : null;
  }
  // An opening bracket, but not straight after a limit word: "max (0.8 Nm" is a broken "max 0.8 Nm".
  if (/[([]\s*$/.test(text)) return LIMIT_ABOVE.test(text.replace(/\s*[([]\s*$/, '').replace(/\.$/, '')) ? null : 'bracket';
  // A thread size, a letter or two that stand for the torque ("T = 0.6 Nm"), then a colon, an equals sign or an arrow.
  if (/(?:^|[^\p{L}\p{N}])m\d{1,2}(?:[.,]\d)?(?:[x×]\d{1,3}(?:[.,]\d+)?)?(?:\s+(?:screws?|bolts?|nuts?))?\s*(?:[:=]|->|=>|→)\s*$/iu.test(text)) return 'mark';
  if (/(?:^|[^\p{L}\p{N}])\p{Lu}{1,2}\s*[:=]\s*$/u.test(text)) return 'mark';
  if (/(?:^|[^\p{L}\p{N}.,])\d{1,4}\s*[x×]\s*$/u.test(text)) return 'count';
  // "Step 3: 0.6 Nm": a named number, then a colon.
  const colon = before(s, s.at.get(group.start) ?? 0);
  if (isMark(colon.tok, ':=')) {
    const number = before(s, colon.index);
    if (number.tok?.k === 'num' && labelled(s, number.index)) return 'mark';
  }
  return null;
}

/** Words that may stand before "torque" where it leads in to a value: "the tightening torque is 0.6 Nm", "apply a torque of 0.6 Nm". */
const BEFORE_TORQUE = /^(?:the|a|an|of|to|with|tightening|final|required|recommended|specified|this|that|its|their|screw|bolt|nut|set|apply|use|is)$/i;
/**
 * What a sentence may go on with straight behind a value. A word that is not one of these may be a note word that was
 * written wrongly ("0.8 Nm maxi-mum", "0.6 Nm aprox"): the limit would be lost, so the value is asked about.
 */
const GOES_ON = new RegExp(
  `^(?:using|with|on|onto|in|into|for|to|by|and|then|before|after|when|while|until|as|per|is|are|so|x|each|every|all|torque|from|through|if|but|see|only|this|that|which|where|starting|working|beginning|${[...ADVERBS, ...ORDER_WORDS, 'alternately', 'gradually', 'crosswise'].join('|')})$`,
);
/** A word that says a limit, somewhere behind a value in the same part of a sentence, where the grammar has no place for it. */
const LIMIT_LATER = /(?<![\p{L}\p{N}])(?:minimum|maximum|min|max|upwards?|limit)(?![\p{L}\p{N}])/iu;
/** After "at" behind a value: "at the front", "at each corner", "at 20 °C". ("at mxost" is a broken "at most".) */
const AFTER_AT = /^(?:the|a|an|each|every|all|both|its|this|that|room)$/;

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
/**
 * Patterns for a word or phrase that was written wrongly by one slip: something of up to four characters put into it at one
 * place. At its two ends only what is not a letter, or up to three letters, counts ("minutes" is not a broken "min").
 */
function brokenForms(words: readonly string[], end: 'after' | 'before', inside: 'any' | 'not-letters' = 'any'): RegExp {
  const bodies: string[] = [];
  for (const word of words) {
    for (let i = inside === 'any' ? 0 : 1; i <= (inside === 'any' ? word.length : word.length - 1); i += 1) {
      const slip = inside === 'not-letters' ? '[^\\p{L}]{1,4}' : i === 0 || i === word.length ? '(?:[^\\p{L}\\s]{1,3}|\\p{L}{1,3})' : '.{1,4}?';
      bodies.push(`${escaped(word.slice(0, i))}${slip}${escaped(word.slice(i))}`);
    }
  }
  const body = `(${bodies.join('|')})`;
  return new RegExp(end === 'after' ? `^${body}(?![\\p{L}])` : `(?:^|[^\\p{L}])${body}\\.?\\s*\\)?(?:\\s*torque)?\\s*[:=]?\\s*$`, 'iu');
}
const NOTES_BEHIND = ['maximum', 'max', 'minimum', 'min', 'approximately', 'approx', 'nominal', 'nom', 'typical', 'typ', 'or less', 'or more', 'at most', 'at least', 'twice'];
const BROKEN_BEHIND = brokenForms(NOTES_BEHIND, 'after');
const NOTE_BEHIND = new RegExp(`^(?:${NOTES_BEHIND.map(escaped).join('|')})(?![\\p{L}])`, 'iu');
/** The limit words of four letters or more: a shorter one that was written wrongly cannot be told from another word. */
const LIMITS_FRONT = ['maximum', 'minimum', 'up to', 'at most', 'at least', 'no more than', 'not more than', 'no less than', 'not less than', 'less than', 'more than', 'greater than', 'not to exceed', 'do not exceed', 'must not exceed', 'never exceed', 'not exceeding', 'under', 'below', 'over', 'above', 'lower limit', 'upper limit', 'approx', 'approximately', 'about', 'around', 'roughly', 'circa', 'nominal', 'nominally', 'typical', 'typically'];
const BROKEN_FRONT = brokenForms(LIMITS_FRONT, 'before');
/** The short ones count as written wrongly only when something that is not a letter stands inside them: "m;ax", "ma 5 x". */
const BROKEN_SHORT_FRONT = brokenForms(['max', 'min', 'nom', 'typ', 'ca'], 'before', 'not-letters');
const WHOLE_FRONT = new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${LIMIT_WORDS})\\s*\\)?(?:\\s*torque)?\\s*[:=.]?\\s*$`, 'iu');

/** True when what stands straight behind a value looks like a note word that was written wrongly or stands where it cannot be taken: "0.6 Nm, ma·x", "0.6 Nm? MAX". */
function brokenNote(rest: string): boolean {
  const text = rest.replace(/^[\s,;:!?()[\]"“”'‘’.–-]{0,4}/u, '');
  // A full stop ends the sentence part: what stands after it is said of something else ("Tighten to 0.6 Nm. Max. three turns of the key.").
  if (/^\s*\./.test(rest)) return false;
  const past = text.replace(/^\p{L}{1,3}(?=[^\p{L}\s])[^\p{L}\s]{1,2}/u, '');
  return NOTE_BEHIND.test(text) || BROKEN_BEHIND.test(text) || (past !== text && NOTE_BEHIND.test(past));
}

/** True when the text in front of a value ends in a limit word that was written wrongly by one slip. A limit word written rightly is not that. */
function brokenLimit(front: string): boolean {
  const tail = front.slice(-26);
  if (!/\p{L}/u.test(tail)) return false;
  if (BROKEN_SHORT_FRONT.test(tail)) return true;
  // Every place the match may start at is tried: the first that fits may be a longer limit word written rightly.
  for (let from = 0; from < tail.length; from += 1) {
    const match = BROKEN_FRONT.exec(tail.slice(from));
    if (!match) return false;
    // ("not more than" is "more than" with "not " in front: that is a limit word of its own, not a slip.)
    const whole = WHOLE_FRONT.exec(tail);
    const start = from + match.index + (match[0].length - match[0].trimStart().length);
    if (!whole || tail.length - whole[0].replace(/^[^\p{L}]/u, '').length > start + (/^[^\p{L}]/u.test(match[0]) ? 1 : 0)) return true;
    from += match.index;
  }
  return false;
}
/** Behind a value, the start of a turn that was not understood as one: "then a quarter t;urn", "plus 90 degre es". */
const TURN_BEGUN = /^\s*,?\s*(?:plus(?![\p{L}])|followed\s+by(?![\p{L}])|and\s+(?:a\s+)?further(?![\p{L}])|(?:and\s+)?then\s+(?:(?:turn|rotate)\s+)?(?:(?:it|them)\s+)?(?:by\s+)?(?:an?\s+)?(?:further|additional|another|extra|quarter|half|one\s+(?:quarter|half)|\d(?!\d*\s*°\s*[CF])|[\u00BC-\u00BE]))/iu;

/** How a torque of a sentence was read. Kept beside the torque, not in it: the torque itself says only what the author wrote. */
const HOW_READ = new WeakMap<object, { alone: boolean; limit: 'min' | 'max' | null }>();
/**
 * How a torque that parseTorqueSentence gave was read. `alone`: it starts its sentence, with no
 * "to" or "at" of its own, so it may be an earlier torque of the same step said again. `limit`: it
 * is said to be the least or the most. For the reader of a whole step, which holds the torques of
 * its sentences against each other.
 */
export const howRead = (read: TorqueRead): { alone: boolean; limit: 'min' | 'max' | null } => HOW_READ.get(read) ?? { alone: false, limit: null };

/** A torque of a step that its reader holds on to: its value, how the author wrote it (with its limit word), and whether it is the least or the most. */
export interface Held {
  value: { value: number; unit: Torque['unit'] };
  note?: string | undefined;
  written: string;
  limit: 'min' | 'max' | null;
}

/**
 * How a torque from a later sentence of a step stands to the torques the step has so far. The
 * torques of a step are held against each other across its sentences and lines, as they are inside
 * one sentence:
 *  - the least and the most are a range, wherever in the step they stand (clash, TORQUE_RANGE);
 *  - a value that starts its sentence, with no "to" of its own, is the torque before it said again
 *    ("again"), or the two are not the same and are both asked about (clash, TORQUE_UNITS_DISAGREE);
 *  - anything else is a torque of its own ("keep").
 * `written` is the new torque as the author wrote it.
 */
export function holdAgainst<T extends Held>(held: readonly T[], read: Extract<TorqueRead, { ok: true }>, written: string): { is: 'keep' } | { is: 'again' } | { is: 'clash'; with: T; code: string; seen: string } {
  const how = howRead(read);
  const opposite = held.find((had) => had.limit !== null && how.limit !== null && had.limit !== how.limit);
  if (opposite) return { is: 'clash', with: opposite, code: 'TORQUE_RANGE', seen: `${opposite.written}, ${written}` };
  const earlier = how.alone ? held[held.length - 1] : undefined;
  if (!earlier) return { is: 'keep' };
  // The same torque again is said once. With a limit word or a turn that the first one does not have, the two are asked about: nothing is dropped unsaid.
  if (torquesAgree(earlier.value, read.value)) return read.value.note === undefined || read.value.note === earlier.note ? { is: 'again' } : { is: 'clash', with: earlier, code: 'TORQUE_UNREADABLE', seen: `${earlier.written}, ${written}` };
  return { is: 'clash', with: earlier, code: 'TORQUE_UNITS_DISAGREE', seen: `${earlier.written}, ${written}` };
}

/** A torque as the author wrote it, with its limit word in front: for the sentence about two torques of a step that do not go together. */
export const writtenOf = (text: string, read: Extract<TorqueRead, { ok: true }>): string => `${read.value.note && howRead(read).limit ? `${read.value.note} ` : ''}${text.slice(read.from, read.to).trim()}`;

/** Words of a tightening sentence. */
const TIGHTENING = /(?:^|[^\p{L}])(?:re-?)?(?:tighten(?:ed|ing|s)?|torqued?|torquing)(?![\p{L}])/iu;

/**
 * Every torque of one sentence, in order.
 *
 * `beforeText` is what stands in front of the sentence in its paragraph: a sentence that starts with
 * a value after something else on its line, or straight after a number ("Tighten to 0. 6 Nm" breaks
 * after "0."), may be half of something, and is asked about. `afterText` is what follows the
 * sentence: a value that ends its line, when the next line goes on with a limit word, a tolerance,
 * a turn or a join to another value, is asked about too. `alone` says the sentence is the whole
 * text: only then is a bare number said to have no unit.
 *
 * The result is torques only, or refusals only: when one part of a sentence was not understood,
 * nothing is read from the rest of it.
 */
export function parseTorqueSentence(sentence: string, beforeText = '', alone = false, afterText = ''): TorqueRead[] {
  const s = scan(sentence);
  const { toks, work } = s;
  const seen = (from: number, to: number): string => sentence.slice(from, to).trim();

  interface Item {
    group: Group;
    outcome: Outcome;
    index: number;
    lead?: Lead | null;
  }
  const items: Item[] = [];
  const strays: number[] = [];
  const orphans: number[] = [];
  const free: number[] = [];
  for (let i = 0; i < toks.length; ) {
    const tok = toks[i];
    if (!tok) break;
    if (startsGroup(s, i) && !(tok.k === 'num' && labelled(s, i))) {
      const group = parseGroup(s, i, true, isMark(before(s, i).tok, '(['));
      if (group && group.atoms.some((atom) => atom.unit !== undefined)) {
        items.push({ group, outcome: classify(s, group, { cell: false }), index: i });
        i = group.next > i ? group.next : i + 1;
        continue;
      }
      if (group) {
        // Numbers with no unit: they are something else, and must be something the grammar knows.
        const number = s.at.get(group.atoms[0]?.numFrom ?? -1);
        if (number !== undefined) {
          for (let k = i; k < number; k += 1) free.push(k);
          strays.push(number);
          i = number + 1;
          continue;
        }
      }
    }
    if (isNumberish(tok)) strays.push(i);
    else if (tok.k === 'unit') orphans.push(i);
    else if (tok.k !== 'ws') free.push(i);
    i += 1;
  }

  // A text that is one bare number or one bare range and nothing else: said as for a cell with no unit ("0.6" has no unit).
  if (alone && items.length === 0 && orphans.length === 0) {
    const i = skipWs(s, 0);
    const group = startsGroup(s, i) ? parseGroup(s, i) : null;
    if (group) {
      let rest = skipWs(s, group.next);
      if (isMark(toks[rest], '.')) rest = skipWs(s, rest + 1);
      if (rest >= toks.length) return [classify(s, group, { cell: true }).read];
    }
  }

  const exact: TorqueRead[] = [];
  const other: TorqueRead[] = [];
  const kept: Item[] = [];

  for (const item of items) {
    const { group, outcome } = item;
    if (!outcome.read.ok) {
      exact.push(outcome.read);
      continue;
    }
    const read = outcome.read;
    // A mark glued to the end of the value, or a sign left hanging behind it: "0.6 Nm+", "6 Nm/rad", "0.6 Nm ±".
    const glued = toks[group.next];
    const hanging = glued?.k === 'ws' ? toks[group.next + 1] : undefined;
    if ((glued?.k === 'mark' && !'.,;:)]}"”’\'!?'.includes(glued.c)) || isMark(hanging, '±+')) {
      // (Shown with the number that stands behind the sign, when one does: "2 Nm + 90".)
      const signAt = toks.indexOf((hanging ?? glued) as Tok);
      const behindSign = toks[skipWs(s, signAt + 1)];
      other.push(refuse('TORQUE_UNREADABLE', seen(group.start, (isNumberish(behindSign) ? behindSign : (hanging ?? glued))?.to ?? group.end)));
      continue;
    }
    // A limit word further on in the same part of the sentence, that the grammar did not take as the value's own
    // ("0.6 Nm as a minimum", "0.8 Nm, which is the maximum"): the limit would be lost, so the value is asked about.
    {
      const clause = /^[^.;!?\p{N}]*/u.exec(work.slice(group.end))?.[0] ?? '';
      const lost = LIMIT_LATER.exec(clause);
      if (lost) {
        other.push(refuse('TORQUE_UNREADABLE', seen(group.start, group.end + lost.index + lost[0].length)));
        continue;
      }
    }
    // What the sentence goes on with behind the value: the end, a stop or a comma, a closing bracket, a number the grammar knows,
    // or one of a few joining words. Anything else may be a note word that was not understood.
    {
      let k = skipWs(s, group.next);
      let opened = false;
      if (isMark(toks[k], '([')) {
        opened = true;
        k = skipWs(s, k + 1);
      }
      const next = toks[k];
      // (A stop or a comma must end something: with a character glued behind it, it is a mark inside something that was not understood.
      // A quote closes one that was opened before the value.)
      const glue = toks[k + 1];
      const stops = next?.k === 'mark' && '.,;:!?'.includes(next.c) && (glue === undefined || glue.k === 'ws' || isMark(glue, ')]}"”’\'.,;:!?'));
      const closes = next?.k === 'mark' && (')]}'.includes(next.c) || ('"”’\''.includes(next.c) && toks[group.next] === next && /["“'‘]/.test(work.slice(0, group.start))));
      const afterAt = toks[skipWs(s, k + 1)];
      const goesOn =
        next === undefined
          ? !opened
          : (!opened && (stops || closes)) ||
            (next.k === 'num' && !opened && accounted(s, k) && group.end === (group.atoms[group.atoms.length - 1]?.coreEnd ?? group.end) && !NOTE_BEHIND.test(work.slice(next.to).trimStart())) ||
            (next.k === 'name' && (opened || /^(?:m\d|\d+x$)/.test(next.low))) ||
            (next.k === 'word' && GOES_ON.test(next.low)) ||
            (next.k === 'word' && next.low === 'at' && (isNumberish(afterAt) || (afterAt?.k === 'word' && AFTER_AT.test(afterAt.low))));
      const laterGroup = items.some((other) => other.index > item.index);
      const rest = sentence.slice(group.end);
      const pastWord = rest.replace(/^\s*\p{L}+/u, '');
      const begun = TURN_BEGUN.test(s.work.slice(group.end)) || /^\s*,?\s*(?:and\s+then|then|plus|followed\s+by|and\s+a)(?![\p{L}])[^.\p{N}]{0,14}$/iu.test(s.work.slice(group.end));
      if ((!goesOn && !laterGroup) || brokenNote(rest) || (pastWord !== rest && !laterGroup && brokenNote(pastWord)) || (begun && !laterGroup)) {
        // (Behind a second value that is not the first one said again, the more exact thing to say is that the two are not the same.)
        const earlier = kept[kept.length - 1];
        if (earlier && earlier.outcome.read.ok && !torquesAgree(earlier.outcome.read.value, read.value) && leadOf(s, group) !== 'own') exact.push(refuse('TORQUE_UNITS_DISAGREE', seen(earlier.group.start, group.end)));
        else other.push(refuse('TORQUE_UNREADABLE', seen(group.start, next?.to ?? group.end)));
        continue;
      }
    }
    const lead = leadOf(s, group);
    const last = kept[kept.length - 1];
    if (last && last.outcome.read.ok && lead !== 'own') {
      // A second value with no "to" of its own is the first one said again, or it is a question.
      const had = last.outcome.read.value;
      if (had.unit !== read.value.unit ? torquesAgree(had, read.value) : had.value === read.value.value) {
        if (last.outcome.limit && outcome.limit && last.outcome.limit !== outcome.limit) exact.push(refuse('TORQUE_RANGE', seen(last.group.start, group.end)));
        // (Said again with a limit word or a turn that the first does not have: asked about, never dropped unsaid.)
        else if (read.value.note !== undefined && read.value.note !== had.note) other.push(refuse('TORQUE_UNREADABLE', seen(last.group.start, group.end)));
        continue;
      }
      exact.push(refuse(last.outcome.limit && outcome.limit && last.outcome.limit !== outcome.limit ? 'TORQUE_RANGE' : 'TORQUE_UNITS_DISAGREE', seen(last.group.start, group.end)));
      continue;
    }
    // The line above this sentence, when the sentence starts a line: what it ends in decides whether a value here stands by itself.
    const above = beforeText.trimEnd().slice(beforeText.trimEnd().lastIndexOf('\n') + 1).trim();
    const aboveScan = above === '' ? null : scan(above);
    const aboveLast = aboveScan?.toks.filter((tok) => tok.k !== 'ws').pop();
    /** The line above ends in a bare number, a sign or a joining mark, or a joining word: it is not finished. */
    const leftOpen = above !== '' && (isNumberish(aboveLast) || ((aboveScan?.toks.some((tok) => tok.k === 'unit') ?? false) && /(?:i\.?\s?e\.?|equals?|is|:|→|->|=>)$/iu.test(above)) || /[±+\-–—−/~≈<>≤≥=([,;&|]$/.test(above) || /(?:^|[^\p{L}\p{N}])(?:and|or|through|thru|until|till|bis|upto|between|from|plus|then)$/iu.test(above));
    /** The line above holds a number that has no unit and is nothing else the grammar knows: a value may have been cut in two. */
    const bareAbove = aboveScan !== null && aboveScan.toks.some((tok, k) => isNumberish(tok) && aboveScan.toks[skipWs(aboveScan, k + 1)]?.k !== 'unit' && !accounted(aboveScan, k));
    // A value in brackets, or after a size and a colon, is the torque only when no other number stands before it in the sentence:
    // "5.3 in;-lb (0.6 Nm)" is a torque in inch-pounds that was not understood, with the same again in brackets.
    const inBrackets = lead === 'bracket' || (lead === 'limit' && /[([]\s*$/.test(work.slice(0, group.start)));
    if ((inBrackets || lead === 'mark') && strays.some((index) => index < item.index && !labelled(s, index))) {
      other.push(refuse('TORQUE_UNREADABLE', seen(toks[strays.find((index) => index < item.index) ?? item.index]?.from ?? group.start, group.end)));
      continue;
    }
    if (lead === null) {
      const prev = before(s, item.index);
      const from = prev.tok && prev.tok.k !== 'mark' ? prev.tok.from : group.start;
      const touching = isNumberish(toks[item.index - 2]) && toks[item.index - 1]?.k === 'ws';
      other.push(refuse(touching ? 'TORQUE_UNCLEAR' : 'TORQUE_UNREADABLE', seen(touching ? (toks[item.index - 2]?.from ?? from) : from, group.end)));
      continue;
    }
    if (lead === 'start' || (lead === 'limit' && /^[\s"“”'‘’]*[([][\s"“”'‘’([]*$/.test(work.slice(0, group.start)) && beforeText.slice(beforeText.lastIndexOf('\n') + 1).trim() !== '')) {
      // A value that starts a sentence is read only when nothing stands in front of the sentence on its line. The full stop
      // before it may be the stop of a short form ("to ca. 0.6 Nm", "bzw. 9 in-lb") or of a number ("0. 6 Nm"), and a line may
      // break inside a number ("0.", then "6 Nm"). What the value is the rest of is not for this reader to say.
      const line = beforeText.slice(beforeText.lastIndexOf('\n') + 1);
      const number = /[\p{N}.,'’·]*[\p{N}][.,]?\s*$/u.exec(beforeText);
      // And when it starts a line: the line above must not hold a number, end in a sign or a joining mark, or end in a limit
      // word ("0.6 ±", then "0.05 Nm"; "0.5 to", then "0.7 Nm"; "max", then "0.8 Nm"). It would be read as a value of its own.
      const open = line.trim() === '' && above !== '' && (bareAbove || leftOpen || LIMIT_ABOVE.test(above));
      if (number || line.trim() !== '' || open) {
        const tail = number?.[0] ?? /[^\s]+\s*$/u.exec(line.trim() !== '' ? line : above)?.[0] ?? '';
        other.push(refuse(number ? 'TORQUE_UNCLEAR' : 'TORQUE_UNREADABLE', `${tail.trim()} ${seen(group.start, group.end)}`.trim()));
        continue;
      }
    }
    // "to 0.8 Nm" or "max 0.8 Nm" at the start of a line, under a line that ends in a value or leaves something open ("0.6 Nm", then
    // "to 0.8 Nm"; "0.5 to", then "max 0.7 Nm"): the end of what the line above began, not a torque of its own.
    if (lead !== 'start' && !last && above !== '') {
      const begins = lead === 'bracket' || /^[\s"“”'‘’([]*(?:(?:to|at|torque)\s*[:=]?\s*)?$/iu.test(work.slice(0, group.start)) || (lead === 'limit' && /^\s*\p{L}{0,3}\s*[([]?\s*$/u.test(work.slice(0, group.start)));
      const wholeLength = (text: string): number => (WHOLE_FRONT.exec(text)?.[0].replace(/^[^\p{L}]/u, '').trim().length ?? 0);
      const newLine = beforeText.slice(beforeText.lastIndexOf('\n') + 1).trim() === '';
      const endsInValue = lead === 'own' && (aboveLast?.k === 'unit' || isNumberish(aboveLast));
      // What stands before the sentence, without the mark it ends in, and the words of this sentence up to the value: together they may
      // be one limit word that the break cut in two ("up", then "to 0.8 Nm"; "not", then "less than 0.5 Nm"; "Maximum?", then "torque 0.8 Nm").
      // (The break may have come twice: "ma", then "x.", then "torque 0.8 Nm". The last words before the sentence are looked at with
      // each break taken as nothing and as a space.)
      const upTo = work.slice(0, group.atoms[0]?.numFrom ?? group.start);
      const tail = beforeText.slice(-20).replace(/[.!?\s]+$/, '');
      const straddles = [above.replace(/[.!?\s]+$/, ''), tail.replace(/[.!?]?\s*\n\s*/g, ''), tail.replace(/[.!?]?\s*\n\s*/g, ' '), tail.replace(/[.!?]\s+/g, '')].some(
        // (Put together with no space, only a limit word written rightly counts: "lid." and "Maximum" are not a slip of the pen.)
        (cut) => brokenLimit(`${cut} ${upTo}`) || wholeLength(`${cut} ${upTo}`) > wholeLength(upTo) || wholeLength(`${cut}${upTo}`) > wholeLength(upTo) || LIMIT_ABOVE.test(cut),
      );
      if (begins && (straddles || (newLine && (leftOpen || bareAbove || endsInValue)))) {
        other.push(refuse('TORQUE_UNREADABLE', `${(/[^\s]+\s*$/u.exec(above)?.[0] ?? '').trim()} ${seen(group.start, group.end)}`.trim()));
        continue;
      }
    }
    if (last && last.outcome.read.ok) {
      const had = last.outcome.read.value;
      // The same torque for a second thing is said once.
      if (had.unit === read.value.unit && had.value === read.value.value && (had.note ?? '') === (read.value.note ?? '')) continue;
    }
    item.lead = lead;
    kept.push(item);
  }

  // The last value ends the sentence with no full stop, and the next line goes on with what belongs to a value: a limit word,
  // a tolerance, a turn, or a join and another value ("0.8 Nm", then "max"; "2 Nm", then "+ 90°"; "0.6 Nm", then "to 0.8 Nm").
  const ending = kept[kept.length - 1];
  const cutShort = ending ? toks.slice(skipWs(s, ending.group.next)).every((tok) => tok.k === 'ws' || isMark(tok, '!?)]}"”’\'')) : false;
  // (A full stop behind the value, and digits straight after the stop: the stop was a decimal point, "-0." then "2".)
  const stopped = ending ? /^\s*\.\s*$/.test(work.slice(ending.group.end)) && /^\s*[\p{N}]/u.test(afterText) && isNumberish(toks.filter((tok) => tok.from < ending.group.end && tok.k !== 'ws').pop()) : false;
  const nextValue = ending && /^\s*\.\s*$/.test(work.slice(ending.group.end)) && /^[ \t]*[^\s]/.test(afterText) ? parseAtom(scan(afterText.split('\n')[0] ?? ''), skipWs(scan(afterText.split('\n')[0] ?? ''), 0)) : null;
  if (ending && nextValue && nextValue.unit !== undefined) {
    other.push(refuse('TORQUE_UNREADABLE', `${seen(ending.group.start, sentence.length)} ${afterText.trim().split('\n')[0]?.slice(0, 24) ?? ''}`.trim()));
    kept.pop();
  } else if (ending && stopped) {
    other.push(refuse('TORQUE_UNCLEAR', `${seen(ending.group.start, sentence.length)} ${afterText.trim().slice(0, 12)}`.trim()));
    kept.pop();
  } else if (ending && cutShort && afterText.trim() !== '') {
    const nextLine = (afterText.trimStart().split('\n')[0] ?? '').replace(/^[\s)\]}"”’']+/, '');
    const s2 = scan(nextLine);
    const behind = parseBehind(s2, 0, true, false);
    const join = parseJoin(s2, 0);
    // (After "!" or "?" the sentence was cut where it should not end: anything that leads to another value goes on with it.)
    const marked = skipWs(s, ending.group.next) < toks.length;
    // (A join that is more than white space, and a value behind it: ", 5.3 in-lb max" goes on with the value of the line above.)
    const marks = s2.toks.slice(0, join.next).some((tok) => tok.k !== 'ws');
    const joined = marks && join.opens === 0 && parseAtom(s2, join.next) !== null;
    // A number or a sign of one at the start of the next line is the rest of a number that the line break cut ("± 1", then "0 %").
    const digits = /^[\p{N}.,%°]/u.test(nextLine) && isNumberish(toks.filter((tok) => tok.k !== 'ws' && !isMark(tok, '!?')).pop());
    // ("then 90°", then "C": a temperature that the break cut is not a turn.)
    const degreesCut = /°\s*$/.test(sentence) && /^[CF](?![a-z])/.test(nextLine);
    // And when the sentence ends in a note, the first word of the next line may be the rest of the note's last word ("90 deg", then "rees").
    const lastAtom = ending.group.atoms[ending.group.atoms.length - 1];
    const chunk = /^\p{Ll}[^\s]{0,11}/u.exec(nextLine)?.[0] ?? '';
    let wordCut = false;
    if (chunk !== '' && lastAtom && ending.group.end > lastAtom.coreEnd && ending.outcome.read.ok) {
      const glued = parseTorqueSentence(`${sentence.slice(0, ending.group.end)}${chunk}`, beforeText);
      const same = glued.length === kept.length && glued.every((read, index) => read.ok && kept[index]?.outcome.read.ok === true && read.value.note === (kept[index]?.outcome.read as { value: { note?: string } }).value.note);
      wordCut = !same;
    }
    if (behind.next > 0 || parseTolerance(s2, 0) !== null || joined || digits || degreesCut || wordCut || (brokenNote(nextLine) && !/^\P{L}*\p{L}+(?:\s+torque)?\.?\s*[:=]?\s*[\p{N}]/iu.test(nextLine)) || (marked && parseAtom(s2, join.next) !== null)) {
      other.push(refuse('TORQUE_UNREADABLE', `${seen(ending.group.start, ending.group.end)} ${nextLine.trim().slice(0, 24)}`.trim()));
      kept.pop();
    }
  }

  // The sentence ends, with no full stop, a few characters after its last value, and the next line goes on: the two together may be a
  // note word or a turn that the break cut ("0.6 Nm, m", then "ax"; "2 Nm and", then "then 90°").
  const tailed = kept[kept.length - 1];
  if (tailed && !cutShort && afterText.trim() !== '') {
    const rest = work.slice(tailed.group.end).replace(/[!?\s]+$/, '');
    const nextLine = afterText.trimStart().split('\n')[0] ?? '';
    if (/^[^.!?]{1,14}$/.test(rest) && nextLine !== '') {
      for (const joined of [`${rest}${nextLine}`, `${rest} ${nextLine}`]) {
        const s2 = scan(joined);
        const join = parseJoin(s2, 0);
        const goesOn = s2.toks.slice(0, join.next).some((tok) => tok.k !== 'ws') && join.opens === 0 && parseAtom(s2, join.next) !== null;
        if (parseBehind(s2, 0, true, false).next > 0 || brokenNote(joined) || goesOn) {
          other.push(refuse('TORQUE_UNREADABLE', `${seen(tailed.group.start, sentence.length)} ${nextLine.trim().slice(0, 24)}`.trim()));
          kept.pop();
          break;
        }
      }
    }
  }

  // The least and the most in one sentence are a range, whatever stands between them.
  for (let i = 0; i + 1 < kept.length; i += 1) {
    const a = kept[i];
    const b = kept[i + 1];
    if (a && b && a.outcome.limit && b.outcome.limit && a.outcome.limit !== b.outcome.limit) exact.push(refuse('TORQUE_RANGE', seen(a.group.start, b.group.end)));
  }

  // A torque unit that no value was read with: "six Nm", "Nm 0.6", "M10.6 Nm".
  for (const index of orphans) {
    const unit = toks[index];
    if (!unit) continue;
    // Said with what stands in front of it, back to the nearest word, and with a number straight after it.
    let from = unit.from;
    for (let k = index - 1; k >= 0 && index - k <= 8; k -= 1) {
      const tok = toks[k];
      if (!tok || tok.k === 'unit') break;
      if (tok.k === 'ws') continue;
      from = tok.from;
      if (tok.k === 'word' || tok.k === 'name') break;
    }
    const next = after(s, index);
    other.push(refuse('TORQUE_UNREADABLE', seen(from, isNumberish(next.tok) ? next.tok.to : unit.to)));
  }

  if (kept.length > 0) {
    const firstKept = kept[0];
    const lastKept = kept[kept.length - 1];
    const span = (from: number, to: number): string => seen(Math.min(from, firstKept?.group.start ?? from), Math.max(to, lastKept?.group.end ?? to));
    // A word that puts the torque in doubt: "not", "never", "old", "was", "instead".
    for (const index of free) {
      const tok = toks[index];
      if (tok?.k === 'word' && DOUBT.test(tok.low)) {
        other.push(refuse('TORQUE_UNREADABLE', span(tok.from, tok.to)));
        break;
      }
    }
    // Another number in the sentence that is not something the grammar knows.
    for (const index of strays) {
      const tok = toks[index];
      if (!tok || accounted(s, index)) continue;
      other.push(refuse('TORQUE_UNREADABLE', span(tok.from, tok.to)));
      break;
    }
    // A number of degrees or the word "turn" after the value that was not understood as its turn.
    for (const index of free) {
      const tok = toks[index];
      if (!tok || tok.from < (firstKept?.group.end ?? 0)) continue;
      const degrees = isMark(tok, '°') && !(toks[index + 1]?.k === 'word' && /^[cf]$/.test((toks[index + 1] as { low: string }).low));
      const turn = tok.k === 'word' && /^(?:deg|degs|degree|degrees|turn|turns|twice)$/.test(tok.low);
      if (degrees || turn) {
        other.push(refuse('TORQUE_UNREADABLE', span(tok.from, tok.to)));
        break;
      }
    }
  }

  // In a sentence about tightening, a number straight after "to" or "torque" with no unit the reader knows: "Tighten to 0.6", "Torque: 6 Nxm".
  // The value of a torque is there, and its unit is not one the reader knows (or is not there at all).
  if (TIGHTENING.test(work)) {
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
      // "to 5 mm", "to 2 turns", "to 3 clicks" are other things, and so is a whole number with a plain noun ("at 4 corners").
      // (Not newtons, inches, feet, pounds, ounces or kilograms: they are the heads of torque units, and "to 5 in" may be "5 in-lb" broken in two.)
      if (word !== null && spaced && ((MEASURES.has(word.low) && !UNIT_HEAD.test(word.low)) || /^(?:turns?|clicks?|times|passes|notch(?:es)?|percent|degrees?|deg|x)$/.test(word.low))) continue;
      if (word !== null && spaced && /^\d{1,4}$/.test(tok.raw) && /^\p{Ll}{3,}$/u.test(sentence.slice(word.from, word.to))) continue;
      if (isMark(follows.tok, '°%×')) continue;
      other.push(refuse('TORQUE_UNREADABLE', seen(tok.from, word !== null && spaced ? word.to : tok.to)));
      break;
    }
  }

  if (exact.length > 0) return exact.filter((read, index) => exact.findIndex((each) => !each.ok && !read.ok && each.code === read.code && each.seen === read.seen) === index);
  const firstOther = other[0];
  if (firstOther) return [firstOther];
  for (const item of kept) HOW_READ.set(item.outcome.read, { alone: item.lead === 'start' || ((item.lead === 'limit' || item.lead === 'bracket') && /^[\s"“”'‘’([]*$/.test(work.slice(0, item.group.start))), limit: item.outcome.limit });
  return kept.map((item) => item.outcome.read);
}
