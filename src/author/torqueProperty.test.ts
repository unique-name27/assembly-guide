// The torque property of src/ingest/torqueProperty.test.ts, once more through the whole road an
// author's text takes: pasted text, read as a procedure, made into a draft, and asked about. Every
// form the reader accepts in a sentence is taken, each odd thing is put into it at every place, and
// the step the draft makes of it must hold exactly the torque of the form as it was, or the draft
// must ask about it. Never another value, another unit, another note or a second torque.
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ACCEPTED, mutations, verdictOf, type Form, type Verdict, type Want } from '../ingest/torqueForms';
import { looksLikeTorqueUnit } from '../ingest/values';
import { openQuestions } from './questions';
import { standinModel, textDraft } from './testkit';

/** A torque unit that is still named in a text (see the same in src/ingest/torqueProperty.test.ts). */
const namesUnit = (text: string): boolean =>
  text.split('\n').some(
    (line) =>
      /(?:^|[^\p{L}\p{N}])(?:N m|newton[ -]?met(?:re|er)s?)(?![\p{L}\p{N}])/u.test(line) ||
      line.split(/\s+/).some((piece) => {
        const bare = piece.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
        return bare !== 'nm' && looksLikeTorqueUnit(bare);
      }),
  );

/** How many texts go into one pasted document. Each is a step of its own, with a marker step before it. */
const BATCH = 400;
/**
 * Plain words at the head of the pasted text, before its first step, so that the text reads as English whatever is in its steps
 * (a text that does not is not read for facts at all). They stand in no step, so nothing is read from them.
 */
const FILLER = Array.from({ length: 40 }, () => 'It is the place in the text for the start of the steps, and all of it is in the words of it.').join(' ');

describe('nothing odd that is put into a torque makes another torque of it: a pasted sentence, into the draft', () => {
  const { parts, kinds } = standinModel();

  /** What the draft holds, and whether it asks, for each text: every text is the title of a step, between two marker steps. */
  const through = (texts: readonly string[]): { reads: Want[]; asked: boolean }[] => {
    const lines: string[] = ['Guide', '', FILLER, ''];
    texts.forEach((text, index) => lines.push(`Step ${2 * index + 1}: Mark here.`, `Step ${2 * index + 2}: ${text}`));
    lines.push(`Step ${2 * texts.length + 1}: Mark here.`);
    const draft = textDraft(lines.join('\n'));
    const asked = new Set(openQuestions(draft, parts, kinds).filter((question) => question.code === 'STEP_TORQUE').map((question) => question.step));
    const out: { reads: Want[]; asked: boolean }[] = [];
    let at = -1;
    for (const step of draft.steps) {
      // (A marker step holds no torque of its own. What it does hold came from the text after it: a line with a tab in it is
      // read as the row of a table, and the rows of a table that is no parts list join the step above.)
      if (step.title === 'Mark here') at += 1;
      const entry = (out[at] ??= { reads: [], asked: false });
      for (const torque of step.torque) entry.reads.push(torque.note !== undefined ? [torque.value, torque.unit, torque.note] : [torque.value, torque.unit]);
      if (asked.has(step.id)) entry.asked = true;
    }
    return texts.map((_, index) => out[index] ?? { reads: [], asked: false });
  };

  it('every form is read by itself as the tests of the reader say', () => {
    const forms = ACCEPTED.filter((form) => form.sentence);
    const got = through(forms.map((form) => form.text));
    forms.forEach((form, index) => expect(got[index], form.text).toEqual({ reads: form.sentence, asked: false }));
  });

  it('with each odd thing at each place: a question, or exactly the same torque', () => {
    const counts = { tried: 0, same: 0, asked: 0, nothing: 0, wrong: 0 };
    const wrong: string[] = [];
    const silentWithUnit: string[] = [];
    const todo: { form: Form; text: string }[] = [];
    for (const form of ACCEPTED) {
      if (!form.sentence) continue;
      for (const { text } of mutations(form)) todo.push({ form, text });
    }
    for (let from = 0; from < todo.length; from += BATCH) {
      const batch = todo.slice(from, from + BATCH);
      const got = through(batch.map((each) => each.text));
      batch.forEach(({ form, text }, index) => {
        const each = got[index] ?? { reads: [], asked: false };
        const verdict: Verdict = verdictOf(form.sentence ?? [], each.reads, each.asked);
        counts.tried += 1;
        counts[verdict] += 1;
        const shown = `${JSON.stringify(form.text)} -> ${JSON.stringify(text)} gave ${JSON.stringify(each.reads)}${each.asked ? ' and a question' : ''}`;
        if (verdict === 'wrong') wrong.push(shown);
        if (verdict === 'nothing' && namesUnit(text)) silentWithUnit.push(shown);
      });
    }
    console.info(`torque property, pasted sentence into the draft: ${JSON.stringify(counts)}; nothing said although a unit is named: ${silentWithUnit.length}`);
    const folder = process.env.TORQUE_PROPERTY_LOG;
    if (folder) writeFileSync(`${folder}/property-draft.txt`, [`counts ${JSON.stringify(counts)}; nothing said although a unit is named: ${silentWithUnit.length}`, ...wrong, '--- nothing said although a unit is named', ...silentWithUnit].join('\n'));
    expect(wrong.slice(0, 20)).toEqual([]);
    expect(counts.wrong).toBe(0);
    expect(silentWithUnit.slice(0, 20)).toEqual([]);
    expect(counts.tried).toBeGreaterThan(100000);
  }, 300000);
});
