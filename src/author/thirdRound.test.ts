// The third round in the author's layer: on "Read the file again", a row the file changed is
// counted as needing the author only when it ends with something open. One that the tool settled
// by itself is counted as kept.
import { describe, expect, it } from 'vitest';
import { vocabularyOf } from '../ingest/match';
import { readInstructions } from '../ingest/read';
import { newDraft, type DraftFile } from './draft';
import { carryDecisions } from './fromGuide';
import { isReady, openQuestions } from './questions';
import { reduceDraft } from './reduce';
import { readers, SEED, standinModel } from './testkit';
import { words } from './words';

const model = standinModel();
const { parts, kinds } = model;
const read = async (text: string) => {
  const result = await readInstructions(new TextEncoder().encode(text), 'typed.csv', readers, { vocabulary: vocabularyOf(kinds) });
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

describe('"Read the file again": a row the file changed', () => {
  const HEAD = 'Step,Instruction,Part number,Part name,Quantity,Arrives fitted';
  // The six fans arrive fitted: all there are of their kind.
  const before = [HEAD, '1,Seat the processors,PK8071305072902,Processor,2,', ',,SNK-P0088AP4,Heatsink,2,', '2,Fit the lid,,Top lid,1,', ',,FAN-0218L4,Fan,6,yes'].join('\n');
  // Now the file says they are fitted in step 2.
  const after = [HEAD, '1,Seat the processors,PK8071305072902,Processor,2,', ',,SNK-P0088AP4,Heatsink,2,', '2,Fit the lid,,Top lid,1,', ',,FAN-0218L4,Fan,6,'].join('\n');

  it('that the tool settles by itself is counted as kept, and the sentence does not say it needs the author', async () => {
    const decided = allYes(newDraft(await read(before), parts, { ...SEED, name: 'typed.csv' }));
    const carried = carryDecisions(decided, await read(after), parts);
    const fans = carried.draft.rows.find((row) => row.name === 'Fan');
    // The cell that decides where the row stands changed, so the row was read afresh; all six fans are its parts, and nothing is open.
    expect(fans?.by).not.toBeNull();
    expect(openQuestions(carried.draft, parts, kinds).filter((question) => question.row === fans?.key)).toEqual([]);
    expect(carried).toMatchObject({ kept: 4, reopened: 0, added: 0, gone: 0 });
    expect(words.readAgain(carried.kept, carried.reopened, carried.added, carried.gone)).not.toContain('needs you again');
  });

  it('that ends with something open is counted as needing the author', async () => {
    const decided = allYes(newDraft(await read(before), parts, { ...SEED, name: 'typed.csv' }));
    // The heatsink row names a part number the model does not have.
    const carried = carryDecisions(decided, await read(after.replace('SNK-P0088AP4,Heatsink', 'ZZ-0000-QQ,Heatsink bracket')), parts);
    const row = carried.draft.rows.find((each) => each.name === 'Heatsink bracket');
    expect(row?.by).toBeNull();
    expect(carried.reopened).toBeGreaterThanOrEqual(1);
    expect(isReady(carried.draft, parts, kinds).ready).toBe(false);
  });
});
