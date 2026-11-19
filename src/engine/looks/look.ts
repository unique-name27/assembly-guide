/**
 * What a "look" is: everything that decides how the guide is drawn, as one object. The engine, the
 * stage and the page read only this interface, so a new look is one new file in this folder plus
 * one line in index.ts.
 *
 * A look covers: the background and floor, the lights, the surface for each class of part (and
 * what happens to a colour from the CAD file), the edge lines, the dashed lines and labels of the
 * blow-up, how the selected part is shown, and the colours of the page around the 3D view.
 */
import type { MeshStandardMaterial } from 'three';
import type { PartClass } from '../../schema/parts';

export interface Finish {
  colour: string;
  metalness: number;
  roughness: number;
  /** A clear lacquer over the surface, 0 to 1: the slight sheen of a circuit board. Left out on the low quality tier. */
  coat?: number;
}

/** A light that shines from one direction, placed by amounts of the model's up, front and right. */
export interface LightSpec {
  colour: string;
  intensity: number;
  from: { up: number; front: number; right: number };
}

/** The FRONT and REAR words on the floor: letters with an outline, on a plate. */
export interface FloorLabelStyle {
  /** Colour of the letters and the outline. */
  ink: string;
  /** Colour of the plate behind the letters. */
  plate: string;
  /** Font family for the letters; the page's own font when left out. */
  font?: string;
  /** How round the plate's corners are, 0 (square) to 1. */
  corner?: number;
  /** How strongly a word shows through a part that stands in front of it, 0 to 1; 0.3 when left out. */
  seenThrough?: number;
}

/**
 * Colours of the page around the 3D view. Each becomes a CSS custom property of the same name in
 * kebab case (inkSoft is --ink-soft), set on the page when the look is chosen.
 */
export interface PageColours {
  scheme: 'light' | 'dark';
  /** Page background while the 3D view is not drawn yet; close to the middle of the 3D background. */
  backdrop: string;
  surface: string;
  surface2: string;
  ink: string;
  inkSoft: string;
  line: string;
  accent: string;
  accentSoft: string;
  warnInk: string;
  warnBg: string;
  failInk: string;
  failBg: string;
  /** Text boxes. */
  field: string;
  fieldLine: string;
  /** The ring and leader line on the selected part, and the edge under them that keeps them readable on any part. */
  markerInk: string;
  markerHalo: string;
  /** Dash pattern of the ring and leader line, as an SVG stroke-dasharray ("none" for a solid line). */
  markerDash: string;
  /** The name tag on the selected part. */
  labelBg: string;
  labelInk: string;
  labelEdge: string;
  /** Font family and corner radius of the name tag. */
  labelFont: string;
  labelRadius: string;
  /** The soft shadow under panels. */
  shadow: string;
}

export interface Look {
  /** Short name used in the address (?look=...) and remembered in the browser. */
  name: string;
  /** What the "Look" control calls it. */
  label: string;
  page: PageColours;

  /** The 3D background: a soft gradient from top to bottom, and a floor that fades out into it. */
  background: {
    top: string;
    bottom: string;
    /** Colour of the floor under the model. */
    floor: string;
    /** How strongly the floor colour shows under the model, 0 (no floor to see) to 1. */
    pool: number;
    /** A drawn grid on the floor, or null. `cell` is the size of a small square in millimetres; every fifth line is heavier. */
    grid: { colour: string; strength: number; cell: number } | null;
  };

  exposure: number;
  /** How strongly the soft all-round studio light shows, 0 for none. */
  environment: number;
  lights: {
    /** The main light; the only one that casts a shadow. */
    key: LightSpec;
    /** A second light from behind that draws a bright edge on the parts, or null. */
    rim: LightSpec | null;
    /** Even light from everywhere (sky above, ground below), or null. */
    fill: { sky: string; ground: string; intensity: number } | null;
  };
  /** How dark the shadow on the floor is, 0 (no shadow at all) to 1. */
  shadow: number;
  /** Strength of the soft darkening where parts meet (high quality tier only), 0 for none. */
  occlusion: number;

  /** Surface for each class of part when the CAD file gives no colour. */
  classes: Record<PartClass, Finish>;
  /** True when a colour from the CAD file replaces the class colour. */
  cadColours: boolean;
  /**
   * The darkest a CAD colour is drawn, as a lightness of 0 to 1; darker colours are lifted to it.
   * A dark room uses this so that black parts do not vanish into it. Left out: colours are kept as they are.
   */
  cadLightnessFloor?: number;
  /**
   * Surface used in place of the class surface when the CAD colour is clearly a paint, anodise or
   * plastic colour. A strongly coloured part drawn as bare metal reads as tinted chrome.
   */
  painted: { metalness: number; roughness: number };
  /** Last touch on every material the look's parts are drawn with (a drawn rim, an offset), or nothing. */
  tune?(material: MeshStandardMaterial, finish: Finish): void;

  /**
   * Lines drawn along the edges of every part, or null. `creaseDeg` is how sharp a fold must be to
   * get a line. `onSelected` is the colour of the lines on the selected part, which is filled with
   * the selection colour: lines in the usual colour would be lost on it.
   */
  edges: { colour: string; fadedOpacity: number; creaseDeg: number; onSelected: string } | null;

  /**
   * The dashed lines from blown-apart parts back to where they seat. They are drawn quietly
   * (`opacity`), so the parts stay the picture. A screw's line is drawn like the others while the
   * screw is out and the part it held is still in place; `fastener` is how strongly it still shows
   * once that part has come off too (0 for not at all, until the screw is selected).
   *
   * The selected part's own line is the one that answers a question, so it is drawn wider, over
   * everything and at full strength in `selected` (the look's selection colour), with a thin edge
   * in `casing` on both sides so that it reads on the floor and on any part. Meanwhile the other
   * lines are drawn at `whileSelected` of their usual strength (0 to 1).
   */
  trail: { colour: string; opacity: number; fastener: number; selected: string; casing: string; whileSelected: number };
  floorLabel: FloorLabelStyle;

  /** How the selected part is shown in 3D. The ring and name tag drawn over it come from `page`. */
  selection: {
    /** Colour the part takes on. */
    colour: string;
    /** How strongly it lights up in that colour, 0 to 1. */
    glow: number;
    /** How far its own colour moves towards that colour, 0 to 1. */
    mix: number;
    /** Strength of a soft glow in the air around the part, 0 for none. */
    halo: number;
    /**
     * While a part is selected, how far the colour of every other part moves towards grey, 0 to 1.
     * A CAD file may colour a part in the selection colour itself; with the rest of the model
     * calmed down, the selected part is the one strong colour in the picture.
     */
    mute: number;
    /**
     * The lightest a lit face of the selected part is drawn, as a multiple of `colour` (1: no
     * lighter than the colour itself). Under a bright light the faces it falls on otherwise wash
     * out towards white, and the part no longer looks the colour of its own line and of its mark in
     * the map. Left out: the light may lighten it as far as it likes.
     */
    cap?: number;
  };
  /**
   * How a step is drawn while building step by step: its pieces, the marks at their seats, the
   * dashed line from a waiting piece to its seat, and cables.
   *
   * Every line here is dashed in two tones (a dash in the mark's own colour, the gap after it in
   * `outline.casing`), so one of the two stands out on whatever is behind it, and the pattern
   * (not a colour) is what says "this is a mark of the step".
   */
  step: {
    /** Colour this step's pieces take on. At least 60 degrees of hue away from selection.colour: a selected part must still stand out among them. */
    colour: string;
    /** While building, how far the colour of every other part moves towards grey, 0 to 1. */
    mute: number;
    /** The see-through copy of a waiting piece, at its seat. */
    ghost: { colour: string; opacity: number };
    /**
     * The dashed outline at the seat. `casing` is the second tone, in the gaps (of this line, of
     * the line from piece to seat and of a cable's route). `dash` and `gap` are lengths in
     * thousandths of the model's corner-to-corner size. `rest` is the strength the outline keeps
     * once the piece is in place (0 to 1).
     */
    outline: { colour: string; casing: string; dash: number; gap: number; rest: number };
    /** The dashed line from the waiting piece to its seat. */
    trail: string;
    /**
     * The thin SOLID line a piece gets of its own when it would otherwise read as one block with
     * a neighbour in the same colour (two heatsinks side by side). Solid, because dashes mean
     * "where it goes"; this line is the piece itself. It must stand out against `colour`, the fill
     * of the piece, above all: where two pieces meet, it is the line between them.
     */
    line: string;
    /** The line that draws a cable's route; `faint` is the strength of the whole route shown before it draws (0 to 1). */
    route: { colour: string; faint: number };
    /** Surface of a cable drawn from its route alone, once its step is over. */
    tube: Finish;
  };
  /**
   * How solid a part stays where it is faded because it is in the way of the selected part, 0 to 1.
   * It is only faded in a soft-edged window round the selected part; the rest of it stays solid.
   */
  ghost: number;
  /**
   * How dark the shadows that parts cast on each other still are when the model is fully blown
   * apart, as a share of their usual strength (0 to 1); 1 when left out. Lifted apart, every layer
   * throws a patch of shade on the one below, and in a dark room those patches read as stains.
   */
  shadowApart?: number;
}

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** [red, green, blue] of a `#rrggbb` colour, each 0 to 255. */
export function rgbOf(hex: string): [number, number, number] {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) throw new Error(`"${hex}" is not a #rrggbb colour`);
  return [parseInt(match[1] ?? '0', 16), parseInt(match[2] ?? '0', 16), parseInt(match[3] ?? '0', 16)];
}

/** A `#rrggbb` colour as the three linear-light numbers a shader works in, each 0 to 1. */
export function linearRgb(hex: string): [number, number, number] {
  const [r, g, b] = rgbOf(hex);
  return [channel(r), channel(g), channel(b)];
}

/** How bright a colour looks, 0 (black) to 1 (white), as the web contrast rules define it. */
export function luminance(hex: string): number {
  const [r, g, b] = rgbOf(hex);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** Contrast between two colours, 1 (the same) to 21 (black on white). Text needs at least 4.5. */
export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** The colour seen when `over` is laid on `under` at an opacity of 0 to 1. */
export function blend(over: string, under: string, opacity: number): string {
  const top = rgbOf(over);
  const base = rgbOf(under);
  const mixed = top.map((value, index) => Math.round(value * opacity + (base[index] ?? 0) * (1 - opacity)));
  return `#${mixed.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

/** Whichever of two colours stands out more against a background. */
function clearerOn(background: string, a: string, b: string): string {
  return contrast(a, background) >= contrast(b, background) ? a : b;
}

/**
 * The pairs of colours in a look that must be readable against each other, with the contrast each
 * needs. Text and the marks that carry meaning need 4.5; the edge of a control needs 3.
 */
export function contrastPairs(look: Look): { what: string; a: string; b: string; least: number }[] {
  const p = look.page;
  const floor = blend(look.background.floor, look.background.bottom, look.background.pool);
  return [
    { what: 'text on a panel', a: p.ink, b: p.surface, least: 4.5 },
    { what: 'quiet text on a panel', a: p.inkSoft, b: p.surface, least: 4.5 },
    { what: 'text on a hovered row', a: p.ink, b: p.surface2, least: 4.5 },
    { what: 'quiet text on a hovered row', a: p.inkSoft, b: p.surface2, least: 4.5 },
    { what: 'text on the selected row', a: p.ink, b: p.accentSoft, least: 4.5 },
    { what: 'quiet text on the selected row', a: p.inkSoft, b: p.accentSoft, least: 4.5 },
    { what: 'text in a text box', a: p.ink, b: p.field, least: 4.5 },
    { what: 'the hint in an empty text box', a: p.inkSoft, b: p.field, least: 4.5 },
    { what: 'the edge of a text box', a: p.fieldLine, b: p.surface, least: 3 },
    { what: 'the edge of a button on a panel', a: p.fieldLine, b: p.surface, least: 3 },
    { what: 'the focus ring on a panel', a: p.accent, b: p.surface, least: 3 },
    { what: 'the focus ring on the 3D view', a: p.accent, b: floor, least: 3 },
    { what: 'a warning tag', a: p.warnInk, b: p.warnBg, least: 4.5 },
    { what: 'a failure tag', a: p.failInk, b: p.failBg, least: 4.5 },
    { what: 'the name tag on the selected part', a: p.labelInk, b: p.labelBg, least: 4.5 },
    { what: 'the edge of the name tag against the tag', a: p.labelEdge, b: p.labelBg, least: 3 },
    { what: 'the ring on the selected part against its own edge', a: p.markerInk, b: p.markerHalo, least: 4.5 },
    { what: 'the FRONT and REAR words', a: look.floorLabel.ink, b: look.floorLabel.plate, least: 4.5 },
    { what: 'the FRONT and REAR plates against the floor', a: look.floorLabel.ink, b: floor, least: 4.5 },
    // The dashed lines are drawn quietly on purpose, at the strength tested here: a drawn mark
    // that helps to read the picture needs 3 to 1. The one line that answers a question (the
    // selected part's) is drawn at full strength with an edge in a second colour: one of the two
    // needs what text needs against whatever is behind, and the two must differ from each other.
    { what: 'the dashed lines, at the strength they are drawn, against the floor', a: blend(look.trail.colour, floor, look.trail.opacity), b: floor, least: 3 },
    { what: 'the dashed lines, at the strength they are drawn, against the far background', a: blend(look.trail.colour, look.background.top, look.trail.opacity), b: look.background.top, least: 3 },
    { what: "the selected part's dashed line, or its edge, against the floor", a: clearerOn(floor, look.trail.selected, look.trail.casing), b: floor, least: 4.5 },
    { what: "the selected part's dashed line, or its edge, against the far background", a: clearerOn(look.background.top, look.trail.selected, look.trail.casing), b: look.background.top, least: 4.5 },
    { what: "the selected part's dashed line against its own edge", a: look.trail.selected, b: look.trail.casing, least: 3 },
    // The marks of a step are two-tone dashed lines: whichever tone is the clearer against what is
    // behind needs 3 to 1 there, and the two tones need 3 to 1 against each other, or the dashes
    // would not read as dashes.
    { what: 'the dashed outline at a seat, or its second tone, against the floor', a: clearerOn(floor, look.step.outline.colour, look.step.outline.casing), b: floor, least: 3 },
    { what: 'the dashed outline at a seat, or its second tone, against the far background', a: clearerOn(look.background.top, look.step.outline.colour, look.step.outline.casing), b: look.background.top, least: 3 },
    { what: "the dashed outline at a seat, or its second tone, against a piece in the step's colour", a: clearerOn(look.step.colour, look.step.outline.colour, look.step.outline.casing), b: look.step.colour, least: 3 },
    { what: 'the two tones of the dashed outline against each other', a: look.step.outline.colour, b: look.step.outline.casing, least: 3 },
    // The line between two pieces in the step's colour lies on that colour on both sides.
    { what: "a piece's own solid line against a piece in the step's colour", a: look.step.line, b: look.step.colour, least: 3 },
    ...Object.entries(look.classes).map(([name, finish]) => ({ what: `the dashed outline at a seat, or its second tone, against the fill of a part of class "${name}"`, a: clearerOn(finish.colour, look.step.outline.colour, look.step.outline.casing), b: finish.colour, least: 3 })),
    { what: 'the line from a waiting piece to its seat, or its second tone, against the floor', a: clearerOn(floor, look.step.trail, look.step.outline.casing), b: floor, least: 3 },
    { what: 'the line from a waiting piece to its seat, or its second tone, against the far background', a: clearerOn(look.background.top, look.step.trail, look.step.outline.casing), b: look.background.top, least: 3 },
    { what: "a cable's route, or its second tone, against the floor", a: clearerOn(floor, look.step.route.colour, look.step.outline.casing), b: floor, least: 3 },
    { what: "a cable's route, or its second tone, against the far background", a: clearerOn(look.background.top, look.step.route.colour, look.step.outline.casing), b: look.background.top, least: 3 },
    { what: "the two tones of a cable's route against each other", a: look.step.route.colour, b: look.step.outline.casing, least: 3 },
    // Fainter still, where a look draws them at all: a hint, never the only way to find where a screw goes.
    ...(look.trail.fastener > 0 ? [{ what: 'the fainter dashed lines of screws against the floor', a: blend(look.trail.colour, floor, look.trail.fastener), b: floor, least: 2 }] : []),
    ...(look.edges
      ? [
          ...Object.entries(look.classes).map(([name, finish]) => ({ what: `the edge lines against the fill of a part of class "${name}"`, a: look.edges?.colour ?? '', b: finish.colour, least: 4.5 })),
          { what: 'the edge lines on the selected part against its fill', a: look.edges.onSelected, b: look.selection.colour, least: 4.5 },
        ]
      : []),
  ];
}

/** The hue of a colour in degrees round the colour wheel, 0 to 360 (0 for a grey). */
export function hueOf(hex: string): number {
  const [r, g, b] = rgbOf(hex).map((value) => value / 255) as [number, number, number];
  const high = Math.max(r, g, b);
  const low = Math.min(r, g, b);
  if (high === low) return 0;
  const span = high - low;
  const sixth = high === r ? ((g - b) / span + 6) % 6 : high === g ? (b - r) / span + 2 : (r - g) / span + 4;
  return sixth * 60;
}

/** How far apart two hues are, 0 to 180 degrees. */
export function hueGap(a: string, b: string): number {
  const gap = Math.abs(hueOf(a) - hueOf(b)) % 360;
  return gap > 180 ? 360 - gap : gap;
}
