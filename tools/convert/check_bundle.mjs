// Checks a converted guide bundle against the contract by decoding model.glb and comparing it
// with parts.json. Exits 0 when no check fails, 1 otherwise.
//
//   node tools/convert/check_bundle.mjs <bundleDir> [--parts N] [--mirrored N] [--repeat <text>=<count>]
//        [--authored <authored.json>] [--raw <cacheDir>] [--top N] [--strict]
//
// A check that cannot be run (nothing independent to compare with) is printed as "skip" and
// counted in the last line. --strict makes any skipped check a failure: use it wherever a pass
// has to mean that everything was really checked.
//
// Always checked: every geometry key resolves to a GLB node; node matrices are identity; GeoEntry
// counts and bounds match the GLB; ids are unique and parents resolve; every placement has a
// positive determinant; each part's bbox, and the whole-model bbox, is the box of the decoded GLB
// vertices moved by the part's matrix; closed geometries face outward (positive signed volume).
//
// Placements are compared with data the packer did not produce, whichever is at hand:
//   - the STEP reader's own matrices, from the conversion cache of this STEP file
//     (.cache/convert/<hash>/raw/tree.json, found by the file hash in parts.json, or --raw <cacheDir>)
//   - a fixture's authored placements (--authored, see check_authored.mjs)
// Against those: every PartEntry.m equals the source placement, and every mirrored part's "…m"
// geometry lands, vertex for vertex, where the source's mirrored placement puts the plain
// geometry. With neither at hand these two checks are skipped, and the output says so.
//
// The blow-up data (PartEntry.explode) is checked on every bundle: every part has it; axes are
// unit vectors; the base does not move; the parts of a rigid unit share axis, layer and distance;
// a fastener that names a host rides with a moving part, never leaves later than it, and comes
// clear of its hole along its own axis, head first (judged from its decoded shape);
// at full blow-up no two moving boxes overlap (the allowed exceptions are listed at explodeChecks
// in bundle_checks.mjs); parts on one axis stack in layer order; and the blown-up model stays
// within about three times its assembled size along each axis, or about one and a third times
// its longest side, whichever is more.
//
// Optional expectations: --parts (part count), --mirrored (mirrored part count), --repeat
// (parts whose id contains <text>: exactly <count>, one shared geometry, all different matrices).
// --authored also compares the bundle with the rest of a fixture's ground truth.
// --top N prints the N heaviest geometries by triangles drawn; it informs, it never fails.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BBOX_TOLERANCE_MM, MATRIX_TOLERANCE, explodeChecks, mirrorLanding, partBoxes, placementGaps, readerPlacements } from './bundle_checks.mjs';
import { authoredChecks, pairAuthoredLeaves } from './check_authored.mjs';
import { parseArgs } from './cli_args.mjs';
import { decodeGlb } from './glb.mjs';
import { duplicateIds } from './ids.mjs';
import { boxDiagonal, boxDifference, boxOfPositions, det3, roundBox } from './matrix.mjs';
import { isClosed, normalAgreement, signedVolume } from './meshcheck.mjs';
import { bundleState, interruptedSentence } from './pack.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The reader's tree.json for the STEP file this bundle was made from, or null when it is not on this machine. */
function findReaderTree(file, rawOption) {
  const candidates = rawOption
    ? [join(resolve(rawOption), 'raw', 'tree.json'), join(resolve(rawOption), 'tree.json')]
    : [join(ROOT, '.cache', 'convert', String(file.source?.sha256 ?? '').slice(0, 16), 'raw', 'tree.json')];
  for (const path of candidates) {
    if (!existsSync(path)) continue;
    const tree = JSON.parse(readFileSync(path, 'utf8'));
    if (tree.source?.sha256 === file.source?.sha256) return { tree, path };
  }
  return null;
}

async function main() {
  const { positionals, options } = parseArgs(process.argv.slice(2), ['parts', 'mirrored', 'repeat', 'authored', 'raw', 'top'], ['strict']);
  if (positionals.length !== 1) {
    console.error('Usage: node tools/convert/check_bundle.mjs <bundleDir> [--parts N] [--mirrored N] [--repeat <text>=<count>] [--authored <authored.json>] [--raw <cacheDir>] [--top N] [--strict]');
    return 2;
  }
  const dir = resolve(positionals[0]);
  if (bundleState(dir) === 'interrupted') {
    console.log(`  FAIL  ${interruptedSentence(dir)}`);
    return 1;
  }
  const file = JSON.parse(readFileSync(join(dir, 'parts.json'), 'utf8'));
  const report = JSON.parse(readFileSync(join(dir, '_report.json'), 'utf8'));
  const glbBytes = readFileSync(join(dir, 'model.glb'));
  const glb = await decodeGlb(glbBytes);
  const authored = options.authored !== undefined ? JSON.parse(readFileSync(resolve(options.authored), 'utf8')) : null;

  let failures = 0;
  const check = (ok, label, detail = '') => {
    if (!ok) failures += 1;
    console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label}${detail ? `  [${detail}]` : ''}`);
  };
  // A check that could not be run. `what` is the short form for the result line.
  const skipped = [];
  const skip = (what, why) => {
    skipped.push(what);
    console.log(`  skip  ${why}`);
  };

  console.log(`Bundle ${dir}`);
  console.log(`  model.glb ${glbBytes.byteLength} bytes, ${glb.geometries.size} geometry nodes, extensions required: ${glb.extensionsRequired.join(', ')}`);

  const geoByKey = new Map(file.geos.map((g) => [g.g, g]));
  const missing = file.parts.filter((p) => !glb.geometries.has(p.g) || !geoByKey.has(p.g)).map((p) => p.id);
  check(missing.length === 0, 'every PartEntry.g exists as a GLB node name and as a GeoEntry', missing.join(', '));
  check(file.geos.length === glb.geometries.size && file.geos.every((g) => glb.geometries.has(g.g)), 'GLB nodes and parts.json geos list the same keys', `${glb.geometries.size} nodes, ${file.geos.length} geos`);
  check(file.geos.every((g) => /^g\d{4,}m?$/.test(g.g)), 'geometry keys match /^g\\d{4,}m?$/');
  check(glb.identityNodes, 'every GLB node matrix is identity (PartEntry.m is the whole placement)');

  let worstGeo = 0;
  let countsMatch = true;
  for (const geo of file.geos) {
    const mesh = glb.geometries.get(geo.g);
    if (!mesh) continue;
    if (mesh.indices.length / 3 !== geo.tris || mesh.positions.length / 3 !== geo.verts) countsMatch = false;
    worstGeo = Math.max(worstGeo, boxDifference(boxOfPositions(mesh.positions), geo.bbox));
  }
  check(countsMatch, 'GeoEntry tris/verts match the GLB');
  check(worstGeo <= 0.001, 'GeoEntry.bbox matches the GLB vertices', `worst difference ${worstGeo.toFixed(6)} mm`);

  const allIds = [...file.groups.map((g) => g.id), ...file.parts.map((p) => p.id)];
  check(duplicateIds(allIds).length === 0, 'ids are unique', `${allIds.length} ids`);
  const groupIds = new Set(file.groups.map((g) => g.id));
  check([...file.groups, ...file.parts].every((e) => e.parent === null || groupIds.has(e.parent)), 'every parent is a group id');

  const dets = file.parts.map((p) => det3(p.m));
  check(dets.every((d) => d > 0), 'every placement matrix has a positive determinant', `min ${Math.min(...dets).toFixed(6)}, max ${Math.max(...dets).toFixed(6)}`);

  const boxes = partBoxes(file, glb.geometries);
  check(
    boxes.measured === file.parts.length && boxes.worst <= BBOX_TOLERANCE_MM,
    `PartEntry.bbox is the box of the decoded GLB vertices moved by m, within ${BBOX_TOLERANCE_MM} mm`,
    `worst difference ${boxes.worst.toFixed(6)} mm${boxes.worstId && boxes.worst > 0 ? ` at ${boxes.worstId}` : ''} over ${boxes.measured} parts; the geometry box moved by m would be up to ${boxes.largestSlack.toFixed(3)} mm too big${boxes.slackId && boxes.largestSlack > BBOX_TOLERANCE_MM ? ` (at ${boxes.slackId})` : ''}`,
  );
  check(boxes.overall <= BBOX_TOLERANCE_MM, `PartsFile.bbox is the box of every placed vertex, within ${BBOX_TOLERANCE_MM} mm`, `difference ${boxes.overall.toFixed(6)} mm`);

  // Source placements that owe nothing to the packer.
  const sources = [];
  if (authored?.leaves) {
    const { pairs } = pairAuthoredLeaves(file, authored);
    sources.push({ name: "the fixture's authored placements", of: new Map([...pairs].map(([part, leaf]) => [part.id, leaf.m])) });
  }
  const reader = findReaderTree(file, options.raw);
  if (reader) sources.push({ name: `the STEP reader's own matrices (${relative(ROOT, reader.path) || reader.path})`, of: readerPlacements(reader.tree) });
  if (options.raw !== undefined && !reader) check(false, `--raw ${options.raw} holds the reader output for this bundle's STEP file`, 'no tree.json there with the same file hash');

  for (const source of sources) {
    const gaps = placementGaps(file, source.of);
    check(
      gaps.compared === file.parts.length && gaps.wrongFlag.length === 0 && gaps.worst <= MATRIX_TOLERANCE,
      `every PartEntry.m equals ${source.name} (a mirrored part: with its first column negated)`,
      `worst difference ${gaps.worst.toExponential(2)}${gaps.worstId && gaps.worst > MATRIX_TOLERANCE ? ` at ${gaps.worstId}` : ''} over ${gaps.compared} parts${gaps.missing.length ? `; no source placement for ${gaps.missing.slice(0, 5).join(', ')}` : ''}${gaps.wrongFlag.length ? `; mirrored flag differs for ${gaps.wrongFlag.slice(0, 5).join(', ')}` : ''}`,
    );
  }

  const mirroredParts = file.parts.filter((p) => p.mirrored);
  check(file.parts.every((p) => p.mirrored === p.g.endsWith('m')), 'mirrored parts, and only they, use an "…m" geometry', `${mirroredParts.length} mirrored`);
  if (sources.length === 0) {
    skip(
      `placements not compared with independent data${mirroredParts.length ? `, ${mirroredParts.length} mirrored part(s) not verified` : ''}`,
      `placements were NOT compared with independent data: there is no --authored file and no reader cache for this STEP file on this machine (convert it here, or pass --raw <cacheDir>)${mirroredParts.length ? `; ${mirroredParts.length} mirrored part(s) not verified` : ''}`,
    );
  }
  for (const part of sources.length ? mirroredParts : []) {
    const plainKey = part.g.slice(0, -1);
    const plain = glb.geometries.get(plainKey);
    const baked = glb.geometries.get(part.g);
    const source = sources.find((s) => s.of.has(part.id));
    if (!plain || !baked || !source) {
      skip(`mirror placement of ${part.id}`, `mirror placement of ${part.id}: ${source ? `plain geometry ${plainKey} is not in this bundle (only mirrored copies are used)` : 'no source placement for this part'}`);
      continue;
    }
    // The original placement comes from the source, not from part.m, so this cannot pass by construction.
    const landing = mirrorLanding(plain, baked, source.of.get(part.id), part.m);
    check(
      landing.det < 0 && landing.boxGap <= 0.001 && landing.vertexGap <= 0.001,
      `mirrored ${part.id}: "${part.g}" with m lands where "${plainKey}" lands with the mirrored placement from ${source.name}`,
      `source det ${landing.det.toFixed(3)}, world bbox ${JSON.stringify(roundBox(landing.expected, 3))} vs ${JSON.stringify(roundBox(landing.actual, 3))}, difference ${landing.boxGap.toFixed(6)} mm, worst vertex gap ${landing.vertexGap.toFixed(6)} mm over ${landing.vertices} vertices`,
    );
  }

  let closed = 0;
  const insideOut = [];
  const volumes = [];
  let worstAgreement = 1;
  for (const [key, mesh] of glb.geometries) {
    worstAgreement = Math.min(worstAgreement, normalAgreement(mesh));
    if (!isClosed(mesh)) continue;
    closed += 1;
    const volume = signedVolume(mesh);
    volumes.push(`${key} ${volume.toFixed(1)}`);
    if (!(volume > 0)) insideOut.push(key);
  }
  check(insideOut.length === 0, 'closed geometries face outward (positive signed volume)', `${closed} closed of ${glb.geometries.size}; mm^3: ${volumes.slice(0, 12).join(', ')}${volumes.length > 12 ? ', …' : ''}${insideOut.length ? `; inside-out: ${insideOut.join(', ')}` : ''}`);
  check(worstAgreement >= 0.98, 'vertex normals agree with triangle facing', `lowest share ${(worstAgreement * 100).toFixed(1)}%`);

  const drawn = file.parts.reduce((sum, p) => sum + (geoByKey.get(p.g)?.tris ?? 0), 0);
  check(
    file.totals.parts === file.parts.length && file.totals.groups === file.groups.length && file.totals.geos === file.geos.length && file.totals.tris === drawn && file.totals.glbBytes === glbBytes.byteLength,
    'totals match the lists and the GLB file size',
    `${file.totals.parts} parts, ${file.totals.groups} groups, ${file.totals.geos} geos, ${file.totals.tris} triangles drawn, ${file.totals.glbBytes} bytes`,
  );
  check(report.id === file.id && ['pass', 'warn', 'fail'].includes(report.result), '_report.json belongs to this bundle', `result ${report.result}`);

  for (const result of explodeChecks(file, glb.geometries)) check(result.ok, result.label, result.detail);

  if (options.parts !== undefined) check(file.parts.length === Number(options.parts), `expected ${options.parts} parts`, `found ${file.parts.length}`);
  if (options.mirrored !== undefined) check(mirroredParts.length === Number(options.mirrored), `expected ${options.mirrored} mirrored part(s)`, `found ${mirroredParts.length}: ${mirroredParts.map((p) => `${p.id} -> ${p.g}`).join(', ')}`);
  if (options.repeat !== undefined) {
    const [text, count] = options.repeat.split('=');
    const matches = file.parts.filter((p) => p.id.includes(text));
    const geometries = new Set(matches.map((p) => p.g));
    const matrices = new Set(matches.map((p) => p.m.join(',')));
    check(matches.length === Number(count) && geometries.size === 1 && matrices.size === matches.length, `expected ${count} "${text}" parts sharing one geometry with different matrices`, `${matches.length} parts, geometry ${[...geometries].join('/')}, ${matrices.size} distinct matrices`);
  }

  if (authored) {
    console.log(`Against ${resolve(options.authored)}`);
    for (const result of authoredChecks(file, authored)) check(result.ok, result.label, result.detail);
  }

  if (options.top !== undefined) {
    const usesOf = new Map();
    for (const part of file.parts) usesOf.set(part.g, (usesOf.get(part.g) ?? 0) + 1);
    const nameOf = new Map(file.parts.map((p) => [p.g, p.name]));
    const heaviest = file.geos
      .map((geo) => ({ ...geo, uses: usesOf.get(geo.g) ?? 0, drawn: geo.tris * (usesOf.get(geo.g) ?? 0) }))
      .sort((a, b) => b.drawn - a.drawn || a.g.localeCompare(b.g))
      .slice(0, Number(options.top));
    console.log(`Heaviest ${heaviest.length} of ${file.geos.length} geometries, by triangles drawn:`);
    console.log('  geometry   tris  x uses  =  drawn  share   size mm  name');
    for (const geo of heaviest) {
      const share = file.totals.tris ? ((100 * geo.drawn) / file.totals.tris).toFixed(1) : '0.0';
      const size = boxDiagonal(geo.bbox).toFixed(0);
      console.log(`  ${geo.g.padEnd(8)} ${String(geo.tris).padStart(6)}  x ${String(geo.uses).padStart(4)}  = ${String(geo.drawn).padStart(6)}  ${share.padStart(4)}%  ${size.padStart(7)}  ${nameOf.get(geo.g) ?? '(no name)'}`);
    }
    console.log(`  Total drawn: ${file.totals.tris} triangles in ${file.totals.parts} parts; model.glb is ${glbBytes.byteLength} bytes (${(glbBytes.byteLength / 1024).toFixed(1)} KB)`);
  }

  const notRun = skipped.length ? `${skipped.length} check${skipped.length === 1 ? '' : 's'} could not be run (${skipped.join('; ')})` : '';
  if (failures) {
    console.log(`RESULT: ${failures} check(s) FAILED${notRun ? `, and ${notRun}` : ''}`);
    return 1;
  }
  if (notRun && options.strict) {
    console.log(`RESULT: FAILED, because --strict was given and ${notRun}`);
    return 1;
  }
  console.log(notRun ? `RESULT: no check failed, but ${notRun}. Run with --strict to count that as a failure.` : 'RESULT: all checks passed, none skipped');
  return 0;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(`check_bundle: ${error.stack ?? error.message}`);
    process.exit(1);
  },
);
