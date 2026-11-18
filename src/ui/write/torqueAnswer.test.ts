// The answer to a torque question: the tool never chooses a unit it has no ground for, and says what will be written before the press.
import { describe, expect, it } from 'vitest';
import { sourceWord, torquesShown, words } from '../../author/words';
import { torqueWords } from '../../guide/words';
import { questionUnit, startUnit, torqueAnswer, typedTorque, UNIT_CHOICES } from './torqueAnswer';

describe('the answer an author types for a torque', () => {
  it('the list of units starts on "Choose the unit" unless the question carries one known unit', () => {
    expect(startUnit(null)).toBe('');
    expect(startUnit(undefined)).toBe('');
    expect(startUnit('in-lb')).toBe('in-lb');
    expect(startUnit('Nm')).toBe('Nm');
    expect(startUnit('kNm' as never)).toBe('');
  });

  // (Fifth round: where the guide prints another word for a unit than authors type, the list says both, once.)
  it('the list reads as authors type the units, and says the word the guide prints beside a label that differs from it, after "Choose the unit"', () => {
    expect(UNIT_CHOICES.map((each) => each.label)).toEqual(['Choose the unit', 'N·m', 'cN·m', 'in-lb (shown as lbf·in)', 'ft-lb (shown as lbf·ft)', 'kgf·cm']);
    expect(UNIT_CHOICES.map((each) => each.value)).toEqual(['', 'Nm', 'cNm', 'in-lb', 'ft-lb', 'kgf-cm']);
  });

  it('a value with no unit chosen cannot be written: 6 typed for "5-7 in-lb" is never 6 N·m by default', () => {
    const answer = torqueAnswer('6', startUnit(null));
    expect(answer.torque).toBeNull();
    expect(answer.why).toBe('Choose the unit first.');
    expect(answer.will).toBeNull();
  });

  it('with the unit of the quoted text chosen for the author, the page says what will be written before the press', () => {
    const answer = torqueAnswer('6', startUnit('in-lb'));
    expect(answer.torque).toEqual({ value: 6, unit: 'in-lb' });
    expect(answer.why).toBeNull();
    // (Fifth round: the line says exactly what the player of the guide prints, with the same torque in the second unit.)
    expect(answer.will).toBe('The guide will show: Tighten to 6 lbf·in (0.68 N·m).');
    expect(torqueAnswer('0,6', 'Nm').will).toBe('The guide will show: Tighten to 0.6 N·m (5.3 lbf·in).');
    expect(torqueAnswer('12', 'kgf-cm', 'max').will).toBe('The guide will show: Tighten to 12 kgf·cm (10 lbf·in) max.');
    expect(torqueAnswer('0.8', 'Nm', '  ').will).toBe('The guide will show: Tighten to 0.8 N·m (7.1 lbf·in).');
  });

  it('a torque is worded as the player of the guide prints it: its two halves, then its note', () => {
    for (const [value, unit] of [[6, 'in-lb'], [0.6, 'Nm'], [12, 'cNm'], [2.5, 'ft-lb'], [7, 'kgf-cm'], [0.125, 'Nm'], [100, 'in-lb']] as const) {
      const printed = torqueWords({ value, unit });
      expect(words.torqueShown(value, unit)).toBe(`${printed.main} (${printed.other})`);
      expect(words.torqueShown(value, unit, 'max')).toBe(`${printed.main} (${printed.other}) max`);
    }
    expect(words.answer.keepTorque(words.torqueShown(0.6, 'Nm'))).toBe('Keep 0.6 N·m (5.3 lbf·in)');
    // A step with more than one torque: the player says what each is for, before its note; one torque alone is not said so.
    const rows: Record<string, string> = { a: 'M3 x 4 mm screws', b: '' };
    const nameOf = (row: string): string => rows[row] ?? '';
    expect(torquesShown([{ value: 0.5, unit: 'Nm', note: 'max', row: null }, { value: 0.8, unit: 'Nm', row: 'a' }, { value: 6, unit: 'in-lb', note: 'max', row: 'a' }, { value: 1, unit: 'Nm', row: 'b' }], nameOf)).toEqual([
      '0.5 N·m (4.4 lbf·in) max',
      '0.8 N·m (7.1 lbf·in) for the M3 x 4 mm screws',
      '6 lbf·in (0.68 N·m) for the M3 x 4 mm screws max',
      '1 N·m (8.9 lbf·in)',
    ]);
    expect(torquesShown([{ value: 0.8, unit: 'Nm', row: 'a' }], nameOf)).toEqual(['0.8 N·m (7.1 lbf·in)']);
  });

  it('the answer may start on a unit only when the text the question quotes names exactly one', () => {
    expect(questionUnit(null)).toBeNull();
    expect(questionUnit({ code: 'STEP_TORQUE', unit: 'in-lb' })).toBe('in-lb');
    expect(questionUnit({ code: 'STEP_TORQUE', unit: null })).toBeNull();
    expect(questionUnit({ code: 'STEP_TORQUE' })).toBeNull();
    // "Check this torque": the sentence of the torque and the other one together.
    const check = (sentence: string, other: string) => questionUnit({ code: 'STEP_TORQUE_CHECK', unit: 'Nm', check: { reading: { value: 0.6, unit: 'Nm' }, sentence, other } });
    expect(check('Tighten to 0.6 Nm', 'No more')).toBe('Nm');
    expect(check('Tighten to 0.6 Nm', 'Use the in-lb driver')).toBeNull();
    expect(check('0.6', 'Angle: 90°')).toBeNull();
    expect(questionUnit({ code: 'NOTE_CHECK', unit: 'Nm' })).toBeNull();
  });

  it('no reason starts with "Not now": the page writes that in front of the reason of every button that has nothing to do', () => {
    for (const why of [torqueAnswer('', '').why, torqueAnswer('6', '').why, torqueAnswer('06', 'Nm').why]) expect(why).not.toMatch(/not now/i);
  });

  it('nothing typed: the value is asked for first', () => {
    expect(torqueAnswer('', 'in-lb')).toEqual({ torque: null, why: 'Type the value first.', will: null });
    expect(torqueAnswer('   ', '')).toEqual({ torque: null, why: 'Type the value first.', will: null });
  });

  it('a value the readers would ask about is not written from a field either', () => {
    for (const typed of ['06', '5-7', '6 Nm', '0;6', '1,000', '-1', '0', '0.0', '1e3', '6.', '.6', 'six', '1 000', '0x6', '６']) {
      expect(typedTorque(typed), typed).toBeNull();
      expect(torqueAnswer(typed, 'Nm').torque, typed).toBeNull();
      expect(torqueAnswer(typed, 'Nm').why, typed).toBe('Type the value as a plain number, such as 0.6.');
    }
  });

  it('plain numbers are taken as typed', () => {
    expect(typedTorque('6')).toBe(6);
    expect(typedTorque(' 0.6 ')).toBe(0.6);
    expect(typedTorque('0,6')).toBe(0.6);
    expect(typedTorque('0,125')).toBe(0.125);
    expect(typedTorque('12.5')).toBe(12.5);
    expect(typedTorque('100')).toBe(100);
  });

  it('what is said back names the value and the unit', () => {
    // (Fifth round: in the words the guide prints; a step that holds more than one torque says how many.)
    expect(words.say.torqueNow(3, words.torqueShown(6, 'in-lb'))).toBe('Step 3: the torque is now 6 lbf·in (0.68 N·m).');
    expect(words.say.torquesNow(2, [])).toBe('Step 2 now has no torque.');
    expect(words.say.torquesNow(2, ['0.6 N·m (5.3 lbf·in)'])).toBe('Step 2: the torque is now 0.6 N·m (5.3 lbf·in).');
    expect(words.say.torquesNow(2, ['0.7 kgf·cm (0.61 lbf·in)', '0.7 N·m (6.2 lbf·in)'])).toBe('Step 2 now has 2 torques: 0.7 kgf·cm (0.61 lbf·in) and 0.7 N·m (6.2 lbf·in).');
    expect(words.say.torquesNow(2, ['a', 'b', 'c'])).toBe('Step 2 now has 3 torques: a, b and c.');
    // What we found counts the two sorts of torque question apart, and the head of the review says what it counts.
    expect(words.foundTorques(3, 2)).toBe('3 torques could not be read. 2 torques were read and need a look.');
    expect(words.foundTorques(1, 1)).toBe('1 torque could not be read. 1 torque was read and needs a look.');
    expect(words.foundTorques(0, 1)).toBe('1 torque was read and needs a look.');
    expect(words.foundTorques(2, 0)).toBe('2 torques could not be read.');
    expect(words.foundTorques(0, 0)).toBe('');
    expect(words.foundTorquesNext(4)).toBe('None of them is in the guide until you have answered: you are asked about each one after "Continue".');
    expect(words.foundTorquesNext(1)).toBe('It is not in the guide until you have answered: you are asked about it after "Continue".');
    expect(words.openInAll(21)).toBe('21 open in all');
    expect(words.torqueCheck({ reading: { value: 6, unit: 'in-lb' }, sentence: 'Tighten to 6 in-lb', other: 'No more' }, 'text')).toBe('Your text: "Tighten to 6 in-lb". Read as: Tighten to 6 lbf·in (0.68 N·m). The step also says: "No more". Does that change the torque?');
    // The self check: the question is about the torque's own sentence alone, and has no third line.
    expect(words.torqueCheck({ reading: { value: 0.6, unit: 'Nm' }, sentence: 'Tighten the screws finger-tight, then to 0.6 Nm', other: '', self: true }, 'document')).toBe('Your document: "Tighten the screws finger-tight, then to 0.6 Nm". Read as: Tighten to 0.6 N·m (5.3 lbf·in). Is that right?');
    expect(words.torqueCheckLines({ reading: { value: 0.6, unit: 'Nm' }, other: '', self: true }, 'file')).toEqual({ yours: 'Your file:', read: 'Read as:', shown: 'Tighten to 0.6 N·m (5.3 lbf·in)', also: null, asks: 'Is that right?' });
    // A note that ends in a stop ("max.") gives one stop at the end of a sentence, never two.
    expect(words.tells.torqueWill(words.torqueShown(0.8, 'Nm', 'max.'))).toBe('The guide will show: Tighten to 0.8 N·m (7.1 lbf·in) max.');
    expect(words.say.torquesNow(4, [words.torqueShown(0.8, 'Nm', 'max.')])).toBe('Step 4: the torque is now 0.8 N·m (7.1 lbf·in) max.');
    expect(words.say.torquesNow(4, [words.torqueShown(0.5, 'Nm', 'max.'), words.torqueShown(0.8, 'Nm', 'printed on it.')])).toBe('Step 4 now has 2 torques: 0.5 N·m (4.4 lbf·in) max and 0.8 N·m (7.1 lbf·in) printed on it.');
    expect(words.torqueCheck({ reading: { value: 0.8, unit: 'Nm', note: 'max.' }, sentence: 'Tighten to max. 0.8 Nm', other: 'No more' }, 'text')).not.toContain('..');
    // An older line on the card is worded in the past; only the newest says how to change it.
    expect(words.say.torqueWas(12, '0.5 N·m (4.4 lbf·in) max')).toBe('Step 12: 0.5 N·m (4.4 lbf·in) max was added.');
    expect(words.say.torqueWas(9, null)).toBe('Step 9: no torque was added.');
    // Where the words stood, by what the author brought.
    expect([sourceWord({ input: 'procedure', file: { type: 'text' } }), sourceWord({ input: 'procedure', file: { type: 'docx' } }), sourceWord({ input: 'steps', file: { type: 'xlsx' } }), sourceWord({ input: 'steps', file: { type: 'csv' } })]).toEqual(['text', 'document', 'file', 'file']);
    expect([words.heading.from('text'), words.heading.from('document'), words.heading.from('file')]).toEqual(['From your text', 'From your document', 'From your file']);
    expect([words.putBack('text'), words.putBack('document'), words.putBack('file')]).toEqual(['Put back what the text said', 'Put back what the document said', 'Put back what the file said']);
    expect([words.unitFromText('text'), words.unitFromText('document'), words.unitFromText('file')]).toEqual(['Chosen because it is the only unit your text names.', 'Chosen because it is the only unit your document names.', 'Chosen because it is the only unit this cell names.']);
    expect([words.answer.noTorqueFrom(false), words.answer.noTorqueFrom(true)]).toEqual(['No torque from this sentence', 'No torque from this cell']);
    // (After the sixth round's check: a cell with no unit of its own, whose unit is the column heading's or the unit column's; and the heading
    // of a torque to type whose first answer writes none.)
    expect([words.unitFromHeading(), words.unitFromHeading('Unit')]).toEqual(['Chosen because it is the unit in the column heading.', 'Chosen because it is the unit in the column "Unit".']);
    expect(words.torqueCheckLines({ reading: { value: 0.6, unit: 'Nm' }, other: 'Angle: 90', heading: 'Torque (Nm)' }, 'file').yours).toBe('Your file, column "Torque (Nm)":');
    expect([words.heading.torqueType, words.heading.torqueOrNot]).toEqual(['A torque to type', 'A torque, or not?']);
  });
});
