/**
 * The panel while building step by step. Top to bottom: the head (which step of how many, and the
 * buttons to the lists), the banner shown while looking at another step than the saved place, the
 * step card, and at the bottom Back, the play button and Next, which never move.
 *
 * `side` is the layout with the panel beside the picture: the head has four buttons (Steps, Kit,
 * Find, More) and the slider "This step" is in the dock. Otherwise the panel is a card under the
 * picture: the head has "Move view" and "Menu" (which also holds Steps, Kit and Find), and the
 * slider sits in the card just above Back, the play button and Next.
 *
 * In a short window with the panel at the side (a phone held sideways) the head is one thin line
 * (which step of how many) and "Menu" stands in the row of Back, the play button and Next: the
 * card then has the room to show a warning with its button, the tool and the torque at once.
 *
 * While the card's title is out of sight above the card (a short card starts at its first warning,
 * see cardStart.ts), the head shows the title on one line beside the step count, cut with "..."
 * when it is longer than the line. It is for the eye: the card is named by its own title, which is
 * still the heading a screen reader finds, one line up.
 */
import type { GuidePlan } from '../guide/compile';
import type { Player } from '../player/controller';
import type { PartsFile } from '../schema/parts';
import { showDialog } from './Dialogs';
import { useFurniture } from './furniture';
import { SEARCH_ID } from './PartList';
import { PeekBanner } from './PeekBanner';
import { PrivateNote } from './PrivateNote';
import { StepScrub } from './StepBar';
import { StepCard } from './StepCard';
import { stepLow, stepTitleAway } from './state';
import { StepNav } from './StepNav';
import { PadToggle } from './ViewPad';

export function StepPanel({ player, plan, file, side }: { player: Player; plan: GuidePlan; file: PartsFile; side: boolean }) {
  const ref = useFurniture<HTMLElement>(true);
  const state = player.state.value;
  const count = plan.steps.length;
  const finished = state.showing >= count;
  const step = plan.guide.steps[state.showing];
  // A step with a warning to read and a tool or a torque to keep in view gets a taller card where the card is under the picture.
  const tall = (plan.steps[state.showing]?.gates.length ?? 0) > 0 && ((step?.tools?.length ?? 0) > 0 || (step?.torque?.length ?? 0) > 0);
  const low = side && stepLow.value;
  const titleUp = !finished && !!step && stepTitleAway.value;
  return (
    <aside class="step-panel" ref={ref} aria-label="Step by step" data-tall={tall ? 'true' : 'false'} data-low={low ? 'true' : 'false'} data-done={finished ? 'true' : 'false'}>
      <header class="step-head">
        <h1 class="step-guide">{plan.guide.title}</h1>
        <div class="step-progress">
          <p id="step-count">{finished ? `All ${count} steps done` : `Step ${state.showing + 1} of ${count}`}</p>
          {titleUp && step && (
            <p class="step-head-title" id="step-head-title" aria-hidden="true" title={step.title}>
              {step.title}
            </p>
          )}
          <progress max={count} value={Math.min(count, state.showing + 1)} aria-labelledby="step-count" data-short={titleUp ? 'true' : undefined} />
        </div>
        {low ? null : side ? (
          <div class="step-menu" role="group" aria-label="Lists and settings">
            <button type="button" id="steps-open" title="Every step of the guide (S)" onClick={() => showDialog('steps')}>
              Steps
            </button>
            <button type="button" id="kit-open" title="What is in the box (K)" onClick={() => showDialog('kit')}>
              Kit
            </button>
            <button type="button" id="find-open" title="Search for a part (/)" onClick={() => showDialog('find', SEARCH_ID)}>
              Find
            </button>
            <button type="button" id="more-open" title="The look, settings, sharing and leaving the steps (?)" onClick={() => showDialog('more')}>
              More
            </button>
          </div>
        ) : (
          <div class="step-menu">
            <PadToggle />
            <button type="button" id="more-open" title="Steps, Kit, Find, the look, settings, sharing and leaving the steps" onClick={() => showDialog('more')}>
              Menu
            </button>
          </div>
        )}
      </header>
      <PrivateNote />
      <PeekBanner player={player} />
      <StepCard player={player} plan={plan} file={file} />
      {!side && <StepScrub player={player} plan={plan} navReasons />}
      <StepNav player={player} plan={plan} reasons={side} menu={low} />
    </aside>
  );
}
