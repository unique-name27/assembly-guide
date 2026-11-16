/**
 * The marks of a step, drawn over the 3D view with page elements (as the mark on the selected part
 * is): the number on each numbered fastener's hole, A and B on a cable's two connectors, and a
 * frame with the word "Here" round a part a step with no shape points at.
 *
 * Nothing is said by colour alone. A number still to do is an open ring; the one going in now is a
 * filled disc with a heavier ring; one that is in is the number with a tick. A is a circle and B a
 * square, as on the step card. A mark whose spot is behind one of the step's own pieces, or behind
 * the wall of the case the piece goes into, has a dashed edge and is drawn quieter: it reads as
 * behind the piece or the wall, not as printed on it. A mark
 * that stands off its spot (two cable ends close together) has a leader back to a dot on the spot.
 *
 * With them goes the bearing: the word FRONT with an arrow, at the edge of the free area, shown
 * while neither of the words on the floor is in the picture. It says which way the front of the
 * machine is in this view, which the step cards lean on ("front edge", "left-hand end"). When the
 * machine is seen from the rear the tag is always on show and says so in words under the arrow,
 * "Seen from the rear": the left and right of the card are then the other way round in the
 * picture. The same is written, for a screen reader, into the description of the 3D view. Where
 * the two lines would lie over the piece in hand (a strip of picture on a small phone), the tag is
 * the one line of words, "Seen from the rear", and the viewer puts it clear of the piece.
 *
 * Numbers that would lie over each other (nine screws in a strip of picture) stand off their holes
 * on leaders, as close cable ends do (see spreadNumbers in engine/steps/marks.ts). In a strip of
 * picture (under 240 px tall, a small phone) the numbers are also drawn smaller (data-small, see
 * steps.css): nine of the usual size would cover most of a board that is 140 px wide there.
 *
 * The marks are for the eye only: everything they say is also in the step card as text, so they
 * are hidden from screen readers and take no clicks. The elements are moved directly when the
 * engine says the marks changed (after a drawn frame, or when the view came to rest), and only then.
 */
import { useEffect, useRef } from 'preact/hooks';
import type { Bearing, Engine } from '../engine/engine';
import { HERE_LEAST_PX, HERE_PAD_PX, type StepMark } from '../engine/steps/marks';
import { SEEN_FROM_REAR_SENTENCE } from '../player/announce';

/** A leader starts this far from the middle of its mark (just outside the badge; the small numbers of a strip of picture are smaller) and ends this far short of the spot's dot. */
const LEADER_FROM_PX = 15;
const LEADER_FROM_SMALL_PX = 12;
const LEADER_TO_PX = 4;

/** What the tag says under its arrow when the machine is seen from the rear, and what the 3D view's description says then. */
export const SEEN_FROM_REAR = 'Seen from the rear';
export const SEEN_FROM_ABOVE_REAR = 'Rear at the bottom';
/** The element (in index.html, beside the 3D view's help) that describes the picture for a screen reader. */
const SEEN_ID = 'stage-seen';

/** Sets up one mark's element for what it shows now. */
function dress(element: HTMLElement, mark: StepMark): void {
  if (element.dataset.kind !== mark.kind) {
    element.dataset.kind = mark.kind;
    element.replaceChildren();
    if (mark.kind === 'here') {
      for (const corner of ['tl', 'tr', 'bl', 'br']) {
        const bracket = document.createElement('span');
        bracket.className = 'pm-corner';
        bracket.dataset.corner = corner;
        element.append(bracket);
      }
      const word = document.createElement('span');
      word.className = 'pm-word';
      element.append(word);
    } else {
      const text = document.createElement('span');
      text.className = 'pm-text';
      element.append(text);
      const tick = document.createElement('span');
      tick.className = 'pm-tick';
      tick.textContent = '✓';
      element.append(tick);
      const leader = document.createElement('span');
      leader.className = 'pm-leader';
      leader.hidden = true;
      element.append(leader);
      const dot = document.createElement('span');
      dot.className = 'pm-dot';
      dot.hidden = true;
      element.append(dot);
    }
  }
  if (element.dataset.state !== mark.state) element.dataset.state = mark.state;
  const covered = mark.covered ? '1' : '0';
  if (element.dataset.covered !== covered) element.dataset.covered = covered;
  const small = mark.small ? '1' : '0';
  if (element.dataset.small !== small) element.dataset.small = small;
  const text = element.querySelector<HTMLElement>(mark.kind === 'here' ? '.pm-word' : '.pm-text');
  if (text && text.textContent !== mark.label) text.textContent = mark.label;
  element.hidden = !mark.visible || mark.strength <= 0.01;
  element.style.opacity = mark.strength >= 0.995 ? '' : mark.strength.toFixed(2);
  if (mark.kind === 'here') {
    // The frame is never smaller than a fingertip, so a small part is not hidden behind its own mark.
    const width = Math.max(HERE_LEAST_PX, (mark.width ?? 0) + HERE_PAD_PX);
    const height = Math.max(HERE_LEAST_PX, (mark.height ?? 0) + HERE_PAD_PX);
    element.style.width = `${width.toFixed(1)}px`;
    element.style.height = `${height.toFixed(1)}px`;
    element.style.transform = `translate(${(mark.x - width / 2).toFixed(1)}px, ${(mark.y - height / 2).toFixed(1)}px)`;
    return;
  }
  element.style.width = '';
  element.style.height = '';
  element.style.transform = `translate(${mark.x.toFixed(1)}px, ${mark.y.toFixed(1)}px)`;
  // The leader back to the spot, and the dot on it.
  const leader = element.querySelector<HTMLElement>('.pm-leader');
  const dot = element.querySelector<HTMLElement>('.pm-dot');
  const stoodOff = mark.spotX !== undefined && mark.spotY !== undefined;
  const dx = stoodOff ? (mark.spotX ?? 0) - mark.x : 0;
  const dy = stoodOff ? (mark.spotY ?? 0) - mark.y : 0;
  const far = Math.hypot(dx, dy);
  const leaderFrom = mark.small ? LEADER_FROM_SMALL_PX : LEADER_FROM_PX;
  const drawn = stoodOff && far > leaderFrom + LEADER_TO_PX;
  element.dataset.leader = stoodOff ? '1' : '0';
  if (leader) {
    leader.hidden = !drawn;
    if (drawn) {
      leader.style.width = `${(far - leaderFrom - LEADER_TO_PX).toFixed(1)}px`;
      leader.style.transform = `rotate(${Math.atan2(dy, dx).toFixed(4)}rad) translate(${leaderFrom}px, -50%)`;
    }
  }
  if (dot) {
    // (A number that stands only a few pixels off its hole has the hole under its own badge: a dot there would lie over the digit.)
    dot.hidden = !stoodOff || (mark.kind === 'number' && far < leaderFrom);
    if (stoodOff) dot.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) translate(-50%, -50%)`;
  }
}

export function PictureMarks({ engine }: { engine: Engine }) {
  const root = useRef<HTMLDivElement>(null);
  const bearing = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const draw = (marks: readonly StepMark[]) => {
      const host = root.current;
      if (!host) return;
      while (host.children.length > marks.length) host.lastElementChild?.remove();
      while (host.children.length < marks.length) {
        const element = document.createElement('div');
        element.className = 'pm';
        host.append(element);
      }
      marks.forEach((mark, index) => dress(host.children[index] as HTMLElement, mark));
      host.dataset.count = String(marks.length);
    };
    const point = (now: Bearing | null) => {
      const element = bearing.current;
      if (!element) return;
      element.hidden = !now;
      // In words too: on the tag, and in the description of the 3D view.
      const rear = !!now && now.end === 'rear';
      const seen = element.querySelector<HTMLElement>('.bearing-seen');
      if (seen) {
        seen.hidden = !rear;
        seen.textContent = rear ? (now?.above ? SEEN_FROM_ABOVE_REAR : SEEN_FROM_REAR) : '';
      }
      element.dataset.end = now ? now.end : '';
      // In a strip of picture the rear tag is the one line of words (see steps.css).
      element.dataset.short = now?.short ? '1' : '0';
      const described = document.getElementById(SEEN_ID);
      if (described) described.textContent = rear ? SEEN_FROM_REAR_SENTENCE : '';
      if (!now) return;
      element.style.transform = `translate(${now.x.toFixed(1)}px, ${now.y.toFixed(1)}px) translate(-50%, -50%)`;
      element.dataset.turn = now.angleDeg.toFixed(0);
      const arrow = element.querySelector<SVGElement>('.bearing-arrow');
      if (arrow) arrow.style.transform = `rotate(${now.angleDeg.toFixed(1)}deg)`;
    };
    draw(engine.stepMarks());
    point(engine.stepBearing());
    const stopMarks = engine.on('marks', draw);
    const stopBearing = engine.on('bearing', point);
    return () => {
      stopMarks();
      stopBearing();
      const described = document.getElementById(SEEN_ID);
      if (described) described.textContent = '';
    };
  }, [engine]);
  return (
    <>
      <div class="picture-marks" ref={root} aria-hidden="true" data-count="0" />
      <div class="bearing" ref={bearing} aria-hidden="true" hidden>
        <span class="bearing-way">
          <span class="bearing-word">FRONT</span>
          {/* Drawn pointing right; turned to point the way the front of the machine is on the picture. */}
          <svg class="bearing-arrow" viewBox="-12 -12 24 24" width="22" height="22" focusable="false">
            <path class="bearing-shaft" d="M -8 0 L 6 0" />
            <path class="bearing-head" d="M 1 -6 L 8 0 L 1 6" />
          </svg>
        </span>
        <span class="bearing-seen" hidden />
      </div>
    </>
  );
}
