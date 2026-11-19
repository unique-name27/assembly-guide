/**
 * Every sentence "Write the steps" says about a draft, as a function of its facts.
 *
 * Plain, everyday wording. The code may say kind, piece, binding and intake; no sentence here
 * does. A CAD name is always shown as it is written in the CAD file, so the author can find it.
 */
import { torqueWords as playerTorque, unitShown } from '../guide/words';
import { unitWords } from '../ingest/noteWords';
import type { Callout, Torque } from '../schema/guide';

const many = (n: number, one: string, several: string): string => (n === 1 ? one : several);
const pct = (score: number): number => Math.round(score * 100);
/** "Mainboard" as it reads inside a sentence: "the mainboard". A name that starts with capitals ("GPU board") keeps them. */
export function theName(name: string): string {
  const second = name.charAt(1);
  const lowered = second !== '' && second === second.toLowerCase() && second !== second.toUpperCase() ? name.charAt(0).toLowerCase() + name.slice(1) : name;
  return /^the\s/i.test(lowered) ? lowered : `the ${lowered}`;
}
const ORDINALS = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
const SMALL_NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const inWords = (n: number): string => SMALL_NUMBERS[n] ?? String(n);
const DIGIT_WORDS: Readonly<Record<string, string>> = { '0': 'zero', '1': 'one', '2': 'two', '5': 'five', '8': 'eight' };
const charWords = (char: string): string => (/\d/.test(char) ? `a ${DIGIT_WORDS[char] ?? `digit ${char}`}` : `a letter ${char}`);
const LEVEL_WORDS: Readonly<Record<Callout['level'], string>> = { warning: 'warning', caution: 'caution', note: 'note' };

/** A torque as the guide's own player prints it after "Tighten to" (see words.torqueShown). */
function torqueShown(value: number, unit: Torque['unit'], note?: string, what?: string): string {
  const printed = playerTorque({ value, unit });
  return `${printed.main} (${printed.other})${what !== undefined && what.trim() !== '' ? ` for the ${what.trim()}` : ''}${note !== undefined && note.trim() !== '' ? ` ${note.trim()}` : ''}`;
}

/**
 * The torques of one step, each as the player prints it. Where a step has more than one, the player says what each is for
 * ("0.8 N·m (7.1 lbf·in) for the M3 x 4 mm screws"): `nameOf` gives the name of the row a torque tightens ('' when it has none).
 */
export function torquesShown(torques: readonly { value: number; unit: Torque['unit']; note?: string | undefined; row: string | null }[], nameOf: (row: string) => string): string[] {
  return torques.map((torque) => torqueShown(torque.value, torque.unit, torque.note, torques.length > 1 && torque.row !== null ? nameOf(torque.row) : undefined));
}

/**
 * What the author brought, as the page calls it: text that was pasted is "your text", a Word document "your document", a
 * spreadsheet "your file". Every line that says where words stood says it by this ("From your text", "Your document: ...",
 * "Put back what the file said").
 */
export type SourceWord = 'text' | 'document' | 'file';
export function sourceWord(intake: { input: string; file: { type: string } } | null | undefined): SourceWord {
  return intake?.file.type === 'text' ? 'text' : intake?.file.type === 'docx' ? 'document' : 'file';
}

/** A sentence that ends after a torque: the torque's own note may end in a stop ("max."), and the sentence then ends in that one, not in two. */
const noStop = (shown: string): string => shown.replace(/\.+$/, '');

/** `heading`: the torque stood in a cell with no unit of its own; the cell is quoted as written, and its column is named beside it. */
function torqueCheckLines(check: { reading: { value: number; unit: Torque['unit']; note?: string }; other: string; self?: true; heading?: string }, from: SourceWord): { yours: string; read: string; shown: string; also: string | null; asks: string } {
  const self = check.self === true || check.other === '';
  return {
    yours: check.heading !== undefined ? `Your ${from}, column "${check.heading}":` : `Your ${from}:`,
    read: 'Read as:',
    shown: `Tighten to ${noStop(torqueShown(check.reading.value, check.reading.unit, check.reading.note))}`,
    also: self ? null : 'The step also says:',
    asks: self ? 'Is that right?' : 'Does that change the torque?',
  };
}

const rowNoMatch = (name: string): string => (name === '' ? 'Nothing in the model matches this row.' : `Nothing in the model matches "${name}".`);
/** What a row found before the model was converted again, when that part is gone. `was` null: not known. */
const goneWas = (was: string | null): string => (was !== null ? `It found ${was} before; that part is no longer in the model.` : 'The part it found before is no longer in the model.');

export const words = {
  // ---- what a row is ----
  rowNoMatch,
  rowPnNotFound: (pn: string, byName: { cad: string; score: number } | null) => `Part number ${pn} is not in the model.${byName ? ` By name this could be ${byName.cad} (${pct(byName.score)} in 100).` : ''}`,
  rowUnsure: (name: string, cad: string, score: number | null) => (score === null ? `"${name}" looks like ${cad}. Is that right?` : `"${name}" looks like ${cad} (${pct(score)} in 100). Is that right?`),
  /** `apart`: what tells the two apart when they have one name in the CAD file (see apartByNumber and apartByPlace); left out when their names differ. */
  rowUnsureTie: (name: string, a: { cad: string; count: number; apart?: string }, b: { cad: string; count: number; apart?: string }) =>
    `"${name}" could be ${a.cad} (${a.count} in the model${a.apart ? `, ${a.apart}` : ''}) or ${b.cad} (${b.count} in the model${b.apart ? `, ${b.apart}` : ''}). Choose one.`,
  /** The same as the words of an answer: "BRACKET, 2 in the model, the first: front left, at the bottom". */
  tieAnswer: (cad: string, count: number, apart?: string) => `${cad}, ${count} in the model${apart ? `, ${apart}` : ''}`,
  /** What tells a part from another of the same name: its part number, or where it is in the machine ("the first: rear left, at the bottom"). */
  apartByNumber: (pn: string) => `part number ${pn}`,
  apartByPlace: (where: string, count: number) => `${count === 1 ? '' : 'the first: '}${where.charAt(0).toLowerCase() + where.slice(1)}`,
  rowAgain: (name: string, cad: string) => `"${name}" found ${cad} before the model was converted again. Is that still right?`,
  /**
   * A row of a guide marked by guide:rebind whose part is still in the model: the part is kept as the proposed match, and the
   * author is asked. `why`: what changed, as a sentence of `again` below.
   */
  rowAgainWhy: (name: string, was: string | null, why: string) => `${name === '' ? 'This row' : `"${name}"`} found ${was ?? 'a part'} before the model was converted again. ${why} Is that still the right part?`,
  /** The same row when the part it found is no longer in the model, and nothing else matches it. */
  rowGone: (name: string, was: string | null) => `${rowNoMatch(name)} ${goneWas(was)}`,
  /** The same row when the part it found is gone, and the model has a part the name or number fits. */
  rowGoneLike: (was: string | null, cad: string) => `${goneWas(was)} The model ${was === cad ? `still has another part called ${cad}` : `has ${cad}`}. Is that the right part?`,
  /** What changed about a row's part when the model was converted again, as guide:rebind found it, in plain words. */
  again: {
    goneWas,
    /** On the row, beside the part it is matched to. */
    kept: 'Kept from before the model was converted again, and not yet confirmed.',
    moved: (mm: string) => `It moved ${mm} mm.`,
    reshaped: 'It changed shape.',
    reshapedMoved: 'It changed shape and moved.',
    turned: 'It is in the same place, but now comes out of the model in another direction.',
    /** The same part, whose name in the CAD file or part number is now another. */
    relabelled: (field: 'name' | 'pn', from: string, to: string) => (field === 'pn' ? `Its part number changed from ${from} to ${to}.` : `Its name in the CAD file changed from ${from} to ${to}.`),
    reordered: 'Parts with the same name changed order in the CAD file, so it may now point at another one of them.',
    swapped: 'Two parts of the same shape changed places, so it may now point at the other one.',
    gone: 'It is not in the new model.',
    twins: (n: number) => `It is no longer in the model under that name, and ${n === 1 ? 'a part' : `${n} parts`} of the same shape ${n === 1 ? 'is' : 'are'} now in its place.`,
    count: (now: number, host: string, mine: number) => `The model now has ${now} of these holding ${host}; this row has ${mine}.`,
    more: (n: number) => `It now has ${n} more ${n === 1 ? 'part' : 'parts'}.`,
    regrouped: 'Its parts are now in other places of the CAD file.',
    unknown: 'It names a part that was not in the model it was written for either.',
    notCompared: 'It could not be compared with the model it was written for.',
    changed: 'Something about it changed: its shape, its place, or its order in the CAD file.',
  },
  rowPnNear: (pn: string, modelPn: string, near: 'one-off' | 'look-alike' | 'ending', detail: { row?: string; model?: string; ending?: string; longer?: 'model' | 'file' }) => {
    const tail = ' It may be the same part with a typing slip, or another part.';
    if (near === 'look-alike' && detail.row && detail.model) return `Part number ${pn} is not in the model. ${modelPn} is, and differs only by ${charWords(detail.row)} where the model has ${charWords(detail.model)}.${tail}`;
    if (near === 'ending' && detail.ending) {
      return detail.longer === 'file'
        ? `Part number ${pn} is not in the model. ${modelPn} is, and your number is the same with "${detail.ending}" on the end.${tail}`
        : `Part number ${pn} is not in the model. ${modelPn} is, and the model's number is the same with "${detail.ending}" on the end.${tail}`;
    }
    return `Part number ${pn} is not in the model. ${modelPn} is, and one character is different.${tail}`;
  },
  rowPnNameDisagree: (pn: string, pnKind: { plain: string; count: number }, name: string, nameCad: string) =>
    `The part number ${pn} belongs to the ${pnKind.plain}${pnKind.count === 1 ? '' : 's'} in the model, but the name "${name}" fits ${nameCad}.`,
  rowInsideBuilt: (name: string, cad: string, built: string) => `"${name}" matches ${cad}, which is part of ${built}. The model treats that as one ready-built piece.`,
  rowNoName: (cad: string | null) => `This row has a part number but no name. Type the name people will read.${cad ? ` In the CAD file it is called ${cad}.` : ''}`,

  // ---- which ones, and how many ----
  qtyDiffers: (said: number, have: number, used: number) => `Your file says ${said}. The model has ${have} of these${used > 0 ? ` that are not already used (${used} ${many(used, 'is', 'are')} used by other rows)` : ''}.`,
  qtyDiffersHolds: (said: number, n: number, host: string) => `Your file says ${said}. In the model, ${n} of these ${many(n, 'holds', 'hold')} down ${theName(host)}.`,
  qtyMissing: (have: number) => `Your file gives no quantity for this row. The model has ${have} of these.`,
  whichOffer: (n: number, host: string, fitted: boolean) => `The model says ${many(n, 'this 1 holds', `these ${n} hold`)} down ${theName(host)}, which ${fitted ? 'also arrives fitted' : 'this step fits'}.`,
  which: (want: number, have: number) => `This row needs ${want} of the ${have} in the model. Choose which.`,
  /**
   * The same question once other rows have taken some of these: the real numbers, who has the
   * others, and how many are left. `by`: the one row that has them (its name and where it stands),
   * or null when several rows share them.
   */
  whichLeft: (want: number, total: number, taken: number, left: number, by: { name: string; step: number | null } | null) => {
    const who = by === null ? 'other rows' : `"${by.name}"${by.step === null ? ', which arrives fitted' : ` in step ${by.step}`}`;
    const head = `This row needs ${want} of the ${total} in the model. ${taken === 1 ? 'One' : taken} ${many(taken, 'is', 'are')} used by ${who}, so ${left} ${many(left, 'is', 'are')} left.`;
    return left > want ? `${head} Choose which.` : head;
  },
  /** Nothing is taken yet, the row wants every one of them, and another row names the same part. */
  whichAll: (want: number) => `This row needs ${want === 1 ? 'the only one' : `all ${want}`} in the model, and another row names the same part.`,
  shared: (n: number, other: string, step: number | null) => `${n} of these ${many(n, 'is', 'are')} already used by ${step === null ? 'something that arrives fitted' : `step ${step}`}: "${other}". A part is fitted once.`,
  orderWords: (n: number) => `Your file gives an order in words. The picture can number the ${n} ${many(n, 'part', 'parts')} only if you put them in that order.`,
  value: (message: string) => message,
  noShapeHowMany: () => 'Your file gives no quantity for this row. Type how many there are.',

  // ---- cables ----
  cableMany: (n: number) => `This row is ${n} cables. A cable step shows one cable at a time.`,
  cableEnds: (named: number) => `A cable needs both of its connectors named: the part and what is printed there. This row names ${named === 0 ? 'neither' : 'one'}.`,
  cableEndUnknown: (text: string) => `"${text}" is not a part this guide has fitted by this step. Choose the part the cable plugs into.`,
  cableEndNoShape: (name: string) => `This cable plugs into "${name}", which is not in the 3D model. Choose a part the picture can show.`,
  cableEndLater: (name: string, step: number) => `This cable plugs into "${name}", which is only fitted in step ${step}.`,
  cableEndLaterSameStep: (name: string) => `This cable plugs into "${name}", which is only fitted later in the same step.`,
  cableFromIgnored: (name: string) => `"${name}" is a cable, so the side it comes in from is not used: a cable is drawn, never moved.`,

  // ---- steps ----
  stepSuggested: () => 'This step was put here by the tool, not taken from your file. Check it, then press "This step is right".',
  stepRead: () => 'This step was read from your text. Check its title, parts, tool, torque and warnings against your document, then press "This step is right".',
  stepNoInstruction: () => 'This step has no instruction yet. Type one, or use the part name.',
  stepWhere: () => 'Nothing in this step has a shape in the model. Choose what the picture should look at.',
  stepWhereLater: (step: number, name: string) => `Step ${step} looks at "${name}", which is now fitted later.`,
  stepWhereGone: (step: number, name: string) => `Step ${step} looks at "${name}", which is not in the 3D model or was left out.`,
  stepRefers: (phrase: string) => `This step says "${phrase}". The guide cannot repeat or jump between steps by itself.`,
  stepTwoCables: () => 'This step names two cables in one sentence. Only one could be read. Check the cable rows of this step.',
  calloutPlaced: (level: Callout['level'], before: number, at: number) => `A ${LEVEL_WORDS[level]} stood between steps ${before} and ${at} in your file. It is shown at step ${at}.`,
  calloutFirst: (level: Callout['level']) => `A ${LEVEL_WORDS[level]} stood before step 1 in your file. It is shown at step 1.`,

  // ---- the whole guide ----
  fittedSuggested: (names: readonly string[]) => `The tool suggests ${many(names.length, 'this arrives', 'these arrive')} already fitted: ${names.join(', ')}.`,
  partsNotMentioned: (n: number) => `${n} ${many(n, 'part', 'parts')} of the model ${many(n, 'is', 'are')} not in your file.`,
  mentionedIn: (step: number) => `Step ${step}'s text mentions this`,
  guideNoTitle: () => 'The guide needs a name people will read, such as "4U GPU server".',
  guideNoSteps: () => 'The guide has no steps yet. Add a step, or move a part out of "arrives fitted".',
  modelChanged: (n: number, places: readonly string[] = []) =>
    `The model was converted again since this draft was started. ${n} ${many(n, 'row', 'rows')} no longer ${many(n, 'finds', 'find')} the same parts and ${many(n, 'needs', 'need')} you again${places.length > 0 ? `, in ${places.join(', ')}` : ''}. Every word you wrote is kept.`,
  totalDiffers: (sum: number, word: string, numbers: number, have: number, modelPn: string | null) =>
    `Your file lists ${sum} ${word}s under ${inWords(numbers)} part numbers. The model has ${have}${modelPn ? `, all ${modelPn}` : ''}.`,
  bomChild: (rows: readonly number[], built: string) => `${many(rows.length, 'Row', 'Rows')} ${rowsList(rows)} ${many(rows.length, 'is a part', 'are parts')} of ${built}, which comes ready built.`,
  aliasAsk: (name: string, cad: string) => `Remember that "${name}" means ${cad} in this draft?`,
  aliasYes: 'Yes, remember it',
  aliasNo: 'No',
  matchedByName: (name: string, cad: string, score: number) => `"${name}" was matched by name to ${cad} (${pct(score)} in 100).`,
  condition: (step: number, phrase: string) => `Step ${step} keeps a condition as written: "${phrase}".`,
  /** What "Read the file again" did. Rows that are new in the file are said on their own, and only when there are some. */
  readAgain: (kept: number, reopened: number, added: number, gone: number) =>
    `${kept} ${many(kept, 'decision', 'decisions')} kept. ${reopened} ${many(reopened, 'row', 'rows')} changed and ${many(reopened, 'needs', 'need')} you again. ${gone} ${many(gone, 'row is', 'rows are')} no longer in the file.${added > 0 ? ` ${added} ${many(added, 'row is', 'rows are')} new in the file.` : ''}`,
  notMade: () => 'The steps could not be made from this file: something in it is not as this page expects. Nothing was changed. Go back and choose the file again, or try another file.',
  notReadAgain: () => 'This file could not be read into your draft: something in it is not as this page expects. Your draft is as it was.',
  titleFromLabel: (place: string, written: string) => `The name of this guide was read from ${place}, which says "${written}" and is not a "Title:" line. Change it under "About this guide" if people should read another name.`,
  noShapeButInModel: (name: string, pn: string, n: number) => `Your file says "${name}" is not in the 3D model, but the model has ${n} ${many(n, 'part', 'parts')} with this part number (${pn}).`,
  noShapeButNamed: (name: string, cad: string, n: number) => `Your file says "${name}" is not in the 3D model, but the model has ${n} ${many(n, 'part', 'parts')} called ${cad}.`,
  pnRevision: (written: string, modelPn: string) => `Your file names a revision, "${written}". The model's number, ${modelPn}, has none. The guide shows the number as your file wrote it.`,
  pnWrittenOtherwise: (written: string, modelPn: string) => `Your file writes this part number as "${written}". The model has ${modelPn}. The guide shows it as your file wrote it.`,
  toolFault: (code: string) => `Something went wrong inside this tool (${code}). Your work is safe. Save the draft as a file and pass it to whoever looks after this site.`,

  // ---- a list of what is open, where no card is in sight (To do, Finish) ----
  /** Each line starts with what it is about: where it stands, then the row's or the step's own name. */
  list: {
    fitted: 'Arrives fitted',
    step: (n: number) => `Step ${n}`,
    noStep: 'In no step',
    /**
     * A row's line. A sentence that quotes the row's own name ('Nothing in the model matches "Case".')
     * would say it twice after the name the line starts with: there the quoted name becomes "this name".
     */
    row: (where: string, name: string, message: string) => {
      const quoted = `"${name}"`;
      let said = message;
      if (name !== '') {
        // Only where "this name" reads as the sentence means it: the name as what is matched, never the name of another row or of a cable.
        const starts = [' looks like ', ' could be ', ' matches ', ' found '].some((verb) => said.startsWith(quoted + verb));
        if (starts) said = `This name${said.slice(quoted.length)}`;
        else if (said.includes(`matches ${quoted}`)) said = said.replace(`matches ${quoted}`, 'matches this name');
        else if (said.includes(`the name ${quoted}`)) said = said.replace(`the name ${quoted}`, 'this name');
      }
      return `${where} – ${name || 'a row with no name'}: ${said}`;
    },
    /** `name`: what the step is called in a list (see stepName): its instruction, or its first row while it has none. */
    stepItem: (n: number, name: string, message: string) => `Step ${n} – ${name}: ${message}`,
    /** `first`: the name of the step's first row, or '' when it has none. */
    stepNoInstruction: (n: number, first = '') => (first === '' ? `Step ${n} – no instruction yet` : `Step ${n} – ${first}: no instruction yet`),
    stepSuggested: (n: number, name: string) => `Step ${n} – ${name}: suggested by the tool, not confirmed`,
    stepRead: (n: number, name: string) => `Step ${n} – ${name}: read from your text, not confirmed`,
    /** What a step with no instruction is called in a list: by its first row. `lead`: it starts a line ("1. Mainboard (no instruction yet)"). */
    stepUntitled: (first: string, lead: boolean) => (first === '' ? (lead ? 'No instruction yet' : 'no instruction yet') : `${first} (no instruction yet)`),
    /** Many steps with the same thing open, as one line. */
    group: (code: string, n: number) => (code === 'STEP_NO_INSTRUCTION' ? `${n} steps have no instruction yet` : code === 'STEP_SUGGESTED' ? `${n} steps were suggested by the tool and are not confirmed` : `${n} steps were read from your text and are not confirmed`),
  },

  // ---- the state of a card, beside its title and in the list of steps ----
  card: {
    suggested: 'Suggested by the tool, not confirmed',
    read: 'Read from your text, not confirmed',
    needs: (n: number) => `Needs you: ${n}`,
    /** The tag on the card itself. It says what it counts: the head of the panel counts everything open in the whole draft, on every card. */
    needsHere: (n: number) => `Needs you on this card: ${n}`,
    done: 'Done',
    /** Why "This step is right" has nothing to do yet: the rows that are open, and whatever else about the step is. */
    stillOpen: (rows: number, others: number) => {
      const parts = [rows > 0 ? `${rows} ${many(rows, 'row', 'rows')}` : null, others > 0 ? `${others} ${rows > 0 ? 'other ' : ''}${many(others, 'thing', 'things')}` : null].filter((each): each is string => each !== null);
      return `${parts.join(' and ')} in this step still ${rows + others === 1 ? 'needs' : 'need'} you.`;
    },
  },
  /** On "What we found", for a parts list. */
  bomNoOrder: () => 'A parts list gives no order, so the tool will suggest one step for each row; you check each one and write its instruction.',

  // ---- answers ----
  answer: {
    choose: 'Choose a part',
    chooseAnother: 'Choose another part',
    noShape: 'It is not in the 3D model',
    out: 'Leave this row out',
    yesIs: (cad: string) => `Yes, it is ${cad}`,
    /** The first answer of a row kept from before the model was converted again. */
    yesStill: 'Yes, it is still the right part',
    useThisOne: 'Use this one',
    nearModel: "It is this part. Use the model's number",
    nearFile: 'It is this part. Keep my number',
    nearOther: 'It is another part',
    numberWrong: (name: string) => `It is ${theName(name)}: the number is wrong`,
    nameWrong: (plain: string) => `It is the ${plain}: the name is wrong`,
    wholeBuilt: 'Use the whole ready-built piece',
    useName: 'Use this name',
    useAll: (n: number) => `Use all ${n}`,
    chooseOf: (want: number, have: number) => `Choose ${want} of the ${have}`,
    restNoShape: (n: number) => `The other ${n} ${many(n, 'is', 'are')} not in the 3D model`,
    chooseWhich: 'Choose which',
    yesThese: (n: number) => (n === 1 ? 'Yes, this 1' : `Yes, these ${n}`),
    yesLeft: (n: number) => (n === 1 ? 'Yes, the one that is left' : `Yes, the ${n} that are left`),
    chooseOthers: 'Choose others',
    chooseOtherParts: 'Choose other parts',
    goToRow: 'Go to that row',
    wordsOnly: 'Keep the words only',
    inOrder: 'Put them in order',
    makeRows: (n: number) => `Make ${n} rows`,
    notCable: 'This is not a cable',
    cableOut: 'Leave this cable out',
    cableFitted: 'It arrives fitted',
    usePart: 'Use this part',
    goToStep: (n: number) => `Go to step ${n}`,
    moveToStep: (n: number) => `Move this row to step ${n}`,
    useThis: 'Use this',
    stepRight: 'This step is right',
    partName: 'Use the part name as the instruction',
    lookAt: 'Look at this',
    editWords: 'Edit the words',
    keepWritten: 'Keep it as written',
    /**
     * The answer of a torque question that writes nothing, of both kinds ("a torque to type", and "check this torque", which holds
     * its reading back): the step never held a torque from that sentence, so the button does not speak of removing one. One name
     * for one thing. `cell`: the words stood in a cell of a spreadsheet. (Kind B's was "Remove the torque".)
     */
    noTorqueFrom: (cell: boolean) => (cell ? 'No torque from this cell' : 'No torque from this sentence'),
    /** The first answer of "check this torque": it names the value and the unit it keeps, as the guide will print them ("Keep 0.6 N·m (5.3 lbf·in)"). */
    keepTorque: (shown: string) => `Keep ${shown}`,
    /** In a torque answer that is typed: the small button that shows the field for a note. The common answer is value, unit, button. */
    addTorqueNote: 'Add a note (such as max)',
    /** The second answer of "check this torque": another value, typed. */
    useOtherTorque: 'Use this value instead',
    yesAtStep: (n: number) => `Yes, at step ${n}`,
    showAtStep: (n: number) => `Show it at step ${n}`,
    seen: 'I have seen this',
    yesFitted: (n: number) => (n === 1 ? 'Yes, it arrives fitted' : 'Yes, they arrive fitted'),
    moveToAStep: 'Move it to a step',
    restFitted: 'All the rest arrive fitted',
    showFirst: 'Show me the first',
    addStep: 'Add a step',
  },

  // ---- what readers will be told, under an answer ----
  tells: {
    fit: (n: number) => `The guide will tell people to fit ${n}.`,
    withAndWithout: (withShape: number, without: number) => `The guide will list ${withShape} with a picture and ${without} without.`,
    titleWillRead: (name: string) => `It will read: ${name}.`,
    wordsOnly: 'The sentence will be added to the details of the step.',
    noShape: 'The guide will list it with no picture.',
    out: 'The guide will not mention it.',
    /** Under the button that sets a torque, before it is pressed: what the guide will print ("The guide will show: Tighten to 6 lbf·in (0.68 N·m)."). */
    torqueWill: (shown: string) => `The guide will show: Tighten to ${noStop(shown)}.`,
    /** Under the answer of a torque question that writes no torque. */
    noTorque: 'The guide will show no torque from it.',
  },

  // ---- a torque the author types ----
  /**
   * A torque exactly as the guide's own player prints it after "Tighten to": the value in its unit, the same torque in the
   * other common unit, what it is for when the step has several (`what`), and its note ("6 lbf·in (0.68 N·m)",
   * "0.8 N·m (7.1 lbf·in) max", "0.8 N·m (7.1 lbf·in) for the M3 x 4 mm screws"). Every line of this mode that says
   * a torque that is, or will be, in the guide says it this way: under the button before the press, in the line said back,
   * in the card's own "Tighten to" line and on the button that keeps a reading. The second unit is the author's best check
   * against a wrong unit.
   */
  torqueShown,
  /**
   * What a unit is called in the list of units: the word authors type for it, and, where the guide prints another word,
   * that word too, once ("in-lb (shown as lbf·in)").
   */
  unitName: (unit: Torque['unit']) => (unitWords(unit) === unitShown(unit) ? unitWords(unit) : `${unitWords(unit)} (shown as ${unitShown(unit)})`),
  unitNone: 'Choose the unit',
  /**
   * Why the button that sets a torque has nothing to do yet. The page writes "Not now: " in front of the reason of a
   * button that has nothing to do (see .w-why in write.css), so the reason itself does not start with it: it did,
   * and the page read "Not now: Not now: choose the unit first."
   */
  torqueNoValue: 'Type the value first.',
  torqueNotPlain: 'Type the value as a plain number, such as 0.6.',
  torqueNoUnit: 'Choose the unit first.',
  /** Under the list of units, when the tool chose one: where it has that from. A cell of a spreadsheet is called a cell. */
  unitFromText: (from: SourceWord = 'text') => (from === 'file' ? 'Chosen because it is the only unit this cell names.' : `Chosen because it is the only unit your ${from} names.`),
  /** The same, for a cell that holds no unit of its own: the unit is the one of its column heading, or of the row's cell in a unit column. */
  unitFromHeading: (unitHeading?: string) => (unitHeading === undefined ? 'Chosen because it is the unit in the column heading.' : `Chosen because it is the unit in the column "${unitHeading}".`),
  /** In "Edit the words", where a step may have several torques: why "Done editing" has nothing to do yet, and what happens to a line with no value. */
  torqueLineNoUnit: (n: number) => `Choose the unit of torque ${n} first.`,
  torqueLineNotPlain: (n: number) => `Type torque ${n} as a plain number, such as 0.6.`,
  torqueLineEmpty: 'Nothing typed: this torque will be left out.',
  /** The field for a note beside a typed torque. It is never filled in by the tool. */
  torqueNoteLabel: 'A note with it (such as max)',
  /** The field for the value: of a torque that could not be read, and of another value in place of a reading. */
  torqueValueLabel: 'Torque to show',
  torqueOtherLabel: 'Another torque to show',
  /**
   * The question of "check this torque" (kind B): the whole sentence (or cell) the torque was read from, what was read, in
   * the guide's own words, and the other sentence, line or cell of the step that may bear on it. `from`: where the words
   * stood ("text" for a procedure, "file" for a spreadsheet).
   */
  torqueCheck: (check: { reading: { value: number; unit: Torque['unit']; note?: string }; sentence: string; other: string; self?: true; heading?: string }, from: SourceWord) => {
    const lines = torqueCheckLines(check, from);
    return `${lines.yours} "${check.sentence}". ${lines.read} ${lines.shown}. ${lines.also === null ? '' : `${lines.also} "${check.other}". `}${lines.asks}`;
  },
  /**
   * The same question as the card draws it: short lines, the other sentence set apart, and the question itself last.
   * `also` is null for the self check (the question is about the torque's own sentence alone, and asks "Is that right?").
   */
  torqueCheckLines,
  /** On every torque that could not be read in a text: the sentence is not taken out of the step by any answer. */
  sentenceStays: `The sentence stays in the step's words. Use Edit the words to change it.`,
  /** The headings of a card's own questions about torque, by their kind, and of the text that names a torque outside every step. */
  heading: {
    torqueCheck: 'Check this torque',
    torqueType: 'A torque to type',
    /** A torque to type whose sentence may not be about tightening at all: its first answer writes no torque. */
    torqueOrNot: 'A torque, or not?',
    textOutside: 'Text outside the steps',
    wholeGuide: 'About the whole guide',
    step: 'About this step',
    /** Above the author's own words on a card. */
    from: (from: SourceWord) => `From your ${from}`,
    /** Lines of the last card that say something about the file and ask nothing. */
    facts: 'Good to know',
  },
  /** The button that puts back what was read, after the author changed it. */
  putBack: (from: SourceWord) => `Put back what the ${from} said`,
  /** On "What we found": how many torques the author will be asked about, the two sorts apart. '' when there are none. */
  foundTorques: (unread: number, toCheck: number) =>
    [unread > 0 ? `${unread} ${many(unread, 'torque', 'torques')} could not be read.` : '', toCheck > 0 ? `${toCheck} ${many(toCheck, 'torque was read and needs', 'torques were read and need')} a look.` : ''].filter((each) => each !== '').join(' '),
  /** (Said of the torques that are asked about only: one that read plainly is in its step already.) */
  foundTorquesNext: (n: number) => `${many(n, 'It is not', 'None of them is')} in the guide until you have answered: you are asked about ${many(n, 'it', 'each one')} after "Continue".`,
  /** On "What we found", beside the torques that are asked about: how many read plainly and are in their steps. '' when none. */
  foundTorquesRead: (n: number) => (n === 0 ? '' : `${n} ${many(n, 'torque was', 'torques were')} read with nothing to ask.`),
  /** The head of the review counts what is open in the whole draft, and says so: "21 open in all". (The card's own tag counts the card.) */
  openInAll: (n: number) => `${n} open in all`,

  // ---- the picture ----
  /**
   * What is marked in the picture: how many (counted as the author's file counts them), what they
   * are (when known), where, and how many carry a mark (a ring, or a pin on a big part). `asked`:
   * the row has no part yet, and these are the parts its question is about. `more.behind`: how
   * many of the marks stand on a part that is behind another part as the picture shows it now
   * (their marks are dashed). `more.shownBeyond`: the part on show carries a mark although it is
   * not among the first. `more.faint`: the parts in front of those that are behind are drawn
   * faint. `more.shown`: the part on show (Previous part, Next part), by its number and where it
   * is; the sentence then says where that one is, not where the first is. `more.behindMarks`:
   * how many dashed marks are drawn for the pieces that are behind (pieces that stand closer
   * together than a mark is wide share one mark, with their count beside it); left out, one each.
   */
  marked: (n: number, what: string | null, where: string | null, ringsMost: number, asked = false, more: { behind?: number; shownBeyond?: boolean; faint?: boolean; shown?: { number: number; place: string | null } | null; behindMarks?: number | null } = {}) => {
    const about = asked ? `${what ? ',' : ':'} the ${many(n, 'part', 'parts')} this row is asked about` : '';
    const head = `${n} ${many(n, 'part', 'parts')} marked${what ? `: ${what}` : ''}${about}.`;
    const hidden = more.behind ?? 0;
    const ringed = Math.min(n, ringsMost);
    // The marks as they are drawn: one for each piece, or fewer where pieces share a mark ("8 are behind other parts" is not said over ONE mark as "dashed marks").
    const drawn = more.behindMarks !== undefined && more.behindMarks !== null && more.behindMarks >= 1 && more.behindMarks < hidden ? more.behindMarks : hidden;
    const marks = drawn >= hidden ? many(hidden, 'a dashed mark', 'dashed marks') : drawn === 1 ? `one dashed mark, with ×${hidden} beside it` : `${drawn} dashed marks, with counts beside them`;
    const behindOnly =
      hidden <= 0
        ? ''
        : n === 1
          ? ' It is behind other parts (a dashed mark).'
          : hidden >= ringed && n <= ringsMost
            ? ` ${n === 2 ? 'Both' : `All ${n}`} are behind other parts (${marks}).`
            : ` ${hidden}${n > ringsMost ? ' of those' : ''} ${many(hidden, 'is', 'are')} behind other parts (${marks}).`;
    const behind = hidden > 0 && more.faint ? `${behindOnly} The parts in front of ${many(hidden, 'it', 'them')} are drawn faint.` : behindOnly;
    const lower = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);
    // (Of two, the sentence says so: "part 1 of 2, the left one".)
    const onShow = more.shown && n > 1 ? ` On show: part ${more.shown.number}${n === 2 ? ' of 2' : ''}${more.shown.place ? `, ${lower(more.shown.place)}` : ''}.` : '';
    if (n > ringsMost) return `${head} ${more.shownBeyond ? `Marks are on the first ${ringsMost - 1} and on the part on show` : `Marks are on the first ${ringsMost}`}.${onShow}${behind}`;
    if (onShow !== '') return `${head}${onShow}${behind}`;
    if (!where) return `${head}${behind}`;
    return `${head} ${n === 1 ? 'Where it is' : 'The first'}: ${lower(where)}.${behind}`;
  },
  /**
   * Where one part stands among the parts of its row, counted along the way the row runs: "second
   * from the left". `of`: how many parts the row has; of two, the part is "the left one" or "the
   * right one" (the front one, the rear one; the top one, the bottom one). Left and right are the
   * machine's own, as everywhere in this mode. `seen`: for a row from the left, where the part
   * stands from the left of the picture as the camera sees it now (null when that is not known).
   * When the picture shows the row another way (a view from the rear: the machine's left is on the
   * right), the words say both, so that what is said stays true to what is drawn.
   */
  along: (rank: number, from: 'left' | 'front' | 'top', of?: number, seen: number | null = null): string => {
    const say = (at: number): string => (of === 2 && (at === 1 || at === 2) ? `the ${at === 1 ? from : from === 'left' ? 'right' : from === 'front' ? 'rear' : 'bottom'} one` : `${ORDINALS[at] ?? `number ${at}`} from the ${from}`);
    if (from !== 'left' || seen === null || seen === rank) return say(rank);
    return `${say(rank)} seen from the front (${say(seen)} in the picture)`;
  },
  /** Where the part on show is: its place along the row when the row runs in one line; else the part of the machine it is in. One place, not both. */
  placeOnShow: (along: string | null, where: string | null) => along ?? where,
  markedCard: 'the parts of this card',
  markedChosen: 'the parts chosen so far',
  markedInOrder: 'the chosen parts, in their order',
  /**
   * What "Show in the picture", "Previous part" and "Next part" say for a row. `asked`: the row
   * has no part yet, and this is the part its question is about. `where`: where the part on show
   * is in the machine ("Rear left, at mid height"), said for one part of several: its mark in the
   * picture is the heavier one, with its number.
   */
  showing: (name: string, at: number, of: number, asked: boolean, where: string | null = null) => {
    if (asked) return of === 1 ? `Showing ${name || 'this part'}, the part this row is asked about.` : `Showing ${name || 'these parts'}: the ${of} parts this row is asked about.`;
    if (of === 1) return `Showing ${name || 'this part'}.`;
    const place = where ? ` Where it is: ${where.charAt(0).toLowerCase() + where.slice(1)}. Its mark is the heavier one, with the number ${at}.` : '';
    return `Showing part ${at} of ${of}: ${name || 'this row'}.${place}`;
  },
  showNothing: () => 'This row has no part yet.',
  picked: (cad: string, n: number) => `Picked: ${cad}, ${n} in the model.`,
  pickedWhole: (cad: string, built: string, n: number) => `Picked: ${built}, ${n} in the model. ${cad} is part of it, and it comes ready built.`,
  pickNothing: () => 'That part is not in the list as it is filtered now. Clear the search box and pick again.',
  pickOn: () => 'Picking is on. Press a part in the picture; the list then has it. The list does the same by keyboard.',
  pickOff: () => 'Picking is off.',
  pickAdded: (name: string, n: number, want: number | null) => `Added: ${name}. ${n}${want !== null ? ` of ${want}` : ''} chosen.`,
  pickTaken: (name: string, n: number, want: number | null) => `Taken away: ${name}. ${n}${want !== null ? ` of ${want}` : ''} chosen.`,
  pickRefused: (name: string, why: string) => `${name} cannot be ticked: ${why}.`,
  pickOther: () => 'That is another part, not one of these.',
  usedByStep: (step: number, name: string) => `Used by step ${step}: ${name}`,
  usedFitted: (name: string) => `Arrives fitted: ${name}`,
  usedLeftOut: (name: string) => `In a row that is left out: ${name}`,
  notInFile: () => 'Not in your file',

  // ---- what the page says after an action ----
  say: {
    matched: (name: string, cad: string) => `"${name}" is matched to ${cad}.`,
    keptAgain: (name: string, cad: string) => `"${name}" keeps ${cad}.`,
    matchedAlso: (n: number) => ` ${n} other ${many(n, 'row now matches', 'rows now match')} the same way.`,
    chose: (name: string, n: number) => `${n} ${many(n, 'part', 'parts')} chosen for "${name}".`,
    choseInOrder: (name: string, n: number) => `${n} ${many(n, 'part', 'parts')} chosen for "${name}", in order.`,
    useAll: (name: string, n: number) => `"${name}" uses all ${n}.`,
    restNoShape: (name: string, withShape: number, without: number) => `"${name}": ${withShape} with a picture and ${without} without, as a row of its own.`,
    qty: (name: string, n: number) => `"${name}" now asks for ${n}.`,
    pn: (name: string, use: 'model' | 'file', pn: string) => (use === 'model' ? `"${name}" uses the model's number, ${pn}.` : `"${name}" keeps your number, ${pn}.`),
    noShape: (name: string) => `"${name}" is not in the 3D model.`,
    out: (name: string) => `"${name}" is left out.`,
    putBack: (name: string) => `"${name}" is back as the file had it.`,
    named: (name: string) => `The name is now "${name}".`,
    found: (name: string) => `"${name}": where it is found was changed.`,
    wordsOnly: (name: string) => `The order for "${name}" stays in words only.`,
    isCable: (name: string, value: boolean) => (value ? `"${name}" is a cable.` : `"${name}" is not a cable.`),
    splitCables: (name: string, n: number) => `"${name}" is now ${n} rows, one cable each.`,
    cableEnd: (name: string, side: 'from' | 'to') => `"${name}": the ${side === 'from' ? 'first' : 'second'} connector was set.`,
    splitHolds: (parts: readonly string[]) => `Split by what they hold: ${parts.join(', ')}.`,
    rowMoved: (name: string, at: number, of: number, where: string) => `${name} is now row ${at} of ${of} in ${where}.`,
    rowAdded: (name: string, where: string) => `"${name}" was added to ${where}.`,
    stepMoved: (from: number, to: number, title: string) => `Step ${from} is now step ${to}: ${title}`,
    stepJoined: (n: number) => `Joined with step ${n}.`,
    stepAdded: (n: number) => `Step ${n} was added.`,
    stepRemoved: (n: number, rows: number) => `Step ${n} was removed.${rows > 0 ? ` Its ${rows} ${many(rows, 'row is', 'rows are')} left out.` : ''}`,
    stepConfirmed: (n: number, value: boolean) => (value ? `Step ${n} is confirmed.` : `The confirmation of step ${n} was taken back.`),
    stepWords: (n: number, field: 'title' | 'text' | 'way' | 'section') => `Step ${n}: ${field === 'title' ? 'the instruction was' : field === 'text' ? 'the details were' : field === 'way' ? 'which way round was' : 'the section heading was'} changed.`,
    stepList: (n: number, list: string) => `Step ${n}: the ${list} were changed.`,
    stepAt: (n: number) => `Step ${n}: the picture now knows where to look.`,
    torque: (n: number, removed: boolean) => (removed ? `Step ${n}: the torque was removed.` : `Step ${n}: the torque was set.`),
    /** Said back after a torque was typed or kept: the value and the unit that were written, as the guide will print them. */
    torqueNow: (n: number, shown: string) => `Step ${n}: the torque is now ${shown}.`,
    /**
     * What a step holds after a torque was typed or kept, or after "Edit the words" changed its torques: every one of them
     * as it now stands. A step that holds more than one says how many ("Step 2 now has 2 torques: ... and ...").
     */
    torquesNow: (n: number, shown: readonly string[]) =>
      shown.length === 0 ? `Step ${n} now has no torque.` : shown.length === 1 ? `Step ${n}: the torque is now ${noStop(shown[0] ?? '')}.` : `Step ${n} now has ${shown.length} torques: ${shown.slice(0, -1).map(noStop).join(', ')} and ${noStop(shown[shown.length - 1] ?? '')}.`,
    /**
     * The same answer once a newer one stands under it on the card: what that answer did, in the past ("Step 12: 0.5 N·m
     * (4.4 lbf·in) max was added."). `shown` null: the answer wrote no torque.
     */
    torqueWas: (n: number, shown: string | null) => (shown === null ? `Step ${n}: no torque was added.` : `Step ${n}: ${noStop(shown)} was added.`),
    /** Behind the newest line that says an answer back, and only there: Undo takes back the newest. */
    undoIt: 'Use Undo to change it.',
    callout: () => 'The words were changed.',
    calloutPlaced: (n: number) => `It is shown at step ${n}.`,
    toolNote: (name: string) => `The extra line for "${name}" was changed.`,
    answered: () => 'Noted.',
    fittedOk: (n: number) => `${n} ${many(n, 'row arrives', 'rows arrive')} fitted.`,
    restFitted: (n: number) => `The ${n} ${many(n, 'part', 'parts')} not in your file ${many(n, 'arrives', 'arrive')} fitted.`,
    addFitted: (name: string) => `"${name}" arrives fitted.`,
    alias: (name: string, cad: string) => `"${name}" means ${cad} in this draft.`,
    aliasNo: () => 'Not remembered.',
    aliasDropped: (said: string) => `"${said}" is no longer remembered.`,
    about: () => 'About this guide was changed.',
    putBackFile: (field: string) => `The ${field} is back as the file had it.`,
    offerWithdrawn: (name: string) => ` What was offered for "${name}" no longer holds, so it needs you again.`,
    nothing: () => 'Nothing was changed.',
  },
};

function rowsList(rows: readonly number[]): string {
  if (rows.length <= 2) return rows.join(' and ');
  const run = rows.every((row, at) => at === 0 || row === (rows[at - 1] ?? 0) + 1);
  return run ? `${rows[0]} to ${rows[rows.length - 1]}` : `${rows.slice(0, -1).join(', ')} and ${rows[rows.length - 1]}`;
}

/** How sure a row is, as the word the page shows beside its shape. */
export function certaintyWords(row: { use: { as: string } | null; by: 'tool' | 'author' | null; match: { band: 'sure' | 'check' | 'none' } }): 'Sure' | 'Check this' | 'No match' | 'Done by you' | 'Left out' {
  if (row.use?.as === 'out') return 'Left out';
  if (row.by === 'author') return 'Done by you';
  if (row.by === 'tool') return 'Sure';
  if (row.use !== null) return 'Check this';
  return row.match.band === 'none' ? 'No match' : 'Check this';
}

/** Why a row was matched to its part, after "Why:". */
export function whyWords(how: 'cad-name' | 'pn' | 'pn-name' | 'alias' | 'name' | 'author', which: 'all' | 'holds' | 'author', score: number | undefined, host: string | null): string {
  const what =
    how === 'pn'
      ? 'the same part number'
      : how === 'pn-name'
        ? 'the part number is written in the CAD name'
        : how === 'alias'
          ? 'a name you matched before'
          : how === 'cad-name'
            ? 'the name is word for word the CAD name'
            : how === 'name'
              ? `the name looks alike (${pct(score ?? 0)} in 100), matched by name`
              : 'you chose it';
  return which === 'holds' && host ? `${what}; the model says these hold down ${theName(host)}` : what;
}

/** What the page says after a step or a row was moved. */
export const moveWords = { step: words.say.stepMoved, row: words.say.rowMoved };
