// Does any part pass through another on its way out? A proof by rays on the real meshes of a
// bundle (parts.json + the decoded model.glb). It reads only what a viewer reads and shares no
// code with explode.mjs: its own sample points, and no allowance for anything.
//
// How the parts are taken to move (the contract in src/schema/parts.ts):
//   - A part leaves in its layer, along `axis` for `dist`. While it moves, the base and every
//     part of a later layer are still in place.
//   - A fastener with a `host` moves in two stages: in its own layer it comes clear of its hole
//     (its own travel less the host's); in the host's layer it rides with the host.
//   - Two parts that leave in the same layer move at the same pace, so one moves past the other
//     along the DIFFERENCE of their two moves. Parts that travel exactly alike never move
//     against each other and are not tested.
//
// What is tested, for every part and stage:
//   'base'   the moving part against the base;
//   'later'  against a part that has not left yet (a later layer, or a hosted fastener's second
//            stage that is still to come);
//   'same'   against a part that moves in the same layer;
//   'left'   against a part that left earlier and hangs at its end spot (or, for a hosted
//            fastener between its stages, just off its hole).
// Only when asked for by name, because it is about how a viewer times the parts of one layer and
// not about the data:
//   'apart'  against a part of the same layer that does NOT keep pace: the moving part makes
//            its whole move while the other has not set off yet, or has already arrived. A pair
//            found here must set off together in a viewer that staggers the parts of a layer.
// Forward: rays from points on the moving part along its move, no longer than the move, that
// ENTER the other solid. Backward: rays from points on the other part, against the move, that
// enter the moving part (a thin part between the sample points of a large one is only caught
// that way). Points sit a hair inside their own surface, so faces that touch do not count.
// Parts of one rigid unit are never tested against each other.

import { BackSide, BufferAttribute, BufferGeometry, DoubleSide, FrontSide, Ray } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { solidSide } from './meshcheck.mjs';

const INSET = 0.05;

/** Points on a mesh, about one every `spacing` millimetres, each `INSET` inside the surface. */
function samplePoints({ positions, indices }, spacing) {
  const out = [];
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => [positions[indices[t + k] * 3], positions[indices[t + k] * 3 + 1], positions[indices[t + k] * 3 + 2]]);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(...n);
    if (!(len > 1e-9)) continue;
    const longest = Math.max(Math.hypot(...u), Math.hypot(...v), Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]));
    const steps = Math.min(24, Math.max(2, Math.ceil(longest / spacing)));
    for (let i = 0; i <= steps; i++) {
      for (let j = 0; i + j <= steps; j++) {
        // Pulled a little towards the middle, so that no point sits exactly on an edge.
        const wb = (i / steps) * 0.94 + 0.02;
        const wc = (j / steps) * 0.94 + 0.02;
        const wa = 1 - wb - wc;
        for (let k = 0; k < 3; k++) out.push(a[k] * wa + b[k] * wb + c[k] * wc - (n[k] / len) * INSET);
      }
    }
  }
  return new Float64Array(out);
}

const inverse3 = (m) => {
  const a = m[0], b = m[1], c = m[2], d = m[4], e = m[5], f = m[6], g = m[8], h = m[9], i = m[10];
  const s = 1 / (a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g));
  return [(e * i - f * h) * s, (c * h - b * i) * s, (b * f - c * e) * s, (f * g - d * i) * s, (a * i - c * g) * s, (c * d - a * f) * s, (d * h - e * g) * s, (b * g - a * h) * s, (a * e - b * d) * s];
};
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const ZERO = [0, 0, 0];

/**
 * @param {object} file  parts.json
 * @param {Map<string, { positions: Float32Array, indices: Uint32Array }>} geometries  decoded model.glb
 * @param {{ spacing?: number, kinds?: ('base' | 'later' | 'same' | 'left' | 'apart')[] }} [options]
 *        spacing: about one sample point per this many millimetres (6 when not given);
 *        kinds: which of the tests to run (the first four when not given)
 * @returns {{ findings: { kind: string, moving: string, other: string, stage: string, layer: number, cable: boolean,
 *             forward: { hits: number, total: number, first: number }, backward: { hits: number, total: number, first: number } }[],
 *             pairs: number, rays: number }}
 *          one finding per moving part and other part with at least one ray that enters
 */
export function passThroughs(file, geometries, { spacing = 6, kinds = ['base', 'later', 'same', 'left'] } = {}) {
  const parts = file.parts.filter((part) => part.explode);
  const byId = new Map(parts.map((part) => [part.id, part]));
  const shapes = new Map();
  const shapeOf = (key) => {
    if (!shapes.has(key)) {
      const mesh = geometries.get(key);
      const buffer = new BufferGeometry();
      buffer.setAttribute('position', new BufferAttribute(new Float32Array(mesh.positions), 3));
      buffer.setIndex(new BufferAttribute(new Uint32Array(mesh.indices), 1));
      const outside = solidSide(mesh);
      const side = outside === 0 ? DoubleSide : outside > 0 ? FrontSide : BackSide;
      shapes.set(key, { bvh: new MeshBVH(buffer), side, points: samplePoints(mesh, spacing) });
    }
    return shapes.get(key);
  };

  // Every part's moves, in the order it makes them.
  const items = parts.map((part) => {
    const e = part.explode;
    const whole = e.axis.map((c) => c * e.dist);
    const host = e.host ? byId.get(e.host) : undefined;
    let stages = [];
    if (e.layer > 0 && e.dist > 0) {
      if (host && host.explode.layer > e.layer) {
        const ride = host.explode.axis.map((c) => c * host.explode.dist);
        stages = [{ layer: e.layer, from: ZERO, move: sub(whole, ride), name: 'clear of its hole' }, { layer: host.explode.layer, from: sub(whole, ride), move: ride, name: 'with its host' }];
      } else stages = [{ layer: e.layer, from: ZERO, move: whole, name: 'out' }]; // also a fastener that leaves in its host's own layer
    }
    const shape = shapeOf(part.g);
    const m = part.m;
    const world = new Float64Array(shape.points.length);
    for (let i = 0; i < world.length; i += 3) {
      const x = shape.points[i], y = shape.points[i + 1], z = shape.points[i + 2];
      world[i] = m[0] * x + m[1] * y + m[2] * z + m[3];
      world[i + 1] = m[4] * x + m[5] * y + m[6] * z + m[7];
      world[i + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
    }
    return { part, shape, stages, world, inv: inverse3(m), whole };
  });
  items.forEach((item, index) => {
    item.index = index;
  });
  /** Where an item is while layer `layer` moves, when it does not move itself: every move of an earlier layer made. */
  const restAt = (item, layer) => item.stages.reduce((at, stage) => (stage.layer < layer ? add(stage.from, stage.move) : at), ZERO);
  const stageIn = (item, layer) => item.stages.find((stage) => stage.layer === layer);

  const ray = new Ray();
  let rays = 0;
  let pairs = 0;
  /** Rays from the points of `from` (shifted by `fromAt`) along `move`, at most as long as `move`, that enter `into` (shifted by `intoAt`). */
  const cast = (from, fromAt, into, intoAt, move) => {
    const far = Math.hypot(...move);
    const d = move.map((c) => c / far);
    const inv = into.inv;
    const local = [inv[0] * d[0] + inv[1] * d[1] + inv[2] * d[2], inv[3] * d[0] + inv[4] * d[1] + inv[5] * d[2], inv[6] * d[0] + inv[7] * d[1] + inv[8] * d[2]];
    const stretch = Math.hypot(...local);
    const m = into.part.m;
    const shift = sub(fromAt, intoAt);
    const box = into.part.bbox;
    let hits = 0;
    let first = Infinity;
    for (let k = 0; k < from.world.length; k += 3) {
      const p = [from.world[k] + shift[0], from.world[k + 1] + shift[1], from.world[k + 2] + shift[2]];
      // The ray can only enter the part if it meets the part's box within its length.
      let near = 0;
      let reach = far;
      for (let c = 0; c < 3 && near <= reach; c++) {
        if (Math.abs(d[c]) < 1e-12) {
          if (p[c] < box[0][c] || p[c] > box[1][c]) near = Infinity;
          continue;
        }
        const t0 = (box[0][c] - p[c]) / d[c];
        const t1 = (box[1][c] - p[c]) / d[c];
        near = Math.max(near, Math.min(t0, t1));
        reach = Math.min(reach, Math.max(t0, t1));
      }
      if (near > reach) continue;
      const dx = p[0] - m[3], dy = p[1] - m[7], dz = p[2] - m[11];
      ray.origin.set(inv[0] * dx + inv[1] * dy + inv[2] * dz, inv[3] * dx + inv[4] * dy + inv[5] * dz, inv[6] * dx + inv[7] * dy + inv[8] * dz);
      ray.direction.set(local[0] / stretch, local[1] / stretch, local[2] / stretch);
      rays += 1;
      const hit = into.shape.bvh.raycastFirst(ray, into.shape.side, 0, far * stretch);
      if (hit) {
        hits += 1;
        first = Math.min(first, hit.distance / stretch);
      }
    }
    return { hits, total: from.world.length / 3, first: hits ? Math.round(first * 100) / 100 : null };
  };
  const moved = (box, at) => [add(box[0], at), add(box[1], at)];
  /** Does the box, swept along `move`, reach the other box? */
  const sweeps = (box, move, other) => [0, 1, 2].every((k) => Math.min(box[0][k], box[0][k] + move[k]) < other[1][k] && other[0][k] < Math.max(box[1][k], box[1][k] + move[k]));

  const findings = [];
  for (const item of items) {
    for (const stage of item.stages) {
      for (const other of items) {
        if (other === item) continue;
        const a = item.part.explode;
        const b = other.part.explode;
        if (a.unit !== null && a.unit !== undefined && a.unit === b.unit) continue;
        const alongside = stageIn(other, stage.layer);
        let kind;
        let move = stage.move;
        let otherAt;
        if (alongside) {
          // Both move in this layer: one moves past the other along the difference of the two moves.
          kind = 'same';
          move = sub(stage.move, alongside.move);
          otherAt = alongside.from;
        } else {
          otherAt = restAt(other, stage.layer);
          const done = other.stages.length > 0 && other.stages.every((s) => s.layer < stage.layer);
          kind = b.layer === 0 ? 'base' : done || Math.hypot(...otherAt) > 0 ? 'left' : 'later';
        }
        const test = (kind, move, otherAt, note) => {
          if (!kinds.includes(kind) || !sweeps(moved(item.part.bbox, stage.from), move, moved(other.part.bbox, otherAt))) return;
          pairs += 1;
          const forward = cast(item, stage.from, other, otherAt, move);
          const backward = cast(other, otherAt, item, stage.from, move.map((c) => 0 - c));
          if (forward.hits || backward.hits) {
            findings.push({ kind, moving: item.part.id, other: other.part.id, stage: note ?? stage.name, layer: a.layer, cable: item.part.class === 'cable' || other.part.class === 'cable', forward, backward });
          }
        };
        if (alongside) {
          // Out of step: this part makes its whole move before the other sets off, or after it has arrived.
          test('apart', stage.move, alongside.from, 'before the other sets off');
          test('apart', stage.move, add(alongside.from, alongside.move), 'after the other has arrived');
        }
        // Each pair that keeps pace once: the one that comes first in the file does the moving, the other is held still.
        if (kind === 'same' && (Math.hypot(...move) < 1e-6 || other.index < item.index)) continue;
        test(kind, move, otherAt);
      }
    }
  }
  return { findings, pairs, rays };
}

/** One finding as a line of text. */
export function findingLine({ kind, moving, other, stage, layer, forward, backward }) {
  const short = (id) => id.slice(id.indexOf('/') + 1);
  const what = { base: 'passes through the base', later: 'passes through a part that has not left yet', same: 'passes through a part that leaves with it', left: 'passes through a part that left before it', apart: 'passes through a part of its own layer when the two do not keep pace' }[kind];
  return `${short(moving)} (layer ${layer}, ${stage}) ${what}: ${short(other)}; ${forward.hits} of ${forward.total} rays from it${forward.hits ? ` (first after ${forward.first} mm)` : ''}, ${backward.hits} of ${backward.total} from the other part`;
}
