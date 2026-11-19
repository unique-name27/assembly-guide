/**
 * "Finish": when anything is open, what it is (each a button that goes there) and the save
 * button in place, unavailable, with its reason. When nothing is open: what the guide holds, the
 * tick box for the original wording (off at first), "Save the finished guide" and "Save the
 * draft as a file". Nothing here publishes anything.
 */
import { useState } from 'preact/hooks';
import type { Writer } from '../../author/controller';
import { fileNameFor } from '../../author/draftFile';
import { groupedLines, type OpenLine } from '../../author/questions';
import { closeDialog, DialogFrame } from '../Dialogs';
import { Btn, focusOn } from './bits';
import { needWords } from './StartScreen';

const many = (n: number, one: string, several: string): string => `${n} ${n === 1 ? one : several}`;

function Finish({ writer }: { writer: Writer }) {
  const draft = writer.draft.value;
  const model = writer.model.value;
  const view = writer.view();
  const questions = writer.questions.value;
  const ready = writer.readiness.value;
  const [wording, setWording] = useState(false);
  if (!draft || !model || !view) return null;
  const today = writer.today();
  const inSteps = new Set<number>();
  draft.steps.forEach((step) => step.rows.forEach((key) => { const row = view.rows.get(key); if (row) view.partsOf(row).forEach((part) => inSteps.add(part)); }));
  const done = draft.rows.filter((row) => row.use !== null && row.use.as !== 'out');
  const byNumber = done.filter((row) => row.use?.as === 'parts' && (row.use.how === 'pn' || row.use.how === 'pn-name')).length;
  const byName = done.filter((row) => row.use?.as === 'parts' && row.use.how === 'name').length;
  const byYou = done.length - byNumber - byName;
  const usedCallouts = new Set(draft.steps.flatMap((step) => step.before));
  const warnings = [...usedCallouts].filter((key) => draft.callouts[key]?.level === 'warning').length;
  const guideName = fileNameFor('guide', model.parts.id, today);
  const draftName = fileNameFor('draft', model.parts.id, today);
  const go = (index: number) => {
    const question = questions[index];
    if (!question) return;
    closeDialog();
    // (As "Next thing that needs you" does: the keyboard on the item's heading, its question and answers in view.)
    const target = writer.goToQuestion(question);
    if (target) focusOn(target.focusId, 'card-title', true);
  };
  // What is open, each line starting with what it is about; what repeats from step to step is drawn together.
  const lines = groupedLines(draft, questions);
  const shown = lines.slice(0, 40);
  const goButton = (line: OpenLine, first: boolean) => (
    <button type="button" class="pick-row" id={`finish-go-${line.index + 1}`} data-first-focus={first ? true : undefined} onClick={() => go(line.index)}>
      <span class="pick-words">
        <span class="pick-title">{line.text}</span>
      </span>
    </button>
  );
  return (
    <div class="w-dialog">
      {ready.ready ? (
        <>
          <p id="finish-summary">
            {many(draft.steps.length, 'step', 'steps')}. {many(inSteps.size, 'part is', 'parts are')} fitted by the steps, {model.parts.parts.length - inSteps.size} arrive fitted. {many(Object.keys(draft.tools).length, 'tool', 'tools')}. {many(warnings, 'warning', 'warnings')}. Matched by number: {many(byNumber, 'row', 'rows')}. Matched by name: {many(byName, 'row', 'rows')}. Chosen by you: {many(byYou, 'row', 'rows')}.
          </p>
          <label class="check-row">
            <input type="checkbox" id="finish-wording" checked={wording} onChange={(event) => setWording(event.currentTarget.checked)} />
            <span>Keep the original wording of my file inside the guide file</span>
          </label>
        </>
      ) : (
        <>
          <p id="finish-summary">Not ready yet. {questions.length > 0 ? `${needWords(questions.length).replace(/^./, (first) => first.toUpperCase())}.` : 'Something went wrong inside this tool: the head of the panel says what.'}</p>
          <ol class="w-notes" id="finish-open">
            {shown.map((line, at) =>
              'items' in line ? (
                // Many steps with the same thing open are one line; opened, each of them is a button that goes there.
                <li key={line.code}>
                  <details class="w-details w-group-line" id={`finish-group-${line.code.toLowerCase().replace(/_/g, '-')}`}>
                    <summary data-first-focus={at === 0 ? true : undefined}>{line.text}</summary>
                    <ol class="w-notes">{line.items.map((item) => <li key={item.index}>{goButton(item, false)}</li>)}</ol>
                  </details>
                </li>
              ) : (
                <li key={line.index}>{goButton(line, at === 0)}</li>
              ),
            )}
          </ol>
          {lines.length > shown.length && <p class="w-soft">And {lines.slice(shown.length).reduce((sum, line) => sum + ('items' in line ? line.items.length : 1), 0)} more: "To do" lists them all.</p>}
        </>
      )}
      {/* Ready: the one thing left to do has the keyboard as the dialog opens (not ready: the first line of what is open has it). */}
      <Btn id="finish-save-guide" primary={ready.ready} first={ready.ready} why={ready.ready ? null : questions.length > 0 ? `${needWords(questions.length).replace(/^./, (first) => first.toUpperCase())} first.` : 'The guide cannot be saved yet.'} tells={`Saves ${guideName} to your computer.`} onPress={() => writer.saveGuide(wording)}>
        Save the finished guide
      </Btn>
      <Btn id="finish-save-draft" tells={`Saves ${draftName}. It holds the wording of your instructions. Treat it like the original.`} onPress={() => writer.saveDraft()}>
        Save the draft as a file
      </Btn>
      <p class="w-soft" id="finish-note">
        This file is the guide. Nothing has been published. Whoever looks after the site puts it in this model's folder.
      </p>
    </div>
  );
}

export function FinishDialog({ writer }: { writer: Writer }) {
  return (
    <DialogFrame name="write-finish" title="Finish">
      <Finish writer={writer} />
    </DialogFrame>
  );
}
