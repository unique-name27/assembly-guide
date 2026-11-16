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
    how: 'pn' | 'alias' | 'cad-name' | 'name' | 'author';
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
