// The wording of "Write the steps". Every sentence a person reads is plain, everyday English:
// the code may say kind, piece, binding and intake; no sentence does.
//
// What is read here: every piece of text in the files that hold the mode's sentences
// (src/author/words.ts, the notes of the readers in src/ingest/noteWords.ts, the questions, and
// every screen of src/ui/write, with the way in). A "sentence" is a quoted text of the source
// that has a space in it and reads as words (code such as 'row-to-step' or a list of class names
// is not one), and the plain text between the tags of a screen.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RINGS_MOST } from './picture';
import { words } from './words';

const src = resolve(process.cwd(), 'src');
const FILES = [
  join(src, 'author', 'words.ts'),
  join(src, 'author', 'questions.ts'),
  join(src, 'author', 'publishGuard.ts'),
  join(src, 'ingest', 'noteWords.ts'),
  join(src, 'ui', 'WriteWay.tsx'),
  ...readdirSync(join(src, 'ui', 'write'))
    .filter((name) => /\.tsx$/.test(name))
    .map((name) => join(src, 'ui', 'write', name)),
];

/** The source without its comments. */
const uncommented = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1 ');

/** The texts of a source file that a person may read: quoted texts that read as words, and the text between tags. */
export function sentencesOf(source: string): string[] {
  const code = uncommented(source);
  const out: string[] = [];
  // Quoted texts. In a template the ${...} parts are code: they are taken out (a word stands in for each).
  for (const match of code.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) {
    let text = match[1] ?? match[2] ?? match[3] ?? '';
    if (match[3] !== undefined) {
      // Nested templates: the innermost ${...} first, until none is left.
      for (let n = 0; n < 8 && /\$\{[^{}]*\}/.test(text); n++) text = text.replace(/\$\{[^{}]*\}/g, 'X');
    }
    out.push(text.replace(/\\(['"`])/g, '$1'));
  }
  // What a control is called is read by a person too, even when it is one word: label="Kind".
  const named: string[] = [];
  for (const match of code.matchAll(/\b(?:label|title|aria-label|placeholder|tells|hint|why)=(?:"([^"]*)"|\{'((?:[^'\\\n]|\\.)*)'\})/g)) named.push((match[1] ?? match[2] ?? '').trim());
  // The text between tags of a screen: starts with a letter and has a space (so that code between a ">" and a "<" is not taken).
  for (const match of code.matchAll(/>\s*([A-Z][^<>{}=;]*?[a-z.?:!)]\s*)(?=<|\{)/g)) out.push(match[1] ?? '');
  // Words, not code: a space and a word in it, and not a list of class names, a selector or a
  // path (every piece of those is letters joined by signs, with no plain sentence mark).
  const codeLike = (text: string): boolean => {
    const pieces = text.split(' ');
    return pieces.every((piece) => /^[a-z.#[*>][\w./:#[\]=>()'*,-]*$/.test(piece)) && pieces.some((piece) => /[-_./:#[\]=>]/.test(piece.replace(/[.,:]$/, '')));
  };
  // (An apostrophe in the text of a screen can pair up with a quote far away; what is then taken is code, and it shows: braces, arrows, calls.)
  const codeInside = (text: string): boolean => /[{}]|=>|===|\w\(\w*\)|\)\.\w/.test(text);
  return [...out.map((text) => text.replace(/\s+/g, ' ').trim()).filter((text) => / /.test(text) && /[a-z]{3}/.test(text) && !codeLike(text) && !codeInside(text)), ...named.filter((text) => text !== '' && !/ /.test(text))];
}

/** What no sentence may hold, each with its name. `publish` and `BOM` have their two allowed uses taken out first. */
const FORBIDDEN: [RegExp, string][] = [
  [/\bbindings?\b/i, 'binding'],
  [/\binstances?\b/i, 'instance'],
  [/\bkinds?\b/i, 'kind'],
  [/\bintake\b/i, 'intake'],
  [/\bslugs?\b/i, 'slug'],
  [/\brow keys?\b/i, 'row key'],
  [/#\d+(\/|\b)/, 'a part id'],
  [/\b[A-Za-z]+![A-Z]{1,3}\d+\b/, 'a formula place (Sheet!A1)'],
  [/publish/i, 'publish (other than "Not published" and "Nothing has been published")'],
  [/BOM/, 'BOM (not after "parts list")'],
];
const allowed = (text: string): string => text.replace(/Not published/g, ' ').replace(/Nothing has been published/g, ' ').replace(/parts list \(BOM\)/g, 'parts list');

describe('the wording of "Write the steps"', () => {
  const all = FILES.flatMap((file) => sentencesOf(readFileSync(file, 'utf8')).map((text) => ({ file: file.slice(src.length + 1).replace(/\\/g, '/'), text })));

  it('there are sentences to read, from every file', () => {
    expect(all.length).toBeGreaterThan(600);
    for (const file of FILES) expect(all.some((each) => each.file === file.slice(src.length + 1).replace(/\\/g, '/')), `no sentence was found in ${file}`).toBe(true);
    // The reader of sentences finds the ones it must: a plain one, one in a template, one between tags.
    expect(sentencesOf("const a = 'Nothing in the model matches this row.';")).toEqual(['Nothing in the model matches this row.']);
    expect(sentencesOf('const b = `Part number ${pn} is not in the model.`;')).toEqual(['Part number X is not in the model.']);
    expect(sentencesOf('<p>\n  Sub-assemblies too\n</p>')).toEqual(['Sub-assemblies too']);
    expect(sentencesOf("act({ type: 'row-to-step', row: row.key }); const c = 'w-row w-foot'; const d = '.write-panel .step-card'; const e = 'comes ready built';")).toEqual(['comes ready built']);
  });

  it.each(FORBIDDEN)('no sentence holds %s', (pattern, what) => {
    const found = all.filter((each) => pattern.test(allowed(each.text))).map((each) => `${each.file}: ${each.text}`);
    expect(found, `${what} is in`).toEqual([]);
  });

  it('the check itself catches each of them', () => {
    const bad = ['The binding has no name.', 'Two instances are left.', 'Choose the kind of part.', 'The intake has 3 notes.', 'Its slug is taken.', 'The row key is r:1.', 'See standin-4u#0/screw-00#0.', 'It stood at Steps!E9.', 'Ready to publish.', 'A BOM gives parts only.'];
    bad.forEach((text, index) => expect(FORBIDDEN[index]?.[0].test(allowed(text)), text).toBe(true));
    for (const fine of ['Draft. Only in this browser. Not published.', 'This file is the guide. Nothing has been published.', 'A step spreadsheet, a parts list (BOM) or a Word procedure', 'What kind of thing is unkind?'.replace('kind of thing', 'sort of thing').replace('unkind', 'unkindly')]) {
      expect(FORBIDDEN.filter(([pattern]) => pattern.test(allowed(fine))).map(([, what]) => what), fine).toEqual([]);
    }
  });
});

describe('what is marked in the picture, in words', () => {
  it('says how many, what they are and where the first is', () => {
    expect(words.marked(16, 'Memory module', 'Rear left, at the top', RINGS_MOST)).toBe('16 parts marked: Memory module. The first: rear left, at the top.');
    expect(words.marked(1, 'Mainboard', 'Centre, at the bottom', RINGS_MOST)).toBe('1 part marked: Mainboard. Where it is: centre, at the bottom.');
    expect(words.marked(3, null, null, RINGS_MOST)).toBe('3 parts marked.');
  });

  it('says that only the first carry a mark when there are more parts than marks (a mark is a ring or a pin, so it is not called a ring)', () => {
    expect(RINGS_MOST).toBe(24);
    expect(words.marked(42, 'Screw M3 x 4 mm', 'Front left, at the top', RINGS_MOST)).toBe('42 parts marked: Screw M3 x 4 mm. Marks are on the first 24.');
    expect(words.marked(24, 'GPU module', 'Rear left, at mid height', RINGS_MOST)).toBe('24 parts marked: GPU module. The first: rear left, at mid height.');
    expect(words.marked(25, null, 'Rear left, at mid height', RINGS_MOST)).toBe('25 parts marked. Marks are on the first 24.');
    // The part on show is one of the later ones: it has a mark all the same, and the sentence says so.
    expect(words.marked(42, 'Screw M3 x 4 mm', 'Front left, at the top', RINGS_MOST, false, { shownBeyond: true })).toBe('42 parts marked: Screw M3 x 4 mm. Marks are on the first 23 and on the part on show.');
  });

  it('says how many of the marked parts are behind other parts, and that their marks are the dashed ones', () => {
    expect(words.marked(9, 'Screw M3 x 4 mm', 'Front left, at the bottom', RINGS_MOST, false, { behind: 4 })).toBe('9 parts marked: Screw M3 x 4 mm. The first: front left, at the bottom. 4 are behind other parts (dashed marks).');
    expect(words.marked(9, 'Screw M3 x 4 mm', 'Front left, at the bottom', RINGS_MOST, false, { behind: 1 })).toBe('9 parts marked: Screw M3 x 4 mm. The first: front left, at the bottom. 1 is behind other parts (a dashed mark).');
    expect(words.marked(9, 'Screw M3 x 4 mm', 'Front left, at the bottom', RINGS_MOST, false, { behind: 9 })).toBe('9 parts marked: Screw M3 x 4 mm. The first: front left, at the bottom. All 9 are behind other parts (dashed marks).');
    expect(words.marked(1, 'Fan cable', 'Front, at the bottom', RINGS_MOST, false, { behind: 1 })).toBe('1 part marked: Fan cable. Where it is: front, at the bottom. It is behind other parts (a dashed mark).');
    expect(words.marked(42, 'Screw M3 x 4 mm', null, RINGS_MOST, false, { behind: 10 })).toBe('42 parts marked: Screw M3 x 4 mm. Marks are on the first 24. 10 of those are behind other parts (dashed marks).');
    expect(words.marked(3, null, null, RINGS_MOST, false, { behind: 0 })).toBe('3 parts marked.');
    expect(words.marked(1, 'MAINBOARD-ASSY', 'Centre, at the bottom', RINGS_MOST, true, { behind: 1 })).toBe('1 part marked: MAINBOARD-ASSY, the part this row is asked about. Where it is: centre, at the bottom. It is behind other parts (a dashed mark).');
  });

  it('says "Both" for two that are behind, and when the parts in front are drawn faint', () => {
    expect(words.marked(2, 'Heatsink', 'Centre, at the bottom', RINGS_MOST, false, { behind: 2 })).toBe('2 parts marked: Heatsink. The first: centre, at the bottom. Both are behind other parts (dashed marks).');
    expect(words.marked(2, 'Heatsink', 'Centre, at the bottom', RINGS_MOST, false, { behind: 1 })).toBe('2 parts marked: Heatsink. The first: centre, at the bottom. 1 is behind other parts (a dashed mark).');
    expect(words.marked(9, 'Screw M3 x 4 mm', 'Front left, at the bottom', RINGS_MOST, false, { behind: 5, faint: true })).toBe(
      '9 parts marked: Screw M3 x 4 mm. The first: front left, at the bottom. 5 are behind other parts (dashed marks). The parts in front of them are drawn faint.',
    );
    expect(words.marked(1, 'Fan cable', 'Front, at the bottom', RINGS_MOST, false, { behind: 1, faint: true })).toBe('1 part marked: Fan cable. Where it is: front, at the bottom. It is behind other parts (a dashed mark). The parts in front of it are drawn faint.');
    // Nothing is behind: nothing is said to be faint.
    expect(words.marked(3, null, null, RINGS_MOST, false, { behind: 0, faint: true })).toBe('3 parts marked.');
  });

  it('follows the part on show: which it is and where, in place of where the first is', () => {
    expect(words.along(2, 'left')).toBe('second from the left');
    expect(words.along(1, 'front')).toBe('first from the front');
    expect(words.along(12, 'top')).toBe('twelfth from the top');
    expect(words.along(13, 'left')).toBe('number 13 from the left');
    // (One place, not two: counted along the row when the row runs in one line, else the part of the machine.)
    expect(words.placeOnShow('second from the left', 'Rear left, at mid height')).toBe('second from the left');
    // Of two, the part is the left one or the right one (the front one, the rear one; the top one, the bottom one).
    expect(words.along(1, 'left', 2)).toBe('the left one');
    expect(words.along(2, 'left', 2)).toBe('the right one');
    expect(words.along(1, 'front', 2)).toBe('the front one');
    expect(words.along(2, 'front', 2)).toBe('the rear one');
    expect(words.along(1, 'top', 2)).toBe('the top one');
    expect(words.along(2, 'top', 2)).toBe('the bottom one');
    expect(words.along(2, 'left', 8)).toBe('second from the left');
    expect(words.marked(2, 'Heatsink', 'Centre, at the bottom', RINGS_MOST, false, { shown: { number: 1, place: words.placeOnShow(words.along(1, 'left', 2), 'Centre, at the bottom') } })).toBe('2 parts marked: Heatsink. On show: part 1 of 2, the left one.');
    // The picture agrees (the part is also the first from the left of the picture): the same words.
    expect(words.along(1, 'left', 2, 1)).toBe('the left one');
    // The picture is taken from the rear: the machine's left one is drawn on the right, and the words say both.
    expect(words.along(1, 'left', 2, 2)).toBe('the left one seen from the front (the right one in the picture)');
    expect(words.marked(2, 'Heatsink', 'Centre, at the bottom', RINGS_MOST, false, { shown: { number: 1, place: words.placeOnShow(words.along(1, 'left', 2, 2), 'Centre, at the bottom') } })).toBe(
      '2 parts marked: Heatsink. On show: part 1 of 2, the left one seen from the front (the right one in the picture).',
    );
    expect(words.along(2, 'left', 8, 7)).toBe('second from the left seen from the front (seventh from the left in the picture)');
    // Front and top do not turn round with the camera: those words stand as they are.
    expect(words.along(1, 'front', 2, 2)).toBe('the front one');
    // The dashed marks are counted as they are drawn: pieces that stand close together share one mark, with their count beside it.
    expect(words.marked(16, 'Memory module', 'Rear left', RINGS_MOST, false, { behind: 8, behindMarks: 1 })).toBe('16 parts marked: Memory module. The first: rear left. 8 are behind other parts (one dashed mark, with ×8 beside it).');
    expect(words.marked(16, 'Memory module', 'Rear left', RINGS_MOST, false, { behind: 16, behindMarks: 2 })).toBe('16 parts marked: Memory module. The first: rear left. All 16 are behind other parts (2 dashed marks, with counts beside them).');
    expect(words.marked(16, 'Memory module', 'Rear left', RINGS_MOST, false, { behind: 8, behindMarks: 8 })).toBe('16 parts marked: Memory module. The first: rear left. 8 are behind other parts (dashed marks).');
    expect(words.marked(16, 'Memory module', 'Rear left', RINGS_MOST, false, { behind: 8, behindMarks: null })).toBe('16 parts marked: Memory module. The first: rear left. 8 are behind other parts (dashed marks).');
    expect(words.marked(2, 'Heatsink', 'Centre', RINGS_MOST, false, { behind: 2, behindMarks: 1 })).toBe('2 parts marked: Heatsink. The first: centre. Both are behind other parts (one dashed mark, with ×2 beside it).');
    // The tag of a card says what it counts.
    expect(words.card.needsHere(1)).toBe('Needs you on this card: 1');
    expect(words.placeOnShow(null, 'Rear left, at mid height')).toBe('Rear left, at mid height');
    expect(words.placeOnShow(null, null)).toBe(null);
    expect(words.marked(8, 'GPU module', 'Rear left, at mid height', RINGS_MOST, false, { shown: { number: 2, place: 'second from the left, rear left, at mid height' } })).toBe('8 parts marked: GPU module. On show: part 2, second from the left, rear left, at mid height.');
    expect(words.marked(8, 'GPU module', 'Rear left, at mid height', RINGS_MOST, false, { shown: { number: 2, place: null }, behind: 1 })).toBe('8 parts marked: GPU module. On show: part 2. 1 is behind other parts (a dashed mark).');
    expect(words.marked(42, 'Screw M3 x 4 mm', null, RINGS_MOST, false, { shownBeyond: true, shown: { number: 30, place: 'Front left, at the top' } })).toBe('42 parts marked: Screw M3 x 4 mm. Marks are on the first 23 and on the part on show. On show: part 30, front left, at the top.');
    // One part alone has no part on show.
    expect(words.marked(1, 'Mainboard', 'Centre, at the bottom', RINGS_MOST, false, { shown: { number: 1, place: 'Centre' } })).toBe('1 part marked: Mainboard. Where it is: centre, at the bottom.');
  });

  it('says where the part on show is, and that its mark is the heavier one with its number', () => {
    expect(words.showing('GPU module', 2, 8, false, 'Rear left, at mid height')).toBe('Showing part 2 of 8: GPU module. Where it is: rear left, at mid height. Its mark is the heavier one, with the number 2.');
    expect(words.showing('GPU module', 2, 8, false)).toBe('Showing part 2 of 8: GPU module.');
    expect(words.showing('Mainboard', 1, 1, false, 'Centre, at the bottom')).toBe('Showing Mainboard.');
  });

  it('a tie between two parts of one name says what tells them apart', () => {
    expect(words.rowUnsureTie('Bracket', { cad: 'BRACKET', count: 2, apart: words.apartByPlace('Rear left, at the bottom', 2) }, { cad: 'BRACKET', count: 1, apart: words.apartByPlace('Rear right, at the bottom', 1) })).toBe(
      '"Bracket" could be BRACKET (2 in the model, the first: rear left, at the bottom) or BRACKET (1 in the model, rear right, at the bottom). Choose one.',
    );
    expect(words.rowUnsureTie('Bracket', { cad: 'BRACKET', count: 2, apart: words.apartByNumber('BRK-01') }, { cad: 'BRACKET', count: 1, apart: words.apartByNumber('BRK-02') })).toBe('"Bracket" could be BRACKET (2 in the model, part number BRK-01) or BRACKET (1 in the model, part number BRK-02). Choose one.');
    // Two names: the names tell them apart, and nothing is added.
    expect(words.rowUnsureTie('drives', { cad: 'NVME-DRIVE', count: 8 }, { cad: 'DRIVE-CAGE', count: 1 })).toBe('"drives" could be NVME-DRIVE (8 in the model) or DRIVE-CAGE (1 in the model). Choose one.');
  });

  it('a line of a list does not say its subject twice, and a step with no instruction is named by its first row', () => {
    const L = words.list;
    expect(L.row('Arrives fitted', 'Case', 'Nothing in the model matches "Case".')).toBe('Arrives fitted – Case: Nothing in the model matches this name.');
    expect(L.row('Step 2', 'Mainboard post', '"Mainboard post" looks like MAINBOARD-ASSY (75 in 100). Is that right?')).toBe('Step 2 – Mainboard post: This name looks like MAINBOARD-ASSY (75 in 100). Is that right?');
    expect(L.row('Step 4', 'Processor', 'The part number SNK-P0088AP4 belongs to the heatsinks in the model, but the name "Processor" fits PK8071305072902_CPU.')).toBe('Step 4 – Processor: The part number SNK-P0088AP4 belongs to the heatsinks in the model, but this name fits PK8071305072902_CPU.');
    // A sentence in which the quoted name is not the thing matched is left as it is.
    expect(L.row('Step 9', 'Fan cable', '"Fan cable" is a cable, so the side it comes in from is not used: a cable is drawn, never moved.')).toBe('Step 9 – Fan cable: "Fan cable" is a cable, so the side it comes in from is not used: a cable is drawn, never moved.');
    expect(L.row('Step 2', 'Screw', 'This row needs 6 of the 42 in the model. Choose which.')).toBe('Step 2 – Screw: This row needs 6 of the 42 in the model. Choose which.');
    expect(L.row('In no step', '', 'Nothing in the model matches this row.')).toBe('In no step – a row with no name: Nothing in the model matches this row.');
    expect(L.stepNoInstruction(1, 'Mainboard')).toBe('Step 1 – Mainboard: no instruction yet');
    expect(L.stepNoInstruction(1)).toBe('Step 1 – no instruction yet');
    expect(L.stepUntitled('Mainboard', true)).toBe('Mainboard (no instruction yet)');
    expect(L.stepUntitled('', true)).toBe('No instruction yet');
    expect(L.stepUntitled('', false)).toBe('no instruction yet');
    expect(words.card.needs(2)).toBe('Needs you: 2');
  });

  it('says what a click in the picture did', () => {
    expect(words.picked('SNK-P0088AP4_HEATSINK', 2)).toBe('Picked: SNK-P0088AP4_HEATSINK, 2 in the model.');
    expect(words.pickAdded('screw-17', 8, 9)).toBe('Added: screw-17. 8 of 9 chosen.');
    expect(words.pickTaken('screw-17', 7, null)).toBe('Taken away: screw-17. 7 chosen.');
    expect(words.usedByStep(5, 'Memory module')).toBe('Used by step 5: Memory module');
    expect(words.notInFile()).toBe('Not in your file');
  });
});
