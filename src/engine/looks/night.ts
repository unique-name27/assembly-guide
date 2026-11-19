/**
 * Night Lab: a dark room. A cool key light from the front, a pale warm light from behind that
 * draws a thin bright edge on every part (weak enough that one sheet of metal still reads as one
 * material), and a soft pool of light on the floor. The dark surfaces are lifted a little compared
 * with Studio so that black parts still stand apart from the room and from each other. The
 * selected part glows amber.
 */
import type { Look } from './look';

export const NIGHT: Look = {
  name: 'night',
  label: 'Night Lab',
  page: {
    scheme: 'dark',
    backdrop: '#0d1016',
    surface: '#171b22',
    surface2: '#20252e',
    ink: '#eef1f5',
    inkSoft: '#a7b0bd',
    line: '#343b47',
    accent: '#7db7ff',
    accentSoft: '#1d3557',
    warnInk: '#ffdf9e',
    warnBg: '#453510',
    failInk: '#ffc9cc',
    failBg: '#55191f',
    field: '#0f1318',
    fieldLine: '#7a8594',
    markerInk: '#ffffff',
    markerHalo: '#000000',
    markerDash: 'none',
    labelBg: '#eef1f5',
    labelInk: '#14171c',
    labelEdge: '#14171c',
    labelFont: 'inherit',
    labelRadius: '8px',
    shadow: '0 1px 2px rgb(0 0 0 / 40%), 0 8px 24px rgb(0 0 0 / 45%)',
  },
  background: { top: '#090c11', bottom: '#0e1218', floor: '#262d39', pool: 1, grid: null },
  exposure: 1.05,
  environment: 0.24,
  lights: {
    key: { colour: '#c6d8ff', intensity: 3.0, from: { up: 1, front: 0.36, right: -0.4 } },
    rim: { colour: '#ffe2c8', intensity: 1.1, from: { up: 0.6, front: -1, right: 0.35 } },
    fill: { sky: '#42506b', ground: '#15171c', intensity: 1.3 },
  },
  shadow: 0.5,
  occlusion: 1,
  classes: {
    sheet: { colour: '#b9bec6', metalness: 0.65, roughness: 0.48 },
    pcb: { colour: '#22704a', metalness: 0.05, roughness: 0.5, coat: 0.5 },
    module: { colour: '#33363d', metalness: 0.5, roughness: 0.48 },
    fastener: { colour: '#c3c8d0', metalness: 0.8, roughness: 0.34 },
    cable: { colour: '#34353b', metalness: 0, roughness: 0.85 },
    plastic: { colour: '#40434a', metalness: 0, roughness: 0.7 },
    metal: { colour: '#aeb4bc', metalness: 0.8, roughness: 0.38 },
    other: { colour: '#9aa0a8', metalness: 0.15, roughness: 0.6 },
  },
  cadColours: true,
  cadLightnessFloor: 0.2,
  painted: { metalness: 0.15, roughness: 0.5 },
  edges: null,
  trail: { colour: '#b9c6d8', opacity: 0.5, fastener: 0, selected: '#ffa424', casing: '#05070a', whileSelected: 0.4 },
  floorLabel: { ink: '#f2f4f7', plate: '#1a1f28', seenThrough: 0.4 },
  selection: { colour: '#ffa424', glow: 0.6, mix: 0.6, halo: 0.2, mute: 0.45 },
  // The step's pieces are a cold light blue against the amber of a selected part. Their marks are
  // near-white dashes with black between them.
  step: {
    colour: '#4cc2ff',
    mute: 0.3,
    ghost: { colour: '#4cc2ff', opacity: 0.32 },
    outline: { colour: '#eaf6ff', casing: '#05070a', dash: 9, gap: 6, rest: 0.6 },
    trail: '#eaf6ff',
    // Near black: the pieces are a light blue, and what lies between two of them is in shade.
    line: '#05070a',
    route: { colour: '#4cc2ff', faint: 0.8 },
    tube: { colour: '#34353b', metalness: 0, roughness: 0.85 },
  },
  ghost: 0.12,
  shadowApart: 0.45,
};
