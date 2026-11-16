// Types of tools/fixtures/docx.mjs, so that a test can build a small Word file.

export interface DocxRun {
  text: string;
  bold?: boolean;
  /** Tracked changes: text that was deleted (a reader must drop it) or inserted (a reader must keep it). */
  deleted?: boolean;
  inserted?: boolean;
}

export type DocxBlock =
  | { kind: 'heading'; level: 1 | 2; text: string }
  | { kind: 'para'; text?: string; runs?: DocxRun[]; style?: 'Warning' | 'Caution' | 'Note' }
  | { kind: 'item'; list: number; ordered?: boolean; depth?: number; text?: string; runs?: DocxRun[] }
  | { kind: 'table'; rows: string[][] }
  | { kind: 'picture' };

/** The bytes of a .docx holding these blocks. The document properties name no person (creator "fixture"). */
export function makeDocx(blocks: DocxBlock[], options?: { title?: string }): Uint8Array;
