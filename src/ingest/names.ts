/**
 * Names as words, and how alike two names are.
 *
 * Nothing here knows any model: a score depends only on the two word lists it is given, so it
 * does not move when the model is converted again or when other parts are added.
 */
import { NAME_LEXICON, NAME_PHRASES, NAME_STOP_WORDS, WEAK_WORDS } from './lexicon';

const STOP = new Set(NAME_STOP_WORDS);
const WEAK = new Set(WEAK_WORDS);
const SIZE = /^(?:m\d+(?:\.\d+)?(?:x\d+(?:\.\d+)?)?|\d+(?:x\d+)?(?:gb|tb|mb|kw|w|mm|cm|v|hz|u))$/;
/** A thread size with a decimal point ("m2.5x8", "m2.5"), kept as one word: split at the point, M2.5 x 8 and M2.5 x 10 had the same words. */
const DECIMAL_SIZE = /(?<![a-z0-9.])m\d+\.\d+(?:x\d+(?:\.\d+)?)?(?![a-z0-9]|\.\d)|(?<![a-z0-9.])m\d+x\d+\.\d+(?![a-z0-9]|\.\d)/;
const TOKEN = new RegExp(`${DECIMAL_SIZE.source}|[a-z0-9]+`, 'g');

/**
 * A CAD name without the ending some exporters add to every name: a version on a product name
 * ("Fan v7") and a count on an instance name ("Fan v7:2"). Lower case "v" only, so "Engine V8" keeps its V8.
 */
export function withoutExporterEnding(name: string): string {
  return name.replace(/:\d+$/, '').replace(/ v\d+$/, '');
}

/** True for a size or a rating as `nameWords` writes it: m3x4, m2.5x8, 64gb, 3000w. */
export function isSize(word: string): boolean {
  return SIZE.test(word);
}

/** A word without its plural ending. Not from ss, us or is ("chassis", "bus"). */
function singular(word: string): string {
  if (isSize(word)) return word;
  if (word.endsWith('ies') && word.length > 4) return `${word.slice(0, -3)}y`;
  if (/(?:x|ch|sh|ss)es$/.test(word)) return word.slice(0, -2);
  if (word.endsWith('s') && !/(?:ss|us|is)$/.test(word) && word.length > 3) return word.slice(0, -1);
  return word;
}

const cache = new Map<string, readonly string[]>();

/**
 * A name as the words it is compared by: lower case, sizes joined ("M3 x 4 mm" is m3x4), split
 * on anything but letters and digits, bare numbers and small words dropped, plural endings cut,
 * two-word spellings joined ("heat sink"), abbreviations spelt out (cpu is processor), and each
 * word once.
 */
export function nameWords(text: string): string[] {
  const known = cache.get(text);
  if (known) return [...known];
  let low = text.normalize('NFKC').toLowerCase().replace(/_/g, ' ');
  low = low.replace(/\bm(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)(?:\s*mm)?\b/g, 'm$1x$2');
  low = low.replace(/\b(\d+)\s*(gb|tb|mb|kw|w|v|hz)\b/g, '$1$2');
  const raw = (low.match(TOKEN) ?? []).map(singular);
  // Two-word spellings.
  const joined: string[] = [];
  for (let at = 0; at < raw.length; at++) {
    const one = NAME_PHRASES[`${raw[at] ?? ''} ${raw[at + 1] ?? ''}`];
    if (one !== undefined) {
      joined.push(one);
      at += 1;
    } else joined.push(raw[at] ?? '');
  }
  const words: string[] = [];
  const add = (word: string) => {
    if (!words.includes(word)) words.push(word);
  };
  for (const word of joined) {
    if (/^\d+$/.test(word) || STOP.has(word)) continue;
    const spelt = NAME_LEXICON[word];
    if (spelt) spelt.forEach(add);
    else add(word);
  }
  if (cache.size > 5000) cache.clear();
  cache.set(text, words);
  return [...words];
}

/** How much a word counts: less for a word many parts share, and for a size. */
export function wordWeight(word: string): number {
  if (WEAK.has(word)) return 0.4;
  if (isSize(word)) return 0.6;
  return 1;
}

/** 1 for the same word; 0.8 when one begins the other and the shorter has 4 letters or more; never "one inside the other". */
export function likeness(a: string, b: string): number {
  if (a === b) return 1;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length >= 4 && !isSize(short) && !isSize(long) && long.startsWith(short)) return 0.8;
  return 0;
}

const weightOf = (words: readonly string[]): number => words.reduce((sum, word) => sum + wordWeight(word), 0);

/**
 * How alike a row's words and one word list of a kind are, 0 to 1. Each word is used once, the
 * most alike pairs first. Two sizes that differ (m3x4 against m3x8) cap the score at 0.30.
 */
export function nameScore(row: readonly string[], kind: readonly string[]): number {
  if (row.length === 0 || kind.length === 0) return 0;
  const pairs: { r: number; k: number; like: number; weight: number }[] = [];
  row.forEach((mine, r) => {
    kind.forEach((theirs, k) => {
      const like = likeness(mine, theirs);
      if (like > 0) pairs.push({ r, k, like, weight: Math.min(wordWeight(mine), wordWeight(theirs)) });
    });
  });
  pairs.sort((a, b) => b.like - a.like || b.weight - a.weight || a.r - b.r || a.k - b.k);
  const usedRow = new Set<number>();
  const usedKind = new Set<number>();
  let matched = 0;
  for (const pair of pairs) {
    if (usedRow.has(pair.r) || usedKind.has(pair.k)) continue;
    usedRow.add(pair.r);
    usedKind.add(pair.k);
    matched += pair.like * pair.weight;
  }
  let score = (0.5 * matched) / weightOf(row) + (0.5 * matched) / weightOf(kind);
  const rowSizes = row.filter(isSize);
  const kindSizes = kind.filter(isSize);
  if (rowSizes.length > 0 && kindSizes.length > 0 && !rowSizes.some((size) => kindSizes.includes(size))) score = Math.min(score, 0.3);
  return score;
}

/** The last word of a name that is not a size: what kind of thing it is ("Screw M3 x 4 mm" is a screw). */
export function headWord(words: readonly string[]): string | null {
  for (let at = words.length - 1; at >= 0; at--) {
    const word = words[at];
    if (word !== undefined && !isSize(word)) return word;
  }
  return null;
}
