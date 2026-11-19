/**
 * Studio: a product photograph. A soft light backdrop that fades into the floor, a warm key light
 * with a soft shadow, and believable materials for each class of part. Colours from the CAD file
 * are kept. Bare sheet metal is a mid steel grey, a clear step darker than the floor, so the
 * chassis has an outline of its own; the selected part is warm orange, a colour bare hardware
 * rarely has.
 */
import type { Look } from './look';

export const STUDIO: Look = {
  name: 'studio',
  label: 'Studio',
  page: {
    scheme: 'light',
    backdrop: '#e9eaec',
    surface: '#fbfbfc',
    surface2: '#f1f2f4',
    ink: '#1b1e23',
    inkSoft: '#535a64',
    line: '#d3d6db',
    accent: '#1b5fc4',
    accentSoft: '#e2ecfb',
    warnInk: '#7a4d00',
    warnBg: '#fff1cc',
    failInk: '#9b1c23',
    failBg: '#fde4e6',
    field: '#ffffff',
    fieldLine: '#858b94',
    markerInk: '#1b1e23',
    markerHalo: '#ffffff',
    markerDash: 'none',
    labelBg: '#1b1e23',
    labelInk: '#ffffff',
    labelEdge: '#ffffff',
    labelFont: 'inherit',
    labelRadius: '8px',
    shadow: '0 1px 2px rgb(0 0 0 / 6%), 0 8px 24px rgb(0 0 0 / 7%)',
  },
  background: { top: '#eceef1', bottom: '#cfd4db', floor: '#e3e6ea', pool: 1, grid: null },
  exposure: 1,
  environment: 0.85,
  lights: {
    // High, a little in front, and on the viewer's left: the default view looks from the front
    // right, so the side it sees falls into shade and the shadow lands on the floor in view. It is
    // steep (about 65 degrees up), so the shadow of a part lifted high in the blow-up still falls
    // close under the model instead of as a long wedge across the floor.
    key: { colour: '#fff7ec', intensity: 2.4, from: { up: 1, front: 0.32, right: -0.34 } },
    rim: null,
    fill: null,
  },
  shadow: 0.42,
  occlusion: 0.85,
  classes: {
    sheet: { colour: '#8d949d', metalness: 0.62, roughness: 0.52 }, // brushed steel grey sheet metal
    pcb: { colour: '#1d5c3b', metalness: 0.05, roughness: 0.55, coat: 0.4 }, // green board under its lacquer
    module: { colour: '#1c1d20', metalness: 0.55, roughness: 0.5 }, // black anodised GPUs, supplies, heatsinks
    fastener: { colour: '#b7bcc4', metalness: 0.85, roughness: 0.32 }, // zinc plated
    cable: { colour: '#1f1f22', metalness: 0, roughness: 0.9 }, // matte black jacket
    plastic: { colour: '#2c2e32', metalness: 0, roughness: 0.72 }, // matte black plastic
    metal: { colour: '#9da4ad', metalness: 0.85, roughness: 0.36 }, // machined or cast
    other: { colour: '#9aa0a8', metalness: 0.15, roughness: 0.6 },
  },
  cadColours: true,
  painted: { metalness: 0.15, roughness: 0.55 },
  edges: null,
  trail: { colour: '#232a34', opacity: 0.55, fastener: 0, selected: '#ff6a13', casing: '#1b1e23', whileSelected: 0.45 },
  floorLabel: { ink: '#1b1e23', plate: '#fbfbfc' },
  // The key light is strong and steep: without the ceiling the top of a selected lid or processor
  // came out pale salmon beside its orange line and its orange mark in the map.
  selection: { colour: '#ff6a13', glow: 0.55, mix: 0.7, halo: 0, mute: 0.45, cap: 1 },
  // The step's pieces are a clear blue, far round the colour wheel from the orange of a selected
  // part. Their marks are dark navy dashes with white between them: one of the two shows on the
  // pale floor, on grey steel, on a green board and on a black module alike.
  step: {
    colour: '#2f7de1',
    mute: 0.3,
    ghost: { colour: '#2f7de1', opacity: 0.34 },
    outline: { colour: '#0b2a5c', casing: '#ffffff', dash: 9, gap: 6, rest: 0.6 },
    trail: '#0b2a5c',
    // The navy of the marks, solid: dark on the blue of the pieces and on the pale floor alike.
    line: '#0b2a5c',
    route: { colour: '#1557c0', faint: 0.75 },
    tube: { colour: '#1f1f22', metalness: 0, roughness: 0.9 },
  },
  ghost: 0.14,
  shadowApart: 0.7,
};
