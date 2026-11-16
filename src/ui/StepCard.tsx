/**
 * The card of the step on screen: one scrolling area holding, always in this order, the step's
 * title, the warnings and cautions, its facts (what you need, the tool, the torque, which way
 * round, the connectors, the order), the text and the tick boxes. Nothing is behind a button or a
 * tab. The title is the first line, so what the step is can be read at once; the warnings come
 * straight under it, before anything else.
 *
 * What must be in view when a step comes on screen, in this order of importance: the warnings
 * (each with its button), the tool and the torque, the title. The cautions and the rest are read by
 * scrolling when the card is short.
 *
 *   - The tool and the torque are a band of their own. When they would be below the bottom of the
 *     card, the band rests along its bottom edge (over a caution, never over a warning or the
 *     title) until the card is scrolled to where they belong. What shows above the resting band
 *     ends on a whole line: a line of letters the band's edge would cut through the middle is
 *     covered from its top (see edgeLift below), while the card is where it starts. The same goes
 *     for the bottom edge of a card that has more to read than it shows and no band resting there
 *     (a caution that runs on below the slider): the line the edge would cut is covered.
 *   - When the title, the warnings and the band cannot all show at once (a short window), the title
 *     is what gives way: the card starts scrolled to its first warning, with the title one line up,
 *     reached by scrolling. The keyboard then lands on the card, which is named by the title.
 *     Where the card starts is its "lead" (data-lead, in CSS pixels); 0 on every card that has room.
 *
 * Where the card is under the picture (a phone), a step may be taller than the others when that
 * is what it takes to show its title, its warnings and the band together (a step with a warning
 * and a tool or a torque; or any step with a warning while the banner "You are looking at step 3"
 * is on show). It is given exactly that room, and no more, so the picture keeps the rest (the panel
 * reads it as --panel-need); a step with a warning and a tool or a torque also shows its cautions
 * as long as that leaves the picture a fair share of the window (FAIR_PICTURE).
 *
 * While the title is out of sight above the card (a card that starts at its first warning, or one
 * scrolled down by hand), the head of the panel shows it on one line beside the step count (see
 * StepPanel.tsx): what the step is can then still be read at a glance.
 *
 * Drawing this card is what lets a step start to move: the player holds back "play" until the card
 * says it has been drawn (`player.rendered()`), so a warning is always in the page before motion.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { GuidePlan } from '../guide/compile';
import { CARD_ID, TITLE_ID, type Player } from '../player/controller';
import type { PartsFile } from '../schema/parts';
import { Callouts } from './Callouts';
import { cardStart } from './cardStart';
import { DoneCard } from './DoneCard';
import { stepBehind, stepLow, stepSide, stepTitleAway, windowSize } from './state';
import { StepChecks } from './StepChecks';
import { KEY_FACTS_CLASS, StepFacts } from './StepFacts';

export { CARD_ID };
/** Room between the last thing that must show and the band resting under it, CSS pixels. */
const BAND_GAP = 4;
/** The share of the window's height the picture should keep where the card is under it, for the cautions to be given room as well. */
const FAIR_PICTURE = 0.46;
/**
 * A line of letters is "cut" by an edge that passes through its letters. The box of a line holds a
 * little air above the letters: an edge in the top 2 px of the box leaves the line as not there at
 * all. The room for tails below the letters is part of the line: an edge there shaves the tails of
 * p and g and the comma, and the line reads as trimmed, so only the last pixel of the box is air.
 * A button or a tick box is drawn to its very edge: it is cut by an edge anywhere inside it (a
 * tick box of which two pixels show is a sliver of its top edge).
 */
const LINE_AIR_PX = 2;
const LINE_FOOT_AIR_PX = 1;
/** The most the band's cover reaches up: two lines. More than that would hide what could be read. */
const LIFT_MOST = 44;

/**
 * How far above an edge (the top of the resting band, or the bottom of the card) a cover has to
 * reach so that no line of letters and no button shows cut through the middle: from the edge up
 * to the top of the highest line that edge cuts. 0 when the edge falls between lines. `band`: the
 * resting band, whose own lines are left out. Measured on the card as it is drawn; a handful of
 * lines, once per arrival. `base`: where the cover is hung from (the card's own bottom edge), when
 * that is lower than the edge that cuts (see coverBand); the cover then reaches from there.
 */
function edgeLift(card: HTMLElement, edge: number, band: HTMLElement | null, base = edge): number {
  const top = card.getBoundingClientRect().top;
  let cut = edge;
  const range = document.createRange();
  /** Where the letters of each line (or each button) start and end, down the page. */
  const spans: { from: number; to: number }[] = [];
  const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (band?.contains(node) || !node.textContent?.trim()) continue;
    range.selectNodeContents(node);
    for (const box of range.getClientRects()) if (box.height > 0 && box.top >= top) spans.push({ from: box.top + LINE_AIR_PX, to: box.bottom - LINE_FOOT_AIR_PX });
  }
  for (const button of card.querySelectorAll('button, input')) {
    const box = button.getBoundingClientRect();
    if (!band?.contains(button) && box.height > 0 && box.top >= top) spans.push({ from: box.top, to: box.bottom });
  }
  // (Covering one line can put the edge of the cover through a taller thing beside it, a button: looked at again until it rests.)
  for (let round = 0; round < 4; round++) {
    let next = cut;
    for (const span of spans) if (span.from < cut && span.to > cut) next = Math.min(next, span.from);
    if (next === cut) break;
    cut = next;
  }
  // A notice of which no whole line is left above the cover would show as a strip of its edge: it is covered whole.
  for (const notice of card.querySelectorAll<HTMLElement>('.callout')) {
    const box = notice.getBoundingClientRect();
    if (band?.contains(notice) || !(box.top < cut && box.bottom > cut) || box.top < top) continue;
    let whole = false;
    const lines = document.createTreeWalker(notice, NodeFilter.SHOW_TEXT);
    for (let node = lines.nextNode(); node && !whole; node = lines.nextNode()) {
      if (!node.textContent?.trim()) continue;
      range.selectNodeContents(node);
      for (const line of range.getClientRects()) if (line.height > 0 && line.bottom - LINE_FOOT_AIR_PX <= cut) whole = true;
    }
    if (!whole) cut = Math.min(cut, box.top - 1);
  }
  const lift = edge - cut;
  if (lift <= 0 || lift > LIFT_MOST) return 0;
  return Math.ceil(base - cut);
}

/**
 * Where what the card shows really ends: its own bottom edge, or the top of whatever follows it in
 * the panel when that lies over the card's last pixels (the block of the slider "This step" under a
 * card on a phone does, by a few pixels). A line is cut by the edge that is on top, so that is the
 * one to measure against.
 */
function shownFoot(card: HTMLElement, own: number): number {
  let foot = own;
  for (let next = card.nextElementSibling; next; next = next.nextElementSibling) {
    const box = next.getBoundingClientRect();
    if (box.height > 0 && box.top < foot && box.bottom > foot - 1) foot = box.top;
  }
  return foot;
}

/**
 * Sets the covers for the card as it is now: the band's while it rests at the foot of the card,
 * else the one at the card's own bottom edge when the card has more to read than it shows. Only
 * while the card is where it starts (scrolled, lines pass under an edge as in any list).
 */
function coverBand(card: HTMLElement): void {
  const band = card.querySelector<HTMLElement>(`.${KEY_FACTS_CLASS}`);
  const atStart = Math.abs(card.scrollTop - (Number(card.dataset.lead) || 0)) < 1;
  card.style.setProperty('--band-lift', '0px');
  card.style.setProperty('--foot-lift', '0px');
  if (!atStart) return;
  const foot = card.getBoundingClientRect().top + card.clientTop + card.clientHeight;
  // (The band may rest at the foot, and still be in its own place higher up on a card that shows it there: then the card's bottom edge is the one that cuts.)
  const resting = !!band && card.dataset.pin === 'true' && band.getBoundingClientRect().bottom >= foot - 1;
  if (band && resting) card.style.setProperty('--band-lift', `${edgeLift(card, band.getBoundingClientRect().top, band)}px`);
  // (The cover hangs from the card's own bottom edge; the edge that cuts is whatever is on top there.)
  else if (card.scrollHeight > card.clientHeight + 1) card.style.setProperty('--foot-lift', `${edgeLift(card, shownFoot(card, foot), null, foot)}px`);
}

/**
 * Says whether the card's title is out of sight above the card as it is scrolled now (so that the
 * head of the panel shows it instead). The whole of the title: one of which a line still shows is
 * in sight. A card with no title (the finished card) has none to show.
 */
function noteTitle(card: HTMLElement): void {
  const title = card.querySelector<HTMLElement>(`#${TITLE_ID}`);
  const away = !!title && card.scrollTop >= title.offsetTop + title.offsetHeight - 1;
  if (stepTitleAway.peek() !== away) stepTitleAway.value = away;
}

export function StepCard({ player, plan, file }: { player: Player; plan: GuidePlan; file: PartsFile }) {
  const state = player.state.value;
  const n = state.showing;
  const step = plan.guide.steps[n];
  const scroller = useRef<HTMLDivElement>(null);
  /** The warnings that had been confirmed before this step came on screen: their buttons read "You read this earlier". */
  const arrival = useRef({ step: n, read: state.acks });
  if (arrival.current.step !== n) arrival.current = { step: n, read: state.acks };
  const readHere = new Set([...state.acks].filter((key) => !arrival.current.read.has(key)));
  /** Whether the band with the tool and the torque may rest along the bottom of the card. */
  const [pin, setPin] = useState(false);
  const size = windowSize.value;
  // The layout the panel is in (at the side or under the picture; the short one with a thin head): it can change a moment
  // after the window does (a phone turned on its side), and the card then has another height to start from.
  const shape = (stepSide.value ? 'side' : 'stacked') + (stepLow.value ? '-low' : '');
  /** What the card was last put at its start for: an arrival, the warning being pointed at, or a window of another size. */
  const startedFor = useRef('');
  /** The room the panel was told this step needs (--panel-need), and the visit it was measured for: a step, an arrival, a window, a layout. */
  const roomFor = useRef({ visit: '', need: 0 });

  const arrivals = player.arrivals.value;
  // Where the card starts and whether the band may rest at its foot: measured on the card as it is drawn.
  useLayoutEffect(() => {
    const card = scroller.current;
    const panel = card?.parentElement;
    if (!card) return;
    const band = card.querySelector<HTMLElement>(`.${KEY_FACTS_CLASS}`);
    const title = card.querySelector<HTMLElement>(`#${TITLE_ID}`);
    const warnings = [...card.querySelectorAll<HTMLElement>('.callout[data-level="warning"]')];
    const callouts = card.querySelector<HTMLElement>('.callouts');
    const bandHeight = band?.offsetHeight ?? 0;
    // A control under the resting band is scrolled clear of it when the keyboard reaches it.
    if (band) card.style.setProperty('--band', `${bandHeight}px`);
    const titleBottom = title ? title.offsetTop + title.offsetHeight : 0;
    const firstWarning = warnings[0];
    const lastWarning = warnings[warnings.length - 1];
    const warningsTop = firstWarning ? firstWarning.offsetTop : titleBottom;
    const warningsBottom = lastWarning ? lastWarning.offsetTop + lastWarning.offsetHeight : titleBottom;
    const under = band ? BAND_GAP + bandHeight : 0;
    // Where the card is under the picture and the step may be taller (see steps.css): the room that shows what must show.
    if (panel) {
      // Everything of the panel that is not the card (its head, the banner, the slider, the buttons) keeps its own height.
      const others = panel.offsetHeight - card.offsetHeight;
      // The title, the warnings and the band: what every step is given room for (a step that needs less than any step gets is not made smaller by this).
      const must = others + warningsBottom + under + 1;
      // A step with a warning and a tool or a torque: the cautions in view too, when the picture still keeps its fair share.
      const calloutsBottom = callouts ? callouts.offsetTop + callouts.offsetHeight : warningsBottom;
      const withCautions = others + Math.max(calloutsBottom, warningsBottom) + under + 1;
      const measured = Math.ceil(panel.dataset.tall === 'true' && withCautions <= window.innerHeight * (1 - FAIR_PICTURE) ? withCautions : must);
      // The room a step was given when it came on screen is kept until the step is left (or the window changes): a
      // warning that has just been confirmed is a few pixels shorter, and a panel that shrank by them would hand the
      // picture a new free area, for which the place the step is seen from is chosen again. The picture would then
      // jump to another place the moment "I have read this" is pressed, before anything moves. The card keeps the room.
      const visit = `${n}|${arrivals}|${size.width}x${size.height}|${shape}`;
      const need = roomFor.current.visit === visit ? Math.max(roomFor.current.need, measured) : measured;
      roomFor.current = { visit, need };
      panel.style.setProperty('--panel-need', `${need}px`);
    }
    const start = cardStart({ room: card.clientHeight, warningsTop, warningsBottom, band: bandHeight, gap: BAND_GAP, air: parseFloat(getComputedStyle(card).paddingTop) || 0, titleBottom, hasWarning: warnings.length > 0 });
    // Set on the card at once, not only through the next draw: what follows in this same pass
    // (the keyboard going to the title, or to the card when the title is scrolled out) has to
    // see the card as it will be.
    card.dataset.pin = start.pin ? 'true' : 'false';
    card.dataset.lead = String(start.lead);
    // Every arrival (the same step again included) puts the card at its start; so does Next that points at a warning, and a window that changed size.
    const key = `${n}|${arrivals}|${state.nudged}|${size.width}x${size.height}|${shape}|${start.lead}`;
    if (startedFor.current !== key) {
      startedFor.current = key;
      card.scrollTo(0, start.lead);
    }
    // The band's cover: what shows above the resting band ends on a whole line.
    coverBand(card);
    noteTitle(card);
    if (start.pin !== pin) setPin(start.pin);
  }, [n, arrivals, state.nudged, state.held, state.peek, state.notice, size.width, size.height, shape, pin]);
  // The cover follows the card: when the card changes height by something that is not a change of step (the
  // line of words above the slider wraps while a step plays, the banner comes or goes), the band rests
  // somewhere else among the lines, and the cover is measured again. Only then: never per frame.
  useEffect(() => {
    const card = scroller.current;
    if (!card || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => coverBand(card));
    observer.observe(card);
    return () => observer.disconnect();
  }, []);
  // After every draw: the card now shows the state as it is, so what was waiting for that goes ahead.
  useLayoutEffect(() => {
    player.rendered();
  });

  return (
    <div
      class="step-card"
      id={CARD_ID}
      ref={scroller}
      tabIndex={0}
      role="region"
      aria-labelledby={TITLE_ID}
      data-pin={pin ? 'true' : 'false'}
      // Scrolled away from its start the band has no cover; back at its start it has it again.
      onScroll={(event) => {
        coverBand(event.currentTarget);
        noteTitle(event.currentTarget);
      }}
    >
      {step ? (
        <>
          <h2 id={TITLE_ID} class="step-title" tabIndex={-1}>
            {step.title}
          </h2>
          <Callouts player={player} plan={plan} state={state} readHere={readHere} />
          <StepFacts plan={plan} file={file} n={n} behind={stepBehind.value} />
          {step.text && <p class="step-text">{step.text}</p>}
          <StepChecks player={player} plan={plan} n={n} />
        </>
      ) : (
        <DoneCard player={player} count={plan.steps.length} />
      )}
      {/* Rests on the bottom edge of the card and carries the cover of a line that edge would cut (see coverBand). Nothing to read. */}
      <div class="step-card-foot" aria-hidden="true" />
    </div>
  );
}
