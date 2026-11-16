/**
 * "Kit": what is in the box, one row for each name the instructions use, with how many, the part
 * number and the step that fits it (or "Already fitted"). Parts that are not fitted yet are never
 * drawn in the picture; this list is where they are.
 *
 * Pressing a row only chooses it. The foot then says where in the kit to find it, and the button
 * "Show where it goes" looks at the step that fits it.
 */
import { useRef, useState } from 'preact/hooks';
import type { GuidePlan } from '../guide/compile';
import { kitRows, type KitRow } from '../guide/tray';
import type { Player } from '../player/controller';
import { pressUnless, times } from './controls';
import { closeDialog, DialogFrame } from './Dialogs';
import { useListKeys } from './listbox';

/** "Step 5", "Already fitted", or for something with no shape the step that uses it. */
export function kitStepWords(plan: GuidePlan, row: KitRow): string {
  if (row.step === -1) return 'Already fitted';
  if (row.step !== null) return `Step ${row.step + 1}`;
  const used = plan.bindings.find((binding) => binding.key === row.binding)?.usedBy ?? [];
  return used.length > 0 ? `Used in step ${used.map((step) => step + 1).join(' and ')}` : 'Not used in a step';
}

/** A row's words: "16 x Memory module · M321R8GA0BB0-CQKZJ · Step 5", plus "40 in all" when other rows share the part number. */
export function kitRowWords(plan: GuidePlan, row: KitRow): { main: string; detail: string } {
  const main = row.unit ? `${row.qty} ${row.unit} of ${row.name}` : `${times(row.qty)} ${row.name}`;
  const detail = [row.pn, kitStepWords(plan, row), row.samePn > row.qty ? `${row.samePn} in all` : null].filter(Boolean).join(' · ');
  return { main, detail };
}

const WHY_ID = 'kit-where-why';

function KitList({ player, plan }: { player: Player; plan: GuidePlan }) {
  const rows = kitRows(plan);
  const [active, setActive] = useState(0);
  const [chosen, setChosen] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const move = (index: number) => {
    setActive(index);
    list.current?.querySelector<HTMLButtonElement>(`[data-row="${index}"]`)?.focus();
  };
  const onKey = useListKeys({ count: rows.length, active, labels: rows.map((row) => row.name), move });
  const row = rows.find((each) => each.binding === chosen) ?? null;
  return (
    <div class="kit">
      <ul class="pick-list kit-list" ref={list} onKeyDown={onKey}>
        {rows.map((each, index) => {
          const words = kitRowWords(plan, each);
          return (
            <li key={each.binding}>
              <button
                type="button"
                class="pick-row"
                data-row={index}
                data-kit={each.binding}
                data-first-focus={index === active ? true : undefined}
                tabIndex={index === active ? 0 : -1}
                aria-pressed={each.binding === chosen}
                onFocus={() => setActive(index)}
                onClick={() => setChosen(each.binding)}
              >
                <span class="pick-words">
                  <span class="pick-title">{words.main}</span>
                  <span class="pick-status">{words.detail}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div class="kit-foot">
        <p id={WHY_ID} class="kit-chosen" role="status">
          {row ? `${row.name}: ${row.found ? `look in "${row.found}"` : row.step === -1 ? 'already in the case' : 'packed with the kit'}. ${kitStepWords(plan, row)}.` : 'Choose a row first.'}
        </p>
        <button
          type="button"
          id="kit-where"
          class="primary"
          aria-disabled={row ? undefined : 'true'}
          aria-describedby={WHY_ID}
          onClick={pressUnless(!row, () => {
            if (!row) return;
            closeDialog();
            player.whereBinding(row.binding);
          })}
        >
          Show where it goes
        </button>
      </div>
    </div>
  );
}

export function KitDialog({ player }: { player: Player }) {
  const plan = player.plan.value;
  return (
    <DialogFrame name="kit" title="Kit: what is in the box">
      {plan && <KitList player={player} plan={plan} />}
    </DialogFrame>
  );
}
