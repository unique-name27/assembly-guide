/**
 * The warnings, cautions and notes of a step, above everything else in its card, in the order the
 * guide gives them. Each says what it is in a word and a shape, never by colour alone. A warning
 * has the button "I have read this"; nothing in the step moves until it is pressed. Once pressed
 * the button stays where it is and says so.
 *
 * When Next is pressed before a warning was confirmed, the warning is pointed at: the keyboard goes
 * to its heading, its box gets a heavier edge, and its button is tied to the sentence that says
 * what to do. That sentence and "Skip this step" are not in this box but just above Back, the play
 * button and Next (see StepNav.tsx): the card then stays exactly as it was, so the warning, the
 * tool and the torque are all still in view.
 */
import type { GuidePlan } from '../guide/compile';
import { WARNING_HEADING_CLASS, type Player } from '../player/controller';
import type { PlayerState } from '../player/reduce';
import type { Callout } from '../schema/guide';
import { oncePerPress, pressUnless } from './controls';
import { NUDGE_ID } from './StepNav';

const LEVEL_WORD: Record<Callout['level'], string> = { warning: 'Warning', caution: 'Caution', note: 'Note' };
/** The letter inside each mark; the mark's outline differs too (a triangle, a circle, a square). */
const LEVEL_MARK: Record<Callout['level'], string> = { warning: '!', caution: '!', note: 'i' };

/** `readHere`: the warnings confirmed while this step was on screen (their buttons read "You have read this", the others "You read this earlier"). */
export function Callouts({ player, plan, state, readHere }: { player: Player; plan: GuidePlan; state: PlayerState; readHere: ReadonlySet<string> }) {
  const step = plan.guide.steps[state.showing];
  const keys = (step?.before ?? []).filter((key) => plan.guide.callouts[key]);
  if (keys.length === 0) return null;
  const firstUnread = keys.find((key) => plan.guide.callouts[key]?.level === 'warning' && !state.acks.has(key));
  return (
    <div class="callouts">
      {keys.map((key) => {
        const callout = plan.guide.callouts[key];
        if (!callout) return null;
        const warning = callout.level === 'warning';
        const read = warning && state.acks.has(key);
        const nudged = state.nudged && key === firstUnread;
        const headingId = `callout-${key}`;
        return (
          <section key={key} class="callout" data-level={callout.level} data-unread={warning && !read ? 'true' : 'false'} data-nudged={nudged ? 'true' : 'false'} aria-labelledby={headingId}>
            <h3 id={headingId} class={WARNING_HEADING_CLASS} tabIndex={-1}>
              <span class="callout-mark" aria-hidden="true">
                {LEVEL_MARK[callout.level]}
              </span>
              {LEVEL_WORD[callout.level]}
            </h3>
            {warning && (
              <button
                type="button"
                id={`step-ack-${key}`}
                class={read ? 'callout-ack' : 'callout-ack primary'}
                aria-disabled={read ? 'true' : undefined}
                aria-describedby={nudged ? NUDGE_ID : undefined}
                onKeyDown={oncePerPress}
                onClick={pressUnless(read, () => player.ack(key))}
              >
                {read ? (readHere.has(key) ? 'You have read this' : 'You read this earlier') : 'I have read this'}
              </button>
            )}
            <p class="callout-text">{callout.text}</p>
          </section>
        );
      })}
    </div>
  );
}
