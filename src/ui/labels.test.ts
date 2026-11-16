// Checks the plain-language text helpers and the link parser against real shapes of bundle data.
import { describe, expect, it } from 'vitest';
import { finishFor, STUDIO } from '../engine/materials';
import { DEFAULT_GUIDE, guideIdFromHash } from '../route';
import type { GeoEntry, PartEntry, PartsFile } from '../schema/parts';
import { guideTitle, megabytes, partSize, partTitle, partWhere } from './labels';

const part = (over: Partial<PartEntry> = {}): PartEntry => ({
  id: 'a#0/b#0',
  name: 'BRACKET-L',
  inst: 'bracket-left',
  pn: null,
  parent: 'a#0',
  g: 'g0002',
  m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0],
  colour: null,
  class: 'sheet',
  bbox: [
    [0, 0, 0],
    [50, 50, 50],
  ],
  mirrored: false,
  ...over,
});

describe('partTitle', () => {
  it('falls back from product name to instance name to a plain phrase', () => {
    expect(partTitle(part())).toBe('BRACKET-L');
    expect(partTitle(part({ name: null }))).toBe('bracket-left');
    expect(partTitle(part({ name: null, inst: null }))).toBe('Unnamed part');
  });
});

describe('partSize', () => {
  const geos: GeoEntry[] = [{ g: 'g0002', tris: 12, verts: 24, bbox: [[0, 0, 0], [30, 6.5, 120]] }];

  it('uses the part’s own shape, longest side first', () => {
    expect(partSize(part(), geos)).toBe('120 × 30 × 6.5 mm');
  });

  it('falls back to the placed bounds when the shape is not listed', () => {
    expect(partSize(part({ g: 'g9999' }), geos)).toBe('50 × 50 × 50 mm');
  });
});

describe('guideTitle', () => {
  const file = (groups: PartsFile['groups']) => ({ id: 'spike', groups }) as PartsFile;

  it('uses the single top assembly’s name', () => {
    expect(guideTitle(file([{ id: 'a#0', name: 'SPIKE-ASSY', inst: null, parent: null }, { id: 'a#0/t#0', name: 'TRAY', inst: 'tray', parent: 'a#0' }]))).toBe('SPIKE-ASSY');
  });

  it('uses the guide id when there is no single named top assembly', () => {
    expect(guideTitle(file([]))).toBe('spike');
    expect(guideTitle(file([{ id: 'a#0', name: null, inst: null, parent: null }]))).toBe('spike');
  });
});

describe('megabytes', () => {
  it('reads small files in KB and large ones in MB', () => {
    expect(megabytes(8080)).toBe('8 KB');
    expect(megabytes(3.5 * 1024 * 1024)).toBe('3.5 MB');
  });
});

describe('guideIdFromHash', () => {
  it('reads the guide from the link and ignores what follows it', () => {
    expect(guideIdFromHash('#/g/spike')).toBe('spike');
    expect(guideIdFromHash('#/g/standin-4u?s=7')).toBe('standin-4u');
  });

  it('opens the stand-in when the link names no guide', () => {
    expect(guideIdFromHash('')).toBe(DEFAULT_GUIDE);
    expect(guideIdFromHash('#/somewhere-else')).toBe(DEFAULT_GUIDE);
  });
});

describe('finishFor', () => {
  it('uses the class surface when the CAD file has no colour', () => {
    expect(finishFor(STUDIO, { class: 'pcb', colour: null })).toEqual(STUDIO.classes.pcb);
  });

  it('lets a grey CAD colour win while keeping the class’s metal surface', () => {
    expect(finishFor(STUDIO, { class: 'sheet', colour: '#8c9199' })).toEqual({ ...STUDIO.classes.sheet, colour: '#8c9199' });
  });

  it('draws a strongly coloured part as painted, not as tinted metal', () => {
    expect(finishFor(STUDIO, { class: 'sheet', colour: '#e6801a' })).toEqual({ colour: '#e6801a', ...STUDIO.painted });
  });
});

describe('partWhere', () => {
  // The stand-in server: 448 wide (x), 800 deep (y, front at the low end), 176 tall (z).
  const machine: Pick<PartsFile, 'bbox' | 'up' | 'front'> = {
    bbox: [
      [0, 0, 0],
      [448, 800, 176],
    ],
    up: '+Z',
    front: '-Y',
  };
  const at = (min: [number, number, number], max: [number, number, number]) => partWhere({ bbox: [min, max] }, machine);

  it('names the corner a small part is in, left and right as seen from the front', () => {
    expect(at([8, 57, 170], [14, 63, 176])).toBe('Front left, at the top'); // a lid screw
    expect(at([24, 608, 2], [98, 800, 42])).toBe('Rear left, at the bottom'); // a power supply
    expect(at([395, 492, 55], [433, 742, 160])).toBe('Rear right, at mid height'); // the last GPU
  });

  it('says so when a part is in the middle', () => {
    expect(at([200, 380, 70], [250, 420, 100])).toBe('Centre, at mid height');
    expect(at([10, 380, 70], [40, 420, 100])).toBe('Left side, at mid height');
  });

  it('does not put a long part at one end of the direction it runs along', () => {
    expect(at([4, 36, 172], [444, 788, 174])).toBe('Across the whole top'); // the lid
    expect(at([0, 24, 0], [448, 36, 176])).toBe('Across the front, full height'); // the bezel
    expect(at([0, 40, 70], [4, 700, 120])).toBe('Along the left side, at mid height'); // a rail
    expect(at([4, 36, 0], [444, 788, 172])).toBe('Spans the whole machine'); // the chassis
  });

  it('follows the front the file names', () => {
    const turned = { ...machine, front: '+Y' as const };
    // With the front at the high end of y, the same corner is now at the rear, and left and right swap.
    expect(partWhere({ bbox: [[8, 57, 170], [14, 63, 176]] }, turned)).toBe('Rear right, at the top');
  });

  it('works for a model whose up is y', () => {
    const yUp = { bbox: machine.bbox, up: '+Y' as const, front: '+Z' as const };
    // Up is +y, front is +z, so the viewer's right is +x.
    expect(partWhere({ bbox: [[400, 780, 160], [440, 800, 176]] }, yUp)).toBe('Front right, at the top');
  });
});
