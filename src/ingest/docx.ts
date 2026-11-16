/**
 * A Word file (.docx) to blocks. The library that opens the file (mammoth) is passed in, so this
 * file imports nothing and the page can load the library only when a Word file is chosen.
 *
 * What the library gives, checked on this project's fixtures: headings, paragraphs, lists inside
 * lists, tables, bold, soft returns, and the paragraph styles named Warning, Caution and Note.
 * Text deleted under tracked changes is dropped and inserted text is kept. Pictures are left out
 * and counted. What it does not give: how far a paragraph is indented, and which entries belong
 * to one numbered list once a plain paragraph has stood between them (the steps are numbered in
 * document order instead).
 */
import { htmlToBlocks, type Block } from './blocks';
import type { IntakeNote } from './intake';
import { NOTE_WORDS } from './noteWords';

/** The two things used of the mammoth library. */
export interface MammothLike {
  convertToHtml(
    input: { arrayBuffer?: ArrayBuffer; buffer?: unknown },
    options?: { styleMap?: string[]; convertImage?: unknown },
  ): Promise<{ value: string; messages: { type: string; message: string }[] }>;
  images: { imgElement(read: (image: unknown) => Promise<Record<string, string>>): unknown };
}

/** How Word's styles become HTML this project's block reader knows. Added to the library's own list. */
export const STYLE_MAP: readonly string[] = [
  // (The class says the paragraph is in Word's own Title style: only then is it the guide's name without a second look.)
  "p[style-name='Title'] => h1.title:fresh",
  "p[style-name='Subtitle'] => p:fresh",
  "p[style-name='Warning'] => p.warning:fresh",
  "p[style-name='Caution'] => p.caution:fresh",
  "p[style-name='Note'] => p.note:fresh",
  'b => strong',
];

/**
 * Reads a .docx. Throws when the library cannot open the file (the caller says "This file could
 * not be opened"). The note PICTURES_LEFT_OUT says how many pictures were passed over.
 */
export async function docxToBlocks(bytes: Uint8Array, mammoth: MammothLike): Promise<{ blocks: Block[]; notes: IntakeNote[] }> {
  let pictures = 0;
  const convertImage = mammoth.images.imgElement(() => {
    pictures += 1;
    return Promise.resolve({ src: '' });
  });
  // The library takes an ArrayBuffer in a browser and a Buffer in Node. Both are given, so the
  // same call works in the page and in the tests; each build reads the one it knows.
  const copy = bytes.slice();
  const nodeBuffer = (globalThis as { Buffer?: { from(data: Uint8Array): unknown } }).Buffer;
  const input = { arrayBuffer: copy.buffer as ArrayBuffer, ...(nodeBuffer ? { buffer: nodeBuffer.from(copy) } : {}) };
  const result = await mammoth.convertToHtml(input, { styleMap: [...STYLE_MAP], convertImage });
  const notes: IntakeNote[] = [];
  if (pictures > 0) notes.push({ code: 'PICTURES_LEFT_OUT', level: 'info', message: NOTE_WORDS.picturesLeftOut(pictures) });
  return { blocks: htmlToBlocks(result.value), notes };
}
