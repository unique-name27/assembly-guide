/**
 * "Find": the search box and the list of every part, as a dialog while building. Each row also
 * says which step fits the part. Enter on a row selects the part, closes the dialog and puts the
 * keyboard on "Show where it goes" in the selected-part card, so a part is found in two actions.
 */
import { useCallback } from 'preact/hooks';
import type { Engine } from '../engine/engine';
import type { Player } from '../player/controller';
import { closeDialog, DialogFrame } from './Dialogs';
import { wantFocus } from './focus';
import { WHERE_ID } from './PartDetails';
import { PartList } from './PartList';
import { guide } from './state';

export function FindDialog({ engine, player }: { engine: Engine; player: Player }) {
  const file = guide.value;
  const plan = player.plan.value;
  const extra = useCallback(
    (index: number): string => {
      const fit = plan?.fitAt[index];
      if (fit === undefined) return '';
      return fit < 0 ? 'Fitted from the start' : `Step ${fit + 1}`;
    },
    [plan],
  );
  return (
    <DialogFrame name="find" title="Find a part">
      {file && (
        <PartList
          engine={engine}
          file={file}
          extra={extra}
          onChoose={(id) => {
            closeDialog();
            engine.selectPart(id);
            wantFocus(WHERE_ID);
          }}
        />
      )}
    </DialogFrame>
  );
}
