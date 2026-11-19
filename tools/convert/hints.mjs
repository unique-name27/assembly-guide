// The hints file: what the person converting tells the blow-up analysis about the model.
// The format and what each key means are written up at the top of explode.mjs:
//
//   { "base": ["<part id or group id>", ...], "units": ["<group id>", ["<part id>", "<part id>", ...], ...] }
//
// This module finds, reads and shape-checks the file, and writes the ready hints file for the
// sets the report suggests (suggestionLines). Whether the ids in it exist in the model is checked
// later, against the parts (explode.mjs resolveHints), and shown in the report.

import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const isId = (value) => typeof value === 'string' && value.length > 0;

/**
 * Reads the text of a hints file. Throws a plain-language error when it is not what the format allows.
 * @param {string} text
 * @param {string} [where]  how to name the file in an error
 * @returns {{ base: string[], units: (string | string[])[] }}
 */
export function parseHints(text, where = 'The hints file') {
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(`${where} could not be read: it is not valid JSON (${error.message}).`);
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new Error(`${where} must hold one object: { "base": [...], "units": [...] }.`);
  for (const key of Object.keys(data)) {
    if (key !== 'base' && key !== 'units') throw new Error(`${where} has a key "${key}" that is not understood. Only "base" and "units" are allowed.`);
  }
  const base = data.base ?? [];
  if (!Array.isArray(base) || !base.every(isId)) throw new Error(`${where}: "base" must be a list of part ids or group ids, each in double quotes.`);
  const units = data.units ?? [];
  const isUnit = (entry) => isId(entry) || (Array.isArray(entry) && entry.length > 0 && entry.every(isId));
  if (!Array.isArray(units) || !units.every(isUnit)) throw new Error(`${where}: "units" must be a list in which every entry is a group id, or a list of part ids.`);
  return { base, units };
}

/** Where a STEP file's own hints file would be: <stem>.hints.json beside it. */
export function hintsBeside(stepFile) {
  const file = resolve(stepFile);
  return join(dirname(file), `${basename(file, extname(file))}.hints.json`);
}

/** The --hints value that converts with no hints file at all, even when one lies beside the STEP file. */
export const NO_HINTS = 'none';

/**
 * Finds and reads the hints for a conversion.
 * @param {{ option?: string, stepFile?: string }} from  the --hints value, and the STEP file being converted
 * @returns {{ hints: { base: string[], units: (string | string[])[] } | null, path: string | null, how: 'given' | 'beside' | 'none' | 'off' }}
 *   how: 'given' when --hints named the file, 'beside' when it was found next to the STEP file,
 *   'off' when --hints none said to use none. (A file that is really called "none": --hints ./none.)
 */
export function loadHints({ option, stepFile } = {}) {
  let path = null;
  let how = 'none';
  if (option === NO_HINTS) return { hints: null, path, how: 'off' };
  if (option !== undefined) {
    path = resolve(option);
    how = 'given';
    if (!existsSync(path)) throw new Error(`No such hints file: ${path}`);
  } else if (stepFile !== undefined && existsSync(hintsBeside(stepFile))) {
    path = hintsBeside(stepFile);
    how = 'beside';
  }
  if (path === null) return { hints: null, path, how };
  return { hints: parseHints(readFileSync(path, 'utf8'), `The hints file ${path}`), path, how };
}

/** The name of the ready hints file convert.mjs leaves in the conversion's cache folder when the report suggests sets of parts. */
export const SUGGESTED_HINTS = 'suggested.hints.json';

/**
 * The hints to try next when the report suggests sets of parts that are fitted as one piece: the
 * hints that were given (if any), with the suggested sets added under "units".
 * @param {{ base: string[], units: (string | string[])[] } | null} given  the hints file used, parsed
 * @param {string[][]} suggested   part ids per set
 * @param {Set<string>} declaredIds  the parts the given hints already name (in the base or a unit)
 * @returns {{ base?: string[], units: (string | string[])[] } | null}
 *   null when a suggested set takes in a part the given hints already name: the person has to
 *   choose, because a part named twice would only make the next conversion fail.
 */
export function suggestedHints(given, suggested, declaredIds) {
  if (suggested.some((ids) => ids.some((id) => declaredIds.has(id)))) return null;
  const out = {};
  if (given?.base?.length) out.base = given.base;
  out.units = [...(given?.units ?? []), ...suggested];
  return out;
}

/**
 * A command line to paste as it stands, into PowerShell or into Git Bash alike. A word of nothing
 * but letters, digits and _ . / : - stays bare; any other word is put in single quotes, which both
 * shells take literally. A word with a single quote in it goes in double quotes instead (the two
 * shells write a quote inside single quotes differently), unless it also holds $ ` ! " or \, which
 * double quotes do not keep in both: then the quote is written twice, as PowerShell reads it.
 * Paths should be given with forward slashes (see slashes), which both shells read the same.
 */
export function commandLine(words) {
  return words.map(shellWord).join(' ');
}

function shellWord(word) {
  if (/^[A-Za-z0-9_./:-]+$/.test(word)) return word;
  if (!word.includes("'")) return `'${word}'`;
  if (!/[$`!"\\]/.test(word)) return `"${word}"`;
  return `'${word.replaceAll("'", "''")}'`;
}

/** A path with forward slashes, as both PowerShell and Git Bash read it. */
export const slashes = (path) => path.split(sep).join('/');

/** Is this the same file? On Windows, case does not count. */
function samePath(a, b) {
  const one = resolve(a);
  const two = resolve(b);
  return process.platform === 'win32' ? one.toLowerCase() === two.toLowerCase() : one === two;
}

/**
 * What convert.mjs does with the report's suggested sets of parts that are fitted as one piece.
 * When it can, it writes them as a ready hints file into the cache folder (beside the reader's raw/
 * folder, which the reader alone looks after) and gives the exact command to run again with it, so
 * that nobody has to copy ids by hand. It writes no file and gives no command when the checks
 * failed or the hints given name ids that are not in the model (the command would only fail again):
 * then it lists the sets' ids. A run removes a suggestion file that an earlier run left, unless that
 * file is the hints file this run was given (so the printed command works when run twice).
 * @param {object} run
 * @param {{ result: string, checks: { code: string, data?: any }[] }} run.report  the report of this run
 * @param {{ parts: { id: string, explode?: { source?: string } }[] } | null} run.parts  parts.json of this run
 * @param {string} run.cacheDir  the conversion's cache folder
 * @param {string} run.stepFile
 * @param {string} run.outDir
 * @param {{ id: string }} run.settings
 * @param {Record<string, string>} run.options  the options as given on the command line
 * @param {{ hints: object | null, path: string | null }} run.hinted  what loadHints gave
 * @param {string} [run.here]  the folder the command is run from
 * @param {string} [run.script]  convert.mjs
 * @returns {string[]} lines for the terminal
 */
export function suggestionLines({ report, parts, cacheDir, stepFile, outDir, settings, options, hinted, here = process.cwd(), script = join(dirname(fileURLToPath(import.meta.url)), 'convert.mjs') }) {
  const path = join(cacheDir, SUGGESTED_HINTS);
  const inUse = hinted.path !== null && samePath(hinted.path, path);
  if (!inUse) rmSync(path, { force: true });
  const check = report.checks.find((c) => c.code === 'EXPLODE_UNITS_SUGGESTED');
  if (!check) return [];
  const sets = check.data.units;
  const one = sets.length === 1;
  const listed = [];
  sets.forEach((ids, n) => {
    if (!one) listed.push(`  Set ${n + 1}:`);
    for (const id of ids) listed.push(`    ${id}`);
  });
  const unknown = report.checks.find((c) => c.code === 'EXPLODE_HINTS')?.data?.unknownIds ?? [];
  if (report.result === 'fail' || unknown.length > 0) {
    return [
      `Because the checks failed, no hints file was written for the suggested ${one ? 'set' : 'sets'}, and no command is given to try ${one ? 'it' : 'them'}: it would only fail again. Put the problems in the report right first, then convert again. The suggested ${one ? 'set is' : 'sets are'}:`,
      ...listed,
    ];
  }
  const declared = new Set((parts?.parts ?? []).filter((part) => part.explode?.source === 'author').map((part) => part.id));
  const hints = suggestedHints(hinted.hints, sets, declared);
  if (hints === null) {
    return [
      `The suggested ${one ? 'set takes' : 'sets take'} in parts that your hints file already names, so no hints file was written for ${one ? 'it' : 'them'}. Decide which parts belong together, put them in your hints file under "units", and convert again. The suggested ${one ? 'set is' : 'sets are'}:`,
      ...listed,
    ];
  }
  writeFileSync(path, `${JSON.stringify(hints, null, 2)}\n`);
  const shown = (file) => slashes(relative(here, file) || '.');
  const words = ['node', shown(script), shown(stepFile), '--id', settings.id, '--out', shown(outDir)];
  if (options.up !== undefined) words.push('--up', options.up);
  if (options.front !== undefined) words.push('--front', options.front);
  if (options['max-seconds'] !== undefined) words.push('--max-seconds', String(options['max-seconds']));
  words.push('--hints', shown(path));
  return [
    `The suggested ${one ? 'set is' : 'sets are'} written as a ready hints file: ${shown(path)}${hinted.hints && !inUse ? ' (with what your own hints file says as well)' : ''}. To try ${one ? 'it' : 'them'}, run:`,
    `  ${commandLine(words)}`,
    `Then look at the blow-up again. A later run that has nothing to suggest clears that file away, unless it is the hints file that run was given. To keep it, copy it first to ${shown(hintsBeside(stepFile))}: there the next conversion uses it by itself.`,
  ];
}

/** One line for the terminal saying which hints file is used, or that none is. */
export function hintsLine({ path, how }, stepFile) {
  if (how === 'given') return `Hints file: ${path} (given with --hints)`;
  if (how === 'beside') return `Hints file: ${path} (found beside the STEP file)`;
  if (how === 'off') return 'Hints file: none (--hints none was given, so not even a hints file beside the STEP file is used)';
  return stepFile === undefined
    ? 'Hints file: none (give one with --hints <file> to name the base or parts that move as one piece)'
    : `Hints file: none (no --hints given, and there is no ${basename(hintsBeside(stepFile))} beside the STEP file)`;
}
