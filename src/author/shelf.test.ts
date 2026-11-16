// Where drafts are kept: written, listed, read and removed; a newer revision is never written
// over; a store that refuses falls back to memory; the list is per guide.
import { describe, expect, it } from 'vitest';
import type { DraftInfo } from '../guide/guideStore';
import { draftShelf, idbKv, memoryKv, type AsyncKv } from './shelf';

const info = (id: string, guideId: string, rev: number, savedAt = '2026-11-14T09:00:00.000Z'): DraftInfo => ({ id, guideId, name: `${id}.xlsx`, savedAt, open: 3, rev });
const draft = (id: string, rev: number, words = 'first') => ({ id, rev, words });

describe('draftShelf on memory', () => {
  it('writes, lists, reads and removes', async () => {
    const shelf = draftShelf(memoryKv());
    expect(await shelf.list('standin-4u')).toEqual([]);
    expect(await shelf.read('a')).toBeNull();
    expect(await shelf.write(draft('a', 1), null, info('a', 'standin-4u', 1))).toEqual({ ok: true, rev: 1, kept: 'browser' });
    expect(await shelf.list('standin-4u')).toEqual([info('a', 'standin-4u', 1)]);
    expect(await shelf.read('a')).toEqual(draft('a', 1));
    await shelf.remove('a');
    expect(await shelf.list('standin-4u')).toEqual([]);
    expect(await shelf.read('a')).toBeNull();
  });

  it('the list is per guide, the newest first', async () => {
    const shelf = draftShelf(memoryKv());
    await shelf.write(draft('a', 1), null, info('a', 'standin-4u', 1, '2026-11-14T09:00:00.000Z'));
    await shelf.write(draft('b', 1), null, info('b', 'other', 1));
    await shelf.write(draft('c', 1), null, info('c', 'standin-4u', 1, '2026-11-14T10:00:00.000Z'));
    expect((await shelf.list('standin-4u')).map((each) => each.id)).toEqual(['c', 'a']);
    expect((await shelf.list('other')).map((each) => each.id)).toEqual(['b']);
    expect(await shelf.list('nobody')).toEqual([]);
  });

  it('a write that follows the revision it was loaded at goes through', async () => {
    const shelf = draftShelf(memoryKv());
    await shelf.write(draft('a', 1), null, info('a', 'standin-4u', 1));
    expect(await shelf.write(draft('a', 2, 'second'), 1, info('a', 'standin-4u', 2))).toEqual({ ok: true, rev: 2, kept: 'browser' });
    expect(await shelf.read('a')).toEqual(draft('a', 2, 'second'));
    expect((await shelf.list('standin-4u'))[0]?.rev).toBe(2);
  });

  it('a newer revision on the shelf is not written over', async () => {
    const shelf = draftShelf(memoryKv());
    await shelf.write(draft('a', 5), null, info('a', 'standin-4u', 5));
    // Two pages loaded revision 5. The first writes 6; the second, which still thinks 5 is the newest, is refused.
    expect((await shelf.write(draft('a', 6, 'first page'), 5, info('a', 'standin-4u', 6))).ok).toBe(true);
    expect(await shelf.write(draft('a', 6, 'second page'), 5, info('a', 'standin-4u', 6))).toEqual({ ok: false, why: 'newer-elsewhere' });
    expect(await shelf.read('a')).toEqual(draft('a', 6, 'first page'));
    // Told to write whatever is there (the author opened a file and said "replace"): it is written.
    expect((await shelf.write(draft('a', 1, 'from a file'), null, info('a', 'standin-4u', 1))).ok).toBe(true);
    expect(await shelf.read('a')).toEqual(draft('a', 1, 'from a file'));
  });

  it('the line of the list always carries the id and the revision of what was written', async () => {
    const shelf = draftShelf(memoryKv());
    await shelf.write(draft('a', 4), null, info('wrong', 'standin-4u', 99));
    expect(await shelf.list('standin-4u')).toEqual([{ ...info('wrong', 'standin-4u', 99), id: 'a', rev: 4 }]);
  });
});

describe('a browser that refuses', () => {
  const refusing = (after: number): AsyncKv & { calls: number } => {
    const real = memoryKv();
    const kv = {
      calls: 0,
      get: (key: string) => real.get(key),
      put: (key: string, value: unknown) => {
        kv.calls += 1;
        return kv.calls > after ? Promise.reject(new Error('no room')) : real.put(key, value);
      },
      delete: (key: string) => real.delete(key),
      keys: () => real.keys(),
    };
    return kv;
  };

  it('falls back to memory when put rejects, and says so', async () => {
    const shelf = draftShelf(refusing(0));
    expect(await shelf.write(draft('a', 1), null, info('a', 'standin-4u', 1))).toEqual({ ok: true, rev: 1, kept: 'memory' });
    // From then on everything is in the fallback: read, list, the next write, remove.
    expect(await shelf.read('a')).toEqual(draft('a', 1));
    expect((await shelf.list('standin-4u')).map((each) => each.id)).toEqual(['a']);
    expect(await shelf.write(draft('a', 2), 1, info('a', 'standin-4u', 2))).toEqual({ ok: true, rev: 2, kept: 'memory' });
    await shelf.remove('a');
    expect(await shelf.list('standin-4u')).toEqual([]);
  });

  it('a store with no database behind it rejects every call, and the shelf still works', async () => {
    const kv = idbKv(null);
    await expect(kv.get('a')).rejects.toThrow();
    await expect(kv.put('a', 1)).rejects.toThrow();
    await expect(kv.keys()).rejects.toThrow();
    const shelf = draftShelf(kv);
    expect(await shelf.list('standin-4u')).toEqual([]);
    expect(await shelf.write(draft('a', 1), null, info('a', 'standin-4u', 1))).toEqual({ ok: true, rev: 1, kept: 'memory' });
    expect(await shelf.read('a')).toEqual(draft('a', 1));
  });

  it('what is on the shelf but is not a draft record is passed over', async () => {
    const kv = memoryKv();
    await kv.put('odd', 'not a record');
    await kv.put('half', { info: { id: 'half' } });
    const shelf = draftShelf(kv);
    expect(await shelf.list('standin-4u')).toEqual([]);
    expect(await shelf.read('odd')).toBeNull();
  });
});
