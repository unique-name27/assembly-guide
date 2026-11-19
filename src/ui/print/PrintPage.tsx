/**
 * The print page as it is on screen: a bar at the top (on screen only) with "Print", "Back to the
 * guide", the tick boxes "Pictures" and "Each step on a new page", and a line that says how far the
 * pictures are; then the document itself (PrintDocument.tsx). While the guide is on its way, or when
 * it cannot be printed, the page says so in plain words, with the way back. Never a blank page.
 *
 * "Print" works at any time: while pictures are still being drawn the line beside it says what
 * printing now leaves out. The line is for the eye; the one live region of the page says only that
 * drawing began and that it is done (see startPrint.tsx). That region is drawn once, beside
 * whichever view is on the page (the guide on its way, the document, a problem), and is never
 * replaced: a live region that arrives with its words already in it is not read out, so the words
 * "Drawing the pictures." must land in the one that was already there.
 *
 * In a browser that cannot draw 3D the document is all there in words, and "Pictures" stays in the
 * bar, focusable, marked as not usable, with the line beside "Print" saying why.
 */
import type { ComponentChildren } from 'preact';
import { useLayoutEffect } from 'preact/hooks';
import type { PrintRun } from './startPrint';
import { PrintDocument } from './PrintDocument';

export const PROGRESS_ID = 'print-progress';

/** The line beside "Print". `drawable` is false when this browser cannot draw the pictures at all. */
export function progressWords(progress: { wanted: number; drawn: number; failed: number; drawing: boolean }, pictures: boolean, drawable = true): string {
  if (!drawable) return 'This browser cannot draw 3D pictures (WebGL), so the steps are printed in words only.';
  if (!pictures) return 'Pictures are off: the steps are printed in words only.';
  const settled = progress.drawn + progress.failed;
  if (progress.wanted === 0) return 'This guide has no pictures to draw.';
  if (settled < progress.wanted) return `Drawing picture ${Math.min(settled + 1, progress.wanted)} of ${progress.wanted}. Printing now leaves out the pictures not drawn yet.`;
  if (progress.failed > 0) return `${progress.drawn} of ${progress.wanted} pictures are drawn. ${progress.failed === 1 ? 'One' : progress.failed} could not be drawn; those steps are complete in words.`;
  return `All ${progress.wanted} pictures are drawn.`;
}

/**
 * The tables' scrolling boxes take the keyboard (so they can be scrolled by keys) only while they
 * really scroll: at 320 px the kit and the torque values do, at 960 px they do not, and a stop
 * where the keys do nothing is a stop too many. Looked at again whenever a box or its table changes size.
 */
function useScrollStops(): void {
  useLayoutEffect(() => {
    const judge = () => {
      for (const box of document.querySelectorAll<HTMLElement>('.print-scroll')) {
        const scrolls = box.scrollWidth > box.clientWidth + 1;
        if (scrolls) box.tabIndex = 0;
        else box.removeAttribute('tabindex');
      }
    };
    judge();
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(judge) : null;
    for (const box of document.querySelectorAll<HTMLElement>('.print-scroll')) {
      watch?.observe(box);
      if (box.firstElementChild) watch?.observe(box.firstElementChild);
    }
    window.addEventListener('resize', judge);
    return () => {
      watch?.disconnect();
      window.removeEventListener('resize', judge);
    };
  });
}

function PrintBody({ run }: { run: PrintRun }) {
  const load = run.load.value;
  const back = (
    <a href={run.back} id="print-back" class="print-link">
      Back to the guide
    </a>
  );
  if (load.state !== 'ready') {
    const words =
      load.state === 'loading'
        ? { title: 'Getting the steps ready to print', message: 'The guide is on its way.', hint: null as string | null }
        : { title: load.title, message: load.message, hint: load.hint };
    return (
      <main class="print-doc print-alone" data-print={load.state}>
        <h1 id="print-title">{words.title}</h1>
        <p>{words.message}</p>
        {words.hint && <p>{words.hint}</p>}
        <p class="print-alone-back">{back}</p>
      </main>
    );
  }
  return <ReadyView run={run} back={back} />;
}

function ReadyView({ run, back }: { run: PrintRun; back: ComponentChildren }) {
  useScrollStops();
  const load = run.load.value;
  if (load.state !== 'ready') return null;
  const drawable = run.drawable;
  const pictures = drawable && run.pictures.value;
  const newPages = run.newPages.value;
  const progress = run.progress.value;
  return (
    <>
      <div class="print-bar">
        <div class="print-bar-row">
          <button type="button" id="print-now" class="primary" aria-describedby={PROGRESS_ID} onClick={() => window.print()}>
            Print
          </button>
          {back}
          <label class="check-row">
            <input
              type="checkbox"
              id="print-pictures"
              checked={pictures}
              aria-disabled={drawable ? undefined : 'true'}
              aria-describedby={drawable ? undefined : PROGRESS_ID}
              onClick={(event) => {
                // Not usable here, and still focusable: the line beside "Print" says why.
                if (!drawable) event.preventDefault();
              }}
              onChange={(event) => {
                if (drawable) run.setPictures(event.currentTarget.checked);
              }}
            />
            <span>Pictures</span>
          </label>
          <label class="check-row">
            <input type="checkbox" id="print-pages" checked={newPages} onChange={(event) => run.setNewPages(event.currentTarget.checked)} />
            <span>Each step on a new page</span>
          </label>
        </div>
        <p id={PROGRESS_ID} class="print-progress">
          {progressWords(progress, pictures, drawable)}
        </p>
      </div>
      <main class="print-main">
        <PrintDocument plan={load.plan} file={load.file} where={load.where} pictures={pictures} stepShots={run.stepShots.value} partShots={run.partShots.value} newPages={newPages} />
      </main>
    </>
  );
}

export function PrintPage({ run }: { run: PrintRun }) {
  return (
    <>
      <PrintBody run={run} />
      <p class="visually-hidden" role="status">
        {run.spoken.value}
      </p>
    </>
  );
}
