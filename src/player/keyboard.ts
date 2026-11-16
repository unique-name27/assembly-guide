/**
 * Where the keyboard is while building step by step, and where it goes when the control that had
 * it leaves the page. A change of step redraws the card: a warning's button, "Skip this step",
 * the card of a selected part can all go, and without this the keyboard would fall back to the
 * page itself, where the next Tab starts again at the 3D view and a screen reader is left nowhere.
 *
 * The rule: the keyboard is always on something that is in the page and can be seen. After a
 * change of step it stays where it was when that is still so; otherwise it goes to the step: its
 * title when the title is in view, else the card itself (always in view, named by the title).
 */

/** The step's title and its card (see StepCard.tsx). */
export const TITLE_ID = 'step-title';
export const CARD_ID = 'step-card';
/** The 3D view (see index.html): it is the whole window behind the panels, so it always counts as in view. */
const STAGE_ID = 'stage';

const isTickBox = (element: Element): boolean => element instanceof HTMLInputElement && (element.type === 'checkbox' || element.type === 'radio');

/**
 * True when the element is in the page, drawn, wholly inside the window and inside every
 * scrolling or clipping area that holds it, and nothing lies over it (the band with the tool and
 * the torque resting at the foot of the card, another panel).
 */
export function inView(element: Element | null): boolean {
  if (!(element instanceof HTMLElement) || !element.isConnected) return false;
  if (element.id === STAGE_ID) return element.getClientRects().length > 0;
  // A tick box is pressed by its whole row: anything of the row on top of it counts as the box itself.
  const own = isTickBox(element) ? (element.closest('label') ?? element) : element;
  const box = element.getBoundingClientRect();
  if (box.width < 1 || box.height < 1) return false;
  let top = 0;
  let left = 0;
  let right = window.innerWidth;
  let bottom = window.innerHeight;
  for (let up = element.parentElement; up && up !== document.body && up !== document.documentElement; up = up.parentElement) {
    const style = getComputedStyle(up);
    if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
    const area = up.getBoundingClientRect();
    top = Math.max(top, area.top);
    left = Math.max(left, area.left);
    right = Math.min(right, area.right);
    bottom = Math.min(bottom, area.bottom);
  }
  if (box.top < top - 1 || box.left < left - 1 || box.right > right + 1 || box.bottom > bottom + 1) return false;
  // What is on top at its middle, near its top edge and near its bottom edge is the element itself.
  const x = box.left + box.width / 2;
  const inset = Math.min(4, box.height / 2);
  for (const y of [box.top + inset, box.top + box.height / 2, box.bottom - inset]) {
    const hit = document.elementFromPoint(x, y);
    if (!hit || !(hit === own || own.contains(hit))) return false;
  }
  return true;
}

/** True when the keyboard is on nothing, or on something that has left the page or cannot be seen. */
export function keyboardLost(): boolean {
  const active = document.activeElement;
  return !active || active === document.body || active === document.documentElement || !inView(active);
}

/**
 * Puts the keyboard on the step on screen: on its title when the title can be seen, else on the
 * card (which scrolls, takes the keyboard and is named by the title). Nothing is scrolled: the
 * card stays at its top, where a warning is.
 *
 * Only where the card itself cannot be seen whole (a very short window, where the page is one
 * scrolling column and the card does not scroll by itself) the title gets the keyboard and the
 * browser brings it into view. Returns false when there is no step card in the page.
 */
export function focusStep(): boolean {
  const title = document.getElementById(TITLE_ID);
  if (title && inView(title)) {
    title.focus({ preventScroll: true });
    return document.activeElement === title;
  }
  const card = document.getElementById(CARD_ID);
  if (!card || card.getClientRects().length === 0) return false;
  if (inView(card) || !title) {
    card.focus({ preventScroll: true });
    return document.activeElement === card;
  }
  title.focus({ preventScroll: true });
  // (Asked for by itself: a title that already has the keyboard, from the step before, would not be scrolled to by focus().)
  title.scrollIntoView({ block: 'nearest' });
  return document.activeElement === title;
}

/** The last element that took the keyboard. */
let last: Element | null = null;
let watching = false;

/**
 * Starts noting which element has the keyboard, so that it can be told when the page itself took
 * it away: the element was taken off the page, or moved within it (a change of layout when a phone
 * is turned puts the panels in another order, and a moved element loses the keyboard).
 */
export function watchKeyboard(): void {
  if (watching) return;
  watching = true;
  document.addEventListener('focusin', (event) => {
    last = event.target instanceof Element ? event.target : null;
  });
  // A press of the mouse or a finger: where the keyboard goes next is the person's own doing, the
  // page's background included, so nothing is "lost" by it. (A control that is pressed notes itself again.)
  document.addEventListener(
    'pointerdown',
    () => {
      last = null;
    },
    true,
  );
}

/**
 * When the page itself took the keyboard away and nothing has it now: the element that had it
 * (still in the page when it was only moved, not when it was taken off). Otherwise null: a person
 * who clicked on the background has the keyboard on nothing on purpose, and it is left there, and
 * so is a keyboard that has gone to the browser's own controls.
 */
export function keyboardDropped(): Element | null {
  const active = document.activeElement;
  if (active && active !== document.body && active !== document.documentElement) return null;
  return document.hasFocus() ? last : null;
}

/** Forgets the element noted by watchKeyboard() (after the keyboard was given a new place). */
export function keyboardPlaced(): void {
  last = document.activeElement instanceof Element && document.activeElement !== document.body ? document.activeElement : null;
}
