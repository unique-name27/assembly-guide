// Checks what the page says aloud for each step of the stand-in, and the words of the slider.
// The fourteen sentences are written out in full: a change of wording has to be made here too,
// where it can be read.
import { describe, expect, it } from 'vitest';
import { markSpots, marksAt, type Project } from '../engine/steps/marks';
import { compileGuide } from '../guide/compile';
import { newStepPose, stepPoseAt } from '../guide/pose';
import { standin } from '../guide/testfiles';
import { behindWords, doneSentence, inPlaceSentence, needWords, pausedSentence, peekSentence, scrubWords, shownOutSentence, stepSentence } from './announce';

const files = standin();
const plan = compileGuide(files.guide, files.parts);

const SENTENCES = [
  'Step 1 of 14. Lower the mainboard onto its nine posts and screw it down. You need: 1 Mainboard, 9 Screw M3 x 4 mm. Tools: Anti-static wrist strap; Phillips screwdriver, size 1, with a torque setting. Tighten to 0.6 newton metres.',
  'Step 2 of 14. Seat both processors. You need: 2 Processor.',
  'Step 3 of 14. Put thermal paste on both processors. You need: 1 syringe of Thermal paste.',
  'Step 4 of 14. Fit both heatsinks. You need: 2 Heatsink. Tool: Torx T30 screwdriver with a torque setting. Tighten to 0.9 newton metres.',
  'Step 5 of 14. Push in the 16 memory modules. You need: 16 Memory module.',
  'Step 6 of 14. Connect the drive data cable. You need: 1 Drive data cable. From: Mainboard, DATA 1, front edge, right-hand end. To: Drive board, DATA, right-hand end, facing the side of the case.',
  'Step 7 of 14. Connect the fan cable. You need: 1 Fan cable. From: Mainboard, FAN, front edge, left-hand end. To: Fan wall, FAN IN, on the back of the fan wall, left of the middle.',
  'Step 8 of 14. Connect the two cables that run along the floor. You need: 1 Mainboard power cable, 1 Network card cable. Mainboard power cable. From: Power board, MB PWR, left-hand end, on the side facing the front. To: Mainboard, PWR 1, rear edge, right of the middle. Network card cable. From: Mainboard, NIC, rear edge, right-hand end. To: Network card, SIDEBAND, front edge of the card.',
  'Step 9 of 14. Fit the air cover over the processors and memory. You need: 1 Air cover.',
  'Step 10 of 14. Lower the GPU board and plug in its two power cables. You need: 1 GPU board, 1 GPU power cable, 1 GPU power cable. GPU power cable. From: Power board, GPU PWR 1, on the side facing the front. To: GPU board, PWR IN 1, front edge, on top. GPU power cable. From: Power board, GPU PWR 2, on the side facing the front. To: GPU board, PWR IN 2, front edge, on top.',
  'Step 11 of 14. Push in the eight GPU modules. You need: 8 GPU module.',
  'Step 12 of 14. Close the lid and fit its 16 screws. You need: 1 Lid, 16 Screw M3 x 4 mm. Tool: Phillips screwdriver, size 1, with a torque setting. Tighten to 0.6 newton metres.',
  'Step 13 of 14. Slide in the eight drives from the front. You need: 8 Drive.',
  'Step 14 of 14. Slide in the four power supplies from the rear. You need: 4 Power supply.',
];

describe('stepSentence', () => {
  it('reads each of the 14 steps of the stand-in as written here', () => {
    expect(plan.steps.map((_, n) => stepSentence(plan, n, false))).toEqual(SENTENCES);
  });

  it('with a warning that has not been confirmed: the warning first, and what to do about it last', () => {
    expect(stepSentence(plan, 0, true)).toBe(
      `Warning: Static can damage the boards. Put on the wrist strap and clip it to bare metal on the case before you touch any board. ${SENTENCES[0]} Read the warning, then press I have read this, to see the move.`,
    );
    expect(stepSentence(plan, 13, true)).toMatch(/^Warning: Do not plug in any power cord yet\./);
  });

  it('names both connectors of every cable, in different words', () => {
    const cables = plan.cables.map((cable) => cable.step);
    for (const n of new Set(cables)) {
      const pairs = [...stepSentence(plan, n, false).matchAll(/From: (.+?)\. To: (.+?)\./g)];
      expect(pairs.length).toBe(cables.filter((step) => step === n).length);
      for (const pair of pairs) expect(pair[1]).not.toBe(pair[2]);
    }
  });

  it('past the last step it says the guide is done', () => {
    expect(stepSentence(plan, 14, false)).toBe('All 14 steps are done.');
  });
});

describe('the short sentences', () => {
  it('say a step is in place, that all are done, and where the place is', () => {
    expect(inPlaceSentence(5)).toBe('Step 6 is in place.');
    expect(shownOutSentence(5)).toBe('Step 6 is shown with its parts out.');
    expect(pausedSentence(5)).toBe('Step 6 is paused.');
    expect(doneSentence(14)).toBe('All 14 steps are done.');
    expect(peekSentence(2, 6, 14)).toBe('You are looking at step 3. Your place is step 7.');
    expect(peekSentence(2, null, 14)).toBe('You are looking at step 3. You have not started yet.');
    expect(peekSentence(14, 3, 14)).toBe('You are looking at the end of the guide. Your place is step 4.');
    expect(peekSentence(3, 14, 14)).toBe('You are looking at step 4. Your place is the end of the guide.');
  });

  it('say how many of a thing a step needs', () => {
    expect(needWords({ qty: 9, unit: null, name: 'Screw M3 x 4 mm' })).toBe('9 Screw M3 x 4 mm');
    expect(needWords({ qty: 1, unit: 'syringe', name: 'Thermal paste' })).toBe('1 syringe of Thermal paste');
  });
});

describe('scrubWords', () => {
  it('says "Parts out" at the start and "In place" at the end', () => {
    for (let n = 0; n < plan.steps.length; n++) {
      if (!(plan.steps[n]?.durationMs ?? 0)) continue;
      expect(scrubWords(plan, n, 0)).toBe('Parts out');
      expect(scrubWords(plan, n, 1)).toBe('In place');
    }
  });

  it('names the numbered screw that is going in', () => {
    // Step 1: the board first, then nine numbered screws one after another.
    expect(scrubWords(plan, 0, 0.1)).toBe('10% of the way in');
    expect(scrubWords(plan, 0, 0.3)).toBe('Number 1 of 9 going in');
    // Half way the fourth screw has set off too, but the third is not down yet: the third is the one named (and marked).
    expect(scrubWords(plan, 0, 0.5)).toBe('Number 3 of 9 going in');
    expect(scrubWords(plan, 0, 0.95)).toBe('Number 9 of 9 going in');
  });

  it('names the same number as the picture marks as going in, at twenty places along step 1 and step 12', () => {
    const flat: Project = (point) => ({ x: point[0], y: point[1], visible: true });
    for (const n of [0, 11]) {
      const spots = markSpots(plan, n, files.parts).filter((spot) => spot.kind === 'number');
      const pose = newStepPose(plan, n);
      let named = 0;
      for (let place = 1; place <= 20; place++) {
        const t = place / 21;
        const marks = marksAt(spots, stepPoseAt(plan, n, t, pose), flat);
        const now = marks.filter((mark) => mark.state === 'now').map((mark) => Number(mark.label));
        const said = /^Number (\d+) of (\d+) going in$/.exec(scrubWords(plan, n, t));
        if (said) {
          named += 1;
          // The words name a number: the picture gives that one, and only that one, the bold ring;
          // every lower number is ticked and every higher one is still an open ring.
          expect(now, `step ${n + 1} at ${t.toFixed(3)}`).toEqual([Number(said[1])]);
          expect(Number(said[2])).toBe(spots.length);
          for (const mark of marks) expect(mark.state, `mark ${mark.label} at ${t.toFixed(3)}`).toBe(Number(mark.label) < Number(said[1]) ? 'done' : Number(mark.label) === Number(said[1]) ? 'now' : 'todo');
        } else {
          // No number in the words: the picture's bold ring (if any) is on a fastener that has not set off yet.
          for (const number of now) {
            const mover = plan.steps[n]?.movers.find((each) => each.number === number);
            expect(t <= (mover?.begin ?? -1), `step ${n + 1} at ${t.toFixed(3)}: number ${number} is marked as going in and has set off, but the words do not name it`).toBe(true);
          }
        }
      }
      // Step 1 numbers its nine screws (most of the way is spent on them); the lid's screws have no order, so no number is ever said or marked.
      if (n === 0) expect(named).toBeGreaterThanOrEqual(12);
      else expect(named + spots.length).toBe(0);
    }
  });

  it('says how far in the pieces are when nothing is numbered', () => {
    expect(scrubWords(plan, 4, 0.5)).toBe('Half way in');
    expect(scrubWords(plan, 4, 0.25)).toBe('25% of the way in');
    expect(scrubWords(plan, 4, 0.999)).toBe('99% of the way in');
    expect(scrubWords(plan, 4, 0.001)).toBe('1% of the way in');
  });

  it('says which numbers stay behind a part in the picture, in one plain line, and nothing when none does', () => {
    expect(behindWords([])).toBeNull();
    expect(behindWords([7])).toBe('Number 7 is behind another part. Its mark is fainter, with a dashed edge.');
    expect(behindWords([9, 3])).toBe('Numbers 3 and 9 are behind other parts. Their marks are fainter, with a dashed edge.');
    expect(behindWords([9, 3, 7, 7])).toBe('Numbers 3, 7 and 9 are behind other parts. Their marks are fainter, with a dashed edge.');
    // Not a number of a piece: left out.
    expect(behindWords([0])).toBeNull();
  });

  it('says so when nothing moves: a step with no shape, and past the last step', () => {
    expect(scrubWords(plan, 2, 0.5)).toBe('Nothing moves');
    expect(scrubWords(plan, 14, 1)).toBe('Nothing moves');
  });
});
