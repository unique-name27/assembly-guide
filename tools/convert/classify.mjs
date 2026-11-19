// Guesses a part's class (PartClass in src/schema/parts.ts) from its CAD names, then its size.
// The class only picks a default material and behaviour in the viewer; authors can override it.

// Order matters: the first rule that matches wins, so "fan cable" is a cable and "gpu screw" a fastener.
// A cage is named after what it holds ("drive cage", "fan cage", "card cage") but is itself sheet
// metal, so it is checked before the boards and modules it would otherwise be mistaken for. A
// shroud, a duct or a baffle is likewise named after the fan it guides air from ("fan shroud") but
// is itself plastic, so it is checked before the modules. A GPU is the one exception: a "GPU
// shroud" is the cooler cover that comes on the card, so it stays part of the module.
const RULES = [
  ['fastener', ['screw', 'bolt', 'nut', 'washer', 'standoff', 'rivet']],
  ['cable', ['cable', 'cbl', 'harness', 'wire']],
  ['sheet', ['cage']],
  ['pcb', ['pcb', 'board', 'backplane', 'dimm', 'card', 'socket']],
  ['module', ['gpu']],
  ['plastic', ['shroud', 'duct', 'baffle']],
  ['module', ['gpu', 'psu', 'power[-_ ]?supply', 'fan', 'drive', 'ssd', 'nvme', 'cpu', 'heatsink']],
  ['sheet', ['chassis', 'tub', 'lid', 'cover', 'bracket', 'cage', 'tray', 'bezel', 'rail', 'plate', 'panel', 'shell', 'housing', 'enclosure']],
  ['plastic', ['latch', 'handle', 'label', 'tab']],
];

/**
 * A keyword never counts when a letter follows it ("table" is not a tab, "driver" is not a drive),
 * apart from a plural "s". Long keywords may end a longer word ("motherboard", "thumbscrew",
 * "faceplate"); keywords of four letters or fewer must stand alone, otherwise "Solid1" would be
 * a lid and "donut" a nut.
 */
function patternFor(words) {
  const short = words.filter((w) => w.length <= 4);
  const long = words.filter((w) => w.length > 4);
  const parts = [];
  if (short.length) parts.push(`(?<![a-z])(?:${short.join('|')})`);
  if (long.length) parts.push(`(?:${long.join('|')})`);
  return new RegExp(`(?:${parts.join('|')})s?(?![a-z])`, 'i');
}

export const KEYWORD_RULES = RULES.map(([cls, words]) => [cls, patternFor(words)]);

/**
 * A part smaller than this corner to corner, whose name says nothing, is treated as a fastener,
 * but only when its shape is used at least FASTENER_MIN_USES times. Size alone is not enough:
 * a single small unnamed block is as likely a foot, a button or a spacer as a screw, while the
 * same small shape placed again and again almost always is hardware.
 */
export const FASTENER_MAX_DIAGONAL_MM = 15;
export const FASTENER_MIN_USES = 4;

export function classByName(name) {
  if (!name) return null;
  for (const [cls, pattern] of KEYWORD_RULES) {
    if (pattern.test(name)) return cls;
  }
  return null;
}

/**
 * @param {{ name: string | null, inst: string | null, diagonal: number, uses?: number }} part
 *   product name, instance name, the geometry's bounding-box diagonal in millimetres, and how
 *   many parts in the assembly use that same shape (1 when not given)
 */
export function classify({ name, inst, diagonal, uses = 1 }) {
  const byName = classByName(name) ?? classByName(inst);
  if (byName) return byName;
  if (diagonal > 0 && diagonal < FASTENER_MAX_DIAGONAL_MM && uses >= FASTENER_MIN_USES) return 'fastener';
  return 'other';
}
