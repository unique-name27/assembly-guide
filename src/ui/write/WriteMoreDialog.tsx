/**
 * "More" (called "Menu" where the head of the panel is one row, and it then also holds Steps,
 * To do, Preview, Undo and Finish): About this guide, the file, saved drafts, the names that
 * were matched by hand, the single keys and their switch, and the way back to the model.
 */
import { useState } from 'preact/hooks';
import type { Writer } from '../../author/controller';
import type { Player } from '../../player/controller';
import { closeDialog, DialogFrame, showDialog } from '../Dialogs';
import { Btn, Field, focusOn } from './bits';
import { SavedLine, savedWords } from './ReviewPanel';

export const WRITE_KEYS: [string, string][] = [
  ['N', 'Next card'],
  ['B', 'The card before'],
  ['T', 'Next thing that needs you'],
  ['S', 'Steps'],
  ['D', 'To do'],
  ['P', 'Preview'],
  ['/', 'The search box of "Choose the part", when it is open'],
  ['Ctrl+Z', 'Undo (outside a text box)'],
  ['Alt+Arrow Up, Alt+Arrow Down', 'Move the step earlier or later, on its title and in Steps'],
  ['Esc', 'Leave "Choose the part", "Which ones" or "Edit the words" without changing anything; else close a dialog; else clear the selection'],
];

function About({ writer }: { writer: Writer }) {
  const draft = writer.draft.value;
  const [title, setTitle] = useState(draft?.title ?? '');
  const [minutes, setMinutes] = useState(draft?.about.minutes !== undefined ? String(draft.about.minutes) : '');
  const [people, setPeople] = useState(draft?.about.people !== undefined ? String(draft.about.people) : '');
  const [intro, setIntro] = useState(draft?.about.intro ?? '');
  const [notes, setNotes] = useState<Record<string, string>>({});
  if (!draft) return null;
  const tools = Object.entries(draft.tools);
  const number = (text: string): number | null | undefined => (text.trim() === '' ? null : Number.isFinite(Number(text)) && Number(text) > 0 ? Number(text) : undefined);
  const badNumber = number(minutes) === undefined || number(people) === undefined || (people.trim() !== '' && !Number.isInteger(Number(people)));
  return (
    <fieldset class="w-set" id="about-guide">
      <legend>About this guide</legend>
      <Field id="about-title" label="Name of the guide" value={title} onInput={setTitle} wide />
      <Field id="about-minutes" label="Minutes it takes" value={minutes} onInput={setMinutes} type="number" />
      <Field id="about-people" label="People needed" value={people} onInput={setPeople} type="number" />
      <Field id="about-intro" label="Opening sentences" value={intro} onInput={setIntro} rows={3} wide />
      {tools.map(([key, tool], index) => (
        <Field key={key} id={`about-tool-${index + 1}`} label={`An extra line for the tool "${tool.name}"`} value={notes[key] ?? tool.note ?? ''} onInput={(value) => setNotes({ ...notes, [key]: value })} wide />
      ))}
      <Btn
        id="about-use"
        why={badNumber ? 'Minutes and people must be numbers above 0, or empty.' : null}
        onPress={() => {
          const changed = Object.entries(notes).filter(([key, note]) => (draft.tools[key]?.note ?? '') !== note.trim());
          const same = title.trim() === draft.title && (number(minutes) ?? undefined) === draft.about.minutes && (number(people) ?? undefined) === draft.about.people && intro.trim() === (draft.about.intro ?? '');
          writer.actMany(
            [...(same ? [] : [{ type: 'about' as const, title, minutes: number(minutes) ?? null, people: number(people) ?? null, intro }]), ...changed.map(([key, note]) => ({ type: 'tool-note' as const, key, note }))],
            'About this guide was changed.',
          );
        }}
      >
        Use these
      </Btn>
    </fieldset>
  );
}

export function WriteMoreDialog({ writer, player, lists }: { writer: Writer; player: Player; lists: boolean }) {
  const draft = writer.draft.value;
  const settings = player.settings.value;
  const [persist, setPersist] = useState('');
  const open = writer.questions.value.length;
  const undo = writer.undoLabel.value;
  return (
    <DialogFrame name="write-more" title={lists ? 'Menu' : 'More'}>
      <div class="more w-dialog">
        {lists && (
          <div class="more-lists w-menu-lists" role="group" aria-label="Lists and tools">
            <button type="button" id="write-steps" data-first-focus onClick={() => showDialog('write-outline')}>
              Steps
            </button>
            <button type="button" id="write-todo" onClick={() => showDialog('write-todo')}>
              To do ({open})
            </button>
            <button
              type="button"
              id="write-preview"
              onClick={() => {
                closeDialog();
                void writer.preview();
              }}
            >
              Preview
            </button>
            <button
              type="button"
              id="write-undo"
              aria-disabled={undo === null ? 'true' : undefined}
              aria-describedby="write-undo-what"
              onClick={(event) => {
                if (undo === null) event.preventDefault();
                else writer.undo();
              }}
            >
              Undo
            </button>
            <button type="button" id="write-finish" onClick={() => showDialog('write-finish')}>
              Finish
            </button>
            <p class="w-undo" id="write-undo-what">
              {undo === null ? 'Nothing to undo yet.' : `Undo takes back: ${undo}`}
            </p>
          </div>
        )}
        {lists && <SavedLine writer={writer} />}
        {/* Where the window is not tall the head of the review gives its two quiet lines up to the card: they are said here. */}
        {!lists && draft && (
          <div class="w-kept" id="more-kept">
            <p id="more-saved">{savedWords(writer)}</p>
            <p id="more-undo-what">{undo === null ? 'Nothing to undo yet.' : `Undo takes back: ${undo}`}</p>
          </div>
        )}
        {draft && <About key={draft.id} writer={writer} />}
        <div class="w-more">
          <Btn
            id="more-read-again"
            why={draft?.intake ? null : 'This draft was not made from a file.'}
            onPress={() => {
              closeDialog();
              writer.readAgain();
              focusOn('found-title');
            }}
          >
            Read the file again
          </Btn>
          <Btn id="more-save-draft" tells="It holds the wording of your instructions. Treat it like the original." onPress={() => writer.saveDraft()}>
            Save the draft as a file
          </Btn>
          <Btn
            id="more-open-draft"
            tells="Goes to the first screen, where a draft file can be opened. This draft stays in the list."
            onPress={() => {
              closeDialog();
              writer.startOver();
              focusOn('write-open-draft', 'write-title');
            }}
          >
            Open a draft file
          </Btn>
          <Btn
            id="more-start-again"
            tells="This draft stays in the list of drafts."
            onPress={() => {
              closeDialog();
              writer.startOver();
              focusOn('write-title');
            }}
          >
            Start again with another file
          </Btn>
          <Btn
            id="more-persist"
            onPress={() => {
              const storage = (globalThis as { navigator?: { storage?: { persist?: () => Promise<boolean> } } }).navigator?.storage;
              if (!storage?.persist) {
                setPersist('This browser cannot be asked. Save a draft as a file to be safe.');
                return;
              }
              void storage.persist().then(
                (kept) => setPersist(kept ? 'This browser says it will not clear the drafts by itself.' : 'This browser would not promise. Save a draft as a file to be safe.'),
                () => setPersist('This browser would not promise. Save a draft as a file to be safe.'),
              );
            }}
          >
            Ask this browser not to clear drafts
          </Btn>
          <p class="w-soft" id="more-persist-said" role="status">
            {persist}
          </p>
        </div>

        <section class="w-section" aria-labelledby="more-aliases">
          <h3 id="more-aliases">Names you matched</h3>
          {!draft || draft.aliases.length === 0 ? (
            <p class="w-soft">No name is remembered in this draft.</p>
          ) : (
            <ul class="w-notes">
              {draft.aliases.map((alias, index) => (
                <li key={alias.said}>
                  "{alias.said}" means {alias.to.cad ?? alias.to.pn ?? 'a part of the model'}{' '}
                  <Btn id={`more-alias-${index + 1}-remove`} cls="w-inline" onPress={() => writer.act({ type: 'drop-alias', said: alias.said })}>
                    Remove
                  </Btn>
                </li>
              ))}
            </ul>
          )}
        </section>

        <fieldset class="more-settings">
          <legend>Settings</legend>
          <label class="check-row">
            <input type="checkbox" id="write-single-keys" checked={settings.singleKeys} onChange={(event) => player.setSingleKeys(event.currentTarget.checked)} />
            <span>
              Single-key shortcuts
              <span class="soft"> The keys in the list below. Tab, Enter and Space always work. No single key settles anything.</span>
            </span>
          </label>
        </fieldset>
        <section class="more-keys" aria-labelledby="write-keys-list">
          <h3 id="write-keys-list" tabIndex={-1}>
            Keys{settings.singleKeys ? '' : ' (single keys switched off)'}
          </h3>
          <dl>
            {WRITE_KEYS.map(([key, does]) => (
              <div key={key}>
                <dt>
                  <kbd>{key}</kbd>
                </dt>
                <dd>{does}</dd>
              </div>
            ))}
          </dl>
        </section>
        <button
          type="button"
          id="write-leave"
          class="leave"
          onClick={() => {
            closeDialog();
            writer.leave();
          }}
        >
          Back to the model
        </button>
      </div>
    </DialogFrame>
  );
}
