/**
 * Test only: the instruction fixtures of the stand-in, read into Intakes and drafts.
 * (The tests run from the project folder. This file loads the two reader libraries, so nothing
 * the page ships may import it.)
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import mammothLibrary from 'mammoth';
import * as XLSX from 'xlsx';
import { standin } from '../guide/testfiles';
import { textToBlocks } from '../ingest/blocks';
import { readBom } from '../ingest/bom';
import type { MammothLike } from '../ingest/docx';
import { gridFromRows } from '../ingest/grid';
import { findHeader, mapColumns } from '../ingest/headers';
import type { Intake } from '../ingest/intake';
import { kindsOf, type Kind } from '../ingest/kinds';
import { vocabularyOf } from '../ingest/match';
import { readProcedure } from '../ingest/procedure';
import { readInstructions, type Readers, type ReadOptions, type XlsxLike } from '../ingest/read';
import { readStepSheet } from '../ingest/stepSheet';
import type { GuideFile } from '../schema/guide';
import type { PartsFile } from '../schema/parts';
import { newDraft, type DraftFile } from './draft';
import { reduceDraft, type DraftAction } from './reduce';

export const readers: Readers = { xlsx: XLSX as unknown as XlsxLike, mammoth: mammothLibrary as unknown as MammothLike };
export const fixturesDir = resolve(process.cwd(), 'fixtures', 'standin-4u', 'instructions');
export const expectedDir = resolve(fixturesDir, 'expected');
export const bytesOf = (file: string): Uint8Array => new Uint8Array(readFileSync(file));
export const jsonOf = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8')) as unknown;
export const hasFile = (file: string): boolean => existsSync(file);

/** The hand-written guide of the stand-in: the fixture copy. */
export function handwritten(): GuideFile {
  return jsonOf(resolve(process.cwd(), 'fixtures', 'standin-4u', 'guide.handwritten.json')) as GuideFile;
}

export interface Model {
  parts: PartsFile;
  kinds: Kind[];
}

let model: Model | null = null;
/** The stand-in's bundle and its kinds, read once. */
export function standinModel(): Model {
  if (!model) {
    const { parts } = standin();
    model = { parts, kinds: kindsOf(parts) };
  }
  return model;
}

/** Reads an instruction file as the page would: by its content, with the model's part numbers as the vocabulary. */
export async function intakeOfFile(file: string, name: string, kinds: readonly Kind[], options: ReadOptions = {}): Promise<Intake> {
  const result = await readInstructions(bytesOf(file), name, readers, { vocabulary: vocabularyOf(kinds), ...options });
  if (result.state !== 'read') throw new Error(`${name} was refused: ${result.note.message}`);
  return result.intake;
}

export const SEED = { id: 'draft-test', now: '2026-11-14T09:00:00.000Z' };

/** A fixture of the stand-in as a new draft. */
export async function draftOfFixture(name: string): Promise<{ draft: DraftFile; intake: Intake } & Model> {
  const { parts, kinds } = standinModel();
  const intake = await intakeOfFile(resolve(fixturesDir, name), name, kinds);
  return { draft: newDraft(intake, parts, { ...SEED, name }), intake, parts, kinds };
}

/** Applies actions one after another; fails loudly on one that changed nothing. */
export function applyAll(draft: DraftFile, actions: readonly DraftAction[], context: Model): DraftFile {
  let now = draft;
  actions.forEach((action, at) => {
    const out = reduceDraft(now, action, context);
    if (out.draft === now) throw new Error(`Action ${at + 1} changed nothing: ${JSON.stringify(action)}`);
    now = out.draft;
  });
  return now;
}

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);

/** A value without any key that starts with an underscore, at any depth. */
export function withoutNotes(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutNotes);
  if (!isObj(value)) return value;
  const out: Obj = {};
  for (const [key, each] of Object.entries(value)) if (!key.startsWith('_')) out[key] = withoutNotes(each);
  return out;
}

/**
 * A guide as it is compared with the hand-written one. Set aside, and nothing else: the keys of
 * names and the ids of steps (a name is compared through the parts it holds, a step through its
 * place), every underscore key, a cable's route, radius and end positions, camera, hide, fade and
 * keep, a move's vector, distance and manner, `unlisted` when no part is left unnamed, and the
 * order of keys. Two more are set aside because nothing else can be done with them: the keys of
 * tools and of callouts, which are compared through the name and the words they stand for.
 */
export function comparable(guide: GuideFile, parts: PartsFile): unknown {
  const partOfId = new Map(parts.parts.map((part, index) => [part.id, index]));
  const partsOfGroup = (id: string): number[] => parts.parts.map((part, index) => (part.id.startsWith(`${id}/`) ? index : -1)).filter((index) => index >= 0);
  const named = new Set<number>();
  const tokens = new Map<string, string>();
  const bindings: Obj = {};
  for (const [key, binding] of Object.entries(guide.bindings)) {
    if (key.startsWith('_')) continue;
    let token: string;
    if ('pieces' in binding) {
      const indices = binding.pieces.flatMap((piece) => (typeof piece === 'string' ? [piece] : piece).flatMap((id) => (partOfId.has(id) ? [partOfId.get(id) ?? -1] : partsOfGroup(id))));
      indices.forEach((index) => named.add(index));
      token = `parts:${[...indices].sort((a, b) => a - b).join(',')}`;
    } else token = `no shape:${binding.name}|${binding.pn ?? ''}`;
    tokens.set(key, token);
    bindings[token] = withoutNotes(binding);
  }
  const of = (key: string): string => tokens.get(key) ?? `unknown:${key}`;
  const tool = (key: string): unknown => withoutNotes(guide.meta.tools[key] ?? `unknown:${key}`);
  const callout = (key: string): unknown => withoutNotes(guide.callouts[key] ?? `unknown:${key}`);
  const text = (value: unknown): string => JSON.stringify(value);
  const steps = guide.steps.map((step) => ({
    section: step.section,
    title: step.title,
    text: step.text,
    way: step.way,
    before: (step.before ?? []).map(callout),
    tools: (step.tools ?? []).map(tool),
    torque: (step.torque ?? []).map((each) => ({ value: each.value, unit: each.unit, on: each.on !== undefined ? of(each.on) : undefined, note: each.note })),
    items: step.items.map((item) => ({
      use: of(item.use),
      qty: item.qty,
      numbered: item.numbered,
      order: item.order,
      move: item.move?.from !== undefined ? { from: item.move.from } : undefined,
      cable: item.cable ? { from: { on: of(item.cable.from.on), label: item.cable.from.label }, to: { on: of(item.cable.to.on), label: item.cable.to.label } } : undefined,
    })),
    at: (step.at ?? []).map(of),
    checks: step.checks ?? [],
  }));
  const out = {
    v: guide.v,
    id: guide.id,
    title: guide.title,
    builtFor: guide.builtFor,
    meta: { minutes: guide.meta.minutes, people: guide.meta.people, intro: guide.meta.intro, tools: Object.entries(guide.meta.tools).filter(([key]) => !key.startsWith('_')).map(([key]) => tool(key)).sort((a, b) => text(a).localeCompare(text(b))) },
    callouts: Object.entries(guide.callouts).filter(([key]) => !key.startsWith('_')).map(([key]) => callout(key)).sort((a, b) => text(a).localeCompare(text(b))),
    bindings,
    base: guide.base.map(of),
    unlisted: named.size === parts.parts.length ? undefined : guide.unlisted,
    steps,
  };
  // Through JSON, so that a key that is left out and a key that is undefined are the same.
  return JSON.parse(JSON.stringify(out)) as unknown;
}

const SHEET_HEADINGS = ['Step', 'Instruction', 'Part number', 'Part name', 'Quantity', 'Name in the CAD file'];

/**
 * A small step spreadsheet typed in a test, as a new draft against the stand-in. Each row gives
 * the cells under `headings` (by default: Step, Instruction, Part number, Part name, Quantity,
 * Name in the CAD file). Its rows have the keys "r:Steps!2", "r:Steps!3"… in the order typed.
 */
export function sheetDraft(rows: readonly (readonly (string | number)[])[], headings: readonly string[] = SHEET_HEADINGS, input: 'steps' | 'bom' = 'steps'): DraftFile {
  const { parts } = standinModel();
  const grid = gridFromRows([headings, ...rows.map((row) => row.map(String))], { sheet: 'Steps' });
  const header = findHeader(grid);
  if (!header) throw new Error('The typed sheet has no heading row.');
  const map = mapColumns(grid, header, input);
  const file = { name: 'typed.xlsx', type: 'xlsx' as const, sheet: 'Steps' };
  const intake = input === 'steps' ? readStepSheet(grid, map, file) : readBom(grid, map, file);
  return newDraft(intake, parts, { ...SEED, name: 'typed.xlsx' });
}

/** The key of the n-th typed row (from 1) of a `sheetDraft`. */
export const typed = (n: number): string => `r:Steps!${n + 1}`;

/** Pasted text typed in a test, as a new draft against the stand-in. */
export function textDraft(text: string): DraftFile {
  const { parts, kinds } = standinModel();
  const intake = readProcedure(textToBlocks(text), { name: 'Pasted text', type: 'text' }, { vocabulary: vocabularyOf(kinds) });
  return newDraft(intake, parts, { ...SEED, name: 'Pasted text' });
}
