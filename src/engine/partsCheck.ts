/**
 * Checks a parts.json before anything is built from it. Every field the viewer reads is looked at
 * here, so a damaged bundle is reported in plain words (naming the first entry that is wrong)
 * instead of failing later, half way through putting the model on screen.
 */
import { PARTS_VERSION, type PartsFile } from '../schema/parts';

const UP_AXES = ['+Z', '+Y'];
const FRONT_AXES = ['-Y', '+Y', '-X', '+X', '-Z', '+Z'];
const CLASSES = ['sheet', 'pcb', 'module', 'fastener', 'cable', 'plastic', 'metal', 'other'];
const HEX_COLOUR = /^#[0-9a-f]{6}$/i;

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isText = (value: unknown): value is string => typeof value === 'string' && value.length > 0;
const isTextOrNull = (value: unknown): boolean => value === null || typeof value === 'string';
const isVec3 = (value: unknown): boolean => Array.isArray(value) && value.length === 3 && value.every(isNumber);
const isBox = (value: unknown): boolean => Array.isArray(value) && value.length === 2 && isVec3(value[0]) && isVec3(value[1]);
const oneOf = (list: string[]): string => list.map((item) => `"${item}"`).join(', ');

/** How a value reads in a message: short, and never a wall of text. */
function shown(value: unknown): string {
  if (value === undefined) return 'nothing';
  const text = JSON.stringify(value) ?? String(value);
  return text.length > 40 ? `${text.slice(0, 37)}...` : text;
}

/** "part 13 of 139 ("chassis#0")", counting from 1 the way a person would. `key` is the field that names the entry. */
function entryName(kind: string, index: number, total: number, entry: unknown, key: 'id' | 'g'): string {
  const name = isObject(entry) ? entry[key] : null;
  return `${kind} ${index + 1} of ${total}${isText(name) ? ` ("${name}")` : ''}`;
}

function partProblem(part: unknown): string | null {
  if (!isObject(part)) return 'is not a part record';
  if (!isText(part.id)) return 'has no id';
  if (!isTextOrNull(part.name)) return `has a name that is not text (${shown(part.name)})`;
  if (!isTextOrNull(part.inst)) return `has an instance name that is not text (${shown(part.inst)})`;
  if (!isTextOrNull(part.pn)) return `has a part number that is not text (${shown(part.pn)})`;
  if (!isText(part.g)) return 'does not say which shape it uses ("g" is missing)';
  if (!Array.isArray(part.m) || part.m.length !== 12 || !part.m.every(isNumber)) return 'has no usable position ("m" should be 12 numbers)';
  if (part.colour !== null && !(typeof part.colour === 'string' && HEX_COLOUR.test(part.colour))) {
    return `has a colour that is not written like "#a1b2c3" (${shown(part.colour)})`;
  }
  if (typeof part.class !== 'string' || !CLASSES.includes(part.class)) return `has an unknown kind (${shown(part.class)}; "class" should be one of ${oneOf(CLASSES)})`;
  if (!isBox(part.bbox)) return 'has no usable size ("bbox" should be two corners of three numbers each)';
  if (part.explode !== undefined) {
    // Blow-up data is optional, but when it is there the viewer moves the part by it.
    const explode = part.explode;
    const usable =
      isObject(explode) && isVec3(explode.axis) && isNumber(explode.layer) && isNumber(explode.dist) && explode.dist >= 0 && (explode.unit === null || explode.unit === undefined || typeof explode.unit === 'string');
    if (!usable) return 'has blow-up data the viewer cannot use ("explode" should hold an axis of three numbers, a layer, a distance and a unit)';
  }
  return null;
}

/**
 * Says what is wrong with a parts.json, as the end of a sentence starting "The parts list ...",
 * or returns null when the viewer can use it. Only the first problem is reported.
 */
export function partsFileProblem(value: unknown): string | null {
  if (!isObject(value)) return 'is not a parts list at all';
  if (value.v !== PARTS_VERSION) {
    return isNumber(value.v) ? `is written in format version ${value.v}, and this viewer reads version ${PARTS_VERSION}` : 'does not say which format version it is';
  }
  if (!isText(value.id)) return 'does not name its guide ("id" is missing)';
  if (value.units !== 'mm') return `is measured in ${shown(value.units)}, and this viewer needs millimetres ("mm")`;
  if (typeof value.up !== 'string' || !UP_AXES.includes(value.up)) return `has an unknown up direction (${shown(value.up)}; "up" should be ${oneOf(UP_AXES)})`;
  if (typeof value.front !== 'string' || !FRONT_AXES.includes(value.front)) {
    return `has an unknown front direction (${shown(value.front)}; "front" should be one of ${oneOf(FRONT_AXES)})`;
  }
  if (!isBox(value.bbox)) return 'does not give the size of the whole model ("bbox" should be two corners of three numbers each)';
  if (!isObject(value.totals) || !isNumber(value.totals.glbBytes) || value.totals.glbBytes < 0) return 'does not give the size of its 3D model file ("totals.glbBytes")';

  if (!Array.isArray(value.geos)) return 'has no list of shapes ("geos")';
  for (let index = 0; index < value.geos.length; index++) {
    const geo: unknown = value.geos[index];
    const name = entryName('shape', index, value.geos.length, geo, 'g');
    if (!isObject(geo) || !isText(geo.g)) return `has a shape with no name: ${name}`;
    if (!isBox(geo.bbox)) return `has a shape with no usable size: ${name}`;
  }

  if (!Array.isArray(value.groups)) return 'has no list of sub-assemblies ("groups")';
  for (let index = 0; index < value.groups.length; index++) {
    const group: unknown = value.groups[index];
    const name = entryName('sub-assembly', index, value.groups.length, group, 'id');
    if (!isObject(group) || !isText(group.id)) return `has a sub-assembly with no id: ${name}`;
    if (!isTextOrNull(group.name) || !isTextOrNull(group.parent)) return `has a sub-assembly whose name or parent is not text: ${name}`;
  }

  if (!Array.isArray(value.parts)) return 'has no list of parts ("parts")';
  const seen = new Set<string>();
  for (let index = 0; index < value.parts.length; index++) {
    const part: unknown = value.parts[index];
    const name = entryName('part', index, value.parts.length, part, 'id');
    const problem = partProblem(part);
    if (problem) return `has an entry the viewer cannot use: ${name} ${problem}`;
    const id = (part as { id: string }).id;
    if (seen.has(id)) return `has two parts with the same id: ${name} repeats an earlier one`;
    seen.add(id);
  }
  return null;
}

export function isPartsFile(value: unknown): value is PartsFile {
  return partsFileProblem(value) === null;
}
