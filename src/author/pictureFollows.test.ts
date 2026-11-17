// The picture follows the keyboard in "Write the steps", on a fake engine that marks whole sets
// and records every call: arriving on a card marks its rows' parts and moves the camera once; the
// keyboard on a row marks that row's parts and moves nothing; a row with no part yet marks the
// part its first answer names and says so, and "Show in the picture" frames it; parts are counted,
// stepped through and ringed by pieces; a card with nothing to mark goes back to the whole model.
import { resolve } from 'node:path';
import { signal } from '@preact/signals';
import { describe, expect, it } from 'vitest';
import { compileGuide } from '../guide/compile';
import type { GuidePlan } from '../guide/compile';
import type { KeyValue } from '../player/stores';
import { createWriter, rowsOfCard } from './controller';
import { draftShelf, memoryKv } from './shelf';
import { bytesOf, fixturesDir, handwritten, readers, SEED, standinModel } from './testkit';

const { parts } = standinModel();

function memory(): KeyValue {
  const held = new Map<string, string>();
  return { getItem: (key) => held.get(key) ?? null, setItem: (key, value) => void held.set(key, value), removeItem: (key) => void held.delete(key) };
}

/** A writer on an engine that marks and frames whole sets, as the real one does. */
function rig() {
  let selected: string | null = null;
  let amount = 0;
  let marked: string[] = [];
  let rings: string[][] = [];
  const calls: string[] = [];
  const framed: string[][] = [];
  /** How many pieces the camera was told of each time it was sent somewhere (null: none were named). */
  const framedPieces: (number | null)[] = [];
  /** Which piece the camera was told is the one on show each time (counted from 0; null: none). */
  const framedFocus: (number | null)[] = [];
  /** Whether the camera was told it may draw the parts in front of hidden pieces faint, each time. */
  const framedFaint: boolean[] = [];
  /** Who is told where the marks are and which are behind another part (the picture listens). */
  let spotsHeard: ((spots: readonly { id: string; behind: boolean; faint?: boolean }[]) => void) | null = null;
  const state = signal<{ mode: 'look' | 'build'; showing: number }>({ mode: 'look', showing: 0 });
  const plan = signal<GuidePlan | null>(compileGuide(handwritten(), parts, []));
  const writer = createWriter({
    engine: {
      selectPart: (id) => {
        selected = id;
        calls.push(`select ${id ?? 'nothing'}`);
      },
      selected: () => selected,
      markParts: (ids: readonly string[] | null, pieces?: readonly (readonly string[])[]) => {
        marked = [...(ids ?? [])];
        rings = pieces ? pieces.map((piece) => [...piece]) : marked.map((id) => [id]);
        calls.push(`mark ${marked.length}`);
      },
      marked: () => [...marked],
      frameParts: (ids: readonly string[], pieces?: readonly (readonly string[])[], focus?: number, faint?: boolean) => {
        framed.push([...ids]);
        framedPieces.push(pieces ? pieces.length : null);
        framedFocus.push(focus ?? null);
        framedFaint.push(faint !== false);
        calls.push(`frame ${ids.length}`);
      },
      frameAll: () => void calls.push('frame all'),
      on: (_type: 'markSpots', listener: (spots: readonly { id: string; behind: boolean; faint?: boolean }[]) => void) => {
        spotsHeard = listener;
        return () => undefined;
      },
      explodeTo: (to) => {
        amount = to;
      },
      explodeState: () => ({ amount }),
    },
    session: { reload: () => Promise.resolve() },
    player: { start: () => undefined, leave: () => undefined, state, plan },
    shelf: draftShelf(memoryKv()),
    parts: () => parts,
    readers: () => Promise.resolve({ readers, missing: [], workbook: null }),
    save: () => true,
    tab: memory(),
    now: () => SEED.now,
  });
  /** The calls since the last time this was asked. */
  const since = (): string[] => calls.splice(0, calls.length);
  /** As the engine does after it has looked: the pieces that carry a mark, and which of them (by the id of their first part) are behind another part. */
  const tellBehind = (behind: readonly string[]): void => spotsHeard?.(rings.slice(0, 24).map((ring) => ({ id: ring[0] ?? '', behind: behind.includes(ring[0] ?? '') })));
  /** The same, with the parts in front of those pieces drawn faint. */
  const tellFaint = (behind: readonly string[]): void => spotsHeard?.(rings.slice(0, 24).map((ring) => ({ id: ring[0] ?? '', behind: behind.includes(ring[0] ?? ''), faint: behind.includes(ring[0] ?? '') })));
  return { writer, since, framed, framedPieces, framedFocus, framedFaint, marked: () => [...marked], rings: () => rings.map((ring) => [...ring]), tellBehind, tellFaint };
}

async function opened(name: string) {
  const made = rig();
  await made.writer.setRoute(true);
  expect(await made.writer.takeFile(bytesOf(resolve(fixturesDir, name)), name)).toBe(true);
  expect(made.writer.continueFound()).toBe(true);
  await made.writer.hook.settled();
  return made;
}

/** What the page tells the controller when the keyboard lands somewhere (see MarkRings). The method is new: a controller without it is told nothing. */
const keyboardOn = (writer: ReturnType<typeof rig>['writer'], row: string | null): void => (writer as unknown as { keyboardOn?: (row: string | null) => void }).keyboardOn?.(row);
const sorted = (ids: readonly string[]): string[] => [...ids].sort();

describe('a row is counted, stepped through and ringed by its pieces', () => {
  it('8 x GPU module: "Part 1 of 8", 8 parts marked, 8 rings; every part of the model inside them is tinted', async () => {
    const { writer, marked, rings, since, framed, framedFocus, tellBehind, tellFaint } = await opened('steps-clean.csv');
    const draft = writer.draft.peek();
    const view = writer.view();
    if (!draft || !view) throw new Error('no draft');
    const gpu = draft.rows.find((row) => row.name === 'GPU module');
    if (!gpu) throw new Error('no GPU module row');
    const inModel = view.partsOf(gpu).length;
    expect(inModel).toBeGreaterThan(8);
    writer.go(draft.steps.findIndex((step) => step.rows.includes(gpu.key)) + 1);
    since();
    // (The part on show is said with where it is, and that its mark is the heavier one with its number.)
    const said = (n: number) => new RegExp(`^Showing part ${n} of 8: GPU module\\. Where it is: [a-z][^.]+\\. Its mark is the heavier one, with the number ${n}\\.$`);
    expect(writer.showRow(gpu.key, 0)).toMatch(said(1));
    expect(writer.picture.shown.peek()).toEqual({ id: rings()[0]?.[0], number: 1 });
    // (The line under the card says which part is on show, and where it is: not where the first is.)
    expect(writer.picture.words.peek()).toBe('8 parts marked: GPU module. On show: part 1, first from the left.');
    expect(marked().length).toBe(inModel);
    expect(rings().length).toBe(8);
    expect(sorted(rings().flat())).toEqual(sorted(marked()));
    expect(writer.shown.peek()).toEqual({ row: gpu.key, at: 0 });
    // "Show in the picture" brings the whole row into view, once.
    expect(since().filter((call) => call.startsWith('frame'))).toEqual([`frame ${inModel}`]);
    expect(framedFocus.at(-1)).toBe(null);
    // "Next part" puts the second module on show, and round again after the eighth. The camera is told the whole
    // row and which piece is on show: it keeps the side and the distance of the row while that piece is in sight.
    expect(writer.showRow(gpu.key, 1, true)).toMatch(said(2));
    expect(sorted(framed.at(-1) ?? [])).toEqual(sorted(marked()));
    expect(framedFocus.at(-1)).toBe(1);
    expect(writer.picture.shown.peek()).toEqual({ id: rings()[1]?.[0], number: 2 });
    // The line under the card follows the piece on show: which it is, and where (counted along the row, the eight stand side by side).
    expect(writer.picture.words.peek()).toBe('8 parts marked: GPU module. On show: part 2, second from the left.');
    // (What is said aloud says the same place.)
    expect(writer.hook.said().at(-1)).toMatch(/Where it is: second from the left\. /);
    // "Previous part" from the second puts the first on show.
    expect(writer.showRow(gpu.key, 0, true)).toMatch(said(1));
    expect(framedFocus.at(-1)).toBe(0);
    expect(writer.picture.words.peek()).toBe('8 parts marked: GPU module. On show: part 1, first from the left.');
    expect(writer.shown.peek()).toEqual({ row: gpu.key, at: 0 });
    expect(writer.showRow(gpu.key, 8, true)).toMatch(said(1));
    expect(writer.showRow(gpu.key, -1, true)).toMatch(said(8));
    expect(framedFocus.at(-1)).toBe(7);
    expect(writer.picture.words.peek()).toMatch(/On show: part 8, eighth from the left\.$/);
    // Pieces that are behind other parts are counted in the same line, and it says when the parts in front of them are drawn faint.
    tellBehind([rings()[2]?.[0] ?? '', rings()[3]?.[0] ?? '']);
    expect(writer.picture.words.peek()).toMatch(/On show: part 8, eighth from the left\. 2 are behind other parts \(dashed marks\)\.$/);
    // Where the page draws those two as ONE mark with their count, the line says so; and again as two when it draws two.
    writer.picture.drawn(1);
    expect(writer.picture.words.peek()).toMatch(/On show: part 8, eighth from the left\. 2 are behind other parts \(one dashed mark, with ×2 beside it\)\.$/);
    writer.picture.drawn(2);
    expect(writer.picture.words.peek()).toMatch(/2 are behind other parts \(dashed marks\)\.$/);
    expect(writer.picture.faint()).toBe(false);
    tellFaint([rings()[2]?.[0] ?? '', rings()[3]?.[0] ?? '']);
    expect(writer.picture.words.peek()).toMatch(/2 are behind other parts \(dashed marks\)\. The parts in front of them are drawn faint\.$/);
    expect(writer.picture.faint()).toBe(true);
    tellBehind([]);
    expect(writer.picture.faint()).toBe(false);
    // The keyboard moving inside the row keeps the mark of the part on show.
    writer.keyboardOn(gpu.key);
    expect(writer.picture.shown.peek()).toEqual({ id: rings()[7]?.[0], number: 8 });
    // On the card's title nothing is on show any more.
    writer.keyboardOn(null);
    expect(writer.picture.shown.peek()).toBeNull();
    expect(marked().length).toBe(inModel);
  });

  it('1 x Mainboard is 1 part marked, with one ring round all of it', async () => {
    const { writer, marked, rings } = await opened('steps-clean.csv');
    const draft = writer.draft.peek();
    const view = writer.view();
    if (!draft || !view) throw new Error('no draft');
    const board = draft.rows.find((row) => row.name === 'Mainboard');
    if (!board) throw new Error('no Mainboard row');
    expect(view.partsOf(board).length).toBeGreaterThan(1);
    writer.go(draft.fitted.includes(board.key) ? 0 : draft.steps.findIndex((step) => step.rows.includes(board.key)) + 1);
    expect(writer.showRow(board.key, 0)).toBe('Showing Mainboard.');
    expect(writer.picture.words.peek()).toMatch(/^1 part marked: Mainboard\. Where it is: /);
    expect(rings().length).toBe(1);
    expect(marked().length).toBe(view.partsOf(board).length);
  });

  it('a card says how many pieces its rows hold, not how many parts of the model', async () => {
    const { writer, marked, rings } = await opened('steps-clean.csv');
    const draft = writer.draft.peek();
    const view = writer.view();
    if (!draft || !view) throw new Error('no draft');
    for (let card = 0; card <= draft.steps.length; card++) {
      writer.go(card);
      const rows = rowsOfCard(draft, card).map((key) => view.rows.get(key));
      const pieces = rows.reduce((sum, row) => sum + (row?.use?.as === 'parts' ? row.use.pieces.length : 0), 0);
      const inModel = rows.reduce((sum, row) => sum + (row ? view.partsOf(row).length : 0), 0);
      expect(marked().length, `card ${card}`).toBe(inModel);
      expect(rings().length, `card ${card}`).toBe(pieces);
      if (pieces === 0) expect(writer.picture.words.peek()).toBe('');
      else expect(writer.picture.words.peek(), `card ${card}`).toMatch(new RegExp(`^${pieces} parts? marked`));
    }
  });
});

describe('the picture follows the keyboard', () => {
  it('"Next thing that needs you" on a "Check this" row marks the part its "Yes, it is ..." button names, and says so', async () => {
    const { writer, marked, rings, since } = await opened('steps-messy.xlsx');
    const view = writer.view();
    if (!view) throw new Error('no draft');
    const question = writer.questions.peek().find((each) => each.row !== undefined && (each.answers[0]?.label ?? '').startsWith('Yes, it is ') && view.rows.get(each.row)?.use === null);
    if (!question?.row) throw new Error('no row that asks "Yes, it is ..."');
    const cad = (question.answers[0]?.label ?? '').slice('Yes, it is '.length);
    const kind = view.kinds.find((each) => each.cad === cad);
    if (!kind) throw new Error(`no part called ${cad}`);
    const candidate = sorted(kind.partsOf.flat().map((part) => parts.parts[part]?.id ?? ''));
    // T until the keyboard would land on that row.
    let target = writer.needs();
    for (let n = 0; n < 60 && writer.questions.peek().find((each) => each.message === writer.hook.said().at(-1)) !== question; n++) target = writer.needs();
    expect(writer.hook.said().at(-1)).toBe(question.message);
    expect(target?.focusId).toMatch(/^row-\d+-title$/);
    since();
    keyboardOn(writer, question.row);
    // Marks only: the camera did not move for the keyboard.
    expect(since().filter((call) => call.startsWith('frame'))).toEqual([]);
    expect(sorted(marked())).toEqual(candidate);
    expect(rings().length).toBe(kind.pieces.length);
    const pieces = kind.pieces.length;
    expect(writer.picture.words.peek().startsWith(`${pieces} ${pieces === 1 ? 'part' : 'parts'} marked: ${cad}, the ${pieces === 1 ? 'part' : 'parts'} this row is asked about.`), writer.picture.words.peek()).toBe(true);
    // "Show in the picture" is there for such a row, and brings the part into view.
    expect(writer.showRow(question.row, 0)).toBe(pieces === 1 ? `Showing ${cad}, the part this row is asked about.` : `Showing ${cad}: the ${pieces} parts this row is asked about.`);
    expect(since().filter((call) => call.startsWith('frame'))).toEqual([`frame ${candidate.length}`]);
    expect(sorted(marked())).toEqual(candidate);
    // Answered: what is marked is worked out again by the call that changed the draft. The row's own
    // parts once it has some; while "which ones" is still open, the part it is now matched to.
    const action = question.answers[0]?.action;
    if (!action) throw new Error('no action');
    writer.act(action);
    const use = writer.draft.peek()?.rows.find((row) => row.key === question.row)?.use;
    expect(use?.as).toBe('parts');
    expect(writer.hook.marks().row).toBe(question.row);
    expect(sorted(marked()).every((id) => candidate.includes(id))).toBe(true);
    expect(writer.picture.words.peek().includes('asked about')).toBe(use?.as === 'parts' && use.pieces.length === 0);
  });

  it('the keyboard on a row marks that row; on the card title, the whole card again; nothing moves the camera', async () => {
    const { writer, marked, since } = await opened('steps-clean.csv');
    const draft = writer.draft.peek();
    const view = writer.view();
    if (!draft || !view) throw new Error('no draft');
    const at = draft.steps.findIndex((step) => step.rows.filter((key) => view.partsOf(view.rows.get(key) ?? draft.rows[0]!).length > 0).length >= 2) + 1;
    expect(at).toBeGreaterThan(0);
    writer.go(at);
    const keys = rowsOfCard(draft, at).filter((key) => view.partsOf(view.rows.get(key) ?? draft.rows[0]!).length > 0);
    const idsOf = (key: string): string[] => sorted(view.partsOf(view.rows.get(key) ?? draft.rows[0]!).map((part) => parts.parts[part]?.id ?? ''));
    const whole = sorted(keys.flatMap(idsOf));
    expect(sorted(marked())).toEqual(whole);
    since();
    for (const key of keys) {
      keyboardOn(writer, key);
      expect(sorted(marked()), key).toEqual(idsOf(key));
      expect(writer.hook.marks().row).toBe(key);
    }
    keyboardOn(writer, null);
    expect(sorted(marked())).toEqual(whole);
    expect(writer.picture.words.peek()).toContain('the parts of this card');
    expect(since().filter((call) => call.startsWith('frame'))).toEqual([]);
  });
});

describe('marked pieces that are behind other parts', () => {
  it('the sentence says how many there are when the engine tells it, and stops when none is', async () => {
    const { writer, rings, tellBehind } = await opened('steps-clean.csv');
    const draft = writer.draft.peek();
    if (!draft) throw new Error('no draft');
    const gpu = draft.rows.find((row) => row.name === 'GPU module');
    if (!gpu) throw new Error('no GPU module row');
    writer.go(draft.steps.findIndex((step) => step.rows.includes(gpu.key)) + 1);
    keyboardOn(writer, gpu.key);
    const plain = writer.picture.words.peek();
    expect(plain).toMatch(/^8 parts marked: GPU module\. The first: [a-z][^.]*\.$/);
    expect(writer.picture.behind()).toBe(0);
    const heads = rings().map((ring) => ring[0] ?? '');
    tellBehind(heads.slice(0, 3));
    expect(writer.picture.words.peek()).toBe(`${plain} 3 are behind other parts (dashed marks).`);
    expect(writer.picture.behind()).toBe(3);
    expect(writer.hook.marks().behind).toBe(3);
    // The same marks again (the keyboard moves inside the row): the count stays, for the engine says nothing new.
    keyboardOn(writer, gpu.key);
    expect(writer.picture.words.peek()).toBe(`${plain} 3 are behind other parts (dashed marks).`);
    tellBehind(heads.slice(0, 1));
    expect(writer.picture.words.peek()).toBe(`${plain} 1 is behind other parts (a dashed mark).`);
    tellBehind(heads);
    expect(writer.picture.words.peek()).toBe(`${plain} All 8 are behind other parts (dashed marks).`);
    tellBehind([]);
    expect(writer.picture.words.peek()).toBe(plain);
    // A piece that is not marked does not count, whatever was said of it before.
    tellBehind(['not-a-part-of-this-row']);
    expect(writer.picture.behind()).toBe(0);
  });

  it('the camera is told the pieces of what it goes to: the whole row for "Show in the picture", and for "Next part" the whole row with the piece on show', async () => {
    const { writer, framedPieces, framedFocus, framedFaint } = await opened('steps-clean.csv');
    const draft = writer.draft.peek();
    if (!draft) throw new Error('no draft');
    const gpu = draft.rows.find((row) => row.name === 'GPU module');
    if (!gpu) throw new Error('no GPU module row');
    const card = draft.steps.findIndex((step) => step.rows.includes(gpu.key)) + 1;
    // Arriving on a card (the parts of all its rows): nothing may be drawn faint for pieces that stay hidden.
    writer.go(card);
    expect(framedFaint.at(-1)).toBe(false);
    // Arriving for a row (the keyboard is about to land on it), and "Show in the picture" on a row: the parts in front of a piece no side shows may be drawn faint.
    writer.go(0);
    writer.goToRow(gpu.key);
    expect(framedPieces.at(-1)).toBe(8);
    expect(framedFaint.at(-1)).toBe(true);
    writer.showRow(gpu.key, 0);
    expect(framedFaint.at(-1)).toBe(true);
    expect(framedPieces.at(-1)).toBe(8);
    writer.showRow(gpu.key, 1, true);
    expect(framedPieces.at(-1)).toBe(8);
    expect(framedFocus.at(-1)).toBe(1);
  });
});

describe('the camera on arriving', () => {
  it('a card with parts is framed once; a card with nothing to mark goes back to the whole model', async () => {
    const { writer, since, marked } = await opened('steps-clean.csv');
    const draft = writer.draft.peek();
    const view = writer.view();
    if (!draft || !view) throw new Error('no draft');
    const whole = draft.steps.length + 1;
    const partsOn = (card: number): number => rowsOfCard(draft, card).reduce((sum, key) => sum + view.partsOf(view.rows.get(key) ?? draft.rows[0]!).length, 0);
    const withParts = [...Array(whole).keys()].find((card) => partsOn(card) > 0);
    if (withParts === undefined) throw new Error('no card with parts');
    since();
    writer.go(withParts);
    expect(since().filter((call) => call.startsWith('frame'))).toEqual([`frame ${partsOn(withParts)}`]);
    // The last card, the whole guide, holds the rows that are in no step: in the clean sheet, none.
    expect(partsOn(whole)).toBe(0);
    writer.go(whole);
    expect(marked()).toEqual([]);
    expect(writer.picture.words.peek()).toBe('');
    expect(since().filter((call) => call.startsWith('frame'))).toEqual(['frame all']);
  });

  // (Fifth round.) A card none of whose rows has a part yet: the keyboard lands on a row that is asked about a part, and the
  // camera goes to that part; then the keyboard goes on to the card itself (its title, or a question of its own, such as a
  // torque that needs a look), and nothing is marked. The camera used to stay on the close-up of a part nobody is asked about.
  it('nothing is marked any more while the camera still stands at parts that were: it goes back to the whole model, once', async () => {
    const { writer, since, marked } = await opened('procedure-clean.docx');
    const draft = writer.draft.peek();
    const view = writer.view();
    if (!draft || !view) throw new Error('no draft');
    const frames = (): string[] => since().filter((call) => call.startsWith('frame'));
    const asked = (key: string): boolean => writer.marksOf(key).asked && writer.marksOf(key).ids.length > 0;
    const step = draft.steps.find((each) => each.rows.length > 0 && each.rows.every((key) => view.partsOf(view.rows.get(key) ?? draft.rows[0]!).length === 0) && each.rows.some(asked));
    const row = step?.rows.find(asked);
    if (!step || row === undefined) throw new Error('no step whose rows have no part yet and one of which is asked about a part');
    since();
    // The keyboard is brought to the row: the camera goes to the part the row is asked about.
    writer.goToRow(row);
    keyboardOn(writer, row);
    expect(frames()).toEqual([`frame ${writer.marksOf(row).ids.length}`]);
    expect(marked().length).toBeGreaterThan(0);
    expect(writer.picture.holding()).toBe(true);
    // The keyboard goes on to the card itself: nothing is marked, and the picture shows the whole model again.
    keyboardOn(writer, null);
    expect(marked()).toEqual([]);
    expect(writer.picture.words.peek()).toBe('');
    expect(frames()).toEqual(['frame all']);
    expect(writer.picture.holding()).toBe(false);
    // Once: the camera is not sent again while it has not been sent to parts since.
    keyboardOn(writer, null);
    expect(frames()).toEqual([]);
    // Back on the row: marks only, as ever; and from there to the card again the camera stays where it is.
    keyboardOn(writer, row);
    expect(marked().length).toBeGreaterThan(0);
    keyboardOn(writer, null);
    expect(frames()).toEqual([]);
    // "Show in the picture" sends the camera to the part again; with nothing marked afterwards it goes back once more.
    writer.showRow(row, 0);
    expect(frames().length).toBe(1);
    keyboardOn(writer, null);
    expect(frames()).toEqual(['frame all']);
  });
});
