// Checks the addresses into the print page and back out of it.
import { describe, expect, it } from 'vitest';
import { guideAddress, printAddress, printWanted } from './printMode';

describe('the print page address', () => {
  it('is asked for with print=1 in the query, and only then', () => {
    expect(printWanted('?print=1')).toBe(true);
    expect(printWanted('?look=night&print=1')).toBe(true);
    expect(printWanted('')).toBe(false);
    expect(printWanted('?print=0')).toBe(false);
    expect(printWanted('?printed=1')).toBe(false);
  });

  it('is the page address with print=1 and the guide hash, whatever step the page is at', () => {
    expect(printAddress('https://example.test/guide/#/g/standin-4u?s=7', 'standin-4u')).toBe('https://example.test/guide/?print=1#/g/standin-4u');
    expect(printAddress('https://example.test/guide/?look=night#/g/standin-4u?s=done', 'standin-4u')).toBe('https://example.test/guide/?look=night&print=1#/g/standin-4u');
    expect(printAddress('https://example.test/?print=1#/g/a', 'a b')).toBe('https://example.test/?print=1#/g/a%20b');
  });

  it('leads back to the same address without print=1', () => {
    expect(guideAddress('https://example.test/guide/?print=1#/g/standin-4u')).toBe('https://example.test/guide/#/g/standin-4u');
    expect(guideAddress('https://example.test/guide/?look=night&print=1#/g/standin-4u')).toBe('https://example.test/guide/?look=night#/g/standin-4u');
  });

  it('falls back to a relative address when the page address cannot be read', () => {
    expect(printAddress('not an address', 'kit')).toBe('./?print=1#/g/kit');
    expect(guideAddress('not an address')).toBe('./');
  });
});
