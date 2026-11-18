// The lead's decisions after the second check of the sixth round. The verifier showed that each of the three things the sixth round
// added (the wider closed forms, the self check, a label read behind any finished sentence) read or offered values that base asked
// about: they refused the words they listed and let every other word pass. The decisions put back the file's principle, that prose
// is judged by what is understood (closed lists and closed shapes), never by what is distrusted:
//  D1 the fasteners of "... screws tightened to" are a closed thing, straight behind the fitting verb or its "with" / "using";
//  D2 the self check has one closed shape (verb, thing, one "how" of a closed list, the lead-in), no passive, no clause word;
//  D3 what is tightened holds no second clause (clause word, pronoun, a participle that tells of another thing); a tool ends in a
//     tool noun; behind "at" the thing ends in a fastener, a name or a size;
//  D4 the thing of a passive has one head;
//  D5 a label or a lone value behind a sentence that is no instruction is never read (kind B quoting that sentence);
//  D6 an instruction undoes also by a particle (out, off, loose, free, away) and in a later clause;
//  D7 a lone value reads behind an instruction that puts fasteners in and holds no clause word, condition or comparative;
//  D8 behind the torque, the lists of scale, doubt, comparatives and "only" are consulted;
//  D9 before the first torque, words that point forward, "only", "if", comparatives, "no" words and the words of a value not
//     settled are consulted.
import { describe, expect, it } from 'vitest';
import { textToBlocks } from './blocks';
import { readProcedure } from './procedure';
import { KNOWN_OPEN, SEVENTH_A, SEVENTH_ASK } from './torqueForms';
import { TORQUE_CHECK } from './values';

type Got = [number, string] | [number, string, string];
const want = (value: { value: number; unit: string; note?: string }): Got => (value.note !== undefined ? [value.value, value.unit, value.note] : [value.value, value.unit]);
/** One step of a pasted procedure, between two plain steps: what the step holds, and the questions about its torque. */
const step = (text: string) => {
  const intake = readProcedure(textToBlocks(`1. Fit the heatsinks.\n2. ${text}\n3. Fit the top lid.`), { name: 'pasted', type: 'text' });
  const notes = intake.notes.filter((note) => note.level === 'check' && /TORQUE/.test(note.code));
  const torque = intake.steps.map((each) => each.torque.map((one) => want(one.value)));
  const self = notes.some((note) => note.check?.self === true);
  const kind: 'A' | 'B' | 'Bself' | 'read' | 'nothing' = notes.some((note) => note.code !== TORQUE_CHECK) ? 'A' : notes.length > 0 ? (self ? 'Bself' : 'B') : (torque[1] ?? []).length > 0 ? 'read' : 'nothing';
  return { intake, notes, torque, kind, mine: torque[1] ?? [] };
};
/** Kind A: nothing written in any step, and no question carries a reading that one press would keep. */
const kindA = (text: string): void => {
  const got = step(text);
  expect([got.kind, got.torque, got.notes.filter((note) => note.check !== undefined).length], text).toEqual(['A', [[], [], []], 0]);
};

describe('must be kind A: nothing written, nothing offered for one press', () => {
  it('every sentence of the verifier\'s findings, and of its data, that was written or offered when it must not be', () => {
    expect(SEVENTH_A).toHaveLength(80);
    for (const text of SEVENTH_A) kindA(text);
  });

  it('D1: the fasteners of the participle form are a closed thing', () => {
    for (const text of ['Fit the lid flush with screws torqued to 2 Nm.', 'Fit the bracket in line with screws torqued to 2 Nm.', 'Fit the lid with tape covering screws torqued to 0.6 Nm.', 'Fit the lid against screws torqued to 2 Nm.', 'Fit the lid with salvaged screws torqued to 0.6 Nm.', 'Fit the lid with the factory screws torqued to 0.6 Nm.']) kindA(text);
  });

  it('D2: the self check has one shape; no passive, no word that begins a clause, and what is tightened is a thing', () => {
    for (const text of ['When it rattles, the screws are tightened to 0.2 Nm.', 'At the factory, the screws are tightened to 2 Nm.', 'When the lid is on, tighten the screws to 0.6 Nm.', 'Tighten the screws lest the lid rattle at 0.2 Nm.', 'Tighten the screws somewhat to 2 Nm.', 'Tighten at 300 rpm to 0.6 Nm.']) kindA(text);
  });

  it('D3: no second clause in what is tightened, a tool ends in a tool noun, and behind "at" the thing ends in a fastener, a name or a size', () => {
    for (const text of ['Tighten the screws on the bracket which bends at 2 Nm.', 'Tighten the screws at the risk of stripping to 2 Nm.', 'Tighten the screws with a driver rated to 5 Nm.', 'Tighten the screws with a driver that slips at 0.6 Nm.', 'Tighten the screws using a bit good to 5 Nm.', 'Tighten the screws on a board rated to 1 Nm.', 'Tighten the screws on the bracket at 2 Nm.', 'Tighten the screws to the bracket at 0.6 Nm.']) kindA(text);
  });

  it('D4: the thing of a passive has one head', () => {
    for (const text of ['The thread strips each time screws are tightened to 1.2 Nm.', 'The thread strips any time screws are tightened to 1.2 Nm.', 'The thread strips in tests screws are tightened to 1.2 Nm.']) kindA(text);
  });

  it('a step that holds a torque label or a torque unit and gives nothing is asked about once (the low finding)', () => {
    for (const text of ['Fit the lid with 4 screws.\nTorque\n\n0.6 Nm', 'Screws M3, M4: 0.6']) {
      const got = step(text);
      const own = got.notes.filter((note) => note.step === got.intake.steps[1]?.key);
      expect([got.kind, got.mine, own.map((note) => note.code)], text).toEqual(['A', [], ['TORQUE_UNREADABLE']]);
    }
  });
});

describe('must be asked (kind A or B), never read and never a self check', () => {
  it('the sentences in which another sentence of the step bears on a plain torque (D5, D6, D7, D8, D9)', () => {
    expect(SEVENTH_ASK).toHaveLength(108);
    for (const text of SEVENTH_ASK) {
      const got = step(text);
      expect([got.kind === 'A' || got.kind === 'B', got.torque], text).toEqual([true, [[], [], []]]);
    }
  });

  it('D5: a label behind a sentence that is no instruction is kind B quoting that sentence', () => {
    for (const [text, other] of [['The lid is heavy. Torque: 0.6 Nm.', 'The lid is heavy'], ['Detach the fan screws. Torque: 0.6 Nm.', 'Detach the fan screws'], ['Unbolt the bracket.\nTorque:\n9 Nm', 'Unbolt the bracket'], ['Lid on. Torque: 0.6 Nm', 'Lid on']] as [string, string][]) {
      const got = step(text);
      expect([got.kind, got.notes.map((note) => note.check?.other)], text).toEqual(['B', [other]]);
    }
  });

  it('D6: an instruction undoes by a particle or in a later clause, before the torque and behind it', () => {
    for (const text of ['Take off the four screws. Torque: 0.6 Nm.', 'Take the screws out. Torque: 0.6 Nm.', 'Ease the nuts off. Torque: 0.9 Nm.', 'Disconnect the cable and remove the screws. Torque: 0.6 Nm.', 'Tighten to 0.6 Nm. Then take the screws out.']) expect(step(text).kind, text).toBe('B');
    kindA('Tighten to 0.6 Nm and then take them out again.');
  });

  it('D9: a caution before the torque stays ordinary unless it points forward', () => {
    expect(step('Do not pinch the cable. Tighten the screws to 0.6 Nm.').kind).toBe('read');
    expect(step('Do not follow the next instruction. Tighten the screws to 0.6 Nm.').kind).toBe('B');
    expect(step('The panel should not flex. Tighten the screws to 0.6 Nm.').kind).toBe('B');
  });
});

describe('must still read, or still be the self check', () => {
  it.each([
    ['Install the four M3 screws torqued to 0.6 Nm.', [0.6, 'Nm']],
    ['Secure it with three M5 screws tightened to 2.5 Nm.', [2.5, 'Nm']],
    ['Secure the riser card with two screws tightened to 0.6 Nm.', [0.6, 'Nm']],
    ['The screws on the lid must be tightened to 0.6 Nm.', [0.6, 'Nm']],
    ['The two lid screws and the nuts are tightened to 0.6 Nm.', [0.6, 'Nm']],
    ['All four M3 screws are torqued to 0.6 Nm.', [0.6, 'Nm']],
    ['Tighten the knurled screws to 0.6 Nm.', [0.6, 'Nm']],
    ['Tighten the supplied screws to 0.6 Nm.', [0.6, 'Nm']],
    ['Tighten the mounting bracket screws to 0.6 Nm.', [0.6, 'Nm']],
    ['Tighten the screws holding the fan to 0.6 Nm.', [0.6, 'Nm']],
    ['Tighten the screws with a T10 driver to 0.6 Nm.', [0.6, 'Nm']],
    ['Tighten the screws to 0.6 Nm using the 7 mm socket wrench.', [0.6, 'Nm']],
    ['Tighten the M3 screws at 0.6 Nm.', [0.6, 'Nm']],
    ['Tighten them at 2 Nm.', [2, 'Nm']],
    ['Tighten the screw and its washer to 0.6 Nm.', [0.6, 'Nm']],
    ['Do not pinch the cable. Tighten the screws to 0.6 Nm.', [0.6, 'Nm']],
    ['The lid has six screws. Tighten the screws to 0.6 Nm.', [0.6, 'Nm']],
    ['Insert the 2 DIMMs. Tighten the screws to 0.6 Nm.', [0.6, 'Nm']],
    ['Next, fit the bracket. Tighten the screws to 0.6 Nm.', [0.6, 'Nm']],
    ['Hold the board by its edges and lower it straight down. Tighten the screws to 0.6 Nm.', [0.6, 'Nm']],
    ['Fit the lid with 4 screws. Torque: 0.6 Nm.', [0.6, 'Nm']],
    ['Fit the lid, then the 4 screws. 0.6 Nm.', [0.6, 'Nm']],
    ['Tighten the screws to 0.6 Nm. Wipe off any excess paste.', [0.6, 'Nm']],
  ] as [string, Got][])('%s', (text, value) => {
    const got = step(text);
    expect([got.kind, got.notes, got.torque], text).toEqual(['read', [], [[], [value], []]]);
  });

  it.each([
    ['Screw the lid down and tighten to 0.5 Nm.', [0.5, 'Nm']],
    ['Loosely fit all screws, then tighten them to 0.6 Nm.', [0.6, 'Nm']],
    ['Tighten the screws finger tight first, then to 0.6 Nm.', [0.6, 'Nm']],
    ['Tighten the screws by hand first, then to 0.6 Nm with the torque driver.', [0.6, 'Nm']],
    ['Tighten the nuts a little at a time to 0.9 Nm.', [0.9, 'Nm']],
    ['Tighten each nut in two steps to 0.9 Nm.', [0.9, 'Nm']],
    ['Tighten the fan guard screws lightly, to 0.3 Nm.', [0.3, 'Nm']],
    ['Screw in the M6 bolts and tighten to 9 Nm.', [9, 'Nm']],
  ] as [string, Got][])('the self check: %s', (text, value) => {
    const got = step(text);
    expect([got.kind, got.mine, got.notes.map((note) => (note.check ? want(note.check.reading) : null))], text).toEqual(['Bself', [], [value]]);
  });
});

describe('documented: sentences base read too that the decisions do not reach', () => {
  it('each of KNOWN_OPEN is still read; when one changes kind, this list is brought up to date', () => {
    expect(KNOWN_OPEN).toHaveLength(15);
    for (const text of KNOWN_OPEN) expect(step(text).kind, text).toBe('read');
  });
});

// The lead's last rules, after the third check (a fresh verifier with 408 new sentences):
//  G1 the self check asks only about a sentence that itself begins by doing something;
//  G2 a torque of a wide form (the participle behind a fitted fastener, the opener that names the tool) or of the self check is
//     written, or asked about by itself, only when nothing else in its sentence or its step could bear on it;
//  G3 a participle or a word of a rating that does not end in "ed" is no part of what is tightened; the names of parts that end in
//     "ing" are.
describe('the last rules of the lead', () => {
  it('G1: a phrase before the clause that sets a case, a place or a source is not asked about as a reading to keep', () => {
    for (const text of ['For steel lids, tighten the screws to 0.9 Nm.', 'On older units, tighten the screws to 0.6 Nm.', 'In theory, tighten the screws to 0.6 Nm.', 'Optionally, tighten the screws to 0.6 Nm.', 'Alternatively, tighten to 0.6 Nm.', 'Otherwise, tighten the screws to 0.6 Nm.', 'An earlier manual says, tighten to 0.6 Nm.', 'Some techs say, tighten to 0.8 Nm.', 'Per rev A, tighten to 0.5 Nm.', 'Usually, tighten the screws to 0.6 Nm.', 'Steel lids, tighten the screws to 0.9 Nm.', 'Returned units, tighten the screws to 0.6 Nm.']) kindA(text);
    for (const text of ['Screw the lid down and tighten to 0.5 Nm.', 'Loosely fit all screws, then tighten them to 0.6 Nm.', 'Screw in the M6 bolts and tighten to 9 Nm.', 'Tighten the screws finger-tight, then to 0.6 Nm.']) expect(step(text).kind, text).toBe('Bself');
  });

  it('G2: beside a wide form or a self check, a clause that goes on makes kind A, and any other piece of the step means the torque is asked about, never written', () => {
    for (const text of ['Fit the lid with the screws torqued to 0.6 Nm, then go easier on the plastic lid.', 'Fit the lid with four screws torqued to 0.6 Nm, then pull them.', 'Use the torque driver to tighten each screw to 0.6 Nm, then go softer on plastic.', 'Screw the cover down and tighten to 0.5 Nm, then go softer on plastic.', 'Screw the cover down and tighten to 0.5 Nm, then pull the cover.']) kindA(text);
    const quoted: [string, string][] = [
      ['Fit the lid with four screws torqued to 0.6 Nm.\nNOTE: Placeholder.', 'Placeholder'],
      ['Fit the lid with four screws torqued to 0.6 Nm. Go easier on plastic bosses.', 'Go easier on plastic bosses'],
      ['Placeholder. Fit the lid with four screws torqued to 0.6 Nm.', 'Placeholder'],
      ['This number is temporary. Use the torque driver to tighten each screw to 0.6 Nm.', 'This number is temporary'],
      ['Use the torque driver to tighten each screw to 0.6 Nm.\nNOTE: Not valid for rev B.', 'Not valid for rev B'],
      ['Screw the cover down and tighten to 0.5 Nm. Go softer on plastic.', 'Go softer on plastic'],
      ['Placeholder. Screw the cover down and tighten to 0.5 Nm.', 'Placeholder'],
    ];
    // (One press keeps the reading: with the piece quoted when the lists of R4 know that it bears on the torque, and with the
    // torque's own sentence alone when they do not. Never written with nothing asked.)
    for (const [text, other] of quoted) {
      const got = step(text);
      expect(['B', 'Bself'], text).toContain(got.kind);
      expect([got.mine, got.notes.length], text).toEqual([[], 1]);
      const said = got.notes[0]?.check?.other ?? '';
      expect(said === '' || said === other, `${text}: quotes "${said}"`).toBe(true);
    }
    // Alone in its step, or behind sentences that begin as instructions do, the wide form still reads.
    for (const text of ['Secure it with three M5 screws tightened to 2.5 Nm.', 'Seat the PSU in bay 1. Secure it with two M3 screws torqued to 0.6 Nm.', 'Use the torque driver to tighten each screw to 0.6 Nm.']) expect(step(text).kind, text).toBe('read');
  });

  it('G3: a rating in an irregular form is no part of what is tightened; a part whose name ends in "ing" is', () => {
    for (const text of ['Tighten the screws that hold the spring built to 2 Nm.', 'Tighten the screws that retain the stop made to 2 Nm.', 'Tighten the screws on a board built to 1 Nm.', 'Tighten the screws in the boss known to 2 Nm.', 'Tighten the screws on a plate safe to 2 Nm.']) kindA(text);
    for (const text of ['Tighten the screws on the fan housing to 0.5 Nm.', 'The fan guard screws are tightened to 0.6 Nm.', 'Tighten the bearing cap screws to 9 Nm.']) expect(step(text).kind, text).toBe('read');
  });
});
