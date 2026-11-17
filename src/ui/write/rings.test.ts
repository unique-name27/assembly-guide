// How the rings on marked pieces are drawn: a ring round a piece on its own, a pin on a piece too
// big to ring, and pins on pieces that stand so close together that their rings would cover each other.
import { describe, expect, it } from 'vitest';
import { PIN_RADIUS, RING_GAP, RING_MAX_RADIUS, RING_MIN_RADIUS } from '../marker';
import { GROUP_PIN_RADIUS, MARK_GROUP_PX, MARK_RING_MOST, plateSpots, RING_CLEAR, RING_SMALLEST, ringOf, ringsOf, SHOWN_CLEAR, SHOWN_PIN_RADIUS, SHOWN_RING_LEAST, SHOWN_RING_SMALLEST, type RingSpot } from './rings';

const at = (x: number, y: number, radius: number, visible = true, behind = false, onSpot = false): RingSpot => ({ x, y, radius, visible, behind, onSpot });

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
    expect(ringsOf([at(100, 100, 30, true, true), at(116, 100, 30, true, true)])).toEqual([
      { kind: 'pin', radius: PIN_RADIUS },
      { kind: 'pin', radius: PIN_RADIUS },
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
    // Closer than two rings of RING_SMALLEST with their clearance: pins, as before (a row of pins can be counted, a knot cannot).
    for (const gap of [13, 16, 19]) expect(ringsOf([at(600, 200, 3), at(600 + gap, 200, 3), at(600, 200 + gap, 3)]).map((shape) => shape.kind), `gap ${gap}`).toEqual(['pin', 'pin', 'pin']);
    expect(ringsOf([at(600, 200, 3), at(629, 200, 3)])).toEqual([ringOf({ radius: 3 }), ringOf({ radius: 3 })]);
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
    // Modules 30 px apart: pins of 9 px beside it leave 30 - 9 - 2 = 19 px.
    const row = Array.from({ length: 4 }, (_, index) => at(600 + index * 30, 200, 80));
    expect(ringsOf(row, 1)[1]).toEqual({ kind: 'ring', radius: SHOWN_RING_LEAST });
    // 24 px apart: 13 px of room, a smaller ring.
    const closer = Array.from({ length: 4 }, (_, index) => at(600 + index * 24, 200, 80));
    expect(ringsOf(closer, 1)[1]).toEqual({ kind: 'ring', radius: 24 - PIN_RADIUS - SHOWN_CLEAR });
    expect(24 - PIN_RADIUS - SHOWN_CLEAR).toBeGreaterThanOrEqual(SHOWN_RING_SMALLEST);
    // 15 px apart, as the eight GPU modules stand seen from the side: no room for a ring that holds no neighbour.
    const tight = Array.from({ length: 4 }, (_, index) => at(600 + index * 15, 200, 80));
    const drawn = ringsOf(tight, 1);
    expect(drawn[1]).toEqual({ kind: 'pin', radius: SHOWN_PIN_RADIUS });
    expect(drawn[0]).toEqual({ kind: 'pin', radius: PIN_RADIUS });
    // Whatever the spacing, no other mark has its middle inside the mark of the piece on show.
    for (const gap of [13, 15, 18, 22, 26, 30, 40]) {
      const spots = Array.from({ length: 5 }, (_, index) => at(600 + index * gap, 200, 80));
      const shapes = ringsOf(spots, 2);
      const mine = shapes[2];
      if (!mine) throw new Error('no shape');
      spots.forEach((spot, index) => {
        if (index !== 2 && !shapes[index]?.hidden) expect(Math.hypot((shapes[index]?.x ?? spot.x) - 660 - (gap - 30) * 2, 0), `gap ${gap}`).toBeGreaterThanOrEqual(mine.radius);
      });
    }
  });

  it('a ring beside the piece on show does not cross its mark either: it becomes a pin, and the piece on show takes the room', () => {
    // Two heatsinks 29 px apart, each of which would get a ring of 43 px.
    const drawn = ringsOf([at(500, 200, 37), at(529, 200, 37)], 0);
    expect(drawn).toEqual([
      { kind: 'ring', radius: SHOWN_RING_LEAST },
      { kind: 'pin', radius: PIN_RADIUS },
    ]);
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
    expect(withShown[1]).toEqual({ kind: 'pin', radius: SHOWN_PIN_RADIUS });
    expect(withShown[0]?.count).toBe(2);
    expect(withShown[2]?.hidden).toBe(true);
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

  it('gives one shape for each spot, in order, and nothing for none', () => {
    expect(ringsOf([])).toEqual([]);
    expect(ringsOf([at(1, 1, 200)])).toEqual([{ kind: 'pin', radius: PIN_RADIUS }]);
    expect(RING_MAX_RADIUS).toBeGreaterThan(MARK_RING_MOST);
  });
});
