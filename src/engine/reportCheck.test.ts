// Checks that a damaged model-check report is turned away instead of breaking the page.
import { describe, expect, it } from 'vitest';
import { usableReport } from './reportCheck';

const good = {
  v: 1,
  id: 'demo',
  result: 'warn',
  checks: [
    { code: 'UNITS_OK', level: 'pass', message: 'The model is in millimetres.' },
    { code: 'NAME_DUPLICATE', level: 'warn', message: 'Three parts are all called BRACKET.', data: { count: 3 } },
  ],
  budgets: { tris: { used: 1, limit: 2 }, glbBytes: { used: 1, limit: 2 } },
  topOffenders: [],
};

describe('usableReport', () => {
  it('accepts a report whose checks can all be shown', () => {
    expect(usableReport(good)).toBe(good);
  });

  it('accepts a report with no checks at all', () => {
    expect(usableReport({ ...good, checks: [] })).not.toBe(null);
  });

  it('turns away anything that is not a report', () => {
    for (const value of [null, undefined, 7, 'report', [], {}, { checks: 'none' }]) expect(usableReport(value)).toBe(null);
  });

  it('turns away a report with an entry the page could not show', () => {
    const withEntry = (entry: unknown) => usableReport({ ...good, checks: [...good.checks, entry] });
    expect(withEntry(null)).toBe(null);
    expect(withEntry('TRI_BUDGET')).toBe(null);
    expect(withEntry({ code: 'TRI_BUDGET', level: 'fail' })).toBe(null); // no message
    expect(withEntry({ code: 'TRI_BUDGET', level: 'bad', message: 'Too many triangles.' })).toBe(null); // unknown level
    expect(withEntry({ level: 'fail', message: 'Too many triangles.' })).toBe(null); // no code
    expect(withEntry({ code: 'TRI_BUDGET', level: 'fail', message: 'Too many triangles.' })).not.toBe(null);
  });
});
