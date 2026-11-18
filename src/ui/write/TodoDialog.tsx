/**
 * "To do": one list of what still needs the author, then what is worth a look and holds nothing
 * up (rows matched by name among it). Enter goes to the item and puts the keyboard on its heading.
 *
 * What repeats from step to step (36 steps of a parts list with no instruction yet) is one line,
 * as in "Finish": it says how many there are and names the first, and Enter goes to that one.
 */
import { useState } from 'preact/hooks';
import { PLAIN_FACTS, type Writer } from '../../author/controller';
import { groupedLines, worthChecking } from '../../author/questions';
import { words } from '../../author/words';
import { closeDialog, DialogFrame } from '../Dialogs';
import { Btn, focusOn, PickList, type PickRow } from './bits';

function Todo({ writer }: { writer: Writer }) {
  const draft = writer.draft.value;
  const model = writer.model.value;
  const questions = writer.questions.value;
  const [active, setActive] = useState(0);
  if (!draft || !model) return null;
  const all = worthChecking(draft, model.parts, model.kinds);
  // A plain fact about the file (rows that give no torque by a dash) is not something to check: it is listed last, under its own heading.
  const worth = all.filter((each) => !PLAIN_FACTS.includes(each.code));
  const facts = all.filter((each) => PLAIN_FACTS.includes(each.code));
  const byName = worth.filter((each) => each.code === 'MATCHED_BY_NAME').length;
  const where = (step?: string, row?: string): string => {
    if (row !== undefined && draft.fitted.includes(row)) return 'Arrives fitted';
    const at = step !== undefined ? draft.steps.findIndex((each) => each.id === step) : row !== undefined ? draft.steps.findIndex((each) => each.rows.includes(row)) : -1;
    return at >= 0 ? `Step ${at + 1}` : 'The whole guide';
  };
  // (Each line of what needs the author starts with what it is about: the same lines "Finish" shows, drawn together in the same way.)
  const lines = groupedLines(draft, questions);
  const rows: PickRow[] = [
    ...lines.map((line, index) => ({
      key: 'items' in line ? `g-${line.code}` : `q${line.index}`,
      title: line.text,
      ...('items' in line && line.items[0] ? { note: `The first: ${line.items[0].text}. Enter goes there; "Finish" lists them all.` } : {}),
      // (Lines that stand for many steps make the list shorter than the count: the heading then says both.)
      ...(index === 0 ? { heading: lines.length === questions.length ? `Needs you (${questions.length})` : `Needs you: ${questions.length} things, in ${lines.length} lines` } : {}),
    })),
    ...worth.map((each, index) => ({ key: `w${index}`, title: each.message, note: where(each.step, each.row), ...(index === 0 ? { heading: `Worth checking (${worth.length})${byName > 0 ? `, of which matched by name (${byName})` : ''}` } : {}) })),
    ...facts.map((each, index) => ({ key: `f${index}`, title: each.message, note: 'The whole guide', ...(index === 0 ? { heading: `${words.heading.facts} (${facts.length})` } : {}) })),
  ];
  const at = Math.min(Math.max(0, rows.length - 1), active);
  const go = (index: number) => {
    const line = lines[index];
    // (A line that stands for many steps goes to the first of them.)
    const question = line ? ('items' in line ? line.items[0]?.question : line.question) : undefined;
    closeDialog();
    if (question) {
      // (As "Next thing that needs you" does: the keyboard on the item's heading, its question and answers in view.)
      const target = writer.goToQuestion(question);
      if (target) focusOn(target.focusId, 'card-title', true);
      return;
    }
    const each = worth[index - lines.length];
    if (!each) {
      // A plain fact: the last card lists it, and the keyboard goes to that list, so that the line is seen.
      if (!facts[index - lines.length - worth.length]) return;
      writer.go((writer.draft.peek()?.steps.length ?? 0) + 1);
      focusOn('guide-facts', 'card-title');
      return;
    }
    const target = each.row !== undefined ? writer.goToRow(each.row) : each.step !== undefined ? writer.goToStep(each.step) : null;
    if (target) focusOn(target.focusId, 'card-title');
    else {
      writer.go((writer.draft.peek()?.steps.length ?? 0) + 1);
      focusOn('card-title');
    }
  };
  return (
    <div class="w-dialog">
      {questions.length === 0 && <p id="todo-none">Nothing needs you.{writer.readiness.value.ready ? ' The guide is ready to save.' : ''}</p>}
      <PickList id="write-todo-list" label="What needs you, and what is worth checking" rows={rows} active={at} onActive={setActive} onEnter={go} firstFocus />
      <Btn id="todo-go" primary why={rows.length === 0 ? 'Nothing is listed.' : null} onPress={() => go(at)}>
        Go there
      </Btn>
    </div>
  );
}

export function TodoDialog({ writer }: { writer: Writer }) {
  return (
    <DialogFrame name="write-todo" title="To do">
      <Todo writer={writer} />
    </DialogFrame>
  );
}
