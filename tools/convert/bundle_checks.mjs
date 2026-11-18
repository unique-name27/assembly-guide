// The measuring behind check_bundle.mjs, kept free of file access so it can be unit-tested.
//
// Each function compares parts.json with something the packer did NOT produce: the vertices
// decoded from model.glb, the STEP reader's own placement matrices (tree.json), or a fixture's
// authored placements. A check that recomputes a number with the packer's own formula can never
// fail, so none of these do.

import { assignIds, unnamedSlugger } from './ids.mjs';
import { boxDifference, boxOfPositions, det3, emptyBox, transformBox, transformPoint, unionBox } from './matrix.mjs';

/** parts.json rounds boxes to 0.001 mm; model.glb stores the positions as written. */
export const BBOX_TOLERANCE_MM = 0.002;
/** parts.json rounds placements to 6 decimals. */
export const MATRIX_TOLERANCE = 1e-6;

/** A placement with its first column negated: how the bundle stores a mirrored placement (the mirror itself lives in the "…m" geometry). */
export function negateFirstColumn(m) {
  return m.map((value, i) => (i % 4 === 0 ? 0 - value : value));
}

/**
 * Compares every PartEntry.bbox, and PartsFile.bbox, with the box of the part's decoded GLB
 * vertices moved by PartEntry.m.
 * @param {object} file  parts.json
 * @param {Map<string, { positions: Float32Array }>} geometries  decoded model.glb, by geometry key
 * @returns {{ worst: number, worstId: string | null, measured: number, overall: number, largestSlack: number, slackId: string | null }}
 *   worst: largest difference between a stored part box and the true one; overall: the same for
 *   the whole-model box; largestSlack: how much too big the "geometry box moved by m" would have
 *   been at worst (zero unless some part is placed at an angle), for information.
 */
export function partBoxes(file, geometries) {
  const ownBox = new Map();
  let union = emptyBox();
  const result = { worst: 0, worstId: null, measured: 0, overall: 0, largestSlack: 0, slackId: null };
  for (const part of file.parts) {
    const mesh = geometries.get(part.g);
    if (!mesh) continue;
    const truth = boxOfPositions(mesh.positions, part.m);
    union = unionBox(union, truth);
    result.measured += 1;
    const gap = boxDifference(truth, part.bbox);
    if (gap > result.worst) Object.assign(result, { worst: gap, worstId: part.id });
    if (!ownBox.has(part.g)) ownBox.set(part.g, boxOfPositions(mesh.positions));
    const slack = boxDifference(transformBox(part.m, ownBox.get(part.g)), truth);
    if (slack > result.largestSlack) Object.assign(result, { largestSlack: slack, slackId: part.id });
  }
  if (result.measured) result.overall = boxDifference(union, file.bbox);
  return result;
}

/** World placement of every part as the STEP reader wrote it (tree.json), by part id. Mirrors are still in the matrix here. */
export function readerPlacements(tree) {
  const ids = assignIds(tree.nodes, unnamedSlugger(tree.protos));
  return new Map(tree.nodes.filter((node) => node.kind === 'part').map((node) => [ids[node.idx], node.world]));
}

/**
 * Compares every PartEntry.m with a source placement that did not come from the packer.
 * A source placement with a negative determinant is a mirror: the part must be flagged mirrored
 * and carry that placement with its first column negated.
 * @param {object} file
 * @param {Map<string, number[]>} sourceOf  part id -> source placement (12 numbers)
 * @returns {{ worst: number, worstId: string | null, compared: number, missing: string[], wrongFlag: string[] }}
 */
export function placementGaps(file, sourceOf) {
  const result = { worst: 0, worstId: null, compared: 0, missing: [], wrongFlag: [] };
  for (const part of file.parts) {
    const source = sourceOf.get(part.id);
    if (!source) {
      result.missing.push(part.id);
      continue;
    }
    const mirrored = det3(source) < 0;
    if (mirrored !== part.mirrored) result.wrongFlag.push(part.id);
    const expected = mirrored ? negateFirstColumn(source) : source;
    const gap = part.m.reduce((worst, value, i) => Math.max(worst, Math.abs(value - expected[i])), 0);
    result.compared += 1;
    if (gap > result.worst) Object.assign(result, { worst: gap, worstId: part.id });
  }
  return result;
}

/** World-space points of a geometry, sorted so two copies can be compared whatever their vertex order. */
function sortedPoints(positions, m) {
  const points = [];
  for (let i = 0; i < positions.length; i += 3) points.push(transformPoint(m, [positions[i], positions[i + 1], positions[i + 2]]));
  const snap = (v) => Math.round(v * 1000);
  return points.sort((a, b) => snap(a[0]) - snap(b[0]) || snap(a[1]) - snap(b[1]) || snap(a[2]) - snap(b[2]));
}

function worstVertexGap(a, b) {
  if (a.length !== b.length) return Infinity;
  let worst = 0;
  for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.hypot(a[i][0] - b[i][0], a[i][1] - b[i][1], a[i][2] - b[i][2]));
  return worst;
}

/**
 * Does a baked mirror land where the source put it? `original` is the SOURCE placement of the
 * part (negative determinant, from the reader or the fixture), `plain` the un-mirrored geometry,
 * `baked` the "…m" geometry and `m` the part's stored placement. Every vertex of `baked` moved
 * by `m` must sit on a vertex of `plain` moved by `original`.
 */
export function mirrorLanding(plain, baked, original, m) {
  const expected = boxOfPositions(plain.positions, original);
  const actual = boxOfPositions(baked.positions, m);
  return {
    det: det3(original),
    expected,
    actual,
    boxGap: boxDifference(expected, actual),
    vertexGap: worstVertexGap(sortedPoints(plain.positions, original), sortedPoints(baked.positions, m)),
    vertices: plain.positions.length / 3,
  };
}

// ---------------------------------------------------------------- the blow-up (PartEntry.explode)
//
// These read only parts.json. They state what a viewer may rely on, in terms of the parts' boxes;
// none of them repeats the reasoning of explode.mjs.

/**
 * Blown apart, the model may reach, along each axis, the larger of BLOWN_SIZE_LIMIT times its own
 * assembled size along that axis ("about 3") and BLOWN_WHOLE_LIMIT times its longest assembled
 * side. A flat machine is stacked along its thin axis, so that axis is judged against the whole.
 */
export const BLOWN_SIZE_LIMIT = 3.25;
export const BLOWN_WHOLE_LIMIT = 1.35;
/** Boxes closer than this are touching, not overlapping. Boxes and distances are rounded to 0.001 mm. */
export const BLOWN_BOX_TOLERANCE_MM = 0.01;
/** A fastener counts as hovering over a part when it stops at most this far beyond it: twice its own longest side plus this. */
export const HOVER_EXTRA_MM = 10;
/** A fastener and its host, assembled, have boxes that meet: within this much of each other, millimetres. */
export const HOST_TOUCH_MM = 0.5;
const grown = (box, by) => [box[0].map((v) => v - by), box[1].map((v) => v + by)];

const overlap = (a, b, eps = BLOWN_BOX_TOLERANCE_MM) => [0, 1, 2].every((k) => a[0][k] < b[1][k] - eps && b[0][k] < a[1][k] - eps);
const moved = (box, axis, dist) => [box[0].map((v, k) => v + axis[k] * dist), box[1].map((v, k) => v + axis[k] * dist)];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sameAxis = (a, b) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6 && Math.abs(a[2] - b[2]) < 1e-6;
const diagonalOf = (box) => Math.hypot(box[1][0] - box[0][0], box[1][1] - box[0][1], box[1][2] - box[0][2]);

/**
 * Does a triangle reach into a box? (Separating-axis test: the three box axes, the triangle's
 * normal, and the nine cross products of a box axis with a triangle edge.)
 */
export function triangleMeetsBox(p0, p1, p2, box) {
  const centre = [0, 1, 2].map((k) => (box[0][k] + box[1][k]) / 2);
  const half = [0, 1, 2].map((k) => (box[1][k] - box[0][k]) / 2);
  const v = [p0, p1, p2].map((p) => [p[0] - centre[0], p[1] - centre[1], p[2] - centre[2]]);
  for (let k = 0; k < 3; k++) {
    if (Math.min(v[0][k], v[1][k], v[2][k]) > half[k] || Math.max(v[0][k], v[1][k], v[2][k]) < 0 - half[k]) return false;
  }
  const edges = [0, 1, 2].map((i) => [v[(i + 1) % 3][0] - v[i][0], v[(i + 1) % 3][1] - v[i][1], v[(i + 1) % 3][2] - v[i][2]]);
  const apart = (axis) => {
    const along = v.map((p) => dot3(p, axis));
    const reach = half[0] * Math.abs(axis[0]) + half[1] * Math.abs(axis[1]) + half[2] * Math.abs(axis[2]);
    return Math.min(...along) > reach || Math.max(...along) < 0 - reach;
  };
  for (const e of edges) {
    if (apart([0, 0 - e[2], e[1]]) || apart([e[2], 0, 0 - e[0]]) || apart([0 - e[1], e[0], 0])) return false;
  }
  const normal = [edges[0][1] * edges[1][2] - edges[0][2] * edges[1][1], edges[0][2] * edges[1][0] - edges[0][0] * edges[1][2], edges[0][0] * edges[1][1] - edges[0][1] * edges[1][0]];
  return !apart(normal);
}

/** Does any triangle of a part, placed by its matrix and moved by `offset`, reach into the box? */
export function meshMeetsBox(mesh, m, offset, box) {
  const at = (index) => {
    const i = index * 3;
    const x = mesh.positions[i], y = mesh.positions[i + 1], z = mesh.positions[i + 2];
    return [m[0] * x + m[1] * y + m[2] * z + m[3] + offset[0], m[4] * x + m[5] * y + m[6] * z + m[7] + offset[1], m[8] * x + m[9] * y + m[10] * z + m[11] + offset[2]];
  };
  for (let t = 0; t < mesh.indices.length; t += 3) {
    if (triangleMeetsBox(at(mesh.indices[t]), at(mesh.indices[t + 1]), at(mesh.indices[t + 2]), box)) return true;
  }
  return false;
}

/**
 * Is `direction` the axis a fastener is round about, and is its wide end (the head) the leading
 * one? Judged from the placed vertices alone: seen along its own axis a screw, a standoff or a nut
 * is as wide one way as the other, and nothing in it leans. `length` is its extent along the
 * direction. A fastener with no wider end has no head and leads with either.
 * @returns {{ round: boolean, headFirst: boolean, length: number }}
 */
export function fastenerAlong(mesh, m, direction) {
  const count = mesh.positions.length / 3;
  const points = [];
  const centre = [0, 0, 0];
  for (let i = 0; i < mesh.positions.length; i += 3) {
    const p = transformPoint(m, [mesh.positions[i], mesh.positions[i + 1], mesh.positions[i + 2]]);
    points.push(p);
    for (let k = 0; k < 3; k++) centre[k] += p[k] / count;
  }
  const size = Math.hypot(...direction);
  const u = direction.map((c) => c / size);
  // Two directions square to u and to each other.
  const least = [0, 1, 2].reduce((best, k) => (Math.abs(u[k]) < Math.abs(u[best]) ? k : best), 0);
  const seed = [0, 1, 2].map((k) => (k === least ? 1 : 0));
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (v) => v.map((c) => c / Math.hypot(...v));
  const e1 = unit(cross(u, seed));
  const e2 = cross(u, e1);
  let xx = 0, yy = 0, xy = 0, ax = 0, ay = 0, aa = 0;
  let lo = Infinity, hi = -Infinity;
  const rows = points.map((p) => {
    const d = [p[0] - centre[0], p[1] - centre[1], p[2] - centre[2]];
    const along = dot3(d, u);
    const x = dot3(d, e1);
    const y = dot3(d, e2);
    xx += x * x;
    yy += y * y;
    xy += x * y;
    ax += along * x;
    ay += along * y;
    aa += along * along;
    lo = Math.min(lo, along);
    hi = Math.max(hi, along);
    return [along, Math.hypot(x, y)];
  });
  // As wide one way as the other: the two spreads across the direction are alike.
  // Nothing leans: no pull between along and across.
  const mean = (xx + yy) / 2;
  const apart = Math.hypot((xx - yy) / 2, xy);
  const lean = Math.hypot(ax, ay) / Math.sqrt(Math.max(1e-12, aa * (xx + yy)));
  const round = mean > 0 && apart / mean <= 0.2 && lean <= 0.1;
  const middle = (lo + hi) / 2;
  let wideLead = 0, wideTail = 0;
  for (const [along, across] of rows) {
    if (along >= middle) wideLead = Math.max(wideLead, across);
    else wideTail = Math.max(wideTail, across);
  }
  return { round, headFirst: wideTail <= wideLead * 1.15, length: hi - lo };
}

const few = (list, n = 5) => `${list.slice(0, n).join(', ')}${list.length > n ? `, and more (${list.length} in all)` : ''}`;

/**
 * Checks the blow-up data of a bundle.
 *
 * Two moving boxes may overlap at full blow-up in exactly four cases, each counted in the detail:
 *   - the two parts belong to the same rigid unit;
 *   - they travel exactly alike (same axis, same distance) and their boxes already overlapped
 *     when assembled, so they simply keep their arrangement;
 *   - a screw above its own hole: one is a fastener, the other is not, both travel roughly the
 *     same way, and the fastener stops a short way beyond the other part (at most twice its own
 *     longest side plus HOVER_EXTRA_MM). A part's box is bigger than the part, so a screw
 *     hovering over a foot or a board can be inside that box without touching anything.
 *   - a cable passing by (only when `geometries` is given): one of the two is a cable, and none
 *     of its triangles, as drawn at full blow-up, reaches into the other part's box. The box of
 *     a cable that turns corners is mostly air.
 * The base's own box is not part of this check: a standoff may hover inside the tub it stands in.
 *
 * A rigid unit is named by the group its parts are in, or, when the unit is a list of parts that
 * is not a whole group, by the id of its largest part.
 *
 * A fastener may name a host: the part it rides with. The host is another part, one that moves,
 * whose assembled box meets the fastener's (within HOST_TOUCH_MM), and the fastener never leaves
 * later than it. The fastener's own travel less the host's is the
 * move that takes it clear of its hole: no more than a hover (twice its longest side plus
 * HOVER_EXTRA_MM) and, when `geometries` is given, at least its own length, along the axis the
 * fastener is round about, head first. Only fasteners carry the key at all.
 *
 * @param {object} file  parts.json
 * @param {Map<string, { positions: Float32Array, indices: Uint32Array }> | null} [geometries]  decoded model.glb, by geometry key
 * @returns {{ ok: boolean, label: string, detail: string }[]}
 */
export function explodeChecks(file, geometries = null) {
  const results = [];
  const check = (ok, label, detail = '') => results.push({ ok: Boolean(ok), label, detail: String(detail) });
  const { parts, groups } = file;

  const without = parts.filter((part) => !part.explode).map((part) => part.id);
  check(without.length === 0 && parts.length > 0, 'every part has blow-up data (explode)', without.length ? `missing on ${few(without)}` : `${parts.length} parts`);
  const known = parts.filter((part) => part.explode);
  if (known.length === 0) return results;

  const groupIds = new Set((groups ?? []).map((group) => group.id));
  const parentOf = new Map((groups ?? []).map((group) => [group.id, group.parent]));
  const isAncestor = (groupId, part) => {
    for (let id = part.parent; id !== null && id !== undefined; id = parentOf.get(id)) if (id === groupId) return true;
    return false;
  };
  const wellFormed = ({ axis, layer, dist, unit, source }) =>
    Array.isArray(axis) && axis.length === 3 && axis.every(Number.isFinite) && Math.abs(Math.hypot(...axis) - 1) <= 1e-5 &&
    Number.isInteger(layer) && layer >= 0 && Number.isFinite(dist) && dist >= 0 &&
    (unit === null || typeof unit === 'string') && (source === 'auto' || source === 'author');
  const hostFormed = ({ host }) => host === undefined || host === null || typeof host === 'string';
  const malformed = known.filter((part) => !wellFormed(part.explode) || !hostFormed(part.explode)).map((part) => part.id);
  check(malformed.length === 0, 'every axis is a unit vector, every layer a whole number from 0, every distance 0 or more', malformed.length ? few(malformed) : `layers 0 to ${Math.max(...known.map((part) => part.explode.layer))}`);
  if (malformed.length) return results;

  const base = known.filter((part) => part.explode.layer === 0);
  const baseMoves = base.filter((part) => part.explode.dist !== 0).map((part) => part.id);
  const still = known.filter((part) => part.explode.layer > 0 && !(part.explode.dist > 0)).map((part) => part.id);
  check(
    base.length >= 1 && baseMoves.length === 0 && still.length === 0,
    'there is a base (layer 0) that does not move, and every other part does',
    base.length === 0 ? 'no part has layer 0' : `base: ${few(base.map((part) => part.id))}${baseMoves.length ? `; base parts that move: ${few(baseMoves)}` : ''}${still.length ? `; parts that stay put: ${few(still)}` : ''}`,
  );

  const units = new Map();
  for (const part of known) {
    if (part.explode.unit === null) continue;
    if (!units.has(part.explode.unit)) units.set(part.explode.unit, []);
    units.get(part.explode.unit).push(part);
  }
  const unitProblems = [];
  for (const [unit, members] of units) {
    if (groupIds.has(unit)) {
      if (!members.every((part) => isAncestor(unit, part))) unitProblems.push(`${unit} holds a part from outside the group`);
    } else {
      const named = members.find((part) => part.id === unit);
      if (!named) unitProblems.push(`${unit} is neither a group nor one of the unit's own parts`);
      else if (members.some((part) => diagonalOf(part.bbox) > diagonalOf(named.bbox) + 1e-6)) unitProblems.push(`${unit} is not the largest part of its unit`);
    }
    if (members.length < 2) unitProblems.push(`${unit} has a single part`);
    const first = members[0].explode;
    if (!members.every(({ explode: e }) => sameAxis(e.axis, first.axis) && e.layer === first.layer && e.dist === first.dist)) unitProblems.push(`${unit}: its parts do not share axis, layer and distance`);
  }
  check(
    unitProblems.length === 0,
    'every part of a rigid unit shares one axis, layer and distance, and the unit is a group those parts are in or its own largest part',
    unitProblems.length ? few(unitProblems, 3) : `${units.size} units, ${[...units.values()].reduce((sum, members) => sum + members.length, 0)} parts in them`,
  );

  // Fasteners and their hosts.
  const partById = new Map(known.map((part) => [part.id, part]));
  const hostProblems = [];
  const hosts = new Set();
  let hosted = 0;
  let judgedByShape = 0;
  for (const part of known) {
    const { host } = part.explode;
    if (host === undefined) continue;
    if (part.class !== 'fastener') {
      hostProblems.push(`${part.id} carries a host but is not a fastener`);
      continue;
    }
    if (host === null) continue;
    hosted += 1;
    hosts.add(host);
    const other = partById.get(host);
    if (host === part.id) hostProblems.push(`${part.id} names itself as its host`);
    else if (!other) hostProblems.push(`${part.id} names a host that is not a part of this model: ${host}`);
    else if (other.explode.layer === 0) hostProblems.push(`${part.id} names a part of the base as its host; the base does not move, so there is nothing to ride with`);
    else if (part.explode.unit !== null) hostProblems.push(`${part.id} is part of a rigid unit and names a host as well`);
    // Assembled, a fastener sits in a hole of the part it holds down: the two boxes meet.
    else if (!overlap(grown(part.bbox, HOST_TOUCH_MM), other.bbox)) hostProblems.push(`${part.id} does not touch its host ${host}: assembled, their boxes are apart`);
    else if (part.explode.layer > other.explode.layer) hostProblems.push(`${part.id} (layer ${part.explode.layer}) leaves later than its host ${host} (layer ${other.explode.layer})`);
    else {
      const clear = part.explode.axis.map((c, k) => c * part.explode.dist - other.explode.axis[k] * other.explode.dist);
      const far = Math.hypot(...clear);
      const longest = Math.max(...part.bbox[1].map((max, k) => max - part.bbox[0][k]));
      const mesh = geometries?.get(part.g);
      const shape = mesh && far > 0.5 ? fastenerAlong(mesh, part.m, clear) : null;
      if (shape) judgedByShape += 1;
      if (!(far > 0.5)) hostProblems.push(`${part.id} ends where its host ${host} takes it, not clear of its hole`);
      else if (far > 2 * longest + HOVER_EXTRA_MM) hostProblems.push(`${part.id} ends ${far.toFixed(1)} mm from its hole in ${host}, more than a hover`);
      else if (shape && !shape.round) hostProblems.push(`${part.id}: its travel less its host's is not along its own axis`);
      else if (shape && !shape.headFirst) hostProblems.push(`${part.id} comes out of its hole in ${host} tail first`);
      else if (shape && far < shape.length - BLOWN_BOX_TOLERANCE_MM) hostProblems.push(`${part.id} comes only ${far.toFixed(1)} mm out of its hole in ${host}, less than its own length of ${shape.length.toFixed(1)} mm`);
    }
  }
  const fasteners = known.filter((part) => part.class === 'fastener');
  check(
    hostProblems.length === 0,
    'a fastener with a host rides with a moving part that is not itself and never leaves later than it; its own travel less the host\'s takes it clear of its hole (along its own axis, head first, by its own length and a hover)',
    hostProblems.length ? few(hostProblems, 3) : `${hosted} of ${fasteners.length} fasteners have a host, ${hosts.size} different hosts${geometries ? `, ${judgedByShape} judged by their shape` : ''}`,
  );

  // Full blow-up.
  const moving = known
    .filter((part) => part.explode.layer > 0)
    .map((part) => ({ part, e: part.explode, box: moved(part.bbox, part.explode.axis, part.explode.dist), fastener: part.class === 'fastener' }));
  const clashes = [];
  const allowed = { unit: 0, together: 0, hover: 0, cable: 0 };
  /** Is `cable` a cable none of whose triangles reaches into the blown-up box of `other`? */
  const passesBy = (cable, other) => {
    const mesh = cable.part.class === 'cable' ? geometries?.get(cable.part.g) : undefined;
    if (!mesh) return false;
    const box = [other.box[0].map((v) => v + BLOWN_BOX_TOLERANCE_MM), other.box[1].map((v) => v - BLOWN_BOX_TOLERANCE_MM)];
    return !meshMeetsBox(mesh, cable.part.m, cable.e.axis.map((c) => c * cable.e.dist), box);
  };
  const hovering = (screw, other) => {
    const along = dot3(screw.e.axis, other.e.axis);
    const lead = screw.e.dist * along - other.e.dist;
    const longest = Math.max(...screw.part.bbox[1].map((max, k) => max - screw.part.bbox[0][k]));
    return along > 0.5 && lead > 0 && lead <= 2 * longest + HOVER_EXTRA_MM;
  };
  for (let i = 0; i < moving.length; i++) {
    for (let j = i + 1; j < moving.length; j++) {
      const a = moving[i];
      const b = moving[j];
      if (!overlap(a.box, b.box)) continue;
      if (a.e.unit !== null && a.e.unit === b.e.unit) allowed.unit += 1;
      else if (sameAxis(a.e.axis, b.e.axis) && Math.abs(a.e.dist - b.e.dist) <= 1e-6 && overlap(a.part.bbox, b.part.bbox)) allowed.together += 1;
      else if (a.fastener !== b.fastener && (a.fastener ? hovering(a, b) : hovering(b, a))) allowed.hover += 1;
      else if (passesBy(a, b) || passesBy(b, a)) allowed.cable += 1;
      else clashes.push(`${a.part.id} and ${b.part.id}`);
    }
  }
  check(
    clashes.length === 0,
    'at full blow-up no two moving boxes overlap (allowed: parts of one unit, parts that travel exactly alike and already overlapped, a screw hovering above its own hole, a cable whose shape stays out of the other box)',
    clashes.length ? few(clashes, 4) : `${moving.length} moving parts; allowed overlaps: ${allowed.unit} inside units, ${allowed.together} travelling alike, ${allowed.hover} screws above their holes${geometries ? `, ${allowed.cable} cables passing by` : ''}`,
  );

  // Parts that leave along the same CAD axis, one over the other, stack in layer order.
  const outOfOrder = [];
  let stacked = 0;
  for (const outer of moving) {
    for (const inner of moving) {
      // `outer` left earlier, so it must end further out than `inner`.
      if (outer.e.layer >= inner.e.layer || outer.fastener || inner.fastener || !sameAxis(outer.e.axis, inner.e.axis)) continue;
      const k = outer.e.axis.findIndex((c) => Math.abs(c) === 1);
      if (k < 0) continue;
      const a = outer.part.bbox;
      const b = inner.part.bbox;
      if (![0, 1, 2].every((axis) => axis === k || (a[0][axis] < b[1][axis] - BLOWN_BOX_TOLERANCE_MM && b[0][axis] < a[1][axis] - BLOWN_BOX_TOLERANCE_MM))) continue;
      stacked += 1;
      const beyond = outer.e.axis[k] > 0 ? outer.box[0][k] >= inner.box[1][k] - BLOWN_BOX_TOLERANCE_MM : outer.box[1][k] <= inner.box[0][k] + BLOWN_BOX_TOLERANCE_MM;
      if (!beyond) outOfOrder.push(`${outer.part.id} (layer ${outer.e.layer}) is not beyond ${inner.part.id} (layer ${inner.e.layer})`);
    }
  }
  check(outOfOrder.length === 0, 'parts that leave along the same axis, one over the other, stack in layer order: the first off ends furthest out', outOfOrder.length ? few(outOfOrder, 3) : `${stacked} pairs`);

  let blown = file.bbox;
  for (const { box } of moving) blown = unionBox(blown, box);
  const ratios = [0, 1, 2].map((k) => {
    const size = file.bbox[1][k] - file.bbox[0][k];
    return size > 0 ? (blown[1][k] - blown[0][k]) / size : 1;
  });
  const sizes = [0, 1, 2].map((k) => file.bbox[1][k] - file.bbox[0][k]);
  const longest = Math.max(...sizes);
  const within = [0, 1, 2].every((k) => blown[1][k] - blown[0][k] <= Math.max(BLOWN_SIZE_LIMIT * sizes[k], BLOWN_WHOLE_LIMIT * longest) + 1e-6);
  check(
    within,
    `blown apart, the model stays within ${BLOWN_SIZE_LIMIT} times its own assembled size along every axis, or ${BLOWN_WHOLE_LIMIT} times its longest side, whichever is more`,
    `x ${ratios[0].toFixed(2)}, y ${ratios[1].toFixed(2)}, z ${ratios[2].toFixed(2)} times; longest side ${Math.round(longest)} mm; blown-up box ${JSON.stringify(blown.map((corner) => corner.map((v) => Math.round(v * 10) / 10)))}`,
  );
  return results;
}
