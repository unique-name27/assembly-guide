// The bundle checks must be able to FAIL: each test builds a correct case, then breaks it the way
// a real converter bug would, and expects the measurement to notice.

import { describe, expect, it } from 'vitest';
import { BBOX_TOLERANCE_MM, BLOWN_SIZE_LIMIT, BLOWN_WHOLE_LIMIT, HOVER_EXTRA_MM, MATRIX_TOLERANCE, explodeChecks, fastenerAlong, meshMeetsBox, mirrorLanding, negateFirstColumn, partBoxes, placementGaps, readerPlacements, triangleMeetsBox } from './bundle_checks.mjs';
import { boxOfPositions, det3, multiply, roundAll, roundBox, transformBox, unionBox } from './matrix.mjs';
import { bakeMirrorMatrix, mirrorGeometryX } from './mirror.mjs';
import { cuboid, cylinder, merged, slab, tetrahedron } from './testmeshes.mjs';

// A rotation about a tilted axis (not symmetric, so its transpose is a different placement).
const ROTATION = [0.888657, -0.439624, 0.13046, 0, 0.45439, 0.882504, -0.121309, 0, -0.061801, 0.167082, 0.984004, 0];
const MOVE = [1, 0, 0, 120, 0, 1, 0, -40, 0, 0, 1, 15];
const TURNED = roundAll(multiply(MOVE, ROTATION), 6);
const MIRRORED = roundAll(multiply([-1, 0, 0, 200, 0, 1, 0, 0, 0, 0, 1, 4], ROTATION), 6);
const transposed = (m) => [m[0], m[4], m[8], m[3], m[1], m[5], m[9], m[7], m[2], m[6], m[10], m[11]];

/** A two-part bundle whose stored boxes are the true ones. */
function bundle() {
  const geometries = new Map([['g0000', tetrahedron()], ['g0001', cuboid(40, 10, 5)]]);
  const parts = [
    { id: 'root#0/wedge#0', g: 'g0000', m: TURNED, mirrored: false },
    { id: 'root#0/bar#0', g: 'g0001', m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], mirrored: false },
  ];
  for (const part of parts) part.bbox = roundBox(boxOfPositions(geometries.get(part.g).positions, part.m), 3);
  return { file: { parts, bbox: roundBox(parts.map((p) => p.bbox).reduce(unionBox), 3) }, geometries };
}

describe('partBoxes', () => {
  it('accepts boxes that are the bounds of the placed vertices', () => {
    const { file, geometries } = bundle();
    const result = partBoxes(file, geometries);
    expect(result.measured).toBe(2);
    expect(result.worst).toBeLessThan(BBOX_TOLERANCE_MM);
    expect(result.overall).toBeLessThan(BBOX_TOLERANCE_MM);
    expect(result.largestSlack).toBeGreaterThan(1); // the turned wedge is where the old formula went wrong
    expect(result.slackId).toBe('root#0/wedge#0');
  });

  it('rejects the old "geometry box moved by m" on a part placed at an angle', () => {
    const { file, geometries } = bundle();
    file.parts[0].bbox = roundBox(transformBox(TURNED, boxOfPositions(geometries.get('g0000').positions)), 3);
    const result = partBoxes(file, geometries);
    expect(result.worst).toBeGreaterThan(1);
    expect(result.worstId).toBe('root#0/wedge#0');
  });

  it('rejects a whole-model box that is not the union of the true part boxes', () => {
    const { file, geometries } = bundle();
    file.bbox[1][2] += 0.5;
    expect(partBoxes(file, geometries).overall).toBeCloseTo(0.5, 2);
  });

  it('counts only the parts whose geometry it could measure', () => {
    const { file, geometries } = bundle();
    geometries.delete('g0001');
    expect(partBoxes(file, geometries).measured).toBe(1);
  });
});

describe('placementGaps', () => {
  const file = {
    parts: [
      { id: 'root#0/wedge#0', m: TURNED, mirrored: false },
      { id: 'root#0/rail-right#0', m: negateFirstColumn(MIRRORED), mirrored: true },
    ],
  };
  const sources = () => new Map([['root#0/wedge#0', TURNED], ['root#0/rail-right#0', MIRRORED]]);

  it('accepts placements that equal the source, with a mirrored source stored first-column-negated', () => {
    expect(det3(MIRRORED)).toBeLessThan(0);
    expect(placementGaps(file, sources())).toEqual({ worst: 0, worstId: null, compared: 2, missing: [], wrongFlag: [] });
  });

  it('notices a transposed rotation', () => {
    const wrong = { parts: [{ ...file.parts[0], m: transposed(TURNED) }, file.parts[1]] };
    const result = placementGaps(wrong, sources());
    expect(result.worst).toBeGreaterThan(0.1);
    expect(result.worstId).toBe('root#0/wedge#0');
  });

  it('notices parent and child multiplied the wrong way round', () => {
    const wrong = { parts: [{ ...file.parts[0], m: roundAll(multiply(ROTATION, MOVE), 6) }, file.parts[1]] };
    expect(placementGaps(wrong, sources()).worst).toBeGreaterThan(MATRIX_TOLERANCE);
  });

  it('notices a mirror left in the matrix, a wrong mirrored flag and a part with no source', () => {
    const leftIn = { parts: [file.parts[0], { ...file.parts[1], m: MIRRORED }] };
    expect(placementGaps(leftIn, sources()).worst).toBeGreaterThan(0.1);
    const wrongFlag = { parts: [file.parts[0], { ...file.parts[1], mirrored: false }] };
    expect(placementGaps(wrongFlag, sources()).wrongFlag).toEqual(['root#0/rail-right#0']);
    const partial = sources();
    partial.delete('root#0/wedge#0');
    expect(placementGaps(file, partial)).toMatchObject({ compared: 1, missing: ['root#0/wedge#0'] });
  });
});

describe('readerPlacements', () => {
  it('maps each part id to the matrix the reader wrote, using the same ids as the packer', () => {
    const tree = {
      protos: [{ key: 'p0000', shapeHash: '031b6c' }],
      nodes: [
        { idx: 0, parent: -1, kind: 'assembly', productName: null, instanceName: null, proto: null, world: MOVE },
        { idx: 1, parent: 0, kind: 'part', productName: 'WEDGE', instanceName: null, proto: 'p0000', world: TURNED },
        { idx: 2, parent: 0, kind: 'part', productName: null, instanceName: null, proto: 'p0000', world: MIRRORED },
      ],
    };
    expect([...readerPlacements(tree)]).toEqual([['group#0/wedge#0', TURNED], ['group#0/unnamed-031b6c#0', MIRRORED]]);
  });
});

describe('mirrorLanding', () => {
  const plain = tetrahedron();
  const baked = mirrorGeometryX(plain);

  it('accepts a baked mirror that puts every vertex where the source placement put it', () => {
    const landing = mirrorLanding(plain, baked, MIRRORED, bakeMirrorMatrix(MIRRORED));
    expect(landing.det).toBeLessThan(0);
    expect(landing.boxGap).toBeLessThan(1e-4);
    expect(landing.vertexGap).toBeLessThan(1e-4);
    expect(landing.vertices).toBe(12);
  });

  it('rejects a stored placement that does not come from the source placement', () => {
    // What the old check could never see: m and the "original" both derived from the same wrong matrix.
    const wrongSource = transposed(MIRRORED);
    const landing = mirrorLanding(plain, baked, MIRRORED, bakeMirrorMatrix(wrongSource));
    expect(landing.vertexGap).toBeGreaterThan(1);
  });

  it('rejects a mirror baked across the wrong axis', () => {
    const acrossY = { ...plain, positions: plain.positions.map((v, i) => (i % 3 === 1 ? -v : v)) };
    expect(mirrorLanding(plain, acrossY, MIRRORED, bakeMirrorMatrix(MIRRORED)).vertexGap).toBeGreaterThan(1);
  });
});

describe('explodeChecks', () => {
  const UP = [0, 0, 1];
  const blowUp = (layer, dist, extra = {}) => ({ axis: UP, layer, dist, unit: null, source: 'auto', ...extra });

  /**
   * A base plate; a board on it with a tall connector; a cover over the board; a screw through
   * the board; and beside them a two-part module that moves as one piece.
   * Blown apart: board 30..40, screw 38..46 (inside the board's box, above its own hole),
   * cover 60..85, module 35..59.
   */
  function blown() {
    const parts = [
      { id: 'root#0/base#0', parent: 'root#0', class: 'sheet', bbox: [[0, 0, 0], [200, 100, 10]], explode: blowUp(0, 0) },
      { id: 'root#0/board#0', parent: 'root#0', class: 'pcb', bbox: [[10, 10, 10], [90, 90, 20]], explode: blowUp(2, 20) },
      { id: 'root#0/cover#0', parent: 'root#0', class: 'sheet', bbox: [[10, 10, 20], [90, 90, 45]], explode: blowUp(1, 40) },
      { id: 'root#0/screw#0', parent: 'root#0', class: 'fastener', bbox: [[20, 20, 8], [24, 24, 16]], explode: blowUp(1, 30) },
      { id: 'root#0/mod#0/post#0', parent: 'root#0/mod#0', class: 'module', bbox: [[120, 20, 10], [140, 40, 30]], explode: blowUp(1, 25, { unit: 'root#0/mod#0' }) },
      { id: 'root#0/mod#0/cap#0', parent: 'root#0/mod#0', class: 'module', bbox: [[118, 18, 30], [142, 42, 34]], explode: blowUp(1, 25, { unit: 'root#0/mod#0' }) },
    ];
    return { bbox: [[0, 0, 0], [200, 100, 45]], groups: [{ id: 'root#0', parent: null }, { id: 'root#0/mod#0', parent: 'root#0' }], parts };
  }
  const part = (file, name) => file.parts.find((p) => p.id.includes(name));
  /** The first words of every check that fails after `damage`. */
  const failedAfter = (damage) => {
    const file = blown();
    damage(file);
    return explodeChecks(file).filter((result) => !result.ok).map((result) => result.label.split(' ').slice(0, 4).join(' '));
  };
  const HAS = 'every part has blow-up';
  const SHAPE = 'every axis is a';
  const BASE = 'there is a base';
  const UNIT = 'every part of a';
  const HOST = 'a fastener with a';
  const CLEAR = 'at full blow-up no';
  const STACK = 'parts that leave along';
  const SIZE = 'blown apart, the model';

  it('passes a sound blow-up, counting the screw above its hole as an allowed overlap', () => {
    const results = explodeChecks(blown());
    expect(results.filter((result) => !result.ok)).toEqual([]);
    expect(results).toHaveLength(8);
    expect(results.find((result) => result.label.startsWith(HOST)).detail).toBe('0 of 1 fasteners have a host, 0 different hosts');
    expect(results.find((result) => result.label.startsWith(CLEAR)).detail).toBe('5 moving parts; allowed overlaps: 0 inside units, 0 travelling alike, 1 screws above their holes');
    expect(results.find((result) => result.label.startsWith(SIZE)).detail).toContain('z 1.89 times');
  });

  it('notices a part without blow-up data, and stops there when no part has any', () => {
    expect(failedAfter((file) => delete part(file, 'cover').explode)).toEqual([HAS]);
    const none = blown();
    for (const p of none.parts) delete p.explode;
    expect(explodeChecks(none).map((result) => result.ok)).toEqual([false]);
  });

  it('notices an axis that is not a unit vector, a negative distance and a layer that is not a whole number', () => {
    expect(failedAfter((file) => (part(file, 'cover').explode.axis = [0, 0, 2]))).toEqual([SHAPE]);
    expect(failedAfter((file) => (part(file, 'cover').explode.dist = -1))).toEqual([SHAPE]);
    expect(failedAfter((file) => (part(file, 'cover').explode.layer = 1.5))).toEqual([SHAPE]);
  });

  it('notices a base that moves, a missing base and a part that stays put', () => {
    expect(failedAfter((file) => (part(file, 'base').explode.dist = 5))).toContain(BASE);
    expect(failedAfter((file) => (part(file, 'base').explode = blowUp(3, 300)))).toContain(BASE);
    expect(failedAfter((file) => (part(file, 'mod#0/cap').explode.dist = 0))).toContain(BASE);
  });

  it('notices a unit whose parts do not travel together, or that is not a group around them', () => {
    expect(failedAfter((file) => (part(file, 'mod#0/cap').explode.dist = 26))).toEqual([UNIT]);
    expect(failedAfter((file) => (part(file, 'mod#0/cap').explode.layer = 2))).toContain(UNIT);
    expect(failedAfter((file) => file.parts.filter((p) => p.explode.unit).forEach((p) => (p.explode.unit = 'root#0/nowhere#0')))).toEqual([UNIT]);
    expect(failedAfter((file) => (part(file, 'cover').explode.unit = 'root#0/mod#0'))).toEqual([UNIT]);
  });

  it('accepts a unit named after its own largest part (a declared list of parts), and no other part', () => {
    const rename = (unit) => (file) => file.parts.filter((p) => p.explode.unit).forEach((p) => (p.explode.unit = unit));
    expect(failedAfter(rename('root#0/mod#0/post#0'))).toEqual([]);
    // The cap is the smaller of the two, and the board is not in the unit at all.
    expect(failedAfter(rename('root#0/mod#0/cap#0'))).toEqual([UNIT]);
    expect(failedAfter(rename('root#0/board#0'))).toEqual([UNIT]);
  });

  describe('a fastener and its host', () => {
    // The screw of the fixture names the board it goes through as its host. Its own travel (30)
    // less the board's (20) is the 10 mm that take it clear of its hole; it is 8 mm long.
    const hosted = (change = () => {}) => (file) => {
      part(file, 'screw').explode = blowUp(1, 30, { host: 'root#0/board#0' });
      change(file);
    };
    const screw = (file) => part(file, 'screw').explode;

    it('passes a screw that rides with the part it goes through, and counts it', () => {
      expect(failedAfter(hosted())).toEqual([]);
      const file = blown();
      hosted()(file);
      expect(explodeChecks(file).find((result) => result.label.startsWith(HOST)).detail).toBe('1 of 1 fasteners have a host, 1 different hosts');
      // "No host" may be said outright, on a fastener only.
      expect(failedAfter((f) => (screw(f).host = null))).toEqual([]);
    });

    it('notices a host that is not there, is the fastener itself, is part of the base, or is not a text', () => {
      expect(failedAfter(hosted((file) => (screw(file).host = 'root#0/nothing#0')))).toEqual([HOST]);
      expect(failedAfter(hosted((file) => (screw(file).host = 'root#0/screw#0')))).toEqual([HOST]);
      expect(failedAfter(hosted((file) => (screw(file).host = 'root#0/base#0')))).toEqual([HOST]);
      expect(failedAfter(hosted((file) => (screw(file).host = 7)))).toEqual([SHAPE]);
    });

    it('notices a host on a part that is not a fastener, or on a part of a rigid unit', () => {
      expect(failedAfter((file) => (part(file, 'cover').explode.host = 'root#0/board#0'))).toEqual([HOST]);
      expect(failedAfter((file) => (part(file, 'cover').explode.host = null))).toEqual([HOST]);
      expect(
        failedAfter((file) => {
          const cap = part(file, 'mod#0/cap');
          cap.class = 'fastener';
          cap.explode.host = 'root#0/board#0';
        }),
      ).toEqual([HOST]);
    });

    it('notices a fastener that leaves later than its host', () => {
      expect(failedAfter(hosted((file) => (screw(file).layer = 3)))).toEqual([HOST]);
      // In the host's own layer is allowed: it comes clear first, inside that layer.
      expect(failedAfter(hosted((file) => (screw(file).layer = 2)))).toEqual([]);
    });

    it('notices a fastener that does not come clear of its hole, or ends further off than a hover', () => {
      // Travelling exactly as far as its host, it is still in its hole. (The boxes pass: the two travel alike.)
      expect(failedAfter(hosted((file) => (screw(file).dist = 20)))).toEqual([HOST]);
      const most = 2 * 8 + HOVER_EXTRA_MM;
      expect(failedAfter(hosted((file) => (screw(file).dist = 20 + most)))).toEqual([]);
      expect(failedAfter(hosted((file) => (screw(file).dist = 20 + most + 1)))).toEqual([HOST]);
      // Leaving sideways while its host goes up: what is left over is no hover above a hole.
      expect(failedAfter(hosted((file) => (screw(file).axis = [1, 0, 0])))).toContain(HOST);
    });

    // The screw's own shape: built head up, 8 mm long, placed where the fixture's box says.
    const shape = () => merged(cylinder(2, 5, 8), cylinder(1.2, 0, 5));
    const UPRIGHT = [1, 0, 0, 22, 0, 1, 0, 22, 0, 0, 1, 8];
    const LYING = [0, 0, 1, 20, 0, 1, 0, 22, -1, 0, 0, 12];
    const failedWithShape = (damage = () => {}, m = UPRIGHT) => {
      const file = blown();
      hosted()(file);
      Object.assign(part(file, 'screw'), { g: 'gscrew', m });
      damage(file);
      return explodeChecks(file, new Map([['gscrew', shape()]])).filter((result) => !result.ok).map((result) => result.label.split(' ').slice(0, 4).join(' '));
    };

    it('with the shapes at hand, wants that move along the screw’s own axis, head first, by at least its own length', () => {
      expect(failedWithShape()).toEqual([]);
      // 5 mm out of an 8 mm deep hole: fine by the boxes alone, not by the shape.
      expect(failedAfter(hosted((file) => (screw(file).dist = 25)))).toEqual([]);
      expect(failedWithShape((file) => (screw(file).dist = 25))).toEqual([HOST]);
      // A screw lying on its side that is lifted like its host: the move is across it, not along it.
      expect(failedWithShape(() => {}, LYING)).toEqual([HOST]);
      // Pushed through its hole, point first: its own travel is 10 mm less than its host's.
      expect(failedWithShape((file) => (screw(file).dist = 10))).toEqual([HOST]);
      const file = blown();
      hosted()(file);
      Object.assign(part(file, 'screw'), { g: 'gscrew', m: UPRIGHT });
      expect(explodeChecks(file, new Map([['gscrew', shape()]])).find((result) => result.label.startsWith(HOST)).detail).toBe('1 of 1 fasteners have a host, 1 different hosts, 1 judged by their shape');
    });

    it('tells a fastener’s own axis and its head end from its vertices', () => {
      expect(fastenerAlong(shape(), UPRIGHT, [0, 0, 1])).toMatchObject({ round: true, headFirst: true });
      expect(fastenerAlong(shape(), UPRIGHT, [0, 0, 1]).length).toBeCloseTo(8, 5);
      expect(fastenerAlong(shape(), UPRIGHT, [0, 0, -3])).toMatchObject({ round: true, headFirst: false });
      expect(fastenerAlong(shape(), UPRIGHT, [1, 0, 0]).round).toBe(false);
      // 23 degrees off, like a screw in a tilted duct that is lifted straight up.
      expect(fastenerAlong(shape(), UPRIGHT, [0, -0.39, 0.92]).round).toBe(false);
      // Placed lying along X, its axis is X.
      expect(fastenerAlong(shape(), LYING, [1, 0, 0])).toMatchObject({ round: true, headFirst: true });
      // A standoff has no head: either end may lead.
      const standoff = cylinder(2, 0, 8);
      expect(fastenerAlong(standoff, UPRIGHT, [0, 0, 1])).toMatchObject({ round: true, headFirst: true });
      expect(fastenerAlong(standoff, UPRIGHT, [0, 0, -1])).toMatchObject({ round: true, headFirst: true });
    });
  });

  it('lets a bent cable pass by a part its box overlaps, but only when its shape really stays out', () => {
    // Blown apart the module's post is at x 120..140, y 20..40, z 35..55.
    const cable = (mesh) => ({ id: 'root#0/cable#0', parent: 'root#0', class: 'cable', g: 'gcable', m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], bbox: roundBox(boxOfPositions(mesh.positions), 3), explode: blowUp(1, 30) });
    const failedWith = (mesh, withShapes) => {
      const file = blown();
      file.parts.push(cable(mesh));
      return explodeChecks(file, withShapes ? new Map([['gcable', mesh]]) : null).filter((result) => !result.ok).map((result) => result.label.split(' ').slice(0, 4).join(' '));
    };
    // An L round two sides of the post: its box covers the post, its two legs do not touch the post's box.
    const round = merged(slab(110, 10, 12, 114, 50, 16), slab(110, 46, 12, 150, 50, 16));
    expect(failedWith(round, false)).toEqual([CLEAR]);
    expect(failedWith(round, true)).toEqual([]);
    const file = blown();
    file.parts.push(cable(round));
    expect(explodeChecks(file, new Map([['gcable', round]])).find((result) => result.label.startsWith(CLEAR)).detail).toBe('6 moving parts; allowed overlaps: 0 inside units, 0 travelling alike, 1 screws above their holes, 1 cables passing by');
    // A straight cable through the post's box is a clash, shapes or no shapes.
    const through = slab(110, 28, 12, 150, 32, 16);
    expect(failedWith(through, true)).toEqual([CLEAR]);
  });

  it('tells whether a triangle reaches into a box, also when none of its corners is inside', () => {
    const box = [[0, 0, 0], [10, 10, 10]];
    expect(triangleMeetsBox([1, 1, 1], [2, 1, 1], [1, 2, 1], box)).toBe(true);
    expect(triangleMeetsBox([20, 1, 1], [22, 1, 1], [20, 2, 1], box)).toBe(false);
    // A large triangle that slices through the middle of the box, all corners far outside.
    expect(triangleMeetsBox([-50, -50, 5], [50, -50, 5], [0, 80, 5], box)).toBe(true);
    // The same triangle lifted above the box.
    expect(triangleMeetsBox([-50, -50, 12], [50, -50, 12], [0, 80, 12], box)).toBe(false);
    // A slanted triangle passing close by one corner without touching it: its box overlaps, it does not.
    expect(triangleMeetsBox([12, -5, 5], [25, 8, 5], [25, -5, 5], box)).toBe(false);
    expect(triangleMeetsBox([2, -5, 5], [25, 18, 5], [25, -5, 5], box)).toBe(true);
    const leg = slab(30, 0, 0, 34, 40, 4);
    expect(meshMeetsBox(leg, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], [0, 0, 0], box)).toBe(false);
    expect(meshMeetsBox(leg, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], [-25, 0, 0], box)).toBe(true);
  });

  it('notices two moving boxes that end up in the same place', () => {
    // The cover stops inside the board's blown-up box: a clash, and out of order too.
    expect(failedAfter((file) => (part(file, 'cover').explode.dist = 15))).toEqual([CLEAR, STACK]);
    // A screw is only excused a short way beyond a part: far above the board it is inside the cover's box.
    expect(failedAfter((file) => (part(file, 'screw').explode.dist = 70))).toEqual([CLEAR]);
    // Parts of different units get no excuse either.
    expect(failedAfter((file) => (part(file, 'mod#0/cap').explode = blowUp(1, 10)))).toContain(CLEAR);
  });

  it('lets parts that travel exactly alike keep an overlap they already had, and nothing more', () => {
    const twins = (dist) => (file) => {
      file.parts.push({ id: 'root#0/clip#0', parent: 'root#0', class: 'plastic', bbox: [[80, 80, 30], [95, 95, 50]], explode: blowUp(1, dist) });
    };
    expect(failedAfter(twins(40))).toEqual([]);
    expect(failedAfter(twins(41))).toEqual([CLEAR]);
  });

  it('notices parts on one axis that are out of layer order even when their boxes are clear', () => {
    expect(failedAfter((file) => (part(file, 'board').explode.dist = 80))).toEqual([STACK]);
  });

  it('notices a blow-up that spreads too far', () => {
    // The model is 200 x 100 x 45: its thin direction may reach 1.35 x 200 = 270 mm (3.25 x 45 is only 146).
    expect(BLOWN_WHOLE_LIMIT * 200).toBeGreaterThan(BLOWN_SIZE_LIMIT * 45);
    expect(failedAfter((file) => (part(file, 'cover').explode.dist = BLOWN_WHOLE_LIMIT * 200 - 45 + 1))).toEqual([SIZE]);
    expect(failedAfter((file) => (part(file, 'cover').explode.dist = BLOWN_WHOLE_LIMIT * 200 - 45))).toEqual([]);
    // Its long direction is held to 3.25 times its own 200 mm.
    const sideways = (dist) => (file) => (part(file, 'cover').explode = { ...blowUp(1, dist), axis: [1, 0, 0] });
    expect(failedAfter(sideways(BLOWN_SIZE_LIMIT * 200 - 90 + 1))).toEqual([SIZE]);
    expect(failedAfter(sideways(BLOWN_SIZE_LIMIT * 200 - 90))).toEqual([]);
  });
});
