// How the rings on marked pieces are drawn: a ring round a piece on its own, a pin on a piece too
// big to ring, and pins on pieces that stand so close together that their rings would cover each other.
import { describe, expect, it } from 'vitest';
import { PIN_RADIUS, RING_GAP, RING_MAX_RADIUS, RING_MIN_RADIUS } from '../marker';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { GROUP_PIN_RADIUS, MARK_CLEAR, MARK_GROUP_PX, MARK_LINE_PX, MARK_RING_MOST, PIN_REACH, plateSpots, RING_CLEAR, RING_SMALLEST, ringOf, ringsOf, SHOWN_CLEAR, SHOWN_LINE_PX, SHOWN_PIN_RADIUS, SHOWN_RING_LEAST, SHOWN_RING_SMALLEST, type RingShape, type RingSpot } from './rings';

const at = (x: number, y: number, radius: number, visible = true, behind = false, onSpot = false): RingSpot => ({ x, y, radius, visible, behind, onSpot });

/**
 * The pairs of marks drawn (by their places in the list) whose LINES come nearer than MARK_CLEAR to
 * each other, as the page draws them: half of each line lies outside its circle, and the line of the
 * mark on show (`shown`) is the wider one.
 */
const clearOf = (spots: readonly RingSpot[], drawn: readonly RingShape[], shown = -1): string[] => {
  const out: string[] = [];
  const marks = drawn.map((shape, index) => ({ shape, index, spot: spots[index] })).filter(({ shape, spot }) => !!spot && spot.visible && !shape.hidden);
  const rim = (mark: { shape: RingShape; index: number }) => mark.shape.radius + (mark.index === shown ? SHOWN_LINE_PX : MARK_LINE_PX) / 2;
  for (const one of marks) {
    for (const other of marks) {
      if (other.index <= one.index || !one.spot || !other.spot) continue;
      const apart = Math.hypot((other.shape.x ?? other.spot.x) - (one.shape.x ?? one.spot.x), (other.shape.y ?? other.spot.y) - (one.shape.y ?? one.spot.y));
      if (apart < rim(one) + rim(other) + MARK_CLEAR - 1e-6) out.push(`${one.index}+${other.index}: ${apart.toFixed(2)} px apart, radii ${one.shape.radius} and ${other.shape.radius}`);
    }
  }
  return out;
};

describe('the ring of one piece', () => {
  it('goes round the piece with a little room, and never gets smaller than can be seen', () => {
    expect(ringOf({ radius: 30 })).toEqual({ kind: 'ring', radius: 30 + RING_GAP });
    expect(ringOf({ radius: 2 })).toEqual({ kind: 'ring', radius: RING_MIN_RADIUS });
  });

  it('is a pin on the middle of a piece too big to ring', () => {
    expect(ringOf({ radius: RING_MAX_RADIUS })).toEqual({ kind: 'pin', radius: PIN_RADIUS });
    expect(ringOf({ radius: RING_MAX_RADIUS - RING_GAP })).toEqual({ kind: 'ring', radius: RING_MAX_RADIUS });
  });
});

describe('the rings of several pieces', () => {
  it('pieces that stand apart each keep their ring', () => {
    const spots = [at(100, 100, 8), at(160, 100, 8), at(220, 100, 8)];
    expect(ringsOf(spots)).toEqual(spots.map(ringOf));
    expect(ringsOf(spots).every((shape) => shape.kind === 'ring')).toBe(true);
  });

  it('eight boards side by side, each of which a ring would cover its neighbours: eight pins, one on each', () => {
    // As the eight GPU modules stand in the picture: about 30 px apart, each about 90 px to its corners.
    const boards = Array.from({ length: 8 }, (_, index) => at(600 + index * 28, 250 - index * 22, 84 - index * 2));
    expect(boards.map(ringOf).every((shape) => shape.kind === 'ring')).toBe(true);
    const drawn = ringsOf(boards);
    expect(drawn.length).toBe(8);
    expect(drawn).toEqual(boards.map(() => ({ kind: 'pin', radius: PIN_RADIUS })));
  });

  it('only the ring that would hold another piece\'s middle becomes a pin', () => {
    // A big piece with a small one beside its middle, and a third far away.
    const drawn = ringsOf([at(300, 300, 60), at(330, 300, 5), at(700, 300, 5)]);
    expect(drawn.map((shape) => shape.kind)).toEqual(['pin', 'ring', 'ring']);
    expect(drawn[1]).toEqual({ kind: 'ring', radius: RING_MIN_RADIUS });
  });

  it('a piece that is out of the picture crowds nobody, and is left as it would be alone', () => {
    // (30 px: a ring that is not too wide to be drawn as one among several marks, see the next tests.)
    const drawn = ringsOf([at(300, 300, 30), at(310, 300, 30, false)]);
    expect(drawn).toEqual([ringOf({ radius: 30 }), ringOf({ radius: 30 })]);
  });

  it('a ring is never so wide that it holds mostly other parts: a wider one is a pin', () => {
    expect(ringsOf([at(300, 300, MARK_RING_MOST - RING_GAP)])).toEqual([{ kind: 'ring', radius: MARK_RING_MOST }]);
    expect(ringsOf([at(300, 300, MARK_RING_MOST - RING_GAP + 1)])).toEqual([{ kind: 'pin', radius: PIN_RADIUS }]);
    expect(ringsOf([at(300, 300, 60), at(700, 300, 5)]).map((shape) => shape.kind)).toEqual(['pin', 'ring']);
    for (const shape of ringsOf(Array.from({ length: 24 }, (_, index) => at(40 + index * 37, 200, 4 + index * 5)))) {
      if (shape.kind === 'ring') expect(shape.radius).toBeLessThanOrEqual(MARK_RING_MOST);
    }
  });

  it('a piece that is behind another part gets a small ring where it is, whatever its size', () => {
    expect(ringsOf([at(300, 300, 60, true, true), at(700, 300, 5, true, true), at(900, 300, 5)])).toEqual([
      { kind: 'ring', radius: RING_MIN_RADIUS },
      { kind: 'ring', radius: RING_MIN_RADIUS },
      { kind: 'ring', radius: RING_MIN_RADIUS },
    ]);
  });

  it('the piece on show always gets a ring, big enough to stand out among pins', () => {
    const boards = Array.from({ length: 8 }, (_, index) => at(600 + index * 28, 250 - index * 22, 84 - index * 2));
    const drawn = ringsOf(boards, 1);
    expect(drawn.map((shape) => shape.kind)).toEqual(['pin', 'ring', 'pin', 'pin', 'pin', 'pin', 'pin', 'pin']);
    expect(drawn[1]).toEqual({ kind: 'ring', radius: SHOWN_RING_LEAST });
    // A small screw on show: its ring grows to the same size; a piece that has a bigger ring keeps it.
    expect(ringsOf([at(100, 100, 3), at(400, 100, 3)], 0)[0]).toEqual({ kind: 'ring', radius: SHOWN_RING_LEAST });
    expect(ringsOf([at(100, 100, 30), at(400, 100, 3)], 0)[0]).toEqual({ kind: 'ring', radius: 30 + RING_GAP });
    expect(ringsOf([at(100, 100, 3, true, true), at(400, 100, 3)], 0)[0]).toEqual({ kind: 'ring', radius: SHOWN_RING_LEAST });
    // Two pieces behind another part whose rings would cross: both shrink (drawn dashed by the page); with no room for that, both are pins.
    expect(ringsOf([at(100, 100, 30, true, true), at(120, 100, 30, true, true)])).toEqual([
      { kind: 'ring', radius: RING_SMALLEST },
      { kind: 'ring', radius: RING_SMALLEST },
    ]);
    // (16 px apart two pins of 9 px would lie on one another: each is moved 3 px out, along the line through them, so that
    // their lines, 1 px outside each circle, keep MARK_CLEAR.)
    expect(ringsOf([at(100, 100, 30, true, true), at(116, 100, 30, true, true)])).toEqual([
      { kind: 'pin', radius: PIN_RADIUS, x: expect.closeTo(97, 1), y: 100 },
      { kind: 'pin', radius: PIN_RADIUS, x: expect.closeTo(119, 1), y: 100 },
    ]);
  });

  it('small rings that would cross shrink before they become pins: screws 20 to 27 px apart keep rings that show them, and are no knot', () => {
    // Each ring is 14 px in radius: 28 px between two middles is the least at which they do not cross as they are.
    for (const gap of [20, 24, 27]) {
      const spots = [at(600, 200, 3), at(600 + gap, 200, 3), at(600, 200 + gap, 3)];
      const drawn = ringsOf(spots);
      expect(drawn.map((shape) => shape.kind), `gap ${gap}`).toEqual(['ring', 'ring', 'ring']);
      // A ring that gave way holds its screw (3 px), is at least RING_SMALLEST, and keeps RING_CLEAR from the next.
      for (const shape of drawn) expect(shape.radius, `gap ${gap}`).toBeGreaterThanOrEqual(RING_SMALLEST);
      expect((drawn[0]?.radius ?? 0) + (drawn[1]?.radius ?? 0), `gap ${gap}`).toBeLessThanOrEqual(gap - RING_CLEAR);
      expect((drawn[0]?.radius ?? 0) + (drawn[2]?.radius ?? 0), `gap ${gap}`).toBeLessThanOrEqual(gap - RING_CLEAR);
    }
    // Closer than two rings of RING_SMALLEST with their clearance: pins, as before (a row of pins can be counted, a knot cannot);
    // pins of screws that would lie on one another cannot be moved off such small pieces, and are one mark with their count.
    for (const gap of [13, 16, 19]) {
      const drawn = ringsOf([at(600, 200, 3), at(600 + gap, 200, 3), at(600, 200 + gap, 3)]);
      expect(drawn.map((shape) => shape.kind), `gap ${gap}`).toEqual(['pin', 'pin', 'pin']);
      expect(drawn.filter((shape) => !shape.hidden).reduce((sum, shape) => sum + (shape.count ?? 1), 0), `gap ${gap}`).toBe(3);
    }
    expect(ringsOf([at(600, 200, 3), at(613, 200, 3), at(600, 213, 3)])[0]).toEqual({ kind: 'pin', radius: GROUP_PIN_RADIUS, count: 3, x: 1813 / 3, y: 613 / 3 });
    // (Two whole rings of 14 px need 32 px between their middles: 28 for the two, half of each 2 px line, and MARK_CLEAR between
    // the lines. At 31 px they shrink a little.)
    expect(RING_CLEAR).toBe(MARK_CLEAR + MARK_LINE_PX);
    expect(ringsOf([at(600, 200, 3), at(632, 200, 3)])).toEqual([ringOf({ radius: 3 }), ringOf({ radius: 3 })]);
    expect(ringsOf([at(600, 200, 3), at(631, 200, 3)])).toEqual([{ kind: 'ring', radius: 13 }, { kind: 'ring', radius: 13 }]);
    // A ring never shrinks so far that it no longer holds its piece: a piece of 12 px with a neighbour 24 px away gets a pin.
    expect(ringsOf([at(600, 200, 12), at(624, 200, 12)]).map((shape) => shape.kind)).toEqual(['pin', 'pin']);
    // A dashed ring that would cross a solid one: both give way; no ring is left that crosses another mark.
    const mixed = [at(600, 200, 3, true, true), at(622, 200, 3), at(700, 200, 3)];
    expect(ringsOf(mixed)).toEqual([{ kind: 'ring', radius: 9 }, { kind: 'ring', radius: 9 }, ringOf({ radius: 3 })]);
    const grid = Array.from({ length: 9 }, (_, index) => at(610 + (index % 3) * 25, 195 + Math.floor(index / 3) * 26, 3, true, index % 2 === 0));
    const drawn = ringsOf(grid);
    expect(drawn.every((shape) => shape.kind === 'ring' && shape.radius >= RING_SMALLEST)).toBe(true);
    grid.forEach((a, i) => grid.forEach((b, j) => {
      if (j > i) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual((drawn[i]?.radius ?? 0) + (drawn[j]?.radius ?? 0));
    }));
  });

  it('the ring of the piece on show holds no neighbour: it shrinks to the room it has, and with no room it is a bigger pin', () => {
    // Modules 33 px apart: pins of 9 px beside it leave 33 - 9 - 5 = 19 px (SHOWN_CLEAR: 2 px between the lines, and half of
    // its own 4 px line and of the pin's 2 px line).
    expect(SHOWN_CLEAR).toBe(MARK_CLEAR + (MARK_LINE_PX + SHOWN_LINE_PX) / 2);
    const row = Array.from({ length: 4 }, (_, index) => at(600 + index * 33, 200, 80));
    expect(ringsOf(row, 1)[1]).toEqual({ kind: 'ring', radius: SHOWN_RING_LEAST });
    // 27 px apart: 13 px of room, a smaller ring.
    const closer = Array.from({ length: 4 }, (_, index) => at(600 + index * 27, 200, 80));
    expect(ringsOf(closer, 1)[1]).toEqual({ kind: 'ring', radius: 27 - PIN_RADIUS - SHOWN_CLEAR });
    expect(27 - PIN_RADIUS - SHOWN_CLEAR).toBeGreaterThanOrEqual(SHOWN_RING_SMALLEST);
    expect(clearOf(closer, ringsOf(closer, 1), 1)).toEqual([]);
    // 15 px apart, as the eight GPU modules stand seen from the side: no room for a ring that holds no neighbour.
    const tight = Array.from({ length: 4 }, (_, index) => at(600 + index * 15, 200, 80));
    const drawn = ringsOf(tight, 1);
    expect(drawn[1]).toMatchObject({ kind: 'pin', radius: SHOWN_PIN_RADIUS });
    expect(drawn[0]).toMatchObject({ kind: 'pin', radius: PIN_RADIUS });
    // (The pins are moved apart along the row, and keep their order.)
    expect(clearOf(tight, drawn, 1)).toEqual([]);
    expect(drawn.map((shape, index) => shape.x ?? tight[index]?.x ?? 0)).toEqual([...drawn.map((shape, index) => shape.x ?? tight[index]?.x ?? 0)].sort((a, b) => a - b));
    // Whatever the spacing, no other mark has its middle inside the mark of the piece on show, and no two marks touch.
    for (const gap of [13, 15, 18, 22, 26, 30, 40]) {
      const spots = Array.from({ length: 5 }, (_, index) => at(600 + index * gap, 200, 80));
      const shapes = ringsOf(spots, 2);
      const mine = shapes[2];
      if (!mine) throw new Error('no shape');
      const mineAt = mine.x ?? spots[2]?.x ?? 0;
      spots.forEach((spot, index) => {
        if (index !== 2 && !shapes[index]?.hidden) expect(Math.abs((shapes[index]?.x ?? spot.x) - mineAt), `gap ${gap}`).toBeGreaterThanOrEqual(mine.radius);
      });
      expect(clearOf(spots, shapes, 2), `gap ${gap}`).toEqual([]);
    }
  });

  it('a ring beside the piece on show does not cross its mark either: it becomes a pin, and the piece on show takes the room', () => {
    // Two heatsinks 32 px apart, each of which would get a ring of 43 px.
    const drawn = ringsOf([at(500, 200, 37), at(532, 200, 37)], 0);
    expect(drawn).toEqual([
      { kind: 'ring', radius: SHOWN_RING_LEAST },
      { kind: 'pin', radius: PIN_RADIUS },
    ]);
    // 29 px apart: the ring of the piece on show takes the room it has, its line 2 px clear of the pin's.
    expect(ringsOf([at(500, 200, 37), at(529, 200, 37)], 0)[0]).toEqual({ kind: 'ring', radius: 29 - PIN_RADIUS - SHOWN_CLEAR });
    // Far apart, both keep their rings.
    expect(ringsOf([at(500, 200, 37), at(700, 200, 37)], 0).map((shape) => shape.kind)).toEqual(['ring', 'ring']);
  });

  it('marks that stand closer together than a pin is wide are one mark with their count', () => {
    // Sixteen memory modules on a phone: two banks of eight, the modules 5 px apart.
    const bank = (x: number) => Array.from({ length: 8 }, (_, index) => at(x + index * 5, 120 + index * 2, 40));
    const drawn = ringsOf([...bank(100), ...bank(220)]);
    const marks = drawn.filter((shape) => !shape.hidden);
    expect(marks.length).toBe(2);
    expect(marks.map((shape) => shape.count)).toEqual([8, 8]);
    expect(marks.every((shape) => shape.kind === 'pin' && shape.radius === GROUP_PIN_RADIUS)).toBe(true);
    // The first of each group carries the mark, at the middle of the group.
    expect(drawn[0]).toEqual({ kind: 'pin', radius: GROUP_PIN_RADIUS, count: 8, x: 117.5, y: 127 });
    expect(drawn[8]?.count).toBe(8);
    expect(drawn.filter((shape) => shape.hidden).length).toBe(14);
    // Every piece is counted once.
    expect(marks.reduce((sum, shape) => sum + (shape.count ?? 1), 0)).toBe(16);
    // 12 px apart or more: each keeps its own mark.
    expect(ringsOf([at(100, 100, 40), at(100 + MARK_GROUP_PX, 100, 40)]).some((shape) => shape.hidden || shape.count !== undefined)).toBe(false);
  });

  it('pieces in plain sight and pieces behind other parts are never drawn as one mark, and the piece on show keeps its own', () => {
    const heap = [at(100, 100, 40), at(104, 100, 40, true, true), at(108, 100, 40), at(112, 100, 40, true, true)];
    const drawn = ringsOf(heap);
    expect(drawn.map((shape) => shape.count ?? (shape.hidden ? 0 : 1))).toEqual([2, 2, 0, 0]);
    const withShown = ringsOf([at(100, 100, 40), at(104, 100, 40), at(108, 100, 40)], 1);
    expect(withShown[1]).toMatchObject({ kind: 'pin', radius: SHOWN_PIN_RADIUS });
    expect(withShown[0]?.count).toBe(2);
    expect(withShown[2]?.hidden).toBe(true);
    // (The mark of the group and the mark of the piece on show stood on one spot: they are moved apart, each on its own pieces.)
    expect(clearOf([at(100, 100, 40), at(104, 100, 40), at(108, 100, 40)], withShown, 1)).toEqual([]);
  });

  it('a piece whose middle is covered while enough of it is in sight gets a pin on the spot the engine names', () => {
    expect(ringsOf([at(300, 300, 20, true, false, true), at(700, 300, 5)])).toEqual([
      { kind: 'pin', radius: PIN_RADIUS },
      { kind: 'ring', radius: RING_MIN_RADIUS },
    ]);
  });

  it('a pin for a piece whose middle is not on the piece (a cable, a bracket) stands on the spot the engine names; its ring stays round its middle', () => {
    const cable = (radius: number): RingSpot => ({ x: 300, y: 300, radius, visible: true, pin: { x: 280, y: 322 } });
    // Small enough to ring, with nothing near: a ring round its middle.
    expect(ringsOf([cable(20)])).toEqual([{ kind: 'ring', radius: 20 + RING_GAP }]);
    // Too wide to ring among other marks: a pin, on the piece.
    expect(ringsOf([cable(60)])).toEqual([{ kind: 'pin', radius: PIN_RADIUS, x: 280, y: 322 }]);
    // Its ring would cross a neighbour's: a pin, on the piece.
    expect(ringsOf([cable(20), at(320, 300, 20)])[0]).toEqual({ kind: 'pin', radius: PIN_RADIUS, x: 280, y: 322 });
    // A thin piece (a cable): its pin is hollow, so that a plate does not cover what is in sight of it. Its ring is a ring as any.
    expect(ringsOf([{ ...cable(60), thin: true }])).toEqual([{ kind: 'pin', radius: PIN_RADIUS, x: 280, y: 322, hollow: true }]);
    expect(ringsOf([{ ...cable(20), thin: true }])).toEqual([{ kind: 'ring', radius: 20 + RING_GAP }]);
  });

  it('the plate of a mark goes to the corner of its mark that is furthest from the other marks and plates', () => {
    const plate = { width: 26, height: 26 };
    // Alone: up and to the right, where a number has always stood.
    const alone = plateSpots([{ x: 300, y: 300, radius: 18 }], [{ mark: 0, ...plate }]);
    expect(alone[0]?.x).toBeGreaterThan(300);
    expect((alone[0]?.y ?? 0) + plate.height).toBeLessThan(300);
    // A neighbour up and to the right (the next module of a row): the plate goes to another corner, and lies over no mark.
    const marks = [{ x: 300, y: 300, radius: 18 }, { x: 328, y: 278, radius: 9 }, { x: 272, y: 322, radius: 9 }];
    const [spot] = plateSpots(marks, [{ mark: 0, ...plate }]);
    if (!spot) throw new Error('no place');
    const toMark = (mark: { x: number; y: number; radius: number }): number => Math.hypot(Math.max(spot.x - mark.x, 0, mark.x - spot.x - plate.width), Math.max(spot.y - mark.y, 0, mark.y - spot.y - plate.height)) - mark.radius;
    expect(toMark(marks[1] ?? marks[0]!)).toBeGreaterThan(0);
    expect(toMark(marks[2] ?? marks[0]!)).toBeGreaterThan(0);
    expect(toMark(marks[0]!)).toBeLessThan(6);
    // Two marks side by side, each with its count: the plates go to the outer sides, each nearer to its own mark, and do not lie on one another.
    const pair = [{ x: 150, y: 200, radius: 11 }, { x: 176, y: 200, radius: 11 }];
    const counts = plateSpots(pair, [{ mark: 0, width: 26, height: 20 }, { mark: 1, width: 26, height: 20 }]);
    const [left, right] = counts;
    if (!left || !right) throw new Error('no places');
    expect(left.x + 26).toBeLessThanOrEqual(150);
    expect(right.x).toBeGreaterThanOrEqual(176);
    expect(left.x + 26 <= right.x || right.x + 26 <= left.x || left.y + 20 <= right.y || right.y + 20 <= left.y).toBe(true);
    // A corner outside the picture is not taken while another is inside it.
    const edge = plateSpots([{ x: 395, y: 10, radius: 9 }], [{ mark: 0, ...plate }], { width: 400, height: 300 });
    expect(edge[0]?.y).toBeGreaterThanOrEqual(0);
    expect((edge[0]?.x ?? 0) + plate.width).toBeLessThanOrEqual(400);
    expect(plateSpots([null], [{ mark: 0, ...plate }])).toEqual([{ x: 0, y: 0 }]);
  });

  it('two pins further apart than MARK_GROUP_PX but nearer than their two radii (the two heatsinks on a small phone) are moved apart, just far enough, and keep their order', () => {
    // As the two heatsinks stand at 320 x 568 seen from the side: big pieces, their middles 15 px apart.
    const pair = [at(150, 260, 60), at(162, 251, 60)];
    const drawn = ringsOf(pair);
    expect(drawn.map((shape) => shape.kind)).toEqual(['pin', 'pin']);
    expect(drawn.some((shape) => shape.hidden || shape.count !== undefined)).toBe(false);
    expect(clearOf(pair, drawn)).toEqual([]);
    const [a, b] = drawn;
    if (!a || !b) throw new Error('no shapes');
    const apart = Math.hypot((b.x ?? 0) - (a.x ?? 0), (b.y ?? 0) - (a.y ?? 0));
    // Just far enough: two radii, the half of each line outside its circle, and MARK_CLEAR between the lines; no more.
    expect(apart).toBeCloseTo(2 * PIN_RADIUS + MARK_LINE_PX + MARK_CLEAR, 1);
    // With one of them on show (its pin bigger, its line twice as wide), as "Show in the picture" leaves them: their lines too
    // are MARK_CLEAR apart, not touching.
    const onShow = ringsOf(pair, 0);
    expect(onShow.map((shape) => [shape.kind, shape.radius])).toEqual([
      ['pin', SHOWN_PIN_RADIUS],
      ['pin', PIN_RADIUS],
    ]);
    expect(clearOf(pair, onShow, 0)).toEqual([]);
    const between = Math.hypot((onShow[1]?.x ?? 0) - (onShow[0]?.x ?? 0), (onShow[1]?.y ?? 0) - (onShow[0]?.y ?? 0));
    expect(between).toBeCloseTo(SHOWN_PIN_RADIUS + PIN_RADIUS + (SHOWN_LINE_PX + MARK_LINE_PX) / 2 + MARK_CLEAR, 1);
    // Along the line through their middles: each moved by the same amount, the left one to the left, and each still on its piece.
    expect(a.x ?? 0).toBeLessThan(150);
    expect(b.x ?? 0).toBeGreaterThan(162);
    expect(Math.hypot((a.x ?? 0) - 150, (a.y ?? 0) - 260)).toBeCloseTo(Math.hypot((b.x ?? 0) - 162, (b.y ?? 0) - 251), 5);
    expect(((a.y ?? 0) - 260) / ((a.x ?? 0) - 150)).toBeCloseTo(-9 / 12, 5);
    expect(Math.hypot((a.x ?? 0) - 150, (a.y ?? 0) - 260)).toBeLessThanOrEqual(PIN_REACH * 60);
  });

  it('a pin that cannot be moved far enough while it stays on its piece is one mark with its neighbour, with their count', () => {
    // Two pieces of 10 px whose rings would cross, middles 13 px apart: pins of 9 px, which may move 3 px each, and need 7 more.
    const drawn = ringsOf([at(300, 300, 10), at(313, 300, 10)]);
    expect(drawn).toEqual([{ kind: 'pin', radius: GROUP_PIN_RADIUS, count: 2, x: 306.5, y: 300 }, { kind: 'pin', radius: 0, hidden: true }]);
    // A pin on a spot the engine found in sight (the middle of its piece is covered) is not moved: beside it may be another part.
    const onSpot = [at(300, 300, 60, true, false, true), at(314, 300, 60)];
    const shapes = ringsOf(onSpot);
    expect(shapes[0]).toEqual({ kind: 'pin', radius: PIN_RADIUS });
    expect(shapes[1]).toEqual({ kind: 'pin', radius: PIN_RADIUS, x: expect.closeTo(322, 1), y: 300 });
    expect(clearOf(onSpot, shapes)).toEqual([]);
  });

  it('a ring is never moved off its piece: one that would touch a mark shrinks, and a pin pushed towards it gives way on its own', () => {
    // A small screw with its ring (14 px), and a big board whose middle is 24 px away: the ring would come within 1 px of the
    // board's pin, and shrinks (keeping RING_CLEAR); the pin stays on the middle of the board.
    const spots = [at(300, 300, 3), at(324, 300, 80)];
    const drawn = ringsOf(spots);
    expect(drawn).toEqual([{ kind: 'ring', radius: 24 - PIN_RADIUS - RING_CLEAR }, { kind: 'pin', radius: PIN_RADIUS }]);
    // Two pins too close beside a ring: the pins move apart, the one beside the ring away from it; the ring stays where it is.
    const row = [at(300, 300, 3), at(330, 300, 80), at(342, 300, 80)];
    const shapes = ringsOf(row);
    expect(shapes[0]).toMatchObject({ kind: 'ring' });
    expect(shapes[0]?.x).toBeUndefined();
    expect(clearOf(row, shapes)).toEqual([]);
  });

  it('pieces in plain sight and pieces behind other parts, and the piece on show, are never made one mark: the other mark is moved clear', () => {
    const mixed = [at(300, 300, 10), at(310, 300, 10, true, true)];
    const drawn = ringsOf(mixed);
    expect(drawn.some((shape) => shape.hidden || shape.count !== undefined)).toBe(false);
    expect(clearOf(mixed, drawn)).toEqual([]);
    // (The one behind another part is the one moved further: it is drawn dashed, where its piece is behind something. The
    // other stays on its piece.)
    expect(Math.abs((drawn[0]?.x ?? 300) - 300)).toBeLessThanOrEqual(PIN_REACH * 10 + 1e-9);
    expect(Math.abs((drawn[1]?.x ?? 310) - 310)).toBeGreaterThan(Math.abs((drawn[0]?.x ?? 300) - 300));
    const withShown = [at(300, 300, 5), at(311, 300, 5), at(500, 300, 5)];
    const shapes = ringsOf(withShown, 0);
    expect(shapes.some((shape) => shape.hidden || shape.count !== undefined)).toBe(false);
    expect(shapes[0]).toMatchObject({ kind: 'pin', radius: SHOWN_PIN_RADIUS });
    expect(clearOf(withShown, shapes, 0)).toEqual([]);
  });

  it('whatever the marked pieces and wherever they stand, no two marks drawn lie on one another, and every piece is counted once', () => {
    // A fixed series of made-up pictures: a few dozen pieces of every size, some behind other parts, some on a spot, one on show.
    let seed = 7;
    const next = (): number => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let picture = 0; picture < 1000; picture++) {
      const many = 2 + Math.floor(next() * 22);
      const spread = 20 + next() * 300;
      const spots = Array.from({ length: many }, () => at(400 + next() * spread, 300 + next() * spread * 0.6, 2 + next() * 90, next() > 0.05, next() < 0.2, next() < 0.1));
      const shown = next() < 0.5 ? Math.floor(next() * many) : -1;
      const drawn = ringsOf(spots, shown);
      expect(clearOf(spots, drawn, shown), `picture ${picture}`).toEqual([]);
      const seen = spots.filter((spot) => spot.visible).length;
      expect(drawn.filter((shape, index) => spots[index]?.visible && !shape.hidden).reduce((sum, shape) => sum + (shape.count ?? 1), 0), `picture ${picture}`).toBe(seen);
      if (shown >= 0 && spots[shown]?.visible) expect(drawn[shown]?.hidden, `picture ${picture}`).not.toBe(true);
    }
  });

  it('the widths of the lines it keeps clear are the widths the page draws (write.css)', () => {
    const css = readFileSync(resolve(process.cwd(), 'src', 'ui', 'write', 'write.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const widthIn = (selector: string): number | null => {
      const at = css.indexOf(selector + ' {');
      if (at < 0) return null;
      const rule = css.slice(at, css.indexOf('}', at));
      const found = /stroke-width:\s*([\d.]+)px/.exec(rule);
      return found ? Number(found[1]) : null;
    };
    expect(widthIn('.mark-rings .marker-ring')).toBe(MARK_LINE_PX);
    expect(widthIn(".mark-rings g[data-now='true'] .marker-ring")).toBe(SHOWN_LINE_PX);
  });

  it('gives one shape for each spot, in order, and nothing for none', () => {
    expect(ringsOf([])).toEqual([]);
    expect(ringsOf([at(1, 1, 200)])).toEqual([{ kind: 'pin', radius: PIN_RADIUS }]);
    expect(RING_MAX_RADIUS).toBeGreaterThan(MARK_RING_MOST);
  });
});
