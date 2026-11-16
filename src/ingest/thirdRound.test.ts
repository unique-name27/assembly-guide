// The third round, small things in the readers: a character reference that names no character, a
// UTF-8 file with many damaged places and one with a byte-order mark, a count times a count, more
// ways to join a second cable on, and what is said of a sheet that was cut on its right.
import { describe, expect, it } from 'vitest';
import { htmlToBlocks, textToBlocks } from './blocks';
import { decodeText } from './csv';
import { NOTE_WORDS, qtyRefused } from './noteWords';
import { findCable, findCounts, readProcedure } from './procedure';
import { readInstructions } from './read';

describe('a character reference that names no character', () => {
  it('is given back as written, and never stops the reading', () => {
    expect(htmlToBlocks('<p>&#99999999; and &#x110000; and &#xFFFFFFFFF;</p>').map((block) => ('text' in block ? block.text : ''))).toEqual(['&#99999999; and &#x110000; and &#xFFFFFFFFF;']);
    expect(htmlToBlocks('<p>M3 &#215; 4 mm &amp; 0.6 N&#xB7;m &#128736;</p>').map((block) => ('text' in block ? block.text : ''))).toEqual(['M3 × 4 mm & 0.6 N·m 🛠']);
    expect(() => htmlToBlocks('<ol><li>&#1114112;</li><li>&#0;</li><li>&#x10FFFF;</li></ol>')).not.toThrow();
  });
});

describe('a UTF-8 text file with damaged places', () => {
  const head = 'Step,Instruction,Part number,Part name,Quantity\n';
  const plain = Array.from({ length: 20 }, (_, index) => `${index + 1},Fit part ${index + 1},,Bracket,1\n`).join('');
  /** The bytes of a text, with the first byte of every letter that matches `cut` made into a byte that is no UTF-8. */
  const damage = (text: string, cut: RegExp): Uint8Array => {
    const out: number[] = [];
    for (const char of text) {
      const bytes = [...new TextEncoder().encode(char)];
      if (cut.test(char)) bytes[0] = 0xff;
      out.push(...bytes);
    }
    return Uint8Array.from(out);
  };

  it('is UTF-8 when one everyday letter is written whole, however many are cut', () => {
    // One good "ü" (or three), and three, four and thirteen letters cut: more cut than whole, every time.
    for (const [text, cut] of [
      [`${head}${plain}21,Prüfen Größe Maße,,Lid,1\n`, /[öß]/],
      [`${head}${plain}21,Prüfen Größe Maße Höhe,,Lid,1\n`, /[öß]/],
      [`${head}${plain}21,Prüfen Länge Öl für Größe Maße Höhe Tür Gerät Stärke Mäßig Nähe Löten,,Lid,1\n`, /[äÄöÖß]/],
    ] as const) {
      const good = [...text].filter((char) => char === 'ü').length;
      const places = [...text].filter((char) => cut.test(char)).length;
      expect(places).toBeGreaterThan(good);
      const got = decodeText(damage(text, cut));
      expect(got.encoding, text).toBe('utf-8');
      // (Each cut letter shows as two signs: its bad first byte, and the byte that was the rest of it.)
      expect(got.damaged, text).toBe(2 * places);
      // The good letters come out right: nothing is turned into "Ã¼".
      expect([...got.text].filter((char) => char === 'ü').length).toBe(good);
      expect(got.text).not.toContain('Ã');
    }
  });

  it('also when each cut letter has lost its second byte, so that what is left of it looks like a Windows-1252 letter in a word', () => {
    const utf = (text: string): number[] => [...new TextEncoder().encode(text)];
    // "Gr" + the first byte of "ö" + "e": read as Windows-1252 that is "GrÃe", a letter standing in a word.
    const cases: [number[], number][] = [
      [[...utf('Prüfen Gr'), 0xc3, ...utf('e Ma'), 0xc3, ...utf('e')], 2],
      [[...utf('Prüfen Länge Gr'), 0xc3, ...utf('e Ma'), 0xc3, ...utf('e H'), 0xc3, ...utf('he')], 3],
      [[...utf('Prüfen Länge Öl für Größe Maße Höhe später Übung '), ...Array.from({ length: 12 }, () => [...utf('Gr'), 0xc3, ...utf('e ')]).flat()], 12],
    ];
    for (const [bytes, places] of cases) {
      const got = decodeText(Uint8Array.from(bytes));
      expect(got.encoding).toBe('utf-8');
      expect(got.damaged).toBe(places);
      expect(got.text).toContain('Prüfen');
      expect(got.text).not.toContain('Ã');
    }
  });

  it('a file that really is Windows-1252 stays that', () => {
    const latin = (text: string) => Uint8Array.from([...text].map((char) => (char === '„' ? 0x84 : char === '“' ? 0x93 : char === '–' ? 0x96 : char.charCodeAt(0))));
    for (const text of [`${head}1,Größe „Maß“ prüfen für Gehäuse,,Lid,4\n2,Lüfter für Kühlkörper,,Fan,2\n`, `${head}1,Power cord 2 m – C19,,Cord,1\n`, `${head}1,Café crème fraîche,,Lid,1\n`]) {
      const got = decodeText(latin(text));
      expect(got.encoding, text).toBe('windows-1252');
      expect(got.damaged).toBeUndefined();
      expect(got.text).toBe(text);
    }
  });

  it('with a byte-order mark the damaged places are counted and said too', async () => {
    const mark = [0xef, 0xbb, 0xbf];
    const text = `${head}${plain}21,Prüfen Größe,,Lid,1\n`;
    expect(decodeText(Uint8Array.from([...mark, ...new TextEncoder().encode(text)]))).toEqual({ text, encoding: 'utf-8' });
    const bytes = Uint8Array.from([...mark, ...damage(text, /[öß]/)]);
    expect(decodeText(bytes)).toMatchObject({ encoding: 'utf-8', damaged: 4 });
    expect(decodeText(bytes).text).toContain('Prüfen Gr\uFFFD\uFFFD\uFFFD\uFFFDe');
    const read = await readInstructions(bytes, 'steps.csv', {});
    if (read.state !== 'read') throw new Error(read.note.message);
    expect(read.intake.notes.filter((note) => note.code.startsWith('ENCODING')).map((note) => [note.code, note.level, note.message])).toEqual([
      ['ENCODING_DAMAGED', 'check', NOTE_WORDS.encodingDamaged(4)],
    ]);
  });
});

describe('a count times a count', () => {
  const counts = (text: string) => findCounts(text).map((mention) => [mention.name.value, mention.qty?.value ?? null, mention.refused ? [mention.refused.code, mention.refused.seen] : null]);

  it('"Install 2 x 4 screws." is asked about: it is never two of "4 screws"', () => {
    expect(counts('Install 2 x 4 screws.')).toEqual([['screws', null, ['QTY_UNCLEAR', '2 x 4']]]);
    expect(counts('Install 2 × 4 screws.')).toEqual([['screws', null, ['QTY_UNCLEAR', '2 × 4']]]);
    expect(qtyRefused('QTY_UNCLEAR', '2 x 4')).toBe('"2 x 4" could be 2 or 8. Type the number.');
    const intake = readProcedure(textToBlocks('1. Install 2 x 4 screws.'), { name: 'Pasted text', type: 'text' });
    expect(intake.lines.map((line) => [line.name?.value, line.qty?.value])).toEqual([['screws', undefined]]);
    expect(intake.notes.filter((note) => note.code.startsWith('QTY_')).map((note) => [note.code, note.message])).toEqual([['QTY_UNCLEAR', '"2 x 4" could be 2 or 8. Type the number.']]);
  });

  it('a count and a size are read as before', () => {
    expect(counts('Install 4 x M3 screws.')).toEqual([['M3 screws', 4, null]]);
    expect(counts('Install 2 x 120 mm fans.')).toEqual([['120 mm fans', 2, null]]);
    expect(counts('Install 4 x screws.')).toEqual([['screws', 4, null]]);
    expect(counts('Install 2 120 mm fans.')).toEqual([['120 mm fans', 2, null]]);
  });
});

describe('a second cable in the sentence, however it is joined on', () => {
  const start = 'Connect the fan cable from FAN on the mainboard to FAN IN on the fan wall';
  const two = [' as well as the data cable to DATA 1.', ', followed by the data cable to DATA 1.', ' together with the data cable.', ' along with the data cable.', ' & the data cable to DATA 1.', ' / data cable to DATA 1.', ', then the ribbon to LCD.', ', then the data cable to DATA 1.', ' and the power cable from PWR to P1.', ' plus the sensor harness.'];
  for (const end of two) {
    it(`"...${end}" is flagged as two cables, and neither end is read`, () => {
      expect(findCable(`${start}${end}`)).toMatchObject({ two: true });
      expect(findCable(`${start}${end}`)?.toLabel).toBeUndefined();
    });
  }
  it('one cable with words after it is still one', () => {
    for (const end of ['.', ' and tidy it away from the fans.', ' and keep it clear of the fans.', ', then close the lid.']) {
      const found = findCable(`${start}${end}`);
      expect(found?.two, end).toBe(false);
      expect(found?.fromLabel?.value, end).toBe('FAN');
    }
  });
});

describe('what is said of a sheet that was cut on its right', () => {
  it('is true of a stray cell far out and of headings that stand beyond a wide gap', () => {
    expect(NOTE_WORDS.sheetTooWide('Steps', 'XFD', 'U', true)).toBe('The sheet "Steps" has something as far right as column XFD, more than 16 columns past the last heading that was read. Columns after U were not read.');
    expect(NOTE_WORDS.sheetTooWide('', 'AZ', 'Y', false)).toBe('The file has something as far right as column AZ. Columns after Y were not read.');
  });
});
