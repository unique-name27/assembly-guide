// Cables while building: the tube of a cable drawn from its route alone, and what is on show at each step.
import { describe, expect, it } from 'vitest';
import { cablePath } from '../../guide/cablePath';
import { compileGuide } from '../../guide/compile';
import { newStepPose, stepPoseAt } from '../../guide/pose';
import { kitGuide, kitParts } from '../../guide/testkit';
import { STUDIO } from '../looks/studio';
import { BEHIND_STRENGTH, createCableDraw, evenPoints, ROUTE_FRONT_ORDER, tubeGeometryData } from './cableDraw';

// Along x, up, back along y: two right-angle corners, rounded.
const bent = cablePath(
  [
    [0, 0, 0],
    [60, 0, 0],
    [60, 0, 40],
    [60, 50, 40],
  ],
  12,
);
const straight = cablePath(
  [
    [0, 0, 0],
    [100, 0, 0],
  ],
  12,
);

describe('the points along a cable', () => {
  it('start and end where the route does and are evenly spaced', () => {
    const points = evenPoints(bent);
    const count = points.length / 3;
    expect([points[0], points[1], points[2]]).toEqual([0, 0, 0]);
    expect(points[(count - 1) * 3]).toBeCloseTo(60, 9);
    expect(points[(count - 1) * 3 + 1]).toBeCloseTo(50, 9);
    expect(points[(count - 1) * 3 + 2]).toBeCloseTo(40, 9);
    // On the straight route every piece is exactly as long as the next.
    const even = evenPoints(straight, 3);
    const pieces = even.length / 3 - 1;
    expect(pieces).toBe(34);
    for (let index = 0; index < pieces; index++) expect((even[(index + 1) * 3] ?? 0) - (even[index * 3] ?? 0)).toBeCloseTo(100 / 34, 9);
    // A very long route is not cut into more pieces than the limit.
    expect(evenPoints(straight, 0.001, 50).length / 3).toBe(51);
  });
});

describe('the tube along a cable', () => {
  const tube = tubeGeometryData(bent, 3, 8);

  it('has a ring at every point, eight round, at the radius asked for', () => {
    expect(tube.positions.length).toBe((tube.rings * 8 + 2) * 3);
    expect(tube.normals.length).toBe(tube.positions.length);
    const centres = evenPoints(bent);
    for (let ring = 0; ring < tube.rings; ring++) {
      for (let k = 0; k < 8; k++) {
        const at = (ring * 8 + k) * 3;
        const far = Math.hypot((tube.positions[at] ?? 0) - (centres[ring * 3] ?? 0), (tube.positions[at + 1] ?? 0) - (centres[ring * 3 + 1] ?? 0), (tube.positions[at + 2] ?? 0) - (centres[ring * 3 + 2] ?? 0));
        expect(far).toBeCloseTo(3, 4);
        expect(Math.hypot(tube.normals[at] ?? 0, tube.normals[at + 1] ?? 0, tube.normals[at + 2] ?? 0)).toBeCloseTo(1, 4);
      }
    }
    expect([...tube.positions].every(Number.isFinite)).toBe(true);
    expect(Math.max(...tube.indices)).toBe(tube.rings * 8 + 1);
  });

  it('draws more of itself the further along it is asked for, in whole triangles', () => {
    expect(tube.indexCountAt(0)).toBe(0);
    let last = 0;
    for (let share = 0.01; share < 1; share += 0.01) {
      const count = tube.indexCountAt(share);
      expect(count % 3).toBe(0);
      expect(count).toBeGreaterThanOrEqual(last);
      last = count;
    }
    expect(tube.indexCountAt(0.5)).toBeGreaterThan(tube.indexCountAt(0.25));
    expect(tube.indexCountAt(Number.NaN)).toBe(0);
    expect(tube.indexCountAt(7)).toBe(tube.indices.length);
  });

  it('closes its far end only when it is drawn all the way', () => {
    // The cap at the B end is the last eight triangles, all round the last point.
    const endCap = tube.rings * 8 + 1;
    const cap = [...tube.indices.slice(-24)];
    expect(cap.filter((index) => index === endCap)).toHaveLength(8);
    expect(tube.indexCountAt(1)).toBe(tube.indices.length);
    expect(tube.indexCountAt(0.999)).toBeLessThanOrEqual(tube.indices.length - 24);
    // The cap at the A end is drawn from the first sliver on.
    expect(tube.indexCountAt(0.0001)).toBe(24);
    expect([...tube.indices.slice(0, 24)].filter((index) => index === tube.rings * 8)).toHaveLength(8);
  });

  it('does not fold over at a corner: every ring lies ahead of the ring before it', () => {
    const centres = evenPoints(bent);
    for (let ring = 0; ring + 1 < tube.rings; ring++) {
      const before = Math.max(0, ring - 1) * 3;
      const after = Math.min(tube.rings - 1, ring + 1) * 3;
      const tangent = [(centres[after] ?? 0) - (centres[before] ?? 0), (centres[after + 1] ?? 0) - (centres[before + 1] ?? 0), (centres[after + 2] ?? 0) - (centres[before + 2] ?? 0)];
      for (let k = 0; k < 8; k++) {
        const at = ((ring + 1) * 8 + k) * 3;
        const ahead = ((tube.positions[at] ?? 0) - (centres[ring * 3] ?? 0)) * (tangent[0] ?? 0) + ((tube.positions[at + 1] ?? 0) - (centres[ring * 3 + 1] ?? 0)) * (tangent[1] ?? 0) + ((tube.positions[at + 2] ?? 0) - (centres[ring * 3 + 2] ?? 0)) * (tangent[2] ?? 0);
        expect(ahead).toBeGreaterThan(0);
      }
    }
  });
});

describe('the cables of a guide while building', () => {
  const parts = kitParts();
  const plan = compileGuide(kitGuide(), parts);
  const cablesStep = plan.steps.findIndex((step) => step.id === 'cables');
  const size = Math.hypot(200, 300, 107.2);
  const named = (draw: ReturnType<typeof createCableDraw>, name: string) => draw.object3d.children.filter((child) => child.name === name);

  it('draws nothing in "Look around"', () => {
    const draw = createCableDraw(STUDIO.step, size);
    draw.setPlan(plan);
    expect(draw.object3d.visible).toBe(false);
    expect(draw.cables()).toEqual([]);
    draw.dispose();
  });

  it('makes a tube only for the cable that has no shape of its own', () => {
    const draw = createCableDraw(STUDIO.step, size);
    draw.setPlan(plan);
    expect(named(draw, 'cable-tube')).toHaveLength(1);
    // A dashed route and a solid line for each of the two cables.
    expect(named(draw, 'cable-route')).toHaveLength(4);
    draw.dispose();
  });

  it('draws each line twice: where it is in plain sight, and again, much quieter, for the stretch behind something', () => {
    const draw = createCableDraw(STUDIO.step, size);
    draw.setPlan(plan);
    const front = named(draw, 'cable-route') as unknown as { visible: boolean; renderOrder: number; geometry: unknown; material: { depthTest: boolean; opacity: number; uniforms: Record<string, { value: unknown }> } }[];
    const behind = named(draw, 'cable-route-behind') as unknown as typeof front;
    expect(behind).toHaveLength(front.length);
    // The one in plain sight is tested against what stands in front, and counts as a little nearer to the camera
    // than the middle of the cable it runs along; the one behind is drawn over everything.
    expect(front.every((line) => line.material.depthTest)).toBe(true);
    expect(front.every((line) => Number(line.material.uniforms.pull?.value) >= 8)).toBe(true);
    expect(behind.every((line) => !line.material.depthTest)).toBe(true);
    // It is drawn with the marks at the seats, before the see-through copies; the stretch behind after everything.
    expect(front.every((line) => line.renderOrder < 1)).toBe(true);
    expect(front.some((line) => line.renderOrder === ROUTE_FRONT_ORDER)).toBe(true);
    expect(behind.every((line) => line.renderOrder > 10)).toBe(true);
    // Each twin shares its line's shape, is on show exactly when the line is, and is drawn at a set share of its strength.
    const step = cablesStep;
    draw.setStep(step);
    const pose = stepPoseAt(plan, step, 0.5, newStepPose(plan, step));
    draw.update(pose);
    front.forEach((line, index) => {
      const twin = behind.find((each) => each.geometry === line.geometry && Math.abs(each.material.opacity - line.material.opacity * BEHIND_STRENGTH) < 1e-9 && each.visible === line.visible);
      expect(twin, 'line ' + index).toBeDefined();
    });
    expect(front.some((line) => line.visible)).toBe(true);
    expect(BEHIND_STRENGTH).toBeLessThanOrEqual(0.5);
    draw.dispose();
  });

  it('shows nothing of a cable before its step, grows it during its step, and keeps the tube afterwards', () => {
    const draw = createCableDraw(STUDIO.step, size);
    draw.setPlan(plan);
    const tube = named(draw, 'cable-tube')[0];
    draw.setStep(cablesStep - 1);
    expect(draw.object3d.visible).toBe(true);
    expect(tube?.visible).toBe(false);
    expect(named(draw, 'cable-route').some((line) => line.visible)).toBe(false);

    draw.setStep(cablesStep);
    const pose = newStepPose(plan, cablesStep);
    draw.update(stepPoseAt(plan, cablesStep, 0, pose));
    // Before anything is drawn the whole route of both cables shows, dashed.
    expect(draw.cables()).toEqual([
      { cable: 0, drawn: 0, shaped: true, route: true },
      { cable: 1, drawn: 0, shaped: false, route: true },
    ]);
    expect(tube?.visible).toBe(false);
    expect(named(draw, 'cable-route').filter((line) => line.visible)).toHaveLength(2);

    let before = 0;
    for (const t of [0.7, 0.8, 0.9, 0.97]) {
      draw.update(stepPoseAt(plan, cablesStep, t, pose));
      const now = draw.cables()[1]?.drawn ?? 0;
      expect(now).toBeGreaterThanOrEqual(before);
      before = now;
    }
    expect(before).toBeGreaterThan(0);

    draw.update(stepPoseAt(plan, cablesStep, 1, pose));
    expect(draw.cables().map((cable) => cable.drawn)).toEqual([1, 1]);
    expect(tube?.visible).toBe(true);
    // At rest the dashed routes stay (the pattern that marks this step's cables); the solid lines have gone.
    expect(named(draw, 'cable-route').filter((line) => line.visible)).toHaveLength(2);

    draw.setStep(cablesStep + 1);
    expect(tube?.visible).toBe(true);
    expect(named(draw, 'cable-route').some((line) => line.visible)).toBe(false);
    draw.setStep(plan.steps.length);
    expect(tube?.visible).toBe(true);

    draw.setStep(null);
    expect(draw.object3d.visible).toBe(false);
    draw.dispose();
  });
});
