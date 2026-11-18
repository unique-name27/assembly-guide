/**
 * THE table of spreadsheet columns: every role a column can have, the heading the template gives
 * it, the other headings it is recognised by, and one plain line of help. The parser
 * (headers.ts), the template the author downloads (templateGrids, templateCsv) and the "What we
 * found" screen all read this one table, so a column can never be in the template and unknown to
 * the parser, or the other way round.
 */
import { gridFromRows, type Grid } from './grid';

export type Role =
  // the step spreadsheet's main sheet, in the template's order
  | 'step'
  | 'section'
  | 'title'
  | 'text'
  | 'way'
  | 'pn'
  | 'name'
  | 'qty'
  | 'found'
  | 'tool'
  | 'torque'
  | 'order'
  | 'warning'
  | 'caution'
  | 'note'
  | 'check'
  | 'cableFromPart'
  | 'cableFromLabel'
  | 'cableToPart'
  | 'cableToLabel'
  // more columns
  | 'fitted'
  | 'noShape'
  | 'goesOn'
  | 'from'
  | 'torqueUnit'
  | 'torqueNote'
  | 'torqueWith'
  | 'cadName'
  // the parts list only
  | 'line'
  | 'level'
  | 'qtyTotal'
  | 'unit';

export interface ColumnDef {
  role: Role;
  /** The heading the template uses, and the words the "Used as" list shows. */
  heading: string;
  /** Other headings people use for it, as they write them. Compared after normHeading. */
  also: readonly string[];
  /** One plain line for the template's "How to fill this in" sheet and for the screen. */
  help: string;
  /** 'main': one of the template's 20 columns. 'more': recognised when present. 'bom': a parts list only. */
  on: 'main' | 'more' | 'bom';
  /** Read in a step spreadsheet. */
  steps: boolean;
  /** Read in a parts list. */
  bom: boolean;
  /** 'row': belongs to the part of its row. 'step-one': one value per step. 'step-many': every value of the step's rows is kept. */
  per: 'row' | 'step-one' | 'step-many';
}

const main = (role: Role, heading: string, per: ColumnDef['per'], also: string[], help: string, bom = false): ColumnDef => ({ role, heading, also, help, on: 'main', steps: true, bom, per });
const more = (role: Role, heading: string, per: ColumnDef['per'], also: string[], help: string, bom = false): ColumnDef => ({ role, heading, also, help, on: 'more', steps: true, bom, per });
const bomOnly = (role: Role, heading: string, also: string[], help: string): ColumnDef => ({ role, heading, also, help, on: 'bom', steps: false, bom: true, per: 'row' });

export const COLUMNS: readonly ColumnDef[] = [
  main('step', 'Step', 'step-one', ['step no', 'step number', 'step #', 'no', '#', 'seq', 'sequence', 'op', 'operation'],
    'The step number. Rows with the same number, or with this cell left empty, belong to one step. Write "fitted" for a part that is already in place when the kit arrives.'),
  main('section', 'Section', 'step-one', ['group', 'phase', 'stage', 'chapter', 'area'],
    'A heading for a group of steps, such as "Cables". Optional.'),
  main('title', 'Instruction', 'step-one', ['instructions', 'action', 'task', 'title', 'what to do', 'step description'],
    'What to do, in one short sentence. Fill it in on the first row of each step.'),
  main('text', 'Details', 'step-one', ['detail', 'how', 'method', 'more'],
    'One or two more sentences of how. Optional.'),
  main('way', 'Which way round', 'step-one', ['orientation', 'which way', 'facing'],
    'Which way round the part goes, in one sentence. Optional.'),
  main('pn', 'Part number', 'row', ['part no', 'part #', 'p/n', 'pn', 'item number', 'mpn', 'manufacturer part number', 'mfr p/n', 'sku', 'material', 'material number', 'stock code'],
    'The part number, exactly as on the paperwork. Needed unless the row has a part name.', true),
  main('name', 'Part name', 'row', ['part', 'component', 'item description', 'part description', 'material description', 'name'],
    'The name people will read, such as "Memory module". Needed unless the row has a part number.', true),
  main('qty', 'Quantity', 'row', ['qty', 'qnty', "q'ty", 'count', 'pcs', 'pieces', 'ea', 'each', 'no. off', 'amount'],
    'How many of this part the step uses, as a whole number.', true),
  main('found', 'Found in', 'row', ['where found', 'bag', 'box', 'packed in', 'kit location', 'bin'],
    'Where the part is in the kit, such as "Screw bag A". Optional.', true),
  main('tool', 'Tool', 'step-many', ['tools', 'tooling', 'driver', 'bit', 'equipment'],
    'The tool the step needs. Put a semicolon or a new line between two tools.'),
  main('torque', 'Torque', 'row', ['tightening torque', 'torque value', 'torque spec', 'tighten to'],
    'How tight, with its unit, such as "0.6 Nm". Write it on the row of the part that is tightened.'),
  main('order', 'Tightening order', 'row', ['fastening order', 'tightening sequence', 'pattern'],
    'The order to tighten in, in words. Write it on the row of the screws.'),
  main('warning', 'Warning', 'step-many', ['warnings', 'danger', 'safety', 'hazard'],
    'Something that can hurt a person or damage the product. People must confirm it before the step starts. One per line.'),
  main('caution', 'Caution', 'step-many', ['cautions', 'attention', 'important'],
    'Something to take care with. Shown before the step. One per line.'),
  main('note', 'Note', 'step-many', ['notes', 'tip', 'hint', 'remark', 'remarks'],
    'A helpful remark. One per line.'),
  main('check', 'Check', 'step-many', ['checks', 'verify', 'verification', 'inspect', 'inspection', 'done when'],
    'What to look at before going on. Shown as a tick box. One per line.'),
  main('cableFromPart', 'Cable from part', 'row', ['from part', 'from', 'connector a part', 'end a'],
    'Cable rows only: the part the first plug goes into.'),
  main('cableFromLabel', 'Cable from label', 'row', ['from label', 'from connector', 'from port', 'connector a'],
    'Cable rows only: what is printed at that connector, and where to look.'),
  main('cableToPart', 'Cable to part', 'row', ['to part', 'to', 'connector b part', 'end b'],
    'Cable rows only: the part the second plug goes into.'),
  main('cableToLabel', 'Cable to label', 'row', ['to label', 'to connector', 'to port', 'connector b'],
    'Cable rows only: what is printed at that connector, and where to look.'),

  more('fitted', 'Arrives fitted', 'row', ['pre-installed', 'preinstalled', 'already fitted', 'factory fitted'],
    'Write "yes" for a part that is already in place when the kit arrives.', true),
  more('noShape', 'Not in the 3D model', 'row', ['no shape', 'not in cad', 'consumable'],
    'Write "yes" for something the 3D model does not show, such as thermal paste. You can write what one of them is instead, such as "syringe".', true),
  more('goesOn', 'Goes on', 'step-one', ['applied to', 'at'],
    'For a step whose parts are not in the 3D model: the part the picture should look at.'),
  more('from', 'Comes in from', 'row', ['insert from', 'insertion side', 'approach'],
    'The side the part comes in from: above, below, front, rear, left or right. Leave it empty and the tool works it out.'),
  more('torqueUnit', 'Torque unit', 'row', [],
    'The unit of the Torque column, when that column holds numbers only.'),
  more('torqueNote', 'Torque note', 'row', ['torque remark', 'torque sequence'],
    'A short remark shown beside the torque.'),
  // CLOSED. (Read wherever it stands in a sheet with one Torque column, and beside the torque's columns in a sheet with more: see
  // mapColumns, which also knows "+/-", "Stage N" and "Pass N". Its headings are never written with the word "torque": such a
  // heading is a torque column that is asked about.)
  more('torqueWith', 'Goes with the torque', 'row', ['angle', 'final angle', 'angle of turn', 'degrees', 'deg', 'turn', 'turns', 'rotation', 'then', 'tolerance', 'tol', 'limit', 'limits', 'min', 'max', 'min max', 'max min', 'passes'],
    'Something that changes the torque of its row: an angle to turn further, a tolerance, a limit. The tool asks about the torque of every row that has one.'),
  more('cadName', 'Name in the CAD file', 'row', ['cad name', 'model name', 'also called'],
    'For people who know the CAD file: the exact name of the part or sub-assembly in it.', true),

  bomOnly('line', 'Item', ['item', 'line', 'pos', 'find no', 'find number', 'balloon', '#'],
    'The line number of the row in the parts list.'),
  bomOnly('level', 'Level', ['lvl', 'indent'],
    'How deep the row is in an indented parts list: 1, 2, 3.'),
  bomOnly('qtyTotal', 'Total quantity', ['ext qty', 'extended qty', 'total qty'],
    'The quantity for the whole product. Used in place of Quantity when both are there.'),
  bomOnly('unit', 'Unit', ['uom', 'u/m'],
    'What the quantity counts or measures: each, ml, m.'),
];

/**
 * Headings that are left out on purpose and listed as "Not used". A heading that contains one of
 * these as whole words is never given a role, whatever else it says ("Unit price" is not a unit).
 */
export const NOT_USED: readonly string[] = [
  'rev', 'revision', 'price', 'cost', 'supplier', 'vendor', 'lead time', 'weight', 'picture', 'image', 'drawing', 'initials', 'sign off', 'signed', 'date', 'owner',
  'make buy', 'ref des', 'manufacturer', 'currency', 'value',
];

/** In a parts list these too are not used (in a step spreadsheet "Notes" is the Note column). */
export const NOT_USED_BOM: readonly string[] = ['notes', 'note', 'remarks', 'remark', 'comment', 'comments'];

const defOf = new Map<Role, ColumnDef>(COLUMNS.map((def) => [def.role, def]));

/** The table row of a role. */
export function columnDef(role: Role): ColumnDef {
  const def = defOf.get(role);
  if (!def) throw new Error(`columns.ts has no row for the role "${role}"`);
  return def;
}

/** The roles of the template's main sheet, in its order. */
export const TEMPLATE_ROLES: readonly Role[] = COLUMNS.filter((def) => def.on === 'main').map((def) => def.role);

/** The two worked rows of the template: step 1 of the stand-in, a mainboard and its nine screws. */
export const TEMPLATE_ROWS: readonly Partial<Record<Role, string>>[] = [
  {
    step: '1',
    section: 'Mainboard',
    title: 'Lower the mainboard onto its nine posts and screw it down',
    text: 'Hold the board by its edges and lower it straight down. Each of the nine posts must show through its hole before any screw goes in.',
    way: 'The two blocks of memory slots run from front to rear, with the two processor sockets side by side between them.',
    pn: 'MBD-X13DEG-QT',
    name: 'Mainboard',
    qty: '1',
    found: 'Large flat box',
    tool: 'Anti-static wrist strap',
    warning: 'Static can damage the boards. Put on the wrist strap and clip it to bare metal on the case before you touch any board.',
    check: 'All nine posts show through their holes.',
  },
  {
    pn: 'MS-0304-ZN',
    name: 'Screw M3 x 4 mm',
    qty: '9',
    found: 'Screw bag A',
    tool: 'Phillips screwdriver, size 1, with a torque setting',
    torque: '0.6 Nm',
    order: 'Start with the middle screw. Then left, right, front and rear. Then the four corners: front left, rear right, rear left, front right.',
    caution: 'Fit all nine screws loosely first. Then tighten them in the same order.',
    check: 'All nine screws are tightened to 0.6 N·m.',
  },
];

/** One cell of a CSV file: quoted only when it has to be (RFC 4180). */
export function csvCell(text: string, delimiter = ','): string {
  return text.includes('"') || text.includes(delimiter) || /[\r\n]/.test(text) || /^\s|\s$/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** The template as CSV text: the heading row and the two worked rows. (The download adds a byte-order mark so that Excel reads it as UTF-8.) */
export function templateCsv(): string {
  const lines = [TEMPLATE_ROLES.map((role) => columnDef(role).heading), ...TEMPLATE_ROWS.map((row) => TEMPLATE_ROLES.map((role) => row[role] ?? ''))];
  return lines.map((line) => line.map((cell) => csvCell(cell)).join(',')).join('\n') + '\n';
}

/**
 * The template workbook as four plain grids, in sheet order: "Steps" (the 20 headings and the two
 * worked rows), "How to fill this in", "More columns" and "About". The page turns them into an
 * Excel file; nothing is fetched and no Office file is kept in the published site.
 */
export function templateGrids(): Grid[] {
  const steps = gridFromRows([TEMPLATE_ROLES.map((role) => columnDef(role).heading), ...TEMPLATE_ROWS.map((row) => TEMPLATE_ROLES.map((role) => row[role] ?? ''))], { sheet: 'Steps' });
  const how = gridFromRows(
    [
      ['Only Step, Instruction and a part number or a part name are needed. Leave any other column empty, or delete it.', ''],
      ['One row is one part used in a step. A step that uses three parts has three rows.', ''],
      ['The two rows on the "Steps" sheet are an example. Write over them.', ''],
      ['Column', 'What to write in it'],
      ...TEMPLATE_ROLES.map((role) => [columnDef(role).heading, columnDef(role).help]),
    ],
    { sheet: 'How to fill this in' },
  );
  const extra = gridFromRows(
    [
      ['You can add any of these columns to the "Steps" sheet. They are read when they are there.', ''],
      ['Column', 'What to write in it'],
      ...COLUMNS.filter((def) => def.on === 'more').map((def) => [def.heading, def.help]),
    ],
    { sheet: 'More columns' },
  );
  const about = gridFromRows(
    [
      ['Field', 'Value'],
      ['Title', ''],
      ['Minutes', ''],
      ['People', ''],
      ['Intro', ''],
    ],
    { sheet: 'About' },
  );
  return [steps, how, extra, about];
}
