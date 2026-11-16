// Small things a reader used to let through: a lone cell in a column with no heading, a guide's
// name taken from a "Name:" line, counts written as two number words or as 0, a second cable
// swallowed into the first one's label, and a text file that is UTF-8 with a few damaged bytes.
import { describe, expect, it } from 'vitest';
import { textToBlocks } from './blocks';
import { decodeText } from './csv';
import { gridFromRows, type Grid } from './grid';
import { findHeader, mapColumns } from './headers';
import { OTHER_LABEL, type Intake } from './intake';
import { findCable, findMentions, readProcedure } from './procedure';
import { readInstructions } from './read';
import { readStepSheet } from './stepSheet';

const HEAD = ['Step', 'Instruction', 'Part number', 'Part name', 'Quantity'];

function read(rows: readonly (readonly (string | number | null)[])[], options: Parameters<typeof gridFromRows>[1] = { sheet: 'Steps' }, about?: Grid): Intake {
  const grid = gridFromRows(rows, options);
  const header = findHeader(grid);
  if (!header) throw new Error('no heading row');
  return readStepSheet(grid, mapColumns(grid, header, 'steps'), { name: 'typed.xlsx', type: 'xlsx' }, about);
}
const procedure = (text: string): Intake => readProcedure(textToBlocks(text), { name: 'Pasted text', type: 'text' });

describe('a lone cell in a column that has no heading', () => {
  it('is never kept: the row is skipped, and its text is in nothing the reader gives back', () => {
    const intake = read([HEAD, [1, 'Fit the lid', null, 'Lid', 1], [null, null, null, null, null, null, 'call Bob 555-0101 about the discount'], [2, 'Fit the fans', null, 'Fan', 6]]);
    expect(intake.steps.map((step) => step.section?.value)).toEqual([undefined, undefined]);
    expect(JSON.stringify(intake)).not.toContain('Bob');
    expect(JSON.stringify(intake)).not.toContain('555');
    expect(intake.notes.map((note) => [note.code, note.level, note.message, note.at?.text])).toEqual([['ROW_SKIPPED', 'info', 'Row 3 was skipped: nothing in it is in a column that is used.', '']]);
  });

  it('the same in a column to the left of the headings, and under a heading that is not used', () => {
    const left = read([[null, ...HEAD], [null, 1, 'Fit the lid', null, 'Lid', 1], ['internal: margin 40%'], [null, 2, 'Fit the fans', null, 'Fan', 6]]);
    expect(left.steps.map((step) => step.section?.value)).toEqual([undefined, undefined]);
    expect(JSON.stringify(left)).not.toContain('margin');
    const unused = read([[...HEAD, 'Supplier'], [1, 'Fit the lid', null, 'Lid', 1, null], [null, null, null, null, null, 'Fans R Us'], [2, 'Fit the fans', null, 'Fan', 6, null]]);
    expect(unused.steps.map((step) => step.section?.value)).toEqual([undefined, undefined]);
    expect(JSON.stringify(unused)).not.toContain('Fans R Us');
  });

  it('a lone cell in a column that is used is still a section heading, and so is a cell merged across the sheet', () => {
    const intake = read([HEAD, ['Mainboard'], [1, 'Fit the board', null, 'Mainboard', 1], ['Cables', null, null, null, null], [2, 'Fit the fans', null, 'Fan', 6]], { sheet: 'Steps', merges: [[3, 0, 3, 4]] });
    expect(intake.steps.map((step) => [step.section?.value, step.section?.rule])).toEqual([
      ['Mainboard', 'section.banner'],
      ['Cables', 'section.banner'],
    ]);
  });
});

describe('the name of the guide', () => {
  const body = [HEAD, [1, 'Fit the lid', null, 'Lid', 1]];

  it('comes from a "Title:" line, which wins over a "Name:" line wherever each stands', () => {
    for (const lines of [
      [['Name: Internal price list'], ['Title: 4U server']],
      [['Title: 4U server'], ['Name: Internal price list']],
    ]) {
      const intake = read([...lines, ...body]);
      expect(intake.about.title).toMatchObject({ value: '4U server', rule: 'meta.preamble' });
      expect(JSON.stringify(intake.about)).not.toContain('price list');
    }
  });

  it('with no "Title:" line, a "Name:" or "Product:" line is used and marked as coming from another label', () => {
    const named = read([['Name: Internal price list'], ...body]);
    expect(named.about.title).toEqual({ value: 'Internal price list', at: { place: 'sheet "Steps", row 1', sheet: 'Steps', row: 1, col: 'A', text: 'Name: Internal price list' }, rule: `meta.preamble${OTHER_LABEL}` });
    const product = read([['Product', 'Falcon'], ...body]);
    expect(product.about.title).toMatchObject({ value: 'Falcon', rule: `meta.preamble${OTHER_LABEL}` });
    // Two of them: the first is used.
    expect(read([['Name: A'], ['Product: B'], ...body]).about.title?.value).toBe('A');
  });

  it('a "Title" row of the About sheet wins over a "Name:" line above the headings', () => {
    const about = gridFromRows([['Field', 'Value'], ['Title', '4U server']], { sheet: 'About' });
    expect(read([['Name: Internal price list'], ...body], { sheet: 'Steps' }, about).about.title).toMatchObject({ value: '4U server', rule: 'meta.about-sheet' });
    const nameOnly = gridFromRows([['Field', 'Value'], ['Name', 'Falcon']], { sheet: 'About' });
    expect(read(body, { sheet: 'Steps' }, nameOnly).about.title).toMatchObject({ value: 'Falcon', rule: `meta.about-sheet${OTHER_LABEL}` });
  });
});

describe('a count in a sentence', () => {
  it('"twenty one screws" is not 20 of "one screws": it is a count this reader cannot read, and is asked about', () => {
    const [mention] = findMentions('Install twenty one screws.');
    expect(mention?.qty).toBeUndefined();
    expect(mention?.name.value).toBe('screws');
    expect(mention?.refused).toMatchObject({ code: 'QTY_UNREADABLE', seen: 'twenty one' });
    const intake = procedure('1. Install twenty one screws.');
    expect(intake.lines.map((line) => [line.name?.value, line.qty?.value])).toEqual([['screws', undefined]]);
    expect(intake.notes.map((note) => [note.code, note.level, note.message, note.line])).toEqual([['QTY_UNREADABLE', 'check', '"twenty one" could not be read as a number of parts. Type the number.', 'p:1#1']]);
  });

  it.each([
    ['Install twenty-one screws.', 'twenty-one'],
    ['Install thirty screws.', 'thirty'],
    ['Fit forty-two washers.', 'forty-two'],
  ])('a number in words above twenty is seen as a count and asked about: %s', (text, seen) => {
    const [mention] = findMentions(text);
    expect(mention?.qty).toBeUndefined();
    expect(mention?.refused).toMatchObject({ code: 'QTY_UNREADABLE', seen });
    expect(mention?.name.value).not.toContain(seen);
  });

  it('number words that are read are read as before', () => {
    expect(findMentions('Install twenty screws.')[0]?.qty?.value).toBe(20);
    expect(findMentions('Secure with nine (9) M3 x 4 mm screws.')[0]?.qty?.value).toBe(9);
    expect(findMentions('Fit two 4 mm spacers.')[0]?.qty?.value).toBe(2);
  });

  it('"0 screws" is no parts at all: the count is refused, never kept as a number', () => {
    const [mention] = findMentions('Install 0 screws.');
    expect(mention?.qty).toBeUndefined();
    expect(mention?.refused).toMatchObject({ code: 'QTY_ZERO', seen: '0' });
    const intake = procedure('1. Install 0 screws.');
    expect(intake.lines[0]?.qty).toBeUndefined();
    expect(intake.notes.map((note) => [note.code, note.message])).toEqual([['QTY_ZERO', '"0" is no parts at all. Type the number, or leave this row out.']]);
  });
});

describe('two cables in one sentence', () => {
  const two = 'Connect the fan cable from FAN on the mainboard to FAN IN on the fan wall and the power cable from PWR on the mainboard to PWR IN on the GPU board.';

  it('a second cable inside what was taken for the ends of the first is flagged, and nothing is read from it', () => {
    expect(findCable(two)).toMatchObject({ two: true });
    expect(findCable(two)?.fromLabel).toBeUndefined();
    const intake = procedure(`1. ${two}`);
    expect(intake.steps[0]?.flags.map((flag) => flag.value)).toEqual(['two-cables']);
    expect(intake.lines.filter((line) => line.cable !== undefined)).toEqual([]);
    expect(JSON.stringify(intake.lines)).not.toContain('and the power cable from');
  });

  it('one cable is read as before', () => {
    const one = findCable('Connect the fan cable from FAN on the mainboard to FAN IN on the fan wall.');
    expect(one).toMatchObject({ two: false, name: { value: 'fan cable' }, fromLabel: { value: 'FAN' }, fromPart: { value: 'mainboard' }, toLabel: { value: 'FAN IN' }, toPart: { value: 'fan wall' } });
    expect(findCable('Plug the power cable into PWR IN on the GPU board.')).toMatchObject({ two: false, toLabel: { value: 'PWR IN' }, toPart: { value: 'GPU board' } });
  });
});

describe('a text file that is UTF-8 apart from a few bytes', () => {
  const table = 'Step,Instruction,Part number,Part name,Quantity,Torque\n1,Fit the lid – carefully,,Top lid,1,\n1,,MS-0304-ZN,Screw M3 × 4 mm,16,0.6 N·m\n2,Größe prüfen,SNK-P0088AP4,Heatsink,2,\n';
  const good = new TextEncoder().encode(table);
  const damaged = good.slice();
  damaged[40] = 0xff;

  it('is read as UTF-8, with the damaged place shown, not as Windows-1252 with every such letter wrong', () => {
    const got = decodeText(damaged);
    expect(got.encoding).toBe('utf-8');
    expect(got.damaged).toBe(1);
    expect(got.text).toContain('Screw M3 × 4 mm');
    expect(got.text).toContain('Größe prüfen');
    expect(got.text.split('�')).toHaveLength(2);
    expect(decodeText(good)).toEqual({ text: table, encoding: 'utf-8' });
  });

  it('and the author is asked to look: the note is a "check", not a line in a list', async () => {
    const read = await readInstructions(damaged, 'steps.csv', {});
    if (read.state !== 'read') throw new Error(read.note.message);
    expect(read.intake.notes.filter((note) => note.code.startsWith('ENCODING'))).toEqual([
      { code: 'ENCODING_DAMAGED', level: 'check', message: '1 place in this text file is damaged and shows as "�". Look for that sign in the names and words here, or save the file again as UTF-8 and read it again.' },
    ]);
    expect(read.intake.steps[0]?.torque.map((torque) => torque.value)).toEqual([{ value: 0.6, unit: 'Nm', line: 'r:csv!3' }]);
  });

  it('a file that really is Windows-1252 is read as that, and only says so', async () => {
    const bytes = Uint8Array.from([...'Step,Part name,Quantity\n1,Power cord 2 m '].map((char) => char.charCodeAt(0)).concat([0x96], [...' C19,4\n'].map((char) => char.charCodeAt(0))));
    expect(decodeText(bytes)).toMatchObject({ encoding: 'windows-1252' });
    expect(decodeText(bytes).damaged).toBeUndefined();
    const read = await readInstructions(bytes, 'bom.csv', {});
    if (read.state !== 'read') throw new Error(read.note.message);
    expect(read.intake.notes.filter((note) => note.code.startsWith('ENCODING')).map((note) => [note.code, note.level])).toEqual([['ENCODING_GUESSED', 'info']]);
  });
});
