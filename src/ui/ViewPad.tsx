/**
 * Buttons that move the view a step at a time: closer and further, round to the left and right,
 * higher and lower. They do what dragging and the scroll wheel do, for people who use a keyboard,
 * a switch or a touch screen. The same moves are on the arrow, plus and minus keys while the 3D
 * view has focus. They open from the "Move view" button, so they only cover the picture while
 * they are wanted; on a narrow screen the view presets are in here too.
 */
import type { ComponentChildren } from 'preact';
import { useRef } from 'preact/hooks';
import type { ViewNudge } from '../engine/camera';
import type { Engine } from '../engine/engine';
import { createRepeatGate } from '../engine/keys';
import { useFurniture } from './furniture';
import { padOpen } from './state';
import { ViewBar } from './ViewBar';

export const PAD_ID = 'view-pad';

const MOVES: { label: string; hint: string; move: ViewNudge }[] = [
  { label: 'Zoom in', hint: 'Move closer to the model (plus key)', move: { zoom: 1 } },
  { label: 'Zoom out', hint: 'Move further from the model (minus key)', move: { zoom: -1 } },
  { label: 'Turn left', hint: 'Go round the model to the left (left arrow key)', move: { turn: -1 } },
  { label: 'Turn right', hint: 'Go round the model to the right (right arrow key)', move: { turn: 1 } },
  { label: 'Tilt up', hint: 'Look from higher up, to see more of the top (up arrow key)', move: { tilt: 1 } },
  { label: 'Tilt down', hint: 'Look from lower down, to see more of the sides (down arrow key)', move: { tilt: -1 } },
];

/** The button that shows and hides the move buttons. */
export function PadToggle() {
  const open = padOpen.value;
  return (
    <button type="button" class="pad-toggle" aria-expanded={open} aria-controls={PAD_ID} title="Show or hide the buttons that zoom, turn and tilt the view" onClick={() => (padOpen.value = !open)}>
      Move view
      <span class="caret" aria-hidden="true">
        {open ? '▾' : '▴'}
      </span>
    </button>
  );
}

/**
 * `inline`: the buttons are a block of their own in the page (above the step card, where the card
 * is under the picture) instead of floating above the dock. `children` are extra buttons shown
 * with the views ("Frame this step").
 */
export function ViewPad({ engine, inline = false, children }: { engine: Engine; inline?: boolean; children?: ComponentChildren }) {
  const ref = useFurniture<HTMLDivElement>();
  // Holding Enter on a button presses it about thirty times a second. Thinning those repeats
  // keeps a held key at the same steady speed as a held arrow key in the 3D view.
  const counts = useRef(createRepeatGate()).current;
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && !counts(event.repeat, event.timeStamp)) event.preventDefault(); // no click for this repeat
  };
  return (
    <div class={inline ? 'view-pad view-pad-inline' : 'view-pad'} id={PAD_ID} role="group" aria-label="Move the view" ref={ref}>
      <ViewBar engine={engine} className="pad-views">
        {children}
      </ViewBar>
      <div class="pad-moves" onKeyDown={onKeyDown}>
        {MOVES.map((item) => (
          <button key={item.label} type="button" title={item.hint} onClick={() => engine.nudgeView(item.move)}>
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
}
