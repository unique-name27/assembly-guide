/**
 * The root of "Write the steps": the panel (one of three screens at a time: "Bring your file",
 * "What we found", the review), its dialogs, the band over a preview, and the mode's keys.
 * This file and everything it imports is one chunk of the page, loaded when the mode is first
 * opened; the page itself imports nothing else of the mode.
 */
import { useCallback, useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { effect } from '@preact/signals';
import type { Writer } from '../../author/controller';
import type { Player } from '../../player/controller';
import { useFurniture } from '../furniture';
import { openDialog } from '../state';
import { handOver, keepKeyboard } from './bits';
import { DeleteDraftDialog } from './DeleteDraftDialog';
import { FinishDialog } from './FinishDialog';
import { FoundScreen } from './FoundScreen';
import { OutlineDialog } from './OutlineDialog';
import { PrivateNote } from '../PrivateNote';
import { ReviewPanel } from './ReviewPanel';
import { StartScreen } from './StartScreen';
import { TodoDialog } from './TodoDialog';
import { WriteMoreDialog } from './WriteMoreDialog';
import './write.css';

export { createWriter } from '../../author/controller';
export { draftShelf, idbKv } from '../../author/shelf';
export { writeKey } from './keys';
export { PreviewBand } from './PreviewBand';
export { MarkRings } from './MarkRings';
export { focusOn } from './bits';

/** The write panel: it stands where the step panel stands, by the same rule. */
export function WritePanel({ writer, side, low }: { writer: Writer; side: boolean; low: boolean }) {
  const furniture = useFurniture<HTMLElement>(true);
  const panel = useRef<HTMLElement | null>(null);
  // (One and the same function for as long as the panel is on the page: see PreviewBand.)
  const setPanel = useCallback(
    (element: HTMLElement | null) => {
      panel.current = element;
      furniture(element);
    },
    [furniture],
  );
  const screen = writer.screen.value;
  useLayoutEffect(() => {
    document.documentElement.dataset.writeScreen = screen;
    return () => {
      delete document.documentElement.dataset.writeScreen;
    };
  }, [screen]);
  useEffect(() => {
    // Every real key press is counted (for the count of presses between "Next thing that needs you" and the answer).
    // And before a key is acted on, a keyboard that is still owed a place is given it: a Tab that follows T with no
    // pause (a tool that sends keys) then starts from the heading T went to, not from wherever the keyboard was left.
    const onKey = (event: KeyboardEvent) => {
      handOver();
      if (!event.repeat) writer.noteKey();
    };
    const onHide = () => writer.pageHide();
    // Only when the browser would not keep the draft: leaving the page would lose it.
    const onLeave = (event: BeforeUnloadEvent) => {
      if (writer.keptIn() === 'memory' && writer.draft.peek() !== null) event.preventDefault();
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pagehide', onHide);
    window.addEventListener('beforeunload', onLeave);
    // The keyboard is never left on nothing: looked at after anything in the panel was drawn again, and after a dialog closed.
    const watch = new MutationObserver(() => keepKeyboard());
    if (panel.current) watch.observe(panel.current, { childList: true, subtree: true });
    // A dialog that closes hands the keyboard back to the button that opened it. When that button has gone meanwhile (the card was drawn again), the keyboard would be on nothing.
    let wasOpen = false;
    const stopDialogs = effect(() => {
      const open = openDialog.value !== null;
      if (wasOpen && !open) window.setTimeout(keepKeyboard, 0);
      wasOpen = open;
    });
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('beforeunload', onLeave);
      watch.disconnect();
      stopDialogs();
    };
  }, [writer]);
  useLayoutEffect(() => {
    keepKeyboard();
  });
  // Blown apart, so that a part the author is asked about can be seen (after the panel is on the page: see the controller).
  const opened = writer.model.value;
  useEffect(() => {
    if (opened) writer.blowApart();
  }, [opened, screen === 'review']);
  return (
    <aside
      class="step-panel write-panel"
      ref={setPanel}
      aria-label="Write the steps"
      data-write-screen={screen}
      data-low={low ? 'true' : 'false'}
      data-sub={screen === 'review' ? writer.sub.value.kind : 'none'}
    >
      <PrivateNote />
      {screen === 'start' && <StartScreen writer={writer} />}
      {screen === 'found' && <FoundScreen writer={writer} />}
      {screen === 'review' && <ReviewPanel writer={writer} side={side} low={low} />}
      <p class="visually-hidden" id="write-live" role="status" aria-live="polite">
        {writer.spoken.value}
      </p>
    </aside>
  );
}

/** The dialogs of the mode. `lists`: the head of the panel is one row, so "Menu" also holds its buttons. */
export function WriteDialogs({ writer, player, lists }: { writer: Writer; player: Player; lists: boolean }) {
  return (
    <>
      <OutlineDialog writer={writer} />
      <TodoDialog writer={writer} />
      <FinishDialog writer={writer} />
      <WriteMoreDialog writer={writer} player={player} lists={lists} />
      <DeleteDraftDialog writer={writer} />
    </>
  );
}
