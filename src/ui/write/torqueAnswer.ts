/**
 * The answer an author types for a torque: a value and a unit, in a question of the review and in
 * "Edit the words". Plain values in and out; the screens draw what this says.
 *
 * The tool never fills in part of this answer that it has no ground for. The unit is chosen for
 * the author only when the text the question quotes names exactly one unit this tool knows (the
 * readers say which: Question.unit). Otherwise the list of units starts on "Choose the unit", and
 * the button that writes the torque has nothing to do until the author has chosen one. A value is
 * taken only when it is a plain number: what the readers would ask about ("06", "5-7", "1,000")
 * is not written from a field either. Before the press the page says what will be written.
 */
import { STEP_TORQUE, STEP_TORQUE_CHECK, type Question } from '../../author/questions';
import { words } from '../../author/words';
import { oneUnitOf } from '../../ingest/values';
import type { Torque } from '../../schema/guide';

export const TORQUE_UNITS: readonly Torque['unit'][] = ['Nm', 'cNm', 'in-lb', 'ft-lb', 'kgf-cm'];

/** The list of units as the page shows it: first "Choose the unit" (no unit), then each unit in the words the questions use. */
export const UNIT_CHOICES: readonly { value: string; label: string }[] = [{ value: '', label: words.unitNone }, ...TORQUE_UNITS.map((unit) => ({ value: unit, label: words.unitName(unit) }))];

/** The unit a list of units starts on: the one the question carries, or none. */
export function startUnit(unit: Torque['unit'] | null | undefined): Torque['unit'] | '' {
  return unit !== null && unit !== undefined && TORQUE_UNITS.includes(unit) ? unit : '';
}

/**
 * The unit the answer to a torque question may start on: the one unit this tool knows that the text the question quotes
 * names, when it names exactly one. A torque that could not be read carries it (Question.unit, said by the readers). A
 * torque that was read and needs a look quotes two texts, the torque's own sentence and the other one: only when the two
 * together name one unit does "another value" start on it. Null: the author chooses.
 */
export function questionUnit(question: Pick<Question, 'code' | 'unit' | 'check'> | null): Torque['unit'] | null {
  if (!question) return null;
  if (question.code === STEP_TORQUE) return question.unit ?? null;
  if (question.code === STEP_TORQUE_CHECK && question.check) return oneUnitOf(`${question.check.sentence}
${question.check.other}`);
  return null;
}

/**
 * The value an author typed, when it is a plain number above 0: "6", "0.6", "0,6". Null for
 * anything else: nothing, a number with a nought in front ("06" could be 6 or 0.6), a range, a
 * number with its unit, and "1,000" (1 or 1000).
 */
export function typedTorque(text: string): number | null {
  const typed = text.trim();
  const found = /^(0|[1-9]\d*)(?:([.,])(\d+))?$/.exec(typed);
  if (!found) return null;
  if (found[2] === ',' && found[3]?.length === 3 && found[1] !== '0') return null;
  const value = Number(typed.replace(',', '.'));
  return Number.isFinite(value) && value > 0 ? value : null;
}

export interface TorqueAnswer {
  /** The torque that would be written; null while the answer is not whole. */
  torque: { value: number; unit: Torque['unit'] } | null;
  /** Why the button has nothing to do yet; null when it can be pressed. */
  why: string | null;
  /** What will be written, said under the button before it is pressed; null while the answer is not whole. */
  will: string | null;
}

/** What a typed value and a chosen unit come to. `note`: the note that goes with the torque, said with it. */
export function torqueAnswer(text: string, unit: string, note?: string): TorqueAnswer {
  const value = typedTorque(text);
  const known = TORQUE_UNITS.find((each) => each === unit);
  if (text.trim() === '') return { torque: null, why: words.torqueNoValue, will: null };
  if (value === null) return { torque: null, why: words.torqueNotPlain, will: null };
  if (known === undefined) return { torque: null, why: words.torqueNoUnit, will: null };
  return { torque: { value, unit: known }, why: null, will: words.tells.torqueWill(words.torqueShown(value, known, note)) };
}
