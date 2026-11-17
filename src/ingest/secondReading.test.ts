// The second round of small things a reader let through: counts written with "hundred" or "dozen"
// or with a space in the digits, a second cable after ", then", "away from" taken for a second
// cable, the name of a guide in pasted text and in Word, a UTF-8 file with many damaged places,
// and the note about two columns that look like the same thing.
import { describe, expect, it } from 'vitest';
import { htmlToBlocks, textToBlocks } from './blocks';
import { decodeText } from './csv';
import { gridFromRows } from './grid';
import { findHeader, mapColumns, verifyColumns } from './headers';
import { OTHER_LABEL, type Intake } from './intake';
import { qtyRefused } from './noteWords';
import { findCable, findMentions, readProcedure } from './procedure';
import { readInstructions } from './read';
import { parseQty } from './values';

const procedure = (text: string): Intake => readProcedure(textToBlocks(text), { name: 'Pasted text', type: 'text' });

describe('a count in a sentence is read whole or not at all', () => {
  it.each([
    ['Install one hundred screws.', 'one hundred', 'screws'],
    ['Install two dozen screws.', 'two dozen', 'screws'],
    ['Install a dozen screws.', 'dozen', 'screws'],
    ['Install 3 dozen washers.', '3 dozen', 'washers'],
    ['Install one hundred and twenty screws.', 'one hundred and twenty', 'screws'],
    ['Install two thousand rivets.', 'two thousand', 'rivets'],
    ['Install forty two screws.', 'forty two', 'screws'],
    ['Install ninety nine screws.', 'ninety nine', 'screws'],
    ['Install twenty one screws.', 'twenty one', 'screws'],
    ['Secure with one hundred M3 x 4 mm screws.', 'one hundred', 'M3 x 4 mm screws'],
  ])('%s: the count is asked about, and the part is named without it', (text, seen, name) => {
    const [mention] = findMentions(text);
    expect(mention?.qty).toBeUndefined();
    expect(mention?.refused).toMatchObject({ code: 'QTY_UNREADABLE', seen });
    expect(mention?.name.value).toBe(name);
    const intake = procedure(`1. ${text}`);
    expect(intake.lines.map((line) => [line.name?.value, line.qty?.value])).toEqual([[name, undefined]]);
    expect(intake.notes.filter((note) => note.code.startsWith('QTY_')).map((note) => [note.code, note.level, note.message])).toEqual([['QTY_UNREADABLE', 'check', `"${seen}" could not be read as a number of parts. Type the number.`]]);
  });

  it('"1 000 screws" is one thousand or a 1 and something else: asked about, never read as 1', () => {
    const [mention] = findMentions('Install 1 000 screws.');
    expect(mention?.qty).toBeUndefined();
    expect(mention?.refused).toMatchObject({ code: 'QTY_UNCLEAR', seen: '1 000' });
    expect(mention?.name.value).toBe('screws');
    const intake = procedure('1. Install 1 000 screws.');
    expect(intake.lines.map((line) => [line.name?.value, line.qty?.value])).toEqual([['screws', undefined]]);
    expect(intake.notes.filter((note) => note.code.startsWith('QTY_')).map((note) => [note.code, note.level, note.message])).toEqual([['QTY_UNCLEAR', 'check', '"1 000" could be 1 or 1000. Type the number.']]);
    expect(qtyRefused('QTY_UNCLEAR', '12 500')).toBe('"12 500" could be 12 or 12500. Type the number.');
  });

  it('a size after the count is not part of the count', () => {
    expect(findMentions('Fit 2 120 mm fans.')[0]).toMatchObject({ qty: { value: 2 }, name: { value: '120 mm fans' } });
    expect(findMentions('Install 16 memory modules.')[0]).toMatchObject({ qty: { value: 16 }, name: { value: 'memory modules' } });
    expect(findMentions('Install twenty screws.')[0]?.qty?.value).toBe(20);
    expect(findMentions('Secure with nine (9) M3 x 4 mm screws.')[0]?.qty?.value).toBe(9);
    expect(findMentions('Seat both processors.')[0]?.qty?.value).toBe(2);
  });

  it('a raised or circled digit in a Quantity cell is not a digit', () => {
    for (const text of ['4²', '16¹', '①', '1\u2070']) expect(parseQty(text), text).toEqual({ ok: false, code: 'QTY_UNREADABLE', seen: text });
    expect(parseQty('１６')).toMatchObject({ ok: true, value: { n: 16, unit: null } });
    expect(parseQty('4\u00A0pcs')).toMatchObject({ ok: true, value: { n: 4, unit: null } });
  });
});

describe('a second cable in one sentence', () => {
  it.each([
    'Connect the fan cable from FAN on the mainboard to FAN IN on the fan wall, then the data cable to DATA 1.',
    'Connect the fan cable from FAN on the mainboard to FAN IN on the fan wall, then connect the data cable to DATA 1.',
    'Connect the fan cable from FAN to FAN IN, then the data cable to DATA 1.',
    'Connect the fan cable from FAN to FAN IN then the data lead to DATA 1.',
    'Connect the fan cable from FAN to FAN IN, the data cable to DATA 1.',
    'Connect the fan cable from FAN to FAN IN plus the power harness to PWR.',
    'Plug the fan cable into FAN IN and also the data cable into DATA 1.',
  ])('is flagged, and nothing is read from it: %s', (text) => {
    expect(findCable(text)).toMatchObject({ two: true });
    expect(findCable(text)?.toLabel).toBeUndefined();
    const intake = procedure(`1. ${text}`);
    expect(intake.steps[0]?.flags.map((flag) => flag.value)).toEqual(['two-cables']);
    expect(intake.lines.filter((line) => line.cable !== undefined)).toEqual([]);
    expect(JSON.stringify(intake.lines)).not.toContain('then the data');
  });

  it.each([
    ['Connect the fan cable from FAN on the mainboard to FAN IN on the fan wall and tidy it away from the fans.', 'FAN'],
    ['Connect the fan cable from FAN to FAN IN, well clear from the heatsink.', 'FAN'],
    ['Connect the drive data cable from DATA 1, front edge, right-hand end on the mainboard to DATA, right-hand end, facing the side of the case on the drive board.', 'DATA 1, front edge, right-hand end'],
  ])('"away from" and a label with commas are not a second cable: %s', (text, fromLabel) => {
    const found = findCable(text);
    expect(found).toMatchObject({ two: false, fromLabel: { value: fromLabel } });
  });
});

describe('the name of the guide, in pasted text and in Word', () => {
  const steps = '1. Fit the lid.\n2. Close the latch.';
  const word = (html: string): Intake => readProcedure(htmlToBlocks(html), { name: 'p.docx', type: 'docx' });

  it('a first line "Title: X" is the title X, in pasted text', () => {
    const intake = procedure(`Title: 4U server\n\n${steps}`);
    expect(intake.about.title).toEqual({ value: '4U server', at: { place: 'paragraph 1', para: 1, text: 'Title: 4U server' }, rule: 'meta.title-line' });
    expect(intake.steps.map((step) => step.title?.value)).toEqual(['Fit the lid', 'Close the latch']);
    expect(intake.notes.filter((note) => note.code === 'TEXT_NOT_USED')).toEqual([]);
    // Also "TITLE : X", and with the time and the people beside it.
    expect(procedure(`TITLE : 4U server\nEstimated time: 50 minutes\n\n${steps}`).about).toMatchObject({ title: { value: '4U server', rule: 'meta.title-line' }, minutes: { value: 50 } });
  });

  it('a "Title:" line wins over a first line that was taken as the name, wherever it stands before the first step', () => {
    const after = procedure(`ACME confidential\n\nTitle: 4U server\n\n${steps}`);
    expect(after.about.title).toMatchObject({ value: '4U server', rule: 'meta.title-line' });
    const before = procedure(`Title: 4U server\n\nMainboard\n\n${steps}`);
    expect(before.about.title).toMatchObject({ value: '4U server', rule: 'meta.title-line' });
    // (The heading after it is a section, as any heading after the name is.)
    expect(before.steps[0]?.section?.value).toBe('Mainboard');
    // The first of two "Title:" lines is the one.
    expect(procedure(`Title: First\nTitle: Second\n\n${steps}`).about.title?.value).toBe('First');
    // A "Title:" line inside a step is that step's words.
    expect(procedure('Server\n\n1. Fit the lid.\nTitle: not this\n2. Close the latch.').about.title?.value).toBe('Server');
  });

  it('a plain first line is used as the name, and marked as not coming from a "Title:" line', () => {
    const intake = procedure(`ACME confidential - J. Smith\n\n${steps}`);
    expect(intake.about.title).toEqual({ value: 'ACME confidential - J. Smith', at: { place: 'paragraph 1', para: 1, text: 'ACME confidential - J. Smith' }, rule: `meta.title${OTHER_LABEL}` });
  });

  it('in Word: a "Title:" paragraph, a paragraph in the Title style, and a plain first heading', () => {
    const body = '<ol><li>Fit the lid.</li><li>Close the latch.</li></ol>';
    expect(word(`<p>Title: 4U server</p>${body}`).about.title).toMatchObject({ value: '4U server', rule: 'meta.title-line' });
    expect(word(`<h1>Title: 4U server</h1>${body}`).about.title).toMatchObject({ value: '4U server', rule: 'meta.title-line' });
    expect(word(`<h1 class="title">4U server</h1>${body}`).about.title).toMatchObject({ value: '4U server', rule: 'meta.title-style' });
    expect(word(`<h1>4U server</h1>${body}`).about.title).toMatchObject({ value: '4U server', rule: `meta.title${OTHER_LABEL}` });
    // The Title style wins over a heading above it; a "Title:" line wins over both.
    expect(word(`<h1>ACME confidential</h1><h1 class="title">4U server</h1>${body}`).about.title).toMatchObject({ value: '4U server', rule: 'meta.title-style' });
    expect(word(`<h1 class="title">ACME</h1><p>Title: 4U server</p>${body}`).about.title).toMatchObject({ value: '4U server', rule: 'meta.title-line' });
    expect(htmlToBlocks('<h1 class="title">4U server</h1><h1>Mainboard</h1>')).toEqual([
      { kind: 'heading', level: 1, text: '4U server', n: 1, title: true },
      { kind: 'heading', level: 1, text: 'Mainboard', n: 2 },
    ]);
  });
});

describe('a raised digit in a Word file or a sheet is not a digit of the number before it', () => {
  it('Word: "0.6" with a raised "1" is asked about, never read as 0.61', () => {
    const blocks = htmlToBlocks('<ol><li>Fit the lid. Tighten to 0.6<sup>1</sup> Nm.</li><li>Fit 16<sup>2</sup> screws to 6<sup>2</sup> Nm. The plate is 10 mm<sup>2</sup>, H<sub>2</sub>O free.</li></ol>');
    expect(blocks.map((block) => ('text' in block ? block.text : ''))).toEqual(['Fit the lid. Tighten to 0.6¹ Nm.', 'Fit 16² screws to 6² Nm. The plate is 10 mm², H₂O free.']);
    const intake = readProcedure(blocks, { name: 'p.docx', type: 'docx' });
    expect(intake.steps.flatMap((step) => step.torque)).toEqual([]);
    expect(intake.notes.filter((note) => note.code.startsWith('TORQUE_')).map((note) => [note.code, note.level, note.message])).toEqual([
      // (Fifth round, P4: the whole sentence is shown, never a stretch from inside it.)
      ['TORQUE_UNCLEAR', 'check', '"Tighten to 0.6¹ Nm" could be read two ways, because of the "¹" in the number. Type the value.'],
      ['TORQUE_UNCLEAR', 'check', '"Fit 16² screws to 6² Nm" could be read two ways, because of the "²" in the number. Type the value.'],
    ]);
    expect(intake.lines.every((line) => line.qty === undefined)).toBe(true);
  });

  it('a footnote mark of Word itself is still left out whole', () => {
    expect(htmlToBlocks('<p>Tighten to 0.6 Nm<sup><a href="#footnote-1" id="footnote-ref-1">[1]</a></sup> now.</p>').map((block) => ('text' in block ? block.text : ''))).toEqual(['Tighten to 0.6 Nm now.']);
  });

  it('a sheet: a cell whose text has a raised run keeps it raised, and the torque is asked about', async () => {
    const XLSX = await import('xlsx');
    const sheet = XLSX.utils.aoa_to_sheet([
      ['Step', 'Instruction', 'Part name', 'Quantity', 'Torque'],
      [1, 'Fit the screws', 'Screw', 9, '0.61 Nm'],
      [2, 'Fit the lid', 'Lid', 1, '0.6 Nm'],
    ]);
    // What the library hands over for a cell typed as "0.6", a raised "1", " Nm": the plain text, and its runs as HTML.
    sheet.E2 = { t: 's', v: '0.61 Nm', w: '0.61 Nm', h: '<span style="font-size:11pt;">0.6</span><span style="font-size:11pt;"><sup>1</sup></span><span style="font-size:11pt;"> Nm</span>' };
    sheet.E3 = { t: 's', v: '0.6 Nm', w: '0.6 Nm', h: '<span style="font-size:11pt;">0.6 Nm</span>' };
    const { workbookToGrids } = await import('./xlsxGrid');
    const { grids } = workbookToGrids({ SheetNames: ['Steps'], Sheets: { Steps: sheet as never } });
    expect(grids[0]?.cells.map((row) => row[4]?.text)).toEqual(['Torque', '0.6¹ Nm', '0.6 Nm']);
  });

  it('a real workbook with a raised run in a shared string is read the same way', async () => {
    const XLSX = await import('xlsx');
    const made = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      made,
      XLSX.utils.aoa_to_sheet([
        ['Step', 'Instruction', 'Part name', 'Quantity', 'Torque'],
        [1, 'Fit the screws', 'Screw', 9, 'RAISED-HERE'],
        [2, 'Fit the lid', 'Lid', 1, '0.6 Nm'],
      ]),
      'Steps',
    );
    const plain = XLSX.write(made, { type: 'buffer', bookType: 'xlsx', bookSST: true }) as Uint8Array;
    // The same file with the one shared string swapped for three runs: "0.6", a raised "1", " Nm".
    const zip = XLSX.CFB.read(plain, { type: 'buffer' });
    const strings = XLSX.CFB.find(zip, '/xl/sharedStrings.xml');
    if (!strings) throw new Error('no shared strings in the written workbook');
    const xml = new TextDecoder().decode(Uint8Array.from(strings.content as ArrayLike<number>));
    expect(xml).toContain('RAISED-HERE');
    const runs = '<si><r><t>0.6</t></r><r><rPr><vertAlign val="superscript"/></rPr><t>1</t></r><r><t xml:space="preserve"> Nm</t></r></si>';
    const swapped = xml.replace(/<si><t[^>]*>RAISED-HERE<\/t><\/si>/, runs);
    expect(swapped).not.toBe(xml);
    strings.content = new TextEncoder().encode(swapped) as never;
    const bytes = new Uint8Array(XLSX.CFB.write(zip, { type: 'buffer', fileType: 'zip' }) as ArrayLike<number>);
    const read = await readInstructions(bytes, 'steps.xlsx', { xlsx: XLSX as never });
    if (read.state !== 'read') throw new Error(read.note.message);
    expect(read.grids?.[0]?.cells[1]?.[4]?.text).toBe('0.6¹ Nm');
    expect(read.intake.steps.map((step) => step.torque.map((torque) => torque.value.value))).toEqual([[], [0.6]]);
    expect(read.intake.notes.filter((note) => note.code.startsWith('TORQUE_')).map((note) => [note.code, note.level])).toEqual([['TORQUE_UNCLEAR', 'check']]);
  });
});

describe('a UTF-8 text file with more damaged places than good accented letters', () => {
  // (Twenty plain rows as well: a file is taken for text only while few of its places are damaged.)
  const plainRows = Array.from({ length: 20 }, (_, n) => `${n + 2},Fit bracket ${n + 1},,Bracket ${n + 1},1,`).join('\n');
  const table = `Step,Instruction,Part number,Part name,Quantity,Torque\n1,Fit the lid – carefully,,Top lid,1,\n1,,MS-0304-ZN,Screw M3 × 4 mm,16,0.6 N·m\n${plainRows}\n22,Größe prüfen,SNK-P0088AP4,Heatsink,2,\n`;
  const good = new TextEncoder().encode(table);
  /** The file with the lead byte of every accented letter but the last (the "ü" of "prüfen") made a byte that is no UTF-8. */
  const damaged = good.slice();
  const leads: number[] = [];
  damaged.forEach((byte, at) => {
    if (byte >= 0xc2 && byte <= 0xf4) leads.push(at);
  });
  for (const at of leads.slice(0, -1)) damaged[at] = 0xff;

  it('is still UTF-8: one letter written the UTF-8 way is enough, and every damaged place is shown', () => {
    expect(leads.length).toBeGreaterThan(4);
    const got = decodeText(damaged);
    expect(got.encoding).toBe('utf-8');
    expect(got.damaged).toBeGreaterThanOrEqual(leads.length - 1);
    expect(got.text).toContain('prüfen');
    expect(got.text).not.toContain('Ã');
    expect(got.text).not.toContain('â€');
  });

  it('and the author is asked to look, where it used to be read as Windows-1252 with a line in a list', async () => {
    const read = await readInstructions(damaged, 'steps.csv', {});
    if (read.state !== 'read') throw new Error(read.note.message);
    expect(read.intake.notes.filter((note) => note.code.startsWith('ENCODING')).map((note) => [note.code, note.level])).toEqual([['ENCODING_DAMAGED', 'check']]);
    expect(JSON.stringify(read.intake)).not.toContain('Ã');
  });

  it('a file that really is Windows-1252 stays that, also when two of its bytes happen to be valid UTF-8', () => {
    const latin = (text: string) => Uint8Array.from([...text].map((char) => (char === '„' ? 0x84 : char === '“' ? 0x93 : char.charCodeAt(0))));
    // „Maß“: the bytes of "ß" and of the closing quote, DF 93, are a valid UTF-8 pair (a letter of another script).
    const bytes = latin('Step,Part name,Quantity\n1,Größe „Maß“ prüfen für Gehäuse,4\n2,Lüfter für Kühlkörper,2\n');
    const got = decodeText(bytes);
    expect(got.encoding).toBe('windows-1252');
    expect(got.damaged).toBeUndefined();
    expect(got.text).toContain('Größe „Maß“ prüfen für Gehäuse');
    // A file with one word written the UTF-8 way ("Café") and two letters that are not: one whole everyday UTF-8 letter is enough.
    // It is read as UTF-8, and its two damaged places are shown and said. (Read as Windows-1252 the "é" would come out as "Ã©"
    // with nothing said.)
    const mixed = Uint8Array.from([...'Step,Part name,Quantity\n1,Caf'].map((char) => char.charCodeAt(0)).concat([0xc3, 0xa9], [...' lid,1\n2,Gr'].map((char) => char.charCodeAt(0)), [0xf6, 0xdf], [...'e,2\n'].map((char) => char.charCodeAt(0))));
    expect(decodeText(mixed)).toMatchObject({ encoding: 'utf-8', damaged: 2 });
    expect(decodeText(mixed).text).toContain('Café lid');
  });

  it('a short file with three damaged letters is still read as text, and a file that is no text at all is still refused', async () => {
    const short = new TextEncoder().encode('Step,Instruction,Part number,Part name,Quantity\n1,Fit the lid – carefully,,Top lid,1\n2,Größe prüfen,SNK-P0088AP4,Heatsink,2\n');
    let done = 0;
    for (let i = 0; i < short.length && done < 3; i += 1) {
      if (short[i] === 0xc3 || short[i] === 0xe2) {
        short[i] = 0xff;
        done += 1;
      }
    }
    const read = await readInstructions(short, 'steps.csv', {});
    if (read.state !== 'read') throw new Error(read.note.message);
    expect(read.intake.file.encoding).toBe('utf-8');
    expect(read.intake.notes.filter((note) => note.code.startsWith('ENCODING')).map((note) => [note.code, note.level])).toEqual([['ENCODING_DAMAGED', 'check']]);
    expect(read.intake.steps.map((step) => step.title?.value)).toEqual(['Fit the lid ��� carefully', 'Gr����e prüfen']);
    // Bytes that are no text are still refused: every byte there is, and UTF-8 letters with a damaged place in every word.
    const noise = Uint8Array.from({ length: 512 }, (_, n) => n % 256);
    expect((await readInstructions(noise, 'steps.csv', {})).state).toBe('refused');
    const broken = new TextEncoder().encode('Step,Part name,Quantity\n' + Array.from({ length: 12 }, (_, n) => `${n + 1},Größe ${n},1`).join('\n'));
    broken.forEach((byte, at) => {
      if (byte === 0xb6) broken[at] = 0x41;
    });
    expect((await readInstructions(broken, 'steps.csv', {})).state).toBe('refused');
  });
});

describe('two columns that look like the same thing', () => {
  it('are named by their letters: the heading of the column that is not used is in nothing that is kept', async () => {
    const text = 'Step,Instruction,Part name,Qty 4-GPU,Qty 8-GPU\n1,Push in the GPU modules,GPU module,4,8\n';
    const read = await readInstructions(new TextEncoder().encode(text), 'steps.csv', {});
    if (read.state !== 'read') throw new Error(read.note.message);
    expect(read.intake.notes.filter((note) => note.code === 'COLUMN_TWICE')).toEqual([{ code: 'COLUMN_TWICE', level: 'check', message: 'Two columns look like the quantity: columns D and E. Choose one.' }]);
    expect(read.intake.columns?.map((column) => column.heading)).toEqual(['Step', 'Instruction', 'Part name', 'Qty 4-GPU']);
    expect(JSON.stringify(read.intake)).not.toContain('8-GPU');
    const grid = gridFromRows([
      ['Step', 'Part name', 'Qty A', 'Qty B', 'Qty C'],
      ['1', 'Lid', '1', '2', '3'],
    ]);
    const header = findHeader(grid);
    if (!header) throw new Error('no heading row');
    expect(verifyColumns(grid, mapColumns(grid, header, 'steps')).map((note) => note.message)).toEqual(['3 columns look like the quantity: columns C, D and E. Choose one.']);
  });
});
