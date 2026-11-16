/**
 * The link to one step, and whether a phone could open it at all. Kept apart from qr.ts so that
 * asking does not load the code's encoder.
 */
import { routeHash } from '../route';

/**
 * True when the page is open from this computer only (`localhost`, `127.0.0.1`, `[::1]`, a name
 * ending in `.localhost`, or a file): a phone that scanned a code for such an address would find
 * nothing, so no code is drawn.
 */
export function onThisComputerOnly(where: { protocol: string; hostname: string }): boolean {
  if (where.protocol === 'file:') return true;
  const host = where.hostname.toLowerCase().replace(/\.$/, '');
  return host === 'localhost' || host.endsWith('.localhost') || host === '127.0.0.1' || host === '[::1]' || host === '::1' || host === '';
}

/** The whole address of step `n` (counted from 1) of a guide, from the address the page is open at. A look or tier in the address is kept. */
export function stepLink(pageAddress: string, guideId: string, n: number | 'done'): string {
  try {
    const address = new URL(pageAddress);
    address.hash = routeHash(guideId, n);
    address.searchParams.delete('code');
    return address.href;
  } catch {
    return routeHash(guideId, n);
  }
}
