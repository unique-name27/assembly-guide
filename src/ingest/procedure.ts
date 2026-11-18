/**
 * Reads a procedure written in sentences: a Word document or pasted text, as blocks.
 *
 * It works by patterns, one small finder per kind of fact, and it never sees the 3D model. One
 * stretch of text feeds one rule: what a finder has taken, no later finder reads again. Whatever
 * no finder takes stays in the step's words exactly as written. Every step read here is marked
 * "read from your text", and the author confirms each one.
 *
 * The finders are exported one by one so that each can be tested on its own example and on the
 * sentences it must leave alone.
 */
import { wordTable } from './table';
import type { Callout, Direction } from '../schema/guide';
import type { Block } from './blocks';
import { itemNumbers, readBom } from './bom';
import type { Grid } from './grid';
import { findHeader, looksLike, mapColumns, type ColumnMap } from './headers';
import { OTHER_LABEL, type Intake, type IntakeLine, type IntakeNote, type IntakeStep, type Said, type Where } from './intake';
import {
  ADVERBS, CABLE_WORDS, CHECK_WORDS, DETERMINERS, FASTENER_WORDS, FITTING_VERBS, MEASURE_UNITS, NON_PART_NOUNS, NUMBER_WORDS, ORDER_WORDS, PHRASE_ENDS, PLACE_WORDS, PRONOUNS, TOOL_NOUNS,
  TOOLS_HEADINGS, VERB_PARTICLES,
} from './lexicon';
import { NOTE_WORDS, qtyRefused, torqueCheck, torqueMayNot, torqueRefused, torqueUnitOf } from './noteWords';
import { readStepSheet } from './stepSheet';
import { calloutAt, goesOnFromAbove, instructionWord, judgeStep, namesTorqueUnit, torqueLabelIn, parseTorqueSentence, readPiece, sentences, shownOf, TORQUE_CHECK, type PieceKind, type StepPiece } from './values';

/** Part numbers the reader may meet: the model's, and those of the document's own parts table. Keys only (letters and digits, upper case). */
export interface Vocabulary {
  pnKeys: string[];
}

/** What the author can say about how a file is read. */
export interface ReadOptions {
  /** The sheet of a workbook to read. */
  sheet?: string;
  /** The author's own choice of columns (and of the heading row). */
  map?: ColumnMap;
  /** Read a sheet as a step spreadsheet or as a parts list, whatever it looks like. */
  input?: 'steps' | 'bom';
  /** Read hidden rows and columns too. */
  includeHidden?: boolean;
  /** A document with no numbered steps: treat every paragraph as a step. */
  everyParagraph?: boolean;
  vocabulary?: Vocabulary;
}

/** Something found in a text: the value, the characters it was read from, and the rule. */
export interface Found<T> {
  value: T;
  from: number;
  to: number;
  rule: string;
}

// ---- words ----

interface Token {
  t: string;
  low: string;
  from: number;
  to: number;
  word: boolean;
}

/** Words (letters and digits, with a dash, dot, slash or apostrophe inside) and single marks, each with its place. */
function tokens(text: string): Token[] {
  const out: Token[] = [];
  const scan = /[\p{L}\p{N}]+(?:[-./'’·][\p{L}\p{N}]+)*|[^\s\p{L}\p{N}]/gu;
  for (let match = scan.exec(text); match; match = scan.exec(text)) {
    const t = match[0];
    out.push({ t, low: t.toLowerCase(), from: match.index, to: match.index + t.length, word: /[\p{L}\p{N}]/u.test(t) });
  }
  return out;
}

/** A word without its plural ending: screws, boxes, supplies. */
export function singularOf(word: string): string {
  const low = word.toLowerCase();
  if (low.endsWith('ies') && low.length > 4) return `${low.slice(0, -3)}y`;
  if (/(?:x|ch|sh|ss)es$/.test(low)) return low.slice(0, -2);
  if (low.endsWith('s') && !/(?:ss|us|is)$/.test(low) && low.length > 3) return low.slice(0, -1);
  return low;
}

const nameWords = (name: string): string[] =>
  tokens(name)
    .filter((token) => token.word)
    .map((token) => singularOf(token.low));
const headOf = (name: string): string => nameWords(name).pop() ?? '';

/** The key a part number is compared by: letters and digits only, upper case. */
export function tokenKey(text: string): string {
  return text.normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// ---- steps ----

/**
 * Where a step starts.
 *   step.list   an entry of a numbered list, at the list's own level
 *   step.typed  a paragraph that starts "1.", "2)", "Step 3:", "Step 4 -" or "4.2 " and a capital
 * `skip` is how many characters the number takes; `label` is the number as written ('' for a
 * list entry of a Word file, which carries no number in its text).
 */
export function findStepStart(block: Block): { label: string; rule: 'step.list' | 'step.typed'; skip: number } | null {
  if (block.kind === 'item') return block.ordered && block.depth === 0 ? { label: block.label ?? '', rule: 'step.list', skip: 0 } : null;
  if (block.kind !== 'para') return null;
  const stepWord = /^step\s+(\d+[a-z]?)\s*(?:[:.)]|\s[-–—])\s*/i.exec(block.text);
  if (stepWord) return { label: stepWord[1] ?? '', rule: 'step.typed', skip: stepWord[0].length };
  const plain = /^(\d{1,3})[.)]\s+(?=\S)/.exec(block.text);
  if (plain) return { label: String(Number(plain[1])), rule: 'step.typed', skip: plain[0].length };
  // "4.2 Fit the fan": a capitalised word must follow, so that "0.6 Nm is the torque" starts nothing.
  const dotted = /^([1-9]\d?\.\d{1,2})\s+(?=\p{Lu}\p{Ll}{2,})/u.exec(block.text);
  if (dotted) return { label: dotted[1] ?? '', rule: 'step.typed', skip: dotted[0].length };
  return null;
}

/** A typed sub-step: "a)", "(b)", "ii." at the start of a line. It joins the step above. */
export function findSubStep(text: string): { skip: number } | null {
  const match = /^\(?([a-h]|i{1,3}|iv|v|vi{0,3}|ix|x)[.)]\s+(?=\S)/i.exec(text);
  return match ? { skip: match[0].length } : null;
}

// ---- facts ----

/**
 * A check: a sentence that begins Check, Verify, Make sure, Ensure, Confirm that or Inspect. After
 * "Check:" what follows is the check; otherwise the sentence is, as written. Rule check.word.
 */
export function findCheck(text: string): { text: string; at: number; label: boolean } | null {
  const labelled = /^\s*(?:check|checks|verify|inspect)\s*:\s*(?=\S)/i.exec(text);
  if (labelled) return { text: text.slice(labelled[0].length).trim(), at: labelled[0].length, label: true };
  const low = text.trimStart().toLowerCase();
  const begins = CHECK_WORDS.some((words) => low.startsWith(`${words} `));
  return begins ? { text: text.trim(), at: text.length - text.trimStart().length, label: false } : null;
}

/**
 * Every torque of a sentence, read by itself: a number and a unit (rule torque.value-unit), or the reason one was refused. A bare number is never a
 * torque here. `before` is what stands in front of the sentence in its step: a sentence that starts with a value straight after a number is half of
 * something. (What the other sentences of a step do to its torques is judged for the whole step: see readProcedure.)
 */
export function findTorques(text: string, before = ''): ReturnType<typeof parseTorqueSentence> {
  return parseTorqueSentence(text, before).filter((read) => read.ok || read.code !== 'TORQUE_NO_UNIT');
}

const TOOL_NOUN = `(?:${TOOL_NOUNS.join('|')})s?`;
const LONE_TOOL = /^(?:key|bit|mat|socket|driver|drivers|keys|bits|mats|sockets)$/i;

/**
 * Tools named in a sentence.
 *   tool.noun  "use the ...", "using a ...", "with a ..." and up to six words that end in
 *              screwdriver, driver, wrench, spanner, key, bit, pliers, cutters, tweezers, strap,
 *              mat or socket
 *   tool.mark  PH0 to PH3, PZ1 to PZ3, T5 to T40, "Phillips #1", "2.5 mm hex key"
 * Deliberately not: the size of the tool worked out from the screw; "with a bit of force";
 * "with the two processor sockets side by side" (after "with", a tool is "a" tool: "with the ..."
 * is something already there).
 */
export function findTools(text: string): Found<string>[] {
  const found: Found<string>[] = [];
  const noun = new RegExp(`\\b(?:(?:use|using)\\s+(?:an?|the|your)|with\\s+an?)\\s+((?:[\\p{L}\\p{N}#.-]+\\s+){0,5}?${TOOL_NOUN})(?![\\p{L}\\p{N}-])(?!\\s+of\\b)`, 'giu');
  for (let match = noun.exec(text); match; match = noun.exec(text)) {
    let phrase = match[1] ?? '';
    const from = match.index + match[0].length - phrase.length;
    // "a 7 mm socket wrench": the name runs on while the next word is a tool word too.
    const more = new RegExp(`^(?:\\s+${TOOL_NOUN}(?![\\p{L}\\p{N}-]))+`, 'iu').exec(text.slice(from + phrase.length));
    if (more) {
      phrase += more[0];
      noun.lastIndex = from + phrase.length;
    }
    if (LONE_TOOL.test(phrase)) continue;
    found.push({ value: phrase, from, to: from + phrase.length, rule: 'tool.noun' });
  }
  const mark = /\b(?:PH[0-3]|PZ[1-3]|T(?:5|6|7|8|9|10|15|20|25|27|30|40)|Phillips\s+#[0-3]|\d+(?:\.\d+)?\s*mm\s+hex\s+key)(?![\p{L}\p{N}-])/gu;
  for (let match = mark.exec(text); match; match = mark.exec(text)) {
    const from = match.index;
    const to = from + match[0].length;
    if (found.some((other) => from < other.to && to > other.from)) continue;
    found.push({ value: match[0], from, to, rule: 'tool.mark' });
  }
  return found.sort((a, b) => a.from - b.from);
}

const CABLE_WORD = `(?:${CABLE_WORDS.join('|')})`;

function tidyLabel(text: string): string {
  return text
    .trim()
    .replace(/^(?:the\s+)?(?:connector|socket|port|plug|header)\s+(?:marked|labelled|labeled)\s+/i, '')
    .replace(/^(?:marked|labelled|labeled)\s+/i, '')
    .replace(/^["“'‘](.*)["”'’]$/, '$1')
    .trim();
}
const tidyPart = (text: string): string => text.trim().replace(/^(?:the|a|an)\s+/i, '');

export interface CableFound {
  /** The cable's own name ("drive data cable"). */
  name: Found<string>;
  fromLabel?: Found<string>;
  fromPart?: Found<string>;
  toLabel?: Found<string>;
  toPart?: Found<string>;
  /** The whole stretch the sentence gave to this rule. */
  from: number;
  to: number;
  /** Two cables in one sentence: nothing but the flag is read. */
  two: boolean;
}

/**
 * The two ends of a cable.
 *   cable.from-to  "Connect X from A on P to B on Q"   (A, B: what is printed; P, Q: the parts)
 *   cable.between  "Connect X between A and B"
 *   cable.into     "Plug X into B on Q"
 * X must end in cable, cord, wire, lead or harness. Deliberately not: the route. Two cables in
 * one sentence are flagged and not read.
 */
export function findCable(text: string): CableFound | null {
  const verb = '\\b(?:connect|plug|run|route|fit|attach)\\s+';
  const name = `(?<x>(?:(?:the|a|an|its|your|both|two)\\s+)?(?:[\\p{L}\\p{N}-]+\\s+){0,7}?${CABLE_WORD}s?)`;
  const part = '[^,.;()]+?';
  const forms: [string, RegExp][] = [
    ['cable.from-to', new RegExp(`${verb}${name}\\s+from\\s+(?<a>.+)\\s+on\\s+(?<p>${part})\\s+to\\s+(?<b>.+)\\s+on\\s+(?<q>${part})\\s*[.]?\\s*$`, 'diu')],
    ['cable.from-to', new RegExp(`${verb}${name}\\s+from\\s+(?<a>.+?)\\s+to\\s+(?<b>.+?)\\s*[.]?\\s*$`, 'diu')],
    ['cable.between', new RegExp(`${verb}${name}\\s+between\\s+(?<a>.+?)\\s+and\\s+(?<b>.+?)\\s*[.]?\\s*$`, 'diu')],
    ['cable.into', new RegExp(`${verb}${name}\\s+into\\s+(?<b>.+?)(?:\\s+on\\s+(?<q>${part}))?\\s*[.]?\\s*$`, 'diu')],
  ];
  for (const [rule, form] of forms) {
    const match = form.exec(text);
    const spans = match?.indices?.groups;
    if (!match || !spans) continue;
    /** One named group, tidied, with the characters its tidy value stands at. */
    const found = (group: string, tidy: (value: string) => string): Found<string> | undefined => {
      const at = spans[group];
      const raw = match.groups?.[group];
      if (!at || raw === undefined) return undefined;
      const value = tidy(raw);
      if (value === '') return undefined;
      const inside = raw.indexOf(value);
      return inside >= 0 ? { value, from: at[0] + inside, to: at[0] + inside + value.length, rule } : { value, from: at[0], to: at[1], rule };
    };
    const x = found('x', tidyPart);
    if (!x) continue;
    const whole: [number, number] = [match.index, match.index + match[0].length];
    // "the fan cable and the data cable", "both cables": two cables in one sentence.
    const rawName = match.groups?.x ?? '';
    // A second cable inside what was taken for the ends of the first: "... to FAN IN on the fan wall and the power cable from PWR ...",
    // "..., then the data cable to DATA 1". ("... and tidy it away from the fans" has no second cable in it.)
    const ends = ['a', 'b', 'p', 'q'].map((group) => match.groups?.[group] ?? '').join(' | ');
    const more = `(?:[\\p{L}\\p{N}-]+\\s+){0,4}${CABLE_WORD}s?\\b`;
    const second =
      /(?<!\b(?:away|apart|far|free|clear|back))\sfrom\s/i.test(` ${ends} `) ||
      new RegExp(`(?:\\b(?:and|then|next|plus|also|while|with|followed\\s+by|as\\s+well\\s+as|together\\s+with|along\\s+with)|[&/])\\s*(?:(?:the|a|an|its|your|both|two)\\s+)?${more}`, 'iu').test(ends) ||
      // ", data cable to DATA 1", "; next the data cable to DATA 1": a second cable after a comma or a semicolon, whatever leads to it.
      new RegExp(`[,;]\\s*(?:(?:and|then|next|also)\\s+)?(?:(?:the|a|an|its|your|both|two)\\s+)?${more}`, 'iu').test(ends) ||
      // ", then the ribbon to LCD": a second thing that is led somewhere, whatever it is called.
      /[,;]\s*(?:and\s+)?then\s+(?:the|a|an|its|your)\s+(?:[\p{L}\p{N}-]+\s+){1,4}?(?:to|into|from)\s+\S/iu.test(ends);
    const two = second || new RegExp(`${CABLE_WORD}s\\s*$`, 'i').test(rawName) || new RegExp(`${CABLE_WORD}s?\\s+and\\s+`, 'i').test(rawName) || /^(?:both|two)\b/i.test(rawName);
    if (two) return { name: x, from: whole[0], to: whole[1], two: true };
    const out: CableFound = { name: x, from: whole[0], to: whole[1], two: false };
    const hasParts = match.groups?.p !== undefined || match.groups?.q !== undefined;
    const side = (group: string, labelKey: 'fromLabel' | 'toLabel', partKey: 'fromPart' | 'toPart') => {
      const span = spans[group];
      const whole = match.groups?.[group];
      if (!span || whole === undefined) return;
      // An end stops where the sentence goes on with something else: at a semicolon, and at a comma that leads on to another thing
      // to do ("... to FAN IN on the fan wall, then close the lid"). A comma inside what is printed on the socket stays
      // ("DATA 1, front edge, right-hand end").
      const stop = /\s*(?:;|,\s*(?:and\s+)?(?:then|next|finally|afterwards|after|before|while|until|so|making|ensuring|taking|keeping|close|fit|tighten|secure|route|push|press|check|make|ensure|tidy|clip|tie)(?![\p{L}\p{N}-]))/iu.exec(whole);
      const raw = stop ? whole.slice(0, stop.index) : whole;
      const at: [number, number] = [span[0], span[0] + raw.length];
      if (raw.trim() === '') return;
      // "A on P" inside one side (the "between" form, and "from ... to" with one part given).
      const inner = hasParts ? null : /^(.*)\s+on\s+([^,.;()]+)$/i.exec(raw);
      if (inner) {
        const label = tidyLabel(inner[1] ?? '');
        const where = tidyPart(inner[2] ?? '');
        if (label !== '') out[labelKey] = { value: label, from: at[0], to: at[0] + (inner[1] ?? '').length, rule };
        if (where !== '') out[partKey] = { value: where, from: at[1] - (inner[2] ?? '').length, to: at[1], rule };
        return;
      }
      const tidied = tidyLabel(raw);
      const inside = raw.indexOf(tidied);
      const label: Found<string> | undefined = tidied === '' ? undefined : inside >= 0 ? { value: tidied, from: at[0] + inside, to: at[0] + inside + tidied.length, rule } : { value: tidied, from: at[0], to: at[1], rule };
      if (!label) return;
      // With no "on", a side that reads like a marking is the label; anything else is the part.
      const marking = /^["“'‘]/.test(raw.trim()) || /\d/.test(label.value) || /^[A-Z][A-Z0-9 ]+\b/.test(label.value) || /\b(?:marked|labelled|labeled)\b/i.test(raw);
      if (marking || hasParts) out[labelKey] = label;
      else {
        const part = tidyPart(raw);
        const partAt = raw.indexOf(part);
        if (part !== '') out[partKey] = partAt >= 0 ? { value: part, from: at[0] + partAt, to: at[0] + partAt + part.length, rule } : { value: part, from: at[0], to: at[1], rule };
      }
    };
    side('a', 'fromLabel', 'fromPart');
    side('b', 'toLabel', 'toPart');
    const p = found('p', tidyPart);
    const q = found('q', tidyPart);
    if (p) out.fromPart = p;
    if (q) out.toPart = q;
    return out;
  }
  return null;
}

const SIDE_OF: Readonly<Record<string, Direction>> = wordTable({ front: 'front', rear: 'rear', back: 'rear', left: 'left', right: 'right', top: 'above', above: 'above', below: 'below', bottom: 'below' });
const FITTING = new Set<string>(FITTING_VERBS);

/**
 * The side a part comes in from: "from the front / rear / back / left / right / top", "from above
 * / below", in a sentence that has a fitting verb before it. Rule from.side.
 * Deliberately not: "from left to right", "from the front panel", "from the rear edge".
 */
export function findSide(text: string): Found<Direction> | null {
  const match = /\bfrom\s+(?:the\s+(front|rear|back|left|right|top|bottom)|(above|below))\b(?!\s+(?:edge|side|panel|end|corner|hand|to|cover|wall|bay|board)\b)(?!-)/i.exec(text);
  if (!match) return null;
  const before = tokens(text.slice(0, match.index));
  if (!before.some((token) => FITTING.has(token.low))) return null;
  const side = SIDE_OF[(match[1] ?? match[2] ?? '').toLowerCase()];
  return side ? { value: side, from: match.index, to: match.index + match[0].length, rule: 'from.side' } : null;
}

const isWordGroup = (group: string) => /^[A-Za-z]{5,}$/.test(group);

/** A token with the shape of a part number: upper case, a digit, six characters or more, groups joined by dashes, and no plain word of five letters or more among the groups (that is a CAD-style name). */
function shapedNumber(token: string): boolean {
  if (token.length < 6 || !/\d/.test(token) || !/^[A-Z0-9]+(?:-[A-Z0-9]+)+$/.test(token)) return false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(token) || /^\d+(?:-\d+)?$/.test(token)) return false;
  return !token.split('-').some(isWordGroup);
}

/**
 * Part numbers in a sentence. Rule part.number.
 *   - after P/N, PN, Part no., Part number, Part #  (the brackets round it belong to it)
 *   - alone in brackets, when it has the shape of a part number
 *   - any word that is a part number of the vocabulary (compared as letters and digits only)
 *   - any word with the shape of a part number: a digit, six characters or more, dash-joined groups
 * Deliberately not: a code inside a CAD-style name (CPU-SOCKET-LGA4677), a size (M3X8), a date.
 */
export function findPartNumbers(text: string, vocabulary?: Vocabulary): Found<string>[] {
  const found: Found<string>[] = [];
  const taken = (from: number, to: number) => found.some((other) => from < other.to && to > other.from);
  const labelled = /(\(\s*)?(?<![\p{L}\p{N}])(?:P\/N|PN|Part\s+(?:no\.?|number|#))\s*[:#]?\s*([A-Za-z0-9][A-Za-z0-9._/-]*[A-Za-z0-9])(\s*\))?/giu;
  for (let match = labelled.exec(text); match; match = labelled.exec(text)) {
    const open = match[1] ?? '';
    const close = match[3] ?? '';
    const both = open !== '' && close !== '';
    const from = match.index + (both ? 0 : open.length);
    const to = match.index + match[0].length - (both ? 0 : close.length);
    found.push({ value: match[2] ?? '', from, to, rule: 'part.number' });
  }
  const bracket = /\(\s*([A-Z0-9]+(?:-[A-Z0-9]+)+)\s*\)/g;
  for (let match = bracket.exec(text); match; match = bracket.exec(text)) {
    if (!shapedNumber(match[1] ?? '') || taken(match.index, match.index + match[0].length)) continue;
    found.push({ value: match[1] ?? '', from: match.index, to: match.index + match[0].length, rule: 'part.number' });
  }
  const known = new Set(vocabulary?.pnKeys ?? []);
  const word = /(?<![\p{L}\p{N}-])[\p{L}\p{N}]+(?:[-./][\p{L}\p{N}]+)*(?![\p{L}\p{N}-])/gu;
  for (let match = word.exec(text); match; match = word.exec(text)) {
    const token = match[0];
    const from = match.index;
    const to = from + token.length;
    if (taken(from, to)) continue;
    const key = tokenKey(token);
    if ((key.length >= 5 && /\d/.test(key) && known.has(key)) || shapedNumber(token)) found.push({ value: token, from, to, rule: 'part.number' });
  }
  return found.sort((a, b) => a.from - b.from);
}

/** A part named in a sentence. */
export interface Mention {
  /** The name as written, without "the" and without the count: "memory modules". */
  name: Found<string>;
  /** part.count only: the count, or the reason it was refused. */
  qty?: Found<number>;
  refused?: { code: string; seen: string; from: number; to: number };
  /** The word in front of the name: "each", "every", "the", "its" ... or null. */
  det: string | null;
  rule: 'part.count' | 'part.verb';
}

const DETS = new Set<string>(DETERMINERS);
const ADVERB = new Set<string>(ADVERBS);
const ENDS = new Set<string>(PHRASE_ENDS);
const PRON = new Set<string>(PRONOUNS);
const NOT_PARTS = new Set<string>(NON_PART_NOUNS);
const MEASURES = new Set<string>([...MEASURE_UNITS, 'nm', 'n·m', 'n.m', 'cnm', 'in-lb', 'ft-lb', 'v', 'w', 'a', 'gb', 'tb', 'mb', 'hz', '%', '°', 'degrees', 'degree']);
const CLAUSE_STARTS = new Set<string>(['and', 'then', 'now', 'next', 'first', 'finally', 'second', 'third', 'lastly']);

/** A number in words above twenty: "thirty", "twenty-one". Seen as a count, never read as one. */
const TENS_WORD = /^(?:(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)-(?:one|two|three|four|five|six|seven|eight|nine)|thirty|forty|fifty|sixty|seventy|eighty|ninety)$/;
/** The second word of "twenty one" and "forty two". */
const UNIT_WORD = /^(?:one|two|three|four|five|six|seven|eight|nine)$/;
/** Words that multiply the count in front of them, or are a count by themselves: "one hundred", "two dozen", "a dozen". Seen as a count, never read as one. */
const BIG_WORD = /^(?:hundreds?|thousands?|millions?|dozens?|score|gross)$/;

/**
 * A count at token `i`: digits or a number word ("nine", "both", "a pair of"), perhaps "(9)" after it, perhaps "x".
 * A count this reader does not carry is refused whole and never read as its first word: "twenty one",
 * "forty two", "one hundred", "two dozen", "one hundred and twenty", and digits with a space in them ("1 000").
 */
function readCount(toks: readonly Token[], i: number): { n: number | null; refused?: string; from: number; to: number; next: number } | null {
  const token = toks[i];
  if (!token) return null;
  let n: number | undefined;
  let next = i + 1;
  /** The count runs on over number words ("one hundred and twenty", "two dozen"): where it ends. */
  const runOn = (from: number): number => {
    let k = from;
    for (;;) {
      const low = toks[k]?.low ?? '';
      const isNumber = BIG_WORD.test(low) || TENS_WORD.test(low) || UNIT_WORD.test(low) || (low !== 'a pair' && low !== 'both' && NUMBER_WORDS[low] !== undefined);
      const isAnd = low === 'and' && (BIG_WORD.test(toks[k - 1]?.low ?? '') || k === from) && (TENS_WORD.test(toks[k + 1]?.low ?? '') || UNIT_WORD.test(toks[k + 1]?.low ?? '') || NUMBER_WORDS[toks[k + 1]?.low ?? ''] !== undefined);
      if (!isNumber && !isAnd) return k;
      k += 1;
    }
  };
  const unreadable = (end: number): { n: null; refused: string; from: number; to: number; next: number } => ({ n: null, refused: 'QTY_UNREADABLE', from: token.from, to: (toks[end - 1] ?? token).to, next: end });
  if (/^\d{1,4}$/.test(token.t)) n = Number(token.t);
  else if (token.low === 'a' && toks[i + 1]?.low === 'pair' && toks[i + 2]?.low === 'of') {
    n = 2;
    next = i + 3;
  } else if (token.low !== 'a pair' && NUMBER_WORDS[token.low] !== undefined) n = NUMBER_WORDS[token.low];
  // "twenty-one", "thirty", "forty two", "a hundred": a number in words this reader does not carry. It is a count all the same, and is asked about.
  else if (TENS_WORD.test(token.low) || BIG_WORD.test(token.low)) return unreadable(runOn(next));
  if (n === undefined) return null;
  let to = (toks[next - 1] ?? token).to;
  let refused: string | undefined;
  const second = toks[next];
  // "twenty one", "one hundred", "two dozen", "3 dozen": more number words after the count make one number this reader does not carry.
  if (second && (BIG_WORD.test(second.low) || (!/^\d/.test(token.t) && UNIT_WORD.test(second.low)))) return unreadable(runOn(next));
  // "1 000 screws": digits, a space and three more digits are one number or two. ("2 120 mm fans" is two fans of 120 mm.)
  if (/^\d/.test(token.t) && second && /^\d{3}$/.test(second.t) && !MEASURES.has(toks[next + 1]?.low ?? '')) {
    return { n: null, refused: 'QTY_UNCLEAR', from: token.from, to: second.to, next: next + 1 };
  }
  // "0 screws" is no parts at all: asked about, never offered as a number to choose.
  if (n === 0) refused = 'QTY_ZERO';
  // "nine (9)": both must say the same.
  if (toks[next]?.t === '(' && /^\d{1,4}$/.test(toks[next + 1]?.t ?? '') && toks[next + 2]?.t === ')') {
    if (Number(toks[next + 1]?.t) !== n) refused = 'QTY_TWO_VALUES';
    else if (n === 0) refused = 'QTY_ZERO';
    to = (toks[next + 2] ?? token).to;
    next += 3;
  }
  if (/^(?:x|×|\*|by|times)$/.test(toks[next]?.low ?? '')) {
    // "2 x 4 screws", "2 X 4", "2 × 4", "2 * 4", "2 by 4", "2 times 4": a count times a count is two of something or eight of it. A
    // number in words on either side is the same doubt ("two x 4 screws", "2 x four screws").
    // ("2 x 120 mm fans" and "4 x M3 screws" are a count and a size.)
    const times = toks[next + 1];
    const isCount = times !== undefined && (/^\d{1,4}$/.test(times.t) || (times.low !== 'both' && NUMBER_WORDS[times.low] !== undefined));
    if (!refused && isCount && times && !MEASURES.has(toks[next + 2]?.low ?? '')) {
      return { n: null, refused: 'QTY_UNCLEAR', from: token.from, to: times.to, next: next + 2 };
    }
    // ("4 x M3 screws": the "x" belongs to the count. "3 times" and "2 by hand" are words of the sentence.)
    if (toks[next]?.low === 'x' || toks[next]?.t === '×') next += 1;
  }
  return { n: refused ? null : n, ...(refused ? { refused } : {}), from: token.from, to, next };
}

/** The noun phrase that starts at token `i`: up to six words, ending before a joining word, a mark, or an adverb. */
function readPhrase(toks: readonly Token[], i: number): { words: Token[]; next: number } {
  const words: Token[] = [];
  let k = i;
  for (; k < toks.length && words.length < 6; k += 1) {
    const token = toks[k];
    if (!token) break;
    if (!token.word) break;
    if (ENDS.has(token.low) || DETS.has(token.low) || CLAUSE_STARTS.has(token.low)) break;
    if (ADVERB.has(token.low)) break; // firmly, gently, loosely
    // "x" between sizes belongs to the name: "M3 x 4 mm screws".
    words.push(token);
  }
  return { words, next: k };
}

/**
 * Every part a sentence fits.
 *
 *   part.count  a count (digits, one to twenty, both, a pair of) and a noun phrase, as the object
 *               of a fitting verb or after "with" / "using": "Push in the 16 memory modules",
 *               "Seat both processors", "Secure with nine (9) M3 x 4 mm screws", "4 x M3 screws".
 *               "nine (8)" is refused (QTY_TWO_VALUES). Also "screws (qty 9)" anywhere.
 *   part.verb   the noun phrase straight after a fitting verb that starts a clause: install, fit,
 *               insert, seat, mount, attach, place, put, lower, slide, push, connect, plug, close,
 *               apply, secure with, fasten with. It ends at the first of onto, into, on, over, to,
 *               from, with, until, a comma, "and" (and at any other joining word).
 *
 * Deliberately not: a count of minutes, seconds, turns, clicks, corners, sides, people, hands,
 * posts, holes, slots, latches, pins, or of a length or a weight; a count that is not the object
 * of a fitting verb ("The two blocks of memory slots run from front to rear"); "it" and "them".
 */
export function findMentions(text: string): Mention[] {
  const toks = tokens(text);
  const out: Mention[] = [];
  const phraseAt = (start: number): { det: string | null; count: ReturnType<typeof readCount>; words: Token[]; next: number } => {
    let k = start;
    let det: string | null = null;
    while (toks[k] && (DETS.has(toks[k]?.low ?? '') || toks[k]?.low === 'of') && !(toks[k]?.low === 'a' && toks[k + 1]?.low === 'pair')) {
      det = toks[k]?.low ?? null;
      k += 1;
    }
    const count = readCount(toks, k);
    if (count) k = count.next;
    const phrase = readPhrase(toks, k);
    return { det, count, words: phrase.words, next: phrase.next };
  };
  const push = (at: ReturnType<typeof phraseAt>, counted: 'must' | 'may') => {
    const first = at.words[0];
    const last = at.words[at.words.length - 1];
    if (!first || !last) return;
    const head = singularOf(last.low);
    if (NOT_PARTS.has(head) || MEASURES.has(first.low) || MEASURES.has(last.low)) return;
    if (at.words.length === 1 && PRON.has(first.low)) return;
    if (!/\p{L}/u.test(last.t)) return;
    const name: Found<string> = { value: text.slice(first.from, last.to), from: first.from, to: last.to, rule: at.count ? 'part.count' : 'part.verb' };
    if (at.count) {
      if (at.count.n !== null) out.push({ name, qty: { value: at.count.n, from: at.count.from, to: at.count.to, rule: 'part.count' }, det: at.det, rule: 'part.count' });
      else out.push({ name, refused: { code: at.count.refused ?? 'QTY_UNREADABLE', seen: text.slice(at.count.from, at.count.to), from: at.count.from, to: at.count.to }, det: at.det, rule: 'part.count' });
    } else if (counted === 'may') out.push({ name, det: at.det, rule: 'part.verb' });
  };

  for (let i = 0; i < toks.length; i += 1) {
    const token = toks[i];
    if (!token?.word) continue;
    const before = toks[i - 1];
    const startsClause = !before || !before.word || CLAUSE_STARTS.has(before.low);
    const withForm = (token.low === 'secure' || token.low === 'fasten') && toks[i + 1]?.low === 'with';
    if (startsClause && (FITTING.has(token.low) || withForm)) {
      let k = withForm ? i + 2 : i + 1;
      // "push in the ...", "plug in its ...": the small word belongs to the verb.
      const particle = toks[k];
      const afterParticle = toks[k + 1];
      if (!withForm && particle && VERB_PARTICLES.includes(particle.low) && afterParticle && (DETS.has(afterParticle.low) || readCount(toks, k + 1) !== null)) k += 1;
      const at = phraseAt(k);
      if (at.words.length > 0) {
        push(at, 'may');
        i = at.next - 1;
      }
      continue;
    }
    if ((token.low === 'with' || token.low === 'using') && !(toks[i - 1]?.low === 'secure' || toks[i - 1]?.low === 'fasten')) {
      const at = phraseAt(i + 1);
      if (at.count && at.words.length > 0) {
        push(at, 'must');
        i = at.next - 1;
      }
    }
  }

  // "screws (qty 9)"
  const marked = /((?:[\p{L}\p{N}-]+\s+){0,5}[\p{L}-]+)\s*\(\s*(?:qty|quantity)\.?\s*:?\s*(\d{1,4})\s*\)/giu;
  for (let match = marked.exec(text); match; match = marked.exec(text)) {
    const phrase = tokens(match[1] ?? '');
    let start = 0;
    phrase.forEach((token, index) => {
      if (ENDS.has(token.low) || DETS.has(token.low) || FITTING.has(token.low) || !token.word) start = index + 1;
    });
    const first = phrase[start];
    const last = phrase[phrase.length - 1];
    if (!first || !last || NOT_PARTS.has(singularOf(last.low))) continue;
    const from = match.index + first.from;
    const to = match.index + last.to;
    const digits = match[2] ?? '';
    const qtyFrom = match.index + match[0].lastIndexOf(digits);
    const qty: Found<number> = { value: Number(digits), from: qtyFrom, to: qtyFrom + digits.length, rule: 'part.count' };
    // The part may already have been named by its verb ("fit the lid screws (qty 16)"): it takes the count.
    const named = out.find((other) => from < other.name.to && to > other.name.from);
    if (named) {
      if (!named.qty && !named.refused) {
        named.qty = qty;
        named.rule = 'part.count';
        named.name = { ...named.name, rule: 'part.count' };
      }
      continue;
    }
    out.push({ name: { value: text.slice(from, to), from, to, rule: 'part.count' }, qty, det: null, rule: 'part.count' });
  }
  return out.sort((a, b) => a.name.from - b.name.from);
}

/** The counted parts of a sentence (rule part.count). */
export const findCounts = (text: string): Mention[] => findMentions(text).filter((mention) => mention.rule === 'part.count');
/** The parts named straight after a fitting verb (rule part.verb). */
export const findFitted = (text: string): Mention[] => findMentions(text).filter((mention) => mention.rule === 'part.verb');

const PLACES = new Set<string>(PLACE_WORDS);

/**
 * Places: the noun phrase after on, onto, into, over, to, from, under, between. A place makes no
 * row ("onto its nine posts", "on both processors"). Rule part.place. `word` is the joining word.
 */
export function findPlaces(text: string): (Found<string> & { word: string })[] {
  const toks = tokens(text);
  const out: (Found<string> & { word: string })[] = [];
  for (let i = 0; i < toks.length; i += 1) {
    const token = toks[i];
    if (!token || !PLACES.has(token.low)) continue;
    let k = i + 1;
    while (toks[k] && DETS.has(toks[k]?.low ?? '')) k += 1;
    const count = readCount(toks, k);
    if (count) k = count.next;
    const phrase = readPhrase(toks, k);
    const first = toks[i + 1];
    const last = phrase.words[phrase.words.length - 1];
    if (!first || !last) continue;
    out.push({ value: text.slice(first.from, last.to), from: first.from, to: last.to, rule: 'part.place', word: token.low });
    i = phrase.next - 1;
  }
  return out;
}

/** True when a sentence gives a tightening order in words: order, sequence, pattern, diagonal, criss-cross, star, clockwise. Rule order.word. */
export function findOrderWords(text: string): boolean {
  const low = text.toLowerCase();
  return ORDER_WORDS.some((word) => new RegExp(`(?<![\\p{L}-])${word}(?![\\p{L}])`, 'u').test(low));
}

/** A sentence that points at other steps: "repeat steps 3 to 5", "repeat for the second processor", "see step 4", "as in step 2". Rule step.refers. Never expanded. */
export function findRefers(text: string): Found<string> | null {
  const match = /\brepeat\s+(?:steps?\b|for\b|this\b|these\b|the\s+(?:above|same|previous)\b)[^.;]*|\b(?:see|as\s+in|as\s+for|same\s+as\s+in|same\s+as|refer\s+to)\s+steps?\s+\d+[a-z]?(?:\s*(?:to|-|–|and)\s*\d+[a-z]?)?/i.exec(text);
  return match ? { value: match[0].trim(), from: match.index, to: match.index + match[0].length, rule: 'step.refers' } : null;
}

/** A condition: "if fitted", "if your unit has ...", "model B only". Rule step.condition. Kept as written; no branch is made. */
export function findCondition(text: string): Found<string> | null {
  const match = /\b(?:if|where|when)\s+(?:fitted|present|equipped|installed|supplied|applicable)\b|\bif\s+(?:your|the)\s+(?:unit|model|system|machine|server|kit|version)\s+(?:has|have|is|includes)\b[^.;,]*|\b(?:model|version|variant|option)\s+[\p{L}\p{N}-]+\s+only\b/iu.exec(text);
  return match ? { value: match[0].trim(), from: match.index, to: match.index + match[0].length, rule: 'step.condition' } : null;
}

/** "Title: 4U server" as a whole paragraph or heading: the name of the guide, said outright (meta.title-line). Null for anything else. */
export function findTitleLine(text: string): string | null {
  const match = /^title\s*:\s*(\S.*)$/i.exec(text.trim());
  return match ? (match[1] ?? '').trim() : null;
}

/** "Estimated time: 50 minutes" (meta.time) and "People: 2" (meta.people), as a whole paragraph. */
export function findMeta(text: string): { field: 'minutes' | 'people'; value: number; rule: string } | null {
  const time = /^(?:estimated\s+|approx(?:imate|\.)?\s+|total\s+)?time(?:\s+needed|\s+required)?\s*:\s*(?:about\s+|approx\.?\s+)?(\d{1,4})\s*(minutes?|mins?|hours?|hrs?|h)\b\.?$/i.exec(text.trim());
  if (time) return { field: 'minutes', value: Number(time[1]) * (/^h/i.test(time[2] ?? '') ? 60 : 1), rule: 'meta.time' };
  const people = /^(?:people|persons|people\s+needed|number\s+of\s+people)\s*:\s*(\d{1,2})\b\.?$/i.exec(text.trim());
  if (people) return { field: 'people', value: Number(people[1]), rule: 'meta.people' };
  return null;
}

/**
 * True when a text reads as English: enough of its words are among the commonest English ones. Short texts pass. So does a
 * procedure in short style that leaves the small words out ("Fit fan tray. Secure 4x M3 screws. Tighten 0.6 Nm."): one word in
 * ten of it is a verb of an instruction or a fastener noun that the torque reader knows.
 */
export function looksEnglish(text: string): boolean {
  const words = text.toLowerCase().match(/[\p{L}']+/gu) ?? [];
  if (words.length < 40) return true;
  const common = new Set(['the', 'and', 'to', 'of', 'in', 'a', 'is', 'on', 'it', 'with', 'for', 'into', 'until', 'each', 'all', 'not', 'do', 'from', 'both', 'its']);
  return words.filter((word) => common.has(word)).length >= words.length * 0.08 || words.filter((word) => instructionWord(word)).length >= words.length * 0.1;
}

// ---- the reader ----

interface RowBuild {
  name?: Said<string>;
  pn?: Said<string>;
  qty?: Said<number>;
  from?: Said<Direction>;
  order?: Said<string>;
  cable?: NonNullable<IntakeLine['cable']>;
  at: Where;
  /** The paragraph and the order in it, for the key. */
  para: number;
  /** How the row came about. */
  rule: string;
  /** A row given by a table inside the step: taken as it is. */
  line?: IntakeLine;
  /** A count that could not be read ("nine (8)"): said once the row has its key. */
  refused?: { code: string; seen: string };
}

interface StepBuild {
  step: IntakeStep;
  rows: RowBuild[];
  /**
   * The sentences and lines of the step in order, each as the torque reader read it: the sentences of its words, and the lines
   * taken as a warning, a note or a check. The torques of the step are judged from all of them together, when the step is closed.
   * `at` gives the place of some characters of the piece, and `row` is the fastener its own sentence names.
   */
  pieces: { read: StepPiece; at: (from?: number, to?: number) => Where; row: RowBuild | null }[];
  /**
   * In a text that is not read as English: the sentences and lines of the step that name a torque unit. Nothing is read from
   * them, and the step is asked about once, with them ("could not be read").
   */
  unread: { text: string; at: Where }[];
  orderSentence: Said<string> | null;
  firstBlock: number;
}

const whereOf = (block: Block & { text: string }, from?: number, to?: number): Where => ({
  place: `paragraph ${block.n}`,
  para: block.n,
  ...(from !== undefined && to !== undefined ? { from, to } : {}),
  text: block.text,
});

const isFastenerName = (name: string | undefined): boolean => name !== undefined && FASTENER_WORDS.includes(headOf(name));

/** Rewrites the places and keys of what a sheet reader gave for a table inside a document. */
function tableIntake(intake: Intake, n: number): Intake {
  const text = JSON.stringify(intake, (key, value: unknown) => {
    if (value && typeof value === 'object' && 'place' in value && 'row' in value) {
      const where = value as Where;
      const { sheet: _sheet, ...rest } = where;
      return { ...rest, place: `paragraph ${n}, table row ${where.row}`, para: n };
    }
    return value;
  });
  return JSON.parse(text.replace(/"r:csv!/g, `"p:${n}!`).replace(/"s:csv!/g, `"s:p${n}!`)) as Intake;
}

/**
 * Reads the blocks of a document into an Intake.
 *
 * A step starts at an entry of a numbered list or at a paragraph with a typed step number. What
 * follows it, up to the next step or heading, belongs to it. The first sentence of a step is its
 * title and the rest are its details; warnings, cautions, notes and checks are lifted out; tools,
 * torques, cable ends and parts are found inside the sentences and stay in the words.
 *
 * Where a warning belongs: inside a step, to that step. Standing between two steps (the last
 * thing before the next step), to the step AFTER it, marked `placed: 'between'` so that the
 * author is asked. Before the first step, to step 1, marked `placed: 'first'`.
 */
export function readProcedure(blocks: readonly Block[], file: Intake['file'], options: ReadOptions = {}): Intake {
  const notes: IntakeNote[] = [];
  const intake: Intake = { v: 1, input: 'procedure', file, about: { tools: [] }, steps: [], lines: [], notes };
  const known = new Set(options.vocabulary?.pnKeys ?? []);
  /** The document's own parts table: item number to its row. */
  const listed = new Map<string, { pn?: string; name?: string }>();

  /** Where the words stood, for the sentences that say so: text that was pasted, a Word document, or another file. */
  const source: 'file' | 'text' | 'document' = file.type === 'text' ? 'text' : file.type === 'docx' ? 'document' : 'file';
  const allText = blocks.map((block) => (block.kind === 'table' ? '' : block.text)).join(' ');
  const english = looksEnglish(allText);
  if (!english) notes.push({ code: 'NOT_ENGLISH', level: 'info', message: NOTE_WORDS.notEnglish() });

  // Which blocks start a step.
  // The tools of the whole document: the entries of the first list under a heading "Tools".
  const toolsList = new Set<number>();
  let underTools = false;
  let toolsListId: number | null = null;
  blocks.forEach((block, index) => {
    if (block.kind === 'heading') {
      underTools = TOOLS_HEADINGS.includes(block.text.toLowerCase().replace(/[:\s]+$/, ''));
      toolsListId = null;
    } else if (block.kind === 'item' && underTools && (toolsListId === null || toolsListId === block.list)) {
      toolsListId = block.list;
      toolsList.add(index);
    } else underTools = false;
  });
  const starts = new Map<number, NonNullable<ReturnType<typeof findStepStart>>>();
  blocks.forEach((block, index) => {
    if (toolsList.has(index)) return;
    const start = findStepStart(block);
    if (start) starts.set(index, start);
  });
  let everyParagraph = false;
  if (starts.size === 0 && options.everyParagraph) {
    everyParagraph = true;
    blocks.forEach((block, index) => {
      if (block.kind === 'para' && !toolsList.has(index) && calloutAt(block.text, block.bold) === null && block.style === null && findMeta(block.text) === null) starts.set(index, { label: '', rule: 'step.typed', skip: 0 });
    });
  }

  const builds: StepBuild[] = [];
  let current: StepBuild | null = null;
  let pendingSection: Said<string> | null = null;
  let pendingCallouts: IntakeStep['callouts'] = [];
  /** The places of the warnings between two steps that were judged as lines of the step above them. */
  const judgedAbove = new Set<Where>();
  const unused: number[] = [];
  let sawHeading = false;

  /** Everything a sentence says, into the step. `text` is the block's text; the sentence is text[from..to]. */
  const readSentence = (build: StepBuild, block: Block & { text: string }, from: number, to: number): void => {
    const sentence = block.text.slice(from, to);
    const at = (a: number, b: number) => whereOf(block, from + a, from + b);
    const claimed: [number, number][] = [];
    const free = (a: number, b: number) => !claimed.some(([x, y]) => a < y && b > x);
    const claim = (a: number, b: number) => claimed.push([a, b]);
    const rowsHere: RowBuild[] = [];
    const addRow = (row: RowBuild): RowBuild => {
      build.rows.push(row);
      rowsHere.push(row);
      return row;
    };
    /** An earlier row of the step that this name means again, or null. */
    const again = (name: string, hasOwnFacts: boolean): RowBuild | null => {
      const words = nameWords(name);
      const head = words[words.length - 1] ?? '';
      for (let i = build.rows.length - 1; i >= 0; i -= 1) {
        const row = build.rows[i];
        if (!row?.name) continue;
        const rowWords = nameWords(row.name.value);
        if (rowWords.join(' ') === words.join(' ')) return row;
        if (!hasOwnFacts && rowWords[rowWords.length - 1] === head && words.every((word) => rowWords.includes(word))) return row;
      }
      return null;
    };

    // Torque. Each sentence is read by itself here (and a stop inside it ends a sentence for this reader also before a small letter);
    // what its step makes of the torques is judged when the step is closed, from all its sentences and lines together.
    const piecesHere: StepBuild['pieces'] = [];
    for (const sub of sentences(sentence, true)) {
      const read = readPiece(sub.text, 'sentence', build.pieces[build.pieces.length - 1]?.read ?? null);
      const entry: StepBuild['pieces'][number] = { read, at: (x, y) => (x === undefined || y === undefined ? at(sub.from, sub.to) : at(sub.from + x, sub.from + y)), row: null };
      build.pieces.push(entry);
      piecesHere.push(entry);
      // (Where a value or a torque unit stands, read or not, no other finder takes a count or a name.)
      for (const [x, y] of read.spans) claim(sub.from + x, sub.from + y);
    }

    // Tools.
    for (const tool of findTools(sentence)) {
      if (!free(tool.from, tool.to)) continue;
      claim(tool.from, tool.to);
      const low = tool.value.toLowerCase();
      const full = intake.about.tools.filter((entry) => entry.value.toLowerCase().includes(low));
      const value = full.length === 1 && full[0] ? full[0].value : tool.value;
      if (!build.step.tools.some((had) => had.value.toLowerCase() === value.toLowerCase())) build.step.tools.push({ value, at: at(tool.from, tool.to), rule: full.length === 1 ? 'tool.listed' : tool.rule });
    }

    // Part numbers that say they are one ("P/N ...", or alone in brackets) are set aside first, so that the cable pattern reads past them.
    const numbers = findPartNumbers(sentence, { pnKeys: [...known] });
    const marked = numbers.filter((number) => /^\(|^(?:P\/N|PN|Part)\b/i.test(sentence.slice(number.from, number.to)));
    let blanked = sentence;
    for (const number of marked) {
      blanked = blanked.slice(0, number.from) + ' '.repeat(number.to - number.from) + blanked.slice(number.to);
      claim(number.from, number.to);
    }

    // Cable ends.
    const cable = findCable(blanked);
    let cableRow: RowBuild | null = null;
    if (cable?.two) {
      build.step.flags.push({ value: 'two-cables', at: at(cable.from, cable.to), rule: 'cable.two' });
      claim(cable.from, cable.to);
    } else if (cable && free(cable.name.from, cable.name.to)) {
      const ends: NonNullable<IntakeLine['cable']> = {};
      for (const key of ['fromPart', 'fromLabel', 'toPart', 'toLabel'] as const) {
        const end = cable[key];
        if (end) ends[key] = { value: end.value, at: at(end.from, end.to), rule: end.rule };
      }
      const earlier = again(cable.name.value, true);
      if (earlier && !earlier.cable) {
        earlier.cable = ends;
        cableRow = earlier;
        rowsHere.push(earlier);
      } else {
        cableRow = addRow({ name: { value: cable.name.value, at: at(cable.name.from, cable.name.to), rule: 'part.verb' }, cable: ends, at: at(cable.from, cable.to), para: block.n, rule: cable.name.rule });
      }
      claim(cable.from, cable.to);
    }

    // The side a part comes in from.
    const side = findSide(blanked);
    if (side && free(side.from, side.to)) claim(side.from, side.to);

    // The other part numbers (known to the vocabulary, or shaped like one) that no rule above has taken: they too are not part of a name.
    const loose = numbers.filter((number) => !marked.includes(number) && free(number.from, number.to));
    for (const number of loose) {
      blanked = blanked.slice(0, number.from) + ' '.repeat(number.to - number.from) + blanked.slice(number.to);
      claim(number.from, number.to);
    }
    const usable = [...marked, ...loose].sort((a, b) => a.from - b.from);

    // Parts: counted, or named straight after a fitting verb.
    const mentions: { mention: Mention; row: RowBuild | null }[] = [];
    {
      for (const mention of findMentions(blanked)) {
        if (!free(mention.name.from, mention.name.to)) continue;
        claim(mention.name.from, mention.name.to);
        if (mention.qty) claim(mention.qty.from, mention.qty.to);
        if (mention.refused) claim(mention.refused.from, mention.refused.to);
        const hasOwnFacts = mention.qty !== undefined || mention.refused !== undefined;
        const earlier = again(mention.name.value, hasOwnFacts);
        if (earlier && !(hasOwnFacts && earlier.qty)) {
          // The same part again ("the board", "each module"): no new row. A count it did not have yet is kept.
          if (mention.qty && !earlier.qty) earlier.qty = { value: mention.qty.value, at: at(mention.qty.from, mention.qty.to), rule: mention.qty.rule };
          mentions.push({ mention, row: earlier });
          continue;
        }
        const row = addRow({ name: { value: mention.name.value, at: at(mention.name.from, mention.name.to), rule: mention.rule }, at: at(mention.name.from, mention.name.to), para: block.n, rule: mention.rule });
        if (mention.qty) row.qty = { value: mention.qty.value, at: at(mention.qty.from, mention.qty.to), rule: mention.qty.rule };
        mentions.push({ mention, row });
        // The refusal is noted once the row has its key (see closeStep).
        if (mention.refused) row.refused = { code: mention.refused.code, seen: mention.refused.seen };
      }
    }

    // Part numbers: each goes to the part named just before it (or straight after it: "both PK8071305072902 processors"), or makes a row of its own.
    for (const number of usable) {
      const said: Said<string> = { value: number.value, at: at(number.from, number.to), rule: number.rule };
      const named = [...mentions.map((entry) => ({ start: entry.mention.name.from, end: entry.mention.name.to, row: entry.row })), ...(cable && cableRow ? [{ start: cable.name.from, end: cable.name.to, row: cableRow }] : [])].filter(
        (entry) => entry.row !== null,
      );
      const candidates = named.filter((entry) => entry.end <= number.from).sort((a, b) => b.end - a.end);
      const nearest = candidates[0];
      const gap = nearest ? sentence.slice(nearest.end, number.from) : '';
      const after = named.find((entry) => entry.start >= number.to && /^\s*$/.test(sentence.slice(number.to, entry.start)));
      const target = nearest && /^[\s(,:–-]*$/.test(gap) ? nearest.row : after ? after.row : nearest && candidates.length === 1 ? nearest.row : null;
      if (target && !target.pn) target.pn = said;
      else if (!target) {
        const item = [...listed.values()].find((row) => row.pn !== undefined && tokenKey(row.pn) === tokenKey(number.value));
        addRow({ pn: said, ...(item?.name ? { name: { value: item.name, at: said.at, rule: 'part.listed' } } : {}), at: said.at, para: block.n, rule: 'part.number' });
      }
    }

    // "item 7" of the document's own parts table.
    for (const match of blanked.matchAll(/\bitems?\s+(\d{1,3})\b/gi)) {
      const row = listed.get(match[1] ?? '');
      const a = match.index ?? 0;
      const b = a + match[0].length;
      if (!row || !free(a, b)) continue;
      claim(a, b);
      addRow({ ...(row.name ? { name: { value: row.name, at: at(a, b), rule: 'part.item' } } : {}), ...(row.pn ? { pn: { value: row.pn, at: at(a, b), rule: 'part.item' } } : {}), at: at(a, b), para: block.n, rule: 'part.item' });
    }

    if (side) {
      const target = [...mentions].reverse().find((entry) => entry.row !== null && entry.mention.name.to <= side.from)?.row ?? (rowsHere.length === 1 ? rowsHere[0] : null);
      if (target && !target.from) target.from = { value: side.value, at: at(side.from, side.to), rule: side.rule };
    }

    // A place straight after a part of this sentence: kept for a step whose part has no shape ("on both processors").
    if (!build.step.goesOn) {
      const lastMention = mentions[mentions.length - 1];
      for (const place of findPlaces(blanked)) {
        if (!['on', 'onto', 'over'].includes(place.word) || !free(place.from, place.to)) continue;
        if (!lastMention || place.from < lastMention.mention.name.to) continue;
        build.step.goesOn = { value: place.value.replace(/^(?:the|a|an|its|their|your)\s+/i, ''), at: at(place.from, place.to), rule: place.rule };
        claim(place.from, place.to);
        break;
      }
    }

    // Torques of this sentence belong to its fastener, when it names one.
    const fastenerHere = rowsHere.find((row) => isFastenerName(row.name?.value));
    for (const piece of piecesHere) if (fastenerHere) piece.row = fastenerHere;

    if (findOrderWords(sentence) && !build.orderSentence && !/^\s*(?:use|using)\b/i.test(sentence)) build.orderSentence = { value: sentence.trim(), at: at(0, sentence.length), rule: 'order.word' };
    const refers = findRefers(sentence);
    if (refers) build.step.flags.push({ value: 'refers', at: at(refers.from, refers.to), rule: refers.rule });
    const condition = findCondition(sentence);
    if (condition) build.step.flags.push({ value: 'condition', at: at(condition.from, condition.to), rule: condition.rule });
  };

  /** A stretch of a step: one block (or what is left of it after the step number). */
  /** A line of a step that is not read for torques: a warning, a caution, a note or a check. It is one of the pieces the torques of the step are judged from. */
  const addLine = (build: StepBuild, kind: PieceKind, text: string, where: Where): void => {
    if (english) build.pieces.push({ read: readPiece(text, kind), at: () => where, row: null });
    else if (namesTorqueUnit(text)) build.unread.push({ text, at: where });
  };
  /** In a text that is not read as English: the sentences of a stretch that name a torque unit are kept for the one question of their step. */
  const keepUnread = (build: StepBuild, block: Block & { text: string }, from: number, to: number): void => {
    for (const sub of sentences(block.text.slice(from, to), true)) if (namesTorqueUnit(sub.text)) build.unread.push({ text: sub.text, at: whereOf(block, from + sub.from, from + sub.to) });
  };

  const readStretch = (build: StepBuild, block: Block & { text: string; bold?: [number, number][] }, skip: number, isFirst: boolean): void => {
    const bold = block.bold ?? [];
    let offset = skip;
    for (const lineText of block.text.slice(skip).split('\n')) {
      const lineFrom = offset;
      offset += lineText.length + 1;
      if (lineText.trim() === '') continue;
      const sub = findSubStep(lineText.trimStart());
      const indent = lineText.length - lineText.trimStart().length + (sub ? sub.skip : 0);
      const bodyFrom = lineFrom + indent;
      const body = block.text.slice(bodyFrom, lineFrom + lineText.length);
      const shifted = bold.map(([a, b]): [number, number] => [a - bodyFrom, b - bodyFrom]);

      // A whole line that is a warning, caution or note.
      const firstLineOfStep = isFirst && lineFrom === skip;
      const wholeCallout = firstLineOfStep ? null : calloutAt(body, shifted);
      const styled = block.kind === 'para' && block.style !== null && lineFrom === skip ? block.style : null;
      if (wholeCallout || styled) {
        const level: Callout['level'] = wholeCallout ? wholeCallout.level : (styled ?? 'note');
        const text = wholeCallout ? wholeCallout.text : body.trim();
        build.step.callouts.push({ value: { level, text }, at: whereOf(block, bodyFrom, lineFrom + lineText.length), rule: wholeCallout ? wholeCallout.rule : 'callout.style' });
        addLine(build, 'note', text, whereOf(block, bodyFrom, lineFrom + lineText.length));
        continue;
      }
      const parts = sentences(body);
      for (let s = 0; s < parts.length; s += 1) {
        const part = parts[s];
        if (!part) continue;
        const absFrom = bodyFrom + part.from;
        const absTo = bodyFrom + part.to;
        const lineEnd = bodyFrom + body.trimEnd().length;
        const isTitleSentence = isFirst && !build.step.title && s === 0 && lineFrom === skip;
        // A warning that starts in the middle of a line runs to the end of that line.
        const callout = isTitleSentence ? null : calloutAt(part.text, shifted.map(([a, b]): [number, number] => [a - part.from, b - part.from]));
        if (callout) {
          build.step.callouts.push({ value: { level: callout.level, text: block.text.slice(absFrom + callout.at, lineEnd).trim() }, at: whereOf(block, absFrom, lineEnd), rule: callout.rule });
          addLine(build, 'note', block.text.slice(absFrom + callout.at, lineEnd).trim(), whereOf(block, absFrom, lineEnd));
          break;
        }
        const check = isTitleSentence ? null : findCheck(part.text);
        if (check) {
          if (check.label) {
            build.step.checks.push({ value: block.text.slice(absFrom + check.at, lineEnd).trim(), at: whereOf(block, absFrom, lineEnd), rule: 'check.word' });
            addLine(build, 'check', block.text.slice(absFrom + check.at, lineEnd).trim(), whereOf(block, absFrom, lineEnd));
            break;
          }
          build.step.checks.push({ value: check.text, at: whereOf(block, absFrom, absTo), rule: 'check.word' });
          addLine(build, 'check', check.text, whereOf(block, absFrom, absTo));
          continue;
        }
        if (isTitleSentence) {
          // The title is the first sentence without its full stop and without part numbers in brackets.
          let title = part.text;
          for (const number of findPartNumbers(part.text).reverse()) {
            if (/^\(/.test(part.text.slice(number.from, number.to))) title = `${title.slice(0, number.from).trimEnd()}${title.slice(number.to)}`;
          }
          build.step.title = { value: title.replace(/\s+/g, ' ').replace(/\s*[.]$/, '').trim(), at: whereOf(block, absFrom, absTo), rule: 'step.title' };
        } else {
          build.step.details.push({ value: part.text, at: whereOf(block, absFrom, absTo), rule: sub ? 'step.sub' : 'step.details' });
        }
        if (english) readSentence(build, block, absFrom, absTo);
        else keepUnread(build, block, absFrom, absTo);
      }
    }
  };

  /** The rows of a finished step, the summaries dropped, and what pointed at rows settled. */
  const closeStep = (build: StepBuild): void => {
    // "Connect the two cables ..." and then each cable by name: the first is a summary of the others, not a part of its own.
    const rows = build.rows.filter((row, index) => {
      if (row.line || row.pn || row.cable || !row.name) return true;
      const words = nameWords(row.name.value);
      const head = words[words.length - 1] ?? '';
      const later = build.rows.slice(index + 1).filter((other) => {
        if (!other.name || other.line) return false;
        const otherWords = nameWords(other.name.value);
        return otherWords[otherWords.length - 1] === head && otherWords.length > words.length - 0 && words.every((word) => otherWords.includes(word)) && otherWords.join(' ') !== words.join(' ');
      });
      if (later.length === 0) return true;
      const total = later.reduce((sum, other) => sum + (other.qty?.value ?? 1), 0);
      const isSummary = row.qty === undefined || row.qty.value === total;
      if (isSummary) {
        for (const piece of build.pieces) if (piece.row === row) piece.row = later.length === 1 ? (later[0] ?? null) : null;
        if (row.from && later.length === 1 && later[0] && !later[0].from) later[0].from = row.from;
      }
      return !isSummary;
    });

    const counter = new Map<number, number>();
    const keyOf = new Map<RowBuild, string>();
    for (const row of rows) {
      if (row.line) {
        intake.lines.push(row.line);
        keyOf.set(row, row.line.key);
        continue;
      }
      const k = (counter.get(row.para) ?? 0) + 1;
      counter.set(row.para, k);
      const key = `p:${row.para}#${k}`;
      keyOf.set(row, key);
      const line: IntakeLine = { key, step: build.step.key, at: row.at };
      if (row.pn) line.pn = row.pn;
      if (row.name) line.name = row.name;
      if (row.qty) line.qty = row.qty;
      if (row.from) line.from = row.from;
      if (row.cable) line.cable = row.cable;
      intake.lines.push(line);
      const refused = row.refused;
      if (refused) notes.push({ code: refused.code, level: 'check', message: qtyRefused(refused.code, refused.seen), at: row.at, step: build.step.key, line: key });
    }
    const fasteners = rows.filter((row) => isFastenerName(row.name?.value ?? row.line?.name?.value));
    const onlyFastener = fasteners.length === 1 ? (fasteners[0] ?? null) : null;
    // The torques of the step, from all its sentences and lines together (rules R4 and R5: see judgeStep). A torque is written, or it
    // is asked about: "could not be read" (kind A: the author types it), or "check this torque" (kind B: the reading is kept in the note,
    // and nothing is written until the author answers).
    const verdict = judgeStep(build.pieces.map((piece) => piece.read));
    const lineFor = (piece: StepBuild['pieces'][number] | undefined): string | null => {
      const row = piece?.row && rows.includes(piece.row) ? piece.row : onlyFastener;
      return row ? (keyOf.get(row) ?? null) : null;
    };
    for (const torque of verdict.torques) {
      const piece = build.pieces[torque.piece];
      if (!piece) continue;
      build.step.torque.push({ value: { ...torque.value, line: lineFor(piece) }, at: piece.at(torque.read.from, torque.read.to), rule: torque.read.rule });
      if (torque.read.notes?.includes('DECIMAL_COMMA')) {
        notes.push({ code: 'DECIMAL_COMMA', level: 'info', message: NOTE_WORDS.decimalComma(piece.read.text.slice(torque.read.from, torque.read.to).replace(/\s*[^\d.,\s].*$/, ''), torque.read.value.value), at: piece.at(torque.read.from, torque.read.to), step: build.step.key });
      }
    }
    for (const ask of verdict.asks) {
      const piece = build.pieces[ask.piece];
      if (!piece) continue;
      if (ask.kind === 'A') {
        // (A sentence that may not be about tightening at all is marked, and no unit is chosen from it: the safe answer comes first.)
        const more = ask.mayNotBeTorque ? { unit: null, mayNotBeTorque: true as const } : torqueUnitOf(ask.seen);
        // (Its sentence then says what the author must decide, whether the guide shows a torque from it, not "type the value".)
        notes.push({ code: ask.code, level: 'check', message: ask.mayNotBeTorque ? torqueMayNot(ask.seen) : torqueRefused(ask.code, ask.seen, ask.part, source), ...more, at: piece.at(), step: build.step.key });
      } else {
        const check = { reading: ask.reading, sentence: ask.sentence, other: ask.other, ...(ask.self ? { self: true as const } : {}) };
        const line = lineFor(piece);
        notes.push({ code: TORQUE_CHECK, level: 'check', message: torqueCheck(check), unit: ask.reading.unit, check: { ...check, rule: ask.read.rule }, at: piece.at(ask.read.from, ask.read.to), step: build.step.key, ...(line !== null ? { line } : {}) });
      }
    }
    // A text that is not read as English: nothing was picked out of its sentences, but a torque is never passed over. A step whose
    // text names a torque unit is asked about once, with the sentences that name it ("could not be read": the author types the value).
    const firstUnread = build.unread[0];
    if (firstUnread) {
      const seen = build.unread.map((each) => each.text.trim()).join(' ').replace(/[.!]+$/, '');
      notes.push({ code: 'TORQUE_UNREADABLE', level: 'check', message: torqueRefused('TORQUE_UNREADABLE', seen, seen, source), ...torqueUnitOf(seen), at: firstUnread.at, step: build.step.key });
    }
    // (Seventh round) A step that holds a torque label ("Torque", "Screws M3, M4: 0.6") or a torque unit, and gave no torque and
    // no question: asked about once (kind A), so that a torque is never lost unsaid.
    if (!firstUnread && verdict.torques.length === 0 && verdict.asks.length === 0) {
      const holding = build.pieces.filter((piece) => torqueLabelIn(piece.read.text) || namesTorqueUnit(piece.read.text));
      const first = holding[0];
      if (first) {
        const seen = holding.map((piece) => piece.read.text.trim()).join(' ').replace(/[.!]+$/, '');
        notes.push({ code: 'TORQUE_UNREADABLE', level: 'check', message: torqueRefused('TORQUE_UNREADABLE', seen, seen, source), ...torqueUnitOf(seen), at: first.at(), step: build.step.key });
      }
    }
    for (const note of notes) if (note.step === build.step.key && note.code.startsWith('TORQUE_') && !note.line && onlyFastener) note.line = keyOf.get(onlyFastener) ?? note.line;
    if (build.orderSentence && onlyFastener) {
      const key = keyOf.get(onlyFastener);
      const line = intake.lines.find((other) => other.key === key);
      if (line && !line.order) line.order = build.orderSentence;
    }
  };

  const open = (block: Block & { text: string }, label: string): StepBuild => {
    if (current) closeStep(current);
    const step: IntakeStep = { key: `s:p${block.n}`, at: whereOf(block), label, by: 'read', details: [], tools: [], torque: [], callouts: [], checks: [], flags: [] };
    if (pendingSection) step.section = pendingSection;
    pendingSection = null;
    const placed: 'first' | 'between' = builds.length === 0 ? 'first' : 'between';
    for (const callout of pendingCallouts) step.callouts.push({ ...callout, value: { ...callout.value, placed } });
    pendingCallouts = [];
    const build: StepBuild = { step, rows: [], pieces: [], unread: [], orderSentence: null, firstBlock: block.n };
    // (A warning that stands before the step is one of its lines, unless it stood straight under the step before: then it was a line of that one.)
    for (const callout of step.callouts) if (!judgedAbove.has(callout.at)) addLine(build, 'note', callout.value.text, callout.at);
    builds.push(build);
    intake.steps.push(step);
    return build;
  };

  /** A "Title: ..." line before the first step is the name of the guide. The first such line wins, over anything else the name was taken from. */
  const takeTitleLine = (said: string, block: Block & { text: string }): void => {
    if (!intake.about.title || intake.about.title.rule !== 'meta.title-line') intake.about.title = { value: said, at: whereOf(block), rule: 'meta.title-line' };
  };

  /** True when, after block `index`, nothing but warnings stands before the next step (so a warning at `index` stands between two steps). */
  const lastBeforeNextStep = (index: number): boolean => {
    for (let k = index + 1; k < blocks.length; k += 1) {
      const block = blocks[k];
      if (!block) break;
      if (starts.has(k)) return true;
      if (block.kind === 'heading') continue;
      if (block.kind === 'para' && (calloutAt(block.text, block.bold) !== null || block.style !== null)) continue;
      return false;
    }
    return false;
  };

  /**
   * R6. Text that is no part of any step and names a torque: a check-level note that quotes it. Nothing is read from it.
   * `texts` are its sentences, or the rows of a table.
   */
  const outsideSteps = (texts: readonly string[], at: Where): void => {
    // (Also in a text that is not read as English: that a text names a torque unit does not depend on its language.)
    const naming = texts.map((each) => shownOf(each)).filter((each) => namesTorqueUnit(each));
    if (naming.length > 0) notes.push({ code: 'TEXT_NAMES_TORQUE', level: 'check', message: NOTE_WORDS.textNamesTorque(naming.join(' ')), at });
  };

  blocks.forEach((block, index) => {
    if (block.kind === 'table') {
      const grid: Grid = block.grid;
      const header = findHeader(grid);
      const stepsMap = header ? mapColumns(grid, header, 'steps') : null;
      if (header && stepsMap && looksLike(stepsMap) === 'steps' && stepsMap.columns.some((column) => column.role === 'pn' || column.role === 'name')) {
        // A step table: read as a step spreadsheet, its steps and rows in the document's order.
        if (current) closeStep(current);
        current = null;
        const sub = tableIntake(readStepSheet(grid, stepsMap, file), block.n);
        for (const step of sub.steps) {
          step.by = 'file';
          if (pendingSection && !step.section) step.section = pendingSection;
          pendingSection = null;
          intake.steps.push(step);
          builds.push({ step, rows: [], pieces: [], unread: [], orderSentence: null, firstBlock: block.n });
        }
        intake.lines.push(...sub.lines);
        notes.push(...sub.notes.filter((note) => note.code !== 'COLUMN_UNUSED'));
        return;
      }
      const bomMap = header ? mapColumns(grid, header, 'bom') : null;
      if (header && bomMap && looksLike(bomMap) === 'bom') {
        const sub = tableIntake(readBom(grid, bomMap, file), block.n);
        notes.push(...sub.notes.filter((note) => note.code !== 'COLUMN_UNUSED' && note.code !== 'QTY_COLUMN_MISSING'));
        if (current) {
          // A parts table inside a step: that step's rows.
          for (const line of sub.lines) current.rows.push({ at: line.at, para: block.n, rule: 'step.table', line: { ...line, step: current.step.key } });
        } else {
          // Before the first step: the document's own parts list. Its numbers and names help to read the sentences; it makes no rows.
          const items = itemNumbers(grid, bomMap);
          for (const line of sub.lines) {
            if (line.pn) known.add(tokenKey(line.pn.value));
            const rowNumberText = /!(\d+)$/.exec(line.key)?.[1] ?? '';
            const item = items.get(`r:csv!${rowNumberText}`);
            if (item) listed.set(String(Number(item) || item), { ...(line.pn ? { pn: line.pn.value } : {}), ...(line.name ? { name: line.name.value } : {}) });
          }
          pendingSection = null;
        }
        return;
      }
      notes.push({ code: 'TABLE_AS_TEXT', level: 'info', message: NOTE_WORDS.tableAsText(block.n), at: { place: `paragraph ${block.n}`, para: block.n, text: '' } });
      const rowTexts = grid.cells.map((row) => row.map((cell) => cell.text).filter((cellText) => cellText !== '').join(' ')).filter((rowText) => rowText !== '');
      if (current) {
        for (const text of rowTexts) readStretch(current, { kind: 'para', text, bold: [], style: null, n: block.n }, 0, false);
      } else outsideSteps(rowTexts, { place: `paragraph ${block.n}`, para: block.n, text: '' });
      return;
    }

    if (block.kind === 'heading') {
      // The name of the guide. "Title: ..." says it outright and wins wherever it stands before the first step. A paragraph in
      // Word's Title style is the name too. With neither, the first heading is used and marked (its rule ends in OTHER_LABEL),
      // so that the author is told where the name came from.
      const said = builds.length === 0 ? findTitleLine(block.text) : null;
      if (said !== null) {
        sawHeading = true;
        takeTitleLine(said, block);
        return;
      }
      if (block.title && builds.length === 0 && (!intake.about.title || intake.about.title.rule.endsWith(OTHER_LABEL))) {
        sawHeading = true;
        intake.about.title = { value: block.text, at: whereOf(block), rule: 'meta.title-style' };
        return;
      }
      if (!sawHeading && builds.length === 0 && !intake.about.title) {
        sawHeading = true;
        intake.about.title = { value: block.text, at: whereOf(block), rule: `meta.title${OTHER_LABEL}` };
        return;
      }
      sawHeading = true;
      if (TOOLS_HEADINGS.includes(block.text.toLowerCase().replace(/[:\s]+$/, ''))) return;
      // (N5) A short line straight under a step, with no empty line between, is a line of that step when the step gives a torque:
      // it is read as one more sentence of it, and judged with the others ("Maximum value", "Plus a quarter turn", "Steel version
      // 0.8" under "Tighten the screws to 0.6 Nm." make that torque a question). It is never taken for the heading of the next step.
      if (block.under && current && english && current.pieces.some((piece) => piece.read.sayings.length > 0)) {
        readStretch(current, { kind: 'para', text: block.text, bold: [], style: null, n: block.n }, 0, false);
        return;
      }
      // A heading is not read for facts. One that holds a torque or a torque unit, under a step, is read as one more sentence of
      // that step, by the same rules: it may be the end of a line that broke inside a torque ("Tighten to 0.6", then "Nm"), or a
      // short line that says the torque ("Max 0.8 Nm"). With no step above it, it is text outside the steps that names a torque.
      if (current && english) {
        const step: StepBuild = current;
        const where = whereOf(block);
        const before = step.pieces[step.pieces.length - 1]?.read ?? null;
        // (It is one of the sentences of the step: its torque is held against the others, and what it leaves open is asked about.)
        const read = readPiece(block.text, 'sentence', before);
        // (So is a short line that is no heading of its own: one that says only a doubt or a limit, "TBC", "Max", or that does not
        // begin with a capital letter, "(max)", "and a further 90°". It goes on from the line above it.)
        // (And a torque label line, "Torque", under the step: its value may stand behind an empty line, and is then asked about.)
        if (namesTorqueUnit(block.text) || read.refused.length > 0 || goesOnFromAbove(block.text) || torqueLabelIn(block.text)) step.pieces.push({ read, at: (x, y) => (x === undefined || y === undefined ? where : whereOf(block, x, y)), row: null });
      } else if (current) {
        // (Not read as English: a heading under a step that names a torque unit is one of the lines its step is asked about.)
        if (namesTorqueUnit(block.text)) current.unread.push({ text: block.text, at: whereOf(block) });
      } else outsideSteps([block.text], whereOf(block));
      if (current) closeStep(current);
      current = null;
      pendingSection = { value: block.text, at: whereOf(block), rule: 'step.section' };
      return;
    }

    if (toolsList.has(index)) {
      if (!intake.about.tools.some((had) => had.value.toLowerCase() === block.text.toLowerCase())) intake.about.tools.push({ value: block.text, at: whereOf(block), rule: 'tool.list' });
      return;
    }

    const start = starts.get(index);
    if (start) {
      current = open(block, start.label);
      readStretch(current, block, start.skip, true);
      if (everyParagraph && current.step.title) current.step.title.rule = 'step.every-paragraph';
      return;
    }

    // A paragraph or a list entry that starts no step.
    const isCallout = block.kind === 'para' && (calloutAt(block.text, block.bold) !== null || block.style !== null);
    if (isCallout && block.kind === 'para' && (!current || lastBeforeNextStep(index))) {
      const callout = calloutAt(block.text, block.bold);
      const level: Callout['level'] = callout ? callout.level : (block.style ?? 'note');
      pendingCallouts.push({ value: { level, text: callout ? callout.text : block.text }, at: whereOf(block), rule: callout ? callout.rule : 'callout.style' });
      // (It stands straight under the step before it: for the torques of that step it is one of its lines, whichever step it is shown at.)
      const pended = pendingCallouts[pendingCallouts.length - 1];
      if (current && pended) {
        addLine(current, 'note', pended.value.text, pended.at);
        judgedAbove.add(pended.at);
      }
      return;
    }
    if (current) {
      readStretch(current, block, 0, false);
      return;
    }
    if (builds.length === 0 && block.kind === 'para') {
      const said = findTitleLine(block.text);
      if (said !== null) {
        takeTitleLine(said, block);
        return;
      }
      const meta = findMeta(block.text);
      if (meta) {
        if (!intake.about[meta.field]) intake.about[meta.field] = { value: meta.value, at: whereOf(block), rule: meta.rule };
        return;
      }
    }
    if (block.kind === 'item') pendingSection = null;
    unused.push(block.n);
    outsideSteps(
      sentences(block.text, true).map((part) => part.text),
      whereOf(block),
    );
  });

  // Warnings after the last step, with no step to follow, belong to the last step. While that step is still open they are lines of
  // it, and its torques are judged with them; behind a heading that closed it, one that names a torque is said as text outside the steps.
  const lastBuild = builds[builds.length - 1];
  if (pendingCallouts.length > 0 && lastBuild) {
    lastBuild.step.callouts.push(...pendingCallouts);
    for (const callout of pendingCallouts) {
      if (current === lastBuild) addLine(lastBuild, 'note', callout.value.text, callout.at);
      else outsideSteps([callout.value.text], callout.at);
    }
  }
  if (current) closeStep(current);

  if (intake.steps.length === 0) notes.unshift({ code: 'NO_STEPS_FOUND', level: 'stop', message: NOTE_WORDS.noStepsFound() });
  else {
    const labels = intake.steps.map((step) => step.label);
    const inOrder = labels.every((label, index) => label === String(index + 1));
    if (!inOrder) notes.push({ code: 'STEPS_NUMBERED', level: 'info', message: NOTE_WORDS.stepsNumbered(intake.steps.length) });
    if (unused.length > 0) {
      notes.push({
        code: 'TEXT_NOT_USED',
        level: 'info',
        message: `${unused.length === 1 ? '1 paragraph is' : `${unused.length} paragraphs are`} not part of any step and ${unused.length === 1 ? 'was' : 'were'} not used (paragraph${unused.length === 1 ? '' : 's'} ${unused.join(', ')}).`,
      });
    }
  }
  return intake;
}
