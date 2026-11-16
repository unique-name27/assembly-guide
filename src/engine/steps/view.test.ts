// Where the camera stands for a step: pure numbers, checked on the stand-in and on made-up bundles.
import { describe, expect, it } from 'vitest';
import { compileGuide } from '../../guide/compile';
import { standin } from '../../guide/testfiles';
import { kitGuide, kitParts } from '../../guide/testkit';
import type { GuideFile } from '../../schema/guide';
import type { PartEntry, PartsFile } from '../../schema/parts';
import { carriesSeat, chooseForHoles, chooseStand, END_GAIN, END_SEEN_LEAST, endOf, hasSideWords, holeStands, NEARLY_SQUARE_TILT, NEARLY_SQUARE_TURN, type CornerScore } from './view';
import { CABLE_CONTEXT, CABLE_ROOM, clearOfHeld, directionAt, heldBoxes, machineFrame, placeSpots, scoreCorners, seenShare, standChoices, standOf, STEP_CONTEXT, stepSpots, stepView, TILT_LOW_SEAT, TILT_MOST, TILT_TOP, TILT_UNDER, tiltChoices, turnOf, workBox } from './view';

const WIDE = { width: 620, height: 400 };
const PHONE = { width: 375, height: 430 };
const files = standin();
const plan = compileGuide(files.guide, files.parts);
const idOf = (name: string): number => plan.steps.findIndex((step) => step.id === name);

/** A made-up open case with one block in it, lowered in from above. */
function tub(block: [[number, number, number], [number, number, number]], camera?: GuideFile['steps'][number]['camera']) {
  const part = (id: string, cls: PartEntry['class'], bbox: PartEntry['bbox']): PartEntry => ({ id, name: id, inst: null, pn: null, parent: 'tub#0', g: 'g0000', m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], colour: null, class: cls, bbox, mirrored: false, explode: { axis: [0, 0, 1], layer: cls === 'sheet' ? 0 : 1, dist: cls === 'sheet' ? 0 : 150, unit: null, source: 'auto' } });
  const parts: PartsFile = {
    ...kitParts(),
    id: 'tub',
    bbox: [[0, 0, 0], [400, 300, 100]],
    groups: [{ id: 'tub#0', name: 'tub', inst: null, parent: null }],
    parts: [part('tub#0/case#0', 'sheet', [[0, 0, 0], [400, 300, 100]]), part('tub#0/block#0', 'module', block)],
  };
  const guide: GuideFile = {
    ...kitGuide(),
    id: 'tub',
    builtFor: { sha256: 'kit-sha', parts: 2 },
    bindings: { case: { name: 'Case', pieces: ['tub#0/case#0'] }, block: { name: 'Block', pieces: ['tub#0/block#0'] } },
    base: ['case'],
    steps: [{ id: 'fit-block', title: 'Fit the block', items: [{ use: 'block' }], ...(camera ? { camera } : {}) }],
  };
  return { parts, plan: compileGuide(guide, parts) };
}

describe('the view of a step', () => {
  it('is the same every time it is asked for', () => {
    for (let step = 0; step <= plan.steps.length; step++) expect(stepView(plan, step, files.parts, WIDE)).toEqual(stepView(plan, step, files.parts, WIDE));
  });

  it('does not depend on which steps were looked at before', () => {
    // One plan is asked for its steps from the last to the first, another from the first to the last.
    const backwards = compileGuide(files.guide, files.parts);
    const forwards = compileGuide(files.guide, files.parts);
    const a: unknown[] = [];
    const b: unknown[] = [];
    for (let step = backwards.steps.length - 1; step >= 0; step--) a[step] = stepView(backwards, step, files.parts, WIDE);
    for (let step = 0; step < forwards.steps.length; step++) b[step] = stepView(forwards, step, files.parts, WIDE);
    expect(a).toEqual(b);
    // ...and a step asked for by itself gives the same again.
    const alone = compileGuide(files.guide, files.parts);
    expect(stepView(alone, 6, files.parts, WIDE)).toEqual(a[6]);
  });

  it('may differ for another shape of free area', () => {
    const wide = stepView(plan, idOf('floor-cables'), files.parts, WIDE);
    const phone = stepView(plan, idOf('floor-cables'), files.parts, PHONE);
    expect(wide.turn).not.toBe(phone.turn);
    // What is framed is the same room: only where the camera stands changes.
    expect(wide.box).toEqual(phone.box);
  });

  it('looks from a direction of length 1 that points upwards', () => {
    const { up } = machineFrame(files.parts);
    for (let step = 0; step < plan.steps.length; step++) {
      const view = stepView(plan, step, files.parts, WIDE);
      expect(Math.hypot(...view.direction)).toBeCloseTo(1, 9);
      expect(view.direction[0] * up[0] + view.direction[1] * up[1] + view.direction[2] * up[2]).toBeCloseTo(Math.sin((view.tilt * Math.PI) / 180), 9);
      // A step with pieces keeps a good share of the machine round it; one that only runs cables may come closer (see below).
      const planned = plan.steps[step];
      const cablesOnly = !!planned && planned.cables.length > 0 && planned.movers.every((mover) => mover.how === 'cable');
      if (!cablesOnly) expect(view.minSize).toBeCloseTo(Math.hypot(448, 800, 176) * STEP_CONTEXT, 6);
      else expect(view.minSize).toBeLessThanOrEqual(Math.hypot(448, 800, 176) * STEP_CONTEXT + 1e-6);
    }
  });

  it('frames a step that only runs cables close enough to see the cable, with some of the machine still round it', () => {
    const model = Math.hypot(448, 800, 176);
    const sizeOf = (box: readonly (readonly number[])[]) => Math.hypot((box[1]?.[0] ?? 0) - (box[0]?.[0] ?? 0), (box[1]?.[1] ?? 0) - (box[0]?.[1] ?? 0), (box[1]?.[2] ?? 0) - (box[0]?.[2] ?? 0));
    // The fan cable is short: it gets room for three times its own size, which is less than a step with pieces gets.
    const fan = idOf('fan-cable');
    const cable = sizeOf(workBox(plan, fan, files.parts));
    const view = stepView(plan, fan, files.parts, WIDE);
    expect(view.minSize).toBeCloseTo(Math.min(model * STEP_CONTEXT, Math.max(model * CABLE_CONTEXT, cable * CABLE_ROOM)), 6);
    expect(view.minSize).toBeLessThan(model * STEP_CONTEXT * 0.75);
    expect(view.minSize).toBeGreaterThanOrEqual(model * CABLE_CONTEXT);
    // So the cable is at least a third of what is framed, not a fifth.
    expect(cable / view.minSize).toBeGreaterThanOrEqual(1 / CABLE_ROOM - 1e-9);
    // Two long cables along the floor are already big: they are framed as any step is.
    expect(stepView(plan, idOf('floor-cables'), files.parts, WIDE).minSize).toBeCloseTo(model * STEP_CONTEXT, 6);
  });

  it('takes in the machine from side to side when the guide asks for the view from straight above', () => {
    const view = stepView(plan, idOf('drive-data-cable'), files.parts, WIDE);
    expect(view.corner).toBe('top');
    // Across (x on the stand-in) the whole machine, at its full height (z); front to back, the cable alone.
    expect([view.box[0][0], view.box[1][0]]).toEqual([files.parts.bbox[0][0], files.parts.bbox[1][0]]);
    expect([view.box[0][2], view.box[1][2]]).toEqual([files.parts.bbox[0][2], files.parts.bbox[1][2]]);
    const cable = workBox(plan, idOf('drive-data-cable'), files.parts);
    expect([view.box[0][1], view.box[1][1]]).toEqual([cable[0][1], cable[1][1]]);
  });

  it('stands at the front for a piece that slides in from the front, and at the rear for one from the rear', () => {
    expect(stepView(plan, idOf('slide-in-drives'), files.parts, WIDE).corner).toMatch(/^front-/);
    expect(stepView(plan, idOf('slide-in-power-supplies'), files.parts, WIDE).corner).toMatch(/^rear-/);
    expect(stepView(plan, idOf('slide-in-drives'), files.parts, PHONE).corner).toMatch(/^front-/);
    expect(stepView(plan, idOf('slide-in-power-supplies'), files.parts, PHONE).corner).toMatch(/^rear-/);
    // A side entry is seen from a corner, not from squarely in front: the piece held out must not hide its own slot.
    expect(Math.abs(stepView(plan, idOf('slide-in-drives'), files.parts, WIDE).turn)).toBe(52);
  });

  it('sees a seat by the left wall from the right, and one by the right wall from the left', () => {
    const left = tub([[10, 130, 5], [40, 170, 25]]);
    expect(stepView(left.plan, 0, left.parts, WIDE).corner).toMatch(/-right$/);
    const right = tub([[360, 130, 5], [390, 170, 25]]);
    expect(stepView(right.plan, 0, right.parts, WIDE).corner).toMatch(/-left$/);
    // The wall is what decides: from the near side the block is behind it.
    const scores = scoreCorners(left.plan, 0, left.parts, WIDE, null);
    expect(Math.max(...scores.filter((each) => each.corner.endsWith('left')).map((each) => each.seen))).toBeLessThan(1);
    expect(scores.find((each) => each.corner === 'front-left' && each.turn === -52)?.seen).toBeLessThan(0.5);
    expect(Math.max(...scores.filter((each) => each.corner.endsWith('right')).map((each) => each.seen))).toBe(1);
  });

  it('looks from at least 50 degrees up at work low in the machine, and never from above 60; lower only to see in under a piece in hand', () => {
    // Nothing in hand that could hide the work (cables, paste, small pieces held high over it): 50 or 60.
    for (const name of ['seat-processors', 'thermal-paste', 'fit-memory', 'floor-cables']) {
      const view = stepView(plan, idOf(name), files.parts, WIDE);
      expect(view.tilt, name).toBeGreaterThanOrEqual(TILT_LOW_SEAT);
      expect(view.tilt, name).toBeLessThanOrEqual(TILT_MOST);
    }
    // A piece that slides in from a side keeps the height of the angled view.
    for (const name of ['slide-in-drives', 'slide-in-power-supplies']) expect(stepView(plan, idOf(name), files.parts, WIDE).tilt, name).toBe(36);
    // The heights a step may be seen from, the usual one first.
    expect(tiltChoices(plan, idOf('thermal-paste'), files.parts, 36)).toEqual([50, 60]);
    expect(tiltChoices(plan, idOf('floor-cables'), files.parts, 36)).toEqual([50, 60]);
    expect(tiltChoices(plan, idOf('seat-processors'), files.parts, 36)).toEqual([50, 60, 36, TILT_UNDER]);
    expect(tiltChoices(plan, idOf('close-lid'), files.parts, 36)).toEqual([TILT_UNDER, 36]);
    expect(tiltChoices(plan, idOf('slide-in-drives'), files.parts, 36)).toEqual([36]);
    // Every view is one of the step's own choices.
    for (let step = 0; step < plan.steps.length; step++) {
      const view = stepView(plan, step, files.parts, WIDE);
      if (view.corner !== 'top') expect(tiltChoices(plan, step, files.parts, 36), plan.steps[step]?.id).toContain(view.tilt);
    }
  });

  it('counts the piece in hand as in the way: the place it goes is seen past it', () => {
    for (const area of [WIDE, PHONE]) {
      for (let step = 0; step < plan.steps.length; step++) {
        const planned = plan.steps[step];
        if (!planned) continue;
        const held = heldBoxes(planned);
        if (held.length === 0) continue;
        const view = stepView(plan, step, files.parts, area);
        // From about where the camera stands: the middle of what is framed, 2.2 sizes out.
        const size = Math.max(view.minSize, Math.hypot(view.box[1][0] - view.box[0][0], view.box[1][1] - view.box[0][1], view.box[1][2] - view.box[0][2]));
        const eye: [number, number, number] = [0, 1, 2].map((k) => ((view.box[0][k] ?? 0) + (view.box[1][k] ?? 0)) / 2 + (view.direction[k] ?? 0) * size * 2.2) as [number, number, number];
        // At least two fifths of the place is clear of the piece in hand, for every step of the stand-in (the least is the lid
        // on a phone: it is as long as the machine, and from in front of it no camera sees much further in under it).
        expect(clearOfHeld(placeSpots(planned), held, eye), planned.id + ' in ' + area.width + ' x ' + area.height).toBeGreaterThanOrEqual(0.4);
      }
    }
    // The GPU board is held straight over its seat: from 60 degrees up at the front right corner (where it used to be seen from) it covers the seat.
    const board = plan.steps[idOf('gpu-board')];
    if (!board) throw new Error('no such step');
    const frame = workBox(plan, idOf('gpu-board'), files.parts);
    const from = (turn: number, tilt: number): [number, number, number] => {
      const direction = directionAt(files.parts, turn, tilt);
      const far = 2.2 * Math.hypot(frame[1][0] - frame[0][0], frame[1][1] - frame[0][1], frame[1][2] - frame[0][2]);
      return [0, 1, 2].map((k) => ((frame[0][k] ?? 0) + (frame[1][k] ?? 0)) / 2 + (direction[k] ?? 0) * far) as [number, number, number];
    };
    expect(clearOfHeld(placeSpots(board), heldBoxes(board), from(52, 60))).toBeLessThan(0.2);
    const now = stepView(plan, idOf('gpu-board'), files.parts, WIDE);
    expect(clearOfHeld(placeSpots(board), heldBoxes(board), from(now.turn, now.tilt))).toBeGreaterThan(0.75);
    expect(now.tilt).toBeLessThan(TILT_LOW_SEAT);
  });

  it('knows where the pieces of a step wait, and leaves out riding screws and cables', () => {
    const mainboard = plan.steps[idOf('fit-mainboard')];
    if (!mainboard) throw new Error('no such step');
    // One board; its nine screws ride it.
    const held = heldBoxes(mainboard);
    expect(held).toHaveLength(1);
    const mover = mainboard.movers[0];
    if (!mover) throw new Error('no mover');
    expect(held[0]?.[0][2]).toBeCloseTo(mover.seat[0][2] + mover.dist, 9);
    expect(held[0]?.[0][0]).toBeCloseTo(mover.seat[0][0], 9);
    expect(placeSpots(mainboard)).toHaveLength(48);
    expect(placeSpots(mainboard).every((spot) => spot[2] >= mover.seat[0][2] && spot[2] <= mover.seat[1][2])).toBe(true);
    // A step of cables has nothing in hand.
    const cables = plan.steps[idOf('floor-cables')];
    expect(cables ? heldBoxes(cables) : null).toEqual([]);
    expect(cables ? placeSpots(cables) : null).toEqual([]);
    // Nothing to look at, or nothing in hand: all clear.
    expect(clearOfHeld([], held, [0, 0, 1000])).toBe(1);
    expect(clearOfHeld(placeSpots(mainboard), [], [0, 0, 1000])).toBe(1);
    // From straight above the board covers its whole place; from far out to one side, none of it.
    const middle = [(mover.seat[0][0] + mover.seat[1][0]) / 2, (mover.seat[0][1] + mover.seat[1][1]) / 2];
    expect(clearOfHeld(placeSpots(mainboard), held, [middle[0] ?? 0, middle[1] ?? 0, 100000])).toBe(0);
    expect(clearOfHeld(placeSpots(mainboard), held, [100000, middle[1] ?? 0, mover.seat[1][2] + 1])).toBe(1);
  });

  it('lets the guide file name the corner, the height and the zoom', () => {
    const asked = tub([[10, 130, 5], [40, 170, 25]], { view: 'front-left' });
    expect(stepView(asked.plan, 0, asked.parts, WIDE).corner).toBe('front-left');
    const high = tub([[10, 130, 5], [40, 170, 25]], { tiltDeg: 70 });
    expect(stepView(high.plan, 0, high.parts, WIDE).tilt).toBe(70);
    const near = tub([[10, 130, 5], [40, 170, 25]], { zoom: 2 });
    const usual = tub([[10, 130, 5], [40, 170, 25]]);
    expect(stepView(near.plan, 0, near.parts, WIDE).minSize).toBeCloseTo(stepView(usual.plan, 0, usual.parts, WIDE).minSize / 2, 9);
    const top = tub([[10, 130, 5], [40, 170, 25]], { view: 'top' });
    const view = stepView(top.plan, 0, top.parts, WIDE);
    expect([view.corner, view.turn, view.tilt]).toEqual(['top', 0, TILT_TOP]);
    expect(view.direction[2]).toBeGreaterThan(0.99);
    // The stand-in asks for the view from above on the one step no corner shows.
    expect(stepView(plan, idOf('drive-data-cable'), files.parts, WIDE).corner).toBe('top');
  });

  it('frames a step that only runs cables on the cables, not on the parts they plug into', () => {
    const box = workBox(plan, idOf('floor-cables'), files.parts);
    expect(box[0][0]).toBeGreaterThan(40);
    expect(box[1][0]).toBeLessThan(400);
    expect(box[0][1]).toBeGreaterThan(430);
    // A step with pieces is framed on all it sweeps: the seat and where the piece waits.
    expect(workBox(plan, idOf('fit-mainboard'), files.parts)).toEqual(plan.steps[idOf('fit-mainboard')]?.sweptBox);
  });

  it('frames the whole machine from the angled view once the guide is finished', () => {
    const view = stepView(plan, plan.steps.length, files.parts, WIDE);
    expect(view.box).toEqual(files.parts.bbox);
    expect([view.turn, view.tilt]).toEqual([52, 36]);
  });

  it('gives the stand-in these views in a wide free area', () => {
    const views = plan.steps.map((step, index) => {
      const view = stepView(plan, index, files.parts, WIDE);
      return `${step.id}: ${view.corner} ${view.turn} ${view.tilt}`;
    });
    expect(views).toEqual([
      // The board in hand hides its seat from the front, so the guide starts at the rear.
      'fit-mainboard: rear-right 158 36',
      // The front is home: every step the front shows plainly is seen from there.
      'seat-processors: front-right 52 50',
      'thermal-paste: front-right 52 50',
      'fit-heatsinks: front-right 52 36',
      'fit-memory: front-right 22 60',
      // From above, with the end the step before was seen from (the front) at the bottom of the picture.
      'drive-data-cable: top 0 84',
      // The fan cable plugs into the back of the fan wall: nothing of it is in sight from the front.
      'fan-cable: rear-right 128 50',
      // Its card says "left-hand end" and "right of the middle": back to the front, between two steps at the rear.
      'floor-cables: front-right 22 50',
      // The front shows three fifths of where the air cover goes, the rear all of it: clearly more.
      'air-cover: rear-right 158 36',
      // Little of where the GPU board goes is in sight from either end by the boxes: the best place is taken.
      'gpu-board: front-right 22 28',
      'gpu-modules: front-right 22 28',
      'close-lid: front-right 52 28',
      // The drives slide in from the front, the power supplies from the rear.
      'slide-in-drives: front-right 52 36',
      'slide-in-power-supplies: rear-right 128 36',
    ]);
  });

  it('sees the stand-in from the front wherever the front shows the place: the same ends in a wide area and on a phone, the view from above counted', () => {
    for (const area of [WIDE, PHONE]) {
      // The view from above is in the list too (the end at the bottom of its picture), so a half turn into it or out of it counts as a change.
      const ends = plan.steps.map((_, index) => endOf(standOf(plan, index, files.parts, area)));
      const changes = ends.filter((end, index) => index > 0 && end !== ends[index - 1]).length;
      expect(ends.join(' '), JSON.stringify(area)).toBe('rear front front front front front rear front rear front front front front rear');
      expect(changes).toBe(6);
      // Every step whose card names a side is seen from the front, unless the front cannot show its place:
      // the mainboard (the board in hand hides its seat from there) and the fan cable (behind the fan wall).
      const named = plan.steps.map((step, index) => (hasSideWords(plan.guide, index) ? step.id : '')).filter(Boolean);
      expect(named).toEqual(['fit-mainboard', 'drive-data-cable', 'fan-cable', 'floor-cables', 'gpu-modules', 'slide-in-drives']);
      const fromRear = named.filter((id) => ends[idOf(id)] === 'rear');
      expect(fromRear, JSON.stringify(area)).toEqual(['fit-mainboard', 'fan-cable']);
      for (const id of fromRear) {
        const front = scoreCorners(plan, idOf(id), files.parts, area, null).filter((each) => each.corner.startsWith('front'));
        expect(Math.max(...front.map((each) => each.seen)), id).toBeLessThan(END_SEEN_LEAST);
      }
    }
  });

  it('keeps the end the step before was seen from at the bottom of the picture in the view from above', () => {
    // On the stand-in the step before the view from above is seen from the front: the front is at the bottom.
    const real = standOf(plan, idOf('drive-data-cable'), files.parts, WIDE);
    expect([real.corner, real.turn, endOf(real)]).toEqual(['top', 0, 'front']);
    expect(endOf(standOf(plan, idOf('drive-data-cable') - 1, files.parts, WIDE))).toBe('front');
    // The same guide with the second step seen from above: the step before it is seen from the rear, so the rear is at the bottom.
    const guide = structuredClone(files.guide);
    const second = guide.steps[1];
    if (!second) throw new Error('no second step');
    second.camera = { view: 'top' };
    const turned = compileGuide(guide, files.parts);
    expect(endOf(standOf(turned, 0, files.parts, WIDE))).toBe('rear');
    const above = stepView(turned, 1, files.parts, WIDE);
    expect([above.corner, above.turn, above.tilt]).toEqual(['top', 180, TILT_TOP]);
    expect(endOf(above)).toBe('rear');
    // The camera leans a hair towards the rear, so the rear edge of the machine is the one at the bottom.
    const { front } = machineFrame(files.parts);
    expect(above.direction[0] * front[0] + above.direction[1] * front[1] + above.direction[2] * front[2]).toBeLessThan(0);
    const usual = stepView(plan, idOf('drive-data-cable'), files.parts, WIDE);
    expect(usual.direction[0] * front[0] + usual.direction[1] * front[1] + usual.direction[2] * front[2]).toBeGreaterThan(0);
    // Two views from above in a row keep the same end at the bottom.
    const third = guide.steps[2];
    if (!third) throw new Error('no third step');
    third.camera = { view: 'top' };
    const twice = compileGuide(guide, files.parts);
    expect(standOf(twice, 2, files.parts, WIDE).turn).toBe(180);
  });

  it('a step seen from above whose own card names a side keeps the front at the bottom, whatever the step before', () => {
    // The second step seen from above comes after a step seen from the rear (see the test above): the rear is at the bottom...
    const guide = structuredClone(files.guide);
    const second = guide.steps[1];
    if (!second) throw new Error('no second step');
    second.camera = { view: 'top' };
    expect(hasSideWords(guide, 1)).toBe(false);
    const plainPlan = compileGuide(guide, files.parts);
    expect(endOf(standOf(plainPlan, 0, files.parts, WIDE))).toBe('rear');
    expect(standOf(plainPlan, 1, files.parts, WIDE).turn).toBe(180);
    // ...but not when its card says "left" or "right": those words are written from the front.
    for (const text of ['Start with the leftmost socket.', 'The lever is on the right-hand side.']) {
      const worded = structuredClone(guide);
      const step = worded.steps[1];
      if (!step) throw new Error('no second step');
      step.text = text;
      expect(hasSideWords(worded, 1), text).toBe(true);
      const plan2 = compileGuide(worded, files.parts);
      expect(endOf(standOf(plan2, 0, files.parts, WIDE)), text).toBe('rear');
      const above = stepView(plan2, 1, files.parts, WIDE);
      expect([above.corner, above.turn, endOf(above)], text).toEqual(['top', 0, 'front']);
      // The camera leans a hair towards the front, so the front edge of the machine is the one at the bottom.
      const { front } = machineFrame(files.parts);
      expect(above.direction[0] * front[0] + above.direction[1] * front[1] + above.direction[2] * front[2], text).toBeGreaterThan(0);
      // A view from above that follows it, with no side in its words, keeps that end (the front) at the bottom.
      const third = worded.steps[2];
      if (!third) throw new Error('no third step');
      third.camera = { view: 'top' };
      expect(hasSideWords(worded, 2)).toBe(false);
      expect(standOf(compileGuide(worded, files.parts), 2, files.parts, WIDE).turn, text).toBe(0);
    }
  });

  it('does not swing to the front and back for one step between two steps at the rear, unless its card names a side', () => {
    // The floor cables sit between the fan cable and the air cover, both seen from the rear. Their card says
    // "left-hand end" and "right of the middle", so on the stand-in they are seen from the front.
    const floor = idOf('floor-cables');
    expect(hasSideWords(plan.guide, floor)).toBe(true);
    expect(endOf(standOf(plan, floor, files.parts, WIDE))).toBe('front');
    // The same guide with those labels written without a side: the step stays at the rear, which shows its place as well.
    const guide = structuredClone(files.guide);
    for (const item of guide.steps[floor]?.items ?? []) {
      if (!item.cable) continue;
      item.cable.from.label = item.cable.from.label.replace(/,.*$/, ', on the edge');
      item.cable.to.label = item.cable.to.label.replace(/,.*$/, ', on the edge');
    }
    const plain = compileGuide(guide, files.parts);
    expect(hasSideWords(plain.guide, floor)).toBe(false);
    for (const area of [WIDE, PHONE]) {
      const ends = plain.steps.map((_, index) => endOf(standOf(plain, index, files.parts, area)));
      expect(ends.join(' '), JSON.stringify(area)).toBe('rear front front front front front rear rear rear front front front front rear');
      // ...and whichever step is asked for first.
      const again = compileGuide(guide, files.parts);
      expect(endOf(standOf(again, floor, files.parts, area))).toBe('rear');
    }
    // A step with no side in its words that comes after a step at the front does not go to the rear for the step after it.
    expect(hasSideWords(plan.guide, idOf('close-lid'))).toBe(false);
    expect(endOf(standOf(plan, idOf('close-lid'), files.parts, WIDE))).toBe('front');
  });

  it('knows which words name a side', () => {
    const guide = structuredClone(files.guide);
    const first = guide.steps[1];
    if (!first) throw new Error('no step');
    expect(hasSideWords(guide, 1)).toBe(false);
    for (const text of ['Push the left latch down', 'Start at the right-hand end', 'RIGHT of the middle', 'Start with the leftmost slot', 'The rightmost fan goes in last', 'Use the lefthand lever', 'The righthand rail', 'The Right-Hand side']) {
      first.text = text;
      expect(hasSideWords(guide, 1), text).toBe(true);
    }
    // Words that only hold those letters do not count.
    for (const text of ['Keep the board upright', 'Tighten the leftover screws', 'It sits brightly lit', 'A copyright mark', 'The rights of way', 'Lefthanded screws', 'Handmost', 'A cleft handle']) {
      first.text = text;
      expect(hasSideWords(guide, 1), text).toBe(false);
    }
    first.text = 'Lower it in.';
    first.checks = ['The lever on the left is down.'];
    expect(hasSideWords(guide, 1)).toBe(true);
    expect(hasSideWords(guide, 999)).toBe(false);
  });

  it('sees a step from the same place whichever step was worked out first', () => {
    // The step before is the one before it in the guide, never the one that happened to be asked for first.
    const fresh = compileGuide(files.guide, files.parts);
    const backwards = [...fresh.steps.keys()].reverse().map((index) => [index, stepView(fresh, index, files.parts, WIDE)] as const);
    for (const [index, view] of backwards) {
      const forwards = stepView(plan, index, files.parts, WIDE);
      expect([view.corner, view.turn, view.tilt], fresh.steps[index]?.id).toEqual([forwards.corner, forwards.turn, forwards.tilt]);
    }
  });
});

describe('which end of the machine a step is seen from', () => {
  const at = (corner: CornerScore['corner'], seen: number, score: number, entry = 0): CornerScore => ({ corner, turn: 0, tilt: 0, seen, entry, score });

  it('is the front whenever the front shows the place plainly and about as much as the best place', () => {
    // The rear scores better and shows a little more: not clearly more, so the step is seen from the front.
    expect(chooseStand([at('front-right', 0.9, 2), at('rear-right', 1, 2.3)])?.corner).toBe('front-right');
    // Exactly at the limit it is still the front.
    expect(chooseStand([at('front-right', 1 - END_GAIN, 2), at('rear-right', 1, 2.3)])?.corner).toBe('front-right');
    // Among the places at the front it takes the best one that shows the place.
    expect(chooseStand([at('front-right', 0.9, 2), at('front-left', 0.95, 2.05), at('rear-right', 1, 2.3)])?.corner).toBe('front-left');
    // A place at the front that scores best but does not show the place is passed over for one at the front that does.
    expect(chooseStand([at('front-right', 0.5, 2.4), at('front-left', 0.95, 2.05), at('rear-right', 1, 2.3)])?.corner).toBe('front-left');
  });

  it('is the rear when the rear shows clearly more of the place', () => {
    expect(chooseStand([at('front-right', 0.8, 2.1), at('rear-right', 1, 2.3)])?.corner).toBe('rear-right');
    expect(chooseStand([at('front-right', 0, 0.2), at('rear-right', 1, 2.3)])?.corner).toBe('rear-right');
    // Three fifths against all of it (the air cover of the stand-in): in plain sight from the front, but clearly less of it.
    expect(chooseStand([at('front-right', 0.6, 1.47), at('rear-right', 1, 2.22)])?.corner).toBe('rear-right');
  });

  it('never takes the front where the place is poorly in sight from there: a seat is not left hidden for the sake of the front', () => {
    // The board in hand hides its seat from the front (the mainboard of the stand-in).
    expect(chooseStand([at('front-right', 0.34, 0.84), at('rear-right', 0.8, 1.62)])?.corner).toBe('rear-right');
    expect(0.34).toBeLessThan(END_SEEN_LEAST);
    // Both ends show little by the boxes (a board held over a seat among other boards): the best place is taken as it scores.
    expect(chooseStand([at('front-right', 0.37, 1.17), at('rear-right', 0.4, 0.92)])?.corner).toBe('front-right');
    expect(chooseStand([at('front-right', 0.37, 0.9), at('rear-right', 0.4, 1.02)])?.corner).toBe('rear-right');
  });

  it('is the end a piece slides in from', () => {
    // Both ends show the place, but only the rear faces the way the power supplies come in.
    expect(chooseStand([at('front-right', 1, 2.3, 0), at('rear-right', 1, 4.2, 1)])?.corner).toBe('rear-right');
    // ...and only the front faces the way the drives come in.
    expect(chooseStand([at('front-right', 1, 4.4, 1), at('rear-right', 1, 2.3, 0)])?.corner).toBe('front-right');
  });

  it('stays at the rear between two steps at the rear only when asked to, and only when the rear shows the place as well', () => {
    const both = [at('front-right', 1, 2.4), at('rear-right', 1, 2.2), at('rear-left', 0.9, 2.3)];
    expect(chooseStand(both)?.corner).toBe('front-right');
    // Asked to stay: the best place at the rear that shows the place.
    expect(chooseStand(both, undefined, true)?.corner).toBe('rear-left');
    // The rear shows clearly less: the step is seen from the front all the same.
    expect(chooseStand([at('front-right', 1, 2.4), at('rear-right', 0.7, 1.8)], undefined, true)?.corner).toBe('front-right');
  });

  it('keeps to the corner the guide file names', () => {
    expect(chooseStand([at('front-right', 1, 2.3), at('rear-right', 1, 2.2), at('rear-left', 0.2, 0.5)], 'rear-left')?.corner).toBe('rear-left');
    expect(chooseStand([at('front-right', 1, 2.3), at('rear-right', 1, 2.2), at('rear-left', 0.2, 0.5)], 'rear-left', true)?.corner).toBe('rear-left');
    expect(chooseStand([])).toBeNull();
    expect(chooseStand([], 'rear-right')).toBeNull();
  });
});

describe('the body of the machine', () => {
  const model: [[number, number, number], [number, number, number]] = [[0, 0, 0], [448, 800, 176]];
  const up: [number, number, number] = [0, 0, 1];
  const chassis: [[number, number, number], [number, number, number]] = [[4, 36, 0], [444, 788, 172]];

  it('carries the seat of a board lowered into it, and of a unit that slides into it and sticks out a little', () => {
    expect(carriesSeat(chassis, [[20, 250, 10], [428, 450, 24]], model, up)).toBe(true);
    expect(carriesSeat(chassis, [[24, 608, 2], [97.5, 800, 42]], model, up)).toBe(true);
  });

  it('is not a lid over the seat, a cage round it, or a part the seat only touches', () => {
    // A lid: wide enough, but it has no height to speak of and the seat is not in it.
    expect(carriesSeat([[0, 30, 172], [448, 800, 176]], [[20, 250, 10], [428, 450, 24]], model, up)).toBe(false);
    // A cage round a row of drives: it holds the seat, but it is not the body of the machine.
    expect(carriesSeat([[20, 40, 2], [300, 190, 60]], [[30, 40, 4], [290, 180, 56]], model, up)).toBe(false);
    // The lid as a seat: it lies on top of the case, not in it.
    expect(carriesSeat(chassis, [[0, 30, 172], [448, 800, 176]], model, up)).toBe(false);
  });

  it('is told on the stand-in: the case tub carries the mainboard, the drives and the power supplies', () => {
    const { up: machineUp } = machineFrame(files.parts);
    const tubIndex = files.parts.parts.findIndex((part) => part.id.endsWith('/chassis#0'));
    const tubBox = files.parts.parts[tubIndex]?.bbox ?? files.parts.bbox;
    for (const name of ['fit-mainboard', 'slide-in-drives', 'slide-in-power-supplies']) {
      const seats = (plan.steps[idOf(name)]?.movers ?? []).filter((mover) => mover.how === 'slide' && mover.rides < 0).map((mover) => mover.seat);
      expect(seats.length, name).toBeGreaterThan(0);
      expect(seats.every((seat) => carriesSeat(tubBox, seat, files.parts.bbox, machineUp)), name).toBe(true);
    }
    // Nothing else of the stand-in is the body: a cage, a bezel or a lid may still be faded.
    const others = files.parts.parts.filter((part, index) => index !== tubIndex && (plan.steps[0]?.movers ?? []).some((mover) => carriesSeat(part.bbox, mover.seat, files.parts.bbox, machineUp)));
    expect(others.map((part) => part.id)).toEqual([]);
  });
});

describe('the places the camera may stand', () => {
  it('are the four corners, and in a wide area the four places nearly square-on beside them', () => {
    expect(standChoices(52).map((each) => each.turn)).toEqual([52, 22, -52, -22, 128, 158, -128, -158]);
    // On a phone the angled view is already nearly square-on.
    expect(standChoices(30).map((each) => each.turn)).toEqual([30, -30, 150, -150]);
    expect(turnOf('rear-left', 52)).toBe(-128);
  });

  it('point where their names say', () => {
    const { front, right } = machineFrame(files.parts);
    const flat = (turn: number) => directionAt(files.parts, turn, 0);
    const along = (v: readonly number[], axis: readonly number[]) => (v[0] ?? 0) * (axis[0] ?? 0) + (v[1] ?? 0) * (axis[1] ?? 0) + (v[2] ?? 0) * (axis[2] ?? 0);
    expect(along(flat(turnOf('front-right', 52)), front)).toBeGreaterThan(0);
    expect(along(flat(turnOf('front-right', 52)), right)).toBeGreaterThan(0);
    expect(along(flat(turnOf('rear-left', 52)), front)).toBeLessThan(0);
    expect(along(flat(turnOf('rear-left', 52)), right)).toBeLessThan(0);
  });

  it('keep to the side of the step before when nothing else decides', () => {
    // Two steps with the same block: the second is scored with "the step before was seen from the left".
    const { plan: one, parts } = tub([[185, 135, 5], [215, 165, 25]]);
    const fromRight = scoreCorners(one, 0, parts, WIDE, 'rear-right');
    const fromLeft = scoreCorners(one, 0, parts, WIDE, 'rear-left');
    const best = (scores: typeof fromRight) => scores.reduce((a, b) => (b.score > a.score + 1e-9 ? b : a)).corner;
    expect(best(fromRight)).toMatch(/-right$/);
    expect(best(fromLeft)).toMatch(/-left$/);
    expect(standOf(one, 0, parts, WIDE).corner).toBe('front-right');
  });
});

describe('what can be seen of a step', () => {
  it('looks at the face a piece arrives at, and leaves out a screw that rides a board', () => {
    const mainboard = stepSpots(plan, idOf('fit-mainboard'), files.parts);
    expect(mainboard).toHaveLength(25);
    // The top of the board: it comes from above.
    expect(new Set(mainboard.map((spot) => spot.point[2]))).toEqual(new Set([plan.steps[idOf('fit-mainboard')]?.movers[0]?.seat[1][2]]));
    // The front faces of the drives: they come from the front.
    const drives = stepSpots(plan, idOf('slide-in-drives'), files.parts);
    expect(new Set(drives.map((spot) => spot.point[1]))).toEqual(new Set([36]));
    // A step with no shape: the parts it points at.
    expect(stepSpots(plan, idOf('thermal-paste'), files.parts).length).toBeGreaterThan(0);
  });

  it('takes a part whose box holds a piece with room to spare for a tub: open above, walls all round', () => {
    const { plan: inTub, parts } = tub([[185, 135, 5], [215, 165, 25]]);
    const spots = stepSpots(inTub, 0, parts);
    const { up } = machineFrame(parts);
    const walls = [parts.parts[0]?.bbox ?? parts.bbox];
    // From high up every spot is seen over the wall; from nearly level none is.
    expect(seenShare(spots, walls, directionAt(parts, 52, 60), up)).toBe(1);
    expect(seenShare(spots, walls, directionAt(parts, 52, 5), up)).toBe(0);
    expect(seenShare([], walls, directionAt(parts, 52, 5), up)).toBe(1);
  });
});

describe('a step with numbered pieces: the place that shows most of its holes', () => {
  it('may be seen from every place of the end the rule chose, and from nearly straight on to that end; never from the other end', () => {
    const step = idOf('mainboard') >= 0 ? idOf('mainboard') : 0;
    for (const area of [WIDE, PHONE]) {
      const stand = standOf(plan, step, files.parts, area);
      const angled = standChoices(0).length; // (only to show the import is the same list the rule uses)
      expect(angled).toBeGreaterThan(0);
      const places = holeStands(stand, Math.abs(stand.corner === 'top' ? 0 : stand.turn) > 90 ? 180 - Math.abs(stand.turn) : Math.abs(stand.turn));
      // The rule's own place is the first.
      expect(places[0]).toEqual({ turn: stand.turn, tilt: stand.tilt });
      const end = endOf(stand);
      for (const place of places) {
        expect(endOf({ corner: place.turn > 90 || place.turn < -90 ? 'rear-right' : 'front-right', turn: place.turn })).toBe(end);
        expect(place.tilt === stand.tilt || place.tilt === NEARLY_SQUARE_TILT).toBe(true);
      }
      // Nearly straight on, to either side.
      const straight = end === 'rear' ? 180 - NEARLY_SQUARE_TURN : NEARLY_SQUARE_TURN;
      expect(places.some((place) => place.turn === straight)).toBe(true);
      expect(places.some((place) => place.turn === -straight)).toBe(true);
      expect(new Set(places.map((place) => place.turn + '/' + place.tilt)).size).toBe(places.length);
    }
  });

  it('at the rear of a phone: both rear corners, the square-on places, and 170 degrees round either way', () => {
    expect(holeStands({ corner: 'rear-right', turn: 147, tilt: 40 }, 33).map((place) => place.turn)).toEqual([147, 158, -147, -158, 170, -170]);
    // An angled view too close to square-on for the square-on places: the two corners and the two nearly straight behind.
    expect(holeStands({ corner: 'rear-right', turn: 150, tilt: 40 }, 30).map((place) => place.turn)).toEqual([150, -150, 170, -170]);
    // A wide free area also has the square-on places.
    expect(holeStands({ corner: 'rear-left', turn: -128, tilt: 50 }, 52).map((place) => place.turn)).toEqual([-128, 128, 158, -158, -170, 170]);
    expect(holeStands({ corner: 'front-right', turn: 52, tilt: 50 }, 52).map((place) => place.turn)).toEqual([52, 22, -52, -22, 10, -10]);
    // A rule's place lower than 40 degrees up: nearly straight on is also tried from 40.
    expect(holeStands({ corner: 'rear-right', turn: 158, tilt: 36 }, 52)).toEqual([
      { turn: 158, tilt: 36 },
      { turn: 128, tilt: 36 },
      { turn: -128, tilt: 36 },
      { turn: -158, tilt: 36 },
      { turn: 170, tilt: 36 },
      { turn: -170, tilt: 36 },
      { turn: 170, tilt: 40 },
      { turn: -170, tilt: 40 },
    ]);
    // From above there is one place.
    expect(holeStands({ corner: 'top', turn: 0, tilt: 84 }, 52)).toEqual([{ turn: 0, tilt: 84 }]);
  });

  it('takes the place with the most holes in plain sight; the rule\'s own place unless another shows more', () => {
    // The phone, step 1 (measured by the engineer before): 4 of 9 from the corner, all 9 from nearly straight behind.
    expect(chooseForHoles([{ plain: 4, place: 0.83 }, { plain: 5, place: 0.91 }, { plain: 9, place: 0.94 }, { plain: 9, place: 0.94 }])).toBe(2);
    // Nothing shows more: the rule's place stays.
    expect(chooseForHoles([{ plain: 6, place: 0.8 }, { plain: 6, place: 0.9 }, { plain: 5, place: 1 }])).toBe(0);
    expect(chooseForHoles([{ plain: 9, place: 0.8 }])).toBe(0);
    expect(chooseForHoles([])).toBe(0);
  });

  it('does not take a place that shows clearly less of where the piece in hand goes', () => {
    expect(chooseForHoles([{ plain: 4, place: 0.83 }, { plain: 9, place: 0.5 }, { plain: 6, place: 0.8 }])).toBe(2);
    expect(chooseForHoles([{ plain: 4, place: 0.83 }, { plain: 9, place: 0.5 }])).toBe(0);
  });
});
