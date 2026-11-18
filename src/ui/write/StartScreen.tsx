/**
 * Screen A, "Bring your file": one file control for a step spreadsheet, a parts list or a Word
 * procedure, a box for pasted text, the template, the examples, and the drafts kept in this
 * browser. A page of the panel, not a dialog: Escape does nothing here.
 */
import { signal } from '@preact/signals';
import { useState } from 'preact/hooks';
import { cardOfQuestion, targetOf, type Writer } from '../../author/controller';
import { readChosenFile } from '../../author/readFile';
import { showDialog } from '../Dialogs';
import { guideTitle } from '../labels';
import { Btn, focusOn, PickList } from './bits';

/** The draft "Delete…" is about (the dialog names it). */
export const deleteTarget = signal<{ id: string; name: string } | null>(null);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "14 Nov 14:32". */
export function whenWords(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return 'at a time that was not noted';
  return `${at.getDate()} ${MONTHS[at.getMonth()] ?? ''} ${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
}
export const needWords = (open: number): string => (open === 0 ? 'nothing needs you' : `${open} ${open === 1 ? 'thing needs' : 'things need'} you`);

/** The line about the two libraries that read Excel and Word files. */
export function ReadersLine({ writer }: { writer: Writer }) {
  const state = writer.readers.value;
  return (
    <p id="write-readers" class="w-soft">
      {state === 'loading'
        ? 'Loading the parts of this page that read Excel and Word files.'
        : state === 'ready'
          ? 'Ready. You can switch off the network now; this page keeps working.'
          : 'Ready for text and CSV files. The part that reads Excel or Word files did not load; it is tried again when you choose such a file.'}
    </p>
  );
}

/** The file control. `again`: the file of a draft is being chosen again. */
export function FileControl({ writer, again }: { writer: Writer; again?: boolean }) {
  const note = writer.startNote.value;
  return (
    <div class="w-field w-file">
      <label for="write-file">{again ? 'Choose the same file again, or a newer version of it' : 'Choose your file: a step spreadsheet, a parts list (BOM) or a Word procedure'}</label>
      <input
        type="file"
        id="write-file"
        accept=".xlsx,.csv,.tsv,.txt,.docx"
        aria-describedby={note?.under === 'file' ? 'write-file-note' : undefined}
        onChange={(event) => {
          const input = event.currentTarget;
          const file = input.files?.[0];
          if (!file) return;
          void readChosenFile(file)
            .then(({ bytes, name }) => writer.takeFile(bytes, name))
            .finally(() => {
              // The same file can be chosen again straight away.
              input.value = '';
            });
        }}
      />
      {note?.under === 'file' && (
        <p class="w-note" id="write-file-note" role="alert">
          {note.message}
        </p>
      )}
      {note?.under === 'file' && note.retry && (
        <Btn id="write-readers-retry" onPress={() => void writer.loadReaders(true).then(() => writer.say(writer.readersMissing().length === 0 ? 'Loaded. Choose your file again.' : 'It still did not load.'))}>
          Try loading it again
        </Btn>
      )}
    </div>
  );
}

export function PasteControl({ writer }: { writer: Writer }) {
  const [text, setText] = useState('');
  const note = writer.startNote.value;
  return (
    <div class="w-field w-wide">
      <label for="write-paste">Or paste the procedure as text</label>
      <textarea id="write-paste" rows={3} value={text} onInput={(event) => setText(event.currentTarget.value)} />
      <Btn id="write-use-text" why={text.trim() === '' ? 'Paste some text first.' : null} onPress={() => void writer.takeText(text)}>
        Read this text
      </Btn>
      {note?.under === 'paste' && text.trim() !== '' && (
        <p class="w-note" role="alert">
          {note.message}
        </p>
      )}
    </div>
  );
}

/**
 * Where the keyboard goes once "Open a draft file, or a finished guide file" has read a file. Opened:
 * the heading of the first thing that needs the author on the card now in sight (as "Next thing
 * that needs you" would), else the card's own heading. Not opened: the message that says why.
 */
function afterOpen(writer: Writer, opened: boolean): void {
  if (!opened) {
    if (writer.startNote.peek()?.under === 'open') focusOn(OPEN_NOTE_ID);
    return;
  }
  const now = writer.draft.peek();
  const open = writer.questions.peek();
  const card = writer.card.peek();
  const first = now ? open.find((question) => cardOfQuestion(now, question) === card) : undefined;
  if (now && first) focusOn(targetOf(now, open, first).focusId, 'card-title', true);
  else focusOn('card-title', 'write-title');
}

const OPEN_NOTE_ID = 'write-open-note';

export function StartScreen({ writer }: { writer: Writer }) {
  const model = writer.model.value;
  const drafts = writer.drafts.value;
  const note = writer.startNote.value;
  const [active, setActive] = useState(0);
  const at = Math.min(Math.max(0, drafts.length - 1), active);
  const chosen = drafts[at];
  const samples = writer.samples();
  const none = drafts.length === 0 ? 'No draft is kept in this browser yet.' : null;
  return (
    <div class="step-card w-page" id="write-card">
      <h1 id="write-title" tabIndex={-1}>
        Write the steps for {model ? (writer.guideName() ?? guideTitle(model.parts)) : 'this model'}
      </h1>
      <p id="write-does">The tool matches each row of your file to a part of the 3D model, asks you about the ones it is not sure of, and saves a guide file.</p>
      <div class="w-lead">
        <p>Your file is read here, on this computer. Nothing is sent anywhere.</p>
        <ReadersLine writer={writer} />
      </div>

      <FileControl writer={writer} />

      {/* Straight under the file control, and in the first view: the template to fill in, and the examples to try. The box for pasted text comes after them. */}
      <div class="w-group w-pair" role="group" aria-label="The step spreadsheet template">
        <Btn id="write-template-xlsx" onPress={() => writer.template('xlsx')} tells="Saves steps-template.xlsx to your computer.">
          Get the step spreadsheet template (Excel)
        </Btn>
        <Btn id="write-template-csv" onPress={() => writer.template('csv')} tells="Saves steps-template.csv to your computer.">
          Get the step spreadsheet template (CSV)
        </Btn>
      </div>

      {samples.length > 0 && (
        <div class="w-group w-flow" role="group" aria-label="Examples">
          <Btn id="write-sample-steps" onPress={() => void writer.takeSample('steps')}>
            Try the example step spreadsheet
          </Btn>
          <Btn id="write-sample-bom" onPress={() => void writer.takeSample('bom')}>
            Try the example parts list
          </Btn>
          <Btn id="write-sample-procedure" onPress={() => void writer.takeSample('procedure')}>
            Try the example procedure
          </Btn>
        </div>
      )}

      <details class="w-details" id="write-what">
        <summary>What can I bring?</summary>
        <p>A step spreadsheet gives the order, the parts, the tool, the torque and the warnings. You check the matches.</p>
        <p>A parts list (BOM) gives parts and quantities only. The order is a suggestion, and you write each instruction.</p>
        <p>A Word procedure or pasted text is read by patterns. You check every step.</p>
      </details>

      <PasteControl writer={writer} />

      <section class="w-section" aria-labelledby="write-drafts-title">
        <h2 id="write-drafts-title" tabIndex={-1}>
          Carry on with a draft
        </h2>
        <PickList
          id="write-drafts"
          label="Drafts kept in this browser"
          rows={drafts.map((draft) => ({ key: draft.id, title: draft.name, note: `saved ${whenWords(draft.savedAt)}, ${needWords(draft.open)}` }))}
          active={at}
          onActive={setActive}
          onEnter={(index) => {
            const draft = drafts[index];
            if (draft) void writer.openKept(draft.id);
          }}
        />
        <div class="w-row">
          <Btn id="draft-open" why={none} onPress={() => chosen && void writer.openKept(chosen.id)}>
            Open
          </Btn>
          <Btn id="draft-save" why={none} onPress={() => chosen && void writer.saveKept(chosen.id)}>
            Save as a file
          </Btn>
          <Btn
            id="draft-delete"
            why={none}
            onPress={() => {
              if (!chosen) return;
              deleteTarget.value = { id: chosen.id, name: chosen.name };
              showDialog('write-delete');
            }}
          >
            Delete…
          </Btn>
        </div>
        {note?.under === 'drafts' && (
          <p class="w-note" role="alert">
            {note.message}
          </p>
        )}
        <p class="w-soft">Drafts are kept in this browser. A browser can clear them; save a draft as a file to be safe.</p>
      </section>

      <div class="w-field w-file">
        <label for="write-open-draft">Open a draft file, or a finished guide file, to carry on</label>
        <input
          type="file"
          id="write-open-draft"
          accept=".json,application/json"
          aria-describedby={note?.under === 'open' ? OPEN_NOTE_ID : undefined}
          onChange={(event) => {
            const input = event.currentTarget;
            const file = input.files?.[0];
            if (!file) return;
            void file
              .text()
              .then((text) => {
                let value: unknown = null;
                try {
                  value = JSON.parse(text);
                } catch {
                  value = null;
                }
                return writer.openFile(value);
              })
              .then((opened) => afterOpen(writer, opened))
              .finally(() => {
                input.value = '';
              });
          }}
        />
        {note?.under === 'open' && (
          // (It takes the keyboard after a file was refused: see afterOpen.)
          <p class="w-note" id={OPEN_NOTE_ID} role="alert" tabIndex={-1}>
            {note.message}
          </p>
        )}
        {note?.under === 'open' && note.clash && (
          <div class="w-row">
            <Btn id="write-open-replace" onPress={() => void writer.openFile(note.clash?.value, 'replace').then((opened) => afterOpen(writer, opened))}>
              Replace the one here
            </Btn>
            <Btn id="write-open-both" onPress={() => void writer.openFile(note.clash?.value, 'both').then((opened) => afterOpen(writer, opened))}>
              Keep both
            </Btn>
          </div>
        )}
      </div>

      {writer.hasPublished() && (
        <Btn
          id="write-from-published"
          onPress={() => {
            if (writer.fromPublished()) focusOn('card-title');
          }}
        >
          Start from the steps this model already has
        </Btn>
      )}
      <Btn id="write-leave" onPress={() => writer.leave()}>
        Back to the model
      </Btn>
    </div>
  );
}
