// Which pieces drawn in the same colour read as one block.
import { describe, expect, it } from 'vitest';
import { compileGuide } from '../../guide/compile';
import { standin } from '../../guide/testfiles';
import type { Box3 } from '../../schema/parts';
import { pairReadsAsOne, readAsOne } from './oneBlock';

const box = (x: number, y: number, z: number, w: number, d: number, h: number): Box3 => [
  [x, y, z],
  [x + w, y + d, z + h],
];

describe('which pieces read as one block', () => {
  const files = standin();
  const boxOf = (id: string): Box3 => {
    const part = files.parts.parts.find((each) => each.id === id);
    if (!part) throw new Error(`no part ${id}`);
    return part.bbox;
  };

  it('finds the two heatsinks of the stand-in, 10 mm apart', () => {
    expect(readAsOne([boxOf('standin-4u#0/heatsink-0#0'), boxOf('standin-4u#0/heatsink-1#0')])).toEqual([true, true]);
  });

  it('leaves the memory modules of the stand-in as a row of things', () => {
    const modules = files.parts.parts.filter((part) => part.id.includes('-dimm-')).map((part) => part.bbox);
    expect(modules).toHaveLength(16);
    expect(readAsOne(modules).some(Boolean)).toBe(false);
  });

  it('answers for the pieces of every step of the stand-in', () => {
    const plan = compileGuide(files.guide, files.parts);
    const one = (name: string) => {
      const step = plan.steps.find((each) => each.id === name);
      const flags = readAsOne(step?.movers.map((mover) => mover.seat) ?? []);
      return flags.filter(Boolean).length;
    };
    expect(one('fit-heatsinks')).toBe(2);
    // Four power supplies that touch side by side are one slab too.
    expect(one('slide-in-power-supplies')).toBe(4);
    // A row of cards a quarter of their width apart, a row of drives, two banks of memory: each is a row of things.
    for (const name of ['gpu-modules', 'slide-in-drives', 'fit-memory', 'seat-processors']) expect(one(name)).toBe(0);
    // A screw on the board or lid it holds down is a small thing on a big one, not one block with it.
    expect(one('fit-mainboard')).toBe(0);
    expect(one('close-lid')).toBe(0);
  });

  it('counts touching and slightly overlapping boxes, and stacked ones', () => {
    expect(readAsOne([box(0, 0, 0, 100, 100, 50), box(100, 0, 0, 100, 100, 50)])).toEqual([true, true]);
    expect(readAsOne([box(0, 0, 0, 100, 100, 50), box(95, 0, 0, 100, 100, 50)])).toEqual([true, true]);
    // One on top of the other.
    expect(readAsOne([box(0, 0, 0, 100, 100, 50), box(0, 0, 50, 100, 100, 50)])).toEqual([true, true]);
  });

  it('leaves pieces that stand far apart, or offset sideways, by themselves', () => {
    // A gap as wide as half the piece.
    expect(readAsOne([box(0, 0, 0, 100, 100, 50), box(150, 0, 0, 100, 100, 50)])).toEqual([false, false]);
    // Side by side but slid along by most of their length: they overlap by less than half.
    expect(readAsOne([box(0, 0, 0, 100, 100, 50), box(105, 60, 0, 100, 100, 50)])).toEqual([false, false]);
    // A small thing touching a big one.
    expect(readAsOne([box(0, 0, 0, 300, 200, 2), box(50, 50, 2, 4, 4, 6)])).toEqual([false, false]);
  });

  it('answers per piece: one of three can stand apart', () => {
    expect(readAsOne([box(0, 0, 0, 100, 100, 50), box(110, 0, 0, 100, 100, 50), box(500, 0, 0, 100, 100, 50)])).toEqual([true, true, false]);
  });

  it('is the same both ways round, and a piece with no shape reads as nothing', () => {
    const a = boxOf('standin-4u#0/heatsink-0#0');
    const b = boxOf('standin-4u#0/heatsink-1#0');
    expect(pairReadsAsOne(a, b)).toBe(pairReadsAsOne(b, a));
    const empty: Box3 = [
      [Infinity, Infinity, Infinity],
      [-Infinity, -Infinity, -Infinity],
    ];
    expect(readAsOne([a, empty, null])).toEqual([false, false, false]);
    expect(readAsOne([])).toEqual([]);
  });
});
