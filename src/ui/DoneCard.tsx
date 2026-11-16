/**
 * What the card shows after the last step: that every step is done, in plain words. Nothing is
 * counted or rewarded.
 */
import { TITLE_ID, type Player } from '../player/controller';

export function DoneCard({ player, count }: { player: Player; count: number }) {
  return (
    <div class="done">
      <h2 id={TITLE_ID} class="step-title" tabIndex={-1}>
        All {count} steps are done.
      </h2>
      <p class="step-text">The machine is built. Back goes over the last step again, and Steps lists them all.</p>
      <button type="button" id="done-leave" onClick={() => player.leave()}>
        Leave the steps and look around
      </button>
    </div>
  );
}
