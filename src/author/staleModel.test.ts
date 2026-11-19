// A draft or a guide written against one conversion of the model, opened after the model was
// converted again (milestone 6, "real-file rehearsal"): the rows that no longer fit are opened again,
// every word is kept, and nothing is pointed somewhere else behind the author's back.
import { describe, expect, it } from 'vitest';
import { checkGuide } from '../guide/check';
import { kindsOf } from '../ingest/kinds';
import type { GuideFile } from '../schema/guide';
import type { PartsFile, PartEntry } from '../schema/parts';
import { draftRuns, draftText, readDraftFile, REBIND_DAMAGED_GUIDE, STALE_GUIDE } from './draftFile';
import { draftFromGuide, moreOnHost, plainWhy, recheckModel } from './fromGuide';
import { openLine, openQuestions } from './questions';
import { reduceDraft } from './reduce';
import { handwritten, SEED, standinModel } from './testkit';
import { idsOf, piecesParts } from './view';
import { whereOf } from './where';

const { parts } = standinModel();
const hand = handwritten();
const P = 'standin-4u#0';
const draft = draftFromGuide(hand, parts, SEED);
const rowOf = (binding: string) => draft.rows.find((row) => row.bindingKey === binding);
const converted = (change: (list: PartEntry[]) => PartEntry[]): PartsFile => ({ ...parts, source: { ...parts.source, sha256: 'revision-b' }, parts: change(parts.parts.map((part) => ({ ...part }))) });
const moved = (part: PartEntry, dx: number): PartEntry => ({ ...part, m: part.m.map((v, i) => (i === 3 ? v + dx : v)) as PartEntry['m'] });
const words = (file: typeof draft) => ({ rows: file.rows.map((row) => [row.key, row.name, row.pn, row.found]), steps: file.steps.map((step) => [step.id, step.title, step.text, step.way, step.checks]) });

describe('where.ts: the fingerprint of a row\'s parts', () => {
  it('every bound row of a draft carries one, and it changes when a part moves, when ids swap, and only then', () => {
    expect(rowOf('memory')?.use).toMatchObject({ as: 'parts' });
    const memory = rowOf('memory')?.use;
    if (memory?.as !== 'parts') throw new Error('memory is bound');
    const ids = idsOf(parts);
    const indices = piecesParts(memory.pieces, ids);
    expect(memory.where).toBe(whereOf(parts, indices));
    expect(whereOf(parts, [])).toBe('');
    const same = converted((list) => list);
    expect(whereOf(same, piecesParts(memory.pieces, idsOf(same)))).toBe(memory.where);
    const swapped = converted((list) => {
      const a = list.findIndex((part) => part.id === `${P}/m321r8ga0bb0-cqkzj-dimm-64gb#0`);
      const b = list.findIndex((part) => part.id === `${P}/m321r8ga0bb0-cqkzj-dimm-64gb#1`);
      const [ma, mb] = [list[a]?.m, list[b]?.m];
      if (!ma || !mb) throw new Error('two memory modules');
      list[a] = { ...(list[a] as PartEntry), m: mb };
      list[b] = { ...(list[b] as PartEntry), m: ma };
      return list;
    });
    expect(whereOf(swapped, piecesParts(memory.pieces, idsOf(swapped)))).not.toBe(memory.where);
  });
});

describe('recheckModel: what a revision of the CAD does to a draft', () => {
  it('nothing changed but the file: no row is opened again', () => {
    const out = recheckModel(draft, converted((list) => list));
    expect(out.reopened).toEqual([]);
  });

  it('a part that kept its name and moved: its row is opened again (the picture and the way in need looking at)', () => {
    const out = recheckModel(draft, converted((list) => list.map((part) => (part.inst === 'orientation-tab' ? moved(part, 10) : part))));
    expect(out.reopened).toEqual([rowOf('corner-tab')?.key]);
  });

  it('two same-named parts that changed order in the file (change 7): the row is opened again, its parts only proposed, never settled', () => {
    const swapped = converted((list) => {
      const a = list.findIndex((part) => part.id.endsWith('dimm-64gb#0'));
      const b = list.findIndex((part) => part.id.endsWith('dimm-64gb#1'));
      const ida = (list[a] as PartEntry).id;
      list[a] = { ...(list[a] as PartEntry), id: (list[b] as PartEntry).id };
      list[b] = { ...(list[b] as PartEntry), id: ida };
      return list;
    });
    const out = recheckModel(draft, swapped);
    expect(out.reopened).toEqual([rowOf('memory')?.key]);
    const memory = out.draft.rows.find((row) => row.bindingKey === 'memory');
    expect(memory).toMatchObject({ use: { as: 'parts', pieces: (rowOf('memory')?.use as { pieces: unknown }).pieces }, by: null, again: { gone: false } });
    expect(openQuestions(out.draft, swapped, kindsOf(swapped)).find((question) => question.row === memory?.key)?.code).toBe('ROW_AGAIN');
  });

  it('two more screws holding the lid (change 6): the lid screws row is opened again, its count no longer matches', () => {
    const lidScrew = parts.parts.find((part) => part.id === `${P}/screw-00#0`);
    if (!lidScrew) throw new Error('lid screw');
    const more = converted((list) => [...list, { ...moved(lidScrew, 5), id: `${P}/screw-40#0`, inst: 'screw-40' }]);
    const out = recheckModel(draft, more);
    expect(out.reopened).toEqual([rowOf('lid-screws')?.key]);
    // The 16 are kept as the proposed match, and the author is asked with the true count.
    const asked = openQuestions(out.draft, more, kindsOf(more)).find((question) => question.row === rowOf('lid-screws')?.key);
    expect(asked?.code).toBe('ROW_AGAIN');
    expect(asked?.message).toContain('The model now has 17 of these holding');
    expect(asked?.message).toContain('this row has 16.');
    const ids = idsOf(more);
    const lid = rowOf('lid-screws')?.use;
    if (lid?.as !== 'parts') throw new Error('lid screws are bound');
    expect(moreOnHost(more, piecesParts(lid.pieces, ids), new Set())).toBe(true);
    expect(moreOnHost(parts, piecesParts(lid.pieces, idsOf(parts)), new Set(piecesParts(lid.pieces, idsOf(parts))))).toBe(false);
  });

  it('a part removed and one renamed: those rows are opened again; every word of the draft is kept; the questions name the steps', () => {
    const revised = converted((list) => list.filter((part) => part.inst !== 'gpu-power-1').map((part) => (part.inst === 'air-shroud' ? { ...part, id: `${P}/cpu-air-shroud#0`, inst: 'cpu-air-shroud' } : part)));
    const out = recheckModel(draft, revised);
    expect(out.reopened.sort()).toEqual([rowOf('gpu-power-cable-2')?.key, rowOf('air-cover')?.key].sort());
    expect(words(out.draft)).toEqual(words(draft));
    const question = openQuestions(out.draft, revised, kindsOf(revised))[0];
    expect(question?.code).toBe('MODEL_CHANGED');
    expect(question?.message).toBe(
      'The model was converted again since this draft was started. 2 rows no longer find the same parts and need you again, in step 9 "Fit the air cover over the processors and memory", step 10 "Lower the GPU board and plug in its two power cables". Every word you wrote is kept.',
    );
    expect(draftRuns(out.draft, revised)).toBe(true);
  });

  it('a draft for the old model, a part that moved: the row keeps its part as the proposed match and asks again, saying what it found', () => {
    const revised = converted((list) => list.map((part) => (part.inst === 'orientation-tab' ? moved(part, 10) : part)));
    const out = recheckModel(draft, revised);
    const tab = out.draft.rows.find((row) => row.bindingKey === 'corner-tab');
    expect(tab).toMatchObject({ use: { as: 'parts', pieces: (rowOf('corner-tab')?.use as { pieces: unknown }).pieces }, by: null, again: { was: 'ORIENTATION-TAB', gone: false } });
    const asked = openQuestions(out.draft, revised, kindsOf(revised)).find((question) => question.row === tab?.key);
    expect(asked?.code).toBe('ROW_AGAIN');
    expect(asked?.message).toBe('"Orange tab at the front left corner" found ORIENTATION-TAB before the model was converted again. Something about it changed: its shape, its place, or its order in the CAD file. Is that still the right part?');
    expect(draftRuns(out.draft, revised)).toBe(true);
  });

  it('a draft for the old model, a part that changed shape: the same', () => {
    const chassis = parts.parts.find((part) => part.inst === 'chassis');
    const other = parts.geos.find((geo) => geo.g !== chassis?.g && geo.tris !== parts.geos.find((each) => each.g === chassis?.g)?.tris);
    if (!chassis || !other) throw new Error('the chassis and another shape');
    const revised = converted((list) => list.map((part) => (part.inst === 'chassis' ? { ...part, g: other.g } : part)));
    const out = recheckModel(draft, revised);
    const row = out.draft.rows.find((each) => each.bindingKey === 'case');
    expect(out.reopened).toEqual([row?.key]);
    expect(row).toMatchObject({ use: { as: 'parts', pieces: (rowOf('case')?.use as { pieces: unknown }).pieces }, by: null, again: { was: 'CHASSIS-TUB', gone: false } });
    const asked = openQuestions(out.draft, revised, kindsOf(revised)).find((question) => question.row === row?.key);
    expect(asked?.code).toBe('ROW_AGAIN');
    expect(asked?.message).toBe('"Case" found CHASSIS-TUB before the model was converted again. Something about it changed: its shape, its place, or its order in the CAD file. Is that still the right part?');
    // "Yes": done by the author on the same parts; asked no more.
    const yes = reduceDraft(out.draft, { type: 'yes', row: row?.key ?? '' }, { parts: revised, kinds: kindsOf(revised) });
    expect(yes.draft.rows.find((each) => each.key === row?.key)).toMatchObject({ by: 'author' });
    expect(yes.draft.rows.find((each) => each.key === row?.key)?.again).toBeUndefined();
  });

  it('a draft for the old model, a part that is gone: the row has no part, and says what it found before', () => {
    const revised = converted((list) => list.filter((part) => part.inst !== 'orientation-tab'));
    const out = recheckModel(draft, revised);
    const tab = out.draft.rows.find((row) => row.bindingKey === 'corner-tab');
    expect(tab).toMatchObject({ use: null, by: null, again: { was: 'ORIENTATION-TAB', gone: true } });
    const asked = openQuestions(out.draft, revised, kindsOf(revised)).find((question) => question.row === tab?.key);
    expect(asked?.code).toBe('ROW_NO_MATCH');
    expect(asked?.message).toBe('Nothing in the model matches "Orange tab at the front left corner". It found ORIENTATION-TAB before; that part is no longer in the model.');
  });

  it('a part whose CAD name changed only in the version the exporter writes at its end (" v6" to " v7"): nothing is asked', () => {
    const named = (list: PartEntry[], name: (part: PartEntry) => string): PartsFile => ({ ...parts, source: { ...parts.source, sha256: 'exported' }, parts: list.map((part) => (part.inst === 'orientation-tab' ? { ...part, name: name(part) } : part)) });
    const v6 = named(parts.parts, () => 'ORIENTATION-TAB v6');
    const before = draftFromGuide(hand, v6, SEED);
    const v7 = { ...named(v6.parts, () => 'ORIENTATION-TAB v7'), source: { ...parts.source, sha256: 'exported-again' } };
    // (Before, this row was opened again with no part: the note of what it found said ORIENTATION-TAB v6.)
    const out = recheckModel(before, v7);
    expect(out.reopened).toEqual([]);
    const tab = out.draft.rows.find((row) => row.bindingKey === 'corner-tab');
    expect(tab).toMatchObject({ use: { as: 'parts', pieces: (rowOf('corner-tab')?.use as { pieces: unknown }).pieces }, by: 'author' });
    expect(tab?.again).toBeUndefined();
    // Its note now says what the model calls it.
    expect(tab?.use).toMatchObject({ seen: [{ cad: 'ORIENTATION-TAB v7' }] });
    expect(openQuestions(out.draft, v7, kindsOf(v7)).some((question) => question.row === tab?.key)).toBe(false);
    // Saved and opened on the new model, it is the same.
    const opened = readDraftFile(JSON.parse(draftText(before)), v7);
    if (!opened.ok) throw new Error(opened.problems.join(' '));
    expect(draftRuns(before, v7)).toBe(true);
    // A name that changed in any other way is still the author's to look at.
    for (const other of ['ORIENTATION-TAB-B v7', 'ORIENTATION-TAB V7', 'ORIENTATION-TAB v6 copy', 'orientation-tab v7']) {
      const renamed = { ...named(v6.parts, () => other), source: { ...parts.source, sha256: 'exported-again' } };
      expect(recheckModel(before, renamed).reopened, other).toEqual([tab?.key]);
    }
  });

  it('a draft saved before rows carried a fingerprint is still opened, and compared on what it has', () => {
    const old = { ...draft, rows: draft.rows.map((row) => (row.use?.as === 'parts' ? { ...row, use: (({ where: _w, ...rest }) => rest)(row.use) } : row)) };
    const out = recheckModel(old, converted((list) => list.map((part) => (part.inst === 'orientation-tab' ? moved(part, 10) : part))));
    expect(out.reopened).toEqual([]);
  });
});

describe('readDraftFile: a finished guide from another conversion', () => {
  const revised = converted((list) => list);

  it('is not opened as it is: one plain sentence says to run guide:rebind', () => {
    const got = readDraftFile(hand, revised);
    expect(got).toEqual({ ok: false, problems: [STALE_GUIDE] });
    expect(STALE_GUIDE).toContain('npm run guide:rebind');
  });

  it('a copy written by guide:rebind opens, with the rows it marked opened again and every word kept', () => {
    const copy = JSON.parse(JSON.stringify(hand)) as GuideFile & { _rebind?: unknown };
    copy.builtFor = { sha256: revised.source.sha256, parts: revised.parts.length };
    copy._rebind = { was: hand.builtFor, at: '2026-11-18', steps: ['fit-memory'], bindings: ['memory'] };
    (copy.bindings.memory as unknown as Record<string, unknown>)._rebind = { needs: 'author', why: 'ambiguous' };
    (copy.steps.find((step) => step.id === 'fit-memory') as unknown as Record<string, unknown>)._rebind = { needs: 'author', why: 'ambiguous' };
    expect(checkGuide(copy, revised).map((problem) => problem.code)).toEqual(['REBIND_OPEN']);
    const got = readDraftFile(copy, revised);
    if (!got.ok) throw new Error(got.problems.join(' '));
    expect(got.was).toBe('guide');
    expect(got.draft.reopened).toEqual([got.draft.rows.find((row) => row.bindingKey === 'memory')?.key]);
    // Its parts are all still in the model: they stay its proposed match, and the row is open again.
    const memory = rowOf('memory')?.use;
    if (memory?.as !== 'parts') throw new Error('memory is bound');
    expect(got.draft.rows.find((row) => row.bindingKey === 'memory')).toMatchObject({ use: { as: 'parts', pieces: memory.pieces }, by: null, name: 'Memory module', again: { gone: false } });
    expect(words(got.draft)).toEqual(words(draftFromGuide(hand, revised, SEED)));
    // The rebind notes never travel on into the draft, so the guide it saves plays again.
    expect(JSON.stringify(got.draft)).not.toContain('_rebind');
    expect(openQuestions(got.draft, revised, kindsOf(revised))[0]?.message).toContain('step 5 "Push in the 16 memory modules"');
  });
});

describe('readDraftFile: what each row guide:rebind marked says, and what it keeps', () => {
  /** The guide as guide:rebind --write gives it for `revised`, with these entries marked and these reasons (as data). */
  const marked = (revised: PartsFile, notes: Record<string, unknown>) => {
    const copy = JSON.parse(JSON.stringify(hand)) as GuideFile & { _rebind?: unknown };
    copy.builtFor = { sha256: revised.source.sha256, parts: revised.parts.length };
    copy._rebind = { was: hand.builtFor, at: '2026-11-18', steps: [], bindings: Object.keys(notes) };
    for (const [key, reasons] of Object.entries(notes)) (copy.bindings[key] as unknown as Record<string, unknown>)._rebind = { needs: 'author', why: 'the tool\'s own words; never read by the page', reasons };
    const got = readDraftFile(copy, revised);
    if (!got.ok) throw new Error(got.problems.join(' '));
    return got.draft;
  };
  const piecesOf = (binding: string) => {
    const use = rowOf(binding)?.use;
    if (use?.as !== 'parts') throw new Error(`${binding} is bound`);
    return use.pieces;
  };

  it('changed shape, moved, and a row beside them that needed nothing: the two keep their part, open, with the reason; the third stays done', () => {
    const revised = converted((list) => list.map((part) => (part.inst === 'orientation-tab' ? moved(part, 10) : part)));
    const kinds = kindsOf(revised);
    const opened = marked(revised, { case: [{ kind: 'reshaped', name: 'CHASSIS-TUB' }], 'corner-tab': [{ kind: 'moved', name: 'ORIENTATION-TAB', mm: 10 }] });
    const row = (binding: string) => opened.rows.find((each) => each.bindingKey === binding);
    const asked = (binding: string) => openQuestions(opened, revised, kinds).find((question) => question.row === row(binding)?.key);

    // The same parts as before, as the proposed match; not settled (by: null), and kept open until the author answers.
    expect(row('case')).toMatchObject({ use: { as: 'parts', pieces: piecesOf('case') }, by: null, again: { was: 'CHASSIS-TUB', gone: false } });
    expect(row('corner-tab')).toMatchObject({ use: { as: 'parts', pieces: piecesOf('corner-tab') }, by: null, again: { was: 'ORIENTATION-TAB', gone: false } });
    expect(opened.reopened?.sort()).toEqual([row('case')?.key, row('corner-tab')?.key].sort());

    const caseAsked = asked('case');
    expect(caseAsked?.code).toBe('ROW_AGAIN');
    expect(caseAsked?.message).toBe('"Case" found CHASSIS-TUB before the model was converted again. It changed shape. Is that still the right part?');
    expect(caseAsked && openLine(opened, caseAsked)).toBe('Arrives fitted – Case: This name found CHASSIS-TUB before the model was converted again. It changed shape. Is that still the right part?');
    const tabAsked = asked('corner-tab');
    expect(tabAsked?.message).toBe('"Orange tab at the front left corner" found ORIENTATION-TAB before the model was converted again. It moved 10.0 mm. Is that still the right part?');
    expect(tabAsked && openLine(opened, tabAsked)).toBe('Arrives fitted – Orange tab at the front left corner: This name found ORIENTATION-TAB before the model was converted again. It moved 10.0 mm. Is that still the right part?');
    expect(tabAsked?.answers.map((answer) => answer.label)).toEqual(['Yes, it is still the right part', 'Choose another part']);

    // The row beside them that guide:rebind did not mark is done as it was.
    expect(row('rails')).toMatchObject({ use: { as: 'parts', pieces: piecesOf('rails') }, by: 'author' });
    expect(row('rails')?.again).toBeUndefined();
    expect(asked('rails')).toBeUndefined();

    // Saved and opened again, it is still open: nothing settles it but the author.
    const again = readDraftFile(JSON.parse(draftText(opened)), revised);
    if (!again.ok) throw new Error(again.problems.join(' '));
    expect(again.draft.rows.find((each) => each.bindingKey === 'case')).toMatchObject({ by: null, again: { gone: false } });

    // "Yes, it is still the right part": done by the author, on the same parts, and no longer asked about.
    const key = row('case')?.key ?? '';
    const yes = reduceDraft(opened, { type: 'yes', row: key }, { parts: revised, kinds });
    const done = yes.draft.rows.find((each) => each.key === key);
    expect(done).toMatchObject({ use: { as: 'parts', pieces: piecesOf('case') }, by: 'author' });
    expect(done?.again).toBeUndefined();
    expect(yes.draft.reopened).toEqual([row('corner-tab')?.key]);
    expect(openQuestions(yes.draft, revised, kinds).some((question) => question.row === key)).toBe(false);
  });

  it('a part that is gone: the row has no part, and says what it found before', () => {
    const revised = converted((list) => list.filter((part) => part.inst !== 'orientation-tab'));
    const opened = marked(revised, { 'corner-tab': [{ kind: 'gone', name: 'ORIENTATION-TAB' }] });
    const tab = opened.rows.find((each) => each.bindingKey === 'corner-tab');
    expect(tab).toMatchObject({ use: null, by: null, again: { was: 'ORIENTATION-TAB', gone: true } });
    const asked = openQuestions(opened, revised, kindsOf(revised)).find((question) => question.row === tab?.key);
    expect(asked?.code).toBe('ROW_NO_MATCH');
    expect(asked?.message).toBe('Nothing in the model matches "Orange tab at the front left corner". It found ORIENTATION-TAB before; that part is no longer in the model.');
    expect(asked && openLine(opened, asked)).toBe('Arrives fitted – Orange tab at the front left corner: Nothing in the model matches this name. It found ORIENTATION-TAB before; that part is no longer in the model.');
  });

  it('the reasons guide:rebind gives, each kind in plain words, from the data and never from the sentence', () => {
    const odd = 'BRACKET (LEFT); M3 (x2)';
    const say = (reasons: unknown, stillFound = false) => plainWhy(reasons, stillFound);
    expect(say([{ kind: 'moved', name: odd, mm: 5 }])).toEqual({ why: 'It moved 5.0 mm.', named: odd });
    expect(say([{ kind: 'moved', name: odd, mm: 0.04 }]).why).toBe('It moved 0.04 mm.');
    expect(say([{ kind: 'turned', name: odd }])).toEqual({ why: 'It is in the same place, but now comes out of the model in another direction.', named: odd });
    expect(say([{ kind: 'reshaped', name: odd }])).toEqual({ why: 'It changed shape.', named: odd });
    expect(say([{ kind: 'changed', name: odd }])).toEqual({ why: 'It changed shape and moved.', named: odd });
    expect(say([{ kind: 'relabelled', name: 'SCREW-M3X6', field: 'pn', from: 'PN-100', to: 'PN-200' }])).toEqual({ why: 'Its part number changed from PN-100 to PN-200.', named: 'SCREW-M3X6' });
    expect(say([{ kind: 'relabelled', name: odd, field: 'name', from: odd, to: 'BRACKET (RIGHT)' }]).why).toBe(`Its name in the CAD file changed from ${odd} to BRACKET (RIGHT).`);
    expect(say([{ kind: 'gone', name: odd }])).toEqual({ why: 'It is not in the new model.', named: odd });
    expect(say([{ kind: 'twins', name: 'AIR-SHROUD', n: 2 }])).toEqual({ why: 'It is no longer in the model under that name, and 2 parts of the same shape are now in its place.', named: 'AIR-SHROUD' });
    expect(say([{ kind: 'twins', name: 'AIR-SHROUD', n: 1 }]).why).toBe('It is no longer in the model under that name, and a part of the same shape is now in its place.');
    expect(say([{ kind: 'reordered' }])).toEqual({ why: 'Parts with the same name changed order in the CAD file, so it may now point at another one of them.', named: null });
    expect(say([{ kind: 'swapped' }]).why).toBe('Two parts of the same shape changed places, so it may now point at the other one.');
    expect(say([{ kind: 'count', now: 18, bound: 16, host: 'TOP-LID (REV B)' }])).toEqual({ why: 'The model now has 18 of these holding TOP-LID (REV B); this row has 16.', named: null });
    expect(say([{ kind: 'more', n: 3 }]).why).toBe('It now has 3 more parts.');
    expect(say([{ kind: 'more', n: 1 }]).why).toBe('It now has 1 more part.');
    expect(say([{ kind: 'regrouped' }]).why).toBe('Its parts are now in other places of the CAD file.');
    expect(say([{ kind: 'missing' }]).why).toBe('It is not in the new model.');
    expect(say([{ kind: 'unknown' }]).why).toBe('It names a part that was not in the model it was written for either.');
    expect(say([{ kind: 'notCompared' }]).why).toBe('It could not be compared with the model it was written for.');
    // Several reasons: one sentence each, none twice, the name from the first reason that has one.
    expect(say([{ kind: 'reordered' }, { kind: 'moved', name: odd, mm: 5 }, { kind: 'moved', name: 'OTHER', mm: 5 }, { kind: 'reshaped', name: 'OTHER' }])).toEqual({
      why: 'Parts with the same name changed order in the CAD file, so it may now point at another one of them. It moved 5.0 mm. It changed shape.',
      named: odd,
    });
  });

  it('a part said to be gone that is still found is not said to be gone; anything not exactly a known reason gives the one general sentence', () => {
    const general = 'Something about it changed: its shape, its place, or its order in the CAD file.';
    expect(plainWhy([{ kind: 'gone', name: 'CASE' }], true)).toEqual({ why: general, named: 'CASE' });
    expect(plainWhy([{ kind: 'twins', name: 'CASE', n: 2 }, { kind: 'moved', name: 'CASE', mm: 1 }], true).why).toBe('It moved 1.0 mm.');
    expect(plainWhy([{ kind: 'missing' }], true).why).toBe(general);
    // No reasons, an empty list, or reasons that are not a list.
    expect(plainWhy(undefined)).toEqual({ why: general, named: null });
    expect(plainWhy([])).toEqual({ why: general, named: null });
    expect(plainWhy(`${P}/lid#0 (TOP-LID) changed shape and moved`)).toEqual({ why: general, named: null });
    // A kind it does not know, a field missing, of the wrong type, or not one of the reason's fields: the whole mark is said in general.
    for (const bad of [
      [{ kind: 'exploded', name: 'CASE' }],
      [{ kind: 'moved', name: 'CASE' }],
      [{ kind: 'moved', name: 'CASE', mm: '5' }],
      [{ kind: 'moved', name: 'CASE', mm: -1 }],
      [{ kind: 'relabelled', name: 'CASE', field: 'colour', from: 'A', to: 'B' }],
      [{ kind: 'count', now: 18, bound: 1.5, host: 'LID' }],
      [{ kind: 'more', n: 0 }],
      [{ kind: 'reshaped', name: '' }],
      [{ kind: 'reshaped', name: 'CASE', part: 'x#0' }],
      [{ kind: 'reshaped', name: 'CASE' }, 'moved 5 mm'],
      [null],
    ]) expect(plainWhy(bad)).toEqual({ why: general, named: null });
  });
});

describe('readDraftFile: a guide:rebind copy whose notes do not agree is not opened', () => {
  const revised = converted((list) => list);
  /** A copy with "memory" and step "fit-memory" marked, as guide:rebind --write gives it. */
  const copy = () => {
    const out = JSON.parse(JSON.stringify(hand)) as GuideFile & { _rebind?: unknown };
    out.builtFor = { sha256: revised.source.sha256, parts: revised.parts.length };
    out._rebind = { was: hand.builtFor, at: '2026-11-18', steps: ['fit-memory'], bindings: ['memory'] };
    (out.bindings.memory as unknown as Record<string, unknown>)._rebind = { needs: 'author', why: 'x', reasons: [{ kind: 'reordered' }] };
    (out.steps.find((step) => step.id === 'fit-memory') as unknown as Record<string, unknown>)._rebind = { needs: 'author', why: 'x' };
    return out as GuideFile & { _rebind?: unknown } & Record<string, unknown>;
  };
  const refused = { ok: false, problems: [REBIND_DAMAGED_GUIDE] };

  it('the notes agree: it opens, and the row is asked with the reason its own mark gives', () => {
    const got = readDraftFile(copy(), revised);
    if (!got.ok) throw new Error(got.problems.join(' '));
    const row = got.draft.rows.find((each) => each.bindingKey === 'memory');
    expect(row).toMatchObject({ by: null, again: { gone: false, why: 'Parts with the same name changed order in the CAD file, so it may now point at another one of them.' } });
  });

  it('the top-level note deleted, the marks kept', () => {
    const guide = copy();
    delete guide._rebind;
    expect(checkGuide(guide, revised).map((problem) => problem.code)).toEqual(['REBIND_OPEN', 'REBIND_DAMAGED']);
    expect(readDraftFile(guide, revised)).toEqual(refused);
  });

  it('the top-level "bindings" made a sentence', () => {
    const guide = copy();
    (guide._rebind as Record<string, unknown>).bindings = 'memory';
    expect(readDraftFile(guide, revised)).toEqual(refused);
  });

  it('a binding marked that the top-level note does not list', () => {
    const guide = copy();
    (guide.bindings.rails as unknown as Record<string, unknown>)._rebind = { needs: 'author', why: 'x', reasons: [{ kind: 'reshaped', name: 'RAIL' }] };
    expect(readDraftFile(guide, revised)).toEqual(refused);
  });

  it('only the step marks left', () => {
    const guide = copy();
    delete guide._rebind;
    delete (guide.bindings.memory as unknown as Record<string, unknown>)._rebind;
    expect(checkGuide(guide, revised).map((problem) => problem.code)).toEqual(['REBIND_OPEN', 'REBIND_DAMAGED']);
    expect(readDraftFile(guide, revised)).toEqual(refused);
  });
});

describe('reduceDraft: a row asked again, given another part', () => {
  it('"Choose another part" drops what it found before', () => {
    const revised = converted((list) => list.map((part) => (part.inst === 'orientation-tab' ? moved(part, 10) : part)));
    const kinds = kindsOf(revised);
    const out = recheckModel(draft, revised);
    const tab = out.draft.rows.find((row) => row.bindingKey === 'corner-tab');
    expect(tab?.again).toBeDefined();
    const other = rowOf('case')?.use;
    if (other?.as !== 'parts' || !tab) throw new Error('case is bound');
    const chosen = reduceDraft(out.draft, { type: 'bind', row: tab.key, kind: other.kind }, { parts: revised, kinds });
    const after = chosen.draft.rows.find((row) => row.key === tab.key);
    expect(after).toMatchObject({ use: { as: 'parts', kind: other.kind } });
    expect(after?.again).toBeUndefined();
  });
});
