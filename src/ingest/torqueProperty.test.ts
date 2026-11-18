// A property that cannot be met by adding cases. Every form the reader accepts in the tests is
// taken, and into each one, at every place, each of some two hundred odd things is put: marks,
// signs, joins, invisible characters, other kinds of digits, a second group of digits, words such
// as "not" and "old" (ODD); the 94 things the data check of the fourth round used (ODD_CHECK); and
// whole words and short phrases of any length: words that say "no", limit words, words of doubt,
// counts, brackets with words, a second number with another unit, a closing bracket by itself, a
// full stop and a capital letter (ODD_LONG). What the reader then gives must be a question, or
// exactly the torques of the form as it was. Never another value, another unit, another note, or a
// second torque; and never another reading beside a question.
//
// One thing more is allowed, and counted by itself: the torque of the form as it was with the very
// thing that was put in written into its note, and nothing else changed ("0.6 Nm" with " maximum"
// behind it is 0.6 N·m "maximum"). That is the right reading of the text as it now stands. It never
// happens with the things of the first list.
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { gridFromRows } from './grid';
import { findHeader, mapColumns } from './headers';
import { readStepSheet } from './stepSheet';
import { ACCEPTED, ACCEPTED_WIDER, ALL_ODD, besideAQuestion, mutations, notedOf, ODD, ODD_CHECK, ODD_LONG, verdictOf, type Form, type Verdict, type Want } from './torqueForms';
import { looksLikeTorqueUnit, parseTorque, parseTorqueCell } from './values';

const wantsOf = (list: ReturnType<typeof parseTorque>): { reads: Want[]; asked: boolean } => ({
  reads: list.flatMap((read): Want[] => (read.ok ? [read.value.note !== undefined ? [read.value.value, read.value.unit, read.value.note] : [read.value.value, read.value.unit]] : [])),
  asked: list.some((read) => !read.ok),
});

type Outcome = Verdict | 'noted';
interface Count {
  tried: number;
  same: number;
  asked: number;
  nothing: number;
  noted: number;
  wrong: number;
  /** Of the wrong ones: another reading beside a question. */
  beside: number;
}
const count = (): Count => ({ tried: 0, same: 0, asked: 0, nothing: 0, noted: 0, wrong: 0, beside: 0 });
const OLD = new Set(ODD);
/** What became of one altered text, counted. */
const judge = (into: Count, base: readonly Want[], got: { reads: Want[]; asked: boolean }, odd: string): Outcome => {
  const verdict: Outcome = verdictOf(base, got.reads, got.asked) === 'wrong' && notedOf(base, got.reads, got.asked, odd) ? 'noted' : verdictOf(base, got.reads, got.asked);
  into.tried += 1;
  into[verdict] += 1;
  if (verdict === 'wrong' && besideAQuestion(base, got.reads, got.asked)) into.beside += 1;
  return verdict;
};
/** With TORQUE_PROPERTY_LOG set to a folder, the counts and every text that broke the property are written there in full (the test itself shows the first twenty). */
const log = (name: string, lines: readonly string[]): void => {
  const folder = process.env.TORQUE_PROPERTY_LOG;
  if (folder) writeFileSync(`${folder}/${name}.txt`, lines.join('\n'));
};
/**
 * True when a text still names a torque unit, by a way of looking that is not the reader's own: a piece of the text between two
 * spaces that is a unit when the marks at its two ends are taken off ("Nm", "in-lb", "(cN·m)"), or "N m" or "newton metres" on
 * one line. ("in lb" with something between it and its number is two words, as it is in "weight in lb"; and "nm" is nanometres.)
 */
const namesUnit = (text: string): boolean =>
  text.split('\n').some(
    (line) =>
      /(?:^|[^\p{L}\p{N}])(?:N m|newton[ -]?met(?:re|er)s?)(?![\p{L}\p{N}])/u.test(line) ||
      line.split(/\s+/).some((piece) => {
        const bare = piece.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
        return bare !== 'nm' && bare !== 'nM' && looksLikeTorqueUnit(bare);
      }),
  );
const shown = (form: Form, text: string, got: { reads: Want[]; asked: boolean }): string => `${JSON.stringify(form.text)} -> ${JSON.stringify(text)} gave ${JSON.stringify(got.reads)}${got.asked ? ' and a question' : ''}`;

describe('nothing odd that is put into a torque makes another torque of it', () => {
  it('there are at least 150 forms; the first list, the 94 of the check, and at least 40 longer things of more than four characters; each thing once', () => {
    expect(ACCEPTED.length).toBeGreaterThanOrEqual(150);
    expect(ODD.length).toBeGreaterThanOrEqual(40);
    expect(ODD_CHECK.length).toBe(94);
    expect(ODD_LONG.filter((odd) => odd.length > 4).length).toBeGreaterThanOrEqual(40);
    expect(new Set(ALL_ODD).size).toBe(ALL_ODD.length);
  });

  it('a Torque cell: a question, or exactly the same torque; never nothing', () => {
    const counts = count();
    const old = count();
    const wrong: string[] = [];
    const noted: string[] = [];
    for (const form of ACCEPTED) {
      if (!form.cell) continue;
      for (const { text, odd } of mutations(form)) {
        const got = wantsOf(parseTorqueCell(text, form.hint));
        const verdict = judge(counts, form.cell, got, odd);
        if (OLD.has(odd)) judge(old, form.cell, got, odd);
        if (verdict === 'wrong' || verdict === 'nothing') wrong.push(shown(form, text, got));
        if (verdict === 'noted') noted.push(shown(form, text, got));
      }
    }
    console.info(`torque property, cell: ${JSON.stringify(counts)}; of these the first list: ${JSON.stringify(old)}`);
    log('property-cell', [`counts ${JSON.stringify(counts)}`, `first list ${JSON.stringify(old)}`, ...wrong, '--- the thing that was put in is kept as the note', ...noted]);
    expect(wrong.slice(0, 20)).toEqual([]);
    expect(counts.wrong + counts.nothing).toBe(0);
    expect(old.noted).toBe(0);
    expect(counts.tried).toBeGreaterThan(400000);
  }, 240000);

  it('a sentence: a question, or exactly the same torque; nothing only when no torque unit is left in the text', () => {
    const counts = count();
    const old = count();
    const wrong: string[] = [];
    const noted: string[] = [];
    const silentWithUnit: string[] = [];
    const silent: string[] = [];
    const by = new Map<string, Count>([
      ['ODD', count()],
      ['ODD_CHECK', count()],
      ['ODD_LONG', count()],
    ]);
    const CHECK = new Set(ODD_CHECK);
    // (Sixth round: and every wider closed form of that round, ACCEPTED_WIDER, at every place too.)
    for (const form of [...ACCEPTED, ...ACCEPTED_WIDER]) {
      if (!form.sentence) continue;
      for (const { text, odd } of mutations(form)) {
        const got = wantsOf(parseTorque(text));
        const verdict = judge(counts, form.sentence, got, odd);
        judge(by.get(OLD.has(odd) ? 'ODD' : CHECK.has(odd) ? 'ODD_CHECK' : 'ODD_LONG') ?? count(), form.sentence, got, odd);
        if (OLD.has(odd)) judge(old, form.sentence, got, odd);
        if (verdict === 'wrong') wrong.push(shown(form, text, got));
        if (verdict === 'noted') noted.push(shown(form, text, got));
        // Nothing read and nothing asked: only where the odd thing broke the unit, so that the text names no torque unit any more.
        if (verdict === 'nothing' && namesUnit(text)) silentWithUnit.push(shown(form, text, got));
        else if (verdict === 'nothing') silent.push(shown(form, text, got));
      }
    }
    console.info(`torque property, sentence: ${JSON.stringify(counts)}; nothing said although a unit is named: ${silentWithUnit.length}; by list: ${JSON.stringify([...by])}`);
    log('property-sentence', [
      `counts ${JSON.stringify(counts)}; nothing said although a unit is named: ${silentWithUnit.length}`,
      `by list ${JSON.stringify([...by])}`,
      ...wrong,
      '--- nothing said although a unit is named',
      ...silentWithUnit,
      '--- the thing that was put in is kept as the note',
      ...noted,
      '--- nothing said, no unit left',
      ...silent,
    ]);
    expect(wrong.slice(0, 20)).toEqual([]);
    expect(counts.wrong).toBe(0);
    expect(counts.beside).toBe(0);
    expect(old.noted).toBe(0);
    expect(silentWithUnit.slice(0, 20)).toEqual([]);
    expect(counts.tried).toBeGreaterThan(500000);
  }, 240000);

  it('the same through a sheet: the Torque cell of a step spreadsheet, read into the steps', () => {
    const counts = count();
    const wrong: string[] = [];
    for (const form of ACCEPTED) {
      if (!form.cell) continue;
      // (Every place for the first list; every third place for the two later lists, unless TORQUE_PROPERTY_FULL is set. The reader
      // itself is given every one of these cells, at every place, in the test of the cell above.)
      const altered = [...mutations(form, undefined, process.env.TORQUE_PROPERTY_FULL ? 1 : 3)];
      const texts = altered.map((each) => each.text);
      const grid = gridFromRows([['Step', 'Instruction', 'Part name', 'Quantity', form.hint ? `Torque (${form.hint})` : 'Torque'], ...texts.map((text, index) => [String(index + 1), 'Fit the screws', 'Screw', '1', text])], { sheet: 'Steps' });
      const header = findHeader(grid);
      if (!header) throw new Error('no heading row');
      const intake = readStepSheet(grid, mapColumns(grid, header, 'steps'), { name: 'typed.xlsx', type: 'xlsx' });
      expect(intake.steps.length, form.text).toBe(texts.length);
      const askedOf = new Set(intake.notes.filter((note) => note.code.startsWith('TORQUE_') && note.level === 'check').map((note) => note.step));
      intake.steps.forEach((step, index) => {
        const text = texts[index] ?? '';
        // A cell that the odd thing left empty of anything but white space is an empty cell: no torque, and nothing to ask.
        const got = { reads: step.torque.map((each): Want => (each.value.note !== undefined ? [each.value.value, each.value.unit, each.value.note] : [each.value.value, each.value.unit])), asked: askedOf.has(step.key) };
        const verdict = judge(counts, form.cell ?? [], got, altered[index]?.odd ?? '');
        if (verdict === 'wrong' || verdict === 'nothing') wrong.push(shown(form, text, got));
      });
    }
    console.info(`torque property, sheet cell: ${JSON.stringify(counts)}`);
    log('property-sheet', [`counts ${JSON.stringify(counts)}`, ...wrong]);
    expect(wrong.slice(0, 20)).toEqual([]);
    expect(counts.wrong + counts.nothing).toBe(0);
    expect(counts.tried).toBeGreaterThan(250000);
  }, 240000);
});
