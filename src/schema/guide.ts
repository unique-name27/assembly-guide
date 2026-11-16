/**
 * Guide contract: the step-by-step instructions for one converted bundle.
 *
 * A guide is one file, `public/guides/<guideId>/guide.json`, beside the bundle it was written for
 * (model.glb, parts.json, _report.json). The converter never writes or removes it. A bundle with
 * no guide.json opens exactly as before: the model, the blow-up, no steps.
 *
 * Three rules hold for the whole file:
 *
 *   1. Part ids appear in ONE place only: `bindings[key].pieces`. Everything else (steps, `base`,
 *      cable ends, `hide`, `fade`, `keep`, `at`, torque) names a binding by its key. So when the
 *      CAD is revised, one table is checked and repaired, and nothing else. A key is always looked
 *      up in the table; nothing is ever decided from the characters in it.
 *
 *   2. Every fact has one shape. No field is "a string or an object", no field is "one or many",
 *      and no two lists are matched by position. (The one exception is `Piece`, see below.)
 *
 *   3. A key the viewer does not know is an error, said in plain words, so a misspelt `before`
 *      can never silently drop a warning. The one way to carry extra notes is a key that starts
 *      with an underscore (`"_note"`, `"_source"`, `"_review"`): those are allowed on every object
 *      and ignored by the viewer. Later milestones keep their own data there (the text a row came
 *      from, how sure a match was, a fingerprint of the part a binding pointed at).
 *      The notes the author tool writes are described in guideNotes.ts.
 *
 * All positions and directions are in the CAD frame of parts.json, in millimetres.
 * Everything a person reads (names, titles, warnings, labels) is written here in plain words; the
 * viewer never falls back to a CAD name for wording.
 */
import type { Vec3 } from './parts';

/**
 * Format version. The viewer refuses any other number with a plain sentence. The number changes
 * only when the meaning of a field changes. A new optional field does not change it; a viewer
 * older than the file then stops at the unknown key and says so (the viewer and its guides are
 * published together, so that only happens on a stale copy).
 */
export const GUIDE_VERSION = 1;

export interface GuideFile {
  v: typeof GUIDE_VERSION;
  /** Guide id. Must equal `PartsFile.id` (the folder name). Catches a guide copied into the wrong folder. */
  id: string;
  /** What a person calls the product ("4U GPU server"). Page title and the heading of the start card. */
  title: string;
  /**
   * The conversion this guide was written against: `PartsFile.source.sha256` and
   * `PartsFile.totals.parts`. Compared as plain text and a number when the guide opens. A
   * difference is only a warning ("the model was converted again"); what decides whether the
   * guide can run is whether every binding still finds its parts.
   */
  builtFor: { sha256: string; parts: number };
  meta: GuideMeta;
  /**
   * Every warning, caution and note, by key. Steps name them in `before`. The same key in several
   * steps is the same message: a warning is confirmed once per visit, whichever step shows it first.
   */
  callouts: Record<string, Callout>;
  /**
   * Instruction name to the parts of this bundle. THE ONLY PLACE PART IDS APPEAR.
   * It is also the kit list: one row per binding, with its plain name, part number and quantity.
   */
  bindings: Record<string, Binding>;
  /**
   * Binding keys of what is already in place before step 1: the case and whatever arrives fitted.
   * These are always drawn, never move, and show as "Already fitted" in the kit list.
   */
  base: string[];
  /**
   * What to do with parts of the model that no binding names. 'fitted' is the only choice in
   * version 1: they are drawn in place from the start, like `base`. A real procedure names a few
   * dozen of several thousand parts, so this line is how a guide says "the rest comes fitted" on
   * purpose. Left out, the viewer does the same thing but lists how many parts were not named.
   */
  unlisted?: 'fitted';
  /** The steps, in the order they are done. */
  steps: Step[];
}

export interface GuideMeta {
  /** Rough time for the whole build, shown on the start card. Information only: no clock ever runs. */
  minutes?: number;
  /** How many people the build needs (a two-person lift). */
  people?: number;
  /** One or two sentences for the start card: where to work, what arrives ready. */
  intro?: string;
  /** Every tool the guide uses, by key. One spelling, one list for the start card. Steps name tools by key. */
  tools: Record<string, Tool>;
}

export interface Tool {
  /** "Phillips screwdriver, size 1, with a torque setting". */
  name: string;
  /** A short extra line ("clip it to bare metal on the case"). */
  note?: string;
}

export interface Callout {
  /**
   * 'warning'  must be confirmed ("I have read this") before anything in the step moves. Confirmed
   *            once per visit; shown again, already confirmed, wherever else it appears.
   * 'caution'  shown in the same place and just as plainly, but holds nothing up.
   * 'note'     a helpful remark; shown under the cautions.
   * There is no default: every callout says which it is.
   */
  level: 'warning' | 'caution' | 'note';
  text: string;
}

/**
 * One rigid piece as it comes out of the box. Three forms, told apart by looking the id up in
 * parts.json (never by how the text looks):
 *
 *   "a/b#0"              a part id: one loose part
 *   "a/gpu-3#0"          a group id: everything under that sub-assembly, as ONE pre-built piece
 *   ["a/x#0", "a/y#0"]   several part ids that arrive as ONE built piece (a board with its
 *                        soldered sockets)
 *
 * A pre-built piece is never taken apart on screen, moves as one, and counts as one in quantities.
 * This is the same shape the converter's hints file uses for units, and it replaces a separate
 * list of units: a piece cannot be declared built in one place and used loose in another.
 */
export type Piece = string | string[];

/** A binding is either parts of the model, or something the kit holds that the model does not show. */
export type Binding = ShapedBinding | ShapelessBinding;

interface BindingWords {
  /** The plain name a person reads: "Memory module", never the CAD product name. Kit list, tray, search, announcements. */
  name: string;
  /**
   * Part number as the paperwork gives it. Shown beside the name; kit rows with the same number
   * also show a total. Left out: no number is shown. When the CAD file carries a different number
   * for these parts, the checker says so (a wrong part number in a spreadsheet shows up here).
   */
  pn?: string;
  /** Where in the kit to find it: "Screw bag A", "Cable bag". */
  found?: string;
}

/** Parts that have a shape in the model. */
export interface ShapedBinding extends BindingWords {
  /**
   * The pieces, in a meaningful order: the order they go in, and for a numbered item the
   * tightening order (the first piece gets the number 1). The quantity is `pieces.length`.
   * A part may appear in one piece of one binding only.
   */
  pieces: Piece[];
}

/** Something with no shape in the CAD file: a cable the model leaves out, thermal paste, a label. */
export interface ShapelessBinding extends BindingWords {
  noShape: {
    /** How many the kit holds. */
    qty: number;
    /** What one of them is, when "1" alone would read oddly: "syringe", "bag". */
    unit?: string;
  };
}

export interface Step {
  /**
   * Stable short name, unique in the guide: lower-case letters, digits and hyphens, never all
   * digits and never "done". Resume, saved tick boxes and (later) review rows are kept under it,
   * so adding or moving a step loses nothing. Links use the step NUMBER (`?s=7`); a link may also
   * carry this name (`?s=fit-memory`), which survives a step being added before it.
   */
  id: string;
  /**
   * Starts a new group in the step list, under this heading ("Cables"). Steps without it belong
   * to the group above. Sixty steps in six groups are easier to find than sixty in a row.
   */
  section?: string;
  /** One instruction, short and in the imperative: "Seat both processors". */
  title: string;
  /** One or two more plain sentences of how. */
  text?: string;
  /** Which way round, in one sentence: "The metal bracket faces the rear." Always visible with the tool and torque. */
  way?: string;
  /**
   * What is used in this step, in the order it happens. The order written is the order things
   * move. May be empty for a step where nothing is fitted (a check); then `at` is required.
   */
  items: StepItem[];
  /**
   * Binding keys the camera and the "Here" mark point at when nothing in the step has a shape
   * (thermal paste goes on the processors). Ignored when an item has a shape.
   */
  at?: string[];
  /** Callout keys, shown above everything else in the step, in this order, before anything moves. */
  before?: string[];
  /** Tool keys (see `meta.tools`) this step needs, in the order they are used. */
  tools?: string[];
  /**
   * What is tightened in this step and how far. One entry per kind of fastener, so a step with
   * two kinds of screw states two values. A later milestone repeats these in the completion summary.
   */
  torque?: Torque[];
  /** Things to look at before going on. Shown as tick boxes. They never block and never expire. */
  checks?: string[];
  /** Only when the view the viewer picks is wrong for this step. */
  camera?: StepCamera;
  /** Binding keys not drawn at all during this step (a cover that would hide the work). */
  hide?: string[];
  /** Binding keys drawn see-through during this step, on top of what is faded automatically. */
  fade?: string[];
  /** Binding keys never faded automatically during this step. */
  keep?: string[];
}

export interface StepItem {
  /**
   * Binding key. A shaped binding is fitted by exactly one item in the whole guide (or is in
   * `base`). A shapeless binding may be used by several steps.
   */
  use: string;
  /**
   * The quantity the instructions state. When present it must equal the number of pieces bound
   * (or `noShape.qty`), which is how "the step says 9 screws, 8 are bound" is caught. What the
   * page shows is always the real count.
   */
  qty?: number;
  /**
   * The pieces go in one at a time, in the order of the binding's `pieces`, each with its number
   * on the picture and in the page. Only say this when the procedure gives an order: the viewer
   * never makes one up.
   */
  numbered?: boolean;
  /**
   * The order in words, for a numbered item: "Start with the middle screw, then left, right,
   * front and rear, then the four corners." The numbers on the picture are an extra; this
   * sentence is what a screen reader and a printed page carry.
   */
  order?: string;
  /** Where the pieces come from. Left out: worked out from the model. Not allowed on a cable. */
  move?: Move;
  /** Present: this item is a cable run. The binding must be one cable (one piece), or shapeless. */
  cable?: CableRun;
}

/** Directions as a person facing the front of the machine sees them. */
export type Direction = 'above' | 'below' | 'front' | 'rear' | 'left' | 'right';

export interface Move {
  /**
   * The side the piece arrives FROM. Left out (and no `vector`): the reverse of the direction the
   * part leaves in in the blow-up (`explode.axis` in parts.json), else from above.
   */
  from?: Direction;
  /** For a slanted way in: the direction the piece arrives from, as a CAD-frame vector. Wins over `from`. */
  vector?: Vec3;
  /** How far out the piece starts, millimetres. Left out: just clear of everything already built. */
  dist?: number;
  /** 'slide' (the default) travels in a straight line. 'appear' fades the piece in where it sits (a label, a gasket). */
  how?: 'slide' | 'appear';
}

export interface CableRun {
  /** The end that is plugged in first. Marked "A" on the picture. */
  from: CableEnd;
  /** The other end. Marked "B". */
  to: CableEnd;
  /**
   * The centre line of the cable from the `from` connector to the `to` connector, both ends
   * included (two points or more).
   *   A cable with no shape:  it is drawn as a tube along these points, and stays.
   *                           Without them both ends are still marked, but no route is drawn.
   *   A cable with a shape:   a line draws along these points, then the cable itself shows.
   *                           Without them the cable simply fades in.
   * No cable is ever flown in as a rigid piece.
   */
  route?: Vec3[];
  /** Thickness of a cable drawn from `route` alone: its radius in millimetres. Left out: 3. */
  radius?: number;
}

export interface CableEnd {
  /** Binding key of the part that carries the connector. It must be fitted before this cable (in `base`, an earlier step, or earlier in this step). */
  on: string;
  /**
   * What is printed at the connector, and where to look: "PWR 1, rear edge". Required and never
   * empty: every cable step names both connectors in words. The page puts the part's plain name
   * in front of it.
   */
  label: string;
  /**
   * Where the connector is. Only needed when there is no `route` (whose first and last points are
   * the two ends). With neither, the mark is put on the part roughly and the checker says so.
   */
  at?: Vec3;
}

export interface Torque {
  value: number;
  /**
   * Kept in the unit the source used; the page shows it properly ("0.6 N·m") with the other
   * common unit small beside it. Plain letters only, so it can be typed in a spreadsheet.
   */
  unit: 'Nm' | 'cNm' | 'in-lb' | 'ft-lb' | 'kgf-cm';
  /** Binding key of what is tightened (the screws, or the heatsink with its own nuts). */
  on?: string;
  /** "Fit all nine loosely first, then tighten in the same order." */
  note?: string;
}

export interface StepCamera {
  /** Stand at this corner (or straight above) instead of the corner the viewer picks. */
  view?: 'front-left' | 'front-right' | 'rear-left' | 'rear-right' | 'top';
  /** Height angle in degrees: 0 level with the machine, 90 straight above. */
  tiltDeg?: number;
  /** 1 is the usual framing; 2 is twice as close; 0.5 backs off. */
  zoom?: number;
}
