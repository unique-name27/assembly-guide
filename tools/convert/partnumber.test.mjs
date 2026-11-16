import { describe, expect, it } from 'vitest';
import { recognisePartNumber } from './partnumber.mjs';

describe('recognisePartNumber', () => {
  it('finds a leading dash-grouped number followed by "_" or a space', () => {
    expect(recognisePartNumber('900-21010-0040_GPU-TRAY')).toBe('900-21010-0040');
    expect(recognisePartNumber('900-21010-0040 GPU tray')).toBe('900-21010-0040');
    expect(recognisePartNumber('699-2G133-0200-500_BOARD')).toBe('699-2G133-0200-500');
    expect(recognisePartNumber('  320-1234_rail')).toBe('320-1234');
  });

  it('accepts a name that is nothing but the part number', () => {
    expect(recognisePartNumber('900-21010-0040')).toBe('900-21010-0040');
  });

  it('finds letter-led vendor numbers in the NUMBER_DESCRIPTION layout', () => {
    const expected = {
      'MCP-210-41808-0B_FRONT-BEZEL': 'MCP-210-41808-0B',
      'MS-0304-ZN_SCREW-M3X4': 'MS-0304-ZN',
      'MBD-X13DEG-QT_MAINBOARD-PCB': 'MBD-X13DEG-QT',
      'PK8071305072902_CPU': 'PK8071305072902',
      'SNK-P0088AP4_HEATSINK': 'SNK-P0088AP4',
      'BPN-NVME5-208N_DRIVE-BACKPLANE': 'BPN-NVME5-208N',
      'FAN-0218L4_FAN-MODULE': 'FAN-0218L4',
      'PDB-4U8G-R2_PWR-DIST-BOARD': 'PDB-4U8G-R2',
      'PWS-3K01A-1R_PSU-3000W': 'PWS-3K01A-1R',
      'CBL-PWEX-1040_CABLE-GPU-POWER': 'CBL-PWEX-1040',
      'CBL-SAST-0953_CABLE-BACKPLANE-DATA': 'CBL-SAST-0953',
      'MCX623106AN-CDAT_NIC-CARD': 'MCX623106AN-CDAT',
      'M321R8GA0BB0-CQKZJ_DIMM-64GB': 'M321R8GA0BB0-CQKZJ',
      'MZWLO1T9HCJR-00A07_NVME-DRIVE': 'MZWLO1T9HCJR-00A07',
    };
    for (const [name, pn] of Object.entries(expected)) expect([name, recognisePartNumber(name)]).toEqual([name, pn]);
  });

  it('does not take a letter-led name for a number unless a description follows "_"', () => {
    expect(recognisePartNumber('MS-0304-ZN')).toBeNull();
    expect(recognisePartNumber('PWS-3K01A-1R rear')).toBeNull();
    expect(recognisePartNumber('FAN-0218L4_2')).toBeNull();
  });

  it('does not take sizes, ratings, counters or plain words before "_" for a number', () => {
    for (const name of [
      'SCREW-M3X8_ZINC',
      'BOLT-M3X8_ZINC',
      'PSU-3000W_REAR',
      'FAN-80MM_REAR',
      'GPU-TRAY-01_LEFT',
      'DDR5-DIMM_A1',
      'DIMM-64GB_SLOT',
      'RJ45_PORT',
      '80MM_FAN',
      'M3X8_SCREW',
      'CPU-SOCKET-LGA4677_LEFT',
      'ORIENTATION-TAB_ORANGE',
    ]) {
      expect([name, recognisePartNumber(name)]).toEqual([name, null]);
    }
  });

  it('ignores ordinary names that merely contain dashes or digits', () => {
    expect(recognisePartNumber('BRACKET-L')).toBeNull();
    expect(recognisePartNumber('SCREW-M3 x8')).toBeNull();
    expect(recognisePartNumber('GPU-TRAY-01 left')).toBeNull();
    expect(recognisePartNumber('4U-CHASSIS lid')).toBeNull();
    expect(recognisePartNumber('PCB-2024-REV1 main')).toBeNull();
  });

  it('ignores numbers that are not at the start or not dash-grouped', () => {
    expect(recognisePartNumber('GPU_900-21010-0040')).toBeNull();
    expect(recognisePartNumber('12345678_COVER')).toBeNull();
    expect(recognisePartNumber('900-21010-0040.rev2')).toBeNull();
  });

  it('returns null when there is no name', () => {
    expect(recognisePartNumber(null)).toBeNull();
    expect(recognisePartNumber('')).toBeNull();
  });
});
