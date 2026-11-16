/**
 * Things to look at before going on, as tick boxes. They are remembered in this browser with the
 * place. They never hold anything up and never expire.
 */
import type { GuidePlan } from '../guide/compile';
import type { Player } from '../player/controller';

export function StepChecks({ player, plan, n }: { player: Player; plan: GuidePlan; n: number }) {
  const checks = plan.guide.steps[n]?.checks ?? [];
  void player.ticks.value; // drawn again whenever a box changes
  if (checks.length === 0) return null;
  const ticked = player.checks(n);
  return (
    <fieldset class="step-checks">
      <legend>Check before you go on</legend>
      {checks.map((text, index) => (
        <label key={index} class="check-row">
          <input type="checkbox" checked={ticked[index] === true} onChange={(event) => player.setCheck(n, index, event.currentTarget.checked)} />
          <span>{text}</span>
        </label>
      ))}
    </fieldset>
  );
}
