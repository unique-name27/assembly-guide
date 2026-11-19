/**
 * Entry point: starts the 3D engine on the page's canvas, opens the guide named in the address
 * bar (and again whenever it changes), brings the guide its step-by-step instructions and the
 * player that walks through them, and mounts the UI beside the canvas.
 *
 * When the address asks for the print page (`?print=1`, see ui/printMode.ts), none of that
 * happens: the print page's own code is loaded (on demand, as "Write the steps" is) and it opens
 * the guide by itself. No player is made, and nothing is written to the address or to saved
 * progress.
 */
import { render } from 'preact';
import './ui/app.css';
import './ui/steps.css';
import { createEngine, type Engine } from './engine/engine';
import { startLook } from './engine/looks';
import { forcedTier } from './engine/quality';
import { staticStore, switchStore } from './guide/guideStore';
import { followGuides, type GuideSession } from './guide/session';
import { createPlayer, type Player } from './player/controller';
import { createWebSound, type WebSound } from './player/sound';
import { needsOpening, parseRoute } from './route';
import { installTestHook } from './testhook';
import { App } from './ui/App';
import { applyPageLook, debugWanted, rememberedLook, rememberedTier } from './ui/pageLook';
import { guideAddress, printWanted } from './ui/printMode';
import { connectEngine, guide, guideId, guideLoad, openGuide, showProblem, status } from './ui/state';
import { connectWriting, previewAnswer, setWriteRoute } from './ui/writeMode';

const canvas = document.getElementById('stage') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLElement;
const search = window.location.search;

function startApp(): void {
  // The look comes from the address (?look=studio|blueprint|night), else from what this browser
  // remembered; the quality tier is measured, unless the address forces one (?q=low|medium|high).
  const look = startLook(search, rememberedLook());
  applyPageLook(look);

  let engine: Engine | null = null;
  let startError: unknown = null;
  /** The step-by-step instructions of whichever model is open: fetched, checked and compiled after each load. */
  let guides: GuideSession | null = null;
  /** Walks through those instructions. */
  let player: Player | null = null;
  let sound: WebSound | null = null;
  try {
    engine = createEngine(canvas, { look, forcedTier: forcedTier(search), rememberedTier: rememberedTier() });
  } catch (error) {
    startError = error;
  }

  if (engine) {
    const started = engine;
    connectEngine(started);
    // "Sounds" (off at first): nothing is made for it until a person switches it on (see player/sound.ts).
    sound = createWebSound();
    const walker = createPlayer({ engine: started, sound });
    player = walker;
    // A model that has just opened has no instructions yet; they follow, and with them the player's plan.
    started.on('loaded', ({ parts }) => walker.setGuide(parts.id, parts, null));
    // While an author previews a draft, the draft stands in for the published instructions (see ui/writeMode.ts).
    const session = followGuides(started, switchStore(staticStore(), previewAnswer));
    guides = session;
    session.onChange((load) => {
      guideLoad.value = load;
      const file = guide.peek();
      // A preview of a draft tells the player so: it then writes no address and keeps its place apart from the published guide's.
      if (load.state !== 'loading' && file) walker.setGuide(file.id, file, load.state === 'checked' ? load.plan : null, load.state === 'checked' && load.draft ? { draft: load.draft.id } : undefined);
    });
    connectWriting({ engine: started, session, player: walker });
    // The address also changes without the guide changing (a step number after the guide name), and
    // that must not load the guide again: the player is told which step the address names instead.
    const openFromAddress = () => {
      const route = parseRoute(window.location.hash);
      // A link that opens straight at a step shows the model assembled: no blow-up plays by itself.
      if (needsOpening(route.guideId, guideId.value, status.value)) {
        // Another guide is on its way: the player lets go of the one it held BEFORE it hears the new
        // address. It would otherwise answer the address for the old guide (leave its steps, or go to
        // the step named) and write the old guide's name back into the address bar. Told this way it
        // keeps the step the address names as "wanted", for when the new guide's instructions arrive.
        walker.setGuide(route.guideId, null, null);
        // (In "Write the steps" the model is shown blown apart at once, so the blow-up does not play by itself either.)
        openGuide(started, route.guideId, { autoplay: route.step === null && route.write !== true });
      }
      walker.onRoute(route.step);
      // The address may name "Write the steps" (#/g/<guide>/write), or have left it.
      setWriteRoute(route.write === true);
    };
    window.addEventListener('hashchange', openFromAddress);
    openFromAddress();
  } else {
    guideId.value = parseRoute(window.location.hash).guideId;
    showProblem(startError, guideId.value);
  }

  installTestHook(engine, startError, guides, player, sound);
  render(<App engine={engine} player={player} debug={debugWanted(search)} />, ui);
  // The page's own loading message has done its job: the 3D view and the panels are on screen.
  document.getElementById('boot')?.remove();
}

/** The print page's code could not be loaded (the connection dropped): said in plain words, with the way back. Never a blank page. */
function printUnloaded(): void {
  document.documentElement.dataset.mode = 'print';
  render(
    <main class="print-doc">
      <h1>The print page could not be loaded</h1>
      <p>Check the connection, then reload this page.</p>
      <p>
        <a href={guideAddress(window.location.href)}>Back to the guide</a>
      </p>
    </main>,
    ui,
  );
  document.getElementById('boot')?.remove();
}

if (printWanted(search)) {
  import('./ui/print/startPrint').then(
    (module) => module.startPrint(canvas, ui),
    () => printUnloaded(),
  );
} else {
  startApp();
}
