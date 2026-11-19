// The accessibility scan of a page as it is drawn right now: ONE function that runs in the page,
// with nothing outside it, so any run can hand it to the page as text and call it there:
//
//   import { a11yScan } from './scan.mjs';
//   ...  `window.__a11yScan = window.__a11yScan || (${a11yScan.toString()});`  ...
//   const report = window.__a11yScan();          // in the page, after the page has settled
//
// It looks at what a person and a screen reader are given at that moment. When a dialog is open
// (showModal), the rest of the page cannot be used, so the controls, the headings and the text are
// those of the dialog; the ids, the pictures and the one h1 are always those of the whole page.
//
// The report (every list holds plain sentences; empty lists mean nothing was found):
//   names      controls (buttons, links, form fields, summaries, anything that takes the keyboard)
//              that have no accessible name
//   ids        ids used more than once
//   alts       img elements with no alt attribute (alt="" is fine: the picture says nothing the
//              words beside it do not)
//   h1         how many h1 headings the page exposes (exactly one is wanted)
//   headings   skipped heading levels (an h4 straight after an h2, say), in reading order
//   dialogs    open dialogs that are not labelled
//   tabindex   elements with a positive tabindex
//   contrast   text (and the hint in an empty box) whose contrast against the nearest opaque background behind it is under
//              4.5 : 1 (3 : 1 for large text: 24 px, or 18.66 px bold)
//   over3d     text with no opaque background between it and the 3D picture: its contrast cannot be
//              judged from the page (the picture changes), so it is listed apart, with its colour
//   inactive   text of a control marked aria-disabled under the contrast wanted: inactive controls
//              are exempt from the contrast rule (WCAG 1.4.3), listed so a person can still look
//   unjudged   text over a background picture or a gradient: not judged, listed
//   counts     how many controls, headings and text runs were looked at
//
// Colours are read by painting them into a canvas, so any colour the page can write (rgb, oklch,
// color-mix, a system colour) is compared in sRGB as the screen shows it.
export const a11yScan = () => {
  const report = { names: [], ids: [], alts: [], h1: 0, headings: [], dialogs: [], tabindex: [], contrast: [], over3d: [], inactive: [], unjudged: [], counts: { controls: 0, headings: 0, texts: 0 } };
  const modal = [...document.querySelectorAll('dialog[open]')].filter((dialog) => dialog.matches(':modal')).pop() || null;
  const scope = modal || document.body;
  const short = (text, n = 50) => String(text).replace(/\s+/g, ' ').trim().slice(0, n);
  const label = (element) => element.id ? '#' + element.id : element.tagName.toLowerCase() + (element.className && typeof element.className === 'string' ? '.' + element.className.trim().split(/\s+/)[0] : '');

  // Exposed: drawn (or only clipped out of sight, as words for a screen reader are), not hidden,
  // not inside something hidden from a screen reader, not shut away by inert.
  const exposed = (element) => {
    for (let up = element; up && up !== document.documentElement; up = up.parentElement) {
      if (up.hidden || up.getAttribute('aria-hidden') === 'true' || up.inert) return false;
      if (up.tagName === 'DIALOG' && !up.open) return false;
      if (up.tagName === 'DETAILS' && !up.open && up !== element) {
        // Inside a closed <details>, only its summary is exposed.
        const summary = up.querySelector(':scope > summary');
        if (!summary || !summary.contains(element)) return false;
      }
    }
    const style = getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return false;
    return element.getClientRects().length > 0 || style.display === 'contents';
  };

  // The text a screen reader would read for an element's content: words, the alt of pictures, the label of an svg.
  const textOf = (element) => {
    let out = '';
    for (const node of element.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) out += node.textContent;
      else if (node.nodeType === Node.ELEMENT_NODE) {
        const child = node;
        if (child.getAttribute('aria-hidden') === 'true' || child.hidden) continue;
        const style = getComputedStyle(child);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        if (child.tagName === 'IMG') out += ' ' + (child.getAttribute('alt') || '') + ' ';
        else if (child.getAttribute('aria-label')) out += ' ' + child.getAttribute('aria-label') + ' ';
        else if (child.tagName.toLowerCase() === 'svg') out += ' ' + (child.querySelector('title')?.textContent || '') + ' ';
        else out += ' ' + textOf(child) + ' ';
      }
    }
    return out.replace(/\s+/g, ' ').trim();
  };
  const nameOf = (element) => {
    const by = element.getAttribute('aria-labelledby');
    if (by) {
      const words = by.split(/\s+/).map((id) => document.getElementById(id)).filter(Boolean).map((each) => textOf(each) || each.getAttribute('aria-label') || '').join(' ').trim();
      if (words) return words;
    }
    const aria = element.getAttribute('aria-label');
    if (aria && aria.trim()) return aria.trim();
    const tag = element.tagName;
    if (tag === 'INPUT' && ['button', 'submit', 'reset'].includes(element.type)) return element.value || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
      const labels = [...(element.labels || [])].map(textOf).join(' ').trim();
      if (labels) return labels;
      return (element.getAttribute('title') || element.getAttribute('placeholder') || '').trim();
    }
    if (tag === 'IMG') return (element.getAttribute('alt') || '').trim();
    return textOf(element) || (element.getAttribute('title') || '').trim();
  };

  // ---- Controls: each has a name; no positive tabindex anywhere ----
  const CONTROLS = 'button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="link"], [role="checkbox"], [role="radio"], [role="switch"], [role="tab"], [role="option"], [role="slider"], [role="listbox"], [role="menuitem"], [tabindex]:not([tabindex="-1"]), canvas[role]';
  for (const element of scope.querySelectorAll(CONTROLS)) {
    if (!exposed(element)) continue;
    report.counts.controls++;
    if (!nameOf(element)) report.names.push(label(element) + ' (' + (element.getAttribute('role') || element.tagName.toLowerCase()) + ') has no accessible name');
  }
  for (const element of document.querySelectorAll('[tabindex]')) {
    const value = Number(element.getAttribute('tabindex'));
    if (value > 0) report.tabindex.push(label(element) + ' has tabindex="' + element.getAttribute('tabindex') + '"');
  }
  // Something that takes the keyboard inside a part hidden from a screen reader is a control no one can name.
  for (const hidden of scope.querySelectorAll('[aria-hidden="true"]')) {
    for (const element of hidden.querySelectorAll('button, a[href], input, select, textarea, summary, [tabindex]:not([tabindex="-1"])')) {
      const style = getComputedStyle(element);
      if (element.getClientRects().length > 0 && style.visibility !== 'hidden' && !element.disabled && !element.inert && !element.closest('[inert]')) report.names.push(label(element) + ' takes the keyboard inside ' + label(hidden) + ', which is hidden from a screen reader');
    }
  }

  // ---- Ids, pictures ----
  const seen = new Map();
  for (const element of document.querySelectorAll('[id]')) seen.set(element.id, (seen.get(element.id) || 0) + 1);
  for (const [id, count] of seen) if (count > 1) report.ids.push('#' + id + ' is used ' + count + ' times');
  for (const image of document.querySelectorAll('img')) if (!image.hasAttribute('alt')) report.alts.push('an img (' + short(image.getAttribute('src') || '', 40) + ') in ' + label(image.parentElement) + ' has no alt attribute');

  // ---- Headings ----
  const levelOf = (element) => (/^H[1-6]$/.test(element.tagName) ? Number(element.tagName[1]) : Number(element.getAttribute('aria-level')) || 2);
  const HEADINGS = 'h1, h2, h3, h4, h5, h6, [role="heading"]';
  // One h1 for the whole page (the page behind an open dialog still has it).
  const pageExposed = (element) => {
    for (let up = element; up && up !== document.documentElement; up = up.parentElement) {
      if (up.hidden || up.getAttribute('aria-hidden') === 'true') return false;
      if (up.tagName === 'DIALOG' && !up.open) return false;
    }
    const style = getComputedStyle(element);
    return style.display !== 'none' && style.visibility !== 'hidden' && element.getClientRects().length > 0;
  };
  report.h1 = [...document.querySelectorAll('h1, [role="heading"][aria-level="1"]')].filter(pageExposed).length;
  const order = (root) => [...root.querySelectorAll(HEADINGS)].filter((element) => (root === modal ? exposed(element) : pageExposed(element) && !element.closest('dialog')));
  const skips = (list, where) => {
    let last = 0;
    for (const heading of list) {
      const level = levelOf(heading);
      report.counts.headings++;
      if (last && level > last + 1) report.headings.push(where + ': h' + level + ' "' + short(heading.textContent, 40) + '" comes straight after an h' + last);
      last = level;
    }
  };
  skips(order(document.body), 'the page');
  if (modal) skips(order(modal), 'the dialog ' + label(modal));

  // ---- Dialogs ----
  for (const dialog of document.querySelectorAll('dialog[open]')) if (!nameOf(dialog)) report.dialogs.push(label(dialog) + ' is open and has no label');

  // ---- Contrast ----
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const paint = canvas.getContext('2d', { willReadFrequently: true });
  const rgba = (colour) => {
    if (!colour || colour === 'transparent') return [0, 0, 0, 0];
    paint.clearRect(0, 0, 1, 1);
    paint.fillStyle = '#000';
    paint.fillStyle = colour;
    paint.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = paint.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const over = (top, under) => {
    const a = top[3];
    return [top[0] * a + under[0] * (1 - a), top[1] * a + under[1] * (1 - a), top[2] * a + under[2] * (1 - a), 1];
  };
  const luminance = ([r, g, b]) => {
    const channel = (v) => {
      const s = v / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  };
  const ratio = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const hex = (c) => '#' + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const printPage = document.documentElement.dataset.mode === 'print';
  // What lies behind an element: the backgrounds of it and of everything that holds it, down to the
  // first opaque one. Reaching the page's own background means the 3D picture (which lies over it,
  // under every panel) is what is behind, except on the print page, where the page is paper.
  const behind = (element) => {
    const layers = [];
    let reason = null;
    for (let up = element; up; up = up.parentElement) {
      const style = getComputedStyle(up);
      if (up !== document.documentElement && up !== document.body) {
        if (style.backgroundImage && style.backgroundImage !== 'none') reason = reason || 'a background picture or gradient on ' + label(up);
        const colour = rgba(style.backgroundColor);
        const opacity = Number(style.opacity);
        if (colour[3] > 0) {
          layers.push([colour[0], colour[1], colour[2], colour[3] * (opacity < 1 ? opacity : 1)]);
          if (colour[3] >= 0.999 && !(opacity < 1)) return { layers, reason, base: null };
        }
      } else if (printPage) {
        const colour = rgba(getComputedStyle(document.body).backgroundColor);
        const root = rgba(getComputedStyle(document.documentElement).backgroundColor);
        return { layers, reason, base: colour[3] > 0.999 ? colour : root[3] > 0.999 ? root : [255, 255, 255, 1] };
      } else return { layers, reason, base: 'stage' };
    }
    return { layers, reason, base: [255, 255, 255, 1] };
  };
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const done = new Set();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const words = node.textContent.trim();
    if (!words) continue;
    const element = node.parentElement;
    if (!element || done.has(element) || !exposed(element)) continue;
    if (element.closest('script, style, noscript, title')) continue;
    range.selectNodeContents(node);
    const boxes = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1);
    if (boxes.length === 0) continue;
    // Clipped out of sight on purpose (words for a screen reader only): nothing to see, nothing to judge.
    const box = element.getBoundingClientRect();
    if (box.width <= 1 || box.height <= 1) continue;
    const style = getComputedStyle(element);
    if (style.clip && style.clip !== 'auto' && /rect\(0(px)?,? 0(px)?/.test(style.clip)) continue;
    if (style.clipPath && style.clipPath.startsWith('inset(50%')) continue;
    done.add(element);
    report.counts.texts++;
    let alpha = 1;
    for (let up = element; up; up = up.parentElement) alpha *= Number(getComputedStyle(up).opacity);
    if (alpha < 0.02) continue;
    const svgText = element instanceof SVGElement;
    const ink = rgba(svgText ? style.fill : style.color);
    ink[3] *= alpha;
    const size = parseFloat(style.fontSize);
    const bold = Number(style.fontWeight) >= 700 || style.fontWeight === 'bold';
    const large = size >= 24 || (size >= 18.66 && bold);
    const wanted = large ? 3 : 4.5;
    const what = '"' + short(words, 40) + '" (' + label(element) + ', ' + Math.round(size * 10) / 10 + ' px' + (bold ? ' bold' : '') + ')';
    const back = behind(element);
    if (back.reason) {
      report.unjudged.push(what + ': ' + back.reason);
      continue;
    }
    if (back.base === 'stage') {
      const shadow = style.textShadow && style.textShadow !== 'none';
      report.over3d.push(what + ': ' + hex(ink) + (ink[3] < 1 ? ' at ' + Math.round(ink[3] * 100) + '%' : '') + (back.layers.length ? ' on a see-through background' : '') + (shadow ? ', with a halo (text-shadow)' : ''));
      continue;
    }
    let ground = back.base || [255, 255, 255, 1];
    for (const layer of back.layers.reverse()) ground = over(layer, ground);
    const seenInk = over(ink, ground);
    const r = ratio(seenInk, ground);
    if (r + 1e-6 < wanted) {
      const sentence = what + ': ' + hex(seenInk) + ' on ' + hex(ground) + ' is ' + Math.round(r * 100) / 100 + ' : 1, under ' + wanted + ' : 1';
      const inactive = element.closest('[aria-disabled="true"], :disabled');
      (inactive ? report.inactive : report.contrast).push(sentence);
    }
  }
  // The hint in an empty box (its placeholder) is text too.
  for (const field of scope.querySelectorAll('input[placeholder], textarea[placeholder]')) {
    if (field.value || !exposed(field) || !field.placeholder.trim()) continue;
    report.counts.texts++;
    const hint = getComputedStyle(field, '::placeholder');
    const ink = rgba(hint.color);
    ink[3] *= Number(hint.opacity) || 1;
    const back = behind(field);
    if (back.reason || back.base === 'stage') {
      (back.reason ? report.unjudged : report.over3d).push('the hint "' + short(field.placeholder, 40) + '" (' + label(field) + ')' + (back.reason ? ': ' + back.reason : ''));
      continue;
    }
    let ground = back.base || [255, 255, 255, 1];
    for (const layer of back.layers.reverse()) ground = over(layer, ground);
    const seenInk = over(ink, ground);
    const r = ratio(seenInk, ground);
    const size = parseFloat(hint.fontSize);
    const wanted = size >= 24 ? 3 : 4.5;
    if (r + 1e-6 < wanted) report.contrast.push('the hint "' + short(field.placeholder, 40) + '" (' + label(field) + ', ' + Math.round(size * 10) / 10 + ' px): ' + hex(seenInk) + ' on ' + hex(ground) + ' is ' + Math.round(r * 100) / 100 + ' : 1, under ' + wanted + ' : 1');
  }
  return report;
};
