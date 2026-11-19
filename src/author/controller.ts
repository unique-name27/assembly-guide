/**
 * Runs "Write the steps": holds the draft the author is working on, carries out what they do
 * (through the pure functions of this folder), keeps the draft safe after every change, walks
 * through its cards, and shows the draft in the real player as a preview. The screens read the
 * signals here and call the methods; nothing else changes the draft.
 *
 * Nothing the author loads leaves the page: files are read here, the draft is kept in this
 * browser (or in memory when the browser refuses), and a preview exists only in memory.
 */
import { batch, computed, effect, signal, type ReadonlySignal } from '@preact/signals';
import type { GuideProblem } from '../guide/check';
import type { GuidePlan } from '../guide/compile';
import type { DraftInfo, DraftShelf, GuideAnswer } from '../guide/guideStore';
import { readGuide } from '../guide/session';
import { templateCsv, templateGrids } from '../ingest/columns';
import type { IntakeNote } from '../ingest/intake';
import { kindsOf, type Kind } from '../ingest/kinds';
import { vocabularyOf } from '../ingest/match';
import { readInstructions, type ReadOptions, type ReadResult } from '../ingest/read';
import { browserSession, type KeyValue } from '../player/stores';
import type { PartsFile } from '../schema/parts';
import { buildGuide } from './build';
import { newDraft, type DraftFile, type DraftRow } from './draft';
import { draftRuns, draftText, fileNameFor, guideText, OPENED_GUIDE, readDraftFile } from './draftFile';
import { carryDecisions, draftFromGuide, recheckModel } from './fromGuide';
import { machineAxes, partWhere, type MachineAxes } from '../ui/labels';
import { marksOfCard, marksOfRow, NO_MARKS, type Marks } from './marks';
import { createPicture, RINGS_MOST, type MarkOptions, type Picture, type PictureEngine } from './picture';
import { countOf, isReady, namedProblem, openQuestions, STEP_TORQUE, STEP_TORQUE_CHECK, worthChecking, type Question } from './questions';
import { loadReaders, saveToDisk, type LoadedReaders } from './readFile';
import { reduceDraft, type DraftAction } from './reduce';
import type { Samples } from './samples';
import { viewOf, type View } from './view';
import { certaintyWords, torquesShown, words } from './words';

export type WriteScreen = 'off' | 'start' | 'found' | 'review' | 'preview';

/** What stands in place of the card's content: nothing, "Choose the part", "Which ones" or "Edit the words". `back` is the id of the button that opened it. */
export type Sub = { kind: 'none' } | { kind: 'choose'; row: string; back: string } | { kind: 'which'; row: string; ordered: boolean; back: string } | { kind: 'words'; step: string; back: string };

/** A file (or text) that has been read and is shown on "What we found" before anything is matched. Never stored. */
export interface Found {
  source: { kind: 'file'; bytes: Uint8Array; name: string } | { kind: 'text'; text: string };
  result: Extract<ReadResult, { state: 'read' }>;
  options: ReadOptions;
}

/** What the head says about where the draft is kept. */
export type SavedLine =
  | { state: 'none' }
  | { state: 'saved'; at: string; kept: 'browser' | 'memory' }
  /** Another tab or window changed this draft: nothing was written over. */
  | { state: 'newer' };

export interface StartNote {
  /** The control the sentence stands under. */
  under: 'file' | 'paste' | 'open' | 'drafts';
  message: string;
  /** The reader library did not load: offer to try again. */
  retry?: boolean;
  /** A draft file with the id of one already here: replace it, or keep both. */
  clash?: { value: unknown; savedAt: string };
}

/**
 * The notes of a reader that are plain facts about the file: they ask nothing and nothing is wrong ("2 rows give no torque
 * (a dash or n/a)."). They are drawn and listed as that, apart from what is worth checking: on "What we found" with the
 * plain edge, in "To do" under a heading of their own, and on the last card, where "To do" leads to them.
 */
export const PLAIN_FACTS: readonly string[] = ['NO_TORQUE_ROWS'];

/** An item the author answered on the card that is on show: its buttons stay in place until the card is left. */
export interface Settled {
  /** The row key, the step id, or 'guide'. */
  about: string;
  question: Question;
  pressed: string;
  /** What the page said the press did, where the item shows that under its buttons (a torque that was typed: its value and unit). */
  said?: string;
  /**
   * The same press in the past, for the line of an answer that a newer answer on the card now stands under: what this answer
   * added ("Step 12: 0.5 N·m (4.4 lbf·in) max was added."), not what the step held at that moment.
   */
  was?: string;
}

export interface WriterDeps {
  engine: PictureEngine & { explodeTo(amount: number): void; explodeState(): { amount: number } };
  session: { reload(): Promise<void> };
  player: { start(at?: number): void; leave(): void; state: ReadonlySignal<{ mode: 'look' | 'build'; showing: number }>; plan: ReadonlySignal<GuidePlan | null> };
  shelf: DraftShelf;
  /** The model that is open, or null while none is. */
  parts(): PartsFile | null;
  /** Sets the address to "Write the steps" of the open guide, or back to the guide. */
  setAddress?(write: boolean): void;
  readers?(): Promise<LoadedReaders>;
  save?(name: string, data: string | Uint8Array, type: string): boolean;
  /** Remembers which draft is open, for this tab only. */
  tab?: KeyValue;
  now?(): string;
}

/** Which card an open item stands on, and the heading that takes the keyboard for it. */
export interface Target {
  card: number;
  focusId: string;
}

/** Everything one card shows that needs the author. */
export interface CardItems {
  rows: DraftRow[];
  /** The open question of each row (one at a time). */
  ofRow: Map<string, Question>;
  /** The card's own questions, in order, without the confirmation. */
  own: Question[];
  /** "This step is right", when the step still needs it. */
  confirm: Question | null;
}

const qKey = (question: Question): string => [question.code, question.step ?? '', question.row ?? '', question.about ?? ''].join('|');
const isConfirm = (question: Question): boolean => question.code === 'STEP_SUGGESTED' || question.code === 'STEP_READ';
const OPEN_KEY = 'ag-write-open:';
const clock = (iso: string): string => {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? '' : `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
};

/** The rows a card shows: what arrives fitted (card 0), a step's rows, or (the last card) the rows that are in no step. */
export function rowsOfCard(draft: DraftFile, card: number): string[] {
  if (card <= 0) return draft.fitted;
  const step = draft.steps[card - 1];
  if (step) return step.rows;
  const placed = new Set([...draft.fitted, ...draft.steps.flatMap((each) => each.rows)]);
  return draft.rows.filter((row) => !placed.has(row.key) && row.use?.as !== 'out').map((row) => row.key);
}

/** The card a question stands on. */
export function cardOfQuestion(draft: DraftFile, question: Question): number {
  const whole = draft.steps.length + 1;
  if (question.row !== undefined) {
    if (draft.fitted.includes(question.row)) return 0;
    const at = draft.steps.findIndex((step) => step.rows.includes(question.row ?? ''));
    return at >= 0 ? at + 1 : whole;
  }
  if (question.step !== undefined) {
    const at = draft.steps.findIndex((step) => step.id === question.step);
    return at >= 0 ? at + 1 : whole;
  }
  return question.code === 'FITTED_SUGGESTED' ? 0 : whole;
}

/** What a card shows of the open questions. */
export function itemsOfCard(draft: DraftFile, questions: readonly Question[], card: number): CardItems {
  const keys = rowsOfCard(draft, card);
  const byKey = new Map(draft.rows.map((row) => [row.key, row]));
  const rows = keys.map((key) => byKey.get(key)).filter((row): row is DraftRow => row !== undefined);
  const ofRow = new Map<string, Question>();
  const own: Question[] = [];
  let confirm: Question | null = null;
  for (const question of questions) {
    if (cardOfQuestion(draft, question) !== card) continue;
    if (question.row !== undefined && keys.includes(question.row)) {
      if (!ofRow.has(question.row)) ofRow.set(question.row, question);
    } else if (isConfirm(question)) confirm = question;
    else own.push(question);
  }
  return { rows, ofRow, own, confirm };
}

/** Where the keyboard goes for a question: its card, and the id of its heading there. */
export function targetOf(draft: DraftFile, questions: readonly Question[], question: Question): Target {
  const card = cardOfQuestion(draft, question);
  const items = itemsOfCard(draft, questions, card);
  if (question.row !== undefined) {
    const at = items.rows.findIndex((row) => row.key === question.row);
    if (at >= 0) return { card, focusId: `row-${at + 1}-title` };
  }
  if (isConfirm(question)) return { card, focusId: 'card-title' };
  const at = items.own.findIndex((each) => qKey(each) === qKey(question));
  return { card, focusId: at >= 0 ? `ask-${at + 1}-title` : 'card-title' };
}

/**
 * Where one piece stands among the pieces of its row, counted along the way the row runs: its
 * place from the left, from the front or from the top (1 for the first). `middles`: the middle of
 * each piece in the assembled machine, on the CAD file's own axes. Null when the pieces do not
 * stand in one row (two banks of memory, screws round a board): counting along it would then
 * give two pieces the same place.
 */
export function placeInRow(middles: readonly (readonly number[])[], index: number, axes: MachineAxes): { rank: number; from: 'left' | 'front' | 'top' } | null {
  if (middles.length < 2 || !middles[index]) return null;
  // Along each of the machine's three directions: how far the pieces spread, counted from the left, from the front, from the top.
  const ways = [
    { from: 'left' as const, axis: axes.rightAxis, sign: axes.rightSign },
    { from: 'front' as const, axis: axes.frontAxis, sign: -axes.frontSign },
    { from: 'top' as const, axis: axes.upAxis, sign: -axes.upSign },
  ].map((way) => {
    const along = middles.map((middle) => (middle[way.axis] ?? 0) * way.sign);
    return { ...way, along, spread: Math.max(...along) - Math.min(...along) };
  });
  const way = ways.reduce((best, each) => (each.spread > best.spread ? each : best));
  if (!(way.spread > 0)) return null;
  // In a row: no two at the same place along it (to within a quarter of an even step).
  const sorted = [...way.along].sort((a, b) => a - b);
  const step = way.spread / (middles.length - 1);
  for (let at = 1; at < sorted.length; at++) if ((sorted[at] ?? 0) - (sorted[at - 1] ?? 0) < step / 4) return null;
  const mine = way.along[index] ?? 0;
  return { rank: way.along.filter((each) => each < mine).length + 1, from: way.from };
}

/** Two pieces nearer together than this across the picture (CSS pixels) cannot be said to stand one left of the other there. */
export const ACROSS_APART_PX = 2;

/**
 * Where one piece stands from the left of the picture among the pieces of its row (1 for the
 * first), as the camera sees them now: `across` gives each piece's place across the picture by the
 * id of its first part (`heads`). Null when that cannot be told: a piece not in the picture, or two
 * that stand nearly one behind the other as seen from the camera.
 */
export function placeAcross(heads: readonly string[], index: number, across: ReadonlyMap<string, number>): number | null {
  const places = heads.map((head) => across.get(head));
  const mine = places[index];
  if (mine === undefined || places.some((place) => place === undefined)) return null;
  const sorted = [...(places as number[])].sort((a, b) => a - b);
  for (let at = 1; at < sorted.length; at++) if ((sorted[at] ?? 0) - (sorted[at - 1] ?? 0) < ACROSS_APART_PX) return null;
  return (places as number[]).filter((place) => place < mine).length + 1;
}

export type Writer = ReturnType<typeof createWriter>;

export function createWriter(deps: WriterDeps) {
  const { engine, session, player, shelf } = deps;
  const tab = deps.tab ?? browserSession();
  /** Every file offered for saving during this visit. */
  const savedFiles: { name: string; bytes: number; text: string; base64?: string }[] = [];
  const save = deps.save ?? saveToDisk;
  let nowFixed: string | null = null;
  const now = (): string => nowFixed ?? deps.now?.() ?? new Date().toISOString();
  /** Today's date as the author's own calendar has it ("2026-11-14"); with a clock that was handed in, the date that clock gives. */
  const today = (): string => {
    const fixed = nowFixed ?? deps.now?.();
    if (fixed !== undefined) return fixed.slice(0, 10);
    const at = new Date();
    return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
  };
  /** The model's parts by id, for the sentence about what is marked (made once per model). */
  let partById: { of: PartsFile; map: Map<string, PartsFile['parts'][number]> } | null = null;
  /** Where a part of the open model is in the machine, in words; null for an id the model does not have. */
  const whereOf = (id: string): string | null => {
    const file = model.peek()?.parts;
    if (!file) return null;
    if (partById?.of !== file) partById = { of: file, map: new Map(file.parts.map((part) => [part.id, part])) };
    const part = partById.map.get(id);
    return part ? partWhere(part, file) : null;
  };
  /**
   * Where the piece on show is, in words: counted along its row when the pieces stand in one ("second from the left"; of two, "the left one"), else the part of the machine it is in. `heads`: the first part of every piece of the row.
   * `across`: where the pieces stand across the picture now (see MarkFacts.across). Left and right are the machine's own; when the picture shows them the other way round, the words say so.
   */
  const placeOnShow = (heads: readonly string[], at: number, across: ReadonlyMap<string, number>): string | null => {
    const file = model.peek()?.parts;
    const id = heads[at];
    if (!file || id === undefined) return null;
    whereOf(id);
    const boxes = heads.map((head) => partById?.map.get(head)?.bbox);
    const axes = machineAxes(file);
    const middles = boxes.map((box) => (box ? [0, 1, 2].map((axis) => ((box[0][axis] ?? 0) + (box[1][axis] ?? 0)) / 2) : null));
    const rank = axes && middles.every((middle) => middle !== null) ? placeInRow(middles as number[][], at, axes) : null;
    const seen = rank?.from === 'left' ? placeAcross(heads, at, across) : null;
    return words.placeOnShow(rank ? words.along(rank.rank, rank.from, heads.length, seen) : null, whereOf(id));
  };
  const picture: Picture = createPicture(engine, ({ count, first, what, asked, behind, behindMarks, shownBeyond, faint, shown, heads, across }) =>
    model.peek() ? words.marked(count, what, whereOf(first), RINGS_MOST, asked, { behind, behindMarks, shownBeyond, faint, shown: shown ? { number: shown.number, place: placeOnShow(heads, shown.number - 1, across) } : null }) : '',
  );

  const screen = signal<WriteScreen>('off');
  const draft = signal<DraftFile | null>(null);
  /** 0: what arrives fitted; 1 to the number of steps: a step; the last: the whole guide. */
  const card = signal(0);
  /** Rises each time a card is arrived at, the same card included: its scrolling area goes back to its top. */
  const visit = signal(0);
  const sub = signal<Sub>({ kind: 'none' });
  /** The text of the live region: the last thing said. */
  const spoken = signal('');
  const readers = signal<'loading' | 'ready' | 'partly'>('loading');
  const found = signal<Found | null>(null);
  /** "Read the file again": the draft whose decisions will be carried over. */
  const again = signal(false);
  const startNote = signal<StartNote | null>(null);
  const drafts = signal<DraftInfo[]>([]);
  const savedLine = signal<SavedLine>({ state: 'none' });
  const undoLabel = signal<string | null>(null);
  const settled = signal<Settled[]>([]);
  /** Why a preview did not open: the checker's sentences with the author's own names. */
  const previewProblems = signal<string[]>([]);
  /** The example inputs, by guide id: a chunk of their own, loaded when the mode opens. */
  const examples = signal<Readonly<Record<string, Samples>>>({});
  /** The model the mode works on. */
  const model = signal<{ parts: PartsFile; kinds: Kind[] } | null>(null);
  /** The row whose "Show in the picture" is pressed, and which of its pieces the camera went to last. */
  const shown = signal<{ row: string; at: number } | null>(null);
  /** The row the keyboard is on; null while it is on the card itself. The picture marks what this says. */
  const keyRow = signal<string | null>(null);

  const questions = computed<Question[]>(() => {
    const now = draft.value;
    const file = model.value;
    return now && file ? openQuestions(now, file.parts, file.kinds) : [];
  });
  /** Ready to save as a guide; `faults` are failures of the viewer's own check, which are this tool's fault. */
  const readiness = computed<{ ready: boolean; faults: GuideProblem[] }>(() => {
    const now = draft.value;
    const file = model.value;
    if (!now || !file || questions.value.length > 0) return { ready: false, faults: [] };
    const { ready, faults } = isReady(now, file.parts, file.kinds);
    return { ready, faults };
  });
  const cards = computed(() => (draft.value ? draft.value.steps.length + 2 : 0));

  const log: string[] = [];
  const say = (text: string): string => {
    if (text === '') return text;
    log.push(text);
    spoken.value = spoken.peek() === text ? `${text} ` : text;
    return text;
  };

  // ---- reading the libraries ----
  let loaded: LoadedReaders | null = null;
  let loading: Promise<LoadedReaders> | null = null;
  const ensureReaders = (force = false): Promise<LoadedReaders> => {
    if (force) loading = null;
    loading ??= (deps.readers ?? loadReaders)().then((got) => {
      loaded = got;
      readers.value = got.missing.length === 0 ? 'ready' : 'partly';
      return got;
    });
    return loading;
  };

  // ---- keeping the draft ----
  /** The revision this page's copy was loaded at, or last wrote. Null for a draft that has never been written. */
  let loadedRev: number | null = null;
  let rev = 0;
  let savedAt = '';
  let kept: 'browser' | 'memory' = 'browser';
  let writing = false;
  let waiting = false;
  let idle: Promise<void> = Promise.resolve();
  const stamped = (now: DraftFile): DraftFile => ({ ...now, rev, savedAt: savedAt || now.savedAt });
  const infoOf = (now: DraftFile): DraftInfo => ({ id: now.id, guideId: now.for.guideId, name: now.name, savedAt, open: questions.peek().length, rev });
  const remember = () => {
    const now = draft.peek();
    const file = model.peek();
    if (!file) return;
    if (now && (screen.peek() === 'review' || screen.peek() === 'preview')) tab.setItem(OPEN_KEY + file.parts.id, JSON.stringify({ id: now.id, card: card.peek() }));
    else tab.removeItem(OPEN_KEY + file.parts.id);
  };
  const flush = async (): Promise<void> => {
    if (writing) {
      waiting = true;
      return;
    }
    writing = true;
    try {
      do {
        waiting = false;
        const now = draft.peek();
        if (!now || savedLine.peek().state === 'newer') break;
        rev = (loadedRev ?? rev) + 1;
        savedAt = nowIso();
        const record = stamped(now);
        const answer = await shelf.write(record, loadedRev, infoOf(now)).catch(() => null);
        if (answer === null) {
          // The shelf itself failed (it has its own fallback, so this is rare): the draft lives on in this page.
          kept = 'memory';
          savedLine.value = { state: 'saved', at: clock(savedAt), kept };
        } else if (answer.ok) {
          loadedRev = answer.rev;
          kept = answer.kept;
          savedLine.value = { state: 'saved', at: clock(savedAt), kept };
        } else {
          rev -= 1;
          savedLine.value = { state: 'newer' };
        }
      } while (waiting);
    } finally {
      writing = false;
    }
  };
  const nowIso = (): string => now();
  /** Writes the draft now; while a write is under way the newest draft waits and is written when it finishes. No timer. */
  const keep = (): Promise<void> => {
    remember();
    idle = flush();
    return idle;
  };
  const refreshDrafts = async (): Promise<void> => {
    const file = model.peek();
    if (!file) return;
    try {
      drafts.value = await shelf.list(file.parts.id);
    } catch {
      drafts.value = [];
    }
  };

  // ---- undo ----
  const undoStack: { draft: DraftFile; label: string; card: number }[] = [];
  const pushUndo = (was: DraftFile, label: string) => {
    undoStack.push({ draft: was, label, card: card.peek() });
    if (undoStack.length > 200) undoStack.shift();
    undoLabel.value = label;
  };

  // ---- the keys between "Next thing that needs you" and the answer ----
  let keyCount = 0;
  let pending: { key: string; code: string; from: number } | null = null;
  const keyPath: { code: string; keys: number }[] = [];
  let lastNeeded: { key: string; at: number } | null = null;

  const viewNow = (): View | null => {
    const now = draft.peek();
    const file = model.peek();
    return now && file ? viewOf(now, file.parts, file.kinds) : null;
  };
  const partIdsOf = (rowKey: string): string[] => {
    const view = viewNow();
    const row = view?.rows.get(rowKey);
    return view && row ? view.partsOf(row).map((part) => view.parts.parts[part]?.id ?? '').filter((id) => id !== '') : [];
  };

  /** Sets the draft after a change, and keeps it. */
  const apply = (next: DraftFile) => {
    draft.value = next;
    const most = next.steps.length + 1;
    if (card.peek() > most) card.value = most;
    void keep();
  };

  const cardTitle = (at: number): string => {
    const now = draft.peek();
    if (!now) return '';
    if (at <= 0) return 'Before step 1: arrives fitted';
    const step = now.steps[at - 1];
    if (!step) return 'The whole guide';
    return `Step ${at} of ${now.steps.length}: ${step.title.trim() === '' ? 'no instruction yet' : step.title}`;
  };
  /**
   * The state of a card as its tags: where the step came from while it is not confirmed (the tool
   * suggested it, or it was read from the author's text), and how many things on the card are open.
   * A step keeps the first while the second is still above 0: both are true, and both are said.
   */
  const cardTags = (at: number): { origin: 'suggested' | 'read' | null; open: number } => {
    const now = draft.peek();
    if (!now) return { origin: null, open: 0 };
    const items = itemsOfCard(now, questions.peek(), at);
    return { origin: items.confirm ? (items.confirm.code === 'STEP_SUGGESTED' ? 'suggested' : 'read') : null, open: items.ofRow.size + items.own.length };
  };
  const cardState = (at: number): string => {
    if (!draft.peek()) return '';
    const { origin, open } = cardTags(at);
    const from = origin === 'suggested' ? words.card.suggested : origin === 'read' ? words.card.read : null;
    if (open > 0) return from ? `${from}. ${words.card.needs(open)}` : words.card.needs(open);
    return from ?? words.card.done;
  };

  // ---- what the picture marks ----
  // The picture follows the keyboard. On a row (its title, or anything in its block): that row's
  // parts; for a row that has no part yet, the part its question is about. On the card's title, and
  // on arriving at a card: the parts of all its rows. Parts are counted and ringed by pieces (see marks.ts).
  /** A row's open question (one at a time). */
  const questionOf = (rowKey: string): Question | null => questions.peek().find((question) => question.row === rowKey) ?? null;
  /** What the picture marks for a row: its parts, or the part it is asked about. */
  const rowMarks = (rowKey: string): Marks => {
    const view = viewNow();
    const row = view?.rows.get(rowKey);
    return view && row ? marksOfRow(view, row, questionOf(rowKey)) : NO_MARKS;
  };
  const cardMarks = (now: DraftFile, at: number): Marks => {
    const view = viewNow();
    return view ? marksOfCard(view, rowsOfCard(now, at), words.markedCard) : NO_MARKS;
  };
  /** `shownAt`: the piece that is on show (Previous part, Next part), counted from 0: its mark is the heavier one, with its number. */
  const optionsOf = (marks: Marks, shownAt?: number): MarkOptions => ({ what: marks.what, numbered: marks.numbered, pieces: marks.pieces, asked: marks.asked, ...(shownAt !== undefined && marks.pieces.length > 1 && !marks.asked ? { shown: shownAt } : {}) });
  /** Marks what the keyboard is on. Marks only: the camera stays where it is. */
  const markNow = () => {
    const now = draft.peek();
    if (!now) return;
    const on = keyRow.peek();
    const onRow = on !== null && rowsOfCard(now, card.peek()).includes(on);
    const marks = onRow ? rowMarks(on) : cardMarks(now, card.peek());
    // (A row whose "Show in the picture" is pressed keeps the mark of the part that is on show.)
    const one = shown.peek();
    if (marks.ids.length > 0) picture.mark(marks.ids, optionsOf(marks, onRow && one?.row === on ? one.at : undefined));
    else {
      picture.clear();
      // Nothing is marked any more, and the camera still stands where it went for parts that were (a row of this card that is
      // asked about a part, and then a question of the card itself): a close-up of parts nobody is asked about, with the line
      // "Nothing is marked in the picture." The picture goes back to the whole machine, as on arriving at a card with nothing to mark.
      // (Not while a card is being arrived at: arriving sends the camera itself, once.)
      if (!arriving && picture.holding()) picture.wide();
    }
  };
  /** True while arrive() changes the card: what is marked is worked out again by that change, and the camera is sent by arrive() alone. */
  let arriving = false;

  /**
   * Arrives on a card: its content starts at its top, the picture marks the parts of its rows and
   * the camera goes to them. `forRow`: the row the keyboard is about to land on; what it marks is
   * brought into view with the rest. A card with nothing to mark goes back to the whole model.
   */
  const arrive = (at: number, speak = true, forRow?: string) => {
    const now = draft.peek();
    if (!now) return;
    const to = Math.min(now.steps.length + 1, Math.max(0, Math.round(at)));
    arriving = true;
    try {
      batch(() => {
        card.value = to;
        sub.value = { kind: 'none' };
        settled.value = [];
        shown.value = null;
        keyRow.value = null;
        visit.value = visit.peek() + 1;
      });
    } finally {
      arriving = false;
    }
    remember();
    // A part chosen by pointer belongs to the card that was left: its ring and its card go.
    if (picture.whole && engine.selected() !== null) engine.selectPart(null);
    const marks = cardMarks(now, to);
    if (marks.ids.length > 0) picture.mark(marks.ids, optionsOf(marks));
    else picture.clear();
    const also = forRow !== undefined && rowsOfCard(now, to).includes(forRow) ? rowMarks(forRow) : NO_MARKS;
    const see = also.ids.length > 0 ? [...marks.ids, ...also.ids] : marks.ids;
    // (By pieces: the camera takes the side from which most of them are in plain sight. When the keyboard is about
    // to land on a row, that row's pieces are the ones counted: they are what the author is asked about, and where
    // no side shows one of them the parts in front of it are drawn faint while the row has the keyboard. For the
    // parts of a whole card nothing is drawn faint.)
    if (see.length > 0) picture.frame(see, also.ids.length > 0 ? also.pieces : marks.pieces, undefined, also.ids.length > 0);
    else picture.wide();
    if (speak) say(`${cardTitle(to)}. ${cardState(to)}.`);
  };

  /** `fresh`: a draft that is new to this browser, or that the author said may be written over what is here. */
  const openDraft = (value: DraftFile, at = 0, speak = true, fresh = false) => {
    const file = model.peek();
    if (!file) return;
    let next = value;
    let changed = 0;
    if (next.for.sha256 !== file.parts.source.sha256) {
      const rechecked = recheckModel(next, file.parts);
      next = rechecked.draft;
      changed = rechecked.reopened.length;
    }
    undoStack.length = 0;
    rev = Number.isFinite(next.rev) ? next.rev : 0;
    loadedRev = fresh ? null : rev;
    savedAt = next.savedAt;
    batch(() => {
      undoLabel.value = null;
      draft.value = next;
      found.value = null;
      again.value = false;
      startNote.value = null;
      previewProblems.value = [];
      savedLine.value = { state: 'none' };
      screen.value = 'review';
    });
    lastNeeded = null;
    arrive(at, false);
    if (speak) say(`${changed > 0 ? `${words.modelChanged(changed)} ` : ''}${cardTitle(card.peek())}. ${questions.peek().length === 0 ? 'Nothing needs you.' : `${questions.peek().length} ${questions.peek().length === 1 ? 'thing needs' : 'things need'} you.`}`);
    // A draft that was only opened is as it is on the shelf: nothing is written until something changes.
    if (fresh || changed > 0) void keep().then(refreshDrafts);
    else savedLine.value = { state: 'saved', at: clock(savedAt), kept };
  };

  const newId = (): string => `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

  /** Reads a source with the choices of "What we found". */
  const readSource = async (source: Found['source'], options: ReadOptions): Promise<ReadResult> => {
    const file = model.peek();
    const got = await ensureReaders();
    const vocabulary = file ? vocabularyOf(file.kinds) : { pnKeys: [] };
    const bytes = source.kind === 'file' ? source.bytes : new TextEncoder().encode(source.text);
    const name = source.kind === 'file' ? source.name : 'Pasted text';
    return readInstructions(bytes, name, got.readers, { vocabulary, ...options });
  };

  const take = async (source: Found['source'], under: StartNote['under']): Promise<boolean> => {
    startNote.value = null;
    let result: ReadResult;
    try {
      result = await readSource(source, {});
    } catch {
      result = { state: 'refused', note: { code: 'FILE_DAMAGED', level: 'stop', message: 'This file could not be opened. It may be damaged or still open in another program.' } };
    }
    if (result.state === 'refused') {
      startNote.value = { under, message: result.note.message, ...(result.note.code === 'READER_MISSING' ? { retry: true } : {}) };
      say(result.note.message);
      return false;
    }
    batch(() => {
      found.value = { source, result, options: {} };
      screen.value = 'found';
    });
    say('What we found.');
    return true;
  };

  let explodeBefore = 0;
  let previewValue: GuideAnswer | null = null;
  let previewFrom = 0;
  let previewStarted = false;
  let route = false;

  const stopWatching = effect(() => {
    const mode = player.state.value.mode;
    if (screen.value === 'preview' && previewStarted && mode === 'look') queueMicrotask(() => void endPreview());
  });

  // What the picture marks is worked out again when the keyboard goes to another row, when the draft changes under
  // the card (an answer, an undo), and when "Choose the part" or "Which ones" is left (their lists marked their own
  // rows). Marks only: the camera stays.
  const stopMarking = effect(() => {
    const now = draft.value;
    // (Read so that this runs again when they change: the card, the row with the keyboard, and the open questions.)
    void card.value;
    void keyRow.value;
    void questions.value;
    if (!picture.whole || !now || screen.value !== 'review' || sub.value.kind !== 'none') return;
    // ("Show in the picture" stays pressed only while its row is the one that is marked, and still has something to show.)
    const one = shown.peek();
    if (one && (one.row !== keyRow.peek() || rowMarks(one.row).ids.length === 0)) shown.value = null;
    markNow();
  });

  /** The address says "Write the steps" (or no longer does), or a model has just opened. */
  const sync = async (): Promise<void> => {
    const file = deps.parts();
    if (!route || !file) {
      if (screen.peek() !== 'off') close();
      return;
    }
    if (model.peek()?.parts === file && screen.peek() !== 'off') return;
    model.value = { parts: file, kinds: kindsOf(file) };
    explodeBefore = engine.explodeState().amount;
    batch(() => {
      draft.value = null;
      found.value = null;
      again.value = false;
      startNote.value = null;
      savedLine.value = { state: 'none' };
      screen.value = 'start';
    });
    void ensureReaders();
    void import('./samples').then(
      (module) => (examples.value = module.SAMPLES),
      () => undefined,
    );
    await refreshDrafts();
    // The draft this tab had open comes back, on the card it was on (a reload of the page, a preview included).
    try {
      const open = JSON.parse(tab.getItem(OPEN_KEY + file.id) ?? 'null') as { id?: unknown; card?: unknown } | null;
      if (open && typeof open.id === 'string' && screen.peek() === 'start' && model.peek()?.parts === file) {
        const value = await shelf.read(open.id);
        const got = value === null ? null : readDraftFile(value, file);
        if (got?.ok) openDraft(got.draft, typeof open.card === 'number' ? open.card : 0);
      }
    } catch {
      // Nothing was remembered, or it cannot be read: the start screen is where the author is.
    }
  };

  const close = () => {
    picture.takeClicks(null);
    if (screen.peek() === 'preview') {
      previewValue = null;
      previewStarted = false;
      void session.reload();
    }
    void flush();
    picture.clear();
    batch(() => {
      screen.value = 'off';
      sub.value = { kind: 'none' };
      found.value = null;
    });
    engine.explodeTo(explodeBefore);
  };

  async function endPreview(): Promise<void> {
    if (screen.peek() !== 'preview') return;
    previewStarted = false;
    if (player.state.peek().mode === 'build') player.leave();
    previewValue = null;
    screen.value = 'review';
    await session.reload();
    engine.explodeTo(1);
    arrive(previewFrom);
  }

  return {
    // ---- what the screens read ----
    screen: screen as ReadonlySignal<WriteScreen>,
    draft: draft as ReadonlySignal<DraftFile | null>,
    card: card as ReadonlySignal<number>,
    cards,
    visit: visit as ReadonlySignal<number>,
    sub: sub as ReadonlySignal<Sub>,
    spoken: spoken as ReadonlySignal<string>,
    readers: readers as ReadonlySignal<'loading' | 'ready' | 'partly'>,
    found: found as ReadonlySignal<Found | null>,
    again: again as ReadonlySignal<boolean>,
    startNote: startNote as ReadonlySignal<StartNote | null>,
    drafts: drafts as ReadonlySignal<DraftInfo[]>,
    savedLine: savedLine as ReadonlySignal<SavedLine>,
    undoLabel: undoLabel as ReadonlySignal<string | null>,
    settled: settled as ReadonlySignal<Settled[]>,
    previewProblems: previewProblems as ReadonlySignal<string[]>,
    model: model as ReadonlySignal<{ parts: PartsFile; kinds: Kind[] } | null>,
    shown: shown as ReadonlySignal<{ row: string; at: number } | null>,
    keyRow: keyRow as ReadonlySignal<string | null>,
    questions,
    readiness,
    picture,

    /**
     * For the selected part's card while a draft is reviewed: the row that uses the part, in words,
     * and its key (null when no row does). Null outside the review.
     */
    usedBy(partId: string): { line: string; row: string | null } | null {
      const now = draft.value;
      const file = model.value;
      if (!now || !file || screen.value !== 'review') return null;
      const view = viewNow();
      const part = view?.ids.partOfId.get(partId);
      const key = part === undefined ? undefined : view?.taken.get(part);
      if (!view || key === undefined) return { line: words.notInFile(), row: null };
      const name = view.rows.get(key)?.name || view.rows.get(key)?.pn || 'a row with no name';
      const at = view.stepOf.get(key);
      return { line: at === undefined ? words.usedLeftOut(name) : at < 0 ? words.usedFitted(name) : words.usedByStep(at + 1, name), row: key };
    },

    /** The look-ups of the draft as it is now. */
    view: viewNow,
    partIdsOf,
    /** What the picture marks for a row: its parts by pieces, or the part it is asked about (see marks.ts). */
    marksOf: rowMarks,
    /**
     * The keyboard is now on this row (its title, or anything in its block), or, with null, on the
     * card's title. The picture marks what that says; the camera does not move.
     */
    keyboardOn(rowKey: string | null) {
      if (screen.peek() !== 'review' || sub.peek().kind !== 'none') return;
      if (keyRow.peek() !== rowKey) keyRow.value = rowKey;
      // (The same place again, after a list of the card marked rows of its own: what is marked is put back.)
      else if (picture.whole) markNow();
    },
    cardTitle,
    cardState,
    cardTags,
    /** Which examples there are for the open model (the stand-in has all three; another model has none). */
    samples: (): (keyof Samples)[] => {
      const file = model.value;
      return file && examples.value[file.parts.id] ? ['steps', 'bom', 'procedure'] : [];
    },
    /** True when the open model has instructions that pass their check (and no preview stands in for them). */
    hasPublished: (): boolean => previewValue === null && player.plan.value !== null,

    // ---- the mode ----
    /** The address changed, or a model opened. */
    setRoute(write: boolean): Promise<void> {
      route = write;
      return sync();
    },
    modelOpened: (): Promise<void> => sync(),
    /**
     * The model is shown fully blown apart, so that a part the author is asked about can be seen.
     * Called by the panel once it is on the page (a model that has only just opened is still being
     * put in place, and would undo it).
     */
    blowApart() {
      if (screen.peek() !== 'off' && screen.peek() !== 'preview') engine.explodeTo(1);
    },
    /** The name people know the open model by: the title of its instructions when it has them, else null. */
    guideName: (): string | null => (previewValue === null ? (player.plan.value?.guide.title ?? null) : null),
    /** "Back to the model". */
    leave() {
      // (With nothing to set the address, the mode is closed here: "Back to the model" is never a button that does nothing.)
      if (deps.setAddress) deps.setAddress(false);
      else {
        route = false;
        void sync();
      }
    },
    loadReaders: (force = false): Promise<LoadedReaders> => ensureReaders(force),
    readersMissing: (): ('xlsx' | 'mammoth')[] => loaded?.missing ?? [],
    say,
    /** A real key went down (for keyPath). */
    noteKey() {
      keyCount += 1;
    },

    // ---- the start screen ----
    takeFile: (bytes: Uint8Array, name: string): Promise<boolean> => take({ kind: 'file', bytes, name }, 'file'),
    takeText(text: string): Promise<boolean> {
      if (text.trim() === '') {
        startNote.value = { under: 'paste', message: 'Paste some text first.' };
        return Promise.resolve(false);
      }
      return take({ kind: 'text', text }, 'paste');
    },
    takeSample(which: 'steps' | 'bom' | 'procedure'): Promise<boolean> {
      const file = model.peek();
      const sample = file ? examples.peek()[file.parts.id] : undefined;
      if (!sample) return Promise.resolve(false);
      if (which === 'procedure') return take({ kind: 'text', text: sample.procedure }, 'file');
      return take({ kind: 'file', bytes: new TextEncoder().encode(which === 'steps' ? sample.steps : sample.bom), name: which === 'steps' ? 'example-steps.csv' : 'example-parts-list.csv' }, 'file');
    },
    template(kind: 'xlsx' | 'csv'): boolean {
      if (kind === 'csv') return offer('steps-template.csv', `﻿${templateCsv()}`, 'text/csv');
      if (!loaded?.workbook) {
        startNote.value = { under: 'file', message: 'The part of this page that writes Excel files did not load. Check the connection once, reload the page, and try again. Nothing was sent.', retry: true };
        return false;
      }
      return offer('steps-template.xlsx', loaded.workbook(templateGrids()), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    },
    refreshDrafts,
    async openKept(id: string): Promise<boolean> {
      const file = model.peek();
      if (!file) return false;
      const value = await shelf.read(id);
      const got = value === null ? null : readDraftFile(value, file.parts);
      if (!got?.ok) {
        startNote.value = { under: 'drafts', message: got ? got.problems.join(' ') : 'That draft is no longer in this browser.' };
        say(startNote.peek()?.message ?? '');
        await refreshDrafts();
        return false;
      }
      openDraft(got.draft);
      return true;
    },
    async saveKept(id: string): Promise<boolean> {
      const file = model.peek();
      const value = await shelf.read(id);
      const got = value !== null && file ? readDraftFile(value, file.parts) : null;
      if (!got?.ok || !file) return false;
      return offer(fileNameFor('draft', file.parts.id, now()), draftText(got.draft), 'application/json');
    },
    async removeKept(id: string): Promise<void> {
      await shelf.remove(id);
      await refreshDrafts();
      say('The draft was deleted from this browser.');
    },
    /** A draft file, or a finished guide file, to carry on with. `clash`: what to do when a draft with the same id is already here. */
    async openFile(value: unknown, clash?: 'replace' | 'both'): Promise<boolean> {
      const file = model.peek();
      if (!file) return false;
      // Nothing is stored before the file has been judged whole. readDraftFile looks at every part of it and
      // tries out everything the page does with a draft (draftRuns); only a draft that comes through reaches openDraft, which stores it.
      const got = readDraftFile(value, file.parts, { id: newId(), now: now() });
      if (!got.ok) {
        startNote.value = { under: 'open', message: got.problems.join(' ') };
        say(got.problems.join(' '));
        return false;
      }
      let next = got.draft;
      const here = (await shelf.list(file.parts.id)).find((each) => each.id === next.id);
      if (here && clash === undefined) {
        startNote.value = { under: 'open', message: `A draft with the same name is already in this browser (saved ${here.savedAt.slice(0, 10)} ${clock(here.savedAt)}). Replace the one here, or keep both?`, clash: { value, savedAt: here.savedAt } };
        say(startNote.peek()?.message ?? '');
        return false;
      }
      if (here && clash === 'both') next = { ...next, id: newId(), name: `${next.name} (opened from a file)` };
      // A file that was opened is written over whatever was here: the author said so.
      openDraft(next, 0, false, true);
      say(got.was === 'guide' ? OPENED_GUIDE : `The draft "${next.name}" is open.`);
      return true;
    },
    fromPublished(): boolean {
      const file = model.peek();
      const guide = previewValue === null ? player.plan.peek()?.guide : undefined;
      if (!file || !guide) return false;
      const made = draftFromGuide(guide, file.parts, { id: newId(), now: now() });
      openDraft({ ...made, name: 'The steps this model already has' }, 0, true, true);
      return true;
    },

    // ---- "What we found" ----
    /** "Check these choices": reads the file again with them. */
    async checkFound(options: ReadOptions): Promise<boolean> {
      const was = found.peek();
      if (!was) return false;
      const result = await readSource(was.source, options).catch(() => null);
      if (!result || result.state === 'refused') {
        say(result?.note.message ?? 'This file could not be read with these choices.');
        return false;
      }
      found.value = { source: was.source, result, options };
      return true;
    },
    stopNotes: (): IntakeNote[] => found.peek()?.result.intake.notes.filter((note) => note.level === 'stop') ?? [],
    /** "Continue": the file becomes a draft, or (reading again) its decisions are carried over. */
    continueFound(): boolean {
      const was = found.peek();
      const file = model.peek();
      if (!was || !file) return false;
      const intake = was.result.intake;
      const stop = intake.notes.find((note) => note.level === 'stop');
      if (stop) {
        say(stop.message);
        return false;
      }
      const old = draft.peek();
      // An error nobody foresaw while the draft is made (or tried out) never leaves a dead screen: one plain
      // sentence is said and shown with the other things that stop "Continue", and the author stays where they were.
      const failed = (message: string): false => {
        found.value = { ...was, result: { ...was.result, intake: { ...intake, notes: [...intake.notes, { code: 'DRAFT_NOT_MADE', level: 'stop', message }] } } };
        say(message);
        return false;
      };
      if (again.peek() && old) {
        let carried: ReturnType<typeof carryDecisions>;
        try {
          carried = carryDecisions(stamped(old), intake, file.parts);
          if (!draftRuns(carried.draft, file.parts)) throw new Error('the draft does not run');
        } catch {
          return failed(words.notReadAgain());
        }
        pushUndo(old, 'Read the file again');
        const at = card.peek();
        batch(() => {
          found.value = null;
          again.value = false;
          screen.value = 'review';
        });
        apply(carried.draft);
        arrive(at, false);
        say(words.readAgain(carried.kept, carried.reopened, carried.added, carried.gone));
        return true;
      }
      const name = was.source.kind === 'file' ? was.source.name : 'Pasted text';
      let made: DraftFile;
      try {
        made = newDraft(intake, file.parts, { id: newId(), now: now(), name });
        if (!draftRuns(made, file.parts)) throw new Error('the draft does not run');
      } catch {
        return failed(words.notMade());
      }
      // (The day the file was read is the author's own day, not the day it is in Greenwich.)
      openDraft({ ...made, readAt: today() }, 0, true, true);
      return true;
    },
    backFromFound() {
      const reading = again.peek() && draft.peek() !== null;
      batch(() => {
        found.value = null;
        again.value = false;
        screen.value = reading ? 'review' : 'start';
      });
    },
    /** More, "Read the file again": the screen first asks for the file. */
    readAgain() {
      batch(() => {
        again.value = true;
        found.value = null;
        startNote.value = null;
        screen.value = 'found';
      });
      say('Choose the same file again, or a newer version of it.');
    },
    /** "Start again with another file": the draft stays in the list. */
    startOver() {
      void flush().then(refreshDrafts);
      picture.clear();
      batch(() => {
        draft.value = null;
        screen.value = 'start';
        sub.value = { kind: 'none' };
      });
      remember();
    },

    // ---- the review ----
    /** Goes to a card. `speak` false: something else has just been said (a move), and stays the last thing said. */
    go: (at: number, speak = true) => arrive(at, speak),
    next() {
      const now = draft.peek();
      if (now && card.peek() < now.steps.length + 1) arrive(card.peek() + 1);
      else say('This is the last card: the whole guide.');
    },
    back() {
      if (card.peek() > 0) arrive(card.peek() - 1);
      else say('This is the first card: what arrives fitted.');
    },
    /** "Next thing that needs you": the card and the heading the keyboard goes to, or null when nothing is open. */
    needs(): Target | null {
      const now = draft.peek();
      const open = questions.peek();
      if (!now) return null;
      if (open.length === 0) {
        say(readiness.peek().ready ? 'Nothing needs you. The guide is ready to save.' : 'Nothing needs you.');
        return null;
      }
      let at: number;
      if (lastNeeded === null) {
        // The first time: the first open item on this card or after it.
        const here = open.findIndex((question) => cardOfQuestion(now, question) >= card.peek());
        at = here >= 0 ? here : 0;
      } else {
        const still = open.findIndex((question) => qKey(question) === lastNeeded?.key);
        // Still open: the one after it. Answered: the one that took its place.
        at = still >= 0 ? still + 1 : lastNeeded.at;
      }
      if (at >= open.length) at = 0;
      const question = open[at];
      if (!question) return null;
      lastNeeded = { key: qKey(question), at };
      pending = { key: qKey(question), code: question.code, from: keyCount - 1 };
      const target = targetOf(now, open, question);
      if (target.card !== card.peek() || sub.peek().kind !== 'none') arrive(target.card, false, question.row);
      say(question.message);
      return target;
    },
    /** Goes to the card of a row or a step and gives the heading the keyboard goes to. */
    goToRow(rowKey: string): Target | null {
      const now = draft.peek();
      if (!now) return null;
      const at = now.fitted.includes(rowKey) ? 0 : now.steps.findIndex((step) => step.rows.includes(rowKey)) + 1 || now.steps.length + 1;
      arrive(at, true, rowKey);
      const index = rowsOfCard(now, at).indexOf(rowKey);
      return { card: at, focusId: index >= 0 ? `row-${index + 1}-title` : 'card-title' };
    },
    goToStep(stepId: string): Target | null {
      const now = draft.peek();
      const at = now ? now.steps.findIndex((step) => step.id === stepId) : -1;
      if (at < 0) return null;
      arrive(at + 1);
      return { card: at + 1, focusId: 'card-title' };
    },
    goToQuestion(question: Question): Target | null {
      const now = draft.peek();
      if (!now) return null;
      const target = targetOf(now, questions.peek(), question);
      arrive(target.card, false, question.row);
      say(question.message);
      return target;
    },

    /**
     * One change to the draft. `answering` names the question and the answer that was pressed, so
     * its buttons can stay in place. Returns what the live region then said.
     */
    act(action: DraftAction, answering?: { question: Question; answer: string }): string {
      const now = draft.peek();
      const file = model.peek();
      if (!now || !file) return '';
      const out = reduceDraft(now, action, file);
      if (out.draft === now) return say(out.say);
      // A torque that was typed or kept, and the answer to a torque question that removes it, are said back as what the step now
      // holds: every torque of the step, each as the guide's own player will print it. Here and in the line that says what Undo
      // takes back: the author hears and reads what was written, not only that something was. A step that already held a torque
      // says so ("Step 2 now has 2 torques: ...").
      const torqueAsked = answering !== undefined && (answering.question.code === STEP_TORQUE || answering.question.code === STEP_TORQUE_CHECK) ? answering.question.step : undefined;
      const torqueStep = action.type === 'torque' && action.value !== null ? action.step : torqueAsked;
      const stepAt = torqueStep !== undefined ? out.draft.steps.findIndex((step) => step.id === torqueStep) : -1;
      const rowName = (key: string): string => out.draft.rows.find((row) => row.key === key)?.name ?? '';
      const held = stepAt >= 0 ? (out.draft.steps[stepAt]?.torque ?? []) : [];
      const heldShown = torquesShown(held, rowName);
      const done = stepAt >= 0 ? words.say.torquesNow(stepAt + 1, heldShown) : out.say;
      // (What this one answer added, for its line once a newer answer stands under it: the torque it wrote, or none.)
      const addedAt = action.type === 'torque' && action.value !== null ? Math.min(action.index, held.length - 1) : -1;
      const was = stepAt >= 0 ? words.say.torqueWas(stepAt + 1, addedAt >= 0 ? (heldShown[addedAt] ?? null) : null) : undefined;
      pushUndo(now, done);
      apply(out.draft);
      const open = questions.peek();
      let said = done;
      if (answering) {
        const about = answering.question.row ?? answering.question.step ?? 'guide';
        const next = open.find((question) => (question.row ?? question.step ?? 'guide') === about && question.row === answering.question.row);
        if (next && answering.question.row !== undefined) said = `${said} ${next.message}`;
        // (A row has one question at a time: its last answer stands for it. A card may have several questions of its own, two torques
        // among them: each keeps its own line of what was said back.)
        const key = qKey(answering.question);
        const others = settled.peek().filter((each) => (answering.question.row !== undefined || each.question.row !== undefined ? each.about !== about : qKey(each.question) !== key));
        settled.value = [...others, { about, question: answering.question, pressed: answering.answer, ...(done !== out.say ? { said: done, ...(was !== undefined ? { was } : {}) } : {}) }];
      }
      if (pending && !open.some((question) => qKey(question) === pending?.key)) {
        keyPath.push({ code: pending.code, keys: keyCount - pending.from });
        pending = null;
      }
      return say(said);
    },
    /** Several changes that are one step for Undo (the two connectors of a cable). */
    actMany(actions: readonly (DraftAction | ((now: DraftFile) => DraftAction | null))[], label: string): string {
      const now = draft.peek();
      const file = model.peek();
      if (!now || !file) return '';
      let next = now;
      for (const each of actions) {
        // (An action may need what the one before it made: the key of a row that was just added.)
        const action = typeof each === 'function' ? each(next) : each;
        if (action) next = reduceDraft(next, action, file).draft;
      }
      if (next === now) return say(words.say.nothing());
      pushUndo(now, label);
      apply(next);
      if (pending && !questions.peek().some((question) => qKey(question) === pending?.key)) {
        keyPath.push({ code: pending.code, keys: keyCount - pending.from });
        pending = null;
      }
      return say(label);
    },
    undo(): boolean {
      const last = undoStack.pop();
      if (!last) {
        say('Nothing to undo.');
        return false;
      }
      undoLabel.value = undoStack[undoStack.length - 1]?.label ?? null;
      settled.value = [];
      apply(last.draft);
      if (last.card !== card.peek() && last.card <= last.draft.steps.length + 1) arrive(last.card, false);
      say(`Undone: ${last.label}`);
      return true;
    },

    openSub(next: Sub) {
      sub.value = next;
    },
    closeSub() {
      const was = sub.peek();
      sub.value = { kind: 'none' };
      return was.kind === 'none' ? null : was.back;
    },

    /**
     * "Show in the picture" for a row, and Previous part / Next part. Counted by the row's pieces:
     * "8 x GPU module" has 8 to step through. A row with no part yet shows the part it is asked about.
     *
     * "Show in the picture" brings the whole row into view, with its first piece as the one on show.
     * Previous part and Next part (`one`) put another piece on show and leave the camera where the
     * row is held while that piece is in sight from there. Either way the piece on show has the
     * heavier mark with its number, and the page says where it is, aloud and in the line under the card.
     */
    showRow(rowKey: string, at = 0, one = false): string {
      const marks = rowMarks(rowKey);
      const count = marks.pieces.length;
      if (count === 0) {
        shown.value = null;
        return say(words.showNothing());
      }
      const index = ((at % count) + count) % count;
      // (The row that was acted on is the row the picture is about, wherever the keyboard is: a press by voice or by a switch moves no keyboard.)
      batch(() => {
        keyRow.value = rowKey;
        shown.value = { row: rowKey, at: index };
      });
      picture.mark(marks.ids, optionsOf(marks, index));
      const piece = marks.pieces[index] ?? [];
      // "Show in the picture" brings the whole row into view from the side that shows the most of it. Previous part and
      // Next part keep that side and distance while the piece on show is in sight from there, so that the pieces of a
      // row can be told apart from one place; the camera only moves for a piece that is hidden from it.
      if (!picture.whole) picture.one(piece[0] ?? '');
      else if (one && count > 1) picture.frame(marks.ids, marks.pieces, index);
      else picture.frame(marks.ids, marks.pieces);
      const row = viewNow()?.rows.get(rowKey);
      const heads = marks.pieces.map((each) => each[0] ?? '');
      // (Where the pieces stand across the picture is as the engine last said: the camera may still move after "Show in the picture".)
      return say(words.showing(marks.asked ? marks.what : (row?.name ?? ''), index + 1, count, marks.asked, count > 1 && !marks.asked ? placeOnShow(heads, index, picture.across()) : null));
    },

    // ---- preview ----
    previewAnswer: (): GuideAnswer | null => previewValue,
    /** Shows the draft in the real player, at the step on the card (or the one named). False when the draft cannot be shown yet. */
    async preview(stepId?: string): Promise<boolean> {
      const now = draft.peek();
      const file = model.peek();
      if (!now || !file || screen.peek() !== 'review') return false;
      const built = buildGuide(now, file.parts, 'preview');
      const fails = readGuide(built.guide, file.parts).problems.filter((problem) => problem.level === 'fail');
      if (built.guide.steps.length === 0 || fails.length > 0) {
        const sentences = built.guide.steps.length === 0 ? ['No step can be shown yet: every step still has rows that need you.'] : fails.map((problem) => namedProblem(problem, now));
        previewProblems.value = sentences;
        say(`The preview cannot open yet. ${sentences[0] ?? ''}`);
        return false;
      }
      previewProblems.value = [];
      const wanted = stepId ?? now.steps[card.peek() - 1]?.id;
      const at = Math.max(0, built.guide.steps.findIndex((step) => step.id === wanted));
      previewFrom = card.peek();
      previewValue = { state: 'ok', value: built.guide, draft: { id: now.id, leftOut: built.leftOut.rows } };
      picture.clear();
      batch(() => {
        sub.value = { kind: 'none' };
        screen.value = 'preview';
      });
      remember();
      await session.reload();
      if (screen.peek() !== 'preview') return false;
      player.start(at);
      previewStarted = true;
      say(`Preview of the draft. Only in this browser. Not published.${built.leftOut.rows > 0 ? ` ${built.leftOut.rows} ${built.leftOut.rows === 1 ? 'row is' : 'rows are'} not in it yet.` : ''}`);
      return true;
    },
    endPreview,
    previewLeftOut: (): number => (previewValue?.state === 'ok' ? (previewValue.draft?.leftOut ?? 0) : 0),

    // ---- files ----
    /** "Save the finished guide". Does nothing until nothing is open. */
    saveGuide(keepWording: boolean): boolean {
      const now = draft.peek();
      const file = model.peek();
      if (!now || !file || !readiness.peek().ready) {
        say('The guide is not ready to save yet.');
        return false;
      }
      const day = today();
      const { guide } = buildGuide(stamped(now), file.parts, 'final', { keepWording, today: day });
      const name = fileNameFor('guide', file.parts.id, day);
      const done = offer(name, guideText(guide), 'application/json');
      say(done ? `Saved ${name} to your computer. Nothing has been published.` : 'The browser would not save the file.');
      return done;
    },
    saveDraft(): boolean {
      const now = draft.peek();
      const file = model.peek();
      if (!now || !file) return false;
      const name = fileNameFor('draft', file.parts.id, nowIso());
      const done = offer(name, draftText(stamped(now)), 'application/json');
      say(done ? `Saved ${name} to your computer.` : 'The browser would not save the file.');
      return done;
    },
    /** "Load the newer version" after another tab changed this draft. */
    async loadNewer(): Promise<void> {
      const now = draft.peek();
      const file = model.peek();
      if (!now || !file) return;
      const value = await shelf.read(now.id);
      const got = value === null ? null : readDraftFile(value, file.parts);
      if (got?.ok) openDraft(got.draft, card.peek());
    },
    /** "Keep mine as a copy": this page's draft becomes a draft of its own. */
    keepCopy() {
      const now = draft.peek();
      if (!now) return;
      loadedRev = null;
      rev = 0;
      draft.value = { ...now, id: newId(), name: `${now.name} (copy)` };
      savedLine.value = { state: 'none' };
      void keep().then(refreshDrafts);
      say('Your version is kept as a copy.');
    },
    /** The page is being hidden or closed: write at once. */
    pageHide() {
      void flush();
    },
    keptIn: (): 'browser' | 'memory' => kept,
    /** Today's date, as file names carry it. */
    today,

    // ---- for the test hook ----
    hook: {
      state: () => ({ card: card.peek(), cards: cards.peek(), rows: draft.peek()?.rows.length ?? 0, open: questions.peek().length, ready: readiness.peek().ready, kept, rev }),
      worth: () => {
        const now = draft.peek();
        const file = model.peek();
        return now && file ? worthChecking(now, file.parts, file.kinds).map(({ code, message }) => ({ code, message })) : [];
      },
      rows: () => {
        const view = viewNow();
        if (!view) return [];
        return view.draft.rows.map((row) => {
          const at = view.stepOf.get(row.key);
          const step = at === undefined ? null : at < 0 ? 'fitted' : (view.draft.steps[at]?.id ?? null);
          const use = row.use?.as === 'parts' ? row.use : null;
          return { key: row.key, step, text: `${countOf(row)} x ${row.name}${row.pn ? ` · ${row.pn}` : ''}`, band: certaintyWords(row), how: use?.how ?? null, score: use?.score ?? null, parts: view.partsOf(row).length, pieces: use?.pieces.length ?? 0, numbered: row.numbered, done: row.by !== null };
        });
      },
      built: (mode: 'final' | 'preview'): unknown => {
        const now = draft.peek();
        const file = model.peek();
        return now && file ? buildGuide(stamped(now), file.parts, mode, { today: today() }).guide : null;
      },
      draft: (): DraftFile | null => {
        const now = draft.peek();
        return now ? stamped(now) : null;
      },
      /** What the picture marks now: how many pieces (what the sentence counts), the row the keyboard is on, and the numbers the rings carry. */
      marks: () => ({ pieces: picture.pieces(), row: keyRow.peek(), numbers: [...picture.numbers.peek()].map(([id, number]) => ({ id, number })), behind: picture.behind(), shown: picture.shown.peek(), faint: picture.faint() }),
      saved: () => savedFiles.map((each) => ({ ...each })),
      said: () => [...log],
      keyPath: () => keyPath.map((each) => ({ ...each })),
      settled: (): Promise<void> => idle.then(() => (writing || waiting ? flush() : undefined)),
      setNow(iso: string | null) {
        nowFixed = iso;
      },
      /** Removes this browser's drafts of the open model (tests only). */
      async clear(): Promise<void> {
        const file = model.peek();
        if (!file) return;
        await idle;
        for (const each of await shelf.list(file.parts.id)) await shelf.remove(each.id);
        await refreshDrafts();
      },
    },
    dispose() {
      stopWatching();
      stopMarking();
    },
  };

  /** Offers a file for saving, and notes it (the test hook reads the list). */
  function offer(name: string, data: string | Uint8Array, type: string): boolean {
    const text = typeof data === 'string' ? data : '';
    // (A file that is not text is kept as base64 too, so that a check can open it again as a file.)
    let base64: string | undefined;
    if (typeof data !== 'string') {
      let binary = '';
      for (let i = 0; i < data.length; i += 0x8000) binary += String.fromCharCode(...data.subarray(i, i + 0x8000));
      base64 = btoa(binary);
    }
    savedFiles.push({ name, bytes: typeof data === 'string' ? new TextEncoder().encode(data).length : data.length, text, ...(base64 !== undefined ? { base64 } : {}) });
    return save(name, data, type);
  }
}

