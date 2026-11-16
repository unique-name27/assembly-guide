// A list whose rows can be ticked: arrows, Home and End move; Space ticks; a taken row cannot be
// ticked; Alt with an arrow is not taken (it belongs to whoever moves things).
import { describe, expect, it } from 'vitest';
import { movedInOrder, tickListKey, toggled } from './ticklist';

const free = [false, false, false, false];

describe('tickListKey', () => {
  it('the arrows move the highlight and stop at the ends', () => {
    expect(tickListKey({ key: 'ArrowDown' }, 0, free)).toEqual({ type: 'move', to: 1 });
    expect(tickListKey({ key: 'ArrowDown' }, 3, free)).toEqual({ type: 'move', to: 3 });
    expect(tickListKey({ key: 'ArrowUp' }, 2, free)).toEqual({ type: 'move', to: 1 });
    expect(tickListKey({ key: 'ArrowUp' }, 0, free)).toEqual({ type: 'move', to: 0 });
  });

  it('Home and End go to the first and the last row', () => {
    expect(tickListKey({ key: 'Home' }, 2, free)).toEqual({ type: 'move', to: 0 });
    expect(tickListKey({ key: 'End' }, 1, free)).toEqual({ type: 'move', to: 3 });
  });

  it('Space ticks the row with the highlight', () => {
    expect(tickListKey({ key: ' ' }, 2, free)).toEqual({ type: 'toggle', row: 2 });
    // A highlight that points past the end is the last row.
    expect(tickListKey({ key: ' ' }, 9, free)).toEqual({ type: 'toggle', row: 3 });
  });

  it('a taken row cannot be ticked, and the list says which row was refused', () => {
    const taken = [false, true, false];
    expect(tickListKey({ key: ' ' }, 1, taken)).toEqual({ type: 'refused', row: 1 });
    expect(tickListKey({ key: ' ' }, 0, taken)).toEqual({ type: 'toggle', row: 0 });
    // The highlight can still be put on it, so that its reason can be read.
    expect(tickListKey({ key: 'ArrowDown' }, 0, taken)).toEqual({ type: 'move', to: 1 });
  });

  it('Alt with an arrow is not taken, nor is anything with Ctrl or the Windows key', () => {
    expect(tickListKey({ key: 'ArrowUp', altKey: true }, 1, free)).toBeNull();
    expect(tickListKey({ key: 'ArrowDown', altKey: true }, 1, free)).toBeNull();
    expect(tickListKey({ key: ' ', ctrlKey: true }, 1, free)).toBeNull();
    expect(tickListKey({ key: 'End', metaKey: true }, 1, free)).toBeNull();
  });

  it('other keys, and an empty list, are not taken', () => {
    expect(tickListKey({ key: 'Enter' }, 0, free)).toBeNull();
    expect(tickListKey({ key: 'a' }, 0, free)).toBeNull();
    expect(tickListKey({ key: 'PageDown' }, 0, free)).toBeNull();
    expect(tickListKey({ key: ' ' }, 0, [])).toBeNull();
  });
});

describe('the ticked rows', () => {
  it('a ticked row goes to the end; ticking it again takes it away', () => {
    expect(toggled([], 3)).toEqual([3]);
    expect(toggled([3], 1)).toEqual([3, 1]);
    expect(toggled([3, 1, 5], 1)).toEqual([3, 5]);
  });

  it('a row moves one place in the order, and stays at either end', () => {
    expect(movedInOrder([4, 7, 9], 7, -1)).toEqual([7, 4, 9]);
    expect(movedInOrder([4, 7, 9], 7, 1)).toEqual([4, 9, 7]);
    expect(movedInOrder([4, 7, 9], 4, -1)).toEqual([4, 7, 9]);
    expect(movedInOrder([4, 7, 9], 9, 1)).toEqual([4, 7, 9]);
    expect(movedInOrder([4, 7, 9], 5, 1)).toEqual([4, 7, 9]);
  });
});
