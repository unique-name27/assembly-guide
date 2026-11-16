// Names as words, and how alike two names are. Every expectation here is worked out by hand from
// the rules: likeness 1 or 0.8, weights 1, 0.6 (a size) and 0.4 (a weak word), half from each side.
import { describe, expect, it } from 'vitest';
import { NAME_LEXICON } from './lexicon';
import { headWord, isSize, likeness, nameScore, nameWords, wordWeight } from './names';

describe('nameWords', () => {
  it.each([
    ['Screw M3 x 4 mm', ['screw', 'm3x4']],
    ['SCREW-M3X4', ['screw', 'm3x4']],
    ['Screw M3×8', ['screw', 'm3x8']],
    ['DIMM-64GB', ['memory', '64gb']],
    ['Memory 64 GB', ['memory', '64gb']],
    ['PSU-3000W', ['powersupply', '3000w']],
    ['Power supply, 3000 W', ['powersupply', '3000w']],
  ])('sizes are joined: %s', (text, expected) => {
    expect(nameWords(text)).toEqual(expected);
  });

  it.each([
    ['Heat sink', ['heatsink']],
    ['Heat sinks', ['heatsink']],
    ['Power supplies', ['powersupply']],
    ['Main board', ['mainboard']],
    ['Mother board', ['mainboard']],
    ['System board', ['mainboard']],
    ['Motherboard', ['mainboard']],
    ['Back plane', ['backplane']],
    ['Stand off', ['standoff']],
  ])('two-word spellings are joined: %s', (text, expected) => {
    expect(nameWords(text)).toEqual(expected);
  });

  it.each(Object.entries(NAME_LEXICON))('the abbreviation %s is spelt out', (short, long) => {
    expect(nameWords(`Blue ${short}`)).toEqual(['blue', ...long]);
  });

  it('drops bare numbers and small words, cuts a plural ending, and keeps each word once', () => {
    expect(nameWords('The 8 drives for the cage, with a cage')).toEqual(['drive', 'cage']);
    expect(nameWords('Side bracket for the GPU board')).toEqual(['side', 'bracket', 'gpu', 'board']);
    expect(nameWords('CABLE-FAN-HARNESS')).toEqual(['cable', 'fan']);
    expect(nameWords('MAINBOARD_ASSY')).toEqual(['mainboard']);
  });

  it('does not cut the s of chassis, bus or glass', () => {
    expect(nameWords('Chassis')).toEqual(['chassis']);
    expect(nameWords('Bus bar')).toEqual(['bus', 'bar']);
    expect(nameWords('Glass')).toEqual(['glass']);
  });

  it('gives the same words each time, and a copy the caller may change', () => {
    const first = nameWords('Fan wall');
    first.push('changed');
    expect(nameWords('Fan wall')).toEqual(['fan', 'wall']);
  });
});

describe('likeness, weight, size', () => {
  it.each([
    ['screw', 'screw', 1],
    ['lifting', 'lift', 0.8], // one begins the other, the shorter has 4 letters
    ['proc', 'processor', 0.8],
    ['fan', 'fans', 0], // the shorter has 3 letters: no partial likeness
    // Never "one inside the other".
    ['rack', 'bracket', 0],
    ['lock', 'block', 0],
    ['port', 'support', 0],
    ['over', 'cover', 0],
    ['late', 'plate', 0],
    ['board', 'baseboard', 0],
    ['m3x4', 'm3x40', 0], // a size is only like the same size
  ])('%s and %s: %s', (a, b, expected) => {
    expect(likeness(a, b)).toBe(expected);
    expect(likeness(b, a)).toBe(expected);
  });

  it('weak words count 0.4, sizes 0.6, everything else 1', () => {
    for (const word of ['module', 'unit', 'kit', 'part', 'piece', 'board', 'card', 'block']) expect(wordWeight(word)).toBe(0.4);
    for (const word of ['m3x4', '64gb', '3000w', 'm3']) expect(wordWeight(word)).toBe(0.6);
    for (const word of ['screw', 'gpu', 'lid']) expect(wordWeight(word)).toBe(1);
    expect(isSize('m3x4')).toBe(true);
    expect(isSize('gpu')).toBe(false);
    expect(headWord(['screw', 'm3x4'])).toBe('screw');
    expect(headWord(['m3x4'])).toBeNull();
  });
});

describe('nameScore', () => {
  it.each([
    // row, kind, score to two places, and how it is worked out
    [['heatsink'], ['heatsink'], 1], // word for word
    [['fan'], ['fan', 'module'], 0.86], // 0.5 x 1/1 + 0.5 x 1/1.4
    [['fan'], ['fan', 'cage'], 0.75], // 0.5 + 0.5 x 1/2
    [['lid'], ['top', 'lid'], 0.75],
    [['lifting', 'handle'], ['lift', 'handle'], 0.9], // (0.8 + 1) / 2 on both sides
    [['memory', 'module'], ['memory', '64gb'], 0.67], // 0.5 x 1/1.4 + 0.5 x 1/1.6
    [['memory', 'module'], ['memory', 'slot', 'block'], 0.57], // 0.5 x 1/1.4 + 0.5 x 1/2.4
    [['gpu', 'board'], ['gpu', 'board'], 1],
    [['gpu', 'board'], ['gpu', 'baseboard'], 0.61], // 0.5 x 1/1.4 + 0.5 x 1/2
    [['rack', 'rail'], ['rail', 'bracket'], 0.5], // "rack" is not like "bracket"
    [['mainboard', 'power', 'cable'], ['cable', 'gpu', 'power'], 0.67], // two of three on each side
    [['screw', 'm3x8'], ['standoff', 'm3x8'], 0.375], // only the size is shared: 0.6 / 1.6
    [['screw', 'm3x8'], ['screw', 'm3x4'], 0.3], // sizes that differ cap the score
    [['case'], ['chassis', 'tub'], 0],
    [[], ['fan'], 0],
    [['fan'], [], 0],
  ] as [string[], string[], number][])('%j against %j scores %s, to two places', (row, kind, expected) => {
    expect(nameScore(row, kind)).toBeCloseTo(expected, 2);
  });

  it('nothing partial outranks an exact word-for-word name', () => {
    const exact = nameScore(['drive', 'cage'], ['drive', 'cage']);
    expect(exact).toBe(1);
    for (const kind of [['drive'], ['cage'], ['drive', 'cage', 'screw'], ['drive', 'backplane'], ['fan', 'cage'], ['nvme', 'drive']]) expect(nameScore(['drive', 'cage'], kind)).toBeLessThan(exact);
  });

  it('each word is used once: a word said twice in the row is not matched twice', () => {
    expect(nameScore(['fan', 'fan'], ['fan'])).toBeLessThan(1);
  });
});
