import { describe, expect, it } from 'vitest';
import type { PartClass } from '../../schema/parts';
import { createMaterialLibrary, finishFor } from '../materials';
import { BLUEPRINT, DEFAULT_LOOK, LOOKS, lookNamed, NIGHT, startLook, STUDIO } from './index';
import { blend, contrast, contrastPairs, hueGap, hueOf, linearRgb, luminance } from './look';

const CLASSES: PartClass[] = ['sheet', 'pcb', 'module', 'fastener', 'cable', 'plastic', 'metal', 'other'];

describe('contrast', () => {
  it('is 21 for black on white and 1 for a colour on itself', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#336699', '#336699')).toBe(1);
    expect(luminance('#ffffff')).toBeCloseTo(1, 5);
  });

  it('blends one colour over another', () => {
    expect(blend('#ffffff', '#000000', 0.5)).toBe('#808080');
    expect(blend('#ff0000', '#0000ff', 1)).toBe('#ff0000');
    expect(blend('#ff0000', '#0000ff', 0)).toBe('#0000ff');
  });

  it('turns a colour into the linear numbers a shader uses', () => {
    expect(linearRgb('#ffffff')).toEqual([1, 1, 1]);
    expect(linearRgb('#000000')).toEqual([0, 0, 0]);
    expect(linearRgb('#808080')[0]).toBeCloseTo(0.2159, 3);
  });
});

describe('every look', () => {
  it('has a name of its own that works in an address', () => {
    const names = LOOKS.map((look) => look.name);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name).toMatch(/^[a-z][a-z0-9-]*$/);
    expect(names).toEqual(['studio', 'blueprint', 'night']);
    expect(LOOKS.map((look) => look.label)).toEqual(['Studio', 'Blueprint', 'Night Lab']);
  });

  for (const look of LOOKS) {
    describe(look.label, () => {
      // The ring, the FRONT and REAR words, the dashed lines and all text must be readable.
      for (const pair of contrastPairs(look)) {
        it(`keeps ${pair.what} readable (at least ${pair.least} to 1)`, () => {
          expect(contrast(pair.a, pair.b)).toBeGreaterThanOrEqual(pair.least);
        });
      }

      it('has a surface for every class of part', () => {
        for (const partClass of CLASSES) {
          const finish = look.classes[partClass];
          expect(finish.colour).toMatch(/^#[0-9a-f]{6}$/);
          expect(finish.metalness).toBeGreaterThanOrEqual(0);
          expect(finish.metalness).toBeLessThanOrEqual(1);
          expect(finish.roughness).toBeGreaterThan(0);
          expect(finish.roughness).toBeLessThanOrEqual(1);
        }
      });

      it('draws the dashed lines quietly, and the line of the selected part in the colour of the selected part, with the others stepping back', () => {
        expect(look.trail.opacity).toBeGreaterThan(0.2);
        expect(look.trail.opacity).toBeLessThanOrEqual(0.6);
        // The lines of screws are fainter still, or left out until the screw is selected.
        expect(look.trail.fastener).toBeGreaterThanOrEqual(0);
        expect(look.trail.fastener).toBeLessThan(look.trail.opacity);
        // The selected part's line is the colour the part itself takes on, not a second colour to learn.
        expect(look.trail.selected).toBe(look.selection.colour);
        expect(look.trail.selected).not.toBe(look.trail.colour);
        expect(look.trail.casing).toMatch(/^#[0-9a-f]{6}$/);
        // While it is on show, every other line is drawn at half its usual strength or less, but is still there.
        expect(look.trail.whileSelected).toBeGreaterThan(0.2);
        expect(look.trail.whileSelected).toBeLessThanOrEqual(0.5);
      });

      it('calms the other parts by a sensible amount while one is selected', () => {
        expect(look.selection.mute).toBeGreaterThanOrEqual(0);
        expect(look.selection.mute).toBeLessThanOrEqual(0.7);
      });

      it('fades parts that are in the way without hiding them, and keeps some shade between parts when blown apart', () => {
        expect(look.ghost).toBeGreaterThan(0.1);
        expect(look.ghost).toBeLessThan(0.5);
        expect(look.shadowApart ?? 1).toBeGreaterThanOrEqual(0.3);
        expect(look.shadowApart ?? 1).toBeLessThanOrEqual(1);
      });

      it('makes materials for every class without a browser', () => {
        const library = createMaterialLibrary(look, { coat: true });
        for (const partClass of CLASSES) {
          const shared = library.material(finishFor(look, { class: partClass, colour: null }));
          expect(library.material(finishFor(look, { class: partClass, colour: null }))).toBe(shared);
          const copy = library.copyOf(shared);
          expect(copy).not.toBe(shared);
          expect(copy.color.getHex()).toBe(shared.color.getHex());
          // What the look added to the shared material is on the copy too.
          expect(copy.polygonOffset).toBe(shared.polygonOffset);
          expect(copy.customProgramCacheKey()).toBe(shared.customProgramCacheKey());
          copy.dispose();
        }
        library.dispose();
      });
    });
  }
});

describe('the three looks differ where they should', () => {
  it('Studio keeps a CAD colour, Blueprint draws every part in its own blue', () => {
    expect(finishFor(STUDIO, { class: 'plastic', colour: '#e8731a' }).colour).toBe('#e8731a');
    expect(finishFor(BLUEPRINT, { class: 'plastic', colour: '#e8731a' })).toEqual(BLUEPRINT.classes.plastic);
  });

  it('Night Lab lifts a black CAD colour so it does not vanish into the dark room', () => {
    const lifted = finishFor(NIGHT, { class: 'module', colour: '#1c1c20' }).colour;
    expect(luminance(lifted)).toBeGreaterThan(luminance('#1c1c20'));
    expect(contrast(lifted, NIGHT.background.bottom)).toBeGreaterThan(contrast('#1c1c20', NIGHT.background.bottom));
    // A colour that is already light enough is left alone.
    expect(finishFor(NIGHT, { class: 'module', colour: '#b9bdc2' }).colour).toBe('#b9bdc2');
  });

  it('a painted board keeps the lacquer of its class', () => {
    expect(finishFor(STUDIO, { class: 'pcb', colour: '#1f6b3a' })).toEqual({ colour: '#1f6b3a', ...STUDIO.painted, coat: STUDIO.classes.pcb.coat });
  });

  it('the lacquer is left out when the quality tier does not draw it', () => {
    const board = finishFor(STUDIO, { class: 'pcb', colour: null });
    const plain = createMaterialLibrary(STUDIO).material(board);
    const coated = createMaterialLibrary(STUDIO, { coat: true }).material(board);
    expect(plain.type).toBe('MeshStandardMaterial');
    expect(coated.type).toBe('MeshPhysicalMaterial');
  });

  it('only Blueprint draws edge lines and only Blueprint has no shadow', () => {
    expect(LOOKS.filter((look) => look.edges).map((look) => look.name)).toEqual(['blueprint']);
    expect(LOOKS.filter((look) => look.shadow === 0).map((look) => look.name)).toEqual(['blueprint']);
    expect(BLUEPRINT.background.grid).not.toBeNull();
  });

  it('Studio and Night Lab mark the selected part in a warm colour, not in the blue of the page controls or of a blue cable', () => {
    for (const look of [STUDIO, NIGHT]) {
      const hue = hueOf(look.selection.colour);
      expect(hue).toBeGreaterThan(10); // past red
      expect(hue).toBeLessThan(50); // short of yellow
      expect(hueGap(look.selection.colour, look.page.accent)).toBeGreaterThan(120);
      expect(hueGap(look.selection.colour, '#4f8fcf')).toBeGreaterThan(120); // the stand-in's blue data cable
      // The other parts are pulled towards grey meanwhile, so a part the CAD file made orange does not compete.
      expect(look.selection.mute).toBeGreaterThan(0.25);
    }
  });

  it('Blueprint draws its dashed lines in a hue far from its edge lines, and darkens the edge lines on the selected part', () => {
    expect(BLUEPRINT.edges).not.toBeNull();
    expect(hueGap(BLUEPRINT.trail.colour, BLUEPRINT.edges?.colour ?? '')).toBeGreaterThan(90);
    expect(luminance(BLUEPRINT.edges?.onSelected ?? '#ffffff')).toBeLessThan(0.05);
  });

  it('Blueprint tells boards, sheet metal and modules apart by how light their fill is', () => {
    const light = (name: PartClass): number => luminance(BLUEPRINT.classes[name].colour);
    // Each step is at least half as light again as the one below it.
    expect(light('pcb')).toBeGreaterThan(light('sheet') * 1.5);
    expect(light('sheet')).toBeGreaterThan(light('module') * 1.5);
    expect(light('sheet')).toBeGreaterThan(light('plastic') * 1.5);
  });

  it('Studio sheet metal is a clear step darker than the floor it stands on', () => {
    expect(contrast(STUDIO.classes.sheet.colour, STUDIO.background.floor)).toBeGreaterThan(2);
    expect(STUDIO.shadow).toBeGreaterThanOrEqual(0.4);
  });

  it('Night Lab keeps its light from behind well below its key light, so one sheet of metal reads as one material', () => {
    expect(NIGHT.lights.rim?.intensity ?? 0).toBeLessThan(NIGHT.lights.key.intensity * 0.5);
  });

  it('only Night Lab has a warm light from behind and a glow round the selected part', () => {
    expect(LOOKS.filter((look) => look.lights.rim).map((look) => look.name)).toEqual(['night']);
    expect(LOOKS.filter((look) => look.selection.halo > 0).map((look) => look.name)).toEqual(['night']);
  });
});

describe('choosing a look', () => {
  it('finds a look by name, whatever the capitals', () => {
    expect(lookNamed('blueprint')).toBe(BLUEPRINT);
    expect(lookNamed(' Night ')).toBe(NIGHT);
    expect(lookNamed('sepia')).toBeNull();
    expect(lookNamed(null)).toBeNull();
  });

  it('takes the look in the address first, then the remembered one, then Studio', () => {
    expect(startLook('?look=night', 'blueprint')).toBe(NIGHT);
    expect(startLook('?q=low&look=blueprint&debug=1', null)).toBe(BLUEPRINT);
    expect(startLook('', 'blueprint')).toBe(BLUEPRINT);
    expect(startLook('?look=sepia', 'blueprint')).toBe(BLUEPRINT);
    expect(startLook('?look=sepia', 'also-not-a-look')).toBe(DEFAULT_LOOK);
    expect(startLook('', null)).toBe(STUDIO);
  });
});

describe('how a step is drawn while building', () => {
  for (const look of LOOKS) {
    it(`${look.label}: the step's pieces are far round the colour wheel from the selected part`, () => {
      expect(hueGap(look.step.colour, look.selection.colour)).toBeGreaterThanOrEqual(60);
      expect(hueOf(look.step.colour)).not.toBe(hueOf(look.selection.colour));
    });

    it(`${look.label}: every mark of a step has its colours and strengths`, () => {
      const step = look.step;
      for (const colour of [step.colour, step.ghost.colour, step.outline.colour, step.outline.casing, step.trail, step.route.colour, step.tube.colour]) expect(colour).toMatch(/^#[0-9a-f]{6}$/);
      expect(step.mute).toBeGreaterThanOrEqual(0);
      expect(step.mute).toBeLessThanOrEqual(1);
      // The see-through copy is clearly there and clearly see-through.
      expect(step.ghost.opacity).toBeGreaterThanOrEqual(0.2);
      expect(step.ghost.opacity).toBeLessThanOrEqual(0.5);
      // The outline stays on show, quieter, once the piece is in place.
      expect(step.outline.rest).toBeGreaterThanOrEqual(0.4);
      expect(step.outline.rest).toBeLessThan(1);
      expect(step.outline.dash).toBeGreaterThan(0);
      expect(step.outline.gap).toBeGreaterThan(0);
      expect(step.route.faint).toBeGreaterThanOrEqual(0.5);
      expect(step.route.faint).toBeLessThanOrEqual(1);
      expect(step.tube.roughness).toBeGreaterThan(0);
    });

    it(`${look.label}: the pairs that must be readable include the marks of a step`, () => {
      const whats = contrastPairs(look).map((pair) => pair.what);
      expect(whats.filter((what) => what.startsWith('the dashed outline at a seat')).length).toBe(3 + Object.keys(look.classes).length);
      expect(whats.filter((what) => what.includes("a cable's route")).length).toBe(3);
      expect(whats.filter((what) => what.startsWith('the line from a waiting piece')).length).toBe(2);
    });
  }
});
