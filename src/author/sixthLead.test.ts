// The lead's fixes after the check of the sixth round, in the author's layer: each sentence pasted as a step, through the draft
// and its open questions to the guide that is built. Kind A writes nothing and offers nothing for one press; kind B holds the
// reading back until "keep" is pressed; an ordinary step is in the guide with nothing asked. (src/ingest/sixthLead.test.ts
// holds the readers to the same lists.)
import { describe, expect, it } from 'vitest';
import { LEAD_A, LEAD_B, LEAD_READ, PARTICIPLE_NOT_THIS_STEP, PASSIVE_IN_A_CLAUSE, SELF_WARNED, WARNED_AGAINST } from '../ingest/torqueForms';
import { buildGuide } from './build';
import { openQuestions, STEP_TORQUE, STEP_TORQUE_CHECK, type Question } from './questions';
import { reduceDraft, type DraftAction } from './reduce';
import { sheetDraft, standinModel, textDraft } from './testkit';

const model = standinModel();
const { parts, kinds } = model;
const pasted = (text: string) => textDraft(`Title: Server\n\n1. ${text}\n2. Fit the top lid.`);
type Draft = ReturnType<typeof textDraft>;
const torqueQuestions = (draft: Draft): Question[] => openQuestions(draft, parts, kinds).filter((question) => question.code === STEP_TORQUE || question.code === STEP_TORQUE_CHECK);
const press = (draft: Draft, action: DraftAction | undefined): Draft => {
  if (!action) throw new Error('this answer has nothing to press');
  const out = reduceDraft(draft, action, model);
  if (out.draft === draft) throw new Error(`this changed nothing: ${JSON.stringify(action)}`);
  return out.draft;
};
const torques = (draft: Draft) => draft.steps.map((step) => step.torque.map((torque) => [torque.value, torque.unit, torque.note ?? null]));
const built = (draft: Draft) => buildGuide(draft, parts, 'final').guide.steps.map((step) => (step.torque ?? []).map((torque) => [torque.value, torque.unit, torque.note ?? null]));

describe('kind A, through to the guide: nothing written, nothing built, nothing kept with one press', () => {
  it.each([
    ['the forty passives whose thing is a whole clause', PASSIVE_IN_A_CLAUSE],
    ['the lead\'s own list', LEAD_A],
    ['the sentences that warn against the value', WARNED_AGAINST],
    ['the self check\'s warned sentences', SELF_WARNED],
  ] as const)('%s', (_name, list) => {
    for (const text of list) {
      const draft = pasted(text);
      const asked = torqueQuestions(draft);
      expect([torques(draft), built(draft)], text).toEqual([[[], []], [[], []]]);
      expect(asked.map((question) => question.code), text).toEqual([STEP_TORQUE]);
      expect(asked[0]?.check, text).toBeUndefined();
      expect(asked[0]?.answers.map((answer) => answer.id).includes('keep'), text).toBe(false);
    }
  });

  it('a participle behind a fastener this step does not put in: asked, never a self check, and nothing in the guide', () => {
    for (const text of PARTICIPLE_NOT_THIS_STEP) {
      const draft = pasted(text);
      const asked = torqueQuestions(draft);
      expect([torques(draft), built(draft)], text).toEqual([[[], []], [[], []]]);
      expect(asked.length, text).toBeGreaterThan(0);
      expect(asked.some((question) => question.check?.self === true), text).toBe(false);
    }
  });
});

describe('kind B, through to the guide: held back until "keep" is pressed', () => {
  it.each(LEAD_B.map(([text, reading, other]) => [text, reading, other] as const))('%s', (text, reading, other) => {
    const draft = pasted(text);
    expect([torques(draft), built(draft)]).toEqual([[[], []], [[], []]]);
    const asked = torqueQuestions(draft);
    expect(asked.map((question) => [question.code, question.check?.other, question.check?.self])).toEqual([[STEP_TORQUE_CHECK, other, undefined]]);
    expect(asked[0]?.message).toContain(`"${other}"`);
    const kept = press(draft, asked[0]?.answers.find((answer) => answer.id === 'keep')?.action);
    const value = [reading[0], reading[1], reading[2] ?? null];
    expect([torques(kept), torqueQuestions(kept), built(kept)]).toEqual([[[value], []], [], [[value], []]]);
  });
});

describe('the words of the cards (the verifier\'s small findings)', () => {
  const HEAD = ['Step', 'Instruction', 'Part number', 'Part name', 'Quantity'];
  const row = (step: number, ...cells: string[]) => [step, `Tighten ${step}`, 'SNK-P0088AP4', 'Heatsink', 2, ...cells];

  it('a: a cell with a number only, under "Torque (Nm)": quoted as written with its column named, never as "0.6 Nm"', () => {
    const draft = sheetDraft([row(1, '0.6', '90'), row(2, '0.6', '')], [...HEAD, 'Torque (Nm)', 'Angle']);
    const asked = torqueQuestions(draft);
    expect(asked.map((question) => [question.code, question.check?.sentence, question.check?.heading, question.check?.unitHeading])).toEqual([[STEP_TORQUE_CHECK, '0.6', 'Torque (Nm)', undefined]]);
    expect(asked[0]?.message).toBe('Your file, column "Torque (Nm)": "0.6". Read as: Tighten to 0.6 N·m (5.3 lbf·in). The step also says: "Angle: 90". Does that change the torque?');
    expect(asked[0]?.message).not.toContain('"0.6 Nm"');
    // The reader's own note says the same: the cell as written, and its column.
    expect(draft.intake?.notes.find((note) => note.code === 'TORQUE_CHECK')?.message).toMatch(/^"0\.6" in the column "Torque \(Nm\)" was read as /);
    // A cell that names its own unit is quoted as before, with no column.
    const own = torqueQuestions(sheetDraft([row(1, '0.6 Nm', '90')], [...HEAD, 'Torque', 'Angle']))[0];
    expect([own?.check?.sentence, own?.check?.heading, own?.message.startsWith('Your file: "0.6 Nm".')]).toEqual(['0.6 Nm', undefined, true]);
  });

  it('a: the unit from a unit column is named as that column', () => {
    const asked = torqueQuestions(sheetDraft([row(1, '0.6', 'Nm', '90')], [...HEAD, 'Torque', 'Unit', 'Angle']));
    expect(asked.map((question) => [question.code, question.check?.sentence, question.check?.heading, question.check?.unitHeading])).toEqual([[STEP_TORQUE_CHECK, '0.6', 'Torque', 'Unit']]);
  });

  it('b: a torque to type whose sentence may not be about tightening is marked, so that its card is headed "A torque, or not?"', () => {
    const asked = torqueQuestions(pasted('The thread strips at 1.2 Nm.'));
    expect(asked.map((question) => [question.code, question.mayNotBeTorque, question.answers[0]?.label])).toEqual([[STEP_TORQUE, true, 'No torque from this sentence']]);
  });

  it('c: kind B\'s answer that writes no torque has kind A\'s name: "No torque from this sentence", in a sheet "No torque from this cell"', () => {
    const text = torqueQuestions(pasted('Tighten the screws to 0.6 Nm. Do not overtighten.'))[0];
    expect([text?.code, text?.answers.map((answer) => answer.label)]).toEqual([STEP_TORQUE_CHECK, ['Keep 0.6 N·m (5.3 lbf·in)', 'Use this value instead', 'No torque from this sentence']]);
    const cell = torqueQuestions(sheetDraft([row(1, '0.6', '90')], [...HEAD, 'Torque (Nm)', 'Angle']))[0];
    expect(cell?.answers.map((answer) => answer.label)).toEqual(['Keep 0.6 N·m (5.3 lbf·in)', 'Use this value instead', 'No torque from this cell']);
    expect(cell?.answers[2]?.tells).toBe('The guide will show no torque from it.');
  });
});

describe('ordinary steps, through to the guide: read with nothing asked', () => {
  it.each(LEAD_READ.map(([text, value]) => [text, value] as const))('%s', (text, value) => {
    const draft = pasted(text);
    const each = [value[0], value[1], value[2] ?? null];
    expect([torques(draft), torqueQuestions(draft), built(draft)]).toEqual([[[each], []], [], [[each], []]]);
  });
});
