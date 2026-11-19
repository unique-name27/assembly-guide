// Packs small hand-made reader outputs (tree.json + proto files written here) and looks at the
// bundle that comes out. Everything is written to a temporary folder that is removed afterwards.

import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { decodeGlb } from './glb.mjs';
import { IDENTITY, boxDifference, boxOfPositions, transformBox } from './matrix.mjs';
import { FAILED_REPORT, checkOptions, defaultFront, directionLine, outcomeLines, pack, withDefaults } from './pack.mjs';
import { cuboid, emptyMesh, merged, protoBytes, slab, sphere, tetrahedron } from './testmeshes.mjs';

let work;
beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), 'pack-test-'));
});
afterEach(() => {
  rmSync(work, { recursive: true, force: true });
});

const HEALTHY = { faces: 4, skippedFaces: 0, error: null };

/**
 * Writes a reader output folder. `protos` are { mesh, name?, colour?, hash?, fault? };
 * `nodes` are { kind?, parent?, name?, inst?, proto?, world?, colour? } in depth-first order,
 * where `proto` is an index into `protos` and `parent` an index into `nodes` (-1 for a root).
 */
function writeRaw(name, { protos, nodes, complete = true }) {
  const rawDir = join(work, name);
  mkdirSync(join(rawDir, 'protos'), { recursive: true });
  const key = (i) => `p${String(i).padStart(4, '0')}`;
  const protoRecords = protos.map((proto, i) => {
    writeFileSync(join(rawDir, 'protos', `${key(i)}.bin`), protoBytes(proto.mesh));
    return {
      key: key(i),
      productName: proto.name ?? null,
      colour: proto.colour ?? null,
      file: `protos/${key(i)}.bin`,
      shapeHash: proto.hash ?? `${String(i).padStart(2, '0')}cafe`,
      mesh: proto.fault ?? HEALTHY,
    };
  });
  const treeNodes = nodes.map((node, idx) => ({
    idx,
    parent: node.parent ?? -1,
    kind: node.kind ?? 'part',
    productName: node.name ?? null,
    instanceName: node.inst ?? null,
    proto: node.proto === undefined ? null : key(node.proto),
    world: node.world ?? [...IDENTITY],
    mirrored: false,
    ...('colour' in node ? { colour: node.colour } : {}),
  }));
  const tree = {
    source: { file: 'test.step', sha256: 'f'.repeat(64), schema: null, sourceUnits: 'mm', converter: 'read_ocp@2' },
    settings: {},
    protos: protoRecords,
    nodes: treeNodes,
    complete,
    progress: { protosDone: protoRecords.length, protosTotal: protoRecords.length },
  };
  writeFileSync(join(rawDir, 'tree.json'), JSON.stringify(tree));
  return rawDir;
}

const packInto = (rawDir, outName = 'out', options = {}) => pack({ rawDir, outDir: join(work, outName), id: 'demo', ...options });
const check = (result, code) => result.report.checks.find((c) => c.code === code);
const ROOT = { kind: 'assembly', name: 'ROOT' };
const at = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];

describe('bounding boxes (the contract: true bounds of the placed vertices)', () => {
  // Quarter of the way to a right angle about Z, then moved: the corners of the tetrahedron
  // (0,0,0) (30,0,0) (0,6,0) (0,0,20) land on (100,50,0) (125.98,65,0) (97,55.196,0) (100,50,20).
  const c = 0.866025404;
  const s = 0.5;
  const turned = [c, -s, 0, 100, s, c, 0, 50, 0, 0, 1, 0];
  const expected = [[97, 50, 0], [125.981, 65, 20]];

  it('gives a part placed at an angle the box of its vertices, not its own box moved', async () => {
    const result = await packInto(writeRaw('raw', { protos: [{ mesh: tetrahedron(), name: 'WEDGE' }], nodes: [ROOT, { parent: 0, name: 'WEDGE', proto: 0, world: turned }] }));
    const [part] = result.parts.parts;
    expect(boxDifference(part.bbox, expected)).toBeLessThan(0.001);
    // The old formula moved the eight corners of the geometry's own box, which reaches y = 70.196.
    const moved = transformBox(part.m, result.parts.geos[0].bbox);
    expect(moved[1][1]).toBeCloseTo(70.196, 2);
    expect(boxDifference(moved, part.bbox)).toBeGreaterThan(5);
    expect(result.parts.bbox).toEqual(part.bbox);
  });

  it('matches the vertices stored in model.glb moved by m, for every part, and their union for the whole model', async () => {
    const result = await packInto(
      writeRaw('raw', {
        protos: [{ mesh: tetrahedron(), name: 'WEDGE' }, { mesh: cuboid(40, 10, 5), name: 'BAR' }],
        nodes: [ROOT, { parent: 0, name: 'WEDGE', proto: 0, world: turned }, { parent: 0, name: 'BAR', proto: 1, world: [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 200] }, { parent: 0, name: 'BAR', proto: 1, world: [-1, 0, 0, 300, 0, 1, 0, 0, 0, 0, 1, 0] }],
      }),
    );
    const glb = await decodeGlb(readFileSync(join(work, 'out', 'model.glb')));
    expect(result.parts.parts).toHaveLength(3);
    let lo = [Infinity, Infinity, Infinity];
    let hi = [-Infinity, -Infinity, -Infinity];
    for (const part of result.parts.parts) {
      const truth = boxOfPositions(glb.geometries.get(part.g).positions, part.m);
      expect(boxDifference(truth, part.bbox)).toBeLessThan(0.001);
      lo = lo.map((v, k) => Math.min(v, truth[0][k]));
      hi = hi.map((v, k) => Math.max(v, truth[1][k]));
    }
    expect(boxDifference([lo, hi], result.parts.bbox)).toBeLessThan(0.001);
    // The third placement is a mirror: baked into an "…m" geometry, box still the true one.
    expect(result.parts.parts[2]).toMatchObject({ mirrored: true, g: 'g0001m', bbox: [[260, 0, 0], [300, 10, 5]] });
  });
});

describe('ids', () => {
  it('slugs unnamed groups as "group", unnamed parts by the reader\'s shape hash, and keeps names in any script', async () => {
    const result = await packInto(
      writeRaw('raw', {
        protos: [{ mesh: tetrahedron(), hash: '031b6c' }, { mesh: cuboid(40, 10, 5), name: 'Крышка' }, { mesh: cuboid(20, 20, 20), name: '###' , hash: 'beef01' }],
        nodes: [
          { kind: 'assembly' },
          { kind: 'assembly', parent: 0 },
          { parent: 1, proto: 0 },
          { parent: 1, proto: 1, name: 'Крышка', world: at(100, 0, 0) },
          { kind: 'assembly', parent: 0 },
          { parent: 4, proto: 0, inst: 'left wedge', world: at(0, 100, 0) },
          { parent: 4, proto: 2, name: '###', world: at(0, 200, 0) },
        ],
      }),
    );
    expect(result.parts.groups.map((g) => g.id)).toEqual(['group#0', 'group#0/group#0', 'group#0/group#1']);
    expect(result.parts.parts.map((p) => p.id)).toEqual(['group#0/group#0/unnamed-031b6c#0', 'group#0/group#0/крышка#0', 'group#0/group#1/left-wedge#0', 'group#0/group#1/unnamed-beef01#0']);
    // NAME_MISSING: the two listed as "unnamed-…", not the part that only has an instance name.
    expect(check(result, 'NAME_MISSING')).toMatchObject({ level: 'warn', data: { ids: ['group#0/group#0/unnamed-031b6c#0', 'group#0/group#1/unnamed-beef01#0'] } });
  });

  it('keeps a root that is really called ASSEMBLY, and stamps the new converter version', async () => {
    const result = await packInto(writeRaw('raw', { protos: [{ mesh: tetrahedron(), name: 'WEDGE' }], nodes: [{ kind: 'assembly', name: 'ASSEMBLY' }, { parent: 0, name: 'WEDGE', proto: 0 }] }));
    expect(result.parts.groups[0]).toEqual({ id: 'assembly#0', name: 'ASSEMBLY', inst: null, parent: null });
    expect(result.parts.parts[0].id).toBe('assembly#0/wedge#0');
    expect(result.parts.source.converter).toBe('read_ocp@2+pack@5');
  });

  it('gives an unnamed part the same id whether the mesh is fine or coarse', async () => {
    // Same exact shape (same reader hash), tessellated twice with different settings.
    const nodes = [ROOT, { parent: 0, proto: 0 }];
    const fine = await packInto(writeRaw('fine', { protos: [{ mesh: sphere(10, 24, 12), hash: '7a8f5f' }], nodes }), 'out-fine');
    const coarse = await packInto(writeRaw('coarse', { protos: [{ mesh: sphere(10, 8, 4), hash: '7a8f5f' }], nodes }), 'out-coarse');
    expect(fine.parts.geos[0].tris).not.toBe(coarse.parts.geos[0].tris);
    expect(fine.parts.parts[0].id).toBe('root#0/unnamed-7a8f5f#0');
    expect(coarse.parts.parts[0].id).toBe(fine.parts.parts[0].id);
  });
});

describe('geometry shared between products', () => {
  it('writes one geometry for two products whose meshes are identical, and does not call that a name clash', async () => {
    const result = await packInto(
      writeRaw('raw', {
        protos: [{ mesh: cuboid(40, 10, 5), name: 'FOOT' }, { mesh: tetrahedron(), name: 'WEDGE' }, { mesh: cuboid(40, 10, 5), name: 'FOOT' }, { mesh: cuboid(40, 10, 5), name: 'PAD' }],
        nodes: [ROOT, { parent: 0, name: 'FOOT', proto: 0 }, { parent: 0, name: 'WEDGE', proto: 1, world: at(0, 50, 0) }, { parent: 0, name: 'FOOT', proto: 2, world: at(0, 100, 0) }, { parent: 0, name: 'PAD', proto: 3, world: at(0, 150, 0) }],
      }),
    );
    expect(result.parts.geos.map((g) => g.g)).toEqual(['g0000', 'g0001']);
    expect(result.parts.parts.map((p) => p.g)).toEqual(['g0000', 'g0001', 'g0000', 'g0000']);
    expect(result.parts.totals).toMatchObject({ parts: 4, geos: 2, tris: 12 * 3 + 4 });
    expect(check(result, 'NAME_DUPLICATE').level).toBe('pass');
    const glb = await decodeGlb(readFileSync(join(work, 'out', 'model.glb')));
    expect([...glb.geometries.keys()]).toEqual(['g0000', 'g0001']);
  });

  it('still warns when one name really covers two different shapes', async () => {
    const result = await packInto(
      writeRaw('raw', {
        protos: [{ mesh: cuboid(40, 10, 5), name: 'BRACKET' }, { mesh: cuboid(40, 10, 6), name: 'BRACKET' }],
        nodes: [ROOT, { parent: 0, name: 'BRACKET', proto: 0 }, { parent: 0, name: 'BRACKET', proto: 1, world: at(0, 50, 0) }],
      }),
    );
    expect(result.parts.geos).toHaveLength(2);
    expect(check(result, 'NAME_DUPLICATE')).toMatchObject({ level: 'warn', data: { names: [{ name: 'BRACKET', shapes: 2 }] } });
  });
});

describe('colour, class and awkward input', () => {
  it('takes the colour of each occurrence, falling back to the shape colour only for a tree without one', async () => {
    const red = [1, 0, 0];
    const blue = [0, 0, 1];
    const result = await packInto(
      writeRaw('raw', {
        protos: [{ mesh: cuboid(40, 10, 5), name: 'PEG', colour: [0, 1, 0] }],
        nodes: [ROOT, { parent: 0, name: 'PEG', inst: 'a', proto: 0, colour: red }, { parent: 0, name: 'PEG', inst: 'b', proto: 0, colour: blue, world: at(0, 50, 0) }, { parent: 0, name: 'PEG', inst: 'c', proto: 0, colour: null, world: at(0, 100, 0) }, { parent: 0, name: 'PEG', inst: 'd', proto: 0, world: at(0, 150, 0) }],
      }),
    );
    expect(result.parts.parts.map((p) => p.colour)).toEqual(['#ff0000', '#0000ff', null, '#00ff00']);
    expect(new Set(result.parts.parts.map((p) => p.g)).size).toBe(1);
  });

  it('does not class a one-off unnamed 8 mm cube as a fastener, but does when the shape is used four times', async () => {
    const cube = { mesh: cuboid(8, 8, 8) };
    const once = await packInto(writeRaw('once', { protos: [cube], nodes: [ROOT, { parent: 0, proto: 0 }] }), 'out-once');
    expect(once.parts.parts[0].class).toBe('other');
    const four = await packInto(writeRaw('four', { protos: [cube], nodes: [ROOT, ...[0, 1, 2, 3].map((i) => ({ parent: 0, proto: 0, world: at(20 * i, 0, 0) }))] }), 'out-four');
    expect(four.parts.parts.map((p) => p.class)).toEqual(['fastener', 'fastener', 'fastener', 'fastener']);
    // Every fastener says whether it has a host (none of these holds anything down); no other part carries the key.
    expect(four.parts.parts.map((p) => p.explode.host)).toEqual([null, null, null, null]);
    expect('host' in once.parts.parts[0].explode).toBe(false);
    const written = JSON.parse(readFileSync(join(work, 'out-four', 'parts.json'), 'utf8'));
    expect(written.parts.map((p) => p.explode.host)).toEqual([null, null, null, null]);
  });

  it('keeps a sub-assembly with nothing in it as an empty group and only warns', async () => {
    const result = await packInto(
      writeRaw('raw', { protos: [{ mesh: tetrahedron(), name: 'WEDGE' }], nodes: [ROOT, { parent: 0, name: 'WEDGE', proto: 0 }, { kind: 'assembly', parent: 0, name: 'SPARE-KIT', inst: 'spare kit' }] }),
    );
    expect(result.report.result).toBe('warn');
    expect(result.written).toBe(true);
    expect(result.parts.groups.map((g) => g.id)).toEqual(['root#0', 'root#0/spare-kit#0']);
    expect(check(result, 'EMPTY_GROUP')).toMatchObject({ level: 'warn', data: { ids: ['root#0/spare-kit#0'] } });
    expect(check(result, 'EMPTY_GEOMETRY').level).toBe('pass');
  });

  it('names the parts whose shape lost faces while meshing, and keeps them in the bundle', async () => {
    const result = await packInto(
      writeRaw('raw', {
        protos: [{ mesh: tetrahedron(), name: 'DUCT', fault: { faces: 9, skippedFaces: 2, error: null } }, { mesh: cuboid(40, 10, 5), name: 'BAR' }],
        nodes: [ROOT, { parent: 0, name: 'DUCT', inst: 'duct-a', proto: 0 }, { parent: 0, name: 'BAR', proto: 1, world: at(0, 50, 0) }, { parent: 0, name: 'DUCT', inst: 'duct-b', proto: 0, world: at(0, 100, 0) }],
      }),
    );
    expect(result.report.result).toBe('warn');
    expect(result.parts.parts).toHaveLength(3);
    expect(check(result, 'MESH_INCOMPLETE')).toMatchObject({
      level: 'warn',
      data: { ids: ['root#0/duct-a#0', 'root#0/duct-b#0'], notConverted: [], shapes: [{ name: 'DUCT', faces: 9, skippedFaces: 2, error: null }] },
    });
  });

  it('says the converter, not the CAD file, lost a part whose meshing failed outright', async () => {
    const result = await packInto(
      writeRaw('raw', {
        protos: [{ mesh: emptyMesh(), name: 'COVER', fault: { faces: 0, skippedFaces: 0, error: 'mesher gave up' } }, { mesh: emptyMesh(), name: 'CENTRE-LINE', fault: { faces: 0, skippedFaces: 0, error: null } }, { mesh: tetrahedron(), name: 'WEDGE' }],
        nodes: [ROOT, { parent: 0, name: 'COVER', proto: 0 }, { parent: 0, name: 'CENTRE-LINE', proto: 1 }, { parent: 0, name: 'WEDGE', proto: 2 }],
      }),
    );
    expect(result.report.result).toBe('fail');
    expect(check(result, 'EMPTY_GEOMETRY').data).toEqual({ ids: ['root#0/centre-line#0', 'root#0/cover#0'], noSurfaces: ['root#0/centre-line#0'], notConverted: ['root#0/cover#0'] });
    expect(check(result, 'MESH_INCOMPLETE')).toMatchObject({ level: 'warn', data: { ids: ['root#0/cover#0'], notConverted: ['root#0/cover#0'] } });
  });
});

describe('a failed run never replaces a working guide', () => {
  const good = () => writeRaw('good', { protos: [{ mesh: tetrahedron(), name: 'WEDGE' }], nodes: [ROOT, { parent: 0, name: 'WEDGE', proto: 0 }] });
  const bad = () => writeRaw('bad', { protos: [{ mesh: tetrahedron(), name: 'WEDGE' }, { mesh: emptyMesh(), name: 'CENTRE-LINE' }], nodes: [ROOT, { parent: 0, name: 'WEDGE', proto: 0 }, { parent: 0, name: 'CENTRE-LINE', proto: 1 }] });
  const bundle = (dir) => Object.fromEntries(['model.glb', 'parts.json', '_report.json'].map((name) => [name, readFileSync(join(dir, name)).toString('base64')]));

  it('leaves model.glb, parts.json and _report.json untouched and writes _report.failed.json instead', async () => {
    const out = join(work, 'out');
    const first = await packInto(good());
    expect(first).toMatchObject({ written: true, kept: [] });
    expect(readdirSync(out).sort()).toEqual(['_report.json', 'model.glb', 'parts.json']);
    const before = bundle(out);

    const failed = await packInto(bad());
    expect(failed.report.result).toBe('fail');
    expect(failed).toMatchObject({ written: false, kept: ['model.glb', 'parts.json', '_report.json'] });
    expect(bundle(out)).toEqual(before);
    expect(readdirSync(out).sort()).toEqual(['_report.failed.json', '_report.json', 'model.glb', 'parts.json']);
    const failedReport = JSON.parse(readFileSync(join(out, FAILED_REPORT), 'utf8'));
    expect(failedReport.result).toBe('fail');
    expect(failedReport.checks.find((c) => c.code === 'EMPTY_GEOMETRY').data.ids).toEqual(['root#0/centre-line#0']);
    expect(JSON.parse(readFileSync(join(out, '_report.json'), 'utf8')).result).not.toBe('fail'); // still the first run's report
    expect(outcomeLines(failed, 'public/guides/demo')[0]).toBe('The checks failed, so the guide already in public/guides/demo was left exactly as it was (model.glb, parts.json, _report.json not touched).');
  });

  it('removes a stale _report.failed.json once a run passes again', async () => {
    const out = join(work, 'out');
    await packInto(good());
    await packInto(bad());
    expect(existsSync(join(out, FAILED_REPORT))).toBe(true);
    const again = await packInto(good());
    expect(again).toMatchObject({ written: true, removedFailedReport: true });
    expect(readdirSync(out).sort()).toEqual(['_report.json', 'model.glb', 'parts.json']);
    // The console says that the old failure report went away, and names it.
    expect(outcomeLines(again, 'public/guides/demo')).toEqual([
      'Wrote model.glb, parts.json and _report.json to public/guides/demo',
      `Removed ${join('public/guides/demo', FAILED_REPORT)}: it was left by an earlier run that failed, and this run did not fail.`,
    ]);
    // A good run with nothing to clear away says nothing about it.
    const third = await packInto(good());
    expect(third.removedFailedReport).toBe(false);
    expect(outcomeLines(third, 'public/guides/demo')).toEqual(['Wrote model.glb, parts.json and _report.json to public/guides/demo']);
  });

  it('fails a file with nothing to draw instead of replacing the guide with an empty one', async () => {
    const out = join(work, 'out');
    await packInto(good());
    const before = bundle(out);
    // Only empty sub-assemblies: nothing is wrong with any part, there just are none.
    const hollow = writeRaw('hollow', { protos: [], nodes: [ROOT, { kind: 'assembly', parent: 0, name: 'SPARE-KIT' }] });
    const result = await packInto(hollow);
    expect(result.parts.parts).toEqual([]);
    expect(check(result, 'NO_PARTS').level).toBe('fail');
    expect(check(result, 'EMPTY_GEOMETRY').level).toBe('pass');
    expect(result.report.result).toBe('fail');
    expect(result).toMatchObject({ written: false, kept: ['model.glb', 'parts.json', '_report.json'] });
    expect(bundle(out)).toEqual(before);
    expect(existsSync(join(out, FAILED_REPORT))).toBe(true);
  });

  it('writes only the failing report when there was no guide before', async () => {
    const failed = await packInto(bad(), 'fresh');
    expect(failed).toMatchObject({ written: false, kept: [] });
    expect(readdirSync(join(work, 'fresh'))).toEqual(['_report.failed.json']);
    expect(outcomeLines(failed, 'fresh')[0]).toBe('The checks failed, so no guide was written to fresh.');
  });

  it('treats a run that ran out of time as a failure too', async () => {
    await packInto(good());
    const before = bundle(join(work, 'out'));
    const partial = writeRaw('partial', { protos: [{ mesh: tetrahedron(), name: 'WEDGE' }], nodes: [ROOT, { parent: 0, name: 'WEDGE', proto: 0 }, { parent: 0, name: 'LATER', proto: 1 }], complete: false });
    const result = await packInto(partial);
    expect(check(result, 'INCOMPLETE').level).toBe('fail');
    expect(result.written).toBe(false);
    expect(bundle(join(work, 'out'))).toEqual(before);
  });
});

describe('the blow-up', () => {
  // A tray (floor and four walls), a block standing in it and a lid on top, each a part in world millimetres.
  const tray = merged(slab(0, 0, 0, 100, 60, 2), slab(1, 1, 1, 3, 59, 30), slab(97, 1, 1, 99, 59, 30), slab(2, 1, 1, 98, 3, 30), slab(2, 57, 1, 98, 59, 30));
  const boxed = () =>
    writeRaw('boxed', {
      protos: [{ mesh: tray, name: 'TRAY' }, { mesh: slab(10, 10, 2, 50, 40, 20), name: 'BLOCK' }, { mesh: slab(0, 0, 30, 100, 60, 32), name: 'LID' }],
      nodes: [ROOT, { parent: 0, name: 'TRAY', proto: 0 }, { parent: 0, name: 'BLOCK', proto: 1 }, { parent: 0, name: 'LID', proto: 2 }],
    });

  it('gives every part its direction, layer and distance, in parts.json too', async () => {
    const result = await packInto(boxed());
    const [trayPart, block, lid] = result.parts.parts;
    expect(trayPart.explode).toEqual({ axis: [0, 0, 1], layer: 0, dist: 0, unit: null, source: 'auto' });
    expect(lid.explode).toMatchObject({ axis: [0, 0, 1], layer: 1, unit: null, source: 'auto' });
    expect(block.explode).toMatchObject({ axis: [0, 0, 1], layer: 2, unit: null, source: 'auto' });
    expect(lid.explode.dist + 30).toBeGreaterThan(block.explode.dist + 20);
    expect(block.explode.dist + 2).toBeGreaterThan(30);
    const written = JSON.parse(readFileSync(join(work, 'out', 'parts.json'), 'utf8'));
    expect(written.parts.map((p) => p.explode)).toEqual(result.parts.parts.map((p) => p.explode));
    expect(check(result, 'EXPLODE_FALLBACK')).toMatchObject({ level: 'pass', data: { ids: [], layers: 2, base: 'root#0/tray#0' } });
    expect(check(result, 'EXPLODE_SPREAD').level).toBe('pass');
    expect(result.seconds.explode).toBeGreaterThanOrEqual(0);
    // No hints were given, and the report says so and names the base that was picked.
    expect(check(result, 'EXPLODE_HINTS')).toMatchObject({ level: 'pass', data: { file: null } });
    expect(check(result, 'EXPLODE_BASE').message).toContain('is "TRAY" (root#0/tray#0)');
    expect(check(result, 'UP_SUSPECT').level).toBe('pass');
  });

  it('uses a hints file: what it declares is marked as declared by the author', async () => {
    const result = await packInto(boxed(), 'out', { hints: { base: ['root#0/tray#0'], units: [] }, hintsFile: join(work, 'boxed.hints.json') });
    expect(result.written).toBe(true);
    expect(result.parts.parts[0].explode).toEqual({ axis: [0, 0, 1], layer: 0, dist: 0, unit: null, source: 'author' });
    expect(result.parts.parts[1].explode.source).toBe('auto');
    expect(check(result, 'EXPLODE_HINTS')).toMatchObject({ level: 'pass', message: 'The hints file boxed.hints.json was used. It names 1 part as the base.' });
    expect(check(result, 'EXPLODE_BASE').message).toBe('The base is the 1 part named in the hints file: it stays put and everything else is taken off it.');
    expect(check(result, 'EXPLODE_BASE').level).toBe('pass');
  });

  it('warns, and still writes the guide, when the base named in the hints leaves out the floor and parts come off downwards', async () => {
    // A tub given as a floor and four walls, with a block in it. The hints name three of the walls only.
    const walls = [slab(0, 0, 2, 2, 60, 30), slab(98, 0, 2, 100, 60, 30), slab(2, 58, 2, 98, 60, 30), slab(2, 0, 2, 98, 2, 30)];
    const names = ['FLOOR', 'WALL-LEFT', 'WALL-RIGHT', 'WALL-REAR', 'WALL-FRONT', 'BLOCK'];
    const meshes = [slab(0, 0, 0, 100, 60, 2), ...walls, slab(10, 10, 2, 50, 40, 20)];
    const rawDir = writeRaw('tub', { protos: meshes.map((mesh, i) => ({ mesh, name: names[i] })), nodes: [ROOT, ...names.map((name, i) => ({ parent: 0, name, proto: i }))] });
    const threeWalls = ['wall-left', 'wall-right', 'wall-rear'].map((name) => `root#0/${name}#0`);
    const result = await packInto(rawDir, 'out-tub', { hints: { base: threeWalls, units: [] }, hintsFile: join(work, 'tub.hints.json') });
    expect(result.written).toBe(true);
    expect(result.report.result).toBe('warn');
    const base = check(result, 'EXPLODE_BASE');
    expect(base.level).toBe('warn');
    expect(base.message).toMatch(/^\d+ parts? comes? off downwards\. Check that the base named in the hints file includes the floor/);
    expect(base.data.ids).toContain('root#0/floor#0');
    expect(base.data).toMatchObject({ baseIds: threeWalls, source: 'author' });
    // With the whole tub named, nothing comes off downwards and nothing is said.
    const whole = await packInto(rawDir, 'out-tub-whole', { hints: { base: names.slice(0, 5).map((name) => `root#0/${name.toLowerCase()}#0`), units: [] }, hintsFile: join(work, 'tub.hints.json') });
    expect(check(whole, 'EXPLODE_BASE').level).toBe('pass');
    expect(whole.report.result).toBe('pass');
  });

  it('fails, and writes no guide, when the hints name a part that is not there', async () => {
    const result = await packInto(boxed(), 'out', { hints: { base: ['root#0/tary#0'], units: [] }, hintsFile: join(work, 'boxed.hints.json') });
    expect(result.report.result).toBe('fail');
    expect(result.written).toBe(false);
    expect(existsSync(join(work, 'out', 'parts.json'))).toBe(false);
    const failed = check(result, 'EXPLODE_HINTS');
    expect(failed.level).toBe('fail');
    expect(failed.message).toContain('"root#0/tary#0" (did you mean "root#0/tray#0"?)');
    expect(failed.data.unknownIds).toEqual(['root#0/tary#0']);
  });

  it('keeps the guide, with every part left in place, when the blow-up runs out of time', async () => {
    const result = await packInto(boxed(), 'out', { maxSeconds: 0 });
    expect(result.written).toBe(true);
    expect(result.report.result).toBe('warn');
    expect(result.parts.parts.every((p) => p.explode === undefined)).toBe(true);
    const late = check(result, 'EXPLODE_FALLBACK');
    expect(late.level).toBe('warn');
    expect(late.message).toContain('ran out of time (0 seconds were allowed)');
    expect(late.data).toEqual({ timedOut: true, maxSeconds: 0 });
    expect(check(result, 'EXPLODE_SPREAD')).toBe(undefined);
    const written = JSON.parse(readFileSync(join(work, 'out', 'parts.json'), 'utf8'));
    expect(written.parts.some((p) => 'explode' in p)).toBe(false);
    // A wrong hint is still reported when the analysis did not finish.
    const both = await packInto(boxed(), 'late', { maxSeconds: 0, hints: { base: ['root#0/tary#0'], units: [] } });
    expect(check(both, 'EXPLODE_HINTS').level).toBe('fail');
    expect(both.written).toBe(false);
  });

  it('warns, with its id, about a part that is boxed in on every side and was lifted straight up', async () => {
    // A tunnel closed at both ends and on top, with a drawer inside: no straight way out.
    const tunnel = merged(slab(0, 0, 0, 60, 80, 2), slab(1, 1, 1, 3, 79, 31), slab(57, 1, 1, 59, 79, 31), slab(2, 77, 1, 58, 79, 31), slab(0, 0, 30, 60, 80, 32), slab(2, 1, 1, 58, 3, 31));
    const result = await packInto(
      writeRaw('tunnel', { protos: [{ mesh: tunnel, name: 'TUNNEL' }, { mesh: slab(10, 10, 2, 50, 60, 20), name: 'INSERT' }], nodes: [ROOT, { parent: 0, name: 'TUNNEL', proto: 0 }, { parent: 0, name: 'INSERT', proto: 1 }] }),
    );
    expect(result.written).toBe(true);
    expect(result.report.result).toBe('warn');
    const boxedIn = check(result, 'EXPLODE_FALLBACK');
    expect(boxedIn.level).toBe('warn');
    expect(boxedIn.message).toMatch(/^1 part is boxed in/);
    expect(boxedIn.data.ids).toEqual(['root#0/insert#0']);
    expect(result.parts.parts[1].explode).toMatchObject({ axis: [0, 0, 1], layer: 1 });
    expect(result.parts.parts[1].explode.dist).toBeGreaterThan(0);
  });
});

describe('up and front options', () => {
  const ok = (up, front) => () => checkOptions({ id: 'demo', up, front });

  it('rejects a front that points along the up direction, and says which directions would do', () => {
    expect(ok('+Y', '-Y')).toThrow('--front -Y points along the up direction (--up +Y), so the model would have no front. Pick a sideways direction instead: -X, +X, -Z, +Z.');
    expect(ok('+Y', '+Y')).toThrow(/points along the up direction/);
    expect(ok('+Z', '+Z')).toThrow(/Pick a sideways direction instead: -Y, \+Y, -X, \+X\./);
    expect(ok('+Z', '-Z')).toThrow(/points along the up direction/);
  });

  it('accepts every sideways front, and still rejects unknown values', () => {
    for (const front of ['-Y', '+Y', '-X', '+X']) expect(ok('+Z', front)).not.toThrow();
    for (const front of ['-Z', '+Z', '-X', '+X']) expect(ok('+Y', front)).not.toThrow();
    expect(ok('+X', '-Y')).toThrow('--up must be one of +Z, +Y (got "+X")');
    expect(ok('+Z', 'front')).toThrow(/--front must be one of/);
    expect(() => checkOptions({ id: 'Demo 1', up: '+Z', front: '-Y' })).toThrow(/--id must be lower-case/);
  });

  it('defaults the front to suit the up axis, so "--up +Y" on its own works', () => {
    expect(defaultFront('+Z')).toBe('-Y');
    expect(defaultFront('+Y')).toBe('+Z');
    expect(withDefaults({ id: 'demo' })).toEqual({ id: 'demo', up: '+Z', front: '-Y' });
    expect(withDefaults({ id: 'demo', up: '+Y' })).toEqual({ id: 'demo', up: '+Y', front: '+Z' });
    expect(withDefaults({ id: 'demo', up: '+Y', front: '-X' })).toEqual({ id: 'demo', up: '+Y', front: '-X' });
    expect(() => checkOptions(withDefaults({ id: 'demo', up: '+Y' }))).not.toThrow();
    expect(() => checkOptions(withDefaults({ id: 'demo', up: '+Y', front: '-Y' }))).toThrow(/points along the up direction/);
  });

  it('says which way is up and which side is the front, and how to change the front', () => {
    expect(directionLine(withDefaults({ id: 'demo' }), {})).toBe(
      'Up is +Z (the default) and the front faces -Y (the default). The FRONT label on the floor of the viewer goes on that side. If it is on the wrong side, convert again with --front and one of -Y, +Y, -X, +X.',
    );
    const given = { up: '+Y', front: '-X' };
    expect(directionLine(withDefaults({ id: 'demo', ...given }), given)).toBe(
      'Up is +Y and the front faces -X. The FRONT label on the floor of the viewer goes on that side. If it is on the wrong side, convert again with --front and one of -X, +X, -Z, +Z.',
    );
  });

  it('writes the defaulted front into parts.json, and refuses a bad pair before reading anything', async () => {
    const rawDir = writeRaw('raw', { protos: [{ mesh: tetrahedron(), name: 'WEDGE' }], nodes: [ROOT, { parent: 0, name: 'WEDGE', proto: 0 }] });
    const result = await packInto(rawDir, 'out', { up: '+Y' });
    expect(result.parts).toMatchObject({ up: '+Y', front: '+Z' });
    await expect(pack({ rawDir: join(work, 'nowhere'), outDir: join(work, 'out2'), id: 'demo', up: '+Y', front: '+Y' })).rejects.toThrow(/points along the up direction/);
    expect(existsSync(join(work, 'out2'))).toBe(false);
  });
});
