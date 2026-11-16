/**
 * The torque forms of the tests: every way of writing a torque that the reader accepts and the
 * tests hold it to, and the odd things that are put into each of them to see that the reader never
 * reads another value out of a text it did not fully understand.
 *
 * Data for tests only. Nothing here is used by the page.
 */
import type { Torque } from '../schema/guide';

/** What a form must be read as: the value, the unit, and the note when it has one. */
export type Want = [number, Torque['unit']] | [number, Torque['unit'], string];

export interface Form {
  text: string;
  /** The unit of the heading the cell stands under, when the form needs one. */
  hint?: Torque['unit'];
  /** What it is read as in a Torque cell of a step spreadsheet. Left out: the form is not one for a cell. */
  cell?: Want[];
  /** What it is read as in a sentence. Left out: the form is not one for a sentence. */
  sentence?: Want[];
}

const both = (text: string, ...want: Want[]): Form => ({ text, cell: want, sentence: want });
const cell = (text: string, ...want: Want[]): Form => ({ text, cell: want });
const under = (hint: Torque['unit'], text: string, ...want: Want[]): Form => ({ text, hint, cell: want });
const sentence = (text: string, ...want: Want[]): Form => ({ text, sentence: want });

export const ACCEPTED: readonly Form[] = [
  // a value and its unit, in every spelling
  both('0.6 Nm', [0.6, 'Nm']),
  both('6 Nm', [6, 'Nm']),
  both('12 Nm', [12, 'Nm']),
  both('0.05 Nm', [0.05, 'Nm']),
  both('0.6 N·m', [0.6, 'Nm']),
  both('0.6 N.m', [0.6, 'Nm']),
  both('0.6 N-m', [0.6, 'Nm']),
  both('0.6 N m', [0.6, 'Nm']),
  both('0.6 NM', [0.6, 'Nm']),
  both('0.6Nm', [0.6, 'Nm']),
  both('2.5 newton metres', [2.5, 'Nm']),
  both('2.5 Newton-meters', [2.5, 'Nm']),
  both('60 cNm', [60, 'cNm']),
  both('60 cN·m', [60, 'cNm']),
  both('60 Ncm', [60, 'cNm']),
  both('120 cNm', [120, 'cNm']),
  both('5.3 in-lb', [5.3, 'in-lb']),
  both('5.3 in-lbs', [5.3, 'in-lb']),
  both('5.3 in lb', [5.3, 'in-lb']),
  both('5.3 lb-in', [5.3, 'in-lb']),
  both('5.3 lbf·in', [5.3, 'in-lb']),
  both('5.3 inch-pounds', [5.3, 'in-lb']),
  both('4.4 ft-lb', [4.4, 'ft-lb']),
  both('4.4 ft-lbs', [4.4, 'ft-lb']),
  both('4.4 lb-ft', [4.4, 'ft-lb']),
  both('4.4 lbf·ft', [4.4, 'ft-lb']),
  both('6 kgf·cm', [6, 'kgf-cm']),
  both('6 kgf-cm', [6, 'kgf-cm']),
  both('6 kg-cm', [6, 'kgf-cm']),
  both('6 kgcm', [6, 'kgf-cm']),
  both('0,6 Nm', [0.6, 'Nm']),
  both('1,25 Nm', [1.25, 'Nm']),
  both('0.600 Nm', [0.6, 'Nm']),
  both('1.50 Nm', [1.5, 'Nm']),
  both('1.5000 Nm', [1.5, 'Nm']),
  both('０．６ Nm', [0.6, 'Nm']),
  both('６ Nm', [6, 'Nm']),

  // a limit word in front
  both('max 0.8 Nm', [0.8, 'Nm', 'max']),
  both('max. 0.8 Nm', [0.8, 'Nm', 'max.']),
  both('maximum 0.8 Nm', [0.8, 'Nm', 'maximum']),
  both('min 0.5 Nm', [0.5, 'Nm', 'min']),
  both('minimum 0.5 Nm', [0.5, 'Nm', 'minimum']),
  both('up to 0.8 Nm', [0.8, 'Nm', 'up to']),
  both('at least 0.5 Nm', [0.5, 'Nm', 'at least']),
  both('at most 0.8 Nm', [0.8, 'Nm', 'at most']),
  both('approx. 0.6 Nm', [0.6, 'Nm', 'approx.']),
  both('approximately 0.6 Nm', [0.6, 'Nm', 'approximately']),
  both('about 0.6 Nm', [0.6, 'Nm', 'about']),
  both('around 0.6 Nm', [0.6, 'Nm', 'around']),
  both('roughly 0.6 Nm', [0.6, 'Nm', 'roughly']),
  both('circa 0.6 Nm', [0.6, 'Nm', 'circa']),
  both('ca. 0.6 Nm', [0.6, 'Nm', 'ca.']),
  both('nominal 0.6 Nm', [0.6, 'Nm', 'nominal']),
  both('less than 0.8 Nm', [0.8, 'Nm', 'less than']),
  both('more than 0.5 Nm', [0.5, 'Nm', 'more than']),
  both('under 0.8 Nm', [0.8, 'Nm', 'under']),
  both('below 0.8 Nm', [0.8, 'Nm', 'below']),
  both('over 0.5 Nm', [0.5, 'Nm', 'over']),
  both('above 0.5 Nm', [0.5, 'Nm', 'above']),
  both('not to exceed 0.8 Nm', [0.8, 'Nm', 'not to exceed']),
  both('do not exceed 0.8 Nm', [0.8, 'Nm', 'do not exceed']),
  both('no more than 0.8 Nm', [0.8, 'Nm', 'no more than']),
  both('not more than 0.8 Nm', [0.8, 'Nm', 'not more than']),
  both('not less than 0.5 Nm', [0.5, 'Nm', 'not less than']),
  both('no less than 0.5 Nm', [0.5, 'Nm', 'no less than']),
  both('Max: 0.8 Nm', [0.8, 'Nm', 'Max']),
  both('max:0.8 Nm', [0.8, 'Nm', 'max']),
  both('max = 0.8 Nm', [0.8, 'Nm', 'max']),
  both('Max torque: 0.8 Nm', [0.8, 'Nm', 'Max']),
  both('max. torque 0.8 Nm', [0.8, 'Nm', 'max.']),
  both('Maximum torque 0.8 Nm', [0.8, 'Nm', 'Maximum']),
  both('Torque (max): 0.8 Nm', [0.8, 'Nm', 'max']),

  // the same kind of word behind the value
  both('0.8 Nm max', [0.8, 'Nm', 'max']),
  both('0.8 Nm max.', [0.8, 'Nm', 'max']),
  both('0.8 Nm maximum', [0.8, 'Nm', 'maximum']),
  both('0.5 Nm min', [0.5, 'Nm', 'min']),
  both('0.6 Nm (max)', [0.6, 'Nm', 'max']),
  both('0.6 Nm (min)', [0.6, 'Nm', 'min']),
  both('0.6 Nm MAX', [0.6, 'Nm', 'MAX']),
  both('0.6 Nm, max', [0.6, 'Nm', 'max']),
  both('0.6 Nm - max', [0.6, 'Nm', 'max']),
  both('0.6 Nm approx.', [0.6, 'Nm', 'approx']),
  both('0.6 Nm approx', [0.6, 'Nm', 'approx']),
  both('0.6 Nm (approx.)', [0.6, 'Nm', 'approx']),
  both('0.6 Nm nominal', [0.6, 'Nm', 'nominal']),
  both('0.6 Nm typ.', [0.6, 'Nm', 'typ']),
  both('0.6 Nm or less', [0.6, 'Nm', 'or less']),
  both('0.6 Nm or more', [0.6, 'Nm', 'or more']),
  both('0.6 Nm at most', [0.6, 'Nm', 'at most']),
  both('0.6 Nm at least', [0.6, 'Nm', 'at least']),

  // a tolerance: kept as the note, never read as the torque
  both('0.6 ± 0.05 Nm', [0.6, 'Nm', '± 0.05']),
  both('0.6 Nm ± 0.05', [0.6, 'Nm', '± 0.05']),
  both('0.6 +/- 0.05 Nm', [0.6, 'Nm', '± 0.05']),
  both('6 Nm ± 10%', [6, 'Nm', '± 10%']),
  both('5 Nm ±10 %', [5, 'Nm', '± 10%']),
  both('5 ±0.5 Nm', [5, 'Nm', '± 0.5']),
  both('5 Nm ± 0.5 Nm', [5, 'Nm', '± 0.5']),
  both('5 +0.5/-0.2 Nm', [5, 'Nm', '+0.5/-0.2']),
  both('5 Nm +0.5/-0.2', [5, 'Nm', '+0.5/-0.2']),
  both('0.6 +0.05/-0.02 Nm', [0.6, 'Nm', '+0.05/-0.02']),
  both('0.6 Nm +0.05/-0.02 Nm', [0.6, 'Nm', '+0.05/-0.02']),
  both('0.6 ± 0.05 Nm max', [0.6, 'Nm', '± 0.05, max']),

  // a turn after the torque
  both('2 Nm + 90°', [2, 'Nm', '+ 90°']),
  both('2 Nm +90 °', [2, 'Nm', '+ 90°']),
  both('2 Nm+90°', [2, 'Nm', '+ 90°']),
  both('2 Nm + 90 degrees', [2, 'Nm', '+ 90 degrees']),
  both('2 Nm + 90 deg', [2, 'Nm', '+ 90 deg']),
  both('2 Nm then 90°', [2, 'Nm', 'then 90°']),
  both('2 Nm, then 90°', [2, 'Nm', 'then 90°']),
  both('2 Nm plus 90 degrees', [2, 'Nm', 'plus 90 degrees']),
  both('2 Nm and a further 90°', [2, 'Nm', 'and a further 90°']),
  both('2 Nm and then 90°', [2, 'Nm', 'and then 90°']),
  both('2 Nm followed by 90°', [2, 'Nm', 'followed by 90°']),
  both('2 Nm + 1/4 turn', [2, 'Nm', '+ 1/4 turn']),
  both('2 Nm + ¼ turn', [2, 'Nm', '+ ¼ turn']),
  both('2 Nm + 2 turns', [2, 'Nm', '+ 2 turns']),
  both('2 Nm then a quarter turn', [2, 'Nm', 'then a quarter turn']),
  both('2 Nm then half a turn', [2, 'Nm', 'then half a turn']),
  both('2 Nm + 90° + 90°', [2, 'Nm', '+ 90°, + 90°']),
  both('2 Nm + 90° then 45°', [2, 'Nm', '+ 90°, then 45°']),
  both('2 Nm, then 90°, then 90°', [2, 'Nm', 'then 90°, then 90°']),
  both('2 Nm (+ 90°)', [2, 'Nm', '+ 90°']),
  both('2 Nm (then 90°)', [2, 'Nm', 'then 90°']),
  both('2 Nm + 90° twice', [2, 'Nm', '+ 90° twice']),
  both('2 Nm +/- 90°', [2, 'Nm', '± 90°']),

  // the same torque said again in another unit: one torque, in the first unit
  both('0.6 Nm (5.3 in-lb)', [0.6, 'Nm']),
  both('0.6 N·m (5.3 in-lb)', [0.6, 'Nm']),
  both('0.6 Nm [5.3 in-lb]', [0.6, 'Nm']),
  both('0.6 Nm, 5.3 in-lb', [0.6, 'Nm']),
  both('0.6 Nm; 5.3 in-lb', [0.6, 'Nm']),
  both('0.6 Nm = 5.3 in-lb', [0.6, 'Nm']),
  both('0.6 Nm / 5.3 in-lb', [0.6, 'Nm']),
  both('0.6 Nm i.e. 5.3 in-lb', [0.6, 'Nm']),
  both('0.6 Nm, i.e. 5.3 in-lb', [0.6, 'Nm']),
  both('0.6 Nm: 5.3 in-lb', [0.6, 'Nm']),
  both('0.6 Nm → 5.3 in-lb', [0.6, 'Nm']),
  both('0.6 Nm -> 5.3 in-lb', [0.6, 'Nm']),
  both('0.6 Nm equals 5.3 in-lb', [0.6, 'Nm']),
  both('0.6 Nm | 5.3 in-lb', [0.6, 'Nm']),
  both('0.6 Nm & 5.3 in-lb', [0.6, 'Nm']),
  both('0.6 Nm or 5.3 in-lb', [0.6, 'Nm']),
  both('0.6 Nm ≈ 5.3 in-lb', [0.6, 'Nm']),
  both('0.6 Nm which is 5.3 in-lb', [0.6, 'Nm']),
  both('0.6 Nm 5.3 in-lb', [0.6, 'Nm']),
  both('0.6 Nm (approx. 5.3 in-lb)', [0.6, 'Nm']),
  both('0.6 Nm (≈ 5.3 in-lb)', [0.6, 'Nm']),
  both('0.6 Nm (~5.3 in-lb)', [0.6, 'Nm']),
  both('0.6 Nm, 5.3 in-lb, 0.44 ft-lb', [0.6, 'Nm']),
  both('0.6 Nm / 5.3 in-lb / 0.44 ft-lb', [0.6, 'Nm']),
  both('0.6 Nm (5.3 in-lb, 0.44 ft-lb)', [0.6, 'Nm']),
  both('8 in-lb / 0.9 Nm', [8, 'in-lb']),
  both('60 cNm (0.6 Nm)', [60, 'cNm']),
  both('0.6 Nm (6 kgf-cm)', [0.6, 'Nm']),
  both('2.5 Nm (22 in-lb)', [2.5, 'Nm']),
  both('5.3 in-lb (0.6 Nm) max', [5.3, 'in-lb', 'max']),
  both('2 Nm (18 in-lb) + 90°', [2, 'Nm', '+ 90°']),
  both('max 0.6 Nm, 5.3 in-lb', [0.6, 'Nm', 'max']),
  both('0.6 Nm, 5.3 in-lb max', [0.6, 'Nm', 'max']),
  both('0.6 Nm (0.6 Nm)', [0.6, 'Nm']),
  both('0.6 Nm, 0.6 Nm', [0.6, 'Nm']),

  // a footnote mark on the unit, and what may stand round a value
  both('0.6 Nm¹', [0.6, 'Nm']),
  both('0.6 Nm*', [0.6, 'Nm']),
  both('(0.6 Nm)', [0.6, 'Nm']),
  both('"0.6 Nm"', [0.6, 'Nm']),
  both('0.6 Nm.', [0.6, 'Nm']),
  both('Torque: 0.6 Nm', [0.6, 'Nm']),
  both('M3: 0.6 Nm', [0.6, 'Nm']),

  // a cell only: a bare number under a heading that gives the unit, and a thread size that names what the torque is for
  under('Nm', '0.6', [0.6, 'Nm']),
  under('Nm', '6', [6, 'Nm']),
  under('Nm', '0,6', [0.6, 'Nm']),
  under('Nm', '０．６', [0.6, 'Nm']),
  under('in-lb', '5.3', [5.3, 'in-lb']),
  under('Nm', '0.6 ± 0.05', [0.6, 'Nm', '± 0.05']),
  under('Nm', '0.6 +0.05/-0.02', [0.6, 'Nm', '+0.05/-0.02']),
  under('Nm', '0.6 (5.3 in-lb)', [0.6, 'Nm']),
  under('Nm', '0.6 [5.3 in-lb]', [0.6, 'Nm']),
  under('Nm', '0.6 = 5.3 in-lb', [0.6, 'Nm']),
  under('Nm', '0.6, i.e. 5.3 in-lb', [0.6, 'Nm']),
  under('Nm', '0.6 (60 cNm)', [0.6, 'Nm']),
  under('Nm', '0.6 max (5.3 in-lb)', [0.6, 'Nm', 'max']),
  under('Nm', '0.6 ± 0.05 (5.3 in-lb)', [0.6, 'Nm', '± 0.05']),
  under('Nm', '2 + 90° (18 in-lb)', [2, 'Nm', '+ 90°']),
  under('Nm', '5.3 in-lb (0.6)', [5.3, 'in-lb']),
  under('Nm', 'M3: 0.6', [0.6, 'Nm']),
  under('Nm', '0.6 Nm', [0.6, 'Nm']),
  under('Nm', '60 cNm', [60, 'cNm']),
  cell('M3 0.6 Nm', [0.6, 'Nm']),
  cell('M3: 0.6 Nm; M4: 1.2 Nm', [0.6, 'Nm'], [1.2, 'Nm']),
  cell('M3 0.6 Nm, M4 1.2 Nm', [0.6, 'Nm'], [1.2, 'Nm']),
  cell('M3x8: 0.6 Nm\nM4x10: 1.2 Nm', [0.6, 'Nm'], [1.2, 'Nm']),
  cell('0.6 Nm\n5.3 in-lb', [0.6, 'Nm']),

  // a sentence only
  sentence('Tighten to 0.6 Nm.', [0.6, 'Nm']),
  sentence('Tighten the 9 screws to 0.6 Nm.', [0.6, 'Nm']),
  sentence('Tighten the 4 screws to 0.6 Nm.', [0.6, 'Nm']),
  sentence('Tighten to 0.6 N·m (5.3 in-lb).', [0.6, 'Nm']),
  sentence('Tighten to 0.6 Nm, i.e. 5.3 in-lb.', [0.6, 'Nm']),
  sentence('Tighten to 0.8 Nm max.', [0.8, 'Nm', 'max']),
  sentence('Tighten to less than 0.8 Nm.', [0.8, 'Nm', 'less than']),
  sentence('Tighten to ca. 0.6 Nm.', [0.6, 'Nm', 'ca.']),
  sentence('Tighten to 0.6 Nm approx.', [0.6, 'Nm', 'approx']),
  sentence('Do not exceed 0.8 Nm.', [0.8, 'Nm', 'Do not exceed']),
  sentence('Loosen any screw that needs more than 0.8 Nm.', [0.8, 'Nm', 'more than']),
  sentence('Tighten to 2 Nm, then turn a further 90°.', [2, 'Nm', 'then turn a further 90°']),
  sentence('Tighten to 2 Nm + 1/4 turn.', [2, 'Nm', '+ 1/4 turn']),
  sentence('Tighten the nuts to 0.9 N·m and the screws to 5 in-lb.', [0.9, 'Nm'], [5, 'in-lb']),
  sentence('Tighten to 5 in-lb and then to 0.9 Nm.', [5, 'in-lb'], [0.9, 'Nm']),
  sentence('Tighten to 3 Nm, then to 6 Nm.', [3, 'Nm'], [6, 'Nm']),
  sentence('Tighten the front screws to 0.6 Nm and the rear screws to 1.2 Nm.', [0.6, 'Nm'], [1.2, 'Nm']),
  sentence('Tighten M3 to 0.6 Nm, M4 to 1.2 Nm and M5 to 2.5 Nm.', [0.6, 'Nm'], [1.2, 'Nm'], [2.5, 'Nm']),
  sentence('Tighten the M3 to 0.6 Nm and the M4 to 1.2 Nm.', [0.6, 'Nm'], [1.2, 'Nm']),
  sentence('Secure with four M4 nuts and tighten to 2.5 Nm.', [2.5, 'Nm']),
  sentence('Tighten to 2.5 Nm (22 in-lb) using a 7 mm socket wrench.', [2.5, 'Nm']),
  sentence('All 16 screws are in and tightened to 0.6 N·m.', [0.6, 'Nm']),
  sentence('Tighten the sixteen (16) screws to 0.6 Nm.', [0.6, 'Nm']),
  sentence('The torque is 0.6 Nm.', [0.6, 'Nm']),
  sentence('Apply a torque of 0.6 Nm.', [0.6, 'Nm']),
  sentence('Torque: 0.6 Nm¹.', [0.6, 'Nm']),
  sentence('M3 screws -> 0.6 Nm', [0.6, 'Nm']),
  sentence('T=0.6 Nm', [0.6, 'Nm']),
  sentence('Step 3: 0.6 Nm', [0.6, 'Nm']),
  sentence('4 x 0.6 Nm', [0.6, 'Nm']),
  sentence('4 × 0.6 Nm', [0.6, 'Nm']),
  sentence('4 screws at 0.6 Nm', [0.6, 'Nm']),
  sentence('Tighten to 0.6 Nm x 2.', [0.6, 'Nm']),
  sentence('Tighten to 0.6 Nm in 2 passes.', [0.6, 'Nm']),
  sentence('Tighten to 0.6 Nm 2 times.', [0.6, 'Nm']),
  sentence('Tighten to 0.6 Nm (see table 2).', [0.6, 'Nm']),
  sentence('0.6 Nm is the torque.', [0.6, 'Nm']),
  sentence('0.6 Nm on the board', [0.6, 'Nm']),
  sentence('0.6 Nm (imperial: 5.3 in-lb)', [0.6, 'Nm']),
  sentence('2 Nm then 90°C', [2, 'Nm']),
];

/**
 * What is put into every form, at every place in it: marks, signs, joins, invisible characters,
 * digits of other kinds, a second group of digits (with a space on either side of it, so that it
 * never runs into a number and makes another one), and words that put a value in doubt. None of
 * them is part of how a number, a unit or a note is written, so the text they are put into must
 * either still be read as exactly the same torque, or be asked about.
 */
export const ODD: readonly string[] = [
  ';', ':', '=', '"', "'", '’', '·', '\t', '\n', '\uFEFF', '\u200B', '\u00AD', '¹', '²', '½', '①', ' 5 ', '６', 'bis', '-', '–', '±', '+', 'x', '×', '/', '\\', '|', '&', '*', '#', '~', '<', '>', '(', ')', '[', ']', '…', '^', '_', '!', '?', '@', 'not', 'old', 'was', 'to', 'or',
];

/** True when putting `odd` into `form` could write another number that is as rightly written as the first: a full-width digit into a number of full-width digits. */
export const makesAnotherNumber = (form: Form, odd: string): boolean => /[０-９]/.test(odd) && /[０-９]/.test(form.text);

export const sameWant = (a: readonly Want[], b: readonly Want[]): boolean => a.length === b.length && a.every((each, index) => each[0] === b[index]?.[0] && each[1] === b[index]?.[1] && (each[2] ?? '') === (b[index]?.[2] ?? ''));

/**
 * What became of a form after something odd was put into it.
 *  - same:    exactly the torques of the form as it was, and nothing asked.
 *  - asked:   a question, and nothing written that the form as it was does not say.
 *  - nothing: no torque and no question. In a cell this must never be. In a sentence it is what is
 *             left when the odd thing broke the unit itself, so that no torque unit stands in the text.
 *  - wrong:   another value, another unit, another note, a torque more, or a torque less with nothing asked.
 */
export type Verdict = 'same' | 'asked' | 'nothing' | 'wrong';
export function verdictOf(base: readonly Want[], reads: readonly Want[], asked: boolean): Verdict {
  const known = (each: Want): boolean => base.some((want) => want[0] === each[0] && want[1] === each[1] && (want[2] ?? '') === (each[2] ?? ''));
  if (reads.some((each) => !known(each))) return 'wrong';
  if (asked) return 'asked';
  if (sameWant(base, reads)) return 'same';
  return reads.length === 0 ? 'nothing' : 'wrong';
}

/** Every text made by putting each odd thing into a form at each place, with the odd thing and the place. */
export function* mutations(form: Form): Generator<{ text: string; odd: string; at: number }> {
  for (const odd of ODD) {
    if (makesAnotherNumber(form, odd)) continue;
    for (let at = 0; at <= form.text.length; at += 1) yield { text: `${form.text.slice(0, at)}${odd}${form.text.slice(at)}`, odd, at };
  }
}
