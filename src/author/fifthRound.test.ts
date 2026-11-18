// The fifth round in the author's layer. The two kinds of torque question reach the draft as two
// codes: STEP_TORQUE ("could not be read": the author types the value) and STEP_TORQUE_CHECK ("check
// this torque": the reading is kept back, and one press keeps it exactly as it was read). With either
// open the step holds no torque, and the guide that is built holds none. And the sheet rules, each
// through a typed sheet to the draft and the built guide.
import { describe, expect, it } from 'vitest';
import { ASKED_A, ASKED_B } from '../ingest/torqueForms';
import { buildGuide } from './build';
import { draftText, readDraftFile } from './draftFile';
import { openQuestions, STEP_TORQUE, STEP_TORQUE_CHECK, worthChecking, type Question } from './questions';
import { reduceDraft, type DraftAction } from './reduce';
import { sheetDraft, standinModel, textDraft } from './testkit';
import { words } from './words';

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
// (The finished guide: every step of the draft is in it, whether its rows have their parts yet or not.)
const built = (draft: Draft) => buildGuide(draft, parts, 'final').guide.steps.map((step) => (step.torque ?? []).map((torque) => [torque.value, torque.unit, torque.note ?? null]));

describe('kind A, "could not be read": the step holds no torque, a question is open, and the guide holds none', () => {
  it.each(ASKED_A.map((text) => [text]))('%s', (text) => {
    const draft = pasted(`Close the lid. ${text}`, 'Fit the fan.');
    expect(torques(draft)).toEqual([[], []]);
    const asked = torqueQuestions(draft);
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((question) => question.code === STEP_TORQUE), asked.map((question) => question.code).join(' ')).toBe(true);
    // (Sixth round, N4: a sentence that holds no tightening verb and no torque label may not be about tightening at all. Its question
    // is marked, its first answer is the safe one, and no unit is chosen from it. Before, every question began with the typed value.)
    const first = asked[0];
    expect(first?.answers.map((answer) => answer.id)).toEqual(first?.mayNotBeTorque ? ['remove', 'value'] : ['value', 'remove']);
    if (first?.mayNotBeTorque) expect(first.unit).toBeNull();
    expect(built(draft)).toEqual([[], []]);
  });

  it('which of them are marked "may not be the torque to tighten to": those with no tightening verb, no participle of one and no torque label', () => {
    const marked = ASKED_A.filter((text) => torqueQuestions(pasted(`Close the lid. ${text}`, 'Fit the fan.'))[0]?.mayNotBeTorque === true);
    expect(marked).toEqual([
      'Remove the old screws (0.8 Nm).',
      'Remove the three M5 screws (2.5 Nm).',
      'Fit the lid with no screws (0.6 Nm).',
      'Keep the old setting (0.8 Nm).',
      'Fit the servo (1.2 Nm).',
      'Connect the motor (12 Nm).',
      'Use the blue driver (0.6 Nm).',
      'Open the lid (0.6 Nm).',
      'Replace the clutch (0.9 Nm).',
      'The thread fails at 1.2 Nm.',
      'The thread strips at 1.2 Nm.',
      'The insert pulls out at 1.2 Nm.',
      'The clutch slips at 0.9 Nm, which is too high.',
      '0.8 Nm is too much.',
      'Thread damage starts at around 0.8 Nm.',
      '0.6 Nm on the board',
      '2 Nm then 90°C',
    ]);
  });
});

describe('kind B, "check this torque": the reading is kept back, and one press keeps it', () => {
  it.each(ASKED_B.map(([text, want]) => [text, want] as const))('%s', (text, want) => {
    const draft = pasted(`Close the lid. ${text.replace(/\n/g, ' ')}`, 'Fit the fan.');
    // Until the author answers: no torque in the step and none in the guide.
    expect(torques(draft)).toEqual([[], []]);
    expect(built(draft)).toEqual([[], []]);
    const asked = torqueQuestions(draft);
    expect(asked.map((question) => question.code)).toEqual([STEP_TORQUE_CHECK]);
    const question = asked[0];
    expect(question?.answers.map((answer) => answer.id)).toEqual(['keep', 'value', 'remove']);
    expect([question?.check?.reading.value, question?.check?.reading.unit]).toEqual([want[0], want[1]]);
    // The first answer writes exactly the reading, and says so before the press.
    // (Fifth round, screens: the line says what the guide's own player will print, "Tighten to" and the torque with its second unit.)
    expect(question?.answers[0]?.tells).toBe(`The guide will show: Tighten to ${words.torqueShown(want[0], want[1], want[2])}.`);
    const kept = press(draft, question?.answers[0]?.action);
    expect(torques(kept)).toEqual([[[want[0], want[1], want[2] ?? null]], []]);
    expect(torqueQuestions(kept)).toEqual([]);
    expect(built(kept)).toEqual([[[want[0], want[1], want[2] ?? null]], []]);
  });

  it('the question carries the reading, the whole torque sentence and the other sentence, and its sentence quotes both', () => {
    const draft = pasted('Close the lid. Tighten the 4 screws to 0.8 Nm max. No more.');
    const question = torqueQuestions(draft)[0];
    expect(question).toMatchObject({
      code: STEP_TORQUE_CHECK,
      unit: 'Nm',
      check: { reading: { value: 0.8, unit: 'Nm', note: 'max' }, sentence: 'Tighten the 4 screws to 0.8 Nm max', other: 'No more' },
      // (Fifth round, screens: the question says the reading as the guide's own player will print it, and the first button names it.)
      // (Sixth round, screens: the same question in short lines, 'Your text: ... Read as: ... The step also says: ...'; it was 'Your text says "...". The tool read: ...'.)
      message: 'Your text: "Tighten the 4 screws to 0.8 Nm max". Read as: Tighten to 0.8 N·m (7.1 lbf·in) max. The step also says: "No more". Does that change the torque?',
    });
    // (After the sixth round's check, c: the answer that writes no torque has kind A's name. It was 'Remove the torque'.)
    expect(question?.answers.map((answer) => answer.label)).toEqual(['Keep 0.8 N·m (7.1 lbf·in) max', 'Use this value instead', 'No torque from this sentence']);
    // Kept: the torque is as if it had been read, with the place it stood at and the rule that read it.
    const kept = press(draft, question?.answers[0]?.action);
    expect(kept.steps[0]?.torque).toMatchObject([{ value: 0.8, unit: 'Nm', note: 'max', rule: 'torque.value-unit' }]);
    const at = kept.steps[0]?.torque[0]?.at;
    expect(at?.text.slice(at.from, at.to)).toBe('0.8 Nm');
  });

  it('"No torque from this sentence" and "type another value" answer it too', () => {
    const draft = pasted('Close the lid. Tighten to 0.8 Nm. No more.');
    const question = torqueQuestions(draft)[0];
    const removed = press(draft, question?.answers[2]?.action);
    expect(torques(removed)).toEqual([[]]);
    expect(torqueQuestions(removed)).toEqual([]);
    // The page's own field: a torque that is added to the step answers its open torque question (the one it names, or the first).
    const step = draft.steps[0];
    if (!step) throw new Error('no step');
    for (const about of [question?.about, undefined]) {
      const typed = press(draft, { type: 'torque', step: step.id, index: 0, value: { value: 0.7, unit: 'Nm', row: null, note: 'max' }, ...(about !== undefined ? { about } : {}) });
      expect(torques(typed)).toEqual([[[0.7, 'Nm', 'max']]]);
      expect(torqueQuestions(typed)).toEqual([]);
    }
  });

  it('a step with a sentence that could not be read and a torque that could: two questions, each answered by itself', () => {
    // (Sixth round, N4: the sentence here holds a tightening verb, so it may itself say the torque and is asked about by itself. The
    // sentence this test had before, "The thread strips at 1.2 Nm.", holds none: see the next test.)
    const draft = pasted('Close the lid. Tighten the nuts to 1.2 Nm for now. Tighten the screws to 0.8 Nm.');
    expect(torques(draft)).toEqual([[]]);
    const asked = torqueQuestions(draft);
    expect(asked.map((question) => question.code)).toEqual([STEP_TORQUE, STEP_TORQUE_CHECK]);
    const kept = press(draft, asked[1]?.answers[0]?.action);
    expect(torques(kept)).toEqual([[[0.8, 'Nm', null]]]);
    expect(torqueQuestions(kept).map((question) => question.code)).toEqual([STEP_TORQUE]);
    const done = press(kept, torqueQuestions(kept)[0]?.answers[1]?.action);
    expect(torqueQuestions(done)).toEqual([]);
    expect(torques(done)).toEqual([[[0.8, 'Nm', null]]]);
  });

  it('(N4) one odd sentence that may not be about tightening, beside one understood torque: ONE question, "check this torque", that quotes it', () => {
    for (const odd of ['The thread strips at 1.2 Nm.', 'The Nm figure is on the label.', 'Over 0.8 Nm cracks the board.']) {
      const draft = pasted(`Close the lid. ${odd} Tighten the screws to 0.8 Nm.`);
      expect(torques(draft), odd).toEqual([[]]);
      const asked = torqueQuestions(draft);
      // (Before: [STEP_TORQUE, STEP_TORQUE_CHECK], the same words asked about twice.)
      expect(asked.map((question) => question.code), odd).toEqual([STEP_TORQUE_CHECK]);
      expect(asked[0]?.check, odd).toMatchObject({ reading: { value: 0.8, unit: 'Nm' }, sentence: 'Tighten the screws to 0.8 Nm', other: odd.replace(/\.$/, '') });
      const kept = press(draft, asked[0]?.answers[0]?.action);
      expect(torques(kept), odd).toEqual([[[0.8, 'Nm', null]]]);
      expect(torqueQuestions(kept), odd).toEqual([]);
      expect(built(kept), odd).toEqual([[[0.8, 'Nm', null]]]);
    }
  });

  it('a saved draft keeps the question with its reading, and a reading that is no whole torque is not let in', () => {
    const draft = pasted('Close the lid. Tighten to 0.8 Nm. No more.');
    const again = readDraftFile(JSON.parse(draftText(draft)) as unknown, parts);
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(torqueQuestions(again.draft).map((question) => [question.code, question.check?.reading])).toEqual([[STEP_TORQUE_CHECK, { value: 0.8, unit: 'Nm' }]]);
    for (const reading of [{ value: null, unit: 'Nm' }, { value: 0.8, unit: 'furlongs' }, { value: -1, unit: 'Nm' }, { unit: 'Nm' }]) {
      const bad = JSON.parse(draftText(draft)) as { intake: { notes: { check?: { reading: unknown } }[] } };
      for (const note of bad.intake.notes) if (note.check) note.check.reading = reading;
      expect(readDraftFile(bad as unknown, parts).ok, JSON.stringify(reading)).toBe(false);
    }
  });
});

describe('what reads with no question reaches the draft and the guide as it is written', () => {
  it('the plain forms and ordinary steps', () => {
    const draft = pasted(
      'Close the lid. Tighten to 0.6 Nm.',
      'Fit the lid with 4 M3 screws and tighten to 0.6 Nm.',
      'Using a T10 driver, tighten the six screws to 0.6 Nm in a cross pattern.',
      'Install the fan wall. Tighten the 4 screws to 0.6 Nm. Connect the fan cable.',
      'Caution: the board is fragile. Fit the board and tighten the nine screws to 0.6 Nm.',
      'Fit the tray. Torque: 0.8 Nm max',
      'Fit the rails. Tighten M3 to 0.6 Nm and M4 to 1.2 Nm.',
      'Fit the cage. The screws must be tightened to 0.6 Nm.',
    );
    expect(torques(draft)).toEqual([[[0.6, 'Nm', null]], [[0.6, 'Nm', null]], [[0.6, 'Nm', null]], [[0.6, 'Nm', null]], [[0.6, 'Nm', null]], [[0.8, 'Nm', 'max']], [[0.6, 'Nm', 'M3'], [1.2, 'Nm', 'M4']], [[0.6, 'Nm', null]]]);
    expect(torqueQuestions(draft)).toEqual([]);
    expect(built(draft)).toEqual(torques(draft));
  });

  it('text outside the steps that names a torque is an open item of the whole guide, and nothing is read from it (R6)', () => {
    const draft = textDraft(['Guide', '', FILLER, '', 'Torque for all screws: 0.6 Nm', '', 'Step 1: Fit the fan wall.', 'Step 2: Fit the top lid.'].join('\n'));
    expect(torques(draft)).toEqual([[], []]);
    const open = openQuestions(draft, parts, kinds).filter((question) => question.message.includes('names a torque'));
    expect(open.map((question) => [question.code, question.step ?? null, question.message])).toEqual([['NOTE_CHECK', null, 'This text names a torque and is not part of any step: "Torque for all screws: 0.6 Nm". If it applies, add it to the steps it is for.']]);
    expect(JSON.stringify(buildGuide(draft, parts, 'final').guide.steps)).not.toContain('0.6');
  });
});

describe('P5, never a torque with no number in a built guide', () => {
  it('a number this tool cannot hold is asked about, and a draft that holds one all the same writes no torque of it', () => {
    const draft = pasted(`Close the lid. Tighten to ${'9'.repeat(400)} Nm.`, 'Fit the fan. Tighten to 12345678901234567890 Nm.');
    expect(torques(draft)).toEqual([[], []]);
    expect(torqueQuestions(draft).map((question) => question.code)).toEqual([STEP_TORQUE, STEP_TORQUE]);
    // The builder's own check: whatever a draft holds, a torque whose value is not a finite number above nought is not written.
    const good = pasted('Close the lid. Tighten to 0.6 Nm.');
    for (const value of [Number.POSITIVE_INFINITY, Number.NaN, 0, -1]) {
      const bad = { ...good, steps: good.steps.map((step) => ({ ...step, torque: step.torque.map((torque) => ({ ...torque, value })) })) };
      const guide = buildGuide(bad, parts, 'final').guide;
      expect(guide.steps.flatMap((step) => step.torque ?? []), String(value)).toEqual([]);
      expect(JSON.stringify(guide)).not.toContain('"value":null');
    }
  });
});

describe('the sheet rules, through a typed sheet to the draft and the built guide', () => {
  const HEAD = ['Step', 'Instruction', 'Part number', 'Part name', 'Quantity'];
  const row = (step: number, ...cells: string[]) => [step, `Tighten ${step}`, 'SNK-P0088AP4', 'Heatsink', 2, ...cells];

  it.each([['Torque rev A'], ['Torque rev. B (Nm)']])('S1: under "%s" every filled cell is asked about with the heading, and nothing is written', (heading) => {
    const draft = sheetDraft([row(1, '0.8 Nm'), row(2, '0.6')], [...HEAD, heading]);
    expect(torques(draft)).toEqual([[], []]);
    expect(torqueQuestions(draft).map((question) => [question.code, question.message])).toEqual([
      [STEP_TORQUE, `"${heading}: 0.8 Nm" could not be read as a torque. Type the value and its unit, or choose no torque.`],
      [STEP_TORQUE, `"${heading}: 0.6" could not be read as a torque. Type the value and its unit, or choose no torque.`],
    ]);
    expect(built(draft)).toEqual([[], []]);
  });

  it.each([['Tq'], ['Tightening'], ['Spec'], ['Setting'], ['Value'], ['Driver setting']])('S2: a column headed "%s" that is not used and reads as torques is one open item, and nothing is written from it', (heading) => {
    const draft = sheetDraft([row(1, '0.6 Nm'), row(2, '5.3 in-lb')], [...HEAD, heading]);
    expect(torques(draft)).toEqual([[], []]);
    expect(torqueQuestions(draft)).toEqual([]);
    const open = openQuestions(draft, parts, kinds).filter((question) => question.message.includes('reads as a torque'));
    expect(open.map((question) => [question.code, question.message])).toEqual([['NOTE_CHECK', 'Column F is not used, and every filled cell in it reads as a torque. Nothing was read from it. If it holds the torques, choose Torque for it and read the file again.']]);
    expect(built(draft)).toEqual([[], []]);
    // Nothing of the column is kept in the draft: not its heading, not a cell.
    expect(draftText(draft)).not.toContain('5.3 in-lb');
  });

  it.each([
    ['Angle', '90°'],
    ['Angle (°)', '90'],
    ['Turn', '1/4'],
    ['Then', '+ 90°'],
    ['Tolerance', '±0.05'],
    ['Limit', 'max'],
    ['Min/Max', 'max'],
  ])('S3: "Torque (Nm) | %s" with 2 | %s: the torque of that row is "check this torque", quoting the cell, and kept with one press', (heading, cell) => {
    const draft = sheetDraft([row(1, '2', cell), row(2, '0.6', '')], [...HEAD, 'Torque (Nm)', heading]);
    expect(torques(draft)).toEqual([[], [[0.6, 'Nm', null]]]);
    const asked = torqueQuestions(draft);
    // (Fifth round, screens: the question is worded with the torque as the guide's own player prints it; of a spreadsheet it says "Your file".)
    // (After the sixth round's check, a: the cell is quoted as written, with its column named; it was 'Your file: "2 Nm"', words the file does not hold.)
    expect(asked.map((question) => [question.code, question.message])).toEqual([[STEP_TORQUE_CHECK, `Your file, column "Torque (Nm)": "2". Read as: Tighten to 2 N·m (18 lbf·in). The step also says: "${heading}: ${cell}". Does that change the torque?`]]);
    expect(built(draft)).toEqual([[], [[0.6, 'Nm', null]]]);
    const kept = press(draft, asked[0]?.answers[0]?.action);
    expect(torques(kept)).toEqual([[[2, 'Nm', null]], [[0.6, 'Nm', null]]]);
    // (On the row it stood on, as a torque that was read is.)
    expect(kept.steps[0]?.torque[0]?.row).toBe(kept.steps[0]?.rows[0]);
    expect(torqueQuestions(kept)).toEqual([]);
    expect(built(kept)).toEqual([[[2, 'Nm', null]], [[0.6, 'Nm', null]]]);
  });

  it('S4: a dash or "n/a" in the Torque column gives no torque and no question, and "What we found" counts them once', () => {
    const draft = sheetDraft([row(1, '-'), row(2, '—'), row(3, 'n/a'), row(4, 'none'), row(5, '0.6 Nm'), row(6, 'TBD')], [...HEAD, 'Torque']);
    expect(torques(draft)).toEqual([[], [], [], [], [[0.6, 'Nm', null]], []]);
    expect(torqueQuestions(draft).map((question) => question.message)).toEqual(['"TBD" could not be read as a torque. Type the value and its unit, or choose no torque.']);
    expect(worthChecking(draft, parts, kinds).filter((line) => line.code === 'NO_TORQUE_ROWS').map((line) => line.message)).toEqual(['4 rows give no torque (a dash or n/a).']);
    expect(built(draft)).toEqual([[], [], [], [], [[0.6, 'Nm', null]], []]);
  });

  it('S5: a bare least and most are one range question, and an equal least and most are one torque', () => {
    const draft = sheetDraft([row(1, '0.6', '0.8'), row(2, '0.7 Nm', '0.7 Nm'), row(3, '0.6 Nm', '0.8 Nm')], [...HEAD, 'Torque min', 'Torque max']);
    expect(torques(draft)).toEqual([[], [[0.7, 'Nm', null]], []]);
    expect(torqueQuestions(draft).map((question) => [question.code, question.message, question.unit])).toEqual([
      [STEP_TORQUE, '"min 0.6, max 0.8" is a range. Type the one value to show, or choose no torque.', null],
      [STEP_TORQUE, '"min 0.6 Nm, max 0.8 Nm" is a range. Type the one value to show, or choose no torque.', 'Nm'],
    ]);
    expect(built(draft)).toEqual([[], [[0.7, 'Nm', null]], []]);
  });

  it('P4: a unit cell "Nm max" is the unit and the note, never "a unit this tool cannot show"', () => {
    const draft = sheetDraft([row(1, '0.6', 'Nm max')], [...HEAD, 'Torque', 'Unit']);
    expect(torques(draft)).toEqual([[[0.6, 'Nm', 'max']]]);
    expect(torqueQuestions(draft)).toEqual([]);
    expect(built(draft)).toEqual([[[0.6, 'Nm', 'max']]]);
  });
});
