/**
 * The print page in a browser that cannot draw 3D: nothing in the words of a guide needs the model,
 * so its parts list and its guide file are fetched and checked as the app does it (loader.ts,
 * guide/session.ts) and the document is printed without pictures. Rejects with a BundleError, as
 * the engine's own load does, when the parts list cannot be had.
 */
import { loadPartsList } from '../../engine/loader';
import { staticStore, type GuideStore } from '../../guide/guideStore';
import { readGuide, type GuideLoad } from '../../guide/session';
import type { PartsFile } from '../../schema/parts';

export async function wordsOnly(guideId: string, store: GuideStore = staticStore()): Promise<{ answer: GuideLoad; parts: PartsFile; privateHere: boolean }> {
  const signal = new AbortController().signal;
  const { parts, privateHere } = await loadPartsList(guideId, signal);
  const got = await store.load(guideId, signal);
  const answer: GuideLoad = got.state === 'ok' ? { state: 'checked', ...readGuide(got.value, parts) } : got;
  return { answer, parts, privateHere };
}
