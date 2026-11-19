/**
 * One line of text, shown only for a guide kept on this computer (the dev server's private guides,
 * see tools/private-guides.mjs): it says so in words, never by colour alone. A built site never
 * shows it, because a built site never serves a private guide.
 */
import { privateHere } from './state';
import { PRIVATE_NOTE } from './wording';

export { PRIVATE_NOTE };

export function PrivateNote() {
  if (!privateHere.value) return null;
  return (
    <p class="private-note" id="private-note" role="note">
      {PRIVATE_NOTE}
    </p>
  );
}
