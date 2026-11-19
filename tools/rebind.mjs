// What a guide's bindings make of a model that was converted again. Used by tools/guide-rebind.mjs
// (npm run guide:rebind) and by its tests. Pure: no files, no network, no clock.
//
//   rebind(guide, toParts, fromParts?)  ->  { model, steps, base, bindings, fits, lines, notProven }
//   rebindCopy(guide, result, toParts, now)  ->  the guide to write with --write
//
// The rule it keeps: it never points a binding somewhere else by guessing. A binding is carried
// over only when every part it names is proven to be the same: the same id, the same shape and the
// same place (and the same way out in the blow-up), or, when the old parts.json is given, a part
// that only changed its name, with the same shape in the same place. Everything else is left to
// the author, with the reason in plain words.
//
// "The same shape" is judged from parts.json alone: the same number of triangles and corners, the
// same size of the shape's own box (to 0.01 mm), and the same mirroring. "The same place" is the
// same placement (to 0.01 mm, and the same turn). Without the old parts.json nothing can be proven
// for a model that changed, so every binding is then "not compared" and needs the author.
//
// A CAD name that changed only in the version ending the exporter raises on every save ("Fan v6"
// to "Fan v7", see tools/convert/ids.mjs) is not another label: that part is still "the same". The
// report lists such parts in one line, so nothing is hidden.
import { onlyVersionDiffers } from './convert/ids.mjs';

const MOVE_MM = 0.01;
const TURN = 1e-4;

/** One part's shape, as parts.json describes it. */
export function shapeSign(parts, part) {
  const geo = parts.geos.find((each) => each.g === part.g);
  if (!geo) return `missing:${part.g}`;
  const box = geo.bbox.flat().map((v) => (Math.round(v * 100) / 100).toFixed(2)).join(',');
  return `${geo.tris}/${geo.verts}/${box}/${part.mirrored ? 'm' : ''}`;
}

/** True when two placements are the same to 0.01 mm and the same turn. */
export function samePlace(a, b) {
  for (let i = 0; i < 12; i++) {
    const tol = i % 4 === 3 ? MOVE_MM : TURN;
    if (Math.abs(a[i] - b[i]) > tol) return false;
  }
  return true;
}

/** How far the origin of a placement moved, in millimetres. */
function moveMm(a, b) {
  return Math.hypot(a[3] - b[3], a[7] - b[7], a[11] - b[11]);
}

function sameAxis(a, b) {
  const x = a?.explode?.axis;
  const y = b?.explode?.axis;
  if (!x || !y) return true;
  return Math.abs(x[0] - y[0]) < 1e-3 && Math.abs(x[1] - y[1]) < 1e-3 && Math.abs(x[2] - y[2]) < 1e-3;
}

function indexOf(parts) {
  const byId = new Map(parts.parts.map((part) => [part.id, part]));
  const groups = new Set(parts.groups.map((group) => group.id));
  const under = (groupId) => parts.parts.filter((part) => part.id.startsWith(`${groupId}/`));
  return { parts, byId, groups, under };
}

/** The part ids one piece stands for in a model, or null when the model has no such id. */
function expand(index, piece) {
  const ids = typeof piece === 'string' ? [piece] : piece;
  const out = [];
  for (const id of ids) {
    if (index.byId.has(id)) out.push(id);
    else if (index.groups.has(id)) out.push(...index.under(id).map((part) => part.id));
    else return null;
  }
  return out;
}

const plainName = (part) => part?.name ?? part?.inst ?? 'a part with no name';
/**
 * Which of a part's two labels differ between two parts: its name in the CAD file, and its part
 * number. A name that differs only in the exporter's version ending does not count (see versionOf).
 */
function relabelled(a, b) {
  const out = [];
  if ((a.name ?? null) !== (b.name ?? null) && !onlyVersionDiffers(a.name, b.name)) out.push({ field: 'name', from: a.name ?? null, to: b.name ?? null });
  if ((a.pn ?? null) !== (b.pn ?? null)) out.push({ field: 'pn', from: a.pn ?? null, to: b.pn ?? null });
  return out;
}
/** { from, to } when the CAD name changed only in its version ending ("Fan v6" to "Fan v7"), else null. */
function versionOf(a, b) {
  return onlyVersionDiffers(a.name, b.name) ? { from: a.name, to: b.name } : null;
}
const lastSegment = (id) => id.split('/').pop();
/** "X is now called Y", with the last part of each id; the whole ids when only a group above changed, so the words say what changed. */
const renameWords = (old, now) => (lastSegment(old) === lastSegment(now) ? `${old} is now called ${now}` : `${lastSegment(old)} is now called ${lastSegment(now)}`);
const many = (n, one, more) => (n === 1 ? one : more);
/** True when two ids differ only in the number the converter gives same-named parts ("dimm#0", "dimm#1"). */
const sameStem = (a, b) => a.replace(/#\d+$/, '') === b.replace(/#\d+$/, '');

/**
 * Compares two conversions part by part. Every old part gets one fate:
 *   same       same id, same shape, same place, same name in the CAD file and same part number
 *              (a name that changed only in its version ending counts as the same; "versions" lists those)
 *   relabelled same id, shape and place, but another name in the CAD file or another part number
 *   moved      same id and shape, another place (or another way out in the blow-up)
 *   reshaped   same id and place, another shape
 *   changed    same id, another shape and another place
 *   swapped    the id now names a part that was another id (siblings that changed order)
 *   renamed    the id is gone, and exactly one new id has the same shape in the same place, with
 *              no other part of that shape in that place, before or now
 *   removed    the id is gone, and nothing new matches it; or more than one part could be the one
 *              that took its place (then "twins" lists them, and nothing is carried over)
 * New parts that are none of these are "added".
 */
export function compareModels(from, to) {
  const a = indexOf(from);
  const b = indexOf(to);
  const fate = new Map();
  const newTaken = new Set();
  const signOld = new Map(from.parts.map((part) => [part.id, shapeSign(from, part)]));
  const signNew = new Map(to.parts.map((part) => [part.id, shapeSign(to, part)]));
  // Old parts whose CAD name changed only in its version ending, with the new name: [id, from, to].
  const versions = [];
  for (const old of from.parts) {
    const now = b.byId.get(old.id);
    if (!now) continue;
    newTaken.add(old.id);
    const sameShape = signOld.get(old.id) === signNew.get(old.id);
    const sameAt = samePlace(old.m, now.m);
    const labels = relabelled(old, now);
    if (sameShape && sameAt && labels.length > 0) fate.set(old.id, { kind: 'relabelled', labels });
    else if (sameShape && sameAt) fate.set(old.id, sameAxis(old, now) ? { kind: 'same' } : { kind: 'moved', mm: 0, axis: true });
    else if (sameShape) {
      // Did this id take the place of another part of the same shape? Then the name now points at that one.
      const was = from.parts.find((other) => other.id !== old.id && signOld.get(other.id) === signOld.get(old.id) && samePlace(other.m, now.m));
      fate.set(old.id, was ? { kind: 'swapped', was: was.id } : { kind: 'moved', mm: moveMm(old.m, now.m) });
    } else fate.set(old.id, sameAt ? { kind: 'reshaped' } : { kind: 'changed' });
    // Only a part that is otherwise the same is listed as one whose name changed only in its version:
    // a part that also moved or changed shape is listed under that, and needs the author.
    const version = versionOf(old, now);
    if (version && fate.get(old.id).kind === 'same') versions.push([old.id, version.from, version.to]);
  }
  // A new id for the same part is believed only when it is the one reading: one part gone, one new
  // part, the same shape in the same place, the same CAD name and part number, and no second part
  // of that shape in that place on either side, before or now, whatever became of it (a doubled
  // body is common in real CAD, and then nothing says which one is meant).
  const gone = from.parts.filter((part) => !fate.has(part.id));
  for (const old of gone) {
    const sign = signOld.get(old.id);
    const here = to.parts.filter((part) => signNew.get(part.id) === sign && samePlace(part.m, old.m));
    const fresh = here.filter((part) => !a.byId.has(part.id));
    const rivals = from.parts.filter((other) => other.id !== old.id && signOld.get(other.id) === sign && samePlace(other.m, old.m));
    const one = fresh.length === 1 && here.length === 1 && rivals.length === 0 ? fresh[0] : null;
    if (one && relabelled(old, one).length === 0) {
      newTaken.add(one.id);
      fate.set(old.id, { kind: 'renamed', to: one.id });
      const version = versionOf(old, one);
      if (version) versions.push([old.id, version.from, version.to]);
    } else if (one) fate.set(old.id, { kind: 'removed', twins: [one.id], other: plainName(one) });
    else fate.set(old.id, here.length > 0 || rivals.length > 0 ? { kind: 'removed', twins: here.map((part) => part.id), doubled: rivals.length > 0 } : { kind: 'removed' });
  }
  const added = to.parts.filter((part) => !newTaken.has(part.id)).map((part) => part.id);
  // Counts by CAD name, where a name is on both sides and its count changed.
  const count = (parts) => {
    const out = new Map();
    for (const part of parts.parts) if (part.name) out.set(part.name, (out.get(part.name) ?? 0) + 1);
    return out;
  };
  const before = count(from);
  const after = count(to);
  const counts = [...before].filter(([name, n]) => after.has(name) && after.get(name) !== n).map(([name, n]) => ({ name, before: n, after: after.get(name) }));
  // Groups (the top product among them) whose CAD name changed only in its version ending: [id, from, to].
  const groupsNow = new Map(to.groups.map((group) => [group.id, group]));
  const groupVersions = from.groups.filter((group) => onlyVersionDiffers(group.name, groupsNow.get(group.id)?.name)).map((group) => [group.id, group.name, groupsNow.get(group.id).name]);
  return { fate, added, counts, versions, groupVersions, from: a, to: b };
}

/**
 * The same as data, for the page ("Write the steps" words each reason itself, and never reads the
 * sentences): one or more { kind, name, ... } of the kinds listed in src/schema/guideNotes.ts.
 */
function fateData(id, f, cmp) {
  const name = plainName(cmp.from.byId.get(id));
  switch (f.kind) {
    case 'moved':
      return [f.axis ? { kind: 'turned', name } : { kind: 'moved', name, mm: Math.round(f.mm * 10) / 10 }];
    case 'reshaped':
      return [{ kind: 'reshaped', name }];
    case 'changed':
      return [{ kind: 'changed', name }];
    case 'relabelled':
      return f.labels.map((each) => ({ kind: 'relabelled', name, field: each.field, from: each.from ?? 'none', to: each.to ?? 'none' }));
    case 'removed':
      return [f.twins && f.twins.length > 0 ? { kind: 'twins', name, n: f.twins.length } : { kind: 'gone', name }];
    default:
      return [];
  }
}

/** The words for what happened to one old part. */
function fateWords(id, f, cmp) {
  const old = cmp.from.byId.get(id);
  const name = plainName(old);
  switch (f.kind) {
    case 'moved':
      return f.axis ? `${id} (${name}) is in the same place, but now leaves the model in another direction` : `${id} (${name}) moved ${f.mm.toFixed(1)} mm`;
    case 'reshaped':
      return `${id} (${name}) changed shape (same place)`;
    case 'changed':
      return `${id} (${name}) changed shape and moved`;
    case 'swapped':
      return sameStem(id, f.was)
        ? `${id} (${name}) now names the part that was ${f.was}: parts with the same name changed order in the file`
        : `${id} (${name}) is now where ${f.was} was: the two have the same shape and changed places`;
    case 'renamed':
      return `${id} (${name}) is now called ${f.to} (same shape, same place)`;
    case 'relabelled':
      return `${id} (${name}) has the same shape and place, but ${f.labels.map((each) => `its ${each.field === 'pn' ? 'part number' : 'name in the CAD file'} changed from ${each.from ?? 'none'} to ${each.to ?? 'none'}`).join(' and ')}`;
    case 'removed':
      if (f.other) return `${id} (${name}) is gone, and a part of the same shape now sits in its place under another name or part number (${lastSegment(f.twins[0])}, ${f.other}). Whether it is the same part cannot be told`;
      if (f.twins && f.twins.length > 1) return `${id} (${name}) is gone, and ${f.twins.length} parts of the same shape now sit in its place (${f.twins.map(lastSegment).join(', ')}). Which of them took its place cannot be told`;
      if (f.twins && f.twins.length === 1) return `${id} (${name}) is gone, and a part of the same shape now sits in its place (${lastSegment(f.twins[0])}). Another part of that shape was or is there too, so it cannot be told which one this is`;
      if (f.doubled) return `${id} (${name}) is gone. Another part of the same shape was in the same place, so a part that only changed its name cannot be told from one that was removed`;
      return `${id} (${name}) is gone`;
    default:
      return `${id} is unchanged`;
  }
}

/** Every binding key a step depends on, with what for. */
function stepUses(step) {
  const out = [];
  const add = (key, what) => {
    if (typeof key === 'string') out.push({ key, what });
  };
  for (const item of step.items ?? []) {
    add(item.use, item.cable ? 'cable' : 'fits');
    if (item.cable) {
      add(item.cable.from?.on, 'cable end');
      add(item.cable.to?.on, 'cable end');
    }
  }
  for (const key of step.at ?? []) add(key, 'looked at');
  for (const key of step.hide ?? []) add(key, 'hidden');
  for (const key of step.fade ?? []) add(key, 'faded');
  for (const key of step.keep ?? []) add(key, 'kept');
  for (const torque of step.torque ?? []) add(torque.on, 'tightened');
  return out;
}

/**
 * Judges every binding of `guide` against `to` (the new parts.json), with `from` (the old one)
 * when given. Returns one verdict per binding:
 *   { key, state: 'fits' | 'renamed' | 'author' | 'shapeless', reasons: string[], renames?: Map }
 */
function judgeBindings(guide, to, from, sameConversion) {
  const b = indexOf(to);
  const cmp = from ? compareModels(from, to) : null;
  const verdicts = new Map();
  const claimed = new Set();
  for (const [key, binding] of Object.entries(guide.bindings ?? {})) {
    if (key.startsWith('_') || !binding || !Array.isArray(binding.pieces)) continue;
    for (const piece of binding.pieces) for (const id of typeof piece === 'string' ? [piece] : piece) claimed.add(id);
  }
  for (const [key, binding] of Object.entries(guide.bindings ?? {})) {
    if (key.startsWith('_') || !binding || typeof binding !== 'object') continue;
    const name = typeof binding.name === 'string' && binding.name.trim() !== '' ? binding.name : key;
    if (!Array.isArray(binding.pieces)) {
      verdicts.set(key, { key, name, state: 'shapeless', reasons: [] });
      continue;
    }
    // Every reason twice: as a sentence for the report, and as data for the page (see fateData).
    const reasons = [];
    const data = [];
    const add = (sentence, ...what) => {
      reasons.push(sentence);
      data.push(...what);
    };
    const renames = new Map();
    const swapped = [];
    let unproven = false;
    for (const piece of binding.pieces) {
      const nowIds = expand(b, piece);
      if (!cmp) {
        if (nowIds === null) {
          const ids = typeof piece === 'string' ? [piece] : piece;
          add(`${many(ids.length, 'its part', 'one of its parts')} ${ids.filter((id) => !b.byId.has(id) && !b.groups.has(id)).join(', ')} is not in the new model`, { kind: 'missing' });
        } else if (!sameConversion) unproven = true;
        continue;
      }
      // With the old model: judge every old part this piece stood for.
      const oldIds = expand(cmp.from, piece);
      if (oldIds === null) {
        add(`it names ${JSON.stringify(piece)}, which was not in the old model either`, { kind: 'unknown' });
        continue;
      }
      for (const id of oldIds) {
        const f = cmp.fate.get(id);
        if (!f || f.kind === 'same') continue;
        if (f.kind === 'renamed') {
          renames.set(id, f.to);
          continue;
        }
        if (f.kind === 'swapped') {
          swapped.push([id, f.was]);
          continue;
        }
        add(fateWords(id, f, cmp), ...fateData(id, f, cmp));
      }
      // A group that gained parts.
      if (typeof piece === 'string' && cmp.from.groups.has(piece) && b.groups.has(piece)) {
        const gained = b.under(piece).filter((part) => !cmp.from.byId.has(part.id));
        if (gained.length > 0) add(`the group ${piece} now has ${gained.length} more ${many(gained.length, 'part', 'parts')}`, { kind: 'more', n: gained.length });
      }
      // A group whose id is gone, while every part in it was only renamed: the group was renamed, when
      // exactly one new group holds all of them and nothing else (their numbers inside it may differ:
      // each part was matched by its shape, place, name and part number, not by its number).
      if (typeof piece === 'string' && cmp.from.groups.has(piece) && !b.groups.has(piece) && oldIds.length > 0 && oldIds.every((id) => renames.has(id))) {
        const now = oldIds.map((id) => renames.get(id));
        const groups = [...b.groups].filter((group) => now.every((id) => id.startsWith(`${group}/`)) && b.under(group).length === oldIds.length);
        for (const id of oldIds) renames.delete(id);
        if (groups.length === 1) renames.set(piece, groups[0]);
        else add(`the group ${piece} is gone, and its parts are now ${groups.length === 0 ? 'in more than one place of the tree, or among other parts' : `in a group inside another (${groups.join(', ')})`}`, { kind: 'regrouped' });
      }
    }
    if (swapped.length > 0) {
      const mine = new Set(swapped.map(([id]) => id));
      const allInside = swapped.every(([, was]) => mine.has(was));
      const where = (pairs) => pairs.map(([id, was]) => `${lastSegment(id)} is now where ${lastSegment(was)} was`).join(', ');
      // Same-named parts are numbered by their order in the file, and that order changed.
      const order = swapped.filter(([id, was]) => sameStem(id, was));
      // Parts with names of their own, the same shape, each now in the other's place.
      const places = swapped.filter(([id, was]) => !sameStem(id, was));
      const kept = allInside ? '; all of them are in this list, so it may still name the right parts' : '';
      if (order.length > 0)
        add(`ambiguous: same-named parts changed order in the file, and their numbers come from that order (${where(order)}). Which part each name means cannot be told${places.length > 0 ? '' : kept}`, { kind: 'reordered' });
      if (places.length > 0) add(`ambiguous: parts of the same shape changed places (${where(places)}). Which part each name means cannot be told${kept}`, { kind: 'swapped' });
    }
    // A screw count that no longer matches: all pieces are fasteners on one host, and the new model has more of them there.
    const nowParts = binding.pieces.flatMap((piece) => {
      const ids = expand(b, typeof piece === 'string' && renames.has(piece) ? renames.get(piece) : piece) ?? [];
      return ids.map((id) => b.byId.get(id));
    });
    const hosts = new Set(nowParts.map((part) => part?.explode?.host ?? null));
    if (nowParts.length > 0 && nowParts.every((part) => part?.class === 'fastener') && hosts.size === 1 && [...hosts][0]) {
      const host = [...hosts][0];
      const signs = new Set(nowParts.map((part) => shapeSign(to, part)));
      const mine = new Set(nowParts.map((part) => part.id));
      const extra = to.parts.filter((part) => !mine.has(part.id) && !claimed.has(part.id) && part.explode?.host === host && signs.has(shapeSign(to, part)));
      if (extra.length > 0) {
        const hostPart = b.byId.get(host);
        // Parts, not pieces: a piece may be a list or a group, and a group may be listed beside one of its own parts.
        const bound = mine.size;
        add(`the count no longer matches: the new model has ${bound + extra.length} of these holding ${plainName(hostPart)} (${host}), the guide binds ${bound}. New: ${extra.map((part) => lastSegment(part.id)).join(', ')}`, { kind: 'count', now: bound + extra.length, bound, host: plainName(hostPart) });
      }
    }
    if (reasons.length > 0) verdicts.set(key, { key, name, state: 'author', reasons, data });
    else if (unproven)
      verdicts.set(key, { key, name, state: 'author', reasons: ['its parts are still found, but they could not be compared with the old model (give --from <old folder> to compare shapes and places)'], data: [{ kind: 'notCompared' }], notProven: true });
    else if (renames.size > 0) verdicts.set(key, { key, name, state: 'renamed', reasons: [...renames].map(([old, now]) => `${renameWords(old, now)} (same shape, same place)`), renames });
    else verdicts.set(key, { key, name, state: 'fits', reasons: [] });
  }
  return { verdicts, cmp };
}

/** The whole comparison, with the lines to print. */
export function rebind(guide, to, from = null) {
  const sameConversion = !from && guide.builtFor?.sha256 === to.source?.sha256 && guide.builtFor?.parts === to.parts.length;
  const { verdicts, cmp } = judgeBindings(guide, to, from, sameConversion);
  const lines = [];
  const say = (line) => lines.push(line);
  say(`Guide "${guide.title ?? guide.id}" (written for ${short(guide.builtFor?.sha256)}, ${guide.builtFor?.parts ?? '?'} parts), against the model "${to.id}" (${short(to.source?.sha256)}, ${to.parts.length} parts).`);
  if (sameConversion) say('This is the conversion the guide was written for.');
  else if (!from) say('This is another conversion than the one the guide was written for. Without --from <folder of the old model> the parts cannot be compared, so no step can be proven to still fit.');

  // What changed in the model.
  const model = { added: [], removed: [], renamed: [], moved: [], reshaped: [], relabelled: [], swapped: [], counts: [], versions: [], groupVersions: [] };
  if (cmp) {
    for (const [id, f] of cmp.fate) {
      if (f.kind === 'removed') model.removed.push(id);
      else if (f.kind === 'renamed') model.renamed.push([id, f.to]);
      else if (f.kind === 'moved') model.moved.push(id);
      else if (f.kind === 'reshaped' || f.kind === 'changed') model.reshaped.push(id);
      else if (f.kind === 'swapped') model.swapped.push(id);
      else if (f.kind === 'relabelled') model.relabelled.push(id);
    }
    model.added = cmp.added;
    model.counts = cmp.counts;
    model.versions = cmp.versions.map(([id]) => id);
    model.groupVersions = cmp.groupVersions.map(([id]) => id);
    say('');
    say('WHAT CHANGED IN THE MODEL');
    const list = (title, ids, words) => {
      if (ids.length === 0) return;
      say(`  ${title} (${ids.length}):`);
      for (const each of ids.slice(0, 25)) say(`    ${words(each)}`);
      if (ids.length > 25) say(`    and ${ids.length - 25} more`);
    };
    list('Added', model.added, (id) => `${id} (${plainName(cmp.to.byId.get(id))})`);
    list('Removed', model.removed, (id) => fateWords(id, cmp.fate.get(id), cmp));
    list('Renamed', model.renamed, ([id]) => fateWords(id, cmp.fate.get(id), cmp));
    list('Moved', model.moved, (id) => fateWords(id, cmp.fate.get(id), cmp));
    list('Changed shape', model.reshaped, (id) => fateWords(id, cmp.fate.get(id), cmp));
    list('Name or part number changed', model.relabelled, (id) => fateWords(id, cmp.fate.get(id), cmp));
    list('Names that now point at another part', model.swapped, (id) => fateWords(id, cmp.fate.get(id), cmp));
    list('Count changed', model.counts, (c) => `${c.name}: ${c.before} before, ${c.after} now`);
    // One line, not a list: these need nothing from the author, but they are named all the same.
    if (cmp.versions.length > 0) {
      const names = new Map();
      for (const [, was, now] of cmp.versions) names.set(`"${was}" is now "${now}"`, (names.get(`"${was}" is now "${now}"`) ?? 0) + 1);
      const ids = cmp.versions.map(([id]) => id);
      const shown = ids.length > 25 ? `${ids.slice(0, 25).join(', ')} and ${ids.length - 25} more` : ids.join(', ');
      say(`  Only the version number in the name changed (${ids.length}): ${[...names].map(([words, n]) => `${words}${n > 1 ? ` (${n} parts)` : ''}`).join('; ')}. ${many(ids.length, 'It is', 'They are')} the same ${many(ids.length, 'part', 'parts')} and ${many(ids.length, 'needs', 'need')} nothing from you: ${shown}.`);
    }
    // The same for groups of parts, the whole product among them: a group's name is shown nowhere else.
    if (cmp.groupVersions.length > 0) {
      const n = cmp.groupVersions.length;
      say(`  Only the version number in the name of ${many(n, 'a group of parts', 'groups of parts')} changed (${n}): ${cmp.groupVersions.map(([id, was, now]) => `"${was}" is now "${now}" (${id})`).join('; ')}. That needs nothing from you.`);
    }
    const nothing = Object.values(model).every((each) => each.length === 0);
    if (nothing) say('  Nothing: every part has the same name, part number, shape and place.');
  }

  // The steps.
  const verdictOf = (key) => verdicts.get(key);
  const needs = (key) => {
    const v = verdictOf(key);
    return v && v.state === 'author';
  };
  const steps = [];
  say('');
  say('THE STEPS');
  (guide.steps ?? []).forEach((step, i) => {
    const problems = [];
    const seen = new Set();
    let unproven = 0;
    for (const { key, what } of stepUses(step)) {
      if (seen.has(key)) continue;
      seen.add(key);
      const v = verdictOf(key);
      if (!v) {
        problems.push(`"${key}" is not in the guide's list of parts`);
        continue;
      }
      if (v.state !== 'author') continue;
      if (v.notProven) {
        unproven += 1;
        continue;
      }
      const role = what === 'fits' ? '' : what === 'cable' ? ' (a cable run: its route was drawn for the old model)' : what === 'cable end' ? ` (a cable end is on it, so the cable's route should be looked at again)` : ` (${what} in this step)`;
      problems.push(`${v.name} ("${key}")${role}: ${v.reasons.join('; ')}`);
    }
    const renamed = stepUses(step).filter(({ key }) => verdictOf(key)?.state === 'renamed').map(({ key }) => key);
    const title = `Step ${i + 1} "${step.title ?? step.id}"`;
    if (unproven > 0) problems.push(problems.length === 0 ? 'its parts are still found, but not compared with the old model (no --from)' : 'the rest is still found, but not compared (no --from)');
    if (problems.length === 0) {
      say(`  ${title}: still fits.${renamed.length > 0 ? ` (${[...new Set(renamed)].map((key) => `"${key}": ${verdictOf(key).reasons.join(', ')}`).join('; ')}.)` : ''}`);
      steps.push({ id: step.id, fits: true, problems: [] });
    } else {
      say(`  ${title}: NEEDS YOU. ${problems.map(upper).join('. ')}.`);
      steps.push({ id: step.id, fits: false, problems });
    }
  });

  // Fitted from the start.
  const base = (guide.base ?? []).map((key) => ({ key, v: verdictOf(key) }));
  const baseBad = base.filter(({ v }) => !v || v.state === 'author');
  say('');
  say('ALREADY FITTED FROM THE START');
  if (baseBad.length === 0) say(`  All ${base.length} still fit.`);
  const baseUnproven = baseBad.filter(({ v }) => v?.notProven);
  if (baseUnproven.length > 0) say(`  ${baseUnproven.length} of ${base.length} are still found, but not compared with the old model (no --from): ${baseUnproven.map(({ key }) => key).join(', ')}.`);
  for (const { key, v } of baseBad.filter(({ v }) => !v?.notProven)) say(`  ${v ? v.name : key} ("${key}"): NEEDS YOU. ${upper(v ? v.reasons.join('; ') : 'it is not in the guide\'s list of parts')}.`);

  // New parts no binding names.
  if (cmp) {
    const claimed = new Set();
    for (const v of verdicts.values()) if (v.reasons) for (const reason of v.reasons) for (const id of cmp.added) if (reason.includes(lastSegment(id))) claimed.add(id);
    const loose = cmp.added.filter((id) => !claimed.has(id));
    if (loose.length > 0) {
      say('');
      say(`NEW PARTS NO STEP NAMES (${loose.length}): ${guide.unlisted === 'fitted' ? 'they will be shown as already fitted' : 'they will be shown as fitted from the start'} unless a step names them.`);
      for (const id of loose.slice(0, 25)) say(`  ${id} (${plainName(cmp.to.byId.get(id))})`);
    }
  }

  const stepsBad = steps.filter((step) => !step.fits).length;
  const fits = stepsBad === 0 && baseBad.length === 0;
  say('');
  if (fits) say(`Every step still fits${sameConversion ? '' : ' the new model'}.`);
  else
    say(`${stepsBad} of ${steps.length} ${many(steps.length, 'step needs', 'steps need')} you${baseBad.length > 0 ? `, and ${baseBad.length} of the parts fitted from the start` : ''}. Nothing was changed. Open the guide in "Write the steps" to put them right${from ? '' : ', or run this again with --from <folder of the old model>'}.`);
  return { model, steps, base: baseBad.map(({ key }) => key), bindings: verdicts, fits, lines, sameConversion };
}

function short(sha) {
  return typeof sha === 'string' ? `CAD file ${sha.slice(0, 8)}` : 'an unknown CAD file';
}

/**
 * The guide --write writes: a copy in which only the bindings proven unchanged are carried over
 * (renamed parts given their new ids), every other step marked for the author, and the new
 * conversion named in builtFor and id. While anything is marked, the top-level "_rebind" note lists
 * it, and the guide check refuses to play the guide until "Write the steps" has settled it.
 */
export function rebindCopy(guide, result, to, now) {
  const copy = JSON.parse(JSON.stringify(guide));
  copy.id = to.id;
  copy.builtFor = { sha256: to.source.sha256, parts: to.parts.length };
  const badBindings = [];
  for (const [key, v] of result.bindings) {
    const binding = copy.bindings[key];
    delete binding._rebind;
    if (v.state === 'renamed') {
      binding.pieces = binding.pieces.map((piece) => (typeof piece === 'string' ? (v.renames.get(piece) ?? piece) : piece.map((id) => v.renames.get(id) ?? id)));
      binding._rebind = { renamed: Object.fromEntries(v.renames) };
    } else if (v.state === 'author') {
      binding._rebind = { needs: 'author', why: v.reasons.join('; '), reasons: v.data ?? [] };
      badBindings.push(key);
    }
  }
  const badSteps = [];
  for (const step of copy.steps) {
    const mine = result.steps.find((each) => each.id === step.id);
    delete step._rebind;
    if (mine && !mine.fits) {
      step._rebind = { needs: 'author', why: mine.problems.join('. ') };
      badSteps.push(step.id);
    }
  }
  if (badBindings.length > 0 || badSteps.length > 0) {
    copy._rebind = { was: guide.builtFor, at: now.slice(0, 10), steps: badSteps, bindings: badBindings };
  } else delete copy._rebind;
  return copy;
}

/** A sentence that starts with a plain word gets a capital; one that starts with a part id keeps it as it is. */
function upper(text) {
  return /^[a-z]+[ :,]/.test(text) ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}
