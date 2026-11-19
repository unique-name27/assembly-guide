/**
 * Part numbers: the converter's own recogniser, the key two spellings of one number share, and
 * what "nearly the same number" means.
 *
 * A near number is never accepted by the tool: sibling numbers are normally one character apart,
 * so a slip of the finger and another part look the same. `pnNear` only says how two numbers
 * differ, so that the page can say it in words.
 */
import { wordTable } from './table';
import { recognisePartNumber } from '../../tools/convert/partnumber.mjs';

export { recognisePartNumber };

const LABEL = /^(?:P\/N|PART\s*(?:NO\.?|NUMBER|#)|(?:PN|MPN|SKU)(?=[\s:#]))\s*[:#]?\s*/;
const REVISION = /(?:[\s-]+REV\.?[\s-]*[A-Z0-9]{1,3}|\s*\(\s*REV\.?\s*[A-Z0-9]{1,3}\s*\))$/;

/**
 * The key a part number is compared by. "ms 0304 zn", "MS-0304-ZN" and "P/N: MS0304ZN" share
 * the key MS0304ZN. A leading label comes off; a revision comes off only when the word says so
 * (" REV B", "-REV-B", "(Rev B)"); a bare ending never does ("-R2", "-1R").
 */
export function pnKey(text: string): string {
  let upper = text.normalize('NFKC').toUpperCase().trim();
  upper = upper.replace(LABEL, '');
  upper = upper.replace(REVISION, '');
  return upper.replace(/[^A-Z0-9]/g, '');
}

/** A number without what is only a way of writing it: upper case, with no spaces and no dashes. */
const plainSpelling = (text: string): string =>
  text
    .normalize('NFKC')
    .toUpperCase()
    .replace(/[\s‐-―−-]/g, '');

/**
 * True when two spellings are one number written two ways: they differ in upper and lower case,
 * spaces and dashes alone ("ms 0304 zn" and "MS-0304-ZN"). A label in front ("P/N:") or a revision
 * behind ("Rev C") is more than a way of writing: the keys are equal, the spellings are not.
 */
export function sameSpelling(a: string, b: string): boolean {
  return plainSpelling(a) === plainSpelling(b);
}

/** The revision a part number is written with (" Rev C", "-REV-B", "(Rev 02)"), as it is written; null when it has none. */
export function pnRevision(text: string): string | null {
  const trimmed = text.normalize('NFKC').trim();
  const found = REVISION.exec(trimmed.toUpperCase());
  return found ? trimmed.slice(found.index).replace(/^[\s-]+/, '').trim() : null;
}

/** Letters that are read for digits, and the digit each is read for. */
const LOOK_ALIKE: Readonly<Record<string, string>> = wordTable({ O: '0', I: '1', L: '1', S: '5', B: '8', Z: '2' });
const folded = (key: string): string => key.replace(/[OILSBZ]/g, (letter) => LOOK_ALIKE[letter] ?? letter);

/** True when one change (a character changed, added or dropped, or two neighbours swapped) turns `a` into `b`. */
function oneOff(a: string, b: string): boolean {
  if (a === b) return false;
  if (Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1;
    endB -= 1;
  }
  const leftA = endA - start;
  const leftB = endB - start;
  if (leftA + leftB === 1) return true; // one added or dropped
  if (leftA === 1 && leftB === 1) return true; // one changed
  return leftA === 2 && leftB === 2 && a[start] === b[start + 1] && a[start + 1] === b[start]; // two neighbours swapped
}

/** The shortest key that is compared for nearness: shorter numbers are near too many others. */
export const NEAR_MIN = 6;

/**
 * How two part-number keys that are not equal are nearly equal, or null.
 *   look-alike  equal once O is read as 0, I and L as 1, S as 5, B as 8, Z as 2
 *   ending      one is the other plus at most 3 characters
 *   one-off     one character changed, added or dropped, or two neighbours swapped
 * Only for keys of 6 characters or more.
 */
export function pnNear(a: string, b: string): 'one-off' | 'look-alike' | 'ending' | null {
  if (a === b || a.length < NEAR_MIN || b.length < NEAR_MIN) return null;
  if (a.length === b.length && folded(a) === folded(b)) return 'look-alike';
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (long.length > short.length && long.length - short.length <= 3 && long.startsWith(short)) return 'ending';
  if (oneOff(a, b)) return 'one-off';
  return null;
}

/**
 * True when a row's part number is written whole inside a CAD name, as some exporters write a
 * bought part ("cots_Vendor_GN_425-8-88-BT v4" holds "GN 425-8-88-BT"). Upper and lower case do not
 * matter, and "_", "-", "." and spaces between the number's pieces are all one separator. Whole
 * means it neither starts nor ends inside a run of letters and digits: "1282.1200" is not in
 * "11282.12001". A number shorter than NEAR_MIN or with no digit is never looked for: "8" is in
 * "M4 x 8".
 */
export function pnInName(pn: string, name: string): boolean {
  const pieces = numberPieces(pn);
  return pieces !== null && new RegExp(`(?<![A-Z0-9])${pieces.join('[\\s_.\\-]+')}(?![A-Z0-9])`).test(name.normalize('NFKC').toUpperCase());
}

/** A row's number in pieces as pnInName looks for it; null when it is too short or has no digit. */
function numberPieces(pn: string): string[] | null {
  const upper = pn.normalize('NFKC').toUpperCase().trim().replace(LABEL, '').replace(REVISION, '');
  const pieces = upper.split(/[^A-Z0-9]+/).filter((piece) => piece !== '');
  const key = pieces.join('');
  return key.length < NEAR_MIN || !/\d/.test(key) ? null : pieces;
}

/**
 * True when the number is written in the name as the whole of what stands there: nothing but a
 * space, an underscore or the end of the name directly after it, and the same directly before it.
 * "EF50151BX" is in "cots_Vendor_EF50151BX-1B000-A99" but is not complete there (more of the number
 * follows). The spaces inside the number itself do not count: "GN 425-8-88-BT" is complete in
 * "cots_Vendor_GN_425-8-88-BT".
 */
export function pnWholeInName(pn: string, name: string): boolean {
  const pieces = numberPieces(pn);
  return pieces !== null && new RegExp(`(?<=^|[\\s_])${pieces.join('[\\s_.\\-]+')}(?=$|[\\s_])`).test(name.normalize('NFKC').toUpperCase());
}

/** A standard's name at the start of a number ("DIN 7985", "DIN EN ISO 7046-2", "iso4762"): it names a family of parts, not one part. */
const STANDARD = /^(?:(?:DIN|ISO|EN|ANSI|ASME|JIS|BS|IEC)[\s_.\-/]*)+\d/;

/** True when a part number is a standard's number (DIN, ISO, EN, ANSI, ASME, JIS, BS or IEC, then digits). */
export function isStandardNumber(pn: string): boolean {
  return STANDARD.test(pn.normalize('NFKC').toUpperCase().trim().replace(LABEL, ''));
}

/** The first place two keys of the same length differ: what the row has there and what the model has. */
export function lookAlikeAt(row: string, model: string): { row: string; model: string } | null {
  if (row.length !== model.length) return null;
  for (let at = 0; at < row.length; at++) {
    const mine = row[at] ?? '';
    const theirs = model[at] ?? '';
    if (mine !== theirs) return { row: mine, model: theirs };
  }
  return null;
}
