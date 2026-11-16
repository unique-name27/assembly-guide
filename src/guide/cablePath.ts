/**
 * The centre line of a cable: the guide's route points with their corners rounded, the length
 * reached at each point, and where on a part a connector is when the guide does not say.
 * Plain numbers, CAD frame, millimetres.
 */
import type { CableEnd } from '../schema/guide';
import type { Box3, Vec3 } from '../schema/parts';

export interface CablePath {
  /** Three numbers per point. */
  points: Float64Array;
  /** Per point: the length of the line from the first point to this one. */
  lengths: Float64Array;
  total: number;
}

/** Each corner is rounded with this many short segments. */
const CORNER_SEGMENTS = 4;

/**
 * The route with every corner rounded off. A corner is never rounded over more than half of
 * either stretch next to it, so two corners close together do not overlap.
 */
export function cablePath(route: readonly Vec3[], cornerRadius: number): CablePath {
  const out: number[] = [];
  const add = (x: number, y: number, z: number) => {
    const at = out.length - 3;
    if (at >= 0 && Math.hypot(x - (out[at] ?? 0), y - (out[at + 1] ?? 0), z - (out[at + 2] ?? 0)) < 1e-9) return; // the same point again
    out.push(x, y, z);
  };
  const radius = Number.isFinite(cornerRadius) && cornerRadius > 0 ? cornerRadius : 0;
  route.forEach((point, index) => {
    const before = route[index - 1];
    const after = route[index + 1];
    if (!before || !after || radius === 0) {
      add(point[0], point[1], point[2]);
      return;
    }
    const inLength = Math.hypot(point[0] - before[0], point[1] - before[1], point[2] - before[2]);
    const outLength = Math.hypot(after[0] - point[0], after[1] - point[1], after[2] - point[2]);
    const cut = Math.min(radius, inLength / 2, outLength / 2);
    if (!(cut > 1e-9)) {
      add(point[0], point[1], point[2]);
      return;
    }
    // Where the rounding starts and ends, on the stretches before and after the corner.
    const a: Vec3 = [point[0] + ((before[0] - point[0]) / inLength) * cut, point[1] + ((before[1] - point[1]) / inLength) * cut, point[2] + ((before[2] - point[2]) / inLength) * cut];
    const b: Vec3 = [point[0] + ((after[0] - point[0]) / outLength) * cut, point[1] + ((after[1] - point[1]) / outLength) * cut, point[2] + ((after[2] - point[2]) / outLength) * cut];
    for (let step = 0; step <= CORNER_SEGMENTS; step++) {
      // A smooth curve from a to b that leaves and arrives along the two stretches.
      const s = step / CORNER_SEGMENTS;
      const wa = (1 - s) * (1 - s);
      const wp = 2 * s * (1 - s);
      const wb = s * s;
      add(wa * a[0] + wp * point[0] + wb * b[0], wa * a[1] + wp * point[1] + wb * b[1], wa * a[2] + wp * point[2] + wb * b[2]);
    }
  });
  const points = Float64Array.from(out);
  const count = points.length / 3;
  const lengths = new Float64Array(count);
  let total = 0;
  for (let index = 1; index < count; index++) {
    const at = index * 3;
    total += Math.hypot((points[at] ?? 0) - (points[at - 3] ?? 0), (points[at + 1] ?? 0) - (points[at - 2] ?? 0), (points[at + 2] ?? 0) - (points[at - 1] ?? 0));
    lengths[index] = total;
  }
  return { points, lengths, total };
}

/** The point a share of the way along the path (0 its start, 1 its end). */
export function pointAt(path: CablePath, share: number, out: Vec3): Vec3 {
  const count = path.lengths.length;
  if (count === 0) {
    out[0] = out[1] = out[2] = 0;
    return out;
  }
  const want = (Number.isFinite(share) ? Math.min(1, Math.max(0, share)) : 0) * path.total;
  // The last point whose length is not past the one wanted.
  let low = 0;
  let high = count - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if ((path.lengths[middle] ?? 0) <= want) low = middle;
    else high = middle - 1;
  }
  const next = Math.min(count - 1, low + 1);
  const from = path.lengths[low] ?? 0;
  const to = path.lengths[next] ?? 0;
  const along = to > from ? (want - from) / (to - from) : 0;
  for (let k = 0; k < 3; k++) out[k] = (path.points[low * 3 + k] ?? 0) + ((path.points[next * 3 + k] ?? 0) - (path.points[low * 3 + k] ?? 0)) * along;
  return out;
}

/**
 * Where a connector is. The first that exists: the end's own `at`; the first point of the route
 * (for 'from') or its last (for 'to'); the point of the connector part's box nearest to `towards`
 * (the cable, or the other end), which is only roughly right, so `rough` is true.
 */
export function endPosition(end: CableEnd, which: 'from' | 'to', route: readonly Vec3[] | undefined, onBox: Box3, towards: Vec3): { at: Vec3; rough: boolean } {
  if (end.at) return { at: [end.at[0], end.at[1], end.at[2]], rough: false };
  const point = route && route.length > 0 ? route[which === 'from' ? 0 : route.length - 1] : undefined;
  if (point) return { at: [point[0], point[1], point[2]], rough: false };
  const nearest = (k: 0 | 1 | 2): number => Math.min(onBox[1][k], Math.max(onBox[0][k], towards[k]));
  return { at: [nearest(0), nearest(1), nearest(2)], rough: true };
}
