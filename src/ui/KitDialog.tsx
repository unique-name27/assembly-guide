/**
 * "Kit": what is in the box, one row for each name the instructions use, with how many, the part
 * number and the step that fits it (or "Already fitted"). Parts that are not fitted yet are never
 * drawn in the picture; this list is where they are.
 *
 * Pressing a row only chooses it. The foot then says where in the kit to find it, and the button
 * "Show where it goes" looks at the step that fits it.
 *
 * Each row has a small picture of its part in a box of a fixed size, drawn by the engine
 * (Engine.partPicture: off screen, nothing on the page changes) one at a time after the dialog has
 * opened, and kept for the rest of the visit. The picture says nothing the words beside it do not
 * (`alt=""`); something with no shape keeps an empty box.
 *
 * The kit can be opened before building too: from the start card ("Kit: what is in the box") and
 * by the key K in "Look around". Opened from the start card, closing it goes back to the card.
 * Opened by K with the keyboard on nothing, closing it puts the keyboard on "Build it step by step".
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Engine } from '../engine/engine';
import type { GuidePlan } from '../guide/compile';
import { kitRows, type KitRow } from '../guide/tray';
import type { Player } from '../player/controller';
import { focusStep } from '../player/keyboard';
import { pressUnless } from './controls';
import { closeDialog, DialogFrame, showDialog } from './Dialogs';
import { KIT_PICTURE, kitPartIds } from './kitPictures';
import { useListKeys } from './listbox';
import { BUILD_ID } from './StartCard';
import { openDialog } from './state';
import { kitStepWords, needWords } from './wording';

// (The words of the step column are shared with the print page.)
export { kitStepWords };

/** A row's words: "16 x Memory module · M321R8GA0BB0-CQKZJ · Step 5", plus "40 in all" when other rows share the part number. */
export function kitRowWords(plan: GuidePlan, row: KitRow): { main: string; detail: string } {
  const main = needWords(row);
  const detail = [row.pn, kitStepWords(plan, row), row.samePn > row.qty ? `${row.samePn} in all` : null].filter(Boolean).join(' · ');
  return { main, detail };
}

const WHY_ID = 'kit-where-why';
/** The start card's button into the kit: the keyboard goes back to it when the kit closes. */
export const START_KIT_ID = 'start-kit';

/** A pause between two pictures, so the page answers keys and presses while they are drawn. */
const BETWEEN_MS = 30;

/** The pictures drawn this visit, per guide plan and name: a data URL, or null when none could be drawn. */
const drawn = new WeakMap<GuidePlan, Map<string, string | null>>();
const picturesOf = (plan: GuidePlan): Map<string, string | null> => {
  let pictures = drawn.get(plan);
  if (!pictures) {
    pictures = new Map();
    drawn.set(plan, pictures);
  }
  return pictures;
};

/** Draws the pictures of the rows that have none yet, one at a time, while the list is open. Gives the pictures and rises as each one comes. */
function useKitPictures(engine: Engine, plan: GuidePlan, rows: readonly KitRow[]): Map<string, string | null> {
  const pictures = picturesOf(plan);
  const [, setCount] = useState(0);
  useEffect(() => {
    let gone = false;
    const partIds = engine.partIds();
    void (async () => {
      for (const row of rows) {
        if (gone) return;
        if (pictures.has(row.binding)) continue;
        const ids = kitPartIds(plan, partIds, row.binding);
        if (ids.length === 0) {
          pictures.set(row.binding, null);
          continue;
        }
        await new Promise((done) => window.setTimeout(done, BETWEEN_MS));
        if (gone) return;
        const shot = await engine.partPicture(ids, { width: KIT_PICTURE.width * 2, height: KIT_PICTURE.height * 2 });
        pictures.set(row.binding, shot);
        if (!gone) setCount((count) => count + 1);
      }
    })();
    return () => {
      gone = true;
    };
  }, [engine, plan, rows.length]);
  return pictures;
}

/** True while the kit was opened from the start card and is to go back there when it closes. */
let backToStart = false;

/** Opens the kit from the start card: closing it goes back to the card, with the keyboard on its Kit button. */
export function openKitFromStart(): void {
  backToStart = true;
  showDialog('kit');
}

function KitList({ engine, player, plan }: { engine: Engine; player: Player; plan: GuidePlan }) {
  const rows = kitRows(plan);
  const [active, setActive] = useState(0);
  const [chosen, setChosen] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const pictures = useKitPictures(engine, plan, rows);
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
          const picture = pictures.get(each.binding);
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
                {/* A box of a fixed size, drawn or not, so nothing moves when its picture comes. */}
                <span class="kit-picture" data-drawn={picture ? 'true' : picture === null ? 'none' : 'waiting'}>
                  {picture && <img src={picture} alt="" width={KIT_PICTURE.width} height={KIT_PICTURE.height} />}
                </span>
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
            // The step (or the part where it sits) is where the keyboard goes now, not the start card.
            backToStart = false;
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

export function KitDialog({ engine, player }: { engine: Engine; player: Player }) {
  const plan = player.plan.value;
  const closed = () => {
    if (!backToStart) {
      // Opened with the keyboard on the page itself (the key K before any control was used): the
      // browser has nothing to hand it back to, so it stays on the row in the closed dialog, which
      // is then taken off the page. It goes to the way into the steps in "Look around", or to the
      // step on screen while building.
      const active = document.activeElement;
      const lost = !active || active === document.body || active === document.documentElement || active.closest('dialog:not([open])') !== null;
      if (openDialog.peek() === null && lost) {
        if (player.state.peek().mode === 'build') focusStep();
        else document.getElementById(BUILD_ID)?.focus();
      }
      return;
    }
    backToStart = false;
    // Back to the start card, unless something else has opened meanwhile or the steps have begun.
    if (openDialog.peek() === null && player.state.peek().mode === 'look' && player.plan.peek()) showDialog('start', START_KIT_ID);
  };
  return (
    <DialogFrame name="kit" title="Kit: what is in the box" onClosed={closed}>
      {plan && <KitList engine={engine} player={player} plan={plan} />}
    </DialogFrame>
  );
}
