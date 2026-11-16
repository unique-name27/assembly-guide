/**
 * Screen B, "What we found": always shown before anything is matched. What was read, which
 * column is used as what, what was left out and why. The lists are fields of a form: nothing is
 * read again as they change; "Check these choices" and "Continue" read the file again with them.
 *
 * Reached again from the review (More, "Read the file again"): the screen first asks for the
 * file, because the draft keeps no column the author did not map.
 */
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Found, Writer } from '../../author/controller';
import { COLUMNS, type Role } from '../../ingest/columns';
import { cellAt, colLetter, rowNumber, widthOf, type Grid } from '../../ingest/grid';
import { mapColumns, type ColumnMap } from '../../ingest/headers';
import type { ReadOptions } from '../../ingest/read';
import { words } from '../../author/words';
import { Btn, Choice, focusOn } from './bits';
import { FileControl, PasteControl } from './StartScreen';

const NOT_USED = 'not-used';
const many = (n: number, one: string, several: string): string => `${n} ${n === 1 ? one : several}`;

/** The two first values under a column's heading, as examples. */
function examples(grid: Grid, map: ColumnMap, c: number): string[] {
  const out: string[] = [];
  const from = map.headerRow - grid.firstRow + map.rows;
  for (let r = from; r < grid.cells.length && out.length < 2; r++) {
    const text = cellAt(grid, r, c).text.replace(/\s+/g, ' ').trim();
    if (text !== '' && !out.includes(text)) out.push(text.length > 40 ? `${text.slice(0, 39)}…` : text);
  }
  return out;
}

/** The first cells of a row, to tell the rows apart in the list of heading rows. */
function rowPeek(grid: Grid, r: number): string {
  const cells: string[] = [];
  for (let c = 0; c < widthOf(grid) && cells.length < 3; c++) {
    const text = cellAt(grid, r, c).text.replace(/\s+/g, ' ').trim();
    if (text !== '') cells.push(text.length > 16 ? `${text.slice(0, 15)}…` : text);
  }
  return cells.length > 0 ? cells.join(', ') : 'empty';
}

function TableForm({ writer, found }: { writer: Writer; found: Found }) {
  const { result } = found;
  const intake = result.intake;
  const grids = result.grids ?? [];
  const map = result.map;
  const sheetNow = intake.file.sheet ?? grids[0]?.sheet ?? '';
  const [kind, setKind] = useState<'steps' | 'bom'>(intake.input === 'bom' ? 'bom' : 'steps');
  const [sheet, setSheet] = useState(sheetNow);
  const [header, setHeader] = useState(map?.headerRow ?? 1);
  const [hidden, setHidden] = useState(found.options.includeHidden === true);
  const [roles, setRoles] = useState<Record<number, string>>({});
  // A new reading: the form shows what was read.
  useLayoutEffect(() => {
    setKind(intake.input === 'bom' ? 'bom' : 'steps');
    setSheet(sheetNow);
    setHeader(map?.headerRow ?? 1);
    setHidden(found.options.includeHidden === true);
    setRoles({});
  }, [result]);

  const grid = grids.find((each) => each.sheet === sheet) ?? grids[0];
  const hiddenRows = grid?.hiddenRows.length ?? 0;
  const hiddenCols = grid?.hiddenCols.length ?? 0;
  const columns = map?.columns ?? [];
  const roleOf = (c: number, was: Role | null): string => roles[c] ?? was ?? NOT_USED;
  const choices = [{ value: NOT_USED, label: 'Not used' }, ...COLUMNS.filter((def) => (kind === 'steps' ? def.steps : def.bom)).map((def) => ({ value: def.role, label: def.heading }))];
  const options = (): ReadOptions => {
    const sameShape = map !== undefined && grid !== undefined && kind === map.input && sheet === sheetNow && header === map.headerRow;
    const chosen: ColumnMap | undefined = sameShape
      ? { ...map, columns: map.columns.map((column) => {
          const role = roleOf(column.c, column.role);
          const next = role === NOT_USED ? null : (role as Role);
          return next === column.role ? { ...column, unsure: false } : { ...column, role: next, by: 'author' as const, unsure: false };
        }) }
      : grid
        ? mapColumns(grid, { row: header, rows: 1 }, kind)
        : undefined;
    return { input: kind, ...(sheet !== '' ? { sheet } : {}), ...(hidden ? { includeHidden: true } : {}), ...(chosen ? { map: chosen } : {}) };
  };
  const stops = intake.notes.filter((note) => note.level === 'stop');
  // (What the screen itself says about the unused columns, with their headings, stands in for the note of the same kind that names none.)
  const onScreen = new Set((result.screenNotes ?? []).map((note) => note.code));
  // (The unused columns are said once, by the line that names them; the note of the same kind is not listed again under it.)
  const notes = intake.notes.filter((note) => note.level !== 'stop' && !onScreen.has(note.code));
  const unused = columns.filter((column) => roleOf(column.c, column.role) === NOT_USED && column.heading.trim() !== '').map((column) => column.heading);
  const left = intake.notes.filter((note) => note.code === 'ROW_SKIPPED' || note.code === 'ROW_HIDDEN').length;
  // The columns the tool is not sure of ("Please check") stand in a short block of their own, directly under the summary:
  // the author meets them with the top of the screen in view. The others are one folded section under it.
  const toCheck = columns.filter((column) => column.unsure);
  const sure = columns.filter((column) => !column.unsure);
  const firstUnsure = toCheck[0];
  const unsure = toCheck.length;
  // Folded until the author opens it. Null: the author has not opened or closed it.
  const [columnsOpen, setColumnsOpen] = useState<boolean | null>(null);
  const showColumns = columnsOpen ?? false;
  // The keyboard starts on "Continue" when nothing needs an answer, else on the first control marked "Please check". Only when the screen opens: after "Check these choices" it stays on that button.
  useLayoutEffect(() => {
    focusOn(stops.length > 0 ? 'found-title' : firstUnsure ? `found-col-${colLetter(firstUnsure.c)}` : 'found-continue', 'found-title');
  }, []);
  /** One column: its heading, two of its values, and the list of what it is used as. */
  const columnBlock = (column: (typeof columns)[number]) => {
    const letter = colLetter(column.c);
    const seen = grid && map ? examples(grid, map, column.c) : [];
    return (
      <div class="w-column" key={column.c} data-unsure={column.unsure ? 'true' : 'false'}>
        <p>
          Column {letter}, headed "{column.heading}".{seen.length > 0 ? ` For example: ${seen.join(', ')}.` : ' It has no values.'}
          {column.unsure && (
            <>
              {' '}
              <strong class="w-check">Please check</strong>
            </>
          )}
        </p>
        <Choice id={`found-col-${letter}`} label="Used as" value={roleOf(column.c, column.role)} options={choices} onChange={(value) => setRoles({ ...roles, [column.c]: value })} />
      </div>
    );
  };

  const rowChoices: { value: string; label: string }[] = [];
  if (grid) for (let r = 0; r < Math.min(30, grid.cells.length); r++) rowChoices.push({ value: String(rowNumber(grid, r)), label: `Row ${rowNumber(grid, r)}: ${rowPeek(grid, r)}` });

  return (
    <>
      <p id="found-sentence">
        This looks like {intake.input === 'bom' ? 'a parts list (BOM)' : 'a step spreadsheet'}: {many(intake.lines.length, 'part row', 'part rows')}
        {intake.file.sheet ? ` on sheet "${intake.file.sheet}"` : ''}
        {map ? `, headings on row ${map.headerRow}` : ''}.
      </p>
      <p id="found-summary" class="w-soft">
        {intake.input === 'bom' ? `${many(intake.lines.length, 'row', 'rows')} read as parts.` : `${many(intake.lines.length, 'row', 'rows')} read as ${many(intake.steps.length, 'step', 'steps')}.`} {left > 0 ? `${many(left, 'note says', 'notes say')} what was left out.` : 'Nothing was left out.'}
      </p>
      {intake.input === 'bom' && <p id="found-bom-note">{words.bomNoOrder()}</p>}
      {stops.map((note, index) => (
        <p key={index} class="w-note" role="alert">
          {note.message}
        </p>
      ))}
      {unsure > 0 && (
        <section class="w-tocheck" id="found-tocheck" aria-labelledby="found-tocheck-title">
          <h2 id="found-tocheck-title">{unsure === 1 ? 'One column to check' : `${unsure} columns to check`}</h2>
          <p class="w-soft">The tool is not sure what {unsure === 1 ? 'this column is' : 'these columns are'} used as. Choose, or leave it as it is.</p>
          {toCheck.map(columnBlock)}
        </section>
      )}

      <fieldset class="w-set" id="found-kind">
        <legend>This file is</legend>
        <label class="check-row">
          <input type="radio" name="found-kind" id="found-kind-steps" checked={kind === 'steps'} onChange={() => setKind('steps')} />
          <span>A step spreadsheet</span>
        </label>
        <label class="check-row">
          <input type="radio" name="found-kind" id="found-kind-bom" checked={kind === 'bom'} onChange={() => setKind('bom')} />
          <span>A parts list (BOM)</span>
        </label>
      </fieldset>
      {grids.length > 1 && <Choice id="found-sheet" label="Sheet" value={sheet} options={grids.map((each) => ({ value: each.sheet, label: each.sheet }))} onChange={setSheet} />}
      {rowChoices.length > 0 && <Choice id="found-header-row" label="Row that holds the headings" value={String(header)} options={rowChoices} onChange={(value) => setHeader(Number(value))} />}
      {(hiddenRows > 0 || hiddenCols > 0 || hidden) && (
        <label class="check-row">
          <input type="checkbox" id="found-hidden" checked={hidden} onChange={(event) => setHidden(event.currentTarget.checked)} />
          <span>
            Read the {[hiddenRows > 0 ? many(hiddenRows, 'hidden row', 'hidden rows') : null, hiddenCols > 0 ? many(hiddenCols, 'hidden column', 'hidden columns') : null].filter(Boolean).join(' and ') || 'hidden rows and columns'} too
          </span>
        </label>
      )}

      <details
        class="w-details"
        id="found-columns"
        open={showColumns}
        onToggle={(event) => {
          if (event.currentTarget.open !== showColumns) setColumnsOpen(event.currentTarget.open);
        }}
      >
        <summary id="found-columns-summary">
          {unsure > 0 ? `The other columns: ${sure.length}.` : `Columns: ${columns.length}.`} None needs checking.
        </summary>
        {/* (Drawn only while the section is open: a folded section holds nothing that could take the keyboard.) */}
        {showColumns && sure.map(columnBlock)}
      </details>

      <h2>Left out, and why</h2>
      <p id="found-unused">{unused.length > 0 ? `Not used and not kept: ${unused.join(', ')}.` : 'Every column is used.'}</p>
      {notes.length === 0 ? (
        <p>No row was left out.</p>
      ) : (
        <ul class="w-notes" id="found-notes">
          {notes.map((note, index) => (
            <li key={index}>
              {note.message}
              {note.at?.place ? <span class="w-soft"> ({note.at.place})</span> : null}
            </li>
          ))}
        </ul>
      )}

      <div class="w-row w-foot">
        <Btn id="found-back" onPress={() => writer.backFromFound()}>
          Back
        </Btn>
        <Btn
          id="found-check"
          onPress={() =>
            void writer.checkFound(options()).then((done) => {
              if (done) writer.say('The file was read again with these choices.');
            })
          }
        >
          Check these choices
        </Btn>
        <Btn
          id="found-continue"
          primary
          onPress={() =>
            void writer.checkFound(options()).then((done) => {
              if (done && writer.continueFound()) focusOn('card-title');
            })
          }
        >
          Continue
        </Btn>
      </div>
    </>
  );
}

function TextForm({ writer, found }: { writer: Writer; found: Found }) {
  const intake = found.result.intake;
  const stops = intake.notes.filter((note) => note.level === 'stop');
  const noSteps = intake.notes.some((note) => note.code === 'NO_STEPS_FOUND');
  const callouts = intake.steps.reduce((sum, step) => sum + step.callouts.length, 0);
  const notes = intake.notes.filter((note) => note.level !== 'stop');
  useLayoutEffect(() => {
    focusOn(noSteps ? 'found-every-paragraph' : stops.length > 0 ? 'found-title' : 'found-continue', 'found-title');
  }, []);
  return (
    <>
      <p id="found-sentence">
        This looks like a procedure: {many(intake.steps.length, 'numbered step', 'numbered steps')}, {many(callouts, 'warning, caution or note', 'warnings, cautions and notes')}, {many(intake.lines.length, 'part', 'parts')} picked out of the sentences.
      </p>
      {stops.map((note, index) => (
        <p key={index} class="w-note" role="alert">
          {note.message}
        </p>
      ))}
      {noSteps && (
        <Btn id="found-every-paragraph" onPress={() => void writer.checkFound({ ...found.options, everyParagraph: true })}>
          Treat every paragraph as a step
        </Btn>
      )}
      {intake.steps.length > 0 && (
        <>
          <h2>The steps</h2>
          <ol class="w-notes" id="found-steps">
            {intake.steps.map((step) => (
              <li key={step.key}>
                {step.title?.value ?? 'A step with no words'} <span class="w-soft">({step.at.place})</span>
              </li>
            ))}
          </ol>
        </>
      )}
      <h2>Left out, and why</h2>
      {notes.length === 0 ? (
        <p>Nothing was left out.</p>
      ) : (
        <ul class="w-notes" id="found-notes">
          {notes.map((note, index) => (
            <li key={index}>{note.message}</li>
          ))}
        </ul>
      )}
      <div class="w-row w-foot">
        <Btn id="found-back" onPress={() => writer.backFromFound()}>
          Back
        </Btn>
        <Btn
          id="found-continue"
          primary
          why={stops.length > 0 ? (stops[0]?.message ?? null) : null}
          onPress={() => {
            if (writer.continueFound()) focusOn('card-title');
          }}
        >
          Continue
        </Btn>
      </div>
    </>
  );
}

export function FoundScreen({ writer }: { writer: Writer }) {
  const found = writer.found.value;
  const again = writer.again.value;
  useLayoutEffect(() => {
    if (!found) focusOn('found-title');
  }, [found === null]);
  // Back, "Check these choices" and Continue rest at the foot of the page, so the top of the screen (what was read, and
  // the summary) is what the author sees on arrival, with the keyboard on Continue. Whatever takes the keyboard further
  // down is scrolled clear of them: the page is told how tall they are.
  const page = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const area = page.current;
    const foot = area?.querySelector<HTMLElement>(':scope > .w-foot');
    if (!area || !foot) return;
    const tell = () => {
      area.style.scrollPaddingBottom = `${Math.ceil(foot.getBoundingClientRect().height) + 8}px`;
    };
    tell();
    const watch = new ResizeObserver(tell);
    watch.observe(foot);
    return () => {
      watch.disconnect();
      area.style.scrollPaddingBottom = '';
    };
  }, [found === null, found?.result.intake.input]);
  return (
    <div class="step-card w-page" id="write-card" ref={page} data-page="found">
      <h1 id="found-title" tabIndex={-1}>
        {found ? 'What we found' : 'Read the file again'}
      </h1>
      {!found && (
        <>
          <p>The draft keeps only the columns you chose, so the file is needed again. Your decisions are carried over.</p>
          <FileControl writer={writer} again />
          <PasteControl writer={writer} />
          <div class="w-row w-foot">
            <Btn id="found-back" onPress={() => writer.backFromFound()}>
              Back
            </Btn>
          </div>
        </>
      )}
      {found && again && <p class="w-soft">Continue carries your decisions over to what was read now.</p>}
      {found && (found.result.intake.input === 'procedure' ? <TextForm writer={writer} found={found} /> : <TableForm writer={writer} found={found} />)}
    </div>
  );
}
