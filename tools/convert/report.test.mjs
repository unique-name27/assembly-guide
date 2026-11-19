import { describe, expect, it } from 'vitest';
import { BLOWN_SIZE_LIMIT, BLOWN_WHOLE_LIMIT, GLB_BYTE_LIMIT, TRI_LIMIT, buildReport, closestId, closestIds, formatReport, setInWords, worstLevel } from './report.mjs';

const part = (id, extra = {}) => ({ id, name: 'PART', g: 'g0000', colour: '#808080', mirrored: false, ...extra });
const geo = (g, extra = {}) => ({ g, shape: g.replace(/m$/, ''), name: 'PART', tris: 100, uses: 1, trisOriginal: 100, trisWelded: 100, cap: 300, ...extra });

/** A healthy bundle; each test overrides the one fact it is about. */
function facts(overrides = {}) {
  return {
    id: 'demo',
    complete: true,
    shapes: { done: 2, total: 2 },
    pendingIds: [],
    emptyIds: [],
    assemblyDiagonal: 800,
    parts: [part('root#0/a#0', { name: 'A', g: 'g0000' }), part('root#0/b#0', { name: 'B', g: 'g0001' })],
    geos: [geo('g0000', { name: 'A' }), geo('g0001', { name: 'B' })],
    duplicateIds: [],
    glbBytes: 1024,
    explode: { baseId: 'root#0/a#0', layers: 1, units: 0, fallbackIds: [], sizeRatio: [1, 1.2, 2.4], gap: 12 },
    ...overrides,
  };
}

const find = (report, code) => report.checks.find((c) => c.code === code);
const levelOf = (report, code) => find(report, code).level;

describe('worstLevel', () => {
  it('rolls up to the worst level present', () => {
    expect(worstLevel([])).toBe('pass');
    expect(worstLevel([{ level: 'pass' }, { level: 'pass' }])).toBe('pass');
    expect(worstLevel([{ level: 'pass' }, { level: 'warn' }, { level: 'pass' }])).toBe('warn');
    expect(worstLevel([{ level: 'warn' }, { level: 'fail' }, { level: 'pass' }])).toBe('fail');
    expect(worstLevel([{ level: 'fail' }, { level: 'warn' }])).toBe('fail');
  });
});

describe('buildReport', () => {
  it('passes a healthy bundle and lists every check', () => {
    const report = buildReport(facts());
    expect(report.v).toBe(1);
    expect(report.id).toBe('demo');
    expect(report.result).toBe('pass');
    expect(report.checks.map((c) => c.code)).toEqual([
      'NO_PARTS', 'UNITS_SUSPECT', 'NAME_MISSING', 'NAME_DUPLICATE', 'MIRRORED_BAKED', 'NO_COLOUR', 'TRI_BUDGET', 'SIZE_BUDGET', 'EMPTY_GEOMETRY', 'MESH_INCOMPLETE', 'EMPTY_GROUP', 'ID_COLLISION', 'INCOMPLETE', 'SIMPLIFIED',
      'EXPLODE_FALLBACK', 'EXPLODE_BASE', 'EXPLODE_UNITS', 'EXPLODE_SPREAD',
    ]);
    expect(report.checks.every((c) => c.level === 'pass' && c.message.length > 10)).toBe(true);
    expect(report.budgets).toEqual({ tris: { used: 200, limit: TRI_LIMIT }, glbBytes: { used: 1024, limit: GLB_BYTE_LIMIT } });
  });

  it('fails a file with no parts at all, so an empty result can never replace a working guide', () => {
    const report = buildReport(facts({ parts: [], geos: [], assemblyDiagonal: 0, explode: { baseId: null, layers: 0, units: 0, fallbackIds: [], sizeRatio: [1, 1, 1], gap: 0 } }));
    expect(report.result).toBe('fail');
    expect(find(report, 'NO_PARTS')).toMatchObject({ level: 'fail' });
    expect(find(report, 'NO_PARTS').message).toContain('no parts with a shape to show');
    expect(find(report, 'NO_PARTS').message).toContain('convert again');
    // Nothing to say about a blow-up of nothing.
    expect(find(report, 'EXPLODE_FALLBACK')).toBe(undefined);
    expect(find(buildReport(facts()), 'NO_PARTS')).toMatchObject({ level: 'pass', message: 'The guide shows 2 parts.' });
  });

  it('warns, with the ids, about parts that are boxed in and were simply lifted straight up', () => {
    const one = find(buildReport(facts({ explode: { baseId: 'root#0/a#0', layers: 3, units: 0, fallbackIds: ['root#0/b#0'], sizeRatio: [1, 1, 2], gap: 12 } })), 'EXPLODE_FALLBACK');
    expect(one.level).toBe('warn');
    expect(one.message).toMatch(/^1 part is boxed in: whichever way it goes, something that never comes off is in the way/);
    expect(one.message).toContain('lifted straight up');
    expect(one.data).toEqual({ ids: ['root#0/b#0'], layers: 3, base: 'root#0/a#0', baseParts: 1, movesAsOnePiece: 0, pastALip: [] });
    const two = find(buildReport(facts({ explode: { baseId: 'root#0/a#0', layers: 3, units: 0, fallbackIds: ['root#0/b#0', 'root#0/c#0'], sizeRatio: [1, 1, 2], gap: 12 } })), 'EXPLODE_FALLBACK');
    expect(two.message).toMatch(/^2 parts are boxed in: whichever way they go/);
    expect(formatReport(buildReport(facts({ explode: { baseId: 'root#0/a#0', layers: 3, units: 0, fallbackIds: ['root#0/b#0'], sizeRatio: [1, 1, 2], gap: 12 } }))).join('\n')).toContain('          - root#0/b#0');
  });

  it('says how many rounds the blow-up takes when every part has a way out, and says so for a single part', () => {
    expect(find(buildReport(facts({ explode: { baseId: 'root#0/a#0', layers: 8, units: 8, fallbackIds: [], sizeRatio: [1, 1, 2], gap: 12 } })), 'EXPLODE_FALLBACK')).toMatchObject({ level: 'pass', data: { ids: [], layers: 8, movesAsOnePiece: 8 } });
    expect(find(buildReport(facts({ explode: { baseId: 'root#0/a#0', layers: 8, units: 8, fallbackIds: [], sizeRatio: [1, 1, 2], gap: 12 } })), 'EXPLODE_FALLBACK').message).toContain('come off in 8 rounds');
    expect(find(buildReport(facts({ explode: { baseId: 'root#0/a#0', layers: 0, units: 0, fallbackIds: [], sizeRatio: [1, 1, 1], gap: 12 } })), 'EXPLODE_FALLBACK').message).toBe('There is only one part, so there is nothing to blow apart.');
  });

  it('warns when the blown-up model spreads past the limit, and only then', () => {
    const tight = find(buildReport(facts({ explode: { baseId: 'root#0/a#0', layers: 2, units: 0, fallbackIds: [], sizeRatio: [1.1, 1.5, BLOWN_SIZE_LIMIT], gap: 12 } })), 'EXPLODE_SPREAD');
    expect(tight).toMatchObject({ level: 'pass', data: { sizeRatio: [1.1, 1.5, BLOWN_SIZE_LIMIT], limit: BLOWN_SIZE_LIMIT, gapMm: 12 } });
    const wide = find(buildReport(facts({ explode: { baseId: 'root#0/a#0', layers: 2, units: 0, fallbackIds: [], sizeRatio: [1.1, 4.26, 2], gap: 12 } })), 'EXPLODE_SPREAD');
    expect(wide.level).toBe('warn');
    expect(wide.message).toContain('4.3 times its assembled size');
  });

  it('judges a flat model against its longest side: the thin direction may stretch well past three times itself', () => {
    const blowUp = (sizeRatio) => ({ baseId: 'root#0/a#0', layers: 7, units: 0, fallbackIds: [], sizeRatio, gap: 56 });
    // 448 x 800 x 176 mm, stacked along its 176 mm: 4.557 times that is 802 mm, about the model's own length.
    const flat = find(buildReport(facts({ assemblySize: [448, 800, 176], explode: blowUp([1.5, 1.763, 4.557]) })), 'EXPLODE_SPREAD');
    expect(flat.level).toBe('pass');
    expect(flat.message).toContain('measures about 672 x 1,410 x 802 mm, with about 56 mm of air between stacked parts');
    expect(flat.data).toMatchObject({ limit: BLOWN_SIZE_LIMIT, wholeLimit: BLOWN_WHOLE_LIMIT, blownSizeMm: [672, 1410, 802], longestSideMm: 800, gapMm: 56 });
    // The limit for that direction is 1.35 x 800 = 1,080 mm, which is 6.136 times 176.
    expect(find(buildReport(facts({ assemblySize: [448, 800, 176], explode: blowUp([1.5, 1.763, 6.13]) })), 'EXPLODE_SPREAD').level).toBe('pass');
    const tall = find(buildReport(facts({ assemblySize: [448, 800, 176], explode: blowUp([1.5, 1.763, 6.2]) })), 'EXPLODE_SPREAD');
    expect(tall.level).toBe('warn');
    expect(tall.message).toContain('further than reads well on screen');
    // The long direction is still held to 3.25 times its own size.
    expect(find(buildReport(facts({ assemblySize: [448, 800, 176], explode: blowUp([1.5, 3.3, 2]) })), 'EXPLODE_SPREAD').level).toBe('warn');
    expect(find(buildReport(facts({ assemblySize: [448, 800, 176], explode: blowUp([1.5, 3.2, 2]) })), 'EXPLODE_SPREAD').level).toBe('pass');
  });

  it('names the base it picked, so that a wrong pick is seen, and says when the base was declared', () => {
    const picked = find(buildReport(facts()), 'EXPLODE_BASE');
    expect(picked.level).toBe('pass');
    expect(picked.message).toContain('is "A" (root#0/a#0)');
    expect(picked.message).toContain('name them under "base" in a hints file');
    expect(picked.data).toEqual({ ids: ['root#0/a#0'], source: 'auto' });
    const declared = find(buildReport(facts({ explode: { baseId: 'root#0/a#0', baseIds: ['root#0/a#0', 'root#0/b#0'], baseSource: 'author', layers: 1, units: 0, fallbackIds: [], sizeRatio: [1, 1, 2], gap: 12 } })), 'EXPLODE_BASE');
    expect(declared.message).toBe('The base is the 2 parts named in the hints file: they stay put and everything else is taken off them.');
    const unnamed = find(buildReport(facts({ parts: [part('root#0/unnamed-12ab34#0', { name: null }), part('root#0/b#0', { name: 'B', g: 'g0001' })], explode: { baseId: 'root#0/unnamed-12ab34#0', layers: 1, units: 0, fallbackIds: [], sizeRatio: [1, 1, 2], gap: 12 } })), 'EXPLODE_BASE');
    expect(unnamed.message).toContain('is a part without a name (root#0/unnamed-12ab34#0)');
  });

  it('warns when parts come off downwards: the base may be missing its floor', () => {
    const blowUp = (extra) => ({ baseId: 'root#0/a#0', layers: 2, units: 0, fallbackIds: [], sizeRatio: [1, 1, 2], gap: 12, ...extra });
    const leaving = (downIds) => ({ moving: 1, up: 0, otherUp: 0, otherName: '+Y', downIds });
    // The base was named in a hints file.
    const declared = find(buildReport(facts({ explode: blowUp({ baseSource: 'author', leaving: leaving(['root#0/b#0']) }) })), 'EXPLODE_BASE');
    expect(declared.level).toBe('warn');
    expect(declared.message).toMatch(/^1 part comes off downwards\. Check that the base named in the hints file includes the floor/);
    expect(declared.message).toContain('fitted from below');
    expect(declared.data).toEqual({ ids: ['root#0/b#0'], baseIds: ['root#0/a#0'], source: 'author' });
    // No hints file: the base was picked by the converter.
    const picked = buildReport(facts({ parts: [part('root#0/a#0', { name: 'A' }), part('root#0/b#0', { name: 'B', g: 'g0001' }), part('root#0/c#0', { name: 'C', g: 'g0001' })], explode: blowUp({ leaving: leaving(['root#0/b#0', 'root#0/c#0']) }) }));
    const auto = find(picked, 'EXPLODE_BASE');
    expect(auto.level).toBe('warn');
    expect(auto.message).toMatch(/^2 parts come off downwards\. The base was picked automatically \("A", root#0\/a#0\) and may not be the floor of the model\./);
    expect(auto.message).toContain('under "base" in a hints file and convert again');
    expect(picked.result).toBe('warn');
    // The parts are listed under the warning.
    expect(formatReport(picked).join('\n')).toContain('          - root#0/c#0');
    // Nothing comes off downwards: no warning, with or without the list.
    expect(find(buildReport(facts({ explode: blowUp({ leaving: leaving([]) }) })), 'EXPLODE_BASE').level).toBe('pass');
    expect(find(buildReport(facts({ explode: blowUp({ baseSource: 'author', leaving: leaving([]) }) })), 'EXPLODE_BASE').level).toBe('pass');
    expect(find(buildReport(facts()), 'EXPLODE_BASE').level).toBe('pass');
  });

  it('says when a cover was lifted further than the rest, so that what it covered can be seen', () => {
    const blowUp = (extra) => ({ baseId: 'root#0/a#0', layers: 7, units: 0, fallbackIds: [], sizeRatio: [1.5, 1.763, 5.78], gap: 56, ...extra });
    const lid = find(buildReport(facts({ assemblySize: [448, 800, 176], explode: blowUp({ coverIds: ['root#0/b#0'], coverAir: 369.204 }) })), 'EXPLODE_SPREAD');
    expect(lid.level).toBe('pass');
    expect(lid.message).toContain('with about 56 mm of air between stacked parts. The cover ("B") is lifted about 369 mm clear of the parts under it, so that those can be seen from the side.');
    expect(lid.data).toMatchObject({ coverIds: ['root#0/b#0'], coverAirMm: 369.204, blownSizeMm: [672, 1410, 1017] });
    // A cover that got no more than the gap is not worth a sentence.
    const plain = find(buildReport(facts({ assemblySize: [448, 800, 176], explode: blowUp({ coverIds: ['root#0/b#0'], coverAir: 56 }) })), 'EXPLODE_SPREAD');
    expect(plain.message).not.toContain('cover');
    expect(plain.data.coverIds).toBe(undefined);
  });

  it('speaks of a cover made of several parts as one cover, named after its largest part', () => {
    const blowUp = (extra) => ({ baseId: 'root#0/a#0', layers: 4, units: 1, fallbackIds: [], sizeRatio: [1.2, 1.5, 2], gap: 15, ...extra });
    const coverIds = ['root#0/b#0', ...Array.from({ length: 7 }, (_, i) => `root#0/fan-${i}#0`)];
    const unit = find(buildReport(facts({ assemblySize: [200, 110, 70], explode: blowUp({ coverIds, coverSets: [{ ids: coverIds, largestId: 'root#0/b#0' }], coverAir: 93.4 }) })), 'EXPLODE_SPREAD');
    expect(unit.message).toContain('The cover ("B" and the 7 parts that move with it) is lifted about 93 mm clear of the parts under it, so that those can be seen from the side.');
    expect(unit.message).not.toContain('8 covers');
    // Two covers are still two.
    const two = find(buildReport(facts({ assemblySize: [200, 110, 70], explode: blowUp({ coverIds: ['root#0/a#0', 'root#0/b#0'], coverSets: [{ ids: ['root#0/a#0'], largestId: 'root#0/a#0' }, { ids: ['root#0/b#0'], largestId: 'root#0/b#0' }], coverAir: 93.4 }) })), 'EXPLODE_SPREAD');
    expect(two.message).toContain('2 covers are each lifted about 93 mm clear of the parts under them');
    // One other part: "moves", not "move".
    const pair = find(buildReport(facts({ assemblySize: [200, 110, 70], explode: blowUp({ coverIds: ['root#0/a#0', 'root#0/b#0'], coverSets: [{ ids: ['root#0/a#0', 'root#0/b#0'], largestId: 'root#0/a#0' }], coverAir: 93.4 }) })), 'EXPLODE_SPREAD');
    expect(pair.message).toContain('The cover ("A" and the one part that moves with it) is lifted');
  });

  it('suggests a set fastened from the inside as one piece, by name, and only when there is a suggestion', () => {
    const rows = [
      part('root#0/base#0', { name: 'tray', class: 'sheet' }),
      part('root#0/lid#0', { name: 'top cover', class: 'sheet' }),
      part('root#0/fan-1#0', { name: 'cots_Vendor_FAN50 v7', class: 'module' }),
      part('root#0/fan-2#0', { name: 'cots_Vendor_FAN50 v7', class: 'module' }),
      ...[1, 2, 3, 4].map((i) => part(`root#0/screw-${i}#0`, { name: 'M4 x 18 screw', class: 'fastener' })),
    ];
    const set = ['root#0/lid#0', 'root#0/fan-1#0', 'root#0/fan-2#0', 'root#0/screw-1#0', 'root#0/screw-2#0', 'root#0/screw-3#0', 'root#0/screw-4#0'];
    const blowUp = (extra) => ({ baseId: 'root#0/base#0', layers: 5, units: 0, fallbackIds: ['root#0/lid#0', 'root#0/screw-1#0', 'root#0/screw-2#0', 'root#0/screw-3#0'], sizeRatio: [1, 1, 2], gap: 12, ...extra });
    const report = buildReport(facts({ parts: rows, explode: blowUp({ suggestedUnits: [set] }) }));
    const check = find(report, 'EXPLODE_UNITS_SUGGESTED');
    expect(check.level).toBe('warn');
    expect(check.message).toBe(
      '3 of the boxed-in parts are screws or similar fasteners that sit on the inside of a part that could come off, so they cannot be taken out while the product is closed. That usually means the set below is put together first and fitted as one piece. The set is "top cover", 2 x "cots_Vendor_FAN50 v7" and 4 x "M4 x 18 screw". To try it, list the set under "units" in a hints file, convert again and look at the blow-up again. When it can, the convert command writes such a file for you and prints the command that uses it.',
    );
    // True by itself, in _report.json as on screen: it never points at a file that may not have been written.
    expect(check.message).not.toContain('below the report');
    expect(check.data).toEqual({ ids: set, units: [set] });
    expect(report.checks.map((c) => c.code).indexOf('EXPLODE_UNITS_SUGGESTED')).toBe(report.checks.map((c) => c.code).indexOf('EXPLODE_FALLBACK') + 1);
    // The boxed-in warning itself points at the hints file.
    expect(find(report, 'EXPLODE_FALLBACK').message).toContain('list them under "units" in a hints file and convert again');
    // Two sets are numbered.
    const two = find(buildReport(facts({ parts: rows, explode: blowUp({ suggestedUnits: [set.slice(0, 2), set.slice(2)] }) })), 'EXPLODE_UNITS_SUGGESTED');
    expect(two.message).toContain('each set below is put together first');
    expect(two.message).toContain('The sets are set 1: "top cover" and "cots_Vendor_FAN50 v7"; set 2: "cots_Vendor_FAN50 v7" and 4 x "M4 x 18 screw".');
    // No suggestion, no check.
    expect(find(buildReport(facts({ parts: rows, explode: blowUp({ suggestedUnits: [] }) })), 'EXPLODE_UNITS_SUGGESTED')).toBe(undefined);
    expect(find(buildReport(facts()), 'EXPLODE_UNITS_SUGGESTED')).toBe(undefined);
  });

  it('shortens a set with many different names: the first few, then a count of the rest', () => {
    const members = ['panel', 'handle', 'guide-a', 'guide-b', 'guide-c', 'guide-d'].map((name) => ({ name, fastener: false }));
    expect(setInWords([...members, { name: 'screw', fastener: true }, { name: 'screw', fastener: true }])).toBe('"panel", "handle", "guide-a", "guide-b" and 4 other parts');
    expect(setInWords([{ name: 'screw', fastener: true }, { name: 'panel', fastener: false }])).toBe('"panel" and "screw"');
    expect(setInWords([{ name: null, fastener: false }, { name: 'screw', fastener: true }])).toBe('a part without a name and "screw"');
  });

  it('says in plain words when the model has sub-assemblies but nothing moves as one piece', () => {
    const none = find(buildReport(facts({ subAssemblies: 3 })), 'EXPLODE_UNITS');
    expect(none.level).toBe('pass');
    expect(none.message).toMatch(/^The model has 3 sub-assemblies \(groups of parts\), but nothing moves as one piece in the blow-up/);
    expect(none.message).toContain('list them under "units" in a hints file');
    expect(none.data).toEqual({ movesAsOnePiece: 0, declared: 0, subAssemblies: 3 });
    const blowUp = (extra) => ({ baseId: 'root#0/a#0', layers: 4, fallbackIds: [], sizeRatio: [1, 1, 2], gap: 12, ...extra });
    expect(find(buildReport(facts({ subAssemblies: 14, explode: blowUp({ units: 9, declaredUnits: 1 }) })), 'EXPLODE_UNITS').message).toBe(
      '9 sets of parts move as one piece in the blow-up (1 named in the hints file, the rest found because the same sub-assembly is used more than once). Every other part comes off by itself.',
    );
    expect(find(buildReport(facts({ subAssemblies: 2, explode: blowUp({ units: 1, declaredUnits: 1 }) })), 'EXPLODE_UNITS').message).toContain('1 set of parts moves as one piece in the blow-up (named in the hints file)');
    expect(find(buildReport(facts({ subAssemblies: 2, explode: blowUp({ units: 2, declaredUnits: 0 }) })), 'EXPLODE_UNITS').message).toContain('(found because the same sub-assembly is used more than once)');
    expect(find(buildReport(facts({ subAssemblies: 0 })), 'EXPLODE_UNITS').message).toBe('The model has no sub-assemblies, so every part comes off by itself.');
  });

  it('fails on a hints file that names something that is not in the model, and suggests what was meant', () => {
    const hints = (extra) => ({ used: true, file: 'demo.hints.json', baseParts: 0, units: 0, unknownIds: [], problems: [], ...extra });
    const typo = buildReport(facts({ groupIds: ['root#0', 'root#0/kit#0'], hints: hints({ unknownIds: ['root#0/kitt#0', 'somewhere/else'] }) }));
    expect(typo.result).toBe('fail');
    const failed = find(typo, 'EXPLODE_HINTS');
    expect(failed.level).toBe('fail');
    expect(failed.message).toContain('The hints file demo.hints.json names 2 ids that are not in this model: "root#0/kitt#0" (did you mean "root#0/kit#0"?), "somewhere/else".');
    expect(failed.message).toContain('Nothing was guessed in their place.');
    expect(failed.message).toContain('Correct the hints file and convert again.');
    expect(failed.message).toContain('converting once without a hints file gives you that list (add --hints none, so that a hints file beside the STEP file is not used either).');
    expect(failed.data).toEqual({ file: 'demo.hints.json', unknownIds: ['root#0/kitt#0', 'somewhere/else'], problems: [] });
    const one = find(buildReport(facts({ hints: hints({ unknownIds: ['root#0/aa#0'] }) })), 'EXPLODE_HINTS');
    expect(one.message).toContain('names an id that is not in this model: "root#0/aa#0" (did you mean "root#0/a#0"?). Nothing was guessed in its place.');
    const twice = find(buildReport(facts({ hints: hints({ problems: ['The part "root#0/a#0" is named in the base and again in unit 1 of the hints. A part can be in one place only.'] }) })), 'EXPLODE_HINTS');
    expect(twice.level).toBe('fail');
    expect(twice.message).toContain('A part can be in one place only.');
    expect(closestId('root#0/mainbord#0', ['root#0/mainboard#0', 'root#0/lid#0'])).toBe('root#0/mainboard#0');
    expect(closestId('nothing-like-it', ['root#0/mainboard#0', 'root#0/lid#0'])).toBe(null);
  });

  it('suggests the one with the same ending when several ids are equally close, and none when that does not settle it', () => {
    // "-v1-2#0" is three changes from both "-1#0" and "-2#0": the second screw, with the same ending, is the one meant.
    const screws = ['kit#0/m4-screw-plain-1#0', 'kit#0/m4-screw-plain-2#0', 'kit#0/m4-screw-plain-3#0'];
    expect(closestIds('kit#0/m4-screw-plain-v1-2#0', screws)).toEqual(['kit#0/m4-screw-plain-2#0']);
    // The first of the two in the list would be the wrong screw.
    expect(closestIds('kit#0/m4-screw-plain-v1-2#0', [screws[1], screws[0]])).toEqual(['kit#0/m4-screw-plain-2#0']);
    expect(closestId('kit#0/m4-screw-plain-v1-2#0', screws)).toBe('kit#0/m4-screw-plain-2#0');
    // Equally close and neither has its ending: no suggestion, and the report says why.
    const fans = ['kit#0/fan-a#0', 'kit#0/fan-b#0'];
    expect(closestIds('kit#0/fan-c#0', fans)).toEqual(fans);
    expect(closestId('kit#0/fan-c#0', fans)).toBe(null);
    const hints = { used: true, file: 'demo.hints.json', baseParts: 0, units: 0, unknownIds: ['kit#0/fan-c#0', 'kit#0/m4-screw-plain-v1-2#0'], problems: [] };
    const rows = [...fans, ...screws].map((id) => part(id, { name: 'thing' }));
    const message = find(buildReport(facts({ parts: rows, hints })), 'EXPLODE_HINTS').message;
    expect(message).toContain('"kit#0/fan-c#0" (there are several close names, so none is suggested: look it up in parts.json)');
    expect(message).toContain('"kit#0/m4-screw-plain-v1-2#0" (did you mean "kit#0/m4-screw-plain-2#0"?)');
  });

  it('says which hints file was used and what it named, or that none was used', () => {
    const used = find(buildReport(facts({ hints: { used: true, file: 'demo.hints.json', baseParts: 5, units: 1, unknownIds: [], problems: [] } })), 'EXPLODE_HINTS');
    expect(used).toMatchObject({ level: 'pass', message: 'The hints file demo.hints.json was used. It names 5 parts as the base and 1 set of parts that move as one piece.' });
    const none = find(buildReport(facts({ hints: { used: false, file: null, baseParts: 0, units: 0, unknownIds: [], problems: [] } })), 'EXPLODE_HINTS');
    expect(none).toMatchObject({ level: 'pass', message: 'No hints file was used: the base, and the parts that move as one piece, were worked out from the shapes.' });
    expect(find(buildReport(facts()), 'EXPLODE_HINTS')).toBe(undefined);
  });

  it('warns that the model may be lying on its side when few parts come off upwards, and not otherwise', () => {
    const blowUp = (leaving) => ({ baseId: 'root#0/a#0', layers: 7, units: 0, fallbackIds: [], sizeRatio: [1, 1, 2], gap: 12, leaving });
    const check = (up, assemblySize, leaving) => find(buildReport(facts({ up, assemblySize, explode: blowUp(leaving) })), 'UP_SUSPECT');
    // The stand-in as it is: 117 of 138 come off upwards.
    const right = check('+Z', [448, 800, 176], { moving: 138, up: 117, otherUp: 5, otherName: '+Y' });
    expect(right).toMatchObject({ level: 'pass', data: { up: '+Z', moving: 138, leaveUp: 117, leaveOther: 5, other: '+Y' } });
    expect(right.message).toContain('117 of the 138 parts that move come off upwards');
    // The same model declared Y up: most parts leave along Z, and Y is its longest side.
    const wrong = check('+Y', [448, 800, 176], { moving: 138, up: 12, otherUp: 72, otherName: '+Z' });
    expect(wrong.level).toBe('warn');
    expect(wrong.message).toBe('Only 12 of the 138 parts that move come off upwards (up is set to +Y), and 72 come off along +Z instead. The model may be lying on its side. Look at the blow-up: if the parts fly off the wrong way, convert again with --up +Z.');
    // Few parts upwards and the model longest in its up direction is enough ...
    expect(check('+Z', [100, 100, 400], { moving: 20, up: 4, otherUp: 0, otherName: '+Y' }).message).toContain('the model is longest in its up direction');
    // ... but a machine whose parts mostly pull out of the front is not suspect: it is not tall, and few go out of the back.
    expect(check('+Z', [448, 800, 176], { moving: 70, up: 10, otherUp: 4, otherName: '+Y' }).level).toBe('pass');
    // Too few parts to tell.
    expect(check('+Z', [100, 100, 400], { moving: 3, up: 0, otherUp: 3, otherName: '+Y' })).toMatchObject({ level: 'pass', message: 'Too few parts move to judge whether the up direction is right.' });
    expect(find(buildReport(facts()), 'UP_SUSPECT')).toBe(undefined);
  });

  it('says in plain words when the blow-up ran out of time, and how to give it more', () => {
    const late = buildReport(facts({ explode: { timedOut: true, maxSeconds: 60 } }));
    expect(late.result).toBe('warn');
    const check = find(late, 'EXPLODE_FALLBACK');
    expect(check.level).toBe('warn');
    expect(check.message).toContain('ran out of time (60 seconds were allowed)');
    expect(check.message).toContain('The parts stay where they are');
    expect(check.message).toContain('--max-seconds 600');
    expect(check.data).toEqual({ timedOut: true, maxSeconds: 60 });
    expect(find(late, 'EXPLODE_SPREAD')).toBe(undefined);
    expect(find(buildReport(facts({ explode: { timedOut: true, maxSeconds: 600 } })), 'EXPLODE_FALLBACK').message).toContain('--max-seconds 2400');
  });

  it('warns that the parts will stay put when the blow-up could not be worked out, and leaves the checks out when there is nothing to report', () => {
    const broken = buildReport(facts({ explode: { error: 'boom' } }));
    expect(broken.result).toBe('warn');
    expect(find(broken, 'EXPLODE_FALLBACK')).toMatchObject({ level: 'warn', data: { error: 'boom' } });
    expect(find(broken, 'EXPLODE_SPREAD')).toBe(undefined);
    const older = buildReport(facts({ explode: undefined }));
    expect(older.checks.map((c) => c.code)).not.toContain('EXPLODE_FALLBACK');
    expect(older.result).toBe('pass');
  });

  it('warns when the size suggests wrong units', () => {
    for (const diagonal of [12, 99, 3001, 25400]) {
      const report = buildReport(facts({ assemblyDiagonal: diagonal }));
      expect(levelOf(report, 'UNITS_SUSPECT')).toBe('warn');
      expect(report.result).toBe('warn');
    }
    expect(levelOf(buildReport(facts({ assemblyDiagonal: 100 })), 'UNITS_SUSPECT')).toBe('pass');
    expect(levelOf(buildReport(facts({ assemblyDiagonal: 3000 })), 'UNITS_SUSPECT')).toBe('pass');
  });

  it('states the three side lengths when it has them, so the reader can compare with the real product', () => {
    const check = find(buildReport(facts({ assemblyDiagonal: 933.9, assemblySize: [448, 800, 176.2] })), 'UNITS_SUSPECT');
    expect(check.message).toContain('448 x 800 x 176 mm (934 mm corner to corner)');
    expect(check.data).toEqual({ diagonalMm: 934, sizeMm: [448, 800, 176] });
  });

  it('warns about parts that are listed as "unnamed-…" and lists their ids', () => {
    const report = buildReport(facts({ parts: [part('root#0/unnamed-abc123#0', { name: null }), part('root#0/b#0')] }));
    const check = find(report, 'NAME_MISSING');
    expect(check.level).toBe('warn');
    expect(check.data.ids).toEqual(['root#0/unnamed-abc123#0']);
    expect(check.message).toMatch(/^1 part has no usable name .* It still works/);
    const two = buildReport(facts({ parts: [part('unnamed-aaaaaa#0', { name: null }), part('unnamed-bbbbbb#0', { name: null })] }));
    expect(find(two, 'NAME_MISSING').message).toMatch(/^2 parts have no usable name .* They still work/);
  });

  it('reports exactly the parts whose own id segment starts "unnamed-", whatever their product name is', () => {
    const report = buildReport(
      facts({
        parts: [
          part('root#0/left-rail#0', { name: null }), // no product name, but an instance name: listed as "left-rail", so not missing
          part('root#0/unnamed-abc123#0', { name: '###' }), // has a product name, but nothing in it to list it under
          part('root#0/крышка#0', { name: 'Крышка' }), // a name without a single ASCII letter is still a name
          part('unnamed-ffffff#0/lid#0', { name: 'LID' }), // sits inside something unnamed; the part itself is fine
        ],
      }),
    );
    expect(find(report, 'NAME_MISSING').data.ids).toEqual(['root#0/unnamed-abc123#0']);
  });

  it('does not count a shape the simplifier deliberately left slightly over its allowance', () => {
    const data = (tris) => find(buildReport(facts({ geos: [geo('g0000', { tris, trisWelded: tris, cap: 300 })] })), 'TRI_BUDGET').data;
    expect(data(332).shapesOverTheirCap).toBe(0);
    expect(data(376).shapesOverTheirCap).toBe(1);
  });

  it('warns when one name covers different geometry, but not for a shape and its mirrored variant', () => {
    const shared = buildReport(facts({ parts: [part('a#0', { name: 'BRACKET', g: 'g0000' }), part('b#0', { name: 'BRACKET', g: 'g0001' }), part('c#0', { name: 'BRACKET', g: 'g0001' })] }));
    expect(levelOf(shared, 'NAME_DUPLICATE')).toBe('warn');
    expect(find(shared, 'NAME_DUPLICATE').data.names).toEqual([{ name: 'BRACKET', shapes: 2 }]);
    expect(find(shared, 'NAME_DUPLICATE').message).toContain('The name "BRACKET" is used for 2 different shapes.');
    const mirrorPair = buildReport(facts({ parts: [part('a#0', { name: 'BRACKET', g: 'g0000' }), part('b#0', { name: 'BRACKET', g: 'g0000m' })] }));
    expect(levelOf(mirrorPair, 'NAME_DUPLICATE')).toBe('pass');
  });

  it('does not warn when two products with one name turned out to be the same geometry', () => {
    // The packer gives identical meshes one geometry key, so both parts arrive here on g0000.
    const sameShape = buildReport(facts({ parts: [part('a#0', { name: 'FOOT', g: 'g0000' }), part('b#0', { name: 'FOOT', g: 'g0000' })] }));
    expect(levelOf(sameShape, 'NAME_DUPLICATE')).toBe('pass');
    const noNames = buildReport(facts({ parts: [part('unnamed-aaaaaa#0', { name: null, g: 'g0000' }), part('unnamed-bbbbbb#0', { name: null, g: 'g0001' })] }));
    expect(levelOf(noNames, 'NAME_DUPLICATE')).toBe('pass');
  });

  it('reports mirrored and uncoloured parts as information, not problems', () => {
    const report = buildReport(facts({ parts: [part('a#0', { mirrored: true, colour: null }), part('b#0'), part('c#0'), part('d#0')] }));
    const mirrored = find(report, 'MIRRORED_BAKED');
    const colour = find(report, 'NO_COLOUR');
    expect(mirrored).toMatchObject({ level: 'pass', data: { count: 1 } });
    expect(colour).toMatchObject({ level: 'pass', data: { count: 1, share: 0.25 } });
    expect(colour.message).toContain('1 of 4 parts (25%)');
    expect(report.result).toBe('pass');
  });

  it('fails the triangle budget on triangles as drawn (tris x uses)', () => {
    const under = buildReport(facts({ geos: [geo('g0000', { tris: 15000, uses: 100 })] }));
    expect(levelOf(under, 'TRI_BUDGET')).toBe('pass');
    expect(under.budgets.tris.used).toBe(1_500_000);
    const over = buildReport(facts({ geos: [geo('g0000', { tris: 15000, uses: 100 }), geo('g0001', { tris: 1, uses: 1 })] }));
    expect(levelOf(over, 'TRI_BUDGET')).toBe('fail');
    expect(over.result).toBe('fail');
  });

  it('fails the size budget above 8 MB', () => {
    expect(levelOf(buildReport(facts({ glbBytes: GLB_BYTE_LIMIT })), 'SIZE_BUDGET')).toBe('pass');
    expect(levelOf(buildReport(facts({ glbBytes: GLB_BYTE_LIMIT + 1 })), 'SIZE_BUDGET')).toBe('fail');
  });

  it('fails on empty geometry, id collisions and an unfinished read', () => {
    const empty = buildReport(facts({ emptyIds: ['root#0/centre-line#0'] }));
    expect(find(empty, 'EMPTY_GEOMETRY')).toMatchObject({ level: 'fail', data: { ids: ['root#0/centre-line#0'], noSurfaces: ['root#0/centre-line#0'], notConverted: [] } });
    expect(levelOf(empty, 'MESH_INCOMPLETE')).toBe('pass');
    const collision = buildReport(facts({ duplicateIds: ['root#0/a#0'] }));
    expect(levelOf(collision, 'ID_COLLISION')).toBe('fail');
    const unfinished = buildReport(facts({ complete: false, shapes: { done: 1, total: 4 }, pendingIds: ['x#0', 'y#0'] }));
    expect(find(unfinished, 'INCOMPLETE')).toMatchObject({ level: 'fail', data: { shapesDone: 1, shapesTotal: 4, missingParts: 2 } });
    for (const report of [empty, collision, unfinished]) expect(report.result).toBe('fail');
  });

  it('warns, and names the parts, when some faces of a part could not be converted', () => {
    const shapes = [{ name: 'DUCT', faces: 40, skippedFaces: 3, error: null }];
    const report = buildReport(facts({ holedIds: ['root#0/duct#0', 'root#0/duct#1'], faultyShapes: shapes }));
    const check = find(report, 'MESH_INCOMPLETE');
    expect(check.level).toBe('warn');
    expect(check.data).toEqual({ ids: ['root#0/duct#0', 'root#0/duct#1'], withMissingFaces: ['root#0/duct#0', 'root#0/duct#1'], notConverted: [], shapes });
    expect(check.message).toMatch(/^2 parts are shown with some of their faces missing/);
    expect(levelOf(report, 'EMPTY_GEOMETRY')).toBe('pass');
    expect(report.result).toBe('warn');
    expect(formatReport(report).join('\n')).toContain('- root#0/duct#1');
  });

  it('does not blame the CAD file for a part the converter failed to mesh, but still fails because the part is missing', () => {
    const report = buildReport(facts({ notMeshedIds: ['root#0/cover#0'], faultyShapes: [{ name: 'COVER', faces: 12, skippedFaces: 0, error: 'mesher gave up' }] }));
    const empty = find(report, 'EMPTY_GEOMETRY');
    expect(empty.level).toBe('fail');
    expect(empty.data).toEqual({ ids: ['root#0/cover#0'], noSurfaces: [], notConverted: ['root#0/cover#0'] });
    expect(empty.message).toMatch(/^1 part has surfaces in the CAD file, but the converter could not turn any of them/);
    expect(empty.message).not.toContain('only curves');
    const mesh = find(report, 'MESH_INCOMPLETE');
    expect(mesh).toMatchObject({ level: 'warn', data: { ids: ['root#0/cover#0'], withMissingFaces: [], notConverted: ['root#0/cover#0'] } });
    expect(report.result).toBe('fail');
  });

  it('warns about a group with nothing inside instead of failing', () => {
    const report = buildReport(facts({ emptyGroupIds: ['root#0/spare-kit#0'] }));
    const check = find(report, 'EMPTY_GROUP');
    expect(check).toMatchObject({ level: 'warn', data: { ids: ['root#0/spare-kit#0'] } });
    expect(check.message).toMatch(/^1 group of parts \(a sub-assembly\) has nothing inside\. It is kept as an empty group/);
    expect(levelOf(report, 'EMPTY_GEOMETRY')).toBe('pass');
    expect(report.result).toBe('warn');
  });

  it('a failure outranks warnings in the result', () => {
    const report = buildReport(facts({ assemblyDiagonal: 5, glbBytes: GLB_BYTE_LIMIT * 2 }));
    expect(levelOf(report, 'UNITS_SUSPECT')).toBe('warn');
    expect(report.result).toBe('fail');
  });

  it('records original and final triangle counts for simplified shapes only', () => {
    const report = buildReport(
      facts({ geos: [geo('g0000', { name: 'A', trisOriginal: 2880, trisWelded: 2880, tris: 590, cap: 590 }), geo('g0001', { name: 'B', trisOriginal: 1486, trisWelded: 1484, tris: 1484, cap: 5000 })] }),
    );
    expect(find(report, 'SIMPLIFIED').data.shapes).toEqual([{ g: 'g0000', name: 'A', trisOriginal: 2880, tris: 590, cap: 590 }]);
  });

  it('lists the 20 heaviest geometries by triangles drawn', () => {
    const geos = Array.from({ length: 25 }, (_, i) => geo(`g${String(i).padStart(4, '0')}`, { name: `P${i}`, tris: 10 + i, uses: i === 3 ? 50 : 1 }));
    const { topOffenders } = buildReport(facts({ geos }));
    expect(topOffenders).toHaveLength(20);
    expect(topOffenders[0]).toEqual({ g: 'g0003', name: 'P3', tris: 13, uses: 50 });
    expect(topOffenders[1]).toEqual({ g: 'g0024', name: 'P24', tris: 34, uses: 1 });
    expect(topOffenders.at(-1).g).toBe('g0006');
  });
});

describe('formatReport', () => {
  it('puts the verdict first and problems before passes, with the ids to act on', () => {
    const lines = formatReport(buildReport(facts({ emptyIds: ['root#0/centre-line#0'], assemblyDiagonal: 5 })));
    expect(lines[0]).toBe('Report for "demo": FAIL - fix the problems below before publishing');
    expect(lines[1]).toMatch(/^ {2}FAIL {2}1 part has nothing to show/);
    expect(lines[2]).toContain('root#0/centre-line#0');
    expect(lines[3]).toMatch(/^ {2}WARN {2}The whole assembly measures only 5 mm/);
    expect(lines.filter((l) => l.startsWith('  PASS')).length).toBe(16);
  });
});
