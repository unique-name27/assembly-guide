/**
 * Looking ids up in a bundle. A piece of a guide is resolved by looking its id up among the part
 * ids, then among the group ids; nothing is ever decided from the characters in an id.
 */
import type { PartsFile } from '../schema/parts';

export interface PartIndex {
  /** Part id to its index in parts.json. */
  partOfId: Map<string, number>;
  /** Group id to the indices of every part under it (at any depth), in the order of parts.json. */
  partsOfGroup: Map<string, number[]>;
}

/** One pass over the parts list. A group stands for every part whose id starts with the group id and a slash. */
export function indexParts(parts: PartsFile): PartIndex {
  const partOfId = new Map<string, number>();
  const partsOfGroup = new Map<string, number[]>();
  for (const group of parts.groups) partsOfGroup.set(group.id, []);
  parts.parts.forEach((part, index) => {
    if (!partOfId.has(part.id)) partOfId.set(part.id, index);
    // Every enclosing group: each stretch of the id that ends before a slash.
    for (let slash = part.id.indexOf('/'); slash >= 0; slash = part.id.indexOf('/', slash + 1)) {
      partsOfGroup.get(part.id.slice(0, slash))?.push(index);
    }
  });
  return { partOfId, partsOfGroup };
}

/** The union of some parts' boxes as [min, max]; null for no parts. */
export function unionBox(parts: PartsFile, indices: Iterable<number>): [[number, number, number], [number, number, number]] | null {
  const low: [number, number, number] = [Infinity, Infinity, Infinity];
  const high: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  let any = false;
  for (const index of indices) {
    const box = parts.parts[index]?.bbox;
    if (!box) continue;
    any = true;
    for (let k = 0; k < 3; k++) {
      low[k] = Math.min(low[k] ?? 0, box[0][k] ?? 0);
      high[k] = Math.max(high[k] ?? 0, box[1][k] ?? 0);
    }
  }
  return any ? [low, high] : null;
}
