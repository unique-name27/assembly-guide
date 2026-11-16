/**
 * Three ways a draft meets something that already exists:
 *
 *   draftFromGuide   a finished guide.json opens as a draft whose rows are all done. Every field
 *                    this tool has no control for is carried, so saving it again loses nothing.
 *   carryDecisions   the author's file was read again: decisions on rows that did not change are
 *                    kept, changed and new rows are open again.
 *   recheckModel     the model was converted again: rows whose parts are gone, or are no longer
 *                    the same kind of part, are open again. Nothing is ever pointed somewhere else.
 */
import type { Intake, IntakeLine } from '../ingest/intake';
import { kindIndex, kindsOf, seenOf } from '../ingest/kinds';
import { ownOf } from '../ingest/table';
import type { GuideFile } from '../schema/guide';
import type { PartsFile } from '../schema/parts';
import { DRAFT_KIND, DRAFT_VERSION, newDraft, type DraftFile, type DraftRow, type DraftStep, type DraftTorque } from './draft';
import { matchRow, settle } from './settle';
import { idsOf, makeView, piecesParts } from './view';

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);

/** What is left of an object once the fields this tool handles are taken out. `handled` names them; a nested group names its own. */
function remainder(value: Obj, handled: Readonly<Record<string, true | Readonly<Record<string, unknown>>>>): Obj | undefined {
  const out: Obj = {};
  for (const [key, each] of Object.entries(value)) {
    const how = Object.hasOwn(handled, key) ? handled[key] : undefined;
    if (how === true) continue;
    if (how !== undefined && isObj(each)) {
      const inner = remainder(each, how as Readonly<Record<string, true | Readonly<Record<string, unknown>>>>);
      if (inner) out[key] = inner;
      continue;
    }
    out[key] = each;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

const END = { on: true, label: true } as const;
const ITEM = { use: true, qty: true, numbered: true, order: true, move: { from: true }, cable: { from: END, to: END } } as const;
const STEP = { id: true, section: true, title: true, text: true, way: true, items: true, at: true, before: true, tools: true, torque: true, checks: true } as const;

/** A finished guide as a draft whose rows are all done. `buildGuide` on it gives the same guide back, key for key. */
export function draftFromGuide(guide: GuideFile, parts: PartsFile, seed: { id: string; now: string }): DraftFile {
  const kinds = kindsOf(parts);
  const index = kindIndex(kinds);
  const ids = idsOf(parts);
  const rows: DraftRow[] = [];
  const rowOfBinding = new Map<string, DraftRow>();
  let n = 0;
  for (const [key, binding] of Object.entries(guide.bindings)) {
    if (key.startsWith('_') || typeof binding !== 'object' || binding === null) continue;
    n += 1;
    const carry = remainder(binding as unknown as Obj, { name: true, pn: true, found: true, pieces: true, noShape: true });
    let use: NonNullable<DraftRow['use']>;
    let isCable = false;
    if ('pieces' in binding) {
      const indices = piecesParts(binding.pieces, ids);
      const first = indices[0];
      const piece = binding.pieces[0];
      const group = binding.pieces.length === 1 && typeof piece === 'string' && !ids.partOfId.has(piece) ? index.groups.find((each) => each.group === piece) : undefined;
      const kind = first !== undefined ? kinds[index.ofPart[first] ?? -1] : undefined;
      isCable = kind?.class === 'cable';
      use = { as: 'parts', kind: group ? group.id : (kind?.id ?? 'k:unknown'), pieces: binding.pieces, how: 'author', which: 'author', offered: false, seen: seenOf(parts, indices) };
    } else use = { as: 'noShape', qty: binding.noShape.qty, ...(binding.noShape.unit !== undefined ? { unit: binding.noShape.unit } : {}) };
    const row: DraftRow = {
      key: `a:${n}`,
      bindingKey: key,
      name: binding.name,
      pn: binding.pn ?? null,
      pnFrom: binding.pn !== undefined ? 'file' : null,
      found: binding.found ?? null,
      said: { ...(binding.pn !== undefined ? { pn: binding.pn } : {}), name: binding.name },
      want: use.as === 'parts' ? use.pieces.length : use.as === 'noShape' ? use.qty : null,
      match: { band: 'none', candidates: [], tie: false, question: 'ROW_NO_MATCH' },
      use,
      by: 'author',
      numbered: false,
      order: null,
      orderAnswered: true,
      from: null,
      cable: null,
      // 'cable': a cable with a shape that a step uses as a plain part is the author's choice, not a question.
      edited: isCable ? ['use', 'cable'] : ['use'],
      ...(carry ? { carry: { binding: carry } } : {}),
    };
    rows.push(row);
    rowOfBinding.set(key, row);
  }
  const rowKeyOf = (binding: string): string | null => rowOfBinding.get(binding)?.key ?? null;

  const placed = new Set<string>();
  const steps: DraftStep[] = guide.steps.map((step) => {
    const stepRows: string[] = [];
    for (const item of step.items) {
      let row = rowOfBinding.get(item.use);
      if (!row) continue;
      if (placed.has(row.key)) {
        // Something with no shape that a second step uses again: a row of its own under the same name.
        n += 1;
        row = { ...row, key: `a:${n}` };
        delete row.carry;
        rows.push(row);
      }
      placed.add(row.key);
      const at = rows.indexOf(row);
      const carry = remainder(item as unknown as Obj, ITEM);
      const numbered = item.numbered === true;
      const next: DraftRow = {
        ...row,
        said: { ...row.said, ...(item.qty !== undefined ? { qty: item.qty } : {}) },
        numbered,
        // An order in words on an item that is not numbered is carried as it is: the builder would put it in the step's details.
        order: numbered ? (item.order ?? null) : null,
        from: item.cable ? null : (item.move?.from ?? null),
        cable: item.cable ? { from: { row: rowKeyOf(item.cable.from.on), label: item.cable.from.label }, to: { row: rowKeyOf(item.cable.to.on), label: item.cable.to.label } } : null,
        edited: item.cable ? row.edited.filter((field) => field !== 'cable') : row.edited,
      };
      const itemCarry: Obj = { ...(carry ?? {}), ...(!numbered && item.order !== undefined ? { order: item.order } : {}) };
      if (Object.keys(itemCarry).length > 0) next.carry = { ...(row.carry ?? {}), item: itemCarry };
      rows[at] = next;
      if (rowOfBinding.get(item.use) === row) rowOfBinding.set(item.use, next);
      stepRows.push(next.key);
    }
    const carry = remainder(step as unknown as Obj, STEP);
    const torque: DraftTorque[] = (step.torque ?? []).map((each) => {
      const extra = remainder(each as unknown as Obj, { value: true, unit: true, on: true, note: true });
      return { value: each.value, unit: each.unit, row: each.on !== undefined ? rowKeyOf(each.on) : null, ...(each.note !== undefined ? { note: each.note } : {}), at: null, ...(extra ? { carry: extra } : {}) };
    });
    return {
      id: step.id,
      from: null,
      origin: 'author',
      confirmed: true,
      ...(step.section !== undefined ? { section: step.section } : {}),
      title: step.title,
      ...(step.text !== undefined ? { text: step.text } : {}),
      ...(step.way !== undefined ? { way: step.way } : {}),
      rows: stepRows,
      at: (step.at ?? []).map(rowKeyOf).filter((key): key is string => key !== null),
      before: [...(step.before ?? [])],
      tools: [...(step.tools ?? [])],
      torque,
      checks: [...(step.checks ?? [])],
      edited: [],
      ...(carry ? { carry } : {}),
    };
  });

  const tools: DraftFile['tools'] = {};
  for (const [key, tool] of Object.entries(guide.meta.tools)) {
    if (key.startsWith('_') || typeof tool !== 'object' || tool === null) continue;
    const carry = remainder(tool as unknown as Obj, { name: true, note: true });
    tools[key] = { name: tool.name, ...(tool.note !== undefined ? { note: tool.note } : {}), at: [], ...(carry ? { carry } : {}) };
  }
  const callouts: DraftFile['callouts'] = {};
  for (const [key, callout] of Object.entries(guide.callouts)) {
    if (key.startsWith('_') || typeof callout !== 'object' || callout === null) continue;
    const carry = remainder(callout as unknown as Obj, { level: true, text: true });
    callouts[key] = { level: callout.level, text: callout.text, at: [], ...(carry ? { carry } : {}) };
  }
  const top = remainder(guide as unknown as Obj, { v: true, id: true, title: true, builtFor: true, meta: { minutes: true, people: true, intro: true, tools: true }, callouts: true, bindings: true, base: true, unlisted: true, steps: true });

  const draft: DraftFile = {
    kind: DRAFT_KIND,
    draftV: DRAFT_VERSION,
    id: seed.id,
    rev: 0,
    savedAt: seed.now,
    name: guide.title.trim() !== '' ? guide.title : 'A finished guide',
    for: { guideId: parts.id, sha256: parts.source.sha256, parts: parts.parts.length },
    title: guide.title,
    about: {
      ...(guide.meta.minutes !== undefined ? { minutes: guide.meta.minutes } : {}),
      ...(guide.meta.people !== undefined ? { people: guide.meta.people } : {}),
      ...(guide.meta.intro !== undefined ? { intro: guide.meta.intro } : {}),
    },
    intake: null,
    rows,
    steps,
    fitted: guide.base.map(rowKeyOf).filter((key): key is string => key !== null),
    fittedConfirmed: true,
    restFitted: guide.unlisted === 'fitted',
    tools,
    callouts,
    aliases: [],
    answered: {},
    ...(top ? { carry: top } : {}),
  };
  return settle(draft, { parts, kinds });
}

const sameSaid = (a: DraftRow['said'], b: DraftRow['said']): boolean => a.pn === b.pn && a.name === b.name && a.qty === b.qty;
const saidSign = (said: DraftRow['said']): string => JSON.stringify([said.pn ?? null, said.name ?? null, said.qty ?? null]);
const noteSign = (note: { code: string; message: string }, line: string, step: string): string => `${note.code}|${line}|${step}|${note.message}`;

/**
 * The cells of a line, other than number, name and quantity, that a row's decisions rest on: the
 * CAD name, "not in the 3D model" (and what one of them comes in), "arrives fitted", and the four
 * cable cells. When one of them changed, what was decided about the row no longer stands.
 */
function decidingCells(line: IntakeLine | undefined): string {
  if (!line) return '(no line)';
  const cable = line.cable;
  return JSON.stringify([line.cadName?.value ?? null, line.noShape !== undefined, line.unit?.value ?? null, line.fitted !== undefined, cable?.fromPart?.value ?? null, cable?.fromLabel?.value ?? null, cable?.toPart?.value ?? null, cable?.toLabel?.value ?? null]);
}

/**
 * Pairs what the file holds now with what it held before, by what is written and not by where it
 * stands: a row that was deleted or added above moves every row below it to another row number,
 * and that must not cost the author every decision. `passes` are tried in order; each gives a
 * signature for the old and for the new thing (null: not in this pass). Things that say the same
 * are told apart by where they stand: when the file has as many of them as it had, the first is
 * the first and the second the second (so a row deleted above them changes nothing); when it has
 * more or fewer, one at the same key comes first, then the others in the order of the file. A pass
 * marked `unique` pairs only when one old and one new thing are left with that signature.
 */
function pairUp<Old extends { key: string }, New extends { key: string }>(olds: readonly Old[], news: readonly New[], passes: readonly { old: (each: Old) => string | null; now: (each: New) => string | null; how: 'key-then-order' | 'key-only' | 'unique' }[]): Map<string, Old> {
  const pairOf = new Map<string, Old>();
  const used = new Set<string>();
  for (const pass of passes) {
    const groups = new Map<string, Old[]>();
    for (const each of olds) {
      if (used.has(each.key)) continue;
      const sign = pass.old(each);
      if (sign === null) continue;
      const list = groups.get(sign);
      if (list) list.push(each);
      else groups.set(sign, [each]);
    }
    const left = news.filter((each) => !pairOf.has(each.key));
    const take = (each: New, found: Old | undefined): void => {
      if (!found) return;
      pairOf.set(each.key, found);
      used.add(found.key);
    };
    if (pass.how === 'unique') {
      const counts = new Map<string, number>();
      for (const each of left) {
        const sign = pass.now(each);
        if (sign !== null) counts.set(sign, (counts.get(sign) ?? 0) + 1);
      }
      for (const each of left) {
        const sign = pass.now(each);
        const group = sign !== null ? groups.get(sign) : undefined;
        if (sign !== null && counts.get(sign) === 1 && group?.length === 1) take(each, group[0]);
      }
      continue;
    }
    if (pass.how === 'key-then-order') {
      const mine = new Map<string, New[]>();
      for (const each of left) {
        const sign = pass.now(each);
        if (sign === null) continue;
        const list = mine.get(sign);
        if (list) list.push(each);
        else mine.set(sign, [each]);
      }
      for (const [sign, list] of mine) {
        const group = groups.get(sign);
        if (group && group.length === list.length) list.forEach((each, at) => take(each, group[at]));
      }
    }
    for (const each of left) {
      if (pairOf.has(each.key)) continue;
      const sign = pass.now(each);
      take(each, sign !== null ? groups.get(sign)?.find((other) => other.key === each.key && !used.has(other.key)) : undefined);
    }
    if (pass.how === 'key-only') continue;
    for (const each of left) {
      if (pairOf.has(each.key)) continue;
      const sign = pass.now(each);
      take(each, sign !== null ? groups.get(sign)?.find((other) => !used.has(other.key)) : undefined);
    }
  }
  return pairOf;
}

/**
 * The file was read again. A row is found again by what it says (its number, name and quantity and
 * the step it stands in), and by its row number only to tell equal rows apart. Every decision on a
 * row whose whole line is unchanged is kept. A row whose number, name, quantity, CAD name, "not in
 * the 3D model", "arrives fitted" or cable ends changed is open again. On a kept row, what the file
 * says now about where it is found, the side it comes in from and the tightening order is taken,
 * unless the author changed that field. A kept row that stands in another step now, and whose parts
 * were a choice among more of the same kind, keeps its kind of part and is asked "which ones" again.
 * New rows are open; rows no longer in the file are kept as left out, under a key of their own, and
 * stay so at every later reading. Rows the author added or split off stand where they stood.
 *
 * `kept`: rows whose decisions all stand. `reopened`: rows the file had that need the author again.
 * `added`: rows the file did not have. `gone`: rows that are no longer in the file (counted once,
 * at the reading they went).
 */
export function carryDecisions(old: DraftFile, intake: Intake, parts: PartsFile): { draft: DraftFile; kept: number; reopened: number; added: number; gone: number } {
  const kinds = kindsOf(parts);
  const index = kindIndex(kinds);
  const fresh = newDraft(intake, parts, { id: old.id, now: old.savedAt, name: old.name });
  const oldLines = new Map((old.intake?.lines ?? []).map((line) => [line.key, line]));
  const newLines = new Map(intake.lines.map((line) => [line.key, line]));
  const oldTitles = new Map((old.intake?.steps ?? []).map((step) => [step.key, step.title?.value ?? '']));
  const newTitles = new Map(intake.steps.map((step) => [step.key, step.title?.value ?? '']));
  const standsIn = (line: IntakeLine | undefined, titles: Map<string, string>): string => (!line ? '' : line.step === null ? (line.fitted ? '(arrives fitted)' : '') : `step: ${titles.get(line.step) ?? ''}`);

  // ---- which row of the file is which row of the draft ----
  const fileRows = old.rows.filter((row) => !row.key.startsWith('a:'));
  const pairOf = pairUp(fileRows, fresh.rows, [
    // The same number, name and quantity in the same step. (Two rows that say the same are told apart by their row number, never by
    // their other cells: when two such rows swap their cable ends, each is asked about again.)
    { old: (row) => `${saidSign(row.said)}|${standsIn(oldLines.get(row.key), oldTitles)}`, now: (row) => `${saidSign(row.said)}|${standsIn(newLines.get(row.key), newTitles)}`, how: 'key-then-order' },
    // The same number, name and quantity at the same row number (the step's instruction was rewritten).
    { old: (row) => saidSign(row.said), now: (row) => saidSign(row.said), how: 'key-only' },
    // The same number, name and quantity, when the file has it once and had it once.
    { old: (row) => saidSign(row.said), now: (row) => saidSign(row.said), how: 'unique' },
    // The same row number: a row that changed.
    { old: () => '', now: () => '', how: 'key-only' },
  ]);
  /** Where a row of the old draft is now: its new key, or null when it is no longer in the file. Rows added by hand keep their key. */
  const nowAt = new Map<string, string>();
  for (const [key, before] of pairOf) nowAt.set(before.key, key);
  const rowNow = (key: string | null): string | null => (key === null ? null : key.startsWith('a:') ? key : (nowAt.get(key) ?? null));
  const endsNow = (cable: NonNullable<DraftRow['cable']>): NonNullable<DraftRow['cable']> => ({ from: { ...cable.from, row: rowNow(cable.from.row) }, to: { ...cable.to, row: rowNow(cable.to.row) } });

  // ---- which step of the file is which: by its instruction first, by its place only to tell equal ones apart or when the instruction was rewritten ----
  const stoodIn = (step: { key: string }): string | null => {
    for (const line of intake.lines) {
      if (line.step !== step.key) continue;
      const before = pairOf.get(line.key);
      const was = before ? oldLines.get(before.key)?.step : undefined;
      if (was !== undefined && was !== null) return was;
    }
    return null;
  };
  const stepPair = pairUp(old.intake?.steps ?? [], intake.steps, [
    { old: (step) => step.title?.value ?? '', now: (step) => step.title?.value ?? '', how: 'key-then-order' },
    // An instruction that was rewritten: the step its rows stood in, then the step at the same place, then the one step left over.
    { old: (step) => step.key, now: stoodIn, how: 'key-then-order' },
    { old: () => '', now: () => '', how: 'key-only' },
    { old: () => '', now: () => '', how: 'unique' },
  ]);
  const stepNowAt = new Map<string, string>();
  for (const [key, before] of stepPair) stepNowAt.set(before.key, key);
  /** True when a row of the file stands in another step than it did (or went into a step, or out of one): by the steps' own pairing, not by their numbers. */
  const movedStep = (was: IntakeLine | undefined, line: IntakeLine | undefined): boolean => {
    if (intake.input === 'bom' || !was || !line) return false;
    return (was.step === null ? null : (stepNowAt.get(was.step) ?? '(gone)')) !== line.step;
  };

  let kept = 0;
  let reopened = 0;
  let added = 0;
  /** Kept rows whose "which ones" was opened again because the row moved to another step: counted once the tool has settled what it may. */
  const whichAgain: string[] = [];
  /** Rows the file had that say something else now. */
  const changedAgain: string[] = [];
  const taken = new Set<string>();
  /** Rows that went out of the file at an earlier reading and were kept as left out. One that says what a new row says is that row, back in the file. */
  const wentOut = old.rows.filter((row) => row.key.startsWith('a:') && row.use?.as === 'out' && (row.said.pn !== undefined || row.said.name !== undefined));
  const backAgain = new Set<string>();
  let rows: DraftRow[] = fresh.rows.map((row) => {
    const before = pairOf.get(row.key);
    const wasLine = before ? oldLines.get(before.key) : undefined;
    const line = newLines.get(row.key);
    if (!before || !sameSaid(before.said, row.said) || decidingCells(wasLine) !== decidingCells(line)) {
      // A row the file did not have is new; a row it had, that says something else now, changed. (Whether a changed row needs the
      // author again is counted once the tool has settled what it may: one that it settled by itself is kept.)
      if (before) changedAgain.push(row.key);
      else added += 1;
      // A row that is back in the file after it went out of it is asked about like any new row (it is never silently
      // left out again), under the key it had in the guide; the left-out row that stood for it goes.
      const was = before ? undefined : wentOut.find((each) => !backAgain.has(each.key) && sameSaid(each.said, row.said));
      if (was) backAgain.add(was.key);
      // The key in the guide is made once: a row that changed keeps the key it had.
      const had = before ?? was;
      const bindingKey = had && !taken.has(had.bindingKey) ? had.bindingKey : row.bindingKey;
      taken.add(bindingKey);
      return { ...row, bindingKey, use: row.use?.as === 'noShape' ? row.use : null, by: null };
    }
    taken.add(before.bindingKey);
    const mine = (field: string): boolean => before.edited.includes(field);
    const cable = mine('cable') ? (before.cable ? endsNow(before.cable) : null) : before.cable ? endsNow(before.cable) : row.cable;
    // The tightening order in words. What the author answered was about the words the file had then:
    // when the file's words changed, the new words are taken and asked about again (unless the words were the author's own).
    const wasOrder = wasLine?.order?.value ?? null;
    const isOrder = line?.order?.value ?? null;
    const ownWords = before.order !== wasOrder;
    let order = wasOrder === isOrder || ownWords ? { numbered: before.numbered, order: before.order ?? row.order, orderAnswered: before.orderAnswered, edited: before.edited } : { numbered: false, order: isOrder, orderAnswered: false, edited: before.edited.filter((field) => field !== 'order') };
    // The row stands in another step now, and its parts were a choice among more of the same kind (the ones that hold a part of the
    // old step, or the ones the author picked): the kind of part stays, and which ones is asked again. The choice was made for the step it left.
    let use = before.use;
    const all = use?.as === 'parts' ? (index.byId.get(use.kind)?.pieces.length ?? 0) : 0;
    const chosen = use?.as === 'parts' && !use.kind.startsWith('g:') && use.pieces.length > 0 && (use.which !== 'all' || use.pieces.length < all);
    if (use?.as === 'parts' && chosen && movedStep(wasLine, line)) {
      use = { ...use, pieces: [], which: 'all', offered: false, seen: [] };
      order = { ...order, numbered: false, orderAnswered: order.numbered ? false : order.orderAnswered, edited: order.edited.filter((field) => field !== 'which') };
      whichAgain.push(row.key);
    } else if (wasOrder !== isOrder && !ownWords && isOrder !== null) reopened += 1;
    else kept += 1;
    return {
      ...row,
      bindingKey: before.bindingKey,
      name: mine('name') ? before.name : row.name,
      pn: before.pn,
      pnFrom: before.pnFrom,
      found: mine('found') ? before.found : row.found,
      want: before.want,
      use,
      ...order,
      from: cable !== null ? null : row.from,
      cable,
    };
  });
  // A key two rows would share is made again for the later one.
  const seen = new Set<string>();
  rows = rows.map((row) => {
    if (!seen.has(row.bindingKey)) {
      seen.add(row.bindingKey);
      return row;
    }
    let key = row.bindingKey;
    for (let k = 2; seen.has(key); k++) key = `${row.bindingKey}-${k}`;
    seen.add(key);
    return { ...row, bindingKey: key };
  });

  // Steps: the file's own steps keep the names and the confirmations they had; a parts list keeps the order the author left.
  let steps: DraftStep[];
  let fitted = fresh.fitted;
  let gone = 0;
  const freshKeys = new Set(fresh.rows.map((row) => row.key));
  const keysNow = (list: readonly string[]): string[] => list.map(rowNow).filter((key): key is string => key !== null && (key.startsWith('a:') || freshKeys.has(key)));
  const torqueNow = (list: readonly DraftTorque[]): DraftTorque[] => list.map((torque) => (torque.row === null || rowNow(torque.row) === torque.row ? torque : { ...torque, row: rowNow(torque.row) }));
  /**
   * The rows of a list as the file has them now, with the rows the author added by hand (or split off another row) put back where
   * they stood: each after the row it stood after before, or first when it stood first. (Not at the end: the order is the author's.)
   */
  const withAdded = (now: readonly string[], before: readonly string[]): string[] => {
    const out = [...now];
    let anchor: string | null = null;
    for (const key of before) {
      if (!key.startsWith('a:')) {
        const at = rowNow(key);
        if (at !== null && out.includes(at)) anchor = at;
        continue;
      }
      if (out.includes(key)) continue;
      out.splice(anchor === null ? 0 : out.indexOf(anchor) + 1, 0, key);
      anchor = key;
    }
    return out;
  };
  if (intake.input === 'bom' && old.intake?.input === 'bom') {
    // Every row the draft already had has had its place decided: in a step, fitted, or (its step removed) nowhere. Only rows that are new to the file get the tool's suggestion.
    const placedBefore = new Set([...pairOf.keys(), ...old.rows.map((row) => row.key).filter((key) => key.startsWith('a:'))]);
    steps = old.steps.map((step) => ({ ...step, rows: keysNow(step.rows), at: keysNow(step.at), torque: torqueNow(step.torque) })).filter((step) => step.rows.length > 0 || step.origin === 'author');
    fitted = keysNow(old.fitted);
    const ids = new Set(steps.map((step) => step.id));
    for (const step of fresh.steps) {
      const fresher = step.rows.filter((key) => !placedBefore.has(key));
      if (fresher.length === 0) continue;
      let id = step.id;
      for (let k = 2; ids.has(id); k++) id = `${step.id}-${k}`;
      ids.add(id);
      steps.push({ ...step, id, rows: fresher });
    }
    for (const key of fresh.fitted) if (!placedBefore.has(key)) fitted = [...fitted, key];
  } else {
    const oldByFrom = new Map(old.steps.filter((step) => step.from !== null).map((step) => [step.from, step]));
    const oldTexts = new Map((old.intake?.steps ?? []).map((step) => [step.key, step.at.text]));
    const usedIds = new Set<string>();
    steps = fresh.steps.map((step) => {
      const was = step.from !== null ? stepPair.get(step.from) : undefined;
      const before = was ? oldByFrom.get(was.key) : undefined;
      if (!before || !was || usedIds.has(before.id)) return step;
      usedIds.add(before.id);
      const unchanged = oldTexts.get(was.key) === intake.steps.find((each) => each.key === step.from)?.at.text;
      const next: DraftStep = { ...step, id: before.id, confirmed: step.origin === 'file' ? true : before.confirmed && unchanged, edited: before.edited };
      const fields: Obj = {};
      for (const field of before.edited) {
        if (field === 'rows') continue;
        if (field === 'at') fields.at = keysNow(before.at);
        else if (field === 'torque') fields.torque = torqueNow(before.torque);
        else if (Object.hasOwn(before, field)) fields[field] = (before as unknown as Obj)[field];
        else delete (next as unknown as Obj)[field];
      }
      // Rows the author added by hand stay in their step, where they stood.
      return { ...next, ...(fields as Partial<DraftStep>), rows: withAdded(step.rows, before.rows) };
    });
    const ids = new Set(steps.map((step) => step.id));
    steps = steps.map((step, at) => {
      if (steps.findIndex((each) => each.id === step.id) === at) return step;
      let id = step.id;
      for (let k = 2; ids.has(id); k++) id = `${step.id}-${k}`;
      ids.add(id);
      return { ...step, id };
    });
    fitted = withAdded(fresh.fitted, old.fitted);
  }
  const placed = new Set([...fitted, ...steps.flatMap((step) => step.rows)]);
  const madeKeys = new Set([...freshKeys, ...old.rows.map((row) => row.key)]);
  /** Rows that are not rows of the file as it is now, each with the row of the old draft it stood after (null: it stood first). */
  const extras: { row: DraftRow; after: string | null }[] = [];
  let anchor: string | null = null;
  for (const row of old.rows) {
    const after = anchor;
    if (row.key.startsWith('a:')) {
      if (backAgain.has(row.key)) continue;
      if (!placed.has(row.key)) {
        // In no step and not fitted. A row that was left out stays as it is (a row that went out of the file at an earlier reading).
        // A row the author added whose step is no longer in the file is kept too, as left out, and counted: nothing the author made is dropped unsaid.
        // (A draft made from a finished guide has no file: its rows are not carried into a file read for the first time.)
        if (old.intake === null) continue;
        if (row.use?.as === 'out') extras.push({ row, after });
        else {
          gone += 1;
          const { splitOf: _was, ...rest } = row;
          extras.push({ row: { ...rest, use: { as: 'out' }, by: 'author', numbered: false, cable: row.cable ? endsNow(row.cable) : null, edited: [...new Set([...row.edited, 'use'])] }, after });
        }
        anchor = row.key;
        continue;
      }
      // A row split off a row of the file follows that row to its new row number.
      const { splitOf: was, ...rest } = row;
      const from = was !== undefined ? rowNow(was) : null;
      const moved: DraftRow = was === undefined || from === was ? row : from !== null ? { ...rest, splitOf: from } : rest;
      extras.push({ row: moved.cable ? { ...moved, cable: endsNow(moved.cable) } : moved, after });
      anchor = row.key;
      continue;
    }
    const now = nowAt.get(row.key);
    if (now !== undefined) {
      anchor = now;
      continue;
    }
    // No longer in the file: kept, as left out, under a key of its own. It is not a row of the file any more: its row number may
    // belong to another row now, and a row that comes back into the file later is a new row, not this one.
    gone += 1;
    let n = 1;
    while (madeKeys.has(`a:${n}`)) n += 1;
    const key = `a:${n}`;
    madeKeys.add(key);
    extras.push({ row: { ...row, key, use: { as: 'out' }, by: 'author', numbered: false, cable: row.cable ? endsNow(row.cable) : null, edited: [...new Set([...row.edited, 'use'])] }, after });
    anchor = key;
  }
  // Each stands after the row it stood after (the order of the rows is the order of the kit list), with a key in the guide that no other row has.
  const allKeys = new Set(rows.map((row) => row.bindingKey));
  const ordered: DraftRow[] = [];
  const follow = (after: string | null): void => {
    for (const extra of extras) {
      if (extra.after !== after) continue;
      let key = extra.row.bindingKey;
      for (let k = 2; allKeys.has(key); k++) key = `${extra.row.bindingKey}-${k}`;
      allKeys.add(key);
      ordered.push(key === extra.row.bindingKey ? extra.row : { ...extra.row, bindingKey: key });
      follow(extra.row.key);
    }
  };
  follow(null);
  for (const row of rows) {
    ordered.push(row);
    follow(row.key);
  }
  // (A row whose row before it is gone from the list stands last, so that none is lost.)
  for (const extra of extras) if (!ordered.some((row) => row.key === extra.row.key)) {
    let key = extra.row.bindingKey;
    for (let k = 2; allKeys.has(key); k++) key = `${extra.row.bindingKey}-${k}`;
    allKeys.add(key);
    ordered.push(key === extra.row.bindingKey ? extra.row : { ...extra.row, bindingKey: key });
  }
  rows = ordered;

  // What the author answered about the file's notes: the same note about the same row or step, wherever it now stands in the list.
  const answered: Record<string, string> = {};
  const newNotes = new Map(intake.notes.map((note, at) => [noteSign(note, note.line ?? '', note.step ?? ''), `n:${at}`]));
  for (const [key, value] of Object.entries(old.answered)) {
    const alias = /^ALIAS\|(.*)$/.exec(key);
    if (alias) {
      const now = rowNow(alias[1] ?? '');
      if (now !== null) answered[`ALIAS|${now}`] = value;
      continue;
    }
    const found = /^(.*)\|n:(\d+)$/.exec(key);
    if (!found) {
      answered[key] = value;
      continue;
    }
    const note = old.intake?.notes[Number(found[2])];
    const line = note?.line !== undefined ? rowNow(note.line) : '';
    const step = note?.step !== undefined ? (stepNowAt.get(note.step) ?? null) : '';
    const now = note && line !== null && step !== null ? newNotes.get(noteSign(note, line, step)) : undefined;
    if (now !== undefined) answered[`${found[1]}|${now}`] = value;
  }
  const tools = { ...fresh.tools };
  for (const [key, tool] of Object.entries(old.tools)) {
    const same = Object.keys(tools).find((each) => tools[each]?.name.toLowerCase() === tool.name.toLowerCase());
    if (same !== undefined && tool.note !== undefined) tools[same] = { ...(tools[same] ?? tool), note: tool.note };
    else if (same === undefined && old.steps.some((step) => step.edited.includes('tools') && step.tools.includes(key))) tools[key] = tool;
  }
  const callouts = { ...fresh.callouts };
  for (const [key, callout] of Object.entries(old.callouts)) {
    const mine = ownOf(callouts, key);
    if (mine && callout.placedOk) callouts[key] = { ...mine, placedOk: true };
    else if (!mine) callouts[key] = callout;
  }
  const oldTitle = old.intake?.about.title?.value ?? '';
  // About this guide: what the author typed stays; what was only ever the file's is the file's again.
  const about: DraftFile['about'] = { ...fresh.about };
  for (const field of ['minutes', 'people', 'intro'] as const) {
    if (old.about[field] === old.intake?.about[field]?.value) continue;
    if (old.about[field] === undefined) delete about[field];
    else Object.assign(about, { [field]: old.about[field] });
  }
  const stillOpen = (old.reopened ?? []).map(rowNow).filter((key): key is string => key !== null);
  const draft: DraftFile = {
    ...fresh,
    rev: old.rev,
    title: old.title !== oldTitle ? old.title : fresh.title,
    about,
    rows,
    steps,
    fitted,
    fittedConfirmed: old.fittedConfirmed || fresh.fittedConfirmed,
    restFitted: old.restFitted,
    tools,
    callouts,
    aliases: old.aliases,
    answered,
    ...(old.readAt !== undefined ? { readAt: old.readAt } : {}),
    ...(stillOpen.length > 0 ? { reopened: stillOpen } : {}),
  };
  const settled = settle(draft, { parts, kinds }, { rematch: true });
  // A row that moved to another step and had its "which ones" opened again needs the author, unless the model leaves no choice
  // (the pieces that are free are exactly as many as the row asks for): then the tool took them, and the row counts as kept.
  for (const key of [...whichAgain, ...changedAgain]) {
    if (settled.rows.find((row) => row.key === key)?.by === null) reopened += 1;
    else kept += 1;
  }
  return { draft: settled, kept, reopened, added, gone };
}

/**
 * The model was converted again. Every row whose parts are missing, or whose stored note of what
 * they were no longer describes what its ids find, is open again. Nothing is pointed anywhere else.
 */
export function recheckModel(draft: DraftFile, parts: PartsFile): { draft: DraftFile; reopened: string[] } {
  const kinds = kindsOf(parts);
  const index = kindIndex(kinds);
  const ids = idsOf(parts);
  const reopened: string[] = [];
  const known = (kind: string): boolean => (kind.startsWith('g:') ? index.groups.some((group) => group.id === kind) : index.byId.has(kind));
  let rows = draft.rows.map((row) => {
    const use = row.use;
    if (use?.as !== 'parts') return row;
    const open = (): DraftRow => {
      reopened.push(row.key);
      return { ...row, use: null, by: null, numbered: false, edited: row.edited.filter((field) => field !== 'use' && field !== 'which') };
    };
    if (use.pieces.length === 0) return known(use.kind) ? row : open();
    const found = use.pieces.every((piece) => (typeof piece === 'string' ? [piece] : piece).every((id) => ids.partOfId.has(id) || (ids.partsOfGroup.get(id)?.length ?? 0) > 0));
    if (!found) return open();
    const indices = piecesParts(use.pieces, ids);
    if (JSON.stringify(seenOf(parts, indices)) !== JSON.stringify(use.seen)) return open();
    if (known(use.kind)) return row;
    // The same parts under a kind that is named differently now (a shape key that moved): only the label is brought up to date.
    const first = indices[0];
    const kind = first !== undefined ? kinds[index.ofPart[first] ?? -1] : undefined;
    return kind ? { ...row, use: { ...use, kind: kind.id } } : open();
  });
  let next: DraftFile = { ...draft, for: { guideId: parts.id, sha256: parts.source.sha256, parts: parts.parts.length }, rows };
  if (reopened.length > 0) {
    next = { ...next, reopened: [...new Set([...(draft.reopened ?? []), ...reopened])] };
    const view = makeView(next, { parts, kinds });
    const again = new Set(reopened);
    rows = next.rows.map((row) => (again.has(row.key) ? { ...row, match: matchRow(row, view) } : row));
    next = { ...next, rows };
  }
  return { draft: settle(next, { parts, kinds }), reopened };
}
