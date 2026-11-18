// The fifth round in the readers. Torque in prose is no longer judged by lists of what to distrust:
// a torque is read from a sentence only when its clause is one of three closed forms (R1), with only
// instructions before it (R2) and only a closed tail or an instruction behind it (R3); the rest of
// its step must hold nothing that may bear on it (R4), and every number before a torque unit in the
// step must be a torque that was read (R5). Text outside the steps that names a torque is said (R6).
// There are two kinds of question: "could not be read" (kind A: the author types the value) and
// "check this torque" (kind B, code TORQUE_CHECK: the reading is kept back until the author answers).
// And in a step sheet: a heading with the word torque is never "not used" (S1); a column that is not
// used and reads as torques is said (S2); a column that goes with the torque makes the row's torque a
// question of kind B (S3); a dash means no torque (S4); a bare least and most are one question (S5).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { textToBlocks } from './blocks';
import { gridFromRows } from './grid';
import { findHeader, mapColumns, verifyColumns } from './headers';
import { torqueRefused } from './noteWords';
import { readProcedure } from './procedure';
import { readStepSheet } from './stepSheet';
import { ACCEPTED, ASKED_A, ASKED_B, ODD_LONG } from './torqueForms';
import { parseTorque, parseTorqueCell, parseUnitCell, TORQUE_CHECK } from './values';

type Got = [number, string] | [number, string, string];
const reads = (list: ReturnType<typeof parseTorque>): Got[] => list.flatMap((read): Got[] => (read.ok ? [read.value.note !== undefined ? [read.value.value, read.value.unit, read.value.note] : [read.value.value, read.value.unit]] : []));
const codes = (list: ReturnType<typeof parseTorque>): string[] => list.flatMap((read) => (read.ok ? [] : [read.code]));
/** A pasted procedure: its steps' torques, and its notes about torque. */
const pasted = (text: string) => {
  const intake = readProcedure(textToBlocks(text), { name: 'pasted', type: 'text' });
  return {
    intake,
    torque: intake.steps.map((step) => step.torque.map((each): Got => (each.value.note !== undefined ? [each.value.value, each.value.unit, each.value.note] : [each.value.value, each.value.unit]))),
    asked: intake.notes.filter((note) => note.level === 'check' && /TORQUE/.test(note.code)).map((note) => note.code),
    notes: intake.notes.filter((note) => note.level === 'check' && /TORQUE/.test(note.code)),
  };
};

describe('P1, kind A: a sentence whose torque clause is not one of the closed forms is asked about, and nothing is read from it', () => {
  it.each(ASKED_A.map((text) => [text]))('%s', (text) => {
    const got = parseTorque(text);
    expect(reads(got), JSON.stringify(got)).toEqual([]);
    expect(got.length).toBeGreaterThan(0);
    // Kind A only: no reading is held back for one press.
    expect(codes(got).includes(TORQUE_CHECK), JSON.stringify(got)).toBe(false);
    // And as a step of a pasted procedure: no torque in the step, and a question on it.
    const step = pasted(`1. Fit the heatsinks.\n2. ${text}\n3. Fit the top lid.`);
    expect(step.torque).toEqual([[], [], []]);
    expect(step.asked.length).toBeGreaterThan(0);
    expect(step.asked.includes(TORQUE_CHECK)).toBe(false);
  });

  it('the question shows the whole sentence as the author wrote it, without its closing stop (P4)', () => {
    expect(parseTorque("The torque shouldn't be more than 0.8 Nm.")).toEqual([{ ok: false, code: 'TORQUE_UNREADABLE', seen: "The torque shouldn't be more than 0.8 Nm" }]);
    expect(parseTorque('Tighten the screws to 5-7 in-lb.')).toEqual([{ ok: false, code: 'TORQUE_RANGE', seen: 'Tighten the screws to 5-7 in-lb', part: '5-7 in-lb' }]);
    expect(torqueRefused('TORQUE_RANGE', 'Tighten the screws to 5-7 in-lb', '5-7 in-lb')).toBe('"Tighten the screws to 5-7 in-lb" gives a range. Type the one value to show, or choose no torque.');
    // A bracket is never cut.
    expect(parseTorque('Tighten to 0.6 Nm (the board cracks above 0.8 Nm).')[0]).toMatchObject({ ok: false, seen: 'Tighten to 0.6 Nm (the board cracks above 0.8 Nm)' });
    expect(parseTorque('Set the driver (range 0.2 to 1.5 Nm) to 0.6 Nm.')[0]).toMatchObject({ ok: false, seen: 'Set the driver (range 0.2 to 1.5 Nm) to 0.6 Nm' });
    // Numbers of screws before "to", and a torque and a turn, are not called a range.
    expect(codes(parseTorque('Tighten the screws 1 to 4 to 0.6 Nm.'))).toEqual(['TORQUE_UNREADABLE']);
    // (Sixth round, N1: the names straight behind a fastener noun that stands with nothing before it are read. This one was asked about.)
    expect(parseTorque('Tighten screws 1, 2, 3 and 4 to 0.6 Nm.').map((read) => (read.ok ? [read.value.value, read.value.unit] : read.code))).toEqual([[0.6, 'Nm']]);
    expect(codes(parseTorque('Tighten to 2 Nm and 1/4 turn.'))).toEqual(['TORQUE_UNREADABLE']);
    // A real range still is.
    expect(codes(parseTorque('Tighten to 0.5 to 0.7 Nm.'))).toEqual(['TORQUE_RANGE']);
  });
});

describe('P1, kind B: the torque was understood, and another sentence of the step may bear on it (R4)', () => {
  it.each(ASKED_B.map(([text, want]) => [text, want] as const))('%s', (text, want) => {
    const got = parseTorque(text);
    // Nothing is written; the one question is of kind B and carries the reading.
    expect(reads(got), JSON.stringify(got)).toEqual([]);
    expect(codes(got)).toEqual([TORQUE_CHECK]);
    const check = got[0]?.ok === false ? got[0].check : undefined;
    expect([check?.reading.value, check?.reading.unit]).toEqual([want[0], want[1]]);
    expect(check?.sentence).toBe(text.split(/(?<=[.?])\s|\n/)[0]?.replace(/\.$/, ''));
    expect(text).toContain(check?.other ?? '\u0000');
    expect(check?.other).not.toBe(check?.sentence);
  });

  it('through a pasted procedure the step holds no torque, and the note carries the reading, the torque sentence, the other sentence and the rule', () => {
    const step = pasted('1. Fit the heatsinks.\n2. Close the lid. Tighten the 4 screws to 0.8 Nm max. No more.\n3. Fit the top lid.');
    expect(step.torque).toEqual([[], [], []]);
    expect(step.notes).toHaveLength(1);
    expect(step.notes[0]).toMatchObject({
      code: 'TORQUE_CHECK',
      level: 'check',
      unit: 'Nm',
      check: { reading: { value: 0.8, unit: 'Nm', note: 'max' }, sentence: 'Tighten the 4 screws to 0.8 Nm max', other: 'No more', rule: 'torque.value-unit' },
      message: '"Tighten the 4 screws to 0.8 Nm max" was read as 0.8 N·m (max). This step also says "No more". Keep 0.8 N·m (max), type another value and its unit, or remove the torque.',
    });
    expect(step.notes[0]?.at?.text.slice(step.notes[0].at.from, step.notes[0].at.to)).toBe('0.8 Nm');
  });

  it('a sentence the reader did not understand beside one it did: the torque that was understood is held back (kind B), never written beside it and never lost', () => {
    // (Sixth round, N4: a refused sentence that holds no tightening verb and no torque label is asked about once, with the torque
    // it stands beside. Before, it was asked about by itself too: ['TORQUE_UNREADABLE', 'TORQUE_CHECK'].)
    const step = pasted('1. Fit the heatsinks.\n2. The thread strips at 1.2 Nm. Tighten the screws to 0.8 Nm.\n3. Fit the top lid.');
    expect(step.torque).toEqual([[], [], []]);
    expect(step.asked).toEqual(['TORQUE_CHECK']);
    expect(step.notes[0]?.check).toMatchObject({ reading: { value: 0.8, unit: 'Nm' }, sentence: 'Tighten the screws to 0.8 Nm', other: 'The thread strips at 1.2 Nm' });
    // A refused sentence that may itself say the torque (a tightening verb stands in it) is still asked about by itself, and the torque beside it is held back.
    const both = pasted('1. Fit the heatsinks.\n2. Tighten the nuts to 0.9 Nm for now. Tighten the screws to 0.8 Nm.\n3. Fit the top lid.');
    expect(both.torque).toEqual([[], [], []]);
    expect(both.asked).toEqual(['TORQUE_UNREADABLE', 'TORQUE_CHECK']);
    expect(both.notes[1]?.check).toMatchObject({ reading: { value: 0.8, unit: 'Nm' }, sentence: 'Tighten the screws to 0.8 Nm', other: 'Tighten the nuts to 0.9 Nm for now' });
  });

  it('before the first torque a sentence raises it only with a question mark, or when it speaks of the value with a word of doubt or a "no" word', () => {
    expect(codes(parseTorque('Is this right? Tighten to 0.6 Nm.'))).toEqual([TORQUE_CHECK]);
    expect(codes(parseTorque('The torque is not known yet. Tighten to 0.6 Nm.'))).toEqual([TORQUE_CHECK]);
    expect(codes(parseTorque('The old value was wrong. Tighten to 0.6 Nm.'))).toEqual([TORQUE_CHECK]);
    // Cautions and descriptions before a torque are ordinary.
    for (const text of ['The board is fragile. Tighten to 0.6 Nm.', 'Do not force the lid. Tighten to 0.6 Nm.', 'The two blocks of memory slots run from front to rear. Tighten to 0.6 Nm.', 'Each of the nine posts must show through its hole. Tighten to 0.6 Nm.']) {
      expect(reads(parseTorque(text)), text).toEqual([[0.6, 'Nm']]);
      expect(codes(parseTorque(text)), text).toEqual([]);
    }
  });

  it('behind a torque an instruction is no reason to ask: it begins with a verb of the closed list, and holds nothing that may bear on the torque', () => {
    for (const text of [
      'Tighten to 0.6 Nm. Then fit the lid.',
      'Tighten to 0.6 Nm. Use an anti-static wrist strap. Use a Phillips screwdriver, size 1, with a torque setting.',
      'Tighten to 0.6 Nm. Use a torque screwdriver.',
      'Tighten to 0.6 Nm. Repeat for the second heatsink.',
      'Tighten to 0.6 Nm. Wait 5 minutes.',
      'Tighten to 0.6 Nm. See figure 3.',
      'Tighten to 0.6 Nm. Check that the strap cannot rotate.',
      'Tighten to 0.6 Nm. Connect the fan cable to FAN 2.',
      'Tighten to 0.6 Nm. Finally, close the latch.',
    ]) {
      expect(reads(parseTorque(text)), text).toEqual([[0.6, 'Nm']]);
      expect(codes(parseTorque(text)), text).toEqual([]);
    }
    // The same verbs with something that may bear on the torque: asked, with one press to keep it.
    for (const text of ['Tighten to 0.6 Nm. Use the higher setting.', 'Tighten to 0.6 Nm. Use 5 for the steel screws.', 'Tighten to 0.6 Nm. Check the torque again.', 'Tighten to 0.6 Nm. Fit the lid and give each screw a quarter turn.', 'Tighten to 0.6 Nm. Keep to this value.']) {
      expect(codes(parseTorque(text)), text).toEqual([TORQUE_CHECK]);
    }
  });
});

describe('P1, what must read with no question', () => {
  const plain: [string, Got[]][] = [
    ['0.6 Nm', [[0.6, 'Nm']]],
    ['0.6 N·m', [[0.6, 'Nm']]],
    ['0,6 Nm', [[0.6, 'Nm']]],
    ['5.3 in-lb', [[5.3, 'in-lb']]],
    ['12 cNm', [[12, 'cNm']]],
    ['0.6 Nm (5.3 in-lb)', [[0.6, 'Nm']]],
    ['Tighten to 0.6 Nm.', [[0.6, 'Nm']]],
    ['Tighten the 4 screws to 0.6 Nm.', [[0.6, 'Nm']]],
    ['Tighten M3 screws to 0.6 Nm.', [[0.6, 'Nm']]],
    ['Torque: 0.6 Nm', [[0.6, 'Nm']]],
    ['0.6 Nm max', [[0.6, 'Nm', 'max']]],
    ['max. 0.8 Nm', [[0.8, 'Nm', 'max.']]],
  ];
  it.each(plain)('the plain form %s: in a sentence, in a cell under a plain torque heading, and through a pasted step', (text, want) => {
    expect(reads(parseTorque(text))).toEqual(want);
    expect(codes(parseTorque(text))).toEqual([]);
    for (const hint of [undefined, 'Nm'] as const) {
      expect(reads(parseTorqueCell(text, hint)), `cell, ${hint ?? 'no unit in the heading'}`).toEqual(want);
      expect(codes(parseTorqueCell(text, hint))).toEqual([]);
    }
    // (After the sixth round's check, decision 5: a value alone is read only behind an instruction that puts fasteners in. Behind
    // "Close the lid." it is asked about with that sentence, kind B; this expected it read there.)
    const alone = !/^(?:Tighten|Torque)/.test(text);
    const step = pasted(`1. Fit the heatsinks.\n2. Close the lid. ${text}\n3. Fit the top lid.`);
    expect(step.torque).toEqual(alone ? [[], [], []] : [[], want, []]);
    expect(step.asked).toEqual(alone ? [TORQUE_CHECK] : []);
    const fitted = pasted(`1. Fit the heatsinks.\n2. Fit the lid with 4 screws. ${text}\n3. Fit the top lid.`);
    expect([fitted.torque, fitted.asked]).toEqual([[[], want, []], []]);
  });

  it.each([
    ['Fit the lid with 4 M3 screws and tighten to 0.6 Nm.'],
    ['Using a T10 driver, tighten the six screws to 0.6 Nm in a cross pattern.'],
    ['Install the fan wall. Tighten the 4 screws to 0.6 Nm. Connect the fan cable.'],
    ['Caution: the board is fragile. Fit the board and tighten the nine screws to 0.6 Nm.'],
    ['Tighten to 0.6 Nm. Then fit the lid.'],
    ['The screws must be tightened to 0.6 Nm.'],
    ['The screws are to be tightened evenly to 0.6 Nm.'],
    ['Secure with nine (9) M3 x 4 mm screws (P/N MS-0304-ZN) and tighten to 0.6 Nm.'],
    ['Tighten the screws in the order shown on the label to 0.6 Nm.'],
    ['Hand-tighten the standoffs, then torque to 0.6 Nm.'],
    ['First tighten all four screws finger tight, then tighten to 0.6 Nm.'],
    ['Tighten the two nuts to 0.6 Nm with a 7 mm socket.'],
    ['Tighten the screws to 0.6 Nm using a torque screwdriver.'],
    ['Tighten the captive screws to 0.6 Nm, working from the centre outwards.'],
    ['Fasten the rail to the chassis with three M5 screws (0.6 Nm).'],
    ['Secure the PSU cage with the four M4 screws (torque 0.6 Nm).'],
    ['Finally, tighten the four corner screws to 0.6 Nm.'],
    ['Set the torque driver to 0.6 Nm.'],
  ])('an ordinary step: %s', (text) => {
    expect(reads(parseTorque(text)), JSON.stringify(parseTorque(text))).toEqual([[0.6, 'Nm']]);
    expect(codes(parseTorque(text))).toEqual([]);
    const step = pasted(`1. Fit the heatsinks.\n2. ${text}\n3. Fit the top lid.`);
    expect(step.torque).toEqual([[], [[0.6, 'Nm']], []]);
    expect(step.asked).toEqual([]);
  });

  it('two torques in one sentence, or on two lines, are read when each says what it is for, and each keeps that as its note (R5)', () => {
    expect(reads(parseTorque('Tighten M3 to 0.6 Nm and M4 to 1.2 Nm.'))).toEqual([[0.6, 'Nm', 'M3'], [1.2, 'Nm', 'M4']]);
    expect(reads(parseTorque('Tighten the M3 screws to 0.6 Nm and the M4 screws to 1.2 Nm.'))).toEqual([[0.6, 'Nm', 'M3'], [1.2, 'Nm', 'M4']]);
    expect(reads(parseTorque('Tighten the nuts to 0.9 Nm and the screws to 0.6 Nm.'))).toEqual([[0.9, 'Nm', 'nuts'], [0.6, 'Nm', 'screws']]);
    const bullets = pasted('1. Fit the new heatsink.\n   - M3 screws: 0.6 Nm\n   - M4 screws: 1.2 Nm\n2. Fit the top lid.');
    expect(bullets.torque).toEqual([[[0.6, 'Nm', 'M3'], [1.2, 'Nm', 'M4']], []]);
    expect(bullets.asked).toEqual([]);
    // One torque said twice is written once; the thread size of a label stays with it.
    expect(reads(parseTorque('M3 screws: 0.6 Nm'))).toEqual([[0.6, 'Nm', 'M3']]);
    expect(reads(parseTorque('Tighten the lid screws to 0.6 Nm. Tighten the rail screws to 0.6 Nm.'))).toEqual([[0.6, 'Nm']]);
    // Two torques that do not say what each is for, or say the same thing, or one by its size and one by its noun: asked (kind A).
    for (const text of ['Tighten to 3 Nm, then to 6 Nm.', 'Tighten the lid screws to 0.6 Nm. Tighten the rail screws to 1.2 Nm.', 'Tighten the M3 screws to 0.6 Nm and the nuts to 1.2 Nm.', 'Tighten to 0.6 Nm.\nM4 screws: 1.2 Nm']) {
      expect(reads(parseTorque(text)), text).toEqual([]);
      expect(codes(parseTorque(text)).length, text).toBe(1);
      expect(codes(parseTorque(text)).includes(TORQUE_CHECK), text).toBe(false);
    }
  });

  it('every form of the list the tests hold the reader to is still read (the forms that the closed rules no longer read are in ASKED_A)', () => {
    for (const form of ACCEPTED) if (form.sentence) expect(reads(parseTorque(form.text)), form.text).toEqual(form.sentence);
    const accepted = new Set(ACCEPTED.filter((form) => form.sentence).map((form) => form.text));
    for (const text of ASKED_A) expect(accepted.has(text), text).toBe(false);
    for (const odd of ['.\n', ' (', '\nTBC\n', '\n? ', ' at ', ' strips at ', ' for now', ' I think ', '; ', ' and double']) expect(ODD_LONG.includes(odd), JSON.stringify(odd)).toBe(true);
  });
});

describe('P3, a value or a label that is a sentence of its own, after a finished sentence', () => {
  // (After the sixth round's check, decision 5: a value alone is read only behind an instruction that puts fasteners in. The
  // sentences of OTHER were in BEFORE, and the values alone behind them were expected read.)
  const BEFORE = ['Fit the lid with 4 screws.', 'Fit 4 screws.', 'Fit the 4 M3 screws.', 'Insert the screws (4x).', 'Start all four screws by hand.', 'Fit the lid, then the 4 screws.', 'Fit screws 1 to 4.'];
  const OTHER = ['Fit the bracket to the chassis.', 'Fit the fan at the rear.', 'Slide the tray in and close the latch.', 'Fit the top lid.', 'Fit the heatsinks (P/N SNK-1).', 'Put the lid on.', 'Lid on.', 'Fit the lid and the bezel.', 'Fit the cover from above.', 'Fit the PSU as shown.', 'Hold the board by its edges.', 'Place the heatsink on the CPU.', 'Seat the card in slot 3.'];
  const VALUES: [string, Got][] = [['0.6 Nm', [0.6, 'Nm']], ['Torque: 0.6 Nm', [0.6, 'Nm']], ['max. 0.8 Nm', [0.8, 'Nm', 'max.']], ['Torque 0.6 Nm', [0.6, 'Nm']], ['0.6 Nm max', [0.6, 'Nm', 'max']], ['Tighten to 0.6 Nm.', [0.6, 'Nm']]];
  it.each(BEFORE.map((text) => [text]))('after "%s" each of them reads, with nothing asked', (before) => {
    for (const [value, want] of VALUES) {
      const got = parseTorque(`${before} ${value}`);
      expect(reads(got), `${before} ${value}`).toEqual([want]);
      expect(codes(got), `${before} ${value}`).toEqual([]);
    }
  });
  it.each(OTHER.map((text) => [text]))('after "%s" a label and a tightening clause read; a value alone is asked about with that sentence (kind B)', (before) => {
    for (const [value, want] of VALUES) {
      const got = parseTorque(`${before} ${value}`);
      // (Seventh round, decision D5: "Lid on." does not begin as an instruction, and a label behind it is asked about with it too.
      // Expected [[want], []] for "Torque: 0.6 Nm" and "Torque 0.6 Nm" behind it.)
      if (before === 'Lid on.' && /^Torque/.test(value)) expect([reads(got), codes(got)], `${before} ${value}`).toEqual([[], [TORQUE_CHECK]]);
      else if (/^(?:Torque|Tighten)/.test(value)) expect([reads(got), codes(got)], `${before} ${value}`).toEqual([[want], []]);
      else expect([reads(got), codes(got)], `${before} ${value}`).toEqual([[], [TORQUE_CHECK]]);
    }
  });

  it('it is asked about when the last word of the sentence before leaves something open', () => {
    for (const text of [
      // a number the grammar cannot place, a single letter, a short form with its stop
      'Tighten to 0. 6 Nm',
      'Fit screw 3. 0.6 Nm',
      'Set c. 0.6 Nm',
      'Tighten to approx. 0.6 Nm x',
      // a lead-in, a join, a limit word, a "no" word
      'Tighten the screws to. 0.6 Nm',
      'Set the torque at. 0.6 Nm',
      'Fit the lid and. 0.6 Nm',
      'Not more than. 0.8 Nm',
      'Keep it to the maximum. 0.8 Nm',
      'Do not. 0.6 Nm',
      'Never. Torque: 0.6 Nm',
    ]) {
      expect(reads(parseTorque(text)), text).toEqual([]);
      expect(codes(parseTorque(text)).length, text).toBeGreaterThan(0);
    }
    // A label on a line of its own and its value on the next are the label; a line that ends in "to" leaves the value open.
    expect(reads(parseTorque('Torque:\n0.6 Nm'))).toEqual([[0.6, 'Nm']]);
    expect(reads(parseTorque('Tightening torque\n0.6 Nm'))).toEqual([[0.6, 'Nm']]);
    expect(codes(parseTorque('Max torque:\n0.8 Nm'))).toEqual(['TORQUE_UNREADABLE']);
    expect(codes(parseTorque('Tighten the screws to\n0.6 Nm'))).toEqual(['TORQUE_UNREADABLE']);
  });
});

describe('R4 and R5 through a pasted procedure: warnings, notes and checks are lines of their step', () => {
  it('a check that says the torque of the step again is no reason to ask; one that says another value is', () => {
    const same = pasted('1. Fit both heatsinks. Tighten to 0.9 N·m.\nCheck: All eight nuts are tightened to 0.9 N·m.\n2. Fit the top lid.');
    expect(same.torque).toEqual([[[0.9, 'Nm']], []]);
    expect(same.asked).toEqual([]);
    const other = pasted('1. Fit both heatsinks. Tighten to 0.9 N·m.\nCheck: All eight nuts are tightened to 1.2 N·m.\n2. Fit the top lid.');
    expect(other.torque).toEqual([[], []]);
    expect(other.asked).toEqual(['TORQUE_UNREADABLE', 'TORQUE_CHECK']);
    expect(other.notes[0]?.message).toBe('"All eight nuts are tightened to 1.2 N·m" could not be read as a torque. Type the value and its unit, or choose no torque.');
  });

  it('a warning that names another torque, or the same one, makes the torque of its step a question; one that names none does not', () => {
    const none = pasted('1. Fit the board. Tighten the nine screws to 0.6 Nm.\nCAUTION: Fit all nine screws loosely first. Then tighten them in the same order.\nCheck: The board does not rock.\n2. Fit the top lid.');
    expect(none.torque).toEqual([[[0.6, 'Nm']], []]);
    expect(none.asked).toEqual([]);
    const limit = pasted('1. Fit the board. Tighten the nine screws to 0.6 Nm.\nCAUTION: Over 0.8 Nm cracks the board.\nCheck: The board does not rock.\n2. Fit the top lid.');
    expect(limit.torque).toEqual([[], []]);
    // (Sixth round, N4: one question for the one odd line, not two. Before: ['TORQUE_UNREADABLE', 'TORQUE_CHECK'].)
    expect(limit.asked).toEqual(['TORQUE_CHECK']);
    expect(limit.notes[0]?.check).toMatchObject({ reading: { value: 0.6, unit: 'Nm' }, other: 'Over 0.8 Nm cracks the board' });
    const again = pasted('1. Fit the board. Tighten the nine screws to 0.6 Nm.\nNOTE: 0.6 Nm is the old value.\nCheck: The board does not rock.\n2. Fit the top lid.');
    expect(again.torque).toEqual([[], []]);
    expect(again.asked).toEqual(['TORQUE_CHECK']);
    // A warning that stands between two steps is a line of the step before it too.
    const between = pasted('1. Fit the board. Tighten the nine screws to 0.6 Nm.\nCAUTION: Over 0.8 Nm cracks the board.\n2. Fit the top lid.');
    expect(between.torque[0]).toEqual([]);
    expect(between.asked).toEqual(['TORQUE_CHECK']);
  });

  it('a note or a check that names a torque in a step from which none was read is asked about, never passed over', () => {
    for (const line of ['NOTE: Tighten to 0.6 Nm.', 'WARNING: Do not exceed 0.8 Nm.', 'Check that the screws are at 0.6 Nm.', 'Check: All screws are tightened to 0.6 Nm.']) {
      const step = pasted(`1. Fit the fan wall. Hold it by its edges.\n${line}\nCheck: The wall does not rock.\n2. Fit the top lid.`);
      expect(step.torque, line).toEqual([[], []]);
      expect(step.asked, line).toEqual(['TORQUE_UNREADABLE']);
    }
    // (Sixth round, N1: "Check|Verify|Make sure|Ensure that <thing> is|are tightened|torqued to VALUE" is the plain passive of a
    // tightening clause, and is read. Before, 'Make sure the screws are tightened to 0.6 Nm.' was asked about.)
    for (const line of ['Make sure the screws are tightened to 0.6 Nm.', 'Check that all 16 screws are tightened to 0.6 Nm.', 'Ensure that the four nuts are torqued to 0.6 Nm.', 'Verify that the screws are tightened to 0.6 Nm.']) {
      const step = pasted(`1. Fit the fan wall. Hold it by its edges.\n${line}\nCheck: The wall does not rock.\n2. Fit the top lid.`);
      expect(step.torque, line).toEqual([[[0.6, 'Nm']], []]);
      expect(step.asked, line).toEqual([]);
    }
  });

  it('a short line under a step that is no heading of its own is a line of that step', () => {
    for (const under of ['(max)', 'TBC', 'and a further 90°', 'max', '+ 1/4 turn']) {
      const step = pasted(`1. Fit the heatsinks. Tighten to 2 Nm\n\n${under}\n\n2. Fit the top lid.`);
      expect(step.torque, under).toEqual([[], []]);
      expect(step.asked, under).toEqual(['TORQUE_CHECK']);
    }
    // A heading of its own is not.
    const heading = pasted('1. Fit the heatsinks. Tighten to 2 Nm\n\nCables\n\n2. Fit the top lid.');
    expect(heading.torque).toEqual([[[2, 'Nm']], []]);
    expect(heading.asked).toEqual([]);
  });
});

describe('R6, text outside every step that names a torque', () => {
  const outside = (text: string) => {
    const intake = readProcedure(textToBlocks(text), { name: 'pasted', type: 'text' });
    return { torque: intake.steps.map((step) => step.torque.length), notes: intake.notes.filter((note) => note.code === 'TEXT_NAMES_TORQUE').map((note) => [note.level, note.message]), other: intake.notes.filter((note) => note.code.startsWith('TORQUE_')).map((note) => note.code) };
  };

  it.each([
    ['Title: Server\n\nTorque for all screws: 0.6 Nm\n\n1. Fit the fan wall\n2. Fit the top lid', 'Torque for all screws: 0.6 Nm'],
    ['Title: Server\n\nAll screws: 0.6 Nm unless stated.\n\n1. Fit the fan wall\n2. Fit the top lid', 'All screws: 0.6 Nm unless stated'],
    ['Title: Server\n\nGeneral: tighten all M3 screws to 0.6 Nm.\n\n1. Fit the fan wall\n2. Fit the top lid', 'General: tighten all M3 screws to 0.6 Nm'],
    ['Title: Server\n\n1. Fit the fan wall\n2. Fit the top lid\n\nTorque table\nM3\t0.6 Nm\nM4\t1.2 Nm', 'M3 0.6 Nm M4 1.2 Nm'],
  ])('%s', (text, quoted) => {
    const got = outside(text);
    // Nothing is read from it, and it is said at check level, with the text itself.
    expect(got.torque).toEqual([0, 0]);
    expect(got.notes).toEqual([['check', `This text names a torque and is not part of any step: "${quoted}". If it applies, add it to the steps it is for.`]]);
    expect(got.other).toEqual([]);
  });

  it('text outside the steps that names no torque is listed as before, and no more', () => {
    const got = outside('Title: Server\n\nRead all of this before you start.\n\n1. Fit the fan wall\n2. Fit the top lid');
    expect(got.notes).toEqual([]);
  });
});

describe('P4, questions that are true', () => {
  it('a unit cell that is a unit and a limit word folds into the unit and the note', () => {
    expect(parseUnitCell('Nm')).toEqual({ unit: 'Nm' });
    expect(parseUnitCell('Nm max')).toEqual({ unit: 'Nm', note: 'max' });
    expect(parseUnitCell('in-lb (max)')).toEqual({ unit: 'in-lb', note: 'max' });
    expect(parseUnitCell('max. Nm')).toEqual({ unit: 'Nm', note: 'max.' });
    for (const text of ['kNm', 'Nm or so', 'Nm + 90°', 'max', 'N']) expect(parseUnitCell(text), text).toBeNull();
    const sheet = (torque: string, unit: string) => {
      const grid = gridFromRows([['Step', 'Instruction', 'Part name', 'Quantity', 'Torque', 'Unit'], ['1', 'Fit the screws', 'Screw', '9', torque, unit]], { sheet: 'Steps' });
      const header = findHeader(grid);
      if (!header) throw new Error('no heading row');
      const intake = readStepSheet(grid, mapColumns(grid, header, 'steps'), { name: 'typed.xlsx', type: 'xlsx' });
      return { torque: intake.steps[0]?.torque.map((each) => each.value), asked: intake.notes.filter((note) => note.code.startsWith('TORQUE_')).map((note) => [note.code, note.message, note.unit]) };
    };
    expect(sheet('0.6', 'Nm max')).toEqual({ torque: [{ value: 0.6, unit: 'Nm', note: 'max', line: 'r:Steps!2' }], asked: [] });
    expect(sheet('0.6 min', 'Nm max').asked.map((each) => each[0])).toEqual(['TORQUE_UNREADABLE']);
    // A unit this tool cannot show is still said, and no unit is chosen for the author.
    expect(sheet('0.6', 'kNm').asked).toEqual([['TORQUE_UNIT_UNKNOWN', '"0.6 kNm" is in a unit this tool cannot show. Type the value in N·m, cN·m, in-lb, ft-lb or kgf·cm, or choose no torque.', null]]);
  });

  it('the sentence about a number that could be read two ways says to choose the unit when the text it shows names none', () => {
    expect(torqueRefused('TORQUE_UNCLEAR', '06 Nm')).toBe('"06 Nm" could be 6 or 0.6. Type the value.');
    expect(torqueRefused('TORQUE_UNCLEAR', '06')).toBe('"06" could be 6 or 0.6. Type the value and choose its unit.');
    expect(torqueRefused('TORQUE_UNCLEAR', 'Tighten to 06 Nm', '06 Nm')).toBe('"Tighten to 06 Nm" could be 6 or 0.6. Type the value.');
    expect(torqueRefused('TORQUE_UNCLEAR', '1,000')).toBe('"1,000" could be read two ways, because of the comma. Type the value and choose its unit.');
  });
});

describe('P5, a number this tool cannot hold', () => {
  it.each([['12345678901234567890'], ['9007199254740993'], ['0.1234567890123456789'], ['0.6000000000000000001'], ['9'.repeat(400)]])('%s Nm is asked about, in a sentence and in a cell, and never written rounded or as nothing', (digits) => {
    for (const got of [parseTorque(`Tighten to ${digits} Nm.`), parseTorqueCell(`${digits} Nm`), parseTorqueCell(digits, 'Nm')]) {
      expect(reads(got)).toEqual([]);
      expect(codes(got)).toEqual(['TORQUE_UNCLEAR']);
    }
  });
  it('fifteen digits that count are read, and the sentence about more says why', () => {
    expect(reads(parseTorqueCell('123456789012345 Nm'))).toEqual([[123456789012345, 'Nm']]);
    expect(reads(parseTorqueCell('0.000000000000001 Nm'))).toEqual([[1e-15, 'Nm']]);
    expect(torqueRefused('TORQUE_UNCLEAR', '12345678901234567890 Nm')).toBe('"12345678901234567890 Nm" has more digits than this tool can keep. Type the value.');
  });
});

describe('P6, one sentence with very many values', () => {
  it('is refused with one question, in a time that does not grow with the square of its length', () => {
    const time = (count: number): number => {
      let best = Infinity;
      for (let run = 0; run < 3; run += 1) {
        const start = performance.now();
        const got = parseTorque('Tighten to 0.6 Nm '.repeat(count));
        best = Math.min(best, performance.now() - start);
        expect(got).toHaveLength(1);
        expect(got[0]?.ok).toBe(false);
      }
      return best;
    };
    time(100);
    const three = time(3000);
    const twelve = time(12000);
    console.info(`P6: 3,000 values in one sentence: ${Math.round(three)} ms; 12,000: ${Math.round(twelve)} ms`);
    expect(three).toBeLessThan(250);
    expect(twelve).toBeLessThan(Math.max(8 * three, 400));
    // Forty values in one sentence are still read value by value: each is asked about or read as the rules say.
    expect(reads(parseTorque(`Tighten M3 to 0.6 Nm${' and M3 to 0.6 Nm'.repeat(30)}.`))).toEqual([[0.6, 'Nm']]);
    expect(codes(parseTorque(`Tighten M3 to 0.6 Nm${' and M3 to 0.6 Nm'.repeat(45)}.`))).toEqual(['TORQUE_UNREADABLE']);
  });

  it('one step with very many sentences that are not understood is asked about once, not once for each of them', () => {
    // (A file with more steps than this tool keeps: what is over stays as lines of the last step, each with its list number before it.
    // That step had 2,001 questions before.)
    const lines = Array.from({ length: 60 }, (_, index) => `${1000 + index}. Tighten the screws to 0.6 Nm (5.3 in-lb).`);
    const got = parseTorque(`Tighten the screws to 0.6 Nm.\n${lines.join('\n')}`);
    expect(reads(got)).toEqual([]);
    expect(codes(got)).toEqual(['TORQUE_UNREADABLE']);
    // Up to forty, each is asked about by itself.
    expect(codes(parseTorque(lines.slice(0, 3).join('\n'))).length).toBeGreaterThan(1);
    const text = `Title: S\n\n${Array.from({ length: 1100 }, (_, index) => `${index + 1}. Tighten the screws to 0.6 Nm (5.3 in-lb).`).join('\n')}`;
    const intake = readProcedure(textToBlocks(text), { name: 'pasted', type: 'text' });
    const last = intake.steps[intake.steps.length - 1];
    expect(intake.notes.filter((note) => note.code.startsWith('TORQUE_')).map((note) => note.code)).toEqual(['TORQUE_UNREADABLE']);
    expect(last?.torque).toEqual([]);
    expect(intake.steps.filter((step) => step.torque.length === 1)).toHaveLength(intake.steps.length - 1);
  });
});

describe('P7, small readings', () => {
  it('behind a sentence that was not understood, the value that starts the next line is not read', () => {
    for (const text of ['0.6 Nm equals .\n5.3 in-lb', '5 Nm ±.\n 0.5 Nm', '0.6 Nm / 5.3 in-lb / .\n0.44 ft-lb', 'The thread strips at 1.2 Nm.\n0.8 Nm']) {
      expect(reads(parseTorque(text)), text).toEqual([]);
      expect(codes(parseTorque(text)).length, text).toBeGreaterThan(0);
    }
  });
  it('a number that ends a line with a stop behind it is not "how often"', () => {
    for (const text of ['4 x 0..\n6 Nm', '4 × 0..\n6 Nm', '0.\nTBC\n6 Nm']) {
      expect(reads(parseTorque(text)), text).toEqual([]);
      expect(codes(parseTorque(text)).length, text).toBeGreaterThan(0);
    }
  });
  it('the same size and value twice in a cell is one torque', () => {
    expect(reads(parseTorqueCell('M3: 0.6 Nm; M3: 0.6 Nm'))).toEqual([[0.6, 'Nm']]);
    expect(reads(parseTorqueCell('M3: 0.6 Nm; M4: 1.2 Nm; M3: 0.6 Nm'))).toEqual([[0.6, 'Nm', 'M3'], [1.2, 'Nm', 'M4']]);
    // (Sixth round: two torques for one size do not say which screws each is for. Before, both were written with the note "M3".)
    expect(reads(parseTorqueCell('M3: 0.6 Nm; M3: 0.8 Nm'))).toEqual([]);
    expect(parseTorqueCell('M3: 0.6 Nm; M3: 0.8 Nm')).toEqual([{ ok: false, code: 'TORQUE_TWO', seen: 'M3: 0.6 Nm; M3: 0.8 Nm' }]);
  });
  it('a limit word that leads in to the second saying of a value is asked about, in a cell and in a sentence', () => {
    for (const got of [parseTorqueCell('0.6 Nm, under 5.3 in-lb'), parseTorque('Tighten to 0.6 Nm, under 5.3 in-lb.'), parseTorque('0.6 Nm (max 5.3 in-lb)')]) {
      expect(reads(got)).toEqual([]);
      expect(got.length).toBe(1);
    }
    // A limit word behind the second saying, and "about" before it, are as before.
    expect(reads(parseTorqueCell('0.6 Nm, 5.3 in-lb max'))).toEqual([[0.6, 'Nm', 'max']]);
    expect(reads(parseTorqueCell('0.6 Nm (approx. 5.3 in-lb)'))).toEqual([[0.6, 'Nm']]);
  });
});

describe('P2, the sheet rules', () => {
  const sheet = (headings: string[], ...rows: string[][]) => {
    const grid = gridFromRows([['Step', 'Instruction', 'Part name', 'Quantity', ...headings], ...rows.map((row, index) => [String(index + 1), 'Fit the screws', 'Screw', '9', ...row])], { sheet: 'Steps' });
    const header = findHeader(grid);
    if (!header) throw new Error('no heading row');
    const map = mapColumns(grid, header, 'steps');
    const intake = readStepSheet(grid, map, { name: 'typed.xlsx', type: 'xlsx' });
    return {
      map,
      grid,
      intake,
      roles: map.columns.slice(4).map((column) => column.role),
      torque: intake.steps.map((step) => step.torque.map((each): Got => (each.value.note !== undefined ? [each.value.value, each.value.unit, each.value.note] : [each.value.value, each.value.unit]))),
      asked: intake.notes.filter((note) => note.code.startsWith('TORQUE_')).map((note) => [note.code, note.message]),
      notes: intake.notes,
    };
  };

  it.each([['Torque rev A'], ['Torque rev. B (Nm)'], ['Torque date'], ['Torque (supplier value)'], ['Torque cost']])('S1: "%s" holds the word torque and is never "not used": every filled cell is asked about, with the heading', (heading) => {
    const got = sheet([heading], ['0.8 Nm'], [''], ['0.6']);
    expect(got.roles).toEqual(['torque']);
    expect(got.torque).toEqual([[], [], []]);
    expect(got.asked.map((each) => each[0])).toEqual(['TORQUE_UNREADABLE', 'TORQUE_UNREADABLE']);
    expect(got.asked[0]?.[1]).toBe(`"${heading}: 0.8 Nm" could not be read as a torque. Type the value and its unit, or choose no torque.`);
    expect(got.notes.some((note) => note.code === 'COLUMN_UNUSED')).toBe(false);
  });

  it.each([['Tq'], ['Tightening'], ['Spec'], ['Setting'], ['Value'], ['Driver setting']])('S2: a column headed "%s" that is not used and whose cells read as torques: one item for the column, and nothing is written from it', (heading) => {
    const got = sheet([heading], ['0.6 Nm'], ['5.3 in-lb'], ['-'], ['']);
    expect(got.roles).toEqual([null]);
    expect(got.torque).toEqual([[], [], [], []]);
    expect(got.asked).toEqual([]);
    // In the Intake the column is named by its letter only: nothing of a column that is not used is kept.
    expect(got.notes.filter((note) => note.code === 'COLUMN_LIKE_TORQUE').map((note) => [note.level, note.message])).toEqual([['check', 'Column E is not used, and every filled cell in it reads as a torque. Nothing was read from it. If it holds the torques, choose Torque for it and read the file again.']]);
    expect(JSON.stringify(got.intake)).not.toContain('5.3 in-lb');
    expect(JSON.stringify(got.intake)).not.toContain(`"${heading}"`);
    // On the screen it is said with its heading and one of its cells.
    expect(verifyColumns(got.grid, got.map).filter((note) => note.code === 'COLUMN_LIKE_TORQUE_SHOWN').map((note) => [note.level, note.message])).toEqual([
      ['check', `Column E, headed "${heading}", was not read as the torque, but its cells read as torques, such as "0.6 Nm". Nothing was read from it. If it holds the torques, choose Torque for it.`],
    ]);
  });

  it('S2: a column that is not used and holds other things is only "not used"', () => {
    for (const cells of [['0.6 Nm', 'see drawing'], ['T20', 'T10'], ['12', '14'], ['-', '']]) {
      const got = sheet(['Spec'], ...cells.map((cell) => [cell]));
      expect(got.notes.some((note) => note.code === 'COLUMN_LIKE_TORQUE'), cells.join(' | ')).toBe(false);
    }
  });

  it.each([
    ['Angle', '90°'],
    ['Angle (°)', '90'],
    ['Turn', '1/4'],
    ['Then', '+ 90°'],
    ['Tolerance', '±0.05'],
    ['Limit', 'max'],
    ['Min/Max', 'max'],
  ])('S3: a column headed "%s" beside the torque column, with "%s" on a row that has a torque: that torque is a question of kind B', (heading, cell) => {
    const got = sheet(['Torque (Nm)', heading], ['2', cell], ['0.6', '']);
    expect(got.roles).toEqual(['torque', 'torqueWith']);
    // The row with the cell: no torque is written, and the question carries the reading and quotes the cell. The row without: read as ever.
    expect(got.torque).toEqual([[], [[0.6, 'Nm']]]);
    const note = got.notes.find((each) => each.code === TORQUE_CHECK);
    // (After the sixth round's check, a: the cell is quoted as written, "2", with the heading its unit comes from. This expected
    // sentence '2 Nm' and the message '"2 Nm" was read as 2 N·m. ...', words the file does not hold.)
    expect(note).toMatchObject({ level: 'check', step: 's:Steps!2', line: 'r:Steps!2', unit: 'Nm', check: { reading: { value: 2, unit: 'Nm' }, sentence: '2', heading: 'Torque (Nm)', other: `${heading}: ${cell}`, rule: 'torque.heading-unit' } });
    expect(note?.message).toBe(`"2" in the column "Torque (Nm)" was read as 2 N·m. This step also says "${heading}: ${cell}". Keep 2 N·m, type another value and its unit, or remove the torque.`);
    expect(got.notes.some((each) => each.code === 'COLUMN_UNUSED')).toBe(false);
  });

  it('S3: such a heading goes with the torque only beside its columns; anywhere else it says something else', () => {
    expect(sheet(['Limit']).roles).toEqual([null]);
    expect(sheet(['Torque', 'Unit', 'Angle']).roles).toEqual(['torque', 'torqueUnit', 'torqueWith']);
    expect(sheet(['Angle', 'Torque']).roles).toEqual(['torqueWith', 'torque']);
    // (Sixth round, N7: in a sheet with one torque column such a heading goes with the torque wherever it stands. Before: ['torque', 'tool', null].)
    expect(sheet(['Torque', 'Tool', 'Angle']).roles).toEqual(['torque', 'tool', 'torqueWith']);
    // In a sheet with two torque columns it does so only beside the torque's columns.
    expect(sheet(['Torque (Nm)', 'Torque (in-lb)', 'Tool', 'Angle']).roles).toEqual(['torque', 'torque', 'tool', null]);
    // A torque that is asked about anyway stays a question of kind A.
    expect(sheet(['Torque (Nm)', 'Angle'], ['5-7', '90°']).asked.map((each) => each[0])).toEqual(['TORQUE_RANGE']);
  });

  it('S4: a Torque cell that is only a dash, "n/a", "na", "none" or "no" gives no torque and no question, and they are counted once', () => {
    const got = sheet(['Torque'], ['-'], ['–'], ['—'], ['n/a'], ['N/A'], ['na'], ['none'], ['No'], ['0.6 Nm'], ['']);
    expect(got.torque).toEqual([[], [], [], [], [], [], [], [], [[0.6, 'Nm']], []]);
    expect(got.asked).toEqual([]);
    expect(got.notes.filter((note) => note.code === 'NO_TORQUE_ROWS').map((note) => [note.level, note.message])).toEqual([['info', '8 rows give no torque (a dash or n/a).']]);
    expect(sheet(['Torque'], ['-']).notes.find((note) => note.code === 'NO_TORQUE_ROWS')?.message).toBe('1 row gives no torque (a dash or n/a).');
    // Words that say something else are still asked about.
    const words = sheet(['Torque'], ['TBD'], ['hand tight'], ['see note'], ['--'], ['?']);
    expect(words.torque).toEqual([[], [], [], [], []]);
    expect(words.asked.map((each) => each[0])).toEqual(['TORQUE_UNREADABLE', 'TORQUE_UNREADABLE', 'TORQUE_UNREADABLE', 'TORQUE_UNREADABLE', 'TORQUE_UNREADABLE']);
    expect(words.notes.some((note) => note.code === 'NO_TORQUE_ROWS')).toBe(false);
  });

  it('S5: a bare least and most in two columns are one range question, and an equal least and most are one torque', () => {
    const bare = sheet(['Torque min', 'Torque max'], ['0.6', '0.8'], ['0.7', '0.7'], ['0.6 Nm', '0.8 Nm'], ['0.7 Nm', '0.7 Nm'], ['0.6', '']);
    expect(bare.torque).toEqual([[], [], [], [[0.7, 'Nm']], []]);
    expect(bare.asked).toEqual([
      ['TORQUE_RANGE', '"min 0.6, max 0.8" is a range. Type the one value to show, or choose no torque.'],
      ['TORQUE_NO_UNIT', 'The torque "0.7" has no unit. Type the value and choose its unit, or choose no torque.'],
      ['TORQUE_RANGE', '"min 0.6 Nm, max 0.8 Nm" is a range. Type the one value to show, or choose no torque.'],
      ['TORQUE_NO_UNIT', 'The torque "0.6" has no unit. Type the value and choose its unit, or choose no torque.'],
    ]);
    const headed = sheet(['Min torque (Nm)', 'Max torque (Nm)'], ['0.6', '0.8'], ['0.8', '0.8']);
    expect(headed.torque).toEqual([[], [[0.8, 'Nm']]]);
    expect(headed.asked).toEqual([['TORQUE_RANGE', '"min 0.6 Nm, max 0.8 Nm" is a range. Type the one value to show, or choose no torque.']]);
  });
});

describe('the cost side: the two procedure fixtures and forty ordinary step sentences', () => {
  const DIR = resolve(process.cwd(), 'fixtures', 'standin-4u', 'instructions');
  const count = (text: string) => {
    const intake = readProcedure(textToBlocks(text), { name: 'pasted', type: 'text' });
    const torque = intake.notes.filter((note) => note.level === 'check' && note.code.startsWith('TORQUE_'));
    return { a: torque.filter((note) => note.code !== TORQUE_CHECK), b: torque.filter((note) => note.code === TORQUE_CHECK), torques: intake.steps.flatMap((step) => step.torque) };
  };

  it('the clean procedure: no question of kind A, and one of kind B (the sentence behind the torque of the heatsinks begins with no verb)', () => {
    const got = count(readFileSync(resolve(DIR, 'sources', 'procedure-clean.txt'), 'utf8'));
    expect(got.a.map((note) => note.message)).toEqual([]);
    expect(got.b.map((note) => note.check?.other)).toEqual(['Four nuts on each heatsink, a little at a time, in the order 1 to 4 printed on it']);
    expect(got.torques.map((each) => [each.value.value, each.value.unit])).toEqual([[0.6, 'Nm'], [0.6, 'Nm']]);
  });

  it('the messy procedure: its one seeded range (kind A), and the same one of kind B', () => {
    const got = count(readFileSync(resolve(DIR, 'procedure-messy.txt'), 'utf8'));
    expect(got.a.map((note) => note.message)).toEqual(['"Tighten to 0.5 to 0.7 Nm" gives a range. Type the one value to show, or choose no torque.']);
    expect(got.b.map((note) => note.check?.other)).toEqual(['Four nuts on each heatsink, a little at a time, in the order 1 to 4 printed on it']);
    expect(got.torques.map((each) => [each.value.value, each.value.unit])).toEqual([[0.6, 'Nm']]);
  });

  // Written before they were run, as a work instruction would say them. An ordinary sentence with a question of kind A is a defect of the lists.
  const FORTY = [
    'Fit the lid with 4 M3 screws and tighten to 0.6 Nm.',
    'Secure the fan bracket with two M4 screws. Tighten to 1.2 Nm.',
    'Tighten the four captive screws to 0.8 Nm in a diagonal pattern.',
    'Using a T20 driver, tighten the six screws to 1.5 Nm.',
    'Place the heatsink on the processor. Tighten the screws in the order shown on the label to 0.9 Nm.',
    'Install the power supply and secure it with the thumbscrew. Torque: 0.5 Nm.',
    'Fasten the rail to the chassis with three M5 screws (2.5 Nm).',
    'Torque the busbar nuts to 6 Nm.',
    'Insert the eight screws and tighten them evenly to 0.6 Nm.',
    'Refit the top cover. Tighten the two thumbscrews by hand.',
    'Tighten all screws to 0.6 Nm (5.3 in-lb).',
    'Secure the board with nine M3 x 6 screws. Tighten to 0.6 N·m, starting from the centre.',
    'Attach the handle using two M4 x 10 screws; tighten to 1.2 Nm.',
    'Fit the riser card and tighten its screw to 0.5 Nm. Connect the riser cable.',
    'Tighten the screws to 12 in-lb using a torque screwdriver.',
    'Hand-tighten the standoffs, then torque to 0.4 Nm.',
    'Fit the GPU bracket. Tighten the M3 screws to 0.6 Nm and the M4 screws to 1.2 Nm.',
    'Mount the fan wall in the chassis and secure it with four screws. Tightening torque: 0.8 Nm.',
    'Tighten each screw to 0.6 Nm. Do not overtighten.',
    'Slide the drive cage in until it clicks. Fasten with 2 screws to 0.6 Nm.',
    'Tighten the terminal screws to 1.2 Nm max.',
    'Lower the lid and tighten the 6 screws to 0.6 Nm in the order shown.',
    'Screw down the cover to 0.6 Nm.',
    'Tighten the heatsink screws in a cross pattern to 0.9 Nm.',
    'Fit the backplane with 6 screws. 0.6 Nm.',
    'First tighten all four screws finger tight, then tighten to 1.0 Nm.',
    'Secure the PSU cage with the four M4 screws (torque 1.2 Nm).',
    'Tighten the two nuts to 2 Nm with a 7 mm socket.',
    'Attach the ground strap to the stud and tighten the nut to 1.5 Nm. Check that the strap cannot rotate.',
    'Make sure the gasket is seated. Tighten the screws to 0.6 Nm.',
    'Tighten to 0.6 Nm. Repeat for the second heatsink.',
    'The screws must be tightened to 0.6 Nm.',
    'Tighten the screws alternately to a torque of 0.6 Nm.',
    'Install the front bezel and tighten the screws to 0.5 Nm (4.4 in-lb).',
    'Fit the cable clamp, then tighten the screw to 0.4 Nm.',
    'Tighten M3 screws to 0.6 Nm.',
    'Note: use a calibrated driver. Tighten the 4 screws to 0.6 Nm.',
    'Tighten the captive screws to 0.6 Nm, working from the centre outwards.',
    'Fit the side panel. Secure with 3 screws and tighten to 0.6 Nm. Close the latch.',
    'Finally, tighten the four corner screws to 0.8 Nm.',
  ];
  it('forty ordinary step sentences: none gets a question of kind A, and one gets one of kind B ("Do not overtighten.")', () => {
    expect(FORTY).toHaveLength(40);
    const a: string[] = [];
    const b: string[] = [];
    let read = 0;
    for (const text of FORTY) {
      for (const got of [parseTorque(text), ...[count(`1. Fit the heatsinks.\n2. ${text}\n3. Fit the top lid.`)].map((each) => [...each.a.map((note) => ({ ok: false as const, code: note.code, seen: '' })), ...each.b.map((note) => ({ ok: false as const, code: note.code, seen: '' }))])]) {
        if (got.some((each) => !each.ok && each.code !== TORQUE_CHECK) && !a.includes(text)) a.push(text);
        if (got.some((each) => !each.ok && each.code === TORQUE_CHECK) && !b.includes(text)) b.push(text);
      }
      if (parseTorque(text).some((each) => each.ok)) read += 1;
    }
    expect(a).toEqual([]);
    expect(b).toEqual(['Tighten each screw to 0.6 Nm. Do not overtighten.']);
    // (One of the forty names no torque: "Tighten the two thumbscrews by hand.")
    expect(read).toBe(38);
  });
});

describe('R1a, what is tightened: a thing, never a free word of how much or how far', () => {
  // (Each of these read 0.6 N·m with nothing asked before: any plain word passed as "what is tightened".)
  it.each([
    ['Tighten only to 0.6 Nm.'],
    ['Tighten almost to 0.6 Nm.'],
    ['Tighten half to 0.6 Nm.'],
    ['Tighten highest to 0.6 Nm.'],
    ['Tighten initially to 0.6 Nm.'],
    ['Tighten again to 0.6 Nm.'],
    ['Tighten the screws only to 0.6 Nm.'],
    ['Tighten the screws nearly to 0.6 Nm.'],
    ['Tighten the screws exactly to 0.6 Nm.'],
    ['Tighten the screws allegedly to 0.6 Nm.'],
    ['Tighten the 9 screws used to be to 0.6 Nm.'],
    ['Tighten the 9 screws to be verified to 0.6 Nm.'],
    ['Tighten the clamp only to 2 Nm.'],
    ['Tighten 45 degrees to 0.6 Nm.'],
    ['Tighten a half turn to 0.6 Nm.'],
    ['Tighten the screws a quarter turn to 0.6 Nm.'],
    ['Tighten the nuts twice to 0.9 Nm.'],
    ['Tighten again the screws to 0.6 Nm.'],
    ['Tighten highest the screws to 0.6 Nm.'],
    ['Tighten the nuts to 0.9 N·m and maximal the screws to 5 in-lb.'],
    ['Tighten the nuts to 0.9 N·m and lower the screws to 5 in-lb.'],
  ])('asked, nothing read: %s', (text) => {
    const got = parseTorque(text);
    expect(reads(got), JSON.stringify(got)).toEqual([]);
    expect(codes(got).length).toBeGreaterThan(0);
    expect(codes(got)).not.toContain(TORQUE_CHECK);
  });

  it.each([
    ['Tighten the screws to 0.6 Nm.'],
    ['Tighten lid screws to 0.6 Nm.'],
    ['Tighten screws to 0.6 Nm.'],
    ['Tighten them to 0.6 Nm.'],
    ['Tighten firmly to 0.6 Nm.'],
    ['Tighten the screws firmly to 0.6 Nm.'],
    ['Tighten the screws alternately to a torque of 0.6 Nm.'],
    ['Tighten the screws on the cover to 0.6 Nm.'],
    ['Tighten the screws of step 3 to 0.6 Nm.'],
    ['Tighten the screws and the nuts to 0.6 Nm.'],
    ['Tighten the clamp to 0.6 Nm.'],
    ['Tighten the cable gland nut to 0.6 Nm.'],
    ['Tighten all four to 0.6 Nm.'],
    ['Tighten both the nuts to 0.6 Nm.'],
    ['Tighten all the screws to 0.6 Nm.'],
    ['Tighten each of the screws to 0.6 Nm.'],
    ['Tighten firmly the screws to 0.6 Nm.'],
  ])('read, nothing asked: %s', (text) => {
    const got = parseTorque(text);
    expect(reads(got), JSON.stringify(got)).toEqual([[0.6, 'Nm']]);
  });

  it('two torques of one sentence: a thing that names two fasteners does not say which one the torque is for', () => {
    // (This read 0.9 N·m "screw" and 5 in-lb "screws" before.)
    const got = parseTorque('Tighten the nuts per screw to 0.9 N·m and the screws to 5 in-lb.');
    expect(reads(got)).toEqual([]);
    expect(codes(got).length).toBeGreaterThan(0);
    // "screw" and "screws" are one thing said twice, not two.
    expect(reads(parseTorque('Tighten the screw to 0.9 N·m and the screws to 5 in-lb.'))).toEqual([]);
  });
});

describe('R4, a line that is a signal word and a limit word and nothing else', () => {
  // (Each of these read the torque with nothing asked before: "NOTE" was taken as a word of the line.)
  it.each([
    ['Tighten to 0.6 Nm.\nNOTE: max', 'Tighten to 0.6 Nm'],
    ['0.8 Nm\nNOTE: maximum', '0.8 Nm'],
    ['Tighten to 0.6 Nm.\nCaution: at least', 'Tighten to 0.6 Nm'],
    ['Tighten to 0.6 Nm.\nNote: TBC', 'Tighten to 0.6 Nm'],
    ['Tighten to 0.6 Nm.\nNOTE: approx', 'Tighten to 0.6 Nm'],
    ['Tighten to 0.6 Nm.\nNOTE: or more', 'Tighten to 0.6 Nm'],
  ])('kind B: %j', (text, sentence) => {
    const got = parseTorque(text);
    expect(reads(got), JSON.stringify(got)).toEqual([]);
    expect(codes(got)).toEqual([TORQUE_CHECK]);
    const check = got.flatMap((read) => (!read.ok && read.check ? [read.check] : []))[0];
    expect(check?.sentence).toBe(sentence);
  });

  it('a note that is an ordinary sentence stays a note', () => {
    expect(reads(parseTorque('Tighten to 0.6 Nm.\nNote: keep the lid level.'))).toEqual([[0.6, 'Nm']]);
  });
});

describe('R3 and R4, what goes on behind a torque may not speak of the value', () => {
  // (Each of these read 0.6 N·m with nothing asked before.)
  it('a clause that goes on in the same sentence: asked (kind A)', () => {
    for (const text of ['Tighten to 0.6 Nm, then fit the lid and double the torque.', 'Tighten to 0.6 Nm, then check the value in the table.', 'Tighten to 0.6 Nm and continue for one more turn.']) {
      const got = parseTorque(text);
      expect(reads(got), text).toEqual([]);
      expect(codes(got), text).toEqual(['TORQUE_UNREADABLE']);
    }
    // An ordinary clause that goes on is read as before.
    expect(reads(parseTorque('Tighten to 0.6 Nm, then fit the lid.'))).toEqual([[0.6, 'Nm']]);
    expect(reads(parseTorque('Tighten to 0.6 N·m, starting from the centre.'))).toEqual([[0.6, 'Nm']]);
  });

  it('a tool with "a higher torque setting" in the next sentence: check this torque (kind B)', () => {
    expect(codes(parseTorque('Tighten to 0.6 Nm.\nUse a screwdriver with a higher torque setting.'))).toEqual([TORQUE_CHECK]);
    // The tool by itself stays an ordinary sentence.
    expect(reads(parseTorque('Tighten to 0.6 Nm.\nUse a torque screwdriver.'))).toEqual([[0.6, 'Nm']]);
    expect(reads(parseTorque('Use a torque screwdriver. Tighten to 0.6 Nm.'))).toEqual([[0.6, 'Nm']]);
    expect(reads(parseTorque('Tighten the screws to 0.6 Nm using a torque screwdriver.'))).toEqual([[0.6, 'Nm']]);
  });
});
