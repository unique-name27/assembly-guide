/**
 * The little of the print page that the app always carries: whether the address asks for it
 * (`?print=1` before the usual `#/g/<guide>`), and the addresses into it and back out. The page
 * itself (ui/print/) is one chunk, loaded only when the address asks for it (see main.tsx), as
 * "Write the steps" is (writeMode.ts). Pure: no page state, so it is read in node by its test.
 */
import { routeHash } from '../route';

const PRINT_PARAM = 'print';

/** The address asks for the print page. */
export function printWanted(search: string): boolean {
  try {
    return new URLSearchParams(search).get(PRINT_PARAM) === '1';
  } catch {
    return false;
  }
}

/** The print page of a guide, from the address the page is open at: the same address with `print=1`, and the guide's own hash (no step). */
export function printAddress(pageAddress: string, guideId: string): string {
  try {
    const address = new URL(pageAddress);
    address.searchParams.set(PRINT_PARAM, '1');
    address.hash = routeHash(guideId, null);
    return address.href;
  } catch {
    return `./?${PRINT_PARAM}=1${routeHash(guideId, null)}`;
  }
}

/** "Back to the guide": the print page's own address without `print=1`. */
export function guideAddress(pageAddress: string): string {
  try {
    const address = new URL(pageAddress);
    address.searchParams.delete(PRINT_PARAM);
    return address.href;
  } catch {
    return './';
  }
}
