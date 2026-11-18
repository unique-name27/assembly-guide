/**
 * One row of a card: the file's own words, the part it was matched to, why, and how sure, as a
 * word and a shape; its open question with the answers; "Show in the picture"; and, folded away,
 * everything else that can be done with the row. The same at every width.
 */
import { useState } from 'preact/hooks';
import { rowsOfCard, type Writer } from '../../author/controller';
import type { DraftRow } from '../../author/draft';
import { aliasOffer, askedAgain, countOf, isCableRow, stepName, type Question } from '../../author/questions';
import { certaintyWords, sourceWord, whyWords, words } from '../../author/words';
import { groupsOf } from '../../ingest/clusters';
import type { IntakeLine, Where } from '../../ingest/intake';
import { Ask } from './Ask';
import { Btn, Choice, Field, focusOn, setFallback, Tag } from './bits';

/** What a fact was read from: the cell, or the stretch of the sentence, exactly as written. */
const written = (said: { at: Where } | undefined): string | null => {
  if (!said) return null;
  const { text, from, to } = said.at;
  return (from !== undefined && to !== undefined && to > from ? text.slice(from, to) : text).trim() || null;
};

/** The row's own words in the file: its part cells joined as the sheet has them, or the words of the sentence that named it. */
export function ownWords(line: IntakeLine): string {
  const cells = [written(line.pn), written(line.name), written(line.qty), written(line.found), written(line.cadName)].filter((cell): cell is string => cell !== null);
  return cells.length > 0 ? [...new Set(cells)].join(' | ') : line.at.text;
}

export function RowBlock({ writer, row, index, question, stepId }: { writer: Writer; row: DraftRow; index: number; question: Question | null; stepId: string | 'fitted' | null }) {
  const draft = writer.draft.value;
  const model = writer.model.value;
  const view = writer.view();
  const [name, setName] = useState<string | null>(null);
  const [to, setTo] = useState('');
  if (!draft || !model || !view) return null;
  const p = `row-${index}`;
  const titleId = `${p}-title`;
  const line = view.lines.get(row.key);
  const use = row.use;
  const kind = use?.as === 'parts' ? view.index.byId.get(use.kind) : undefined;
  const group = use?.as === 'parts' && use.kind.startsWith('g:') ? view.index.groups.find((each) => each.id === use.kind) : undefined;
  const parts = view.partsOf(row);
  // What "Show in the picture" shows: the row's parts counted by pieces (8 GPU modules are 8, whatever the model holds inside each), or, for a row with no part yet, the part its question is about.
  const marks = writer.marksOf(row.key);
  const pieces = marks.pieces.length;
  const shown = writer.shown.value;
  const showing = shown?.row === row.key;
  const settled = writer.settled.value.find((each) => each.about === row.key);
  const alias = question === null ? aliasOffer(draft, row.key, model.kinds) : null;
  const tag = certaintyWords(row);
  // The title shows the file's own quantity until what the tool offers is accepted: "8 x" above a file cell of 8, although 9 are offered.
  const count = use?.as === 'parts' && use.offered && row.want !== null ? row.want : countOf(row);

  let matched = 'Not matched to anything yet.';
  if (use?.as === 'out') matched = 'Left out: the guide will not mention this row.';
  else if (use?.as === 'noShape') matched = `Not in the 3D model: ${use.qty}${use.unit ? ` ${use.unit}` : ''}, listed with no picture.`;
  else if (use?.as === 'parts') {
    const cad = group ? `${group.cad ?? 'a sub-assembly'}, a sub-assembly taken as one ready-built piece` : `${kind?.cad ?? 'a part with no name'} in the CAD file`;
    const total = kind ? kind.pieces.length : 1;
    const taken = use.pieces.length;
    const host = use.which === 'holds' && kind ? (() => {
      const first = parts[0];
      const mine = groupsOf(kind, model.parts).find((each) => each.why === 'holds' && first !== undefined && each.pieces.some((piece) => kind.partsOf[piece]?.includes(first)));
      const hostRow = mine?.host !== null && mine?.host !== undefined ? view.taken.get(mine.host) : undefined;
      return hostRow !== undefined ? (view.rows.get(hostRow)?.name ?? null) : mine?.host !== null && mine?.host !== undefined ? (model.parts.parts[mine.host]?.name ?? null) : null;
    })() : null;
    matched = `Matched to: ${cad}, ${taken === 0 ? `none chosen yet of the ${total}` : total === 1 ? 'the only one' : `${taken} of the ${total}`} in the model. Why: ${whyWords(use.how, use.which, use.score, host)}.${use.offered ? ' Offered by the tool, not yet confirmed.' : ''}${askedAgain(row) ? ` ${words.again.kept}` : ''}`;
  } else if (row.again?.gone) matched = `${matched} ${words.again.goneWas(row.again.was)}`;

  const steps = draft.steps;
  const moveChoices = [...steps.map((step, at) => ({ value: step.id, label: `Step ${at + 1}: ${stepName(draft, at)}` })).filter((each) => each.value !== stepId), ...(stepId !== 'fitted' ? [{ value: 'fitted', label: 'Arrives fitted' }] : []), ...(stepId !== null && stepId !== 'fitted' ? [{ value: 'new-after', label: 'A new step after this one' }] : [])];
  const moveTo = to !== '' && moveChoices.some((each) => each.value === to) ? to : (moveChoices[0]?.value ?? '');
  const act = (action: Parameters<Writer['act']>[0]) => {
    setFallback(titleId);
    writer.act(action);
  };
  /** Where the row stands on its card after a move: the keyboard follows the button that was pressed. */
  const placeNow = (): number => {
    const now = writer.draft.peek();
    return now ? rowsOfCard(now, writer.card.peek()).indexOf(row.key) + 1 : index;
  };
  const cable = isCableRow(row, view);
  const typed = name ?? row.name;

  return (
    <section class="w-rowblock" data-row={row.key} data-band={tag} aria-labelledby={titleId}>
      <h3 id={titleId} tabIndex={-1}>
        {count} x {row.name.trim() === '' ? 'a part with no name yet' : row.name}
        {row.pn ? ` · ${row.pn}` : ''} <Tag kind={tag} />
      </h3>
      <p class="w-from">
        {line ? (
          <>
            {words.heading.from(sourceWord(draft?.intake))}: {line.at.place}: <q>{ownWords(line)}</q>
          </>
        ) : (
          'Added by you: not from your file.'
        )}
        {row.edited.some((field) => field === 'name' || field === 'qty' || field === 'pn' || field === 'found') && line && (
          <>
            {' '}
            <Tag kind="Changed" text="Changed by you" />
          </>
        )}
      </p>
      <p class="w-matched" id={`${p}-matched`}>
        {matched}
      </p>
      <Ask key={(question ?? settled?.question) ? `${(question ?? settled?.question)?.code}|${(question ?? settled?.question)?.about ?? ''}` : 'none'} writer={writer} question={question} prefix={p} headingId={titleId} settled={settled} />
      {alias && (
        <div class="w-ask">
          <p class="w-sentence">{alias.message}</p>
          <div class="w-answers">
            <Btn id={`${p}-alias-yes`} onPress={() => act(alias.yes)}>
              Yes, remember it
            </Btn>
            <Btn id={`${p}-alias-no`} onPress={() => act(alias.no)}>
              No
            </Btn>
          </div>
        </div>
      )}
      <div class="w-row">
        <Btn id={`${p}-show`} pressed={showing} why={pieces === 0 ? 'This row has no part yet.' : null} onPress={() => writer.showRow(row.key, 0)}>
          Show in the picture
        </Btn>
        {pieces > 1 && !marks.asked && (
          <div class="w-row w-parts">
            <span class="w-soft" id={`${p}-part`}>
              {showing ? `Part ${(shown?.at ?? 0) + 1} of ${pieces}` : `${pieces} parts`}
            </span>
            <Btn id={`${p}-prev`} onPress={() => writer.showRow(row.key, (showing ? (shown?.at ?? 0) : 0) - 1, true)}>
              Previous part
            </Btn>
            <Btn id={`${p}-next`} onPress={() => writer.showRow(row.key, showing ? (shown?.at ?? 0) + 1 : 0, true)}>
              Next part
            </Btn>
          </div>
        )}
      </div>
      <details class="w-details" id={`${p}-more`}>
        <summary>More for this row</summary>
        <div class="w-more">
          <Btn id={`${p}-choose`} onPress={() => writer.openSub({ kind: 'choose', row: row.key, back: `${p}-choose` })}>
            Choose another part
          </Btn>
          <Btn id={`${p}-which`} why={use?.as !== 'parts' || !kind ? 'Choose a part for this row first.' : kind.pieces.length < 2 ? 'The model has only one of these.' : null} onPress={() => writer.openSub({ kind: 'which', row: row.key, ordered: row.numbered, back: `${p}-which` })}>
            Which ones
          </Btn>
          <Btn id={`${p}-noshape`} why={use?.as === 'noShape' ? 'It is already listed as not in the 3D model.' : row.want === null ? 'This row gives no quantity yet. Its question above asks how many.' : null} onPress={() => row.want !== null && act({ type: 'no-shape', row: row.key, qty: row.want })}>
            It is not in the 3D model
          </Btn>
          <Btn id={`${p}-fitted`} why={stepId === 'fitted' ? 'It already arrives fitted.' : null} onPress={() => act({ type: 'row-to-step', row: row.key, step: 'fitted' })}>
            It arrives fitted
          </Btn>
          <Btn id={`${p}-out`} onPress={() => act(use?.as === 'out' ? { type: 'put-back', row: row.key } : { type: 'out', row: row.key })}>
            {use?.as === 'out' ? 'Put this row back' : 'Leave this row out'}
          </Btn>
          {line && row.edited.length > 0 && use?.as !== 'out' && (
            <Btn id={`${p}-put-back`} onPress={() => act({ type: 'put-back', row: row.key })}>
              {words.putBack(sourceWord(draft?.intake))}
            </Btn>
          )}
          <Field id={`${p}-name`} label="Name people will read" value={typed} onInput={setName} hint={kind?.cad ? `In the CAD file it is called ${kind.cad}.` : null} />
          <Btn id={`${p}-name-use`} why={typed.trim() === '' ? 'Type the name first.' : typed.trim() === row.name ? 'This is the name it has.' : null} onPress={() => act({ type: 'name', row: row.key, name: typed })}>
            Use this name
          </Btn>
          <label class="check-row">
            <input type="checkbox" id={`${p}-cable`} checked={cable} onChange={(event) => act({ type: 'is-cable', row: row.key, value: event.currentTarget.checked })} />
            <span>This is a cable</span>
          </label>
          {cable && row.cable && (
            <p class="w-soft" id={`${p}-cable-ends`}>
              Connectors: {view.rows.get(row.cable.from.row ?? '')?.name ?? 'no part yet'}, "{row.cable.from.label || 'no label yet'}" to {view.rows.get(row.cable.to.row ?? '')?.name ?? 'no part yet'}, "{row.cable.to.label || 'no label yet'}".
            </p>
          )}
          <div class="w-row">
            <Btn
              id={`${p}-up`}
              onPress={() => {
                act({ type: 'move-row', row: row.key, by: -1 });
                focusOn(`row-${placeNow()}-up`, titleId);
              }}
            >
              Move up
            </Btn>
            <Btn
              id={`${p}-down`}
              onPress={() => {
                act({ type: 'move-row', row: row.key, by: 1 });
                focusOn(`row-${placeNow()}-down`, titleId);
              }}
            >
              Move down
            </Btn>
          </div>
          <Choice id={`${p}-to`} label="Move to step" value={moveTo} options={moveChoices} onChange={setTo} />
          <Btn id={`${p}-move`} why={moveTo === '' ? 'There is no other step to move it to.' : null} onPress={() => act({ type: 'row-to-step', row: row.key, step: moveTo })}>
            Move
          </Btn>
        </div>
      </details>
    </section>
  );
}
