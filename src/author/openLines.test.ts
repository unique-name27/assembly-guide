// What the review of "Write the steps" asked for in words and answers:
// - a row that shares its part with another row says the real numbers and who has the others, and
//   when exactly as many are left as it wants, one answer takes them;
// - the lines of "To do" and "Finish" start with what they are about, and "Finish" draws together
//   what repeats from step to step;
// - a step the tool suggested keeps that tag while things in it are open;
// - the reason under "This step is right" counts the rows and whatever else is open.
import { describe, expect, it } from 'vitest';
import type { DraftFile } from './draft';
import { groupedLines, openLine, openLines, openQuestions, stepName, type OpenGroup, type OpenLine, type Question } from './questions';
import type { DraftAction } from './reduce';
import { applyAll, sheetDraft, standinModel, typed } from './testkit';
import { words } from './words';

const model = standinModel();
const { parts, kinds } = model;
const P = 'standin-4u#0';
const asked = (draft: DraftFile): Question[] => openQuestions(draft, parts, kinds);
const about = (draft: DraftFile, n: number): Question | undefined => asked(draft).find((question) => question.row === typed(n));
const act = (draft: DraftFile, ...actions: DraftAction[]): DraftFile => applyAll(draft, actions, model);
const isGroup = (line: OpenLine | OpenGroup): line is OpenGroup => 'items' in line;

/** Two rows that each want one of the model's two GPU power cables, and a row of screws beside the mainboard's. */
const cables = (): DraftFile =>
  sheetDraft([
    [1, 'Plug in the left cable', 'CBL-PWEX-1040', 'GPU power cable, left', 1],
    [2, 'Plug in the right cable', 'CBL-PWEX-1040', 'GPU power cable, right', 1],
  ]);

describe('a row that shares its part with another row', () => {
  it('asks "which" with the plain sentence while nothing is taken', () => {
    const draft = cables();
    expect(about(draft, 1)).toMatchObject({ code: 'ROW_WHICH', message: 'This row needs 1 of the 2 in the model. Choose which.' });
    expect(about(draft, 1)?.answers.map((answer) => answer.label)).toEqual(['Choose which']);
    expect(about(draft, 2)?.message).toBe('This row needs 1 of the 2 in the model. Choose which.');
  });

  it('says the real numbers and who has the other once that row has its part, and one answer takes the one that is left', () => {
    const draft = act(cables(), { type: 'pieces', row: typed(1), pieces: [`${P}/gpu-power-0#0`] });
    const question = about(draft, 2);
    // Never "1 of the 1": the model has two, and the sentence says where the other went.
    expect(question).toMatchObject({ code: 'ROW_WHICH', message: 'This row needs 1 of the 2 in the model. One is used by "GPU power cable, left" in step 1, so 1 is left.' });
    expect(question?.answers.map((answer) => [answer.label, answer.opens])).toEqual([
      ['Yes, the one that is left', undefined],
      ['Choose which', 'which'],
    ]);
    // The first answer is the same decision "Which ones" would give, so the draft ends the same either way.
    expect(question?.answers[0]?.action).toEqual({ type: 'pieces', row: typed(2), pieces: [`${P}/gpu-power-1#0`] });
    const direct = act(draft, question?.answers[0]?.action as DraftAction);
    const byHand = act(draft, { type: 'pieces', row: typed(2), pieces: [`${P}/gpu-power-1#0`] });
    expect(direct).toEqual(byHand);
    expect(about(direct, 2)?.code).not.toBe('ROW_WHICH');
    expect(direct.rows[1]?.use).toMatchObject({ as: 'parts', pieces: [`${P}/gpu-power-1#0`], offered: false });
  });

  it('says how many are left when more are left than the row wants, and then there is something to choose', () => {
    const board = sheetDraft([
      [1, 'Fit the mainboard', 'MBD-X13DEG-QT', 'Mainboard', 1],
      ['', '', 'MS-0304-ZN', 'Screw M3 x 4 mm', 9],
      [2, 'Fit six more', 'MS-0304-ZN', 'Screw M3 x 4 mm', 6],
    ]);
    expect(about(board, 3)?.message).toBe('This row needs 6 of the 42 in the model. Choose which.');
    const taken = act(board, { type: 'yes', row: typed(2) });
    const question = about(taken, 3);
    expect(question?.message).toBe('This row needs 6 of the 42 in the model. 9 are used by "Screw M3 x 4 mm" in step 1, so 33 are left. Choose which.');
    expect(question?.answers.map((answer) => answer.label)).toEqual(['Choose which']);
  });

  it('the sentence in every shape', () => {
    expect(words.whichLeft(2, 5, 3, 2, { name: 'Bracket', step: null })).toBe('This row needs 2 of the 5 in the model. 3 are used by "Bracket", which arrives fitted, so 2 are left.');
    expect(words.whichLeft(1, 4, 2, 2, null)).toBe('This row needs 1 of the 4 in the model. 2 are used by other rows, so 2 are left. Choose which.');
    expect(words.whichAll(2)).toBe('This row needs all 2 in the model, and another row names the same part.');
    expect(words.answer.yesLeft(1)).toBe('Yes, the one that is left');
    expect(words.answer.yesLeft(3)).toBe('Yes, the 3 that are left');
  });
});

describe('a line of "To do" and "Finish" starts with what it is about', () => {
  const draft = sheetDraft([
    [1, 'Fit the mainboard', 'MBD-X13DEG-QT', 'Mainboard', 1],
    ['', '', 'MS-0304-ZN', 'Screw M3 x 4 mm', 9],
    [2, 'Fit six more', 'MS-0304-ZN', 'Screw M3 x 4 mm', 6],
    [3, 'Fit the plate', '', 'Wobble plate', 1],
  ]);

  it('a row: where it stands, its own name, then what is open', () => {
    const open = asked(draft);
    const six = open.find((question) => question.row === typed(3));
    const plate = open.find((question) => question.row === typed(4));
    expect(six && openLine(draft, six)).toBe('Step 2 – Screw M3 x 4 mm: This row needs 6 of the 42 in the model. Choose which.');
    expect(plate && openLine(draft, plate)).toBe('Step 3 – Wobble plate: Nothing in the model matches this name.');
    // The same row once it arrives fitted.
    const fitted = act(draft, { type: 'row-to-step', row: typed(3), step: 'fitted' });
    const again = asked(fitted).find((question) => question.row === typed(3));
    expect(again && openLine(fitted, again)).toBe('Arrives fitted – Screw M3 x 4 mm: This row needs 6 of the 42 in the model. Choose which.');
  });

  it('a sentence about the whole guide stands as it is', () => {
    const open = asked(draft);
    const whole = open.filter((question) => question.row === undefined && question.step === undefined);
    expect(whole.length).toBeGreaterThan(0);
    for (const question of whole) expect(openLine(draft, question)).toBe(question.message);
  });

  it('every open item has its line, in the order of the review', () => {
    const open = asked(draft);
    const lines = openLines(draft, open);
    expect(lines.map((line) => line.index)).toEqual(open.map((_, index) => index));
    expect(lines.map((line) => line.question)).toEqual(open);
    // No line about a row or a step starts with "This row" or "This step": it names it.
    for (const line of lines) if (line.question.row !== undefined || line.question.step !== undefined) expect(line.text).toMatch(/^(Arrives fitted|Step \d+|In no step) – /);
  });
});

describe('a parts list: steps the tool suggested', () => {
  const bom = sheetDraft(
    [
      ['MBD-X13DEG-QT', 'Mainboard', 1],
      ['FAN-0218L4', 'Fan', 6],
      ['PWS-2K08A-1R', 'Power supply', 4],
      ['M321R8GA0BB0-CQKZJ', 'Memory module', 16],
    ],
    ['Part number', 'Description', 'Qty'],
    'bom',
  );

  it('the lines of a step with no instruction, and of a step that is not confirmed', () => {
    const open = asked(bom);
    const none = open.find((question) => question.code === 'STEP_NO_INSTRUCTION');
    const suggested = open.find((question) => question.code === 'STEP_SUGGESTED');
    // A step with no instruction is named by its first row, so that 36 such steps can be told apart.
    const first = bom.rows.find((row) => row.key === bom.steps[0]?.rows[0])?.name ?? '';
    expect(first).not.toBe('');
    expect(stepName(bom, 0)).toBe(`${first} (no instruction yet)`);
    expect(stepName(bom, 0, true)).toBe(`${first} (no instruction yet)`);
    expect(none && openLine(bom, none)).toBe(`Step 1 – ${first}: no instruction yet`);
    expect(suggested && openLine(bom, suggested)).toBe(`Step 1 – ${first} (no instruction yet): suggested by the tool, not confirmed`);
    // No two steps of the parts list are called the same in a list.
    const names = bom.steps.map((_, index) => stepName(bom, index));
    expect(new Set(names).size).toBe(names.length);
    // A step with no row at all has only its number to go by.
    const bare = { ...bom, steps: [{ ...(bom.steps[0] as (typeof bom.steps)[number]), rows: [] }, ...bom.steps.slice(1)] };
    expect(stepName(bare, 0)).toBe('no instruction yet');
    expect(stepName(bare, 0, true)).toBe('No instruction yet');
    expect(none && openLine(bare, none)).toBe('Step 1 – no instruction yet');
    const named = act(bom, { type: 'title-from-part', step: bom.steps[0]?.id ?? '' });
    const then = asked(named).find((question) => question.code === 'STEP_SUGGESTED');
    expect(then && openLine(named, then)).toMatch(/^Step 1 – .+: suggested by the tool, not confirmed$/);
    expect(then && openLine(named, then)).not.toContain('no instruction yet');
  });

  it('"Finish" draws together what repeats from step to step: one line, and every step still under it', () => {
    const open = asked(bom);
    const steps = bom.steps.length;
    expect(steps).toBeGreaterThanOrEqual(3);
    const lines = groupedLines(bom, open);
    const groups = lines.filter(isGroup);
    expect(groups.map((group) => group.text)).toEqual([`${steps} steps have no instruction yet`, `${steps} steps were suggested by the tool and are not confirmed`]);
    for (const group of groups) {
      expect(group.items.length).toBe(steps);
      expect(group.items.map((item) => item.question.step)).toEqual(bom.steps.map((step) => step.id));
    }
    const third = bom.rows.find((row) => row.key === bom.steps[2]?.rows[0])?.name ?? '';
    expect(groups[0]?.items[2]?.text).toBe(`Step 3 – ${third}: no instruction yet`);
    // Nothing is lost and nothing is said twice: every open item is in the list once.
    const all = lines.flatMap((line) => (isGroup(line) ? line.items : [line]));
    expect(all.map((line) => line.index).sort((a, b) => a - b)).toEqual(open.map((_, index) => index));
    // The line stands where the first of its steps stood.
    const first = lines.findIndex(isGroup);
    expect(lines.slice(0, first).every((line) => !isGroup(line) && line.index < (groups[0]?.items[0]?.index ?? 0))).toBe(true);
  });

  it('fewer than three of a sort are left as they are', () => {
    const two = sheetDraft(
      [
        ['MBD-X13DEG-QT', 'Mainboard', 1],
        ['FAN-0218L4', 'Fan', 6],
      ],
      ['Part number', 'Description', 'Qty'],
      'bom',
    );
    expect(groupedLines(two, asked(two)).some(isGroup)).toBe(false);
    expect(words.list.group('STEP_READ', 14)).toBe('14 steps were read from your text and are not confirmed');
  });
});

describe('the state of a card, in words', () => {
  it('why "This step is right" has nothing to do yet counts the rows and whatever else is open', () => {
    expect(words.card.stillOpen(1, 0)).toBe('1 row in this step still needs you.');
    expect(words.card.stillOpen(3, 0)).toBe('3 rows in this step still need you.');
    expect(words.card.stillOpen(0, 1)).toBe('1 thing in this step still needs you.');
    expect(words.card.stillOpen(0, 2)).toBe('2 things in this step still need you.');
    // The tag beside it says "Needs you: 2": one row and one other thing, and the reason says both.
    expect(words.card.stillOpen(1, 1)).toBe('1 row and 1 other thing in this step still need you.');
    expect(words.card.stillOpen(2, 3)).toBe('2 rows and 3 other things in this step still need you.');
  });

  it('the tags of a card', () => {
    expect(words.card.suggested).toBe('Suggested by the tool, not confirmed');
    expect(words.card.read).toBe('Read from your text, not confirmed');
    expect(words.card.needs(1)).toBe('Needs you: 1');
    expect(words.bomNoOrder()).toBe('A parts list gives no order, so the tool will suggest one step for each row; you check each one and write its instruction.');
  });
});
