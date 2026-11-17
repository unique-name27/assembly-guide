// The marks over the picture: numbers on numbered fasteners, A and B on a cable's ends, "Here".
import { describe, expect, it } from 'vitest';
import { compileGuide } from '../../guide/compile';
import { newStepPose, stepPoseAt } from '../../guide/pose';
import { standin } from '../../guide/testfiles';
import { kitGuide, kitParts } from '../../guide/testkit';
import { COVERED_STRENGTH, ENDS_NEAR_PX, HERE_LEAST_PX, HERE_PAD_PX, LEADER_PX, MARK_SMALL_UNDER_PX, markSpots, marksAt, marksKey, mergeHere, NUMBER_DRAWN_PX, NUMBER_SMALL_APART_PX, NUMBER_WIDTH_PX, numberState, spreadNumbers, standOff, type Project, type StepMark } from './marks';

const parts = kitParts();
const plan = compileGuide(kitGuide(), parts);
const stepOf = (name: string): number => plan.steps.findIndex((step) => step.id === name);
// A stand-in for the camera: x and y of the CAD frame are the pixels; anything above z = 90 is off the picture.
const flat: Project = (point) => ({ x: point[0], y: point[1], visible: point[2] <= 90 });

describe('the spots of a step', () => {
  it('puts a number on the seat of each numbered fastener, in the order they go in', () => {
    const spots = markSpots(plan, stepOf('fit-board'), parts);
    expect(spots.map((spot) => [spot.kind, spot.label])).toEqual([
      ['number', '1'],
      ['number', '2'],
      ['number', '3'],
    ]);
    // Number 1 is the first piece of the name: screw-1, on the right.
    expect(spots[0]?.at).toEqual([167, 113, 15]);
    expect(spots[1]?.at).toEqual([33, 113, 15]);
  });

  it('puts A and B on the two ends of each cable, numbered when the step has more than one cable', () => {
    const spots = markSpots(plan, stepOf('cables'), parts);
    // Two cables in this step: 1A and 1B are the ends of the first, 2A and 2B of the second.
    expect(plan.steps[stepOf('cables')]?.cables).toHaveLength(2);
    expect(spots.map((spot) => spot.label)).toEqual(['1A', '1B', '2A', '2B']);
    expect(spots.map((spot) => spot.end)).toEqual(['a', 'b', 'a', 'b']);
    // A step with one cable: plain A and B (every cable step of the stand-in, by how many cables it has).
    const files = standin();
    const real = compileGuide(files.guide, files.parts);
    real.steps.forEach((step, index) => {
      const labels = markSpots(real, index, files.parts)
        .filter((spot) => spot.kind === 'end')
        .map((spot) => spot.label);
      const wanted = step.cables.flatMap((_, at) => (step.cables.length > 1 ? [`${at + 1}A`, `${at + 1}B`] : ['A', 'B']));
      expect(labels, step.id).toEqual(wanted);
    });
    expect(real.steps.some((step) => step.cables.length === 1)).toBe(true);
    expect(real.steps.some((step) => step.cables.length > 1)).toBe(true);
    expect(spots.every((spot) => spot.kind === 'end')).toBe(true);
    expect(spots[0]?.at).toEqual([155, 100, 16]);
    expect(spots[1]?.at).toEqual([155, 205, 16]);
    expect(spots[2]?.at).toEqual([100, 150, 16]);
    expect(spots[3]?.at).toEqual([100, 150, 24]);
  });

  it('frames the part a step with no shape points at, with the word "Here"', () => {
    const spots = markSpots(plan, stepOf('paste'), parts);
    expect(spots).toHaveLength(1);
    expect(spots[0]).toMatchObject({ kind: 'here', label: 'Here', box: [[85, 135, 18], [115, 165, 22]] });
  });

  it('has no marks for a step that only places pieces, and none once the guide is finished', () => {
    expect(markSpots(plan, stepOf('fit-chip'), parts)).toEqual([]);
    expect(markSpots(plan, plan.steps.length, parts)).toEqual([]);
  });

  it('frames each processor of the stand-in by itself', () => {
    const files = standin();
    const real = compileGuide(files.guide, files.parts);
    const spots = markSpots(real, real.steps.findIndex((step) => step.id === 'thermal-paste'), files.parts);
    expect(spots.map((spot) => spot.label)).toEqual(['Here', 'Here']);
    // Nine numbers on the mainboard step, none on the lid (its screws have no order).
    expect(markSpots(real, 0, files.parts).filter((spot) => spot.kind === 'number')).toHaveLength(9);
    expect(markSpots(real, real.steps.findIndex((step) => step.id === 'close-lid'), files.parts)).toEqual([]);
  });
});

describe('what a number says', () => {
  it('is "in" for the ones before the one going in, and "to do" for the ones after', () => {
    expect([1, 2, 3, 4].map((number) => numberState(number, { current: 3, done: 2 }))).toEqual(['done', 'done', 'now', 'todo']);
    expect([1, 2, 3].map((number) => numberState(number, { current: 1, done: 0 }))).toEqual(['now', 'todo', 'todo']);
    expect([1, 2, 3].map((number) => numberState(number, { current: 0, done: 3 }))).toEqual(['done', 'done', 'done']);
  });

  it('follows the pose through a step', () => {
    const step = stepOf('fit-board');
    const spots = markSpots(plan, step, parts);
    const pose = newStepPose(plan, step);
    const states = (t: number) => marksAt(spots, stepPoseAt(plan, step, t, pose), flat).map((mark) => mark.state);
    expect(states(0)).toEqual(['now', 'todo', 'todo']);
    expect(states(1)).toEqual(['done', 'done', 'done']);
    // Somewhere on the way all three states are on show at once.
    const seen = new Set<string>();
    for (let t = 0; t <= 1; t += 0.01) seen.add(states(t).join(' '));
    expect(seen.has('done now todo')).toBe(true);
    expect(seen.has('done done now')).toBe(true);
  });
});

describe('the marks on the canvas', () => {
  it('are where the camera puts their spots, at full strength', () => {
    const step = stepOf('cables');
    const marks = marksAt(markSpots(plan, step, parts), stepPoseAt(plan, step, 0, newStepPose(plan, step)), flat);
    // Where the spots are: the mark itself, or the far end of its leader when it stands off.
    expect(marks.map((mark) => [mark.kind, mark.label, mark.state, mark.spotX ?? mark.x, mark.spotY ?? mark.y, mark.visible, mark.strength, mark.covered])).toEqual([
      ['end', '1A', 'a', 155, 100, true, 1, false],
      ['end', '1B', 'b', 155, 205, true, 1, false],
      ['end', '2A', 'a', 100, 150, true, 1, false],
      ['end', '2B', 'b', 100, 150, true, 1, false],
    ]);
    // The two ends of the second cable are on the same spot of this stand-in camera, and both ends of the first are
    // within 80 px of that spot: all four stand off.
    expect(marks.map((mark) => mark.spotX !== undefined)).toEqual([true, true, true, true]);
    expect(Math.hypot((marks[1]?.x ?? 0) - 155, (marks[1]?.y ?? 0) - 205)).toBeCloseTo(LEADER_PX, 9);
    // On one spot: A goes left and B right, each by the length of a leader.
    expect(marks[2]).toMatchObject({ x: 100 - LEADER_PX, y: 150, spotX: 100, spotY: 150 });
    expect(marks[3]).toMatchObject({ x: 100 + LEADER_PX, y: 150, spotX: 100, spotY: 150 });
  });

  it('draws a mark quieter when its spot is behind one of the step\'s own pieces, and says so', () => {
    const step = stepOf('fit-board');
    const spots = markSpots(plan, step, parts);
    const pose = stepPoseAt(plan, step, 0, newStepPose(plan, step));
    const second = marksAt(spots, pose, flat, (spot) => spot.number === 2);
    expect(second.map((mark) => [mark.label, mark.covered, mark.strength])).toEqual([
      ['1', false, 1],
      ['2', true, COVERED_STRENGTH],
      ['3', false, 1],
    ]);
    expect(COVERED_STRENGTH).toBeLessThan(0.8);
    // Nobody asked: nothing is covered. A spot that is off the picture is not asked about.
    expect(marksAt(spots, pose, flat).every((mark) => !mark.covered && mark.strength === 1)).toBe(true);
    const asked: string[] = [];
    marksAt([{ kind: 'number', label: '1', at: [10, 20, 95], number: 1, mover: 0 }], { current: 1, done: 0 }, flat, (spot) => (asked.push(spot.label), true));
    expect(asked).toEqual([]);
    // "Here" is a frame round a part, never behind anything.
    const here = marksAt(markSpots(plan, stepOf('paste'), parts), newStepPose(plan, stepOf('paste')), flat, () => true);
    expect(here.map((mark) => mark.covered)).toEqual([false]);
    // The text for "nothing changed" tells a covered mark from a plain one.
    expect(marksKey(second)).not.toBe(marksKey(marksAt(spots, pose, flat)));
  });

  it('give "Here" the size of the part as the camera sees it', () => {
    const step = stepOf('paste');
    const [mark] = marksAt(markSpots(plan, step, parts), newStepPose(plan, step), flat);
    expect(mark).toMatchObject({ kind: 'here', state: 'here', x: 100, y: 150, width: 30, height: 30, visible: true });
  });

  const end = (label: string, state: 'a' | 'b', x: number, y: number): StepMark => ({ kind: 'end', label, state, x, y, visible: true, strength: 1, covered: false });
  const apart = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

  it('stands two cable ends that are close together off their spots, away from each other', () => {
    const [a, b] = standOff([end('A', 'a', 100, 100), end('B', 'b', 140, 100)]);
    if (!a || !b) throw new Error('no marks');
    // 40 px apart: each moves a leader's length straight away from the other, and keeps its spot.
    expect([a.x, a.y, a.spotX, a.spotY]).toEqual([100 - LEADER_PX, 100, 100, 100]);
    expect([b.x, b.y, b.spotX, b.spotY]).toEqual([140 + LEADER_PX, 100, 140, 100]);
    expect(apart(a, b)).toBe(40 + 2 * LEADER_PX);
    expect(ENDS_NEAR_PX).toBeGreaterThanOrEqual(80);
    // Far enough apart: they stay on their spots, with no leader.
    const far = standOff([end('A', 'a', 100, 100), end('B', 'b', 100 + ENDS_NEAR_PX, 100)]);
    expect(far.map((mark) => [mark.x, mark.spotX])).toEqual([
      [100, undefined],
      [100 + ENDS_NEAR_PX, undefined],
    ]);
    // Only the ends that are near another one move: the B of one cable beside the A of the next.
    const four = standOff([end('1A', 'a', 100, 100), end('1B', 'b', 400, 300), end('2A', 'a', 450, 320), end('2B', 'b', 700, 100)]);
    expect(four.map((mark) => mark.spotX !== undefined)).toEqual([false, true, true, false]);
    // A number is never moved, and neither is an end that is off the picture.
    const number: StepMark = { kind: 'number', label: '1', state: 'now', x: 110, y: 100, visible: true, strength: 1, covered: false };
    const hiddenEnd = { ...end('B', 'b', 120, 100), visible: false };
    expect(standOff([end('A', 'a', 100, 100), number, hiddenEnd]).map((mark) => mark.spotX)).toEqual([undefined, undefined, undefined]);
  });

  it('keeps a mark that stands off inside the free area', () => {
    const area = { left: 0, top: 0, right: 300, bottom: 200 };
    // B is by the right edge: straight away from A would put it outside, so it turns a quarter turn and stays in.
    const [a, b] = standOff([end('A', 'a', 250, 100), end('B', 'b', 290, 100)], area);
    if (!a || !b) throw new Error('no marks');
    expect(a.x).toBe(250 - LEADER_PX);
    expect(b.x).toBeLessThanOrEqual(area.right - 18);
    expect(b.y).toBeGreaterThanOrEqual(area.top + 18);
    expect(b.y).toBeLessThanOrEqual(area.bottom - 18);
    expect(apart(b, { x: 290, y: 100 })).toBeCloseTo(LEADER_PX, 9);
    expect([b.spotX, b.spotY]).toEqual([290, 100]);
  });

  it('draws frames of "Here" that would overlap as one frame round both', () => {
    const here = (x: number, y: number, width: number, height: number): StepMark => ({ kind: 'here', label: 'Here', state: 'here', x, y, visible: true, strength: 1, covered: false, width, height });
    // Two parts 70 px apart, each 60 px across: their frames (the part and 14 px of room) overlap.
    const [one, ...rest] = mergeHere([here(100, 100, 60, 60), here(170, 110, 60, 60)]);
    expect(rest).toEqual([]);
    if (!one) throw new Error('no mark');
    // One frame from the left edge of the first to the right edge of the second: the page adds the room again.
    const frame = (mark: StepMark) => ({ left: mark.x - ((mark.width ?? 0) + HERE_PAD_PX) / 2, right: mark.x + ((mark.width ?? 0) + HERE_PAD_PX) / 2, top: mark.y - ((mark.height ?? 0) + HERE_PAD_PX) / 2, bottom: mark.y + ((mark.height ?? 0) + HERE_PAD_PX) / 2 });
    expect(frame(one)).toEqual({ left: 100 - 37, right: 170 + 37, top: 100 - 37, bottom: 110 + 37 });
    // Well apart: both stay. A frame that is off the picture is left alone.
    expect(mergeHere([here(100, 100, 60, 60), here(300, 100, 60, 60)])).toHaveLength(2);
    expect(mergeHere([here(100, 100, 60, 60), { ...here(110, 100, 60, 60), visible: false }])).toHaveLength(2);
    // Three in a row, each overlapping the next: one frame.
    expect(mergeHere([here(100, 100, 60, 60), here(160, 100, 60, 60), here(220, 100, 60, 60)])).toHaveLength(1);
    // A tiny part still gets a frame the size of a fingertip, and two such frames side by side are one.
    expect(HERE_LEAST_PX).toBe(44);
    expect(mergeHere([here(100, 100, 4, 4), here(130, 100, 4, 4)])).toHaveLength(1);
    // The two processors of the stand-in, as its own camera sees them, are checked in the browser run (walk-pictures).
  });

  it('say when a spot is off the picture', () => {
    const marks = marksAt([{ kind: 'number', label: '1', at: [10, 20, 95], number: 1, mover: 0 }], { current: 1, done: 0 }, flat);
    expect(marks[0]?.visible).toBe(false);
  });

  it('have a text that changes only when something to draw changes', () => {
    const step = stepOf('fit-board');
    const spots = markSpots(plan, step, parts);
    const pose = newStepPose(plan, step);
    const at = (t: number) => marksKey(marksAt(spots, stepPoseAt(plan, step, t, pose), flat));
    expect(at(0)).toBe(at(0));
    expect(at(0)).toBe(at(0.05)); // the board is on its way; no screw has moved yet
    expect(at(0)).not.toBe(at(1));
    const moved: Project = (point) => ({ x: point[0] + 0.2, y: point[1], visible: true });
    expect(marksKey(marksAt(spots, stepPoseAt(plan, step, 0, pose), moved))).not.toBe(at(0));
    expect(marksKey([])).toBe('');
  });
});

describe('numbers that are closer together than their own width', () => {
  const number = (label: string, x: number, y: number): StepMark => ({ kind: 'number', label, state: 'todo', x, y, visible: true, strength: 1, covered: false });
  const apart = (a: StepMark | undefined, b: StepMark | undefined): number => Math.hypot((a?.x ?? 0) - (b?.x ?? 0), (a?.y ?? 0) - (b?.y ?? 0));

  it('stand off their holes, away from each other, each on a leader back to its hole', () => {
    // The strip of picture of a small phone: 1 over 4 and 5; 6, 2 and 8 in a heap; 9 far from all of them.
    const marks = [number('1', 100, 60), number('4', 108, 66), number('5', 96, 70), number('6', 200, 40), number('2', 206, 48), number('8', 212, 44), number('9', 280, 100)];
    const out = spreadNumbers(marks);
    for (let a = 0; a < out.length; a++) for (let b = a + 1; b < out.length; b++) expect(apart(out[a], out[b])).toBeGreaterThanOrEqual(NUMBER_WIDTH_PX - 0.5);
    // Each one that moved says where its hole is; the one with room round it stays on its hole.
    for (const [index, mark] of out.entries()) {
      if (index === 6) expect(mark.spotX).toBeUndefined();
      else expect([mark.spotX, mark.spotY]).toEqual([marks[index]?.x, marks[index]?.y]);
    }
    expect(out[6]).toEqual(marks[6]);
    // The same marks in, the same marks out: nothing here depends on what was drawn before.
    expect(spreadNumbers(marks)).toEqual(out);
  });

  it('leave numbers with room between them where they are (the nine screws of the board in a wide window)', () => {
    const marks = [number('1', 100, 100), number('2', 100 + NUMBER_WIDTH_PX, 100), number('3', 300, 200)];
    expect(spreadNumbers(marks)).toBe(marks);
    // One number, or a number that is not on the picture, is never moved.
    const lone = [number('1', 10, 10), { ...number('2', 12, 10), visible: false }];
    expect(spreadNumbers(lone)).toBe(lone);
  });

  it('stay inside the free area, and two on the same hole still come apart', () => {
    const area = { left: 0, top: 0, right: 320, bottom: 140 };
    const out = spreadNumbers([number('3', 20, 20), number('7', 20, 20), number('9', 24, 22)], area);
    for (const mark of out) {
      expect(mark.x).toBeGreaterThanOrEqual(18);
      expect(mark.y).toBeGreaterThanOrEqual(18);
      expect(mark.y).toBeLessThanOrEqual(122);
    }
    expect(apart(out[0], out[1])).toBeGreaterThan(10);
  });

  it('are spread when the marks are put on the canvas, and cable ends keep their own rule', () => {
    const squeezed: Project = (point) => ({ x: point[0] / 20, y: point[1] / 20, visible: true });
    const step = stepOf('fit-board');
    const marks = marksAt(markSpots(plan, step, parts), { current: 1, done: 0 }, squeezed);
    const numbers = marks.filter((mark) => mark.kind === 'number');
    expect(numbers.length).toBe(3);
    expect(numbers.every((mark) => mark.spotX !== undefined)).toBe(true);
    for (let a = 0; a < numbers.length; a++) for (let b = a + 1; b < numbers.length; b++) expect(apart(numbers[a], numbers[b])).toBeGreaterThanOrEqual(NUMBER_WIDTH_PX - 0.5);
  });

  describe('in a strip of picture (under 240 px tall, a small phone)', () => {
    /** The widest a small number is drawn, in any of its three states, with its ring (see steps.css): the one going in, 22 px and a ring of 1 px; a plate with its tick is as wide. */
    const SMALL_WIDEST_PX = 24;
    const squeezed: Project = (point) => ({ x: 60 + point[0] / 20, y: 40 + point[1] / 20, visible: true });
    const strip = { left: 0, top: 0, right: 320, bottom: 136 };
    const tall = { left: 0, top: 0, right: 320, bottom: MARK_SMALL_UNDER_PX };

    it('the numbers are marked small, and only there; a cable end or "Here" never is', () => {
      const step = stepOf('fit-board');
      const inStrip = marksAt(markSpots(plan, step, parts), { current: 1, done: 0 }, squeezed, undefined, strip);
      expect(inStrip.filter((mark) => mark.kind === 'number').length).toBe(3);
      expect(inStrip.filter((mark) => mark.kind === 'number').every((mark) => mark.small === true)).toBe(true);
      // A picture 240 px tall, and one whose size is not known, keep the usual numbers.
      for (const marks of [marksAt(markSpots(plan, step, parts), { current: 1, done: 0 }, squeezed, undefined, tall), marksAt(markSpots(plan, step, parts), { current: 1, done: 0 }, squeezed)]) expect(marks.some((mark) => mark.small !== undefined)).toBe(false);
      for (const id of ['cables', 'paste']) expect(marksAt(markSpots(plan, stepOf(id), parts), { current: 0, done: 0 }, squeezed, undefined, strip).some((mark) => mark.small !== undefined)).toBe(false);
    });

    it('the picture of a 360 x 640 phone (226 px tall) is such a strip: at the usual size the ring of the number going in met its neighbour 31 px away', () => {
      // What was seen there: the numbers 1 (going in) and 4, their middles 31 px apart.
      const APART_PX = 31;
      const usual = (NUMBER_DRAWN_PX.now + NUMBER_DRAWN_PX.todo) / 2;
      expect(usual).toBeGreaterThan(APART_PX);
      const step = stepOf('fit-board');
      const phone = { left: 0, top: 0, right: 360, bottom: 226 };
      const numbers = marksAt(markSpots(plan, step, parts), { current: 1, done: 0 }, squeezed, undefined, phone).filter((mark) => mark.kind === 'number');
      expect(numbers.length).toBe(3);
      expect(numbers.every((mark) => mark.small === true)).toBe(true);
      // The small ones are 24 px (going in) and 22 px across with their rings: room to spare at 31 px, and in every state (24 px at most).
      expect(APART_PX - (24 + 22) / 2).toBeGreaterThanOrEqual(8);
      expect(APART_PX).toBeGreaterThan(SMALL_WIDEST_PX);
      // Every picture too short for two usual numbers 31 px apart is a strip; the first that is not is 240 px tall.
      expect(MARK_SMALL_UNDER_PX).toBe(240);
      expect(marksAt(markSpots(plan, step, parts), { current: 1, done: 0 }, squeezed, undefined, { ...phone, bottom: 239 }).some((mark) => mark.small === true)).toBe(true);
      expect(marksAt(markSpots(plan, step, parts), { current: 1, done: 0 }, squeezed, undefined, { ...phone, bottom: 240 }).some((mark) => mark.small !== undefined)).toBe(false);
    });

    it('stand further apart than the widest of them is drawn, whichever is going in or already in', () => {
      const step = stepOf('fit-board');
      expect(NUMBER_SMALL_APART_PX).toBeGreaterThan(SMALL_WIDEST_PX);
      for (const pose of [
        { current: 1, done: 0 },
        { current: 2, done: 1 },
        { current: 0, done: 3 },
      ]) {
        const numbers = marksAt(markSpots(plan, step, parts), pose, squeezed, undefined, strip).filter((mark) => mark.kind === 'number');
        for (let a = 0; a < numbers.length; a++) for (let b = a + 1; b < numbers.length; b++) expect(apart(numbers[a], numbers[b])).toBeGreaterThanOrEqual(NUMBER_SMALL_APART_PX - 0.5);
      }
    });

    it('two holes a little nearer than that (27.2 px, numbers 1 and 5 of the board at 320 x 568) do not both stay put: ticked, their rings would be 1.2 px apart', () => {
      // As seen at 320 x 568 once step 1 had played: each would move less than a pixel, so both stayed on their holes.
      const pair = [number('1', 160, 100), number('5', 160 + 27.2, 100), number('9', 60, 40)].map((mark) => ({ ...mark, small: true, state: 'done' as const }));
      const out = spreadNumbers(pair, strip, NUMBER_SMALL_APART_PX);
      expect(apart(out[0], out[1])).toBeGreaterThanOrEqual(NUMBER_SMALL_APART_PX - 0.05);
      // With their rings as drawn (24 px across each), 4 px are left between them.
      expect(apart(out[0], out[1]) - SMALL_WIDEST_PX).toBeGreaterThanOrEqual(4);
      // They say where their holes are (the page draws no leader for a move this small), and the one with room round it stays.
      expect([out[0]?.spotX, out[1]?.spotX]).toEqual([160, 187.2]);
      expect(out[2]).toEqual(pair[2]);
      // One of a pair may still stay on its hole when the other moved far enough from it: three in a row, the middle one squeezed.
      const row = [number('1', 100, 100), number('2', 120, 100), number('3', 147.5, 100)];
      const spread = spreadNumbers(row, undefined, NUMBER_SMALL_APART_PX);
      for (let a = 0; a < spread.length; a++) for (let b = a + 1; b < spread.length; b++) expect(apart(spread[a], spread[b])).toBeGreaterThanOrEqual(NUMBER_SMALL_APART_PX - 0.05);
      // The usual size keeps the same promise: no two nearer than their width.
      const usual = spreadNumbers([number('1', 100, 100), number('2', 100 + NUMBER_WIDTH_PX - 1.5, 100)]);
      expect(apart(usual[0], usual[1])).toBeGreaterThanOrEqual(NUMBER_WIDTH_PX - 0.05);
    });

    it('do not move when a screw goes in: where a number stands does not depend on its state', () => {
      const step = stepOf('fit-board');
      const where = (pose: { current: number; done: number }) => marksAt(markSpots(plan, step, parts), pose, squeezed, undefined, strip).filter((mark) => mark.kind === 'number').map((mark) => [mark.label, mark.x, mark.y]);
      expect(where({ current: 2, done: 1 })).toEqual(where({ current: 1, done: 0 }));
      expect(where({ current: 0, done: 3 })).toEqual(where({ current: 1, done: 0 }));
    });

    it('the picture is drawn again when it becomes a strip: the two sizes have different keys', () => {
      const step = stepOf('fit-board');
      const wide: Project = (point) => ({ x: point[0], y: point[1] / 4, visible: true });
      expect(marksKey(marksAt(markSpots(plan, step, parts), { current: 1, done: 0 }, wide, undefined, strip))).not.toBe(marksKey(marksAt(markSpots(plan, step, parts), { current: 1, done: 0 }, wide, undefined, tall)));
    });
  });
});
