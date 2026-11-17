/**
 * Test only: what an author presses for each instruction fixture of the stand-in, typed by hand
 * as a script. `npm run fixtures:expected` runs each script once and writes the actions it took
 * to expected/<name>.decisions.json; the acceptance test then applies that file as it stands.
 *
 * A script names rows the way an author sees them (by their words and where they stand), and
 * parts by their name in the CAD file. It never looks at what the answer "should" be.
 */
import { groupsOf } from '../ingest/clusters';
import type { Kind } from '../ingest/kinds';
import type { Piece } from '../schema/guide';
import type { DraftFile, DraftRow } from './draft';
import { openQuestions, type Question } from './questions';
import { reduceDraft, type DraftAction } from './reduce';
import type { Model } from './testkit';

export class Author {
  draft: DraftFile;
  readonly actions: DraftAction[] = [];
  constructor(
    draft: DraftFile,
    readonly model: Model,
  ) {
    this.draft = draft;
  }

  /** Presses something. An action that changes nothing is a mistake in the script. */
  press(action: DraftAction): void {
    const out = reduceDraft(this.draft, action, this.model);
    if (out.draft === this.draft) throw new Error(`This changed nothing: ${JSON.stringify(action)}`);
    this.draft = out.draft;
    this.actions.push(action);
  }

  questions(): Question[] {
    return openQuestions(this.draft, this.model.parts, this.model.kinds);
  }

  /** The n-th row (from 1) with this name, in the order of the review; `where` narrows it to what arrives fitted or to one step (from 1). */
  row(name: string, nth = 1, where?: 'fitted' | number): DraftRow {
    const order = [...this.draft.fitted, ...this.draft.steps.flatMap((step) => step.rows)];
    const inPlace = (key: string): boolean => where === undefined || (where === 'fitted' ? this.draft.fitted.includes(key) : (this.draft.steps[where - 1]?.rows.includes(key) ?? false));
    const hits = order
      .map((key) => this.draft.rows.find((row) => row.key === key))
      .filter((row): row is DraftRow => row !== undefined && row.name.toLowerCase() === name.toLowerCase() && inPlace(row.key) && row.use?.as !== 'out');
    const row = hits[nth - 1];
    if (!row) throw new Error(`There is no row ${nth} named "${name}"${where !== undefined ? ` in ${where}` : ''}.`);
    return row;
  }

  /** The kind with this CAD name; `pieces` tells two kinds of one name apart by how many the model has. */
  kind(cad: string | null, pieces?: number): Kind {
    const hits = this.model.kinds.filter((kind) => kind.inside === null && kind.cad === cad && (pieces === undefined || kind.pieces.length === pieces));
    if (hits.length !== 1 || !hits[0]) throw new Error(`${hits.length} kinds are called ${String(cad)}.`);
    return hits[0];
  }

  /** The step (from 1). */
  step(n: number): string {
    const step = this.draft.steps[n - 1];
    if (!step) throw new Error(`There is no step ${n}.`);
    return step.id;
  }

  /** The step with this title. */
  stepTitled(title: string): string {
    const step = this.draft.steps.find((each) => each.title === title);
    if (!step) throw new Error(`There is no step titled "${title}".`);
    return step.id;
  }

  /** The pieces of one group of "Which ones", by its label. */
  group(kind: Kind, label: string): Piece[] {
    const group = groupsOf(kind, this.model.parts).find((each) => each.label === label);
    if (!group) throw new Error(`There is no group "${label}". There are: ${groupsOf(kind, this.model.parts).map((each) => each.label).join(' / ')}`);
    return group.pieces.map((piece) => kind.pieces[piece] ?? '');
  }

  bind(row: DraftRow, cad: string | null, pieces?: number): void {
    this.press({ type: 'bind', row: row.key, kind: this.kind(cad, pieces).id });
  }

  yes(row: DraftRow): void {
    this.press({ type: 'yes', row: row.key });
  }

  /** Presses the answer with this label on the question that is open for a row. */
  answer(row: DraftRow, label: string): void {
    const question = this.questions().find((each) => each.row === row.key);
    const answer = question?.answers.find((each) => each.label === label);
    if (!answer?.action) throw new Error(`"${row.name}" has no answer "${label}" to press. Open: ${question ? `${question.code}: ${question.answers.map((each) => each.label).join(' / ')}` : 'nothing'}`);
    this.press(answer.action);
  }

  /** Presses the answer with this label on a question of a step, or of the whole guide. */
  answerCode(code: string, label: string, step?: string): void {
    const question = this.questions().find((each) => each.code === code && each.row === undefined && (step === undefined || each.step === step));
    const answer = question?.answers.find((each) => each.label === label);
    if (!answer?.action) throw new Error(`There is no ${code} with an answer "${label}" to press.`);
    this.press(answer.action);
  }
}

const id = (short: string): string => `standin-4u#0/${short}#0`;

/** The hand-written order of the nine mainboard screws: the middle one, left, right, front, rear, then the four corners. */
const MAINBOARD_SCREW_ORDER = ['screw-20', 'screw-17', 'screw-23', 'screw-19', 'screw-21', 'screw-16', 'screw-24', 'screw-18', 'screw-22'].map(id);

/** What arrives fitted in a step spreadsheet: the rows the tool cannot be sure of, chosen by hand. */
function fittedByHand(a: Author): void {
  a.bind(a.row('Case'), 'CHASSIS-TUB');
  a.bind(a.row('Mainboard post'), 'STANDOFF-M3X8');
  a.yes(a.row('Rack rail'));
  a.bind(a.row('Orange tab at the front left corner'), 'ORIENTATION-TAB');
  a.bind(a.row('Small block on the floor (it has no name in the CAD file)'), null);
  a.bind(a.row('Side bracket for the GPU board'), 'BRACKET', 2);
  a.bind(a.row('Cradle for the network card'), 'BRACKET', 1);
  a.bind(a.row('Fan wall'), 'FAN-CAGE');
  // "Sub-assemblies too": the corner air guide is the whole air-duct group, taken as one ready-built piece.
  a.press({ type: 'bind-group', row: a.row('Corner air guide').key, group: 'standin-4u#0/air-duct#0' });
}

/** The clean step spreadsheet (and its CSV, and the messy one once its seeded questions are answered). */
function stepSheet(a: Author, mainboardScrews = 'Yes, these 9'): void {
  fittedByHand(a);
  // The screws that arrive fitted: 9 hold the fan wall (offered once the fan wall has its part), 6 touch the drive cage (chosen in "Which ones").
  a.answer(a.row('Screw M3 x 4 mm', 2, 'fitted'), 'Yes, these 9');
  const screw = a.kind('MS-0304-ZN_SCREW-M3X4');
  a.press({ type: 'pieces', row: a.row('Screw M3 x 4 mm', 1, 'fitted').key, pieces: a.group(screw, '6 that touch DRIVE-CAGE') });
  // Step 1: the screws the model says hold the mainboard, then "Put them in order", in the order the file gives in words.
  a.answer(a.row('Screw M3 x 4 mm', 1, 1), mainboardScrews);
  a.press({ type: 'pieces', row: a.row('Screw M3 x 4 mm', 1, 1).key, pieces: MAINBOARD_SCREW_ORDER, ordered: true });
  a.yes(a.row('Air cover'));
  a.bind(a.row('GPU board'), 'GPU-BASEBOARD');
  a.press({ type: 'pieces', row: a.row('GPU power cable', 1).key, pieces: [id('gpu-power-0')] });
  a.press({ type: 'pieces', row: a.row('GPU power cable', 2).key, pieces: [id('gpu-power-1')] });
  a.yes(a.row('Lid'));
  a.answer(a.row('Screw M3 x 4 mm', 1, 12), 'Yes, these 16');
  // The wrist strap's extra line, in About this guide.
  a.press({ type: 'tool-note', key: 'anti-static-wrist-strap', note: 'Clip it to bare metal on the case.' });
}

/** The messy step spreadsheet: its three seeded errors first, then as the clean one, then the hidden row is seen. */
function stepSheetMessy(a: Author): void {
  a.answer(a.row('Processor'), 'It is the processor: the number is wrong');
  a.answer(a.row('Memory module'), "It is this part. Use the model's number");
  stepSheet(a, 'Use all 9');
  a.answerCode('NOTE_CHECK', 'I have seen this');
}

/** What is printed at each connector, as the hand-written guide has it. A parts list cannot say this: the author types it. */
const ENDS: Readonly<Record<string, readonly [fromPart: string, fromLabel: string, toPart: string, toLabel: string]>> = {
  'drive data cable': ['Mainboard', 'DATA 1, front edge, right-hand end', 'Drive board', 'DATA, right-hand end, facing the side of the case'],
  'fan cable': ['Mainboard', 'FAN, front edge, left-hand end', 'Fan wall', 'FAN IN, on the back of the fan wall, left of the middle'],
  'mainboard power cable': ['Power board', 'MB PWR, left-hand end, on the side facing the front', 'Mainboard', 'PWR 1, rear edge, right of the middle'],
  'network card cable': ['Mainboard', 'NIC, rear edge, right-hand end', 'Network card', 'SIDEBAND, front edge of the card'],
  'gpu power cable 1': ['Power board', 'GPU PWR 1, on the side facing the front', 'GPU board', 'PWR IN 1, front edge, on top'],
  'gpu power cable 2': ['Power board', 'GPU PWR 2, on the side facing the front', 'GPU board', 'PWR IN 2, front edge, on top'],
};

function nameEnds(a: Author, row: DraftRow, which: string): void {
  const ends = ENDS[which];
  if (!ends) throw new Error(`No connectors typed for ${which}`);
  a.press({ type: 'cable-end', row: row.key, side: 'from', on: a.row(ends[0]).key, label: ends[1] });
  a.press({ type: 'cable-end', row: row.key, side: 'to', on: a.row(ends[2]).key, label: ends[3] });
}

/** A parts list: the suggestion is confirmed, every row gets its part, every cable its two connectors, and every step its instruction and its "This step is right". */
function partsList(a: Author, messy: boolean): void {
  a.answerCode('FITTED_SUGGESTED', 'Yes, it arrives fitted');
  a.bind(a.row('Case'), 'CHASSIS-TUB');
  a.bind(a.row('Mainboard post'), 'STANDOFF-M3X8');
  a.yes(a.row('Rack rail'));
  a.bind(a.row('Orange tab at the front left corner'), 'ORIENTATION-TAB');
  a.bind(a.row('Small block on the floor (it has no name in the CAD file)'), null);
  if (messy) {
    // Two rows both called "Bracket": a tie, so the author says which is which.
    a.answer(a.row('Bracket', 1), 'BRACKET, 2 in the model');
    a.answer(a.row('Bracket', 2), 'BRACKET, 1 in the model');
    // The seeded errors: the front panel's number with a letter O, and 12 memory modules where the model has 16.
    a.answer(a.row('Front panel'), "It is this part. Use the model's number");
    a.answer(a.row('Memory module'), 'Use all 16');
    // No quantity for the fans.
    a.answer(a.row('Fan'), 'Use all 6');
    // Rows that are not in this build: two more kinds of screw, a rail kit, the power cords. Their steps go with them.
    for (const name of ['Screw M3 x 6 mm', 'Screw M4 x 8 mm', 'Rail kit', 'Power cord 2 m – C19']) {
      const row = a.row(name);
      const step = a.draft.steps.find((each) => each.rows.includes(row.key));
      if (!step) throw new Error(`"${name}" is in no step`);
      a.press({ type: 'remove-step', step: step.id });
    }
  } else {
    a.bind(a.row('Side bracket for the GPU board'), 'BRACKET', 2);
    a.bind(a.row('Cradle for the network card'), 'BRACKET', 1);
  }
  a.bind(a.row('Fan wall'), 'FAN-CAGE');
  a.press({ type: 'bind-group', row: a.row('Corner air guide').key, group: 'standin-4u#0/air-duct#0' });
  a.yes(a.row('Air cover'));
  a.bind(a.row('GPU board'), 'GPU-BASEBOARD');
  a.yes(a.row('Lid'));
  // Thermal paste has no shape; the picture looks at the processors.
  const paste = a.row('Thermal paste');
  a.answer(paste, 'It is not in the 3D model');
  a.press({ type: 'step-at', step: a.draft.steps.find((each) => each.rows.includes(paste.key))?.id ?? '', rows: [a.row('Processor').key] });
  // The cables. Two are not in the model; one row is two cables.
  nameEnds(a, a.row('Drive data cable'), 'drive data cable');
  nameEnds(a, a.row('Fan cable'), 'fan cable');
  for (const name of ['Mainboard power cable', 'Network card cable']) {
    a.answer(a.row(name), 'It is not in the 3D model');
    a.press({ type: 'is-cable', row: a.row(name).key, value: true });
    nameEnds(a, a.row(name), name.toLowerCase());
  }
  a.answer(a.row('GPU power cable'), 'Make 2 rows');
  a.press({ type: 'pieces', row: a.row('GPU power cable', 1).key, pieces: [id('gpu-power-0')] });
  a.press({ type: 'pieces', row: a.row('GPU power cable', 2).key, pieces: [id('gpu-power-1')] });
  nameEnds(a, a.row('GPU power cable', 1), 'gpu power cable 1');
  nameEnds(a, a.row('GPU power cable', 2), 'gpu power cable 2');
  // The screws: every one that is not already part of the corner air guide, then split by what they hold.
  if (messy) a.answer(a.row('Screw M3 x 4 mm'), 'Use all 40');
  a.press({ type: 'split-by-holds', row: a.row('Screw M3 x 4 mm').key });
  a.press({ type: 'about', title: '4U GPU server' });
  // Every step: "Use the part name as the instruction", then "This step is right".
  for (const step of a.draft.steps) {
    a.press({ type: 'title-from-part', step: step.id });
    a.press({ type: 'confirm-step', step: step.id, value: true });
  }
}

/** A procedure: every row gets its part, the cables their far ends, and every step its "This step is right". */
function procedure(a: Author, messy: boolean): void {
  const screws = 'M3 x 4 mm screws';
  // Step 1. The messy text says "nine (8)": the author types the number.
  if (messy) a.press({ type: 'set-qty', row: a.row(screws, 1, 1).key, qty: 9 });
  a.answer(a.row(screws, 1, 1), 'Yes, these 9');
  a.press({ type: 'pieces', row: a.row(screws, 1, 1).key, pieces: MAINBOARD_SCREW_ORDER, ordered: true });
  if (messy) a.answerCode('STEP_REFERS', 'Keep it as written');
  // "Tighten to 0.9 N·m." and then "Four nuts on each heatsink, a little at a time, ...": the sentence after the torque does not begin
  // as an instruction does, so the tool asks before it writes the torque. The author keeps it as it was read.
  a.answerCode('STEP_TORQUE_CHECK', 'Keep 0.9 N·m (8 lbf·in)', a.stepTitled('Fit both heatsinks'));
  // Thermal paste has no shape. The text says what it goes on.
  a.press({ type: 'no-shape', row: a.row('thermal paste').key, qty: 1 });
  if (messy) {
    a.answer(a.row('memory modules'), "It is this part. Use the model's number");
    a.answer(a.row('memory modules'), 'Use all 16');
  }
  // The cables. A part a cable plugs into that the text never fits arrives fitted, under the name the author types.
  const fitted = (cad: string, name: string) => ({ part: a.kind(cad).id, name });
  const label = (row: DraftRow, side: 'from' | 'to'): string => row.cable?.[side].label ?? '';
  const data = a.row('drive data cable');
  a.press({ type: 'cable-end', row: data.key, side: 'to', on: fitted('BPN-NVME5-208N_DRIVE-BACKPLANE', 'Drive board'), label: label(data, 'to') });
  const fan = a.row('fan cable');
  a.press({ type: 'cable-end', row: fan.key, side: 'to', on: fitted('FAN-CAGE', 'Fan wall'), label: label(fan, 'to') });
  const power = a.row('mainboard power cable');
  a.press({ type: 'no-shape', row: power.key, qty: 1 });
  a.press({ type: 'cable-end', row: power.key, side: 'from', on: fitted('PDB-4U8G-R2_PWR-DIST-BOARD', 'Power board'), label: label(power, 'from') });
  const network = a.row('network card cable');
  a.press({ type: 'no-shape', row: network.key, qty: 1 });
  a.press({ type: 'cable-end', row: network.key, side: 'to', on: fitted('MCX623106AN-CDAT_NIC-CARD', 'Network card'), label: label(network, 'to') });
  a.yes(a.row('air cover'));
  a.bind(a.row('GPU board'), 'GPU-BASEBOARD');
  a.press({ type: 'pieces', row: a.row('GPU power cable', 1).key, pieces: [id('gpu-power-0')] });
  a.press({ type: 'pieces', row: a.row('GPU power cable', 2).key, pieces: [id('gpu-power-1')] });
  a.yes(a.row('lid'));
  a.answer(a.row(screws, 1, 12), 'Yes, these 16');
  if (messy) {
    // "0.5 to 0.7 Nm" is a range: the author types the one value, on the lid screws.
    a.press({ type: 'torque', step: a.step(12), index: a.draft.steps[11]?.torque.length ?? 0, value: { value: 0.6, unit: 'Nm', row: a.row(screws, 1, 12).key } });
    // Three steps give no part number: the drives are a tie by name, the power supplies need a look.
    a.answer(a.row('drives'), 'MZWLO1T9HCJR-00A07_NVME-DRIVE, 8 in the model');
    a.yes(a.row('power supplies'));
    a.answerCode('CALLOUT_PLACED', 'Yes, at step 14');
  }
  // What the text never mentions arrives fitted.
  // Step 10 says the board goes "onto its two side brackets": the two kinds of bracket are only mentioned there, not fitted.
  for (const kind of [a.kind('BRACKET', 2), a.kind('BRACKET', 1)]) a.press({ type: 'answer', code: 'MENTIONED', about: `${kind.id}|${a.step(10)}` });
  a.answerCode('PARTS_NOT_MENTIONED', 'All the rest arrive fitted');
  for (const step of a.draft.steps) a.press({ type: 'confirm-step', step: step.id, value: true });
}

export const SCRIPTS: Readonly<Record<string, (a: Author) => void>> = {
  'steps-clean': (a) => stepSheet(a),
  'steps-clean.csv': (a) => stepSheet(a),
  'steps-messy': stepSheetMessy,
  'bom-clean': (a) => partsList(a, false),
  'bom-messy': (a) => partsList(a, true),
  'procedure-clean': (a) => procedure(a, false),
  'procedure-messy': (a) => procedure(a, true),
  'procedure-messy.txt': (a) => procedure(a, true),
};
