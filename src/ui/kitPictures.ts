/**
 * What the Kit's small pictures are drawn of, and how big (see KitDialog.tsx). Pure, so it is
 * tested without a page.
 */
import type { GuidePlan } from '../guide/compile';

/** The box of a row's picture, in CSS pixels: it fits inside a row of 44 px. The picture is drawn at twice that. */
export const KIT_PICTURE = { width: 44, height: 33 };

/** The ids of the parts of a name of the guide (every piece of it), in the engine's order; empty for something with no shape. */
export function kitPartIds(plan: GuidePlan, partIds: readonly string[], key: string): string[] {
  const binding = plan.bindings.find((each) => each.key === key);
  if (!binding) return [];
  return binding.pieces
    .flat()
    .map((index) => partIds[index] ?? '')
    .filter((id) => id !== '');
}
