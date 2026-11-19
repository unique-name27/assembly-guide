/**
 * The content of the print page: the whole guide as one document, for the screen and for paper.
 * In order: the guide's title, its time, people and number of steps, and its intro; where the guide
 * is on the web (its address and the square code a phone reads), or for a private guide the line
 * that says it is private; the tools; the kit as a table with a box to tick per row; every step
 * under its section heading; and the torque values again as a table at the end.
 *
 * Each step says, in the player's own order and the player's own words: "Step 4 of 14", the title,
 * the picture (with its marks drawn over it), the warnings, cautions and notes (each starting with
 * its word, and told apart by its edge and its mark as well as by colour), the facts (StepFacts.tsx,
 * the very component the step card uses: what you need, the tools, the torque, which way round,
 * both connectors of a cable, the order), the text, and the tick boxes as empty squares. A picture
 * that could not be drawn leaves the step complete in words.
 *
 * Headings: one h1 (the title), an h2 per part of the document (each section of the guide is one),
 * an h3 per step. Pure: it draws what it is given, with no state and no hooks, so its test renders
 * it in node.
 */
import type { StepPictureResult, PictureMark } from '../../engine/pictures';
import { HERE_LEAST_PX, HERE_PAD_PX } from '../../engine/steps/marks';
import type { GuidePlan } from '../../guide/compile';
import { torqueRows } from '../../guide/summary';
import { kitRows } from '../../guide/tray';
import type { Step } from '../../schema/guide';
import type { PartsFile } from '../../schema/parts';
import { SEEN_FROM_REAR } from '../PictureMarks';
import { StepFacts } from '../StepFacts';
import { kitStepWords, LEVEL_MARK, LEVEL_WORD, minutesWords, peopleWords, PRIVATE_NOTE } from '../wording';

/** Where the guide is on the web, for the second part of the page. */
export type PrintWhere =
  /** A private guide: no address, no code. */
  | { kind: 'private' }
  /** A published guide. `code`: the square code for the address, or null (not made yet, or the page is open from this computer only: `local`). */
  | { kind: 'link'; address: string; code: { d: string; size: number } | null; local: boolean };

/** A picture: undefined while it is still to be drawn, null when it could not be drawn. */
export type Shot<T> = T | null | undefined;

export interface PrintProps {
  plan: GuidePlan;
  file: PartsFile;
  where: PrintWhere;
  /** "Pictures" is ticked. */
  pictures: boolean;
  /** Per step (counted from 0). */
  stepShots: readonly Shot<StepPictureResult>[];
  /** Per binding key, for the rows of the kit that have a shape. */
  partShots: Readonly<Record<string, Shot<string>>>;
  /** "Each step on a new page" is ticked. */
  newPages: boolean;
}

/** How big a square of the code is drawn, in CSS pixels. */
const CODE_SQUARE_PX = 3;
/** The kit's small pictures, in CSS pixels (drawn at twice that). */
export const PART_PICTURE = { width: 56, height: 42 };

/** The binding keys of the kit rows that have a shape, with the ids of their parts: what the part pictures are drawn of. */
export function shapedRows(plan: GuidePlan, file: PartsFile): { key: string; ids: string[] }[] {
  return plan.bindings
    .filter((binding) => binding.pieces.length > 0)
    .map((binding) => ({ key: binding.key, ids: binding.pieces.flat().map((index) => file.parts[index]?.id ?? '').filter((id) => id !== '') }));
}

/** The steps in groups, each under its section heading; steps before the first heading are under "Steps". */
export function stepGroups(steps: readonly Step[]): { heading: string; steps: number[] }[] {
  const groups: { heading: string; steps: number[] }[] = [];
  steps.forEach((step, index) => {
    const last = groups[groups.length - 1];
    if (!last || step.section) groups.push({ heading: step.section ?? 'Steps', steps: [index] });
    else last.steps.push(index);
  });
  return groups;
}

/** One mark of a step's picture, drawn as the player draws it: never by colour alone. */
function Mark({ mark, width, height }: { mark: PictureMark; width: number; height: number }) {
  const x = mark.x * width;
  const y = mark.y * height;
  const dash = mark.covered ? '3 2' : undefined;
  const quiet = mark.covered ? 0.7 : 1;
  if (mark.kind === 'here') {
    const w = Math.max(HERE_LEAST_PX, (mark.width ?? 0) * width + HERE_PAD_PX);
    const h = Math.max(HERE_LEAST_PX, (mark.height ?? 0) * height + HERE_PAD_PX);
    const left = x - w / 2;
    const top = y - h / 2;
    const arm = Math.min(12, w / 3, h / 3);
    const corners = [
      `M ${left} ${top + arm} V ${top} H ${left + arm}`,
      `M ${left + w - arm} ${top} H ${left + w} V ${top + arm}`,
      `M ${left} ${top + h - arm} V ${top + h} H ${left + arm}`,
      `M ${left + w - arm} ${top + h} H ${left + w} V ${top + h - arm}`,
    ].join(' ');
    return (
      <g class="pmk-here">
        <path d={corners} class="pmk-halo" />
        <path d={corners} class="pmk-line" />
        <text x={x} y={top - 6} class="pmk-word">
          {mark.label}
        </text>
      </g>
    );
  }
  const spot = mark.spotX !== undefined && mark.spotY !== undefined ? { x: mark.spotX * width, y: mark.spotY * height } : null;
  const far = spot ? Math.hypot(spot.x - x, spot.y - y) : 0;
  const leader = spot && far > 19 ? { x1: x + ((spot.x - x) / far) * 15, y1: y + ((spot.y - y) / far) * 15, x2: spot.x - ((spot.x - x) / far) * 4, y2: spot.y - ((spot.y - y) / far) * 4 } : null;
  const filled = mark.state === 'now';
  const shape =
    mark.kind === 'end' && mark.state === 'b' ? (
      <rect x={x - 12} y={y - 12} width={24} height={24} rx={2} class={filled ? 'pmk-shape pmk-filled' : 'pmk-shape'} stroke-dasharray={dash} />
    ) : (
      <circle cx={x} cy={y} r={12} class={filled ? 'pmk-shape pmk-filled' : 'pmk-shape'} stroke-width={filled ? 3.5 : 2.5} stroke-dasharray={dash} />
    );
  return (
    <g class="pmk" data-kind={mark.kind} data-state={mark.state} opacity={quiet}>
      {leader && (
        <>
          <line {...leader} class="pmk-halo" />
          <line {...leader} class="pmk-line" />
        </>
      )}
      {spot && (mark.kind !== 'number' || far >= 15) && <circle cx={spot.x} cy={spot.y} r={3} class="pmk-dot" />}
      {shape}
      <text x={x} y={y} class={filled ? 'pmk-text pmk-text-filled' : 'pmk-text'} font-size={mark.label.length > 1 ? 10 : 12}>
        {mark.label}
      </text>
      {mark.state === 'done' && (
        <text x={x + 14} y={y - 10} class="pmk-tick">
          ✓
        </text>
      )}
    </g>
  );
}

/** The FRONT tag the player shows over the picture, with "Seen from the rear" under it when the step is seen from there. */
function FrontTag({ front, width, height }: { front: NonNullable<StepPictureResult['front']>; width: number; height: number }) {
  return (
    <g class="pmk-front" transform={`translate(${(front.x * width).toFixed(1)} ${(front.y * height).toFixed(1)})`}>
      <text x={-4} y={0} class="pmk-front-word">
        FRONT
      </text>
      <g transform={`translate(12 0) rotate(${front.angleDeg.toFixed(1)})`}>
        <path d="M -8 0 L 6 0 M 1 -6 L 8 0 L 1 6" class="pmk-line" />
      </g>
      {front.rear && (
        <text x={0} y={16} class="pmk-front-seen">
          {SEEN_FROM_REAR}
        </text>
      )}
    </g>
  );
}

/**
 * What a step's picture shows, for a screen reader: only what is in it. The pieces held out over
 * their places when the step has pieces that slide in; the dashed route and the two marked ends
 * when it lays a cable; the place marked "Here" when nothing in it has a shape. "Before anything
 * moves" only for a step that moves.
 */
export function stepPictureAlt(plan: GuidePlan, n: number, marks: readonly PictureMark[]): string {
  const step = plan.steps[n];
  const slides = step ? step.movers.filter((mover) => mover.how === 'slide').length : 0;
  const cables = step ? step.cables.length : 0;
  const shows: string[] = [];
  if (slides === 1) shows.push('the piece held out over where it goes');
  else if (slides > 1) shows.push('the pieces held out over where they go');
  if (cables === 1) shows.push('the route of the cable, dashed, with its two ends marked');
  else if (cables > 1) shows.push('the routes of the cables, dashed, with their ends marked');
  if (shows.length === 0 && marks.some((mark) => mark.kind === 'here')) shows.push('the place this step is about, marked "Here"');
  const what = shows.length > 0 ? shows.join(', and ') : 'the model, from where the step is seen';
  return (step?.durationMs ?? 0) > 0 ? `Step ${n + 1} before anything moves: ${what}.` : `Step ${n + 1}: ${what}.`;
}

/** A step's picture with its marks over it, or the line that stands in for it. */
function StepPicture({ plan, shot, n }: { plan: GuidePlan; shot: Shot<StepPictureResult>; n: number }) {
  if (shot === undefined)
    return (
      <div class="print-shot print-shot-waiting" data-shot="waiting">
        <p>The picture is still being drawn.</p>
      </div>
    );
  if (shot === null)
    return (
      <p class="print-shot-missing soft" data-shot="missing">
        The picture of this step could not be drawn. Everything it would show is in the words below.
      </p>
    );
  const width = Math.round(shot.width / shot.scale);
  const height = Math.round(shot.height / shot.scale);
  return (
    <figure class="print-shot" data-shot="drawn" style={{ aspectRatio: `${width} / ${height}` }}>
      <img src={shot.image} width={width} height={height} alt={stepPictureAlt(plan, n, shot.marks)} />
      <svg viewBox={`0 0 ${width} ${height}`} class="print-marks" aria-hidden="true" focusable="false">
        {shot.marks.map((mark, index) => (
          <Mark key={index} mark={mark} width={width} height={height} />
        ))}
        {shot.front && <FrontTag front={shot.front} width={width} height={height} />}
      </svg>
    </figure>
  );
}

/** The warnings, cautions and notes of a step, in the order the guide gives them. */
function PrintCallouts({ plan, n }: { plan: GuidePlan; n: number }) {
  const keys = (plan.guide.steps[n]?.before ?? []).filter((key) => plan.guide.callouts[key]);
  if (keys.length === 0) return null;
  return (
    <div class="print-callouts">
      {keys.map((key) => {
        const callout = plan.guide.callouts[key];
        if (!callout) return null;
        return (
          <p key={key} class="print-callout" data-level={callout.level}>
            <span class="print-callout-mark" aria-hidden="true">
              {LEVEL_MARK[callout.level]}
            </span>
            <strong>{LEVEL_WORD[callout.level]}:</strong> {callout.text}
          </p>
        );
      })}
    </div>
  );
}

function PrintStep({ plan, file, n, shot, pictures }: { plan: GuidePlan; file: PartsFile; n: number; shot: Shot<StepPictureResult>; pictures: boolean }) {
  const step = plan.guide.steps[n];
  if (!step) return null;
  const count = plan.guide.steps.length;
  // The numbers whose marks are drawn dashed on the picture: the same line the card has ("In the picture").
  const behind = pictures && shot ? shot.marks.filter((mark) => mark.kind === 'number' && mark.covered).map((mark) => Number(mark.label)) : [];
  const checks = step.checks ?? [];
  return (
    <article class="print-step" aria-labelledby={`print-step-${n + 1}`} data-step={n + 1}>
      <h3 id={`print-step-${n + 1}`} class="print-step-title">
        <span class="print-count">
          Step {n + 1} of {count}
          <span class="visually-hidden">:</span>
        </span>{' '}
        <span class="print-title-words">{step.title}</span>
      </h3>
      {pictures && <StepPicture plan={plan} shot={shot} n={n} />}
      <PrintCallouts plan={plan} n={n} />
      <StepFacts plan={plan} file={file} n={n} behind={behind} behindId={`print-behind-${n + 1}`} />
      {step.text && <p class="step-text">{step.text}</p>}
      {checks.length > 0 && (
        <div class="print-checks">
          <p class="print-checks-head">Check before you go on</p>
          <ul>
            {checks.map((text, index) => (
              <li key={index}>
                <span class="print-box" aria-hidden="true" />
                {text}
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}

function TorqueTable({ plan }: { plan: GuidePlan }) {
  const rows = torqueRows(plan);
  if (rows.length === 0) return null;
  return (
    <section class="print-part" aria-labelledby="print-torque">
      <h2 id="print-torque">Torque values</h2>
      <div class="print-scroll" role="region" aria-labelledby="print-torque">
        <table class="print-table">
          <thead>
            <tr>
              <th scope="col">Step</th>
              <th scope="col">What is tightened</th>
              <th scope="col">Torque</th>
              <th scope="col">Note</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                <td>
                  {row.n}. {row.title}
                </td>
                <td>{row.what ?? '-'}</td>
                <td class="print-nowrap">
                  <strong>{row.main}</strong> <span class="soft">({row.other})</span>
                </td>
                <td>{row.note ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function KitTable({ plan, pictures, partShots }: { plan: GuidePlan; pictures: boolean; partShots: PrintProps['partShots'] }) {
  const rows = kitRows(plan);
  if (rows.length === 0) return null;
  return (
    <section class="print-part" aria-labelledby="print-kit">
      <h2 id="print-kit">Kit: what is in the box</h2>
      <div class="print-scroll" role="region" aria-labelledby="print-kit">
        <table class="print-table print-kit">
          <thead>
            <tr>
              <th scope="col" class="print-tick-col">
                <span class="visually-hidden">Box to tick</span>
              </th>
              {pictures && (
                <th scope="col" class="print-pic-col">
                  <span class="visually-hidden">Picture</span>
                </th>
              )}
              <th scope="col">How many</th>
              <th scope="col">Name</th>
              <th scope="col">Part number</th>
              <th scope="col">Where to find it</th>
              <th scope="col">Fitted in</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const shaped = (plan.bindings[index]?.pieces.length ?? 0) > 0;
              const shot = shaped ? partShots[row.binding] : null;
              return (
                <tr key={row.binding}>
                  <td class="print-tick-col">
                    <span class="print-box" aria-hidden="true" />
                  </td>
                  {pictures && (
                    <td class="print-pic-col">
                      <span class="print-part-pic" data-shot={shot ? 'drawn' : shot === undefined ? 'waiting' : 'none'}>
                        {shot && <img src={shot} alt="" width={PART_PICTURE.width} height={PART_PICTURE.height} />}
                      </span>
                    </td>
                  )}
                  <td class="print-nowrap">{row.unit ? `${row.qty} ${row.unit}` : row.qty}</td>
                  <td>{row.name}</td>
                  <td class="print-pn">{row.pn ?? ''}</td>
                  <td>{row.found ?? ''}</td>
                  <td>{kitStepWords(plan, row)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Where({ where }: { where: PrintWhere }) {
  if (where.kind === 'private')
    return (
      <p class="print-private" role="note">
        {PRIVATE_NOTE}
      </p>
    );
  return (
    <section class="print-part print-where" aria-labelledby="print-where">
      <h2 id="print-where">Where to find this guide</h2>
      <div class="print-where-row">
        <p class="print-address">{where.address}</p>
        {where.local ? (
          <p class="soft">This page is open from this computer only, so a phone cannot open the address and no code is printed.</p>
        ) : (
          where.code && (
            <svg class="print-code" role="img" aria-label="Square code for the same address, for a phone's camera." viewBox={`0 0 ${where.code.size} ${where.code.size}`} width={where.code.size * CODE_SQUARE_PX} height={where.code.size * CODE_SQUARE_PX} shape-rendering="crispEdges">
              <rect width={where.code.size} height={where.code.size} fill="#ffffff" />
              <path d={where.code.d} fill="#000000" />
            </svg>
          )
        )}
      </div>
    </section>
  );
}

export function PrintDocument({ plan, file, where, pictures, stepShots, partShots, newPages }: PrintProps) {
  const { meta, title } = plan.guide;
  const tools = Object.entries(meta.tools).filter(([key]) => !key.startsWith('_'));
  return (
    <div class="print-doc" data-pages={newPages ? 'each' : 'flow'}>
      <header class="print-head">
        <h1 id="print-title">{title}</h1>
        <dl class="print-facts">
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
            <dd>{plan.steps.length}</dd>
          </div>
        </dl>
        {meta.intro && <p class="print-intro">{meta.intro}</p>}
      </header>
      <Where where={where} />
      {tools.length > 0 && (
        <section class="print-part" aria-labelledby="print-tools">
          <h2 id="print-tools">Tools you need</h2>
          <ul class="print-tools">
            {tools.map(([key, tool]) => (
              <li key={key}>
                {tool.name}
                {tool.note && <span class="soft"> {tool.note}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
      <KitTable plan={plan} pictures={pictures} partShots={partShots} />
      {stepGroups(plan.guide.steps).map((group) => (
        <section key={group.steps[0]} class="print-part print-group" aria-labelledby={`print-group-${(group.steps[0] ?? 0) + 1}`}>
          <h2 id={`print-group-${(group.steps[0] ?? 0) + 1}`}>{group.heading}</h2>
          {group.steps.map((n) => (
            <PrintStep key={n} plan={plan} file={file} n={n} shot={stepShots[n]} pictures={pictures} />
          ))}
        </section>
      ))}
      <TorqueTable plan={plan} />
    </div>
  );
}
