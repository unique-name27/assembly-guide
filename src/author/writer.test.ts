// The controller of "Write the steps", on a fake engine, drafts kept in memory, and the fixtures
// of the stand-in: a file through to a ready guide by actions; every action saved with a rising
// revision; undo; "Next thing that needs you" in the stated order, and round again; a preview
// that cannot be shown says why in the author's own names; leaving a preview gives the published
// guide back.
import { resolve } from 'node:path';
import { signal } from '@preact/signals';
import { describe, expect, it } from 'vitest';
import type { DraftShelf } from '../guide/guideStore';
import { compileGuide } from '../guide/compile';
import type { GuidePlan } from '../guide/compile';
import type { KeyValue } from '../player/stores';
import { cardOfQuestion, createWriter, itemsOfCard, targetOf } from './controller';
import { draftText } from './draftFile';
import type { DraftAction } from './reduce';
import { draftShelf, memoryKv } from './shelf';
import { bytesOf, expectedDir, fixturesDir, handwritten, jsonOf, readers, SEED, standinModel } from './testkit';

const { parts } = standinModel();

function memory(): KeyValue {
  const held = new Map<string, string>();
  return { getItem: (key) => held.get(key) ?? null, setItem: (key, value) => void held.set(key, value), removeItem: (key) => void held.delete(key) };
}

function rig(options: { shelf?: DraftShelf; published?: boolean; tab?: KeyValue } = {}) {
  const calls: string[] = [];
  let selected: string | null = null;
  let amount = 0;
  const state = signal<{ mode: 'look' | 'build'; showing: number }>({ mode: 'look', showing: 0 });
  const plan = signal<GuidePlan | null>(options.published === false ? null : compileGuide(handwritten(), parts, []));
  const saved: { name: string; text: string }[] = [];
  const shelf = options.shelf ?? draftShelf(memoryKv());
  const writer = createWriter({
    engine: {
      selectPart: (id) => {
        selected = id;
        calls.push(`select ${id ?? 'nothing'}`);
      },
      selected: () => selected,
      explodeTo: (to) => {
        amount = to;
        calls.push(`explode ${to}`);
      },
      explodeState: () => ({ amount }),
    },
    session: { reload: () => (calls.push('reload'), Promise.resolve()) },
    player: {
      start: (at = 0) => {
        calls.push(`start ${at}`);
        state.value = { mode: 'build', showing: at };
      },
      leave: () => {
        calls.push('leave');
        state.value = { mode: 'look', showing: 0 };
      },
      state,
      plan,
    },
    shelf,
    parts: () => parts,
    readers: () => Promise.resolve({ readers, missing: [], workbook: null }),
    save: (name, data) => (saved.push({ name, text: typeof data === 'string' ? data : '' }), true),
    tab: options.tab ?? memory(),
    now: () => SEED.now,
  });
  return { writer, calls, saved, shelf, state };
}

/** A fixture read and continued: the review is open on a new draft. */
async function opened(name: string, options: Parameters<typeof rig>[0] = {}) {
  const made = rig(options);
  await made.writer.setRoute(true);
  expect(made.writer.screen.peek()).toBe('start');
  expect(await made.writer.takeFile(bytesOf(resolve(fixturesDir, name)), name)).toBe(true);
  expect(made.writer.screen.peek()).toBe('found');
  expect(made.writer.continueFound()).toBe(true);
  expect(made.writer.screen.peek()).toBe('review');
  await made.writer.hook.settled();
  return made;
}

const decisions = (name: string): DraftAction[] => jsonOf(resolve(expectedDir, `${name}.decisions.json`)) as DraftAction[];

describe('a file through to a ready guide', () => {
  it('the messy step spreadsheet, by its decisions, saves the expected guide', async () => {
    const { writer, saved } = await opened('steps-messy.xlsx');
    expect(writer.readiness.peek().ready).toBe(false);
    expect(writer.saveGuide(false)).toBe(false);
    expect(saved).toEqual([]);
    for (const action of decisions('steps-messy')) expect(writer.act(action), JSON.stringify(action)).not.toBe('Nothing was changed.');
    expect(writer.questions.peek()).toEqual([]);
    expect(writer.readiness.peek()).toEqual({ ready: true, faults: [] });
    expect(writer.saveGuide(false)).toBe(true);
    expect(saved.map((file) => file.name)).toEqual(['standin-4u.guide.2026-11-14.json']);
    expect(JSON.parse(saved[0]?.text ?? 'null')).toEqual(jsonOf(resolve(expectedDir, 'steps-messy.guide.json')));
    // The finished guide carries no name of the author's file.
    expect(saved[0]?.text).not.toContain('steps-messy');
  });

  it('a refused file says why under the control, and nothing is kept', async () => {
    const { writer, shelf } = rig();
    await writer.setRoute(true);
    expect(await writer.takeFile(new TextEncoder().encode('%PDF-1.7 not a real one'), 'steps.pdf')).toBe(false);
    expect(writer.screen.peek()).toBe('start');
    expect(writer.startNote.peek()).toEqual({ under: 'file', message: 'This is a PDF. Copy the text out of it and paste it, or bring the Word file.' });
    expect(await writer.takeText('   ')).toBe(false);
    expect(writer.startNote.peek()?.under).toBe('paste');
    expect(await shelf.list(parts.id)).toEqual([]);
  });
});

describe('the draft is kept after every action', () => {
  it('with a rising revision, and comes back as the same draft', async () => {
    const { writer, shelf } = await opened('steps-messy.xlsx');
    const revs: number[] = [(await shelf.list(parts.id))[0]?.rev ?? -1];
    expect(revs[0]).toBeGreaterThan(0);
    for (const action of decisions('steps-messy').slice(0, 6)) {
      writer.act(action);
      await writer.hook.settled();
      const info = (await shelf.list(parts.id))[0];
      revs.push(info?.rev ?? -1);
      expect(info?.open).toBe(writer.questions.peek().length);
    }
    for (let i = 1; i < revs.length; i++) expect(revs[i], `after action ${i}`).toBeGreaterThan(revs[i - 1] ?? 0);
    expect(writer.hook.state().rev).toBe(revs[revs.length - 1]);
    // What is on the shelf is the draft as it is now.
    const now = writer.hook.draft();
    if (!now) throw new Error('no draft');
    expect(draftText((await shelf.read(now.id)) as never)).toBe(draftText(now));
  });

  it('a second page on the same draft is told, and writes nothing over the first', async () => {
    const shelf = draftShelf(memoryKv());
    const tab = memory();
    const first = await opened('steps-messy.xlsx', { shelf, tab });
    const id = first.writer.hook.draft()?.id ?? '';
    // A second page: it finds the draft this tab had open, and opens it at the same revision.
    const second = rig({ shelf, tab });
    await second.writer.setRoute(true);
    expect(second.writer.screen.peek()).toBe('review');
    expect(second.writer.hook.draft()?.id).toBe(id);
    const [a, b] = decisions('steps-messy');
    if (!a || !b) throw new Error('no decisions');
    first.writer.act(a);
    await first.writer.hook.settled();
    second.writer.act(b);
    await second.writer.hook.settled();
    expect(second.writer.savedLine.peek()).toEqual({ state: 'newer' });
    // The first page's work is what is on the shelf; the second page still holds its own.
    expect(draftText((await shelf.read(id)) as never)).toBe(draftText(first.writer.hook.draft() as never));
    // "Keep mine as a copy": a draft of its own, and both are listed.
    second.writer.keepCopy();
    await second.writer.hook.settled();
    expect((await shelf.list(parts.id)).length).toBe(2);
    expect(second.writer.savedLine.peek().state).toBe('saved');
  });

  it('a browser that refuses keeps the draft in memory and says so', async () => {
    const refusing = { ...memoryKv(), put: () => Promise.reject(new Error('refused')) };
    const { writer } = await opened('steps-clean.csv', { shelf: draftShelf(refusing) });
    expect(writer.savedLine.peek()).toMatchObject({ state: 'saved', kept: 'memory' });
    expect(writer.keptIn()).toBe('memory');
    expect(writer.hook.state().kept).toBe('memory');
  });

  it('a reload comes back to the same card with the decisions made', async () => {
    const shelf = draftShelf(memoryKv());
    const tab = memory();
    const first = await opened('steps-messy.xlsx', { shelf, tab });
    for (const action of decisions('steps-messy').slice(0, 2)) first.writer.act(action);
    first.writer.go(3);
    await first.writer.hook.settled();
    const again = rig({ shelf, tab });
    await again.writer.setRoute(true);
    expect(again.writer.screen.peek()).toBe('review');
    expect(again.writer.card.peek()).toBe(3);
    expect(draftText(again.writer.hook.draft() as never)).toBe(draftText(first.writer.hook.draft() as never));
  });
});

describe('undo', () => {
  it('is the draft before, and says what it took back', async () => {
    const { writer } = await opened('steps-messy.xlsx');
    const before = writer.draft.peek();
    const open = writer.questions.peek().length;
    expect(writer.undoLabel.peek()).toBeNull();
    expect(writer.undo()).toBe(false);
    const [first] = decisions('steps-messy');
    if (!first) throw new Error('no decisions');
    const said = writer.act(first);
    expect(writer.draft.peek()).not.toBe(before);
    expect(writer.undoLabel.peek()).toBe(said);
    expect(writer.undo()).toBe(true);
    expect(writer.draft.peek()).toBe(before);
    expect(writer.questions.peek().length).toBe(open);
    expect(writer.undoLabel.peek()).toBeNull();
    expect(writer.hook.said().at(-1)).toMatch(/^Undone: /);
    // An action that changes nothing is not something to undo.
    expect(writer.act({ type: 'yes', row: 'no such row' })).toBe('Nothing was changed.');
    expect(writer.undoLabel.peek()).toBeNull();
  });
});

describe('"Next thing that needs you"', () => {
  it('visits the open items in the order of the review, and starts again after the last', async () => {
    const { writer } = await opened('steps-messy.xlsx');
    const draft = writer.draft.peek();
    if (!draft) throw new Error('no draft');
    const open = writer.questions.peek();
    expect(open.length).toBeGreaterThan(3);
    // The order: what arrives fitted, then step by step, then the whole guide.
    const cards = open.map((question) => cardOfQuestion(draft, question));
    expect(cards).toEqual([...cards].sort((a, b) => a - b));
    const visited: string[] = [];
    for (let n = 0; n < open.length + 2; n++) {
      const target = writer.needs();
      const at = n % open.length;
      const question = open[at];
      if (!target || !question) throw new Error('nothing to go to');
      expect(target, `press ${n + 1}`).toEqual(targetOf(draft, open, question));
      expect(writer.card.peek()).toBe(target.card);
      expect(writer.hook.said().at(-1)).toBe(question.message);
      visited.push(target.focusId);
    }
    // After the last it started again at the first.
    expect(visited[open.length]).toBe(visited[0]);
    // The keyboard goes to the item's heading: a row's title, a card question's title, or (for a confirmation) the card's.
    for (const id of visited) expect(id).toMatch(/^(row-\d+-title|ask-\d+-title|card-title)$/);
  });

  it('after an answer it goes to the item that took its place, and says so when nothing is left', async () => {
    const { writer } = await opened('steps-messy.xlsx');
    const first = writer.needs();
    const answered = writer.questions.peek()[0];
    const second = writer.questions.peek()[1];
    if (!first || !answered || !second) throw new Error('nothing open');
    const answer = answered.answers.find((each) => each.action !== undefined);
    // (The first open item of this fixture is a row with no match: leave it out.)
    writer.act(answer?.action ?? { type: 'out', row: answered.row ?? '' }, { question: answered, answer: answer?.id ?? 'out' });
    const next = writer.needs();
    const draft = writer.draft.peek();
    if (!draft || !next) throw new Error('nothing open');
    expect(next).toEqual(targetOf(draft, writer.questions.peek(), writer.questions.peek()[0] ?? second));
    // The item that was answered keeps its buttons on the card it was answered on.
    expect(writer.settled.peek().map((each) => each.pressed)).toEqual([answer?.id ?? 'out']);
    writer.next();
    expect(writer.settled.peek()).toEqual([]);
    const done = await opened('steps-clean.csv');
    for (const action of decisions('steps-clean.csv')) done.writer.act(action);
    expect(done.writer.questions.peek()).toEqual([]);
    expect(done.writer.needs()).toBeNull();
    expect(done.writer.hook.said().at(-1)).toBe('Nothing needs you. The guide is ready to save.');
  });

  it('a card lists its rows, its own questions and its confirmation apart', async () => {
    const { writer } = await opened('bom-clean.xlsx');
    const draft = writer.draft.peek();
    if (!draft) throw new Error('no draft');
    const open = writer.questions.peek();
    const step = draft.steps[0];
    if (!step) throw new Error('the parts list gave no step');
    const items = itemsOfCard(draft, open, 1);
    expect(items.rows.map((row) => row.key)).toEqual(step.rows);
    expect(items.confirm?.code).toBe('STEP_SUGGESTED');
    expect(items.own.map((question) => question.code)).toContain('STEP_NO_INSTRUCTION');
    expect(items.own.some((question) => question.code === 'STEP_SUGGESTED')).toBe(false);
    if (items.confirm) expect(targetOf(draft, open, items.confirm)).toEqual({ card: 1, focusId: 'card-title' });
  });
});

describe('preview', () => {
  it('runs the player on the draft, at the step on the card, and leaving it gives the published guide back', async () => {
    const { writer, calls, state } = await opened('steps-clean.csv');
    for (const action of decisions('steps-clean.csv')) writer.act(action);
    expect(writer.previewAnswer()).toBeNull();
    writer.go(5);
    calls.length = 0;
    expect(await writer.preview()).toBe(true);
    expect(writer.screen.peek()).toBe('preview');
    const answer = writer.previewAnswer();
    expect(answer?.state).toBe('ok');
    expect(answer?.state === 'ok' && answer.draft).toEqual({ id: writer.hook.draft()?.id, leftOut: 0 });
    // The guide was loaded again (the preview), then the player started at the step that was on the card.
    expect(calls.filter((call) => call === 'reload' || call.startsWith('start'))).toEqual(['reload', 'start 4']);
    expect(state.peek().mode).toBe('build');
    // The published guide is not offered as a starting point while a preview stands in for it.
    expect(writer.hasPublished()).toBe(false);

    calls.length = 0;
    await writer.endPreview();
    expect(writer.previewAnswer()).toBeNull();
    expect(writer.screen.peek()).toBe('review');
    expect(writer.card.peek()).toBe(5);
    expect(calls.filter((call) => call === 'reload' || call === 'leave' || call === 'explode 1')).toEqual(['leave', 'reload', 'explode 1']);
    expect(writer.hasPublished()).toBe(true);
  });

  it('ends by itself when the player leaves the steps', async () => {
    const { writer, state } = await opened('steps-clean.csv');
    for (const action of decisions('steps-clean.csv')) writer.act(action);
    expect(await writer.preview()).toBe(true);
    state.value = { mode: 'look', showing: 0 };
    await new Promise((done) => setTimeout(done, 0));
    expect(writer.screen.peek()).toBe('review');
    expect(writer.previewAnswer()).toBeNull();
  });

  it('a draft with nothing to show yet does not open, and says why', async () => {
    const { writer, calls } = await opened('bom-clean.xlsx');
    calls.length = 0;
    expect(await writer.preview()).toBe(false);
    expect(writer.screen.peek()).toBe('review');
    expect(writer.previewAnswer()).toBeNull();
    expect(writer.previewProblems.peek()).toEqual(['No step can be shown yet: every step still has rows that need you.']);
    expect(calls).not.toContain('reload');
  });

  it('a build that fails the viewer\'s check does not open, and the sentences use the author\'s own names', async () => {
    // A draft file that names a part the model does not have: the tool's own fault, which the page must say, not hide.
    const { writer, calls } = await opened('steps-clean.csv');
    for (const action of decisions('steps-clean.csv')) writer.act(action);
    const good = writer.hook.draft();
    if (!good) throw new Error('no draft');
    const broken = JSON.parse(draftText(good)) as { rows: { name: string; bindingKey: string; use: { as: string; pieces?: unknown[] } | null }[] };
    const row = broken.rows.find((each) => each.name === 'Heatsink');
    if (!row?.use?.pieces) throw new Error('the heatsink row is not there');
    row.use.pieces = ['standin-4u#0/no-such-part#0'];
    expect(await writer.openFile(broken, 'replace')).toBe(true);
    calls.length = 0;
    expect(await writer.preview()).toBe(false);
    const sentences = writer.previewProblems.peek();
    expect(sentences.length).toBeGreaterThan(0);
    expect(sentences.join(' ')).toContain('"Heatsink"');
    expect(sentences.join(' ')).not.toContain(`"${row.bindingKey}"`);
    expect(calls).not.toContain('reload');
    expect(writer.screen.peek()).toBe('review');
  });
});

describe('files', () => {
  it('a saved draft file opens again as the same draft, and a finished guide opens with every row done', async () => {
    const { writer, saved } = await opened('steps-messy.xlsx');
    for (const action of decisions('steps-messy').slice(0, 3)) writer.act(action);
    expect(writer.saveDraft()).toBe(true);
    const file = saved.at(-1);
    expect(file?.name).toBe('standin-4u.draft.json');
    const other = rig();
    await other.writer.setRoute(true);
    expect(await other.writer.openFile(JSON.parse(file?.text ?? 'null'))).toBe(true);
    expect(other.writer.screen.peek()).toBe('review');
    const mine = writer.hook.draft();
    const theirs = other.writer.hook.draft();
    expect(theirs && mine && draftText({ ...theirs, rev: mine.rev, savedAt: mine.savedAt })).toBe(mine && draftText(mine));

    const guide = rig();
    await guide.writer.setRoute(true);
    expect(await guide.writer.openFile(handwritten())).toBe(true);
    expect(guide.writer.questions.peek()).toEqual([]);
    expect(guide.writer.hook.said().at(-1)).toBe('This is a finished guide. It opens here with every row done, so you can change it.');
    expect(await guide.writer.openFile({ not: 'a draft' })).toBe(false);
    expect(guide.writer.startNote.peek()?.under).toBe('open');
  });

  it('"Read the file again" asks for the file, carries the decisions over, and is one step for Undo', async () => {
    const { writer } = await opened('steps-messy.xlsx');
    const made = decisions('steps-messy').slice(0, 5);
    for (const action of made) writer.act(action);
    const before = writer.draft.peek();
    const open = writer.questions.peek().length;
    writer.go(4);
    writer.readAgain();
    expect(writer.screen.peek()).toBe('found');
    expect(writer.found.peek()).toBeNull();
    expect(writer.again.peek()).toBe(true);
    expect(await writer.takeFile(bytesOf(resolve(fixturesDir, 'steps-messy.xlsx')), 'steps-messy.xlsx')).toBe(true);
    expect(writer.continueFound()).toBe(true);
    expect(writer.screen.peek()).toBe('review');
    expect(writer.card.peek()).toBe(4);
    const rows = before?.rows.length ?? 0;
    expect(writer.hook.said().at(-1)).toBe(`${rows} decisions kept. 0 rows changed and need you again. 0 rows are no longer in the file.`);
    expect(writer.questions.peek().length).toBe(open);
    for (const action of made) if ('row' in action) expect(writer.draft.peek()?.rows.find((row) => row.key === action.row)?.by, action.row).toBe('author');
    // Going back from the screen without a file changes nothing.
    writer.readAgain();
    writer.backFromFound();
    expect(writer.screen.peek()).toBe('review');
    expect(writer.undoLabel.peek()).toBe('Read the file again');
    expect(writer.undo()).toBe(true);
    expect(writer.draft.peek()).toBe(before);
  });

  it('"Start from the steps this model already has" loses nothing', async () => {
    const { writer, saved } = rig();
    await writer.setRoute(true);
    expect(writer.hasPublished()).toBe(true);
    expect(writer.fromPublished()).toBe(true);
    expect(writer.readiness.peek().ready).toBe(true);
    expect(writer.saveGuide(false)).toBe(true);
    expect(JSON.parse(saved[0]?.text ?? 'null')).toEqual(handwritten());
    // A model with no instructions has nothing to start from.
    const none = rig({ published: false });
    await none.writer.setRoute(true);
    expect(none.writer.hasPublished()).toBe(false);
    expect(none.writer.fromPublished()).toBe(false);
  });

  it('leaving the mode puts the model back as it was and keeps the draft', async () => {
    const { writer, calls, shelf } = await opened('steps-messy.xlsx');
    writer.blowApart();
    expect(calls).toContain('explode 1');
    calls.length = 0;
    await writer.setRoute(false);
    expect(writer.screen.peek()).toBe('off');
    expect(calls).toContain('explode 0');
    expect((await shelf.list(parts.id)).length).toBe(1);
  });
});

// (Fifth round.) A torque question that is answered is said back as what the step now holds, in the words the guide's own
// player prints (the value, its unit, the same torque in the second unit, its note), and each answer keeps its own line.
describe('the answer to a torque question is said back as what the step now holds', () => {
  it('each answer keeps its line; the second says how many torques the step has; "No torque from this sentence" says there is none', async () => {
    const { writer } = rig();
    await writer.setRoute(true);
    // (Sixth round, N4: a refused sentence that holds no tightening verb, "The thread strips at 1.2 Nm.", is no longer asked about by
    // itself beside the torque of its step, so the first sentence here is now one that is: it holds a tightening verb, and words behind
    // its value that the reader does not know. The step still has one question to type and one reading to keep.)
    expect(await writer.takeText(['1. Close the lid. Tighten the nuts to 1.2 Nm for now. Tighten the screws to 0.8 Nm.', '2. Fit the fan wall. Tighten to 6 in-lb. No more.'].join('\n'))).toBe(true);
    expect(writer.continueFound()).toBe(true);
    await writer.hook.settled();
    const asked = () => writer.questions.peek().filter((question) => question.code === 'STEP_TORQUE' || question.code === 'STEP_TORQUE_CHECK');
    expect(asked().map((question) => question.code)).toEqual(['STEP_TORQUE', 'STEP_TORQUE_CHECK', 'STEP_TORQUE_CHECK']);
    const [unread, keep, other] = asked();
    const first = writer.draft.peek()?.steps[0];
    if (!unread || !keep || !other || !first) throw new Error('the three torque questions are not there');
    // The button that keeps a reading names it as the guide will print it, and says so under itself.
    // (After the sixth round's check, c: the answer that writes no torque has kind A's name. It was 'Remove the torque'.)
    expect(keep.answers.map((answer) => answer.label)).toEqual(['Keep 0.8 N·m (7.1 lbf·in)', 'Use this value instead', 'No torque from this sentence']);
    expect(keep.answers[0]?.tells).toBe('The guide will show: Tighten to 0.8 N·m (7.1 lbf·in).');
    expect(other.answers[0]?.label).toBe('Keep 6 lbf·in (0.68 N·m)');
    // (Sixth round, screens: the question in short lines; it was 'Your text says "...". The tool read: ...'.)
    expect(other.message).toBe('Your text: "Tighten to 6 in-lb". Read as: Tighten to 6 lbf·in (0.68 N·m). The step also says: "No more". Does that change the torque?');
    // The torque that could not be read: its last answer is called by what it does, and says what the guide will then show.
    expect(unread.answers.map((answer) => [answer.label, answer.tells ?? null])).toEqual([['Use this', null], ['No torque from this sentence', 'The guide will show no torque from it.']]);
    // A value typed with a note for the sentence that could not be read.
    const typed = writer.act({ type: 'torque', step: first.id, index: 0, value: { value: 0.5, unit: 'Nm', row: null, note: 'max' }, ...(unread.about !== undefined ? { about: unread.about } : {}) }, { question: unread, answer: 'value' });
    expect(typed).toBe('Step 1: the torque is now 0.5 N·m (4.4 lbf·in) max.');
    expect(writer.undoLabel.peek()).toBe(typed);
    // The reading that is kept: the step now has two torques, and the page says so. (Where the reading names a row, the player says what it is for.)
    // (The question as it stands now, as the card draws it again after every answer: its answer adds the torque after the one that was typed.)
    const keepNow = asked().find((question) => question.about === keep.about);
    const kept = keepNow?.answers[0]?.action;
    if (!keepNow || kept?.type !== 'torque' || !kept.value) throw new Error('the first answer does not keep the reading');
    expect(kept.index).toBe(1);
    const on = kept.value.row === null ? '' : (writer.draft.peek()?.rows.find((row) => row.key === kept.value?.row)?.name ?? '');
    const second = writer.act(kept, { question: keepNow, answer: 'keep' });
    expect(second).toBe(`Step 1 now has 2 torques: 0.5 N·m (4.4 lbf·in) max and 0.8 N·m (7.1 lbf·in)${on === '' ? '' : ` for the ${on}`}.`);
    expect(writer.draft.peek()?.steps[0]?.torque.map((torque) => [torque.value, torque.unit, torque.note ?? null])).toEqual([[0.5, 'Nm', 'max'], [0.8, 'Nm', null]]);
    // One line for each answer, in the order they were given.
    expect(writer.settled.peek().filter((each) => each.said !== undefined).map((each) => each.said)).toEqual([typed, second]);
    // Each line also has its past form, for when a newer answer stands under it: what that one answer added.
    expect(writer.settled.peek().filter((each) => each.said !== undefined).map((each) => each.was)).toEqual(['Step 1: 0.5 N·m (4.4 lbf·in) max was added.', `Step 1: 0.8 N·m (7.1 lbf·in)${on === '' ? '' : ` for the ${on}`} was added.`]);
    // "No torque from this sentence": the step holds none, and that is what is said (not only "Noted.").
    const removed = other.answers[2]?.action;
    if (!removed) throw new Error('no "No torque from this sentence"');
    expect(writer.act(removed, { question: other, answer: 'remove' })).toBe('Step 2 now has no torque.');
    expect(writer.draft.peek()?.steps[1]?.torque).toEqual([]);
    expect(asked()).toEqual([]);
    expect(writer.settled.peek().filter((each) => each.said !== undefined).length).toBe(3);
    expect(writer.settled.peek().at(-1)?.was).toBe('Step 2: no torque was added.');
  });
});
