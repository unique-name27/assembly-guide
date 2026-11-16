// The second round in the author's layer: a kept row that moved to another step is asked "which
// ones" again; "not in the 3D model" is held against the model by its pieces, its CAD names and its
// names; the name of a guide taken from a plain first line is listed; a revision is said once; and
// "Read the file again" counts new rows on their own, keeps a row that went out of the file at every
// later reading, and leaves the rows the author split off where they stood.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { vocabularyOf } from '../ingest/match';
import { readInstructions } from '../ingest/read';
import { buildGuide } from './build';
import { newDraft, type DraftFile } from './draft';
import { draftRuns } from './draftFile';
import { carryDecisions } from './fromGuide';
import { isReady, openQuestions, worthChecking } from './questions';
import { reduceDraft, type DraftAction } from './reduce';
import { applyAll, draftOfFixture, expectedDir, fixturesDir, intakeOfFile, jsonOf, readers, SEED, sheetDraft, standinModel, textDraft, typed } from './testkit';
import { words } from './words';

const model = standinModel();
const { parts, kinds } = model;
const TODAY = { today: '2026-11-14' };
const worth = (draft: DraftFile) => worthChecking(draft, parts, kinds);
const read = async (text: string, name = 'typed.csv') => {
  const result = await readInstructions(new TextEncoder().encode(text), name, readers, { vocabulary: vocabularyOf(kinds) });
  if (result.state !== 'read') throw new Error(result.note.message);
  return result.intake;
};
/** Every offer of the tool taken: "yes" on each question that has one. */
function allYes(draft: DraftFile): DraftFile {
  let now = draft;
  for (const question of openQuestions(draft, parts, kinds)) {
    const yes = question.answers.find((answer) => answer.id === 'yes');
    if (yes && 'action' in yes && yes.action) now = reduceDraft(now, yes.action, model).draft;
  }
  return now;
}

describe('"Read the file again": a row that stands in another step now', () => {
  const HEAD = 'Step,Instruction,Part number,Part name,Quantity,Torque';
  const before = [HEAD, '1,Seat the processors,PK8071305072902,Processor,2,', ',,SNK-P0088AP4,Heatsink,2,', '2,Fit the lid,,Top lid,1,', ',,MS-0304-ZN,Screw M3 x 4 mm,16,0.6 Nm', '3,Connect the fan cable,,Fan cable,1,'].join('\n');
  // The 16 screws and the 2 heatsinks moved into the fan cable step.
  const after = [HEAD, '1,Seat the processors,PK8071305072902,Processor,2,', '2,Fit the lid,,Top lid,1,', '3,Connect the fan cable,,Fan cable,1,', ',,MS-0304-ZN,Screw M3 x 4 mm,16,0.6 Nm', ',,SNK-P0088AP4,Heatsink,2,'].join('\n');

  it('keeps its kind of part, and is asked "which ones" again when its parts were a choice among more', async () => {
    const decided = allYes(newDraft(await read(before), parts, { ...SEED, name: 'typed.csv' }));
    const screws = decided.rows.find((row) => row.name === 'Screw M3 x 4 mm');
    // The 16 that hold the lid, of the model's 42: a choice made for the step "Fit the lid".
    expect(screws).toMatchObject({ by: 'author', use: { as: 'parts', kind: 'k:pn|MS-0304-ZN', which: 'holds', offered: false } });
    expect(screws?.use?.as === 'parts' && screws.use.pieces.length).toBe(16);

    const carried = carryDecisions(decided, await read(after), parts);
    expect(carried).toMatchObject({ kept: 4, reopened: 1, added: 0, gone: 0 });
    const moved = carried.draft.rows.find((row) => row.name === 'Screw M3 x 4 mm');
    // The kind stays; the pieces are open again; nothing was chosen for the new step.
    expect(moved).toMatchObject({ by: null, bindingKey: screws?.bindingKey, use: { as: 'parts', kind: 'k:pn|MS-0304-ZN', pieces: [], offered: false } });
    expect(moved?.edited).not.toContain('which');
    expect(carried.draft.steps.find((step) => step.title === 'Connect the fan cable')?.rows).toContain(moved?.key);
    expect(openQuestions(carried.draft, parts, kinds).filter((question) => question.row === moved?.key).length).toBe(1);
    expect(isReady(carried.draft, parts, kinds).ready).toBe(false);
    expect(draftRuns(carried.draft, parts)).toBe(true);
  });

  it('a row whose parts are all there are of its kind moves with them, and nothing is asked', async () => {
    const decided = allYes(newDraft(await read(before), parts, { ...SEED, name: 'typed.csv' }));
    const carried = carryDecisions(decided, await read(after), parts);
    const was = decided.rows.find((row) => row.name === 'Heatsink');
    const now = carried.draft.rows.find((row) => row.name === 'Heatsink');
    expect(now).toMatchObject({ by: 'tool', use: was?.use });
    expect(carried.draft.steps.find((step) => step.title === 'Connect the fan cable')?.rows).toContain(now?.key);
  });

  it('the same file again reopens nothing', async () => {
    const decided = allYes(newDraft(await read(before), parts, { ...SEED, name: 'typed.csv' }));
    const carried = carryDecisions(decided, await read(before), parts);
    expect(carried).toMatchObject({ kept: 5, reopened: 0, added: 0, gone: 0 });
    expect(carried.draft.rows.map((row) => row.use)).toEqual(decided.rows.map((row) => row.use));
  });

  it('the stand-in: the 16 lid screws moved into "Connect the fan cable" are asked about, and the guide is not ready', async () => {
    const csv = readFileSync(resolve(fixturesDir, 'steps-clean.csv'), 'utf8');
    const { draft } = await draftOfFixture('steps-clean.csv');
    const decided = applyAll(draft, jsonOf(resolve(expectedDir, 'steps-clean.csv.decisions.json')) as DraftAction[], model);
    expect(isReady(decided, parts, kinds).ready).toBe(true);
    const lines = csv.split('\n');
    const lid = lines.findIndex((line) => line.startsWith(',,,,,MS-0304-ZN,Screw M3 x 4 mm,16,Screw bag B'));
    const fan = lines.findIndex((line) => line.startsWith('7,Cables,Connect the fan cable'));
    expect(lid).toBeGreaterThan(fan);
    expect(fan).toBeGreaterThan(0);
    const [screws] = lines.splice(lid, 1);
    lines.splice(fan + 1, 0, screws ?? '');
    const carried = carryDecisions(decided, await read(lines.join('\n'), 'steps-clean.csv'), parts);
    expect(carried).toMatchObject({ kept: 36, reopened: 1, added: 0, gone: 0 });
    const step = carried.draft.steps.find((each) => each.title === 'Connect the fan cable');
    const moved = carried.draft.rows.find((row) => row.name === 'Screw M3 x 4 mm' && step?.rows.includes(row.key));
    expect(moved).toMatchObject({ by: null, use: { as: 'parts', kind: 'k:pn|MS-0304-ZN' } });
    expect(moved?.use?.as === 'parts' && moved.use.pieces.length === 16 && !moved.use.offered).toBe(false);
    expect(openQuestions(carried.draft, parts, kinds).some((question) => question.row === moved?.key)).toBe(true);
    expect(isReady(carried.draft, parts, kinds).ready).toBe(false);
  });
});

describe('"Read the file again": what is counted, and what stays', () => {
  const csv = readFileSync(resolve(fixturesDir, 'steps-clean.csv'), 'utf8');
  const decidedCsv = async () => {
    const { draft } = await draftOfFixture('steps-clean.csv');
    return applyAll(draft, jsonOf(resolve(expectedDir, 'steps-clean.csv.decisions.json')) as DraftAction[], model);
  };

  it('a new row is counted as new, not as a row that changed; the sentence says so only when there is one', async () => {
    const decided = await decidedCsv();
    const lines = csv.split('\n');
    const first = lines.findIndex((line) => line.startsWith('fitted,,,,,,Case,1'));
    const added = (lines[first] ?? '').replace('Case', 'Washer').replace(',1,', ',4,');
    const carried = carryDecisions(decided, await read([...lines.slice(0, first), added, ...lines.slice(first)].join('\n'), 'steps-clean.csv'), parts);
    expect(carried).toMatchObject({ kept: 37, reopened: 0, added: 1, gone: 0 });
    expect(words.readAgain(carried.kept, carried.reopened, carried.added, carried.gone)).toBe('37 decisions kept. 0 rows changed and need you again. 0 rows are no longer in the file. 1 row is new in the file.');
    expect(words.readAgain(37, 0, 0, 0)).toBe('37 decisions kept. 0 rows changed and need you again. 0 rows are no longer in the file.');
    expect(words.readAgain(1, 1, 2, 1)).toBe('1 decision kept. 1 row changed and needs you again. 1 row is no longer in the file. 2 rows are new in the file.');
  });

  it('a row that went out of the file is kept as left out at every later reading, and counted once', async () => {
    const decided = await decidedCsv();
    const lines = csv.split('\n');
    const gone = lines.findIndex((line) => line.startsWith('fitted,,,,,,Rack rail,2'));
    const without = lines.filter((_, n) => n !== gone).join('\n');
    const first = carryDecisions(decided, await read(without, 'steps-clean.csv'), parts);
    expect(first).toMatchObject({ kept: 36, reopened: 0, added: 0, gone: 1 });
    const rail = first.draft.rows.filter((row) => row.name === 'Rack rail');
    expect(rail.map((row) => [row.use, /^a:\d+$/.test(row.key)])).toEqual([[{ as: 'out' }, true]]);
    // The same file a second and a third time: the rail is still there, left out, and is not counted again.
    const second = carryDecisions(first.draft, await read(without, 'steps-clean.csv'), parts);
    expect(second).toMatchObject({ kept: 36, reopened: 0, added: 0, gone: 0 });
    expect(second.draft.rows.filter((row) => row.name === 'Rack rail')).toEqual(rail);
    const third = carryDecisions(second.draft, await read(without, 'steps-clean.csv'), parts);
    expect(third).toMatchObject({ kept: 36, reopened: 0, added: 0, gone: 0 });
    expect(third.draft.rows.filter((row) => row.name === 'Rack rail')).toEqual(rail);
    expect(draftRuns(third.draft, parts)).toBe(true);
    // The row comes back into the file: it is a new row, asked about afresh (it is never silently "left out", as the row
    // that stood for it was), under the key it had in the guide; and the left-out row that stood for it is gone.
    const back = carryDecisions(third.draft, await read(csv, 'steps-clean.csv'), parts);
    expect(back).toMatchObject({ kept: 36, reopened: 0, added: 1, gone: 0 });
    const was = decided.rows.find((row) => row.name === 'Rack rail');
    expect(back.draft.rows.filter((row) => row.name === 'Rack rail').map((row) => [row.key, row.bindingKey, row.use?.as ?? 'open', row.by])).toEqual([[was?.key, was?.bindingKey, 'open', null]]);
    expect(back.draft.rows.length).toBe(decided.rows.length);
    expect(openQuestions(back.draft, parts, kinds).some((question) => question.row === was?.key)).toBe(true);
    // Once the author answers as before, the guide is the guide it was.
    const again = applyAll(back.draft, (jsonOf(resolve(expectedDir, 'steps-clean.csv.decisions.json')) as DraftAction[]).filter((action) => 'row' in action && action.row === was?.key), model);
    expect(isReady(again, parts, kinds).ready).toBe(true);
    expect(buildGuide(again, parts, 'final', TODAY).guide).toEqual(buildGuide(decided, parts, 'final', TODAY).guide);
  });

  it('a row the author added to a step that is no longer in the file is kept as left out, and counted', async () => {
    const decided = await decidedCsv();
    const step = decided.steps.find((each) => each.title.startsWith('Fit the air cover'));
    if (!step) throw new Error('no such step');
    const mine = applyAll(decided, [{ type: 'add-row', step: step.id, name: 'Foam strip' }], model);
    const key = mine.rows.find((row) => row.name === 'Foam strip')?.key ?? '';
    expect(key).toMatch(/^a:/);
    const lines = csv.split('\n').filter((line) => !line.startsWith('9,Air cover and GPUs,Fit the air cover'));
    const carried = carryDecisions(mine, await read(lines.join('\n'), 'steps-clean.csv'), parts);
    // Gone: the air cover (a row of the file) and the strip (the author's row, whose step went with it).
    expect(carried.gone).toBe(2);
    expect(carried.draft.rows.find((row) => row.key === key)).toMatchObject({ name: 'Foam strip', use: { as: 'out' }, by: 'author' });
    expect(draftRuns(carried.draft, parts)).toBe(true);
  });

  for (const name of ['bom-messy.csv', 'bom-clean.xlsx']) {
    it(`${name}: the same file again gives the same guide, name for name in the same order (rows that were split off stay where they stood)`, async () => {
      const { draft } = await draftOfFixture(name);
      const decided = applyAll(draft, jsonOf(resolve(expectedDir, `${name.replace(/\.(csv|xlsx)$/, '')}.decisions.json`)) as DraftAction[], model);
      expect(decided.rows.some((row) => row.splitOf !== undefined)).toBe(true);
      const same = await intakeOfFile(resolve(fixturesDir, name), name, kinds);
      const again = carryDecisions(decided, same, parts);
      expect(again).toMatchObject({ reopened: 0, added: 0, gone: 0 });
      expect(again.draft.rows.map((row) => row.key)).toEqual(decided.rows.map((row) => row.key));
      const before = buildGuide(decided, parts, 'final', TODAY).guide;
      const after = buildGuide(again.draft, parts, 'final', TODAY).guide;
      expect(Object.keys(after.bindings)).toEqual(Object.keys(before.bindings));
      expect(JSON.stringify(after)).toBe(JSON.stringify(before));
    });
  }
});

describe('a row the file marks "not in the 3D model", held against the model', () => {
  const HEADINGS = ['Step', 'Instruction', 'Part number', 'Part name', 'Quantity', 'Name in the CAD file', 'Not in the 3D model'];

  it('a ready-built piece carries its number on the piece: the line counts the pieces, not the parts inside them', () => {
    const draft = sheetDraft([[1, 'Push in the GPU modules', '900-21010-0040', 'GPU module', 8, '', 'yes']], HEADINGS);
    expect(draft.rows[0]).toMatchObject({ use: { as: 'noShape', qty: 8 }, by: 'tool' });
    // (No part of the model has this number of its own: it is the number of the ready-built module.)
    expect(parts.parts.some((part) => part.pn === '900-21010-0040')).toBe(false);
    expect(worth(draft).filter((each) => each.code === 'NOSHAPE_BUT_IN_MODEL')).toEqual([
      { code: 'NOSHAPE_BUT_IN_MODEL', message: 'Your file says "GPU module" is not in the 3D model, but the model has 8 parts with this part number (900-21010-0040).', step: draft.steps[0]?.id, row: typed(1) },
    ]);
  });

  it('a row whose "Name in the CAD file" cell, or whose own name, is exactly the model\'s gets the line too', () => {
    const draft = sheetDraft(
      [
        [1, 'Close the lid', '', 'Lid', 1, 'TOP-LID', 'yes'],
        [2, 'Close the lid again', '', 'Top lid', 1, '', 'yes'],
        [3, 'Put on the paste', '', 'Thermal paste', 1, '', 'syringe'],
        [4, 'Stick on the label', '', 'Warranty label', 1, 'NO-SUCH-NAME', 'yes'],
      ],
      HEADINGS,
    );
    expect(draft.rows.map((row) => row.use?.as)).toEqual(['noShape', 'noShape', 'noShape', 'noShape']);
    expect(worth(draft).filter((each) => each.code === 'NOSHAPE_BUT_IN_MODEL')).toEqual([
      { code: 'NOSHAPE_BUT_IN_MODEL', message: 'Your file says "Lid" is not in the 3D model, but the model has 1 part called TOP-LID.', step: draft.steps[0]?.id, row: typed(1) },
      { code: 'NOSHAPE_BUT_IN_MODEL', message: 'Your file says "Top lid" is not in the 3D model, but the model has 1 part called TOP-LID.', step: draft.steps[1]?.id, row: typed(2) },
    ]);
  });

  it('the numbers of loose parts are counted as before', () => {
    const draft = sheetDraft(
      [
        [1, 'Fit the heatsinks', 'SNK-P0088AP4', 'Heatsink', 2, '', 'yes'],
        [2, 'Fit the screws', 'ms-0304-zn rev b', 'Screw M3 x 4 mm', 42, '', 'bag'],
      ],
      HEADINGS,
    );
    expect(worth(draft).filter((each) => each.code === 'NOSHAPE_BUT_IN_MODEL').map((each) => each.message)).toEqual([
      'Your file says "Heatsink" is not in the 3D model, but the model has 2 parts with this part number (SNK-P0088AP4).',
      'Your file says "Screw M3 x 4 mm" is not in the 3D model, but the model has 42 parts with this part number (ms-0304-zn rev b).',
    ]);
  });
});

describe('the name of a guide read from pasted text', () => {
  it('a plain first line is used, and "Worth checking" names the paragraph it came from', () => {
    const draft = textDraft('ACME confidential - J. Smith\n\n1. Fit the top lid.\n2. Fit both heatsinks.');
    expect(draft.title).toBe('ACME confidential - J. Smith');
    expect(worth(draft).filter((each) => each.code === 'TITLE_FROM_LABEL')).toEqual([
      { code: 'TITLE_FROM_LABEL', message: 'The name of this guide was read from paragraph 1, which says "ACME confidential - J. Smith" and is not a "Title:" line. Change it under "About this guide" if people should read another name.' },
    ]);
    // Once the author types a name, nothing more is said.
    const named = applyAll(draft, [{ type: 'about', title: '4U server' }], model);
    expect(worth(named).map((each) => each.code)).not.toContain('TITLE_FROM_LABEL');
  });

  it('a "Title:" line is the name, and nothing is said about it', () => {
    const draft = textDraft('Title: 4U server\n\n1. Fit the top lid.\n2. Fit both heatsinks.');
    expect(draft.title).toBe('4U server');
    expect(worth(draft).map((each) => each.code)).not.toContain('TITLE_FROM_LABEL');
    expect(openQuestions(draft, parts, kinds).map((question) => question.code)).not.toContain('GUIDE_NO_TITLE');
  });
});

describe('a part number with a revision the model does not have', () => {
  it('is said once in "Worth checking": by the line that says how the number differs', () => {
    const draft = applyAll(
      sheetDraft([
        [1, 'Fit the heatsinks', 'SNK-P0088AP4 Rev C', 'Heatsink', 2],
        [2, 'Seat the processors', 'P/N: PK8071305072902', 'Processor', 2],
      ]),
      [{ type: 'about', title: 'Server' }],
      model,
    );
    const lines = worth(draft).filter((each) => each.code.startsWith('PN_'));
    expect(lines.map((each) => [each.code, each.row])).toEqual([
      ['PN_REVISION', typed(1)],
      ['PN_WRITTEN_OTHERWISE', typed(2)],
    ]);
  });

  it('a number that is simply another part\'s is still said by the checker', () => {
    const heatsinks = kinds.find((kind) => kind.pn === 'SNK-P0088AP4' && kind.inside === null);
    const draft = applyAll(sheetDraft([[1, 'Fit the heatsinks', 'XX-9999', 'Heatsink', 2]]), [{ type: 'bind', row: typed(1), kind: heatsinks?.id ?? '', pn: 'file' }], model);
    expect(draft.rows[0]).toMatchObject({ pn: 'XX-9999', use: { as: 'parts' } });
    expect(worth(draft).filter((each) => each.code.startsWith('PN_')).map((each) => each.code)).toEqual(['PN_DIFFERS']);
  });
});
