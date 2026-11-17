/**
 * Where the page's marks over the picture go, and what each one says:
 *
 *   a number   on the hole of each numbered fastener: still to do, going in now, or in
 *   A and B    on the two connectors of each cable (1A, 1B, 2A, 2B when a step has several cables)
 *   "Here"     round each part a step with no shape points at (thermal paste goes on the processors)
 *
 * A mark whose spot is behind one of the step's own pieces as the camera sees it (a hole under the
 * board still in hand, a connector under a board that has just been lowered over it), or behind the
 * body of the machine that carries the step's seat (a hole by the wall of the case, seen over that
 * wall from outside), is "covered": it shows at reduced strength and the page gives it a dashed
 * edge, so it reads as behind the piece or the wall and not as printed on it. Two cable ends that are close together on the picture stand off
 * their spots on short leaders, away from each other, so the marks do not cover the cable between
 * them. Frames of "Here" that would overlap are drawn as one frame round both.
 *
 * Pure numbers: the spots are worked out once per change of step, in the CAD frame; where they are
 * on the canvas is worked out for this step's marks only, after a frame was drawn.
 */
import type { GuidePlan } from '../../guide/compile';
import type { StepPose } from '../../guide/pose';
import type { Box3, PartsFile, Vec3 } from '../../schema/parts';

export interface StepMark {
  kind: 'number' | 'end' | 'here';
  /** What is written in it: "3", "A", "B" or "Here". */
  label: string;
  state: 'todo' | 'now' | 'done' | 'a' | 'b' | 'here';
  /** Its middle on the canvas, CSS pixels. */
  x: number;
  y: number;
  /** False when the spot is off the canvas or behind the camera. */
  visible: boolean;
  /** How strongly it shows, 0 to 1. */
  strength: number;
  /** True when its spot is behind one of the step's own pieces, or behind the body of the machine that carries the step's seat, as seen right now. */
  covered: boolean;
  /** Only when the mark stands off its spot on a leader: where the spot itself is, CSS pixels. */
  spotX?: number;
  spotY?: number;
  /** "Here" only: the size of the frame round the part, CSS pixels. */
  width?: number;
  height?: number;
  /** A number only, and only when true: the picture is a strip (see MARK_SMALL_UNDER_PX), and the page draws the number smaller. */
  small?: boolean;
}

/** A mark before it is put on the canvas. */
export interface MarkSpot {
  kind: StepMark['kind'];
  label: string;
  /** Its place, CAD frame. */
  at: Vec3;
  /** "Here" only: the box it frames. */
  box?: Box3;
  /** A number: which mover of the step it is, and its number. */
  mover?: number;
  number?: number;
  /** An end: which cable of the step (its place in `step.cables`), and which end. */
  cable?: number;
  end?: 'a' | 'b';
}

/** A point of the CAD frame on the canvas. */
export type Project = (point: Vec3) => { x: number; y: number; visible: boolean };

/** True when the spot of a mark is behind one of the step's own pieces (or the body of the machine that carries its seat), as the camera sees it now. */
export type Covered = (spot: MarkSpot) => boolean;

/** A step with no shape frames each part it points at when there are at most this many; more are framed as one. */
const HERE_MOST = 4;
/** How strongly a covered mark shows. */
export const COVERED_STRENGTH = 0.6;
/**
 * Two cable ends closer together than this on the picture (CSS pixels) stand off their spots: with a badge 28 px
 * across on each end, less than that leaves too little of a short cable in sight between them...
 */
export const ENDS_NEAR_PX = 120;
/** ...by this much each, away from each other. */
export const LEADER_PX = 30;
/** A mark that stands off is kept this far inside the free area. */
const LEADER_EDGE_PX = 18;
/** A frame of "Here" is drawn this much bigger than the part, and never smaller than a fingertip (see PictureMarks). */
export const HERE_PAD_PX = 14;
export const HERE_LEAST_PX = 44;

const centreOf = (box: Box3): Vec3 => [(box[0][0] + box[1][0]) / 2, (box[0][1] + box[1][1]) / 2, (box[0][2] + box[1][2]) / 2];

/** The marks of a step, before they are put on the canvas: once per change of step. */
export function markSpots(plan: GuidePlan, step: number, parts: Pick<PartsFile, 'parts'>): MarkSpot[] {
  const planned = plan.steps[step];
  if (!planned) return [];
  const spots: MarkSpot[] = [];
  planned.movers.forEach((mover, index) => {
    if (mover.number > 0) spots.push({ kind: 'number', label: String(mover.number), at: centreOf(mover.seat), mover: index, number: mover.number });
  });
  planned.cables.forEach((cableIndex, index) => {
    const cable = plan.cables[cableIndex];
    if (!cable) return;
    // With more than one cable in the step the ends are numbered, on the picture and on the card alike.
    const number = planned.cables.length > 1 ? String(index + 1) : '';
    spots.push({ kind: 'end', label: `${number}A`, at: cable.from.at, cable: index, end: 'a' });
    spots.push({ kind: 'end', label: `${number}B`, at: cable.to.at, cable: index, end: 'b' });
  });
  // "Here": only when nothing in the step has a shape or a route to show.
  if (planned.movers.length === 0 && planned.cables.length === 0 && planned.anchors.length > 0) {
    // The pieces the step points at: the parts of one piece of a name are framed together.
    const pieces: number[][] = [];
    const seen = new Set<number>();
    for (const part of planned.anchors) {
      if (seen.has(part)) continue;
      const binding = plan.bindings[plan.bindingOf[part] ?? -1];
      const piece = binding?.pieces.find((each) => each.includes(part)) ?? [part];
      for (const each of piece) seen.add(each);
      pieces.push(piece);
    }
    const boxOf = (indices: readonly number[]): Box3 | null => {
      const low: Vec3 = [Infinity, Infinity, Infinity];
      const high: Vec3 = [-Infinity, -Infinity, -Infinity];
      for (const index of indices) {
        const box = parts.parts[index]?.bbox;
        if (!box) continue;
        for (let k = 0; k < 3; k++) {
          low[k] = Math.min(low[k] ?? 0, box[0][k] ?? 0);
          high[k] = Math.max(high[k] ?? 0, box[1][k] ?? 0);
        }
      }
      return low[0] <= high[0] ? [low, high] : null;
    };
    const framed = pieces.length <= HERE_MOST ? pieces : [pieces.flat()];
    for (const piece of framed) {
      const box = boxOf(piece);
      if (box) spots.push({ kind: 'here', label: 'Here', at: centreOf(box), box });
    }
  }
  return spots;
}

/** What a numbered fastener's mark says: the ones before the one going in are in, the ones after it are still to do. */
export function numberState(number: number, pose: Pick<StepPose, 'current' | 'done'>): 'todo' | 'now' | 'done' {
  if (number <= pose.done) return 'done';
  return number === pose.current ? 'now' : 'todo';
}

/**
 * The marks as they are on the canvas right now. O(marks of the step). `covered` says whether a
 * spot is behind one of the step's own pieces (left out: none is); `area` is the part of the
 * canvas the page's panels leave free, which a mark that stands off its spot is kept inside.
 */
export function marksAt(spots: readonly MarkSpot[], pose: Pick<StepPose, 'current' | 'done'>, project: Project, covered?: Covered, area?: MarkArea): StepMark[] {
  const corner: Vec3 = [0, 0, 0];
  // In a strip of picture the numbers are drawn smaller: nine of the usual size cover most of a board that is 140 px wide,
  // and on a board a little bigger than that (a picture 226 px tall) the ring of the one going in still meets its neighbour's.
  const small = !!area && area.bottom - area.top < MARK_SMALL_UNDER_PX;
  const marks = spots.map((spot): StepMark => {
    const where = project(spot.at);
    const behind = spot.kind !== 'here' && where.visible && covered ? covered(spot) : false;
    const strength = behind ? COVERED_STRENGTH : 1;
    if (spot.kind === 'number') return { kind: 'number', label: spot.label, state: numberState(spot.number ?? 0, pose), x: where.x, y: where.y, visible: where.visible, strength, covered: behind, ...(small ? { small: true } : {}) };
    // Both ends of a cable show for the whole step: the still at the start names both connectors.
    if (spot.kind === 'end') return { kind: 'end', label: spot.label, state: spot.end === 'b' ? 'b' : 'a', x: where.x, y: where.y, visible: where.visible, strength, covered: behind };
    // "Here": the frame round the part as the camera sees it.
    let left = Infinity;
    let right = -Infinity;
    let top = Infinity;
    let bottom = -Infinity;
    let visible = where.visible;
    if (spot.box) {
      for (let at = 0; at < 8; at++) {
        corner[0] = spot.box[at & 1 ? 1 : 0][0];
        corner[1] = spot.box[at & 2 ? 1 : 0][1];
        corner[2] = spot.box[at & 4 ? 1 : 0][2];
        const seen = project(corner);
        left = Math.min(left, seen.x);
        right = Math.max(right, seen.x);
        top = Math.min(top, seen.y);
        bottom = Math.max(bottom, seen.y);
      }
    }
    if (!(right >= left)) visible = false;
    return { kind: 'here', label: spot.label, state: 'here', x: visible ? (left + right) / 2 : where.x, y: visible ? (top + bottom) / 2 : where.y, visible, strength: 1, covered: false, width: visible ? right - left : 0, height: visible ? bottom - top : 0 };
  });
  return standOff(spreadNumbers(mergeHere(marks), area, small ? NUMBER_SMALL_APART_PX : NUMBER_WIDTH_PX), area);
}

/** A number's badge is about this wide on the picture (CSS pixels): two numbers closer together than this lie over each other. */
export const NUMBER_WIDTH_PX = 26;
/**
 * A picture under this many CSS pixels tall is a strip (the picture above the card on a small
 * phone). The numbers are drawn smaller there (see PictureMarks.tsx and steps.css): 20 px across
 * still to do, 22 going in, a plate 22 wide once in (the tick stands inside it), each with a ring
 * 1 px wide round it...
 *
 * Why 240 and not less: a number of the usual size is 27 px across with its ring, and the one going
 * in 36 (30 and a ring of 3 px each side), so two of them need 31.5 px between their middles not
 * to touch. In the picture of a 360 x 640 phone (226 px tall) the closest two screws of the
 * stand-in's board are 31 px apart: at the usual size their rings met. The small ones, 24 and 22 px
 * across with their rings, leave 8 px between them there.
 */
export const MARK_SMALL_UNDER_PX = 240;
/** The widest a number of the usual size is drawn across its middle with its ring, still to do and going in (see steps.css). */
export const NUMBER_DRAWN_PX = { todo: 27, now: 36 } as const;
/**
 * ...and stand at least this far apart, middle to middle: more than the widest of them is drawn in
 * any of its three states (24 px with its ring), so that no number touches another whichever of
 * them is going in or already in (4 px are left between the rings of two that are both in), and
 * none has to move when a screw goes in.
 */
export const NUMBER_SMALL_APART_PX = 28;
/** Numbers are moved apart in at most this many rounds; a number moved less than the second (CSS pixels) stays on its hole. */
const SPREAD_ROUNDS = 40;
const SPREAD_LEAST_PX = 3;
/** Rounding only: two numbers this much nearer than they have to be count as far enough apart. */
const SPREAD_SLACK_PX = 0.05;

/**
 * Numbers that are closer together on the canvas than their own width (the nine screws of a board
 * in the strip of picture a small phone has) stand off their holes, away from each other, each on
 * a leader back to a dot on its hole, as cable ends do: a number lying over another cannot be
 * read. They are pushed apart pair by pair until none overlaps (or the rounds run out), and kept
 * inside `area`. Numbers with room between them are left where they are. `width`: how far apart
 * two numbers have to be, middle to middle (the small numbers of a strip of picture are given more
 * than their own width, see NUMBER_SMALL_APART_PX). O(numbers of the step, squared): nine screws
 * are 36 pairs.
 *
 * A number that would move less than SPREAD_LEAST_PX stays on its hole, but only while that leaves
 * it `width` from every other number where that one ends up: two holes 27 px apart in a strip of
 * picture would otherwise both stay, and their marks, once ticked, would all but touch.
 */
export function spreadNumbers(marks: StepMark[], area?: MarkArea, width: number = NUMBER_WIDTH_PX): StepMark[] {
  const which: number[] = [];
  marks.forEach((mark, index) => {
    if (mark.kind === 'number' && mark.visible) which.push(index);
  });
  if (which.length < 2) return marks;
  const xs = which.map((index) => marks[index]?.x ?? 0);
  const ys = which.map((index) => marks[index]?.y ?? 0);
  let crowded = false;
  for (let a = 0; a < which.length && !crowded; a++) for (let b = a + 1; b < which.length && !crowded; b++) crowded = Math.hypot((xs[a] ?? 0) - (xs[b] ?? 0), (ys[a] ?? 0) - (ys[b] ?? 0)) < width;
  if (!crowded) return marks;
  const keep = (value: number, low: number, high: number): number => (high < low ? (low + high) / 2 : Math.min(high, Math.max(low, value)));
  for (let round = 0; round < SPREAD_ROUNDS; round++) {
    let moved = false;
    for (let a = 0; a < which.length; a++) {
      for (let b = a + 1; b < which.length; b++) {
        let dx = (xs[b] ?? 0) - (xs[a] ?? 0);
        let dy = (ys[b] ?? 0) - (ys[a] ?? 0);
        const gap = Math.hypot(dx, dy);
        if (gap >= width) continue;
        if (gap < 0.5) {
          // On the same spot: apart along a line that depends only on which two they are.
          const turn = (a * 7 + b * 3) * 0.7;
          dx = Math.cos(turn);
          dy = Math.sin(turn);
        } else {
          dx /= gap;
          dy /= gap;
        }
        const push = (width - gap) / 2 + 0.25;
        xs[a] = (xs[a] ?? 0) - dx * push;
        ys[a] = (ys[a] ?? 0) - dy * push;
        xs[b] = (xs[b] ?? 0) + dx * push;
        ys[b] = (ys[b] ?? 0) + dy * push;
        moved = true;
      }
    }
    if (area) {
      for (let a = 0; a < which.length; a++) {
        xs[a] = keep(xs[a] ?? 0, area.left + LEADER_EDGE_PX, area.right - LEADER_EDGE_PX);
        ys[a] = keep(ys[a] ?? 0, area.top + LEADER_EDGE_PX, area.bottom - LEADER_EDGE_PX);
      }
    }
    if (!moved) break;
  }
  // Which stay on their holes: the ones that would hardly move, as long as the room between the numbers is kept.
  const holeX = which.map((index) => marks[index]?.x ?? 0);
  const holeY = which.map((index) => marks[index]?.y ?? 0);
  const stays = which.map((_, a) => Math.hypot((xs[a] ?? 0) - (holeX[a] ?? 0), (ys[a] ?? 0) - (holeY[a] ?? 0)) < SPREAD_LEAST_PX);
  for (let again = true; again; ) {
    again = false;
    for (let a = 0; a < which.length; a++) {
      if (!stays[a]) continue;
      for (let b = 0; b < which.length; b++) {
        if (b === a) continue;
        const bx = stays[b] ? (holeX[b] ?? 0) : (xs[b] ?? 0);
        const by = stays[b] ? (holeY[b] ?? 0) : (ys[b] ?? 0);
        if (Math.hypot((holeX[a] ?? 0) - bx, (holeY[a] ?? 0) - by) >= width - SPREAD_SLACK_PX) continue;
        stays[a] = false;
        again = true;
        break;
      }
    }
  }
  const out = marks.slice();
  which.forEach((index, a) => {
    const mark = marks[index];
    if (!mark || stays[a]) return;
    out[index] = { ...mark, x: xs[a] ?? mark.x, y: ys[a] ?? mark.y, spotX: mark.x, spotY: mark.y };
  });
  return out;
}

/** The part of the canvas the page's panels leave free, CSS pixels. */
export interface MarkArea {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The frame the page draws for a "Here" mark: its edges on the canvas. */
function hereFrame(mark: StepMark): { left: number; top: number; right: number; bottom: number } {
  const width = Math.max(HERE_LEAST_PX, (mark.width ?? 0) + HERE_PAD_PX);
  const height = Math.max(HERE_LEAST_PX, (mark.height ?? 0) + HERE_PAD_PX);
  return { left: mark.x - width / 2, top: mark.y - height / 2, right: mark.x + width / 2, bottom: mark.y + height / 2 };
}

/** Frames of "Here" that overlap on the canvas become one frame round both: crossing brackets say nothing. */
export function mergeHere(marks: StepMark[]): StepMark[] {
  let out = marks;
  for (let again = true; again; ) {
    again = false;
    for (let a = 0; a < out.length && !again; a++) {
      const one = out[a];
      if (!one || one.kind !== 'here' || !one.visible) continue;
      for (let b = a + 1; b < out.length && !again; b++) {
        const two = out[b];
        if (!two || two.kind !== 'here' || !two.visible) continue;
        const f = hereFrame(one);
        const g = hereFrame(two);
        if (f.left >= g.right || g.left >= f.right || f.top >= g.bottom || g.top >= f.bottom) continue;
        const left = Math.min(f.left, g.left);
        const right = Math.max(f.right, g.right);
        const top = Math.min(f.top, g.top);
        const bottom = Math.max(f.bottom, g.bottom);
        // The page adds the room round the part again, so it is taken off here.
        const both: StepMark = { ...one, x: (left + right) / 2, y: (top + bottom) / 2, width: right - left - HERE_PAD_PX, height: bottom - top - HERE_PAD_PX };
        out = out.filter((_, index) => index !== a && index !== b);
        out.splice(a, 0, both);
        again = true;
      }
    }
  }
  return out;
}

/**
 * Cable ends that are close together on the canvas stand off their spots, away from each other,
 * each on a short leader back to its spot: the two marks would otherwise cover the cable that
 * runs between them. A mark that would leave `area` is turned to stay inside it.
 */
export function standOff(marks: StepMark[], area?: MarkArea): StepMark[] {
  const ends = marks.filter((mark) => mark.kind === 'end' && mark.visible);
  if (ends.length < 2) return marks;
  const inside = (x: number, y: number): boolean => !area || (x >= area.left + LEADER_EDGE_PX && x <= area.right - LEADER_EDGE_PX && y >= area.top + LEADER_EDGE_PX && y <= area.bottom - LEADER_EDGE_PX);
  return marks.map((mark) => {
    if (mark.kind !== 'end' || !mark.visible) return mark;
    // Away from the end that is nearest to it.
    let nearest: StepMark | null = null;
    let least = ENDS_NEAR_PX;
    for (const other of ends) {
      if (other === mark) continue;
      const gap = Math.hypot(other.x - mark.x, other.y - mark.y);
      if (gap < least) {
        least = gap;
        nearest = other;
      }
    }
    if (!nearest) return mark;
    let awayX = mark.x - nearest.x;
    let awayY = mark.y - nearest.y;
    const far = Math.hypot(awayX, awayY);
    // Two ends on the same spot: A goes left, B right.
    if (far < 0.5) {
      awayX = mark.state === 'b' ? 1 : -1;
      awayY = 0;
    } else {
      awayX /= far;
      awayY /= far;
    }
    // Straight away from the others when that stays inside the free area; else a quarter turn either way; else towards the middle of the area.
    const tries: [number, number][] = [
      [awayX, awayY],
      [-awayY, awayX],
      [awayY, -awayX],
    ];
    let chosen = tries.find(([dx, dy]) => inside(mark.x + dx * LEADER_PX, mark.y + dy * LEADER_PX));
    if (!chosen && area) {
      const toX = (area.left + area.right) / 2 - mark.x;
      const toY = (area.top + area.bottom) / 2 - mark.y;
      const length = Math.hypot(toX, toY) || 1;
      chosen = [toX / length, toY / length];
    }
    const [dx, dy] = chosen ?? [awayX, awayY];
    return { ...mark, x: mark.x + dx * LEADER_PX, y: mark.y + dy * LEADER_PX, spotX: mark.x, spotY: mark.y };
  });
}

/** One text for a list of marks, to a tenth of a pixel: equal texts mean nothing has to be drawn again. */
export function marksKey(marks: readonly StepMark[]): string {
  let key = '';
  for (const mark of marks) key += `${mark.kind}${mark.label}${mark.state}${mark.visible ? 1 : 0}${mark.covered ? 'c' : ''}${mark.small ? 's' : ''}${mark.x.toFixed(1)},${mark.y.toFixed(1)},${(mark.width ?? 0).toFixed(0)},${(mark.height ?? 0).toFixed(0)},${mark.strength.toFixed(2)}${mark.spotX === undefined ? '' : `>${mark.spotX.toFixed(1)},${(mark.spotY ?? 0).toFixed(1)}`};`;
  return key;
}
