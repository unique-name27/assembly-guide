/**
 * The lists the page shows beside the picture: what a step needs ("You need"), everything the kit
 * holds, and where a given part goes. Parts not fitted yet are never drawn; they are rows here.
 */
import type { GuidePlan, PlanBinding } from './compile';

export interface TrayRow {
  /** Binding key. */
  binding: string;
  name: string;
  pn: string | null;
  /** The real count: the pieces bound, or how many the kit holds of something with no shape. */
  qty: number;
  unit: string | null;
  found: string | null;
  numbered: boolean;
  /** The order in words, for a numbered item. */
  order: string | null;
  /** Both connectors of a cable, each as the plain name of the part and what is printed at the connector. */
  cable: { fromName: string; fromLabel: string; toName: string; toLabel: string } | null;
}

/** What a step uses, in the order written. Empty for a step number that is not in the guide. */
export function trayRows(plan: GuidePlan, step: number): TrayRow[] {
  const written = plan.guide.steps[step];
  if (!written) return [];
  const byKey = new Map<string, PlanBinding>(plan.bindings.map((binding) => [binding.key, binding]));
  const rows: TrayRow[] = [];
  for (const item of written.items) {
    const binding = byKey.get(item.use);
    if (!binding) continue;
    rows.push({
      binding: binding.key,
      name: binding.name,
      pn: binding.pn,
      qty: binding.qty,
      unit: binding.unit,
      found: binding.found,
      numbered: item.numbered === true,
      order: item.numbered === true ? (item.order ?? null) : null,
      cable: item.cable
        ? { fromName: byKey.get(item.cable.from.on)?.name ?? item.cable.from.on, fromLabel: item.cable.from.label, toName: byKey.get(item.cable.to.on)?.name ?? item.cable.to.on, toLabel: item.cable.to.label }
        : null,
    });
  }
  return rows;
}

export interface KitRow {
  binding: string;
  name: string;
  pn: string | null;
  qty: number;
  unit: string | null;
  found: string | null;
  /** -1 already fitted when the kit arrives, the step that fits it, or null for something with no shape (a step uses it, none "fits" it). */
  step: number | null;
  /** How many the kit holds under this part number in all its rows; 0 for a row with no part number. */
  samePn: number;
}

/** Every binding, in the order of the guide's list of names. */
export function kitRows(plan: GuidePlan): KitRow[] {
  const totals = new Map<string, number>();
  for (const binding of plan.bindings) if (binding.pn) totals.set(binding.pn, (totals.get(binding.pn) ?? 0) + binding.qty);
  return plan.bindings.map((binding) => ({
    binding: binding.key,
    name: binding.name,
    pn: binding.pn,
    qty: binding.qty,
    unit: binding.unit,
    found: binding.found,
    step: binding.step,
    samePn: binding.pn ? (totals.get(binding.pn) ?? 0) : 0,
  }));
}

/** Where a part goes: there from the start (step -1), or fitted by a step; and the name it goes by, if it has one. */
export function whereOf(plan: GuidePlan, part: number): { kind: 'start' | 'step'; step: number; binding: string | null } {
  const step = plan.fitAt[part] ?? -1;
  const binding = plan.bindings[plan.bindingOf[part] ?? -1]?.key ?? null;
  return step < 0 ? { kind: 'start', step: -1, binding } : { kind: 'step', step, binding };
}
