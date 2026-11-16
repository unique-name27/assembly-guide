// What the picture marks for a row and for a card, on the stand-in and its messy step spreadsheet:
// parts are counted by the row's pieces (what the author's file counts), never by the model parts
// inside a ready-built piece; a row with no part yet marks the part its first answer names.
import { describe, expect, it } from 'vitest';
import type { DraftFile } from './draft';
import { askedPart, marksOfCard, marksOfRow, NO_MARKS, piecesOfKind } from './marks';
import { openQuestions, type Question } from './questions';
import { reduceDraft } from './reduce';
import { draftOfFixture, standinModel } from './testkit';
import { viewOf } from './view';
import { words } from './words';

const { parts, kinds } = standinModel();

const draftOf = async (name: string): Promise<DraftFile> => (await draftOfFixture(name)).draft;
const look = (draft: DraftFile) => {
  const view = viewOf(draft, parts, kinds);
  const open = openQuestions(draft, parts, kinds);
  const questionOf = (key: string): Question | null => open.find((question) => question.row === key) ?? null;
  return { view, open, questionOf, marks: (key: string) => marksOfRow(view, view.rows.get(key) ?? never(key), questionOf(key)) };
};
const never = (key: string): never => {
  throw new Error(`no row ${key}`);
};

describe('a row is counted and ringed by its pieces', () => {
  it('8 x GPU module is 8 pieces of several model parts each; 1 x Mainboard is 1', async () => {
    const draft = await draftOf('steps-clean.csv');
    const { view, marks } = look(draft);
    const gpu = draft.rows.find((row) => row.name === 'GPU module') ?? never('GPU module');
    const board = draft.rows.find((row) => row.name === 'Mainboard') ?? never('Mainboard');
    const ofGpu = marks(gpu.key);
    expect(ofGpu.pieces.length).toBe(8);
    expect(ofGpu.asked).toBe(false);
    expect(ofGpu.what).toBe('GPU module');
    // Every part of the model inside the eight modules is tinted; the pieces hold exactly those parts, each once.
    expect(ofGpu.ids.length).toBe(view.partsOf(gpu).length);
    expect(ofGpu.ids.length).toBeGreaterThan(8);
    expect([...ofGpu.pieces.flat()].sort()).toEqual([...ofGpu.ids].sort());
    expect(new Set(ofGpu.ids).size).toBe(ofGpu.ids.length);
    for (const piece of ofGpu.pieces) expect(piece.length).toBe(ofGpu.ids.length / 8);
    const ofBoard = marks(board.key);
    expect(ofBoard.pieces.length).toBe(1);
    expect(ofBoard.ids.length).toBe(view.partsOf(board).length);
    expect(ofBoard.ids.length).toBeGreaterThan(1);
  });

  it('a card counts the pieces of all its rows, and one row with parts gives its own name', async () => {
    const draft = await draftOf('steps-clean.csv');
    const { view } = look(draft);
    const pieces = (keys: readonly string[]): number => keys.reduce((sum, key) => sum + (view.rows.get(key)?.use?.as === 'parts' ? (view.rows.get(key)?.use as { pieces: unknown[] }).pieces.length : 0), 0);
    const fitted = marksOfCard(view, draft.fitted, words.markedCard);
    expect(fitted.pieces.length).toBe(pieces(draft.fitted));
    expect(fitted.what).toBe('the parts of this card');
    expect(fitted.ids.length).toBe(draft.fitted.reduce((sum, key) => sum + view.partsOf(view.rows.get(key) ?? never(key)).length, 0));
    const single = draft.steps.find((step) => step.rows.filter((key) => view.partsOf(view.rows.get(key) ?? never(key)).length > 0).length === 1) ?? never('a step with one row of parts');
    const only = single.rows.map((key) => view.rows.get(key) ?? never(key)).find((row) => view.partsOf(row).length > 0) ?? never('its row');
    const marks = marksOfCard(view, single.rows, words.markedCard);
    expect(marks.what).toBe(only.name);
    expect(marks.numbered).toBe(only.numbered);
    expect(marksOfCard(view, [], words.markedCard)).toBe(NO_MARKS);
  });
});

describe('a row with no part yet marks the part it is asked about', () => {
  it('"Yes, it is ..." names the part that is marked, and the marks say they are asked about', async () => {
    const draft = await draftOf('steps-messy.xlsx');
    const { view, open, marks } = look(draft);
    const unsure = open.filter((question) => question.row !== undefined && question.answers[0]?.label.startsWith('Yes, it is '));
    expect(unsure.length).toBeGreaterThan(0);
    for (const question of unsure) {
      const row = view.rows.get(question.row ?? '') ?? never(question.row ?? '');
      expect(row.use).toBeNull();
      const cad = (question.answers[0]?.label ?? '').slice('Yes, it is '.length);
      const got = marks(row.key);
      expect(got.asked, row.name).toBe(true);
      expect(got.what, row.name).toBe(cad);
      const kindId = askedPart(view, row, question) ?? never('asked part');
      expect(view.index.byId.get(kindId)?.cad).toBe(cad);
      expect(got.pieces).toEqual(piecesOfKind(view, kindId)?.pieces);
      // Pressing the answer binds the row to that very part.
      const action = question.answers[0]?.action ?? never('action');
      const after = reduceDraft(draft, action, { parts, kinds }).draft;
      const use = after.rows.find((each) => each.key === row.key)?.use;
      expect(use?.as === 'parts' ? use.kind : null).toBe(kindId);
    }
  });

  it('a question whose first answers name no part marks the part that a later answer would take, or the one its sentence names', async () => {
    const draft = await draftOf('steps-messy.xlsx');
    const { view, open, marks } = look(draft);
    // "The part number SNK-P0088AP4 belongs to the heatsinks in the model, but the name "Processor" fits ..._CPU.": the first answer takes the part the name fits.
    const disagree = open.find((question) => question.code === 'ROW_PN_NAME_DISAGREE') ?? never('ROW_PN_NAME_DISAGREE');
    const first = disagree.answers[0]?.action;
    expect(first?.type).toBe('bind');
    expect(askedPart(view, view.rows.get(disagree.row ?? '') ?? never('row'), disagree)).toBe(first?.type === 'bind' ? first.kind : '');
    expect(marks(disagree.row ?? '').asked).toBe(true);
    // A typing slip in a part number: the first answer takes the model's part.
    const near = open.find((question) => question.code === 'ROW_PN_NEAR') ?? never('ROW_PN_NEAR');
    const nearAction = near.answers[0]?.action;
    expect(askedPart(view, view.rows.get(near.row ?? '') ?? never('row'), near)).toBe(nearAction?.type === 'bind' ? nearAction.kind : '');
    // Nothing matches: nothing is marked.
    const none = open.find((question) => question.code === 'ROW_NO_MATCH') ?? never('ROW_NO_MATCH');
    expect(marks(none.row ?? '')).toBe(NO_MARKS);
  });

  it('a row matched to a part of which too many are in the model marks all of them until some are chosen', async () => {
    const draft = await draftOf('steps-messy.xlsx');
    const { view, open, marks } = look(draft);
    const which = open.find((question) => question.code === 'ROW_WHICH') ?? never('ROW_WHICH');
    const row = view.rows.get(which.row ?? '') ?? never('row');
    expect(row.use?.as === 'parts' ? row.use.pieces.length : -1).toBe(0);
    const got = marks(row.key);
    const kind = view.index.byId.get(row.use?.as === 'parts' ? row.use.kind : '') ?? never('kind');
    expect(got.asked).toBe(true);
    expect(got.pieces.length).toBe(kind.pieces.length);
    expect(got.what).toBe(kind.cad);
    // An offer ("these 9 hold down the mainboard") marks what is offered, as the row's own.
    const offer = open.find((question) => question.code === 'ROW_WHICH_OFFER' || question.code === 'ROW_QTY_DIFFERS');
    if (offer?.row !== undefined) {
      const offered = view.rows.get(offer.row) ?? never('row');
      if (offered.use?.as === 'parts' && offered.use.pieces.length > 0) {
        expect(marks(offered.key).asked).toBe(false);
        expect(marks(offered.key).pieces.length).toBe(offered.use.pieces.length);
      }
    }
  });
});

describe('the sentence under the card', () => {
  it('says that the marked part is the one the row is asked about', () => {
    expect(words.marked(1, 'MAINBOARD-ASSY', null, 24, true)).toBe('1 part marked: MAINBOARD-ASSY, the part this row is asked about.');
    expect(words.marked(1, 'MAINBOARD-ASSY', 'Centre, at the bottom', 24, true)).toBe('1 part marked: MAINBOARD-ASSY, the part this row is asked about. Where it is: centre, at the bottom.');
    expect(words.marked(42, 'MS-0304-ZN_SCREW-M3X4', 'Front left, at the top', 24, true)).toBe('42 parts marked: MS-0304-ZN_SCREW-M3X4, the parts this row is asked about. Marks are on the first 24.');
    expect(words.marked(2, null, null, 24, true)).toBe('2 parts marked: the parts this row is asked about.');
    // Counted by pieces: eight modules are eight parts to the author.
    expect(words.marked(8, 'GPU module', 'Rear left, at mid height', 24)).toBe('8 parts marked: GPU module. The first: rear left, at mid height.');
  });

  it('says what "Show in the picture" shows', () => {
    expect(words.showing('GPU module', 1, 8, false)).toBe('Showing part 1 of 8: GPU module.');
    expect(words.showing('Mainboard', 1, 1, false)).toBe('Showing Mainboard.');
    expect(words.showing('MAINBOARD-ASSY', 1, 1, true)).toBe('Showing MAINBOARD-ASSY, the part this row is asked about.');
    expect(words.showing('RAIL-BRACKET', 1, 2, true)).toBe('Showing RAIL-BRACKET: the 2 parts this row is asked about.');
    expect(words.showing('', 1, 1, false)).toBe('Showing this part.');
  });
});
