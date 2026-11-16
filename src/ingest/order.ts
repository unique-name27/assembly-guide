/**
 * The suggested order for a parts list. This is the only thing the tool invents, it is kept in
 * this one file, and every result is marked "Suggested by the tool, not confirmed" on the page.
 *
 * Nothing but rows and their order comes out of here: no instruction, no section, no tool.
 */
import type { DraftRow } from '../author/draft';
import { kindIndex, type Kind } from './kinds';
import { CABLE_NAME_WORDS, FASTENER_NAME_WORDS, SLOT_LID_PHRASES, SLOT_WORDS } from './lexicon';
import { headWord, nameWords } from './names';

/** The slot of what arrives fitted, of rows no word places, of cables and of the lid. */
export const SLOT_FITTED = 1;
export const SLOT_NOT_PLACED = 8;
export const SLOT_CABLES = 9;
export const SLOT_LID = 10;

const CABLE = new Set(CABLE_NAME_WORDS);
const FASTENER = new Set(FASTENER_NAME_WORDS);

/** The slot and the place inside it that the last word with a slot gives; null when no word has one. */
function fromWords(list: readonly string[]): { slot: number; rank: number } | null {
  for (let at = list.length - 1; at >= 0; at--) {
    const word = list[at] ?? '';
    if (at > 0 && SLOT_LID_PHRASES.includes(`${list[at - 1] ?? ''} ${word}`)) return { slot: SLOT_LID, rank: 0 };
    const found = SLOT_WORDS[word];
    if (found) return { slot: found[0], rank: found[1] };
  }
  return null;
}

function placeOf(rowWords: readonly string[], kind: Kind | null): { slot: number; rank: number } {
  const head = headWord(rowWords);
  if (head !== null && CABLE.has(head)) return { slot: SLOT_CABLES, rank: 0 };
  const own = fromWords(rowWords);
  if (own) return own;
  if (kind) {
    for (let at = kind.names.length - 1; at >= 0; at--) {
      const cad = fromWords(kind.names[at] ?? []);
      if (cad) return cad;
    }
    if (kind.class === 'cable') return { slot: SLOT_CABLES, rank: 0 };
    if (kind.layer === 0) return { slot: SLOT_FITTED, rank: 0 };
  }
  return { slot: SLOT_NOT_PLACED, rank: 0 };
}

/**
 * The slot of a row, 1 to 10: from the last of its own words that has one, else from the last
 * such word of its part's CAD name, else from what kind of part it is.
 */
export function slotOf(rowWords: readonly string[], kind: Kind | null): number {
  return placeOf(rowWords, kind).slot;
}

/** True for a row that names a fastener: by its own last word, or by the part it was matched to. */
export function isFastenerRow(rowWords: readonly string[], kind: Kind | null): boolean {
  const head = headWord(rowWords);
  return (head !== null && FASTENER.has(head)) || kind?.class === 'fastener';
}

/**
 * The suggested order. Slot 1 rows are proposed as "arrives fitted". Every other row becomes one
 * step holding that row, slot by slot; inside a slot the higher peel layer first (a row with no
 * matched part last), then the order of the file. A fastener row stays one row in slot 8. A model
 * with no blow-up data has no peel layers: the order of the file then holds inside a slot.
 */
export function suggestOrder(rows: readonly DraftRow[], kinds: readonly Kind[]): { fitted: string[]; steps: { rows: string[]; slot: number }[] } {
  const byId = kindIndex(kinds).byId;
  const fitted: string[] = [];
  const placed: { key: string; slot: number; rank: number; layer: number; at: number }[] = [];
  rows.forEach((row, at) => {
    if (row.use?.as === 'out') return;
    const kind = row.use?.as === 'parts' ? (byId.get(row.use.kind) ?? null) : null;
    const rowWords = nameWords(row.name);
    const { slot, rank } = isFastenerRow(rowWords, kind) ? { slot: SLOT_NOT_PLACED, rank: 0 } : placeOf(rowWords, kind);
    if (slot === SLOT_FITTED) fitted.push(row.key);
    else placed.push({ key: row.key, slot, rank, layer: kind && kind.layer >= 0 ? kind.layer : -Infinity, at });
  });
  placed.sort((a, b) => a.slot - b.slot || a.rank - b.rank || b.layer - a.layer || a.at - b.at);
  return { fitted, steps: placed.map((each) => ({ rows: [each.key], slot: each.slot })) };
}
