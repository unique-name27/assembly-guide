/**
 * The way into "Write the steps", in the Look-around panel: the main button when the model has no
 * steps yet, a quiet one when it has.
 *
 * On a narrow (phone) screen the panel is a sheet whose room belongs to the parts list, so there
 * the quiet button is left out when the model has steps that can be used: the same button is then
 * in the steps' own "Menu" (see MoreDialog.tsx). A model with no steps, or with steps that cannot
 * be used, has no such menu, so it keeps the button in the sheet.
 *
 * A model whose steps are switched off (the guide failed its check, or could not be read) has the
 * button at the end of "Guide check" instead (`inCheck`): writing the steps again is the way out
 * that section is about, and a block of its own under it took the room in which the section says
 * what is wrong.
 */
import { guideLoad, narrow } from './state';
import { openWriting } from './writeMode';

/** True when the steps of the open model are switched off: its guide could not be read, or failed its check. */
export function stepsSwitchedOff(): boolean {
  const load = guideLoad.value;
  return load.state === 'unreadable' || ('problems' in load && load.problems.some((problem) => problem.level === 'fail'));
}

export function WriteWay({ hasSteps, inCheck = false }: { hasSteps: boolean; inCheck?: boolean }) {
  const load = guideLoad.value;
  if (load.state === 'loading') return null;
  if (narrow.value && hasSteps) return null;
  // One button, in one place: inside "Guide check" when the steps are switched off, else in a block of its own.
  if (stepsSwitchedOff() !== inCheck) return null;
  const none = load.state === 'none';
  return (
    <div class="write-way" data-in-check={inCheck ? 'true' : 'false'}>
      {none && <p>This model has no steps yet.</p>}
      <button type="button" id="write-open" class={none ? 'primary' : undefined} onClick={openWriting}>
        {none ? 'Write the steps' : 'Write or change the steps'}
      </button>
    </div>
  );
}
