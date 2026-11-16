/**
 * Where the camera stands for a step, and what it frames. Pure numbers in the CAD frame: the same
 * guide, step and shape of the free area always give the same view, whatever was on screen before.
 *
 *   what is framed   the room the step sweeps (seats, where the pieces wait, cable routes, or the
 *                    parts a step with no shape points at), with enough of the machine round it
 *   from where       one of the four corners, or (in a wide free area) nearly square-on to the
 *                    front or the rear from the same side: a corner view looks over two walls of
 *                    a case, and a low, wide seat is half hidden behind the nearer one. Each
 *                    place gets a score: how much of where the pieces go can be seen past what
 *                    is already built (judged on the parts' boxes), whether it faces the side a
 *                    piece slides in from, whether it stands on the side opposite a seat near a
 *                    wall, and small preferences for a corner, for the front, for the side the
 *                    step before was seen from, and for the right
 *   which end        the FRONT is the home end. The words of a guide ("left-hand end", "right of
 *                    the middle", "work from left to right") are written by a person standing at
 *                    the front of the machine, so a step is seen from a front corner whenever the
 *                    front shows the place its pieces go plainly, and about as much of it as the
 *                    best place does. It is seen from the rear only when the rear shows clearly
 *                    more, or the piece slides in from the rear, or the piece in hand would hide
 *                    its seat from the front. One exception keeps the camera still: a step whose
 *                    card names no side (no "left", no "right"), that comes straight after a step
 *                    seen from the rear and straight before one that can only be seen from the
 *                    rear, stays at the rear when the rear shows its place as well, so the view
 *                    does not swing to the front and back for one step. Every change of end is a
 *                    swing right round the machine (a jump, under reduced motion)
 *   from above       only when the guide file asks for it. The end the step before it (in the
 *                    guide's order) was seen from is at the bottom of the picture, so going into
 *                    the view from above and out of it does not turn the picture half round
 *   how high         as the angled view of "Look around"; a piece lowered into the lower half of
 *                    the machine is looked at from 50 degrees up, so walls hide less, or from 60
 *                    when that shows clearly more; and from lower down than either when the
 *                    piece in hand would otherwise hide the place it goes
 *
 * The piece in hand counts as something in the way. A board held straight over its seat and seen
 * from high up covers the seat, the see-through copy and the dashed line: the picture then says
 * which part, not where. So each place is judged with the step's own pieces where they wait, from
 * about where the camera will really stand (not from infinitely far), and a lower camera, which
 * sees in under the piece, is among the choices.
 *
 * `step.camera` in the guide file replaces any of these.
 */
import { isEmptyBox, type GuidePlan, type PlanStep } from '../../guide/compile';
import type { GuideFile } from '../../schema/guide';
import type { Box3, PartsFile, Vec3 } from '../../schema/parts';
import { angledView } from '../framing';

export type Corner = 'front-left' | 'front-right' | 'rear-left' | 'rear-right';
export const CORNERS: readonly Corner[] = ['front-right', 'front-left', 'rear-right', 'rear-left'];

export interface StepView {
  /** What to frame, CAD frame. */
  box: Box3;
  /** Unit vector from the subject towards the camera, CAD frame. */
  direction: Vec3;
  /** Never frame tighter than a box of this size (corner to corner, millimetres). */
  minSize: number;
  /** Which corner the camera stands at; 'top' only when the guide file asks for it (`turn` then says which end is at the bottom of the picture: 0 the front, 180 the rear). */
  corner: Corner | 'top';
  /** Degrees round from straight in front (towards the viewer's right) and degrees above the floor. */
  turn: number;
  tilt: number;
}

/** What the corners are scored on, for the debug read-out and the tests. */
export interface CornerScore {
  corner: Corner;
  /** Degrees round from straight in front, and the height angle it would be looked from. */
  turn: number;
  tilt: number;
  /** Share of the spots looked at that nothing built stands in front of, 0 to 1. */
  seen: number;
  /** How squarely the place faces the side a piece slides in from, 0 to 1 (0 when nothing slides in from a side). */
  entry: number;
  score: number;
}

/** A spot a step has to show, and the box of the piece (or cable) it belongs to. */
export interface SightSpot {
  point: Vec3;
  home: Box3;
}

type ViewParts = Pick<PartsFile, 'up' | 'front' | 'bbox'> & { parts?: readonly { bbox: Box3 }[] };

const AXES: Record<PartsFile['front'], Vec3> = {
  '+X': [1, 0, 0],
  '-X': [-1, 0, 0],
  '+Y': [0, 1, 0],
  '-Y': [0, -1, 0],
  '+Z': [0, 0, 1],
  '-Z': [0, 0, -1],
};

/** A step is never framed tighter than this share of the assembled model, so it keeps its surroundings. */
export const STEP_CONTEXT = 0.42;
/**
 * A step that only runs cables may be framed tighter than that: a short cable in a picture that
 * wide is a few pixels long. It gets room for this many times its own size, but never less than
 * the second number as a share of the model (so some of the machine is still round it), and never
 * more than a step with pieces gets.
 */
export const CABLE_ROOM = 3;
export const CABLE_CONTEXT = 0.2;
/** A piece lowered into the lower half of the machine is looked at from this high, or from the second when that shows clearly more. */
export const TILT_LOW_SEAT = 50;
export const TILT_MOST = 60;
/** The lowest the camera goes to see in under a piece held over its seat. */
export const TILT_UNDER = 28;
/** "Clearly more": this much more of the spots, as a share. */
const TILT_GAIN = 0.08;
/** A piece that starts less than this far from its seat (millimetres) is not "in hand": it hides nothing it does not hide when fitted. */
const HELD_LEAST = 1;
/** About how far the camera stands from what it frames, in sizes of what it frames: lines of sight are judged from there. */
const EYE_FAR = 2.2;
/** Straight above, when the guide file asks for 'top': a little short of 90, so the end the step before was seen from stays at the bottom of the picture. */
export const TILT_TOP = 84;
/** A piece counts as coming from above (or below) when its way in is this close to straight up. */
const FROM_ABOVE = 0.7;
/** A seat this share of the way from the middle to a side counts as being near that side. */
const OFF_CENTRE = 0.2;
/** A part whose box holds a piece's seat with this much room on every side (millimetres) is taken to be a tub round it: open above, walls all round. */
const TUB_ROOM = 5;
/** In a wide free area the camera may also stand this many degrees off straight in front or straight behind. */
export const SQUARE_TURN = 22;
/** ...when the angled view is at least this much further round than that. */
const SQUARE_APART = 10;
/** A place counts as facing the side a piece slides in from when this much of its direction points that way. */
const ENTRY_ENOUGH = 0.5;
/** What each thing is worth when the corners are scored. */
const W_CORNER = 0.08;
const W_SEEN = 2;
const W_ENTRY = 2;
const W_OPPOSITE = 0.3;
const W_FRONT = 0.15;
const W_SAME_SIDE = 0.1;
const W_RIGHT = 0.02;
/**
 * The front is the home end (see the top of this file). A place at the front "shows about as much
 * as the best place" when it shows no less than the best place does, less this share (0.15: where
 * everything is in sight from the rear, the front may cost a seventh of it and no more)...
 */
export const END_GAIN = 0.15;
/** ...and faces the side a piece slides in from no less squarely than the best place, less this. */
const END_ENTRY_GAIN = 0.25;
/**
 * ...and shows the place plainly: at least this share of it, by the boxes. Where the boxes say
 * little is in sight from either end they are too coarse to choose by (a board held over a seat
 * among other boards), and the best place is taken as it scores: a seat is never left hidden for
 * the sake of the front.
 */
export const END_SEEN_LEAST = 0.6;
/** No more than this many spots are looked at per step. */
const MOST_SPOTS = 96;

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1] + 0, a[2] * b[0] - a[0] * b[2] + 0, a[0] * b[1] - a[1] * b[0] + 0];
const centreOf = (box: Box3): Vec3 => [(box[0][0] + box[1][0]) / 2, (box[0][1] + box[1][1]) / 2, (box[0][2] + box[1][2]) / 2];
const sizeOf = (box: Box3): number => Math.hypot(box[1][0] - box[0][0], box[1][1] - box[0][1], box[1][2] - box[0][2]);
const rad = (deg: number): number => (deg * Math.PI) / 180;

/** The machine's own directions in the CAD frame: towards a person at its front, to that person's right, and up. */
export function machineFrame(parts: Pick<PartsFile, 'up' | 'front'>): { front: Vec3; right: Vec3; up: Vec3 } {
  const up = AXES[parts.up];
  let front = AXES[parts.front];
  // A bundle that names the same axis as up and as front has no usable front: pick one.
  if (Math.abs(dot(up, front)) > 0.99) front = Math.abs(up[2]) > 0.5 ? [0, -1, 0] : [0, 0, 1];
  return { front, right: cross(up, front), up };
}

/** The unit vector from the machine towards a camera `turn` degrees round from straight in front and `tilt` degrees up. */
export function directionAt(parts: Pick<PartsFile, 'up' | 'front'>, turn: number, tilt: number): Vec3 {
  const { front, right, up } = machineFrame(parts);
  const round = rad(turn);
  const high = rad(tilt);
  const f = Math.cos(round) * Math.cos(high);
  const r = Math.sin(round) * Math.cos(high);
  const u = Math.sin(high);
  return [front[0] * f + right[0] * r + up[0] * u + 0, front[1] * f + right[1] * r + up[1] * u + 0, front[2] * f + right[2] * r + up[2] * u + 0];
}

/** The places the camera may stand: each corner, and (when the angled view is far enough round) the place nearly square-on beside it. */
export function standChoices(angledTurn: number): { corner: Corner; turn: number; square: boolean }[] {
  const out: { corner: Corner; turn: number; square: boolean }[] = [];
  for (const corner of CORNERS) {
    out.push({ corner, turn: turnOf(corner, angledTurn), square: false });
    if (angledTurn - SQUARE_TURN >= SQUARE_APART) out.push({ corner, turn: turnOf(corner, SQUARE_TURN), square: true });
  }
  return out;
}

/** How far round each corner is, given how far round the angled view of this free area is. */
export function turnOf(corner: Corner, angled: number): number {
  switch (corner) {
    case 'front-right':
      return angled;
    case 'front-left':
      return -angled;
    case 'rear-right':
      return 180 - angled;
    case 'rear-left':
      return angled - 180;
  }
}

/** A step with numbered pieces may also be seen from this many degrees off straight in front or straight behind: nearly square-on, where a hole by a side wall is not behind that wall. */
export const NEARLY_SQUARE_TURN = 10;
/** ...and from there also from this high (degrees), when the rule's own height is lower: nearly square-on, a hole by the near wall is seen over that wall only from high enough. */
export const NEARLY_SQUARE_TILT = 40;
/** A place that shows more holes is not taken when it shows this much less of the place the piece in hand goes (a share). */
const HOLES_PLACE_LOSS = 0.05;

/**
 * A step with numbered pieces (the nine screws of a board): the places it may be seen from, the
 * one the rule chose first. They are all at the end the rule chose (the front is the home end; a
 * step is at the rear only when it must be, and this never changes the end): the corners and the
 * square-on places of that end, and the two places nearly straight on to it. The height is the
 * rule's own; the places nearly straight on are also tried from a little higher (NEARLY_SQUARE_TILT).
 */
export function holeStands(stand: Stand, angledTurn: number): { turn: number; tilt: number }[] {
  if (stand.corner === 'top') return [{ turn: stand.turn, tilt: stand.tilt }];
  const rear = stand.corner.startsWith('rear');
  const out = [{ turn: stand.turn, tilt: stand.tilt }];
  const add = (turn: number, tilt = stand.tilt) => {
    if (!out.some((each) => Math.abs(each.turn - turn) < 0.5 && Math.abs(each.tilt - tilt) < 0.5)) out.push({ turn, tilt });
  };
  for (const choice of standChoices(angledTurn)) if (choice.corner.startsWith('rear') === rear) add(choice.turn);
  // Nearly straight on: the same side as the rule's place first.
  const side = stand.corner.endsWith('right') ? 1 : -1;
  for (const way of [side, -side]) add(rear ? way * (180 - NEARLY_SQUARE_TURN) : way * NEARLY_SQUARE_TURN);
  if (stand.tilt < NEARLY_SQUARE_TILT - 0.5) for (const way of [side, -side]) add(rear ? way * (180 - NEARLY_SQUARE_TURN) : way * NEARLY_SQUARE_TURN, NEARLY_SQUARE_TILT);
  return out;
}

/**
 * Which of those places to take, given how many of the step's holes are in plain sight from each
 * (`plain`, counted on the real surfaces by the viewer, once per step and shape of free area) and
 * what share of the place the piece in hand goes shows from each (`place`). The rule's own place
 * (the first) stays unless another shows more holes without showing clearly less of that place;
 * of several that do, the one with the most holes, and of equals the one that comes first.
 */
export function chooseForHoles(seen: readonly { plain: number; place: number }[]): number {
  const own = seen[0];
  if (!own) return 0;
  let best = 0;
  for (let at = 1; at < seen.length; at++) {
    const each = seen[at];
    if (!each || each.place < own.place - HOLES_PLACE_LOSS) continue;
    if (each.plain > (seen[best]?.plain ?? 0)) best = at;
  }
  return best;
}

/** Spots spread over the face of a box that looks along `dir` (the face a piece arrives at): five by five. */
const FACE_GRID = [0.1, 0.3, 0.5, 0.7, 0.9];

function faceSpots(box: Box3, dir: Vec3, out: SightSpot[]): void {
  const k = Math.abs(dir[0]) >= Math.abs(dir[1]) && Math.abs(dir[0]) >= Math.abs(dir[2]) ? 0 : Math.abs(dir[1]) >= Math.abs(dir[2]) ? 1 : 2;
  const a = (k + 1) % 3;
  const b = (k + 2) % 3;
  const at = (dir[k] ?? 0) >= 0 ? (box[1][k] ?? 0) : (box[0][k] ?? 0);
  for (const sa of FACE_GRID) {
    for (const sb of FACE_GRID) {
      const point: Vec3 = [0, 0, 0];
      point[k] = at;
      point[a] = (box[0][a] ?? 0) + ((box[1][a] ?? 0) - (box[0][a] ?? 0)) * sa;
      point[b] = (box[0][b] ?? 0) + ((box[1][b] ?? 0) - (box[0][b] ?? 0)) * sb;
      out.push({ point, home: box });
    }
  }
}

/** The box round a cable: its route and both ends. Null when the plan has no such cable. */
function cableBox(plan: GuidePlan, index: number): Box3 | null {
  const cable = plan.cables[index];
  if (!cable) return null;
  const low: Vec3 = [Infinity, Infinity, Infinity];
  const high: Vec3 = [-Infinity, -Infinity, -Infinity];
  const add = (x: number, y: number, z: number) => {
    low[0] = Math.min(low[0], x - cable.radius);
    low[1] = Math.min(low[1], y - cable.radius);
    low[2] = Math.min(low[2], z - cable.radius);
    high[0] = Math.max(high[0], x + cable.radius);
    high[1] = Math.max(high[1], y + cable.radius);
    high[2] = Math.max(high[2], z + cable.radius);
  };
  add(cable.from.at[0], cable.from.at[1], cable.from.at[2]);
  add(cable.to.at[0], cable.to.at[1], cable.to.at[2]);
  const points = cable.path?.points;
  if (points) for (let at = 0; at + 2 < points.length; at += 3) add(points[at] ?? 0, points[at + 1] ?? 0, points[at + 2] ?? 0);
  return [low, high];
}

/**
 * The spots a step has to show: on each seat, the face its piece arrives at; along each cable
 * route; and, for a step with nothing of its own to show, on the parts it points at. At most
 * MOST_SPOTS, spread over the step.
 */
export function stepSpots(plan: GuidePlan, step: number, parts: ViewParts): SightSpot[] {
  const planned = plan.steps[step];
  if (!planned) return [];
  const { up } = machineFrame(parts);
  const all: SightSpot[] = [];
  for (const mover of planned.movers) {
    if (mover.how === 'cable') continue; // its route is looked at instead
    if (mover.rides >= 0) continue; // a screw that rides a board goes where the board goes
    faceSpots(mover.seat, mover.how === 'slide' ? mover.dir : up, all);
  }
  for (const index of planned.cables) {
    const cable = plan.cables[index];
    const home = cableBox(plan, index);
    if (!cable || !home) continue;
    all.push({ point: cable.from.at, home }, { point: cable.to.at, home });
    const path = cable.path;
    if (!path) continue;
    const count = path.lengths.length;
    const every = Math.max(1, Math.floor(count / 10));
    for (let at = 0; at < count; at += every) all.push({ point: [path.points[at * 3] ?? 0, path.points[at * 3 + 1] ?? 0, path.points[at * 3 + 2] ?? 0], home });
  }
  if (all.length === 0) {
    for (const index of planned.anchors) {
      const box = parts.parts?.[index]?.bbox;
      if (box) faceSpots(box, up, all);
    }
  }
  if (all.length <= MOST_SPOTS) return all;
  const out: SightSpot[] = [];
  for (let at = 0; at < MOST_SPOTS; at++) {
    const spot = all[Math.floor((at * all.length) / MOST_SPOTS)];
    if (spot) out.push(spot);
  }
  return out;
}

/**
 * The room a step works in: what it sweeps. A step that only runs cables is framed on the cables
 * themselves (their routes and both ends), not on the whole of the parts they plug into.
 */
export function workBox(plan: GuidePlan, step: number, parts: ViewParts): Box3 {
  const planned = plan.steps[step];
  if (!planned) return parts.bbox;
  if (planned.movers.length === 0 && planned.cables.length > 0) {
    let all: Box3 | null = null;
    for (const index of planned.cables) {
      const box = cableBox(plan, index);
      if (!box) continue;
      all = all ? [[Math.min(all[0][0], box[0][0]), Math.min(all[0][1], box[0][1]), Math.min(all[0][2], box[0][2])], [Math.max(all[1][0], box[1][0]), Math.max(all[1][1], box[1][1]), Math.max(all[1][2], box[1][2])]] : box;
    }
    if (all) return all;
  }
  return !isEmptyBox(planned.sweptBox) ? planned.sweptBox : !isEmptyBox(planned.builtBox) ? planned.builtBox : parts.bbox;
}

/**
 * True when something built stands between a spot and a camera far away along `dir`.
 *
 * A box the spot is outside of is in the way when the line of sight passes through it. A box that
 * holds the spot's whole piece with room to spare is taken to be a tub round it (a case, with its
 * top open): it is in the way when the line of sight leaves it through a wall and not through the
 * top. A box that holds the spot but not the piece (a cable plugged into the back of a fan wall)
 * says nothing.
 */
function blocked(spot: SightSpot, dir: Vec3, box: Box3, up: Vec3): boolean {
  const point = spot.point;
  let enter = 0.5; // millimetres: a box that only touches the spot is not in front of it
  let leave = Infinity;
  let leaveAxis = -1;
  let inside = true;
  for (let k = 0; k < 3; k++) {
    const low = box[0][k] ?? 0;
    const high = box[1][k] ?? 0;
    const start = point[k] ?? 0;
    const run = dir[k] ?? 0;
    if (start < low - 0.5 || start > high + 0.5) inside = false;
    if (Math.abs(run) < 1e-9) {
      if (start < low || start > high) return false;
      continue;
    }
    const a = (low - start) / run;
    const b = (high - start) / run;
    if (Math.min(a, b) > enter) enter = Math.min(a, b);
    if (Math.max(a, b) < leave) {
      leave = Math.max(a, b);
      leaveAxis = k;
    }
    if (enter > leave) return false;
  }
  if (!inside) return true;
  // The spot is inside this box. Is the box a tub round the spot's piece?
  const home = spot.home;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(up[k] ?? 0) > 0.5) continue; // the sides only
    if ((box[0][k] ?? 0) > (home[0][k] ?? 0) - TUB_ROOM || (box[1][k] ?? 0) < (home[1][k] ?? 0) + TUB_ROOM) return false;
  }
  // It is: the line of sight must leave through the open top.
  return !(leaveAxis >= 0 && Math.abs(up[leaveAxis] ?? 0) > 0.5 && (dir[leaveAxis] ?? 0) * (up[leaveAxis] ?? 0) > 0);
}

/** The boxes that can stand in front of a step: every part fitted before it, less what the step hides. */
function blockersOf(plan: GuidePlan, planned: PlanStep, parts: ViewParts): Box3[] {
  const list = parts.parts;
  if (!list) return [];
  const hidden = new Set<number>(planned.hide);
  const out: Box3[] = [];
  for (let index = 0; index < list.length && index < plan.count; index++) {
    if ((plan.fitAt[index] ?? -1) >= planned.index || hidden.has(index)) continue;
    const box = list[index]?.bbox;
    if (box) out.push(box);
  }
  return out;
}

/** The share of `spots` that nothing stands in front of, looking from far away along `direction`. 1 when there are no spots. */
export function seenShare(spots: readonly SightSpot[], blockers: readonly Box3[], direction: Vec3, up: Vec3): number {
  if (spots.length === 0) return 1;
  let seen = 0;
  for (const spot of spots) {
    let hidden = false;
    for (let at = 0; at < blockers.length && !hidden; at++) hidden = blocked(spot, direction, blockers[at] as Box3, up);
    if (!hidden) seen += 1;
  }
  return seen / spots.length;
}

/**
 * Where each piece of a step waits before it goes in: its seat, moved out along its way in. A
 * screw that rides a board is left out (it is a dot on the board), and so is a cable (it never
 * travels). These are what the piece in hand hides.
 */
export function heldBoxes(planned: PlanStep): Box3[] {
  const out: Box3[] = [];
  for (const mover of planned.movers) {
    if (mover.how !== 'slide' || mover.rides >= 0 || !(mover.dist > HELD_LEAST)) continue;
    const x = mover.dir[0] * mover.dist;
    const y = mover.dir[1] * mover.dist;
    const z = mover.dir[2] * mover.dist;
    out.push([
      [mover.seat[0][0] + x, mover.seat[0][1] + y, mover.seat[0][2] + z],
      [mover.seat[1][0] + x, mover.seat[1][1] + y, mover.seat[1][2] + z],
    ]);
  }
  return out;
}

/** A part is the body of the machine when its box takes up at least this share of the machine's floor area, and this share of its height... */
const BODY_FLOOR = 0.7;
const BODY_HEIGHT = 0.5;
/** ...and it carries a seat when at least this share of the seat lies inside it. */
const CARRY_SHARE = 0.6;

/**
 * True when a part (by its box) is the body of the machine and a piece's seat lies in it: the case
 * a board is lowered into, or a unit is slid into. Such a part is never made see-through for the
 * step: with the body faded the whole picture is a pale ghost, and nothing reads as the place the
 * piece goes into. A lid, a cage or a bezel in front of a seat is not the body, and may be faded.
 */
export function carriesSeat(box: Box3, seat: Box3, model: Box3, up: Vec3): boolean {
  const k = Math.abs(up[0]) > 0.5 ? 0 : Math.abs(up[1]) > 0.5 ? 1 : 2;
  const a = (k + 1) % 3;
  const b = (k + 2) % 3;
  const span = (of: Box3, axis: number): number => Math.max(0, (of[1][axis] ?? 0) - (of[0][axis] ?? 0));
  const floor = span(model, a) * span(model, b);
  if (!(floor > 0) || span(box, a) * span(box, b) < floor * BODY_FLOOR || span(box, k) < span(model, k) * BODY_HEIGHT) return false;
  // How much of the seat lies inside the box (a seat with no thickness one way counts by its other sides).
  let inside = 1;
  for (let axis = 0; axis < 3; axis++) {
    const whole = span(seat, axis);
    if (!(whole > 1e-9)) {
      if ((seat[0][axis] ?? 0) < (box[0][axis] ?? 0) || (seat[0][axis] ?? 0) > (box[1][axis] ?? 0)) return false;
      continue;
    }
    inside *= Math.max(0, Math.min(seat[1][axis] ?? 0, box[1][axis] ?? 0) - Math.max(seat[0][axis] ?? 0, box[0][axis] ?? 0)) / whole;
  }
  return inside >= CARRY_SHARE;
}

/** Spots spread through the room a piece takes up where it sits: four by four, at three heights. */
const PLACE_GRID = [0.125, 0.375, 0.625, 0.875];
const PLACE_LEVELS = [0.1, 0.5, 0.9];

/**
 * Spots spread through the places the step's pieces go (the same pieces heldBoxes() lists): what
 * the see-through copy and the dashed outline fill. At most MOST_SPOTS.
 */
export function placeSpots(planned: PlanStep): Vec3[] {
  const all: Vec3[] = [];
  for (const mover of planned.movers) {
    if (mover.how !== 'slide' || mover.rides >= 0 || !(mover.dist > HELD_LEAST)) continue;
    const [low, high] = mover.seat;
    for (const a of PLACE_GRID) for (const b of PLACE_GRID) for (const c of PLACE_LEVELS) all.push([low[0] + (high[0] - low[0]) * a, low[1] + (high[1] - low[1]) * b, low[2] + (high[2] - low[2]) * c]);
  }
  if (all.length <= MOST_SPOTS) return all;
  const out: Vec3[] = [];
  for (let at = 0; at < MOST_SPOTS; at++) {
    const spot = all[Math.floor((at * all.length) / MOST_SPOTS)];
    if (spot) out.push(spot);
  }
  return out;
}

/** True when the straight line from `point` to `eye` passes through `box` (or starts in it). */
function between(point: Vec3, eye: Vec3, box: Box3): boolean {
  let enter = 0;
  let leave = 1;
  for (let k = 0; k < 3; k++) {
    const start = point[k] ?? 0;
    const run = (eye[k] ?? 0) - start;
    const low = box[0][k] ?? 0;
    const high = box[1][k] ?? 0;
    if (Math.abs(run) < 1e-9) {
      if (start < low || start > high) return false;
      continue;
    }
    const a = (low - start) / run;
    const b = (high - start) / run;
    if (Math.min(a, b) > enter) enter = Math.min(a, b);
    if (Math.max(a, b) < leave) leave = Math.max(a, b);
    if (enter > leave) return false;
  }
  return true;
}

/**
 * The share of the places the pieces go (`place`, see placeSpots()) that a camera at `eye` sees
 * past the pieces in hand (`held`, see heldBoxes()). 1 when there is nothing to look at.
 */
export function clearOfHeld(place: readonly Vec3[], held: readonly Box3[], eye: Vec3): number {
  if (place.length === 0 || held.length === 0) return 1;
  let clear = 0;
  for (const point of place) {
    let covered = false;
    for (let at = 0; at < held.length && !covered; at++) covered = between(point, eye, held[at] as Box3);
    if (!covered) clear += 1;
  }
  return clear / place.length;
}

/** What a step frames before the guide's zoom: the room it works in, and the least size the frame may have. */
function frameOf(plan: GuidePlan, step: number, parts: ViewParts): { box: Box3; minSize: number } {
  const planned = plan.steps[step];
  const modelSize = sizeOf(parts.bbox);
  const box = workBox(plan, step, parts);
  // Cables only: close enough to see the cable and its route.
  const cablesOnly = !!planned && planned.cables.length > 0 && planned.movers.every((mover) => mover.how === 'cable');
  const minSize = cablesOnly ? Math.min(modelSize * STEP_CONTEXT, Math.max(modelSize * CABLE_CONTEXT, sizeOf(box) * CABLE_ROOM)) : modelSize * STEP_CONTEXT;
  return { box, minSize };
}

/** About where the camera will stand to frame `frame` from `direction`. */
function eyeFor(frame: { box: Box3; minSize: number }, direction: Vec3): Vec3 {
  const middle = centreOf(frame.box);
  const far = EYE_FAR * Math.max(sizeOf(frame.box), frame.minSize);
  return [middle[0] + direction[0] * far, middle[1] + direction[1] * far, middle[2] + direction[2] * far];
}

/**
 * The height angles a step may be looked at from, the one to use when nothing speaks against it
 * first: see the top of this file. The first of them that shows about as much as the best is taken.
 */
export function tiltChoices(plan: GuidePlan, step: number, parts: ViewParts, angledTilt: number): number[] {
  const planned = plan.steps[step];
  const wanted = plan.guide.steps[step]?.camera?.tiltDeg;
  if (wanted !== undefined && Number.isFinite(wanted)) return [Math.min(89, Math.max(0, wanted))];
  if (!planned) return [angledTilt];
  const { up } = machineFrame(parts);
  const sliders = planned.movers.filter((mover) => mover.how === 'slide');
  const fromAbove = sliders.every((mover) => dot(mover.dir, up) > FROM_ABOVE);
  if (!fromAbove) return [angledTilt];
  // Where the work is: the seats, or (cables, a step with no shape) the room the step works in.
  let low = Infinity;
  let high = -Infinity;
  for (const mover of planned.movers) {
    low = Math.min(low, dot(mover.seat[0], up), dot(mover.seat[1], up));
    high = Math.max(high, dot(mover.seat[0], up), dot(mover.seat[1], up));
  }
  if (!(high >= low)) {
    const work = workBox(plan, step, parts);
    low = Math.min(dot(work[0], up), dot(work[1], up));
    high = Math.max(dot(work[0], up), dot(work[1], up));
  }
  const floor = Math.min(dot(parts.bbox[0], up), dot(parts.bbox[1], up));
  const top = Math.max(dot(parts.bbox[0], up), dot(parts.bbox[1], up));
  const inLowerHalf = (low + high) / 2 < (floor + top) / 2;
  // Lower down the camera sees in under a piece held over its seat: only worth trying when there is such a piece.
  const under = heldBoxes(planned).length > 0 && angledTilt > TILT_UNDER ? [TILT_UNDER] : [];
  // A piece held over a seat high in the machine (a lid, a row of cards): from lower down more of the gap between
  // the two shows, so the lower camera comes first and is taken unless the usual one shows clearly more.
  if (!inLowerHalf) return [...under, angledTilt];
  if (angledTilt >= TILT_MOST) return [angledTilt, ...under];
  const usual = [Math.max(angledTilt, TILT_LOW_SEAT), TILT_MOST];
  return under.length > 0 && angledTilt < TILT_LOW_SEAT ? [...usual, angledTilt, ...under] : [...usual, ...under];
}

/** The score of each corner for a step, given the corner the step before was seen from (null for the first). */
export function scoreCorners(plan: GuidePlan, step: number, parts: ViewParts, area: { width: number; height: number }, before: Corner | null): CornerScore[] {
  return besideBefore(scoreAlone(plan, step, parts, area), before);
}

/** A small preference for the side (left or right) the step before was seen from: the only thing a step's score takes from its neighbour. */
function besideBefore(scores: readonly CornerScore[], before: Corner | null): CornerScore[] {
  return scores.map((each) => (before && before.endsWith('right') === each.corner.endsWith('right') ? { ...each, score: each.score + W_SAME_SIDE } : { ...each }));
}

/** The score of each corner for a step taken by itself. All the work is here (lines of sight, by the boxes). */
function scoreAlone(plan: GuidePlan, step: number, parts: ViewParts, area: { width: number; height: number }): CornerScore[] {
  const planned = plan.steps[step];
  const angled = angledView(area.width, area.height);
  if (!planned) return CORNERS.map((corner) => ({ corner, turn: turnOf(corner, angled.turn), tilt: angled.tilt, seen: 1, entry: 0, score: 0 }));
  const { front, right, up } = machineFrame(parts);
  const tilts = tiltChoices(plan, step, parts, angled.tilt);
  const spots = stepSpots(plan, step, parts);
  const blockers = blockersOf(plan, planned, parts);
  // The step's own pieces where they wait, and the places they go.
  const held = heldBoxes(planned);
  const place = held.length > 0 ? placeSpots(planned) : [];
  const frame = frameOf(plan, step, parts);
  // Which side the pieces slide in from, flat on the floor (none when everything comes from above).
  const entry: [number, number] = [0, 0];
  for (const mover of planned.movers) {
    if (mover.how !== 'slide' || Math.abs(dot(mover.dir, up)) > FROM_ABOVE) continue;
    entry[0] += dot(mover.dir, right);
    entry[1] += dot(mover.dir, front);
  }
  const entryLength = Math.hypot(entry[0], entry[1]);
  // How far off centre the work is, as a share of the way to each side.
  let seats: Box3 | null = null;
  for (const mover of planned.movers) {
    seats = seats ? [[Math.min(seats[0][0], mover.seat[0][0]), Math.min(seats[0][1], mover.seat[0][1]), Math.min(seats[0][2], mover.seat[0][2])], [Math.max(seats[1][0], mover.seat[1][0]), Math.max(seats[1][1], mover.seat[1][1]), Math.max(seats[1][2], mover.seat[1][2])]] : mover.seat;
  }
  const middle = centreOf(parts.bbox);
  const seat = centreOf(seats ?? workBox(plan, step, parts));
  const away: Vec3 = [seat[0] - middle[0], seat[1] - middle[1], seat[2] - middle[2]];
  const half = (axis: Vec3): number => Math.max(1e-6, (Math.abs(axis[0]) * (parts.bbox[1][0] - parts.bbox[0][0]) + Math.abs(axis[1]) * (parts.bbox[1][1] - parts.bbox[0][1]) + Math.abs(axis[2]) * (parts.bbox[1][2] - parts.bbox[0][2])) / 2);
  let offRight = dot(away, right) / half(right);
  let offFront = dot(away, front) / half(front);
  if (Math.abs(offRight) <= OFF_CENTRE) offRight = 0;
  if (Math.abs(offFront) <= OFF_CENTRE) offFront = 0;

  return standChoices(angled.turn).map(({ corner, turn, square }) => {
    // The first height (see tiltChoices) from which about as much is seen as from any.
    // What is built is judged as before (from far away); the piece in hand from about where the camera will stand.
    const seenAt = tilts.map((tilt) => {
      const direction = directionAt(parts, turn, tilt);
      // The piece in hand counts twice over: a wall in front of part of a seat still leaves the piece above its
      // place, but a piece that covers its own place leaves nothing that says where it goes.
      const clear = clearOfHeld(place, held, eyeFor(frame, direction));
      return seenShare(spots, blockers, direction, up) * clear * clear;
    });
    const most = Math.max(...seenAt);
    let chosen = 0;
    while (chosen < tilts.length - 1 && (seenAt[chosen] ?? 0) < most - TILT_GAIN) chosen += 1;
    const tilt = tilts[chosen] ?? angled.tilt;
    const seen = seenAt[chosen] ?? 1;
    const flat: [number, number] = [Math.sin(rad(turn)), Math.cos(rad(turn))]; // towards the camera: to the right, to the front
    let score = W_SEEN * seen + (square ? 0 : W_CORNER);
    // Facing the side a piece slides in from: any place that is at least half turned towards it counts in
    // full (from squarely in front, a drive held out would hide its own slot).
    const facing = entryLength > 1e-6 ? Math.min(1, Math.max(0, (flat[0] * entry[0] + flat[1] * entry[1]) / entryLength) / ENTRY_ENOUGH) : 0;
    score += W_ENTRY * facing;
    score += W_OPPOSITE * Math.max(0, -(flat[0] * offRight + flat[1] * offFront));
    if (corner.startsWith('front')) score += W_FRONT;
    if (corner.endsWith('right')) score += W_RIGHT;
    return { corner, turn, tilt, seen, entry: facing, score };
  });
}

/**
 * The place to stand, out of the scored ones. The front is the home end: the best place at the
 * front is taken whenever one there shows the step's place plainly (END_SEEN_LEAST), about as much
 * of it as the best place anywhere (END_GAIN), and faces the side a piece slides in from no less
 * squarely. When no place at the front does, the best place is taken as it scores (so the rear, when
 * the rear shows clearly more or is where the piece comes in; and whatever is best when little is
 * in sight from either end). `only` is the corner the guide file names, when it names one.
 * `stayRear`: the step sits between two steps seen from the rear and its card names no side, so
 * a place at the rear that shows the step as well is taken, and the view is not swung round twice.
 */
export function chooseStand(scores: readonly CornerScore[], only?: Corner, stayRear = false): CornerScore | null {
  const all = only ? scores.filter((each) => each.corner === only) : scores;
  let top: CornerScore | null = null;
  let most = 0;
  for (const each of all) {
    if (!top || each.score > top.score + 1e-9) top = each;
    most = Math.max(most, each.seen);
  }
  if (!top) return null;
  const best = top;
  const shows = (each: CornerScore): boolean => each.seen >= END_SEEN_LEAST && each.seen >= most * (1 - END_GAIN) - 1e-9 && each.entry >= best.entry - END_ENTRY_GAIN;
  const bestAt = (front: boolean): CornerScore | null => {
    let out: CornerScore | null = null;
    for (const each of all) if (each.corner.startsWith('front') === front && shows(each) && (!out || each.score > out.score + 1e-9)) out = each;
    return out;
  };
  const front = bestAt(true);
  if (!front) return best;
  return (stayRear ? bestAt(false) : null) ?? front;
}

/** A side named in words: "left", "right", "left-hand", "right-hand", "lefthand", "righthand", "leftmost", "rightmost". */
const SIDE_WORD = /\b(left|right)(-?hand|most)?\b/i;

/**
 * True when the words a step's card shows name a side: its title, its sentences, the order of its
 * numbered pieces, the labels of its cables' connectors, its tick boxes, its torque notes, its
 * notices, and the names of what it uses. Those words are written by a person standing at the
 * front of the machine; seen from the rear every one of them is the other way round in the picture.
 */
export function hasSideWords(guide: Pick<GuideFile, 'steps' | 'bindings' | 'callouts'>, step: number): boolean {
  const written = guide.steps[step];
  if (!written) return false;
  const texts: unknown[] = [written.title, written.text, written.way, ...(written.checks ?? [])];
  for (const item of written.items ?? []) texts.push(item.order, item.cable?.from?.label, item.cable?.to?.label, guide.bindings?.[item.use]?.name);
  for (const torque of written.torque ?? []) texts.push(torque.note);
  for (const key of written.before ?? []) texts.push(guide.callouts?.[key]?.text);
  for (const key of written.at ?? []) texts.push(guide.bindings?.[key]?.name);
  return texts.some((text) => typeof text === 'string' && SIDE_WORD.test(text));
}

/** Where the camera stands for a step: at which corner (or straight above), how far round and how high. */
export interface Stand {
  corner: Corner | 'top';
  turn: number;
  tilt: number;
}

/** Which end of the machine a view is from. For the view from above: the end at the bottom of the picture. */
export function endOf(stand: Pick<Stand, 'corner' | 'turn'>): 'front' | 'rear' {
  if (stand.corner !== 'top') return stand.corner.startsWith('rear') ? 'rear' : 'front';
  const round = ((((stand.turn + 180) % 360) + 360) % 360) - 180;
  return Math.abs(round) > 90 ? 'rear' : 'front';
}

/** Where each step of a plan is seen from, for one shape of free area (worked out once, from the first step on), and each step's scores taken by itself. */
const standCache = new WeakMap<GuidePlan, Map<string, { stands: Stand[]; alone: Map<number, CornerScore[]> }>>();

/**
 * Where a step is seen from. It follows from the guide alone: the "step before" is the one before
 * it in the guide and the "step after" the one after it there, never what happened to be on screen.
 */
export function standOf(plan: GuidePlan, step: number, parts: ViewParts, area: { width: number; height: number }): Stand {
  const angled = angledView(area.width, area.height);
  const key = `${angled.turn.toFixed(2)}|${angled.tilt.toFixed(2)}`;
  let perArea = standCache.get(plan);
  if (!perArea) standCache.set(plan, (perArea = new Map()));
  let kept = perArea.get(key);
  if (!kept) perArea.set(key, (kept = { stands: [], alone: new Map() }));
  const { stands: known, alone } = kept;
  const count = plan.steps.length;
  const last = Math.min(step, count - 1);
  const cameraOf = (at: number) => plan.guide.steps[at]?.camera;
  const fromAbove = (at: number): boolean => cameraOf(at)?.view === 'top';
  // (The guide file may name the corner.)
  const named = (at: number): Corner | undefined => {
    const view = cameraOf(at)?.view;
    return view && view !== 'top' ? view : undefined;
  };
  const aloneAt = (at: number): CornerScore[] => {
    let scores = alone.get(at);
    if (!scores) alone.set(at, (scores = scoreAlone(plan, at, parts, area)));
    return scores;
  };
  for (let at = known.length; at <= last; at++) {
    const camera = cameraOf(at);
    if (camera?.view === 'top') {
      // The end the step before it was seen from is at the bottom of the picture (the front, for a first step).
      // Unless the step's own card names a side: its words are written by a person at the front, so
      // the front is at the bottom whatever the step before, and "left" on the card is left in the picture.
      const before = known[at - 1];
      known.push({ corner: 'top', turn: before && endOf(before) === 'rear' && !hasSideWords(plan.guide, at) ? 180 : 0, tilt: camera.tiltDeg !== undefined && Number.isFinite(camera.tiltDeg) ? Math.min(89, Math.max(0, camera.tiltDeg)) : TILT_TOP });
      continue;
    }
    // The side of the step before: the last one that stood at a corner.
    let before: Corner | null = null;
    for (let back = at - 1; back >= 0 && !before; back--) {
      const corner = known[back]?.corner;
      if (corner && corner !== 'top') before = corner;
    }
    // Between two steps seen from the rear (the one before as it is seen; the one after as it would be
    // seen taken by itself), a step whose card names no side does not swing to the front and back.
    let after = at + 1;
    while (after < count && fromAbove(after)) after += 1;
    const stay = !!before && before.startsWith('rear') && after < count && !!chooseStand(aloneAt(after), named(after))?.corner.startsWith('rear') && !hasSideWords(plan.guide, at);
    const best = chooseStand(besideBefore(aloneAt(at), before), named(at), stay);
    known.push({ corner: best?.corner ?? 'front-right', turn: best?.turn ?? angled.turn, tilt: best?.tilt ?? angled.tilt });
  }
  return known[last] ?? { corner: 'front-right', turn: angled.turn, tilt: angled.tilt };
}

/** Pure. The same step, plan and free-area shape always give the same view. */
export function stepView(plan: GuidePlan, step: number, parts: ViewParts, area: { width: number; height: number }): StepView {
  const planned = plan.steps[step];
  const angled = angledView(area.width, area.height);
  const modelSize = sizeOf(parts.bbox);
  if (!planned) {
    // Finished: the whole machine, from the angled view.
    return { box: parts.bbox, direction: directionAt(parts, angled.turn, angled.tilt), minSize: modelSize, corner: 'front-right', turn: angled.turn, tilt: angled.tilt };
  }
  const camera = plan.guide.steps[step]?.camera;
  const { corner, turn, tilt } = standOf(plan, step, parts, area);
  const zoom = camera?.zoom !== undefined && Number.isFinite(camera.zoom) && camera.zoom > 0 ? camera.zoom : 1;
  const frame = frameOf(plan, step, parts);
  const swept: Box3 = [[...frame.box[0]], [...frame.box[1]]];
  if (corner === 'top') {
    // From straight above the picture takes in the machine from side to side: both sides of the
    // case and whatever runs across it are whole, and the work is not left in a corner of bare floor.
    // The sides are taken at their full height: seen from above, the top of a wall is nearer to the
    // camera than its foot and so is drawn further out.
    const { right, up } = machineFrame(parts);
    for (let k = 0; k < 3; k++) {
      if (Math.abs(right[k] ?? 0) < 0.5 && Math.abs(up[k] ?? 0) < 0.5) continue;
      swept[0][k] = Math.min(swept[0][k] ?? 0, parts.bbox[0][k] ?? 0);
      swept[1][k] = Math.max(swept[1][k] ?? 0, parts.bbox[1][k] ?? 0);
    }
  }
  const middle = centreOf(swept);
  const box: Box3 = [
    [middle[0] + (swept[0][0] - middle[0]) / zoom, middle[1] + (swept[0][1] - middle[1]) / zoom, middle[2] + (swept[0][2] - middle[2]) / zoom],
    [middle[0] + (swept[1][0] - middle[0]) / zoom, middle[1] + (swept[1][1] - middle[1]) / zoom, middle[2] + (swept[1][2] - middle[2]) / zoom],
  ];
  return { box, direction: directionAt(parts, turn, tilt), minSize: frame.minSize / zoom, corner, turn, tilt };
}
