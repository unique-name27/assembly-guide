/**
 * The keys a finished guide uses for its names, steps, tools and callouts.
 *
 * A key is made once, from the first words, and then stored: a rename, a move or reading the file
 * again never changes it. A key is only ever looked up; nothing is decided from its letters.
 */

import { isBornWith } from '../ingest/table';

/** Words that say nothing in a step's name. */
const SMALL = new Set(['a', 'an', 'the', 'of']);

const wordsOf = (text: string): string[] =>
  text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== '');

/** Lower-case letters, digits and hyphens from the first `most` words. '' when the text has none. */
export function slug(text: string, most: number, skip: ReadonlySet<string> = new Set()): string {
  return wordsOf(text)
    .filter((word) => !skip.has(word))
    .slice(0, most)
    .join('-');
}

/**
 * `wanted` when it is free, else the first of `others` that is, else `wanted-2`, `wanted-3`…
 * A word every plain object answers to ("constructor") is never free: a key is looked up in tables,
 * and such a word would be found in a table that does not hold it.
 */
export function uniqueKey(wanted: string, taken: ReadonlySet<string> | readonly string[], others: readonly string[] = []): string {
  const used = taken instanceof Set ? (taken as ReadonlySet<string>) : new Set(taken as readonly string[]);
  for (const key of [wanted, ...others]) if (key !== '' && !used.has(key) && !isBornWith(key)) return key;
  const base = others[others.length - 1] ?? wanted;
  for (let n = 2; ; n++) {
    const key = `${base}-${n}`;
    if (!used.has(key)) return key;
  }
}

/** A step's name: its title's first four words that are not a, an, the, of. Never all digits, never "done"; `step-<n>` when the title gives nothing. */
export function stepIdFor(title: string, taken: ReadonlySet<string> | readonly string[], n: number): string {
  let wanted = slug(title, 4, SMALL);
  if (wanted === '' || /^[\d-]+$/.test(wanted) || wanted === 'done') wanted = `step-${n}`;
  return uniqueKey(wanted, taken);
}

/**
 * A name's key: its first five words. On a clash, the key with the first two words of its
 * step's name added (or "fitted" for something that arrives fitted), then with a number.
 */
export function bindingKeyFor(name: string, taken: ReadonlySet<string> | readonly string[], where: { step?: string; fitted?: boolean } = {}): string {
  const wanted = slug(name, 5) || 'part';
  const others: string[] = [];
  if (where.fitted) others.push(`${wanted}-fitted`);
  else if (where.step) others.push(`${wanted}-${where.step.split('-').slice(0, 2).join('-')}`);
  return uniqueKey(wanted, taken, others);
}

/** A tool's or a callout's key: its first four words. */
export function wordKeyFor(text: string, taken: ReadonlySet<string> | readonly string[], fallback: string): string {
  return uniqueKey(slug(text, 4) || fallback, taken);
}
