import { describe, expect, it } from 'vitest';
import { assignIds, duplicateIds, isUnnamedId, lastSegment, slugify, unnamedSlugger } from './ids.mjs';

const node = (idx, parent, kind, productName, instanceName, proto = null) => ({ idx, parent, kind, productName, instanceName, proto });

describe('slugify', () => {
  it('lower-cases, collapses non-alphanumerics to one dash and trims', () => {
    expect(slugify('GPU Tray  (Left)_v2')).toBe('gpu-tray-left-v2');
    expect(slugify('  --SCREW_M3x8--  ')).toBe('screw-m3x8');
    expect(slugify('900-21010-0040_GPU')).toBe('900-21010-0040-gpu');
  });

  it('gives an empty slug for names with nothing usable', () => {
    expect(slugify('###')).toBe('');
    expect(slugify(' _ - . ')).toBe('');
    expect(slugify(null)).toBe('');
  });

  it('keeps letters and digits of every script, so such names do not fall back to "unnamed-…"', () => {
    expect(slugify('Крышка верхняя')).toBe('крышка-верхняя');
    expect(slugify('上盖 (左)')).toBe('上盖-左');
    expect(slugify('Gehäuse_Ø12')).toBe('gehäuse-ø12');
    expect(slugify('Βίδα Μ3')).toBe('βίδα-μ3');
    expect(slugify('١٢٣')).toBe('١٢٣');
  });

  it('keeps accents and vowel signs with their letter, however the text was typed', () => {
    expect(slugify('Café')).toBe('café'); // "e" + combining accent is the same name as "é"
    expect(slugify('पेंच')).toBe('पेंच'); // Hindi vowel signs are marks, not separators
  });
});

describe('unnamedSlugger', () => {
  const slug = unnamedSlugger([{ key: 'p0000', shapeHash: '031b6c' }, { key: 'p0001' }]);

  it('names an unnamed part after the hash the reader measured on its exact shape', () => {
    expect(slug(node(1, 0, 'part', null, null, 'p0000'))).toBe('unnamed-031b6c');
  });

  it('says "pending" for a shape that has not been read yet', () => {
    expect(slug(node(1, 0, 'part', null, null, 'p0001'))).toBe('unnamed-pending');
    expect(slug(node(1, 0, 'part', null, null, 'p0009'))).toBe('unnamed-pending');
  });

  it('calls every unnamed group "group", whatever it holds', () => {
    expect(slug(node(0, -1, 'assembly', null, null))).toBe('group');
  });
});

describe('assignIds', () => {
  const unnamed = (n) => (n.kind === 'part' ? 'unnamed-abc123' : 'group');

  it('builds slash-joined paths from instance name, else product name', () => {
    const ids = assignIds(
      [node(0, -1, 'assembly', 'STANDIN-4U', null), node(1, 0, 'assembly', 'TRAY', 'gpu-tray'), node(2, 1, 'part', 'GPU', 'GPU 3'), node(3, 0, 'part', 'LID', null)],
      unnamed,
    );
    expect(ids).toEqual(['standin-4u#0', 'standin-4u#0/gpu-tray#0', 'standin-4u#0/gpu-tray#0/gpu-3#0', 'standin-4u#0/lid#0']);
  });

  it('numbers siblings that share a slug by how many came before', () => {
    const ids = assignIds(
      [
        node(0, -1, 'assembly', 'ROOT', null),
        node(1, 0, 'part', 'SCREW-M3', null),
        node(2, 0, 'part', 'LID', null),
        node(3, 0, 'part', 'SCREW-M3', null),
        node(4, 0, 'part', 'Screw M3', null),
        node(5, 0, 'assembly', 'SUB', null),
        node(6, 5, 'part', 'SCREW-M3', null),
      ],
      unnamed,
    );
    expect(ids.slice(1)).toEqual(['root#0/screw-m3#0', 'root#0/lid#0', 'root#0/screw-m3#1', 'root#0/screw-m3#2', 'root#0/sub#0', 'root#0/sub#0/screw-m3#0']);
    expect(duplicateIds(ids)).toEqual([]);
  });

  it('falls back to the unnamed slug for parts and groups, and still numbers them', () => {
    const ids = assignIds(
      [node(0, -1, 'assembly', null, null), node(1, 0, 'part', null, null), node(2, 0, 'part', '***', ''), node(3, 0, 'part', 'NAMED', null), node(4, 0, 'assembly', null, null), node(5, 0, 'assembly', '', null)],
      unnamed,
    );
    expect(ids).toEqual(['group#0', 'group#0/unnamed-abc123#0', 'group#0/unnamed-abc123#1', 'group#0/named#0', 'group#0/group#0', 'group#0/group#1']);
  });

  it('keeps a root or group that is really called ASSEMBLY, SOLID or SHELL under that name', () => {
    const ids = assignIds([node(0, -1, 'assembly', 'ASSEMBLY', null), node(1, 0, 'assembly', 'SHELL', null), node(2, 1, 'part', 'SOLID', null)], unnamed);
    expect(ids).toEqual(['assembly#0', 'assembly#0/shell#0', 'assembly#0/shell#0/solid#0']);
  });

  it('does not rename an unnamed group, or anything inside it, when one of its parts is removed', () => {
    const slug = unnamedSlugger([{ key: 'p0000', shapeHash: 'aaaaaa' }, { key: 'p0001', shapeHash: 'bbbbbb' }]);
    const before = assignIds(
      [node(0, -1, 'assembly', null, null), node(1, 0, 'assembly', null, null), node(2, 1, 'part', 'LID', null, 'p0000'), node(3, 1, 'part', 'SCREW', null, 'p0001'), node(4, 1, 'part', 'SCREW', null, 'p0001')],
      slug,
    );
    const after = assignIds([node(0, -1, 'assembly', null, null), node(1, 0, 'assembly', null, null), node(2, 1, 'part', 'LID', null, 'p0000'), node(3, 1, 'part', 'SCREW', null, 'p0001')], slug);
    expect(before.slice(0, 4)).toEqual(['group#0', 'group#0/group#0', 'group#0/group#0/lid#0', 'group#0/group#0/screw#0']);
    expect(after).toEqual(before.slice(0, 4));
  });

  it('keeps several top-level items apart', () => {
    expect(assignIds([node(0, -1, 'part', 'A', null), node(1, -1, 'part', 'A', null)], unnamed)).toEqual(['a#0', 'a#1']);
  });
});

describe('id helpers', () => {
  it('reads the last segment and recognises the unnamed fallback only there', () => {
    expect(lastSegment('root#0/sub#0/unnamed-abc123#1')).toBe('unnamed-abc123#1');
    expect(lastSegment('lid#0')).toBe('lid#0');
    expect(isUnnamedId('root#0/sub#0/unnamed-abc123#1')).toBe(true);
    expect(isUnnamedId('unnamed-abc123#0/lid#0')).toBe(false); // a named part is fine wherever it sits
    expect(isUnnamedId('root#0/group#0')).toBe(false);
  });

  it('lists each repeated id once', () => {
    expect(duplicateIds(['a#0', 'b#0', 'a#0', 'a#0'])).toEqual(['a#0']);
  });
});
