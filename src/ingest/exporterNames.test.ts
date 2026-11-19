// A purchasing list against the names a mainstream CAD exporter writes: a version on every product
// name (" v7"), ":1" on every instance, the vendor's part number inside the name and no part number
// the converter recognises. The names are made up but shaped like a real export.
//
// What the eight rows found before this was handled (measured on this file):
//   EF50151BX-1B000-A99 / Blower fan 50 mm / 2   No match
//   1282.1200 / Light guide / 5                  No match
//   GN 425-8-88-BT / Handle / 1                  No match
//   DIN 7985 M4x18 / 4                           No match
//   DIN 7985 M4x8 / 2                            No match
//   ISO 7046-2 M2.5x8 / 8                        No match (and its words were iso, m2, 5x8: the size was lost)
//   Top cover / 1                                Check this, the top cover offered alone
//   Front panel / 1                              Check this, the front panel first, the back panel second
// And "Countersunk screw M2.5 x 10" scored the same on the M2.5 x 8 screw as on its own (0.655):
// M2.5 x 8 and M2.5 x 10 had the same words.
import { describe, expect, it } from 'vitest';
import { whyWords } from '../author/words';
import { standin } from '../guide/testfiles';
import type { PartClass, PartEntry, PartsFile } from '../schema/parts';
import type { IntakeLine, Said } from './intake';
import { kindsOf, type Kind } from './kinds';
import { kindScore, matchLine, type Match } from './match';
import { nameWords, withoutExporterEnding } from './names';
import { isStandardNumber, pnInName, pnWholeInName } from './partNumber';

const template = standin().parts;

/** Products in the order they stand in the file: name, how many, class (as the converter gave them). */
const products: [string, number, PartClass][] = [
  ['cots_Northwind_EF50151BX-1B000-A99 v7', 2, 'other'],
  ['cots_Kestrel_1282.1200 v6', 5, 'fastener'],
  ['cots_Alder-Brandt_GN_425-8-88-BT v4', 1, 'other'],
  ['Raised Cheese Head Screw DIN 7985 - M4 x 8 - H Steel 4.6 Plain v1', 2, 'fastener'],
  ['Raised Cheese Head Screw DIN 7985 - M4 x 18 - H Steel 4.6 Plain v1', 4, 'fastener'],
  ['Countersunk Head Screw DIN EN ISO 7046-2 - M2.5 x 8 - H Steel 4.6 Plain v1', 8, 'fastener'],
  ['Countersunk Head Screw DIN EN ISO 7046-2 - M2.5 x 10 - H Steel 4.6 Plain v1', 7, 'fastener'],
  ['cnc_milled_top_cover_al', 1, 'sheet'],
  ['cnc_milled_front_panel_al', 1, 'other'],
  ['cnc_milled_back_panel_al', 1, 'other'],
  ['3d_printed_fan_shroud_pc', 1, 'module'],
];

/** A parts file with these products, one shape each, every instance named as the exporter names it ("…v7:1"). */
function exported(list: readonly [string, number, PartClass][]): PartsFile {
  const parts: PartEntry[] = [];
  const box: PartEntry['bbox'] = [
    [0, 0, 0],
    [1, 1, 1],
  ];
  list.forEach(([name, count, kind], at) => {
    const g = `g${String(at + 1).padStart(4, '0')}`;
    for (let n = 1; n <= count; n++) {
      const inst = `${name}:${n}`;
      parts.push({ id: `enclosure#0/${inst.replace(/[^A-Za-z0-9]+/g, '-')}#0`, name, inst, pn: null, parent: null, g, m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], colour: null, class: kind, bbox: box, mirrored: false });
    }
  });
  return { ...template, parts, groups: [] };
}

const said = <T>(value: T): Said<T> => ({ value, at: { place: 'a test', text: String(value) }, rule: 'test' });
const row = (pn: string, name: string, qty: number, cadName?: string): Pick<IntakeLine, 'pn' | 'name' | 'cadName' | 'qty'> => ({
  ...(pn !== '' ? { pn: said(pn) } : {}),
  name: said(name),
  qty: said(qty),
  ...(cadName !== undefined ? { cadName: said(cadName) } : {}),
});
const all = (kind: Kind): number => kind.pieces.length;

const kinds = kindsOf(exported(products));
const cadOf = (list: readonly Kind[], id: string | undefined): string | null => list.find((kind) => kind.id === id)?.cad ?? null;
const run = (list: readonly Kind[], pn: string, name: string, qty: number, cadName?: string): Match => matchLine(row(pn, name, qty, cadName), list, [], all);
const offered = (list: readonly Kind[], found: Match): (string | null)[] => found.candidates.map((each) => cadOf(list, each.kind));

describe('a purchasing list against exporter names', () => {
  it.each([
    ['EF50151BX-1B000-A99', 'Blower fan 50 mm', 2, 'cots_Northwind_EF50151BX-1B000-A99 v7'],
    ['1282.1200', 'Light guide', 5, 'cots_Kestrel_1282.1200 v6'],
    ['GN 425-8-88-BT', 'Handle', 1, 'cots_Alder-Brandt_GN_425-8-88-BT v4'],
  ] as const)('%s, written inside one product name: accepted, and it says the number was found in the name', (pn, name, qty, expected) => {
    const found = run(kinds, pn, name, qty);
    expect(found).toMatchObject({ band: 'sure', question: null, candidates: [{ how: 'pn-name', score: 1, inside: false }] });
    expect(offered(kinds, found)).toEqual([expected]);
  });

  it.each([
    ['DIN 7985 M4x18', 4],
    ['DIN 7985 M4x8', 2],
    ['ISO 7046-2 M2.5x8', 8],
  ] as const)('"%s" with no "screw" in it: left for review, never a screw of another size', (name, qty) => {
    // Too few of its words are in the CAD name to offer anything; a wrong screw would be worse.
    expect(run(kinds, '', name, qty).band).toBe('none');
  });

  it('"Top cover" and "Front panel": the part is offered first, for review', () => {
    const top = run(kinds, '', 'Top cover', 1);
    expect(top).toMatchObject({ band: 'check', question: 'ROW_UNSURE' });
    expect(offered(kinds, top)).toEqual(['cnc_milled_top_cover_al']);
    const front = run(kinds, '', 'Front panel', 1);
    expect(front).toMatchObject({ band: 'check', question: 'ROW_UNSURE' });
    expect(offered(kinds, front)[0]).toBe('cnc_milled_front_panel_al');
  });

  it('sizes must agree exactly, with or without spaces around the x', () => {
    const screw = (size: string) => kinds.find((kind) => kind.cad?.includes(`- ${size} -`));
    const score = (name: string, size: string): number => {
      const kind = screw(size);
      if (!kind) throw new Error(`no screw ${size}`);
      return kindScore(nameWords(name), kind);
    };
    expect(nameWords('ISO 7046-2 M2.5x8')).toEqual(['iso', 'm2.5x8']);
    expect(nameWords('M2.5 x 8 mm')).toEqual(nameWords('m2.5x8'));
    for (const [name, right, wrong] of [
      ['Cheese head screw M4 x 18', 'M4 x 18', 'M4 x 8'],
      ['Cheese head screw M4x8', 'M4 x 8', 'M4 x 18'],
      ['Countersunk screw M2.5 x 8', 'M2.5 x 8', 'M2.5 x 10'],
      ['Countersunk screw M2.5x10', 'M2.5 x 10', 'M2.5 x 8'],
    ] as const) {
      expect(score(name, wrong), `${name} on ${wrong}`).toBeLessThanOrEqual(0.3);
      expect(score(name, right), `${name} on ${right}`).toBeGreaterThan(0.5);
      // The right size first; another size may be listed below it (capped at 0.30), never first and never accepted.
      for (const qty of [0, screw(right)?.pieces.length ?? 0, screw(wrong)?.pieces.length ?? 0]) {
        const found = run(kinds, '', name, qty);
        expect(offered(kinds, found)[0], name).toBe(screw(right)?.cad);
        if (found.band === 'sure') expect(offered(kinds, found)[0]).toBe(screw(right)?.cad);
      }
    }
  });

  it("the exporter's endings are not part of a name", () => {
    expect(withoutExporterEnding('cots_Kestrel_1282.1200 v6')).toBe('cots_Kestrel_1282.1200');
    expect(withoutExporterEnding('cots_Kestrel_1282.1200 v6:3')).toBe('cots_Kestrel_1282.1200');
    expect(withoutExporterEnding('Engine V8')).toBe('Engine V8');
    // Not among the words a name is scored by.
    for (const kind of kinds) for (const list of kind.names) expect(list.some((word) => /^v\d+$/.test(word)), kind.cad ?? '').toBe(false);
    // And a "Name in the CAD file" cell without them finds the part.
    expect(run(kinds, '', 'Light guide', 5, 'cots_Kestrel_1282.1200')).toMatchObject({ band: 'sure', candidates: [{ how: 'cad-name' }] });
    expect(offered(kinds, run(kinds, '', 'Light guide', 1, 'cots_Kestrel_1282.1200 v6:3'))).toEqual(['cots_Kestrel_1282.1200 v6']);
  });

  it('a number held by two different products: a tie for the author, nothing guessed', () => {
    const twice = kindsOf(exported([...products, ['cots_Kestrel_1282.1200_long v2', 3, 'fastener']]));
    const found = run(twice, '1282.1200', 'Light guide', 5);
    expect(found).toMatchObject({ band: 'check', question: 'ROW_UNSURE', tie: true });
    expect(found.candidates.map((each) => each.how)).toEqual(['pn-name', 'pn-name']);
    expect(offered(twice, found)).toEqual(['cots_Kestrel_1282.1200 v6', 'cots_Kestrel_1282.1200_long v2']);
  });

  it('a number is found only whole, and only when it is long enough to mean something', () => {
    expect(pnInName('GN 425-8-88-BT', 'cots_Alder-Brandt_GN_425-8-88-BT')).toBe(true);
    expect(pnInName('gn425-8-88-bt', 'cots_Alder-Brandt_GN_425-8-88-BT')).toBe(false); // its pieces differ
    expect(pnInName('1282.1200', 'cots_Kestrel_1282.1200')).toBe(true);
    expect(pnInName('1282-1200', 'cots_Kestrel_1282.1200')).toBe(true);
    expect(pnInName('1282.1200', 'cots_Kestrel_11282.12001')).toBe(false);
    expect(pnInName('1282.1200', 'cots_Kestrel_1282.1200A')).toBe(false);
    expect(pnInName('P/N: 1282.1200', 'cots_Kestrel_1282.1200')).toBe(true);
    expect(pnInName('8', 'Screw M4 x 8')).toBe(false);
    expect(pnInName('BLOWER-FAN', 'cots_BLOWER-FAN')).toBe(false); // no digit: a name, not a number
    // A row whose number is in no name is still "not in the model".
    expect(run(kinds, '11282.12001', 'Light guide', 5).question).not.toBe(null);
  });

  it.each([
    ['EF50151BX', 'Blower fan 50 mm', 2, 'cots_Northwind_EF50151BX-1B000-A99 v7'],
    ['EF50151BX-1B000', 'Blower fan 50 mm', 2, 'cots_Northwind_EF50151BX-1B000-A99 v7'],
    ['425-8-88', 'Handle', 1, 'cots_Alder-Brandt_GN_425-8-88-BT v4'],
  ] as const)('%s, only part of the number in the name: the author checks it, that part offered first', (pn, name, qty, expected) => {
    const found = run(kinds, pn, name, qty);
    expect(found).toMatchObject({ band: 'check', question: 'ROW_UNSURE', tie: false });
    expect(found.candidates[0]).toMatchObject({ how: 'pn-name', inside: false });
    expect(offered(kinds, found)[0]).toBe(expected);
  });

  it('a standard in the part number column, the model holding one screw of that standard: the author checks it, never accepted', () => {
    const only = (name: string) => kindsOf(exported([[name, 4, 'fastener'], ['cnc_milled_top_cover_al', 1, 'sheet']]));
    const ten = only('Countersunk Head Screw DIN EN ISO 7046-2 - M2.5 x 10 - H Steel 4.6 Plain v1');
    const eighteen = only('Raised Cheese Head Screw DIN 7985 - M4 x 18 - H Steel 4.6 Plain v1');
    for (const [list, pn, name, expected] of [
      [ten, 'ISO 7046-2', 'Countersunk screw M2.5 x 8', 'Countersunk Head Screw DIN EN ISO 7046-2 - M2.5 x 10 - H Steel 4.6 Plain v1'],
      [eighteen, 'DIN 7985', 'Cheese head screw M4x8', 'Raised Cheese Head Screw DIN 7985 - M4 x 18 - H Steel 4.6 Plain v1'],
      [eighteen, 'DIN 7985', 'Screw', 'Raised Cheese Head Screw DIN 7985 - M4 x 18 - H Steel 4.6 Plain v1'],
      [eighteen, 'DIN 7985', 'M4x18', 'Raised Cheese Head Screw DIN 7985 - M4 x 18 - H Steel 4.6 Plain v1'],
    ] as const) {
      const found = run(list, pn, name, 4);
      expect(found, `${pn} ${name}`).toMatchObject({ band: 'check', question: 'ROW_UNSURE' });
      expect(offered(list, found)[0], `${pn} ${name}`).toBe(expected);
    }
  });

  it('a whole vendor number in the name, but the row names another size: the author checks it', () => {
    const list = kindsOf(exported([['cots_Kestrel_KX-20417_M3x8 v2', 6, 'fastener'], ['cnc_milled_top_cover_al', 1, 'sheet']]));
    const other = run(list, 'KX-20417', 'Screw M3x6', 6);
    expect(other).toMatchObject({ band: 'check', question: 'ROW_UNSURE' });
    expect(offered(list, other)[0]).toBe('cots_Kestrel_KX-20417_M3x8 v2');
    // The same size, or no size on the row: accepted.
    expect(run(list, 'KX-20417', 'Screw M3x8', 6)).toMatchObject({ band: 'sure', candidates: [{ how: 'pn-name' }] });
    expect(run(list, 'KX-20417', 'Screw', 6)).toMatchObject({ band: 'sure', candidates: [{ how: 'pn-name' }] });
  });

  it('whole means nothing but a space, an underscore or an end on either side', () => {
    const fan = 'cots_Northwind_EF50151BX-1B000-A99';
    expect(pnWholeInName('EF50151BX-1B000-A99', fan)).toBe(true);
    expect(pnWholeInName('EF50151BX', fan)).toBe(false);
    expect(pnWholeInName('EF50151BX-1B000', fan)).toBe(false);
    expect(pnWholeInName('1B000-A99', fan)).toBe(false);
    expect(pnWholeInName('1282.1200', 'cots_Kestrel_1282.1200')).toBe(true);
    expect(pnWholeInName('1282.1200', 'Holder 1282.1200 long')).toBe(true);
    // The row writes a space inside its number where the name has an underscore: still the whole number.
    expect(pnWholeInName('GN 425-8-88-BT', 'cots_Alder-Brandt_GN_425-8-88-BT')).toBe(true);
    expect(pnWholeInName('GN 425-8-88-BT', 'cots_Alder-Brandt GN 425-8-88-BT')).toBe(true);
    expect(pnWholeInName('425-8-88', 'cots_Alder-Brandt_GN_425-8-88-BT')).toBe(false);
    expect(pnWholeInName('GN 425-8-88', 'cots_Alder-Brandt_GN_425-8-88-BT')).toBe(false);
    expect(pnWholeInName('GN 425-8-88-BT', 'cots_Alder-Brandt-GN_425-8-88-BT')).toBe(false);
  });

  it('a standard names a family of parts, not one part', () => {
    for (const pn of ['ISO 7046-2', 'DIN 7985', 'DIN EN ISO 7046-2', 'din912', 'EN 10088', 'IEC 60320', 'P/N: ISO 4762', 'ASME 18.6', 'JIS 1176', 'BS 4168', 'ANSI 18.3']) expect(isStandardNumber(pn), pn).toBe(true);
    // (Only a standard's name followed by digits: "ANSI B18.3" is not caught, and a longer word is not a standard's name.)
    for (const pn of ['EF50151BX', 'ISOL-1234', 'GN 425-8-88-BT', '1282.1200', 'ENC-2201', 'ANSI B18.3', 'BSX-100']) expect(isStandardNumber(pn), pn).toBe(false);
  });

  it('the reason says the number was found in the name', () => {
    expect(whyWords('pn-name', 'all', undefined, null)).toBe('the part number is written in the CAD name');
  });
});
