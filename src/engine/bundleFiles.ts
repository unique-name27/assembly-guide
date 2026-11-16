/**
 * Where the files of a guide are on the site, and what a server's answer for one of them means.
 * Kept apart from loader.ts on purpose: that file brings three.js with it, and these two are also
 * needed by code that must not (src/guide reads guide.json with them).
 */

/** The address of one file of a guide: guides/<guideId>/<file> under the site's base address. */
export function guideUrl(guideId: string, file: string): string {
  return `${import.meta.env.BASE_URL}guides/${encodeURIComponent(guideId)}/${file}`;
}

/**
 * What a server's answer means for a bundle file. Dev and preview servers answer a file that is
 * not there with the app's own HTML page, so an HTML answer counts as "not there" too.
 */
export function classifyAnswer(status: number, contentType: string | null): 'ok' | 'missing' | 'unreachable' {
  if (status === 404 || status === 410) return 'missing';
  if (status < 200 || status > 299) return 'unreachable';
  return (contentType ?? '').includes('text/html') ? 'missing' : 'ok';
}
