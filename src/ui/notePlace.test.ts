import { describe, expect, it } from 'vitest';
import type { Rect } from './marker';
import { NOTE_CLEAR_PX, NOTE_EDGE_PX, notePlace } from './notePlace';

const box = (x: number, y: number, half = 13): Rect => ({ left: x - half, top: y - half, right: x + half, bottom: y + half });
const over = (a: Rect, b: Rect): boolean => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const placed = (place: { left: number; top: number }, size: { width: number; height: number }): Rect => ({ left: place.left, top: place.top, right: place.left + size.width, bottom: place.top + size.height });

describe('the note about numbers behind a part', () => {
  const wide = { width: 200, height: 24 };
  const narrow = { width: 150, height: 38 };

  it('stands at an edge of the free area, inside it, clear of every mark, as near to its numbers as there is room', () => {
    // A wide window: the panel at the left, the dock at the bottom; the dashed 7 low at the left under 3 and 9, 5 and 8 along the bottom.
    const area = { left: 320, top: 0, right: 960, bottom: 410 };
    const taken = [box(455, 387, 20), box(653, 352, 20), box(840, 338, 20), box(453, 322, 20), box(453, 267, 20), box(624, 247, 20), { left: 366, top: 13, right: 484, bottom: 55 }];
    const place = notePlace(area, [wide, narrow], taken, { x: 455, y: 387 });
    if (!place) throw new Error('no place');
    expect(place.size).toBe(0);
    const at = placed(place, wide);
    expect(at.left).toBeGreaterThanOrEqual(area.left + NOTE_EDGE_PX);
    expect(at.right).toBeLessThanOrEqual(area.right - NOTE_EDGE_PX);
    expect(at.bottom).toBeLessThanOrEqual(area.bottom - NOTE_EDGE_PX);
    for (const each of taken) expect(over(at, { left: each.left - NOTE_CLEAR_PX + 0.01, top: each.top - NOTE_CLEAR_PX + 0.01, right: each.right + NOTE_CLEAR_PX - 0.01, bottom: each.bottom + NOTE_CLEAR_PX - 0.01 })).toBe(false);
    // At the bottom edge, beside the 7: the first clear place to its right.
    expect(at.bottom).toBe(area.bottom - NOTE_EDGE_PX);
    expect(at.left).toBeGreaterThanOrEqual(475 + NOTE_CLEAR_PX);
    expect(at.left).toBeLessThan(475 + NOTE_CLEAR_PX + 8);
    // With the 5 lower down, in the way there: still the bottom edge, past the 5; not the left edge, where it would lie over the piece in hand.
    const lower = taken.map((each, index) => (index === 1 ? box(653, 366, 20) : each));
    const past = notePlace(area, [wide, narrow], lower, { x: 455, y: 387 });
    expect(past?.top).toBe(area.bottom - NOTE_EDGE_PX - wide.height);
    expect(past?.left).toBeGreaterThanOrEqual(673 + NOTE_CLEAR_PX);
    // The same marks in, the same place out.
    expect(notePlace(area, [wide, narrow], taken, { x: 455, y: 387 })).toEqual(place);
  });

  it('is drawn on two lines where one line finds no room (the strip of picture of a small phone, the tag in its top corner)', () => {
    const area = { left: 0, top: 0, right: 320, bottom: 140 };
    // Nine numbers across the middle and the bottom, the tag "Seen from the rear" at the top left.
    const taken = [box(88, 88), box(96, 115), box(124, 121), box(146, 74), box(159, 99), box(177, 121), box(196, 62), box(212, 86), box(232, 109), { left: 22, top: 5, right: 142, bottom: 24 }];
    const place = notePlace(area, [wide, narrow], taken, { x: 103, y: 108 });
    if (!place) throw new Error('no place');
    expect(place.size).toBe(1);
    const at = placed(place, narrow);
    for (const each of taken) expect(over(at, each)).toBe(false);
    expect(at.top).toBe(NOTE_EDGE_PX);
    expect(at.right).toBeLessThanOrEqual(320 - NOTE_EDGE_PX);
  });

  it('finds room in its short form where the full words find none (a small phone once the piece is down: the tag in the middle of the top edge)', () => {
    // 320 x 568, step 1 played or paused part-way: the strip of picture, nine small numbers, the tag "Seen from the rear" at the middle of the top.
    const area = { left: 0, top: 0, right: 320, bottom: 140 };
    const room = (x: number, y: number): Rect => ({ left: x - 13, top: y - 12, right: x + 13, bottom: y + 12 });
    const tag = { left: 68, top: 5, right: 180, bottom: 24 };
    const taken = [room(92, 88), room(97, 114), room(125, 121), room(145, 75), room(160, 99), room(177, 121), room(197, 62), room(212, 86), room(232, 109), tag];
    const near = { x: 105, y: 108 };
    // The full words, on one line (202 x 24) and on two (144 x 38, as measured in the browser): no edge has room for either.
    const full = [{ width: 202, height: 24 }, { width: 144, height: 38 }];
    expect(notePlace(area, full, taken, near)).toBeNull();
    // The short form, "3 7 9 behind" (114 x 24): at the top edge, right of the tag, clear of the 6 under it.
    const short = { width: 114, height: 24 };
    const place = notePlace(area, [short], taken, near);
    if (!place) throw new Error('no place for the short form');
    const at = placed(place, short);
    // (Where the browser puts it there: 188, 4.)
    expect(place).toEqual({ left: 188, top: NOTE_EDGE_PX, size: 0 });
    expect(at.left).toBeGreaterThanOrEqual(tag.right + NOTE_CLEAR_PX);
    expect(at.right).toBeLessThanOrEqual(320 - NOTE_EDGE_PX);
    for (const each of taken) expect(over(at, { left: each.left - NOTE_CLEAR_PX + 0.01, top: each.top - NOTE_CLEAR_PX + 0.01, right: each.right + NOTE_CLEAR_PX - 0.01, bottom: each.bottom + NOTE_CLEAR_PX - 0.01 })).toBe(false);
  });

  it('is left out when no place at an edge is clear: a number is never covered', () => {
    const area = { left: 0, top: 0, right: 200, bottom: 60 };
    expect(notePlace(area, [wide, narrow], [box(100, 30, 20)], { x: 100, y: 30 })).toBeNull();
    // ...and when the area is smaller than the note.
    expect(notePlace({ left: 0, top: 0, right: 120, bottom: 30 }, [wide, narrow], [], { x: 10, y: 10 })).toBeNull();
    expect(notePlace(area, [], [], { x: 10, y: 10 })).toBeNull();
  });

  it('with nothing in the way goes to the bottom edge, under its numbers; to the top edge when the bottom has no room; to a side only then', () => {
    const area = { left: 0, top: 0, right: 600, bottom: 400 };
    expect(notePlace(area, [wide], [], { x: 590, y: 10 })).toEqual({ left: 600 - NOTE_EDGE_PX - wide.width, top: 400 - NOTE_EDGE_PX - wide.height, size: 0 });
    const along = { left: 0, top: 360, right: 600, bottom: 400 };
    expect(notePlace(area, [wide], [along], { x: 590, y: 10 })).toEqual({ left: 600 - NOTE_EDGE_PX - wide.width, top: NOTE_EDGE_PX, size: 0 });
    const side = notePlace(area, [wide], [along, { left: 0, top: 0, right: 600, bottom: 40 }], { x: 590, y: 10 });
    expect(side?.left).toBe(600 - NOTE_EDGE_PX - wide.width);
    expect(side?.top).toBeGreaterThanOrEqual(40 + NOTE_CLEAR_PX);
  });
});
