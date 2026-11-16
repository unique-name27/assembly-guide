/**
 * The word lists the readers use. Data only: no function here decides anything.
 *
 * These lists hold everyday words of assembly instructions in general (a screwdriver is a tool,
 * "install" is a fitting verb, "minutes" is not a part). They hold nothing about any one model and
 * no name of any one part. They were written before the fixtures were, and a fixture that fails
 * is a reason to look at the rule, not to add its words here.
 *
 * The matcher adds its own lists to this file (phrases, abbreviations, weak words, slot words).
 *
 * A list that is looked up by a word is a wordTable: a word that is not in it is not found, even
 * when the word is "constructor" or "toString".
 */
import { wordTable } from './table';

/** A callout begins with one of these, in capitals, in bold, or followed by a colon, "!" or a dash. */
export const SIGNAL_WORDS: Readonly<Record<string, 'warning' | 'caution' | 'note'>> = wordTable({
  warning: 'warning',
  danger: 'warning',
  caution: 'caution',
  attention: 'caution',
  important: 'caution',
  note: 'note',
  notice: 'note',
  tip: 'note',
});

/** A sentence that begins with one of these is a check. Longest first. */
export const CHECK_WORDS: readonly string[] = ['make sure', 'confirm that', 'check', 'verify', 'ensure', 'inspect'];

/** Number words a quantity may be written in. */
export const NUMBER_WORDS: Readonly<Record<string, number>> = wordTable({
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  both: 2,
  'a pair': 2,
  'a pair of': 2,
});

/** Words after a quantity that only say "pieces": "4 ea", "4 pcs", "4 off". */
export const COUNT_UNITS: readonly string[] = ['ea', 'each', 'pc', 'pcs', 'piece', 'pieces', 'off', 'x', 'nos', 'no', 'unit', 'units', 'qty'];

/** What one of something with no shape may be: "1 syringe", "2 bags". Singular. */
export const PACK_WORDS: readonly string[] = ['syringe', 'bag', 'tube', 'roll', 'sheet', 'bottle', 'label', 'pack', 'set', 'box', 'can', 'kit', 'sachet', 'pouch'];

/** Units that measure and do not count: a quantity in one of these is not a number of parts. */
export const MEASURE_UNITS: readonly string[] = ['ml', 'l', 'cl', 'g', 'kg', 'mg', 'm', 'mm', 'cm', 'in', 'inch', 'inches', 'ft', 'foot', 'feet', 'oz', 'lb', 'lbs', 'cc', 'litre', 'litres', 'liter', 'liters', 'metre', 'metres', 'meter', 'meters', 'gram', 'grams'];

/** A tool name ends in one of these. */
export const TOOL_NOUNS: readonly string[] = ['screwdriver', 'driver', 'wrench', 'spanner', 'key', 'bit', 'pliers', 'cutters', 'tweezers', 'strap', 'mat', 'socket'];

/** Verbs that fit a part. The noun phrase straight after one, at the start of a clause, names a part. */
export const FITTING_VERBS: readonly string[] = ['install', 'fit', 'insert', 'seat', 'mount', 'attach', 'place', 'put', 'lower', 'slide', 'push', 'connect', 'plug', 'close', 'apply'];

/** Two-word fitting verbs: what follows names the fastener ("secure with nine screws"). */
export const FITTING_VERBS_WITH: readonly string[] = ['secure with', 'fasten with'];

/** A small word a fitting verb may carry before its part: "push in", "plug in", "slide in". */
export const VERB_PARTICLES: readonly string[] = ['in', 'on', 'down', 'back', 'up'];

/** Words that say where, not what: the noun phrase after one is a place, and makes no row. */
export const PLACE_WORDS: readonly string[] = ['on', 'onto', 'into', 'over', 'to', 'from', 'under', 'between'];

/** A part's name, read out of a sentence, ends at the first of these. */
export const PHRASE_ENDS: readonly string[] = [
  'onto', 'into', 'on', 'over', 'to', 'from', 'with', 'until', 'and', 'or', 'in', 'at', 'by', 'through', 'under', 'between', 'for', 'of', 'so', 'then',
  'before', 'after', 'that', 'which', 'as', 'is', 'are', 'straight', 'down', 'up', 'along', 'across', 'around', 'against', 'towards', 'toward', 'while', 'when', 'using',
];

/** Words that say how, straight after a verb or a name: a part's name ends before one. (A list, not "ends in -ly": supply and assembly are parts.) */
export const ADVERBS: readonly string[] = [
  'firmly', 'gently', 'fully', 'loosely', 'tightly', 'carefully', 'slowly', 'evenly', 'lightly', 'securely', 'squarely', 'completely', 'slightly', 'properly', 'correctly', 'vertically',
  'horizontally', 'diagonally', 'finally', 'first', 'last', 'again', 'now', 'here', 'there', 'together', 'flat', 'level', 'home', 'forward', 'backward', 'backwards', 'sideways', 'upright',
];

/** Words that begin a noun phrase and are not part of the name. */
export const DETERMINERS: readonly string[] = ['the', 'a', 'an', 'its', 'their', 'your', 'this', 'that', 'these', 'those', 'each', 'every', 'all', 'any', 'some'];

/** Words that stand for a part named earlier in the step. */
export const PRONOUNS: readonly string[] = ['it', 'them', 'they', 'this', 'that', 'these', 'those', 'one', 'ones', 'each', 'every', 'everything', 'both', 'all'];

/**
 * Nouns that are counted in instructions and are never a part to fit: times, turns, places on a
 * part, people, and words for an amount of something.
 */
export const NON_PART_NOUNS: readonly string[] = [
  'minute', 'second', 'hour', 'time', 'turn', 'click', 'corner', 'side', 'edge', 'end', 'person', 'people', 'hand', 'finger', 'post', 'hole', 'slot', 'latch', 'pin',
  'step', 'way', 'place', 'position', 'point', 'stage', 'row', 'column', 'dot', 'drop', 'bead', 'dab', 'layer', 'coat', 'strip', 'line', 'amount', 'thing', 'direction', 'part', 'item', 'component', 'piece',
];

/** The last word of a fastener's name. */
export const FASTENER_WORDS: readonly string[] = ['screw', 'bolt', 'nut', 'washer', 'standoff', 'rivet'];

/** The last word of a cable's name. */
export const CABLE_WORDS: readonly string[] = ['cable', 'cord', 'wire', 'lead', 'harness'];

/** A sentence with one of these, in a step that has a fastener, gives the tightening order in words. */
export const ORDER_WORDS: readonly string[] = ['order', 'sequence', 'pattern', 'diagonal', 'diagonally', 'criss-cross', 'crisscross', 'star', 'clockwise', 'anticlockwise', 'counterclockwise'];

/** After these a full stop does not end a sentence. Lower case, without the stop. */
export const ABBREVIATIONS: readonly string[] = ['no', 'approx', 'e.g', 'i.e', 'fig', 'min', 'max', 'rev', 'nos', 'qty', 'ref', 'etc', 'vs', 'ca', 'typ', 'nom', 'tol'];

/** A row that starts with one of these is not a part: a total or a sign-off line. */
export const SKIP_ROW_WORDS: Readonly<Record<string, string>> = wordTable({
  total: 'it is a total',
  totals: 'it is a total',
  subtotal: 'it is a total',
  'sub-total': 'it is a total',
  'sub total': 'it is a total',
  'grand total': 'it is a total',
  'prepared by': 'it is a sign-off line',
  'approved by': 'it is a sign-off line',
  'checked by': 'it is a sign-off line',
  page: 'it is a page number',
});

/** What a Step cell may say for a part that is already in place before step 1. */
export const FITTED_WORDS: readonly string[] = ['fitted', 'pre-fitted', 'prefitted', 'pre fitted', 'already fitted', 'arrives fitted', '0'];

/** Quantities that say "leave this out of the build". */
export const NOT_FITTED_WORDS: readonly string[] = ['dnp', 'dnf', 'dni', 'not fitted', 'do not fit', 'do not populate', 'do not place', 'do not install', 'no fit'];

/** Quantities that say "as much as it takes". */
export const AS_REQUIRED_WORDS: readonly string[] = ['ar', 'a/r', 'as required', 'as needed', 'as req', 'as reqd', "as req'd", 'tbd', 'tba', 'n/a', 'na', '-', '--', '?'];

/** Headings that introduce the list of tools of a whole document. */
export const TOOLS_HEADINGS: readonly string[] = ['tools', 'tools needed', 'tools required', 'required tools', 'you will need', 'what you need', 'equipment', 'tools and equipment'];

// ---- the matcher's lists: how a name is cut into words. Nothing here is about any one model. ----

/** Two words that are written as one in some places and as two in others. Looked up after the plural ending is cut. */
export const NAME_PHRASES: Readonly<Record<string, string>> = wordTable({
  'heat sink': 'heatsink',
  'power supply': 'powersupply',
  'main board': 'mainboard',
  'mother board': 'mainboard',
  'system board': 'mainboard',
  'back plane': 'backplane',
  'stand off': 'standoff',
});

/**
 * Abbreviations and their own expansions, and nothing else: no synonym of meaning is here (not
 * case = chassis, not cover = lid, not post = standoff). Those are matched by hand, once.
 */
export const NAME_LEXICON: Readonly<Record<string, readonly string[]>> = wordTable({
  cpu: ['processor'],
  dimm: ['memory'],
  rdimm: ['memory'],
  ram: ['memory'],
  psu: ['powersupply'],
  pws: ['powersupply'],
  nic: ['network', 'card'],
  hdd: ['drive'],
  ssd: ['drive'],
  pcb: ['board'],
  cbl: ['cable'],
  harness: ['cable'],
  pwr: ['power'],
  dist: ['distribution'],
  mbd: ['mainboard'],
  motherboard: ['mainboard'],
  snk: ['heatsink'],
  bpn: ['backplane'],
  brkt: ['bracket'],
  scr: ['screw'],
  assy: [],
  assembly: [],
});

/** Small words that say nothing about which part is meant. */
export const NAME_STOP_WORDS: readonly string[] = ['the', 'a', 'an', 'of', 'for', 'with', 'and', 'to', 'in', 'on'];

/** Words many different parts share: they count for less. */
export const WEAK_WORDS: readonly string[] = ['module', 'unit', 'kit', 'part', 'piece', 'board', 'card', 'block'];

/** The last word of a fastener's name, as `nameWords` gives it. */
export const FASTENER_NAME_WORDS: readonly string[] = ['screw', 'bolt', 'nut', 'washer', 'standoff', 'rivet'];

/** The last word of a cable's name, as `nameWords` gives it ("harness" is already "cable" there). */
export const CABLE_NAME_WORDS: readonly string[] = ['cable', 'cord', 'wire', 'lead'];

/**
 * The suggested order for a parts list: which slot a word puts a row in, and its place inside the
 * slot. General words of a rack server build, not the names of any one model.
 */
export const SLOT_WORDS: Readonly<Record<string, readonly [slot: number, rank: number]>> = wordTable({
  chassis: [1, 0],
  case: [1, 0],
  enclosure: [1, 0],
  tub: [1, 0],
  frame: [1, 0],
  mainboard: [2, 0],
  processor: [3, 0],
  heatsink: [3, 1],
  paste: [3, 2],
  memory: [4, 0],
  riser: [5, 0],
  bracket: [5, 0],
  cage: [5, 0],
  backplane: [5, 0],
  baseboard: [5, 0],
  cradle: [5, 0],
  gpu: [6, 0],
  graphics: [6, 0],
  accelerator: [6, 0],
  drive: [7, 0],
  powersupply: [7, 0],
  power: [7, 0],
  fan: [7, 0],
  lid: [10, 0],
});

/** Two words that together name the lid. */
export const SLOT_LID_PHRASES: readonly string[] = ['top cover', 'top panel'];
