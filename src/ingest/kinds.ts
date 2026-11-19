/**
 * What a row of an instruction file is matched against: the kinds of part in the model.
 *
 * A kind is every part that a kit list would write on one line: the parts that share a part
 * number, or (with no number) a CAD name and a shape. A piece the model treats as ready built
 * (a board with its soldered sockets, a GPU module) is one kind of its own, counted in pieces;
 * the parts inside it are listed as kinds too, marked `inside`, so that a row which names one of
 * them can be told so instead of being matched to it.
 *
 * Every part of the model is in exactly one kind that is not `inside`.
 */
import { indexParts } from '../guide/resolve';
import type { Piece } from '../schema/guide';
import type { PartClass, PartEntry, PartsFile } from '../schema/parts';
import { nameWords, withoutExporterEnding } from './names';
import { pnKey, recognisePartNumber } from './partNumber';

export interface Kind {
  /** "k:" and its key: "k:pn|MS-0304-ZN", "k:name|BRACKET|g0006", "k:none|g0008", "k:built|pn|900-21010-0040", "k:in|…". */
  id: string;
  /** 'built': a ready-built piece. */
  level: 'part' | 'built';
  /** The CAD name shown to the author (the group's, for a built piece that is a whole group). */
  cad: string | null;
  pn: string | null;
  /** Word lists to score a name against: one per CAD name the kind has. Empty for a kind with no name. */
  names: string[][];
  class: PartClass;
  /** One per piece, in parts.json order: a part id, a group id, or a list of ids. */
  pieces: Piece[];
  /** Part indices per piece. "Free" and "taken" are always counted on these. */
  partsOf: number[][];
  /** Instance names per piece ("screw-20"); null where the CAD has none. */
  inst: (string | null)[];
  /** The built kind this one is part of; null otherwise. */
  inside: string | null;
  /** Highest peel layer among its parts; -1 when the bundle has no blow-up data. */
  layer: number;
  /** The shape that tells it from another kind of the same name: its geometry key with the mirror mark off. Null for a built piece. */
  shape: string | null;
}

/** A sub-assembly of the CAD file that is not a ready-built piece: offered only by the author's own choice. */
export interface GroupChoice {
  /** "g:" and the group id. */
  id: string;
  group: string;
  cad: string | null;
  inst: string | null;
  parts: number[];
}

export interface KindIndex {
  byId: Map<string, Kind>;
  /** For each part: the index (into the kinds list) of its kind that is not `inside`. */
  ofPart: Int32Array;
  /** For each part: the index of the `inside` kind it also belongs to, or -1. */
  insideOfPart: Int32Array;
  /** Part-number key to the kinds that carry it. */
  byPn: Map<string, Kind[]>;
  groups: GroupChoice[];
  parts: PartsFile | null;
}

const withoutMirror = (g: string): string => (g.endsWith('m') ? g.slice(0, -1) : g);

/** A CAD name without the part number it starts with, and without an exporter's version ending (" v7"). */
export function cadWords(name: string | null, pn: string | null): string[] {
  if (!name) return [];
  let rest = withoutExporterEnding(name);
  if (pn && rest.toUpperCase().startsWith(pn.toUpperCase())) rest = rest.slice(pn.length);
  return nameWords(rest);
}

const looseKey = (part: PartEntry): string => (part.pn ? `pn|${part.pn}` : part.name ? `name|${part.name}|${withoutMirror(part.g)}` : `none|${withoutMirror(part.g)}`);

const indexes = new WeakMap<readonly Kind[], KindIndex>();
const known = new WeakMap<PartsFile, Kind[]>();

/** The kinds of a model, in the order their first part stands in parts.json. The same list for the same file. */
export function kindsOf(parts: PartsFile): Kind[] {
  const before = known.get(parts);
  if (before) return before;
  const { partsOfGroup } = indexParts(parts);
  const groupById = new Map(parts.groups.map((group) => [group.id, group]));
  const count = parts.parts.length;

  // Ready-built pieces: every part that shares a unit.
  const unitParts = new Map<string, number[]>();
  parts.parts.forEach((part, index) => {
    const unit = part.explode?.unit;
    if (!unit) return;
    const list = unitParts.get(unit);
    if (list) list.push(index);
    else unitParts.set(unit, [index]);
  });

  const kinds: Kind[] = [];
  const byKey = new Map<string, Kind>();
  const place = new Map<Kind, number>();
  const ofPart = new Int32Array(count).fill(-1);
  const insideOfPart = new Int32Array(count).fill(-1);
  const layerOf = (indices: readonly number[]): number => indices.reduce((most, index) => Math.max(most, parts.parts[index]?.explode?.layer ?? -1), -1);
  const addNames = (kind: Kind, words: string[]) => {
    if (words.length > 0 && !kind.names.some((list) => list.join(' ') === words.join(' '))) kind.names.push(words);
  };
  const kindAt = (key: string, make: () => Kind): Kind => {
    let kind = byKey.get(key);
    if (!kind) {
      kind = make();
      byKey.set(key, kind);
      place.set(kind, kinds.length);
      kinds.push(kind);
    }
    return kind;
  };

  const doneUnits = new Set<string>();
  parts.parts.forEach((part, index) => {
    const unit = part.explode?.unit ?? null;
    if (unit === null) {
      const key = looseKey(part);
      const kind = kindAt(key, () => ({ id: `k:${key}`, level: 'part', cad: part.name, pn: part.pn, names: [], class: part.class, pieces: [], partsOf: [], inst: [], inside: null, layer: -1, shape: withoutMirror(part.g) }));
      addNames(kind, cadWords(part.name, part.pn));
      kind.pieces.push(part.id);
      kind.partsOf.push([index]);
      kind.inst.push(part.inst);
      kind.layer = Math.max(kind.layer, part.explode?.layer ?? -1);
      ofPart[index] = place.get(kind) ?? -1;
      return;
    }
    if (doneUnits.has(unit)) return;
    doneUnits.add(unit);
    const members = unitParts.get(unit) ?? [index];
    // The group that holds exactly these parts, if there is one: an enclosing group of the first part.
    let group: string | null = null;
    const firstId = parts.parts[members[0] ?? index]?.id ?? '';
    for (let slash = firstId.indexOf('/'); slash >= 0; slash = firstId.indexOf('/', slash + 1)) {
      const id = firstId.slice(0, slash);
      const held = partsOfGroup.get(id);
      if (held && held.length === members.length && held.every((each, at) => each === members[at])) group = id;
    }
    const groupEntry = group ? groupById.get(group) : undefined;
    const mainIndex = members.find((each) => parts.parts[each]?.id === unit);
    const main = mainIndex !== undefined ? parts.parts[mainIndex] : undefined;
    const groupPn = recognisePartNumber(groupEntry?.name ?? null);
    const pn = groupPn ?? main?.pn ?? null;
    const cad = groupEntry?.name ?? main?.name ?? null;
    const key = pn ? `built|pn|${pn}` : `built|name|${cad ?? unit}`;
    const kind = kindAt(key, () => ({ id: `k:${key}`, level: 'built', cad, pn, names: [], class: main?.class ?? parts.parts[members[0] ?? index]?.class ?? 'other', pieces: [], partsOf: [], inst: [], inside: null, layer: -1, shape: null }));
    addNames(kind, cadWords(groupEntry?.name ?? null, groupPn));
    addNames(kind, cadWords(main?.name ?? null, main?.pn ?? null));
    kind.pieces.push(group ?? members.map((each) => parts.parts[each]?.id ?? ''));
    kind.partsOf.push(members);
    kind.inst.push(groupEntry?.inst ?? main?.inst ?? null);
    kind.layer = Math.max(kind.layer, layerOf(members));
    const builtAt = place.get(kind) ?? -1;
    for (const each of members) {
      ofPart[each] = builtAt;
      if (each === mainIndex) continue;
      const inner = parts.parts[each];
      if (!inner) continue;
      const innerKey = `in|${key}|${looseKey(inner)}`;
      const innerKind = kindAt(innerKey, () => ({ id: `k:${innerKey}`, level: 'part', cad: inner.name, pn: inner.pn, names: [], class: inner.class, pieces: [], partsOf: [], inst: [], inside: kind.id, layer: -1, shape: withoutMirror(inner.g) }));
      addNames(innerKind, cadWords(inner.name, inner.pn));
      innerKind.pieces.push(inner.id);
      innerKind.partsOf.push([each]);
      innerKind.inst.push(inner.inst);
      innerKind.layer = Math.max(innerKind.layer, inner.explode?.layer ?? -1);
      insideOfPart[each] = place.get(innerKind) ?? -1;
    }
  });

  // Sub-assemblies that are not ready-built pieces, for the chooser's "Sub-assemblies too".
  const builtGroups = new Set(kinds.flatMap((kind) => (kind.level === 'built' ? kind.pieces.filter((piece): piece is string => typeof piece === 'string') : [])));
  const groups: GroupChoice[] = [];
  for (const group of parts.groups) {
    const held = partsOfGroup.get(group.id) ?? [];
    if (held.length === 0 || held.length === count || builtGroups.has(group.id)) continue;
    groups.push({ id: `g:${group.id}`, group: group.id, cad: group.name, inst: group.inst, parts: held });
  }

  const byPn = new Map<string, Kind[]>();
  for (const kind of kinds) {
    if (!kind.pn) continue;
    const key = pnKey(kind.pn);
    const list = byPn.get(key);
    if (list) list.push(kind);
    else byPn.set(key, [kind]);
  }
  indexes.set(kinds, { byId: new Map(kinds.map((kind) => [kind.id, kind])), ofPart, insideOfPart, byPn, groups, parts });
  known.set(parts, kinds);
  return kinds;
}

/** Look-ups over a list of kinds. A list that did not come from `kindsOf` gets an index with no parts and no groups. */
export function kindIndex(kinds: readonly Kind[]): KindIndex {
  let index = indexes.get(kinds);
  if (!index) {
    const byPn = new Map<string, Kind[]>();
    for (const kind of kinds) {
      if (!kind.pn) continue;
      const key = pnKey(kind.pn);
      const list = byPn.get(key);
      if (list) list.push(kind);
      else byPn.set(key, [kind]);
    }
    index = { byId: new Map(kinds.map((kind) => [kind.id, kind])), ofPart: new Int32Array(0), insideOfPart: new Int32Array(0), byPn, groups: [], parts: null };
    indexes.set(kinds, index);
  }
  return index;
}

/** The kind (not an `inside` one) a part belongs to. */
export function kindOfPart(kinds: readonly Kind[], part: number): Kind | null {
  const at = kindIndex(kinds).ofPart[part];
  return at === undefined || at < 0 ? null : (kinds[at] ?? null);
}

/** A kind's name as a person says it: the CAD name without its number, in lower case, with spaces ("heatsink", "top lid"). */
export function plainName(kind: Pick<Kind, 'cad' | 'pn'>): string {
  let rest = kind.cad ?? '';
  if (kind.pn && rest.toUpperCase().startsWith(kind.pn.toUpperCase())) rest = rest.slice(kind.pn.length);
  return rest
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase();
}

/** What a set of parts is, for the note a finished guide keeps: one entry per different kind of part among them. */
export function seenOf(parts: PartsFile, indices: readonly number[]): { cad: string | null; pn: string | null; class: PartClass; parts: number }[] {
  const seen: { cad: string | null; pn: string | null; class: PartClass; parts: number }[] = [];
  for (const index of indices) {
    const part = parts.parts[index];
    if (!part) continue;
    const entry = seen.find((each) => each.cad === part.name && each.pn === part.pn && each.class === part.class);
    if (entry) entry.parts += 1;
    else seen.push({ cad: part.name, pn: part.pn, class: part.class, parts: 1 });
  }
  return seen;
}

/** A note made by seenOf with each CAD name's exporter ending set aside ("Fan v6" and "Fan v7" are one entry, Fan): two notes alike in this are the same parts. */
export function seenWithoutEndings(seen: readonly { cad: string | null; pn: string | null; class: PartClass; parts: number }[]): { cad: string | null; pn: string | null; class: PartClass; parts: number }[] {
  const out: { cad: string | null; pn: string | null; class: PartClass; parts: number }[] = [];
  for (const each of seen) {
    const cad = each.cad === null ? null : withoutExporterEnding(each.cad);
    const entry = out.find((other) => other.cad === cad && other.pn === each.pn && other.class === each.class);
    if (entry) entry.parts += each.parts;
    else out.push({ cad, pn: each.pn, class: each.class, parts: each.parts });
  }
  return out;
}
