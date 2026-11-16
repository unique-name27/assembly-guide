// The blow-up analysis on the converted stand-in and spike bundles themselves: the analysis run
// again on what was published gives what was published, the hints file does what it says, no
// part passes through another on its way out (rays on the meshes, pathcheck.mjs), fasteners name
// the part they ride with, the lid is lifted clear of the GPUs, and the checks on the up
// direction and on parts that come off downwards stay quiet for both bundles and speak up when
// the stand-in is analysed lying on its side. Skipped when the bundles have not been converted yet.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { EXPLODE, explodeAnalysis } from './explode.mjs';
import { decodeGlb } from './glb.mjs';
import { parseHints } from './hints.mjs';
import { findingLine, passThroughs } from './pathcheck.mjs';
import { buildReport } from './report.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const STANDIN = join(ROOT, 'public', 'guides', 'standin-4u');
const SPIKE = join(ROOT, 'public', 'guides', 'spike');
const HINTS = join(ROOT, 'fixtures', 'standin-4u', 'standin-4u.hints.json');
const ready = [join(STANDIN, 'parts.json'), join(STANDIN, 'model.glb'), join(SPIKE, 'parts.json'), join(SPIKE, 'model.glb'), HINTS].every((path) => existsSync(path));
const SLOW = 120_000; // the stand-in takes a few seconds; leave room on a busy machine

async function load(dir) {
  const file = JSON.parse(readFileSync(join(dir, 'parts.json'), 'utf8'));
  const { geometries } = await decodeGlb(readFileSync(join(dir, 'model.glb')));
  // The analysis is given the parts as the packer has them: without their blow-up data.
  const parts = file.parts.map(({ explode, ...part }) => part);
  return { file, parts, geometries };
}

/** One check of the report for an analysis of `bundle` with `up`: the one on the up direction when no code is given. */
function upCheck(bundle, info, up, code = 'UP_SUSPECT') {
  const { file, parts } = bundle;
  const report = buildReport({
    id: file.id,
    complete: true,
    shapes: { done: 1, total: 1 },
    pendingIds: [],
    emptyIds: [],
    assemblyDiagonal: 900,
    assemblySize: file.bbox[1].map((max, k) => max - file.bbox[0][k]),
    parts,
    geos: [],
    duplicateIds: [],
    glbBytes: 1,
    explode: info,
    up,
  });
  return report.checks.find((check) => check.code === code);
}

describe.skipIf(!ready)('the blow-up of the converted stand-in', () => {
  let standin;
  let hints;
  let again;
  beforeAll(async () => {
    standin = await load(STANDIN);
    hints = parseHints(readFileSync(HINTS, 'utf8'));
    again = explodeAnalysis({ parts: standin.parts, groups: standin.file.groups, geometries: standin.geometries, up: standin.file.up, hints });
  }, SLOW);

  it('comes out the same when the analysis is run again on the bundle, with the hints file', () => {
    for (const part of standin.file.parts) expect([part.id, again.byId.get(part.id)]).toEqual([part.id, part.explode]);
    expect(again.info.hints).toEqual({ unknownIds: [], problems: [] });
  });

  it('needs neither the straight-up fallback nor the lip allowance: nothing sits under a lid flange any more', () => {
    expect(again.info.fallbackIds).toEqual([]);
    expect(again.info.lipIds).toEqual([]);
    expect(again.info.baseIds).toEqual(['standin-4u#0/chassis#0']);
    expect(again.info.baseSource).toBe('auto');
  });

  it('keeps the mainboard and what is soldered to it in one piece because the hints say so, and only then', () => {
    const board = 'standin-4u#0/mainboard#0/mainboard-pcb#0';
    const soldered = ['socket-0', 'socket-1', 'dimm-slots-a', 'dimm-slots-b'].map((name) => `standin-4u#0/mainboard#0/${name}#0`);
    expect(hints.units).toEqual([[board, ...soldered]]);
    for (const id of soldered) expect(again.byId.get(id)).toEqual(again.byId.get(board));
    expect(again.byId.get(board)).toMatchObject({ unit: board, source: 'author' });
    expect(again.info.declaredUnits).toBe(1);
    expect(again.info.units).toBe(9);

    const bare = explodeAnalysis({ parts: standin.parts, groups: standin.file.groups, geometries: standin.geometries, up: standin.file.up });
    expect(bare.info.units).toBe(8);
    expect(bare.byId.get(board)).toMatchObject({ unit: null, source: 'auto' });
    for (const id of soldered) expect(bare.byId.get(id).layer).toBeLessThan(bare.byId.get(board).layer);
  }, SLOW);

  const placed = (inst) => standin.file.parts.find((part) => part.inst === inst);
  const blownBox = (part) => part.bbox.map((corner) => corner.map((v, k) => v + part.explode.axis[k] * part.explode.dist));

  it('lets the two GPU power cables ride with the GPU baseboard they run under and are plugged into: same layer, same travel', () => {
    const board = placed('gpu-baseboard').explode;
    for (const inst of ['gpu-power-0', 'gpu-power-1']) {
      const cable = placed(inst);
      // Most of the cable lies under the board.
      expect(cable.bbox[0][2]).toBeLessThan(placed('gpu-baseboard').bbox[0][2]);
      expect(cable.explode).toMatchObject({ axis: board.axis, layer: board.layer, dist: board.dist, unit: null });
    }
    // The GPUs above them no longer have to clear a cable hanging over the board.
    const gpu = standin.file.parts.find((part) => part.name === 'GPU-PCB');
    expect(blownBox(gpu)[0][2] - blownBox(placed('gpu-baseboard'))[1][2]).toBeCloseTo(again.info.gap, 1);
  });

  it('lets no part pass through another on its way out, by rays on the meshes: not through the base, a part still in place, one that leaves with it or one that left before', () => {
    const { findings, pairs, rays } = passThroughs(standin.file, standin.geometries);
    expect(findings.map(findingLine)).toEqual([]);
    expect(pairs).toBeGreaterThan(300);
    expect(rays).toBeGreaterThan(1_000_000);
    // The proof can fail. Sent 100 mm further than the board, a power cable rises through it ...
    const broken = structuredClone(standin.file);
    broken.parts.find((part) => part.inst === 'gpu-power-0').explode.dist += 100;
    const sameLayer = passThroughs(broken, standin.geometries, { kinds: ['same'] }).findings;
    expect(sameLayer.map((finding) => [finding.moving, finding.other].sort())).toEqual([[placed('gpu-baseboard').id, placed('gpu-power-0').id].sort()]);
    // ... and a tilted duct screw sent out along its stored line in one go, without its host, clips its hole.
    const hostless = structuredClone(standin.file);
    hostless.parts.find((part) => part.inst === 'duct-screw-0').explode.host = null;
    expect(passThroughs(hostless, standin.geometries, { kinds: ['later'] }).findings.map((finding) => finding.moving)).toEqual(new Array(2).fill(placed('duct-screw-0').id));
  }, SLOW);

  it('needs only two kinds of parts to keep pace inside a layer: a fastener riding with its host, and the power cables with the baseboard', () => {
    // Everything else in a layer may set off at any moment of that layer (a viewer staggers them): each
    // part can make its whole move while any other part of the layer still waits or has already arrived.
    const { findings } = passThroughs(standin.file, standin.geometries, { kinds: ['apart'] });
    const found = [...new Set(findings.map((finding) => [finding.moving, finding.other].sort().join(' + ')))].sort();
    const riding = standin.file.parts.filter((part) => part.explode.host).map((part) => [part.id, part.explode.host]);
    const plugged = ['gpu-power-0', 'gpu-power-1'].map((inst) => [placed(inst).id, placed('gpu-baseboard').id]);
    expect(found).toEqual([...riding, ...plugged].map((pair) => pair.sort().join(' + ')).sort());
    expect(found).toHaveLength(38);
  }, SLOW);

  it('names the part every fastener rides with, and takes the fastener clear of its hole along its own axis first', () => {
    const fasteners = standin.file.parts.filter((part) => part.class === 'fastener');
    const hosted = fasteners.filter((part) => part.explode.host !== null);
    expect(fasteners).toHaveLength(51);
    expect(hosted).toHaveLength(36);
    expect([...new Set(hosted.map((part) => standin.file.parts.find((p) => p.id === part.explode.host).inst))].sort()).toEqual(['duct-vane', 'fan-cage', 'lid', 'mainboard-pcb']);
    const hover = EXPLODE.hoverGapShare * again.info.gap;
    for (const part of hosted) {
      const host = standin.file.parts.find((p) => p.id === part.explode.host).explode;
      expect(part.explode.layer).toBeLessThan(host.layer);
      // Its own travel less the host's: its own length (6 mm) plus the hover, along the way its head points.
      const clear = part.explode.axis.map((c, k) => c * part.explode.dist - host.axis[k] * host.dist);
      expect(Math.hypot(...clear)).toBeCloseTo(6 + hover, 2);
      const own = [part.m[2], part.m[6], part.m[10]]; // the screw is built head up: its own Z, as placed
      clear.forEach((c, k) => expect(c / Math.hypot(...clear)).toBeCloseTo(own[k], 3));
    }
    // The 16 lid screws end just above the lid, wherever the lid ends.
    const lid = placed('lid');
    for (const screw of hosted.filter((part) => part.explode.host === lid.id)) expect(blownBox(screw)[0][2] - blownBox(lid)[1][2]).toBeCloseTo(hover + 2, 1);
    expect(hosted.filter((part) => part.explode.host === lid.id)).toHaveLength(16);
  });

  it('lifts the lid, a cover, well clear of the row of GPUs under it, and stays within the size aim', () => {
    expect(again.info.coverIds).toEqual([placed('lid').id]);
    const lid = placed('lid');
    const wanted = Math.tan((EXPLODE.coverView * Math.PI) / 180) * Math.min(lid.bbox[1][0] - lid.bbox[0][0], lid.bbox[1][1] - lid.bbox[0][1]);
    expect(again.info.coverAir).toBeCloseTo(wanted, 2);
    const gpuTop = Math.max(...standin.file.parts.filter((part) => /gpu-\d/.test(part.explode.unit ?? '')).map((part) => blownBox(part)[1][2]));
    expect(blownBox(lid)[0][2] - gpuTop).toBeCloseTo(wanted, 1);
    expect(wanted).toBeGreaterThan(350);
    // The widest gap was kept, and the whole blow-up is no taller than the aim allows.
    expect(again.info.gapScale).toBe(EXPLODE.gapScales[0]);
    expect(again.info.blownSize[2]).toBeLessThanOrEqual(EXPLODE.wholeAim * 800);
  });

  it('has no part that comes off downwards, so nothing is said about the floor', () => {
    expect(again.info.leaving.downIds).toEqual([]);
    expect(upCheck(standin, again.info, standin.file.up, 'EXPLODE_BASE').level).toBe('pass');
    // Standing on its head, most of it would come off downwards, and the report would say so.
    const turned = { ...again.info, leaving: { ...again.info.leaving, downIds: standin.file.parts.filter((part) => part.explode.axis[2] === 1 && part.class !== 'fastener').map((part) => part.id) } };
    const check = upCheck(standin, turned, standin.file.up, 'EXPLODE_BASE');
    expect(check.level).toBe('warn');
    expect(check.message).toMatch(/^\d+ parts come off downwards\. The base was picked automatically \("CHASSIS-TUB"/);
  });

  it('no longer sends the backplane data cable further than anything else that is lifted', () => {
    const lifted = standin.file.parts.filter((part) => part.explode.axis[2] === 1 && part.class !== 'fastener');
    const cable = lifted.find((part) => part.inst === 'backplane-data');
    const further = lifted.filter((part) => part.explode.dist > cable.explode.dist);
    expect(further.length).toBeGreaterThan(20);
    // It ends above the drive backplane it is plugged into, below the fans it never touched.
    const top = (inst) => {
      const part = standin.file.parts.find((p) => p.inst === inst);
      return part.bbox[1][2] + part.explode.dist;
    };
    expect(top('backplane-data')).toBeGreaterThan(top('drive-backplane'));
    expect(top('backplane-data')).toBeLessThan(top('fan-0'));
  });

  it('ends the two tilted air-duct screws just above their own holes in the vane, where the vane ends up', () => {
    const vane = standin.file.parts.find((part) => part.inst === 'duct-vane');
    const blownVane = [vane.bbox[0].map((v, k) => v + vane.explode.axis[k] * vane.explode.dist), vane.bbox[1].map((v, k) => v + vane.explode.axis[k] * vane.explode.dist)];
    for (const inst of ['duct-screw-0', 'duct-screw-1']) {
      const screw = standin.file.parts.find((part) => part.inst === inst);
      const centre = screw.bbox[0].map((v, k) => (v + screw.bbox[1][k]) / 2 + screw.explode.axis[k] * screw.explode.dist);
      // Inside the outline of the moved vane (it used to hang 100 mm in front of it), within 40 mm of its foot.
      for (const k of [0, 1]) {
        expect(centre[k]).toBeGreaterThan(blownVane[0][k]);
        expect(centre[k]).toBeLessThan(blownVane[1][k]);
      }
      expect(centre[2]).toBeGreaterThan(blownVane[0][2]);
      expect(centre[2]).toBeLessThan(blownVane[0][2] + 40);
    }
  });

  it('does not doubt the up direction as converted', () => {
    const check = upCheck(standin, again.info, standin.file.up);
    expect(check.level).toBe('pass');
    expect(check.data.leaveUp * 2).toBeGreaterThan(check.data.moving);
  });

  it('warns that the model may be lying on its side when the stand-in is analysed with the wrong up', () => {
    const wrong = explodeAnalysis({ parts: standin.parts, groups: standin.file.groups, geometries: standin.geometries, up: '+Y', hints });
    const check = upCheck(standin, wrong.info, '+Y');
    expect(check.level).toBe('warn');
    expect(check.message).toContain('The model may be lying on its side');
    expect(check.message).toContain('convert again with --up +Z');
    expect(check.data.leaveOther).toBeGreaterThan(check.data.leaveUp);
  }, SLOW);

  it('does not doubt the up direction of the spike either', async () => {
    const spike = await load(SPIKE);
    const result = explodeAnalysis({ parts: spike.parts, groups: spike.file.groups, geometries: spike.geometries, up: spike.file.up });
    for (const part of spike.file.parts) expect([part.id, result.byId.get(part.id)]).toEqual([part.id, part.explode]);
    expect(upCheck(spike, result.info, spike.file.up).level).toBe('pass');
    // Nor its base: nothing comes off downwards. None of its four screws rides with a part, so none has a host.
    expect(result.info.leaving.downIds).toEqual([]);
    expect(upCheck(spike, result.info, spike.file.up, 'EXPLODE_BASE').level).toBe('pass');
    expect(spike.file.parts.filter((part) => part.class === 'fastener').map((part) => part.explode.host)).toEqual([null, null, null, null]);
  }, SLOW);
});
