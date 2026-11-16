// Checks the lists the page shows: what a step needs, the kit list, and where a part goes.
import { describe, expect, it } from 'vitest';
import { compileGuide } from './compile';
import { standin } from './testfiles';
import { kitGuide, kitParts } from './testkit';
import { kitRows, trayRows, whereOf } from './tray';

describe('trayRows', () => {
  const plan = compileGuide(kitGuide(), kitParts());

  it('lists what a step uses, in the order written, with the real counts', () => {
    expect(trayRows(plan, 0)).toEqual([
      { binding: 'board', name: 'Board', pn: null, qty: 1, unit: null, found: null, numbered: false, order: null, cable: null },
      { binding: 'board-screws', name: 'Screw', pn: null, qty: 3, unit: null, found: 'Bag A', numbered: true, order: 'Right, then left, then the rear.', cable: null },
    ]);
  });

  it('shows something with no shape, with its unit', () => {
    expect(trayRows(plan, 2)).toEqual([{ binding: 'paste', name: 'Paste', pn: null, qty: 1, unit: 'tube', found: null, numbered: false, order: null, cable: null }]);
  });

  it('names both connectors of a cable: the plain name of each part and what is printed there', () => {
    expect(trayRows(plan, 3).map((row) => row.cable)).toEqual([
      { fromName: 'Board', fromLabel: 'J1', toName: 'Case', toLabel: 'rear socket' },
      { fromName: 'Board', fromLabel: 'J2', toName: 'Chip', toLabel: 'top' },
    ]);
  });

  it('is empty for a step that is not there', () => {
    expect(trayRows(plan, 6)).toEqual([]);
    expect(trayRows(plan, -1)).toEqual([]);
  });

  it('gives every cable step of the stand-in two named connectors', () => {
    const files = standin();
    const real = compileGuide(files.guide, files.parts);
    const cables = real.steps.flatMap((step) => trayRows(real, step.index)).filter((row) => row.cable);
    expect(cables).toHaveLength(6);
    for (const row of cables) {
      expect(row.cable?.fromName.length).toBeGreaterThan(0);
      expect(row.cable?.fromLabel.length).toBeGreaterThan(0);
      expect(row.cable?.toName.length).toBeGreaterThan(0);
      expect(row.cable?.toLabel.length).toBeGreaterThan(0);
    }
  });
});

describe('kitRows', () => {
  it('lists every name once, with where it is fitted', () => {
    const plan = compileGuide(kitGuide(), kitParts());
    expect(kitRows(plan).map((row) => `${row.binding} x${row.qty} ${row.step}`)).toEqual([
      'case x1 -1',
      'feet x2 -1',
      'board x1 0',
      'board-screws x3 0',
      'chip x1 1',
      'paste x1 null',
      'data-cable x1 3',
      'loose-cable x1 null',
      'drive x1 4',
      'psu x1 4',
      'lid x1 5',
      'label x1 5',
    ]);
    expect(kitRows(plan).find((row) => row.binding === 'chip')?.samePn).toBe(1);
    expect(kitRows(plan).find((row) => row.binding === 'lid')?.samePn).toBe(0);
  });

  it('adds up the rows that share a part number: the stand-in holds 40 of one screw in four rows', () => {
    const files = standin();
    const rows = kitRows(compileGuide(files.guide, files.parts));
    expect(rows).toHaveLength(37);
    const screws = rows.filter((row) => row.pn === 'MS-0304-ZN');
    expect(screws.map((row) => row.qty)).toEqual([6, 9, 9, 16]);
    expect(screws.every((row) => row.samePn === 40)).toBe(true);
    // Twelve fewer parts arrive fitted than in the first design: the drives and the power supplies are steps now.
    expect(rows.filter((row) => row.step === -1)).toHaveLength(18);
    expect(rows.find((row) => row.binding === 'drives')?.step).toBe(12);
    expect(rows.find((row) => row.binding === 'power-supplies')?.step).toBe(13);
  });
});

describe('whereOf', () => {
  const parts = kitParts();
  const plan = compileGuide(kitGuide(), parts);
  const index = (id: string) => parts.parts.findIndex((part) => part.id === id);

  it('says whether a part is there from the start or which step fits it', () => {
    expect(whereOf(plan, index('kit#0/case#0'))).toEqual({ kind: 'start', step: -1, binding: 'case' });
    expect(whereOf(plan, index('kit#0/board#0/socket#0'))).toEqual({ kind: 'step', step: 0, binding: 'board' });
    expect(whereOf(plan, index('kit#0/lid#0'))).toEqual({ kind: 'step', step: 5, binding: 'lid' });
  });

  it('treats a part no name stands for as there from the start', () => {
    const guide = kitGuide();
    delete guide.bindings.feet;
    guide.base = ['case'];
    expect(whereOf(compileGuide(guide, parts), index('kit#0/foot-0#0'))).toEqual({ kind: 'start', step: -1, binding: null });
  });
});
