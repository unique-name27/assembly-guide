/**
 * "Guide check": what the check of the step-by-step instructions found, in its own plain words,
 * inside a collapsible section like "Model check". Instructions with any failure are switched off
 * (the model still opens), and this is where a person is told why.
 */
import { showOpenedSection } from './controls';
import { guideLoad } from './state';
import { WriteWay } from './WriteWay';

/** `always`: also show the section when the check found nothing (in More); otherwise only when there is something to say. */
export function GuideCheck({ always = false }: { always?: boolean }) {
  const load = guideLoad.value;
  if (load.state === 'loading' || load.state === 'none') return null;
  if (load.state === 'unreadable') {
    return (
      <details class="check guide-check" data-fix="true" open>
        <summary>
          Guide check: the steps could not be read
          <span class="tag fail">Must fix</span>
        </summary>
        <p>{load.why}</p>
        <p>The model still opens. The step-by-step instructions are switched off until this is put right.</p>
        {!always && <WriteWay hasSteps={false} inCheck />}
      </details>
    );
  }
  const fails = load.problems.filter((problem) => problem.level === 'fail');
  const warns = load.problems.filter((problem) => problem.level === 'warn');
  if (fails.length + warns.length === 0 && !always) return null;
  const summary = [fails.length ? `${fails.length} to fix` : null, warns.length ? `${warns.length} to check` : null].filter(Boolean).join(', ') || 'no problems';
  return (
    <details class="check guide-check" data-fix={fails.length > 0 ? 'true' : 'false'} open={fails.length > 0} onToggle={showOpenedSection}>
      <summary>
        Guide check: {summary}
        {fails.length > 0 && <span class="tag fail">Must fix</span>}
      </summary>
      {/* What is wrong comes first: it is what a person opens this for. What follows from it comes after the list. */}
      {fails.length + warns.length > 0 ? (
        <ul>
          {[...fails, ...warns].map((problem, index) => (
            <li key={`${problem.code}-${index}`}>
              <span class={`tag ${problem.level === 'fail' ? 'fail' : 'warn'}`}>{problem.level === 'fail' ? 'Must fix' : 'Worth checking'}</span>
              {problem.message}
            </li>
          ))}
        </ul>
      ) : (
        <p>The step-by-step instructions passed every check.</p>
      )}
      {fails.length > 0 && <p>The step-by-step instructions have problems, so they are switched off. The model still opens.</p>}
      {fails.length > 0 && !always && <WriteWay hasSteps={false} inCheck />}
    </details>
  );
}
