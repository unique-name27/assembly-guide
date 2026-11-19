/**
 * The page around the 3D canvas. Everything here is ordinary page elements that work by keyboard
 * alone.
 *
 * "Look around" (as before): the panel (title, part list, model check), the dock (the blow-up
 * control, the view buttons and "Move view"), the mark on the selected part, the selected-part
 * details and the status message. On a wide screen the panel is a column on the left, the details
 * are a card in the top corner and the dock sits along the bottom. On a narrow (phone) screen the
 * same three stack at the bottom so the 3D view keeps most of the screen: a compact details strip,
 * the dock, and the parts list as a sheet that starts as just its handle.
 *
 * "Build it step by step": the panel becomes the step panel (see StepPanel.tsx) and the blow-up
 * control gives way to the slider "This step". The lists (Steps, Kit, Find, More) are dialogs.
 *
 * In every layout the pieces are put in the page in the order they are drawn, so the Tab key
 * moves the way the eye does.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { INSET_MS } from '../engine/camera';
import type { Engine } from '../engine/engine';
import type { GuidePlan } from '../guide/compile';
import { BEHIND_ID } from '../player/announce';
import type { Player } from '../player/controller';
import { focusStep, inView, keyboardDropped, keyboardLost, keyboardPlaced } from '../player/keyboard';
import type { PartsFile } from '../schema/parts';
import { DebugPanel } from './DebugPanel';
import { closeDialog, DialogHost, showDialog } from './Dialogs';
import { ExplodeBar } from './ExplodeBar';
import { FindDialog } from './FindDialog';
import { clearSelection, focusGuideCheck, focusGuideTitle, focusNewGuide, giveWantedFocus, GUIDE_TITLE_ID, SHEET_TOGGLE_ID } from './focus';
import { freeArea } from './freeArea';
import { furnitureRects, furnitureVersion, lastingRects, useFurniture } from './furniture';
import { GuideCheck } from './GuideCheck';
import { KitDialog } from './KitDialog';
import { guideTitle } from './labels';
import { LookPicker } from './LookPicker';
import { ModelCheck } from './ModelCheck';
import { KEYS_ID, MoreDialog } from './MoreDialog';
import { PartDetails } from './PartDetails';
import { PartList, SEARCH_ID } from './PartList';
import { PictureMarks } from './PictureMarks';
import { PrivateNote } from './PrivateNote';
import { SelectionMarker } from './SelectionMarker';
import { fitDetailsCard, placeCard } from './cardFit';
import { BUILD_ID, BuildButton, StartDialog } from './StartCard';
import { compactDock, detailsMore, guide, guideId, guideLoad, guideSaid, narrow, padOpen, problem, readyAt, selectedId, sheetOpen, status, stepBehind, stepLow, stepSide, windowSize } from './state';
import { StatusCard } from './StatusCard';
import { FrameButton, StepScrub } from './StepBar';
import { StepPanel } from './StepPanel';
import { StepsDialog } from './StepsDialog';
import { ViewBar } from './ViewBar';
import { PadToggle, ViewPad } from './ViewPad';
import { stepsSwitchedOff, WriteWay } from './WriteWay';
import { loadWriting, writeFailed, writeModule, writer, writeWanted } from './writeMode';

const BODY_ID = 'panel-body';
/** The way into "Write the steps" (see WriteWay.tsx), and the button that opens More while building (see StepPanel.tsx). */
const WRITE_OPEN_ID = 'write-open';
const MORE_OPEN_ID = 'more-open';
/** Panels settle into place just after a guide opens; the picture is not made to glide for that. */
const SETTLE_MS = 600;
/** With the parts sheet pulled up, the 3D view keeps at least this many pixels above the stack, or the strip and the dock step aside. */
const SHEET_BAND_MIN = 96;

/**
 * "Show why" beside "Steps switched off": opens "Guide check" and puts the keyboard on its heading.
 * On a narrow screen the parts sheet is pulled up first, and the keyboard follows once it is drawn.
 */
function showGuideCheck(): void {
  if (narrow.peek() && !sheetOpen.peek()) {
    sheetOpen.value = true;
    requestAnimationFrame(() => requestAnimationFrame(() => focusGuideCheck()));
    return;
  }
  focusGuideCheck();
}

/**
 * The keys that work anywhere on the page. "/" jumps to the search box and Escape clears the
 * selection, as before. While building there are single keys for the player (N, B, R, S, K, W, F
 * and ?), which can be switched off in More; they are ignored while typing, on a slider, inside a
 * list and while a dialog is open. W and K (the kit) work in "Look around" too.
 */
function useShortcuts(engine: Engine | null, player: Player | null): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // "Write the steps" has its own keys (see write/keys.ts). Only Escape goes on from there, to clear the selection.
      const writing = writeWanted.peek() && player?.state.peek().mode !== 'build';
      if (writing) {
        const mode = writer.peek();
        const module = writeModule.peek();
        if (mode && module && module.writeKey(mode, event, player?.settings.peek().singleKeys ?? true)) return;
        if (event.key !== 'Escape') return;
      }
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      // An open dialog has the keyboard to itself (the browser closes it on Escape).
      if (document.querySelector('dialog[open]')) return;
      const target = event.target as HTMLElement | null;
      const typing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || !!target?.isContentEditable;
      const onSlider = target instanceof HTMLInputElement && target.type === 'range';
      const onTickBox = target instanceof HTMLInputElement && (target.type === 'checkbox' || target.type === 'radio');
      const typingText = typing && !onSlider && !onTickBox;
      const building = player?.state.peek().mode === 'build';
      if (event.key === 'Escape') {
        // While building: the move buttons first, then a step that is playing, then the selection.
        if (building && padOpen.peek()) padOpen.value = false;
        else if (building && player?.state.peek().playing) player.pause();
        else if (engine) clearSelection(engine);
        return;
      }
      if (typingText) return;
      if (event.key === '/') {
        event.preventDefault();
        if (building) {
          showDialog('find', SEARCH_ID);
          return;
        }
        sheetOpen.value = true; // on a narrow screen the search box is inside the sheet
        // The box only exists once the sheet has been drawn open.
        requestAnimationFrame(() => document.getElementById(SEARCH_ID)?.focus());
        return;
      }
      if (!player || !player.settings.peek().singleKeys || onSlider || target?.closest('.part-list, .pick-list')) return;
      const key = event.key.toLowerCase();
      if (key === 'w') {
        const id = selectedId.peek();
        if (id !== null && player.plan.peek()) player.where(id);
        return;
      }
      // The kit can be looked at before building too, whenever the guide has steps.
      if (key === 'k' && !building) {
        if (!player.plan.peek()) return;
        showDialog('kit');
        event.preventDefault();
        return;
      }
      if (!building) return;
      if (key === 'n' || key === 'b') {
        if (event.repeat) return; // a held key does not walk through the steps
        if (key === 'n') player.next();
        else player.back();
      } else if (key === 'r') {
        if (!event.repeat) player.toggle();
      } else if (key === 's') showDialog('steps');
      else if (key === 'k') showDialog('kit');
      else if (key === 'f') player.frame();
      else if (event.key === '?') showDialog('more', KEYS_ID);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [engine, player]);
}

/**
 * Tells the camera which part of the window no panel covers, so the model and any framed part are
 * shown there: beside the panel, above the dock, clear of the details and the move buttons.
 */
function useViewInsets(engine: Engine | null): void {
  const version = furnitureVersion.value;
  const since = readyAt.value;
  useEffect(() => {
    if (!engine) return;
    const view = { width: window.innerWidth, height: window.innerHeight };
    const insets = freeArea(view, furnitureRects());
    // The room the lasting panels leave: what the angled view is chosen for, so a card that comes and goes does not change it.
    const lasting = freeArea(view, lastingRects());
    const settling = since === 0 || performance.now() - since < SETTLE_MS;
    engine.setViewInsets(insets, settling ? 0 : INSET_MS, { width: view.width - lasting.left - lasting.right, height: view.height - lasting.top - lasting.bottom });
  }, [engine, version, since]);
}

/**
 * Tells the stylesheet where the details card has to stop (wide screens): the top of the dock, or
 * of the move buttons when they are open above it. The card is then as tall as the window allows
 * and no taller, whatever the dock holds at this width. Where the open move buttons leave even the
 * tight card too little height, the card stands beside them instead and runs down to the dock
 * (see cardFit.ts): it is told how far from the window's right edge that is.
 */
function useCardFloor(): void {
  const version = furnitureVersion.value;
  useLayoutEffect(() => {
    const shown = (selector: string): DOMRect | null => {
      const rect = document.querySelector(selector)?.getBoundingClientRect();
      return rect && rect.height > 0 ? rect : null;
    };
    const dock = shown('.dock');
    // (Only the move buttons that float above the dock: under the picture of a phone they are a block of their own.)
    const pad = shown('.view-pad:not(.view-pad-inline)');
    const panel = shown('.panel') ?? shown('.step-panel');
    const root = document.documentElement;
    if (!dock) {
      const floor = pad ? pad.top : window.innerHeight;
      if (pad) root.style.setProperty('--card-floor', `${Math.round(floor)}px`);
      else root.style.removeProperty('--card-floor');
      root.style.removeProperty('--card-right');
      root.dataset.card = placeCard(window.innerHeight, floor, null, 0).layout;
      delete root.dataset.cardPlace;
    } else {
      // (Beside the buttons only in the layout that has the card in the corner: a wide window that is not short.)
      const corner = window.matchMedia('(min-width: 720.02px) and (min-height: 480.02px)').matches;
      // (The strip in place of a card with too little height: in "Look around" only; the other modes lay the card out by their own rules.)
      const place = placeCard(window.innerHeight, dock.top, pad ? { topPx: pad.top, leftPx: pad.left } : null, !corner ? Infinity : panel && panel.right < dock.left + 1 ? panel.right : 0, corner && root.dataset.mode === 'look');
      root.style.setProperty('--card-floor', `${Math.round(place.floorPx)}px`);
      root.dataset.card = place.layout;
      if (place.rightPx === null) {
        root.style.removeProperty('--card-right');
        delete root.dataset.cardPlace;
      } else {
        root.style.setProperty('--card-right', `${Math.round(window.innerWidth - place.rightPx)}px`);
        root.dataset.cardPlace = 'beside';
      }
    }
    fitDetailsCard();
  }, [version]);
}

/**
 * Narrow layout, the parts sheet pulled up: whether the strip of the selected part and the dock
 * have to step aside for it. They do whenever, with all three on screen, the list would show fewer
 * than two whole rows or the 3D view would keep less than a usable band: on a phone held sideways,
 * and on any short window. It is measured on the page as it is drawn (before it is shown), not
 * taken from a fixed window height, and looked at again whenever what is on screen changes.
 */
function useCrowded(isNarrow: boolean, open: boolean): boolean {
  const size = windowSize.value;
  const key = `${isNarrow}|${open}|${selectedId.value !== null}|${detailsMore.value}|${size.width}x${size.height}`;
  const [crowdedFor, setCrowdedFor] = useState<string | null>(null);
  const crowded = isNarrow && open && crowdedFor === key;
  useLayoutEffect(() => {
    if (!isNarrow || !open || crowded) return;
    const list = document.querySelector('.panel .part-list');
    const row = list?.querySelector('.part-row');
    const stack = document.querySelector('.stack');
    if (!list || !row || !stack) return;
    const tops = [...stack.children].map((element) => (element.firstElementChild ?? element).getBoundingClientRect()).filter((rect) => rect.height > 0).map((rect) => rect.top);
    const band = tops.length ? Math.min(...tops) : 0;
    const rows = list.getBoundingClientRect().height / Math.max(1, row.getBoundingClientRect().height);
    if (rows < 2 || band < SHEET_BAND_MIN) setCrowdedFor(key);
  }, [key, isNarrow, open, crowded]);
  return crowded;
}

/** Says which guide is shown after the address took the page to another one: a polite live region of its own. */
function GuideVoice() {
  return (
    <p class="visually-hidden" id="guide-live" role="status" aria-live="polite">
      {guideSaid.value}
    </p>
  );
}

/** The live region of the player: one polite region, written on events, never per frame. */
function PlayerVoice({ player }: { player: Player }) {
  return (
    <p class="visually-hidden" id="player-live" role="status" aria-live="polite">
      {player.spoken.value}
    </p>
  );
}

function BuildLayout({ engine, player, plan, file }: { engine: Engine; player: Player; plan: GuidePlan; file: PartsFile }) {
  const dockRef = useFurniture<HTMLDivElement>(true);
  const side = stepSide.value;
  const details = <PartDetails key="details" engine={engine} player={player} />;
  const panel = <StepPanel key="steps" player={player} plan={plan} file={file} side={side} />;
  if (side) {
    return (
      <div class="build" data-layout="side">
        {panel}
        {details}
        <div key="dock" class="dock" ref={dockRef}>
          <div class="dock-main">
            <StepScrub player={player} plan={plan} />
            <FrameButton player={player} />
            <PadToggle />
            {padOpen.value && <ViewPad engine={engine} />}
          </div>
          <ViewBar engine={engine} className="view-bar" />
        </div>
      </div>
    );
  }
  return (
    <div class="build" data-layout="stacked">
      {details}
      {padOpen.value && (
        <ViewPad key="pad" engine={engine} inline>
          <FrameButton player={player} />
        </ViewPad>
      )}
      {panel}
    </div>
  );
}

/**
 * "Write the steps": the write panel stands where the step panel stands, by the same rule. The
 * blow-up control and the view buttons stay in the dock (the model is shown blown apart, so that a
 * part the author is asked about can be seen). `panel` is the mode's own panel, or the line shown
 * while its code loads.
 */
function WriteLayout({ engine, panel }: { engine: Engine; panel: preact.ComponentChildren }) {
  const dockRef = useFurniture<HTMLDivElement>(true);
  const side = stepSide.value;
  const details = <PartDetails key="details" engine={engine} player={null} writing />;
  if (side) {
    return (
      <div class="build write" data-layout="side">
        {panel}
        {details}
        <div key="dock" class="dock" ref={dockRef}>
          <div class="dock-main">
            <ExplodeBar engine={engine} sliderFirst={compactDock.value} />
            <PadToggle />
            {padOpen.value && <ViewPad engine={engine} />}
          </div>
          <ViewBar engine={engine} className="view-bar" />
        </div>
      </div>
    );
  }
  return (
    <div class="build write" data-layout="stacked">
      {details}
      {padOpen.value && <ViewPad key="pad" engine={engine} inline />}
      {panel}
    </div>
  );
}

/** The panel while the code of "Write the steps" is on its way (or could not be loaded). */
function WriteLoading() {
  const ref = useFurniture<HTMLElement>(true);
  const failed = writeFailed.value;
  return (
    <aside class="step-panel write-panel" ref={ref} aria-label="Write the steps" data-write-screen="loading">
      <div class="step-card w-page">
        <h1 id="write-title" tabIndex={-1}>
          Write the steps
        </h1>
        <p role="status">{failed ? 'The writing tools could not be loaded. Check the connection and try again.' : 'Loading the writing tools'}</p>
        {failed && (
          <button type="button" id="write-retry" onClick={() => void loadWriting().then((made) => made?.setRoute(writeWanted.peek()))}>
            Try again
          </button>
        )}
      </div>
    </aside>
  );
}

/**
 * The stylesheet lays the page out by these: which mode the page is in, and where the step panel
 * is. Set by a piece of its own that comes first in the page, so that it is done before anything
 * after it measures itself: the step card works out where it starts from its own height, and that
 * height is only right once the layout it is in has been named.
 */
function PageMode({ building, writing, previewing, side }: { building: boolean; writing: boolean; previewing: boolean; side: boolean }) {
  // While a step's picture cannot show every numbered piece, the card's line that says which is part of what the 3D view says about itself.
  const behind = building && stepBehind.value.length > 0;
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.mode = building ? 'build' : writing ? 'write' : 'look';
    // What the 3D view says about itself to a screen reader: in "Write the steps" a part is chosen from a row's own list.
    document.getElementById('stage')?.setAttribute('aria-describedby', writing ? 'stage-help-write stage-seen' : behind ? `stage-help stage-seen ${BEHIND_ID}` : 'stage-help stage-seen');
    root.dataset.steps = building || writing ? (side ? 'side' : 'stacked') : 'off';
    // A preview of a draft: the band that says so takes a strip at the top, and the panels stand under it.
    if (previewing) root.dataset.preview = 'true';
    else delete root.dataset.preview;
  }, [building, writing, previewing, side, behind]);
  return null;
}

export function App({ engine, player = null, debug = false }: { engine: Engine | null; player?: Player | null; debug?: boolean }) {
  const panelRef = useFurniture<HTMLElement>(true);
  const dockRef = useFurniture<HTMLDivElement>(true);
  const file = guide.value;
  const ready = status.value === 'ready' && file !== null;
  const open = sheetOpen.value;
  const isNarrow = narrow.value;
  const plan = player?.plan.value ?? null;
  const building = !!engine && !!player && ready && plan !== null && player.state.value.mode === 'build';
  const side = stepSide.value;
  // "Write the steps": the address asks for it and a model is open. A preview of the draft is the real player, so then the page is building.
  const mode = writer.value;
  const module = writeModule.value;
  const writing = !!engine && !!player && ready && writeWanted.value && !building;
  const previewing = building && mode !== null && mode.screen.value === 'preview';
  useShortcuts(engine, player);
  useViewInsets(engine);
  useCardFloor();
  const crowded = useCrowded(isNarrow && !building, open);

  const title = file ? (building && plan ? plan.guide.title : writing ? `Write the steps · ${guideTitle(file)}` : guideTitle(file)) : guideId.value || 'Assembly guide';
  useEffect(() => {
    document.title = `${title} · Assembly guide`;
  }, [title]);


  // Leaving the steps (by a button, or by the browser's Back button with a list open) closes
  // whichever of their dialogs is open: Steps, Kit, Find and More belong to the steps, and would
  // otherwise stay open over "Look around". It also takes the control that had the keyboard off
  // the page: the keyboard goes to the button that leads back in.
  const wasBuilding = useRef(false);
  /**
   * Leaving "Write the steps" (by "Back to the model", or by the browser's Back button) takes its
   * whole panel off the page, and the control that had the keyboard with it. The keyboard goes to
   * the button that leads back in: "Write the steps" in the Look-around panel, or, when the steps
   * are on (the same button is then inside More), the button that opens More. And the page says
   * where the author is now.
   */
  const wasWriting = useRef(false);
  const wantsWriting = writeWanted.value;
  /**
   * A change of guide by the address (typed, a link, the browser's Back) takes the whole page away
   * from under the keyboard: the step title, a row of the parts list, a button of a dialog. The
   * keyboard is then owed a place on the new page. It goes to the page's main heading at once (the
   * heading is there while the new guide loads), and when the new guide is on screen, to where it
   * belongs there (see focusNewGuide); and a screen reader is told which guide is shown now. A
   * guide that opens at a step gives the keyboard to that step itself.
   */
  const shownGuide = useRef<string | null>(null);
  const owedKeyboard = useRef(false);
  const instructions = guideLoad.value.state;
  const failed = status.value === 'error';
  const arrived = failed || (ready && instructions !== 'loading');
  /** The window's size and where the step panel stands, as they were when the page was last drawn. */
  const lastShape = useRef('');
  const size = windowSize.value;
  useLayoutEffect(() => {
    if (wasBuilding.current && !building) {
      const hadDialog = !!document.querySelector('dialog[open]');
      if (hadDialog) closeDialog();
      // (After a dialog was closed here the browser still names the control inside it as having the
      // keyboard for a moment, so that is not asked: the keyboard goes to the button that leads back in.)
      const active = document.activeElement;
      if (hadDialog || active === null || active === document.body || !active.isConnected) document.getElementById(BUILD_ID)?.focus();
    }
    wasBuilding.current = building;
    if (wasWriting.current && !wantsWriting) {
      const hadDialog = !!document.querySelector('dialog[open]');
      if (hadDialog) closeDialog();
      const active = document.activeElement;
      if (hadDialog || active === null || active === document.body || !active.isConnected) {
        const drawn = (id: string): HTMLElement | null => {
          const element = document.getElementById(id);
          return element && element.getClientRects().length > 0 ? element : null;
        };
        const way = drawn(WRITE_OPEN_ID) ?? (building ? drawn(MORE_OPEN_ID) : null);
        if (way) way.focus();
        else if (building) focusStep();
        else focusGuideTitle();
        keyboardPlaced();
      }
      if (!building) {
        const said = 'Look around.';
        guideSaid.value = guideSaid.peek() === said ? `${said} ` : said;
      }
    }
    wasWriting.current = wantsWriting;
    const openId = guideId.peek();
    if (shownGuide.current !== null && shownGuide.current !== openId) owedKeyboard.current = true;
    shownGuide.current = openId;
    if (owedKeyboard.current && !building) {
      const heading = document.getElementById(GUIDE_TITLE_ID);
      // On its way, or just arrived: never on nothing, nor on something that has gone or cannot be seen.
      if (keyboardLost()) focusGuideTitle();
      if (arrived) {
        owedKeyboard.current = false;
        // Only from where this put it: a person who has moved the keyboard meanwhile keeps it there.
        if (document.activeElement === heading || keyboardLost()) focusNewGuide(failed);
        keyboardPlaced();
        const said = failed ? `${problem.peek()?.title ?? 'The guide could not be opened'}.` : `Now showing: ${title}.${instructions === 'checked' && !plan ? ' Its step-by-step instructions are switched off: Guide check says why.' : instructions === 'unreadable' ? ' Its step-by-step instructions could not be read: Guide check says why.' : ''}`;
        guideSaid.value = guideSaid.peek() === said ? `${said} ` : said;
      }
    } else if (owedKeyboard.current && arrived) {
      // The new guide opened straight at a step: the player gives the keyboard to the step and says which step it is.
      owedKeyboard.current = false;
      guideSaid.value = `Now showing: ${title}.`;
    }
    giveWantedFocus();
    // While building, the page itself may take the keyboard away by something other than a change
    // of step: the move buttons put away with Escape take their buttons off the page, and a window
    // that changes shape (a phone turned on its side) puts the panels in another order or leaves the
    // control that has the keyboard out of view. The keyboard is not left on nothing, nor on
    // something that cannot be seen: it goes back to the same control when that is still in view,
    // from the move buttons to "Move view", else to the step.
    const shape = `${size.width}x${size.height}|${side}`;
    const reshaped = lastShape.current !== '' && lastShape.current !== shape;
    lastShape.current = shape;
    if (building && !document.querySelector('dialog[open]')) {
      const dropped = keyboardDropped();
      if (dropped) {
        const toggle = dropped.closest('.view-pad') ? document.querySelector<HTMLElement>('.pad-toggle') : null;
        if (dropped instanceof HTMLElement && inView(dropped)) dropped.focus({ preventScroll: true });
        else if (toggle && toggle.getClientRects().length > 0) toggle.focus();
        else focusStep();
        keyboardPlaced();
      } else if (reshaped && document.hasFocus() && keyboardLost()) {
        focusStep();
        keyboardPlaced();
      }
    }
  });

  const count = file ? `${file.parts.length} ${file.parts.length === 1 ? 'part' : 'parts'}` : status.value === 'loading' ? 'Loading' : 'Not loaded';

  // The steps of the open model are switched off: its guide could not be read, or failed its check.
  const stepsOff = stepsSwitchedOff();

  let layout;
  if (building && engine && player && plan && file) {
    layout = <BuildLayout engine={engine} player={player} plan={plan} file={file} />;
  } else if (writing && engine) {
    layout = <WriteLayout engine={engine} panel={module && mode ? <module.WritePanel key="write" writer={mode} side={side} low={side && stepLow.value} /> : <WriteLoading key="write" />} />;
  } else {
    const look = engine && <LookPicker key="look" engine={engine} />;
    const list = engine && ready && file ? <PartList key="list" engine={engine} file={file} /> : <div key="list" class="panel-fill" />;
    const panel = (
      <aside key="panel" class="panel" ref={panelRef} aria-label="Guide" data-open={open ? 'true' : 'false'}>
        <header class="panel-head">
          <div class="panel-title">
            {/* It takes the keyboard after a change of guide (see the note on owedKeyboard above). */}
            <h1 id={GUIDE_TITLE_ID} tabIndex={-1}>
              {title}
            </h1>
            <p>{count}</p>
            {ready && <PrivateNote />}
            {ready && stepsOff && (
              <div class="steps-off-row">
                <p class="steps-off" id="steps-off">
                  <span aria-hidden="true">! </span>Steps switched off. Guide check, under the parts list, says why.
                </p>
                {/* The way there by keyboard: Guide check comes after every row of the parts list. */}
                <button type="button" class="quiet" id="steps-off-why" onClick={showGuideCheck}>
                  Show why
                </button>
              </div>
            )}
          </div>
          {ready && player && <BuildButton player={player} />}
          {/* Narrow screens only: the sheet's handle. */}
          <button type="button" id={SHEET_TOGGLE_ID} class="sheet-toggle" aria-expanded={open} aria-controls={BODY_ID} onClick={() => (sheetOpen.value = !open)}>
            {open ? 'Hide parts' : 'Parts list'}
            <span class="caret" aria-hidden="true">
              {open ? '▾' : '▴'}
            </span>
          </button>
        </header>
        <div class="panel-body" id={BODY_ID}>
          {/* In a sheet the list is what it was opened for, so it comes first and the look goes under it. */}
          {isNarrow ? [list, look] : [look, list]}
          {ready && <ModelCheck />}
          {ready && <GuideCheck />}
          {ready && <WriteWay hasSteps={plan !== null} />}
        </div>
      </aside>
    );
    const dock = engine && ready && (
      <div key="dock" class="dock" ref={dockRef}>
        <div class="dock-main">
          <ExplodeBar engine={engine} sliderFirst={compactDock.value} />
          <PadToggle />
          {padOpen.value && <ViewPad engine={engine} />}
        </div>
        <ViewBar engine={engine} className="view-bar" />
      </div>
    );
    const details = engine && <PartDetails key="details" engine={engine} player={ready ? player : null} />;
    layout = (
      // data-crowded: with the parts sheet pulled up and no room for everything, the strip and the dock step aside (see useCrowded and app.css).
      <div class="stack" data-narrow={isNarrow ? 'true' : 'false'} data-sheet={isNarrow && open ? 'open' : 'closed'} data-crowded={crowded ? 'true' : 'false'}>
        {isNarrow ? [details, dock, panel] : [panel, details, dock]}
      </div>
    );
  }

  return (
    <>
      <PageMode building={building} writing={writing} previewing={previewing} side={side} />
      {previewing && module && mode && <module.PreviewBand writer={mode} />}
      {writing && engine && module && mode && <module.MarkRings engine={engine} writer={mode} />}
      {engine && <PictureMarks engine={engine} />}
      {engine && <SelectionMarker engine={engine} />}
      {layout}
      <StatusCard />
      {player && <PlayerVoice player={player} />}
      <GuideVoice />
      {engine && player && (
        <DialogHost>
          <StartDialog player={player} />
          <StepsDialog player={player} />
          <KitDialog engine={engine} player={player} />
          <FindDialog engine={engine} player={player} />
          <MoreDialog engine={engine} player={player} lists={!side || stepLow.value} />
          {module && mode && <module.WriteDialogs writer={mode} player={player} lists={!side || stepLow.value} />}
        </DialogHost>
      )}
      {engine && debug && <DebugPanel engine={engine} />}
    </>
  );
}
