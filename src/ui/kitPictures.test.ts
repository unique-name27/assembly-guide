// Checks what the Kit's small pictures are drawn of: every part of every piece of a name, in the
// engine's ids; nothing for a name with no shape; and that the picture box fits a row of 44 px.
import { describe, expect, it } from 'vitest';
import { compileGuide } from '../guide/compile';
import { kitRows } from '../guide/tray';
import { standin } from '../guide/testfiles';
import { KIT_PICTURE, kitPartIds } from './kitPictures';

const files = standin();
const plan = compileGuide(files.guide, files.parts);
const ids = files.parts.parts.map((part) => part.id);

describe('the Kit pictures', () => {
  it('are of every part of every piece of a name, and of nothing for a name with no shape', () => {
    const rows = kitRows(plan);
    let shaped = 0;
    for (const row of rows) {
      const binding = plan.bindings.find((each) => each.key === row.binding);
      const got = kitPartIds(plan, ids, row.binding);
      expect(got.length).toBe(binding?.pieces.flat().length ?? 0);
      for (const id of got) expect(ids).toContain(id);
      if (got.length > 0) shaped += 1;
    }
    expect(shaped).toBeGreaterThan(0);
    expect(shaped).toBeLessThan(rows.length); // the stand-in has a name with no shape (the paste)
    expect(kitPartIds(plan, ids, 'no-such-name')).toEqual([]);
  });

  it('sit in a box that keeps a row 44 px tall (5 px above and below)', () => {
    expect(KIT_PICTURE.height + 10).toBeLessThanOrEqual(44);
    expect(KIT_PICTURE.width / KIT_PICTURE.height).toBeCloseTo(4 / 3, 1);
  });
});
