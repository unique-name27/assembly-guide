/**
 * window.__guide: a small, always-installed handle on the viewer for the screenshot harness and
 * for the product owner's own automation. It only forwards to the engine.
 */
import type { Insets, ViewName, ViewNudge, Viewpoint } from './engine/camera';
import type { AutoplayInfo, AutoplayState, Engine, EngineStats, ScreenSpot } from './engine/engine';
import type { StepPictureResult } from './engine/pictures';
import { tierNamed } from './engine/quality';
import type { PerfState, QualityState } from './engine/stage';
import { poseKey, worldAt } from './guide/pose';
import type { GuideSession } from './guide/session';
import type { Player } from './player/controller';
import type { WebSound, WebSoundState } from './player/sound';
import type { Box3 } from './schema/parts';
import type { DraftFile } from './author/draft';
import type { DraftAction } from './author/reduce';
import type { DraftInfo } from './guide/guideStore';
import { guide as openFile } from './ui/state';
import { loadWriting, writer as writing } from './ui/writeMode';

export interface GuideHook {
  /** Settles when the guide in the address bar has loaded and drawn; rejects if it could not be opened. */
  readonly ready: Promise<void>;
  stats(): EngineStats;
  partIds(): string[];
  select(id: string | null): void;
  selected(): string | null;
  /** Marks several parts at once (null clears), as "Write the steps" does for the parts of a row. `pieces`: the part ids of each ready-built piece, which then gets one ring round all of it. */
  mark(ids: readonly string[] | null, pieces?: readonly (readonly string[])[]): void;
  /** The ids of the marked parts, as the engine holds them. */
  marked(): string[];
  /** Brings these parts into view, as "Show in the picture" does. For a run's set-up. `pieces`: the part ids of each piece, as for mark. */
  show(ids: readonly string[], pieces?: readonly (readonly string[])[], focus?: number): void;
  /** The id of the part the camera sees first at a point of the canvas (CSS pixels); null where it sees none. */
  seenAt(x: number, y: number): string | null;
  /** What going to several marked pieces last counted from each side it tried (the first is the author's own): the pieces in plain sight, the share of the free area filled by what stands in front, and which side was taken. */
  markSides(): { plain: number; front: number; chosen: boolean; whole: boolean; seen?: number; focus?: boolean }[];
  /** The share of the free area that parts standing in front of the framed ones filled from the closest place the camera may take, how many times further back it stood because of that (1: not at all), and the share from there. */
  markStand(): { front: number; stoodBack: number; frontThen: number; plainThen: number; away: number };
  /** The share of the free area filled, as the camera stands now, by solid parts that stand in front of all the marked pieces; and how many pieces carry a mark. */
  markFront(): { front: number; pieces: number };
  setView(name: ViewName): void;
  /** Shows the whole model from any angle: degrees round from straight in front (towards the viewer's right) and degrees above the floor. */
  lookFrom(turnDeg: number, tiltDeg: number): void;
  /** Turns, tilts or zooms by whole steps, exactly as the camera buttons and keys do. */
  nudge(move: ViewNudge): void;
  /** Where the camera is: angle round the model, height angle and distance. */
  viewpoint(): Viewpoint | null;
  /** Frames drawn so far. It stays still while nothing on screen is changing. */
  frames(): number;
  /** Where a part is on the canvas, in CSS pixels: its centre and the radius of the circle that holds it. */
  screenPos(id: string): ScreenSpot | null;
  /** Sets the blow-up amount at once, exactly as the slider does: 0 assembled, 1 fully blown apart. */
  explode(amount: number): void;
  /** The blow-up amount right now. */
  exploded(): number;
  /** Moves the blow-up to an amount the way the "Assembled" and "Blown apart" buttons do. */
  explodeTo(amount: number): void;
  /** Plays the whole blow-up again, as the Replay button does. */
  replay(): void;
  /** What the blow-up that plays by itself is doing: none, off, waiting, playing, finished or stopped. */
  autoplay(): AutoplayState;
  /** The same, with when the guide came on screen and when the blow-up started and ended (milliseconds since the page started to load). */
  autoplayInfo(): AutoplayInfo;
  /** A part's bounds as it is placed right now ([min, max], CAD frame, millimetres). */
  partBox(id: string): Box3 | null;
  /** How wide and tall a part is on the canvas right now, in CSS pixels. */
  partSpan(id: string): { width: number; height: number } | null;
  /** How many CSS pixels a millimetre is drawn as, at the depth of a part's middle. */
  partScale(id: string): number | null;
  /** The box on the canvas (CSS pixels) that holds every part as it is placed now, and the same for the FRONT and REAR words. */
  modelBox(): ReturnType<Engine['modelBoxPx']>;
  /** For the FRONT and REAR words on the floor: whether each is on show, what share of it is behind a part as seen right now (0 is in plain sight), and whether its faint copy is drawn. */
  floorWords(): ReturnType<Engine['floorWords']>;
  /** The corners of each floor word's plate on the canvas, in CSS pixels. */
  floorWordBoxes(): ReturnType<Engine['floorWordBoxes']>;
  /** The oval on the canvas (CSS pixels) inside which the parts in the way of the selected part are see-through; null while nothing is faded. */
  fadeWindow(): ReturnType<Engine['fadeWindow']>;
  /** Where the selected part's own dashed line runs on the canvas (CSS pixels), from the spot it seats at to the part; null when it has none. `drawn` is the stretch really drawn (it is kept inside the free area) and whether its seat end was cut off there and marked with an arrowhead. */
  selectedLine(): ReturnType<Engine['selectedLinePx']>;
  /** How much of the selected part is in sight right now, 0 to 1 (a faded part still counts as standing in front of it); null when nothing is selected. */
  sight(): number | null;
  /** A second part in the picture that tells where the selected part is: its id, where its middle is on the canvas (CSS pixels) and how big it is drawn; null when there is none. */
  landmark(): ReturnType<Engine['landmark']>;
  /** The parts a part stays ahead of on its way out in the blow-up (a lid over what follows it); empty for most parts. */
  leads(id: string): string[];
  /** Ids of the parts faded because they are in the way of the selected part. */
  ghosted(): string[];
  /** Every part that is drawn see-through right now, with how solid it is drawn (0 to 1). */
  fadedParts(): { id: string; opacity: number }[];
  /**
   * Read-only: the ids of the parts that have their own thin solid line on show right now (a piece in the step's colour
   * that would read as one block with a neighbour), in the order of parts.json; empty for none. While building and in
   * "Look around" (marked parts) alike. A hidden or wholly faded part is not in it; one behind something is.
   */
  ownLines(): string[];
  /** The colour the canvas shows at each point (CSS pixels), [red, green, blue] from 0 to 255, [] off the canvas. It draws one frame to read it: ask for whether nothing is drawn at rest before, not after. */
  pixelsAt(points: { x: number; y: number }[]): number[][];
  /** The canvas edges the camera treats as covered by panels, in CSS pixels. */
  insets(): Insets;
  /** Name of the look the guide is drawn in: studio, blueprint or night. */
  look(): string;
  /** Draws the guide in another look, exactly as the "Look" control does. */
  setLook(name: string): void;
  /** The quality tier in use and what it turns on; null when 3D could not start. */
  quality(): QualityState | null;
  /** Stays on one quality tier (low, medium or high), or goes back to choosing by itself with null. Unknown names are ignored. */
  setQuality(name: string | null): void;
  /** What the last frames cost: draw calls, frame times during the last motion, frames drawn while idle. */
  perf(): PerfState | null;
  /** The name (id) of the guide whose model the page shows right now; null while none is on screen (loading, or it could not be opened). */
  guideOpen(): string | null;
  /** Building step by step. */
  walk: WalkHook;
  /** Pictures from the engine (see Engine.stepPicture and Engine.partPicture). */
  pictures: PicturesHook;
  write: WriteHook;
  /** "Sounds", read-only: whether it is on, how many audio contexts the page has made (none while it is off), and the cues asked for and sounded. */
  sound: { state(): WebSoundState };
  /** The print page (`?print=1`) only: how far it is. Set by ui/print/startPrint.tsx. */
  print?: PrintHook;
}

/** The print page, for assertions. */
export interface PrintHook {
  /**
   * `state`: loading, ready, or problem (the page says why it cannot print). `steps`: how many steps the page shows.
   * `pictures`: "Pictures" is ticked. `wanted`: pictures to draw while it is (one per step and one per kit row with a
   * shape; 0 while it is not). `drawn`, `failed`: pictures drawn, and pictures that could not be drawn. `done`: nothing
   * more is being drawn or waiting to be.
   */
  state(): { state: 'loading' | 'ready' | 'problem'; steps: number; pictures: boolean; wanted: number; drawn: number; failed: number; done: boolean };
}

/** Pictures for paper and for the Kit. Each resolves to null when no picture can be made, and never rejects. */
export interface PicturesHook {
  /** The still of step `n` (counted from 1) at `width` x `height` pixels, with its marks as shares of it. It moves the stage (see Engine.stepPicture). */
  step(n: number, width: number, height: number): Promise<StepPictureResult | null>;
  /** A PNG data URL of just these parts, with a see-through background. Changes nothing on screen. */
  part(ids: readonly string[], width: number, height: number): Promise<string | null>;
}

/** "Write the steps", for assertions and set-up. The keys-only run presses real keys. */
export interface WriteHook {
  /** Settles when the mode's code and both readers of Excel and Word files have loaded. */
  ready(): Promise<void>;
  /** As if the file had been chosen; for set-up only. */
  open(name: string, base64: string): Promise<void>;
  screen(): 'off' | 'start' | 'found' | 'review' | 'preview';
  state(): { card: number; cards: number; rows: number; open: number; ready: boolean; kept: 'browser' | 'memory'; rev: number };
  questions(): { code: string; message: string; step?: string; row?: string }[];
  /**
   * The same list with each item's answers: what each button says and what pressing it does. For a run that has to find the right button.
   * A torque question also carries `unit` (the one unit its quoted text names, or null), and one that was read and needs a look
   * carries `check`: what was read, the whole sentence it was read from, and the other sentence that raised the question
   * (`self`: none did, and the question is about the torque's own sentence alone). `mayNotBeTorque`: a torque that could
   * not be read whose sentence may not be about tightening at all. `tells`: the line under an answer's button.
   */
  answers(): { code: string; message: string; step?: string; row?: string; about?: string; unit?: string | null; mayNotBeTorque?: true; check?: { reading: { value: number; unit: string; note?: string }; sentence: string; other: string; self?: true; heading?: string; unitHeading?: string }; answers: { id: string; label: string; tells?: string; action?: DraftAction; opens?: string }[] }[];
  worth(): { code: string; message: string }[];
  /** `parts`: the parts of the model the row holds; `pieces`: how many the row counts (a ready-built piece is one). */
  rows(): { key: string; step: string | 'fitted' | null; text: string; band: string; how: string | null; score: number | null; parts: number; pieces: number; numbered: boolean; done: boolean }[];
  /** One change to the draft; gives what the live region then said. */
  act(action: DraftAction): string;
  draft(): DraftFile | null;
  built(mode: 'final' | 'preview'): unknown;
  /** Every file offered for saving this visit. */
  saved(): { name: string; bytes: number; text: string; base64?: string }[];
  said(): string[];
  /** Part ids marked in the picture. */
  marked(): string[];
  /**
   * What is marked, as the page counts it: the pieces, the row the keyboard is on (null: the card), and the numbers the rings carry (by the id of each piece's first part).
   * `behind`: how many of the pieces that carry a mark the engine last found behind another part. `faint`: the parts in front of those are drawn faint. `shown`: the piece on show (Previous part, Next part), by the id of its first part, with its number.
   */
  marks(): { pieces: number; row: string | null; numbers: { id: string; number: number }[]; behind: number; shown: { id: string; number: number } | null; faint: boolean };
  /** What the picture marks for a row: every part of the model, and the same by pieces; `asked` when the row has no part yet and these are what it is asked about. */
  marksOf(row: string): { ids: string[]; pieces: string[][]; what: string; numbered: boolean; asked: boolean };
  drafts(): Promise<DraftInfo[]>;
  /** Removes this browser's drafts of the open model (tests only). */
  clear(): Promise<void>;
  /** Resource entries whose origin is not this page's. */
  offSite(): string[];
  /** Key presses between each "Next thing that needs you" and the press that settled the item. */
  keyPath(): { code: string; keys: number }[];
  /** Settles when the draft has been written to where drafts are kept. */
  settled(): Promise<void>;
  /** The time the mode takes as "now" (null: the real time), so that a run gives the same file on any day. Set-up only. */
  setNow(iso: string | null): void;
}

export interface WalkHook {
  /** Settles when the guide file has been fetched, checked and (if usable) compiled. Never rejects. */
  readonly ready: Promise<void>;
  /** The check of the guide file: 'none' when the model has no instructions (or they are still on the way). */
  check(): { result: 'pass' | 'warn' | 'fail' | 'none'; problems: { code: string; level: string; message: string; step?: string }[] };
  /** One row per step; empty when there is no usable guide. `ms` is how long the step plays, 0 when nothing in it moves. */
  steps(): { n: number; id: string; title: string; parts: number; movers: number; numbered: number; cables: number; gates: string[]; ms: number }[];
  /** `n` counts from 1; the number of steps plus 1 means finished. */
  state(): { mode: 'look' | 'build'; n: number; t: number; playing: boolean; held: boolean; moves: boolean };
  /** Straight to a pose with no flight and no auto-play: for repeatable stills. Enters build mode if needed, and lets go of any hold. Left out, `t` is where the step rests. */
  show(n: number, t?: number): void;
  seek(t: number): void;
  play(): void;
  pause(): void;
  /** Back to "Look around": every part drawn, in place. (Through the player when it is the player that is building.) */
  leave(): void;
  /**
   * Settles when the page is at rest: the step card drawn, the panels measured and the camera told,
   * nothing playing, flying or fading, and no second look at what is in the way still due. Nothing
   * more is drawn after it settles until something is done to the page.
   */
  settled(): Promise<void>;
  /** From what the store really shows: drawn or not, offsets, pose opacity, cable amounts. */
  poseKey(): string;
  /** The same text from the pose rule alone. Empty when there is no usable guide. */
  expectedPoseKey(n: number, t: number): string;
  /** How many parts are drawn right now. */
  shown(): number;
  /** 0 fitted from the start, else the number of the step that fits the part; null for an unknown id or when there is no usable guide. */
  stepOf(partId: string): number | null;
  /** Parts handed to the store by the last frame of a move (play or seek); 0 after a change of step. */
  writes(): number;

  // ---- The player: what the page's own controls do, the waiting for the card and the playing included ----
  /** "Start at step 1" (or at step `n`, counted from 1). */
  start(n?: number): Promise<void>;
  next(): Promise<void>;
  back(): Promise<void>;
  /** As choosing a step in Steps does (a look at it: the saved place does not move). A number counted from 1, or a step's own name. */
  goTo(nOrId: number | string): Promise<void>;
  /** "I have read this", for every warning of the step on screen. */
  ack(): void;
  skip(): void;
  /** The play button. */
  toggle(): void;
  /** The player's own state. `n` and `place` count from 1; the number of steps plus 1 means finished. `t` is the engine's moment. */
  player(): { mode: string; n: number; place: number | null; peek: boolean; held: boolean; nudged: boolean; playing: boolean; t: number; notice: string | null };
  /** "Show where it goes" for a part. */
  where(partId: string): Promise<void>;
  /** The address of step `n` (counted from 1), as "Share this step" shows it. */
  link(n: number): string;
  /** The saved place, or null when none is saved (or its step is no longer in the guide). `n` counts from 1. */
  resume(): { stepId: string; n: number } | null;
  clearResume(): void;
  /** Everything the live region has said since the page opened. */
  said(): string[];

  // ---- The picture of a step ----
  /** The viewpoint and what is faded for the step: turn and tilt to 0.1 degree, distance to 1 mm, and the ids of the faded parts. Empty in "Look around". */
  viewKey(): string;
  /** How many see-through copies, dashed outlines and dashed lines to a seat are on show right now. */
  seatMarks(): { ghosts: number; outlines: number; trails: number };
  /**
   * The marks over the picture: numbers, A and B, "Here"; where each is on the canvas (CSS pixels) and whether it is on it.
   * `covered`: its spot is behind one of the step's own pieces, or behind the body of the machine that carries the step's seat, as seen now (it is then drawn quieter, with a dashed edge).
   * `spotX`, `spotY`: only when the mark stands off its spot on a leader: where the spot is.
   */
  marks(): { kind: string; label: string; state: string; x: number; y: number; visible: boolean; strength: number; covered: boolean; spotX?: number; spotY?: number; width?: number; height?: number }[];
  /** One row per cable of the step on show. */
  cables(): { binding: string; drawn: number; shaped: boolean; route: boolean }[];
  /** Share of the lines of sight to this step's seats that are clear, after fading. */
  sight(): number;
  /** The same, the share that is clear with nothing faded, and what would be faded, for the place the camera would stand at this turn and tilt (degrees). Nothing on screen changes. */
  sightFrom(from: { turn: number; tilt: number }): { sight: number; clear: number; faded: string[] };
  /**
   * The two passes of each cable's dashed route on the step on show, read from what is drawn: the stretch in plain sight
   * (`inSight`) and the stretch behind something (`behind`). Each: whether it is on show, its width in CSS pixels, how
   * strongly it shows (0 to 1), whether it is drawn only where nothing stands in front, and when it is drawn (higher is later).
   */
  routePasses(): { cable: number; inSight: { shown: boolean; widthPx: number; strength: number; testsDepth: boolean; order: number }; behind: { shown: boolean; widthPx: number; strength: number; testsDepth: boolean; order: number } }[];
  /** The dashed outlines round the seats of the step on show, as they are drawn: whether each is on show, and whether it stops where something solid stands in front of it. */
  outlinesDrawn(): { shown: boolean; testsDepth: boolean }[];
  /** For timing: works the marks over the picture out again exactly as after a drawn frame (the page is told when they changed). Returns how many marks the step has. */
  marksAgain(): number;
  /**
   * How much of the places this step's pieces go can be seen right now, 0 to 1, counting the piece in hand as in the way
   * (lines of sight to spots all over each seat, on the real surfaces). For the start of a step. With a turn and a tilt
   * (degrees): the same for the place the camera would stand at from there, to compare views.
   */
  placeSight(from?: { turn: number; tilt: number }): number;
  /** The small FRONT tag at the edge of the picture: where it is (CSS pixels), which way it points (degrees, 0 right, 90 down), and which end of the machine the camera is at (seen from above: the end at the bottom of the picture); null while it is not shown. */
  bearing(): { x: number; y: number; angleDeg: number; end: 'front' | 'rear'; above: boolean; short: boolean } | null;
  /** For a step with numbered pieces: the places it may be seen from, how many holes are in plain sight from each, and which is taken (see Engine.stepHoleStands). */
  holeStands(): { turn: number; tilt: number; plain: number; place: number; chosen: boolean }[];
  /** The numbers of the step on show that stay behind a part fitted earlier, in the picture the step opens with (see Engine.stepBehind). */
  behind(): number[];
  /** The end of the machine step `n` (counted from 1) is seen from in the free area as it is now, by the rule alone; null when there is no such step. */
  seenFrom(n: number): 'front' | 'rear' | null;
  /**
   * For each number and cable-end mark of the step on show: whether it is drawn as behind something (`covered`), and the
   * ids of the fitted, solid parts whose real surface stands between the camera and its spot right now. Every fitted
   * part is tried (the marks themselves only try the step's own pieces and the body of the machine).
   */
  markBlockers(): { label: string; kind: string; covered: boolean; behind: string[] }[];
  /** Ids of the parts faded because they stand in front of where this step's pieces go. */
  faded(): string[];
  /** Brings the step on show back into view, as "Frame this step" does. */
  frame(): void;
  /** Debug only: pieces of step n whose surface passes through a fitted part on the way in (five places along the path; a part the piece also cuts into where it sits is left out). Slow. */
  clash(n: number): { piece: string; hits: string[] }[];
}

declare global {
  interface Window {
    __guide: GuideHook;
  }
}

const NO_STATS: EngineStats = { parts: 0, meshes: 0, instancedMeshes: 0, drawCalls: 0, triangles: 0, frames: 0, shadowDraws: 0, trailLines: 0, ghostCasts: 0, ghostCastMs: 0, glbBytes: 0, loadMs: 0 };

/** `startError` is why there is no engine (for example, no WebGL). `guides` brings each model its step-by-step instructions; `player` walks through them. */
export function installTestHook(engine: Engine | null, startError: unknown, guides: GuideSession | null = null, player: Player | null = null, sound: WebSound | null = null): void {
  const plan = () => engine?.steps.plan() ?? null;
  const settled = (): Promise<void> => player?.settled() ?? Promise.resolve();
  const walk: WalkHook = {
    get ready() {
      // The model first (whether or not it opened), then its instructions.
      return engine && guides
        ? engine
            .ready()
            .catch(() => {})
            .then(() => guides.ready())
        : Promise.resolve();
    },
    check() {
      const load = guides?.current();
      if (!load || load.state === 'loading' || load.state === 'none') return { result: 'none', problems: [] };
      if (load.state === 'unreadable') return { result: 'fail', problems: [{ code: 'GUIDE_UNREADABLE', level: 'fail', message: load.why }] };
      return { result: load.result, problems: load.problems.map(({ code, level, message, step }) => ({ code, level, message, ...(step === undefined ? {} : { step }) })) };
    },
    steps() {
      const now = plan();
      if (!now) return [];
      return now.steps.map((step, index) => ({
        n: index + 1,
        id: step.id,
        title: now.guide.steps[index]?.title ?? '',
        parts: step.active.length,
        movers: step.movers.length,
        numbered: step.movers.filter((mover) => mover.number > 0).length,
        cables: step.cables.length,
        gates: [...step.gates],
        ms: step.durationMs,
      }));
    },
    state() {
      const now = engine?.steps.state();
      return { mode: now?.active ? 'build' : 'look', n: (now?.step ?? 0) + 1, t: now?.t ?? 0, playing: now?.playing ?? false, held: now?.held ?? false, moves: now?.moves ?? false };
    },
    show(n, t) {
      if (!engine || !Number.isFinite(n)) return;
      engine.steps.setHeld(false);
      engine.steps.show(n - 1, t);
    },
    seek: (t) => engine?.steps.seek(t),
    play: () => engine?.steps.play(),
    pause: () => engine?.steps.pause(),
    leave: () => (player && player.state.peek().mode === 'build' ? player.leave() : engine?.steps.leave()),
    // Through the player when there is one: it waits for the card and the panels too, then for the engine.
    settled: () => (player ? player.settled() : (engine?.steps.settled() ?? Promise.resolve())),
    poseKey: () => engine?.storePoseKey() ?? '',
    expectedPoseKey(n, t) {
      const now = plan();
      return now ? poseKey(worldAt(now, n - 1, t)) : '';
    },
    shown: () => engine?.partsShown() ?? 0,
    stepOf(partId) {
      const now = plan();
      const index = engine?.partIds().indexOf(partId) ?? -1;
      return now && index >= 0 ? (now.fitAt[index] ?? -1) + 1 : null;
    },
    writes: () => engine?.steps.writes() ?? 0,

    start(n = 1) {
      player?.start(n - 1);
      return settled();
    },
    next() {
      player?.next();
      return settled();
    },
    back() {
      player?.back();
      return settled();
    },
    goTo(nOrId) {
      const now = plan();
      const at = typeof nOrId === 'number' ? nOrId - 1 : (now?.steps.findIndex((step) => step.id === nOrId) ?? -1);
      if (player && now && at >= 0) player.goTo(at, 'list');
      return settled();
    },
    ack: () => player?.ack(),
    skip: () => player?.skip(),
    toggle: () => player?.toggle(),
    player() {
      const state = player?.state.peek();
      const now = engine?.steps.state();
      return {
        mode: state?.mode ?? 'look',
        n: (state?.showing ?? 0) + 1,
        place: state && state.place !== null ? state.place + 1 : null,
        peek: state?.peek ?? false,
        held: state?.held ?? false,
        nudged: state?.nudged ?? false,
        playing: now?.playing ?? false,
        t: now?.t ?? 0,
        notice: state?.notice ?? null,
      };
    },
    where(partId) {
      player?.where(partId);
      return settled();
    },
    link: (n) => player?.link(n) ?? '',
    resume() {
      const saved = player?.resume.peek();
      return saved && saved.state === 'found' ? { stepId: saved.stepId, n: saved.n + 1 } : null;
    },
    clearResume: () => player?.clearResume(),
    said: () => player?.said() ?? [],

    viewKey: () => engine?.stepViewKey() ?? '',
    seatMarks: () => engine?.stepSeatMarks() ?? { ghosts: 0, outlines: 0, trails: 0 },
    marks: () => engine?.stepMarks() ?? [],
    cables: () => engine?.stepCables() ?? [],
    sight: () => engine?.stepSight() ?? 1,
    sightFrom: (from) => engine?.stepSightFrom(from) ?? { sight: 1, clear: 1, faded: [] },
    routePasses: () => engine?.stepRoutePasses() ?? [],
    outlinesDrawn: () => engine?.stepOutlinesDrawn() ?? [],
    marksAgain: () => engine?.stepMarksAgain() ?? 0,
    placeSight: (from) => engine?.stepPlaceSight(from) ?? 1,
    bearing: () => engine?.stepBearing() ?? null,
    holeStands: () => engine?.stepHoleStands() ?? [],
    behind: () => engine?.stepBehind() ?? [],
    seenFrom: (n) => engine?.stepSeenFrom(n - 1) ?? null,
    markBlockers: () => engine?.stepMarkBlockers() ?? [],
    faded: () => engine?.stepFaded() ?? [],
    frame: () => engine?.frameAll(),
    clash: (n) => engine?.stepClash(n) ?? [],
  };
  const write: WriteHook = {
    async ready() {
      const made = await loadWriting();
      await made?.loadReaders();
    },
    async open(name, base64) {
      const made = await loadWriting();
      const text = atob(base64);
      const bytes = new Uint8Array(text.length);
      for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
      await made?.takeFile(bytes, name);
    },
    screen: () => writing.peek()?.screen.peek() ?? 'off',
    state: () => writing.peek()?.hook.state() ?? { card: 0, cards: 0, rows: 0, open: 0, ready: false, kept: 'browser', rev: 0 },
    questions: () => (writing.peek()?.questions.peek() ?? []).map(({ code, message, step, row }) => ({ code, message, ...(step === undefined ? {} : { step }), ...(row === undefined ? {} : { row }) })),
    answers: () => (writing.peek()?.questions.peek() ?? []).map((question) => ({ ...question, answers: question.answers.map(({ id, label, tells, action, opens }) => ({ id, label, ...(tells !== undefined ? { tells } : {}), ...(action ? { action } : {}), ...(opens ? { opens } : {}) })) })),
    worth: () => writing.peek()?.hook.worth() ?? [],
    rows: () => writing.peek()?.hook.rows() ?? [],
    act: (action) => writing.peek()?.act(action) ?? '',
    draft: () => writing.peek()?.hook.draft() ?? null,
    built: (mode) => writing.peek()?.hook.built(mode) ?? null,
    saved: () => writing.peek()?.hook.saved() ?? [],
    said: () => writing.peek()?.hook.said() ?? [],
    marked: () => writing.peek()?.picture.marked() ?? [],
    marks: () => writing.peek()?.hook.marks() ?? { pieces: 0, row: null, numbers: [], behind: 0, shown: null, faint: false },
    marksOf: (row) => {
      const marks = writing.peek()?.marksOf(row);
      return marks ? { ids: [...marks.ids], pieces: marks.pieces.map((piece) => [...piece]), what: marks.what, numbered: marks.numbered, asked: marks.asked } : { ids: [], pieces: [], what: '', numbered: false, asked: false };
    },
    async drafts() {
      const made = writing.peek();
      await made?.refreshDrafts();
      return made?.drafts.peek() ?? [];
    },
    clear: async () => writing.peek()?.hook.clear(),
    offSite: () =>
      performance
        .getEntriesByType('resource')
        .map((entry) => entry.name)
        .filter((name) => {
          try {
            return new URL(name, window.location.href).origin !== window.location.origin;
          } catch {
            return true;
          }
        }),
    keyPath: () => writing.peek()?.hook.keyPath() ?? [],
    settled: async () => writing.peek()?.hook.settled(),
    setNow: (iso) => writing.peek()?.hook.setNow(iso),
  };
  const pictures: PicturesHook = {
    step: (n, width, height) => (engine && Number.isFinite(n) ? engine.stepPicture(n - 1, { width, height }) : Promise.resolve(null)),
    part: (ids, width, height) => (engine ? engine.partPicture(ids, { width, height }) : Promise.resolve(null)),
  };
  window.__guide = {
    walk,
    write,
    pictures,
    sound: { state: () => sound?.state() ?? { on: false, made: 0, context: 'none', asked: [], sounded: [] } },
    get ready() {
      return engine ? engine.ready() : Promise.reject(startError);
    },
    stats: () => engine?.stats() ?? NO_STATS,
    partIds: () => engine?.partIds() ?? [],
    select: (id) => engine?.selectPart(id),
    selected: () => engine?.selected() ?? null,
    mark: (ids, pieces) => engine?.markParts(ids, pieces),
    marked: () => engine?.marked() ?? [],
    show: (ids, pieces, focus) => engine?.frameParts(ids, pieces, focus),
    seenAt: (x, y) => engine?.seenAt(x, y) ?? null,
    markSides: () => engine?.markSides() ?? [],
    markStand: () => engine?.markStand() ?? { front: 0, stoodBack: 1, frontThen: 0, plainThen: 0, away: 0 },
    markFront: () => engine?.markFrontNow() ?? { front: 0, pieces: 0 },
    setView: (name) => engine?.setView(name),
    lookFrom: (turnDeg, tiltDeg) => engine?.lookFrom(turnDeg, tiltDeg),
    nudge: (move) => engine?.nudgeView(move),
    viewpoint: () => engine?.viewpoint() ?? null,
    frames: () => engine?.stats().frames ?? 0,
    screenPos: (id) => engine?.screenPos(id) ?? null,
    explode: (amount) => engine?.setExplode(amount),
    exploded: () => engine?.explodeState().amount ?? 0,
    explodeTo: (amount) => engine?.explodeTo(amount),
    replay: () => engine?.replay(),
    autoplay: () => engine?.explodeState().autoplay ?? 'none',
    autoplayInfo: () => engine?.autoplayInfo() ?? { state: 'none', readyAtMs: null, startedAtMs: null, endedAtMs: null },
    partBox: (id) => engine?.partBox(id) ?? null,
    partSpan: (id) => engine?.partSpanPx(id) ?? null,
    partScale: (id) => engine?.partScalePx(id) ?? null,
    modelBox: () => engine?.modelBoxPx() ?? null,
    floorWords: () => engine?.floorWords() ?? [],
    floorWordBoxes: () => engine?.floorWordBoxes() ?? [],
    fadeWindow: () => engine?.fadeWindow() ?? null,
    selectedLine: () => engine?.selectedLinePx() ?? null,
    sight: () => engine?.selectedSight() ?? null,
    landmark: () => engine?.landmark() ?? null,
    leads: (id) => engine?.leads(id) ?? [],
    ghosted: () => engine?.ghosted() ?? [],
    fadedParts: () => engine?.fadedParts() ?? [],
    ownLines: () => engine?.ownLines() ?? [],
    pixelsAt: (points) => engine?.pixelsAt(points) ?? points.map(() => []),
    insets: () => engine?.viewInsets() ?? { left: 0, top: 0, right: 0, bottom: 0 },
    look: () => engine?.look().name ?? '',
    setLook: (name) => engine?.setLook(name),
    quality: () => engine?.quality() ?? null,
    setQuality: (name) => {
      const tier = tierNamed(name);
      if (name === null || tier) engine?.setQuality(tier);
    },
    perf: () => engine?.perf() ?? null,
    guideOpen: () => openFile.peek()?.id ?? null,
  };
}
