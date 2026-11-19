/**
 * The finished-build summary as plain data: every torque of the guide in step order, and the steps
 * whose tick boxes are not all ticked. The card after the last step (ui/DoneCard.tsx) and the
 * print page both read these, so the screen and the paper list the same rows.
 *
 * Pure: no page, no storage. The ticked boxes are handed in by whoever keeps them.
 */
import type { GuidePlan } from './compile';
import { torqueWords } from './words';

export interface TorqueRow {
  /** The step, counted from 1. */
  n: number;
  /** The step's title. */
  title: string;
  /** What is tightened: the binding's plain name, or null when the torque names none. */
  name: string | null;
  /** How many of it (the real count), or null when the torque names nothing. */
  qty: number | null;
  /** "Heatsink screws, 8": the name and how many; null when the torque names nothing. */
  what: string | null;
  /** The torque in words (see torqueWords): "0.6 N·m", "5.3 lbf·in", "0.6 newton metres". */
  main: string;
  other: string;
  spoken: string;
  /** The note that goes with it, or null. */
  note: string | null;
}

/** One row per torque of every step, in step order (and in the order each step gives them). */
export function torqueRows(plan: GuidePlan): TorqueRow[] {
  const rows: TorqueRow[] = [];
  plan.guide.steps.forEach((step, index) => {
    for (const torque of step.torque ?? []) {
      const binding = torque.on ? plan.bindings.find((each) => each.key === torque.on) : undefined;
      const words = torqueWords(torque);
      rows.push({
        n: index + 1,
        title: step.title,
        name: binding?.name ?? null,
        qty: binding?.qty ?? null,
        what: binding ? `${binding.name}, ${binding.qty}` : null,
        main: words.main,
        other: words.other,
        spoken: words.spoken,
        note: torque.note?.trim() ? torque.note.trim() : null,
      });
    }
  });
  return rows;
}

export interface OpenCheck {
  /** The step, counted from 1. */
  n: number;
  title: string;
  /** How many of its boxes are ticked, and how many it has. */
  ticked: number;
  total: number;
}

/**
 * The steps that have tick boxes of which some are not ticked, in step order. `checksOf(index)`
 * gives the boxes of the step counted from 0 (true where ticked); a box it leaves out counts as not
 * ticked.
 */
export function openChecks(plan: GuidePlan, checksOf: (index: number) => readonly boolean[]): OpenCheck[] {
  const open: OpenCheck[] = [];
  plan.guide.steps.forEach((step, index) => {
    const total = step.checks?.length ?? 0;
    if (total === 0) return;
    const boxes = checksOf(index);
    let ticked = 0;
    for (let at = 0; at < total; at++) if (boxes[at] === true) ticked++;
    if (ticked < total) open.push({ n: index + 1, title: step.title, ticked, total });
  });
  return open;
}

/** Whether the guide has any tick boxes at all. */
export const hasChecks = (plan: GuidePlan): boolean => plan.guide.steps.some((step) => (step.checks?.length ?? 0) > 0);
