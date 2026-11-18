// Where a conversion writes its guide, and the lock that keeps a private model out of public/.
//
// Everything under public/ goes into the built site, and from there to the public website. So a
// guide is written under public/ only when both of these hold:
//   - its id is one this project publishes on purpose: listed in package.json ("pages" ->
//     "guides"), or already there as a folder under public/guides (the stand-in, and the small
//     "spike" test model);
//   - its STEP file is one of the project's own: it lies in fixtures/ or tools/ of this project
//     (the stand-in is built into fixtures/, the spike into tools/spike/out). A file from
//     Downloads, from guides-private, or from anywhere else is somebody's real model, whatever id
//     it is given.
// Without --out, such a guide goes to public/guides/<id> as before; every other one goes to
// guides-private/<id>, which git ignores and no build reads, and the command says so. With --out
// under public/ for any other one, nothing is converted and the reason is said.
//
// "Under public/" is judged by where the folder really is on the disk (tools/real-place.mjs), not
// by how --out is spelled: a folder link elsewhere that leads into public/ is public/. And --out
// must be written in the plain form (a drive letter or a relative path): the long forms
// (\\?\E:\..., \\.\E:\...), a network form (\\computer\share\...) and a name with a colon in it
// reach folders under other spellings, so they are refused outright.
// The caller says which ids are published and what exists.
import { join, resolve } from 'node:path';
import { insideReal, plainPath } from '../real-place.mjs';

/**
 *   root       the project folder
 *   id         the guide's id (--id)
 *   out        --out as given, or undefined
 *   stepFile   the STEP file, a full path
 *   published  the ids in package.json pages.guides
 *   exists     fs.existsSync, or a stand-in for the tests
 * Returns { dir, note } (note is a line to print, or null), or throws an Error whose message is
 * the sentence to print.
 */
export function chooseOut({ root, id, out, stepFile, published, exists }) {
  const publicDir = join(root, 'public');
  const privateDir = join(root, 'guides-private');
  const step = resolve(stepFile);
  const knownId = published.includes(id) || exists(join(publicDir, 'guides', id));
  const ownSource = plainPath(stepFile) && (insideReal(step, join(root, 'fixtures')) || insideReal(step, join(root, 'tools')));
  const why = !ownSource
    ? insideReal(step, privateDir)
      ? 'the STEP file is in guides-private'
      : 'the STEP file is not one of this project\'s own (those are in fixtures\\ and tools\\)'
    : `"${id}" is not a guide this project publishes (package.json, "pages" -> "guides")`;
  const mayBePublic = knownId && ownSource;
  if (out === undefined) {
    if (mayBePublic) return { dir: join(publicDir, 'guides', id), note: null };
    return { dir: join(privateDir, id), note: `No --out was given, and ${why}, so the guide is written to guides-private\\${id} (private: never in git, never published).` };
  }
  if (!plainPath(out)) throw new Error(`Not converted: --out ${out} is not a plain folder path. Give a folder with a drive letter or a relative one, with no \\\\ at the start and no colon in a name, for example --out guides-private\\${id}.`);
  const dir = resolve(out);
  if (!insideReal(dir, publicDir) || mayBePublic) return { dir, note: null };
  throw new Error(`Not converted: --out ${out} is under public\\, which goes into the public website, and ${why}. Use --out guides-private\\${id}.`);
}
