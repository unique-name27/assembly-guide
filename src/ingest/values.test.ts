// The value readers. Every recognition is a row in a table: what is written, what is read, the rule.
// Every refusal is a row too: what is written, and the code it is refused with.
import { describe, expect, it } from 'vitest';
import { qtyRefused, torqueRefused } from './noteWords';
import { calloutAt, foldTorqueUnit, parseQty, parseSide, parseTorque, parseYes, sentences, splitList } from './values';

describe('parseQty', () => {
  const read: [string, number, string | null, string][] = [
    ['4', 4, null, 'qty.number'],
    ['04', 4, null, 'qty.number'],
    ['4.0', 4, null, 'qty.number'],
    ['x4', 4, null, 'qty.number'],
    ['4x', 4, null, 'qty.number'],
    ['×16', 16, null, 'qty.number'],
    ['x16', 16, null, 'qty.number'],
    ['(4)', 4, null, 'qty.number'],
    ['Qty: 4', 4, null, 'qty.number'],
    [' 12 ', 12, null, 'qty.number'],
    ['4 ea', 4, null, 'qty.number-unit'],
    ['9 ea', 9, null, 'qty.number-unit'],
    ['4EA.', 4, null, 'qty.number-unit'],
    ['4 pcs', 4, null, 'qty.number-unit'],
    ['16 pcs', 16, null, 'qty.number-unit'],
    ['4 off', 4, null, 'qty.number-unit'],
    ['one', 1, null, 'qty.word'],
    ['two', 2, null, 'qty.word'],
    ['both', 2, null, 'qty.word'],
    ['a pair', 2, null, 'qty.word'],
    ['Nine', 9, null, 'qty.word'],
    ['twenty', 20, null, 'qty.word'],
    ['nine (9)', 9, null, 'qty.word'],
    ['9 (nine)', 9, null, 'qty.word'],
    ['1 syringe', 1, 'syringe', 'qty.pack'],
    ['2 bags', 2, 'bag', 'qty.pack'],
    ['1 tube', 1, 'tube', 'qty.pack'],
    ['3 rolls', 3, 'roll', 'qty.pack'],
    ['1 sheet', 1, 'sheet', 'qty.pack'],
    ['2 bottles', 2, 'bottle', 'qty.pack'],
    ['4 labels', 4, 'label', 'qty.pack'],
    ['1 pack', 1, 'pack', 'qty.pack'],
    ['1 set', 1, 'set', 'qty.pack'],
  ];
  for (const [text, n, unit, rule] of read) {
    it(`reads "${text}" as ${n}${unit ? ` ${unit}` : ''} (${rule})`, () => {
      const got = parseQty(text);
      expect(got.ok && { value: got.value, rule: got.rule }).toEqual({ value: { n, unit }, rule });
    });
  }

  const refused: [string, string][] = [
    ['1,000', 'QTY_UNCLEAR'],
    ['1.000', 'QTY_UNCLEAR'],
    ['0', 'QTY_ZERO'],
    ['AR', 'QTY_NOT_COUNT'],
    ['as required', 'QTY_NOT_COUNT'],
    ['TBD', 'QTY_NOT_COUNT'],
    ['-', 'QTY_NOT_COUNT'],
    ['1.5 m', 'QTY_NOT_COUNT'],
    ['0.5', 'QTY_NOT_COUNT'],
    ['5 ml', 'QTY_NOT_COUNT'],
    ['DNP', 'QTY_NOT_FITTED'],
    ['DNF', 'QTY_NOT_FITTED'],
    ['not fitted', 'QTY_NOT_FITTED'],
    ['4-6', 'QTY_RANGE'],
    ['4 to 6', 'QTY_RANGE'],
    ['2 per GPU', 'QTY_PER'],
    ['2/unit', 'QTY_PER'],
    ['nine (8)', 'QTY_TWO_VALUES'],
    ['approx 4', 'QTY_UNREADABLE'],
    ['about four', 'QTY_UNREADABLE'],
    ['several', 'QTY_UNREADABLE'],
    ['', 'QTY_UNREADABLE'],
  ];
  for (const [text, code] of refused) {
    it(`refuses "${text}" with ${code}, and does not make a number of it`, () => {
      expect(parseQty(text)).toEqual({ ok: false, code, seen: text.trim() });
    });
  }

  it('says each refusal in a plain sentence that quotes what was written', () => {
    expect(qtyRefused('QTY_UNCLEAR', '1,000')).toBe('"1,000" could be 1 or 1000. Type the number.');
    expect(qtyRefused('QTY_TWO_VALUES', 'nine (8)')).toBe('"nine (8)" gives two quantities. Type the right one.');
    expect(qtyRefused('QTY_NOT_COUNT', 'as required')).toBe('"as required" is not a number of parts.');
    expect(qtyRefused('QTY_RANGE', '4-6')).toBe('"4-6" is a range, not one number. Type the number.');
  });
});

describe('parseTorque', () => {
  const units: [string, string][] = [
    ['Nm', 'Nm'],
    ['N·m', 'Nm'],
    ['N.m', 'Nm'],
    ['N-m', 'Nm'],
    ['N m', 'Nm'],
    ['newton metres', 'Nm'],
    ['cNm', 'cNm'],
    ['cN·m', 'cNm'],
    ['Ncm', 'cNm'],
    ['in-lb', 'in-lb'],
    ['in-lbs', 'in-lb'],
    ['in lb', 'in-lb'],
    ['in. lbs.', 'in-lb'],
    ['lb-in', 'in-lb'],
    ['lbf·in', 'in-lb'],
    ['inch-pounds', 'in-lb'],
    ['ft-lb', 'ft-lb'],
    ['ft-lbs', 'ft-lb'],
    ['lb-ft', 'ft-lb'],
    ['lbf·ft', 'ft-lb'],
    ['kgf·cm', 'kgf-cm'],
    ['kgf-cm', 'kgf-cm'],
    ['kg-cm', 'kgf-cm'],
    ['kgcm', 'kgf-cm'],
  ];
  for (const [written, unit] of units) {
    it(`folds "${written}" to ${unit} and converts nothing`, () => {
      expect(foldTorqueUnit(written)).toBe(unit);
      const got = parseTorque(`2.5 ${written}`);
      expect(got).toHaveLength(1);
      expect(got[0]?.ok && { value: got[0].value, rule: got[0].rule }).toEqual({ value: { value: 2.5, unit }, rule: 'torque.value-unit' });
    });
  }

  it('reads "0.6 Nm" with the place of the number and the unit in the text', () => {
    expect(parseTorque('Tighten to 0.6 N·m.')).toEqual([{ ok: true, value: { value: 0.6, unit: 'Nm' }, rule: 'torque.value-unit', from: 11, to: 18 }]);
  });

  it('reads the decimal comma "0,6" as 0.6 and says so', () => {
    expect(parseTorque('0,6', 'Nm')).toEqual([{ ok: true, value: { value: 0.6, unit: 'Nm' }, rule: 'torque.heading-unit', from: 0, to: 3, notes: ['DECIMAL_COMMA'] }]);
    const inText = parseTorque('0,6 Nm')[0];
    expect(inText?.ok && inText.notes).toEqual(['DECIMAL_COMMA']);
  });

  it('refuses a comma followed by exactly three digits', () => {
    expect(parseTorque('1,000 Nm')).toEqual([{ ok: false, code: 'TORQUE_UNCLEAR', seen: '1,000 Nm' }]);
  });

  it('keeps a tolerance as the torque\'s note', () => {
    expect(parseTorque('0.6 ± 0.05 Nm')[0]).toMatchObject({ ok: true, value: { value: 0.6, unit: 'Nm', note: '± 0.05' } });
    expect(parseTorque('0.6 Nm ± 0.05')[0]).toMatchObject({ ok: true, value: { value: 0.6, unit: 'Nm', note: '± 0.05' } });
  });

  it('reads a bare number only with the unit of the heading or of the unit column', () => {
    expect(parseTorque('0.6', 'Nm')).toEqual([{ ok: true, value: { value: 0.6, unit: 'Nm' }, rule: 'torque.heading-unit', from: 0, to: 3 }]);
    expect(parseTorque('5.3', 'in-lb')[0]).toMatchObject({ ok: true, value: { value: 5.3, unit: 'in-lb' }, rule: 'torque.heading-unit' });
    expect(parseTorque('0.6')).toEqual([{ ok: false, code: 'TORQUE_NO_UNIT', seen: '0.6' }]);
  });

  it('reads two units that agree within 3 in 100 as one torque, in the first unit', () => {
    expect(parseTorque('0.6 N·m (5.3 in-lb)')).toEqual([{ ok: true, value: { value: 0.6, unit: 'Nm' }, rule: 'torque.value-unit', from: 0, to: 19 }]);
    expect(parseTorque('8 in-lb / 0.9 Nm')[0]).toMatchObject({ ok: true, value: { value: 8, unit: 'in-lb' } });
  });

  it('refuses two units that disagree, and says what the first one comes to', () => {
    expect(parseTorque('0.6 N·m (6.3 in-lb)')).toEqual([{ ok: false, code: 'TORQUE_UNITS_DISAGREE', seen: '0.6 N·m (6.3 in-lb)' }]);
    expect(torqueRefused('TORQUE_UNITS_DISAGREE', '0.6 N·m (6.3 in-lb)')).toBe('Your file says 0.6 N·m and 6.3 in-lb. Those are not the same: 0.6 N·m is 5.3 in-lb. Type the one value to show and choose its unit, or remove the torque.');
  });

  const refused: [string, string][] = [
    ['0.5 to 0.7 Nm', 'TORQUE_RANGE'],
    ['0.5-0.7 Nm', 'TORQUE_RANGE'],
    ['0.5 – 0.7 N·m', 'TORQUE_RANGE'],
    ['0.5 - 0.7', 'TORQUE_RANGE'],
    ['35 oz-in', 'TORQUE_UNIT_UNKNOWN'],
    ['600 mN·m', 'TORQUE_UNIT_UNKNOWN'],
    ['0.06 kgf·m', 'TORQUE_UNIT_UNKNOWN'],
    ['0 Nm', 'TORQUE_ZERO'],
  ];
  for (const [text, code] of refused) {
    it(`refuses "${text}" with ${code}`, () => {
      expect(parseTorque(text)).toEqual([{ ok: false, code, seen: text }]);
    });
  }

  it('says each refusal in a plain sentence', () => {
    expect(torqueRefused('TORQUE_RANGE', '0.5 to 0.7 Nm')).toBe('"0.5 to 0.7 Nm" is a range. Type the one value to show, or remove the torque.');
    expect(torqueRefused('TORQUE_NO_UNIT', '0.6')).toBe('The torque "0.6" has no unit. Type the value and choose its unit, or remove the torque.');
    expect(torqueRefused('TORQUE_UNIT_UNKNOWN', '35 oz-in')).toBe('"35 oz-in" is in a unit this tool cannot show. Type the value in N·m, cN·m, in-lb, ft-lb or kgf·cm, or remove the torque.');
  });

  const nothing = ['hand tight', 'Tighten the nine screws.', 'Fit the M3 x 4 mm screws.', 'Wait 5 minutes.', 'Use the 2.5 mm hex key.', 'Push in the 16 memory modules.', 'See step 3 to 5.'];
  for (const text of nothing) {
    it(`finds no torque in "${text}"`, () => {
      expect(parseTorque(text)).toEqual([]);
    });
  }

  it('finds every torque of a sentence, in order', () => {
    const got = parseTorque('Tighten the nuts to 0.9 N·m and the screws to 5 in-lb.');
    // (Fifth round, R5: two torques of one sentence each keep what they are for, here the fastener noun.)
    expect(got.map((read) => read.ok && read.value)).toEqual([
      { value: 0.9, unit: 'Nm', note: 'nuts' },
      { value: 5, unit: 'in-lb', note: 'screws' },
    ]);
  });
});

describe('the small readers', () => {
  it('splits a tool cell at semicolons and line breaks, never at a comma', () => {
    expect(splitList('Anti-static wrist strap; Phillips screwdriver, size 1, with a torque setting', 'lines-and-semicolons')).toEqual(['Anti-static wrist strap', 'Phillips screwdriver, size 1, with a torque setting']);
    expect(splitList('First check.\n\n  Second; still the second.  ', 'lines')).toEqual(['First check.', 'Second; still the second.']);
  });

  it('reads yes and no, and nothing else', () => {
    for (const yes of ['yes', 'Y', 'TRUE', 'x', 'X', '1']) expect(parseYes(yes), yes).toBe(true);
    for (const no of ['no', 'N', 'false', '0', '-']) expect(parseYes(no), no).toBe(false);
    for (const other of ['', 'syringe', 'maybe', '2']) expect(parseYes(other), other).toBeNull();
  });

  it('reads a side in the words of the specification', () => {
    const sides: [string, string | null][] = [
      ['above', 'above'], ['top', 'above'], ['below', 'below'], ['bottom', 'below'], ['front', 'front'], ['rear', 'rear'], ['back', 'rear'], ['left', 'left'], ['right', 'right'],
      ['From the front', 'front'], ['from above', 'above'], ['Rear.', 'rear'], ['sideways', null], ['', null], ['front left', null],
    ];
    for (const [text, side] of sides) expect(parseSide(text), text).toBe(side);
  });
});

describe('sentences', () => {
  const texts = (text: string) => sentences(text).map((sentence) => sentence.text);

  it('splits at ". ", "! " and "? " and at a line break', () => {
    expect(texts('Lower the lid. Start every screw by hand! Is it flat? Then tighten them all.')).toEqual(['Lower the lid.', 'Start every screw by hand!', 'Is it flat?', 'Then tighten them all.']);
    expect(texts('First line\nSecond line.')).toEqual(['First line', 'Second line.']);
  });

  it('does not split inside a number', () => {
    expect(texts('Tighten to 0.6 N·m. Then check.')).toEqual(['Tighten to 0.6 N·m.', 'Then check.']);
    expect(texts('Use the 2.5 mm key.')).toEqual(['Use the 2.5 mm key.']);
  });

  it('does not split after No., approx., e.g., i.e., Fig., min., max., Rev.', () => {
    for (const short of ['No.', 'approx.', 'e.g.', 'i.e.', 'Fig.', 'min.', 'max.', 'Rev.']) {
      expect(texts(`Use part ${short} 4 here. Then go on.`), short).toEqual([`Use part ${short} 4 here.`, 'Then go on.']);
    }
  });

  it('gives each sentence its place in the text', () => {
    const text = 'One. Two two.';
    for (const sentence of sentences(text)) expect(text.slice(sentence.from, sentence.to)).toBe(sentence.text);
    expect(sentences(text).map((sentence) => [sentence.from, sentence.to])).toEqual([[0, 4], [5, 13]]);
  });
});

describe('calloutAt', () => {
  const words: [string, 'warning' | 'caution' | 'note'][] = [
    ['WARNING', 'warning'], ['DANGER', 'warning'], ['CAUTION', 'caution'], ['ATTENTION', 'caution'], ['IMPORTANT', 'caution'], ['NOTE', 'note'], ['NOTICE', 'note'], ['TIP', 'note'],
  ];
  for (const [word, level] of words) {
    it(`${word} is a ${level}: with a colon, with "!", with a dash, in capitals, and in bold`, () => {
      const lower = `${word[0]}${word.slice(1).toLowerCase()}`;
      for (const text of [`${word}: Mind the pins.`, `${lower}: Mind the pins.`, `${word}! Mind the pins.`, `${lower} - Mind the pins.`, `${word} Mind the pins.`]) {
        expect(calloutAt(text, []), text).toMatchObject({ level, text: 'Mind the pins.', rule: 'callout.word' });
      }
      expect(calloutAt(`${lower} Mind the pins.`, [[0, word.length]])).toMatchObject({ level, text: 'Mind the pins.', rule: 'callout.bold' });
    });
  }

  const not = ['Note the arrow on the label.', 'Warning lights show amber.', 'Important parts are in bag A.', 'Tip the case gently.', 'Do not connect power.', 'A note: this is not at the start.', 'WARNING'];
  for (const text of not) {
    it(`"${text}" is not a callout`, () => {
      expect(calloutAt(text, [])).toBeNull();
    });
  }

  it('is not a callout when the bold is somewhere else', () => {
    expect(calloutAt('Note the arrow on the label.', [[9, 14]])).toBeNull();
  });

  it('says where the callout\'s own words start', () => {
    const text = 'WARNING:  Do not touch the gold pins.';
    const got = calloutAt(text, []);
    expect(got && text.slice(got.at)).toBe('Do not touch the gold pins.');
  });
});
