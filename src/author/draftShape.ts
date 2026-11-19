/**
 * Is this value a whole draft? Every field every later function reads is looked at here, all the
 * way down, so that a draft file that was cut short or edited by hand is refused with one plain
 * sentence when it is opened, and never accepted and then found broken in the middle of the work.
 *
 * Fields this version does not know are let through (a later version may add some); a field it
 * does know must be of the kind it expects. Nothing here throws.
 */

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string';
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isFlag = (value: unknown): value is boolean => typeof value === 'boolean';
const isTexts = (value: unknown): value is string[] => Array.isArray(value) && value.every(isText);
const textOrNull = (value: unknown): boolean => value === null || isText(value);
const numberOrNull = (value: unknown): boolean => value === null || isNumber(value);
/** A field that may be left out: when it is there, it must pass. */
const maybe = (value: unknown, good: (value: unknown) => boolean): boolean => value === undefined || good(value);
const oneOf =
  (...allowed: readonly unknown[]) =>
  (value: unknown): boolean =>
    allowed.includes(value);
const listOf =
  (good: (value: unknown) => boolean) =>
  (value: unknown): boolean =>
    Array.isArray(value) && value.every(good);

const UNIT = oneOf('Nm', 'cNm', 'in-lb', 'ft-lb', 'kgf-cm');
const LEVEL = oneOf('warning', 'caution', 'note');
const SIDE = oneOf('above', 'below', 'front', 'rear', 'left', 'right');

/** Where a fact stood in the author's file. */
function isWhere(value: unknown): boolean {
  return (
    isObj(value) && isText(value.place) && isText(value.text) && maybe(value.sheet, isText) && maybe(value.row, isNumber) && maybe(value.col, isText) && maybe(value.para, isNumber) && maybe(value.from, isNumber) && maybe(value.to, isNumber)
  );
}

/** One fact read from the file: a value of the right kind, its place and its rule. */
const said =
  (good: (value: unknown) => boolean) =>
  (value: unknown): boolean =>
    isObj(value) && good(value.value) && isWhere(value.at) && isText(value.rule);
const saidText = said(isText);
const saidNumber = said(isNumber);

function isFileStep(value: unknown): boolean {
  if (!isObj(value) || !isText(value.key) || !isWhere(value.at) || !isText(value.label) || !oneOf('file', 'read')(value.by)) return false;
  if (!maybe(value.section, saidText) || !maybe(value.title, saidText) || !maybe(value.way, saidText) || !maybe(value.goesOn, saidText)) return false;
  if (!listOf(saidText)(value.details) || !listOf(saidText)(value.tools) || !listOf(saidText)(value.checks) || !listOf(saidText)(value.flags)) return false;
  const torque = said((each) => isObj(each) && isNumber(each.value) && UNIT(each.unit) && maybe(each.note, isText) && textOrNull(each.line));
  const callout = said((each) => isObj(each) && LEVEL(each.level) && isText(each.text) && maybe(each.placed, oneOf('between', 'first')));
  return listOf(torque)(value.torque) && listOf(callout)(value.callouts);
}

function isFileLine(value: unknown): boolean {
  if (!isObj(value) || !isText(value.key) || !textOrNull(value.step) || !isWhere(value.at)) return false;
  for (const field of ['pn', 'name', 'cadName', 'unit', 'found', 'order']) if (!maybe(value[field], saidText)) return false;
  if (!maybe(value.qty, saidNumber) || !maybe(value.fitted, said(oneOf(true))) || !maybe(value.noShape, said(oneOf(true))) || !maybe(value.from, said(SIDE))) return false;
  const cable = value.cable;
  if (cable !== undefined && !(isObj(cable) && ['fromPart', 'fromLabel', 'toPart', 'toLabel'].every((end) => maybe(cable[end], saidText)))) return false;
  return maybe(value.level, isNumber) && maybe(value.parent, isText);
}

function isFileNote(value: unknown): boolean {
  // (A torque that is asked about before it is written: its reading must be a whole torque, since the author may keep it with one press.)
  const check = (each: unknown): boolean =>
    isObj(each) && isObj(each.reading) && isNumber(each.reading.value) && each.reading.value > 0 && UNIT(each.reading.unit) && maybe(each.reading.note, isText) && isText(each.sentence) && isText(each.other) && isText(each.rule) && maybe(each.self, oneOf(true)) && maybe(each.heading, isText) && maybe(each.unitHeading, isText);
  return (
    isObj(value) && isText(value.code) && oneOf('stop', 'check', 'info')(value.level) && isText(value.message) && maybe(value.at, isWhere) && maybe(value.step, isText) && maybe(value.line, isText) && maybe(value.unit, (unit) => unit === null || UNIT(unit)) && maybe(value.check, check) &&
    maybe(value.mayNotBeTorque, oneOf(true))
  );
}

/** What was read from the author's file, as the readers make it. */
function isIntake(value: unknown): boolean {
  if (!isObj(value) || !oneOf('steps', 'bom', 'procedure')(value.input)) return false;
  const file = value.file;
  if (!isObj(file) || !isText(file.name) || !isText(file.type) || !maybe(file.sheet, isText) || !maybe(file.headerRow, isNumber) || !maybe(file.encoding, isText)) return false;
  const column = (each: unknown): boolean => isObj(each) && isText(each.col) && isText(each.heading) && isText(each.role) && maybe(each.unitHint, isText);
  if (!maybe(value.columns, listOf(column))) return false;
  const about = value.about;
  if (!isObj(about) || !maybe(about.title, saidText) || !maybe(about.minutes, saidNumber) || !maybe(about.people, saidNumber) || !maybe(about.intro, saidText) || !listOf(saidText)(about.tools)) return false;
  return listOf(isFileStep)(value.steps) && listOf(isFileLine)(value.lines) && listOf(isFileNote)(value.notes);
}

function isMatch(value: unknown): boolean {
  if (!isObj(value) || !oneOf('sure', 'check', 'none')(value.band) || !isFlag(value.tie) || !textOrNull(value.question)) return false;
  const candidate = (each: unknown): boolean => isObj(each) && isText(each.kind) && oneOf('cad-name', 'pn', 'pn-name', 'alias', 'pn-near', 'name')(each.how) && numberOrNull(each.score) && maybe(each.near, isText) && isFlag(each.inside);
  return listOf(candidate)(value.candidates);
}

function isUse(value: unknown): boolean {
  if (value === null) return true;
  if (!isObj(value)) return false;
  if (value.as === 'out') return true;
  if (value.as === 'noShape') return isNumber(value.qty) && maybe(value.unit, isText);
  if (value.as !== 'parts') return false;
  const piece = (each: unknown): boolean => isText(each) || isTexts(each);
  const seen = (each: unknown): boolean => isObj(each) && textOrNull(each.cad) && textOrNull(each.pn) && isText(each.class) && isNumber(each.parts);
  return isText(value.kind) && listOf(piece)(value.pieces) && oneOf('cad-name', 'pn', 'pn-name', 'alias', 'name', 'author')(value.how) && maybe(value.score, isNumber) && oneOf('all', 'holds', 'author')(value.which) && isFlag(value.offered) && listOf(seen)(value.seen) && maybe(value.where, isText);
}

function isRow(value: unknown): boolean {
  if (!isObj(value) || !isText(value.key) || !isText(value.bindingKey) || !isText(value.name) || !textOrNull(value.pn) || !oneOf('file', 'model', null)(value.pnFrom) || !textOrNull(value.found)) return false;
  const stated = value.said;
  if (!isObj(stated) || !maybe(stated.pn, isText) || !maybe(stated.name, isText) || !maybe(stated.qty, isNumber)) return false;
  if (!numberOrNull(value.want) || !isMatch(value.match) || !isUse(value.use) || !oneOf('tool', 'author', null)(value.by)) return false;
  if (!isFlag(value.numbered) || !textOrNull(value.order) || !isFlag(value.orderAnswered) || !oneOf('above', 'below', 'front', 'rear', 'left', 'right', null)(value.from)) return false;
  const end = (each: unknown): boolean => isObj(each) && textOrNull(each.row) && isText(each.label);
  if (value.cable !== null && !(isObj(value.cable) && end(value.cable.from) && end(value.cable.to))) return false;
  const carry = value.carry;
  if (carry !== undefined && !(isObj(carry) && maybe(carry.binding, isObj) && maybe(carry.item, isObj))) return false;
  const again = (each: unknown): boolean => isObj(each) && textOrNull(each.was) && isText(each.why) && isFlag(each.gone);
  return isTexts(value.edited) && maybe(value.splitOf, isText) && maybe(value.again, again);
}

function isStep(value: unknown): boolean {
  if (!isObj(value) || !isText(value.id) || !textOrNull(value.from) || !oneOf('file', 'read', 'suggested', 'author')(value.origin) || !isFlag(value.confirmed) || !isText(value.title)) return false;
  if (!maybe(value.section, isText) || !maybe(value.text, isText) || !maybe(value.way, isText) || !maybe(value.carry, isObj)) return false;
  for (const list of ['rows', 'at', 'before', 'tools', 'checks', 'edited']) if (!isTexts(value[list])) return false;
  const torque = (each: unknown): boolean => isObj(each) && isNumber(each.value) && UNIT(each.unit) && textOrNull(each.row) && maybe(each.note, isText) && (each.at === null || isWhere(each.at)) && maybe(each.rule, isText) && maybe(each.carry, isObj);
  return listOf(torque)(value.torque);
}

const isTool = (value: unknown): boolean => isObj(value) && isText(value.name) && maybe(value.note, isText) && listOf(isWhere)(value.at) && maybe(value.rule, isText) && maybe(value.carry, isObj);
const isCallout = (value: unknown): boolean =>
  isObj(value) && LEVEL(value.level) && isText(value.text) && listOf(isWhere)(value.at) && maybe(value.rule, isText) && maybe(value.placed, oneOf('between', 'first')) && maybe(value.placedOk, isFlag) && maybe(value.carry, isObj);
const isAlias = (value: unknown): boolean => isObj(value) && isText(value.said) && oneOf('name', 'pn')(value.from) && isObj(value.to) && maybe(value.to.pn, isText) && maybe(value.to.cad, isText) && maybe(value.to.shape, isText);

/** What is wrong with the shape of a draft, as the end of a sentence; '' when every part of it is of the kind it must be. */
export function draftFault(value: Obj): string {
  const text = (key: string) => isText(value[key]);
  if (!text('id') || !text('name') || !text('savedAt') || !text('title')) return 'its name, title or date is missing';
  if (!isNumber(value.rev)) return 'its revision number is missing';
  const made = value.for;
  if (!isObj(made) || !isText(made.guideId) || !isText(made.sha256) || !isNumber(made.parts)) return 'it does not say which model it is for';
  if (!isObj(value.about) || !isObj(value.tools) || !isObj(value.callouts) || !isObj(value.answered)) return 'a part of it is missing';
  if (value.intake !== null && !(isObj(value.intake) && Array.isArray(value.intake.steps) && Array.isArray(value.intake.lines) && Array.isArray(value.intake.notes) && isObj(value.intake.about))) return 'what was read from the file is missing';
  if (!Array.isArray(value.rows) || !Array.isArray(value.steps) || !isTexts(value.fitted) || !Array.isArray(value.aliases)) return 'its rows or steps are missing';
  if (!isFlag(value.fittedConfirmed) || !isFlag(value.restFitted)) return 'a part of it is missing';
  if (!maybe(value.about.minutes, isNumber) || !maybe(value.about.people, isNumber) || !maybe(value.about.intro, isText)) return 'what it says about the guide cannot be read';
  if (!Object.values(value.answered).every(isText) || !maybe(value.readAt, isText) || !maybe(value.reopened, isTexts) || !maybe(value.carry, isObj)) return 'a part of it cannot be read';
  if (value.intake !== null && !isIntake(value.intake)) return 'what was read from the file cannot be read';
  const keys = new Set<string>();
  for (const row of value.rows as unknown[]) {
    if (!isRow(row)) return 'one of its rows cannot be read';
    const key = (row as Obj).key as string;
    if (keys.has(key)) return 'two of its rows have the same key';
    keys.add(key);
  }
  const ids = new Set<string>();
  for (const step of value.steps as unknown[]) {
    if (!isStep(step)) return 'one of its steps cannot be read';
    const id = (step as Obj).id as string;
    if (ids.has(id)) return 'two of its steps have the same name';
    ids.add(id);
  }
  if (!Object.values(value.tools).every(isTool)) return 'one of its tools cannot be read';
  if (!Object.values(value.callouts).every(isCallout)) return 'one of its warnings cannot be read';
  if (!(value.aliases as unknown[]).every(isAlias)) return 'one of the names it remembers cannot be read';
  return '';
}
