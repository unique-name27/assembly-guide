/**
 * FRONT and REAR, written on the floor just in front of and just behind the model, so a person
 * always knows which way round the machine is. The words turn on the floor to face whoever is
 * looking, tip up when the view is low, and keep the same size on screen at every zoom, so they
 * can be read from any angle. Seen from straight above, a word that would then read upside down
 * is turned half a turn on the spot. In a narrow free area (a phone) they are drawn a little
 * smaller, see labelHeightPx(), and the word on the viewer's side lies off the corner of the
 * machine nearest to the viewer instead of off the middle of its edge, see narrowShare(): seen
 * from one side, the middle of that edge is at the side of the picture, where a word makes the
 * picture wider and the machine smaller; off the near corner it lies below the machine, where a
 * tall picture has room to spare.
 *
 * The word on the far side of the model would be hidden behind it. So each word lies as close to
 * the model as it can while its letters are in plain sight from where the viewer is: it moves
 * straight out from its edge, just far enough to be seen over and past the parts, and no further
 * than a set limit. (Whether a part is in the way is worked out from the parts' boxes: a handful
 * of straight lines from the letters to the viewer, tried against the boxes that lie anywhere
 * between the word and the viewer. Those few are picked out first, in one quick pass, so the
 * search costs next to nothing more on a model of thousands of parts; and the answer for one
 * camera position is kept until the camera or a part moves. A part that has been lifted clear
 * above the machine does not count: a word does not slide out of the way of a lid in mid-air,
 * it shows through it faintly for the moment.) From straight in
 * front or behind no distance is enough: the far word then waits at the limit, where it shows
 * through the model faintly. That faint copy is taken away altogether close to head-on (where it
 * would land in the middle of the near face and read as its name) and while the camera is holding
 * one part (where it would float among the parts like a part's name). They are words on a plate
 * with an outline, never colour alone.
 *
 * A word is only shown whole. While the camera is holding one part both words are put away (the
 * view is a close-up, and a slice of a plate at its edge says nothing); and when the person has
 * moved the view, a word whose plate is not wholly inside the area the page's panels leave free
 * is put away too, instead of sticking out from under a panel as "REA" or "NT". They fade out and
 * in over a moment.
 *
 * While building step by step a word that is still behind something solid where it lies (what is
 * built, or the piece in hand where it waits) is put away as well, see `hideBehind`: half of REAR
 * showing faintly through a lid in mid-air, among the dashed lines of its screws, reads as a
 * smudge. The page then shows its small FRONT tag at the edge of the picture instead. (The empty
 * room a piece sweeps on its way in still moves a word out of the way, but does not put it away.)
 */
import { CanvasTexture, DoubleSide, GreaterDepth, Group, LinearFilter, MathUtils, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, Vector3, type Box3, type PerspectiveCamera } from 'three';
import type { FloorLabelStyle } from './looks/look';
import type { ViewAxes } from './space';

export type { FloorLabelStyle } from './looks/look';

export interface FloorLabels {
  readonly object3d: Group;
  /** Puts the labels just outside the model's footprint. `bounds` is on screen axes; `floorY` is the floor's height. */
  place(bounds: Box3, axes: ViewAxes, floorY: number): void;
  /**
   * Tells the labels what can stand in front of them: the box of every part as it is placed now,
   * six numbers each (lowest x, y, z, then highest). The list is kept, not copied, and read
   * whenever the labels are placed, so the caller just keeps it up to date and calls place() after
   * a change. `toBoxes` takes a point on screen axes into the frame the boxes are in (the model's
   * own); left out, the boxes are on screen axes.
   *
   * `lifted` says which boxes are up in the air: those whose underside, measured along `up` (in
   * the boxes' own frame), is higher than `above`. A label does not move out of the way of such a
   * part. A lid on its way up passes between the viewer and the far label for a moment; the label
   * used to slide out to be seen past it and back again, and since the labels are part of what
   * the camera keeps in view, the whole picture went out and came in with it. The label now stays
   * where it is and shows through the part faintly meanwhile, as it does through the model.
   *
   * `solid` says how many boxes at the start of the list are things that are really there (the
   * rest is room that something will pass through): only those decide whether a word that waits
   * at the limit counts as behind something (see `hideBehind`). Left out: all of them.
   */
  setBlockers(boxes: ArrayLike<number>, toBoxes?: Matrix4, lifted?: { up: Vector3; above: number }, solid?: number): void;
  /**
   * Turns, sizes and places the labels for this camera; call before every drawn frame. Returns
   * true while a word is still fading out or in, so the caller can ask for another frame.
   */
  face(camera: PerspectiveCamera, viewHeightPx: number, options?: FaceOptions): boolean;
  /** Grows `box` to take in about the room both labels need, wherever the view is from. */
  include(box: Box3): Box3;
  /**
   * The corners of both labels as they would lie for a camera at `eye`: calls `add` with each of
   * the eight points. The point is reused, so copy it. Used to keep the labels in the picture
   * when the whole model is framed.
   */
  cornersFor(eye: Vector3, fovDeg: number, viewHeightPx: number, add: (point: Vector3) => void): void;
  /**
   * The words, in the order cornersFor() gives their corners: whether each is on show (false while
   * it is put away, see the top of this file), whether its faint seen-through copy is being drawn,
   * and whether it lies turned half a turn so as not to read upside down.
   */
  words(): { name: string; shown: boolean; faint: boolean; turned: boolean }[];
  /** Draws the words again in another look's colours and lettering. */
  setStyle(style: FloorLabelStyle): void;
  /** Sets how tall the labels are drawn, in CSS pixels at any zoom (see labelHeightPx()). */
  setHeightPx(px: number): void;
  /** Says how narrow the free area is, 0 to 1 (see narrowShare()). */
  setNarrow(share: number): void;
  dispose(): void;
}

export interface FaceOptions {
  /** True while the camera is framing one selected part: both words are put away. */
  holdingPart?: boolean;
  /**
   * Says whether a point (on screen axes) is drawn inside the area the page's panels leave free. A
   * word with a corner of its plate outside is put away. Left out, a word is never put away for that.
   */
  inView?: (point: Vector3) => boolean;
  /** True: a word whose letters are behind something solid where it lies is put away (not shown faintly through what is in front). */
  hideBehind?: boolean;
  /** The time of this frame and how long a word takes to fade out or in (0 or left out: at once). */
  nowMs?: number;
  fadeMs?: number;
}

/** Height of a label on screen, in CSS pixels, at any zoom... */
const LABEL_PX = 30;
/**
 * ...in a free area at least this wide. In a narrower one (a phone held upright) the labels are
 * drawn smaller in proportion, down to LABEL_PX_LEAST: they lie at the two ends of the machine,
 * and with the machine seen from its side that is at the left and the right of the picture, where
 * every pixel a label takes is taken from the machine.
 */
const LABEL_FULL_WIDTH_PX = 480;
const LABEL_PX_LEAST = 24;

/** How tall a label is drawn, in CSS pixels, in a free area this wide. */
export function labelHeightPx(freeWidthPx: number): number {
  if (!(freeWidthPx > 0)) return LABEL_PX;
  return Math.min(LABEL_PX, Math.max(LABEL_PX_LEAST, (LABEL_PX * freeWidthPx) / LABEL_FULL_WIDTH_PX));
}
/**
 * How narrow a free area is, for where the word on the viewer's side lies (see the top of this
 * file): 0 in an area at least LABEL_FULL_WIDTH_PX wide, 1 in one as narrow as a phone held upright.
 */
const NARROW_WIDTH_PX = 400;
export function narrowShare(freeWidthPx: number): number {
  if (!(freeWidthPx > 0)) return 0;
  return Math.min(1, Math.max(0, (LABEL_FULL_WIDTH_PX - freeWidthPx) / (LABEL_FULL_WIDTH_PX - NARROW_WIDTH_PX)));
}
/** The word on the viewer's side slides along its edge by this share of the way to the corner, at most... */
const SLIDE_MOST = 0.85;
/** ...once the viewer is this far round to that side (the sine of the angle from straight on), and this squarely on the word's own side of the machine. */
const SLIDE_SIDE = 0.5;
const SLIDE_NEAR = 0.3;
/** Width of the texture a label is drawn into; its height follows the words. */
const TEXTURE_HEIGHT = 96;
/** Gap between the model's footprint and the nearest edge a label can reach, as a share of the label's width. */
const GAP = 0.2;
/** Below this camera height (degrees above the floor) the labels start to tip up towards the viewer. */
const TIP_BELOW_DEG = 50;
/** How strongly a label shows through whatever stands in front of it, 0 to 1, unless the look says otherwise. */
const SEEN_THROUGH = 0.3;
/**
 * The faint copy of the far label fades out as the view comes round to straight in front or
 * straight behind: fully there up to about 26 degrees off that line, gone within about 14.
 * (The numbers are the cosine of the angle between the view and the model's front-to-rear line.)
 */
const HEAD_ON_FROM = 0.9;
const HEAD_ON_TO = 0.97;
/** The furthest a label moves out from the footprint to be seen past the parts, as a share of the footprint's diagonal. */
const PUSH_LIMIT = 0.3;
/** How many times the distance is halved when looking for the nearest spot in plain sight (the answer is good to 1 part in 64 of the limit). */
const PUSH_STEPS = 6;
/** A little air between the label and whatever just stopped hiding it, as a share of the label's width. */
const PUSH_AIR = 0.04;
/**
 * The spots on a label that have to be in plain sight: the four corners of its plate and its
 * middle. Each is [across, up] on the plate: across in label widths from its middle, up in label
 * heights from its near edge.
 */
const LETTERS: readonly (readonly [number, number])[] = [
  [-0.5, 0],
  [0.5, 0],
  [-0.5, 1],
  [0.5, 1],
  [0, 0.5],
];
/** Two camera positions closer together than this share of their distance from the middle of the floor count as the same one. */
const SAME_EYE = 1e-7;
/** For include(): a label's width as a share of the model's footprint diagonal. */
const FRAMING_SHARE = 0.12;

function drawLabel(text: string, style: FloorLabelStyle): { texture: CanvasTexture; aspect: number } {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  const font = `700 ${Math.round(TEXTURE_HEIGHT * 0.56)}px ${style.font ?? "system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif"}`;
  let width = TEXTURE_HEIGHT * 3;
  if (context) {
    context.font = font;
    width = Math.ceil(context.measureText(text).width + TEXTURE_HEIGHT * 0.9);
  }
  canvas.width = width;
  canvas.height = TEXTURE_HEIGHT;
  if (context) {
    const edge = 5;
    const radius = TEXTURE_HEIGHT * 0.28 * (style.corner ?? 1);
    context.beginPath();
    context.roundRect(edge, edge, width - edge * 2, TEXTURE_HEIGHT - edge * 2, radius);
    context.fillStyle = style.plate;
    context.fill();
    context.lineWidth = edge;
    context.strokeStyle = style.ink;
    context.stroke();
    context.font = font;
    context.fillStyle = style.ink;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, width / 2, TEXTURE_HEIGHT * 0.54);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearFilter;
  texture.generateMipmaps = false;
  return { texture, aspect: width / TEXTURE_HEIGHT };
}

const PATCH: readonly (readonly [number, number])[] = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];

interface Label {
  /** Sits on the floor at the label's middle and turns to face the viewer. */
  turn: Group;
  /** On the edge nearest the viewer, so the label can tip up without sinking into the floor. */
  hinge: Group;
  /** The label itself, and a faint copy drawn only where something stands in front of it. */
  plate: Mesh<PlaneGeometry, MeshBasicMaterial>;
  through: Mesh<PlaneGeometry, MeshBasicMaterial>;
  aspect: number;
  /** Point on the floor at the middle of this label's edge of the model's footprint. */
  edge: Vector3;
  /** The point on that edge the label lies off for the camera it was last worked out for: the middle, or slid towards the viewer's corner in a narrow area. */
  anchor: Vector3;
  /** Which way is "away from the model" for this label. */
  outward: Vector3;
  /** Where it lay the last time that was worked out, and for what: see lieFor(). */
  kept: { stamp: number; eye: Vector3; fovDeg: number; viewHeightPx: number; lie: Lie };
  /** How far it is on show: 1 fully, 0 put away. */
  shown: number;
  /** True while it is turned half a turn on the spot so that it does not read upside down (see face()). */
  turned: boolean;
}

/** Where a label lies for one camera position. */
interface Lie {
  /** The label's middle, on the floor. */
  spot: Vector3;
  /** How far it is turned on the floor so that it faces the viewer, and how far it is tipped up. */
  turnAngle: number;
  tip: number;
  /** Its size in model units. */
  height: number;
  width: number;
  /** How strongly its faint copy shows, before the look's own strength is applied: 0 to 1. */
  through: number;
  /** True when its letters are in plain sight there; false when it waits at the limit, still behind something solid. */
  clear: boolean;
}

export function createFloorLabels(firstStyle: FloorLabelStyle): FloorLabels {
  let style = firstStyle;
  const root = new Group();
  root.name = 'floor-labels';
  root.visible = false;
  root.userData.noAO = true; // words on the floor, not surfaces that darken what is next to them

  const make = (text: string): Label => {
    const { texture, aspect } = drawLabel(text, style);
    // The plate is one unit tall and `aspect` wide, with its bottom edge on the hinge.
    const geometry = new PlaneGeometry(aspect, 1).translate(0, 0.5, 0);
    const material = new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, side: DoubleSide });
    const plate = new Mesh(geometry, material);
    plate.name = text;
    plate.renderOrder = -1; // under the ground shadow, so the shadow falls across the words like print on the floor
    const faint = new MeshBasicMaterial({ map: texture, transparent: true, opacity: SEEN_THROUGH, depthWrite: false, depthFunc: GreaterDepth, side: DoubleSide });
    const through = new Mesh(geometry, faint);
    through.name = `${text} (seen through)`;
    const hinge = new Group();
    hinge.position.set(0, 0, 0.5);
    hinge.add(plate, through);
    const turn = new Group();
    turn.add(hinge);
    root.add(turn);
    const kept = { stamp: -1, eye: new Vector3(), fovDeg: 0, viewHeightPx: 0, lie: { spot: new Vector3(), turnAngle: 0, tip: 0, height: 1, width: 1, through: 0, clear: true } };
    return { turn, hinge, plate, through, aspect, edge: new Vector3(), anchor: new Vector3(), outward: new Vector3(0, 0, 1), kept, shown: 1, turned: false };
  };
  // True when a word lying flat, turned by `turnAngle`, would be drawn upside down by this camera:
  // the way its letters stand up (away from its baseline, along the floor) points down the picture.
  const cameraUp = new Vector3();
  const readsUpsideDown = (camera: PerspectiveCamera, turnAngle: number): boolean => {
    cameraUp.setFromMatrixColumn(camera.matrixWorld, 1);
    // The letters stand up away from the plate's near side: (-sin, 0, -cos) of its turn.
    const upThePicture = -(Math.sin(turnAngle) * cameraUp.x + Math.cos(turnAngle) * cameraUp.z);
    return upThePicture < -1e-6 * Math.hypot(cameraUp.x, cameraUp.z, 1);
  };
  const front = make('FRONT');
  const rear = make('REAR');
  const labels = [front, rear];

  let placedSize = 0;
  /** Along the edges the labels lie off (to the right of someone at the front), and half the footprint's size that way. */
  const acrossAxis = new Vector3(1, 0, 0);
  let halfAcross = 0;
  /** How narrow the free area is, 0 to 1. */
  let narrow = 0;
  /** How tall a label is drawn, in CSS pixels. */
  let heightPx = LABEL_PX;
  /** When face() last ran, for the fade; -1 before the first time. */
  let facedAt = -1;
  let blockers: ArrayLike<number> = [];
  /** Takes a point on screen axes into the frame the blockers' boxes are in; null when they are on screen axes themselves. */
  let toBoxes: Matrix4 | null = null;
  /** Which way is up in the blockers' frame, and the height above which a box counts as up in the air; null when no box does. */
  let liftedUp: Vector3 | null = null;
  let liftedAbove = Infinity;
  /** Boxes before this place in `blockers` are solid things; the rest is room something sweeps (see setBlockers()). */
  let solidEnd = Infinity;
  /** Goes up whenever the labels or the parts have moved: where a label was found to lie before no longer holds. */
  let stamp = 0;
  const middle = new Vector3();
  const size = new Vector3();
  const toCamera = new Vector3();
  const corner = new Vector3();
  const nearSide = new Vector3();
  const sideways = new Vector3();

  // ---- What can stand between a label and the viewer ----

  /** Where each box that lies anywhere between the label and the viewer starts in `blockers`. */
  let between = new Int32Array(64);
  let betweenCount = 0;
  /** The viewer and a spot on a label, in the frame the boxes are in. */
  const eyeIn = new Vector3();
  const spotIn = new Vector3();
  /** The corners of the block of space a label's letters can be in. */
  const block = Array.from({ length: 8 }, () => new Vector3());
  /** Flat sides of the shape between the viewer and that block: four numbers each (which way out, and how far out it starts). */
  const sides = new Float64Array(12 * 4);
  let sideCount = 0;
  const toA = new Vector3();
  const toB = new Vector3();
  const outFrom = new Vector3();

  // Picks out the boxes that could hide any letter of a label lying anywhere from `fromGap` to
  // `toGap` out from its edge, for a viewer at `eye`. Every straight line from a letter to the
  // viewer stays inside the shape spanned by the viewer and the block of space the letters can be
  // in, so a box that is wholly outside that shape cannot be in the way. One pass over all the
  // boxes, a few comparisons each; the search that follows only tries the boxes picked here.
  const pickBetween = (label: Label, eye: Vector3, lie: Lie, fromGap: number, toGap: number) => {
    // The letters are never further than this from the label's middle, whichever way it is turned.
    const round = Math.hypot(lie.width, lie.height) * 0.501 + 1e-6;
    const nearEnd = lie.width * 0.5 + fromGap - round;
    const farEnd = lie.width * 0.5 + toGap + round;
    const top = label.anchor.y + lie.height * (Math.sin(lie.tip) + 0.03);
    block.forEach((point, index) => {
      const side = index & 2 ? round : -round;
      point.copy(label.anchor).addScaledVector(label.outward, index & 1 ? farEnd : nearEnd);
      point.x += label.outward.z * side;
      point.z -= label.outward.x * side;
      point.y = index & 4 ? top : label.anchor.y;
      if (toBoxes) point.applyMatrix4(toBoxes);
    });
    eyeIn.copy(eye);
    if (toBoxes) eyeIn.applyMatrix4(toBoxes);
    // The box round the viewer and the block: most parts are outside it and are not looked at twice.
    let lowX = eyeIn.x;
    let lowY = eyeIn.y;
    let lowZ = eyeIn.z;
    let highX = eyeIn.x;
    let highY = eyeIn.y;
    let highZ = eyeIn.z;
    let far = 0;
    for (const point of block) {
      lowX = Math.min(lowX, point.x);
      lowY = Math.min(lowY, point.y);
      lowZ = Math.min(lowZ, point.z);
      highX = Math.max(highX, point.x);
      highY = Math.max(highY, point.y);
      highZ = Math.max(highZ, point.z);
      far = Math.max(far, point.distanceTo(eyeIn));
    }
    // The sides of the shape: each flat sheet through the viewer and one edge of the block that
    // has the whole block on one side of it.
    const slack = far * 1e-9;
    sideCount = 0;
    for (let edge = 0; edge < 12; edge++) {
      // The twelve edges of the block: four along each of its three directions (corner bits 1, 2 and 4).
      const along = 1 << Math.floor(edge / 4);
      const others = [1, 2, 4].filter((bit) => bit !== along);
      const from = (edge & 1 ? (others[0] ?? 0) : 0) | (edge & 2 ? (others[1] ?? 0) : 0);
      const a = block[from];
      const b = block[from | along];
      if (!a || !b) continue;
      outFrom.crossVectors(toA.subVectors(a, eyeIn), toB.subVectors(b, eyeIn));
      const length = outFrom.length();
      if (!(length > far * far * 1e-12)) continue; // the viewer is in line with this edge
      outFrom.divideScalar(length);
      const level = outFrom.dot(eyeIn);
      let most = -Infinity;
      let least = Infinity;
      for (const point of block) {
        const out = outFrom.dot(point) - level;
        most = Math.max(most, out);
        least = Math.min(least, out);
      }
      // The block is all on one side: the other side is outside the shape.
      let sign = 0;
      if (most <= slack) sign = 1;
      else if (least >= -slack) sign = -1;
      if (sign === 0) continue;
      sides[sideCount * 4] = outFrom.x * sign;
      sides[sideCount * 4 + 1] = outFrom.y * sign;
      sides[sideCount * 4 + 2] = outFrom.z * sign;
      sides[sideCount * 4 + 3] = level * sign + slack;
      sideCount += 1;
    }
    betweenCount = 0;
    for (let at = 0; at + 5 < blockers.length; at += 6) {
      // A part up in the air does not move a label (see setBlockers()): its underside, the corner of its box that is lowest.
      if (liftedUp && (blockers[liftedUp.x > 0 ? at : at + 3] ?? 0) * liftedUp.x + (blockers[liftedUp.y > 0 ? at + 1 : at + 4] ?? 0) * liftedUp.y + (blockers[liftedUp.z > 0 ? at + 2 : at + 5] ?? 0) * liftedUp.z > liftedAbove) continue;
      if ((blockers[at] ?? 0) > highX || (blockers[at + 3] ?? 0) < lowX) continue;
      if ((blockers[at + 1] ?? 0) > highY || (blockers[at + 4] ?? 0) < lowY) continue;
      if ((blockers[at + 2] ?? 0) > highZ || (blockers[at + 5] ?? 0) < lowZ) continue;
      let outside = false;
      for (let side = 0; side < sideCount * 4 && !outside; side += 4) {
        const x = sides[side] ?? 0;
        const y = sides[side + 1] ?? 0;
        const z = sides[side + 2] ?? 0;
        // The corner of the box that is least far out; if even that one is outside, the whole box is.
        const least = (blockers[x > 0 ? at : at + 3] ?? 0) * x + (blockers[y > 0 ? at + 1 : at + 4] ?? 0) * y + (blockers[z > 0 ? at + 2 : at + 5] ?? 0) * z;
        outside = least > (sides[side + 3] ?? 0);
      }
      if (outside) continue;
      if (betweenCount === between.length) {
        const more = new Int32Array(between.length * 2);
        more.set(between);
        between = more;
      }
      between[betweenCount] = at;
      betweenCount += 1;
    }
  };

  // True when the straight line from (x, y, z) to the viewer passes through one of the boxes
  // picked by pickBetween() (with `solidOnly`: through one of the solid ones).
  const hidden = (x: number, y: number, z: number, solidOnly = false): boolean => {
    spotIn.set(x, y, z);
    if (toBoxes) spotIn.applyMatrix4(toBoxes);
    const sx = spotIn.x;
    const sy = spotIn.y;
    const sz = spotIn.z;
    const dx = eyeIn.x - sx;
    const dy = eyeIn.y - sy;
    const dz = eyeIn.z - sz;
    for (let index = 0; index < betweenCount; index++) {
      const at = between[index] ?? 0;
      if (solidOnly && at >= solidEnd) continue;
      // Where along the line (0 at the spot, 1 at the eye) it is between each pair of the box's faces.
      let enter = 0;
      let leave = 1;
      if (Math.abs(dx) < 1e-9) {
        if (sx < (blockers[at] ?? 0) || sx > (blockers[at + 3] ?? 0)) continue;
      } else {
        const a = ((blockers[at] ?? 0) - sx) / dx;
        const b = ((blockers[at + 3] ?? 0) - sx) / dx;
        enter = Math.max(enter, Math.min(a, b));
        leave = Math.min(leave, Math.max(a, b));
        if (enter > leave) continue;
      }
      if (Math.abs(dy) < 1e-9) {
        if (sy < (blockers[at + 1] ?? 0) || sy > (blockers[at + 4] ?? 0)) continue;
      } else {
        const a = ((blockers[at + 1] ?? 0) - sy) / dy;
        const b = ((blockers[at + 4] ?? 0) - sy) / dy;
        enter = Math.max(enter, Math.min(a, b));
        leave = Math.min(leave, Math.max(a, b));
        if (enter > leave) continue;
      }
      if (Math.abs(dz) < 1e-9) {
        if (sz < (blockers[at + 2] ?? 0) || sz > (blockers[at + 5] ?? 0)) continue;
      } else {
        const a = ((blockers[at + 2] ?? 0) - sz) / dz;
        const b = ((blockers[at + 5] ?? 0) - sz) / dz;
        enter = Math.max(enter, Math.min(a, b));
        leave = Math.min(leave, Math.max(a, b));
        if (enter > leave) continue;
      }
      return true;
    }
    return false;
  };

  // Puts the label `gap` out from its edge of the footprint, facing a camera at `eye`, and says
  // whether its letters are then in plain sight (always "yes" when `tested` is false; with
  // `solidOnly`, whether they are clear of the solid boxes).
  const lieAt = (label: Label, eye: Vector3, gap: number, out: Lie, tested = true, solidOnly = false): boolean => {
    out.spot.copy(label.anchor).addScaledVector(label.outward, out.width * 0.5 + gap);
    // Each label faces the camera from where the label is, so its words sit square to the viewer.
    out.turnAngle = Math.atan2(eye.x - out.spot.x, eye.z - out.spot.z); // the plate's bottom edge faces the viewer
    if (!tested) return true;
    // On the floor: towards the viewer, and to the viewer's right.
    nearSide.set(Math.sin(out.turnAngle), 0, Math.cos(out.turnAngle));
    sideways.set(Math.cos(out.turnAngle), 0, -Math.sin(out.turnAngle));
    for (const [across, up] of LETTERS) {
      const back = out.height / 2 - up * out.height * Math.cos(out.tip);
      const x = out.spot.x + sideways.x * across * out.width + nearSide.x * back;
      const y = out.spot.y + up * out.height * Math.sin(out.tip) + out.height * 0.02;
      const z = out.spot.z + sideways.z * across * out.width + nearSide.z * back;
      if (hidden(x, y, z, solidOnly)) return false;
    }
    return true;
  };

  // Works out where one label lies for a camera at `eye`. Plain arithmetic, nothing is moved. The
  // answer is kept: asked again for the same camera before anything has moved (the camera asks
  // while it fits the model, then the frame asks again to draw the label), it is simply handed back.
  const lieFor = (label: Label, eye: Vector3, fovDeg: number, viewHeightPx: number): Lie => {
    const kept = label.kept;
    if (kept.stamp === stamp && kept.fovDeg === fovDeg && kept.viewHeightPx === viewHeightPx && kept.eye.distanceToSquared(eye) <= SAME_EYE * SAME_EYE * (1 + eye.lengthSq())) return kept.lie;
    kept.stamp = stamp;
    kept.fovDeg = fovDeg;
    kept.viewHeightPx = viewHeightPx;
    kept.eye.copy(eye);
    const out = kept.lie;
    const pxToWorld = (2 * Math.tan((fovDeg * Math.PI) / 360)) / viewHeightPx;
    // Where on its edge the label lies: the middle; in a narrow area the word on the viewer's side slides towards the viewer's corner.
    label.anchor.copy(label.edge);
    if (narrow > 0 && halfAcross > 0) {
      toCamera.copy(eye).sub(label.edge);
      const level = Math.hypot(toCamera.x, toCamera.z);
      if (level > 1e-6) {
        const nearSideOf = Math.min(1, Math.max(0, (toCamera.x * label.outward.x + toCamera.z * label.outward.z) / level / SLIDE_NEAR));
        const round = Math.min(1, Math.max(-1, (toCamera.x * acrossAxis.x + toCamera.z * acrossAxis.z) / level / SLIDE_SIDE));
        label.anchor.addScaledVector(acrossAxis, narrow * nearSideOf * round * halfAcross * SLIDE_MOST);
      }
    }
    toCamera.copy(eye).sub(label.anchor);
    const flat = Math.hypot(toCamera.x, toCamera.z);
    const heightDeg = (Math.atan2(toCamera.y, flat) * 180) / Math.PI;
    // 1 when the viewer is straight across the model from this label, so the model stands in front of it.
    const across = flat > 1e-6 ? -(toCamera.x * label.outward.x + toCamera.z * label.outward.z) / flat : 0;
    out.through = 1 - MathUtils.smoothstep(across, HEAD_ON_FROM, HEAD_ON_TO);
    // Same height on screen wherever the camera is: world size grows with distance.
    out.height = heightPx * pxToWorld * Math.max(toCamera.length(), 1e-3);
    out.width = out.height * label.aspect;
    out.tip = (Math.min(90, Math.max(0, TIP_BELOW_DEG - heightDeg)) * Math.PI) / 180;
    // As close as it can lie: far enough out that it can turn all the way round without touching the model.
    const nearest = out.width * GAP;
    const furthest = nearest + placedSize * PUSH_LIMIT;
    pickBetween(label, eye, out, nearest, furthest);
    out.clear = true;
    if (lieAt(label, eye, nearest, out)) return out;
    // Something is in the way. If the limit is far enough, find the nearest spot in plain sight
    // between here and there by halving; if not, wait at the limit.
    let low = nearest;
    let high = furthest;
    if (lieAt(label, eye, high, out)) {
      for (let step = 0; step < PUSH_STEPS; step++) {
        const tried = (low + high) / 2;
        if (lieAt(label, eye, tried, out)) high = tried;
        else low = tried;
      }
      high += out.width * PUSH_AIR;
    } else out.clear = lieAt(label, eye, high, out, true, true); // at the limit: behind something solid, or only behind room that is swept?
    lieAt(label, eye, high, out, false);
    return out;
  };

  // The four corners of a label's plate where it lies: calls `add` with each. The point is reused.
  const cornersOf = ({ spot, turnAngle, tip, height, width }: Lie, add: (point: Vector3) => void) => {
    // On the floor: towards the viewer, and to the viewer's right.
    nearSide.set(Math.sin(turnAngle), 0, Math.cos(turnAngle));
    sideways.set(Math.cos(turnAngle), 0, -Math.sin(turnAngle));
    for (const [x, y] of PATCH) {
      corner.copy(spot).addScaledVector(sideways, (x * width) / 2);
      // The near edge lies on the floor half a label's height towards the viewer; the far edge is one height further back, lifted by the tip.
      if (y < 0) corner.addScaledVector(nearSide, height / 2);
      else {
        corner.addScaledVector(nearSide, height / 2 - height * Math.cos(tip));
        corner.y += height * Math.sin(tip);
      }
      add(corner);
    }
  };

  return {
    object3d: root,

    place(bounds, axes, floorY) {
      if (bounds.isEmpty()) {
        root.visible = false;
        return;
      }
      bounds.getCenter(middle);
      bounds.getSize(size);
      // How far the footprint reaches from its middle towards the front.
      const reach = (Math.abs(axes.front.x) * size.x + Math.abs(axes.front.z) * size.z) / 2;
      placedSize = Math.hypot(size.x, size.z);
      acrossAxis.copy(axes.right);
      halfAcross = (Math.abs(axes.right.x) * size.x + Math.abs(axes.right.z) * size.z) / 2;
      front.outward.copy(axes.front);
      rear.outward.copy(axes.front).negate();
      for (const label of labels) label.edge.set(middle.x, floorY, middle.z).addScaledVector(label.outward, reach);
      root.visible = true;
      stamp += 1; // the labels or the parts moved
    },

    setBlockers(boxes, into, lifted, solid) {
      blockers = boxes;
      solidEnd = solid === undefined ? Infinity : solid * 6;
      toBoxes = into ?? null;
      liftedUp = lifted ? lifted.up.clone() : null;
      liftedAbove = lifted ? lifted.above : Infinity;
      stamp += 1;
    },

    face(camera, viewHeightPx, { holdingPart = false, inView, hideBehind = false, nowMs = 0, fadeMs = 0 } = {}) {
      if (!root.visible || viewHeightPx <= 0) return false;
      const strength = style.seenThrough ?? SEEN_THROUGH;
      // How far a word can fade in this frame; all the way when there is no fade or no frame came before.
      const step = fadeMs > 0 && facedAt >= 0 ? Math.min(Math.max(nowMs - facedAt, 0), 64) / fadeMs : 1;
      facedAt = nowMs;
      let fading = false;
      for (const label of labels) {
        const lie = lieFor(label, camera.position, camera.fov, viewHeightPx);
        const { spot, turnAngle, tip, height, through } = lie;
        // A word is shown whole or not at all.
        let whole = !holdingPart && !(hideBehind && !lie.clear);
        if (whole && inView) {
          cornersOf(lie, (point) => {
            if (whole && !inView(point)) whole = false;
          });
        }
        const goal = whole ? 1 : 0;
        if (label.shown !== goal) label.shown = goal > label.shown ? Math.min(goal, label.shown + step) : Math.max(goal, label.shown - step);
        if (label.shown !== goal) fading = true;
        label.plate.material.opacity = label.shown;
        label.plate.visible = label.shown > 0.01;
        const faint = strength * through * label.shown;
        label.through.material.opacity = faint;
        label.through.visible = faint > 0.01;
        label.turn.position.copy(spot);
        label.turn.position.y += height * 0.004; // a hair above the floor
        // Lying flat, a word reads away from whoever looks at it from its own side. Seen from
        // above with the camera on the far side of it (the word in front of the model, in the view
        // from straight above), that is upside down on the picture: then it is turned half a turn
        // on the spot. Flat, its plate covers the same patch of floor either way.
        label.turned = tip === 0 && readsUpsideDown(camera, turnAngle);
        label.turn.rotation.set(0, turnAngle + (label.turned ? Math.PI : 0), 0);
        label.turn.scale.setScalar(height);
        // Flat on the floor reading away from the viewer; tipped up on its near edge when the view is low.
        label.hinge.rotation.set(-Math.PI / 2 + tip, 0, 0);
      }
      return fading;
    },

    cornersFor(eye, fovDeg, viewHeightPx, add) {
      if (!root.visible || viewHeightPx <= 0) return;
      for (const label of labels) cornersOf(lieFor(label, eye, fovDeg, viewHeightPx), add);
    },

    words: () => labels.map((label) => ({ name: label.plate.name, shown: root.visible && label.shown > 0.5, faint: root.visible && label.through.visible, turned: label.turned })),

    setStyle(next) {
      style = next;
      for (const label of labels) {
        const { texture, aspect } = drawLabel(label.plate.name, next);
        label.plate.material.map?.dispose();
        label.plate.material.map = texture;
        label.through.material.map = texture;
        // The lettering may be wider or narrower than before, and the plate with it.
        label.plate.geometry.dispose();
        const geometry = new PlaneGeometry(aspect, 1).translate(0, 0.5, 0);
        label.plate.geometry = geometry;
        label.through.geometry = geometry;
        label.aspect = aspect;
      }
      stamp += 1; // the plates changed size
    },

    setHeightPx(px) {
      const next = Number.isFinite(px) && px > 0 ? px : LABEL_PX;
      if (next === heightPx) return;
      heightPx = next;
      stamp += 1; // the plates changed size
    },

    setNarrow(share) {
      const next = Number.isFinite(share) ? Math.min(1, Math.max(0, share)) : 0;
      if (next === narrow) return;
      narrow = next;
      stamp += 1; // the labels lie elsewhere
    },

    include(box) {
      if (!root.visible) return box;
      // A square of floor at each end, as far out as a label ever goes.
      const half = (placedSize * FRAMING_SHARE) / 2;
      for (const label of labels) {
        for (const out of [half * 2 * (0.5 + GAP), half * 2 * (0.5 + GAP) + placedSize * PUSH_LIMIT]) {
          corner.copy(label.edge).addScaledVector(label.outward, out);
          for (const [x, z] of PATCH) box.expandByPoint(toCamera.set(corner.x + x * half, corner.y, corner.z + z * half));
        }
      }
      return box;
    },

    dispose() {
      for (const label of labels) {
        label.plate.geometry.dispose();
        label.plate.material.map?.dispose();
        label.plate.material.dispose();
        label.through.material.dispose();
      }
      root.clear();
      root.removeFromParent();
    },
  };
}
