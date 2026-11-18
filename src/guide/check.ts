/**
 * Checks a guide file against the bundle it sits beside, and says every problem in a plain
 * sentence a person can act on (in the style of _report.json). Pure: no three.js, no page.
 *
 * Any 'fail' keeps the steps off: the model still opens, with no step-by-step instructions. A
 * 'warn' is shown and the guide still runs. A binding is never silently pointed somewhere else.
 */
import { GUIDE_VERSION, type Move } from '../schema/guide';
import type { Box3, PartsFile, Vec3 } from '../schema/parts';
import { arrivalDirection } from './approach';
import { indexParts, unionBox } from './resolve';

export interface GuideProblem {
  /** Stable machine code, e.g. `KEY_UNKNOWN`. */
  code: string;
  level: 'warn' | 'fail';
  /** One plain sentence a person can act on. */
  message: string;
  /** Step id and binding key the problem is about, when it is about one. */
  step?: string;
  binding?: string;
  data?: unknown;
}

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string';
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isPoint = (value: unknown): value is Vec3 => Array.isArray(value) && value.length === 3 && value.every(isNumber);
const isTexts = (value: unknown): value is string[] => Array.isArray(value) && value.every(isText);
/** A key that starts with an underscore is a note: allowed everywhere, never read. */
const isNote = (key: string): boolean => key.startsWith('_');

type Kind = 'text' | 'sentences' | 'names' | 'number' | 'flag' | 'fields' | 'list' | 'point' | 'points';
interface Rule {
  kind: Kind;
  required?: boolean;
  /** For text: the only values allowed. */
  among?: readonly string[];
}
const MUST: Record<Kind, string> = {
  text: 'must be text',
  sentences: 'must be a list of sentences',
  names: 'must be a list of names',
  number: 'must be a number',
  flag: 'must be true or false',
  fields: 'must be a group of named fields',
  list: 'must be a list',
  point: 'must be three numbers',
  points: 'must be a list of points, three numbers each',
};
const fits = (value: unknown, rule: Rule): boolean => {
  switch (rule.kind) {
    case 'text':
      return isText(value) && (!rule.among || rule.among.includes(value));
    case 'sentences':
    case 'names':
      return isTexts(value);
    case 'number':
      return isNumber(value);
    case 'flag':
      return typeof value === 'boolean';
    case 'fields':
      return isObj(value);
    case 'list':
      return Array.isArray(value);
    case 'point':
      return isPoint(value);
    case 'points':
      return Array.isArray(value) && value.every(isPoint);
  }
};

const RULES = {
  guide: {
    v: { kind: 'number', required: true },
    id: { kind: 'text', required: true },
    title: { kind: 'text', required: true },
    builtFor: { kind: 'fields', required: true },
    meta: { kind: 'fields', required: true },
    callouts: { kind: 'fields', required: true },
    bindings: { kind: 'fields', required: true },
    base: { kind: 'names', required: true },
    unlisted: { kind: 'text', among: ['fitted'] },
    steps: { kind: 'list', required: true },
  },
  builtFor: { sha256: { kind: 'text', required: true }, parts: { kind: 'number', required: true } },
  meta: { minutes: { kind: 'number' }, people: { kind: 'number' }, intro: { kind: 'text' }, tools: { kind: 'fields', required: true } },
  tool: { name: { kind: 'text', required: true }, note: { kind: 'text' } },
  callout: { level: { kind: 'text', required: true, among: ['warning', 'caution', 'note'] }, text: { kind: 'text', required: true } },
  binding: { name: { kind: 'text', required: true }, pn: { kind: 'text' }, found: { kind: 'text' }, pieces: { kind: 'list' }, noShape: { kind: 'fields' } },
  noShape: { qty: { kind: 'number', required: true }, unit: { kind: 'text' } },
  step: {
    id: { kind: 'text', required: true },
    section: { kind: 'text' },
    title: { kind: 'text', required: true },
    text: { kind: 'text' },
    way: { kind: 'text' },
    items: { kind: 'list', required: true },
    at: { kind: 'names' },
    before: { kind: 'names' },
    tools: { kind: 'names' },
    torque: { kind: 'list' },
    checks: { kind: 'sentences' },
    camera: { kind: 'fields' },
    hide: { kind: 'names' },
    fade: { kind: 'names' },
    keep: { kind: 'names' },
  },
  item: { use: { kind: 'text', required: true }, qty: { kind: 'number' }, numbered: { kind: 'flag' }, order: { kind: 'text' }, move: { kind: 'fields' }, cable: { kind: 'fields' } },
  move: { from: { kind: 'text', among: ['above', 'below', 'front', 'rear', 'left', 'right'] }, vector: { kind: 'point' }, dist: { kind: 'number' }, how: { kind: 'text', among: ['slide', 'appear'] } },
  cable: { from: { kind: 'fields' }, to: { kind: 'fields' }, route: { kind: 'points' }, radius: { kind: 'number' } },
  end: { on: { kind: 'text' }, label: { kind: 'text' }, at: { kind: 'point' } },
  torque: { value: { kind: 'number', required: true }, unit: { kind: 'text', required: true, among: ['Nm', 'cNm', 'in-lb', 'ft-lb', 'kgf-cm'] }, on: { kind: 'text' }, note: { kind: 'text' } },
  camera: { view: { kind: 'text', among: ['front-left', 'front-right', 'rear-left', 'rear-right', 'top'] }, tiltDeg: { kind: 'number' }, zoom: { kind: 'number' } },
} satisfies Record<string, Record<string, Rule>>;

/** A cable end further than this from the part it should plug into is said, millimetres. */
const END_FAR = 25;
const STEP_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const SHAPE = 'The guide file is not a list of steps this viewer can read';

/** What the checker knows about one binding. */
interface Bound {
  key: string;
  shaped: boolean;
  /** Part indices, piece by piece; empty for something with no shape, or when an id was not found. */
  pieces: number[][];
  parts: number[];
  qty: number;
  /** -1 listed as fitted from the start, else the step that fits it; null when nothing does. */
  step: number | null;
  item: number;
}

/** Every problem, never just the first. Pure: no three.js, no page. */
export function checkGuide(value: unknown, parts: PartsFile): GuideProblem[] {
  const problems: GuideProblem[] = [];
  const say = (level: 'warn' | 'fail', code: string, message: string, about: { step?: string; binding?: string; data?: unknown } = {}) => {
    problems.push({ code, level, message, ...about });
  };
  const fail = (code: string, message: string, about?: { step?: string; binding?: string; data?: unknown }) => say('fail', code, message, about);
  const warn = (code: string, message: string, about?: { step?: string; binding?: string; data?: unknown }) => say('warn', code, message, about);

  /** Checks the fields of one object: no unknown names, every value of the right kind. */
  const fields = (object: Obj, where: string, rules: Record<string, Rule>, about?: { step?: string; binding?: string }): void => {
    for (const key of Object.keys(object)) {
      // (Object.hasOwn: a field called "toString" or "constructor" is unknown too, not found on every object.)
      if (isNote(key) || Object.hasOwn(rules, key)) continue;
      fail('FIELD_UNKNOWN', `${where} has a field this viewer does not know: "${key}". Check the spelling, or start the name with an underscore to keep it as a note.`, about);
    }
    for (const [key, rule] of Object.entries(rules)) {
      const given = object[key];
      if (given === undefined) {
        if (rule.required) fail('FIELD_TYPE', `${where}: "${key}" is missing.`, about);
      } else if (!fits(given, rule)) {
        fail('FIELD_TYPE', `${where}: "${key}" ${rule.among ? `must be one of: ${rule.among.join(', ')}` : MUST[rule.kind]}.`, about);
      }
    }
  };

  // ---- 1. Is it a guide at all, for this viewer and this model? ----
  if (!isObj(value)) {
    fail('GUIDE_SHAPE', `${SHAPE}: it is not a group of named fields.`);
    return problems;
  }
  // A draft saved from "Write the steps" is not a guide: it has no "v" on purpose.
  if (value.kind === 'assembly-guide-draft') {
    fail('GUIDE_IS_DRAFT', 'This file is a draft, not finished instructions. Open it in "Write the steps" to finish it.');
    return problems;
  }
  if (value.v !== GUIDE_VERSION) {
    if (isNumber(value.v)) fail('GUIDE_VERSION', `These instructions are written in format version ${value.v}, and this viewer reads version ${GUIDE_VERSION}.`);
    else if (value.v === undefined) fail('GUIDE_SHAPE', `${SHAPE}: "v" (the format version) is missing.`);
    else fail('GUIDE_SHAPE', `${SHAPE}: "v" (the format version) must be the number ${GUIDE_VERSION}, written without quotes.`);
    return problems;
  }
  let shapely = true;
  const guideRules: Record<string, Rule> = RULES.guide;
  for (const [key, rule] of Object.entries(guideRules)) {
    const given = value[key];
    if (given === undefined && !rule.required) continue;
    if (given !== undefined && fits(given, rule)) continue;
    shapely = false;
    fail('GUIDE_SHAPE', given === undefined ? `${SHAPE}: "${key}" is missing.` : `${SHAPE}: "${key}" ${rule.among ? `must be "${rule.among.join('" or "')}"` : MUST[rule.kind]}.`);
  }
  if (shapely && (value.steps as unknown[]).length === 0) {
    shapely = false;
    fail('GUIDE_SHAPE', `${SHAPE}: "steps" is empty.`);
  }
  if (!shapely) return problems;
  if (value.id !== parts.id) {
    fail('GUIDE_WRONG_MODEL', `These instructions are for "${String(value.id)}", but this model is "${parts.id}".`);
    return problems;
  }
  for (const key of Object.keys(value)) {
    if (!isNote(key) && !Object.hasOwn(guideRules, key)) fail('FIELD_UNKNOWN', `The guide has a field this viewer does not know: "${key}". Check the spelling, or start the name with an underscore to keep it as a note.`);
  }

  const builtFor = value.builtFor as Obj;
  fields(builtFor, 'The "builtFor" part of the guide', RULES.builtFor);
  // Never a silently wrong picture: a guide written for another conversion is not played at all, even
  // when every id it names is still found (an id can name another part after the CAD is revised).
  // guide:rebind compares the two conversions and says which steps still fit.
  if (isText(builtFor.sha256) && isNumber(builtFor.parts) && (builtFor.sha256 !== parts.source.sha256 || builtFor.parts !== parts.parts.length)) {
    fail('BUILT_FOR_OTHER', builtForOther(parts.id));
    return problems;
  }
  // A copy written by guide:rebind --write that still has places marked for the author (guideNotes.ts, RebindNotes): wherever a
  // mark is, on the top-level note or on a binding or step. Notes that do not agree with each other (one deleted or changed by
  // hand) are refused as well: what is still open can then not be told.
  const marks = rebindMarks(value);
  if (marks.count > 0 || !marks.consistent) {
    if (marks.count > 0) fail('REBIND_OPEN', rebindOpen(marks.count));
    if (!marks.consistent) fail('REBIND_DAMAGED', rebindDamaged());
    return problems;
  }
  const meta = value.meta as Obj;
  fields(meta, 'The "meta" part of the guide', RULES.meta);
  // A blank name would reach the start card and the kit list as an empty row.
  if ((value.title as string).trim() === '') fail('FIELD_TYPE', 'The guide: "title" is empty. Give the guide a name.');
  if (isNumber(meta.minutes) && meta.minutes <= 0) fail('FIELD_TYPE', 'The "meta" part of the guide: "minutes" must be more than 0.');
  if (isNumber(meta.people) && (!Number.isInteger(meta.people) || meta.people < 1)) fail('FIELD_TYPE', 'The "meta" part of the guide: "people" must be a whole number, 1 or more.');

  // ---- 2. Tools and callouts ----
  const tools = new Set<string>();
  if (isObj(meta.tools)) {
    for (const [key, tool] of Object.entries(meta.tools)) {
      if (isNote(key)) continue;
      tools.add(key);
      if (!isObj(tool)) fail('FIELD_TYPE', `The tool "${key}" ${MUST.fields}.`);
      else {
        fields(tool, `The tool "${key}"`, RULES.tool);
        if (isText(tool.name) && tool.name.trim() === '') fail('FIELD_TYPE', `The tool "${key}": "name" is empty.`);
      }
    }
  }
  const callouts = new Map<string, string>(); // key to level
  for (const [key, callout] of Object.entries(value.callouts as Obj)) {
    if (isNote(key)) continue;
    if (!isObj(callout)) {
      callouts.set(key, 'callout');
      fail('FIELD_TYPE', `The callout "${key}" ${MUST.fields}.`);
      continue;
    }
    const level = isText(callout.level) && RULES.callout.level.among.includes(callout.level) ? callout.level : 'callout';
    callouts.set(key, level);
    // An empty or missing text is said in its own words below.
    fields(callout, `The ${level} "${key}"`, { level: RULES.callout.level, text: { kind: 'text' } });
    if (!isText(callout.text) || callout.text.trim() === '') fail('CALLOUT_EMPTY', `The ${level} "${key}" has no text.`);
  }

  // ---- 3. Bindings: every id by lookup, no part twice ----
  const { partOfId, partsOfGroup } = indexParts(parts);
  const count = parts.parts.length;
  const bindingOf = new Int32Array(count).fill(-1);
  const bounds: Bound[] = [];
  const byKey = new Map<string, Bound>();
  let idsMissing = false;
  /** Every part that shares a ready-built unit of the bundle, by the unit's key. */
  const partsOfUnit = new Map<string, number[]>();
  parts.parts.forEach((part, index) => {
    const unit = part.explode?.unit;
    if (!unit) return;
    const list = partsOfUnit.get(unit);
    if (list) list.push(index);
    else partsOfUnit.set(unit, [index]);
  });

  for (const [key, binding] of Object.entries(value.bindings as Obj)) {
    if (isNote(key)) continue;
    const about = { binding: key };
    // (How many there are is not known until it has been read: a name whose pieces or noShape are written the wrong
    // way never gets a count, and no sentence then states one.)
    const bound: Bound = { key, shaped: false, pieces: [], parts: [], qty: NaN, step: null, item: -1 };
    bounds.push(bound);
    byKey.set(key, bound);
    if (key.trim() === '') fail('FIELD_TYPE', 'A name in the list of names is empty. Every name needs at least one character.', about);
    if (!isObj(binding)) {
      fail('FIELD_TYPE', `The name "${key}" ${MUST.fields}.`, about);
      continue;
    }
    fields(binding, `The name "${key}"`, RULES.binding, about);
    if (isText(binding.name) && binding.name.trim() === '') fail('FIELD_TYPE', `The name "${key}": "name" is empty. It is what the kit list and the steps call this piece.`, about);
    const hasPieces = binding.pieces !== undefined;
    const hasNoShape = binding.noShape !== undefined;
    if (hasPieces === hasNoShape) {
      fail('BINDING_SHAPE', `"${key}" must have either pieces or noShape, not both and not neither.`, about);
      bound.shaped = hasPieces;
      bound.qty = NaN; // how many there are cannot be told, so no step is held to a number
      continue;
    }
    if (hasNoShape) {
      if (!isObj(binding.noShape)) continue;
      fields(binding.noShape, `The name "${key}" ("noShape")`, RULES.noShape, about);
      const qty = binding.noShape.qty;
      if (isNumber(qty) && (!Number.isInteger(qty) || qty < 1)) fail('FIELD_TYPE', `The name "${key}" ("noShape"): "qty" must be a whole number, 1 or more.`, about);
      bound.qty = isNumber(qty) ? qty : NaN;
      continue;
    }
    bound.shaped = true;
    if (!Array.isArray(binding.pieces)) continue;
    if (binding.pieces.length === 0) {
      bound.qty = 0; // a count that is known: none
      fail('BINDING_SHAPE', `"${key}" has an empty list of pieces. Name at least one part, or use noShape for something the model does not show.`, about);
      continue;
    }
    let sound = true;
    /** Ids this name lists that the model does not have: said once for the name, not once per id. */
    const missing: string[] = [];
    const unknown = (id: string) => {
      sound = false;
      idsMissing = true;
      if (!missing.includes(id)) missing.push(id);
    };
    for (const piece of binding.pieces) {
      const indices: number[] = [];
      if (isText(piece)) {
        const part = partOfId.get(piece);
        const group = partsOfGroup.get(piece);
        if (part !== undefined) indices.push(part);
        else if (group && group.length > 0) indices.push(...group);
        else unknown(piece);
      } else if (isTexts(piece) && piece.length > 0) {
        for (const id of piece) {
          const part = partOfId.get(id);
          if (part !== undefined) indices.push(part);
          else if (partsOfGroup.has(id)) {
            sound = false;
            fail('BINDING_SHAPE', `"${key}" lists the ready-built group ${id} inside a piece. A piece written as a list holds single parts only; name the group by itself.`, about);
          } else unknown(id);
        }
      } else {
        sound = false;
        fail('FIELD_TYPE', `The name "${key}": each of its "pieces" must be a part id, or a list of part ids.`, about);
        continue;
      }
      const seen = new Set<number>();
      for (const index of indices) {
        const id = parts.parts[index]?.id ?? '';
        const other = bindingOf[index] ?? -1;
        if (seen.has(index) || other === bounds.length - 1) {
          sound = false;
          fail('PART_TWICE', `The part ${id} is named twice by "${key}". A part can belong to one piece only.`, about);
        } else if (other >= 0) {
          sound = false;
          fail('PART_TWICE', `The part ${id} is named by both "${bounds[other]?.key ?? ''}" and "${key}". A part can belong to one name only.`, about);
        } else bindingOf[index] = bounds.length - 1;
        seen.add(index);
      }
      bound.pieces.push(indices);
    }
    bound.qty = binding.pieces.length;
    if (missing.length > 0) {
      const what = missing.length === 1 ? 'a part that is not' : `${missing.length} parts that are not`;
      fail('BINDING_ID_UNKNOWN', `"${key}" names ${what} in this model: ${missing.join(', ')}. The model may have been converted again since the instructions were written.`, { ...about, data: { ids: missing } });
    }
    if (!sound) {
      // The pieces cannot be trusted: nothing further is worked out from them.
      bound.pieces = [];
      continue;
    }
    bound.parts = bound.pieces.flat();
    // The part number against the CAD file's own.
    if (isText(binding.pn)) {
      const cad = new Set(bound.parts.map((index) => parts.parts[index]?.pn).filter((pn): pn is string => !!pn));
      if (cad.size > 0 && !cad.has(binding.pn)) warn('PN_DIFFERS', `"${key}" says part number ${binding.pn}; the CAD file says ${[...cad].join(' and ')}.`, about);
    }
    // A piece that takes only some of a ready-built unit of the bundle.
    const splits = bound.pieces.some((piece) => {
      const units = new Set(piece.map((index) => parts.parts[index]?.explode?.unit).filter((unit): unit is string => !!unit));
      return [...units].some((unit) => !(partsOfUnit.get(unit) ?? []).every((index) => piece.includes(index)));
    });
    if (splits) warn('PIECE_SPLITS_UNIT', `"${key}" uses part of a piece the model treats as ready built.`, about);
  }

  const known = (key: string, where: string, list: string, about: { step?: string }): Bound | null => {
    const bound = byKey.get(key);
    if (!bound) fail('KEY_UNKNOWN', `${where} uses "${key}", which is not in the list of ${list}.`, about);
    return bound ?? null;
  };

  // ---- 4. What is fitted from the start ----
  for (const key of value.base as string[]) {
    const bound = known(key, 'The list of what is fitted from the start', 'names', {});
    if (!bound) continue;
    if (bound.step !== null) fail('FITTED_TWICE', `"${key}" is listed twice as fitted from the start.`, { binding: key });
    bound.step = -1;
  }

  // ---- 5. Steps: their own fields, and which step fits what ----
  const steps = value.steps as unknown[];
  const stepIds = new Map<string, number>();
  const whereOf = (index: number): string => {
    const step = steps[index];
    return isObj(step) && isText(step.id) ? `Step ${index + 1} ("${step.id}")` : `Step ${index + 1}`;
  };
  const idOf = (index: number): { step?: string } => {
    const step = steps[index];
    return isObj(step) && isText(step.id) ? { step: step.id } : {};
  };
  /** The items of a step that can be read at all. */
  const itemsOf = (step: Obj): { item: Obj; index: number }[] => (Array.isArray(step.items) ? step.items.map((item, index) => ({ item, index })).filter((each): each is { item: Obj; index: number } => isObj(each.item)) : []);

  steps.forEach((step, index) => {
    const where = whereOf(index);
    const about = idOf(index);
    if (!isObj(step)) {
      fail('FIELD_TYPE', `${where} ${MUST.fields}.`);
      return;
    }
    fields(step, where, RULES.step, about);
    if (isText(step.id)) {
      if (/^\d+$/.test(step.id)) fail('STEP_ID_BAD', `Step ${index + 1} is called "${step.id}". A step name needs a letter in it, so it cannot be mistaken for a step number.`, about);
      else if (step.id === 'done') fail('STEP_ID_BAD', `Step ${index + 1} is called "done". That name is kept for the end of the guide.`, about);
      else if (!STEP_ID.test(step.id)) fail('STEP_ID_BAD', `Step ${index + 1} is called "${step.id}". A step name uses lower-case letters, digits and hyphens only.`, about);
      const first = stepIds.get(step.id);
      if (first !== undefined) fail('STEP_ID_REPEATED', `Step ${index + 1} has the same name as step ${first + 1}: "${step.id}". Every step needs its own name.`, about);
      else stepIds.set(step.id, index);
    }
    if (isText(step.title) && step.title.trim() === '') fail('FIELD_TYPE', `${where}: "title" is empty.`, about);
    if (isTexts(step.before)) {
      for (const key of step.before) if (!callouts.has(key)) fail('KEY_UNKNOWN', `${where} uses "${key}", which is not in the list of warnings, cautions and notes.`, about);
    }
    if (isTexts(step.tools)) {
      for (const key of step.tools) if (!tools.has(key)) fail('KEY_UNKNOWN', `${where} uses "${key}", which is not in the list of tools.`, about);
    }
    for (const list of ['at', 'hide', 'fade', 'keep'] as const) {
      const keys = step[list];
      if (isTexts(keys)) for (const key of keys) known(key, where, 'names', about);
    }
    if (Array.isArray(step.torque)) {
      step.torque.forEach((torque, at) => {
        const torqueWhere = `${where}, torque ${at + 1}`;
        if (!isObj(torque)) {
          fail('FIELD_TYPE', `${torqueWhere} ${MUST.fields}.`, about);
          return;
        }
        fields(torque, torqueWhere, RULES.torque, about);
        if (isNumber(torque.value) && torque.value <= 0) fail('FIELD_TYPE', `${torqueWhere}: "value" must be more than 0.`, about);
        if (isText(torque.on)) known(torque.on, where, 'names', about);
      });
      if (step.torque.length > 0 && !(isTexts(step.tools) && step.tools.length > 0)) warn('TORQUE_NO_TOOL', `${where} gives a torque but names no tool.`, about);
    }
    if (isObj(step.camera)) {
      fields(step.camera, `${where} ("camera")`, RULES.camera, about);
      const { tiltDeg, zoom } = step.camera;
      if (isNumber(tiltDeg) && (tiltDeg < 0 || tiltDeg > 90)) fail('FIELD_TYPE', `${where} ("camera"): "tiltDeg" must be between 0 and 90.`, about);
      if (isNumber(zoom) && zoom <= 0) fail('FIELD_TYPE', `${where} ("camera"): "zoom" must be more than 0.`, about);
    }
    if (!Array.isArray(step.items)) return;
    step.items.forEach((item, at) => {
      const itemWhere = `${where}, item ${at + 1}`;
      if (!isObj(item)) {
        fail('FIELD_TYPE', `${itemWhere} ${MUST.fields}.`, about);
        return;
      }
      fields(item, itemWhere, RULES.item, about);
      if (!isText(item.use)) return;
      const bound = known(item.use, where, 'names', about);
      if (!bound) return;
      const aboutBoth = { ...about, binding: bound.key };
      if (isNumber(item.qty) && Number.isFinite(bound.qty) && item.qty !== bound.qty) {
        fail('QTY_MISMATCH', bound.shaped ? `${where} says ${item.qty} of "${bound.key}", but ${bound.qty} are bound.` : `${where} says ${item.qty} of "${bound.key}", but the list of names says ${bound.qty}.`, aboutBoth);
      }
      if (bound.shaped) {
        if (bound.step === -1) fail('FITTED_TWICE', `"${bound.key}" is listed as fitted from the start and is fitted again in step ${index + 1}.`, aboutBoth);
        else if (bound.step === index) fail('FITTED_TWICE', `"${bound.key}" is fitted twice in step ${index + 1}.`, aboutBoth);
        else if (bound.step !== null) fail('FITTED_TWICE', `"${bound.key}" is fitted in step ${bound.step + 1} and again in step ${index + 1}.`, aboutBoth);
        else {
          bound.step = index;
          bound.item = at;
        }
      }
      if (item.numbered === true && !(isText(item.order) && item.order.trim() !== '')) {
        // (How many there are is not always known: a name with both pieces and noShape, or with pieces that are not a list. Then no count is said.)
        const many = Number.isFinite(bound.qty) && bound.qty > 0 ? `${bound.qty} of ` : '';
        warn('NUMBERED_NO_ORDER', `${where} numbers ${many}"${bound.key}" but does not say the order in words.`, aboutBoth);
      }
      if (isObj(item.move)) {
        fields(item.move, `${itemWhere} ("move")`, RULES.move, about);
        if (isNumber(item.move.dist) && item.move.dist <= 0) fail('FIELD_TYPE', `${itemWhere} ("move"): "dist" must be more than 0.`, about);
        if (isPoint(item.move.vector) && Math.hypot(...item.move.vector) < 1e-9) fail('FIELD_TYPE', `${itemWhere} ("move"): "vector" must not be all zeros.`, about);
      }
    });
  });

  // ---- 6. Steps again, now that it is known where everything is fitted: cables, places to look, directions ----
  /** True when a binding is in place before item `item` of step `step`. Something no step fits counts as there from the start. */
  const fittedBefore = (bound: Bound, step: number, item: number): boolean => bound.step === null || bound.step < step || (bound.step === step && bound.item < item);
  const lateWords = (bound: Bound, step: number): string => (bound.step === step ? 'which is only fitted later in the same step' : `which is only fitted in step ${(bound.step ?? 0) + 1}`);
  const boxOf = (bound: Bound): Box3 | null => unionBox(parts, bound.parts);
  const gapTo = (point: Vec3, box: Box3): number => Math.hypot(...point.map((v, k) => Math.max((box[0][k] ?? 0) - v, 0, v - (box[1][k] ?? 0))));

  steps.forEach((step, index) => {
    if (!isObj(step)) return;
    const where = whereOf(index);
    const about = idOf(index);
    let somethingToShow = false;
    for (const { item, index: at } of itemsOf(step)) {
      const bound = isText(item.use) ? byKey.get(item.use) : undefined;
      if (!bound) continue;
      const aboutBoth = { ...about, binding: bound.key };
      const cable = item.cable;
      if (cable === undefined) {
        if (!bound.shaped) continue;
        somethingToShow = true;
        // Which way it comes in: said, or known from the model, or guessed.
        const move = isObj(item.move) ? (item.move as Move) : undefined;
        if (move?.how === 'appear') continue;
        const guessed = bound.pieces.some((piece) => arrivalDirection(piece, move, parts).guessed);
        if (guessed) warn('MOVE_NO_DIRECTION', `${where}: nothing says which way "${bound.key}" comes in, so it comes straight down.`, aboutBoth);
        continue;
      }
      // A cable run.
      somethingToShow = true;
      if (item.move !== undefined) fail('MOVE_ON_CABLE', `${where} gives a cable a direction to arrive from. Cables are drawn along their route, never moved.`, aboutBoth);
      // (A name with both pieces and noShape has no count to go by: that mistake is said in its own words.)
      if (bound.shaped && Number.isFinite(bound.qty) && bound.qty > 0 && bound.qty !== 1) fail('CABLE_NOT_ONE', `${where}: "${bound.key}" holds ${bound.qty} pieces. A cable item is one cable.`, aboutBoth);
      if (!isObj(cable)) continue; // said above as a wrong kind of field
      fields(cable, `${where}, item ${at + 1} ("cable")`, RULES.cable, about);
      const route = Array.isArray(cable.route) && cable.route.every(isPoint) ? (cable.route as Vec3[]) : undefined;
      if (route && route.length < 2) fail('FIELD_TYPE', `${where}, item ${at + 1} ("cable"): "route" needs two points or more.`, about);
      if (isNumber(cable.radius) && cable.radius <= 0) fail('FIELD_TYPE', `${where}, item ${at + 1} ("cable"): "radius" must be more than 0.`, about);
      let endsNamed = true;
      (['from', 'to'] as const).forEach((side) => {
        const end = cable[side];
        if (!isObj(end) || !isText(end.on) || !isText(end.label) || end.label.trim() === '') {
          endsNamed = false;
          return;
        }
        fields(end, `${where}, item ${at + 1} ("cable", "${side}")`, RULES.end, about);
        const on = known(end.on, where, 'names', about);
        if (!on) return;
        if (!on.shaped) {
          fail('CABLE_ENDS', `${where} plugs a cable into "${on.key}", which has no shape in the model.`, aboutBoth);
          return;
        }
        if (!fittedBefore(on, index, at)) fail('CABLE_END_NOT_FITTED', `${where} plugs a cable into "${on.key}", ${lateWords(on, index)}.`, aboutBoth);
        const box = boxOf(on);
        const given = isPoint(end.at) ? end.at : undefined;
        const point = given ?? (route && route.length >= 2 ? route[side === 'from' ? 0 : route.length - 1] : undefined);
        if (!point) warn('CABLE_END_ROUGH', `${where}: the end "${end.label}" has no position, so its mark is placed roughly on the part.`, aboutBoth);
        else if (box) {
          const gap = gapTo(point, box);
          if (gap > END_FAR) {
            const what = given ? `the position given for the end "${end.label}"` : `the ${side === 'from' ? 'first' : 'last'} point of the route`;
            warn('CABLE_END_FAR', `${where}: ${what} is ${Math.round(gap)} mm from "${on.key}", where it should plug in.`, aboutBoth);
          }
        }
      });
      if (!endsNamed) fail('CABLE_ENDS', `${where} fits a cable without naming its two connectors.`, aboutBoth);
      if (!bound.shaped && !route) warn('CABLE_NO_ROUTE', `${where}: "${bound.key}" has no shape in the model and no route. Both ends are marked, but no cable is drawn.`, aboutBoth);
    }
    // Where the picture looks when nothing in the step has a shape.
    if (isTexts(step.at)) {
      for (const key of step.at) {
        const bound = byKey.get(key);
        if (!bound || !bound.shaped) continue;
        // Said once: a place that is not there yet is not also "nowhere to look".
        if (!fittedBefore(bound, index, Infinity)) fail('AT_NOT_FITTED', `${where} points at "${key}", ${lateWords(bound, index)}.`, { ...about, binding: key });
        somethingToShow = true;
      }
    }
    if (!somethingToShow) fail('STEP_NOTHING_TO_SHOW', `${where} fits nothing with a shape and has no "at", so the picture would not know where to look.`, about);
  });

  // ---- 7. A screw fitted before the part it holds down ----
  const saidPairs = new Set<string>();
  parts.parts.forEach((part, index) => {
    const host = part.explode?.host;
    const hostIndex = typeof host === 'string' ? partOfId.get(host) : undefined;
    if (hostIndex === undefined) return;
    const mine = bounds[bindingOf[index] ?? -1];
    const theirs = bounds[bindingOf[hostIndex] ?? -1];
    if (!mine || !theirs || mine === theirs || theirs.step === null || theirs.step < 0) return;
    const myStep = mine.step ?? -1;
    if (!(myStep < theirs.step || (myStep === theirs.step && mine.item < theirs.item))) return;
    const pair = `${mine.key}|${theirs.key}`;
    if (saidPairs.has(pair)) return;
    saidPairs.add(pair);
    const when = myStep === theirs.step ? `"${theirs.key}" is only fitted later in the same step` : `"${theirs.key}" is only fitted in step ${theirs.step + 1}`;
    if (myStep < 0) warn('FASTENER_BEFORE_HOST', `"${mine.key}" is listed as fitted from the start, before the part it holds down: ${when}.`, { binding: mine.key });
    else warn('FASTENER_BEFORE_HOST', `${whereOf(myStep)} fits "${mine.key}" before the part it holds down: ${when}.`, { ...idOf(myStep), binding: mine.key });
  });

  // ---- 8. Is every part and every name accounted for? ----
  let unnamed = 0;
  for (let index = 0; index < count; index++) if ((bindingOf[index] ?? -1) < 0) unnamed += 1;
  if (unnamed > 0 && value.unlisted !== 'fitted' && !idsMissing) {
    warn('PARTS_UNNAMED', `${unnamed} ${unnamed === 1 ? 'part' : 'parts'} of the model ${unnamed === 1 ? 'is' : 'are'} not named by the instructions. ${unnamed === 1 ? 'It is' : 'They are'} shown as fitted from the start. Add "unlisted": "fitted" to say that is intended.`, { data: { parts: unnamed } });
  }
  const used = new Set<string>();
  for (const step of steps) if (isObj(step)) for (const { item } of itemsOf(step)) if (isText(item.use)) used.add(item.use);
  for (const bound of bounds) {
    if (bound.step !== null) continue;
    if (bound.shaped) warn('NEVER_FITTED', `"${bound.key}" is not fitted by any step and is not listed as fitted from the start. It is shown as fitted from the start.`, { binding: bound.key });
    else if (!used.has(bound.key)) warn('NOT_USED', `"${bound.key}" is in the kit list, but no step uses it.`, { binding: bound.key });
  }
  return problems;
}

/** The one sentence for a guide written for another conversion of the model. */
export function builtForOther(modelId: string): string {
  return `These steps were written for another conversion of this model (the CAD file has changed since), so they are not shown, because a picture could point at the wrong part: to see which steps still fit, run "npm run guide:rebind -- <this guide.json> --to <the folder of ${modelId}> --from <the folder of the old model>".`;
}

/** The one sentence for a guide:rebind copy with steps still marked for the author. */
export function rebindOpen(marked: number): string {
  return `After the CAD changed, guide:rebind marked ${marked} ${marked === 1 ? 'place' : 'places'} in these instructions as needing the author, so the steps are not shown yet: open this guide in "Write the steps", put right what is marked, and save the finished guide.`;
}

/** The one sentence for a guide whose guide:rebind notes do not agree with each other (one was deleted or changed by hand). */
export function rebindDamaged(): string {
  return 'The notes guide:rebind left in these instructions do not agree with each other, so the steps are not shown: run "npm run guide:rebind" again with --write to make a fresh copy.';
}

/** What guide:rebind left in a guide: every place it marked for the author, and whether its notes agree with each other. */
export interface RebindMarks {
  /** Every binding whose own "_rebind" says needs: 'author', with that mark as written. */
  bindings: Map<string, Obj>;
  /** Every step whose own "_rebind" says needs: 'author'. */
  steps: string[];
  /** How many places are marked, on the entries themselves or in the top-level note, each counted once. */
  count: number;
  /**
   * True when there is nothing of guide:rebind in the guide, or exactly what it writes: a top-level note whose "steps" and
   * "bindings" are lists of names; the bindings marked { needs: 'author' } are exactly its "bindings", the steps marked so are
   * exactly its "steps", and every marked step uses a marked binding or names one that is not in the guide. A binding may also
   * carry { renamed: {...} }, which is not a mark. Any other "_rebind" on a binding or a step is not agreed.
   */
  consistent: boolean;
}

/** The names a step uses, as guide:rebind reads them (tools/rebind.mjs, stepUses). */
function namesOfStep(step: Obj): string[] {
  const out: string[] = [];
  const add = (key: unknown): void => {
    if (isText(key)) out.push(key);
  };
  for (const item of Array.isArray(step.items) ? step.items : []) {
    if (!isObj(item)) continue;
    add(item.use);
    if (isObj(item.cable)) {
      add(isObj(item.cable.from) ? item.cable.from.on : undefined);
      add(isObj(item.cable.to) ? item.cable.to.on : undefined);
    }
  }
  for (const list of [step.at, step.hide, step.fade, step.keep]) for (const key of Array.isArray(list) ? list : []) add(key);
  for (const torque of Array.isArray(step.torque) ? step.torque : []) if (isObj(torque)) add(torque.on);
  return out;
}

/** Reads every "_rebind" of a guide: the top-level note, and the marks on its bindings and steps. Never throws. */
export function rebindMarks(guide: unknown): RebindMarks {
  const bindings = new Map<string, Obj>();
  const steps: string[] = [];
  if (!isObj(guide)) return { bindings, steps, count: 0, consistent: true };
  /** A "_rebind" on an entry that is neither a mark nor a rename. */
  let stray = false;
  const table = isObj(guide.bindings) ? guide.bindings : {};
  for (const [key, binding] of Object.entries(table)) {
    if (isNote(key) || !isObj(binding) || binding._rebind === undefined) continue;
    const mark = binding._rebind;
    if (isObj(mark) && mark.needs === 'author') bindings.set(key, mark);
    else if (!(isObj(mark) && mark.needs === undefined && isObj(mark.renamed))) stray = true;
  }
  const uses = new Map<string, string[]>();
  for (const step of Array.isArray(guide.steps) ? guide.steps : []) {
    if (!isObj(step) || step._rebind === undefined) continue;
    const mark = step._rebind;
    if (isObj(mark) && mark.needs === 'author' && isText(step.id)) {
      steps.push(step.id);
      uses.set(step.id, namesOfStep(step));
    } else stray = true;
  }
  const top = guide._rebind;
  const listed = isObj(top) && isTexts(top.steps) && isTexts(top.bindings) ? { steps: top.steps, bindings: top.bindings } : null;
  const places = new Set([...[...bindings.keys(), ...(listed?.bindings ?? [])].map((key) => `binding ${key}`), ...[...steps, ...(listed?.steps ?? [])].map((id) => `step ${id}`)]);
  if (top === undefined && !stray && bindings.size === 0 && steps.length === 0) return { bindings, steps, count: 0, consistent: true };
  const sameSet = (a: readonly string[], b: readonly string[]): boolean => {
    const left = new Set(a);
    const right = new Set(b);
    return left.size === right.size && [...left].every((key) => right.has(key));
  };
  const consistent =
    !stray &&
    listed !== null &&
    sameSet(listed.bindings, [...bindings.keys()]) &&
    sameSet(listed.steps, steps) &&
    steps.every((id) => (uses.get(id) ?? []).some((key) => bindings.has(key) || !Object.hasOwn(table, key)));
  return { bindings, steps, count: places.size, consistent };
}

/** The worst level in a list of problems. */
export function guideResult(problems: readonly GuideProblem[]): 'pass' | 'warn' | 'fail' {
  if (problems.some((problem) => problem.level === 'fail')) return 'fail';
  return problems.length > 0 ? 'warn' : 'pass';
}
