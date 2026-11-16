/**
 * The searchable list of every part: the way to select a part without a pointer. The list is one
 * Tab stop; arrow keys, Home and End move through it, Enter selects, and "/" jumps to the search
 * box. In "Look around" it is in the panel; while building it is the Find dialog, where each row
 * also says which step fits the part.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Engine } from '../engine/engine';
import type { PartEntry, PartsFile } from '../schema/parts';
import { focusSheetHandle } from './focus';
import { CLASS_LABEL, partTitle } from './labels';
import { useListKeys } from './listbox';
import { guideLoad, lookName, narrow, report, selectedId, sheetOpen, windowSize } from './state';

export const SEARCH_ID = 'part-search';

function matches(part: PartEntry, words: string[], extra: string): boolean {
  const text = `${part.name ?? ''} ${part.pn ?? ''} ${part.inst ?? ''} ${CLASS_LABEL[part.class]} ${part.id} ${extra}`.toLowerCase();
  return words.every((word) => text.includes(word));
}

/** The second line of a row: whatever tells this part from others with the same name. */
function partDetail(part: PartEntry): string {
  const title = partTitle(part);
  return [part.pn, part.inst && part.inst !== title ? part.inst : null, CLASS_LABEL[part.class]].filter(Boolean).join(' · ');
}

export interface PartListProps {
  engine: Engine;
  file: PartsFile;
  /** More words for a row, after its own (which step fits the part). The search looks in them too. */
  extra?: (index: number) => string;
  /** Called with the part a person chose, in place of the list's own way of selecting it. */
  onChoose?: (id: string) => void;
}

export function PartList({ engine, file, extra, onChoose }: PartListProps) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const selected = selectedId.value;
  // (A row's height follows the look's lettering and the window's width: both are measured again below.)
  const drawnFor = `${lookName.value}|${windowSize.value.width}`;

  const all = useMemo(() => file.parts.map((part, index) => ({ part, extra: extra ? extra(index) : '' })), [file, extra]);
  const rows = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return words.length ? all.filter((row) => matches(row.part, words, row.extra)) : all;
  }, [all, query]);
  const tabStop = Math.min(active, Math.max(rows.length - 1, 0));

  // On a narrow screen the list is a sheet over the 3D view, so choosing a part puts the sheet
  // away and the part is seen at once. That hides the row (or the search box) that had the
  // keyboard, so the keyboard goes to the sheet's handle: the next Enter brings the list back.
  const choose = (id: string) => {
    if (onChoose) {
      onChoose(id);
      return;
    }
    engine.selectPart(id);
    if (!narrow.value) return;
    focusSheetHandle();
    sheetOpen.value = false;
  };

  const rowButton = (index: number) => listRef.current?.querySelector<HTMLButtonElement>(`[data-row="${index}"]`) ?? null;
  const focusRow = (index: number) => {
    const clamped = Math.max(0, Math.min(rows.length - 1, index));
    setActive(clamped);
    rowButton(clamped)?.focus();
  };

  // A part picked in the 3D view becomes the list's Tab stop and scrolls into sight.
  useEffect(() => {
    const index = rows.findIndex((row) => row.part.id === selected);
    if (index < 0) return;
    setActive(index);
    rowButton(index)?.scrollIntoView({ block: 'nearest' });
  }, [selected, rows]);

  // The list's floor: the search box and two whole rows. In the panel of a wide window the list never
  // gets less than that, whatever stands open under it ("Model check", "Guide check": those scroll
  // inside what is left, see app.css). Measured on the rows as they are drawn, not taken from a fixed height.
  // (Measured again when the checks of the model and of its steps arrive: a section that must be fixed takes the line of the hint under the search box.)
  const checks = `${guideLoad.value.state}|${report.value ? 'report' : 'none'}`;
  useLayoutEffect(() => {
    const section = sectionRef.current;
    const list = listRef.current;
    if (!section) return;
    const first = list?.firstElementChild;
    const second = first?.nextElementSibling ?? first;
    if (!list || !first || !second) {
      section.style.removeProperty('--parts-floor');
      return;
    }
    const rows = second.getBoundingClientRect().bottom - first.getBoundingClientRect().top;
    const above = list.getBoundingClientRect().top - section.getBoundingClientRect().top;
    const floor = Math.ceil(above + (parseFloat(getComputedStyle(list).paddingTop) || 0) + rows) + 2;
    if (section.style.getPropertyValue('--parts-floor') !== `${floor}px`) section.style.setProperty('--parts-floor', `${floor}px`);
  }, [drawnFor, rows, checks]);

  // Letters belong to the search box, so the list takes no type-ahead.
  const onListKey = useListKeys({ count: rows.length, active: tabStop, move: focusRow, leaveUp: () => searchRef.current?.focus() });

  const onSearchKey = (event: KeyboardEvent) => {
    if (event.key === 'ArrowDown' && rows.length) {
      event.preventDefault();
      focusRow(tabStop);
    } else if (event.key === 'Enter' && rows[0]) {
      event.preventDefault();
      choose(rows[0].part.id);
    } else if (event.key === 'Escape' && query) {
      event.preventDefault(); // the first Escape empties the box; the next one clears the selection (or closes the dialog)
      setQuery('');
    }
  };

  return (
    <section class="parts" aria-label="Parts" ref={sectionRef}>
      <div class="search">
        <label for={SEARCH_ID}>Search parts</label>
        <input
          id={SEARCH_ID}
          ref={searchRef}
          type="search"
          placeholder="Name, number or kind  ( / )"
          autocomplete="off"
          spellcheck={false}
          value={query}
          onInput={(event) => {
            setQuery(event.currentTarget.value);
            setActive(0);
          }}
          onKeyDown={onSearchKey}
        />
        {/* The hint is left out on a narrow screen, where every line costs a row of the list. */}
        <p class="count" role="status" data-hint={query ? 'false' : 'true'}>
          {query ? `${rows.length} of ${file.parts.length} parts` : 'Select a part here or in the 3D view'}
        </p>
      </div>
      {rows.length === 0 ? (
        <p class="empty">No parts match "{query}". Try a shorter word or a part number.</p>
      ) : (
        <ul class="part-list" ref={listRef} onKeyDown={onListKey}>
          {rows.map(({ part, extra: more }, index) => (
            <li key={part.id}>
              <button
                type="button"
                class="part-row"
                data-row={index}
                data-part={part.id}
                tabIndex={index === tabStop ? 0 : -1}
                aria-current={part.id === selected ? 'true' : undefined}
                onFocus={() => setActive(index)}
                onClick={() => choose(part.id)}
              >
                <span class="part-name">{partTitle(part)}</span>
                <span class="part-detail">{[partDetail(part), more].filter(Boolean).join(' · ')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
