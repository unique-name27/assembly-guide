/**
 * What the page shows, as signals. The engine pushes its events in here through connectEngine();
 * components only read these and call engine methods.
 */
import { batch, signal } from '@preact/signals';
import type { Engine, ExplodeState, LoadOptions } from '../engine/engine';
import { DEFAULT_LOOK } from '../engine/looks';
import { tierToRemember } from '../engine/quality';
import { applyPageLook, rememberLook, rememberTier, updateAddress } from './pageLook';
import type { Progress, ReportState } from '../engine/loader';
import type { GuideLoad } from '../guide/session';
import type { PartsFile, ReportFile } from '../schema/parts';
import { describeProblem, type Problem } from './problems';

export type Status = 'loading' | 'ready' | 'error';

export const guideId = signal('');
export const status = signal<Status>('loading');
export const progress = signal<Progress>({ loaded: 0, total: 0 });
export const guide = signal<PartsFile | null>(null);
export const report = signal<ReportFile | null>(null);
/** Why there is or is not a model check to show. */
export const reportState = signal<ReportState>('missing');
/** The open guide is kept on this computer only (the dev server said so): the page says so in words. */
export const privateHere = signal(false);
export const selectedId = signal<string | null>(null);
export const problem = signal<Problem | null>(null);
/** True while the browser has taken the 3D view away (it usually gives it back by itself). */
export const contextLost = signal(false);
/** The blow-up: how far apart the model is, and whether it is moving by itself. */
export const explode = signal<ExplodeState>({ amount: 0, moving: false, available: false, autoplay: 'none' });
/** Name of the look the guide is drawn in. */
export const lookName = signal(DEFAULT_LOOK.name);
/** When the open guide became ready, in milliseconds since the page started; 0 while none is. */
export const readyAt = signal(0);

/** The narrow (phone) layout is in use: the same width the stylesheet switches at. */
const narrowQuery = window.matchMedia('(max-width: 720px)');
export const narrow = signal(narrowQuery.matches);
narrowQuery.addEventListener('change', () => (narrow.value = narrowQuery.matches));

/**
 * The dock is too narrow to hold the blow-up control in one row, so the slider has a row to itself
 * above its buttons: the same width the stylesheet switches at.
 */
const compactQuery = window.matchMedia('(max-width: 940px)');
export const compactDock = signal(compactQuery.matches);
compactQuery.addEventListener('change', () => (compactDock.value = compactQuery.matches));

/**
 * Building step by step: the step panel stands at the side of the picture. That is the layout on
 * a wide window, and also on a narrower one that is wider than it is tall (a phone held sideways),
 * where a card under the picture would leave no picture. Otherwise the card is under the picture.
 * The stylesheet switches on the same rule.
 */
const sideQuery = window.matchMedia('(min-width: 720.02px), (min-width: 560px) and (min-aspect-ratio: 5/4)');
export const stepSide = signal(sideQuery.matches);
sideQuery.addEventListener('change', () => (stepSide.value = sideQuery.matches));

/**
 * Building step by step in a short window with the panel at the side (a phone held sideways):
 * the panel is too short for a head with a row of buttons, a warning, the tool and the torque, so
 * its lists move into one "Menu" button beside Back, the play button and Next. The stylesheet
 * switches on the same rule.
 */
const lowQuery = window.matchMedia('(max-height: 480px)');
export const stepLow = signal(lowQuery.matches);
lowQuery.addEventListener('change', () => (stepLow.value = lowQuery.matches));

/**
 * Building step by step: the numbers of the step on show whose holes stay behind a part that was
 * fitted earlier, in the picture the step opens with (see Engine.stepBehind). The card says so in
 * one line, and the description of the 3D view points at that line.
 */
export const stepBehind = signal<readonly number[]>([]);

/**
 * Building step by step: the step card is scrolled so that its title is out of sight above it (a
 * short card starts at its first warning, see cardStart.ts). The head of the panel then shows the
 * title on one line beside the step count.
 */
export const stepTitleAway = signal(false);

/** The window's size in CSS pixels, for the few things that are sized from what is left of it. */
export const windowSize = signal({ width: window.innerWidth, height: window.innerHeight });
window.addEventListener('resize', () => {
  const { width, height } = windowSize.peek();
  if (width !== window.innerWidth || height !== window.innerHeight) windowSize.value = { width: window.innerWidth, height: window.innerHeight };
});

/**
 * Said to a screen reader after the address took the page to another guide: which guide is shown
 * now (or that it could not be opened). Empty until the guide changes for the first time.
 */
export const guideSaid = signal('');

/** What became of the step-by-step instructions of the open model (see guide/session.ts). */
export const guideLoad = signal<GuideLoad>({ state: 'loading' });
/** Which of the dialogs is open; one at a time. */
export type DialogName = 'start' | 'steps' | 'kit' | 'find' | 'more' | 'write-outline' | 'write-todo' | 'write-finish' | 'write-more' | 'write-delete';
export const openDialog = signal<DialogName | null>(null);
/** The selected part's strip (narrow and short layouts): whether "More" is open. */
export const detailsMore = signal(false);

/** Narrow layout only: whether the parts list sheet is pulled up. It starts as just its handle. */
export const sheetOpen = signal(false);
/**
 * The move buttons stand above the dock and take that much height from the card of the selected
 * part. In a window shorter than this (a 1366 x 768 laptop leaves a window about 657 tall) they
 * start put away, so the card has the whole height above the dock.
 */
const PAD_OPEN_LEAST_HEIGHT = 700;
/** Whether the buttons that move the view are showing. They start open only where there is room to spare: a wide window that is also tall. */
export const padOpen = signal(window.innerWidth >= 1200 && window.innerHeight >= PAD_OPEN_LEAST_HEIGHT);

export function connectEngine(engine: Engine): void {
  lookName.value = engine.look().name;
  rememberLook(engine.look());
  engine.on('look', ({ look }) => {
    lookName.value = look.name;
    applyPageLook(look);
    rememberLook(look);
    updateAddress(look);
  });
  // A tier the device settled on by itself is where the next visit starts; a forced one is not
  // remembered, and one judged without graphics time is remembered as unsure (see quality.ts).
  engine.on('quality', (quality) => {
    if (!quality.forced) rememberTier(tierToRemember(quality.tier, quality.unsure));
  });
  engine.on('progress', (value) => (progress.value = value));
  engine.on('select', ({ id }) => (selectedId.value = id));
  engine.on('context', ({ lost }) => (contextLost.value = lost));
  engine.on('explode', (value) => (explode.value = value));
  engine.on('behind', (numbers) => (stepBehind.value = numbers));
  engine.on('loaded', (loaded) =>
    batch(() => {
      guide.value = loaded.parts;
      report.value = loaded.report;
      reportState.value = loaded.reportState;
      privateHere.value = loaded.privateHere;
      readyAt.value = performance.now();
      status.value = 'ready';
    }),
  );
}

export function showProblem(error: unknown, id: string): void {
  batch(() => {
    problem.value = describeProblem(error, id);
    status.value = 'error';
  });
}

/** `options.autoplay` false: the blow-up does not play by itself (the link opens straight at a step). */
export function openGuide(engine: Engine, id: string, options: LoadOptions = {}): void {
  batch(() => {
    guideId.value = id;
    status.value = 'loading';
    progress.value = { loaded: 0, total: 0 };
    guide.value = null;
    report.value = null;
    reportState.value = 'missing';
    privateHere.value = false;
    readyAt.value = 0;
    problem.value = null;
    guideLoad.value = { state: 'loading' };
    openDialog.value = null;
  });
  engine.load(id, options).catch((error: unknown) => {
    if (guideId.value === id) showProblem(error, id); // ignore a guide the person has already left
  });
}
