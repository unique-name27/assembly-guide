/**
 * "More" (called "Menu" where the step card is under the picture): the look, "Reduce motion",
 * "Sounds" (off at first; see player/sound.ts), the single-key shortcuts and their list, "Share this step", "Print the steps", the model check and the guide check,
 * and "Leave the steps". Where the card is under the picture it also holds the way to Steps, Kit
 * and Find, which have no room in the card's head there.
 */
import type { Engine } from '../engine/engine';
import { reducedMotion } from '../engine/motion';
import type { Player } from '../player/controller';
import { closeDialog, DialogFrame, showDialog } from './Dialogs';
import { GuideCheck } from './GuideCheck';
import { LookPicker } from './LookPicker';
import { ModelCheck } from './ModelCheck';
import { SEARCH_ID } from './PartList';
import { PrintLink } from './PrintLink';
import { ShareStep } from './ShareStep';
import { openWriting } from './writeMode';

export const KEYS_ID = 'keys-list';

const KEYS: [string, string][] = [
  ['N', 'Next'],
  ['B', 'Back'],
  ['R', 'Play, pause or replay the step'],
  ['S', 'Steps'],
  ['K', 'Kit (also in Look around)'],
  ['/', 'Find a part'],
  ['W', 'Show where the selected part goes'],
  ['F', 'Frame this step'],
  ['?', 'This list'],
  ['Esc', 'Close a dialog or the move buttons; else pause; else clear the selection'],
];

export function MoreDialog({ engine, player, lists }: { engine: Engine; player: Player; lists: boolean }) {
  const settings = player.settings.value;
  const systemAsks = reducedMotion() && !settings.reduceMotion;
  return (
    <DialogFrame name="more" title={lists ? 'Menu' : 'More'}>
      <div class="more">
        {lists && (
          <div class="more-lists" role="group" aria-label="Lists">
            <button type="button" id="steps-open" data-first-focus onClick={() => showDialog('steps')}>
              Steps
            </button>
            <button type="button" id="kit-open" onClick={() => showDialog('kit')}>
              Kit
            </button>
            <button type="button" id="find-open" onClick={() => showDialog('find', SEARCH_ID)}>
              Find
            </button>
          </div>
        )}
        <LookPicker engine={engine} />
        <fieldset class="more-settings">
          <legend>Settings</legend>
          <label class="check-row">
            <input type="checkbox" id="reduce-motion" checked={settings.reduceMotion} onChange={(event) => player.setReduceMotion(event.currentTarget.checked)} />
            <span>
              Reduce motion
              <span class="soft"> The view jumps instead of gliding, and a step waits for you to show it in place.{systemAsks ? ' Your device already asks for this, so it is on.' : ''}</span>
            </span>
          </label>
          <label class="check-row">
            <input type="checkbox" id="sounds" checked={settings.sounds} onChange={(event) => player.setSounds(event.currentTarget.checked)} />
            <span>
              Sounds
              <span class="soft"> A quiet click as each piece goes in, a short tone when a step is in place, and a low sound when a step has a warning.</span>
            </span>
          </label>
          <label class="check-row">
            <input type="checkbox" id="single-keys" checked={settings.singleKeys} onChange={(event) => player.setSingleKeys(event.currentTarget.checked)} />
            <span>
              Single-key shortcuts
              <span class="soft"> The keys in the list below. Tab, Enter and Space always work.</span>
            </span>
          </label>
        </fieldset>
        <section class="more-keys" aria-labelledby={KEYS_ID}>
          <h3 id={KEYS_ID} tabIndex={-1}>
            Keys{settings.singleKeys ? '' : ' (switched off)'}
          </h3>
          <dl>
            {KEYS.map(([key, does]) => (
              <div key={key}>
                <dt>
                  <kbd>{key}</kbd>
                </dt>
                <dd>{does}</dd>
              </div>
            ))}
          </dl>
        </section>
        <ShareStep player={player} />
        <p class="more-print">
          <PrintLink player={player} id="more-print" />
        </p>
        <ModelCheck />
        <GuideCheck always />
        {/* Not while a draft is being previewed: the band above has the way back to it. */}
        {player.draft.value === null && (
          <button
            type="button"
            id="write-open"
            onClick={() => {
              closeDialog();
              openWriting();
            }}
          >
            Write or change the steps
          </button>
        )}
        <button
          type="button"
          id="leave-steps"
          class="leave"
          onClick={() => {
            closeDialog();
            player.leave();
          }}
        >
          Leave the steps
        </button>
      </div>
    </DialogFrame>
  );
}
