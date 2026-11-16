/**
 * Back, the play button and Next: the same three elements, at the same place and the same size, on
 * every step. One that has nothing to do stays where it is, marked unavailable, with the reason in
 * words beside it: on the line above the three where the panel stands beside the picture, and on
 * the slider's line (just above) where the panel is a card under the picture, to save the card a line.
 *
 * Next never walks past a warning that has not been confirmed: it points at the warning instead
 * (see player/reduce.ts). A held Enter does not press again and again. The sentence that says so,
 * and "Skip this step" (the one way on without reading), then show in a row of their own just
 * above the three buttons, which keep their place. They are here and not in the warning's box so
 * that the card does not grow: the warning, the tool and the torque stay in view.
 */
import type { GuidePlan } from '../guide/compile';
import type { Player } from '../player/controller';
import { movesAt, READ_FIRST, type PlayerState } from '../player/reduce';
import { oncePerPress, pressUnless } from './controls';
import { showDialog } from './Dialogs';

export const BACK_WHY_ID = 'step-back-why';
/** The sentence that says why the play button, the slider (and, on the finished card, Next) have nothing to do. */
export const PLAY_WHY_ID = 'step-play-why';

export const NUDGE_ID = 'step-nudge';
export const NUDGE_TEXT = 'Read the warning before you go on. If you are not doing this step, choose Skip this step.';
export const SKIP_ID = 'step-skip';

/** What the play button says. */
export function playLabel(state: PlayerState): string {
  if (state.playing) return 'Pause';
  if (state.reduced) return state.t >= 1 ? 'Show out' : 'Show in place';
  return state.t >= 1 ? 'Replay' : 'Play';
}

/** Why the play button and the slider have nothing to do on this step, or null when they have. */
export function playBlocked(state: PlayerState, plan: GuidePlan): string | null {
  if (state.showing >= plan.steps.length) return 'The guide is finished.';
  if (state.held) return READ_FIRST;
  if (!movesAt(plan, state.showing)) return 'Nothing moves in this step.';
  return null;
}

/** Why Back has nothing to do, or null when it has. */
export const backBlocked = (state: PlayerState): string | null => (state.showing <= 0 ? 'This is the first step.' : null);

/**
 * `reasons`: false when the reasons are shown somewhere else (on the slider's line), under the same ids.
 * `menu`: true in a short window with the panel at the side, where "Menu" (Steps, Kit, Find, the look,
 * settings, sharing and leaving the steps) stands first in the row instead of in a row of the head.
 */
export function StepNav({ player, plan, reasons = true, menu = false }: { player: Player; plan: GuidePlan; reasons?: boolean; menu?: boolean }) {
  const state = player.state.value;
  const count = plan.steps.length;
  const finished = state.showing >= count;
  const backWhy = backBlocked(state);
  const playWhy = playBlocked(state, plan);
  return (
    <div class="step-nav" data-nudged={state.nudged ? 'true' : 'false'}>
      {reasons && (
        <p class="step-why">
          {backWhy && <span id={BACK_WHY_ID}>{backWhy} </span>}
          {playWhy && <span id={PLAY_WHY_ID}>{playWhy}</span>}
        </p>
      )}
      {state.nudged && (
        <div class="step-nudge">
          <p id={NUDGE_ID}>{NUDGE_TEXT}</p>
          <button type="button" id={SKIP_ID} onKeyDown={oncePerPress} onClick={() => player.skip()}>
            Skip this step
          </button>
        </div>
      )}
      <div class="step-nav-row" role="group" aria-label={menu ? 'Menu and steps' : 'Steps'} data-menu={menu ? 'true' : 'false'}>
        {menu && (
          <button type="button" id="more-open" title="Steps, Kit, Find, the look, settings, sharing and leaving the steps" onClick={() => showDialog('more')}>
            Menu
          </button>
        )}
        <button type="button" id="step-back" aria-disabled={backWhy ? 'true' : undefined} aria-describedby={backWhy ? BACK_WHY_ID : undefined} onKeyDown={oncePerPress} onClick={pressUnless(!!backWhy, () => player.back())}>
          Back
        </button>
        <button type="button" id="step-play" aria-disabled={playWhy ? 'true' : undefined} aria-describedby={playWhy ? PLAY_WHY_ID : undefined} onKeyDown={oncePerPress} onClick={pressUnless(!!playWhy, () => player.toggle())}>
          {playWhy ? 'Play' : playLabel(state)}
        </button>
        <button
          type="button"
          id="step-next"
          class="primary"
          aria-disabled={finished ? 'true' : undefined}
          aria-describedby={finished ? PLAY_WHY_ID : state.nudged ? NUDGE_ID : undefined}
          onKeyDown={oncePerPress}
          onClick={pressUnless(finished, () => player.next())}
        >
          {state.showing === count - 1 ? 'Finish' : 'Next'}
        </button>
      </div>
    </div>
  );
}
