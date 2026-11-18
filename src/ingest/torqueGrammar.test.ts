// The torque reader reads by a grammar: a torque is written only when what stands round the value
// was accounted for. A Torque cell must be accounted for to the last character; in a sentence the
// value must stand in a form the reader knows, and every other number must be something it knows.
// Everything else is a question. A wrong torque is the worst thing this tool can do.
import { describe, expect, it } from 'vitest';
import { textToBlocks } from './blocks';
import { gridFromRows } from './grid';
import { findHeader, mapColumns } from './headers';
import { torqueRefused } from './noteWords';
import { readProcedure } from './procedure';
import { readStepSheet } from './stepSheet';
import { ACCEPTED, type Want } from './torqueForms';
import { parseTorque, parseTorqueCell, parseTorqueSentence, unitsNamed } from './values';

const wantOf = (list: ReturnType<typeof parseTorque>): (Want | string)[] => list.map((read) => (read.ok ? (read.value.note !== undefined ? [read.value.value, read.value.unit, read.value.note] : [read.value.value, read.value.unit]) : read.code));
const cellCodes = (text: string, hint?: 'Nm') => parseTorqueCell(text, hint).map((read) => (read.ok ? `READ ${read.value.value} ${read.value.unit}` : read.code));
const sentenceCodes = (text: string) => parseTorque(text).map((read) => (read.ok ? `READ ${read.value.value} ${read.value.unit}` : read.code));

describe('the forms the reader accepts', () => {
  it('there are at least 150 of them, each written once', () => {
    expect(ACCEPTED.length).toBeGreaterThanOrEqual(150);
    expect(new Set(ACCEPTED.map((form) => `${form.hint ?? ''}|${form.text}`)).size).toBe(ACCEPTED.length);
  });
  for (const form of ACCEPTED) {
    if (form.cell) {
      it(`a cell ${JSON.stringify(form.text)}${form.hint ? ` under a heading in ${form.hint}` : ''} is ${JSON.stringify(form.cell)}`, () => {
        expect(wantOf(parseTorqueCell(form.text, form.hint))).toEqual(form.cell);
      });
    }
    if (form.sentence) {
      it(`in a sentence, ${JSON.stringify(form.text)} is ${JSON.stringify(form.sentence)}`, () => {
        expect(wantOf(parseTorque(form.text))).toEqual(form.sentence);
      });
    }
  }
});

describe('a Torque cell: every character must be accounted for', () => {
  // Each of these used to be read as a torque, or as two, with nothing asked.
  const asked: [string, string][] = [
    // a slip of one key inside the number
    ['0;6 Nm', 'TORQUE_UNCLEAR'],
    ['0:6 Nm', 'TORQUE_UNCLEAR'],
    ['0"6 Nm', 'TORQUE_UNCLEAR'],
    ['0 , 6 Nm', 'TORQUE_UNCLEAR'],
    ['0=6 Nm', 'TORQUE_UNREADABLE'],
    ['0.\uFEFF6 Nm', 'TORQUE_UNREADABLE'],
    ['0.\u200B6 Nm', 'TORQUE_UNREADABLE'],
    ['1\t500 Nm', 'TORQUE_UNCLEAR'],
    ['1\n500 Nm', 'TORQUE_UNCLEAR'],
    ['1.2 5 Nm', 'TORQUE_UNCLEAR'],
    ['12.5 13 Nm', 'TORQUE_UNCLEAR'],
    ['2.5 3 Nm', 'TORQUE_UNCLEAR'],
    ['0.6 0.8 Nm', 'TORQUE_UNCLEAR'],
    ['0.6, 0.8 Nm', 'TORQUE_UNCLEAR'],
    ['0.6; 0.8 Nm', 'TORQUE_UNCLEAR'],
    ['0.6 | 0.8 Nm', 'TORQUE_UNCLEAR'],
    ['0.6 & 0.8 Nm', 'TORQUE_UNCLEAR'],
    ['3 | 6 Nm', 'TORQUE_UNCLEAR'],
    ['0.6\n0.8 Nm', 'TORQUE_UNCLEAR'],
    ['0.6 → 0.8 Nm', 'TORQUE_UNCLEAR'],
    ['3 → 6 → 9 Nm', 'TORQUE_UNCLEAR'],
    ['0.6 -> 0.8 Nm', 'TORQUE_UNCLEAR'],
    ['0.6 + 0.8 Nm', 'TORQUE_UNREADABLE'],
    ['6 + 1 Nm', 'TORQUE_UNREADABLE'],
    ['6 x 10 Nm', 'TORQUE_UNREADABLE'],
    ['0.6 (0.8) Nm', 'TORQUE_UNREADABLE'],
    ['0.6 [1] Nm', 'TORQUE_UNREADABLE'],
    ['six Nm', 'TORQUE_UNREADABLE'],
    ['Nm 0.6', 'TORQUE_UNREADABLE'],
    ['max.0.8 Nm', 'TORQUE_UNREADABLE'],
    // a range, written any way
    ['0.6 bis 0.8 Nm', 'TORQUE_RANGE'],
    ['0,6 bis 0,8 Nm', 'TORQUE_RANGE'],
    ['0.6 till 0.8 Nm', 'TORQUE_RANGE'],
    ['0.6 until 0.8 Nm', 'TORQUE_RANGE'],
    ['0.6 upto 0.8 Nm', 'TORQUE_RANGE'],
    ['0.6 Nm bis 0.8 Nm', 'TORQUE_RANGE'],
    ['von 0,6 bis 0,8 Nm', 'TORQUE_RANGE'],
    ['0.6 à 0.8 Nm', 'TORQUE_UNREADABLE'],
    ['entre 0,6 et 0,8 Nm', 'TORQUE_UNREADABLE'],
    ['0.6 a 0.8 Nm', 'TORQUE_UNREADABLE'],
    ['0.6 tot 0.8 Nm', 'TORQUE_UNREADABLE'],
    ['0.6 vs 0.8 Nm', 'TORQUE_UNREADABLE'],
    ['0.6 then 0.8 Nm', 'TORQUE_UNREADABLE'],
    ['0.6 Nm (5.3 in-lb) to 0.8 Nm (7.1 in-lb)', 'TORQUE_RANGE'],
    ['0.6 Nm (5.3 in-lb) - 0.8 Nm (7.1 in-lb)', 'TORQUE_RANGE'],
    ['between 0.6 Nm (5.3 in-lb) and 0.8 Nm (7.1 in-lb)', 'TORQUE_RANGE'],
    // the least and the most, whatever stands between them and after the word
    ['Min: 0.6 Nm\nMax: 0.8 Nm', 'TORQUE_RANGE'],
    ['Min: 0.6 Nm / Max: 0.8 Nm', 'TORQUE_RANGE'],
    ['Min: 0.6 Nm, Max: 0.8 Nm', 'TORQUE_RANGE'],
    ['min: 0.6 Nm / max: 0.8 Nm', 'TORQUE_RANGE'],
    ['Min = 0.6 Nm; Max = 0.8 Nm', 'TORQUE_RANGE'],
    ['minimum: 0.6 Nm maximum: 0.8 Nm', 'TORQUE_RANGE'],
    ['lower limit 0.6 Nm upper limit 0.8 Nm', 'TORQUE_RANGE'],
    ['LSL 0.6 Nm USL 0.8 Nm', 'TORQUE_RANGE'],
    ['0.6 Nm (limit 0.8 Nm)', 'TORQUE_UNREADABLE'],
    // a tolerance that is not understood is never a second torque
    ['0.6 Nm tol. 0.05 Nm', 'TORQUE_UNREADABLE'],
    ['0.6 Nm tolerance 0.05 Nm', 'TORQUE_UNREADABLE'],
    ['0.6 Nm +0.05 Nm', 'TORQUE_SIGN'],
    ['5 +0.5 -0.2 Nm', 'TORQUE_SIGN'],
    ['5 Nm ± 0.5 in-lb', 'TORQUE_UNREADABLE'],
    // a value the text itself rules out, or one that used to be
    ['0.6 Nm (not 6 Nm)', 'TORQUE_UNREADABLE'],
    ['0.6 Nm, not 6 Nm', 'TORQUE_UNREADABLE'],
    ['not 0.8 Nm', 'TORQUE_UNREADABLE'],
    ['never 0.8 Nm', 'TORQUE_UNREADABLE'],
    ['do not tighten to 0.8 Nm', 'TORQUE_UNREADABLE'],
    ['0.6 Nm (was 0.8 Nm)', 'TORQUE_UNREADABLE'],
    ['0.6 Nm instead of 0.8 Nm', 'TORQUE_UNREADABLE'],
    ['old: 6 Nm new: 8 Nm', 'TORQUE_UNREADABLE'],
    ['-0.6 Nm', 'TORQUE_SIGN'],
    ['+0.6 Nm', 'TORQUE_SIGN'],
    // two values in one unit
    ['0.6 Nm, 1.2 Nm', 'TORQUE_UNITS_DISAGREE'],
    ['0.6 Nm 0.8 Nm', 'TORQUE_UNITS_DISAGREE'],
    ['3 Nm then 6 Nm', 'TORQUE_UNREADABLE'],
    ['6 Nm after 5 min 6 Nm', 'TORQUE_RANGE'],
    // two units with any words between them
    ['0.6 Nm, which in imperial units is 9 in-lb', 'TORQUE_UNITS_DISAGREE'],
    ['0.6 Nm (in the old units: 9 in-lb)', 'TORQUE_UNITS_DISAGREE'],
    ['0.6 Nm with 9 in-lb', 'TORQUE_UNITS_DISAGREE'],
    // a limit word that is not understood is not dropped
    ['c. 0.6 Nm', 'TORQUE_UNREADABLE'],
    ['appr. 0.6 Nm', 'TORQUE_UNREADABLE'],
    ['nearly 0.6 Nm', 'TORQUE_UNREADABLE'],
    // a turn that is not understood is not dropped
    ['2 Nm, 90°', 'TORQUE_UNREADABLE'],
    ['2 Nm (90°)', 'TORQUE_UNREADABLE'],
    ['2 Nm and 90°', 'TORQUE_RANGE'],
    ['2 Nm / 90°', 'TORQUE_RANGE'],
    ['2 Nm & 90°', 'TORQUE_UNREADABLE'],
    ['2 Nm + 90', 'TORQUE_UNREADABLE'],
    ['2 Nm + 1/4', 'TORQUE_UNREADABLE'],
    ['2 Nm + 2 x 90°', 'TORQUE_UNREADABLE'],
    ['2 Nm + 90–120°', 'TORQUE_UNREADABLE'],
    ['2 Nm + ¼ + ¼ turn', 'TORQUE_UNREADABLE'],
    ['2 Nm then back off 90°', 'TORQUE_UNREADABLE'],
    ['2 Nm + 90° ± 5°', 'TORQUE_UNREADABLE'],
    // words that are not part of a torque
    ['0.6 Nm on the board', 'TORQUE_UNREADABLE'],
    ['4 screws at 0.6 Nm', 'TORQUE_UNREADABLE'],
    ['Step 3: 0.6 Nm', 'TORQUE_UNCLEAR'],
    ['0.6 Nm (see note 3)', 'TORQUE_UNREADABLE'],
    ['6 Nm/rad', 'TORQUE_UNREADABLE'],
    ['0.6 Nm x 2', 'TORQUE_UNREADABLE'],
  ];
  for (const [text, code] of asked) {
    it(`${JSON.stringify(text)}: nothing is read, and the author is asked (${code})`, () => {
      expect(cellCodes(text)).toEqual([code]);
      // Under a heading that gives a unit too: the unit of the heading does not make the cell understood.
      expect(parseTorqueCell(text, 'Nm').some((read) => read.ok)).toBe(false);
      expect(parseTorqueCell(text, 'Nm').length).toBeGreaterThan(0);
    });
  }

  it('a cell gives torques only or refusals only, and an empty cell gives nothing', () => {
    expect(parseTorqueCell('')).toEqual([]);
    expect(parseTorqueCell('   ')).toEqual([]);
    expect(cellCodes('0.6¹ Nm, 0.8 Nm')).toEqual(['TORQUE_UNCLEAR']);
    expect(cellCodes('M3: 0.6 Nm; M4: 1¹ Nm')).toEqual(['TORQUE_UNCLEAR']);
  });

  it('a second torque in a cell needs the thread size it is for', () => {
    expect(cellCodes('M3: 0.6 Nm; M4: 1.2 Nm')).toEqual(['READ 0.6 Nm', 'READ 1.2 Nm']);
    expect(cellCodes('0.6 Nm; 1.2 Nm')).toEqual(['TORQUE_UNITS_DISAGREE']);
    expect(cellCodes('front: 0.6 Nm; rear: 1.2 Nm')).toEqual(['TORQUE_UNREADABLE']);
    expect(cellCodes('A: 0.6 Nm B: 0.8 Nm')).toEqual(['TORQUE_UNREADABLE']);
  });

  it('the sentence about a cell that was not understood shows the whole cell', () => {
    expect(parseTorqueCell('0.6 bis 0.8 Nm')).toEqual([{ ok: false, code: 'TORQUE_RANGE', seen: '0.6 bis 0.8 Nm' }]);
    expect(parseTorqueCell('0;6 Nm')).toEqual([{ ok: false, code: 'TORQUE_UNCLEAR', seen: '0;6 Nm' }]);
    expect(torqueRefused('TORQUE_UNCLEAR', '0;6 Nm')).toBe('"0;6 Nm" could be read two ways, because of the ";" in the number. Type the value.');
    expect(parseTorqueCell('0.6 Nm (not 6 Nm)')).toEqual([{ ok: false, code: 'TORQUE_UNREADABLE', seen: '0.6 Nm (not 6 Nm)' }]);
    expect(torqueRefused('TORQUE_UNREADABLE', '0.6 Nm (not 6 Nm)')).toBe('"0.6 Nm (not 6 Nm)" could not be read as a torque. Type the value and its unit, or choose no torque.');
  });
});

describe('a Torque cell under a heading that gives the unit', () => {
  it('a value with its own unit beside a bare number is compared in the unit of the heading, both ways round', () => {
    expect(cellCodes('0.6 (5.3 in-lb)', 'Nm')).toEqual(['READ 0.6 Nm']);
    expect(cellCodes('0.6 (9 in-lb)', 'Nm')).toEqual(['TORQUE_UNITS_DISAGREE']);
    expect(cellCodes('5.3 in-lb (0.6)', 'Nm')).toEqual(['READ 5.3 in-lb']);
    expect(cellCodes('9 in-lb (0.6)', 'Nm')).toEqual(['TORQUE_UNITS_DISAGREE']);
    expect(cellCodes('9 in-lb [0.6]', 'Nm')).toEqual(['TORQUE_UNITS_DISAGREE']);
    expect(cellCodes('9 in-lb = 0.6', 'Nm')).toEqual(['TORQUE_UNITS_DISAGREE']);
    // With no heading unit the bare number in the bracket is not understood.
    expect(cellCodes('9 in-lb (0.6)')).toEqual(['TORQUE_UNREADABLE']);
  });

  it('a bare number with anything this reader does not understand beside it is asked about', () => {
    for (const text of ['0;6', '0:6', '0.6 0.8', '0.6, 0.8', '0.6 (0.8)', '0.6 bis 0.8', '0.6 x 2', '4 x 0.6', '0.6 → 0.8', '0.6 then 0.8', '0.6\n0.8', '0.6 (3)', '0.6 see note 3', '-0.6', '0.6 front, 0.8 rear', 'A: 0.6 B: 0.8']) {
      const got = parseTorqueCell(text, 'Nm');
      expect(got.length, text).toBe(1);
      expect(got[0]?.ok, text).toBe(false);
    }
  });
});

describe('a heading that names two torque units', () => {
  const columnOf = (heading: string) => {
    const grid = gridFromRows([
      ['Step', 'Instruction', 'Part name', 'Quantity', heading],
      ['1', 'Fit the screws', 'Screw', '9', '0.6'],
      ['2', 'Fit the lid', 'Lid', '1', '0.6 Nm'],
    ]);
    const header = findHeader(grid);
    if (!header) throw new Error('no heading row');
    const map = mapColumns(grid, header, 'steps');
    const intake = readStepSheet(grid, map, { name: 'typed.csv', type: 'csv' });
    return { column: map.columns[4], torque: intake.steps.map((step) => step.torque.map((each) => `${each.value.value} ${each.value.unit}`)), asked: intake.notes.filter((note) => note.code.startsWith('TORQUE_')).map((note) => [note.code, note.message]) };
  };

  it('names them', () => {
    expect(unitsNamed('Torque Nm (in-lb)')).toEqual(['Nm', 'in-lb']);
    expect(unitsNamed('Torque N·m [lbf·in]')).toEqual(['Nm', 'in-lb']);
    expect(unitsNamed('Torque (Nm)')).toEqual(['Nm']);
    expect(unitsNamed('Torque')).toEqual([]);
  });

  for (const heading of ['Torque Nm (in-lb)', 'Torque N·m [lbf·in]', 'Torque (Nm) (in-lb)', 'Torque Nm (ft-lb) (in-lb)', 'Torque (Nm / in-lb)', 'Torque (in-lb) Nm']) {
    it(`"${heading}": the column has no unit and is marked "Please check", and a bare number in it is asked about`, () => {
      const got = columnOf(heading);
      expect(got.column).toMatchObject({ role: 'torque', unsure: true });
      expect(got.column?.unitHint).toBeUndefined();
      expect(got.torque).toEqual([[], ['0.6 Nm']]);
      expect(got.asked).toEqual([['TORQUE_NO_UNIT', 'The torque "0.6" has no unit. Type the value and choose its unit, or choose no torque.']]);
    });
  }

  it('a heading with one unit gives it, as before', () => {
    expect(columnOf('Torque (Nm)')).toMatchObject({ column: { role: 'torque', unitHint: 'Nm', unsure: false }, torque: [['0.6 Nm'], ['0.6 Nm']], asked: [] });
    expect(columnOf('Torque [in-lb]')).toMatchObject({ column: { role: 'torque', unitHint: 'in-lb', unsure: false }, torque: [['0.6 in-lb'], ['0.6 Nm']] });
  });
});

describe('a sentence: a torque is read only where it stands in a form the reader knows', () => {
  it('after "to", "at", "torque", a limit word, an opening bracket, a name and a colon, or at the start', () => {
    for (const text of ['Tighten to 0.6 Nm.', 'Tighten the screws at 0.6 Nm.', 'The torque is 0.6 Nm.', 'Use a torque of 0.6 Nm.', 'Torque: 0.6 Nm', 'Tighten the screws (0.6 Nm).', 'M3: 0.6 Nm']) {
      expect(sentenceCodes(text), text).toEqual(['READ 0.6 Nm']);
    }
    // (Fifth round, R1c and R3: a value alone is a value and nothing else. "for every screw" behind it is no tail of the closed list: asked. It was read in the fourth round.)
    expect(sentenceCodes('0.6 Nm for every screw.')).toEqual(['TORQUE_UNREADABLE']);
  });

  it('anywhere else it is asked about, never passed over and never guessed', () => {
    // (Fifth round, P4: each question shows the whole sentence as it was written, without its closing stop, never a stretch from inside it.)
    const asked: [string, string, string][] = [
      ['Use the 1.5 Nm driver.', 'TORQUE_UNREADABLE', 'Use the 1.5 Nm driver'],
      ['Never use 6 Nm.', 'TORQUE_UNREADABLE', 'Never use 6 Nm'],
      ['The old value was 0.8 Nm.', 'TORQUE_UNREADABLE', 'The old value was 0.8 Nm'],
      ['Fit the screws, 0.6 Nm.', 'TORQUE_UNREADABLE', 'Fit the screws, 0.6 Nm'],
      ['Tighten with 0.6 Nm.', 'TORQUE_UNREADABLE', 'Tighten with 0.6 Nm'],
      ['Step 3 0.6 Nm', 'TORQUE_UNREADABLE', 'Step 3 0.6 Nm'],
      ['Step 3 12 Nm', 'TORQUE_UNREADABLE', 'Step 3 12 Nm'],
      ['3:0.6 Nm', 'TORQUE_UNCLEAR', '3:0.6 Nm'],
    ];
    for (const [text, code, seen] of asked) expect(parseTorque(text), text).toEqual([{ ok: false, code, seen }]);
    expect(parseTorque('(1) 0.6 Nm')).toEqual([{ ok: false, code: 'TORQUE_UNCLEAR', seen: '(1) 0.6 Nm', part: '1) 0.6 Nm' }]);
    // (Fifth round, R1b: a thread size is a label, with a colon or without: "M3 0.6 Nm" is 0.6 N·m for M3. It was asked about in the fourth round.)
    expect(wantOf(parseTorque('M3 0.6 Nm'))).toEqual([[0.6, 'Nm', 'M3']]);
  });

  it('a torque unit from which no torque was read is a question, never silence', () => {
    const orphans: [string, string][] = [
      ['Tighten to six Nm.', 'Tighten to six Nm'],
      ['Tighten to 0.6 (0.8) Nm.', 'Tighten to 0.6 (0.8) Nm'],
      ['Tighten to 0.6 [1] Nm.', 'Tighten to 0.6 [1] Nm'],
      ['Tighten to max.0.8 Nm.', 'Tighten to max.0.8 Nm'],
      ['M10.6 Nm', 'M10.6 Nm'],
      ['M3×0.5 Nm', 'M3×0.5 Nm'],
      ['4x0.6 Nm', '4x0.6 Nm'],
      ['6e-1 Nm', '6e-1 Nm'],
      ['Nm 0.6', 'Nm 0.6'],
    ];
    for (const [text, seen] of orphans) expect(parseTorque(text), text).toEqual([{ ok: false, code: 'TORQUE_UNREADABLE', seen }]);
  });

  it('a size before "to" is passed over, and each named thing has its own torque', () => {
    expect(wantOf(parseTorque('Tighten M3 to 0.6 Nm.'))).toEqual([[0.6, 'Nm']]);
    // (Fifth round, R5: each of two torques keeps the thread size it is for.)
    expect(wantOf(parseTorque('Tighten the M3 to 0.6 Nm and the M4 to 1.2 Nm.'))).toEqual([[0.6, 'Nm', 'M3'], [1.2, 'Nm', 'M4']]);
    expect(wantOf(parseTorque('Tighten the M3x8 screws to 0.6 Nm.'))).toEqual([[0.6, 'Nm']]);
  });

  it('every other number of the sentence must be something the reader knows: a count and its noun, a measure, a named number', () => {
    for (const text of ['Tighten the 9 screws to 0.6 Nm.', 'Tighten the nine (9) screws to 0.6 Nm.', 'Tighten to 0.6 Nm with the 2.5 mm hex key.', 'Tighten the screws in bay 3 to 0.6 Nm.', 'Tighten to 0.6 Nm (4 places).', 'Tighten to 0.6 Nm, then wait 5 minutes.']) {
      expect(sentenceCodes(text), text).toEqual(['READ 0.6 Nm']);
    }
    // (Fifth round, R3: behind the value only a tail of the closed list, or a break and an instruction. These were read in the fourth round.)
    for (const text of ['Tighten to 0.6 Nm, 2 at a time.', 'Tighten to 0.6 Nm at 20 °C.', 'Tighten to 0.6 Nm as in step 4.']) expect(sentenceCodes(text), text).toEqual(['TORQUE_UNREADABLE']);
    const asked: [string, string][] = [
      ['Tighten to 0.6 bis 0.8 Nm.', 'TORQUE_RANGE'],
      ['Tighten to 0;6 Nm.', 'TORQUE_UNCLEAR'],
      ['Tighten to 0.6, 0.8 Nm.', 'TORQUE_UNCLEAR'],
      ['Tighten to 1.2 5 Nm.', 'TORQUE_UNCLEAR'],
      ['Tighten to 5 +0.5 -0.2 Nm.', 'TORQUE_SIGN'],
      ['Tighten to 0.6 Nm 0.8.', 'TORQUE_UNREADABLE'],
      ['Tighten to 0.6 Nm + 90.', 'TORQUE_UNREADABLE'],
      // (Fifth round, P4: numbers of screws or holes before "to" are not a range.)
      ['Tighten the screws in holes 1 to 4 to 0.6 Nm.', 'TORQUE_UNREADABLE'],
      ['Tighten to 0.6 Nm (100%).', 'TORQUE_UNREADABLE'],
      ['Tighten 0.5 0.6 Nm.', 'TORQUE_UNCLEAR'],
    ];
    for (const [text, code] of asked) expect(sentenceCodes(text), text).toEqual([code]);
  });

  it('a word that puts the torque in doubt makes it a question', () => {
    for (const text of ['Do not tighten to 6 Nm.', 'Tighten to 0.6 Nm, not more.', 'Never tighten to 6 Nm.', 'Tighten to 0.6 Nm instead.', 'It was tightened to 0.8 Nm.', 'The old sheet said to 0.8 Nm.', 'Tighten to 0.6 Nm, no torque above that.']) {
      expect(sentenceCodes(text), text).toEqual(['TORQUE_UNREADABLE']);
    }
    // The limit words that hold such a word are one thing, and are kept.
    expect(wantOf(parseTorque('Do not exceed 0.8 Nm.'))).toEqual([[0.8, 'Nm', 'Do not exceed']]);
    expect(wantOf(parseTorque('Tighten to not more than 0.8 Nm.'))).toEqual([[0.8, 'Nm', 'not more than']]);
    // "not over", "never above": the limit would be turned round. Asked.
    for (const text of ['not over 0.8 Nm', 'never over 0.8 Nm', 'not above 0.8 Nm', 'not below 0.5 Nm', 'not under 0.5 Nm']) expect(sentenceCodes(text), text).toEqual(['TORQUE_UNREADABLE']);
  });

  it('a second value with no "to" of its own is the first one said again, or a question', () => {
    expect(wantOf(parseTorque('Tighten to 0.6 Nm, which is 5.3 in-lb.'))).toEqual([[0.6, 'Nm']]);
    // (Fifth round, R3: only the joins the grammar knows stand between a value and its second saying. "which in imperial units is" was read in the fourth round.)
    expect(sentenceCodes('Tighten to 0.6 Nm, which in imperial units is 5.3 in-lb.')).toEqual(['TORQUE_UNREADABLE']);
    expect(parseTorque('Tighten to 0.6 Nm, which in imperial units is 9 in-lb.')).toEqual([{ ok: false, code: 'TORQUE_UNITS_DISAGREE', seen: 'Tighten to 0.6 Nm, which in imperial units is 9 in-lb', part: '0.6 Nm, which in imperial units is 9 in-lb' }]);
    expect(torqueRefused('TORQUE_UNITS_DISAGREE', '0.6 Nm, which in imperial units is 9 in-lb')).toBe('Your file says 0.6 N·m and 9 in-lb. Those are not the same: 0.6 N·m is 5.3 in-lb. Type the one value to show and choose its unit, or choose no torque.');
    expect(sentenceCodes('Tighten to 0.6 Nm (in the old units: 9 in-lb).')).toEqual(['TORQUE_UNITS_DISAGREE']);
    expect(sentenceCodes('Tighten to 0.6 Nm (not 6 Nm).')).toEqual(['TORQUE_UNITS_DISAGREE']);
    expect(sentenceCodes('Tighten to 0.6 Nm, tolerance 0.05 Nm.')).toEqual(['TORQUE_UNITS_DISAGREE']);
    expect(sentenceCodes('Tighten to 0.6 Nm instead of the 0.8 Nm on the old sheet.')).toEqual(['TORQUE_UNITS_DISAGREE']);
    expect(sentenceCodes('0.6 Nm, 1.2 Nm')).toEqual(['TORQUE_UNITS_DISAGREE']);
    expect(sentenceCodes('2 Nm, then 4 Nm')).toEqual(['TORQUE_UNITS_DISAGREE']);
    expect(sentenceCodes('0.9 Nm for the nuts, 5 in-lb for the screws')).toEqual(['TORQUE_UNITS_DISAGREE']);
  });

  it('the least and the most in one sentence are a range, whatever stands between them', () => {
    for (const text of ['Tighten to lower limit 0.6 Nm, upper limit 0.8 Nm.', 'Tighten to at least 0.6 Nm, but the driver must be set to at most 0.8 Nm.', 'Min: 0.6 Nm / Max: 0.8 Nm', 'Tighten to 0.6 max 0.8 Nm.', 'Use more than 0.5 Nm on the board and less than 0.8 Nm on the lid.']) {
      expect(sentenceCodes(text), text).toEqual(['TORQUE_RANGE']);
    }
  });

  it('when one part of a sentence was not understood, nothing is read from the rest of it', () => {
    expect(sentenceCodes('Tighten to 0.6¹ Nm, then check it holds 0.5 Nm.')).toEqual(['TORQUE_UNCLEAR']);
    expect(sentenceCodes('A driver set to 0.6 Nm is in the kit (range 0.2 Nm to 1.5 Nm).')).toEqual(['TORQUE_RANGE']);
    expect(sentenceCodes('½ Nm on the cover, 0.6 Nm on the board')).toEqual(['TORQUE_FRACTION']);
  });

  it('a value that starts a sentence is read only when nothing stands before the sentence on its line', () => {
    // The full stop before it may be the stop of a short form or of a number.
    // (Fifth round, P4: both halves are shown, as the author wrote them.)
    expect(parseTorque('Tighten to appr. 0.6 Nm.')).toEqual([{ ok: false, code: 'TORQUE_UNREADABLE', seen: 'Tighten to appr. 0.6 Nm' }]);
    expect(parseTorque('Tighten to c. 0.6 Nm.')).toEqual([{ ok: false, code: 'TORQUE_UNREADABLE', seen: 'Tighten to c. 0.6 Nm' }]);
    expect(parseTorque('Set it to 0. 6 Nm.')).toEqual([{ ok: false, code: 'TORQUE_UNCLEAR', seen: 'Set it to 0. 6 Nm', part: '0. 6 Nm' }]);
    expect(parseTorque('3. 0.6 Nm')).toEqual([{ ok: false, code: 'TORQUE_UNCLEAR', seen: '3. 0.6 Nm' }]);
    // (Fifth round, R3: "at the front" behind a value is no tail of the closed list.)
    expect(sentenceCodes('0.9 Nm at the front. 5 in-lb at the rear')).toEqual(['TORQUE_UNREADABLE', 'TORQUE_UNREADABLE']);
    // On a line of its own it is read after a finished sentence. (Fifth round, P3: a line that ends in a lead-in, "to", leaves the value
    // open, and "for all screws" behind a value is no tail: both are asked about. They were read in the fourth round.)
    // (After the sixth round's check, decision 5: only behind an instruction that puts fasteners in. "Fit the lid.\n0.6 Nm" expected
    // ['READ 0.6 Nm'].)
    expect(sentenceCodes('Fit the lid.\n0.6 Nm')).toEqual(['TORQUE_CHECK']);
    expect(sentenceCodes('Fit the lid with 4 screws.\n0.6 Nm')).toEqual(['READ 0.6 Nm']);
    expect(sentenceCodes('Tighten to\n0.6 Nm')).toEqual(['TORQUE_UNREADABLE']);
    expect(sentenceCodes('Torque values\n0.6 Nm for all screws')).toEqual(['TORQUE_UNREADABLE']);
    expect(sentenceCodes('Set it to 0.\n6 Nm')).toEqual(['TORQUE_UNCLEAR']);
    expect(sentenceCodes('Set it to 0.6 ±\n0.05 Nm')).toEqual(['TORQUE_UNREADABLE']);
    expect(sentenceCodes('from 0.5 to\n0.7 Nm')).toEqual(['TORQUE_UNREADABLE']);
    expect(sentenceCodes('0.6 à\n0.8 Nm')).toEqual(['TORQUE_UNREADABLE']);
    expect(sentenceCodes('max\n0.8 Nm')).toEqual(['TORQUE_UNREADABLE']);
    expect(sentenceCodes('Max torque:\n0.8 Nm')).toEqual(['TORQUE_UNREADABLE']);
  });

  it('a value that ends its line is asked about when the next line goes on with what belongs to a value', () => {
    for (const text of ['Tighten to 0.8 Nm\nmax', 'Tighten to 2 Nm\n+ 90°', 'Tighten to 0.6 Nm\n± 0.05', 'Tighten to 0.6 Nm\nto 0.8 Nm', 'Tighten to 0.6 Nm\nor 0.8 Nm']) {
      expect(parseTorque(text).every((read) => !read.ok), text).toBe(true);
      expect(parseTorque(text).length, text).toBeGreaterThan(0);
    }
    expect(sentenceCodes('Tighten to 0.6 Nm\nThen fit the lid.')).toEqual(['READ 0.6 Nm']);
    // A limit word or a turn at the start of the next sentence or line may belong to the value: asked, never dropped.
    // (Fifth round, R4: the torque's own sentence was understood, and the line after it may bear on it: "check this torque", kind B.)
    expect(sentenceCodes('Tighten to 0.6 Nm.\nmax 3 turns of the key')).toEqual(['TORQUE_CHECK']);
  });

  it('in a sentence about tightening, a value after "to" with no unit the reader knows is asked about', () => {
    expect(parseTorque('Tighten to 0.6.')).toEqual([{ ok: false, code: 'TORQUE_UNREADABLE', seen: 'Tighten to 0.6' }]);
    expect(parseTorque('Tighten to 0.6 Nxm.')).toEqual([{ ok: false, code: 'TORQUE_UNREADABLE', seen: 'Tighten to 0.6 Nxm' }]);
    expect(parseTorque('Tighten the screws to 6 Nxm.')).toEqual([{ ok: false, code: 'TORQUE_UNREADABLE', seen: 'Tighten the screws to 6 Nxm' }]);
    expect(sentenceCodes('Torque: 6 daNm')).toEqual(['TORQUE_UNREADABLE']);
    // Other things after "to" and "at" are left alone.
    for (const text of ['Tighten to 2 turns.', 'Tighten until the gap is down to 5 mm.', 'Tighten the screws at 4 corners.', 'Tighten the screws in holes 1 to 4.', 'Go to step 4 and tighten the screws.', 'Wait 5 minutes.']) expect(parseTorque(text), text).toEqual([]);
  });

  it('a text with no torque unit in it gives nothing, and a bare number alone has no unit', () => {
    for (const text of ['hand tight', 'Tighten the nine screws.', 'Fit the M3 x 4 mm screws.', 'Use the 2.5 mm hex key.', 'Push in the 16 memory modules.', 'The chassis weighs 60 lbs in total, so lift it with two people.', '850 nm', 'Plug it in. Lbs of force are not needed.']) {
      expect(parseTorque(text), text).toEqual([]);
    }
    expect(parseTorque('0.6')).toEqual([{ ok: false, code: 'TORQUE_NO_UNIT', seen: '0.6' }]);
    expect(parseTorqueSentence('0.6')).toEqual([]);
  });
});

describe('a procedure: the torques of a step are held against each other across its lines', () => {
  const read = (text: string) => {
    const intake = readProcedure(textToBlocks(text), { name: 'pasted', type: 'text' });
    return {
      torque: intake.steps.map((step) => step.torque.map((each) => `${each.value.value} ${each.value.unit}${each.value.note ? ` (${each.value.note})` : ''}`)),
      asked: intake.notes.filter((note) => note.code.startsWith('TORQUE_')).map((note) => [note.code, note.message]),
    };
  };

  it('the least on one line and the most on the next are a range', () => {
    // (The two lines are shown as they stand, one after the other.)
    expect(read('1. Fit the lid.\nMin: 0.6 Nm\nMax: 0.8 Nm')).toEqual({ torque: [[]], asked: [['TORQUE_RANGE', '"Min: 0.6 Nm Max: 0.8 Nm" is a range. Type the one value to show, or choose no torque.']] });
  });

  it('a value on a line of its own after another torque is that torque said again, or a question', () => {
    expect(read('1. Fit the lid. Tighten to 0.6 Nm.\n5.3 in-lb')).toEqual({ torque: [['0.6 Nm']], asked: [] });
    expect(read('1. Fit the lid. Tighten to 0.6 Nm.\n9 in-lb')).toEqual({ torque: [[]], asked: [['TORQUE_UNITS_DISAGREE', 'Your text says 0.6 N·m and 9 in-lb. Those are not the same: 0.6 N·m is 5.3 in-lb. Type the one value to show and choose its unit, or choose no torque.']] });
    // (Sixth round: pasted text is called "your text"; it was 'Your file says ...'.)
    // (Fifth round, R3 and R5: words behind a value that are no tail of the closed list make its line a question (kind A), and then the torque
    // that was understood is not written either: it is asked about (kind B), with that line. In the fourth round "is the same torque" was passed over.)
    expect(read('1. Fit the lid. Tighten to 0.6 Nm.\n5.3 in-lb is the same torque.')).toEqual({
      torque: [[]],
      asked: [
        ['TORQUE_UNREADABLE', '"5.3 in-lb is the same torque" could not be read as a torque. Type the value and its unit, or choose no torque.'],
        ['TORQUE_CHECK', '"Tighten to 0.6 Nm" was read as 0.6 N·m. This step also says "5.3 in-lb is the same torque". Keep 0.6 N·m, type another value and its unit, or remove the torque.'],
      ],
    });
    expect(read('1. Fit the lid.\n0.6 Nm for the short screws.\n\n0.8 Nm for the long screws.')).toEqual({
      torque: [[]],
      asked: [
        // (Sixth round, screens: a line that holds no tightening verb and no torque label is marked "may not be the torque to tighten
        // to", and its sentence asks what the author must decide. It was '"..." could not be read as a torque. Type the value ...'.)
        ['TORQUE_UNREADABLE', 'This sentence names a torque, and the tool cannot tell whether it is the one to tighten to: "0.6 Nm for the short screws". Should the guide show a torque from it?'],
        ['TORQUE_UNREADABLE', 'This sentence names a torque, and the tool cannot tell whether it is the one to tighten to: "0.8 Nm for the long screws". Should the guide show a torque from it?'],
      ],
    });
  });

  it('two named things, each with its own "to", keep their torques', () => {
    // (Fifth round, R5: and each keeps what it is for as its note.)
    expect(read('1. Fit the lid. Tighten the nuts to 0.9 N·m and the screws to 5 in-lb.')).toEqual({ torque: [['0.9 Nm (nuts)', '5 in-lb (screws)']], asked: [] });
    expect(read('1. Fit the lid. Tighten the nuts to 0.9 Nm.\nThen tighten the screws to 0.6 Nm.')).toEqual({ torque: [['0.9 Nm (nuts)', '0.6 Nm (screws)']], asked: [] });
  });

  it('a line break inside a torque is asked about, never read as its last part', () => {
    expect(read('1. Fit the lid. Tighten to 0.\n6 Nm.').torque).toEqual([[]]);
    // (Two things are said of it: "0" after "to" has no unit, and "0. 6 Nm" could be read two ways.)
    expect(read('1. Fit the lid. Tighten to 0.\n6 Nm.').asked.map((each) => each[0])).toEqual(['TORQUE_UNREADABLE', 'TORQUE_UNCLEAR']);
    expect(read('1. Fit the lid. Tighten to 2 Nm\n+ 90° for each screw in turn.').torque).toEqual([[]]);
    // (Fifth round, R4: "check this torque", kind B. The reading is not written until the author answers.)
    expect(read('1. Fit the lid. Tighten to 2 Nm\n+ 90° for each screw in turn.').asked.map((each) => each[0])).toEqual(['TORQUE_CHECK']);
    expect(read('1. Fit the lid. Tighten to 0.8 Nm\nmax. for every screw of the lid.').torque).toEqual([[]]);
  });
});

describe('a limit said after the value with "and" or "or"', () => {
  it('is kept with the value, in a cell and in a sentence: the limit never loses its word', () => {
    for (const [text, note] of [['0.6 Nm and above', 'and above'], ['0.6 Nm and below', 'and below'], ['0.6 Nm or above', 'or above'], ['0.6 Nm and over', 'and over'], ['0.6 Nm or under', 'or under'], ['0.6 Nm or higher', 'or higher'], ['0.6 Nm or lower', 'or lower'], ['0.6 Nm and up', 'and up']] as const) {
      expect(wantOf(parseTorqueCell(text)), text).toEqual([[0.6, 'Nm', note]]);
      expect(wantOf(parseTorque(`Tighten to ${text}.`)), text).toEqual([[0.6, 'Nm', note]]);
    }
    // (A bare number under a heading that gives the unit takes no word with it, as "0.6 max" does not: that is asked.)
    expect(cellCodes('0.6 and above', 'Nm')).toEqual(['TORQUE_UNREADABLE']);
  });

  it('a least and a most said this way are one range', () => {
    expect(cellCodes('0.6 Nm and above, 0.8 Nm and below')).toEqual(['TORQUE_RANGE']);
    expect(sentenceCodes('Tighten to 0.6 Nm or more, 0.8 Nm or under.')).toEqual(['TORQUE_RANGE']);
  });

  it('words that go on after it are a place, and nothing is added to the torque', () => {
    // (Fifth round, R3: behind "and" a clause must begin as an instruction does. "and above the fan fit the cover" is asked about. It was read in the fourth round.)
    expect(sentenceCodes('Tighten to 0.6 Nm and above the fan fit the cover.')).toEqual(['TORQUE_UNREADABLE']);
    expect(wantOf(parseTorque('Tighten to 0.6 Nm and fit the cover above the fan.'))).toEqual([[0.6, 'Nm']]);
    expect(cellCodes('0.6 Nm and above the fan')).toEqual(['TORQUE_UNREADABLE']);
  });
});

describe('a limit word further on in the sentence, where the grammar has no place for it', () => {
  it('makes the value a question: the torque is never written without its limit', () => {
    for (const [text, seen] of [
      ['Tighten to 0.6 Nm as a minimum.', 'Tighten to 0.6 Nm as a minimum'],
      ['Tighten to 0.8 Nm as a maximum.', 'Tighten to 0.8 Nm as a maximum'],
      ['Tighten to 0.8 Nm, which is the maximum.', 'Tighten to 0.8 Nm, which is the maximum'],
      ['Tighten to 0.6 Nm and upwards.', 'Tighten to 0.6 Nm and upwards'],
      ['Tighten to 0.8 Nm (this is the upper limit).', 'Tighten to 0.8 Nm (this is the upper limit)'],
    ] as const) {
      expect(parseTorque(text).map((read) => (read.ok ? read.value : [read.code, read.seen])), text).toEqual([['TORQUE_UNREADABLE', seen]]);
    }
  });

  it('a limit word the grammar does take is kept as before, and a sentence with none is read as before', () => {
    expect(wantOf(parseTorque('Tighten to 0.8 Nm max.'))).toEqual([[0.8, 'Nm', 'max']]);
    expect(wantOf(parseTorque('Tighten to 0.8 Nm (max).'))).toEqual([[0.8, 'Nm', 'max']]);
    expect(wantOf(parseTorque('Tighten the screws to 0.6 Nm and the nuts to 0.9 Nm max.'))).toEqual([[0.6, 'Nm', 'screws'], [0.9, 'Nm', 'nuts, max']]);
    expect(wantOf(parseTorque('Tighten to 0.6 Nm using the torque driver.'))).toEqual([[0.6, 'Nm']]);
    expect(wantOf(parseTorque('Tighten to 0.6 Nm in a cross pattern, then fit the lid.'))).toEqual([[0.6, 'Nm']]);
  });
});
