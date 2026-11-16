/**
 * The blow-up pose: how far every part has moved for a blow-up amount `t` between 0 (assembled)
 * and 1 (fully blown apart). Plain numbers in and out, no 3D scene, so the slider, the auto-play
 * and the tests all get exactly the same pose for the same `t`, however it was reached.
 *
 * Parts peel off in layer order: layer 1 leaves first as `t` rises and the highest layer last.
 * Each layer has its own stretch of `t`, overlapping the next one a little, and inside a layer the
 * parts set off one after another, so the motion flows instead of everything jumping at once.
 * A layer whose parts travel a long way gets a longer stretch than one whose parts barely move, so
 * things move at about the same speed all the way along and half way on the slider looks half
 * blown apart. Parts that share a `unit` always move as one piece.
 *
 * A screw that names the part it holds down (its `host`) moves in two stages. First, in its own
 * layer's time, it comes out of its hole: its own share of the way, which is its whole travel less
 * the host's. Then it rides along with the host, exactly in step with it, so it hovers over its
 * hole all the way up instead of flying off ahead to where the host will end. At amount 1 it is
 * exactly where the bundle says, like every other part.
 *
 * A piece that lifts away over pieces that follow it later along the same way (a lid over the
 * cards, fans and boards that rise after it) moves in two stages as well. In its own layer's time
 * it goes only as far as it has to: its whole travel less the longest travel of what follows it,
 * which is the gap it ends up with. From then on it rises exactly in step with whatever under it
 * has risen furthest. So it never shoots off to the top of the picture and hangs there over a
 * machine that has not opened yet, and it never comes closer to what follows it than it was.
 */
import type { Box3, ExplodeEntry } from '../schema/parts';

/** What the pose needs to know about a part. Only `explode` is needed for a part to move. */
export interface ExplodeSource {
  /** The part's id. Only used to find the part a fastener names as its host. */
  id?: string;
  /** The part's bounds when assembled. Only used to find parts that have to set off together. */
  bbox?: Box3;
  explode?: ExplodeEntry;
}

/** One rigid piece of the blow-up: a part by itself, or every part of a unit. */
export interface Mover {
  /** Indices of its parts in the parts list. */
  parts: number[];
  unit: string | null;
  layer: number;
  /**
   * How far it travels in its own time, millimetres: its whole travel; or, for a fastener that
   * rides with a host, only its own share (the way out of its hole); or, for a piece that leads
   * others, only the gap it ends up with over the one that follows it furthest.
   */
  travel: number;
  /** Its whole travel, millimetres. */
  total: number;
  /** When its own move starts and how long it lasts, both as shares of the whole blow-up (0 to 1). */
  start: number;
  span: number;
  /** For a fastener that rides with the part it holds down: the mover that carries that part. Otherwise -1. */
  host: number;
  /** The movers that follow this one later along the same way, and that it stays ahead of. Empty for most. */
  leads: number[];
  /** The longest whole travel among those, millimetres: how far this piece rides along with them. 0 when it leads nothing. */
  rides: number;
}

export interface ExplodePlan {
  /** Number of parts the plan was made for. */
  count: number;
  /** Per part, three numbers: where it ends up at full blow-up (axis times distance), millimetres. */
  full: Float64Array;
  /** Per part, three numbers: the share of `full` it covers in its own time. All of it, except for a fastener that rides with a host. */
  own: Float64Array;
  /** Per part: which mover carries it, or -1 for a part that stays put. */
  moverOf: Int32Array;
  /** Per part: the index of the part it rides with (a fastener and the part it holds down), or -1. */
  hostOf: Int32Array;
  movers: Mover[];
  /** The layers that move, lowest first. */
  layers: number[];
  /** The movers that lead others, those of the last layers first: each comes after everything it leads. */
  leaders: number[];
  /** Working room for poseAt (one number per mover), so a pose is worked out without making anything new. */
  progress: Float64Array;
}

/** Share of a layer's stretch that it has to itself before the next layer sets off. */
export const LAYER_LEAD = 0.7;
/** Share of a layer's stretch over which its parts set off one after another. */
export const STAGGER = 0.45;
/**
 * A layer's stretch is at least this share of the stretch of the layer before it.
 *
 * That keeps the peel in order all the way: no part of a layer arrives before every part of the
 * layer that left before it has arrived. The last part of one layer arrives at the end of that
 * layer's stretch. The first part of the next layer sets off LAYER_LEAD of the way through that
 * stretch and travels for 1 - STAGGER of its own stretch, so its own stretch has to be at least
 * (1 - LAYER_LEAD) / (1 - STAGGER) of the earlier one (0.545 with the numbers above).
 *
 * The floor is measured against the layer before, not against the longest layer of all: the last
 * layers of a machine are often short moves (a board lifting out of its tray, standoffs rising a
 * few millimetres), and a floor set by the lid's long trip gave them the last third of the slider,
 * where nothing seemed to happen.
 */
export const SHORT_LAYER = 0.56;
/** ...and every layer gets at least this share of the longest layer's stretch, so that it is seen to happen at all. */
export const SEEN_LAYER = 0.2;
/** Two pieces "travel alike" when their end offsets differ by less than this on every axis, millimetres. */
const SAME_TRAVEL = 1e-6;
/** Two boxes "overlap" when they share more than this much on every axis, millimetres; boxes that only touch do not. */
const OVERLAP_MIN = 0.01;
/** A piece "follows" another when it lies wholly behind it along the way out, give or take this much, millimetres. */
const BEHIND_SLACK = 0.5;
/** A piece only leads others when it travels along one of the model's own axes, to within this (the cosine of the angle). */
const ALONG_AXIS = 0.999;

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** True when a part's blow-up data says it moves, and the numbers can be used. */
function moves(entry: ExplodeEntry | undefined): entry is ExplodeEntry {
  if (!entry || !Array.isArray(entry.axis) || entry.axis.length !== 3 || !entry.axis.every(isNumber)) return false;
  return isNumber(entry.layer) && entry.layer > 0 && isNumber(entry.dist) && entry.dist > 0;
}

/** A part's assembled bounds as six numbers (lowest x, y, z, then highest), or null when it has none that can be used. */
function boxOf(part: ExplodeSource | undefined): number[] | null {
  const box = part?.bbox;
  if (!Array.isArray(box) || box.length !== 2) return null;
  const flat = [...(Array.isArray(box[0]) ? box[0] : []), ...(Array.isArray(box[1]) ? box[1] : [])];
  return flat.length === 6 && flat.every(isNumber) ? flat : null;
}

/** Slow start, slow stop. Exactly 0 at 0 and exactly 1 at 1. */
export function ease(p: number): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
}

/** Works out who moves with whom and when. Do this once per guide. */
export function planExplode(parts: readonly ExplodeSource[]): ExplodePlan {
  const count = parts.length;
  const full = new Float64Array(count * 3);
  const own = new Float64Array(count * 3);
  const moverOf = new Int32Array(count).fill(-1);
  const hostOf = new Int32Array(count).fill(-1);
  const movers: Mover[] = [];
  const moverOfUnit = new Map<string, number>();

  // A fastener rides with its host when the host is another part that moves. A fastener that is
  // part of a unit moves with its unit, and a host that itself rides with something is not followed.
  const indexOfId = new Map<string, number>();
  parts.forEach((part, index) => {
    if (typeof part.id === 'string' && !indexOfId.has(part.id)) indexOfId.set(part.id, index);
  });
  const named = parts.map((part, index) => {
    const entry = part.explode;
    if (!moves(entry) || typeof entry.host !== 'string' || entry.unit) return -1;
    const host = indexOfId.get(entry.host);
    return host === undefined || host === index || !moves(parts[host]?.explode) ? -1 : host;
  });
  named.forEach((host, index) => {
    if (host >= 0 && (named[host] ?? -1) < 0) hostOf[index] = host;
  });

  parts.forEach((part, index) => {
    const entry = part.explode;
    if (!moves(entry)) return;
    for (let k = 0; k < 3; k++) full[index * 3 + k] = (entry.axis[k] ?? 0) * entry.dist;
    let at = entry.unit === null || entry.unit === undefined ? undefined : moverOfUnit.get(entry.unit);
    if (at === undefined) {
      at = movers.length;
      movers.push({ parts: [], unit: entry.unit ?? null, layer: entry.layer, travel: entry.dist, total: entry.dist, start: 0, span: 1, host: -1, leads: [], rides: 0 });
      if (entry.unit) moverOfUnit.set(entry.unit, at);
    }
    movers[at]?.parts.push(index);
    moverOf[index] = at;
  });
  // A hosted fastener's own share is what is left of its travel once the host's is taken away.
  for (let index = 0; index < count; index++) {
    const host = hostOf[index] ?? -1;
    for (let k = 0; k < 3; k++) own[index * 3 + k] = (full[index * 3 + k] ?? 0) - (host < 0 ? 0 : (full[host * 3 + k] ?? 0));
    const mover = movers[moverOf[index] ?? -1];
    if (host < 0 || !mover) continue;
    mover.host = moverOf[host] ?? -1;
    mover.travel = Math.hypot(own[index * 3] ?? 0, own[index * 3 + 1] ?? 0, own[index * 3 + 2] ?? 0);
  }

  // Gaps in the layer numbers (1, 2, 5) would be dead time on the slider, so layers are ranked.
  const layers = [...new Set(movers.map((mover) => mover.layer))].sort((a, b) => a - b);
  // In a layer the screws that ride with a part set off first (they have to be out before that
  // part lifts, see below), then everything else, each group in the order of the parts list.
  const inLayers = layers.map((layer) => {
    const inLayer = movers.filter((mover) => mover.layer === layer);
    return [...inLayer.filter((mover) => mover.host >= 0), ...inLayer.filter((mover) => mover.host < 0)];
  });
  const turnsOf = inLayers.map((inLayer) => turnsIn(inLayer, parts, full));
  const leaders = findLeaders(movers, inLayers, turnsOf, parts, full);
  // A layer's stretch is as long as its longest move (with two floors for layers of short moves).
  const reach = inLayers.map((inLayer) => Math.max(...inLayer.map((mover) => mover.travel)));
  const longest = Math.max(...reach, 0);
  const weight: number[] = [];
  for (const far of reach) weight.push(Math.max(far, longest * SEEN_LAYER, (weight[weight.length - 1] ?? 0) * SHORT_LAYER));
  // Each layer sets off LAYER_LEAD of the way through the one before it; the last one ends at 1.
  const whole = weight.reduce((sum, value, rank) => sum + (rank < weight.length - 1 ? value * LAYER_LEAD : value), 0);
  let layerStart = 0;
  inLayers.forEach((inLayer, rank) => {
    const stretch = whole > 0 ? (weight[rank] ?? 0) / whole : 1;
    const turnOf = turnsOf[rank] ?? [];
    const turns = Math.max(0, ...turnOf) + 1;
    const many = turns > 1;
    const span = many ? 1 - STAGGER : 1;
    inLayer.forEach((mover, order) => {
      let wait = many ? ((turnOf[order] ?? 0) / (turns - 1)) * STAGGER : 0;
      let lasts = span;
      if (mover.host >= 0) {
        // A screw that rides with a part is out of its hole by the time the next layer (the
        // earliest its host can be in) sets off: the last of many such screws leave together.
        wait = Math.min(wait, Math.max(0, LAYER_LEAD - span));
        lasts = Math.min(span, LAYER_LEAD - wait);
      }
      mover.start = layerStart + wait * stretch;
      mover.span = lasts * stretch;
    });
    layerStart += stretch * LAYER_LEAD;
  });
  return { count, full, own, moverOf, hostOf, movers, layers, leaders, progress: new Float64Array(movers.length) };
}

/** The box round every part of a piece when assembled (six numbers), or null when a part of it has none. */
function boxOfMover(mover: Mover, parts: readonly ExplodeSource[]): number[] | null {
  const all = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const index of mover.parts) {
    const box = boxOf(parts[index]);
    if (!box) return null;
    for (let k = 0; k < 3; k++) {
      all[k] = Math.min(all[k] ?? 0, box[k] ?? 0);
      all[k + 3] = Math.max(all[k + 3] ?? 0, box[k + 3] ?? 0);
    }
  }
  return all;
}

/**
 * Finds the pieces that lead others, and gives each its own share of the way (`travel`) and the
 * list of what it leads. A piece follows another when it leaves in a later layer, the same way
 * (along one of the model's axes) and not as far, and when, assembled, it lies wholly behind the
 * other and within its outline as seen along that way: it comes out through the room the other
 * left. Pieces that set off together because they travel alike and overlap (a cable plugged into
 * a board) lead the same pieces, so they still move as one. A screw that rides with a part neither
 * leads nor follows: it goes where that part goes.
 *
 * Returns the leaders, those of the last layers first.
 */
function findLeaders(movers: Mover[], inLayers: readonly (readonly Mover[])[], turnsOf: readonly (readonly number[])[], parts: readonly ExplodeSource[], full: Float64Array): number[] {
  const indexOf = new Map(movers.map((mover, at) => [mover, at]));
  const boxes = movers.map((mover) => (mover.host >= 0 ? null : boxOfMover(mover, parts)));
  /** The axis a piece travels along (0, 1 or 2) and which way (1 or -1); null when it is not along an axis. */
  const ways = movers.map((mover) => {
    const at = (mover.parts[0] ?? 0) * 3;
    const far = Math.hypot(full[at] ?? 0, full[at + 1] ?? 0, full[at + 2] ?? 0);
    if (!(far > 0)) return null;
    for (let k = 0; k < 3; k++) if (Math.abs(full[at + k] ?? 0) / far >= ALONG_AXIS) return { axis: k, sign: (full[at + k] ?? 0) > 0 ? 1 : -1 };
    return null;
  });
  const follows = (late: number, early: number): boolean => {
    const a = boxes[early];
    const b = boxes[late];
    const wayA = ways[early];
    const wayB = ways[late];
    const lead = movers[early];
    const tail = movers[late];
    if (!a || !b || !wayA || !wayB || !lead || !tail) return false;
    if (tail.layer <= lead.layer || wayA.axis !== wayB.axis || wayA.sign !== wayB.sign || !(tail.total < lead.total - SAME_TRAVEL)) return false;
    const k = wayA.axis;
    // Wholly behind: its leading face is no further along than the other's trailing face.
    const behind = wayA.sign > 0 ? (b[k + 3] ?? 0) <= (a[k] ?? 0) + BEHIND_SLACK : (b[k] ?? 0) >= (a[k + 3] ?? 0) - BEHIND_SLACK;
    if (!behind) return false;
    for (let other = 0; other < 3; other++) {
      if (other !== k && Math.min(a[other + 3] ?? 0, b[other + 3] ?? 0) - Math.max(a[other] ?? 0, b[other] ?? 0) <= OVERLAP_MIN) return false;
    }
    return true;
  };
  // Pieces that share a turn set off together and travel alike: they lead the same pieces.
  const groups: { members: number[]; led: number[] }[] = [];
  /** Every piece that follows some other piece. */
  const followers = new Set<number>();
  inLayers.forEach((inLayer, rank) => {
    const turnOf = turnsOf[rank] ?? [];
    const byTurn = new Map<number, number[]>();
    inLayer.forEach((mover, order) => {
      if (mover.host >= 0) return;
      const at = indexOf.get(mover);
      if (at === undefined) return;
      const turn = turnOf[order] ?? order;
      const group = byTurn.get(turn);
      if (group) group.push(at);
      else byTurn.set(turn, [at]);
    });
    for (const members of byTurn.values()) {
      const led = new Set<number>();
      for (const at of members) for (let late = 0; late < movers.length; late++) if (follows(late, at)) led.add(late);
      for (const late of led) followers.add(late);
      if (led.size > 0) groups.push({ members, led: [...led].sort((a, b) => a - b) });
    }
  });
  const leaders: number[] = [];
  for (const { members, led } of groups) {
    // Only the piece at the very front of a stack leads: one that itself follows another simply
    // goes its own way in its own time. (Were every piece in a stack held back by the next, a row
    // of cards over a bracket and a board would rise in steps of different heights.)
    if (members.some((at) => followers.has(at))) continue;
    const furthest = Math.max(...led.map((late) => movers[late]?.total ?? 0));
    for (const at of members) {
      const mover = movers[at];
      if (!mover || !(mover.total > furthest)) continue;
      mover.leads = led;
      mover.rides = furthest;
      mover.travel = mover.total - furthest;
      leaders.push(at);
    }
  }
  // Last layers first: what a piece leads is worked out before the piece itself.
  return leaders.sort((a, b) => (movers[b]?.layer ?? 0) - (movers[a]?.layer ?? 0));
}

/**
 * The turn each piece of a layer sets off in: 0 first, then 1, and so on, in the order given.
 * Pieces that travel exactly alike and whose assembled boxes overlap (a cable plugged into the
 * board it leaves with) share a turn: they set off together and so stay together all the way.
 * Set off one after the other, one of them would pass through the other.
 */
function turnsIn(inLayer: readonly Mover[], parts: readonly ExplodeSource[], full: Float64Array): number[] {
  const boxes = inLayer.map((mover) => {
    if (mover.host >= 0) return null; // a screw that rides with a part keeps its own turn
    const all = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const index of mover.parts) {
      const box = boxOf(parts[index]);
      if (!box) return null;
      for (let k = 0; k < 3; k++) {
        all[k] = Math.min(all[k] ?? 0, box[k] ?? 0);
        all[k + 3] = Math.max(all[k + 3] ?? 0, box[k + 3] ?? 0);
      }
    }
    return all;
  });
  const first = inLayer.map((mover) => (mover.parts[0] ?? 0) * 3);
  // Which earlier piece each piece is tied to (itself when to none).
  const tiedTo = inLayer.map((_, order) => order);
  const head = (order: number): number => {
    let at = order;
    while ((tiedTo[at] ?? at) !== at) at = tiedTo[at] ?? at;
    return at;
  };
  // Only pieces with the same end offset can be tied, so they are sorted into piles first.
  const piles = new Map<string, number[]>();
  inLayer.forEach((_, order) => {
    if (!boxes[order]) return;
    const at = first[order] ?? 0;
    const key = `${Math.round((full[at] ?? 0) * 1e3)},${Math.round((full[at + 1] ?? 0) * 1e3)},${Math.round((full[at + 2] ?? 0) * 1e3)}`;
    const pile = piles.get(key);
    if (pile) pile.push(order);
    else piles.set(key, [order]);
  });
  for (const pile of piles.values()) {
    for (let i = 0; i < pile.length; i++) {
      for (let j = i + 1; j < pile.length; j++) {
        const a = pile[i] ?? 0;
        const b = pile[j] ?? 0;
        const boxA = boxes[a];
        const boxB = boxes[b];
        if (!boxA || !boxB || head(a) === head(b)) continue;
        let alike = true;
        let overlap = true;
        for (let k = 0; k < 3; k++) {
          if (Math.abs((full[(first[a] ?? 0) + k] ?? 0) - (full[(first[b] ?? 0) + k] ?? 0)) > SAME_TRAVEL) alike = false;
          if (Math.min(boxA[k + 3] ?? 0, boxB[k + 3] ?? 0) - Math.max(boxA[k] ?? 0, boxB[k] ?? 0) <= OVERLAP_MIN) overlap = false;
        }
        if (alike && overlap) tiedTo[Math.max(head(a), head(b))] = Math.min(head(a), head(b));
      }
    }
  }
  const turnOfHead = new Map<number, number>();
  return inLayer.map((_, order) => {
    const top = head(order);
    let turn = turnOfHead.get(top);
    if (turn === undefined) {
      turn = turnOfHead.size;
      turnOfHead.set(top, turn);
    }
    return turn;
  });
}

/** How far through its own move a mover is at blow-up amount `t`: 0 not started, 1 arrived. */
export function moverProgress(mover: Mover, t: number): number {
  if (!(t > 0)) return 0;
  if (t >= 1) return 1;
  return ease((t - mover.start) / mover.span);
}

/**
 * Every part's offset at blow-up amount `t`, three numbers per part, in the CAD frame and in
 * millimetres. `t` is clamped to 0..1. At 1 the result is exactly `full` (axis times distance).
 */
export function poseAt(plan: ExplodePlan, t: number, out: Float64Array = new Float64Array(plan.count * 3)): Float64Array {
  const progress = plan.progress;
  for (let at = 0; at < plan.movers.length; at++) {
    const mover = plan.movers[at];
    progress[at] = mover ? moverProgress(mover, t) : 0;
  }
  // A piece that leads others: its own share of the way in its own time, then as far again as
  // whatever it leads has risen. From here on its number is the share of its WHOLE way it has gone.
  for (const at of plan.leaders) {
    const mover = plan.movers[at];
    if (!mover) continue;
    let ride = 0;
    for (const late of mover.leads) {
      const far = (plan.movers[late]?.total ?? 0) * (progress[late] ?? 0);
      if (far > ride) ride = far;
    }
    const own = progress[at] ?? 0;
    if (own === 0 && ride === 0) progress[at] = 0;
    else if (own === 1 && ride >= mover.rides) progress[at] = 1; // exact, not a sum that is nearly it
    else progress[at] = Math.min(1, (mover.travel * own + ride) / mover.total);
  }
  for (let index = 0; index < plan.count; index++) {
    const at = plan.moverOf[index] ?? -1;
    const amount = at < 0 ? 0 : (progress[at] ?? 0);
    const host = plan.hostOf[index] ?? -1;
    if (host < 0) {
      for (let k = 0; k < 3; k++) {
        const slot = index * 3 + k;
        out[slot] = amount === 0 ? 0 : (plan.full[slot] ?? 0) * amount;
      }
      continue;
    }
    // A fastener and its host: out of its hole in its own time, then onward exactly in step with the host.
    const riding = progress[plan.moverOf[host] ?? -1] ?? 0;
    for (let k = 0; k < 3; k++) {
      const slot = index * 3 + k;
      if (amount === 0 && riding === 0) out[slot] = 0;
      else if (amount === 1 && riding === 1) out[slot] = plan.full[slot] ?? 0; // exact, not a sum that is nearly it
      else out[slot] = (amount === 0 ? 0 : (plan.own[slot] ?? 0) * amount) + (riding === 0 ? 0 : (plan.full[host * 3 + k] ?? 0) * riding);
    }
  }
  return out;
}

/** The pose straight from the parts' data: the one-call form of planExplode() then poseAt(). */
export function explodeOffsets(parts: readonly ExplodeSource[], t: number): Float64Array {
  return poseAt(planExplode(parts), t);
}

/** Keeps a blow-up amount inside 0..1; anything that is not a number counts as 0. */
export function clampAmount(t: number): number {
  return Number.isFinite(t) ? Math.min(1, Math.max(0, t)) : 0;
}
