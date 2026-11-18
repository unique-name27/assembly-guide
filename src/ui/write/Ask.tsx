/**
 * One open item of the review: its sentence and its answers. The first answer is the next Tab
 * stop after the item's heading. An answer that needs something typed or chosen first has its
 * field straight before its button. Once answered, the pressed button stays in place reading
 * "Done" and the others stay, unavailable, until the card is left.
 */
import { useLayoutEffect, useState } from 'preact/hooks';
import type { Settled, Writer } from '../../author/controller';
import { cableEndChoices, lookAtChoices, STEP_TORQUE, STEP_TORQUE_CHECK, type Answer, type Question } from '../../author/questions';
import type { DraftAction } from '../../author/reduce';
import type { Torque } from '../../schema/guide';
import { sourceWord, torquesShown, words } from '../../author/words';
import { answersNote, Btn, Choice, Field, focusOn, keepInView, setFallback } from './bits';
import { questionUnit, startUnit, torqueAnswer, UNIT_CHOICES } from './torqueAnswer';

const wholeNumber = (text: string): number | null => (/^\d{1,6}$/.test(text.trim()) && Number(text) >= 1 ? Number(text) : null);

/** `place`: where the words the question quotes stand in the author's document ("paragraph 67"), shown after the sentence. */
export function Ask({ writer, question: open, prefix, headingId, settled, place }: { writer: Writer; question: Question | null; prefix: string; headingId: string; settled?: Settled | undefined; place?: string | null }) {
  const [text, setText] = useState('');
  // The field for a note with a typed torque is folded behind a small button: the common answer is value, unit, button.
  const [noteOpen, setNoteOpen] = useState(false);
  // The unit of a torque answer: the one unit the quoted text names, when it names exactly one; else none, and the author chooses (see torqueAnswer.ts).
  // (Both kinds of torque question: "could not be read", and "check this torque" when the author types another value.)
  const [unit, setUnit] = useState<string>(() => startUnit(questionUnit(open ?? settled?.question ?? null)));
  // A note that goes with a typed torque ("max"). It starts empty every time: the tool never fills it in.
  const [withNote, setWithNote] = useState('');
  const [pick, setPick] = useState('');
  const [ends, setEnds] = useState<{ fromOn: string; fromLabel: string; toOn: string; toLabel: string } | null>(null);
  // The card is too short to show every answer of this item: the question says how many there are (see countAnswers in bits.tsx).
  const note = answersNote.value;
  const below = note !== null && note.heading === headingId ? note : null;
  const says = below !== null;
  // (The line takes a row of the card: the item is brought into view again with it.)
  useLayoutEffect(() => {
    if (says) keepInView();
  }, [says]);
  // An item that was answered on this visit to the card keeps its buttons, in the same places.
  const question = open ?? settled?.question ?? null;
  const answered = open === null;
  const draft = writer.draft.value;
  if (!question) return null;
  const model = writer.model.value;
  if (!draft || !model) return null;
  const row = question.row !== undefined ? draft.rows.find((each) => each.key === question.row) : undefined;
  const step = question.step !== undefined ? draft.steps.find((each) => each.id === question.step) : undefined;
  const id = (index: number): string => `${prefix}-answer-${index + 1}`;
  // What the author brought, as the page calls it: "your text", "your document", "your file".
  const source = sourceWord(draft.intake);
  const isTorque = question.code === STEP_TORQUE || question.code === STEP_TORQUE_CHECK;
  /**
   * A torque as the guide will print it once this answer has written it: when the step will then hold two, each says what it is
   * for, and so does the line under the button ("... for the M3 x 4 mm screws"), as the line said back and the player do.
   */
  const willShow = (torque: { value: number; unit: Torque['unit']; note?: string | undefined }, on: string | null): string => {
    const all = torquesShown([...(step?.torque ?? []), { ...torque, row: on }], (key) => draft.rows.find((each) => each.key === key)?.name ?? '');
    return all[all.length - 1] ?? '';
  };
  /** The reading that "keep" writes, and the row it tightens (see questions.ts). */
  const keeps = question.answers.find((each) => each.id === 'keep')?.action;
  const keptRow = keeps?.type === 'torque' && keeps.value ? keeps.value.row : null;
  // The one answer that has the main look: the typed torque once it is whole (a plain value and a unit); until then the first
  // answer, when that is a button of its own (the reading to keep, or "No torque from this sentence").
  const typedWhole = isTorque && torqueAnswer(text, unit, withNote).torque !== null;
  const press = (answer: Answer, action: DraftAction) => {
    setFallback(headingId);
    writer.act(action, { question, answer: answer.id });
  };

  /**
   * A torque that an answer adds goes after the torques the step holds when the button is pressed, never in the place of one:
   * the place is counted from the draft as it is at the press, not as it was when the card was last drawn.
   */
  const added = (action: DraftAction): DraftAction => (action.type === 'torque' && action.value !== null ? { ...action, index: writer.draft.peek()?.steps.find((each) => each.id === action.step)?.torque.length ?? action.index } : action);

  /** What pressing an answer does when it needs nothing more. */
  const direct = (answer: Answer, index: number) => {
    if (answer.action) return () => press(answer, added(answer.action as DraftAction));
    if (answer.opens === 'chooser' && question.row !== undefined) return () => writer.openSub({ kind: 'choose', row: question.row ?? '', back: id(index) });
    if (answer.opens === 'which' && question.row !== undefined) return () => writer.openSub({ kind: 'which', row: question.row ?? '', ordered: answer.id === 'in-order', back: id(index) });
    if (answer.opens === 'words' && question.step !== undefined) return () => writer.openSub({ kind: 'words', step: question.step ?? '', back: id(index) });
    if (answer.opens === 'row' && answer.target !== undefined)
      return () => {
        const to = writer.goToRow(answer.target ?? '');
        if (to) focusOn(to.focusId);
      };
    if (answer.opens === 'step' && answer.target !== undefined)
      return () => {
        const to = writer.goToStep(answer.target ?? '');
        if (to) focusOn(to.focusId);
      };
    return null;
  };

  const fields = (answer: Answer, index: number) => {
    const key = `${question.code}:${answer.id}`;
    const count = wholeNumber(text);
    switch (key) {
      case 'ROW_VALUE:value':
        return (
          <>
            <Field id={`${prefix}-value`} label="How many" value={text} onInput={setText} type="number" />
            <Btn id={id(index)} why={count === null ? 'Type a whole number first.' : null} onPress={() => count !== null && press(answer, { type: 'set-qty', row: question.row ?? '', qty: count })}>
              {answer.label}
            </Btn>
          </>
        );
      case 'ROW_NO_NAME:name':
        return (
          <>
            <Field id={`${prefix}-name-new`} label="Name people will read" value={text} onInput={setText} />
            <Btn id={id(index)} why={text.trim() === '' ? 'Type the name first.' : null} onPress={() => press(answer, { type: 'name', row: question.row ?? '', name: text })}>
              {answer.label}
            </Btn>
          </>
        );
      case 'STEP_NO_INSTRUCTION:title':
        return (
          <>
            <Field id={`${prefix}-instruction`} label="Instruction" value={text} onInput={setText} wide />
            <Btn id={id(index)} why={text.trim() === '' ? 'Type the instruction first.' : null} onPress={() => press(answer, { type: 'step-words', step: question.step ?? '', field: 'title', value: text })}>
              {answer.label}
            </Btn>
          </>
        );
      case 'GUIDE_NO_TITLE:title':
        return (
          <>
            <Field id={`${prefix}-guide-name`} label="Name of the guide" value={text} onInput={setText} wide />
            <Btn id={id(index)} why={text.trim() === '' ? 'Type the name first.' : null} onPress={() => press(answer, { type: 'about', title: text })}>
              {answer.label}
            </Btn>
          </>
        );
      case 'STEP_WHERE:at': {
        const choices = lookAtChoices(draft, model.parts, model.kinds, question.step ?? '');
        const chosen = pick !== '' ? pick : (choices[0]?.row ?? '');
        return (
          <>
            <Choice id={`${prefix}-look`} label="The picture looks at" value={chosen} options={choices.map((each) => ({ value: each.row, label: each.name }))} onChange={setPick} />
            <Btn id={id(index)} why={chosen === '' ? 'Nothing with a shape is fitted by this step yet.' : null} onPress={() => press(answer, { type: 'step-at', step: question.step ?? '', rows: [chosen] })}>
              {answer.label}
            </Btn>
          </>
        );
      }
      case 'STEP_TORQUE:value':
      case 'STEP_TORQUE_CHECK:value': {
        // Nothing is written until the value is a plain number AND a unit is chosen; under the button the page says what the guide will
        // print, in the guide's own words and with the same torque in the second unit. The same form answers a torque that could not be
        // read and, for a torque that was read and needs a look, "another value".
        const from = startUnit(questionUnit(question));
        // (A reading that is kept says which row it tightens; another value typed in its place is for the same row.)
        const on = keptRow;
        const said = withNote.trim();
        const plain = torqueAnswer(text, unit, withNote);
        // What will be written, in the guide's own words: said straight under the value while it is typed, and under the button.
        const will = plain.torque ? words.tells.torqueWill(willShow({ ...plain.torque, ...(said !== '' ? { note: said } : {}) }, on)) : null;
        const noteId = `${prefix}-torque-note`;
        return (
          <>
            <Field id={`${prefix}-torque`} label={question.check ? words.torqueOtherLabel : words.torqueValueLabel} value={text} onInput={setText} type="number" hint={will ?? plain.why} />
            <Choice id={`${prefix}-torque-unit`} label="Unit" value={unit} options={UNIT_CHOICES} onChange={setUnit} hint={from !== '' && unit === from ? (question.check?.heading !== undefined ? words.unitFromHeading(question.check.unitHeading) : words.unitFromText(source)) : null} />
            {noteOpen && <Field id={noteId} label={words.torqueNoteLabel} value={withNote} onInput={setWithNote} />}
            <Btn
              id={id(index)}
              primary={plain.torque !== null}
              why={plain.why}
              tells={will}
              onPress={() => step && plain.torque && press(answer, added({ type: 'torque', step: step.id, index: step.torque.length, value: { ...plain.torque, row: on, ...(said !== '' ? { note: said } : {}) }, ...(question.about !== undefined ? { about: question.about } : {}) }))}
            >
              {answer.label}
            </Btn>
            {!noteOpen && (
              <Btn
                id={`${noteId}-add`}
                cls="w-addnote"
                onPress={() => {
                  setNoteOpen(true);
                  // (The button leaves the page as the field takes its place: the keyboard goes to the field.)
                  focusOn(noteId, id(index));
                }}
              >
                {words.answer.addTorqueNote}
              </Btn>
            )}
          </>
        );
      }
      case 'ROW_CABLE_ENDS:ends': {
        const choices = cableEndChoices(draft, model.parts, model.kinds, question.row ?? '');
        const now = ends ?? { fromOn: row?.cable?.from.row ?? '', fromLabel: row?.cable?.from.label ?? '', toOn: row?.cable?.to.row ?? '', toLabel: row?.cable?.to.label ?? '' };
        const options = [{ value: '', label: 'Not chosen yet' }, ...choices.map((each) => ({ value: each.row, label: each.name }))];
        const whole = now.fromOn !== '' && now.toOn !== '' && now.fromLabel.trim() !== '' && now.toLabel.trim() !== '';
        return (
          <>
            <Choice id={`${prefix}-from-part`} label="First connector: the part it plugs into" value={now.fromOn} options={options} onChange={(value) => setEnds({ ...now, fromOn: value })} />
            <Field id={`${prefix}-from-label`} label="First connector: what is printed there" value={now.fromLabel} onInput={(value) => setEnds({ ...now, fromLabel: value })} />
            <Choice id={`${prefix}-to-part`} label="Second connector: the part it plugs into" value={now.toOn} options={options} onChange={(value) => setEnds({ ...now, toOn: value })} />
            <Field id={`${prefix}-to-label`} label="Second connector: what is printed there" value={now.toLabel} onInput={(value) => setEnds({ ...now, toLabel: value })} />
            <Btn
              id={id(index)}
              why={whole ? null : 'Choose both parts and type both labels first.'}
              onPress={() => {
                setFallback(headingId);
                writer.actMany(
                  [
                    { type: 'cable-end', row: question.row ?? '', side: 'from', on: now.fromOn, label: now.fromLabel },
                    { type: 'cable-end', row: question.row ?? '', side: 'to', on: now.toOn, label: now.toLabel },
                  ],
                  `Both connectors of "${row?.name ?? 'the cable'}" were set.`,
                );
              }}
            >
              {answer.label}
            </Btn>
          </>
        );
      }
      case 'ROW_CABLE_END_UNKNOWN:part':
      case 'ROW_CABLE_END_NO_SHAPE:part':
      case 'ROW_CABLE_END_LATER:part': {
        const side = question.about === 'to' ? 'to' : 'from';
        const choices = cableEndChoices(draft, model.parts, model.kinds, question.row ?? '');
        const chosen = pick !== '' ? pick : (choices[0]?.row ?? '');
        return (
          <>
            <Choice id={`${prefix}-end-part`} label="The part the cable plugs into" value={chosen} options={choices.map((each) => ({ value: each.row, label: each.name }))} onChange={setPick} />
            <Btn id={id(index)} why={chosen === '' ? 'No part with a shape is fitted before this cable yet.' : null} onPress={() => press(answer, { type: 'cable-end', row: question.row ?? '', side, on: chosen, label: row?.cable?.[side].label ?? '' })}>
              {answer.label}
            </Btn>
          </>
        );
      }
      default:
        if (answer.id === 'no-shape') {
          return (
            <>
              <Field id={`${prefix}-count`} label="How many, if it is not in the 3D model" value={text} onInput={setText} type="number" />
              <Btn id={id(index)} tells={answer.tells ?? null} why={count === null ? 'Type how many first.' : null} onPress={() => count !== null && press(answer, { type: 'no-shape', row: question.row ?? '', qty: count })}>
                {answer.label}
              </Btn>
            </>
          );
        }
        // An answer that cannot be given yet says why.
        return (
          <Btn id={id(index)} why={answer.tells ?? 'This cannot be answered here yet.'} onPress={() => undefined}>
            {answer.label}
          </Btn>
        );
    }
  };

  // "Check this torque" is drawn as short lines, not as one paragraph: the author's own words, what was read from them, the
  // other sentence of the step set apart, and the question itself last. (The same words, as one sentence, are the question's
  // message: "To do" and the line that is said aloud use that.)
  const check = question.check;
  const lines = check ? words.torqueCheckLines(check, source) : null;
  // A torque that could not be read in a text: whatever is answered, the sentence itself stays in the step's words.
  const stays = question.code === STEP_TORQUE && draft.intake?.input === 'procedure';
  return (
    <div class="w-ask" data-answered={answered ? 'true' : undefined}>
      {check && lines ? (
        <div class="w-sentence w-tq" data-self={lines.also === null ? 'true' : undefined}>
          <p class="w-tq-line" data-line="yours">
            <span class="w-tq-lead">{lines.yours}</span> "{check.sentence}"
          </p>
          <p class="w-tq-line" data-line="read">
            <span class="w-tq-lead">{lines.read}</span> {lines.shown}
          </p>
          {lines.also !== null && (
            <>
              <p class="w-tq-line" data-line="also">
                <span class="w-tq-lead">{lines.also}</span>
              </p>
              <blockquote class="w-tq-other">{check.other}</blockquote>
            </>
          )}
          <p class="w-tq-asks">{lines.asks}</p>
        </div>
      ) : (
        <p class="w-sentence">
          {question.message}
          {place ? <span class="w-soft w-place"> ({place})</span> : null}
        </p>
      )}
      {stays && (
        <p class="w-stays" id={`${prefix}-stays`}>
          {words.sentenceStays}
        </p>
      )}
      {/* Where the card is too short to show every answer (a small phone, a phone on its side): how many there are, and how many are further down. */}
      {below && (
        <p class="w-below" id={`${prefix}-below`}>
          {below.total === 1 ? `1 answer.${below.below > 0 ? ' It is further down.' : ''}` : `${below.total} answers.${below.below > 0 ? ` ${below.below} ${below.below === 1 ? 'is' : 'are'} further down.` : ''}`}
        </p>
      )}
      <div class="w-answers">
        {question.answers.map((answer, index) => {
          if (answered) {
            const pressed = answer.id === settled?.pressed;
            return (
              <Btn key={`${question.code}-${answer.id}`} id={id(index)} primary={index === 0} why={pressed ? 'Done. Use Undo to change it.' : 'Answered. Use Undo to change it.'} onPress={() => undefined}>
                {pressed ? 'Done' : answer.label}
              </Btn>
            );
          }
          const act = direct(answer, index);
          // (The line under the button that keeps a reading says which part the torque is for when the step will hold two.)
          const reading = answer.id === 'keep' && check && step && step.torque.length > 0 ? check.reading : null;
          const tells = reading ? words.tells.torqueWill(willShow(reading, keptRow)) : (answer.tells ?? null);
          return act ? (
            <Btn key={`${question.code}-${answer.id}`} id={id(index)} primary={index === 0 && !typedWhole} tells={tells} onPress={act}>
              {answer.label}
            </Btn>
          ) : (
            <div key={`${question.code}-${answer.id}`} class="w-fields">
              {fields(answer, index)}
            </div>
          );
        })}
      </div>
    </div>
  );
}
