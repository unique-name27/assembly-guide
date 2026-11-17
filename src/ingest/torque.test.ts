// Torques that used to be guessed: fractions, two units that disagree, a unit cell that disagrees
// with the value cell, least-and-most pairs, a turn after the torque, limits, and a space inside
// a number. Each is now read exactly, kept as written, or asked about. Never worked out.
import { describe, expect, it } from 'vitest';
import { gridFromRows } from './grid';
import { findHeader, mapColumns } from './headers';
import { qtyRefused, torqueRefused } from './noteWords';
import { readStepSheet } from './stepSheet';
import { parseTorque, parseTorqueCell } from './values';

const refusals = (text: string, hint?: 'Nm') => parseTorque(text, hint).map((read) => (read.ok ? `READ ${read.value.value} ${read.value.unit}` : `${read.code}: ${read.seen}`));
const values = (text: string) => parseTorque(text).map((read) => (read.ok ? read.value : read.code));

describe('parseTorque: a fraction is never worked out', () => {
  const fractions: [string, string][] = [
    ['½ Nm', '½ Nm'],
    ['1½ Nm', '1½ Nm'],
    ['¼ Nm', '¼ Nm'],
    ['1 ¾ in-lb', '1 ¾ in-lb'],
    ['3\u20444 Nm', '3\u20444 Nm'],
    ['Tighten to ½ N·m.', '½ N·m'],
  ];
  for (const [text, seen] of fractions) {
    it(`refuses "${text}" and reads no number out of it`, () => {
      // (Fifth round, P4: a question about a sentence shows the whole sentence, without its closing stop; `part` is the value it is about.)
      const whole = text.replace(/\.$/, '');
      expect(parseTorque(text)).toEqual([whole === seen ? { ok: false, code: 'TORQUE_FRACTION', seen } : { ok: false, code: 'TORQUE_FRACTION', seen: whole, part: seen }]);
      expect(parseTorque(text, 'Nm')).toEqual([{ ok: false, code: 'TORQUE_FRACTION', seen }]);
    });
  }

  it('says so in a plain sentence', () => {
    expect(torqueRefused('TORQUE_FRACTION', '½ Nm')).toBe('"½ Nm" is written as a fraction. Type the value with a decimal point, such as 0.5, or remove the torque.');
  });

  it('a fraction that stands with no unit is not a torque, and a fraction typed with a plain slash is still refused', () => {
    expect(parseTorque('Use the ½ inch socket.')).toEqual([]);
    expect(parseTorque('½', 'Nm')).toEqual([{ ok: false, code: 'TORQUE_UNREADABLE', seen: '½' }]);
    expect(refusals('1/2 Nm')).toEqual(['TORQUE_RANGE: 1/2 Nm']);
  });

  it('a torque beside a fraction is not read: nothing is written from a sentence that was not fully understood', () => {
    expect(refusals('½ Nm on the cover, 0.6 Nm on the board')).toEqual(['TORQUE_FRACTION: ½ Nm on the cover, 0.6 Nm on the board']);
  });
});

describe('parseTorque: one torque said in two units', () => {
  const agree = ['0.6 Nm, 5.3 in-lb', '0.6 Nm; 5.3 in-lb', '0.6 Nm [5.3 in-lb]', '0.6 Nm = 5.3 in-lb', '0.6 N·m (5.3 in-lb)', '0.6 Nm / 5.3 in-lb', '0.6 Nm i.e. 5.3 in-lb'];
  for (const text of agree) {
    it(`"${text}" is one torque, in the first unit`, () => {
      expect(values(text)).toEqual([{ value: 0.6, unit: 'Nm' }]);
    });
  }
  const disagree = ['0.6 Nm, 9 in-lb', '0.6 Nm; 9 in-lb', '0.6 Nm [9 in-lb]', '0.6 Nm = 9 in-lb', '0.6 Nm (9 in-lb)', '0.6 Nm / 9 in-lb'];
  for (const text of disagree) {
    it(`"${text}" is refused: the two are not the same`, () => {
      expect(parseTorque(text)).toEqual([{ ok: false, code: 'TORQUE_UNITS_DISAGREE', seen: text }]);
      expect(torqueRefused('TORQUE_UNITS_DISAGREE', text)).toBe('Your file says 0.6 N·m and 9 in-lb. Those are not the same: 0.6 N·m is 5.3 in-lb. Type the one value to show and choose its unit, or remove the torque.');
    });
  }

  it('the one torque covers both readings in the text', () => {
    expect(parseTorque('0.6 Nm [5.3 in-lb]')).toEqual([{ ok: true, value: { value: 0.6, unit: 'Nm' }, rule: 'torque.value-unit', from: 0, to: 18 }]);
  });

  it('two torques of two things, with words between them, stay two, and each keeps what it is for (fifth round, R5)', () => {
    expect(values('Tighten the nuts to 0.9 N·m and the screws to 5 in-lb.')).toEqual([
      { value: 0.9, unit: 'Nm', note: 'nuts' },
      { value: 5, unit: 'in-lb', note: 'screws' },
    ]);
    // Two values in one unit with nothing that says what each is for: asked, never two torques.
    expect(values('0.6 Nm, 1.2 Nm')).toEqual(['TORQUE_UNITS_DISAGREE']);
  });
});

describe('parseTorque: the least and the most are a range', () => {
  const ranges = ['0.6 Nm min, 0.8 Nm max', '0.6 Nm min / 0.8 Nm max', '0.6 Nm (min) 0.8 Nm (max)', 'min 0.6 Nm, max 0.8 Nm', 'min 0.5 max 0.7 Nm', '0.8 Nm max, 0.6 Nm min', 'at least 0.6 Nm and at most 0.8 Nm'];
  for (const text of ranges) {
    it(`"${text}" is refused as a range, whole`, () => {
      expect(parseTorque(text)).toEqual([{ ok: false, code: 'TORQUE_RANGE', seen: text }]);
    });
  }
});

describe('parseTorque: what stands with the value is kept as written, or asked about', () => {
  const kept: [string, number, string][] = [
    ['max 0.8 Nm', 0.8, 'max'],
    ['max. 0.8 Nm', 0.8, 'max.'],
    ['0.8 Nm max', 0.8, 'max'],
    ['Tighten to 0.8 Nm max.', 0.8, 'max'],
    ['maximum 0.8 Nm', 0.8, 'maximum'],
    ['min 0.5 Nm', 0.5, 'min'],
    ['up to 0.8 Nm', 0.8, 'up to'],
    ['at least 0.5 Nm', 0.5, 'at least'],
    ['approx. 0.6 Nm', 0.6, 'approx.'],
    ['about 0.6 Nm', 0.6, 'about'],
    ['2 Nm + 90°', 2, '+ 90°'],
    ['2 Nm +90 °', 2, '+ 90°'],
    ['2 Nm + 90 degrees', 2, '+ 90 degrees'],
    ['0.6 ± 0.05 Nm max', 0.6, '± 0.05, max'],
  ];
  for (const [text, value, note] of kept) {
    it(`"${text}" is ${value} with the note "${note}"`, () => {
      expect(values(text)).toEqual([{ value, unit: 'Nm', note }]);
    });
  }
  const signs = ['< 0.8 Nm', '<0.8 Nm', '> 0.5 Nm', '≤ 0.8 Nm', '≥ 0.5 Nm', '~ 0.6 Nm', '≈0.6 Nm'];
  for (const text of signs) {
    it(`"${text}" is asked about: a sign is not read`, () => {
      expect(parseTorque(text)).toEqual([{ ok: false, code: 'TORQUE_SIGN', seen: text }]);
    });
  }
  for (const text of ['>= 0.5 Nm', '<= 0.8 Nm']) {
    it(`"${text}" is asked about too`, () => {
      expect(parseTorque(text)).toEqual([{ ok: false, code: 'TORQUE_SIGN', seen: text }]);
    });
  }
  it('the head of an arrow in front of a value is not a sign', () => {
    // (Fifth round, R1b: the thread size of a label stays with its torque.)
    expect(values('M3 screws -> 0.6 Nm')).toEqual([{ value: 0.6, unit: 'Nm', note: 'M3' }]);
    expect(values('M3 screws => 0.6 Nm')).toEqual([{ value: 0.6, unit: 'Nm', note: 'M3' }]);
  });
  it('says so in a plain sentence', () => {
    expect(torqueRefused('TORQUE_SIGN', '< 0.8 Nm')).toBe('"< 0.8 Nm" has a sign in front of the value that this tool does not read. Type the one value to show, or remove the torque.');
  });
});

describe('parseTorque: a space inside a number', () => {
  it('"1 500 Nm" is refused whole, never read as 500', () => {
    expect(parseTorque('1 500 Nm')).toEqual([{ ok: false, code: 'TORQUE_UNCLEAR', seen: '1 500 Nm' }]);
    expect(parseTorque('Tighten to 12 000 cNm.')).toEqual([{ ok: false, code: 'TORQUE_UNCLEAR', seen: 'Tighten to 12 000 cNm', part: '12 000 cNm' }]);
    expect(torqueRefused('TORQUE_UNCLEAR', '1 500 Nm')).toBe('"1 500 Nm" could be read two ways, because of the space in the number. Type the value.');
    expect(torqueRefused('TORQUE_UNCLEAR', '1,000 Nm')).toBe('"1,000 Nm" could be read two ways, because of the comma. Type the value.');
  });
  it('a count before a torque is not part of it', () => {
    expect(values('Tighten the 9 screws to 0.6 Nm.')).toEqual([{ value: 0.6, unit: 'Nm' }]);
    // A number straight before the value, with only a space between, is never passed over: "1.2 5 Nm" must not be read as 5.
    // (Fifth round, R1: "Step 3" is no label of the closed list, with a colon or without. Both are asked about, whole.)
    expect(parseTorque('Step 3 0.6 Nm')).toEqual([{ ok: false, code: 'TORQUE_UNREADABLE', seen: 'Step 3 0.6 Nm' }]);
    expect(values('Step 3: 0.6 Nm')).toEqual(['TORQUE_UNREADABLE']);
  });
});

describe('a step sheet: the Torque cell and the Torque unit cell', () => {
  const sheet = (torque: string, unit: string, heading = 'Torque') => {
    const grid = gridFromRows(
      [
        ['Step', 'Instruction', 'Part name', 'Quantity', heading, 'Torque unit'],
        ['1', 'Fit the screws', 'Screw', '9', torque, unit],
      ],
      { sheet: 'Steps' },
    );
    const header = findHeader(grid);
    if (!header) throw new Error('no heading row');
    const intake = readStepSheet(grid, mapColumns(grid, header, 'steps'), { name: 'typed.xlsx', type: 'xlsx' });
    return { torque: intake.steps[0]?.torque.map((each) => `${each.value.value} ${each.value.unit}${each.value.note ? ` (${each.value.note})` : ''}`), notes: intake.notes.filter((note) => note.code.startsWith('TORQUE_')).map((note) => [note.code, note.level, note.message, note.line]) };
  };

  it('a bare number takes the unit of the unit cell, and a cell with its own unit that agrees is read', () => {
    expect(sheet('0.6', 'Nm')).toEqual({ torque: ['0.6 Nm'], notes: [] });
    expect(sheet('60', 'cNm')).toEqual({ torque: ['60 cNm'], notes: [] });
    expect(sheet('0.6 Nm', 'N·m')).toEqual({ torque: ['0.6 Nm'], notes: [] });
    expect(sheet('0.6 Nm', '')).toEqual({ torque: ['0.6 Nm'], notes: [] });
  });

  const disagree: [string, string][] = [
    ['0.6 Nm', 'cNm'],
    ['60 cNm', 'Nm'],
    ['0.6 Nm', 'in-lb'],
  ];
  for (const [torque, unit] of disagree) {
    it(`"${torque}" with the unit cell "${unit}": nothing is written, and the author is asked`, () => {
      expect(sheet(torque, unit)).toEqual({ torque: [], notes: [['TORQUE_UNITS_DISAGREE', 'check', `The torque says "${torque}", but the Torque unit column says "${unit}". Type the value and its unit, or remove the torque.`, 'r:Steps!2']] });
    });
  }

  it('a fraction, a least-and-most pair and two units that disagree are each asked about, under a heading with a unit too', () => {
    expect(sheet('½ Nm', '', 'Torque (Nm)')).toEqual({ torque: [], notes: [['TORQUE_FRACTION', 'check', '"½ Nm" is written as a fraction. Type the value with a decimal point, such as 0.5, or remove the torque.', 'r:Steps!2']] });
    expect(sheet('1½', '', 'Torque (Nm)').torque).toEqual([]);
    expect(sheet('1½', '', 'Torque (Nm)').notes.map((note) => note[0])).toEqual(['TORQUE_UNREADABLE']);
    expect(sheet('0.6 Nm min, 0.8 Nm max', '')).toEqual({ torque: [], notes: [['TORQUE_RANGE', 'check', '"0.6 Nm min, 0.8 Nm max" is a range. Type the one value to show, or remove the torque.', 'r:Steps!2']] });
    expect(sheet('0.6 Nm, 9 in-lb', '')).toEqual({ torque: [], notes: [['TORQUE_UNITS_DISAGREE', 'check', 'Your file says 0.6 N·m and 9 in-lb. Those are not the same: 0.6 N·m is 5.3 in-lb. Type the one value to show and choose its unit, or remove the torque.', 'r:Steps!2']] });
    expect(sheet('1 500 Nm', '').notes.map((note) => note[0])).toEqual(['TORQUE_UNCLEAR']);
  });

  it('a turn after the torque and a limit are kept with it', () => {
    expect(sheet('2 Nm + 90°', '')).toEqual({ torque: ['2 Nm (+ 90°)'], notes: [] });
    expect(sheet('max 0.8 Nm', '')).toEqual({ torque: ['0.8 Nm (max)'], notes: [] });
  });
});

// ---- the second round: nothing is written from a number this reader does not fully understand ----

const unclear = (text: string) => [{ ok: false, code: 'TORQUE_UNCLEAR', seen: text }];
const range = (text: string) => [{ ok: false, code: 'TORQUE_RANGE', seen: text }];
const disagree = (text: string) => [{ ok: false, code: 'TORQUE_UNITS_DISAGREE', seen: text }];

describe('parseTorque: digits are read from plain and full-width digits only', () => {
  const touched = [
    '0·6 Nm', '0⋅6 Nm', '0•6 Nm', '0.6¹ Nm', '0.6² Nm', '6² Nm', '① Nm', '²5 Nm', "1'500 Nm", '1’500 Nm', '1‘500 Nm', '1`500 Nm', '1 50 Nm', '15 00 Nm', '1 500.5 Nm', '.6 Nm', '1.2.3 Nm', '12,000.5 Nm', '٦ Nm',
    // a footnote mark between the number and its unit, and a number glued to the one before by a mark that is not understood
    '0.6* Nm', '0.6† Nm', '6‡ Nm', '0*6 Nm', '0|6 Nm', '4×0.6 Nm', '3#6 Nm', '90°2 Nm',
  ];
  for (const text of touched) {
    it(`"${text}" is refused whole, and no number is read out of it`, () => {
      expect(parseTorque(text)).toEqual(unclear(text));
      expect(parseTorque(text, 'Nm')).toEqual(unclear(text));
    });
  }

  it('the same inside a sentence, with the place it stands at', () => {
    const inSentence = (whole: string, part: string) => [{ ok: false, code: 'TORQUE_UNCLEAR', seen: whole, part }];
    expect(parseTorque('Tighten to 0.6¹ Nm.')).toEqual(inSentence('Tighten to 0.6¹ Nm', '0.6¹ Nm'));
    expect(parseTorque('Tighten to 0·6 Nm.')).toEqual(inSentence('Tighten to 0·6 Nm', '0·6 Nm'));
    expect(parseTorque("Tighten the bolts to 1'500 Nm, then check.")).toEqual(inSentence("Tighten the bolts to 1'500 Nm, then check", "1'500 Nm"));
    expect(parseTorque('Step 3 12 Nm')).toEqual([{ ok: false, code: 'TORQUE_UNREADABLE', seen: 'Step 3 12 Nm' }]);
  });

  it('a bare number with such a mark is not a number either, also under a heading with a unit', () => {
    for (const text of ['0.6¹', '6²', '0·6', "1'500", '1 500', '①']) expect(parseTorque(text, 'Nm'), text).toEqual([{ ok: false, code: 'TORQUE_UNREADABLE', seen: text }]);
  });

  it('full-width digits and letters are read, with the places of the text as it was written', () => {
    expect(parseTorque('０．６ Nm')).toEqual([{ ok: true, value: { value: 0.6, unit: 'Nm' }, rule: 'torque.value-unit', from: 0, to: 6 }]);
    expect(parseTorque('０．６\u3000Ｎｍ')).toEqual([{ ok: true, value: { value: 0.6, unit: 'Nm' }, rule: 'torque.value-unit', from: 0, to: 6 }]);
    expect(parseTorque('０．６', 'Nm')).toEqual([{ ok: true, value: { value: 0.6, unit: 'Nm' }, rule: 'torque.heading-unit', from: 0, to: 3 }]);
    expect(values('0.6\u00A0Nm')).toEqual([{ value: 0.6, unit: 'Nm' }]);
  });

  it('a mark after the unit does not touch the number, and a number that starts "0." after a count starts anew', () => {
    expect(values('0.6 Nm¹')).toEqual([{ value: 0.6, unit: 'Nm' }]);
    expect(values('"0.6 Nm"')).toEqual([{ value: 0.6, unit: 'Nm' }]);
    // What stands before a colon or an equals sign after a name is another thing; so is a count with "x" after it.
    expect(values('Torque:0.6 Nm')).toEqual([{ value: 0.6, unit: 'Nm' }]);
    expect(values('M3: 0.6 Nm')).toEqual([{ value: 0.6, unit: 'Nm', note: 'M3' }]);
    // (Fifth round, R1: a letter and an equals sign, "Step 3:" and a count with "x" are no label of the closed list: asked. They were read in the fourth round.)
    for (const text of ['T=0.6 Nm', 'Step 3: 0.6 Nm', '4 × 0.6 Nm', '4 x 0.6 Nm']) expect(values(text), text).toEqual(['TORQUE_UNREADABLE']);
    // A number in brackets or before a colon, with nothing that names it, is not passed over: the value is asked about.
    expect(parseTorque('(1) 0.6 Nm')).toEqual([{ ok: false, code: 'TORQUE_UNCLEAR', seen: '(1) 0.6 Nm', part: '1) 0.6 Nm' }]);
    expect(parseTorque('(1)0.6 Nm')).toEqual([{ ok: false, code: 'TORQUE_UNCLEAR', seen: '(1)0.6 Nm', part: '1)0.6 Nm' }]);
    expect(parseTorque('3:0.6 Nm')).toEqual(unclear('3:0.6 Nm'));
    // The tail of a name is no torque, but the unit that stands with it is asked about: never silence where a torque unit stands.
    for (const text of ['M10.6 Nm', 'M3×0.5 Nm', 'v1.2.3 Nm', '4x0.6 Nm']) expect(parseTorque(text), text).toEqual([{ ok: false, code: 'TORQUE_UNREADABLE', seen: text }]);
  });

  it('a point and exactly three digits is one and a half to one reader and fifteen hundred to another; a space after the point is no better', () => {
    for (const text of ['1.500 Nm', '2.500 in-lb', '12.000 cNm', '0. 6 Nm', '0, 6 Nm', '1. 5 Nm']) expect(parseTorque(text), text).toEqual(unclear(text));
    expect(parseTorque('1.500', 'Nm')).toEqual(unclear('1.500'));
    expect(values('0.600 Nm')).toEqual([{ value: 0.6, unit: 'Nm' }]);
    expect(values('1.50 Nm')).toEqual([{ value: 1.5, unit: 'Nm' }]);
    expect(values('1.5000 Nm')).toEqual([{ value: 1.5, unit: 'Nm' }]);
    expect(parseTorque('3. 0.6 Nm')).toEqual(unclear('3. 0.6 Nm'));
    expect(torqueRefused('TORQUE_UNCLEAR', '1.500 Nm')).toBe('"1.500 Nm" could be read two ways, because of the "." in the number. Type the value.');
  });

  it('says which mark it was, in a plain sentence', () => {
    expect(torqueRefused('TORQUE_UNCLEAR', '0·6 Nm')).toBe('"0·6 Nm" could be read two ways, because of the "·" in the number. Type the value.');
    expect(torqueRefused('TORQUE_UNCLEAR', '0.6¹ Nm')).toBe('"0.6¹ Nm" could be read two ways, because of the "¹" in the number. Type the value.');
    expect(torqueRefused('TORQUE_UNCLEAR', "1'500 Nm")).toBe('"1\'500 Nm" could be read two ways, because of the "\'" in the number. Type the value.');
    expect(torqueRefused('TORQUE_UNCLEAR', '1 50 Nm')).toBe('"1 50 Nm" could be read two ways, because of the space in the number. Type the value.');
    expect(torqueRefused('TORQUE_UNCLEAR', '.6 Nm')).toBe('".6 Nm" could be read two ways, because of the "." in the number. Type the value.');
  });
});

describe('parseTorque: every way to write the least and the most is a range', () => {
  const ranges = [
    'min 0.6 / max 0.8 Nm',
    'min. 0.6 / max. 0.8 Nm',
    'min 0.6 Nm / max 0.8 Nm',
    'min. 0.6 Nm max. 0.8 Nm',
    '0.6 ÷ 0.8 Nm',
    '0.6 through 0.8 Nm',
    '0.6...0.8 Nm',
    '0.6…0.8 Nm',
    '0.6 Nm … 0.8 Nm',
    '0.6 Nm..0.8 Nm',
    '0.6 ~ 0.8 Nm',
    '0.6 Nm up to 0.8 Nm',
    '0.6 − 0.8 Nm',
    '½ - 1 Nm',
    'more than 0.5 Nm and less than 0.8 Nm',
    'over 0.5 Nm, under 0.8 Nm',
    'not less than 0.5 Nm, not to exceed 0.8 Nm',
    '0.6 Nm < T < 0.8 Nm',
    '0.6 Nm < 0.8 Nm',
  ];
  for (const text of ranges) {
    it(`"${text}" is refused as a range, whole`, () => {
      expect(parseTorque(text)).toEqual(range(text));
    });
  }
  it('"0.6 Nm min. 0.8 Nm max." is a range: "min." is the word of the value before it, not of the one after', () => {
    expect(parseTorque('0.6 Nm min. 0.8 Nm max.')).toEqual(range('0.6 Nm min. 0.8 Nm max'));
    expect(parseTorque('Tighten to 0.6 Nm min. 0.8 Nm max.')).toEqual([{ ok: false, code: 'TORQUE_RANGE', seen: 'Tighten to 0.6 Nm min. 0.8 Nm max', part: '0.6 Nm min. 0.8 Nm max' }]);
  });
});

describe('parseTorque: two values in different units, joined by anything', () => {
  const joins = [', i.e. ', ': ', ' → ', ' -> ', ' => ', ' equals ', ' | ', ' & ', ' or ', ' = ', ' ≈ ', ', ', '; ', ' / ', ' (', ' [', ' which is ', ' that is ', ', or ', ' — i.e. ', '\n', ' '];
  for (const join of joins) {
    const close = join.endsWith('(') ? ')' : join.endsWith('[') ? ']' : '';
    it(`"0.6 Nm${join.replace('\n', '\\n')}9 in-lb${close}" is refused: the two are not the same`, () => {
      const text = `0.6 Nm${join}9 in-lb${close}`;
      expect(parseTorqueCell(text)).toEqual(disagree(text));
      // In running text a line break ends the sentence: the two are then held against each other as two lines of one step.
      // (The two lines are shown as they stand, one after the other.)
      expect(parseTorque(text)).toEqual(disagree(join === '\n' ? '0.6 Nm 9 in-lb' : text));
      expect(torqueRefused('TORQUE_UNITS_DISAGREE', text)).toBe('Your file says 0.6 N·m and 9 in-lb. Those are not the same: 0.6 N·m is 5.3 in-lb. Type the one value to show and choose its unit, or remove the torque.');
    });
    it(`"0.6 Nm${join.replace('\n', '\\n')}5.3 in-lb${close}" is one torque, in the first unit, over the whole stretch`, () => {
      const text = `0.6 Nm${join}5.3 in-lb${close}`;
      expect(parseTorqueCell(text)).toEqual([{ ok: true, value: { value: 0.6, unit: 'Nm' }, rule: 'torque.value-unit', from: 0, to: text.length }]);
      expect(parseTorque(text)).toEqual([{ ok: true, value: { value: 0.6, unit: 'Nm' }, rule: 'torque.value-unit', from: 0, to: join === '\n' ? 6 : text.length }]);
    });
  }

  it('in a sentence too', () => {
    expect(values('Tighten to 0.6 Nm, i.e. 5.3 in-lb.')).toEqual([{ value: 0.6, unit: 'Nm' }]);
    expect(parseTorque('Tighten to 0.6 Nm, i.e. 9 in-lb now.')).toEqual([{ ok: false, code: 'TORQUE_UNITS_DISAGREE', seen: 'Tighten to 0.6 Nm, i.e. 9 in-lb now', part: '0.6 Nm, i.e. 9 in-lb' }]);
  });

  it('three units: one torque when all agree, else one question about the whole', () => {
    expect(parseTorque('0.6 Nm, 5.3 in-lb, 0.44 ft-lb')).toEqual([{ ok: true, value: { value: 0.6, unit: 'Nm' }, rule: 'torque.value-unit', from: 0, to: 29 }]);
    expect(values('0.6 Nm / 5.3 in-lb / 0.44 ft-lb')).toEqual([{ value: 0.6, unit: 'Nm' }]);
    expect(values('0.6 Nm (5.3 in-lb, 0.44 ft-lb)')).toEqual([{ value: 0.6, unit: 'Nm' }]);
    expect(parseTorque('0.6 Nm, 9 in-lb, 0.44 ft-lb')).toEqual(disagree('0.6 Nm, 9 in-lb, 0.44 ft-lb'));
    expect(parseTorque('0.6 Nm / 9 in-lb / 0.44 ft-lb')).toEqual(disagree('0.6 Nm / 9 in-lb / 0.44 ft-lb'));
    expect(parseTorque('0.6 Nm, 5.3 in-lb, 9 ft-lb')).toEqual(disagree('0.6 Nm, 5.3 in-lb, 9 ft-lb'));
    expect(torqueRefused('TORQUE_UNITS_DISAGREE', '0.6 Nm, 5.3 in-lb, 9 ft-lb')).toBe('Your file says 0.6 N·m and 9 ft-lb. Those are not the same: 0.6 N·m is 0.44 ft-lb. Type the one value to show and choose its unit, or remove the torque.');
  });

  it('a limit said with either of the two is kept; "approx." about the second is not put on the first', () => {
    expect(values('max 0.6 Nm, 5.3 in-lb')).toEqual([{ value: 0.6, unit: 'Nm', note: 'max' }]);
    expect(values('0.6 Nm, 5.3 in-lb max')).toEqual([{ value: 0.6, unit: 'Nm', note: 'max' }]);
    expect(values('0.6 Nm (approx. 5.3 in-lb)')).toEqual([{ value: 0.6, unit: 'Nm' }]);
    expect(parseTorque('0.6 Nm (approx. 9 in-lb)')).toEqual(disagree('0.6 Nm (approx. 9 in-lb)'));
  });

  it('a word or two between them that starts nothing new still joins them; "and the screws to" does not', () => {
    for (const text of ['0.6 Nm (imperial: 9 in-lb)', '0.6 Nm bzw. 9 in-lb', '0.6 Nm x 9 in-lb', '0.6 Nm metric / 9 in-lb imperial']) expect(parseTorqueCell(text).map((read) => (read.ok ? 'read' : read.code)), text).toEqual(['TORQUE_UNITS_DISAGREE']);
    for (const text of ['0.6 Nm (imperial: 9 in-lb)', '0.6 Nm x 9 in-lb', '0.6 Nm metric / 9 in-lb imperial']) expect(parseTorque(text).map((read) => (read.ok ? 'read' : read.code)), text).toEqual(['TORQUE_UNITS_DISAGREE']);
    // (Fifth round, R3: a bracket behind a value is one the grammar knows, or the value is asked about. "(imperial: 5.3 in-lb)" was read in the fourth round.)
    expect(values('0.6 Nm (imperial: 5.3 in-lb)')).toEqual(['TORQUE_UNREADABLE']);
    // Each named thing with a "to" of its own keeps its torque.
    expect(parseTorque('Tighten the nuts to 0.9 N·m and the screws to 5 in-lb.').map((read) => read.ok)).toEqual([true, true]);
    // (Fifth round, R5: two torques that do not say what each is for are asked about. They were written as two in the fourth round.)
    expect(values('Tighten to 5 in-lb and then to 0.9 Nm.')).toEqual(['TORQUE_UNITS_DISAGREE']);
    // A second value with no "to" of its own is held against the first, whatever the words between: here the two are not the same.
    for (const text of ['0.9 Nm for the nuts, 5 in-lb for the screws', '0.9 Nm on the board; 5 in-lb on the lid']) {
      expect(parseTorque(text).map((read) => (read.ok ? 'read' : read.code)), text).toEqual(['TORQUE_UNITS_DISAGREE']);
    }
    // And a value that starts a sentence after another sentence on its line is asked about: the full stop before it may not be the end of a sentence.
    // (Fifth round, R3: "at the front" behind a value is no tail of the closed list, so neither sentence is read.)
    expect(parseTorque('0.9 Nm at the front. 5 in-lb at the rear').map((read) => (read.ok ? 'read' : read.code))).toEqual(['TORQUE_UNREADABLE', 'TORQUE_UNREADABLE']);
  });

  it('the same unit twice in a bracket must be the same value', () => {
    expect(values('0.6 Nm (0.6 Nm)')).toEqual([{ value: 0.6, unit: 'Nm' }]);
    expect(parseTorque('0.6 Nm (0.8 Nm)')).toEqual(disagree('0.6 Nm (0.8 Nm)'));
    expect(torqueRefused('TORQUE_UNITS_DISAGREE', '0.6 Nm (0.8 Nm)')).toBe('"0.6 Nm (0.8 Nm)" gives two torques that are not the same. Type the one value to show and choose its unit, or remove the torque.');
  });
});

describe('parseTorque: a bare number under a heading that gives the unit, then the same again with its own unit', () => {
  it('is held against it like any other pair', () => {
    expect(parseTorque('0.6 (5.3 in-lb)', 'Nm')).toEqual([{ ok: true, value: { value: 0.6, unit: 'Nm' }, rule: 'torque.heading-unit', from: 0, to: 15 }]);
    expect(parseTorque('0.6 (9 in-lb)', 'Nm')).toEqual(disagree('0.6 (9 in-lb)'));
    expect(parseTorque('0.6 [9 in-lb]', 'Nm')).toEqual(disagree('0.6 [9 in-lb]'));
    expect(parseTorque('0.6, i.e. 9 in-lb', 'Nm')).toEqual(disagree('0.6, i.e. 9 in-lb'));
    expect(parseTorque('0.6 = 9 in-lb', 'Nm')).toEqual(disagree('0.6 = 9 in-lb'));
    expect(parseTorque('0.6 / 9 in-lb', 'Nm')).toEqual(range('0.6 / 9 in-lb'));
    expect(parseTorque('0.6 max (5.3 in-lb)', 'Nm')).toMatchObject([{ ok: true, value: { value: 0.6, unit: 'Nm', note: 'max' }, rule: 'torque.heading-unit' }]);
    // The heading's unit and the bracket's are the same unit: the two numbers must be the same.
    expect(parseTorque('0.6 (0.8 Nm)', 'Nm')).toEqual(disagree('0.6 (0.8 Nm)'));
  });
  it('a tolerance, a limit and a turn that stand with the bare number are kept with it', () => {
    expect(parseTorque('0.6 ± 0.05 (5.3 in-lb)', 'Nm')).toMatchObject([{ ok: true, value: { value: 0.6, unit: 'Nm', note: '± 0.05' }, rule: 'torque.heading-unit' }]);
    expect(parseTorque('2 + 90° (18 in-lb)', 'Nm')).toMatchObject([{ ok: true, value: { value: 2, unit: 'Nm', note: '+ 90°' }, rule: 'torque.heading-unit' }]);
  });
  it('a number at the start that the rest does not say again: nothing is read out of the cell, in a sentence the count is passed over', () => {
    for (const text of ['4 screws at 0.6 Nm', '0.6 x 2 (5.3 in-lb)', '2 passes, 0.6 Nm']) expect(parseTorque(text, 'Nm'), text).toEqual([{ ok: false, code: 'TORQUE_UNREADABLE', seen: text }]);
    expect(values('4 screws at 0.6 Nm')).toEqual([{ value: 0.6, unit: 'Nm' }]);
    // The cell's own value with its unit, and nothing in front of it, is read as ever.
    expect(parseTorque('0.6 Nm (5.3 in-lb)', 'Nm')).toMatchObject([{ ok: true, value: { value: 0.6, unit: 'Nm' }, rule: 'torque.value-unit' }]);
    expect(parseTorque('M3: 0.6 Nm', 'Nm')).toMatchObject([{ ok: true, value: { value: 0.6, unit: 'Nm' } }]);
  });
});

describe('parseTorque: the same value twice, values run together, and what stands behind a bracket', () => {
  it('the same value in the same unit again is one torque, not two', () => {
    expect(values('0.6 Nm, 0.6 Nm')).toEqual([{ value: 0.6, unit: 'Nm' }]);
    expect(values('0.6 Nm (5.3 in-lb), 0.6 Nm')).toEqual([{ value: 0.6, unit: 'Nm' }]);
    expect(parseTorque('0.6 Nm, 1.2 Nm')).toEqual(disagree('0.6 Nm, 1.2 Nm'));
    expect(torqueRefused('TORQUE_UNITS_DISAGREE', '0.6 Nm, 1.2 Nm')).toBe('"0.6 Nm, 1.2 Nm" gives two torques that are not the same. Type the one value to show and choose its unit, or remove the torque.');
  });
  it('two values run together are read as neither', () => {
    expect(parseTorque('0.6 Nm0.8 Nm')).toEqual(unclear('0.6 Nm0.8 Nm'));
    expect(parseTorque('0.6Nm9in-lb')).toEqual(unclear('0.6Nm9in-lb'));
  });
  it('a limit or a turn behind the bracket belongs to the torque', () => {
    expect(values('5.3 in-lb (0.6 Nm) max')).toEqual([{ value: 5.3, unit: 'in-lb', note: 'max' }]);
    expect(values('2 Nm (18 in-lb) + 90°')).toEqual([{ value: 2, unit: 'Nm', note: '+ 90°' }]);
    expect(values('2 Nm (18 in-lb), then turn a further 90°, then 90°')).toEqual([{ value: 2, unit: 'Nm', note: 'then turn a further 90°, then 90°' }]);
    expect(values('0.6 Nm (≈ 5.3 in-lb)')).toEqual([{ value: 0.6, unit: 'Nm' }]);
    expect(values('0.6 Nm (~5.3 in-lb)')).toEqual([{ value: 0.6, unit: 'Nm' }]);
    expect(parseTorque('0.6 Nm (≈ 9 in-lb)')).toEqual(disagree('0.6 Nm (≈ 9 in-lb)'));
    expect(parseTorque('min 0.6 Nm (5.3 in-lb), max 0.8 Nm (7.1 in-lb)')).toEqual(range('min 0.6 Nm (5.3 in-lb), max 0.8 Nm (7.1 in-lb)'));
  });
});

describe('parseTorque: words that say the value is a limit or not exact are kept as its note', () => {
  const kept: [string, number, string][] = [
    ['less than 0.8 Nm', 0.8, 'less than'],
    ['under 0.8 Nm', 0.8, 'under'],
    ['below 0.8 Nm', 0.8, 'below'],
    ['not to exceed 0.8 Nm', 0.8, 'not to exceed'],
    ['do not exceed 0.8 Nm', 0.8, 'do not exceed'],
    ['Do not exceed 0.8 Nm.', 0.8, 'Do not exceed'],
    ['Tighten to less than 0.8 Nm.', 0.8, 'less than'],
    ['no more than 0.8 Nm', 0.8, 'no more than'],
    ['more than 0.5 Nm', 0.5, 'more than'],
    ['over 0.5 Nm', 0.5, 'over'],
    ['not less than 0.5 Nm', 0.5, 'not less than'],
    ['ca. 0.6 Nm', 0.6, 'ca.'],
    ['circa 0.6 Nm', 0.6, 'circa'],
    ['around 0.6 Nm', 0.6, 'around'],
    ['roughly 0.6 Nm', 0.6, 'roughly'],
    ['nominal 0.6 Nm', 0.6, 'nominal'],
    ['0.6 Nm nominal', 0.6, 'nominal'],
    ['0.6 Nm approx.', 0.6, 'approx'],
    ['0.6 Nm approx', 0.6, 'approx'],
    ['0.6 Nm (approx.)', 0.6, 'approx'],
    ['0.6 Nm typ.', 0.6, 'typ'],
  ];
  for (const [text, value, note] of kept) {
    it(`"${text}" is ${value} with the note "${note}"`, () => {
      expect(values(text)).toEqual([{ value, unit: 'Nm', note }]);
    });
  }
});

describe('parseTorque: a turn after the torque is kept with it, however it is joined on', () => {
  const kept: [string, string][] = [
    ['2 Nm then 90°', 'then 90°'],
    ['2 Nm, then 90°', 'then 90°'],
    ['2 Nm plus 90 degrees', 'plus 90 degrees'],
    ['2 Nm and a further 90°', 'and a further 90°'],
    ['2 Nm and then 90°', 'and then 90°'],
    ['Tighten to 2 Nm, then turn a further 90°.', 'then turn a further 90°'],
    ['2 Nm + 1/4 turn', '+ 1/4 turn'],
    ['2 Nm + ¼ turn', '+ ¼ turn'],
    ['2 Nm then a quarter turn', 'then a quarter turn'],
    ['2 Nm then half a turn', 'then half a turn'],
    ['2 Nm + 90° + 90°', '+ 90°, + 90°'],
    ['2 Nm + 90° then 45°', '+ 90°, then 45°'],
    ['2 Nm, then 90°, then 90°', 'then 90°, then 90°'],
    ['2 Nm+90°', '+ 90°'],
  ];
  for (const [text, note] of kept) {
    it(`"${text}" is 2 with the note "${note}"`, () => {
      expect(values(text)).toEqual([{ value: 2, unit: 'Nm', note }]);
    });
  }
  it('a tolerance in degrees is not a turn and not a tolerance of the torque: asked', () => {
    expect(values('2 Nm +/- 90°')).toEqual(['TORQUE_UNREADABLE']);
    expect(values('Tighten to 0.6 Nm ± 0.05°.')).toEqual(['TORQUE_UNREADABLE']);
    expect(parseTorque('0.6 ± 0.05° Nm', 'Nm').map((read) => read.ok)).toEqual([false]);
  });
  it('a temperature and a second torque are not a turn', () => {
    // (Fifth round, R3: "then 90°C" behind a value is no tail of the closed list: asked. It was read as 2 N·m in the fourth round.)
    expect(values('2 Nm then 90°C')).toEqual(['TORQUE_UNREADABLE']);
    // A second torque needs a clause of its own; without one the two are asked about.
    expect(parseTorque('2 Nm, then 4 Nm')).toEqual(disagree('2 Nm, then 4 Nm'));
    // (Fifth round, R5: and each must say what it is for. "Tighten to 2 Nm, then to 4 Nm." was written as two torques in the fourth round.)
    expect(values('Tighten to 2 Nm, then to 4 Nm.')).toEqual(['TORQUE_UNITS_DISAGREE']);
  });
});

describe('a step sheet: nothing is written from a Torque cell that was not fully understood', () => {
  const sheet = (torque: string, heading = 'Torque (Nm)') => {
    const grid = gridFromRows(
      [
        ['Step', 'Instruction', 'Part name', 'Quantity', heading],
        ['1', 'Fit the screws', 'Screw', '9', torque],
      ],
      { sheet: 'Steps' },
    );
    const header = findHeader(grid);
    if (!header) throw new Error('no heading row');
    const intake = readStepSheet(grid, mapColumns(grid, header, 'steps'), { name: 'typed.xlsx', type: 'xlsx' });
    return { torque: intake.steps[0]?.torque.map((each) => `${each.value.value} ${each.value.unit}${each.value.note ? ` (${each.value.note})` : ''}`), asked: intake.notes.filter((note) => note.code.startsWith('TORQUE_') && note.level === 'check').map((note) => note.code) };
  };
  const asked: [string, string][] = [
    ['0.6 (9 in-lb)', 'TORQUE_UNITS_DISAGREE'],
    ['0.6 Nm, i.e. 9 in-lb', 'TORQUE_UNITS_DISAGREE'],
    ['0.6 Nm: 9 in-lb', 'TORQUE_UNITS_DISAGREE'],
    ['0.6 Nm | 9 in-lb', 'TORQUE_UNITS_DISAGREE'],
    ['0.6 Nm & 9 in-lb', 'TORQUE_UNITS_DISAGREE'],
    ['0.6 Nm → 9 in-lb', 'TORQUE_UNITS_DISAGREE'],
    ['0.6 Nm equals 9 in-lb', 'TORQUE_UNITS_DISAGREE'],
    ['0.6 Nm, 9 in-lb, 0.44 ft-lb', 'TORQUE_UNITS_DISAGREE'],
    ['0·6 Nm', 'TORQUE_UNCLEAR'],
    ['0.6¹ Nm', 'TORQUE_UNCLEAR'],
    ['0.6¹', 'TORQUE_UNREADABLE'],
    ['6² Nm', 'TORQUE_UNCLEAR'],
    ["1'500 Nm", 'TORQUE_UNCLEAR'],
    ['1’500 Nm', 'TORQUE_UNCLEAR'],
    ['1 50 Nm', 'TORQUE_UNCLEAR'],
    ['1 50', 'TORQUE_UNREADABLE'],
    ['min 0.6 / max 0.8 Nm', 'TORQUE_RANGE'],
    ['0.6 Nm min. 0.8 Nm max.', 'TORQUE_RANGE'],
    ['0.6 ÷ 0.8 Nm', 'TORQUE_RANGE'],
    ['0.6 through 0.8 Nm', 'TORQUE_RANGE'],
    ['0.6 Nm..0.8 Nm', 'TORQUE_RANGE'],
    ['less than 0.8', 'TORQUE_UNREADABLE'],
    ['2 + 90°', 'TORQUE_UNREADABLE'],
  ];
  for (const [cell, code] of asked) {
    it(`"${cell}": no torque, and the author is asked (${code})`, () => {
      expect(sheet(cell)).toEqual({ torque: [], asked: [code] });
    });
  }
  it('what is understood is written once, with its note', () => {
    expect(sheet('0.6 (5.3 in-lb)')).toEqual({ torque: ['0.6 Nm'], asked: [] });
    expect(sheet('0.6 Nm, i.e. 5.3 in-lb')).toEqual({ torque: ['0.6 Nm'], asked: [] });
    expect(sheet('0.6 Nm, 5.3 in-lb, 0.44 ft-lb')).toEqual({ torque: ['0.6 Nm'], asked: [] });
    expect(sheet('less than 0.8 Nm')).toEqual({ torque: ['0.8 Nm (less than)'], asked: [] });
    expect(sheet('2 Nm then 90°')).toEqual({ torque: ['2 Nm (then 90°)'], asked: [] });
    expect(sheet('2 Nm + 1/4 turn + 1/4 turn')).toEqual({ torque: ['2 Nm (+ 1/4 turn, + 1/4 turn)'], asked: [] });
  });

  it('one cell is one thing to understand: two units inside it are one torque or a question, whatever stands between them', () => {
    expect(sheet('Nuts 0.9 Nm; screws 5 in-lb')).toEqual({ torque: [], asked: ['TORQUE_UNITS_DISAGREE'] });
    expect(sheet('0.9 Nm for the nuts and 5 in-lb for the screws')).toEqual({ torque: [], asked: ['TORQUE_UNITS_DISAGREE'] });
    // Words the grammar does not know make the cell a question, also when the two values agree: every character must be accounted for.
    expect(sheet('0.9 Nm on the board and the same again, 8 in-lb, on the lid')).toEqual({ torque: [], asked: ['TORQUE_UNREADABLE'] });
    expect(sheet('0.9 Nm (8 in-lb)')).toEqual({ torque: ['0.9 Nm'], asked: [] });
    // Two torques in one unit are two torques, and each keeps the size it is for as its note.
    expect(sheet('M3: 0.6 Nm; M4: 1.2 Nm')).toEqual({ torque: ['0.6 Nm (M3)', '1.2 Nm (M4)'], asked: [] });
  });

  it('and when any part of the cell was not understood, nothing is written from the rest of it', () => {
    expect(sheet('½ Nm on the cover, 0.6 Nm on the board')).toEqual({ torque: [], asked: ['TORQUE_FRACTION'] });
    expect(sheet("1'500 Nm on the frame; 0.6 Nm on the lid")).toEqual({ torque: [], asked: ['TORQUE_UNCLEAR'] });
    expect(sheet('0.6 Nm, 35 oz-in')).toEqual({ torque: [], asked: ['TORQUE_UNIT_UNKNOWN'] });
    expect(sheet('1.500 Nm')).toEqual({ torque: [], asked: ['TORQUE_UNCLEAR'] });
  });
});

describe('the sentence for a number that could be read two ways', () => {
  it('names the two real readings', () => {
    expect(qtyRefused('QTY_UNCLEAR', '1,234')).toBe('"1,234" could be 1.234 or 1234. Type the number.');
    expect(qtyRefused('QTY_UNCLEAR', '1.234')).toBe('"1.234" could be 1.234 or 1234. Type the number.');
    expect(qtyRefused('QTY_UNCLEAR', '12,500')).toBe('"12,500" could be 12.5 or 12500. Type the number.');
    expect(qtyRefused('QTY_UNCLEAR', '1,000')).toBe('"1,000" could be 1 or 1000. Type the number.');
    expect(qtyRefused('QTY_UNCLEAR', '1.000')).toBe('"1.000" could be 1 or 1000. Type the number.');
  });
});
