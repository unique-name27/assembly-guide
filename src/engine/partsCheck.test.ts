// Checks that a damaged parts.json is caught before anything is built from it, and that the
// message names the first entry that is wrong.
import { describe, expect, it } from 'vitest';
import { isPartsFile, partsFileProblem } from './partsCheck';

const part = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  name: 'BRACKET',
  inst: null,
  pn: null,
  parent: null,
  g: 'g0000',
  m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0],
  colour: null,
  class: 'sheet',
  bbox: [
    [0, 0, 0],
    [10, 20, 30],
  ],
  mirrored: false,
  ...extra,
});

const file = (extra: Record<string, unknown> = {}) => ({
  v: 1,
  id: 'demo',
  units: 'mm',
  up: '+Z',
  front: '-Y',
  source: { file: 'demo.step', sha256: 'x', schema: null, sourceUnits: 'mm', converter: 'test' },
  bbox: [
    [0, 0, 0],
    [10, 20, 30],
  ],
  totals: { parts: 2, groups: 1, geos: 1, tris: 12, verts: 8, glbBytes: 1000 },
  geos: [
    {
      g: 'g0000',
      tris: 12,
      verts: 8,
      bbox: [
        [0, 0, 0],
        [10, 20, 30],
      ],
    },
  ],
  groups: [{ id: 'demo#0', name: 'DEMO', inst: null, parent: null }],
  parts: [part('demo#0/a#0'), part('demo#0/b#0', { colour: '#A1b2C3', class: 'fastener' })],
  ...extra,
});

describe('partsFileProblem', () => {
  it('accepts a well-formed file', () => {
    expect(partsFileProblem(file())).toBeNull();
    expect(isPartsFile(file())).toBe(true);
  });

  it('accepts a file with no parts at all', () => {
    expect(partsFileProblem(file({ parts: [], groups: [], geos: [] }))).toBeNull();
  });

  it('rejects things that are not a parts list', () => {
    for (const value of [null, undefined, 'text', 12, [], true]) {
      expect(partsFileProblem(value)).toBe('is not a parts list at all');
    }
  });

  it('says which format version it found', () => {
    expect(partsFileProblem(file({ v: 2 }))).toBe('is written in format version 2, and this viewer reads version 1');
    expect(partsFileProblem(file({ v: undefined }))).toBe('does not say which format version it is');
  });

  it('rejects an unknown front or up direction, which would otherwise break the camera', () => {
    expect(partsFileProblem(file({ front: 'sideways' }))).toContain('unknown front direction ("sideways"');
    expect(partsFileProblem(file({ front: undefined }))).toContain('unknown front direction (nothing');
    expect(partsFileProblem(file({ up: '-Z' }))).toContain('unknown up direction ("-Z"');
  });

  it('rejects other units and a missing whole-model size', () => {
    expect(partsFileProblem(file({ units: 'inch' }))).toContain('needs millimetres');
    expect(partsFileProblem(file({ bbox: [[0, 0, 0]] }))).toContain('size of the whole model');
    expect(partsFileProblem(file({ bbox: [[0, 0, 0], [1, 2, null]] }))).toContain('size of the whole model');
    expect(partsFileProblem(file({ totals: {} }))).toContain('totals.glbBytes');
  });

  it('rejects missing lists', () => {
    expect(partsFileProblem(file({ geos: undefined }))).toContain('no list of shapes');
    expect(partsFileProblem(file({ groups: {} }))).toContain('no list of sub-assemblies');
    expect(partsFileProblem(file({ parts: 'none' }))).toContain('no list of parts');
  });

  it('names the first bad part by position and id', () => {
    const bad = file({ parts: [part('demo#0/a#0'), part('demo#0/b#0', { m: [1, 2, 3] }), part('demo#0/c#0', { class: 'gizmo' })] });
    expect(partsFileProblem(bad)).toBe('has an entry the viewer cannot use: part 2 of 3 ("demo#0/b#0") has no usable position ("m" should be 12 numbers)');
  });

  it('catches each field the viewer reads on a part', () => {
    const problemWith = (extra: Record<string, unknown>) => partsFileProblem(file({ parts: [part('demo#0/a#0', extra)] }));
    expect(problemWith({ id: '' })).toContain('part 1 of 1 has no id');
    expect(problemWith({ id: 7 })).toContain('has no id');
    expect(problemWith({ name: 5 })).toContain('name that is not text');
    expect(problemWith({ inst: {} })).toContain('instance name that is not text');
    expect(problemWith({ pn: 123 })).toContain('part number that is not text');
    expect(problemWith({ g: undefined })).toContain('does not say which shape it uses');
    expect(problemWith({ m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, Number.NaN] })).toContain('no usable position');
    expect(problemWith({ m: undefined })).toContain('no usable position');
    expect(problemWith({ colour: 'red' })).toContain('colour that is not written like "#a1b2c3" ("red")');
    expect(problemWith({ colour: undefined })).toContain('colour that is not written like');
    expect(problemWith({ class: 'gizmo' })).toContain('unknown kind ("gizmo"');
    expect(problemWith({ class: undefined })).toContain('unknown kind (nothing');
    expect(problemWith({ bbox: [[0, 0], [1, 1]] })).toContain('no usable size');
  });

  it('rejects a part that is not a record, and two parts with one id', () => {
    expect(partsFileProblem(file({ parts: [null] }))).toContain('part 1 of 1 is not a part record');
    expect(partsFileProblem(file({ parts: [part('demo#0/a#0'), part('demo#0/a#0')] }))).toBe(
      'has two parts with the same id: part 2 of 2 ("demo#0/a#0") repeats an earlier one',
    );
  });

  it('names a bad shape or sub-assembly', () => {
    expect(partsFileProblem(file({ geos: [{ g: 'g0000', bbox: null }] }))).toBe('has a shape with no usable size: shape 1 of 1 ("g0000")');
    expect(partsFileProblem(file({ geos: [{ bbox: [] }] }))).toContain('shape with no name: shape 1 of 1');
    expect(partsFileProblem(file({ groups: [{ id: 'demo#0', name: 4, parent: null }] }))).toContain('sub-assembly 1 of 1 ("demo#0")');
  });

  it('keeps long values short in the message', () => {
    const problem = partsFileProblem(file({ front: 'x'.repeat(500) }));
    expect(problem?.length).toBeLessThan(200);
  });
});
