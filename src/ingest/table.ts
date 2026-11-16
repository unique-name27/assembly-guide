/**
 * A table that is looked up by a word out of somebody's file.
 *
 * A plain object answers for words nobody put in it: "constructor", "toString", "valueOf" and
 * "__proto__" are members every object is born with, so `TABLE[word]` finds a function where the
 * word was never listed. A table made here has no such members: a word that is not in it is not
 * found, whatever the word is.
 */
export function wordTable<T>(entries: Readonly<Record<string, T>>): Readonly<Record<string, T>> {
  const table = Object.create(null) as Record<string, T>;
  for (const [word, value] of Object.entries(entries)) table[word] = value;
  return Object.freeze(table);
}

/** What a table holds under a key, and nothing it was only born with. For tables that are built while reading (a draft's tools, a guide's names). */
export function ownOf<T>(table: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.hasOwn(table, key) ? table[key] : undefined;
}

const RAISED = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹'];
const LOWERED = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'];

/**
 * Text that a file shows raised or lowered (a footnote mark typed as a small "1", the 2 of "m²"),
 * with its digits written as the raised or lowered characters. A raised digit must never run on
 * into the number before it: "0.6" with a raised "1" is not 0.61.
 */
export function raiseDigits(text: string, how: 'sup' | 'sub'): string {
  const marks = how === 'sup' ? RAISED : LOWERED;
  return text.replace(/\d/g, (digit) => marks[Number(digit)] ?? digit);
}

/** The other way round: raised and lowered digits as plain ones. */
export function lowerDigits(text: string): string {
  return text.replace(/[⁰¹²³⁴-⁹₀-₉]/g, (mark) => {
    const up = RAISED.indexOf(mark);
    return String(up >= 0 ? up : LOWERED.indexOf(mark));
  });
}

/** True for a word that every plain object answers to without holding it ("constructor", "toString", "__proto__"). Such a word is never made a key. */
export function isBornWith(word: string): boolean {
  return word in Object.prototype;
}
