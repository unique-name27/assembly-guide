import { describe, expect, it } from 'vitest';
import { classByName, classify } from './classify.mjs';

const byName = (name) => classify({ name, inst: null, diagonal: 100 });

describe('classify by name', () => {
  it.each([
    ['SCREW_M3X8', 'fastener'],
    ['Hex Nut M4', 'fastener'],
    ['standoffs', 'fastener'],
    ['thumbscrew-left', 'fastener'],
    ['PWR CABLE 12VHPWR', 'cable'],
    ['fan harness', 'cable'],
    ['CBL-PWEX-1040', 'cable'],
    ['cbl_sata_02', 'cable'],
    ['MOTHERBOARD', 'pcb'],
    ['DIMM 64GB', 'pcb'],
    ['riser-card', 'pcb'],
    ['GPU0', 'module'],
    ['PSU-1600W', 'module'],
    ['power_supply_2', 'module'],
    ['FAN80', 'module'],
    ['cpu heatsink', 'module'],
    ['CHASSIS-4U', 'sheet'],
    ['top lid', 'sheet'],
    ['BRACKET-L', 'sheet'],
    ['BASE-PLATE', 'sheet'],
    ['air shroud', 'plastic'],
    ['pull tab', 'plastic'],
  ])('%s -> %s', (name, expected) => {
    expect(byName(name)).toBe(expected);
  });

  it('uses the first matching rule in the documented order', () => {
    expect(byName('GPU bracket screw')).toBe('fastener');
    expect(byName('fan cable')).toBe('cable');
    expect(byName('GPU bracket')).toBe('module');
    expect(byName('riser card bracket')).toBe('pcb');
  });

  it('classes a cage as sheet metal, not as the thing it holds', () => {
    expect(byName('DRIVE-CAGE')).toBe('sheet');
    expect(byName('FAN-CAGE')).toBe('sheet');
    expect(byName('card cage')).toBe('sheet');
    expect(byName('PSU cage screw')).toBe('fastener');
  });

  it('classes the stand-in server names as authored', () => {
    const expected = {
      'MS-0304-ZN_SCREW-M3X4': 'fastener',
      'STANDOFF-M3X8': 'fastener',
      'CBL-PWEX-1040_CABLE-GPU-POWER': 'cable',
      'CBL-SAST-0953_CABLE-BACKPLANE-DATA': 'cable',
      'CABLE-FAN-HARNESS': 'cable',
      'MBD-X13DEG-QT_MAINBOARD-PCB': 'pcb',
      'BPN-NVME5-208N_DRIVE-BACKPLANE': 'pcb',
      'GPU-BASEBOARD': 'pcb',
      'GPU-PCB': 'pcb',
      'M321R8GA0BB0-CQKZJ_DIMM-64GB': 'pcb',
      'PWS-3K01A-1R_PSU-3000W': 'module',
      'FAN-0218L4_FAN-MODULE': 'module',
      'MZWLO1T9HCJR-00A07_NVME-DRIVE': 'module',
      'GPU-SHROUD': 'module',
      'GPU-IO-BRACKET': 'module',
      'SNK-P0088AP4_HEATSINK': 'module',
      'CHASSIS-TUB': 'sheet',
      'TOP-LID': 'sheet',
      'RAIL-BRACKET': 'sheet',
      'AIR-SHROUD': 'plastic',
      'ORIENTATION-TAB': 'plastic',
    };
    for (const [name, cls] of Object.entries(expected)) expect([name, byName(name)]).toEqual([name, cls]);
  });

  it('does not match keywords buried inside other words', () => {
    expect(classByName('Solid1')).toBeNull();
    expect(classByName('donut')).toBeNull();
    expect(classByName('table')).toBeNull();
    expect(classByName('driver')).toBeNull();
    expect(classByName('wireframe')).toBeNull();
  });

  it('falls back to the instance name when the product name says nothing', () => {
    expect(classify({ name: 'Part17', inst: 'rear fan 2', diagonal: 100 })).toBe('module');
    expect(classify({ name: null, inst: 'lid', diagonal: 100 })).toBe('sheet');
  });
});

describe('classify by shape', () => {
  it('treats a small part whose name says nothing as a fastener only when its shape is used at least 4 times', () => {
    expect(classify({ name: null, inst: null, diagonal: 9.8, uses: 4 })).toBe('fastener');
    expect(classify({ name: 'Part17', inst: null, diagonal: 14.99, uses: 40 })).toBe('fastener');
    expect(classify({ name: 'Part17', inst: null, diagonal: 15, uses: 40 })).toBe('other');
    expect(classify({ name: null, inst: null, diagonal: 400, uses: 40 })).toBe('other');
  });

  it('does not call a one-off small part a fastener on size alone', () => {
    // An unnamed 8 mm cube (13.9 mm corner to corner) placed once: a foot or a spacer, not a screw.
    const diagonal = Math.hypot(8, 8, 8);
    expect(classify({ name: null, inst: null, diagonal, uses: 1 })).toBe('other');
    expect(classify({ name: null, inst: null, diagonal })).toBe('other');
    expect(classify({ name: null, inst: null, diagonal, uses: 3 })).toBe('other');
    expect(classify({ name: null, inst: null, diagonal, uses: 4 })).toBe('fastener');
  });

  it('lets a name beat the size rule', () => {
    expect(classify({ name: 'label', inst: null, diagonal: 5 })).toBe('plastic');
  });
});
