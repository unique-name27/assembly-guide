/**
 * "Model check": the converter's warnings and failures for this guide, in its own plain words,
 * inside a collapsible section. Passed checks are only counted. A report that is missing or that
 * cannot be read is said so, and never breaks the page.
 */
import type { ReportLevel } from '../schema/parts';
import { showOpenedSection } from './controls';
import { report, reportState } from './state';

const LEVEL_LABEL: Record<Exclude<ReportLevel, 'pass'>, string> = { fail: 'Must fix', warn: 'Worth checking' };

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export function ModelCheck() {
  const file = report.value;
  if (!file || !Array.isArray(file.checks)) {
    const missing = reportState.value === 'missing';
    return (
      <details class="check" onToggle={showOpenedSection}>
        <summary>{missing ? 'Model check: no report' : 'Model check unavailable'}</summary>
        <p>
          {missing
            ? 'This guide was published without its model check, so problems in the CAD file cannot be listed here.'
            : 'The model check for this guide could not be read, so problems in the CAD file cannot be listed here. Converting the guide again makes a fresh one.'}
        </p>
      </details>
    );
  }
  const fails = file.checks.filter((check) => check.level === 'fail');
  const warns = file.checks.filter((check) => check.level === 'warn');
  const passed = file.checks.length - fails.length - warns.length;
  const summary = [fails.length ? `${fails.length} to fix` : null, warns.length ? `${warns.length} to check` : null].filter(Boolean).join(', ') || 'no problems';
  return (
    <details class="check" data-fix={fails.length > 0 ? 'true' : 'false'} open={fails.length > 0} onToggle={showOpenedSection}>
      <summary>
        Model check: {summary}
        {fails.length > 0 && <span class="tag fail">Must fix</span>}
      </summary>
      {fails.length + warns.length > 0 && (
        <ul>
          {[...fails, ...warns].map((check, index) => (
            <li key={`${check.code}-${index}`}>
              <span class={`tag ${check.level}`}>{check.level === 'fail' ? LEVEL_LABEL.fail : LEVEL_LABEL.warn}</span>
              {check.message}
            </li>
          ))}
        </ul>
      )}
      {fails.length > 0 && <p>This model has problems that must be fixed before the guide is shared.</p>}
      <p>{passed === file.checks.length ? `All ${count(passed, 'check', 'checks')} passed.` : `${count(passed, 'other check', 'other checks')} passed.`}</p>
    </details>
  );
}
