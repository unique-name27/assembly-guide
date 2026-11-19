/**
 * The marks at the seats of a step's pieces:
 *
 *   the see-through copy   the piece itself, drawn see-through where it goes, while it waits and
 *                          for most of its way in. It shares the piece's geometry.
 *   the dashed outline     a two-tone dashed line round the seat, for the whole step: strong
 *                          while the piece is out, quieter once it is in. It is a pattern, so
 *                          "this step's pieces" is never said by colour alone. A simple shape (a
 *                          processor, a flat cover) is outlined along its own edges; a shape with
 *                          many edges (a finned heatsink) by the box round it, because a dashed
 *                          line along every fin is a hatched blur; and pieces of one kind that
 *                          sit side by side (eight memory modules in a row) share one box,
 *                          unless they read as one block (two heatsinks 10 mm apart, see
 *                          oneBlock.ts): then each has its own, so the seat says "two places".
 *   the dashed line        from the waiting piece to its seat, across the gap between the two.
 *                          It gets shorter as the piece comes in and is gone when it arrives. A
 *                          row of pieces has a line at each end of the row, not one per piece.
 *
 * Everything sits at the seat and never moves; only the line's ends and the strengths change, and
 * only for the pieces of the step on show. A solid part in front hides the marks; a part faded
 * because it is in the way lets them show through. They cannot be clicked.
 */
import { Group, Matrix4, Mesh, MeshBasicMaterial, Vector3, type BufferGeometry } from 'three';
import type { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import type { GuidePlan, PlanMover, PlanStep } from '../../guide/compile';
import type { StepPose } from '../../guide/pose';
import type { Box3, PartEntry } from '../../schema/parts';
import type { LoadedGeometry } from '../loader';
import type { Look } from '../looks/look';
import { FADED_ORDER, OWN_LINE_ORDER, VEIL_ORDER } from '../plainStore';
import { matrixFromMat34 } from '../space';
import { movingSegments, restyleTwoTone, staticSegments, twoToneLine } from './lines';
import { readAsOne } from './oneBlock';
import { boxEdges, shapeEdges, SIMPLE_EDGES } from './pieceEdges';

export { boxEdges, SIMPLE_EDGES } from './pieceEdges';

export interface SeatMarks {
  readonly object3d: Group;
  /** Builds the marks of one step: once per step change. Null: no marks ("Look around", or finished). */
  setStep(plan: GuidePlan | null, step: number, geometries: ReadonlyMap<string, LoadedGeometry>, parts: readonly PartEntry[]): void;
  /** Sets strengths and line ends from a pose: every frame of a move. O(movers of the step). */
  update(pose: StepPose): void;
  setStyle(style: Look['step']): void;
  /**
   * How many pieces have each mark on show right now: a see-through copy, a dashed outline round
   * their seat (their own, or the one they share with their neighbours), and how many dashed
   * lines to a seat are drawn.
   */
  count(): { ghosts: number; outlines: number; trails: number };
  /** For checks: every outline of the step on show as it is drawn: whether it is on show, and whether it stops where something solid stands in front of it (it always does: an outline drawn through a wall reads as lying on the wall). */
  outlinesDrawn(): { shown: boolean; testsDepth: boolean }[];
  dispose(): void;
}

/**
 * Draw order: the marks are see-through things drawn before the store's own see-through passes
 * (its veil and its faded parts), so a faded part is laid over them and they show through it.
 */
export const TRAIL_ORDER = 0.3;
export const GHOST_DEPTH_ORDER = 0.4;
export const GHOST_ORDER = 0.5;
export const OUTLINE_ORDER = 0.6;
/**
 * Pieces of one kind count as side by side when the gap between them is at most this share of the
 * thinner one's thinnest side, or this share of the shorter one's longest side (memory modules are
 * thin plates that stand further apart than they are thick)...
 */
const ROW_GAP = 0.75;
const ROW_GAP_LONG = 0.12;
/** ...and at most this share of the model's size. */
const ROW_GAP_MOST = 0.03;
/** Widths in CSS pixels. */
const OUTLINE_PX = 2;
const TRAIL_PX = 2.5;
/** A mark fainter than this is not drawn at all. */
const FAINT = 0.004;
/** The see-through copy swells by this share, once, as a step starts to play. */
const SWELL = 0.5;
/** A gap between piece and seat shorter than this (millimetres) gets no line. */
const MIN_GAP = 1;

/**
 * Which pieces of a step share an outline: pieces of the same item whose seats are side by side
 * are one row. Returns, for each mover, the number of its row (rows are numbered from 0, in the
 * order of their first piece). Pure.
 */
export function seatRows(movers: readonly Pick<PlanMover, 'item' | 'seat'>[], modelSize: number): number[] {
  const row = movers.map((_, index) => index);
  const find = (at: number): number => {
    let root = at;
    while ((row[root] ?? root) !== root) root = row[root] ?? root;
    return root;
  };
  const thinnest = (box: Box3): number => Math.min(box[1][0] - box[0][0], box[1][1] - box[0][1], box[1][2] - box[0][2]);
  const longest = (box: Box3): number => Math.max(box[1][0] - box[0][0], box[1][1] - box[0][1], box[1][2] - box[0][2]);
  for (let a = 0; a < movers.length; a++) {
    for (let b = a + 1; b < movers.length; b++) {
      const one = movers[a];
      const two = movers[b];
      if (!one || !two || one.item !== two.item) continue;
      const reach = Math.min(Math.max(ROW_GAP * Math.min(thinnest(one.seat), thinnest(two.seat)), ROW_GAP_LONG * Math.min(longest(one.seat), longest(two.seat))), ROW_GAP_MOST * modelSize);
      let apart = false;
      for (let k = 0; k < 3 && !apart; k++) apart = (one.seat[0][k] ?? 0) - (two.seat[1][k] ?? 0) > reach || (two.seat[0][k] ?? 0) - (one.seat[1][k] ?? 0) > reach;
      if (!apart) row[find(b)] = find(a);
    }
  }
  // Numbered from 0 in the order of each row's first piece.
  const numberOf = new Map<number, number>();
  return movers.map((_, index) => {
    const root = find(index);
    let number = numberOf.get(root);
    if (number === undefined) numberOf.set(root, (number = numberOf.size));
    return number;
  });
}

/**
 * Which dashed frame is round each piece's seat: the rows of seatRows(), except that pieces which
 * read as one block (oneBlock.ts: two heatsinks side by side) each get a frame of their own. One
 * frame round both would say "one place" as plainly as their one colour says "one piece"; two
 * frames side by side say "two places". A row of memory modules keeps its one frame. Pure: returns,
 * for each mover, the number of its frame, from 0, in the order of each frame's first piece.
 */
export function seatFrames(movers: readonly Pick<PlanMover, 'item' | 'seat' | 'how'>[], modelSize: number): number[] {
  // A cable's frame is its drawn route (see cableDraw.ts): it takes no part in the rule.
  const alone = readAsOne(movers.map((mover) => (mover.how === 'cable' ? null : mover.seat)));
  const rest = movers.flatMap((_, index) => (alone[index] ? [] : [index]));
  const restRows = seatRows(
    rest.map((index) => movers[index] ?? { item: -1, seat: [[0, 0, 0], [0, 0, 0]] }),
    modelSize,
  );
  const rowOfRest = new Map<number, number>(rest.map((index, at) => [index, restRows[at] ?? 0]));
  const numberOf = new Map<string, number>();
  return movers.map((_, index) => {
    const key = alone[index] ? `own ${index}` : `row ${rowOfRest.get(index) ?? 0}`;
    let number = numberOf.get(key);
    if (number === undefined) numberOf.set(key, (number = numberOf.size));
    return number;
  });
}

interface MoverMarks {
  /** Draws the copy; null for a piece that does not travel (it has no copy). */
  ghostInk: MeshBasicMaterial | null;
  ghosts: Mesh[];
  /** Which outline is round this piece's seat. */
  row: number;
  ghostNow: number;
  trailNow: boolean;
}

interface RowMarks {
  outline: LineSegments2;
  ink: LineMaterial;
  now: number;
}

// (For one round the outline of a piece that slides in from a side was drawn a second time through
// the case, thinner and quieter, to show the bay behind the wall. With no depth to it, it read as a
// rectangle lying across the wall, a puzzle more than a help, and was taken out again. A bay is
// shown by fading what stands in front of it when that is a part of its own: a bezel, a cage.)

export function createSeatMarks(firstStyle: Look['step'], modelSize: number): SeatMarks {
  let style = firstStyle;
  const root = new Group();
  root.name = 'seat-marks';
  root.visible = false;
  root.userData.noAO = true;
  let planned: PlanStep | null = null;
  let marks: MoverMarks[] = [];
  let rows: RowMarks[] = [];
  /** The edge lines of each shape, as pairs of points in the shape's own frame: worked out once per shape and kept. */
  const edges = new Map<BufferGeometry, Float32Array>();
  // Shared by every copy: draws no colour, only how near the copy's surface is, so the copy is one
  // even see-through layer however many of its own faces lie behind one another. (It is marked
  // see-through so that it is drawn with the see-through things, after the floor and its shadow.)
  const depthOnly = new MeshBasicMaterial({ colorWrite: false, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const dashOf = () => ({ dash: (style.outline.dash * modelSize) / 1000, gapSize: (style.outline.gap * modelSize) / 1000 });
  const trailInk = twoToneLine({ colour: style.trail, gap: style.outline.casing, width: TRAIL_PX, ...dashOf() });
  let trail = movingSegments(0);
  let trailLine: LineSegments2 | null = null;
  /** The pieces that get a dashed line to their seat: their place among the movers. */
  let lined: number[] = [];
  const placed = new Matrix4();
  const point = new Vector3();

  const edgesOf = (geometry: BufferGeometry): Float32Array => {
    let known = edges.get(geometry);
    if (!known) {
      known = shapeEdges(geometry);
      edges.set(geometry, known);
    }
    return known;
  };

  const untouchable = (object: { raycast: unknown; userData: Record<string, unknown> }) => {
    object.raycast = () => {};
    object.userData.noAO = true;
  };

  const clear = () => {
    for (const each of marks) each.ghostInk?.dispose();
    for (const each of rows) {
      each.outline.geometry.dispose();
      each.ink.dispose();
    }
    marks = [];
    rows = [];
    trailLine?.geometry.dispose();
    trailLine = null;
    lined = [];
    root.clear();
  };

  return {
    object3d: root,

    setStep(plan, step, geometries, parts) {
      clear();
      planned = plan?.steps[step] ?? null;
      root.visible = planned !== null;
      if (!planned) return;
      const movers = planned.movers;
      const rowOf = seatFrames(movers, modelSize);
      /** Per frame: its movers. */
      const members: number[][] = [];
      rowOf.forEach((row, index) => (members[row] ??= []).push(index));
      /** Per row of pieces side by side (whether or not they share a frame): its movers. The dashed lines to the seats go by these. */
      const sideBySide: number[][] = [];
      seatRows(movers, modelSize).forEach((row, index) => (sideBySide[row] ??= []).push(index));

      // The see-through copies: one per part of each piece that travels.
      marks = movers.map((mover, index) => {
        const ghostInk = mover.how === 'slide' ? new MeshBasicMaterial({ color: style.ghost.colour, transparent: true, opacity: style.ghost.opacity, depthWrite: false }) : null;
        const ghosts: Mesh[] = [];
        if (ghostInk) {
          for (const partIndex of mover.parts) {
            const part = parts[partIndex];
            const loaded = part ? geometries.get(part.g) : undefined;
            if (!part || !loaded) continue;
            matrixFromMat34(part.m, placed).multiply(loaded.nodeMatrix);
            for (const [material, order] of [
              [depthOnly, GHOST_DEPTH_ORDER],
              [ghostInk, GHOST_ORDER],
            ] as const) {
              const copy = new Mesh(loaded.geometry, material);
              copy.name = 'seat-copy';
              copy.matrixAutoUpdate = false;
              copy.matrix.copy(placed);
              copy.renderOrder = order;
              untouchable(copy);
              ghosts.push(copy);
              root.add(copy);
            }
          }
        }
        return { ghostInk, ghosts, row: rowOf[index] ?? 0, ghostNow: 0, trailNow: false };
      });

      // A cable whose route the guide gives is marked by that route (see cableDraw.ts), not by an outline.
      const routed = new Set<number>();
      for (const index of planned.cables) {
        const cable = plan?.cables[index];
        if (cable && cable.mover >= 0 && cable.path) routed.add(cable.mover);
      }

      // The outlines: one per frame (a row of pieces, or a piece by itself).
      rows = members.map((list) => {
        let pairs: Float32Array | null = null;
        const only = list.length === 1 ? movers[list[0] ?? -1] : undefined;
        if (list.every((index) => routed.has(index))) pairs = new Float32Array(0);
        if (only && !pairs) {
          // One piece by itself: its own edges, when they are few enough to read as an outline.
          const lists: Float32Array[] = [];
          let total = 0;
          for (const partIndex of only.parts) {
            const part = parts[partIndex];
            const loaded = part ? geometries.get(part.g) : undefined;
            if (!part || !loaded) continue;
            const own = edgesOf(loaded.geometry);
            total += own.length;
            if (total > SIMPLE_EDGES * 6) break;
            matrixFromMat34(part.m, placed).multiply(loaded.nodeMatrix);
            const moved = new Float32Array(own.length);
            for (let at = 0; at + 2 < own.length; at += 3) {
              point.set(own[at] ?? 0, own[at + 1] ?? 0, own[at + 2] ?? 0).applyMatrix4(placed);
              moved[at] = point.x;
              moved[at + 1] = point.y;
              moved[at + 2] = point.z;
            }
            lists.push(moved);
          }
          if (total > 0 && total <= SIMPLE_EDGES * 6) {
            pairs = new Float32Array(total);
            let at = 0;
            for (const each of lists) {
              pairs.set(each, at);
              at += each.length;
            }
          }
        }
        if (!pairs) {
          // The box round the seats of the row.
          const low: [number, number, number] = [Infinity, Infinity, Infinity];
          const high: [number, number, number] = [-Infinity, -Infinity, -Infinity];
          for (const index of list) {
            const seat = movers[index]?.seat;
            if (!seat) continue;
            for (let k = 0; k < 3; k++) {
              low[k] = Math.min(low[k] ?? 0, seat[0][k] ?? 0);
              high[k] = Math.max(high[k] ?? 0, seat[1][k] ?? 0);
            }
          }
          pairs = boxEdges([low, high]);
        }
        const ink = twoToneLine({ colour: style.outline.colour, gap: style.outline.casing, width: OUTLINE_PX, ...dashOf() });
        // Pulled a touch towards the camera, so the line is not lost in the surface it lies on.
        ink.polygonOffset = true;
        ink.polygonOffsetFactor = -2;
        ink.polygonOffsetUnits = -8;
        const outline = new LineSegments2(staticSegments(pairs), ink);
        outline.name = 'seat-outline';
        outline.renderOrder = OUTLINE_ORDER;
        untouchable(outline);
        root.add(outline);
        outline.userData.empty = pairs.length === 0;
        return { outline, ink, now: 0 };
      });

      // The dashed lines: every piece that travels by itself, and the two ends of a row.
      lined = [];
      sideBySide.forEach((list) => {
        const sliders = list.filter((index) => movers[index]?.how === 'slide');
        if (sliders.length <= 2) lined.push(...sliders);
        else lined.push(sliders[0] ?? -1, sliders[sliders.length - 1] ?? -1);
      });
      lined.sort((a, b) => a - b);
      trail = movingSegments(lined.length);
      if (lined.length > 0) {
        trailLine = new LineSegments2(trail.geometry, trailInk);
        trailLine.name = 'seat-trails';
        trailLine.renderOrder = TRAIL_ORDER;
        trailLine.frustumCulled = false; // its ends move on every frame of a step
        untouchable(trailLine);
        root.add(trailLine);
      }
    },

    update(pose) {
      if (!planned) return;
      const swell = 1 + SWELL * pose.look;
      for (const each of rows) each.now = 0;
      for (let index = 0; index < marks.length; index++) {
        const each = marks[index];
        if (!each) continue;
        const ghost = each.ghostInk ? Math.min(1, style.ghost.opacity * (pose.ghost[index] ?? 0) * swell) : 0;
        each.ghostNow = ghost;
        each.trailNow = false;
        if (each.ghostInk) each.ghostInk.opacity = ghost;
        const showGhost = ghost > FAINT;
        for (const copy of each.ghosts) copy.visible = showGhost;
        // A row's outline is as strong as its piece that is furthest out.
        const row = rows[each.row];
        if (row) row.now = Math.max(row.now, style.outline.rest + (1 - style.outline.rest) * (pose.outline[index] ?? 0));
      }
      for (const each of rows) {
        each.ink.opacity = each.now;
        each.outline.visible = each.now > FAINT && each.outline.userData.empty !== true;
      }
      // The dashed lines: across the gap between a waiting piece and its seat (or its hole in the piece it rides).
      let any = false;
      for (let listed = 0; listed < lined.length; listed++) {
        const index = lined[listed] ?? -1;
        const mover = planned.movers[index];
        const each = marks[index];
        if (!mover || !each) continue;
        const slot = mover.slot * 3;
        const host = planned.movers[mover.rides];
        const hostSlot = host ? host.slot * 3 : -1;
        const hx = hostSlot < 0 ? 0 : (pose.offsets[hostSlot] ?? 0);
        const hy = hostSlot < 0 ? 0 : (pose.offsets[hostSlot + 1] ?? 0);
        const hz = hostSlot < 0 ? 0 : (pose.offsets[hostSlot + 2] ?? 0);
        const x = (pose.offsets[slot] ?? 0) - hx;
        const y = (pose.offsets[slot + 1] ?? 0) - hy;
        const z = (pose.offsets[slot + 2] ?? 0) - hz;
        const far = Math.hypot(x, y, z);
        const [low, high] = mover.seat;
        const cx = (low[0] + high[0]) / 2 + hx;
        const cy = (low[1] + high[1]) / 2 + hy;
        const cz = (low[2] + high[2]) / 2 + hz;
        // Half the piece's size along its way in: the line runs from the seat's face to the piece's face.
        const half = far > 0 ? (Math.abs(x) * (high[0] - low[0]) + Math.abs(y) * (high[1] - low[1]) + Math.abs(z) * (high[2] - low[2])) / (2 * far) : 0;
        const gap = far - 2 * half;
        each.trailNow = gap > MIN_GAP && (pose.trail[index] ?? 0) > FAINT;
        if (each.trailNow) {
          const from = half / far;
          const to = (far - half) / far;
          trail.set(listed, cx + x * from, cy + y * from, cz + z * from, cx + x * to, cy + y * to, cz + z * to);
          any = true;
        } else {
          trail.set(listed, cx, cy, cz, cx, cy, cz);
        }
      }
      if (lined.length > 0) trail.changed();
      if (trailLine) trailLine.visible = any;
    },

    setStyle(next) {
      style = next;
      restyleTwoTone(trailInk, { colour: style.trail, gap: style.outline.casing, ...dashOf() });
      for (const each of marks) each.ghostInk?.color.set(style.ghost.colour);
      for (const each of rows) restyleTwoTone(each.ink, { colour: style.outline.colour, gap: style.outline.casing, ...dashOf() });
    },

    count() {
      let ghosts = 0;
      let outlines = 0;
      let trails = 0;
      for (const each of marks) {
        if (each.ghostNow > FAINT) ghosts += 1;
        const row = rows[each.row];
        if (row && row.now > FAINT && row.outline.userData.empty !== true) outlines += 1;
        if (each.trailNow) trails += 1;
      }
      return { ghosts, outlines, trails };
    },

    outlinesDrawn() {
      // Everything this draws round a seat: the outlines themselves, and anything else named as one.
      return root.children.filter((child) => child.name.startsWith('seat-outline')).map((child) => ({ shown: root.visible && child.visible, testsDepth: (child as LineSegments2).material.depthTest }));
    },

    dispose() {
      clear();
      depthOnly.dispose();
      trailInk.dispose();
      edges.clear();
      root.removeFromParent();
    },
  };
}

// The relation the marks rely on: they are drawn before the store's own see-through passes.
if (!(OUTLINE_ORDER < VEIL_ORDER && VEIL_ORDER < FADED_ORDER)) throw new Error('The seat marks must be drawn before the faded parts.');
// A piece's own line is drawn before the see-through copies: a copy only records how near it is,
// and a piece on its way into its seat would otherwise lose its line inside its own copy.
if (!(TRAIL_ORDER < OWN_LINE_ORDER && OWN_LINE_ORDER < GHOST_DEPTH_ORDER)) throw new Error("A piece's own line must be drawn before the see-through copies.");
