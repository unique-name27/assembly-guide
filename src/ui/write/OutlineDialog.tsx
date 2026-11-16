/**
 * "Steps": every card of the draft in one list (one Tab stop): what arrives fitted, each step
 * with its state in words, the whole guide, and the rows that were left out. Under it: Go there,
 * Move earlier, Move later, and "Move to position" with its own button. Alt with an arrow moves
 * the step that has the highlight.
 */
import { useState } from 'preact/hooks';
import { itemsOfCard, type Writer } from '../../author/controller';
import { stepName } from '../../author/questions';
import { words } from '../../author/words';
import { closeDialog, DialogFrame } from '../Dialogs';
import { Btn, Choice, focusOn, PickList } from './bits';

function Outline({ writer }: { writer: Writer }) {
  const draft = writer.draft.value;
  const questions = writer.questions.value;
  const [active, setActive] = useState(writer.card.peek());
  const [position, setPosition] = useState('');
  if (!draft) return null;
  const count = draft.steps.length;
  const left = draft.rows.filter((row) => row.use?.as === 'out').length;
  const stateOf = (card: number): string => {
    const items = itemsOfCard(draft, questions, card);
    const open = items.ofRow.size + items.own.length;
    // A step the tool suggested or read says so for as long as it is not confirmed, also while things in it are open: how many stands after it.
    const from = items.confirm ? (items.confirm.code === 'STEP_SUGGESTED' ? 'Suggested, not confirmed' : 'Read from your text, not confirmed') : null;
    // (How many are open is written as on the step's own card: "Needs you: 2".)
    return open > 0 ? `${from ? `${from}. ` : ''}${words.card.needs(open)}` : (from ?? 'Done');
  };
  const rows = [
    { key: 'fitted', title: 'Before step 1: arrives fitted', note: `${draft.fitted.length} ${draft.fitted.length === 1 ? 'row' : 'rows'}. ${stateOf(0)}` },
    ...draft.steps.map((step, index) => ({ key: step.id, title: `${index + 1}. ${stepName(draft, index, true)}`, note: `${step.rows.length} ${step.rows.length === 1 ? 'part' : 'parts'}. ${stateOf(index + 1)}`, ...(step.section && step.section !== draft.steps[index - 1]?.section ? { heading: step.section } : {}) })),
    { key: 'whole', title: 'The whole guide', note: `${stateOf(count + 1)}${left > 0 ? `. Left out (${left})` : ''}` },
  ];
  const at = Math.min(rows.length - 1, Math.max(0, active));
  const step = at >= 1 && at <= count ? draft.steps[at - 1] : undefined;
  const notStep = step ? null : 'Put the highlight on a step first.';
  const positions = draft.steps.map((_, index) => ({ value: String(index + 1), label: `Position ${index + 1}` })).filter((each) => each.value !== String(at));
  const to = position !== '' && positions.some((each) => each.value === position) ? position : (positions[0]?.value ?? '');
  const go = (index: number) => {
    closeDialog();
    writer.go(index);
    focusOn('card-title');
  };
  /** Moves the step with the highlight; the highlight follows it and the keyboard stays where it is. */
  const move = (action: Parameters<Writer['act']>[0], focus: string | null) => {
    if (!step) return;
    writer.act(action);
    const now = writer.draft.peek()?.steps.findIndex((each) => each.id === step.id) ?? -1;
    if (now >= 0) {
      setActive(now + 1);
      if (writer.card.peek() >= 1 && writer.card.peek() <= count) writer.go(now + 1, false);
      focusOn(focus ?? `write-outline-list-row-${now + 2}`);
    }
  };
  return (
    <div class="w-dialog">
      <PickList
        id="write-outline-list"
        label="Cards of the draft"
        rows={rows}
        active={at}
        onActive={setActive}
        onEnter={go}
        firstFocus
        onKey={(event) => {
          // Alt with an arrow moves the step; without Alt the arrow moves the highlight.
          if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
          event.preventDefault();
          if (event.repeat || !step) return;
          move({ type: 'move-step', step: step.id, by: event.key === 'ArrowUp' ? -1 : 1 }, null);
        }}
      />
      <div class="w-more">
        <Btn id="outline-go" primary onPress={() => go(at)}>
          Go there
        </Btn>
        <Btn id="outline-earlier" why={notStep ?? (at <= 1 ? 'This is the first step.' : null)} onPress={() => step && move({ type: 'move-step', step: step.id, by: -1 }, 'outline-earlier')}>
          Move earlier
        </Btn>
        <Btn id="outline-later" why={notStep ?? (at >= count ? 'This is the last step.' : null)} onPress={() => step && move({ type: 'move-step', step: step.id, by: 1 }, 'outline-later')}>
          Move later
        </Btn>
        <Choice id="outline-position" label="Move to position" value={to} options={positions} onChange={setPosition} />
        <Btn id="outline-move" why={notStep ?? (to === '' ? 'There is no other position.' : null)} onPress={() => step && move({ type: 'step-to', step: step.id, position: Number(to) }, 'outline-move')}>
          Move
        </Btn>
      </div>
    </div>
  );
}

export function OutlineDialog({ writer }: { writer: Writer }) {
  return (
    <DialogFrame name="write-outline" title="Steps">
      <Outline writer={writer} />
    </DialogFrame>
  );
}
