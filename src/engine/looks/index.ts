/**
 * The looks the guide can be drawn in. To add one: write a file next to this one that exports a
 * Look, and add it to LOOKS. The "Look" control, the address (?look=name) and the engine pick it
 * up from here.
 */
import { BLUEPRINT } from './blueprint';
import type { Look } from './look';
import { NIGHT } from './night';
import { STUDIO } from './studio';

export type { Finish, FloorLabelStyle, LightSpec, Look, PageColours } from './look';
export { BLUEPRINT, NIGHT, STUDIO };

/** In the order the "Look" control shows them. The first is the default. */
export const LOOKS: readonly Look[] = [STUDIO, BLUEPRINT, NIGHT];
export const DEFAULT_LOOK: Look = STUDIO;

/** The look with this name, or null when there is none. Capital letters and spaces around it do not matter. */
export function lookNamed(name: string | null | undefined): Look | null {
  if (!name) return null;
  const wanted = name.trim().toLowerCase();
  return LOOKS.find((look) => look.name === wanted) ?? null;
}

/**
 * Which look to start in: the one named in the address (?look=studio|blueprint|night) wins, then
 * the one this browser remembered, then the default.
 */
export function startLook(search: string, remembered: string | null): Look {
  let fromAddress: string | null = null;
  try {
    fromAddress = new URLSearchParams(search).get('look');
  } catch {
    fromAddress = null;
  }
  return lookNamed(fromAddress) ?? lookNamed(remembered) ?? DEFAULT_LOOK;
}
