/**
 * Starts the print page (`?print=1#/g/<guide>`, see ../printMode.ts): its own engine on the page's
 * canvas, in the Studio look, kept out of sight (it is only there to draw the pictures); the guide
 * the address names, opened with no blow-up playing; its instructions fetched, checked and compiled
 * as the app does (guide/session.ts); then the document, and the pictures one at a time. In a
 * browser that cannot draw 3D there is no engine: the guide is read without it (wordsOnly.ts) and
 * the document is all there in words, with no pictures.
 *
 * Nothing else drives the engine here, so the step pictures may move its stage (see
 * Engine.stepPicture). No player is made: nothing is written to the address, to saved progress or
 * to the look this browser remembers.
 *
 * Pictures are drawn one at a time, the steps first and then the kit, with a pause between them in
 * which the page is drawn and answers keys. Unticking "Pictures" stops the drawing (what was drawn
 * is kept for when it is ticked again). The one live region says that drawing began and that it is
 * done (it is drawn once and kept, see PrintPage.tsx); the line beside "Print" follows each
 * picture, for the eye.
 */
import { batch, signal, type Signal } from '@preact/signals';
import { render } from 'preact';
import { createEngine, type Engine } from '../../engine/engine';
import { STUDIO } from '../../engine/looks';
import type { StepPictureResult } from '../../engine/pictures';
import { forcedTier } from '../../engine/quality';
import type { GuidePlan } from '../../guide/compile';
import { staticStore } from '../../guide/guideStore';
import { followGuides, type GuideLoad, type GuideSession } from '../../guide/session';
import { onThisComputerOnly } from '../../player/shareLink';
import { parseRoute } from '../../route';
import type { PartsFile } from '../../schema/parts';
import { installTestHook } from '../../testhook';
import { applyPageLook } from '../pageLook';
import { guideAddress } from '../printMode';
import { describeProblem } from '../problems';
import { qrModules, qrPath } from '../qr';
import { PART_PICTURE, shapedRows, type PrintWhere, type Shot } from './PrintDocument';
import { PrintPage } from './PrintPage';
import { wordsOnly } from './wordsOnly';
import './print.css';

/** The size each step picture is drawn at: a window of 640 x 400 at twice its pixels (see Engine.stepPicture). */
const STEP_PICTURE = { width: 1280, height: 800 };
/** The pause between two pictures, in which the page is drawn and answers keys. */
const BETWEEN_MS = 30;

export type PrintLoad =
  | { state: 'loading' }
  | { state: 'ready'; plan: GuidePlan; file: PartsFile; where: PrintWhere }
  | { state: 'problem'; title: string; message: string; hint: string | null };

export interface PrintProgress {
  /** Pictures to draw while "Pictures" is ticked: one per step and one per kit row that has a shape. */
  wanted: number;
  drawn: number;
  failed: number;
  drawing: boolean;
}

export interface PrintRun {
  load: Signal<PrintLoad>;
  back: string;
  pictures: Signal<boolean>;
  newPages: Signal<boolean>;
  stepShots: Signal<Shot<StepPictureResult>[]>;
  partShots: Signal<Record<string, Shot<string>>>;
  progress: Signal<PrintProgress>;
  spoken: Signal<string>;
  /** False when this browser cannot draw 3D: the document is then in words only, and "Pictures" cannot be ticked. */
  drawable: boolean;
  setPictures(on: boolean): void;
  setNewPages(on: boolean): void;
}

const codeForced = (): boolean => {
  try {
    return new URLSearchParams(window.location.search).get('code') === '1';
  } catch {
    return false;
  }
};

/** The guide's own web address, as a person would type it: no print=1, no code=1. */
function webAddress(): string {
  try {
    const address = new URL(guideAddress(window.location.href));
    address.searchParams.delete('code');
    return address.href;
  } catch {
    return guideAddress(window.location.href);
  }
}

function whereOf(privateHere: boolean): PrintWhere {
  if (privateHere) return { kind: 'private' };
  const address = webAddress();
  const local = onThisComputerOnly(window.location) && !codeForced();
  let code: { d: string; size: number } | null = null;
  if (!local) {
    try {
      code = qrPath(qrModules(address));
    } catch {
      code = null;
    }
  }
  return { kind: 'link', address, code, local };
}

const pause = (ms: number): Promise<void> => new Promise((done) => window.setTimeout(done, ms));

/** Settles once the instructions of the open model have been fetched, checked and compiled (or found missing). */
async function instructions(session: GuideSession): Promise<void> {
  await session.ready();
  if (session.current().state !== 'loading') return;
  await new Promise<void>((done) => {
    const stop = session.onChange((load) => {
      if (load.state === 'loading') return;
      stop();
      done();
    });
  });
}

export function startPrint(canvas: HTMLCanvasElement, ui: HTMLElement): void {
  const root = document.documentElement;
  root.dataset.mode = 'print';
  // The Studio look's colours for the page: black on white, whatever look the app was last in.
  applyPageLook(STUDIO);
  const guideId = parseRoute(window.location.hash).guideId;

  let engine: Engine | null = null;
  let startError: unknown = null;
  try {
    engine = createEngine(canvas, { look: STUDIO, forcedTier: forcedTier(window.location.search) });
  } catch (error) {
    startError = error;
  }
  const session = engine ? followGuides(engine, staticStore()) : null;

  const run: PrintRun = {
    load: signal<PrintLoad>({ state: 'loading' }),
    back: guideAddress(window.location.href),
    // With no 3D there are no pictures to draw: the document is in words from the start.
    pictures: signal(engine !== null),
    newPages: signal(false),
    stepShots: signal([]),
    partShots: signal({}),
    progress: signal({ wanted: 0, drawn: 0, failed: 0, drawing: false }),
    spoken: signal(''),
    drawable: engine !== null,
    setPictures(on) {
      if (!run.drawable) return;
      run.pictures.value = on;
      count();
      if (on) void drawAll();
    },
    setNewPages(on) {
      run.newPages.value = on;
    },
  };

  /** The rows of the kit that get a picture, once the guide is ready. */
  let rows: { key: string; ids: string[] }[] = [];
  let drawing = false;

  const count = () => {
    const load = run.load.peek();
    if (load.state !== 'ready') return;
    const steps = run.stepShots.peek();
    const parts = run.partShots.peek();
    const shots: Shot<unknown>[] = [...steps, ...rows.map((row) => parts[row.key])];
    run.progress.value = {
      wanted: run.pictures.peek() ? load.plan.steps.length + rows.length : 0,
      drawn: shots.filter((shot) => shot !== undefined && shot !== null).length,
      failed: shots.filter((shot) => shot === null).length,
      drawing,
    };
  };

  const say = (text: string) => {
    run.spoken.value = run.spoken.peek() === text ? `${text} ` : text;
  };

  /** Draws every picture still to draw, one at a time, while "Pictures" is ticked. */
  const drawAll = async () => {
    const load = run.load.peek();
    if (drawing || !engine || load.state !== 'ready') return;
    const stage = engine;
    const left = () => run.stepShots.peek().some((shot) => shot === undefined) || rows.some((row) => run.partShots.peek()[row.key] === undefined);
    if (!left()) return;
    drawing = true;
    count();
    say('Drawing the pictures.');
    for (let n = 0; n < load.plan.steps.length; n++) {
      if (!run.pictures.peek()) break;
      if (run.stepShots.peek()[n] !== undefined) continue;
      await pause(BETWEEN_MS);
      if (!run.pictures.peek()) break;
      const shot = await stage.stepPicture(n, STEP_PICTURE);
      const next = [...run.stepShots.peek()];
      next[n] = shot ?? null;
      batch(() => {
        run.stepShots.value = next;
        count();
      });
    }
    for (const row of rows) {
      if (!run.pictures.peek()) break;
      if (run.partShots.peek()[row.key] !== undefined) continue;
      await pause(BETWEEN_MS);
      if (!run.pictures.peek()) break;
      const shot = await stage.partPicture(row.ids, { width: PART_PICTURE.width * 2, height: PART_PICTURE.height * 2 });
      batch(() => {
        run.partShots.value = { ...run.partShots.peek(), [row.key]: shot ?? null };
        count();
      });
    }
    drawing = false;
    count();
    if (!left()) {
      const { drawn, failed } = run.progress.peek();
      say(failed > 0 ? `The pictures are done: ${drawn} drawn, ${failed} could not be drawn.` : `All ${drawn} pictures are drawn.`);
    }
  };

  const fail = (title: string, message: string, hint: string | null = null) => {
    run.load.value = { state: 'problem', title, message, hint };
    document.title = `${title}`;
  };

  /** The page for the instructions that came: the document, or what stands in its way, in plain words. */
  const show = (answer: GuideLoad, parts: PartsFile | null, privateHere: boolean) => {
    if (answer.state === 'none') return fail('This guide has no steps to print', 'It has no step-by-step instructions: it opens as the model alone, to look around.');
    if (answer.state === 'unreadable') return fail('The steps could not be read', answer.why);
    if (answer.state !== 'checked') return fail('The steps could not be read', 'The step-by-step instructions did not arrive.');
    if (!answer.plan) return fail('The steps of this guide are switched off', 'Its step-by-step instructions did not pass their check, so there is nothing to print. "Guide check" in the guide says why.');
    if (answer.plan.steps.length === 0) return fail('This guide has no steps to print', 'Its instructions have no steps.');
    const plan = answer.plan;
    if (!parts) return fail('The steps could not be read', 'The model of this guide did not arrive.');
    rows = engine ? shapedRows(plan, parts) : [];
    document.title = `${plan.guide.title}: the steps to print`;
    batch(() => {
      run.stepShots.value = plan.steps.map(() => undefined);
      run.partShots.value = {};
      run.load.value = { state: 'ready', plan, file: parts, where: whereOf(privateHere) };
      count();
    });
    void drawAll();
  };
  const failWith = (error: unknown) => {
    const problem = describeProblem(error, guideId);
    fail(problem.title, problem.message, problem.hint);
  };

  if (!engine || !session) {
    // No 3D in this browser: nothing in the words needs it. The parts list and the instructions
    // are read and checked as the app reads them, and the document is printed without pictures.
    void wordsOnly(guideId).then(({ answer, parts, privateHere }) => show(answer, parts, privateHere), failWith);
  } else {
    const stage = engine;
    let privateHere = false;
    let loadedParts: PartsFile | null = null;
    stage.on('loaded', (loaded) => {
      privateHere = loaded.privateHere;
      loadedParts = loaded.parts;
    });
    stage
      .load(guideId, { autoplay: false })
      .then(() => instructions(session))
      .then(() => show(session.current(), loadedParts, privateHere))
      .catch(failWith);
  }

  installTestHook(engine, startError, session, null);
  window.__guide.print = {
    state() {
      const load = run.load.peek();
      const progress = run.progress.peek();
      return {
        state: load.state,
        steps: load.state === 'ready' ? load.plan.steps.length : 0,
        pictures: run.pictures.peek(),
        wanted: progress.wanted,
        drawn: progress.drawn,
        failed: progress.failed,
        done: load.state !== 'loading' && !drawing && (progress.wanted === 0 || progress.drawn + progress.failed >= progress.wanted),
      };
    },
  };
  render(<PrintPage run={run} />, ui);
  document.getElementById('boot')?.remove();
}
