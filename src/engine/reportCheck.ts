/**
 * Checks a _report.json before the page shows it. The report only feeds the "Model check"
 * section, so a damaged one must never stop a guide from opening or break the page: it is simply
 * not used, and the page says the model check is unavailable.
 */
import type { ReportFile } from '../schema/parts';

const LEVELS = ['pass', 'warn', 'fail'];

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The report when every check in it can be shown (a code, a known level and a message), or null. */
export function usableReport(value: unknown): ReportFile | null {
  if (!isObject(value) || !Array.isArray(value.checks)) return null;
  const sound = value.checks.every(
    (check: unknown) => isObject(check) && typeof check.code === 'string' && typeof check.level === 'string' && LEVELS.includes(check.level) && typeof check.message === 'string',
  );
  return sound ? (value as unknown as ReportFile) : null;
}
