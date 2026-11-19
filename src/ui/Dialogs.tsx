/**
 * The page's dialogs (the start card, Steps, Kit, Find, More): native <dialog> elements opened
 * with showModal(), so the browser keeps the keyboard inside the open one, closes it on Escape and
 * hands the keyboard back to the button that opened it. One is open at a time (`openDialog`).
 */
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { openDialog, type DialogName } from './state';

/** Closes whichever dialog is open, at once: the keyboard is back on the button that opened it before anything else happens. */
export function closeDialog(): void {
  for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) dialog.close();
  openDialog.value = null;
}

/** The element the keyboard should start on in the dialog that is about to open (an id), instead of the dialog's usual one. */
let focusWanted: string | null = null;

/** Opens a dialog, optionally with the keyboard on one element of it. */
export function showDialog(name: DialogName, focusId: string | null = null): void {
  focusWanted = focusId;
  openDialog.value = name;
}

/** Holds the dialogs, outside the page's panels. */
export function DialogHost({ children }: { children: ComponentChildren }) {
  return <div class="dialogs">{children}</div>;
}

/**
 * One dialog: a title, a Close button, and its content (drawn only while it is open). It opens
 * and closes itself as `openDialog` says, after its own content has been drawn, and closes any
 * other dialog first, so the keyboard ends up inside the one that opens. The keyboard starts on
 * the element asked for in showDialog(), else on the one marked `data-first-focus`, else on the
 * first control. `onClosed` is told when it has closed (by Escape, Close or closeDialog()).
 */
export function DialogFrame({ name, title, children, onClosed }: { name: DialogName; title: string; children: ComponentChildren; onClosed?: () => void }) {
  const open = openDialog.value === name;
  const element = useRef<HTMLDialogElement>(null);
  const titleId = `${name}-dialog-title`;
  useLayoutEffect(() => {
    const dialog = element.current;
    if (!dialog) return;
    if (!open) {
      if (dialog.open) dialog.close();
      return;
    }
    if (dialog.open) return;
    for (const other of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) other.close();
    dialog.showModal();
    const target = (focusWanted ? document.getElementById(focusWanted) : null) ?? dialog.querySelector<HTMLElement>('[data-first-focus]');
    focusWanted = null;
    if (target && dialog.contains(target)) {
      target.focus();
      target.scrollIntoView({ block: 'nearest' });
    }
  }, [open]);
  return (
    <dialog
      class="dialog"
      id={`${name}-dialog`}
      ref={element}
      data-name={name}
      aria-labelledby={titleId}
      onClose={() => {
        if (openDialog.peek() === name) openDialog.value = null;
        onClosed?.();
      }}
    >
      {open && (
        <>
          <header class="dialog-head">
            <h2 id={titleId}>{title}</h2>
            <button type="button" class="quiet" onClick={closeDialog}>
              Close
            </button>
          </header>
          <div class="dialog-body">{children}</div>
        </>
      )}
    </dialog>
  );
}
