// Checks the one owner of how a part is drawn: its tint, the calming of the others, how
// see-through it is and whether it is drawn at all.
import { describe, expect, it } from 'vitest';
import { STUDIO } from '../looks/studio';
import { createPartStyler, wantedMute, wantedStyle, type StyleState } from './styler';

const state = (count: number, over: Partial<StyleState> = {}): StyleState => ({
  mode: 'look',
  shown: null,
  inStep: null,
  selected: null,
  fade: new Float64Array(count).fill(1),
  poseOpacity: new Float32Array(count).fill(1),
  ...over,
});

/** A store that only writes down what it was asked to do. */
function recorder() {
  const calls: string[] = [];
  return {
    calls,
    store: {
      setVisible: (part: number, visible: boolean) => void calls.push(`visible ${part} ${visible}`),
      setTint: (part: number, colour: unknown) => void calls.push(`tint ${part} ${String(colour)}`),
      setOpacity: (part: number, opacity: number) => void calls.push(`opacity ${part} ${opacity}`),
      setMute: (amount: number) => void calls.push(`mute ${amount}`),
    },
  };
}

describe('wantedStyle', () => {
  it('draws every part, plain, in "Look around"', () => {
    expect(wantedStyle(1, state(3))).toEqual({ visible: true, tint: 'none', opacity: 1, line: false });
    // What a step would show or tint plays no part outside build mode.
    expect(wantedStyle(1, state(3, { shown: new Uint8Array(3), inStep: new Uint8Array([1, 1, 1]) }))).toEqual({ visible: true, tint: 'none', opacity: 1, line: false });
  });

  it('while building, draws only what is shown and tints the step\'s own pieces', () => {
    const building = state(3, { mode: 'build', shown: new Uint8Array([1, 1, 0]), inStep: new Uint8Array([0, 1, 0]) });
    expect(wantedStyle(0, building)).toEqual({ visible: true, tint: 'none', opacity: 1, line: false });
    expect(wantedStyle(1, building)).toEqual({ visible: true, tint: 'step', opacity: 1, line: false });
    expect(wantedStyle(2, building)).toEqual({ visible: false, tint: 'none', opacity: 1, line: false });
  });

  it('puts the selection tint over the step tint', () => {
    const building = state(3, { mode: 'build', shown: new Uint8Array([1, 1, 0]), inStep: new Uint8Array([0, 1, 0]), selected: 1 });
    expect(wantedStyle(1, building).tint).toBe('selected');
    expect(wantedStyle(0, state(3, { selected: 0 })).tint).toBe('selected');
  });

  it('gives a selected part that is not drawn nothing at all', () => {
    const building = state(3, { mode: 'build', shown: new Uint8Array([1, 1, 0]), inStep: new Uint8Array([0, 1, 0]), selected: 2 });
    expect(wantedStyle(2, building)).toEqual({ visible: false, tint: 'none', opacity: 1, line: false });
  });

  it('takes the more see-through of the fade and the pose, and does not draw a part that is wholly see-through', () => {
    const fade = new Float64Array([0.14, 1, 1]);
    const poseOpacity = new Float32Array([1, 0.5, 0]);
    const now = state(3, { fade, poseOpacity });
    expect(wantedStyle(0, now).opacity).toBe(0.14);
    expect(wantedStyle(1, now).opacity).toBe(0.5);
    expect(wantedStyle(2, now)).toEqual({ visible: false, tint: 'none', opacity: 0, line: false });
  });
});

describe('wantedMute', () => {
  it('calms the other parts as the look says: for a selection, for a step, or not at all', () => {
    expect(wantedMute(state(3), STUDIO)).toBe(0);
    expect(wantedMute(state(3, { selected: 1 }), STUDIO)).toBe(STUDIO.selection.mute);
    expect(wantedMute(state(3, { mode: 'build', shown: new Uint8Array([1, 1, 1]) }), STUDIO)).toBe(STUDIO.step.mute);
    expect(wantedMute(state(3, { mode: 'build', shown: new Uint8Array([1, 1, 1]), selected: 1 }), STUDIO)).toBe(STUDIO.selection.mute);
    // A selected part that is not drawn calms nothing more than the step does.
    expect(wantedMute(state(3, { mode: 'build', shown: new Uint8Array([1, 0, 1]), selected: 1 }), STUDIO)).toBe(STUDIO.step.mute);
  });
});

describe('the styler', () => {
  it('writes nothing for a model as it was loaded', () => {
    const { calls, store } = recorder();
    createPartStyler(store, 4, STUDIO).apply();
    expect(calls).toEqual([]);
  });

  it('writes only what changed, and nothing the second time', () => {
    const { calls, store } = recorder();
    const styler = createPartStyler(store, 4, STUDIO);
    styler.state.selected = 2;
    styler.apply();
    expect(calls).toEqual([`mute ${STUDIO.selection.mute}`, `tint 2 ${STUDIO.selection.colour}`]);
    calls.length = 0;
    styler.apply();
    expect(calls).toEqual([]);
    // Another part is chosen: the old tint goes, the new one comes, the mute stays.
    styler.state.selected = 0;
    styler.apply();
    expect(calls).toEqual([`tint 0 ${STUDIO.selection.colour}`, 'tint 2 null']);
  });

  it('shows a step: parts not fitted yet go, the step\'s pieces are tinted, the rest are calmed', () => {
    const { calls, store } = recorder();
    const styler = createPartStyler(store, 4, STUDIO);
    Object.assign(styler.state, { mode: 'build', shown: new Uint8Array([1, 1, 0, 0]), inStep: new Uint8Array([0, 1, 0, 0]) });
    styler.apply();
    expect(calls).toEqual([`mute ${STUDIO.step.mute}`, `tint 1 ${STUDIO.step.colour}`, 'visible 2 false', 'visible 3 false']);
    calls.length = 0;
    // Back to "Look around": everything is as it was loaded.
    Object.assign(styler.state, { mode: 'look', shown: null, inStep: null });
    styler.apply();
    expect(calls).toEqual(['mute 0', 'tint 1 null', 'visible 2 true', 'visible 3 true']);
  });

  it('touches only the listed parts in applyFor, however many there are', () => {
    const { calls, store } = recorder();
    const styler = createPartStyler(store, 1000, STUDIO);
    styler.state.poseOpacity[7] = 0.25;
    styler.state.poseOpacity[900] = 0.5; // not listed: left for later
    styler.applyFor([7, 8]);
    expect(calls).toEqual(['opacity 7 0.25']);
    calls.length = 0;
    // Only the first of the list, when told how many count.
    styler.state.fade[8] = 0.14;
    styler.state.fade[9] = 0.14;
    styler.applyFor(new Int32Array([8, 9]), 1);
    expect(calls).toEqual(['opacity 8 0.14']);
    calls.length = 0;
    styler.apply();
    expect(calls).toEqual(['opacity 9 0.14', 'opacity 900 0.5']);
  });

  it('writes everything again after the materials changed, in the new look\'s colours', () => {
    const { calls, store } = recorder();
    const styler = createPartStyler(store, 3, STUDIO);
    Object.assign(styler.state, { mode: 'build', shown: new Uint8Array([1, 1, 0]), inStep: new Uint8Array([0, 1, 0]), selected: 0 });
    styler.apply();
    calls.length = 0;
    const other = { ...STUDIO, selection: { ...STUDIO.selection, colour: '#00ff00', mute: 0.2 }, step: { ...STUDIO.step, colour: '#ff00ff', mute: 0.1 } };
    styler.setLook(other);
    styler.reapply();
    expect(calls).toEqual(['mute 0.2', 'visible 0 true', 'tint 0 #00ff00', 'opacity 0 1', 'visible 1 true', 'tint 1 #ff00ff', 'opacity 1 1', 'visible 2 false', 'opacity 2 1']);
  });
});

describe('marked parts ("Write the steps")', () => {
  it('gives a marked part the tint of a step in "Look around", and none while building', () => {
    const marked = new Uint8Array([0, 1, 1]);
    expect(wantedStyle(1, state(3, { marked, markedAny: true }))).toEqual({ visible: true, tint: 'step', opacity: 1, line: false });
    expect(wantedStyle(0, state(3, { marked, markedAny: true })).tint).toBe('none');
    // While building, only the step's own pieces are tinted: a mark left over plays no part.
    const building = state(3, { mode: 'build', shown: new Uint8Array([1, 1, 1]), inStep: new Uint8Array([1, 0, 0]), marked, markedAny: true });
    expect(wantedStyle(1, building).tint).toBe('none');
    expect(wantedStyle(0, building).tint).toBe('step');
  });

  it('lets the selected part keep its own tint', () => {
    const now = state(3, { marked: new Uint8Array([0, 1, 1]), markedAny: true, selected: 1 });
    expect(wantedStyle(1, now).tint).toBe('selected');
    expect(wantedStyle(2, now).tint).toBe('step');
    // ...and the calming is then the selection's.
    expect(wantedMute(now, STUDIO)).toBe(STUDIO.selection.mute);
  });

  it('calms the other parts as for a step while anything is marked, and not at all after clearing', () => {
    const { calls, store } = recorder();
    const styler = createPartStyler(store, 3, STUDIO);
    styler.state.marked = new Uint8Array([0, 1, 0]);
    styler.state.markedAny = true;
    expect(wantedMute(styler.state, STUDIO)).toBe(STUDIO.step.mute);
    styler.apply();
    expect(calls).toEqual([`mute ${STUDIO.step.mute}`, `tint 1 ${STUDIO.step.colour}`]);
    calls.length = 0;
    styler.state.marked = null;
    styler.state.markedAny = false;
    expect(wantedMute(styler.state, STUDIO)).toBe(0);
    styler.apply();
    expect(calls).toEqual(['mute 0', 'tint 1 null']);
  });
});

describe("a piece's own line", () => {
  /** A store that can also draw a part's own line. */
  function lineRecorder() {
    const { calls, store } = recorder();
    return { calls, store: { ...store, setOwnLine: (part: number, on: boolean) => void calls.push(`line ${part} ${on}`) } };
  }

  it('is carried by a piece of the step that reads as one block, for as long as it is in the step colour', () => {
    const stepLines = new Uint8Array([0, 1, 1, 1]);
    const building = state(4, { mode: 'build', shown: new Uint8Array([1, 1, 1, 0]), inStep: new Uint8Array([1, 1, 1, 1]), stepLines });
    expect(wantedStyle(0, building).line).toBe(false); // in the step, but by itself
    expect(wantedStyle(1, building).line).toBe(true);
    expect(wantedStyle(3, building).line).toBe(false); // not drawn: no line
    // The selected part keeps its own treatment, and no line.
    expect(wantedStyle(2, { ...building, selected: 2 }).line).toBe(false);
    // Faded, or fading in: the line stays (the store draws it as strong as the part).
    const fading = { ...building, poseOpacity: new Float32Array([1, 0.5, 1, 1]) };
    expect(wantedStyle(1, fading)).toEqual({ visible: true, tint: 'step', opacity: 0.5, line: true });
    // What a step said plays no part in "Look around", nor what was marked while building.
    expect(wantedStyle(1, state(4, { stepLines, inStep: new Uint8Array([1, 1, 1, 1]) })).line).toBe(false);
    expect(wantedStyle(1, { ...building, markedLines: stepLines, stepLines: null }).line).toBe(false);
  });

  it('is carried by a marked piece that reads as one block in "Look around"', () => {
    const now = state(3, { marked: new Uint8Array([1, 1, 0]), markedAny: true, markedLines: new Uint8Array([1, 1, 1]) });
    expect(wantedStyle(0, now).line).toBe(true);
    expect(wantedStyle(2, now).line).toBe(false); // not marked, so not in the step colour
  });

  it('is written only when it changes, and goes with the step', () => {
    const { calls, store } = lineRecorder();
    const styler = createPartStyler(store, 3, STUDIO);
    Object.assign(styler.state, { mode: 'build', shown: new Uint8Array([1, 1, 1]), inStep: new Uint8Array([0, 1, 1]), stepLines: new Uint8Array([0, 1, 1]) });
    styler.apply();
    expect(calls.filter((call) => call.startsWith('line'))).toEqual(['line 1 true', 'line 2 true']);
    calls.length = 0;
    styler.applyFor([1, 2]);
    expect(calls).toEqual([]);
    // The selection takes one of them over.
    styler.state.selected = 1;
    styler.apply();
    expect(calls.filter((call) => call.startsWith('line'))).toEqual(['line 1 false']);
    calls.length = 0;
    Object.assign(styler.state, { mode: 'look', shown: null, inStep: null, stepLines: null, selected: null });
    styler.apply();
    expect(calls.filter((call) => call.startsWith('line'))).toEqual(['line 2 false']);
  });

  it('is written again after a change of look', () => {
    const { calls, store } = lineRecorder();
    const styler = createPartStyler(store, 2, STUDIO);
    Object.assign(styler.state, { mode: 'build', shown: new Uint8Array([1, 1]), inStep: new Uint8Array([1, 1]), stepLines: new Uint8Array([1, 1]) });
    styler.apply();
    calls.length = 0;
    styler.reapply();
    expect(calls.filter((call) => call.startsWith('line'))).toEqual(['line 0 true', 'line 1 true']);
  });
});
