// Which side the camera takes for marked pieces, and how far back it stands: the side with the most pieces in plain sight, the author's own winning ties.
import { describe, expect, it } from 'vitest';
import { chooseMarkSide, chooseStand, FRONT_FILLED, frontFills, MARKS_APART, sideIsFine } from './markSide';

describe('two pieces that read as one (fourth round)', () => {
  it('the side held is not fine when one of two pieces has its middle behind the other, or their marks stand close together', () => {
    expect(sideIsFine({ plain: 2, front: 0, middles: 2, apart: 120 }, 2)).toBe(true);
    expect(sideIsFine({ plain: 2, front: 0, middles: 1, apart: 120 }, 2)).toBe(false);
    expect(sideIsFine({ plain: 2, front: 0, middles: 2, apart: MARKS_APART - 1 }, 2)).toBe(false);
  });

  it('of sides that show both pieces, the one with more of their own middles in sight is taken, also against the side held', () => {
    expect(chooseMarkSide([{ plain: 2, front: 0, middles: 1, apart: 30 }, { plain: 2, front: 0, middles: 2, apart: 100 }], 2)).toBe(1);
    expect(chooseMarkSide([{ plain: 2, front: 0, middles: 2, apart: 100 }, { plain: 2, front: 0, middles: 1, apart: 300 }], 2)).toBe(0);
    // More pieces in plain sight still comes first.
    expect(chooseMarkSide([{ plain: 2, front: 0, middles: 1, apart: 30 }, { plain: 1, front: 0, middles: 1, apart: 200 }], 2)).toBe(0);
  });

  it('with the same middles in sight: marks that stand close together give way to a side from which they stand clearly further apart', () => {
    expect(chooseMarkSide([{ plain: 2, front: 0, middles: 2, apart: 30 }, { plain: 2, front: 0, middles: 2, apart: 44 }, { plain: 2, front: 0, middles: 2, apart: 90 }], 2)).toBe(2);
    // Marks that stand apart already: the side held stays, however far apart they stand from another.
    expect(chooseMarkSide([{ plain: 2, front: 0, middles: 2, apart: 60 }, { plain: 2, front: 0, middles: 2, apart: 400 }], 2)).toBe(0);
    // A little further apart is no reason to turn the picture.
    expect(chooseMarkSide([{ plain: 2, front: 0, middles: 2, apart: 30 }, { plain: 2, front: 0, middles: 2, apart: 36 }], 2)).toBe(0);
  });

});

describe('the side the camera takes for marked pieces', () => {
  it('the own side is fine when every piece is in sight, the piece on show among them, and one piece alone is seen nearly whole', () => {
    expect(sideIsFine({ plain: 9, front: 0.1 }, 9)).toBe(true);
    expect(sideIsFine({ plain: 8, front: 0 }, 9)).toBe(false);
    // (What stands in front is a matter of how far back to stand, not of the side.)
    expect(sideIsFine({ plain: 9, front: 0.4 }, 9)).toBe(true);
    expect(sideIsFine({ plain: 1, front: 0, seen: 0.5 }, 1)).toBe(false);
    expect(sideIsFine({ plain: 1, front: 0, seen: 0.9 }, 1)).toBe(true);
    expect(sideIsFine({ plain: 8, front: 0, focus: false }, 8)).toBe(false);
  });

  it('stays on the own side when no other shows more', () => {
    expect(chooseMarkSide([{ plain: 5, front: 0 }], 9)).toBe(0);
    expect(chooseMarkSide([{ plain: 5, front: 0 }, { plain: 5, front: 0 }, { plain: 4, front: 0 }], 9)).toBe(0);
    expect(chooseMarkSide([], 3)).toBe(0);
    // The own side wins a tie, also when less stands in front on the other.
    expect(chooseMarkSide([{ plain: 2, front: 0.5 }, { plain: 2, front: 0.1 }], 2)).toBe(0);
  });

  it('takes the side that shows the most pieces, one more is enough, the first of equals', () => {
    expect(chooseMarkSide([{ plain: 4, front: 0 }, { plain: 7, front: 0 }, { plain: 9, front: 0 }, { plain: 9, front: 0 }], 9)).toBe(2);
    // The nine screws as an author meets them: 4 in sight from the own side, 5 from two others.
    expect(chooseMarkSide([{ plain: 4, front: 0.29 }, { plain: 3, front: 0 }, { plain: 3, front: 0 }, { plain: 4, front: 0 }, { plain: 5, front: 0 }, { plain: 4, front: 0 }, { plain: 5, front: 0 }, { plain: 4, front: 0 }], 9)).toBe(4);
    // More than half are in sight already: one more is still taken.
    expect(chooseMarkSide([{ plain: 5, front: 0 }, { plain: 6, front: 0 }], 9)).toBe(1);
    // One hidden piece of one: any side that shows it.
    expect(chooseMarkSide([{ plain: 0, front: 0 }, { plain: 0, front: 0 }, { plain: 1, front: 0 }], 1)).toBe(2);
    expect(chooseMarkSide([{ plain: 1, front: 0 }, { plain: 2, front: 0 }], 2)).toBe(1);
  });

  it('never takes a side that shows fewer pieces than the own one', () => {
    expect(chooseMarkSide([{ plain: 6, front: 0.6 }, { plain: 5, front: 0 }], 9)).toBe(0);
  });

  it('of two other sides that show as many, takes the one with clearly less in front', () => {
    expect(chooseMarkSide([{ plain: 1, front: 0 }, { plain: 2, front: 0.5 }, { plain: 2, front: 0.45 }, { plain: 2, front: 0.1 }], 2)).toBe(3);
    expect(chooseMarkSide([{ plain: 1, front: 0 }, { plain: 2, front: 0.2 }, { plain: 2, front: 0.15 }], 2)).toBe(1);
  });

  it('one piece alone: the side from which clearly more of it is seen, when it is not seen plainly from the own side', () => {
    // A board with a cover over its middle: in sight by the count, half hidden; another side shows nearly all of it.
    expect(chooseMarkSide([{ plain: 1, front: 0, seen: 0.5 }, { plain: 1, front: 0, seen: 0.6 }, { plain: 1, front: 0, seen: 0.95 }], 1)).toBe(2);
    expect(chooseMarkSide([{ plain: 1, front: 0, seen: 0.5 }, { plain: 1, front: 0, seen: 0.6 }], 1)).toBe(0);
    expect(chooseMarkSide([{ plain: 1, front: 0, seen: 0.9 }, { plain: 1, front: 0, seen: 1 }], 1)).toBe(0);
    // In sight comes before how much of it: a side that shows the piece beats one that shows more of a piece counted as behind.
    expect(chooseMarkSide([{ plain: 0, front: 0, seen: 0.3 }, { plain: 1, front: 0, seen: 0.35 }, { plain: 1, front: 0, seen: 0.8 }], 1)).toBe(2);
  });

  it('the piece on show comes first: a side that shows it beats a side that shows more of the others', () => {
    expect(chooseMarkSide([{ plain: 7, front: 0, focus: false }, { plain: 5, front: 0, focus: true }, { plain: 6, front: 0, focus: true }], 8)).toBe(2);
    // In sight from the own side: the own side stays unless another shows more pieces.
    expect(chooseMarkSide([{ plain: 7, front: 0, focus: true }, { plain: 7, front: 0, focus: true }], 8)).toBe(0);
    // In sight from nowhere: the most pieces, the own side winning ties.
    expect(chooseMarkSide([{ plain: 7, front: 0, focus: false }, { plain: 7, front: 0, focus: false }], 8)).toBe(0);
  });
});

describe('how far back the camera stands', () => {
  it('7 of 24 spots filled by what stands in front counts as a filled picture', () => {
    expect(frontFills(7 / 24)).toBe(true);
    expect(frontFills(6 / 24)).toBe(false);
    expect(FRONT_FILLED).toBeCloseTo(0.2917, 3);
  });

  it('stays at the closest place while little stands in front', () => {
    expect(chooseStand({ plain: 9, front: 6 / 24 }, [{ back: 1.5, plain: 9, front: 0 }])).toBe(1);
  });

  it('takes the first place from which the picture is no longer filled', () => {
    expect(chooseStand({ plain: 9, front: 7 / 24 }, [{ back: 1.5, plain: 9, front: 0.25 }, { back: 2.2, plain: 9, front: 0.1 }])).toBe(1.5);
    expect(chooseStand({ plain: 9, front: 0.6 }, [{ back: 1.5, plain: 9, front: 0.5 }, { back: 2.2, plain: 9, front: 0.2 }, { back: 3.2, plain: 9, front: 0 }])).toBe(2.2);
  });

  it('or the one from which it is filled least, when that is clearly less', () => {
    expect(chooseStand({ plain: 9, front: 0.6 }, [{ back: 1.5, plain: 9, front: 0.55 }, { back: 2.2, plain: 9, front: 0.45 }])).toBe(2.2);
    expect(chooseStand({ plain: 9, front: 0.6 }, [{ back: 1.5, plain: 9, front: 0.58 }, { back: 2.2, plain: 9, front: 0.55 }])).toBe(1);
  });

  it('never a place from which fewer pieces are in plain sight: the marks are drawn by the count the side was chosen by', () => {
    expect(chooseStand({ plain: 2, front: 0.5 }, [{ back: 1.5, plain: 2, front: 0.4 }, { back: 2.2, plain: 1, front: 0.1 }, { back: 3.2, plain: 0, front: 0 }])).toBe(1.5);
    expect(chooseStand({ plain: 2, front: 0.5 }, [{ back: 1.5, plain: 1, front: 0.1 }])).toBe(1);
  });
});
