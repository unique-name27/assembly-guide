import preact from '@preact/preset-vite';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { privateGuides } from './tools/private-guides.mjs';

/**
 * What the page may talk to, written into index.html in the dev server and in every build.
 * "Write the steps" reads confidential instruction files, so the browser itself is told that this
 * page sends nothing anywhere else: requests, pictures, sound, fonts and workers come from this
 * site (or from memory: blob: and data:, which the model loader uses for textures), no form can be
 * posted, and no frame or plug-in can be put in the page.
 *
 * There is deliberately no script-src and no default-src: the small start script in index.html
 * (the look's colours before the first paint) stays as it is.
 * connect-src is never dropped. A directive is widened only with the reason written here.
 */
export const PAGE_POLICY = [
  "connect-src 'self' blob: data:",
  "img-src 'self' blob: data:",
  "media-src 'self' blob: data:",
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "form-action 'none'",
  "frame-src 'none'",
  "object-src 'none'",
];
/** The dev server's own socket (hot reload), which a built site does not have. */
// An IPv6 address in brackets is not a valid source in a policy, so only the two names are listed.
const DEV_SOCKET = 'ws://localhost:* ws://127.0.0.1:*';

export function pagePolicy(dev: boolean): string {
  return PAGE_POLICY.map((part) => (dev && part.startsWith('connect-src') ? `${part} ${DEV_SOCKET}` : part)).join('; ');
}

function privatePage(): Plugin {
  return {
    name: 'assembly-guide:private-page',
    transformIndexHtml(_html, context) {
      return [
        { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: pagePolicy(Boolean(context.server)) }, injectTo: 'head-prepend' },
        { tag: 'meta', attrs: { name: 'referrer', content: 'no-referrer' }, injectTo: 'head-prepend' },
      ];
    },
  };
}

// Relative base so the built site works from any sub-path (GitHub Pages, a file share, a CDN folder).
// privateGuides() runs in the dev server only: it opens a guide kept on this computer (see
// tools/private-guides.mjs), and a build never runs it.
export default defineConfig({
  base: './',
  plugins: [preact(), privatePage(), privateGuides()],
  // A second lock beside the plugin's own (tools/private-guides.mjs): Vite itself never hands out
  // a file from the private folder or the converter's work folder. Setting "deny" replaces Vite's
  // own list, so that list is repeated first.
  server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**', '**/guides-private/**', '**/.cache/**'] } },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  test: {
    include: ['src/**/*.test.ts', 'tools/**/*.test.mjs'],
    environment: 'node',
    // This PC is unstable under sustained parallel load: one worker, one file at a time.
    fileParallelism: false,
    maxWorkers: 1,
  },
});
