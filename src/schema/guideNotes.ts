/**
 * The notes "Write the steps" keeps inside a guide.json, in underscore keys. The viewer ignores
 * every one of them (rule 3 of guide.ts). They are read by: the author tool (to open a finished
 * guide for editing), the publish guard (to refuse a guide that is not finished), and milestone 6
 * (to tell whether a binding still points at the same parts after the CAD is revised).
 *
 * What is NOT kept here unless the author ticks "Keep the original wording in the guide file":
 * the words of the instruction file. Never kept at all: its file name, its hash, and any column
 * the author did not map (price, supplier). The full wording lives only in the draft file.
 */
import type { PartClass } from './parts';

/** Version of the notes. Changes when the meaning of a note changes. Written once, at the top level. */
export const NOTES_VERSION = 1;

/** Where a fact stood in the author's file, in everyday words: 'sheet "Steps", row 9' or 'paragraph 12'. */
export type PlaceWords = string;

/** Top level of the guide. */
export interface GuideNotes {
  _source?: {
    notes: typeof NOTES_VERSION;
    /** The tool and its version: "write@1". */
    tool: string;
    /** What kind of file the steps came from. 'guide' = an existing guide.json was opened and edited. */
    input: 'steps' | 'bom' | 'procedure' | 'guide';
    /** The day it was read, "2026-11-14". No file name and no hash. */
    readAt: string;
  };
  _review?: {
    /** 'ready' is the only value a finished file carries. A preview is never written to a file. */
    state: 'ready';
    /** Open questions when the file was saved. Always 0 in a finished file; the publish guard refuses anything else. */
    open: number;
    rows: number;
    /** How the rows found their parts. */
    byNumber: number;
    byName: number;
    byAuthor: number;
    leftOut: number;
    /** The day the author saved the finished guide. */
    at: string;
  };
}

/**
 * Written by `npm run guide:rebind -- ... --write` (tools/rebind.mjs) when the CAD changed: at the top
 * level, on each binding, and on each step it could not prove unchanged. The one note the guide
 * check reads (check.ts, rebindMarks), wherever it is: while the top-level note or any binding or
 * step carries a mark, the check fails (REBIND_OPEN) and the walkthrough is not shown. The notes must
 * agree with each other: the bindings marked { needs: 'author' } are exactly the top-level
 * "bindings", the steps marked so are exactly its "steps", and every marked step uses a marked
 * binding (or names one that is not in the guide). Notes that do not agree (one deleted or changed by
 * hand) also fail the check (REBIND_DAMAGED), and "Write the steps" refuses to open the file.
 * "Write the steps" opens an agreed copy with the marked rows open again, each worded from its mark's
 * `reasons`, and never writes these notes back.
 */
export interface RebindNotes {
  /** Top level: the conversion the guide was written for before, and what still needs the author. */
  _rebind?: { was: { sha256: string; parts: number }; at: string; steps: string[]; bindings: string[] };
}
/**
 * One thing guide:rebind found about a marked binding, as data. `name` is the part's name in the CAD
 * file (any characters). The kinds, and the fields each one has:
 *   'moved'       { name, mm }        the part is in another place, mm away
 *   'turned'      { name }            the same place, but it now comes out of the model in another direction
 *   'reshaped'    { name }            changed shape, same place
 *   'changed'     { name }            changed shape and moved
 *   'relabelled'  { name, field, from, to }  the same part id, but its CAD name ('name') or part number ('pn') changed
 *   'gone'        { name }            the part is not in the new model
 *   'twins'       { name, n }         gone under that name, and n parts of the same shape are now in its place
 *   'reordered'   {}                  same-named parts changed order in the file, so the name may point at another one
 *   'swapped'     {}                  two parts of the same shape with names of their own changed places
 *   'count'       { now, bound, host } the model now has `now` of these holding `host`; the guide had `bound`
 *   'more'        { n }               a group gained n parts
 *   'regrouped'   {}                  the group is gone and its parts are elsewhere in the CAD file
 *   'missing'     {}                  (no old model given) the part is not in the new model
 *   'unknown'     {}                  the entry names something that was not in the old model either
 *   'notCompared' {}                  (no old model given) still found, but could not be compared
 * "Write the steps" says each in plain words (fromGuide.ts, plainWhy). A kind it does not know, a field
 * missing or of the wrong type, or a field not listed here, and a mark with no `reasons`, give one
 * general sentence; `why` is never read.
 */
export interface RebindReason {
  kind: 'moved' | 'turned' | 'reshaped' | 'changed' | 'relabelled' | 'gone' | 'twins' | 'reordered' | 'swapped' | 'count' | 'more' | 'regrouped' | 'missing' | 'unknown' | 'notCompared';
  name?: string;
  mm?: number;
  now?: number;
  bound?: number;
  host?: string;
  n?: number;
  field?: 'name' | 'pn';
  from?: string;
  to?: string;
}
export interface RebindMark {
  /**
   * On a binding: 'author', the reasons in the tool's words (`why`, for people reading the file) and as data (`reasons`); or the
   * ids renamed with the same shape and place, which is not a mark. On a step: 'author' and `why` only.
   */
  _rebind?: { needs: 'author'; why: string; reasons?: RebindReason[] } | { renamed: Record<string, string> };
}

/** On each binding. */
export interface BindingNotes {
  _source?: {
    where: PlaceWords;
    /** The terms the row was matched on, so a later tool can match again without the file. */
    pn?: string;
    name?: string;
    qty?: number;
    /** The row as written. Only with "Keep the original wording in the guide file". Cut at 300 characters. */
    text?: string;
  };
  _review?: {
    /** How the row found its kind of part. */
    how: 'pn' | 'pn-name' | 'alias' | 'cad-name' | 'name' | 'author';
    /** Name matches only: the score, 0 to 1. */
    score?: number;
    /** How the particular parts were chosen when the model has more of the kind than the row uses. */
    which?: 'all' | 'holds' | 'author';
    /** 'tool': accepted by rule. 'author': the author answered a question or chose by hand. */
    by: 'tool' | 'author';
    /** What the file said, when the author settled on something else. */
    said?: { pn?: string; qty?: number };
  };
  /**
   * What the pieces were when the guide was saved: one entry per different kind of part among
   * them, with how many. A part id carries a sibling counter, so an id that still resolves after a
   * re-conversion is not proof it is the same part; this is what milestone 6 compares.
   */
  _seen?: { cad: string | null; pn: string | null; class: PartClass; parts: number }[];
}

/** On each step. */
export interface StepNotes {
  _source?: { where: PlaceWords; text?: string };
  _review?: {
    /** 'file': a row of a step spreadsheet. 'read': picked out of sentences. 'suggested': put there by the tool (a parts list). 'author': added by hand. */
    from: 'file' | 'read' | 'suggested' | 'author';
    /** True once the author pressed "This step is right". The publish guard refuses 'read' and 'suggested' steps without it. */
    confirmed?: true;
  };
}

/** On a step item, a torque entry, a callout and a tool: where it stood, and the rule that read it. */
export interface FactNotes {
  _source?: { where: PlaceWords; rule?: string; text?: string };
}
