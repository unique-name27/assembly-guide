// Explode analysis: decides, for every part, which way it leaves the assembly, in which order,
// and how far it travels when the model is blown apart (ExplodeEntry in src/schema/parts.ts).
//
// THE HINTS FILE. Two things cannot always be worked out from the shapes alone, so the person
// converting may state them in a small JSON file (convert.mjs --hints <file>, or a file named
// <step file stem>.hints.json beside the STEP file, which is picked up by itself):
//
//   {
//     "base":  ["<part id or group id>", ...],
//     "units": ["<group id>", ["<part id>", "<part id>", ...], ...]
//   }
//
//   base   the parts that stay put while everything else is taken off them: a chassis made of a
//          floor and separate walls, say. A group id stands for every part inside that group.
//   units  sets of parts that move as one piece: a whole group (give its id), or a list of parts
//          (a board with the sockets soldered to it). The unit's key in parts.json is the group
//          id for a whole group, else the id of the largest part in the list.
//   Both keys are optional. Ids are the ones in parts.json. An id that matches nothing, a part
//   named twice, or a unit of fewer than two parts is reported as a failure, never ignored.
//   Whatever is declared carries source 'author' in parts.json; everything else is 'auto'.
//
// How it works, in the order the code runs:
//
// 1. BODIES. A body is what moves as one piece: a single part, or a RIGID UNIT. Declared units
//    come first. Then the automatic rule: a sub-assembly group whose contents (same shapes in the
//    same arrangement) are placed two or more times, like eight identical GPU modules, is a unit.
//    Where such groups nest, the outermost one is the unit. A repeated group holding a part that
//    was declared (in the base or in a unit) is not a unit: the declaration says it comes apart
//    at least that far. A group that is placed only once and not declared (drive bay, fan wall,
//    power group) is organisational and comes apart; the whole machine is never a unit.
//
// 2. BASE. The parts everything else sits in or on. Declared in the hints file, or else ONE part
//    chosen by this rule: the part with the most other parts directly above it (a line straight
//    down from the middle of the other part lands on it), the larger one on a tie. A tub has its
//    floor under everything; a lid of the same size has not. A fastener, a cable or a rigid unit
//    is never chosen. The base is layer 0 and never moves. The report names the chosen part, so
//    a wrong pick is seen and can be put right in the hints file.
//
// 3. WHAT IS IN THE WAY. For every body and each of the six CAD directions, rays are cast from
//    points sampled on the body's own triangles against the triangles of every other body
//    (three-mesh-bvh). A box test is not enough: a concave tub's box contains everything in it.
//    Body X is in the way of body B along d when a ray from B along d enters X, or a ray from X
//    against d enters B (the second catches a small post under a large plate). Only hits that
//    ENTER a solid count; sample points sit 0.05 mm inside their own surface. Together that
//    makes touching faces and slightly overlapping CAD (press fits, modelled threads) behave.
//    The base closes a direction for good, with one allowance: if the body gets clear of the
//    base after a sideways shift of about 1% of the assembly's size, AND the body can really
//    make that shift (no ray from it along the shift enters another part or the base within the
//    shift distance, and none from a neighbour enters it; screws and cables do not count, they
//    come off first), the base was only a lip (a folded edge, a hook) that a person slides the
//    part past, and the direction stays open.
//    CABLES are flexible. A cable is never a reason for another part to wait a whole layer, but
//    a part does not leave before a cable that lies in its path: the cable leaves in the same
//    layer or earlier. Where a cable and a part are in each other's way (a cable plugged into
//    the edge of a board it also runs under), the cable does not wait for that part.
//
// 4. DIRECTION. A fastener leaves along its own axis of symmetry, head first (no head: whichever
//    way is open). A cable is lifted straight up: it is flexible, so a straight-line test says
//    nothing about it. Every other body takes the cheapest open direction, where the cost is
//    the way out of the assembly's box, counted as half as far when it is up, as three quarters
//    when it pulls the part straight off a face it is seated against, and as half as much again
//    for every layer the body would have to wait for that direction to open (so a front panel
//    waits for its handles rather than sliding up, and a power supply goes out of the back
//    rather than waiting for everything above it). A sideways way out that crosses more than
//    about a third of the machine, and more than the part's own length, is not considered.
//
// 5. LAYERS. Peel: everything whose direction is open leaves as layer 1, then layer 2, and so
//    on. Anything a fastener touches waits for that fastener unless it is what stops the
//    fastener getting out, so screws come off before the thing they hold down. When nothing can
//    leave because parts wait for each other in a ring, a cable goes first; failing that, ONE
//    member of the ring is forced out (the one with the least still in its way), which frees
//    the rest. Parts that merely sit under the ring are not touched. A forced part, and a part
//    the base boxes in whichever way it goes, is lifted straight up (a fastener: along its own
//    axis) and reported in the check EXPLODE_FALLBACK. A forced screw that does not reach the base
//    sits on the inside of a part that comes off (fans under a cover): it and what it holds are
//    suggested as a unit for the hints file (suggestUnits, check EXPLODE_UNITS_SUGGESTED).
//
// 6. DISTANCE. Bodies are set down from the innermost layer outwards. Each goes to the first
//    place along its direction where its box is clear of the base's box and of everything set
//    down before it, and beyond anything it had to wait for on the same axis, so parts on one
//    axis stack in layer order. Identical neighbours (same shape, direction and layer) travel
//    the same distance and keep their pattern. A fastener hovers a short way off the part it
//    fastens (its own length plus a quarter of a gap beyond it) and may sit inside that part's
//    box: a screw above its own hole. A fastener set at an angle to the way its part leaves
//    ends above its own hole in the moved part: its stored axis is the straight line to that
//    spot (the part's move plus the hover along the fastener's own axis), not the fastener's own
//    axis. A fastener that only fastens the base hovers over its hole in the base, inside the
//    base's box. A cable is measured by the boxes of its pieces (cells of EXPLODE.cableCell
//    millimetres), not by one box around all of it, which for a bent cable is mostly air; it
//    ends beyond the parts it really lies over or under (by ray) that leave later, and beyond
//    the parts it lies OVER that leave with it.
//    A cable that leaves in the same layer as a part lying over it (a cable that runs under the
//    board it is plugged into) RIDES with that part: the two are set down together and travel
//    exactly the same distance, so the cable never rises through the part and stays plugged in.
//    A COVER (a thin part, not a circuit board, that leaves along up and roofs over most of the model, like a lid)
//    gets extra air below it: tan(EXPLODE.coverView) times the shorter side of its outline, so
//    that someone looking down at that angle from beside the model sees under it all the way
//    across. That air is cut back in steps (EXPLODE.coverAirScales), down to the plain gap,
//    before the gap itself is made smaller.
//    The gap between stacked boxes is 1.5% of the assembly's corner-to-corner size times the
//    largest factor in EXPLODE.gapScales that keeps the blown-up model, along every axis, within
//    the LARGER of three times that axis's own assembled size and EXPLODE.wholeAim times the
//    model's longest side. (Three times its own size alone starves a flat machine: its thin
//    axis is the one everything is stacked along.)
//
// 7. FASTENER HOST. A fastener that travels with the part it holds down (the part whose hole it
//    sits in, the first of them to come away) names that part as its host. Its own travel is
//    then the host's travel plus a move along the fastener's own axis, head first, of its own
//    length plus the hover, so a viewer can first lift it clear of its hole and then let it ride
//    with the host. A fastener whose part leaves another way (a screw from above in a cage that
//    is pulled out forwards), or that only fastens the base, has no host: it hovers over its hole.
//
// The whole analysis works to a time budget (maxSeconds; EXPLODE.maxSeconds when not given). It
// is checked inside the ray loops; on overrun the analysis throws an error with the code
// 'EXPLODE_TIMEOUT', and the packer then leaves every part in place and says so in the report.
//
// Known limits:
//  - Two thin bars that cross without either having a corner in the other's path can be missed
//    (edge against edge), and a cable is never tested for snagging.
//  - Every part has ONE stored line. A fastener set at an angle stores a line between its own
//    axis and its part's direction; moved along that line in one go, its shank clips the edge of
//    its hole for the first few millimetres. Moved in two stages by way of its host (first along
//    its own axis, then with the host) it does not.
//  - A cable that lies over one part and under another that leave in its own layer with
//    different travels rides with the one above it; the one below may then pass through it.
//  - A cover is judged by its box: a lid with deep side walls is not thin and gets no extra air.
//    A circuit board (class pcb) is never taken for a cover, however large and flat.
//  - A cable that runs under a board AND plugs into it rides with the board only when the two
//    leave in the same layer. When the board is screwed down it waits a layer for its screws, the
//    cable does not wait for it, and the cable goes up through the board (knownLimits.test.mjs).
//  - A part whose sideways way out is judged with fasteners left out (screws come off first) can
//    leave before a screw that is still in its path, when that screw could not get out past the
//    part itself: the spike's mirrored bracket and screw-3 (knownLimits.test.mjs).
//  - The sideways shift past a lip is judged with every other part still in place.
//  - A part made of several bodies with mixed windings (one of them inside-out) is judged by the
//    sign of its summed volume (meshcheck.mjs solidSide). The whole part gets one outside, so a
//    body wound the other way is seen from the wrong side: a ray leaving it counts as entering it.
//  - A screw whose modelled shank overlaps two stacked parts at once makes the upper one look in
//    its way: a ray from the shank inside the lower part enters the upper part. One of them is then
//    forced out. A real part has a clearance hole there; declaring the set under "units" helps.
//  - Time grows with the number of sample points times the number of parts whose box a ray
//    passes; a file with thousands of parts will want a grid over the part boxes first.
//
// Everything here is deterministic: same parts in, same numbers out.

import { BackSide, BufferAttribute, BufferGeometry, DoubleSide, FrontSide, Ray } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { boxDiagonal, emptyBox, round, unionBox } from './matrix.mjs';
import { solidSide } from './meshcheck.mjs';

/** The six CAD directions, in a fixed order. AXES[i ^ 1] is the opposite of AXES[i]. */
export const AXES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

export const EXPLODE = {
  /** Sample points sit this far inside their own surface, millimetres. */
  inset: 0.05,
  /** A fastener closer than this to a part touches it, millimetres. */
  touch: 0.3,
  /** Going up counts as this share of the real way out. */
  upBias: 0.5,
  /** So does pulling straight off a face the part is seated against (sideways and down only). */
  seatBias: 0.75,
  /** Seated: another part's face within this distance behind the part, millimetres. */
  seatReach: 0.02,
  /**
   * The base closes a direction unless the body gets clear of it after a sideways shift of at most
   * this share of the assembly's corner-to-corner size: a lip the part is tilted or slid past.
   */
  nudgeShare: 0.0125,
  /** A sideways way out may be this many times the part's own length, or this share of the assembly's size, whichever is more. */
  ownLengths: 1.25,
  sidewaysShare: 0.35,
  /** Each extra layer of waiting makes a direction count as this much further. */
  waitCost: 0.5,
  /** Space left between stacked parts, as a share of the assembly's corner-to-corner size. */
  gapShare: 0.015,
  /** Tried in turn, widest first, until the blown-up model fits the size aim: a flat model gets room to breathe, a tall stack stays compact. */
  gapScales: [4, 3, 2, 1.5, 1, 0.75, 0.55, 0.4],
  /** A moving part travels at least this many gaps. */
  minTravelGaps: 2,
  /** A fastener hovers its own length plus this share of a gap. */
  hoverGapShare: 0.25,
  /** Aim: blown apart, each axis stays within this many times its own assembled size ... */
  sizeAim: 3,
  /** ... or within this many times the model's longest side, whichever is more. (1.25 until a lid was given air below it.) */
  wholeAim: 1.3,
  /** A cable is measured piece by piece: the boxes of its triangles, cut into cells of this size, millimetres. */
  cableCell: 8,
  /** A cover leaves along up, its outline takes up at least this share of the model's outline seen from above ... */
  coverShare: 0.6,
  /** ... and it is thin: no taller than this share of the shorter side of its own outline. */
  coverThin: 0.25,
  /** The air below a cover lets someone looking down at this angle (degrees above the horizon) see under it right across its shorter side. */
  coverView: 40,
  /** Shares of that air, tried in turn, widest first, before the gap between the other parts is made smaller. 0: no more than the gap. */
  coverAirScales: [1, 0.85, 0.7, 0.5, 0],
  /** What a boxed-in screw holds (suggestUnits): at least this many points tried along the middle of its axis, ... */
  holdPoints: 8,
  /** ... and no further apart than this, millimetres (a sheet-metal flange is often 1 mm thick), ... */
  holdStep: 0.25,
  /** ... over this share of its length, ... */
  holdSpan: 0.8,
  /** ... and how far past half its widest cross size a ray from the axis looks for the part, millimetres. */
  holdReach: 1,
  /** Time budget of one analysis when none is given, seconds. */
  maxSeconds: 600,
  /** Sample points per shape are thinned out above this number. */
  maxSamples: 30000,
};

const EPS = 0.01; // boxes closer than this are touching, not overlapping (boxes are rounded to 0.001 mm)

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const scaled = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const length = (a) => Math.hypot(a[0], a[1], a[2]);

/** Unit vector with tiny components cleared and 6 decimals, so a part placed square gets an exact CAD axis. */
export function cleanAxis(v) {
  const len = length(v) || 1;
  let out = v.map((c) => (Math.abs(c / len) < 1e-6 ? 0 : c / len));
  const again = length(out) || 1;
  out = out.map((c) => round(c / again, 6));
  return out;
}

const axisIndex = (v) => AXES.findIndex((a) => a[0] === v[0] && a[1] === v[1] && a[2] === v[2]);
const upVector = (up) => (up === '+Y' ? [0, 1, 0] : [0, 0, 1]);

export function boxesOverlap(a, b, eps = EPS) {
  for (let k = 0; k < 3; k++) if (a[0][k] >= b[1][k] - eps || b[0][k] >= a[1][k] - eps) return false;
  return true;
}

export function shiftBox(box, axis, dist) {
  return [box[0].map((v, k) => v + axis[k] * dist), box[1].map((v, k) => v + axis[k] * dist)];
}

/** Distance along `axis` after which `box` has left `outer` on one side (how far "out" is). */
export function exitDistance(box, outer, axis) {
  let best = Infinity;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(axis[k]) < 1e-9) continue;
    const t = axis[k] > 0 ? (outer[1][k] - box[0][k]) / axis[k] : (box[1][k] - outer[0][k]) / -axis[k];
    best = Math.min(best, t);
  }
  return Math.max(0, best);
}

// ---------------------------------------------------------------- rigid units

/** Inverse of a rigid placement (rotation and move, no scaling). */
function invertRigid(m) {
  const tx = m[3], ty = m[7], tz = m[11];
  return [
    m[0], m[4], m[8], -(m[0] * tx + m[4] * ty + m[8] * tz),
    m[1], m[5], m[9], -(m[1] * tx + m[5] * ty + m[9] * tz),
    m[2], m[6], m[10], -(m[2] * tx + m[6] * ty + m[10] * tz),
  ];
}

function multiply(a, b) {
  const out = new Array(12);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) out[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0);
  }
  return out;
}

/**
 * Which parts move together as a rigid unit. A group is a unit when the same contents (the same
 * geometry keys, placed the same way relative to each other) appear under two or more groups;
 * the outermost such group wins, and a group holding every part never counts.
 * @param {{ id: string, parent: string | null, g: string, m: number[] }[]} parts  in tree order
 * @param {{ id: string, parent: string | null }[]} groups
 * @returns {Map<string, string>} part id -> id of the unit group (parts that move alone are absent)
 */
export function rigidUnits(parts, groups) {
  const groupById = new Map(groups.map((group) => [group.id, group]));
  const inside = new Map(groups.map((group) => [group.id, []]));
  for (const part of parts) {
    for (let id = part.parent; id !== null && id !== undefined && groupById.has(id); id = groupById.get(id).parent) inside.get(id).push(part);
  }
  const signatureOf = new Map();
  const uses = new Map();
  for (const group of groups) {
    const members = inside.get(group.id);
    if (members.length < 2 || members.length === parts.length) continue;
    const back = invertRigid(members[0].m);
    const signature = members.map((part) => `${part.g}:${multiply(back, part.m).map((v) => round(v, 3)).join(',')}`).join('|');
    signatureOf.set(group.id, signature);
    uses.set(signature, (uses.get(signature) ?? 0) + 1);
  }
  const isUnit = (id) => signatureOf.has(id) && uses.get(signatureOf.get(id)) >= 2;
  const unitOf = new Map();
  for (const part of parts) {
    let unit = null;
    for (let id = part.parent; id !== null && id !== undefined && groupById.has(id); id = groupById.get(id).parent) if (isUnit(id)) unit = id;
    if (unit !== null) unitOf.set(part.id, unit);
  }
  return unitOf;
}

/**
 * Works out what a hints file says about these parts (the format is at the top of this file).
 * @param {{ id: string, parent: string | null, bbox: number[][] }[]} parts
 * @param {{ id: string, parent: string | null }[]} groups
 * @param {{ base?: string[], units?: (string | string[])[] } | null | undefined} hints
 * @returns {{ baseIds: Set<string>, unitOf: Map<string, string>, units: number, unknownIds: string[], problems: string[] }}
 *   baseIds: the parts of the declared base. unitOf: part id -> key of its declared unit (the
 *   group id for a whole group, else the id of the largest listed part). unknownIds: ids in the
 *   hints that are neither a part nor a group. problems: everything else that is wrong, in plain words.
 */
export function resolveHints(parts, groups, hints) {
  const out = { baseIds: new Set(), unitOf: new Map(), units: 0, unknownIds: [], problems: [] };
  if (!hints) return out;
  const partById = new Map(parts.map((part) => [part.id, part]));
  const groupById = new Map(groups.map((group) => [group.id, group]));
  const inside = (groupId) =>
    parts.filter((part) => {
      for (let id = part.parent; id !== null && id !== undefined && groupById.has(id); id = groupById.get(id).parent) if (id === groupId) return true;
      return false;
    });
  const expand = (id) => (partById.has(id) ? [partById.get(id)] : groupById.has(id) ? inside(id) : null);
  const usedIn = new Map(); // part id -> where the hints name it

  for (const id of hints.base ?? []) {
    const found = expand(id);
    if (!found) {
      out.unknownIds.push(id);
      continue;
    }
    if (found.length === 0) out.problems.push(`The group "${id}" is named as the base, but it has no parts in it.`);
    for (const part of found) {
      out.baseIds.add(part.id);
      usedIn.set(part.id, 'the base');
    }
  }
  if (out.baseIds.size === parts.length && parts.length > 1) out.problems.push('The base named in the hints holds every part of the model, so there is nothing left to take off it.');

  (hints.units ?? []).forEach((entry, n) => {
    const where = `unit ${n + 1}`;
    const members = new Set();
    let complete = true;
    for (const id of Array.isArray(entry) ? entry : [entry]) {
      const found = expand(id);
      if (!found) {
        out.unknownIds.push(id);
        complete = false;
        continue;
      }
      for (const part of found) members.add(part);
    }
    if (!complete) return;
    const list = [...members];
    if (list.length < 2) {
      out.problems.push(`Unit ${n + 1} in the hints holds ${list.length === 1 ? 'a single part' : 'no parts'} (${JSON.stringify(entry)}), so there is nothing to move as one piece. Name a group, or list two or more parts.`);
      return;
    }
    if (list.length === parts.length) {
      out.problems.push(`Unit ${n + 1} in the hints holds every part of the model, so nothing could be taken apart.`);
      return;
    }
    const twice = list.filter((part) => usedIn.has(part.id));
    if (twice.length) {
      out.problems.push(`The part "${twice[0].id}" is named in ${usedIn.get(twice[0].id)} and again in ${where} of the hints. A part can be in one place only.`);
      return;
    }
    let key = Array.isArray(entry) ? null : entry;
    if (key === null) {
      let largest = list[0];
      for (const part of list) if (boxDiagonal(part.bbox) > boxDiagonal(largest.bbox) + 1e-9) largest = part;
      key = largest.id;
    }
    for (const part of list) {
      out.unitOf.set(part.id, key);
      usedIn.set(part.id, where);
    }
    out.units += 1;
  });
  return out;
}

// ---------------------------------------------------------------- shapes

/**
 * Points on a shape's surface to cast rays from, each moved `inset` millimetres into the solid.
 * Small triangles give their centre; larger ones also give a point near each corner and the
 * centres of an even subdivision, so a long flat face is covered. Flat xyz array, shape's own frame.
 */
export function surfaceSamples({ positions, indices }, inset = EXPLODE.inset, maxSamples = EXPLODE.maxSamples) {
  const out = [];
  const at = (i) => [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
  for (let t = 0; t < indices.length; t += 3) {
    const a = at(indices[t]);
    const b = at(indices[t + 1]);
    const c = at(indices[t + 2]);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const twiceArea = length(n);
    if (!(twiceArea > 1e-9)) continue;
    const back = scaled(n, -inset / twiceArea);
    const point = (wa, wb, wc) => out.push(a[0] * wa + b[0] * wb + c[0] * wc + back[0], a[1] * wa + b[1] * wb + c[1] * wc + back[1], a[2] * wa + b[2] * wb + c[2] * wc + back[2]);
    const longest = Math.max(length(u), length(v), Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]));
    if (longest < 1.5) {
      point(1 / 3, 1 / 3, 1 / 3);
      continue;
    }
    point(0.92, 0.04, 0.04);
    point(0.04, 0.92, 0.04);
    point(0.04, 0.04, 0.92);
    const cuts = longest < 12 ? 1 : longest < 60 ? 2 : 4;
    for (let i = 0; i < cuts; i++) {
      for (let j = 0; i + j < cuts; j++) {
        point((i + 1 / 3) / cuts, (j + 1 / 3) / cuts, 1 - (i + j + 2 / 3) / cuts);
        if (i + j < cuts - 1) point((i + 2 / 3) / cuts, (j + 2 / 3) / cuts, 1 - (i + j + 4 / 3) / cuts);
      }
    }
  }
  const count = out.length / 3;
  if (count <= maxSamples) return new Float64Array(out);
  const stride = Math.ceil(count / maxSamples);
  const thinned = [];
  for (let i = 0; i < count; i += stride) thinned.push(out[i * 3], out[i * 3 + 1], out[i * 3 + 2]);
  return new Float64Array(thinned);
}

/** Eigenvalues and eigenvectors of a symmetric 3x3 matrix (Jacobi rotations). */
function eigenSymmetric(matrix) {
  const a = matrix.map((row) => row.slice());
  const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const size = Math.max(1e-30, Math.abs(a[0][0]) + Math.abs(a[1][1]) + Math.abs(a[2][2]));
  for (let sweep = 0; sweep < 50; sweep++) {
    if (Math.abs(a[0][1]) + Math.abs(a[0][2]) + Math.abs(a[1][2]) < 1e-13 * size) break;
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      if (Math.abs(a[p][q]) < 1e-15 * size) continue;
      const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1);
      const s = t * c;
      for (let k = 0; k < 3; k++) {
        const akp = a[k][p];
        const akq = a[k][q];
        a[k][p] = c * akp - s * akq;
        a[k][q] = s * akp + c * akq;
      }
      for (let k = 0; k < 3; k++) {
        const apk = a[p][k];
        const aqk = a[q][k];
        a[p][k] = c * apk - s * aqk;
        a[q][k] = s * apk + c * aqk;
      }
      for (let k = 0; k < 3; k++) {
        const vkp = v[k][p];
        const vkq = v[k][q];
        v[k][p] = c * vkp - s * vkq;
        v[k][q] = s * vkp + c * vkq;
      }
    }
  }
  return [0, 1, 2].map((i) => ({ value: a[i][i], vector: [v[0][i], v[1][i], v[2][i]] })).sort((x, y) => x.value - y.value);
}

/**
 * A fastener's own axis, in its shape's frame: the axis of symmetry of its surface (a screw, a
 * standoff, a nut and a washer are all the same seen from any side around that axis), found as
 * the odd one out of the three principal directions of the surface. `head` says which end is the
 * head: +1 when the end along +axis is clearly wider, -1 for the other end, 0 when the two ends
 * are alike (standoff, nut, stud). `length` is the extent along the axis.
 * @returns {{ axis: number[], head: -1 | 0 | 1, length: number }}
 */
export function fastenerAxis({ positions, indices }) {
  let area = 0;
  const mean = [0, 0, 0];
  const second = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let t = 0; t < indices.length; t += 3) {
    const p = [0, 1, 2].map((k) => [positions[indices[t + k] * 3], positions[indices[t + k] * 3 + 1], positions[indices[t + k] * 3 + 2]]);
    const u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]];
    const v = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
    const tri = length([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]) / 2;
    if (!(tri > 0)) continue;
    const sum = [p[0][0] + p[1][0] + p[2][0], p[0][1] + p[1][1] + p[2][1], p[0][2] + p[1][2] + p[2][2]];
    area += tri;
    for (let i = 0; i < 3; i++) {
      mean[i] += (tri * sum[i]) / 3;
      // Exact second moment of a triangle: area / 12 * (s sT + a aT + b bT + c cT).
      for (let j = 0; j < 3; j++) second[i][j] += (tri / 12) * (sum[i] * sum[j] + p[0][i] * p[0][j] + p[1][i] * p[1][j] + p[2][i] * p[2][j]);
    }
  }
  if (!(area > 0)) return { axis: [0, 0, 1], head: 0, length: 0, width: 0 };
  for (let i = 0; i < 3; i++) mean[i] /= area;
  const spread = second.map((row, i) => row.map((value, j) => value / area - mean[i] * mean[j]));
  const [low, mid, high] = eigenSymmetric(spread);
  let axis = cleanAxis(high.value - mid.value >= mid.value - low.value ? high.vector : low.vector);
  // An eigenvector has no sign of its own: point it along the positive side of its largest component.
  const largest = axis.reduce((best, c, k) => (Math.abs(c) > Math.abs(axis[best]) + 1e-9 ? k : best), 0);
  if (axis[largest] < 0) axis = axis.map((c) => 0 - c);

  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const along = (positions[i] - mean[0]) * axis[0] + (positions[i + 1] - mean[1]) * axis[1] + (positions[i + 2] - mean[2]) * axis[2];
    lo = Math.min(lo, along);
    hi = Math.max(hi, along);
  }
  const middle = (lo + hi) / 2;
  let widestLow = 0;
  let widestHigh = 0;
  for (let i = 0; i < positions.length; i += 3) {
    const d = [positions[i] - mean[0], positions[i + 1] - mean[1], positions[i + 2] - mean[2]];
    const along = dot(d, axis);
    const out = Math.sqrt(Math.max(0, dot(d, d) - along * along));
    if (along >= middle) widestHigh = Math.max(widestHigh, out);
    else widestLow = Math.max(widestLow, out);
  }
  const head = widestHigh > widestLow * 1.15 ? 1 : widestLow > widestHigh * 1.15 ? -1 : 0;
  return { axis, head, length: hi - lo, width: 2 * Math.max(widestLow, widestHigh) };
}

/** Everything the ray tests need to know about one shape, worked out once per geometry key. */
function prepareShape(geometry) {
  const buffer = new BufferGeometry();
  // Copies: building the BVH reorders the index array, and the packer still has to write it.
  buffer.setAttribute('position', new BufferAttribute(new Float32Array(geometry.positions), 3));
  buffer.setIndex(new BufferAttribute(new Uint32Array(geometry.indices), 1));
  // A shape that bounds a volume (one solid, or several bodies in one part that touch or overlap) is
  // only "entered" through a face seen from outside; an open surface from either side.
  const outside = solidSide(geometry);
  const side = outside === 0 ? DoubleSide : outside > 0 ? FrontSide : BackSide;
  return { bvh: new MeshBVH(buffer), side, samples: surfaceSamples(geometry), fastener: null, geometry };
}

// ---------------------------------------------------------------- the scene

const ray = new Ray();
const closest = {};

/** Rows of the inverse of a placement's 3x3 block (works for any placement that is not flat). */
function inverse3(m) {
  const a = m[0], b = m[1], c = m[2], d = m[4], e = m[5], f = m[6], g = m[8], h = m[9], i = m[10];
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  const s = 1 / det;
  return [(e * i - f * h) * s, (c * h - b * i) * s, (b * f - c * e) * s, (f * g - d * i) * s, (a * i - c * g) * s, (c * d - a * f) * s, (d * h - e * g) * s, (b * g - a * h) * s, (a * e - b * d) * s];
}

function toLocalPoint(part, x, y, z, target) {
  const inv = part.inv;
  const dx = x - part.m[3], dy = y - part.m[7], dz = z - part.m[11];
  target.set(inv[0] * dx + inv[1] * dy + inv[2] * dz, inv[3] * dx + inv[4] * dy + inv[5] * dz, inv[6] * dx + inv[7] * dy + inv[8] * dz);
}

function toLocalDirection(part, d) {
  const inv = part.inv;
  const v = [inv[0] * d[0] + inv[1] * d[1] + inv[2] * d[2], inv[3] * d[0] + inv[4] * d[1] + inv[5] * d[2], inv[6] * d[0] + inv[7] * d[1] + inv[8] * d[2]];
  const len = length(v) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function worldSamples(part) {
  if (!part.world) {
    const local = part.shape.samples;
    const m = part.m;
    const out = new Float64Array(local.length);
    for (let i = 0; i < local.length; i += 3) {
      const x = local[i], y = local[i + 1], z = local[i + 2];
      out[i] = m[0] * x + m[1] * y + m[2] * z + m[3];
      out[i + 1] = m[4] * x + m[5] * y + m[6] * z + m[7];
      out[i + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
    }
    part.world = out;
  }
  return part.world;
}

/** Does the ray from (x, y, z) along d pass through the box? */
function rayMeetsBox(x, y, z, d, box) {
  const p = [x, y, z];
  let near = 0;
  let far = Infinity;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(d[k]) < 1e-12) {
      if (p[k] < box[0][k] || p[k] > box[1][k]) return false;
      continue;
    }
    let a = (box[0][k] - p[k]) / d[k];
    let b = (box[1][k] - p[k]) / d[k];
    if (a > b) [a, b] = [b, a];
    if (a > near) near = a;
    if (b < far) far = b;
    if (near > far) return false;
  }
  return true;
}

/** The region a box sweeps through when it travels along d for ever. */
function sweepOf(box, d) {
  return [box[0].map((v, k) => (d[k] < -1e-12 ? -Infinity : v)), box[1].map((v, k) => (d[k] > 1e-12 ? Infinity : v))];
}

/** Stops the analysis once its time budget is spent. */
function tick(scene) {
  if (performance.now() < scene.deadline) return;
  const error = new Error(`The blow-up analysis ran out of time (${scene.maxSeconds} seconds allowed).`);
  error.code = 'EXPLODE_TIMEOUT';
  throw error;
}

/**
 * Casts a ray along `d` from every sample point of `body` and marks the other bodies whose
 * solid a ray enters. With `only` set, just that body is tested. `nudge` moves every ray's
 * start, to ask "what if the body were shifted this way first?". `far` limits how far the rays
 * reach, to ask "is anything in the way within this distance?".
 * @returns {Uint8Array} one flag per body
 */
function castFrom(scene, body, d, only = -1, nudge = null, far = Infinity) {
  tick(scene);
  const found = new Uint8Array(scene.bodies.length);
  const [nx, ny, nz] = nudge ?? [0, 0, 0];
  const start = nudge ? shiftBox(body.box, nudge, 1) : body.box;
  const sweep = Number.isFinite(far) ? unionBox(start, shiftBox(start, d, far)) : sweepOf(start, d);
  const candidates = [];
  const wanted = new Set();
  for (const part of scene.parts) {
    if (part.body === body.index || (only >= 0 && part.body !== only)) continue;
    if (!boxesOverlap(part.box, sweep, -EPS)) continue;
    candidates.push({ part, direction: toLocalDirection(part, d) });
    wanted.add(part.body);
  }
  let left = wanted.size;
  let cast = 0;
  for (const index of body.parts) {
    if (left === 0) break;
    const points = worldSamples(scene.parts[index]);
    for (let i = 0; i < points.length && left > 0; i += 3) {
      if ((++cast & 2047) === 0) tick(scene);
      const x = points[i] + nx, y = points[i + 1] + ny, z = points[i + 2] + nz;
      for (let c = 0; c < candidates.length; c++) {
        const { part, direction } = candidates[c];
        if (found[part.body] || !rayMeetsBox(x, y, z, d, part.box)) continue;
        toLocalPoint(part, x, y, z, ray.origin);
        ray.direction.set(direction[0], direction[1], direction[2]);
        if (part.shape.bvh.raycastFirst(ray, part.shape.side, 0, far)) {
          found[part.body] = 1;
          left -= 1;
        }
      }
    }
  }
  return found;
}

/** Is `body` resting against another solid part right behind it, looking along `d` (within `reach` mm)? */
function seatedAgainst(scene, body, d, reach) {
  tick(scene);
  const near = [body.box[0].map((v) => v - reach), body.box[1].map((v) => v + reach)];
  const candidates = [];
  for (const part of scene.parts) {
    const kind = scene.bodies[part.body].kind;
    if (part.body === body.index || (kind !== 'part' && kind !== 'base') || !boxesOverlap(part.box, near, 0)) continue;
    candidates.push({ part, direction: toLocalDirection(part, d) });
  }
  for (const index of body.parts) {
    const points = worldSamples(scene.parts[index]);
    for (let i = 0; i < points.length; i += 3) {
      const x = points[i], y = points[i + 1], z = points[i + 2];
      for (const { part, direction } of candidates) {
        const box = part.box;
        if (x < box[0][0] - reach || x > box[1][0] + reach || y < box[0][1] - reach || y > box[1][1] + reach || z < box[0][2] - reach || z > box[1][2] + reach) continue;
        toLocalPoint(part, x, y, z, ray.origin);
        ray.direction.set(direction[0], direction[1], direction[2]);
        if (part.shape.bvh.raycastFirst(ray, part.shape.side, 0, reach)) return true;
      }
    }
  }
  return false;
}

/** Is some sample point of `body` within `reach` millimetres of the surface of `other`? */
function touches(scene, body, other, reach) {
  tick(scene);
  for (const target of other.parts.map((index) => scene.parts[index])) {
    const grown = [target.box[0].map((v) => v - reach), target.box[1].map((v) => v + reach)];
    for (const index of body.parts) {
      const part = scene.parts[index];
      if (!boxesOverlap(part.box, grown, 0)) continue;
      const points = worldSamples(part);
      for (let i = 0; i < points.length; i += 3) {
        const x = points[i], y = points[i + 1], z = points[i + 2];
        if (x < grown[0][0] || x > grown[1][0] || y < grown[0][1] || y > grown[1][1] || z < grown[0][2] || z > grown[1][2]) continue;
        toLocalPoint(target, x, y, z, ray.origin);
        const hit = target.shape.bvh.closestPointToPoint(ray.origin, closest, 0, reach);
        if (hit && hit.distance <= reach) return true;
      }
    }
  }
  return false;
}

/** A fastener's own axis in world space: through the middle of its box, with its length and its widest cross size. */
function fastenerLine(part) {
  if (!part.shape.fastener) part.shape.fastener = fastenerAxis(part.shape.geometry);
  const own = part.shape.fastener;
  const m = part.m;
  const axis = cleanAxis([m[0] * own.axis[0] + m[1] * own.axis[1] + m[2] * own.axis[2], m[4] * own.axis[0] + m[5] * own.axis[1] + m[6] * own.axis[2], m[8] * own.axis[0] + m[9] * own.axis[1] + m[10] * own.axis[2]]);
  const centre = [0, 1, 2].map((k) => (part.box[0][k] + part.box[1][k]) / 2);
  return { axis, centre, length: own.length, width: own.width };
}

/** Two unit vectors square to `axis` and to each other, always the same for the same axis. */
function squareTo(axis) {
  // Crossed with the CAD axis least along it, so the result is never near zero.
  const k = [0, 1, 2].reduce((best, i) => (Math.abs(axis[i]) < Math.abs(axis[best]) - 1e-9 ? i : best), 0);
  const e = [0, 0, 0];
  e[k] = 1;
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const u = cross(axis, e);
  const lu = length(u);
  const unitU = [u[0] / lu, u[1] / lu, u[2] / lu];
  return [unitU, cross(axis, unitU)];
}

/** A direction along no CAD axis and no diagonal, for counting how often a ray crosses a surface. */
const INSIDE_RAY = (() => {
  const v = [0.3713, 0.5571, 0.7427];
  const len = length(v);
  return [v[0] / len, v[1] / len, v[2] / len];
})();

/**
 * Does `fastener` hold `other`? Only when `other` surrounds the fastener's own axis somewhere along
 * its length, or the axis runs through its material: a part that merely stands beside the screw's
 * head is not held. Points are spread along the middle of the axis (EXPLODE.holdSpan of its length),
 * at least EXPLODE.holdPoints of them and close enough together not to step over a thin flange
 * (EXPLODE.holdStep); from each, four rays square to the axis look for any crossing of the part's surface within half
 * the fastener's widest cross size plus EXPLODE.holdReach. Three of four meeting it is a hole round
 * the axis (an open slot on one side still counts). A point inside the material of a shape that
 * bounds a volume (an odd number of crossings along one more ray) is a screw sunk in it.
 */
function holds(scene, fastener, other) {
  const line = fastenerLine(scene.parts[fastener.parts[0]]);
  const reach = line.width / 2 + EXPLODE.holdReach;
  const near = [fastener.box[0].map((v) => v - reach), fastener.box[1].map((v) => v + reach)];
  const [u, v] = squareTo(line.axis);
  const sideways = [u, scaled(u, -1), v, scaled(v, -1)];
  const count = Math.max(EXPLODE.holdPoints, Math.ceil((EXPLODE.holdSpan * line.length) / EXPLODE.holdStep) + 1);
  const points = [];
  for (let i = 0; i < count; i++) {
    const t = (count === 1 ? 0 : (i / (count - 1) - 0.5) * EXPLODE.holdSpan) * line.length;
    points.push([line.centre[0] + line.axis[0] * t, line.centre[1] + line.axis[1] * t, line.centre[2] + line.axis[2] * t]);
  }
  for (const target of other.parts.map((index) => scene.parts[index])) {
    if (!boxesOverlap(target.box, near, 0)) continue;
    tick(scene);
    const directions = sideways.map((d) => toLocalDirection(target, d));
    const through = target.shape.side === DoubleSide ? null : toLocalDirection(target, INSIDE_RAY);
    for (const [x, y, z] of points) {
      let met = 0;
      for (let k = 0; k < 4 && met + (4 - k) >= 3; k++) {
        toLocalPoint(target, x, y, z, ray.origin);
        ray.direction.set(directions[k][0], directions[k][1], directions[k][2]);
        if (target.shape.bvh.raycastFirst(ray, DoubleSide, 0, reach)) met += 1;
      }
      if (met >= 3) return true;
      if (!through) continue;
      toLocalPoint(target, x, y, z, ray.origin);
      ray.direction.set(through[0], through[1], through[2]);
      if (target.shape.bvh.raycast(ray, DoubleSide).length % 2 === 1) return true;
    }
  }
  return false;
}

/**
 * Sets of parts that are probably put together first and fitted as one piece. A fastener that was
 * forced out and does not reach the base sits on the inside of something that can come off: fans
 * screwed to the underside of a cover, a handle screwed on from behind a front panel. While the
 * product is closed such a screw has no way out, so it, and whatever it holds, ends up boxed in.
 * Declared as a unit in a hints file, the set comes off whole and the screws inside it stay put.
 *
 * The rule. What a fastener HOLDS here is every body of kind 'part' (never the base, a cable or
 * another fastener) that it holds by the rule of `holds` below, whether or not that body is in its
 * way. Each forced fastener that does not touch the base is joined with what it holds; sets that
 * share a body merge, and a set that holds no part is dropped. Then every other fastener that does
 * not touch the base and holds only bodies of one set joins that set.
 * @returns {string[][]} part ids per set, in parts.json order; sets in the order of their first part
 */
function suggestUnits(scene, base, forced, partEntries) {
  const { bodies } = scene;
  const reachesBase = (fastener) => touches(scene, fastener, base, EXPLODE.touch);
  const seeds = [...forced].sort((a, b) => a - b).filter((index) => bodies[index].kind === 'fastener' && !reachesBase(bodies[index]));
  if (seeds.length === 0) return [];
  const holdsOf = (fastener) => bodies.filter((other) => other.kind === 'part' && holds(scene, fastener, other)).map((other) => other.index);

  let sets = [];
  for (const seed of seeds) {
    const held = holdsOf(bodies[seed]);
    if (held.length === 0) continue;
    let joined = new Set([seed, ...held]);
    // Sets that share a body with this one become one set.
    const apart = [];
    for (const set of sets) {
      if ([...set].some((index) => joined.has(index))) joined = new Set([...set, ...joined]);
      else apart.push(set);
    }
    sets = [...apart, joined];
  }
  if (sets.length === 0) return [];

  // Other screws that hold nothing but parts of one set (a second screw through the same fan, not forced itself) go with it.
  for (const body of bodies) {
    if (body.kind !== 'fastener' || sets.some((set) => set.has(body.index)) || reachesBase(body)) continue;
    const held = holdsOf(body);
    if (held.length === 0) continue;
    const home = sets.find((set) => held.every((index) => set.has(index)));
    if (home) home.add(body.index);
  }

  return sets
    .map((set) => [...set].flatMap((index) => bodies[index].parts).sort((a, b) => a - b))
    .sort((a, b) => a[0] - b[0])
    .map((indexes) => indexes.map((i) => partEntries[i].id));
}

// ---------------------------------------------------------------- base

/**
 * Index of the base body: the single part (not a fastener, a cable or a rigid unit) with the
 * most other parts directly above it, where "above" means a line straight down from the middle
 * of the other part's box lands on it. A tub has its floor under everything in it; a lid or a
 * cover of the same size has nothing above it but its own screws. The larger box wins a tie.
 * With nothing but fasteners and cables, the largest of those.
 */
function chooseBase(scene, up) {
  const down = scaled(up, -1);
  const volume = (box) => (box[1][0] - box[0][0]) * (box[1][1] - box[0][1]) * (box[1][2] - box[0][2]);
  let best = -1;
  let bestCount = -1;
  for (const body of scene.bodies) {
    if (body.kind !== 'part' || body.unit !== null) continue;
    const target = scene.parts[body.parts[0]];
    const direction = toLocalDirection(target, down);
    let count = 0;
    for (const part of scene.parts) {
      if (part.body === body.index) continue;
      const x = (part.box[0][0] + part.box[1][0]) / 2, y = (part.box[0][1] + part.box[1][1]) / 2, z = (part.box[0][2] + part.box[1][2]) / 2;
      if (!rayMeetsBox(x, y, z, down, target.box)) continue;
      toLocalPoint(target, x, y, z, ray.origin);
      ray.direction.set(direction[0], direction[1], direction[2]);
      if (target.shape.bvh.raycastFirst(ray, DoubleSide, 0, Infinity)) count += 1;
    }
    if (count > bestCount || (count === bestCount && volume(body.box) > volume(scene.bodies[best].box))) {
      best = body.index;
      bestCount = count;
    }
  }
  if (best >= 0) return best;
  for (const body of scene.bodies) if (best < 0 || volume(body.box) > volume(scene.bodies[best].box)) best = body.index;
  return best;
}

// ---------------------------------------------------------------- layers

/**
 * Peels the bodies off layer by layer.
 * @param {{ kind: string, options: { blockers: number[], soft?: number[], score: number }[] }[]} bodies
 *        every body but the base has at least one option, best first. `blockers` are the bodies
 *        that must be gone before the option is open. `soft` are cables lying in the way: the
 *        option is open once each of them is gone or leaves in this same layer.
 * @param {'earliest' | 'preferred'} mode
 *        earliest: a body leaves as soon as any option is open (used to learn how long each
 *        option takes to open). preferred: a body waits for its first option.
 * @returns {{ layer: Int32Array, choice: Int32Array, stuck: number[] }}
 *        layer per body (0 for the base), the option each took, and the bodies that had to be
 *        forced out because nothing ever opened for them.
 *
 * When nothing can leave: a cable goes first (it is flexible), then, in preferred mode, the body
 * that gives up least by taking another open option. Failing both, the bodies left are waiting
 * for each other in a ring. The ring is found by walking from a waiting body to the first thing
 * it waits for, again and again, until a body comes up twice; the member of that ring with the
 * least still in its way is forced out and listed in `stuck`. A body that only sits under the
 * ring is left alone: it comes off in its turn once the ring is undone.
 */
export function peel(bodies, mode) {
  const count = bodies.length;
  const layer = new Int32Array(count).fill(-1);
  const choice = new Int32Array(count).fill(-1);
  const gone = new Uint8Array(count);
  const stuck = [];
  let left = 0;
  for (let i = 0; i < count; i++) {
    if (bodies[i].kind === 'base') {
      layer[i] = 0;
      gone[i] = 1;
    } else left += 1;
  }
  let joining = new Set(); // cables that leave in the layer being worked out
  const clear = (option) => option.blockers.every((b) => gone[b]);
  const open = (option) => clear(option) && (option.soft ?? []).every((c) => gone[c] || joining.has(c));
  const waitingFor = (option) => option.blockers.reduce((sum, b) => sum + (gone[b] ? 0 : 1), 0) + (option.soft ?? []).reduce((sum, c) => sum + (gone[c] ? 0 : 1), 0);
  const firstWaitedFor = (i) => {
    const option = bodies[i].options[0];
    return option.blockers.find((b) => !gone[b]) ?? (option.soft ?? []).find((c) => !gone[c]);
  };
  /** A body in a ring of bodies that wait for each other: the one with the least still in its way. */
  const ringMember = () => {
    const seenAt = new Map();
    const walk = [];
    let at = gone.indexOf(0);
    while (at !== undefined && !seenAt.has(at)) {
      seenAt.set(at, walk.length);
      walk.push(at);
      at = firstWaitedFor(at);
    }
    const ring = at === undefined ? [walk[walk.length - 1]] : walk.slice(seenAt.get(at));
    let pick = ring[0];
    for (const i of ring) {
      const less = waitingFor(bodies[i].options[0]) - waitingFor(bodies[pick].options[0]);
      if (less < 0 || (less === 0 && i < pick)) pick = i;
    }
    return pick;
  };
  for (let current = 1; left > 0; current++) {
    joining = new Set();
    for (let i = 0; i < count; i++) if (!gone[i] && bodies[i].kind === 'cable' && clear(bodies[i].options[0])) joining.add(i);
    let leaving = [];
    for (let i = 0; i < count; i++) {
      if (gone[i]) continue;
      const options = bodies[i].options;
      const k = mode === 'preferred' ? (open(options[0]) ? 0 : -1) : options.findIndex(open);
      if (k >= 0) leaving.push([i, k]);
    }
    if (leaving.length === 0) {
      let pick = null;
      let least = Infinity;
      for (let i = 0; i < count; i++) {
        if (gone[i] || bodies[i].kind !== 'cable') continue;
        const waiting = waitingFor(bodies[i].options[0]);
        if (waiting < least) [pick, least] = [[i, 0], waiting];
      }
      if (pick === null && mode === 'preferred') {
        let best = [Infinity, Infinity];
        for (let i = 0; i < count; i++) {
          if (gone[i]) continue;
          const k = bodies[i].options.findIndex(open);
          if (k < 0) continue;
          const score = bodies[i].options[k].score;
          if (k < best[0] || (k === best[0] && score < best[1])) [pick, best] = [[i, k], [k, score]];
        }
      }
      if (pick === null) {
        pick = [ringMember(), 0];
        stuck.push(pick[0]);
      }
      leaving = [pick];
    }
    for (const [i, k] of leaving) {
      layer[i] = current;
      choice[i] = k;
    }
    for (const [i] of leaving) gone[i] = 1;
    left -= leaving.length;
  }
  return { layer, choice, stuck };
}

// ---------------------------------------------------------------- distances

const axisKey = (axis) => axis.join(',');

/** Smallest travel along `axis` at which `box` (now overlapping `other`) has moved clear of it. */
function clearTravel(box, other, axis) {
  let best = Infinity;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(axis[k]) < 1e-9) continue;
    const t = axis[k] > 0 ? (other[1][k] - box[0][k]) / axis[k] : (box[1][k] - other[0][k]) / -axis[k];
    best = Math.min(best, t);
  }
  return best;
}

/** Do two boxes overlap when looked at along a CAD axis (index k)? */
function footprintsOverlap(a, b, k) {
  for (let axis = 0; axis < 3; axis++) {
    if (axis === k) continue;
    if (a[0][axis] >= b[1][axis] - EPS || b[0][axis] >= a[1][axis] - EPS) return false;
  }
  return true;
}

/**
 * A cable's boxes, piece by piece: the box of every triangle as placed, cut along a grid of
 * `cell` millimetres and gathered into one box per grid cell. Together the boxes are never
 * smaller than the cable, and far smaller than one box around a cable that turns corners: what
 * is counted as cable although it is air is at most part of one cell at each bend.
 * @returns {number[][][]} boxes as [min, max]
 */
export function pieceBoxes({ positions, indices }, m, cell = EXPLODE.cableCell) {
  const cells = new Map();
  for (let t = 0; t < indices.length; t += 3) {
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let c = 0; c < 3; c++) {
      const i = indices[t + c] * 3;
      const x = positions[i], y = positions[i + 1], z = positions[i + 2];
      const p = [m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]];
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], p[k]);
        hi[k] = Math.max(hi[k], p[k]);
      }
    }
    const from = lo.map((v) => Math.floor(v / cell));
    const to = hi.map((v) => Math.floor(v / cell));
    for (let cx = from[0]; cx <= to[0]; cx++) {
      for (let cy = from[1]; cy <= to[1]; cy++) {
        for (let cz = from[2]; cz <= to[2]; cz++) {
          const key = `${cx},${cy},${cz}`;
          const at = [cx, cy, cz];
          const clipped = [lo.map((v, k) => Math.max(v, at[k] * cell)), hi.map((v, k) => Math.min(v, (at[k] + 1) * cell))];
          cells.set(key, unionBox(cells.get(key) ?? emptyBox(), clipped));
        }
      }
    }
  }
  return [...cells.values()];
}

/**
 * How far each body travels at full blow-up.
 * @param {{ kind: 'base' | 'part' | 'cable' | 'fastener', box: number[][], axis: number[], layer: number,
 *           shapeKey: string, host?: number, length?: number, pieces?: number[][][], meets?: Set<number>,
 *           under?: Set<number>, air?: number }[]} bodies
 *        `host` (fasteners only) is the index of the body the fastener fastens, or -1 for the
 *        base; `length` is the fastener's extent along its axis. `pieces` (cables) are the boxes
 *        the body is measured by in place of `box`; `meets` (cables) are the bodies that really
 *        lie over or under it, used in place of "their boxes overlap seen along the axis";
 *        `under` (cables) are those of them that lie OVER the cable, looking along its axis: the
 *        cable rides with the ones that leave in its own layer along its own axis. `air` (covers)
 *        is the room wanted between the cover and what is stacked under it, in place of the gap.
 *        A fastener set at an angle to the body it fastens gets a new `axis` here: the straight
 *        line to the spot above its own hole in the moved body. Every fastener gets `rides`: true
 *        when it travels with its host (the host's travel, then a little further along its own axis).
 * @param {{ gap: number, minTravel: number, hover: number, airScale?: number }} spacing
 *        gap between stacked boxes, least travel of a moving part, how far beyond its own
 *        length a fastener hovers, and the share of a cover's `air` that is used (1 when not given)
 * @returns {number[]} distance per body, 0 for the base
 */
export function spreadDistances(bodies, { gap, minTravel, hover, airScale = 1 }) {
  const dist = bodies.map(() => 0);
  const boxesOf = (body) => body.pieces ?? [body.box];
  const base = bodies.find((body) => body.kind === 'base');
  const placed = base ? [{ index: bodies.indexOf(base), box: base.box, boxes: boxesOf(base), body: base }] : [];

  // Bodies that are set down together and travel the same distance: identical neighbours, and a
  // cable with whatever lies over it and leaves with it (joined below).
  const ownKey = bodies.map((body) => (body.kind === 'base' ? 'base' : `${body.layer}|${axisKey(body.axis)}|${body.shapeKey}`));
  const joined = new Map(); // key -> the key it was joined to
  const rootOf = (key) => {
    while (joined.has(key)) key = joined.get(key);
    return key;
  };
  /** Does the cable ride with `other`: it lies over the cable and leaves in the same layer, the same way? */
  const ridesWith = (body, other) => body.kind === 'cable' && body.under?.has(bodies.indexOf(other)) === true && (other.kind === 'part' || other.kind === 'cable') && other.layer === body.layer && axisKey(other.axis) === axisKey(body.axis);
  bodies.forEach((body, index) => {
    if (body.kind !== 'cable') return;
    for (const over of body.under ?? []) {
      if (!ridesWith(body, bodies[over])) continue;
      const a = rootOf(ownKey[index]);
      const b = rootOf(ownKey[over]);
      if (a !== b) joined.set(a, b);
    }
  });
  const groupKey = ownKey.map(rootOf);
  const groups = new Map();
  const fastenerGroups = new Map(); // host group key -> Map(key -> members)
  bodies.forEach((body, index) => {
    if (body.kind === 'base') return;
    if (body.kind === 'fastener') {
      const hostKey = body.host >= 0 ? groupKey[body.host] : 'base';
      if (!fastenerGroups.has(hostKey)) fastenerGroups.set(hostKey, new Map());
      const key = `${axisKey(body.axis)}|${body.shapeKey}`;
      const byKey = fastenerGroups.get(hostKey);
      if (!byKey.has(key)) byKey.set(key, []);
      byKey.get(key).push(index);
      return;
    }
    if (!groups.has(groupKey[index])) groups.set(groupKey[index], []);
    groups.get(groupKey[index]).push(index);
  });

  /** Does one lie over the other? A cable knows what it really meets; two plain boxes are compared by their outlines. */
  const overEachOther = (body, index, other, k) =>
    body.meets ? body.meets.has(other.index) : other.body.meets ? other.body.meets.has(index) : footprintsOverlap(body.box, other.body.box, k);

  const settle = (members, start, skip, ordered) => {
    let travel = start;
    for (let guard = 0; guard < 100000; guard++) {
      let moved = false;
      for (const index of members) {
        const body = bodies[index];
        const k = axisIndex(body.axis) >> 1;
        const aligned = axisIndex(body.axis) >= 0;
        for (const other of placed) {
          if (skip(other)) continue;
          // The whole boxes first: only when those overlap can any of the pieces.
          if (boxesOverlap(shiftBox(body.box, body.axis, travel), other.box)) {
            for (const mine of boxesOf(body)) {
              for (const theirs of other.boxes) {
                if (!boxesOverlap(shiftBox(mine, body.axis, travel), theirs)) continue;
                travel = Math.max(travel, clearTravel(mine, theirs, body.axis)) + gap;
                moved = true;
              }
            }
          }
          // Stack in layer order: beyond whatever left later on the same axis. A cable also goes
          // beyond what left together with it and lies under it, so it ends up lifted clear. What
          // lies OVER the cable is another matter: going beyond that would take the cable straight
          // through it, so the cable rides with such a part instead (they are set down together).
          const inner = other.body.layer > body.layer || (body.kind === 'cable' && other.body.layer === body.layer && !body.under?.has(other.index));
          if (ordered && aligned && inner && other.body.kind !== 'base' && other.body.kind !== 'fastener' && axisKey(other.body.axis) === axisKey(body.axis) && overEachOther(body, index, other, k)) {
            // A cover is given air below it, so that what it roofed over can be seen.
            const room = Math.max(gap, (body.air ?? 0) * airScale);
            const need = (body.axis[k] > 0 ? other.box[1][k] - body.box[0][k] : body.box[1][k] - other.box[0][k]) + room;
            if (travel < need - 1e-9) {
              travel = need;
              moved = true;
            }
          }
        }
      }
      if (!moved) break;
    }
    travel = round(travel, 3);
    for (const index of members) {
      const body = bodies[index];
      dist[index] = travel;
      placed.push({ index, box: shiftBox(body.box, body.axis, travel), boxes: boxesOf(body).map((box) => shiftBox(box, body.axis, travel)), body });
    }
  };

  const settleFasteners = (hostKey) => {
    for (const members of fastenerGroups.get(hostKey)?.values() ?? []) {
      const hosts = new Set(members.map((index) => bodies[index].host));
      let start = 0;
      let leaning = null;
      for (const index of members) {
        const body = bodies[index];
        const off = body.length + hover;
        const host = body.host >= 0 ? bodies[body.host] : null;
        const along = host ? dot(body.axis, host.axis) : 0;
        body.rides = along > 0.5;
        if (host && along > 0.5 && along < 1 - 1e-9) {
          // Set at an angle to the part it fastens: straight to the spot above its own hole in the moved part.
          const to = [0, 1, 2].map((k) => host.axis[k] * dist[body.host] + body.axis[k] * off);
          if (leaning === null || length(to) > length(leaning)) leaning = to;
        } else {
          // Travel with the part it fastens, then a little further; without one, just off its hole.
          start = Math.max(start, along > 0.5 ? dist[body.host] + off : off);
        }
      }
      if (leaning !== null) {
        const axis = cleanAxis(leaning);
        for (const index of members) bodies[index].axis = axis;
        start = Math.max(start, length(leaning));
      }
      settle(members, start, (other) => other.body.kind === 'base' || hosts.has(other.index), false);
    }
  };

  settleFasteners('base');
  const hasCable = (members) => members.some((index) => bodies[index].kind === 'cable');
  const order = [...groups.entries()].sort(([, a], [, b]) => {
    const first = bodies[a[0]];
    const second = bodies[b[0]];
    // Innermost layer first; within a layer cables (and what they ride with) last, so they end up lifted clear on top.
    return second.layer - first.layer || hasCable(a) - hasCable(b) || a[0] - b[0];
  });
  for (const [key, members] of order) {
    settle(members, minTravel, () => false, true);
    settleFasteners(key);
  }
  return dist;
}

// ---------------------------------------------------------------- the whole analysis

/**
 * @param {object} input
 * @param {{ id: string, parent: string | null, g: string, m: number[], class: string, bbox: number[][] }[]} input.parts
 *        in tree order, as they go into parts.json
 * @param {{ id: string, parent: string | null }[]} input.groups
 * @param {Map<string, { positions: Float32Array, indices: Uint32Array }>} input.geometries  by geometry key
 * @param {'+Z' | '+Y'} [input.up]
 * @param {{ base?: string[], units?: (string | string[])[] } | null} [input.hints]  the hints file, parsed (see the top of this file)
 * @param {number} [input.maxSeconds]  time budget; when it runs out an error with code 'EXPLODE_TIMEOUT' is thrown
 * @returns {{ byId: Map<string, { axis: number[], layer: number, dist: number, unit: string | null, host?: string | null, source: 'auto' | 'author' }>,
 *             info: object }}
 *   `host` is there on every part of class 'fastener' and on no other: the id of the part the fastener
 *   travels with, or null when it has none.
 *   info.baseIds: the parts of the base, info.baseId the first of them, info.baseSource 'auto' or 'author'.
 *   info.units: bodies that move as one piece; info.declaredUnits: how many of those came from the hints.
 *   info.fallbackIds: parts that are never free and were lifted straight up (fasteners: along their axis).
 *   info.lipIds: parts that leave past a lip of the base after a small sideways shift.
 *   info.sizeRatio: blown-up size over assembled size, per CAD axis; info.blownSize in millimetres;
 *   info.gap and info.gapScale: the gap between stacked parts and the factor it was reached with.
 *   info.leaving: { moving, up, otherUp, otherName, downIds }: how many parts (cables left out) move, how
 *   many of them leave along the declared up, how many along the other direction that could be up, and
 *   the parts other than fasteners that leave downwards.
 *   info.coverIds: the parts treated as covers; info.coverSets: one { ids, largestId } per cover (a cover
 *   may be a unit of several parts); info.coverAir: the room left under them, millimetres.
 *   info.suggestedUnits: sets of part ids that look as if they are put together first and fitted as one
 *   piece (boxed-in screws on the inside of a part that comes off), for the person to declare as units.
 *   info.hints: { unknownIds, problems }: what is wrong with the hints. info.seconds: where the time went.
 *   With `trace: true`, info.trace lists every body's options and what is in the way of each.
 *   `suggest` stands in for the working out of info.suggestedUnits, for tests only.
 */
export function explodeAnalysis({ parts: partEntries, groups, geometries, up = '+Z', hints = null, maxSeconds = EXPLODE.maxSeconds, trace = false, suggest = suggestUnits }) {
  const byId = new Map();
  const otherName = up === '+Y' ? '+Z' : '+Y';
  const info = {
    baseId: null, baseIds: [], baseSource: 'auto', layers: 0, units: 0, declaredUnits: 0, fallbackIds: [], lipIds: [],
    gap: 0, gapScale: 0, sizeRatio: [1, 1, 1], blownBox: null, blownSize: null,
    leaving: { moving: 0, up: 0, otherUp: 0, otherName, downIds: [] }, hints: { unknownIds: [], problems: [] },
    coverIds: [], coverSets: [], coverAir: 0, suggestedUnits: [],
  };
  if (partEntries.length === 0) return { byId, info };
  const upAxis = upVector(up);
  const clock = [performance.now()];
  const hinted = resolveHints(partEntries, groups, hints);
  info.hints = { unknownIds: hinted.unknownIds, problems: hinted.problems };

  // Bodies. Declared units first; a repeated group that holds a declared part is not a unit.
  const shapes = new Map();
  const shapeOf = (key) => {
    if (!shapes.has(key)) shapes.set(key, prepareShape(geometries.get(key)));
    return shapes.get(key);
  };
  const repeated = rigidUnits(partEntries, groups);
  const spoiled = new Set();
  for (const [id, unit] of repeated) if (hinted.baseIds.has(id) || hinted.unitOf.has(id)) spoiled.add(unit);
  const scene = { parts: [], bodies: [], deadline: clock[0] + maxSeconds * 1000, maxSeconds };
  const bodyOfUnit = new Map();
  let declaredBase = null;
  partEntries.forEach((entry, index) => {
    const inBase = hinted.baseIds.has(entry.id);
    const declared = hinted.unitOf.get(entry.id) ?? null;
    const found = repeated.get(entry.id);
    const unit = inBase ? null : declared ?? (found !== undefined && !spoiled.has(found) ? found : null);
    let body = inBase ? declaredBase : unit === null ? null : bodyOfUnit.get(unit);
    if (!body) {
      const kind = inBase ? 'base' : unit !== null ? 'part' : entry.class === 'fastener' ? 'fastener' : entry.class === 'cable' ? 'cable' : 'part';
      body = { index: scene.bodies.length, kind, unit, source: inBase || declared !== null ? 'author' : 'auto', parts: [], box: emptyBox(), shapeKey: '' };
      scene.bodies.push(body);
      if (inBase) declaredBase = body;
      else if (unit !== null) bodyOfUnit.set(unit, body);
    }
    body.parts.push(index);
    body.box = unionBox(body.box, entry.bbox);
    scene.parts.push({ index, m: entry.m, inv: inverse3(entry.m), box: entry.bbox, body: body.index, shape: shapeOf(entry.g), world: null });
  });
  for (const body of scene.bodies) {
    if (body.parts.length === 1) {
      body.shapeKey = partEntries[body.parts[0]].g;
      continue;
    }
    const back = invertRigid(partEntries[body.parts[0]].m);
    body.shapeKey = `unit:${body.parts.map((i) => `${partEntries[i].g}:${multiply(back, partEntries[i].m).map((v) => round(v, 3)).join(',')}`).join('|')}`;
  }
  info.units = bodyOfUnit.size;
  info.declaredUnits = hinted.units;
  const { bodies } = scene;
  const assemblyBox = scene.parts.map((part) => part.box).reduce(unionBox);

  const baseIndex = declaredBase ? declaredBase.index : chooseBase(scene, upAxis);
  const base = bodies[baseIndex];
  base.unit = null; // the base never moves, so it is not a unit that travels
  base.kind = 'base';
  info.baseIds = base.parts.map((i) => partEntries[i].id);
  info.baseId = info.baseIds[0];
  info.baseSource = declaredBase ? 'author' : 'auto';

  // What is in the way, along the six CAD directions.
  clock.push(performance.now());
  const hits = bodies.map((body) => AXES.map((axis) => castFrom(scene, body, axis)));
  clock.push(performance.now());
  /**
   * Is the base in the way of body `index` along d? Either a ray from the body runs into the base,
   * or a ray from the base, cast the other way, runs into the body (a thin wall between sample
   * points is only caught that way). `nudge` asks the same with the body shifted sideways first.
   */
  const baseInTheWay = (index, d, nudge = null) => {
    const a = nudge === null ? axisIndex(d) : -1;
    const forward = a >= 0 ? hits[index][a] : castFrom(scene, bodies[index], d, baseIndex, nudge);
    if (forward[baseIndex]) return true;
    const back = a >= 0 ? hits[baseIndex][a ^ 1] : castFrom(scene, base, scaled(d, -1), index, nudge && scaled(nudge, -1));
    return back[index] === 1;
  };
  /**
   * The bodies, other than the base, in the way of body `index` along d. `blockers` must be gone
   * first. `soft` are cables in the way of something that is not a cable: they are flexible and
   * get moved aside, so they only have to leave in the same layer or earlier.
   */
  const inTheWay = (index, d) => {
    const cable = bodies[index].kind === 'cable';
    const a = axisIndex(d);
    const forward = a >= 0 ? hits[index][a] : castFrom(scene, bodies[index], d);
    const against = scaled(d, -1);
    const sweep = sweepOf(bodies[index].box, d);
    const blockers = [];
    const soft = [];
    for (let other = 0; other < bodies.length; other++) {
      if (other === index || other === baseIndex) continue;
      const reverse = a >= 0 ? hits[other][a ^ 1][index] : boxesOverlap(bodies[other].box, sweep, -EPS) && castFrom(scene, bodies[other], against, index)[index];
      if (!forward[other] && !reverse) continue;
      if (bodies[other].kind === 'cable' && !cable) soft.push(other);
      else blockers.push(other);
    }
    return { blockers, soft };
  };
  const upIndex = axisIndex(upAxis);
  const size = assemblyBox[1].map((max, k) => max - assemblyBox[0][k]);
  const diagonal = boxDiagonal(assemblyBox);
  /**
   * Can the body really move `distance` along `side`? Not when a ray from it along `side` enters
   * another part or the base within that distance, or a ray from a neighbour, cast the other way,
   * enters the body. Screws and cables do not count: they come off first.
   */
  const canShift = (body, side, distance) => {
    const solid = (other) => other.index !== body.index && other.kind !== 'cable' && other.kind !== 'fastener';
    const forward = castFrom(scene, body, side, -1, null, distance);
    if (bodies.some((other) => solid(other) && forward[other.index])) return false;
    const reach = unionBox(body.box, shiftBox(body.box, side, distance));
    const against = scaled(side, -1);
    return !bodies.some((other) => solid(other) && boxesOverlap(other.box, reach, -EPS) && castFrom(scene, other, against, body.index, null, distance)[body.index]);
  };
  /** Can the body get past the base along `axis` after a small sideways shift that it can really make (a lip, not a wall)? */
  const pastALip = (body, axis) => {
    const reach = diagonal * EXPLODE.nudgeShare;
    for (const share of [1, 0.5]) {
      for (const side of AXES) {
        if (Math.abs(dot(side, axis)) > 1e-9) continue;
        if (!baseInTheWay(body.index, axis, scaled(side, reach * share)) && canShift(body, side, reach * share)) return true;
      }
    }
    return false;
  };
  /** One way a body might leave. `open` is false when the base is in the way or the way out makes no sense. */
  const optionFor = (body, axis, order) => {
    const a = axisIndex(axis);
    const way = exitDistance(body.box, assemblyBox, axis);
    const { blockers, soft } = inTheWay(body.index, axis);
    let score = way;
    let sensible = true;
    if (a === upIndex) score *= EXPLODE.upBias;
    else if (a >= 0 && body.kind === 'part') {
      const k = a >> 1;
      // Nobody takes a part out sideways across most of the machine.
      sensible = way <= Math.max(EXPLODE.ownLengths * (body.box[1][k] - body.box[0][k]), EXPLODE.sidewaysShare * size[k]);
      // Pulling straight off the face a part is seated against beats sliding along that face.
      if (seatedAgainst(scene, body, AXES[a ^ 1], EXPLODE.inset + EXPLODE.seatReach)) score *= EXPLODE.seatBias;
    }
    const lip = sensible && baseInTheWay(body.index, axis) ? pastALip(body, axis) : null;
    return { axis, blockers, soft, score, order, lip: lip === true, open: sensible && lip !== false };
  };

  // Options: the directions each body may leave in, best first.
  const forced = new Set();
  for (const body of bodies) {
    if (body.kind === 'base') {
      body.options = [];
      continue;
    }
    if (body.kind === 'cable') {
      // Flexible: lifted straight up, and the base is never in its way. It does not wait for a
      // part that it is itself in the way of (a board it is plugged into and also runs under).
      const blockers = inTheWay(body.index, upAxis).blockers.filter((other) => bodies[other].kind === 'cable' || !(hits[other][upIndex][body.index] || hits[body.index][upIndex ^ 1][other]));
      body.options = [{ axis: upAxis, blockers, soft: [], score: 0, order: 0, lip: false }];
      continue;
    }
    let directions = AXES;
    if (body.kind === 'fastener') {
      const part = scene.parts[body.parts[0]];
      if (!part.shape.fastener) part.shape.fastener = fastenerAxis(part.shape.geometry);
      const own = part.shape.fastener;
      const m = part.m;
      const world = cleanAxis([m[0] * own.axis[0] + m[1] * own.axis[1] + m[2] * own.axis[2], m[4] * own.axis[0] + m[5] * own.axis[1] + m[6] * own.axis[2], m[8] * own.axis[0] + m[9] * own.axis[1] + m[10] * own.axis[2]]);
      const reverse = world.map((c) => 0 - c);
      directions = own.head > 0 ? [world] : own.head < 0 ? [reverse] : [world, reverse];
      body.length = own.length;
    }
    const all = directions.map((axis, order) => optionFor(body, axis, order));
    all.sort((a, b) => a.score - b.score || a.order - b.order);
    const live = all.filter((option) => option.open);
    if (live.length) {
      body.options = body.kind === 'fastener' ? [live[0]] : live;
      continue;
    }
    // Never free: whichever way it goes, the base is in the way (or the only way out runs across
    // the whole machine). Straight up, or along a fastener's own axis, and reported.
    forced.add(body.index);
    body.options = [body.kind === 'fastener' ? all[0] : all.find((option) => axisIndex(option.axis) === upIndex)];
  }

  // Anything a fastener touches waits for it, unless that thing is what stops the fastener leaving.
  const held = new Map(); // fastener index -> bodies it holds down
  for (const fastener of bodies) {
    if (fastener.kind !== 'fastener') continue;
    const list = [];
    for (const other of bodies) {
      if (other.kind !== 'part' || fastener.options[0].blockers.includes(other.index)) continue;
      if (!boxesOverlap(fastener.box, [other.box[0].map((v) => v - EXPLODE.touch), other.box[1].map((v) => v + EXPLODE.touch)], 0)) continue;
      if (!touches(scene, fastener, other, EXPLODE.touch)) continue;
      list.push(other.index);
      for (const option of other.options) if (!option.blockers.includes(fastener.index)) option.blockers.push(fastener.index);
    }
    held.set(fastener.index, list);
  }

  clock.push(performance.now());
  // Waiting has a price. Learn how soon each option opens (first from the earliest anything could
  // leave, then from a trial peel), put each body's options in order of cost, and peel for real.
  const price = (layers) => {
    for (const body of bodies) {
      if (body.options.length < 2) continue;
      const opensAt = body.options.map((option) => Math.max(1 + option.blockers.reduce((latest, b) => Math.max(latest, layers[b]), 0), option.soft.reduce((latest, c) => Math.max(latest, layers[c]), 1)));
      const soonest = Math.min(...opensAt);
      body.options.forEach((option, k) => {
        option.cost = option.score * (1 + EXPLODE.waitCost * (opensAt[k] - soonest));
      });
      body.options.sort((a, b) => a.cost - b.cost || a.score - b.score || a.order - b.order);
    }
  };
  price(peel(bodies, 'earliest').layer);
  price(peel(bodies, 'preferred').layer);
  const peeled = peel(bodies, 'preferred');
  for (const index of peeled.stuck) forced.add(index);
  for (const body of bodies) {
    body.layer = peeled.layer[body.index];
    // Forced out with something still in the way: straight up (a fastener keeps its own axis).
    const lifted = body.kind === 'base' || (body.kind === 'part' && peeled.stuck.includes(body.index));
    body.axis = lifted ? upAxis : body.options[peeled.choice[body.index]].axis;
    body.lip = !lifted && body.options[peeled.choice[body.index]].lip === true;
  }
  const idsOf = (indexes) => [...indexes].sort((a, b) => a - b).flatMap((index) => bodies[index].parts.map((i) => partEntries[i].id));
  info.layers = Math.max(...peeled.layer);
  info.fallbackIds = idsOf(forced);
  info.lipIds = idsOf(bodies.filter((body) => body.lip && !forced.has(body.index)).map((body) => body.index));

  // Which way the parts leave, for the check on the up direction. Cables are left out: they are always lifted.
  const otherUp = upVector(otherName);
  for (const body of bodies) {
    if (body.kind === 'base' || body.kind === 'cable') continue;
    info.leaving.moving += body.parts.length;
    if (axisKey(body.axis) === axisKey(upAxis)) info.leaving.up += body.parts.length;
    if (axisKey(body.axis) === axisKey(otherUp)) info.leaving.otherUp += body.parts.length;
    // Downwards, through where a floor would be: worth a look at the base. A screw driven in from below is ordinary.
    if (body.kind !== 'fastener' && dot(body.axis, upAxis) < -0.5) info.leaving.downIds.push(...body.parts.map((i) => partEntries[i].id));
  }

  for (const body of bodies) {
    if (body.kind === 'fastener') {
      // A fastener hovers off the first thing to come away that it was holding down, else off the base.
      body.host = -1;
      for (const other of held.get(body.index) ?? []) {
        if (bodies[other].options[peeled.choice[other]].blockers.includes(body.index) && (body.host < 0 || bodies[other].layer < bodies[body.host].layer)) body.host = other;
      }
    }
    if (body.kind === 'cable') {
      // A cable is measured by its pieces, and stacked against what really lies over or under it.
      const part = scene.parts[body.parts[0]];
      body.pieces = pieceBoxes(part.shape.geometry, part.m);
      body.meets = new Set();
      body.under = new Set();
      for (const other of bodies) {
        if (other.index === body.index || other.kind === 'base') continue;
        // `other` lies over the cable: a ray from the cable going up enters it, or one from it going down enters the cable.
        const over = hits[body.index][upIndex][other.index] || hits[other.index][upIndex ^ 1][body.index];
        if (over) body.under.add(other.index);
        if (over || hits[other.index][upIndex][body.index] || hits[body.index][upIndex ^ 1][other.index]) body.meets.add(other.index);
      }
    }
  }

  // Covers: thin parts that leave along up and roof over most of the model. Each gets air below
  // it, so that what it covered can be seen when someone looks down at the blown-up model.
  const upK = upIndex >> 1;
  const sides = [0, 1, 2].filter((k) => k !== upK);
  const outline = (box) => sides.map((k) => box[1][k] - box[0][k]);
  const modelOutline = outline(assemblyBox);
  const covers = [];
  for (const body of bodies) {
    if (body.kind !== 'part' || axisKey(body.axis) !== axisKey(upAxis)) continue;
    // A circuit board is never a cover, however large and flat: a lid is sheet metal, plastic or the like.
    if (body.parts.some((i) => partEntries[i].class === 'pcb')) continue;
    const [a, b] = outline(body.box);
    const shorter = Math.min(a, b);
    const tall = body.box[1][upK] - body.box[0][upK];
    if (a * b < EXPLODE.coverShare * modelOutline[0] * modelOutline[1] || tall > EXPLODE.coverThin * shorter) continue;
    body.air = Math.tan((EXPLODE.coverView * Math.PI) / 180) * shorter;
    covers.push(body.index);
  }
  info.coverIds = idsOf(covers);
  // One cover may be a unit of several parts: the report speaks of it as one cover, named after its largest part.
  info.coverSets = covers.map((index) => {
    const members = bodies[index].parts;
    let largest = members[0];
    for (const i of members) if (boxDiagonal(partEntries[i].bbox) > boxDiagonal(partEntries[largest].bbox) + 1e-9) largest = i;
    return { ids: members.map((i) => partEntries[i].id), largestId: partEntries[largest].id };
  });

  // Distances: the widest gap, and with it the most air under a cover, that keeps the blown-up
  // model within the size aim. The air under a cover is cut back before the gap is.
  const longest = Math.max(...size);
  const room = size.map((s) => Math.max(EXPLODE.sizeAim * s, EXPLODE.wholeAim * longest));
  const ownAxis = bodies.map((body) => body.axis); // a fastener set at an angle is re-aimed on every try
  let dist = [];
  const tries = EXPLODE.gapScales.flatMap((scale) => (covers.length ? EXPLODE.coverAirScales : [1]).map((airScale) => [scale, airScale]));
  for (const [scale, airScale] of tries) {
    bodies.forEach((body, i) => {
      body.axis = ownAxis[i];
    });
    const gap = Math.max(1, diagonal * EXPLODE.gapShare * scale);
    dist = spreadDistances(bodies, { gap, minTravel: gap * EXPLODE.minTravelGaps, hover: gap * EXPLODE.hoverGapShare, airScale });
    const blown = bodies.map((body, i) => shiftBox(body.box, body.axis, dist[i])).reduce(unionBox, assemblyBox);
    info.gap = round(gap, 3);
    info.gapScale = scale;
    info.coverAir = covers.length ? round(Math.max(gap, ...covers.map((index) => bodies[index].air * airScale)), 3) : 0;
    info.blownBox = blown;
    info.blownSize = blown[1].map((max, k) => round(max - blown[0][k], 1));
    info.sizeRatio = size.map((s, k) => (s > 0 ? round((blown[1][k] - blown[0][k]) / s, 3) : 1));
    if (size.every((s, k) => blown[1][k] - blown[0][k] <= room[k] + 1e-6)) break;
  }

  // A fastener that travels with what it holds down names that part as its host: the part of the
  // host body that the fastener touches (a unit: the first of its parts in the file that it touches).
  const hostId = new Map();
  for (const body of bodies) {
    if (body.kind !== 'fastener' || !(body.host >= 0) || body.rides !== true) continue;
    const host = bodies[body.host];
    const touched = host.parts.length === 1 ? host.parts[0] : host.parts.find((index) => touches(scene, body, { parts: [index] }, EXPLODE.touch));
    hostId.set(body.index, partEntries[touched ?? host.parts[0]].id);
  }

  // Last, once the blow-up itself is worked out: a suggestion that fails for any reason (the time
  // limit included) leaves the blow-up as it is and simply suggests nothing.
  try {
    info.suggestedUnits = suggest(scene, base, forced, partEntries);
  } catch {
    info.suggestedUnits = [];
  }

  clock.push(performance.now());
  const lap = (i) => round((clock[i + 1] - clock[i]) / 1000, 3);
  info.seconds = { shapes: lap(0), rays: lap(1), directions: lap(2), layersAndDistances: lap(3), total: round((clock[4] - clock[0]) / 1000, 3) };

  if (trace) {
    // For working out why a part got its direction: every option of every body, in words.
    const nameOf = (index) => partEntries[bodies[index].parts[0]].id;
    info.trace = bodies.map((body) => ({
      id: nameOf(body.index),
      kind: body.kind,
      layer: body.layer,
      host: body.host === undefined ? undefined : body.host < 0 ? null : nameOf(body.host),
      options: body.options.map((option) => ({
        axis: option.axis,
        score: round(option.score, 1),
        cost: option.cost === undefined ? undefined : round(option.cost, 1),
        lip: option.lip,
        blockers: option.blockers.map(nameOf),
        soft: option.soft.map(nameOf),
      })),
    }));
  }

  for (const body of bodies) {
    const moving = body.kind !== 'base';
    for (const index of body.parts) {
      const entry = {
        axis: (moving ? body.axis : upAxis).map((c) => round(c, 6)),
        layer: body.layer,
        dist: moving ? dist[body.index] : 0,
        unit: body.unit,
      };
      // Every fastener says whether it has a host; no other part carries the key.
      if (partEntries[index].class === 'fastener') entry.host = hostId.get(body.index) ?? null;
      entry.source = body.source;
      byId.set(partEntries[index].id, entry);
    }
  }
  return { byId, info };
}
