/**
 * The slider "This step": drag it (or use the arrow keys, Home and End on it) to move the pieces
 * of the step between "out" and "in place" by hand. It follows a step that is playing. While a
 * warning has not been confirmed, or when nothing in the step moves, it stays where it is and the
 * reason shows in place of its value. Beside it, "Frame this step" brings the step back into view.
 *
 * Where the slider is in the dock there is no room beside its name for a whole sentence, so it says
 * the reason in a word or two ("Waiting", "Nothing moves") and is tied to the sentence itself, which
 * is in the panel just beside it, above Back, the play button and Next.
 */
import { scrubWords } from '../player/announce';
import type { GuidePlan } from '../guide/compile';
import type { Player } from '../player/controller';
import { BACK_WHY_ID, backBlocked, PLAY_WHY_ID, playBlocked } from './StepNav';

export const SCRUB_ID = 'step-scrub';
const WHY_ID = 'step-scrub-why';

/**
 * `navReasons`: this line also carries the reasons of Back and the play button (where the panel is
 * a card under the picture and they have no line of their own).
 */
export function StepScrub({ player, plan, navReasons = false }: { player: Player; plan: GuidePlan; navReasons?: boolean }) {
  const state = player.state.value;
  const blocked = playBlocked(state, plan);
  // The live moment: this is the one control that follows a play frame by frame.
  const t = blocked ? (state.showing >= plan.steps.length || !state.held ? 1 : 0) : player.live.value.t;
  const percent = Math.round(t * 100);
  const words = blocked ?? scrubWords(plan, state.showing, t);
  // In the dock: the reason in a word or two; the sentence is beside the play button.
  const short = blocked === null ? null : state.showing >= plan.steps.length ? 'Finished' : state.held ? 'Waiting' : 'Nothing moves';
  const shown = navReasons || short === null ? words : short;
  const whyId = navReasons ? PLAY_WHY_ID : WHY_ID;
  const backWhy = navReasons ? backBlocked(state) : null;
  return (
    <div class="explode-slide step-scrub">
      <label for={SCRUB_ID}>This step</label>
      <span class="explode-amount">
        {backWhy && <span id={BACK_WHY_ID}>{backWhy} </span>}
        {/* The value in words is for the eye; the slider's own value text carries it for a screen reader. */}
        <span id={whyId} aria-hidden={blocked ? undefined : 'true'}>
          {shown}
        </span>
      </span>
      <input
        id={SCRUB_ID}
        type="range"
        min="0"
        max="100"
        step="1"
        value={percent}
        aria-valuetext={blocked ? `Not available. ${blocked}` : words}
        aria-disabled={blocked ? 'true' : undefined}
        aria-describedby={blocked ? (navReasons ? whyId : `${WHY_ID} ${PLAY_WHY_ID}`) : undefined}
        onInput={(event) => {
          if (blocked) event.currentTarget.value = String(percent); // it snaps back
          else player.seek(Number(event.currentTarget.value) / 100);
        }}
      />
    </div>
  );
}

export function FrameButton({ player }: { player: Player }) {
  return (
    <button type="button" id="step-frame" class="step-frame" title="Bring what is built and the piece in hand back into view (F)" onClick={() => player.frame()}>
      Frame this step
    </button>
  );
}
