// The fourth round in the readers. The sentence reader of torques is turned round as the cell reader
// was: from the lead-in it knows to the end of the value's part, every piece must be one the grammar
// placed, and anything else is a question, whatever its length. A negated limit, a limit lost behind
// a count, what belongs to the value in the next sentence, doubt straight behind the value: asked.
// And beside it: a leading nought, headings and two torque columns, spellings of units, the time a
// long line takes, a plain value as a sentence of its own, counts, a Windows-1252 file with one pair
// of bytes that is good UTF-8, small torque things, and what the four torque sentences tell the
// author to do.
import { describe, expect, it } from 'vitest';
import { textToBlocks } from './blocks';
import { decodeText } from './csv';
import { gridFromRows } from './grid';
import { findHeader, mapColumns, torqueHeading } from './headers';
import { NOTE_WORDS, qtyRefused, torqueRefused } from './noteWords';
import { findCable, findCounts, readProcedure } from './procedure';
import { readInstructions } from './read';
import { readStepSheet } from './stepSheet';
import { oneUnitOf, parseTorque, parseTorqueCell } from './values';

type Got = [number, string] | [number, string, string] | string;
const got = (list: ReturnType<typeof parseTorque>): Got[] => list.map((read) => (read.ok ? (read.value.note !== undefined ? [read.value.value, read.value.unit, read.value.note] : [read.value.value, read.value.unit]) : read.code));
const asked = (text: string): boolean => {
  const list = parseTorque(text);
  return list.length > 0 && list.every((read) => !read.ok);
};

describe('A1, a negated limit and a value the text warns against', () => {
  it.each([
    ["The torque shouldn't be more than 0.8 Nm."],
    ['The torque shouldn’t be more than 0.8 Nm.'],
    ["The torque mustn't be more than 0.8 Nm."],
    ["It isn't to be over 0.8 Nm."],
    ["It shouldn't be less than 0.5 Nm."],
    ['Hardly more than 0.8 Nm is needed.'],
    ['Tighten to little more than 0.8 Nm.'],
    ['Use nothing over 0.8 Nm.'],
    ['Never above 0.8 Nm.'],
    ['The torque must stay under 0.8 Nm.'],
    ['Loosen any screw that needs more than 0.8 Nm.'],
    ['A torque over 0.8 Nm will crack the board.'],
    ['More than 0.8 Nm will crack the board; tighten to 0.6 Nm.'],
    ['Tighten to 0.6 Nm; more than 0.8 Nm will crack the board.'],
    ['Tighten to 0.6 Nm. More than 0.8 Nm will crack the board.'],
    ['Tighten to 0.6 Nm without fail.'],
    ['Barely 0.6 Nm is enough.'],
    ['Tighten to 0.6 Nm, nowhere near 0.8 Nm.'],
  ])('%s is asked about, and no torque is read from it', (text) => {
    expect(asked(text), JSON.stringify(got(parseTorque(text)))).toBe(true);
  });

  it('a limit word is the value\'s own only straight after a lead-in the reader knows', () => {
    // The start of the sentence, "to", "at", "torque" (with "of", "is", a colon), an opening bracket.
    expect(got(parseTorque('Max 0.8 Nm.'))).toEqual([[0.8, 'Nm', 'Max']]);
    expect(got(parseTorque('Do not exceed 0.8 Nm.'))).toEqual([[0.8, 'Nm', 'Do not exceed']]);
    expect(got(parseTorque('Tighten to no more than 0.8 Nm.'))).toEqual([[0.8, 'Nm', 'no more than']]);
    expect(got(parseTorque('Tighten the screws at max. 0.8 Nm.'))).toEqual([[0.8, 'Nm', 'max.']]);
    expect(got(parseTorque('The torque is at most 0.8 Nm.'))).toEqual([[0.8, 'Nm', 'at most']]);
    expect(got(parseTorque('Tighten to a torque of max 0.6 Nm.'))).toEqual([[0.6, 'Nm', 'max']]);
    expect(got(parseTorque('Torque: max 0.8 Nm'))).toEqual([[0.8, 'Nm', 'max']]);
    expect(got(parseTorque('Tighten the screws (max 0.8 Nm).'))).toEqual([[0.8, 'Nm', 'max']]);
    // ("up" among the words before "to" may be the head of a broken "up to"; not when the verb of the tightening stands between them.)
    expect(got(parseTorque('Line up the holes and tighten the screws to 0.6 Nm.'))).toEqual([[0.6, 'Nm']]);
    expect(asked('Line up the holes to 0.6 Nm.')).toBe(true);
    // (Fifth round, R1b: a thread size and a colon is a label, and leads in as "Torque:" does. The size stays with the torque.)
    expect(got(parseTorque('M3: max 0.8 Nm'))).toEqual([[0.8, 'Nm', 'M3, max']]);
    // After any other word it is asked about.
    for (const text of ['Tighten 4 x max 0.8 Nm.', 'Fit the screws, max 0.8 Nm.', 'It takes about 0.6 Nm.', 'Keep it under 0.8 Nm.']) expect(asked(text), text).toBe(true);
  });

  it('whatever is written into a limit word, and however long it is, the limit is never lost or turned round', () => {
    for (const text of [
      'nonever more than 0.8 Nm',
      'notwithout less than 0.5 Nm',
      'no (see the old sheet) more than 0.8 Nm',
      'up unlike to 0.8 Nm',
      'upexcept to 0.8 Nm',
      'up (in most cases) to 0.8 Nm',
      'up. Torque to 0.8 Nm',
      'cir (?) ca 0.6 Nm',
      'cir(ca 0.6 Nm',
      'Max (?) torque: 0.8 Nm',
      'Max the torque: 0.8 Nm',
      '0.6 Nm, nevermax',
      '0.6 Nm} approx.',
      '0.8 Nm. max',
      '0.6 Nm, (?) max',
      '0.6 Nm and then the max',
      '0.8 Nm max and then imum',
      '0.6 Nm or unlike less',
      '0.6 Nm is about or less',
      'approxexcept. 0.6 Nm',
      'app unlike rox. 0.6 Nm',
      'm ax. 0.8 Nm',
    ]) {
      expect(asked(text), `${text} gave ${JSON.stringify(got(parseTorque(text)))}`).toBe(true);
    }
  });
});

describe('A1, a count between a limit word and the value', () => {
  it.each([['Tighten to max. 4 x 0.8 Nm.'], ['Max 2x 0.8 Nm.'], ['Up to 4 x 0.8 Nm.'], ['Approx. 4 x 0.6 Nm.'], ['min 2x 0.5 Nm'], ['0. 2x 6 Nm']])('%s is asked about: the limit is never dropped', (text) => {
    expect(asked(text), JSON.stringify(got(parseTorque(text)))).toBe(true);
  });

  it('a count and a value with nothing between them that the closed rules know is asked about (fifth round, R1: it is no clause of the three)', () => {
    // (Read in the fourth round. "4 x 0.6 Nm" is not a tightening clause, a label or a value alone: asked. "4 screws at 0.6 Nm" is a label.)
    for (const text of ['4 x 0.6 Nm', 'Tighten 2 x 2.5 Nm.']) expect(asked(text), text).toBe(true);
    expect(got(parseTorque('4 screws at 0.6 Nm'))).toEqual([[0.6, 'Nm']]);
    // A count and a whole number may be a product: asked.
    for (const text of ['6 x 10 Nm', 'Tighten to 6 x 10 Nm.', '6 x 2 Nm']) expect(asked(text), text).toBe(true);
  });
});

describe('A1, what belongs to the value stands in the next sentence of the step', () => {
  it.each([
    ['Tighten to 2 Nm. Then turn a further 90°.'],
    ['Tighten to 2 Nm. Then turn each screw another quarter turn.'],
    ['Tighten to 2 Nm. + 90°'],
    ['Tighten to 2 Nm.\nThen 90°.'],
    ['Tighten to 2 Nm. Plus a quarter of a rotation.'],
    ['Tighten to 2 Nm. Followed by 90 degrees.'],
    ['Tighten to 0.6 Nm. This is the maximum.'],
    ['Tighten to 0.6 Nm. That is the minimum.'],
    ['Tighten to 0.6 Nm. Do not exceed this.'],
    ['Torque 0.8 Nm. Max.'],
    ['Tighten to 0.8 Nm. The maximum.'],
    ['Tighten to 0.6 Nm.\nmax 3 turns of the key'],
    ['Tighten to 0.6 Nm. ± 0.05'],
    ['Tighten to 0.6 Nm. The or less.'],
  ])('%s: the torque is asked about', (text) => {
    expect(parseTorque(text).some((read) => read.ok), JSON.stringify(got(parseTorque(text)))).toBe(false);
    expect(parseTorque(text).length).toBeGreaterThan(0);
  });

  it('a next sentence that is another thing to do is no reason to ask', () => {
    expect(got(parseTorque('Tighten to 0.6 Nm. Then fit the lid.'))).toEqual([[0.6, 'Nm']]);
    expect(got(parseTorque('Tighten to 0.6 Nm\nThen fit the lid.'))).toEqual([[0.6, 'Nm']]);
    expect(got(parseTorque('Tighten to 0.6 Nm. Use the T20 driver. Fit the lid.'))).toEqual([[0.6, 'Nm']]);
    expect(got(parseTorque('Tighten to 0.6 Nm. Wait until the paste is at 20 °C.'))).toEqual([[0.6, 'Nm']]);
  });

  it('a limit that leads in a value of its own in the next sentence is held against the first: the least and the most are a range', () => {
    expect(got(parseTorque('Min: 0.6 Nm\nMax: 0.8 Nm'))).toEqual(['TORQUE_RANGE']);
    expect(got(parseTorque('Min 0.6 Nm\nMax 0.8 Nm'))).toEqual(['TORQUE_RANGE']);
    // And through a pasted procedure, also when the second line is short enough to be taken for a heading.
    for (const text of ['1. Fit the heatsinks.\nMin 0.6 Nm\nMax 0.8 Nm\n2. Fit the top lid.', '1. Fit the heatsinks.\n- Min 0.6 Nm\n- Max 0.8 Nm\n2. Fit the top lid.', '1. Fit the heatsinks. Tighten to min 0.6 Nm.\nMax 0.8 Nm.\n2. Fit the top lid.']) {
      const intake = readProcedure(textToBlocks(text), { name: 'pasted', type: 'text' });
      expect(intake.steps.map((step) => step.torque.length), text).toEqual([0, 0]);
      expect(intake.notes.filter((note) => note.code.startsWith('TORQUE_')).map((note) => note.code), text).toEqual(['TORQUE_RANGE']);
    }
  });
});

describe('A1, doubt straight behind the value', () => {
  it.each([['Tighten to 6 Nm?'], ['Tighten to 6 Nm ??'], ['6 Nm (to be confirmed).'], ['Tighten to 6 Nm (to be confirmed).'], ['6 Nm (see note).'], ['Tighten to 6 Nm (see note 3).'], ['6 Nm (TBC)'], ['Tighten to 6 Nm (draft value).'], ['Tighten to 6 Nm, to be checked.']])(
    '%s is asked about',
    (text) => {
      expect(asked(text), JSON.stringify(got(parseTorque(text)))).toBe(true);
    },
  );

  it('a bracket that points to a table or a page, or counts places, is one the grammar places', () => {
    for (const text of ['Tighten to 6 Nm (see table 2).', 'Tighten to 6 Nm (page 12).', 'Tighten to 6 Nm (fig. 3).', 'Tighten to 6 Nm (4 places).', 'Tighten to 6 Nm (x4).']) expect(got(parseTorque(text)), text).toEqual([[6, 'Nm']]);
    // (Fifth round, P4: the question shows the whole sentence as the author wrote it, without its closing stop.)
    expect(parseTorque('Tighten to 6 Nm (to be confirmed).')).toEqual([{ ok: false, code: 'TORQUE_UNREADABLE', seen: 'Tighten to 6 Nm (to be confirmed)' }]);
  });
});

describe('A2, a whole number with a nought in front, and a full stop behind a bare number', () => {
  it('"06 Nm" and "012 in-lb" are asked about, in a cell and in a sentence, with both readings in the sentence', () => {
    expect(parseTorqueCell('06 Nm')).toEqual([{ ok: false, code: 'TORQUE_UNCLEAR', seen: '06 Nm' }]);
    expect(parseTorqueCell('012 in-lb')).toEqual([{ ok: false, code: 'TORQUE_UNCLEAR', seen: '012 in-lb' }]);
    expect(parseTorqueCell('06', 'Nm')).toEqual([{ ok: false, code: 'TORQUE_UNCLEAR', seen: '06' }]);
    expect(got(parseTorque('Tighten to 06 Nm.'))).toEqual(['TORQUE_UNCLEAR']);
    expect(got(parseTorque('Tighten to 012 in-lb'))).toEqual(['TORQUE_UNCLEAR']);
    expect(torqueRefused('TORQUE_UNCLEAR', '06 Nm')).toBe('"06 Nm" could be 6 or 0.6. Type the value.');
    expect(torqueRefused('TORQUE_UNCLEAR', '012 in-lb')).toBe('"012 in-lb" could be 12 or 0.12. Type the value.');
    // A nought before the point is how a number below one is written.
    expect(got(parseTorqueCell('0.6 Nm'))).toEqual([[0.6, 'Nm']]);
    expect(got(parseTorqueCell('0,05 Nm'))).toEqual([[0.05, 'Nm']]);
  });

  it('a bare number in brackets or quotes under a unit heading is asked about', () => {
    expect(got(parseTorqueCell('(0.6)', 'Nm'))).toEqual(['TORQUE_UNREADABLE']);
    expect(got(parseTorqueCell('"0.6"', 'Nm'))).toEqual(['TORQUE_UNREADABLE']);
    expect(got(parseTorqueCell('(0.6 Nm)', 'Nm'))).toEqual([[0.6, 'Nm']]);
    expect(got(parseTorqueCell('"0.6 Nm"'))).toEqual([[0.6, 'Nm']]);
  });

  it('a full stop closes a cell only behind a unit, a note word or a closing bracket', () => {
    expect(got(parseTorqueCell('6.', 'Nm'))).toEqual(['TORQUE_UNREADABLE']);
    expect(got(parseTorqueCell('0.6 ± 0.05.', 'Nm'))).toEqual(['TORQUE_UNREADABLE']);
    expect(got(parseTorqueCell('6 Nm.', 'Nm'))).toEqual([[6, 'Nm']]);
    expect(got(parseTorqueCell('0.8 Nm max.'))).toEqual([[0.8, 'Nm', 'max']]);
    expect(got(parseTorqueCell('0.6 Nm (5.3 in-lb).'))).toEqual([[0.6, 'Nm']]);
  });
});

describe('A3, the heading of a torque column and two torque columns', () => {
  const sheet = (headings: string[], rows: string[][]) => {
    const grid = gridFromRows([['Step', 'Instruction', 'Part name', 'Quantity', ...headings], ...rows.map((row, index) => [String(index + 1), 'Fit the screws', 'Screw', '1', ...row])], { sheet: 'Steps' });
    const header = findHeader(grid);
    if (!header) throw new Error('no heading row');
    const map = mapColumns(grid, header, 'steps');
    const intake = readStepSheet(grid, map, { name: 'typed.xlsx', type: 'xlsx' });
    return {
      columns: map.columns.slice(4).map((column) => [column.role, column.unsure, column.unitHint ?? null, column.torqueNote ?? null, column.torqueAsk ?? false]),
      torque: intake.steps.map((step) => step.torque.map((each) => `${each.value.value} ${each.value.unit}${each.value.note ? ` (${each.value.note})` : ''}`)),
      asked: intake.notes.filter((note) => note.code.startsWith('TORQUE_')).map((note) => [note.code, note.message]),
      unused: intake.notes.filter((note) => note.code === 'COLUMN_UNUSED').map((note) => note.message),
      units: intake.notes.filter((note) => note.code.startsWith('TORQUE_')).map((note) => note.unit),
    };
  };

  it('what a heading says beside "torque" and its unit', () => {
    for (const plain of ['Torque', 'Torque (Nm)', 'Tightening torque', 'Tighten to', 'Torque value', 'Torque spec [in-lb]', 'Torque setting', 'Final torque (Nm)', 'Torque Nm (in-lb)']) expect(torqueHeading(plain), plain).toEqual({ ask: false });
    expect(torqueHeading('Torque max')).toEqual({ note: 'max', ask: false });
    expect(torqueHeading('Torque (max)')).toEqual({ note: 'max', ask: false });
    expect(torqueHeading('Max torque (Nm)')).toEqual({ note: 'max', ask: false });
    expect(torqueHeading('Torque min')).toEqual({ note: 'min', ask: false });
    expect(torqueHeading('Torque not to exceed')).toEqual({ note: 'not to exceed', ask: false });
    for (const odd of ['Torque (old)', 'Torque (do not use)', 'Torque min/max (Nm)', 'Torque ±10%', 'Torque limit', 'Torque M3', 'Drehmoment (Nm)']) expect(torqueHeading(odd), odd).toEqual({ ask: true });
  });

  it.each([['Torque max'], ['Torque (max)'], ['Max torque'], ['Torque maximum (Nm)']])('"%s": the limit word goes into the note of every torque of the column, and the column is marked "Please check"', (heading) => {
    const read = sheet([heading], [['0.8 Nm'], ['0.6 Nm ± 0.05']]);
    expect(read.columns[0]?.slice(0, 2)).toEqual(['torque', true]);
    expect(read.torque).toEqual([[`0.8 Nm (${heading.includes('maximum') ? 'maximum' : 'max'})`], [`0.6 Nm (${heading.includes('maximum') ? 'maximum' : 'max'}, ± 0.05)`]]);
    expect(read.asked).toEqual([]);
  });

  it('a limit word in the heading and the other one in the cell are a range', () => {
    const read = sheet(['Torque max'], [['min 0.6 Nm'], ['max 0.8 Nm']]);
    expect(read.torque).toEqual([[], ['0.8 Nm (max)']]);
    expect(read.asked).toEqual([['TORQUE_RANGE', '"Torque max: min 0.6 Nm" is a range. Type the one value to show, or choose no torque.']]);
  });

  it.each([['Torque (old)'], ['Torque (do not use)'], ['Torque min/max (Nm)'], ['Torque ±10% (Nm)'], ['Torque limit'], ['Drehmoment (Nm)']])('"%s": nothing is read in silence, every filled cell is asked about with its heading', (heading) => {
    const read = sheet([heading], [['0.6 Nm'], [''], ['0.8']]);
    expect(read.columns[0]).toEqual(['torque', true, null, null, true]);
    expect(read.torque).toEqual([[], [], []]);
    expect(read.asked).toEqual([
      ['TORQUE_UNREADABLE', `"${heading}: 0.6 Nm" could not be read as a torque. Type the value and its unit, or choose no torque.`],
      ['TORQUE_UNREADABLE', `"${heading}: 0.8" could not be read as a torque. Type the value and its unit, or choose no torque.`],
    ]);
  });

  it('"Torque min | Torque max" is one range question for each filled row, and never "1 column is not used"', () => {
    const read = sheet(['Torque min', 'Torque max', 'Unit'], [['0.6', '0.8', 'Nm'], ['', '', ''], ['0.5', '', 'Nm']]);
    expect(read.columns.map((column) => column[0])).toEqual(['torque', 'torque', 'torqueUnit']);
    expect(read.torque).toEqual([[], [], ['0.5 Nm (min)']]);
    expect(read.asked).toEqual([['TORQUE_RANGE', '"min 0.6 Nm, max 0.8 Nm" is a range. Type the one value to show, or choose no torque.']]);
    expect(read.units).toEqual(['Nm']);
    expect(read.unused).toEqual([]);
  });

  it('the same torque in two columns and two units is one torque when the two agree, and one question when they do not', () => {
    const read = sheet(['Torque (Nm)', 'Torque (in-lb)'], [['0.6', '5.3'], ['0.6', '9'], ['', '9'], ['0.6', '']]);
    expect(read.columns).toEqual([
      ['torque', false, 'Nm', null, false],
      ['torque', false, 'in-lb', null, false],
    ]);
    expect(read.torque).toEqual([['0.6 Nm'], [], ['9 in-lb'], ['0.6 Nm']]);
    expect(read.asked).toEqual([['TORQUE_UNITS_DISAGREE', 'Your file says 0.6 N·m and 9 in-lb. Those are not the same: 0.6 N·m is 5.3 in-lb. Type the one value to show and choose its unit, or choose no torque.']]);
    expect(read.units).toEqual([null]);
    expect(read.unused).toEqual([]);
  });

  it('two torque columns in one unit that do not say the same, and a cell that was not understood beside one that was', () => {
    expect(sheet(['Torque', 'Torque 2'], [['0.6 Nm', '0.8 Nm']]).asked.map((each) => each[0])).toEqual(['TORQUE_UNREADABLE']);
    const two = sheet(['Torque (Nm)', 'Torque (in-lb)'], [['0;6', '5.3']]);
    expect(two.torque).toEqual([[]]);
    expect(two.asked.map((each) => each[0])).toEqual(['TORQUE_UNREADABLE']);
    const same = sheet(['Torque (Nm)', 'Tightening torque (Nm)'], [['0.6', '0.6'], ['0.6', '0.8']]);
    expect(same.torque).toEqual([['0.6 Nm'], []]);
    expect(same.asked).toEqual([['TORQUE_UNITS_DISAGREE', '"0.6 Nm, 0.8 Nm" gives two torques that are not the same. Type the one value to show and choose its unit, or choose no torque.']]);
  });
});

describe('A4, a torque in a spelling the reader did not know', () => {
  it('inch lb(s), foot lb(s), pound-inch(es) and pound-feet are their units', () => {
    expect(got(parseTorque('Tighten to 6 inch lbs.'))).toEqual([[6, 'in-lb']]);
    expect(got(parseTorque('Tighten to 6 inch-lb.'))).toEqual([[6, 'in-lb']]);
    expect(got(parseTorque('Tighten to 6 foot lbs.'))).toEqual([[6, 'ft-lb']]);
    expect(got(parseTorque('Tighten to 6 pound feet.'))).toEqual([[6, 'ft-lb']]);
    expect(got(parseTorque('Tighten to 6 pound-foot.'))).toEqual([[6, 'ft-lb']]);
    expect(got(parseTorque('Tighten to 6 pound-inches.'))).toEqual([[6, 'in-lb']]);
    expect(got(parseTorqueCell('53 pound inches'))).toEqual([[53, 'in-lb']]);
  });

  it.each([['Tighten to 6 lbs.'], ['Tighten to 6 lbs of torque.'], ['Tighten to 6 pounds of torque.'], ['6 lbs of torque.'], ['Tighten to 6 kpm.'], ['Tighten to 6 newtons.'], ['Tighten the screws to 10 min / 12 max in. lbs.'], ['Fasten to 6 gizmos.'], ['Secure the lid to 5 ft.']])(
    '%s: no silence where a careful person sees a torque',
    (text) => {
      expect(asked(text), JSON.stringify(got(parseTorque(text)))).toBe(true);
    },
  );

  it('a unit in two words behind a bracket, a limit word or digits with letters, glued to digits, or alone on its line, is asked about', () => {
    for (const text of ['0.6 (0.8) in. lbs', '0.6 min / 0.8 max in. lbs', '5x7 in. lbs', '[5, 7] in. lbs', '6e-1N·m', '0x6Nm', '6 ±0.6\nin. lbs']) {
      expect(asked(text), `${text} gave ${JSON.stringify(got(parseTorque(text)))}`).toBe(true);
    }
    // Words of a sentence are not that unit: nothing is read and nothing asked.
    for (const text of ['The chassis weighs 60 lbs in total.', 'Plug it in. Lbs of force are not needed.', 'Leave it (as is) in lbs.']) expect(parseTorque(text), text).toEqual([]);
  });

  it('a measure or a number of things after "to" in a tightening sentence is left alone', () => {
    for (const text of ['Tighten to 2 turns.', 'Tighten until the gap is down to 5 mm.', 'Tighten the screws at 4 corners.', 'Secure the board to 9 standoffs.', 'Fasten the tray to 2 posts.', 'Tighten the screws in holes 1 to 4.', 'The chassis weighs 60 lbs in total, so lift it with two people.']) {
      expect(parseTorque(text), text).toEqual([]);
    }
  });
});

describe('A5, the time one long line takes', () => {
  it('2,000 torque sentences on one line are read in well under half a second, and twice as many take about twice as long', () => {
    const time = (count: number): number => {
      let best = Infinity;
      for (let run = 0; run < 3; run += 1) {
        const start = performance.now();
        const reads = parseTorque('Tighten to 0.6 Nm. '.repeat(count));
        best = Math.min(best, performance.now() - start);
        expect(reads.length).toBe(1);
      }
      return best;
    };
    time(200);
    const two = time(2000);
    const four = time(4000);
    console.info(`A5: 2,000 torque sentences on one line: ${Math.round(two)} ms; 4,000: ${Math.round(four)} ms`);
    expect(two).toBeLessThan(500);
    // Not with the square of the length: four times the time for twice the text would be that.
    expect(four).toBeLessThan(Math.max(3 * two, 200));
  });

  it('and the same pasted as one step of a procedure', () => {
    const text = `1. Fit the lid. ${'Tighten the 4 screws to 0.6 Nm (5.3 in-lb) using the T20 driver. Fit the lid. '.repeat(1000)}`;
    let best = Infinity;
    for (let run = 0; run < 3; run += 1) {
      const start = performance.now();
      const intake = readProcedure(textToBlocks(text), { name: 'pasted', type: 'text' });
      best = Math.min(best, performance.now() - start);
      expect(intake.steps[0]?.torque.map((each) => [each.value.value, each.value.unit])).toEqual([[0.6, 'Nm']]);
    }
    console.info(`A5: 1,000 torque sentences in one pasted step: ${Math.round(best)} ms`);
    expect(best).toBeLessThan(1500);
  });
});

describe('A6, a plain value that is a sentence of its own', () => {
  it.each([['0.6 Nm', [0.6, 'Nm']], ['0.6 N·m', [0.6, 'Nm']], ['0,6 Nm', [0.6, 'Nm']], ['5.3 in-lb', [5.3, 'in-lb']], ['0.6 Nm (5.3 in-lb)', [0.6, 'Nm']], ['0.6 Nm max', [0.6, 'Nm', 'max']], ['2 Nm + 90°', [2, 'Nm', '+ 90°']]] as const)(
    'after a sentence that ends in a word or a closing bracket, %s is read',
    (value, want) => {
      // (After the sixth round's check, decision 5: a value alone is read only behind an instruction that puts fasteners in. Behind
      // "Fit the heatsinks (P/N SNK-P0088AP4)." it is asked about with that sentence, kind B; this expected it read there.)
      expect(got(parseTorque(`1. Fit the heatsinks (P/N SNK-P0088AP4). ${value}`))).toEqual(['TORQUE_CHECK']);
      expect(got(parseTorque(`1. Fit the heatsinks with 4 nuts (P/N SNK-P0088AP4). ${value}`))).toEqual([want]);
      expect(got(parseTorque(`Tighten the screws. ${value}.`))).toEqual([want]);
      expect(got(parseTorque(`Tighten the screws: ${value}.`))).toEqual([want]);
      const intake = readProcedure(textToBlocks(`1. Fit the heatsinks with 4 nuts (P/N SNK-P0088AP4). ${value}`), { name: 'pasted', type: 'text' });
      expect(intake.steps[0]?.torque.map((each) => (each.value.note !== undefined ? [each.value.value, each.value.unit, each.value.note] : [each.value.value, each.value.unit]))).toEqual([want]);
      expect(intake.notes.filter((note) => note.code.startsWith('TORQUE_'))).toEqual([]);
      const asked = readProcedure(textToBlocks(`1. Fit the heatsinks (P/N SNK-P0088AP4). ${value}`), { name: 'pasted', type: 'text' });
      expect([asked.steps[0]?.torque, asked.notes.filter((note) => note.code.startsWith('TORQUE_')).map((note) => note.code)]).toEqual([[], ['TORQUE_CHECK']]);
    },
  );

  it('the question stays after a digit, a short form, a lead-in or a limit word, and for a value with more behind it', () => {
    for (const text of ['Set it to 0. 6 Nm.', 'Tighten to appr. 0.6 Nm.', 'Tighten to c. 0.6 Nm.', 'Tighten the screws to. 0.6 Nm', 'Tighten no more than. 0.8 Nm', 'Fit the lid? 0.6 Nm', 'Fit the lid. 0.6 Nm on the board', 'Fit screw 3. 0.6 Nm']) {
      expect(parseTorque(text).some((read) => read.ok), text).toBe(false);
      expect(parseTorque(text).length, text).toBeGreaterThan(0);
    }
    // Fifth round, P3: only the last word of the sentence before is judged. A named number ("step 3", "slot 3"), a sentence that does
    // not begin with a verb ("Lid on."), and a value with its limit word after a finished sentence are read. (They were asked about in the fourth round.)
    // (After the sixth round's check, decision 5: behind a sentence that puts no fasteners in, a value alone is asked about with that
    // sentence, kind B. These three expected [[0.6, 'Nm']], [[0.6, 'Nm']] and [[0.8, 'Nm', 'Max']].)
    expect(got(parseTorque('Go to step 3. 0.6 Nm'))).toEqual(['TORQUE_CHECK']);
    expect(got(parseTorque('Lid on. 0.6 Nm'))).toEqual(['TORQUE_CHECK']);
    expect(got(parseTorque('Fit the lid. Max 0.8 Nm'))).toEqual(['TORQUE_CHECK']);
    expect(got(parseTorque('Fit the lid with 4 screws. Max 0.8 Nm'))).toEqual([[0.8, 'Nm', 'Max']]);
  });
});

describe('A7, a product of two counts', () => {
  const counts = (text: string) => findCounts(text).map((mention) => [mention.name.value, mention.qty?.value ?? null, mention.refused ? `${mention.refused.code}: ${mention.refused.seen}` : null]);

  it.each([['Install 2 X 4 screws.', '2 X 4'], ['Install 2 x 4 screws.', '2 x 4'], ['Install 2 × 4 screws.', '2 × 4'], ['Install 2 * 4 screws.', '2 * 4'], ['Install 2 by 4 screws.', '2 by 4'], ['Install 2 times 4 screws.', '2 times 4'], ['Install two x 4 screws.', 'two x 4'], ['Install 2 x four screws.', '2 x four']])(
    '%s is refused, and its sentence names both readings',
    (text, seen) => {
      expect(counts(text)).toEqual([['screws', null, `QTY_UNCLEAR: ${seen}`]]);
      expect(qtyRefused('QTY_UNCLEAR', seen)).toBe(`"${seen}" could be 2 or 8. Type the number.`);
    },
  );

  it('no sentence holds "NaN", and a count and a size are read as before', () => {
    for (const seen of ['2 X 4', '2 x 4', 'two x 4', '2 times four', '1 000', '1,000', '3 by 5', 'x', '2 x']) expect(qtyRefused('QTY_UNCLEAR', seen), seen).not.toMatch(/NaN|undefined/);
    expect(counts('Fit 4 x M3 screws.')).toEqual([['M3 screws', 4, null]]);
    expect(counts('Fit 2 x 120 mm fans.')).toEqual([['120 mm fans', 2, null]]);
    expect(counts('Press each clip 3 times.')).toEqual([]);
  });
});

describe('A8, a Windows-1252 file in which one pair of bytes happens to be good UTF-8', () => {
  const bytes = (text: string): Uint8Array => Uint8Array.from([...text].map((char) => char.charCodeAt(0)));

  it('is read as Windows-1252, and the doubt is said', () => {
    // "SÃO PAULO Â° café naïve" as Windows-1252: "Â°" is one good UTF-8 pair, and "Ã", "é" and "ï" are not UTF-8.
    const read = decodeText(bytes('S\xC3O PAULO \xC2\xB0 caf\xE9 na\xEFve'));
    expect(read).toEqual({ text: 'SÃO PAULO Â° café naïve', encoding: 'windows-1252', unsure: true });
    const five = decodeText(bytes('Step,Instruction\n1,Caf\xC3\xA9 caf\xE9 cr\xE8me fra\xEEche p\xE2t\xE9 \xE0 la carte\n'));
    expect(five.encoding).toBe('windows-1252');
    expect(five.unsure).toBe(true);
    expect(five.text).toContain('café crème fraîche pâté à la carte');
  });

  it('such a file is never refused as not text, and its note is one the author must look at', async () => {
    const file = bytes('Step,Instruction,Part name,Quantity\n1,Fit the caf\xC3\xA9 lid with the gr\xF6\xDFe pr\xFCfen cl\xE9 \xE0 six,Lid,1\n2,Fit the fan,Fan,1\n');
    const result = await readInstructions(file, 'steps.csv', { xlsx: null as never, mammoth: null as never });
    expect(result.state).toBe('read');
    if (result.state !== 'read') return;
    expect(result.intake.file.encoding).toBe('windows-1252');
    expect(result.intake.notes.filter((note) => note.code.startsWith('ENCODING_'))).toEqual([{ code: 'ENCODING_UNSURE', level: 'check', message: NOTE_WORDS.encodingUnsure() }]);
    expect(result.intake.steps[0]?.title?.value).toContain('größe prüfen clé à six');
  });

  it('the cases of the round before still read as they did', () => {
    const utf8 = (text: string): number[] => [...new TextEncoder().encode(text)];
    // One good "ü" and two letters cut (their first byte gone): UTF-8, with the damage counted.
    const cut = Uint8Array.from([...utf8('Prüfen Gr'), 0xb6, ...utf8('e Ma'), 0x9f, ...utf8('e')]);
    expect(decodeText(cut)).toMatchObject({ encoding: 'utf-8', damaged: 2 });
    // Clean Windows-1252 with no good UTF-8 pair in it: Windows-1252, and nothing is unsure.
    expect(decodeText(bytes('Gr\xF6\xDFe pr\xFCfen, \x93CAF\xC9\x94 \x96 90\xB0'))).toEqual({ text: 'Größe prüfen, “CAFÉ” – 90°', encoding: 'windows-1252' });
    // Clean UTF-8.
    expect(decodeText(Uint8Array.from(utf8('Größe prüfen')))).toEqual({ text: 'Größe prüfen', encoding: 'utf-8' });
    // One stray byte in a word.
    expect(decodeText(bytes('caf\xE9')).encoding).toBe('windows-1252');
  });
});

describe('A10, small torque things', () => {
  it('a tolerance in degrees, a bracket that closes with none opened, a least word and a most word on one value', () => {
    for (const text of ['0.6 ± 0.05° Nm', '0.6 Nm ± 0.05°', '2 Nm +/- 90°', '5 Nm ± 0.1)5 Nm', '0.6 Nm) max', 'max:0.8 Nm min', '0.8 Nm max min', 'min 0.5 Nm or less', '5.3 in-lb (0.6 Nm) minimum max']) {
      const cell = parseTorqueCell(text);
      expect(cell.length, text).toBeGreaterThan(0);
      expect(cell.some((read) => read.ok), text).toBe(false);
    }
    expect(got(parseTorqueCell('0.61) = 5.3 in-lb', 'Nm'))).toEqual(['TORQUE_UNREADABLE']);
    expect(got(parseTorqueCell('max:0.8 Nm min'))).toEqual(['TORQUE_RANGE']);
    expect(got(parseTorque('Tighten to 0.6 Nm ± 0.05°.'))).toEqual(['TORQUE_UNREADABLE']);
    // A tolerance of the value itself, and one in per cent, are kept as before.
    expect(got(parseTorqueCell('0.6 ± 0.05 Nm'))).toEqual([[0.6, 'Nm', '± 0.05']]);
    expect(got(parseTorqueCell('6 Nm ± 10%'))).toEqual([[6, 'Nm', '± 10%']]);
  });

  it('a word in mixed case, a tolerance with a nought in front, a number cut in two before "at", and a joining word run into the next', () => {
    for (const text of ['5 Nm ± 0.5 NOm', 'MAx 0.8 Nm', '0.8 Nm mAX', '6 Nm ± 010%', '5 ±00.5 Nm', '5 +00.5/-0.2 Nm', '1 at 2 Nm', '4 x 0. at 6 Nm', 'up to at 0.8 Nm', 'Tighten to ca. at 0.6 Nm.', '2 Nm and thena further 90°']) {
      expect(asked(text), `${text} gave ${JSON.stringify(got(parseTorque(text)))}`).toBe(true);
    }
    expect(parseTorqueCell('5 Nm ± 0.5 NOm').some((read) => read.ok)).toBe(false);
    expect(parseTorqueCell('6 Nm ± 010%').some((read) => read.ok)).toBe(false);
    // Written in one case, they are what they were.
    expect(got(parseTorque('MAX 0.8 Nm'))).toEqual([[0.8, 'Nm', 'MAX']]);
    expect(got(parseTorque('Max 0.8 Nm'))).toEqual([[0.8, 'Nm', 'Max']]);
    expect(got(parseTorque('0.6 Nm NOM'))).toEqual([[0.6, 'Nm', 'NOM']]);
    expect(got(parseTorque('4 screws at 0.6 Nm'))).toEqual([[0.6, 'Nm']]);
    expect(got(parseTorque('2 Nm and then a further 90°'))).toEqual([[2, 'Nm', 'and then a further 90°']]);
  });

  it('a letter between the number and "Nm", "Nm²" and "nM"', () => {
    for (const text of ['0.6 c Nm', '0.6c Nm', '6 Nm²', '0.6 in-lb²', '6 nM', '6 nm']) {
      expect(parseTorqueCell(text).some((read) => read.ok), text).toBe(false);
      expect(asked(`Tighten to ${text}.`), text).toBe(true);
    }
    expect(got(parseTorqueCell('60 cNm'))).toEqual([[60, 'cNm']]);
    expect(got(parseTorqueCell('0.6 Nm¹'))).toEqual([[0.6, 'Nm']]);
  });

  it('the same torque of one step is written once, in the same unit or in another', () => {
    expect(got(parseTorque('Tighten the lid screws to 0.6 Nm. Tighten the rail screws to 0.6 Nm.'))).toEqual([[0.6, 'Nm']]);
    expect(got(parseTorque('Tighten the lid screws to 0.6 Nm. Tighten the rail screws to 5.3 in-lb.'))).toEqual([[0.6, 'Nm']]);
    // (Fifth round, R5: two torques of one step are written only when each says what it is for, a thread size or a fastener noun.
    // Both say "screws": asked. In the fourth round the two were written with nothing that told them apart.)
    expect(got(parseTorque('Tighten the lid screws to 0.6 Nm. Tighten the rail screws to 2.5 Nm.'))).toEqual(['TORQUE_TWO']);
    expect(got(parseTorque('Tighten the M3 screws to 0.6 Nm. Tighten the M4 screws to 2.5 Nm.'))).toEqual([[0.6, 'Nm', 'M3'], [2.5, 'Nm', 'M4']]);
    const intake = readProcedure(textToBlocks('1. Close the lid. Tighten the lid screws to 0.6 Nm. Tighten the rail screws to 0.6 Nm.'), { name: 'pasted', type: 'text' });
    expect(intake.steps[0]?.torque.map((each) => [each.value.value, each.value.unit])).toEqual([[0.6, 'Nm']]);
    // Said again with a limit the first one does not have: asked about, never dropped unsaid.
    expect(got(parseTorque('Tighten the lid screws to 0.6 Nm. Tighten the rail screws to 0.6 Nm max.'))).toEqual(['TORQUE_UNREADABLE']);
  });

  it('two torques in one cell keep the size each is for as their note, and one with no size is asked about', () => {
    expect(got(parseTorqueCell('M3: 0.6 Nm; M4: 1.2 Nm'))).toEqual([[0.6, 'Nm', 'M3'], [1.2, 'Nm', 'M4']]);
    expect(got(parseTorqueCell('M3x8: 0.6 Nm max\nM4x10: 1.2 Nm'))).toEqual([[0.6, 'Nm', 'M3x8, max'], [1.2, 'Nm', 'M4x10']]);
    expect(got(parseTorqueCell('M3: 0.6 Nm'))).toEqual([[0.6, 'Nm']]);
    expect(got(parseTorqueCell('0.6 Nm; M4: 1.2 Nm'))).toEqual(['TORQUE_UNREADABLE']);
  });

  it('"Tighten screw 3 to 0.6 Nm." is not called a range', () => {
    // (Fifth round, P4: the whole sentence is shown, never a stretch from inside it.)
    expect(parseTorque('Tighten screw 3 to 0.6 Nm.')).toEqual([{ ok: false, code: 'TORQUE_UNREADABLE', seen: 'Tighten screw 3 to 0.6 Nm' }]);
    expect(parseTorque('Tighten all 4 to 6 Nm.')).toEqual([{ ok: false, code: 'TORQUE_UNREADABLE', seen: 'Tighten all 4 to 6 Nm' }]);
    expect(parseTorque('Tighten the screws 1 to 4 to 0.6 Nm.')).toEqual([{ ok: false, code: 'TORQUE_UNREADABLE', seen: 'Tighten the screws 1 to 4 to 0.6 Nm' }]);
    expect(parseTorque('Tighten to 2 Nm and 1/4 turn.')).toEqual([{ ok: false, code: 'TORQUE_UNREADABLE', seen: 'Tighten to 2 Nm and 1/4 turn' }]);
    expect(torqueRefused('TORQUE_UNREADABLE', '3 to 0.6 Nm')).toBe('"3 to 0.6 Nm" could not be read as a torque. Type the value and its unit, or choose no torque.');
    // A real range is still called one.
    expect(got(parseTorque('Tighten to 0.5 to 0.7 Nm.'))).toEqual(['TORQUE_RANGE']);
    expect(got(parseTorque('Tighten from 4 to 6 Nm.'))).toEqual(['TORQUE_RANGE']);
  });

  it('a cable sentence that goes on after a comma does not take the rest into what is printed on the socket', () => {
    const ends = (text: string) => {
      const cable = findCable(text);
      return cable ? { two: cable.two, toLabel: cable.toLabel?.value ?? null, toPart: cable.toPart?.value ?? null } : null;
    };
    expect(ends('Connect the fan cable from FAN on the mainboard to FAN IN on the fan wall, then close the lid.')).toEqual({ two: false, toLabel: 'FAN IN', toPart: 'fan wall' });
    expect(ends('Connect the fan cable from FAN on the mainboard to FAN IN on the fan wall, then tighten the 2 screws to 0.6 Nm.')).toEqual({ two: false, toLabel: 'FAN IN', toPart: 'fan wall' });
    expect(ends('Plug the fan cable into FAN IN; tidy it away.')).toMatchObject({ two: false, toLabel: 'FAN IN' });
    // A comma inside what is printed stays.
    expect(ends('Connect the drive data cable from DATA 1, front edge, right-hand end on the mainboard to DATA, right-hand end, facing the side of the case on the drive board.')).toEqual({ two: false, toLabel: 'DATA, right-hand end, facing the side of the case', toPart: 'drive board' });
    // And a second cable after a comma or a semicolon is two cables, whatever leads to it.
    for (const tail of ['; data cable to DATA 1.', ', data cable to DATA 1.', ', next the data cable to DATA 1.', ' while the data cable goes to DATA 1.', ' with the data cable to DATA 1.']) {
      expect(ends(`Connect the fan cable from FAN on the mainboard to FAN IN on the fan wall${tail}`)?.two, tail).toBe(true);
    }
  });
});

describe('A11, what the four torque sentences tell the author to do, and the unit a question may start on', () => {
  it('each sentence ends with what to type and choose, or to choose no torque', () => {
    const sentences = [
      torqueRefused('TORQUE_NO_UNIT', '0.6'),
      torqueRefused('TORQUE_UNIT_UNKNOWN', '6 kNm'),
      torqueRefused('TORQUE_UNITS_DISAGREE', '0.6 Nm (9 in-lb)'),
      torqueRefused('TORQUE_UNITS_DISAGREE', '0.6 Nm, 1.2 Nm'),
      torqueRefused('TORQUE_RANGE', '5-7 in-lb'),
      torqueRefused('TORQUE_UNCLEAR', '0;6 Nm'),
      torqueRefused('TORQUE_UNCLEAR', '06 Nm'),
      torqueRefused('TORQUE_UNCLEAR', '6 Nm²'),
      torqueRefused('TORQUE_FRACTION', '½ Nm'),
      torqueRefused('TORQUE_SIGN', '-0.6 Nm'),
      torqueRefused('TORQUE_ZERO', '0 Nm'),
      torqueRefused('TORQUE_UNREADABLE', 'six Nm'),
      NOTE_WORDS.torqueUnitCell('0.6', 'Nmm'),
    ];
    for (const sentence of sentences) {
      expect(sentence, sentence).toMatch(/Type the (?:one )?value/);
      expect(sentence, sentence).not.toMatch(/does not carry|NaN|undefined/);
    }
    expect(torqueRefused('TORQUE_NO_UNIT', '0.6')).toBe('The torque "0.6" has no unit. Type the value and choose its unit, or choose no torque.');
    expect(torqueRefused('TORQUE_UNIT_UNKNOWN', '6 kNm')).toBe('"6 kNm" is in a unit this tool cannot show. Type the value in N·m, cN·m, in-lb, ft-lb or kgf·cm, or choose no torque.');
    expect(torqueRefused('TORQUE_UNITS_DISAGREE', '0.6 Nm (9 in-lb)')).toBe('Your file says 0.6 N·m and 9 in-lb. Those are not the same: 0.6 N·m is 5.3 in-lb. Type the one value to show and choose its unit, or choose no torque.');
    expect(torqueRefused('TORQUE_UNITS_DISAGREE', '0.6 Nm, 1.2 Nm')).toBe('"0.6 Nm, 1.2 Nm" gives two torques that are not the same. Type the one value to show and choose its unit, or choose no torque.');
    // The sentence about a mark in the number looks for it in the number only.
    expect(torqueRefused('TORQUE_UNCLEAR', '6 Nm²')).toBe('"6 Nm²" could be read two ways. Type the value.');
    expect(torqueRefused('TORQUE_UNCLEAR', '1.500 Nm')).toBe('"1.500 Nm" could be read two ways, because of the "." in the number. Type the value.');
  });

  it('the one unit a text names, when it names exactly one this tool knows', () => {
    expect(oneUnitOf('5-7 in-lb')).toBe('in-lb');
    expect(oneUnitOf('0;6 Nm')).toBe('Nm');
    expect(oneUnitOf('0.6 N·m to 0.8 N·m')).toBe('Nm');
    expect(oneUnitOf('06 Nm')).toBe('Nm');
    expect(oneUnitOf('60 cN·m max min')).toBe('cNm');
    expect(oneUnitOf('0.6')).toBeNull();
    expect(oneUnitOf('0.6 Nm (9 in-lb)')).toBeNull();
    expect(oneUnitOf('6 kNm')).toBeNull();
    expect(oneUnitOf('6 kNm or 6 Nm')).toBeNull();
    expect(oneUnitOf('6 nm')).toBeNull();
    expect(oneUnitOf('')).toBeNull();
  });

  it('every note about a refused torque carries it: from a pasted procedure and from a step sheet', () => {
    const pasted = readProcedure(textToBlocks('1. Close the lid. Tighten to 5-7 in-lb.\n2. Fit the fan. Tighten to 0.6 Nm (9 in-lb).\n3. Fit the tray. Tighten to 0.6.'), { name: 'pasted', type: 'text' });
    expect(pasted.notes.filter((note) => note.code.startsWith('TORQUE_')).map((note) => [note.code, note.unit])).toEqual([
      ['TORQUE_RANGE', 'in-lb'],
      ['TORQUE_UNITS_DISAGREE', null],
      ['TORQUE_UNREADABLE', null],
    ]);
    const grid = gridFromRows(
      [
        ['Step', 'Instruction', 'Part name', 'Quantity', 'Torque Nm (in-lb)'],
        ['1', 'Fit the screws', 'Screw', '9', '5-7 in-lb'],
        ['2', 'Fit the lid', 'Lid', '1', '0.6'],
        ['3', 'Fit the fan', 'Fan', '1', '06 Nm'],
        ['4', 'Fit the tray', 'Tray', '1', '6 kNm'],
      ],
      { sheet: 'Steps' },
    );
    const header = findHeader(grid);
    if (!header) throw new Error('no heading row');
    const intake = readStepSheet(grid, mapColumns(grid, header, 'steps'), { name: 'typed.xlsx', type: 'xlsx' });
    expect(intake.notes.filter((note) => note.code.startsWith('TORQUE_')).map((note) => [note.code, note.unit])).toEqual([
      ['TORQUE_RANGE', 'in-lb'],
      ['TORQUE_NO_UNIT', null],
      ['TORQUE_UNCLEAR', 'Nm'],
      ['TORQUE_UNIT_UNKNOWN', null],
    ]);
  });
});
