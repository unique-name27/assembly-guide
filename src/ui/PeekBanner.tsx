/**
 * Shown while a person is looking at another step than their place (after choosing one in Steps,
 * following a link, or "Show where it goes"): where they are looking, where their place is, and
 * the two ways on. Looking something up never moves the place by itself. A one-line notice (a link
 * that named no step of this guide) shows here too.
 */
import type { Player } from '../player/controller';
import { peekSentence } from '../player/announce';

export function PeekBanner({ player }: { player: Player }) {
  const state = player.state.value;
  if (!state.peek && !state.notice) return null;
  const { place, count, showing } = state;
  return (
    <div class="peek">
      {state.notice && <p class="peek-notice">{state.notice}</p>}
      {state.peek && (
        <>
          <p class="peek-words">{peekSentence(showing, place, count)}</p>
          <div class="peek-actions">
            <button type="button" id="peek-return" onClick={() => player.returnToPlace()}>
              {place === null ? 'Back to Look around' : place >= count ? 'Return to the end' : `Return to step ${place + 1}`}
            </button>
            <button type="button" id="peek-adopt" onClick={() => player.adopt()}>
              {place === null ? 'Start from here' : 'Continue from here'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
