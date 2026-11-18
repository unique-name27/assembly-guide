// Where a path really is on the disk, for the locks that keep private files out of public/.
//
// A lock that compares spellings can be walked around: a folder link (junction) elsewhere that
// leads into public/, the long forms \\?\E:\... and \\.\E:\..., a network form of this computer's
// own drive (\\localhost\E$\...), or a stream name (public::$INDEX_ALLOCATION) all reach the same
// folder under another spelling. So the locks ask two things of a path they are given:
//   plainPath(path)        is it written in the one plain form (a drive letter or a relative path,
//                          no \\ start, no colon after the drive letter)? Anything else is refused
//                          by the caller, with a sentence.
//   realPlace(path)        where it really is: the nearest folder that exists is looked up with
//                          its links followed and its true spelling, and the rest is added back.
//   insideReal(path, dir)  is that place in `dir` (also looked up), as Windows compares names?
import { realpathSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';

/** True for a path in the plain form: no \\ or // start (network, \\?\, \\.\), no colon but the drive letter's, no NUL. */
export function plainPath(path) {
  const text = String(path);
  if (text.includes('\0')) return false;
  if (/^[\\/]{2}/.test(text)) return false;
  const rest = /^[A-Za-z]:/.test(text) ? text.slice(2) : text;
  return !rest.includes(':');
}

/** The real place of `path`: links followed and names as the disk spells them, as far as the path exists; the rest as given. */
export function realPlace(path, real = realpathSync.native) {
  let at = resolve(path);
  const rest = [];
  for (;;) {
    try {
      return rest.length > 0 ? join(real(at), ...rest) : real(at);
    } catch {
      const up = dirname(at);
      if (up === at) return resolve(path);
      rest.unshift(basename(at));
      at = up;
    }
  }
}

const fold = (text) => (process.platform === 'win32' ? text.toLowerCase() : text);

/** True when `path` really lies in `folder` (or is it). Both are looked up on the disk first. */
export function insideReal(path, folder, real = realpathSync.native) {
  const a = fold(realPlace(path, real));
  const b = fold(realPlace(folder, real));
  return a === b || a.startsWith(b.endsWith(sep) ? b : b + sep);
}
