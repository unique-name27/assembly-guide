// Part numbers: one recogniser (the converter's own), the key spellings share, and "nearly the same".
import { describe, expect, it } from 'vitest';
import { recognisePartNumber as converters } from '../../tools/convert/partnumber.mjs';
import { lookAlikeAt, pnKey, pnNear, recognisePartNumber } from './partNumber';

describe('recognisePartNumber', () => {
  it("is the converter's own function, not a copy", () => {
    expect(recognisePartNumber).toBe(converters);
  });

  it.each([
    ['900-21010-0040_GPU-MODULE', '900-21010-0040'],
    ['PWS-3K01A-1R_PSU-3000W', 'PWS-3K01A-1R'],
    ['PK8071305072902_CPU', 'PK8071305072902'],
    ['MS-0304-ZN_SCREW-M3X4', 'MS-0304-ZN'],
    // A code inside a CAD-style name is not a part number.
    ['CPU-SOCKET-LGA4677', null],
    ['STANDOFF-M3X8', null],
    ['SCREW-M3X8_ZINC', null],
    ['MAINBOARD-ASSY', null],
    ['', null],
  ])('%s gives %s', (name, expected) => {
    expect(recognisePartNumber(name)).toBe(expected);
  });
});

describe('pnKey', () => {
  it.each(['MS-0304-ZN', 'ms 0304 zn', 'MS0304ZN', 'P/N: MS0304ZN', 'PN MS-0304-ZN', 'Part No. MS-0304-ZN', 'Part # ms-0304-zn', 'SKU: MS.0304.ZN', '  MPN:MS_0304_ZN  '])('"%s" has the key MS0304ZN', (text) => {
    expect(pnKey(text)).toBe('MS0304ZN');
  });

  it.each([
    ['MS-0304-ZN REV B', 'MS0304ZN'],
    ['MS-0304-ZN-REV-B', 'MS0304ZN'],
    ['MS-0304-ZN (Rev B)', 'MS0304ZN'],
    ['MS-0304-ZN Rev. 02', 'MS0304ZN'],
  ])('a revision that says so comes off: %s', (text, key) => {
    expect(pnKey(text)).toBe(key);
  });

  it.each([
    ['PDB-4U8G-R2', 'PDB4U8GR2'],
    ['PWS-3K01A-1R', 'PWS3K01A1R'],
    ['BPN-NVME5-208N', 'BPNNVME5208N'],
    // "PN" and "REV" inside a number are part of it.
    ['PNEU-1234-A', 'PNEU1234A'],
    ['PREV-B', 'PREVB'],
  ])('a bare ending is never stripped: %s', (text, key) => {
    expect(pnKey(text)).toBe(key);
  });
});

describe('pnNear', () => {
  it.each([
    ['M321R8GA0BB0CQKZI', 'M321R8GA0BB0CQKZJ', 'one-off'], // one character changed
    ['MS0306ZN', 'MS0304ZN', 'one-off'],
    ['MS0340ZN', 'MS0304ZN', 'one-off'], // two neighbours swapped
    ['MS034ZN', 'MS0304ZN', 'one-off'], // one dropped
    ['MS03004ZN', 'MS0304ZN', 'one-off'], // one added in the middle
    ['MCP21O418080B', 'MCP210418080B', 'look-alike'], // a letter O for a zero
    ['MSO3O4ZN', 'MS0304ZN', 'look-alike'], // two of them: still only look-alikes
    ['FAN0218L4', 'FAN021814', 'look-alike'], // L for 1
    ['MCP210418080', 'MCP210418080B', 'ending'],
    ['MCP210418080B01', 'MCP210418080B', 'ending'],
    ['CBLPWEX1040X', 'CBLPWEX1040', 'ending'],
  ] as const)('%s against %s is %s', (a, b, how) => {
    expect(pnNear(a, b)).toBe(how);
    expect(pnNear(b, a)).toBe(how);
  });

  it.each([
    ['MS0304ZN', 'MS0304ZN'], // equal is not near
    ['CBLPWEX1136', 'CBLPWEX1040'], // three places apart
    ['MS0408ZN', 'MS0304ZN'], // two places apart
    ['AB12', 'AB13'], // under 6 characters
    ['AB123', 'AB124'],
    ['MCP210418080B0123', 'MCP210418080B'], // four characters longer
  ])('%s against %s is not near', (a, b) => {
    expect(pnNear(a, b)).toBeNull();
    expect(pnNear(b, a)).toBeNull();
  });

  it('says which character differs, for the sentence', () => {
    expect(lookAlikeAt('MCP21O418080B', 'MCP210418080B')).toEqual({ row: 'O', model: '0' });
    expect(lookAlikeAt('ABC', 'ABCD')).toBeNull();
  });
});
