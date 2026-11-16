/**
 * Plain-language text for things in a bundle: part classes, part titles, sizes and byte counts.
 */
import type { GeoEntry, PartClass, PartEntry, PartsFile } from '../schema/parts';

export const CLASS_LABEL: Record<PartClass, string> = {
  sheet: 'Sheet metal',
  pcb: 'Circuit board',
  module: 'Module',
  fastener: 'Fastener',
  cable: 'Cable',
  plastic: 'Plastic',
  metal: 'Metal part',
  other: 'Other',
};

export function partTitle(part: PartEntry): string {
  return part.name ?? part.inst ?? 'Unnamed part';
}

/** The name on the outermost assembly, or the guide id when the file has no single top assembly. */
export function guideTitle(file: PartsFile): string {
  const tops = file.groups.filter((group) => group.parent === null);
  return (tops.length === 1 ? tops[0]?.name : null) ?? file.id;
}

const millimetres = (value: number): string => (value >= 100 ? value.toFixed(0) : value.toFixed(1).replace(/\.0$/, ''));

/** A part's own length, width and thickness (longest first), measured in its own frame so a tilted part is not overstated. */
export function partSize(part: PartEntry, geos: readonly GeoEntry[]): string {
  const box = geos.find((geo) => geo.g === part.g)?.bbox ?? part.bbox;
  const sides = [0, 1, 2].map((axis) => (box[1][axis] ?? 0) - (box[0][axis] ?? 0)).sort((a, b) => b - a);
  return `${sides.map(millimetres).join(' × ')} mm`;
}

export function megabytes(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Which axis (0 x, 1 y, 2 z) and which way along it a direction name points. */
const DIRECTION: Record<PartsFile['front'], [number, number]> = { '+X': [0, 1], '-X': [0, -1], '+Y': [1, 1], '-Y': [1, -1], '+Z': [2, 1], '-Z': [2, -1] };
/** A part longer than this share of the machine along a direction is not "at" either end of it. */
const SPANS = 0.6;

/** Which CAD axis (0 x, 1 y, 2 z), and which way along it, is the machine's top, its front, and the right hand of a person facing its front. */
export interface MachineAxes {
  upAxis: number;
  upSign: number;
  frontAxis: number;
  frontSign: number;
  rightAxis: number;
  rightSign: number;
}

/** Null when the file names the same axis as both up and front, so there is no telling. */
export function machineAxes(file: Pick<PartsFile, 'up' | 'front'>): MachineAxes | null {
  const [upAxis, upSign] = DIRECTION[file.up];
  const [frontAxis, frontSign] = DIRECTION[file.front];
  if (upAxis === frontAxis) return null;
  // The viewer's right is "up" crossed with "front"; with both along axes it is the third axis.
  const rightAxis = 3 - upAxis - frontAxis;
  const rightSign = ((frontAxis - upAxis + 3) % 3 === 1 ? 1 : -1) * upSign * frontSign;
  return { upAxis, upSign, frontAxis, frontSign, rightAxis, rightSign };
}

type Third = 'low' | 'mid' | 'high';

/**
 * Where a part sits along one direction of the machine: in the third nearest that direction
 * ("high"), the third furthest from it ("low") or between; null when the part runs most of the
 * way along it.
 */
function thirdAlong(part: Pick<PartEntry, 'bbox'>, model: Pick<PartsFile, 'bbox'>, axis: number, sign: number): Third | null {
  const low = model.bbox[0][axis] ?? 0;
  const length = (model.bbox[1][axis] ?? 0) - low;
  const partLow = part.bbox[0][axis] ?? 0;
  const partHigh = part.bbox[1][axis] ?? 0;
  if (!(length > 0)) return null;
  if ((partHigh - partLow) / length > SPANS) return null;
  const along = ((partLow + partHigh) / 2 - low) / length;
  const towards = sign > 0 ? along : 1 - along;
  return towards > 2 / 3 ? 'high' : towards < 1 / 3 ? 'low' : 'mid';
}

/**
 * Where on the machine a part is, in words: "Front left, at the top". Left and right are as seen
 * by a person facing the front. Worked out from where the part is in the assembled machine.
 */
export function partWhere(part: Pick<PartEntry, 'bbox'>, file: Pick<PartsFile, 'bbox' | 'up' | 'front'>): string {
  const axes = machineAxes(file);
  if (!axes) return 'Not known';
  const { upAxis, upSign, frontAxis, frontSign, rightAxis, rightSign } = axes;

  const height = thirdAlong(part, file, upAxis, upSign);
  const depth = thirdAlong(part, file, frontAxis, frontSign);
  const side = thirdAlong(part, file, rightAxis, rightSign);
  const depthWord = depth === 'high' ? 'front' : depth === 'low' ? 'rear' : 'middle';
  const sideWord = side === 'high' ? 'right' : side === 'low' ? 'left' : 'centre';

  let place: string | null;
  if (depth === null && side === null) place = null;
  else if (depth === null) place = side === 'mid' ? 'along the middle' : `along the ${sideWord} side`;
  else if (side === null) place = `across the ${depthWord}`;
  else if (depth === 'mid') place = side === 'mid' ? 'centre' : `${sideWord} side`;
  else place = `${depthWord} ${sideWord}`;

  const level = height === 'high' ? 'top' : height === 'low' ? 'bottom' : 'middle';
  let words: string;
  if (place === null) words = height === null ? 'spans the whole machine' : `across the whole ${level}`;
  else if (height === null) words = `${place}, full height`;
  else words = `${place}, at ${height === 'mid' ? 'mid height' : `the ${level}`}`;
  return words.charAt(0).toUpperCase() + words.slice(1);
}
