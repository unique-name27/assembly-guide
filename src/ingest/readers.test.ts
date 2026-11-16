// The only tests that load the two libraries (the spreadsheet reader and the Word reader).
//
// They prove what the rest of src/ingest takes for granted: that the libraries report hidden rows,
// merged cells, the text a cell shows, dates and errors; that tracked deletions are dropped; and
// that every binary fixture decodes to what its readable source says. The fixtures are made by
// tools/fixtures/make-instructions.mjs (npm run fixtures:instructions), never by a test.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import mammothLibrary from 'mammoth';
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { makeDocx } from '../../tools/fixtures/docx.mjs';
import { htmlToBlocks, textToBlocks, type Block } from './blocks';
import { csvToGrid, decodeText } from './csv';
import { docxToBlocks, STYLE_MAP, type MammothLike } from './docx';
import type { Grid } from './grid';
import type { Intake } from './intake';
import { MOST_BYTES, readInstructions, readPastedText, type Readers, type XlsxLike } from './read';
import { sniffFile } from './sniff';
import { READ_OPTIONS, workbookToGrids, type WorkbookLike } from './xlsxGrid';

const readers: Readers = { xlsx: XLSX as unknown as XlsxLike, mammoth: mammothLibrary as unknown as MammothLike };
const dir = resolve(process.cwd(), 'fixtures', 'standin-4u', 'instructions');
const bytesOf = (name: string): Uint8Array => new Uint8Array(readFileSync(resolve(dir, name)));
const textOf = (name: string): string => readFileSync(resolve(dir, name), 'utf8');
const texts = (grid: Grid): string[][] => grid.cells.map((row) => row.map((cell) => cell.text));
const gridsOf = (name: string): Grid[] => workbookToGrids(XLSX.read(bytesOf(name), { ...READ_OPTIONS }) as unknown as WorkbookLike).grids;

async function intakeOf(name: string, options = {}): Promise<Intake> {
  const result = await readInstructions(bytesOf(name), name, readers, options);
  if (result.state !== 'read') throw new Error(`${name} was refused: ${result.note.message}`);
  return result.intake;
}

/** What an Intake says, without where it said it: the values only, in order. */
function saying(intake: Intake): unknown {
  const value = <T>(fact: { value: T } | undefined): T | null => (fact ? fact.value : null);
  const line = (row: Intake['lines'][number]) => ({
    pn: value(row.pn),
    name: value(row.name),
    qty: value(row.qty),
    unit: value(row.unit),
    found: value(row.found),
    fitted: value(row.fitted),
    noShape: value(row.noShape),
    order: value(row.order),
    from: value(row.from),
    cable: row.cable ? Object.fromEntries(Object.entries(row.cable).map(([key, fact]) => [key, fact.value])) : null,
  });
  return {
    input: intake.input,
    about: { title: value(intake.about.title), minutes: value(intake.about.minutes), people: value(intake.about.people), intro: value(intake.about.intro), tools: intake.about.tools.map((tool) => tool.value) },
    fitted: intake.lines.filter((row) => row.step === null).map(line),
    steps: intake.steps.map((step) => ({
      section: value(step.section),
      title: value(step.title),
      details: step.details.map((detail) => detail.value),
      way: value(step.way),
      tools: step.tools.map((tool) => tool.value),
      torque: step.torque.map((torque) => ({ value: torque.value.value, unit: torque.value.unit, note: torque.value.note ?? null, onRow: intake.lines.filter((row) => row.step === step.key).findIndex((row) => row.key === torque.value.line) })),
      callouts: step.callouts.map((callout) => callout.value),
      checks: step.checks.map((check) => check.value),
      goesOn: value(step.goesOn),
      flags: step.flags.map((flag) => flag.value),
      rows: intake.lines.filter((row) => row.step === step.key).map(line),
    })),
  };
}

/** The first block of a Word fixture is its title, in the Title style. */
const titled = (block: unknown, index: number): unknown => (index === 0 ? { ...(block as object), title: true } : block);

/** A block without what only one road carries: bold and styles (Word), the typed number (text). */
function plain(block: Block): unknown {
  if (block.kind === 'table') return { kind: 'table', n: block.n, rows: texts(block.grid) };
  if (block.kind === 'heading') return block;
  if (block.kind === 'para') return { kind: 'para', text: block.text, n: block.n };
  return { kind: 'item', text: block.text, ordered: block.ordered, depth: block.depth, list: block.list, n: block.n };
}

describe('the spreadsheet library reports what the readers need', () => {
  // A small workbook with one of everything, written and read back.
  const sheet: XLSX.WorkSheet = XLSX.utils.aoa_to_sheet([
    ['Assembly procedure', null, null, null, null],
    ['Op', 'P/N', 'QTY', 'Torque (Nm)', 'When'],
    [1, 'MS-0304-ZN', 9, 0.6, null],
    [null, '0304', 16, '0,6', null],
    [2, 304, 'x16', 0.6, null],
    ['hidden', 'H-1', 1, null, null],
    ['Total', null, 42, null, null],
  ]);
  sheet['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 3 } },
    { s: { r: 2, c: 0 }, e: { r: 3, c: 0 } },
  ];
  sheet['!rows'] = [];
  sheet['!rows'][5] = { hidden: true };
  sheet['!cols'] = [];
  sheet['!cols'][4] = { hidden: true };
  (sheet.D3 as XLSX.CellObject).z = '0.00';
  (sheet.B5 as XLSX.CellObject).z = '0000';
  sheet.C7 = { t: 'n', v: 42, f: 'SUM(C3:C6)' };
  sheet.D7 = { t: 'e', v: 0x17, w: '#REF!' };
  sheet.E3 = { t: 'n', v: 46024, z: 'd-mmm-yy' };
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Steps');
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Field', 'Value']]), 'About');
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['kept out of sight']]), 'Costs');
  book.Workbook = { Sheets: [{ Hidden: 0 }, { Hidden: 0 }, { Hidden: 1 }] };
  const written = new Uint8Array(XLSX.write(book, { type: 'buffer', bookType: 'xlsx', cellStyles: true }) as ArrayBufferLike);
  const back = workbookToGrids(XLSX.read(written, { ...READ_OPTIONS }) as unknown as WorkbookLike);
  const grid = back.grids[0];
  const cell = (r: number, c: number) => grid?.cells[r]?.[c];

  it('sheets that are hidden are named and not read', () => {
    expect(back.grids.map((one) => one.sheet)).toEqual(['Steps', 'About']);
    expect(back.hiddenSheets).toEqual(['Costs']);
  });

  it('hidden rows and hidden columns are reported (the workbook must be read with cellStyles)', () => {
    expect(grid?.hiddenRows).toEqual([6]);
    expect(grid?.hiddenCols).toEqual([4]);
    const without = workbookToGrids(XLSX.read(written, { type: 'array' }) as unknown as WorkbookLike).grids[0];
    expect(without?.hiddenRows, 'without cellStyles the library does not say which rows are hidden: READ_OPTIONS must keep it').toEqual([]);
  });

  it('merged cells are empty and say where their first cell is', () => {
    expect(cell(0, 0)).toEqual({ text: 'Assembly procedure', type: 'text' });
    expect(cell(0, 3)).toEqual({ text: '', type: 'empty', from: { r: 0, c: 0 } });
    expect(cell(3, 0)).toEqual({ text: '', type: 'empty', from: { r: 2, c: 0 } });
  });

  it('a cell gives the text the sheet shows: "0.60" for 0.6, "0304" for the number 304 shown with four digits', () => {
    expect(cell(2, 3)).toEqual({ text: '0.60', type: 'number' });
    expect(cell(4, 1)).toEqual({ text: '0304', type: 'number' });
    expect(cell(3, 1)).toEqual({ text: '0304', type: 'text' });
    expect(cell(3, 3)).toEqual({ text: '0,6', type: 'text' });
    expect(cell(4, 2)).toEqual({ text: 'x16', type: 'text' });
  });

  it('a date cell says it is a date, an error cell that it is an error, and a formula gives its stored result', () => {
    expect(cell(2, 4)?.type).toBe('date');
    expect(cell(6, 3)).toEqual({ text: '#REF!', type: 'error' });
    expect(cell(6, 2)).toEqual({ text: '42', type: 'number' });
  });

  it('empty rows at the end are dropped before the row limit is looked at', () => {
    const long: XLSX.WorkSheet = XLSX.utils.aoa_to_sheet([['Step', 'Part name'], [1, 'Lid']]);
    long['!ref'] = 'A1:B60000';
    const grids = workbookToGrids({ SheetNames: ['S'], Sheets: { S: long as unknown as WorkbookLike['Sheets'][string] } });
    expect(grids.tooLong).toEqual([]);
    expect(grids.grids[0]?.cells).toHaveLength(2);
  });
});

describe('the Word library gives what the block reader needs', () => {
  const bytes = makeDocx([
    { kind: 'heading', level: 1, text: 'Server' },
    { kind: 'item', list: 1, ordered: true, depth: 0, text: 'Fit the memory.\nSecond line after a soft return.' },
    { kind: 'item', list: 1, ordered: true, depth: 1, text: 'Open both latches.' },
    { kind: 'para', runs: [{ text: 'Warning', bold: true }, { text: ' Do not touch the gold pins.' }] },
    { kind: 'para', text: 'Lower it straight down.', style: 'Caution' },
    { kind: 'picture' },
    { kind: 'item', list: 1, ordered: true, depth: 0, runs: [{ text: 'Seat ' }, { text: 'one ', deleted: true }, { text: 'both ', inserted: true }, { text: 'processors & <check> them.' }] },
    { kind: 'table', rows: [['Item', 'Qty'], ['Lid', '1']] },
  ]);

  it('lists inside lists, soft returns, bold, a named style, a table; tracked deletions are dropped and insertions kept; pictures are counted', async () => {
    const { blocks, notes } = await docxToBlocks(bytes, readers.mammoth as MammothLike);
    expect(blocks).toEqual([
      { kind: 'heading', level: 1, text: 'Server', n: 1, title: true },
      { kind: 'item', text: 'Fit the memory.\nSecond line after a soft return.', bold: [], ordered: true, depth: 0, list: 1, n: 2 },
      { kind: 'item', text: 'Open both latches.', bold: [], ordered: true, depth: 1, list: 1, n: 3 },
      { kind: 'para', text: 'Warning Do not touch the gold pins.', bold: [[0, 7]], style: null, n: 4 },
      { kind: 'para', text: 'Lower it straight down.', bold: [], style: 'caution', n: 5 },
      { kind: 'item', text: 'Seat both processors & <check> them.', bold: [], ordered: true, depth: 0, list: 2, n: 6 },
      expect.objectContaining({ kind: 'table', n: 7 }),
    ]);
    const table = blocks[6];
    expect(table?.kind === 'table' && texts(table.grid)).toEqual([
      ['Item', 'Qty'],
      ['Lid', '1'],
    ]);
    expect(notes).toEqual([{ code: 'PICTURES_LEFT_OUT', level: 'info', message: '1 picture was left out. Pictures are not read.' }]);
  });

  it('the HTML it gives is what htmlToBlocks is tested on (the style map is this project\'s)', async () => {
    const html = (await mammothLibrary.convertToHtml({ buffer: Buffer.from(bytes) }, { styleMap: [...STYLE_MAP] })).value;
    expect(html).toContain('<h1 class="title">Server</h1>');
    expect(html).toContain('<p class="caution">');
    expect(html).toContain('<strong>Warning</strong>');
    expect(html).not.toContain('one ');
    expect(htmlToBlocks(html).map((block) => block.kind)).toEqual(['heading', 'item', 'item', 'para', 'para', 'item', 'table']);
  });
});

describe('sniffFile says what a file is by its content', () => {
  const fixtures: [string, string][] = [
    ['template-steps.csv', 'table-text'],
    ['steps-clean.csv', 'table-text'],
    ['sources/steps-clean.table.csv', 'table-text'],
    ['sources/bom-clean.table.csv', 'table-text'],
    ['bom-messy.csv', 'table-text'],
    ['steps-clean.xlsx', 'xlsx'],
    ['steps-messy.xlsx', 'xlsx'],
    ['bom-clean.xlsx', 'xlsx'],
    ['procedure-clean.docx', 'docx'],
    ['procedure-messy.docx', 'docx'],
    ['procedure-messy.txt', 'prose-text'],
    ['sources/procedure-clean.txt', 'prose-text'],
    ['sources/steps-messy.mess.json', 'other'],
    ['../guide.handwritten.json', 'guide-json'],
  ];
  for (const [name, kind] of fixtures) {
    it(`${name} is ${kind}`, () => {
      expect(sniffFile(bytesOf(name))).toBe(kind);
    });
  }

  const ascii = (text: string) => Uint8Array.from([...text].map((char) => char.charCodeAt(0)));
  const wide = (text: string) => Uint8Array.from([...text].flatMap((char) => [char.charCodeAt(0), 0]));
  const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

  it('a PDF is a PDF, whatever it is called', () => {
    expect(sniffFile(ascii('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n'))).toBe('pdf');
  });

  it('an old Office container that holds "EncryptedPackage" is a protected Office file; one that does not is an old .doc or .xls', () => {
    const filler = new Array<number>(512).fill(0);
    expect(sniffFile(Uint8Array.from([...OLE, ...filler, ...wide('EncryptedPackage'), ...filler]))).toBe('office-protected');
    expect(sniffFile(Uint8Array.from([...OLE, ...filler, ...wide('WordDocument'), ...filler]))).toBe('old-office');
  });

  it('nothing, and nothing but spaces, is empty', () => {
    expect(sniffFile(new Uint8Array(0))).toBe('empty');
    expect(sniffFile(ascii('  \r\n \n'))).toBe('empty');
  });

  it('a draft file and a finished guide are told apart from instructions', () => {
    expect(sniffFile(ascii('{ "kind": "assembly-guide-draft", "draftV": 1, "rows": [] }'))).toBe('draft-json');
    expect(sniffFile(ascii('{ "v": 1, "id": "x", "bindings": {}, "steps": [] }'))).toBe('guide-json');
    expect(sniffFile(ascii('{ "hello": 1 }'))).toBe('other');
  });

  it('a picture, and a zip that holds no Office file, are "other"', () => {
    expect(sniffFile(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0]))).toBe('other');
    expect(sniffFile(Uint8Array.from([0x50, 0x4b, 0x03, 0x04, ...ascii('readme.txt just a zip')]))).toBe('other');
  });

  it('text with commas in its sentences is not a table', () => {
    expect(sniffFile(ascii('1. Lower the lid, start every screw by hand, then tighten them all.\n2. Slide in the drives, left to right, until each one clicks.\n'))).toBe('prose-text');
  });

  it('a procedure pasted from Word, with a small parts table and a tab after each number, is not a table', () => {
    const pasted = 'Server\r\nItem\tPart number\tDescription\tQty\r\n1\tMBD-1\tMainboard\t1\r\n' + Array.from({ length: 12 }, (_, i) => `${i + 1}.\tFit part ${i + 1} and check it.`).join('\r\n');
    expect(sniffFile(ascii(pasted))).toBe('prose-text');
  });
});

describe('every binary fixture decodes to what its readable source says', () => {
  it('steps-clean.csv is its source, byte for byte', () => {
    expect(readFileSync(resolve(dir, 'steps-clean.csv')).equals(readFileSync(resolve(dir, 'sources', 'steps-clean.table.csv')))).toBe(true);
  });

  it('steps-clean.xlsx: the "Steps" sheet is the table of the source, and the "About" sheet its four lines above the headings', () => {
    const source = csvToGrid(textOf('sources/steps-clean.table.csv'));
    const headings = source.cells.findIndex((row) => row[0]?.text === 'Step');
    expect(headings).toBeGreaterThan(0);
    const [steps, about] = gridsOf('steps-clean.xlsx');
    expect(steps?.sheet).toBe('Steps');
    expect(steps && texts(steps)).toEqual(texts(source).slice(headings));
    const preamble = texts(source).slice(0, headings).map((row) => row[0] ?? '').filter((cellText) => cellText !== '');
    expect((about ? texts(about) : []).slice(1).map((row) => `${row[0]}: ${row[1]}`)).toEqual(preamble);
  });

  it('steps-clean.xlsx and steps-clean.csv say the same thing', async () => {
    expect(saying(await intakeOf('steps-clean.xlsx'))).toEqual(saying(await intakeOf('steps-clean.csv')));
    expect((await intakeOf('steps-clean.xlsx')).notes).toEqual([]);
    expect((await intakeOf('steps-clean.csv')).notes).toEqual([]);
  });

  it('bom-clean.xlsx is the table of its source', async () => {
    const [grid] = gridsOf('bom-clean.xlsx');
    expect(grid && texts(grid)).toEqual(texts(csvToGrid(textOf('sources/bom-clean.table.csv'))));
    const fromSource = await readInstructions(bytesOf('sources/bom-clean.table.csv'), 'bom', readers);
    expect(fromSource.state === 'read' && saying(fromSource.intake)).toEqual(saying(await intakeOf('bom-clean.xlsx')));
    expect((await intakeOf('bom-clean.xlsx')).notes).toEqual([]);
  });

  it('procedure-clean.docx gives the blocks of its source text (Word keeps no typed number, a paste keeps no bold)', async () => {
    const { blocks, notes } = await docxToBlocks(bytesOf('procedure-clean.docx'), readers.mammoth as MammothLike);
    // (The first paragraph is in Word's Title style, and the block says so; a paste has no styles.)
    expect(blocks.map(plain)).toEqual(textToBlocks(textOf('sources/procedure-clean.txt')).map(plain).map(titled));
    expect(notes).toEqual([]);
  });

  it('procedure-clean.docx and its source text say the same thing', async () => {
    expect(saying(await intakeOf('procedure-clean.docx'))).toEqual(saying(await intakeOf('sources/procedure-clean.txt')));
  });

  it('procedure-messy.docx gives the blocks of procedure-messy.txt, and one picture more', async () => {
    const { blocks, notes } = await docxToBlocks(bytesOf('procedure-messy.docx'), readers.mammoth as MammothLike);
    expect(blocks.map(plain)).toEqual(textToBlocks(textOf('procedure-messy.txt')).map(plain).map(titled));
    expect(notes.map((note) => note.message)).toEqual(['1 picture was left out. Pictures are not read.']);
  });

  it('procedure-messy.docx and .txt say the same thing, apart from the one warning that only its bold marks', async () => {
    const word = saying(await intakeOf('procedure-messy.docx')) as { steps: { title: string; callouts: unknown[]; details: string[] }[] };
    const text = saying(await intakeOf('procedure-messy.txt')) as typeof word;
    const differ = word.steps.filter((step, index) => JSON.stringify(step) !== JSON.stringify(text.steps[index])).map((step) => step.title);
    expect(differ).toEqual(['Seat both processors']);
    const inWord = word.steps.find((step) => step.title === 'Seat both processors');
    const inText = text.steps.find((step) => step.title === 'Seat both processors');
    expect(inWord?.callouts).toEqual([{ level: 'warning', text: 'Do not touch the gold pins in the socket or the gold pads under the processor. A bent pin cannot be repaired.' }]);
    expect(inText?.callouts).toEqual([]);
    expect(inText?.details).toEqual([...(inWord?.details ?? []), 'Warning Do not touch the gold pins in the socket or the gold pads under the processor.', 'A bent pin cannot be repaired.']);
  });
});

describe('steps-messy.xlsx', () => {
  const mess = JSON.parse(textOf('sources/steps-messy.mess.json')) as { messes: { mess: string; touched: { sheetRows?: number[] } }[] };
  const touched = (name: string): number[] => mess.messes.find((entry) => entry.mess === name)?.touched.sheetRows ?? [];

  it('has its hidden row where the list of messes says, and the reader leaves it out and says so', async () => {
    const [grid] = gridsOf('steps-messy.xlsx');
    expect(grid?.hiddenRows).toEqual(touched('hiddenRow'));
    expect(touched('hiddenRow')).toHaveLength(1);
    const intake = await intakeOf('steps-messy.xlsx');
    expect(JSON.stringify(intake)).not.toContain('(old)');
    expect(intake.notes.filter((note) => note.level !== 'info').map((note) => [note.code, note.message])).toEqual([['ROW_HIDDEN', `1 hidden row was left out (row ${touched('hiddenRow')[0]}).`]]);
  });

  it('reads the hidden row too when the author asks', async () => {
    const intake = await intakeOf('steps-messy.xlsx', { includeHidden: true });
    expect(intake.lines.some((line) => line.name?.value === 'Screw M3 x 6 mm (old)')).toBe(true);
    expect(intake.notes.some((note) => note.code === 'ROW_HIDDEN')).toBe(false);
  });

  it('has Step cells merged over the rows of their steps, and a title merged across the top', () => {
    const [grid] = gridsOf('steps-messy.xlsx');
    const merged = (grid?.cells ?? []).flatMap((row, r) => (row[0]?.from ? [[r + 1, row[0].from.r + 1]] : []));
    expect(merged.length).toBeGreaterThan(0);
    for (const [row, anchor] of merged) expect(anchor).toBeLessThan(row ?? 0);
    expect(grid?.cells[0]?.[1]?.from).toEqual({ r: 0, c: 0 });
  });

  it('keeps nothing of the three columns that are not used: not a heading, not a value', async () => {
    const result = await readInstructions(bytesOf('steps-messy.xlsx'), 'steps-messy.xlsx', readers);
    expect(result.state).toBe('read');
    if (result.state !== 'read') return;
    const text = JSON.stringify(result.intake);
    const [grid] = result.grids ?? [];
    const headings = (grid?.cells[3] ?? []).map((cell) => cell.text);
    for (const heading of ['Unit price', 'Supplier', 'Owner']) {
      const c = headings.indexOf(heading);
      expect(c, heading).toBeGreaterThanOrEqual(0);
      expect(text, heading).not.toContain(heading);
      const values = new Set((grid?.cells ?? []).slice(4).map((row) => row[c]?.text ?? '').filter((value) => value !== ''));
      expect(values.size).toBeGreaterThan(0);
      // (A price such as "38.25" could by chance be inside a longer number; none of this sheet's is.)
      for (const value of values) expect(text, `${heading}: ${value}`).not.toContain(`"${value}"`);
      if (heading !== 'Unit price') for (const value of values) expect(text, `${heading}: ${value}`).not.toContain(value);
    }
    // The screen is told their names; the Intake is not.
    expect(result.screenNotes?.map((note) => note.message)).toEqual(['3 columns are not used and not kept: "Unit price", "Supplier", "Owner".']);
  });

  it('says what the clean sheet says, apart from the three seeded errors and one part number spelt loosely', async () => {
    type Said = { fitted: { pn: string | null; name: string | null; qty: number | null }[]; steps: { title: string; rows: { pn: string | null; name: string | null; qty: number | null }[] }[] };
    const clean = saying(await intakeOf('steps-clean.xlsx')) as Said;
    const messy = saying(await intakeOf('steps-messy.xlsx')) as Said;
    const changed: string[] = [];
    clean.steps.forEach((step, s) => {
      const other = messy.steps[s];
      step.rows.forEach((row, r) => {
        const otherRow = other?.rows[r];
        if (JSON.stringify(row) !== JSON.stringify(otherRow)) changed.push(`${row.name}: ${row.pn} x ${row.qty} -> ${otherRow?.pn} x ${otherRow?.qty}`);
      });
      expect({ ...other, rows: [] }, step.title).toEqual({ ...step, rows: [] });
    });
    expect(changed).toEqual([
      'Screw M3 x 4 mm: MS-0304-ZN x 9 -> MS-0304-ZN x 8',
      'Processor: PK8071305072902 x 2 -> SNK-P0088AP4 x 2',
      'Memory module: M321R8GA0BB0-CQKZJ x 16 -> M321R8GA0BB0-CQKZI x 16',
      'Screw M3 x 4 mm: MS-0304-ZN x 16 -> ms 0304 zn x 16',
    ]);
    expect(messy.fitted).toEqual(clean.fitted);
  });
});

describe('bom-messy.csv', () => {
  it('is Windows-1252 with semicolons: the dash in "Power cord 2 m – C19" is one byte, and it is read', async () => {
    const bytes = bytesOf('bom-messy.csv');
    expect(decodeText(bytes).encoding).toBe('windows-1252');
    expect(bytes.includes(0x96)).toBe(true);
    const intake = await intakeOf('bom-messy.csv');
    expect(intake.file).toEqual({ name: 'bom-messy.csv', type: 'csv', encoding: 'windows-1252', headerRow: 3 });
    expect(intake.lines.some((line) => line.name?.value === 'Power cord 2 m – C19')).toBe(true);
    expect(intake.notes.map((note) => [note.code, note.level])).toEqual([
      ['ENCODING_GUESSED', 'info'],
      ['ROW_SKIPPED', 'info'],
      ['COLUMN_UNUSED', 'info'],
    ]);
    expect(JSON.stringify(intake)).not.toContain('Unit price');
  });

  it('reads what its list of messes says was put in', async () => {
    const intake = await intakeOf('bom-messy.csv');
    const row = (name: string) => intake.lines.filter((line) => line.name?.value === name).map((line) => [line.pn?.value ?? null, line.qty?.value ?? null, line.unit?.value ?? null]);
    expect(row('Bracket')).toEqual([[null, 2, null], [null, 1, null]]);
    expect(row('Lid')).toEqual([[null, null, null]]);
    expect(row('Fan')).toEqual([['FAN-0218L4', null, null]]);
    expect(row('Thermal paste')).toEqual([[null, 1, 'syringe']]);
    expect(row('Drive')).toEqual([['MZWLO1T9HCJR-00A07', 8, null]]);
    expect(row('Memory module')).toEqual([['M321R8GA0BB0-CQKZJ', 12, null]]);
    expect(row('Front panel')).toEqual([['MCP-21O-41808-0B', 1, null]]);
    expect(row('Rail kit')).toEqual([['MCP-290-00053-0N', 1, null]]);
    expect(row('Blanking plate')).toEqual([]);
    expect(intake.lines.filter((line) => /^Screw/.test(line.name?.value ?? '')).map((line) => [line.pn?.value, line.qty?.value])).toEqual([
      ['MS-0304-ZN', 25],
      ['MS-0306-ZN', 12],
      ['MS-0408-ZN', 7],
    ]);
  });
});

describe('the document properties of every binary fixture name no person', () => {
  const binaries = ['steps-clean.xlsx', 'steps-messy.xlsx', 'bom-clean.xlsx', 'procedure-clean.docx', 'procedure-messy.docx'];
  for (const name of binaries) {
    it(name, () => {
      const files = unzipSync(bytesOf(name));
      const core = files['docProps/core.xml'] ? strFromU8(files['docProps/core.xml']) : '';
      expect(core, 'the file has document properties').not.toBe('');
      for (const tag of ['dc:creator', 'cp:lastModifiedBy']) {
        const values = [...core.matchAll(new RegExp(`<${tag}[^>]*>([^<]*)</${tag}>`, 'g'))].map((match) => match[1]);
        for (const value of values) expect(['fixture', ''], `${tag} is "${value}"`).toContain(value);
      }
      const app = files['docProps/app.xml'] ? strFromU8(files['docProps/app.xml']) : '';
      for (const tag of ['Company', 'Manager']) expect(new RegExp(`<${tag}>[^<]+</${tag}>`).test(app), tag).toBe(false);
      // Tracked changes and comments carry an author too.
      for (const [path, data] of Object.entries(files)) {
        if (!path.endsWith('.xml')) continue;
        const authors = [...strFromU8(data).matchAll(/\b(?:w:author|w:initials|author)="([^"]*)"/g)].map((match) => match[1]);
        for (const author of authors) expect(['fixture', ''], `${path}: author "${author}"`).toContain(author);
      }
    });
  }

  it('the two fixtures a person must save from Excel and from Word are not there yet (steps-excel.xlsx, procedure-word.docx)', () => {
    // When they are provided, add them to the list above and to the sniffFile table.
    for (const name of ['steps-excel.xlsx', 'procedure-word.docx']) {
      if (existsSync(resolve(dir, name))) expect(binaries, `${name} has arrived: add it to these tests`).toContain(name);
    }
  });
});

describe('readInstructions: files that cannot be read say why, in one sentence', () => {
  const ascii = (text: string) => new TextEncoder().encode(text);
  const refusal = async (bytes: Uint8Array, with_: Readers = readers) => {
    const result = await readInstructions(bytes, 'file', with_);
    return result.state === 'refused' ? [result.note.code, result.note.level, result.note.message] : ['read'];
  };

  it('a PDF', async () => {
    expect(await refusal(ascii('%PDF-1.7\n'))).toEqual(['FILE_KIND', 'stop', 'This is a PDF. Copy the text out of it and paste it, or bring the Word file.']);
  });

  it('a file over 10 MB', async () => {
    expect(await refusal(new Uint8Array(MOST_BYTES + 3 * 1024 * 1024 + 1))).toEqual(['FILE_TOO_BIG', 'stop', 'This file is 14 MB. The most this tool reads is 10 MB.']);
  });

  it('a protected Office file and an old one', async () => {
    const ole = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, ...new Array<number>(64).fill(0)];
    const name = [...'EncryptedPackage'].flatMap((char) => [char.charCodeAt(0), 0]);
    expect(await refusal(Uint8Array.from([...ole, ...name]))).toEqual(['FILE_PROTECTED', 'stop', 'This file is protected with a password. Save a copy without one.']);
    expect((await refusal(Uint8Array.from(ole)))[0]).toBe('FILE_KIND');
  });

  it('an empty file', async () => {
    expect(await refusal(new Uint8Array(0))).toEqual(['FILE_EMPTY', 'stop', 'This file is empty.']);
  });

  it('a workbook or a Word file when its reader did not load: nothing was sent', async () => {
    expect(await refusal(bytesOf('steps-clean.xlsx'), {})).toEqual(['READER_MISSING', 'stop', 'The part of this page that reads Excel files did not load. Check the connection once, reload the page, and try again. Nothing was sent.']);
    expect(await refusal(bytesOf('procedure-clean.docx'), {})).toEqual(['READER_MISSING', 'stop', 'The part of this page that reads Word files did not load. Check the connection once, reload the page, and try again. Nothing was sent.']);
  });

  it('a workbook and a Word file that are damaged', async () => {
    const cut = (name: string) => bytesOf(name).slice(0, 2500);
    expect(await refusal(cut('steps-clean.xlsx'))).toEqual(['FILE_DAMAGED', 'stop', 'This file could not be opened. It may be damaged or still open in another program.']);
    expect(await refusal(cut('procedure-clean.docx'))).toEqual(['FILE_DAMAGED', 'stop', 'This file could not be opened. It may be damaged or still open in another program.']);
  });

  it('a sheet with no heading row stops with a sentence, and still hands the sheet to the screen', async () => {
    const result = await readInstructions(ascii('a,b,c\n1,2,3\n4,5,6\n'), 'x.csv', readers);
    // No headings are known, so the text is not taken for a table at all: it is read as a procedure with no steps.
    expect(result.state === 'read' && result.intake.notes.map((note) => note.code)).toEqual(['NO_STEPS_FOUND']);
    const sheet = XLSX.utils.aoa_to_sheet([['a', 'b'], [1, 2]]);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'Data');
    const workbook = await readInstructions(new Uint8Array(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as ArrayBufferLike), 'x.xlsx', readers);
    expect(workbook.state).toBe('read');
    if (workbook.state !== 'read') return;
    expect(workbook.intake.notes).toEqual([{ code: 'HEADER_NOT_FOUND', level: 'stop', message: 'No row of column headings was found in the first 30 rows. Say which row holds them.' }]);
    expect(workbook.grids?.map((grid) => grid.sheet)).toEqual(['Data']);
  });

  it('a workbook whose sheet is empty stops with a sentence; a hidden sheet is not read, and is said without its name', async () => {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([]), 'Steps');
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Step', 'Part name'], [1, 'Secret part']]), 'Costing');
    book.Workbook = { Sheets: [{ Hidden: 0 }, { Hidden: 1 }] };
    const result = await readInstructions(new Uint8Array(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as ArrayBufferLike), 'x.xlsx', readers);
    expect(result.state).toBe('read');
    if (result.state !== 'read') return;
    expect(result.intake.notes).toEqual([
      { code: 'SHEET_HIDDEN', level: 'info', message: '1 hidden sheet was not read.' },
      { code: 'SHEET_EMPTY', level: 'stop', message: 'The sheet "Steps" has no rows.' },
    ]);
    expect(JSON.stringify(result)).not.toContain('Secret part');
    expect(JSON.stringify(result)).not.toContain('Costing');
  });

  it('pasted text is read like a text file; a pasted table is read as a table', async () => {
    const procedure = await readPastedText('1. Fit the lid.\n2. Tighten the screws to 0.6 Nm.');
    expect(procedure.state === 'read' && [procedure.intake.input, procedure.intake.file, procedure.intake.steps.length]).toEqual(['procedure', { name: 'Pasted text', type: 'text', encoding: 'utf-8' }, 2]);
    const table = await readPastedText('Step\tInstruction\tPart name\tQuantity\n1\tFit the lid\tLid\t1\n');
    expect(table.state === 'read' && [table.intake.input, table.intake.steps.length, table.intake.lines.length]).toEqual(['steps', 1, 1]);
  });

  it('the author\'s own choice of kind and of columns is used', async () => {
    const asBom = await readInstructions(bytesOf('steps-clean.csv'), 'steps-clean.csv', readers, { input: 'bom' });
    expect(asBom.state === 'read' && [asBom.intake.input, asBom.intake.steps.length]).toEqual(['bom', 0]);
    const first = await readInstructions(bytesOf('bom-clean.xlsx'), 'bom-clean.xlsx', readers);
    if (first.state !== 'read' || !first.map) throw new Error('bom-clean.xlsx was not read');
    const map = { ...first.map, columns: first.map.columns.map((column) => (column.role === 'qty' ? { ...column, role: null, by: 'author' as const } : column)) };
    const again = await readInstructions(bytesOf('bom-clean.xlsx'), 'bom-clean.xlsx', readers, { map });
    expect(again.state === 'read' && again.intake.lines.every((line) => line.qty === undefined)).toBe(true);
    expect(again.state === 'read' && again.intake.notes.map((note) => note.code)).toEqual(['QTY_COLUMN_MISSING', 'COLUMN_UNUSED']);
  });
});
