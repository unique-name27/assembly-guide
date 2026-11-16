/**
 * The mark on the selected part in the 3D view: a ring round it, a leader line and its name. It
 * shows which part is selected by shape and words, not by colour alone, and it works the same for
 * every kind of part (a single screw among forty included). It is drawn with page elements on top
 * of the canvas and follows the part as the view moves.
 */
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import type { Engine, ScreenSpot } from '../engine/engine';
import { furnitureRects, furnitureVersion } from './furniture';
import { partTitle } from './labels';
import { layoutMarker } from './marker';
import { guide, lookName, selectedId } from './state';

export function SelectionMarker({ engine }: { engine: Engine }) {
  const part = guide.value?.parts.find((entry) => entry.id === selectedId.value);
  const title = part ? partTitle(part) : '';
  // Reading this makes the mark lay itself out again when a panel moves; the panels' positions
  // themselves come from furniture.ts, which measures them only when they change.
  void furnitureVersion.value;
  // Each look draws the name tag in its own lettering (Blueprint's is wider), so its size is
  // measured again when the look changes.
  const look = lookName.value;

  const root = useRef<HTMLDivElement>(null);
  const halo = useRef<SVGCircleElement>(null);
  const ring = useRef<SVGCircleElement>(null);
  const dot = useRef<SVGCircleElement>(null);
  const lineHalo = useRef<SVGLineElement>(null);
  const line = useRef<SVGLineElement>(null);
  const label = useRef<HTMLDivElement>(null);
  const spot = useRef<ScreenSpot | null>(null);
  /** The label's size, measured once for each name it shows in each look. */
  const labelSize = useRef({ title: '', look: '', width: 0, height: 0 });

  // Moves the elements directly: this runs for every frame of a camera move, so it measures
  // nothing on the page. The panels' positions are cached, and so is the label's own size.
  const place = () => {
    const where = spot.current;
    if (!root.current || !label.current) return;
    const show = !!where && where.visible && title !== '';
    root.current.hidden = !show;
    if (!where || !show) return;
    if (labelSize.current.title !== title || labelSize.current.look !== look || labelSize.current.width === 0) {
      labelSize.current = { title, look, width: label.current.offsetWidth, height: label.current.offsetHeight };
    }
    const layout = layoutMarker(where, labelSize.current, { width: window.innerWidth, height: window.innerHeight }, furnitureRects());
    root.current.dataset.kind = layout.kind;
    // With no room for the name tag clear of the panels, it is left out: the part's card names the part.
    root.current.dataset.tag = layout.labelClear ? 'on' : 'off';
    for (const circle of [halo.current, ring.current]) {
      circle?.setAttribute('cx', where.x.toFixed(1));
      circle?.setAttribute('cy', where.y.toFixed(1));
      circle?.setAttribute('r', layout.ringRadius.toFixed(1));
    }
    dot.current?.setAttribute('cx', where.x.toFixed(1));
    dot.current?.setAttribute('cy', where.y.toFixed(1));
    for (const leader of [lineHalo.current, line.current]) {
      leader?.setAttribute('x1', layout.line.x1.toFixed(1));
      leader?.setAttribute('y1', layout.line.y1.toFixed(1));
      leader?.setAttribute('x2', layout.line.x2.toFixed(1));
      leader?.setAttribute('y2', layout.line.y2.toFixed(1));
    }
    label.current.style.transform = `translate(${Math.round(layout.label.left)}px, ${Math.round(layout.label.top)}px)`;
  };
  const latestPlace = useRef(place);
  latestPlace.current = place;

  useEffect(
    () =>
      engine.on('marker', (where) => {
        spot.current = where;
        latestPlace.current();
      }),
    [engine],
  );
  // After every render: the name arrives a moment after the position, and a new name changes the
  // label's size. This is also what hides the mark while nothing is selected.
  useLayoutEffect(() => {
    place();
  });

  return (
    <div class="marker" ref={root} aria-hidden="true">
      <svg class="marker-art">
        <circle class="marker-halo" ref={halo} />
        <line class="marker-halo" ref={lineHalo} />
        <circle class="marker-ring" ref={ring} />
        <line class="marker-line" ref={line} />
        <circle class="marker-dot" ref={dot} r="3.5" />
      </svg>
      <div class="marker-label" ref={label}>
        {title}
      </div>
    </div>
  );
}
