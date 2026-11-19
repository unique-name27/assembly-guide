// Checks the finished-build summary: the torque of every step in order, and the steps whose tick boxes are not all ticked.
import { describe, expect, it } from 'vitest';
import type { GuideFile } from '../schema/guide';
import { compileGuide } from './compile';
import { hasChecks, openChecks, torqueRows } from './summary';
import { standin } from './testfiles';
import { kitGuide, kitParts } from './testkit';

describe('torqueRows', () => {
  it('gives one row per torque, with the step, what is tightened and how many, the torque in words and the note', () => {
    const plan = compileGuide(kitGuide(), kitParts());
    expect(torqueRows(plan)).toEqual([{ n: 1, title: 'Fit the board and screw it down', name: 'Screw', qty: 3, what: 'Screw, 3', main: '0.6 N·m', other: '5.3 lbf·in', spoken: '0.6 newton metres', note: null }]);
  });

  it('keeps step order, and the order within a step, and copes with a torque that names nothing', () => {
    const guide: GuideFile = kitGuide();
    guide.steps[1]!.torque = [{ value: 4, unit: 'in-lb', note: '  Hand tight.  ' }];
    guide.steps[0]!.torque = [{ value: 0.6, unit: 'Nm', on: 'board-screws' }, { value: 2, unit: 'kgf-cm', on: 'board' }];
    const rows = torqueRows(compileGuide(guide, kitParts()));
    expect(rows.map((row) => [row.n, row.what, row.main, row.note])).toEqual([
      [1, 'Screw, 3', '0.6 N·m', null],
      [1, 'Board, 1', '2 kgf·cm', null],
      [2, null, '4 lbf·in', 'Hand tight.'],
    ]);
    expect(rows[2]).toMatchObject({ title: 'Seat the chip', name: null, qty: null, other: '0.45 N·m' });
  });

  it('lists every torque of the stand-in, in step order', () => {
    const { guide, parts } = standin();
    const rows = torqueRows(compileGuide(guide, parts));
    const written = guide.steps.flatMap((step, index) => (step.torque ?? []).map(() => index + 1));
    expect(rows.map((row) => row.n)).toEqual(written);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row.what).toMatch(/, \d+$/);
  });

  it('is empty for a guide with no torque', () => {
    const guide = kitGuide();
    delete guide.steps[0]!.torque;
    expect(torqueRows(compileGuide(guide, kitParts()))).toEqual([]);
  });
});

describe('openChecks', () => {
  const guide = kitGuide();
  guide.steps[1]!.checks = ['The chip sits flat.', 'The lever is down.'];
  const plan = compileGuide(guide, kitParts());

  it('lists each step with boxes not all ticked, with how many of how many', () => {
    expect(openChecks(plan, () => [])).toEqual([
      { n: 1, title: 'Fit the board and screw it down', ticked: 0, total: 1 },
      { n: 2, title: 'Seat the chip', ticked: 0, total: 2 },
    ]);
    expect(openChecks(plan, (index) => (index === 1 ? [true, false] : []))).toEqual([
      { n: 1, title: 'Fit the board and screw it down', ticked: 0, total: 1 },
      { n: 2, title: 'Seat the chip', ticked: 1, total: 2 },
    ]);
  });

  it('leaves out a step whose boxes are all ticked, and ignores boxes beyond the step’s own', () => {
    expect(openChecks(plan, (index) => (index === 0 ? [true, true, true] : [true, true]))).toEqual([]);
    expect(openChecks(plan, (index) => (index === 0 ? [true] : [false, true]))).toEqual([{ n: 2, title: 'Seat the chip', ticked: 1, total: 2 }]);
  });

  it('knows whether a guide has tick boxes at all', () => {
    expect(hasChecks(plan)).toBe(true);
    const none = kitGuide();
    delete none.steps[0]!.checks;
    const bare = compileGuide(none, kitParts());
    expect(hasChecks(bare)).toBe(false);
    expect(openChecks(bare, () => [])).toEqual([]);
  });
});
