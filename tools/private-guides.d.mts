// Types for tools/private-guides.mjs (plain JavaScript, so that its tests run in node as they are).
import type { Plugin } from 'vite';

export const PRIVATE_FOLDER: string;
export const PRIVATE_HEADER: string;
export const PRIVATE_VALUE: string;
export const PRIVATE_FILES: string[];
export function isLoopback(address: string | undefined | null): boolean;
export function hostIsLocal(host: unknown): boolean;
export type PrivateGuideAnswer = { action: 'pass' } | { action: 'refuse'; status: number; why: string } | { action: 'serve'; file: string; type: string };
export function notThisPage(req: { method?: string; headers?: Record<string, string | string[] | undefined> }): string | null;
export const KEPT_OFF: string[];
export const KEPT_OFF_WHY: string;
export function reachesPrivate(url: string | undefined, root: string, real?: (path: string) => string | null): boolean;
export function privateGuideAnswer(url: string | undefined, root: string, exists?: (path: string) => boolean, real?: (path: string) => string | null): PrivateGuideAnswer;
export function privateGuides(options?: { root?: string }): Plugin;
