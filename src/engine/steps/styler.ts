/**
 * The one owner of how each part is drawn: its tint, how far the other parts are calmed towards
 * grey, how see-through it is, and whether it is drawn at all. Selection, the step on show, the
 * fading of parts in the way and the pose of a step all change `state` and call apply(); nobody
 * else calls setTint, setMute, setOpacity or setVisible on the store. So a click can no longer
 * wipe what a step highlighted, and a change of look puts everything back.
 */
import type { Look } from '../looks/look';
import type { PartStore } from '../partStore';

export type TintKind = 'none' | 'step' | 'selected';

export interface StyleState {
  /** 'look': the whole model, as in "Look around". 'build': what is built so far and the step's pieces. */
  mode: 'look' | 'build';
  /** build: per part, 1 when it is drawn; null means every part is drawn. */
  shown: Uint8Array | null;
  /** build: per part, 1 for the pieces of the step on show; null for none. */
  inStep: Uint8Array | null;
  selected: number | null;
  /** Per part: how solid it is while it is in the way of something (1 solid). Kept exact, so what is drawn is the look's own number. */
  fade: Float64Array;
  /** Per part: how solid the pose makes it (a cable fading in), 1 otherwise. */
  poseOpacity: Float32Array;
  /** build: per part, 1 for a part the step on show asks to be taken off the picture (a cover that would hide the work); null or left out for none. */
  hidden?: Uint8Array | null;
  /** look: per part, 1 for a part that is marked (the parts a row of "Write the steps" means); null or left out for none. */
  marked?: Uint8Array | null;
  /** look: true while at least one part is marked. Kept beside `marked` so that the mute needs no pass over the parts. */
  markedAny?: boolean;
  /**
   * build: per part, 1 for a piece of the step on show that reads as one block with another of
   * the step's pieces (see oneBlock.ts); null or left out for none. Such a part carries its own
   * solid line while it is drawn in the step's colour.
   */
  stepLines?: Uint8Array | null;
  /** look: the same for the marked pieces. */
  markedLines?: Uint8Array | null;
}

/** A store that cannot draw a part's own line (a stand-in in a test) is simply not asked to. */
type StoreStyle = Pick<PartStore, 'setTint' | 'setMute' | 'setOpacity' | 'setVisible'> & Partial<Pick<PartStore, 'setOwnLine'>>;

/**
 * How one part is to be drawn. Pure. A part that is wholly see-through is not drawn at all, so it
 * cannot be clicked. `line`: it carries its own solid line, which only a part in the step's colour
 * does (the selected part keeps its own treatment).
 */
export function wantedStyle(part: number, state: StyleState): { visible: boolean; tint: TintKind; opacity: number; line: boolean } {
  const opacity = Math.min(state.fade[part] ?? 1, state.poseOpacity[part] ?? 1);
  const takenOff = state.mode === 'build' && !!state.hidden && state.hidden[part] === 1;
  const visible = (state.mode === 'look' || state.shown === null || state.shown[part] === 1) && opacity > 0 && !takenOff;
  let tint: TintKind = 'none';
  if (visible && state.selected === part) tint = 'selected';
  else if (visible && state.mode === 'build' && state.inStep !== null && state.inStep[part] === 1) tint = 'step';
  // Marked parts are drawn like the pieces of a step. The selected part keeps its own tint (tested above).
  else if (visible && state.mode === 'look' && state.marked?.[part] === 1) tint = 'step';
  const lines = state.mode === 'build' ? state.stepLines : state.markedLines;
  const line = tint === 'step' && lines?.[part] === 1;
  return { visible, tint, opacity, line };
}

/** How far the parts that are not tinted are calmed towards grey. Pure. */
export function wantedMute(state: StyleState, look: Look): number {
  if (state.selected !== null && wantedStyle(state.selected, state).visible) return look.selection.mute;
  if (state.mode === 'build') return look.step.mute;
  // With parts marked, everything else is calmed as far as it is for a step.
  return state.markedAny ? look.step.mute : 0;
}

export interface PartStyler {
  readonly state: StyleState;
  /** Writes to the store only what differs from what it wrote last. One pass over every part: for a change, not for every frame. */
  apply(): void;
  /** The same for the listed parts alone (the first `many` of the list; all of it when left out) and the mute: for every frame of a move or a fade. */
  applyFor(parts: ArrayLike<number>, many?: number): void;
  /** After setMaterials(), or a change of look: writes everything again. */
  reapply(): void;
  setLook(look: Look): void;
}

const TINTS: TintKind[] = ['none', 'step', 'selected'];

export function createPartStyler(store: StoreStyle, count: number, firstLook: Look): PartStyler {
  let look = firstLook;
  const state: StyleState = { mode: 'look', shown: null, inStep: null, selected: null, fade: new Float64Array(count).fill(1), poseOpacity: new Float32Array(count).fill(1) };
  // What was last written to the store. A new store draws every part, solid, with no tint and nothing muted.
  const visible = new Uint8Array(count).fill(1);
  const tint = new Uint8Array(count);
  const opacity = new Float64Array(count).fill(1);
  const line = new Uint8Array(count);
  let mute = 0;
  const colourOf = (kind: TintKind): string | null => (kind === 'selected' ? look.selection.colour : kind === 'step' ? look.step.colour : null);

  const one = (part: number, all: boolean) => {
    const want = wantedStyle(part, state);
    const wantVisible = want.visible ? 1 : 0;
    if (all || wantVisible !== visible[part]) {
      visible[part] = wantVisible;
      store.setVisible(part, want.visible);
    }
    const wantTint = TINTS.indexOf(want.tint);
    if (wantTint !== tint[part] || (all && wantTint !== 0)) {
      tint[part] = wantTint;
      store.setTint(part, colourOf(want.tint));
    }
    const wantOpacity = want.opacity;
    if (all || wantOpacity !== opacity[part]) {
      opacity[part] = wantOpacity;
      store.setOpacity(part, wantOpacity);
    }
    const wantLine = want.line ? 1 : 0;
    if (wantLine !== line[part] || (all && wantLine !== 0)) {
      line[part] = wantLine;
      store.setOwnLine?.(part, want.line);
    }
  };
  const muteNow = (all: boolean) => {
    const want = wantedMute(state, look);
    if (!all && want === mute) return;
    mute = want;
    store.setMute(want);
  };

  return {
    state,
    apply() {
      muteNow(false);
      for (let part = 0; part < count; part++) one(part, false);
    },
    applyFor(parts, many = parts.length) {
      muteNow(false);
      for (let listed = 0; listed < many; listed++) {
        const part = parts[listed] ?? -1;
        if (part >= 0 && part < count) one(part, false);
      }
    },
    reapply() {
      muteNow(true);
      for (let part = 0; part < count; part++) one(part, true);
    },
    setLook(next) {
      look = next;
    },
  };
}
