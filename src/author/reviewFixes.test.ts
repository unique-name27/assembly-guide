/**
 * One test for each fault the independent review of the reading and matching layer found and
 * that was real: what was guessed is now asked, and what was damaged is now refused.
 */
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Said } from '../ingest/intake';
import { kindIndex } from '../ingest/kinds';
import { matchLine } from '../ingest/match';
import { readInstructions } from '../ingest/read';
import { parseTorque } from '../ingest/values';
import { crc32, zipIsWhole } from '../ingest/zipCheck';
import { buildGuide } from './build';
import { draftText, guideText, readDraftFile } from './draftFile';
import { carryDecisions, draftFromGuide } from './fromGuide';
import { reviewOpen } from './publishGuard';
import { isReady, openQuestions } from './questions';
import { reduceDraft } from './reduce';
import { bytesOf, fixturesDir, handwritten, readers, SEED, sheetDraft, standinModel, typed } from './testkit';

const { parts, kinds } = standinModel();
const HEADINGS = ['Step', 'Instruction', 'Part number', 'Part name', 'Quantity', 'Not in the 3D model'];
const said = <T>(value: T): Said<T> => ({ value, at: { place: 'row 2', text: String(value) }, rule: 'test' });
const free = (kind: { pieces: readonly unknown[] }): number => kind.pieces.length;

describe('the "Not in the 3D model" cell', () => {
  it('a cell that is neither yes nor no leaves the row alone and asks about it', () => {
    for (const cell of ['N/A', 'No.', 'in model']) {
      const draft = sheetDraft([[1, 'Fit both heatsinks', 'SNK-P0088AP4', 'Heatsink', 2, cell]], HEADINGS);
      const row = draft.rows[0];
      expect(row?.use?.as, cell).toBe('parts');
      const open = openQuestions(draft, parts, kinds).filter((question) => question.row === typed(1));
      expect(open.map((question) => question.code), cell).toEqual(['NOTE_CHECK']);
      expect(open[0]?.message).toBe(`Row 2, Not in the 3D model says "${cell}". That is not yes or no, so it was not used.`);
      expect(row?.by).toBeNull();
    }
  });

  it('yes, and a word for what one comes in, still say it has no shape', () => {
    const draft = sheetDraft(
      [
        [1, 'Put on the paste', '', 'Thermal paste', 1, 'syringe'],
        [1, '', '', 'Cable ties', 2, 'Bags'],
        [1, '', '', 'Label', 3, 'yes'],
      ],
      HEADINGS,
    );
    expect(draft.rows.map((row) => row.use)).toEqual([
      { as: 'noShape', qty: 1, unit: 'syringe' },
      { as: 'noShape', qty: 2, unit: 'bag' },
      { as: 'noShape', qty: 3 },
    ]);
  });
});

describe('something with no shape and no number that can be read', () => {
  it('is asked how many, and is never settled as 1 by the tool', () => {
    const draft = sheetDraft(
      [
        [1, 'Tidy the cables', '', 'Cable ties', '1,000', 'yes'],
        [1, '', '', 'Grease', '5 ml', 'yes'],
        [1, '', '', 'Thread lock', 'as required', 'yes'],
        [1, '', '', 'Label', '', 'yes'],
      ],
      HEADINGS,
    );
    const open = openQuestions(draft, parts, kinds);
    for (const n of [1, 2, 3, 4]) {
      const mine = open.filter((question) => question.row === typed(n));
      expect(mine.map((question) => question.code), `row ${n}`).toEqual(['ROW_VALUE']);
      expect(draft.rows[n - 1]?.by, `row ${n}`).toBeNull();
    }
    expect(open.find((question) => question.row === typed(1))?.message).toContain('1,000');
    expect(open.find((question) => question.row === typed(4))?.message).toBe('Your file gives no quantity for this row. Type how many there are.');
    expect(isReady(draft, parts, kinds).ready).toBe(false);
    // The author types the number: the row is then done by the author, with that number.
    const after = reduceDraft(draft, { type: 'set-qty', row: typed(4), qty: 3 }, { parts, kinds }).draft;
    const label = after.rows[3];
    expect(label?.use).toEqual({ as: 'noShape', qty: 3 });
    expect(label?.by).toBe('author');
    expect(openQuestions(after, parts, kinds).some((question) => question.row === typed(4))).toBe(false);
  });
});

describe('the "Name in the CAD file" cell', () => {
  it('a single letter is not the mainboard', () => {
    for (const cell of ['Y', 'y']) {
      const match = matchLine({ name: said('Lid'), cadName: said(cell) }, kinds, [], free);
      expect(match.candidates.some((candidate) => candidate.how === 'cad-name'), cell).toBe(false);
      expect(match.band === 'sure' && match.candidates[0]?.how === 'cad-name').toBe(false);
    }
  });

  it('the whole CAD name, and the name without its number, still match', () => {
    const index = kindIndex(kinds);
    const mainboard = matchLine({ name: said('Lid'), cadName: said('MAINBOARD-ASSY') }, kinds, [], free);
    expect(mainboard).toMatchObject({ band: 'sure', candidates: [{ how: 'cad-name' }] });
    expect(index.byId.get(mainboard.candidates[0]?.kind ?? '')?.pn).toBe('MBD-X13DEG-QT');
    const screws = matchLine({ name: said('Fixings'), cadName: said('SCREW-M3X4') }, kinds, [], free);
    expect(screws).toMatchObject({ band: 'sure', candidates: [{ how: 'cad-name' }] });
    expect(index.byId.get(screws.candidates[0]?.kind ?? '')?.pn).toBe('MS-0304-ZN');
  });

  it('a part number on the same row that finds another part is asked about', () => {
    const index = kindIndex(kinds);
    const match = matchLine({ pn: said('MS-0304-ZN'), name: said('Screws'), cadName: said('FAN-CAGE') }, kinds, [], free);
    expect(match.band).toBe('check');
    expect(match.tie).toBe(true);
    expect(match.candidates.map((candidate) => index.byId.get(candidate.kind)?.cad)).toEqual(['FAN-CAGE', 'MS-0304-ZN_SCREW-M3X4']);
  });

  it('a remembered name is not used for a row whose own number is not in the model', () => {
    const alias = { said: 'air cover', from: 'name' as const, to: { cad: 'AIR-SHROUD' } };
    expect(matchLine({ name: said('Air cover') }, kinds, [alias], free)).toMatchObject({ band: 'sure', candidates: [{ how: 'alias' }] });
    const withNumber = matchLine({ pn: said('ZZ-999999'), name: said('Air cover') }, kinds, [alias], free);
    expect(withNumber.band).not.toBe('sure');
  });
});

describe('torques that are never guessed', () => {
  it('two values joined by a word or a mark are a range', () => {
    for (const text of ['between 0.5 and 0.7 Nm', '0.5 / 0.7 Nm', '0.5 ~ 0.7 Nm', 'min 0.5 max 0.7 Nm', '0.5 or 0.7 Nm', '0.5 Nm or 0.7 Nm']) {
      const got = parseTorque(text);
      expect(got.map((each) => (each.ok ? 'read' : each.code)), text).toEqual(['TORQUE_RANGE']);
    }
  });

  it('a tolerance in per cent keeps its sign', () => {
    expect(parseTorque('6 Nm ± 10%')).toMatchObject([{ ok: true, value: { value: 6, unit: 'Nm', note: '± 10%' } }]);
    expect(parseTorque('0.6 ± 0.05 Nm')).toMatchObject([{ ok: true, value: { value: 0.6, unit: 'Nm', note: '± 0.05' } }]);
  });

  it('a weight, nanometres and the tail of another number are not torques', () => {
    expect(parseTorque('The chassis weighs 60 lbs in total, so lift it with two people.')).toEqual([]);
    expect(parseTorque('850 nm')).toEqual([]);
    // No torque is read out of "6e-1 Nm"; a torque unit stands there, so it is asked about and never passed over in silence.
    expect(parseTorque('6e-1 Nm')).toEqual([{ ok: false, code: 'TORQUE_UNREADABLE', seen: '6e-1 Nm' }]);
  });

  it('what was read before is still read', () => {
    expect(parseTorque('Tighten the 4 screws to 0.6 Nm.')).toMatchObject([{ ok: true, value: { value: 0.6, unit: 'Nm' } }]);
    expect(parseTorque('0.6 N·m (5.3 in-lb)')).toMatchObject([{ ok: true, value: { value: 0.6, unit: 'Nm' } }]);
    expect(parseTorque('Tighten the nuts to 0.9 Nm and the screws to 5 in-lb.').map((each) => each.ok)).toEqual([true, true]);
    // (Fifth round, R5: two torques of one sentence are written only when each says what it is for. This one was written as two before.)
    expect(parseTorque('Tighten to 5 in-lb and then to 0.9 Nm.').map((each) => each.ok)).toEqual([false]);
  });

  it('a unit column with a unit this tool does not carry does not fall back to the heading', () => {
    const draft = sheetDraft([[1, 'Fit the fans', 'FAN-0218L4', 'Fan', 6, 35, 'oz-in']], ['Step', 'Instruction', 'Part number', 'Part name', 'Quantity', 'Torque (Nm)', 'Torque unit']);
    expect(draft.steps[0]?.torque).toEqual([]);
    const asked = openQuestions(draft, parts, kinds).filter((question) => question.code === 'STEP_TORQUE');
    expect(asked.map((question) => question.message)).toEqual(['"35 oz-in" is in a unit this tool cannot show. Type the value in N·m, cN·m, in-lb, ft-lb or kgf·cm, or remove the torque.']);
  });
});

describe('a part inside a ready-built piece', () => {
  it('is never a one-press answer, and cannot be bound by an action', () => {
    const index = kindIndex(kinds);
    const inside = kinds.find((kind) => kind.inside !== null && kind.cad === 'GPU-PCB');
    expect(inside).toBeDefined();
    for (const name of ['GPU', 'Board', 'GPU board']) {
      const draft = sheetDraft([[1, 'Fit them', '', name, 8]]);
      for (const question of openQuestions(draft, parts, kinds)) {
        for (const answer of question.answers) {
          const action = answer.action;
          if (action?.type === 'bind') expect(index.byId.get(action.kind)?.inside ?? null, `${name}: ${answer.label}`).toBeNull();
          if (action?.type === 'yes') expect(index.byId.get(draft.rows[0]?.match.candidates[0]?.kind ?? '')?.inside ?? null, `${name}: ${answer.label}`).toBeNull();
        }
      }
      const tried = reduceDraft(draft, { type: 'bind', row: typed(1), kind: inside?.id ?? '' }, { parts, kinds });
      expect(tried.draft, name).toBe(draft);
      expect(tried.say).toBe('Nothing was changed.');
    }
  });

  it('pieces of another part are refused for a row', () => {
    const draft = sheetDraft([[1, 'Fit both heatsinks', 'SNK-P0088AP4', 'Heatsink', 2]]);
    const processor = kinds.find((kind) => kind.pn === 'PK8071305072902');
    const piece = processor?.pieces[0];
    expect(piece).toBeDefined();
    const tried = reduceDraft(draft, { type: 'pieces', row: typed(1), pieces: piece ? [piece] : [] }, { parts, kinds });
    expect(tried.draft).toBe(draft);
  });

  it('an action that is not one changes nothing', () => {
    const draft = sheetDraft([[1, 'Fit the fans', 'FAN-0218L4', 'Fan', 6]]);
    expect(reduceDraft(draft, { type: 'nonsense' } as never, { parts, kinds }).draft).toBe(draft);
    expect(reduceDraft(draft, null as never, { parts, kinds }).draft).toBe(draft);
  });
});

describe('a guide built while anything was open', () => {
  it('says how many things were open, and the publish guard refuses it', () => {
    // Every row is done, but the guide has no name and the rest of the model is not accounted for.
    const draft = sheetDraft([[1, 'Fit the fans', 'FAN-0218L4', 'Fan', 6]]);
    expect(draft.rows.every((row) => row.by !== null)).toBe(true);
    const open = openQuestions(draft, parts, kinds);
    expect(open.map((question) => question.code).sort()).toEqual(['GUIDE_NO_TITLE', 'PARTS_NOT_MENTIONED']);
    const { guide } = buildGuide(draft, parts, 'final');
    expect((guide as unknown as { _review: { open: number } })._review.open).toBe(2);
    expect(reviewOpen(guide)).toEqual(['These instructions were saved with 2 things still open.']);
    // Both answered: nothing is open, and the guard lets it through.
    const context = { parts, kinds };
    const named = reduceDraft(draft, { type: 'about', title: 'Fan test' }, context).draft;
    const done = reduceDraft(named, { type: 'rest-fitted' }, context).draft;
    expect(openQuestions(done, parts, kinds)).toEqual([]);
    expect(reviewOpen(buildGuide(done, parts, 'final').guide)).toEqual([]);
  });
});

describe('a parts list read again', () => {
  it('does not bring back a step the author removed', () => {
    const draft = sheetDraft(
      [
        [1, 'FAN-0218L4', 'Fan', 6],
        [2, 'SNK-P0088AP4', 'Heatsink', 2],
        [3, '', 'Power cord', 1],
      ],
      ['Item', 'Part number', 'Description', 'Qty'],
      'bom',
    );
    const cord = draft.steps.find((step) => step.rows.includes(typed(3)));
    expect(cord).toBeDefined();
    const removed = reduceDraft(draft, { type: 'remove-step', step: cord?.id ?? '' }, { parts, kinds }).draft;
    expect(removed.steps.length).toBe(draft.steps.length - 1);
    if (!removed.intake) throw new Error('The draft has lost what was read.');
    const again = carryDecisions(removed, removed.intake, parts);
    expect(again.draft.steps.map((step) => step.rows)).toEqual(removed.steps.map((step) => step.rows));
    expect(again.draft.steps.some((step) => step.rows.includes(typed(3)))).toBe(false);
    expect(again.draft.rows.find((row) => row.key === typed(3))?.use).toEqual({ as: 'out' });
    expect(openQuestions(again.draft, parts, kinds).map((question) => question.code)).toEqual(openQuestions(removed, parts, kinds).map((question) => question.code));
  });
});

describe('a draft that went through a file', () => {
  it('builds the same guide text: the hand-written guide, opened, saved as a draft, opened, built', () => {
    const guide = handwritten();
    const draft = draftFromGuide(guide, parts, SEED);
    const back = readDraftFile(JSON.parse(draftText(draft)) as unknown, parts);
    if (!back.ok) throw new Error(back.problems.join(' '));
    expect(guideText(buildGuide(back.draft, parts, 'final').guide)).toBe(guideText(guide));
    // And the draft's own text is still the same text after the round trip.
    expect(draftText(back.draft)).toBe(draftText(draft));
  });
});

describe('a damaged workbook or Word file', () => {
  it('a whole file is whole, a cut one is not', () => {
    for (const name of ['steps-clean.xlsx', 'steps-messy.xlsx', 'procedure-clean.docx', 'procedure-messy.docx']) {
      const bytes = bytesOf(resolve(fixturesDir, name));
      expect(zipIsWhole(bytes), name).toBe(true);
      expect(zipIsWhole(bytes.subarray(0, bytes.length - 40)), `${name}, cut`).toBe(false);
    }
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('one changed bit is refused, or changes nothing that is read', async () => {
    for (const name of ['steps-clean.xlsx', 'procedure-clean.docx']) {
      const bytes = bytesOf(resolve(fixturesDir, name));
      const whole = await readInstructions(bytes, name, readers);
      if (whole.state !== 'read') throw new Error(`${name} was refused.`);
      const wanted = JSON.stringify(whole.intake);
      let refused = 0;
      const tries = 48;
      for (let n = 0; n < tries; n++) {
        const copy = bytes.slice();
        const at = Math.floor(((n + 0.5) / tries) * copy.length);
        copy[at] = (copy[at] ?? 0) ^ (1 << (n % 8));
        const got = await readInstructions(copy, name, readers);
        if (got.state === 'refused') {
          expect(got.note.code, `${name} at ${at}`).toBe('FILE_DAMAGED');
          refused += 1;
        } else expect(JSON.stringify(got.intake), `${name} at ${at}`).toBe(wanted);
      }
      // Most of a zip is the content of its entries: most changed bits must be caught.
      expect(refused, name).toBeGreaterThan(tries / 2);
    }
  });
});
