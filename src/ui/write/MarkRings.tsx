/**
 * The rings on the marked parts of "Write the steps": one ring (or a pin, on a part too big to
 * ring) on each of the first 24 marked pieces, in the look of the ring on a selected part, and the
 * piece's number beside it when the row's parts are in a set order. A ready-built piece of several
 * parts gets one ring, round all of it: the rings count what the author's file counts. So which
 * parts a row means is shown by shape, not by colour alone; the panel also says it in words (see
 * MarkedLine).
 *
 * A mark means the same in every look. A piece in plain sight has a whole line: a ring round it,
 * or a pin (a small filled plate with a dot) on a spot of it that is in sight. A piece whose
 * middle is behind another part, as the camera sees it, has a small dashed, hollow mark: a solid
 * one would sit on the part in front and seem to mark that. Pieces that stand closer together
 * than a mark is wide share one mark, with their count beside it. The piece that is "on show"
 * (Previous part, Next part) has a heavier mark and its number beside it, so it can be told from
 * the others of its row.
 *
 * This is also where the picture is told which row the keyboard is on (see the listener below).
 *
 * The rings are page elements over the canvas. They are made once and moved directly when the
 * engine says where the parts are (after a drawn frame in which that changed), so nothing here
 * measures the page or draws it again while the view moves, and nothing runs at rest.
 */
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import type { Writer } from '../../author/controller';
import { RINGS_MOST } from '../../author/picture';
import type { Engine, ScreenSpot } from '../../engine/engine';
import { keepInView } from './bits';
import { plateSpots, ringsOf, type PlateAsk } from './rings';

export { ringOf } from './rings';

const SLOTS = Array.from({ length: RINGS_MOST }, (_, index) => index);

/**
 * Says something about an element (a data attribute the stylesheet reads) only when it is news.
 * The marks are moved after every frame in which the view turned: an attribute that is written
 * again with the value it has would have the browser look at the styles of the mark again, each time.
 */
const tell = (element: HTMLElement | SVGElement, name: string, value: string): void => {
  if (element.dataset[name] !== value) element.dataset[name] = value;
};

export function MarkRings({ engine, writer }: { engine: Engine; writer: Writer }) {
  const root = useRef<HTMLDivElement>(null);
  const spots = useRef<{ id: string; spot: ScreenSpot; behind: boolean; onSpot?: boolean; pin?: { x: number; y: number }; thin?: boolean }[]>([]);
  const numbers = writer.picture.numbers.value;
  const latestNumbers = useRef(numbers);
  latestNumbers.current = numbers;
  const shown = writer.picture.shown.value;
  const latestShown = useRef(shown);
  latestShown.current = shown;

  const place = () => {
    const element = root.current;
    if (!element) return;
    const groups = element.querySelectorAll<SVGGElement>('g[data-ring]');
    const tags = element.querySelectorAll<HTMLSpanElement>('span[data-ring-number]');
    let drawn = 0;
    let behind = 0;
    let dashed = 0;
    const listed = spots.current.slice(0, RINGS_MOST);
    const one = latestShown.current;
    const shownAt = one ? listed.findIndex((entry) => entry.id === one.id) : -1;
    // A ring round each piece; a pin where the piece is too big to ring, where its ring would cross another mark, or on a spot of a piece whose middle is covered;
    // a small dashed mark on a piece that is behind another part; one mark with their count for pieces that stand closer together than a mark is wide (see rings.ts).
    const shapes = ringsOf(listed.map((entry) => ({ ...entry.spot, behind: entry.behind, onSpot: entry.onSpot === true, ...(entry.pin ? { pin: entry.pin } : {}), ...(entry.thin ? { thin: true } : {}) })), shownAt);
    let pieces = 0;
    // The marks as they are drawn, and the plates that want a place beside them (see plateSpots in rings.ts).
    const marks: ({ x: number; y: number; radius: number } | null)[] = SLOTS.map(() => null);
    const asks: (PlateAsk & { tag: HTMLSpanElement })[] = [];
    for (const slot of SLOTS) {
      const group = groups[slot];
      const tag = tags[slot];
      const entry = spots.current[slot];
      const shape = shapes[slot] ?? { kind: 'ring' as const, radius: 0 };
      const seen = !!entry && entry.spot.visible;
      // (A piece that is counted in the one mark of its group has no mark of its own.)
      const on = seen && !shape.hidden;
      if (group) group.style.display = on ? '' : 'none';
      const now = on && slot === shownAt;
      // The piece on show carries its number, whether or not the row is in a set order; the one mark of a group carries how many pieces it stands for.
      const number = !on || !entry ? undefined : shape.count !== undefined ? `×${shape.count}` : now && one ? String(one.number) : latestNumbers.current.get(entry.id)?.toString();
      if (tag) {
        tag.hidden = number === undefined;
        tell(tag, 'now', now ? 'true' : 'false');
        tell(tag, 'count', on && shape.count !== undefined ? String(shape.count) : '');
      }
      if (seen) {
        pieces++;
        if (entry.behind) behind++;
      }
      if (!group || !entry || !on) continue;
      drawn++;
      if (entry.behind) dashed++;
      const { kind, radius } = shape;
      const x = shape.x ?? entry.spot.x;
      const y = shape.y ?? entry.spot.y;
      tell(group, 'kind', kind);
      tell(group, 'part', entry.id);
      tell(group, 'behind', entry.behind ? 'true' : 'false');
      tell(group, 'now', now ? 'true' : 'false');
      tell(group, 'count', String(shape.count ?? 1));
      tell(group, 'hollow', shape.hollow ? 'true' : 'false');
      marks[slot] = { x, y, radius };
      for (const circle of group.querySelectorAll('circle')) {
        circle.setAttribute('cx', x.toFixed(1));
        circle.setAttribute('cy', y.toFixed(1));
        if (!circle.classList.contains('marker-dot')) circle.setAttribute('r', radius.toFixed(1));
      }
      if (tag && number !== undefined) {
        tag.textContent = number;
        tag.dataset.part = entry.id;
        // (How big the plate is drawn, from the stylesheet's own numbers: nothing is measured here.)
        const big = now;
        asks.push({ mark: slot, tag, width: Math.max(big ? 26 : 20, number.length * 7 + (big ? 14 : 12)), height: big ? 26 : 20 });
      }
    }
    // Each plate at the corner of its own mark that is furthest from every other mark and plate; the plate of the piece on show first.
    asks.sort((a, b) => Number(b.tag.dataset.now === 'true') - Number(a.tag.dataset.now === 'true'));
    const places = plateSpots(marks, asks, { width: window.innerWidth, height: window.innerHeight });
    asks.forEach((ask, at) => {
      const spot = places[at];
      if (spot) ask.tag.style.transform = `translate(${Math.round(spot.x)}px, ${Math.round(spot.y)}px)`;
    });
    // How many marks are drawn, how many pieces they stand for, and how many of those pieces are behind another part.
    tell(element, 'rings', String(drawn));
    tell(element, 'pieces', String(pieces));
    tell(element, 'behind', String(behind));
    element.hidden = drawn === 0;
    // The sentence under the card counts the dashed marks as they are drawn here: one mark may stand for several pieces.
    writer.picture.drawn(dashed);
  };
  const latestPlace = useRef(place);
  latestPlace.current = place;

  useEffect(
    () =>
      engine.on('markSpots', (next) => {
        spots.current = next;
        latestPlace.current();
      }),
    [engine],
  );
  // The picture follows the keyboard. On a row of the card (its title, or anything in its block)
  // it marks that row's parts, or the part the row is asked about; on the card's title and on a
  // question about the card itself, the parts of the whole card. Anywhere else what is marked
  // stays. One listener on the page; the camera never moves for it.
  useEffect(() => {
    /** The row key, null for the card itself, undefined for anywhere else. */
    const placeOf = (target: EventTarget | null): string | null | undefined => {
      if (!(target instanceof HTMLElement) || !target.closest('#write-card')) return undefined;
      // (A list marks its own rows as its highlight moves.)
      if (target.closest('.w-list')) return undefined;
      const row = target.closest<HTMLElement>('.w-rowblock[data-row]');
      if (row) return row.dataset.row;
      return target.id === 'card-title' || target.closest('.w-own') ? null : undefined;
    };
    // (Told every time, also for a move inside the same row: the controller does nothing when what is marked is already right.)
    const follow = (event: FocusEvent) => {
      const place = placeOf(event.target);
      if (place !== undefined) writer.keyboardOn(place);
    };
    document.addEventListener('focusin', follow);
    return () => document.removeEventListener('focusin', follow);
  }, [writer]);
  // A press on the picture never takes the keyboard from the panel (the canvas would otherwise take it).
  useEffect(() => {
    const canvas = document.getElementById('stage');
    const keep = (event: Event) => event.preventDefault();
    canvas?.addEventListener('mousedown', keep);
    return () => canvas?.removeEventListener('mousedown', keep);
  }, []);
  // The numbers come and go with the row on show.
  useLayoutEffect(() => {
    place();
  });

  return (
    <div class="mark-rings" id="mark-rings" ref={root} aria-hidden="true" hidden>
      <svg class="marker-art">
        {SLOTS.map((slot) => (
          <g key={slot} data-ring={slot} style={{ display: 'none' }}>
            <circle class="marker-halo" />
            <circle class="marker-ring" />
            <circle class="marker-dot" r="3.5" />
          </g>
        ))}
      </svg>
      {SLOTS.map((slot) => (
        <span key={slot} class="mark-number" data-ring-number={slot} hidden />
      ))}
    </div>
  );
}

/** What is marked in the picture, in words, in the panel: the picture never says it by colour and rings alone. */
export function MarkedLine({ writer }: { writer: Writer }) {
  const words = writer.picture.words.value;
  // The sentence follows the keyboard, and may be a line longer or shorter than the one before. That
  // line comes out of the card above it, so whatever has the keyboard in the card is kept in view.
  // (An item the keyboard came to by "Next thing that needs you" is kept in view whole, with its question and answers: see keepInView.)
  useLayoutEffect(() => {
    keepInView();
  }, [words]);
  return (
    <p class="w-marked" id="write-marked" data-empty={words === '' ? 'true' : 'false'}>
      <span class="w-marked-shape" aria-hidden="true">
        ◯
      </span>
      {words === '' ? 'Nothing is marked in the picture.' : words}
    </p>
  );
}
