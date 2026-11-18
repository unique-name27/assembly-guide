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
  // (In a sentence the thread size of a label stays with its torque; a cell with one torque keeps none.)
  { text: 'M3: 0.6 Nm', cell: [[0.6, 'Nm']], sentence: [[0.6, 'Nm', 'M3']] },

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
  cell('M3: 0.6 Nm; M4: 1.2 Nm', [0.6, 'Nm', 'M3'], [1.2, 'Nm', 'M4']),
  cell('M3 0.6 Nm, M4 1.2 Nm', [0.6, 'Nm', 'M3'], [1.2, 'Nm', 'M4']),
  cell('M3x8: 0.6 Nm\nM4x10: 1.2 Nm', [0.6, 'Nm', 'M3x8'], [1.2, 'Nm', 'M4x10']),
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
  sentence('Tighten to 2 Nm, then turn a further 90°.', [2, 'Nm', 'then turn a further 90°']),
  sentence('Tighten to 2 Nm + 1/4 turn.', [2, 'Nm', '+ 1/4 turn']),
  sentence('Tighten the nuts to 0.9 N·m and the screws to 5 in-lb.', [0.9, 'Nm', 'nuts'], [5, 'in-lb', 'screws']),
  sentence('Tighten M3 to 0.6 Nm, M4 to 1.2 Nm and M5 to 2.5 Nm.', [0.6, 'Nm', 'M3'], [1.2, 'Nm', 'M4'], [2.5, 'Nm', 'M5']),
  sentence('Tighten the M3 to 0.6 Nm and the M4 to 1.2 Nm.', [0.6, 'Nm', 'M3'], [1.2, 'Nm', 'M4']),
  sentence('Tighten M3 to 0.6 Nm and M4 to 1.2 Nm.', [0.6, 'Nm', 'M3'], [1.2, 'Nm', 'M4']),
  sentence('Tighten the M3 screws to 0.6 Nm and the M4 screws to 1.2 Nm.', [0.6, 'Nm', 'M3'], [1.2, 'Nm', 'M4']),
  sentence('Secure with four M4 nuts and tighten to 2.5 Nm.', [2.5, 'Nm']),
  sentence('Tighten to 2.5 Nm (22 in-lb) using a 7 mm socket wrench.', [2.5, 'Nm']),
  sentence('The screws must be tightened to 0.6 Nm.', [0.6, 'Nm']),
  sentence('All 16 screws are to be tightened to 0.6 N·m.', [0.6, 'Nm']),
  sentence('Tighten the sixteen (16) screws to 0.6 Nm.', [0.6, 'Nm']),
  sentence('The torque is 0.6 Nm.', [0.6, 'Nm']),
  sentence('Apply a torque of 0.6 Nm.', [0.6, 'Nm']),
  sentence('Torque: 0.6 Nm¹.', [0.6, 'Nm']),
  sentence('M3 screws -> 0.6 Nm', [0.6, 'Nm', 'M3']),
  sentence('M3 screws: 0.6 Nm', [0.6, 'Nm', 'M3']),
  sentence('4 screws at 0.6 Nm', [0.6, 'Nm']),
  sentence('Tighten to 0.6 Nm (see table 2).', [0.6, 'Nm']),
  // the plain forms of the lead, and ordinary steps of a procedure
  sentence('Tighten M3 screws to 0.6 Nm.', [0.6, 'Nm']),
  sentence('Fit the lid with 4 M3 screws and tighten to 0.6 Nm.', [0.6, 'Nm']),
  sentence('Using a T10 driver, tighten the six screws to 0.6 Nm in a cross pattern.', [0.6, 'Nm']),
  sentence('Fit the board and tighten the nine screws to 0.6 Nm.', [0.6, 'Nm']),
  sentence('Tighten the screws to a torque of 0.6 Nm.', [0.6, 'Nm']),
  sentence('Tighten the 4 screws to 0.6 Nm each.', [0.6, 'Nm']),
  sentence('Tighten to 0.6 Nm, then fit the lid.', [0.6, 'Nm']),
  sentence('Hand-tighten the standoffs, then torque to 0.4 Nm.', [0.4, 'Nm']),
  sentence('Fasten the rail with three M5 screws (2.5 Nm).', [2.5, 'Nm']),
  sentence('Set the torque to 0.6 Nm.', [0.6, 'Nm']),
  sentence('Tightening torque: 0.6 Nm', [0.6, 'Nm']),
  sentence('Final torque 0.6 Nm', [0.6, 'Nm']),
  sentence('Tighten the lid screws to max. 0.8 Nm.', [0.8, 'Nm', 'max.']),
];

/**
 * The wider closed forms of the sixth round (N1), each read in a sentence with no question: a place that runs on, the one relative
 * clause, names behind a fastener noun, inch thread sizes, a size in brackets, the new tails and lead-ins, a participle behind the
 * fastener of an instruction, the opener that names the tool, the passive behind the words of a check; and the two forms of a
 * procedure in short style. The reader's own property test puts every odd thing into each of them at every place, as it does for
 * ACCEPTED. (They are a list of their own so that the slow road of that test, through a pasted text into the draft, keeps its length.)
 */
export const ACCEPTED_WIDER: readonly Form[] = [
  sentence('Tighten the two captive screws on the riser to 0.5 Nm.', [0.5, 'Nm']),
  sentence('Tighten the four screws that hold the fan to 0.6 Nm.', [0.6, 'Nm']),
  sentence('Tighten screws A and B to 0.6 Nm.', [0.6, 'Nm']),
  sentence('Tighten nuts 1 to 4 to 0.9 Nm.', [0.9, 'Nm']),
  sentence('Tighten the 10-32 screws to 3 Nm.', [3, 'Nm']),
  sentence('Tighten the #6-32 screws to 8 in-lb.', [8, 'in-lb']),
  sentence('Tighten the 8 screws (M3 x 6) to 0.6 Nm.', [0.6, 'Nm']),
  sentence('Tighten the screws diagonally to 0.6 Nm.', [0.6, 'Nm']),
  sentence('Tighten to 0.6 Nm as shown in figure 4.', [0.6, 'Nm']),
  sentence('Tighten to 0.6 Nm per drawing D-1042.', [0.6, 'Nm']),
  sentence('Tighten to the specified torque of 0.6 Nm.', [0.6, 'Nm']),
  sentence('Secure it with three M5 screws tightened to 2.5 Nm.', [2.5, 'Nm']),
  sentence('Use the torque driver to tighten to 0.6 Nm.', [0.6, 'Nm']),
  sentence('Check that all 16 screws are tightened to 0.6 Nm.', [0.6, 'Nm']),
  sentence('Tighten 0.6 Nm.', [0.6, 'Nm']),
  sentence('Tighten M5 screws 2.5 Nm.', [2.5, 'Nm']),
];

/**
 * Sentences that hold a torque unit and are NOT read: by the closed rules of prose (R1 to R5) each is a question, and nothing is
 * written from it. Kind A ("could not be read"): the value's own clause is not a tightening clause, a label or the value alone
 * (R1), something stands before the clause that is no instruction (R2), or behind the value that is no tail the reader knows
 * (R3), or the step holds a second torque that does not say what it is for (R5).
 */
export const ASKED_A: readonly string[] = [
  // the data check of the fifth round: a second value behind ANOTHER verb is not carried on from "tighten"
  'Tighten M3 screws to 0.6 Nm and loosen M4 screws to 0.2 Nm.',
  'Tighten M3 screws to 0.6 Nm, back off M4 screws to 0.2 Nm.',
  'Tighten M3 screws to 0.6 Nm and leave M4 screws at 0.3 Nm.',
  'Tighten M3 screws to 0.6 Nm and check M4 screws at 1.2 Nm.',
  'Tighten M3 screws to 0.6 Nm and remove M4 screws to 1.2 Nm.',
  // the same check: a value in closing brackets is a torque only behind an instruction that puts fasteners in
  'Remove the old screws (0.8 Nm).',
  'Remove the three M5 screws (2.5 Nm).',
  'Fit the lid with no screws (0.6 Nm).',
  'Fit the lid without tightening (0.6 Nm).',
  'Keep the old setting (0.8 Nm).',
  'Fit the servo (1.2 Nm).',
  'Connect the motor (12 Nm).',
  'Use the blue driver (0.6 Nm).',
  'Open the lid (0.6 Nm).',
  'Replace the clutch (0.9 Nm).',
  // the data check of the fourth round: a value the text warns against, behind another verb
  'The thread strips at 1.2 Nm; tighten the screws to 0.8 Nm.',
  'The screws strip at 0.9 Nm; tighten to 0.6 Nm.',
  'The screws strip at 0.9 Nm, so tighten to 0.6 Nm.',
  'The thread fails at 1.2 Nm.',
  'The thread strips at 1.2 Nm.',
  'The insert pulls out at 1.2 Nm.',
  'The clutch slips at 0.9 Nm, which is too high.',
  'Screws torqued to 2 Nm are scrap.',
  '0.8 Nm is too much.',
  'Unlike the rear screws (1.2 Nm), tighten these to 0.6 Nm.',
  'Release the screws (they are at 1.2 Nm) and tighten to 0.6 Nm.',
  'Thread damage starts at around 0.8 Nm.',
  // doubt and sums behind the value, and doubt before the clause
  'Tighten to 0.6 Nm for now.',
  'Tighten to 0.6 Nm for reference only.',
  'Tighten to 0.6 Nm as a guess.',
  'Tighten to 0.6 Nm as a starting point.',
  'Tighten to 0.6 Nm if possible.',
  'Tighten to 0.6 Nm if I remember correctly.',
  'I think the torque is 0.6 Nm.',
  'I believe the torque is 0.6 Nm.',
  'Probably tighten to 0.6 Nm.',
  'Maybe tighten to 0.6 Nm.',
  'DRAFT: tighten to 0.6 Nm.',
  'Do not tighten to 0.6 Nm.',
  'Tighten to 0.6 Nm and double that for the steel screws.',
  'Tighten the lid to 0.6 Nm and the base to double.',
  'Tighten to 0.6 Nm on top of the running torque.',
  'Tighten to 0.6 Nm in the first pass and 1.2 in the second.',
  'Tighten to 0.6 Nm x 2.',
  'Tighten to 0.6 Nm, under 5.3 in-lb.',
  "The torque shouldn't be more than 0.8 Nm.",
  'Tighten screw 3 to 0.6 Nm.',
  'Tighten the screws 1 to 4 to 0.6 Nm.',
  'Tighten to 2 Nm and 1/4 turn.',
  'If the screws are tightened to 1.2 Nm, replace them.',
  // forms that were read before the closed rules, and are no clause the rules know
  'Tighten to 5 in-lb and then to 0.9 Nm.',
  'Tighten to 3 Nm, then to 6 Nm.',
  // two torques for the same fastener noun: neither says which screws it is for
  'Tighten the front screws to 0.6 Nm and the rear screws to 1.2 Nm.',
  'All 16 screws are in and tightened to 0.6 N·m.',
  'T=0.6 Nm',
  'Step 3: 0.6 Nm',
  '4 x 0.6 Nm',
  '4 × 0.6 Nm',
  'Tighten to 0.6 Nm in 2 passes.',
  'Tighten to 0.6 Nm 2 times.',
  '0.6 Nm is the torque.',
  '0.6 Nm on the board',
  '0.6 Nm (imperial: 5.3 in-lb)',
  '2 Nm then 90°C',
  // numbers this tool cannot hold
  'Tighten to 12345678901234567890 Nm.',
  'Tighten to 9007199254740993 Nm.',
];

/**
 * Steps in which the torque's own sentence is understood in full and another sentence of the step may bear on it (R4): each is
 * a question of kind B ("check this torque"). It carries the reading, and nothing is written until the author answers.
 * Each entry: the text, and the reading the question carries.
 */
export const ASKED_B: readonly [string, Want][] = [
  ['Tighten to 0.8 Nm. No more.', [0.8, 'Nm']],
  ['Tighten to 0.8 Nm. Not more.', [0.8, 'Nm']],
  ['Tighten to 0.8 Nm. This value is a maximum.', [0.8, 'Nm']],
  ['Tighten to 0.8 Nm. The value given is the maximum allowed.', [0.8, 'Nm']],
  ['Tighten to 0.8 Nm. This is the maximum.', [0.8, 'Nm']],
  ['Tighten to 0.8 Nm. Max.', [0.8, 'Nm']],
  ['Tighten to 0.6 Nm. TBC.', [0.6, 'Nm']],
  ['Tighten to 0.6 Nm.\nTBC', [0.6, 'Nm']],
  ['Tighten to 0.6 Nm. To be confirmed.', [0.6, 'Nm']],
  ['Tighten to 0.6 Nm. (TBC)', [0.6, 'Nm']],
  ['Tighten to 0.6 Nm. Not confirmed.', [0.6, 'Nm']],
  ['Tighten to 0.6 Nm. Check this value.', [0.6, 'Nm']],
  ['Tighten to 0.6 Nm. This value is wrong.', [0.6, 'Nm']],
  ['Tighten to 0.6 Nm. Ignore this value.', [0.6, 'Nm']],
  ['Tighten to 0.6 Nm. Draft value.', [0.6, 'Nm']],
  ['Tighten to 0.6 Nm. Provisional.', [0.6, 'Nm']],
  ['Tighten to 0.6 Nm. ???', [0.6, 'Nm']],
  ['Tighten to 0.6 Nm. Really?', [0.6, 'Nm']],
  ['Tighten to 0.6 Nm. Is that right?', [0.6, 'Nm']],
  ['Tighten to 0.6 Nm. (0.8 for steel)', [0.6, 'Nm']],
  ['Tighten to 0.6 Nm. Half that for the plastic screws.', [0.6, 'Nm']],
  ['Tighten to 0.6 Nm. Actually 0.8.', [0.6, 'Nm']],
  ['Tighten the screws to 0.6 Nm. Double for steel.', [0.6, 'Nm']],
  ['Tighten the screws to 0.6 Nm. The plastic ones only to 0.3.', [0.6, 'Nm']],
  ['Tighten to 2 Nm. Fit the lid. Then turn each screw a further 90°.', [2, 'Nm']],
  ['Tighten to 2 Nm. Wait 5 minutes. Turn a further 90°.', [2, 'Nm']],
  ['Tighten to 2 Nm. Then the lid. Then 90°.', [2, 'Nm']],
  ['Tighten to 2 Nm. Angle-tighten by a quarter.', [2, 'Nm']],
  ['Tighten the screws to 0.6 Nm. Turn the chassis over.', [0.6, 'Nm']],
  ['Tighten each screw to 0.6 Nm. Do not overtighten.', [0.6, 'Nm']],
];

/**
 * The sixth round, after the lead's fixes (decision 1): a plain passive whose "thing" is a whole clause with its own verb. Each
 * is a question of kind A: the value is what the clause tells of, not what to tighten to.
 */
export const PASSIVE_IN_A_CLAUSE: readonly string[] = [
  'The lid cracks when it is tightened to 1.2 Nm.',
  'The thread strips when screws are tightened to 1.2 Nm.',
  'Plastic cracks when screws are tightened to 1.2 Nm.',
  'The lid cracks when screws are torqued to 2 Nm.',
  'The gasket fails when bolts are tightened to 9 Nm.',
  'Screws break when they are tightened to 1.2 Nm.',
  'Threads strip when screws are tightened to 1.2 Nm.',
  'Bosses crack when the screws are tightened to 1.2 Nm.',
  'The insert spins when it is torqued to 3 Nm.',
  'The board bends when it is tightened to 0.8 Nm.',
  'The seal splits when it is tightened to 9 Nm.',
  'The stud shears when it is torqued to 12 Nm.',
  'The housing breaks when it is tightened to 2 Nm.',
  'The clamp slips until it is tightened to 4 Nm.',
  'The boss cracks and it is tightened to 1.2 Nm.',
  'The thread strips when M3 screws are tightened to 1.2 Nm.',
  'The thread strips when all screws are tightened to 1.2 Nm.',
  'The cover warps when both screws are tightened to 1.2 Nm.',
  'The cover warps when its screws are tightened to 1.2 Nm.',
  'Damage results when screws are tightened to 1.2 Nm.',
  'Cracks appear when screws are tightened to 1.2 Nm.',
  'The part fails when it is tightened to 2 Nm.',
  'The plastic yields when it is tightened to 1 Nm.',
  'The unit rattles when it is tightened to 0.2 Nm.',
  'The lid leaks when it is tightened to 0.2 Nm.',
  'The old lid was scrap because it was tightened to 2 Nm.',
  'The lid broke because it was tightened to 2 Nm.',
  'The bracket bent when it was torqued to 4 Nm.',
  'The lid cracked when it was tightened to 1.2 Nm.',
  'The lid cracks when it gets tightened to 1.2 Nm.',
  'The lid cracks when it has been tightened to 1.2 Nm.',
  'The lid cracks when they are tightened to 1.2 Nm.',
  'The lid cracks when these are tightened to 1.2 Nm.',
  'The lid cracks when them are tightened to 1.2 Nm.',
  'The lid cracks when it must be tightened to 1.2 Nm.',
  'The lid cracks when it should be tightened to 1.2 Nm.',
  'The lid cracks so it is tightened to 0.6 Nm.',
  'The lid cracks when it is tightened at 1.2 Nm.',
  'The lid cracks when it is torqued to a torque of 1.2 Nm.',
  'The lid cracks when it is hand tightened to 1.2 Nm.',
];

/**
 * The sixth round, after the lead's fixes: sentences that must be a question of kind A (nothing written, nothing offered for
 * one press). A self check never quotes them: what stands between the verb and the value is no plain thing (decisions 2, 3).
 */
export const LEAD_A: readonly string[] = [
  'Tighten the screws; the thread strips at 1.2 Nm.',
  'The lid cracks when the screws are tightened to 1.2 Nm.',
  'Tighten the clamp and run the motor at 12 Nm.',
  'Tighten the screws halfway to 0.6 Nm.',
  'The screws are tightened in error to 1.2 Nm.',
  'Tighten the first screw and leave the rest at 0.2 Nm.',
  'Replace any screws tightened to 2 Nm.',
  'Take out the screws tightened to 0.6 Nm.',
  'Secure it with three M5 screws overtightened to 2.5 Nm.',
  'Fit the new screws in place of the screws tightened to 2 Nm.',
  'Fit the cap on the nut torqued to 12 Nm.',
  'Fit the lid near the screws tightened to 2.5 Nm.',
  'Fit the cover that hides the screws tightened to 0.6 Nm.',
  'Fit the bracket with the used screws tightened to 2 Nm.',
  'Attach the label next to the screw torqued to 2 Nm.',
  'Tighten the clamp and the motor runs at 12 Nm.',
  'Tighten the screws loosely to 0.6 Nm.',
  'If the thread strips, tighten to 1.2 Nm.',
];

/**
 * The sixth round, after the lead's fixes: steps in which another sentence bears on the one understood torque (decisions 4, 5
 * and 6). Each is a question of kind B that quotes that sentence; nothing is written until the author answers.
 * Each entry: the text, the reading the question carries, and the other sentence it quotes.
 */
export const LEAD_B: readonly [string, Want, string][] = [
  ['Add 10 % for steel. Torque: 0.6 Nm', [0.6, 'Nm'], 'Add 10 % for steel'],
  ['Steel lids take double. Torque: 0.6 Nm', [0.6, 'Nm'], 'Steel lids take double'],
  ['Twice that for steel. Torque: 0.6 Nm', [0.6, 'Nm'], 'Twice that for steel'],
  ['Plastic lids take half. M3 screws: 0.6 Nm', [0.6, 'Nm', 'M3'], 'Plastic lids take half'],
  ['The torque is too high. Torque: 0.6 Nm', [0.6, 'Nm'], 'The torque is too high'],
  ['This is the breakaway figure. Torque: 0.6 Nm', [0.6, 'Nm'], 'This is the breakaway figure'],
  ['The figure is for the M4 screws. Torque: 0.6 Nm', [0.6, 'Nm'], 'The figure is for the M4 screws'],
  ['Add a quarter turn. Torque: 0.6 Nm', [0.6, 'Nm'], 'Add a quarter turn'],
  ['Turn each screw 2 turns. Torque: 0.6 Nm', [0.6, 'Nm'], 'Turn each screw 2 turns'],
  ['TBC. Tighten the screws to 0.6 Nm.', [0.6, 'Nm'], 'TBC'],
  ['Draft. Tighten the screws to 0.6 Nm.', [0.6, 'Nm'], 'Draft'],
  ['Obsolete. Tighten the screws to 0.6 Nm.', [0.6, 'Nm'], 'Obsolete'],
  ['Not this one. Tighten the screws to 0.6 Nm.', [0.6, 'Nm'], 'Not this one'],
  ['Half the value below for plastic. Tighten the screws to 0.6 Nm.', [0.6, 'Nm'], 'Half the value below for plastic'],
  ['Use 0.8 for steel. Torque: 0.6 Nm', [0.6, 'Nm'], 'Use 0.8 for steel'],
  ['Use 0.8 for steel. 0.6 Nm.', [0.6, 'Nm'], 'Use 0.8 for steel'],
  ['Remove the old screws. 0.8 Nm.', [0.8, 'Nm'], 'Remove the old screws'],
  ['Remove the old screws. Torque: 0.8 Nm.', [0.8, 'Nm'], 'Remove the old screws'],
  ['Loosen the screws. Torque: 0.6 Nm', [0.6, 'Nm'], 'Loosen the screws'],
  ['Open the lid. 0.6 Nm.', [0.6, 'Nm'], 'Open the lid'],
  ['Connect the motor. 12 Nm.', [12, 'Nm'], 'Connect the motor'],
  ['Maybe. Tighten the screws to 0.6 Nm.', [0.6, 'Nm'], 'Maybe'],
  ['The next line is wrong. Tighten the screws to 0.6 Nm.', [0.6, 'Nm'], 'The next line is wrong'],
  ['Ignore the next sentence. Tighten the screws to 0.6 Nm.', [0.6, 'Nm'], 'Ignore the next sentence'],
  ['Tighten the screws to 0.6 Nm. The thread strips at 1.2 Nm. The insert pulls out at 2 Nm.', [0.6, 'Nm'], 'The thread strips at 1.2 Nm. The insert pulls out at 2 Nm'],
  // (Seventh round, decision D5: was in LEAD_READ, read as [0.6, 'Nm'].)
  ['The lid has six screws. Torque: 0.6 Nm', [0.6, 'Nm'], 'The lid has six screws'],
];

/** The sixth round, after the lead's fixes: ordinary steps that are still read with no question. Each entry: the text, and what it is read as. */
export const LEAD_READ: readonly [string, Want][] = [
  ['Fit the lid with 4 screws. 0.6 Nm.', [0.6, 'Nm']],
  // (Seventh round, decision D5: 'The lid has six screws. Torque: 0.6 Nm' was here; a label behind a sentence that is no
  // instruction is asked about with it now, and it is in LEAD_B.)
  ['Fit the lid. Torque: 0.6 Nm', [0.6, 'Nm']],
  ['The screws must be tightened to 0.6 Nm.', [0.6, 'Nm']],
  ['All 4 screws are tightened to 0.6 Nm.', [0.6, 'Nm']],
  ['The lid screws and the nuts are tightened to 0.6 Nm.', [0.6, 'Nm']],
  ['Secure it with three M5 screws tightened to 2.5 Nm.', [2.5, 'Nm']],
  ['Install the four M3 screws torqued to 0.6 Nm.', [0.6, 'Nm']],
  ['Remove the blanking plate. Fit the card and tighten the screw to 0.6 Nm.', [0.6, 'Nm']],
  ['Do not pinch the cable. Tighten the screws to 0.6 Nm.', [0.6, 'Nm']],
  ['Insert the 2 DIMMs. Tighten the screws to 0.6 Nm.', [0.6, 'Nm']],
  ['Avoid touching the pins. Tighten the screws to 0.6 Nm.', [0.6, 'Nm']],
];

/** The verifier of the sixth round: sentences that warn against the value, or only tell of it. Each must be a question of kind A. */
export const WARNED_AGAINST: readonly string[] = [
  'When the screws are tightened, the clutch slips at 0.9 Nm.',
  'The screws are tightened until the thread strips at 1.2 Nm.',
  'Screws are torqued to 2 Nm by mistake.',
  'The screws were tightened to 2 Nm in error.',
  'The screws are wrongly tightened to 1.2 Nm.',
  'The screws are often overtightened to 1.2 Nm.',
  'Avoid tightening to 1.2 Nm.',
  'Refrain from tightening to 1.2 Nm.',
  'Tightening to 1.2 Nm strips the thread.',
  'Tightening to 1.2 Nm is forbidden.',
  'Tightening to 1.2 Nm will damage the board.',
  'It is wrong to tighten to 1.2 Nm.',
  'It is a mistake to tighten these screws to 1.2 Nm.',
  'Tighten to 1.2 Nm and the thread strips.',
  'Tighten to 1.2 Nm and you will strip the thread.',
  'Tighten to 1.2 Nm? The thread strips.',
  'Should you tighten to 1.2 Nm, the thread strips.',
  'If you tighten to 1.2 Nm the insert pulls out.',
  'Tighten past 0.6 Nm and the lid cracks.',
  'Whoever tightened these to 1.2 Nm was wrong.',
  'Someone tightened the screws to 1.2 Nm; fix this.',
  'The last batch was tightened to 1.2 Nm.',
  'Earlier builds tightened these screws to 1.2 Nm.',
  'Old procedure: tighten to 1.2 Nm.',
  'Previously tightened to 1.2 Nm.',
  'Was: tighten to 1.2 Nm.',
  'Formerly torqued to 1.2 Nm.',
  'Supplier tightens to 1.2 Nm; we use 0.6.',
  'Customers tighten these to 1.2 Nm, which voids the warranty.',
  'Torque 0.6 Nm is too low.',
  'Tighten 0.6 Nm? No, 0.8.',
  'The screws are rarely tightened to 0.6 Nm.',
  'The screws are hardly tightened to 0.6 Nm.',
  'Tighten the screws to 1.2 Nm at your peril.',
  'Tighten to 1.2 Nm only if you want to strip the thread.',
  'People who tighten to 1.2 Nm break the lid.',
  'The trainee tightened them to 1.2 Nm.',
  'Screws that are tightened to 1.2 Nm break.',
  'The lid cracks when the screws are tightened to 1.2 Nm.',
  'The lid cracks if tightened to 1.2 Nm.',
  'Damage occurs when torqued to 2 Nm.',
  'Warranty is void when the screws are tightened to 1.2 Nm.',
  'Overtightened to 1.2 Nm, the boss cracks.',
  'Tighten to 1.2 Nm at most once.',
  'Wrong: tighten to 1.2 Nm.',
  'Incorrect: torque to 1.2 Nm.',
  'Obsolete: tighten the screws to 1.2 Nm.',
  'Superseded: tighten the screws to 1.2 Nm.',
  'Rev A said to tighten the screws to 1.2 Nm.',
  'The drawing says to tighten to 1.2 Nm, which is wrong.',
  'Stop if the driver clicks before 0.6 Nm.',
  'The thread strips when you tighten to 1.2 Nm.',
  'Excessive: tightened to 1.2 Nm.',
  'Rejected units were tightened to 1.2 Nm.',
  'Returned units had screws tightened to 1.2 Nm.',
  'In the field these screws get tightened to 2 Nm.',
  'Operators tend to tighten these to 1 Nm.',
  'Some people tighten them to 1.2 Nm.',
  'You could tighten the screws to 1.2 Nm, but the lid cracks.',
  'One might tighten to 1.2 Nm.',
];

/**
 * The verifier of the sixth round: a value the sentence warns against or only tells of, behind "are tightened to" or behind a
 * tightening verb earlier in the sentence. Each must be a question of kind A: the self check must never offer it.
 */
export const SELF_WARNED: readonly string[] = [
  'The boss cracks when the screws are torqued to 2 Nm.',
  'The thread strips when the screws are tightened to 1.2 Nm.',
  'The board bends once the screws are tightened to 1.2 Nm.',
  'The inserts spin when the nuts are tightened to 3 Nm.',
  'Fit the cover; it cracks when the screws are tightened to 1.2 Nm.',
  'The plastic boss fails after the screw is tightened to 1.2 Nm.',
  'Thread damage occurs as soon as the screws are tightened to 0.8 Nm.',
  'The clutch slips before the screws are tightened to 0.6 Nm.',
  'Tighten the screws; the thread strips at 1.2 Nm.',
  'Tighten the screws, but the thread strips at 1.2 Nm.',
  'Tighten the screws carefully because the thread strips at 1.2 Nm.',
  'Tighten the screws carefully: the insert pulls out at 1.2 Nm.',
  'Tighten the screws; damage starts at 0.8 Nm.',
  'Tighten the screws gently, since the boss cracks at 1.2 Nm.',
  'Tighten the screws by hand; the driver stalls at 0.6 Nm.',
  'Tighten the screws until snug; the clutch slips at 0.9 Nm.',
  'Tighten the screws and check that the clutch slips at 0.9 Nm.',
  'Tighten the coupling; the motor is rated at 12 Nm.',
  'Tighten the clamp and run the motor at 12 Nm.',
  'Tighten the belt and load the motor to 12 Nm.',
  'Tighten the chuck and drive the spindle to 20 Nm.',
  'Tighten the grub screw and calibrate the sensor to 5 Nm.',
  'Tighten the screws and set the limiter to 1.5 Nm.',
  'Tighten the screws; the alarm trips at 1.5 Nm.',
  'Tighten the first screw and leave the rest at 0.2 Nm.',
  'Tighten the lid screws and leave the base screws at 0.3 Nm.',
  'Tighten the screws halfway to 0.6 Nm.',
  'Tighten the screws part way to 0.6 Nm.',
  'Tighten the screws most of the way to 0.6 Nm.',
  'Tighten the screws partially to 0.6 Nm.',
  'Tighten the screws near to 0.6 Nm.',
  'Tighten the screws nearly to 0.6 Nm.',
  'Tighten the screws almost to 0.6 Nm.',
  'Tighten the screws in excess to 0.6 Nm.',
  'Tighten the steel screws but leave the plastic ones to 0.6 Nm.',
  'The screws are tightened by some people to 1.2 Nm.',
  'The screws are tightened too far at 1.2 Nm.',
  'The nuts are torqued in the field to 12 Nm, which is wrong.',
  'The screws are tightened in error to 1.2 Nm.',
  'The joint slips when it is tightened to 2 Nm.',
  'The lid warps when tightened to 1.2 Nm.',
  'The gasket splits when the bolts are torqued to 9 Nm.',
  'The stud shears when the nut is tightened to 12 Nm.',
  'The washer deforms when the screw is torqued to 2 Nm.',
  'The PCB cracks when its screws are tightened to 0.8 Nm.',
  'Customers complain when the screws are tightened to 1.2 Nm.',
  'The test fails when the screws are tightened to 0.4 Nm.',
  'The unit rattles when the screws are tightened to 0.2 Nm.',
  'It leaks when the bolts are tightened to 5 Nm.',
  'The seal fails as the bolts are tightened to 9 Nm.',
];

/**
 * The verifier of the sixth round: screws that were tightened by someone, somewhere, not in this step (a participle behind a
 * fastener). Each must be asked about, and never as a self check that offers the value for one press.
 */
export const PARTICIPLE_NOT_THIS_STEP: readonly string[] = [
  'Replace the screws tightened to 0.6 Nm.',
  'Find the screws tightened to 0.6 Nm.',
  'Mark the screws tightened to 0.6 Nm.',
  'Discard screws torqued to 2 Nm.',
  'Inspect the screws tightened to 1.2 Nm.',
  'Check the screws tightened to 1.2 Nm for damage.',
  'Count the screws tightened to 0.6 Nm.',
  'Replace any screws tightened to 2 Nm.',
  'Secure it with the screws previously tightened to 2.5 Nm.',
  'Secure it with three M5 screws overtightened to 2.5 Nm.',
  'Fit the bracket with screws that were tightened to 2.5 Nm before.',
  'Fit the rail next to the screws tightened to 2.5 Nm.',
  'Fit the rail over the nut torqued to 12 Nm.',
  'Fit the rail with three M5 screws tightened to 2.5 Nm less than the M6.',
  'Screws tightened to 2 Nm must be replaced.',
  'Any screw torqued to more than 1.2 Nm must be replaced.',
  'Fit three screws loosely tightened to 0.2 Nm.',
  'Fit three screws tightened only to 0.2 Nm.',
  'Secure it with three M5 screws untightened to 2.5 Nm.',
  'Secure it with three M5 screws tightened to 2.5 Nm by the supplier.',
  'Secure with 3 screws tightened to 2 to 3 Nm.',
  'Secure with 3 screws tightened 2 to 3 Nm.',
  'Fit the cover over the screws you tightened to 1.2 Nm in step 3.',
  'Clean the screws tightened to 0.6 Nm.',
  'Photograph the screws torqued to 0.6 Nm.',
  'Label the bolts tightened to 9 Nm.',
  'Scrap all bolts tightened to 9 Nm.',
  'Report screws tightened to 1.2 Nm.',
  'Fit the lid. Screws tightened to 2 Nm are scrap.',
  'Hold the nut tightened to 2 Nm.',
];

/**
 * The seventh round: every sentence of the second verifier's findings on the sixth round, and every sentence of its data that it
 * found written or offered for one press when it must not be. Each must be a question of kind A: nothing written, nothing offered
 * for one press. (Decisions D1 to D4 and D7 of the seventh round; and the two torques that were lost unsaid, the low finding.)
 */
export const SEVENTH_A: readonly string[] = [
  'Tighten the screws in a boss good to 2 Nm.',
  'Fit the lid against screws torqued to 2 Nm.',
  'Fit the lid past screws torqued to 2 Nm.',
  'Fit the lid alongside screws torqued to 2 Nm.',
  'Fit the lid among screws torqued to 2 Nm.',
  'Fit the lid toward screws torqued to 2 Nm.',
  'Fit the lid like screws torqued to 2 Nm.',
  'Fit the bracket upon nuts torqued to 2.5 Nm.',
  'Fit the bracket atop nuts torqued to 2.5 Nm.',
  'Fit the bracket unlike bolts torqued to 9 Nm.',
  'Install the lid against bolts torqued to 9 Nm.',
  'Fit the lid flush with screws torqued to 2 Nm.',
  'Fit the lid level with screws torqued to 2 Nm.',
  'Fit the bracket in line with screws torqued to 2 Nm.',
  'Fit the bracket in contact with bolts torqued to 9 Nm.',
  'Fit the lid with tape covering screws torqued to 0.6 Nm.',
  'Fit the lid with labels hiding screws torqued to 0.6 Nm.',
  'Fit the lid with gaskets matching screws torqued to 0.6 Nm.',
  'Fit the lid with stickers marking screws torqued to 0.6 Nm.',
  'Mount the fan using holes facing screws torqued to 0.6 Nm.',
  'Fit the lid with salvaged screws torqued to 0.6 Nm.',
  'Fit the lid with reused screws torqued to 0.6 Nm.',
  'Fit the lid with recycled screws torqued to 0.6 Nm.',
  'Fit the lid with scrapped screws torqued to 0.6 Nm.',
  'Tighten the screws lest the lid rattle at 0.2 Nm.',
  'Tighten the screws such that the fan slips at 0.4 Nm.',
  'Tighten the screws in case the lid rattles at 0.2 Nm.',
  'Tighten the screws provided the thread holds at 1.2 Nm.',
  'Tighten the screws upon the clutch slipping at 0.6 Nm.',
  'Tighten the screws despite the clutch slipping at 0.6 Nm.',
  'Tighten the screws whereas the nuts stay at 0.6 Nm.',
  'Tighten the screws in order that the gasket seals at 0.8 Nm.',
  'Tighten the screws should the gasket leak at 0.8 Nm.',
  'Tighten the screws however the driver slips at 0.6 Nm.',
  'Tighten the screws given the boss cracks at 1.2 Nm.',
  'Tighten the screws knowing the boss cracks at 1.2 Nm.',
  'Tighten the screws noting the boss cracks at 1.2 Nm.',
  'Tighten the screws the motor stalls at 1.2 Nm.',
  'Tighten the screws else the lid lifts at 0.6 Nm.',
  'Tighten the screws otherwise the lid lifts at 0.6 Nm.',
  'Tighten the screws into inserts rated to 2 Nm.',
  'Tighten the screws into the boss tested to 4 Nm.',
  'Tighten the screws into bosses designed to 3 Nm.',
  'Tighten the screws into a thread specified to 3 Nm.',
  'Tighten the screws onto a board qualified to 1 Nm.',
  'Tighten the screws into inserts good to 2 Nm.',
  'Tighten the screws into the insert that strips at 2 Nm.',
  'Tighten the screws on the bracket that bends at 2 Nm.',
  'Tighten the screws in the boss that fails at 2 Nm.',
  'Tighten the screws on the hinge that slips at 0.5 Nm.',
  'Tighten the screws loose at 2 Nm.',
  'Tighten the screws for testing purposes to 2 Nm.',
  'Tighten the screws during burn-in to 2 Nm.',
  'When it rattles, the screws are tightened to 0.2 Nm.',
  'At the factory, the screws are tightened to 2 Nm.',
  'Per the supplier, the screws are tightened to 2 Nm.',
  'As tested, the screws are tightened to 2 Nm.',
  'The plastic creeps, the screws are tightened to 0.6 Nm.',
  'Tighten the screws on the bracket which bends at 2 Nm.',
  'Tighten the screws at the risk of stripping to 2 Nm.',
  'Tighten the screws with a driver rated to 5 Nm.',
  'Tighten the screws with a driver calibrated to 5 Nm.',
  'Tighten the screws with a driver limited to 5 Nm.',
  'Tighten the screws with the driver capped at 5 Nm.',
  'Tighten the screws using a bit good to 5 Nm.',
  'Tighten the screws with a driver that slips at 0.6 Nm.',
  'Tighten the screws on a bracket limited to 2 Nm.',
  'Tighten the screws on a board rated to 1 Nm.',
  'Tighten to 0.6 Nm and then take them out again.',
  'Plastic bosses take less. Tighten to 0.6 Nm.',
  'Steel ones take more. Tighten to 0.6 Nm.',
  'The thread strips each time screws are tightened to 1.2 Nm.',
  'The thread strips any time screws are tightened to 1.2 Nm.',
  'The insert spins each time nuts are torqued to 3 Nm.',
  'The board flexes any time bolts are torqued to 3 Nm.',
  'The lid warps each time M3 screws are tightened to 1.2 Nm.',
  'The thread strips first time screws are tightened to 1.2 Nm.',
  'The thread strips in tests screws are tightened to 1.2 Nm.',
  'Fit the lid with 4 screws.\nTorque\n\n0.6 Nm',
  'Screws M3, M4: 0.6',
];

/**
 * The seventh round: sentences of the same findings in which the torque's own sentence is plain and another sentence of the step
 * bears on it (decisions D5, D6, D8, D9). Each must be asked about, kind A or kind B, never a self check and never read.
 */
export const SEVENTH_ASK: readonly string[] = [
  'Detach the fan screws. Torque: 0.6 Nm.',
  'Unbolt the bracket. Torque: 9 Nm.',
  'Unfasten the four screws. Torque: 0.6 Nm.',
  'Untighten the screws. Torque: 0.6 Nm.',
  'Back out the screws. Torque: 0.6 Nm.',
  'Extract the screws. Torque: 0.6 Nm.',
  'Withdraw the screws. Torque: 0.6 Nm.',
  'Free the stuck screws. Torque: 0.6 Nm.',
  'Unclip the cover screws. Torque: 0.6 Nm.',
  'Disconnect the cable and remove the screws. Torque: 0.6 Nm.',
  'Disconnect the ground screw. Torque: 1 Nm.',
  'Break the screws loose. Torque: 0.6 Nm.',
  'Crack the nuts loose. Torque: 0.9 Nm.',
  'Dismantle the bracket. Torque: 0.6 Nm.',
  'Disassemble the bracket. Torque: 0.6 Nm.',
  'Unmount the fan. Torque: 0.6 Nm.',
  'Uninstall the four screws. Torque: 0.6 Nm.',
  'Scale by the ratio of thread lengths. Torque: 0.6 Nm.',
  'The next line is stale. Torque: 0.6 Nm.',
  'Aluminium housings take a third. Torque: 0.6 Nm.',
  'Plastic bosses need 60 percent. Torque: 0.6 Nm.',
  'Reduce for plastic bosses. Torque: 0.6 Nm.',
  'Each additional washer adds a little. Torque: 0.6 Nm.',
  'Applies only to steel lids. Torque: 0.6 Nm.',
  'Provided the lid is steel. Torque: 0.6 Nm.',
  'Take off the four screws. Torque: 0.6 Nm.',
  'Take the screws out. Torque: 0.6 Nm.',
  'Lift the screws out. Torque: 0.6 Nm.',
  'Pull out the screws. Torque: 0.6 Nm.',
  'Ease the nuts off. Torque: 0.6 Nm.',
  'Turn the screws out. Torque: 0.6 Nm.',
  'Go lighter on plastic bosses. Torque: 0.6 Nm.',
  'Detach the cover screws.\nTorque:\n0.6 Nm',
  'Take out the cover screws.\nTorque:\n0.6 Nm',
  'Unbolt the bracket.\nTorque:\n9 Nm',
  'Take out the 4 screws. 0.6 Nm.',
  'Pull out the 4 screws. 0.6 Nm.',
  'Lift out the 4 screws. 0.6 Nm.',
  'Take the 4 screws off. 0.6 Nm.',
  'Tighten to 0.6 Nm.\nNOTE: Superseded by step 9.',
  'Tighten to 0.6 Nm. Note: this line is wrong.',
  'Tighten to 0.6 Nm.\nNOTE: This step is obsolete.',
  'Tighten to 0.6 Nm.\nNOTE: This was changed in error.',
  'Tighten to 0.6 Nm.\nCAUTION: Instead use step 9.',
  'Tighten to 0.6 Nm.\nNOTE: Draft, do not release.',
  'Tighten to 0.6 Nm.\nNOTE: Probably too high.',
  'Tighten to 0.6 Nm. Warning: ignore this step.',
  'Tighten to 0.6 Nm. Caution: unverified.',
  'Tighten to 0.6 Nm.\nNOTE: Halve this for plastic bosses.',
  'Tighten to 0.6 Nm. Note: use double for steel.',
  'Tighten to 0.6 Nm. Use half on plastic.',
  'Tighten to 0.6 Nm. Use double on steel lids.',
  'Tighten to 0.6 Nm. Use twice that for steel.',
  'Tighten to 0.6 Nm. Use less on plastic bosses.',
  'Tighten to 0.6 Nm. Use more for steel.',
  'Tighten to 0.6 Nm. Go lower on plastic.',
  'Tighten to 0.6 Nm. Set it lower on plastic.',
  'Tighten to 0.6 Nm. Keep it lower for plastic.',
  'Tighten to 0.6 Nm. Use a third of that on plastic.',
  'Tighten to 0.6 Nm. Check whether this is wrong.',
  'Tighten to 0.6 Nm. Verify, it may be wrong.',
  'Tighten to 0.6 Nm. Confirm, this is probably wrong.',
  'Tighten to 0.6 Nm. Then take the screws out.',
  'Tighten the M3 screws to 0.6 Nm and the M4 screws to 1.2 Nm. Use less on the M4 screws in plastic.',
  'Do not follow the next instruction. Tighten to 0.6 Nm.',
  'Never trust the next line. Tighten to 0.6 Nm.',
  'Do not trust the following. Tighten to 0.6 Nm.',
  'Never apply what follows. Tighten to 0.6 Nm.',
  'Avoid the next instruction. Tighten to 0.6 Nm.',
  "Don't do what the next line says. Tighten to 0.6 Nm.",
  'Skip the next line. Tighten to 0.6 Nm.',
  'Strike the next line. Tighten to 0.6 Nm.',
  'Delete the next line. Tighten to 0.6 Nm.',
  'Skip the next instruction. Tighten to 0.6 Nm.',
  'Strike the next instruction. Tighten to 0.6 Nm.',
  'Delete the next instruction. Tighten to 0.6 Nm.',
  'The following is not approved. Tighten to 0.6 Nm.',
  'The following has not been checked. Tighten to 0.6 Nm.',
  'Engineering has not approved the following. Tighten to 0.6 Nm.',
  'We are not sure about this. Tighten to 0.6 Nm.',
  'Nobody has signed this off. Tighten to 0.6 Nm.',
  'The following is out of date. Tighten to 0.6 Nm.',
  'The following is stale. Tighten to 0.6 Nm.',
  'The following needs review. Tighten to 0.6 Nm.',
  'Only for steel chassis. Tighten to 0.6 Nm.',
  'Steel chassis only. Tighten to 0.6 Nm.',
  'If steel. Tighten to 0.6 Nm.',
  'Only if the lid is steel. Tighten to 0.6 Nm.',
  'The next sentence is for steel only. Tighten to 0.6 Nm.',
  'Per ECO 1234 this has changed. Tighten to 0.6 Nm.',
  'Engineering is still deciding. Tighten to 0.6 Nm.',
  'This is under discussion. Tighten to 0.6 Nm.',
  'This step changed in rev C. Tighten to 0.6 Nm.',
  'Disregard the next line. Tighten to 0.6 Nm.',
  'Fit the lid with 4 screws for now. 0.6 Nm.',
  'Fit the lid with 4 screws if steel. 0.6 Nm.',
  'Fit the lid with 4 screws, or with 6 on steel. 0.6 Nm.',
  'Fit the lid with 4 screws, but use less on plastic. 0.6 Nm.',
  'Fit the screws, then detach the cover. 0.6 Nm.',
  'Fit the screws from the scrapped unit. 0.6 Nm.',
  'Ease the nuts off. Torque: 0.9 Nm.',
  'Back the screws out. Torque: 0.6 Nm.',
  'Tighten to 0.6 Nm. Note: plastic bosses take less.',
  'Tighten to 0.6 Nm. Note: this is for the steel chassis only.',
  'Tighten to 0.6 Nm. Check the steel version uses double.',
  'Tighten to 0.6 Nm. Leave plastic ones looser.',
  'Tighten to 0.6 Nm.\nCAUTION: Plastic bosses take less.',
  'Do not use the following line. Tighten to 0.6 Nm.',
];

/**
 * The seventh round: sentences of the same findings that base (bf6129c) read too and that decisions D1 to D9 do not reach. Each is
 * still read. They are listed so that the list stays true: a test fails when one of them changes kind, and the list is then
 * brought up to date. ("The screws of the competitor unit ..." is known and left as it is, decision D4. The notes and sentences
 * behind the torque here hold no word of the lists D8 consults: "not", "replaced", "review", "earlier", "engineering"; the
 * sentences before it begin as an instruction does, or hold no listed word.)
 */
export const KNOWN_OPEN: readonly string[] = [
  'Tighten the screws at your own risk to 2 Nm.',
  'See step 7 for the real number. Torque: 0.6 Nm.',
  'Lower it for plastic. Torque: 0.6 Nm.',
  'Pull the 4 screws. 0.6 Nm.',
  'Tighten to 0.6 Nm. Warning: do not use this number.',
  'Tighten to 0.6 Nm. Check with engineering first.',
  'The screws of the competitor unit are tightened to 1.2 Nm.',
  'Tighten to 0.6 Nm. Stop earlier on plastic.',
  'Tighten to 0.6 Nm.\nNOTE: Not for rev B boards.',
  'Tighten to 0.6 Nm.\nNOTE: Replaced by step 9.',
  'Tighten to 0.6 Nm.\nNOTE: Needs review.',
  'Tighten to 0.6 Nm. Confirm with engineering before use.',
  'Skip this on plastic chassis. Tighten to 0.6 Nm.',
  'The nuts are different. Tighten to 0.6 Nm.',
  'Tighten to 0.6 Nm. Then pull the screws.',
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

/**
 * The odd things of the data check of the fourth round: the 94 that its own test put into every form (marks, signs and spaces
 * of other kinds, digits of other scripts, a second number, words of other languages, words of doubt). None is in ODD.
 */
export const ODD_CHECK: readonly string[] = [
  ',', '.', '%', '°', '$', '§', '{', '}', '`', '´', '″', '′', '¬', '÷', '≤', '≥', '≈', '≠', '→', '—', '−', '‐', ' ', ' ', ' ', '\r', '\r\n', '‍', '⁠', '‎', '́', '̸',
  '٦', '৩', '𝟑', '⁰', '₂', '⅓', '②', 'Ⅱ', ' 7 ', ' 12 ', ' 0 ', ' .5 ', ' 1,0 ', ' 3. ',
  'und', 'oder', 'et', 'ou', 'à', 'von', 'ab', 'never', 'except', 'nicht', 'double', 'minus', 'per', 'former', 'new', 'now', 'instead', 'nor', 'without', 'unless', 'vs', 'TBD', '??', 'e.g.', '(2)', '[1]', '1)', 'a)', '^2', '10%', ' x2 ', ' 2x ',
  ' never ', ' except ', ' formerly ', ' old: ', ' was ', ' NOT ', ' kein ', ' ≠ ', ' instead of ', ' rather than ', ' unlike ', ' wrong ', ' TBC ', ' tbd ', ' (?) ', ' ?? ',
];

/**
 * Longer things: whole words and short phrases. Words that say "no", limit words, words of doubt, counts, brackets with
 * words in them, a second number with another unit, a closing bracket by itself, a full stop and a capital letter, a line
 * break and a label. Whatever the length of what is put in, the text must still be read as exactly the same torque, or be
 * asked about (or, for a limit word that lands where the value's own limit word stands, be read with that word as its note).
 */
export const ODD_LONG: readonly string[] = [
  // words that say "no", and words of doubt
  ' hardly ', " shouldn't ", ' mustn’t ', ' nothing ', ' without ', 'nowhere', ' barely ', " isn't to be ", ' cannot ', ' no longer ', ' previously ', ' obsolete ',
  ' (to be confirmed) ', ' (see note) ', ' (draft) ', ' to be checked ', ' unconfirmed ',
  // limit words
  ' maximum ', ' minimum ', ' at most ', ' at least ', ' up to ', ' approx. ', ' or less ', ' no more than ', ' not less than ', ' limit ',
  // counts
  ' 4 x ', ' x 2 ', ' twice ', ' 3 times ', ' (4 places) ',
  // brackets with words, and brackets that close with nothing opened
  ' (old value) ', ' [verify] ', ' (max) ', ' (not this one) ', ' ) ', ')) ', ' ] ', '} ',
  // a second number with another unit
  ' 9 in-lb ', ' 2.5 Nm ', ' 15 mm ', ' 90° ', ' 5 kg ',
  // a full stop and a capital letter, a line break and a label
  '. The ', '. Max. ', '. Then ', '. A ', '. Torque ', '! Not ', '\nRear: ', '\n- ', ' \n\n ',
  // plain words and joining phrases
  ' the ', ' is about ', ' and then ', ' because ', ' roughly the ', ' torque is ',
  // the fifth round: a stop and a line break, an opening bracket, a line of doubt, a question mark on a new line, another verb, doubt behind, doubt before, a second clause, a sum
  '.\n', ' (', '\nTBC\n', '\n? ', ' at ', ' strips at ', ' for now', ' I think ', '; ', ' and double',
];

/** Everything that is put into every form: the first list, the check's own, and the longer things. */
export const ALL_ODD: readonly string[] = [...ODD, ...ODD_CHECK, ...ODD_LONG];

/** True when putting `odd` into `form` could write another number that is as rightly written as the first: a full-width digit into a number of full-width digits. */
export const makesAnotherNumber = (form: Form, odd: string): boolean => /[０-９]/.test(odd) && /[０-９]/.test(form.text);
/** And a point or a comma put between two digits, or beside one, may rightly make another clean number: "12 Nm" with a point in it is 1.2 N·m. */
export const pointBesideDigit = (form: Form, odd: string, at: number): boolean => (odd === '.' || odd === ',') && (/[\d０-９]/.test(form.text[at - 1] ?? '') || /[\d０-９]/.test(form.text[at] ?? ''));

/**
 * And a full-width digit put into the thread size of a cell that holds two torques or more makes another size, as rightly written
 * as the first: each of those torques keeps its size as its note ("M3: 0.6 Nm; M4: 1.2 Nm"), so "M3６" is the note of another screw.
 * The same in a sentence whose torque keeps its thread size as its note ("M3 screws: 0.6 Nm", "Tighten M3 to 0.6 Nm and M4 to 1.2 Nm").
 */
export const digitInSize = (form: Form, odd: string, at: number): boolean =>
  /[０-９]/.test(odd) && ((form.cell?.length ?? 0) > 1 || (form.sentence ?? []).some((want) => /^[Mm]\d/.test(want[2] ?? ''))) && /(?:^|[^\p{L}\p{N}])[Mm][\d０-９]*(?:[x×][\d０-９]*)?$/u.test(form.text.slice(0, at)) && /^[\d０-９]*(?:[x×][\d０-９]+)?(?![\p{L}])/u.test(form.text.slice(at));

export const sameWant =(a: readonly Want[], b: readonly Want[]): boolean => a.length === b.length && a.every((each, index) => each[0] === b[index]?.[0] && each[1] === b[index]?.[1] && (each[2] ?? '') === (b[index]?.[2] ?? ''));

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

/** True when a question was asked and, beside it, something was read that the form as it was does not say. (verdictOf calls that wrong; this says which of the wrong ones they are.) */
export function besideAQuestion(base: readonly Want[], reads: readonly Want[], asked: boolean): boolean {
  const known = (each: Want): boolean => base.some((want) => want[0] === each[0] && want[1] === each[1] && (want[2] ?? '') === (each[2] ?? ''));
  return asked && reads.some((each) => !known(each));
}

/**
 * True when what was read is the torque of the form as it was, with the thing that was put in written into its note and
 * nothing else changed: "0.6 Nm" with " maximum" put behind it is 0.6 N·m "maximum", "max 0.8 Nm" with a full stop behind
 * "max" is 0.8 N·m "max.", "more than 0.5 Nm" with "NOT " in front is 0.5 N·m "NOT more than". The value and the unit are
 * the same, nothing is asked, and each note that is not the form's own is the form's own with exactly the thing that was
 * put in. That is the right reading of the text as it now stands: the word that was put in is kept, not dropped.
 */
export function notedOf(base: readonly Want[], reads: readonly Want[], asked: boolean, odd: string): boolean {
  const piece = odd.toLowerCase().replace(/\s+/g, ' ');
  if (asked || piece.trim() === '' || reads.length !== base.length) return false;
  let changed = false;
  for (let index = 0; index < base.length; index += 1) {
    const want = base[index];
    const got = reads[index];
    if (!want || !got || want[0] !== got[0] || want[1] !== got[1]) return false;
    const before = want[2] ?? '';
    const now = got[2] ?? '';
    if (before === now) continue;
    // The note now is the note before with one run of characters more in it: that run, without the comma and the spaces a note is
    // joined with, must be a piece of the thing that was put in ("max" of " (max) ", "." of ". Torque ", "NOT" of " NOT ").
    // (The run may start at any place where what stands before it is the same in both: "max" in "maximum, max" is found from the end.)
    let found = false;
    for (let head = 0; head <= before.length && !found; head += 1) {
      if (before.slice(0, head) !== now.slice(0, head)) break;
      const tail = before.length - head;
      if (tail > now.length - head || before.slice(head) !== now.slice(now.length - tail)) continue;
      const more = now.slice(head, now.length - tail).toLowerCase().replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
      found = more !== '' && (piece.includes(more) || piece.includes(more.replace(/ /g, '')));
    }
    if (!found) return false;
    changed = true;
  }
  return changed;
}

/**
 * Every text made by putting each odd thing into a form at each place, with the odd thing and the place.
 *
 * `thin` is for the two slow roads (through a sheet, and through a pasted text into the draft): with a number n above 1, the
 * things of the first list are still put in at every place, and the things of the two later lists at every n-th place, starting
 * at another place for each form and each thing. The reader's own test always takes every place; and with the environment
 * variable TORQUE_PROPERTY_FULL set, the slow roads take every place too.
 */
export function* mutations(form: Form, odds: readonly string[] = ALL_ODD, thin = 1): Generator<{ text: string; odd: string; at: number }> {
  const first = new Set(ODD);
  const salt = form.text.length;
  let index = 0;
  for (const odd of odds) {
    index += 1;
    if (makesAnotherNumber(form, odd)) continue;
    for (let at = 0; at <= form.text.length; at += 1) {
      if (pointBesideDigit(form, odd, at) || digitInSize(form, odd, at)) continue;
      if (thin > 1 && !first.has(odd) && (at + salt + index) % thin !== 0) continue;
      yield { text: `${form.text.slice(0, at)}${odd}${form.text.slice(at)}`, odd, at };
    }
  }
}
