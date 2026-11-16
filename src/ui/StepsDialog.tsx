/**
 * "Steps": every step of the guide in one list, under the guide's own section headings. The list
 * is one Tab stop (arrows, Home, End, and typing a step's number or the start of its title). Each
 * row says its state in words. Enter goes to the step as a look at it: the saved place does not
 * move, and the keyboard lands on the step's title.
 */
import { useRef, useState } from 'preact/hooks';
import type { GuidePlan } from '../guide/compile';
import type { Player } from '../player/controller';
import { unreadGates, type PlayerState } from '../player/reduce';
import { closeDialog, DialogFrame } from './Dialogs';
import { useListKeys } from './listbox';

/** A row's state in words: "on screen", "your place", "done", "warning not read". Several are joined with commas. */
export function stepStatus(plan: GuidePlan, state: Pick<PlayerState, 'showing' | 'place' | 'acks'>, n: number): string {
  const words: string[] = [];
  if (n === state.showing) words.push('on screen');
  if (n === state.place) words.push('your place');
  if (state.place !== null && n < state.place) words.push(unreadGates(plan, n, state.acks).length > 0 ? 'warning not read' : 'done');
  return words.join(', ');
}

function StepsList({ player, plan }: { player: Player; plan: GuidePlan }) {
  const state = player.state.value;
  const count = plan.steps.length;
  const [active, setActive] = useState(Math.min(state.showing, count - 1));
  const list = useRef<HTMLOListElement>(null);
  const move = (index: number) => {
    setActive(index);
    list.current?.querySelector<HTMLButtonElement>(`[data-row="${index}"]`)?.focus();
  };
  // Typing "7" or "con" jumps to step 7, or to the next step whose title starts with those letters.
  const labels = plan.guide.steps.map((step, index) => `${index + 1} ${step.title}`);
  const byTitle = plan.guide.steps.map((step) => step.title);
  const onKey = useListKeys({ count, active, labels, move });
  const onTitleKey = useListKeys({ count, active, labels: byTitle, move });
  const choose = (n: number) => {
    closeDialog();
    player.goTo(n, 'list');
  };
  return (
    <ol
      class="pick-list steps-list"
      ref={list}
      onKeyDown={(event) => {
        // A digit looks for the step's number; a letter looks through the titles.
        if (/^\d$/.test(event.key)) onKey(event);
        else onTitleKey(event);
      }}
    >
      {plan.guide.steps.flatMap((step, index) => {
        const status = stepStatus(plan, state, index);
        const heading = step.section ? (
          <li key={`section-${index}`} class="pick-heading">
            <h3>{step.section}</h3>
          </li>
        ) : null;
        return [
          heading,
            <li key={step.id}>
              <button
                type="button"
                class="pick-row"
                id={`steps-row-${index + 1}`}
                data-row={index}
                data-first-focus={index === active ? true : undefined}
                tabIndex={index === active ? 0 : -1}
                aria-current={index === state.showing ? 'step' : undefined}
                onFocus={() => setActive(index)}
                onClick={() => choose(index)}
              >
                <span class="pick-number">{index + 1}</span>
                <span class="pick-words">
                  <span class="pick-title">{step.title}</span>
                  {status && <span class="pick-status">{status}</span>}
                </span>
              </button>
            </li>,
        ];
      })}
    </ol>
  );
}

export function StepsDialog({ player }: { player: Player }) {
  const plan = player.plan.value;
  return (
    <DialogFrame name="steps" title="Steps">
      {plan && <StepsList player={player} plan={plan} />}
    </DialogFrame>
  );
}
