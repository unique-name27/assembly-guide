/**
 * Blueprint: a technical drawing. Deep blue paper with a fine grid; every part is a flat fill with
 * pale lines along its edges and a pale rim where a round surface turns away. No shadows and no
 * CAD colours: only line work. The fills differ in how light they are, not in hue, so the kinds of
 * part still separate when the model is blown apart: circuit boards are the lightest, sheet metal
 * sits in the middle, and modules, plastic and cables are darker than the paper. The dashed lines
 * of the blow-up are a warm pale yellow, so they cannot be taken for the pale blue edges; the
 * selected part's own line is the amber of the selected part, wider, and edged in the dark blue of
 * the paper, and the pale yellow ones step well back while it is on show.
 */
import { linearRgb, type Look } from './look';

const LINE = '#dbe9ff';
const DRAFTING_FONT = "ui-monospace, 'Cascadia Mono', Consolas, Menlo, monospace";
const fill = (colour: string) => ({ colour, metalness: 0, roughness: 1 });

export const BLUEPRINT: Look = {
  name: 'blueprint',
  label: 'Blueprint',
  page: {
    scheme: 'dark',
    backdrop: '#0f305c',
    surface: '#0b2444',
    surface2: '#123561',
    ink: '#eaf2ff',
    inkSoft: '#b3c8e8',
    line: '#3a5f92',
    accent: '#a9d4ff',
    accentSoft: '#1b4b85',
    warnInk: '#ffe2a3',
    warnBg: '#4a3a10',
    failInk: '#ffd0d3',
    failBg: '#5a1f26',
    field: '#081c36',
    fieldLine: '#86a7d3',
    markerInk: '#ffffff',
    markerHalo: '#071a33',
    markerDash: '7 5',
    labelBg: '#0b2444',
    labelInk: '#eaf2ff',
    labelEdge: '#dbe9ff',
    labelFont: DRAFTING_FONT,
    labelRadius: '0px',
    shadow: '0 1px 2px rgb(0 0 0 / 30%), 0 8px 24px rgb(0 0 0 / 35%)',
  },
  background: { top: '#0d2a52', bottom: '#103463', floor: '#113766', pool: 1, grid: { colour: '#6d9be0', strength: 0.36, cell: 50 } },
  exposure: 1,
  environment: 0,
  lights: {
    // Even light from everywhere, and a weak light from one side so the faces of a part differ a little.
    key: { colour: '#ffffff', intensity: 0.8, from: { up: 1, front: 0.6, right: -0.7 } },
    rim: null,
    fill: { sky: '#ffffff', ground: '#c4d2ea', intensity: 2.7 },
  },
  shadow: 0,
  occlusion: 0,
  classes: {
    sheet: fill('#1a4a88'),
    pcb: fill('#2c66a8'),
    module: fill('#0b2850'),
    fastener: fill('#2a63a8'),
    cable: fill('#0e3060'),
    plastic: fill('#103668'),
    metal: fill('#205a9c'),
    other: fill('#1a4a88'),
  },
  cadColours: false,
  painted: { metalness: 0, roughness: 1 },
  tune(material) {
    // The fill sits a touch behind the surface, so the edge lines drawn on it stay crisp.
    material.polygonOffset = true;
    material.polygonOffsetFactor = 1;
    material.polygonOffsetUnits = 1;
    // A pale rim where the surface turns away from the viewer: the outline of round parts, which
    // have no sharp edge to draw a line along.
    const [r, g, b] = linearRgb(LINE);
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `float rimTurn = 1.0 - abs( dot( normalize( vViewPosition ), normal ) );
	outgoingLight = mix( outgoingLight, vec3( ${r.toFixed(4)}, ${g.toFixed(4)}, ${b.toFixed(4)} ), smoothstep( 0.7, 1.0, rimTurn ) * 0.6 );
	#include <opaque_fragment>`,
      );
    };
    material.customProgramCacheKey = () => 'blueprint-rim';
  },
  edges: { colour: LINE, fadedOpacity: 0.28, creaseDeg: 28, onSelected: '#06172f' },
  trail: { colour: '#ffd27a', opacity: 0.5, fastener: 0, selected: '#ffb21a', casing: '#06172f', whileSelected: 0.35 },
  floorLabel: { ink: '#e6f0ff', plate: '#0d2a52', font: DRAFTING_FONT, corner: 0, seenThrough: 0.65 },
  selection: { colour: '#ffb21a', glow: 0.55, mix: 0.6, halo: 0, mute: 0 },
  // The step's pieces are a mint green, which no line or fill of the drawing has. Their marks are
  // pale mint dashes with the dark blue of the paper between them, so they cannot be taken for the
  // solid pale blue edge lines.
  step: {
    colour: '#58e0a6',
    mute: 0,
    ghost: { colour: '#58e0a6', opacity: 0.3 },
    outline: { colour: '#d7ffec', casing: '#06172f', dash: 9, gap: 6, rest: 0.6 },
    trail: '#d7ffec',
    // The colour of the edge lines on a tinted part (edges.onSelected), so that where the two lie
    // on the same edge the wider one simply covers the thinner: one line, not two side by side.
    line: '#06172f',
    route: { colour: '#58e0a6', faint: 0.8 },
    tube: fill('#0e3060'),
  },
  ghost: 0.2,
};
