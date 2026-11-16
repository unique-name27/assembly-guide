// Runs the authored checks on the converted stand-in bundle, then breaks the bundle in memory one
// way at a time to prove each check can fail. Skipped when the bundle has not been converted yet
// (node tools/convert/convert.mjs fixtures/standin-4u/standin-4u.step --id standin-4u).

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LEAF_BOX_TOLERANCE_MM, authoredChecks, pairAuthoredLeaves } from './check_authored.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PARTS = join(ROOT, 'public', 'guides', 'standin-4u', 'parts.json');
const AUTHORED = join(ROOT, 'fixtures', 'standin-4u', 'authored.json');
const ready = existsSync(PARTS) && existsSync(AUTHORED);

const load = () => ({ file: JSON.parse(readFileSync(PARTS, 'utf8')), authored: JSON.parse(readFileSync(AUTHORED, 'utf8')) });

/** Labels of the checks that fail after `damage` has been applied to a fresh copy of the bundle. */
function failuresAfter(damage) {
  const { file, authored } = load();
  damage(file);
  return authoredChecks(file, authored).filter((result) => !result.ok).map((result) => result.label);
}

const partNamed = (file, name) => file.parts.find((p) => p.name === name);
const partPlaced = (file, inst) => file.parts.find((p) => p.inst === inst);
const transposed = (m) => [m[0], m[4], m[8], m[3], m[1], m[5], m[9], m[7], m[2], m[6], m[10], m[11]];

const PAIRS = 'every part pairs with one authored placement (same names from the root down)';
const PLACEMENT = 'every placement equals the authored placement (a mirrored part: with its first column negated)';
const LEAF_BOX = `every part's box equals the authored box of the placed exact solid within ${LEAF_BOX_TOLERANCE_MM} mm`;

describe.skipIf(!ready)('authoredChecks on the stand-in bundle', () => {
  it('passes the bundle as converted', () => {
    const { file, authored } = load();
    const results = authoredChecks(file, authored);
    expect(results.filter((result) => !result.ok)).toEqual([]);
    expect(results.length).toBeGreaterThan(30);
    expect(results.map((result) => result.label)).toEqual(expect.arrayContaining([PAIRS, PLACEMENT, LEAF_BOX]));
  });

  it('notices a missing part', () => {
    const failed = failuresAfter((file) => file.parts.pop());
    expect(failed).toContain('part count equals authored.leafCount');
    expect(failed).toContain('per product name, the part count equals authored.byProductName');
    expect(failed).toContain(PAIRS);
  });

  it('notices a wrong mirrored flag', () => {
    expect(failuresAfter((file) => (partNamed(file, 'TOP-LID').mirrored = true))).toEqual(['exactly the authored occurrences are mirrored']);
    expect(failuresAfter((file) => file.parts.forEach((p) => (p.mirrored = false)))).toEqual(['exactly the authored occurrences are mirrored']);
  });

  it('notices swapped axes through the orientation tab', () => {
    const failed = failuresAfter((file) => {
      const tab = partNamed(file, 'ORIENTATION-TAB');
      tab.bbox = tab.bbox.map(([x, y, z]) => [y, x, z]);
    });
    expect(failed).toEqual(['ORIENTATION-TAB sits at authored.orientationTab.centre within 1 mm', LEAF_BOX]);
  });

  it('notices an envelope that is off by more than 2 mm', () => {
    expect(failuresAfter((file) => (file.bbox[1][2] += 2.5))).toEqual(['overall bbox equals authored.envelope within 2 mm']);
    expect(failuresAfter((file) => (file.bbox[1][2] += 1.5))).toEqual([]);
  });

  it('notices wrong classes', () => {
    expect(failuresAfter((file) => (partNamed(file, 'DRIVE-CAGE').class = 'module'))).toEqual(['cages are class "sheet"']);
    expect(failuresAfter((file) => (partNamed(file, 'CABLE-FAN-HARNESS').class = 'module'))).toEqual(['cables are class "cable"', 'cable "fan-harness" is in the bundle as one "cable" part']);
    expect(failuresAfter((file) => (partNamed(file, 'GPU-SHROUD').class = 'plastic'))).toEqual(['GPU module parts are class "module" (the GPU board itself is "pcb")']);
  });

  it('notices a screw or GPU part that stopped sharing its geometry', () => {
    expect(failuresAfter((file) => (partNamed(file, 'MS-0304-ZN_SCREW-M3X4').g = 'g9999'))).toEqual([
      'distinct part shapes equal authored.protoCount',
      'the 42 "MS-0304-ZN_SCREW-M3X4" parts share one geometry key',
    ]);
    expect(failuresAfter((file) => (partNamed(file, 'GPU-PCB').g = 'g9999'))).toEqual([
      'distinct part shapes equal authored.protoCount',
      'the 8 GPU modules share one geometry key for "GPU-PCB"',
    ]);
  });

  it('notices a darkened colour, a lost part number, an invented instance name and a duplicate id', () => {
    expect(failuresAfter((file) => (partNamed(file, 'ORIENTATION-TAB').colour = '#ce2c03'))).toEqual(['every colour equals authored.colourByProductName']);
    expect(failuresAfter((file) => (partNamed(file, 'PK8071305072902_CPU').pn = null))).toEqual(['the part number is the text before "_" in the product name, and null without one']);
    // An invented instance name also changes the names on the way down from the root, so the part no longer pairs.
    expect(failuresAfter((file) => (partNamed(file, 'M321R8GA0BB0-CQKZJ_DIMM-64GB').inst = '73'))).toEqual(['occurrences without an instance name equal authored.unnamedInstanceCount', PAIRS]);
    // (Two parts that no fastener rides with: a host is named by its id.)
    expect(failuresAfter((file) => (partPlaced(file, 'handle-right').id = partPlaced(file, 'handle-left').id))).toEqual(['ids are unique']);
  });

  it('notices an unnamed part whose id does not say so', () => {
    const failed = failuresAfter((file) => {
      const unnamed = file.parts.find((p) => p.name === null);
      unnamed.id = unnamed.id.replace('unnamed-', 'part-');
    });
    expect(failed).toEqual(['every part without a name has an id segment starting "unnamed-"']);
  });
});

describe.skipIf(!ready)('the tilted sub-assembly catches placement bugs', () => {
  it('is there: a sub-assembly at a non-90-degree angle whose parts are themselves turned inside it', () => {
    const { file, authored } = load();
    expect(authored.tiltedGroups).toEqual(['air-duct']);
    const group = file.groups.find((g) => g.inst === 'air-duct');
    const inside = file.parts.filter((p) => p.parent === group.id);
    expect(inside.map((p) => p.inst)).toEqual(['duct-mount', 'duct-vane', 'duct-screw-0', 'duct-screw-1']);
    // Not one of these rotation blocks is symmetric, so a transpose is never the same matrix,
    // and the three children differ from the mount (the group's own placement) by their own turn.
    for (const part of inside) expect(Math.abs(part.m[1] - part.m[4])).toBeGreaterThan(0.1);
    const blocks = new Set(inside.map((p) => [p.m[0], p.m[1], p.m[4], p.m[5]].join(',')));
    expect(blocks.size).toBe(4);
  });

  it('notices a transposed rotation', () => {
    for (const inst of ['duct-mount', 'duct-vane', 'duct-screw-1']) {
      expect(failuresAfter((file) => (partPlaced(file, inst).m = transposed(partPlaced(file, inst).m)))).toEqual([PLACEMENT]);
    }
  });

  it('notices parent and child multiplied the wrong way round', () => {
    // The vane sits in the duct as  duct · vaneInDuct.  The mount is placed at the duct's own
    // origin, so its matrix IS the duct's; from the two, rebuild the product the other way round.
    const failed = failuresAfter((file) => {
      const duct = partPlaced(file, 'duct-mount').m;
      const vane = partPlaced(file, 'duct-vane');
      const rows = (m) => [m.slice(0, 4), m.slice(4, 8), m.slice(8, 12), [0, 0, 0, 1]];
      const times = (a, b) => a.map((row) => [0, 1, 2, 3].map((c) => row.reduce((sum, v, k) => sum + v * b[k][c], 0)));
      const rigidInverse = (m) => {
        const r = rows(m);
        const t = [0, 1, 2].map((k) => -(r[0][k] * r[0][3] + r[1][k] * r[1][3] + r[2][k] * r[2][3]));
        return [[r[0][0], r[1][0], r[2][0], t[0]], [r[0][1], r[1][1], r[2][1], t[1]], [r[0][2], r[1][2], r[2][2], t[2]], [0, 0, 0, 1]];
      };
      const vaneInDuct = times(rigidInverse(duct), rows(vane.m));
      vane.m = times(vaneInDuct, rows(duct)).slice(0, 3).flat();
    });
    expect(failed).toEqual([PLACEMENT]);
  });

  it('notices a box that is the geometry box moved by m instead of the true bounds', () => {
    const failed = failuresAfter((file) => {
      const mount = partPlaced(file, 'duct-mount');
      const geo = file.geos.find((g) => g.g === mount.g);
      const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => {
        const p = [geo.bbox[c & 1][0], geo.bbox[(c >> 1) & 1][1], geo.bbox[(c >> 2) & 1][2]];
        return [0, 1, 2].map((r) => mount.m[r * 4] * p[0] + mount.m[r * 4 + 1] * p[1] + mount.m[r * 4 + 2] * p[2] + mount.m[r * 4 + 3]);
      });
      mount.bbox = [[0, 1, 2].map((k) => Math.min(...corners.map((p) => p[k]))), [0, 1, 2].map((k) => Math.max(...corners.map((p) => p[k])))];
    });
    expect(failed).toEqual([LEAF_BOX]);
  });

  it('notices a placement colour that fell back to the colour of the part', () => {
    const { file, authored } = load();
    expect(authored.colourByInstance).toEqual({ 'duct-screw-1': '#2a2a2e' });
    expect(partPlaced(file, 'duct-screw-1').colour).toBe('#2a2a2e');
    expect(partPlaced(file, 'duct-screw-0').colour).toBe(authored.colourByProductName['MS-0304-ZN_SCREW-M3X4']);
    expect(failuresAfter((f) => (partPlaced(f, 'duct-screw-1').colour = authored.colourByProductName['MS-0304-ZN_SCREW-M3X4']))).toEqual(['every colour equals authored.colourByProductName']);
    // ... and one that spread to every placement of the part.
    expect(failuresAfter((f) => f.parts.filter((p) => p.name === 'MS-0304-ZN_SCREW-M3X4').forEach((p) => (p.colour = '#2a2a2e')))).toEqual(['every colour equals authored.colourByProductName']);
  });

  describe('the blow-up against authored.leaving', () => {
    const DATA = 'every part has blow-up data to compare with authored.leaving';
    const BASE = 'the base is "CHASSIS-TUB" and nothing else';
    const DIRECTION = 'every part leaves in its authored direction (screws and standoffs: along their own axis as placed; a screw set at an angle: ending above its own hole, along its own axis)';
    const ORDER = 'parts come off in the authored order: lid before what is under it, what stands on a part before that part';
    const SCREWS = 'every screw comes off before the part it holds down';
    const HOSTS = 'every fastener names as its host the part it holds down and rides with, comes clear of it along its own axis, head first, and a fastener that rides with nothing names none';
    const UNITS = 'exactly the authored sub-assemblies and declared sets of parts move as one piece, and every other group comes apart';

    it('is checked: direction, order, screws, base and units', () => {
      const { file, authored } = load();
      const labels = authoredChecks(file, authored).map((result) => result.label);
      for (const label of [DATA, BASE, DIRECTION, ORDER, SCREWS, HOSTS, UNITS]) expect(labels).toContain(label);
      const hosts = authoredChecks(file, authored).find((result) => result.label === HOSTS);
      expect(hosts.detail).toBe('36 fasteners ride with duct-vane, fan-cage, lid, mainboard-pcb; 15 stay over their holes and name no host');
      const direction = authoredChecks(file, authored).find((result) => result.label === DIRECTION);
      expect(direction.detail).toBe('142 parts, 51 of them along their own axis, 2 of those at an angle, 2 of those checked from their hole in the part they fasten');
      const units = authoredChecks(file, authored).find((result) => result.label === UNITS);
      expect(units.detail).toBe('8 units named 900-21010-0040_GPU-MODULE; 1 declared set(s) of parts, marked as declared by the author');
    });

    it('notices a tilted screw that does not end above its own hole in the part it fastens', () => {
      // Further along the same line: it no longer hangs over its hole, along its own axis.
      expect(failuresAfter((f) => (partPlaced(f, 'duct-screw-0').explode.dist += 60))).toEqual([DIRECTION, HOSTS]);
      // Not as far as the vane rises: it would end up under its hole.
      expect(failuresAfter((f) => (partPlaced(f, 'duct-screw-1').explode.dist -= 60))).toEqual([DIRECTION, HOSTS]);
    });

    it('knows which part every screw rides with: the lid screws the lid, the cage screws nothing', () => {
      const { file } = load();
      const hostOf = (inst) => partPlaced(file, inst).explode.host;
      // Screws are placed in this order: 16 in the lid, 9 in the mainboard, 6 in the drive cage, 9 in the fan cage.
      expect(hostOf('screw-00')).toBe(partPlaced(file, 'lid').id);
      expect(hostOf('screw-16')).toBe(partPlaced(file, 'mainboard-pcb').id);
      expect(hostOf('screw-31')).toBe(partPlaced(file, 'fan-cage').id);
      expect(hostOf('duct-screw-0')).toBe(partPlaced(file, 'duct-vane').id);
      // The drive cage is pulled out forwards; its screws came out upwards and stay over their holes.
      expect(partPlaced(file, 'drive-cage').explode.axis).toEqual([0, -1, 0]);
      expect(hostOf('screw-25')).toBe(null);
      // A standoff holds nothing down.
      expect(file.parts.filter((p) => p.name === 'STANDOFF-M3X8').map((p) => p.explode.host)).toEqual(new Array(9).fill(null));
      // No other part says anything about a host.
      expect(file.parts.filter((p) => p.class !== 'fastener' && 'host' in p.explode)).toEqual([]);
    });

    it('notices a missing, a wrong and an uncalled-for host', () => {
      expect(failuresAfter((f) => (partPlaced(f, 'screw-00').explode.host = null))).toEqual([HOSTS]);
      expect(failuresAfter((f) => delete partPlaced(f, 'screw-00').explode.host)).toEqual([HOSTS]);
      expect(failuresAfter((f) => (partPlaced(f, 'screw-00').explode.host = partPlaced(f, 'fan-cage').id))).toEqual([HOSTS]);
      // The mount is also held by the duct screws, but the vane comes away first.
      expect(failuresAfter((f) => (partPlaced(f, 'duct-screw-1').explode.host = partPlaced(f, 'duct-mount').id))).toEqual([HOSTS]);
      expect(failuresAfter((f) => (partPlaced(f, 'screw-25').explode.host = partPlaced(f, 'drive-cage').id))).toEqual([HOSTS]);
      expect(failuresAfter((f) => (f.parts.find((p) => p.name === 'STANDOFF-M3X8').explode.host = partPlaced(f, 'mainboard-pcb').id))).toEqual([HOSTS]);
      expect(failuresAfter((f) => (partPlaced(f, 'lid').explode.host = null))).toEqual([HOSTS]);
    });

    it('notices a soldered part that comes off the mainboard, and a declared unit that lost its mark', () => {
      const { file, authored } = load();
      const board = partPlaced(file, 'mainboard-pcb');
      for (const inst of ['mainboard-pcb', 'socket-0', 'socket-1', 'dimm-slots-a', 'dimm-slots-b']) expect(partPlaced(file, inst).explode).toEqual(board.explode);
      expect(board.explode).toMatchObject({ unit: board.id, source: 'author' });
      expect(authored.leaving.rigidPartSets).toEqual([['mainboard-pcb', 'socket-0', 'socket-1', 'dimm-slots-a', 'dimm-slots-b']]);
      expect(failuresAfter((f) => (partPlaced(f, 'socket-1').explode.unit = null))).toEqual([UNITS]);
      expect(failuresAfter((f) => (partPlaced(f, 'dimm-slots-a').explode.source = 'auto'))).toEqual([UNITS]);
      expect(failuresAfter((f) => (partPlaced(f, 'cpu-0').explode.unit = partPlaced(f, 'mainboard-pcb').id))).toEqual([UNITS]);
      // The CPUs and memory still come off one by one, before the board.
      expect(failuresAfter((f) => (partPlaced(f, 'cpu-1').explode.layer = partPlaced(f, 'mainboard-pcb').explode.layer))).toEqual([ORDER]);
    });

    it('notices a part that leaves the wrong way', () => {
      expect(failuresAfter((f) => (partPlaced(f, 'psu-2').explode.axis = [0, 0, 1]))).toEqual([DIRECTION]);
      expect(failuresAfter((f) => (partPlaced(f, 'rail-right').explode.axis = [-1, 0, 0]))).toEqual([DIRECTION]);
      expect(failuresAfter((f) => (partPlaced(f, 'bezel').explode.axis = [0, 0, 1]))).toEqual([DIRECTION]);
    });

    it('notices a screw that does not leave along its own axis, the tilted ones included', () => {
      expect(failuresAfter((f) => (partPlaced(f, 'duct-screw-0').explode.axis = [0, 0, 1]))).toEqual([DIRECTION, HOSTS]);
      expect(failuresAfter((f) => (partPlaced(f, 'screw-07').explode.axis = [0, 0, -1]))).toEqual([DIRECTION, HOSTS]);
    });

    it('notices parts that come off in the wrong order', () => {
      expect(failuresAfter((f) => (partPlaced(f, 'lid').explode.layer = 9))).toEqual([ORDER]);
      // One mainboard screw sits under the air shroud and leaves in layer 4: later than a host in layer 3.
      expect(failuresAfter((f) => (partPlaced(f, 'mainboard-pcb').explode.layer = 3))).toEqual([ORDER, SCREWS, HOSTS]);
      expect(failuresAfter((f) => (partPlaced(f, 'screw-00').explode.layer = 2))).toEqual([SCREWS]);
    });

    it('notices a GPU module that comes apart, and a one-off group that moves as one piece', () => {
      expect(failuresAfter((f) => (f.parts.find((p) => p.name === 'GPU-SHROUD').explode.unit = null))).toEqual([UNITS]);
      expect(failuresAfter((f) => (partPlaced(f, 'fan-3').explode.unit = partPlaced(f, 'fan-3').parent))).toEqual([UNITS]);
    });

    it('notices a wrong base and missing blow-up data', () => {
      expect(failuresAfter((f) => (partPlaced(f, 'lid').explode.layer = 0))).toContain(BASE);
      expect(failuresAfter((f) => delete partPlaced(f, 'fan-0').explode)).toEqual([DATA]);
    });
  });

  it('pairs parts that share every name (the 16 unnamed DIMM placements) one to one', () => {
    const { file, authored } = load();
    const { pairs, problems } = pairAuthoredLeaves(file, authored);
    expect(problems).toEqual([]);
    expect(pairs.size).toBe(file.parts.length);
    expect(new Set(pairs.values()).size).toBe(file.parts.length);
  });
});
