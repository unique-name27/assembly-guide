// The hints file: what the person converting tells the blow-up analysis about the model.
// The format and what each key means are written up at the top of explode.mjs:
//
//   { "base": ["<part id or group id>", ...], "units": ["<group id>", ["<part id>", "<part id>", ...], ...] }
//
// This module only finds, reads and shape-checks the file. Whether the ids in it exist in the
// model is checked later, against the parts (explode.mjs resolveHints), and shown in the report.

import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';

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

/**
 * Finds and reads the hints for a conversion.
 * @param {{ option?: string, stepFile?: string }} from  the --hints value, and the STEP file being converted
 * @returns {{ hints: { base: string[], units: (string | string[])[] } | null, path: string | null, how: 'given' | 'beside' | 'none' }}
 *   how: 'given' when --hints named the file, 'beside' when it was found next to the STEP file.
 */
export function loadHints({ option, stepFile } = {}) {
  let path = null;
  let how = 'none';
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

/** One line for the terminal saying which hints file is used, or that none is. */
export function hintsLine({ path, how }, stepFile) {
  if (how === 'given') return `Hints file: ${path} (given with --hints)`;
  if (how === 'beside') return `Hints file: ${path} (found beside the STEP file)`;
  return stepFile === undefined
    ? 'Hints file: none (give one with --hints <file> to name the base or parts that move as one piece)'
    : `Hints file: none (no --hints given, and there is no ${basename(hintsBeside(stepFile))} beside the STEP file)`;
}
