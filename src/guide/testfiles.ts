/**
 * Test only: reads the guides that would be published, straight from public/guides.
 * (The tests run from the project folder.)
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { GuideFile } from '../schema/guide';
import type { PartsFile } from '../schema/parts';

export const guidesDir = resolve(process.cwd(), 'public', 'guides');

export const readJson = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8')) as unknown;

/** The ids of every guide folder under public/guides that has a guide.json. */
export function guidesWithSteps(): string[] {
  if (!existsSync(guidesDir)) return [];
  return readdirSync(guidesDir).filter((id) => existsSync(resolve(guidesDir, id, 'guide.json')));
}

/** The stand-in 4U server: its bundle and its hand-written guide, as published. */
export function standin(): { parts: PartsFile; guide: GuideFile } {
  return {
    parts: readJson(resolve(guidesDir, 'standin-4u', 'parts.json')) as PartsFile,
    guide: readJson(resolve(guidesDir, 'standin-4u', 'guide.json')) as GuideFile,
  };
}
