// The four converter findings parked before milestone 6, each pinned on a small scene or on the
// stand-in. Where a finding was fixed the test says what is right now; where it was left, the test
// says what the blow-up does today, so a later fix shows up here, and docs/real-file-runbook.md
// ("Known limits of the blow-up") says what a hints file can do about it.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { explodeChecks } from './bundle_checks.mjs';
import { explodeAnalysis } from './explode.mjs';
import { IDENTITY, boxOfPositions } from './matrix.mjs';
import { findingLine, passThroughs } from './pathcheck.mjs';
import { cylinder, merged, slab } from './testmeshes.mjs';

const ROOT = { id: 'root#0', parent: null };

function analyse(rows, hints = null) {
  const geometries = new Map();
  const parts = rows.map((row, i) => {
    const g = `g${String(i).padStart(4, '0')}`;
    geometries.set(g, row.mesh);
    const m = [...IDENTITY];
    return { id: `root#0/${row.id}`, parent: 'root#0', g, m, class: row.class, bbox: boxOfPositions(row.mesh.positions, m) };
  });
  const { byId, info } = explodeAnalysis({ parts, groups: [ROOT], geometries, hints });
  const of = (id) => byId.get(`root#0/${id}`);
  const passing = () => passThroughs({ parts: parts.map((part) => ({ ...part, explode: byId.get(part.id) })) }, geometries, { spacing: 2 }).findings.map(findingLine);
  return { of, info, passing };
}

/** A screw standing in a hole at (x, y): head on top of the board at z, shank down into the post. */
const screwAt = (x, y, z) => merged(cylinder(3, z, z + 2, 12, x, y), cylinder(1.4, z - 6, z, 12, x, y));

describe('(i) a cable under a board that is screwed down', () => {
  // A plate, two posts, a board with two holes screwed to the posts. The board is cut into strips
  // around the holes, so the screws really pass through it.
  const board = merged(
    slab(10, 5, 20, 22.4, 55, 22), slab(22.4, 5, 20, 25.6, 28.4, 22), slab(22.4, 31.6, 20, 25.6, 55, 22), slab(25.6, 5, 20, 94.4, 55, 22),
    slab(94.4, 5, 20, 97.6, 28.4, 22), slab(94.4, 31.6, 20, 97.6, 55, 22), slab(97.6, 5, 20, 110, 55, 22),
  );
  const rows = (cable) => [
    { id: 'plate', mesh: slab(0, 0, 0, 120, 60, 3), class: 'sheet' },
    { id: 'post-a', mesh: slab(20, 26, 3, 28, 34, 20), class: 'metal' },
    { id: 'post-b', mesh: slab(92, 26, 3, 100, 34, 20), class: 'metal' },
    { id: 'board', mesh: board, class: 'pcb' },
    { id: 'screw-a', mesh: screwAt(24, 30, 22), class: 'fastener' },
    { id: 'screw-b', mesh: screwAt(96, 30, 22), class: 'fastener' },
    { id: 'cable', mesh: cable, class: 'cable' },
  ];

  it('a cable lying wholly under it: comes off after the board, and nothing passes through anything', () => {
    const result = analyse(rows(slab(35, 10, 3, 85, 14, 7)));
    expect(result.of('screw-a')).toMatchObject({ layer: 1, host: 'root#0/board' });
    expect(result.of('cable').layer).toBeGreaterThan(result.of('board').layer);
    expect(result.passing()).toEqual([]);
  });

  it('KNOWN LIMIT, left: a cable that runs under it AND plugs into its top leaves with the screws, before the board, straight up through it', () => {
    // Without the screws the cable rides with the board (explode.test.mjs). The screws make the board
    // wait a layer, and a cable never waits for a part it is tangled with, so it goes first.
    const result = analyse(rows(merged(slab(4, 10, 3, 85, 14, 7), slab(4, 10, 3, 8, 14, 22), slab(4, 10, 22, 20, 14, 26))));
    expect(result.of('cable').layer).toBe(1);
    expect(result.of('board').layer).toBe(2);
    expect(result.passing()).toEqual([expect.stringContaining('cable (layer 1, out) passes through a part that has not left yet: board')]);
  });

  it('what the runbook says to do about it works: the board and the cable named as one piece in the hints file', () => {
    const plugged = merged(slab(4, 10, 3, 85, 14, 7), slab(4, 10, 3, 8, 14, 22), slab(4, 10, 22, 20, 14, 26));
    const result = analyse(rows(plugged), { units: [['root#0/board', 'root#0/cable']] });
    expect(result.of('cable').layer).toBe(result.of('board').layer);
    expect(result.of('cable').dist).toBe(result.of('board').dist);
    expect(result.passing()).toEqual([]);
  });
});

describe('(ii) the cover rule and a large flat board', () => {
  // No lid: a tray whose largest flat part is a board lying over almost all of it.
  const rows = [
    { id: 'plate', mesh: slab(0, 0, 0, 200, 150, 3), class: 'sheet' },
    { id: 'block', mesh: slab(40, 40, 3, 60, 60, 20), class: 'module' },
    { id: 'board', mesh: slab(5, 5, 20, 195, 145, 22), class: 'pcb' },
  ];

  it('a circuit board is never taken for a cover, however much of the model it roofs over', () => {
    const result = analyse(rows);
    expect(result.info.coverIds).toEqual([]);
  });

  it('a sheet-metal lid of the same size still is', () => {
    const result = analyse(rows.map((row) => (row.id === 'board' ? { ...row, class: 'sheet' } : row)));
    expect(result.info.coverIds).toEqual(['root#0/board']);
  });
});

describe('(iii) the host checks in bundle_checks.mjs', () => {
  const standin = () => JSON.parse(readFileSync(resolve('public/guides/standin-4u/parts.json'), 'utf8'));
  const hostLine = (file) => explodeChecks(file).find((result) => result.label.startsWith('a fastener with a host'));

  it('pass the published stand-in', () => {
    expect(hostLine(standin()).ok).toBe(true);
  });

  it('refuse a screw that names a host it does not touch, even when its travel adds up', () => {
    // A lid screw that claims to ride with a GPU module instead of the lid, its travel made to fit.
    const file = standin();
    const screw = file.parts.find((part) => part.id === 'standin-4u#0/screw-00#0');
    const lid = file.parts.find((part) => part.id === 'standin-4u#0/lid#0');
    const other = file.parts.find((part) => part.id === 'standin-4u#0/gpu-tray#0/gpu-0#0/shroud#0');
    screw.explode = { ...screw.explode, host: other.id, layer: other.explode.layer, dist: other.explode.dist + (screw.explode.dist - lid.explode.dist) };
    const line = hostLine(file);
    expect(line.ok).toBe(false);
    expect(line.detail).toContain('does not touch its host');
  });
});

describe('(iv) the spike: the mirrored bracket leaves sideways before the screw standing in it', () => {
  it('today: the bracket (layer 1, towards the front) leaves before screw-3 (layer 2), whose box lies inside the bracket\'s', () => {
    const file = JSON.parse(readFileSync(resolve('public/guides/spike/parts.json'), 'utf8'));
    const bracket = file.parts.find((part) => part.id === 'spike-assy#0/tray#0/bracket-mirrored-placement#0');
    const screw = file.parts.find((part) => part.id === 'spike-assy#0/screw-3#0');
    expect(bracket.explode).toMatchObject({ axis: [0, -1, 0], layer: 1 });
    expect(screw.explode).toMatchObject({ axis: [0, 0, 1], layer: 2, host: null });
    const inside = [0, 1, 2].every((k) => screw.bbox[0][k] < bracket.bbox[1][k] && bracket.bbox[0][k] < screw.bbox[1][k]);
    expect(inside).toBe(true);
  });
});
