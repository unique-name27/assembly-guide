// The lead's fixes after the check of the sixth round, in the readers. The verifier found three unsafe readings: a plain passive
// whose "thing" was a whole clause ("The thread strips when screws are tightened to 1.2 Nm."), a self check that offered for one
// press a value the sentence warns against ("Tighten the screws; the thread strips at 1.2 Nm."), and a participle behind a
// fastener that this step does not put in ("Replace any screws tightened to 2 Nm."). The fixes, each held here as a pasted step:
//  1. the thing before "are/must be tightened to" is a thing with no second clause;
//  2. the self check only when nothing but what is tightened stands between the verb and the lead-in, and never with "if";
//  3. "tightened|torqued" behind a fastener reads only when that fastener is what the instruction puts in;
//  4. a sentence before the first torque that holds a value noun, a turn, a scale word, "%", an unplaced number with a point, a
//     doubt word, or is a lone doubt or "no", bears on it (kind B quoting it); a caution stays ordinary;
//  5. a label or lone value straight behind a sentence that begins with an undo verb is kind B; a lone value reads only behind an
//     instruction that puts fasteners in;
//  6. several refused sentences beside one understood torque are ONE kind B quoting them all;
//  7. two things joined by "and" in a tightening clause end in a fastener noun or a name;
//  8. a unit-less value behind a run of names or a terse verb is asked (kind A).
import { describe, expect, it } from 'vitest';
import { textToBlocks } from './blocks';
import { readProcedure } from './procedure';
import { LEAD_A, LEAD_B, LEAD_READ, PARTICIPLE_NOT_THIS_STEP, PASSIVE_IN_A_CLAUSE, SELF_WARNED, WARNED_AGAINST, type Want } from './torqueForms';
import { TORQUE_CHECK } from './values';

type Got = [number, string] | [number, string, string];
const want = (value: { value: number; unit: string; note?: string }): Got => (value.note !== undefined ? [value.value, value.unit, value.note] : [value.value, value.unit]);
/** One step of a pasted procedure, between two plain steps: what the step holds, and the questions about its torque. */
const step = (text: string) => {
  const intake = readProcedure(textToBlocks(`1. Fit the heatsinks.\n2. ${text}\n3. Fit the top lid.`), { name: 'pasted', type: 'text' });
  const notes = intake.notes.filter((note) => note.level === 'check' && /TORQUE/.test(note.code));
  const torque = intake.steps.map((each) => each.torque.map((one) => want(one.value)));
  const kind: 'A' | 'B' | 'read' | 'nothing' = notes.some((note) => note.code !== TORQUE_CHECK) ? 'A' : notes.length > 0 ? 'B' : (torque[1] ?? []).length > 0 ? 'read' : 'nothing';
  return { intake, notes, torque, kind, mine: torque[1] ?? [], self: notes.some((note) => note.check?.self === true) };
};
/** Kind A: nothing written in any step, and no question carries a reading that one press would keep. */
const kindA = (text: string): void => {
  const got = step(text);
  expect([got.kind, got.torque, got.notes.filter((note) => note.check !== undefined).length], text).toEqual(['A', [[], [], []], 0]);
};

describe('must be kind A: nothing written, nothing offered for one press', () => {
  it('the forty passives whose thing is a whole clause (decision 1)', () => {
    expect(PASSIVE_IN_A_CLAUSE).toHaveLength(40);
    for (const text of PASSIVE_IN_A_CLAUSE) kindA(text);
  });

  it('the lead\'s own list (decisions 1, 2, 3)', () => {
    expect(LEAD_A).toHaveLength(18);
    for (const text of LEAD_A) kindA(text);
  });

  it('the verifier\'s sentences that warn against the value or only tell of it', () => {
    expect([WARNED_AGAINST.length, SELF_WARNED.length]).toEqual([60, 50]);
    for (const text of [...WARNED_AGAINST, ...SELF_WARNED]) kindA(text);
  });

  it('a participle behind a fastener this step does not put in is asked, never read and never a self check (decision 3)', () => {
    expect(PARTICIPLE_NOT_THIS_STEP).toHaveLength(30);
    for (const text of PARTICIPLE_NOT_THIS_STEP) {
      const got = step(text);
      expect([got.kind === 'A' || got.kind === 'B', got.self, got.torque], text).toEqual([true, false, [[], [], []]]);
    }
  });

  it('the three sentences of the verifier\'s report', () => {
    for (const text of ['The thread strips when screws are tightened to 1.2 Nm.', 'Tighten the screws; the thread strips at 1.2 Nm.', 'Replace any screws tightened to 2 Nm.']) kindA(text);
  });
});

describe('must be kind B quoting the other sentence, with the reading held back (decisions 4, 5, 6)', () => {
  it.each(LEAD_B.map(([text, reading, other]) => [text, reading, other] as const))('%s', (text, reading, other) => {
    const got = step(text);
    expect([got.kind, got.torque], text).toEqual(['B', [[], [], []]]);
    expect(got.notes).toHaveLength(1);
    const check = got.notes[0]?.check;
    expect(check?.self, text).toBeUndefined();
    expect([want(check?.reading ?? { value: NaN, unit: '?' }), check?.other], text).toEqual([reading as Want, other]);
  });

  it('several refused sentences beside one understood torque are one question, quoting them all joined with ". "', () => {
    const got = step('Tighten the screws to 0.6 Nm. The thread strips at 1.2 Nm. The insert pulls out at 2 Nm.');
    expect(got.notes.map((note) => [note.code, note.check?.sentence, note.check?.other])).toEqual([[TORQUE_CHECK, 'Tighten the screws to 0.6 Nm', 'The thread strips at 1.2 Nm. The insert pulls out at 2 Nm']]);
  });
});

describe('must still read with no question', () => {
  it.each(LEAD_READ.map(([text, value]) => [text, value] as const))('%s', (text, value) => {
    const got = step(text);
    expect([got.kind, got.notes, got.torque], text).toEqual(['read', [], [[], [value as Got], []]]);
  });

  it('a caution before the torque stays ordinary; a lone doubt or "no" before it bears on it (decision 4)', () => {
    for (const before of ['Do not pinch the cable.', 'Avoid touching the pins.']) expect(step(`${before} Tighten the screws to 0.6 Nm.`).kind, before).toBe('read');
    for (const before of ['TBC.', 'Not this one.']) expect(step(`${before} Tighten the screws to 0.6 Nm.`).kind, before).toBe('B');
  });
});

describe('a value with no unit behind a run of names or a terse verb is asked (decision 8)', () => {
  it.each([['Tighten nuts 1 to 4 to 0.9.'], ['Tighten screws 1, 2, 3 and 4 to 0.6.'], ['Tighten 0.6.'], ['Tighten M5 screws 2.5.'], ['Tighten screws 1 and 2 to 4.']])('%s is kind A, with no unit offered', (text) => {
    kindA(text);
    expect(step(text).notes[0]?.unit, text).toBeNull();
  });

  it('a number that is no torque is not asked about', () => {
    const got = step('Tighten the screws. See section 4.2.');
    expect([got.kind, got.notes, got.torque]).toEqual(['nothing', [], [[], [], []]]);
  });
});
