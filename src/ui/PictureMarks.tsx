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
 * While a number of the step stays behind a part that is already fitted (its mark is the fainter
 * one with a dashed edge), a short note at the edge of the picture says so beside a copy of that
 * mark: "7 is behind another part". The card says it in full in its line "In the picture", but
 * that line is often below what the card shows when the step comes on screen, and a dashed number
 * with no words about it in sight is a riddle. The note stands clear of every mark and of the tag,
 * at the edge of the free area, as near to those numbers as it finds room (see notePlace.ts). Where
 * the full words find no room on one line or on two (a narrow picture: on a small phone the tag
 * moves to the middle of the top edge once the piece is down, and the corner the note stood in is
 * gone), the note takes its short form, the copies of the marks and the one word "behind", which
 * fits beside the tag; the dashed numbers are then still not left without words. With no room even
 * for that it is left out. It is placed when the marks, the tag or the list of such numbers
 * change, never per frame at rest.
 *
 * The marks are for the eye only: everything they say is also in the step card as text, so they
 * are hidden from screen readers and take no clicks. The elements are moved directly when the
 * engine says the marks changed (after a drawn frame, or when the view came to rest), and only then.
 */
import { useEffect, useRef } from 'preact/hooks';
import type { Bearing, Engine } from '../engine/engine';
import { HERE_LEAST_PX, HERE_PAD_PX, type StepMark } from '../engine/steps/marks';
import { BEHIND_NOTE_SHORT, behindNoteWords, SEEN_FROM_REAR_SENTENCE } from '../player/announce';
import type { Rect } from './marker';
import { notePlace, type NoteSize } from './notePlace';

/** A leader starts this far from the middle of its mark (just outside the badge; the small numbers of a strip of picture are smaller) and ends this far short of the spot's dot. */
const LEADER_FROM_PX = 15;
const LEADER_FROM_SMALL_PX = 12;
const LEADER_TO_PX = 4;

/** What the tag says under its arrow when the machine is seen from the rear, and what the 3D view's description says then. */
export const SEEN_FROM_REAR = 'Seen from the rear';
export const SEEN_FROM_ABOVE_REAR = 'Rear at the bottom';
/** The element (in index.html, beside the 3D view's help) that describes the picture for a screen reader. */
const SEEN_ID = 'stage-seen';

/**
 * How much room a mark takes round its middle, for the note that must not lie over it (half its
 * width and half its height with its ring, whichever state it is in: a number does not change its
 * room when it goes in, so the note does not move then either).
 */
const ROOM = { number: [20, 19], small: [13, 12], end: [20, 15] } as const;

/** What the note must keep clear of: each mark on the picture (and the dot on its spot when it stands off it). */
function markRooms(marks: readonly StepMark[]): Rect[] {
  const out: Rect[] = [];
  for (const mark of marks) {
    if (!mark.visible || mark.strength <= 0.01) continue;
    if (mark.kind === 'here') {
      const width = Math.max(HERE_LEAST_PX, (mark.width ?? 0) + HERE_PAD_PX);
      const height = Math.max(HERE_LEAST_PX, (mark.height ?? 0) + HERE_PAD_PX);
      // (With the word "Here" above the frame.)
      out.push({ left: mark.x - width / 2, top: mark.y - height / 2 - 28, right: mark.x + width / 2, bottom: mark.y + height / 2 });
      continue;
    }
    const [halfWidth, halfHeight] = mark.kind === 'end' ? ROOM.end : mark.small ? ROOM.small : ROOM.number;
    out.push({ left: mark.x - halfWidth, top: mark.y - halfHeight, right: mark.x + halfWidth, bottom: mark.y + halfHeight });
    if (mark.spotX !== undefined && mark.spotY !== undefined) out.push({ left: mark.spotX - 5, top: mark.spotY - 5, right: mark.spotX + 5, bottom: mark.spotY + 5 });
  }
  return out;
}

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
  const note = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // The note: what it was last written and measured for, how big it is drawn (on one line, and on two), and where the tag is.
    let marksNow: readonly StepMark[] = engine.stepMarks();
    let behind: readonly number[] = engine.stepBehind();
    let noteFor = '';
    let fullWords = '';
    // How big the note is drawn with its full words (on one line, on two) and in its short form (the same two ways).
    let sizes: NoteSize[] = [];
    let shortSizes: NoteSize[] = [];
    let tag: Rect | null = null;
    const tell = () => {
      const element = note.current;
      if (!element) return;
      // Only numbers that are on the picture now: the note is about marks that can be seen.
      const about = marksNow.filter((mark) => mark.kind === 'number' && mark.visible && behind.includes(Number(mark.label)));
      if (about.length === 0) {
        element.hidden = true;
        element.dataset.numbers = '';
        return;
      }
      const numbers = about.map((mark) => Number(mark.label)).sort((a, b) => a - b);
      const key = numbers.join(' ');
      const words = element.querySelector<HTMLElement>('.behind-note-words');
      if (key !== noteFor) {
        noteFor = key;
        fullWords = behindNoteWords(numbers.length);
        const copies = element.querySelector<HTMLElement>('.behind-note-marks');
        if (copies) {
          copies.replaceChildren(
            ...numbers.map((number) => {
              const copy = document.createElement('span');
              copy.className = 'behind-note-mark';
              copy.textContent = String(number);
              return copy;
            }),
          );
        }
        // Measured once per wording, each form on one line and on two (the page is laid out for it here, not per frame).
        element.hidden = false;
        const measure = (said: string): NoteSize[] => {
          if (words) words.textContent = said;
          return ['0', '1'].map((narrow) => {
            element.dataset.narrow = narrow;
            return { width: element.offsetWidth, height: element.offsetHeight };
          });
        };
        shortSizes = measure(BEHIND_NOTE_SHORT);
        sizes = measure(fullWords);
      }
      const insets = engine.viewInsets();
      const area: Rect = { left: insets.left, top: insets.top, right: window.innerWidth - insets.right, bottom: window.innerHeight - insets.bottom };
      const near = { x: about.reduce((sum, mark) => sum + mark.x, 0) / about.length, y: about.reduce((sum, mark) => sum + mark.y, 0) / about.length };
      const taken = tag ? [...markRooms(marksNow), tag] : markRooms(marksNow);
      // The full words wherever they find room, at any edge; the short form only when they find none.
      const full = notePlace(area, sizes, taken, near);
      const place = full ?? notePlace(area, shortSizes, taken, near);
      element.dataset.numbers = key;
      if (!place) {
        element.hidden = true;
        return;
      }
      element.hidden = false;
      const said = full ? fullWords : BEHIND_NOTE_SHORT;
      if (words && words.textContent !== said) words.textContent = said;
      element.dataset.short = full ? '0' : '1';
      element.dataset.narrow = place.size === 0 ? '0' : '1';
      element.style.transform = `translate(${place.left.toFixed(0)}px, ${place.top.toFixed(0)}px)`;
    };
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
      marksNow = marks;
      tell();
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
      if (now) {
        element.style.transform = `translate(${now.x.toFixed(1)}px, ${now.y.toFixed(1)}px) translate(-50%, -50%)`;
        element.dataset.turn = now.angleDeg.toFixed(0);
        const arrow = element.querySelector<SVGElement>('.bearing-arrow');
        if (arrow) arrow.style.transform = `rotate(${now.angleDeg.toFixed(1)}deg)`;
      }
      // Where the tag is now, as drawn: the note keeps clear of it. (Read when the tag changes, which is when the view has come to rest.)
      const box = now ? element.getBoundingClientRect() : null;
      tag = box && box.width > 0 ? { left: box.left, top: box.top, right: box.right, bottom: box.bottom } : null;
      tell();
    };
    draw(engine.stepMarks());
    point(engine.stepBearing());
    const stopMarks = engine.on('marks', draw);
    const stopBearing = engine.on('bearing', point);
    const stopBehind = engine.on('behind', (numbers) => {
      behind = numbers;
      tell();
    });
    return () => {
      stopMarks();
      stopBearing();
      stopBehind();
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
      {/* The note about numbers behind a part: copies of their marks, then the words. For the eye, like the marks: the card's line says it for a screen reader. */}
      <div class="behind-note" ref={note} aria-hidden="true" data-narrow="0" data-short="0" data-numbers="" hidden>
        <span class="behind-note-marks" />
        <span class="behind-note-words" />
      </div>
    </>
  );
}
