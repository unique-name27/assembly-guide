/**
 * PartStore: the one interface the rest of the engine uses to draw and move parts. Parts are
 * addressed by their index in parts.json. The first implementation is plainStore.ts (one mesh per
 * part, instancing for fasteners); a batched store can replace it later without other changes.
 */
import type { Box3, ColorRepresentation, Intersection, Matrix4, Object3D, Raycaster, Vector3 } from 'three';
import type { Look } from './looks/look';
import type { MaterialLibrary } from './materials';

/** How the lines along the edges of parts are drawn. */
export type EdgeStyle = NonNullable<Look['edges']>;

/** The window through faded parts, in pixels of the drawing (not CSS pixels), measured from the bottom left corner of the picture. */
export interface FadeWindow {
  /** Its middle. */
  x: number;
  y: number;
  /** Half its width and half its height. */
  halfWidth: number;
  halfHeight: number;
  /** How wide its soft edge is, as a share of its size (0.5: the edge ends half as far out again). */
  soft: number;
  /** How solid a faded part is drawn outside it, 0 (as see-through as inside) to 1 (solid). */
  rest: number;
}

export interface PartStore {
  /** Places a part in model (CAD) space; same meaning as PartEntry.m. Any offset stays on top of it. */
  setMatrix(partIndex: number, matrix: Matrix4): void;
  /**
   * Slides every part away from its placement: three numbers per part (x, y, z in the CAD frame,
   * millimetres). This is the cheap way to move many parts at once (the blow-up); parts whose
   * offset did not change are not touched.
   */
  setOffsets(offsets: ArrayLike<number>): void;
  /**
   * Moves only the listed parts: three numbers each, in the order listed (same meaning as
   * setOffsets). The work grows with the list, never with the model: this is what a step uses on
   * every frame of its motion. Call motionSettled() when the motion has stopped.
   */
  setOffsetsFor(indices: ArrayLike<number>, offsets: ArrayLike<number>): void;
  /** How far a part is slid from its placement right now (CAD frame, millimetres). */
  offsetOf(partIndex: number, out: Vector3): Vector3;
  /** Motion started with setOffsetsFor() has stopped: brings cached bounds up to date, once. */
  motionSettled(): void;
  /** A part that is not visible is not drawn, casts no shadow and cannot be clicked or stand in a line of sight. */
  setVisible(partIndex: number, visible: boolean): void;
  isVisible(partIndex: number): boolean;
  /** Tints a part, or clears the tint with null. */
  setTint(partIndex: number, colour: ColorRepresentation | null): void;
  /**
   * Gives a part a thin solid line of its own (or takes it away): along its own edges when they
   * are few, else along the twelve edges of its box in its own frame, in the look's `step.line`
   * colour. It goes wherever the part goes, is drawn only while the part is, and is as strong as
   * the part. For a piece in the step's colour that would read as one block with its neighbour.
   */
  setOwnLine(partIndex: number, on: boolean): void;
  /** The parts whose own line is drawn right now (not hidden, not wholly faded), in index order. */
  ownLines(): number[];
  /**
   * Draws every part with the materials of another look or quality tier. Tints, fades, positions
   * and what is hidden stay as they are; the colour a tint mixes with follows the new look.
   */
  setMaterials(materials: MaterialLibrary): void;
  /** Draws a line along the edges of every part (a technical drawing), or takes the lines away with null. */
  setEdges(style: EdgeStyle | null): void;
  /**
   * Moves the colour of every part that is not tinted towards grey by `amount` (0 to 1), so a
   * tinted part is the one strong colour in the picture. 0 gives every part its own colour back.
   */
  setMute(amount: number): void;
  /** Fades a part: 1 is solid, lower values let what is behind it show through. A faded part casts no shadow. */
  setOpacity(partIndex: number, opacity: number): void;
  /**
   * Says where on the picture faded parts are see-through: inside a soft-edged oval (the window
   * through which the selected part is seen). Outside it a faded part is drawn nearly solid, so
   * it stays a part and not a veil over the whole view. With null, a faded part is see-through
   * all over. Cheap: it sets a few numbers the drawing reads, and nothing is rebuilt.
   */
  setFadeWindow(window: FadeWindow | null): void;
  /** How solid a part is drawn right now: 1 unless setOpacity() faded it. */
  opacityOf(partIndex: number): number;
  /** Where a part is right now: its bounds in model (CAD) space, after any move. */
  boundsOf(partIndex: number, out: Box3): Box3;
  /**
   * How long the part is along each given direction (unit vectors in model space), measured on
   * its real surface rather than on its box. Used to work out how big a part is on screen.
   */
  extentAlong(partIndex: number, directions: readonly Vector3[]): number[];
  /** A handful of points on the part's surface, in model space, spread over the whole part. */
  samplePoints(partIndex: number, count: number): Vector3[];
  /**
   * The same handful of points where the part SITS: any slide away from its placement is left out.
   * A step looks at where its pieces go, wherever they are on their way in.
   */
  seatPoints(partIndex: number, count: number): Vector3[];
  /**
   * Tries a line of sight against one part alone: adds to `hits` where the ray meets that part (in
   * the same form a raycast of the whole store gives). Nothing is added for a hidden part, unless
   * `evenIfHidden` is true (a cover taken off the picture so that what is under it can be seen is
   * still what is in the way). Asking part by part lets the caller leave out every part whose box
   * the line cannot touch, which on a model of thousands of parts is nearly all of them.
   */
  castAt(partIndex: number, raycaster: Raycaster, hits: Intersection[], evenIfHidden?: boolean): void;
  /** Which part a raycast hit belongs to; null for hidden parts and anything that is not a part. */
  partAt(intersection: Intersection): number | null;
  /** Everything the store draws, in model (CAD) space. */
  readonly object3d: Object3D;
  /** How many draw objects of each kind the store made. */
  counts(): { meshes: number; instancedMeshes: number };
  dispose(): void;
}
