/**
 * Turns a checked guide and its bundle into a plan: which parts each name stands for, which step
 * fits each part, and for every step the pieces that move, which way they come in, how far out
 * they start and when. Worked out once per guide; the pose (pose.ts) only reads it.
 *
 * Pure: no three.js, no page. Everything is in the CAD frame and in millimetres.
 */
import type { CableEnd, GuideFile, StepItem } from '../schema/guide';
import type { Box3, PartsFile, Vec3 } from '../schema/parts';
import { arrivalDirection, startDistance } from './approach';
import { cablePath, endPosition, type CablePath } from './cablePath';
import { checkGuide, type GuideProblem } from './check';
import { indexParts, unionBox } from './resolve';
import { itemWeight, itemWindows, pieceTiming, stepDurationMs, type ItemKind } from './timeline';

export { indexParts } from './resolve';

export interface GuidePlan {
  guide: GuideFile;
  /** Number of parts in the bundle, and its corner-to-corner size in millimetres. */
  count: number;
  diag: number;
  /** Per part: -1 there from the start, else the step that fits it. */
  fitAt: Int32Array;
  /** Per part: index into `bindings`, or -1 when no binding names it. */
  bindingOf: Int32Array;
  bindings: PlanBinding[];
  steps: PlanStep[];
  /** Every cable run of the guide, in step order. */
  cables: PlanCable[];
  problems: GuideProblem[];
}

export interface PlanBinding {
  key: string;
  name: string;
  pn: string | null;
  found: string | null;
  /** Part indices, piece by piece. Empty for something with no shape. */
  pieces: number[][];
  qty: number;
  unit: string | null;
  /** -1 there from the start, the step that fits it, or null (no shape: see `usedBy`). */
  step: number | null;
  /** Steps that use it, for a binding with no shape. */
  usedBy: number[];
}

export interface PlanStep {
  index: number;
  id: string;
  /** Parts this step fits, in mover order: what `stepPoseAt` writes. */
  active: Int32Array;
  movers: PlanMover[];
  /** Indices into `plan.cables`. */
  cables: number[];
  /** Parts the camera and the "Here" mark point at when nothing in the step has a shape. */
  anchors: Int32Array;
  /** Warning keys (level 'warning') that hold this step until confirmed. */
  gates: string[];
  /** 0 when nothing moves. */
  durationMs: number;
  /**
   * `builtBox`: everything fitted before this step, where it sits (EMPTY_BOX when nothing is).
   * `sweptBox`: what this step sweeps: seats, start places, routes, anchors (EMPTY_BOX when it
   * has none of these). CAD frame.
   */
  builtBox: Box3;
  sweptBox: Box3;
  /** Parts named by the step's `hide`, `fade`, `keep`. */
  hide: Int32Array;
  fade: Int32Array;
  keep: Int32Array;
  /** Indices into `plan.problems` that are about this step. */
  problems: number[];
}

export interface PlanMover {
  /** Its parts, and where they start in `active`. One rigid piece: every part gets the same offset. */
  parts: Int32Array;
  slot: number;
  item: number;
  piece: number;
  /** 'slide' travels in a straight line; 'appear' fades in where it sits; 'cable' is a cable with a shape, which fades in as its route is drawn. */
  how: 'slide' | 'appear' | 'cable';
  /** Unit vector it arrives from, how far out it starts, and when (shares of the step, 0 to 1). */
  dir: Vec3;
  dist: number;
  begin: number;
  span: number;
  /** Index of the mover it rides on until its own turn, or -1. Always an earlier mover of the step. */
  rides: number;
  /** 1, 2, 3... for a numbered piece, else 0. */
  number: number;
  /** Its box where it sits when fitted. */
  seat: Box3;
}

export interface PlanCable {
  step: number;
  item: number;
  /** Index into `plan.bindings`. */
  binding: number;
  /** The cable's part index, or -1 when it has no shape. Its mover in the step, or -1. */
  part: number;
  mover: number;
  /** Rounded centre line with the length reached at each point; null when there is no route. */
  path: CablePath | null;
  radius: number;
  from: PlanCableEnd;
  to: PlanCableEnd;
  /** Its stretch of the step, as shares of the step. */
  begin: number;
  span: number;
}

export interface PlanCableEnd {
  at: Vec3;
  /** True when the guide gave no position, so `at` is only roughly right. */
  rough: boolean;
  /** Index into `plan.bindings` of the part that carries the connector, and that part's plain name. */
  on: number;
  onName: string;
  label: string;
}

/** A box that holds nothing: its lowest corner is above its highest. */
export const EMPTY_BOX: Box3 = [
  [Infinity, Infinity, Infinity],
  [-Infinity, -Infinity, -Infinity],
];
export const isEmptyBox = (box: Box3): boolean => box[0][0] > box[1][0] || box[0][1] > box[1][1] || box[0][2] > box[1][2];

/** Thickness of a cable drawn from its route alone when the guide gives none: its radius, millimetres. */
export const CABLE_RADIUS = 3;

const copyBox = (box: Box3): Box3 => [
  [box[0][0], box[0][1], box[0][2]],
  [box[1][0], box[1][1], box[1][2]],
];
const grow = (box: Box3, other: Box3): void => {
  for (let k = 0; k < 3; k++) {
    box[0][k] = Math.min(box[0][k] ?? 0, other[0][k] ?? 0);
    box[1][k] = Math.max(box[1][k] ?? 0, other[1][k] ?? 0);
  }
};
const growPoint = (box: Box3, point: Vec3, pad = 0): void => {
  for (let k = 0; k < 3; k++) {
    box[0][k] = Math.min(box[0][k] ?? 0, (point[k] ?? 0) - pad);
    box[1][k] = Math.max(box[1][k] ?? 0, (point[k] ?? 0) + pad);
  }
};
const shifted = (box: Box3, by: Vec3): Box3 => [
  [box[0][0] + by[0], box[0][1] + by[1], box[0][2] + by[2]],
  [box[1][0] + by[0], box[1][1] + by[1], box[1][2] + by[2]],
];
const centreOf = (box: Box3): Vec3 => [(box[0][0] + box[1][0]) / 2, (box[0][1] + box[1][1]) / 2, (box[0][2] + box[1][2]) / 2];

/**
 * Call only when checkGuide() found no failure (hand its problems over as `problems` to keep
 * them with the plan; left out, the guide is checked again here). Pure.
 */
export function compileGuide(guide: GuideFile, parts: PartsFile, problems: GuideProblem[] = checkGuide(guide, parts)): GuidePlan {
  const { partOfId, partsOfGroup } = indexParts(parts);
  const count = parts.parts.length;
  const diag = Math.hypot(parts.bbox[1][0] - parts.bbox[0][0], parts.bbox[1][1] - parts.bbox[0][1], parts.bbox[1][2] - parts.bbox[0][2]);
  const fitAt = new Int32Array(count).fill(-1);
  const bindingOf = new Int32Array(count).fill(-1);

  // ---- The names: which parts each one stands for ----
  const indexOfKey = new Map<string, number>();
  const bindings: PlanBinding[] = [];
  for (const [key, binding] of Object.entries(guide.bindings)) {
    if (key.startsWith('_')) continue;
    const pieces: number[][] = [];
    if ('pieces' in binding) {
      for (const piece of binding.pieces) {
        const indices: number[] = [];
        for (const id of typeof piece === 'string' ? [piece] : piece) {
          const part = partOfId.get(id);
          if (part !== undefined) indices.push(part);
          else indices.push(...(partsOfGroup.get(id) ?? []));
        }
        pieces.push(indices);
      }
    }
    const at = bindings.length;
    for (const piece of pieces) for (const index of piece) bindingOf[index] = at;
    indexOfKey.set(key, at);
    bindings.push({
      key,
      name: binding.name,
      pn: binding.pn ?? null,
      found: binding.found ?? null,
      pieces,
      qty: 'pieces' in binding ? pieces.length : binding.noShape.qty,
      unit: 'pieces' in binding ? null : (binding.noShape.unit ?? null),
      // Something with a shape that nothing fits is there from the start.
      step: 'pieces' in binding ? -1 : null,
      usedBy: [],
    });
  }
  const bindingOfKey = (key: string): PlanBinding | undefined => bindings[indexOfKey.get(key) ?? -1];
  const partsOfKeys = (keys: readonly string[] | undefined): Int32Array => Int32Array.from((keys ?? []).flatMap((key) => bindingOfKey(key)?.pieces.flat() ?? []));

  // ---- Which step fits what ----
  guide.steps.forEach((step, stepIndex) => {
    for (const item of step.items) {
      const binding = bindingOfKey(item.use);
      if (!binding) continue;
      if (binding.pieces.length === 0) {
        if (!binding.usedBy.includes(stepIndex)) binding.usedBy.push(stepIndex);
        continue;
      }
      binding.step = stepIndex;
      for (const piece of binding.pieces) for (const index of piece) fitAt[index] = stepIndex;
    }
  });

  // ---- The steps: pieces, directions, distances, times ----
  /** Boxes of every part in place so far, for "clear of what is built". */
  const fitted: Box3[] = [];
  const built = copyBox(EMPTY_BOX);
  parts.parts.forEach((part, index) => {
    if ((fitAt[index] ?? -1) >= 0) return;
    fitted.push(part.bbox);
    grow(built, part.bbox);
  });
  const boxOfKey = (key: string): Box3 => unionBox(parts, bindingOfKey(key)?.pieces.flat() ?? []) ?? parts.bbox;
  /** True when every part the name stands for is a fastener (and it stands for at least one). */
  const allFasteners = (binding: PlanBinding): boolean => binding.pieces.length > 0 && binding.pieces.every((piece) => piece.length > 0 && piece.every((index) => parts.parts[index]?.class === 'fastener'));
  const kindOf = (item: StepItem, binding: PlanBinding | undefined): ItemKind => {
    if (!binding) return 'none';
    if (item.cable) return 'cable';
    if (binding.pieces.length === 0) return 'none';
    if (item.numbered) return 'numbered';
    return allFasteners(binding) ? 'fasteners' : 'body';
  };

  const cables: PlanCable[] = [];
  const steps: PlanStep[] = guide.steps.map((step, stepIndex) => {
    const itemBindings = step.items.map((item) => bindingOfKey(item.use));
    const kinds = step.items.map((item, at) => kindOf(item, itemBindings[at]));
    const weights = kinds.map((kind, at) => itemWeight(kind, itemBindings[at]?.pieces.length ?? 0));
    const windows = itemWindows(weights);
    const movers: PlanMover[] = [];
    /** Per mover: where it starts, as an offset from its seat (its own way out plus that of what it rides). */
    const starts: Vec3[] = [];
    const active: number[] = [];
    const stepCables: number[] = [];
    /** Which mover of this step carries a part. */
    const moverOfPart = new Map<number, number>();
    /** Per item: its first piece's mover when the item is placed (not screwed in, not a cable), else -1. */
    const carrier: number[] = [];
    const swept = copyBox(EMPTY_BOX);
    const builtBox = copyBox(built);

    const addMover = (mover: Omit<PlanMover, 'slot'>): number => {
      const at = movers.length;
      movers.push({ ...mover, slot: active.length });
      for (const index of mover.parts) {
        active.push(index);
        moverOfPart.set(index, at);
      }
      const ridden = starts[mover.rides];
      const start: Vec3 = [mover.dir[0] * mover.dist + (ridden?.[0] ?? 0), mover.dir[1] * mover.dist + (ridden?.[1] ?? 0), mover.dir[2] * mover.dist + (ridden?.[2] ?? 0)];
      starts.push(start);
      grow(swept, mover.seat);
      grow(swept, shifted(mover.seat, start));
      return at;
    };

    step.items.forEach((item, itemIndex) => {
      const binding = itemBindings[itemIndex];
      const kind = kinds[itemIndex] ?? 'none';
      const window = windows[itemIndex] ?? [1, 1];
      carrier.push(-1);
      if (!binding) return;
      const bindingIndex = indexOfKey.get(item.use) ?? -1;

      if (item.cable) {
        const piece = binding.pieces[0] ?? [];
        const seat = unionBox(parts, piece);
        const radius = item.cable.radius ?? CABLE_RADIUS;
        const route = item.cable.route && item.cable.route.length >= 2 ? item.cable.route : undefined;
        const mover = seat ? addMover({ parts: Int32Array.from(piece), item: itemIndex, piece: 0, how: 'cable', dir: [0, 0, 0], dist: 0, begin: window[0], span: window[1] - window[0], rides: -1, number: 0, seat: copyBox(seat) }) : -1;
        const end = (side: 'from' | 'to'): PlanCableEnd => {
          const given: CableEnd = item.cable![side];
          const other: CableEnd = item.cable![side === 'from' ? 'to' : 'from'];
          // With no position given, the mark goes on the part at the spot nearest the cable (or, with no cable to go by, nearest the other end).
          const towards = seat ? centreOf(seat) : (other.at ?? centreOf(boxOfKey(other.on)));
          const place = endPosition(given, side, route, boxOfKey(given.on), towards);
          growPoint(swept, place.at);
          return { at: place.at, rough: place.rough, on: indexOfKey.get(given.on) ?? -1, onName: bindingOfKey(given.on)?.name ?? given.on, label: given.label };
        };
        if (route) for (const point of route) growPoint(swept, point, radius);
        stepCables.push(cables.length);
        cables.push({
          step: stepIndex,
          item: itemIndex,
          binding: bindingIndex,
          part: piece[0] ?? -1,
          mover,
          path: route ? cablePath(route, Math.max(6, radius * 3)) : null,
          radius,
          from: end('from'),
          to: end('to'),
          begin: window[0],
          span: window[1] - window[0],
        });
        for (const index of piece) {
          const box = parts.parts[index]?.bbox;
          if (box) fitted.push(box);
        }
        return;
      }

      if (binding.pieces.length === 0) return; // no shape: nothing to move
      // The screw rule (start just above the hole, ride the piece it holds down) is for screws only.
      // A numbered item of bigger pieces (modules, drives, power supplies) is numbered for its
      // order alone: each piece starts clear of what is built, like any other, and rides nothing.
      const fastener = kind === 'fasteners' || (kind === 'numbered' && allFasteners(binding));
      const appears = item.move?.how === 'appear';
      binding.pieces.forEach((piece, pieceIndex) => {
        const seat = unionBox(parts, piece) ?? copyBox(parts.bbox);
        const { dir } = arrivalDirection(piece, item.move, parts);
        const dist = appears ? 0 : startDistance({ box: seat, dir, diag, fitted, fastener, ...(item.move?.dist !== undefined ? { override: item.move.dist } : {}) });
        const timing = pieceTiming(kind, window, binding.pieces.length, pieceIndex);
        // A fastener waiting its turn rides the piece it holds down, when that piece went in earlier
        // in this step; else the piece placed just before it in this step; else nothing.
        let rides = -1;
        if (fastener && !appears) {
          for (const index of piece) {
            const host = parts.parts[index]?.explode?.host;
            const hostMover = typeof host === 'string' ? moverOfPart.get(partOfId.get(host) ?? -1) : undefined;
            const found = hostMover === undefined ? undefined : movers[hostMover];
            if (hostMover !== undefined && found && found.item < itemIndex && found.how === 'slide') {
              rides = hostMover;
              break;
            }
          }
          for (let earlier = itemIndex - 1; rides < 0 && earlier >= 0; earlier--) rides = carrier[earlier] ?? -1;
        }
        const at = addMover({ parts: Int32Array.from(piece), item: itemIndex, piece: pieceIndex, how: appears ? 'appear' : 'slide', dir: appears ? [0, 0, 0] : dir, dist, begin: timing.begin, span: timing.span, rides, number: item.numbered ? pieceIndex + 1 : 0, seat: copyBox(seat) });
        if (pieceIndex === 0 && kind === 'body' && !appears) carrier[itemIndex] = at;
      });
      // Only now: the pieces of one item do not stand in each other's way.
      for (const piece of binding.pieces) {
        for (const index of piece) {
          const box = parts.parts[index]?.bbox;
          if (box) fitted.push(box);
        }
      }
    });

    // Where to look when nothing in the step has a shape: the parts the step names in `at`,
    // else the parts its cables plug into.
    let anchors: Int32Array = new Int32Array(0);
    if (movers.length === 0) {
      anchors = partsOfKeys(step.at);
      if (anchors.length === 0) anchors = partsOfKeys(step.items.flatMap((item) => (item.cable ? [item.cable.from.on, item.cable.to.on] : [])));
      const box = unionBox(parts, anchors);
      if (box) grow(swept, box);
    }
    for (const index of active) {
      const box = parts.parts[index]?.bbox;
      if (box) grow(built, box);
    }
    const problemsHere: number[] = [];
    problems.forEach((problem, at) => {
      if (problem.step === step.id) problemsHere.push(at);
    });
    return {
      index: stepIndex,
      id: step.id,
      active: Int32Array.from(active),
      movers,
      cables: stepCables,
      anchors,
      gates: (step.before ?? []).filter((key) => guide.callouts[key]?.level === 'warning'),
      durationMs: stepDurationMs(weights.reduce((sum, weight) => sum + weight, 0)),
      builtBox,
      sweptBox: swept,
      hide: partsOfKeys(step.hide),
      fade: partsOfKeys(step.fade),
      keep: partsOfKeys(step.keep),
      problems: problemsHere,
    };
  });

  return { guide, count, diag, fitAt, bindingOf, bindings, steps, cables, problems };
}
