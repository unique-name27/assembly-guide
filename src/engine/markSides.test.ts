// The fixed set of sides the camera judges when it goes to marked pieces of "Write the steps".
import { describe, expect, it } from 'vitest';
import { MARK_LOW_TILT, markSides, type MachineDirections, type ViewDirection } from './framing';

// The machine as the viewer holds it: front towards +z, right towards +x, up +y.
const AXES: MachineDirections = { front: [0, 0, 1], right: [1, 0, 0], up: [0, 1, 0] };
const from = (turn: number, tilt: number): ViewDirection => {
  const round = (turn * Math.PI) / 180;
  const high = (tilt * Math.PI) / 180;
  return [Math.sin(round) * Math.cos(high), Math.sin(high), Math.cos(round) * Math.cos(high)];
};
/** A direction as "turn/tilt" in whole degrees, the turn from 0 to 359. */
const where = (direction: ViewDirection): string => {
  const tilt = Math.round((Math.asin(direction[1]) * 180) / Math.PI);
  const turn = (Math.round((Math.atan2(direction[0], direction[2]) * 180) / Math.PI) + 360) % 360;
  return tilt >= 89 ? 'above' : `${turn}/${tilt}`;
};

describe('the sides tried for marked pieces', () => {
  it('from the usual angled view: every 45 degrees round at a low height (the own side too) and at the own height, then from above', () => {
    const sides = markSides(from(72, 40), AXES).map(where);
    const low = [72, 117, 162, 207, 252, 297, 342, 27].map((turn) => `${turn}/${MARK_LOW_TILT}`);
    const level = [117, 162, 207, 252, 297, 342, 27].map((turn) => `${turn}/40`);
    expect([...sides].sort()).toEqual([...low, ...level, 'above'].sort());
    expect(sides.length).toBe(16);
    // The nearest to the own side first: the same side from lower down; the view from above last.
    expect(sides[0]).toBe(`72/${MARK_LOW_TILT}`);
    expect(sides.at(-1)).toBe('above');
    // The side from which all nine screws of the stand-in's mainboard are in sight is among them, whatever the start.
    expect(sides).toContain(`162/${MARK_LOW_TILT}`);
  });

  it('does not depend on small steps from where the camera is: a start a few degrees off gives the same set, turned by as much', () => {
    expect(markSides(from(80, 40), AXES).length).toBe(16);
    expect(markSides(from(80, 40), AXES).map(where)).toContain(`170/${MARK_LOW_TILT}`);
  });

  it('from a low view the turns are tried once (the own height is the low one), and the own side is not tried again', () => {
    const sides = markSides(from(0, MARK_LOW_TILT + 2), AXES).map(where);
    expect(sides.length).toBe(8);
    expect(sides).not.toContain(`0/${MARK_LOW_TILT}`);
    expect(sides).toContain(`180/${MARK_LOW_TILT}`);
  });

  it('from a plan the turns are taken at the low height only, and the view from above is the own one', () => {
    const sides = markSides(from(30, 85), AXES).map(where);
    expect(sides.length).toBe(8);
    expect(sides.every((side) => side.endsWith(`/${MARK_LOW_TILT}`))).toBe(true);
    expect(markSides([0, 1, 0], AXES).map(where)).not.toContain('above');
  });

  it('gives directions of length 1, and none for no direction', () => {
    for (const side of markSides(from(72, 40), AXES)) expect(Math.hypot(side[0], side[1], side[2])).toBeCloseTo(1, 6);
    expect(markSides([0, 0, 0], AXES)).toEqual([]);
  });
});
