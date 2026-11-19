// The sentence about the piece on show stays true to the picture: the engine says where the marked
// pieces stand across the picture, and when the camera has come round to the other side (the
// machine's left drawn on the right) the sentence is made again, with where the pieces now stand.
// The words themselves are checked in words.test.ts and placeInRow.test.ts.
import { describe, expect, it } from 'vitest';
import { createPicture, type MarkFacts, type PictureEngine } from './picture';

type Spot = Parameters<Parameters<NonNullable<PictureEngine['on']>>[1]>[0][number];

function rig() {
  let heard: ((spots: readonly Spot[]) => void) | null = null;
  const facts: MarkFacts[] = [];
  const engine: PictureEngine = {
    selectPart: () => undefined,
    selected: () => null,
    markParts: () => undefined,
    frameParts: () => undefined,
    on: (_type, listener) => {
      heard = listener;
      return () => undefined;
    },
  };
  const picture = createPicture(engine, (each) => {
    facts.push(each);
    const place = each.across.get('left') !== undefined && each.across.get('right') !== undefined ? ((each.across.get('left') ?? 0) < (each.across.get('right') ?? 0) ? 'drawn on the left' : 'drawn on the right') : 'not known';
    return `${each.count} marked; on show: ${each.shown?.id ?? 'none'}, ${place}`;
  });
  const tell = (left: number, right: number, visible = true) =>
    heard?.([
      { id: 'left', behind: false, spot: { x: left, visible } },
      { id: 'right', behind: false, spot: { x: right, visible } },
    ]);
  return { picture, facts, tell };
}

describe('where the marked pieces stand across the picture', () => {
  it('is handed to the sentence, and the sentence is made again when the order from the left changes, not as the view moves', () => {
    const { picture, facts, tell } = rig();
    picture.mark(['left', 'right'], { pieces: [['left'], ['right']], shown: 0, what: 'Heatsink' });
    expect(picture.words.peek()).toBe('2 marked; on show: left, not known');
    tell(674, 703);
    expect(picture.words.peek()).toBe('2 marked; on show: left, drawn on the left');
    expect(picture.across().get('left')).toBe(674);
    const made = facts.length;
    // The view moves a little, the order stays: nothing is made again.
    tell(660, 690);
    expect(facts.length).toBe(made);
    expect(picture.across().get('left')).toBe(660);
    // The camera has come round to the rear (as at 320 x 568): the machine's left one is drawn on the right.
    tell(168.3, 152);
    expect(facts.length).toBe(made + 1);
    expect(picture.words.peek()).toBe('2 marked; on show: left, drawn on the right');
    // A piece out of the picture is left out.
    tell(168.3, 152, false);
    expect(picture.across().size).toBe(0);
  });
});
