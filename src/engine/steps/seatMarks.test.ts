// The marks at the seats of a step's pieces: which pieces share an outline, and what is on show at each moment.
import { BoxGeometry, Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { compileGuide } from '../../guide/compile';
import { newStepPose, stepPoseAt } from '../../guide/pose';
import { standin } from '../../guide/testfiles';
import { kitGuide, kitParts } from '../../guide/testkit';
import type { Box3 } from '../../schema/parts';
import type { LoadedGeometry } from '../loader';
import { STUDIO } from '../looks/studio';
import { FADED_ORDER, VEIL_ORDER } from '../plainStore';
import { boxEdges, createSeatMarks, GHOST_DEPTH_ORDER, GHOST_ORDER, OUTLINE_ORDER, seatRows, TRAIL_ORDER } from './seatMarks';

const box = (x: number, y: number, z: number, w: number, d: number, h: number): Box3 => [
  [x, y, z],
  [x + w, y + d, z + h],
];

describe('which pieces share an outline', () => {
  it('puts thin plates that stand side by side in one row, and the next bank in another', () => {
    // Two banks of four memory modules: 4 mm thick, 130 long, 10 mm from one to the next.
    const movers = [0, 1, 2, 3].map((k) => ({ item: 0, seat: box(50 + k * 10, 100, 10, 4, 130, 30) })).concat([0, 1, 2, 3].map((k) => ({ item: 0, seat: box(300 + k * 10, 100, 10, 4, 130, 30) })));
    expect(seatRows(movers, 900)).toEqual([0, 0, 0, 0, 1, 1, 1, 1]);
  });

  it('leaves pieces that stand apart by themselves', () => {
    // Two processors 90 mm apart, and screws spread over a board.
    expect(seatRows([{ item: 0, seat: box(100, 100, 10, 45, 45, 5) }, { item: 0, seat: box(235, 100, 10, 45, 45, 5) }], 900)).toEqual([0, 1]);
    expect(seatRows([0, 1, 2].map((k) => ({ item: 1, seat: box(30 + k * 150, 30, 10, 3, 3, 6) })), 900)).toEqual([0, 1, 2]);
  });

  it('never joins pieces of different items, however close', () => {
    expect(seatRows([{ item: 0, seat: box(0, 0, 0, 100, 100, 10) }, { item: 1, seat: box(0, 0, 10, 100, 100, 2) }], 900)).toEqual([0, 1]);
  });

  it('finds the rows of the stand-in', () => {
    const files = standin();
    const plan = compileGuide(files.guide, files.parts);
    const size = Math.hypot(448, 800, 176);
    const rows = (name: string) => {
      const step = plan.steps.find((each) => each.id === name);
      const count = new Map<number, number>();
      for (const row of seatRows(step?.movers ?? [], size)) count.set(row, (count.get(row) ?? 0) + 1);
      return [...count.values()];
    };
    expect(rows('fit-memory')).toEqual([8, 8]);
    expect(rows('gpu-modules')).toEqual([8]);
    expect(rows('slide-in-drives')).toEqual([8]);
    expect(rows('slide-in-power-supplies')).toEqual([4]);
    expect(rows('seat-processors')).toEqual([1, 1]);
    // The mainboard and each of its nine screws; the lid and each of its sixteen.
    expect(rows('fit-mainboard')).toHaveLength(10);
    expect(rows('close-lid')).toHaveLength(17);
  });
});

describe('the edges of a box', () => {
  it('are twelve lines, four along each side', () => {
    const edges = boxEdges(box(1, 2, 3, 10, 20, 30));
    expect(edges.length).toBe(12 * 6);
    const lengths: number[] = [];
    for (let at = 0; at < edges.length; at += 6) lengths.push(Math.hypot((edges[at + 3] ?? 0) - (edges[at] ?? 0), (edges[at + 4] ?? 0) - (edges[at + 1] ?? 0), (edges[at + 5] ?? 0) - (edges[at + 2] ?? 0)));
    expect(lengths.sort((a, b) => a - b)).toEqual([10, 10, 10, 10, 20, 20, 20, 20, 30, 30, 30, 30]);
    expect(Math.min(...edges)).toBe(1);
    expect(Math.max(...edges)).toBe(33);
  });
});

describe('the marks at the seats', () => {
  const parts = kitParts();
  const plan = compileGuide(kitGuide(), parts);
  const stepOf = (name: string): number => plan.steps.findIndex((step) => step.id === name);
  const geometries = new Map<string, LoadedGeometry>([['g0000', { geometry: new BoxGeometry(1, 1, 1), nodeMatrix: new Matrix4() }]]);
  const size = Math.hypot(200, 300, 107.2);
  const at = (marks: ReturnType<typeof createSeatMarks>, step: number, t: number) => {
    marks.update(stepPoseAt(plan, step, t, newStepPose(plan, step)));
    return marks.count();
  };

  it('are not on show in "Look around"', () => {
    const marks = createSeatMarks(STUDIO.step, size);
    expect(marks.object3d.visible).toBe(false);
    expect(marks.count()).toEqual({ ghosts: 0, outlines: 0, trails: 0 });
    marks.dispose();
  });

  it('show a see-through copy, a dashed outline and a dashed line for each piece that waits', () => {
    const marks = createSeatMarks(STUDIO.step, size);
    const step = stepOf('fit-board');
    marks.setStep(plan, step, geometries, parts.parts);
    expect(marks.object3d.visible).toBe(true);
    // The board (one piece of two parts) and its three screws.
    expect(at(marks, step, 0)).toEqual({ ghosts: 4, outlines: 4, trails: 4 });
    // Two copies of each of the five parts: one that only records how near it is, one that is seen.
    expect(marks.object3d.children.filter((child) => child.name === 'seat-copy')).toHaveLength(10);
    expect(marks.object3d.children.filter((child) => child.name === 'seat-outline')).toHaveLength(4);
    marks.dispose();
  });

  it('take the copy and the line away as the piece arrives, and keep the outline', () => {
    const marks = createSeatMarks(STUDIO.step, size);
    const step = stepOf('fit-chip');
    marks.setStep(plan, step, geometries, parts.parts);
    expect(at(marks, step, 0)).toEqual({ ghosts: 1, outlines: 1, trails: 1 });
    expect(at(marks, step, 0.5)).toEqual({ ghosts: 1, outlines: 1, trails: 1 });
    expect(at(marks, step, 1)).toEqual({ ghosts: 0, outlines: 1, trails: 0 });
    expect(marks.object3d.children.filter((child) => child.name === 'seat-copy').some((child) => child.visible)).toBe(false);
    expect(marks.object3d.children.find((child) => child.name === 'seat-outline')?.visible).toBe(true);
    // Back out again: everything is back.
    expect(at(marks, step, 0)).toEqual({ ghosts: 1, outlines: 1, trails: 1 });
    marks.dispose();
  });

  it('give no copy to a piece that appears where it sits, and no outline to a cable whose route is drawn', () => {
    const marks = createSeatMarks(STUDIO.step, size);
    const close = stepOf('close');
    marks.setStep(plan, close, geometries, parts.parts);
    // The lid travels; the label appears.
    expect(at(marks, close, 0)).toEqual({ ghosts: 1, outlines: 2, trails: 1 });
    const cables = stepOf('cables');
    marks.setStep(plan, cables, geometries, parts.parts);
    expect(at(marks, cables, 0)).toEqual({ ghosts: 0, outlines: 0, trails: 0 });
    expect(at(marks, cables, 1)).toEqual({ ghosts: 0, outlines: 0, trails: 0 });
    marks.dispose();
  });

  it('have nothing for a step with no shape, and go when the guide is finished', () => {
    const marks = createSeatMarks(STUDIO.step, size);
    const paste = stepOf('paste');
    marks.setStep(plan, paste, geometries, parts.parts);
    expect(at(marks, paste, 1)).toEqual({ ghosts: 0, outlines: 0, trails: 0 });
    marks.setStep(plan, plan.steps.length, geometries, parts.parts);
    expect(marks.object3d.visible).toBe(false);
    marks.setStep(null, 0, geometries, parts.parts);
    expect(marks.object3d.children).toHaveLength(0);
    marks.dispose();
  });

  it('are drawn before the parts that are faded, so they show through them', () => {
    const orders = [TRAIL_ORDER, GHOST_DEPTH_ORDER, GHOST_ORDER, OUTLINE_ORDER, VEIL_ORDER, FADED_ORDER];
    expect([...orders].sort((a, b) => a - b)).toEqual(orders);
    expect(new Set(orders).size).toBe(orders.length);
    expect(TRAIL_ORDER).toBeGreaterThan(0);
  });
});
