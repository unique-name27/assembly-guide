/**
 * The "Look" control: three ordinary radio buttons, so Tab reaches the group and the arrow keys
 * move between the looks. The chosen one is marked with a tick, a heavier edge and bold text, not
 * by colour alone.
 */
import type { Engine } from '../engine/engine';
import { LOOKS } from '../engine/looks';
import { lookName } from './state';

export function LookPicker({ engine }: { engine: Engine }) {
  const current = lookName.value;
  return (
    <fieldset class="look-pick">
      <legend>Look</legend>
      <div class="look-options">
        {LOOKS.map((look) => (
          <label key={look.name} class="look-option" data-checked={look.name === current ? 'true' : 'false'}>
            <input type="radio" name="look" value={look.name} checked={look.name === current} onChange={() => engine.setLook(look.name)} />
            <span class="look-tick" aria-hidden="true">
              ✓
            </span>
            <span>{look.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
