/**
 * Text files that hold a table: comma, semicolon or tab separated.
 *
 * This is the project's own reader (RFC 4180), so that nothing is "helpfully" changed on the way
 * in: `0304` stays 0304, `1-2` stays 1-2 and `1E10` stays 1E10. Every cell is text.
 */
import { MOST_COLS, MOST_ROWS, type Cell, type Grid } from './grid';

export type TextEncoding = 'utf-8' | 'utf-16le' | 'utf-16be' | 'windows-1252';

/**
 * Bytes to text. A byte-order mark decides; without one, text that is valid UTF-8 is UTF-8, text
 * with a zero in every second byte is UTF-16, and anything else is read as Windows-1252 (what
 * Excel in Western Europe and the Americas saves as "CSV"). No other encoding is read.
 *
 * One case in between: text that IS UTF-8 (it holds at least one everyday letter or sign written
 * the UTF-8 way) with some bytes that are not, few or many. Read as Windows-1252, every such letter
 * would come out wrong. It is read as UTF-8, each damaged place shows as "\uFFFD", and `damaged`
 * says how many there are. The same is said of a file with a byte-order mark that has damaged places.
 */
export function decodeText(bytes: Uint8Array): { text: string; encoding: TextEncoding; damaged?: number; /** Windows-1252 was chosen over UTF-8 with some doubt left: the author is asked to look. */ unsure?: boolean } {
  const [a, b, c] = [bytes[0], bytes[1], bytes[2]];
  if (a === 0xef && b === 0xbb && c === 0xbf) {
    // The mark says UTF-8. Bytes that are not are shown as "\uFFFD", and counted, so that they are said.
    try {
      return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(3)), encoding: 'utf-8' };
    } catch {
      const text = new TextDecoder('utf-8').decode(bytes.subarray(3));
      return { text, encoding: 'utf-8', damaged: text.split('\uFFFD').length - 1 };
    }
  }
  if (a === 0xff && b === 0xfe) return { text: new TextDecoder('utf-16le').decode(bytes.subarray(2)), encoding: 'utf-16le' };
  if (a === 0xfe && b === 0xff) return { text: new TextDecoder('utf-16be').decode(bytes.subarray(2)), encoding: 'utf-16be' };
  // No mark: UTF-16 shows as a zero in every second byte of ordinary text.
  const sample = bytes.subarray(0, Math.min(bytes.length, 2000));
  if (sample.length >= 4) {
    let even = 0;
    let odd = 0;
    for (let i = 0; i < sample.length; i += 1) {
      if (sample[i] !== 0) continue;
      if (i % 2 === 0) even += 1;
      else odd += 1;
    }
    if (odd > sample.length * 0.3 && even < sample.length * 0.05) return { text: new TextDecoder('utf-16le').decode(bytes), encoding: 'utf-16le' };
    if (even > sample.length * 0.3 && odd < sample.length * 0.05) return { text: new TextDecoder('utf-16be').decode(bytes), encoding: 'utf-16be' };
  }
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'utf-8' };
  } catch {
    const lossy = new TextDecoder('utf-8').decode(bytes);
    let damaged = 0;
    let written = 0;
    // Letters and signs of everyday Western text written the UTF-8 way: é, ü, ×, ·, °, –, ’, “, €. Read as Windows-1252 each
    // of them shows as "Ã" or "Â" and a sign, or as "â€" and a sign: pairs that real Windows-1252 text does not hold.
    let everyday = 0;
    for (let i = 0; i < lossy.length; i += 1) {
      const code = lossy.charCodeAt(i);
      if (code === 0xfffd) damaged += 1;
      else if (code > 0x7f && !(code >= 0xdc00 && code <= 0xdfff)) {
        written += 1;
        if ((code >= 0xa0 && code <= 0xff) || (code >= 0x2000 && code <= 0x206f) || code === 0x20ac || code === 0x2122) everyday += 1;
      }
    }
    // One whole everyday letter written the UTF-8 way is enough: the file is UTF-8, however many places are damaged, and the
    // damage is shown and said. Read as Windows-1252 that letter, and every other good one, would come out wrong with nothing
    // said. (A pair of bytes that only happens to be valid UTF-8 and is a letter of another script, as the "ß“" of „Maß“ is, does
    // not count, unless more is written that way than is damaged.)
    // But a real Windows-1252 file may hold one pair of bytes that happens to be good UTF-8 ("Â°", "Ã©") among many accented
    // letters that are not. When the places that are not UTF-8 outnumber the letters that are by three to one or more, and every
    // byte at such a place is a letter in Windows-1252 (é, ï, ü, Ã ...), it is read as Windows-1252, and the doubt is said.
    const mixed = splitUtf8(bytes);
    if (everyday > 0 && mixed.bad.length >= 3 * mixed.whole && mixed.bad.every(isLetter1252)) return { text: new TextDecoder('windows-1252').decode(bytes), encoding: 'windows-1252', unsure: true };
    if (everyday > 0 || (written > 0 && damaged <= written)) return { text: lossy, encoding: 'utf-8', damaged };
    return { text: new TextDecoder('windows-1252').decode(bytes), encoding: 'windows-1252' };
  }
}

/** A byte that is a letter in Windows-1252: À to ÿ (not × and ÷), and Š, Œ, Ž, š, œ, ž, Ÿ, ƒ, ª, º, µ. */
const isLetter1252 = (byte: number): boolean => (byte >= 0xc0 && byte !== 0xd7 && byte !== 0xf7) || [0x83, 0x8a, 0x8c, 0x8e, 0x9a, 0x9c, 0x9e, 0x9f, 0xaa, 0xb5, 0xba].includes(byte);

/** The bytes above 0x7F of a text, told apart: how many whole characters are written the UTF-8 way, and the bytes that are not part of one. */
function splitUtf8(bytes: Uint8Array): { whole: number; bad: number[] } {
  let whole = 0;
  const bad: number[] = [];
  for (let i = 0; i < bytes.length; ) {
    const byte = bytes[i] ?? 0;
    if (byte < 0x80) {
      i += 1;
      continue;
    }
    const length = byte >= 0xc2 && byte <= 0xdf ? 2 : byte >= 0xe0 && byte <= 0xef ? 3 : byte >= 0xf0 && byte <= 0xf4 ? 4 : 0;
    let good = length > 0 && i + length <= bytes.length;
    for (let k = 1; good && k < length; k += 1) if (((bytes[i + k] ?? 0) & 0xc0) !== 0x80) good = false;
    if (good) {
      whole += 1;
      i += length;
    } else {
      bad.push(byte);
      i += 1;
    }
  }
  return { whole, bad };
}

/** The records of a delimited text: quotes, doubled quotes and line breaks inside quotes are handled. */
function records(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let wasQuoted = false;
  const endCell = () => {
    row.push(wasQuoted ? cell : cell.trim());
    cell = '';
    wasQuoted = false;
  };
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i] ?? '';
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += char === '\r' ? '' : char;
      continue;
    }
    if (char === '"' && cell.trim() === '') {
      quoted = true;
      wasQuoted = true;
      cell = '';
    } else if (char === delimiter) endCell();
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      endCell();
      rows.push(row);
      row = [];
    } else cell += char;
  }
  if (cell !== '' || wasQuoted || row.length > 0) {
    endCell();
    rows.push(row);
  }
  return rows;
}

/**
 * Which character separates the cells: the one that gives the most rows the same number of
 * cells (two or more), looking at the first 50 records. A tab wins a tie, then a semicolon.
 */
export function sniffDelimiter(text: string): ',' | ';' | '\t' {
  let best: ',' | ';' | '\t' = ',';
  let bestScore = -1;
  for (const delimiter of ['\t', ';', ','] as const) {
    const rows = records(text.slice(0, 200_000), delimiter)
      .filter((row) => row.some((cell) => cell !== ''))
      .slice(0, 50);
    const counts = new Map<number, number>();
    for (const row of rows) counts.set(row.length, (counts.get(row.length) ?? 0) + 1);
    let score = 0;
    for (const [cells, times] of counts) if (cells >= 2) score = Math.max(score, times * cells);
    if (score > bestScore) {
      best = delimiter;
      bestScore = score;
    }
  }
  return best;
}

/**
 * A delimited text as a Grid. Every cell is text (or empty), trimmed; a quoted cell keeps its line
 * breaks. Row numbers are the record numbers, as a spreadsheet program shows them. Empty rows at
 * the end are dropped; empty rows in between stay, so that the numbers stay true.
 *
 * Every row is as wide as the table, so one line with thousands of separators would make every
 * row that wide: the table is read to MOST_COLS columns and MOST_ROWS rows, and `cut` says how
 * big it really is when that left something out.
 */
export function csvToGrid(text: string, delimiter?: ',' | ';' | '\t'): Grid {
  const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows = records(clean, delimiter ?? sniffDelimiter(clean));
  while (rows.length > 0 && (rows[rows.length - 1] ?? []).every((cell) => cell.trim() === '')) rows.pop();
  const cols = rows.reduce((most, row) => Math.max(most, row.length), 0);
  const width = Math.min(cols, MOST_COLS);
  const cut = { ...(rows.length > MOST_ROWS ? { rows: rows.length } : {}), ...(cols > width ? { cols } : {}) };
  if (rows.length > MOST_ROWS) rows.length = MOST_ROWS;
  const cells = rows.map((row) =>
    Array.from({ length: width }, (_, c): Cell => {
      const value = (row[c] ?? '').trim();
      return value === '' ? { text: '', type: 'empty' } : { text: value, type: 'text' };
    }),
  );
  return { sheet: '', cells, firstRow: 1, hiddenRows: [], hiddenCols: [], ...(Object.keys(cut).length > 0 ? { cut } : {}) };
}
