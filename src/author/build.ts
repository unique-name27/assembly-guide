/**
 * From a draft to a guide.json: a plain GuideFile, the same file a person would write by hand.
 *
 * Every name, title, warning and label comes from the author's file or from the author. This file
 * writes no word a reader sees. What it adds is kept in underscore notes (guideNotes.ts), which
 * the viewer ignores: where a fact stood, the rule that read it, and how a row found its parts.
 * Never the file's name, never a hash of it, and its wording only when the author ticks the box.
 *
 * Never written here: camera, hide, fade, keep, a cable's route, radius and end positions, and a
 * move's vector, distance and manner. They exist only as fields carried from a guide that was
 * opened for editing.
 */
import { kindsOf, seenOf } from '../ingest/kinds';
import { pnKey } from '../ingest/partNumber';
import { ownOf } from '../ingest/table';
import type { Where } from '../ingest/intake';
import type { Binding, CableRun, GuideFile, Step, StepItem, Torque } from '../schema/guide';
import { NOTES_VERSION } from '../schema/guideNotes';
import type { PartsFile } from '../schema/parts';
import type { DraftFile, DraftRow, DraftStep } from './draft';
import { openQuestions } from './questions';
import { idsOf, piecesParts } from './view';

/** The tool and the version of its notes, as the finished guide names it. */
export const TOOL_NAME = 'write@1';
/** The name a preview shows while the guide has none. Never written to a file. */
export const PREVIEW_TITLE = 'Draft with no name yet';
/** The most of the original wording kept in one note, with the tick box on. */
const MOST_TEXT = 300;

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Lays carried fields over what was built: fields of an inner group are merged, everything else is added as it was. */
function withCarry<T extends object>(built: T, carry: Record<string, unknown> | undefined): T {
  if (!carry) return built;
  const out: Obj = { ...(built as Obj) };
  for (const [key, value] of Object.entries(carry)) {
    const mine = out[key];
    out[key] = isObj(mine) && isObj(value) ? withCarry(mine, value) : value;
  }
  return out as T;
}

const cut = (text: string): string => (text.length > MOST_TEXT ? text.slice(0, MOST_TEXT) : text);

/** A row is in the guide when everything about it is settled and it is not left out. */
const isIn = (row: DraftRow | undefined): row is DraftRow => row !== undefined && row.by !== null && row.use !== null && row.use.as !== 'out' && !(row.use.as === 'parts' && (row.use.pieces.length === 0 || row.use.offered));

export function buildGuide(draft: DraftFile, parts: PartsFile, mode: 'final' | 'preview', options: { keepWording?: boolean; today?: string } = {}): { guide: GuideFile; leftOut: { rows: number; steps: number } } {
  const ids = idsOf(parts);
  const rows = new Map(draft.rows.map((row) => [row.key, row]));
  const notes = mode === 'final' && draft.intake !== null;
  const keep = notes && options.keepWording === true;
  const lines = new Map((draft.intake?.lines ?? []).map((line) => [line.key, line]));
  const fileSteps = new Map((draft.intake?.steps ?? []).map((step) => [step.key, step]));
  const source = (at: Where | null | undefined, rule?: string): Obj | undefined => (notes && at ? { _source: { where: at.place, ...(rule ? { rule } : {}), ...(keep ? { text: cut(at.text) } : {}) } } : undefined);

  // Where every row stands: -1 fitted, else its step.
  const stepOf = new Map<string, number>();
  const placeOf = new Map<string, number>();
  draft.fitted.forEach((key, at) => {
    stepOf.set(key, -1);
    placeOf.set(key, at);
  });
  draft.steps.forEach((step, index) =>
    step.rows.forEach((key, at) => {
      if (stepOf.has(key)) return;
      stepOf.set(key, index);
      placeOf.set(key, at);
    }),
  );
  const before = (a: string, b: string): boolean => {
    const stepA = stepOf.get(a);
    const stepB = stepOf.get(b);
    if (stepA === undefined) return true;
    if (stepB === undefined) return false;
    return stepA !== stepB ? stepA < stepB : (placeOf.get(a) ?? 0) < (placeOf.get(b) ?? 0);
  };

  let rowsOut = 0;
  let byNumber = 0;
  let byName = 0;
  let byAuthor = 0;
  let leftOut = 0;

  // ---- names: one per row that is settled and not left out ----
  const bindings: Record<string, Binding> = {};
  const written = new Set<string>();
  for (const row of draft.rows) {
    if (row.use?.as === 'out') {
      leftOut += 1;
      continue;
    }
    if (!isIn(row)) {
      rowsOut += 1;
      continue;
    }
    if (written.has(row.bindingKey)) continue; // the same thing used again by another step (a guide opened for editing)
    written.add(row.bindingKey);
    const use = row.use;
    const words = { name: row.name, ...(row.pn !== null ? { pn: row.pn } : {}), ...(row.found !== null ? { found: row.found } : {}) };
    let binding: Binding = use?.as === 'noShape' ? { ...words, noShape: { qty: use.qty, ...(use.unit !== undefined ? { unit: use.unit } : {}) } } : { ...words, pieces: use?.as === 'parts' ? use.pieces : [] };
    if (notes) {
      // A row split off a row of the file stands where that row stands.
      const line = lines.get(row.key) ?? (row.splitOf !== undefined ? lines.get(row.splitOf) : undefined);
      const said: Obj = {};
      if (row.said.pn !== undefined && pnKey(row.said.pn) !== pnKey(row.pn ?? '')) said.pn = row.said.pn;
      const count = use?.as === 'noShape' ? use.qty : use?.as === 'parts' ? use.pieces.length : 0;
      if (row.said.qty !== undefined && row.said.qty !== count) said.qty = row.said.qty;
      const how = use?.as === 'parts' ? use.how : 'author';
      if (how === 'pn' || how === 'pn-name') byNumber += 1;
      else if (how === 'name') byName += 1;
      else byAuthor += 1;
      const extra: Obj = {};
      if (line) extra._source = { where: line.at.place, ...(row.said.pn !== undefined ? { pn: row.said.pn } : {}), ...(row.said.name !== undefined ? { name: row.said.name } : {}), ...(row.said.qty !== undefined ? { qty: row.said.qty } : {}), ...(keep ? { text: cut(line.at.text) } : {}) };
      extra._review = {
        how,
        ...(use?.as === 'parts' && use.how === 'name' && use.score !== undefined ? { score: use.score } : {}),
        ...(use?.as === 'parts' ? { which: use.which } : {}),
        by: row.by ?? 'author',
        ...(Object.keys(said).length > 0 ? { said } : {}),
      };
      if (use?.as === 'parts') extra._seen = seenOf(parts, piecesParts(use.pieces, ids));
      binding = { ...binding, ...extra };
    }
    bindings[row.bindingKey] = withCarry(binding, row.carry?.binding);
  }
  const keyOf = (rowKey: string): string | null => {
    const row = rows.get(rowKey);
    return isIn(row) ? row.bindingKey : null;
  };

  // ---- steps ----
  const steps: Step[] = [];
  let stepsOut = 0;
  const usedCallouts = new Set<string>();
  let section: string | undefined;
  const levelRank = { warning: 0, caution: 1, note: 2 } as const;
  draft.steps.forEach((step: DraftStep, index) => {
    const items: StepItem[] = [];
    let shown = false;
    const orderWords: string[] = [];
    for (const key of step.rows) {
      const row = rows.get(key);
      if (!isIn(row)) continue;
      const use = row.use;
      const stated = row.said.qty !== undefined || row.edited.includes('qty');
      const count = use?.as === 'noShape' ? use.qty : use?.as === 'parts' ? use.pieces.length : 0;
      let item: StepItem = { use: row.bindingKey, ...(stated ? { qty: count } : {}) };
      if (row.numbered) item = { ...item, numbered: true, ...(row.order !== null ? { order: row.order } : {}) };
      else if (row.order !== null && row.orderAnswered && use?.as === 'parts') orderWords.push(row.order);
      const isCable = row.cable !== null && (row.cable.from.row !== null || row.cable.to.row !== null || row.cable.from.label !== '' || row.cable.to.label !== '' || row.carry?.item?.cable !== undefined);
      if (isCable && row.cable) {
        const from = row.cable.from.row !== null ? keyOf(row.cable.from.row) : null;
        const to = row.cable.to.row !== null ? keyOf(row.cable.to.row) : null;
        const inPlace = row.cable.from.row !== null && row.cable.to.row !== null && before(row.cable.from.row, key) && before(row.cable.to.row, key);
        if (from === null || to === null || (mode === 'preview' && !inPlace)) continue; // an end is not in the guide: the cable goes with it
        const cable: CableRun = { from: { on: from, label: row.cable.from.label }, to: { on: to, label: row.cable.to.label } };
        item = { ...item, cable };
      } else if (row.from !== null) item = { ...item, move: { from: row.from } };
      const line = lines.get(key) ?? (row.splitOf !== undefined ? lines.get(row.splitOf) : undefined);
      if (line) item = { ...item, ...source(line.at, line.name?.rule ?? line.pn?.rule) };
      items.push(withCarry(item, row.carry?.item));
      if (use?.as === 'parts' || isCable) shown = true;
    }
    const at = step.at.map((key) => ({ key, binding: keyOf(key), row: rows.get(key) })).filter((each) => each.binding !== null && (mode === 'final' || (each.row?.use?.as === 'parts' && (stepOf.get(each.key) ?? -1) <= index)));
    if (at.some((each) => each.row?.use?.as === 'parts')) shown = true;
    if (mode === 'preview' && (!shown || step.title.trim() === '')) {
      stepsOut += 1;
      return;
    }
    const text = [step.text ?? '', ...orderWords].filter((each) => each.trim() !== '').join(' ');
    const beforeKeys = step.before.filter((key) => ownOf(draft.callouts, key) !== undefined);
    const sorted = beforeKeys.map((key, order) => ({ key, order, rank: levelRank[ownOf(draft.callouts, key)?.level ?? 'note'] })).sort((a, b) => a.rank - b.rank || a.order - b.order);
    const toolKeys = step.tools.filter((key) => ownOf(draft.tools, key) !== undefined);
    const fileStep = step.from !== null ? fileSteps.get(step.from) : undefined;
    // (The builder's own check: a torque whose value is not a whole, finite number above nought is never written. In a file it would be "null".)
    const torque: Torque[] = step.torque.filter((each) => Number.isFinite(each.value) && each.value > 0).map((each) => {
      const on = each.row !== null ? keyOf(each.row) : null;
      const entry: Torque = { value: each.value, unit: each.unit, ...(on !== null ? { on } : {}), ...(each.note !== undefined ? { note: each.note } : {}) };
      return withCarry({ ...entry, ...source(each.at, each.rule) }, each.carry);
    });
    const newSection = step.section !== undefined && step.section.trim() !== '' && step.section !== section;
    if (step.section !== undefined && step.section.trim() !== '') section = step.section;
    let out: Step = {
      id: step.id,
      ...(newSection ? { section: step.section } : {}),
      title: step.title,
      ...(text !== '' ? { text } : {}),
      ...(step.way !== undefined && step.way.trim() !== '' ? { way: step.way } : {}),
      ...(sorted.length > 0 ? { before: sorted.map((each) => each.key) } : {}),
      ...(toolKeys.length > 0 ? { tools: toolKeys } : {}),
      ...(torque.length > 0 ? { torque } : {}),
      items,
      ...(at.length > 0 ? { at: at.map((each) => each.binding ?? '') } : {}),
      ...(step.checks.length > 0 ? { checks: step.checks } : {}),
    };
    if (notes) {
      const extra: Obj = {};
      if (fileStep) extra._source = { where: fileStep.at.place, ...(keep ? { text: cut(fileStep.at.text) } : {}) };
      extra._review = { from: step.origin, ...(step.confirmed ? { confirmed: true } : {}) };
      out = { ...out, ...extra };
    }
    let carry = step.carry;
    if (carry && mode === 'preview') {
      // Anything that pointed at a row that is not in the preview goes with it.
      const pruned: Obj = { ...carry };
      for (const list of ['hide', 'fade', 'keep']) {
        const keys = pruned[list];
        if (Array.isArray(keys)) pruned[list] = keys.filter((key) => typeof key === 'string' && ownOf(bindings, key) !== undefined);
      }
      carry = pruned;
    }
    steps.push(withCarry(out, carry));
    sorted.forEach((each) => usedCallouts.add(each.key));
  });

  // ---- tools and callouts: every one the draft holds (a tool of the whole guide may be used by no step) ----
  const tools: GuideFile['meta']['tools'] = {};
  for (const [key, tool] of Object.entries(draft.tools)) {
    tools[key] = withCarry({ name: tool.name, ...(tool.note !== undefined && tool.note.trim() !== '' ? { note: tool.note } : {}), ...source(tool.at[0], tool.rule) }, tool.carry);
  }
  const callouts: GuideFile['callouts'] = {};
  for (const [key, callout] of Object.entries(draft.callouts)) {
    if (draft.intake !== null && !usedCallouts.has(key)) continue; // a callout no step shows any more
    callouts[key] = withCarry({ level: callout.level, text: callout.text, ...source(callout.at[0], callout.rule) }, callout.carry);
  }

  const base = draft.fitted.map((key) => keyOf(key)).filter((key): key is string => key !== null);
  const today = options.today ?? draft.savedAt.slice(0, 10);
  // Everything that still needs the author, not only rows and confirmations: a note not yet seen, a
  // warning not yet placed, parts not yet accounted for. A guide built with any of it open says so,
  // and whatever places or publishes a guide refuses it (publishGuard.ts).
  const open = notes ? Math.max(openQuestions(draft, parts, kindsOf(parts)).length, rowsOut) : 0;
  const guide: GuideFile = {
    v: 1,
    id: parts.id,
    // A preview is only ever seen by the author, under the band that says it is a draft: a guide with no name yet still opens.
    title: mode === 'preview' && draft.title.trim() === '' ? PREVIEW_TITLE : draft.title,
    builtFor: { sha256: parts.source.sha256, parts: parts.parts.length },
    meta: {
      ...(draft.about.minutes !== undefined ? { minutes: draft.about.minutes } : {}),
      ...(draft.about.people !== undefined ? { people: draft.about.people } : {}),
      ...(draft.about.intro !== undefined && draft.about.intro.trim() !== '' ? { intro: draft.about.intro } : {}),
      tools,
    },
    callouts,
    bindings,
    base: [...new Set(base)],
    ...(draft.restFitted || mode === 'preview' ? { unlisted: 'fitted' as const } : {}),
    steps,
    ...(notes
      ? {
          _source: { notes: NOTES_VERSION, tool: TOOL_NAME, input: draft.intake?.input ?? 'guide', readAt: draft.readAt ?? today },
          _review: { state: 'ready', open, rows: written.size, byNumber, byName, byAuthor, leftOut, at: today },
        }
      : {}),
  };
  return { guide: mode === 'final' ? withCarry(guide, draft.carry) : guide, leftOut: { rows: rowsOut, steps: stepsOut } };
}
