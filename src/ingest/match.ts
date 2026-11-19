/**
 * WHAT a row is: which kind of part of the model a row of the file names.
 *
 * The rules, first that applies: the "Name in the CAD file" cell, an exact part number (or one
 * written whole inside a CAD name), a name
 * the author matched before in this draft, a part number that is nearly one of the model's
 * (never accepted), and last the name, scored word by word.
 *
 * Nothing is silently guessed. Accepted without a question: an exact CAD name, an exact part
 * number (or one written whole inside the name of a single kind of part, not a standard's number,
 * with no size that disagrees), a name the author confirmed before, or a name that scores 0.85 or more AND is backed
 * by the quantity, a clear lead and no part number that disagrees. Everything else is a question.
 */
import type { IntakeLine } from './intake';
import { kindIndex, type Kind } from './kinds';
import { CABLE_NAME_WORDS, FASTENER_NAME_WORDS } from './lexicon';
import { headWord, isSize, nameScore, nameWords, withoutExporterEnding } from './names';
import { isStandardNumber, pnInName, pnKey, pnNear, pnWholeInName } from './partNumber';
import type { Vocabulary } from './procedure';

export interface Candidate {
  /** A kind's id, or "g:" and a group id for a sub-assembly named in the "Name in the CAD file" cell. */
  kind: string;
  /** 'pn-name': the row's part number is written whole inside the part's CAD name. */
  how: 'cad-name' | 'pn' | 'pn-name' | 'alias' | 'pn-near' | 'name';
  /** 0 to 1; null for a near part number, which carries no score. */
  score: number | null;
  near?: 'one-off' | 'look-alike' | 'ending';
  inside: boolean;
}

export interface Match {
  band: 'sure' | 'check' | 'none';
  candidates: Candidate[];
  /** The first two candidates score the same. */
  tie: boolean;
  /** ROW_PN_NEAR, ROW_PN_NAME_DISAGREE, ROW_INSIDE_BUILT, ROW_PN_NOT_FOUND, ROW_UNSURE, ROW_NO_MATCH; null when the row is accepted. */
  question: string | null;
}

/** A name is accepted at this score or more (with its backing). */
export const ACCEPT = 0.85;
/** A name is shown as "Check this" at this score or more. */
export const REVIEW = 0.5;
/** The best name must be this far ahead of the next to be accepted. */
export const LEAD = 0.1;
/** In a "Check this" row, candidates down to this score are listed (never chosen). */
export const LISTED = 0.3;
/** A name that scores under this on the kind its part number names is said to disagree with it. */
export const DISAGREE = 0.2;

/** A name the author matched by hand and asked to be remembered, in this draft only. Never part ids. */
export interface Alias {
  /** The name's words joined with a space, or a part-number key. */
  said: string;
  from: 'name' | 'pn';
  to: { pn?: string; cad?: string; shape?: string };
}

const FASTENER = new Set(FASTENER_NAME_WORDS);
const CABLE = new Set(CABLE_NAME_WORDS);
/** Scores are compared to this many places, so that 0.75 and 0.7500000001 are a tie. */
const round = (score: number): number => Math.round(score * 1e6) / 1e6;

/** A row's words against one kind: its best word list, then the two brakes for fasteners and cables. */
export function kindScore(row: readonly string[], kind: Kind): number {
  let score = 0;
  for (const list of kind.names) score = Math.max(score, nameScore(row, list));
  if (score === 0) return 0;
  const head = headWord(row);
  if (head !== null && ((FASTENER.has(head) && kind.class !== 'fastener') || (CABLE.has(head) && kind.class !== 'cable'))) score *= 0.5;
  if ((kind.class === 'fastener' && !row.some((word) => FASTENER.has(word))) || (kind.class === 'cable' && !row.some((word) => CABLE.has(word)))) score *= 0.7;
  return round(score);
}

/** True when the row's words carry a size (M4x8, 64gb) and the kind's name carries sizes too, none of them that one. */
export function sizesDisagree(row: readonly string[], kind: Kind): boolean {
  const mine = row.filter(isSize);
  if (mine.length === 0) return false;
  const theirs = new Set(kind.names.flat().filter(isSize));
  return theirs.size > 0 && mine.some((size) => !theirs.has(size));
}

/** The kinds with no number of their own whose CAD name (without the exporter's ending) holds this part number: rule 2's second half. */
export function kindsWithPnInName(pn: string, kinds: readonly Kind[]): Kind[] {
  return kinds.filter((kind) => kind.pn === null && kind.cad !== null && pnInName(pn, withoutExporterEnding(kind.cad)));
}

/** Whether a CAD name is the one a "Name in the CAD file" cell gives: exactly, or with the exporter's endings set aside on both sides. */
export function cadNameIs(cell: string): (name: string) => boolean {
  const asked = squeezed(cell);
  // ("Fan v7" and "Fan v7:2" are the name Fan.)
  const bare = squeezed(withoutExporterEnding(cell.trim()));
  return (name) => squeezed(name) === asked || (bare !== '' && squeezed(withoutExporterEnding(name)) === bare);
}

/** The kinds an alias points at: by part number, or by CAD name and shape. */
export function aliasKinds(alias: Alias, kinds: readonly Kind[]): Kind[] {
  const { to } = alias;
  if (to.pn !== undefined) return kindIndex(kinds).byPn.get(pnKey(to.pn)) ?? [];
  if (to.cad === undefined) return [];
  return kinds.filter((kind) => kind.pn === null && kind.cad === to.cad && (to.shape === undefined || kind.shape === to.shape));
}

const squeezed = (text: string): string =>
  text
    .normalize('NFKC')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

/**
 * Matches one row. `free` says how many pieces of a kind no other row has taken yet: a name is
 * accepted only when the row's quantity equals it.
 */
export function matchLine(line: Pick<IntakeLine, 'pn' | 'name' | 'cadName' | 'qty'>, kinds: readonly Kind[], aliases: readonly Alias[], free: (kind: Kind) => number): Match {
  const index = kindIndex(kinds);
  const sure = (kind: string, how: Candidate['how'], inside = false): Match => ({ band: 'sure', candidates: [{ kind, how, score: 1, inside }], tie: false, question: null });
  const words = line.name ? nameWords(line.name.value) : [];
  const qty = line.qty?.value;

  // 1. The "Name in the CAD file" cell: a product name, an instance name or a group name, exactly.
  if (line.cadName && squeezed(line.cadName.value) !== '') {
    const asked = squeezed(line.cadName.value);
    // (Also with an exporter's endings set aside on both sides.)
    const same = cadNameIs(line.cadName.value);
    const hits = kinds.filter((kind) => {
      // (The name without its number only when the name really starts with the number: MAINBOARD-ASSY does not start with MBD-X13DEG-QT.)
      const tail = kind.cad !== null && kind.pn !== null && kind.cad.toUpperCase().startsWith(kind.pn.toUpperCase()) ? squeezed(kind.cad.slice(kind.pn.length)) : '';
      if (kind.cad !== null && (same(kind.cad) || (tail !== '' && tail === asked))) return true;
      return kind.inst.some((inst) => inst !== null && same(inst));
    });
    const loose = hits.filter((kind) => kind.inside === null);
    if (loose.length === 1 && loose[0]) {
      // A part number on the same row that finds another part: the two cells disagree, so the author is asked.
      const byNumber = line.pn ? (index.byPn.get(pnKey(line.pn.value)) ?? []).filter((kind) => kind.inside === null) : [];
      const other = byNumber.length === 1 && byNumber[0] !== loose[0] ? byNumber[0] : undefined;
      if (other) {
        return {
          band: 'check',
          candidates: [
            { kind: loose[0].id, how: 'cad-name', score: 1, inside: false },
            { kind: other.id, how: 'pn', score: 1, inside: false },
          ],
          tie: true,
          question: 'ROW_UNSURE',
        };
      }
      return sure(loose[0].id, 'cad-name');
    }
    if (loose.length === 0) {
      const groups = index.groups.filter((group) => (group.cad !== null && squeezed(group.cad) === asked) || (group.inst !== null && squeezed(group.inst) === asked));
      if (groups.length === 1 && groups[0]) return sure(groups[0].id, 'cad-name');
    }
  }

  // 2. An exact part number. Else the number written whole inside CAD names, as an exporter writes a
  // bought part ("cots_Vendor_GN_425-8-88-BT v4"); it counts the same, and two different parts that
  // both hold it are a tie for the author, never a guess. (A part with a number of its own is not
  // searched: its name holding another number is no reason to think the row is it.)
  const rowKey = line.pn ? pnKey(line.pn.value) : '';
  let pnMissing = false;
  if (rowKey !== '') {
    let how: 'pn' | 'pn-name' = 'pn';
    let hits = index.byPn.get(rowKey) ?? [];
    const written = line.pn?.value ?? '';
    if (hits.length === 0) {
      hits = kindsWithPnInName(written, kinds);
      how = 'pn-name';
    }
    const loose = hits.filter((kind) => kind.inside === null);
    const found = loose.length > 0 ? loose : hits;
    if (found.length === 1 && found[0]) {
      const kind = found[0];
      if (kind.inside !== null) return { band: 'check', candidates: [{ kind: kind.id, how, score: 1, inside: true }], tie: false, question: 'ROW_INSIDE_BUILT' };
      if (words.length > 0 && kindScore(words, kind) < DISAGREE) {
        const other = kinds
          .filter((each) => each !== kind && each.inside === null && each.names.length > 0)
          .map((each) => ({ each, score: kindScore(words, each) }))
          .filter((scored) => scored.score >= ACCEPT)
          .sort((a, b) => b.score - a.score)[0];
        if (other) {
          return {
            band: 'check',
            candidates: [
              { kind: kind.id, how, score: 1, inside: false },
              { kind: other.each.id, how: 'name', score: other.score, inside: false },
            ],
            tie: false,
            question: 'ROW_PN_NAME_DISAGREE',
          };
        }
      }
      // A number found in a name is taken as the part only when it is the whole number there, is not a standard (which names a
      // family of parts), and the row's size is the part's. Else the author checks it, that part offered first.
      if (how === 'pn-name' && (!pnWholeInName(written, withoutExporterEnding(kind.cad ?? '')) || isStandardNumber(written) || sizesDisagree(words, kind))) {
        const others = words.length === 0 ? [] : kinds.filter((each) => each !== kind && each.names.length > 0).map((each) => ({ each, score: kindScore(words, each) }));
        const listed = others
          .filter((scored) => scored.score >= LISTED)
          .sort((a, b) => b.score - a.score)
          .slice(0, 4)
          .map((scored): Candidate => ({ kind: scored.each.id, how: 'name', score: scored.score, inside: scored.each.inside !== null }));
        return { band: 'check', candidates: [{ kind: kind.id, how, score: 1, inside: false }, ...listed], tie: false, question: 'ROW_UNSURE' };
      }
      return sure(kind.id, how);
    }
    if (found.length > 1) {
      return { band: 'check', candidates: found.slice(0, 5).map((kind) => ({ kind: kind.id, how, score: 1, inside: kind.inside !== null })), tie: true, question: 'ROW_UNSURE' };
    }
    pnMissing = true;
  }

  // 5 (worked out here, because rule 3 needs to know whether the name is a tie): the name against every kind with words.
  const scored =
    words.length === 0
      ? []
      : kinds
          .filter((kind) => kind.names.length > 0)
          .map((kind, at) => ({ kind, at, score: kindScore(words, kind) }))
          .filter((each) => each.score > 0)
          .sort((a, b) => b.score - a.score || Number(free(b.kind) === qty) - Number(free(a.kind) === qty) || a.at - b.at);
  const best = scored[0];
  const next = scored[1];
  const tie = best !== undefined && next !== undefined && best.score === next.score;

  // 3. A name or a number the author matched before in this draft. Never over a tie, never over a number that disagrees.
  for (const alias of aliases) {
    const mine = alias.from === 'pn' ? rowKey !== '' && rowKey === alias.said : words.length > 0 && words.join(' ') === alias.said;
    if (!mine) continue;
    const targets = aliasKinds(alias, kinds).filter((kind) => kind.inside === null);
    const target = targets.length === 1 ? targets[0] : undefined;
    if (!target) continue;
    // (A row whose own number is not in the model is never accepted by a remembered name, as it is never accepted by name.)
    if (alias.from === 'name' && (tie || pnMissing)) continue;
    return sure(target.id, 'alias');
  }

  // 4. A part number that is nearly one of the model's. Never accepted, and no score.
  if (pnMissing) {
    const near: Candidate[] = [];
    for (const [key, list] of index.byPn) {
      const how = pnNear(rowKey, key);
      if (!how) continue;
      for (const kind of list) near.push({ kind: kind.id, how: 'pn-near', score: null, near: how, inside: kind.inside !== null });
    }
    if (near.length > 0) return { band: 'check', candidates: near.slice(0, 5), tie: false, question: 'ROW_PN_NEAR' };
  }

  // 5. The name.
  // (A number that is not in the model, with no name that comes close either, is simply no match: ROW_PN_NOT_FOUND is for a row the name can still place.)
  if (!best || best.score < REVIEW) return { band: 'none', candidates: [], tie: false, question: 'ROW_NO_MATCH' };
  const candidates: Candidate[] = scored
    .filter((each) => each.score >= LISTED)
    .slice(0, 5)
    .map((each) => ({ kind: each.kind.id, how: 'name', score: each.score, inside: each.kind.inside !== null }));
  const lead = next === undefined || round(best.score - next.score) >= LEAD;
  const count = free(best.kind);
  const backed = qty !== undefined ? qty === count : best.kind.pieces.length === 1;
  if (best.score >= ACCEPT && lead && best.kind.inside === null && !pnMissing && backed) return { band: 'sure', candidates, tie: false, question: null };
  return { band: 'check', candidates, tie, question: pnMissing ? 'ROW_PN_NOT_FOUND' : best.kind.inside !== null ? 'ROW_INSIDE_BUILT' : 'ROW_UNSURE' };
}

/** The part numbers of the model, as keys, for the reader of a procedure. */
export function vocabularyOf(kinds: readonly Kind[]): Vocabulary {
  const keys = new Set<string>();
  for (const kind of kinds) if (kind.pn) keys.add(pnKey(kind.pn));
  return { pnKeys: [...keys] };
}
