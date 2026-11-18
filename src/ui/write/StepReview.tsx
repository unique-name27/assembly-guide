/**
 * The content of one card of the review: what arrives fitted, one step, or the whole guide.
 * Always in the same order: the title and its state, the confirmation (a step the tool put there
 * or read), the card's own questions, the file's own words, the rows, what the step says, and
 * what can be done with the step.
 */
import { useLayoutEffect, useState } from 'preact/hooks';
import { itemsOfCard, PLAIN_FACTS, rowsOfCard, type Writer } from '../../author/controller';
import type { DraftFile, DraftStep } from '../../author/draft';
import { partsNotMentioned, STEP_TORQUE, STEP_TORQUE_CHECK, stepName, type Question } from '../../author/questions';
import type { View } from '../../author/view';
import { sourceWord, words } from '../../author/words';
import type { Where } from '../../ingest/intake';
import { Ask } from './Ask';
import { alsoShow, Btn, Choice, Field, focusOn, keepInView, PickList, setFallback, Tag } from './bits';
import { RowBlock } from './RowBlock';

const many = (n: number, one: string, several: string): string => `${n} ${n === 1 ? one : several}`;

/** The file's own words for a step, paragraph by paragraph, with each fact that was read marked. */
function fileWords(view: View, step: DraftStep): { place: string; text: string; marks: { from: number; to: number; word: string }[] }[] {
  const fileStep = step.from !== null ? view.fileSteps.get(step.from) : undefined;
  if (!fileStep) return [];
  const out = new Map<string, { place: string; text: string; marks: { from: number; to: number; word: string }[]; order: number }>();
  const note = (at: Where | undefined, word: string | null) => {
    if (!at) return;
    const key = `${at.place}|${at.text}`;
    let entry = out.get(key);
    if (!entry) {
      entry = { place: at.place, text: at.text, marks: [], order: at.para ?? at.row ?? out.size };
      out.set(key, entry);
    }
    if (word !== null && at.from !== undefined && at.to !== undefined && at.to > at.from) entry.marks.push({ from: at.from, to: at.to, word });
    else if (word !== null && at.from === undefined && fileStep.by === 'read') entry.marks.push({ from: 0, to: at.text.length, word });
  };
  note(fileStep.at, null);
  if (fileStep.by === 'read') {
    for (const key of step.rows) {
      const line = view.lines.get(key);
      if (!line) continue;
      note(line.name?.at ?? line.at, line.qty ? `part, ${line.qty.value}` : 'part');
      if (line.pn) note(line.pn.at, 'part number');
    }
    for (const torque of fileStep.torque) note(torque.at, 'torque');
    for (const tool of fileStep.tools) note(tool.at, 'tool');
    for (const callout of fileStep.callouts) note(callout.at, callout.value.level);
    for (const check of fileStep.checks) note(check.at, 'check');
  }
  return [...out.values()].sort((a, b) => a.order - b.order).map(({ place, text, marks }) => ({ place, text, marks: marks.sort((a, b) => a.from - b.from) }));
}

/** A row of a sheet longer than this is folded to its first two lines where the window is not tall (see write.css). */
const LONG_ROW = 110;

function FileWords({ view, step }: { view: View; step: DraftStep }) {
  const paragraphs = fileWords(view, step);
  const [all, setAll] = useState(false);
  // (The button moves down as the row opens above it: it keeps the keyboard, and stays in view.)
  useLayoutEffect(() => {
    keepInView();
  }, [all]);
  if (paragraphs.length === 0) return <p class="w-from">Not from your file: {step.origin === 'suggested' ? 'this step was put here by the tool.' : 'this step was added here.'}</p>;
  // A row of a spreadsheet is every cell of the row, the part cells included, and each part row below shows its own cells again.
  // In a window that is not tall it is cut to its first two lines, with a button that shows all of it. Sentences read from a
  // text are never cut: the facts read from them are marked in them, and are what the author is asked to check.
  const fileStep = step.from !== null ? view.fileSteps.get(step.from) : undefined;
  const long = fileStep?.by !== 'read' && paragraphs.some((paragraph) => paragraph.place.length + paragraph.text.length > LONG_ROW);
  return (
    <div class="w-filewords" id="step-file" data-long={long ? 'true' : 'false'} data-all={all ? 'true' : 'false'}>
      {paragraphs.map((paragraph, index) => {
        const pieces: preact.ComponentChildren[] = [];
        let at = 0;
        paragraph.marks.forEach((mark, n) => {
          if (mark.from < at) return; // a fact inside another that is already marked
          if (mark.from > at) pieces.push(paragraph.text.slice(at, mark.from));
          pieces.push(
            <span key={n}>
              <u>{paragraph.text.slice(mark.from, mark.to)}</u> <span class="w-fact">[{mark.word}]</span>
            </span>,
          );
          at = mark.to;
        });
        if (at < paragraph.text.length) pieces.push(paragraph.text.slice(at));
        return (
          <p key={index} class="w-from">
            {paragraph.place}: <q>{pieces}</q>
          </p>
        );
      })}
      {long && (
        <button type="button" id="step-file-all" class="w-fold" aria-expanded={all ? 'true' : 'false'} aria-controls="step-file" onClick={() => setAll(!all)}>
          {all ? 'Show less of the row' : 'Show all the row'}
        </button>
      )}
    </div>
  );
}

/** "What it says": the step's words as readers will see them, read-only. */
function WhatItSays({ writer, draft, step, view }: { writer: Writer; draft: DraftFile; step: DraftStep; view: View }) {
  const changed = (field: string) =>
    step.edited.includes(field) && step.from !== null && draft.intake ? (
      <>
        {' '}
        <Tag kind="Changed" text="Changed by you" />{' '}
        <Btn id={`step-put-back-${field}`} cls="w-inline" onPress={() => writer.act({ type: 'put-back-file', about: step.id, field })}>
          {words.putBack(sourceWord(draft.intake))}
        </Btn>
      </>
    ) : null;
  const callouts = (level: string) => step.before.map((key) => draft.callouts[key]).filter((callout) => callout?.level === level).map((callout) => callout?.text ?? '');
  const name = (key: string | null): string => (key === null ? 'the whole step' : (view.rows.get(key)?.name ?? 'a row that is gone'));
  const list = (items: readonly string[]) => (items.length === 0 ? <span class="w-soft">none</span> : items.length === 1 ? items[0] : <ul>{items.map((item, index) => <li key={index}>{item}</li>)}</ul>);
  return (
    <dl class="w-says" id="step-says">
      <div>
        <dt>Instruction</dt>
        <dd>
          {step.title.trim() === '' ? <span class="w-soft">none yet</span> : step.title}
          {changed('title')}
        </dd>
      </div>
      <div>
        <dt>Details</dt>
        <dd>
          {step.text ?? <span class="w-soft">none</span>}
          {changed('text')}
        </dd>
      </div>
      <div>
        <dt>Which way round</dt>
        <dd>
          {step.way ?? <span class="w-soft">none</span>}
          {changed('way')}
        </dd>
      </div>
      <div>
        <dt>Section heading</dt>
        <dd>
          {step.section ?? <span class="w-soft">none</span>}
          {changed('section')}
        </dd>
      </div>
      <div>
        <dt>Tools</dt>
        <dd>
          {list(step.tools.map((key) => draft.tools[key]?.name ?? ''))}
          {changed('tools')}
        </dd>
      </div>
      <div>
        <dt>Tighten to</dt>
        <dd>
          {/* Each torque as the guide's own player will print it (the value, its unit, the same torque in the second unit, its note), then what it tightens. */}
          {list(step.torque.map((torque) => `${words.torqueShown(torque.value, torque.unit, torque.note)}, ${name(torque.row)}`))}
          {changed('torque')}
        </dd>
      </div>
      <div>
        <dt>Warnings</dt>
        <dd>{list(callouts('warning'))}</dd>
      </div>
      <div>
        <dt>Cautions</dt>
        <dd>{list(callouts('caution'))}</dd>
      </div>
      <div>
        <dt>Notes</dt>
        <dd>
          {list(callouts('note'))}
          {changed('before')}
        </dd>
      </div>
      <div>
        <dt>Checks</dt>
        <dd>
          {list(step.checks)}
          {changed('checks')}
        </dd>
      </div>
      <div>
        <dt>Picture looks at</dt>
        <dd>{step.at.length === 0 ? 'the parts of this step' : step.at.map((key) => name(key)).join(', ')}</dd>
      </div>
    </dl>
  );
}

/**
 * What the answers to the card's own questions came to, one line each, in the order they were given. A question of the card
 * itself leaves the card once it is answered: what a typed or kept torque came to is then shown, with its value and its unit,
 * until the card is left (the live region says the same sentence).
 *
 * Where the lines stand: straight above the card's next question while one is open (its heading gets the keyboard), and
 * straight under the card's title once none is (the title gets it). Either way the newest line and what has the keyboard
 * are seen together, also on a card that is a few lines tall.
 */
function SaidLines({ writer, own }: { writer: Writer; own: readonly Question[] }) {
  const settled = writer.settled.value;
  const said = settled.filter((each) => each.said !== undefined && each.question.row === undefined && !own.includes(each.question));
  const newest = said.length === 0 ? null : said.length === 1 ? 'step-said' : `step-said-${said.length}`;
  const newestSaid = said[said.length - 1]?.said ?? '';
  useLayoutEffect(() => {
    alsoShow(newest);
    if (newest !== null) keepInView();
    // (The card is left, or a newer line takes this one's place: nothing is held for this line any more.)
    return () => alsoShow(null);
  }, [newest, newestSaid]);
  return (
    <>
      {/* The last line is the newest, and is kept in view (see alsoShow in bits.tsx). Undo takes back the newest answer only: only that line says so, and the older ones are worded in the past. */}
      {said.map((each, index) => {
        const last = index === said.length - 1;
        return (
          <p class="w-said" id={index === 0 ? 'step-said' : `step-said-${index + 1}`} data-newest={last ? 'true' : undefined} key={`said-${each.question.code}-${each.question.about ?? index}`}>
            <Tag kind="Done" text="Done" /> {last ? `${each.said} ${words.say.undoIt}` : (each.was ?? each.said)}
          </p>
        );
      })}
    </>
  );
}

/** What a question of the card itself is headed: by what it is. The two sorts of torque question differ at a glance. */
function headingOf(question: Question, outside: boolean): string {
  if (question.code === 'PARTS_NOT_MENTIONED') return 'Parts not in your file';
  if (question.code === 'GUIDE_NO_TITLE') return 'The name of the guide';
  if (question.code === 'FITTED_SUGGESTED') return 'What arrives fitted';
  if (question.code === STEP_TORQUE_CHECK) return words.heading.torqueCheck;
  // (A sentence that may not be about tightening: its first answer writes no torque, so the heading does not say there is one to type.)
  if (question.code === STEP_TORQUE) return question.mayNotBeTorque === true ? words.heading.torqueOrNot : words.heading.torqueType;
  if (outside) return words.heading.textOutside;
  return question.step === undefined ? words.heading.wholeGuide : words.heading.step;
}

function OwnQuestions({ writer, own, view }: { writer: Writer; own: readonly Question[]; view: View }) {
  const settled = writer.settled.value;
  // (A question about a note of the reader: the note itself says what it is about and where it stands in the document.)
  const noteOf = (question: Question) => (question.code === 'NOTE_CHECK' && question.about !== undefined ? view.notes.find((each) => each.id === question.about)?.note : undefined);
  return (
    <>
      {own.map((question, index) => {
        const note = noteOf(question);
        return (
          <section class="w-own" key={`${question.code}|${question.about ?? ''}`} data-code={question.code} aria-labelledby={`ask-${index + 1}-title`}>
            <h3 id={`ask-${index + 1}-title`} tabIndex={-1}>
              <Tag kind="Needs you" /> {headingOf(question, note?.code === 'TEXT_NAMES_TORQUE')}
            </h3>
            {/* (Text outside every step: the card says where it stands, so that the author can find it in the document.) */}
            <Ask key={`${question.code}|${question.about ?? ''}`} writer={writer} question={question} prefix={`ask-${index + 1}`} headingId={`ask-${index + 1}-title`} settled={settled.find((each) => each.question === question)} place={question.step === undefined ? (note?.at?.place ?? null) : null} />
          </section>
        );
      })}
    </>
  );
}

/** The whole guide: its name, About this guide, and the parts the file never mentions. */
function WholeGuide({ writer, draft }: { writer: Writer; draft: DraftFile }) {
  const model = writer.model.value;
  const [active, setActive] = useState(0);
  const [name, setName] = useState('');
  const [to, setTo] = useState('');
  if (!model) return null;
  const rest = draft.restFitted ? [] : partsNotMentioned(draft, model.parts, model.kinds);
  const at = Math.min(Math.max(0, rest.length - 1), active);
  const chosen = rest[at];
  const stepChoices = draft.steps.map((step, index) => ({ value: step.id, label: `Step ${index + 1}: ${stepName(draft, index)}` }));
  const stepTo = to !== '' && stepChoices.some((each) => each.value === to) ? to : (stepChoices[0]?.value ?? '');
  const none = chosen ? null : 'Every part of the model is accounted for.';
  const typed = name.trim();
  const facts = (draft.intake?.notes ?? []).filter((note) => PLAIN_FACTS.includes(note.code));
  return (
    <>
      <dl class="w-says" id="guide-about">
        <div>
          <dt>Name of the guide</dt>
          <dd>{draft.title.trim() === '' ? <span class="w-soft">none yet</span> : draft.title}</dd>
        </div>
        <div>
          <dt>About this guide</dt>
          <dd>
            {[draft.about.minutes !== undefined ? `${draft.about.minutes} minutes` : null, draft.about.people !== undefined ? many(draft.about.people, 'person', 'people') : null].filter(Boolean).join(', ') || <span class="w-soft">no time or number of people given</span>}
            {draft.about.intro ? <p>{draft.about.intro}</p> : null}
          </dd>
        </div>
      </dl>
      <p class="w-soft">Change these in More, under "About this guide".</p>

      {/* What the reader says about the file that asks nothing ("2 rows give no torque"): a plain line, here where "To do" leads to it. */}
      {facts.length > 0 && (
        <section class="w-facts" id="guide-facts" tabIndex={-1} aria-labelledby="guide-facts-title">
          <h3 id="guide-facts-title">{words.heading.facts}</h3>
          <ul class="w-notes" id="guide-facts-list">
            {facts.map((note, index) => (
              <li key={index} data-code={note.code}>
                {note.message}
              </li>
            ))}
          </ul>
        </section>
      )}

      <h3 id="rest-title">Parts not in your file</h3>
      {draft.restFitted ? (
        <p id="rest-state">All the parts your file does not mention arrive fitted.</p>
      ) : (
        <>
          <p id="rest-state">{rest.length === 0 ? 'Every part of the model is in your file.' : `${many(rest.reduce((sum, each) => sum + each.parts.length, 0), 'part', 'parts')} of the model, ${rest.length === 1 ? 'all the same part' : `${rest.length} different parts`}, ${rest.reduce((sum, each) => sum + each.parts.length, 0) === 1 ? 'has' : 'have'} no row. Say for each what it is, or use "All the rest arrive fitted" above.`}</p>
          <PickList
            id="rest-list"
            label="Parts not in your file"
            rows={rest.map((each) => ({ key: each.kind, title: `${each.cad ?? 'A part with no name in the CAD file'}${each.pn ? ` · ${each.pn}` : ''}`, note: `${many(each.parts.length, 'part', 'parts')}${each.mentioned ? `. Step ${each.mentioned.number}'s text mentions this${each.mentioned.answered ? ' (answered)' : ''}` : ''}` }))}
            active={at}
            onActive={(index) => {
              setActive(index);
              const each = rest[index];
              if (each) writer.picture.mark(each.parts.map((part) => model.parts.parts[part]?.id ?? '').filter((id) => id !== ''));
            }}
          />
          <div class="w-more">
            <Btn id="rest-show" why={none} onPress={() => chosen && writer.picture.show(chosen.parts.map((part) => model.parts.parts[part]?.id ?? '').filter((id) => id !== ''))}>
              Show in the picture
            </Btn>
            <Field id="rest-name" label="Name people will read" value={name} onInput={setName} hint={chosen?.cad ? `In the CAD file it is called ${chosen.cad}.` : null} />
            <Btn
              id="rest-fitted"
              why={none ?? (typed === '' ? 'Type the name first.' : null)}
              onPress={() => {
                setFallback('rest-title');
                if (chosen) writer.act({ type: 'add-fitted', kind: chosen.kind, name: typed });
                setName('');
              }}
            >
              It arrives fitted, under this name
            </Btn>
            <Choice id="rest-step" label="Or add it to a step" value={stepTo} options={stepChoices} onChange={setTo} />
            <Btn
              id="rest-add"
              why={none ?? (typed === '' ? 'Type the name first.' : stepTo === '' ? 'There is no step yet.' : null)}
              onPress={() => {
                setFallback('rest-title');
                if (!chosen) return;
                const before = new Set(draft.rows.map((row) => row.key));
                writer.actMany(
                  [
                    { type: 'add-row', step: stepTo, name: typed },
                    (now) => {
                      const added = now.rows.find((row) => !before.has(row.key));
                      return added ? { type: 'bind', row: added.key, kind: chosen.kind } : null;
                    },
                  ],
                  `"${typed}" was added to a step.`,
                );
                setName('');
              }}
            >
              Add it to a step
            </Btn>
            {chosen?.mentioned && !chosen.mentioned.answered && (
              <Btn
                id="rest-mentioned"
                onPress={() => {
                  setFallback('rest-title');
                  writer.act({ type: 'answer', code: 'MENTIONED', about: `${chosen.kind}|${chosen.mentioned?.step ?? ''}` });
                }}
              >
                It is only mentioned in step {chosen.mentioned.number}
              </Btn>
            )}
          </div>
        </>
      )}
    </>
  );
}

export function StepReview({ writer }: { writer: Writer }) {
  const draft = writer.draft.value;
  const view = writer.view();
  const card = writer.card.value;
  const questions = writer.questions.value;
  const [position, setPosition] = useState('');
  const [added, setAdded] = useState('');
  if (!draft || !view) return null;
  const items = itemsOfCard(draft, questions, card);
  const step = card >= 1 ? draft.steps[card - 1] : undefined;
  const fitted = card === 0;
  const whole = !fitted && !step;
  const open = items.ofRow.size + items.own.length;
  const stepId = fitted ? 'fitted' : step ? step.id : null;
  const tags = writer.cardTags(card);
  const confirmed = step && (step.origin === 'suggested' || step.origin === 'read') && step.confirmed;
  const rowsOpen = items.ofRow.size;
  const count = draft.steps.length;
  const positions = draft.steps.map((_, index) => ({ value: String(index + 1), label: `Position ${index + 1}` })).filter((each) => each.value !== String(card));
  const to = position !== '' && positions.some((each) => each.value === position) ? position : (positions[0]?.value ?? '');
  const act = (action: Parameters<Writer['act']>[0], focus: string) => {
    setFallback('card-title');
    writer.act(action);
    focusOn(focus);
  };
  /** A move of this step: the card follows the step, and the keyboard stays on the button. */
  const moveStep = (action: Parameters<Writer['act']>[0], focus: string) => {
    if (!step) return;
    setFallback('card-title');
    writer.act(action);
    const at = writer.draft.peek()?.steps.findIndex((each) => each.id === step.id) ?? -1;
    if (at >= 0 && at + 1 !== card) writer.go(at + 1, false);
    focusOn(focus, 'card-title');
  };
  return (
    <>
      <h2
        id="card-title"
        tabIndex={-1}
        onKeyDown={(event) => {
          // Alt with an arrow moves the step earlier or later.
          if (!step || !event.altKey || event.repeat || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
          event.preventDefault();
          moveStep({ type: 'move-step', step: step.id, by: event.key === 'ArrowUp' ? -1 : 1 }, 'card-title');
        }}
      >
        {writer.cardTitle(card)}{' '}
        {/* A step the tool suggested or read keeps that tag while things in it are still open; how many stands beside it. */}
        {tags.origin !== null && (
          <>
            <Tag kind="Suggested" text={tags.origin === 'suggested' ? words.card.suggested : words.card.read} />{' '}
          </>
        )}
        {open > 0 ? <Tag kind="Needs you" text={words.card.needsHere(open)} /> : tags.origin === null ? <Tag kind="Done" text={words.card.done} /> : null}
      </h2>
      {/* (With no question left on the card the keyboard goes to the title: the line that says the last answer back stands straight under it.) */}
      {items.own.length === 0 && <SaidLines writer={writer} own={items.own} />}
      {step && (step.origin === 'suggested' || step.origin === 'read') && (
        <Btn
          id="step-confirm"
          primary={!confirmed}
          why={confirmed ? 'Confirmed. Take it back under "This step".' : rowsOpen + items.own.length > 0 ? words.card.stillOpen(rowsOpen, items.own.length) : null}
          onPress={() => items.confirm && writer.act({ type: 'confirm-step', step: step.id, value: true }, { question: items.confirm, answer: 'right' })}
        >
          {confirmed ? 'Confirmed' : 'This step is right'}
        </Btn>
      )}
      {items.own.length > 0 && <SaidLines writer={writer} own={items.own} />}
      <OwnQuestions writer={writer} own={items.own} view={view} />

      {step && (
        <>
          <h3 class="w-part">{words.heading.from(sourceWord(draft.intake))}</h3>
          <FileWords view={view} step={step} />
        </>
      )}

      <h3 class="w-part">{fitted ? 'Parts that arrive fitted' : whole ? 'Rows that are in no step' : 'Parts in this step'}</h3>
      {items.rows.length === 0 && <p class="w-soft">{fitted ? 'Nothing arrives fitted yet.' : whole ? 'Every row is in a step or arrives fitted.' : 'This step has no parts yet.'}</p>}
      {items.rows.map((row, index) => (
        <RowBlock key={row.key} writer={writer} row={row} index={index + 1} question={items.ofRow.get(row.key) ?? null} stepId={stepId} />
      ))}
      {!whole && (
        <div class="w-more">
          <Field id="step-add-name" label={fitted ? 'Name of a part that arrives fitted' : 'Name of a part to add to this step'} value={added} onInput={setAdded} />
          <Btn
            id="step-add-row"
            why={added.trim() === '' ? 'Type the name of the part first.' : null}
            onPress={() => {
              const index = rowsOfCard(draft, card).length + 1;
              act({ type: 'add-row', step: fitted ? 'fitted' : (step?.id ?? ''), name: added }, `row-${index}-title`);
              setAdded('');
            }}
          >
            {fitted ? 'Add a part that arrives fitted' : 'Add a part to this step'}
          </Btn>
        </div>
      )}

      {step && (
        <>
          <h3 class="w-part">What it says</h3>
          <WhatItSays writer={writer} draft={draft} step={step} view={view} />
          <Btn id="step-edit" onPress={() => writer.openSub({ kind: 'words', step: step.id, back: 'step-edit' })}>
            Edit the words
          </Btn>

          <h3 class="w-part">This step</h3>
          <div class="w-more" id="step-tools">
            <Btn id="step-play" onPress={() => void writer.preview(step.id)}>
              Play this step
            </Btn>
            <Btn id="step-earlier" why={card <= 1 ? 'This is the first step.' : null} onPress={() => moveStep({ type: 'move-step', step: step.id, by: -1 }, 'step-earlier')}>
              Move earlier
            </Btn>
            <Btn id="step-later" why={card >= count ? 'This is the last step.' : null} onPress={() => moveStep({ type: 'move-step', step: step.id, by: 1 }, 'step-later')}>
              Move later
            </Btn>
            <Choice id="step-position" label="Move to position" value={to} options={positions} onChange={setPosition} />
            <Btn id="step-move" why={to === '' ? 'There is no other position.' : null} onPress={() => moveStep({ type: 'step-to', step: step.id, position: Number(to) }, 'step-move')}>
              Move
            </Btn>
            <Btn
              id="step-join"
              why={card <= 1 ? 'There is no step before this one.' : null}
              onPress={() => {
                setFallback('card-title');
                writer.act({ type: 'join-step', step: step.id });
                writer.go(card - 1);
                focusOn('card-title');
              }}
            >
              Join with the step before
            </Btn>
            <Btn
              id="step-add-after"
              onPress={() => {
                setFallback('card-title');
                writer.act({ type: 'add-step', after: step.id });
                writer.go(card + 1);
                focusOn('card-title');
              }}
            >
              Add a step after this one
            </Btn>
            {confirmed && (
              <Btn id="step-unconfirm" onPress={() => act({ type: 'confirm-step', step: step.id, value: false }, 'step-confirm')}>
                Take back the confirmation
              </Btn>
            )}
            <Btn
              id="step-remove"
              onPress={() => {
                setFallback('card-title');
                writer.act({ type: 'remove-step', step: step.id });
                writer.go(Math.min(card, (writer.draft.peek()?.steps.length ?? 0) + 1));
                focusOn('card-title');
              }}
            >
              Remove this step
            </Btn>
          </div>
        </>
      )}
      {fitted && draft.steps.length === 0 && <p class="w-soft">The guide has no steps yet. The last card, "The whole guide", says how to add one.</p>}
      {whole && <WholeGuide writer={writer} draft={draft} />}
    </>
  );
}
