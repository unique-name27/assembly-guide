/**
 * The facts of a step, in a fixed order: what you need, the tool, the torque, which way round,
 * which side the piece comes in from, both connectors of each cable, and the order of numbered
 * fasteners in words. Everything the picture shows with a mark is also here as text. A step with
 * more than one cable numbers them: 1A and 1B are the ends of the first, 2A and 2B of the second,
 * here and on the picture alike (see markSpots() in engine/steps/marks.ts). When the picture the
 * step opens with cannot show every numbered piece (a screw hole behind a bracket that is already
 * fitted), a line "In the picture" says which numbers stay behind a part and how their marks are
 * drawn; the description of the 3D view points at the same line. It stands directly under "You
 * need", above the tool and the torque: it explains a mark that is on the picture from the moment
 * the step comes on screen, so it is read before the facts that matter only once the work starts.
 *
 * The tool and the torque are one band of their own (`facts-key`). When the card is too short to
 * show it without scrolling, the band rests along the bottom edge of the card until the card is
 * scrolled down to where it belongs, so the tool and the torque are always in view. (Only when it
 * would not lie over a warning: see StepCard.)
 */
import type { GuidePlan } from '../guide/compile';
import { trayRows } from '../guide/tray';
import { fromWords, torqueWords } from '../guide/words';
import { BEHIND_ID, behindWords } from '../player/announce';
import type { PartsFile } from '../schema/parts';
import { needWords } from './wording';

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export const KEY_FACTS_CLASS = 'facts-key';

/**
 * `behind`: the numbers of this step that stay behind a fitted part in its picture (see Engine.stepBehind).
 * `behindId`: the id of that line (the description of the 3D view points at it); the print page, which
 * shows every step at once, gives each step its own.
 */
export function StepFacts({ plan, file, n, behind = [], behindId = BEHIND_ID }: { plan: GuidePlan; file: PartsFile; n: number; behind?: readonly number[]; behindId?: string }) {
  const step = plan.guide.steps[n];
  const planned = plan.steps[n];
  if (!step || !planned) return null;
  const rows = trayRows(plan, n);
  const tools = (step.tools ?? []).map((key) => plan.guide.meta.tools[key]).filter((tool) => !!tool);
  const torques = step.torque ?? [];
  const cables = rows.filter((row) => row.cable !== null);
  const ordered = rows.filter((row) => row.numbered && row.order);
  // Only said when it is not the usual way in (straight down from above).
  const sides = [...new Set(planned.movers.filter((mover) => mover.how === 'slide').map((mover) => fromWords(mover.dir, file)))].filter((words): words is string => !!words);
  const nameOf = (key: string | undefined): string | null => (key ? (plan.bindings.find((binding) => binding.key === key)?.name ?? null) : null);
  // Only numbers this step really has (the list is the viewer's, for the step it has on show).
  const most = Math.max(0, ...planned.movers.map((mover) => mover.number));
  const hidden = behindWords(behind.filter((number) => number <= most));
  const rest = !!step.way || sides.length > 0 || cables.length > 0 || ordered.length > 0;
  return (
    <>
      {(rows.length > 0 || hidden !== null) && (
        <dl class="step-facts">
          {rows.length > 0 && (
            <div class="fact" data-fact="need">
              <dt>You need</dt>
              <dd>
                <ul>
                  {rows.map((row) => (
                    <li key={row.binding}>
                      <span class="need-what">{needWords(row)}</span>
                      {(row.pn || row.found) && <span class="soft"> {[row.pn, row.found].filter(Boolean).join(' · ')}</span>}
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
          )}
          {hidden !== null && (
            <div class="fact" data-fact="behind">
              <dt>In the picture</dt>
              <dd id={behindId}>{hidden}</dd>
            </div>
          )}
        </dl>
      )}
      {(tools.length > 0 || torques.length > 0) && (
        <dl class={`step-facts ${KEY_FACTS_CLASS}`}>
          {tools.length > 0 && (
            <div class="fact" data-fact="tool">
              <dt>{tools.length === 1 ? 'Tool' : 'Tools'}</dt>
              <dd>
                <ul>
                  {tools.map((tool) => (
                    <li key={tool.name}>{tool.name}</li>
                  ))}
                </ul>
              </dd>
            </div>
          )}
          {torques.length > 0 && (
            <div class="fact" data-fact="torque">
              <dt>Tighten to</dt>
              <dd>
                <ul>
                  {torques.map((torque, index) => {
                    const words = torqueWords(torque);
                    const what = nameOf(torque.on);
                    return (
                      <li key={index}>
                        <strong>{words.main}</strong> <span class="soft">({words.other})</span>
                        {what && torques.length > 1 && <span> for the {what}</span>}
                        {torque.note && <span class="soft"> {torque.note}</span>}
                      </li>
                    );
                  })}
                </ul>
              </dd>
            </div>
          )}
        </dl>
      )}
      {rest && (
        <dl class="step-facts">
          {step.way && (
            <div class="fact" data-fact="way">
              <dt>Which way round</dt>
              <dd>{step.way}</dd>
            </div>
          )}
          {sides.length > 0 && (
            <div class="fact" data-fact="side">
              <dt>Comes in</dt>
              <dd>{capital(sides.join('; '))}</dd>
            </div>
          )}
          {cables.map((row, at) =>
            row.cable ? (
              <div key={row.binding} class="fact cable-ends" data-fact="cable">
                {cables.length > 1 && (
                  <dt class="cable-name">
                    {at + 1}. {row.name}
                  </dt>
                )}
                <dt>
                  <span class="end-mark" data-end="a" aria-hidden="true">
                    {cables.length > 1 ? at + 1 : ''}A
                  </span>
                  <span class="visually-hidden">{cables.length > 1 ? at + 1 : ''}A, </span>From
                </dt>
                <dd data-end="from">
                  {row.cable.fromName}, {row.cable.fromLabel}
                </dd>
                <dt>
                  <span class="end-mark" data-end="b" aria-hidden="true">
                    {cables.length > 1 ? at + 1 : ''}B
                  </span>
                  <span class="visually-hidden">{cables.length > 1 ? at + 1 : ''}B, </span>To
                </dt>
                <dd data-end="to">
                  {row.cable.toName}, {row.cable.toLabel}
                </dd>
              </div>
            ) : null,
          )}
          {ordered.map((row) => (
            <div key={row.binding} class="fact" data-fact="order">
              <dt>Order</dt>
              <dd>{row.order}</dd>
            </div>
          ))}
        </dl>
      )}
    </>
  );
}
