// A property that cannot be met by adding cases. Every form the reader accepts in the tests is
// taken, and into each one, at every place, each of some fifty odd things is put: marks, signs,
// joins, invisible characters, other kinds of digits, a second group of digits, words such as
// "not" and "old". What the reader then gives must be a question, or exactly the torques of the
// form as it was. Never another value, another unit, another note, or a second torque.
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { gridFromRows } from './grid';
import { findHeader, mapColumns } from './headers';
import { readStepSheet } from './stepSheet';
import { ACCEPTED, mutations, ODD, verdictOf, type Form, type Verdict, type Want } from './torqueForms';
import { looksLikeTorqueUnit, parseTorque, parseTorqueCell } from './values';

const wantsOf = (list: ReturnType<typeof parseTorque>): { reads: Want[]; asked: boolean } => ({
  reads: list.flatMap((read): Want[] => (read.ok ? [read.value.note !== undefined ? [read.value.value, read.value.unit, read.value.note] : [read.value.value, read.value.unit]] : [])),
  asked: list.some((read) => !read.ok),
});

interface Count {
  tried: number;
  same: number;
  asked: number;
  nothing: number;
  wrong: number;
}
const count = (): Count => ({ tried: 0, same: 0, asked: 0, nothing: 0, wrong: 0 });
const tally = (into: Count, verdict: Verdict): void => {
  into.tried += 1;
  into[verdict] += 1;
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
        return bare !== 'nm' && looksLikeTorqueUnit(bare);
      }),
  );
const shown = (form: Form, text: string, got: { reads: Want[]; asked: boolean }): string => `${JSON.stringify(form.text)} -> ${JSON.stringify(text)} gave ${JSON.stringify(got.reads)}${got.asked ? ' and a question' : ''}`;

describe('nothing odd that is put into a torque makes another torque of it', () => {
  it('there are at least 150 forms and at least 40 odd things', () => {
    expect(ACCEPTED.length).toBeGreaterThanOrEqual(150);
    expect(ODD.length).toBeGreaterThanOrEqual(40);
    expect(new Set(ODD).size).toBe(ODD.length);
  });

  it('a Torque cell: a question, or exactly the same torque; never nothing', () => {
    const counts = count();
    const wrong: string[] = [];
    for (const form of ACCEPTED) {
      if (!form.cell) continue;
      for (const { text } of mutations(form)) {
        const got = wantsOf(parseTorqueCell(text, form.hint));
        const verdict = verdictOf(form.cell, got.reads, got.asked);
        tally(counts, verdict);
        if (verdict === 'wrong' || verdict === 'nothing') wrong.push(shown(form, text, got));
      }
    }
    console.info(`torque property, cell: ${JSON.stringify(counts)}`);
    log('property-cell', [`counts ${JSON.stringify(counts)}`, ...wrong]);
    expect(wrong.slice(0, 20)).toEqual([]);
    expect(counts.wrong + counts.nothing).toBe(0);
    expect(counts.tried).toBeGreaterThan(100000);
  });

  it('a sentence: a question, or exactly the same torque; nothing only when no torque unit is left in the text', () => {
    const counts = count();
    const wrong: string[] = [];
    const silentWithUnit: string[] = [];
    const silent: string[] = [];
    for (const form of ACCEPTED) {
      if (!form.sentence) continue;
      for (const { text } of mutations(form)) {
        const got = wantsOf(parseTorque(text));
        const verdict = verdictOf(form.sentence, got.reads, got.asked);
        tally(counts, verdict);
        if (verdict === 'wrong') wrong.push(shown(form, text, got));
        // Nothing read and nothing asked: only where the odd thing broke the unit, so that the text names no torque unit any more.
        if (verdict === 'nothing' && namesUnit(text)) silentWithUnit.push(shown(form, text, got));
        else if (verdict === 'nothing') silent.push(shown(form, text, got));
      }
    }
    console.info(`torque property, sentence: ${JSON.stringify(counts)}; nothing said although a unit is named: ${silentWithUnit.length}`);
    log('property-sentence', [`counts ${JSON.stringify(counts)}; nothing said although a unit is named: ${silentWithUnit.length}`, ...wrong, '--- nothing said although a unit is named', ...silentWithUnit, '--- nothing said, no unit left', ...silent]);
    expect(wrong.slice(0, 20)).toEqual([]);
    expect(counts.wrong).toBe(0);
    expect(silentWithUnit.slice(0, 20)).toEqual([]);
    expect(counts.tried).toBeGreaterThan(100000);
  });

  it('the same through a sheet: the Torque cell of a step spreadsheet, read into the steps', () => {
    const counts = count();
    const wrong: string[] = [];
    for (const form of ACCEPTED) {
      if (!form.cell) continue;
      const texts = [...mutations(form)].map((each) => each.text);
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
        const verdict = verdictOf(form.cell ?? [], got.reads, got.asked);
        tally(counts, verdict);
        if (verdict === 'wrong' || verdict === 'nothing') wrong.push(shown(form, text, got));
      });
    }
    console.info(`torque property, sheet cell: ${JSON.stringify(counts)}`);
    log('property-sheet', [`counts ${JSON.stringify(counts)}`, ...wrong]);
    expect(wrong.slice(0, 20)).toEqual([]);
    expect(counts.wrong + counts.nothing).toBe(0);
    expect(counts.tried).toBeGreaterThan(100000);
  });
});
