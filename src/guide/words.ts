/**
 * Small pieces of plain wording worked out from the guide's numbers: a torque as a person reads
 * it, and which side a piece comes in from.
 */
import type { Direction, Torque } from '../schema/guide';
import type { PartsFile, Vec3 } from '../schema/parts';
import { directionVector } from './approach';

interface UnitWords {
  /** How the unit is printed. */
  shown: string;
  /** How it is said aloud, for one and for several. */
  one: string;
  many: string;
  /** Newton metres in one of this unit. */
  newtonMetres: number;
  metric: boolean;
}

const UNITS: Record<Torque['unit'], UnitWords> = {
  Nm: { shown: 'N·m', one: 'newton metre', many: 'newton metres', newtonMetres: 1, metric: true },
  cNm: { shown: 'cN·m', one: 'centinewton metre', many: 'centinewton metres', newtonMetres: 0.01, metric: true },
  'kgf-cm': { shown: 'kgf·cm', one: 'kilogram-force centimetre', many: 'kilogram-force centimetres', newtonMetres: 0.0980665, metric: true },
  'in-lb': { shown: 'lbf·in', one: 'inch-pound', many: 'inch-pounds', newtonMetres: 0.1129848, metric: false },
  'ft-lb': { shown: 'lbf·ft', one: 'foot-pound', many: 'foot-pounds', newtonMetres: 1.3558179, metric: false },
};

/** How the player prints a unit: "lbf·in" for in-lb. (The writing mode says this word beside the one an author types.) */
export const unitShown = (unit: Torque['unit']): string => UNITS[unit].shown;

/** A number as it is printed: no trailing zeros, no long tail of digits. */
function plain(value: number): string {
  return String(Number(value.toPrecision(6)));
}

/**
 * A torque in words: `main` in the unit the source used ("0.6 N·m"), `other` in the other common
 * unit, to two figures ("5.3 lbf·in"; a value given in pounds is shown in newton metres), and
 * `spoken` for a screen reader ("0.6 newton metres").
 */
export function torqueWords(torque: Torque): { main: string; other: string; spoken: string } {
  const unit = UNITS[torque.unit];
  const otherUnit = unit.metric ? UNITS['in-lb'] : UNITS.Nm;
  const converted = (torque.value * unit.newtonMetres) / otherUnit.newtonMetres;
  return {
    main: `${plain(torque.value)} ${unit.shown}`,
    other: `${String(Number(converted.toPrecision(2)))} ${otherUnit.shown}`,
    spoken: `${plain(torque.value)} ${torque.value === 1 ? unit.one : unit.many}`,
  };
}

const SIDES: Direction[] = ['above', 'below', 'front', 'rear', 'left', 'right'];
const SIDE_WORDS: Record<Direction, string> = { above: 'above', below: 'below', front: 'the front', rear: 'the rear', left: 'the left', right: 'the right' };
/** A direction within about 25 degrees of a side counts as coming from that side alone. */
const ONE_SIDE = 0.9;
/** For a slanted way in, a second side is named when the direction leans this much towards it. */
const SECOND_SIDE = 0.35;

/**
 * Which side a piece comes in from, in words: "from the rear". Null for a piece that comes
 * straight down from above, which is the usual way and needs no words. A slanted way in names two
 * sides: "from the front and above". Left and right are as a person facing the front sees them.
 */
export function fromWords(dir: Vec3, parts: Pick<PartsFile, 'up' | 'front'>): string | null {
  const length = Math.hypot(dir[0], dir[1], dir[2]);
  if (!(length > 1e-9)) return null;
  const leans = SIDES.map((side) => {
    const v = directionVector(side, parts);
    return { side, lean: (dir[0] * v[0] + dir[1] * v[1] + dir[2] * v[2]) / length };
  }).sort((a, b) => b.lean - a.lean);
  const [first, second] = leans;
  if (!first) return null;
  if (first.lean >= ONE_SIDE || !second || second.lean < SECOND_SIDE) return first.side === 'above' ? null : `from ${SIDE_WORDS[first.side]}`;
  // The side of the machine first, then above or below: "from the front and above".
  const upright = (side: Direction): boolean => side === 'above' || side === 'below';
  const [a, b] = upright(first.side) && !upright(second.side) ? [second, first] : [first, second];
  return `from ${SIDE_WORDS[a.side]} and ${SIDE_WORDS[b.side]}`;
}
