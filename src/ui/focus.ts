/**
 * Where the keyboard goes when the thing that had it leaves the page. Without this, focus falls
 * back to the top of the page: the next Tab starts again at the 3D view and a screen reader is
 * left nowhere.
 */
import type { Engine } from '../engine/engine';

/** The handle of the parts sheet (narrow screens). */
export const SHEET_TOGGLE_ID = 'sheet-toggle';
/** The 3D view (see index.html). */
const STAGE_ID = 'stage';
/** The page's main heading: the title of the guide (see App.tsx). It takes the keyboard after a change of guide. */
export const GUIDE_TITLE_ID = 'guide-title';
/** The heading of the card that says a guide could not be opened (see StatusCard.tsx). */
export const PROBLEM_TITLE_ID = 'problem-title';

/** True when the element is on the page and drawn (not inside something hidden). */
const showing = (element: Element | null): element is HTMLElement => element instanceof HTMLElement && element.getClientRects().length > 0;

/**
 * Puts the keyboard on the handle of the parts sheet. Used when the sheet is closed from inside
 * (a part was chosen in it), which hides the row or the search box that had the keyboard.
 */
export function focusSheetHandle(): void {
  const handle = document.getElementById(SHEET_TOGGLE_ID);
  if (showing(handle)) handle.focus();
}

/**
 * Clears the selection. The details card goes with it, so when the keyboard was inside the card
 * (on Clear or More) it is moved first: to the part's row in the parts list when the list is
 * showing, else to the 3D view.
 */
export function clearSelection(engine: Engine): void {
  const card = document.querySelector('.details');
  const hadKeyboard = !!card && card.contains(document.activeElement);
  if (hadKeyboard) {
    // The selected part is the list's Tab stop (see PartList), so this is its row.
    const row = document.querySelector('.part-list .part-row[tabindex="0"]');
    if (showing(row)) row.focus();
    else document.getElementById(STAGE_ID)?.focus();
  }
  engine.selectPart(null);
}

/**
 * A change of guide has taken the page away from under the keyboard: puts it on the page's main
 * heading (the guide's title; the next Tab is then "Build it step by step"), else on the 3D view.
 * Returns the element that got it.
 */
export function focusGuideTitle(): HTMLElement | null {
  const heading = document.getElementById(GUIDE_TITLE_ID);
  const target = showing(heading) ? heading : document.getElementById(STAGE_ID);
  target?.focus({ preventScroll: true });
  return document.activeElement === target ? target : null;
}

/**
 * The new guide is on screen (or could not be opened): where the keyboard belongs now. The heading
 * of the problem card when the guide could not be opened; the heading of "Guide check" when the
 * guide has steps that cannot be used (that section says why there is no way into them); otherwise
 * the page's main heading. Returns the element that got it.
 */
export function focusNewGuide(failed: boolean): HTMLElement | null {
  const wanted = failed ? document.getElementById(PROBLEM_TITLE_ID) : document.querySelector<HTMLElement>('.panel .guide-check[open] > summary');
  if (showing(wanted)) {
    wanted.focus();
    if (document.activeElement === wanted) return wanted;
  }
  return focusGuideTitle();
}

/**
 * "Show why" beside "Steps switched off": opens "Guide check" in the panel and puts the keyboard on
 * its heading (the line that opens and closes it). False when it is not drawn.
 */
export function focusGuideCheck(): boolean {
  const section = document.querySelector<HTMLDetailsElement>('.panel .guide-check');
  if (!section) return false;
  section.open = true;
  const heading = section.querySelector<HTMLElement>(':scope > summary');
  if (!showing(heading)) return false;
  heading.focus();
  return document.activeElement === heading;
}

/** An element the keyboard should go to as soon as it has been drawn (it may not be on the page yet). */
let wanted: string | null = null;

/**
 * Asks for the keyboard to be put on the element with this id. If it is on the page now, it gets
 * the keyboard now; otherwise whoever draws it calls giveWantedFocus() after drawing.
 */
export function wantFocus(id: string): void {
  wanted = id;
  giveWantedFocus();
}

/** Puts the keyboard on the element that was asked for, if it has been drawn. */
export function giveWantedFocus(): void {
  if (wanted === null) return;
  const element = document.getElementById(wanted);
  if (!showing(element)) return;
  wanted = null;
  element.focus();
}
