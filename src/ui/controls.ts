/**
 * Small helpers shared by the player's controls.
 *
 * A control that has nothing to do stays where it is and stays focusable (positions must not
 * change under a keyboard or an automation tool): it is marked `aria-disabled`, pressing it does
 * nothing, and the reason is visible text beside it, tied to it with `aria-describedby`.
 */

/**
 * For a section of the panel that opens and closes ("Model check", "Guide check"): when it is
 * opened and the panel's body then holds more than fits, the body scrolls to its end, so that the
 * section that was just opened and everything under it are in view (the sections are the last
 * things in the panel; what scrolls away is at the top). Closing it lets the body fall back by itself.
 */
export function showOpenedSection(event: Event): void {
  const section = event.currentTarget;
  if (!(section instanceof HTMLDetailsElement) || !section.open) return;
  const body = section.closest<HTMLElement>('.panel-body');
  if (body && body.scrollHeight > body.clientHeight + 1) body.scrollTop = body.scrollHeight - body.clientHeight;
}

/** A held Enter (key repeat) must not press a button again and again. Put on `onKeyDown`. */
export function oncePerPress(event: KeyboardEvent): void {
  if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
}

/** The click handler of a control that may be unavailable. */
export function pressUnless(unavailable: boolean, action: () => void): (event: Event) => void {
  return (event) => {
    if (unavailable) {
      event.preventDefault();
      return;
    }
    action();
  };
}

/** "2 x", "16 x": how many, as the kit list and the step card write it. */
export const times = (qty: number): string => `${qty} x`;
