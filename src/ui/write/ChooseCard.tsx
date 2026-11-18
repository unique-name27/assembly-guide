/**
 * "Choose the part": in place of the card's content, so the picture stays in view. A search box
 * and one list: the candidates first ("Close", then "Possible"), then every other part of the
 * model. Moving through the list marks that part in the picture; the camera does not move.
 * Enter on a row is "Use this part". Escape or Cancel changes nothing.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { rowsOfCard, type Writer } from '../../author/controller';
import { sourceWord, words } from '../../author/words';
import type { Kind } from '../../ingest/kinds';
import { partWhere } from '../labels';
import { stepSide } from '../state';
import { Btn, focusOn, PickList, setFallback, type PickRow } from './bits';
import { ownWords } from './RowBlock';

interface Entry {
  /** A kind's id, or "g:" and a group id. */
  id: string;
  title: string;
  note: string;
  heading?: string;
  /** Part ids, to mark and show. */
  ids: string[];
  /** The same by pieces: one list per piece (a ready-built piece of several parts is one, with one ring). */
  pieces: string[][];
  /** How many of it the model has. */
  count: number;
  /** The row that already uses it. */
  usedBy: string | null;
  /** For a part inside a ready-built piece: the piece that is taken instead. */
  whole: string | null;
  words: string;
}

export function ChooseCard({ writer, rowKey, back }: { writer: Writer; rowKey: string; back: string }) {
  const draft = writer.draft.value;
  const model = writer.model.value;
  const view = writer.view();
  const [query, setQuery] = useState('');
  const [subs, setSubs] = useState(false);
  const [active, setActive] = useState(0);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState('');
  /** What a press on a part does while picking is on; always the newest (it reads the list as it is now). */
  const onPick = useRef<(id: string) => boolean>(() => false);
  useEffect(() => {
    if (!picking) return;
    writer.picture.takeClicks((id) => onPick.current(id));
    return () => writer.picture.takeClicks(null);
  }, [picking]);
  const row = draft?.rows.find((each) => each.key === rowKey);
  useLayoutEffect(() => {
    focusOn('choose-search');
  }, []);

  const entries = useMemo<Entry[]>(() => {
    if (!draft || !model || !view || !row) return [];
    const { parts, kinds } = model;
    const idsOf = (indices: readonly number[]): string[] => indices.map((part) => parts.parts[part]?.id ?? '').filter((id) => id !== '');
    const usedBy = (indices: readonly number[]): string | null => {
      for (const part of indices) {
        const key = view.taken.get(part);
        if (key !== undefined && key !== rowKey) return key;
      }
      return null;
    };
    const usedWords = (key: string | null): string => {
      if (key === null) return '';
      const at = view.stepOf.get(key);
      const name = view.rows.get(key)?.name ?? '';
      return at === undefined ? '' : at < 0 ? `used by "${name}", which arrives fitted` : `used by step ${at + 1}: ${name}`;
    };
    const entryOf = (kind: Kind, heading?: string, score?: number | null): Entry => {
      const indices = kind.partsOf.flat();
      const first = parts.parts[indices[0] ?? -1];
      const inst = kind.inst.filter((each): each is string => each !== null);
      const built = kind.inside ? view.index.byId.get(kind.inside) : undefined;
      const used = usedBy(indices);
      const note = [
        kind.pn,
        `${kind.pieces.length} in the model`,
        first ? partWhere(first, parts) : null,
        inst.length > 0 ? `${inst.slice(0, 3).join(', ')}${inst.length > 3 ? ` and ${inst.length - 3} more` : ''}` : null,
        built ? `part of ${built.cad ?? 'a ready-built piece'}, which comes ready built: the whole piece is used` : kind.level === 'built' ? 'comes ready built' : null,
        score !== undefined && score !== null ? `${Math.round(score * 100)} in 100 by name` : null,
        usedWords(used) || null,
      ]
        .filter(Boolean)
        .join(' · ');
      const title = kind.cad ?? 'A part with no name in the CAD file';
      return { id: kind.id, title, note, ...(heading ? { heading } : {}), ids: idsOf(indices), pieces: kind.partsOf.map(idsOf).filter((list) => list.length > 0), count: kind.pieces.length, usedBy: used, whole: kind.inside, words: `${title} ${kind.pn ?? ''} ${inst.join(' ')} ${kind.names.flat().join(' ')}`.toLowerCase() };
    };
    const out: Entry[] = [];
    const seen = new Set<string>();
    const candidates = row.match.candidates.map((candidate) => ({ candidate, kind: view.index.byId.get(candidate.kind) })).filter((each): each is { candidate: (typeof row.match.candidates)[number]; kind: Kind } => each.kind !== undefined);
    const close = candidates.filter((each) => each.candidate.score === null || each.candidate.score >= 0.5);
    const possible = candidates.filter((each) => !close.includes(each));
    close.forEach((each, index) => {
      out.push(entryOf(each.kind, index === 0 ? 'Close' : undefined, each.candidate.score));
      seen.add(each.kind.id);
    });
    possible.forEach((each, index) => {
      out.push(entryOf(each.kind, index === 0 ? 'Possible' : undefined, each.candidate.score));
      seen.add(each.kind.id);
    });
    let first = true;
    for (const kind of kinds) {
      if (seen.has(kind.id)) continue;
      // ("Every other part" only when candidates stand above it; with none, these are simply every part.)
      out.push(entryOf(kind, first ? (seen.size > 0 ? 'Every other part of the model' : 'Every part of the model') : undefined));
      first = false;
    }
    if (subs) {
      view.index.groups.forEach((group, index) => {
        const title = `${group.cad ?? group.inst ?? 'A sub-assembly with no name'}`;
        out.push({ id: group.id, title, note: `a sub-assembly of ${group.parts.length} parts, taken as one ready-built piece${usedWords(usedBy(group.parts)) ? ` · ${usedWords(usedBy(group.parts))}` : ''}`, ...(index === 0 ? { heading: 'Sub-assemblies' } : {}), ids: idsOf(group.parts), pieces: [idsOf(group.parts)].filter((list) => list.length > 0), count: 1, usedBy: usedBy(group.parts), whole: null, words: `${title} ${group.inst ?? ''}`.toLowerCase() });
      });
    }
    return out;
  }, [draft, model, rowKey, subs]);

  const wanted = query.trim().toLowerCase().split(/\s+/).filter((word) => word !== '');
  const shownEntries = wanted.length === 0 ? entries : entries.filter((entry) => wanted.every((word) => entry.words.includes(word)));
  const at = Math.min(Math.max(0, shownEntries.length - 1), active);
  const chosen = shownEntries[at];
  // The picture shows the row with the highlight from the start: the top row when the card opens
  // and after every change of the search text (and the same row again when the list itself
  // changes). The camera stays. With nothing listed, nothing is marked, and the page says so.
  const latest = useRef(chosen);
  latest.current = chosen;
  useLayoutEffect(() => {
    const entry = latest.current;
    if (entry) writer.picture.mark(entry.ids, { what: entry.title, pieces: entry.pieces });
    else writer.picture.clear();
  }, [query, entries]);
  // Where the panel stands under the picture (a phone), the picture has just become a strip: the
  // marked part is brought into it, once, as the card opens. Beside the picture the camera stays.
  useEffect(() => {
    const entry = latest.current;
    if (entry && !stepSide.peek()) writer.picture.frame(entry.ids, entry.pieces);
  }, []);
  if (!draft || !model || !view || !row) return null;
  const rows: PickRow[] = shownEntries.map((entry) => ({ key: entry.id, title: entry.title, note: entry.note, ...(wanted.length === 0 && entry.heading ? { heading: entry.heading } : {}) }));
  const line = view.lines.get(row.key);
  const mark = (index: number) => {
    setActive(index);
    const entry = shownEntries[index];
    if (entry) writer.picture.mark(entry.ids, { what: entry.title, pieces: entry.pieces });
  };
  // "Pick it in the picture": a press on a part puts the highlight on that part in the list. The
  // author still presses "Use this part". A part inside a ready-built piece picks the piece.
  onPick.current = (id) => {
    const part = view.ids.partOfId.get(id);
    const kind = part === undefined ? undefined : model.kinds[view.index.ofPart[part] ?? -1];
    const index = kind ? entries.findIndex((entry) => entry.id === kind.id) : -1;
    const entry = entries[index];
    if (!kind || !entry) {
      setPicked(words.pickNothing());
      writer.say(words.pickNothing());
      return true;
    }
    // The whole list again: the part that was pressed may have been filtered away.
    setQuery('');
    setActive(index);
    writer.picture.mark(entry.ids, { what: entry.title, pieces: entry.pieces });
    const inner = part === undefined ? undefined : model.kinds[view.index.insideOfPart[part] ?? -1];
    const line = inner && inner.id !== kind.id ? words.pickedWhole(inner.cad ?? 'This part', entry.title, entry.count) : words.picked(entry.title, entry.count);
    setPicked(line);
    writer.say(line);
    // The row comes into view inside the list (the list alone scrolls: the card, and the keyboard, stay where they are).
    window.setTimeout(() => {
      const list = document.getElementById('choose-list');
      const at = document.getElementById(`choose-list-row-${index + 1}`);
      if (!list || !at) return;
      const box = list.getBoundingClientRect();
      const rowBox = at.getBoundingClientRect();
      if (rowBox.top < box.top || rowBox.bottom > box.bottom) list.scrollTop += rowBox.top - box.top - 8;
    }, 0);
    return true;
  };
  const cancel = () => {
    const to = writer.closeSub();
    if (to) focusOn(to, 'card-title');
  };
  const use = (index: number) => {
    const entry = shownEntries[index];
    if (!entry) return;
    const rowTitle = `row-${rowsOfCard(draft, writer.card.peek()).indexOf(row.key) + 1}-title`;
    setFallback(rowTitle);
    if (entry.id.startsWith('g:')) writer.act({ type: 'bind-group', row: row.key, group: entry.id });
    else writer.act({ type: 'bind', row: row.key, kind: entry.whole ?? entry.id });
    const after = writer.draft.peek()?.rows.find((each) => each.key === row.key);
    const open = writer.questions.peek().find((question) => question.row === row.key);
    // Fewer are wanted than the model has, and nothing is offered: "Which ones" follows straight away.
    if (after?.use?.as === 'parts' && after.use.pieces.length === 0 && open?.code === 'ROW_WHICH') writer.openSub({ kind: 'which', row: row.key, ordered: false, back });
    else {
      writer.closeSub();
      focusOn(back, rowTitle);
    }
  };
  const goto = chosen?.usedBy ?? null;
  return (
    <div
      class="w-sub"
      id="choose-card"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        cancel();
      }}
    >
      <h2 id="choose-title" tabIndex={-1}>
        Choose the part for: {row.name || row.pn || 'this row'}
      </h2>
      {line && (
        <p class="w-from">
          {words.heading.from(sourceWord(draft?.intake))}: {line.at.place}: <q>{ownWords(line)}</q>
        </p>
      )}
      <div class="w-field w-wide">
        <label for="choose-search">Name, number or what it is called in the CAD file</label>
        <input
          id="choose-search"
          type="search"
          autocomplete="off"
          value={query}
          onInput={(event) => {
            setQuery(event.currentTarget.value);
            setActive(0);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' && shownEntries.length > 0) {
              event.preventDefault();
              mark(at);
              document.getElementById(`choose-list-row-${at + 1}`)?.focus();
            }
          }}
        />
      </div>
      <p class="w-soft" id="choose-count" role="status">
        {shownEntries.length === 0 ? 'No part of the model matches these words.' : `${shownEntries.length} ${shownEntries.length === 1 ? 'part' : 'parts'} listed.`}
        {shownEntries.length > 0 && <span class="w-keys-hint"> Arrow down goes to the list; Enter on a row uses it.</span>}
      </p>
      <PickList id="choose-list" label="Parts of the model" rows={rows} active={at} onActive={mark} onEnter={use} onLeaveUp={() => document.getElementById('choose-search')?.focus()} />
      <label class="check-row">
        <input type="checkbox" id="choose-subs" checked={subs} onChange={(event) => setSubs(event.currentTarget.checked)} />
        <span>Sub-assemblies too</span>
      </label>
      <div class="w-row">
        <Btn id="choose-show" why={chosen ? null : 'No part is listed.'} onPress={() => chosen && writer.picture.show(chosen.ids, { what: chosen.title, pieces: chosen.pieces })}>
          Show in the picture
        </Btn>
        <Btn
          id="choose-goto"
          why={goto === null ? 'No step uses this part yet.' : null}
          onPress={() => {
            if (goto === null) return;
            const to = writer.goToRow(goto);
            if (to) focusOn(to.focusId);
          }}
        >
          Go to the step that uses it
        </Btn>
        <Btn
          id="choose-pick"
          pressed={picking}
          tells="With a mouse or a finger: press a part in the picture and the list goes to it."
          onPress={() => {
            setPicking(!picking);
            setPicked('');
            writer.say(picking ? words.pickOff() : words.pickOn());
          }}
        >
          Pick it in the picture
        </Btn>
      </div>
      <p class="w-status w-picked" id="choose-picked" role="status">
        {picked}
      </p>
      <div class="w-row w-foot">
        <Btn id="choose-cancel" onPress={cancel}>
          Cancel
        </Btn>
        <Btn id="choose-use" primary why={chosen ? null : 'No part is listed.'} onPress={() => use(at)}>
          Use this part
        </Btn>
      </div>
    </div>
  );
}
