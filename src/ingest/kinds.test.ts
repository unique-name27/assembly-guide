// What a row is matched against. The expectations are read off parts.json of the stand-in by hand
// (its 143 parts, their names, numbers, shapes and ready-built units), not taken from any count
// quoted elsewhere.
import { describe, expect, it } from 'vitest';
import { standin } from '../guide/testfiles';
import type { PartsFile } from '../schema/parts';
import { kindIndex, kindOfPart, kindsOf, plainName, seenOf } from './kinds';

const { parts } = standin();
const kinds = kindsOf(parts);
const byId = (id: string) => kinds.find((kind) => kind.id === id);
const P = 'standin-4u#0';

describe('the kinds of the stand-in', () => {
  it('are these, in the order their first part stands in parts.json', () => {
    expect(kinds.map((kind) => kind.id)).toEqual([
      'k:name|CHASSIS-TUB|g0000',
      'k:name|TOP-LID|g0001',
      'k:pn|MCP-210-41808-0B',
      'k:name|LIFT-HANDLE|g0003',
      'k:pn|MCX623106AN-CDAT',
      'k:name|RAIL-BRACKET|g0005',
      'k:name|BRACKET|g0006',
      'k:name|BRACKET|g0007',
      'k:none|g0008',
      'k:name|ORIENTATION-TAB|g0009',
      'k:name|STANDOFF-M3X8|g0010',
      'k:pn|MS-0304-ZN',
      'k:built|pn|MBD-X13DEG-QT',
      'k:in|built|pn|MBD-X13DEG-QT|name|CPU-SOCKET-LGA4677|g0013',
      'k:in|built|pn|MBD-X13DEG-QT|name|DIMM-SLOT-BLOCK|g0014',
      'k:pn|PK8071305072902',
      'k:pn|SNK-P0088AP4',
      'k:pn|M321R8GA0BB0-CQKZJ',
      'k:name|AIR-SHROUD|g0018',
      'k:name|DRIVE-CAGE|g0019',
      'k:pn|BPN-NVME5-208N',
      'k:pn|MZWLO1T9HCJR-00A07',
      'k:name|FAN-CAGE|g0022',
      'k:pn|FAN-0218L4',
      'k:name|GPU-BASEBOARD|g0024',
      'k:built|pn|900-21010-0040',
      'k:in|built|pn|900-21010-0040|name|GPU-PCB|g0025',
      'k:in|built|pn|900-21010-0040|name|GPU-SHROUD|g0026',
      'k:in|built|pn|900-21010-0040|name|GPU-IO-BRACKET|g0027',
      'k:pn|PDB-4U8G-R2',
      'k:pn|PWS-3K01A-1R',
      'k:pn|CBL-PWEX-1040',
      'k:pn|CBL-SAST-0953',
      'k:name|CABLE-FAN-HARNESS|g0032',
      'k:name|AIR-DUCT-MOUNT|g0033',
      'k:name|AIR-DUCT-VANE|g0034',
    ]);
  });

  it('every part is in exactly one kind that is not inside a ready-built piece', () => {
    const count = new Array<number>(parts.parts.length).fill(0);
    for (const kind of kinds) if (kind.inside === null) for (const part of kind.partsOf.flat()) count[part] = (count[part] ?? 0) + 1;
    expect(count.every((n) => n === 1)).toBe(true);
    parts.parts.forEach((_, index) => expect(kindOfPart(kinds, index)?.partsOf.flat()).toContain(index));
    // The pieces are written the way a guide writes them, and stand for the same parts.
    for (const kind of kinds) expect(kind.pieces.length).toBe(kind.partsOf.length);
  });

  it('the mainboard is one ready-built piece, written as its group, with the number of its board', () => {
    const board = byId('k:built|pn|MBD-X13DEG-QT');
    expect(board).toMatchObject({ level: 'built', cad: 'MAINBOARD-ASSY', pn: 'MBD-X13DEG-QT', pieces: [`${P}/mainboard#0`], inside: null, class: 'pcb' });
    // Its names: the group's ("assy" says nothing) and its board's.
    expect(board?.names).toEqual([['mainboard'], ['mainboard', 'board']]);
    // The board, two sockets and two blocks of memory slots.
    expect(board?.partsOf).toEqual([[62, 63, 64, 65, 66]]);
    expect(byId('k:in|built|pn|MBD-X13DEG-QT|name|CPU-SOCKET-LGA4677|g0013')).toMatchObject({ inside: 'k:built|pn|MBD-X13DEG-QT', pieces: [`${P}/mainboard#0/socket-0#0`, `${P}/mainboard#0/socket-1#0`] });
  });

  it('the eight GPU modules are one kind, with the number from the name of their group', () => {
    const gpu = byId('k:built|pn|900-21010-0040');
    expect(gpu).toMatchObject({ level: 'built', cad: '900-21010-0040_GPU-MODULE', pn: '900-21010-0040', names: [['gpu', 'module']] });
    expect(gpu?.pieces).toEqual([0, 1, 2, 3, 4, 5, 6, 7].map((n) => `${P}/gpu-tray#0/gpu-${n}#0`));
    expect(gpu?.inst).toEqual(['gpu-0', 'gpu-1', 'gpu-2', 'gpu-3', 'gpu-4', 'gpu-5', 'gpu-6', 'gpu-7']);
    // Each module is a board, a cover and a bracket.
    expect(gpu?.partsOf[0]).toEqual([106, 107, 108]);
    for (const name of ['GPU-PCB|g0025', 'GPU-SHROUD|g0026', 'GPU-IO-BRACKET|g0027']) expect(byId(`k:in|built|pn|900-21010-0040|name|${name}`)).toMatchObject({ inside: 'k:built|pn|900-21010-0040' });
    expect(byId('k:in|built|pn|900-21010-0040|name|GPU-PCB|g0025')?.pieces.length).toBe(8);
  });

  it('two different shapes both named BRACKET are two kinds; a mirrored pair is one', () => {
    expect(byId('k:name|BRACKET|g0006')?.pieces).toEqual([`${P}/gpu-support-left#0`, `${P}/gpu-support-right#0`]);
    expect(byId('k:name|BRACKET|g0007')?.pieces).toEqual([`${P}/nic-cradle#0`]);
    // rail-right is the mirror image of rail-left (its shape is "g0005m").
    expect(byId('k:name|RAIL-BRACKET|g0005')?.pieces).toEqual([`${P}/rail-left#0`, `${P}/rail-right#0`]);
  });

  it('a part with no name is a kind with no words, which can only be chosen by hand', () => {
    expect(byId('k:none|g0008')).toMatchObject({ cad: null, pn: null, names: [], pieces: [`${P}/unnamed-031b6c#0`] });
  });

  it('the screws that share a number are one kind, wherever they sit', () => {
    const screws = byId('k:pn|MS-0304-ZN');
    // screw-00 to screw-39, and the two inside the air-duct group.
    expect(screws?.pieces.length).toBe(40 + 2);
    expect(screws?.pieces.slice(-2)).toEqual([`${P}/air-duct#0/duct-screw-0#0`, `${P}/air-duct#0/duct-screw-1#0`]);
    expect(screws).toMatchObject({ class: 'fastener', names: [['screw', 'm3x4']], layer: 4 });
  });

  it('a group that is not a ready-built piece is never a kind; it is offered only as a sub-assembly', () => {
    const groups = kindIndex(kinds).groups;
    for (const group of ['air-duct#0', 'fan-wall#0', 'drive-bay#0', 'power#0', 'gpu-tray#0']) {
      expect(kinds.some((kind) => kind.pieces.includes(`${P}/${group}`))).toBe(false);
      expect(groups.some((each) => each.id === `g:${P}/${group}`)).toBe(true);
    }
    expect(groups.find((each) => each.group === `${P}/air-duct#0`)).toMatchObject({ cad: 'AIR-DUCT-ASSY', parts: [139, 140, 141, 142] });
    // Not the whole product, and not a group that is already a ready-built piece.
    expect(groups.some((each) => each.group === P || each.group === `${P}/mainboard#0` || each.group.includes('/gpu-3#0'))).toBe(false);
  });

  it('says what parts are, for the note a finished guide keeps', () => {
    expect(seenOf(parts, [22, 23, 141])).toEqual([{ cad: 'MS-0304-ZN_SCREW-M3X4', pn: 'MS-0304-ZN', class: 'fastener', parts: 3 }]);
    expect(plainName({ cad: 'SNK-P0088AP4_HEATSINK', pn: 'SNK-P0088AP4' })).toBe('heatsink');
    expect(plainName({ cad: 'TOP-LID', pn: null })).toBe('top lid');
  });

  it('is the same list for the same file', () => {
    expect(kindsOf(parts)).toBe(kinds);
  });
});

describe('a bundle with no blow-up data', () => {
  const bare: PartsFile = { ...parts, parts: parts.parts.map(({ explode: _explode, ...part }) => part) };
  it('has no ready-built kinds, no kind inside another, layer -1 everywhere, and nothing throws', () => {
    const plain = kindsOf(bare);
    expect(plain.some((kind) => kind.level === 'built' || kind.inside !== null)).toBe(false);
    expect(plain.every((kind) => kind.layer === -1)).toBe(true);
    const count = new Array<number>(bare.parts.length).fill(0);
    for (const kind of plain) for (const part of kind.partsOf.flat()) count[part] = (count[part] ?? 0) + 1;
    expect(count.every((n) => n === 1)).toBe(true);
    // The board is then a loose part with its own number, and its sockets are loose parts too.
    expect(plain.find((kind) => kind.id === 'k:pn|MBD-X13DEG-QT')?.pieces).toEqual([`${P}/mainboard#0/mainboard-pcb#0`]);
    expect(plain.find((kind) => kind.id === 'k:name|GPU-PCB|g0025')?.pieces.length).toBe(8);
  });
});
