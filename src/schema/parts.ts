/**
 * Bundle contract: what the offline converter writes and the viewer reads.
 *
 * A converted guide is a static folder, `public/guides/<guideId>/`, holding:
 *   model.glb      unique part geometry only (one mesh per GeoEntry, no assembly tree)
 *   parts.json     this file's `PartsFile`: ids, hierarchy, placement, classes
 *   _report.json   `ReportFile`: plain-language PASS / WARN / FAIL checks
 *
 * Hierarchy and placement deliberately live here rather than in the GLB, so mesh
 * optimisation can never rename, merge or drop a part.
 */

export const PARTS_VERSION = 1;

/** Row-major 3x4 affine matrix (12 numbers): [r00 r01 r02 tx, r10 r11 r12 ty, r20 r21 r22 tz]. */
export type Mat34 = [number, number, number, number, number, number, number, number, number, number, number, number];
export type Vec3 = [number, number, number];
/** Axis-aligned box as [min, max]. */
export type Box3 = [Vec3, Vec3];

export type PartClass =
  | 'sheet' // chassis, lids, brackets, cages
  | 'pcb' // boards, backplanes, memory modules
  | 'module' // GPUs, power supplies, fans, drives, heatsinks
  | 'fastener' // screws, standoffs, nuts
  | 'cable' // cables and harnesses
  | 'plastic' // shrouds, ducts, latches, handles
  | 'metal' // machined or cast parts that are not sheet metal
  | 'other';

export interface GeoEntry {
  /** Geometry key, also the name of the node holding this mesh in model.glb. Matches /^g\d{4,}m?$/. */
  g: string;
  tris: number;
  verts: number;
  /** Bounds in the geometry's own frame, millimetres. */
  bbox: Box3;
}

/**
 * Where one part goes when the assembly is blown apart. Everything is in the CAD frame, millimetres.
 * At blow-up amount 1 the part sits at its placement moved by `axis * dist`; at 0 it is assembled.
 */
export interface ExplodeEntry {
  /**
   * Unit vector: the direction the part leaves the assembly in (the reverse of how it is inserted).
   * One exception: a fastener set at an angle to the part it fastens stores the straight line to its
   * end spot (above its own hole in the moved part), which is not its own axis.
   */
  axis: Vec3;
  /**
   * Peel order. 0 is the base and never moves. 1 comes off first (nothing is in its way), 2 comes
   * off once layer 1 is gone, and so on. Assembly runs the other way: highest layer goes in first.
   */
  layer: number;
  /** Distance travelled along `axis` at full blow-up. 0 for the base. */
  dist: number;
  /**
   * Key of the rigid piece this part moves with (every part of a unit has the same axis, layer and
   * dist), or null when the part moves by itself. The key is the id of the sub-assembly group when
   * the unit is a whole group, else the id of the unit's largest part (a unit declared as a list of
   * parts, such as a board with its soldered sockets).
   */
  unit: string | null;
  /**
   * Fasteners only: id of the part this fastener holds down. Absent or null when it has none. The
   * viewer moves such a fastener in two stages: first clear of its hole (its own travel less the
   * host's), then onward together with the host, at the host's time. At amount 1 it is still exactly
   * at `axis * dist`.
   */
  host?: string | null;
  /** 'author' when the value was declared in a hints file (base, unit), 'auto' when worked out. */
  source: 'auto' | 'author';
}

export interface PartEntry {
  /**
   * Stable, readable id: slash-joined path of `<slug>#<n>` segments, e.g.
   * `standin-4u#0/gpu-tray#0/gpu-3#0`. The slug comes from the instance name, else the product
   * name, else `unnamed-<geoHash6>`; `n` counts earlier siblings with the same slug. The version
   * ending a CAD exporter adds on every save (" v10", or " v6" before ":1") is left out of the slug,
   * so a re-save keeps the ids; `name` and `inst` keep it.
   */
  id: string;
  /** Product (part) name exactly as it appears in the STEP file, or null when the file has none. */
  name: string | null;
  /** Occurrence (instance) name from the STEP file, or null. */
  inst: string | null;
  /** Part number recognised inside the product name, or null. */
  pn: string | null;
  /** Id of the enclosing sub-assembly group, or null for a top-level part. */
  parent: string | null;
  /** Geometry key into `geos` / model.glb. */
  g: string;
  /** World placement of the geometry, millimetres. Never mirrored: mirrors are baked into geometry. */
  m: Mat34;
  /** `#rrggbb` from the CAD file, or null when the file carries no colour for this part. */
  colour: string | null;
  class: PartClass;
  /** True world-space bounds of the placed vertices (not the geometry box moved by `m`), millimetres. */
  bbox: Box3;
  /** True when the source occurrence was mirrored and its geometry was baked as a `…m` variant. */
  mirrored: boolean;
  /**
   * Blow-up data from the offline explode analysis. Absent on bundles converted before it existed,
   * and on every part when the analysis ran out of time (report check EXPLODE_FALLBACK); the viewer
   * must then leave the part in place.
   */
  explode?: ExplodeEntry;
}

export interface GroupEntry {
  /** Same id scheme as parts. */
  id: string;
  name: string | null;
  inst: string | null;
  parent: string | null;
}

export interface PartsFile {
  v: typeof PARTS_VERSION;
  /** Guide id; also the folder name under public/guides/. */
  id: string;
  /** All lengths in this file and in model.glb. */
  units: 'mm';
  /** CAD convention carried through unchanged; the viewer rotates the model root so `up` is screen-up. */
  up: '+Z' | '+Y';
  /** Direction a person faces the front of the product from, used for FRONT / REAR labels. */
  front: '-Y' | '+Y' | '-X' | '+X' | '-Z' | '+Z';
  source: { file: string; sha256: string; schema: string | null; sourceUnits: string; converter: string };
  /** True bounds of every placed vertex. */
  bbox: Box3;
  /** `tris` and `verts` count what is drawn (each geometry times its uses); sum `geos` for unique counts. */
  totals: { parts: number; groups: number; geos: number; tris: number; verts: number; glbBytes: number };
  geos: GeoEntry[];
  groups: GroupEntry[];
  parts: PartEntry[];
}

export type ReportLevel = 'pass' | 'warn' | 'fail';

export interface ReportCheck {
  /** Stable machine code, e.g. `NAME_DUPLICATE`, `UNITS_SUSPECT`, `TRI_BUDGET`. */
  code: string;
  level: ReportLevel;
  /** One plain-language sentence a non-CAD person can act on. */
  message: string;
  /** Optional supporting detail (ids, counts). */
  data?: unknown;
}

export interface ReportFile {
  v: 1;
  id: string;
  /** Worst level across all checks. A `fail` blocks publishing. */
  result: ReportLevel;
  checks: ReportCheck[];
  budgets: { tris: { used: number; limit: number }; glbBytes: { used: number; limit: number } };
  /** Heaviest geometries, for deciding what to simplify. */
  topOffenders: { g: string; name: string | null; tris: number; uses: number }[];
}
