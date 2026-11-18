/**
 * One line of text, shown only for a guide kept on this computer (the dev server's private guides,
 * see tools/private-guides.mjs): it says so in words, never by colour alone. A built site never
 * shows it, because a built site never serves a private guide.
 */
import { privateHere } from './state';

export const PRIVATE_NOTE = 'Private guide: it is only on this computer and is not on the public site. Do not share it.';

export function PrivateNote() {
  if (!privateHere.value) return null;
  return (
    <p class="private-note" id="private-note" role="note">
      {PRIVATE_NOTE}
    </p>
  );
}
