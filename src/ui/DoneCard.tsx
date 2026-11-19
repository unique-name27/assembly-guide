/**
 * What the card shows after the last step, in this order: that every step is done, in plain
 * words; every torque of the guide, row by row (only when it has any); the steps whose tick boxes
 * are not all ticked, each with a way back to it (or, when every box is ticked, one line that says
 * so); then the link to the print page and the way out of the steps. Nothing is counted or
 * rewarded, and tick boxes never hold anything up: this is a list of facts.
 *
 * It lives inside the step card (StepCard.tsx), so a long summary scrolls inside the card like any
 * long step. The keyboard lands on its heading, as it lands on a step's title.
 */
import type { GuidePlan } from '../guide/compile';
import { hasChecks, openChecks, torqueRows } from '../guide/summary';
import { TITLE_ID, type Player } from '../player/controller';
import { PrintLink } from './PrintLink';

export const DONE_TORQUE_ID = 'done-torque';
export const DONE_OPEN_ID = 'done-open';

export function DoneCard({ player, plan }: { player: Player; plan: GuidePlan }) {
  const count = plan.steps.length;
  void player.ticks.value; // drawn again whenever a box changes
  const torques = torqueRows(plan);
  const anyChecks = hasChecks(plan);
  const open = anyChecks ? openChecks(plan, (index) => player.checks(index)) : [];
  return (
    <div class="done">
      <h2 id={TITLE_ID} class="step-title" tabIndex={-1}>
        All {count} steps are done.
      </h2>
      <p class="step-text">The machine is built. Back goes over the last step again, and Steps lists them all.</p>
      {torques.length > 0 && (
        <section class="done-part" aria-labelledby={DONE_TORQUE_ID}>
          <h3 id={DONE_TORQUE_ID}>Torque values</h3>
          <ul class="done-torques">
            {torques.map((row, index) => (
              <li key={index}>
                <strong>Step {row.n}.</strong> {row.what ?? row.title}: {row.main} <span class="soft">({row.other})</span>.{row.note && <span class="soft"> {row.note}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {open.length > 0 && (
        <section class="done-part" aria-labelledby={DONE_OPEN_ID}>
          <h3 id={DONE_OPEN_ID}>Boxes not ticked</h3>
          <ul class="done-open">
            {open.map((row) => (
              <li key={row.n}>
                <span>
                  Step {row.n}, {row.title}: {row.ticked} of {row.total} ticked.
                </span>
                <button type="button" id={`done-go-${row.n}`} onClick={() => player.goTo(row.n - 1, 'list')}>
                  Go to step {row.n}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {anyChecks && open.length === 0 && <p class="done-ticked">Every box is ticked.</p>}
      <div class="done-actions">
        <PrintLink player={player} id="done-print" />
        <button type="button" id="done-leave" onClick={() => player.leave()}>
          Leave the steps and look around
        </button>
      </div>
    </div>
  );
}
