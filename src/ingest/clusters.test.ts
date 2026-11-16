// WHICH ones. The tool never decides which parts of many a row means: it groups, it offers with
// its reason, and it settles only where there is no choice to make. Counts here are read off
// parts.json of the stand-in by hand (which screw holds what is its `explode.host`).
import { describe, expect, it } from 'vitest';
import { openQuestions } from '../author/questions';
import { reduceDraft } from '../author/reduce';
import { applyAll, sheetDraft, standinModel, typed } from '../author/testkit';
import { freePieces, viewOf } from '../author/view';
import type { DraftFile } from '../author/draft';
import { groupsOf, nearestFree, offerPieces } from './clusters';

const model = standinModel();
const { parts, kinds } = model;
const screws = kinds.find((kind) => kind.id === 'k:pn|MS-0304-ZN');
if (!screws) throw new Error('no screws');
const P = 'standin-4u#0';
const screw = (n: number): string => `${P}/screw-${String(n).padStart(2, '0')}#0`;
const range = (from: number, to: number): string[] => Array.from({ length: to - from + 1 }, (_, n) => screw(from + n));
const row = (draft: DraftFile, n: number) => {
  const found = draft.rows.find((each) => each.key === typed(n));
  if (!found) throw new Error(`no row ${n}`);
  return found;
};
const offer = (draft: DraftFile, n: number) => offerPieces(row(draft, n), draft, kinds, parts);
const question = (draft: DraftFile, n: number) => openQuestions(draft, parts, kinds).find((each) => each.row === typed(n));

describe('the groups of a kind', () => {
  it('the screws fall into what they hold down, then what they touch', () => {
    const groups = groupsOf(screws, parts);
    expect(groups.map((group) => [group.label, group.why])).toEqual([
      ['16 that hold down TOP-LID', 'holds'],
      ['9 that hold down MBD-X13DEG-QT_MAINBOARD-PCB', 'holds'],
      ['9 that hold down FAN-CAGE', 'holds'],
      ['2 that hold down AIR-DUCT-VANE', 'holds'],
      ['6 that touch DRIVE-CAGE', 'touches'],
    ]);
    // screw-00 to screw-15 hold the lid; 16 to 24 the mainboard; 25 to 30 hold nothing; 31 to 39 the fan cage; the last two the vane.
    const ids = (label: string) => groups.find((group) => group.label === label)?.pieces.map((piece) => screws.pieces[piece]);
    expect(ids('16 that hold down TOP-LID')).toEqual(range(0, 15));
    expect(ids('9 that hold down MBD-X13DEG-QT_MAINBOARD-PCB')).toEqual(range(16, 24));
    expect(ids('6 that touch DRIVE-CAGE')).toEqual(range(25, 30));
    expect(ids('9 that hold down FAN-CAGE')).toEqual(range(31, 39));
    expect(ids('2 that hold down AIR-DUCT-VANE')).toEqual([`${P}/air-duct#0/duct-screw-0#0`, `${P}/air-duct#0/duct-screw-1#0`]);
    // Every piece is in exactly one group.
    expect(groups.flatMap((group) => group.pieces).sort((a, b) => a - b)).toEqual(screws.pieces.map((_, n) => n));
  });

  it('a kind whose parts hold nothing and touch nothing is grouped by where it is', () => {
    const drives = kinds.find((kind) => kind.id === 'k:pn|PWS-3K01A-1R');
    if (!drives) throw new Error('no power supplies');
    const groups = groupsOf(drives, { ...parts, parts: parts.parts.map(({ explode: _explode, ...part }) => part) });
    expect(groups.every((group) => group.why === 'where' && group.host === null)).toBe(true);
    expect(groups.flatMap((group) => group.pieces).sort()).toEqual([0, 1, 2, 3]);
  });
});

describe('free is counted per part', () => {
  it('with the air-duct group taken as one ready-built piece, two of the screws go with it', () => {
    const before = sheetDraft([['fitted', '', '', 'Corner air guide', 1]]);
    expect(freePieces(viewOf(before, parts, kinds), screws, null).length).toBe(screws.pieces.length);
    const after = reduceDraft(before, { type: 'bind-group', row: typed(1), group: `${P}/air-duct#0` }, model).draft;
    expect(freePieces(viewOf(after, parts, kinds), screws, null).length).toBe(screws.pieces.length - 2);
    expect(row(after, 1).use).toMatchObject({ kind: `g:${P}/air-duct#0`, pieces: [`${P}/air-duct#0`], seen: [{ cad: 'AIR-DUCT-MOUNT', parts: 1 }, { cad: 'AIR-DUCT-VANE', parts: 1 }, { cad: 'MS-0304-ZN_SCREW-M3X4', parts: 2 }] });
  });
});

describe('what the tool does by itself, and what it offers', () => {
  it('one in the model, quantity 1 or not stated: done', () => {
    const draft = sheetDraft([
      [1, 'Fit the front panel', 'MCP-210-41808-0B', 'Front panel', 1],
      [2, 'Fit the network card', 'MCX623106AN-CDAT', 'Network card', ''],
    ]);
    expect(offer(draft, 1)).toMatchObject({ state: 'done', which: 'all', question: null });
    expect(row(draft, 1)).toMatchObject({ by: 'tool', use: { pieces: [`${P}/bezel#0`], which: 'all', offered: false } });
    expect(row(draft, 2)).toMatchObject({ by: 'tool', use: { pieces: [`${P}/nic#0`] } });
  });

  it('the quantity equals every part of the kind, all free, and no other row names it: done', () => {
    const draft = sheetDraft([[1, 'Fit the fans', 'FAN-0218L4', 'Fan', 6]]);
    expect(row(draft, 1)).toMatchObject({ by: 'tool', use: { which: 'all', offered: false } });
    expect(row(draft, 1).use).toMatchObject({ pieces: [0, 1, 2, 3, 4, 5].map((n) => `${P}/fan-wall#0/fan-${n}#0`) });
  });

  it('fewer than exist, and a group of exactly that size holds down a part of the same step: offered, with the reason', () => {
    const draft = sheetDraft([
      [1, 'Fit the mainboard', 'MBD-X13DEG-QT', 'Mainboard', 1],
      ['', '', 'MS-0304-ZN', 'Screw M3 x 4 mm', 9],
    ]);
    expect(offer(draft, 2)).toMatchObject({ state: 'offer', which: 'holds', question: 'ROW_WHICH_OFFER', why: 'The model says these 9 hold down the mainboard, which this step fits.', hostRow: typed(1), total: 42, free: 42 });
    expect(offer(draft, 2).pieces).toEqual(range(16, 24));
    // Offered is not taken: the row is not done, and the nine are still free for anyone.
    expect(row(draft, 2)).toMatchObject({ by: null, use: { offered: true, pieces: range(16, 24) } });
    expect(freePieces(viewOf(draft, parts, kinds), screws, null).length).toBe(42);
    expect(question(draft, 2)).toMatchObject({ code: 'ROW_WHICH_OFFER', answers: [{ label: 'Yes, these 9' }, { label: 'Choose others' }] });
    const pressed = reduceDraft(draft, { type: 'yes', row: typed(2) }, model);
    expect(row(pressed.draft, 2)).toMatchObject({ by: 'author', use: { offered: false, which: 'holds' } });
    expect(pressed.say).toBe('9 parts chosen for "Screw M3 x 4 mm".');
  });

  it('both rows arrive fitted: offered the same way', () => {
    const draft = sheetDraft([
      ['fitted', '', '', 'Fan wall', 1, 'FAN-CAGE'],
      ['fitted', '', 'MS-0304-ZN', 'Screw M3 x 4 mm', 9],
    ]);
    expect(offer(draft, 2)).toMatchObject({ state: 'offer', why: 'The model says these 9 hold down the fan wall, which also arrives fitted.' });
    expect(offer(draft, 2).pieces).toEqual(range(31, 39));
  });

  it('the same, but the group is not the size the file says: asked, with the group offered', () => {
    const draft = sheetDraft([
      [1, 'Fit the mainboard', 'MBD-X13DEG-QT', 'Mainboard', 1],
      ['', '', 'MS-0304-ZN', 'Screw M3 x 4 mm', 8],
    ]);
    expect(offer(draft, 2)).toMatchObject({ state: 'offer', question: 'ROW_QTY_DIFFERS', why: 'Your file says 8. In the model, 9 of these hold down the mainboard.' });
    expect(question(draft, 2)?.answers.map((answer) => [answer.label, answer.tells])).toEqual([
      ['Use all 9', 'The guide will tell people to fit 9.'],
      ['Choose 8 of the 9', undefined],
      ['Choose another part', undefined],
    ]);
    const all = reduceDraft(draft, { type: 'yes', row: typed(2) }, model).draft;
    expect(row(all, 2)).toMatchObject({ want: 9, said: { qty: 8 }, by: 'author' });
  });

  it('a host in another step is not a reason: the row is asked', () => {
    const draft = sheetDraft([
      [1, 'Fit the mainboard', 'MBD-X13DEG-QT', 'Mainboard', 1],
      [2, 'Fit nine screws', 'MS-0304-ZN', 'Screw M3 x 4 mm', 9],
    ]);
    expect(offer(draft, 2)).toMatchObject({ state: 'ask', question: 'ROW_QTY_DIFFERS', why: 'Your file says 9. The model has 42 of these.' });
  });

  it('no quantity and several in the model: asked; "Use all" only when no other row names the part', () => {
    const one = sheetDraft([[1, 'Fit the fans', 'FAN-0218L4', 'Fan', '']]);
    expect(offer(one, 1)).toMatchObject({ state: 'ask', question: 'ROW_QTY_MISSING', why: 'Your file gives no quantity for this row. The model has 6 of these.' });
    expect(question(one, 1)?.answers.map((answer) => answer.label)).toEqual(['Use all 6', 'Choose which']);
    const two = sheetDraft([
      [1, 'Fit some fans', 'FAN-0218L4', 'Fan', ''],
      [2, 'Fit more fans', 'FAN-0218L4', 'Fan', ''],
    ]);
    expect(question(two, 1)?.answers.map((answer) => answer.label)).toEqual(['Choose which']);
  });

  it('fewer than the model has, with no offer: "the model has 16" for the only row of the part, else "choose which"', () => {
    const only = sheetDraft([[1, 'Fit the memory', 'M321R8GA0BB0-CQKZJ', 'Memory module', 12]]);
    expect(offer(only, 1)).toMatchObject({ state: 'ask', question: 'ROW_QTY_DIFFERS', why: 'Your file says 12. The model has 16 of these.', alone: true });
    expect(question(only, 1)?.answers.map((answer) => answer.label)).toEqual(['Use all 16', 'Choose 12 of the 16', 'Choose another part']);
    const shared = sheetDraft([
      [1, 'Fit some memory', 'M321R8GA0BB0-CQKZJ', 'Memory module', 12],
      [2, 'Fit the rest', 'M321R8GA0BB0-CQKZJ', 'Memory module', 4],
    ]);
    expect(offer(shared, 1)).toMatchObject({ state: 'ask', question: 'ROW_WHICH', why: 'This row needs 12 of the 16 in the model. Choose which.', alone: false });
    expect(offer(shared, 2)).toMatchObject({ state: 'ask', question: 'ROW_WHICH', why: 'This row needs 4 of the 16 in the model. Choose which.' });
  });

  it('more than the model has: asked, and every answer says what readers will be told', () => {
    const draft = sheetDraft([[1, 'Fit the memory', 'M321R8GA0BB0-CQKZJ', 'Memory module', 18]]);
    expect(offer(draft, 1)).toMatchObject({ state: 'ask', question: 'ROW_QTY_DIFFERS', why: 'Your file says 18. The model has 16 of these.' });
    expect(question(draft, 1)?.answers.map((answer) => [answer.label, answer.tells])).toEqual([
      ['Use all 16', 'The guide will tell people to fit 16.'],
      ['The other 2 are not in the 3D model', 'The guide will list 16 with a picture and 2 without.'],
      ['Choose another part', undefined],
    ]);
  });

  it('two rows of one part, one each: both asked; a number in a name is not trusted', () => {
    const draft = sheetDraft([
      [1, 'Plug in the cables', 'CBL-PWEX-1040', 'GPU power cable 1', 1],
      ['', '', 'CBL-PWEX-1040', 'GPU power cable 2', 1],
    ]);
    for (const n of [1, 2]) expect(offer(draft, n)).toMatchObject({ state: 'ask', question: 'ROW_WHICH', why: 'This row needs 1 of the 2 in the model. Choose which.' });
  });

  it('parts this row wants are taken by another: said, naming the other row and its step', () => {
    let draft = sheetDraft([
      [1, 'Fit the heatsinks', 'SNK-P0088AP4', 'Heatsink', 2],
      [2, 'Fit them again', 'SNK-P0088AP4', 'Heatsink (again)', 2],
    ]);
    // Two rows name the part, so nothing is settled by itself. The author gives both to the first row.
    expect(row(draft, 1).by).toBeNull();
    draft = reduceDraft(draft, { type: 'pieces', row: typed(1), pieces: [`${P}/heatsink-0#0`, `${P}/heatsink-1#0`] }, model).draft;
    expect(offer(draft, 2)).toMatchObject({ state: 'ask', question: 'ROW_SHARED', why: '2 of these are already used by step 1: "Heatsink". A part is fitted once.', blocker: typed(1) });
    expect(question(draft, 2)?.answers.map((answer) => [answer.label, answer.target])).toEqual([['Choose other parts', undefined], ['Go to that row', typed(1)], ['Choose another part', undefined]]);
  });
});

describe('an offer follows the row it depends on', () => {
  const lid = (): DraftFile =>
    sheetDraft([
      [1, 'Close the lid', '', 'Lid', 1],
      ['', '', 'MS-0304-ZN', 'Screw M3 x 4 mm', 16],
    ]);

  it('it appears once the part it holds down has a row with its part', () => {
    const before = lid();
    // "Lid" is only a likely match (TOP-LID, 75 in 100): until the author says yes, nothing says which 16.
    expect(offer(before, 2)).toMatchObject({ state: 'ask', question: 'ROW_QTY_DIFFERS' });
    const after = reduceDraft(before, { type: 'yes', row: typed(1) }, model).draft;
    expect(offer(after, 2)).toMatchObject({ state: 'offer', question: 'ROW_WHICH_OFFER', why: 'The model says these 16 hold down the lid, which this step fits.' });
    expect(row(after, 2).use).toMatchObject({ offered: true, pieces: range(0, 15) });
  });

  it('it is withdrawn when the author gives its parts to another row, and the page says so', () => {
    let draft = sheetDraft([
      [1, 'Close the lid', '', 'Lid', 1, 'TOP-LID'],
      ['', '', 'MS-0304-ZN', 'Screw M3 x 4 mm', 16],
      [2, 'Fit two more screws', 'MS-0304-ZN', 'Screw M3 x 4 mm', 2],
    ]);
    expect(row(draft, 2).use).toMatchObject({ offered: true });
    const taken = reduceDraft(draft, { type: 'pieces', row: typed(3), pieces: [screw(0), screw(1)] }, model);
    draft = taken.draft;
    expect(taken.say).toBe('2 parts chosen for "Screw M3 x 4 mm". What was offered for "Screw M3 x 4 mm" no longer holds, so it needs you again.');
    expect(row(draft, 2)).toMatchObject({ by: null, use: { offered: false, pieces: [] } });
    expect(offer(draft, 2)).toMatchObject({ state: 'ask', question: 'ROW_WHICH' });
    // A choice the author confirmed is never changed by the tool.
    expect(row(draft, 3).use).toMatchObject({ pieces: [screw(0), screw(1)], which: 'author', offered: false });
  });

  it('nothing is ever done from "what is left": the last row of a part is asked, even when exactly its number remains', () => {
    let draft = sheetDraft([
      ['fitted', '', 'MS-0304-ZN', 'Screw M3 x 4 mm', 34],
      [1, 'Fit the last screws', 'MS-0304-ZN', 'Screw M3 x 4 mm', 8],
    ]);
    draft = applyAll(draft, [{ type: 'pieces', row: typed(1), pieces: [...range(0, 24), ...range(31, 39)] }], model);
    // Exactly 8 are left (6 that touch the drive cage and the 2 in the air duct), and the row wants 8.
    expect(freePieces(viewOf(draft, parts, kinds), screws, typed(2)).length).toBe(8);
    expect(offer(draft, 2)).toMatchObject({ state: 'ask', question: 'ROW_WHICH' });
    expect(row(draft, 2)).toMatchObject({ by: null, use: { pieces: [] } });
  });
});

describe('nearestFree', () => {
  it('lists the free pieces nearest first, box to box, and leaves out the taken ones', () => {
    const cage = parts.parts.findIndex((part) => part.inst === 'drive-cage');
    const near = nearestFree(screws, [cage], new Set(), parts);
    expect(near.length).toBe(42);
    // The six that touch the drive cage come first, each within a millimetre.
    expect(near.slice(0, 6).map((each) => screws.pieces[each.piece]).sort()).toEqual(range(25, 30));
    expect(near.slice(0, 6).every((each) => each.mm <= 1)).toBe(true);
    expect(near.every((each, at) => at === 0 || each.mm >= (near[at - 1]?.mm ?? 0))).toBe(true);
    const taken = new Set([parts.parts.findIndex((part) => part.inst === 'screw-25')]);
    const fewer = nearestFree(screws, [cage], taken, parts);
    expect(fewer.length).toBe(41);
    expect(fewer.some((each) => screws.pieces[each.piece] === screw(25))).toBe(false);
  });
});
