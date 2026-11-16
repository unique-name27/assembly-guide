/**
 * The thin dashed lines of the blow-up: one from a moved piece (a part, or a unit that moves as
 * one) back to where it seats. They are drawn quietly, so the parts stay the picture. A screw's
 * line is drawn while the screw is out and the part it held is still in place (the lid screws in
 * the air over a lid that is still on), and goes as that part comes off too: fully blown apart, a
 * screw hovers right over its hole, and forty more lines through the stack tell nobody anything.
 * The line of a screw that rides with the part it holds down runs to its hole in that part where
 * the part is now: a short line, however high the two have risen.
 *
 * All the quiet lines are a single line-segments object. Its points are only rewritten when the
 * blow-up amount changes, and its colours only when the amount, the selection or the look does.
 *
 * The line of the SELECTED piece is the one that answers a question (where does this go?), so it
 * is a small object of its own, drawn last and over everything: three pixels wide at any zoom, in
 * the look's selection colour, with a one-pixel edge in a second colour on each side so it reads
 * on a light floor and on a black part alike. It is seen through whatever stands in front of it,
 * at half strength there and at full strength where it is in plain sight, so the stretch that
 * runs behind other parts reads as "behind". It runs from the face of the piece (not from its
 * middle, where it would be drawn across the piece itself) to the spot it seats at, which gets a
 * dot. It is kept inside the area the page's panels leave free (see fit()): where its seat end
 * would run on under a panel it stops, with an arrowhead in place of the dot. While a piece is
 * selected the quiet lines are drawn fainter still. Its ends are only rewritten when the pose,
 * the selection or the look changes; where it is cut is looked at before each frame.
 */
import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Group, InstancedInterleavedBuffer, InterleavedBufferAttribute, LineDashedMaterial, LineSegments, Matrix4, Vector3, Vector4, type PerspectiveCamera } from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';

/** How the lines are drawn: comes from the look. */
export interface TrailStyle {
  colour: string;
  /** How strongly the lines show, 0 to 1. */
  opacity: number;
  /** How strongly the line of a screw or other fastener still shows once the part it held has come off too; 0 for not at all. */
  fastener: number;
  /** Colour of the selected piece's line, which is drawn at full strength and through parts. */
  selected: string;
  /** Colour of the thin edge on both sides of that line. The look's own choice when left out: none. */
  casing?: string;
  /** While a piece is selected, every other line is drawn at this share of its usual strength; 1 (no change) when left out. */
  whileSelected?: number;
}

export interface Trails {
  /** The quiet lines. Lives in model (CAD) space, next to the parts. */
  readonly object3d: LineSegments;
  /** The selected piece's own line and the dot where it seats. Lives in model space too; add it next to `object3d`. */
  readonly strong: Group;
  /** Redraws the lines for a blow-up pose: `offsets` holds three numbers per part, `amount` is the blow-up amount (0 to 1). */
  update(offsets: ArrayLike<number>, amount: number): void;
  /** Which piece's line is drawn at full strength: its place in `seats`, or null for none. */
  setSelected(piece: number | null): void;
  /** How many lines are drawn right now, the selected piece's among them. */
  count(): number;
  /** Where the selected piece's line runs right now (model space): from the spot it seats at to the piece. Null when it has none. */
  selectedLine(): { from: [number, number, number]; to: [number, number, number] } | null;
  /**
   * Keeps the selected piece's line inside `area` as `camera` sees it; call before every drawn
   * frame. The stretch outside is not drawn; where the seat end is cut off, the dot gives way to
   * an arrowhead at the cut. Costs the same however many parts there are.
   */
  fit(camera: PerspectiveCamera, area: LineArea): void;
  /**
   * What fit() left on show (model space): the stretch that is drawn, and whether its seat end was
   * cut off and marked with an arrowhead. Null when the line has no stretch inside the area, or
   * the selected piece has no line. Before fit() has run it is the whole line.
   */
  selectedDrawn(): { from: [number, number, number]; to: [number, number, number]; cut: boolean } | null;
  /** Changes the colour and strength of the lines (another look). */
  setStyle(style: TrailStyle): void;
  dispose(): void;
}

export interface TrailInput {
  /** Where each moving piece seats: the middle of its bounds when assembled, in model space. */
  seats: readonly Vector3[];
  /** For each moving piece, the index of one of its parts (they all move alike). */
  leaders: readonly number[];
  /** For each moving piece, true when it is a screw or other fastener. */
  fasteners: readonly boolean[];
  /**
   * For each moving piece, the index of the part it rides with (a screw and the part it holds
   * down), or -1. The line of such a piece runs to its hole where that part is now, so it is as
   * short as the screw is far out of its hole, however far the two have risen together. Left out,
   * every line runs to where its piece seats in the assembled model.
   */
  hosts?: readonly number[];
  /**
   * For each moving piece, half the size of its bounds along x, y and z. The selected piece's line
   * stops at the face of the piece that looks back at its seat. Left out, it runs to the middle.
   */
  halves?: readonly Vector3[];
  /**
   * For each moving piece, the stretch of the blow-up (two amounts, from and to) over which the
   * part it held comes off as well. Only read for fasteners: their lines fade out over it.
   */
  heldUntil: readonly (readonly [number, number])[];
  style: TrailStyle;
  /** Length of a dash and of the gap after it, in model units. */
  dash: number;
  gap: number;
}

/** A piece that has moved less than this (millimetres) gets no line. */
const MIN_MOVE = 0.5;
/**
 * Width of the selected piece's line and of the dot where it seats, in CSS pixels at any zoom,
 * and how far the edge in the second colour shows on each side of them. Whole numbers on purpose:
 * the edge is then exactly two pixels wider than what it edges, so it lands one pixel on each
 * side of it wherever the line falls on the pixel grid. (At 2.5 and 5 it came out two pixels on
 * one side and one on the other: a striped double line.)
 */
export const STRONG_PX = 3;
const DOT_PX = 7;
export const CASING_PX = 1;
/** How strongly that edge is drawn. */
const CASING_STRENGTH = 0.85;
/**
 * The line is drawn twice. First through everything at this share of its strength, then again at
 * full strength where nothing stands in front of it. So the stretch that runs behind other parts
 * reads as "behind", and the stretch in plain sight as the line itself.
 */
export const BEHIND_STRENGTH = 0.5;
/** The dot is a line this short (millimetres) with round ends: a disc. */
const DOT_LENGTH = 0.02;
/** Drawn after everything else, the parts that are faded included. */
const STRONG_ORDER = 20;
/**
 * The line and its dot stay this far (CSS pixels) inside the area the page's panels leave free.
 * Where the seat end would run on under a panel the line stops there, with a small arrowhead that
 * says "it goes on this way": two strokes this long, this many degrees to each side of the line.
 */
const KEEP_INSIDE_PX = 7;
const ARROW_PX = 11;
const ARROW_SPREAD = (28 * Math.PI) / 180;

/** The part of the canvas the selected line may be drawn in, in CSS pixels, and the size of the canvas. */
export interface LineArea {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

/** 0 up to `from`, 1 from `to` on, and a smooth rise in between. */
function smoothRise(value: number, from: number, to: number): number {
  if (value <= from) return 0;
  if (value >= to) return 1;
  const share = (value - from) / (to - from);
  return share * share * (3 - 2 * share);
}

/** Wide line segments (one, unless `count` says more) whose ends can be moved without making anything new. */
function wideSegment(count = 1) {
  const geometry = new LineSegmentsGeometry();
  const ends = new Float32Array(6 * count);
  const endsBuffer = new InstancedInterleavedBuffer(ends, 6, 1);
  endsBuffer.setUsage(DynamicDrawUsage);
  geometry.setAttribute('instanceStart', new InterleavedBufferAttribute(endsBuffer, 3, 0));
  geometry.setAttribute('instanceEnd', new InterleavedBufferAttribute(endsBuffer, 3, 3));
  // What the dashes are measured along: 0 at the first end, the length at the second.
  const along = new Float32Array(2 * count);
  const alongBuffer = new InstancedInterleavedBuffer(along, 2, 1);
  alongBuffer.setUsage(DynamicDrawUsage);
  geometry.setAttribute('instanceDistanceStart', new InterleavedBufferAttribute(alongBuffer, 1, 0));
  geometry.setAttribute('instanceDistanceEnd', new InterleavedBufferAttribute(alongBuffer, 1, 1));
  geometry.instanceCount = count;
  return {
    geometry,
    /** Sets segment `at` (the first when left out). `from` is what the dashes are measured from at its first end; 0 when left out. */
    set(ax: number, ay: number, az: number, bx: number, by: number, bz: number, from = 0, at = 0) {
      ends[at * 6] = ax;
      ends[at * 6 + 1] = ay;
      ends[at * 6 + 2] = az;
      ends[at * 6 + 3] = bx;
      ends[at * 6 + 4] = by;
      ends[at * 6 + 5] = bz;
      along[at * 2] = from;
      along[at * 2 + 1] = from + Math.hypot(bx - ax, by - ay, bz - az);
      endsBuffer.needsUpdate = true;
      alongBuffer.needsUpdate = true;
    },
  };
}

export function createTrails({ seats, leaders, fasteners, hosts, halves, heldUntil, style: firstStyle, dash, gap }: TrailInput): Trails {
  let style = firstStyle;
  const positions = new Float32Array(seats.length * 6);
  const distances = new Float32Array(seats.length * 2);
  // Red, green, blue and strength for each end of each line.
  const colours = new Float32Array(seats.length * 8);
  const geometry = new BufferGeometry();
  const position = new BufferAttribute(positions, 3);
  const distance = new BufferAttribute(distances, 1);
  const colour = new BufferAttribute(colours, 4);
  geometry.setAttribute('position', position);
  geometry.setAttribute('lineDistance', distance); // what the dashes are measured along
  geometry.setAttribute('color', colour);
  geometry.setDrawRange(0, 0);
  const material = new LineDashedMaterial({ color: '#ffffff', vertexColors: true, dashSize: dash, gapSize: gap, transparent: true, depthWrite: false });
  const lines = new LineSegments(geometry, material);
  lines.name = 'trails';
  lines.frustumCulled = false; // the points move every time; keeping a bounding sphere right is not worth it
  lines.visible = false;
  lines.userData.noAO = true;
  lines.raycast = () => {};

  // ---- The selected piece's own line: an edge under it, the line, and the same pair for the dot ----

  const strong = new Group();
  strong.name = 'selected-trail';
  strong.visible = false;
  strong.userData.noAO = true;
  const line = wideSegment();
  const dot = wideSegment();
  const arrow = wideSegment(2);
  // Three shapes (the line, the dot at its seat, the arrowhead where the seat end is cut off),
  // each with an edge under it, each drawn twice: through everything at part strength, then at
  // full strength where it is in plain sight. Twelve small objects, named so they can be found.
  const shapes = [
    { name: 'line', geometry: line.geometry, width: STRONG_PX, dashed: true },
    { name: 'dot', geometry: dot.geometry, width: DOT_PX, dashed: false },
    { name: 'arrow', geometry: arrow.geometry, width: STRONG_PX, dashed: false },
  ] as const;
  const inks: LineMaterial[] = [];
  const casings: LineMaterial[] = [];
  const edges: LineSegments2[] = [];
  const drawnOf: Record<string, LineSegments2[]> = { line: [], dot: [], arrow: [] };
  let order = STRONG_ORDER;
  for (const inFront of [false, true]) {
    for (const shape of shapes) {
      for (const isEdge of [true, false]) {
        const material = new LineMaterial({
          transparent: true,
          depthTest: inFront,
          depthWrite: false,
          linewidth: shape.width + (isEdge ? CASING_PX * 2 : 0),
          opacity: (isEdge ? CASING_STRENGTH : 1) * (inFront ? 1 : BEHIND_STRENGTH),
          ...(shape.dashed ? { dashed: true, dashSize: dash, gapSize: gap } : {}),
        });
        (isEdge ? casings : inks).push(material);
        const drawn = new LineSegments2(shape.geometry, material);
        drawn.name = `${shape.name}${isEdge ? '-edge' : ''}${inFront ? '' : '-behind'}`;
        drawn.frustumCulled = false;
        drawn.renderOrder = order++;
        drawn.userData.noAO = true;
        drawn.raycast = () => {};
        if (isEdge) edges.push(drawn);
        drawnOf[shape.name]?.push(drawn);
        strong.add(drawn);
      }
    }
  }
  /** Shows or puts away one of the three shapes (its edge only when the look has an edge colour). */
  const show = (name: 'line' | 'dot' | 'arrow', on: boolean) => {
    for (const drawn of drawnOf[name] ?? []) drawn.visible = on && (style.casing !== undefined || !edges.includes(drawn));
  };
  const applyStrongStyle = () => {
    for (const ink of inks) ink.color.set(style.selected);
    if (style.casing !== undefined) for (const casing of casings) casing.color.set(style.casing);
    // (Which of them show is set where the line is drawn: see show().)
    for (const edge of edges) if (style.casing === undefined) edge.visible = false;
  };
  applyStrongStyle();
  show('arrow', false);
  /** Where the selected piece's line runs right now; null when it has none. */
  let strongNow: { from: [number, number, number]; to: [number, number, number] } | null = null;
  /** What fit() left of it on show. */
  let drawnNow: { from: [number, number, number]; to: [number, number, number]; cut: boolean } | null = null;

  // Working room for fit().
  const toClip = new Matrix4();
  const toModel = new Matrix4();
  const clipA = new Vector4();
  const clipB = new Vector4();
  const tip = new Vector3();
  const barb = new Vector3();
  const camRight = new Vector3();
  const camUp = new Vector3();
  /** A point of the line `share` of the way from its seat end to its piece end. */
  const along = (share: number): [number, number, number] => {
    const { from, to } = strongNow ?? { from: [0, 0, 0], to: [0, 0, 0] };
    return [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share, from[2] + (to[2] - from[2]) * share];
  };
  /** Draws the stretch of the selected line between two shares of its length (0 at the seat, 1 at the piece). */
  const drawStretch = (low: number, high: number) => {
    if (!strongNow) return;
    const a = along(low);
    const b = along(high);
    const whole = Math.hypot(strongNow.to[0] - strongNow.from[0], strongNow.to[1] - strongNow.from[1], strongNow.to[2] - strongNow.from[2]);
    // The dashes stay where they are along the line, wherever it is cut.
    line.set(a[0], a[1], a[2], b[0], b[1], b[2], whole * low);
  };

  let drawn = 0;
  let selected: number | null = null;
  /** The offsets of the pose on show, kept so the lines can be drawn again when only the selection changes. */
  let pose: ArrayLike<number> = [];
  let amount = 0;
  const plain = new Color();

  const redraw = () => {
    plain.set(style.colour);
    drawn = 0;
    strongNow = null;
    drawnNow = null;
    // While a piece is selected, its line is the one to see: the others step back.
    const calm = selected === null ? 1 : Math.min(1, Math.max(0, style.whileSelected ?? 1));
    for (let piece = 0; piece < seats.length; piece++) {
      const seat = seats[piece];
      if (!seat) continue;
      const leader = (leaders[piece] ?? 0) * 3;
      const x = pose[leader] ?? 0;
      const y = pose[leader + 1] ?? 0;
      const z = pose[leader + 2] ?? 0;
      // Where the seat is now: where it always was, or moved along with the part the piece rides with.
      const host = hosts?.[piece] ?? -1;
      const seatX = host < 0 ? 0 : (pose[host * 3] ?? 0);
      const seatY = host < 0 ? 0 : (pose[host * 3 + 1] ?? 0);
      const seatZ = host < 0 ? 0 : (pose[host * 3 + 2] ?? 0);
      const moved = Math.hypot(x - seatX, y - seatY, z - seatZ);
      if (piece === selected) {
        if (moved < MIN_MOVE) continue;
        // From the spot it seats at to the face of the piece that looks back at it. The face is
        // half the piece's size away from its middle, measured along the way it moved.
        const half = halves?.[piece];
        const inside = half ? (Math.abs(x - seatX) * half.x + Math.abs(y - seatY) * half.y + Math.abs(z - seatZ) * half.z) / moved : 0;
        const share = moved - inside > MIN_MOVE ? (moved - inside) / moved : 1;
        const from: [number, number, number] = [seat.x + seatX, seat.y + seatY, seat.z + seatZ];
        const to: [number, number, number] = [from[0] + (x - seatX) * share, from[1] + (y - seatY) * share, from[2] + (z - seatZ) * share];
        line.set(from[0], from[1], from[2], to[0], to[1], to[2]);
        // The dot: a very short line along the same way, drawn with round ends.
        const tiny = DOT_LENGTH / moved;
        dot.set(from[0], from[1], from[2], from[0] + (x - seatX) * tiny, from[1] + (y - seatY) * tiny, from[2] + (z - seatZ) * tiny);
        strongNow = { from, to };
        // The whole line, until fit() has looked at where it runs on the picture.
        drawnNow = { from, to, cut: false };
        show('line', true);
        show('dot', true);
        show('arrow', false);
        continue;
      }
      let strength = style.opacity;
      if (fasteners[piece]) {
        const [from, to] = heldUntil[piece] ?? [0, 0];
        strength += (style.fastener - strength) * smoothRise(amount, from, to);
      }
      strength *= calm;
      if (strength <= 0.004) continue;
      if (moved < MIN_MOVE) continue;
      // Written number by number: this runs for every line on every frame of the blow-up.
      const at = drawn * 6;
      positions[at] = seat.x + seatX;
      positions[at + 1] = seat.y + seatY;
      positions[at + 2] = seat.z + seatZ;
      positions[at + 3] = seat.x + x;
      positions[at + 4] = seat.y + y;
      positions[at + 5] = seat.z + z;
      distances[drawn * 2] = 0;
      distances[drawn * 2 + 1] = moved;
      for (let end = 0; end < 2; end++) {
        const c = drawn * 8 + end * 4;
        colours[c] = plain.r;
        colours[c + 1] = plain.g;
        colours[c + 2] = plain.b;
        colours[c + 3] = strength;
      }
      drawn += 1;
    }
    geometry.setDrawRange(0, drawn * 2);
    position.needsUpdate = true;
    distance.needsUpdate = true;
    colour.needsUpdate = true;
    lines.visible = drawn > 0;
    strong.visible = strongNow !== null;
  };

  return {
    object3d: lines,
    strong,

    update(offsets, nextAmount) {
      pose = offsets;
      amount = nextAmount;
      redraw();
    },

    setSelected(piece) {
      if (piece === selected) return;
      selected = piece;
      redraw();
    },

    count: () => drawn + (strongNow ? 1 : 0),

    selectedLine: () => (strongNow ? { from: [...strongNow.from], to: [...strongNow.to] } : null),

    fit(camera, area) {
      if (!strongNow) return;
      strong.updateWorldMatrix(true, false);
      toClip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(strong.matrixWorld);
      clipA.set(strongNow.from[0], strongNow.from[1], strongNow.from[2], 1).applyMatrix4(toClip);
      clipB.set(strongNow.to[0], strongNow.to[1], strongNow.to[2], 1).applyMatrix4(toClip);
      // The area the line may be drawn in, a little inside the free area, in the camera's own
      // measure (-1 is the left or bottom edge of the canvas, 1 the right or top edge).
      const minX = ((area.left + KEEP_INSIDE_PX) / area.width) * 2 - 1;
      const maxX = ((area.right - KEEP_INSIDE_PX) / area.width) * 2 - 1;
      const maxY = 1 - ((area.top + KEEP_INSIDE_PX) / area.height) * 2;
      const minY = 1 - ((area.bottom - KEEP_INSIDE_PX) / area.height) * 2;
      // Each edge of that area is a flat sheet through the camera; how far inside it a point is
      // changes evenly along the line, so the shares of the line that are inside come out exactly.
      let low = 0;
      let high = 1;
      const edge = (a: number, b: number) => {
        if (a < 0 && b < 0) low = 2; // wholly outside
        else if (a < 0) low = Math.max(low, a / (a - b));
        else if (b < 0) high = Math.min(high, a / (a - b));
      };
      edge(clipA.x - minX * clipA.w, clipB.x - minX * clipB.w);
      edge(maxX * clipA.w - clipA.x, maxX * clipB.w - clipB.x);
      edge(clipA.y - minY * clipA.w, clipB.y - minY * clipB.w);
      edge(maxY * clipA.w - clipA.y, maxY * clipB.w - clipB.y);
      edge(clipA.w - 1e-6, clipB.w - 1e-6); // and in front of the camera
      if (!(maxX > minX && maxY > minY) || !(high - low > 1e-6)) {
        // Nothing of the line is inside: nothing is drawn.
        show('line', false);
        show('dot', false);
        show('arrow', false);
        drawnNow = null;
        return;
      }
      drawStretch(low, high);
      show('line', true);
      const cut = low > 0;
      show('dot', !cut);
      show('arrow', cut);
      drawnNow = { from: along(low), to: along(high), cut };
      if (!cut) return;
      // The arrowhead at the cut: two strokes back from the tip, to each side of the line. They are
      // laid out on the picture (so many pixels long, at such an angle) and then put into the model
      // at the depth of the tip.
      const w = clipA.w + (clipB.w - clipA.w) * low;
      const tipX = (clipA.x + (clipB.x - clipA.x) * low) / w;
      const tipY = (clipA.y + (clipB.y - clipA.y) * low) / w;
      // Which way the line runs on from the tip, on the picture, in pixels (y upwards).
      let runX = ((clipB.x / clipB.w - tipX) * area.width) / 2;
      let runY = ((clipB.y / clipB.w - tipY) * area.height) / 2;
      if (clipB.w <= 1e-6) {
        runX = 0;
        runY = 1;
      }
      const run = Math.hypot(runX, runY) || 1;
      runX /= run;
      runY /= run;
      // How long a pixel is in the model's own units at the depth of the tip.
      const perPx = (2 * Math.tan((camera.fov * Math.PI) / 360) * w) / (area.height * camera.zoom);
      toModel.copy(strong.matrixWorld).invert();
      camRight.setFromMatrixColumn(camera.matrixWorld, 0).transformDirection(toModel);
      camUp.setFromMatrixColumn(camera.matrixWorld, 1).transformDirection(toModel);
      // (transformDirection gives directions of length 1; the model may be drawn at another scale.)
      const scale = Math.cbrt(Math.abs(strong.matrixWorld.determinant())) || 1;
      const [tx, ty, tz] = along(low);
      tip.set(tx, ty, tz);
      const length = Math.min(ARROW_PX, run * 0.9);
      [1, -1].forEach((side, at) => {
        const acrossPx = (runX * Math.cos(ARROW_SPREAD) - side * runY * Math.sin(ARROW_SPREAD)) * length;
        const upPx = (runY * Math.cos(ARROW_SPREAD) + side * runX * Math.sin(ARROW_SPREAD)) * length;
        barb.copy(tip).addScaledVector(camRight, (acrossPx * perPx) / scale).addScaledVector(camUp, (upPx * perPx) / scale);
        arrow.set(tip.x, tip.y, tip.z, barb.x, barb.y, barb.z, 0, at);
      });
    },

    selectedDrawn: () => (drawnNow ? { from: [...drawnNow.from], to: [...drawnNow.to], cut: drawnNow.cut } : null),

    setStyle(next) {
      style = next;
      applyStrongStyle();
      redraw();
    },

    dispose() {
      geometry.dispose();
      material.dispose();
      lines.removeFromParent();
      line.geometry.dispose();
      dot.geometry.dispose();
      arrow.geometry.dispose();
      for (const ink of [...inks, ...casings]) ink.dispose();
      strong.clear();
      strong.removeFromParent();
    },
  };
}
