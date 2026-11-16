// Part and group ids: the scheme documented on PartEntry.id in src/schema/parts.ts.
// An id is a slash-joined path of `<slug>#<n>` segments, e.g. `standin-4u#0/gpu-tray#0/gpu-3#0`.

/** Start of the slug of a part that has no usable name: `unnamed-<hash6>`. */
export const UNNAMED_PREFIX = 'unnamed-';
/** Slug of a group that has no usable name. */
export const UNNAMED_GROUP = 'group';

/**
 * Lower-case; runs of anything that is not a letter or digit become "-"; trimmed.
 * Letters and digits of every script count ("Крышка" stays "крышка"), so a name written in
 * Cyrillic, Greek or Chinese gives a readable id instead of falling back to "unnamed-…".
 * Accents and vowel signs that belong to a letter (\p{M}) stay with it, so scripts that are
 * written with them (Hindi, Thai, Arabic) are not chopped into pieces.
 */
export function slugify(text) {
  return String(text ?? '')
    .normalize('NFC')
    .toLowerCase()
    .normalize('NFC')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}

/** Slug for one occurrence: instance name, else product name, else the caller's unnamed fallback. */
export function slugFor(node, unnamedSlug) {
  return slugify(node.instanceName) || slugify(node.productName) || unnamedSlug(node);
}

/**
 * The fallback slug for occurrences with no usable name, from the reader's tree.json.
 * A part is named after its shape: `unnamed-<shapeHash>`, where the hash comes from exact
 * measurements the reader took (volume, area, box sides), not from the triangles, so it survives
 * a change of mesh settings. A group is simply `group`: its id must not depend on what it holds,
 * or removing one screw would rename the group and everything inside it.
 */
export function unnamedSlugger(protos) {
  const hashOf = new Map(protos.map((proto) => [proto.key, proto.shapeHash]));
  return (node) => (node.kind === 'part' ? `${UNNAMED_PREFIX}${hashOf.get(node.proto) ?? 'pending'}` : UNNAMED_GROUP);
}

/**
 * Ids for every node of the raw tree (depth-first order, parents before children).
 * `#n` is the number of EARLIER siblings with the same slug, so ids are unique by construction.
 * Returns an array of ids indexed like `nodes`.
 */
export function assignIds(nodes, unnamedSlug) {
  const ids = new Array(nodes.length);
  const seenPerParent = new Map(); // parent index -> Map(slug -> count so far)
  for (const node of nodes) {
    const slug = slugFor(node, unnamedSlug);
    let seen = seenPerParent.get(node.parent);
    if (!seen) seenPerParent.set(node.parent, (seen = new Map()));
    const n = seen.get(slug) ?? 0;
    seen.set(slug, n + 1);
    const segment = `${slug}#${n}`;
    ids[node.idx] = node.parent < 0 ? segment : `${ids[node.parent]}/${segment}`;
  }
  return ids;
}

/** The last `<slug>#<n>` segment of an id: the part's own name within its group. */
export function lastSegment(id) {
  return id.slice(id.lastIndexOf('/') + 1);
}

/** True when the id's own segment is the "no usable name" fallback for a part. */
export function isUnnamedId(id) {
  return lastSegment(id).startsWith(UNNAMED_PREFIX);
}

/** Ids that occur more than once (should always be empty; reported as ID_COLLISION if not). */
export function duplicateIds(ids) {
  const seen = new Set();
  const dupes = new Set();
  for (const id of ids) {
    if (seen.has(id)) dupes.add(id);
    seen.add(id);
  }
  return [...dupes];
}
