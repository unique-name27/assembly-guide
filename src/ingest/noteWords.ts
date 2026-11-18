/**
 * The sentences of the notes a reader makes (IntakeNote.message). Each is a plain, whole sentence
 * about one thing in the author's file. The place is not in the sentence: it is in the note's
 * `at`, and the page shows it beside the sentence.
 */
import type { Torque } from '../schema/guide';
import { NUMBER_WORDS } from './lexicon';
import { oneUnitOf, unitValues, type TorqueCheck } from './values';

const q = (text: string) => `"${text}"`;

/** A unit as people read it: "N·m" for Nm. */
export function unitWords(unit: Torque['unit']): string {
  return unit === 'Nm' ? 'N·m' : unit === 'cNm' ? 'cN·m' : unit === 'kgf-cm' ? 'kgf·cm' : unit;
}

/** "row 14", "rows 14 to 16", "rows 3, 7 and 9". */
export function rowsWords(rows: readonly number[]): string {
  const sorted = [...rows].sort((a, b) => a - b);
  if (sorted.length === 0) return 'no rows';
  if (sorted.length === 1) return `row ${sorted[0]}`;
  const first = sorted[0] ?? 0;
  const last = sorted[sorted.length - 1] ?? 0;
  if (sorted.length >= 3 && last - first === sorted.length - 1) return `rows ${first} to ${last}`;
  return `rows ${sorted.slice(0, -1).join(', ')} and ${last}`;
}

/** The sentence for a quantity that was refused. */
export function qtyRefused(code: string, seen: string): string {
  switch (code) {
    case 'QTY_UNCLEAR':
      // "2 x 4", "2 X 4", "two x 4", "2 times four": two of them, or two times four.
      {
        const sides = /^(\S+)\s*(?:[x×*]|\bby\b|\btimes\b)\s*(\S+)$/i.exec(seen);
        const worth = (side: string): number | undefined => (/^\d+$/.test(side) ? Number(side) : NUMBER_WORDS[side.toLowerCase()]);
        const first = sides ? worth(sides[1] ?? '') : undefined;
        const second = sides ? worth(sides[2] ?? '') : undefined;
        if (first !== undefined && second !== undefined) return `${q(seen)} could be ${first} or ${first * second}. Type the number.`;
      }
      // "1 000": a 1 and then something else, or one thousand.
      if (/^\d+\s+\d+$/.test(seen)) return `${q(seen)} could be ${seen.split(/\s+/)[0] ?? ''} or ${seen.replace(/\s+/g, '')}. Type the number.`;
      // The two real readings: "1,234" is 1.234 to one reader and 1234 to another ("1,000": 1 or 1000).
      if (/^\d{1,3}[.,]\d{3}$/.test(seen)) return `${q(seen)} could be ${String(Number(seen.replace(',', '.')))} or ${seen.replace(/[.,]/, '')}. Type the number.`;
      return `${q(seen)} could be read as more than one number. Type the number.`;
    case 'QTY_ZERO':
      return `${q(seen)} is no parts at all. Type the number, or leave this row out.`;
    case 'QTY_NOT_COUNT':
      return `${q(seen)} is not a number of parts.`;
    case 'QTY_NOT_FITTED':
      return `${q(seen)} says this part is not fitted.`;
    case 'QTY_RANGE':
      return `${q(seen)} is a range, not one number. Type the number.`;
    case 'QTY_PER':
      return `${q(seen)} is a number for each of something else, not a total. Type the total.`;
    case 'QTY_TWO_VALUES':
      return `${q(seen)} gives two quantities. Type the right one.`;
    default:
      return `${q(seen)} could not be read as a number of parts. Type the number.`;
  }
}

const IN_NM: Readonly<Record<Torque['unit'], number>> = { Nm: 1, cNm: 0.01, 'in-lb': 0.1129848, 'ft-lb': 1.355818, 'kgf-cm': 0.0980665 };

/**
 * What a note about a refused torque carries beside its sentence: the one unit the text it quotes names (see IntakeNote.unit).
 * A unit is said only when the text holds a value with it, a number straight before a torque unit: from a sentence that names a
 * unit and no value ("The Nm figure is on the label") no unit is chosen for the author.
 */
export const torqueUnitOf = (seen: string): { unit: Torque['unit'] | null } => ({ unit: unitValues(seen).length > 0 ? oneUnitOf(seen) : null });

/** The units a torque can be shown in, as a person reads them. */
const UNITS_SHOWN = 'N·m, cN·m, in-lb, ft-lb or kgf·cm';

/** A torque as a person reads it: "0.6 N·m", "0.8 N·m (max)". */
export function torqueWords(torque: { value: number; unit: Torque['unit']; note?: string | undefined }): string {
  return `${String(torque.value)} ${unitWords(torque.unit)}${torque.note !== undefined && torque.note.trim() !== '' ? ` (${torque.note.trim()})` : ''}`;
}

/**
 * The sentence for a torque that was refused (a question of kind A: the author types the value).
 *
 * `seen` is what the sentence quotes: a whole cell, or a whole sentence as the author wrote it, never a stretch from inside one.
 * `part` is the value in it that the refusal is about ("06 Nm" in "Tighten to 06 Nm"), when that is less than the whole.
 * `source` is where the words stood: a spreadsheet ("your file"), a Word document ("your document"), or text that was pasted.
 */
export function torqueRefused(code: string, seen: string, part: string = seen, source: 'file' | 'text' | 'document' = 'file'): string {
  // (When the text that is shown names no one unit, the author must choose it: the sentence says so.)
  const typeValue = oneUnitOf(seen) === null ? 'Type the value and choose its unit.' : 'Type the value.';
  switch (code) {
    case 'TORQUE_RANGE':
      return part === seen ? `${q(seen)} is a range. Type the one value to show, or choose no torque.` : `${q(seen)} gives a range. Type the one value to show, or choose no torque.`;
    case 'TORQUE_NO_UNIT':
      return `The torque ${q(seen)} has no unit. Type the value and choose its unit, or choose no torque.`;
    case 'TORQUE_UNIT_UNKNOWN':
      return `${q(seen)} is in a unit this tool cannot show. Type the value in ${UNITS_SHOWN}, or choose no torque.`;
    case 'TORQUE_UNCLEAR': {
      // "06 Nm": a whole number with a nought in front is six, or 0.6 with its point left out.
      const nought = /^0(\d+)(?![\d.,])/.exec(part);
      if (nought) return `${q(seen)} could be ${Number(nought[1])} or 0.${nought[1]}. ${typeValue}`;
      if (part.includes(',')) return `${q(seen)} could be read two ways, because of the comma. ${typeValue}`;
      if (/\d\s+\d/.test(part)) return `${q(seen)} could be read two ways, because of the space in the number. ${typeValue}`;
      // A number too long to be held exactly: it would be shown rounded.
      if (/\d{16,}/.test(part.replace(/[.,]/g, ''))) return `${q(seen)} has more digits than this tool can keep. ${typeValue}`;
      // A mark in or against the number that is not a digit: a raised dot, an apostrophe, a raised digit, a second point.
      // (Looked for in the number only: what stands before the unit's first letter.)
      const number = /^[^A-Za-z]*/.exec(part)?.[0] ?? '';
      const mark = /[^\d.,\s]/u.exec(number)?.[0] ?? /[.,]/.exec(number)?.[0];
      return mark ? `${q(seen)} could be read two ways, because of the ${q(mark)} in the number. ${typeValue}` : `${q(seen)} could be read two ways. ${typeValue}`;
    }
    case 'TORQUE_FRACTION':
      return `${q(seen)} is written as a fraction. Type the value with a decimal point, such as 0.5, or choose no torque.`;
    case 'TORQUE_SIGN':
      return `${q(seen)} has a sign in front of the value that this tool does not read. Type the one value to show, or choose no torque.`;
    case 'TORQUE_ZERO':
      return `${q(seen)} is a torque of nothing. Type the value, or choose no torque.`;
    case 'TORQUE_UNITS_DISAGREE': {
      // "0.6 N·m (6.3 in-lb)", whatever joins the two: say the first and the one that is not the same, and what the first is in that one's unit.
      const values = unitValues(part);
      const first = values[0];
      const firstUnit = first?.unit ?? null;
      if (first && firstUnit) {
        const a = Number(first.number.replace(',', '.'));
        for (const other of values.slice(1)) {
          if (!other.unit || other.unit === firstUnit) continue;
          const same = (a * IN_NM[firstUnit]) / IN_NM[other.unit];
          const b = Number(other.number.replace(',', '.'));
          if (Math.abs(same - b) <= 0.03 * Math.max(same, b)) continue;
          const shown = same >= 100 ? same.toFixed(0) : same >= 10 ? same.toFixed(1).replace(/\.0$/, '') : same.toFixed(same >= 1 ? 1 : 2);
          return `Your ${source} says ${first.number} ${unitWords(firstUnit)} and ${other.number} ${unitWords(other.unit)}. Those are not the same: ${first.number} ${unitWords(firstUnit)} is ${shown} ${unitWords(other.unit)}. Type the one value to show and choose its unit, or choose no torque.`;
        }
      }
      return `${q(seen)} gives two torques that are not the same. Type the one value to show and choose its unit, or choose no torque.`;
    }
    case 'TORQUE_TWO':
      return `${q(seen)} gives more than one torque, and does not say for each of them which screws it is for. Type the one value to show and choose its unit, or choose no torque. A second torque can be added with "Edit the words".`;
    default:
      return `${q(seen)} could not be read as a torque. Type the value and its unit, or choose no torque.`;
  }
}

/**
 * The sentence for a torque that could not be read whose sentence may not be about tightening at all (it holds no tightening
 * verb and no torque label: "The thread strips at 1.2 Nm"). It says what the author must decide; the safe answer, no torque
 * from this sentence, is the first one on the card.
 */
export function torqueMayNot(seen: string): string {
  return `This sentence names a torque, and the tool cannot tell whether it is the one to tighten to: ${q(seen)}. Should the guide show a torque from it?`;
}

/**
 * The sentence for a question of kind B ("check this torque"): the torque's own sentence was understood, and something else in
 * the step may bear on it. It quotes the torque's sentence, says what was read, and quotes the other sentence or line.
 */
export function torqueCheck(check: TorqueCheck): string {
  // (A cell with no unit of its own is quoted as written, under its column's heading.)
  if (check.heading !== undefined) return `${q(check.sentence)} in the column ${q(check.heading)} was read as ${torqueWords(check.reading)}. This step also says ${q(check.other)}. Keep ${torqueWords(check.reading)}, type another value and its unit, or remove the torque.`;
  // (The self check: the question is about the torque's own sentence alone.)
  if (check.self) return `${q(check.sentence)} was read as ${torqueWords(check.reading)}. Is that right? Keep ${torqueWords(check.reading)}, type another value and its unit, or remove the torque.`;
  return `${q(check.sentence)} was read as ${torqueWords(check.reading)}. This step also says ${q(check.other)}. Keep ${torqueWords(check.reading)}, type another value and its unit, or remove the torque.`;
}

export const NOTE_WORDS = {
  decimalComma: (seen: string, value: number) => `${seen} was read as ${value}.`,
  hiddenRows: (rows: readonly number[]) => `${rows.length === 1 ? '1 hidden row was' : `${rows.length} hidden rows were`} left out (${rowsWords(rows)}).`,
  hiddenCols: (letters: readonly string[]) => `${letters.length === 1 ? `1 hidden column was left out (column ${letters[0]})` : `${letters.length} hidden columns were left out (columns ${letters.join(', ')})`}.`,
  unusedCols: (count: number) => `${count === 1 ? '1 column is' : `${count} columns are`} not used and not kept.`,
  skipped: (row: number, why: string) => `Row ${row} was skipped: ${why}.`,
  wholeProduct: (row: number) => `Row ${row} is the whole product. It was left out.`,
  rowsAdded: (rows: readonly number[], total: number) => `Rows ${rows.slice(0, -1).join(', ')} and ${rows[rows.length - 1]} have the same part number and name. They were added together: ${total}.`,
  noQuantities: () => 'Your file gives no quantities, so they could not be checked against the model.',
  cellIsDate: (row: number, column: string, shown: string) => `Row ${row}, ${column} shows a date (${shown}). Excel may have changed what was typed. Type it again here.`,
  cellError: (row: number, column: string, shown: string) => `Row ${row}, ${column} shows an Excel error (${shown}).`,
  noShapeUnclear: (row: number, seen: string) => `Row ${row}, Not in the 3D model says ${q(seen)}. That is not yes or no, so it was not used.`,
  manyParts: (row: number) => `Row ${row} names several parts in one cell. Give each part its own row.`,
  pnWasNumber: () => 'Excel stored this part number as a number, so zeros at the front may be missing.',
  pnShortened: (shown: string) => `Excel shortened this part number to ${shown}. Type the whole number here.`,
  numberingRestarts: (row: number, steps: number) => `The step numbers start again at row ${row}. The steps are kept in the order of the file and numbered 1 to ${steps} here.`,
  numberRepeats: (label: string, first: number, again: number) => `Step number ${label} is used at row ${first} and again at row ${again}. They are two steps here. Join them if they are one.`,
  valueDiffers: (step: string, what: string, rows: readonly number[], appended: boolean) =>
    `Step ${step} has two different ${what} (${rowsWords(rows)}). ${appended ? 'The second was added to the details.' : 'The first is used.'}`,
  textNamesTorque: (seen: string) => `This text names a torque and is not part of any step: ${q(seen)}. If it applies, add it to the steps it is for.`,
  columnLikeTorque: (letter: string) => `Column ${letter} is not used, and every filled cell in it reads as a torque. Nothing was read from it. If it holds the torques, choose Torque for it and read the file again.`,
  columnLikeTorqueShown: (letter: string, heading: string, cell: string) => `Column ${letter}, headed ${q(heading)}, was not read as the torque, but its cells read as torques, such as ${q(cell)}. Nothing was read from it. If it holds the torques, choose Torque for it.`,
  noTorqueRows: (rows: number) => `${rows === 1 ? '1 row gives' : `${rows} rows give`} no torque (a dash or n/a).`,
  torqueUnitCell: (torque: string, unit: string) => `The torque says ${q(torque)}, but the Torque unit column says ${q(unit)}. Type the value and its unit, or choose no torque.`,
  torqueUnitCellNot: (unit: string) => `The Torque unit cell says ${q(unit)}, which is not a unit this tool knows. Type the value and choose its unit, or choose no torque.`,
  sideUnreadable: (seen: string) => `${q(seen)} is not a side. Write above, below, front, rear, left or right.`,
  noStepsFound: () => 'No numbered steps were found. Number the steps (1., 2., 3.) or use a numbered list, then read it again.',
  stepsNumbered: (steps: number) => `The steps are numbered 1 to ${steps} here, in the order of your document.`,
  picturesLeftOut: (count: number) => `${count === 1 ? '1 picture was' : `${count} pictures were`} left out. Pictures are not read.`,
  tableAsText: (para: number) => `The table at paragraph ${para} is not a parts list or a step table. It was read as plain paragraphs.`,
  notEnglish: () => 'This does not look like English, so nothing was picked out of the sentences. The steps arrive as plain text.',
  encodingGuessed: () => 'This text file does not say how it is encoded. It was read as Windows-1252 (Western European).',
  encodingUnsure: () =>
    'This text file does not say how it is encoded, and a few places in it look like UTF-8. It was read as Windows-1252 (Western European). Look at the letters with accents in the names and words here. If they are wrong, save the file again as UTF-8 and read it again.',
  encodingDamaged: (places: number) =>
    `${places === 1 ? '1 place in this text file is' : `${places} places in this text file are`} damaged and ${places === 1 ? 'shows' : 'show'} as "\uFFFD". Look for that sign in the names and words here, or save the file again as UTF-8 and read it again.`,
  headerNotFound: () => 'No row of column headings was found in the first 30 rows. Say which row holds them.',
  sheetEmpty: (sheet: string) => (sheet === '' ? 'The file has no rows.' : `The sheet ${q(sheet)} has no rows.`),
  sheetTooLong: (sheet: string, rows: number, most: number) => `${sheet === '' ? 'The file' : `The sheet ${q(sheet)}`} has ${rows.toLocaleString('en-GB')} rows. The most this tool reads is ${most.toLocaleString('en-GB')}.`,
  // ("The last heading that was read": true of a stray cell far to the right, and true of headings that stand beyond a wide gap.)
  sheetTooWide: (sheet: string, lastColumn: string, readTo: string, known: boolean, gap = 16) =>
    `${sheet === '' ? 'The file' : `The sheet ${q(sheet)}`} has something as far right as column ${lastColumn}${known ? `, more than ${gap} columns past the last heading that was read` : ''}. Columns after ${readTo} were not read.`,
} as const;
