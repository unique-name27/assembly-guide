// WHAT a row is. Nothing is silently guessed: these tests pin each rule, the exact thresholds, and
// "no wrong accept" on three ways of naming the same parts.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { standin } from '../guide/testfiles';
import type { GuideFile } from '../schema/guide';
import type { PartClass, PartsFile } from '../schema/parts';
import { csvToGrid } from './csv';
import type { IntakeLine, Said } from './intake';
import { kindIndex, kindsOf, type Kind } from './kinds';
import { ACCEPT, kindScore, LEAD, matchLine, REVIEW, vocabularyOf, type Alias, type Match } from './match';
import { nameWords } from './names';

const { parts, guide } = standin();
const kinds = kindsOf(parts);
const said = <T>(value: T): Said<T> => ({ value, at: { place: 'a test', text: String(value) }, rule: 'test' });
const row = (name?: string, qty?: number, pn?: string, cadName?: string): Pick<IntakeLine, 'pn' | 'name' | 'cadName' | 'qty'> => ({
  ...(name !== undefined ? { name: said(name) } : {}),
  ...(qty !== undefined ? { qty: said(qty) } : {}),
  ...(pn !== undefined ? { pn: said(pn) } : {}),
  ...(cadName !== undefined ? { cadName: said(cadName) } : {}),
});
const all = (kind: Kind): number => kind.pieces.length;
const match = (name?: string, qty?: number, pn?: string, aliases: readonly Alias[] = [], cadName?: string): Match => matchLine(row(name, qty, pn, cadName), kinds, aliases, all);
const cad = (id: string | undefined): string | null => kinds.find((kind) => kind.id === id)?.cad ?? null;
const first = (found: Match): string | null => cad(found.candidates[0]?.kind);
const listed = (found: Match): (string | null)[] => found.candidates.map((each) => cad(each.kind));

describe('the worked examples on the stand-in', () => {
  it('an exact part number is accepted, however it is spelt', () => {
    for (const pn of ['MS-0304-ZN', 'ms 0304 zn', 'P/N: MS0304ZN']) {
      expect(match('Screw M3 x 4 mm', 9, pn)).toEqual({ band: 'sure', candidates: [{ kind: 'k:pn|MS-0304-ZN', how: 'pn', score: 1, inside: false }], tie: false, question: null });
    }
    // A number alone, and a number whose name words also fit.
    expect(match(undefined, undefined, 'FAN-0218L4').band).toBe('sure');
    expect(match('Front panel', 1, 'MCP-210-41808-0B').candidates[0]).toMatchObject({ kind: 'k:pn|MCP-210-41808-0B', how: 'pn' });
    // The number of a ready-built piece finds the piece, not the board inside it.
    expect(match('Mainboard', 1, 'MBD-X13DEG-QT').candidates[0]).toMatchObject({ kind: 'k:built|pn|MBD-X13DEG-QT', how: 'pn', inside: false });
    expect(match('GPU module', 8, '900-21010-0040').candidates[0]?.kind).toBe('k:built|pn|900-21010-0040');
  });

  it.each([
    ['M321R8GA0BB0-CQKZI', 'Memory module', 16, 'one-off', 'M321R8GA0BB0-CQKZJ_DIMM-64GB'],
    ['MCP-21O-41808-0B', 'Front panel', 1, 'look-alike', 'MCP-210-41808-0B_FRONT-BEZEL'],
    ['MS-0306-ZN', 'Screw M3 x 6', 12, 'one-off', 'MS-0304-ZN_SCREW-M3X4'],
  ] as const)('%s is near a number of the model: asked, never accepted, and no score', (pn, name, qty, near, expected) => {
    const found = match(name, qty, pn);
    expect(found).toMatchObject({ band: 'check', question: 'ROW_PN_NEAR', tie: false });
    expect(found.candidates).toEqual([{ kind: kinds.find((kind) => kind.cad === expected)?.id, how: 'pn-near', score: null, near, inside: false }]);
  });

  it("a number that belongs to one part with a name that fits another: the two are said to disagree", () => {
    const found = match('Processor', 2, 'SNK-P0088AP4');
    expect(found).toMatchObject({ band: 'check', question: 'ROW_PN_NAME_DISAGREE' });
    expect(listed(found)).toEqual(['SNK-P0088AP4_HEATSINK', 'PK8071305072902_CPU']);
    expect(found.candidates.map((each) => each.how)).toEqual(['pn', 'name']);
  });

  it('a number that is not in the model and not near one: the name may still place it, but it is never accepted', () => {
    const found = match('Mainboard power cable', 1, 'CBL-PWEX-1136');
    expect(found).toMatchObject({ band: 'check', question: 'ROW_PN_NOT_FOUND' });
    expect(first(found)).toBe('CBL-PWEX-1040_CABLE-GPU-POWER');
    // Two of its three words on each side.
    expect(found.candidates[0]?.score).toBeCloseTo(2 / 3, 5);
    // Even with a name that is word for word a CAD name.
    expect(match('Heatsink', 2, 'ZZ-999999-Q')).toMatchObject({ band: 'check', question: 'ROW_PN_NOT_FOUND' });
  });

  it.each([
    ['Heatsink', 2, 'SNK-P0088AP4_HEATSINK', 1],
    ['Fan', 6, 'FAN-0218L4_FAN-MODULE', 0.5 + 0.5 / 1.4],
    ['Lifting handle', 2, 'LIFT-HANDLE', 0.9],
    ['Drive cage', 1, 'DRIVE-CAGE', 1],
    ['Fan cable', 1, 'CABLE-FAN-HARNESS', 1],
  ] as const)('"%s", %s: accepted, matched by name', (name, qty, expected, score) => {
    const found = match(name, qty);
    expect(found).toMatchObject({ band: 'sure', question: null });
    expect(first(found)).toBe(expected);
    expect(found.candidates[0]).toMatchObject({ how: 'name', inside: false });
    expect(found.candidates[0]?.score).toBeCloseTo(score, 5);
  });

  it('"Fan", 6: the fan cage is 0.11 behind, the fan cable further', () => {
    const found = match('Fan', 6);
    expect(listed(found)).toEqual(['FAN-0218L4_FAN-MODULE', 'FAN-CAGE', 'CABLE-FAN-HARNESS']);
    expect(found.candidates[1]?.score).toBeCloseTo(0.75, 5);
    // The cable is braked by 0.7, because the row has no cable word: (0.5 + 0.25) x 0.7.
    expect(found.candidates[2]?.score).toBeCloseTo(0.525, 5);
  });

  it.each([
    ['Lid', 1, 'TOP-LID', 0.75],
    ['Rack rail', 2, 'RAIL-BRACKET', 0.5],
    ['Memory module', 16, 'M321R8GA0BB0-CQKZJ_DIMM-64GB', 0.5 / 1.4 + 0.5 / 1.6],
    ['Air cover', 1, 'AIR-SHROUD', 0.5],
  ] as const)('"%s", %s: "Check this", with the right part first', (name, qty, expected, score) => {
    const found = match(name, qty);
    expect(found).toMatchObject({ band: 'check', question: 'ROW_UNSURE', tie: false });
    expect(first(found)).toBe(expected);
    expect(found.candidates[0]?.score).toBeCloseTo(score, 5);
  });

  it('"Drive", 8: three parts score the same, a tie; the 8 puts the drives first', () => {
    const found = match('Drive', 8);
    expect(found).toMatchObject({ band: 'check', question: 'ROW_UNSURE', tie: true });
    expect(first(found)).toBe('MZWLO1T9HCJR-00A07_NVME-DRIVE');
    expect(new Set(listed(found).slice(0, 3))).toEqual(new Set(['MZWLO1T9HCJR-00A07_NVME-DRIVE', 'DRIVE-CAGE', 'BPN-NVME5-208N_DRIVE-BACKPLANE']));
    expect(found.candidates.slice(0, 3).map((each) => each.score)).toEqual([0.75, 0.75, 0.75]);
    // With no quantity the order is the model's own, and it is still a tie.
    expect(match('Drive')).toMatchObject({ band: 'check', tie: true });
  });

  it('"Bracket": both BRACKET kinds score 1.00, a tie; the quantity only says which comes first', () => {
    const two = match('Bracket', 2);
    expect(two).toMatchObject({ band: 'check', question: 'ROW_UNSURE', tie: true });
    expect(two.candidates.slice(0, 2).map((each) => [each.kind, each.score])).toEqual([['k:name|BRACKET|g0006', 1], ['k:name|BRACKET|g0007', 1]]);
    expect(match('Bracket', 1).candidates.slice(0, 2).map((each) => each.kind)).toEqual(['k:name|BRACKET|g0007', 'k:name|BRACKET|g0006']);
  });

  it('"GPU board": word for word a part inside the GPU module, so it is a question; the right board is third', () => {
    const found = match('GPU board', 1);
    expect(found).toMatchObject({ band: 'check', question: 'ROW_INSIDE_BUILT' });
    expect(found.candidates[0]).toMatchObject({ kind: 'k:in|built|pn|900-21010-0040|name|GPU-PCB|g0025', score: 1, inside: true });
    expect(listed(found).slice(0, 3)).toEqual(['GPU-PCB', '900-21010-0040_GPU-MODULE', 'GPU-BASEBOARD']);
    expect(found.candidates[2]?.score).toBeCloseTo(0.5 / 1.4 + 0.5 / 2, 5);
  });

  it.each([
    ['Screw M3 x 8', 4], // the standoff shares only the size; the M3x4 screw is capped at 0.30
    ['Network card cable', 1], // its last word is "cable": the network card is halved
    ['Case', 1],
    ['Corner air guide', 1],
    ['Thermal paste', 1],
    ['Orange tab at the front left corner', 1],
  ] as const)('"%s": no match, and nothing is suggested', (name, qty) => {
    expect(match(name, qty)).toEqual({ band: 'none', candidates: [], tie: false, question: 'ROW_NO_MATCH' });
  });

  it('the two brakes: a cable row on a part that is not a cable is halved; a cable part for a row with no cable word is braked', () => {
    const nic = kinds.find((kind) => kind.cad === 'MCX623106AN-CDAT_NIC-CARD');
    const harness = kinds.find((kind) => kind.cad === 'CABLE-FAN-HARNESS');
    if (!nic || !harness) throw new Error('kinds missing');
    // [network, card, cable] against [network, card]: (0.5 x 1.4/2.4 + 0.5) x 0.5.
    expect(kindScore(nameWords('Network card cable'), nic)).toBeCloseTo((0.5 * (1.4 / 2.4) + 0.5) * 0.5, 5);
    expect(kindScore(nameWords('Network card'), nic)).toBe(1);
    // [fan] against [cable, fan]: 0.75 x 0.7.
    expect(kindScore(nameWords('Fan'), harness)).toBeCloseTo(0.525, 5);
    expect(kindScore(nameWords('Fan cable'), harness)).toBe(1);
  });

  it('the "Name in the CAD file" cell: an exact product name, instance name or group name', () => {
    expect(match('Lid', 1, undefined, [], 'TOP-LID')).toMatchObject({ band: 'sure', candidates: [{ kind: 'k:name|TOP-LID|g0001', how: 'cad-name', score: 1 }] });
    expect(match('Whatever', 1, undefined, [], 'top lid').band).toBe('sure');
    expect(match('The tab', 1, undefined, [], 'orientation-tab').candidates[0]?.kind).toBe('k:name|ORIENTATION-TAB|g0009');
    // With or without its part number.
    expect(match('Fans', 6, undefined, [], 'FAN-0218L4_FAN-MODULE').candidates[0]?.kind).toBe('k:pn|FAN-0218L4');
    expect(match('Fans', 6, undefined, [], 'FAN-MODULE').candidates[0]?.kind).toBe('k:pn|FAN-0218L4');
    // A group name takes that sub-assembly as one ready-built piece.
    expect(match('Corner air guide', 1, undefined, [], 'AIR-DUCT-ASSY')).toMatchObject({ band: 'sure', candidates: [{ kind: 'g:standin-4u#0/air-duct#0', how: 'cad-name' }] });
    // Two kinds share the name BRACKET: the cell settles nothing, and the row goes on to its name.
    expect(match('Bracket', 2, undefined, [], 'BRACKET')).toMatchObject({ band: 'check', tie: true });
    // A cell that names nothing goes on to the other rules.
    expect(match('Lid', 1, undefined, [], 'NO-SUCH-NAME')).toMatchObject({ band: 'check', question: 'ROW_UNSURE' });
  });

  it('the vocabulary for the reader of a procedure is the part numbers of the model, as keys', () => {
    const { pnKeys } = vocabularyOf(kinds);
    expect(pnKeys).toContain('MS0304ZN');
    expect(pnKeys).toContain('90021010 0040'.replace(' ', ''));
    expect(new Set(pnKeys).size).toBe(pnKeys.length);
  });
});

/** A kind made up for a test: a loose part with these words. */
const fake = (id: string, words: string[], pieces = 1, more: Partial<Kind> = {}): Kind => ({
  id: `k:${id}`,
  level: 'part',
  cad: id.toUpperCase(),
  pn: null,
  names: [words],
  class: 'other' as PartClass,
  pieces: Array.from({ length: pieces }, (_, n) => `x#0/${id}-${n}#0`),
  partsOf: Array.from({ length: pieces }, (_, n) => [n]),
  inst: Array.from({ length: pieces }, () => null),
  inside: null,
  layer: 1,
  shape: 'g0000',
  ...more,
});
const among = (list: Kind[], name: string, qty?: number, pn?: string, aliases: readonly Alias[] = []): Match => matchLine(row(name, qty, pn), list, aliases, all);

describe('the thresholds, exactly', () => {
  // "Latch module" is [latch, module] (weight 1.4). Against [latch, module, m5] (weight 2): 0.5 x 1.4/1.4 + 0.5 x 1.4/2 = 0.85.
  const at85 = fake('latch-module-m5', ['latch', 'module', 'm5']);
  // Against [latch, module, door, kit] (weight 2.8): 0.5 + 0.5 x 1.4/2.8 = 0.75, a lead of exactly 0.10.
  const at75 = fake('latch-module-door-kit', ['latch', 'module', 'door', 'kit']);
  // Against [latch, module, door] (weight 2.4): 0.5 + 0.7/2.4 = 0.79, a lead of 0.06.
  const at79 = fake('latch-module-door', ['latch', 'module', 'door']);

  it('the numbers are the plan\'s', () => {
    expect([ACCEPT, REVIEW, LEAD]).toEqual([0.85, 0.5, 0.1]);
    expect(kindScore(['latch', 'module'], at85)).toBe(0.85);
    expect(kindScore(['latch', 'module'], at75)).toBe(0.75);
  });

  it('0.85 with nothing near is accepted; just under is not', () => {
    expect(among([at85], 'Latch module', 1)).toMatchObject({ band: 'sure', question: null });
    // [latch, module] against [latch, module, m5, kit] (weight 2.4): 0.5 + 0.7/2.4 = 0.79.
    expect(among([fake('latch-module-m5-kit', ['latch', 'module', 'm5', 'kit'])], 'Latch module', 1)).toMatchObject({ band: 'check', question: 'ROW_UNSURE' });
  });

  it('a lead of exactly 0.10 is enough; less is not', () => {
    expect(among([at85, at75], 'Latch module', 1)).toMatchObject({ band: 'sure' });
    expect(among([at85, at79], 'Latch module', 1)).toMatchObject({ band: 'check', question: 'ROW_UNSURE', tie: false });
    // The order the kinds stand in does not matter.
    expect(among([at79, at85], 'Latch module', 1).candidates[0]?.kind).toBe(at85.id);
  });

  it('0.50 is "Check this"; just under is "No match"', () => {
    // [rack, rail] against [rail, bracket]: 0.25 + 0.25.
    expect(among([fake('rail-bracket', ['rail', 'bracket'])], 'Rack rail', 1)).toMatchObject({ band: 'check' });
    // [rack, rail, kit] (weight 2.4) against [rail, bracket]: 0.5/2.4 + 0.25 = 0.46.
    expect(among([fake('rail-bracket', ['rail', 'bracket'])], 'Rack rail kit', 1)).toEqual({ band: 'none', candidates: [], tie: false, question: 'ROW_NO_MATCH' });
  });

  it('a tie at the top is "Check this", whatever the score', () => {
    const twins = [fake('latch-a', ['latch'], 2, { shape: 'g1' }), fake('latch-b', ['latch'], 1, { shape: 'g2' })];
    expect(among(twins, 'Latch', 2)).toMatchObject({ band: 'check', tie: true, question: 'ROW_UNSURE' });
    expect(among(twins, 'Latch', 2).candidates[0]?.kind).toBe('k:latch-a');
    expect(among(twins, 'Latch', 1).candidates[0]?.kind).toBe('k:latch-b');
  });

  it('the quantity backs an accept, and never moves a row across a band', () => {
    const three = fake('latch', ['latch'], 3);
    expect(among([three], 'Latch', 3).band).toBe('sure');
    // The quantity is wrong, or missing where the model has several: the name alone is not enough.
    expect(among([three], 'Latch', 2)).toMatchObject({ band: 'check', question: 'ROW_UNSURE' });
    expect(among([three], 'Latch')).toMatchObject({ band: 'check' });
    // One in the model and no quantity stated: backed.
    expect(among([fake('latch', ['latch'], 1)], 'Latch').band).toBe('sure');
    // A quantity that fits does not lift a weak name to "Check this", nor a middling one to accepted.
    expect(among([fake('rail-bracket', ['rail', 'bracket'], 2)], 'Rack rail kit', 2).band).toBe('none');
    expect(among([fake('rail-bracket', ['rail', 'bracket'], 2)], 'Rack rail', 2).band).toBe('check');
    // "Free" is what the caller says is not yet taken.
    expect(matchLine(row('Latch', 2), [three], [], () => 2).band).toBe('sure');
  });

  it('a name is never accepted for a part inside a ready-built piece', () => {
    expect(among([fake('latch', ['latch'], 1, { inside: 'k:built' })], 'Latch', 1)).toMatchObject({ band: 'check', question: 'ROW_INSIDE_BUILT' });
  });

  it('a name is never accepted when the row carries a number that is not the part\'s', () => {
    const numbered = fake('latch', ['latch'], 1, { pn: 'LAT-100200-A' });
    expect(among([numbered], 'Latch', 1, 'QQQ-777888-Z')).toMatchObject({ band: 'check', question: 'ROW_PN_NOT_FOUND' });
    expect(among([fake('latch', ['latch'], 1)], 'Latch', 1, 'QQQ-777888-Z')).toMatchObject({ band: 'check', question: 'ROW_PN_NOT_FOUND' });
    expect(among([numbered], 'Latch', 1, 'LAT-100200-A')).toMatchObject({ band: 'sure', candidates: [{ how: 'pn' }] });
  });

  it('a score does not move when other parts are added to the model', () => {
    const before = among([at85], 'Latch module', 1).candidates[0]?.score;
    const after = among([fake('door', ['door']), at85, fake('hinge', ['hinge', 'module'])], 'Latch module', 1).candidates.find((each) => each.kind === at85.id)?.score;
    expect(after).toBe(before);
  });
});

describe('a name the author matched before (an alias)', () => {
  const shroud: Alias = { said: 'air cover', from: 'name', to: { cad: 'AIR-SHROUD', shape: 'g0018' } };
  it('is accepted, tagged as such', () => {
    expect(match('Air cover', 1, undefined, [shroud])).toEqual({ band: 'sure', candidates: [{ kind: 'k:name|AIR-SHROUD|g0018', how: 'alias', score: 1, inside: false }], tie: false, question: null });
    expect(match('The air covers', undefined, undefined, [shroud]).band).toBe('sure');
    expect(match('Air cover plate', 1, undefined, [shroud]).band).not.toBe('sure');
  });

  it('by number: a row with the same number again', () => {
    const rails: Alias = { said: 'MCP29000053', from: 'pn', to: { cad: 'RAIL-BRACKET', shape: 'g0005' } };
    expect(match('Rail kit', 2, 'MCP-290-00053', [rails])).toMatchObject({ band: 'sure', candidates: [{ kind: 'k:name|RAIL-BRACKET|g0005', how: 'alias' }] });
  });

  it('is not used over a number that disagrees', () => {
    const fan: Alias = { said: 'blower', from: 'name', to: { pn: 'FAN-0218L4' } };
    expect(match('Blower', 6, undefined, [fan]).band).toBe('sure');
    // The row says another number, which is not in the model: the remembered name does not win over it.
    expect(match('Blower', 6, 'FAN-9999X9', [fan]).band).not.toBe('sure');
  });

  it('does not break a tie: after one "Bracket" is matched by hand, another "Bracket" row is still a tie', () => {
    const bracket: Alias = { said: 'bracket', from: 'name', to: { cad: 'BRACKET', shape: 'g0006' } };
    expect(match('Bracket', 1, undefined, [bracket])).toMatchObject({ band: 'check', tie: true, question: 'ROW_UNSURE' });
  });

  it('that points at nothing in this model is ignored', () => {
    expect(match('Air cover', 1, undefined, [{ said: 'air cover', from: 'name', to: { cad: 'NO-SUCH-PART' } }])).toMatchObject({ band: 'check', question: 'ROW_UNSURE' });
  });
});

/** The kind a set of parts is, when it is exactly the parts of one kind that can be accepted. */
function kindOfParts(list: readonly Kind[], indices: readonly number[]): Kind | null {
  const wanted = new Set(indices);
  return list.find((kind) => kind.inside === null && kind.partsOf.flat().some((part) => wanted.has(part))) ?? null;
}

/** Runs the 37 names of the hand-written guide, by name alone, against a model. */
function nameRun(model: PartsFile, names: { name: string; qty: number; parts: number[] }[]) {
  const list = kindsOf(model);
  const index = kindIndex(list);
  const out = { accepted: 0, wrong: [] as string[], check: 0, checkListed: 0, none: 0 };
  for (const each of names) {
    const found = matchLine(row(each.name, each.qty), list, [], all);
    const right = each.parts.length > 0 ? kindOfParts(list, each.parts) : null;
    if (found.band === 'sure') {
      out.accepted += 1;
      const got = index.byId.get(found.candidates[0]?.kind ?? '');
      // Right means: the accepted kind holds exactly the parts the hand-written name holds.
      const same = got !== undefined && JSON.stringify([...got.partsOf.flat()].sort((a, b) => a - b)) === JSON.stringify([...each.parts].sort((a, b) => a - b));
      if (!same) out.wrong.push(`${each.name} -> ${got?.cad ?? '?'}`);
    } else if (found.band === 'check') {
      out.check += 1;
      if (right && found.candidates.some((candidate) => candidate.kind === right.id)) out.checkListed += 1;
    } else out.none += 1;
  }
  return out;
}

describe('no wrong accept', () => {
  const partOfId = new Map(parts.parts.map((part, index) => [part.id, index]));
  const under = (id: string): number[] => parts.parts.map((part, index) => (part.id.startsWith(`${id}/`) ? index : -1)).filter((index) => index >= 0);
  const names = Object.values((guide as GuideFile).bindings).map((binding) => ({
    name: binding.name,
    qty: 'pieces' in binding ? binding.pieces.length : binding.noShape.qty,
    parts: 'pieces' in binding ? binding.pieces.flatMap((piece) => (typeof piece === 'string' ? [piece] : piece).flatMap((id) => (partOfId.has(id) ? [partOfId.get(id) ?? -1] : under(id)))) : [],
  }));

  it('the names of the hand-written guide, by name alone: every accept is right, and at least 8 in 10 of the "Check this" rows list the right part', () => {
    const run = nameRun(parts, names);
    process.stdout.write(`\nhand-written names by name alone: ${names.length} names; accepted ${run.accepted} (wrong ${run.wrong.length}); "Check this" ${run.check}, the right part listed in ${run.checkListed}; "No match" ${run.none}\n`);
    expect(run.wrong).toEqual([]);
    expect(run.accepted).toBeGreaterThan(0);
    expect(run.accepted + run.check + run.none).toBe(names.length);
    expect(run.checkListed / run.check).toBeGreaterThanOrEqual(0.8);
  });

  it('the stand-in with ten kinds renamed to near-duplicates: still no wrong accept', () => {
    // Each rename gives two different parts names that differ by a suffix, or makes a second part that is named like a first.
    const rename = new Map<number, string>();
    const set = (inst: string, name: string) => {
      const at = parts.parts.findIndex((part) => part.inst === inst);
      if (at < 0) throw new Error(`no part ${inst}`);
      rename.set(at, name);
    };
    set('gpu-support-left', 'BRACKET-L'); // 1
    set('gpu-support-right', 'BRACKET-R');
    set('drive-cage', 'FAN-CAGE-2'); // 2
    set('handle-left', 'LIFT-HANDLE-L'); // 3
    set('handle-right', 'LIFT-HANDLE-R');
    set('rail-left', 'RAIL-BRACKET-A'); // 4
    set('rail-right', 'RAIL-BRACKET-B');
    set('heatsink-0', 'HEATSINK-A'); // 5
    set('heatsink-1', 'HEATSINK-B');
    set('cpu-0', 'CPU-0'); // 6
    set('cpu-1', 'CPU-1');
    set('air-shroud', 'TOP-LID-INNER'); // 7
    set('psu-0', 'PSU-A'); // 8
    set('psu-1', 'PSU-A');
    set('psu-2', 'PSU-B');
    set('psu-3', 'PSU-B');
    set('orientation-tab', 'TOP-LID-TAB'); // 9
    set('fan-0', 'FAN-MODULE-LEFT'); // 10
    set('fan-1', 'FAN-MODULE-LEFT');
    set('fan-2', 'FAN-MODULE-LEFT');
    const twisted: PartsFile = { ...parts, parts: parts.parts.map((part, index) => (rename.has(index) ? { ...part, name: rename.get(index) ?? null, pn: null } : part)) };
    const run = nameRun(twisted, names);
    process.stdout.write(`near-duplicate names: accepted ${run.accepted} (wrong ${run.wrong.length}); "Check this" ${run.check}, the right part listed in ${run.checkListed}; "No match" ${run.none}\n`);
    expect(run.wrong).toEqual([]);
    // The renamed pairs are no longer one kind each, so none of their rows can be accepted by name.
    const list = kindsOf(twisted);
    for (const name of ['Lifting handle', 'Heatsink', 'Processor', 'Power supply', 'Fan', 'Rack rail']) {
      const each = names.find((entry) => entry.name === name);
      expect(matchLine(row(name, each?.qty), list, [], all).band, name).not.toBe('sure');
    }
  });

  const holdout = resolve(process.cwd(), 'fixtures', 'standin-4u', 'instructions', 'holdout-names.csv');
  it.skipIf(!existsSync(holdout))('holdout-names.csv (30 names written by someone who has not seen the CAD names): no wrong accept. SKIPPED until a person provides the file', () => {
    const grid = csvToGrid(readFileSync(holdout, 'utf8'));
    let wrong = 0;
    let accepted = 0;
    let listedRight = 0;
    let checks = 0;
    for (const cells of grid.cells.slice(1)) {
      const [name, qty, meant] = cells.map((cell) => cell.text);
      if (!name) continue;
      const found = matchLine(row(name, qty ? Number(qty) : undefined), kinds, [], all);
      const got = cad(found.candidates[0]?.kind);
      if (found.band === 'sure') {
        accepted += 1;
        if (got !== meant) wrong += 1;
      } else if (found.band === 'check') {
        checks += 1;
        if (listed(found).includes(meant ?? '')) listedRight += 1;
      }
    }
    process.stdout.write(`holdout names: accepted ${accepted} (wrong ${wrong}); "Check this" ${checks}, the right part listed in ${listedRight}\n`);
    expect(wrong).toBe(0);
  });
});
