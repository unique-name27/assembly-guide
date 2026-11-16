/**
 * Test only: a small made-up bundle ("kit": a case, a board that comes ready built, three screws,
 * a chip, a drive that slides in from the front, a power unit from the rear, two cables, a lid
 * and a label) with a six-step guide that has no problem at all, and withFault(), which breaks
 * that guide in one named way. Also repeatBundle(), which copies a bundle side by side to make a
 * big one.
 */
import type { GuideFile } from '../schema/guide';
import type { Box3, ExplodeEntry, PartClass, PartEntry, PartsFile, Vec3 } from '../schema/parts';

const part = (id: string, cls: PartClass, bbox: Box3, explode?: Partial<ExplodeEntry> & { axis: Vec3; layer: number; dist: number }, pn: string | null = null): PartEntry => ({
  id,
  name: id.slice(id.lastIndexOf('/') + 1),
  inst: null,
  pn,
  parent: id.includes('/') ? id.slice(0, id.lastIndexOf('/')) : null,
  g: 'g0000',
  m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0],
  colour: null,
  class: cls,
  bbox,
  mirrored: false,
  ...(explode ? { explode: { unit: null, source: 'auto', ...explode } } : {}),
});

const UP: Vec3 = [0, 0, 1];

/** The made-up bundle: 14 parts, up is +Z, the front is the -Y side. */
export function kitParts(): PartsFile {
  const parts: PartEntry[] = [
    part('kit#0/case#0', 'sheet', [[0, 0, 0], [200, 300, 100]], { axis: UP, layer: 0, dist: 0 }),
    part('kit#0/board#0/pcb#0', 'pcb', [[20, 100, 10], [180, 200, 14]], { axis: UP, layer: 3, dist: 150, unit: 'kit#0/board#0' }),
    part('kit#0/board#0/socket#0', 'pcb', [[80, 130, 14], [120, 170, 18]], { axis: UP, layer: 3, dist: 150, unit: 'kit#0/board#0' }),
    part('kit#0/screw-0#0', 'fastener', [[30, 110, 12], [36, 116, 18]], { axis: UP, layer: 2, dist: 170, host: 'kit#0/board#0/pcb#0' }),
    part('kit#0/screw-1#0', 'fastener', [[164, 110, 12], [170, 116, 18]], { axis: UP, layer: 2, dist: 170, host: 'kit#0/board#0/pcb#0' }),
    part('kit#0/screw-2#0', 'fastener', [[97, 184, 12], [103, 190, 18]], { axis: UP, layer: 2, dist: 170, host: 'kit#0/board#0/pcb#0' }),
    part('kit#0/chip#0', 'module', [[85, 135, 18], [115, 165, 22]], { axis: UP, layer: 2, dist: 160 }, 'CHIP-1'),
    part('kit#0/drive#0', 'module', [[60, 0, 20], [140, 90, 60]], { axis: [0, -1, 0], layer: 1, dist: 200 }),
    // No blow-up data: the guide has to say which way it comes in.
    part('kit#0/psu#0', 'module', [[60, 210, 20], [140, 300, 60]]),
    part('kit#0/cable#0', 'cable', [[150, 90, 14], [160, 210, 20]], { axis: UP, layer: 2, dist: 150 }),
    part('kit#0/lid#0', 'sheet', [[0, 0, 100], [200, 300, 102]], { axis: UP, layer: 1, dist: 300 }),
    part('kit#0/label#0', 'other', [[90, 140, 102], [110, 160, 102.2]], { axis: UP, layer: 1, dist: 310 }),
    part('kit#0/foot-0#0', 'plastic', [[0, 0, -5], [20, 20, 0]]),
    part('kit#0/foot-1#0', 'plastic', [[180, 280, -5], [200, 300, 0]]),
  ];
  return {
    v: 1,
    id: 'kit',
    units: 'mm',
    up: '+Z',
    front: '-Y',
    source: { file: 'kit.step', sha256: 'kit-sha', schema: null, sourceUnits: 'mm', converter: 'testkit' },
    bbox: [[0, 0, -5], [200, 300, 102.2]],
    totals: { parts: parts.length, groups: 2, geos: 1, tris: 0, verts: 0, glbBytes: 0 },
    geos: [{ g: 'g0000', tris: 12, verts: 8, bbox: [[0, 0, 0], [1, 1, 1]] }],
    groups: [
      { id: 'kit#0', name: 'kit', inst: null, parent: null },
      { id: 'kit#0/board#0', name: 'board', inst: null, parent: 'kit#0' },
    ],
    parts,
  };
}

/** The guide for the made-up bundle. checkGuide() finds nothing to say about it. */
export function kitGuide(): GuideFile {
  return {
    v: 1,
    id: 'kit',
    title: 'Test kit',
    builtFor: { sha256: 'kit-sha', parts: 14 },
    meta: { minutes: 5, people: 1, tools: { driver: { name: 'Screwdriver' } } },
    callouts: {
      static: { level: 'warning', text: 'Put on the wrist strap.' },
      pins: { level: 'warning', text: 'Do not touch the pins.' },
      loose: { level: 'caution', text: 'Fit all three loosely first.' },
      skip: { level: 'note', text: 'Skip this if there is a pad.' },
    },
    bindings: {
      case: { name: 'Case', pieces: ['kit#0/case#0'] },
      feet: { name: 'Foot', pieces: ['kit#0/foot-0#0', 'kit#0/foot-1#0'] },
      // A group id: one ready-built piece of two parts.
      board: { name: 'Board', pieces: ['kit#0/board#0'] },
      'board-screws': { name: 'Screw', found: 'Bag A', pieces: ['kit#0/screw-1#0', 'kit#0/screw-0#0', 'kit#0/screw-2#0'] },
      chip: { name: 'Chip', pn: 'CHIP-1', pieces: ['kit#0/chip#0'] },
      paste: { name: 'Paste', noShape: { qty: 1, unit: 'tube' } },
      'data-cable': { name: 'Data cable', pieces: ['kit#0/cable#0'] },
      'loose-cable': { name: 'Loose cable', noShape: { qty: 1 } },
      drive: { name: 'Drive', pieces: ['kit#0/drive#0'] },
      psu: { name: 'Power unit', pieces: ['kit#0/psu#0'] },
      lid: { name: 'Lid', pieces: ['kit#0/lid#0'] },
      label: { name: 'Label', pieces: ['kit#0/label#0'] },
    },
    base: ['case', 'feet'],
    unlisted: 'fitted',
    steps: [
      {
        id: 'fit-board',
        section: 'Board',
        title: 'Fit the board and screw it down',
        before: ['static', 'loose'],
        tools: ['driver'],
        torque: [{ value: 0.6, unit: 'Nm', on: 'board-screws' }],
        items: [
          { use: 'board', qty: 1 },
          { use: 'board-screws', qty: 3, numbered: true, order: 'Right, then left, then the rear.' },
        ],
        checks: ['The board does not rock.'],
      },
      { id: 'fit-chip', title: 'Seat the chip', before: ['pins'], items: [{ use: 'chip', qty: 1 }] },
      { id: 'paste', title: 'Put paste on the chip', before: ['skip'], items: [{ use: 'paste', qty: 1 }], at: ['chip'] },
      {
        id: 'cables',
        section: 'Cables',
        title: 'Connect both cables',
        items: [
          { use: 'data-cable', cable: { from: { on: 'board', label: 'J1' }, to: { on: 'case', label: 'rear socket' }, route: [[155, 100, 16], [155, 205, 16]] } },
          { use: 'loose-cable', cable: { from: { on: 'board', label: 'J2' }, to: { on: 'chip', label: 'top' }, route: [[100, 150, 16], [130, 150, 16], [130, 150, 24], [100, 150, 24]], radius: 2 } },
        ],
      },
      {
        id: 'slide-in',
        title: 'Slide in the drive and the power unit',
        items: [{ use: 'drive' }, { use: 'psu', move: { from: 'rear' } }],
      },
      { id: 'close', section: 'Close up', title: 'Close the lid and stick on the label', items: [{ use: 'lid' }, { use: 'label', move: { how: 'appear' } }] },
    ],
  };
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Loose = any;

/** Each fault: the one change that makes the good guide (or the bundle) wrong in that way. */
const FAULTS: Record<string, (guide: Loose, parts: PartsFile) => void> = {
  GUIDE_SHAPE: (guide) => delete guide.steps,
  GUIDE_VERSION: (guide) => (guide.v = 2),
  GUIDE_WRONG_MODEL: (guide) => (guide.id = 'rack-9'),
  FIELD_UNKNOWN: (guide) => (guide.steps[1].torqe = []),
  FIELD_TYPE: (guide) => (guide.steps[1].checks = 'The chip sits flat.'),
  STEP_ID_BAD: (guide) => (guide.steps[4].id = '7'),
  STEP_ID_REPEATED: (guide) => (guide.steps[4].id = 'fit-chip'),
  KEY_UNKNOWN: (guide) => (guide.steps[1].items[0].use = 'chpi'),
  KEY_UNKNOWN_CALLOUT: (guide) => guide.steps[1].before.push('pnis'),
  KEY_UNKNOWN_TOOL: (guide) => guide.steps[0].tools.push('drievr'),
  BINDING_ID_UNKNOWN: (guide) => (guide.bindings.lid.pieces = ['kit#0/lidd#0']),
  BINDING_SHAPE: (guide) => (guide.bindings.paste.pieces = ['kit#0/chip#0']),
  PART_TWICE: (guide) => (guide.bindings.chips = { name: 'Chip again', pieces: ['kit#0/chip#0'] }),
  FITTED_TWICE: (guide) => guide.steps[5].items.push({ use: 'chip' }),
  FITTED_TWICE_BASE: (guide) => guide.base.push('chip'),
  QTY_MISMATCH: (guide) => (guide.steps[0].items[1].qty = 4),
  STEP_NOTHING_TO_SHOW: (guide) => delete guide.steps[2].at,
  AT_NOT_FITTED: (guide) => (guide.steps[2].at = ['lid']),
  CABLE_ENDS: (guide) => delete guide.steps[3].items[0].cable.to.label,
  CABLE_END_NOT_FITTED: (guide) => (guide.steps[3].items[0].cable.to.on = 'lid'),
  CABLE_NOT_ONE: (guide) => {
    delete guide.bindings.label;
    guide.steps[5].items.pop();
    guide.bindings['data-cable'].pieces.push('kit#0/label#0');
  },
  MOVE_ON_CABLE: (guide) => (guide.steps[3].items[0].move = { from: 'above' }),
  CALLOUT_EMPTY: (guide) => (guide.callouts.static.text = '  '),
  PARTS_UNNAMED: (guide) => {
    delete guide.bindings.feet;
    guide.base = ['case'];
    delete guide.unlisted;
  },
  NEVER_FITTED: (guide) => (guide.base = ['case']),
  NOT_USED: (guide) => (guide.bindings['spare-cable'] = { name: 'Spare cable', noShape: { qty: 1 } }),
  BUILT_FOR_OTHER: (guide) => (guide.builtFor.sha256 = 'an-older-conversion'),
  PIECE_SPLITS_UNIT: (guide) => (guide.bindings.board.pieces = ['kit#0/board#0/pcb#0']),
  FASTENER_BEFORE_HOST: (guide) => guide.steps[0].items.reverse(),
  CABLE_NO_ROUTE: (guide) => {
    delete guide.steps[3].items[1].cable.route;
    guide.steps[3].items[1].cable.from.at = [100, 150, 16];
    guide.steps[3].items[1].cable.to.at = [100, 150, 22];
  },
  CABLE_END_ROUGH: (guide) => {
    delete guide.steps[3].items[1].cable.route;
    guide.steps[3].items[1].cable.from.at = [100, 150, 16];
  },
  CABLE_END_FAR: (guide) => (guide.steps[3].items[0].cable.route[0] = [155, 100, 156]),
  NUMBERED_NO_ORDER: (guide) => delete guide.steps[0].items[1].order,
  TORQUE_NO_TOOL: (guide) => delete guide.steps[0].tools,
  PN_DIFFERS: (guide) => (guide.bindings.chip.pn = 'CHIP-2'),
  MOVE_NO_DIRECTION: (guide) => delete guide.steps[4].items[1].move,
};

export const FAULT_NAMES = Object.keys(FAULTS);

/** The made-up bundle and its guide, broken in one named way (see FAULT_NAMES). */
export function withFault(name: string): { guide: unknown; parts: PartsFile } {
  const fault = FAULTS[name];
  if (!fault) throw new Error(`there is no fault called "${name}"`);
  const guide = kitGuide();
  const parts = kitParts();
  fault(guide, parts);
  return { guide, parts };
}

/**
 * A bundle copied `copies` times, side by side on the floor, as one big bundle. Copy 0 keeps its
 * ids, so a guide written for the bundle still finds its parts in the big one; the parts of the
 * other copies get "#k" in their top-level id.
 */
export function repeatBundle(file: PartsFile, copies: number, columns = 5): PartsFile {
  const rename = <T extends string | null | undefined>(id: T, k: number): T => (typeof id === 'string' ? (id.replace(/^([^/]*)#0(?=\/|$)/, `$1#${k}`) as T) : id);
  const up = 'XYZ'.indexOf(file.up[1] ?? 'Z');
  const [across = 0, along = 1] = [0, 1, 2].filter((axis) => axis !== up);
  const pitch = [0, 1, 2].map((axis) => ((file.bbox[1][axis] ?? 0) - (file.bbox[0][axis] ?? 0)) * 2);
  const parts: PartEntry[] = [];
  const groups: PartsFile['groups'] = [];
  const box: Box3 = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (let k = 0; k < copies; k++) {
    const shift: Vec3 = [0, 0, 0];
    shift[across] = (k % columns) * (pitch[across] ?? 0);
    shift[along] = Math.floor(k / columns) * (pitch[along] ?? 0);
    for (const group of file.groups) groups.push({ ...group, id: rename(group.id, k), parent: rename(group.parent, k) });
    for (const each of file.parts) {
      const m = [...each.m] as PartEntry['m'];
      for (let axis = 0; axis < 3; axis++) m[axis * 4 + 3] = (m[axis * 4 + 3] ?? 0) + (shift[axis] ?? 0);
      const bbox: Box3 = [
        [each.bbox[0][0] + shift[0], each.bbox[0][1] + shift[1], each.bbox[0][2] + shift[2]],
        [each.bbox[1][0] + shift[0], each.bbox[1][1] + shift[1], each.bbox[1][2] + shift[2]],
      ];
      for (let axis = 0; axis < 3; axis++) {
        box[0][axis] = Math.min(box[0][axis] ?? 0, bbox[0][axis] ?? 0);
        box[1][axis] = Math.max(box[1][axis] ?? 0, bbox[1][axis] ?? 0);
      }
      const explode = each.explode ? { ...each.explode, unit: rename(each.explode.unit, k), ...('host' in each.explode ? { host: rename(each.explode.host, k) } : {}) } : undefined;
      parts.push({ ...each, id: rename(each.id, k), parent: rename(each.parent, k), m, bbox, ...(explode ? { explode } : {}) });
    }
  }
  return { ...file, bbox: box, totals: { ...file.totals, parts: parts.length, groups: groups.length }, groups, parts };
}
