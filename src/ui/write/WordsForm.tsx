/**
 * "Edit the words": the step's words as a labelled form, in place of the read-only list. Nothing
 * changes until "Done editing", which applies the whole form as one change; "Cancel" drops it.
 */
import { useLayoutEffect, useState } from 'preact/hooks';
import type { Writer } from '../../author/controller';
import { sameWords, type DraftFile } from '../../author/draft';
import type { DraftAction } from '../../author/reduce';
import { torquesShown, words } from '../../author/words';
import type { Callout } from '../../schema/guide';
import { Btn, Choice, Field, focusOn, setFallback } from './bits';
import { torqueAnswer, UNIT_CHOICES } from './torqueAnswer';

const LEVELS: { value: Callout['level']; label: string }[] = [
  { value: 'warning', label: 'Warning' },
  { value: 'caution', label: 'Caution' },
  { value: 'note', label: 'Note' },
];

interface TorqueEntry {
  value: string;
  unit: string;
  row: string;
  note: string;
}
interface CalloutEntry {
  key: string | null;
  level: Callout['level'];
  text: string;
}

export function WordsForm({ writer, stepId, back }: { writer: Writer; stepId: string; back: string }) {
  const draft = writer.draft.value;
  const step = draft?.steps.find((each) => each.id === stepId);
  const [title, setTitle] = useState(step?.title ?? '');
  const [text, setText] = useState(step?.text ?? '');
  const [way, setWay] = useState(step?.way ?? '');
  const [section, setSection] = useState(step?.section ?? '');
  const [tools, setTools] = useState<string[]>(() => (step?.tools ?? []).map((key) => draft?.tools[key]?.name ?? ''));
  const [torques, setTorques] = useState<TorqueEntry[]>(() => (step?.torque ?? []).map((torque) => ({ value: String(torque.value), unit: torque.unit, row: torque.row ?? '', note: torque.note ?? '' })));
  const [callouts, setCallouts] = useState<CalloutEntry[]>(() => (step?.before ?? []).map((key) => ({ key, level: draft?.callouts[key]?.level ?? 'note', text: draft?.callouts[key]?.text ?? '' })));
  const [checks, setChecks] = useState<string[]>(() => [...(step?.checks ?? [])]);
  useLayoutEffect(() => {
    focusOn('words-title');
  }, []);
  if (!draft || !step) return null;
  const number = draft.steps.indexOf(step) + 1;
  const rowChoices = [{ value: '', label: 'The whole step' }, ...step.rows.map((key) => ({ value: key, label: draft.rows.find((row) => row.key === key)?.name || 'A row with no name' }))];
  const close = () => {
    writer.closeSub();
    focusOn(back, 'card-title');
  };
  // The torques as they are typed now: a line with no value is left out; a line with a value needs a plain number and a unit the
  // author chose (a new line starts on "Choose the unit"), and until then "Done editing" has nothing to do. Nothing is dropped in silence.
  const lines = torques.map((entry) => ({ entry, empty: entry.value.trim() === '', answer: torqueAnswer(entry.value, entry.unit, entry.note) }));
  const badAt = lines.findIndex((line) => !line.empty && line.answer.torque === null);
  const torqueWhy = badAt < 0 ? null : lines[badAt]?.answer.why === words.torqueNoUnit ? words.torqueLineNoUnit(badAt + 1) : words.torqueLineNotPlain(badAt + 1);
  const done = () => {
    const actions: (DraftAction | ((now: DraftFile) => DraftAction | null))[] = [];
    const texts: ['title' | 'text' | 'way' | 'section', string, string][] = [
      ['title', title, step.title],
      ['text', text, step.text ?? ''],
      ['way', way, step.way ?? ''],
      ['section', section, step.section ?? ''],
    ];
    for (const [field, now, was] of texts) if (now.trim() !== was.trim()) actions.push({ type: 'step-words', step: step.id, field, value: now });
    const toolNames = tools.map((name) => name.trim()).filter((name) => name !== '');
    const toolsBefore = step.tools.map((key) => draft.tools[key]?.name ?? '');
    if (toolNames.join('\n') !== toolsBefore.join('\n')) actions.push({ type: 'step-list', step: step.id, list: 'tools', values: toolNames });
    // Torques: each one typed is set in its place; what is left over at the end is taken away.
    if (torqueWhy !== null) return;
    const good = lines.flatMap(({ entry, answer }) => (answer.torque ? [{ ...answer.torque, row: entry.row === '' ? null : entry.row, ...(entry.note.trim() !== '' ? { note: entry.note.trim() } : {}) }] : []));
    const same = good.length === step.torque.length && good.every((entry, index) => { const was = step.torque[index]; return was !== undefined && was.value === entry.value && was.unit === entry.unit && was.row === entry.row && (was.note ?? '') === (entry.note ?? ''); });
    if (!same) {
      good.forEach((entry, index) => actions.push({ type: 'torque', step: step.id, index, value: entry }));
      for (let index = step.torque.length - 1; index >= good.length; index--) actions.push({ type: 'torque', step: step.id, index, value: null });
    }
    // Warnings, cautions and notes: changed words change the one this step shows; new ones are made; then the step lists them.
    const kept = callouts.filter((entry) => entry.text.trim() !== '');
    for (const entry of kept) {
      const was = entry.key !== null ? draft.callouts[entry.key] : undefined;
      if (entry.key !== null && was && (was.level !== entry.level || sameWords(was.text) !== sameWords(entry.text))) actions.push({ type: 'callout', key: entry.key, level: entry.level, text: entry.text });
      else if (entry.key === null) actions.push({ type: 'callout', key: 'new', level: entry.level, text: entry.text });
    }
    const keysIn = (now: DraftFile): string[] => kept.map((entry) => (entry.key !== null ? entry.key : (Object.entries(now.callouts).find(([, callout]) => callout.level === entry.level && sameWords(callout.text) === sameWords(entry.text))?.[0] ?? ''))).filter((key) => key !== '');
    if (kept.length !== step.before.length || kept.some((entry, index) => entry.key !== step.before[index])) actions.push((now) => ({ type: 'step-list', step: step.id, list: 'before', values: keysIn(now) }));
    const checkList = checks.map((check) => check.trim()).filter((check) => check !== '');
    if (checkList.join('\n') !== step.checks.join('\n')) actions.push({ type: 'step-list', step: step.id, list: 'checks', values: checkList });
    setFallback('card-title');
    // (Torques that changed are said back as they now stand, each with its value and its unit.)
    if (actions.length > 0) writer.actMany(actions, `The words of step ${number} were changed.${same ? '' : ` ${words.say.torquesNow(number, torquesShown(good, (key) => draft.rows.find((row) => row.key === key)?.name ?? ''))}`}`);
    else writer.say('Nothing was changed.');
    close();
  };
  const set = <T,>(list: readonly T[], index: number, value: T): T[] => list.map((each, at) => (at === index ? value : each));
  const without = <T,>(list: readonly T[], index: number): T[] => list.filter((_, at) => at !== index);
  return (
    <div
      class="w-sub"
      id="words-form"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
    >
      <h2 id="words-title" tabIndex={-1}>
        Edit the words of step {number}
      </h2>
      <Field id="words-instruction" label="Instruction" value={title} onInput={setTitle} wide />
      <Field id="words-details" label="Details" value={text} onInput={setText} rows={3} wide />
      <Field id="words-way" label="Which way round" value={way} onInput={setWay} rows={2} wide />
      <Field id="words-section" label="Section heading" value={section} onInput={setSection} wide />

      <fieldset class="w-set">
        <legend>Tools</legend>
        {tools.map((tool, index) => (
          <div class="w-line" key={index}>
            <Field id={`words-tool-${index + 1}`} label={`Tool ${index + 1}`} value={tool} onInput={(value) => setTools(set(tools, index, value))} wide />
            <Btn id={`words-tool-${index + 1}-remove`} onPress={() => setTools(without(tools, index))}>
              Remove
            </Btn>
          </div>
        ))}
        <Btn
          id="words-tool-add"
          onPress={() => {
            setTools([...tools, '']);
            focusOn(`words-tool-${tools.length + 1}`);
          }}
        >
          Add a tool
        </Btn>
      </fieldset>

      <fieldset class="w-set">
        <legend>Tighten to</legend>
        {torques.map((torque, index) => (
          <div class="w-line" key={index}>
            <Field id={`words-torque-${index + 1}`} label={`Torque ${index + 1}`} value={torque.value} onInput={(value) => setTorques(set(torques, index, { ...torque, value }))} type="number" hint={lines[index]?.empty ? words.torqueLineEmpty : (lines[index]?.answer.will ?? lines[index]?.answer.why ?? null)} />
            <Choice id={`words-torque-${index + 1}-unit`} label="Unit" value={torque.unit} options={UNIT_CHOICES} onChange={(unit) => setTorques(set(torques, index, { ...torque, unit }))} />
            <Choice id={`words-torque-${index + 1}-on`} label="What is tightened" value={torque.row} options={rowChoices} onChange={(row) => setTorques(set(torques, index, { ...torque, row }))} />
            <Field id={`words-torque-${index + 1}-note`} label={words.torqueNoteLabel} value={torque.note} onInput={(note) => setTorques(set(torques, index, { ...torque, note }))} />
            <Btn id={`words-torque-${index + 1}-remove`} onPress={() => setTorques(without(torques, index))}>
              Remove
            </Btn>
          </div>
        ))}
        <Btn
          id="words-torque-add"
          onPress={() => {
            setTorques([...torques, { value: '', unit: '', row: '', note: '' }]);
            focusOn(`words-torque-${torques.length + 1}`);
          }}
        >
          Add a torque
        </Btn>
      </fieldset>

      <fieldset class="w-set">
        <legend>Warnings, cautions and notes</legend>
        {callouts.map((callout, index) => (
          <div class="w-line" key={index}>
            <Choice id={`words-callout-${index + 1}-kind`} label="Warning, caution or note" value={callout.level} options={LEVELS} onChange={(level) => setCallouts(set(callouts, index, { ...callout, level: level as Callout['level'] }))} />
            <Field id={`words-callout-${index + 1}`} label="Words" value={callout.text} onInput={(value) => setCallouts(set(callouts, index, { ...callout, text: value }))} rows={2} wide />
            <Btn id={`words-callout-${index + 1}-remove`} onPress={() => setCallouts(without(callouts, index))}>
              Remove
            </Btn>
          </div>
        ))}
        <Btn
          id="words-callout-add"
          onPress={() => {
            setCallouts([...callouts, { key: null, level: 'warning', text: '' }]);
            focusOn(`words-callout-${callouts.length + 1}-kind`);
          }}
        >
          Add a warning, caution or note
        </Btn>
      </fieldset>

      <fieldset class="w-set">
        <legend>Checks</legend>
        {checks.map((check, index) => (
          <div class="w-line" key={index}>
            <Field id={`words-check-${index + 1}`} label={`Check ${index + 1}`} value={check} onInput={(value) => setChecks(set(checks, index, value))} wide />
            <Btn id={`words-check-${index + 1}-remove`} onPress={() => setChecks(without(checks, index))}>
              Remove
            </Btn>
          </div>
        ))}
        <Btn
          id="words-check-add"
          onPress={() => {
            setChecks([...checks, '']);
            focusOn(`words-check-${checks.length + 1}`);
          }}
        >
          Add a check
        </Btn>
      </fieldset>

      <div class="w-row w-foot">
        <Btn id="words-cancel" onPress={close}>
          Cancel
        </Btn>
        <Btn id="words-done" primary why={torqueWhy} onPress={done}>
          Done editing
        </Btn>
      </div>
    </div>
  );
}
