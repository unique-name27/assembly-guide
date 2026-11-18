// Checks the guide checker: the made-up guide and the published stand-in guide have no problem at
// all, and every kind of mistake is said in its own plain sentence.
import { describe, expect, it } from 'vitest';
import type { Direction } from '../schema/guide';
import { arrivalDirection, directionVector } from './approach';
import { builtForOther, checkGuide, guideResult, rebindDamaged, rebindMarks, rebindOpen } from './check';
import { indexParts } from './resolve';
import { standin } from './testfiles';
import { FAULT_NAMES, kitGuide, kitParts, withFault } from './testkit';

/** The sentences a fault must give under its own code, exactly. */
const SENTENCES: Record<string, { code: string; level: 'warn' | 'fail'; messages: string[] }> = {
  GUIDE_SHAPE: { code: 'GUIDE_SHAPE', level: 'fail', messages: ['The guide file is not a list of steps this viewer can read: "steps" is missing.'] },
  GUIDE_VERSION: { code: 'GUIDE_VERSION', level: 'fail', messages: ['These instructions are written in format version 2, and this viewer reads version 1.'] },
  GUIDE_WRONG_MODEL: { code: 'GUIDE_WRONG_MODEL', level: 'fail', messages: ['These instructions are for "rack-9", but this model is "kit".'] },
  FIELD_UNKNOWN: {
    code: 'FIELD_UNKNOWN',
    level: 'fail',
    messages: ['Step 2 ("fit-chip") has a field this viewer does not know: "torqe". Check the spelling, or start the name with an underscore to keep it as a note.'],
  },
  FIELD_TYPE: { code: 'FIELD_TYPE', level: 'fail', messages: ['Step 2 ("fit-chip"): "checks" must be a list of sentences.'] },
  STEP_ID_BAD: { code: 'STEP_ID_BAD', level: 'fail', messages: ['Step 5 is called "7". A step name needs a letter in it, so it cannot be mistaken for a step number.'] },
  STEP_ID_REPEATED: { code: 'STEP_ID_REPEATED', level: 'fail', messages: ['Step 5 has the same name as step 2: "fit-chip". Every step needs its own name.'] },
  KEY_UNKNOWN: { code: 'KEY_UNKNOWN', level: 'fail', messages: ['Step 2 ("fit-chip") uses "chpi", which is not in the list of names.'] },
  KEY_UNKNOWN_CALLOUT: { code: 'KEY_UNKNOWN', level: 'fail', messages: ['Step 2 ("fit-chip") uses "pnis", which is not in the list of warnings, cautions and notes.'] },
  KEY_UNKNOWN_TOOL: { code: 'KEY_UNKNOWN', level: 'fail', messages: ['Step 1 ("fit-board") uses "drievr", which is not in the list of tools.'] },
  BINDING_ID_UNKNOWN: {
    code: 'BINDING_ID_UNKNOWN',
    level: 'fail',
    messages: ['"lid" names a part that is not in this model: kit#0/lidd#0. The model may have been converted again since the instructions were written.'],
  },
  BINDING_SHAPE: { code: 'BINDING_SHAPE', level: 'fail', messages: ['"paste" must have either pieces or noShape, not both and not neither.'] },
  PART_TWICE: { code: 'PART_TWICE', level: 'fail', messages: ['The part kit#0/chip#0 is named by both "chip" and "chips". A part can belong to one name only.'] },
  FITTED_TWICE: { code: 'FITTED_TWICE', level: 'fail', messages: ['"chip" is fitted in step 2 and again in step 6.'] },
  FITTED_TWICE_BASE: { code: 'FITTED_TWICE', level: 'fail', messages: ['"chip" is listed as fitted from the start and is fitted again in step 2.'] },
  QTY_MISMATCH: { code: 'QTY_MISMATCH', level: 'fail', messages: ['Step 1 ("fit-board") says 4 of "board-screws", but 3 are bound.'] },
  STEP_NOTHING_TO_SHOW: { code: 'STEP_NOTHING_TO_SHOW', level: 'fail', messages: ['Step 3 ("paste") fits nothing with a shape and has no "at", so the picture would not know where to look.'] },
  AT_NOT_FITTED: { code: 'AT_NOT_FITTED', level: 'fail', messages: ['Step 3 ("paste") points at "lid", which is only fitted in step 6.'] },
  CABLE_ENDS: { code: 'CABLE_ENDS', level: 'fail', messages: ['Step 4 ("cables") fits a cable without naming its two connectors.'] },
  CABLE_END_NOT_FITTED: { code: 'CABLE_END_NOT_FITTED', level: 'fail', messages: ['Step 4 ("cables") plugs a cable into "lid", which is only fitted in step 6.'] },
  CABLE_NOT_ONE: { code: 'CABLE_NOT_ONE', level: 'fail', messages: ['Step 4 ("cables"): "data-cable" holds 2 pieces. A cable item is one cable.'] },
  MOVE_ON_CABLE: { code: 'MOVE_ON_CABLE', level: 'fail', messages: ['Step 4 ("cables") gives a cable a direction to arrive from. Cables are drawn along their route, never moved.'] },
  CALLOUT_EMPTY: { code: 'CALLOUT_EMPTY', level: 'fail', messages: ['The warning "static" has no text.'] },
  PARTS_UNNAMED: {
    code: 'PARTS_UNNAMED',
    level: 'warn',
    messages: ['2 parts of the model are not named by the instructions. They are shown as fitted from the start. Add "unlisted": "fitted" to say that is intended.'],
  },
  NEVER_FITTED: { code: 'NEVER_FITTED', level: 'warn', messages: ['"feet" is not fitted by any step and is not listed as fitted from the start. It is shown as fitted from the start.'] },
  NOT_USED: { code: 'NOT_USED', level: 'warn', messages: ['"spare-cable" is in the kit list, but no step uses it.'] },
  BUILT_FOR_OTHER: { code: 'BUILT_FOR_OTHER', level: 'fail', messages: [builtForOther('kit')] },
  PIECE_SPLITS_UNIT: { code: 'PIECE_SPLITS_UNIT', level: 'warn', messages: ['"board" uses part of a piece the model treats as ready built.'] },
  FASTENER_BEFORE_HOST: { code: 'FASTENER_BEFORE_HOST', level: 'warn', messages: ['Step 1 ("fit-board") fits "board-screws" before the part it holds down: "board" is only fitted later in the same step.'] },
  CABLE_NO_ROUTE: { code: 'CABLE_NO_ROUTE', level: 'warn', messages: ['Step 4 ("cables"): "loose-cable" has no shape in the model and no route. Both ends are marked, but no cable is drawn.'] },
  CABLE_END_ROUGH: { code: 'CABLE_END_ROUGH', level: 'warn', messages: ['Step 4 ("cables"): the end "top" has no position, so its mark is placed roughly on the part.'] },
  CABLE_END_FAR: { code: 'CABLE_END_FAR', level: 'warn', messages: ['Step 4 ("cables"): the first point of the route is 138 mm from "board", where it should plug in.'] },
  NUMBERED_NO_ORDER: { code: 'NUMBERED_NO_ORDER', level: 'warn', messages: ['Step 1 ("fit-board") numbers 3 of "board-screws" but does not say the order in words.'] },
  TORQUE_NO_TOOL: { code: 'TORQUE_NO_TOOL', level: 'warn', messages: ['Step 1 ("fit-board") gives a torque but names no tool.'] },
  PN_DIFFERS: { code: 'PN_DIFFERS', level: 'warn', messages: ['"chip" says part number CHIP-2; the CAD file says CHIP-1.'] },
  MOVE_NO_DIRECTION: { code: 'MOVE_NO_DIRECTION', level: 'warn', messages: ['Step 5 ("slide-in"): nothing says which way "psu" comes in, so it comes straight down.'] },
};

describe('checkGuide on a sound guide', () => {
  it('finds nothing to say about the made-up guide', () => {
    expect(checkGuide(kitGuide(), kitParts())).toEqual([]);
    expect(guideResult([])).toBe('pass');
  });

  it('allows notes: keys that start with an underscore, on any object', () => {
    const guide = kitGuide() as unknown as { [key: string]: unknown; steps: Record<string, unknown>[]; bindings: Record<string, unknown> };
    guide._source = 'typed by hand';
    (guide.steps[0] as Record<string, unknown>)._review = { sure: 0.9 };
    (guide.bindings.lid as Record<string, unknown>)._seen = 'abc123';
    guide.bindings._note = 'not a name';
    expect(checkGuide(guide, kitParts())).toEqual([]);
  });
});

describe('checkGuide: never a silently wrong picture after the CAD changed', () => {
  it('refuses a guide written for another conversion even when every id is still found, in one sentence that says what to run', () => {
    for (const builtFor of [{ sha256: 'an-older-conversion', parts: 14 }, { sha256: 'kit-sha', parts: 13 }]) {
      const guide = { ...kitGuide(), builtFor };
      const problems = checkGuide(guide, kitParts());
      expect(problems).toEqual([{ code: 'BUILT_FOR_OTHER', level: 'fail', message: builtForOther('kit') }]);
      expect(problems[0]?.message).toContain('npm run guide:rebind');
      expect(guideResult(problems)).toBe('fail');
    }
  });

  it('refuses a guide:rebind copy while it still marks anything for the author, and plays it once the note is gone', () => {
    const settled = { ...kitGuide(), _rebind: { was: { sha256: 'old', parts: 12 }, at: '2026-11-18', steps: [], bindings: [] } };
    expect(checkGuide(settled, kitParts())).toEqual([]);
    expect(rebindMarks(undefined)).toMatchObject({ count: 0, consistent: true });
    expect(rebindMarks(kitGuide())).toMatchObject({ count: 0, consistent: true, steps: [] });
  });
});

describe('checkGuide: the marks guide:rebind leaves, wherever they are', () => {
  type Loose = Record<string, unknown> & { steps: Record<string, unknown>[]; bindings: Record<string, Record<string, unknown>> };
  /** The kit guide as guide:rebind --write gives it with "board" and step "fit-board" marked (and "lid" renamed, which is not a mark). */
  const copy = (): Loose => {
    const guide = JSON.parse(JSON.stringify(kitGuide())) as Loose;
    guide._rebind = { was: { sha256: 'old', parts: 12 }, at: '2026-11-18', steps: ['fit-board'], bindings: ['board'] };
    (guide.bindings.board as Record<string, unknown>)._rebind = { needs: 'author', why: 'kit#0/board#0 (BOARD) moved 5.0 mm', reasons: [{ kind: 'moved', name: 'BOARD', mm: 5 }] };
    (guide.bindings.lid as Record<string, unknown>)._rebind = { renamed: { 'kit#0/lid#0': 'kit#0/lid#0' } };
    (guide.steps[0] as Record<string, unknown>)._rebind = { needs: 'author', why: 'BOARD moved' };
    return guide;
  };
  const OPEN = (n: number) => ({ code: 'REBIND_OPEN', level: 'fail', message: rebindOpen(n) });
  const DAMAGED = { code: 'REBIND_DAMAGED', level: 'fail', message: rebindDamaged() };

  it('a copy whose notes agree: refused while open, and its marks are read from the entries', () => {
    const guide = copy();
    expect(checkGuide(guide, kitParts())).toEqual([OPEN(2)]);
    const marks = rebindMarks(guide);
    expect(marks.consistent).toBe(true);
    expect([...marks.bindings.keys()]).toEqual(['board']);
    expect(marks.bindings.get('board')).toMatchObject({ needs: 'author', reasons: [{ kind: 'moved' }] });
    expect(marks.steps).toEqual(['fit-board']);
  });

  it('the top-level note deleted, the marks kept: still refused, and said to be damaged', () => {
    const guide = copy();
    delete guide._rebind;
    expect(checkGuide(guide, kitParts())).toEqual([OPEN(2), DAMAGED]);
  });

  it('the top-level "bindings" made a sentence: refused and damaged', () => {
    const guide = copy();
    (guide._rebind as Record<string, unknown>).bindings = 'board';
    expect(checkGuide(guide, kitParts())).toEqual([OPEN(2), DAMAGED]);
  });

  it('a binding marked that the top-level note does not list: refused and damaged, never ignored', () => {
    const guide = copy();
    (guide.bindings.chip as Record<string, unknown>)._rebind = { needs: 'author', why: 'x', reasons: [{ kind: 'reshaped', name: 'CHIP' }] };
    expect(checkGuide(guide, kitParts())).toEqual([OPEN(3), DAMAGED]);
  });

  it('only the step marks left: refused and damaged', () => {
    const guide = copy();
    delete guide._rebind;
    delete guide.bindings.board?._rebind;
    expect(checkGuide(guide, kitParts())).toEqual([OPEN(1), DAMAGED]);
  });

  it('a marked step that uses no marked binding, a mark that is not { needs: "author" }, or a top-level note that is not a note: damaged', () => {
    const lonely = copy();
    (lonely.steps[1] as Record<string, unknown>)._rebind = { needs: 'author', why: 'x' };
    (lonely._rebind as { steps: string[] }).steps.push('fit-chip');
    expect(checkGuide(lonely, kitParts())).toEqual([OPEN(3), DAMAGED]);
    const nobody = copy();
    (nobody.bindings.chip as Record<string, unknown>)._rebind = { needs: 'nobody' };
    expect(checkGuide(nobody, kitParts())).toEqual([OPEN(2), DAMAGED]);
    const sentence = { ...kitGuide(), _rebind: 'a note' };
    expect(checkGuide(sentence, kitParts())).toEqual([DAMAGED]);
  });
});

describe('checkGuide: every kind of mistake, in its own sentence', () => {
  it('has a sentence written down for every fault of the test kit', () => {
    expect(Object.keys(SENTENCES).sort()).toEqual([...FAULT_NAMES].sort());
  });

  for (const name of FAULT_NAMES) {
    it(name, () => {
      const want = SENTENCES[name];
      if (!want) throw new Error(`no sentence written down for ${name}`);
      const { guide, parts } = withFault(name);
      const problems = checkGuide(guide, parts);
      const mine = problems.filter((problem) => problem.code === want.code);
      expect(mine.map((problem) => problem.message)).toEqual(want.messages);
      expect(mine.every((problem) => problem.level === want.level)).toBe(true);
      // A failure anywhere fails the guide; warnings alone let it run.
      expect(guideResult(problems)).toBe(problems.some((problem) => problem.level === 'fail') ? 'fail' : 'warn');
      if (want.level === 'fail') expect(guideResult(problems)).toBe('fail');
    });
  }

  it('says every problem, not only the first', () => {
    const { guide, parts } = withFault('FIELD_UNKNOWN');
    const loose = guide as { steps: { checks?: unknown }[]; callouts: Record<string, { text: string }> };
    (loose.steps[1] as { checks?: unknown }).checks = 'one sentence';
    (loose.callouts.pins as { text: string }).text = '';
    expect(checkGuide(guide, parts).map((problem) => problem.code).sort()).toEqual(['CALLOUT_EMPTY', 'FIELD_TYPE', 'FIELD_UNKNOWN']);
  });

  it('names the step and the binding a problem is about', () => {
    const { guide, parts } = withFault('QTY_MISMATCH');
    const [problem] = checkGuide(guide, parts);
    expect(problem?.step).toBe('fit-board');
    expect(problem?.binding).toBe('board-screws');
  });

  it('says what is wrong with something that is not a guide at all', () => {
    const parts = kitParts();
    expect(checkGuide(null, parts).map((problem) => problem.message)).toEqual(['The guide file is not a list of steps this viewer can read: it is not a group of named fields.']);
    expect(checkGuide([], parts)[0]?.code).toBe('GUIDE_SHAPE');
    expect(checkGuide({ id: 'kit' }, parts).map((problem) => problem.message)).toEqual(['The guide file is not a list of steps this viewer can read: "v" (the format version) is missing.']);
    expect(checkGuide({ ...kitGuide(), steps: [] }, parts).map((problem) => problem.message)).toEqual(['The guide file is not a list of steps this viewer can read: "steps" is empty.']);
  });
});

describe('checkGuide: blanks, odd values and long lists', () => {
  type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const parts = kitParts();
  const messages = (change: (guide: Loose) => void): string[] => {
    const guide = kitGuide() as unknown as Loose;
    change(guide);
    return checkGuide(guide, parts).map((problem) => `${problem.level} ${problem.code}: ${problem.message}`);
  };

  it('fails a blank guide title, a blank name in the kit list and a blank tool name', () => {
    expect(messages((guide) => (guide.title = '  '))).toEqual(['fail FIELD_TYPE: The guide: "title" is empty. Give the guide a name.']);
    expect(messages((guide) => (guide.bindings.chip.name = ''))).toEqual(['fail FIELD_TYPE: The name "chip": "name" is empty. It is what the kit list and the steps call this piece.']);
    expect(messages((guide) => (guide.meta.tools.driver.name = ' '))).toEqual(['fail FIELD_TYPE: The tool "driver": "name" is empty.']);
  });

  it('says a version written as text is not a number, and a version left out is missing', () => {
    expect(messages((guide) => (guide.v = '1'))).toEqual(['fail GUIDE_SHAPE: The guide file is not a list of steps this viewer can read: "v" (the format version) must be the number 1, written without quotes.']);
    expect(messages((guide) => delete guide.v)).toEqual(['fail GUIDE_SHAPE: The guide file is not a list of steps this viewer can read: "v" (the format version) is missing.']);
  });

  it('never says "NaN": a name with both pieces and noShape, used as a cable, is said once in its own words', () => {
    const said = messages((guide) => (guide.bindings['data-cable'].noShape = { qty: 1 }));
    expect(said).toEqual(['fail BINDING_SHAPE: "data-cable" must have either pieces or noShape, not both and not neither.']);
    expect(said.join(' ')).not.toContain('NaN');
  });

  it('never says "NaN": a numbered name with both pieces and noShape and no order is said without a count', () => {
    const said = messages((guide) => {
      guide.bindings['board-screws'].noShape = { qty: 3 };
      delete guide.steps[0].items[1].order;
    });
    expect(said).toContain('fail BINDING_SHAPE: "board-screws" must have either pieces or noShape, not both and not neither.');
    expect(said).toContain('warn NUMBERED_NO_ORDER: Step 1 ("fit-board") numbers "board-screws" but does not say the order in words.');
    expect(said.join(' ')).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('never says a count it does not know: pieces written as text, noShape written as text, a qty that is not a number', () => {
    // The step says 9 screws. How many the name holds cannot be told, so the step is not held to a number
    // (the wrong kind of field is said in its own sentence).
    const harms: [string, (guide: Loose) => void, string][] = [
      ['pieces written as text', (guide) => ((guide.bindings as Loose)['board-screws'] = { name: 'Screw', pieces: 'all nine' }), 'board-screws'],
      ['pieces written as a number', (guide) => ((guide.bindings as Loose)['board-screws'] = { name: 'Screw', pieces: 9 }), 'board-screws'],
      ['noShape written as text', (guide) => ((guide.bindings as Loose).paste = { name: 'Paste', noShape: 'one tube' }), 'paste'],
      ['noShape with a qty that is not a number', (guide) => ((guide.bindings as Loose).paste = { name: 'Paste', noShape: { qty: 'one' } }), 'paste'],
      ['a name that is not a group of fields', (guide) => ((guide.bindings as Loose).paste = 'Paste'), 'paste'],
    ];
    for (const [what, harm, key] of harms) {
      const guide = kitGuide() as unknown as Loose;
      harm(guide);
      for (const step of guide.steps as Loose[]) for (const item of step.items as Loose[]) if (item.use === key) item.qty = 9;
      const problems = checkGuide(guide, parts);
      expect(problems.length, what).toBeGreaterThan(0);
      expect(problems.filter((problem) => problem.code === 'QTY_MISMATCH').map((problem) => problem.message), what).toEqual([]);
      for (const problem of problems) expect(problem.message, what).not.toMatch(/\b0 are bound|says 0\b|holds 0 pieces|NaN|undefined|Infinity/);
    }
    // A count that IS known is still held against the step: an empty list holds none, and a name with no shape says its own number.
    const none = messages((guide) => {
      guide.bindings['board-screws'].pieces = [];
      guide.steps[0].items[1].qty = 9;
    });
    expect(none).toContain('fail QTY_MISMATCH: Step 1 ("fit-board") says 9 of "board-screws", but 0 are bound.');
    const two = messages((guide) => (guide.steps[2].items[0].qty = 2));
    expect(two).toContain('fail QTY_MISMATCH: Step 3 ("paste") says 2 of "paste", but the list of names says 1.');
  });

  it('never says "NaN", "undefined" or "Infinity", whichever name of the kit or of the stand-in loses its count', () => {
    // Every way a name's count becomes unknown, on every name in turn, with every item numbered and no order said,
    // and every shaped name used as a cable as well: all the sentences that carry a count are reached.
    const damage: ((binding: Loose) => void)[] = [
      (binding) => (binding.pieces ? (binding.noShape = { qty: 2 }) : (binding.pieces = [])),
      (binding) => (binding.pieces ? (binding.pieces = 'all of them') : (binding.noShape = 3)),
      (binding) => (binding.pieces ? (binding.pieces = []) : (binding.noShape = { qty: 'two' })),
      (binding) => {
        delete binding.pieces;
        delete binding.noShape;
      },
    ];
    const real = standin();
    const sets: { make: () => Loose; parts: typeof parts }[] = [
      { make: () => kitGuide() as unknown as Loose, parts },
      { make: () => JSON.parse(JSON.stringify(real.guide)) as Loose, parts: real.parts },
    ];
    let sentences = 0;
    for (const set of sets) {
      for (const key of Object.keys(set.make().bindings as Loose)) {
        for (const [way, harm] of damage.entries()) {
          for (const asCable of [false, true]) {
            const guide = set.make();
            harm(guide.bindings[key] as Loose);
            for (const step of guide.steps as Loose[]) {
              for (const item of step.items as Loose[]) {
                item.numbered = true;
                delete item.order;
                item.qty = 7;
                if (asCable && item.use === key && !item.cable) item.cable = { from: { on: key, label: 'A' }, to: { on: key, label: 'B' } };
              }
            }
            // (An empty list of pieces is a count that is known, none: only then may a sentence say 0.)
            const emptied = Array.isArray((guide.bindings[key] as Loose).pieces) && ((guide.bindings[key] as Loose).pieces as unknown[]).length === 0;
            for (const problem of checkGuide(guide, set.parts)) {
              sentences += 1;
              expect(problem.message, `${key}, damage ${way}`).not.toMatch(/NaN|undefined|Infinity/);
              if (!emptied && problem.binding === key) expect(problem.message, `${key}, damage ${way}`).not.toMatch(/\b0 are bound|says 0\b|holds 0 pieces/);
            }
          }
        }
      }
    }
    expect(sentences).toBeGreaterThan(500);
  });

  it('says the missing ids of a name in one line, however many there are', () => {
    const said = messages((guide) => (guide.bindings['board-screws'].pieces = ['kit#0/screw-7#0', 'kit#0/screw-8#0', ['kit#0/screw-9#0', 'kit#0/screw-7#0']]));
    expect(said).toEqual([
      'fail BINDING_ID_UNKNOWN: "board-screws" names 3 parts that are not in this model: kit#0/screw-7#0, kit#0/screw-8#0, kit#0/screw-9#0. The model may have been converted again since the instructions were written.',
    ]);
    // Every id of every name gone (the guide put beside another model under the same id): one line per name.
    const allGone = kitGuide() as unknown as Loose;
    const shaped = Object.values(allGone.bindings as Loose).filter((binding: Loose) => binding.pieces);
    for (const binding of shaped) binding.pieces = binding.pieces.map((piece: string | string[]) => (typeof piece === 'string' ? `${piece}-gone` : piece.map((id) => `${id}-gone`)));
    const unknown = checkGuide(allGone, parts).filter((problem) => problem.code === 'BINDING_ID_UNKNOWN');
    expect(unknown).toHaveLength(shaped.length);
    expect((unknown[0]?.data as { ids: string[] }).ids.length).toBeGreaterThanOrEqual(1);
  });

  it('does not take a field called toString or constructor for one it knows', () => {
    // As a file would bring them: read from JSON text, where any name is a field of its own.
    const withField = (target: Loose, json: string): void => void Object.assign(target, JSON.parse(json) as object);
    expect(messages((guide) => withField(guide, '{"toString": "x"}'))).toEqual(['fail FIELD_UNKNOWN: The guide has a field this viewer does not know: "toString". Check the spelling, or start the name with an underscore to keep it as a note.']);
    expect(messages((guide) => withField(guide.steps[1], '{"constructor": 1}'))).toEqual([
      'fail FIELD_UNKNOWN: Step 2 ("fit-chip") has a field this viewer does not know: "constructor". Check the spelling, or start the name with an underscore to keep it as a note.',
    ]);
    expect(messages((guide) => withField(guide.bindings.chip, '{"hasOwnProperty": true}'))).toEqual([
      'fail FIELD_UNKNOWN: The name "chip" has a field this viewer does not know: "hasOwnProperty". Check the spelling, or start the name with an underscore to keep it as a note.',
    ]);
  });

  it('fails a time of no minutes or less, and a team of nobody', () => {
    expect(messages((guide) => (guide.meta.minutes = -5))).toEqual(['fail FIELD_TYPE: The "meta" part of the guide: "minutes" must be more than 0.']);
    expect(messages((guide) => (guide.meta.minutes = 0))).toEqual(['fail FIELD_TYPE: The "meta" part of the guide: "minutes" must be more than 0.']);
    expect(messages((guide) => (guide.meta.people = 0))).toEqual(['fail FIELD_TYPE: The "meta" part of the guide: "people" must be a whole number, 1 or more.']);
    expect(messages((guide) => (guide.meta.people = 1.5))).toEqual(['fail FIELD_TYPE: The "meta" part of the guide: "people" must be a whole number, 1 or more.']);
    expect(messages((guide) => (guide.meta.people = 2))).toEqual([]);
  });

  it('says a screw fitted before its part in plain words, in the same step, a later step and from the start', () => {
    // The screws in step 1, the board they hold in step 2.
    const later = messages((guide) => {
      guide.steps[0].items = [{ use: 'board-screws', qty: 3 }];
      delete guide.steps[0].torque;
      guide.steps[1].items.push({ use: 'board', qty: 1 });
    });
    expect(later.filter((line) => line.includes('FASTENER_BEFORE_HOST'))).toEqual(['warn FASTENER_BEFORE_HOST: Step 1 ("fit-board") fits "board-screws" before the part it holds down: "board" is only fitted in step 2.']);
    const fromStart = messages((guide) => {
      guide.base.push('board-screws');
      guide.steps[0].items = [{ use: 'board', qty: 1 }];
      delete guide.steps[0].torque;
    });
    expect(fromStart.filter((line) => line.includes('FASTENER_BEFORE_HOST'))).toEqual(['warn FASTENER_BEFORE_HOST: "board-screws" is listed as fitted from the start, before the part it holds down: "board" is only fitted in step 1.']);
  });
});

describe('the stand-in guide, as published', () => {
  const { guide, parts } = standin();

  it('has no problem at all against the real parts list', () => {
    expect(checkGuide(guide, parts)).toEqual([]);
  });

  it('shows every kind of step milestone 3 must show', () => {
    const { partOfId, partsOfGroup } = indexParts(parts);
    const items = guide.steps.flatMap((step) => step.items.map((item) => ({ step, item, binding: guide.bindings[item.use] })));
    const shaped = (binding: unknown): binding is { pieces: (string | string[])[] } => typeof binding === 'object' && binding !== null && 'pieces' in binding;
    // 14 steps: the designed twelve, plus the drives from the front and the power supplies from the rear.
    expect(guide.steps).toHaveLength(14);
    // A numbered item, with its order in words.
    expect(items.filter(({ item }) => item.numbered && item.order).length).toBeGreaterThanOrEqual(1);
    // A step where nothing has a shape, which says where to look.
    expect(guide.steps.filter((step) => step.items.every((item) => !shaped(guide.bindings[item.use]) && !item.cable) && (step.at ?? []).length > 0).length).toBeGreaterThanOrEqual(1);
    // A ready-built piece: a group id, or several parts in one piece.
    expect(items.filter(({ binding }) => shaped(binding) && binding.pieces.some((piece) => Array.isArray(piece) || partsOfGroup.has(piece))).length).toBeGreaterThanOrEqual(1);
    // A cable with a shape, and a cable drawn from its route alone; every cable names both connectors.
    const cables = items.filter(({ item }) => item.cable);
    expect(cables.filter(({ binding }) => shaped(binding)).length).toBeGreaterThanOrEqual(1);
    expect(cables.filter(({ binding, item }) => !shaped(binding) && (item.cable?.route ?? []).length >= 2).length).toBeGreaterThanOrEqual(1);
    expect(cables.every(({ item }) => !!item.cable?.from.label.trim() && !!item.cable?.to.label.trim())).toBe(true);
    // A warning that holds its step until it is confirmed.
    expect(guide.steps.filter((step) => (step.before ?? []).some((key) => guide.callouts[key]?.level === 'warning')).length).toBeGreaterThanOrEqual(1);
    // A tool with a torque.
    expect(guide.steps.filter((step) => (step.tools ?? []).length > 0 && (step.torque ?? []).length > 0).length).toBeGreaterThanOrEqual(1);
    // Side entry on real data: something slides in from the front and something from the rear.
    const ways = items
      .filter(({ item, binding }) => !item.cable && shaped(binding))
      .map(({ item, binding }) => {
        const first = (binding as { pieces: (string | string[])[] }).pieces[0];
        const ids = typeof first === 'string' ? [first] : (first ?? []);
        const piece = ids.flatMap((id) => (partOfId.has(id) ? [partOfId.get(id) ?? -1] : (partsOfGroup.get(id) ?? [])));
        return arrivalDirection(piece, item.move, parts).dir;
      });
    const comesFrom = (side: Direction) => ways.some((dir) => dir.every((value, axis) => Math.abs(value - (directionVector(side, parts)[axis] ?? 0)) < 1e-9));
    expect(comesFrom('above')).toBe(true);
    expect(comesFrom('front')).toBe(true);
    expect(comesFrom('rear')).toBe(true);
  });

  it('keeps the physical order honest: no cable before both of the parts it plugs into', () => {
    const fittedAt = new Map<string, number>(guide.base.map((key) => [key, -1]));
    guide.steps.forEach((step, index) => step.items.forEach((item) => fittedAt.has(item.use) || fittedAt.set(item.use, index)));
    for (const [index, step] of guide.steps.entries()) {
      for (const item of step.items) {
        if (!item.cable) continue;
        expect(fittedAt.get(item.cable.from.on) ?? 99).toBeLessThanOrEqual(index);
        expect(fittedAt.get(item.cable.to.on) ?? 99).toBeLessThanOrEqual(index);
      }
    }
  });
});
