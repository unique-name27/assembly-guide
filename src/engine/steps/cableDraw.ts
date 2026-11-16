/**
 * Cables while building step by step. No cable ever travels: its route is drawn from its A end to
 * its B end.
 *
 *   the whole route   a two-tone dashed line from the moment the step is on show: the still at
 *                     the start already says where the cable runs. Where nothing solid stands in
 *                     front of it, it is drawn at full strength; where it runs behind something
 *                     (under the board that has just been lowered over it, behind the piece
 *                     still in hand) it is drawn thinner and much quieter, so that stretch
 *                     reads as "behind" and not as lying on top. A see-through copy or a faded
 *                     part does not count as in front: the route shows through it.
 *   the part drawn    a solid line that grows along the route from A to B as the step plays
 *   a cable with no shape in the model   a tube along the route, which grows with that line and
 *                     stays for the rest of the guide (with the dashed line on it during its step)
 *   a cable with a shape                 its own part comes up as the line passes (the pose makes
 *                     it solid); the solid line then goes, and the dashed route stays on it,
 *                     quieter, for the rest of the step: the pattern that says "this step's cable"
 *
 * In "Look around" none of this is drawn. Nothing here can be clicked, and nothing is ever faded.
 */
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import type { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import type { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { pointAt, type CablePath } from '../../guide/cablePath';
import type { GuidePlan } from '../../guide/compile';
import type { StepPose } from '../../guide/pose';
import type { Vec3 } from '../../schema/parts';
import type { Look } from '../looks/look';
import { restyleTwoTone, solidLine, staticSegments, twoToneLine } from './lines';

export interface CableDraw {
  readonly object3d: Group;
  /** Builds the lines (and, for a cable with no shape, the tube) of every cable of the guide that has a route: once per guide. */
  setPlan(plan: GuidePlan | null): void;
  /** Which cables are complete, which belong to this step: once per step change. Null: nothing is drawn ("Look around"). */
  setStep(step: number | null): void;
  /** Draw ranges and strengths from a pose: every frame of a move. O(cables of the step). */
  update(pose: StepPose): void;
  setStyle(style: Look['step']): void;
  /** One row per cable of the step on show: how much of it is drawn, and whether it has a shape of its own. */
  cables(): { cable: number; drawn: number; shaped: boolean; route: boolean }[];
  /**
   * For checks: the two passes of the dashed route of each cable of the step on show, read from what
   * is drawn: the stretch in plain sight and the stretch behind something. Each says whether it is
   * on show, how wide it is (CSS pixels), how strongly it shows (0 to 1), whether it is drawn only
   * where nothing stands in front (it tests depth), and when it is drawn (a higher number is later).
   */
  passes(): { cable: number; inSight: RoutePass; behind: RoutePass }[];
  dispose(): void;
}

/** One pass of a cable's dashed route, as it is drawn right now. */
export interface RoutePass {
  shown: boolean;
  widthPx: number;
  strength: number;
  testsDepth: boolean;
  order: number;
}

/** The route is cut into pieces about this long (millimetres), so "drawn up to here" moves smoothly... */
const PIECE_MM = 3;
/** ...but never into more than this many. */
const MOST_PIECES = 600;
const TUBE_SIDES = 8;
/** Widths of the dashed route line and of the solid line that draws along it, in CSS pixels. */
const ROUTE_PX = 3;
const DRAWN_PX = 4.5;
/** The stretch behind something: drawn after the parts, the faded ones included, over everything... */
const ROUTE_ORDER = 18;
const DRAWN_ORDER = 19;
/** ...thinner, and at this share of the strength of the stretch in plain sight. */
const ROUTE_BEHIND_PX = 2;
export const BEHIND_STRENGTH = 0.4;
/**
 * The stretch in plain sight: drawn with the marks at the seats, before the see-through copies and
 * the faded parts, which are laid over it and let it show through (see seatMarks.ts).
 */
export const ROUTE_FRONT_ORDER = 0.35;
const DRAWN_FRONT_ORDER = 0.36;
/**
 * A route runs down the middle of its cable, so when it is tested against what stands in front it
 * counts as this many cable radii nearer to the camera (and at least so many millimetres): the
 * cable's own skin, and the surface it lies on, are not "in front" of it.
 */
const PULL_RADII = 3;
const PULL_LEAST = 8;

export interface TubeData {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  /** How many rings the tube has; ring 0 is at the A end. */
  rings: number;
  /** How many indices draw the tube from its A end up to `share` of its length (0 to 1); all of them, end cap included, at 1. */
  indexCountAt(share: number): number;
}

/** The points of a path, evenly spaced along it: three numbers each, first and last included. */
export function evenPoints(path: CablePath, pieceLength = PIECE_MM, most = MOST_PIECES): Float64Array {
  const pieces = Math.max(1, Math.min(most, Math.ceil(path.total / Math.max(pieceLength, 1e-6))));
  const out = new Float64Array((pieces + 1) * 3);
  const point: Vec3 = [0, 0, 0];
  for (let index = 0; index <= pieces; index++) {
    pointAt(path, index / pieces, point);
    out[index * 3] = point[0];
    out[index * 3 + 1] = point[1];
    out[index * 3 + 2] = point[2];
  }
  return out;
}

/** Pure: a tube along a rounded path, ring by ring, so "drawn up to this share" is a draw range. */
export function tubeGeometryData(path: CablePath, radius: number, sides = TUBE_SIDES): TubeData {
  const centres = evenPoints(path);
  const rings = centres.length / 3;
  const around = Math.max(3, Math.floor(sides));
  // Two caps (a middle point each) and `rings` rings.
  const positions = new Float32Array((rings * around + 2) * 3);
  const normals = new Float32Array((rings * around + 2) * 3);
  const tangentAt = (ring: number): Vec3 => {
    const a = Math.max(0, ring - 1) * 3;
    const b = Math.min(rings - 1, ring + 1) * 3;
    const x = (centres[b] ?? 0) - (centres[a] ?? 0);
    const y = (centres[b + 1] ?? 0) - (centres[a + 1] ?? 0);
    const z = (centres[b + 2] ?? 0) - (centres[a + 2] ?? 0);
    const length = Math.hypot(x, y, z) || 1;
    return [x / length, y / length, z / length];
  };
  // A direction across the tube, carried from ring to ring so the tube never twists.
  let tangent = tangentAt(0);
  let side: Vec3 = Math.abs(tangent[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const across = (t: Vec3, s: Vec3): Vec3 => {
    const along = s[0] * t[0] + s[1] * t[1] + s[2] * t[2];
    const x = s[0] - along * t[0];
    const y = s[1] - along * t[1];
    const z = s[2] - along * t[2];
    const length = Math.hypot(x, y, z) || 1;
    return [x / length, y / length, z / length];
  };
  side = across(tangent, side);
  for (let ring = 0; ring < rings; ring++) {
    tangent = tangentAt(ring);
    side = across(tangent, side);
    const other: Vec3 = [tangent[1] * side[2] - tangent[2] * side[1], tangent[2] * side[0] - tangent[0] * side[2], tangent[0] * side[1] - tangent[1] * side[0]];
    for (let k = 0; k < around; k++) {
      const angle = (k / around) * Math.PI * 2;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      const at = (ring * around + k) * 3;
      for (let axis = 0; axis < 3; axis++) {
        const normal = (side[axis] ?? 0) * c + (other[axis] ?? 0) * s;
        normals[at + axis] = normal;
        positions[at + axis] = (centres[ring * 3 + axis] ?? 0) + normal * radius;
      }
    }
  }
  // The middles of the two caps.
  const startCap = rings * around;
  const endCap = startCap + 1;
  const first = tangentAt(0);
  const last = tangentAt(rings - 1);
  for (let axis = 0; axis < 3; axis++) {
    positions[startCap * 3 + axis] = centres[axis] ?? 0;
    normals[startCap * 3 + axis] = -(first[axis] ?? 0);
    positions[endCap * 3 + axis] = centres[(rings - 1) * 3 + axis] ?? 0;
    normals[endCap * 3 + axis] = last[axis] ?? 0;
  }
  // The cap at the A end first, then the wall ring by ring, then the cap at the B end.
  const capIndices = around * 3;
  const wallIndices = (rings - 1) * around * 6;
  const indices = new Uint32Array(capIndices * 2 + wallIndices);
  let at = 0;
  for (let k = 0; k < around; k++) {
    indices[at++] = startCap;
    indices[at++] = (k + 1) % around;
    indices[at++] = k;
  }
  for (let ring = 0; ring < rings - 1; ring++) {
    for (let k = 0; k < around; k++) {
      const a = ring * around + k;
      const b = ring * around + ((k + 1) % around);
      const c = a + around;
      const d = b + around;
      indices[at++] = a;
      indices[at++] = b;
      indices[at++] = c;
      indices[at++] = b;
      indices[at++] = d;
      indices[at++] = c;
    }
  }
  const lastRing = (rings - 1) * around;
  for (let k = 0; k < around; k++) {
    indices[at++] = endCap;
    indices[at++] = lastRing + k;
    indices[at++] = lastRing + ((k + 1) % around);
  }
  return {
    positions,
    normals,
    indices,
    rings,
    indexCountAt(share) {
      const s = Number.isFinite(share) ? Math.min(1, Math.max(0, share)) : 0;
      if (s <= 0) return 0;
      if (s >= 1) return indices.length;
      return capIndices + Math.floor(s * (rings - 1)) * around * 6;
    },
  };
}

interface Drawn {
  cable: number;
  step: number;
  shaped: boolean;
  pieces: number;
  /** The dashed route where it is in plain sight, and the same line again for the stretch behind something. */
  route: LineSegments2;
  routeInk: LineMaterial;
  routeBehind: LineSegments2;
  routeBehindInk: LineMaterial;
  /** The solid line that draws along it, the same two ways. */
  line: LineSegments2;
  lineInk: LineMaterial;
  lineBehind: LineSegments2;
  lineBehindInk: LineMaterial;
  lineShape: LineSegmentsGeometry;
  tube: Mesh | null;
  tubeData: TubeData | null;
  /** How much of it is drawn right now, 0 to 1. */
  drawn: number;
}

export function createCableDraw(firstStyle: Look['step'], modelSize: number): CableDraw {
  let style = firstStyle;
  const root = new Group();
  root.name = 'cables';
  root.visible = false;
  let plan: GuidePlan | null = null;
  let step: number | null = null;
  /** Per cable of the plan: what is drawn for it, or null when it has no route. */
  let drawn: (Drawn | null)[] = [];
  const dash = () => ({ colour: style.route.colour, gap: style.outline.casing, dash: (style.outline.dash * modelSize) / 1000, gapSize: (style.outline.gap * modelSize) / 1000 });
  const tubeNow = new MeshStandardMaterial();
  const tubeDone = new MeshStandardMaterial();
  const styleTubes = () => {
    tubeDone.color.set(style.tube.colour);
    tubeDone.metalness = style.tube.metalness;
    tubeDone.roughness = style.tube.roughness;
    // During its own step a tube is in the colour of the step's pieces.
    tubeNow.color.set(style.colour);
    tubeNow.metalness = 0;
    tubeNow.roughness = style.tube.roughness;
    tubeNow.emissive.set(style.colour);
    tubeNow.emissiveIntensity = 0.25;
  };
  styleTubes();

  const clear = () => {
    for (const each of drawn) {
      if (!each) continue;
      each.route.geometry.dispose();
      each.routeInk.dispose();
      each.routeBehindInk.dispose();
      each.lineShape.dispose();
      each.lineInk.dispose();
      each.lineBehindInk.dispose();
      each.tube?.geometry.dispose();
    }
    drawn = [];
    root.clear();
  };

  /** Shows one cable as far as `share` of its route, with its lines at `lineStrength` (0 to 1). */
  const show = (each: Drawn, share: number, lineStrength: number, own: boolean) => {
    each.drawn = share;
    if (each.tube && each.tubeData) {
      const count = each.tubeData.indexCountAt(share);
      each.tube.visible = count > 0;
      each.tube.geometry.setDrawRange(0, count);
      each.tube.material = own ? tubeNow : tubeDone;
    }
    // Once the cable is in, its route stays at the strength an outline keeps round a fitted piece.
    const routeStrength = own ? style.route.faint * Math.max(lineStrength, style.outline.rest) : 0;
    each.route.visible = routeStrength > 0.004;
    each.routeInk.opacity = routeStrength;
    each.routeBehind.visible = each.route.visible;
    each.routeBehindInk.opacity = routeStrength * BEHIND_STRENGTH;
    // The solid line leads the way and goes once the whole route is drawn.
    const pieces = Math.floor(share * each.pieces);
    const leading = own ? lineStrength * Math.min(1, (1 - share) * 8) : 0;
    each.line.visible = pieces > 0 && leading > 0.004;
    each.lineBehind.visible = each.line.visible;
    each.lineShape.instanceCount = pieces;
    each.lineInk.opacity = leading;
    each.lineBehindInk.opacity = leading * BEHIND_STRENGTH;
  };

  return {
    object3d: root,

    setPlan(next) {
      clear();
      plan = next;
      step = null;
      root.visible = false;
      if (!plan) return;
      drawn = plan.cables.map((cable, index) => {
        if (!cable.path || !(cable.path.total > 0)) return null;
        const centres = evenPoints(cable.path);
        const pieces = centres.length / 3 - 1;
        const pairs = new Float32Array(pieces * 6);
        for (let piece = 0; piece < pieces; piece++) for (let k = 0; k < 6; k++) pairs[piece * 6 + k] = centres[piece * 3 + k] ?? 0;
        const pull = Math.max(PULL_LEAST, cable.radius * PULL_RADII);
        const routeShape = staticSegments(pairs, true);
        const routeInk = twoToneLine({ ...dash(), width: ROUTE_PX, depthTest: true, pull });
        const route = new LineSegments2(routeShape, routeInk);
        route.renderOrder = ROUTE_FRONT_ORDER;
        const routeBehindInk = twoToneLine({ ...dash(), width: ROUTE_BEHIND_PX, depthTest: false });
        const routeBehind = new LineSegments2(routeShape, routeBehindInk);
        routeBehind.renderOrder = ROUTE_ORDER;
        const lineInk = solidLine(style.route.colour, DRAWN_PX, true, pull);
        const lineShape = staticSegments(pairs, true);
        const line = new LineSegments2(lineShape, lineInk);
        line.renderOrder = DRAWN_FRONT_ORDER;
        const lineBehindInk = solidLine(style.route.colour, DRAWN_PX);
        const lineBehind = new LineSegments2(lineShape, lineBehindInk);
        lineBehind.renderOrder = DRAWN_ORDER;
        for (const each of [route, line, routeBehind, lineBehind]) {
          each.name = each === route || each === line ? 'cable-route' : 'cable-route-behind';
          each.visible = false;
          each.frustumCulled = false;
          each.userData.noAO = true;
          each.raycast = () => {};
          root.add(each);
        }
        let tube: Mesh | null = null;
        let tubeData: TubeData | null = null;
        if (cable.part < 0) {
          tubeData = tubeGeometryData(cable.path, cable.radius);
          const geometry = new BufferGeometry();
          geometry.setAttribute('position', new BufferAttribute(tubeData.positions, 3));
          geometry.setAttribute('normal', new BufferAttribute(tubeData.normals, 3));
          geometry.setIndex(new BufferAttribute(tubeData.indices, 1));
          geometry.setDrawRange(0, 0);
          tube = new Mesh(geometry, tubeDone);
          tube.name = 'cable-tube';
          tube.visible = false;
          tube.frustumCulled = false; // its draw range changes; the whole tube's bounds are not worth keeping right
          tube.receiveShadow = true;
          tube.raycast = () => {};
          root.add(tube);
        }
        return { cable: index, step: cable.step, shaped: cable.part >= 0, pieces, route, routeInk, routeBehind, routeBehindInk, line, lineInk, lineBehind, lineBehindInk, lineShape, tube, tubeData, drawn: 0 };
      });
    },

    setStep(next) {
      step = next;
      root.visible = next !== null && plan !== null;
      if (next === null) return;
      // Earlier cables are complete, later ones are not there; this step's are set by update().
      for (const each of drawn) {
        if (!each) continue;
        if (each.step === next) show(each, 0, 1, true);
        else show(each, each.step < next ? 1 : 0, 0, false);
      }
    },

    update(pose) {
      const planned = plan && step !== null ? plan.steps[step] : undefined;
      if (!planned) return;
      for (let index = 0; index < planned.cables.length; index++) {
        const each = drawn[planned.cables[index] ?? -1];
        if (each) show(each, pose.cableDrawn[index] ?? 0, pose.cableLine[index] ?? 1, true);
      }
    },

    setStyle(next) {
      style = next;
      styleTubes();
      for (const each of drawn) {
        if (!each) continue;
        restyleTwoTone(each.routeInk, dash());
        restyleTwoTone(each.routeBehindInk, dash());
        each.lineInk.color.set(style.route.colour);
        each.lineBehindInk.color.set(style.route.colour);
      }
    },

    cables() {
      const planned = plan && step !== null ? plan.steps[step] : undefined;
      if (!plan || !planned) return [];
      return planned.cables.map((index) => {
        const each = drawn[index];
        return { cable: index, drawn: each?.drawn ?? 0, shaped: (plan?.cables[index]?.part ?? -1) >= 0, route: !!each };
      });
    },

    passes() {
      const planned = plan && step !== null ? plan.steps[step] : undefined;
      if (!plan || !planned) return [];
      const pass = (line: LineSegments2, ink: LineMaterial): RoutePass => ({ shown: root.visible && line.visible, widthPx: ink.linewidth, strength: ink.opacity, testsDepth: ink.depthTest, order: line.renderOrder });
      return planned.cables.flatMap((index) => {
        const each = drawn[index];
        return each ? [{ cable: index, inSight: pass(each.route, each.routeInk), behind: pass(each.routeBehind, each.routeBehindInk) }] : [];
      });
    },

    dispose() {
      clear();
      tubeNow.dispose();
      tubeDone.dispose();
      root.removeFromParent();
    },
  };
}
