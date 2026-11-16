/**
 * The page's side of a look: the colours of the panels, the name tag and the ring come from the
 * look (engine/looks) and are handed to the stylesheet as custom properties. The choice of look
 * and the quality tier the device settled on are remembered in this browser.
 */
import { LOOKS, type Look } from '../engine/looks';

const LOOK_KEY = 'ag-look';
const TIER_KEY = 'ag-tier';
/** The few colours the page needs before any script has loaded (see index.html), for every look. */
const PAINT_KEY = 'ag-paint';

/** Reads a remembered value; null when there is none or the browser does not allow storage. */
function recall(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function remember(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private windows and locked-down browsers refuse; the choice then lasts for this visit only.
  }
}

export const rememberedLook = (): string | null => recall(LOOK_KEY);
export const rememberedTier = (): string | null => recall(TIER_KEY);
export const rememberTier = (tier: string): void => remember(TIER_KEY, tier);

/** `inkSoft` becomes `--ink-soft`, `surface2` becomes `--surface-2`. */
const cssName = (key: string): string => `--${key.replace(/[A-Z0-9]/g, (letter) => `-${letter.toLowerCase()}`)}`;

/** Gives the page a look's colours. */
export function applyPageLook(look: Look): void {
  const root = document.documentElement;
  for (const [key, value] of Object.entries(look.page)) {
    if (key !== 'scheme') root.style.setProperty(cssName(key), value);
  }
  // The colour the selected part takes on in the 3D view, for the small map that marks the same part.
  root.style.setProperty('--selected', look.selection.colour);
  root.style.colorScheme = look.page.scheme; // scroll bars, sliders and text boxes follow
  root.dataset.look = look.name;
}

/** Remembers the look for the next visit, and what the page should be painted with before its script has loaded. */
export function rememberLook(look: Look): void {
  remember(LOOK_KEY, look.name);
  const paint: Record<string, unknown> = { last: look.name };
  for (const each of LOOKS) paint[each.name] = [each.page.backdrop, each.page.ink, each.page.scheme];
  remember(PAINT_KEY, JSON.stringify(paint));
}

/** Keeps a ?look=... in the address in step with the look chosen on the page, so reloading does not undo the choice. */
export function updateAddress(look: Look): void {
  try {
    const address = new URL(window.location.href);
    if (!address.searchParams.has('look') || address.searchParams.get('look') === look.name) return;
    address.searchParams.set('look', look.name);
    window.history.replaceState(window.history.state, '', address);
  } catch {
    // An address that cannot be rewritten is left alone.
  }
}

/** True when the address asks for the drawing read-out (?debug=1). */
export function debugWanted(search: string): boolean {
  try {
    return new URLSearchParams(search).get('debug') === '1';
  } catch {
    return false;
  }
}
