/**
 * What a line round a piece follows: its own edges when they are few (a processor, a flat cover),
 * else the twelve edges of the box round it, because a line along every fin of a finned heatsink is
 * a hatched blur. Shared by the dashed outline at a seat (seatMarks.ts) and by a piece's own solid
 * line (plainStore.ts), so the two always agree on what is "simple".
 */
import { EdgesGeometry, type BufferGeometry } from 'three';
import type { Box3 } from '../../schema/parts';

/** A fold sharper than this many degrees gets a line. */
export const CREASE_DEG = 35;
/** A piece with more edge lines than this is outlined by its box instead. */
export const SIMPLE_EDGES = 40;

/** The twelve edges of a box, as pairs of points. */
export function boxEdges(box: Box3): Float32Array {
  const out = new Float32Array(12 * 6);
  let at = 0;
  const corner = (index: number): [number, number, number] => [box[index & 1 ? 1 : 0][0], box[index & 2 ? 1 : 0][1], box[index & 4 ? 1 : 0][2]];
  for (let from = 0; from < 8; from++) {
    for (const bit of [1, 2, 4]) {
      if (from & bit) continue;
      out.set(corner(from), at);
      out.set(corner(from | bit), at + 3);
      at += 6;
    }
  }
  return out;
}

/** The edge lines of a shape, as pairs of points in the shape's own frame. */
export function shapeEdges(geometry: BufferGeometry): Float32Array {
  const shape = new EdgesGeometry(geometry, CREASE_DEG);
  const pairs = new Float32Array(shape.getAttribute('position').array);
  shape.dispose();
  return pairs;
}

/**
 * A side of the box round a piece's body stands on a flat face of the piece that covers at least
 * this share of the box's cross-section there. Fin tops of a finned heatsink cover well over a
 * third of its top; the ends of a power supply's handle, or a socket standing a few millimetres
 * proud of its rear face, cover less than a tenth of it.
 */
export const BODY_FACE_SHARE = 0.25;

/**
 * The box round the body of a shape, in its own frame: the box round all of it, with each side
 * drawn in to the outermost flat face that covers BODY_FACE_SHARE of the box there. A handle, a
 * socket or a latch standing out of one face then does not hold that side of the box out in the
 * air: a line along the box lies on the piece, not beyond it. A side with no such face (a round
 * shape) stays where the shape ends. Null for a shape with no points.
 */
export function bodyBox(geometry: BufferGeometry): Box3 | null {
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const bounds = geometry.boundingBox;
  if (!bounds || bounds.isEmpty()) return null;
  const low = bounds.min.toArray();
  const high = bounds.max.toArray();
  const position = geometry.getAttribute('position');
  if (!position) return [low, high];
  const index = geometry.getIndex();
  const corners = index ? index.count : position.count;
  const size = [high[0] - low[0], high[1] - low[1], high[2] - low[2]];
  // Faces are grouped by the plane they lie in, to within a ten-thousandth of the shape's size.
  const step = Math.max(...size) * 1e-4 || 1e-6;
  /** Per axis: the flat faces square to it, by their place along it (in steps): their area, and where the first of them lies. */
  const planes = [new Map<number, { area: number; at: number }>(), new Map<number, { area: number; at: number }>(), new Map<number, { area: number; at: number }>()];
  const a = [0, 0, 0];
  const b = [0, 0, 0];
  const c = [0, 0, 0];
  const read = (corner: number, out: number[]) => {
    const at = index ? index.getX(corner) : corner;
    out[0] = position.getX(at);
    out[1] = position.getY(at);
    out[2] = position.getZ(at);
  };
  for (let corner = 0; corner + 2 < corners; corner += 3) {
    read(corner, a);
    read(corner + 1, b);
    read(corner + 2, c);
    const ux = (b[0] ?? 0) - (a[0] ?? 0), uy = (b[1] ?? 0) - (a[1] ?? 0), uz = (b[2] ?? 0) - (a[2] ?? 0);
    const vx = (c[0] ?? 0) - (a[0] ?? 0), vy = (c[1] ?? 0) - (a[1] ?? 0), vz = (c[2] ?? 0) - (a[2] ?? 0);
    const normal = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const twice = Math.hypot(normal[0] ?? 0, normal[1] ?? 0, normal[2] ?? 0);
    if (!(twice > 0)) continue;
    for (let axis = 0; axis < 3; axis++) {
      // (Square to the axis, to within about half a degree.)
      if (Math.abs(normal[axis] ?? 0) < twice * 0.99996) continue;
      const key = Math.round((a[axis] ?? 0) / step);
      const plane = planes[axis];
      const was = plane?.get(key);
      if (was) was.area += twice / 2;
      else plane?.set(key, { area: twice / 2, at: a[axis] ?? 0 });
    }
  }
  for (let axis = 0; axis < 3; axis++) {
    const across = (size[(axis + 1) % 3] ?? 0) * (size[(axis + 2) % 3] ?? 0);
    const full = [...(planes[axis]?.values() ?? [])].filter((plane) => plane.area >= across * BODY_FACE_SHARE).map((plane) => plane.at);
    if (full.length === 0) continue;
    const from = Math.min(...full);
    const to = Math.max(...full);
    // (Two faces at least, one on each side: a single big face is a side, and the shape goes on beyond it.)
    if (!(to - from > step)) continue;
    low[axis] = Math.max(low[axis] ?? from, from);
    high[axis] = Math.min(high[axis] ?? to, to);
  }
  return [low, high];
}

/**
 * The line round one shape by itself, in its own frame: its own edges when there are at most
 * SIMPLE_EDGES of them, else the twelve edges of the box round its body (bodyBox). `edges` are its
 * edge lines when they are already known (see shapeEdges).
 */
export function ownOutline(geometry: BufferGeometry, edges: Float32Array = shapeEdges(geometry)): Float32Array {
  if (edges.length > 0 && edges.length <= SIMPLE_EDGES * 6) return edges;
  const body = bodyBox(geometry);
  return body ? boxEdges(body) : new Float32Array(0);
}
