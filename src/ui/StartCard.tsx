/**
 * The way into the steps from "Look around": the button "Build it step by step" in the panel head,
 * and the start card it opens (how long, how many people, the tools, what arrives fitted), with
 * "Start at step 1" and, when a place was saved in this browser, "Continue at step 7". The page
 * never jumps to a saved place by itself. Under them, the link "Print the steps" (PrintLink.tsx).
 * Before them, "Kit: what is in the box" opens the kit (KitDialog.tsx); closing it comes back here.
 */
import type { GuidePlan } from '../guide/compile';
import { kitRows } from '../guide/tray';
import type { Player } from '../player/controller';
import type { ResumePoint } from '../player/stores';
import { closeDialog, DialogFrame, showDialog } from './Dialogs';
import { openKitFromStart, START_KIT_ID } from './KitDialog';
import { PrintLink } from './PrintLink';
import { minutesWords, peopleWords } from './wording';

export const BUILD_ID = 'build-open';

/** What the button into the steps says. */
export function buildLabel(resume: ResumePoint | null, count: number): string {
  if (resume?.state !== 'found') return 'Build it step by step';
  return resume.n >= count ? 'Go over the steps again' : `Continue at step ${resume.n + 1}`;
}

export function BuildButton({ player }: { player: Player }) {
  const plan = player.plan.value;
  if (!plan) return null;
  return (
    <button type="button" id={BUILD_ID} class="build-open" onClick={() => showDialog('start')}>
      {buildLabel(player.resume.value, plan.steps.length)}
    </button>
  );
}


function StartBody({ player, plan }: { player: Player; plan: GuidePlan }) {
  const { meta, title } = plan.guide;
  const count = plan.steps.length;
  const resume = player.resume.value;
  const tools = Object.entries(meta.tools).filter(([key]) => !key.startsWith('_'));
  const fitted = kitRows(plan).filter((row) => row.step === -1);
  const place = resume?.state === 'found' ? resume.n : null;
  const placeTitle = place !== null && place < count ? plan.guide.steps[place]?.title : null;
  const go = (at: number) => {
    closeDialog();
    player.start(at);
  };
  return (
    <div class="start">
      <p class="start-title">{title}</p>
      <dl class="start-facts">
        {meta.minutes !== undefined && (
          <div>
            <dt>Time</dt>
            <dd>{minutesWords(meta.minutes)}</dd>
          </div>
        )}
        {meta.people !== undefined && (
          <div>
            <dt>People</dt>
            <dd>{peopleWords(meta.people)}</dd>
          </div>
        )}
        <div>
          <dt>Steps</dt>
          <dd>{count}</dd>
        </div>
      </dl>
      {meta.intro && <p class="start-intro">{meta.intro}</p>}
      {tools.length > 0 && (
        <section aria-labelledby="start-tools">
          <h3 id="start-tools">Tools you need</h3>
          <ul class="start-tools">
            {tools.map(([key, tool]) => (
              <li key={key}>
                {tool.name}
                {tool.note && <span class="soft"> {tool.note}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {fitted.length > 0 && (
        <details class="start-fitted">
          <summary>What arrives already fitted ({fitted.length} kinds of part)</summary>
          <ul>
            {fitted.map((row) => (
              <li key={row.binding}>
                {row.qty} x {row.name}
              </li>
            ))}
          </ul>
        </details>
      )}
      <p class="start-kit">
        <button type="button" id={START_KIT_ID} onClick={openKitFromStart}>
          Kit: what is in the box
        </button>
      </p>
      {resume?.state === 'lost' && <p class="start-note">Your place could not be found. Start at step 1 or choose a step.</p>}
      {resume?.modelChanged && resume.state === 'found' && <p class="start-note">The model was converted again since you were last here. Your place was kept: check the step before you go on.</p>}
      <div class="start-actions">
        {place !== null && (
          <button type="button" id="start-continue" class="primary" data-first-focus onClick={() => go(place)}>
            {place >= count ? 'Continue at the end: all steps done' : `Continue at step ${place + 1}: ${placeTitle ?? ''}`}
          </button>
        )}
        <button type="button" id="start-first" class={place === null ? 'primary' : undefined} data-first-focus={place === null ? true : undefined} onClick={() => go(0)}>
          Start at step 1
        </button>
      </div>
      <p class="start-print">
        <PrintLink player={player} id="start-print" />
      </p>
    </div>
  );
}

export function StartDialog({ player }: { player: Player }) {
  const plan = player.plan.value;
  return (
    <DialogFrame name="start" title="Build it step by step">
      {plan && <StartBody player={player} plan={plan} />}
    </DialogFrame>
  );
}
