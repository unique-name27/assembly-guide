/**
 * Materials: turns a look's table of surfaces into the shared three.js materials the parts are
 * drawn with. The looks themselves (Studio, Blueprint, Night Lab) live in ./looks.
 */
import { Color, MeshPhysicalMaterial, MeshStandardMaterial, SRGBColorSpace } from 'three';
import type { PartEntry } from '../schema/parts';
import type { Finish, Look } from './looks/look';

export type { Finish, Look } from './looks/look';
export { STUDIO } from './looks/studio';

/** Saturation above which a CAD colour is treated as paint rather than bare metal. */
const PAINT_SATURATION = 0.2;

/** The surface a part is drawn with: the CAD colour wins when the file has one and the look keeps CAD colours. */
export function finishFor(look: Look, part: Pick<PartEntry, 'class' | 'colour'>): Finish {
  const base = look.classes[part.class];
  if (!part.colour || !look.cadColours) return base;
  const hsl = { h: 0, s: 0, l: 0 };
  const cad = new Color(part.colour);
  cad.getHSL(hsl);
  let colour = part.colour;
  if (look.cadLightnessFloor !== undefined) {
    // Lightness as the eye sees it (on the screen's own scale), not as the light adds up.
    const seen = { h: 0, s: 0, l: 0 };
    cad.getHSL(seen, SRGBColorSpace);
    if (seen.l < look.cadLightnessFloor) colour = `#${cad.setHSL(seen.h, seen.s, look.cadLightnessFloor, SRGBColorSpace).getHexString()}`;
  }
  if (hsl.s <= PAINT_SATURATION) return { ...base, colour };
  // Paint keeps the lacquer of its class (a green board is still a lacquered board).
  return base.coat === undefined ? { colour, ...look.painted } : { colour, ...look.painted, coat: base.coat };
}

export interface MaterialOptions {
  /** Draw the clear lacquer some surfaces have. It costs a little more, so the low quality tier leaves it out. */
  coat?: boolean;
}

export interface MaterialLibrary {
  readonly look: Look;
  /** Shared material for a finish. `white` gives the same surface with a white base, for instanced parts that carry their colour per instance. */
  material(finish: Finish, white?: boolean): MeshStandardMaterial;
  /** A private copy of a shared material, for one part that is tinted or faded. The caller disposes of it. */
  copyOf(shared: MeshStandardMaterial): MeshStandardMaterial;
  /**
   * Moves the colour of every shared material towards grey by `amount` (0 leaves the colours as
   * they are, 1 is all grey), so that one tinted part stands out. Copies are the caller's to restyle.
   */
  setMute(amount: number): void;
  /** The colour a shared material has when nothing is muted. */
  trueColour(shared: MeshStandardMaterial, out: Color): Color;
  dispose(): void;
}

/** Moves a colour towards the grey that is just as bright, by `amount` (0 to 1). Changes and returns `colour`. */
export function muteColour(colour: Color, amount: number): Color {
  if (!(amount > 0)) return colour;
  const grey = 0.2126 * colour.r + 0.7152 * colour.g + 0.0722 * colour.b;
  const share = Math.min(1, amount);
  return colour.setRGB(colour.r + (grey - colour.r) * share, colour.g + (grey - colour.g) * share, colour.b + (grey - colour.b) * share);
}

export function createMaterialLibrary(look: Look, options: MaterialOptions = {}): MaterialLibrary {
  const cache = new Map<string, MeshStandardMaterial>();
  const finishes = new WeakMap<MeshStandardMaterial, Finish>();
  /** The colour each shared material was made with. */
  const trueColours = new Map<MeshStandardMaterial, Color>();
  let muted = 0;
  return {
    look,
    material(finish, white = false) {
      const colour = white ? '#ffffff' : finish.colour;
      const coat = options.coat && finish.coat ? finish.coat : 0;
      const key = `${colour}|${finish.metalness}|${finish.roughness}|${coat}`;
      let material = cache.get(key);
      if (!material) {
        const surface = { color: colour, metalness: finish.metalness, roughness: finish.roughness };
        material = coat > 0 ? new MeshPhysicalMaterial({ ...surface, clearcoat: coat, clearcoatRoughness: 0.3 }) : new MeshStandardMaterial(surface);
        look.tune?.(material, finish);
        finishes.set(material, finish);
        trueColours.set(material, material.color.clone());
        muteColour(material.color, muted);
        cache.set(key, material);
      }
      return material;
    },
    copyOf(shared) {
      const copy = shared.clone();
      // clone() does not carry over what a look's last touch added (its shader change), so it is applied again.
      const finish = finishes.get(shared);
      if (finish) {
        look.tune?.(copy, finish);
        finishes.set(copy, finish);
      }
      return copy;
    },
    setMute(amount) {
      muted = Math.min(1, Math.max(0, amount));
      for (const [material, colour] of trueColours) muteColour(material.color.copy(colour), muted);
    },
    trueColour(shared, out) {
      return out.copy(trueColours.get(shared) ?? shared.color);
    },
    dispose() {
      for (const material of cache.values()) material.dispose();
      cache.clear();
      trueColours.clear();
    },
  };
}
