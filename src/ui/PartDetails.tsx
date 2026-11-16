/**
 * The details for the selected part: what it is called, its part number, where on the machine it
 * is, its kind, size and ids. On a wide screen it is a card in the corner. On a narrow or a short
 * one it is a compact strip (name, one line of facts, Clear) so the part stays in view, and "More"
 * opens the rest.
 *
 * When the model has step-by-step instructions the card also says where the part goes ("Goes in
 * at step 9", "Already fitted when the kit arrives") in the name the instructions use for it, and
 * has the button "Show where it goes", which looks at that step with the part selected.
 *
 * The 3D view moves in on a small part until it can be seen for what it is (a screw is drawn about
 * 24 px across), which leaves only a hand's width of the machine round it. So "Where" is given
 * three ways: in words, in the small drawing of the whole machine under them (which marks the part
 * in the colour it has in the 3D view), and by the camera's own move in from where it was.
 */
import { useEffect, useLayoutEffect } from 'preact/hooks';
import type { Engine } from '../engine/engine';
import type { GuidePlan } from '../guide/compile';
import { whereOf } from '../guide/tray';
import type { Player } from '../player/controller';
import type { PlayerState } from '../player/reduce';
import { fitDetailsCard } from './cardFit';
import { clearSelection, giveWantedFocus } from './focus';
import { useFurniture } from './furniture';
import { CLASS_LABEL, partSize, partTitle, partWhere } from './labels';
import { detailsMore, guide, selectedId } from './state';
import { WhereMap } from './WhereMap';
import { writeModule, writer } from './writeMode';

const MORE_ID = 'details-more';
export const WHERE_ID = 'where-button';
const WHERE_LINE_ID = 'where-line';
const USED_LINE_ID = 'details-used';
export const GOTO_ROW_ID = 'details-goto-row';

/** Where a part goes, as the card says it: the sentence, the short form for the button, and whether it is not in the picture yet. */
export function whereWords(plan: GuidePlan, part: number, state: Pick<PlayerState, 'mode' | 'showing'>): { line: string; short: string; waiting: boolean; name: string | null } {
  const where = whereOf(plan, part);
  const name = where.binding ? (plan.bindings.find((binding) => binding.key === where.binding)?.name ?? null) : null;
  if (where.kind === 'start') return { line: 'Already fitted when the kit arrives.', short: 'already fitted', waiting: false, name };
  const title = plan.guide.steps[where.step]?.title ?? '';
  const number = where.step + 1;
  const building = state.mode === 'build';
  if (building && where.step < state.showing) return { line: `Fitted in step ${number}: ${title}.`, short: `step ${number}`, waiting: false, name };
  if (building && where.step > state.showing) return { line: `Not fitted yet. Goes in at step ${number}: ${title}.`, short: `step ${number}`, waiting: true, name };
  return { line: `Goes in at step ${number}: ${title}.`, short: `step ${number}`, waiting: false, name };
}

/** `writing`: the card is shown in "Write the steps", where it also says which row of the draft uses the part. */
export function PartDetails({ engine, player, writing }: { engine: Engine; player: Player | null; writing?: boolean }) {
  const file = guide.value;
  const id = selectedId.value;
  const index = file && id !== null ? file.parts.findIndex((entry) => entry.id === id) : -1;
  const part = index >= 0 ? file?.parts[index] : undefined;
  const ref = useFurniture<HTMLElement>();
  const more = detailsMore.value;
  // A newly selected part starts as the short strip again.
  useEffect(() => {
    detailsMore.value = false;
  }, [id]);
  // The keyboard is put on "Show where it goes" when a part was chosen in Find (see focus.ts).
  useLayoutEffect(() => {
    giveWantedFocus();
    // A card that does not fit the roomy layout in the room it has is drawn in the tighter one.
    fitDetailsCard();
  });
  const plan = player?.plan.value ?? null;
  const goes = plan && player && index >= 0 ? whereWords(plan, index, player.state.value) : null;
  // A part that is not in the picture yet has nothing to make room for: its card is not counted among the
  // panels the camera keeps clear of, so choosing such a part does not move the view.
  const where = file && part ? partWhere(part, file) : '';
  const mode = writing ? writer.value : null;
  const used = mode && part ? mode.usedBy(part.id) : null;
  return (
    // The live region stays in the page so a screen reader announces each newly selected part.
    <div class="details-live" aria-live="polite">
      {file && part && (
        <section class="details" aria-label="Selected part" data-more={more ? 'true' : 'false'} data-goes={goes || used ? 'true' : 'false'} data-waiting={goes?.waiting ? 'true' : 'false'} ref={goes?.waiting ? undefined : ref}>
          <div class="details-head">
            <div class="details-title">
              {goes?.name && <p class="details-plain">{goes.name}</p>}
              <h2>{partTitle(part)}</h2>
              {/* Where it goes comes first: on a narrow screen the line is cut short. */}
              <p class="details-brief">{[where, part.pn, CLASS_LABEL[part.class]].filter(Boolean).join(' · ')}</p>
              {goes && player && (
                <div class="details-where">
                  <p id={WHERE_LINE_ID} class="where-line">
                    {goes.line}
                  </p>
                  <button type="button" id={WHERE_ID} class="quiet where-button" aria-describedby={WHERE_LINE_ID} title="Look at the step that fits this part (W)" onClick={() => player.where(part.id)}>
                    Show where it goes<span class="where-short">: {goes.short}</span>
                  </button>
                </div>
              )}
              {used && mode && (
                <div class="details-where">
                  <p id={USED_LINE_ID} class="where-line">
                    {used.line}
                  </p>
                  {used.row !== null && (
                    <button
                      type="button"
                      id={GOTO_ROW_ID}
                      class="quiet where-button"
                      aria-describedby={USED_LINE_ID}
                      onClick={() => {
                        // The part's card goes when its row's card arrives; the keyboard goes to the row's title.
                        const to = used.row === null ? null : mode.goToRow(used.row);
                        if (to) writeModule.peek()?.focusOn(to.focusId, 'card-title');
                      }}
                    >
                      Go to that row
                    </button>
                  )}
                </div>
              )}
            </div>
            <button type="button" class="quiet details-toggle" aria-expanded={more} aria-controls={MORE_ID} onClick={() => (detailsMore.value = !more)}>
              {more ? 'Less' : 'More'}
            </button>
            <button type="button" class="quiet" onClick={() => clearSelection(engine)}>
              Clear
            </button>
          </div>
          {/* The facts first and the drawing last: on a short window the card scrolls, and what
              is cut off at the bottom should be the drawing, not a row of facts. */}
          <div class="details-more" id={MORE_ID}>
            <dl>
              <dt>Where</dt>
              <dd>{where}</dd>
              <dt>Part number</dt>
              <dd>{part.pn ?? 'None in the CAD file'}</dd>
              <dt>Kind</dt>
              <dd>{CLASS_LABEL[part.class]}</dd>
              <dt>Size</dt>
              <dd>{partSize(part, file.geos)}</dd>
              <dt>Instance</dt>
              <dd>{part.inst ?? 'Not named'}</dd>
              <dt>Id</dt>
              <dd class="mono">{part.id}</dd>
            </dl>
            <WhereMap part={part} file={file} />
          </div>
        </section>
      )}
    </div>
  );
}
