// guide:rebind on small hand-made parts lists: every kind of change a CAD revision makes, and what
// the report and the --write copy make of it. The rule under test: a binding is never pointed
// somewhere else by guessing, and a name that now fits two parts is said to be ambiguous.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compareModels, rebind, rebindCopy, samePlace, shapeSign } from './rebind.mjs';

const R = 'box#0';
const at = (x, y = 0, z = 0) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
const GEOS = {
  g0000: { g: 'g0000', tris: 120, verts: 80, bbox: [[0, 0, 0], [400, 300, 100]] },
  g0001: { g: 'g0001', tris: 40, verts: 30, bbox: [[0, 0, 0], [400, 300, 2]] },
  g0002: { g: 'g0002', tris: 200, verts: 150, bbox: [[-1.5, -1.5, -4], [1.5, 1.5, 2]] },
  g0003: { g: 'g0003', tris: 60, verts: 44, bbox: [[0, 0, 0], [10, 130, 30]] },
  g0004: { g: 'g0004', tris: 12, verts: 8, bbox: [[0, 0, 0], [60, 30, 0.5]] },
  g0005: { g: 'g0005', tris: 140, verts: 80, bbox: [[0, 0, 0], [400, 300, 100]] },
};

function part(id, name, g, m, extra = {}) {
  return { id: `${R}/${id}`, name, inst: id.replace(/#\d+$/, ''), pn: null, parent: null, g, m, colour: null, class: extra.class ?? 'sheet', bbox: [[0, 0, 0], [1, 1, 1]], mirrored: false, ...(extra.host ? { explode: { axis: [0, 0, 1], layer: 1, dist: 10, unit: null, host: `${R}/${extra.host}`, source: 'auto' } } : { explode: { axis: extra.axis ?? [0, 0, 1], layer: 1, dist: 10, unit: null, source: 'auto' } }) };
}

/** Revision A: a case, a lid with three screws, two memory modules with the same name, a cover, a cable. */
function revA() {
  const parts = [
    part('case#0', 'CASE', 'g0000', at(0)),
    part('lid#0', 'LID', 'g0001', at(0, 0, 100)),
    part('screw-0#0', 'SCREW', 'g0002', at(10, 10, 102), { class: 'fastener', host: 'lid#0' }),
    part('screw-1#0', 'SCREW', 'g0002', at(390, 10, 102), { class: 'fastener', host: 'lid#0' }),
    part('screw-2#0', 'SCREW', 'g0002', at(200, 290, 102), { class: 'fastener', host: 'lid#0' }),
    { ...part('dimm#0', 'DIMM', 'g0003', at(50, 20, 5)), inst: null, class: 'pcb' },
    { ...part('dimm#1', 'DIMM', 'g0003', at(60, 20, 5)), inst: null, class: 'pcb' },
    part('shroud#0', 'SHROUD', 'g0003', at(150, 20, 5), { class: 'plastic' }),
    part('cable-1#0', 'CABLE', 'g0004', at(300, 20, 5), { class: 'cable' }),
  ];
  return { v: 1, id: 'demo', units: 'mm', up: '+Z', front: '-Y', source: { file: 'a.step', sha256: 'sha-a', schema: null, sourceUnits: 'mm', converter: 't' }, bbox: [[0, 0, 0], [400, 300, 104]], totals: {}, geos: Object.values(GEOS).filter((geo) => geo.g !== 'g0005'), groups: [], parts };
}

function guideFor(parts) {
  return {
    v: 1,
    id: parts.id,
    title: 'Demo box',
    builtFor: { sha256: parts.source.sha256, parts: parts.parts.length },
    meta: { tools: {} },
    callouts: {},
    bindings: {
      case: { name: 'Case', pieces: [`${R}/case#0`] },
      'memory-a': { name: 'First memory module', pieces: [`${R}/dimm#0`] },
      'memory-b': { name: 'Second memory module', pieces: [`${R}/dimm#1`] },
      cover: { name: 'Air cover', pieces: [`${R}/shroud#0`] },
      cable: { name: 'Cable', pieces: [`${R}/cable-1#0`] },
      lid: { name: 'Lid', pieces: [`${R}/lid#0`] },
      'lid-screws': { name: 'Screw', pieces: [`${R}/screw-0#0`, `${R}/screw-1#0`, `${R}/screw-2#0`] },
    },
    base: ['case'],
    unlisted: 'fitted',
    steps: [
      { id: 'memory', title: 'Fit the memory', items: [{ use: 'memory-a' }, { use: 'memory-b' }] },
      { id: 'cover', title: 'Fit the cover', items: [{ use: 'cover' }] },
      { id: 'cable', title: 'Plug in the cable', items: [{ use: 'cable', cable: { from: { on: 'case', label: 'J1' }, to: { on: 'cover', label: 'J2' } } }] },
      { id: 'lid', title: 'Close the lid', items: [{ use: 'lid' }, { use: 'lid-screws', qty: 3 }], torque: [{ value: 0.6, unit: 'Nm', on: 'lid-screws' }] },
    ],
  };
}

/** Revision B of the box, with only the changes named. */
function revB(change) {
  const a = revA();
  const b = { ...a, source: { ...a.source, file: 'b.step', sha256: 'sha-b' }, parts: a.parts.map((each) => ({ ...each })), geos: [...a.geos] };
  change(b);
  return b;
}
const byId = (file, id) => file.parts.find((each) => each.id === `${R}/${id}`);
const stepLine = (result, id) => result.lines.find((line) => line.includes(`"${guideFor(revA()).steps.find((step) => step.id === id).title}"`));

describe('shapes and places', () => {
  it('a shape is the same when parts.json says the same of it, whatever its geometry key; a place to 0.01 mm', () => {
    const a = revA();
    const b = { ...a, geos: a.geos.map((geo) => (geo.g === 'g0003' ? { ...geo, g: 'g0099' } : geo)) };
    expect(shapeSign(a, byId(a, 'shroud#0'))).toBe(shapeSign(b, { ...byId(a, 'shroud#0'), g: 'g0099' }));
    expect(samePlace(at(1), at(1.004))).toBe(true);
    expect(samePlace(at(1), at(1.02))).toBe(false);
  });
});

describe('rebind: every kind of change', () => {
  it('nothing changed: every step still fits, exit code 0', () => {
    const a = revA();
    const result = rebind(guideFor(a), a);
    expect(result.fits).toBe(true);
    expect(result.sameConversion).toBe(true);
    expect(result.lines.at(-1)).toBe('Every step still fits.');
  });

  it('the same model converted again, compared with --from: every step still fits', () => {
    const a = revA();
    const b = revB(() => {});
    const result = rebind(guideFor(a), b, a);
    expect(result.fits).toBe(true);
    expect(result.lines).toContain('  Nothing: every part has the same name, part number, shape and place.');
  });

  it('the same id, shape and place under another name or part number is not "the same": the author is asked, with both labels', () => {
    const a = revA();
    a.parts = a.parts.map((each) => (each.id === `${R}/shroud#0` ? { ...each, pn: 'PN-100' } : each));
    const b = revB((file) => (file.parts = file.parts.map((each) => (each.id === `${R}/shroud#0` ? { ...each, name: 'SHROUD-V2', pn: 'PN-200' } : each))));
    const guide = guideFor(a);
    const result = rebind(guide, b, a);
    expect(result.fits).toBe(false);
    expect(result.model.relabelled).toEqual([`${R}/shroud#0`]);
    expect(result.lines).not.toContain('  Nothing: every part has the same name, part number, shape and place.');
    expect(stepLine(result, 'cover')).toBe('  Step 2 "Fit the cover": NEEDS YOU. Air cover ("cover"): box#0/shroud#0 (SHROUD) has the same shape and place, but its name in the CAD file changed from SHROUD to SHROUD-V2 and its part number changed from PN-100 to PN-200.');
    const copy = rebindCopy(guide, result, b, '2026-11-18');
    expect(copy.bindings.cover.pieces).toEqual([`${R}/shroud#0`]);
    expect(copy.bindings.cover._rebind.reasons).toEqual([
      { kind: 'relabelled', name: 'SHROUD', field: 'name', from: 'SHROUD', to: 'SHROUD-V2' },
      { kind: 'relabelled', name: 'SHROUD', field: 'pn', from: 'PN-100', to: 'PN-200' },
    ]);
  });

  describe('a CAD name that changed only in the version ending the exporter raises on every save', () => {
    const named = (file, id, name, pn = null) => (file.parts = file.parts.map((each) => (each.id === `${R}/${id}` ? { ...each, name, pn } : each)));

    it('is the same part: no step needs the author, and one line names it', () => {
      const a = revA();
      named(a, 'shroud#0', 'SHROUD v6');
      const b = revB((file) => named(file, 'shroud#0', 'SHROUD v7'));
      const guide = guideFor(a);
      const result = rebind(guide, b, a);
      expect(result.fits).toBe(true);
      expect(result.model.relabelled).toEqual([]);
      expect(result.model.versions).toEqual([`${R}/shroud#0`]);
      expect(result.lines).toContain('  Only the version number in the name changed (1): "SHROUD v6" is now "SHROUD v7". It is the same part and needs nothing from you: box#0/shroud#0.');
      expect(result.lines).not.toContain('  Nothing: every part has the same name, part number, shape and place.');
      expect(stepLine(result, 'cover')).toBe('  Step 2 "Fit the cover": still fits.');
      expect(result.lines.at(-1)).toBe('Every step still fits the new model.');
      // Nothing is marked in the copy, so the guide check and "Write the steps" have nothing to settle.
      const copy = rebindCopy(guide, result, b, '2026-11-18');
      expect(copy.bindings.cover._rebind).toBeUndefined();
      expect(copy._rebind).toBeUndefined();
    });

    it('counts repeats in that one line', () => {
      const a = revA();
      for (const id of ['screw-0#0', 'screw-1#0', 'screw-2#0']) named(a, id, 'SCREW v1');
      const b = revB((file) => {
        for (const id of ['screw-0#0', 'screw-1#0', 'screw-2#0']) named(file, id, 'SCREW v2');
      });
      const result = rebind(guideFor(a), b, a);
      expect(result.fits).toBe(true);
      expect(result.lines).toContain('  Only the version number in the name changed (3): "SCREW v1" is now "SCREW v2" (3 parts). They are the same parts and need nothing from you: box#0/screw-0#0, box#0/screw-1#0, box#0/screw-2#0.');
    });

    it('still asks the author when the part number changed as well, or the name changed in more than its ending', () => {
      const a = revA();
      named(a, 'shroud#0', 'SHROUD v6', 'PN-100');
      named(a, 'lid#0', 'LID v6');
      const b = revB((file) => {
        named(file, 'shroud#0', 'SHROUD v7', 'PN-200');
        named(file, 'lid#0', 'TOP LID v7');
      });
      const result = rebind(guideFor(a), b, a);
      expect(result.fits).toBe(false);
      expect(result.model.relabelled.sort()).toEqual([`${R}/lid#0`, `${R}/shroud#0`]);
      expect(stepLine(result, 'cover')).toBe('  Step 2 "Fit the cover": NEEDS YOU. Air cover ("cover"): box#0/shroud#0 (SHROUD v6) has the same shape and place, but its part number changed from PN-100 to PN-200.');
      expect(stepLine(result, 'lid')).toContain('its name in the CAD file changed from LID v6 to TOP LID v7');
    });

    it('is not "the same" when the part also moved or changed shape: it is not in that line, and the author is asked', () => {
      const a = revA();
      named(a, 'shroud#0', 'SHROUD v6');
      named(a, 'lid#0', 'LID v6');
      const b = revB((file) => {
        named(file, 'shroud#0', 'SHROUD v7');
        named(file, 'lid#0', 'LID v7');
        file.parts = file.parts.map((each) => (each.id === `${R}/shroud#0` ? { ...each, m: at(190, 20, 5) } : each.id === `${R}/lid#0` ? { ...each, g: 'g0005' } : each));
      });
      const result = rebind(guideFor(a), b, a);
      expect(result.fits).toBe(false);
      expect(result.model.versions).toEqual([]);
      expect(result.lines.some((line) => line.includes('Only the version number'))).toBe(false);
      expect(result.model.moved).toEqual([`${R}/shroud#0`]);
      expect(stepLine(result, 'cover')).toBe('  Step 2 "Fit the cover": NEEDS YOU. Air cover ("cover"): box#0/shroud#0 (SHROUD v6) moved 40.0 mm.');
      expect(stepLine(result, 'lid')).toContain('NEEDS YOU. Lid ("lid"): box#0/lid#0 (LID v6) changed shape (same place)');
    });

    it('says so for a group too, the whole product among them, in a line like it', () => {
      const a = revA();
      a.groups = [{ id: R, name: 'BOX v3', inst: null, parent: null }];
      const b = revB((file) => (file.groups = [{ id: R, name: 'BOX v4', inst: null, parent: null }]));
      const result = rebind(guideFor(a), b, a);
      expect(result.fits).toBe(true);
      expect(result.model.groupVersions).toEqual([R]);
      expect(result.lines).toContain('  Only the version number in the name of a group of parts changed (1): "BOX v3" is now "BOX v4" (box#0). That needs nothing from you.');
      expect(result.lines).not.toContain('  Nothing: every part has the same name, part number, shape and place.');
    });

    it('is believed under a new id too, as for any part that only changed its id (a guide written before ids left the ending out)', () => {
      const a = revA();
      a.parts = a.parts.map((each) => (each.id === `${R}/shroud#0` ? { ...each, id: `${R}/shroud-v6#0`, name: 'SHROUD v6' } : each));
      const guide = guideFor(a);
      guide.bindings.cover.pieces = [`${R}/shroud-v6#0`];
      const b = revB((file) => named(file, 'shroud#0', 'SHROUD v7'));
      const result = rebind(guide, b, a);
      expect(result.model.renamed).toEqual([[`${R}/shroud-v6#0`, `${R}/shroud#0`]]);
      expect(result.model.versions).toEqual([`${R}/shroud-v6#0`]);
      expect(result.fits).toBe(true);
      expect(rebindCopy(guide, result, b, '2026-11-18').bindings.cover.pieces).toEqual([`${R}/shroud#0`]);
    });
  });

  it('a new id with the same shape in the same place but another name is another part: not carried over', () => {
    const a = revA();
    // A left bracket is replaced by a separately modelled right one: the same counts and box, its own name.
    const b = revB((file) => (file.parts = file.parts.map((each) => (each.id === `${R}/shroud#0` ? { ...each, id: `${R}/shroud-right#0`, name: 'SHROUD-RIGHT', inst: 'shroud-right' } : each))));
    const guide = guideFor(a);
    const result = rebind(guide, b, a);
    expect(result.model.renamed).toEqual([]);
    expect(result.fits).toBe(false);
    expect(stepLine(result, 'cover')).toBe('  Step 2 "Fit the cover": NEEDS YOU. Air cover ("cover"): box#0/shroud#0 (SHROUD) is gone, and a part of the same shape now sits in its place under another name or part number (shroud-right#0, SHROUD-RIGHT). Whether it is the same part cannot be told.');
    const copy = rebindCopy(guide, result, b, '2026-11-18');
    expect(copy.bindings.cover.pieces).toEqual([`${R}/shroud#0`]);
    expect(copy.bindings.cover._rebind.reasons).toEqual([{ kind: 'twins', name: 'SHROUD', n: 1 }]);
  });

  it('a doubled body before: one of the two gets a new id in place while the other id moves away. Not carried over', () => {
    const a = revA();
    a.parts.push(part('shroud-b#0', 'SHROUD', 'g0003', at(150, 20, 5), { class: 'plastic' }));
    const b = JSON.parse(JSON.stringify({ ...a, source: { ...a.source, sha256: 'sha-b' } }));
    b.parts = b.parts.map((each) => (each.id === `${R}/shroud#0` ? { ...each, id: `${R}/cpu-shroud#0`, inst: 'cpu-shroud' } : each.id === `${R}/shroud-b#0` ? { ...each, m: at(250, 20, 5) } : each));
    const guide = guideFor(a);
    const result = rebind(guide, b, a);
    expect(result.model.renamed).toEqual([]);
    expect(result.fits).toBe(false);
    expect(stepLine(result, 'cover')).toContain('is gone, and a part of the same shape now sits in its place (cpu-shroud#0). Another part of that shape was or is there too, so it cannot be told which one this is');
    expect(rebindCopy(guide, result, b, '2026-11-18').bindings.cover.pieces).toEqual([`${R}/shroud#0`]);
    // The doubled body, and the part simply removed: said as it is.
    const gone = JSON.parse(JSON.stringify({ ...a, source: { ...a.source, sha256: 'sha-c' } }));
    gone.parts = gone.parts.filter((each) => each.id !== `${R}/shroud#0`).map((each) => (each.id === `${R}/shroud-b#0` ? { ...each, m: at(250, 20, 5) } : each));
    expect(stepLine(rebind(guide, gone, a), 'cover')).toContain('box#0/shroud#0 (SHROUD) is gone. Another part of the same shape was in the same place, so a part that only changed its name cannot be told from one that was removed');
  });

  it('the screw count is counted in parts, however the guide lists them: as one list, or as a group beside one of its own parts', () => {
    const a = revA();
    const b = revB((file) => file.parts.push(part('screw-3#0', 'SCREW', 'g0002', at(200, 10, 102), { class: 'fastener', host: 'lid#0' })));
    const guide = guideFor(a);
    guide.bindings['lid-screws'] = { name: 'Screw', pieces: [[`${R}/screw-0#0`, `${R}/screw-1#0`, `${R}/screw-2#0`]] };
    const result = rebind(guide, b, a);
    expect(stepLine(result, 'lid')).toContain('the new model has 4 of these holding LID (box#0/lid#0), the guide binds 3. New: screw-3#0');
    expect(rebindCopy(guide, result, b, '2026-11-18').bindings['lid-screws']._rebind.reasons).toEqual([{ kind: 'count', now: 4, bound: 3, host: 'LID' }]);
    guide.bindings['lid-screws'] = { name: 'Screw', pieces: [`${R}/screw-0#0`, `${R}/screw-0#0`, `${R}/screw-1#0`, `${R}/screw-2#0`] };
    expect(stepLine(rebind(guide, b, a), 'lid')).toContain('the new model has 4 of these holding LID (box#0/lid#0), the guide binds 3.');
  });

  it('every reason is also written as data for the page, one entry per reason', () => {
    const a = revA();
    const b = revB((file) => {
      file.geos.push(GEOS.g0005);
      file.parts = file.parts
        .filter((each) => each.id !== `${R}/cable-1#0`)
        .map((each) => (each.id === `${R}/case#0` ? { ...each, g: 'g0005' } : each.id === `${R}/shroud#0` ? { ...each, m: at(160, 20, 5) } : each.id === `${R}/lid#0` ? { ...each, explode: { ...each.explode, axis: [0, 1, 0] } } : each.id === `${R}/dimm#0` ? { ...each, m: at(60, 20, 5) } : each.id === `${R}/dimm#1` ? { ...each, m: at(50, 20, 5) } : each));
    });
    const guide = guideFor(a);
    const result = rebind(guide, b, a);
    const copy = rebindCopy(guide, result, b, '2026-11-18');
    const reasons = (key) => copy.bindings[key]._rebind.reasons;
    expect(reasons('case')).toEqual([{ kind: 'reshaped', name: 'CASE' }]);
    expect(reasons('cover')).toEqual([{ kind: 'moved', name: 'SHROUD', mm: 10 }]);
    expect(reasons('lid')).toEqual([{ kind: 'turned', name: 'LID' }]);
    expect(reasons('cable')).toEqual([{ kind: 'gone', name: 'CABLE' }]);
    expect(reasons('memory-a')).toEqual([{ kind: 'reordered' }]);
    // The sentence and the data say the same number of things.
    for (const key of Object.keys(copy.bindings)) if (copy.bindings[key]._rebind?.needs) expect(copy.bindings[key]._rebind.reasons.length, key).toBeGreaterThan(0);
    // Without the old model: "not compared", or "missing".
    const blind = rebindCopy(guide, rebind(guide, b), b, '2026-11-18');
    expect(blind.bindings.cable._rebind.reasons).toEqual([{ kind: 'missing' }]);
    expect(blind.bindings.case._rebind.reasons).toEqual([{ kind: 'notCompared' }]);
  });

  it('another conversion without --from: nothing can be proven, every step needs the author', () => {
    const a = revA();
    const result = rebind(guideFor(a), revB(() => {}));
    expect(result.fits).toBe(false);
    expect(result.steps.every((step) => !step.fits)).toBe(true);
    expect(stepLine(result, 'cover')).toBe('  Step 2 "Fit the cover": NEEDS YOU. Its parts are still found, but not compared with the old model (no --from).');
  });

  it('removed: the step that fits it needs the author, and says the part is gone', () => {
    const a = revA();
    const b = revB((file) => (file.parts = file.parts.filter((each) => each.id !== `${R}/cable-1#0`)));
    const result = rebind(guideFor(a), b, a);
    expect(result.model.removed).toEqual([`${R}/cable-1#0`]);
    expect(stepLine(result, 'cable')).toContain('NEEDS YOU. Cable ("cable") (a cable run: its route was drawn for the old model): box#0/cable-1#0 (CABLE) is gone');
    expect(result.fits).toBe(false);
    // Without --from the same is still found: the id is not in the new model.
    expect(stepLine(rebind(guideFor(a), b), 'cable')).toContain('its part box#0/cable-1#0 is not in the new model');
  });

  it('added: listed, and named as a new part no step names', () => {
    const a = revA();
    const b = revB((file) => {
      file.geos.push(GEOS.g0004 && { ...GEOS.g0004, g: 'g0006', tris: 14 });
      file.parts.push(part('label#0', 'LABEL', 'g0006', at(100, 100, 102)));
    });
    const result = rebind(guideFor(a), b, a);
    expect(result.model.added).toEqual([`${R}/label#0`]);
    expect(result.fits).toBe(true);
    expect(result.lines).toContain('  box#0/label#0 (LABEL)');
  });

  it('renamed where only a group above it changed its id: the whole ids are given, so the words say what changed', () => {
    const a = revA();
    a.parts = a.parts.map((each) => (each.id === `${R}/shroud#0` ? { ...each, id: `${R}/kit-a#0/shroud#0` } : each));
    const guide = guideFor(a);
    guide.bindings.cover.pieces = [`${R}/kit-a#0/shroud#0`];
    const b = revB((file) => (file.parts = file.parts.map((each) => (each.id === `${R}/shroud#0` ? { ...each, id: `${R}/kit-b#0/shroud#0` } : each))));
    const result = rebind(guide, b, a);
    expect(result.model.renamed).toEqual([[`${R}/kit-a#0/shroud#0`, `${R}/kit-b#0/shroud#0`]]);
    expect(stepLine(result, 'cover')).toBe('  Step 2 "Fit the cover": still fits. ("cover": box#0/kit-a#0/shroud#0 is now called box#0/kit-b#0/shroud#0 (same shape, same place).)');
  });

  it('renamed with the same shape in the same place: still fits, and the copy carries the new id', () => {
    const a = revA();
    const b = revB((file) => (file.parts = file.parts.map((each) => (each.id === `${R}/shroud#0` ? { ...each, id: `${R}/cpu-shroud#0`, inst: 'cpu-shroud' } : each))));
    const guide = guideFor(a);
    const result = rebind(guide, b, a);
    expect(result.model.renamed).toEqual([[`${R}/shroud#0`, `${R}/cpu-shroud#0`]]);
    expect(stepLine(result, 'cover')).toBe('  Step 2 "Fit the cover": still fits. ("cover": shroud#0 is now called cpu-shroud#0 (same shape, same place).)');
    expect(result.fits).toBe(true);
    const copy = rebindCopy(guide, result, b, '2026-11-18T10:00:00Z');
    expect(copy.bindings.cover.pieces).toEqual([`${R}/cpu-shroud#0`]);
    expect(copy._rebind).toBeUndefined();
    expect(copy.builtFor).toEqual({ sha256: 'sha-b', parts: b.parts.length });
    // The guide that was given is untouched.
    expect(guide.bindings.cover.pieces).toEqual([`${R}/shroud#0`]);
    // Without --from, a rename cannot be told from a removal: the step needs the author.
    expect(stepLine(rebind(guide, b), 'cover')).toContain('its part box#0/shroud#0 is not in the new model');
  });

  it('a rename that also changed the shape is not a rename: removed and added, needs the author', () => {
    const a = revA();
    const b = revB((file) => (file.parts = file.parts.map((each) => (each.id === `${R}/shroud#0` ? { ...each, id: `${R}/cpu-shroud#0`, g: 'g0004' } : each))));
    const result = rebind(guideFor(a), b, a);
    expect(result.model.renamed).toEqual([]);
    expect(result.model.removed).toEqual([`${R}/shroud#0`]);
    expect(result.model.added).toEqual([`${R}/cpu-shroud#0`]);
    expect(stepLine(result, 'cover')).toContain('NEEDS YOU');
  });

  it('moved, same name: the step needs the author (the picture and the way in), and a cable that ends on it too', () => {
    const a = revA();
    const b = revB((file) => (file.parts = file.parts.map((each) => (each.id === `${R}/shroud#0` ? { ...each, m: at(160, 20, 5) } : each))));
    const result = rebind(guideFor(a), b, a);
    expect(result.model.moved).toEqual([`${R}/shroud#0`]);
    expect(stepLine(result, 'cover')).toBe('  Step 2 "Fit the cover": NEEDS YOU. Air cover ("cover"): box#0/shroud#0 (SHROUD) moved 10.0 mm.');
    expect(stepLine(result, 'cable')).toContain("Air cover (\"cover\") (a cable end is on it, so the cable's route should be looked at again)");
  });

  it('the same place but another way out in the blow-up: needs the author', () => {
    const a = revA();
    const b = revB((file) => (file.parts = file.parts.map((each) => (each.id === `${R}/shroud#0` ? { ...each, explode: { ...each.explode, axis: [0, 1, 0] } } : each))));
    expect(stepLine(rebind(guideFor(a), b, a), 'cover')).toContain('is in the same place, but now leaves the model in another direction');
  });

  it('changed shape in the same place: needs the author, also for a part fitted from the start', () => {
    const a = revA();
    const b = revB((file) => {
      file.geos.push(GEOS.g0005);
      file.parts = file.parts.map((each) => (each.id === `${R}/case#0` ? { ...each, g: 'g0005' } : each));
    });
    const result = rebind(guideFor(a), b, a);
    expect(result.model.reshaped).toEqual([`${R}/case#0`]);
    expect(result.base).toEqual(['case']);
    expect(result.lines).toContain('  Case ("case"): NEEDS YOU. box#0/case#0 (CASE) changed shape (same place).');
  });

  it('a repeated fastener changes its count: the step says how many the model has and how many are bound', () => {
    const a = revA();
    const b = revB((file) => file.parts.push(part('screw-3#0', 'SCREW', 'g0002', at(200, 10, 102), { class: 'fastener', host: 'lid#0' })));
    const result = rebind(guideFor(a), b, a);
    expect(result.model.counts).toEqual([{ name: 'SCREW', before: 3, after: 4 }]);
    expect(stepLine(result, 'lid')).toBe('  Step 4 "Close the lid": NEEDS YOU. Screw ("lid-screws"): the count no longer matches: the new model has 4 of these holding LID (box#0/lid#0), the guide binds 3. New: screw-3#0.');
    // The new screw is accounted for by the step, so it is not also listed as a part no step names.
    expect(result.lines.some((line) => line.startsWith('NEW PARTS NO STEP NAMES'))).toBe(false);
    // Fewer: a screw that is gone is said as gone.
    const fewer = revB((file) => (file.parts = file.parts.filter((each) => each.id !== `${R}/screw-2#0`)));
    expect(stepLine(rebind(guideFor(a), fewer, a), 'lid')).toContain('box#0/screw-2#0 (SCREW) is gone');
  });

  it('change 7: two same-named siblings swap their order in the file. The report says the binding is ambiguous and never keeps the wrong part', () => {
    const a = revA();
    // In the new file the module at x=60 comes first, so the converter names it #0.
    const b = revB((file) => (file.parts = file.parts.map((each) => (each.id === `${R}/dimm#0` ? { ...each, m: at(60, 20, 5) } : each.id === `${R}/dimm#1` ? { ...each, m: at(50, 20, 5) } : each))));
    const guide = guideFor(a);
    const result = rebind(guide, b, a);
    expect(result.model.swapped.sort()).toEqual([`${R}/dimm#0`, `${R}/dimm#1`]);
    expect(result.model.moved).toEqual([]);
    const line = stepLine(result, 'memory');
    expect(line).toContain('NEEDS YOU');
    expect(line).toContain('First memory module ("memory-a"): ambiguous: same-named parts changed order in the file, and their numbers come from that order (dimm#0 is now where dimm#1 was). Which part each name means cannot be told');
    expect(line).toContain('Second memory module ("memory-b"): ambiguous');
    expect(result.fits).toBe(false);
    // --write: both bindings keep exactly the ids they had, and are marked; the page refuses the copy.
    const copy = rebindCopy(guide, result, b, '2026-11-18T10:00:00Z');
    expect(copy.bindings['memory-a'].pieces).toEqual([`${R}/dimm#0`]);
    expect(copy.bindings['memory-a']._rebind).toMatchObject({ needs: 'author' });
    expect(copy.steps[0]._rebind).toMatchObject({ needs: 'author' });
    expect(copy._rebind).toEqual({ was: { sha256: 'sha-a', parts: 9 }, at: '2026-11-18', steps: ['memory'], bindings: ['memory-a', 'memory-b'] });
    // One binding holding both: may still be right, but its order changed; still the author's call.
    const together = { ...guide, bindings: { ...guide.bindings, 'memory-a': { name: 'Memory module', pieces: [`${R}/dimm#0`, `${R}/dimm#1`] } }, steps: guide.steps.map((step) => (step.id === 'memory' ? { ...step, items: [{ use: 'memory-a' }] } : step)) };
    delete together.bindings['memory-b'];
    const both = rebind(together, b, a);
    expect(stepLine(both, 'memory')).toContain('(dimm#0 is now where dimm#1 was, dimm#1 is now where dimm#0 was). Which part each name means cannot be told; all of them are in this list, so it may still name the right parts.');
    expect(both.fits).toBe(false);
  });

  it('two parts with names of their own and the same shape change places: needs the author, and the reason is not "order in the file"', () => {
    const a = revA();
    a.parts.push(part('handle-left#0', 'HANDLE', 'g0004', at(0, 150, 50)), part('handle-right#0', 'HANDLE', 'g0004', at(400, 150, 50)));
    const b = JSON.parse(JSON.stringify({ ...a, source: { ...a.source, sha256: 'sha-b' } }));
    b.parts = b.parts.map((each) => (each.id === `${R}/handle-left#0` ? { ...each, m: at(400, 150, 50) } : each.id === `${R}/handle-right#0` ? { ...each, m: at(0, 150, 50) } : each));
    const guide = guideFor(a);
    guide.bindings.handles = { name: 'Handle', pieces: [`${R}/handle-left#0`] };
    guide.base.push('handles');
    const result = rebind(guide, b, a);
    expect(result.fits).toBe(false);
    expect(result.lines).toContain('    box#0/handle-left#0 (HANDLE) is now where box#0/handle-right#0 was: the two have the same shape and changed places');
    const line = result.lines.find((each) => each.includes('("handles")'));
    expect(line).toBe('  Handle ("handles"): NEEDS YOU. Ambiguous: parts of the same shape changed places (handle-left#0 is now where handle-right#0 was). Which part each name means cannot be told.');
    expect(result.lines.join('\n')).not.toContain('handle-left#0 (HANDLE) now names the part');
    expect(rebindCopy(guide, result, b, '2026-11-18').bindings.handles.pieces).toEqual([`${R}/handle-left#0`]);
  });

  it('a renamed part with a second body of the same shape in the same place is not carried over by guessing', () => {
    const a = revA();
    // A doubled body, common in real CAD: the new file has the renamed cover and a copy of it in the very same place.
    const b = revB((file) => {
      file.parts = file.parts.map((each) => (each.id === `${R}/shroud#0` ? { ...each, id: `${R}/cpu-shroud#0`, inst: 'cpu-shroud' } : each));
      file.parts.push(part('shroud-copy#0', 'SHROUD', 'g0003', at(150, 20, 5), { class: 'plastic' }));
    });
    const guide = guideFor(a);
    const result = rebind(guide, b, a);
    expect(result.model.renamed).toEqual([]);
    expect(result.model.removed).toEqual([`${R}/shroud#0`]);
    expect(result.model.added.sort()).toEqual([`${R}/cpu-shroud#0`, `${R}/shroud-copy#0`]);
    expect(result.fits).toBe(false);
    expect(stepLine(result, 'cover')).toBe('  Step 2 "Fit the cover": NEEDS YOU. Air cover ("cover"): box#0/shroud#0 (SHROUD) is gone, and 2 parts of the same shape now sit in its place (cpu-shroud#0, shroud-copy#0). Which of them took its place cannot be told.');
    const copy = rebindCopy(guide, result, b, '2026-11-18');
    expect(copy.bindings.cover.pieces).toEqual([`${R}/shroud#0`]);
    expect(copy.bindings.cover._rebind).toMatchObject({ needs: 'author' });

    // The doubled body was there before: the old model had the cover twice in one place, and one of the two got a new name.
    const doubled = revA();
    doubled.parts.push(part('shroud-copy#0', 'SHROUD', 'g0003', at(150, 20, 5), { class: 'plastic' }));
    const after = JSON.parse(JSON.stringify({ ...doubled, source: { ...doubled.source, sha256: 'sha-b' } }));
    after.parts = after.parts.map((each) => (each.id === `${R}/shroud#0` ? { ...each, id: `${R}/cpu-shroud#0`, inst: 'cpu-shroud' } : each));
    const second = rebind(guideFor(doubled), after, doubled);
    expect(second.model.renamed).toEqual([]);
    expect(second.fits).toBe(false);
    expect(stepLine(second, 'cover')).toContain('is gone, and 2 parts of the same shape now sit in its place (cpu-shroud#0, shroud-copy#0)');

    // Two old parts in one place, both gone, one new part there: neither is believed to be it.
    const two = revA();
    two.parts.push(part('shroud-b#0', 'SHROUD', 'g0003', at(150, 20, 5), { class: 'plastic' }));
    const one = JSON.parse(JSON.stringify({ ...two, source: { ...two.source, sha256: 'sha-b' } }));
    one.parts = one.parts.filter((each) => each.id !== `${R}/shroud-b#0`).map((each) => (each.id === `${R}/shroud#0` ? { ...each, id: `${R}/cpu-shroud#0`, inst: 'cpu-shroud' } : each));
    const third = rebind(guideFor(two), one, two);
    expect(third.model.renamed).toEqual([]);
    expect(stepLine(third, 'cover')).toContain('is gone, and a part of the same shape now sits in its place (cpu-shroud#0). Another part of that shape was or is there too, so it cannot be told');
  });

  it('a renamed group: the piece is carried over with the group\'s new id when every part in it only changed its name', () => {
    const a = revA();
    a.groups = [{ id: `${R}/tray#0`, name: 'TRAY', inst: 'tray', parent: null }];
    a.parts.push({ ...part('tray#0/x#0', 'X', 'g0004', at(1, 1, 1)), parent: `${R}/tray#0` });
    const b = JSON.parse(JSON.stringify({ ...a, source: { ...a.source, sha256: 'sha-b' } }));
    b.groups = [{ id: `${R}/gpu-tray#0`, name: 'TRAY', inst: 'gpu-tray', parent: null }];
    b.parts = b.parts.map((each) => (each.id === `${R}/tray#0/x#0` ? { ...each, id: `${R}/gpu-tray#0/x#0`, parent: `${R}/gpu-tray#0` } : each));
    const guide = guideFor(a);
    guide.bindings.tray = { name: 'Tray', pieces: [`${R}/tray#0`] };
    guide.base.push('tray');
    const result = rebind(guide, b, a);
    expect(result.bindings.get('tray').state).toBe('renamed');
    expect(rebindCopy(guide, result, b, '2026-11-18').bindings.tray.pieces).toEqual([`${R}/gpu-tray#0`]);
  });

  it('compareModels gives every old part exactly one fate', () => {
    const a = revA();
    const b = revB((file) => (file.parts = file.parts.filter((each) => each.id !== `${R}/cable-1#0`)));
    const cmp = compareModels(a, b);
    expect(cmp.fate.size).toBe(a.parts.length);
  });
});

describe('npm run guide:rebind (the command)', () => {
  const run = (...args) => spawnSync(process.execPath, [resolve('tools/guide-rebind.mjs'), ...args], { encoding: 'utf8' });
  const dir = mkdtempSync(join(tmpdir(), 'rebind-'));
  const a = revA();
  const b = revB((file) => (file.parts = file.parts.filter((each) => each.id !== `${R}/cable-1#0`)));
  mkdirSync(join(dir, 'old'));
  mkdirSync(join(dir, 'new'));
  writeFileSync(join(dir, 'old', 'parts.json'), JSON.stringify(a));
  writeFileSync(join(dir, 'new', 'parts.json'), JSON.stringify(b));
  const guideFile = join(dir, 'guide.json');
  const guideTextBefore = `${JSON.stringify(guideFor(a), null, 2)}\n`;
  writeFileSync(guideFile, guideTextBefore);

  it('exit code 2 for bad arguments, with a plain sentence', () => {
    const none = run(guideFile);
    expect(none.status).toBe(2);
    expect(none.stderr).toContain('Say where the new model is: --to <folder>.');
    expect(run(guideFile, '--to', join(dir, 'nowhere')).status).toBe(2);
    expect(run(guideFile, '--to', join(dir, 'new'), '--colour', 'red').status).toBe(2);
  });

  it('exit code 0 when every step fits, 1 when one needs the author; nothing is written without --write', () => {
    expect(run(guideFile, '--to', join(dir, 'old')).status).toBe(0);
    const changed = run(guideFile, '--to', join(dir, 'new'), '--from', join(dir, 'old'));
    expect(changed.status).toBe(1);
    expect(changed.stdout).toContain('Nothing was changed.');
    expect(readFileSync(guideFile, 'utf8')).toBe(guideTextBefore);
  });

  it('--write writes a new file only, never over one, and never under public/', () => {
    const out = join(dir, 'rebound.json');
    const wrote = run(guideFile, '--to', join(dir, 'new'), '--from', join(dir, 'old'), '--write', out);
    expect(wrote.status).toBe(1);
    expect(existsSync(out)).toBe(true);
    const copy = JSON.parse(readFileSync(out, 'utf8'));
    expect(copy._rebind.steps).toEqual(['cable']);
    expect(readFileSync(guideFile, 'utf8')).toBe(guideTextBefore);
    expect(run(guideFile, '--to', join(dir, 'new'), '--write', out).status).toBe(2);
    const intoPublic = run(guideFile, '--to', join(dir, 'new'), '--write', resolve('public', 'guides', 'never-written.json'));
    expect(intoPublic.status).toBe(2);
    expect(existsSync(resolve('public', 'guides', 'never-written.json'))).toBe(false);
    // Nor by another way of writing that folder: a long form, or a folder link elsewhere that leads into public/.
    const longForm = run(guideFile, '--to', join(dir, 'new'), '--write', `\\\\?\\${resolve('public', 'guides', 'never-written.json')}`);
    expect(longForm.status).toBe(2);
    expect(longForm.stderr).toContain('is not a plain file path');
    const link = join(dir, 'looks-harmless');
    symlinkSync(resolve('public', 'guides'), link, 'junction');
    try {
      const throughLink = run(guideFile, '--to', join(dir, 'new'), '--write', join(link, 'never-written.json'));
      expect(throughLink.status).toBe(2);
      expect(throughLink.stderr).toContain('Not written: a guide for a private model never goes under');
      // Nor when the new model is a public one but the guide is not the project's own (it lies in a temporary folder here).
      const privateGuide = run(guideFile, '--to', resolve('public', 'guides', 'standin-4u'), '--write', resolve('public', 'guides', 'never-written.json'));
      expect(privateGuide.status).toBe(2);
    } finally {
      rmSync(link, { recursive: false, force: true });
    }
    expect(existsSync(resolve('public', 'guides', 'never-written.json'))).toBe(false);
    rmSync(dir, { recursive: true, force: true });
  });
});
