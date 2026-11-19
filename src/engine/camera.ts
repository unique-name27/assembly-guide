/**
 * The camera rig: orbit controls with damping, fit-to-bounds framing, an eased fly-to, and the
 * named view presets and small "nudges" (turn, tilt, zoom) for buttons and keys. It keeps the model
 * clear of the page's panels by shifting the picture into the free part of the canvas (the "insets").
 */
import { Box3, MathUtils, MOUSE, Spherical, TOUCH, Vector3, type PerspectiveCamera } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { addToLimits, angledView, distanceForSpan, fitDistanceFor, fitEdges, fitFromLimits, selectionDistance, spanLimit, spanTarget } from './framing';
import type { ViewAxes } from './space';
import { onMotionChange, reducedMotion } from './motion';
import type { Stage } from './stage';

export const VIEW_NAMES = ['front', 'rear', 'left', 'right', 'top', 'three-quarter'] as const;
export type ViewName = (typeof VIEW_NAMES)[number];

/** Canvas edges covered by page furniture, in CSS pixels. */
export interface Insets {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface FrameOptions {
  /** Direction from the subject towards the camera. Defaults to the current one. */
  direction?: Vector3;
  /** Flight time; 0 jumps. */
  ms?: number;
  /** Never frame tighter than this size, so a tiny part keeps some context around it. */
  minSize?: number;
  /**
   * ...unless the box would then be drawn smaller than this many CSS pixels across. Then the
   * camera moves in until it is that big, but no closer than `roomSize` allows.
   */
  minSpanPx?: number;
  /** The closest framing allowed when `minSpanPx` moves the camera in: room for a box of this size. */
  roomSize?: number;
  /**
   * The subject is drawn no bigger across than this share of the short side of the free area (see
   * spanLimit() in framing.ts); the camera backs off until it is, but never further than the
   * framing of a box of `maxSize`. Needs `measure`.
   */
  maxSpanShare?: number;
  maxSize?: number;
  /**
   * For `minSpanPx`: how big the subject really is across the screen, in model units, given the
   * camera's right and up directions. Without it the box's corner-to-corner length is used, which
   * overstates a small round part by about half.
   */
  measure?: (right: Vector3, up: Vector3) => number;
  /** Stand this many times further back than the framing asks for (1.4: everything is drawn 1/1.4 as big). Left out: 1. */
  backOff?: number;
  /** A name for what is being framed ("model", "part"), so the caller can ask later what the camera is holding on. */
  subject?: string;
  /**
   * The named view this framing came from. Its direction is worked out again when the panels
   * settle into place just after a guide opens (the angled view depends on the shape of the free area).
   */
  view?: ViewName;
}

/** Where a framing puts the camera once any move has finished. */
export interface Framing {
  target: Vector3;
  position: Vector3;
}

/** One press of a camera button or key. Each field counts steps and may be negative. */
export interface ViewNudge {
  /** Walk round the model: +1 one step to the viewer's right, -1 to the left. */
  turn?: number;
  /** +1 one step higher (see more of the top), -1 lower. */
  tilt?: number;
  /** +1 one step closer, -1 further away. */
  zoom?: number;
}

/** Where the camera is, in everyday terms. */
export interface Viewpoint {
  /** Angle round the model in degrees; rises as the camera moves to the viewer's right. */
  turnDeg: number;
  /** Height angle in degrees: 0 level with the model, 90 straight above. */
  tiltDeg: number;
  /** Distance from the point the camera looks at, in millimetres. */
  distance: number;
}

export interface CameraRig {
  readonly controls: OrbitControls;
  /** Tells the rig what it is looking at: sets distance limits, clip planes and the preset directions. */
  setModel(bounds: Box3, axes: ViewAxes): void;
  /**
   * Tells the rig how far the model reaches now that parts have moved: the far clip plane and the
   * furthest zoom follow, and the view presets frame this box.
   */
  setBounds(bounds: Box3): void;
  /**
   * Gives the rig a way to ask how far the model reaches, so that every part is in view when the
   * whole model is framed. `reach` is called with four directions on screen axes (twelve numbers)
   * and writes into `out`, for each, the largest value of (point . direction) over every corner of
   * every part where it is now; it returns false when there are no parts (the rig then frames the
   * corners of the box it was given). Asking costs one cheap pass over the parts and is done once
   * per framing, however many times the fit is then worked out again for the words on the floor.
   */
  setModelReach(reach: ((directions: ArrayLike<number>, out: number[]) => boolean) | null): void;
  /**
   * Gives the rig a way to ask for more points that must be in view with the whole model, and
   * that depend on where the camera is (the FRONT and REAR words on the floor: they keep their
   * size on screen and lie on the viewer's side). `extras` is called with a camera position and
   * hands each point to `add`; the point may be reused, the rig copies it.
   */
  setModelExtras(extras: ((eye: Vector3, add: (point: Vector3) => void) => void) | null): void;
  /**
   * Sets the covered canvas edges. The picture glides over in `ms` (0 jumps). `lastingArea` is the
   * size of the area the always-there panels leave free; the angled view is chosen for its shape
   * (and for the shape of the area inside the insets when it is not given; null forgets the one
   * given before).
   */
  setInsets(insets: Insets, ms?: number, lastingArea?: { width: number; height: number } | null): void;
  insets(): Insets;
  /** Frames a box and remembers it. Returns where the camera ends up, or null for an empty box. */
  frameBox(box: Box3, options?: FrameOptions): Framing | null;
  /** Where frameBox() would put the camera for the same box and options, without moving anything. */
  planBox(box: Box3, options?: FrameOptions): Framing | null;
  /**
   * A camera standing where a framing would put the real one, with the picture pushed aside as it
   * will be once any glide has ended: for asking what would be in view from there. It is one
   * object, used again by the next call: use it at once. Null while the canvas has no size.
   */
  lensAt(framing: Framing): PerspectiveCamera | null;
  /**
   * While the last framing still stands (the person has not moved the camera since), frames the
   * same subject again at its new place, at once and with the same options. Does nothing otherwise.
   */
  follow(box: Box3): void;
  /** The `subject` of the framing that still stands, or null once the person has moved the camera. */
  framedSubject(): string | null;
  /** The named view of the framing that still stands, or null when it has none or the person has moved the camera. */
  framedView(): ViewName | null;
  /**
   * The direction a named view is seen from once the model stands `apart` open (0 to 1), whatever
   * it stands at now: where the angled view is GOING while a blow-up still plays (see setApart).
   */
  directionWhen(name: ViewName, apart: number): Vector3;
  setView(name: ViewName, ms?: number): void;
  /**
   * Frames the whole model from any angle: `turnDeg` round from straight in front (towards the
   * viewer's right), `tiltDeg` above the floor.
   */
  lookFrom(turnDeg: number, tiltDeg: number, ms?: number): void;
  /**
   * Tells the rig how far open the model stands (0 to 1: the share of the height it gains when
   * blown apart that it has gained so far). The angled view depends on it (see angledView() in
   * framing.ts); while the camera is holding that view, follow() swings it along.
   */
  setApart(amount: number): void;
  /** Eases the camera to a new target and position; jumps when the person asked for reduced motion. */
  flyTo(target: Vector3, position: Vector3, ms: number): void;
  /** True while the camera is on its way somewhere by itself (a framing, a named view, a nudge). */
  flying(): boolean;
  /** Turns, tilts or zooms by whole steps. Presses made during a move add up. */
  nudge(move: ViewNudge): void;
  /** Where the camera is right now. */
  viewpoint(): Viewpoint;
  dispose(): void;
}

const FLY_MS = 650;
/**
 * A move that also zooms a long way (from the whole machine in to one screw) takes longer, so the
 * eye can follow where on the machine it is heading: this much longer for each doubling or halving
 * of the distance, up to three of them.
 */
const FLY_ZOOM_EXTRA = 0.25;
const NUDGE_MS = 180;
/** How long the picture takes to glide aside when a panel opens or closes. */
export const INSET_MS = 320;
/** One press of a turn or tilt control. */
export const TURN_STEP = Math.PI / 12; // 15 degrees
/** One press of a zoom control changes the distance by this factor. */
export const ZOOM_STEP = 1.25;
/** Tilt stops just short of straight up and straight down, where "left" and "right" stop meaning anything. */
const TILT_LIMIT = 0.02;
/** Share of the free area left empty on every side when framing. */
const FRAME_MARGIN = 0.04;
/** The most times the room for the floor words is worked out again for the camera position just found; it usually settles after one. */
const EXTRA_PASSES = 3;
/** The `subject` of a framing of the whole model. */
const MODEL = 'model';

/** Whether motion is reduced: the system setting or the page's own (see motion.ts, the one place that decides). */
export const prefersReducedMotion = reducedMotion;

const easeInOut = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

interface Flight {
  startMs: number;
  ms: number;
  fromTarget: Vector3;
  toTarget: Vector3;
  from: Spherical;
  to: Spherical;
}

export function createCameraRig(stage: Stage): CameraRig {
  const camera = stage.camera;
  const controls = new OrbitControls(camera, stage.canvas);
  controls.dampingFactor = 0.12;
  controls.mouseButtons = { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN };
  // One finger turns the model; two fingers pinch to zoom and drag to pan.
  controls.touches = { ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN };

  // Glide after a drag is motion the person did not directly make, so it is off under reduced motion.
  const applyMotionPreference = () => {
    controls.enableDamping = !prefersReducedMotion();
  };
  applyMotionPreference();
  const stopMotionListener = onMotionChange(applyMotionPreference);

  const modelBounds = new Box3();
  let modelReach: ((directions: ArrayLike<number>, out: number[]) => boolean) | null = null;
  let modelExtras: ((eye: Vector3, add: (point: Vector3) => void) => void) | null = null;
  /** The extra points for the camera position being tried; vectors are kept and reused. */
  const extraPoints: Vector3[] = [];
  let extraCount = 0;
  const addExtra = (point: Vector3) => {
    (extraPoints[extraCount] ??= new Vector3()).copy(point);
    extraCount += 1;
  };
  let axes: ViewAxes = { front: new Vector3(0, 0, 1), right: new Vector3(1, 0, 0), up: new Vector3(0, 1, 0) };
  let insets: Insets = { left: 0, top: 0, right: 0, bottom: 0 };
  /** The area the always-there panels leave free, when the page has said. */
  let lastingArea: { width: number; height: number } | null = null;
  let flight: Flight | null = null;
  let hasModel = false;
  /** How far the model is blown apart, 0 to 1. */
  let apart = 0;
  /** Distance limits that belong to the assembled model, however far its parts are blown apart. */
  let closeRadius = 1;
  // How far the picture is pushed aside right now so its middle sits in the free area, and the
  // glide towards a new push when the covered edges change.
  const shift = { x: 0, y: 0 };
  let shiftMove: { startMs: number; ms: number; fromX: number; fromY: number; toX: number; toY: number } | null = null;
  // The last framing asked for, kept until the person moves the camera themselves. While it
  // stands, a change of window size or panel layout frames the same thing again.
  let framed: { box: Box3; options: FrameOptions & { direction: Vector3 } } | null = null;

  // True from the moment the person presses on the view (or turns the wheel) until they let go.
  let pressHeld = false;
  const onControlsChange = () => {
    // The view moved while the person had hold of it: it is theirs now, not one we framed.
    if (pressHeld) framed = null;
    stage.invalidate();
  };
  const onControlsStart = () => {
    // The person took hold of the view: stop flying. A press that stopped a move part-way leaves
    // the view somewhere we did not frame. Otherwise the framing stands until the view really
    // moves: a press that turns out to be a click (on a part, or on empty space to clear the
    // selection) moves nothing.
    if (flight) framed = null;
    flight = null;
    pressHeld = true;
  };
  const onControlsEnd = () => {
    pressHeld = false;
  };
  controls.addEventListener('change', onControlsChange);
  controls.addEventListener('start', onControlsStart);
  controls.addEventListener('end', onControlsEnd);

  const offset = new Vector3();
  const spherical = new Spherical();

  // Moves along an arc around the target rather than a straight line, so going from front to
  // rear swings round the model instead of flying through it.
  const applyFlight = (active: Flight, t: number) => {
    const eased = easeInOut(t);
    controls.target.lerpVectors(active.fromTarget, active.toTarget, eased);
    spherical.radius = MathUtils.lerp(active.from.radius, active.to.radius, eased);
    spherical.phi = MathUtils.lerp(active.from.phi, active.to.phi, eased);
    spherical.theta = MathUtils.lerp(active.from.theta, active.to.theta, eased);
    camera.position.setFromSpherical(spherical).add(controls.target);
  };

  // Shifts the picture so the orbit target sits in the middle of the free area, not under a panel.
  const applyShift = () => {
    const { width, height } = stage.size();
    if (width === 0 || height === 0 || (shift.x === 0 && shift.y === 0)) camera.clearViewOffset();
    else camera.setViewOffset(width, height, -shift.x, -shift.y, width, height);
  };
  const wantedShift = () => ({ x: (insets.left - insets.right) / 2, y: (insets.top - insets.bottom) / 2 });

  // Runs once per frame. Damping keeps asking for frames until the glide has settled, then stops.
  const removeTicker = stage.addTicker((now) => {
    if (flight) {
      const t = MathUtils.clamp((now - flight.startMs) / flight.ms, 0, 1);
      applyFlight(flight, t);
      if (t >= 1) flight = null;
    }
    if (shiftMove) {
      const t = MathUtils.clamp((now - shiftMove.startMs) / shiftMove.ms, 0, 1);
      const eased = easeInOut(t);
      shift.x = MathUtils.lerp(shiftMove.fromX, shiftMove.toX, eased);
      shift.y = MathUtils.lerp(shiftMove.fromY, shiftMove.toY, eased);
      applyShift();
      if (t >= 1) shiftMove = null;
    }
    const moved = controls.update();
    return moved || flight !== null || shiftMove !== null;
  });

  // A new canvas size: the push is in pixels of the new size, and what was framed is framed again
  // (at once; a move that is under way keeps its timing and only changes where it is heading).
  const removeResize = stage.onResize(() => {
    applyShift();
    if (framed) follow(framed.box);
    stage.invalidate();
  });

  // Points the camera at `target` from `direction`: sets `probeRight` and `probeUp` (the camera's
  // own right and up, which depend on the direction alone) and gives the lens and the window that
  // things have to fit in. Null when the canvas has no size yet.
  const probe = camera.clone() as PerspectiveCamera;
  let seen = new Float64Array(8 * 3);
  const probeRight = new Vector3();
  const probeUp = new Vector3();
  const aim = (target: Vector3, direction: Vector3, size: number) => {
    const { width, height } = stage.size();
    if (width === 0 || height === 0) return null;
    let minX = -1 + (2 * insets.left) / width;
    let maxX = 1 - (2 * insets.right) / width;
    let minY = -1 + (2 * insets.bottom) / height;
    let maxY = 1 - (2 * insets.top) / height;
    const padX = (maxX - minX) * FRAME_MARGIN;
    const padY = (maxY - minY) * FRAME_MARGIN;
    minX += padX;
    maxX -= padX;
    minY += padY;
    maxY -= padY;
    probe.copy(camera);
    // Fit for where the picture will be once any glide has finished, not for where it is mid-glide.
    const push = wantedShift();
    if (push.x === 0 && push.y === 0) probe.clearViewOffset();
    else probe.setViewOffset(width, height, -push.x, -push.y, width, height);
    probe.updateProjectionMatrix();
    // The camera's own right and up when it looks at the target from that direction.
    probe.position.copy(target).addScaledVector(direction, Math.max(size, 1));
    probe.lookAt(target);
    probe.updateMatrixWorld();
    const axes = probe.matrixWorld.elements;
    probeRight.set(axes[0] ?? 0, axes[1] ?? 0, axes[2] ?? 0);
    probeUp.set(axes[4] ?? 0, axes[5] ?? 0, axes[6] ?? 0);
    const lens = probe.projectionMatrix.elements;
    return { lens: { scaleX: lens[0] ?? 1, scaleY: lens[5] ?? 1, shiftX: lens[8] ?? 0, shiftY: lens[9] ?? 0 }, window: { minX, maxX, minY, maxY } };
  };

  // Smallest distance along `direction` from which every point lands inside the free area.
  const fitDistance = (target: Vector3, direction: Vector3, points: readonly Vector3[], size: number): number => {
    const view = aim(target, direction, size);
    // Every point as the camera sees it from the target: to its right, upwards, and towards it.
    if (seen.length < points.length * 3) seen = new Float64Array(points.length * 3 * 2);
    points.forEach((point, index) => {
      const x = point.x - target.x;
      const y = point.y - target.y;
      const z = point.z - target.z;
      seen[index * 3] = x * probeRight.x + y * probeRight.y + z * probeRight.z;
      seen[index * 3 + 1] = x * probeUp.x + y * probeUp.y + z * probeUp.z;
      seen[index * 3 + 2] = x * direction.x + y * direction.y + z * direction.z;
    });
    const need = view ? fitDistanceFor(seen, points.length, view.lens, view.window) : null;
    // No free area to speak of: stand well back rather than guess.
    if (need === null) return size * 2;
    return MathUtils.clamp(need, size * 0.05, size * 60);
  };

  // The tightest view of the whole model from `direction`: the smallest distance, with the point
  // the camera looks at slid (into `target`) so that the model sits in the middle of the free
  // area.
  //
  // The parts are asked once how far they reach towards each edge of the window (four directions
  // that depend only on the viewing direction and the window, not on where the camera slides to),
  // so this costs one cheap pass over the parts however many there are. The floor words take part
  // too: their room depends on where the camera ends up, so it is worked out for the camera
  // position just found and the fit done again, until the camera stops moving (it does at once
  // when the words are not what limits the fit, and within a few rounds when they are).
  const eye = new Vector3();
  const reachDirections = new Float64Array(12);
  const reached: number[] = [0, 0, 0, 0];
  const reachDirection = new Vector3();
  const fitWhole = (target: Vector3, direction: Vector3, size: number): number | null => {
    if (!modelReach) return null;
    const view = aim(target, direction, size);
    const edges = view ? fitEdges(view.lens, view.window) : null;
    // No free area to speak of: stand well back rather than guess.
    if (!edges) return size * 2;
    // Towards the right-hand edge, the left-hand one, the top and the bottom (see fitCentredFor).
    reachDirection.copy(probeRight).addScaledVector(direction, edges.right).toArray(reachDirections, 0);
    reachDirection.copy(probeRight).negate().addScaledVector(direction, edges.left).toArray(reachDirections, 3);
    reachDirection.copy(probeUp).addScaledVector(direction, edges.top).toArray(reachDirections, 6);
    reachDirection.copy(probeUp).negate().addScaledVector(direction, edges.bottom).toArray(reachDirections, 9);
    if (!modelReach(reachDirections, reached)) return null; // no parts: the caller fits the box instead
    const settled = size * 1e-9;
    let distance = size * 2;
    extraCount = 0;
    for (let pass = 0; ; pass++) {
      // The parts' reach, measured from the point the camera looks at now.
      const from = (at: number): number => (reached[at] ?? 0) - (target.x * (reachDirections[at * 3] ?? 0) + target.y * (reachDirections[at * 3 + 1] ?? 0) + target.z * (reachDirections[at * 3 + 2] ?? 0));
      const limits = { lowAcross: from(0), highAcross: -from(1), lowUpward: from(2), highUpward: -from(3) };
      for (let index = 0; index < extraCount; index++) {
        const point = extraPoints[index];
        if (!point) continue;
        const x = point.x - target.x;
        const y = point.y - target.y;
        const z = point.z - target.z;
        addToLimits(limits, edges, x * probeRight.x + y * probeRight.y + z * probeRight.z, x * probeUp.x + y * probeUp.y + z * probeUp.z, x * direction.x + y * direction.y + z * direction.z);
      }
      const fit = fitFromLimits(limits, edges);
      const next = MathUtils.clamp(fit.distance, size * 0.05, size * 60);
      const still = pass > 0 && Math.abs(next - distance) <= settled && Math.abs(fit.across) <= settled && Math.abs(fit.upward) <= settled;
      distance = next;
      target.addScaledVector(probeRight, fit.across).addScaledVector(probeUp, fit.upward);
      if (!modelExtras || still || pass >= EXTRA_PASSES) break;
      extraCount = 0;
      modelExtras(eye.copy(target).addScaledVector(direction, distance), addExtra);
    }
    return distance;
  };

  const sphericalOf = (position: Vector3, target: Vector3): Spherical => new Spherical().setFromVector3(offset.copy(position).sub(target));

  // Starts a move to a target and a camera position given as angles and distance around it.
  const flyToSpherical = (target: Vector3, to: Spherical, ms: number) => {
    const from = sphericalOf(camera.position, controls.target);
    // Go round the short way.
    to.theta = from.theta + MathUtils.euclideanModulo(to.theta - from.theta + Math.PI, Math.PI * 2) - Math.PI;
    const next: Flight = { startMs: performance.now(), ms, fromTarget: controls.target.clone(), toTarget: target.clone(), from, to };
    if (ms <= 0 || prefersReducedMotion()) {
      flight = null;
      applyFlight(next, 1);
      controls.update();
    } else {
      flight = next;
    }
    stage.invalidate();
  };

  const flyTo = (target: Vector3, position: Vector3, ms: number) => flyToSpherical(target, sphericalOf(position, target), ms);

  const nudge = ({ turn = 0, tilt = 0, zoom = 0 }: ViewNudge) => {
    // Start from where a move in progress is heading, so quick presses add up instead of being lost.
    const target = flight ? flight.toTarget : controls.target;
    const to = flight ? flight.to.clone() : sphericalOf(camera.position, controls.target);
    to.theta += turn * TURN_STEP;
    to.phi = MathUtils.clamp(to.phi - tilt * TURN_STEP, Math.max(controls.minPolarAngle, TILT_LIMIT), Math.min(controls.maxPolarAngle, Math.PI - TILT_LIMIT));
    to.radius = MathUtils.clamp(to.radius * Math.pow(ZOOM_STEP, -zoom), controls.minDistance, controls.maxDistance);
    framed = null; // the person chose this view; a change of window size must not undo it
    flyToSpherical(target.clone(), to, NUDGE_MS);
  };

  const corners = Array.from({ length: 8 }, () => new Vector3());
  const boxCentre = new Vector3();
  const boxSize = new Vector3();
  const screenRight = new Vector3();
  const screenUp = new Vector3();
  const WORLD_UP = new Vector3(0, 1, 0);
  // Works out where the camera has to be to frame a box: the point to look at, the direction to
  // look from and the distance.
  const solve = (box: Box3, options: FrameOptions): { target: Vector3; direction: Vector3; distance: number } => {
    box.getCenter(boxCentre);
    box.getSize(boxSize);
    const size = Math.max(boxSize.length(), 1e-3);
    // While a move is under way, "the current direction" is the one that move is heading for.
    const direction = options.direction?.clone().normalize() ?? (flight ? new Vector3().setFromSpherical(flight.to).normalize() : offset.copy(camera.position).sub(controls.target).normalize().clone());
    // Distance from which the box, grown evenly about its centre to at least `growTo`, fits the free area.
    const fit = (growTo: number): number => {
      const grow = Math.max(1, growTo / size) / 2;
      corners.forEach((corner, i) => {
        corner.set(i & 1 ? grow : -grow, i & 2 ? grow : -grow, i & 4 ? grow : -grow).multiply(boxSize).add(boxCentre);
      });
      return fitDistance(boxCentre, direction, corners, size * grow * 2);
    };
    // The whole model is fitted on its parts' own corners: once it is blown apart, the one box
    // round everything is mostly empty air, and fitting that would leave the model small.
    // It is also slid sideways and up or down until it sits in the middle of the free area.
    const whole = options.subject === MODEL && !options.minSize ? fitWhole(boxCentre, direction, size) : null;
    let distance = whole ?? fit(options.minSize ?? 0);
    if (options.minSpanPx) {
      const { width, height } = stage.size();
      const wanted = spanTarget(options.minSpanPx, width - insets.left - insets.right, height - insets.top - insets.bottom);
      let measured = size;
      if (options.measure) {
        // The camera's own right and up for this viewing direction.
        screenRight.crossVectors(WORLD_UP, direction);
        if (screenRight.lengthSq() < 1e-8) screenRight.set(1, 0, 0);
        screenRight.normalize();
        screenUp.crossVectors(direction, screenRight).normalize();
        const real = options.measure(screenRight, screenUp);
        if (real > 0) measured = real;
      }
      distance = selectionDistance(fit(options.roomSize ?? 0), distance, distanceForSpan(measured, wanted, camera.fov, height));
      if (options.maxSpanShare && options.measure) {
        // Not so close that the subject fills the view: back off until it is no wider than its share.
        const most = spanLimit(width - insets.left - insets.right, height - insets.top - insets.bottom, options.maxSpanShare);
        const back = distanceForSpan(measured, most, camera.fov, height);
        if (Number.isFinite(back) && back > distance) distance = Math.max(distance, Math.min(back, options.maxSize ? fit(options.maxSize) : back));
      }
    }
    if (options.backOff && options.backOff > 0) distance *= options.backOff;
    distance = MathUtils.clamp(distance, controls.minDistance, controls.maxDistance);
    return { target: boxCentre.clone(), direction, distance };
  };

  function frameBox(box: Box3, options: FrameOptions = {}): Framing | null {
    if (box.isEmpty()) return null;
    const { target, direction, distance } = solve(box, options);
    const position = target.clone().addScaledVector(direction, distance);
    const from = Math.max(camera.position.distanceTo(controls.target), 1e-6);
    const doublings = Math.min(3, Math.abs(Math.log2(Math.max(distance, 1e-6) / from)));
    flyTo(target, position, options.ms ?? FLY_MS * (1 + FLY_ZOOM_EXTRA * doublings));
    framed = { box: box.clone(), options: { ...options, direction } };
    return { target, position };
  }

  const planBox = (box: Box3, options: FrameOptions = {}): Framing | null => {
    if (box.isEmpty()) return null;
    const { target, direction, distance } = solve(box, options);
    return { target, position: target.clone().addScaledVector(direction, distance) };
  };

  const follow = (box: Box3) => {
    if (!framed || box.isEmpty()) return;
    framed.box.copy(box);
    // The angled view is not one direction: it swings round as the model is blown apart.
    if (framed.options.view === 'three-quarter') framed.options.direction.copy(viewDirection('three-quarter'));
    const { target, direction, distance } = solve(box, framed.options);
    if (flight) {
      // A move is under way: change where it is heading, keep its timing.
      flight.toTarget.copy(target);
      const to = sphericalOf(offset.copy(target).addScaledVector(direction, distance), target);
      flight.to.radius = distance;
      flight.to.phi = to.phi;
      flight.to.theta = flight.from.theta + MathUtils.euclideanModulo(to.theta - flight.from.theta + Math.PI, Math.PI * 2) - Math.PI;
    } else {
      const kept = framed;
      flyTo(target, target.clone().addScaledVector(direction, distance), 0);
      framed = kept;
    }
    stage.invalidate();
  };

  // The direction from the model towards a camera that is `turn` degrees round from straight in front and `tilt` degrees up.
  const directionAt = (turn: number, tilt: number): Vector3 => {
    const { front, right, up } = axes;
    const round = MathUtils.degToRad(turn);
    const high = MathUtils.degToRad(tilt);
    return front
      .clone()
      .multiplyScalar(Math.cos(round) * Math.cos(high))
      .addScaledVector(right, Math.sin(round) * Math.cos(high))
      .addScaledVector(up, Math.sin(high))
      .normalize();
  };

  const viewDirection = (name: ViewName): Vector3 => {
    const { front, right, up } = axes;
    switch (name) {
      case 'front':
        return front.clone();
      case 'rear':
        return front.clone().negate();
      case 'right':
        return right.clone();
      case 'left':
        return right.clone().negate();
      case 'top':
        // A hair towards the front, so the front edge ends up at the bottom of the screen.
        return up.clone().addScaledVector(front, 0.002).normalize();
      case 'three-quarter': {
        // How far round and how high depends on the shape of the free area: see angledView().
        const { width, height } = stage.size();
        const { turn, tilt } = lastingArea ? angledView(lastingArea.width, lastingArea.height, apart) : angledView(width - insets.left - insets.right, height - insets.top - insets.bottom, apart);
        return directionAt(turn, tilt);
      }
    }
  };

  return {
    controls,

    setModel(bounds, nextAxes) {
      modelBounds.copy(bounds);
      axes = nextAxes;
      hasModel = true;
      closeRadius = Math.max(bounds.getSize(boxSize).length() / 2, 1);
      controls.minDistance = closeRadius * 0.04;
      controls.maxDistance = closeRadius * 12;
      camera.near = closeRadius * 0.01;
      camera.far = closeRadius * 40;
      camera.updateProjectionMatrix();
    },

    setBounds(bounds) {
      if (bounds.isEmpty()) return;
      modelBounds.copy(bounds);
      // How close the camera may come still belongs to the assembled model; how far it may go and
      // how far it can see grow with the parts that have moved out.
      const radius = Math.max(bounds.getSize(boxSize).length() / 2, closeRadius);
      controls.maxDistance = radius * 12;
      camera.far = radius * 40;
      camera.updateProjectionMatrix();
    },

    setModelReach(reach) {
      modelReach = reach;
    },

    setModelExtras(extras) {
      modelExtras = extras;
    },

    setInsets(next, ms = INSET_MS, nextLasting) {
      if (nextLasting) lastingArea = { ...nextLasting };
      else if (nextLasting === null) lastingArea = null;
      const same = next.left === insets.left && next.top === insets.top && next.right === insets.right && next.bottom === insets.bottom;
      if (same) return;
      insets = { ...next };
      const to = wantedShift();
      const glide = ms > 0 && hasModel && !prefersReducedMotion();
      if (glide) {
        shiftMove = { startMs: performance.now(), ms, fromX: shift.x, fromY: shift.y, toX: to.x, toY: to.y };
      } else {
        shiftMove = null;
        shift.x = to.x;
        shift.y = to.y;
        applyShift();
      }
      // What was framed is framed again for the new free area; a move already under way simply changes course.
      // While the panels are settling into place (no glide was asked for), a named view is also
      // looked up again: the angled view suits the shape of the free area, which is only now known.
      if (framed) {
        const named = ms <= 0 ? framed.options.view : undefined;
        const options = named ? { ...framed.options, direction: viewDirection(named) } : framed.options;
        frameBox(framed.box, { ...options, ms: glide ? (flight ? FLY_MS : ms) : 0 });
      }
      stage.invalidate();
    },

    insets: () => ({ ...insets }),

    frameBox,
    planBox,

    lensAt(framing) {
      const { width, height } = stage.size();
      if (width === 0 || height === 0) return null;
      probe.copy(camera);
      const push = wantedShift();
      if (push.x === 0 && push.y === 0) probe.clearViewOffset();
      else probe.setViewOffset(width, height, -push.x, -push.y, width, height);
      probe.updateProjectionMatrix();
      probe.position.copy(framing.position);
      probe.lookAt(framing.target);
      probe.updateMatrixWorld();
      return probe;
    },

    follow,
    framedSubject: () => framed?.options.subject ?? null,
    framedView: () => framed?.options.view ?? null,

    directionWhen(name, apartThen) {
      const was = apart;
      apart = Number.isFinite(apartThen) ? MathUtils.clamp(apartThen, 0, 1) : was;
      const direction = viewDirection(name);
      apart = was;
      return direction;
    },

    setView(name, ms) {
      frameBox(modelBounds, { direction: viewDirection(name), ms, subject: MODEL, view: name });
    },

    lookFrom(turnDeg, tiltDeg, ms) {
      const tilt = MathUtils.clamp(tiltDeg, -89, 89);
      frameBox(modelBounds, { direction: directionAt(turnDeg, tilt), ms, subject: MODEL });
    },

    setApart(amount) {
      apart = Number.isFinite(amount) ? MathUtils.clamp(amount, 0, 1) : 0;
    },

    flyTo,
    flying: () => flight !== null,
    nudge,

    viewpoint() {
      const now = sphericalOf(camera.position, controls.target);
      return { turnDeg: MathUtils.radToDeg(now.theta), tiltDeg: 90 - MathUtils.radToDeg(now.phi), distance: now.radius };
    },

    dispose() {
      removeTicker();
      removeResize();
      stopMotionListener();
      controls.removeEventListener('change', onControlsChange);
      controls.removeEventListener('start', onControlsStart);
      controls.removeEventListener('end', onControlsEnd);
      controls.dispose();
    },
  };
}
