// Checks where the keys take the keyboard in a list that is one Tab stop.
import { describe, expect, it } from 'vitest';
import { createTypeAhead, listKeyTarget, typeAheadTarget, TYPE_AHEAD_MS } from './listbox';

describe('listKeyTarget', () => {
  it('moves one row with the arrows and stops at the ends', () => {
    expect(listKeyTarget('ArrowDown', 0, 5)).toBe(1);
    expect(listKeyTarget('ArrowDown', 4, 5)).toBe(4);
    expect(listKeyTarget('ArrowUp', 3, 5)).toBe(2);
    expect(listKeyTarget('ArrowUp', 0, 5)).toBe(0);
  });

  it('goes to the first and the last row with Home and End', () => {
    expect(listKeyTarget('Home', 3, 5)).toBe(0);
    expect(listKeyTarget('End', 1, 5)).toBe(4);
  });

  it('never takes Page Up, Page Down, Tab, Enter or a letter: those scroll, leave the list, press the row or type', () => {
    for (const key of ['PageUp', 'PageDown', 'Tab', 'Enter', ' ', 'a', 'ArrowLeft', 'ArrowRight']) expect(listKeyTarget(key, 2, 5)).toBeNull();
  });

  it('takes nothing in an empty list, and copes with a row number that is out of range', () => {
    expect(listKeyTarget('ArrowDown', 0, 0)).toBeNull();
    expect(listKeyTarget('ArrowDown', 99, 5)).toBe(4);
    expect(listKeyTarget('ArrowUp', -3, 5)).toBe(0);
  });
});

describe('typeAheadTarget', () => {
  const rows = ['Case', 'Mainboard', 'Memory module', 'Screw M3', 'mainboard power cable'];

  it('jumps to the next row that starts with the letter, going round to the top', () => {
    expect(typeAheadTarget('m', rows, 0)).toBe(1);
    expect(typeAheadTarget('m', rows, 1)).toBe(2);
    expect(typeAheadTarget('m', rows, 2)).toBe(4);
    expect(typeAheadTarget('m', rows, 4)).toBe(1);
    expect(typeAheadTarget('c', rows, 3)).toBe(0);
  });

  it('the same letter again moves on to the next match', () => {
    expect(typeAheadTarget('mm', rows, 1)).toBe(2);
  });

  it('several letters find the row that starts with them, staying on the row it is on if that one matches', () => {
    expect(typeAheadTarget('me', rows, 0)).toBe(2);
    expect(typeAheadTarget('me', rows, 2)).toBe(2);
    expect(typeAheadTarget('main', rows, 2)).toBe(4);
  });

  it('does not tell upper case from lower case', () => {
    expect(typeAheadTarget('S', rows, 0)).toBe(3);
    expect(typeAheadTarget('MAINBOARD P', rows, 0)).toBe(4);
  });

  it('gives nothing when no row starts with the letters, or nothing was typed', () => {
    expect(typeAheadTarget('z', rows, 0)).toBeNull();
    expect(typeAheadTarget('', rows, 0)).toBeNull();
    expect(typeAheadTarget('m', [], 0)).toBeNull();
  });

  it('with one matching row, the letter stays on it', () => {
    expect(typeAheadTarget('s', rows, 3)).toBe(3);
  });
});

describe('createTypeAhead', () => {
  it('joins letters typed close together and starts again after a pause', () => {
    const typed = createTypeAhead();
    expect(typed.feed('m', 1000)).toBe('m');
    expect(typed.feed('e', 1200)).toBe('me');
    expect(typed.feed('m', 1200 + TYPE_AHEAD_MS + 1)).toBe('m');
    typed.clear();
    expect(typed.feed('x', 1300 + TYPE_AHEAD_MS)).toBe('x');
  });
});
