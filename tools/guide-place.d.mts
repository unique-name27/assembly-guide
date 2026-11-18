// Types for tools/guide-place.mjs (plain JavaScript, so that node can run it as it is).

export interface PlaceResult {
  ok: boolean;
  /** Every sentence the tool says, in order. */
  sentences: string[];
  /** Where the guide was written; absent when nothing had to change or nothing was done. */
  placedAt?: string;
  /** Where the guide that was there before is kept. */
  keptAt?: string;
}

export interface PlaceOptions {
  /** The project folder: it holds package.json, public/guides and guides-private. */
  root: string;
  replace?: boolean;
  /** The sentences of every failure; an empty list lets the guide through. */
  check(guide: unknown, parts: unknown): string[];
  now?: Date;
}

export function placeGuide(file: string, options: PlaceOptions): PlaceResult;
export function stamp(now?: Date): string;
export function whichModel(guide: unknown, parts: unknown): string[];
