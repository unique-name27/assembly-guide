/**
 * View preset buttons: the keyboard and touch-friendly way to look at the model from each side
 * without dragging. On a wide screen they are a row in the dock; on a narrow one they sit with
 * the move buttons behind "Move view".
 */
import type { ComponentChildren } from 'preact';
import type { ViewName } from '../engine/camera';
import type { Engine } from '../engine/engine';

const VIEWS: { name: ViewName; label: string; hint: string }[] = [
  { name: 'front', label: 'Front', hint: 'Look at the front' },
  { name: 'rear', label: 'Rear', hint: 'Look at the rear' },
  { name: 'left', label: 'Left', hint: 'Look at the left side' },
  { name: 'right', label: 'Right', hint: 'Look at the right side' },
  { name: 'top', label: 'Top', hint: 'Look down from above' },
  { name: 'three-quarter', label: 'Angled', hint: 'Look from the front corner, from above' },
];

/** `children` are extra buttons put after "Fit all". */
export function ViewBar({ engine, className, children }: { engine: Engine; className: string; children?: ComponentChildren }) {
  return (
    <div class={className} role="group" aria-label="Views">
      {VIEWS.map((view) => (
        <button key={view.name} type="button" title={view.hint} onClick={() => engine.setView(view.name)}>
          {view.label}
        </button>
      ))}
      <button type="button" class="fit" title="Bring the whole model into view" onClick={() => engine.frameAll()}>
        Fit all
      </button>
      {children}
    </div>
  );
}
