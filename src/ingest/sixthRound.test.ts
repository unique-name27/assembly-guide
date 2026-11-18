// The sixth round in the readers. The closed rules of the fifth round cost the author too much typing: this round widens the
// closed forms (N1), asks about a plain sentence that is no closed form with its reading in hand (N2, the self check: kind B that
// quotes only its own sentence), reads a label and asks about a lone value behind any finished sentence (N3), asks once about
// one odd sentence (N4), takes a short line straight under a step for a line of that step (N5), never passes a torque over in a
// text it does not read as English (N6), and knows more columns that go with the torque (N7). ASKED_A and ASKED_B of
// torqueForms.ts stay asked exactly as they were (src/ingest/fifthRound.test.ts holds them to it).
import { describe, expect, it } from 'vitest';
import { textToBlocks } from './blocks';
import { EIGHTY, FIRST_SIXTY, SECOND_SIXTY, type Ordinary } from './costSentences';
import { gridFromRows } from './grid';
import { findHeader, mapColumns } from './headers';
import { torqueRefused, torqueUnitOf } from './noteWords';
import { looksEnglish, readProcedure } from './procedure';
import { readStepSheet } from './stepSheet';
import { ACCEPTED, ACCEPTED_WIDER, ASKED_A } from './torqueForms';
import { judgeStep, parseTorque, parseTorqueCell, readPiece, sentences, TORQUE_CHECK } from './values';

type Got = [number, string] | [number, string, string];
const want = (value: { value: number; unit: string; note?: string }): Got => (value.note !== undefined ? [value.value, value.unit, value.note] : [value.value, value.unit]);
const reads = (list: ReturnType<typeof parseTorque>): Got[] => list.flatMap((read): Got[] => (read.ok ? [want(read.value)] : []));
const codes = (list: ReturnType<typeof parseTorque>): string[] => list.flatMap((read) => (read.ok ? [] : [read.code]));
const checks = (list: ReturnType<typeof parseTorque>) => list.flatMap((read) => (!read.ok && read.check ? [read.check] : []));
/** A pasted procedure: the torques of its steps, and its notes about torque. */
const pasted = (text: string) => {
  const intake = readProcedure(textToBlocks(text), { name: 'pasted', type: 'text' });
  const notes = intake.notes.filter((note) => note.level === 'check' && /TORQUE/.test(note.code));
  return { intake, torque: intake.steps.map((step) => step.torque.map((each) => want(each.value))), asked: notes.map((note) => note.code), notes };
};
/** One step of a pasted procedure, between two plain steps: what the step holds, and the questions about it. */
const step = (text: string) => {
  const got = pasted(`1. Fit the heatsinks.\n2. ${text}\n3. Fit the top lid.`);
  const kind: 'A' | 'B' | 'read' | 'nothing' = got.notes.some((note) => note.code !== TORQUE_CHECK) ? 'A' : got.notes.length > 0 ? 'B' : (got.torque[1] ?? []).length > 0 ? 'read' : 'nothing';
  return { ...got, kind, mine: got.torque[1] ?? [] };
};
const plain = (text: string, value: Got[]): void => {
  expect(parseTorque(text).map((read) => (read.ok ? want(read.value) : read.code)), text).toEqual(value);
  const got = step(text);
  expect([got.kind, got.mine], text).toEqual(['read', value]);
};

describe('N1, the wider closed forms: each reads with no question, as a sentence and as a pasted step', () => {
  it.each([
    // articles and words of place do not count toward the limit of pieces, and a place may run on
    ['Tighten the two captive screws on the riser to 0.5 Nm.', [0.5, 'Nm']],
    ['Tighten the screws at the rear of the chassis to 0.6 Nm.', [0.6, 'Nm']],
    ['Tighten the screws on the left side of the fan wall to 0.6 Nm.', [0.6, 'Nm']],
    ['Tighten the six screws around the edge of the lid to 0.6 Nm.', [0.6, 'Nm']],
    // the one relative clause
    ['Tighten the four screws that hold the fan to 0.6 Nm.', [0.6, 'Nm']],
    ['Tighten the screws that secure the fan to 0.6 Nm.', [0.6, 'Nm']],
    ['Tighten the two screws that retain the riser to 0.5 Nm.', [0.5, 'Nm']],
    ['Tighten the screw that fixes the bracket to 0.5 Nm.', [0.5, 'Nm']],
    // letters or numbers straight behind a fastener noun
    ['Tighten screws A and B to 0.6 Nm.', [0.6, 'Nm']],
    ['Tighten nuts 1 to 4 to 0.9 Nm.', [0.9, 'Nm']],
    ['Tighten screws 1, 2, 3 and 4 to 0.6 Nm.', [0.6, 'Nm']],
    ['Seat the heatsink and tighten nuts 1 to 4 to 0.9 Nm.', [0.9, 'Nm']],
    // inch thread sizes, with the hash and without it
    ['Tighten the #6-32 screws to 8 in-lb.', [8, 'in-lb']],
    ['Tighten the 6-32 screws to 8 in-lb in a cross pattern.', [8, 'in-lb']],
    ['Torque the four #8-32 screws to 18 in-lb.', [18, 'in-lb']],
    ['Tighten the 8-32 screws on the fan bracket to 18 in-lb.', [18, 'in-lb']],
    ['Tighten the 10-32 screws to 3 Nm.', [3, 'Nm']],
    ['Tighten the two #10-32 nuts to 25 in-lb.', [25, 'in-lb']],
    ['Tighten the 1/4-20 bolts to 9 Nm.', [9, 'Nm']],
    ['Tighten the 1/4"-20 bolts to 75 in-lb.', [75, 'in-lb']],
    ['Tighten the two rear 10-32 screws to 25 in-lb.', [25, 'in-lb']],
    ['Secure the cover with six #6-32 x 1/4 screws and tighten to 8 in-lb.', [8, 'in-lb']],
    ['Fasten the PSU with four 6-32 screws (8 in-lb).', [8, 'in-lb']],
    // a size in brackets straight behind the thing
    ['Tighten the 8 screws (M3 x 6) to 0.6 Nm.', [0.6, 'Nm']],
    ['Tighten the screws (#6-32 x 1/4) to 8 in-lb.', [8, 'in-lb']],
    // tails
    ['Tighten the screws diagonally to 0.6 Nm.', [0.6, 'Nm']],
    ['Tighten the four nuts crosswise to 0.9 Nm.', [0.9, 'Nm']],
    ['Tighten the nuts alternately to 0.9 Nm.', [0.9, 'Nm']],
    ['Tighten the nuts gradually to 0.9 Nm.', [0.9, 'Nm']],
    ['Tighten the nuts in turn to 0.9 Nm.', [0.9, 'Nm']],
    ['Tighten the screws again to 0.6 Nm.', [0.6, 'Nm']],
    ['Tighten the screws to 0.6 Nm again.', [0.6, 'Nm']],
    ['Tighten the screws to 0.6 Nm as shown.', [0.6, 'Nm']],
    ['Tighten the screws to 0.6 Nm as shown in figure 4.', [0.6, 'Nm']],
    ['Tighten the screws to 0.6 Nm per drawing D-1042.', [0.6, 'Nm']],
    ['Tighten the screws to 0.6 Nm per table 3.', [0.6, 'Nm']],
    ['Tighten the screws to 0.6 Nm (see ECO 1234).', [0.6, 'Nm']],
    ['Tighten the screws to 0.6 Nm (per drawing D-1042).', [0.6, 'Nm']],
    ['Tighten the screws to 0.6 Nm (see figure 4).', [0.6, 'Nm']],
    // lead-ins
    ['Tighten the screws to the specified torque of 0.6 Nm.', [0.6, 'Nm']],
    ['Tighten the screws to a tightening torque of 0.6 Nm.', [0.6, 'Nm']],
    // an instruction that names a fastener, then "tightened" or "torqued" and a lead-in
    ['Slide the rail into place and secure it with three M5 screws tightened to 2.5 Nm.', [2.5, 'Nm']],
    ['Fit the lid and secure it with six M3 screws torqued to 0.6 Nm.', [0.6, 'Nm']],
    ['Attach the handle with two M4 screws tightened to 1.2 Nm.', [1.2, 'Nm']],
    // the opener that names the tool
    ['Use the torque driver to tighten each screw to 0.6 Nm.', [0.6, 'Nm']],
    ['Use a torque screwdriver to tighten the screws to 0.6 Nm.', [0.6, 'Nm']],
    ['Use the T10 driver to tighten the six screws to 0.6 Nm.', [0.6, 'Nm']],
  ] as [string, Got][])('%s', (text, value) => plain(text, [value]));

  it('the passive behind the words of a check: as a sentence, and as a check of a step that has no other torque', () => {
    for (const text of ['Check that all 16 screws are tightened to 0.6 Nm.', 'Verify that the bolts are torqued to 0.6 Nm.', 'Make sure the four nuts are torqued to 0.6 Nm.', 'Make sure that the screws are tightened to 0.6 Nm.', 'Ensure that the screws are tightened to 0.6 Nm.', 'Ensure all screws are torqued to 0.6 Nm.']) {
      expect(reads(parseTorque(text)), text).toEqual([[0.6, 'Nm']]);
      expect(codes(parseTorque(text)), text).toEqual([]);
      const got = pasted(`1. Fit the fan wall. Hold it by its edges.\n${text}\n2. Fit the top lid.`);
      expect([got.torque, got.asked], text).toEqual([[[[0.6, 'Nm']], []], []]);
    }
    // Beside the same torque it is that torque said again; beside another one, the two do not say which screws each is for.
    expect(pasted('1. Fit the fan wall. Tighten the screws to 0.6 Nm.\nCheck that all screws are tightened to 0.6 Nm.\n2. Fit the top lid.').torque).toEqual([[[0.6, 'Nm']], []]);
    const other = pasted('1. Fit the fan wall. Tighten the screws to 0.6 Nm.\nCheck that all screws are tightened to 0.8 Nm.\n2. Fit the top lid.');
    expect([other.torque, other.asked]).toEqual([[[], []], ['TORQUE_TWO']]);
    // What is not this passive is still a check that is not read: asked about, never passed over.
    for (const text of ['Check that the screws are at 0.6 Nm.', 'Check that the screws must be tightened to 0.6 Nm.', 'Check that no screw is tightened to 0.6 Nm.', 'Check that the old screws are tightened to 0.6 Nm.']) {
      const got = pasted(`1. Fit the fan wall. Hold it by its edges.\n${text}\n2. Fit the top lid.`);
      expect([got.torque, got.asked], text).toEqual([[[], []], ['TORQUE_UNREADABLE']]);
    }
  });

  it('each widened list is still closed: what is not in it is asked about, and nothing is read', () => {
    for (const text of [
      // not a size of the closed list, a size before a torque unit, and a size with no fastener behind it
      'Tighten the 5-7 screws to 0.6 Nm.',
      'Tighten to 6-32 Nm.',
      'Tighten 10-32 to 25 in-lb.',
      // not the relative clause of the closed shape
      'Tighten the screws that were loose to 0.6 Nm.',
      'Tighten the screws that hold to 0.6 Nm.',
      // names behind a fastener noun: one name is no run, and a noun with something before it is not the bare noun
      'Tighten screw 3 to 0.6 Nm.',
      'Tighten the screws 1 to 4 to 0.6 Nm.',
      'Tighten screws a and b to 0.6 Nm.',
      // tails: "again" at the head of what is tightened is a word of how often, and a pointer needs its name
      'Tighten again to 0.6 Nm.',
      'Tighten the screws to 0.6 Nm per screw.',
      'Tighten the screws to 0.6 Nm as required.',
      // lead-ins and openers that are not of the lists
      'Tighten the screws to the old torque of 0.6 Nm.',
      'Tighten the screws with 0.6 Nm.',
      'Use the old setting to tighten the screws to 0.6 Nm.',
      // a participle behind a fastener that no fitting instruction put in
      'Screws torqued to 2 Nm are scrap.',
      'Remove the three M5 screws tightened to 2.5 Nm.',
    ]) {
      const got = parseTorque(text);
      expect(reads(got), text).toEqual([]);
      expect(codes(got).length, text).toBe(1);
      expect(step(text).mine, text).toEqual([]);
    }
  });

  it('every wider form the property test is held to is read as a sentence and as a pasted step, and none of them is a must-ask sentence', () => {
    expect(ACCEPTED_WIDER.length).toBeGreaterThanOrEqual(16);
    const standing = new Set([...ACCEPTED.map((form) => form.text), ...ASKED_A]);
    for (const form of ACCEPTED_WIDER) {
      expect(standing.has(form.text), form.text).toBe(false);
      plain(form.text, (form.sentence ?? []) as Got[]);
    }
  });

  it('two torques with inch sizes keep their sizes, and a label with one keeps it too', () => {
    expect(reads(parseTorque('Tighten the #6-32 screws to 8 in-lb and the 10-32 screws to 25 in-lb.'))).toEqual([[8, 'in-lb', '#6-32'], [25, 'in-lb', '10-32']]);
    expect(reads(parseTorque('#6-32 screws: 8 in-lb'))).toEqual([[8, 'in-lb', '#6-32']]);
    expect(reads(parseTorque('1/4-20 bolts: 9 Nm'))).toEqual([[9, 'Nm', '1/4-20']]);
  });
});

describe('N2, the self check: a plain sentence that is no closed form is asked about with its reading (kind B that quotes only itself)', () => {
  it.each([
    ['Tighten the screws finger-tight, then to 0.6 Nm.', [0.6, 'Nm']],
    ['Tighten the screws by hand first, then to 0.6 Nm with the torque driver.', [0.6, 'Nm']],
    ['Tighten the nuts a little at a time to 0.9 Nm.', [0.9, 'Nm']],
    ['Tighten each nut in two steps to 0.9 Nm.', [0.9, 'Nm']],
    ['Loosely fit all screws, then tighten them to 0.6 Nm.', [0.6, 'Nm']],
    // (Seventh round, decision D2: "When the lid is on, tighten the screws to 0.6 Nm." was here; "when" is a word that begins a
    // clause, and the self check is refused for it. It is kind A now, in the list of the next test.)
    // (After the sixth round's check, decisions 1 and 2: "Tighten (carefully!) to 0.6 Nm." and "The screws under the fan must be
    // tightened a little at a time to 0.6 Nm." were here; they are kind A now, in the list of the next test.)
    ['Tighten the lid screws finger-tight, then to max. 0.8 Nm.', [0.8, 'Nm', 'max.']],
  ] as [string, Got][])('%s', (text, value) => {
    const got = parseTorque(text);
    // Nothing is written; the one question carries the reading, quotes the sentence, and names no other.
    expect(reads(got)).toEqual([]);
    expect(codes(got)).toEqual([TORQUE_CHECK]);
    expect(checks(got)).toEqual([{ reading: value[2] !== undefined ? { value: value[0], unit: value[1], note: value[2] } : { value: value[0], unit: value[1] }, sentence: text.replace(/\.$/, ''), other: '', self: true }]);
    // Through a pasted procedure: no torque in the step, and one note of kind B that says it is the self check.
    const through = step(text);
    expect([through.kind, through.mine]).toEqual(['B', []]);
    expect(through.notes).toHaveLength(1);
    expect(through.notes[0]).toMatchObject({ code: TORQUE_CHECK, unit: value[1], check: { reading: { value: value[0], unit: value[1] }, sentence: text.replace(/\.$/, ''), other: '', self: true } });
    expect(through.notes[0]?.message).toContain('Is that right?');
  });

  it('every condition of it is held: a sentence that misses one stays "could not be read" (kind A)', () => {
    for (const text of [
      // two values; a value the grammar did not read in full
      'Tighten the screws finger-tight, then to 0.6 Nm and later to 0.8 Nm.',
      'Tighten the screws finger-tight, then to 06 Nm.',
      'Tighten the screws finger-tight, then to 0.5 to 0.7 Nm.',
      // no closed lead-in straight before the value
      'Tighten the screws finger-tight, then 0.6 Nm.',
      'Tighten the screws with 0.6 Nm.',
      // no tightening verb where an instruction may begin, and no plain passive
      'The thread strips at 1.2 Nm.',
      'If the screws are tightened to 1.2 Nm, replace them.',
      'Screws torqued to 2 Nm are scrap.',
      'All 16 screws are in and tightened to 0.6 N·m.',
      'With the torque driver set to 0.6 Nm, tighten the 9 screws.',
      // a number the grammar cannot place, and a number straight before the lead-in
      'Tighten the screws (see 4.2) finger-tight, then to 0.6 Nm.',
      'Tighten screw 3 to 0.6 Nm.',
      'Tighten the screws 1 to 4 to 0.6 Nm.',
      // a "no" word, a word of doubt, a limit word that is not the value's own, a word of how much
      'Tighten the screws, not the nuts, to 0.6 Nm.',
      'Tighten the old screws finger-tight, then to 0.6 Nm.',
      'Tighten the screws finger-tight at most, then to 0.6 Nm.',
      'Tighten the screws only finger-tight, then to 0.6 Nm.',
      'Tighten the screws half way first, then to 0.6 Nm.',
      // a question mark, a degree sign, a turn
      'Tighten the screws finger-tight (really?), then to 0.6 Nm.',
      'Tighten the screws 90° first, then to 0.6 Nm.',
      'Tighten the screws a quarter turn first, then to 0.6 Nm.',
      // a verb that undoes
      'Loosen the screws first, then tighten them finger-tight and to 0.6 Nm.',
      'Tighten the screws finger-tight, back off a little, then to 0.6 Nm.',
      'Tighten the screws removed in step 2 finger-tight, then to 0.6 Nm.',
      // and (the tightening of this round) what stands BEHIND the value must pass R3 as it is: doubt and sums there are never one press away
      'Tighten to 0.6 Nm for now.',
      'Tighten to 0.6 Nm as a starting point.',
      'Tighten to 0.6 Nm if possible.',
      'Tighten to 0.6 Nm on top of the running torque.',
      'Tighten to 0.6 Nm x 2.',
      'Tighten to 0.6 Nm in 2 passes.',
      'Tighten to 0.6 Nm 2 times.',
      // (after the sixth round's check: something other than what is tightened between the verb and the lead-in, decision 2; and
      // more than the thing before "must be tightened", decision 1. Both were self checks.)
      'Tighten (carefully!) to 0.6 Nm.',
      'The screws under the fan must be tightened a little at a time to 0.6 Nm.',
      // (seventh round, decision D2: a word that begins a clause before the tightening clause)
      'When the lid is on, tighten the screws to 0.6 Nm.',
    ]) {
      const got = parseTorque(text);
      expect(reads(got), text).toEqual([]);
      expect(codes(got).length, text).toBeGreaterThan(0);
      expect(codes(got), text).not.toContain(TORQUE_CHECK);
      expect(step(text).kind, text).toBe('A');
    }
  });

  it('no sentence of ASKED_A becomes a self check', () => {
    for (const text of ASKED_A) expect(checks(parseTorque(text)), text).toEqual([]);
  });

  it('the rest of the step is still judged: with another sentence that may bear on it, that sentence is quoted; one question for the torque at most', () => {
    const both = parseTorque('Tighten the screws finger-tight, then to 0.6 Nm. No more.');
    expect(codes(both)).toEqual([TORQUE_CHECK]);
    expect(checks(both)).toEqual([{ reading: { value: 0.6, unit: 'Nm' }, sentence: 'Tighten the screws finger-tight, then to 0.6 Nm', other: 'No more' }]);
    // The same torque said again by a sentence of a closed form is read from that sentence, with no question.
    expect(parseTorque('Tighten the screws finger-tight, then to 0.6 Nm. Tighten the screws to 0.6 Nm.').map((read) => (read.ok ? want(read.value) : read.code))).toEqual([[0.6, 'Nm']]);
    // Beside a torque of a closed form that says what it is for, it cannot say what it is for: asked as two torques (kind A).
    expect(codes(parseTorque('Tighten the M4 screws to 1.2 Nm. Tighten the nuts a little at a time to 0.9 Nm.'))).toEqual(['TORQUE_TWO']);
  });
});

describe('N3, a label or a value that is a sentence of its own, behind a finished sentence that is no instruction', () => {
  // The twenty sentences of the data check of the fifth round that do not begin with a verb.
  const BEFORE = [
    'The lid is held by four screws.', 'Four M3 screws hold the lid.', 'There are nine screws.', 'The heatsink sits on the processor.', 'Each fan has four screws.', 'All screws are M3.', 'This step needs a T10 driver.', 'Two people are needed for this step.', 'The cover is now loose.', 'The screws are in bag C.',
    'Do not overtighten.', 'The board is fragile.', 'Screws: 4 x M3 x 6 mm.', 'The arrow points to the rear.', 'Both latches must click.', 'You will need the long screws.', 'The nine screws go in the marked holes.', 'Then the lid.', 'Now the four corner screws.', 'Hand-tight first.',
  ];
  const LABELS: [string, Got][] = [['Torque: 0.6 Nm', [0.6, 'Nm']], ['Torque 0.6 Nm', [0.6, 'Nm']], ['M3 screws: 0.6 Nm', [0.6, 'Nm', 'M3']], ['Tightening torque: 0.6 Nm.', [0.6, 'Nm']]];
  const LONE: [string, Got][] = [['0.6 Nm', [0.6, 'Nm']], ['0.6 Nm.', [0.6, 'Nm']], ['max. 0.8 Nm', [0.8, 'Nm', 'max.']], ['0.6 Nm max', [0.6, 'Nm', 'max']]];

  it.each(BEFORE.map((text) => [text]))('after "%s": a label and a lone value are asked about with that sentence (kind B), a whole tightening clause reads', (before) => {
    // (Seventh round, decision D5: a label behind a finished sentence that does not begin as an instruction is never read. It was
    // read here, [[value], []], but for "Do not overtighten."; it is asked about with that sentence, as a lone value is.)
    for (const [label, value] of LABELS) {
      for (const text of [`${before} ${label}`, `${before}\n${label}`]) {
        const got = parseTorque(text);
        expect([reads(got), codes(got), checks(got).map((check) => [check.reading.value, check.other])], text).toEqual([[], [TORQUE_CHECK], [[value[0], before.replace(/\.$/, '')]]]);
        expect(step(text).kind, text).toBe('B');
      }
    }
    expect(parseTorque(`${before} Tighten to 0.6 Nm.`).map((read) => (read.ok ? want(read.value) : read.code)), before).toEqual([[0.6, 'Nm']]);
    for (const [lone, value] of LONE) {
      const text = `${before} ${lone}`;
      const got = parseTorque(text);
      expect([reads(got), codes(got)], text).toEqual([[], [TORQUE_CHECK]]);
      // The question quotes only the sentences it is about: the value's own, and the one before it.
      const reading = value[2] !== undefined ? { value: value[0], unit: value[1], note: value[2] } : { value: value[0], unit: value[1] };
      expect(checks(got), text).toEqual([{ reading, sentence: lone.replace(/\.$/, ''), other: before.replace(/\.$/, '') }]);
      const through = step(text);
      expect([through.kind, through.mine], text).toEqual(['B', []]);
    }
  });

  it('after an instruction that puts fasteners in a lone value reads as before; after another instruction only a label does', () => {
    // (After the sixth round's check, decision 5: "Fit the top lid.", "Lid on." and "Seat the card in slot 3." put no fasteners in.
    // A lone value behind them was expected read, [[0.6, 'Nm']]; it is asked about with that sentence, kind B.)
    for (const before of ['Fit the lid with 4 screws.', 'Fit the top lid.', 'Lid on.', 'Seat the card in slot 3.']) {
      expect(parseTorque(`${before} 0.6 Nm`).map((read) => (read.ok ? want(read.value) : read.code)), before).toEqual(before === 'Fit the lid with 4 screws.' ? [[0.6, 'Nm']] : [TORQUE_CHECK]);
      // (Seventh round, decision D5: "Lid on." does not begin as an instruction; a label behind it is asked about. Expected [[0.6, 'Nm']] for all four.)
      expect(parseTorque(`${before} Torque: 0.6 Nm`).map((read) => (read.ok ? want(read.value) : read.code)), before).toEqual(before === 'Lid on.' ? [TORQUE_CHECK] : [[0.6, 'Nm']]);
    }
  });

  it('a sentence that is not finished still makes the two one question to type (kind A): the value may be the rest of it', () => {
    for (const text of [
      // its last word is a bare number or a lead-in
      'The torque for the lid is 0. 6 Nm',
      'The lid screws go to. Torque: 0.6 Nm',
      'The setting is at. 0.6 Nm',
      // it does not begin with a capital letter, or has no stop
      'the lid is on. 0.6 Nm',
      'The lid is loose\n0.6 Nm',
      // it never came to its own value, or is the tail of a limit word that was broken ("m ax." is "max.")
      'Tighten the screws to a torque of abt. 0.6 Nm.',
      'The limit is m ax. Torque 0.8 Nm',
      // and before that sentence stands one that leaves something open
      'm. The ax. Torque 0.8 Nm',
    ]) {
      const got = parseTorque(text);
      expect(reads(got), text).toEqual([]);
      expect(codes(got).length, text).toBeGreaterThan(0);
      expect(codes(got), text).not.toContain(TORQUE_CHECK);
    }
    // A lone value behind a finished sentence whose last word leaves something open is typed too; a label behind it is asked about with it.
    expect(codes(parseTorque('Keep it to the maximum. 0.8 Nm'))).toEqual(['TORQUE_UNREADABLE']);
    expect(codes(parseTorque('Keep it to the maximum. Torque: 0.8 Nm'))).toEqual([TORQUE_CHECK]);
  });

  it('a whole tightening clause reads behind a sentence that ends in a letter or a size, and is asked about behind a bare number', () => {
    for (const text of ['The screws are in bag C. Tighten to 0.6 Nm.', 'All screws are M3. Tighten to 0.6 Nm.', 'The screws are 10-32 screws. Tighten to 3 Nm.']) expect(codes(parseTorque(text)), text).toEqual([]);
    for (const text of ['Tighten to 0. Tighten to 6 Nm.', 'The screws go to. Tighten to 0.6 Nm.', 'Never. Tighten to 0.6 Nm.']) {
      expect(reads(parseTorque(text)), text).toEqual([]);
      expect(codes(parseTorque(text)).length, text).toBeGreaterThan(0);
    }
  });
});

describe('N4, one odd sentence, one question; and what a question of kind A says about its sentence', () => {
  const judged = (text: string) => {
    const pieces: ReturnType<typeof readPiece>[] = [];
    for (const part of sentences(text, true)) pieces.push(readPiece(part.text, 'sentence', pieces[pieces.length - 1] ?? null));
    return judgeStep(pieces);
  };

  it('(a) one understood torque and one refused sentence with no tightening verb, participle or torque label: only the kind B, quoting it', () => {
    for (const [text, sentence, other] of [
      ['The thread strips at 1.2 Nm. Tighten the screws to 0.8 Nm.', 'Tighten the screws to 0.8 Nm', 'The thread strips at 1.2 Nm'],
      ['Tighten to 8 in-lb. The Nm figure is on the label.', 'Tighten to 8 in-lb', 'The Nm figure is on the label'],
      ['Tighten the screws to 0.6 Nm. Over 0.8 Nm cracks the board.', 'Tighten the screws to 0.6 Nm', 'Over 0.8 Nm cracks the board'],
      ['Tighten the screws to 0.6 Nm. (old value: 1.2 Nm)', 'Tighten the screws to 0.6 Nm', '(old value: 1.2 Nm)'],
    ] as const) {
      const got = judged(text);
      expect(got.torques, text).toEqual([]);
      // (Before this round: a kind A about the odd sentence, and a kind B that quoted the same sentence again.)
      expect(got.asks.map((ask) => ask.kind), text).toEqual(['B']);
      expect(got.asks[0], text).toMatchObject({ kind: 'B', sentence, other });
    }
  });

  it('(a) a refused sentence that may itself say the torque keeps its own question; two odd sentences are one question quoting both', () => {
    for (const text of ['Tighten the nuts to 1.2 Nm for now. Tighten the screws to 0.8 Nm.', 'The torque is not 1.2 Nm. Tighten the screws to 0.8 Nm.', 'M4 screws: 600 Nmm. Tighten the M3 screws to 0.8 Nm.']) expect(judged(text).asks.map((ask) => ask.kind), text).toEqual(['A', 'B']);
    // (After the sixth round's check, decision 6: this was ['A', 'A', 'B'], a question for each odd sentence and one for the torque.)
    expect(judged('The thread strips at 1.2 Nm. The insert pulls out at 1.5 Nm. Tighten the screws to 0.8 Nm.').asks.map((ask) => [ask.kind, ask.kind === 'B' ? ask.other : ask.seen])).toEqual([['B', 'The thread strips at 1.2 Nm. The insert pulls out at 1.5 Nm']]);
  });

  it('(b) a kind A whose sentence holds no tightening verb, participle or torque label is marked "mayNotBeTorque", and carries no unit', () => {
    for (const text of ['The thread strips at 1.2 Nm.', 'Over 0.8 Nm cracks the board.', '(old value: 1.2 Nm)', 'Remove the old screws (0.8 Nm).', 'Use the 1.5 Nm driver.', 'The Nm figure is on the label.']) {
      expect(judged(text).asks, text).toMatchObject([{ kind: 'A', mayNotBeTorque: true }]);
      const got = step(text);
      expect(got.notes, text).toHaveLength(1);
      expect([got.notes[0]?.mayNotBeTorque, got.notes[0]?.unit], text).toEqual([true, null]);
    }
    // A sentence about tightening, a torque label, and a value that stands alone are not marked: the unit their text names is offered.
    for (const [text, unit] of [['Tighten to 0.6 Nm for now.', 'Nm'], ['Tighten the screws to 5-7 in-lb.', 'in-lb'], ["The torque shouldn't be more than 0.8 Nm.", 'Nm'], ['M3 screws: 0.6 to 0.8 Nm', 'Nm'], ['5-7 in-lb', 'in-lb'], ['0.6 Nm min, 0.8 Nm max', 'Nm'], ['Screws torqued to 2 Nm are scrap.', 'Nm']] as const) {
      expect(judged(text).asks.every((ask) => ask.kind === 'A' && ask.mayNotBeTorque === undefined), text).toBe(true);
      const got = step(text);
      expect([got.notes[0]?.mayNotBeTorque, got.notes[0]?.unit], text).toEqual([undefined, unit]);
    }
  });

  it('(c) a unit is never offered from a text that holds no value', () => {
    expect(torqueUnitOf('The Nm figure is on the label')).toEqual({ unit: null });
    expect(torqueUnitOf('Nm')).toEqual({ unit: null });
    expect(torqueUnitOf('six Nm')).toEqual({ unit: null });
    expect(torqueUnitOf('Tighten to 5-7 in-lb')).toEqual({ unit: 'in-lb' });
    expect(torqueUnitOf('06 Nm')).toEqual({ unit: 'Nm' });
    expect(torqueUnitOf('0.6 Nm (9 in-lb)')).toEqual({ unit: null });
  });
});

describe('N5, a short line straight under a step that gives a torque is a line of that step', () => {
  // The 31 lines of the data check of the fifth round. Before this round 28 of them were taken for the heading of the next step.
  const LINES = ['Hand tight only', 'NOT YET RELEASED', 'Maximum value', 'Value not confirmed', 'Plus a quarter turn', 'Double for steel', 'Not for plastic lids', 'Rev B only', 'Value under review', 'Torque to be confirmed', 'Final value pending', 'Half this for plastic', 'Steel version 0.8', 'A further 90 degrees after that', 'Old value', 'Wrong value', 'Obsolete', 'Superseded by ECO 1234', 'Provisional', 'Unverified', 'Ask engineering first', 'Minimum', 'At least', 'Or more', 'Steel screws only', 'Twice', 'Three times', 'Two passes', 'Second pass 1.2', 'Each screw twice', 'Both sides'];

  it.each(LINES.map((line) => [line]))('"%s" straight under "Tighten the screws to 0.6 Nm.": the torque is asked about with it (kind B), and it is no heading', (line) => {
    const got = pasted(`Title: Server\n\n1. Tighten the screws to 0.6 Nm.\n${line}\n2. Fit the top lid.`);
    expect(got.torque).toEqual([[], []]);
    expect(got.asked).toEqual([TORQUE_CHECK]);
    expect(got.notes[0]?.check).toMatchObject({ reading: { value: 0.6, unit: 'Nm' }, sentence: 'Tighten the screws to 0.6 Nm', other: line });
    // It is one of the lines of step 1, and step 2 stands under no section of that name.
    expect(got.intake.steps[0]?.details.map((detail) => detail.value)).toContain(line);
    expect(got.intake.steps[1]?.section).toBeUndefined();
  });

  it('a line that begins as an instruction does and bears on nothing is a line of the step too, with no question', () => {
    const got = pasted('Title: Server\n\n1. Tighten the screws to 0.6 Nm.\nConnect fan cable\n2. Fit the top lid.');
    expect([got.torque, got.asked]).toEqual([[[[0.6, 'Nm']], []], []]);
    expect(got.intake.steps[0]?.details.map((detail) => detail.value)).toContain('Connect fan cable');
  });

  it('under a step that gives no torque, and after an empty line, a short line is the heading it was', () => {
    const none = pasted('Title: Server\n\n1. Fit the fan wall.\nCables\n2. Fit the top lid.');
    expect(none.intake.steps[1]?.section?.value).toBe('Cables');
    const apart = pasted('Title: Server\n\n1. Tighten the screws to 0.6 Nm.\n\nCables\n\n2. Fit the top lid.');
    expect([apart.torque, apart.asked, apart.intake.steps[1]?.section?.value]).toEqual([[[[0.6, 'Nm']], []], [], 'Cables']);
    expect(textToBlocks('1. Tighten the screws to 0.6 Nm.\nMaximum value\n2. Fit the top lid.')[1]).toMatchObject({ kind: 'heading', text: 'Maximum value', under: true });
    expect(textToBlocks('1. Tighten the screws to 0.6 Nm.\n\nCables\n\n2. Fit the top lid.')[1]).toEqual({ kind: 'heading', level: 2, text: 'Cables', n: 2 });
  });
});

describe('N6, a text that is not read as English never passes a torque over; and a procedure in short style is English', () => {
  const TERSE = ['Title: Fan tray build', '', '1. Fit fan tray. Secure 4x M3 screws. Tighten 0.6 Nm.', '2. Fit PSU cage. Secure 6x M4 screws. Torque: 1.2 Nm.', '3. Seat mainboard. Fit nine M3 screws. Tighten 0.6 Nm max.', '4. Fit heatsinks. Tighten nuts 0.9 Nm, cross pattern.', '5. Connect fan cable, PSU cable, front panel cable.', '6. Fit top lid. Tighten thumbscrews 0.5 Nm.', '7. Fit rails. Tighten M5 screws 2.5 Nm.', '8. Label chassis. Record serial number.'].join('\n');
  const GERMAN = ['Titel: Lüftereinschub', '', 'Allgemein: alle M3-Schrauben 0,6 Nm.', '', '1. Lüftereinschub einsetzen und mit vier M3-Schrauben befestigen. Schrauben mit 0,6 Nm anziehen.', '2. Netzteilkäfig einsetzen und mit sechs M4-Schrauben befestigen. Anzugsmoment: 1,2 Nm.', '3. Hauptplatine einsetzen. Neun M3-Schrauben eindrehen und mit maximal 0,6 Nm anziehen.', '4. Kühlkörper aufsetzen. Muttern über Kreuz mit 0,9 Nm anziehen. Nicht überdrehen, das Gewinde reißt bei 1,2 Nm aus.', '5. Lüfterkabel, Netzteilkabel und Frontkabel anschließen.', '6. Deckel schließen und Rändelschrauben mit 0,5 Nm anziehen.'].join('\n');

  it('a terse English procedure is read as English, and its torques are read', () => {
    expect(looksEnglish(TERSE)).toBe(true);
    const got = pasted(TERSE);
    expect(got.intake.notes.some((note) => note.code === 'NOT_ENGLISH')).toBe(false);
    // (Before this round: no torque in any step, no question, and one line that named no torque.)
    expect(got.torque).toEqual([[[0.6, 'Nm']], [[1.2, 'Nm']], [[0.6, 'Nm', 'max']], [[0.9, 'Nm']], [], [[0.5, 'Nm']], [[2.5, 'Nm']], []]);
    expect(got.asked).toEqual([]);
  });

  it('"Tighten 0.6 Nm." and "Torque 0.6 Nm." with no lead-in are forms of R1, and so is the verb before a label of the closed kind', () => {
    for (const [text, value] of [['Tighten 0.6 Nm.', [0.6, 'Nm']], ['Torque 0.6 Nm.', [0.6, 'Nm']], ['Tighten 0.6 Nm max.', [0.6, 'Nm', 'max']], ['Tighten M5 screws 2.5 Nm.', [2.5, 'Nm']], ['Tighten thumbscrews 0.5 Nm.', [0.5, 'Nm']], ['Tighten nuts 0.9 Nm, cross pattern.', [0.9, 'Nm']], ['Tighten 4 nuts 0.9 Nm.', [0.9, 'Nm']]] as [string, Got][]) plain(text, [value]);
    // Not: a thing that is no label of the closed kind, another verb, a "no" word before it.
    for (const text of ['Tighten the bolts 9 Nm.', 'Loosen 0.6 Nm.', 'Do not tighten 0.6 Nm.', 'Tighten lid 0.6 Nm.']) {
      expect(reads(parseTorque(text)), text).toEqual([]);
      expect(codes(parseTorque(text)).length, text).toBe(1);
    }
  });

  it('a German procedure: every step whose text names a torque unit gets one question that quotes the sentences, and text outside the steps is still said', () => {
    expect(looksEnglish(GERMAN)).toBe(false);
    const got = pasted(GERMAN);
    expect(got.intake.notes.filter((note) => note.code === 'NOT_ENGLISH')).toHaveLength(1);
    expect(got.torque).toEqual([[], [], [], [], [], []]);
    // (Before this round: nothing at all. Every torque of the document was lost with one line that named none.)
    expect(got.notes.filter((note) => note.code.startsWith('TORQUE_')).map((note) => [note.code, note.step, note.message, note.unit])).toEqual([
      ['TORQUE_UNREADABLE', 's:p3', '"Schrauben mit 0,6 Nm anziehen" could not be read as a torque. Type the value and its unit, or choose no torque.', 'Nm'],
      ['TORQUE_UNREADABLE', 's:p4', '"Anzugsmoment: 1,2 Nm" could not be read as a torque. Type the value and its unit, or choose no torque.', 'Nm'],
      ['TORQUE_UNREADABLE', 's:p5', '"Neun M3-Schrauben eindrehen und mit maximal 0,6 Nm anziehen" could not be read as a torque. Type the value and its unit, or choose no torque.', 'Nm'],
      ['TORQUE_UNREADABLE', 's:p6', '"Muttern über Kreuz mit 0,9 Nm anziehen. Nicht überdrehen, das Gewinde reißt bei 1,2 Nm aus" could not be read as a torque. Type the value and its unit, or choose no torque.', 'Nm'],
      ['TORQUE_UNREADABLE', 's:p8', '"Deckel schließen und Rändelschrauben mit 0,5 Nm anziehen" could not be read as a torque. Type the value and its unit, or choose no torque.', 'Nm'],
    ]);
    // R6 stays on: the line before the first step names a torque and is part of no step.
    expect(got.intake.notes.filter((note) => note.code === 'TEXT_NAMES_TORQUE').map((note) => note.message)).toEqual(['This text names a torque and is not part of any step: "Allgemein: alle M3-Schrauben 0,6 Nm". If it applies, add it to the steps it is for.']);
  });
});

describe('N7, the sheets: more columns go with the torque, wherever they stand beside one torque column; and a cell that names another torque', () => {
  const sheet = (headings: string[], ...rows: string[][]) => {
    const grid = gridFromRows([['Step', 'Instruction', 'Part name', 'Quantity', ...headings], ...rows.map((row, index) => [String(index + 1), 'Fit the screws', 'Screw', '9', ...row])], { sheet: 'Steps' });
    const header = findHeader(grid);
    if (!header) throw new Error('no heading row');
    const map = mapColumns(grid, header, 'steps');
    const intake = readStepSheet(grid, map, { name: 'typed.xlsx', type: 'xlsx' });
    return {
      roles: map.columns.slice(4).map((column) => column.role),
      torque: intake.steps.map((each) => each.torque.map((torque) => want(torque.value))),
      asked: intake.notes.filter((note) => note.code.startsWith('TORQUE_')).map((note) => [note.code, note.check?.other ?? note.message]),
      notes: intake.notes,
    };
  };

  it.each([['Angle'], ['Final angle'], ['Angle of turn'], ['Degrees'], ['Deg'], ['Turn'], ['Then'], ['Tolerance'], ['Tol'], ['+/-'], ['±'], ['Limit'], ['Min'], ['Max'], ['Min/Max'], ['Passes'], ['Stage 2'], ['Pass 2']])(
    'a column headed "%s", two columns away from the one torque column: its row is asked about (kind B), a row with nothing in it reads',
    (heading) => {
      const got = sheet(['Torque (Nm)', 'Tool', heading], ['2', 'T10 driver', '90'], ['0.6', 'T10 driver', '']);
      expect(got.roles).toEqual(['torque', 'tool', 'torqueWith']);
      expect(got.torque).toEqual([[], [[0.6, 'Nm']]]);
      expect(got.asked).toEqual([[TORQUE_CHECK, `${heading}: 90`]]);
      expect(got.notes.some((note) => note.code === 'COLUMN_UNUSED')).toBe(false);
    },
  );

  it('"Torque (Nm) | Min | Max" with 0.6 | 0.5 | 0.7 is ONE question of kind B for that row', () => {
    const got = sheet(['Torque (Nm)', 'Min', 'Max'], ['0.6', '0.5', '0.7'], ['0.6', '', '']);
    expect(got.roles).toEqual(['torque', 'torqueWith', 'torqueWith']);
    expect(got.torque).toEqual([[], [[0.6, 'Nm']]]);
    expect(got.asked).toEqual([[TORQUE_CHECK, 'Min: 0.5, Max: 0.7']]);
  });

  it('with no torque column, or with two, such a heading is what it was', () => {
    expect(sheet(['Min', 'Max']).roles).toEqual([null, null]);
    expect(sheet(['Tool', 'Angle']).roles).toEqual(['tool', null]);
    expect(sheet(['Torque min', 'Torque max', 'Tool', 'Angle']).roles).toEqual(['torque', 'torque', 'tool', null]);
    expect(sheet(['Torque min', 'Torque max', 'Angle']).roles).toEqual(['torque', 'torque', 'torqueWith']);
  });

  it('a Check, Note, Caution, Warning or Details cell of the row that names another torque makes the row\'s torque a question of kind B, quoting the cell', () => {
    for (const heading of ['Check', 'Note', 'Caution', 'Warning', 'Details']) {
      const got = sheet(['Torque', heading], ['max. 0.8 Nm', 'All 16 screws are in and tightened to 0.6 N·m.'], ['0.6 Nm', 'All 16 screws are in and tightened to 0.6 N·m.'], ['0.6 Nm', 'The lid sits flat.'], ['0.6 Nm', 'The Nm figure is on the label.']);
      // Row 1 names another torque; row 2 says the row's own again; row 3 names none; row 4 names a unit and no value.
      expect(got.torque, heading).toEqual([[], [[0.6, 'Nm']], [[0.6, 'Nm']], []]);
      expect(got.asked, heading).toEqual([
        [TORQUE_CHECK, `${heading}: All 16 screws are in and tightened to 0.6 N·m`],
        [TORQUE_CHECK, `${heading}: The Nm figure is on the label`],
      ]);
    }
    const note = sheet(['Torque', 'Check'], ['max. 0.8 Nm', 'All 16 screws are in and tightened to 0.6 N·m.']).notes.find((each) => each.code === TORQUE_CHECK);
    expect(note?.check).toMatchObject({ reading: { value: 0.8, unit: 'Nm', note: 'max.' }, sentence: 'max. 0.8 Nm', other: 'Check: All 16 screws are in and tightened to 0.6 N·m' });
  });
});

describe('small readings: each is asked about, never passed over and never read short', () => {
  it('a short word with a stop inside a long lead-in does not end the sentence for the value behind it', () => {
    for (const text of ['Tighten the screws to a torque of abt. 0.6 Nm.', 'Tighten the screws to a torque of appr. 0.6 Nm.', 'Tighten the screws to a torque of double. 0.6 Nm.', 'Apply a torque of twice. 0.6 Nm.', 'Use a torque of zero. 0.6 Nm.']) {
      // (Before: 0.6 N·m with no note and nothing asked.)
      expect(parseTorque(text), text).toEqual([{ ok: false, code: 'TORQUE_UNREADABLE', seen: text.replace(/\.$/, '') }]);
      expect(step(text).kind, text).toBe('A');
    }
    // The limit words the reader knows are read with the value, as before.
    expect(reads(parseTorque('Tighten the screws to a torque of max. 0.6 Nm.'))).toEqual([[0.6, 'Nm', 'max.']]);
    expect(reads(parseTorque('Tighten the screws to a torque of approx. 0.6 Nm.'))).toEqual([[0.6, 'Nm', 'approx.']]);
  });

  it('a value with no unit behind a limit word, a colon or a bracket, in a sentence about tightening', () => {
    for (const text of ['Tighten to max 0.6.', 'Tighten to approx 0.6.', 'Torque: max 0.6', 'Torque max 0.8', 'Tighten the screws: 0.6', 'Tighten the screws (0.6).', 'Tighten to 0.6.', 'Torque: 0.6']) {
      // (Before: the first six gave nothing and no question.)
      expect(parseTorque(text), text).toEqual([{ ok: false, code: 'TORQUE_UNREADABLE', seen: text.replace(/\.$/, '') }]);
      const got = step(text);
      expect([got.kind, got.notes[0]?.unit], text).toEqual(['A', null]);
    }
    // No question where the number is something else.
    for (const text of ['Tighten the screws in this order: 1, 2, 3.', 'Tighten the nuts (see 4.2).', 'Tighten the 4 screws (2 per side).', 'Tighten the screws: see step 4.', 'Tighten the two thumbscrews by hand.']) expect(parseTorque(text), text).toEqual([]);
  });

  it('newton millimetres are a torque unit this tool cannot show', () => {
    for (const text of ['M3 screws: 600 Nmm', 'M3: 600 Nmm', '600 Nmm', 'Tighten to 600 Nmm.', 'Tighten to 600 N·mm.', 'Tighten to 600 N mm.']) {
      // (Before: the first three gave nothing and no question.)
      expect(codes(parseTorque(text)), text).toEqual(['TORQUE_UNIT_UNKNOWN']);
      expect(reads(parseTorque(text)), text).toEqual([]);
    }
    expect(codes(parseTorqueCell('600 Nmm'))).toEqual(['TORQUE_UNIT_UNKNOWN']);
    expect(codes(parseTorqueCell('600', 'Nm'))).toEqual([]);
  });

  it('two torques for one size in a cell are one question', () => {
    expect(parseTorqueCell('M3: 0.6 Nm; M3: 0.8 Nm')).toEqual([{ ok: false, code: 'TORQUE_TWO', seen: 'M3: 0.6 Nm; M3: 0.8 Nm' }]);
    expect(parseTorqueCell('M3 0.6 Nm, m3 0.8 Nm').map((read) => (read.ok ? want(read.value) : read.code))).toEqual(['TORQUE_TWO']);
    expect(parseTorqueCell('M3: 0.6 Nm; M4: 1.2 Nm; M3: 0.8 Nm').map((read) => (read.ok ? want(read.value) : read.code))).toEqual(['TORQUE_TWO']);
    // The same size and the same torque twice is one torque, and two sizes are two, as before.
    expect(reads(parseTorqueCell('M3: 0.6 Nm; M3: 0.6 Nm'))).toEqual([[0.6, 'Nm']]);
    expect(reads(parseTorqueCell('M3: 0.6 Nm; M4: 1.2 Nm'))).toEqual([[0.6, 'Nm', 'M3'], [1.2, 'Nm', 'M4']]);
  });
});

describe('questions that are true', () => {
  const sheet = (torque: string, unit: string, heading = 'Torque') => {
    const grid = gridFromRows([['Step', 'Instruction', 'Part name', 'Quantity', heading, 'Unit'], ['1', 'Fit the screws', 'Screw', '9', torque, unit]], { sheet: 'Steps' });
    const header = findHeader(grid);
    if (!header) throw new Error('no heading row');
    const intake = readStepSheet(grid, mapColumns(grid, header, 'steps'), { name: 'typed.xlsx', type: 'xlsx' });
    return { torque: intake.steps[0]?.torque.map((each) => want(each.value)), asked: intake.notes.filter((note) => note.code.startsWith('TORQUE_')).map((note) => [note.code, note.message, note.unit]) };
  };

  it('in a cell, a torque and a turn, and three numbers in a row, are not called a range', () => {
    // (Before: '"2 Nm and 1/4" is a range.' and '"1 to 4 to 0.6" is a range.')
    expect(parseTorqueCell('2 Nm and 1/4 turn')).toEqual([{ ok: false, code: 'TORQUE_UNREADABLE', seen: '2 Nm and 1/4 turn' }]);
    expect(parseTorqueCell('Torque: 2 Nm and 1/4 turn')).toEqual([{ ok: false, code: 'TORQUE_UNREADABLE', seen: 'Torque: 2 Nm and 1/4 turn' }]);
    expect(parseTorqueCell('1 to 4 to 0.6', 'Nm')).toEqual([{ ok: false, code: 'TORQUE_UNREADABLE', seen: '1 to 4 to 0.6' }]);
    expect(sheet('1 to 4 to 0.6', '', 'Torque (Nm)').asked).toEqual([['TORQUE_UNREADABLE', '"1 to 4 to 0.6" could not be read as a torque. Type the value and its unit, or choose no torque.', null]]);
    // What is written as a range is still called one.
    for (const [text, hint] of [['5 to 7', 'Nm'], ['5-7 in-lb', undefined], ['0.5 Nm to 0.7 Nm', undefined], ['0.5 to 0.7 Nm (4.4 to 6.2 in-lb)', undefined], ['min 0.5 Nm, max 0.7 Nm', undefined]] as const) expect(codes(parseTorqueCell(text, hint)), text).toEqual(['TORQUE_RANGE']);
  });

  it('a unit cell that is not a unit is said as that, and no unit is offered from it', () => {
    for (const unit of ['Nm TBC', 'Nm?', '-', 'pcs', 'Nm + 90°']) {
      // (Before: '"0.6 Nm TBC" is in a unit this tool cannot show. ...')
      expect(sheet('0.6', unit), unit).toEqual({ torque: [], asked: [['TORQUE_UNIT_UNKNOWN', `The Torque unit cell says "${unit}", which is not a unit this tool knows. Type the value and choose its unit, or choose no torque.`, null]] });
    }
    // A unit this tool knows of and cannot show is said as before; a unit with a limit word is the unit and the note.
    expect(sheet('0.6', 'kNm').asked).toEqual([['TORQUE_UNIT_UNKNOWN', '"0.6 kNm" is in a unit this tool cannot show. Type the value in N·m, cN·m, in-lb, ft-lb or kgf·cm, or choose no torque.', null]]);
    expect(sheet('0.6', 'Nm max')).toEqual({ torque: [[0.6, 'Nm', 'max']], asked: [] });
  });

  it('"All screws are M3. 0.6 Nm" is not "read two ways because of the dot": the value is asked about with the sentence before it', () => {
    const got = parseTorque('All screws are M3. 0.6 Nm');
    expect(checks(got)).toEqual([{ reading: { value: 0.6, unit: 'Nm' }, sentence: '0.6 Nm', other: 'All screws are M3' }]);
    // (Seventh round, decision D5: a label behind a sentence that is no instruction is asked about too. Expected [[0.6, 'Nm']].)
    expect(parseTorque('All screws are M3. Torque: 0.6 Nm').map((read) => (read.ok ? want(read.value) : read.code))).toEqual([TORQUE_CHECK]);
    // A number that does stand by itself before the value is still said so.
    expect(parseTorque('Set it to 0. 6 Nm.')).toEqual([{ ok: false, code: 'TORQUE_UNCLEAR', seen: 'Set it to 0. 6 Nm', part: '0. 6 Nm' }]);
  });

  it('a quote never starts inside the sentence', () => {
    // A "!" in brackets in the middle of a sentence does not end it. (Before: '"to 0.6 Nm (old value)" could not be read as a torque.')
    expect(sentences('Fit the fan wall. Tighten (carefully!) to 0.6 Nm (old value). Close the lid.', true).map((part) => part.text)).toEqual(['Fit the fan wall.', 'Tighten (carefully!) to 0.6 Nm (old value).', 'Close the lid.']);
    expect(sentences('Fit the fan wall. Tighten (carefully!) to 0.6 Nm (old value). Close the lid.').map((part) => part.text)).toEqual(['Fit the fan wall.', 'Tighten (carefully!) to 0.6 Nm (old value).', 'Close the lid.']);
    expect(sentences('(Do this first!) Then tighten to 0.6 Nm.', true).map((part) => part.text)).toEqual(['(Do this first!)', 'Then tighten to 0.6 Nm.']);
    expect(step('Fit the fan wall. Tighten (carefully!) to 0.6 Nm (old value).').notes.map((note) => note.message)).toEqual(['"Tighten (carefully!) to 0.6 Nm (old value)" could not be read as a torque. Type the value and its unit, or choose no torque.']);
    // A line that begins with a small letter under a line with no stop is the rest of that line's sentence. (Before: '"be more than 0.8 Nm" could not be read ...')
    expect(codes(parseTorque("The torque shouldn't\nbe more than 0.8 Nm."))).toEqual(['TORQUE_UNREADABLE']);
    expect(parseTorque("The torque shouldn't\nbe more than 0.8 Nm.")[0]).toMatchObject({ seen: "The torque shouldn't be more than 0.8 Nm" });
    const broken = pasted("Title: Server\n\n1. Fit the lid. The torque shouldn't\nbe more than 0.8 Nm.\n2. Fit the top lid.");
    expect(broken.notes.map((note) => note.message)).toEqual(['"The torque shouldn\'t be more than 0.8 Nm" could not be read as a torque. Type the value and its unit, or choose no torque.']);
  });

  it('pasted text is called "your text", a Word document "your document", a spreadsheet "your file"', () => {
    expect(torqueRefused('TORQUE_UNITS_DISAGREE', '0.6 Nm (9 in-lb)', '0.6 Nm (9 in-lb)', 'text')).toBe('Your text says 0.6 N·m and 9 in-lb. Those are not the same: 0.6 N·m is 5.3 in-lb. Type the one value to show and choose its unit, or choose no torque.');
    expect(step('Tighten to 0.6 Nm (9 in-lb).').notes[0]?.message).toMatch(/^Your text says 0\.6 N·m and 9 in-lb\./);
    const docx = readProcedure(textToBlocks('1. Fit the lid. Tighten to 0.6 Nm (9 in-lb).\n2. Fit the top lid.'), { name: 'procedure.docx', type: 'docx' });
    // (Sixth round, screens: a Word document is called "your document"; this expected "Your file says".)
    expect(docx.notes.find((note) => note.code === 'TORQUE_UNITS_DISAGREE')?.message).toMatch(/^Your document says 0\.6 N·m and 9 in-lb\./);
    expect(torqueRefused('TORQUE_UNITS_DISAGREE', '0.6 Nm (9 in-lb)')).toMatch(/^Your file says /);
  });

  it('a note that ends in a stop is joined to the row\'s Torque note without a second stop', () => {
    const grid = gridFromRows([['Step', 'Instruction', 'Part name', 'Quantity', 'Torque', 'Torque note'], ['1', 'Fit the screws', 'Screw', '9', 'max. 0.8 Nm', 'In a cross pattern'], ['2', 'Fit the nuts', 'Nut', '4', '0.9 Nm max', 'In a cross pattern']], { sheet: 'Steps' });
    const header = findHeader(grid);
    if (!header) throw new Error('no heading row');
    const intake = readStepSheet(grid, mapColumns(grid, header, 'steps'), { name: 'typed.xlsx', type: 'xlsx' });
    // (Before: 'max.. In a cross pattern'.)
    expect(intake.steps.map((each) => each.torque.map((torque) => torque.value.note))).toEqual([['max. In a cross pattern'], ['max. In a cross pattern']]);
  });
});

describe('the cost side: two hundred ordinary sentences', () => {
  const count = (list: readonly Ordinary[]) => {
    const a: string[] = [];
    const b: string[] = [];
    const wrong: string[] = [];
    let read = 0;
    for (const [text, states] of list) {
      const got = step(text);
      const stated = (value: Got): boolean => states.some((each) => each[0] === value[0] && each[1] === value[1]);
      // Every reading right: what is written, and what a question of kind B carries, is a torque the sentence states; and a sentence that is read gives every torque it states.
      const carried = got.notes.flatMap((note) => (note.check ? [want(note.check.reading)] : []));
      if (![...got.mine, ...carried].every(stated) || (got.kind === 'read' && got.mine.length !== states.length) || got.kind === 'nothing') wrong.push(text);
      if (got.kind === 'A') a.push(text);
      else if (got.kind === 'B') b.push(text);
      else read += 1;
    }
    return { a, b, read, wrong };
  };

  it('kind A on at most 3 in 100, kind B on at most 1 in 6, and every reading right', () => {
    expect([EIGHTY.length, FIRST_SIXTY.length, SECOND_SIXTY.length]).toEqual([80, 60, 60]);
    const eighty = count(EIGHTY);
    const first = count(FIRST_SIXTY);
    const second = count(SECOND_SIXTY);
    console.info(`cost: my eighty read ${eighty.read}, A ${eighty.a.length}, B ${eighty.b.length}; first sixty read ${first.read}, A ${first.a.length}, B ${first.b.length}; second sixty read ${second.read}, A ${second.a.length}, B ${second.b.length}`);
    expect([...eighty.wrong, ...first.wrong, ...second.wrong]).toEqual([]);
    // (At the start of this round: kind A on 71 of the 200, 23 + 10 + 18 + the twenty more that the eighty added; kind B on 10.)
    expect(eighty.a).toEqual(['Fit the cover (torque 0.6 Nm).', 'Tighten the screws 1 to 6 to 0.6 Nm.', 'Tighten the nuts to 0.9 Nm; do not use a power tool.']);
    expect(first.a).toEqual(['Torque all M3 fasteners to 0.6 Nm unless stated otherwise.', 'Tighten the screw to 0.6 Nm; do not use a power tool.']);
    expect(second.a).toEqual(['Tighten the screws with 0.6 Nm.']);
    expect(eighty.b).toEqual(['Loosely fit all screws, then tighten them to 0.6 Nm.', 'Tighten the screws to 0.6 Nm. Do not overtighten.', 'Tighten the screw to 0.5 Nm. The module must sit flat.']);
    expect(first.b).toEqual(['Tighten the screws to 0.6 Nm. Do not exceed this value.', 'Tighten the screws finger-tight, then to 0.6 Nm.']);
    expect(second.b).toEqual([
      'Tighten the screws by hand first, then to 0.6 Nm with the torque driver.',
      'Tighten the nuts a little at a time to 0.9 Nm.',
      'Tighten each nut in two steps to 0.9 Nm.',
      'Tighten the screws to 0.6 Nm. Do not overtighten.',
      'Tighten the screws to 0.6 Nm. The lid must sit flat.',
      'Tighten the screws to 0.6 Nm. The fan must spin freely.',
      'Tighten the screws to 0.6 Nm. This completes the fan wall.',
      'Tighten the screws to 0.6 Nm. You should hear a click.',
      'Tighten the screws to 0.6 Nm. Apply a torque stripe.',
      'Tighten the screws to 0.6 Nm. Order: 1, 2, 3, 4.',
    ]);
    const all = 200;
    const kindA = eighty.a.length + first.a.length + second.a.length;
    const kindB = eighty.b.length + first.b.length + second.b.length;
    expect(kindA * 100).toBeLessThanOrEqual(3 * all);
    expect(kindB * 6).toBeLessThanOrEqual(all);
  });
});
