/**
 * "Share this step": the link to the step on screen in a box that can be selected, "Copy link",
 * and the square code a phone's camera reads. The code is black on white whatever the look, with
 * its clear margin, and never smaller than 4 pixels a square. Its encoder is loaded only when this
 * is opened.
 *
 * When the page is open from this computer only (localhost, or a file), a phone could not open the
 * link, so no code is drawn and the page says why. (Adding `code=1` to the address draws it all
 * the same: that is for checking how the code looks.)
 */
import { useEffect, useState } from 'preact/hooks';
import type { Player } from '../player/controller';
import { onThisComputerOnly } from '../player/shareLink';

/** How many pixels one square of the code is drawn at. */
const SQUARE_PX = 4;

const codeForced = (): boolean => {
  try {
    return new URLSearchParams(window.location.search).get('code') === '1';
  } catch {
    return false;
  }
};

export function ShareStep({ player }: { player: Player }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState<{ d: string; size: number; of: string } | null>(null);
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no');
  const state = player.state.value;
  const finished = state.showing >= state.count;
  const what = finished ? 'the end of the guide' : `step ${state.showing + 1}`;
  const link = player.link(finished ? 'done' : state.showing + 1);
  const local = onThisComputerOnly(window.location) && !codeForced();
  // A preview of a draft: the control keeps its place and says why it has nothing to do.
  const isDraft = player.draft.value !== null;

  useEffect(() => {
    if (!open || local || isDraft) return;
    let wanted = true;
    import('./qr')
      .then(({ qrModules, qrPath }) => {
        if (wanted) setCode({ ...qrPath(qrModules(link)), of: link });
      })
      .catch(() => {
        if (wanted) setCode(null);
      });
    return () => {
      wanted = false;
    };
  }, [open, local, link, isDraft]);

  const copy = () => {
    const done = () => setCopied('yes');
    const failed = () => setCopied('failed');
    try {
      const pending = navigator.clipboard?.writeText(link);
      if (pending) pending.then(done, failed);
      else failed();
    } catch {
      failed();
    }
  };

  if (isDraft) {
    return (
      <section class="share">
        <button type="button" id="share-open" aria-disabled="true" aria-describedby="share-draft" onClick={(event) => event.preventDefault()}>
          Share this step
        </button>
        <p id="share-draft" class="share-said">
          A draft has no link yet.
        </p>
      </section>
    );
  }
  return (
    <section class="share">
      <button type="button" id="share-open" aria-expanded={open} aria-controls="share-box" onClick={() => setOpen(!open)}>
        Share this step
        <span class="caret" aria-hidden="true">
          {open ? '▾' : '▸'}
        </span>
      </button>
      {open && (
        <div id="share-box" class="share-box">
          <label for="share-link">Link to {what}</label>
          <div class="share-row">
            <input id="share-link" type="text" readOnly value={link} onFocus={(event) => event.currentTarget.select()} />
            <button type="button" id="share-copy" onClick={copy}>
              Copy link
            </button>
          </div>
          <p class="share-said" role="status">
            {copied === 'yes' ? 'The link is copied.' : copied === 'failed' ? 'The link could not be copied from here. Select it in the box and copy it yourself.' : ''}
          </p>
          {local ? (
            <p id="share-local">This page is open from this computer only, so a phone cannot open the link.</p>
          ) : (
            code &&
            code.of === link && (
              <svg class="share-code" role="img" aria-label={`Code for ${what}. The same link is in the box.`} viewBox={`0 0 ${code.size} ${code.size}`} width={code.size * SQUARE_PX} height={code.size * SQUARE_PX} shape-rendering="crispEdges">
                <rect width={code.size} height={code.size} fill="#ffffff" />
                <path d={code.d} fill="#000000" />
              </svg>
            )
          )}
        </div>
      )}
    </section>
  );
}
