// Checks the plan made from a guide: which step fits which part, what moves as one piece, which
// way each piece comes in and how far out it starts, and what rides on what.
import { describe, expect, it } from 'vitest';
import { checkGuide } from './check';
import { compileGuide, indexParts, isEmptyBox, type GuidePlan, type PlanStep } from './compile';
import { standin } from './testfiles';
import { kitGuide, kitParts } from './testkit';

const round = (value: number): number => Math.round(value);
const stepOf = (plan: GuidePlan, id: string): PlanStep => {
  const step = plan.steps.find((each) => each.id === id);
  if (!step) throw new Error(`the plan has no step "${id}"`);
  return step;
};

describe('the stand-in plan', () => {
  const { guide, parts } = standin();
  const plan = compileGuide(guide, parts);
  const idOf = (index: number): string => parts.parts[index]?.id ?? '';

  it('places 143 of 143 parts: 50 there from the start, 93 fitted by the steps', () => {
    expect(plan.count).toBe(143);
    expect([...plan.fitAt].filter((step) => step < 0)).toHaveLength(50);
    expect([...plan.fitAt].filter((step) => step >= 0)).toHaveLength(93);
    // Every part goes by a name, and every part a step fits is one of that step's own.
    expect([...plan.bindingOf].every((binding) => binding >= 0)).toBe(true);
    plan.steps.forEach((step) => {
      expect([...step.active].every((index) => plan.fitAt[index] === step.index)).toBe(true);
      expect(step.active.length).toBe([...plan.fitAt].filter((at) => at === step.index).length);
    });
    expect(plan.problems).toEqual([]);
  });

  it('moves the mainboard as one piece of 5 parts and each GPU module as one of 3', () => {
    const board = stepOf(plan, 'fit-mainboard').movers[0];
    expect(board?.parts.length).toBe(5);
    expect([...(board?.parts ?? [])].every((index) => idOf(index).includes('/mainboard#0/'))).toBe(true);
    const modules = stepOf(plan, 'gpu-modules').movers;
    expect(modules).toHaveLength(8);
    modules.forEach((mover, at) => {
      expect(mover.parts.length).toBe(3);
      expect([...mover.parts].every((index) => idOf(index).includes(`/gpu-${at}#0/`))).toBe(true);
    });
  });

  it('lets the mainboard screws ride the mainboard and the lid screws ride the lid', () => {
    const first = stepOf(plan, 'fit-mainboard');
    const screws = first.movers.slice(1);
    expect(screws).toHaveLength(9);
    expect(screws.every((mover) => mover.rides === 0 && first.movers[0]?.rides === -1)).toBe(true);
    // Numbered in the order written: the middle screw is number 1.
    expect(screws.map((mover) => mover.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(idOf(screws[0]?.parts[0] ?? -1)).toBe('standin-4u#0/screw-20#0');
    const last = stepOf(plan, 'close-lid');
    expect(last.movers).toHaveLength(17);
    expect(last.movers.slice(1).every((mover) => mover.rides === 0 && mover.number === 0)).toBe(true);
  });

  it('starts every piece clear of the case, and the screws just above their holes', () => {
    const dist = (id: string, mover = 0) => round(stepOf(plan, id).movers[mover]?.dist ?? -1);
    expect(dist('fit-mainboard')).toBe(199);
    expect(dist('fit-mainboard', 1)).toBe(48);
    expect(dist('seat-processors')).toBe(196);
    expect(dist('fit-heatsinks')).toBe(190);
    expect(dist('fit-memory')).toBe(195);
    expect(dist('air-cover')).toBe(197);
    expect(dist('gpu-board')).toBe(159);
    expect(dist('gpu-modules')).toBe(154);
    expect(dist('close-lid')).toBe(188);
    expect(dist('close-lid', 1)).toBe(48);
    expect(dist('slide-in-drives')).toBe(163);
    expect(dist('slide-in-power-supplies')).toBe(217);
  });

  it('numbers big pieces without treating them as screws: same start as unnumbered, nothing ridden', () => {
    // An author adds "numbered" to the modules, the drives and the power supplies ("work from left to right").
    const numberedGuide = structuredClone(guide);
    const wanted = ['gpu-modules', 'slide-in-drives', 'slide-in-power-supplies'];
    for (const id of wanted) {
      const item = numberedGuide.steps.find((step) => step.id === id)?.items[0];
      if (!item) throw new Error(`the stand-in guide has no step "${id}"`);
      item.numbered = true;
      item.order = 'From left to right.';
    }
    expect(checkGuide(numberedGuide, parts)).toEqual([]);
    const numbered = compileGuide(numberedGuide, parts);
    for (const id of wanted) {
      const before = stepOf(plan, id).movers;
      const after = stepOf(numbered, id).movers;
      // Numbered 1, 2, 3... in the order written.
      expect(after.map((mover) => mover.number)).toEqual(after.map((_, at) => at + 1));
      // The same way in and the same start as when they were not numbered (not eight of their own lengths out)...
      expect(after.map((mover) => [round(mover.dist), mover.dir.join()])).toEqual(before.map((mover) => [round(mover.dist), mover.dir.join()]));
      // ...inside the picture, and riding nothing.
      expect(after.every((mover) => mover.dist <= numbered.diag / 2 && mover.rides === -1)).toBe(true);
    }
    expect(round(stepOf(numbered, 'gpu-modules').movers[0]?.dist ?? -1)).toBe(154);
    expect(round(stepOf(numbered, 'slide-in-power-supplies').movers[0]?.dist ?? -1)).toBe(217);
    // The numbered screws of step 1 are still screws: just above their holes, riding the mainboard.
    expect(stepOf(numbered, 'fit-mainboard').movers.slice(1).every((mover) => round(mover.dist) === 48 && mover.rides === 0)).toBe(true);
  });

  it('brings the drives in from the front and the power supplies in from the rear', () => {
    const drives = stepOf(plan, 'slide-in-drives');
    expect(drives.movers).toHaveLength(8);
    expect(drives.movers.every((mover) => mover.dir.join() === '0,-1,0' && mover.how === 'slide')).toBe(true);
    // Held out, a drive is wholly in front of the front panel (the lowest y of the model is 0).
    drives.movers.forEach((mover) => expect(mover.seat[1][1] - mover.dist).toBeLessThan(0));
    const supplies = stepOf(plan, 'slide-in-power-supplies');
    expect(supplies.movers).toHaveLength(4);
    expect(supplies.movers.every((mover) => mover.dir.join() === '0,1,0')).toBe(true);
    // Held out, a power supply is wholly behind the rear of the case (y = 788).
    supplies.movers.forEach((mover) => expect(mover.seat[0][1] + mover.dist).toBeGreaterThan(788));
    expect(supplies.gates).toEqual(['no-power-cord']);
  });

  it('plays each step for as long as the design says', () => {
    expect(plan.steps.map((step) => step.durationMs)).toEqual([4135, 1475, 0, 1475, 2700, 2000, 2000, 3400, 1400, 4100, 2525, 3260, 2525, 1825]);
  });

  it('holds the steps with a warning, and only those', () => {
    expect(plan.steps.filter((step) => step.gates.length > 0).map((step) => `${step.id}:${step.gates.join('+')}`)).toEqual([
      'fit-mainboard:static',
      'seat-processors:socket-pins',
      'gpu-board:static',
      'gpu-modules:static',
      'slide-in-power-supplies:no-power-cord',
    ]);
  });

  it('knows its six cables: four with a shape, two drawn from their routes, each with two named ends', () => {
    expect(plan.cables).toHaveLength(6);
    expect(plan.cables.filter((cable) => cable.part >= 0 && cable.mover >= 0)).toHaveLength(4);
    expect(plan.cables.filter((cable) => cable.part < 0 && cable.mover < 0 && cable.path !== null)).toHaveLength(2);
    for (const cable of plan.cables) {
      expect(cable.path?.total ?? 0).toBeGreaterThan(50);
      expect(cable.from.label.length).toBeGreaterThan(0);
      expect(cable.to.label.length).toBeGreaterThan(0);
      expect(cable.from.rough || cable.to.rough).toBe(false);
      expect(plan.bindings[cable.from.on]?.name).toBe(cable.from.onName);
    }
    const floor = stepOf(plan, 'floor-cables');
    expect(floor.movers).toHaveLength(0);
    expect(floor.cables).toHaveLength(2);
    expect(plan.cables[floor.cables[0] ?? -1]?.radius).toBe(4);
    // A cable with a shape is a piece of its step that never moves.
    const data = stepOf(plan, 'drive-data-cable').movers[0];
    expect(data?.how).toBe('cable');
    expect(data?.dist).toBe(0);
  });

  it('points at the processors for the step that fits nothing with a shape', () => {
    const paste = stepOf(plan, 'thermal-paste');
    expect(paste.active.length).toBe(0);
    expect([...paste.anchors].map(idOf)).toEqual(['standin-4u#0/cpu-0#0', 'standin-4u#0/cpu-1#0']);
    expect(plan.bindings.find((binding) => binding.key === 'thermal-paste')).toEqual({ key: 'thermal-paste', name: 'Thermal paste', pn: null, found: 'Accessory bag', pieces: [], qty: 1, unit: 'syringe', step: null, usedBy: [2] });
  });

  it('keeps a box of what is built and a box of what each step sweeps', () => {
    for (const step of plan.steps) {
      expect(isEmptyBox(step.builtBox)).toBe(false);
      expect(isEmptyBox(step.sweptBox)).toBe(false);
    }
    // Nothing is built outside the model, and the last step is built on everything but its own pieces.
    expect(stepOf(plan, 'fit-mainboard').builtBox).toEqual([[0, 0, 0], [448, 790, 176]]);
    expect(stepOf(plan, 'slide-in-power-supplies').builtBox).toEqual([[0, 0, 0], [448, 790, 176]]);
    // The drives sweep out in front of the machine, the power supplies out behind it.
    expect(stepOf(plan, 'slide-in-drives').sweptBox[0][1]).toBeLessThan(-100);
    expect(stepOf(plan, 'slide-in-power-supplies').sweptBox[1][1]).toBeGreaterThan(1000);
  });
});

describe('the plan of the made-up guide', () => {
  const parts = kitParts();
  const guide = kitGuide();
  const plan = compileGuide(guide, parts, checkGuide(guide, parts));

  it('resolves a group id to every part under it', () => {
    const { partOfId, partsOfGroup } = indexParts(parts);
    expect(partOfId.get('kit#0/chip#0')).toBe(6);
    expect(partsOfGroup.get('kit#0/board#0')).toEqual([1, 2]);
    expect(partsOfGroup.get('kit#0')).toHaveLength(14);
    expect(plan.bindings.find((binding) => binding.key === 'board')?.pieces).toEqual([[1, 2]]);
  });

  it('numbers the screws in the order the binding lists them, each riding the board', () => {
    const step = stepOf(plan, 'fit-board');
    expect([...step.active]).toEqual([1, 2, 4, 3, 5]);
    expect(step.movers.map((mover) => [mover.number, mover.rides])).toEqual([[0, -1], [1, 0], [2, 0], [3, 0]]);
  });

  it('takes the way in from the guide when the model does not say, and fades a label in where it sits', () => {
    const slide = stepOf(plan, 'slide-in');
    expect(slide.movers.map((mover) => mover.dir.join())).toEqual(['0,-1,0', '0,1,0']);
    const close = stepOf(plan, 'close');
    expect(close.movers.map((mover) => mover.how)).toEqual(['slide', 'appear']);
    expect(close.movers[1]?.dist).toBe(0);
  });

  it('starts a piece that comes in from the side clear of the far wall', () => {
    const [drive, psu] = stepOf(plan, 'slide-in').movers;
    // The case runs from y = 0 to y = 300; the drive seats at y 0..90, the power unit at y 210..300.
    expect((drive?.seat[1][1] ?? 0) - (drive?.dist ?? 0)).toBeLessThan(0);
    expect((psu?.seat[0][1] ?? 0) + (psu?.dist ?? 0)).toBeGreaterThan(300);
  });

  it('honours a start distance written in the guide', () => {
    const changed = kitGuide();
    const item = changed.steps[1]?.items[0];
    if (item) item.move = { dist: 33 };
    expect(stepOf(compileGuide(changed, parts), 'fit-chip').movers[0]?.dist).toBe(33);
  });

  it('lets a numbered item of big pieces ride nothing, even straight after a placed piece', () => {
    // The two feet go on after the lid in the last step, numbered: they are not screws.
    const changed = kitGuide();
    changed.base = ['case'];
    changed.steps[5]?.items.splice(1, 0, { use: 'feet', qty: 2, numbered: true, order: 'Front, then rear.', move: { from: 'below' } });
    expect(checkGuide(changed, parts)).toEqual([]);
    const step = stepOf(compileGuide(changed, parts), 'close');
    const feet = step.movers.filter((mover) => mover.number > 0);
    expect(feet.map((mover) => [mover.number, mover.rides, mover.dir.join()])).toEqual([[1, -1, '0,0,-1'], [2, -1, '0,0,-1']]);
    // The same start as the same feet unnumbered: clear of what is built, not eight of their own heights (40 mm).
    const plain = kitGuide();
    plain.base = ['case'];
    plain.steps[5]?.items.splice(1, 0, { use: 'feet', qty: 2, move: { from: 'below' } });
    const plainFeet = stepOf(compileGuide(plain, parts), 'close').movers.filter((mover) => mover.item === 1);
    expect(feet.map((mover) => mover.dist)).toEqual(plainFeet.map((mover) => mover.dist));
    expect(feet.every((mover) => mover.dist <= plan.diag / 2)).toBe(true);
    // A numbered item of real screws still rides the piece placed before it.
    expect(stepOf(plan, 'fit-board').movers.slice(1).every((mover) => mover.rides === 0)).toBe(true);
  });

  it('gives a screw with nothing to ride no ride at all', () => {
    const changed = kitGuide();
    changed.steps[0]?.items.reverse(); // the screws first, then the board they hold
    const step = stepOf(compileGuide(changed, parts), 'fit-board');
    expect(step.movers.slice(0, 3).map((mover) => mover.rides)).toEqual([-1, -1, -1]);
  });

  it('marks a cable end roughly when the guide gives it no position', () => {
    const changed = kitGuide();
    const cable = changed.steps[3]?.items[1]?.cable;
    if (cable) delete cable.route;
    const loose = compileGuide(changed, parts).cables[1];
    expect(loose?.path).toBeNull();
    expect(loose?.from.rough).toBe(true);
    expect(loose?.to.rough).toBe(true);
    // On the part, at the spot nearest the other end.
    expect(loose?.to.at).toEqual([100, 150, 18]);
  });

  it('lists the problems that are about each step', () => {
    const changed = kitGuide();
    delete changed.steps[0]?.tools;
    const withWarning = compileGuide(changed, parts);
    expect(withWarning.problems.map((problem) => problem.code)).toEqual(['TORQUE_NO_TOOL']);
    expect(stepOf(withWarning, 'fit-board').problems).toEqual([0]);
    expect(stepOf(withWarning, 'fit-chip').problems).toEqual([]);
  });
});
