/**
 * The band over a preview of a draft: above everything, and it cannot be closed. It says that
 * what is on screen is a draft, kept only in this browser and not published, and it holds the
 * one way back: "Back to writing".
 */
import { useCallback, useLayoutEffect, useRef } from 'preact/hooks';
import type { Writer } from '../../author/controller';
import { oncePerPress } from '../controls';
import { useFurniture } from '../furniture';
import { focusOn } from './bits';

export function PreviewBand({ writer }: { writer: Writer }) {
  const furniture = useFurniture<HTMLDivElement>(true);
  const band = useRef<HTMLDivElement | null>(null);
  // (One and the same function for as long as the band is on the page: a new one on every draw would take the band off the list of panels and put it back each time.)
  const setBand = useCallback(
    (element: HTMLDivElement | null) => {
      band.current = element;
      furniture(element);
    },
    [furniture],
  );
  const left = writer.previewLeftOut();
  // The panels stand under the band, however many lines its words take at this width.
  useLayoutEffect(() => {
    const element = band.current;
    if (!element) return;
    const tell = () => document.documentElement.style.setProperty('--preview-band', `${Math.ceil(element.getBoundingClientRect().height)}px`);
    tell();
    const watch = new ResizeObserver(tell);
    watch.observe(element);
    return () => {
      watch.disconnect();
      document.documentElement.style.removeProperty('--preview-band');
    };
  }, []);
  return (
    <div
      class="preview-band"
      id="preview-band"
      ref={setBand}
      role="region"
      aria-label="Preview of a draft"
    >
      <p id="preview-words">
        <strong>Draft.</strong> Only in this browser. Not published.{left > 0 ? ` ${left} ${left === 1 ? 'row is' : 'rows are'} not in it yet.` : ''}
      </p>
      <button
        type="button"
        id="preview-back"
        onKeyDown={oncePerPress}
        onClick={() => {
          void writer.endPreview().then(() => focusOn('card-title'));
        }}
      >
        Back to writing
      </button>
    </div>
  );
}
