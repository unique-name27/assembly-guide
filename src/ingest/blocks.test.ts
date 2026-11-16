// Blocks from the Word reader's HTML and from pasted text: the same document gives the same blocks.
import { describe, expect, it } from 'vitest';
import { htmlToBlocks, textToBlocks, type Block } from './blocks';

/** A block without what only one of the two roads carries: bold and styles (Word), the typed number (text). */
function plain(block: Block): unknown {
  if (block.kind === 'table') return { kind: 'table', n: block.n, rows: block.grid.cells.map((row) => row.map((cell) => cell.text)) };
  if (block.kind === 'heading') return block;
  if (block.kind === 'para') return { kind: 'para', text: block.text, n: block.n };
  return { kind: 'item', text: block.text, ordered: block.ordered, depth: block.depth, list: block.list, n: block.n };
}

// Mammoth-shaped HTML: what the Word reader gives for a small procedure.
const HTML =
  '<h1>4U GPU server</h1><p>Estimated time: 50 minutes</p><h2>Tools</h2>' +
  '<ul><li>Anti-static wrist strap</li><li>Phillips screwdriver, size 1</li></ul>' +
  '<table><tr><td><p>Item</p></td><td><p>Part number</p></td><td><p>Description</p></td><td><p>Qty</p></td></tr>' +
  '<tr><td><p>1</p></td><td><p>MBD-X13DEG-QT</p></td><td><p>Mainboard</p></td><td><p>1</p></td></tr></table>' +
  '<h2>Mainboard</h2>' +
  '<ol><li>Lower the mainboard onto its nine posts.<ul><li>Hold it by its edges.</li><li>Keep it level.</li></ul></li><li>Seat both processors &amp; check them.</li></ol>' +
  '<p><strong>WARNING</strong> Do not touch the gold pins.</p>' +
  '<p class="caution">Lower each heatsink straight down.</p>' +
  '<h2>Cables</h2>' +
  '<ol><li>Connect the fan cable.</li></ol>' +
  '<p>Step 7: Close the lid.</p>';

const TEXT = [
  '4U GPU server',
  '',
  'Estimated time: 50 minutes',
  '',
  'Tools',
  '- Anti-static wrist strap',
  '- Phillips screwdriver, size 1',
  '',
  'Item\tPart number\tDescription\tQty',
  '1\tMBD-X13DEG-QT\tMainboard\t1',
  '',
  'Mainboard',
  '1. Lower the mainboard onto its nine posts.',
  '   - Hold it by its edges.',
  '   - Keep it level.',
  '2. Seat both processors & check them.',
  'WARNING Do not touch the gold pins.',
  'Lower each heatsink straight down.',
  '',
  'Cables',
  '1.\tConnect the fan cable.',
  'Step 7: Close the lid.',
].join('\n');

describe('htmlToBlocks', () => {
  const blocks = htmlToBlocks(HTML);

  it('gives headings, paragraphs, list entries and a table, numbered in document order', () => {
    expect(blocks.map((block) => `${block.n} ${block.kind}`)).toEqual([
      '1 heading', '2 para', '3 heading', '4 item', '5 item', '6 table', '7 heading', '8 item', '9 item', '10 item', '11 item', '12 para', '13 para', '14 heading', '15 item', '16 para',
    ]);
  });

  it('keeps the level of a heading', () => {
    expect(blocks.filter((block) => block.kind === 'heading').map((block) => (block.kind === 'heading' ? [block.level, block.text] : null))).toEqual([
      [1, '4U GPU server'],
      [2, 'Tools'],
      [2, 'Mainboard'],
      [2, 'Cables'],
    ]);
  });

  it('gives a list inside a list one level deeper, in the same list; a new list has a new number', () => {
    const items = blocks.filter((block) => block.kind === 'item').map((block) => (block.kind === 'item' ? [block.text, block.ordered, block.depth, block.list] : null));
    expect(items).toEqual([
      ['Anti-static wrist strap', false, 0, 1],
      ['Phillips screwdriver, size 1', false, 0, 1],
      ['Lower the mainboard onto its nine posts.', true, 0, 2],
      ['Hold it by its edges.', false, 1, 2],
      ['Keep it level.', false, 1, 2],
      ['Seat both processors & check them.', true, 0, 2],
      ['Connect the fan cable.', true, 0, 3],
    ]);
  });

  it('keeps bold as character ranges, and a paragraph style named warning, caution or note', () => {
    const warning = blocks[11];
    expect(warning).toEqual({ kind: 'para', text: 'WARNING Do not touch the gold pins.', bold: [[0, 7]], style: null, n: 12 });
    expect(blocks[12]).toMatchObject({ kind: 'para', text: 'Lower each heatsink straight down.', style: 'caution' });
  });

  it('reads a table as a grid of text cells', () => {
    const table = blocks[5];
    expect(table?.kind === 'table' && table.grid.cells.map((row) => row.map((cell) => cell.text))).toEqual([
      ['Item', 'Part number', 'Description', 'Qty'],
      ['1', 'MBD-X13DEG-QT', 'Mainboard', '1'],
    ]);
  });

  it('reads a soft return as a line break inside the block, and decodes entities', () => {
    expect(htmlToBlocks('<p>First line.<br />Second &lt;line&gt; &#8211; &quot;x&quot;&nbsp;y.</p>')).toEqual([{ kind: 'para', text: 'First line.\nSecond <line> – "x" y.', bold: [], style: null, n: 1 }]);
  });

  it('leaves out pictures, empty paragraphs, footnotes and the small numbers that point at them', () => {
    const html = '<p><img src="" /></p><p>  </p><p>Fit the lid.<sup><a href="#footnote-1" id="footnote-ref-1">[1]</a></sup></p><ol><li id="footnote-1"><p>A footnote. <a href="#footnote-ref-1">↑</a></p></li></ol><p>Done.</p>';
    expect(htmlToBlocks(html).map((block) => (block.kind === 'table' ? '' : block.text))).toEqual(['Fit the lid.', 'Done.']);
  });

  it('survives HTML that is not well formed', () => {
    expect(htmlToBlocks('<p>One<p>Two</li></ul><b>Three')).toEqual([
      { kind: 'para', text: 'One', bold: [], style: null, n: 1 },
      { kind: 'para', text: 'Two', bold: [], style: null, n: 2 },
      { kind: 'para', text: 'Three', bold: [[0, 5]], style: null, n: 3 },
    ]);
    expect(htmlToBlocks('')).toEqual([]);
    expect(htmlToBlocks('just text < with a stray mark')).toEqual([{ kind: 'para', text: 'just text with a stray mark', bold: [], style: null, n: 1 }]);
  });
});

describe('textToBlocks', () => {
  it('gives the same blocks as the HTML of the same document (bold, styles and typed numbers aside)', () => {
    expect(textToBlocks(TEXT).map(plain)).toEqual(htmlToBlocks(HTML).map(plain));
  });

  it('keeps the number typed in front of a list entry as its label', () => {
    const labels = textToBlocks(TEXT).map((block) => (block.kind === 'item' ? (block.label ?? null) : undefined)).filter((label) => label !== undefined);
    expect(labels).toEqual([null, null, '1', null, null, '2', '1']);
  });

  it('reads "1)" and "1." alike, and a tab after the number as Word pastes it', () => {
    expect(textToBlocks('1) First\n2)\tSecond').map((block) => (block.kind === 'item' ? [block.label, block.text] : null))).toEqual([
      ['1', 'First'],
      ['2', 'Second'],
    ]);
  });

  it('does not read "4.2 Fit the fan" or "Step 3: ..." as list entries: they are paragraphs with a typed number', () => {
    expect(textToBlocks('4.2 Fit the fan.\nStep 3: Close the lid.').map((block) => block.kind)).toEqual(['para', 'para']);
  });

  it('joins a long line that was broken in the middle of a sentence, as text copied out of a PDF is', () => {
    const text = 'Lower the mainboard onto its nine posts and make sure that each of the posts\nshows through its hole before any screw goes in.\nThen fit the screws.';
    expect(textToBlocks(text).map((block) => (block.kind === 'para' ? block.text : null))).toEqual([
      'Lower the mainboard onto its nine posts and make sure that each of the posts shows through its hole before any screw goes in.',
      'Then fit the screws.',
    ]);
  });

  it('does not join a short line, a line that ends a sentence, or a line before a numbered one', () => {
    const text = 'Cables\nLower the lid and start every one of the sixteen screws by hand first.\n1. Tighten them all, working round the lid from the front left.';
    expect(textToBlocks(text).map((block) => block.kind)).toEqual(['heading', 'para', 'item']);
  });

  it('reads a short line that begins like an instruction ("Close up") as a heading only when it stands alone straight before a numbered list', () => {
    expect(textToBlocks('Title\n\nClose up\n\n12. Close the lid.')[1]).toMatchObject({ kind: 'heading', text: 'Close up' });
    expect(textToBlocks('Title\n\nClose up\n\nThen go home.')[1]?.kind).toBe('para');
    expect(textToBlocks('Title\n\n1. A step.\nFit the lid\n2. Another.')[2]?.kind).toBe('para');
  });

  const notHeadings = ['Do not connect power', 'Estimated time: 50 minutes', 'Tighten to 0.6 Nm', 'WARNING Hot surface', 'People: 2', 'Check the fit'];
  for (const line of notHeadings) {
    it(`"${line}" between empty lines is a paragraph, not a heading`, () => {
      expect(textToBlocks(`Title\n\n${line}\n\n1. A step.`)[1]?.kind).toBe('para');
    });
  }

  it('reads a short line with no full stop, standing alone, as a heading; the first block is the title', () => {
    expect(textToBlocks('Server build\n\nCables\n\n1. Connect the fan cable.').map((block) => (block.kind === 'heading' ? [block.level, block.text] : block.kind))).toEqual([[1, 'Server build'], [2, 'Cables'], 'item']);
  });

  it('gives nothing for empty text', () => {
    expect(textToBlocks('')).toEqual([]);
    expect(textToBlocks('  \n\n ')).toEqual([]);
  });
});
