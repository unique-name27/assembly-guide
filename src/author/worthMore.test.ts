// What the author is now told or asked, where the tool used to decide alone: a guide's name taken
// from a "Name:" line, a row the file marks "not in the 3D model" whose number IS in the model, a
// part number with a revision, a count of 0, "yes" on a row with two equal answers, and the place
// in the file of a row that was split off another.
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { gridFromRows } from '../ingest/grid';
import { findHeader, mapColumns } from '../ingest/headers';
import { readStepSheet } from '../ingest/stepSheet';
import type { GuideFile } from '../schema/guide';
import { buildGuide } from './build';
import { newDraft } from './draft';
import { isReady, openQuestions, worthChecking } from './questions';
import { reduceDraft, type DraftAction } from './reduce';
import { applyAll, draftOfFixture, expectedDir, jsonOf, SEED, sheetDraft, standinModel, textDraft, typed } from './testkit';

const model = standinModel();
const { parts, kinds } = model;
const worth = (draft: Parameters<typeof worthChecking>[0]) => worthChecking(draft, parts, kinds);
const codes = (draft: Parameters<typeof worthChecking>[0]) => worth(draft).map((each) => each.code);

describe('the name of the guide, taken from a line that is not a "Title:" line', () => {
  const draftOf = (above: readonly string[]) => {
    const grid = gridFromRows([...above.map((line) => [line]), ['Step', 'Instruction', 'Part number', 'Part name', 'Quantity'], ['1', 'Fit the fans', 'FAN-0218L4', 'Fan', '6']], { sheet: 'Steps' });
    const header = findHeader(grid);
    if (!header) throw new Error('no heading row');
    return newDraft(readStepSheet(grid, mapColumns(grid, header, 'steps'), { name: 'typed.xlsx', type: 'xlsx' }), parts, { ...SEED, name: 'typed.xlsx' });
  };

  it('is used, and "Worth checking" names the line it came from', () => {
    const draft = draftOf(['Name: Internal price list']);
    expect(draft.title).toBe('Internal price list');
    expect(worth(draft).filter((each) => each.code === 'TITLE_FROM_LABEL')).toEqual([
      { code: 'TITLE_FROM_LABEL', message: 'The name of this guide was read from sheet "Steps", row 1, which says "Name: Internal price list" and is not a "Title:" line. Change it under "About this guide" if people should read another name.' },
    ]);
    // It holds nothing up, and it goes once the author has typed the name.
    expect(openQuestions(draft, parts, kinds).some((question) => question.code === 'GUIDE_NO_TITLE')).toBe(false);
    const named = applyAll(draft, [{ type: 'about', title: '4U server' }], model);
    expect(codes(named)).not.toContain('TITLE_FROM_LABEL');
  });

  it('a "Title:" line wins, and then nothing is said', () => {
    const draft = draftOf(['Name: Internal price list', 'Title: 4U server']);
    expect(draft.title).toBe('4U server');
    expect(codes(draft)).not.toContain('TITLE_FROM_LABEL');
    expect(JSON.stringify(buildGuide(draft, parts, 'preview').guide)).not.toContain('price list');
  });
});

describe('a row the file marks "not in the 3D model"', () => {
  const HEADINGS = ['Step', 'Instruction', 'Part number', 'Part name', 'Quantity', 'Not in the 3D model'];

  it('whose part number IS one of the model\'s: "Worth checking" says how many parts the model has with it', () => {
    const draft = sheetDraft(
      [
        [1, 'Fit the heatsinks', 'SNK-P0088AP4', 'Heatsink', 2, 'yes'],
        [2, 'Fit the screws', 'MS-0304-ZN', 'Screw M3 x 4 mm', 42, 'bag'],
        [3, 'Put on the paste', 'TP-100', 'Thermal paste', 1, 'syringe'],
        [4, 'Fit the fans', 'FAN-0218L4', 'Fan', 6, ''],
      ],
      HEADINGS,
    );
    // The file's word is taken: the tool does not overrule it.
    expect(draft.rows.map((row) => [row.use?.as, row.by])).toEqual([
      ['noShape', 'tool'],
      ['noShape', 'tool'],
      ['noShape', 'tool'],
      ['parts', 'tool'],
    ]);
    expect(worth(draft).filter((each) => each.code === 'NOSHAPE_BUT_IN_MODEL')).toEqual([
      { code: 'NOSHAPE_BUT_IN_MODEL', message: 'Your file says "Heatsink" is not in the 3D model, but the model has 2 parts with this part number (SNK-P0088AP4).', step: draft.steps[0]?.id, row: typed(1) },
      { code: 'NOSHAPE_BUT_IN_MODEL', message: 'Your file says "Screw M3 x 4 mm" is not in the 3D model, but the model has 42 parts with this part number (MS-0304-ZN).', step: draft.steps[1]?.id, row: typed(2) },
    ]);
  });

  it('a row the author made shapeless, and one whose number the model does not have, are not mentioned', () => {
    const draft = sheetDraft([[1, 'Fit the heatsinks', 'SNK-P0088AP4', 'Heatsink', 2, '']], HEADINGS);
    const mine = applyAll(draft, [{ type: 'no-shape', row: typed(1), qty: 2 }], model);
    expect(mine.rows[0]?.use).toEqual({ as: 'noShape', qty: 2 });
    expect(codes(mine)).not.toContain('NOSHAPE_BUT_IN_MODEL');
  });
});

describe('a part number that is the model\'s, written another way', () => {
  const draft = sheetDraft([
    [1, 'Fit the lid screws', 'ms 0304 zn', 'Screw', 42],
    [2, 'Fit the heatsinks', 'SNK-P0088AP4 Rev C', 'Heatsink', 2],
    [3, 'Seat the processors', 'P/N: PK8071305072902', 'Processor', 2],
    [4, 'Fit the fans', 'fan-0218l4', 'Fan', 6],
  ]);

  it('upper and lower case, spaces and dashes alone: the model\'s spelling is taken, with no press', () => {
    expect(draft.rows[0]).toMatchObject({ pn: 'MS-0304-ZN', pnFrom: 'file', by: 'tool', edited: [] });
    expect(draft.rows[3]).toMatchObject({ pn: 'FAN-0218L4', pnFrom: 'file', by: 'tool', edited: [] });
  });

  it('a revision the model\'s number does not have: the part is matched, the number stays as the file wrote it, and "Worth checking" says so', () => {
    const row = draft.rows[1];
    expect(row).toMatchObject({ pn: 'SNK-P0088AP4 Rev C', pnFrom: 'file', by: 'tool', said: { pn: 'SNK-P0088AP4 Rev C' } });
    expect(row?.use).toMatchObject({ as: 'parts', how: 'pn' });
    expect(row?.use?.as === 'parts' && row.use.pieces.length).toBe(2);
    expect(worth(draft).filter((each) => each.code === 'PN_REVISION')).toEqual([
      { code: 'PN_REVISION', message: 'Your file names a revision, "SNK-P0088AP4 Rev C". The model\'s number, SNK-P0088AP4, has none. The guide shows the number as your file wrote it.', step: draft.steps[1]?.id, row: typed(2) },
    ]);
    const guide = buildGuide(applyAll(draft, [{ type: 'rest-fitted' }, { type: 'about', title: 'Server' }], model), parts, 'final').guide;
    expect(Object.values(guide.bindings).map((binding) => binding.pn)).toEqual(['MS-0304-ZN', 'SNK-P0088AP4 Rev C', 'P/N: PK8071305072902', 'FAN-0218L4']);
  });

  it('a label in front is kept as written too, and said', () => {
    expect(draft.rows[2]).toMatchObject({ pn: 'P/N: PK8071305072902', by: 'tool' });
    expect(worth(draft).filter((each) => each.code === 'PN_WRITTEN_OTHERWISE').map((each) => each.message)).toEqual(['Your file writes this part number as "P/N: PK8071305072902". The model has PK8071305072902. The guide shows it as your file wrote it.']);
  });

  it('once the author takes the model\'s number, nothing more is said', () => {
    const taken = applyAll(draft, [{ type: 'pn', row: typed(2), use: 'model' }], model);
    expect(taken.rows[1]).toMatchObject({ pn: 'SNK-P0088AP4', pnFrom: 'model' });
    expect(codes(taken)).not.toContain('PN_REVISION');
  });

  it('a row the author matches by hand keeps its revision as well', () => {
    const asked = sheetDraft([[1, 'Fit the heatsinks', 'SNK-P0088AP4 Rev C', 'Processor', 2]]);
    expect(asked.rows[0]?.use).toBeNull();
    const heatsinks = kinds.find((kind) => kind.pn === 'SNK-P0088AP4' && kind.inside === null);
    const bound = applyAll(asked, [{ type: 'bind', row: typed(1), kind: heatsinks?.id ?? '' }], model);
    expect(bound.rows[0]).toMatchObject({ pn: 'SNK-P0088AP4 Rev C', pnFrom: 'file' });
  });
});

describe('a count of 0 in pasted text', () => {
  it('asks for the number with the "no parts at all" sentence, and never offers to choose 0', () => {
    const draft = textDraft('Fit the server\n\n1. Install 0 screws (P/N MS-0304-ZN).');
    const row = draft.rows[0];
    expect(row?.want).toBeNull();
    const asked = openQuestions(draft, parts, kinds).filter((question) => question.row === row?.key);
    expect(asked.map((question) => [question.code, question.message])).toEqual([['ROW_VALUE', '"0" is no parts at all. Type the number, or leave this row out.']]);
    expect(JSON.stringify(openQuestions(draft, parts, kinds))).not.toContain('Choose 0 of');
  });

  it('a draft that already holds a quantity of 0 (made before, or edited by hand) is asked the same way', () => {
    const made = sheetDraft([[1, 'Fit the screws', 'MS-0304-ZN', 'Screw M3 x 4 mm', 9]]);
    const zero = { ...made, rows: made.rows.map((row) => ({ ...row, want: 0, said: { ...row.said, qty: 0 } })) };
    const asked = openQuestions(zero, parts, kinds).filter((question) => question.row === typed(1));
    expect(asked.map((question) => [question.code, question.message, question.answers.map((answer) => answer.label)])).toEqual([['ROW_VALUE', '"0" is no parts at all. Type the number, or leave this row out.', ['Use this', 'Leave this row out']]]);
    // Typing the number settles it.
    const typedIn = applyAll(zero, [{ type: 'set-qty', row: typed(1), qty: 9 }], model);
    expect(openQuestions(typedIn, parts, kinds).filter((question) => question.row === typed(1)).map((question) => question.code)).not.toContain('ROW_VALUE');
  });
});

describe('"yes" on a row where two parts fit equally well', () => {
  it('changes nothing: there is no one suggestion to say yes to', () => {
    const draft = sheetDraft([[1, 'Fit the brackets', '', 'Bracket', 2]]);
    expect(draft.rows[0]?.match.tie).toBe(true);
    const out = reduceDraft(draft, { type: 'yes', row: typed(1) }, model);
    expect(out.draft).toBe(draft);
    expect(out.say).toBe('Nothing was changed.');
    // The answers the question itself gives still work.
    const question = openQuestions(draft, parts, kinds).find((each) => each.row === typed(1));
    const first = question?.answers[0]?.action;
    expect(question?.code).toBe('ROW_UNSURE');
    expect(first?.type).toBe('bind');
    if (first) expect(reduceDraft(draft, first, model).draft.rows[0]?.use).toMatchObject({ as: 'parts' });
  });

  it('"yes" on a row with one suggestion still takes it', () => {
    const draft = sheetDraft([[1, 'Close the lid', '', 'Lid', 1]]);
    expect(draft.rows[0]).toMatchObject({ use: null, match: { tie: false } });
    expect(reduceDraft(draft, { type: 'yes', row: typed(1) }, model).draft.rows[0]?.use).toMatchObject({ as: 'parts' });
  });
});

describe('a row split off a row of the file', () => {
  it('says in the finished guide where it stood in the file: the place of the row it was split off', async () => {
    for (const [file, name] of [
      ['bom-clean.xlsx', 'bom-clean'],
      ['bom-messy.csv', 'bom-messy'],
    ] as const) {
      const { draft } = await draftOfFixture(file);
      const done = applyAll(draft, jsonOf(resolve(expectedDir, `${name}.decisions.json`)) as DraftAction[], model);
      expect(isReady(done, parts, kinds).ready).toBe(true);
      const split = done.rows.filter((row) => row.splitOf !== undefined && row.use?.as !== 'out');
      expect(split.length, name).toBeGreaterThanOrEqual(4);
      const guide = buildGuide(done, parts, 'final', { today: '2026-11-14' }).guide as GuideFile & { bindings: Record<string, { _source?: { where?: string } }> };
      for (const row of split) {
        const parent = done.intake?.lines.find((line) => line.key === row.splitOf);
        expect(guide.bindings[row.bindingKey]?._source?.where, `${name}: ${row.bindingKey}`).toBe(parent?.at.place);
      }
      // Every name and every item of the guide now has its place in the file.
      for (const [key, binding] of Object.entries(guide.bindings)) expect(binding._source?.where, `${name}: ${key}`).toMatch(/row \d+/);
      for (const step of guide.steps) for (const item of step.items as { use: string; _source?: { where?: string } }[]) expect(item._source?.where, `${name}: ${step.id} ${item.use}`).toMatch(/row \d+/);
    }
  });

  it('"The other 2 are not in the 3D model" and "Make 2 rows" also remember the row they came from', () => {
    const draft = sheetDraft([
      [1, 'Fit the heatsinks', 'SNK-P0088AP4', 'Heatsink', 3],
      [2, 'Connect the cables', 'CBL-PWEX-1040', 'GPU power cable', 2],
    ]);
    const rest = applyAll(draft, [{ type: 'rest-no-shape', row: typed(1) }], model);
    expect(rest.rows.filter((row) => row.name === 'Heatsink').map((row) => [row.key.startsWith('a:'), row.splitOf])).toEqual([
      [false, undefined],
      [true, typed(1)],
    ]);
    const cables = applyAll(draft, [{ type: 'split-cables', row: typed(2) }], model);
    expect(cables.rows.filter((row) => row.name === 'GPU power cable').map((row) => row.splitOf)).toEqual([undefined, typed(2)]);
  });
});
