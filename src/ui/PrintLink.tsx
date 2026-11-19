/**
 * "Print the steps": a real link to the print page of the open guide, in the same tab (see
 * printMode.ts). It stands on the start card, in More and on the card after the last step. While a
 * draft is previewed there is nothing published to print: the control keeps its place, says so,
 * and does nothing (as "Share this step" does).
 */
import type { Player } from '../player/controller';
import { printAddress } from './printMode';

export const PRINT_WORDS = 'Print the steps';

export function PrintLink({ player, id }: { player: Player; id: string }) {
  const plan = player.plan.value;
  if (!plan) return null;
  if (player.draft.value !== null) {
    const why = `${id}-why`;
    return (
      <span class="print-way">
        <button type="button" id={id} aria-disabled="true" aria-describedby={why} onClick={(event) => event.preventDefault()}>
          {PRINT_WORDS}
        </button>
        <span id={why} class="soft">
          A draft cannot be printed: only published steps can.
        </span>
      </span>
    );
  }
  return (
    <a class="print-link" id={id} href={printAddress(window.location.href, plan.guide.id)}>
      {PRINT_WORDS}
    </a>
  );
}
