/**
 * The draft: everything "Write the steps" knows while an author is at work.
 *
 * A draft is one plain JSON value, the same in the browser and in a file. It is never changed in
 * place: every action gives a new draft that shares everything it did not change with the one
 * before (reduce.ts), so undo is simply the draft before.
 *
 * A draft file has `kind` and deliberately no `v`: the viewer refuses it as a guide.
 */
import type { Intake, IntakeLine, IntakeStep, Where } from '../ingest/intake';
import { kindIndex, kindsOf } from '../ingest/kinds';
import type { Alias, Match } from '../ingest/match';
import { suggestOrder } from '../ingest/order';
import type { Callout, Direction, Piece, Torque } from '../schema/guide';
import type { PartClass, PartsFile } from '../schema/parts';
import { settle } from './settle';
import { bindingKeyFor, stepIdFor, wordKeyFor } from './slug';

export const DRAFT_KIND = 'assembly-guide-draft';
export const DRAFT_VERSION = 1;

export interface DraftFile {
  kind: typeof DRAFT_KIND;
  draftV: typeof DRAFT_VERSION;
  id: string;
  /** Rises by one on every write. */
  rev: number;
  savedAt: string;
  /** The day the file was read, "2026-11-14". */
  readAt?: string;
  /** Shown in the list of drafts: the file's name, or "Pasted text". */
  name: string;
  for: { guideId: string; sha256: string; parts: number };
  title: string;
  about: { minutes?: number; people?: number; intro?: string };
  /** As read; never changed. Null for a draft made from a guide.json. */
  intake: Intake | null;
  /** Every row. Steps and `fitted` hold the order people see; this order is the order of the kit list. */
  rows: DraftRow[];
  steps: DraftStep[];
  /** Row keys that arrive fitted, in order. */
  fitted: string[];
  /** Parts lists: the tool's "arrives fitted" suggestion has been confirmed. */
  fittedConfirmed: boolean;
  /** "All the rest arrive fitted" was pressed. */
  restFitted: boolean;
  tools: Record<string, DraftTool>;
  callouts: Record<string, DraftCallout>;
  aliases: Alias[];
  /** What the author answered: "<code>|<what it is about>" to how. */
  answered: Record<string, string>;
  /** Rows that lost their parts when the model was converted again, until each is settled again. */
  reopened?: string[];
  /** Top-level notes of a guide opened for editing, carried untouched. */
  carry?: Record<string, unknown>;
}

export interface DraftTool {
  name: string;
  note?: string;
  at: Where[];
  /** The rule that read it, for the note in the finished guide. */
  rule?: string;
  carry?: Record<string, unknown>;
}

export interface DraftCallout {
  level: Callout['level'];
  text: string;
  at: Where[];
  rule?: string;
  /** Stood between two steps, or before the first, in the file. */
  placed?: 'between' | 'first';
  placedOk?: boolean;
  carry?: Record<string, unknown>;
}

export type RowUse =
  | {
      as: 'parts';
      /** A kind's id, or "g:" and a group id for a sub-assembly taken as one ready-built piece. */
      kind: string;
      /** Empty while "which ones" is still open. */
      pieces: Piece[];
      /** 'pn-name': the row's part number is written inside the part's CAD name. */
      how: 'cad-name' | 'pn' | 'pn-name' | 'alias' | 'name' | 'author';
      score?: number;
      which: 'all' | 'holds' | 'author';
      /** The pieces are the tool's offer, not yet pressed. */
      offered: boolean;
      seen: { cad: string | null; pn: string | null; class: PartClass; parts: number }[];
      /**
       * Fingerprint of the bound parts' ids, shapes and places (where.ts), kept up to date by settle().
       * Compared when the model was converted again: a part that moved, or an id that now names another
       * part, opens the row again. Absent on drafts saved before it existed (then only `seen` is compared).
       */
      where?: string;
    }
  | { as: 'noShape'; qty: number; unit?: string }
  | { as: 'out' };

export interface DraftRow {
  /** IntakeLine.key, or "a:<n>" when added by hand, split off another row, or read from a guide. */
  key: string;
  /** The key in guide.json. Made once (slug.ts), never renamed. */
  bindingKey: string;
  /** '' until the file or the author gives one. */
  name: string;
  pn: string | null;
  pnFrom: 'file' | 'model' | null;
  found: string | null;
  /** What the file stated. Never changed. */
  said: { pn?: string; name?: string; qty?: number };
  /** How many the row asks for now: the file's number, or the one the author typed. Null when none was given. */
  want: number | null;
  /** From matchLine. Worked out again when a remembered name changes; never edited. */
  match: Match;
  use: RowUse | null;
  /** Who settled the row; null while anything about it is still open. */
  by: 'tool' | 'author' | null;
  numbered: boolean;
  order: string | null;
  orderAnswered: boolean;
  from: Direction | null;
  cable: { from: { row: string | null; label: string }; to: { row: string | null; label: string } } | null;
  /** What the author changed: 'use', 'which', 'qty', 'name', 'pn', 'found', 'cable.from', 'cable.to', 'cable', 'order'. */
  edited: string[];
  /** Fields of a Binding and a StepItem this tool has no control for, of a guide opened for editing. */
  carry?: { binding?: Record<string, unknown>; item?: Record<string, unknown> };
  /**
   * The key of the row of the file this row was split off: a share of its parts ("split by what
   * they hold"), one of its cables, or the ones with no shape. That row's place in the file is
   * this row's place too, so the finished guide can say where each of them came from.
   */
  splitOf?: string;
  /**
   * Set when a guide marked by guide:rebind is opened and this row's entry needs the author: what it
   * found before the model was converted again (a CAD name or a part number; null when not known),
   * why it needs the author, in plain words, and whether that part is gone. A row whose part is still
   * there keeps it as the proposed match and stays open (questions.ts, askedAgain) until the author
   * says yes or chooses something else; a row whose part is gone has no part.
   */
  again?: { was: string | null; why: string; gone: boolean };
}

export interface DraftTorque {
  value: number;
  unit: Torque['unit'];
  /** The row that is tightened; null for the whole step. */
  row: string | null;
  note?: string;
  at: Where | null;
  rule?: string;
  carry?: Record<string, unknown>;
}

export interface DraftStep {
  /** The guide's step id. Made once from the first words of the title, then kept. */
  id: string;
  /** IntakeStep.key. */
  from: string | null;
  origin: 'file' | 'read' | 'suggested' | 'author';
  confirmed: boolean;
  section?: string;
  title: string;
  text?: string;
  way?: string;
  /** Row keys, in order. */
  rows: string[];
  /** Row keys the picture looks at when nothing has a shape. */
  at: string[];
  /** Keys of the callouts and tools tables. */
  before: string[];
  tools: string[];
  torque: DraftTorque[];
  checks: string[];
  edited: string[];
  /** camera, hide, fade, keep and notes of a guide opened for editing. */
  carry?: Record<string, unknown>;
}

const squeeze = (text: string): string => text.trim().replace(/\s+/g, ' ');
/** How two tool names or two callout texts are compared: lower case, spaces squeezed. */
export const sameWords = (text: string): string => squeeze(text).toLowerCase();

/** The line of the file a row came from. */
export function lineOf(draft: DraftFile, rowKey: string): IntakeLine | undefined {
  return draft.intake?.lines.find((line) => line.key === rowKey);
}

/** The step of the file a draft step came from. */
export function fileStepOf(draft: DraftFile, step: DraftStep): IntakeStep | undefined {
  return step.from === null ? undefined : draft.intake?.steps.find((each) => each.key === step.from);
}

/** A tool's key in the draft: the one with the same name, or a new one. */
export function toolKeyFor(tools: Record<string, DraftTool>, name: string, at: Where | null, rule?: string): string {
  const same = Object.entries(tools).find(([, tool]) => sameWords(tool.name) === sameWords(name));
  if (same) {
    if (at) same[1].at.push(at);
    return same[0];
  }
  const key = wordKeyFor(name, Object.keys(tools), 'tool');
  tools[key] = { name: squeeze(name), at: at ? [at] : [], ...(rule ? { rule } : {}) };
  return key;
}

/** A callout's key in the draft: the one with the same level and text, or a new one. */
export function calloutKeyFor(callouts: Record<string, DraftCallout>, level: Callout['level'], text: string, at: Where | null, rule?: string, placed?: 'between' | 'first'): string {
  const same = Object.entries(callouts).find(([, callout]) => callout.level === level && sameWords(callout.text) === sameWords(text));
  if (same) {
    if (at) same[1].at.push(at);
    return same[0];
  }
  const key = wordKeyFor(text, Object.keys(callouts), level);
  callouts[key] = { level, text: squeeze(text), at: at ? [at] : [], ...(rule ? { rule } : {}), ...(placed ? { placed } : {}) };
  return key;
}

const NO_MATCH: Match = { band: 'none', candidates: [], tie: false, question: 'ROW_NO_MATCH' };

/** A row with nothing decided, from one line of the file. */
export function rowFromLine(line: IntakeLine, bindingKey: string): DraftRow {
  const said: DraftRow['said'] = {};
  if (line.pn) said.pn = line.pn.value;
  if (line.name) said.name = line.name.value;
  if (line.qty) said.qty = line.qty.value;
  const cable = line.cable ? { from: { row: null, label: line.cable.fromLabel?.value ?? '' }, to: { row: null, label: line.cable.toLabel?.value ?? '' } } : null;
  return {
    key: line.key,
    bindingKey,
    name: line.name?.value ?? '',
    pn: line.pn?.value ?? null,
    pnFrom: line.pn ? 'file' : null,
    found: line.found?.value ?? null,
    said,
    want: line.qty?.value ?? null,
    match: NO_MATCH,
    use: line.noShape ? { as: 'noShape', qty: line.qty?.value ?? 1, ...(line.unit ? { unit: line.unit.value } : {}) } : null,
    by: null,
    numbered: false,
    order: line.order?.value ?? null,
    orderAnswered: false,
    from: cable ? null : (line.from?.value ?? null),
    cable,
    edited: [],
  };
}

/**
 * A new draft from what a reader found. Rows the tool is sure of are matched; everything else is
 * a question. For a parts list the order of the steps is the tool's suggestion, marked as such.
 */
export function newDraft(intake: Intake, parts: PartsFile, seed: { id: string; now: string; name: string }): DraftFile {
  const kinds = kindsOf(parts);
  kindIndex(kinds);
  const tools: Record<string, DraftTool> = {};
  const callouts: Record<string, DraftCallout> = {};
  for (const tool of intake.about.tools) toolKeyFor(tools, tool.value, tool.at, tool.rule);

  const stepIds = new Set<string>();
  const stepIdOfFile = new Map<string, string>();
  const steps: DraftStep[] = intake.steps.map((fileStep, at) => {
    const title = fileStep.title?.value ?? '';
    const id = stepIdFor(title, stepIds, at + 1);
    stepIds.add(id);
    stepIdOfFile.set(fileStep.key, id);
    const text = fileStep.details.map((detail) => detail.value).join(' ');
    const before = fileStep.callouts.map((callout) => calloutKeyFor(callouts, callout.value.level, callout.value.text, callout.at, callout.rule, callout.value.placed));
    const stepTools = fileStep.tools.map((tool) => toolKeyFor(tools, tool.value, tool.at, tool.rule));
    return {
      id,
      from: fileStep.key,
      origin: fileStep.by,
      confirmed: fileStep.by === 'file',
      ...(fileStep.section ? { section: fileStep.section.value } : {}),
      title,
      ...(text !== '' ? { text } : {}),
      ...(fileStep.way ? { way: fileStep.way.value } : {}),
      rows: [],
      at: [],
      before: [...new Set(before)],
      tools: [...new Set(stepTools)],
      torque: fileStep.torque.map((torque) => ({ value: torque.value.value, unit: torque.value.unit, row: torque.value.line, ...(torque.value.note !== undefined ? { note: torque.value.note } : {}), at: torque.at, rule: torque.rule })),
      checks: fileStep.checks.map((check) => check.value),
      edited: [],
    };
  });
  const stepById = new Map(steps.map((step) => [step.id, step]));

  const keys = new Set<string>();
  const fitted: string[] = [];
  const rows: DraftRow[] = intake.lines.map((line) => {
    const stepId = line.step !== null ? stepIdOfFile.get(line.step) : undefined;
    const isFitted = intake.input !== 'bom' && stepId === undefined;
    const bindingKey = bindingKeyFor(line.name?.value || line.pn?.value || 'part', keys, { ...(stepId ? { step: stepId } : {}), fitted: isFitted });
    keys.add(bindingKey);
    if (stepId) stepById.get(stepId)?.rows.push(line.key);
    else if (isFitted) fitted.push(line.key);
    return rowFromLine(line, bindingKey);
  });

  const draft: DraftFile = {
    kind: DRAFT_KIND,
    draftV: DRAFT_VERSION,
    id: seed.id,
    rev: 0,
    savedAt: seed.now,
    readAt: seed.now.slice(0, 10),
    name: seed.name,
    for: { guideId: parts.id, sha256: parts.source.sha256, parts: parts.parts.length },
    title: intake.about.title?.value ?? '',
    about: {
      ...(intake.about.minutes ? { minutes: intake.about.minutes.value } : {}),
      ...(intake.about.people ? { people: intake.about.people.value } : {}),
      ...(intake.about.intro ? { intro: intake.about.intro.value } : {}),
    },
    intake,
    rows,
    steps,
    fitted,
    fittedConfirmed: intake.input !== 'bom',
    restFitted: false,
    tools,
    callouts,
    aliases: [],
    answered: {},
  };

  // First pass: what each row is. Nothing is taken yet, so every piece of a kind is free.
  let first = settle(draft, { parts, kinds }, { rematch: true });
  if (intake.input !== 'bom') return first;

  // An indented parts list: a row that stands under a ready-built piece and names a part inside
  // it is kept, makes no step, and is said to be part of that piece (BOM_CHILD).
  const byKey = new Map(first.rows.map((row) => [row.key, row]));
  const index = kindIndex(kinds);
  const lineOfRow = new Map(intake.lines.map((line) => [line.key, line]));
  const children = first.rows.map((row) => {
    const parentKey = lineOfRow.get(row.key)?.parent;
    const parent = parentKey !== undefined ? byKey.get(parentKey) : undefined;
    const candidate = row.match.candidates[0];
    const inside = candidate ? index.byId.get(candidate.kind)?.inside : undefined;
    if (row.use !== null || parent?.use?.as !== 'parts' || !inside || inside !== parent.use.kind) return row;
    return { ...row, use: { as: 'out' as const } };
  });
  if (children.some((row, at) => row !== first.rows[at])) first = settle({ ...first, rows: children }, { parts, kinds });

  // A parts list has no order of its own: the tool suggests one, and marks it.
  const order = suggestOrder(first.rows, kinds);
  const suggested: DraftStep[] = order.steps.map((each, at) => {
    const id = stepIdFor('', stepIds, at + 1);
    stepIds.add(id);
    return { id, from: null, origin: 'suggested', confirmed: false, title: '', rows: each.rows, at: [], before: [], tools: [], torque: [], checks: [], edited: [] };
  });
  return settle({ ...first, steps: suggested, fitted: order.fitted }, { parts, kinds }, {});
}
