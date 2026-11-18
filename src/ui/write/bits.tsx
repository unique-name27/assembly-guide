/**
 * Small pieces every writing screen uses: a button that may have nothing to do (it stays in
 * place and says why), the word-and-shape tags, a list that is one Tab stop, a tick list, and
 * where the keyboard goes when the thing that had it leaves the page.
 */
import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { oncePerPress } from '../controls';
import { useListKeys } from '../listbox';
import { keyboardDropped, keyboardPlaced } from '../../player/keyboard';
import { tickListKey } from './ticklist';

/**
 * The place the keyboard was asked to go to. `given`: the element that has already been handed the
 * keyboard for it (the request is kept until the page has had its turn to draw once more, in case
 * that element is drawn again as another one). `whole`: the keyboard lands on the heading of an
 * item ("Next thing that needs you"), and the item's question and answers are brought into view with it.
 */
let wanted: { id: string; orElse: string | null; whole: boolean; given: HTMLElement | null } | null = null;
/** The heading whose whole item is kept in view while it has the keyboard (see `whole` above). */
let shownWhole: HTMLElement | null = null;

const drawn = (element: HTMLElement | null): element is HTMLElement => !!element && element.getClientRects().length > 0;
const onNothing = (): boolean => {
  const active = document.activeElement;
  return !active || active === document.body || active === document.documentElement || !active.isConnected;
};

/**
 * While the keyboard is on the heading of an item it was brought to: the card whose heading rests
 * at its top (see write.css), and where the card stood when that was last set. A scroll away
 * from there was made by hand: the heading then goes back into its place in the row.
 */
let rest: { area: HTMLElement; top: number } | null = null;
/** The author scrolled the card by hand since the keyboard was last placed: the card is left where they put it. */
let byHand = false;
/**
 * The item (a row, or a question of the card) the keyboard was brought to, for as long as the
 * keyboard stays inside it (or on the three buttons at the foot of the panel). Where the panel stands under the picture it is given more height
 * meanwhile (see write.css, data-item), so that the question and its answers show together.
 */
let item: HTMLElement | null = null;
const watched = new WeakSet<HTMLElement>();
let watching = false;

/**
 * For the item the keyboard was brought to, when its answers do not all fit the card: how many
 * answers it has and how many of them are further down than the card shows (the question says so
 * under itself: see Ask). `heading`: the id of the item's heading. Null when every answer shows.
 */
export const answersNote = signal<{ heading: string; total: number; below: number } | null>(null);

const letGo = (): void => {
  if (!rest) return;
  delete rest.area.dataset.rest;
  rest = null;
};
/**
 * A line about the last answer was just written into the card (see alsoShow): where the panel stands under the picture it
 * keeps the height it had for the item that was answered, so that the card's title, which gets the keyboard, and that line
 * show together. It gives the height back when the author moves on by a key, or leaves the card.
 */
let heldTall = false;
const dropTall = (): void => {
  for (const panel of document.querySelectorAll<HTMLElement>('.write-panel[data-item]')) delete panel.dataset.item;
};
const endItem = (): void => {
  if (answersNote.peek() !== null) answersNote.value = null;
  if (!item) return;
  item = null;
  if (!heldTall) dropTall();
};
const endTall = (): void => {
  if (!heldTall) return;
  heldTall = false;
  if (!item) dropTall();
};
/**
 * Counts the answers of the item the keyboard was brought to, and how many of them are further
 * down than the card shows: an answer of which no control (its button, its field, its list) is in
 * view. An answer whose first control shows is not "further down", although its last line may be
 * cut by the foot of the card. Said only when some are further down (a small phone, a phone on its
 * side); once said for an item, the line stays while the keyboard moves on inside the item and
 * follows the card as it is scrolled, so that nothing jumps under the keyboard.
 */
function countAnswers(fresh = false): void {
  const block = item;
  const area = block?.closest<HTMLElement>('.step-card');
  const answers = block?.querySelector<HTMLElement>('.w-ask .w-answers');
  const heading = block?.querySelector<HTMLElement>('h3')?.id;
  const was = answersNote.peek();
  if (!block || !area || !answers || !heading) {
    if (was !== null) answersNote.value = null;
    return;
  }
  const foot = area.getBoundingClientRect().top + area.clientHeight;
  const each = [...answers.children].filter((child) => child.getClientRects().length > 0);
  const top = area.getBoundingClientRect().top;
  /** A control counts as in view when a strip of it that a person can make out shows inside the card. */
  const inView = (control: Element): boolean => {
    const box = control.getBoundingClientRect();
    return box.height > 0 && Math.min(box.bottom, foot) - Math.max(box.top, top) >= Math.min(box.height, SEEN_PX);
  };
  const below = each.filter((child) => {
    const controls = child.matches('button, input, select, textarea') ? [child] : [...child.querySelectorAll('button, input, select, textarea')];
    // (Further down, not further up: an answer the card has been scrolled past is not counted.)
    return controls.length > 0 && !controls.some(inView) && controls.every((control) => control.getBoundingClientRect().top >= top);
  }).length;
  // (`fresh`: the item has just been brought into view. The line is then there only if an answer is cut now; afterwards it stays while the keyboard is in the item.)
  const say = each.length > 0 && (below > 0 || (!fresh && was?.heading === heading));
  if (!say) {
    if (was !== null) answersNote.value = null;
  } else if (was?.heading !== heading || was.total !== each.length || was.below !== below) answersNote.value = { heading, total: each.length, below };
}
/** What a person would call the thing that has the keyboard: a heading's own words (without its tag), a button's words, a field's label. */
function nameOf(element: HTMLElement): string {
  const labelled = element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement ? element.labels?.[0] : null;
  const copy = (labelled ?? element).cloneNode(true) as HTMLElement;
  for (const tag of copy.querySelectorAll('.w-tag, .w-why, .w-tells')) tag.remove();
  return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
}
/**
 * The keyboard is never on something that cannot be seen. A card scrolled by keys (Space, the
 * arrows, Page Down) or by the wheel can take the thing that has the keyboard out of view: a line
 * outside the scrolling card then says what the keyboard is on and where that is, for as long as
 * it is out of view. (The heading itself is not held at the top of the card for that: it would lie
 * over the row's own controls.) The line is a status line: it is said as well as shown. Gives true
 * while the thing that has the keyboard is out of this card's view.
 */
function noteKeyboard(area: HTMLElement): boolean {
  const line = document.getElementById('write-keyon');
  if (!line) return false;
  const active = document.activeElement;
  let text = '';
  if (active instanceof HTMLElement && active !== area && area.contains(active)) {
    const frame = area.getBoundingClientRect();
    const box = active.getBoundingClientRect();
    const inView = Math.min(box.bottom, frame.top + area.clientHeight) - Math.max(box.top, frame.top);
    if (box.height > 0 && inView < Math.min(box.height, 14)) {
      const name = nameOf(active);
      const what = name === '' ? 'something' : `“${name}”`;
      text = box.top < frame.top ? `The keyboard is on ${what}, further up the card. Tab goes on from there.` : `The keyboard is on ${what}, further down the card. Tab goes on from there.`;
    }
  }
  if (line.textContent !== text) line.textContent = text;
  if (line.hidden !== (text === '')) line.hidden = text === '';
  return text !== '';
}
const onCardScroll = (event: Event): void => {
  const area = event.currentTarget;
  if (!(area instanceof HTMLElement)) return;
  const held = rest;
  if (held && area === held.area && Math.abs(held.area.scrollTop - held.top) > 1) {
    // Scrolled by hand: the heading no longer rests over the row, and the item is not brought back.
    letGo();
    shownWhole = null;
    byHand = true;
  }
  // A scroll that takes the thing with the keyboard out of view was made by hand (the page's own scrolling brings it INTO view):
  // the card stays where the author put it, and the line says where the keyboard is. It is not brought back under their hand.
  if (noteKeyboard(area)) {
    shownWhole = null;
    byHand = true;
  }
  if (answersNote.peek() !== null) countAnswers();
};
/** The keyboard moved: an item it has left gives its extra height back, and a card scrolled by hand may be scrolled for the keyboard again. */
const onFocusMoved = (event: FocusEvent): void => {
  byHand = false;
  const target = event.target;
  // (On the three buttons at the foot the item keeps its height: "Next thing that needs you" pressed there goes on to the next item, and the panel must not shrink and grow between the two.)
  if (item && !(target instanceof Element && (item.contains(target) || target.closest('.w-nav') !== null))) endItem();
  if (rest && target !== shownWhole) letGo();
  // The browser brings a control that gets the keyboard into view by itself, and stops there: the line under a button
  // (what will be written, or why it has nothing to do) may be left below the foot of a short card. Both are shown together.
  // (Not for the heading of an item the keyboard was brought to: its whole item is shown, by showWhole.)
  if (target instanceof HTMLElement && target !== shownWhole && !(wanted !== null && wanted.whole && wanted.id === target.id)) showWithLine(target);
  for (const area of document.querySelectorAll<HTMLElement>('.write-panel .step-card')) noteKeyboard(area);
};

/** The card of the review tells this file when it is scrolled and when the keyboard moves (asked for once per card; see noteKeyboard). */
export function watchCard(area: HTMLElement): void {
  if (!watching) {
    watching = true;
    document.addEventListener('focusin', onFocusMoved);
  }
  if (!watched.has(area)) {
    watched.add(area);
    area.addEventListener('scroll', onCardScroll, { passive: true });
  }
}

/** This much of a control must show inside the card for it to count as in view (CSS pixels; a line of words is taller). */
const SEEN_PX = 14;

/** A question starts this far under the heading that rests over its item (CSS pixels). */
const REST_GAP = 4;

/**
 * Brings an item into view with its heading: the heading, the question and every answer, moving
 * the card as little as that needs. An item taller than the card starts at the card's top edge.
 */
function showWhole(heading: HTMLElement): void {
  const area = heading.closest<HTMLElement>('.step-card');
  const block = heading.closest<HTMLElement>('.w-rowblock, .w-own');
  if (!area || !block) {
    heading.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return;
  }
  watchCard(area);
  // (Both are set before anything is measured: the panel may be taller for it, and the heading may rest.)
  const panel = area.closest<HTMLElement>('.write-panel');
  if (item !== block) endItem();
  item = block;
  if (panel) panel.dataset.item = 'on';
  area.dataset.rest = 'on';
  const frame = area.getBoundingClientRect();
  const ask = block.querySelector<HTMLElement>('.w-ask');
  // (The item starts at the top edge of its block; the heading is the first thing in it. The heading's own place is not asked: it rests at the top of the card once the block is scrolled past it.)
  const top = block.getBoundingClientRect().top - 2;
  const end = (ask ?? block).getBoundingClientRect().bottom + 4;
  const room = area.clientHeight;
  let by = 0;
  if (end - top <= room) {
    // It fits: moved as little as that needs.
    if (top < frame.top) by = top - frame.top;
    else if (end > frame.top + room) by = end - (frame.top + room);
  } else {
    // Taller than the card: the question and its answers are what must be seen. The heading that has the keyboard
    // rests at the top of the card meanwhile (see write.css), over the lines between it and the question.
    const under = frame.top + heading.getBoundingClientRect().height + 6;
    const askTop = ask ? ask.getBoundingClientRect().top : top;
    by = end - askTop <= frame.top + room - under ? end - (frame.top + room) : askTop - under;
  }
  if (Math.abs(by) >= 1) area.scrollTop += by;
  const resting = (): boolean => heading.getBoundingClientRect().top - block.getBoundingClientRect().top > 1;
  // The question never starts under the resting heading. Where the heading rests is asked of the page itself, now that
  // the card has moved (it rests a little below the card's edge, and a long title is two lines): while the question's
  // first line lies under the heading's lower edge, the card goes back by what is covered.
  if (ask) {
    for (let pass = 0; pass < 3 && resting(); pass++) {
      const under = heading.getBoundingClientRect().bottom + REST_GAP - ask.getBoundingClientRect().top;
      if (under < 0.5) break;
      const before = area.scrollTop;
      area.scrollTop = before - under;
      if (Math.abs(area.scrollTop - before) < 0.5) break;
    }
  }
  // A line of the row that has gone half under the resting heading would show under it as cut
  // letters. The card goes on by what is left of that line, so that the heading ends where a
  // whole line starts; where the card cannot go on that far (it is at its end, or the question
  // would go under the heading), the heading's own foot covers what is left, which is then a few
  // pixels and not an empty band. Only the lines BETWEEN the heading and the question can be cut
  // so: the question and what follows it are never under the heading, and never under its foot.
  const cutUnder = (): number => {
    const edge = heading.getBoundingClientRect().bottom;
    let left = 0;
    for (const child of block.children) {
      if (child === heading) continue;
      if (child === ask) break;
      const box = child.getBoundingClientRect();
      if (box.top < edge - 0.5 && box.bottom > edge + 0.5) left = Math.max(left, box.bottom - edge);
    }
    return left;
  };
  /** The foot may reach as far as the question's top edge, and no further. */
  const footRoom = (): number => (ask ? Math.max(0, ask.getBoundingClientRect().top - heading.getBoundingClientRect().bottom) : Infinity);
  const cut = resting() ? cutUnder() : 0;
  if (cut > 0) {
    // (Only while the question stays under the heading: the item is not pushed out at its top for it.)
    const askTop = (ask ?? block).getBoundingClientRect().top;
    if (ask && askTop - cut >= heading.getBoundingClientRect().bottom - 0.5) area.scrollTop += cut;
  }
  heading.style.setProperty('--rest-foot', `${Math.floor(resting() ? Math.min(Math.ceil(cutUnder()), footRoom()) : 0)}px`);
  rest = { area, top: area.scrollTop };
  countAnswers(true);
}

/**
 * True for a control that rests at the foot of its page or card (Back and Continue of "What we
 * found", the buttons that end "Choose the part"): it is always in view, so it is never scrolled
 * to. (Asked to, the browser would try to lift it clear of the room kept free for those very
 * buttons, and scroll the page under it for nothing.)
 */
function rests(element: HTMLElement): boolean {
  const foot = element.closest<HTMLElement>('.w-foot-area, .w-foot');
  return !!foot && getComputedStyle(foot.closest<HTMLElement>('.w-foot-area') ?? foot).position === 'sticky';
}

/**
 * What is seen together with a control that has the keyboard: a button with the line under it
 * (what will be written, or why it has nothing to do), a field or a list with its label and the
 * line under it. The wrapper that holds them, or the control itself when it stands alone.
 */
function withItsLine(control: HTMLElement): HTMLElement {
  if (control instanceof HTMLButtonElement) {
    const wrap = control.parentElement;
    return wrap?.classList.contains('w-btn') && wrap.querySelector(':scope > .w-tells, :scope > .w-why') ? wrap : control;
  }
  if (control instanceof HTMLInputElement || control instanceof HTMLSelectElement || control instanceof HTMLTextAreaElement) {
    const wrap = control.closest<HTMLElement>('.w-field');
    return wrap?.querySelector(':scope > .w-hint') ? wrap : control;
  }
  return control;
}

/** The line that was just written into the card and is to be seen with whatever has the keyboard (see alsoShow). */
let also: string | null = null;

/**
 * Brings the control that has the keyboard into the card's view together with what belongs to it:
 * the line under it (withItsLine), and a line the page has just written about the last answer
 * (alsoShow) when the two fit the card together. The control itself always wins: where not all of
 * it fits, the card shows the control. The card moves as little as that needs.
 */
function showWithLine(active: HTMLElement): void {
  const area = active.closest<HTMLElement>('.write-panel .step-card');
  if (!area || area === active || rests(active)) return;
  active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const frame = area.getBoundingClientRect();
  const style = getComputedStyle(area);
  // (The card keeps room at its foot for buttons that rest there; see ReviewPanel.)
  const viewTop = frame.top + (parseFloat(style.scrollPaddingTop) || 0);
  const viewBottom = frame.top + area.clientHeight - (parseFloat(style.scrollPaddingBottom) || 0);
  const room = viewBottom - viewTop;
  const own = active.getBoundingClientRect();
  let top = own.top;
  let bottom = own.bottom;
  const take = (other: HTMLElement | null): void => {
    if (!other || other === active || !area.contains(other) || other.getClientRects().length === 0) return;
    const box = other.getBoundingClientRect();
    const nextTop = Math.min(top, box.top);
    const nextBottom = Math.max(bottom, box.bottom);
    // Only what fits the card together with the control: the control is never pushed out for it.
    if (nextBottom - nextTop <= room) {
      top = nextTop;
      bottom = nextBottom;
    }
  };
  take(withItsLine(active));
  take(also === null ? null : document.getElementById(also));
  let by = 0;
  if (bottom > viewBottom + 0.5) by = bottom - viewBottom;
  if (top - by < viewTop - 0.5) by = top - viewTop;
  if (Math.abs(by) >= 1) area.scrollTop += by;
}

/**
 * A line the page has just written into the card about the last answer (what a step now holds,
 * after a torque was typed or kept) is seen together with whatever gets the keyboard next, until
 * the author moves the keyboard by a key.
 */
export function alsoShow(id: string | null): void {
  also = id;
  if (id === null) {
    endTall();
    return;
  }
  heldTall = true;
  for (const panel of document.querySelectorAll<HTMLElement>('.write-panel')) panel.dataset.item = 'on';
}

/** What has the keyboard stays in view: the whole item when it came by "Next thing that needs you", else the control itself, with the line that belongs to it. */
export function keepInView(): void {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement)) return;
  if (item && !item.isConnected) endItem();
  // (A card the author has scrolled by hand stays where they put it until the keyboard moves.)
  if (byHand) return;
  if (shownWhole !== null && active === shownWhole) showWhole(active);
  else {
    shownWhole = null;
    letGo();
    showWithLine(active);
    if (answersNote.peek() !== null) countAnswers();
  }
}

/**
 * Gives the keyboard to what was asked for, as soon as it is on the page. `last`: the page has
 * had its turn to draw again, so the request ends here: if the element is still not there, the
 * fall-back gets the keyboard.
 */
function giveWanted(last: boolean): void {
  const want = wanted;
  if (!want) return;
  if (last) wanted = null;
  const given = want.given;
  if (given) {
    // Already handed over, and that element is still the one on the page under this id: a person who has moved on from it keeps the keyboard where it is.
    if (given.isConnected && given.id === want.id) return;
    // Handed over, and then the page was drawn again with another element under this id: the keyboard is given again only when it is still where it was put, or on nothing.
    if (document.activeElement !== given && !onNothing()) return;
  }
  const element = document.getElementById(want.id);
  // A control inside a folded section ("More for this row", after "Which ones" was left and the card drawn again)
  // cannot take the keyboard: the section it stands in is opened first, so the keyboard goes back to the button it came from.
  if (element) {
    for (let section = element.closest<HTMLDetailsElement>('details:not([open])'); section; section = section.parentElement?.closest<HTMLDetailsElement>('details:not([open])') ?? null) {
      if (!(element.tagName === 'SUMMARY' && element.parentElement === section)) section.open = true;
    }
  }
  if (drawn(element)) {
    const atFoot = rests(element);
    element.focus({ preventScroll: atFoot || want.whole });
    if (document.activeElement === element) {
      want.given = element;
      byHand = false;
      shownWhole = want.whole ? element : null;
      if (!want.whole) letGo();
      // (Asked for by itself: an element that already had the keyboard is not scrolled to by focus(), and a row of a list that was moved may have left the list's visible area.)
      if (want.whole) showWhole(element);
      else if (!atFoot) element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      keyboardPlaced();
      return;
    }
  }
  if (!last) return;
  const orElse = want.orElse === null ? null : document.getElementById(want.orElse);
  if (drawn(orElse)) {
    orElse.focus();
    keyboardPlaced();
  }
}

/**
 * The keyboard goes to the element with this id, as soon as the page has been drawn again. If it
 * is not there even then, `orElse` gets the keyboard (a heading that is always there). `whole`: the
 * id is the heading of an open item, and its question and answers are brought into view too.
 *
 * Not at once: what was just done may be about to draw the page again, and a control with this
 * id may stand there now that is another one afterwards (a row that moves up takes the id of the
 * row above it). The page is drawn again within the same turn, before the next key or click is
 * handled, and whatever draws it calls keepKeyboard(), which hands the keyboard over. So a key
 * that follows at once (T, then Tab, then Enter, sent by a tool with no pause) finds the keyboard
 * where it was asked to be. A key that comes even before that hands it over itself (handOver, on
 * every key press). The timer is the last resort, for a change that drew nothing.
 */
export function focusOn(id: string, orElse: string | null = null, whole = false): void {
  wanted = { id, orElse, whole, given: null };
  window.setTimeout(() => giveWanted(true), 0);
}

/** A key went down: a keyboard that is still owed a place gets it before the key is acted on. */
export function handOver(): void {
  giveWanted(false);
  // (The author goes on: the line about the last answer is no longer brought into view with the keyboard, and the panel no longer keeps its height for it.)
  also = null;
  endTall();
}

/** Where the keyboard goes when the control that had it leaves the page. */
let fallback = 'card-title';
export const setFallback = (id: string): void => {
  fallback = id;
};

/**
 * Called after anything in the panel was drawn again. First the place that was asked for; then,
 * if the page itself took the keyboard away (the control that had it left), the heading it
 * belongs to. A keyboard that a person moved away by pointer is left alone.
 */
export function keepKeyboard(): void {
  // The place that was asked for (see focusOn): the page has just been drawn, so it is handed over now.
  giveWanted(false);
  // What has the keyboard stays in view: an answer that was just pressed may have been pushed down by what it changed above it.
  keepInView();
  // A place was asked for and is not on the page yet: nothing else moves the keyboard meanwhile.
  if (wanted && !wanted.given) return;
  if (document.querySelector('dialog[open]')) return;
  if (!keyboardDropped()) return;
  for (const id of [fallback, 'words-title', 'choose-title', 'which-title', 'card-title', 'found-title', 'write-title']) {
    const element = document.getElementById(id);
    if (element && element.getClientRects().length > 0) {
      element.focus();
      keyboardPlaced();
      return;
    }
  }
}

/**
 * A button. With `why` set it has nothing to do: it stays where it is and can still be reached,
 * is marked unavailable, does nothing when pressed, and its reason is visible text tied to it.
 * A held key never presses it twice.
 */
export function Btn({ id, children, onPress, why, tells, primary, pressed, cls, first }: { id: string; children: ComponentChildren; onPress(): void; why?: string | null; tells?: string | null; primary?: boolean; pressed?: boolean; cls?: string; /** A dialog that opens puts the keyboard here. */ first?: boolean }) {
  const off = why !== undefined && why !== null && why !== '';
  const describedBy = [off ? `${id}-why` : null, tells ? `${id}-tells` : null].filter(Boolean).join(' ') || undefined;
  return (
    <span class={`w-btn${cls ? ` ${cls}` : ''}`}>
      <button
        type="button"
        id={id}
        class={primary ? 'primary' : undefined}
        aria-disabled={off ? 'true' : undefined}
        aria-pressed={pressed === undefined ? undefined : pressed ? 'true' : 'false'}
        aria-describedby={describedBy}
        data-first-focus={first ? true : undefined}
        onKeyDown={oncePerPress}
        onClick={(event) => {
          if (off) {
            event.preventDefault();
            return;
          }
          onPress();
        }}
      >
        {children}
      </button>
      {tells && (
        <span class="w-tells" id={`${id}-tells`}>
          {tells}
        </span>
      )}
      {off && (
        <span class="w-why" id={`${id}-why`}>
          {why}
        </span>
      )}
    </span>
  );
}

const TAGS: Record<string, [string, string]> = {
  Sure: ['✓', 'sure'],
  'Check this': ['?', 'check'],
  'No match': ['!', 'none'],
  'Done by you': ['■', 'author'],
  'Left out': ['–', 'out'],
  Done: ['✓', 'sure'],
  'Needs you': ['?', 'check'],
  Suggested: ['◆', 'suggested'],
  Changed: ['✎', 'author'],
};

/** A state as a word and a shape, never by colour alone. `kind` picks the shape; `text` is what it says. */
export function Tag({ kind, text }: { kind: keyof typeof TAGS | string; text?: string }) {
  const [shape, name] = TAGS[kind] ?? ['•', 'plain'];
  return (
    <span class="w-tag" data-kind={name}>
      <span class="w-shape" aria-hidden="true">
        {shape}
      </span>
      {text ?? kind}
    </span>
  );
}

export interface PickRow {
  key: string;
  title: string;
  /** A second, softer line. */
  note?: string;
  /** A heading drawn above this row. */
  heading?: string;
}

/**
 * A list that is one Tab stop: arrows, Home and End move through it; Enter (or a press) acts on
 * the row. The row with the highlight is the one the buttons under the list act on.
 */
export function PickList({ id, label, rows, active, onActive, onEnter, onLeaveUp, onKey, firstFocus }: { id: string; label: string; rows: readonly PickRow[]; active: number; onActive(index: number): void; onEnter?(index: number): void; onLeaveUp?(): void; onKey?(event: KeyboardEvent): void; firstFocus?: boolean }) {
  const list = useRef<HTMLOListElement>(null);
  const move = (index: number) => {
    onActive(index);
    list.current?.querySelector<HTMLButtonElement>(`[data-row="${index}"]`)?.focus();
  };
  // While the keyboard is in the list, the row with the highlight stays inside the list's visible
  // area: after the highlight moves, and after the row itself was moved (a step moved later takes
  // its row down with it, and a row that keeps the keyboard is not scrolled to by the browser).
  const activeKey = rows[active]?.key;
  useLayoutEffect(() => {
    const within = list.current;
    if (!within || !within.contains(document.activeElement)) return;
    within.querySelector<HTMLElement>(`[data-row="${active}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active, activeKey, rows.length]);
  const keys = useListKeys({ count: rows.length, active, move, ...(onLeaveUp ? { leaveUp: onLeaveUp } : {}) });
  return (
    <ol
      class="pick-list w-list"
      id={id}
      ref={list}
      aria-label={label}
      onKeyDown={(event) => {
        onKey?.(event);
        if (!event.defaultPrevented) keys(event);
      }}
    >
      {rows.length === 0 && <li class="w-empty">Nothing to list.</li>}
      {rows.flatMap((row, index) => [
        row.heading ? (
          <li key={`h-${row.key}`} class="pick-heading">
            <h3>{row.heading}</h3>
          </li>
        ) : null,
        <li key={row.key}>
          <button
            type="button"
            class="pick-row"
            id={`${id}-row-${index + 1}`}
            data-row={index}
            data-key={row.key}
            data-first-focus={firstFocus && index === active ? true : undefined}
            tabIndex={index === active ? 0 : -1}
            aria-current={index === active ? 'true' : undefined}
            onFocus={() => {
              if (index !== active) onActive(index);
            }}
            onKeyDown={oncePerPress}
            onClick={() => {
              onActive(index);
              onEnter?.(index);
            }}
          >
            <span class="pick-words">
              <span class="pick-title">{row.title}</span>
              {row.note && <span class="pick-status">{row.note}</span>}
            </span>
          </button>
        </li>,
      ])}
    </ol>
  );
}

export interface TickRow {
  key: string;
  title: string;
  note?: string;
  /** Cannot be ticked, and why. */
  taken?: string;
  /** A number drawn before the words (the place in a set order). */
  number?: number;
}

/**
 * A list whose rows can be ticked: one Tab stop; arrows, Home and End move; Space ticks.
 * `ticked` holds the keys of the ticked rows. Each row is a real button that says whether it is ticked.
 *
 * Ticked and highlighted are two things and look like two things. A ticked row has a ticked box and
 * the word "ticked". The row with the highlight (the one the arrows are on, and the one the
 * picture shows) has a pointer before its box, a bar and a fill. `lit` false: the highlight the
 * picture shows is in another list, so no row of this one carries those marks.
 */
export function TickList({ id, label, rows, ticked, onToggle, onActive, onRefused, lit = true }: { id: string; label: string; rows: readonly TickRow[]; ticked: ReadonlySet<string>; onToggle(key: string): void; onActive?(index: number): void; onRefused?(row: TickRow): void; lit?: boolean }) {
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const at = Math.min(Math.max(0, rows.length - 1), active);
  const move = (index: number) => {
    setActive(index);
    onActive?.(index);
    list.current?.querySelector<HTMLButtonElement>(`[data-row="${index}"]`)?.focus();
  };
  return (
    <div
      class="pick-list w-list w-ticks"
      id={id}
      ref={list}
      role="listbox"
      aria-multiselectable="true"
      aria-label={label}
      onKeyDown={(event) => {
        const what = tickListKey(event, at, rows.map((row) => row.taken !== undefined));
        if (!what) return;
        event.preventDefault();
        if (what.type === 'move') move(what.to);
        else if (event.repeat) return;
        else if (what.type === 'toggle') {
          const row = rows[what.row];
          if (row) onToggle(row.key);
        } else {
          const row = rows[what.row];
          if (row) onRefused?.(row);
        }
      }}
    >
      {rows.length === 0 && <p class="w-empty">Nothing to list.</p>}
      {rows.map((row, index) => (
        <button
          type="button"
          key={row.key}
          class="pick-row w-tick"
          id={`${id}-row-${index + 1}`}
          role="option"
          data-row={index}
          data-key={row.key}
          tabIndex={index === at ? 0 : -1}
          aria-current={lit && index === at ? 'true' : undefined}
          aria-selected={ticked.has(row.key) ? 'true' : 'false'}
          aria-disabled={row.taken !== undefined ? 'true' : undefined}
          onFocus={() => {
            if (index !== active) setActive(index);
            // (Also when the list is come back to: the row with the highlight is what the picture marks.)
            onActive?.(index);
          }}
          onClick={() => {
            // (Space is handled by the list above; a press of the pointer or Enter ticks too.)
            setActive(index);
            if (row.taken !== undefined) onRefused?.(row);
            else onToggle(row.key);
          }}
          onKeyDown={(event) => {
            // The button's own Space would press it a second time after the list has ticked it.
            if (event.key === ' ') event.preventDefault();
            oncePerPress(event);
          }}
          onKeyUp={(event) => {
            if (event.key === ' ') event.preventDefault();
          }}
        >
          <span class="w-here" aria-hidden="true">
            {lit && index === at ? '▸' : ''}
          </span>
          <span class="w-box" aria-hidden="true">
            {ticked.has(row.key) ? '☑' : '☐'}
          </span>
          <span class="pick-words">
            <span class="pick-title">
              {row.number !== undefined ? `${row.number}. ` : ''}
              {row.title}
            </span>
            <span class="pick-status">{[ticked.has(row.key) ? 'ticked' : 'not ticked', row.taken ?? row.note].filter(Boolean).join(' · ')}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

/** A labelled text field. */
export function Field({ id, label, value, onInput, hint, type = 'text', wide, rows }: { id: string; label: string; value: string; onInput(value: string): void; hint?: string | null; type?: 'text' | 'number'; wide?: boolean; rows?: number }) {
  return (
    <div class={`w-field${wide ? ' w-wide' : ''}`}>
      <label for={id}>{label}</label>
      {rows ? (
        <textarea id={id} rows={rows} value={value} aria-describedby={hint ? `${id}-hint` : undefined} onInput={(event) => onInput(event.currentTarget.value)} />
      ) : (
        <input id={id} type="text" inputMode={type === 'number' ? 'decimal' : undefined} value={value} autocomplete="off" aria-describedby={hint ? `${id}-hint` : undefined} onInput={(event) => onInput(event.currentTarget.value)} />
      )}
      {hint && (
        <span class="w-hint" id={`${id}-hint`}>
          {hint}
        </span>
      )}
    </div>
  );
}

/** A labelled list to choose one of. Nothing happens when the choice changes: a button beside it acts. */
export function Choice({ id, label, value, options, onChange, hint }: { id: string; label: string; value: string; options: readonly { value: string; label: string }[]; onChange(value: string): void; hint?: string | null }) {
  return (
    <div class="w-field">
      <label for={id}>{label}</label>
      <select id={id} value={value} aria-describedby={hint ? `${id}-hint` : undefined} onChange={(event) => onChange(event.currentTarget.value)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {hint && (
        <span class="w-hint" id={`${id}-hint`}>
          {hint}
        </span>
      )}
    </div>
  );
}
