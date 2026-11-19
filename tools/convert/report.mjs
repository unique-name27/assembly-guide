// Builds _report.json (ReportFile in src/schema/parts.ts): PASS / WARN / FAIL checks worded for
// someone who does not use CAD, plus the budgets and the heaviest shapes.
//
// Wording rules: say what was found in everyday words, explain a technical word the first time
// it appears ("triangles"), and end every warning or failure with what the reader can do about it.

import { SIMPLIFY_SLACK } from './geometry.mjs';
import { isUnnamedId } from './ids.mjs';

export const TRI_LIMIT = 1_500_000;
export const GLB_BYTE_LIMIT = 8 * 1024 * 1024;
export const DIAGONAL_RANGE_MM = [100, 3000];
/**
 * Blown apart, the model may reach, along each axis, the LARGER of BLOWN_SIZE_LIMIT times its own
 * assembled size along that axis and BLOWN_WHOLE_LIMIT times its longest assembled side, before
 * the report warns. (The analysis aims for 3 and 1.3; a flat machine is stacked along its thin
 * axis, so that axis is judged against the whole model, not against itself.)
 */
export const BLOWN_SIZE_LIMIT = 3.25;
export const BLOWN_WHOLE_LIMIT = 1.35;
/** Fewer moving parts than this are too few to judge the up direction by. */
export const UP_CHECK_MIN_PARTS = 4;

/** How many single-character changes turn one text into the other. */
function editDistance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/** The ending of an id: its last number and its "#n" ("...-plain-v1-2#0" ends in "2#0"), or null. */
const endingOf = (id) => /(\d+#\d+)$/.exec(id)?.[1] ?? null;

/**
 * The real ids closest to a mistyped one: none when nothing is close. When several are equally
 * close, only those with the same ending as the mistyped id are kept (a person who copies the
 * suggestion must not bind the wrong screw of a row); more than one left means none can be picked.
 * @returns {string[]}
 */
export function closestIds(wrong, ids) {
  let best = [];
  let least = Infinity;
  for (const id of ids) {
    const distance = editDistance(wrong, id);
    if (distance < least) [best, least] = [[id], distance];
    else if (distance === least) best.push(id);
  }
  if (!(least <= Math.max(2, Math.floor(wrong.length / 4)))) return [];
  if (best.length < 2) return best;
  const ending = endingOf(wrong);
  const same = best.filter((id) => ending !== null && endingOf(id) === ending);
  return same.length === 1 ? same : best;
}

/** The real id closest to a mistyped one, or null when nothing is close or several are just as close. */
export function closestId(wrong, ids) {
  const found = closestIds(wrong, ids);
  return found.length === 1 ? found[0] : null;
}

const RANK = { pass: 0, warn: 1, fail: 2 };

/** The worst level among the checks; an empty list passes. */
export function worstLevel(checks) {
  return checks.reduce((worst, check) => (RANK[check.level] > RANK[worst] ? check.level : worst), 'pass');
}

const count = (n) => n.toLocaleString('en-US');
const plural = (n, one, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;
const megabytes = (bytes) => (bytes / (1024 * 1024)).toFixed(2);
const TRIANGLES = 'triangles (the small flat pieces every 3D shape is built from)';

/** At most this many different names are spelt out for one set; the rest are counted. */
export const SET_NAMES_SHOWN = 4;

/**
 * A set of parts in words, for a person: the parts that are not fasteners first, then the
 * fasteners, with parts of the same name counted once ('4 x "M4 screw"'), and only the first few
 * names spelt out when there are many.
 * @param {{ name: string | null, fastener: boolean }[]} members
 */
export function setInWords(members) {
  const byName = new Map();
  for (const member of [...members.filter((m) => !m.fastener), ...members.filter((m) => m.fastener)]) {
    const key = member.name ?? '';
    byName.set(key, (byName.get(key) ?? 0) + 1);
  }
  const words = [...byName].map(([name, n]) => {
    const what = name ? `"${name}"` : n === 1 ? 'a part without a name' : 'parts without a name';
    return n === 1 ? what : `${count(n)} x ${what}`;
  });
  const shown = words.slice(0, SET_NAMES_SHOWN);
  const hidden = [...byName.values()].slice(SET_NAMES_SHOWN).reduce((sum, n) => sum + n, 0);
  if (hidden) shown.push(plural(hidden, 'other part'));
  return shown.length === 1 ? shown[0] : `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`;
}

/**
 * @param {object} facts
 * @param {string} facts.id                 guide id
 * @param {boolean} facts.complete          tree.json "complete"
 * @param {{ done: number, total: number }} facts.shapes   part shapes tessellated / in the file
 * @param {string[]} facts.pendingIds       parts left out because their shape is not read yet
 * @param {string[]} facts.emptyIds         parts left out because the CAD file gives them no surfaces
 * @param {string[]} [facts.notMeshedIds]   parts left out because the converter could not mesh any of their surfaces
 * @param {string[]} [facts.holedIds]       parts in the bundle that are missing some faces
 * @param {{ name: string | null, faces: number, skippedFaces: number, error: string | null }[]} [facts.faultyShapes]
 *        the part shapes behind notMeshedIds and holedIds
 * @param {string[]} [facts.emptyGroupIds]  groups (sub-assemblies) with nothing inside
 * @param {number} facts.assemblyDiagonal   millimetres
 * @param {number[] | null} [facts.assemblySize]   overall x, y, z extent in millimetres
 * @param {{ id: string, name: string | null, g: string, colour: string | null, mirrored: boolean, class?: string }[]} facts.parts
 *        (class is used to count the fasteners in a suggested set of parts)
 * @param {{ g: string, shape: string, name: string | null, tris: number, uses: number, trisOriginal: number, trisWelded: number, cap: number }[]} facts.geos
 *        `shape` is the source shape key, the same for a geometry and its mirrored variant;
 *        trisOriginal is the count as tessellated, trisWelded after welding, tris as written
 * @param {string[]} facts.duplicateIds
 * @param {number} facts.glbBytes
 * @param {object} [facts.explode]
 *        what the explode analysis found (the `info` of explodeAnalysis in explode.mjs), or
 *        { timedOut: true, maxSeconds } when it ran out of time, or { error } when it broke;
 *        left out, the blow-up checks are left out too
 * @param {'+Z' | '+Y'} [facts.up]            the declared up direction
 * @param {string[]} [facts.groupIds]         ids of every group, for suggesting the id a mistyped hint meant
 * @param {number} [facts.subAssemblies]      groups below the top one
 * @param {{ used: boolean, file: string | null, baseParts: number, units: number, unknownIds: string[], problems: string[] }} [facts.hints]
 *        the hints file as checked against the parts; left out, nothing is said about hints
 */
export function buildReport(facts) {
  const { parts, geos } = facts;
  const notMeshedIds = facts.notMeshedIds ?? [];
  const holedIds = facts.holedIds ?? [];
  const emptyGroupIds = facts.emptyGroupIds ?? [];
  const checks = [];
  const add = (code, level, message, data) => checks.push(data === undefined ? { code, level, message } : { code, level, message, data });

  // A file with nothing to draw must never pass: it would replace a working guide with an empty one.
  if (parts.length === 0) {
    add('NO_PARTS', 'fail', 'The file has no parts with a shape to show, so there is nothing to build a guide from. Check that the solid bodies were included when the file was exported from CAD (not only sketches, curves or empty sub-assemblies), then convert again.');
  } else {
    add('NO_PARTS', 'pass', `The guide shows ${plural(parts.length, 'part')}.`, { parts: parts.length });
  }

  // The check cannot know how big the real product is, so every wording gives the measured size
  // for the reader to compare; three side lengths mean more to most people than a diagonal.
  const diagonal = Math.round(facts.assemblyDiagonal);
  const size = facts.assemblySize ? facts.assemblySize.map((v) => count(Math.round(v))).join(' x ') : null;
  const sizeData = size ? { diagonalMm: diagonal, sizeMm: facts.assemblySize.map((v) => Math.round(v)) } : { diagonalMm: diagonal };
  const measured = size ? `${size} mm (${count(diagonal)} mm corner to corner)` : `${count(diagonal)} mm corner to corner`;
  if (parts.length === 0) {
    add('UNITS_SUSPECT', 'pass', 'There are no parts to measure, so the size of the assembly could not be checked.');
  } else if (diagonal < DIAGONAL_RANGE_MM[0]) {
    add('UNITS_SUSPECT', 'warn', `The whole assembly measures only ${measured}. If the real product is larger, the CAD file was probably exported in the wrong units: export it again in millimetres and convert again.`, sizeData);
  } else if (diagonal > DIAGONAL_RANGE_MM[1]) {
    add('UNITS_SUSPECT', 'warn', `The whole assembly measures ${measured}, which is ${(diagonal / 1000).toFixed(1)} m. If the real product is smaller, either the CAD file was exported in the wrong units or one part sits far away from the rest: check the export and convert again.`, sizeData);
  } else {
    add('UNITS_SUSPECT', 'pass', `The whole assembly measures about ${measured}, a believable size. If the real product is nowhere near that, the CAD file was exported in the wrong units.`, sizeData);
  }

  // Exactly the parts that are LISTED as "unnamed-…": the ones whose id could not be built from
  // an instance name or a product name. A part with only an instance name is not one of them.
  const unnamed = parts.filter((p) => isUnnamedId(p.id)).map((p) => p.id);
  if (unnamed.length === 1) {
    add('NAME_MISSING', 'warn', '1 part has no usable name in the CAD file (no name at all, or one without a single letter or digit). It still works, but it is listed as "unnamed-…" when you write instructions, which makes it harder to find. Naming it in CAD and exporting again fixes that.', { ids: unnamed });
  } else if (unnamed.length) {
    add('NAME_MISSING', 'warn', `${count(unnamed.length)} parts have no usable name in the CAD file (no name at all, or one without a single letter or digit). They still work, but they are listed as "unnamed-…" when you write instructions, which makes them harder to find. Naming them in CAD and exporting again fixes that.`, { ids: unnamed });
  } else {
    add('NAME_MISSING', 'pass', 'Every part has a name it can be listed under.');
  }

  // Counted on the geometry the parts really use. Two products that share a name AND have the
  // same shape end up on one geometry, so they do not count; a shape and its mirror image do not
  // count either (the "…m" key belongs to the same shape).
  const shapesByName = new Map();
  for (const part of parts) {
    if (part.name === null) continue;
    if (!shapesByName.has(part.name)) shapesByName.set(part.name, new Set());
    shapesByName.get(part.name).add(part.g.replace(/m$/, ''));
  }
  const sharedNames = [...shapesByName].filter(([, shapes]) => shapes.size > 1).map(([name, shapes]) => ({ name, shapes: shapes.size }));
  const whatToDo = 'check which part lights up when you match instructions to parts, or give the parts different names in CAD.';
  if (sharedNames.length === 1) {
    const [{ name, shapes }] = sharedNames;
    add('NAME_DUPLICATE', 'warn', `The name "${name}" is used for ${shapes} different shapes. An instruction that says "${name}" could mean ${shapes === 2 ? 'either' : 'any of them'}, so ${whatToDo}`, { names: sharedNames });
  } else if (sharedNames.length) {
    add('NAME_DUPLICATE', 'warn', `${count(sharedNames.length)} names are each used for more than one shape (for example "${sharedNames[0].name}"). An instruction that uses one of these names could mean more than one part, so ${whatToDo}`, { names: sharedNames });
  } else {
    add('NAME_DUPLICATE', 'pass', 'No name is used for two differently shaped parts.');
  }

  const mirrored = parts.filter((p) => p.mirrored).length;
  const mirroredMessage =
    mirrored === 0
      ? 'No part is a mirror image of another.'
      : mirrored === 1
        ? '1 part is a mirror image of another part (like a left and a right bracket). It was given its own shape so it shows the right way round. Nothing to do.'
        : `${count(mirrored)} parts are mirror images of other parts (like a left and a right bracket). Each was given its own shape so it shows the right way round. Nothing to do.`;
  add('MIRRORED_BAKED', 'pass', mirroredMessage, { count: mirrored });

  const uncoloured = parts.filter((p) => p.colour === null).length;
  const share = parts.length ? uncoloured / parts.length : 0;
  add(
    'NO_COLOUR',
    'pass',
    uncoloured
      ? `${count(uncoloured)} of ${plural(parts.length, 'part')} (${Math.round(share * 100)}%) ${uncoloured === 1 ? 'has' : 'have'} no colour in the CAD file. The viewer gives ${uncoloured === 1 ? 'it' : 'those'} a colour that suits the kind of part (metal, circuit board, cable and so on).`
      : 'Every part has a colour from the CAD file.',
    { count: uncoloured, share: Math.round(share * 1000) / 1000 },
  );

  const drawnTris = geos.reduce((sum, g) => sum + g.tris * g.uses, 0);
  // Shapes the simplifier could not bring down to their allowance (it leaves small overshoots alone).
  const overCap = geos.filter((g) => g.tris > g.cap * SIMPLIFY_SLACK).length;
  const triData = { drawn: drawnTris, limit: TRI_LIMIT, shapesOverTheirCap: overCap };
  if (drawnTris > TRI_LIMIT) {
    add('TRI_BUDGET', 'fail', `The 3D model is drawn with ${count(drawnTris)} ${TRIANGLES}, more than the ${count(TRI_LIMIT)} an ordinary laptop can show smoothly. The heaviest shapes are listed under "topOffenders": remove fine detail from them in CAD (threads, logos, hidden internals) or leave them out of the export, then convert again.`, triData);
  } else {
    add('TRI_BUDGET', 'pass', `The 3D model is drawn with ${count(drawnTris)} ${TRIANGLES}, ${drawnTris <= TRI_LIMIT / 2 ? 'well within' : 'within'} the ${count(TRI_LIMIT)} an ordinary laptop can show smoothly.`, triData);
  }

  if (facts.glbBytes > GLB_BYTE_LIMIT) {
    add('SIZE_BUDGET', 'fail', `The model file is ${megabytes(facts.glbBytes)} MB, more than the ${megabytes(GLB_BYTE_LIMIT)} MB that loads quickly over a normal connection. Remove fine detail from the heaviest shapes (see "topOffenders") or leave unneeded parts out of the export, then convert again.`, { bytes: facts.glbBytes, limit: GLB_BYTE_LIMIT });
  } else {
    add('SIZE_BUDGET', 'pass', `The model file is ${megabytes(facts.glbBytes)} MB, within the ${megabytes(GLB_BYTE_LIMIT)} MB that loads quickly over a normal connection.`, { bytes: facts.glbBytes, limit: GLB_BYTE_LIMIT });
  }

  if (facts.emptyIds.length || notMeshedIds.length) {
    const sentences = [];
    if (facts.emptyIds.length) {
      const one = facts.emptyIds.length === 1;
      sentences.push(`${plural(facts.emptyIds.length, 'part has', 'parts have')} nothing to show (no surfaces, only curves, points or an empty body) and ${one ? 'was' : 'were'} left out. Remove ${one ? 'it' : 'them'} from the CAD export, or export ${one ? 'it as a solid body' : 'them as solid bodies'}, then convert again.`);
    }
    if (notMeshedIds.length) {
      const one = notMeshedIds.length === 1;
      sentences.push(`${plural(notMeshedIds.length, 'part has', 'parts have')} surfaces in the CAD file, but the converter could not turn any of them into something it can draw, so ${one ? 'it was' : 'they were'} left out. Export ${one ? 'that part' : 'those parts'} again or repair ${one ? 'it' : 'them'} in CAD, then convert again; if ${one ? 'it looks' : 'they look'} fine in CAD, this is a fault in the converter worth reporting.`);
    }
    add('EMPTY_GEOMETRY', 'fail', sentences.join(' '), { ids: [...facts.emptyIds, ...notMeshedIds], noSurfaces: facts.emptyIds, notConverted: notMeshedIds });
  } else {
    add('EMPTY_GEOMETRY', 'pass', 'Every part has a shape to show.');
  }

  if (holedIds.length || notMeshedIds.length) {
    const sentences = [];
    if (holedIds.length) {
      const one = holedIds.length === 1;
      sentences.push(`${plural(holedIds.length, 'part is', 'parts are')} shown with some of ${one ? 'its' : 'their'} faces missing, because the converter could not turn those faces into something it can draw. Look at ${one ? 'it' : 'them'} on screen: if you see holes, repair or simplify ${one ? 'that part' : 'those parts'} in CAD and convert again.`);
    }
    if (notMeshedIds.length) {
      sentences.push(`${plural(notMeshedIds.length, 'part')} could not be converted at all and ${notMeshedIds.length === 1 ? 'is' : 'are'} missing from the guide (see the failure about parts that were left out).`);
    }
    add('MESH_INCOMPLETE', 'warn', sentences.join(' '), { ids: [...holedIds, ...notMeshedIds], withMissingFaces: holedIds, notConverted: notMeshedIds, shapes: facts.faultyShapes ?? [] });
  } else {
    add('MESH_INCOMPLETE', 'pass', 'Every face of every part was converted.');
  }

  if (emptyGroupIds.length) {
    const one = emptyGroupIds.length === 1;
    add('EMPTY_GROUP', 'warn', `${plural(emptyGroupIds.length, 'group of parts (a sub-assembly) has', 'groups of parts (sub-assemblies) have')} nothing inside. ${one ? 'It is' : 'They are'} kept as ${one ? 'an empty group' : 'empty groups'} and nothing else is affected. If parts are supposed to be in ${one ? 'it' : 'them'}, check that they were included in the CAD export; otherwise you can ignore this.`, { ids: emptyGroupIds });
  } else {
    add('EMPTY_GROUP', 'pass', 'Every group of parts has something in it.');
  }

  if (facts.duplicateIds.length) {
    add('ID_COLLISION', 'fail', `${plural(facts.duplicateIds.length, 'part id is', 'part ids are')} used more than once, so instructions could point at the wrong part. This is a fault in the converter, not in your file: please report it with the ids listed here.`, { ids: facts.duplicateIds });
  } else {
    add('ID_COLLISION', 'pass', 'Every part and every group of parts has its own id, so an instruction always points at exactly one thing.');
  }

  if (!facts.complete) {
    add('INCOMPLETE', 'fail', `The conversion stopped before the whole file was read: ${facts.shapes.done} of ${plural(facts.shapes.total, 'part shape')} are ready and ${plural(facts.pendingIds.length, 'part is', 'parts are')} still missing. Run the same convert command again; it carries on from where it stopped.`, { shapesDone: facts.shapes.done, shapesTotal: facts.shapes.total, missingParts: facts.pendingIds.length });
  } else {
    add('INCOMPLETE', 'pass', 'The whole file was read.');
  }

  // Welding alone can drop a few collapsed triangles; only a drop after welding is simplification.
  const simplified = geos.filter((g) => g.tris < g.trisWelded);
  add(
    'SIMPLIFIED',
    'pass',
    simplified.length
      ? `${plural(simplified.length, 'part shape')} had some fine detail removed so the guide stays smooth. Look at ${simplified.length === 1 ? 'it' : 'them'} on screen; if ${simplified.length === 1 ? 'it looks' : 'any look'} wrong, remove the detail in CAD instead and convert again.`
      : 'No part shape needed any detail removed.',
    { shapes: simplified.map((g) => ({ g: g.g, name: g.name, trisOriginal: g.trisOriginal, tris: g.tris, cap: g.cap })) },
  );

  // The hints file. A wrong id fails: a typo must never be passed over in silence.
  if (facts.hints && parts.length > 0) {
    const { used, file, baseParts, units, unknownIds, problems } = facts.hints;
    const named = file ? `The hints file ${file}` : 'The hints';
    if (unknownIds.length || problems.length) {
      const allIds = [...(facts.groupIds ?? []), ...parts.map((p) => p.id)];
      const sentences = [];
      if (unknownIds.length) {
        const listed = unknownIds.map((id) => {
          const meant = closestIds(id, allIds);
          if (meant.length === 1) return `"${id}" (did you mean "${meant[0]}"?)`;
          return meant.length > 1 ? `"${id}" (there are several close names, so none is suggested: look it up in parts.json)` : `"${id}"`;
        });
        sentences.push(`${named} ${unknownIds.length === 1 ? 'names an id that is' : `names ${count(unknownIds.length)} ids that are`} not in this model: ${listed.join(', ')}. Nothing was guessed in ${unknownIds.length === 1 ? 'its' : 'their'} place.`);
      }
      sentences.push(...problems);
      sentences.push('Correct the hints file and convert again. The ids to use are the ones in parts.json; converting once without a hints file gives you that list (add --hints none, so that a hints file beside the STEP file is not used either).');
      add('EXPLODE_HINTS', 'fail', sentences.join(' '), { file, unknownIds, problems });
    } else if (used) {
      const said = [];
      if (baseParts) said.push(`${plural(baseParts, 'part')} as the base`);
      if (units) said.push(`${plural(units, 'set')} of parts that move as one piece`);
      add('EXPLODE_HINTS', 'pass', `${named} was used. It names ${said.length ? said.join(' and ') : 'nothing, so everything was worked out from the shapes'}.`, { file, baseParts, units });
    } else {
      add('EXPLODE_HINTS', 'pass', 'No hints file was used: the base, and the parts that move as one piece, were worked out from the shapes.', { file: null, baseParts: 0, units: 0 });
    }
  }

  if (facts.explode?.timedOut && parts.length > 0) {
    const allowed = facts.explode.maxSeconds;
    add('EXPLODE_FALLBACK', 'warn', `The blow-up was not worked out, because the converter ran out of time (${count(allowed)} ${allowed === 1 ? 'second was' : 'seconds were'} allowed). The parts stay where they are when the guide blows the model apart; everything else in the guide works. Convert again and allow more time, for example with --max-seconds ${Math.max(600, Math.ceil(allowed * 4))}.`, { timedOut: true, maxSeconds: allowed });
  } else if (facts.explode?.error && parts.length > 0) {
    add('EXPLODE_FALLBACK', 'warn', 'The blow-up could not be worked out, so the parts stay where they are when the guide blows the model apart. Everything else in the guide works. This is a fault in the converter, not in your file: please report it with the text listed here.', { error: facts.explode.error });
  } else if (facts.explode && parts.length > 0) {
    const { fallbackIds, layers, sizeRatio } = facts.explode;
    const baseIds = facts.explode.baseIds ?? (facts.explode.baseId ? [facts.explode.baseId] : []);
    const blowUpData = { ids: fallbackIds, layers, base: facts.explode.baseId, baseParts: baseIds.length, movesAsOnePiece: facts.explode.units, pastALip: facts.explode.lipIds ?? [] };
    if (fallbackIds.length) {
      const one = fallbackIds.length === 1;
      add('EXPLODE_FALLBACK', 'warn', `${plural(fallbackIds.length, 'part is', 'parts are')} boxed in: whichever way ${one ? 'it goes' : 'they go'}, something that never comes off is in the way, or ${one ? 'it is' : 'they are'} locked together with another part, so no straight way out was found. In the blow-up ${one ? 'it is' : 'they are'} simply lifted straight up (a screw: along its own length) and may pass through another part on the way. Look at ${one ? 'it' : 'them'} in the blow-up; if that looks wrong, the direction can be set by hand when the guide is written. If parts are put together first and fitted as one piece (fans screwed under a cover, say), list them under "units" in a hints file and convert again: then they come off together.`, blowUpData);
    } else if (layers === 0) {
      add('EXPLODE_FALLBACK', 'pass', 'There is only one part, so there is nothing to blow apart.', blowUpData);
    } else {
      add('EXPLODE_FALLBACK', 'pass', `Every part has a clear way out, so the blow-up could be worked out for all of them: the parts come off in ${plural(layers, 'round')}, each in a direction where nothing is in its way.`, blowUpData);
    }

    // Which part everything is taken off. Named, so that a wrong pick is seen.
    const nameOfId = (id) => parts.find((p) => p.id === id)?.name ?? null;

    // Boxed-in screws on the inside of a part that comes off: the set is probably fitted as one piece.
    const suggested = facts.explode.suggestedUnits ?? [];
    if (suggested.length) {
      const fastenerIds = new Set(parts.filter((p) => p.class === 'fastener').map((p) => p.id));
      const boxedIn = new Set(fallbackIds);
      const screws = suggested.flat().filter((id) => fastenerIds.has(id) && boxedIn.has(id)).length;
      const many = suggested.length > 1;
      const sets = suggested.map((ids, n) => `${many ? `set ${n + 1}: ` : ''}${setInWords(ids.map((id) => ({ name: nameOfId(id), fastener: fastenerIds.has(id) })))}`);
      const opening = screws === 1 ? '1 of the boxed-in parts is a screw or similar fastener that sits' : `${count(screws)} of the boxed-in parts are screws or similar fasteners that sit`;
      add(
        'EXPLODE_UNITS_SUGGESTED',
        'warn',
        `${opening} on the inside of a part that could come off, so ${screws === 1 ? 'it' : 'they'} cannot be taken out while the product is closed. That usually means ${many ? 'each set below is' : 'the set below is'} put together first and fitted as one piece. ${many ? 'The sets are' : 'The set is'} ${sets.join('; ')}. To try ${many ? 'them' : 'it'}, list ${many ? 'each set' : 'the set'} under "units" in a hints file, convert again and look at the blow-up again. When it can, the convert command writes such a file for you and prints the command that uses it.`,
        { ids: suggested.flat(), units: suggested },
      );
    }
    const baseData = { ids: baseIds, source: facts.explode.baseSource ?? 'auto' };
    // A part that comes off downwards goes through where a floor would be: the base may be missing its floor.
    const downIds = facts.explode.leaving?.downIds ?? [];
    if (downIds.length) {
      const one = downIds.length === 1;
      const start = `${plural(downIds.length, 'part comes', 'parts come')} off downwards.`;
      const unless = `If ${one ? 'it really is' : 'they really are'} fitted from below (feet, a bottom cover), nothing needs to change.`;
      const downData = { ids: downIds, baseIds, source: baseData.source };
      if (baseData.source === 'author') {
        add('EXPLODE_BASE', 'warn', `${start} Check that the base named in the hints file includes the floor, the part everything else stands on: with the floor left out, the parts above it are taken off through where it was. ${unless}`, downData);
      } else {
        const name = baseIds.length ? nameOfId(baseIds[0]) : null;
        add('EXPLODE_BASE', 'warn', `${start} The base was picked automatically (${name ? `"${name}"` : 'a part without a name'}, ${baseIds[0] ?? 'no id'}) and may not be the floor of the model. Look at the blow-up; if the wrong part stays put, name the floor, and the walls if they are separate parts, under "base" in a hints file and convert again. ${unless}`, downData);
      }
    } else if (baseData.source === 'author') {
      add('EXPLODE_BASE', 'pass', `The base is the ${plural(baseIds.length, 'part')} named in the hints file: ${baseIds.length === 1 ? 'it stays' : 'they stay'} put and everything else is taken off ${baseIds.length === 1 ? 'it' : 'them'}.`, baseData);
    } else if (baseIds.length) {
      const name = nameOfId(baseIds[0]);
      add('EXPLODE_BASE', 'pass', `The base, the part that stays put while everything else is taken off it, is ${name ? `"${name}"` : 'a part without a name'} (${baseIds[0]}). It was picked because more parts sit on it than on any other. If that is the wrong part, or the chassis is made of several parts, name them under "base" in a hints file and convert again.`, baseData);
    }

    // What moves as one piece.
    const units = facts.explode.units ?? 0;
    const declared = facts.explode.declaredUnits ?? 0;
    const subAssemblies = facts.subAssemblies ?? 0;
    const unitData = { movesAsOnePiece: units, declared, subAssemblies };
    if (units > 0) {
      const how = declared === 0 ? 'found because the same sub-assembly is used more than once' : declared === units ? 'named in the hints file' : `${count(declared)} named in the hints file, the rest found because the same sub-assembly is used more than once`;
      add('EXPLODE_UNITS', 'pass', `${plural(units, 'set of parts moves', 'sets of parts move')} as one piece in the blow-up (${how}). Every other part comes off by itself.`, unitData);
    } else if (subAssemblies > 0) {
      add('EXPLODE_UNITS', 'pass', `The model has ${plural(subAssemblies, 'sub-assembly', 'sub-assemblies')} (${subAssemblies === 1 ? 'a group' : 'groups'} of parts), but nothing moves as one piece in the blow-up: every part comes off by itself. That is right when each part is fitted separately. If some are fitted as one piece (a module, a board with parts soldered to it), list them under "units" in a hints file and convert again.`, unitData);
    } else {
      add('EXPLODE_UNITS', 'pass', 'The model has no sub-assemblies, so every part comes off by itself.', unitData);
    }

    // Is the model lying on its side? Most parts of a product that stands the right way up come off upwards.
    const leaving = facts.explode.leaving;
    if (leaving && facts.up) {
      const upData = { up: facts.up, moving: leaving.moving, leaveUp: leaving.up, leaveOther: leaving.otherUp, other: leaving.otherName };
      const upIndex = facts.up === '+Y' ? 1 : 2;
      const size = facts.assemblySize;
      const tallest = Boolean(size) && size.every((s, k) => k === upIndex || size[upIndex] > s);
      const few = leaving.moving >= UP_CHECK_MIN_PARTS && leaving.up * 2 < leaving.moving;
      if (few && (tallest || leaving.otherUp > leaving.up)) {
        const why = leaving.otherUp > leaving.up ? `${count(leaving.otherUp)} come off along ${leaving.otherName} instead` : 'the model is longest in its up direction';
        add('UP_SUSPECT', 'warn', `Only ${count(leaving.up)} of the ${count(leaving.moving)} parts that move come off upwards (up is set to ${facts.up}), and ${why}. The model may be lying on its side. Look at the blow-up: if the parts fly off the wrong way, convert again with --up ${leaving.otherName}.`, upData);
      } else {
        add('UP_SUSPECT', 'pass', leaving.moving >= UP_CHECK_MIN_PARTS ? `${count(leaving.up)} of the ${count(leaving.moving)} parts that move come off upwards (up is set to ${facts.up}), which fits a model that stands the right way up.` : 'Too few parts move to judge whether the up direction is right.', upData);
      }
    }

    // The size of the blow-up, each axis judged against its own size or the whole model, whichever allows more.
    const size = facts.assemblySize ?? null;
    const longest = size ? Math.max(...size) : 0;
    const allowance = (k) => (size ? Math.max(BLOWN_SIZE_LIMIT * size[k], BLOWN_WHOLE_LIMIT * longest) : Infinity);
    const tooFar = size ? sizeRatio.some((ratio, k) => ratio * size[k] > allowance(k) + 1e-6) : Math.max(...sizeRatio) > BLOWN_SIZE_LIMIT;
    const widest = Math.max(...sizeRatio);
    const blownSize = size ? sizeRatio.map((ratio, k) => Math.round(ratio * size[k])) : null;
    const measures = blownSize ? `measures about ${blownSize.map((v) => count(v)).join(' x ')} mm` : `is ${widest.toFixed(1)} times its assembled size in its most stretched direction`;
    const spreadData = { sizeRatio, limit: BLOWN_SIZE_LIMIT, wholeLimit: BLOWN_WHOLE_LIMIT, blownSizeMm: blownSize, longestSideMm: size ? Math.round(longest) : null, gapMm: facts.explode.gap };
    // A lid, or anything else thin that roofs over most of the model, is lifted further so that what is under it can be seen.
    const coverIds = facts.explode.coverIds ?? [];
    const coverAir = facts.explode.coverAir ?? 0;
    let lifted = '';
    if (coverIds.length && coverAir > facts.explode.gap + 0.5) {
      Object.assign(spreadData, { coverIds, coverAirMm: coverAir });
      // One cover may be a set of parts that moves as one piece: it is still one cover.
      const coverSets = facts.explode.coverSets ?? coverIds.map((id) => ({ ids: [id], largestId: id }));
      const [first] = coverSets;
      const coverName = nameOfId(first.largestId);
      const others = first.ids.length - 1;
      const named = others === 0 ? (coverName ? ` ("${coverName}")` : '') : ` (${coverName ? `"${coverName}"` : 'a part without a name'} and the ${others === 1 ? 'one part that moves' : `${count(others)} parts that move`} with it)`;
      lifted = ` ${coverSets.length === 1 ? `The cover${named} is` : `${plural(coverSets.length, 'cover')} are each`} lifted about ${count(Math.round(coverAir))} mm clear of the parts under ${coverSets.length === 1 ? 'it' : 'them'}, so that those can be seen from the side.`;
    }
    const rule = `${BLOWN_SIZE_LIMIT} times its own assembled size${size ? ` or ${BLOWN_WHOLE_LIMIT} times the model's longest side (${count(Math.round(longest))} mm), whichever is more` : ''}`;
    if (tooFar) {
      add('EXPLODE_SPREAD', 'warn', `Blown apart, the model ${measures}. At least one direction is stretched beyond ${rule}, further than reads well on screen. The guide still works, but the parts look small when everything is apart. It happens when many parts are stacked on top of each other; grouping parts that are fitted together into sub-assemblies in CAD, or naming them as one piece in a hints file, shortens the stack.`, spreadData);
    } else {
      add('EXPLODE_SPREAD', 'pass', `Blown apart, the model ${measures}, with about ${count(Math.round(facts.explode.gap))} mm of air between stacked parts.${lifted} No direction is stretched beyond ${rule}, so it still reads well on screen.`, spreadData);
    }
  }

  const topOffenders = [...geos]
    .sort((a, b) => b.tris * b.uses - a.tris * a.uses || a.g.localeCompare(b.g))
    .slice(0, 20)
    .map((g) => ({ g: g.g, name: g.name, tris: g.tris, uses: g.uses }));

  return {
    v: 1,
    id: facts.id,
    result: worstLevel(checks),
    checks,
    budgets: { tris: { used: drawnTris, limit: TRI_LIMIT }, glbBytes: { used: facts.glbBytes, limit: GLB_BYTE_LIMIT } },
    topOffenders,
  };
}

/** The report as lines of plain text for the terminal. */
export function formatReport(report) {
  const verdict = { pass: 'PASS - ready to use', warn: 'PASS WITH WARNINGS - usable, worth a look', fail: 'FAIL - fix the problems below before publishing' };
  const lines = [`Report for "${report.id}": ${verdict[report.result]}`];
  for (const level of ['fail', 'warn', 'pass']) {
    for (const check of report.checks.filter((c) => c.level === level)) {
      lines.push(`  ${level.toUpperCase().padEnd(4)}  ${check.message}`);
      const ids = check.level !== 'pass' && check.data?.ids;
      if (ids) {
        for (const id of ids.slice(0, 10)) lines.push(`          - ${id}`);
        if (ids.length > 10) lines.push(`          … and ${ids.length - 10} more (all listed in _report.json)`);
      }
    }
  }
  if (report.topOffenders.length) {
    const top = report.topOffenders.slice(0, 5).map((o) => `${o.name ?? o.g} (${(o.tris * o.uses).toLocaleString('en-US')})`);
    lines.push(`  Heaviest shapes, by triangles drawn: ${top.join(', ')}`);
  }
  return lines;
}
