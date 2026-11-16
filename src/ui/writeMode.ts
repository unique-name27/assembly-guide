/**
 * The little of "Write the steps" that the page always carries: whether the address asks for the
 * mode, and the way to load its code. Everything else of the mode (its screens, the readers of
 * Excel and Word files, the matching) is one chunk that is loaded the first time the mode opens.
 */
import { batch, signal } from '@preact/signals';
import type { Writer } from '../author/controller';
import type { Engine } from '../engine/engine';
import type { GuideAnswer } from '../guide/guideStore';
import type { GuideSession } from '../guide/session';
import type { Player } from '../player/controller';
import { routeHash, writeHash } from '../route';
import { guide, guideId, status } from './state';

type WriteModule = typeof import('./write/WriteApp');

/** The address says "Write the steps". */
export const writeWanted = signal(false);
/** The mode's code, once it has loaded. */
export const writeModule = signal<WriteModule | null>(null);
/** What runs the mode, once its code has loaded. */
export const writer = signal<Writer | null>(null);
/** The mode's code could not be loaded (the connection dropped): the panel says so and offers to try again. */
export const writeFailed = signal(false);

let deps: { engine: Engine; session: GuideSession; player: Player } | null = null;
let loading: Promise<Writer | null> | null = null;

const idbOff = (): boolean => {
  try {
    return new URLSearchParams(window.location.search).get('idb') === 'off';
  } catch {
    return false;
  }
};

/** Loads the mode's code (once) and starts what runs it. Null when it could not be loaded. */
export function loadWriting(): Promise<Writer | null> {
  const wired = deps;
  if (!wired) return Promise.resolve(null);
  loading ??= import('./write/WriteApp').then(
    (module) => {
      // "?idb=off" in the address makes the browser's store refuse, to see what a browser that keeps nothing does.
      let factory: IDBFactory | null = null;
      try {
        factory = idbOff() ? null : window.indexedDB;
      } catch {
        factory = null;
      }
      const made = module.createWriter({
        engine: wired.engine,
        session: wired.session,
        player: wired.player,
        shelf: module.draftShelf(module.idbKv(factory)),
        parts: () => (status.peek() === 'ready' ? guide.peek() : null),
        setAddress: (write) => {
          const id = guideId.peek();
          const hash = write ? writeHash(id) : routeHash(id, null);
          // The address may already say so (something rewrote it without the page being told): setting it
          // again would change nothing and tell nobody, so the mode is told here. Else the address is
          // set, and the page hears of it as it hears of any change of address.
          if (window.location.hash === hash) setWriteRoute(write);
          else window.location.hash = hash;
        },
      });
      batch(() => {
        writeFailed.value = false;
        writeModule.value = module;
        writer.value = made;
      });
      return made;
    },
    () => {
      writeFailed.value = true;
      loading = null;
      return null;
    },
  );
  return loading;
}

/** Called once, when the page starts. From then on a model that opens while the mode is on is taken up by it. */
export function connectWriting(wired: { engine: Engine; session: GuideSession; player: Player }): void {
  deps = wired;
  wired.engine.on('loaded', () => void writer.peek()?.modelOpened());
}

/** The address changed: it names "Write the steps", or it no longer does. */
export function setWriteRoute(write: boolean): void {
  writeWanted.value = write;
  if (write) void loadWriting().then((made) => made?.setRoute(writeWanted.peek()));
  else void writer.peek()?.setRoute(false);
}

/** The preview of a draft that stands in for the published guide, or null (see guide/guideStore.ts, switchStore). */
export function previewAnswer(): GuideAnswer | null {
  return writer.peek()?.previewAnswer() ?? null;
}

/** The way in: sets the address to "Write the steps" of the open guide. */
export function openWriting(): void {
  window.location.hash = writeHash(guideId.peek());
}
