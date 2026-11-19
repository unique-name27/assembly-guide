/**
 * Wording that the player and the print page both say, kept in one place so that the screen and
 * the paper say the same thing in the same words: the word for each kind of callout, how long and
 * how many people, what a step needs, which step fits a row of the kit, and the line about a
 * private guide. Pure: no page, no state (the print page's own test reads it in node).
 */
import type { GuidePlan } from '../guide/compile';
import type { KitRow } from '../guide/tray';
import type { Callout } from '../schema/guide';
import { times } from './controls';

/** What each callout is called, in the word that starts it. */
export const LEVEL_WORD: Record<Callout['level'], string> = { warning: 'Warning', caution: 'Caution', note: 'Note' };
/** The letter inside each mark; the mark's outline differs too (a triangle, a circle, a square). */
export const LEVEL_MARK: Record<Callout['level'], string> = { warning: '!', caution: '!', note: 'i' };

/** The rough time of the whole build: "About 50 minutes", "About 2.5 hours". */
export const minutesWords = (minutes: number): string => (minutes >= 90 ? `About ${Math.round(minutes / 30) / 2} hours` : `About ${minutes} minutes`);

/** How many people the build needs: "One person", "2 people". */
export const peopleWords = (people: number): string => (people === 1 ? 'One person' : `${people} people`);

/** How many of something: "2 x Heatsink", or with a unit "1 tube of Thermal paste". */
export const needWords = (row: { qty: number; unit: string | null; name: string }): string => (row.unit ? `${row.qty} ${row.unit} of ${row.name}` : `${times(row.qty)} ${row.name}`);

/** "Step 5", "Already fitted", or for something with no shape the step that uses it. */
export function kitStepWords(plan: GuidePlan, row: KitRow): string {
  if (row.step === -1) return 'Already fitted';
  if (row.step !== null) return `Step ${row.step + 1}`;
  const used = plan.bindings.find((binding) => binding.key === row.binding)?.usedBy ?? [];
  return used.length > 0 ? `Used in step ${used.map((step) => step + 1).join(' and ')}` : 'Not used in a step';
}

/** Said for a guide kept on this computer only (see PrivateNote.tsx). */
export const PRIVATE_NOTE = 'Private guide: it is only on this computer and is not on the public site. Do not share it.';
