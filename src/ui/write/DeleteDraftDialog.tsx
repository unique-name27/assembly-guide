/**
 * "Delete…": names the draft and asks once. It is the only action in "Write the steps" that Undo
 * cannot take back, so the way to keep the draft as a file stands first.
 */
import type { Writer } from '../../author/controller';
import { closeDialog, DialogFrame } from '../Dialogs';
import { Btn, focusOn } from './bits';
import { deleteTarget } from './StartScreen';

export function DeleteDraftDialog({ writer }: { writer: Writer }) {
  const target = deleteTarget.value;
  return (
    <DialogFrame name="write-delete" title="Delete a draft">
      <div class="w-dialog">
        <p id="delete-question">{target ? `Delete "${target.name}" from this browser? It cannot be brought back.` : 'No draft was chosen.'}</p>
        <Btn id="delete-save-first" why={target ? null : 'No draft was chosen.'} tells="Saves the draft to your computer. It then stays in this browser too, until you delete it." onPress={() => target && void writer.saveKept(target.id)}>
          Save it as a file first
        </Btn>
        <Btn
          id="delete-yes"
          why={target ? null : 'No draft was chosen.'}
          onPress={() => {
            if (!target) return;
            closeDialog();
            void writer.removeKept(target.id).then(() => focusOn('write-drafts-title', 'write-title'));
          }}
        >
          Delete
        </Btn>
        <Btn id="delete-keep" onPress={() => closeDialog()}>
          Keep it
        </Btn>
      </div>
    </DialogFrame>
  );
}
