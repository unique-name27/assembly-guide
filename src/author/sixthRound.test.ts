// The sixth round in the author's layer: what the readers decide reaches the draft, its questions and the guide that is built.
// The self check (a question of kind B about the torque's own sentence alone), the mark "may not be the torque to tighten to"
// on a question of kind A with the safe answer first and no unit, one question for one odd sentence, a short line straight
// under a step, a text that is not read as English, and the columns that go with the torque: each through a pasted text or a
// typed sheet to the draft, the open questions and the finished guide.
import { describe, expect, it } from 'vitest';
import { buildGuide } from './build';
import { isReady, openQuestions, STEP_TORQUE, STEP_TORQUE_CHECK, type Question } from './questions';
import { reduceDraft, type DraftAction } from './reduce';
import { sheetDraft, standinModel, textDraft } from './testkit';

const model = standinModel();
const { parts, kinds } = model;
/** Plain words before the first step, so that a short pasted text reads as English. */
const FILLER = Array.from({ length: 12 }, () => 'It is the place in the text for the start of the steps, and all of it is in the words of it.').join(' ');
const pasted = (...steps: string[]) => textDraft(['Guide', '', FILLER, '', ...steps.map((step, index) => `Step ${index + 1}: ${step}`)].join('\n'));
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

describe('N2, the self check: a question of kind B about the torque\'s own sentence alone', () => {
  it.each([
    ['Tighten the screws finger-tight, then to 0.6 Nm.', [0.6, 'Nm', null]],
    ['Tighten the nuts a little at a time to 0.9 Nm.', [0.9, 'Nm', null]],
    ['Tighten the lid screws finger-tight, then to max. 0.8 Nm.', [0.8, 'Nm', 'max.']],
  ] as [string, [number, string, string | null]][])('%s', (text, value) => {
    const draft = pasted(`Close the lid. ${text}`, 'Fit the fan.');
    // Before the answer: no torque in the step and none in the guide, and the guide is not ready.
    expect(torques(draft)).toEqual([[], []]);
    expect(built(draft)).toEqual([[], []]);
    expect(isReady(draft, parts, kinds).ready).toBe(false);
    const asked = torqueQuestions(draft);
    expect(asked.map((question) => question.code)).toEqual([STEP_TORQUE_CHECK]);
    const question = asked[0];
    // The question says it is the self check: `check.self` is true, and it names no other sentence.
    expect(question?.check).toEqual({ reading: value[2] !== null ? { value: value[0], unit: value[1], note: value[2] } : { value: value[0], unit: value[1] }, sentence: text.replace(/\.$/, ''), other: '', self: true });
    expect(question?.unit).toBe(value[1]);
    expect(question?.message).toContain(`"${text.replace(/\.$/, '')}"`);
    expect(question?.message).toContain('Is that right?');
    expect(question?.message).not.toContain('""');
    // Its first answer keeps the reading, exactly as it was read; then: another value, or no torque.
    expect(question?.answers.map((answer) => answer.id)).toEqual(['keep', 'value', 'remove']);
    const kept = press(draft, question?.answers[0]?.action);
    expect(torques(kept)).toEqual([[value], []]);
    expect(torqueQuestions(kept)).toEqual([]);
    expect(built(kept)).toEqual([[value], []]);
    const removed = press(draft, question?.answers[2]?.action);
    expect(torques(removed)).toEqual([[], []]);
    expect(torqueQuestions(removed)).toEqual([]);
  });

  it('with another sentence of the step that may bear on the torque, that sentence is quoted and the question is not the self check', () => {
    const asked = torqueQuestions(pasted('Close the lid. Tighten the screws finger-tight, then to 0.6 Nm. No more.'));
    expect(asked.map((question) => [question.code, question.check?.other, question.check?.self])).toEqual([[STEP_TORQUE_CHECK, 'No more', undefined]]);
  });
});

describe('N4, a question of kind A about a sentence that may not be about tightening', () => {
  it('is marked, puts the safe answer first, and offers no unit', () => {
    for (const text of ['The thread strips at 1.2 Nm.', 'Over 0.8 Nm cracks the board.', 'Remove the old screws (0.8 Nm).', 'The Nm figure is on the label.']) {
      const draft = pasted(`Close the lid. ${text}`, 'Fit the fan.');
      const asked = torqueQuestions(draft);
      expect(asked.map((question) => question.code), text).toEqual([STEP_TORQUE]);
      const question = asked[0];
      // (Before this round: the typed value first, and N·m chosen because it is the only unit the text names.)
      expect([question?.mayNotBeTorque, question?.unit, question?.answers.map((answer) => answer.id)], text).toEqual([true, null, ['remove', 'value']]);
      const done = press(draft, question?.answers[0]?.action);
      expect([torques(done), torqueQuestions(done), built(done)], text).toEqual([[[], []], [], [[], []]]);
    }
  });

  it('a sentence about tightening is not: the typed value comes first, and the one unit its value stands with is offered', () => {
    for (const [text, unit] of [['Tighten to 0.6 Nm for now.', 'Nm'], ['Tighten the screws to 5-7 in-lb.', 'in-lb'], ["The torque shouldn't be more than 0.8 Nm.", 'Nm'], ['Tighten to 0.6.', null]] as const) {
      const question = torqueQuestions(pasted(`Close the lid. ${text}`, 'Fit the fan.'))[0];
      expect([question?.code, question?.mayNotBeTorque, question?.unit, question?.answers.map((answer) => answer.id)], text).toEqual([STEP_TORQUE, undefined, unit, ['value', 'remove']]);
    }
  });

  it('a sentence that names a unit and no value beside an understood torque: one question, about the torque, and one answer ends it', () => {
    // (Before this round: a question to type a value for "The Nm figure is on the label", with N·m chosen for it, and a second one for the torque.)
    const draft = pasted('Close the lid. Tighten to 8 in-lb. The Nm figure is on the label.');
    const asked = torqueQuestions(draft);
    expect(asked.map((question) => [question.code, question.check?.other])).toEqual([[STEP_TORQUE_CHECK, 'The Nm figure is on the label']]);
    const kept = press(draft, asked[0]?.answers[0]?.action);
    expect([torques(kept), torqueQuestions(kept)]).toEqual([[[[8, 'in-lb', null]]], []]);
  });
});

describe('a note that ends in a stop is handed to the sentences without it', () => {
  it('the button, the line under it and the question end in one stop; what "keep" writes is the note as it was read', () => {
    const draft = pasted('Close the lid. Tighten the screws to max. 0.8 Nm. No more.');
    const question = torqueQuestions(draft)[0];
    expect(question?.check?.reading).toEqual({ value: 0.8, unit: 'Nm', note: 'max.' });
    // (Before this round: 'Keep 0.8 N·m (7.1 lbf·in) max.' and 'The guide will show: Tighten to 0.8 N·m (7.1 lbf·in) max..')
    expect(question?.answers[0]?.label).toBe('Keep 0.8 N·m (7.1 lbf·in) max');
    expect(question?.answers[0]?.tells).toBe('The guide will show: Tighten to 0.8 N·m (7.1 lbf·in) max.');
    expect(question?.message).not.toContain('..');
    expect(torques(press(draft, question?.answers[0]?.action))).toEqual([[[0.8, 'Nm', 'max.']]]);
    // The same for the long note of a sheet's Torque note column.
    const sheet = sheetDraft([[1, 'Tighten 1', 'SNK-P0088AP4', 'Heatsink', 2, '8 in-lb', 'Four nuts on each heatsink, in the order printed on it.', '90°']], ['Step', 'Instruction', 'Part number', 'Part name', 'Quantity', 'Torque', 'Torque note', 'Angle']);
    const asked = torqueQuestions(sheet)[0];
    expect(asked?.message).not.toContain('..');
    expect(asked?.answers[0]?.tells).toBe('The guide will show: Tighten to 8 lbf·in (0.9 N·m) Four nuts on each heatsink, in the order printed on it.');
  });
});

describe('N5 and N6, through a pasted text to the draft and the guide', () => {
  it('a short line straight under a step that gives a torque makes that torque a question, and is no section of the next step', () => {
    const draft = textDraft(['Guide', '', FILLER, '', '1. Close the lid. Tighten the screws to 0.6 Nm.', 'Maximum value', '2. Fit the fan.'].join('\n'));
    expect(torques(draft)).toEqual([[], []]);
    const asked = torqueQuestions(draft);
    expect(asked.map((question) => [question.code, question.check?.other])).toEqual([[STEP_TORQUE_CHECK, 'Maximum value']]);
    expect(built(draft)).toEqual([[], []]);
    expect(built(press(draft, asked[0]?.answers[0]?.action))).toEqual([[[0.6, 'Nm', null]], []]);
  });

  it('a German procedure: every step whose text names a torque unit is asked about, and a typed answer writes the torque', () => {
    const draft = textDraft(['Titel: Lüftereinschub', '', '1. Lüftereinschub einsetzen und mit vier M3-Schrauben befestigen. Schrauben mit 0,6 Nm anziehen.', '2. Netzteilkäfig einsetzen und mit sechs M4-Schrauben befestigen. Anzugsmoment: 1,2 Nm.', '3. Hauptplatine einsetzen. Neun M3-Schrauben eindrehen und mit maximal 0,6 Nm anziehen.', '4. Kühlkörper aufsetzen. Muttern über Kreuz mit 0,9 Nm anziehen.', '5. Lüfterkabel, Netzteilkabel und Frontkabel anschließen.', '6. Deckel schließen und Rändelschrauben mit 0,5 Nm anziehen.'].join('\n'));
    expect(draft.steps).toHaveLength(6);
    expect(torques(draft)).toEqual([[], [], [], [], [], []]);
    const asked = torqueQuestions(draft);
    // (Before this round: no question at all.)
    expect(asked.map((question) => [question.code, question.step === draft.steps[4]?.id, question.unit])).toEqual([[STEP_TORQUE, false, 'Nm'], [STEP_TORQUE, false, 'Nm'], [STEP_TORQUE, false, 'Nm'], [STEP_TORQUE, false, 'Nm'], [STEP_TORQUE, false, 'Nm']]);
    expect(asked[0]?.message).toBe('"Schrauben mit 0,6 Nm anziehen" could not be read as a torque. Type the value and its unit, or choose no torque.');
    expect(isReady(draft, parts, kinds).ready).toBe(false);
    const first = draft.steps[0];
    if (!first || asked[0]?.about === undefined) throw new Error('no first step');
    const typed = press(draft, { type: 'torque', step: first.id, index: 0, value: { value: 0.6, unit: 'Nm', row: null }, about: asked[0].about });
    expect(torques(typed)[0]).toEqual([[0.6, 'Nm', null]]);
    expect(torqueQuestions(typed)).toHaveLength(4);
    expect(built(typed)[0]).toEqual([[0.6, 'Nm', null]]);
  });

  it('a procedure in short style is read: its torques are in the draft with nothing asked', () => {
    const draft = textDraft(['Title: Fan tray build', '', '1. Fit fan tray. Secure 4x M3 screws. Tighten 0.6 Nm.', '2. Fit PSU cage. Secure 6x M4 screws. Torque: 1.2 Nm.', '3. Seat mainboard. Fit nine M3 screws. Tighten 0.6 Nm max.', '4. Fit heatsinks. Tighten nuts 0.9 Nm, cross pattern.', '5. Connect fan cable, PSU cable, front panel cable.', '6. Fit top lid. Tighten thumbscrews 0.5 Nm.', '7. Fit rails. Tighten M5 screws 2.5 Nm.', '8. Label chassis. Record serial number.'].join('\n'));
    expect(torques(draft)).toEqual([[[0.6, 'Nm', null]], [[1.2, 'Nm', null]], [[0.6, 'Nm', 'max']], [[0.9, 'Nm', null]], [], [[0.5, 'Nm', null]], [[2.5, 'Nm', null]], []]);
    expect(torqueQuestions(draft)).toEqual([]);
    expect(built(draft)).toEqual(torques(draft));
  });
});

describe('N7, the sheets, through a typed sheet to the draft and the built guide', () => {
  const HEAD = ['Step', 'Instruction', 'Part number', 'Part name', 'Quantity'];
  const row = (step: number, ...cells: string[]) => [step, `Tighten ${step}`, 'SNK-P0088AP4', 'Heatsink', 2, ...cells];

  it.each([['Angle', '90°'], ['Final angle', '90'], ['Degrees', '90'], ['+/-', '0.05'], ['Passes', '2'], ['Stage 2', '1.2'], ['Max', '0.8']])(
    '"Torque (Nm) | Tool | %s" with 2 | T10 driver | %s: the torque of that row is "check this torque", quoting the cell, and kept with one press',
    (heading, cell) => {
      const draft = sheetDraft([row(1, '2', 'T10 driver', cell), row(2, '0.6', 'T10 driver', '')], [...HEAD, 'Torque (Nm)', 'Tool', heading]);
      // (Before this round: 2 N·m written with nothing asked, and the column "not used".)
      expect(torques(draft)).toEqual([[], [[0.6, 'Nm', null]]]);
      const asked = torqueQuestions(draft);
      // (After the sixth round's check, a: the cell is quoted as written, '2', with its column named; this expected '2 Nm'.)
      expect(asked.map((question) => [question.code, question.check?.sentence, question.check?.heading, question.check?.other])).toEqual([[STEP_TORQUE_CHECK, '2', 'Torque (Nm)', `${heading}: ${cell}`]]);
      expect(built(draft)).toEqual([[], [[0.6, 'Nm', null]]]);
      const kept = press(draft, asked[0]?.answers[0]?.action);
      expect(torques(kept)).toEqual([[[2, 'Nm', null]], [[0.6, 'Nm', null]]]);
      expect(torqueQuestions(kept)).toEqual([]);
      expect(built(kept)).toEqual([[[2, 'Nm', null]], [[0.6, 'Nm', null]]]);
    },
  );

  it('"Torque (Nm) | Min | Max" with 0.6 | 0.5 | 0.7 is one question for that row', () => {
    const draft = sheetDraft([row(1, '0.6', '0.5', '0.7'), row(2, '0.6', '', '')], [...HEAD, 'Torque (Nm)', 'Min', 'Max']);
    expect(torques(draft)).toEqual([[], [[0.6, 'Nm', null]]]);
    expect(torqueQuestions(draft).map((question) => [question.code, question.check?.other])).toEqual([[STEP_TORQUE_CHECK, 'Min: 0.5, Max: 0.7']]);
    expect(built(draft)).toEqual([[], [[0.6, 'Nm', null]]]);
  });

  it('a Check cell that names another torque than the row\'s own makes that torque a question; one that says it again does not', () => {
    const draft = sheetDraft([row(1, 'max. 0.8 Nm', 'All 16 screws are in and tightened to 0.6 N·m.'), row(2, '0.6 Nm', 'All 16 screws are in and tightened to 0.6 N·m.')], [...HEAD, 'Torque', 'Check']);
    // (Before this round: 0.8 N·m max. written beside a check that says 0.6 N·m, with nothing asked.)
    expect(torques(draft)).toEqual([[], [[0.6, 'Nm', null]]]);
    const asked = torqueQuestions(draft);
    expect(asked.map((question) => [question.code, question.check?.other])).toEqual([[STEP_TORQUE_CHECK, 'Check: All 16 screws are in and tightened to 0.6 N·m']]);
    expect(built(draft)).toEqual([[], [[0.6, 'Nm', null]]]);
    const typed = press(draft, { type: 'torque', step: draft.steps[0]?.id ?? '', index: 0, value: { value: 0.6, unit: 'Nm', row: null }, ...(asked[0]?.about !== undefined ? { about: asked[0].about } : {}) });
    expect([torques(typed), torqueQuestions(typed)]).toEqual([[[[0.6, 'Nm', null]], [[0.6, 'Nm', null]]], []]);
  });

  it('a unit cell that is not a unit: the question says so, and offers no unit', () => {
    const draft = sheetDraft([row(1, '0.6', 'Nm TBC')], [...HEAD, 'Torque', 'Unit']);
    expect(torqueQuestions(draft).map((question) => [question.code, question.message, question.unit])).toEqual([[STEP_TORQUE, 'The Torque unit cell says "Nm TBC", which is not a unit this tool knows. Type the value and choose its unit, or choose no torque.', null]]);
    expect(built(draft)).toEqual([[]]);
  });
});
