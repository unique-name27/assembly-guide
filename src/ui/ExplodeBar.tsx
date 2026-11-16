/**
 * The blow-up control: a slider that pulls the model apart and puts it back together, with a
 * button for each end and one to play the whole blow-up again. The slider is an ordinary range
 * input, so arrow keys, Page Up, Page Down, Home and End all work on it.
 */
import type { Engine } from '../engine/engine';
import { explode } from './state';

export const EXPLODE_ID = 'blow-apart';

/** The blow-up amount in words, for screen readers: the slider's value text. */
export function amountWords(amount: number): string {
  const percent = Math.round(amount * 100);
  if (percent <= 0) return 'Assembled';
  if (percent >= 100) return 'Blown apart';
  return `${percent}% apart`;
}

/**
 * The blow-up amount as shown beside the slider: always a number. At the ends the words
 * ("Assembled", "Blown apart") are already on the buttons right next to it.
 */
export function amountShown(amount: number): string {
  return `${Math.min(100, Math.max(0, Math.round(amount * 100)))}% apart`;
}

/**
 * `sliderFirst` is for a dock too narrow for one row: the slider is then drawn on a row of its own
 * above the buttons, so it also comes first in the page, and Tab moves the way the eye does.
 */
export function ExplodeBar({ engine, sliderFirst = false }: { engine: Engine; sliderFirst?: boolean }) {
  const state = explode.value;
  if (!state.available) {
    return <p class="explode-none">This guide has no blow-up yet. Converting it again adds one.</p>;
  }
  const assembled = (
    <button key="assembled" type="button" class="explode-end" title="Put every part back in place" onClick={() => engine.explodeTo(0)}>
      Assembled
    </button>
  );
  const slider = (
    <div key="slider" class="explode-slide">
      <label for={EXPLODE_ID}>Blow apart</label>
      {/* For the eye only: as a live region it would be read out at every step of a blow-up that
          is playing by itself. The slider's own value text carries the amount in words. */}
      <span class="explode-amount" aria-hidden="true">
        {amountShown(state.amount)}
      </span>
      <input
        id={EXPLODE_ID}
        type="range"
        min="0"
        max="100"
        step="1"
        value={Math.round(state.amount * 100)}
        aria-valuetext={amountWords(state.amount)}
        onInput={(event) => engine.setExplode(Number(event.currentTarget.value) / 100)}
      />
    </div>
  );
  return (
    <>
      {sliderFirst ? [slider, assembled] : [assembled, slider]}
      <button type="button" class="explode-end" title="Pull every part out to where it comes off" onClick={() => engine.explodeTo(1)}>
        Blown apart
      </button>
      <button type="button" class="explode-replay" title="Play the blow-up again from the start" onClick={() => engine.replay()}>
        Replay
      </button>
    </>
  );
}
