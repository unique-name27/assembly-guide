/**
 * The drawing read-out (?debug=1 in the address): which quality tier is in use and what the last
 * frames cost on this device. It is ordinary page text that is refreshed twice a second, so
 * showing it never makes the 3D view draw a frame. It counts as one of the page's panels: the
 * camera keeps the model clear of it, like the parts list and the dock.
 */
import { useEffect, useState } from 'preact/hooks';
import type { Engine } from '../engine/engine';
import { useFurniture } from './furniture';

const REFRESH_MS = 500;

const ms = (value: number): string => `${value < 10 ? value.toFixed(1) : Math.round(value)} ms`;

/** The read-out as rows of [name, value], in plain words. */
export function debugRows(engine: Engine): [string, string][] {
  const quality = engine.quality();
  const perf = engine.perf();
  const motion = perf.motion;
  return [
    ['Look', engine.look().label],
    ['Quality', `${quality.tier} (${quality.forced ? 'set in the address' : 'chosen from frame times'})`],
    ['Pixel ratio', `${quality.pixelRatio.toFixed(2)}, edge smoothing ${quality.msaa ? `${quality.msaa}x` : 'off'}`],
    ['Shadow', quality.shadowMap ? `${quality.shadowMap} px map` : 'no shadow map'],
    ['Extra passes', quality.post ? (quality.occlusion ? 'on, with soft shading where parts meet' : 'on') : 'off'],
    ['Draw calls', perf.drawCalls.toLocaleString('en')],
    ['Triangles', perf.triangles.toLocaleString('en')],
    ['Last motion', motion ? `${ms(motion.averageMs)} average, ${ms(motion.worstMs)} worst, ${motion.frames} frames` : 'nothing has moved yet'],
    ['Graphics time', perf.gpuMs === null ? 'this browser does not report it' : `${ms(perf.gpuMs)} a frame`],
    ['Idle frames', `${perf.idleFrames} (must stay 0)`],
    ['Frames', `${perf.frames.toLocaleString('en')} drawn, the last ${(perf.sinceLastFrameMs / 1000).toFixed(1)} s ago`],
    ['Graphics device', quality.gpu],
  ];
}

export function DebugPanel({ engine }: { engine: Engine }) {
  const [rows, setRows] = useState(() => debugRows(engine));
  const [copied, setCopied] = useState(false);
  const panelRef = useFurniture<HTMLElement>(true);
  useEffect(() => {
    const timer = window.setInterval(() => setRows(debugRows(engine)), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [engine]);

  const copy = () => {
    const text = debugRows(engine)
      .map(([name, value]) => `${name}: ${value}`)
      .join('\n');
    void navigator.clipboard?.writeText(text).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };

  return (
    <section class="debug" ref={panelRef} aria-label="Drawing read-out">
      <h2>Drawing read-out</h2>
      <dl>
        {rows.map(([name, value]) => (
          <div key={name} data-row={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <button type="button" class="quiet" onClick={copy}>
        {copied ? 'Copied' : 'Copy read-out'}
      </button>
    </section>
  );
}
