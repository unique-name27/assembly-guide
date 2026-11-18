/**
 * Screen C, the review: the head (where the draft is kept, how much still needs the author, and
 * the buttons to the lists), one card at a time, and at the foot the three buttons that never
 * move: Back, Next, and "Next thing that needs you".
 *
 * Where the panel stands under the picture, or in a short window, the head is one row: which card
 * of how many, "Move view", and "Menu", which holds the six buttons.
 */
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { Writer } from '../../author/controller';
import { words } from '../../author/words';
import { oncePerPress } from '../controls';
import { showDialog } from '../Dialogs';
import { PadToggle } from '../ViewPad';
import { Btn, focusOn, Tag, watchCard } from './bits';
import { ChooseCard } from './ChooseCard';
import { MarkedLine } from './MarkRings';
import { StepReview } from './StepReview';
import { WhichCard } from './WhichCard';
import { WordsForm } from './WordsForm';

/**
 * "Next thing that needs you": the keyboard goes to the item's heading, never to the button that
 * settles it, and the item's question and answers are brought into view with the heading.
 */
export function goToNext(writer: Writer): void {
  const target = writer.needs();
  if (target) focusOn(target.focusId, 'card-title', true);
}

/** The six buttons of the head (in "Menu" where the head is one row). */
export function HeadButtons({ writer, inMenu }: { writer: Writer; inMenu?: boolean }) {
  const open = writer.questions.value.length;
  const undo = writer.undoLabel.value;
  const after = (act: () => void) => () => {
    act();
  };
  return (
    <div class="step-menu w-menu" role="group" aria-label="Lists and tools">
      <button type="button" id="write-steps" data-first-focus={inMenu ? true : undefined} title="Every step of the draft (S)" onClick={after(() => showDialog('write-outline'))}>
        Steps
      </button>
      <button type="button" id="write-todo" title="What still needs you, and what is worth checking (D)" onClick={after(() => showDialog('write-todo'))}>
        To do ({open})
      </button>
      <button
        type="button"
        id="write-preview"
        title="Shows the draft in the real player (P)"
        onKeyDown={oncePerPress}
        onClick={() => {
          void writer.preview();
        }}
      >
        Preview
      </button>
      <button
        type="button"
        id="write-undo"
        aria-disabled={undo === null ? 'true' : undefined}
        aria-describedby="write-undo-what"
        title={undo === null ? 'Nothing to undo yet (Ctrl+Z)' : `Takes back: ${undo} (Ctrl+Z)`}
        onKeyDown={oncePerPress}
        onClick={(event) => {
          if (undo === null) {
            event.preventDefault();
            return;
          }
          writer.undo();
        }}
      >
        Undo
      </button>
      <button type="button" id="write-finish" title="Save the finished guide, or the draft, as a file" onClick={after(() => showDialog('write-finish'))}>
        Finish
      </button>
      <button type="button" id="write-more" title="About this guide, the file, saved drafts, the keys and the way out" onClick={after(() => showDialog('write-more'))}>
        More
      </button>
    </div>
  );
}

/** Where the draft is kept, in words. */
export function savedWords(writer: Writer): string {
  const line = writer.savedLine.value;
  return line.state === 'saved' && line.kept === 'memory' ? 'This browser will not keep drafts. Save the draft as a file before you close this page.' : line.state === 'saved' ? `Draft. Kept in this browser. Saved ${line.at}.` : 'Draft. Kept in this browser.';
}

/** Where the draft is kept, and what to do when another tab changed it. */
export function SavedLine({ writer }: { writer: Writer }) {
  const line = writer.savedLine.value;
  if (line.state === 'newer') {
    return (
      <div class="w-saved" id="write-saved" data-state="newer">
        <p role="alert">This draft was changed in another tab or window.</p>
        <div class="w-row">
          <Btn id="write-load-newer" onPress={() => void writer.loadNewer()}>
            Load the newer version
          </Btn>
          <Btn id="write-keep-copy" onPress={() => writer.keepCopy()}>
            Keep mine as a copy
          </Btn>
        </div>
      </div>
    );
  }
  return (
    <p class="w-saved" id="write-saved" data-state={line.state === 'saved' ? line.kept : 'none'}>
      {savedWords(writer)}
    </p>
  );
}

export function ReviewPanel({ writer, side, low }: { writer: Writer; side: boolean; low: boolean }) {
  const draft = writer.draft.value;
  const card = writer.card.value;
  const visit = writer.visit.value;
  const sub = writer.sub.value;
  const open = writer.questions.value.length;
  const ready = writer.readiness.value;
  const undo = writer.undoLabel.value;
  const problems = writer.previewProblems.value;
  const area = useRef<HTMLDivElement>(null);
  // Every change of card, and every change of what stands in the card, starts at its top.
  useLayoutEffect(() => {
    area.current?.scrollTo(0, 0);
  }, [visit, sub.kind]);
  // The card says when it is scrolled, so that a keyboard that was scrolled out of view is said in the line under the card (see noteKeyboard in bits.tsx).
  useLayoutEffect(() => {
    if (area.current) watchCard(area.current);
  });
  // The buttons that end "Choose the part", "Which ones" and the words form rest at the foot of the card.
  // Whatever takes the keyboard is scrolled clear of them: the card is told how tall they are (they grow when a reason is shown under a button).
  useLayoutEffect(() => {
    const card = area.current;
    const foot = card?.querySelector<HTMLElement>('.w-sub > .w-foot, .w-sub > .w-foot-area');
    if (!card || !foot) return;
    const tell = () => {
      card.style.scrollPaddingBottom = `${Math.ceil(foot.getBoundingClientRect().height) + 8}px`;
    };
    tell();
    const watch = new ResizeObserver(tell);
    watch.observe(foot);
    return () => {
      watch.disconnect();
      card.style.scrollPaddingBottom = '';
    };
  }, [visit, sub.kind]);
  if (!draft) return null;
  const full = side && !low;
  const count = draft.steps.length;
  const where = card === 0 ? 'Arrives fitted' : card > count ? 'The whole guide' : `Step ${card} of ${count}`;
  // The head counts what is open in the whole draft, on every card, and says so ("21 open in all"): beside "Step 12 of 14" a bare
  // "21 things need you" read as 21 things in step 12. (The card's own tag says "Needs you on this card: 1".)
  const state = open > 0 ? words.openInAll(open) : ready.ready ? 'Ready to save as a guide' : ready.faults.length > 0 ? 'Something went wrong inside this tool' : 'Nothing needs you';
  return (
    <>
      <header class="step-head w-head" data-sub={sub.kind === 'none' ? 'none' : 'open'} data-full={full ? 'true' : 'false'}>
        {full ? (
          <>
            <h1 class="step-guide" id="write-title" tabIndex={-1}>
              Write the steps<span class="w-soft">{draft.title.trim() !== '' ? ` · ${draft.title}` : ''}</span>
            </h1>
            <SavedLine writer={writer} />
            <div class="w-staterow">
              {/* Drawn only in a window that is not tall, where the name of the mode and the line about the draft give their rows to the card (see write.css). */}
              {/* (With the long state "Ready to save as a guide" the line is the short one, so that the two stay one row.) */}
              <p class="w-short" id="write-short">
                Write the steps · {writer.savedLine.value.state === 'saved' && writer.savedLine.value.kept === 'memory' ? 'draft not kept by this browser' : open === 0 && ready.ready ? 'draft kept' : 'draft kept in this browser'}
              </p>
              <p id="write-state" class="w-state">
                <Tag kind={open > 0 ? 'Needs you' : ready.ready ? 'Done' : 'Needs you'} text={state.charAt(0).toUpperCase() + state.slice(1)} />
              </p>
            </div>
            <HeadButtons writer={writer} />
            <p class="w-undo" id="write-undo-what" title={undo ?? undefined}>
              {undo === null ? 'Nothing to undo yet.' : `Undo takes back: ${undo}`}
            </p>
          </>
        ) : (
          <>
            <div class="w-thin">
              <h1 class="w-where" id="write-title" tabIndex={-1}>
                {/* The count and its words go to the next line together, where the head is too narrow for one row: the break falls after "Step 4 of 14". */}
                {where}{' '}
                <span class="w-count">
                  · <span id="write-state">{state}</span>
                </span>
              </h1>
              <div class="step-menu">
                {!side && <PadToggle />}
                <button type="button" id="write-menu" title="Steps, To do, Preview, Undo, Finish and More" onClick={() => showDialog('write-more')}>
                  Menu
                </button>
              </div>
            </div>
            {writer.savedLine.value.state === 'newer' || (writer.savedLine.value.state === 'saved' && writer.savedLine.value.kept === 'memory') ? <SavedLine writer={writer} /> : null}
          </>
        )}
        {ready.faults.length > 0 && (
          <div class="w-note" id="write-fault" role="alert">
            <p>{words.toolFault(ready.faults[0]?.code ?? '')}</p>
            <p class="w-soft">{ready.faults[0]?.message}</p>
            <Btn id="write-fault-save" onPress={() => writer.saveDraft()}>
              Save the draft as a file
            </Btn>
          </div>
        )}
        {problems.length > 0 && (
          <div class="w-note" id="write-preview-why" role="alert">
            <p>The preview cannot open yet:</p>
            <ul>
              {problems.slice(0, 4).map((problem, index) => (
                <li key={index}>{problem}</li>
              ))}
            </ul>
          </div>
        )}
      </header>
      <div class="step-card w-card" id="write-card" ref={area} data-sub={sub.kind}>
        {sub.kind === 'choose' ? <ChooseCard key={`choose-${sub.row}`} writer={writer} rowKey={sub.row} back={sub.back} /> : sub.kind === 'which' ? <WhichCard key={`which-${sub.row}`} writer={writer} rowKey={sub.row} ordered={sub.ordered} back={sub.back} /> : sub.kind === 'words' ? <WordsForm key={`words-${sub.step}`} writer={writer} stepId={sub.step} back={sub.back} /> : <StepReview key={`card-${card}`} writer={writer} />}
      </div>
      <nav class="step-nav w-nav" aria-label="Cards">
        {/* Says what the keyboard is on while that has been scrolled out of the card's view (filled in by noteKeyboard in bits.tsx). */}
        {/* A status line: it is said as well as shown. It stays in the page while it is empty, so that its words are news when they come (see write.css). */}
        <p class="w-keyon" id="write-keyon" role="status" hidden />
        <MarkedLine writer={writer} />
        <p class="step-why" id="write-why">
          {card <= 0 ? 'Back: this is the first card.' : card >= count + 1 ? 'Next: this is the last card.' : ''}
        </p>
        <div class="step-nav-row">
          <button type="button" id="write-back" title="The card before (B)" aria-disabled={card <= 0 ? 'true' : undefined} aria-describedby={card <= 0 ? 'write-why' : undefined} onKeyDown={oncePerPress} onClick={() => writer.back()}>
            Back
          </button>
          <button type="button" id="write-next" title="The next card (N)" aria-disabled={card >= count + 1 ? 'true' : undefined} aria-describedby={card >= count + 1 ? 'write-why' : undefined} onKeyDown={oncePerPress} onClick={() => writer.next()}>
            Next
          </button>
          {/* With nothing left that needs the author, the same button in the same place leads to the one thing left to do. */}
          <button type="button" id="write-needs" class="primary" data-leads={open > 0 ? 'next' : 'finish'} title={open > 0 ? 'The next thing that needs you (T)' : 'Save the finished guide, or the draft, as a file'} onKeyDown={oncePerPress} onClick={() => (open > 0 ? goToNext(writer) : showDialog('write-finish'))}>
            {open > 0 ? 'Next thing that needs you' : 'Finish'}
          </button>
        </div>
      </nav>
    </>
  );
}
