// Checks the small pieces of wording worked out from numbers.
import { describe, expect, it } from 'vitest';
import { fromWords, torqueWords } from './words';

describe('torqueWords', () => {
  it('prints a metric torque as given, with pounds beside it', () => {
    expect(torqueWords({ value: 0.6, unit: 'Nm' })).toEqual({ main: '0.6 N·m', other: '5.3 lbf·in', spoken: '0.6 newton metres' });
    expect(torqueWords({ value: 0.9, unit: 'Nm' })).toEqual({ main: '0.9 N·m', other: '8 lbf·in', spoken: '0.9 newton metres' });
    expect(torqueWords({ value: 90, unit: 'cNm' })).toEqual({ main: '90 cN·m', other: '8 lbf·in', spoken: '90 centinewton metres' });
    expect(torqueWords({ value: 6, unit: 'kgf-cm' })).toEqual({ main: '6 kgf·cm', other: '5.2 lbf·in', spoken: '6 kilogram-force centimetres' });
  });

  it('prints a torque given in pounds as given, with newton metres beside it', () => {
    expect(torqueWords({ value: 8, unit: 'in-lb' })).toEqual({ main: '8 lbf·in', other: '0.9 N·m', spoken: '8 inch-pounds' });
    expect(torqueWords({ value: 1, unit: 'ft-lb' })).toEqual({ main: '1 lbf·ft', other: '1.4 N·m', spoken: '1 foot-pound' });
  });

  it('says one of a unit in the singular', () => {
    expect(torqueWords({ value: 1, unit: 'Nm' }).spoken).toBe('1 newton metre');
    expect(torqueWords({ value: 1.5, unit: 'Nm' }).spoken).toBe('1.5 newton metres');
  });
});

describe('fromWords', () => {
  const frame = { up: '+Z', front: '-Y' } as const;

  it('needs no words for a piece that comes straight down', () => {
    expect(fromWords([0, 0, 1], frame)).toBeNull();
    expect(fromWords([0.1, 0, 5], frame)).toBeNull();
  });

  it('names the side a piece comes in from, as a person facing the front sees it', () => {
    expect(fromWords([0, 1, 0], frame)).toBe('from the rear');
    expect(fromWords([0, -1, 0], frame)).toBe('from the front');
    expect(fromWords([1, 0, 0], frame)).toBe('from the right');
    expect(fromWords([-1, 0, 0], frame)).toBe('from the left');
    expect(fromWords([0, 0, -1], frame)).toBe('from below');
    // Another model: +Y is up and the front is the +Z side.
    expect(fromWords([0, 0, -2], { up: '+Y', front: '+Z' })).toBe('from the rear');
    expect(fromWords([0, 3, 0], { up: '+Y', front: '+Z' })).toBeNull();
  });

  it('names two sides for a slanted way in, the side of the machine first', () => {
    expect(fromWords([0, -0.7, 0.7], frame)).toBe('from the front and above');
    expect(fromWords([0.6, 0.8, 0], frame)).toBe('from the rear and the right');
  });

  it('has nothing to say about no direction at all', () => {
    expect(fromWords([0, 0, 0], frame)).toBeNull();
  });
});
