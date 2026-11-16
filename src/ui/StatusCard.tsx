/**
 * The message in the middle of the 3D area: loading progress in bytes, a guide that could not be
 * opened (with what was tried), or a 3D view the browser has interrupted.
 */
import { PROBLEM_TITLE_ID } from './focus';
import { megabytes } from './labels';
import { contextLost, problem, progress, status } from './state';

export function StatusCard() {
  const state = status.value;
  const issue = problem.value;

  if (state === 'error' && issue) {
    return (
      <div class="status">
        <section class="status-card" role="alert">
          {/* It takes the keyboard when the address led here from another guide (see App.tsx). */}
          <h2 id={PROBLEM_TITLE_ID} tabIndex={-1}>
            {issue.title}
          </h2>
          <p>{issue.message}</p>
          {issue.tried.length > 0 && (
            <>
              <p class="label">What was tried</p>
              <ul class="tried">
                {issue.tried.map((url) => (
                  <li key={url}>{url}</li>
                ))}
              </ul>
            </>
          )}
          {issue.hint && <p>{issue.hint}</p>}
        </section>
      </div>
    );
  }

  if (state === 'loading') {
    const { loaded, total } = progress.value;
    return (
      <div class="status">
        <section class="status-card" role="status">
          <h2>Loading the model</h2>
          <progress max={total || 1} value={total ? loaded : undefined} aria-label="Model download" />
          <p>{total ? `${megabytes(loaded)} of ${megabytes(total)}` : 'Reading the parts list'}</p>
        </section>
      </div>
    );
  }

  if (contextLost.value) {
    return (
      <div class="status">
        <section class="status-card" role="status">
          <h2>The 3D view was interrupted</h2>
          <p>The browser paused 3D graphics, which can happen when the computer is busy. The view comes back by itself; if it does not, reload the page.</p>
        </section>
      </div>
    );
  }

  return null;
}
