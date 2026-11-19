/**
 * Which pieces drawn in the same colour read as ONE block. Two heatsinks 10 mm apart, both in the
 * step's flat blue, are seen as one slab: their faces line up and the gap between them is thin
 * beside the pieces themselves. Eight memory modules in a row are not: the gaps are as wide as the
 * modules, so the eye counts them. A piece that reads as one with a neighbour gets a line of its
 * own (and a seat frame of its own), so that the picture says "two pieces", not by colour alone.
 *
 * Pure: boxes in, one answer per box out.
 */
import type { Box3 } from '../../schema/parts';

/**
 * Along one side, a gap of at most this share of the smaller piece's length there (touching and
 * overlapping count)... (A fifth, not a quarter: the stand-in's graphics modules stand a quarter of
 * their width apart and are seen as a row of cards; the heatsinks stand a tenth apart.)
 */
export const BLOCK_GAP = 0.2;
/**
 * ...and along each of the other two sides, lengths that overlap by at least this share of the
 * LONGER one: the faces of the two line up. (Of the shorter one, every screw on the board it holds
 * down would read as one with the board, which it does not: it is a small thing on a big one.)
 */
export const BLOCK_OVERLAP = 0.5;

const lengthOf = (box: Box3, k: number): number => (box[1][k] ?? 0) - (box[0][k] ?? 0);

/** True when two boxes read as one block (see BLOCK_GAP and BLOCK_OVERLAP). */
export function pairReadsAsOne(one: Box3, two: Box3): boolean {
  for (let k = 0; k < 3; k++) {
    const gap = Math.max((two[0][k] ?? 0) - (one[1][k] ?? 0), (one[0][k] ?? 0) - (two[1][k] ?? 0));
    if (gap > BLOCK_GAP * Math.min(lengthOf(one, k), lengthOf(two, k))) continue;
    let lined = true;
    for (let j = 0; j < 3 && lined; j++) {
      if (j === k) continue;
      const overlap = Math.min(one[1][j] ?? 0, two[1][j] ?? 0) - Math.max(one[0][j] ?? 0, two[0][j] ?? 0);
      lined = overlap >= BLOCK_OVERLAP * Math.max(lengthOf(one, j), lengthOf(two, j));
    }
    if (lined) return true;
  }
  return false;
}

/**
 * For each box of a list of pieces drawn in the same colour: true when it reads as one block with
 * at least one other piece of the list. An empty box (a piece with no shape) reads as nothing.
 * Every pair is tried once, so it is for a step's pieces or a row's, not for the whole model.
 */
export function readAsOne(boxes: readonly (Box3 | null)[]): boolean[] {
  const out = boxes.map(() => false);
  for (let a = 0; a < boxes.length; a++) {
    const one = boxes[a];
    if (!one || !(lengthOf(one, 0) >= 0)) continue;
    for (let b = a + 1; b < boxes.length; b++) {
      const two = boxes[b];
      if (!two || !(lengthOf(two, 0) >= 0)) continue;
      if (pairReadsAsOne(one, two)) out[a] = out[b] = true;
    }
  }
  return out;
}
