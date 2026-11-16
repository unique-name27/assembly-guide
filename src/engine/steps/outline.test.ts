import { describe, expect, it } from 'vitest';
import { boxMeetsOutline, insideOutline, outlineOf } from './outline';

/** A board seen at an angle: a slanted four-sided shape whose upright rectangle runs from 89,17 to 231,80. */
const BOARD = [120, 17, 231, 30, 200, 80, 89, 62];

describe('outlineOf', () => {
  it('is the tightest line round the points: points inside it are left out', () => {
    const outline = outlineOf([...BOARD, 150, 40, 160, 50, 130, 30]);
    expect(outline.length).toBe(8);
    const corners = new Set<string>();
    for (let at = 0; at < outline.length; at += 2) corners.add(`${outline[at]},${outline[at + 1]}`);
    expect(corners).toEqual(new Set(['120,17', '231,30', '200,80', '89,62']));
  });

  it('goes round once: every point of the set is inside it or on it', () => {
    const points = [0, 0, 10, 0, 10, 10, 0, 10, 5, 5, 5, 0, 10, 5, 2, 9];
    const outline = outlineOf(points);
    for (let at = 0; at < points.length; at += 2) expect(insideOutline(outline, points[at] ?? 0, points[at + 1] ?? 0)).toBe(true);
    expect(insideOutline(outline, 11, 5)).toBe(false);
    expect(insideOutline(outline, 5, -1)).toBe(false);
  });

  it('gives what there is for one point, the same point twice, and points on one line', () => {
    expect(outlineOf([])).toEqual([]);
    expect(outlineOf([3, 4])).toEqual([3, 4]);
    expect(outlineOf([3, 4, 3, 4])).toEqual([3, 4]);
    expect(outlineOf([0, 0, 5, 5, 10, 10])).toEqual([0, 0, 10, 10]);
  });
});

describe('boxMeetsOutline', () => {
  const outline = outlineOf(BOARD);

  it('a tag in the empty corner of the upright rectangle round a slanted board is clear of the board', () => {
    // Inside the rectangle 89,17 to 231,80, and over none of the board: its upper left corner is empty.
    expect(boxMeetsOutline(outline, 60, 5, 104, 25)).toBe(false);
    // And the lower right one.
    expect(boxMeetsOutline(outline, 222, 70, 300, 90)).toBe(false);
  });

  it('a tag over a corner of the board lies over it, though it covers no spot dotted over the board', () => {
    // Over the corner at 120,17 alone: the middles of the board and of its parts are all far from it.
    expect(boxMeetsOutline(outline, 60, 11, 125, 31)).toBe(true);
    // Across an edge, with no corner of either inside the other.
    expect(boxMeetsOutline(outline, 150, 0, 170, 100)).toBe(true);
  });

  it('a tag wholly inside the board, and a board wholly inside a tag, both count', () => {
    expect(boxMeetsOutline(outline, 150, 40, 170, 50)).toBe(true);
    expect(boxMeetsOutline(outline, 0, 0, 400, 400)).toBe(true);
  });

  it('nothing lies over a piece that is not on the picture', () => {
    expect(boxMeetsOutline([], 0, 0, 10, 10)).toBe(false);
  });

  it('a piece seen edge on (a line) is still met by a tag across it', () => {
    const line = outlineOf([0, 0, 50, 50, 100, 100]);
    expect(boxMeetsOutline(line, 40, 40, 60, 60)).toBe(true);
    expect(boxMeetsOutline(line, 60, 0, 100, 30)).toBe(false);
  });
});
