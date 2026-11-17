/**
 * The sentences the page says aloud (one polite live region, written on events, never per frame)
 * and the words of the slider "This step". Pure functions of the plan: the same step always reads
 * the same. Steps are counted from 0 going in and from 1 in the words.
 */
import type { GuidePlan } from '../guide/compile';
import { numberedAt, type NumberedNow } from '../guide/pose';
import { trayRows, type TrayRow } from '../guide/tray';
import { torqueWords } from '../guide/words';

/** "9 Screw M3 x 4 mm", "1 syringe of Thermal paste". */
export function needWords(row: Pick<TrayRow, 'qty' | 'unit' | 'name'>): string {
  return row.unit ? `${row.qty} ${row.unit} of ${row.name}` : `${row.qty} ${row.name}`;
}

const sentence = (text: string): string => (/[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

/**
 * What is said on arriving at a step: its number, its title, what it needs, the tool and the
 * torque, and both connectors of each cable. With a warning that has not been confirmed it leads
 * with the warning and ends with what to do about it.
 */
export function stepSentence(plan: GuidePlan, n: number, held: boolean): string {
  const step = plan.guide.steps[n];
  const count = plan.steps.length;
  if (!step) return doneSentence(count);
  const parts: string[] = [];
  if (held) {
    for (const key of plan.steps[n]?.gates ?? []) {
      const callout = plan.guide.callouts[key];
      if (callout) parts.push(`Warning: ${sentence(callout.text)}`);
    }
  }
  parts.push(`Step ${n + 1} of ${count}.`, sentence(step.title));
  const rows = trayRows(plan, n);
  if (rows.length > 0) parts.push(`You need: ${rows.map(needWords).join(', ')}.`);
  const tools = (step.tools ?? []).map((key) => plan.guide.meta.tools[key]?.name).filter((name): name is string => !!name);
  if (tools.length > 0) parts.push(`${tools.length === 1 ? 'Tool' : 'Tools'}: ${tools.join('; ')}.`);
  for (const torque of step.torque ?? []) parts.push(`Tighten to ${torqueWords(torque).spoken}.`);
  const cables = rows.filter((row) => row.cable !== null);
  for (const row of cables) {
    if (!row.cable) continue;
    const lead = cables.length > 1 ? `${row.name}. ` : '';
    parts.push(`${lead}From: ${sentence(`${row.cable.fromName}, ${row.cable.fromLabel}`)} To: ${sentence(`${row.cable.toName}, ${row.cable.toLabel}`)}`);
  }
  if (held) parts.push('Read the warning, then press I have read this, to see the move.');
  return parts.join(' ');
}

/**
 * Said after the sentence of a step whose picture shows the machine from the rear, and written
 * into the description of the 3D view while it does: the words of a card ("left-hand end") are
 * written for a person standing at the front.
 */
export const SEEN_FROM_REAR_SENTENCE = 'The picture shows the machine from the rear: left and right are the other way round in it.';

/** The id of the card's line about numbers that stay behind a part; the description of the 3D view points at it too. */
export const BEHIND_ID = 'step-behind';

/**
 * The card's line for a step whose picture cannot show every numbered piece: which numbers stay
 * behind a part that is already fitted, and how their marks are drawn. Null when there is none.
 * "Number 7 is behind another part. Its mark is fainter, with a dashed edge."
 */
export function behindWords(numbers: readonly number[]): string | null {
  const sorted = [...new Set(numbers)].filter((number) => number > 0).sort((a, b) => a - b);
  const last = sorted[sorted.length - 1];
  if (last === undefined) return null;
  if (sorted.length === 1) return `Number ${last} is behind another part. Its mark is fainter, with a dashed edge.`;
  return `Numbers ${sorted.slice(0, -1).join(', ')} and ${last} are behind other parts. Their marks are fainter, with a dashed edge.`;
}

/**
 * The words of the short note on the picture itself, after the numbers (each drawn there as its
 * mark is: fainter, with a dashed edge): "7 is behind another part", "3, 7 and 9 are behind other
 * parts". The card's line (behindWords) says the same in full, and is the one that is read out.
 */
export function behindNoteWords(count: number): string {
  return count === 1 ? 'is behind another part' : 'are behind other parts';
}

/**
 * The same note in its short form, for a picture too narrow for the words above (the strip of
 * picture on a small phone, once the tag stands where the note stood): the copies of the marks and
 * this one word, "3 7 9 behind". Short enough to find room beside the tag; the card's line still
 * says it in full.
 */
export const BEHIND_NOTE_SHORT = 'behind';

/**
 * What is said on arriving at a step, whole: the step's own sentence, then (for a step shown from
 * the rear) that left and right are the other way round in the picture, then the card's line about
 * numbers that stay behind a part, led by the name the card gives it ("In the picture"). The last
 * is known only once the picture has its place (see the player: it waits for that).
 */
export function arrivalWords(words: string, rear: boolean, behind: readonly number[]): string {
  const hidden = behindWords(behind);
  return [words, ...(rear ? [SEEN_FROM_REAR_SENTENCE] : []), ...(hidden === null ? [] : [`In the picture: ${hidden}`])].join(' ');
}

/** True when step `n` has numbered pieces: only such a step can have numbers that stay behind a part. */
export function hasNumbers(plan: GuidePlan, n: number): boolean {
  return (plan.steps[n]?.movers ?? []).some((mover) => mover.number > 0);
}

export const inPlaceSentence = (n: number): string => `Step ${n + 1} is in place.`;
/** Said when the pieces of a step are put back where they start without a move being played (reduced motion: "Show out"). */
export const shownOutSentence = (n: number): string => `Step ${n + 1} is shown with its parts out.`;
/** Said when a step that was playing is stopped part of the way (the play button, Escape, or less motion asked for). */
export const pausedSentence = (n: number): string => `Step ${n + 1} is paused.`;
export const doneSentence = (count: number): string => `All ${count} steps are done.`;

/** "You are looking at step 3. Your place is step 7." `place` is null before the first start; `count` is the finished card. */
export function peekSentence(n: number, place: number | null, count: number): string {
  const looking = n >= count ? 'You are looking at the end of the guide.' : `You are looking at step ${n + 1}.`;
  const kept = place === null ? 'You have not started yet.' : place >= count ? 'Your place is the end of the guide.' : `Your place is step ${place + 1}.`;
  return `${looking} ${kept}`;
}

const NUMBERS: NumberedNow = { current: 0, done: 0, moving: false, of: 0 };

/**
 * The slider's value in words: "Parts out", "Number 3 of 9 going in", "Half way in", "In place".
 * For a step where nothing moves there is one picture, and it says so.
 */
export function scrubWords(plan: GuidePlan, n: number, t: number): string {
  const step = plan.steps[n];
  if (!step || !(step.durationMs > 0)) return 'Nothing moves';
  if (!(t > 0)) return 'Parts out';
  if (t >= 1) return 'In place';
  // A numbered fastener on its way in right now: say which. It is the one the picture marks as going in
  // (the same rule answers both, see numberedAt): the earliest that is not yet in, once it has set off.
  const now = numberedAt(plan, n, t, NUMBERS);
  if (now.current > 0 && now.moving) return `Number ${now.current} of ${now.of} going in`;
  const percent = Math.round(t * 100);
  if (percent >= 45 && percent <= 55) return 'Half way in';
  return `${Math.min(99, Math.max(1, percent))}% of the way in`;
}
