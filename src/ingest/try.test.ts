// The try-out command: `npm run ingest:try -- <file> <guide id> [--private]`.
//
// tools/ingest/try.mjs sets three environment variables and runs this one file, because a node
// script cannot import the TypeScript. It reads an instruction file against a converted model and
// prints, per row: the place, the words, the rule, the band, the first three candidates with their
// scores, and how "which ones" ended (done, offered, asked). Nothing is written and nothing leaves
// the PC. Without the variables (the ordinary test run) only the small proof below runs.
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newDraft, type DraftFile } from '../author/draft';
import { openQuestions } from '../author/questions';
import { intakeOfFile } from '../author/testkit';
import type { PartsFile } from '../schema/parts';
import { csvToGrid } from './csv';
import { findHeader, mapColumns } from './headers';
import type { Intake } from './intake';
import { kindIndex, kindsOf, type Kind } from './kinds';
import { readStepSheet } from './stepSheet';

const pad = (text: string, width: number): string => (text.length >= width ? text : text + ' '.repeat(width - text.length));

/** The report of one file against one model, as lines of text. */
export function tryReport(intake: Intake, draft: DraftFile, parts: PartsFile, kinds: readonly Kind[]): string[] {
  const index = kindIndex(kinds);
  const lines = new Map(intake.lines.map((line) => [line.key, line]));
  const questions = openQuestions(draft, parts, kinds);
  const out: string[] = [];
  out.push(`${intake.file.name}: read as ${intake.input === 'bom' ? 'a parts list' : intake.input === 'steps' ? 'a step spreadsheet' : 'a procedure'}. ${intake.steps.length} steps, ${intake.lines.length} rows, ${intake.notes.length} notes.`);
  out.push(`Model ${parts.id}: ${parts.parts.length} parts in ${kinds.filter((kind) => kind.inside === null).length} kinds.`);
  const counts = { sure: 0, check: 0, none: 0 };
  for (const row of draft.rows) {
    const line = lines.get(row.key);
    const band = row.use?.as === 'noShape' ? 'not in the 3D model' : row.match.band === 'sure' ? 'Sure' : row.match.band === 'check' ? 'Check this' : 'No match';
    if (row.use?.as !== 'noShape') counts[row.match.band] += 1;
    const first = row.match.candidates[0];
    const rule = row.use?.as === 'noShape' ? 'file' : first ? first.how : '-';
    const candidates = row.match.candidates
      .slice(0, 3)
      .map((each) => `${index.byId.get(each.kind)?.cad ?? index.groups.find((group) => group.id === each.kind)?.cad ?? '(no name)'}${each.score === null ? ` [${each.near ?? 'near'}]` : ` ${each.score.toFixed(2)}`}${each.inside ? ' (inside a ready-built piece)' : ''}`)
      .join('; ');
    const use = row.use;
    const which = use?.as === 'parts' ? (use.pieces.length === 0 ? 'asked' : use.offered ? `offered ${use.pieces.length}` : `done ${use.pieces.length}`) : use?.as === 'noShape' ? `done, ${use.qty} with no shape` : '-';
    const question = questions.find((each) => each.row === row.key);
    out.push(`${pad(line?.at.place ?? row.key, 24)} | ${pad([row.said.pn, row.said.name, row.said.qty].filter((each) => each !== undefined).join(' | '), 46)} | ${pad(rule, 8)} | ${pad(band, 19)} | ${pad(candidates || '-', 60)} | which: ${pad(which, 12)}${question ? ` | ${question.code}` : ''}`);
  }
  out.push(`Sure: ${counts.sure}. Check this: ${counts.check}. No match: ${counts.none}. Open questions: ${questions.length}.`);
  return out;
}

describe('the try-out command', () => {
  it('reports the two rows of the template against the stand-in', () => {
    const parts = JSON.parse(readFileSync(resolve(process.cwd(), 'public', 'guides', 'standin-4u', 'parts.json'), 'utf8')) as PartsFile;
    const kinds = kindsOf(parts);
    const grid = csvToGrid(readFileSync(resolve(process.cwd(), 'fixtures', 'standin-4u', 'instructions', 'template-steps.csv'), 'utf8'));
    const header = findHeader(grid);
    if (!header) throw new Error('the template has no heading row');
    const intake = readStepSheet(grid, mapColumns(grid, header, 'steps'), { name: 'template-steps.csv', type: 'csv' });
    const draft = newDraft(intake, parts, { id: 'try', now: '2026-11-14T00:00:00.000Z', name: 'template-steps.csv' });
    const report = tryReport(intake, draft, parts, kinds);
    // Typed by hand from the template: the mainboard by its number (one in the model, so done), the screws by theirs (offered: the model says which 9 hold the mainboard down).
    expect(report.some((line) => line.includes('MBD-X13DEG-QT | Mainboard | 1') && line.includes('| pn ') && line.includes('| Sure') && line.includes('which: done 1'))).toBe(true);
    expect(report.some((line) => line.includes('MS-0304-ZN | Screw M3 x 4 mm | 9') && line.includes('| Sure') && line.includes('which: offered 9') && line.includes('ROW_WHICH_OFFER'))).toBe(true);
  });

  const file = process.env.INGEST_TRY_FILE;
  const guideId = process.env.INGEST_TRY_GUIDE;
  it.skipIf(!file || !guideId)('prints the report of the file named on the command line', async () => {
    const folder = resolve(process.cwd(), process.env.INGEST_TRY_PRIVATE === '1' ? 'guides-private' : resolve('public', 'guides'), guideId ?? '');
    const partsFile = resolve(folder, 'parts.json');
    const path = isAbsolute(file ?? '') ? (file ?? '') : resolve(process.cwd(), file ?? '');
    if (!existsSync(partsFile)) throw new Error(`There is no converted model at ${partsFile}.`);
    if (!existsSync(path)) throw new Error(`There is no file at ${path}.`);
    const parts = JSON.parse(readFileSync(partsFile, 'utf8')) as PartsFile;
    const kinds = kindsOf(parts);
    const intake = await intakeOfFile(path, path.split(/[\\/]/).pop() ?? 'file', kinds);
    const draft = newDraft(intake, parts, { id: 'try', now: new Date().toISOString(), name: intake.file.name });
    const report = tryReport(intake, draft, parts, kinds);
    process.stdout.write(`\n${report.join('\n')}\n\n`);
    expect(report.length).toBeGreaterThan(2);
  });
});
