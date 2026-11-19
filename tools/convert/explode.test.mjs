// The explode analysis on small hand-made scenes: a box in a tray, a lid on a box, a screw through
// a plate, a part that can only leave sideways, and the pieces the analysis is built from.

import { describe, expect, it } from 'vitest';
import { EXPLODE, boxesOverlap, cleanAxis, exitDistance, explodeAnalysis, fastenerAxis, peel, pieceBoxes, resolveHints, rigidUnits, shiftBox, spreadDistances, surfaceSamples } from './explode.mjs';
import { IDENTITY, boxOfPositions } from './matrix.mjs';
import { isClosed, solidSide } from './meshcheck.mjs';
import { findingLine, passThroughs } from './pathcheck.mjs';
import { cuboid, cylinder, merged, slab } from './testmeshes.mjs';

const ROOT = { id: 'root#0', parent: null };
const at = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];

/**
 * Builds the input of explodeAnalysis from { id, mesh, class?, m?, g?, parent? } rows. A row with
 * `g` and no mesh reuses the geometry of an earlier row with the same `g`.
 */
function scene(rows, groups = [ROOT]) {
  const geometries = new Map();
  const parts = rows.map((row, i) => {
    const g = row.g ?? `g${String(i).padStart(4, '0')}`;
    if (row.mesh) geometries.set(g, row.mesh);
    const m = row.m ?? [...IDENTITY];
    return { id: `root#0/${row.id}`, parent: row.parent ?? 'root#0', g, m, class: row.class ?? 'other', bbox: boxOfPositions(geometries.get(g).positions, m) };
  });
  return { parts, groups, geometries };
}

function analyse(rows, { groups, up, hints } = {}) {
  const input = scene(rows, groups);
  const { byId, info } = explodeAnalysis({ ...input, up, hints });
  const of = (id) => byId.get(`root#0/${id}`);
  const box = (id) => input.parts.find((part) => part.id === `root#0/${id}`).bbox;
  /** The part's box at full blow-up. */
  const blown = (id) => shiftBox(box(id), of(id).axis, of(id).dist);
  /** The proof by rays on the meshes: every case of one part passing through another on its way out, as text. */
  const passing = (kinds) => passThroughs({ parts: input.parts.map((part) => ({ ...part, explode: byId.get(part.id) })) }, input.geometries, { spacing: 2, kinds }).findings.map(findingLine);
  return { of, box, blown, passing, info, byId, parts: input.parts };
}

// A tray: a floor with four walls standing on it, 100 x 60, walls 30 high. The shells overlap
// rather than share edges, so the mesh is a closed solid seen from outside.
const tray = () => merged(slab(0, 0, 0, 100, 60, 2), slab(1, 1, 1, 3, 59, 30), slab(97, 1, 1, 99, 59, 30), slab(2, 1, 1, 98, 3, 30), slab(2, 57, 1, 98, 59, 30));
const block = () => slab(10, 10, 2, 50, 40, 20);
const TRAY = { id: 'tray', mesh: tray(), class: 'sheet' };
const BLOCK = { id: 'block', mesh: block(), class: 'module' };

describe('a box in a tray', () => {
  const result = analyse([TRAY, BLOCK]);

  it('makes the tray the base: layer 0, never moves', () => {
    expect(result.info.baseId).toBe('root#0/tray');
    expect(result.of('tray')).toEqual({ axis: [0, 0, 1], layer: 0, dist: 0, unit: null, source: 'auto' });
  });

  it('lifts the box straight up and out, although the tray’s own box contains it', () => {
    expect(boxesOverlap(result.box('block'), result.box('tray'))).toBe(true);
    expect(result.of('block')).toMatchObject({ axis: [0, 0, 1], layer: 1, unit: null, source: 'auto' });
    expect(result.blown('block')[0][2]).toBeGreaterThanOrEqual(30 + result.info.gap - 0.01);
    expect(result.info.fallbackIds).toEqual([]);
  });

  it('keeps the blown-up model within three times the assembled size', () => {
    expect(Math.max(...result.info.sizeRatio)).toBeLessThanOrEqual(EXPLODE.sizeAim);
    expect(result.info.sizeRatio[2]).toBeGreaterThan(1.5);
  });

  it('names the base it picked, and says it picked it itself', () => {
    expect(result.info.baseIds).toEqual(['root#0/tray']);
    expect(result.info.baseSource).toBe('auto');
  });

  it('stops when its time budget is spent, with an error the packer can recognise', () => {
    let thrown = null;
    try {
      explodeAnalysis({ ...scene([TRAY, BLOCK]), maxSeconds: 0 });
    } catch (error) {
      thrown = error;
    }
    expect(thrown?.code).toBe('EXPLODE_TIMEOUT');
    expect(thrown.message).toContain('ran out of time');
    // With time to spare the same scene goes through.
    expect(explodeAnalysis({ ...scene([TRAY, BLOCK]), maxSeconds: 60 }).info.layers).toBe(1);
  });

  it('gives the same answer every time', () => {
    const again = analyse([TRAY, BLOCK]);
    expect([...again.byId]).toEqual([...result.byId]);
  });

  it('does not touch the meshes it is given (the packer writes them afterwards)', () => {
    const input = scene([{ id: 'tray', mesh: tray(), class: 'sheet' }, { id: 'block', mesh: block(), class: 'module' }]);
    const copy = () => [...input.geometries].map(([key, mesh]) => [key, [...mesh.positions], [...mesh.indices]]);
    const before = copy();
    explodeAnalysis(input);
    expect(copy()).toEqual(before);
  });

  it('works the same with Y up', () => {
    const yUp = analyse(
      [
        { id: 'tray', class: 'sheet', mesh: merged(slab(0, 0, 0, 100, 2, 60), slab(1, 1, 1, 3, 30, 59), slab(97, 1, 1, 99, 30, 59), slab(2, 1, 1, 98, 30, 3), slab(2, 1, 57, 98, 30, 59)) },
        { id: 'block', class: 'module', mesh: slab(10, 2, 10, 50, 20, 40) },
      ],
      { up: '+Y' },
    );
    expect(yUp.of('tray')).toMatchObject({ axis: [0, 1, 0], layer: 0, dist: 0 });
    expect(yUp.of('block')).toMatchObject({ axis: [0, 1, 0], layer: 1 });
  });
});

describe('a lid on a box', () => {
  const result = analyse([TRAY, BLOCK, { id: 'lid', mesh: slab(0, 0, 30, 100, 60, 32), class: 'sheet' }]);

  it('takes the lid off first, then what was under it', () => {
    expect(result.info.baseId).toBe('root#0/tray');
    expect(result.of('lid')).toMatchObject({ axis: [0, 0, 1], layer: 1 });
    expect(result.of('block')).toMatchObject({ axis: [0, 0, 1], layer: 2 });
  });

  it('stacks them in that order with a gap, boxes clear of each other', () => {
    expect(result.blown('lid')[0][2]).toBeGreaterThanOrEqual(result.blown('block')[1][2] + result.info.gap - 0.01);
    expect(boxesOverlap(result.blown('lid'), result.blown('block'))).toBe(false);
    expect(boxesOverlap(result.blown('block'), result.box('tray'))).toBe(false);
  });

  it('gives the lid, a cover, air below it: enough to see under it from 40 degrees up, right across its shorter side', () => {
    expect(result.info.coverIds).toEqual(['root#0/lid']);
    const air = result.blown('lid')[0][2] - result.blown('block')[1][2];
    expect(air).toBeCloseTo(Math.tan((EXPLODE.coverView * Math.PI) / 180) * 60, 1);
    expect(result.info.coverAir).toBeCloseTo(air, 1);
    expect(air).toBeGreaterThan(3 * result.info.gap);
    expect(result.info.blownSize[2]).toBeLessThanOrEqual(EXPLODE.wholeAim * 100);
  });

  it('does not take a part that roofs over half the model, or a thick one, for a cover: those get the plain gap', () => {
    const half = analyse([TRAY, BLOCK, { id: 'lid', mesh: slab(0, 0, 30, 50, 60, 32), class: 'sheet' }]);
    expect(half.info.coverIds).toEqual([]);
    expect(half.info.coverAir).toBe(0);
    expect(half.of('block').layer).toBe(2);
    expect(half.blown('lid')[0][2] - half.blown('block')[1][2]).toBeCloseTo(half.info.gap, 1);
    const thick = analyse([TRAY, BLOCK, { id: 'lid', mesh: slab(0, 0, 30, 100, 60, 50), class: 'module' }]);
    expect(thick.info.coverIds).toEqual([]);
    expect(thick.blown('lid')[0][2] - thick.blown('block')[1][2]).toBeCloseTo(thick.info.gap, 1);
  });
});

describe('a screw through a plate', () => {
  // A plate with a square hole lies on a solid base; the screw's shank goes through the hole and
  // 3 mm into the base, overlapping it the way a modelled thread does.
  const plate = () => merged(slab(10, 10, 5, 48, 50, 8), slab(52, 10, 5, 90, 50, 8), slab(48, 10, 5, 52, 28, 8), slab(48, 32, 5, 52, 50, 8));
  const screw = () => merged(cylinder(4, 8, 11, 12, 50, 30), cylinder(1.5, 2, 8, 12, 50, 30));
  const result = analyse([
    { id: 'base', mesh: slab(0, 0, 0, 100, 60, 5), class: 'metal' },
    { id: 'plate', mesh: plate(), class: 'sheet' },
    { id: 'screw', mesh: screw(), class: 'fastener' },
  ]);

  it('takes the screw out along its own axis, head first, before the plate it holds down', () => {
    expect(result.info.baseId).toBe('root#0/base');
    expect(result.of('screw')).toMatchObject({ axis: [0, 0, 1], layer: 1 });
    expect(result.of('plate')).toMatchObject({ axis: [0, 0, 1], layer: 2 });
    expect(result.info.fallbackIds).toEqual([]);
  });

  it('leaves the screw hovering a short way above the plate: its own length plus a quarter of a gap', () => {
    expect(result.of('screw').dist - result.of('plate').dist).toBeCloseTo(9 + EXPLODE.hoverGapShare * result.info.gap, 2);
    expect(result.blown('screw')[0][2]).toBeGreaterThan(result.blown('plate')[1][2]);
  });

  it('names the plate as the screw’s host: the screw rides with it, and comes clear of its hole along its own axis first', () => {
    expect(result.of('screw').host).toBe('root#0/plate');
    // Only a fastener says whether it has a host.
    expect('host' in result.of('plate')).toBe(false);
    expect('host' in result.of('base')).toBe(false);
    expect(Object.keys(result.of('screw'))).toEqual(['axis', 'layer', 'dist', 'unit', 'host', 'source']);
    // Moved in two stages (clear of the hole, then with the plate), it passes through nothing.
    expect(result.passing()).toEqual([]);
  });

  it('gives a screw no host when it only fastens the base', () => {
    const alone = analyse([
      { id: 'base', mesh: slab(0, 0, 0, 100, 60, 5), class: 'metal' },
      { id: 'block', mesh: slab(60, 10, 5, 90, 50, 20), class: 'module' },
      { id: 'screw', mesh: merged(cylinder(4, 5, 8, 12, 30, 30), cylinder(1.5, 2, 5, 12, 30, 30)), class: 'fastener' },
    ]);
    expect(alone.of('screw')).toMatchObject({ axis: [0, 0, 1], host: null });
    expect(alone.of('screw').dist).toBeCloseTo(6 + EXPLODE.hoverGapShare * alone.info.gap, 2);
  });

  it('gives a screw no host when the part it holds leaves another way: it stays over its hole', () => {
    // A drawer in a tunnel that is open at the front, held by a screw through a hole in the tunnel's roof.
    const tunnel = merged(
      slab(0, 0, 0, 60, 80, 2), slab(1, 1, 1, 3, 79, 31), slab(57, 1, 1, 59, 79, 31), slab(2, 77, 1, 58, 79, 31),
      slab(0, 0, 30, 28, 80, 32), slab(32, 0, 30, 60, 80, 32), slab(28, 0, 30, 32, 38, 32), slab(28, 42, 30, 32, 80, 32),
    );
    const held = analyse([
      { id: 'tunnel', mesh: tunnel, class: 'sheet' },
      { id: 'drawer', mesh: slab(10, 10, 2, 50, 60, 28), class: 'module' },
      { id: 'screw', mesh: merged(cylinder(4, 32, 35, 12, 30, 40), cylinder(1.5, 28, 32, 12, 30, 40)), class: 'fastener' },
    ]);
    expect(held.of('drawer')).toMatchObject({ axis: [0, -1, 0], layer: 2 });
    expect(held.of('screw')).toMatchObject({ axis: [0, 0, 1], layer: 1, host: null });
    expect(held.of('screw').dist).toBeCloseTo(7 + EXPLODE.hoverGapShare * held.info.gap, 2);
  });

  it('follows a screw that was placed lying on its side', () => {
    // The same kind of screw, built in its own frame (head at +z) and placed pointing along +X
    // through a plate on the side of a block.
    const sidePlate = merged(slab(40, 5, 5, 43, 18, 35), slab(40, 22, 5, 43, 35, 35), slab(40, 18, 5, 43, 22, 18), slab(40, 18, 22, 43, 22, 35));
    const side = analyse([
      { id: 'block', mesh: slab(0, 0, 0, 40, 40, 40), class: 'metal' },
      { id: 'cap', mesh: slab(5, 5, 40, 35, 35, 44), class: 'sheet' },
      { id: 'plate', mesh: sidePlate, class: 'sheet' },
      { id: 'screw', mesh: merged(cylinder(4, 0, 3), cylinder(1.5, -6, 0)), class: 'fastener', m: [0, 0, 1, 43, 0, 1, 0, 20, -1, 0, 0, 20] },
    ]);
    expect(side.info.baseId).toBe('root#0/block');
    expect(side.of('screw')).toMatchObject({ axis: [1, 0, 0], layer: 1 });
    expect(side.of('plate')).toMatchObject({ axis: [1, 0, 0], layer: 2 });
    expect(side.of('cap')).toMatchObject({ axis: [0, 0, 1], layer: 1 });
    expect(side.of('screw').dist - side.of('plate').dist).toBeCloseTo(9 + EXPLODE.hoverGapShare * side.info.gap, 2);
    expect(side.of('screw').host).toBe('root#0/plate');
  });
});

describe('a part made of two bodies, and a screw whose thread overlaps it', () => {
  // The plate is ONE part made of two solid bodies that share a whole face, as a real exporter
  // writes a panel drawn as two bodies: on the left a body with a square hole 3 mm across (built
  // from four blocks), on the right a plain block against it. The edges of the shared face are
  // used by four triangles, so the strict "closed" test calls the plate open. The screw's shank
  // is 0.1 mm fatter than the hole, the way a modelled thread overlaps the part it is in.
  const holed = () => [slab(10, 10, 2, 28.5, 50, 5), slab(31.5, 10, 2, 50, 50, 5), slab(28.5, 10, 2, 31.5, 28.5, 5), slab(28.5, 31.5, 2, 31.5, 50, 5)];
  const plate = (right = slab(50, 10, 2, 90, 50, 5)) => merged(...holed(), right);
  const screw = () => merged(cylinder(3, 5, 7, 12, 30, 30), cylinder(1.6, 2, 5, 12, 30, 30));
  const rows = (plateMesh) => [TRAY, { id: 'plate', mesh: plateMesh, class: 'sheet' }, { id: 'screw', mesh: screw(), class: 'fastener' }];

  it('sees that the plate has an inside although it is not closed, and that the shank overlaps it', () => {
    expect(isClosed(plate())).toBe(false);
    expect(solidSide(plate())).toBe(1);
    // The shank reaches 1.6 mm from the screw's middle; the hole's walls are 1.5 mm from it.
    expect(boxesOverlap([[28.4, 29, 2], [31.6, 31, 5]], [[31.5, 10, 2], [50, 50, 5]])).toBe(true);
  });

  it('takes the screw out along its own axis first and the plate after it, with nothing boxed in', () => {
    const result = analyse(rows(plate()));
    expect(result.info.baseId).toBe('root#0/tray');
    expect(result.of('screw')).toMatchObject({ axis: [0, 0, 1], layer: 1 });
    expect(result.of('plate')).toMatchObject({ axis: [0, 0, 1], layer: 2 });
    expect(result.info.fallbackIds).toEqual([]);
    expect(result.info.suggestedUnits).toEqual([]);
  });

  it('is a scene where a plate taken for open boxes the parts in: the same plate with one face really missing', () => {
    // Before solidSide, the plate above was handled exactly like this one: as an open surface, so a
    // ray from the shank LEAVING the plate through its top counted as entering it. The screw then
    // waited for the plate and the plate for the screw's head, and one of them was forced out.
    const bottomless = slab(50, 10, 2, 90, 50, 5);
    const open = plate({ ...bottomless, indices: bottomless.indices.subarray(6) });
    expect(solidSide(open)).toBe(0);
    const result = analyse(rows(open));
    expect(result.info.fallbackIds.length).toBeGreaterThan(0);
  });
});

describe('a set fastened from the inside: suggested as a unit', () => {
  // A lid on a tray, with a block screwed to the lid's underside from below: the screw's head is
  // under the block, its shank goes up through a clearance hole in the block and 1.5 mm into the
  // lid (no hole modelled there: the thread overlaps the lid, as a modelled thread does). That
  // screw cannot leave while the lid is on (head down, and the tray's floor under it), so it is
  // boxed in. A second, short screw sits in the lid from above and has a free way out. (A shank
  // that overlapped two stacked parts at once would see the upper one in its way: a real part has
  // a clearance hole there.) The hole is 3.4 mm square round the screw at (45, 25); `open` leaves
  // out the walls on those sides (-y, +y), so a slot is left.
  const holedBlock = (open = []) =>
    merged(
      slab(40, 20, 20, 43.3, 40, 30),
      slab(46.7, 20, 20, 60, 40, 30),
      ...(open.includes('-y') ? [] : [slab(43.3, 20, 20, 46.7, 23.3, 30)]),
      ...(open.includes('+y') ? [] : [slab(43.3, 26.7, 20, 46.7, 40, 30)]),
    );
  const lid = { id: 'lid', mesh: slab(0, 0, 30, 100, 60, 32), class: 'sheet' };
  const hanging = { id: 'block', mesh: holedBlock(), class: 'module' };
  const below = { id: 'screw-below', mesh: merged(cylinder(3, 17, 20, 12, 45, 25), cylinder(1.5, 20, 31.5, 12, 45, 25)), class: 'fastener' };
  const above = { id: 'screw-above', mesh: merged(cylinder(3, 32, 34, 12, 55, 35), cylinder(1.5, 31, 32, 12, 55, 35)), class: 'fastener' };
  const rows = [TRAY, lid, hanging, below, above];
  const SET = ['root#0/lid', 'root#0/block', 'root#0/screw-below', 'root#0/screw-above'];
  const result = analyse(rows);

  it('finds the screw from below boxed in', () => {
    expect(result.info.fallbackIds).toEqual(['root#0/screw-below']);
    expect(result.of('screw-above').layer).toBe(1);
  });

  it('suggests the lid, the block and both screws as one set, in parts.json order', () => {
    expect(result.info.suggestedUnits).toEqual([SET]);
    // The same answer every time.
    expect(analyse(rows).info.suggestedUnits).toEqual(result.info.suggestedUnits);
  });

  it('does not take in a board that merely stands 0.1 mm from the screw head', () => {
    // The board stands on the floor beside the block; its edge is 0.1 mm from the side of the
    // screw's head, so the screw touches it, but the board is nowhere round the screw's axis.
    const board = { id: 'board', mesh: slab(48.1, 10, 2, 90, 50, 18), class: 'pcb' };
    const near = analyse([...rows, board]);
    expect(near.info.fallbackIds).toEqual(['root#0/screw-below']);
    expect(near.info.suggestedUnits).toEqual([SET]);
  });

  it('counts a hole that is an open slot on one side, but not a notch open on two', () => {
    // Open on one side: three of the four rays from the screw's axis still meet the block.
    const slot = analyse([TRAY, lid, { ...hanging, mesh: holedBlock(['-y']) }, below, above]);
    expect(slot.info.suggestedUnits).toEqual([SET]);
    // Open on both sides: only two meet it, so the block is not held and stays out of the set.
    const notch = analyse([TRAY, lid, { ...hanging, mesh: holedBlock(['-y', '+y']) }, below, above]);
    expect(notch.info.suggestedUnits).toEqual([['root#0/lid', 'root#0/screw-below', 'root#0/screw-above']]);
  });

  it('does not step over a thin flange the screw passes through', () => {
    // In place of the block, a bracket under the lid: a wall up to the lid, and a flange 1 mm thick
    // with the hole round the screw. Eight points along the screw would fall either side of it.
    const flange = (z) => merged(slab(40, 20, z, 43.3, 40, z + 1), slab(46.7, 20, z, 57, 40, z + 1), slab(43.3, 20, z, 46.7, 23.3, z + 1), slab(43.3, 26.7, z, 46.7, 40, z + 1));
    const bracket = { id: 'block', mesh: merged(flange(22.2), slab(55, 20, 23.2, 57, 40, 30)), class: 'metal' };
    expect(analyse([TRAY, lid, bracket, below, above]).info.suggestedUnits).toEqual([SET]);
  });

  it('counts a screw sunk into solid material with no hole modelled', () => {
    // The block is solid: no hole, the shank simply overlaps it (and the lid above it). No ray
    // from the axis meets the block within reach, but the axis runs through its material.
    const solid = analyse([TRAY, lid, { ...hanging, mesh: slab(40, 20, 20, 60, 40, 30) }, below, above]);
    expect(solid.info.suggestedUnits).toEqual([SET]);
  });

  it('never costs the blow-up: a suggestion that throws leaves the blow-up as it was and suggests nothing', () => {
    const input = scene(rows);
    const plain = explodeAnalysis(input);
    for (const error of [new Error('something went wrong'), Object.assign(new Error('out of time'), { code: 'EXPLODE_TIMEOUT' })]) {
      const failed = explodeAnalysis({
        ...input,
        suggest: () => {
          throw error;
        },
      });
      expect([...failed.byId]).toEqual([...plain.byId]);
      expect(failed.info.suggestedUnits).toEqual([]);
      expect({ ...failed.info, seconds: null, suggestedUnits: null }).toEqual({ ...plain.info, seconds: null, suggestedUnits: null });
    }
  });

  it('leaves nothing boxed in once the suggestion is used as the hints file', () => {
    const hinted = analyse(rows, { hints: { units: result.info.suggestedUnits } });
    expect(hinted.info.fallbackIds).toEqual([]);
    expect(hinted.info.suggestedUnits).toEqual([]);
    expect(hinted.of('lid')).toMatchObject({ axis: [0, 0, 1], layer: 1, unit: 'root#0/lid', source: 'author' });
    expect(hinted.of('screw-below')).toMatchObject({ unit: 'root#0/lid', layer: 1 });
  });

  it('does not take in a screw that also reaches the base, nor one that holds a part outside the set', () => {
    // A long screw from above through a hole in the lid down to the tray's floor; and a short screw
    // from above through another hole in the lid and 4 mm into a post that stands on the floor
    // under the lid. Both holes are 4 mm square, round (20, 30) and (75, 30).
    const holedLid = {
      ...lid,
      mesh: merged(
        slab(0, 0, 30, 18, 60, 32),
        slab(22, 0, 30, 73, 60, 32),
        slab(77, 0, 30, 100, 60, 32),
        slab(18, 0, 30, 22, 28, 32),
        slab(18, 32, 30, 22, 60, 32),
        slab(73, 0, 30, 77, 28, 32),
        slab(73, 32, 30, 77, 60, 32),
      ),
    };
    const long = { id: 'screw-long', mesh: merged(cylinder(3, 32, 34, 12, 20, 30), cylinder(1.5, 2, 32, 12, 20, 30)), class: 'fastener' };
    const post = { id: 'post', mesh: slab(70, 25, 2, 80, 35, 30), class: 'metal' };
    const intoPost = { id: 'screw-post', mesh: merged(cylinder(3, 32, 34, 12, 75, 30), cylinder(1.5, 26, 32, 12, 75, 30)), class: 'fastener' };
    const more = analyse([TRAY, holedLid, hanging, below, above, long, post, intoPost]);
    expect(more.info.suggestedUnits).toEqual([SET]);
  });

  it('suggests nothing when nothing was forced out', () => {
    expect(analyse([TRAY, BLOCK, lid]).info.suggestedUnits).toEqual([]);
  });
});

describe('a part that can only leave sideways', () => {
  // A tunnel closed at the back and on top: the drawer inside can only come out of the front (-Y).
  const tunnel = (front = false) =>
    merged(slab(0, 0, 0, 60, 80, 2), slab(1, 1, 1, 3, 79, 31), slab(57, 1, 1, 59, 79, 31), slab(2, 77, 1, 58, 79, 31), slab(0, 0, 30, 60, 80, 32), ...(front ? [slab(2, 1, 1, 58, 3, 31)] : []));
  const drawer = { id: 'drawer', mesh: slab(10, 10, 2, 50, 60, 20), class: 'module' };

  it('slides it out of the open side and clear of the tunnel', () => {
    const result = analyse([{ id: 'tunnel', mesh: tunnel(), class: 'sheet' }, drawer]);
    expect(result.of('drawer')).toMatchObject({ axis: [0, -1, 0], layer: 1 });
    expect(result.blown('drawer')[1][1]).toBeLessThanOrEqual(0 - result.info.gap + 0.01);
    expect(result.info.fallbackIds).toEqual([]);
  });

  it('lifts a part that is boxed in on every side straight up, and says so', () => {
    const result = analyse([{ id: 'tunnel', mesh: tunnel(true), class: 'sheet' }, drawer]);
    expect(result.of('drawer')).toMatchObject({ axis: [0, 0, 1], layer: 1 });
    expect(result.of('drawer').dist).toBeGreaterThan(0);
    expect(result.info.fallbackIds).toEqual(['root#0/drawer']);
  });
});

describe('a lip on the base', () => {
  const withLip = (reach) => merged(tray(), slab(1, 1, 29, reach, 59, 31));

  it('still lifts a part that sits 1 mm under a folded edge (a person slides it past)', () => {
    const result = analyse([{ id: 'tray', mesh: withLip(11), class: 'sheet' }, BLOCK]);
    expect(result.of('block')).toMatchObject({ axis: [0, 0, 1], layer: 1 });
    expect(result.info.fallbackIds).toEqual([]);
    expect(result.info.lipIds).toEqual(['root#0/block']);
  });

  it('does not accept a sideways shift the part cannot make: a neighbour stands half a millimetre beside it', () => {
    const post = { id: 'post', mesh: slab(50.5, 10, 2, 60, 40, 20), class: 'module' };
    const result = analyse([{ id: 'tray', mesh: withLip(11), class: 'sheet' }, BLOCK, post]);
    expect(result.info.fallbackIds).toEqual(['root#0/block']);
    expect(result.info.lipIds).toEqual([]);
    expect(result.of('post')).toMatchObject({ axis: [0, 0, 1], layer: 1 });
  });

  it('still accepts the shift when only a screw or a cable is beside the part: those come off first', () => {
    const cable = { id: 'cable', mesh: slab(50.5, 10, 2, 54, 40, 6), class: 'cable' };
    const result = analyse([{ id: 'tray', mesh: withLip(11), class: 'sheet' }, BLOCK, cable]);
    expect(result.info.fallbackIds).toEqual([]);
    expect(result.info.lipIds).toEqual(['root#0/block']);
  });

  it('does not pretend when half the part is under an overhang', () => {
    const result = analyse([{ id: 'tray', mesh: withLip(30), class: 'sheet' }, BLOCK]);
    expect(result.of('block')).toMatchObject({ axis: [0, 0, 1], layer: 1 });
    expect(result.info.fallbackIds).toEqual(['root#0/block']);
  });
});

describe('cables', () => {
  it('lifts a cable straight up, clear of what it lay on, without making that part wait', () => {
    const result = analyse([TRAY, BLOCK, { id: 'cable', mesh: slab(20, 20, 20, 40, 22, 22), class: 'cable' }]);
    expect(result.of('cable')).toMatchObject({ axis: [0, 0, 1], layer: 1 });
    expect(result.of('block').layer).toBe(1);
    expect(result.blown('cable')[0][2]).toBeGreaterThanOrEqual(result.blown('block')[1][2] + result.info.gap - 0.01);
  });

  it('lets a cable leave together with the board it is plugged into and also runs under, not after it', () => {
    // The board lies on a block. The cable lies on the plate, runs under the board's overhang,
    // rises beside it and comes back over the board's edge: each is in the other's way.
    const cable = merged(slab(10, 28, 3, 55, 32, 7), slab(10, 28, 3, 14, 32, 30), slab(10, 28, 26, 45, 32, 30));
    const result = analyse([
      { id: 'plate', mesh: slab(0, 0, 0, 120, 60, 3), class: 'sheet' },
      { id: 'block', mesh: slab(60, 20, 3, 100, 40, 20), class: 'metal' },
      { id: 'board', mesh: slab(40, 10, 20, 110, 50, 22), class: 'pcb' },
      { id: 'cable', mesh: cable, class: 'cable' },
    ]);
    expect(result.of('cable').layer).toBe(1);
    expect(result.of('board').layer).toBe(1);
    expect(result.of('block').layer).toBe(2);
    expect(result.info.fallbackIds).toEqual([]);
    // The cable rides with the board: wrapped round its edge, any other travel would pull it through the board.
    expect(result.of('cable').dist).toBe(result.of('board').dist);
    expect(result.passing(['same'])).toEqual([]);
  });

  // A board on two posts. The cable lies on the plate, runs under the board, turns up in front of
  // the board's edge and plugs into the board's top: most of it is under the board, its plug over it.
  const underBoard = () => [slab(34, 28, 3, 95, 32, 7), slab(34, 28, 3, 38, 32, 22)];
  const plugged = (cable = merged(...underBoard(), slab(34, 28, 22, 48, 32, 26))) => [
    { id: 'plate', mesh: slab(0, 0, 0, 120, 60, 3), class: 'sheet' },
    { id: 'post-a', mesh: slab(60, 36, 3, 66, 42, 20), class: 'metal' },
    { id: 'post-b', mesh: slab(90, 36, 3, 96, 42, 20), class: 'metal' },
    { id: 'board', mesh: slab(40, 5, 20, 115, 55, 22), class: 'pcb' },
    { id: 'cable', mesh: cable, class: 'cable' },
  ];

  it('takes a cable that lies wholly under a board off after the board, and leaves it below the board', () => {
    const result = analyse(plugged(merged(...underBoard())));
    expect(result.of('cable').layer).toBeGreaterThan(result.of('board').layer);
    expect(result.blown('cable')[1][2]).toBeLessThan(result.blown('board')[0][2]);
    expect(result.passing()).toEqual([]);
  });

  it('gives a cable that runs under the board it is plugged into the board’s own travel: the two stay plugged together', () => {
    const result = analyse(plugged());
    expect(result.of('cable')).toMatchObject({ axis: [0, 0, 1], layer: result.of('board').layer });
    expect(result.of('cable').dist).toBe(result.of('board').dist);
    // Neither is a unit: they only travel alike.
    expect(result.of('cable').unit).toBe(null);
    expect(result.of('board').unit).toBe(null);
    // What the board stood on comes off later and ends below the board.
    expect(result.of('post-a')).toMatchObject({ axis: [0, 0, 1], layer: result.of('board').layer + 1 });
    expect(result.blown('post-a')[1][2]).toBeLessThan(result.blown('board')[0][2]);
  });

  it('lets nothing pass through anything on its way out, by rays on the meshes, also between parts that leave together', () => {
    const result = analyse(plugged());
    expect(result.passing()).toEqual([]);
    // The proof can fail: with the cable sent further than the board, as it used to be, it rises through the board.
    const before = analyse(plugged());
    before.of('cable').dist = before.of('board').dist + 40;
    const found = before.passing(['same']);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('passes through a part that leaves with it');
    expect(found[0]).toContain('board');
    expect(found[0]).toContain('cable');
  });

  it('still lifts a cable beyond a part that leaves with it when the cable lies over that part, not under it', () => {
    const result = analyse([
      { id: 'plate', mesh: slab(0, 0, 0, 120, 60, 3), class: 'sheet' },
      { id: 'board', mesh: slab(40, 5, 3, 115, 55, 5), class: 'pcb' },
      { id: 'cable', mesh: slab(50, 28, 5, 100, 32, 9), class: 'cable' },
    ]);
    expect(result.of('cable').layer).toBe(result.of('board').layer);
    expect(result.blown('cable')[0][2]).toBeGreaterThanOrEqual(result.blown('board')[1][2] + result.info.gap - 0.01);
    expect(result.passing()).toEqual([]);
  });

  it('does not lift a bent cable over a tall part that merely stands inside the cable’s box', () => {
    // An L-shaped cable lies on the plate around two sides of a tall block without touching it.
    const result = analyse([
      { id: 'plate', mesh: slab(0, 0, 0, 120, 60, 3), class: 'sheet' },
      { id: 'tower', mesh: slab(40, 20, 3, 60, 40, 50), class: 'module' },
      { id: 'cable', mesh: merged(slab(30, 10, 3, 34, 50, 6), slab(30, 46, 3, 70, 50, 6)), class: 'cable' },
    ]);
    expect(boxesOverlap(result.box('cable'), [[40, 20, 0], [60, 40, 10]])).toBe(true);
    expect(result.of('cable')).toMatchObject({ axis: [0, 0, 1], layer: 1 });
    expect(result.of('cable').dist).toBeCloseTo(EXPLODE.minTravelGaps * result.info.gap, 2);
    expect(result.blown('cable')[1][2]).toBeLessThan(result.blown('tower')[1][2]);
  });

  it('measures a cable by its pieces, which leave the empty corner of its box alone', () => {
    const bent = merged(slab(30, 10, 3, 34, 50, 6), slab(30, 46, 3, 70, 50, 6));
    const pieces = pieceBoxes(bent, [...IDENTITY], 10);
    expect(pieces.length).toBeGreaterThan(4);
    expect(pieces.some((box) => boxesOverlap(box, [[40, 20, 0], [60, 40, 10]]))).toBe(false);
    // Together the pieces cover the cable: their union is its box.
    const union = pieces.reduce((all, box) => [all[0].map((v, k) => Math.min(v, box[0][k])), all[1].map((v, k) => Math.max(v, box[1][k]))]);
    expect(union).toEqual([[30, 10, 3], [70, 50, 6]]);
  });
});

describe('a flat model', () => {
  it('is judged against its longest side, so a stack on its thin axis keeps its air', () => {
    // A plate 200 x 100 x 4 with four more plates stacked on it: 20 mm tall in all.
    const rows = [0, 1, 2, 3, 4].map((i) => ({ id: `plate-${i}`, mesh: slab(i * 2, i * 2, i * 4, 200 - i * 2, 100 - i * 2, i * 4 + 4), class: 'sheet' }));
    const result = analyse(rows);
    expect(result.info.baseIds).toEqual(['root#0/plate-0']);
    expect(result.info.layers).toBe(4);
    // Three times its own 20 mm would allow 60 mm; 1.3 times the 200 mm side allows 260 mm.
    expect(result.info.gapScale).toBe(EXPLODE.gapScales[0]);
    expect(result.info.sizeRatio[2]).toBeGreaterThan(EXPLODE.sizeAim);
    expect(result.info.blownSize[2]).toBeLessThanOrEqual(EXPLODE.wholeAim * 200);
  });

  it('cuts back the air under its covers before the gap, when all of it does not fit', () => {
    // The same stack: each of the four plates that move roofs over the one below, so each is a cover.
    const rows = [0, 1, 2, 3, 4].map((i) => ({ id: `plate-${i}`, mesh: slab(i * 2, i * 2, i * 4, 200 - i * 2, 100 - i * 2, i * 4 + 4), class: 'sheet' }));
    const result = analyse(rows);
    expect(result.info.coverIds).toEqual([1, 2, 3, 4].map((i) => `root#0/plate-${i}`));
    const wanted = Math.tan((EXPLODE.coverView * Math.PI) / 180) * 96;
    // Four times the full air would be over 300 mm; it was cut back, the gap was not.
    expect(result.info.coverAir).toBeLessThan(wanted);
    expect(result.info.coverAir).toBeGreaterThan(result.info.gap);
    expect(result.info.gapScale).toBe(EXPLODE.gapScales[0]);
    expect(result.blown('plate-2')[0][2] - result.blown('plate-1')[1][2]).toBeGreaterThan(2 * result.info.gap);
  });
});

describe('the hints file: a declared base', () => {
  // A tub given as five parts (a floor and four walls standing on it), a block in it and a lid on top.
  const WALLS = ['wall-left', 'wall-right', 'wall-front', 'wall-rear'];
  const rows = (parent) => [
    { id: 'floor', mesh: slab(0, 0, 0, 100, 60, 2), class: 'sheet', parent },
    { id: 'wall-left', mesh: slab(0, 0, 2, 2, 60, 30), class: 'sheet', parent },
    { id: 'wall-right', mesh: slab(98, 0, 2, 100, 60, 30), class: 'sheet', parent },
    { id: 'wall-front', mesh: slab(2, 0, 2, 98, 2, 30), class: 'sheet', parent },
    { id: 'wall-rear', mesh: slab(2, 58, 2, 98, 60, 30), class: 'sheet', parent },
    { id: 'block', mesh: slab(10, 10, 2, 50, 40, 20), class: 'module' },
    { id: 'lid', mesh: slab(0, 0, 30, 100, 60, 32), class: 'sheet' },
  ];

  it('without hints picks one part, the floor, says so, and the walls come off like any other part', () => {
    const result = analyse(rows());
    expect(result.info.baseIds).toEqual(['root#0/floor']);
    expect(result.info.baseSource).toBe('auto');
    expect(result.of('floor')).toEqual({ axis: [0, 0, 1], layer: 0, dist: 0, unit: null, source: 'auto' });
    for (const wall of WALLS) {
      expect(result.of(wall).layer).toBeGreaterThan(0);
      expect(result.of(wall).dist).toBeGreaterThan(0);
      expect(result.of(wall).source).toBe('auto');
    }
  });

  it('with the floor and the walls named as the base, the whole tub stays put', () => {
    const result = analyse(rows(), { hints: { base: ['floor', ...WALLS].map((id) => `root#0/${id}`) } });
    for (const id of ['floor', ...WALLS]) expect(result.of(id)).toEqual({ axis: [0, 0, 1], layer: 0, dist: 0, unit: null, source: 'author' });
    expect(result.info.baseSource).toBe('author');
    expect(result.info.baseIds).toHaveLength(5);
    expect(result.of('lid')).toMatchObject({ axis: [0, 0, 1], layer: 1, source: 'auto' });
    expect(result.of('block')).toMatchObject({ axis: [0, 0, 1], layer: 2, source: 'auto' });
    expect(result.blown('block')[0][2]).toBeGreaterThanOrEqual(30 + result.info.gap - 0.01);
    expect(result.info.fallbackIds).toEqual([]);
  });

  it('lists the parts that come off downwards when the floor is left out of the declared base, and none otherwise', () => {
    const forgotten = analyse(rows(), { hints: { base: ['wall-left', 'wall-right', 'wall-rear'].map((id) => `root#0/${id}`) } });
    expect(forgotten.of('floor')).toMatchObject({ axis: [0, 0, -1] });
    expect(forgotten.info.leaving.downIds).toContain('root#0/floor');
    expect(analyse(rows(), { hints: { base: ['floor', ...WALLS].map((id) => `root#0/${id}`) } }).info.leaving.downIds).toEqual([]);
    expect(analyse(rows()).info.leaving.downIds).toEqual([]);
  });

  it('takes a group id to mean every part in that group', () => {
    const groups = [ROOT, { id: 'root#0/tub#0', parent: 'root#0' }];
    const inGroup = rows('root#0/tub#0').map((row) => (row.parent ? { ...row, id: `tub#0/${row.id}` } : row));
    const result = analyse(inGroup, { groups, hints: { base: ['root#0/tub#0'] } });
    for (const id of ['floor', ...WALLS]) expect(result.of(`tub#0/${id}`)).toMatchObject({ layer: 0, dist: 0, source: 'author' });
    expect(result.of('block')).toMatchObject({ layer: 2, source: 'auto' });
  });
});

describe('the hints file: declared units', () => {
  // A board with a socket soldered on and a chip in the socket, in a group that is placed once.
  const groups = [ROOT, { id: 'root#0/kit#0', parent: 'root#0' }];
  const rows = [
    { id: 'plate', mesh: slab(0, 0, 0, 120, 60, 3), class: 'sheet' },
    { id: 'kit#0/board', mesh: slab(10, 10, 3, 110, 50, 5), class: 'pcb', parent: 'root#0/kit#0' },
    { id: 'kit#0/socket', mesh: slab(30, 20, 5, 60, 40, 9), class: 'pcb', parent: 'root#0/kit#0' },
    { id: 'kit#0/chip', mesh: slab(35, 25, 9, 55, 35, 11), class: 'module', parent: 'root#0/kit#0' },
  ];

  it('takes the group apart down to the soldered socket when nothing is declared', () => {
    const result = analyse(rows, { groups });
    expect(result.of('kit#0/socket')).toMatchObject({ unit: null, source: 'auto', layer: 2 });
    expect(result.of('kit#0/board')).toMatchObject({ unit: null, source: 'auto', layer: 3 });
    expect(result.info.units).toBe(0);
  });

  it('moves a listed set of parts as one piece, named after its largest part', () => {
    const result = analyse(rows, { groups, hints: { units: [['root#0/kit#0/socket', 'root#0/kit#0/board']] } });
    expect(result.of('kit#0/board')).toMatchObject({ axis: [0, 0, 1], layer: 2, unit: 'root#0/kit#0/board', source: 'author' });
    expect(result.of('kit#0/socket')).toEqual(result.of('kit#0/board'));
    expect(result.of('kit#0/chip')).toMatchObject({ axis: [0, 0, 1], layer: 1, unit: null, source: 'auto' });
    expect(result.info.units).toBe(1);
    expect(result.info.declaredUnits).toBe(1);
  });

  it('names as a screw’s host the part of the unit that the screw sits in', () => {
    // A tab with a hole lies on the plate beside the board and is declared part of the unit. The
    // screw goes through the hole into the plate, its head on the tab: it touches only the tab.
    const tab = { id: 'tab', mesh: merged(slab(111, 26, 3, 113.5, 34, 5), slab(116.5, 26, 3, 119, 34, 5), slab(113.5, 26, 3, 116.5, 28.5, 5), slab(113.5, 31.5, 3, 116.5, 34, 5)), class: 'sheet' };
    const screw = { id: 'screw', mesh: merged(cylinder(2.5, 5, 7, 12, 115, 30), cylinder(1, 1, 5, 12, 115, 30)), class: 'fastener' };
    const result = analyse([...rows, tab, screw], { groups, hints: { units: [['root#0/kit#0/socket', 'root#0/kit#0/board', 'root#0/tab']] } });
    expect(result.of('tab')).toMatchObject({ unit: 'root#0/kit#0/board', source: 'author' });
    expect(result.of('kit#0/board').layer).toBeGreaterThan(result.of('screw').layer);
    expect(result.of('screw')).toMatchObject({ axis: [0, 0, 1], unit: null, host: 'root#0/tab' });
    expect(result.of('screw').dist - result.of('kit#0/board').dist).toBeCloseTo(6 + EXPLODE.hoverGapShare * result.info.gap, 2);
    expect(result.passing()).toEqual([]);
  });

  it('names a unit that is a whole group after the group', () => {
    const result = analyse(rows, { groups, hints: { units: ['root#0/kit#0'] } });
    for (const id of ['board', 'socket', 'chip']) expect(result.of(`kit#0/${id}`)).toMatchObject({ layer: 1, unit: 'root#0/kit#0', source: 'author' });
  });

  it('puts declared units before the repeat rule: a repeated group that holds a declared part comes apart', () => {
    const repeated = [ROOT, { id: 'root#0/mod#0', parent: 'root#0' }, { id: 'root#0/mod#1', parent: 'root#0' }];
    const twice = [
      { id: 'plate', mesh: slab(0, 0, 0, 120, 40, 3), class: 'sheet' },
      { id: 'mod#0/post', g: 'gpost', mesh: slab(0, 0, 0, 10, 10, 20), m: at(10, 15, 3), parent: 'root#0/mod#0' },
      { id: 'mod#0/cap', g: 'gcap', mesh: slab(-2, -2, 20, 12, 12, 24), m: at(10, 15, 3), parent: 'root#0/mod#0' },
      { id: 'mod#1/post', g: 'gpost', m: at(60, 15, 3), parent: 'root#0/mod#1' },
      { id: 'mod#1/cap', g: 'gcap', m: at(60, 15, 3), parent: 'root#0/mod#1' },
      { id: 'clip', mesh: slab(22, 15, 3, 26, 25, 8), class: 'plastic' },
    ];
    const result = analyse(twice, { groups: repeated, hints: { units: [['root#0/mod#0/post', 'root#0/clip']] } });
    expect(result.of('mod#0/post')).toMatchObject({ unit: 'root#0/mod#0/post', source: 'author' });
    expect(result.of('clip')).toMatchObject({ unit: 'root#0/mod#0/post', source: 'author' });
    expect(result.of('mod#0/cap')).toMatchObject({ unit: null, source: 'auto' });
    expect(result.of('mod#1/post')).toMatchObject({ unit: 'root#0/mod#1', source: 'auto' });
    expect(result.of('mod#1/cap')).toMatchObject({ unit: 'root#0/mod#1', source: 'auto' });
  });

  it('reports an id that matches nothing, a part named twice and a unit of one part, and guesses nothing', () => {
    const { parts } = scene(rows, groups);
    const typo = resolveHints(parts, groups, { base: ['root#0/plat'], units: [['root#0/kit#0/board', 'root#0/kit#0/sockett']] });
    expect(typo.unknownIds).toEqual(['root#0/plat', 'root#0/kit#0/sockett']);
    expect(typo.baseIds.size).toBe(0);
    expect(typo.unitOf.size).toBe(0);

    const twice = resolveHints(parts, groups, { base: ['root#0/kit#0/board'], units: [['root#0/kit#0/board', 'root#0/kit#0/socket']] });
    expect(twice.problems).toHaveLength(1);
    expect(twice.problems[0]).toContain('"root#0/kit#0/board" is named in the base and again in unit 1');
    expect(twice.unitOf.size).toBe(0);

    const single = resolveHints(parts, groups, { units: ['root#0/kit#0/chip'] });
    expect(single.problems[0]).toContain('holds a single part');
    const whole = resolveHints(parts, groups, { units: [['root#0/plate', 'root#0/kit#0']] });
    expect(whole.problems[0]).toContain('holds every part of the model');

    // The analysis itself carries on without the wrong entries and passes the problems along.
    const result = analyse(rows, { groups, hints: { units: [['root#0/kit#0/board', 'root#0/kit#0/sockett']] } });
    expect(result.info.hints.unknownIds).toEqual(['root#0/kit#0/sockett']);
    expect(result.of('kit#0/board')).toMatchObject({ unit: null, source: 'auto' });
    expect(resolveHints(parts, groups, null)).toMatchObject({ units: 0, unknownIds: [], problems: [] });
  });
});

describe('parts that lock each other', () => {
  // Two hooks in a walled tray, each with an arm over the other, both standing on a plate.
  const hookA = merged(slab(10, 10, 5, 30, 40, 15), slab(10, 10, 14, 60, 25, 20));
  const hookB = merged(slab(40, 10, 5, 60, 40, 15), slab(10, 25, 14, 60, 40, 20));
  const result = analyse([
    TRAY,
    { id: 'plate', mesh: slab(10, 10, 2, 60, 40, 5), class: 'sheet' },
    { id: 'hook-a', mesh: hookA, class: 'metal' },
    { id: 'hook-b', mesh: hookB, class: 'metal' },
  ]);

  it('forces out one of the two that lock each other and reports only that one', () => {
    expect(result.info.fallbackIds).toEqual(['root#0/hook-a']);
    expect(result.of('hook-a')).toMatchObject({ axis: [0, 0, 1], layer: 1 });
    expect(result.of('hook-b')).toMatchObject({ axis: [0, 0, 1], layer: 2 });
  });

  it('leaves the part under the lock alone: it comes off after both, in its own turn', () => {
    expect(result.of('plate')).toMatchObject({ axis: [0, 0, 1], layer: 3 });
  });
});

describe('rigid units', () => {
  const groups = [ROOT, { id: 'root#0/mod#0', parent: 'root#0' }, { id: 'root#0/mod#1', parent: 'root#0' }, { id: 'root#0/kit#0', parent: 'root#0' }];
  const rows = [
    { id: 'plate', mesh: slab(0, 0, 0, 120, 40, 3), class: 'sheet' },
    { id: 'mod#0/post', g: 'gpost', mesh: slab(0, 0, 0, 10, 10, 20), m: at(10, 15, 3), parent: 'root#0/mod#0' },
    { id: 'mod#0/cap', g: 'gcap', mesh: slab(-2, -2, 20, 12, 12, 24), m: at(10, 15, 3), parent: 'root#0/mod#0' },
    { id: 'mod#1/post', g: 'gpost', m: at(60, 15, 3), parent: 'root#0/mod#1' },
    { id: 'mod#1/cap', g: 'gcap', m: at(60, 15, 3), parent: 'root#0/mod#1' },
    { id: 'kit#0/rod', mesh: slab(90, 5, 3, 95, 35, 8), parent: 'root#0/kit#0' },
    { id: 'kit#0/pin', mesh: slab(100, 5, 3, 103, 8, 30), parent: 'root#0/kit#0' },
  ];

  it('moves a sub-assembly that is placed twice as one piece, and takes a one-off group apart', () => {
    const result = analyse(rows, { groups });
    for (const mod of ['mod#0', 'mod#1']) {
      const post = result.of(`${mod}/post`);
      const cap = result.of(`${mod}/cap`);
      expect(post.unit).toBe(`root#0/${mod}`);
      expect(cap).toEqual(post);
    }
    expect(result.of('mod#0/post').dist).toBe(result.of('mod#1/post').dist);
    expect(result.of('kit#0/rod').unit).toBe(null);
    expect(result.of('kit#0/pin').unit).toBe(null);
    expect(result.info.units).toBe(2);
    expect(result.of('plate').layer).toBe(0);
  });

  it('finds units from the tree alone: same shapes, same arrangement, two or more times', () => {
    const { parts } = scene(rows, groups);
    expect([...rigidUnits(parts, groups)]).toEqual([
      ['root#0/mod#0/post', 'root#0/mod#0'],
      ['root#0/mod#0/cap', 'root#0/mod#0'],
      ['root#0/mod#1/post', 'root#0/mod#1'],
      ['root#0/mod#1/cap', 'root#0/mod#1'],
    ]);
  });

  it('does not call two groups a unit when their parts are arranged differently, and never the whole machine', () => {
    const { parts } = scene(rows, groups);
    const shifted = parts.map((part) => (part.id === 'root#0/mod#1/cap' ? { ...part, m: at(60, 15, 4) } : part));
    expect(rigidUnits(shifted, groups).size).toBe(0);
    const twoRoots = [{ id: 'a#0', parent: null }, { id: 'b#0', parent: null }];
    const whole = [
      { id: 'a#0/x', parent: 'a#0', g: 'g0', m: at(0, 0, 0) },
      { id: 'a#0/y', parent: 'a#0', g: 'g1', m: at(5, 0, 0) },
    ];
    expect(rigidUnits(whole, twoRoots).size).toBe(0);
  });

  it('takes the outermost repeated group when units nest', () => {
    const nested = [ROOT, ...[0, 1].flatMap((i) => [{ id: `root#0/tray#${i}`, parent: 'root#0' }, { id: `root#0/tray#${i}/pair#0`, parent: `root#0/tray#${i}` }, { id: `root#0/tray#${i}/pair#1`, parent: `root#0/tray#${i}` }])];
    const parts = [{ id: 'root#0/floor', parent: 'root#0', g: 'g9', m: at(0, 0, 0) }];
    for (const i of [0, 1]) {
      for (const j of [0, 1]) {
        parts.push({ id: `root#0/tray#${i}/pair#${j}/a`, parent: `root#0/tray#${i}/pair#${j}`, g: 'g0', m: at(100 * i + 10 * j, 0, 0) });
        parts.push({ id: `root#0/tray#${i}/pair#${j}/b`, parent: `root#0/tray#${i}/pair#${j}`, g: 'g1', m: at(100 * i + 10 * j, 5, 0) });
      }
    }
    const units = rigidUnits(parts, nested);
    expect(units.get('root#0/tray#0/pair#1/b')).toBe('root#0/tray#0');
    expect(units.get('root#0/tray#1/pair#0/a')).toBe('root#0/tray#1');
    expect(units.has('root#0/floor')).toBe(false);
  });
});

describe('peel', () => {
  const BASE = { kind: 'base', options: [] };
  const part = (...options) => ({ kind: 'part', options: options.map(([blockers, score = 1]) => ({ blockers, score })) });

  it('peels a chain one layer at a time', () => {
    const { layer, stuck } = peel([BASE, part([[]]), part([[1]]), part([[2]])], 'preferred');
    expect([...layer]).toEqual([0, 1, 2, 3]);
    expect(stuck).toEqual([]);
  });

  it('waits for the first choice in preferred mode, and takes whatever is open in earliest mode', () => {
    const bodies = () => [BASE, part([[2], 1], [[], 5]), part([[]])];
    expect([...peel(bodies(), 'earliest').layer]).toEqual([0, 1, 1]);
    expect([...peel(bodies(), 'earliest').choice]).toEqual([-1, 1, 0]);
    expect([...peel(bodies(), 'preferred').layer]).toEqual([0, 2, 1]);
    expect([...peel(bodies(), 'preferred').choice]).toEqual([-1, 0, 0]);
  });

  it('gives up a first choice rather than wait for ever, without calling that stuck', () => {
    const result = peel([BASE, part([[2], 1], [[], 3]), part([[1], 1])], 'preferred');
    expect([...result.layer]).toEqual([0, 1, 2]);
    expect([...result.choice]).toEqual([-1, 1, 0]);
    expect(result.stuck).toEqual([]);
  });

  it('forces out one of two parts that only block each other, and lists it', () => {
    const result = peel([BASE, part([[2]]), part([[1]])], 'preferred');
    expect([...result.layer]).toEqual([0, 1, 2]);
    expect(result.stuck).toEqual([1]);
  });

  it('lets a cable go first when it is locked together with something', () => {
    const cable = { kind: 'cable', options: [{ blockers: [1], score: 0 }] };
    const result = peel([BASE, part([[2]]), cable], 'preferred');
    expect([...result.layer]).toEqual([0, 2, 1]);
    expect(result.stuck).toEqual([]);
  });

  it('forces a member of the ring, never a part that only sits under it', () => {
    // 2 and 3 wait for each other; 1 sits under 2 and has just as little in its way.
    const result = peel([BASE, part([[2]]), part([[3]]), part([[2]])], 'preferred');
    expect(result.stuck).toEqual([2]);
    expect([...result.layer]).toEqual([0, 2, 1, 2]);
    // A longer ring, reached from a part outside it: 1 waits for 2, and 2, 3, 4 wait in a circle.
    const longer = peel([BASE, part([[2]]), part([[3]]), part([[4, 1]]), part([[2]])], 'preferred');
    expect(longer.stuck).toEqual([2]);
    expect([...longer.layer]).toEqual([0, 2, 1, 3, 2]);
  });

  it('lets a part leave together with a cable that lies in its path, never before it', () => {
    const board = { kind: 'part', options: [{ blockers: [], soft: [2], score: 1 }] };
    const cable = { kind: 'cable', options: [{ blockers: [3], score: 0 }] };
    const result = peel([BASE, board, cable, part([[]])], 'preferred');
    expect([...result.layer]).toEqual([0, 2, 2, 1]);
    expect(result.stuck).toEqual([]);
  });
});

describe('spreadDistances', () => {
  const spacing = { gap: 5, minTravel: 10, hover: 1.25 };
  const UP = [0, 0, 1];
  const base = (box) => ({ kind: 'base', box, axis: UP, layer: 0, shapeKey: 'base' });
  const body = (box, layer, extra = {}) => ({ kind: 'part', box, axis: UP, layer, shapeKey: `s${layer}`, ...extra });

  it('stacks parts on one axis in layer order, the first off furthest out', () => {
    const dist = spreadDistances([base([[0, 0, 0], [100, 100, 10]]), body([[10, 10, 10], [50, 50, 20]], 2), body([[10, 10, 20], [50, 50, 25]], 1)], spacing);
    expect(dist).toEqual([0, 10, 15]); // 20..30, then 35..40
  });

  it('carries a part out of the base’s box, plus a gap', () => {
    expect(spreadDistances([base([[0, 0, 0], [100, 100, 50]]), body([[10, 10, 5], [30, 30, 15]], 1)], spacing)).toEqual([0, 50]);
    const front = spreadDistances([base([[0, 0, 0], [100, 100, 50]]), body([[10, 0, 5], [30, 40, 15]], 1, { axis: [0, -1, 0] })], spacing);
    expect(front).toEqual([0, 45]);
  });

  it('moves identical neighbours by the same amount, the most any of them needs', () => {
    const twins = { shapeKey: 'twin' };
    const dist = spreadDistances(
      [base([[0, 0, 0], [100, 100, 10]]), body([[0, 0, 10], [20, 20, 40]], 2), body([[0, 0, 40], [20, 20, 45]], 1, twins), body([[60, 60, 10], [80, 80, 15]], 1, twins)],
      spacing,
    );
    expect(dist[2]).toBe(dist[3]);
    expect(dist[2]).toBe(15); // the tall part ends at 20..50, so its twin-topped neighbour starts at 55
  });

  it('never lets a later part slip into a gap under something it had to wait for', () => {
    // A wide cover (layer 2) rests on a tall post (layer 3) and ends up high above the base. The
    // thin part (layer 1) sits under the cover, beside the post: there is room for it just above
    // the base, but the cover would then have to pass through it, so it goes beyond the cover.
    const dist = spreadDistances([base([[0, 0, 0], [100, 100, 10]]), body([[30, 0, 10], [50, 50, 60]], 3), body([[0, 0, 60], [50, 50, 90]], 2), body([[0, 0, 12], [10, 10, 13]], 1)], spacing);
    expect(dist).toEqual([0, 10, 15, 98]); // post 20..70, cover 75..105, thin part 110..111
  });

  it('hovers a fastener its own length and a little more beyond the part it fastens', () => {
    const fastener = { kind: 'fastener', box: [[20, 20, 16], [24, 24, 22]], axis: UP, layer: 1, shapeKey: 'screw', host: 1, length: 6 };
    const dist = spreadDistances([base([[0, 0, 0], [100, 100, 10]]), body([[10, 10, 10], [50, 50, 20]], 2), fastener], spacing);
    expect(dist).toEqual([0, 10, 17.25]);
    expect(fastener.rides).toBe(true);
    // The part it fastens leaves sideways: the fastener does not ride with it and stays over its hole.
    const other = { ...fastener };
    const sideways = spreadDistances([base([[0, 0, 0], [100, 100, 10]]), body([[10, 0, 10], [50, 50, 20]], 2, { axis: [0, -1, 0] }), other], spacing);
    expect(sideways[2]).toBe(7.25);
    expect(other.rides).toBe(false);
  });

  it('leaves a fastener that fastens only the base hovering over its hole', () => {
    const standoff = { kind: 'fastener', box: [[20, 20, 2], [24, 24, 10]], axis: UP, layer: 2, shapeKey: 'standoff', host: -1, length: 8 };
    const dist = spreadDistances([base([[0, 0, 0], [100, 100, 50]]), standoff, body([[10, 10, 10], [50, 50, 12]], 1)], spacing);
    expect(dist).toEqual([0, 9.25, 45]);
    expect(standoff.rides).toBe(false);
  });

  it('ends a tilted fastener above its own hole in the part it fastens, and aims it straight there', () => {
    const tilted = { kind: 'fastener', box: [[20, 20, 20], [24, 24, 26]], axis: [0, -0.6, 0.8], layer: 1, shapeKey: 'screw', host: 1, length: 6 };
    const bodies = [base([[0, 0, 0], [100, 100, 10]]), body([[10, 10, 10], [50, 50, 20]], 2), tilted];
    const dist = spreadDistances(bodies, spacing);
    // The part rises 10; the screw ends there plus its own length and the hover (6 + 1.25) along its own axis.
    const to = [0, -0.6 * 7.25, 10 + 0.8 * 7.25];
    expect(dist[2]).toBeCloseTo(Math.hypot(...to), 3);
    bodies[2].axis.forEach((c, k) => expect(c * dist[2]).toBeCloseTo(to[k], 3));
    expect(Math.hypot(...bodies[2].axis)).toBeCloseTo(1, 5);
    // The same screw set square travels with its part as before, along its own axis.
    const square = { ...tilted, axis: [0, 0, 1] };
    expect(spreadDistances([bodies[0], bodies[1], square], spacing)[2]).toBe(17.25);
    expect(square.axis).toEqual([0, 0, 1]);
  });

  it('measures a body by its pieces when it has them, and stacks it against what it really meets', () => {
    // A cable whose box covers the tall part's outline, but whose pieces do not, and which meets nothing.
    const tall = body([[40, 20, 10], [60, 40, 60]], 1);
    const cable = { kind: 'cable', box: [[30, 10, 10], [70, 50, 13]], pieces: [[[30, 10, 10], [34, 50, 13]], [[30, 46, 10], [70, 50, 13]]], meets: new Set(), axis: UP, layer: 1, shapeKey: 'cable' };
    expect(spreadDistances([base([[0, 0, 0], [100, 100, 10]]), tall, cable], spacing)).toEqual([0, 10, 10]);
    // Without pieces it is one box, which has to go over the tall part.
    const plain = { ...cable, pieces: undefined, meets: undefined };
    expect(spreadDistances([base([[0, 0, 0], [100, 100, 10]]), tall, plain], spacing)[2]).toBe(65);
  });

  it('gives a cable the travel of a part that lies over it and leaves with it', () => {
    const board = () => body([[10, 10, 40], [90, 90, 42]], 1);
    const cable = { kind: 'cable', box: [[20, 40, 12], [60, 44, 16]], pieces: [[[20, 40, 12], [60, 44, 16]]], meets: new Set([1]), under: new Set([1]), axis: UP, layer: 1, shapeKey: 'cable' };
    expect(spreadDistances([base([[0, 0, 0], [100, 100, 10]]), board(), cable], spacing)).toEqual([0, 10, 10]);
    // Set down together: whatever the cable needs, the board gets too. Here the cable has to clear a post that left later.
    const post = body([[30, 38, 10], [36, 46, 12]], 2, { shapeKey: 'post' });
    const withPost = spreadDistances([base([[0, 0, 0], [100, 100, 10]]), board(), { ...cable, meets: new Set([1, 3]) }, post], spacing);
    expect(withPost[2]).toBe(withPost[1]);
    expect(withPost[2]).toBe(15); // the post ends at 20..22, so the cable starts at 27
    // Told only that the two meet, not which lies over which, the cable is sent beyond the board: straight through it.
    const blind = spreadDistances([base([[0, 0, 0], [100, 100, 10]]), board(), { ...cable, under: undefined }], spacing);
    expect(blind).toEqual([0, 10, 45]);
    // A part over the cable that leaves in another layer is not ridden with: the cable goes its own way.
    const later = spreadDistances([base([[0, 0, 0], [100, 100, 10]]), board(), { ...cable, layer: 2, meets: new Set([1, 3]) }, { ...post, layer: 3 }], spacing);
    expect(later).toEqual([0, 10, 15, 10]);
  });

  it('leaves air under a cover in place of the gap, as much of it as it is told to', () => {
    const bodies = () => [base([[0, 0, 0], [100, 100, 10]]), body([[10, 10, 10], [50, 50, 20]], 2), body([[0, 0, 20], [100, 100, 22]], 1, { air: 40 })];
    expect(spreadDistances(bodies(), spacing)).toEqual([0, 10, 50]); // block 20..30, cover from 70
    expect(spreadDistances(bodies(), { ...spacing, airScale: 0.5 })).toEqual([0, 10, 30]);
    expect(spreadDistances(bodies(), { ...spacing, airScale: 0 })).toEqual([0, 10, 15]); // no less than the gap
  });
});

describe('fastenerAxis', () => {
  const screwUp = merged(cylinder(4, 0, 3, 16), cylinder(1.5, -6, 0, 16));
  const swapXZ = (mesh) => {
    const positions = new Float32Array(mesh.positions);
    for (let i = 0; i < positions.length; i += 3) [positions[i], positions[i + 2]] = [positions[i + 2], positions[i]];
    return { ...mesh, positions };
  };

  it('finds a screw’s axis and which end the head is on', () => {
    expect(fastenerAxis(screwUp)).toMatchObject({ axis: [0, 0, 1], head: 1 });
    expect(fastenerAxis(screwUp).length).toBeCloseTo(9, 5);
    expect(fastenerAxis(merged(cylinder(4, -3, 0, 16), cylinder(1.5, 0, 6, 16)))).toMatchObject({ axis: [0, 0, 1], head: -1 });
    expect(fastenerAxis(swapXZ(screwUp))).toMatchObject({ axis: [1, 0, 0], head: 1 });
  });

  it('sees no head on a standoff, and takes the thin way through a washer', () => {
    expect(fastenerAxis(cylinder(3.4, 0, 8, 6))).toMatchObject({ axis: [0, 0, 1], head: 0 });
    expect(fastenerAxis(cylinder(8, 0, 1, 16))).toMatchObject({ axis: [0, 0, 1], head: 0 });
    expect(fastenerAxis(swapXZ(cylinder(8, 0, 1, 16)))).toMatchObject({ axis: [1, 0, 0], head: 0 });
  });
});

describe('small pieces', () => {
  it('samples every face, more points on larger triangles, each a hair inside the solid', () => {
    const samples = surfaceSamples(cuboid(10, 10, 10));
    expect(samples.length / 3).toBe(12 * 7);
    let nearest = Infinity;
    for (let i = 0; i < samples.length; i++) nearest = Math.min(nearest, samples[i], 10 - samples[i]);
    expect(nearest).toBeCloseTo(EXPLODE.inset, 5);
    expect(surfaceSamples(cuboid(1, 1, 1)).length / 3).toBe(12);
    expect(surfaceSamples(cuboid(10, 10, 10), EXPLODE.inset, 20).length / 3).toBeLessThanOrEqual(20);
  });

  it('measures the way out of a box, and treats touching boxes as apart', () => {
    const outer = [[0, 0, 0], [100, 80, 40]];
    const inner = [[10, 10, 5], [30, 30, 15]];
    expect(exitDistance(inner, outer, [0, 0, 1])).toBe(35);
    expect(exitDistance(inner, outer, [0, -1, 0])).toBe(30);
    expect(exitDistance(inner, outer, [0.6, 0, 0.8])).toBeCloseTo(35 / 0.8, 9);
    expect(boxesOverlap(inner, [[30, 10, 5], [40, 30, 15]])).toBe(false);
    expect(boxesOverlap(inner, [[29, 10, 5], [40, 30, 15]])).toBe(true);
    expect(shiftBox(inner, [0, 0, 1], 5)).toEqual([[10, 10, 10], [30, 30, 20]]);
  });

  it('snaps an axis that is square to the model onto the exact CAD direction', () => {
    expect(cleanAxis([1e-9, -2e-10, 0.9999999])).toEqual([0, 0, 1]);
    expect(cleanAxis([0, 3, 4])).toEqual([0, 0.6, 0.8]);
    expect(cleanAxis([0, 0, -2])).toEqual([0, 0, -1]);
  });
});
