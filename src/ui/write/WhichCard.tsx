/**
 * "Which ones": which of the model's parts a row means, when the model has more than the row
 * wants. Groups first (the parts that hold down the same thing, or touch the same thing), then
 * the parts one by one, nearest first. With "These go in a set order" the ticked parts are put
 * in order with Move up and Move down. In place of the card's content; nothing is dragged.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { rowsOfCard, type Writer } from '../../author/controller';
import { groupsOf, nearestFree } from '../../ingest/clusters';
import type { MarkOptions } from '../../author/picture';
import { words } from '../../author/words';
import { partWhere } from '../labels';
import { Btn, Field, focusOn, setFallback, TickList, type TickRow } from './bits';
import { movedInOrder, toggled } from './ticklist';

const many = (n: number, one: string, several: string): string => `${n} ${n === 1 ? one : several}`;

export function WhichCard({ writer, rowKey, ordered: startOrdered, back }: { writer: Writer; rowKey: string; ordered: boolean; back: string }) {
  const draft = writer.draft.value;
  const model = writer.model.value;
  const view = writer.view();
  const row = draft?.rows.find((each) => each.key === rowKey);
  const kind = row?.use?.as === 'parts' ? view?.index.byId.get(row.use.kind) : undefined;
  const pieceKey = (piece: unknown): string => JSON.stringify(piece);
  const start = useMemo<number[]>(() => {
    if (!row || row.use?.as !== 'parts' || !kind) return [];
    const at = new Map(kind.pieces.map((piece, index) => [pieceKey(piece), index]));
    return row.use.pieces.map((piece) => at.get(pieceKey(piece)) ?? -1).filter((index) => index >= 0);
  }, [rowKey]);
  const [chosen, setChosen] = useState<number[]>(start);
  const [ordered, setOrdered] = useState(startOrdered || (row?.numbered ?? false));
  const [orderWords, setOrderWords] = useState(row?.order ?? '');
  const [activePart, setActivePart] = useState(0);
  const [said, setSaid] = useState('');
  /** "One by one" is open: a press on one of these parts in the picture then ticks or unticks it. */
  const [oneByOne, setOneByOne] = useState(startOrdered || (row?.numbered ?? false));
  const onPick = useRef<(id: string) => boolean>(() => false);
  useEffect(() => {
    if (!oneByOne) return;
    writer.picture.takeClicks((id) => onPick.current(id));
    return () => writer.picture.takeClicks(null);
  }, [oneByOne]);
  /** What this card marked last in the picture: what "Show in the picture" brings into view. */
  const marked = useRef<{ ids: string[]; options: MarkOptions } | null>(null);
  const [canShow, setCanShow] = useState(false);
  /** The list whose highlighted row the picture shows; null while it shows the parts chosen so far. */
  const [lit, setLit] = useState<'groups' | 'parts' | null>(null);
  /** What the picture marks as the card opens, and when "These go in a set order" changes. Set while the card is drawn. */
  const firstMark = useRef<((move: boolean) => void) | null>(null);
  useLayoutEffect(() => {
    focusOn('which-title');
    // The parts already chosen if there are any, else the first group; brought into view once (a jump under reduced motion).
    firstMark.current?.(true);
  }, []);
  // In a set order the picture numbers the chosen parts: it shows all of them, in their order, after every change.
  const orderKey = `${ordered ? 'order' : 'none'}:${ordered ? chosen.join(',') : ''}`;
  const firstOrder = useRef(orderKey);
  useLayoutEffect(() => {
    if (firstOrder.current === orderKey) return;
    firstOrder.current = orderKey;
    firstMark.current?.(false);
  }, [orderKey]);
  const cancel = () => {
    const to = writer.closeSub();
    if (to) focusOn(to, 'card-title');
  };
  if (!draft || !model || !view || !row || !kind) {
    return (
      <div class="w-sub" id="which-card">
        <h2 id="which-title" tabIndex={-1}>
          Which ones
        </h2>
        <p>This row has no part yet. Choose a part for it first.</p>
        <Btn id="which-cancel" onPress={cancel}>
          Cancel
        </Btn>
      </div>
    );
  }
  const { parts } = model;
  const total = kind.pieces.length;
  const want = row.want;
  /** Who else holds a piece: the name of the row, and where it stands. */
  const holder = (piece: number): string | null => {
    for (const part of kind.partsOf[piece] ?? []) {
      const key = view.taken.get(part);
      if (key === undefined || key === row.key) continue;
      const other = view.rows.get(key);
      const at = view.stepOf.get(key);
      return `used by "${other?.name ?? 'another row'}"${at === undefined ? '' : at < 0 ? ', arrives fitted' : `, step ${at + 1}`}`;
    }
    return null;
  };
  /** The part ids of each of these pieces: a ready-built piece of several parts is one piece, with one ring. */
  const listsOf = (pieces: readonly number[]): string[][] => pieces.map((piece) => (kind.partsOf[piece] ?? []).map((part) => parts.parts[part]?.id ?? '').filter((id) => id !== '')).filter((list) => list.length > 0);
  /** Marks these pieces in the picture (the camera stays), and remembers them for "Show in the picture". */
  const mark = (pieces: readonly number[], what: string, numbered = false) => {
    const lists = listsOf(pieces);
    const ids = lists.flat();
    const options: MarkOptions = { what, pieces: lists, ...(numbered ? { numbered: true } : {}) };
    marked.current = ids.length > 0 ? { ids, options } : null;
    setCanShow(ids.length > 0);
    if (ids.length > 0) writer.picture.mark(ids, options);
    else writer.picture.clear();
  };
  const groups = groupsOf(kind, parts);
  const groupRows: (TickRow & { pieces: number[]; all: number[] })[] = groups.map((group, index) => {
    const free = group.pieces.filter((piece) => holder(piece) === null);
    const hostRow = group.host !== null ? view.taken.get(group.host) : undefined;
    const hostName = hostRow !== undefined ? view.rows.get(hostRow)?.name : undefined;
    const label = group.why === 'holds' && hostName ? `${group.pieces.length} that hold down ${hostName}` : group.label;
    const takenBy = free.length === 0 ? (holder(group.pieces[0] ?? -1) ?? 'used by another row') : undefined;
    // (The key names the parts of the group that are free, so that a group is the same row whatever its place in the list.)
    return { key: `g${index}:${free.join(',')}`, title: label, ...(takenBy !== undefined ? { taken: takenBy } : free.length < group.pieces.length ? { note: `${group.pieces.length - free.length} of them used by another row` } : {}), pieces: free, all: group.pieces };
  });
  firstMark.current = (move) => {
    const first = groupRows[0];
    if (ordered) {
      mark(chosen, words.markedInOrder, true);
      setLit(null);
    } else if (chosen.length > 0) {
      mark(chosen, words.markedChosen);
      setLit(null);
    } else if (first) {
      mark(first.all, first.title);
      setLit('groups');
    } else {
      mark(kind.pieces.map((_, piece) => piece), row.name || kind.cad || '');
      setLit(null);
    }
    if (move && marked.current) writer.picture.frame(marked.current.ids, marked.current.options.pieces);
  };
  const tickedGroups = new Set(groupRows.filter((group) => group.pieces.length > 0 && group.pieces.every((piece) => chosen.includes(piece))).map((group) => group.key));

  // One by one: the free parts nearest the step's other parts first, then the parts another row holds.
  const stepAt = view.stepOf.get(row.key);
  const others = stepAt !== undefined && stepAt >= 0 ? (draft.steps[stepAt]?.rows ?? []).filter((key) => key !== row.key) : draft.fitted.filter((key) => key !== row.key);
  // (Not the case, or anything else that spans the whole machine: every part touches it, so "nearest to it" says nothing, and each row would read "0 mm away".)
  const spansAll = (part: number): boolean => {
    const entry = parts.parts[part];
    return !!entry && /^(spans the whole|across the whole)/i.test(partWhere(entry, parts));
  };
  const around = others
    .flatMap((key) => {
      const other = view.rows.get(key);
      return other ? view.partsOf(other) : [];
    })
    .filter((part) => !spansAll(part));
  const takenParts = new Set<number>();
  kind.partsOf.forEach((indices, piece) => {
    if (holder(piece) !== null) indices.forEach((part) => takenParts.add(part));
  });
  const near = nearestFree(kind, around, takenParts, parts);
  const nameOf = (piece: number): string => kind.inst[piece] ?? `part ${piece + 1}`;
  const whereOf = (piece: number): string => {
    const first = parts.parts[kind.partsOf[piece]?.[0] ?? -1];
    return first ? partWhere(first, parts) : '';
  };
  // How far each is from the other parts of its card. Left out when it would say nothing: no other part to measure from, or every one of them touching (the card holds the case, and each reads "0 mm away").
  const tellsFar = around.length > 0 && near.some((each) => Math.round(each.mm) > 0);
  // (A part that touches one of them says so in words, not as "0 mm away".)
  const farWords = (mm: number): string => (Math.round(mm) === 0 ? 'touches another part of this card' : `${Math.round(mm)} mm away`);
  const freeRows: (TickRow & { piece: number })[] = near.map((each) => ({ key: `p${each.piece}`, piece: each.piece, title: nameOf(each.piece), note: [whereOf(each.piece), tellsFar ? farWords(each.mm) : null].filter(Boolean).join(', ') }));
  const takenRows: (TickRow & { piece: number })[] = kind.pieces.map((_, piece) => piece).filter((piece) => holder(piece) !== null).map((piece) => ({ key: `p${piece}`, piece, title: nameOf(piece), taken: holder(piece) ?? '' }));
  const partRows: (TickRow & { piece: number })[] = ordered ? chosen.map((piece, index) => ({ key: `p${piece}`, piece, title: nameOf(piece), note: whereOf(piece), number: index + 1 })) : [...freeRows, ...takenRows];
  const tickedParts = new Set(chosen.map((piece) => `p${piece}`));

  const count = chosen.length;
  const differs = want !== null && count !== want;
  const status = `${many(count, 'part', 'parts')} chosen.${want !== null ? ` Your file says ${want}.` : ' Your file gives no quantity.'}`;
  const why = count === 0 ? 'Choose at least one.' : !differs ? null : count < (want ?? 0) ? `Choose ${(want ?? 0) - count} more.` : `Take ${count - (want ?? 0)} away.`;
  const change = (next: number[], what: string) => {
    setChosen(next);
    const line = `${what} ${many(next.length, 'part', 'parts')} chosen${want !== null ? ` of the ${want} your file says` : ''}.`;
    setSaid(line);
    writer.say(line);
  };
  const speak = (line: string) => {
    setSaid(line);
    writer.say(line);
  };
  // A press on a part while "One by one" is open: the same as Space on its row of the list.
  onPick.current = (id) => {
    const part = view.ids.partOfId.get(id);
    const piece = part === undefined ? -1 : kind.partsOf.findIndex((indices) => indices.includes(part));
    if (piece < 0) {
      speak(words.pickOther());
      return true;
    }
    const taken = holder(piece);
    if (taken !== null) {
      speak(words.pickRefused(nameOf(piece), taken));
      return true;
    }
    const next = toggled(chosen, piece);
    setChosen(next);
    speak(chosen.includes(piece) ? words.pickTaken(nameOf(piece), next.length, want) : words.pickAdded(nameOf(piece), next.length, want));
    return true;
  };
  const rowTitle = `row-${rowsOfCard(draft, writer.card.value).indexOf(row.key) + 1}-title`;
  const finish = (setQty: boolean) => {
    const pieces = chosen.map((piece) => kind.pieces[piece] ?? '');
    setFallback(rowTitle);
    if (setQty) {
      writer.actMany(
        [
          { type: 'set-qty', row: row.key, qty: count },
          { type: 'pieces', row: row.key, pieces, ...(ordered ? { ordered: true, ...(orderWords.trim() !== '' ? { orderWords } : {}) } : {}) },
        ],
        `${many(count, 'part', 'parts')} chosen for "${row.name}". The row now asks for ${count}.`,
      );
    } else writer.act({ type: 'pieces', row: row.key, pieces, ...(ordered ? { ordered: true, ...(orderWords.trim() !== '' ? { orderWords } : {}) } : {}) });
    writer.closeSub();
    focusOn(back, rowTitle);
  };
  const activePiece = partRows[Math.min(Math.max(0, partRows.length - 1), activePart)]?.piece;
  return (
    <div
      class="w-sub"
      id="which-card"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        cancel();
      }}
    >
      <h2 id="which-title" tabIndex={-1}>
        {want !== null ? `Which ${want} of the ${total}?` : `Which of the ${total}?`}
      </h2>
      <p class="w-from">
        For: {row.name || row.pn || 'this row'}. In the CAD file: {kind.cad ?? 'a part with no name'}.
      </p>
      <h3 id="which-groups-title">By what they hold or touch</h3>
      <TickList
        id="which-groups"
        label="Groups of these parts"
        rows={groupRows}
        ticked={tickedGroups}
        lit={lit === 'groups'}
        onActive={(index) => {
          const group = groupRows[index];
          if (!group) return;
          mark(group.all, group.title);
          setLit('groups');
        }}
        onRefused={(group) => writer.say(`These cannot be ticked: ${group.taken ?? 'used by another row'}.`)}
        onToggle={(key) => {
          const group = groupRows.find((each) => each.key === key);
          if (!group) return;
          const on = tickedGroups.has(key);
          const next = on ? chosen.filter((piece) => !group.pieces.includes(piece)) : [...chosen, ...group.pieces.filter((piece) => !chosen.includes(piece))];
          change(next, on ? `Taken away: ${group.title}.` : `Added: ${group.title}.`);
        }}
      />
      <details class="w-details" id="which-one-by-one" open={ordered ? true : undefined} onToggle={(event) => setOneByOne(event.currentTarget.open)}>
        <summary>One by one</summary>
        <p class="w-soft">Tick them in this list. With a mouse or a finger, a press on one of these parts in the picture ticks it too.</p>
        <TickList
          id="which-parts"
          label={ordered ? 'The chosen parts, in order' : 'Every one of these parts'}
          rows={partRows}
          ticked={tickedParts}
          lit={lit === 'parts'}
          onActive={(index) => {
            setActivePart(index);
            const each = partRows[index];
            if (!each) return;
            // (In a set order the picture keeps all the chosen parts, with their numbers: the row's own number says which one it is.)
            if (ordered) mark(chosen, words.markedInOrder, true);
            else mark([each.piece], each.title);
            setLit('parts');
          }}
          onRefused={(each) => writer.say(`This one cannot be ticked: ${each.taken ?? 'used by another row'}.`)}
          onToggle={(key) => {
            const piece = Number(key.slice(1));
            change(toggled(chosen, piece), chosen.includes(piece) ? `Taken away: ${nameOf(piece)}.` : `Added: ${nameOf(piece)}.`);
          }}
        />
        {want !== null && !ordered && (
          <Btn id="which-nearest" why={near.length < want ? `Only ${near.length} of these are not used by another row.` : null} onPress={() => change(near.slice(0, want).map((each) => each.piece), `The nearest ${want} were taken.`)}>
            Take the nearest {want}
          </Btn>
        )}
      </details>
      <div class="w-row">
        <Btn id="which-show" why={canShow ? null : 'Nothing is marked in the picture yet.'} tells="Brings the marked parts into view: the row with the pointer, or what is chosen so far." onPress={() => marked.current && writer.picture.show(marked.current.ids, marked.current.options)}>
          Show in the picture
        </Btn>
      </div>
      <label class="check-row">
        <input type="checkbox" id="which-ordered" checked={ordered} onChange={(event) => setOrdered(event.currentTarget.checked)} />
        <span>
          These go in a set order
          <span class="soft"> The picture then numbers them. Put the ticked parts in order with Move up and Move down.</span>
        </span>
      </label>
      {ordered && (
        <>
          <div class="w-row">
            <Btn
              id="which-up"
              why={activePiece === undefined ? 'Tick the parts first.' : chosen.indexOf(activePiece) <= 0 ? 'It is the first.' : null}
              onPress={() => {
                if (activePiece === undefined) return;
                const next = movedInOrder(chosen, activePiece, -1);
                setChosen(next);
                setActivePart(next.indexOf(activePiece));
                writer.say(`${nameOf(activePiece)} is now number ${next.indexOf(activePiece) + 1} of ${next.length}.`);
              }}
            >
              Move up
            </Btn>
            <Btn
              id="which-down"
              why={activePiece === undefined ? 'Tick the parts first.' : chosen.indexOf(activePiece) >= chosen.length - 1 ? 'It is the last.' : null}
              onPress={() => {
                if (activePiece === undefined) return;
                const next = movedInOrder(chosen, activePiece, 1);
                setChosen(next);
                setActivePart(next.indexOf(activePiece));
                writer.say(`${nameOf(activePiece)} is now number ${next.indexOf(activePiece) + 1} of ${next.length}.`);
              }}
            >
              Move down
            </Btn>
            <span class="w-soft" id="which-moving">
              {activePiece !== undefined ? `Moves ${nameOf(activePiece)}, number ${chosen.indexOf(activePiece) + 1}.` : ''}
            </span>
          </div>
          <Field id="which-order-words" label="The order in words" value={orderWords} onInput={setOrderWords} rows={2} wide />
        </>
      )}
      <div class="w-foot-area">
      <p id="which-status" class="w-status">
        {status}
        <span class="visually-hidden"> {said}</span>
      </p>
      <div class="w-row w-foot">
        <Btn id="which-cancel" onPress={cancel}>
          Cancel
        </Btn>
        <Btn id="which-use" primary why={why} onPress={() => finish(false)}>
          Use {count === 1 ? 'this 1' : `these ${count}`}
        </Btn>
        {differs && count > 0 && (
          <Btn id="which-change" onPress={() => finish(true)}>
            Change the row to {count}
          </Btn>
        )}
      </div>
      </div>
    </div>
  );
}
