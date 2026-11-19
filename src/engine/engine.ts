/**
 * The engine: the one object the page talks to. It owns the stage, the camera rig and the loaded
 * guide, and knows nothing about the UI framework. The UI calls its methods and listens with on().
 */
import { AdditiveBlending, Box3, CanvasTexture, Group, MathUtils, Matrix4, Raycaster, Sprite, SpriteMaterial, Vector3, type BufferGeometry, type Intersection, type PerspectiveCamera } from 'three';
import { isEmptyBox, type GuidePlan } from '../guide/compile';
import { poseKey, type StepPose } from '../guide/pose';
import type { Box3 as BoxTuple, PartsFile, ReportFile } from '../schema/parts';
import { AUTOPLAY_MS, planAutoplay } from './autoplay';
import { createCameraRig, type FrameOptions, type Framing, type Insets, type ViewName, type ViewNudge, type Viewpoint } from './camera';
import { clampAmount, planExplode, poseAt, type ExplodePlan } from './explode';
import { createFloorLabels, labelHeightPx, narrowShare } from './floorLabels';
import { angledView, markSides as markSidesOf, otherSides as otherSidesOf, reachOfBoxes, spanAtDistance, tiltOfView, turnedView } from './framing';
import { createKeyControls } from './keys';
import { loadBundle, type LoadedBundle, type LoadedGeometry, type Progress, type ReportState } from './loader';
import { DEFAULT_LOOK, lookNamed, STUDIO, type Look } from './looks';
import { createMaterialLibrary, finishFor, type MaterialLibrary } from './materials';
import { canvasPicture, createPartPainter, createPictureQueue, markShares, pictureSize, stepLayout, threeQuarterDirection, type PaintedPart, type PartPainter, type PictureSize, type StepPictureResult } from './pictures';
import { reducedMotion as prefersReducedMotion } from './motion';
import type { PartStore } from './partStore';
import { MeshBVH } from 'three-mesh-bvh';
import { buildBoundsTrees, createPicker } from './picking';
import { createPlainStore } from './plainStore';
import { boxFromTuple, lineMeetsBox, matrixFromMat34, viewAxes, type ViewAxes } from './space';
import { TIERS, type Tier } from './quality';
import { createStage, type PerfState, type QualityState } from './stage';
import { createCableDraw, type CableDraw } from './steps/cableDraw';
import { markSpots, marksAt, marksKey, type Covered, type MarkSpot, type Project, type StepMark } from './steps/marks';
import { readAsOne } from './steps/oneBlock';
import { boxMeetsOutline, outlineOf } from './steps/outline';
import { createSeatMarks, type SeatMarks } from './steps/seatMarks';
import { createStepStage, type StepStage, type StepState } from './steps/stepStage';
import { createPartStyler, type PartStyler } from './steps/styler';
import { carriesSeat, chooseForHoles, directionAt, endOf, holeStands, machineFrame, standOf, stepView, type StepView } from './steps/view';
import { chooseMarkSide, chooseStand, FRONT_BETTER, FRONT_MUCH, frontFills, MARKS_APART, sideIsFine, type SideSeen, type StandSeen } from './markSide';
import { createTrails, type LineArea, type Trails } from './trails';

/** Where a part is on the canvas, in CSS pixels. */
export interface ScreenSpot {
  /** The part's centre. */
  x: number;
  y: number;
  /** Radius of the circle round the centre that holds the whole part. */
  radius: number;
  /** False when the centre is off the canvas or behind the camera. */
  visible: boolean;
}

/**
 * What the blow-up that plays by itself is doing:
 *   none      no guide is open, or this guide has no blow-up data
 *   off       nothing plays by itself: the person asked for reduced motion, or the guide was opened straight at a step
 *   waiting   the assembled model is on show for a moment before the blow-up starts
 *   playing   the blow-up is running (after a load, or after Replay)
 *   finished  it ran all the way to fully blown apart
 *   stopped   a key, pointer or wheel stopped it where it was
 */
export type AutoplayState = 'none' | 'off' | 'waiting' | 'playing' | 'finished' | 'stopped';

export interface ExplodeState {
  /** Blow-up amount: 0 assembled, 1 fully blown apart. */
  amount: number;
  /** True while the amount is changing by itself (auto-play, Replay, or a button's move). */
  moving: boolean;
  /** False when the open guide has no blow-up data, so its parts stay where they are. */
  available: boolean;
  autoplay: AutoplayState;
}

export interface AutoplayInfo {
  state: AutoplayState;
  /** When the guide came on screen, in milliseconds since the page started to load; null while none is open. */
  readyAtMs: number | null;
  /** When the blow-up started and ended, in milliseconds since the page started to load; null until then. */
  startedAtMs: number | null;
  endedAtMs: number | null;
}

/**
 * Which way the front of the machine is on the picture, for the small "FRONT" tag the page shows
 * while neither of the words on the floor is in view, and whenever the machine is seen from the
 * rear (the tag then also says so in words: the left and right of a step's card are the other way
 * round in such a picture).
 */
export interface Bearing {
  /** Where the middle of the tag goes on the canvas, CSS pixels: at the edge of the free area, on the side the front is. */
  x: number;
  y: number;
  /** The way the front is on the picture, in degrees: 0 to the right, 90 straight down, 180 to the left, -90 straight up. */
  angleDeg: number;
  /** The end of the machine the camera is at right now (seen from above: the end at the bottom of the picture). */
  end: 'front' | 'rear';
  /** True when the machine is seen from straight above (78 degrees up or more). */
  above: boolean;
  /** True when the picture is a strip (under about 200 px tall, a small phone) and the machine is seen from the rear: the tag is then the one line of words. */
  short: boolean;
}

export interface EngineEvents {
  progress: Progress;
  /** privateHere: the guide is kept on this computer only (see bundleFiles.ts). */
  loaded: { parts: PartsFile; report: ReportFile | null; reportState: ReportState; privateHere: boolean };
  select: { id: string | null };
  /** Where the selected part is after each drawn frame, so the page can ring it; null when nothing is selected. */
  marker: ScreenSpot | null;
  /**
   * Where the first 24 marked pieces are on the canvas, after a drawn frame in which that changed;
   * empty when nothing is marked. `behind`: the middle of the piece is behind another part as the
   * camera sees it (looked at when the marks change and when the picture comes to rest, never per frame).
   */
  /**
   * Where the marks of "Write the steps" go, one for each marked piece. `behind`: the piece is
   * behind another part as the camera sees it. `onSpot`: its middle is covered but enough of it is
   * in sight, and the mark stands on a spot of the piece that is. `faint`: the piece is behind,
   * and the parts in front of it are drawn faint. `pin`: the middle of the piece is not on the
   * piece (a cable, a bracket); a pin for it stands here, on a spot of it that is in sight.
   */
  markSpots: { id: string; spot: ScreenSpot; behind: boolean; onSpot: boolean; faint: boolean; pin?: { x: number; y: number }; thin?: boolean }[];
  /** The blow-up amount changed, or it started or stopped moving by itself. */
  explode: ExplodeState;
  /** The browser took the 3D context away (lost: true) or gave it back (lost: false). */
  context: { lost: boolean };
  /** The guide is now drawn in another look. */
  look: { look: Look };
  /** The quality tier changed (by itself, from measured frame times). */
  quality: QualityState;
  /** Building step by step: build mode was entered or left, another step is on show, or the moment inside the step changed. */
  step: StepState;
  /**
   * Building step by step: where the page's marks over the picture go (the numbers of numbered
   * fasteners, A and B on a cable's connectors, "Here"). Sent after a drawn frame when they
   * changed; an empty list when there are none.
   */
  marks: StepMark[];
  /**
   * Building step by step: the bearing changed. Null: it is not shown (a word on the floor is in
   * the picture, or the page is not building). Sent when the view has come to rest.
   */
  bearing: Bearing | null;
  /**
   * Building step by step: the numbers of the step on show whose holes stay behind a part that was
   * fitted earlier, as the step is seen from the place the viewer took for it (see stepBehind).
   * Sent when that list changed; an empty list when there is none, and on leaving the steps.
   */
  behind: number[];
}

export interface LoadOptions {
  /**
   * False: the blow-up does not play by itself once the guide is on screen (a link that opens
   * straight at a step). The choice is made before the load. Left out: it plays, as before.
   */
  autoplay?: boolean;
}

export interface EngineOptions {
  /** The look to start in; Studio when left out. */
  look?: Look;
  /** A quality tier to stay on, or null to choose from frame times measured on this device. */
  forcedTier?: Tier | null;
  /** The tier this browser settled on last time, if it remembered one. */
  rememberedTier?: string | null;
}

export interface EngineStats {
  parts: number;
  meshes: number;
  instancedMeshes: number;
  drawCalls: number;
  triangles: number;
  frames: number;
  /** How many times the shadow has been redrawn. Selecting or turning the view must not raise it. */
  shadowDraws: number;
  /** Dashed lines drawn from blown-apart parts back to their seats. */
  trailLines: number;
  /** How many times the lines of sight to the selected part have been cast, to decide which parts to fade... */
  ghostCasts: number;
  /** ...and how long all of that took, in milliseconds. */
  ghostCastMs: number;
  glbBytes: number;
  loadMs: number;
}

export interface Engine {
  /** Opens a guide, replacing any guide already open. Rejects with a BundleError when it cannot. */
  load(guideId: string, options?: LoadOptions): Promise<void>;
  /**
   * Building step by step: shows what is built so far and the pieces of one step on their way in.
   * It needs a compiled guide (steps.setPlan). While it is in build mode the blow-up stays at 0.
   */
  readonly steps: StepStage;
  /**
   * One short text for what is really on screen: for every part, whether the store draws it, how
   * far it is slid from its seat and how solid the pose makes it; then how much of each cable is
   * drawn. It equals poseKey(worldAt(plan, step, t)) when the step on show is drawn right. Empty
   * when no guide is open.
   */
  storePoseKey(): string;
  /** How many parts are drawn right now. */
  partsShown(): number;
  /**
   * While building: one short text for the viewpoint and what is faded for the step: the angle
   * round the machine and the height angle to a tenth of a degree, the distance to a millimetre,
   * and the ids of the parts faded because they stand in front of where the step's pieces go.
   * The same step gives the same text however it was reached. Empty outside build mode.
   */
  stepViewKey(): string;
  /** While building: the marks over the picture as they were last sent (see the 'marks' event). */
  stepMarks(): StepMark[];
  /** While building: how many see-through copies, dashed outlines and dashed lines to a seat are on show right now. */
  stepSeatMarks(): { ghosts: number; outlines: number; trails: number };
  /** While building: one row per cable of the step on show: the name it has in the guide, how much of it is drawn (0 to 1), whether it has a shape of its own in the model, and whether the guide gives its route. */
  stepCables(): { binding: string; drawn: number; shaped: boolean; route: boolean }[];
  /** While building, for checks: the two passes of each cable's dashed route on the step on show (see CableDraw.passes). */
  stepRoutePasses(): ReturnType<CableDraw['passes']>;
  /** While building, for checks: the seat outlines of the step on show as they are drawn (see SeatMarks.outlinesDrawn). */
  stepOutlinesDrawn(): ReturnType<SeatMarks['outlinesDrawn']>;
  /**
   * For checks, while building or not: the ids of the parts whose own solid line is drawn right
   * now (PartStore.setOwnLine), in the order of parts.json. A part that is hidden or wholly faded
   * is not in it; one that is drawn but behind something is.
   */
  ownLines(): string[];
  /**
   * For checks: the colour drawn at each point of the canvas (CSS pixels), as [red, green, blue] from 0 to 255 ([] for a point
   * off it). It draws one frame and reads it in the same task: the canvas keeps no copy of a frame once it is shown.
   */
  pixelsAt(points: readonly { x: number; y: number }[]): number[][];
  /** While building, for timing: works the marks over the picture out again exactly as after a drawn frame, and tells the page when they changed. Returns how many marks the step has. */
  stepMarksAgain(): number;
  /** While building: the share of the lines of sight to where this step's pieces go that are clear, counting a faded part as clear (0 to 1; 1 outside build mode). */
  stepSight(): number;
  /**
   * While building, for checks: what stepSight() and stepFaded() would be from the place the camera
   * would stand at this turn and tilt (degrees), and `clear`: the share of the lines that get through
   * with nothing faded at all. Nothing on screen changes. To compare views.
   */
  stepSightFrom(from: { turn: number; tilt: number }): { sight: number; clear: number; faded: string[] };
  /**
   * While building, for checks: how much of the places this step's pieces go can be seen, 0 to 1.
   * Lines of sight are cast to spots all over each seat, on the real surfaces. A line is clear
   * when no fitted part stands in it (a faded one counts as clear) and none of the step's own
   * pieces does where they are now: the piece in hand counts as in the way. With `from` the
   * same is worked out for the place the camera would stand at that turn and tilt (degrees), to
   * compare views. A step with no piece in hand (cables, no shape) gives stepSight(). It is meant
   * for the start of a step, with the pieces out; it costs a few hundred casts.
   */
  stepPlaceSight(from?: { turn: number; tilt: number }): number;
  /** While building: ids of the parts faded because they stand in front of where the step's pieces go. */
  stepFaded(): string[];
  /** While building: the bearing as the page shows it, or null while it is not shown. */
  stepBearing(): Bearing | null;
  /**
   * While building, for checks: for a step with numbered pieces, the places it may be seen from (the
   * rule's own first), how many of its holes are in plain sight from each on the real surfaces, what
   * share of the place the piece in hand goes shows from each, and which one is taken. Empty for a
   * step with no numbered piece, one the guide file names a view for, or one seen from above.
   */
  stepHoleStands(): { turn: number; tilt: number; plain: number; place: number; chosen: boolean }[];
  /**
   * While building: the numbers of the step on show whose holes stay behind a part that was fitted
   * before the step, from the place the step is seen from: the picture cannot show those in plain
   * sight, with the piece in hand still out or in place, and the card says so. From the same count
   * of lines of sight that chose the place (see stepHoleStands), so it is worked out once per step
   * and shape of free area, never per frame, and does not follow a camera the person moved. Empty
   * for a step with no numbered piece, one the guide file names a view for, or one seen from above.
   */
  stepBehind(): number[];
  /**
   * The end of the machine step `n` (counted from 0) is seen from in the free area as it is now
   * ('rear' also for a view from above with the rear at the bottom of the picture). Null when
   * there is no usable guide or no such step. It follows from the guide alone (see steps/view.ts).
   */
  stepSeenFrom(n: number): 'front' | 'rear' | null;
  /**
   * While building, for checks: for each number and cable-end mark of the step on show, the ids of
   * the fitted parts whose real surface stands between the camera and the mark's spot right now
   * (parts faded for the step and parts not drawn are left out, and so are the step's own pieces).
   * Every fitted part is tried, not only the body of the machine: it is the check on what the
   * marks themselves say with `covered`.
   */
  stepMarkBlockers(): { label: string; kind: string; covered: boolean; behind: string[] }[];
  /**
   * For checking a guide, not for the page: the pieces of step `n` (counted from 1) whose surface
   * passes through a part that is already fitted, at five places along the way in. A part the
   * piece also cuts into where it sits is left out: that is the model's own overlap, not the
   * path's. Slow: it compares real surfaces.
   */
  stepClash(n: number): { piece: string; hits: string[] }[];
  /** Settles when the most recent load() has finished and its first frame is drawn. */
  ready(): Promise<void>;
  selectPart(id: string | null): void;
  selected(): string | null;
  /**
   * Marks several parts at once in "Look around": tinted like the pieces of a step, everything else
   * calmed. null clears. One pass over the parts and one frame; nothing runs afterwards. The
   * selected part keeps its own tint. Does nothing while building step by step.
   *
   * `pieces`: which of the parts belong together as one piece (a ready-built unit of several
   * parts): one list of part ids per piece. Each piece then gets ONE ring, round the box of all its
   * parts, and the event `markSpots` names it by its first part. Left out: every part is a piece.
   */
  markParts(ids: readonly string[] | null, pieces?: readonly (readonly string[])[]): void;
  /** The ids of the marked parts, in the order they were given. */
  marked(): string[];
  /**
   * Brings the camera to the box round these parts as they are placed now (a jump under reduced
   * motion). Never so close that the free area shows less than about a quarter of the model
   * across (see MARK_CLOSEST), so that where the parts are in the machine can still be seen.
   *
   * `pieces`: which of the parts belong together as one piece, as for markParts. The camera takes
   * the side from which the most of them are in plain sight, out of a fixed set (the author's own
   * side; every 45 degrees round at a low height and at the author's own; from above: see
   * markSides in framing.ts and the rule in markSide.ts), the author's own side winning ties; and
   * stands further back when what is in front fills the picture. The count the side is chosen by
   * is the count the marks are drawn by. Where pieces stay behind other parts from the side taken,
   * those parts are drawn faint while these pieces are the marked ones. Counted once, here; never
   * per frame. Parts of `ids` that no piece names are brought into view too, and are not counted.
   *
   * The author's own side is where the camera is GOING: while the blow-up still plays and the
   * whole model is held in the angled view, it is the side that view will have when the blow-up
   * has ended. Of two pieces, a side from which both of their own middles are in sight (and their
   * marks stand apart) is taken before one from which they stand one behind the other. The camera
   * does not stand back to a place from which the marks of pieces that are all in plain sight
   * would cross, and never from a cable. Where much of the picture stays filled by what stands in
   * front, another side that shows as many pieces and is clearly less filled is taken. When the
   * camera already stands where all this puts it, it stays, and one frame is drawn for the marks.
   * When the model is blown apart or put together afterwards while the camera still holds these
   * parts, it goes to them once more, by the same rule, as soon as the model has stopped moving.
   *
   * `focus`: the piece on show ("Previous part", "Next part"), by its place in `pieces`. While the
   * camera still holds these pieces and that one is in plain sight in the free area, it does not
   * move at all; else a side that shows that piece comes first.
   *
   * `faint` false: nothing is drawn faint for pieces that stay behind (on arriving at a card,
   * where the parts of all its rows are marked: faint parts are for the row the author is on).
   */
  frameParts(ids: readonly string[], pieces?: readonly (readonly string[])[], focus?: number, faint?: boolean): void;
  /** For checks: the id of the part the camera sees first at a point of the canvas (CSS pixels), or null where it sees none. */
  seenAt(x: number, y: number): string | null;
  /**
   * For checks: what frameParts last counted from each side it tried (the first is the author's own), and which it took.
   * `plain` is the count the marks are drawn by where `whole` is true; for a side that was only looked at quickly it
   * counts the pieces whose middle is in sight (never more than the whole count), and `front` is not measured (-1).
   */
  markSides(): { plain: number; front: number; chosen: boolean; whole: boolean; seen?: number; focus?: boolean }[];
  /**
   * For checks: the share of the free area that parts standing in front of the framed ones filled from the closest place frameParts last allowed, how many
   * times further back it stood because of that (1: not at all), and the share from there; how many of the counted pieces are in plain sight from there
   * (`plainThen`: the count the marks are then drawn by), and how far from what it looks at the camera then stands (`away`, millimetres).
   */
  markStand(): { front: number; stoodBack: number; frontThen: number; plainThen: number; away: number };
  /**
   * For checks: the share of the free area in which, as the camera stands now, the first thing seen is a part that stands in front of all the marked
   * pieces and is drawn solid (a part drawn faint for them does not count); and how many pieces carry a mark. Measured when asked, never per frame.
   */
  markFrontNow(): { front: number; pieces: number };
  /**
   * Hands every click on a part to `taker` first (null puts things back). When it answers true the
   * click is used up: nothing is selected and the camera stays. For "Pick it in the picture" in
   * "Write the steps"; a click on empty floor still clears the selection as usual.
   */
  takeClicks(taker: ((id: string) => boolean) | null): void;
  /**
   * Brings the whole model into view (while building: the step). `keepView` true: when the whole model is already held in
   * a named view, it stays in that view (the angled view goes on swinging round as the model is blown apart) instead of
   * being framed from wherever the camera is at this moment.
   */
  frameAll(keepView?: boolean): void;
  setView(name: ViewName): void;
  /** Shows the whole model from any angle: degrees round from straight in front (towards the viewer's right) and degrees above the floor. */
  lookFrom(turnDeg: number, tiltDeg: number): void;
  /** Turns, tilts or zooms the view by whole steps: what the camera buttons and keys do. */
  nudgeView(move: ViewNudge): void;
  /** Where the camera is right now. */
  viewpoint(): Viewpoint;
  /**
   * Tells the camera which canvas edges are covered by panels, so framing avoids them. The picture
   * glides over in `ms` (0 jumps). `lastingArea` is the size of the area left free by the panels
   * that are always there (CSS pixels); the angled view is chosen for its shape.
   */
  setViewInsets(insets: Insets, ms?: number, lastingArea?: { width: number; height: number }): void;
  viewInsets(): Insets;
  /** Sets the blow-up amount at once (what the slider does): 0 assembled, 1 fully blown apart. */
  setExplode(amount: number): void;
  /** Moves the blow-up to an amount (what the buttons do). Jumps when the person asked for reduced motion. */
  explodeTo(amount: number): void;
  /** Plays the whole blow-up again from assembled. */
  replay(): void;
  explodeState(): ExplodeState;
  autoplayInfo(): AutoplayInfo;
  partIds(): string[];
  /** Where a part is on the canvas; null for an unknown id. */
  screenPos(id: string): ScreenSpot | null;
  /** A part's bounds as it is placed right now, in the CAD frame and millimetres; null for an unknown id. */
  partBox(id: string): BoxTuple | null;
  /** How wide and tall a part is on the canvas right now, in CSS pixels, measured on its real surface. */
  partSpanPx(id: string): { width: number; height: number } | null;
  /** How many CSS pixels a millimetre is drawn as, at the depth of a part's middle; null for an unknown id or a part behind the camera. */
  partScalePx(id: string): number | null;
  /**
   * The box on the canvas, in CSS pixels, that holds every part as it is placed right now (the
   * corners of each part's own box, so it is a little generous); null when no guide is open or a
   * part is behind the camera. `labels` is the same for the FRONT and REAR words on the floor.
   */
  modelBoxPx(): { left: number; top: number; right: number; bottom: number; labels: { left: number; top: number; right: number; bottom: number } | null } | null;
  /**
   * For the FRONT and REAR words on the floor, as the camera sees them right now: whether each is
   * on show at all (a word is put away while the camera is holding one part, and when its plate is
   * not wholly inside the area the panels leave free), what share of its plate is behind a part (0
   * is in plain sight; measured on the parts' real surfaces, with lines of sight to fifteen spots
   * on the plate), whether its faint seen-through copy is being drawn, and whether it lies turned
   * half a turn so that it does not read upside down (the view from straight above).
   */
  floorWords(): { name: string; shown: boolean; hidden: number; faint: boolean; turned: boolean }[];
  /**
   * The corners of each floor word's plate on the canvas, in CSS pixels, in reading order (left
   * and right ends of the line the letters stand on, then the right and left ends of their tops),
   * as the camera sees them right now.
   */
  floorWordBoxes(): { name: string; corners: { x: number; y: number }[] }[];
  /**
   * The window through the parts that are faded: an oval on the canvas round the selected part, in
   * CSS pixels (its middle, and half its width and height). Faded parts are see-through inside it
   * and solid outside its soft edge. Null while nothing is faded.
   */
  fadeWindow(): { x: number; y: number; halfWidth: number; halfHeight: number } | null;
  /**
   * Where the selected part's own dashed line runs on the canvas, in CSS pixels: from the spot it
   * seats at to the part. Null when it has none. `drawn` is the stretch of it that is really drawn
   * (the line is kept inside the area the panels leave free) and whether its seat end was cut off
   * there and marked with an arrowhead; null when none of it is inside that area.
   */
  selectedLinePx(): { from: { x: number; y: number }; to: { x: number; y: number }; drawn: { from: { x: number; y: number }; to: { x: number; y: number }; cut: boolean } | null } | null;
  /**
   * How much of the selected part is in sight right now, 0 to 1: the share of the lines of sight
   * to points spread over its surface that no other part stands in (a part that is faded, or taken
   * off the picture for the view from above, still counts as standing in them). Null when nothing
   * is selected or the selected part is not drawn.
   */
  selectedSight(): number | null;
  /**
   * A second part in the picture that tells where the selected part is, as the camera sees things
   * right now: its id, where its middle is on the canvas (CSS pixels) and how big it is drawn
   * across. The nearest part on the picture that is well inside the free area, big enough to make
   * out and in plain sight; the selected part's own piece and the part a screw rides on do not
   * count. Null when there is none, or nothing is selected.
   */
  landmark(): { id: string; x: number; y: number; px: number } | null;
  /**
   * The parts a part stays ahead of on its way out in the blow-up: it rises only as far as it has
   * to in its own time, then in step with whichever of these has risen furthest (a lid over the
   * cards and boards that follow it). Empty for most parts.
   */
  leads(id: string): string[];
  /** Ids of the parts faded right now because they are in the way of the selected part. */
  ghosted(): string[];
  /** Every part that is drawn see-through right now, with how solid it is drawn (0 to 1): what is really on screen, for checking against ghosted(). */
  fadedParts(): { id: string; opacity: number }[];
  /**
   * A still of step `step` (counted from 0) for paper: the step as it comes on screen before
   * anything moves (t = 0), seen from where the player puts the camera for it in a window of this
   * shape with no panels, in the Studio look whatever look the page is in. Resolves to a JPEG data
   * URL of exactly `size` (whole pixels, 16 to 4096 a side) and the marks the player puts over the
   * picture (numbers, A and B, "Here") as shares of it, for the caller to draw (see pictures.ts);
   * null when no picture can be made (no guide or steps, no such step, the 3D context is lost).
   * Never rejects. One picture at a time: a call waits for the one before it.
   *
   * It moves the stage: afterwards the player is building and shows that step at t = 0, as the
   * page alone would put it. It leaves the canvas size, the pixel ratio, the panels' insets and the
   * look as it found them. For a page that does nothing else with the engine (the print page).
   */
  stepPicture(step: number, size: PictureSize): Promise<StepPictureResult | null>;
  /**
   * A small picture of just these parts (by id; unknown ids are left out), in their assembled
   * places relative to each other, from the front three-quarter view, fitted to `size`: a PNG data
   * URL with a see-through background, in the Studio look's surfaces. Null when none of the parts
   * has a shape, or no picture can be made. Never rejects; one picture at a time, with stepPicture.
   * It changes nothing a person can see and draws no frame of the page: it may be called over the
   * live page (the Kit).
   */
  partPicture(ids: readonly string[], size: PictureSize): Promise<string | null>;
  /** Draws the guide in another look, at once and without loading anything again. Unknown names are ignored. */
  setLook(name: string): void;
  look(): Look;
  /** The quality tier in use and what it turns on. */
  quality(): QualityState;
  /** Stays on one quality tier from now on, or (with null) goes back to choosing from measured frame times. Nothing is loaded again. */
  setQuality(tier: Tier | null): void;
  /** What the last frames cost: for the debug read-out. */
  perf(): PerfState;
  stats(): EngineStats;
  on<K extends keyof EngineEvents>(event: K, listener: (payload: EngineEvents[K]) => void): () => void;
  dispose(): void;
}

interface OpenGuide {
  parts: PartsFile;
  indexOfId: Map<string, number>;
  geometries: Map<string, LoadedGeometry>;
  materials: MaterialLibrary;
  store: PartStore;
  /** The one owner of each part's tint, fade and whether it is drawn. */
  styler: PartStyler;
  plan: ExplodePlan;
  /** The current blow-up pose: three numbers per part. */
  offsets: Float64Array;
  /** Every part's box in the assembled model, in the model's own frame: six numbers each (lowest x, y, z, then highest). */
  assembledBoxes: Float64Array;
  trails: Trails;
  /** Building step by step: the marks at the seats of the step's pieces, and the cables. */
  seatMarks: SeatMarks;
  cableDraw: CableDraw;
  axes: ViewAxes;
  /** Corner-to-corner size of the assembled model. */
  assembledSize: number;
  /** Height of the assembled model. */
  assembledHeight: number;
  /** Which way is up in the model's own frame, and the height along it above which a part has been lifted clear of the assembled machine (see FloorLabels.setBlockers). */
  lifted: { up: Vector3; above: number };
  /** Height of the box round every part while assembled, and when the model is fully blown apart. */
  closedHeight: number;
  apartHeight: number;
  stopBoundsTrees: () => void;
  glbBytes: number;
  loadMs: number;
}

/** A selected part is framed no tighter than this share of the whole model, so it keeps its surroundings. */
const SELECT_CONTEXT = 0.4;
/** ...and with this much room relative to its own size, so a mid-sized part does not fill the view. */
const SELECT_ROOM = 1.8;
/**
 * ...but a small part (a screw in a rack-sized model) would be a few pixels wide at that distance,
 * so the camera moves in towards the size at which the part itself, measured on its real surface,
 * is about this many CSS pixels across: big enough to see that a screw is a screw (at 10 pixels it
 * is a dot), small enough that a hand's width of the machine round it is still in the picture
 * (at 44 pixels there is only the screw)...
 */
const SELECT_SPAN_PX = 24;
/**
 * ...and stops while this share of the whole model is still in view, however small the part: the
 * ring and the name tag mark a small part, so what the picture has to show is its surroundings.
 */
const SELECT_NEAR = 0.12;
/**
 * A selected part is drawn no wider than this share of the short side of the free area. A long
 * card on a phone used to fill the view from edge to edge, with nothing of the machine round it.
 */
const SELECT_SPAN_MOST = 0.5;
/** A part counts as standing on the floor when its underside is within this share of the assembled model's height of it. */
const GROUNDED_WITHIN = 0.05;

/** "Assembled" and "Blown apart" take this long for the whole range, and a little for the start. */
const BUTTON_MS = 1500;
const BUTTON_LEAD_MS = 250;

/**
 * Parts in the way of the selected part are faded only inside a window: an oval on the picture
 * round the selected part. It reaches past the part by this share of the part's longer side (and
 * by at least WINDOW_PAD_PX CSS pixels), then gives way to the solid part over a soft edge that is
 * WINDOW_SOFT of the oval's size wide. Outside it the part in the way is drawn WINDOW_REST solid
 * (1 is fully), so a lid over the whole machine is still a lid with a window in it, not a veil.
 */
const WINDOW_PAD = 0.3;
const WINDOW_PAD_PX = 26;
const WINDOW_SOFT = 0.4;
const WINDOW_REST = 1;
/** The FRONT and REAR words take this long to fade out or in when they are put away or brought back. */
const WORD_FADE_MS = 160;

/**
 * When a newly selected part cannot be seen plainly from where the camera would stand, the camera
 * looks for a better place: a little lower or higher (these many degrees), an eighth of a turn to
 * either side, and the same place on the other side of the machine (a card at the far end of a row
 * shows its whole face from there). It takes the place from which the largest share of the part is
 * seen, and only moves when that is clearly more than from where it was. A card under a lid lifted
 * well clear of it is seen plainly from lower down, with nothing faded at all. Only when less than
 * half of the part is seen from the best place (a processor under a closed lid, a card in the
 * middle of a row) are the parts in the way faded.
 */
const LIFT_TRIES = [-12, 12, -24, 24];
const TURN_TRIES = [45, -45];
/** The camera is never sent lower or higher than this for that, in degrees above the floor. */
const LIFT_LOWEST = 10;
const LIFT_HIGHEST = 75;
/** A part seen along at least this share of the lines of sight is in plain view: the camera does not look for a better place. */
const SEEN_PLAINLY = 0.85;
/** Another place is only taken when this much more of the part is seen from it. */
const SEEN_BETTER = 0.15;
/**
 * Another place to look from is only taken when the part is drawn at least this big there, as a
 * share of how big it is drawn from where the camera would stand anyway (the area of the frame
 * round it on the picture). A card seen edge-on has more clear lines of sight to it than the same
 * card seen face-on through its neighbours, and is a far worse picture of a card.
 */
const SEEN_AS_BIG = 0.9;
/** Two places that show the same share of the part to within this count as equally good; the one that moves the camera least is taken. */
const SEEN_SAME = 0.04;
/**
 * From this many degrees above the floor the view counts as "from straight above": a plan. The
 * person chose it, so the camera does not go looking for another side; and a part in the way of
 * the selected part (a cover over the whole machine) is taken off the picture altogether instead
 * of being given a window, which from up here is a small hole in a big plate.
 */
const PLAN_VIEW_DEG = 78;
const SIDE_TRIES = { lifts: LIFT_TRIES, lowest: LIFT_LOWEST, highest: LIFT_HIGHEST, turns: TURN_TRIES, planDeg: PLAN_VIEW_DEG };

/**
 * A second part in the picture tells where the selected one is: a screw over a bare lid corner
 * says nothing. A part counts when it is drawn at least LANDMARK_PX across and either its middle
 * is inside the free area (by LANDMARK_INSET_PX CSS pixels) with nothing between it and the
 * camera (a second screw along the same edge), or it is what the camera sees at two or more of a
 * grid of LANDMARK_GRID spots spread over the free area (the corner of a bezel, a handle).
 */
const LANDMARK_INSET_PX = 16;
const LANDMARK_PX = 14;
/** After the blow-up amount has changed with a part selected, the picture is looked at again for such a part once nothing has moved for this long. */
const LANDMARK_AFTER_MS = 300;
/** How many of the nearest parts on the picture are tried for the first of those, at most. */
const LANDMARK_TRIES = 12;
const LANDMARK_GRID = { across: 8, down: 6 };
/**
 * The camera only looks for such a part when it has moved in so close that the free area shows
 * less than this share of the model's size across: further out there is always plenty in view.
 */
const LANDMARK_WHEN_UNDER = 0.3;
/**
 * When there is none in the picture, the camera tries these in turn and takes the first that has
 * one: an eighth of a turn to either side (a row of screws along an edge then runs up the picture
 * instead of across it and out of it), the other side of the machine, and all of those again from
 * further back (so many times as far: the part is then drawn that much smaller).
 */
const LANDMARK_VIEWS: readonly { turn: number | 'mirror'; back: number }[] = [
  { turn: -45, back: 1 },
  { turn: 45, back: 1 },
  { turn: 'mirror', back: 1 },
  { turn: 0, back: 1.4 },
  { turn: -45, back: 1.4 },
  { turn: 45, back: 1.4 },
  { turn: 'mirror', back: 1.4 },
];

/**
 * How many lines of sight are tried to decide what is in the way of the selected part: this many
 * to points on its surface, and nineteen more to the middle of its box and the middles of the
 * box's faces and edges. (A flat plate has all its points round its rim, and a part standing in
 * front of its middle was missed.)
 */
const GHOST_RAYS = 24;
/** A part that can be seen along at least this share of them is left as it is: nothing is faded. */
const GHOST_SEEN_ENOUGH = 0.5;
const GHOST_FADE_MS = 220;
/** A line of sight that passes this close to a part's box (millimetres) is still tried against the part itself. */
const BOX_SLACK = 0.05;
/**
 * While the picture keeps changing (the slider is being dragged, the view turned by hand), what is
 * in the way of the selected part is looked at again at most this often. Once the picture rests it
 * is looked at one last time, so the fading always ends up right.
 */
const GHOST_EVERY_MS = 120;
/** While a second look at what is in the way is due on a timer, "at rest" is asked again this often (see atRest). */
const AT_REST_POLL_MS = 30;

/** What the camera is holding while it frames a step. */
const STEP_SUBJECT = 'step';
/** What the camera is holding after frameParts(): the marked parts of "Write the steps". */
const MARKED_SUBJECT = 'marked';
/** A ring is drawn on this many marked parts at most, so that the work per frame does not grow with the model. */
const MARK_SPOTS = 24;
/** For one piece of several parts, frameParts() looks along the lines of sight of this many of its parts at most (the first, the middle one and the last), so its cost does not grow with the piece. */
const MARK_SIGHT_PARTS = 3;
/** A ring is worked out from the part's box, whose corner-to-corner length overstates most parts: this share of it is drawn. */
const MARK_BOX_SHARE = 0.75;
/**
 * frameParts() goes no closer than this: the short side of the free area always shows at least
 * this share of the assembled model's corner-to-corner size. Closer than that, a small part fills
 * the picture and nothing says where in the machine it is.
 */
const MARK_CLOSEST = 0.25;
/** frameParts() asks what the camera would see first at each spot of a grid this big over the free area, to know how much of the picture is filled by what stands in front of the marked pieces. */
const MARK_FRONT_GRID = { across: 6, down: 4 };
/** When what stands in front of the framed parts fills the picture, frameParts() tries standing this many times further back, nearest first. */
const MARK_BACK_TRIES = [1.5, 2.2, 3.2];
/** The marks as the page draws them, for asking whether they would cross from a place (CSS pixels; see src/ui/write/rings.ts): the room a ring keeps round its piece, its least and greatest radius, and a pin. */
const MARK_RING_GAP_PX = 6;
const MARK_RING_LEAST_PX = 14;
const MARK_RING_MOST_PX = 48;
const MARK_PIN_PX = 9;
/** When the model has stood still for this long after it was blown apart or put together while the camera holds marked parts, the camera goes to them once more (see markPoseRest). */
const MARK_POSE_REST_MS = 280;
/** The camera stands where frameParts() would send it when it is within this of that place (model units): it then stays, and one frame is drawn for the marks. */
const MARK_THERE = 0.5;
/** When the side taken shows the pieces with more than this share of the picture filled by what stands in front, at most this many more sides are counted in full to find one that is not filled. */
const MARK_MORE_SIDES = 6;
/** Of the sides frameParts() looks at quickly (one line of sight to the middle of each piece), this many of the best are counted in full, as the marks are. */
const MARK_SIDES_WHOLE = 4;
/** Which marked pieces are behind other parts is looked at again once the picture has been at rest for this long. */
const MARK_BEHIND_AFTER_MS = 160;
/**
 * A marked piece whose middle is covered is asked about its surface, at this many spots for each
 * of up to three of its parts: it is in sight when at least this share of the lines of sight to
 * them get through (its mark then goes on one of those spots), and behind other parts otherwise.
 */
const MARK_BIG_POINTS = 6;
/** A mark stands on a spot of a piece only where the piece is also what is seen this many pixels to every side of the spot, looked for up to this far (millimetres) behind the spot's own depth. */
const MARK_SPOT_CLEAR_PX = 1;
const MARK_SPOT_DEEPER = 4;
const MARK_BIG_SEEN = 0.34;
/** A line of sight to the middle of a marked piece ends this far (millimetres) before the piece itself: what touches it there is not in front of it. */
const MARK_BEHIND_SHORT = 0.05;
/** How many lines of sight are tried to where a step's pieces go, at most. */
const STEP_SIGHT_POINTS = 48;
/** A line of sight stops this far (millimetres) short of the spot it goes to. */
const STEP_SIGHT_SHORT = 1;
/** When at least this share of the lines of sight to a step's seats get through, nothing is faded for the step. */
const STEP_SEEN_ENOUGH = 0.6;
/** Otherwise a part is faded when it blocks at least this share of them (one grazing line does not fade a whole case). */
const STEP_BLOCK_SHARE = 0.15;
/** A spot this close (millimetres) to one of the step's own pieces lies in or on it: the piece does not cover a mark there. */
const MARK_ON = 1.5;
/** A piece that starts less than this far from its seat (millimetres) is not "in hand". */
const HELD_LEAST = 1;
/**
 * The place-sight check looks at spots spread evenly over each seat's surface: the seat's box is
 * cut into this many cells each way and one spot is taken in every cell the surface passes through
 * (a shape's own points bunch up where it has fine detail, and would count that corner many times).
 */
const PLACE_SIGHT_CELLS = 5;
/** ...out of at most this many points of each part. */
const PLACE_SIGHT_POINTS = 600;
/**
 * A mark's spot is also looked for behind the body of the machine that carries the step's seat (a
 * case wall). That line of sight stops this far (millimetres) short of the spot: a screw's own
 * length, so the boss a screw goes into does not count as standing in front of its hole.
 */
const MARK_BODY_SHORT = 6;
/** The bearing tag: half its size on the page (CSS pixels, a little generous), and how far it keeps from the edge of the free area. With the line "Seen from the rear" under it, it is bigger. */
const BEARING_HALF = { width: 46, height: 16 };
const BEARING_HALF_REAR = { width: 74, height: 26 };
/** In a strip of picture under this many pixels tall the rear tag is one line of words, this big. */
const BEARING_SHORT_UNDER_PX = 200;
const BEARING_HALF_SHORT = { width: 62, height: 11 };
const BEARING_EDGE_PX = 8;
/** The one-line tag stands this close to the edge of the free area, and is tried along that edge in steps of this many pixels: in a strip of picture the room between the edge and the piece in hand is a few pixels. */
const BEARING_EDGE_SHORT_PX = 3;
const BEARING_FINE_STEP_PX = 8;
/** The small numbers of a strip of picture take up this much room round their middle (see MARK_ROOM_PX for the usual ones). */
const MARK_ROOM_SMALL_PX = 14;
/** The tag keeps this far (CSS pixels) off the outline of a piece in hand. */
const TAG_CLEAR_PX = 2;
/** A mark over the picture takes up about this much room round its middle (CSS pixels): the bearing keeps clear of it. */
const MARK_ROOM_PX = 20;

/**
 * What counts as the person doing something: it stops the blow-up that plays by itself. "click" is
 * in the list because a control pressed through a screen reader, voice control, a switch or an
 * automation tool sends only a click, with no key or pointer event before it.
 */
const INPUT_EVENTS = ['keydown', 'pointerdown', 'wheel', 'touchstart', 'click'] as const;

/** A newly loaded model fades in over this long. */
const ARRIVE_MS = 520;
/** The glow round the selected part reaches this far past it, as a share of its width plus its height on screen. */
const HALO_RIM = 0.2;

/**
 * For the dashed line of a screw: the stretch of the blow-up over which the part the screw held
 * comes off too, as [from, to] blow-up amounts. Until `from` the screw is out and what it held is
 * still in place, so its line back to its hole says something; by `to` it hovers right over that
 * part and the line is noise. A screw that names the part it holds goes by that part's own move.
 * For any other screw the part is taken to be in the next layer to leave; the screws of the last
 * layer hold on to the base, and their lines go as they arrive.
 */
function holdOf(plan: ExplodePlan, mover: { layer: number; start: number; span: number; host: number }): [number, number] {
  const host = plan.movers[mover.host];
  if (host) return [host.start + host.span * 0.25, host.start + host.span];
  const next = plan.layers[plan.layers.indexOf(mover.layer) + 1];
  if (next === undefined) return [Math.min(1, mover.start + mover.span * 0.5), 1];
  const after = plan.movers.filter((each) => each.layer === next);
  const from = Math.min(...after.map((each) => each.start));
  const to = Math.max(...after.map((each) => each.start + each.span));
  return [from + (to - from) * 0.25, to];
}

/** A soft round glow, bright in the middle and gone at the edge. */
function glowTexture(): CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  if (context) {
    const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.45, 'rgba(255,255,255,0.4)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
  }
  return new CanvasTexture(canvas);
}

/** Throws WebGLUnavailableError when the browser cannot draw 3D. */
export function createEngine(canvas: HTMLCanvasElement, options: EngineOptions = {}): Engine {
  let look = options.look ?? DEFAULT_LOOK;
  const stage = createStage(canvas, { look, forcedTier: options.forcedTier ?? null, rememberedTier: options.rememberedTier ?? null });
  const rig = createCameraRig(stage);
  const labels = createFloorLabels(look.floorLabel);
  stage.scene.add(labels.object3d);
  // The glow in the air round the selected part, for looks that have one. It sits just behind the
  // part, so it shows round its outline and not over it.
  const halo = new Sprite(new SpriteMaterial({ map: glowTexture(), blending: AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
  halo.name = 'selection-glow';
  halo.visible = false;
  halo.userData.noAO = true;
  halo.raycast = () => {};
  stage.scene.add(halo);
  const listeners: { [K in keyof EngineEvents]: Set<(payload: EngineEvents[K]) => void> } = {
    progress: new Set(),
    loaded: new Set(),
    select: new Set(),
    marker: new Set(),
    markSpots: new Set(),
    explode: new Set(),
    context: new Set(),
    look: new Set(),
    quality: new Set(),
    step: new Set(),
    marks: new Set(),
    bearing: new Set(),
    behind: new Set(),
  };
  const emit = <K extends keyof EngineEvents>(event: K, payload: EngineEvents[K]) => {
    for (const listener of listeners[event]) listener(payload);
  };

  let guide: OpenGuide | null = null;
  /** True while a still of a step is being drawn (see stepPicture): fades are where they end up at once. */
  let picturing = false;
  let selectedIndex: number | null = null;
  let loading: AbortController | null = null;
  let current: Promise<void> = Promise.resolve();
  let firstLoad = true;

  /** The parts as they are placed now, on screen axes. */
  const poseBounds = new Box3();
  /** The same plus the floor labels: what "the whole model" means to the camera. */
  const sceneBox = new Box3();
  const rootInverse = new Matrix4();
  const cadBox = new Box3();
  /** The parts that stand on the floor right now, on screen axes: where the low tier's stand-in shadow goes. */
  const groundBox = new Box3();
  /**
   * Every part's box as placed now, in the model's own (CAD) frame, six numbers each (lowest x, y,
   * z, then highest). It is what can stand in front of the floor words, and what "fit the whole
   * model" must keep in view.
   */
  let partBoxes = new Float64Array(0);
  /** Rises each time the parts' boxes were worked out again (parts moved, or another model): what was worked out from them is then out of date. */
  let boundsStamp = 0;
  /** True while building step by step: the step stage owns where parts are, and the blow-up stays at 0. */
  let building = false;
  /**
   * While building: the box of what is built so far and the box the step on show sweeps (six
   * numbers each, the model's own frame). They stand in for the parts' boxes when the camera fits
   * "the whole model", so nothing about a step grows with the number of parts.
   */
  const fitBoxes = new Float64Array(12);
  let fitCount = 0;
  // The camera fits the whole model on the parts' boxes: it asks how far they reach along four
  // directions (one cheap pass over the boxes, no corner is listed)...
  let reachIn = new Float64Array(12);
  rig.setModelReach((directions, out) => {
    const count = building ? fitCount : guide ? guide.parts.parts.length : 0;
    if (count === 0) return false;
    // The directions come on screen axes; the boxes are in the model's frame, so they are turned into it.
    const e = stage.modelRoot.matrixWorld.elements;
    if (reachIn.length < directions.length) reachIn = new Float64Array(directions.length);
    const many = Math.floor(directions.length / 3);
    for (let d = 0; d < many; d++) {
      const x = directions[d * 3] ?? 0;
      const y = directions[d * 3 + 1] ?? 0;
      const z = directions[d * 3 + 2] ?? 0;
      reachIn[d * 3] = (e[0] ?? 0) * x + (e[1] ?? 0) * y + (e[2] ?? 0) * z;
      reachIn[d * 3 + 1] = (e[4] ?? 0) * x + (e[5] ?? 0) * y + (e[6] ?? 0) * z;
      reachIn[d * 3 + 2] = (e[8] ?? 0) * x + (e[9] ?? 0) * y + (e[10] ?? 0) * z;
    }
    if (!reachOfBoxes(building ? fitBoxes : partBoxes, count, reachIn.length === many * 3 ? reachIn : reachIn.subarray(0, many * 3), out)) return false;
    // ...and where the model stands on the stage is added on.
    for (let d = 0; d < many; d++) out[d] = (out[d] ?? 0) + (e[12] ?? 0) * (directions[d * 3] ?? 0) + (e[13] ?? 0) * (directions[d * 3 + 1] ?? 0) + (e[14] ?? 0) * (directions[d * 3 + 2] ?? 0);
    return true;
  });
  // ...together with the FRONT and REAR words, which lie where the camera will see them.
  rig.setModelExtras((eye, add) => labels.cornersFor(eye, stage.camera.fov, stage.size().height, add));

  const partBounds = (index: number, out = new Box3()): Box3 => {
    if (!guide) return out.makeEmpty();
    return guide.store.boundsOf(index, out).applyMatrix4(stage.modelRoot.matrixWorld);
  };

  // Works out where everything is after parts have moved, and lets the light, the shadow, the
  // floor, the floor labels and the camera's limits follow. This runs on every frame of a blow-up,
  // so it is one pass over plain numbers: each part's assembled box slid by its offset.
  const refreshBounds = () => {
    if (!guide) return;
    boundsStamp++;
    const count = guide.parts.parts.length;
    const base = guide.assembledBoxes;
    const offsets = guide.offsets;
    if (partBoxes.length !== count * 6) {
      partBoxes = new Float64Array(count * 6);
      labels.setBlockers(partBoxes, rootInverse, guide.lifted);
    }
    // How high a point of the model's frame is above the floor of the stage.
    const e = stage.modelRoot.matrixWorld.elements;
    const upX = e[1] ?? 0;
    const upY = e[5] ?? 0;
    const upZ = e[9] ?? 0;
    const upAt = e[13] ?? 0;
    // The floor is where the assembled model stands; parts only ever leave it upwards or sideways.
    const nearFloor = guide.assembledHeight * GROUNDED_WITHIN;
    cadBox.makeEmpty();
    groundBox.makeEmpty();
    const all = cadBox;
    const grounded = groundBox;
    for (let index = 0; index < count; index++) {
      const at = index * 6;
      const x0 = (base[at] ?? 0) + (offsets[index * 3] ?? 0);
      const y0 = (base[at + 1] ?? 0) + (offsets[index * 3 + 1] ?? 0);
      const z0 = (base[at + 2] ?? 0) + (offsets[index * 3 + 2] ?? 0);
      const x1 = (base[at + 3] ?? 0) + (offsets[index * 3] ?? 0);
      const y1 = (base[at + 4] ?? 0) + (offsets[index * 3 + 1] ?? 0);
      const z1 = (base[at + 5] ?? 0) + (offsets[index * 3 + 2] ?? 0);
      partBoxes[at] = x0;
      partBoxes[at + 1] = y0;
      partBoxes[at + 2] = z0;
      partBoxes[at + 3] = x1;
      partBoxes[at + 4] = y1;
      partBoxes[at + 5] = z1;
      if (x0 < all.min.x) all.min.x = x0;
      if (y0 < all.min.y) all.min.y = y0;
      if (z0 < all.min.z) all.min.z = z0;
      if (x1 > all.max.x) all.max.x = x1;
      if (y1 > all.max.y) all.max.y = y1;
      if (z1 > all.max.z) all.max.z = z1;
      // The part's lowest point above the floor.
      const lowest = (upX > 0 ? x0 : x1) * upX + (upY > 0 ? y0 : y1) * upY + (upZ > 0 ? z0 : z1) * upZ + upAt;
      if (lowest > nearFloor) continue;
      if (x0 < grounded.min.x) grounded.min.x = x0;
      if (y0 < grounded.min.y) grounded.min.y = y0;
      if (z0 < grounded.min.z) grounded.min.z = z0;
      if (x1 > grounded.max.x) grounded.max.x = x1;
      if (y1 > grounded.max.y) grounded.max.y = y1;
      if (z1 > grounded.max.z) grounded.max.z = z1;
    }
    // Onto screen axes: two boxes are turned, not every part's.
    if (cadBox.isEmpty()) poseBounds.makeEmpty();
    else poseBounds.copy(cadBox).applyMatrix4(stage.modelRoot.matrixWorld);
    if (!groundBox.isEmpty()) groundBox.applyMatrix4(stage.modelRoot.matrixWorld);
    stage.setContentBounds(poseBounds, groundBox);
    labels.place(poseBounds, guide.axes, stage.floorY());
    labels.include(sceneBox.copy(poseBounds));
    rig.setBounds(sceneBox);
  };

  // While the camera is still holding the framing it was given, that framing follows what moved.
  const followPose = () => {
    const subject = rig.framedSubject();
    if (subject === 'model') rig.follow(sceneBox);
    else if (subject === 'part' && selectedIndex !== null) rig.follow(partBounds(selectedIndex));
  };

  // ---- Blow-up ----

  let amount = 0;
  let run: { from: number; to: number; startMs: number; ms: number; show: boolean } | null = null;
  /** Sends the camera to the marked parts again as it was last asked to, once the blow-up that is playing has ended; null when it was asked while nothing moved. */
  let markAgain: (() => void) | null = null;
  /** Frames the marked parts once more, as frameParts() was last asked to; null while nothing is marked. */
  let markRedo: (() => void) | null = null;
  /** How far apart the model stood when frameParts() last chose its place (NaN: it was still moving by itself). */
  let markRedoAmount = Number.NaN;
  let markPoseTimer = 0;
  let autoplay: AutoplayState = 'none';
  let autoplayTimer = 0;
  let autoplayReadyAt: number | null = null;
  let autoplayStartedAt: number | null = null;
  let autoplayEndedAt: number | null = null;
  let stopWaitingForView: (() => void) | null = null;

  const explodeState = (): ExplodeState => ({ amount, moving: run !== null, available: (guide?.plan.movers.length ?? 0) > 0, autoplay });
  let lastExplode = '';
  const emitExplode = () => {
    const state = explodeState();
    const key = `${state.amount}|${state.moving}|${state.available}|${state.autoplay}`;
    if (key === lastExplode) return;
    lastExplode = key;
    emit('explode', state);
  };

  /**
   * How far open the model stands, 0 to 1: the share of the height it gains when blown apart that
   * it has gained so far. The camera's angled view swings with this, not with the slider: once the
   * model has stopped growing the camera has arrived, and stays where it is while the parts inside
   * go on moving. (Swinging on to the end of the slider brought the camera closer again while
   * nothing grew: the picture breathed out and in.) It follows from the pose alone. A blow-up that
   * hardly gains any height goes by the slider.
   */
  const openness = (): number => {
    if (!guide) return 0;
    const gain = guide.apartHeight - guide.closedHeight;
    if (!(gain > guide.closedHeight * 0.25) || poseBounds.isEmpty()) return amount;
    return MathUtils.clamp((poseBounds.max.y - poseBounds.min.y - guide.closedHeight) / gain, 0, 1);
  };

  // The one place the pose is set: the same amount always gives the same pose.
  const applyPose = (next: number) => {
    if (!guide) return;
    const to = clampAmount(next);
    if (to === amount) return;
    amount = to;
    poseChangedAt = performance.now();
    poseAt(guide.plan, amount, guide.offsets);
    guide.store.setOffsets(guide.offsets);
    guide.trails.update(guide.offsets, amount);
    stage.setApart(amount);
    placeHalo.stale = true;
    refreshBounds();
    rig.setApart(openness());
    followPose();
    // While the camera holds marked parts ("Write the steps"), they are framed again once the model has stopped moving.
    if (markRedo !== null && !markPoseTimer) markPoseTimer = window.setTimeout(markPoseRest, MARK_POSE_REST_MS);
    stage.invalidate();
  };

  /**
   * The model was blown apart or put together (the slider, the two buttons) while the camera holds
   * marked parts: the place it took was chosen for where the parts stood then. Once the model has
   * stopped moving, the camera goes to the marked parts once more, by the same rule (frameParts).
   * One timer, started when the pose changes; nothing runs at rest.
   */
  const markPoseRest = () => {
    markPoseTimer = 0;
    if (!guide || building || markRedo === null || markedParts.length === 0 || rig.framedSubject() !== MARKED_SUBJECT) return;
    const wait = MARK_POSE_REST_MS - (performance.now() - poseChangedAt);
    if (run || wait > 0) {
      markPoseTimer = window.setTimeout(markPoseRest, Math.max(wait, 50));
      return;
    }
    // (Chosen for the model as it stands now: nothing to do.)
    if (amount === markRedoAmount) return;
    markRedo();
  };

  const startRun = (to: number, ms: number, show: boolean) => {
    stage.wake();
    run = { from: amount, to: clampAmount(to), startMs: performance.now(), ms, show };
    stage.invalidate();
  };

  /** Stops whatever is moving the blow-up by itself, leaving it where it is. */
  const stopRun = () => {
    window.clearTimeout(autoplayTimer);
    autoplayTimer = 0;
    stopWaitingForView?.();
    stopWaitingForView = null;
    const wasShow = autoplay === 'waiting' || (run?.show ?? false);
    run = null;
    markAgain = null;
    if (wasShow) autoplay = 'stopped';
  };

  const removeRunTicker = stage.addTicker((now) => {
    if (!run || !guide) return false;
    const active = run;
    const progress = active.ms <= 0 ? 1 : MathUtils.clamp((now - active.startMs) / active.ms, 0, 1);
    applyPose(progress >= 1 ? active.to : active.from + (active.to - active.from) * progress);
    if (progress >= 1) {
      run = null;
      if (active.show) {
        autoplay = 'finished';
        autoplayEndedAt = performance.now();
      }
      // The camera went to marked parts while they were still moving: now that they stand, it goes to them again (see frameParts).
      const again = markAgain;
      markAgain = null;
      if (again && markedParts.length > 0 && rig.framedSubject() === MARKED_SUBJECT) again();
    }
    emitExplode();
    return run !== null;
  });

  // Any key, pointer, wheel or click input stops the blow-up that plays by itself, where it is.
  // (A click on Replay stops the old run here, before the button's own handler starts the new one.)
  const onInput = (event: Event) => {
    stage.wake();
    if (autoplay !== 'waiting' && !run?.show) return;
    // A key that is still held down (the Enter that pressed Replay) is not a new input.
    if (event instanceof KeyboardEvent && event.repeat) return;
    stopRun();
    emitExplode();
  };
  for (const name of INPUT_EVENTS) window.addEventListener(name, onInput, { capture: true, passive: true });
  // A drag can go on for a long time after the press that started it. A pointer that merely
  // passes over the page is not the person doing something.
  const onPointerMove = (event: PointerEvent) => stage.pointerMoved(event.buttons !== 0);
  window.addEventListener('pointermove', onPointerMove, { capture: true, passive: true });

  // Starts the blow-up that plays by itself after a guide has loaded. With `wanted` false (the
  // guide was opened straight at a step) nothing plays: the model simply stands there assembled.
  const beginAutoplay = (wanted = true) => {
    stopRun();
    autoplayReadyAt = performance.now();
    autoplayStartedAt = null;
    autoplayEndedAt = null;
    const isFirst = firstLoad;
    firstLoad = false;
    if (!guide || guide.plan.movers.length === 0) {
      autoplay = 'none';
      return;
    }
    if (!wanted || prefersReducedMotion()) {
      autoplay = 'off';
      return;
    }
    // On the first load the whole thing has to be over within ten seconds of the page starting to
    // load (performance.now() counts from then), so a slow download leaves a shorter blow-up...
    const { holdMs: hold, playMs: ms } = planAutoplay(performance.now(), isFirst);
    if (ms <= 0) {
      // ...and a very slow one leaves no time for any: the model is shown blown apart at once.
      applyPose(1);
      autoplay = 'finished';
      autoplayStartedAt = autoplayEndedAt = performance.now();
      return;
    }
    autoplay = 'waiting';
    const play = () => {
      stopWaitingForView = null;
      if (autoplay !== 'waiting') return;
      autoplay = 'playing';
      autoplayStartedAt = performance.now();
      startRun(1, ms, true);
      emitExplode();
    };
    autoplayTimer = window.setTimeout(() => {
      autoplayTimer = 0;
      if (autoplay !== 'waiting') return;
      // A page opened in a background tab draws nothing; start when the person can see it.
      if (document.visibilityState !== 'hidden') return play();
      const onVisible = () => {
        if (document.visibilityState === 'hidden') return;
        document.removeEventListener('visibilitychange', onVisible);
        play();
      };
      document.addEventListener('visibilitychange', onVisible);
      stopWaitingForView = () => document.removeEventListener('visibilitychange', onVisible);
    }, hold);
  };

  // ---- Selection, framing and the mark ----

  // Keeps the viewing direction (unless the part cannot be seen plainly from there, see LIFT_TRIES,
  // or the close-up would show nothing but the part, see LANDMARK_VIEWS) and only moves in on the
  // part, with some of the model still around it: room for nearly twice the part, at least
  // SELECT_CONTEXT of the model, never more than all of it. A small part is brought closer than
  // that, until it is a comfortable size on screen: never more than a share of the free area (see
  // spanTarget), so its surroundings stay in view; and a long part is kept from filling the view
  // (see SELECT_SPAN_MOST).
  const cadRight = new Vector3();
  const cadUp = new Vector3();
  const partFraming = (index: number, bounds: Box3): FrameOptions => {
    const store = guide?.store;
    const modelSize = guide?.assembledSize ?? 1;
    // The closest the camera comes: room for nearly twice the part, and never less than a good share of the machine.
    const roomSize = Math.min(modelSize, Math.max(bounds.getSize(new Vector3()).length() * SELECT_ROOM, modelSize * SELECT_NEAR));
    return {
      minSize: Math.max(modelSize * SELECT_CONTEXT, roomSize),
      minSpanPx: SELECT_SPAN_PX,
      roomSize,
      maxSpanShare: SELECT_SPAN_MOST,
      maxSize: modelSize,
      // The part's real width and height as the camera will see it, not the size of its box.
      measure: (right, up) => (store ? Math.max(...store.extentAlong(index, [cadRight.copy(right).transformDirection(rootInverse), cadUp.copy(up).transformDirection(rootInverse)])) : 0),
      subject: 'part',
    };
  };
  const framePart = (index: number): void => {
    if (!guide) return;
    const bounds = partBounds(index);
    rig.frameBox(bounds, partFraming(index, bounds));
  };

  // How wide and tall a part is on the canvas, in CSS pixels, measured on its real surface (its
  // box would overstate a small round part by about half). Null when it is behind the camera.
  const viewRight = new Vector3();
  const viewUp = new Vector3();
  const viewForward = new Vector3();
  const middle = new Vector3();
  const spotBox = new Box3();
  const screenSpan = (index: number): { width: number; height: number } | null => {
    if (!guide) return null;
    const camera = stage.camera;
    camera.updateMatrixWorld();
    viewRight.setFromMatrixColumn(camera.matrixWorld, 0).transformDirection(rootInverse);
    viewUp.setFromMatrixColumn(camera.matrixWorld, 1).transformDirection(rootInverse);
    const [across = 0, upward = 0] = guide.store.extentAlong(index, [viewRight, viewUp]);
    // How far in front of the camera the part's middle is.
    const depth = partBounds(index, spotBox).getCenter(middle).sub(camera.position).dot(camera.getWorldDirection(viewForward));
    if (!(depth > 0)) return null;
    const { height } = stage.size();
    return { width: spanAtDistance(across, depth, camera.fov, height), height: spanAtDistance(upward, depth, camera.fov, height) };
  };

  // How big a part would be drawn from where a framing puts the camera: the area, in CSS pixels
  // squared, of the upright frame round it on the picture. Measured on its real surface.
  const shownForward = new Vector3();
  const shownRight = new Vector3();
  const shownUp = new Vector3();
  const shownSize = (index: number, framing: Framing): number => {
    if (!guide) return 0;
    shownForward.copy(framing.target).sub(framing.position);
    const far = shownForward.length();
    if (!(far > 1e-6)) return 0;
    shownForward.divideScalar(far);
    shownRight.crossVectors(shownForward, guide.axes.up);
    // Straight down (or up): any direction across will do.
    if (shownRight.lengthSq() < 1e-8) shownRight.copy(guide.axes.right);
    shownRight.normalize();
    shownUp.crossVectors(shownRight, shownForward).normalize();
    const depth = partBounds(index, spotBox).getCenter(middle).sub(framing.position).dot(shownForward);
    if (!(depth > 0)) return 0;
    const [across = 0, upward = 0] = guide.store.extentAlong(index, [shownRight.transformDirection(rootInverse), shownUp.transformDirection(rootInverse)]);
    const { height } = stage.size();
    return spanAtDistance(across, depth, stage.camera.fov, height) * spanAtDistance(upward, depth, stage.camera.fov, height);
  };

  // Where a part is on the canvas, and the circle round that point that holds it.
  const centre = new Vector3();
  const spotOf = (index: number): ScreenSpot => {
    const { width, height } = stage.size();
    stage.camera.updateMatrixWorld();
    partBounds(index, spotBox).getCenter(centre).project(stage.camera);
    const x = ((centre.x + 1) / 2) * width;
    const y = ((1 - centre.y) / 2) * height;
    const visible = Math.abs(centre.x) <= 1 && Math.abs(centre.y) <= 1 && centre.z > -1 && centre.z < 1;
    const span = visible ? screenSpan(index) : null;
    return { x, y, radius: span ? Math.hypot(span.width, span.height) / 2 : 0, visible };
  };

  // The page's ring round the selected part is told where the part is after every drawn frame, and
  // only when that changed. A part that has been blown out is ringed where it is now.
  let lastMarker = '';
  const emitMarker = () => {
    // A selected part that is not drawn (it is fitted by a later step) has no place on the picture.
    const spot = guide && selectedIndex !== null && guide.store.isVisible(selectedIndex) ? spotOf(selectedIndex) : null;
    const key = spot ? `${spot.x.toFixed(1)},${spot.y.toFixed(1)},${spot.radius.toFixed(1)},${spot.visible}` : '';
    if (key === lastMarker) return;
    lastMarker = key;
    emit('marker', spot);
  };
  const removeFrameListener = stage.onFrame(emitMarker);

  // ---- Marking several parts ("Write the steps") ----

  /** The side the marked parts are looked at from while the camera goes from one set to the next: the author's own view when the first set was framed. */
  let markRest: Vector3 | null = null;
  /** Who is handed a click on a part before it selects (see takeClicks). */
  let clickTaker: ((id: string) => boolean) | null = null;
  /** The marked parts, in the order they were asked for. */
  let markedParts: number[] = [];
  /**
   * What each ring goes round: the parts of one piece (one part, or the several parts of a
   * ready-built piece). Only the first MARK_SPOTS pieces are kept: no more rings are drawn.
   */
  let markedRings: number[][] = [];
  /** For each of those pieces: true when it is thin (every part of it is a cable). Worked out when the marks change. */
  let markedThin: boolean[] = [];
  /** The box round each piece of several parts, in the model's own frame (six numbers each), as the parts stood at `ringBoxesAt`. */
  const ringBoxes = new Float64Array(MARK_SPOTS * 6);
  let ringBoxesAt = -1;
  let lastRings = '';
  const ringCentre = new Vector3();
  const ringSpot = new Vector3();
  const ringBox = new Box3();
  const ringSize = new Vector3();
  const ringForward = new Vector3();
  // The box round every piece of several parts, from the parts' own boxes as they are placed now.
  // Worked out when the marks change and when parts have moved (boundsStamp), never on a frame in
  // which only the camera moved.
  const refreshRingBoxes = () => {
    ringBoxesAt = boundsStamp;
    if (!guide) return;
    for (let i = 0; i < markedRings.length; i++) {
      const group = markedRings[i] ?? [];
      const at = i * 6;
      ringBoxes.fill(Infinity, at, at + 3);
      ringBoxes.fill(-Infinity, at + 3, at + 6);
      if (group.length < 2) continue;
      for (const index of group) {
        if (!guide.store.isVisible(index)) continue;
        const from = index * 6;
        for (let axis = 0; axis < 3; axis++) {
          const low = partBoxes[from + axis] ?? Infinity;
          const high = partBoxes[from + 3 + axis] ?? -Infinity;
          if (low < (ringBoxes[at + axis] ?? Infinity)) ringBoxes[at + axis] = low;
          if (high > (ringBoxes[at + 3 + axis] ?? -Infinity)) ringBoxes[at + 3 + axis] = high;
        }
      }
    }
  };
  // ---- A marked piece that is behind another part ----
  //
  // A ring is drawn at the middle of its piece. When something else stands there as the camera
  // sees it, the ring would sit on that other part and seem to say the piece is in it. So each
  // ringed piece is asked once whether its middle is in sight, and the page draws the ring of one
  // that is not as "behind" (dashed), and says how many are. One line of sight per piece, tried
  // against the parts' boxes first; asked when the marks change and when the picture has come to
  // rest from another side, never on a frame and never while the view is being moved.

  /** For each ringed piece (by its place in markedRings): how it is seen, as last looked at (IN_SIGHT, ON_A_SPOT or BEHIND: see pieceSight). */
  const markState = new Uint8Array(MARK_SPOTS);
  /** For a piece that is in sight on a spot: how far that spot is from the middle of the piece (three numbers each, on the world's axes). */
  const markSpotOff = new Float64Array(MARK_SPOTS * 3);
  /** True while the parts in front of the marked pieces that are behind are drawn faint (see frameParts). */
  let markFaint = false;
  /** The view and the marks that was looked at for. */
  let markBehindView = '';
  let markBehindTimer = 0;
  /** Where the camera will stand once the move frameParts() last started is over; null before the first one. */
  let markFlyTo: Vector3 | null = null;
  /** Rises whenever what is ringed changes. */
  let markStamp = 0;
  /** One flag per part of the model: 1 for the parts of the piece that is being looked at. */
  let ownFlags = new Uint8Array(0);
  const behindBox = new Box3();
  const behindOne = new Box3();
  const behindMiddle = new Vector3();
  /** The parts a line of sight met, and how far off (see lineStopped). */
  const stoppers: { part: number; distance: number }[] = [];
  /** Whether the line of sight lineStopped() last looked along met the piece itself before it reached its target (false: the target is in a hollow of the piece, or beside it). */
  let lineMetOwn = false;
  /**
   * True when a line of sight from `eye` to `target` (points of the world) meets a part that is
   * drawn, on its real surface, before it meets the piece that is being looked at (the parts
   * flagged in ownFlags) or reaches the target. One pass over the parts' boxes; only a part whose
   * box the line touches is tried on its real surface. `friends`: parts that do not count.
   * `into`: gets every part that stops the line.
   */
  const lineStopped = (eye: Vector3, target: Vector3, friends: Uint8Array | null, into: Set<number> | null = null): boolean => {
    if (!guide) return false;
    const store = guide.store;
    const count = partBoxes.length / 6;
    const reach = sight.copy(target).sub(eye).length();
    if (reach < 1e-6) return false;
    ghostRay.set(eye, sight.divideScalar(reach));
    ghostRay.near = 0;
    ghostRay.far = reach;
    lineFrom.copy(eye).applyMatrix4(rootInverse);
    lineTo.copy(eye).addScaledVector(sight, reach).applyMatrix4(rootInverse);
    // Where the line first meets the piece itself (if it does before the target), and where it first meets anything else.
    let own = reach;
    let other = Infinity;
    stoppers.length = 0;
    for (let index = 0; index < count; index++) {
      const mine = ownFlags[index] === 1;
      if (!mine && friends !== null && friends[index] === 1) continue;
      if (!store.isVisible(index) || !lineMeetsBox(partBoxes, index * 6, lineFrom, lineTo, BOX_SLACK)) continue;
      sightHits.length = 0;
      store.castAt(index, ghostRay, sightHits);
      let nearest = Infinity;
      for (const hit of sightHits) nearest = Math.min(nearest, hit.distance);
      if (nearest === Infinity) continue;
      if (mine) own = Math.min(own, nearest);
      else {
        other = Math.min(other, nearest);
        if (into) stoppers.push({ part: index, distance: nearest });
      }
    }
    if (into) for (const each of stoppers) if (each.distance < own - MARK_BEHIND_SHORT) into.add(each.part);
    lineMetOwn = own < reach - 1e-6;
    return other < own - MARK_BEHIND_SHORT;
  };
  const spotWay = new Vector3();
  const spotRight = new Vector3();
  const spotUp = new Vector3();
  const spotAim = new Vector3();
  /**
   * True when a mark can stand on `point`, a spot of the surface of the piece that is being looked
   * at (the parts flagged in ownFlags): the piece is the first thing a line of sight meets one
   * pixel to the left of it, to the right, above and below. A spot on the very outline of the
   * piece, or one seen through a gap of a part in front, is none: the mark's place is rounded to
   * a tenth of a pixel, and would then stand on the other part.
   */
  const spotHolds = (eye: Vector3, point: Vector3, friends: Uint8Array | null): boolean => {
    spotWay.copy(point).sub(eye);
    const reach = spotWay.length();
    if (reach < 1e-6) return false;
    spotWay.divideScalar(reach);
    const perMm = spanAtDistance(1, reach, stage.camera.fov, stage.size().height);
    if (!(perMm > 0) || !Number.isFinite(perMm)) return true;
    const step = MARK_SPOT_CLEAR_PX / perMm;
    spotRight.set(0, 1, 0).cross(spotWay);
    if (spotRight.lengthSq() < 1e-8) spotRight.set(1, 0, 0);
    spotRight.normalize();
    spotUp.crossVectors(spotWay, spotRight);
    for (let side = 0; side < 4; side++) {
      // (A little beyond the spot's own depth: beside it the surface of a round piece lies further off.)
      spotAim.copy(point).addScaledVector(side < 2 ? spotRight : spotUp, side % 2 === 0 ? step : -step).addScaledVector(spotWay, MARK_SPOT_DEEPER);
      if (lineStopped(eye, spotAim, friends) || !lineMetOwn) return false;
    }
    return true;
  };
  /** A piece as the camera sees it: its middle is in sight; or its middle is covered but enough of it is in sight; or it is behind other parts. */
  const IN_SIGHT = 0;
  const ON_A_SPOT = 1;
  const BEHIND = 2;
  /** In sight, and the middle of its box is not on the piece (a cable, a bracket, a tub): a ring goes round it as for any piece, but a pin would stand on whatever is seen through it. */
  const IN_SIGHT_HOLLOW = 3;
  /**
   * How a piece (the parts `group`) is seen from `eye` (a point of the world). ONE rule, whatever
   * the size of the piece and wherever it is asked from: the marks are drawn by it, and the camera
   * chooses its side by it (see frameParts).
   *
   * Its middle is in sight (IN_SIGHT): the mark goes there. A piece whose middle is hollow (a
   * tub) is asked about that middle: what stands inside it is not in front of it. When `spot` is
   * asked for and the line of sight to the middle does not meet the piece at all
   * (IN_SIGHT_HOLLOW), `spot` gets how far from the middle the nearest spot of its surface is that
   * is in sight: a pin for this piece goes there, on the piece, not on what is seen through it.
   *
   * Its middle is covered (a board with a cover over it, a screw whose shank is behind an edge):
   * lines of sight go to a few spots on its surface (of its first, middle and last part when it
   * has more than three). When at least MARK_BIG_SEEN of them get through and a mark can stand on
   * one of those (see spotHolds), the piece is in sight (ON_A_SPOT) and the mark goes on the
   * nearest such spot to its middle: `spot` gets how far that is from the middle. A mark on the
   * middle would sit on the part in front.
   *
   * Else it is behind other parts (BEHIND). `inFront` then gets the parts that cover its middle.
   *
   * `friends`: one flag per part; a part flagged 1 does not count as standing in front. They are
   * the other marked parts: a mark that sits on a neighbour of the same row (one memory module
   * before the next) says nothing wrong, and sixteen modules in a row are not "behind other parts".
   * `quick`: only the middle is asked (IN_SIGHT or BEHIND).
   */
  const pieceSight = (group: readonly number[], eye: Vector3, friends: Uint8Array | null, spot: Vector3 | null = null, inFront: Set<number> | null = null, quick = false): number => {
    if (!guide) return IN_SIGHT;
    const store = guide.store;
    const count = partBoxes.length / 6;
    behindBox.makeEmpty();
    for (const index of group) if (store.isVisible(index)) behindBox.union(partBounds(index, behindOne));
    if (behindBox.isEmpty()) return IN_SIGHT;
    behindBox.getCenter(behindMiddle);
    if (ownFlags.length !== count) ownFlags = new Uint8Array(count);
    for (const index of group) ownFlags[index] = 1;
    let state = IN_SIGHT;
    const stopped = lineStopped(eye, behindMiddle, friends);
    const hollow = !stopped && !lineMetOwn;
    if (!quick && (stopped || (hollow && spot !== null))) {
      // The spots of its surface that are in sight, nearest to its middle first.
      const parts = group.length <= MARK_SIGHT_PARTS ? group : [group[0] ?? -1, group[Math.floor(group.length / 2)] ?? -1, group[group.length - 1] ?? -1];
      let tried = 0;
      const through: { point: Vector3; off: number }[] = [];
      for (const index of parts) {
        if (!store.isVisible(index)) continue;
        for (const point of store.samplePoints(index, MARK_BIG_POINTS)) {
          tried += 1;
          point.applyMatrix4(stage.modelRoot.matrixWorld);
          if (!lineStopped(eye, point, friends)) through.push({ point, off: point.distanceToSquared(behindMiddle) });
        }
      }
      through.sort((a, b) => a.off - b.off);
      // The first of them a mark can stand on: the piece is what is seen there, and a pixel to every side of it (see spotHolds).
      const place = stopped && !(tried > 0 && through.length / tried >= MARK_BIG_SEEN) ? undefined : through.find((each) => spotHolds(eye, each.point, friends));
      if (place) {
        state = stopped ? ON_A_SPOT : IN_SIGHT_HOLLOW;
        spot?.copy(place.point).sub(behindMiddle);
      } else if (stopped) {
        // Too little of it is in sight, or what is in sight is seen through the gaps of a part in front (a grille): behind other parts.
        state = BEHIND;
        if (inFront) lineStopped(eye, behindMiddle, friends, inFront);
      }
    } else if (stopped) state = BEHIND;
    for (const index of group) ownFlags[index] = 0;
    return state;
  };
  /** What tells one set of pieces from another: the first part of each of the first MARK_SPOTS, in order of their place in the model. */
  const piecesKey = (groups: readonly (readonly number[])[]): string =>
    groups
      .slice(0, MARK_SPOTS)
      .map((group) => group[0] ?? -1)
      .sort((a, b) => a - b)
      .join(',');
  /** The parts that are drawn faint because they stand in front of marked pieces that no side shows (see frameParts). */
  let markGhosts = new Set<number>();
  /** The pieces (see piecesKey) for which the parts in front are drawn faint while they are the marked ones; '' for none. */
  let markFadeKey = '';
  const setMarkGhosts = (next: Set<number>) => {
    if (next.size === markGhosts.size && [...next].every((index) => markGhosts.has(index))) return;
    markGhosts = next;
    mergeGhosts();
  };
  const markSpotAt = new Vector3();
  /**
   * Looks how each ringed piece is seen from where the camera is now (in sight, in sight on a
   * spot, or behind another part), and tells the page when that changed. `now`: at once (the marks
   * have just changed). Else only once the picture has been at rest for MARK_BEHIND_AFTER_MS: a
   * view that is being dragged or flown "comes to rest" after every frame, and nothing is looked
   * at while it does, so a frame of a drag costs the same however many parts the model has.
   */
  const lookBehindMarks = (now = false) => {
    window.clearTimeout(markBehindTimer);
    markBehindTimer = 0;
    if (!guide || building || markedRings.length === 0) {
      if (guide) setMarkGhosts(new Set());
      return;
    }
    if (!now) {
      markBehindTimer = window.setTimeout(() => lookBehindMarks(true), MARK_BEHIND_AFTER_MS);
      return;
    }
    // While the camera is on its way to marked parts (see frameParts), the place it is going to is
    // what counts: the marks then have the right edge when it gets there, and do not change after it.
    const landing = markFlyTo !== null && rig.flying() && rig.framedSubject() === MARKED_SUBJECT;
    const position = landing && markFlyTo ? markFlyTo : stage.camera.position;
    const { quaternion } = stage.camera;
    const key = `${markStamp}|${markFadeKey}|${boundsStamp}|${position.x.toFixed(2)},${position.y.toFixed(2)},${position.z.toFixed(2)}|${landing ? 'landing' : `${quaternion.x.toFixed(4)},${quaternion.y.toFixed(4)},${quaternion.z.toFixed(4)}`}`;
    if (key === markBehindView) return;
    markBehindView = key;
    stage.modelRoot.updateMatrixWorld(true);
    const many = Math.min(markedRings.length, MARK_SPOTS);
    // The parts in front are drawn faint only for the pieces the camera went to and could find no side for, and
    // only while it holds the place it took for them: a view the author has turned by hand is left as it is.
    const inFront = markFadeKey !== '' && markFadeKey === piecesKey(markedRings) && rig.framedSubject() === MARKED_SUBJECT ? new Set<number>() : null;
    for (let i = 0; i < many; i++) {
      const state = pieceSight(markedRings[i] ?? [], position, guide.styler.state.marked ?? null, markSpotAt, inFront);
      markState[i] = state;
      if (state === ON_A_SPOT || state === IN_SIGHT_HOLLOW) markSpotAt.toArray(markSpotOff, i * 3);
    }
    markFaint = inFront !== null && inFront.size > 0;
    setMarkGhosts(inFront ?? new Set());
    // (The page is told at once, and only when something changed: nothing has to be drawn again for a mark to change its edge.)
    emitRings();
  };

  /** The part a line from `eye` along `direction` (a unit vector) meets first on its real surface, and how far off; null when it meets none that is drawn. */
  const firstSeen = (eye: Vector3, direction: Vector3, far: number): { part: number; distance: number } | null => {
    if (!guide) return null;
    const store = guide.store;
    const count = partBoxes.length / 6;
    ghostRay.set(eye, direction);
    ghostRay.near = 0;
    ghostRay.far = far;
    lineFrom.copy(eye).applyMatrix4(rootInverse);
    lineTo.copy(eye).addScaledVector(direction, far).applyMatrix4(rootInverse);
    let nearest = Infinity;
    let first = -1;
    for (let other = 0; other < count; other++) {
      if (!store.isVisible(other) || !lineMeetsBox(partBoxes, other * 6, lineFrom, lineTo, BOX_SLACK)) continue;
      sightHits.length = 0;
      store.castAt(other, ghostRay, sightHits);
      for (const hit of sightHits) {
        if (hit.distance < nearest) {
          nearest = hit.distance;
          first = other;
        }
      }
    }
    return first < 0 ? null : { part: first, distance: nearest };
  };
  /** One flag per part of the model: 1 for the parts frameParts() is bringing into view. */
  let framedFlags = new Uint8Array(0);
  /** One flag per part of the model: 1 for the parts of the pieces frameParts() counts (the row the author is asked about). */
  let pieceFlags = new Uint8Array(0);
  /** What frameParts() last counted from each side it tried (see markSides). */
  let lastSides: { plain: number; front: number; chosen: boolean; whole: boolean; seen?: number; focus?: boolean }[] = [];
  /** Where frameParts() last sent the camera: for which pieces (see piecesKey), from which side, how many times further back than the closest place allowed, and to where. */
  let lastMark: { key: string; direction: Vector3; back: number; position: Vector3 } | null = null;
  /** How much of the free area was filled by what stands in front from the closest place frameParts() last allowed, how many times further back it then stood, and how much is filled from there (see markStand). */
  let lastStand = { front: 0, stoodBack: 1, frontThen: 0, plainThen: 0, away: 0 };
  const frontAim = new Vector3();
  /**
   * The share of the free area, as `lens` sees it, in which the first thing seen is a part that
   * is not being framed and stands nearer than `before` (how far off the nearest framed piece is):
   * what stands in front of all of them. What the camera sees first is asked at each spot of a small
   * grid (MARK_FRONT_GRID); once per side that frameParts() tries.
   */
  const frontShare = (lens: PerspectiveCamera | null, before: number): number => {
    if (!guide || !lens || !(before > 0)) return 0;
    const { width, height } = stage.size();
    const covered = rig.insets();
    const left = covered.left;
    const right = width - covered.right;
    const top = covered.top;
    const bottom = height - covered.bottom;
    if (!(right > left && bottom > top)) return 0;
    let front = 0;
    for (let row = 0; row < MARK_FRONT_GRID.down; row++) {
      for (let column = 0; column < MARK_FRONT_GRID.across; column++) {
        const x = left + ((right - left) * (column + 0.5)) / MARK_FRONT_GRID.across;
        const y = top + ((bottom - top) * (row + 0.5)) / MARK_FRONT_GRID.down;
        frontAim.set((x / width) * 2 - 1, 1 - (y / height) * 2, 0.5).unproject(lens).sub(lens.position).normalize();
        // (Only as far as the nearest framed piece: nothing beyond it stands in front of them all.)
        const first = firstSeen(lens.position, frontAim, before);
        if (first !== null && framedFlags[first.part] !== 1) front += 1;
      }
    }
    return front / (MARK_FRONT_GRID.across * MARK_FRONT_GRID.down);
  };

  // Where the rings go. The work is the same for 30 parts or 3,000: at most MARK_SPOTS pieces are
  // looked at, each by its box alone (a ring does not need the part's real outline).
  const emitRings = () => {
    if (!guide || markedParts.length === 0) {
      if (lastRings === '') return;
      lastRings = '';
      emit('markSpots', []);
      return;
    }
    if (ringBoxesAt !== boundsStamp) refreshRingBoxes();
    const { width, height } = stage.size();
    const camera = stage.camera;
    camera.updateMatrixWorld();
    camera.getWorldDirection(ringForward);
    const rings: { id: string; spot: ScreenSpot; behind: boolean; onSpot: boolean; faint: boolean; pin?: { x: number; y: number }; thin?: boolean }[] = [];
    let key = '';
    const many = Math.min(markedRings.length, MARK_SPOTS);
    for (let i = 0; i < many; i++) {
      const group = markedRings[i] ?? [];
      const index = group[0] ?? -1;
      const id = guide.parts.parts[index]?.id;
      if (id === undefined) continue;
      if (group.length < 2) {
        if (!guide.store.isVisible(index)) continue;
        partBounds(index, ringBox);
      } else {
        // A piece of several parts: the one box round all of them.
        const at = i * 6;
        if (!((ringBoxes[at] ?? Infinity) <= (ringBoxes[at + 3] ?? -Infinity))) continue;
        ringBox.min.set(ringBoxes[at] ?? 0, ringBoxes[at + 1] ?? 0, ringBoxes[at + 2] ?? 0);
        ringBox.max.set(ringBoxes[at + 3] ?? 0, ringBoxes[at + 4] ?? 0, ringBoxes[at + 5] ?? 0);
        ringBox.applyMatrix4(stage.modelRoot.matrixWorld);
      }
      ringBox.getCenter(ringCentre);
      const across = ringBox.getSize(ringSize).length();
      // A piece whose middle is covered and that is in sight all the same: the mark goes on the spot of it that was found in sight.
      const onSpot = markState[i] === ON_A_SPOT;
      // A piece whose middle is not on the piece itself: where a pin for it stands (a ring goes round its middle all the same).
      let pin: { x: number; y: number } | undefined;
      if (markState[i] === IN_SIGHT_HOLLOW) {
        ringSpot.set(ringCentre.x + (markSpotOff[i * 3] ?? 0), ringCentre.y + (markSpotOff[i * 3 + 1] ?? 0), ringCentre.z + (markSpotOff[i * 3 + 2] ?? 0)).project(camera);
        pin = { x: ((ringSpot.x + 1) / 2) * width, y: ((1 - ringSpot.y) / 2) * height };
      }
      if (onSpot) ringCentre.set(ringCentre.x + (markSpotOff[i * 3] ?? 0), ringCentre.y + (markSpotOff[i * 3 + 1] ?? 0), ringCentre.z + (markSpotOff[i * 3 + 2] ?? 0));
      const depth = ringSize.copy(ringCentre).sub(camera.position).dot(ringForward);
      ringCentre.project(camera);
      const x = ((ringCentre.x + 1) / 2) * width;
      const y = ((1 - ringCentre.y) / 2) * height;
      const visible = depth > 0 && Math.abs(ringCentre.x) <= 1 && Math.abs(ringCentre.y) <= 1 && ringCentre.z > -1 && ringCentre.z < 1;
      const radius = visible ? (spanAtDistance(across, depth, camera.fov, height) / 2) * MARK_BOX_SHARE : 0;
      const behind = visible && markState[i] === BEHIND;
      const faint = behind && markFaint;
      rings.push({ id, spot: { x, y, radius, visible }, behind, onSpot: visible && onSpot, faint, ...(pin && visible ? { pin } : {}), ...(markedThin[i] ? { thin: true } : {}) });
      key += `${index}:${x.toFixed(1)},${y.toFixed(1)},${radius.toFixed(1)},${visible},${behind},${onSpot},${faint},${pin ? `${pin.x.toFixed(1)},${pin.y.toFixed(1)}` : ''};`;
    }
    if (key === lastRings) return;
    lastRings = key;
    emit('markSpots', rings);
  };
  const removeRingListener = stage.onFrame(emitRings);
  const removeBehindListener = stage.onSettle(() => lookBehindMarks());
  /**
   * Which marked parts carry a line of their own: those of a marked piece that reads as one block
   * with another marked piece (oneBlock.ts), as they sit in the assembled model (the blow-up moves
   * them, and the line goes with them, but the answer stays). Every piece counts, not only the ones
   * that get a ring. A cable is marked by its own shape and gets none. Null when none does.
   */
  const markedLinesOf = (seen: ReadonlySet<number>, pieces: readonly (readonly string[])[] | undefined): Uint8Array | null => {
    if (!guide || seen.size < 2) return null;
    const open = guide;
    const groups: number[][] = [];
    const grouped = new Set<number>();
    for (const piece of pieces ?? []) {
      const group: number[] = [];
      for (const id of piece) {
        const index = open.indexOfId.get(id);
        if (index !== undefined && seen.has(index) && !grouped.has(index)) {
          group.push(index);
          grouped.add(index);
        }
      }
      if (group.length > 0) groups.push(group);
    }
    for (const index of seen) if (!grouped.has(index)) groups.push([index]);
    if (groups.length < 2) return null;
    const boxes = groups.map((group): BoxTuple | null => {
      if (group.every((index) => open.parts.parts[index]?.class === 'cable')) return null;
      const low: [number, number, number] = [Infinity, Infinity, Infinity];
      const high: [number, number, number] = [-Infinity, -Infinity, -Infinity];
      for (const index of group) {
        for (let k = 0; k < 3; k++) {
          low[k] = Math.min(low[k] ?? 0, open.assembledBoxes[index * 6 + k] ?? 0);
          high[k] = Math.max(high[k] ?? 0, open.assembledBoxes[index * 6 + 3 + k] ?? 0);
        }
      }
      return [low, high];
    });
    const flags = readAsOne(boxes);
    if (!flags.some(Boolean)) return null;
    const lines = new Uint8Array(open.parts.parts.length);
    groups.forEach((group, at) => {
      if (flags[at]) for (const index of group) lines[index] = 1;
    });
    return lines;
  };
  /** `rings`: the parts of each piece that gets a ring (see markedRings). `lines`: per part, 1 for a marked piece that carries its own line (see markedLinesOf); null for none. */
  const setMarked = (indices: number[], rings: number[][], lines: Uint8Array | null = null) => {
    if (!guide) return;
    const state = guide.styler.state;
    const sameLines = (state.markedLines ?? null) === lines || (!!lines && !!state.markedLines && lines.length === state.markedLines.length && lines.every((flag, at) => flag === state.markedLines?.[at]));
    state.markedLines = lines;
    const sameRings = rings.length === markedRings.length && rings.every((group, at) => group.length === markedRings[at]?.length && group.every((index, n) => index === markedRings[at]?.[n]));
    if (!sameRings) {
      // (The same parts with other rings: only where the rings go changes, on the next frame.)
      markedRings = rings;
      const parts = guide.parts.parts;
      markedThin = rings.map((group) => group.length > 0 && group.every((index) => parts[index]?.class === 'cable'));
      refreshRingBoxes();
      // Which of them are behind another part is looked at now, once, from where the camera is: the
      // rings then come on with the right edge. (Should the camera go to them, it is looked at again
      // when the picture has come to rest.)
      markStamp += 1;
      markState.fill(0);
      stage.invalidate();
    }
    // (Looked at once the list of marked parts is the new one: a marked part does not count as standing in front of another.)
    const look = () => {
      if (!sameRings && rings.length > 0) lookBehindMarks(true);
    };
    if (indices.length === markedParts.length && indices.every((index, at) => index === markedParts[at])) {
      // The same parts, told apart as other pieces: only who carries a line of its own may change.
      if (!sameLines) {
        guide.styler.apply();
        stage.invalidate();
      }
      return look();
    }
    markedParts = indices;
    if (indices.length === 0) {
      state.marked = null;
      state.markedAny = false;
    } else {
      const flags = new Uint8Array(guide.parts.parts.length);
      for (const index of indices) flags[index] = 1;
      state.marked = flags;
      state.markedAny = true;
    }
    // One pass over the parts, one frame. Nothing is left running.
    guide.styler.apply();
    stage.invalidate();
    if (indices.length === 0) {
      // Nothing is marked: what was drawn faint for the marked pieces is solid again, and the rings go at once, not a frame later.
      markRedo = null;
      markFadeKey = '';
      markFaint = false;
      setMarkGhosts(new Set());
      emitRings();
    } else look();
  };

  // ---- Fading the parts that are in the way of the selected part ----

  /** The named view the camera was holding when the first part was selected: where it goes back to when the selection is cleared. */
  let homeView: ViewName | null = null;
  /** The side parts are looked at from while the camera goes from one selected part to the next (before any lift to see past what is in the way). */
  let restDirection: Vector3 | null = null;
  let ghostTarget = new Set<number>();
  /** How solid each part that is faded, fading or coming back is right now. */
  const ghostNow = new Map<number, number>();
  let ghostClock = 0;
  let ghostView = '';
  const ghostRay = new Raycaster();
  ghostRay.firstHitOnly = true; // each object reports only its nearest hit
  const sight = new Vector3();
  let ghostCasts = 0;
  let ghostCastMs = 0;
  let ghostCastAt = -Infinity;
  let ghostTimer = 0;

  const lineFrom = new Vector3();
  const lineTo = new Vector3();
  const sightBox = new Box3();
  const sightHits: Intersection[] = [];

  /**
   * True while the parts in the way of the selected part are taken off the picture altogether
   * (the view is from straight above, see PLAN_VIEW_DEG) instead of being see-through in a window.
   */
  let selectionHide = false;
  /** A part the selection has taken off the picture is still what stands in the way: lines of sight are tried against it all the same. */
  const takenOff = (index: number): boolean => selectionHide && selectionGhosts.has(index);

  /**
   * How well a part is seen from `eye`: the share of the lines of sight to points spread over its
   * surface that get through (`seen`, 0 to 1), and the parts that stop the others (`blockers`).
   *
   * Each line is first tried against the parts' boxes (a few comparisons each), and against the
   * real surface of only those parts whose box it touches: on a model of thousands of parts that
   * is a handful, where trying every part's surface took most of a frame.
   */
  const sightOf = (index: number, eye: Vector3): { blockers: Set<number>; seen: number } => {
    const found = new Set<number>();
    if (!guide) return { blockers: found, seen: 1 };
    const startedAt = performance.now();
    ghostCasts += 1;
    ghostCastAt = startedAt;
    const store = guide.store;
    const count = partBoxes.length / 6;
    stage.modelRoot.updateMatrixWorld(true);
    const points = store.samplePoints(index, GHOST_RAYS);
    const onSurface = points.length;
    // ...and the middle of its box, of each face and of each edge (every spot of a 3 x 3 x 3 grid but the corners).
    store.boundsOf(index, sightBox);
    for (let spot = 0; spot < 27; spot++) {
      const ix = spot % 3;
      const iy = Math.floor(spot / 3) % 3;
      const iz = Math.floor(spot / 9);
      if (ix !== 1 && iy !== 1 && iz !== 1) continue;
      points.push(new Vector3(MathUtils.lerp(sightBox.min.x, sightBox.max.x, ix / 2), MathUtils.lerp(sightBox.min.y, sightBox.max.y, iy / 2), MathUtils.lerp(sightBox.min.z, sightBox.max.z, iz / 2)));
    }
    let seen = 0;
    let tried = 0;
    for (let at = 0; at < points.length; at++) {
      const point = points[at];
      if (!point) continue;
      point.applyMatrix4(stage.modelRoot.matrixWorld);
      const reach = sight.copy(point).sub(eye).length();
      if (reach < 1e-6) continue;
      ghostRay.set(eye, sight.divideScalar(reach));
      ghostRay.near = 0;
      ghostRay.far = reach * 1.001 + 0.05;
      // The line of sight ends where it first meets the part itself (or at the point, if it never does).
      sightHits.length = 0;
      store.castAt(index, ghostRay, sightHits);
      // A spot of the box where the part itself is not (the hollow of a tub, the crook of a bracket) says nothing about the part.
      if (at >= onSurface && sightHits.length === 0) continue;
      tried += 1;
      let end = reach;
      for (const hit of sightHits) if (hit.distance < end) end = hit.distance;
      end -= 0.01;
      // The same line in the model's own frame, which the parts' boxes are in.
      lineFrom.copy(eye).applyMatrix4(rootInverse);
      lineTo.copy(eye).addScaledVector(sight, ghostRay.far).applyMatrix4(rootInverse);
      let blocked = false;
      for (let other = 0; other < count; other++) {
        if (other === index || !lineMeetsBox(partBoxes, other * 6, lineFrom, lineTo, BOX_SLACK)) continue;
        sightHits.length = 0;
        store.castAt(other, ghostRay, sightHits, takenOff(other));
        if (!sightHits.some((hit) => hit.distance < end)) continue;
        blocked = true;
        found.add(other);
      }
      if (!blocked) seen += 1;
    }
    ghostCastMs += performance.now() - startedAt;
    return { blockers: found, seen: tried === 0 ? 1 : seen / tried };
  };

  /** The parts to fade for a part seen from `eye`: what is in its way, or nothing when enough of it is seen as it is. */
  const partsInTheWay = (index: number, eye: Vector3): Set<number> => {
    const view = sightOf(index, eye);
    return view.seen >= GHOST_SEEN_ENOUGH ? new Set<number>() : view.blockers;
  };

  /** How solid a part in the way ends up: the look's own see-through, or not drawn at all when the selection takes it off the picture. */
  const ghostGoal = (index: number): number => (takenOff(index) ? 0 : look.ghost);

  const setGhosts = (next: Set<number>) => {
    if (!guide) return;
    ghostTarget = next;
    for (const index of next) if (!ghostNow.has(index)) ghostNow.set(index, 1);
    if (ghostNow.size === 0) return;
    // Under reduced motion, and for a still of a step (one frame), a fade is where it ends up at once.
    if (prefersReducedMotion() || picturing) {
      const touched = [...ghostNow.keys()];
      for (const index of touched) {
        const goal = ghostTarget.has(index) ? ghostGoal(index) : 1;
        guide.styler.state.fade[index] = goal;
        if (goal >= 1) ghostNow.delete(index);
        else ghostNow.set(index, goal);
      }
      guide.styler.applyFor(touched);
    }
    ghostClock = performance.now();
    stage.invalidate();
  };

  /**
   * What is faded has two sources: the parts in the way of the selected part, and (while building)
   * the parts that stand in front of where the step's pieces go. Both fade the same way.
   */
  let selectionGhosts = new Set<number>();
  let stepGhosts = new Set<number>();
  const mergeGhosts = () => {
    if (stepGhosts.size === 0 && markGhosts.size === 0) return setGhosts(selectionGhosts);
    const all = new Set(selectionGhosts);
    for (const index of stepGhosts) all.add(index);
    // (And, in "Write the steps", the parts that stand in front of marked pieces no side shows.)
    for (const index of markGhosts) all.add(index);
    setGhosts(all);
  };
  const setSelectionGhosts = (next: Set<number>) => {
    selectionGhosts = next;
    mergeGhosts();
  };

  /** The parts whose fade changed in a frame. */
  const fadeTouched: number[] = [];
  const removeGhostTicker = stage.addTicker((now) => {
    if (!guide || ghostNow.size === 0) return false;
    const step = (MathUtils.clamp(now - ghostClock, 0, 64) / GHOST_FADE_MS) * (1 - look.ghost);
    ghostClock = now;
    let moving = false;
    fadeTouched.length = 0;
    for (const [index, level] of ghostNow) {
      const goal = ghostTarget.has(index) ? ghostGoal(index) : 1;
      const next = level > goal ? Math.max(goal, level - step) : Math.min(goal, level + step);
      if (next !== level) {
        guide.styler.state.fade[index] = next;
        fadeTouched.push(index);
      }
      // Only a part that is solid again AND meant to be solid is done with. A part that is still
      // solid because this step was zero long (the frame's time stamp can be from before the
      // moment the fade was started) has to stay on the list, or it would never fade.
      if (next >= 1 && goal >= 1) ghostNow.delete(index);
      else ghostNow.set(index, next);
      if (next !== goal) moving = true;
    }
    if (fadeTouched.length > 0) guide.styler.applyFor(fadeTouched);
    return moving;
  });

  const viewKey = () => {
    const { position, quaternion } = stage.camera;
    const built = building ? steps.state() : null;
    return `${selectedIndex}|${amount}|${built ? `${built.step}:${built.t}` : ''}|${position.x.toFixed(2)},${position.y.toFixed(2)},${position.z.toFixed(2)}|${quaternion.x.toFixed(4)},${quaternion.y.toFixed(4)},${quaternion.z.toFixed(4)}`;
  };

  // When the picture comes to rest with a part selected, look again at what is in its way: the
  // person may have walked round it, or blown the model apart. A drag of the slider or of the
  // view "comes to rest" after every single frame, and casting the lines of sight costs more the
  // more parts there are, so during one it is done at most every GHOST_EVERY_MS, and once more
  // when the drag is over.
  const lookAgain = () => {
    window.clearTimeout(ghostTimer);
    ghostTimer = 0;
    if (!guide || selectedIndex === null) return;
    const key = viewKey();
    if (key === ghostView) return;
    const wait = GHOST_EVERY_MS - (performance.now() - ghostCastAt);
    if (wait > 0) {
      ghostTimer = window.setTimeout(lookAgain, wait);
      return;
    }
    ghostView = key;
    // A selected part that is no longer drawn (the step on show went back past it) has nothing in its way.
    const inWay = guide.store.isVisible(selectedIndex) ? partsInTheWay(selectedIndex, stage.camera.position) : new Set<number>();
    // (Looked at before the next line: what is taken off the picture now still counts as in the way.)
    selectionHide = rig.viewpoint().tiltDeg >= PLAN_VIEW_DEG;
    setSelectionGhosts(inWay);
    // The model was blown apart or closed while the camera held the part: once that has stopped,
    // look again whether a second part is still in the picture (see keepLandmark()).
    if (amount !== landmarkAmount && !landmarkTimer) landmarkTimer = window.setTimeout(reviewLandmark, LANDMARK_AFTER_MS);
  };
  /** The blow-up amount the camera's place for the selected part was last chosen (or looked at again) for. */
  let landmarkAmount = 0;
  let landmarkTimer = 0;
  /** When the pose last changed. */
  let poseChangedAt = -Infinity;
  const reviewLandmark = () => {
    landmarkTimer = 0;
    if (!guide || selectedIndex === null || amount === landmarkAmount) return;
    // Still moving (the slider is being dragged, the blow-up is playing): wait until it has stopped.
    const wait = LANDMARK_AFTER_MS - (performance.now() - poseChangedAt);
    if (run || wait > 0) {
      landmarkTimer = window.setTimeout(reviewLandmark, Math.max(wait, 50));
      return;
    }
    landmarkAmount = amount;
    keepLandmark();
  };
  const removeSettleListener = stage.onSettle(lookAgain);

  /**
   * The other places to look at a part from, given the side it is looked at from now (see
   * LIFT_TRIES): nearest first. None when the view is from straight above: the person chose a
   * plan, and it stays one.
   */
  const otherSides = (rest: Vector3): Vector3[] => {
    if (!guide) return [];
    return otherSidesOf(rest.toArray(), guide.axes.right.toArray(), SIDE_TRIES).map((direction) => new Vector3().fromArray(direction));
  };

  /**
   * A second part that tells where part `index` is, as `lens` sees it: the nearest one on the
   * picture whose middle is well inside the free area, that is drawn big enough to make out, and
   * that nothing stands in front of. The part itself, the rest of the piece it moves with and the
   * part a screw rides on do not count: a screw over its own lid is still a screw over a bare
   * plate. Null when there is none.
   */
  const landmarkAt = new Vector3();
  const landmarkIn = (index: number, lens: PerspectiveCamera | null): { part: number; x: number; y: number; px: number } | null => {
    const count = partBoxes.length / 6;
    if (!guide || !lens || count === 0) return null;
    const store = guide.store;
    const { width, height } = stage.size();
    const covered = rig.insets();
    const left = covered.left + LANDMARK_INSET_PX;
    const right = width - covered.right - LANDMARK_INSET_PX;
    const top = covered.top + LANDMARK_INSET_PX;
    const bottom = height - covered.bottom - LANDMARK_INSET_PX;
    if (!(right > left && bottom > top)) return null;
    const mine = guide.plan.moverOf[index] ?? -1;
    const host = guide.plan.hostOf[index] ?? -1;
    const hostMover = host >= 0 ? (guide.plan.moverOf[host] ?? -1) : -1;
    const toScreenAxes = stage.modelRoot.matrixWorld;
    lens.getWorldDirection(viewForward);
    partBounds(index, spotBox).getCenter(centre).project(lens);
    const ownX = ((centre.x + 1) / 2) * width;
    const ownY = ((1 - centre.y) / 2) * height;
    const found: { part: number; x: number; y: number; px: number; away: number; at: Vector3 }[] = [];
    for (let other = 0; other < count; other++) {
      if (other === index || other === host || !store.isVisible(other)) continue;
      const mover = guide.plan.moverOf[other] ?? -1;
      if (mover >= 0 && (mover === mine || mover === hostMover)) continue;
      const at = other * 6;
      landmarkAt.set(((partBoxes[at] ?? 0) + (partBoxes[at + 3] ?? 0)) / 2, ((partBoxes[at + 1] ?? 0) + (partBoxes[at + 4] ?? 0)) / 2, ((partBoxes[at + 2] ?? 0) + (partBoxes[at + 5] ?? 0)) / 2).applyMatrix4(toScreenAxes);
      const depth = middle.copy(landmarkAt).sub(lens.position).dot(viewForward);
      if (!(depth > 0)) continue;
      const across = Math.hypot((partBoxes[at + 3] ?? 0) - (partBoxes[at] ?? 0), (partBoxes[at + 4] ?? 0) - (partBoxes[at + 1] ?? 0), (partBoxes[at + 5] ?? 0) - (partBoxes[at + 2] ?? 0));
      const px = spanAtDistance(across, depth, lens.fov, height);
      if (px < LANDMARK_PX) continue;
      centre.copy(landmarkAt).project(lens);
      const x = ((centre.x + 1) / 2) * width;
      const y = ((1 - centre.y) / 2) * height;
      if (x < left || x > right || y < top || y > bottom) continue;
      found.push({ part: other, x, y, px, away: Math.hypot(x - ownX, y - ownY), at: landmarkAt.clone() });
    }
    found.sort((a, b) => a.away - b.away);
    stage.modelRoot.updateMatrixWorld(true);
    for (const each of found.slice(0, LANDMARK_TRIES)) {
      // In plain sight: the line from the camera to its middle meets nothing before it meets the part itself.
      const reach = sight.copy(each.at).sub(lens.position).length();
      if (reach < 1e-6) continue;
      ghostRay.set(lens.position, sight.divideScalar(reach));
      ghostRay.near = 0;
      ghostRay.far = reach;
      sightHits.length = 0;
      store.castAt(each.part, ghostRay, sightHits);
      let end = reach;
      for (const hit of sightHits) if (hit.distance < end) end = hit.distance;
      end -= 0.01;
      lineFrom.copy(lens.position).applyMatrix4(rootInverse);
      lineTo.copy(each.at).applyMatrix4(rootInverse);
      let blocked = false;
      for (let other = 0; other < count && !blocked; other++) {
        if (other === each.part || !lineMeetsBox(partBoxes, other * 6, lineFrom, lineTo, BOX_SLACK)) continue;
        sightHits.length = 0;
        store.castAt(other, ghostRay, sightHits);
        blocked = sightHits.some((hit) => hit.distance < end);
      }
      if (!blocked) return { part: each.part, x: each.x, y: each.y, px: each.px };
    }
    // No small part with its middle in view: is a bigger one in the picture at all? What the
    // camera sees first at each spot of a grid over the free area.
    const seenAt = new Map<number, { hits: number; x: number; y: number }>();
    const far = lens.far;
    for (let row = 0; row < LANDMARK_GRID.down; row++) {
      for (let column = 0; column < LANDMARK_GRID.across; column++) {
        const x = left + ((right - left) * (column + 0.5)) / LANDMARK_GRID.across;
        const y = top + ((bottom - top) * (row + 0.5)) / LANDMARK_GRID.down;
        sight.set((x / width) * 2 - 1, 1 - (y / height) * 2, 0.5).unproject(lens).sub(lens.position).normalize();
        ghostRay.set(lens.position, sight);
        ghostRay.near = 0;
        ghostRay.far = far;
        lineFrom.copy(lens.position).applyMatrix4(rootInverse);
        lineTo.copy(lens.position).addScaledVector(sight, far).applyMatrix4(rootInverse);
        let nearest = Infinity;
        let first = -1;
        for (let other = 0; other < count; other++) {
          if (!lineMeetsBox(partBoxes, other * 6, lineFrom, lineTo, BOX_SLACK)) continue;
          sightHits.length = 0;
          store.castAt(other, ghostRay, sightHits);
          for (const hit of sightHits) {
            if (hit.distance < nearest) {
              nearest = hit.distance;
              first = other;
            }
          }
        }
        if (first < 0 || first === index || first === host) continue;
        const mover = guide.plan.moverOf[first] ?? -1;
        if (mover >= 0 && (mover === mine || mover === hostMover)) continue;
        const spot = seenAt.get(first);
        if (spot) spot.hits += 1;
        else seenAt.set(first, { hits: 1, x, y });
      }
    }
    let best: { part: number; x: number; y: number; px: number } | null = null;
    let most = 1;
    for (const [part, spot] of seenAt) {
      if (spot.hits <= most) continue;
      const at = part * 6;
      landmarkAt.set(((partBoxes[at] ?? 0) + (partBoxes[at + 3] ?? 0)) / 2, ((partBoxes[at + 1] ?? 0) + (partBoxes[at + 4] ?? 0)) / 2, ((partBoxes[at + 2] ?? 0) + (partBoxes[at + 5] ?? 0)) / 2).applyMatrix4(toScreenAxes);
      const depth = middle.copy(landmarkAt).sub(lens.position).dot(viewForward);
      const across = Math.hypot((partBoxes[at + 3] ?? 0) - (partBoxes[at] ?? 0), (partBoxes[at + 4] ?? 0) - (partBoxes[at + 1] ?? 0), (partBoxes[at + 5] ?? 0) - (partBoxes[at + 2] ?? 0));
      const px = depth > 0 ? spanAtDistance(across, depth, lens.fov, height) : 0;
      if (px < LANDMARK_PX) continue;
      most = spot.hits;
      best = { part, x: spot.x, y: spot.y, px };
    }
    return best;
  };

  /** True when a framing is so close that the free area shows only a small share of the model across (see LANDMARK_WHEN_UNDER). */
  const closeUp = (framing: Framing): boolean => {
    if (!guide) return false;
    const { width, height } = stage.size();
    const covered = rig.insets();
    const short = Math.min(width - covered.left - covered.right, height - covered.top - covered.bottom);
    const perMm = spanAtDistance(1, framing.position.distanceTo(framing.target), stage.camera.fov, height);
    return perMm > 0 && short / perMm < guide.assembledSize * LANDMARK_WHEN_UNDER;
  };

  /** The side the camera looks at the selected part from and how far back it stands, as last chosen; null when nothing is selected. */
  let partView: { direction: Vector3; backOff: number } | null = null;

  /**
   * A second part in the picture tells where the selected one is. When the camera has moved in
   * close on part `index` (framed by `framing`, of which the share `seen` is in sight) and there
   * is none, this looks for another place to stand that has one (see LANDMARK_VIEWS) and from
   * which the part itself is seen as well. Null when the picture is fine as it is, or no place is
   * better.
   */
  const withLandmark = (index: number, bounds: Box3, options: FrameOptions, framing: Framing, seen: number): { direction: Vector3; backOff: number; framing: Framing; view: { blockers: Set<number>; seen: number } } | null => {
    if (!guide || !closeUp(framing) || landmarkIn(index, rig.lensAt(framing))) return null;
    const from = framing.position.clone().sub(framing.target).normalize().toArray();
    if (tiltOfView(from) >= PLAN_VIEW_DEG) return null;
    const right = guide.axes.right.toArray();
    const stoodBack = options.backOff ?? 1;
    for (const { turn, back } of LANDMARK_VIEWS) {
      const turned = turnedView(from, turn, right);
      if (!turned) continue;
      const direction = new Vector3().fromArray(turned);
      const backOff = Math.max(stoodBack, back);
      const other = rig.planBox(bounds, { ...options, direction, backOff });
      if (!other || !landmarkIn(index, rig.lensAt(other))) continue;
      const view = sightOf(index, other.position);
      if (view.seen < Math.min(seen, SEEN_PLAINLY) - SEEN_SAME) continue;
      return { direction, backOff, framing: other, view };
    }
    return null;
  };

  /**
   * The panels moved while the camera is holding the selected part (its own card came on screen):
   * the free area is another size, and what was in it may not be any more. Looks again whether a
   * second part is in the picture, and moves the camera when there is none.
   */
  const keepLandmark = () => {
    if (!guide || building || selectedIndex === null || !partView || rig.framedSubject() !== 'part' || !guide.store.isVisible(selectedIndex)) return;
    const bounds = partBounds(selectedIndex);
    const options = partFraming(selectedIndex, bounds);
    options.direction = partView.direction.clone();
    if (partView.backOff !== 1) options.backOff = partView.backOff;
    const framing = rig.planBox(bounds, options);
    if (!framing || !closeUp(framing) || landmarkIn(selectedIndex, rig.lensAt(framing))) return;
    const other = withLandmark(selectedIndex, bounds, options, framing, sightOf(selectedIndex, framing.position).seen);
    if (!other) return;
    options.direction = other.direction;
    if (other.backOff !== 1) options.backOff = other.backOff;
    partView = { direction: other.direction.clone(), backOff: other.backOff };
    rig.frameBox(bounds, options);
    setSelectionGhosts(other.view.seen >= GHOST_SEEN_ENOUGH ? new Set() : other.view.blockers);
  };

  const select = (index: number | null) => {
    if (!guide) return;
    const exists = index !== null && index >= 0 && index < guide.parts.parts.length;
    const next = exists ? index : null;
    // While building, a part that is fitted by a later step is not drawn. It can still be chosen
    // (the page says where it goes), but there is nothing to frame, to fade or to ring.
    const drawn = next !== null && guide.store.isVisible(next);
    if (next !== null && next === selectedIndex) {
      if (drawn) framePart(next); // choosing the selected part again brings it back into view
      return;
    }
    selectedIndex = next;
    ghostView = '';
    placeHalo.stale = true;
    // The selected piece's own dashed line is drawn at full strength; every other part is calmed
    // towards grey, so the selected one is the strong colour in the picture.
    const piece = next === null || !drawn ? -1 : (guide.plan.moverOf[next] ?? -1);
    guide.trails.setSelected(piece >= 0 ? piece : null);
    guide.styler.state.selected = next;
    guide.styler.apply();
    if (next !== null && !drawn) {
      selectionHide = false;
      partView = null;
      setSelectionGhosts(new Set());
    } else if (next !== null) {
      // Where the camera goes back to, and which side parts are looked at from: as things are
      // when the first part is selected, and kept while the camera goes from part to part.
      const fromPart = rig.framedSubject() === 'part';
      if (!fromPart) {
        homeView = rig.framedSubject() === 'model' ? rig.framedView() : null;
        restDirection = null;
      }
      const bounds = partBounds(next);
      const options = partFraming(next, bounds);
      if (restDirection) options.direction = restDirection.clone();
      let framing = rig.planBox(bounds, options);
      if (framing && !restDirection) restDirection = framing.position.clone().sub(framing.target).normalize();
      // (Looked at as things stand: what an earlier selection took off the picture still counts as in the way.)
      let view = sightOf(next, framing?.position ?? stage.camera.position);
      // Not in plain sight from here: is more of it seen from another place?
      if (framing && restDirection && view.seen < SEEN_PLAINLY) {
        let best: { direction: Vector3; framing: Framing; view: typeof view } | null = null;
        // ...and is the part drawn at least as big there? If not the camera stays, and what is in the way gets the window.
        const sizeHere = shownSize(next, framing);
        for (const direction of otherSides(restDirection)) {
          const other = rig.planBox(bounds, { ...options, direction });
          if (!other) continue;
          if (shownSize(next, other) < sizeHere * SEEN_AS_BIG) continue;
          const tried = sightOf(next, other.position);
          // The places come nearest first: a later one has to show clearly more to be taken instead.
          if (tried.seen > (best ? best.view.seen + SEEN_SAME : view.seen)) best = { direction, framing: other, view: tried };
          if (tried.seen >= 0.97) break;
        }
        if (best && best.view.seen >= view.seen + SEEN_BETTER) {
          options.direction = best.direction;
          framing = best.framing;
          view = best.view;
        }
      }
      // A second part in the picture tells where this one is (see withLandmark()).
      if (framing && !building) {
        const other = withLandmark(next, bounds, options, framing, view.seen);
        if (other) {
          options.direction = other.direction;
          if (other.backOff !== 1) options.backOff = other.backOff;
          framing = other.framing;
          view = other.view;
        }
      }
      // Seen from straight above, what is in the way is taken off the picture, not given a window.
      const lookFrom = options.direction ?? restDirection;
      selectionHide = !!lookFrom && MathUtils.radToDeg(Math.atan2(lookFrom.y, Math.hypot(lookFrom.x, lookFrom.z))) >= PLAN_VIEW_DEG;
      partView = lookFrom ? { direction: lookFrom.clone(), backOff: options.backOff ?? 1 } : null;
      landmarkAmount = amount;
      rig.frameBox(bounds, options);
      // Fade what will be in the way from where the camera is going, while it flies there.
      setSelectionGhosts(view.seen >= GHOST_SEEN_ENOUGH ? new Set() : view.blockers);
    } else {
      selectionHide = false;
      partView = null;
      setSelectionGhosts(new Set());
      // The camera moved in on the part. If it is still holding it (the person has not moved the
      // view since), it goes back to the whole model instead of leaving an unmarked close-up on
      // screen: to the named view it was in before, or else from the side it looked from before.
      // While building it goes back to the view of the step.
      if (rig.framedSubject() === 'part') {
        if (building) frameStep();
        else if (homeView) rig.setView(homeView);
        else rig.frameBox(sceneBox, { subject: 'model', ...(restDirection ? { direction: restDirection.clone() } : {}) });
      }
      homeView = null;
      restDirection = null;
    }
    emit('select', { id: next === null ? null : (guide.parts.parts[next]?.id ?? null) });
    if (selectedIndex === null || !drawn) emitMarker(); // take the ring away at once, not a frame later
  };

  const removePicker = createPicker({
    canvas,
    camera: stage.camera,
    target: () => guide?.store.object3d ?? null,
    // A click goes through a faded part to whatever is behind it: but only where the part is
    // see-through. Outside the window it is drawn solid, and a click there is a click on it.
    partAt: (hit) => {
      const index = guide?.store.partAt(hit) ?? null;
      if (index === null) return null;
      return !ghostTarget.has(index) || !inWindow(hit.point) ? index : null;
    },
    onPick: (index) => {
      const id = index === null ? undefined : guide?.parts.parts[index]?.id;
      if (id !== undefined && clickTaker?.(id)) return;
      select(index);
    },
  });
  const removeKeys = createKeyControls(canvas, (move) => {
    if (guide) rig.nudge(move);
  });
  const removeContext = stage.onContext((lost) => emit('context', { lost }));

  // ---- Looks and quality tiers ----

  // Puts the glow just behind the selected part, as seen from the camera: an oval as wide and as
  // tall as the part looks from there, plus a rim. (A round glow the size of the part's longest
  // side was mostly empty air beside a long thin part, and read as a smudge.)
  const haloBox = new Box3();
  const haloCentre = new Vector3();
  const haloAway = new Vector3();
  const haloRight = new Vector3();
  const haloUp = new Vector3();
  let haloView = '';
  const placeHalo = Object.assign(
    () => {
      const strength = look.selection.halo;
      halo.visible = strength > 0 && guide !== null && selectedIndex !== null && guide.store.isVisible(selectedIndex);
      if (!guide || !halo.visible || selectedIndex === null) return;
      // Measuring the part costs a pass over its points, so it is only done when the view of it changed.
      const camera = stage.camera;
      const view = `${selectedIndex}|${camera.quaternion.x.toFixed(3)},${camera.quaternion.y.toFixed(3)},${camera.quaternion.z.toFixed(3)}`;
      if (placeHalo.stale || view !== haloView) {
        haloView = view;
        placeHalo.stale = false;
        haloRight.setFromMatrixColumn(camera.matrixWorld, 0).transformDirection(rootInverse);
        haloUp.setFromMatrixColumn(camera.matrixWorld, 1).transformDirection(rootInverse);
        const [across = 1, upward = 1] = guide.store.extentAlong(selectedIndex, [haloRight, haloUp]);
        const rim = Math.max(across, upward) * HALO_RIM + Math.min(across, upward) * HALO_RIM;
        halo.scale.set(across + rim, upward + rim, 1);
      }
      const radius = Math.max(partBounds(selectedIndex, haloBox).getSize(haloAway).length() / 2, 1);
      haloBox.getCenter(haloCentre);
      haloAway.copy(haloCentre).sub(camera.position).normalize();
      halo.position.copy(haloCentre).addScaledVector(haloAway, radius);
      halo.material.color.set(look.selection.colour);
      halo.material.opacity = strength;
    },
    { stale: true },
  );

  // A model that has just loaded fades in from behind the colour of the floor.
  let arriving: { startMs: number } | null = null;
  const removeArriveTicker = stage.addTicker((now) => {
    if (!arriving) return false;
    const t = MathUtils.clamp((now - arriving.startMs) / ARRIVE_MS, 0, 1);
    stage.setVeil(1 - t * t * (3 - 2 * t));
    if (t >= 1) arriving = null;
    return arriving !== null;
  });
  const stopArriving = () => {
    if (!arriving) return;
    arriving = null;
    stage.setVeil(0);
  };

  /** The materials the open guide is drawn with now: they follow the look and the quality tier. */
  const makeMaterials = (): MaterialLibrary => createMaterialLibrary(look, { coat: TIERS[stage.quality().tier].coat });
  let coatDrawn = TIERS[stage.quality().tier].coat;
  const redress = () => {
    coatDrawn = TIERS[stage.quality().tier].coat;
    if (!guide) return;
    const old = guide.materials;
    guide.materials = makeMaterials();
    guide.store.setMaterials(guide.materials);
    old.dispose();
    guide.store.setEdges(look.edges);
    guide.trails.setStyle(look.trail);
    guide.seatMarks.setStyle(look.step);
    guide.cableDraw.setStyle(look.step);
    const pose = steps.pose();
    if (pose) drawStepMarks(pose);
    // Tints and the calming of the other parts are in the new look's colours; what is hidden stays hidden.
    guide.styler.setLook(look);
    guide.styler.reapply();
    // Faded parts are faded by a different amount in each look.
    if (ghostTarget.size > 0) setGhosts(new Set(ghostTarget));
  };
  const removeQualityListener = stage.onQuality((state) => {
    if (TIERS[state.tier].coat !== coatDrawn) redress();
    emit('quality', state);
  });

  // ---- Building step by step ----

  /**
   * While building: what can stand in front of the floor words. The box of what is built so far
   * and one box per piece of the step on show where it waits in hand (the solid things), then one
   * box per piece for all the room it sweeps on its way in (six numbers each, the model's own
   * frame). A handful of boxes, however many parts the model has.
   */
  let stepBoxes = new Float64Array(0);
  const stepBox = new Box3();
  /** Brings the list of every part's box up to date for the listed parts (all of them when left out), from where the store has them now. */
  const refreshPartBoxes = (indices?: ArrayLike<number>) => {
    if (!guide || partBoxes.length !== guide.parts.parts.length * 6) return;
    boundsStamp++;
    const many = indices ? indices.length : guide.parts.parts.length;
    for (let listed = 0; listed < many; listed++) {
      const index = indices ? (indices[listed] ?? -1) : listed;
      if (index < 0) continue;
      guide.store.boundsOf(index, stepBox);
      stepBox.min.toArray(partBoxes, index * 6);
      stepBox.max.toArray(partBoxes, index * 6 + 3);
    }
  };

  // A step has been put on show. Where "everything" is follows from two boxes the plan already
  // holds (what is built, what the step sweeps), not from a pass over the parts: the light, the
  // shadow, the floor, the floor words and the camera's limits are set from those.
  const placeStep = (plan: GuidePlan, stepIndex: number) => {
    if (!guide) return;
    const planned = plan.steps[stepIndex];
    // Finished: every part is in place, so what is built is the whole model.
    const built = planned ? planned.builtBox : guide.parts.bbox;
    const swept = planned?.sweptBox;
    const movers = planned?.movers ?? [];
    if (stepBoxes.length < (1 + movers.length * 2) * 6) stepBoxes = new Float64Array((1 + movers.length * 2) * 6);
    let boxes = 0;
    const block = (lowX: number, lowY: number, lowZ: number, highX: number, highY: number, highZ: number) => {
      const at = boxes * 6;
      stepBoxes[at] = lowX;
      stepBoxes[at + 1] = lowY;
      stepBoxes[at + 2] = lowZ;
      stepBoxes[at + 3] = highX;
      stepBoxes[at + 4] = highY;
      stepBoxes[at + 5] = highZ;
      boxes += 1;
    };
    cadBox.makeEmpty();
    groundBox.makeEmpty();
    fitCount = 0;
    for (const box of [built, swept]) {
      if (!box || isEmptyBox(box)) continue;
      fitBoxes.set(box[0], fitCount * 6);
      fitBoxes.set(box[1], fitCount * 6 + 3);
      fitCount += 1;
      cadBox.expandByPoint(middle.fromArray(box[0])).expandByPoint(middle.fromArray(box[1]));
    }
    if (!isEmptyBox(built)) block(built[0][0], built[0][1], built[0][2], built[1][0], built[1][1], built[1][2]);
    // Each piece sweeps from where it starts (its own way out, plus that of the piece it rides) to its seat.
    const starts: [number, number, number][] = [];
    for (const mover of movers) {
      const ridden = starts[mover.rides];
      starts.push([mover.dir[0] * mover.dist + (ridden?.[0] ?? 0), mover.dir[1] * mover.dist + (ridden?.[1] ?? 0), mover.dir[2] * mover.dist + (ridden?.[2] ?? 0)]);
    }
    // The solid things first: what is built, then each piece where it waits in hand...
    movers.forEach((mover, index) => {
      const start = starts[index];
      if (!start || mover.how !== 'slide') return;
      const [low, high] = mover.seat;
      block(low[0] + start[0], low[1] + start[1], low[2] + start[2], high[0] + start[0], high[1] + start[1], high[2] + start[2]);
    });
    const solid = boxes;
    // ...then the room each piece sweeps.
    movers.forEach((mover, index) => {
      const start = starts[index];
      if (!start) return;
      const [low, high] = mover.seat;
      block(low[0] + Math.min(0, start[0]), low[1] + Math.min(0, start[1]), low[2] + Math.min(0, start[2]), high[0] + Math.max(0, start[0]), high[1] + Math.max(0, start[1]), high[2] + Math.max(0, start[2]));
    });
    labels.setBlockers(boxes * 6 === stepBoxes.length ? stepBoxes : stepBoxes.subarray(0, boxes * 6), rootInverse, undefined, solid);
    // What stands on the floor is what is built (the case); the pieces in hand are in the air.
    const grounded = !isEmptyBox(built) ? built : swept;
    if (grounded && !isEmptyBox(grounded)) groundBox.expandByPoint(middle.fromArray(grounded[0])).expandByPoint(middle.fromArray(grounded[1])).applyMatrix4(stage.modelRoot.matrixWorld);
    if (cadBox.isEmpty()) poseBounds.makeEmpty();
    else poseBounds.copy(cadBox).applyMatrix4(stage.modelRoot.matrixWorld);
    stage.setContentBounds(poseBounds, groundBox);
    labels.place(poseBounds, guide.axes, stage.floorY());
    labels.include(sceneBox.copy(poseBounds));
    rig.setBounds(sceneBox);
    // Once per change of step (never per frame): the list of every part's box, which a selection
    // made while building looks through for what is in its way.
    refreshPartBoxes();
    placeHalo.stale = true;
    ghostView = '';
    followPose();
    // The picture of the step: its marks, its cables, where the camera stands, what is faded.
    if (cablePlan !== plan) {
      guide.cableDraw.setPlan(plan);
      cablePlan = plan;
    }
    guide.seatMarks.setStep(planned ? plan : null, stepIndex, guide.geometries, guide.parts.parts);
    guide.cableDraw.setStep(stepIndex);
    spots = markSpots(plan, stepIndex, guide.parts);
    sightPoints = sightPointsOf(plan, stepIndex);
    stepCarriers = carriersOf(plan, stepIndex);
    markWalls = stepCarriers;
    const framing = frameStep();
    lookAtStep(framing?.position ?? stage.camera.position);
  };

  // ---- The picture of a step: where the camera stands, the marks, what is faded ----

  /** The plan the cables were last built for. */
  let cablePlan: GuidePlan | null = null;
  /** The area the lasting panels leave free, as the page last said. */
  let lastingAreaNow: { width: number; height: number } | null = null;
  const stepArea = (): { width: number; height: number } => {
    if (lastingAreaNow && lastingAreaNow.width > 0 && lastingAreaNow.height > 0) return lastingAreaNow;
    const { width, height } = stage.size();
    const covered = rig.insets();
    return { width: Math.max(1, width - covered.left - covered.right), height: Math.max(1, height - covered.top - covered.bottom) };
  };
  const viewBox = new Box3();

  // ---- A step with numbered pieces: the place from which most of its holes are in plain sight ----

  /** What was worked out for a step and a shape of free area: the places tried, and which one is taken. */
  interface HoleChoice {
    tried: { turn: number; tilt: number; plain: number; place: number; walls: number[]; behind: number[] }[];
    chosen: number;
  }
  const holeChoices = new WeakMap<GuidePlan, Map<string, HoleChoice | null>>();
  /** The numbers of the step on show that stay behind a fitted part from the place taken (see stepBehind), as last told. */
  let behindNow: number[] = [];
  const tellBehind = (numbers: readonly number[]) => {
    if (numbers.length === behindNow.length && numbers.every((number, index) => number === behindNow[index])) return;
    behindNow = [...numbers];
    emit('behind', [...behindNow]);
  };
  /**
   * One answer per step and free area. The area itself, not only the angled view it gives: how far
   * the camera stands depends on the area's size and shape, and from nearer by a board held over
   * its seat hides other holes than from further off.
   */
  const holeKey = (at: number, area: { width: number; height: number }): string => `${at}|${Math.round(area.width)}x${Math.round(area.height)}`;
  const holeEye = new Vector3();
  /**
   * How many of the numbered holes of step `at` are in plain sight from `eye` (a point of the
   * world): not behind one of the step's own pieces where it waits, and with no part fitted before
   * the step between the camera and the hole, on that part's real surface. A few lines of sight per
   * hole; called a handful of times per step and shape of free area, never per frame. The numbers
   * of the holes that a fitted part stands in front of are added to the list "stays": those are out
   * of sight when the piece in hand has gone down, too.
   */
  const holesInSight = (plan: GuidePlan, at: number, holes: readonly MarkSpot[], eye: Vector3, walls: Set<number>, stays: number[]): number => {
    const planned = plan.steps[at];
    if (!guide || !planned) return 0;
    const store = guide.store;
    const count = partBoxes.length / 6;
    const hidden = new Set<number>(planned.hide);
    holeEye.copy(eye).applyMatrix4(rootInverse);
    let plain = 0;
    for (const spot of holes) {
      const [px, py, pz] = spot.at;
      let covered = false;
      // Behind one of the step's own pieces, held where it waits (see coveredByOwn for the same test as the step plays).
      for (let index = 0; index < planned.movers.length && !covered; index++) {
        const mover = planned.movers[index];
        if (!mover || index === spot.mover || mover.how !== 'slide' || mover.rides >= 0 || !(mover.dist > HELD_LEAST)) continue;
        const ox = mover.dir[0] * mover.dist;
        const oy = mover.dir[1] * mover.dist;
        const oz = mover.dir[2] * mover.dist;
        const [low, high] = mover.seat;
        if (px >= low[0] + ox - MARK_ON && px <= high[0] + ox + MARK_ON && py >= low[1] + oy - MARK_ON && py <= high[1] + oy + MARK_ON && pz >= low[2] + oz - MARK_ON && pz <= high[2] + oz + MARK_ON) continue;
        let enter = 0;
        let leave = 1;
        let through = true;
        for (let k = 0; k < 3 && through; k++) {
          const start = spot.at[k] ?? 0;
          const run = holeEye.getComponent(k) - start;
          const lowK = (low[k] ?? 0) + (k === 0 ? ox : k === 1 ? oy : oz);
          const highK = (high[k] ?? 0) + (k === 0 ? ox : k === 1 ? oy : oz);
          if (Math.abs(run) < 1e-9) {
            through = start >= lowK && start <= highK;
            continue;
          }
          const a = (lowK - start) / run;
          const b = (highK - start) / run;
          enter = Math.max(enter, Math.min(a, b));
          leave = Math.min(leave, Math.max(a, b));
          through = enter <= leave;
        }
        covered = through;
      }
      // Behind a part fitted before the step. Looked at for a hole behind the piece in hand as well: the piece goes
      // down, the fitted part stays, and the mark of such a hole is then still behind something.
      let walled = false;
      sightPoint.fromArray(spot.at).applyMatrix4(stage.modelRoot.matrixWorld);
      const reach = sight.copy(sightPoint).sub(eye).length();
      const far = reach - MARK_BODY_SHORT;
      if (far > 0) {
        ghostRay.set(eye, sight.divideScalar(reach));
        ghostRay.near = 0;
        ghostRay.far = far;
        lineFrom.copy(eye).applyMatrix4(rootInverse);
        lineTo.copy(eye).addScaledVector(sight, far).applyMatrix4(rootInverse);
        for (let other = 0; other < count && !walled; other++) {
          if ((plan.fitAt[other] ?? -1) >= at || hidden.has(other)) continue;
          if (!lineMeetsBox(partBoxes, other * 6, lineFrom, lineTo, BOX_SLACK)) continue;
          sightHits.length = 0;
          store.castAt(other, ghostRay, sightHits);
          walled = sightHits.some((hit) => hit.distance < far);
          // What stands in front of a hole from here: the marks of the step are tried against these (see behindBody).
          if (walled) walls.add(other);
        }
      }
      if (walled && spot.number !== undefined) stays.push(spot.number);
      if (!covered && !walled) plain += 1;
    }
    return plain;
  };
  /**
   * The view of a step (see steps/view.ts), and for the step on show, when it has numbered pieces
   * and the guide file names no view for it: seen from the place, among those allowed at the end
   * the rule chose, from which most of its holes are in plain sight (see holeStands and
   * chooseForHoles). Worked out once per step and shape of free area, and kept.
   */
  const viewOfStep = (plan: GuidePlan, at: number, parts: PartsFile): StepView => {
    const area = stepArea();
    const view = stepView(plan, at, parts, area);
    if (!guide || !building || view.corner === 'top' || at !== steps.state().step || plan.guide.steps[at]?.camera?.view !== undefined) {
      // No place was chosen by its holes for the step on show: nothing is known to stay behind a part.
      if (guide && building && at === steps.state().step) tellBehind([]);
      return view;
    }
    const angled = angledView(area.width, area.height);
    const key = holeKey(at, area);
    let kept = holeChoices.get(plan);
    if (!kept) holeChoices.set(plan, (kept = new Map()));
    let choice = kept.get(key);
    if (choice === undefined) {
      choice = null;
      const holes = markSpots(plan, at, guide.parts).filter((spot) => spot.kind === 'number');
      if (holes.length > 0) {
        stage.modelRoot.updateMatrixWorld(true);
        viewBox.min.fromArray(view.box[0]);
        viewBox.max.fromArray(view.box[1]);
        viewBox.applyMatrix4(stage.modelRoot.matrixWorld);
        const tried: HoleChoice['tried'] = [];
        for (const stand of holeStands({ corner: view.corner, turn: view.turn, tilt: view.tilt }, angled.turn)) {
          const direction = new Vector3().fromArray(directionAt(guide.parts, stand.turn, stand.tilt)).transformDirection(stage.modelRoot.matrixWorld);
          const framing = rig.planBox(viewBox, { direction, minSize: view.minSize, subject: STEP_SUBJECT });
          if (!framing) continue;
          const walls = new Set<number>();
          const behind: number[] = [];
          const plain = holesInSight(plan, at, holes, framing.position, walls, behind);
          tried.push({ ...stand, plain, place: placeSight(framing.position), walls: [...walls], behind: behind.sort((a, b) => a - b) });
        }
        if (tried.length > 0) choice = { tried, chosen: chooseForHoles(tried) };
      }
      kept.set(key, choice);
    }
    const taken = choice?.tried[choice.chosen];
    // The parts a mark of this step may be behind: the body that carries the seat, and whatever stands in front of a hole from the place taken.
    markWalls = taken && taken.walls.length > 0 ? new Set([...stepCarriers, ...taken.walls]) : stepCarriers;
    tellBehind(taken ? taken.behind : []);
    if (!choice || !taken || choice.chosen === 0) return view;
    return { ...view, turn: taken.turn, tilt: taken.tilt, direction: directionAt(guide.parts, taken.turn, taken.tilt) };
  };

  /**
   * Frames the step on show: a pure function of the guide, the step and the shape of the free
   * area decides what is framed and from where (see steps/view.ts), so the view never depends on
   * where the camera was. Returns where the camera ends up.
   */
  const frameStep = (ms?: number): Framing | null => {
    const plan = steps.plan();
    if (!guide || !plan || !building) return null;
    const at = steps.state().step;
    if (at >= plan.steps.length) {
      // Finished: the whole machine, as "Look around" shows it.
      tellBehind([]);
      rig.setView('three-quarter', ms);
      return null;
    }
    const view = viewOfStep(plan, at, guide.parts);
    viewBox.min.fromArray(view.box[0]);
    viewBox.max.fromArray(view.box[1]);
    viewBox.applyMatrix4(stage.modelRoot.matrixWorld);
    const direction = new Vector3().fromArray(view.direction).transformDirection(stage.modelRoot.matrixWorld);
    return rig.frameBox(viewBox, { direction, minSize: view.minSize, subject: STEP_SUBJECT, ...(ms === undefined ? {} : { ms }) });
  };

  /** The marks at the seats and the cables, for a pose of the step on show. */
  const drawStepMarks = (pose: StepPose) => {
    if (!guide) return;
    guide.seatMarks.update(pose);
    guide.cableDraw.update(pose);
  };

  // The page's marks over the picture (numbers, A and B, "Here") are told where they are after
  // every drawn frame, and only when that changed. The work is for this step's marks alone.
  let spots: MarkSpot[] = [];
  let marksNow: StepMark[] = [];
  let lastMarks = '';
  const markPoint = new Vector3();
  const projectCad: Project = (point) => {
    const { width, height } = stage.size();
    markPoint.fromArray(point).applyMatrix4(stage.modelRoot.matrixWorld).project(stage.camera);
    return { x: ((markPoint.x + 1) / 2) * width, y: ((1 - markPoint.y) / 2) * height, visible: Math.abs(markPoint.x) <= 1 && Math.abs(markPoint.y) <= 1 && markPoint.z > -1 && markPoint.z < 1 };
  };
  /** The camera in the model's own frame, for this round of marks. */
  const markEye = new Vector3();
  let markPose: StepPose | null = null;
  const markSpotWorld = new Vector3();
  /**
   * True when the body of the machine that carries the step's seat (a case wall) stands between
   * the camera and a spot, on its real surface, and is drawn solid. One line of sight against one
   * part (two at most), whatever the size of the model: the cost stays per mark.
   */
  const behindBody = (at: readonly [number, number, number]): boolean => {
    if (!guide || markWalls.size === 0) return false;
    markSpotWorld.set(at[0], at[1], at[2]).applyMatrix4(stage.modelRoot.matrixWorld);
    const reach = sight.copy(markSpotWorld).sub(stage.camera.position).length();
    const far = reach - MARK_BODY_SHORT;
    if (!(far > 0)) return false;
    ghostRay.set(stage.camera.position, sight.divideScalar(reach));
    ghostRay.near = 0;
    ghostRay.far = far;
    for (const part of markWalls) {
      if (stepGhosts.has(part) || !guide.store.isVisible(part)) continue;
      sightHits.length = 0;
      guide.store.castAt(part, ghostRay, sightHits);
      if (sightHits.some((hit) => hit.distance < far)) return true;
    }
    return false;
  };
  /**
   * True when the spot of a mark is behind one of the step's own pieces where that piece is now
   * (its box, moved with it), or behind the body of the machine that carries the step's seat (see
   * behindBody). A handful of boxes for the step, never the model. The fastener a number belongs
   * to does not hide its own hole, a screw riding a board hides nothing, and a piece the spot lies
   * in or on (a connector on the board itself) does not cover it.
   */
  const coveredByOwn: Covered = (spot) => {
    const plan = steps.plan();
    const planned = plan?.steps[steps.state().step];
    const pose = markPose;
    if (!planned || !pose) return false;
    const [px, py, pz] = spot.at;
    for (let index = 0; index < planned.movers.length; index++) {
      const mover = planned.movers[index];
      if (!mover || index === spot.mover || mover.how === 'cable' || mover.rides >= 0) continue;
      // A piece that fades in where it sits is only in the way once it is mostly there.
      if (mover.how === 'appear' && (pose.opacity[mover.slot] ?? 1) < 0.5) continue;
      const slot = mover.slot * 3;
      const ox = pose.offsets[slot] ?? 0;
      const oy = pose.offsets[slot + 1] ?? 0;
      const oz = pose.offsets[slot + 2] ?? 0;
      const [low, high] = mover.seat;
      // In or on the piece: not behind it.
      if (px >= low[0] + ox - MARK_ON && px <= high[0] + ox + MARK_ON && py >= low[1] + oy - MARK_ON && py <= high[1] + oy + MARK_ON && pz >= low[2] + oz - MARK_ON && pz <= high[2] + oz + MARK_ON) continue;
      let enter = 0;
      let leave = 1;
      let through = true;
      for (let k = 0; k < 3 && through; k++) {
        const start = spot.at[k] ?? 0;
        const run = markEye.getComponent(k) - start;
        const lowK = (low[k] ?? 0) + (k === 0 ? ox : k === 1 ? oy : oz);
        const highK = (high[k] ?? 0) + (k === 0 ? ox : k === 1 ? oy : oz);
        if (Math.abs(run) < 1e-9) {
          through = start >= lowK && start <= highK;
          continue;
        }
        const a = (lowK - start) / run;
        const b = (highK - start) / run;
        enter = Math.max(enter, Math.min(a, b));
        leave = Math.min(leave, Math.max(a, b));
        through = enter <= leave;
      }
      if (through) return true;
    }
    // Not behind a piece of the step: behind the case wall, then?
    return behindBody(spot.at);
  };
  const emitMarks = () => {
    const pose = building && spots.length > 0 ? steps.pose() : null;
    markPose = pose;
    if (pose) markEye.copy(stage.camera.position).applyMatrix4(rootInverse);
    const next = pose ? marksAt(spots, pose, projectCad, coveredByOwn, freeNow) : [];
    const key = marksKey(next);
    if (key === lastMarks) return;
    lastMarks = key;
    marksNow = next;
    emit('marks', next);
  };
  const removeMarksListener = stage.onFrame(emitMarks);

  // ---- Fading what stands in front of where the step's pieces go ----

  /** The spots the step has to show, in the model's own frame: on each seat, the side its piece arrives at; along each cable's route; else on the parts the step points at. */
  let sightPoints: Vector3[] = [];
  /** The share of the lines of sight to those spots that are clear, counting a faded part as clear. */
  let sightShare = 1;
  /** The step and the camera position the lines of sight were last cast for. */
  let sightKey = '';
  let sightCastAt = -Infinity;
  let sightTimer = 0;
  const sightKeyFor = (eye: Vector3): string => `${steps.state().step}|${eye.x.toFixed(1)},${eye.y.toFixed(1)},${eye.z.toFixed(1)}`;

  const sightPointsOf = (plan: GuidePlan, stepIndex: number): Vector3[] => {
    const planned = plan.steps[stepIndex];
    const out: Vector3[] = [];
    if (!guide || !planned) return out;
    const store = guide.store;
    const { up } = machineFrame(guide.parts);
    // A cable is looked at along its route; a screw that rides a board goes where the board goes.
    const pieces = planned.movers.filter((mover) => mover.how !== 'cable' && mover.rides < 0);
    const each = Math.max(4, Math.floor(STEP_SIGHT_POINTS / Math.max(1, pieces.length)));
    /**
     * Of some points of a seat, the ones on the face that looks along `dir` (the face its piece
     * arrives at), spread evenly over that face: a grid is laid across it, and in each cell the
     * point furthest along `dir` is taken (thinned to `most`).
     *
     * (It used to be the points in the top quarter of the seat's height, taken as they came. On a
     * flat board that is a few tall connectors along one edge: a wall in front of that edge then
     * hid "all" of the seat, or none of it, and a case was faded to show a board that was in
     * plain sight.)
     */
    const arrivalSide = (points: Vector3[], dir: readonly [number, number, number], most: number) => {
      if (points.length === 0) return;
      const k = Math.abs(dir[0]) >= Math.abs(dir[1]) && Math.abs(dir[0]) >= Math.abs(dir[2]) ? 0 : Math.abs(dir[1]) >= Math.abs(dir[2]) ? 1 : 2;
      const a = (k + 1) % 3;
      const b = (k + 2) % 3;
      let lowA = Infinity;
      let highA = -Infinity;
      let lowB = Infinity;
      let highB = -Infinity;
      for (const point of points) {
        lowA = Math.min(lowA, point.getComponent(a));
        highA = Math.max(highA, point.getComponent(a));
        lowB = Math.min(lowB, point.getComponent(b));
        highB = Math.max(highB, point.getComponent(b));
      }
      const cells = Math.max(2, Math.ceil(Math.sqrt(most)));
      const cellOf = (value: number, lowest: number, highest: number): number => Math.min(cells - 1, Math.max(0, Math.floor(((value - lowest) / Math.max(highest - lowest, 1e-6)) * cells)));
      const face = new Map<number, { point: Vector3; along: number }>();
      for (const point of points) {
        const along = point.x * dir[0] + point.y * dir[1] + point.z * dir[2];
        const key = cellOf(point.getComponent(a), lowA, highA) * cells + cellOf(point.getComponent(b), lowB, highB);
        const best = face.get(key);
        if (!best || along > best.along) face.set(key, { point, along });
      }
      // (In the order of the cells, so the same step always gives the same points.)
      const even = [...face.entries()].sort((one, two) => one[0] - two[0]).map((entry) => entry[1].point);
      const many = Math.min(most, even.length);
      for (let taken = 0; taken < many; taken++) out.push(even[Math.floor((taken * even.length) / many)] as Vector3);
    };
    for (const mover of pieces) {
      const points: Vector3[] = [];
      const perPart = Math.max(6, Math.ceil((each * 4) / Math.max(1, mover.parts.length)));
      for (const part of mover.parts) points.push(...store.seatPoints(part, perPart));
      arrivalSide(points, mover.how === 'slide' ? mover.dir : up, each);
    }
    for (const index of planned.cables) {
      const cable = plan.cables[index];
      if (!cable) continue;
      out.push(new Vector3().fromArray(cable.from.at), new Vector3().fromArray(cable.to.at));
      const path = cable.path;
      if (!path) continue;
      const count = path.lengths.length;
      const every = Math.max(1, Math.floor(count / 14));
      for (let at = every; at < count - 1; at += every) out.push(new Vector3(path.points[at * 3] ?? 0, path.points[at * 3 + 1] ?? 0, path.points[at * 3 + 2] ?? 0));
    }
    // A step with nothing of its own to show: the parts it points at.
    if (out.length === 0) {
      const most = Math.max(4, Math.floor(STEP_SIGHT_POINTS / Math.max(1, planned.anchors.length)));
      for (const part of planned.anchors) arrivalSide(store.seatPoints(part, most * 4), up, most);
    }
    return out;
  };

  const setStepGhosts = (next: Set<number>) => {
    stepGhosts = next;
    // With nothing selected there is no window: a part faded for the step is see-through all over.
    if (guide && selectedIndex === null) {
      windowNow = null;
      guide.store.setFadeWindow(null);
    }
    mergeGhosts();
  };

  /** The parts that are the body of the machine and hold a seat of the step on show (see carriesSeat): once per change of step. */
  let stepCarriers = new Set<number>();
  /**
   * The parts a mark of the step on show is looked for behind (see behindBody): those carriers, and
   * for a step with numbered pieces whatever stands in front of one of its holes from the place the
   * step is seen from (a support beside the board). A handful of parts, set once per change of step.
   */
  let markWalls = new Set<number>();
  const carriersOf = (plan: GuidePlan, stepIndex: number): Set<number> => {
    const out = new Set<number>();
    const planned = plan.steps[stepIndex];
    if (!guide || !planned) return out;
    const { up } = machineFrame(guide.parts);
    const seats = planned.movers.filter((mover) => mover.how === 'slide' && mover.rides < 0).map((mover) => mover.seat);
    if (seats.length === 0) return out;
    const list = guide.parts.parts;
    for (let index = 0; index < list.length; index++) {
      if ((plan.fitAt[index] ?? -1) >= stepIndex) continue;
      const box = list[index]?.bbox;
      if (box && seats.some((seat) => carriesSeat(box, seat, guide?.parts.bbox ?? box, up))) out.add(index);
    }
    return out;
  };

  const sightPoint = new Vector3();
  /**
   * Looks from `eye` at where the step's pieces go and says what stands in front. Only parts
   * fitted before the step can be in the way. When enough of the lines of sight already get
   * through, nothing is faded; otherwise every part that blocks a fair share of them is (one line
   * that grazes a part does not fade it), except the body of the machine that the pieces go into,
   * which is never faded. The guide file can add parts (`fade`) and protect parts (`keep`). The
   * answer depends on the step and on where the camera stands, never on how far the pieces have
   * come in or on what was on show before. Changes nothing on screen.
   */
  const judgeSight = (eye: Vector3): { fade: Set<number>; share: number; clear: number } => {
    const plan = steps.plan();
    const none = { fade: new Set<number>(), share: 1, clear: 1 };
    if (!guide || !plan || !building) return none;
    const at = steps.state().step;
    const planned = plan.steps[at];
    if (!planned) return none;
    const store = guide.store;
    const count = partBoxes.length / 6;
    stage.modelRoot.updateMatrixWorld(true);
    const inWay: Set<number>[] = [];
    const blocks = new Map<number, number>();
    for (const point of sightPoints) {
      sightPoint.copy(point).applyMatrix4(stage.modelRoot.matrixWorld);
      const reach = sight.copy(sightPoint).sub(eye).length();
      if (reach < 1e-6) continue;
      ghostRay.set(eye, sight.divideScalar(reach));
      ghostRay.near = 0;
      // The line stops a little short of the spot: what the piece sits on is not in front of it.
      const far = reach - STEP_SIGHT_SHORT;
      ghostRay.far = far;
      lineFrom.copy(eye).applyMatrix4(rootInverse);
      lineTo.copy(eye).addScaledVector(sight, far).applyMatrix4(rootInverse);
      const found = new Set<number>();
      for (let other = 0; other < count; other++) {
        if ((plan.fitAt[other] ?? -1) >= at || !store.isVisible(other)) continue;
        if (!lineMeetsBox(partBoxes, other * 6, lineFrom, lineTo, BOX_SLACK)) continue;
        sightHits.length = 0;
        store.castAt(other, ghostRay, sightHits);
        if (!sightHits.some((hit) => hit.distance < far)) continue;
        found.add(other);
        blocks.set(other, (blocks.get(other) ?? 0) + 1);
      }
      inWay.push(found);
    }
    const total = inWay.length;
    const fade = new Set<number>();
    const clear = total > 0 ? inWay.filter((found) => found.size === 0).length / total : 1;
    if (total > 0 && clear < STEP_SEEN_ENOUGH) for (const [part, lines] of blocks) if (lines / total >= STEP_BLOCK_SHARE && !stepCarriers.has(part)) fade.add(part);
    for (const part of planned.fade) if ((plan.fitAt[part] ?? -1) < at && store.isVisible(part)) fade.add(part);
    for (const part of planned.keep) fade.delete(part);
    return { fade, share: total > 0 ? inWay.filter((found) => [...found].every((part) => fade.has(part))).length / total : 1, clear };
  };

  /** Looks from `eye` at where the step's pieces go and fades what stands in front (see judgeSight). */
  const lookAtStep = (eye: Vector3) => {
    if (!guide || !steps.plan() || !building) return;
    sightKey = sightKeyFor(eye);
    sightCastAt = performance.now();
    const judged = judgeSight(eye);
    sightShare = judged.share;
    setStepGhosts(judged.fade);
  };

  /** See stepPlaceSight() in the Engine interface. */
  const placeSight = (eye: Vector3): number => {
    const plan = steps.plan();
    if (!guide || !plan || !building) return 1;
    const at = steps.state().step;
    const planned = plan.steps[at];
    if (!planned) return 1;
    const pieces = planned.movers.filter((mover) => mover.how === 'slide' && mover.rides < 0 && mover.dist > HELD_LEAST);
    if (pieces.length === 0) return sightShare;
    const store = guide.store;
    const count = partBoxes.length / 6;
    stage.modelRoot.updateMatrixWorld(true);
    let total = 0;
    let clear = 0;
    for (const mover of pieces) {
      const [low, high] = mover.seat;
      const taken = new Set<number>();
      const cell = (value: number, k: number): number => Math.min(PLACE_SIGHT_CELLS - 1, Math.max(0, Math.floor(((value - (low[k] ?? 0)) / Math.max((high[k] ?? 0) - (low[k] ?? 0), 1e-6)) * PLACE_SIGHT_CELLS)));
      for (const part of mover.parts) {
        for (const point of store.seatPoints(part, PLACE_SIGHT_POINTS)) {
          const key = (cell(point.x, 0) * PLACE_SIGHT_CELLS + cell(point.y, 1)) * PLACE_SIGHT_CELLS + cell(point.z, 2);
          if (taken.has(key)) continue;
          taken.add(key);
          sightPoint.copy(point).applyMatrix4(stage.modelRoot.matrixWorld);
          const reach = sight.copy(sightPoint).sub(eye).length();
          if (reach < 1e-6) continue;
          total += 1;
          ghostRay.set(eye, sight.divideScalar(reach));
          ghostRay.near = 0;
          const far = reach - STEP_SIGHT_SHORT;
          ghostRay.far = far;
          lineFrom.copy(eye).applyMatrix4(rootInverse);
          lineTo.copy(eye).addScaledVector(sight, far).applyMatrix4(rootInverse);
          let blocked = false;
          for (let other = 0; other < count && !blocked; other++) {
            const fit = plan.fitAt[other] ?? -1;
            // What is fitted (unless it is faded for the step), and this step's own pieces where they are now.
            if (fit > at || !store.isVisible(other) || (fit < at && stepGhosts.has(other))) continue;
            if (!lineMeetsBox(partBoxes, other * 6, lineFrom, lineTo, BOX_SLACK)) continue;
            sightHits.length = 0;
            store.castAt(other, ghostRay, sightHits);
            blocked = sightHits.some((hit) => hit.distance < far);
          }
          if (!blocked) clear += 1;
        }
      }
    }
    return total > 0 ? clear / total : 1;
  };

  // ---- The bearing: which way the front is, while neither word on the floor is in the picture ----

  let bearingNow: Bearing | null = null;
  let lastBearing = '';
  const bearingFrom = new Vector3();
  const bearingTo = new Vector3();
  /**
   * Works the bearing out again; called when the view has come to rest. Shown only while building
   * a step with neither FRONT nor REAR on show. The tag goes to the edge of the free area on the
   * side the front is (so where it sits says the same as its arrow), and steps along that edge
   * when a mark is already there.
   */
  const placeBearing = () => {
    let next: Bearing | null = null;
    const plan = steps.plan();
    // Which end of the machine the camera is at: more than a quarter turn round from straight in front is the rear.
    const from = rig.viewpoint();
    const round = ((((from.turnDeg + 180) % 360) + 360) % 360) - 180;
    const end: Bearing['end'] = Math.abs(round) > 90 ? 'rear' : 'front';
    const above = from.tiltDeg >= 78;
    // Seen from the rear the tag also carries a line of words, and is on show whatever else is: it is bigger.
    // In a strip of picture (a small phone) the two lines would lie over most of the model: one line of words there.
    let short = end === 'rear' && freeNow.bottom - freeNow.top < BEARING_SHORT_UNDER_PX;
    if (guide && plan && building && steps.state().step < plan.steps.length && !poseBounds.isEmpty() && (end === 'rear' || !labels.words().some((word) => word.shown))) {
      const camera = stage.camera;
      camera.updateMatrixWorld();
      const { width, height } = stage.size();
      // Two points on the floor under the middle of what is on show, the second a little further towards the front.
      const span = Math.max(poseBounds.max.x - poseBounds.min.x, poseBounds.max.z - poseBounds.min.z, 1);
      poseBounds.getCenter(bearingFrom);
      bearingFrom.y = stage.floorY();
      bearingTo.copy(bearingFrom).addScaledVector(guide.axes.front, span * 0.2);
      bearingFrom.project(camera);
      bearingTo.project(camera);
      let dx = ((bearingTo.x - bearingFrom.x) / 2) * width;
      let dy = (-(bearingTo.y - bearingFrom.y) / 2) * height;
      const far = Math.hypot(dx, dy);
      // Seen from so low and so squarely that the front points straight at the viewer: down the picture.
      if (!(far > 0.5) || !(bearingFrom.z < 1) || !(bearingTo.z < 1)) {
        dx = 0;
        dy = 1;
      } else {
        dx /= far;
        dy /= far;
      }
      // The pieces in hand, as they are on the canvas now: the outline of each (the tightest line round the eight
      // corners of its box, moved with it; see steps/outline.ts). The tag keeps off them too when it can, so that it
      // does not lie over the very thing the step is about. (The outline, not the upright rectangle round it: a
      // board seen at an angle leaves the corners of that rectangle empty, and in a strip of picture those corners
      // are the only room there is. And not spots dotted over the piece: a tag can lie between two spots and still
      // cover the corner of the board.) Eight points per piece, when the view has come to rest.
      const pieceOutlines: number[][] = [];
      /** The same for the pieces that ride another (the screws waiting over their holes in a board in hand): the tag keeps off those too when it can. */
      const riderOutlines: number[][] = [];
      const planned = plan.steps[steps.state().step];
      const pose = steps.pose();
      if (planned && pose) {
        const corner: [number, number, number] = [0, 0, 0];
        for (const mover of planned.movers) {
          if (mover.how !== 'slide') continue;
          const slot = mover.slot * 3;
          const [low, high] = mover.seat;
          const seenAt: number[] = [];
          for (let at = 0; at < 8; at++) {
            corner[0] = (at & 1 ? high[0] : low[0]) + (pose.offsets[slot] ?? 0);
            corner[1] = (at & 2 ? high[1] : low[1]) + (pose.offsets[slot + 1] ?? 0);
            corner[2] = (at & 4 ? high[2] : low[2]) + (pose.offsets[slot + 2] ?? 0);
            const seen = projectCad(corner);
            seenAt.push(seen.x, seen.y);
          }
          (mover.rides >= 0 ? riderOutlines : pieceOutlines).push(outlineOf(seenAt));
        }
      }
      /**
       * Where a tag of this size goes, and whether that place is clear of the pieces in hand; null when the free area
       * has no room for it. `fine` (the one-line tag): close to the edge, and tried all along it in short steps.
       */
      const placeTag = (half: { width: number; height: number }, fine: boolean): { x: number; y: number; clear: boolean } | null => {
        const edge = fine ? BEARING_EDGE_SHORT_PX : BEARING_EDGE_PX;
        const roomX = (freeNow.right - freeNow.left) / 2 - half.width - edge;
        const roomY = (freeNow.bottom - freeNow.top) / 2 - half.height - edge;
        if (!(roomX > 0 && roomY > 0)) return null;
        const midX = (freeNow.left + freeNow.right) / 2;
        const midY = (freeNow.top + freeNow.bottom) / 2;
        const reach = Math.min(Math.abs(dx) > 1e-6 ? roomX / Math.abs(dx) : Infinity, Math.abs(dy) > 1e-6 ? roomY / Math.abs(dy) : Infinity);
        const x = midX + dx * reach;
        const y = midY + dy * reach;
        // On a side edge it steps up or down; on the top or bottom edge, left or right.
        const onSide = Math.abs(dx) > 1e-6 && roomX / Math.abs(dx) <= (Math.abs(dy) > 1e-6 ? roomY / Math.abs(dy) : Infinity);
        const stride = fine ? BEARING_FINE_STEP_PX : onSide ? half.height * 2 + MARK_ROOM_PX : half.width * 2 + MARK_ROOM_PX;
        const onMark = (atX: number, atY: number): boolean =>
          marksNow.some((mark) => {
            if (!mark.visible) return false;
            const room = mark.small ? MARK_ROOM_SMALL_PX : MARK_ROOM_PX;
            const halfX = half.width + (mark.kind === 'here' ? (mark.width ?? 0) / 2 + MARK_ROOM_PX : room);
            const halfY = half.height + (mark.kind === 'here' ? (mark.height ?? 0) / 2 + MARK_ROOM_PX + 24 : room);
            return Math.abs(mark.x - atX) < halfX && Math.abs(mark.y - atY) < halfY;
          });
        const onAny = (outlines: readonly number[][], atX: number, atY: number): boolean => outlines.some((outline) => boxMeetsOutline(outline, atX - half.width - TAG_CLEAR_PX, atY - half.height - TAG_CLEAR_PX, atX + half.width + TAG_CLEAR_PX, atY + half.height + TAG_CLEAR_PX));
        // The places along the edge, nearest first. (The one-line tag is tried all along the edge: where there is little room, the one place that is clear may be at its end.)
        const moves: number[] = [0];
        const most = fine ? Math.ceil((2 * (onSide ? roomY : roomX)) / stride) : 3;
        for (let move = 1; move <= most; move++) moves.push(move, -move);
        // First a place that is off every mark and off every piece in hand, the waiting screws too; then one off every
        // mark and off the pieces that carry them (the board); when there is none, one that is off every mark.
        for (const off of [2, 1, 0]) {
          let last = '';
          for (const move of moves) {
            const tryX = onSide ? x : Math.min(midX + roomX, Math.max(midX - roomX, x + move * stride));
            const tryY = onSide ? Math.min(midY + roomY, Math.max(midY - roomY, y + move * stride)) : y;
            // (Past the end of the edge every step is the same place: looked at once.)
            const key = `${tryX.toFixed(1)},${tryY.toFixed(1)}`;
            if (key === last) continue;
            last = key;
            if (onMark(tryX, tryY) || (off >= 1 && onAny(pieceOutlines, tryX, tryY)) || (off >= 2 && onAny(riderOutlines, tryX, tryY))) continue;
            return { x: tryX, y: tryY, clear: off >= 1 };
          }
        }
        return { x, y, clear: false };
      };
      let placed = placeTag(short ? BEARING_HALF_SHORT : end === 'rear' ? BEARING_HALF_REAR : BEARING_HALF, short);
      // The two lines of the rear tag find no place clear of the piece in hand (a picture a little taller than a strip):
      // the one line is tried, and taken when it does.
      if (end === 'rear' && !short && placed && !placed.clear) {
        const one = placeTag(BEARING_HALF_SHORT, true);
        if (one && one.clear) {
          placed = one;
          short = true;
        }
      }
      if (placed) next = { x: placed.x, y: placed.y, angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI, end, above, short };
    }
    const key = next ? `${next.x.toFixed(0)},${next.y.toFixed(0)},${next.angleDeg.toFixed(0)},${next.end}${next.above ? 'a' : ''}${next.short ? 's' : ''}` : '';
    if (key === lastBearing) return;
    lastBearing = key;
    bearingNow = next;
    emit('bearing', next);
  };
  const removeBearingListener = stage.onSettle(placeBearing);

  // When the view comes to rest somewhere other than where the lines of sight were last cast from
  // (the person walked round the machine, or the panels moved the picture), look again. Never
  // while a step plays: the answer does not depend on the moment inside the step.
  const lookAgainAtStep = () => {
    window.clearTimeout(sightTimer);
    sightTimer = 0;
    if (!guide || !building || steps.state().playing) return;
    if (sightKeyFor(stage.camera.position) === sightKey) return;
    const wait = GHOST_EVERY_MS - (performance.now() - sightCastAt);
    if (wait > 0) {
      sightTimer = window.setTimeout(lookAgainAtStep, wait);
      return;
    }
    lookAtStep(stage.camera.position);
  };
  const removeSightListener = stage.onSettle(lookAgainAtStep);

  const steps = createStepStage({
    guide: () => (guide ? { store: guide.store, styler: guide.styler, count: guide.parts.parts.length } : null),
    entering() {
      // The one way in: nothing of the blow-up or of a selection is left standing.
      stopRun();
      select(null);
      setMarked([], []);
      applyPose(0);
      building = true;
      emitExplode();
    },
    placed: placeStep,
    posed(_plan, _stepIndex, pose) {
      if (pose) drawStepMarks(pose);
    },
    flying: () => rig.flying(),
    rested(plan, stepIndex) {
      refreshPartBoxes(plan.steps[stepIndex]?.active);
      placeHalo.stale = true;
    },
    left() {
      building = false;
      // The picture of the step goes: its marks, its cables, what was faded for it.
      if (guide) {
        guide.seatMarks.setStep(null, 0, guide.geometries, guide.parts.parts);
        guide.cableDraw.setStep(null);
      }
      spots = [];
      sightPoints = [];
      sightShare = 1;
      sightKey = '';
      window.clearTimeout(sightTimer);
      sightTimer = 0;
      setStepGhosts(new Set());
      emitMarks();
      placeBearing();
      tellBehind([]);
      // Back to the whole model, assembled: every part's own box counts again.
      labels.setBlockers(partBoxes, rootInverse, guide?.lifted);
      refreshBounds();
      ghostView = '';
      placeHalo.stale = true;
      if (guide) rig.frameBox(sceneBox, { subject: 'model' });
    },
    addTicker: (ticker) => stage.addTicker(ticker),
    onRest: (listener) => stage.onSettle(listener),
    invalidate: () => stage.invalidate(),
    wake: () => stage.wake(),
    reducedMotion: prefersReducedMotion,
    // At rest means more than "a frame was drawn that asked for no other". Coming to rest is also
    // when the engine looks again at what stands in the way (of the selected part, of the step's
    // pieces): that look may start a fade at once, or be put off by a timer for a moment and
    // start one then. Either way more frames follow. So this settles only when a frame came to
    // rest, nothing that listens to that asked for another, and no such second look is still due.
    atRest: () =>
      new Promise<void>((done) => {
        const lookDue = () => ghostTimer !== 0 || sightTimer !== 0 || landmarkTimer !== 0;
        let checking = false;
        let stop = () => {};
        const check = () => {
          checking = false;
          // A frame is on its way: it comes to rest in its turn, and this is asked again then.
          if (stage.frameDue()) return;
          if (lookDue()) {
            // The look happens on a timer and may change nothing at all (so no frame would follow): ask again after it.
            checking = true;
            window.setTimeout(check, AT_REST_POLL_MS);
            return;
          }
          stop();
          done();
        };
        stop = stage.onSettle(() => {
          if (checking) return;
          checking = true;
          // After every other listener of this moment has had its say.
          queueMicrotask(check);
        });
        stage.invalidate();
      }),
    emit: (state) => emit('step', state),
  });

  // True when a point (on screen axes) is drawn inside the area the page's panels leave free.
  const freeNow = { left: 0, top: 0, right: 0, bottom: 0 };
  const lineArea: LineArea = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  const flat = new Vector3();
  const inFreeArea = (point: Vector3): boolean => {
    flat.copy(point).project(stage.camera);
    if (!(flat.z > -1 && flat.z < 1)) return false;
    const { width, height } = stage.size();
    const x = ((flat.x + 1) / 2) * width;
    const y = ((1 - flat.y) / 2) * height;
    return x >= freeNow.left - 0.5 && x <= freeNow.right + 0.5 && y >= freeNow.top - 0.5 && y <= freeNow.bottom + 0.5;
  };

  // The window through the faded parts follows the selected part across the picture.
  let windowNow: { x: number; y: number; halfWidth: number; halfHeight: number } | null = null;
  const placeWindow = () => {
    if (!guide || selectedIndex === null || ghostNow.size === 0) {
      // Parts that are fading back to solid keep the window they had; with none left there is none.
      if (ghostNow.size === 0) windowNow = null;
      // Parts faded for a step, with nothing selected, are see-through all over.
      if (guide && selectedIndex === null && (stepGhosts.size > 0 || markGhosts.size > 0) && windowNow) {
        windowNow = null;
        guide.store.setFadeWindow(null);
      }
      return;
    }
    // Seen from straight above, what is in the way is taken off the picture: there is no window.
    if (selectionHide) {
      if (windowNow) {
        windowNow = null;
        guide.store.setFadeWindow(null);
      }
      return;
    }
    const span = screenSpan(selectedIndex);
    if (!span) return;
    const { width, height } = stage.size();
    partBounds(selectedIndex, spotBox).getCenter(centre).project(stage.camera);
    const pad = Math.max(WINDOW_PAD_PX, Math.max(span.width, span.height) * WINDOW_PAD);
    // An oval through the corners of the part's box on screen, plus the room round it.
    windowNow = { x: ((centre.x + 1) / 2) * width, y: ((1 - centre.y) / 2) * height, halfWidth: span.width * Math.SQRT1_2 + pad, halfHeight: span.height * Math.SQRT1_2 + pad };
    // The drawing counts its own pixels, from the bottom left.
    const scale = stage.renderer.getPixelRatio();
    guide.store.setFadeWindow({ x: windowNow.x * scale, y: (height - windowNow.y) * scale, halfWidth: windowNow.halfWidth * scale, halfHeight: windowNow.halfHeight * scale, soft: WINDOW_SOFT, rest: WINDOW_REST });
  };
  // True when a point (on screen axes) is drawn inside the window, where faded parts are see-through.
  const inWindow = (point: Vector3): boolean => {
    if (!windowNow) return true;
    flat.copy(point).project(stage.camera);
    const { width, height } = stage.size();
    const across = (((flat.x + 1) / 2) * width - windowNow.x) / windowNow.halfWidth;
    const upward = (((1 - flat.y) / 2) * height - windowNow.y) / windowNow.halfHeight;
    return Math.hypot(across, upward) <= 1 + WINDOW_SOFT / 2;
  };

  // Last, so the labels are turned after every other ticker has moved the camera for this frame.
  const removeLabelTicker = stage.addTicker((now) => {
    const camera = stage.camera;
    camera.updateMatrixWorld();
    const { width, height } = stage.size();
    const covered = rig.insets();
    freeNow.left = covered.left;
    freeNow.top = covered.top;
    freeNow.right = width - covered.right;
    freeNow.bottom = height - covered.bottom;
    const subject = rig.framedSubject();
    const fading = labels.face(camera, height, {
      holdingPart: selectedIndex !== null && subject === 'part',
      // While the camera is holding the whole model the words are framed with it, and are inside by then.
      inView: subject === 'model' ? undefined : inFreeArea,
      // While building, a word that is behind what is built or behind the piece in hand is put away, not shown through it.
      hideBehind: building,
      nowMs: now,
      // (A still of a step is one frame: the words are where they end up at once.)
      fadeMs: prefersReducedMotion() || picturing ? 0 : WORD_FADE_MS,
    });
    placeHalo();
    placeWindow();
    // The selected part's own line stays inside the free area (the same work whatever the model's size).
    lineArea.left = freeNow.left;
    lineArea.top = freeNow.top;
    lineArea.right = freeNow.right;
    lineArea.bottom = freeNow.bottom;
    lineArea.width = width;
    lineArea.height = height;
    guide?.trails.fit(camera, lineArea);
    return fading;
  });

  const disposeGeometries = (geometries: Map<string, LoadedGeometry>) => {
    for (const loaded of geometries.values()) {
      loaded.geometry.boundsTree = undefined;
      loaded.geometry.dispose();
    }
  };

  const closeGuide = () => {
    stopArriving();
    if (!guide) return;
    // The steps belong to the guide that is closing: build mode ends and its plan is dropped.
    steps.setPlan(null);
    building = false;
    stopRun();
    autoplay = 'none';
    amount = 0;
    rig.setApart(0);
    windowNow = null;
    homeView = null;
    restDirection = null;
    ghostTarget = new Set();
    selectionGhosts = new Set();
    selectionHide = false;
    partView = null;
    window.clearTimeout(landmarkTimer);
    landmarkTimer = 0;
    stepGhosts = new Set();
    cablePlan = null;
    ghostNow.clear();
    ghostView = '';
    window.clearTimeout(ghostTimer);
    ghostTimer = 0;
    if (selectedIndex !== null) emit('select', { id: null });
    selectedIndex = null;
    emitMarker();
    markedParts = [];
    markedRings = [];
    markRest = null;
    markRedo = null;
    window.clearTimeout(markPoseTimer);
    markPoseTimer = 0;
    window.clearTimeout(markBehindTimer);
    markBehindTimer = 0;
    markBehindView = '';
    markFlyTo = null;
    markState.fill(0);
    markGhosts = new Set();
    markFadeKey = '';
    markFaint = false;
    lastMark = null;
    lastSides = [];
    emitRings();
    guide.stopBoundsTrees();
    stage.clearModel();
    poseBounds.makeEmpty();
    sceneBox.makeEmpty();
    groundBox.makeEmpty();
    partBoxes = new Float64Array(0);
    labels.setBlockers(partBoxes);
    labels.place(poseBounds, guide.axes, 0);
    guide.trails.dispose();
    guide.seatMarks.dispose();
    guide.cableDraw.dispose();
    guide.store.dispose();
    guide.materials.dispose();
    disposeGeometries(guide.geometries);
    guide = null;
    emitExplode();
  };

  // Puts a downloaded bundle on the stage. If any step throws, everything made so far is taken
  // down again, so a guide that cannot be shown never leaves a model behind that cannot be used.
  const show = (bundle: LoadedBundle, startMs: number, autoplayWanted: boolean) => {
    let materials: MaterialLibrary | null = null;
    let store: PartStore | null = null;
    let trails: Trails | null = null;
    let seatMarks: SeatMarks | null = null;
    let cableDraw: CableDraw | null = null;
    let stopBoundsTrees: (() => void) | null = null;
    try {
      const parts = bundle.parts.parts;
      materials = makeMaterials();
      coatDrawn = TIERS[stage.quality().tier].coat;
      store = createPlainStore({
        parts,
        geometries: bundle.geometries,
        materials,
        onRecolour: stage.invalidate,
        onReshape: stage.invalidateShadows,
      });
      const plan = planExplode(parts);
      // Nothing has moved yet: these are the boxes of the assembled model.
      const assembledBoxes = new Float64Array(parts.length * 6);
      const assembledBox = new Box3();
      parts.forEach((_, index) => {
        store?.boundsOf(index, assembledBox);
        assembledBox.min.toArray(assembledBoxes, index * 6);
        assembledBox.max.toArray(assembledBoxes, index * 6 + 3);
      });
      const cadBounds = boxFromTuple(bundle.parts.bbox);
      const cadSize = cadBounds.getSize(new Vector3()).length();
      // Each moving piece seats at the middle of its parts' bounds.
      const seats = plan.movers.map((mover) => {
        const seat = new Box3();
        for (const index of mover.parts) {
          const part = parts[index];
          if (part) seat.union(boxFromTuple(part.bbox));
        }
        return seat.getCenter(new Vector3());
      });
      store.setEdges(look.edges);
      trails = createTrails({
        seats,
        leaders: plan.movers.map((mover) => mover.parts[0] ?? 0),
        fasteners: plan.movers.map((mover) => mover.parts.every((index) => parts[index]?.class === 'fastener')),
        // A screw that rides with the part it holds down: its line runs to its hole in that part, where the part is now.
        hosts: plan.movers.map((mover) => (mover.host >= 0 ? (plan.hostOf[mover.parts[0] ?? -1] ?? -1) : -1)),
        // Half the size of each piece: its own line stops at its face, not in its middle.
        halves: plan.movers.map((mover) => {
          const whole = new Box3();
          for (const index of mover.parts) {
            const part = parts[index];
            if (part) whole.union(boxFromTuple(part.bbox));
          }
          return whole.isEmpty() ? new Vector3() : whole.getSize(new Vector3()).multiplyScalar(0.5);
        }),
        heldUntil: plan.movers.map((mover) => holdOf(plan, mover)),
        style: look.trail,
        dash: cadSize * 0.012,
        gap: cadSize * 0.008,
      });
      seatMarks = createSeatMarks(look.step, cadSize);
      cableDraw = createCableDraw(look.step, cadSize);
      const content = new Group();
      content.name = 'guide';
      content.add(store.object3d, trails.object3d, trails.strong, seatMarks.object3d, cableDraw.object3d);

      const assembled = stage.setModel(content, cadBounds, bundle.parts);
      rootInverse.copy(stage.modelRoot.matrixWorld).invert();
      const axes = viewAxes(bundle.parts);
      // How tall the model stands when it is fully blown apart: every part's box, slid all the way out.
      // (And when it is closed, measured the same way, so that "not open at all" is exactly 0.)
      const apartBox = new Box3();
      const closedBox = new Box3();
      parts.forEach((_, index) => {
        const at = index * 6;
        const x = plan.full[index * 3] ?? 0;
        const y = plan.full[index * 3 + 1] ?? 0;
        const z = plan.full[index * 3 + 2] ?? 0;
        closedBox.expandByPoint(middle.set(assembledBoxes[at] ?? 0, assembledBoxes[at + 1] ?? 0, assembledBoxes[at + 2] ?? 0));
        closedBox.expandByPoint(middle.set(assembledBoxes[at + 3] ?? 0, assembledBoxes[at + 4] ?? 0, assembledBoxes[at + 5] ?? 0));
        apartBox.expandByPoint(middle.set((assembledBoxes[at] ?? 0) + x, (assembledBoxes[at + 1] ?? 0) + y, (assembledBoxes[at + 2] ?? 0) + z));
        apartBox.expandByPoint(middle.set((assembledBoxes[at + 3] ?? 0) + x, (assembledBoxes[at + 4] ?? 0) + y, (assembledBoxes[at + 5] ?? 0) + z));
      });
      if (!apartBox.isEmpty()) apartBox.applyMatrix4(stage.modelRoot.matrixWorld);
      if (!closedBox.isEmpty()) closedBox.applyMatrix4(stage.modelRoot.matrixWorld);
      // Which way is up in the model's own frame, and how high the assembled model reaches along
      // it: a part whose underside is above that has been lifted clear of the machine.
      const liftedUp = new Vector3(0, 1, 0).transformDirection(rootInverse);
      const liftedTop: number[] = [Infinity];
      reachOfBoxes(assembledBoxes, parts.length, [liftedUp.x, liftedUp.y, liftedUp.z], liftedTop);
      amount = 0;
      stage.setApart(0);
      rig.setApart(0);
      guide = {
        parts: bundle.parts,
        indexOfId: new Map(parts.map((part, index) => [part.id, index])),
        geometries: bundle.geometries,
        materials,
        store,
        styler: createPartStyler(store, parts.length, look),
        plan,
        offsets: new Float64Array(parts.length * 3),
        assembledBoxes,
        trails,
        seatMarks,
        cableDraw,
        axes,
        assembledSize: assembled.getSize(new Vector3()).length(),
        assembledHeight: assembled.max.y - assembled.min.y,
        lifted: { up: liftedUp, above: liftedTop[0] ?? Infinity },
        closedHeight: closedBox.isEmpty() ? 0 : closedBox.max.y - closedBox.min.y,
        apartHeight: apartBox.isEmpty() ? 0 : apartBox.max.y - apartBox.min.y,
        stopBoundsTrees: () => {},
        glbBytes: bundle.glbBytes,
        loadMs: 0,
      };
      rig.setModel(assembled, axes);
      refreshBounds();
      rig.setView('three-quarter', 0);
      stopBoundsTrees = buildBoundsTrees([...bundle.geometries.values()].map((loaded) => loaded.geometry));
      guide.stopBoundsTrees = stopBoundsTrees;
      // The model fades in, unless the person asked for reduced motion: then it is simply there.
      if (!prefersReducedMotion()) {
        arriving = { startMs: performance.now() };
        stage.setVeil(1);
      }
      stage.wake();
      stage.renderNow();
      guide.loadMs = Math.round(performance.now() - startMs);
      emit('loaded', { parts: bundle.parts, report: bundle.report, reportState: bundle.reportState, privateHere: bundle.privateHere });
      beginAutoplay(autoplayWanted);
      emitExplode();
    } catch (error) {
      stopArriving();
      guide = null;
      selectedIndex = null;
      stopBoundsTrees?.();
      stage.clearModel();
      poseBounds.makeEmpty();
      sceneBox.makeEmpty();
      trails?.dispose();
      seatMarks?.dispose();
      cableDraw?.dispose();
      store?.dispose();
      materials?.dispose();
      disposeGeometries(bundle.geometries);
      throw error;
    }
  };

  const open = async (guideId: string, abort: AbortController, autoplayWanted: boolean): Promise<void> => {
    const startMs = performance.now();
    let bundle;
    try {
      bundle = await loadBundle(guideId, (progress) => abort.signal.aborted || emit('progress', progress), abort.signal);
    } catch (error) {
      if (abort.signal.aborted) return; // a newer load() took over; its result is the one that counts
      throw error;
    }
    if (abort.signal.aborted) {
      disposeGeometries(bundle.geometries);
      return;
    }
    show(bundle, startMs, autoplayWanted);
  };

  const indexOf = (id: string): number | null => guide?.indexOfId.get(id) ?? null;

  // ---- Looks and the panels, for the page and for the pictures ----

  /** Draws the guide in another look. `tell`: the page is told (a picture's own change of look and its change back are not). */
  const switchLook = (next: Look, tell: boolean) => {
    look = next;
    stage.wake();
    stage.setLook(look);
    labels.setStyle(look.floorLabel);
    redress();
    followPose(); // the floor words are wider or narrower in another lettering, and they are part of what is framed
    if (tell) emit('look', { look });
    stage.invalidate();
  };

  /** See setViewInsets in the Engine interface. `lastingArea` null forgets the area given before (for putting things back after a picture). */
  const setInsetsNow = (insets: Insets, ms?: number, lastingArea?: { width: number; height: number } | null) => {
    stage.wake();
    const before = lastingAreaNow;
    if (lastingArea) lastingAreaNow = { ...lastingArea };
    else if (lastingArea === null) lastingAreaNow = null;
    const holdingStep = building && rig.framedSubject() === STEP_SUBJECT;
    // The floor words are drawn smaller in a narrow free area (set before the camera frames things again for the new area).
    if (lastingArea !== undefined) {
      labels.setHeightPx(labelHeightPx(lastingArea?.width ?? 0));
      labels.setNarrow(narrowShare(lastingArea?.width ?? 0));
    }
    const was = rig.insets();
    rig.setInsets(insets, ms, lastingArea);
    const moved = was.left !== insets.left || was.top !== insets.top || was.right !== insets.right || was.bottom !== insets.bottom;
    // The free area changed while the camera holds marked parts: the rig frames them again for it, from the same side.
    // Where it then stands is not where frameParts sent it, so how the marked pieces are seen is looked at where the camera really is.
    if (moved && rig.framedSubject() === MARKED_SUBJECT) markFlyTo = null;
    // The free area changed while the camera holds the selected part: is a second part still in the picture?
    if (moved) keepLandmark();
    // The corner a step is seen from suits the shape of the free area. When that shape changes
    // while the step's own view still stands, the step is framed again for it.
    if (holdingStep && lastingArea && (!before || before.width !== lastingArea.width || before.height !== lastingArea.height)) frameStep(ms);
  };

  // ---- Pictures for paper and for the Kit (see pictures.ts) ----

  const pictureQueue = createPictureQueue();
  let partPainter: PartPainter | null = null;
  const contextGone = (): boolean => stage.renderer.getContext().isContextLost();

  /**
   * The still of a step: the stage is held at the picture's size with no panels, in Studio, the
   * step is put on show at t = 0 with the camera where the step's view puts it (no flight), every
   * fade where it ends up, one frame is drawn and copied, and the size, the panels and the look go
   * back as they were. All in one go, so nothing else draws in between.
   */
  const takeStepPicture = (at: number, size: PictureSize): StepPictureResult | null => {
    const plan = steps.plan();
    if (!guide || !plan || !Number.isInteger(at) || at < 0 || at >= plan.steps.length || contextGone()) return null;
    const layout = stepLayout(size);
    const lookWas = look;
    const insetsWas = rig.insets();
    const lastingWas = lastingAreaNow ? { ...lastingAreaNow } : null;
    let result: StepPictureResult | null = null;
    picturing = true;
    try {
      if (look !== STUDIO) switchLook(STUDIO, false);
      if (!stage.holdPictureSize(layout)) return null;
      try {
        setInsetsNow({ left: 0, top: 0, right: 0, bottom: 0 }, 0, { width: layout.width, height: layout.height });
        stopArriving();
        steps.show(at, 0);
        // Where the step's view puts the camera, at once (show() starts the usual flight there).
        const framing = frameStep(0);
        if (framing) lookAtStep(framing.position);
        stage.renderNow();
        const image = canvasPicture(stage.canvas, size.width, size.height);
        // The bearing for this frame (it is usually worked out as a frame comes to rest; this one may not have).
        placeBearing();
        const front = bearingNow ? { x: Math.round((bearingNow.x / layout.width) * 1e4) / 1e4, y: Math.round((bearingNow.y / layout.height) * 1e4) / 1e4, angleDeg: Math.round(bearingNow.angleDeg), rear: bearingNow.end === 'rear' } : null;
        if (image) result = { image, marks: markShares(marksNow, layout.width, layout.height), width: size.width, height: size.height, front, scale: layout.ratio };
      } finally {
        picturing = false;
        stage.holdPictureSize(null);
      }
    } finally {
      picturing = false;
      setInsetsNow(insetsWas, 0, lastingWas);
      if (look !== lookWas) switchLook(lookWas, false);
      // The step's view again, for the canvas as it really is.
      if (building && guide && steps.plan()) {
        const framing = frameStep(0);
        if (framing) lookAtStep(framing.position);
      }
      stage.invalidate();
    }
    return result;
  };

  /** The picture of some parts: their shapes in a scene of the painter's own (see createPartPainter). Reads the guide, changes nothing. */
  const takePartPicture = (ids: readonly string[], size: PictureSize): string | null => {
    if (!guide || contextGone()) return null;
    const open = guide;
    const toScreen = stage.modelRoot.matrixWorld;
    const seen = new Set<number>();
    const parts: PaintedPart[] = [];
    const corners: number[] = [];
    const corner = new Vector3();
    for (const id of ids) {
      const index = open.indexOfId.get(id);
      if (index === undefined || seen.has(index)) continue;
      seen.add(index);
      const part = open.parts.parts[index];
      const loaded = part ? open.geometries.get(part.g) : undefined;
      if (!part || !loaded) continue;
      // Where the part is drawn in the assembled model: placement, then the GLB node, on screen axes.
      const matrix = new Matrix4().multiplyMatrices(toScreen, matrixFromMat34(part.m)).multiply(loaded.nodeMatrix);
      parts.push({ geometry: loaded.geometry, matrix, finish: finishFor(STUDIO, part) });
      const at = index * 6;
      const box = open.assembledBoxes;
      for (let each = 0; each < 8; each++) {
        corner.set(box[at + (each & 1 ? 3 : 0)] ?? 0, box[at + (each & 2 ? 4 : 1)] ?? 0, box[at + (each & 4 ? 5 : 2)] ?? 0).applyMatrix4(toScreen);
        corners.push(corner.x, corner.y, corner.z);
      }
    }
    if (parts.length === 0) return null;
    partPainter ??= createPartPainter(stage.renderer);
    return partPainter.paint(parts, corners, threeQuarterDirection(open.axes, size.width, size.height), open.axes, size, stage.scene.environment);
  };

  return {
    load(guideId, options) {
      stage.wake();
      loading?.abort();
      closeGuide(); // the previous guide leaves the screen at once, not when the new one arrives
      const abort = new AbortController();
      loading = abort;
      current = open(guideId, abort, options?.autoplay !== false);
      return current;
    },

    steps,

    storePoseKey() {
      if (!guide) return '';
      const store = guide.store;
      const count = guide.parts.parts.length;
      const shown = new Uint8Array(count);
      const offsets = new Float64Array(count * 3);
      const opacity = new Float32Array(count);
      for (let index = 0; index < count; index++) {
        // A part the step on show takes off the picture is still fitted, as far as the pose goes.
        // ...and so is a part the selection has taken off it (a cover, seen from straight above).
        shown[index] = store.isVisible(index) || ghostNow.has(index) || (building && guide.styler.state.hidden?.[index] === 1) ? 1 : 0;
        store.offsetOf(index, middle).toArray(offsets, index * 3);
        // A part faded because it is in the way of the selected part is still where and what the pose says.
        opacity[index] = ghostNow.has(index) ? (guide.styler.state.poseOpacity[index] ?? 1) : store.opacityOf(index);
      }
      return poseKey({ shown, offsets, opacity, cableDrawn: steps.cableDrawn() });
    },

    partsShown() {
      if (!guide) return 0;
      let shown = 0;
      for (let index = 0; index < guide.parts.parts.length; index++) if (guide.store.isVisible(index)) shown += 1;
      return shown;
    },

    stepViewKey() {
      if (!guide || !building) return '';
      const view = rig.viewpoint();
      const faded = [...stepGhosts].map((index) => guide?.parts.parts[index]?.id ?? '').sort();
      return `${view.turnDeg.toFixed(1)}|${view.tiltDeg.toFixed(1)}|${Math.round(view.distance)}|${faded.join(',')}`;
    },

    stepMarks: () => marksNow.map((mark) => ({ ...mark })),

    stepSeatMarks: () => (guide && building ? guide.seatMarks.count() : { ghosts: 0, outlines: 0, trails: 0 }),

    stepCables() {
      const plan = steps.plan();
      const planned = plan && building ? plan.steps[steps.state().step] : undefined;
      if (!guide || !plan || !planned) return [];
      const amounts = steps.cableDrawn();
      return planned.cables.map((index) => {
        const cable = plan.cables[index];
        return { binding: plan.bindings[cable?.binding ?? -1]?.key ?? '', drawn: amounts[index] ?? 0, shaped: (cable?.part ?? -1) >= 0, route: !!cable?.path };
      });
    },

    stepRoutePasses: () => (guide && building ? guide.cableDraw.passes() : []),

    stepOutlinesDrawn: () => (guide && building ? guide.seatMarks.outlinesDrawn() : []),

    ownLines: () => (guide ? guide.store.ownLines().map((index) => guide?.parts.parts[index]?.id ?? '').filter((id) => id !== '') : []),

    pixelsAt(points) {
      const canvas = stage.canvas;
      const { width, height } = stage.size();
      if (!(width > 0 && height > 0) || contextGone()) return points.map(() => []);
      stage.renderNow();
      try {
        const copy = document.createElement('canvas');
        copy.width = canvas.width;
        copy.height = canvas.height;
        const paint = copy.getContext('2d', { willReadFrequently: true });
        if (!paint) return points.map(() => []);
        paint.drawImage(canvas, 0, 0);
        const data = paint.getImageData(0, 0, copy.width, copy.height).data;
        const across = copy.width / width;
        const down = copy.height / height;
        return points.map(({ x, y }) => {
          const px = Math.floor(x * across);
          const py = Math.floor(y * down);
          if (!(px >= 0 && py >= 0 && px < copy.width && py < copy.height)) return [];
          const at = (py * copy.width + px) * 4;
          return [data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0];
        });
      } catch {
        return points.map(() => []);
      }
    },

    stepMarksAgain() {
      emitMarks();
      return marksNow.length;
    },

    stepSight: () => (building ? sightShare : 1),

    stepSightFrom(from) {
      const plan = steps.plan();
      const none = { sight: 1, clear: 1, faded: [] };
      if (!guide || !plan || !building) return none;
      const at = steps.state().step;
      if (at >= plan.steps.length) return none;
      const view = viewOfStep(plan, at, guide.parts);
      viewBox.min.fromArray(view.box[0]);
      viewBox.max.fromArray(view.box[1]);
      viewBox.applyMatrix4(stage.modelRoot.matrixWorld);
      const direction = new Vector3().fromArray(directionAt(guide.parts, from.turn, from.tilt)).transformDirection(stage.modelRoot.matrixWorld);
      const framing = rig.planBox(viewBox, { direction, minSize: view.minSize, subject: STEP_SUBJECT });
      if (!framing) return none;
      const judged = judgeSight(framing.position);
      return { sight: judged.share, clear: judged.clear, faded: [...judged.fade].map((index) => guide?.parts.parts[index]?.id ?? '').filter(Boolean).sort() };
    },

    stepPlaceSight(from) {
      const plan = steps.plan();
      if (!guide || !plan || !building) return 1;
      stage.camera.updateMatrixWorld();
      if (!from) return placeSight(stage.camera.position);
      const at = steps.state().step;
      if (at >= plan.steps.length) return 1;
      const view = viewOfStep(plan, at, guide.parts);
      viewBox.min.fromArray(view.box[0]);
      viewBox.max.fromArray(view.box[1]);
      viewBox.applyMatrix4(stage.modelRoot.matrixWorld);
      const direction = new Vector3().fromArray(directionAt(guide.parts, from.turn, from.tilt)).transformDirection(stage.modelRoot.matrixWorld);
      const framing = rig.planBox(viewBox, { direction, minSize: view.minSize, subject: STEP_SUBJECT });
      return framing ? placeSight(framing.position) : 1;
    },

    stepBearing: () => (bearingNow ? { ...bearingNow } : null),

    stepHoleStands() {
      const plan = steps.plan();
      if (!guide || !plan || !building) return [];
      const at = steps.state().step;
      if (at >= plan.steps.length) return [];
      viewOfStep(plan, at, guide.parts);
      const choice = holeChoices.get(plan)?.get(holeKey(at, stepArea()));
      return choice ? choice.tried.map(({ turn, tilt, plain, place }, index) => ({ turn, tilt, plain, place, chosen: index === choice.chosen })) : [];
    },

    stepBehind: () => [...behindNow],

    stepSeenFrom(n) {
      const plan = steps.plan();
      if (!guide || !plan || n < 0 || n >= plan.steps.length) return null;
      return endOf(standOf(plan, n, guide.parts, stepArea()));
    },

    stepMarkBlockers() {
      const plan = steps.plan();
      if (!guide || !plan || !building) return [];
      const at = steps.state().step;
      const store = guide.store;
      const count = partBoxes.length / 6;
      stage.modelRoot.updateMatrixWorld(true);
      const eye = stage.camera.position;
      const out: { label: string; kind: string; covered: boolean; behind: string[] }[] = [];
      for (const spot of spots) {
        if (spot.kind === 'here') continue;
        const drawn = marksNow.find((mark) => mark.kind === spot.kind && mark.label === spot.label);
        sightPoint.fromArray(spot.at).applyMatrix4(stage.modelRoot.matrixWorld);
        const reach = sight.copy(sightPoint).sub(eye).length();
        const far = reach - MARK_BODY_SHORT;
        const behind: string[] = [];
        if (far > 0) {
          ghostRay.set(eye, sight.divideScalar(reach));
          ghostRay.near = 0;
          ghostRay.far = far;
          lineFrom.copy(eye).applyMatrix4(rootInverse);
          lineTo.copy(eye).addScaledVector(sight, far).applyMatrix4(rootInverse);
          for (let other = 0; other < count; other++) {
            if ((plan.fitAt[other] ?? -1) >= at || !store.isVisible(other) || stepGhosts.has(other)) continue;
            if (!lineMeetsBox(partBoxes, other * 6, lineFrom, lineTo, BOX_SLACK)) continue;
            sightHits.length = 0;
            store.castAt(other, ghostRay, sightHits);
            if (sightHits.some((hit) => hit.distance < far)) behind.push(guide.parts.parts[other]?.id ?? '');
          }
        }
        out.push({ label: spot.label, kind: spot.kind, covered: drawn?.covered ?? false, behind });
      }
      return out;
    },

    stepFaded: () => [...stepGhosts].map((index) => guide?.parts.parts[index]?.id ?? '').filter(Boolean).sort(),

    stepClash(n) {
      const plan = steps.plan();
      const at = n - 1;
      const planned = plan?.steps[at];
      if (!guide || !plan || !planned) return [];
      const parts = guide.parts.parts;
      const geometries = guide.geometries;
      const placedOf = (index: number): Matrix4 | null => {
        const part = parts[index];
        const loaded = part ? geometries.get(part.g) : undefined;
        return part && loaded ? matrixFromMat34(part.m).multiply(loaded.nodeMatrix) : null;
      };
      /** A tree over each shape's surface: the one built for picking when it is there, else one made for this check. */
      const trees = new Map<BufferGeometry, MeshBVH>();
      const treeOf = (index: number) => {
        const part = parts[index];
        const geometry = part ? geometries.get(part.g)?.geometry : undefined;
        if (!geometry) return null;
        let tree = trees.get(geometry);
        if (!tree) {
          tree = geometry.boundsTree instanceof MeshBVH ? geometry.boundsTree : new MeshBVH(geometry, { indirect: true });
          trees.set(geometry, tree);
        }
        return { geometry, tree };
      };
      /** Which mover of this step fits a part (when it is one of this step's). */
      const moverOf = new Map<number, number>();
      planned.movers.forEach((mover, index) => {
        for (const part of mover.parts) moverOf.set(part, index);
      });
      const out: { piece: string; hits: string[] }[] = [];
      const toOther = new Matrix4();
      const slide = new Matrix4();
      planned.movers.forEach((mover, moverIndex) => {
        if (mover.how !== 'slide' || !(mover.dist > 0)) return;
        const hits = new Set<string>();
        // A part this piece already cuts into where it SITS is the model's own overlap (a power
        // supply drawn through a wall with no opening for it), not something the way in adds.
        const seated = new Set<string>();
        for (const share of [1, 0, 0.2, 0.4, 0.6, 0.8]) {
          const far = mover.dist * (1 - share);
          const dx = mover.dir[0] * far;
          const dy = mover.dir[1] * far;
          const dz = mover.dir[2] * far;
          for (const index of mover.parts) {
            const mine = parts[index];
            const own = treeOf(index);
            const placed = placedOf(index);
            if (!mine || !own || !placed) continue;
            for (let other = 0; other < parts.length; other++) {
              // What is in place by the time this piece moves: everything fitted by an earlier step, and the pieces of this step that went in before it.
              const fit = plan.fitAt[other] ?? -1;
              const earlier = moverOf.get(other);
              if (fit > at || (fit === at && (earlier === undefined || earlier >= moverIndex || (planned.movers[earlier]?.item ?? 0) >= mover.item))) continue;
              const theirs = parts[other];
              if (!theirs || hits.has(theirs.id) || seated.has(theirs.id)) continue;
              // Boxes first (a few comparisons); boxes that only touch are not in each other's way.
              const a = mine.bbox;
              const b = theirs.bbox;
              if (a[0][0] + dx >= b[1][0] - 0.5 || a[1][0] + dx <= b[0][0] + 0.5 || a[0][1] + dy >= b[1][1] - 0.5 || a[1][1] + dy <= b[0][1] + 0.5 || a[0][2] + dz >= b[1][2] - 0.5 || a[1][2] + dz <= b[0][2] + 0.5) continue;
              const against = treeOf(other);
              const otherPlaced = placedOf(other);
              if (!against || !otherPlaced) continue;
              // This piece's surface, slid out, in the frame of the other part's surface.
              toOther.copy(otherPlaced).invert().multiply(slide.makeTranslation(dx, dy, dz)).multiply(placed);
              if (against.tree.intersectsGeometry(own.geometry, toOther)) (share === 1 ? seated : hits).add(theirs.id);
            }
          }
        }
        if (hits.size > 0) out.push({ piece: parts[mover.parts[0] ?? -1]?.id ?? '', hits: [...hits].sort() });
      });
      return out;
    },

    ready: () => current,

    selectPart(id) {
      stage.wake();
      if (!guide) return;
      select(id === null ? null : indexOf(id));
    },

    selected: () => (guide && selectedIndex !== null ? (guide.parts.parts[selectedIndex]?.id ?? null) : null),

    markParts(ids, pieces) {
      if (!guide || building) return;
      const seen = new Set<number>();
      for (const id of ids ?? []) {
        const index = indexOf(id);
        if (index !== null) seen.add(index);
      }
      // What each ring goes round: the marked parts of each piece, or every marked part alone. Only the first MARK_SPOTS are kept.
      const rings: number[][] = [];
      if (pieces && seen.size > 0) {
        for (const piece of pieces) {
          if (rings.length >= MARK_SPOTS) break;
          const group: number[] = [];
          for (const id of piece) {
            const index = indexOf(id);
            if (index !== null && seen.has(index) && !group.includes(index)) group.push(index);
          }
          if (group.length > 0) rings.push(group);
        }
      } else {
        for (const index of seen) {
          if (rings.length >= MARK_SPOTS) break;
          rings.push([index]);
        }
      }
      setMarked([...seen], rings, markedLinesOf(seen, pieces));
    },

    takeClicks(taker) {
      clickTaker = taker;
    },

    marked: () => (guide ? markedParts.map((index) => guide?.parts.parts[index]?.id ?? '').filter((id) => id !== '') : []),

    frameParts: function frameMarked(ids, pieces, focus, faint = true) {
      stage.wake();
      if (!guide || building) return;
      // The blow-up is still playing by itself (the mode has just opened): the parts are on their way, and what is
      // counted now is counted for places they are leaving. The camera goes to them now, and once more when they have arrived.
      // The call is remembered either way: when the model is blown apart or put together afterwards (the slider, the two
      // buttons) while the camera still holds these parts, it goes to them once more when the model has stopped (markPoseRest).
      const sameIds = [...ids];
      const samePieces = pieces?.map((piece) => [...piece]);
      markRedo = () => frameMarked(sameIds, samePieces, focus, faint);
      markRedoAmount = run !== null ? Number.NaN : amount;
      markAgain = run !== null ? markRedo : null;
      const model = guide;
      const box = new Box3();
      const one = new Box3();
      let only = -1;
      const found: number[] = [];
      for (const id of ids) {
        const index = indexOf(id);
        if (index === null || !model.store.isVisible(index) || found.includes(index)) continue;
        box.union(partBounds(index, one));
        only = index;
        found.push(index);
      }
      const many = found.length;
      lastSides = [];
      if (many === 0) return;
      // The pieces that are framed: the parts of each ready-built piece together, every other part alone.
      const groups: number[][] = [];
      if (pieces) {
        const left = new Set(found);
        for (const piece of pieces) {
          const group: number[] = [];
          for (const id of piece) {
            const index = indexOf(id);
            if (index !== null && left.delete(index)) group.push(index);
          }
          if (group.length > 0) groups.push(group);
        }
        // (Parts that no piece names are brought into view with the rest, and are not counted: on
        // arriving at a card the row the keyboard lands on is what must be seen, and the card's other parts come along.)
        if (groups.length === 0) for (const index of found) groups.push([index]);
      } else for (const index of found) groups.push([index]);
      const key = piecesKey(groups);
      // The pieces that are counted (MARK_SPOTS of them at most, spread over the row), and the one that is on show.
      const sample = groups.length <= MARK_SPOTS ? groups : Array.from({ length: MARK_SPOTS }, (_, at) => groups[Math.floor((at * groups.length) / MARK_SPOTS)] ?? []);
      const total = sample.length;
      const single = groups.length === 1;
      const onShow = focus !== undefined && groups.length > 1 ? groups[focus] : undefined;
      // One part: as close as a selected part is shown, with the same room round it. Several: all of
      // them in the picture, and never so close that nothing of the machine is left round them.
      const base: FrameOptions = many === 1 ? { ...partFraming(only, box), subject: MARKED_SUBJECT } : { minSize: model.assembledSize * SELECT_CONTEXT, subject: MARKED_SUBJECT };
      // Where the camera would stand to look from a side (null: from where it is), `back` times
      // further than the closest place allowed. Never so close that the free area shows less than
      // MARK_CLOSEST of the model across: the camera stands further back by what is missing. The
      // framing looks at the middle of the parts' box, so they stay in the middle of the area the panels leave free.
      type Place = { options: FrameOptions; framing: Framing };
      const placeFor = (direction: Vector3 | null, back = 1): Place | null => {
        const options: FrameOptions = { ...base, ...(direction ? { direction: direction.clone() } : {}) };
        const first = rig.planBox(box, options);
        if (!first) return null;
        const { width, height } = stage.size();
        const covered = rig.insets();
        const short = Math.min(width - covered.left - covered.right, height - covered.top - covered.bottom);
        const perMm = spanAtDistance(1, first.position.distanceTo(first.target), stage.camera.fov, height);
        let off = (base.backOff ?? 1) * back;
        if (perMm > 0 && short > 0) {
          const across = short / perMm;
          const least = model.assembledSize * MARK_CLOSEST;
          if (across < least) off *= least / across;
        }
        if (off === 1) return { options, framing: first };
        options.backOff = off;
        const framing = rig.planBox(box, options);
        return framing ? { options, framing } : null;
      };
      const sideOf = (place: Place): Vector3 => place.framing.position.clone().sub(place.framing.target).normalize();

      const count = partBoxes.length / 6;
      if (framedFlags.length !== count) framedFlags = new Uint8Array(count);
      if (pieceFlags.length !== count) pieceFlags = new Uint8Array(count);
      framedFlags.fill(0);
      pieceFlags.fill(0);
      for (const index of found) framedFlags[index] = 1;
      for (const group of groups) for (const index of group) pieceFlags[index] = 1;
      stage.modelRoot.updateMatrixWorld(true);
      // The middle of each counted piece: what stands nearer to the camera than the nearest of them stands in front of them all.
      const middles = sample.map((group) => {
        const round = new Box3();
        for (const index of group) round.union(partBounds(index, one));
        return round.getCenter(new Vector3());
      });
      // How many of the counted pieces are in plain sight from a place: the count the marks are drawn by (see pieceSight).
      // `quick`: only the middle of each piece is asked, which never counts more than that.
      const plainFrom = (place: Place, quick = false): number => {
        let plain = 0;
        for (const group of sample) if (pieceSight(group, place.framing.position, pieceFlags, null, null, quick) !== BEHIND) plain += 1;
        return plain;
      };
      const frontFrom = (place: Place): number => {
        let nearest = Infinity;
        for (const middle of middles) nearest = Math.min(nearest, middle.distanceTo(place.framing.position));
        return frontShare(rig.lensAt(place.framing), nearest);
      };
      const showsIt = (place: Place, quick = false): boolean => !onShow || pieceSight(onShow, place.framing.position, pieceFlags, null, null, quick) !== BEHIND;
      // Where the mark of each counted piece would stand on the picture from a place, and how big the page would draw it
      // (CSS pixels: a ring round a small piece, a pin on a big one; see src/ui/write/rings.ts).
      const marksFrom = (place: Place): { x: number; y: number; r: number }[] => {
        const lens = rig.lensAt(place.framing);
        if (!lens) return [];
        const { width, height } = stage.size();
        return sample.map((group, at) => {
          const round = new Box3();
          for (const index of group) round.union(partBounds(index, one));
          const middle = middles[at] ?? round.getCenter(new Vector3());
          const depth = Math.max(middle.distanceTo(lens.position), 1e-6);
          const boxRadius = (spanAtDistance(round.getSize(new Vector3()).length(), depth, lens.fov, height) / 2) * MARK_BOX_SHARE;
          const spot = middle.clone().project(lens);
          return { x: ((spot.x + 1) / 2) * width, y: ((1 - spot.y) / 2) * height, r: boxRadius + MARK_RING_GAP_PX > MARK_RING_MOST_PX ? MARK_PIN_PX : Math.max(boxRadius + MARK_RING_GAP_PX, MARK_RING_LEAST_PX) };
        });
      };
      /** True when no two of those marks would cross (their middles are further apart than their two radii). */
      const marksClear = (place: Place): boolean => {
        const marks = marksFrom(place);
        for (let a = 0; a < marks.length; a++) {
          for (let b = a + 1; b < marks.length; b++) {
            const one = marks[a];
            const other = marks[b];
            if (one && other && Math.hypot(one.x - other.x, one.y - other.y) < one.r + other.r) return false;
          }
        }
        return true;
      };
      // One piece that is a cable: it is thin, and from further back nothing of it is left on the picture.
      const cable = single && (groups[0] ?? found).every((index) => model.parts.parts[index]?.class === 'cable');
      // What is seen from a place, in full. For one piece alone also the share of it that is in sight (over its
      // first, middle and last part when it has more than three): whether it counts as in sight says too little
      // about one big piece. (How much stands in front is then measured for the side that is taken only.)
      // For two pieces also how many of them have their own middle in sight (a marked neighbour in front of it
      // counts here: two parts seen one behind the other read as one), and how far apart their marks stand.
      const seenFrom = (place: Place): SideSeen => {
        const side: SideSeen = { plain: plainFrom(place), front: single ? 0 : frontFrom(place) };
        if (single) {
          const piece = groups[0] ?? found;
          const parts = piece.length <= MARK_SIGHT_PARTS ? piece : [piece[0] ?? -1, piece[Math.floor(piece.length / 2)] ?? -1, piece[piece.length - 1] ?? -1];
          side.seen = parts.reduce((sum, index) => sum + sightOf(index, place.framing.position).seen, 0) / parts.length;
        }
        if (total === 2) {
          side.middles = sample.reduce((sum, group) => sum + (pieceSight(group, place.framing.position, null, null, null, true) !== BEHIND ? 1 : 0), 0);
          const marks = marksFrom(place);
          const first = marks[0];
          const second = marks[1];
          if (first && second) side.apart = Math.hypot(first.x - second.x, first.y - second.y);
        }
        if (onShow) side.focus = showsIt(place);
        return side;
      };

      // "Previous part", "Next part": while the camera still holds these very pieces and the piece
      // on show is in plain sight from where it stands (or is going), it does not move. The author
      // keeps the side and the distance the row was shown from.
      const holding = onShow !== undefined && lastMark !== null && lastMark.key === key && rig.framedSubject() === MARKED_SUBJECT ? lastMark : null;
      if (holding && onShow) {
        // (From where the camera is going, or, once it is there, from where it really stands: the free area may have changed since.)
        if (pieceSight(onShow, rig.flying() && markFlyTo ? holding.position : stage.camera.position, pieceFlags) !== BEHIND) {
          lastSides = [{ plain: -1, front: -1, chosen: true, whole: false, focus: true }];
          markBehindView = '';
          lookBehindMarks(true);
          return;
        }
      }
      // The side to look from is the author's own, as it was when the camera first went to marked
      // parts (or, for a piece on show that is hidden from where the row is held, the side the row is held from)...
      const held = rig.framedSubject() === MARKED_SUBJECT && markRest !== null;
      // (The author's own side is where the camera is GOING. While the blow-up still plays, the angled view of the
      // whole model swings round with it: the side is then the one that view will have once the blow-up has ended,
      // not where the camera happens to be on its way there. The same row is then met from the same side every time.)
      const going = !holding && !held && run !== null && rig.framedSubject() === 'model' && rig.framedView() === 'three-quarter' ? rig.directionWhen('three-quarter', run.to >= 1 ? 1 : run.to <= 0 ? 0 : openness()) : null;
      const own = placeFor(holding ? holding.direction : held && markRest ? markRest : going);
      if (!own) return;
      if (!held) markRest = sideOf(own);
      // ...unless another side shows more of the pieces. Judged from a fixed set of sides, once, here; never per frame.
      const places: Place[] = [own];
      const tried: SideSeen[] = [seenFrom(own)];
      const whole: boolean[] = [true];
      if (tried[0] && !sideIsFine(tried[0], total)) {
        const axes = { front: model.axes.front.toArray(), right: model.axes.right.toArray(), up: model.axes.up.toArray() };
        const others: Place[] = [];
        for (const direction of markSidesOf(sideOf(own).toArray(), axes, PLAN_VIEW_DEG)) {
          const place = placeFor(new Vector3().fromArray(direction));
          if (place) others.push(place);
        }
        if (single) {
          // One piece: every side is looked at in full, nearest first, until one shows all of it.
          for (const place of others) {
            const side = seenFrom(place);
            places.push(place);
            tried.push(side);
            whole.push(true);
            if (side.plain >= total && (side.seen ?? 0) >= 0.97 && sideIsFine(side, total)) break;
          }
        } else {
          // Several: a quick look from every side (one line of sight to the middle of each piece), then the best
          // few are counted in full. The full count is never lower than the quick one, so a side that shows
          // every piece at a quick look is always among those.
          const quick = others.map((place) => ({ plain: plainFrom(place, true), focus: showsIt(place, true) }));
          const order = others.map((_, at) => at).sort((a, b) => Number(quick[b]?.focus ?? false) - Number(quick[a]?.focus ?? false) || (quick[b]?.plain ?? 0) - (quick[a]?.plain ?? 0) || a - b);
          const inFull = new Set(order.slice(0, MARK_SIDES_WHOLE));
          others.forEach((place, at) => {
            places.push(place);
            whole.push(inFull.has(at));
            tried.push(inFull.has(at) ? seenFrom(place) : { plain: quick[at]?.plain ?? 0, front: -1, ...(onShow ? { focus: quick[at]?.focus ?? false } : {}) });
          });
        }
      }
      // Two pieces: when no side counted so far shows both with their own middles in sight and their marks apart (seen one
      // behind the other they read as one part), a few more of the sides that show both at a quick look are counted in full.
      if (total === 2 && !tried.some((side, at) => whole[at] && side.plain >= 2 && side.middles === 2 && (side.apart ?? 0) >= MARKS_APART)) {
        let more = 0;
        for (let at = 0; at < tried.length && more < MARK_MORE_SIDES; at++) {
          const side = tried[at];
          const place = places[at];
          if (whole[at] || !side || !place || side.plain < 2 || (onShow && side.focus !== true)) continue;
          const full = seenFrom(place);
          tried[at] = full;
          whole[at] = true;
          more += 1;
          if (full.plain >= 2 && full.middles === 2 && (full.apart ?? 0) >= MARKS_APART) break;
        }
      }
      // Only a side that was counted in full can be taken: the count it is chosen by is the count the marks are drawn by.
      const countedNow = (): number[] => tried.map((_, at) => at).filter((at) => whole[at]);
      let counted = countedNow();
      let chosen = counted[chooseMarkSide(counted.map((at) => tried[at] ?? { plain: 0, front: 0 }), total)] ?? 0;
      // ...and not so close that what stands in front of the parts fills the picture. A blown-apart
      // machine has parts all round the ones that are looked for, and from close by one of them can
      // take half the picture. From further back along the same line it takes less of it: the camera
      // stands back by the first of MARK_BACK_TRIES from which it no longer fills the picture (see
      // chooseStand), but never to a place from which fewer of the pieces are in plain sight. Asked once per side that is taken.
      //
      // Where every piece of several is in plain sight from the closer place, no two of their marks cross there and not
      // much of the picture is filled (FRONT_MUCH), it does not stand back to a place from which the marks would cross:
      // that picture is a good one, and from further back the marks would crowd and cover what they mark.
      type Stand = { place: Place; here: number; back: number; frontThen: number; plainThen: number };
      const standAt = (at: number): Stand => {
        let place = places[at] ?? own;
        const taken = tried[at] ?? { plain: 0, front: 0 };
        const here = single || taken.front < 0 ? frontFrom(place) : taken.front;
        let back = 1;
        let frontThen = here;
        let plainThen = taken.plain;
        // (Never for a cable: see above.)
        if (frontFills(here) && !cable) {
          const side = sideOf(place);
          const further: StandSeen[] = [];
          const furtherPlaces: Place[] = [];
          const keepClear = !single && taken.plain >= total && here <= FRONT_MUCH && marksClear(place);
          for (const times of MARK_BACK_TRIES) {
            const far = placeFor(side, times);
            if (!far) continue;
            if (keepClear && !marksClear(far)) continue;
            // (A place from which the piece on show is no longer in sight is no place to stand.)
            const seen: StandSeen = { back: times, plain: taken.focus === true && !showsIt(far) ? -1 : plainFrom(far), front: frontFrom(far) };
            further.push(seen);
            furtherPlaces.push(far);
            if (!frontFills(seen.front) && seen.plain >= taken.plain) break;
          }
          back = chooseStand({ plain: taken.plain, front: here }, further);
          const stood = further.findIndex((each) => each.back === back);
          if (back !== 1 && stood >= 0) {
            place = furtherPlaces[stood] ?? place;
            frontThen = further[stood]?.front ?? here;
            plainThen = further[stood]?.plain ?? taken.plain;
          } else back = 1;
        }
        return { place, here, back, frontThen, plainThen };
      };
      let stand = standAt(chosen);
      // Much of the picture is still taken by what stands in front (standing back was no help, or would hide a piece or
      // crowd the marks): another side that shows as many of the pieces, and is clearly less filled, is taken instead.
      // For several pieces a few more of the sides that were only looked at quickly are counted in full for it (those
      // whose quick look already shows as many: the full count is never lower).
      if (stand.frontThen > FRONT_MUCH) {
        const base = tried[chosen] ?? { plain: 0, front: 0 };
        const asGood = (side: SideSeen): boolean => side.plain >= base.plain && (base.focus !== true || side.focus === true) && (base.seen === undefined || (side.seen ?? 0) >= base.seen - SEEN_SAME);
        if (!single) {
          let more = 0;
          for (let at = 0; at < tried.length && more < MARK_MORE_SIDES; at++) {
            const side = tried[at];
            const place = places[at];
            if (whole[at] || !side || !place || side.plain < base.plain || (base.focus === true && side.focus !== true)) continue;
            tried[at] = seenFrom(place);
            whole[at] = true;
            more += 1;
          }
          counted = countedNow();
        }
        let best = stand;
        let bestAt = chosen;
        for (const at of counted) {
          const side = tried[at];
          if (at === chosen || !side || !asGood(side)) continue;
          const other = standAt(at);
          if (other.plainThen >= stand.plainThen && other.frontThen < best.frontThen - 1e-9) {
            best = other;
            bestAt = at;
          }
          if (!frontFills(best.frontThen)) break;
        }
        // (Only for a side that is clearly less filled.)
        if (bestAt !== chosen && best.frontThen <= stand.frontThen - FRONT_BETTER) {
          chosen = bestAt;
          stand = best;
        }
      }
      const place = stand.place;
      const back = stand.back;
      lastStand = { front: stand.here, stoodBack: back, frontThen: stand.frontThen, plainThen: stand.plainThen, away: place.framing.position.distanceTo(place.framing.target) };
      lastSides = tried.map((each, at) => ({ ...each, chosen: at === chosen, whole: whole[at] ?? false }));
      framedFlags.fill(0);
      pieceFlags.fill(0);
      // The camera has gone to these pieces, to the side that shows the most of them. The ones that
      // stay behind other parts from there are shown by no side: the parts in front of them are
      // drawn faint for as long as these pieces are the marked ones and the camera holds this place
      // (see lookBehindMarks). Not when the caller asked for none of that (`faint`).
      markFadeKey = faint ? key : '';
      // The camera already stands where the rule puts it (and is not on its way anywhere): it stays there. One frame is
      // drawn for the marks, and nothing after it.
      const there = !rig.flying() && stage.camera.position.distanceTo(place.framing.position) < MARK_THERE && rig.controls.target.distanceTo(place.framing.target) < MARK_THERE;
      const landed = rig.frameBox(box, there ? { ...place.options, ms: 0 } : place.options);
      // How the marked pieces are seen is looked at for the place the camera is going to, now.
      markFlyTo = landed ? landed.position.clone() : null;
      lastMark = landed ? { key, direction: landed.position.clone().sub(landed.target).normalize(), back, position: landed.position.clone() } : null;
      markBehindView = '';
      lookBehindMarks(true);
    },

    markFrontNow() {
      if (!guide || markedRings.length === 0) return { front: 0, pieces: 0 };
      stage.modelRoot.updateMatrixWorld(true);
      const lens = stage.camera;
      lens.updateMatrixWorld();
      const count = partBoxes.length / 6;
      if (framedFlags.length !== count) framedFlags = new Uint8Array(count);
      framedFlags.fill(0);
      for (const index of markedParts) framedFlags[index] = 1;
      // (A part that is drawn faint for the marked pieces does not fill the picture: what is behind it shows through.)
      for (const index of markGhosts) framedFlags[index] = 1;
      const one = new Box3();
      const round = new Box3();
      const middle = new Vector3();
      let nearest = Infinity;
      for (const group of markedRings) {
        round.makeEmpty();
        for (const index of group) if (guide.store.isVisible(index)) round.union(partBounds(index, one));
        if (round.isEmpty()) continue;
        nearest = Math.min(nearest, round.getCenter(middle).distanceTo(lens.position));
      }
      const front = Number.isFinite(nearest) ? frontShare(lens, nearest) : 0;
      framedFlags.fill(0);
      return { front, pieces: markedRings.length };
    },

    seenAt(x, y) {
      if (!guide) return null;
      const { width, height } = stage.size();
      const lens = stage.camera;
      lens.updateMatrixWorld();
      stage.modelRoot.updateMatrixWorld(true);
      frontAim.set((x / width) * 2 - 1, 1 - (y / height) * 2, 0.5).unproject(lens).sub(lens.position).normalize();
      const first = firstSeen(lens.position, frontAim, lens.far);
      return first === null ? null : (guide.parts.parts[first.part]?.id ?? null);
    },

    markSides: () => lastSides.map((each) => ({ ...each })),

    markStand: () => ({ ...lastStand }),

    // While building, "the whole picture" is the step: what is built so far and the piece in hand.
    frameAll(keepView = false) {
      stage.wake();
      if (!guide) return;
      if (building) frameStep();
      else {
        // (`keepView`, for "Write the steps".) The whole model is already held in a named view: it stays that view. (The angled view swings round while the
        // model is blown apart; framed from "where the camera is now" it would stop part of the way, and the author's
        // own side, which frameParts takes from it, would be wherever the camera happened to be.)
        const named = keepView && rig.framedSubject() === 'model' ? rig.framedView() : null;
        if (named !== null) {
          rig.setView(named);
          return;
        }
        // After the camera went to marked parts it may be looking from another side (see frameParts):
        // the whole model is then shown from the side the person was on before it did.
        const back = rig.framedSubject() === MARKED_SUBJECT && markRest ? { direction: markRest.clone() } : {};
        rig.frameBox(sceneBox, { subject: 'model', ...back });
      }
    },

    setView(name) {
      stage.wake();
      if (guide) rig.setView(name);
    },

    lookFrom(turnDeg, tiltDeg) {
      stage.wake();
      if (guide && Number.isFinite(turnDeg) && Number.isFinite(tiltDeg)) rig.lookFrom(turnDeg, tiltDeg);
    },

    nudgeView(move) {
      stage.wake();
      if (guide) rig.nudge(move);
    },

    viewpoint: () => rig.viewpoint(),

    setViewInsets(insets, ms, lastingArea) {
      setInsetsNow(insets, ms, lastingArea);
    },

    viewInsets: () => rig.insets(),

    // While building step by step the blow-up stays at 0: the two are never mixed.
    setExplode(next) {
      stage.wake();
      if (!guide || building) return;
      stopRun();
      applyPose(next);
      emitExplode();
    },

    explodeTo(next) {
      stage.wake();
      if (!guide || building) return;
      stopRun();
      const to = clampAmount(next);
      const far = Math.abs(to - amount);
      if (prefersReducedMotion() || far < 1e-6) applyPose(to);
      else startRun(to, BUTTON_LEAD_MS + BUTTON_MS * far, false);
      emitExplode();
    },

    replay() {
      stage.wake();
      if (!guide || building || guide.plan.movers.length === 0) return;
      stopRun();
      applyPose(0);
      autoplay = 'playing';
      autoplayStartedAt = performance.now();
      autoplayEndedAt = null;
      startRun(1, AUTOPLAY_MS, true);
      emitExplode();
    },

    explodeState,

    autoplayInfo: () => ({ state: autoplay, readyAtMs: guide ? autoplayReadyAt : null, startedAtMs: autoplayStartedAt, endedAtMs: autoplayEndedAt }),

    partIds: () => guide?.parts.parts.map((part) => part.id) ?? [],

    screenPos(id) {
      const index = indexOf(id);
      return index === null ? null : { ...spotOf(index) };
    },

    partBox(id) {
      const index = indexOf(id);
      if (!guide || index === null) return null;
      const box = guide.store.boundsOf(index, new Box3());
      return [box.min.toArray(), box.max.toArray()];
    },

    partSpanPx(id) {
      const index = indexOf(id);
      return index === null ? null : screenSpan(index);
    },

    partScalePx(id) {
      const index = indexOf(id);
      if (!guide || index === null) return null;
      const camera = stage.camera;
      camera.updateMatrixWorld();
      const depth = partBounds(index, spotBox).getCenter(middle).sub(camera.position).dot(camera.getWorldDirection(viewForward));
      return depth > 0 ? spanAtDistance(1, depth, camera.fov, stage.size().height) : null;
    },

    modelBoxPx() {
      const count = guide ? guide.parts.parts.length : 0;
      if (!guide || count === 0 || partBoxes.length !== count * 6) return null;
      const { width, height } = stage.size();
      const camera = stage.camera;
      camera.updateMatrixWorld();
      const boxOf = (each: (add: (point: Vector3) => void) => void) => {
        const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
        let behind = false;
        each((point) => {
          centre.copy(point).project(camera);
          if (!(centre.z > -1 && centre.z < 1)) behind = true;
          const x = ((centre.x + 1) / 2) * width;
          const y = ((1 - centre.y) / 2) * height;
          box.left = Math.min(box.left, x);
          box.right = Math.max(box.right, x);
          box.top = Math.min(box.top, y);
          box.bottom = Math.max(box.bottom, y);
        });
        return behind || box.left > box.right ? null : box;
      };
      // Every corner of every part's box, where the part is now.
      const toScreenAxes = stage.modelRoot.matrixWorld;
      const model = boxOf((add) => {
        for (let at = 0; at < count * 6; at += 6) {
          if (building && !guide?.store.isVisible(at / 6)) continue; // while building, a part not fitted yet is not in the picture
          for (let corner = 0; corner < 8; corner++) add(middle.set(partBoxes[at + (corner & 1 ? 3 : 0)] ?? 0, partBoxes[at + (corner & 2 ? 4 : 1)] ?? 0, partBoxes[at + (corner & 4 ? 5 : 2)] ?? 0).applyMatrix4(toScreenAxes));
        }
      });
      if (!model) return null;
      return { ...model, labels: boxOf((add) => labels.cornersFor(camera.position, camera.fov, height, add)) };
    },

    floorWords() {
      if (!guide) return [];
      const store = guide.store;
      const camera = stage.camera;
      camera.updateMatrixWorld();
      stage.modelRoot.updateMatrixWorld(true);
      const corners: Vector3[] = [];
      labels.cornersFor(camera.position, camera.fov, stage.size().height, (point) => corners.push(point.clone()));
      const along = new Vector3();
      const back = new Vector3();
      return labels.words().map(({ name, shown, faint, turned }, word) => {
        // The plate's corners: near left, near right, far right, far left.
        const [nearLeft, nearRight, farRight, farLeft] = corners.slice(word * 4, word * 4 + 4);
        if (!nearLeft || !nearRight || !farRight || !farLeft) return { name, shown, hidden: 1, faint, turned };
        let hidden = 0;
        let tried = 0;
        for (const across of [0.1, 0.3, 0.5, 0.7, 0.9]) {
          for (const up of [0.25, 0.5, 0.75]) {
            along.lerpVectors(nearLeft, nearRight, across);
            back.lerpVectors(farLeft, farRight, across);
            const spot = along.lerp(back, up);
            const reach = sight.copy(spot).sub(camera.position).length();
            if (reach < 1e-6) continue;
            tried += 1;
            ghostRay.set(camera.position, sight.divideScalar(reach));
            ghostRay.near = 0;
            ghostRay.far = reach - 0.5;
            if (ghostRay.intersectObject(store.object3d, true).some((hit) => store.partAt(hit) !== null)) hidden += 1;
          }
        }
        return { name, shown, hidden: tried > 0 ? hidden / tried : 1, faint, turned };
      });
    },

    floorWordBoxes() {
      if (!guide) return [];
      const camera = stage.camera;
      camera.updateMatrixWorld();
      const { width, height } = stage.size();
      const points: { x: number; y: number }[] = [];
      labels.cornersFor(camera.position, camera.fov, height, (point) => {
        centre.copy(point).project(camera);
        points.push({ x: ((centre.x + 1) / 2) * width, y: ((1 - centre.y) / 2) * height });
      });
      return labels.words().map(({ name, turned }, word) => {
        const [nearLeft, nearRight, farRight, farLeft] = points.slice(word * 4, word * 4 + 4);
        if (!nearLeft || !nearRight || !farRight || !farLeft) return { name, corners: [] };
        // In reading order: a word turned half a turn has its baseline on the far side.
        return { name, corners: turned ? [farRight, farLeft, nearLeft, nearRight] : [nearLeft, nearRight, farRight, farLeft] };
      });
    },

    fadeWindow: () => (windowNow && ghostTarget.size > 0 ? { ...windowNow } : null),

    selectedLinePx() {
      const line = guide?.trails.selectedLine();
      if (!guide || !line) return null;
      const camera = stage.camera;
      camera.updateMatrixWorld();
      const { width, height } = stage.size();
      const onCanvas = (point: [number, number, number]) => {
        centre.fromArray(point).applyMatrix4(stage.modelRoot.matrixWorld).project(camera);
        return { x: ((centre.x + 1) / 2) * width, y: ((1 - centre.y) / 2) * height };
      };
      const drawn = guide.trails.selectedDrawn();
      return { from: onCanvas(line.from), to: onCanvas(line.to), drawn: drawn ? { from: onCanvas(drawn.from), to: onCanvas(drawn.to), cut: drawn.cut } : null };
    },

    selectedSight() {
      if (!guide || selectedIndex === null || !guide.store.isVisible(selectedIndex)) return null;
      stage.camera.updateMatrixWorld();
      return sightOf(selectedIndex, stage.camera.position).seen;
    },

    landmark() {
      if (!guide || selectedIndex === null || !guide.store.isVisible(selectedIndex)) return null;
      stage.camera.updateMatrixWorld();
      const found = landmarkIn(selectedIndex, stage.camera);
      return found ? { id: guide.parts.parts[found.part]?.id ?? '', x: found.x, y: found.y, px: found.px } : null;
    },

    leads(id) {
      const index = indexOf(id);
      if (!guide || index === null) return [];
      const mover = guide.plan.movers[guide.plan.moverOf[index] ?? -1];
      if (!mover) return [];
      return mover.leads.flatMap((late) => (guide?.plan.movers[late]?.parts ?? []).map((part) => guide?.parts.parts[part]?.id ?? '')).filter(Boolean);
    },

    ghosted: () => (guide ? [...ghostTarget].map((index) => guide?.parts.parts[index]?.id ?? '').filter(Boolean) : []),

    fadedParts() {
      if (!guide) return [];
      const store = guide.store;
      return guide.parts.parts.map((part, index) => ({ id: part.id, opacity: store.opacityOf(index) })).filter((each) => each.opacity < 1);
    },

    setLook(name) {
      const next = lookNamed(name);
      if (!next || next === look) return;
      switchLook(next, true);
    },

    stepPicture(step, size) {
      const asked = pictureSize(size?.width, size?.height);
      return asked ? pictureQueue(() => takeStepPicture(step, asked), null) : Promise.resolve(null);
    },

    partPicture(ids, size) {
      const asked = pictureSize(size?.width, size?.height);
      return asked && Array.isArray(ids) ? pictureQueue(() => takePartPicture(ids, asked), null) : Promise.resolve(null);
    },

    look: () => look,

    quality: () => stage.quality(),

    setQuality(tier) {
      stage.forceTier(tier);
    },

    perf: () => stage.perf(),

    stats() {
      const counts = guide?.store.counts() ?? { meshes: 0, instancedMeshes: 0 };
      return {
        parts: guide?.parts.parts.length ?? 0,
        ...counts,
        ...stage.lastFrame(),
        frames: stage.frames(),
        shadowDraws: stage.shadowDraws(),
        trailLines: guide?.trails.count() ?? 0,
        ghostCasts,
        ghostCastMs,
        glbBytes: guide?.glbBytes ?? 0,
        loadMs: guide?.loadMs ?? 0,
      };
    },

    on(event, listener) {
      listeners[event].add(listener);
      return () => listeners[event].delete(listener);
    },

    dispose() {
      loading?.abort();
      closeGuide();
      for (const name of INPUT_EVENTS) window.removeEventListener(name, onInput, { capture: true });
      window.removeEventListener('pointermove', onPointerMove, { capture: true });
      removeArriveTicker();
      removeQualityListener();
      halo.material.map?.dispose();
      halo.material.dispose();
      removePicker();
      removeKeys();
      removeContext();
      removeFrameListener();
      removeRingListener();
      removeBehindListener();
      window.clearTimeout(markBehindTimer);
      window.clearTimeout(markPoseTimer);
      removeMarksListener();
      removeSightListener();
      removeBearingListener();
      window.clearTimeout(sightTimer);
      removeSettleListener();
      removeRunTicker();
      removeGhostTicker();
      removeLabelTicker();
      partPainter?.dispose();
      partPainter = null;
      steps.dispose();
      labels.dispose();
      rig.dispose();
      stage.dispose();
    },
  };
}
