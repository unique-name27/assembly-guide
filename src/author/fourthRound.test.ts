// The fourth round in the author's layer: what the readers now ask about reaches the draft as a
// question and never as a torque, and a torque question carries the one unit its quoted text names
// (Question.unit), so that the answer starts on a unit only when the text leaves no doubt of it.
import { describe, expect, it } from 'vitest';
import { buildGuide } from './build';
import { draftText, readDraftFile } from './draftFile';
import { openQuestions, STEP_TORQUE_CHECK } from './questions';
import { sheetDraft, standinModel, textDraft } from './testkit';

const { parts, kinds } = standinModel();
/** Plain words before the first step, so that a short pasted text reads as English. */
const FILLER = Array.from({ length: 12 }, () => 'It is the place in the text for the start of the steps, and all of it is in the words of it.').join(' ');
const pasted = (...steps: string[]) => textDraft(['Guide', '', FILLER, '', ...steps.map((step, index) => `Step ${index + 1}: ${step}`)].join('\n'));
// (Both kinds of torque question: 'could not be read' (STEP_TORQUE) and, from the fifth round, 'check this torque' (STEP_TORQUE_CHECK). With either open, the step holds no torque.)
const torqueQuestions = (draft: ReturnType<typeof textDraft>) => openQuestions(draft, parts, kinds).filter((question) => question.code === 'STEP_TORQUE' || question.code === 'STEP_TORQUE_CHECK');

describe('a torque the reader did not fully understand never reaches the guide', () => {
  it.each([
    ["Close the lid. The torque shouldn't be more than 0.8 Nm."],
    ['Close the lid. More than 0.8 Nm will crack the board; tighten to 0.6 Nm.'],
    ['Close the lid. Tighten to max. 4 x 0.8 Nm.'],
    ['Close the lid. Tighten to 2 Nm. Then turn a further 90°.'],
    ['Close the lid. Tighten to 0.6 Nm. This is the maximum.'],
    ['Close the lid. Torque 0.8 Nm. Max.'],
    ['Close the lid. Tighten to 6 Nm?'],
    ['Close the lid. Tighten to 6 Nm (to be confirmed).'],
    ['Close the lid. Tighten to 6 Nm (see note).'],
    ['Close the lid. Tighten to 06 Nm.'],
    ['Close the lid. Tighten to 6 lbs of torque.'],
    ['Close the lid. Tighten to 6 newtons.'],
    ['Close the lid. Tighten screw 3 to 0.6 Nm.'],
  ])('%s: the step holds no torque, a question is open, and the guide that is built holds none', (step) => {
    const draft = pasted(step, 'Fit the fan.');
    expect(draft.steps[0]?.torque).toEqual([]);
    expect(torqueQuestions(draft).length).toBeGreaterThan(0);
    const built = buildGuide(draft, parts, 'preview');
    expect(built.guide.steps.flatMap((each) => each.torque ?? [])).toEqual([]);
  });

  it('the plain forms are written with nothing asked', () => {
    const draft = pasted('Close the lid. Tighten to 0.6 Nm.', 'Fit the fan. Tighten the 4 screws to 0.6 N·m (5.3 in-lb).', 'Fit the heatsinks (P/N SNK-P0088AP4). 0.9 Nm', 'Fit the tray. Torque: 0.8 Nm max');
    // (After the sixth round's check, decision 5: a value alone is read only behind an instruction that puts fasteners in. Step 3,
    // "Fit the heatsinks (P/N SNK-P0088AP4). 0.9 Nm", was expected written as 0.9 N·m with nothing asked; it is asked about, kind B.)
    expect(draft.steps.map((step) => step.torque.map((torque) => [torque.value, torque.unit, torque.note ?? null]))).toEqual([[[0.6, 'Nm', null]], [[0.6, 'Nm', null]], [], [[0.8, 'Nm', 'max']]]);
    expect(torqueQuestions(draft).map((question) => [question.code, question.step === draft.steps[2]?.id, question.check?.other])).toEqual([[STEP_TORQUE_CHECK, true, 'Fit the heatsinks (P/N SNK-P0088AP4)']]);
    const fitted = pasted('Fit the heatsinks with 4 nuts (P/N SNK-P0088AP4). 0.9 Nm');
    expect([fitted.steps.map((step) => step.torque.map((torque) => [torque.value, torque.unit, torque.note ?? null])), torqueQuestions(fitted)]).toEqual([[[[0.9, 'Nm', null]]], []]);
  });
});

describe('the unit a torque question may start on', () => {
  it('is the one unit the quoted text names, and null when it names none or two', () => {
    const draft = pasted('Close the lid. Tighten to 5-7 in-lb.', 'Fit the fan. Tighten to 0;6 Nm.', 'Fit the tray. Tighten to 0.6 Nm (9 in-lb).', 'Fit the board. Tighten to 0.6.', 'Fit the cage. Tighten to 6 kNm.');
    const asked = torqueQuestions(draft);
    expect(asked.map((question) => [question.message, question.unit])).toEqual([
      // (Fifth round, P4: each question shows the whole sentence, without its closing stop, never a stretch from inside it.)
      ['"Tighten to 5-7 in-lb" gives a range. Type the one value to show, or choose no torque.', 'in-lb'],
      ['"Tighten to 0;6 Nm" could be read two ways, because of the ";" in the number. Type the value.', 'Nm'],
      // (Sixth round: pasted text is called "your text"; it was 'Your file says ...'.)
      ['Your text says 0.6 N·m and 9 in-lb. Those are not the same: 0.6 N·m is 5.3 in-lb. Type the one value to show and choose its unit, or choose no torque.', null],
      ['"Tighten to 0.6" could not be read as a torque. Type the value and its unit, or choose no torque.', null],
      ['"Tighten to 6 kNm" is in a unit this tool cannot show. Type the value in N·m, cN·m, in-lb, ft-lb or kgf·cm, or choose no torque.', null],
    ]);
  });

  it('comes from a step sheet too: the cell\'s own unit, never the heading\'s', () => {
    const draft = sheetDraft(
      [
        [1, 'Fit the screws', 'MS-0304-ZN', 'Screw M3 x 4 mm', 9, '', '5-7 in-lb'],
        [2, 'Fit the lid', '', 'Top lid', 1, '', '0;6'],
        [3, 'Fit the fan', '', 'Fan', 1, '', '06 Nm'],
      ],
      ['Step', 'Instruction', 'Part number', 'Part name', 'Quantity', 'Name in the CAD file', 'Torque (Nm)'],
    );
    expect(torqueQuestions(draft).map((question) => question.unit)).toEqual(['in-lb', null, 'Nm']);
    expect(draft.steps.flatMap((step) => step.torque)).toEqual([]);
  });

  it('"Torque min | Torque max" is one question for the row, with the unit of the unit column', () => {
    const draft = sheetDraft([[1, 'Fit the screws', 'MS-0304-ZN', 'Screw M3 x 4 mm', 9, '', '0.6', '0.8', 'Nm']], ['Step', 'Instruction', 'Part number', 'Part name', 'Quantity', 'Name in the CAD file', 'Torque min', 'Torque max', 'Unit']);
    expect(torqueQuestions(draft).map((question) => [question.message, question.unit])).toEqual([['"min 0.6 Nm, max 0.8 Nm" is a range. Type the one value to show, or choose no torque.', 'Nm']]);
    expect(draft.steps[0]?.torque).toEqual([]);
  });

  it('a draft that was saved before the readers said it gives null, and a saved draft keeps it', () => {
    const draft = pasted('Close the lid. Tighten to 5-7 in-lb.');
    const again = readDraftFile(JSON.parse(draftText(draft)) as unknown, parts);
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(torqueQuestions(again.draft).map((question) => question.unit)).toEqual(['in-lb']);
    // The same draft with the field taken out of its notes, as one saved by the last version has it.
    const old = JSON.parse(draftText(draft)) as { intake: { notes: { unit?: unknown }[] } };
    for (const note of old.intake.notes) delete note.unit;
    const older = readDraftFile(old as unknown, parts);
    expect(older.ok).toBe(true);
    if (older.ok) expect(torqueQuestions(older.draft).map((question) => question.unit)).toEqual([null]);
    // And a unit that is none of the five is not let in.
    const bad = JSON.parse(draftText(draft)) as { intake: { notes: { unit?: unknown }[] } };
    for (const note of bad.intake.notes) note.unit = 'furlongs';
    expect(readDraftFile(bad as unknown, parts).ok).toBe(false);
  });
});
