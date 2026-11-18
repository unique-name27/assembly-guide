/**
 * A short fingerprint of the parts a draft row is bound to: their ids, their shapes and their
 * places, in the order of the pieces. It is kept on the row (`use.where`) and compared when the
 * draft is opened against a model that was converted again (fromGuide.ts, recheckModel): a part
 * that kept its id but moved, or an id that now names another part because same-named parts
 * changed order in the CAD file, changes it, and the row is opened again for the author.
 *
 * "The same shape" is what parts.json says of it (triangles, corners, the box of the shape, to
 * 0.01 mm); "the same place" is the placement to 0.01 mm. Nothing here is shown to anyone.
 */
import type { PartsFile } from '../schema/parts';

const geoSigns = new WeakMap<PartsFile, Map<string, string>>();

function signsOf(parts: PartsFile): Map<string, string> {
  let signs = geoSigns.get(parts);
  if (!signs) {
    signs = new Map(parts.geos.map((geo) => [geo.g, `${geo.tris}/${geo.verts}/${geo.bbox.flat().map((v) => (Math.round(v * 100) / 100).toFixed(2)).join(',')}`]));
    geoSigns.set(parts, signs);
  }
  return signs;
}

/** FNV-1a, 32 bits, as 8 hex digits. */
function fnv(text: string, seed: number): string {
  let hash = seed >>> 0;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/** The fingerprint of these parts (indices into parts.parts), or '' for none. */
export function whereOf(parts: PartsFile, indices: readonly number[]): string {
  if (indices.length === 0) return '';
  const signs = signsOf(parts);
  const text = indices
    .map((index) => {
      const part = parts.parts[index];
      if (!part) return '?';
      // Rounded to 0.01 mm; "+ 0" turns -0 into 0.
      const at = part.m.map((v) => (Math.round(v * 100) / 100 + 0).toFixed(2)).join(',');
      return `${part.id}|${signs.get(part.g) ?? part.g}|${part.mirrored ? 'm' : ''}|${at}`;
    })
    .join(';');
  return `${fnv(text, 0x811c9dc5)}${fnv(text, 0x01234567)}`;
}
