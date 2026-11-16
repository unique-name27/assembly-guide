/**
 * Keyboard control of the camera while the 3D view has focus: arrow keys walk round the model and
 * change the viewing height, plus and minus zoom. The same moves are on the page as buttons.
 */
import type { ViewNudge } from './camera';

const KEY_MOVES: Record<string, ViewNudge> = {
  ArrowLeft: { turn: -1 },
  ArrowRight: { turn: 1 },
  ArrowUp: { tilt: 1 },
  ArrowDown: { tilt: -1 },
  '+': { zoom: 1 },
  '=': { zoom: 1 }, // the plus key without Shift
  '-': { zoom: -1 },
  _: { zoom: -1 },
};

/** The camera move a key stands for, or null when the key is not a camera key. */
export function cameraKeyMove(key: string): ViewNudge | null {
  return Object.hasOwn(KEY_MOVES, key) ? (KEY_MOVES[key] ?? null) : null;
}

/**
 * A held key repeats about thirty times a second, which would spin the view far too fast to
 * follow. One step per this many milliseconds keeps a held key at a steady, watchable speed.
 */
export const REPEAT_INTERVAL_MS = 180;

/**
 * Decides which key presses count. Every fresh press does, so quick taps add up; the automatic
 * repeats of a held key are thinned out to one per interval. Call it with the event's `repeat`
 * flag and time; it answers true when the press should move the view.
 */
export function createRepeatGate(intervalMs = REPEAT_INTERVAL_MS): (repeat: boolean, nowMs: number) => boolean {
  let last = -Infinity;
  return (repeat, nowMs) => {
    if (repeat && nowMs - last < intervalMs) return false;
    last = nowMs;
    return true;
  };
}

/** Listens on the canvas only, so the keys keep their normal jobs everywhere else on the page. */
export function createKeyControls(canvas: HTMLCanvasElement, nudge: (move: ViewNudge) => void): () => void {
  const counts = createRepeatGate();
  const onKey = (event: KeyboardEvent) => {
    // Ctrl, Alt and Cmd combinations belong to the browser (Ctrl and plus zooms the page).
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const move = cameraKeyMove(event.key);
    if (!move) return;
    event.preventDefault(); // the arrow keys would otherwise scroll the page
    if (counts(event.repeat, event.timeStamp)) nudge(move);
  };
  canvas.addEventListener('keydown', onKey);
  return () => canvas.removeEventListener('keydown', onKey);
}
