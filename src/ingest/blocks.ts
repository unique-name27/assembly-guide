/**
 * A document as the procedure reader sees it: a list of blocks (headings, paragraphs, list
 * entries, tables), each with the paragraph number shown to the author.
 *
 * Two things make blocks: htmlToBlocks, from the simple HTML the Word reader gives, and
 * textToBlocks, from pasted text. The same document through either road gives the same blocks,
 * apart from what only Word carries (bold, paragraph styles) and what only typed text carries
 * (the number in front of a list entry, and whether a short line stands straight under the line before it).
 */
import { raiseDigits, wordTable } from './table';
import { gridFromRows, type Grid } from './grid';
import { CHECK_WORDS, FITTING_VERBS } from './lexicon';
import { calloutAt } from './values';

export type Block =
  | {
      kind: 'heading';
      level: number;
      text: string;
      n: number;
      /** Word only: the paragraph is in the style named Title. */
      title?: true;
      /** Pasted text only: the line stands straight under the line before it, with no empty line between. */
      under?: true;
    }
  | { kind: 'para'; text: string; bold: [number, number][]; style: 'warning' | 'caution' | 'note' | null; n: number }
  | {
      kind: 'item';
      text: string;
      bold: [number, number][];
      ordered: boolean;
      /** 0 for an entry of the list itself, 1 for an entry of a list inside it. */
      depth: number;
      /** Entries with the same number belong to one list. */
      list: number;
      n: number;
      /** Pasted text only: the number typed in front of the entry ("7"). Word keeps no number in the text. */
      label?: string;
    }
  | { kind: 'table'; grid: Grid; n: number };

// ---- from HTML ----

const ENTITIES: Readonly<Record<string, string>> = wordTable({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' });

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    // A number that names no character ("&#99999999;") is given back as written: it is never a reason to stop reading the file.
    if (name.startsWith('#')) {
      const code = name[1] === 'x' || name[1] === 'X' ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
      return Number.isInteger(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

/** Text being gathered for one block: spaces squeezed, no space at the start of a line, bold kept as character ranges. */
class Gather {
  text = '';
  bold: [number, number][] = [];
  private boldFrom: number | null = null;

  /** `raised`: the text stands raised or lowered in the file; its digits are kept that way. */
  add(raw: string, raised: 'sup' | 'sub' | null = null): void {
    const plain = decode(raw);
    let piece = (raised ? raiseDigits(plain, raised) : plain).replace(/[ \t\r\n\u00A0]+/g, ' ');
    if (this.text === '' || this.text.endsWith('\n') || this.text.endsWith(' ')) piece = piece.replace(/^ /, '');
    this.text += piece;
  }
  breakLine(): void {
    this.text = this.text.replace(/ +$/, '');
    if (this.text !== '' && !this.text.endsWith('\n')) this.text += '\n';
  }
  boldOn(): void {
    if (this.boldFrom === null) this.boldFrom = this.text.length;
  }
  boldOff(): void {
    if (this.boldFrom !== null && this.text.length > this.boldFrom) this.bold.push([this.boldFrom, this.text.length]);
    this.boldFrom = null;
  }
  /** The finished text and bold ranges, with the white space at both ends cut off. */
  done(): { text: string; bold: [number, number][] } {
    this.boldOff();
    const start = this.text.length - this.text.trimStart().length;
    const text = this.text.trim();
    const bold = this.bold
      .map(([a, b]): [number, number] => [Math.max(0, a - start), Math.min(text.length, b - start)])
      .filter(([a, b]) => b > a && text.slice(a, b).trim() !== '');
    return { text, bold };
  }
}

type Open =
  | { kind: 'heading'; level: number; title: boolean; gather: Gather }
  | { kind: 'para'; style: 'warning' | 'caution' | 'note' | null; gather: Gather }
  | { kind: 'item'; ordered: boolean; depth: number; list: number; gather: Gather };

/**
 * Blocks from simple HTML: h1 to h6 (a class of title marks Word's Title style), p (a class of
 * warning, caution or note is its style), ul, ol and li (nested), table, tr, td and th, strong and
 * b, br, sup and sub (their digits stay raised or lowered: a small "1" after "0.6" is never the
 * last digit of 0.61). Everything else is passed over and its text kept. A small tolerant scanner:
 * no DOM is needed, so it runs anywhere.
 *
 * Footnotes and endnotes (which the Word reader puts in a list at the end) are left out.
 */
export function htmlToBlocks(html: string): Block[] {
  const blocks: Block[] = [];
  let open: Open | null = null;
  const lists: { ordered: boolean; id: number }[] = [];
  let listCount = 0;
  const tables: { rows: string[][]; row: string[] | null; cell: Gather | null }[] = [];
  let skip: { tag: string; depth: number } | null = null;
  /** Inside <sup> or <sub>: the text is raised or lowered. */
  const raised: ('sup' | 'sub')[] = [];

  const flush = () => {
    if (!open) return;
    const { text, bold } = open.gather.done();
    if (text !== '') {
      const n = blocks.length + 1;
      if (open.kind === 'heading') blocks.push({ kind: 'heading', level: open.level, text: text.replace(/\n/g, ' '), n, ...(open.title ? { title: true as const } : {}) });
      else if (open.kind === 'para') blocks.push({ kind: 'para', text, bold, style: open.style, n });
      else blocks.push({ kind: 'item', text, bold, ordered: open.ordered, depth: open.depth, list: open.list, n });
    }
    open = null;
  };
  const cellOpen = (): Gather | null => tables[tables.length - 1]?.cell ?? null;
  /** Where text goes now: the open table cell, the open block, or a new plain paragraph. */
  const target = (): Gather => {
    const cell = cellOpen();
    if (cell) return cell;
    if (!open) open = { kind: 'para', style: null, gather: new Gather() };
    return open.gather;
  };

  const scan = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|([^<]+)|</g;
  for (let match = scan.exec(html); match; match = scan.exec(html)) {
    const closing = match[1] === '/';
    const tag = (match[2] ?? '').toLowerCase();
    const attrs = match[3] ?? '';
    const text = match[4];

    if (skip) {
      if (tag === skip.tag) {
        if (!closing && !attrs.trimEnd().endsWith('/')) skip.depth += 1;
        else if (closing) {
          skip.depth -= 1;
          if (skip.depth === 0) skip = null;
        }
      }
      continue;
    }
    if (text !== undefined) {
      if (text.trim() !== '' || cellOpen() || open) target().add(text, raised[raised.length - 1] ?? null);
      continue;
    }
    if (tag === '') continue;

    if (!closing && /\b(?:id|href)\s*=\s*["']#?(?:foot|end)note-/i.test(attrs)) {
      // A footnote, an endnote, or the small number that points at one.
      if (!attrs.trimEnd().endsWith('/')) skip = { tag, depth: 1 };
      continue;
    }
    if (tag === 'sup' || tag === 'sub') {
      if (closing) raised.pop();
      else if (!attrs.trimEnd().endsWith('/')) raised.push(tag);
      continue;
    }

    if (/^h[1-6]$/.test(tag)) {
      if (cellOpen()) {
        if (!closing) cellOpen()?.breakLine();
        continue;
      }
      flush();
      if (!closing) open = { kind: 'heading', level: Number(tag[1]), title: /\bclass\s*=\s*["'][^"']*\btitle\b/i.test(attrs), gather: new Gather() };
    } else if (tag === 'p' || tag === 'div') {
      const cell = cellOpen();
      if (cell) {
        cell.breakLine();
        continue;
      }
      if (open?.kind === 'item') {
        // A paragraph inside a list entry is a line of that entry.
        open.gather.breakLine();
        continue;
      }
      flush();
      if (!closing) {
        const style = /\bclass\s*=\s*["'][^"']*\b(warning|caution|note)\b/i.exec(attrs)?.[1]?.toLowerCase() as 'warning' | 'caution' | 'note' | undefined;
        open = { kind: 'para', style: style ?? null, gather: new Gather() };
      }
    } else if (tag === 'ul' || tag === 'ol') {
      if (cellOpen()) continue;
      flush();
      if (closing) lists.pop();
      else {
        const outer = lists[lists.length - 1];
        if (!outer) listCount += 1;
        lists.push({ ordered: tag === 'ol', id: outer ? outer.id : listCount });
      }
    } else if (tag === 'li') {
      const cell = cellOpen();
      if (cell) {
        cell.breakLine();
        continue;
      }
      flush();
      const list = lists[lists.length - 1];
      if (!closing && list) open = { kind: 'item', ordered: list.ordered, depth: lists.length - 1, list: list.id, gather: new Gather() };
    } else if (tag === 'table') {
      if (closing) {
        const table = tables.pop();
        if (table && tables.length === 0 && table.rows.length > 0) blocks.push({ kind: 'table', grid: gridFromRows(table.rows), n: blocks.length + 1 });
        else if (table) {
          // A table inside a table cell: its text joins the cell it stands in.
          const outer = cellOpen();
          if (outer) for (const row of table.rows) outer.add(` ${row.join(' ')} `);
        }
      } else {
        if (tables.length === 0) flush();
        tables.push({ rows: [], row: null, cell: null });
      }
    } else if (tag === 'tr') {
      const table = tables[tables.length - 1];
      if (!table) continue;
      if (closing) {
        if (table.row) table.rows.push(table.row);
        table.row = null;
      } else table.row = [];
    } else if (tag === 'td' || tag === 'th') {
      const table = tables[tables.length - 1];
      if (!table) continue;
      if (closing) {
        if (table.cell) (table.row ??= []).push(table.cell.done().text);
        table.cell = null;
      } else table.cell = new Gather();
    } else if (tag === 'strong' || tag === 'b') {
      if (closing) (cellOpen() ?? open?.gather)?.boldOff();
      else target().boldOn();
    } else if (tag === 'br') {
      (cellOpen() ?? open?.gather)?.breakLine();
    }
    // Any other tag (a, em, span, img ...) is passed over; the text inside it is kept.
  }
  flush();
  return blocks;
}

// ---- from pasted text ----

const NUMBERED = /^(\d{1,3})([.)])[ \t]+(\S.*)$/;
const BULLET = /^([-*•·–—▪‣◦])[ \t]+(\S.*)$/;
const STEP_WORD = /^step\s+\d+/i;

/** Words that begin a sentence of an instruction and never a heading. */
const NOT_A_HEADING = new Set<string>([
  ...CHECK_WORDS.map((words) => words.split(' ')[0] ?? ''),
  'do', "don't", 'never', 'always', 'use', 'tighten', 'loosen', 'repeat', 'see', 'then', 'now', 'next', 'finally', 'hold', 'turn', 'press', 'pull', 'run', 'route', 'lay',
  'work', 'keep', 'look', 'skip', 'step', 'start', 'if', 'when',
]);

/** Words that begin an instruction and may also begin a heading ("Close up", "Fit the lid"): such a line is a heading only when it stands alone straight before a numbered list. */
const MAY_BE_A_HEADING = new Set<string>([...FITTING_VERBS, 'secure', 'fasten', 'remove', 'open']);

const indentOf = (line: string): number => {
  let width = 0;
  for (const char of line) {
    if (char === ' ') width += 1;
    else if (char === '\t') width += 4;
    else break;
  }
  return width;
};

const isMarked = (line: string): boolean => {
  const body = line.trim();
  return NUMBERED.test(body) || BULLET.test(body) || STEP_WORD.test(body) || body.includes('\t') || calloutAt(body, []) !== null;
};

/**
 * Blocks from pasted text.
 *
 *  - A line that starts with a number and "." or ")" is an entry of a numbered list (the number is
 *    kept as its label); one that starts with a dash or a bullet is an entry of a plain list. An
 *    entry that is indented further than the one above is one level deeper.
 *  - Lines with tabs between cells, one after another, are a table.
 *  - A short line that does not end a sentence and does not begin like an instruction, standing
 *    first, after an empty line, or straight before a list, is a heading.
 *  - Every other line is a paragraph. A line of 60 characters or more that does not end a
 *    sentence runs on into the next line (text copied out of a PDF is broken that way).
 */
export function textToBlocks(text: string): Block[] {
  const raw = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  // Join lines that were broken in the middle of a sentence.
  const lines: string[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    let line = raw[i] ?? '';
    while (
      i + 1 < raw.length &&
      line.trim().length >= 60 &&
      !line.includes('\t') &&
      !/[.!?:;]["')\]]?\s*$/.test(line) &&
      (raw[i + 1] ?? '').trim() !== '' &&
      !isMarked(raw[i + 1] ?? '')
    ) {
      i += 1;
      line = `${line.trimEnd()} ${(raw[i] ?? '').trim()}`;
    }
    lines.push(line);
  }

  const blocks: Block[] = [];
  let listCount = 0;
  let listOrdered: boolean | null = null;
  let indents: number[] = [];
  let table: string[][] | null = null;
  const endTable = () => {
    if (table) blocks.push({ kind: 'table', grid: gridFromRows(table), n: blocks.length + 1 });
    table = null;
  };
  const endList = () => {
    listOrdered = null;
    indents = [];
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    const body = line.trim().replace(/[ \t\u00A0]+/g, (gap) => (gap.includes('\t') ? '\t' : ' '));
    if (body === '') {
      endTable();
      continue;
    }
    const numbered = NUMBERED.exec(body);
    const bullet = numbered ? null : BULLET.exec(body);
    if (numbered || bullet) {
      endTable();
      const ordered = numbered !== null;
      const indent = indentOf(line);
      const last = blocks[blocks.length - 1];
      if (last?.kind !== 'item' || listOrdered === null) {
        listCount += 1;
        indents = [indent];
        listOrdered = ordered;
      } else if (indent > (indents[indents.length - 1] ?? 0)) indents.push(indent);
      else {
        while (indents.length > 1 && indent < (indents[indents.length - 1] ?? 0)) indents.pop();
        if (indents.length === 1 && ordered !== listOrdered) {
          // A numbered list that turns into a plain one (or back) is a new list.
          listCount += 1;
          indents = [indent];
          listOrdered = ordered;
        }
      }
      const content = ((numbered ? numbered[3] : bullet?.[2]) ?? '').replace(/\t/g, ' ').trim();
      blocks.push({ kind: 'item', text: content, bold: [], ordered, depth: indents.length - 1, list: listCount, n: blocks.length + 1, ...(numbered ? { label: String(Number(numbered[1])) } : {}) });
      continue;
    }
    endList();

    // A table row keeps its empty first cells: a row that starts with a tab starts with an empty cell.
    const cells = line
      .replace(/\s+$/, '')
      .split('\t')
      .map((cell) => cell.trim());
    if (cells.length >= 2 && cells.filter((cell) => cell !== '').length >= 2) {
      (table ??= []).push(cells);
      continue;
    }
    endTable();

    const plain = body.replace(/\t/g, ' ');
    const before = i === 0 || (lines[i - 1] ?? '').trim() === '' || blocks.length === 0;
    const nextLine = (lines[i + 1] ?? '').trim();
    const after = nextLine === '' || NUMBERED.test(nextLine) || BULLET.test(nextLine);
    const nextFilled = (lines.slice(i + 1).find((other) => other.trim() !== '') ?? '').trim();
    const firstWord = (/^[\p{L}']+/u.exec(plain)?.[0] ?? '').toLowerCase();
    const heading =
      plain.length <= 60 &&
      plain.split(/\s+/).length <= 8 &&
      !/[.!?:;,]["')\]]?$/.test(plain) &&
      !/:\s/.test(plain) &&
      !STEP_WORD.test(plain) &&
      !NOT_A_HEADING.has(firstWord) &&
      calloutAt(plain, []) === null &&
      /\p{L}/u.test(plain) &&
      (MAY_BE_A_HEADING.has(firstWord) ? before && NUMBERED.test(nextFilled) : before || after);
    // (A short line straight under another line, with no empty line between, is marked: under a step that gives a torque it is
    // a line of that step, not the heading of the next one. The procedure reader decides.)
    if (heading) blocks.push({ kind: 'heading', level: blocks.length === 0 ? 1 : 2, text: plain, n: blocks.length + 1, ...(before ? {} : { under: true as const }) });
    else blocks.push({ kind: 'para', text: plain, bold: [], style: null, n: blocks.length + 1 });
  }
  endTable();
  return blocks;
}
