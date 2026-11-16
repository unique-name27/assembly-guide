// Checks the square code for a link (against the fixed parts every such code must have), its
// drawing as one path, and the rule for when no code is drawn at all.
import { describe, expect, it } from 'vitest';
import { onThisComputerOnly, stepLink } from '../player/shareLink';
import { qrModules, qrPath, QUIET_ZONE } from './qr';

/** The 7 x 7 corner mark every code has in three of its corners. */
const FINDER = ['#######', '#.....#', '#.###.#', '#.###.#', '#.###.#', '#.....#', '#######'];
const block = (modules: boolean[][], row: number, column: number): string[] => Array.from({ length: 7 }, (_, y) => Array.from({ length: 7 }, (_unused, x) => (modules[row + y]?.[column + x] ? '#' : '.')).join(''));

describe('qrModules', () => {
  const link = 'https://example.org/guides/#/g/standin-4u?s=7';
  const modules = qrModules(link);
  const size = modules.length;

  it('gives a square of a size a code can have (21, 25, 29, ... squares)', () => {
    expect(size).toBeGreaterThanOrEqual(21);
    expect((size - 21) % 4).toBe(0);
    expect(modules.every((row) => row.length === size)).toBe(true);
    // A link of this length fits in a small code: version 3 or 4 at this error correction.
    expect(size).toBeLessThanOrEqual(33);
  });

  it('has the three corner marks, and none in the fourth corner', () => {
    expect(block(modules, 0, 0)).toEqual(FINDER);
    expect(block(modules, 0, size - 7)).toEqual(FINDER);
    expect(block(modules, size - 7, 0)).toEqual(FINDER);
    expect(block(modules, size - 7, size - 7)).not.toEqual(FINDER);
  });

  it('has the alternating timing row and column between the corner marks', () => {
    for (let at = 8; at < size - 8; at++) {
      expect(modules[6]?.[at]).toBe(at % 2 === 0);
      expect(modules[at]?.[6]).toBe(at % 2 === 0);
    }
  });

  it('gives the same code for the same text, and another for another text', () => {
    expect(qrModules(link)).toEqual(modules);
    expect(qrModules(link.replace('s=7', 's=8'))).not.toEqual(modules);
  });

  it('gives the known pattern for a known text', () => {
    // Worked out once with the installed encoder (qrcode-generator 2.0.4: size chosen by itself,
    // error correction "M", the text as bytes) and kept here, square for square. A change of the
    // encoder, of the error correction or of how the text is handed over shows up as a different
    // pattern, which a phone would read as a different link or not at all.
    const KNOWN = [
      '#######.#..#..#######',
      '#.....#.......#.....#',
      '#.###.#.#..##.#.###.#',
      '#.###.#..##.#.#.###.#',
      '#.###.#..#..#.#.###.#',
      '#.....#.##....#.....#',
      '#######.#.#.#.#######',
      '.........#.#.........',
      '#.#...##.#.##..#..#.#',
      '.....#.#.#.......#.##',
      '.#.####..##...#..##.#',
      '#....#.####.#...##.##',
      '##..#.###.....#..#.##',
      '........####.##..#.##',
      '#######.#..###.##.#.#',
      '#.....#..###.#####..#',
      '#.###.#...#####.#...#',
      '#.###.#..#.....##....',
      '#.###.#.#.....#######',
      '#.....#..##.#........',
      '#######.##....####..#',
    ];
    expect(qrModules('step 7').map((row) => row.map((dark) => (dark ? '#' : '.')).join(''))).toEqual(KNOWN);
  });

  it('grows for a longer text', () => {
    expect(qrModules(`${link}&${'x'.repeat(200)}`).length).toBeGreaterThan(size);
  });
});

describe('qrPath', () => {
  it('draws each run of dark squares in a row as one box, inside the clear margin', () => {
    const { d, size } = qrPath([
      [true, true, false],
      [false, false, true],
      [true, false, true],
    ]);
    expect(size).toBe(3 + QUIET_ZONE * 2);
    expect(d).toBe('M4 4h2v1h-2zM6 5h1v1h-1zM4 6h1v1h-1zM6 6h1v1h-1z');
  });

  it('covers exactly the dark squares of a real code', () => {
    const modules = qrModules('https://example.org/#/g/standin-4u?s=1');
    const dark = modules.flat().filter(Boolean).length;
    const covered = [...qrPath(modules).d.matchAll(/h(\d+)v1/g)].reduce((sum, match) => sum + Number(match[1]), 0);
    expect(covered).toBe(dark);
  });
});

describe('onThisComputerOnly', () => {
  it('is true for localhost, the loopback addresses and a file', () => {
    for (const hostname of ['localhost', 'LOCALHOST', '127.0.0.1', '[::1]', 'app.localhost']) expect(onThisComputerOnly({ protocol: 'http:', hostname })).toBe(true);
    expect(onThisComputerOnly({ protocol: 'file:', hostname: '' })).toBe(true);
  });

  it('is false for an address a phone can reach', () => {
    for (const hostname of ['example.org', '192.168.1.20', 'guides.example.co.uk', 'localhost.example.org']) expect(onThisComputerOnly({ protocol: 'https:', hostname })).toBe(false);
  });
});

describe('stepLink', () => {
  it('is the page address with the step after the guide name', () => {
    expect(stepLink('https://example.org/guides/?look=night#/g/standin-4u', 'standin-4u', 7)).toBe('https://example.org/guides/?look=night#/g/standin-4u?s=7');
    expect(stepLink('https://example.org/guides/#/g/standin-4u?s=3', 'standin-4u', 'done')).toBe('https://example.org/guides/#/g/standin-4u?s=done');
  });

  it('leaves out the switch that only forces the code to be drawn', () => {
    expect(stepLink('http://localhost:8841/?q=low&code=1#/g/standin-4u', 'standin-4u', 2)).toBe('http://localhost:8841/?q=low#/g/standin-4u?s=2');
  });
});
