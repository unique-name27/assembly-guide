// Every action, what it does and what the page then says. The draft that is given is never
// changed (every draft here is frozen all the way down, so a change would throw), undo is the
// draft before, and keys survive a rename, a move and a join.
import { beforeAll, describe, expect, it } from 'vitest';
import { buildGuide } from './build';
import type { DraftFile, DraftRow } from './draft';
import { openQuestions } from './questions';
import { randomAction, seeded } from './randomActions';
import { reduceDraft, type DraftAction } from './reduce';
import { draftOfFixture, sheetDraft, standinModel, textDraft, typed } from './testkit';

const model = standinModel();
const { parts, kinds } = model;
const P = 'standin-4u#0';

function frozen<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const each of Object.values(value)) frozen(each);
  }
  return value;
}
/** Applies one action to a frozen draft and gives back the (frozen) result and what was said. */
const go = (draft: DraftFile, action: DraftAction) => {
  const out = reduceDraft(frozen(draft), action, model);
  frozen(out.draft);
  return out;
};
const after = (draft: DraftFile, ...actions: DraftAction[]): DraftFile => actions.reduce((now, action) => go(now, action).draft, draft);
const row = (draft: DraftFile, key: string): DraftRow => {
  const found = draft.rows.find((each) => each.key === key);
  if (!found) throw new Error(`no row ${key}`);
  return found;
};
const codes = (draft: DraftFile, key: string): string[] => openQuestions(draft, parts, kinds).filter((question) => question.row === key).map((question) => question.code);
const board = (): DraftFile =>
  sheetDraft([
    [1, 'Fit the mainboard', 'MBD-X13DEG-QT', 'Mainboard', 1],
    ['', '', 'MS-0304-ZN', 'Screw M3 x 4 mm', 9],
    [2, 'Close the lid', '', 'Lid', 1],
    ['', '', 'MS-0304-ZN', 'Screw M3 x 4 mm', 16],
  ]);

describe('a row and its part', () => {
  it('yes: accepts the first candidate, or the tool\'s offer', () => {
    const lid = go(board(), { type: 'yes', row: typed(3) });
    expect(lid.say).toBe('"Lid" is matched to TOP-LID.');
    expect(row(lid.draft, typed(3))).toMatchObject({ by: 'author', use: { kind: 'k:name|TOP-LID|g0001', how: 'name', score: 0.75, pieces: [`${P}/lid#0`] } });
    expect(lid.changed).toEqual([typed(3), typed(4)]); // the lid, and the screws that are now offered
    const offer = go(lid.draft, { type: 'yes', row: typed(4) });
    expect(offer.say).toBe('16 parts chosen for "Screw M3 x 4 mm".');
    expect(row(offer.draft, typed(4))).toMatchObject({ by: 'author', use: { offered: false, which: 'holds' } });
    // Nothing to accept: nothing changes.
    expect(go(offer.draft, { type: 'yes', row: typed(4) })).toMatchObject({ say: 'Nothing was changed.', changed: [] });
    expect(go(offer.draft, { type: 'yes', row: 'no-such-row' }).draft).toBe(offer.draft);
  });

  it('bind and bind-group: the author chooses', () => {
    const draft = sheetDraft([
      ['fitted', '', '', 'Case', 1],
      ['fitted', '', '', 'Corner air guide', 1],
    ]);
    const bound = go(draft, { type: 'bind', row: typed(1), kind: 'k:name|CHASSIS-TUB|g0000' });
    expect(bound.say).toBe('"Case" is matched to CHASSIS-TUB.');
    expect(row(bound.draft, typed(1))).toMatchObject({ by: 'author', edited: ['use'], use: { how: 'author', pieces: [`${P}/chassis#0`] } });
    const group = go(bound.draft, { type: 'bind-group', row: typed(2), group: `${P}/air-duct#0` });
    expect(group.say).toBe('"Corner air guide" is matched to AIR-DUCT-ASSY.');
    expect(row(group.draft, typed(2)).use).toMatchObject({ kind: `g:${P}/air-duct#0`, pieces: [`${P}/air-duct#0`] });
    expect(go(draft, { type: 'bind', row: typed(1), kind: 'k:no-such-kind' }).draft).toBe(draft);
    expect(go(draft, { type: 'bind-group', row: typed(1), group: 'no-such-group' }).draft).toBe(draft);
  });

  it('pieces: which ones, and in order', () => {
    const draft = board();
    const some = [16, 17, 18, 19, 20, 21, 22, 23, 24].map((n) => `${P}/screw-${n}#0`);
    const chosen = go(draft, { type: 'pieces', row: typed(2), pieces: some });
    expect(chosen.say).toBe('9 parts chosen for "Screw M3 x 4 mm".');
    expect(row(chosen.draft, typed(2))).toMatchObject({ by: 'author', numbered: false, use: { which: 'author', offered: false, pieces: some } });
    const ordered = go(draft, { type: 'pieces', row: typed(2), pieces: [...some].reverse(), ordered: true, orderWords: 'Corners last.' });
    expect(ordered.say).toBe('9 parts chosen for "Screw M3 x 4 mm", in order.');
    expect(row(ordered.draft, typed(2))).toMatchObject({ numbered: true, order: 'Corners last.', orderAnswered: true });
    expect(row(ordered.draft, typed(2)).use).toMatchObject({ pieces: [...some].reverse() });
    // A piece the model does not have, the same piece twice, or no piece: nothing changes.
    for (const pieces of [[`${P}/screw-99#0`], [some[0] ?? '', some[0] ?? ''], []]) expect(go(draft, { type: 'pieces', row: typed(2), pieces }).draft).toBe(draft);
    // Fewer than the file says: the row now asks for that many, and the guide keeps what the file said.
    const fewer = go(draft, { type: 'pieces', row: typed(2), pieces: some.slice(0, 8) }).draft;
    expect(row(fewer, typed(2))).toMatchObject({ want: 8, said: { qty: 9 }, edited: ['which', 'qty'] });
  });

  it('use-all, rest-no-shape and set-qty', () => {
    const twelve = sheetDraft([[1, 'Fit the memory', 'M321R8GA0BB0-CQKZJ', 'Memory module', 12]]);
    const all = go(twelve, { type: 'use-all', row: typed(1) });
    expect(all.say).toBe('"Memory module" uses all 16.');
    expect(row(all.draft, typed(1))).toMatchObject({ want: 16, said: { qty: 12 }, by: 'author' });

    const eighteen = sheetDraft([[1, 'Fit the memory', 'M321R8GA0BB0-CQKZJ', 'Memory module', 18]]);
    const rest = go(eighteen, { type: 'rest-no-shape', row: typed(1) });
    expect(rest.say).toBe('"Memory module": 16 with a picture and 2 without, as a row of its own.');
    expect(rest.draft.steps[0]?.rows).toEqual([typed(1), 'a:1']);
    expect(row(rest.draft, 'a:1')).toMatchObject({ name: 'Memory module', pn: 'M321R8GA0BB0-CQKZJ', bindingKey: 'memory-module-fit-memory', use: { as: 'noShape', qty: 2 }, by: 'author' });
    const guide = buildGuide(rest.draft, parts, 'preview').guide;
    expect(guide.steps[0]?.items).toEqual([{ use: 'memory-module', qty: 16 }, { use: 'memory-module-fit-memory', qty: 2 }]);
    expect(go(twelve, { type: 'rest-no-shape', row: typed(1) }).draft).toBe(twelve); // nothing is over

    const qty = go(twelve, { type: 'set-qty', row: typed(1), qty: 16 });
    expect(qty.say).toBe('"Memory module" now asks for 16.');
    // Sixteen is every one of them and no other row names the part: the tool settles which.
    expect(row(qty.draft, typed(1))).toMatchObject({ want: 16, by: 'author', use: { which: 'all' } });
    expect((row(qty.draft, typed(1)).use as { pieces: unknown[] }).pieces.length).toBe(16);
  });

  it('pn: the model\'s number, or the file\'s', () => {
    const near = sheetDraft([[1, 'Fit the memory', 'M321R8GA0BB0-CQKZI', 'Memory module', 16]]);
    const bound = after(near, { type: 'bind', row: typed(1), kind: 'k:pn|M321R8GA0BB0-CQKZJ', pn: 'file' });
    expect(row(bound, typed(1))).toMatchObject({ pn: 'M321R8GA0BB0-CQKZI', pnFrom: 'file' });
    const models = go(bound, { type: 'pn', row: typed(1), use: 'model' });
    expect(models.say).toBe('"Memory module" uses the model\'s number, M321R8GA0BB0-CQKZJ.');
    expect(row(models.draft, typed(1))).toMatchObject({ pn: 'M321R8GA0BB0-CQKZJ', pnFrom: 'model', said: { pn: 'M321R8GA0BB0-CQKZI' } });
    const files = go(models.draft, { type: 'pn', row: typed(1), use: 'file' });
    expect(files.say).toBe('"Memory module" keeps your number, M321R8GA0BB0-CQKZI.');
    // A number spelt loosely is written the way the model writes it; it is still the file's number.
    const loose = sheetDraft([[1, 'Fit the fans', 'fan 0218l4', 'Fan', 6]]);
    expect(row(loose, typed(1))).toMatchObject({ pn: 'FAN-0218L4', pnFrom: 'file', said: { pn: 'fan 0218l4' }, by: 'tool' });
  });

  it('no-shape, out, put-back, name and found', () => {
    const draft = sheetDraft([[1, 'Fit it', '', 'Wobble plate', 2]]);
    const none = go(draft, { type: 'no-shape', row: typed(1), qty: 2, unit: 'bag' });
    expect(none.say).toBe('"Wobble plate" is not in the 3D model.');
    expect(row(none.draft, typed(1))).toMatchObject({ by: 'author', use: { as: 'noShape', qty: 2, unit: 'bag' } });
    const out = go(draft, { type: 'out', row: typed(1) });
    expect(out.say).toBe('"Wobble plate" is left out.');
    expect(row(out.draft, typed(1))).toMatchObject({ by: 'author', use: { as: 'out' } });
    const back = go(out.draft, { type: 'put-back', row: typed(1) });
    expect(back.say).toBe('"Wobble plate" is back as the file had it.');
    expect(back.draft.rows).toEqual(draft.rows);
    const named = go(draft, { type: 'name', row: typed(1), name: '  Wobble   plate, large ' });
    expect(named.say).toBe('The name is now "Wobble plate, large".');
    expect(row(named.draft, typed(1))).toMatchObject({ name: 'Wobble plate, large', bindingKey: 'wobble-plate', said: { name: 'Wobble plate' } });
    const found = go(draft, { type: 'found', row: typed(1), found: 'Bag C' });
    expect(found.say).toBe('"Wobble plate": where it is found was changed.');
    expect(row(found.draft, typed(1)).found).toBe('Bag C');
    expect(row(after(found.draft, { type: 'found', row: typed(1), found: ' ' }), typed(1)).found).toBeNull();
  });

  it('order-words-only', () => {
    const draft = sheetDraft(
      [
        [1, 'Fit the mainboard', 'MBD-X13DEG-QT', 'Mainboard', 1, ''],
        ['', '', 'MS-0304-ZN', 'Screw M3 x 4 mm', 9, 'Middle first.'],
      ],
      ['Step', 'Instruction', 'Part number', 'Part name', 'Quantity', 'Tightening order'],
    );
    const kept = go(after(draft, { type: 'yes', row: typed(2) }), { type: 'order-words-only', row: typed(2) });
    expect(kept.say).toBe('The order for "Screw M3 x 4 mm" stays in words only.');
    expect(row(kept.draft, typed(2))).toMatchObject({ numbered: false, orderAnswered: true, by: 'author' });
    expect(go(draft, { type: 'order-words-only', row: typed(1) }).draft).toBe(draft); // that row has no order
  });
});

describe('cables', () => {
  it('split-cables: one row per cable, each then asks which cable and both ends', () => {
    const draft = sheetDraft([[1, 'Plug in the cables', 'CBL-PWEX-1040', 'GPU power cable', 2]]);
    const split = go(draft, { type: 'split-cables', row: typed(1) });
    expect(split.say).toBe('"GPU power cable" is now 2 rows, one cable each.');
    expect(split.draft.steps[0]?.rows).toEqual([typed(1), 'a:1']);
    expect(split.draft.rows.map((each) => [each.key, each.bindingKey, each.want])).toEqual([[typed(1), 'gpu-power-cable', 1], ['a:1', 'gpu-power-cable-plug-in', 1]]);
    expect(codes(split.draft, typed(1))).toEqual(['ROW_WHICH']);
    expect(codes(split.draft, 'a:1')).toEqual(['ROW_WHICH']);
    const chosen = after(split.draft, { type: 'pieces', row: typed(1), pieces: [`${P}/gpu-power-0#0`] }, { type: 'pieces', row: 'a:1', pieces: [`${P}/gpu-power-1#0`] });
    expect(codes(chosen, typed(1))).toEqual(['ROW_CABLE_ENDS']);
    expect(codes(chosen, 'a:1')).toEqual(['ROW_CABLE_ENDS']);
    expect(go(chosen, { type: 'split-cables', row: typed(1) }).draft).toBe(chosen); // it is one cable now
  });

  it('is-cable and cable-end; a part no row names becomes a row that arrives fitted, under the name the author types', () => {
    const draft = sheetDraft([
      [1, 'Fit the mainboard', 'MBD-X13DEG-QT', 'Mainboard', 1],
      [2, 'Plug in the power', '', 'Mainboard power lead', 1],
    ]);
    const shapeless = after(draft, { type: 'no-shape', row: typed(2), qty: 1 });
    const cable = go(shapeless, { type: 'is-cable', row: typed(2), value: true });
    expect(cable.say).toBe('"Mainboard power lead" is a cable.');
    expect(codes(cable.draft, typed(2))).toEqual(['ROW_CABLE_ENDS']);
    const to = go(cable.draft, { type: 'cable-end', row: typed(2), side: 'to', on: typed(1), label: ' PWR 1 ' });
    expect(to.say).toBe('"Mainboard power lead": the second connector was set.');
    const from = go(to.draft, { type: 'cable-end', row: typed(2), side: 'from', on: { part: 'k:pn|PDB-4U8G-R2', name: 'Power board' }, label: 'MB PWR' });
    expect(from.say).toBe('"Mainboard power lead": the first connector was set.');
    expect(row(from.draft, typed(2)).cable).toEqual({ from: { row: 'a:1', label: 'MB PWR' }, to: { row: typed(1), label: 'PWR 1' } });
    expect(from.draft.fitted).toEqual(['a:1']);
    expect(row(from.draft, 'a:1')).toMatchObject({ name: 'Power board', bindingKey: 'power-board', by: 'author', use: { kind: 'k:pn|PDB-4U8G-R2', pieces: [`${P}/power#0/pdb#0`] } });
    expect(codes(from.draft, typed(2))).toEqual([]);
    const guide = buildGuide(from.draft, parts, 'preview').guide;
    expect(guide.base).toEqual(['power-board']);
    expect(guide.steps[1]?.items).toEqual([{ use: 'mainboard-power-lead', qty: 1, cable: { from: { on: 'power-board', label: 'MB PWR' }, to: { on: 'mainboard', label: 'PWR 1' } } }]);
    const not = go(from.draft, { type: 'is-cable', row: typed(2), value: false });
    expect(not.say).toBe('"Mainboard power lead" is not a cable.');
    expect(row(not.draft, typed(2)).cable).toBeNull();
    // A cable cannot plug into itself, or into a row that is not there.
    expect(go(cable.draft, { type: 'cable-end', row: typed(2), side: 'to', on: typed(2), label: 'X' }).draft).toBe(cable.draft);
    expect(go(cable.draft, { type: 'cable-end', row: typed(2), side: 'to', on: 'nowhere', label: 'X' }).draft).toBe(cable.draft);
  });
});

describe('split by what they hold', () => {
  it('each share becomes a row after the part it holds; shares with no part to go with stay behind', () => {
    const draft = after(
      sheetDraft([
        [1, 'Fit the mainboard', 'MBD-X13DEG-QT', 'Mainboard', 1],
        [2, 'Close the lid', '', 'Lid', 1, 'TOP-LID'],
        [3, 'Fit the screws', 'MS-0304-ZN', 'Screw M3 x 4 mm', 42],
      ]),
    );
    // All 42, and no other row names them: settled by the tool. Then the author splits them.
    expect(row(draft, typed(3))).toMatchObject({ by: 'tool', use: { which: 'all' } });
    const split = go(draft, { type: 'split-by-holds', row: typed(3) });
    expect(split.say).toBe('Split by what they hold: 16 with Lid, 9 with Mainboard, 17 with no part to go with.');
    expect(split.draft.steps.map((step) => step.rows)).toEqual([[typed(1), 'a:2'], [typed(2), 'a:1'], [typed(3)]]);
    expect(row(split.draft, 'a:1')).toMatchObject({ want: 16, by: 'author', bindingKey: 'screw-m3-x-4-mm-close-lid', use: { which: 'holds', offered: false } });
    expect(row(split.draft, 'a:2')).toMatchObject({ want: 9, bindingKey: 'screw-m3-x-4-mm-fit-mainboard' });
    // What stays: the fan cage's nine, the air duct's two and the six that hold nothing; what the file said is kept.
    expect(row(split.draft, typed(3))).toMatchObject({ want: 17, said: { qty: 42 }, by: 'author' });
    const pieces = (key: string): number => (row(split.draft, key).use as { pieces: unknown[] }).pieces.length;
    expect([pieces('a:1'), pieces('a:2'), pieces(typed(3))]).toEqual([16, 9, 17]);
    // No part holds anything a second time.
    expect(go(split.draft, { type: 'split-by-holds', row: typed(3) }).draft).toBe(split.draft);
  });
});

describe('moving rows and steps', () => {
  it('move-row, row-to-step, add-row', () => {
    const draft = board();
    const up = go(draft, { type: 'move-row', row: typed(2), by: -1 });
    expect(up.say).toBe('Screw M3 x 4 mm is now row 1 of 2 in step 1.');
    expect(up.draft.steps[0]?.rows).toEqual([typed(2), typed(1)]);
    expect(go(up.draft, { type: 'move-row', row: typed(2), by: -1 }).draft).toBe(up.draft); // already first
    const toStep = go(draft, { type: 'row-to-step', row: typed(2), step: draft.steps[1]?.id ?? '' });
    // (It was offered the nine that hold the mainboard of step 1; in step 2 that reason is gone, and the page says so.)
    expect(toStep.say).toBe('Screw M3 x 4 mm is now row 3 of 3 in step 2. What was offered for "Screw M3 x 4 mm" no longer holds, so it needs you again.');
    const fitted = go(draft, { type: 'row-to-step', row: typed(1), step: 'fitted' });
    expect(fitted.say).toBe('Mainboard is now row 1 of 1 in what arrives fitted. What was offered for "Screw M3 x 4 mm" no longer holds, so it needs you again.');
    expect(fitted.draft.fitted).toEqual([typed(1)]);
    const fresh = go(draft, { type: 'row-to-step', row: typed(2), step: 'new-after' });
    expect(fresh.draft.steps.map((step) => [step.id, step.rows, step.origin])).toEqual([['fit-mainboard', [typed(1)], 'file'], ['step-3', [typed(2)], 'author'], ['close-lid', [typed(3), typed(4)], 'file']]);
    const added = go(draft, { type: 'add-row', step: 'fit-mainboard', name: 'Heatsink' });
    expect(added.say).toBe('"Heatsink" was added to step 1.');
    // A row added by hand is matched like any other, and nothing about it is guessed: two in the model, no quantity given.
    expect(row(added.draft, 'a:1')).toMatchObject({ name: 'Heatsink', bindingKey: 'heatsink', match: { band: 'check' }, use: null, by: null });
    expect(go(draft, { type: 'add-row', step: 'no-such-step', name: 'Heatsink' }).draft).toBe(draft);
  });

  it('move-step, step-to, join-step, add-step, remove-step, confirm-step', () => {
    const draft = board();
    const moved = go(draft, { type: 'move-step', step: 'close-lid', by: -1 });
    expect(moved.say).toBe('Step 2 is now step 1: Close the lid');
    expect(moved.draft.steps.map((step) => step.id)).toEqual(['close-lid', 'fit-mainboard']);
    expect(go(moved.draft, { type: 'step-to', step: 'close-lid', position: 2 }).say).toBe('Step 1 is now step 2: Close the lid');
    expect(go(draft, { type: 'step-to', step: 'close-lid', position: 9 }).draft).toBe(draft);
    const joined = go(draft, { type: 'join-step', step: 'close-lid' });
    expect(joined.say).toBe('Joined with step 1.');
    expect(joined.draft.steps).toMatchObject([{ id: 'fit-mainboard', title: 'Fit the mainboard', text: 'Close the lid', rows: [typed(1), typed(2), typed(3), typed(4)] }]);
    expect(go(draft, { type: 'join-step', step: 'fit-mainboard' }).draft).toBe(draft); // nothing before it
    const added = go(draft, { type: 'add-step', after: 'fit-mainboard' });
    expect(added.say).toBe('Step 2 was added.');
    expect(added.draft.steps.map((step) => step.id)).toEqual(['fit-mainboard', 'step-3', 'close-lid']);
    const removed = go(draft, { type: 'remove-step', step: 'close-lid' });
    expect(removed.say).toBe('Step 2 was removed. Its 2 rows are left out.');
    expect(removed.draft.steps.map((step) => step.id)).toEqual(['fit-mainboard']);
    expect([typed(3), typed(4)].map((key) => row(removed.draft, key).use)).toEqual([{ as: 'out' }, { as: 'out' }]);
    const read = textDraft('1. Insert the fans (P/N FAN-0218L4).');
    const id = read.steps[0]?.id ?? '';
    expect(go(read, { type: 'confirm-step', step: id, value: true }).say).toBe('Step 1 is confirmed.');
    expect(go(after(read, { type: 'confirm-step', step: id, value: true }), { type: 'confirm-step', step: id, value: false }).say).toBe('The confirmation of step 1 was taken back.');
  });
});

describe('the words of a step, and of the guide', () => {
  const draft = (): DraftFile =>
    sheetDraft([[1, 'Close the lid', '', 'Lid', 1, 'TOP-LID', 'Phillips screwdriver', '0.6 Nm', 'Look inside first.', 'Nothing rattles.']], ['Step', 'Instruction', 'Part number', 'Part name', 'Quantity', 'Name in the CAD file', 'Tool', 'Torque', 'Caution', 'Check']);

  it('step-words, title-from-part, and "Put back what the file said"', () => {
    const start = draft();
    const titled = go(start, { type: 'step-words', step: 'close-lid', field: 'title', value: ' Shut the lid ' });
    expect(titled.say).toBe('Step 1: the instruction was changed.');
    expect(titled.draft.steps[0]).toMatchObject({ id: 'close-lid', title: 'Shut the lid', edited: ['title'] });
    expect(go(start, { type: 'step-words', step: 'close-lid', field: 'text', value: 'Lower it gently.' }).say).toBe('Step 1: the details were changed.');
    expect(go(start, { type: 'step-words', step: 'close-lid', field: 'way', value: 'Hinge to the rear.' }).say).toBe('Step 1: which way round was changed.');
    const section = go(start, { type: 'step-words', step: 'close-lid', field: 'section', value: 'Close up' });
    expect(section.say).toBe('Step 1: the section heading was changed.');
    expect(section.draft.steps[0]?.section).toBe('Close up');
    expect('section' in (after(section.draft, { type: 'step-words', step: 'close-lid', field: 'section', value: '' }).steps[0] ?? {})).toBe(false);
    const part = go(titled.draft, { type: 'title-from-part', step: 'close-lid' });
    expect(part.draft.steps[0]?.title).toBe('Lid');
    const back = go(part.draft, { type: 'put-back-file', about: 'close-lid', field: 'title' });
    expect(back.say).toBe('The title is back as the file had it.');
    expect(back.draft.steps[0]).toMatchObject({ title: 'Close the lid', edited: [] });
  });

  it('step-list, step-at, torque, callout, callout-place, tool-note', () => {
    const start = draft();
    expect(start.steps[0]).toMatchObject({ tools: ['phillips-screwdriver'], before: ['look-inside-first'], checks: ['Nothing rattles.'] });
    const tools = go(start, { type: 'step-list', step: 'close-lid', list: 'tools', values: ['Phillips screwdriver', 'Torch'] });
    expect(tools.say).toBe('Step 1: the tools were changed.');
    expect(tools.draft.steps[0]?.tools).toEqual(['phillips-screwdriver', 'torch']);
    expect(Object.keys(tools.draft.tools)).toEqual(['phillips-screwdriver', 'torch']);
    expect(go(start, { type: 'step-list', step: 'close-lid', list: 'checks', values: ['It is shut.', ' ', 'It is shut.'] }).draft.steps[0]?.checks).toEqual(['It is shut.']);
    const callout = go(start, { type: 'callout', key: 'new', level: 'warning', text: 'Mind your fingers.' });
    expect(callout.say).toBe('The words were changed.');
    expect(callout.draft.callouts['mind-your-fingers']).toEqual({ level: 'warning', text: 'Mind your fingers.', at: [] });
    const before = go(callout.draft, { type: 'step-list', step: 'close-lid', list: 'before', values: ['look-inside-first', 'mind-your-fingers', 'no-such-callout'] });
    expect(before.say).toBe('Step 1: the warnings, cautions and notes were changed.');
    expect(before.draft.steps[0]?.before).toEqual(['look-inside-first', 'mind-your-fingers']);
    // Warnings come before cautions in the guide, whatever order they were added in.
    expect(buildGuide(before.draft, parts, 'preview').guide.steps[0]?.before).toEqual(['mind-your-fingers', 'look-inside-first']);
    const changed = go(start, { type: 'callout', key: 'look-inside-first', level: 'note', text: 'Look inside.' });
    expect(changed.draft.callouts['look-inside-first']).toMatchObject({ level: 'note', text: 'Look inside.' });
    const at = go(start, { type: 'step-at', step: 'close-lid', rows: [typed(1), 'no-such-row'] });
    expect(at.say).toBe('Step 1: the picture now knows where to look.');
    expect(at.draft.steps[0]?.at).toEqual([typed(1)]);
    const torque = go(start, { type: 'torque', step: 'close-lid', index: 0, value: { value: 0.8, unit: 'Nm', row: typed(1), note: ' Evenly. ' } });
    expect(torque.say).toBe('Step 1: the torque was set.');
    expect(torque.draft.steps[0]?.torque).toMatchObject([{ value: 0.8, unit: 'Nm', row: typed(1), note: 'Evenly.' }]);
    expect(go(start, { type: 'torque', step: 'close-lid', index: 0, value: null }).say).toBe('Step 1: the torque was removed.');
    expect(go(start, { type: 'torque', step: 'close-lid', index: 3, value: null }).draft).toBe(start);
    const note = go(start, { type: 'tool-note', key: 'phillips-screwdriver', note: 'Size 1.' });
    expect(note.say).toBe('The extra line for "Phillips screwdriver" was changed.');
    expect(buildGuide(note.draft, parts, 'preview').guide.meta.tools['phillips-screwdriver']).toEqual({ name: 'Phillips screwdriver', note: 'Size 1.' });
    expect('note' in (after(note.draft, { type: 'tool-note', key: 'phillips-screwdriver', note: '' }).tools['phillips-screwdriver'] ?? {})).toBe(false);
  });

  it('about, answer, fitted-ok, rest-fitted, add-fitted', () => {
    const start = draft();
    const about = go(start, { type: 'about', title: ' Lid job ', minutes: 5, people: 1, intro: 'Quick.' });
    expect(about.say).toBe('About this guide was changed.');
    expect(about.draft).toMatchObject({ title: 'Lid job', about: { minutes: 5, people: 1, intro: 'Quick.' } });
    expect(after(about.draft, { type: 'about', minutes: null, intro: '' }).about).toEqual({ people: 1 });
    expect(go(start, { type: 'about', people: 1.5 }).draft).toBe(start);
    expect(go(start, { type: 'answer', code: 'NOTE_CHECK', about: 'n:0' })).toMatchObject({ say: 'Noted.', draft: { answered: { 'NOTE_CHECK|n:0': 'kept' } } });
    const rest = go(start, { type: 'rest-fitted' });
    // The model has 143 parts and the file names the lid.
    expect(rest.say).toBe('The 142 parts not in your file arrive fitted.');
    expect(go(rest.draft, { type: 'rest-fitted' }).draft).toBe(rest.draft);
    const fitted = go(start, { type: 'add-fitted', kind: 'k:pn|FAN-0218L4', name: 'Fan' });
    expect(fitted.say).toBe('"Fan" arrives fitted.');
    expect(fitted.draft.fitted).toEqual(['a:1']);
    expect(row(fitted.draft, 'a:1')).toMatchObject({ name: 'Fan', want: 6, by: 'author' });
    expect((row(fitted.draft, 'a:1').use as { pieces: unknown[] }).pieces.length).toBe(6);
    const list = sheetDraft([['', 'Case', 1]], ['Part number', 'Description', 'Qty'], 'bom');
    expect(go(list, { type: 'fitted-ok' })).toMatchObject({ say: '1 row arrives fitted.', draft: { fittedConfirmed: true } });
    expect(go(start, { type: 'fitted-ok' }).draft).toBe(start); // a step spreadsheet says so itself
  });
});

describe('a name the author matched (an alias)', () => {
  const draft = (): DraftFile =>
    sheetDraft([
      [1, 'Fit the air cover', '', 'Air cover', 1],
      [2, 'Take the air cover off again', '', 'Air covers', ''],
      [3, 'Fit the brackets', '', 'Bracket', 2],
      [4, 'Fit the cradle', '', 'Bracket', 1],
    ]);

  it('"Yes, remember it" changes the other rows that say the same, as one step that Undo takes back whole', () => {
    const start = draft();
    const matched = after(start, { type: 'yes', row: typed(1) });
    expect(row(matched, typed(2)).use).toBeNull();
    const remembered = go(matched, { type: 'alias', row: typed(1), remember: true });
    expect(remembered.say).toBe('"Air cover" means AIR-SHROUD in this draft. 1 other row now matches the same way.');
    expect(remembered.draft.aliases).toEqual([{ said: 'air cover', from: 'name', to: { cad: 'AIR-SHROUD', shape: 'g0018' } }]);
    expect(row(remembered.draft, typed(2))).toMatchObject({ match: { band: 'sure', candidates: [{ how: 'alias' }] }, use: { kind: 'k:name|AIR-SHROUD|g0018', how: 'alias' } });
    expect(remembered.changed).toEqual([typed(2)]);
    // Undo is the draft before: one object, untouched.
    expect(row(matched, typed(2)).use).toBeNull();
    expect(matched.aliases).toEqual([]);
    // It is never written into the finished guide.
    expect(JSON.stringify(buildGuide(remembered.draft, parts, 'final').guide)).not.toContain('alias');
  });

  it('"No" is remembered too, so the page does not ask again; "Remove" takes the name and its matches back', () => {
    const matched = after(draft(), { type: 'yes', row: typed(1) });
    expect(go(matched, { type: 'alias', row: typed(1), remember: false })).toMatchObject({ say: 'Not remembered.', draft: { aliases: [], answered: { [`ALIAS|${typed(1)}`]: 'no' } } });
    const remembered = after(matched, { type: 'alias', row: typed(1), remember: true });
    const dropped = go(remembered, { type: 'drop-alias', said: 'air cover' });
    expect(dropped.say).toBe('"air cover" is no longer remembered.');
    expect(dropped.draft.aliases).toEqual([]);
    expect(row(dropped.draft, typed(2))).toMatchObject({ use: null, match: { band: 'check' } });
    // The row the author matched by hand stays as the author left it.
    expect(row(dropped.draft, typed(1)).use).toMatchObject({ kind: 'k:name|AIR-SHROUD|g0018' });
  });

  it('never settles which of two same-named parts is meant', () => {
    const one = after(draft(), { type: 'bind', row: typed(3), kind: 'k:name|BRACKET|g0006' }, { type: 'alias', row: typed(3), remember: true });
    expect(one.aliases).toEqual([{ said: 'bracket', from: 'name', to: { cad: 'BRACKET', shape: 'g0006' } }]);
    expect(row(one, typed(4))).toMatchObject({ use: null, match: { band: 'check', tie: true } });
  });
});

describe('the draft that is given is never changed', () => {
  const names = ['steps-messy.xlsx', 'bom-messy.csv', 'procedure-messy.docx'];
  const drafts = new Map<string, DraftFile>();
  beforeAll(async () => {
    for (const name of names) drafts.set(name, (await draftOfFixture(name)).draft);
  });

  it.each(names)('%s: 300 random actions on drafts frozen all the way down; rows and steps that did not change are the same objects', (name) => {
    let draft = frozen(drafts.get(name) as DraftFile);
    const random = seeded(names.indexOf(name) + 11);
    let changed = 0;
    for (let n = 0; n < 300; n++) {
      const action = randomAction(draft, model, random);
      const text = JSON.stringify(draft);
      const out = reduceDraft(draft, action, model); // would throw if it wrote to the frozen draft
      expect(JSON.stringify(draft)).toBe(text);
      if (out.draft !== draft) {
        changed += 1;
        const said = new Set(out.changed);
        const before = new Map(draft.rows.map((each) => [each.key, each]));
        for (const each of out.draft.rows) if (!said.has(each.key)) expect(before.get(each.key), `${JSON.stringify(action)}: ${each.key}`).toBe(each);
        const stepsBefore = new Map(draft.steps.map((each) => [each.id, each]));
        for (const each of out.draft.steps) if (!said.has(each.id)) expect(stepsBefore.get(each.id)).toBe(each);
        expect(out.say).not.toBe('Nothing was changed.');
      } else expect(out).toMatchObject({ say: 'Nothing was changed.', changed: [] });
      // Keys are made once: no key of a row or id of a step that is still there has changed, and none is shared.
      expect(new Set(out.draft.rows.map((each) => each.key)).size).toBe(out.draft.rows.length);
      expect(new Set(out.draft.steps.map((each) => each.id)).size).toBe(out.draft.steps.length);
      for (const each of out.draft.rows) if (before(draft, each.key)) expect(each.bindingKey).toBe(before(draft, each.key));
      draft = frozen(out.draft);
    }
    expect(changed).toBeGreaterThan(100);
  });
});

function before(draft: DraftFile, key: string): string | undefined {
  return draft.rows.find((each) => each.key === key)?.bindingKey;
}

describe('"Put back what the file said", for a row', () => {
  it('the name, the place it is found, the part number and the quantity each go back on their own', () => {
    const draft = sheetDraft([[1, 'Fit the memory', 'M321R8GA0BB0-CQKZJ', 'Memory module', 12, 'Tray']], ['Step', 'Instruction', 'Part number', 'Part name', 'Quantity', 'Found in']);
    const changed = after(draft, { type: 'name', row: typed(1), name: 'RAM stick' }, { type: 'found', row: typed(1), found: 'Box 2' }, { type: 'use-all', row: typed(1) });
    expect(row(changed, typed(1))).toMatchObject({ name: 'RAM stick', found: 'Box 2', want: 16, edited: ['name', 'found', 'which', 'qty'] });
    const name = go(changed, { type: 'put-back-file', about: typed(1), field: 'name' });
    expect(name.say).toBe('The name is back as the file had it.');
    expect(row(name.draft, typed(1))).toMatchObject({ name: 'Memory module', found: 'Box 2', edited: ['found', 'which', 'qty'] });
    expect(row(after(changed, { type: 'put-back-file', about: typed(1), field: 'found' }), typed(1)).found).toBe('Tray');
    const qty = go(changed, { type: 'put-back-file', about: typed(1), field: 'qty' });
    expect(qty.say).toBe('The quantity is back as the file had it.');
    // Twelve of sixteen again: which twelve is the author's to say, so the row is open once more.
    expect(row(qty.draft, typed(1))).toMatchObject({ want: 12, by: null, use: { pieces: [] } });
    expect(codes(qty.draft, typed(1))).toEqual(['ROW_QTY_DIFFERS']);
    expect(go(changed, { type: 'put-back-file', about: typed(1), field: 'no-such-field' }).draft).toBe(changed);
    expect(go(changed, { type: 'put-back-file', about: 'guide', field: 'title' }).say).toBe('The name of the guide is back as the file had it.');
  });
});
