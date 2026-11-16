// Checks a converted bundle against a fixture's ground truth: what the generator put INTO the
// STEP file ("authored.json", written by tools/standin/build_standin.py) must be what comes OUT
// in parts.json. Used by `check_bundle.mjs --authored <authored.json>`.
//
// The name patterns below follow the stand-in server's naming (…CABLE…, …SCREW…, GPU-MODULE and
// so on); a different fixture needs names in the same style for the class checks to apply.
//
// authored.leaves is the part of the ground truth that owes nothing to the converter: for every
// placed part, the names on the way down from the root, the world placement the generator
// multiplied together itself, and the box OCCT measured on the placed exact solid. Comparing
// those with parts.json is what catches a transposed rotation, a parent and child multiplied the
// wrong way round, or a box that is too big for a part placed at an angle.

import { duplicateIds, isUnnamedId } from './ids.mjs';
import { boxDifference } from './matrix.mjs';

const ENVELOPE_TOLERANCE_MM = 2;
const TAB_TOLERANCE_MM = 1;
const TAB_NAME = 'ORIENTATION-TAB';
/** parts.json rounds placements to 6 decimals and authored.json to 9. */
export const MATRIX_TOLERANCE = 2e-6;
/**
 * How far a part's box (from its triangles) may sit from the box of the exact solid. Flat-sided
 * parts agree to the 1/64 mm position grid; a curved surface placed at an angle can fall short
 * by the gap between the curve and the straight triangle edges that stand in for it.
 */
export const LEAF_BOX_TOLERANCE_MM = 0.05;

/** Product name pattern -> the class every matching part must have. */
const CLASS_RULES = [
  ['cables', /CABLE/, 'cable'],
  ['screws', /SCREW/, 'fastener'],
  ['standoffs', /STANDOFF/, 'fastener'],
  ['power supplies', /(^|[-_])PSU/, 'module'],
  ['fan modules', /FAN-MODULE/, 'module'],
  ['drives', /NVME-DRIVE/, 'module'],
  ['cages', /CAGE/, 'sheet'],
];

const lastSegment = (id) => id.slice(id.lastIndexOf('/') + 1);
const plainShape = (g) => g.replace(/m$/, '');
const nameOf = (entry) => entry.inst ?? entry.name ?? '';
const negateFirstColumn = (m) => m.map((v, i) => (i % 4 === 0 ? 0 - v : v));
const worstGap = (a, b) => a.reduce((worst, v, i) => Math.max(worst, Math.abs(v - b[i])), 0);
/** True when the rotation part of a placement is not symmetric, i.e. it is a real turn and not a flip or half-turn. */
const isTurned = (m) => Math.max(Math.abs(m[1] - m[4]), Math.abs(m[2] - m[8]), Math.abs(m[6] - m[9])) > 1e-3;

/**
 * Pairs every part in parts.json with its authored leaf, by the names on the way down from the
 * root (instance name, else product name, else ""). Where several parts share those names (copies
 * with no instance name) each takes the authored leaf whose box is nearest.
 * The map is keyed by the part OBJECT, not its id, so that two parts wrongly sharing an id still pair separately.
 * @returns {{ pairs: Map<object, { path: string[], mirrored: boolean, m: number[], bbox: number[][] }>, problems: string[] }}
 */
export function pairAuthoredLeaves(file, authored) {
  const groupById = new Map(file.groups.map((group) => [group.id, group]));
  const pathOf = (part) => {
    const names = [nameOf(part)];
    for (let group = groupById.get(part.parent); group; group = groupById.get(group.parent)) names.unshift(nameOf(group));
    return names;
  };
  const pools = new Map();
  for (const leaf of authored.leaves ?? []) {
    const key = JSON.stringify(leaf.path);
    if (!pools.has(key)) pools.set(key, []);
    pools.get(key).push(leaf);
  }
  const pairs = new Map();
  const problems = [];
  for (const part of file.parts) {
    const key = JSON.stringify(pathOf(part));
    const pool = pools.get(key);
    if (!pool || pool.length === 0) {
      problems.push(`${part.id} has no authored placement under ${key}`);
      continue;
    }
    let best = 0;
    for (let i = 1; i < pool.length; i++) if (boxDifference(part.bbox, pool[i].bbox) < boxDifference(part.bbox, pool[best].bbox)) best = i;
    pairs.set(part, pool.splice(best, 1)[0]);
  }
  for (const [key, pool] of pools) if (pool.length) problems.push(`${pool.length} authored placement(s) under ${key} have no part`);
  return { pairs, problems };
}
const sorted = (list) => [...list].sort();
const sameList = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

/** Count of parts per product name, with "" standing for a part that has no name. */
function countByName(parts) {
  const counts = {};
  for (const part of parts) counts[part.name ?? ''] = (counts[part.name ?? ''] ?? 0) + 1;
  return counts;
}

/** Human-readable differences between two { key: count } maps; empty when they agree. */
function countDifferences(found, expected) {
  const out = [];
  for (const key of new Set([...Object.keys(found), ...Object.keys(expected)])) {
    if (found[key] !== expected[key]) out.push(`"${key}" found ${found[key] ?? 0}, authored ${expected[key] ?? 0}`);
  }
  return out;
}

/** Parts sharing a product name: how many, how many geometries, how many different placements. */
function repeatSummary(parts) {
  return { count: parts.length, geometries: [...new Set(parts.map((p) => p.g))], placements: new Set(parts.map((p) => p.m.join(','))).size };
}

/** How far two directions may differ, component by component (the bundle rounds an axis to 6 decimals). */
export const AXIS_TOLERANCE = 1e-4;
/** The same for a direction worked out from two blown-up positions (distances are rounded to 0.001 mm). */
export const HOVER_AXIS_TOLERANCE = 1e-3;

/**
 * The blow-up against authored.leaving: the direction every part leaves in, the order parts come
 * off in, which part is the base and which sub-assemblies and declared sets of parts move as one
 * piece. The fixture decides these from how the model was designed (tools/standin/build_standin.py,
 * leaving_truth), so a wrong answer from the explode analysis shows up here.
 *
 * A screw set at an angle (the two in the tilted air duct) does not travel along its own axis: it
 * ends above its own hole in the part it fastens, and that part has gone straight up. What must
 * lie along the screw's own axis is the last stretch, from where its hole ends up to where the
 * screw ends up; that is what is compared for those screws.
 *
 * A fastener's host (the part it rides with) is checked against the same truth: the fixture knows
 * which part every screw holds down. The host must be that part (the first of them to come away)
 * whenever that part leaves roughly the way the screw points, and there must be none otherwise:
 * a screw driven in from above into a cage that is pulled out forwards stays over its hole, and
 * a standoff holds nothing down. For a fastener with a host, its own travel less the host's must
 * lie along the screw's own axis as the fixture placed it, head first.
 * @returns {{ ok: boolean, label: string, detail: string }[]}
 */
export function leavingChecks(file, authored) {
  const { leaving } = authored;
  const { parts, groups } = file;
  const results = [];
  const check = (ok, label, detail = '') => results.push({ ok: Boolean(ok), label, detail: String(detail) });
  const listed = (list, n = 6) => `${list.slice(0, n).join('; ')}${list.length > n ? `; and ${list.length - n} more` : ''}`;

  const without = parts.filter((p) => !p.explode);
  check(without.length === 0, 'every part has blow-up data to compare with authored.leaving', without.length ? `${without.length} parts without, for example ${without[0].id}` : `${parts.length} parts`);
  if (without.length) return results;

  const base = parts.filter((p) => p.explode.layer === 0).map((p) => p.name ?? '');
  check(base.length === 1 && base[0] === leaving.base, `the base is "${leaving.base}" and nothing else`, `layer 0: ${base.map((name) => `"${name}"`).join(', ') || 'no part'}`);

  // "+localZ" is the part's own Z axis as the fixture placed it: the third column of the authored placement.
  const { pairs } = pairAuthoredLeaves(file, authored);
  const expectedAxis = (part) => {
    const byInstance = part.inst !== null ? leaving.byInstance?.[part.inst] : undefined;
    const wanted = byInstance ?? leaving.byProductName[part.name ?? ''];
    if (wanted !== '+localZ') return Array.isArray(wanted) ? wanted : null;
    const leaf = pairs.get(part);
    if (!leaf) return null;
    const column = [leaf.m[2], leaf.m[6], leaf.m[10]];
    const length = Math.hypot(...column);
    return column.map((v) => v / length);
  };
  const byInstance = new Map(parts.filter((p) => p.inst !== null).map((p) => [p.inst, p]));
  /** The part a screw holds down that comes away first (authored.afterByInstance lists [held part, screw]). */
  const fastenedPart = (screw) => {
    let first = null;
    for (const [held, inst] of leaving.afterByInstance ?? []) {
      const part = inst === screw.inst ? byInstance.get(held) : undefined;
      if (part && (first === null || part.explode.layer < first.explode.layer)) first = part;
    }
    return first;
  };
  const wrong = [];
  let compared = 0;
  let ownAxis = 0;
  let tilted = 0;
  let byLastStretch = 0;
  for (const part of parts) {
    if ((part.name ?? '') === leaving.base) continue;
    const expected = expectedAxis(part);
    if (!expected) {
      wrong.push(`${part.id}: the fixture gives no direction for "${part.name ?? ''}"`);
      continue;
    }
    compared += 1;
    let found = part.explode.axis;
    let tolerance = AXIS_TOLERANCE;
    let what = 'leaves along';
    if (leaving.byProductName[part.name ?? ''] === '+localZ') {
      ownAxis += 1;
      const held = fastenedPart(part);
      if (expected.some((v) => Math.abs(v) > 1e-6 && Math.abs(v) < 1 - 1e-6)) {
        tilted += 1;
        if (held && worstGap(held.explode.axis, expected) > AXIS_TOLERANCE) {
          const stretch = part.explode.axis.map((c, k) => c * part.explode.dist - held.explode.axis[k] * held.explode.dist);
          const length = Math.hypot(...stretch);
          if (!(length > 0.5)) {
            wrong.push(`${part.id} does not end beyond its hole in ${held.id}`);
            continue;
          }
          found = stretch.map((v) => Math.round((v / length) * 1e6) / 1e6);
          tolerance = HOVER_AXIS_TOLERANCE;
          what = `ends, seen from its hole in ${lastSegment(held.id)}, along`;
          byLastStretch += 1;
        }
      }
    }
    if (worstGap(found, expected) > tolerance) wrong.push(`${part.id} ${what} [${found.join(', ')}], authored [${expected.map((v) => Math.round(v * 1e6) / 1e6).join(', ')}]`);
  }
  check(
    wrong.length === 0 && compared > 0,
    'every part leaves in its authored direction (screws and standoffs: along their own axis as placed; a screw set at an angle: ending above its own hole, along its own axis)',
    wrong.length ? listed(wrong, 4) : `${compared} parts, ${ownAxis} of them along their own axis, ${tilted} of those at an angle, ${byLastStretch} of those checked from their hole in the part they fasten`,
  );

  const layersOf = (matches) => parts.filter(matches).map((p) => p.explode.layer);
  const orderProblems = (pairsOf, matcher, word) => {
    const problems = [];
    for (const [later, earlier] of pairsOf ?? []) {
      const after = layersOf(matcher(later));
      const before = layersOf(matcher(earlier));
      if (after.length === 0 || before.length === 0) problems.push(`no part ${word} "${after.length === 0 ? later : earlier}"`);
      else if (!(Math.min(...after) > Math.max(...before))) problems.push(`"${later}" (layer ${Math.min(...after)}) does not come off after "${earlier}" (layer ${Math.max(...before)})`);
    }
    return problems;
  };
  const byName = orderProblems(leaving.after, (name) => (p) => (p.name ?? '') === name, 'named');
  check(byName.length === 0 && (leaving.after ?? []).length > 0, 'parts come off in the authored order: lid before what is under it, what stands on a part before that part', byName.length ? listed(byName, 4) : `${leaving.after.length} pairs of product names`);
  const screwOrder = orderProblems(leaving.afterByInstance, (inst) => (p) => p.inst === inst, 'placed as');
  check(screwOrder.length === 0 && (leaving.afterByInstance ?? []).length > 0, 'every screw comes off before the part it holds down', screwOrder.length ? listed(screwOrder, 4) : `${leaving.afterByInstance.length} screw and part pairs`);

  // Hosts: the part each fastener rides with, from the fixture's own list of what each screw holds down.
  const hostProblems = [];
  const hostNames = new Set();
  let riding = 0;
  let staying = 0;
  for (const part of parts) {
    if (part.class !== 'fastener') {
      if (part.explode.host !== undefined) hostProblems.push(`${part.id} carries a host but is not a fastener`);
      continue;
    }
    const own = leaving.byProductName[part.name ?? ''] === '+localZ' ? expectedAxis(part) : null;
    const held = fastenedPart(part);
    const rides = Boolean(held && own) && held.explode.axis.reduce((sum, c, k) => sum + c * own[k], 0) > 0.5;
    const expected = rides ? held.id : null;
    if (part.explode.host === undefined) hostProblems.push(`${part.id} does not say whether it has a host`);
    else if (part.explode.host !== expected) hostProblems.push(`${part.id} has host ${JSON.stringify(part.explode.host)}, authored ${JSON.stringify(expected)}`);
    else if (expected === null) staying += 1;
    else {
      riding += 1;
      hostNames.add(held.inst ?? lastSegment(held.id));
      const clear = part.explode.axis.map((c, k) => c * part.explode.dist - held.explode.axis[k] * held.explode.dist);
      const length = Math.hypot(...clear);
      if (!(length > 0.5)) hostProblems.push(`${part.id} does not end beyond its hole in ${held.id}`);
      else if (worstGap(clear.map((v) => v / length), own) > HOVER_AXIS_TOLERANCE) hostProblems.push(`${part.id}: its travel less that of ${lastSegment(held.id)} runs along [${clear.map((v) => Math.round((v / length) * 1e4) / 1e4).join(', ')}], its own axis is [${own.map((v) => Math.round(v * 1e4) / 1e4).join(', ')}]`);
      else if (part.explode.layer > held.explode.layer) hostProblems.push(`${part.id} (layer ${part.explode.layer}) leaves later than its host (layer ${held.explode.layer})`);
    }
  }
  check(
    hostProblems.length === 0 && riding > 0,
    'every fastener names as its host the part it holds down and rides with, comes clear of it along its own axis, head first, and a fastener that rides with nothing names none',
    hostProblems.length ? listed(hostProblems, 4) : `${riding} fasteners ride with ${[...hostNames].sort().join(', ')}; ${staying} stay over their holes and name no host`,
  );

  // Units: whole sub-assemblies by product name (found by the converter itself: source 'auto'),
  // and sets of parts by instance name, the largest first (declared in the hints: source 'author').
  const unitGroups = new Set(groups.filter((g) => (leaving.rigidUnits ?? []).includes(g.name)).map((g) => g.id));
  const setKey = new Map();
  for (const set of leaving.rigidPartSets ?? []) for (const inst of set) setKey.set(inst, byInstance.get(set[0])?.id ?? `(no part placed as "${set[0]}")`);
  const inSet = (p) => p.inst !== null && setKey.has(p.inst);
  const expectedUnit = (p) => (inSet(p) ? setKey.get(p.inst) : unitGroups.has(p.parent) ? p.parent : null);
  const unitProblems = [
    ...parts.filter((p) => p.explode.unit !== expectedUnit(p)).map((p) => `${p.id} has unit ${JSON.stringify(p.explode.unit)}, authored ${JSON.stringify(expectedUnit(p))}`),
    ...parts.filter((p) => p.explode.source !== (inSet(p) ? 'author' : 'auto')).map((p) => `${p.id} has source "${p.explode.source}"`),
  ];
  check(
    unitProblems.length === 0 && unitGroups.size > 0,
    'exactly the authored sub-assemblies and declared sets of parts move as one piece, and every other group comes apart',
    unitProblems.length ? listed(unitProblems, 3) : `${unitGroups.size} units named ${(leaving.rigidUnits ?? []).join(', ')}; ${(leaving.rigidPartSets ?? []).length} declared set(s) of parts, marked as declared by the author`,
  );
  return results;
}

/**
 * @param {object} file      parts.json (PartsFile)
 * @param {object} authored  authored.json
 * @returns {{ ok: boolean, label: string, detail: string }[]}
 */
export function authoredChecks(file, authored) {
  const { parts, groups } = file;
  const results = [];
  const check = (ok, label, detail = '') => results.push({ ok: Boolean(ok), label, detail: String(detail) });

  check(
    file.units === authored.units && file.up === authored.up && file.front === authored.front,
    'units, up and front are as authored',
    `${file.units} ${file.up} ${file.front} vs ${authored.units} ${authored.up} ${authored.front}`,
  );
  check(parts.length === authored.leafCount, 'part count equals authored.leafCount', `${parts.length} vs ${authored.leafCount}`);

  const shapes = new Set(parts.map((p) => plainShape(p.g)));
  if (authored.protoCount !== undefined) check(shapes.size === authored.protoCount, 'distinct part shapes equal authored.protoCount', `${shapes.size} vs ${authored.protoCount}`);
  if (authored.groupCount !== undefined) {
    const subAssemblies = groups.filter((g) => g.parent !== null).length;
    check(subAssemblies === authored.groupCount, 'sub-assembly count equals authored.groupCount', `${subAssemblies} (+${groups.length - subAssemblies} root) vs ${authored.groupCount}`);
  }

  const mirrored = sorted(parts.filter((p) => p.mirrored).map((p) => p.inst ?? lastSegment(p.id)));
  check(sameList(mirrored, sorted(authored.mirroredOccurrences)), 'exactly the authored occurrences are mirrored', `[${mirrored.join(', ')}] vs [${sorted(authored.mirroredOccurrences).join(', ')}]`);

  const differences = countDifferences(countByName(parts), authored.byProductName);
  check(differences.length === 0, 'per product name, the part count equals authored.byProductName', differences.length ? differences.join('; ') : `${Object.keys(authored.byProductName).length} names`);

  const unnamed = parts.filter((p) => p.name === null);
  check(
    unnamed.length === (authored.unnamedCount ?? authored.byProductName[''] ?? 0) && unnamed.every((p) => isUnnamedId(p.id)),
    'every part without a name has an id segment starting "unnamed-"',
    `${unnamed.length} unnamed: ${unnamed.map((p) => p.id).join(', ')}`,
  );
  if (authored.unnamedInstanceCount !== undefined) {
    const noInstance = parts.filter((p) => p.inst === null).length;
    check(noInstance === authored.unnamedInstanceCount, 'occurrences without an instance name equal authored.unnamedInstanceCount', `${noInstance} vs ${authored.unnamedInstanceCount}`);
  }

  const allIds = [...groups.map((g) => g.id), ...parts.map((p) => p.id)];
  const dupes = duplicateIds(allIds);
  check(dupes.length === 0, 'ids are unique', dupes.length ? dupes.join(', ') : `${allIds.length} ids`);

  const envelopeGap = boxDifference(file.bbox, authored.envelope);
  check(envelopeGap <= ENVELOPE_TOLERANCE_MM, `overall bbox equals authored.envelope within ${ENVELOPE_TOLERANCE_MM} mm`, `${JSON.stringify(file.bbox)} vs ${JSON.stringify(authored.envelope)}, worst difference ${envelopeGap.toFixed(3)} mm`);

  // The tab sits off-centre on all three axes, so a flipped or swapped axis moves it.
  const tabs = parts.filter((p) => p.name === TAB_NAME);
  const centre = tabs.length === 1 ? tabs[0].bbox[0].map((min, k) => (min + tabs[0].bbox[1][k]) / 2) : null;
  const tabGap = centre ? Math.max(...centre.map((v, k) => Math.abs(v - authored.orientationTab.centre[k]))) : Infinity;
  check(tabGap <= TAB_TOLERANCE_MM, `${TAB_NAME} sits at authored.orientationTab.centre within ${TAB_TOLERANCE_MM} mm`, centre ? `${JSON.stringify(centre)} vs ${JSON.stringify(authored.orientationTab.centre)}, worst difference ${tabGap.toFixed(3)} mm` : `${tabs.length} parts named ${TAB_NAME}`);

  for (const [what, pattern, cls] of CLASS_RULES) {
    const matching = parts.filter((p) => p.name && pattern.test(p.name));
    const wrong = matching.filter((p) => p.class !== cls);
    check(matching.length > 0 && wrong.length === 0, `${what} are class "${cls}"`, wrong.length ? wrong.map((p) => `${p.id} is "${p.class}"`).join(', ') : `${matching.length} parts`);
  }

  // A GPU module is a sub-assembly: its shroud and IO bracket are classed with the module, while
  // its bare board is a "pcb" like every other board (the name says PCB, and pcb outranks module).
  const gpuGroups = new Set(groups.filter((g) => /GPU-MODULE/.test(g.name ?? '')).map((g) => g.id));
  const gpuParts = parts.filter((p) => gpuGroups.has(p.parent));
  const gpuWrong = gpuParts.filter((p) => p.class !== (/PCB/.test(p.name ?? '') ? 'pcb' : 'module'));
  check(gpuParts.length > 0 && gpuWrong.length === 0, 'GPU module parts are class "module" (the GPU board itself is "pcb")', gpuWrong.length ? gpuWrong.map((p) => `${p.id} is "${p.class}"`).join(', ') : `${gpuParts.length} parts in ${gpuGroups.size} GPU modules`);

  const screwNames = Object.keys(authored.byProductName).filter((name) => /SCREW/.test(name));
  for (const name of screwNames) {
    const screws = repeatSummary(parts.filter((p) => p.name === name));
    check(
      screws.count === authored.byProductName[name] && screws.geometries.length === 1 && screws.placements === screws.count,
      `the ${authored.byProductName[name]} "${name}" parts share one geometry key`,
      `${screws.count} parts, geometry ${screws.geometries.join('/')}, ${screws.placements} different placements`,
    );
  }
  check(screwNames.length > 0, 'the fixture has a repeated screw', `${screwNames.length} screw product names`);

  // Every GPU module must hold the same set of parts, each one the same shape in all modules.
  const gpuNames = sorted(new Set(gpuParts.map((p) => p.name ?? '')));
  for (const name of gpuNames) {
    const members = gpuParts.filter((p) => (p.name ?? '') === name);
    const shared = repeatSummary(members);
    const modules = new Set(members.map((p) => p.parent)).size;
    check(
      shared.count === gpuGroups.size && modules === gpuGroups.size && shared.geometries.length === 1 && shared.placements === shared.count,
      `the ${gpuGroups.size} GPU modules share one geometry key for "${name}"`,
      `${shared.count} parts in ${modules} modules, geometry ${shared.geometries.join('/')}, ${shared.placements} different placements`,
    );
  }
  const wanted = [/PCB/, /SHROUD/, /BRACKET/];
  check(gpuGroups.size > 1 && wanted.every((pattern) => gpuNames.some((name) => pattern.test(name))), 'each GPU module has a PCB, a shroud and a bracket', `${gpuGroups.size} modules, parts: ${gpuNames.join(', ')}`);

  // The stand-in writes vendor numbers as "<number>_<description>"; names without "_" carry none.
  const wrongNumbers = parts.filter((p) => p.pn !== (p.name?.includes('_') ? p.name.slice(0, p.name.indexOf('_')) : null));
  const numbered = new Set(parts.filter((p) => p.pn !== null).map((p) => p.name)).size;
  check(wrongNumbers.length === 0 && numbered > 0, 'the part number is the text before "_" in the product name, and null without one', wrongNumbers.length ? [...new Set(wrongNumbers.map((p) => `${p.name} -> ${p.pn}`))].join(', ') : `${numbered} product names carry a number`);

  for (const name of authored.duplicateProductNames ?? []) {
    const distinct = new Set(parts.filter((p) => p.name === name).map((p) => plainShape(p.g))).size;
    check(distinct > 1, `the duplicate name "${name}" still covers different shapes`, `${distinct} shapes`);
  }

  if (authored.uncolouredLeafCount !== undefined) {
    const uncoloured = parts.filter((p) => p.colour === null).length;
    check(uncoloured === authored.uncolouredLeafCount, 'uncoloured part count equals authored.uncolouredLeafCount', `${uncoloured} vs ${authored.uncolouredLeafCount}`);
  }
  if (authored.colourByProductName) {
    // A placement painted on its own (authored.colourByInstance) wins over its part's colour.
    const painted = authored.colourByInstance ?? {};
    const expected = (p) => (p.inst !== null && p.inst in painted ? painted[p.inst] : authored.colourByProductName[p.name]);
    const wrongColours = parts
      .filter((p) => (p.name in authored.colourByProductName || (p.inst !== null && p.inst in painted)) && p.colour !== expected(p))
      .map((p) => `${p.inst !== null && p.inst in painted ? p.inst : p.name} ${p.colour} (authored ${expected(p)})`);
    check(
      wrongColours.length === 0,
      'every colour equals authored.colourByProductName',
      wrongColours.length ? [...new Set(wrongColours)].join(', ') : `${Object.keys(authored.colourByProductName).length} product names, ${Object.keys(painted).length} placement(s) painted on their own`,
    );
  }

  if (authored.leaves) {
    const { pairs, problems } = pairAuthoredLeaves(file, authored);
    check(problems.length === 0, 'every part pairs with one authored placement (same names from the root down)', problems.length ? problems.slice(0, 5).join('; ') : `${pairs.size} parts`);
    let worstMatrix = { gap: 0, id: null };
    let worstBox = { gap: 0, id: null };
    for (const part of parts) {
      const leaf = pairs.get(part);
      if (!leaf) continue;
      // The bundle never stores a mirror in a matrix: a mirrored part keeps the authored placement with its first column negated.
      const matrixGap = worstGap(part.m, leaf.mirrored ? negateFirstColumn(leaf.m) : leaf.m);
      if (matrixGap > worstMatrix.gap) worstMatrix = { gap: matrixGap, id: part.id };
      const boxGap = boxDifference(part.bbox, leaf.bbox);
      if (boxGap > worstBox.gap) worstBox = { gap: boxGap, id: part.id };
    }
    check(
      pairs.size > 0 && worstMatrix.gap <= MATRIX_TOLERANCE,
      'every placement equals the authored placement (a mirrored part: with its first column negated)',
      `worst difference ${worstMatrix.gap.toExponential(2)}${worstMatrix.id ? ` at ${worstMatrix.id}` : ''} over ${pairs.size} parts`,
    );
    check(
      pairs.size > 0 && worstBox.gap <= LEAF_BOX_TOLERANCE_MM,
      `every part's box equals the authored box of the placed exact solid within ${LEAF_BOX_TOLERANCE_MM} mm`,
      `worst difference ${worstBox.gap.toFixed(4)} mm${worstBox.id ? ` at ${worstBox.id}` : ''} over ${pairs.size} parts`,
    );
  }

  if (authored.tiltedGroups) {
    check(authored.tiltedGroups.length > 0, 'the fixture has a sub-assembly placed at an angle that is not a multiple of 90 degrees', authored.tiltedGroups.join(', '));
    for (const name of authored.tiltedGroups) {
      const group = groups.find((g) => nameOf(g) === name);
      const inside = group ? parts.filter((p) => p.parent === group.id) : [];
      const turned = inside.filter((p) => isTurned(p.m));
      check(inside.length >= 2 && turned.length === inside.length, `the parts of the tilted sub-assembly "${name}" sit at an angle in the bundle`, `${turned.length} of ${inside.length} parts turned`);
    }
  }

  if (authored.leaving) results.push(...leavingChecks(file, authored));

  for (const cable of authored.cablesWithGeometry ?? []) {
    const found = parts.filter((p) => p.name === cable.name && (cable.instance === undefined || p.inst === cable.instance));
    check(found.length === 1 && found[0].class === 'cable', `cable "${cable.instance ?? cable.name}" is in the bundle as one "cable" part`, found.map((p) => `${p.id} (${p.class})`).join(', ') || 'not found');
  }
  const ghosts = (authored.cablesWithoutGeometry ?? []).filter((cable) => parts.some((p) => p.name === cable.name)).map((cable) => cable.name);
  check(ghosts.length === 0, 'cables authored without geometry are absent from the bundle', ghosts.join(', ') || `${(authored.cablesWithoutGeometry ?? []).length} cables`);

  return results;
}
