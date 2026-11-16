/**
 * The keys of "Write the steps" that work anywhere on its review. Single keys follow the
 * player's rule: ignored while typing, on a slider, inside a list, with a dialog open, when
 * switched off in More, and on key repeat. No single key settles anything: each one only goes
 * somewhere or opens something. Ctrl+Z is Undo outside a text box.
 */
import type { Writer } from '../../author/controller';
import { showDialog } from '../Dialogs';
import { focusOn } from './bits';
import { goToNext } from './ReviewPanel';

/** Handles a key press. True when the key was this mode's (the page then does nothing more with it). */
export function writeKey(writer: Writer, event: KeyboardEvent, singleKeys: boolean): boolean {
  if (event.defaultPrevented || writer.screen.peek() !== 'review') return false;
  if (document.querySelector('dialog[open]')) return false;
  const target = event.target as HTMLElement | null;
  const typing = target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || !!target?.isContentEditable || (target instanceof HTMLInputElement && !['checkbox', 'radio', 'range', 'button', 'file'].includes(target.type));
  const key = event.key.toLowerCase();
  if ((event.ctrlKey || event.metaKey) && !event.altKey && key === 'z') {
    if (typing) return false; // the text box's own undo
    event.preventDefault();
    if (!event.repeat) writer.undo();
    return true;
  }
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  const sub = writer.sub.peek();
  if (event.key === 'Escape') {
    // "Choose the part", "Which ones" and "Edit the words" handle Escape themselves when the keyboard is inside them.
    if (sub.kind === 'none') return false;
    event.preventDefault();
    const back = writer.closeSub();
    if (back) focusOn(back, 'card-title');
    return true;
  }
  if (typing) return false;
  if (event.key === '/') {
    event.preventDefault();
    if (sub.kind === 'choose') document.getElementById('choose-search')?.focus();
    return true;
  }
  if (!singleKeys || event.repeat || (target instanceof HTMLInputElement && target.type === 'range') || target?.closest('.part-list, .pick-list')) return false;
  if (key === 't') goToNext(writer);
  else if (key === 'n') writer.next();
  else if (key === 'b') writer.back();
  else if (key === 's') showDialog('write-outline');
  else if (key === 'd') showDialog('write-todo');
  else if (key === 'p') void writer.preview();
  else return false;
  event.preventDefault();
  return true;
}
