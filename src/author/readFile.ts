/**
 * The three places where "Write the steps" meets the browser's files: loading the two libraries
 * that read Excel and Word files (they are part of this page's own code, loaded when the mode
 * opens, so the page keeps working with the network switched off), reading a file the author
 * chose, and handing a file to the browser to save. Nothing is sent anywhere.
 */
import type { MammothLike } from '../ingest/docx';
import type { Grid } from '../ingest/grid';
import type { Readers, XlsxLike } from '../ingest/read';

/** What is used of the spreadsheet library to write the template. */
interface XlsxWriter {
  utils: {
    book_new(): unknown;
    aoa_to_sheet(rows: string[][]): Record<string, unknown>;
    book_append_sheet(book: unknown, sheet: unknown, name: string): void;
  };
  write(book: unknown, options: Record<string, unknown>): ArrayBuffer | Uint8Array;
}

export interface LoadedReaders {
  readers: Readers;
  /** Which of the two could not be loaded. */
  missing: ('xlsx' | 'mammoth')[];
  /** Makes an Excel file of plain grids (the template). Null when the spreadsheet library did not load. */
  workbook: ((grids: readonly Grid[]) => Uint8Array) | null;
}

const pick = <T>(module: unknown, has: string): T | null => {
  const direct = module as Record<string, unknown> | null;
  if (direct && typeof direct[has] !== 'undefined') return direct as unknown as T;
  const inner = direct?.default as Record<string, unknown> | undefined;
  return inner && typeof inner[has] !== 'undefined' ? (inner as unknown as T) : null;
};

/** Loads both reader libraries. Never rejects: one that will not load is named in `missing`. */
export async function loadReaders(): Promise<LoadedReaders> {
  const [sheet, word] = await Promise.all([
    import('xlsx').then(
      (module) => pick<XlsxLike & XlsxWriter>(module, 'read'),
      () => null,
    ),
    import('mammoth').then(
      (module) => pick<MammothLike>(module, 'convertToHtml'),
      () => null,
    ),
  ]);
  const missing: LoadedReaders['missing'] = [];
  if (!sheet) missing.push('xlsx');
  if (!word) missing.push('mammoth');
  const workbook = sheet
    ? (grids: readonly Grid[]): Uint8Array => {
        const book = sheet.utils.book_new();
        for (const grid of grids) {
          const rows = grid.cells.map((row) => row.map((cell) => cell.text));
          const made = sheet.utils.aoa_to_sheet(rows);
          // Every cell is text, so that a part number such as 0304 keeps its zeros.
          for (const [address, cell] of Object.entries(made)) {
            if (address.startsWith('!') || typeof cell !== 'object' || cell === null) continue;
            const each = cell as { t?: string; v?: unknown; z?: string };
            each.t = 's';
            each.v = String(each.v ?? '');
            each.z = '@';
          }
          sheet.utils.book_append_sheet(book, made, grid.sheet.slice(0, 31));
        }
        const out = sheet.write(book, { type: 'array', bookType: 'xlsx' });
        return out instanceof Uint8Array ? out : new Uint8Array(out);
      }
    : null;
  return { readers: { ...(sheet ? { xlsx: sheet } : {}), ...(word ? { mammoth: word } : {}) }, missing, workbook };
}

/** The bytes and the name of a file the author chose. */
export async function readChosenFile(file: { name: string; arrayBuffer(): Promise<ArrayBuffer> }): Promise<{ bytes: Uint8Array; name: string }> {
  return { bytes: new Uint8Array(await file.arrayBuffer()), name: file.name };
}

/**
 * Hands a file to the browser to save on the author's computer, through a link to a Blob that
 * lives in this page only. Returns false when the browser would not (the caller says so).
 */
export function saveToDisk(name: string, data: string | Uint8Array, type = 'application/json'): boolean {
  try {
    const blob = new Blob([typeof data === 'string' ? data : (data.slice().buffer as ArrayBuffer)], { type });
    const address = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = address;
    link.download = name;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.append(link);
    link.click();
    link.remove();
    // The browser has taken the Blob by now; the address is given back a little later so that a slow one still has it.
    window.setTimeout(() => URL.revokeObjectURL(address), 10000);
    return true;
  } catch {
    return false;
  }
}
