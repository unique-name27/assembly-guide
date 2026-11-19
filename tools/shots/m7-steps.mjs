// The step lists of the M7 checks (tools/shots/make-steps.mjs writes them out; tools/shots/run.mjs
// runs them, one at a time):
//
//   m7-touch     a touch screen at 390 x 844, 320 x 568, 844 x 390 and 768 x 1024, each with the home
//                bar of a phone or a tablet (env(safe-area-inset-bottom)): on every screen (Look around
//                with the sheet closed and open, the start card, a step with a warning, a step with a
//                cable, the finished-build card, Steps, Kit, Find, More, the print page) every button,
//                link, field and summary on screen is at least 44 x 44 CSS px, inside the window and
//                under nothing; the page does not scroll sideways; no panel or dialog runs out of the
//                window; nothing that can be pressed lies under the home bar
//   m7-keys      960 x 540: the whole player by real key presses alone: the start card, the kit from it,
//                start, every step by Next (confirming each warning by its button, ticking one box), the
//                finished-build card, "Go to step N" for the boxes not ticked, the N key back to the
//                end, the print link, the print page (Print, both tick boxes) and "Back to the guide".
//                After EVERY key the keyboard is on something in the page and in view (never on the
//                page itself), whatever is open: a recorder in the page notes it at the next key
//   m7-scan      the accessibility scan (tools/shots/scan.mjs) on the screens of m7-touch at 960 x 540
//                and at 390 x 844, in each of the three looks, and on the print page: names, ids, alt,
//                one h1 and no skipped level, labelled dialogs, contrast, no positive tabindex
//   m7-print     960 x 540: the print page of the stand-in: every picture drawn and none blank, the
//                hook's state, every step there; pictures of the page on screen and as it prints
//
// As in the other runs, nothing expected is typed in by hand: which steps hold for a warning, which
// have a cable or tick boxes, how many steps there are, all come from the guide.json the site serves.
// Findings that are a deliberate design are listed in ALLOWED below, each with its reason; the scan
// reports them as allowed and they do not fail the run.
import { a11yScan } from './scan.mjs';

/**
 * Scan findings that are deliberate, each with the reason. `match` is tested against the sentence
 * the scan writes; `why` is printed with it.
 */
export const ALLOWED = [];

// ---------------------------------------------------------------------------------------------
// Helpers installed in the page beside the others (window.__setup, __walkKit, __walkUi).
// ---------------------------------------------------------------------------------------------
const m7Kit = async () => {
  if (window.__m7) return window.__m7;
  const t = await window.__setup();
  const k = await window.__walkKit();
  const u = await window.__walkUi();
  const g = window.__guide;
  const m = {};
  const steps = k.guide.steps;
  // From the guide file: the first step that holds for a warning, the first with a cable, the first with two or more tick boxes.
  m.warningStep = steps.findIndex((step) => (step.before || []).some((key) => k.guide.callouts[key] && k.guide.callouts[key].level === 'warning')) + 1;
  m.cableStep = steps.findIndex((step) => step.items.some((item) => item.cable)) + 1;
  m.boxStep = steps.findIndex((step) => (step.checks || []).length >= 2) + 1;
  m.count = steps.length;
  m.print = () => (window.__guide && window.__guide.print ? window.__guide.print.state() : null);
  m.isPrint = () => document.documentElement.dataset.mode === 'print';
  // The home bar as the page is told of it: what env(safe-area-inset-bottom) gives.
  m.inset = () => {
    let probe = document.getElementById('m7-inset-probe');
    if (!probe) {
      probe = document.createElement('div');
      probe.id = 'm7-inset-probe';
      probe.setAttribute('aria-hidden', 'true');
      probe.style.cssText = 'position:fixed;left:0;bottom:0;width:1px;height:env(safe-area-inset-bottom,0px);visibility:hidden;pointer-events:none';
      document.body.append(probe);
    }
    return probe.getBoundingClientRect().height;
  };
  m.open = () => document.querySelector('dialog[open]');
  m.closeDialogs = async () => {
    for (let i = 0; i < 3 && m.open(); i++) {
      const close = m.open().querySelector('.dialog-head button');
      if (close) close.click();
      else m.open().close();
      await t.sleep(250);
    }
  };
  m.rest = async () => {
    await g.walk.settled();
    await t.settle(6000, 400);
  };
  // The parts sheet of a narrow window: pulled up (true) or down to its handle (false). Nothing to do on a wide one.
  m.sheet = async (open) => {
    const toggle = document.getElementById('sheet-toggle');
    if (!toggle || !t.shown(toggle)) return false;
    if ((toggle.getAttribute('aria-expanded') === 'true') !== open) {
      toggle.click();
      await t.sleep(400);
    }
    return true;
  };
  // A control that may be in Menu on a phone: pressed where it is, or in Menu.
  m.press = async (id) => {
    let button = document.getElementById(id);
    if (!button || !t.shown(button)) {
      await m.closeDialogs();
      document.getElementById('more-open').click();
      await t.sleep(400);
      button = document.getElementById(id);
    }
    if (!button || !t.shown(button)) return false;
    button.click();
    await t.sleep(500);
    return true;
  };
  // Puts the page on one of the screens. Returns false when that screen does not exist at this size.
  m.go = async (screen) => {
    await m.closeDialogs();
    if (screen === 'look-closed' || screen === 'look-open' || screen === 'start') {
      if (g.walk.player().mode !== 'look') {
        g.walk.leave();
        await t.sleep(500);
      }
      g.select(null);
      await m.rest();
      const narrow = await m.sheet(screen === 'look-open');
      if (screen === 'look-open' && !narrow) return false; // a wide window has no sheet: the list is always there
      if (screen === 'start') {
        await m.sheet(false);
        document.getElementById('build-open').click();
        await t.sleep(600);
        return m.open()?.id === 'start-dialog';
      }
      await m.rest();
      return true;
    }
    if (screen === 'warning') {
      await g.walk.start(m.warningStep);
      await m.rest();
      return g.walk.player().n === m.warningStep;
    }
    if (screen === 'cable') {
      await g.walk.start(m.cableStep);
      g.walk.ack();
      await m.rest();
      return g.walk.player().n === m.cableStep;
    }
    if (screen === 'done') {
      await g.walk.start(m.count);
      g.walk.ack();
      await m.rest();
      await g.walk.next();
      await m.rest();
      return g.walk.player().n === m.count + 1;
    }
    // The dialogs, opened while building (on the step with a cable).
    if (g.walk.player().mode !== 'build') {
      await g.walk.start(m.cableStep);
      g.walk.ack();
      await m.rest();
    }
    const id = { steps: 'steps-open', kit: 'kit-open', find: 'find-open', more: 'more-open' }[screen];
    if (!id) throw new Error('no screen called ' + screen);
    if (screen === 'more') {
      document.getElementById('more-open').click();
      await t.sleep(500);
    } else await m.press(id);
    await t.sleep(300);
    return m.open()?.id === screen + '-dialog';
  };
  m.SCREENS = ['look-closed', 'look-open', 'start', 'warning', 'cable', 'done', 'steps', 'kit', 'find', 'more'];

  // The checks of a touch screen on what is on screen now.
  m.touchCheck = (label) => {
    const at = label + ' (' + innerWidth + ' x ' + innerHeight + ')';
    const inset = m.inset();
    if (m.isPrint()) {
      // The print page is a document that scrolls as a whole: what is scrolled out of the window is reached by
      // scrolling, so the controls judged are those in view now (the run looks at its top and at its end).
      const inView = (r) => r.bottom > 0 && r.top < innerHeight;
      const bad = u.controls().filter((control) => inView(u.target(control).getBoundingClientRect())).flatMap((control) => {
        const faults = u.faultsOf(control).filter((fault) => !fault.startsWith('outside the window'));
        return faults.length ? ['"' + u.nameOf(control) + '" ' + faults.join(', ')] : [];
      });
      t.need(bad.length === 0, at + ': ' + bad.length + ' control(s) under something or too small: ' + bad.join(' | '));
      t.need(document.documentElement.scrollWidth <= innerWidth, at + ': the page scrolls sideways');
    } else u.faults(label);
    t.need(matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0, at + ': the page is not told it is on a touch screen');
    // No panel, bar or dialog runs out of the window (the print page's bar scrolls away with the document).
    const boxes = [...document.querySelectorAll('dialog[open], .panel, .dock, .step-panel, .details, .stack, .view-pad' + (m.isPrint() ? '' : ', .print-bar'))].filter(t.shown);
    for (const box of boxes) {
      const r = box.getBoundingClientRect();
      t.need(u.inWindow(r), at + ': ' + (box.id || String(box.className).split(' ')[0]) + ' runs out of the window: ' + JSON.stringify(t.rect(box)));
    }
    // Nothing that can be pressed lies under the home bar. A control in a list or card that scrolls is judged by that
    // list or card (its last row is scrolled up into view); the print page is a document, which scrolls as a whole.
    const under = [];
    if (inset > 0) {
      const scrollers = new Set();
      for (const control of u.controls()) {
        const own = u.target(control);
        const scroller = u.scroller(control);
        if (scroller && (scroller === document.scrollingElement || scroller === document.body)) continue;
        if (scroller) {
          if (scrollers.has(scroller)) continue;
          scrollers.add(scroller);
          const s = scroller.getBoundingClientRect();
          if (s.bottom > innerHeight - inset + 0.5) under.push('the scrolling area ' + (scroller.id || String(scroller.className).split(' ')[0]) + ' (to ' + Math.round(s.bottom) + ')');
          continue;
        }
        const r = own.getBoundingClientRect();
        if (r.bottom > innerHeight - inset + 0.5 && r.top < innerHeight) under.push('"' + u.nameOf(control) + '" (to ' + Math.round(r.bottom) + ')');
      }
      t.need(under.length === 0, at + ': ' + under.length + ' control(s) under the home bar (the window ends at ' + innerHeight + ', the home bar takes the last ' + inset + ' px): ' + under.join(' | '));
    } else t.skip(at + ': the page was not told of a home bar (env(safe-area-inset-bottom) is 0), so nothing was checked against it');
    return { inset, controls: u.controls().length, coarse: matchMedia('(pointer: coarse)').matches, under: under.length, dialog: m.open()?.id ?? null };
  };

  // ---- Keys: where the keyboard is after every key, in every mode and on the print page ----
  // A press is judged when the NEXT key goes down (the page has had all the time it gets). The notes are kept in
  // sessionStorage, so the press that loads another page is not judged (the new page starts with nothing focused)
  // and the notes of the page before are still there.
  m.watchKeys = () => {
    if (window.__m7keys) return;
    const state = { last: null };
    window.__m7keys = state;
    const notes = () => JSON.parse(sessionStorage.getItem('m7:keyNotes') || '[]');
    const note = () => {
      if (state.last === null) return;
      const now = u.keyboardNow();
      const where = m.isPrint() ? 'print page' : g.walk.player().mode + (g.walk.player().mode === 'build' ? ' step ' + g.walk.player().n : '');
      sessionStorage.setItem('m7:keyNotes', JSON.stringify([...notes(), { after: state.last, where, dialog: m.open()?.id ?? null, on: now.on, fault: now.fault }]));
      state.last = null;
    };
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.repeat) return;
        note();
        state.last = event.key === ' ' ? 'Space' : (event.shiftKey && event.key === 'Tab' ? 'Shift+' : '') + event.key;
      },
      true,
    );
    window.addEventListener('pagehide', () => (state.last = null));
    state.note = note;
    state.notes = notes;
  };
  m.keysChecked = (label, least = 1) => {
    const state = window.__m7keys;
    if (!t.need(!!state, label + ': the key presses were not being noted')) return [];
    state.note();
    const list = state.notes();
    sessionStorage.setItem('m7:keyNotes', '[]');
    t.need(list.length >= least, label + ': ' + list.length + ' key press(es) were noted; at least ' + least + ' were made');
    const bad = list.filter((each) => each.fault !== null);
    t.need(bad.length === 0, label + ': after ' + bad.length + ' of ' + list.length + ' key presses the keyboard was nowhere to be seen: ' + bad.map((each) => 'after ' + each.after + ' (' + each.where + (each.dialog ? ', ' + each.dialog : '') + ') it was on ' + each.on + ', ' + each.fault).join(' | '));
    const kept = Number(sessionStorage.getItem('m7:keyCount') || '0') + list.length;
    sessionStorage.setItem('m7:keyCount', String(kept));
    return list.map((each) => each.after + '>' + each.on);
  };
  // The Tab presses (or Shift+Tab, when it lies behind) that take the keyboard from where it is to `target`, in the
  // order the browser follows: the page's own order (the scan checks there is no positive tabindex), inside the open dialog.
  m.tabbable = () => {
    const root = m.open() || document;
    return [...root.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex]')].filter((element) => {
      if (element.disabled || element.tabIndex < 0) return false;
      if (element.closest('[inert], [hidden]')) return false;
      const details = element.closest('details:not([open])');
      if (details && !(element.tagName === 'SUMMARY' && element.parentElement === details)) return false;
      const style = getComputedStyle(element);
      if (style.visibility === 'hidden' || element.getClientRects().length === 0) return false;
      if (element.type === 'radio' && !element.checked && document.querySelector('input[type=radio][name="' + element.name + '"]:checked')) return false;
      return true;
    });
  };
  m.tabsTo = (target) => {
    const element = typeof target === 'string' ? document.querySelector(target) : target;
    const list = m.tabbable();
    const to = list.indexOf(element);
    if (to < 0) throw new Error('the keyboard cannot reach ' + (typeof target === 'string' ? target : u.nameOf(target)) + ' by Tab');
    const active = document.activeElement;
    let from = list.indexOf(active);
    if (from < 0) {
      // On something that is not in the Tab order (a heading, the card): the next Tab goes to the first control after it.
      const after = list.findIndex((each) => active && active !== document.body && !!(active.compareDocumentPosition(each) & Node.DOCUMENT_POSITION_FOLLOWING) && !active.contains(each));
      from = after < 0 ? -1 : after - 1;
    }
    // Already past it (the keyboard stays on Next when the step changes, say): back by Shift+Tab. On it already: no key.
    const count = to - from;
    if (count < 0 && list.indexOf(active) < 0) throw new Error('the keyboard is past ' + (typeof target === 'string' ? target : u.nameOf(target)) + ' and on something out of the Tab order');
    return Array.from({ length: Math.abs(count) }, () => (count > 0 ? 'Tab' : 'Shift+Tab'));
  };

  // ---- The scan, with the deliberate findings set apart ----
  m.scan = (label, allowed) => {
    const report = window.__a11yScan();
    const at = label + ' (' + innerWidth + ' x ' + innerHeight + (m.isPrint() ? '' : ', ' + g.look()) + ')';
    const keep = (list) => {
      const left = [];
      for (const sentence of list) {
        const allow = allowed.find((each) => new RegExp(each.match).test(sentence));
        if (allow) m.allowedSeen.add(sentence.replace(/\(#?[\w.-]+, [\d.]+ px( bold)?\)/, '') + ' [' + allow.why + ']');
        else left.push(sentence);
      }
      return left;
    };
    for (const [what, list] of [['without an accessible name', report.names], ['id used twice', report.ids], ['img without alt', report.alts], ['heading level skipped', report.headings], ['dialog not labelled', report.dialogs], ['positive tabindex', report.tabindex], ['text under the contrast wanted', report.contrast]]) {
      const left = keep(list);
      t.need(left.length === 0, at + ': ' + left.length + ' ' + what + ': ' + left.slice(0, 12).join(' | '));
    }
    t.need(report.h1 === 1, at + ': the page exposes ' + report.h1 + ' h1 headings, not one');
    return report;
  };
  m.allowedSeen = new Set(JSON.parse(sessionStorage.getItem('m7:allowed') || '[]'));
  m.keepAllowed = () => sessionStorage.setItem('m7:allowed', JSON.stringify([...m.allowedSeen]));

  // ---- Pictures that are not blank: the right size, more than one colour ----
  m.colours = async (image) => {
    if (!image.complete) await new Promise((done) => image.addEventListener('load', done, { once: true }));
    const w = image.naturalWidth;
    const h = image.naturalHeight;
    if (!(w > 0 && h > 0)) return { w, h, colours: 0 };
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(w, 160);
    canvas.height = Math.min(h, 100);
    const paint = canvas.getContext('2d', { willReadFrequently: true });
    paint.drawImage(image, 0, 0, canvas.width, canvas.height);
    const data = paint.getImageData(0, 0, canvas.width, canvas.height).data;
    const seen = new Set();
    for (let i = 0; i < data.length && seen.size < 50; i += 4) seen.add((data[i] >> 3) + ',' + (data[i + 1] >> 3) + ',' + (data[i + 2] >> 3) + ',' + (data[i + 3] >> 5));
    return { w, h, colours: seen.size };
  };
  window.__m7 = m;
  return m;
};

/** `js` wraps a check for the page (see make-steps.mjs), `verdict` ends a run, `walkKit` and `walkUi` are the page helpers of the walk runs. */
export function m7Runs({ js, verdict, walkKit, walkUi, guide }) {
  const KIT = `window.__walkKit = window.__walkKit || (${walkKit.toString()}); window.__walkUi = window.__walkUi || (${walkUi.toString()}); window.__m7Kit = window.__m7Kit || (${m7Kit.toString()}); window.__a11yScan = window.__a11yScan || (${a11yScan.toString()});`;
  const jm = (fn, values) => KIT + ' ' + js(fn, values);
  const count = guide.steps.length;
  const GUIDE = 'standin-4u';

  // A fresh visit: the problems of earlier runs, the saved place, the warnings read and the page's own settings all forgotten.
  const fresh = {
    name: 'a fresh visit: no saved place, no warning read, nothing remembered from an earlier run',
    eval: js(async () => {
      const t = await window.__setup();
      sessionStorage.clear();
      for (const key of ['ag-progress:' + t.picks.guide, 'ag-reduce-motion', 'ag-single-keys', 'ag-sounds']) localStorage.removeItem(key);
      localStorage.setItem('ag-look', 'studio');
      history.replaceState(null, '', '?q=low#/g/' + t.picks.guide);
      return { address: location.search + location.hash };
    }),
  };
  // The address of the app or of the print page, with no step, and the warnings read forgotten (for the next window size).
  const address = (print) => ({
    name: print ? 'the address of the print page' : 'the address of the app, no step; the warnings read are forgotten',
    eval: js(async () => {
      const t = await window.__setup();
      sessionStorage.removeItem('ag-acks:' + t.picks.guide);
      localStorage.removeItem('ag-progress:' + t.picks.guide);
      history.replaceState(null, '', (window.__values.print ? '?print=1' : '?q=low') + '#/g/' + t.picks.guide);
      return { address: location.search + location.hash };
    }, { print }),
  });
  // The print page has loaded and drawn every picture.
  const printReady = js(async () => {
    const t = await window.__setup();
    const start = performance.now();
    let state = null;
    while (performance.now() - start < 60000) {
      state = window.__guide.print ? window.__guide.print.state() : null;
      if (state && state.state !== 'loading' && state.done) break;
      await t.sleep(200);
    }
    if (!state || !state.done) throw new Error('the print page did not finish drawing within 60 s: ' + JSON.stringify(state));
    return state;
  });
  // The same, watching the one live region from as early as the run can see the page: it must be
  // the same element all along (a region put in with its words already in it is not read out), and
  // say that drawing began and that it is done.
  const printReadyLive = js(async () => {
    const t = await window.__setup();
    const regions = () => [...document.querySelectorAll('[role=status], [aria-live]')];
    const first = regions()[0] || null;
    const firstState = window.__guide.print ? window.__guide.print.state().state : 'no hook';
    const said = [];
    if (first) new MutationObserver(() => said.push(first.textContent.trim())).observe(first, { childList: true, characterData: true, subtree: true });
    const start = performance.now();
    let state = null;
    while (performance.now() - start < 60000) {
      state = window.__guide.print ? window.__guide.print.state() : null;
      if (state && state.state !== 'loading' && state.done) break;
      await t.sleep(200);
    }
    if (!state || !state.done) throw new Error('the print page did not finish drawing within 60 s: ' + JSON.stringify(state));
    const now = regions();
    t.need(now.length === 1, 'the print page has ' + now.length + ' live regions, not one');
    t.need(!!first && now[0] === first, 'the live region of the print page was replaced while it loaded (first seen while ' + firstState + '): its words are not read out');
    t.need(!!now[0] && !now[0].closest('main, .print-bar'), 'the live region is inside a view that is swapped, so it is replaced when the view changes');
    // Only when the run saw the page before drawing began can it hear "Drawing the pictures.".
    if (firstState === 'loading') t.need(said.some((words) => words.startsWith('Drawing the pictures')), 'the live region never said that drawing began: ' + JSON.stringify(said));
    t.need(/pictures are (drawn|done)/.test(now[0] ? now[0].textContent : ''), 'the live region does not say the pictures are done: "' + (now[0] ? now[0].textContent : '') + '"');
    return { state, firstState, said };
  });
  // The tables' boxes take the keyboard only where they really scroll.
  const scrollStops = js(async () => {
    const t = await window.__setup();
    const boxes = [...document.querySelectorAll('.print-scroll')];
    const wrong = boxes.filter((box) => (box.scrollWidth > box.clientWidth + 1) !== (box.getAttribute('tabindex') === '0'));
    t.need(wrong.length === 0, innerWidth + ' px: ' + wrong.length + ' table box(es) take the keyboard where nothing scrolls, or do not where it does: ' + wrong.map((box) => box.getAttribute('aria-labelledby') + ' scrolls ' + (box.scrollWidth > box.clientWidth + 1) + ', tabindex ' + box.getAttribute('tabindex')).join('; '));
    return boxes.map((box) => ({ box: box.getAttribute('aria-labelledby'), scrolls: box.scrollWidth > box.clientWidth + 1, stop: box.getAttribute('tabindex') === '0' }));
  });

  // =============================================================================================
  // m7-touch
  // =============================================================================================
  const SIZES = [
    { size: [390, 844], inset: 34, name: '390x844' },
    { size: [320, 568], inset: 34, name: '320x568' },
    { size: [844, 390], inset: 21, name: '844x390' },
    { size: [768, 1024], inset: 20, name: '768x1024' },
  ];
  const touchAt = ({ size, inset, name }) => [
    { ...address(false), touch: true, safeArea: { bottom: inset }, size },
    {
      name: name + ', touch: a cold load in "Look around"',
      reload: true,
      eval: jm(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const m = await window.__m7Kit();
        await g.walk.ready;
        const start = performance.now();
        while (g.autoplay() !== 'finished' && g.autoplay() !== 'off' && g.autoplay() !== 'none' && performance.now() - start < 11000) await t.sleep(250);
        await m.rest();
        return { autoplay: g.autoplay(), inset: m.inset(), coarse: matchMedia('(pointer: coarse)').matches, touchPoints: navigator.maxTouchPoints };
      }),
      wait: 100,
    },
    ...['look-closed', 'look-open', 'start', 'warning', 'cable', 'done', 'steps', 'kit', 'find', 'more'].map((screen) => ({
      name: name + ', touch: ' + screen,
      eval: jm(
        async () => {
          const t = await window.__setup();
          const m = await window.__m7Kit();
          const { screen, name } = window.__values;
          const there = await m.go(screen);
          if (!there) {
            if (screen === 'look-open') return 'no sheet at this size: the parts list is always on show';
            t.need(false, name + ': the screen "' + screen + '" could not be reached');
            return null;
          }
          // The finished-build card under the picture: its long summary gets room enough to read, not a few lines.
          if (screen === 'done' && document.documentElement.dataset.steps === 'stacked') {
            const card = document.getElementById('step-card');
            const seen = card ? Math.round(card.clientHeight) : 0;
            t.need(seen >= innerHeight * 0.3, name + ': the finished-build card shows ' + seen + ' px of its summary in a window ' + innerHeight + ' px tall (under 30%)');
          }
          return m.touchCheck(screen);
        },
        { screen, name },
      ),
      wait: 300,
      shot: `touch-${name}-${screen}`,
    })),
    address(true),
    {
      name: name + ', touch: the print page',
      reload: true,
      eval: printReady,
    },
    {
      name: name + ', touch: the print page, its top and its end',
      eval: jm(async () => {
        const t = await window.__setup();
        const m = await window.__m7Kit();
        window.scrollTo(0, 0);
        await t.sleep(200);
        const top = m.touchCheck('the print page, top');
        // Every control of the document, wherever it is: the document scrolls, so each is judged where it lies.
        window.scrollTo(0, document.documentElement.scrollHeight);
        await t.sleep(200);
        const end = m.touchCheck('the print page, end');
        window.scrollTo(0, 0);
        return { top, end, height: document.documentElement.scrollHeight };
      }),
      wait: 200,
      shot: `touch-${name}-print`,
    },
    { name: name + ', touch: the print page, its table boxes take the keyboard only where they scroll', eval: scrollStops },
  ];
  const touch = [fresh, ...SIZES.flatMap(touchAt), { ...address(false), touch: false, safeArea: {} }, { name: 'verdict', eval: js(verdict) }];

  // =============================================================================================
  // m7-keys
  // =============================================================================================
  // A step of the walk: the keys are worked out in the page as it is then, and pressed for real.
  const keys = (name, fn, values, extra = {}) => ({ name, eval: jm(async () => (await window.__m7Kit(), true)), keys: jm(fn, values), wait: 700, ...extra });
  const check = (name, fn, values, extra = {}) => ({ name, eval: jm(fn, values), wait: 200, ...extra });
  const facts = guide.steps.map((step, index) => ({
    n: index + 1,
    gates: (step.before ?? []).filter((key) => guide.callouts[key]?.level === 'warning'),
    checks: (step.checks ?? []).length,
  }));
  // Which steps hold when walked forwards from step 1 (a warning confirmed once does not hold a later step).
  const read = new Set();
  for (const step of facts) {
    step.held = step.gates.some((key) => !read.has(key));
    step.toConfirm = step.gates.filter((key) => !read.has(key)).length;
    step.gates.forEach((key) => read.add(key));
  }
  const boxStep = facts.find((step) => step.checks >= 2)?.n ?? facts.find((step) => step.checks >= 1)?.n ?? 0;
  const walkStep = (step) => [
    // Each warning not yet confirmed: Tab to its button ("I have read this"), Enter.
    ...Array.from({ length: step.toConfirm }, (_, i) =>
      keys(
        `step ${step.n}: Tab to the button of warning ${i + 1} and Enter`,
        async () => {
          const m = await window.__m7Kit();
          const button = [...document.querySelectorAll('#step-card button[id^="step-ack-"]')].find((each) => each.getAttribute('aria-disabled') !== 'true' && !each.disabled && each.offsetParent);
          if (!button) throw new Error('step ' + window.__values.n + ' has no warning left to confirm');
          return [...m.tabsTo(button), 'Enter'];
        },
        { n: step.n },
      ),
    ),
    // One box ticked (only on the step chosen for it): Tab to its first box, Space. The others stay empty.
    ...(step.n === boxStep
      ? [
          keys(`step ${step.n}: Tab to its first tick box and Space; the others stay empty`, async () => {
            const m = await window.__m7Kit();
            const box = document.querySelector('#step-card .check-row input[type=checkbox]');
            if (!box) throw new Error('the step has no tick box');
            return [...m.tabsTo(box), 'Space'];
          }),
          check(`step ${step.n}: one box is ticked, by Space`, async () => {
            const t = await window.__setup();
            const boxes = [...document.querySelectorAll('#step-card .check-row input[type=checkbox]')];
            t.need(boxes.length >= 1 && boxes[0].checked && boxes.slice(1).every((box) => !box.checked), 'step ' + window.__values.n + ': Space did not tick the first box alone: ' + boxes.map((box) => box.checked).join(','));
            t.need(document.activeElement === boxes[0], 'step ' + window.__values.n + ': the keyboard left the tick box');
            return boxes.map((box) => box.checked);
          }, { n: step.n }),
        ]
      : []),
    keys(`step ${step.n}: Tab to Next and Enter`, async () => {
      const m = await window.__m7Kit();
      return [...m.tabsTo('#step-next'), 'Enter'];
    }, null, { wait: 900 }),
    check(`step ${step.n}: Next took the player to step ${step.n + 1}`, async () => {
      const g = window.__guide;
      const t = await window.__setup();
      const m = await window.__m7Kit();
      const n = window.__values.n;
      const now = g.walk.player();
      t.need(now.mode === 'build' && now.n === n + 1, 'Next on step ' + n + ' took the player to ' + now.mode + ' ' + now.n);
      return { n: now.n, focus: m.keysChecked('step ' + n + ' by keys').slice(-3) };
    }, { n: step.n }),
  ];
  const keysRun = [
    fresh,
    check('cold load: the keys of the whole run are noted from now on', async () => {
      const g = window.__guide;
      const m = await window.__m7Kit();
      await g.walk.ready;
      m.watchKeys();
      return { steps: m.count, warningStep: m.warningStep, boxStep: m.boxStep };
    }, null, { reload: true, wait: 1500 }),
    check('Look around with the keyboard on nothing (the page itself), as on a fresh visit', async () => {
      const t = await window.__setup();
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
      t.need(document.activeElement === document.body, 'the keyboard could not be put on nothing');
      return document.activeElement.tagName;
    }),
    { name: 'Look around: K opens the kit with the keyboard on nothing', key: ['k'], wait: 2500 },
    check('the kit is open from K; the keyboard is in it', async () => {
      const t = await window.__setup();
      const m = await window.__m7Kit();
      const u = await window.__walkUi();
      t.need(m.open()?.id === 'kit-dialog', 'K in Look around did not open the kit');
      u.keyboard('the kit from K');
      return u.focusName();
    }),
    { name: 'the kit from K: Escape closes it', key: ['Escape'], wait: 600 },
    check('Escape closed the kit with the keyboard on "Build it step by step", not on the page itself', async () => {
      const t = await window.__setup();
      const m = await window.__m7Kit();
      const u = await window.__walkUi();
      t.need(!m.open(), 'a dialog is still open: ' + m.open()?.id);
      t.need(document.activeElement && document.activeElement.id === 'build-open', 'closing the kit opened by K left the keyboard on ' + u.focusName());
      return u.focusName();
    }),
    keys('Look around: Tab to "Build it step by step" and Enter', async () => {
      const m = await window.__m7Kit();
      return [...m.tabsTo('#build-open'), 'Enter'];
    }),
    check('the start card is open with the keyboard on "Start at step 1"', async () => {
      const t = await window.__setup();
      const m = await window.__m7Kit();
      const u = await window.__walkUi();
      t.need(m.open()?.id === 'start-dialog', 'Enter on "Build it step by step" did not open the start card');
      t.need(u.focusName() === 'start-first', 'the start card opened with the keyboard on ' + u.focusName());
      return u.focusName();
    }, null, { shot: 'k01-start-card' }),
    keys('the start card: Shift+Tab back to "Kit: what is in the box" and Enter', async () => {
      const m = await window.__m7Kit();
      const list = m.tabbable();
      const from = list.indexOf(document.activeElement);
      const to = list.indexOf(document.getElementById('start-kit'));
      if (from < 0 || to < 0 || to >= from) throw new Error('the Kit button is not before the keyboard in the start card');
      return [...Array.from({ length: from - to }, () => 'Shift+Tab'), 'Enter'];
    }),
    check('the kit is open from the start card; the keyboard is in it', async () => {
      const t = await window.__setup();
      const m = await window.__m7Kit();
      const u = await window.__walkUi();
      t.need(m.open()?.id === 'kit-dialog', 'Enter on the Kit button did not open the kit');
      u.keyboard('the kit from the start card');
      return u.focusName();
    }, null, { wait: 2500, shot: 'k02-kit-from-start' }),
    { name: 'the kit: Arrow Down twice, then Escape closes it', key: ['ArrowDown', 'ArrowDown', 'Escape'], wait: 600 },
    check('Escape went back to the start card with the keyboard on its Kit button', async () => {
      const t = await window.__setup();
      const m = await window.__m7Kit();
      const u = await window.__walkUi();
      t.need(m.open()?.id === 'start-dialog' && u.focusName() === 'start-kit', 'closing the kit left ' + (m.open()?.id ?? 'no dialog') + ' open with the keyboard on ' + u.focusName());
      return u.focusName();
    }),
    keys('the start card: Tab to "Start at step 1" and Enter', async () => {
      const m = await window.__m7Kit();
      return [...m.tabsTo('#start-first'), 'Enter'];
    }, null, { wait: 1200 }),
    check('step 1 is on screen; the keys so far left the keyboard in view', async () => {
      const g = window.__guide;
      const t = await window.__setup();
      const m = await window.__m7Kit();
      t.need(g.walk.player().mode === 'build' && g.walk.player().n === 1, 'the player is not at step 1: ' + JSON.stringify(g.walk.player()));
      return m.keysChecked('the way in');
    }, null, { shot: 'k03-step-1' }),
    ...facts.flatMap(walkStep),
    check('the finished-build card: the keyboard is on its heading, or still on Next (a change of step made with Next leaves it there, as on every step); "Boxes not ticked" names the step with the box ticked', async () => {
      const t = await window.__setup();
      const u = await window.__walkUi();
      const m = await window.__m7Kit();
      t.need(u.focusName() === 'step-title' || u.focusName() === 'step-next', 'on the finished-build card the keyboard is on ' + u.focusName() + ', neither on its heading nor kept on Next');
      u.keyboard('the finished-build card, reached by Next');
      const go = document.getElementById('done-go-' + m.boxStep);
      t.need(!!go && t.shown(go), 'the finished-build card has no "Go to step ' + m.boxStep + '" (a box of that step was left empty)');
      return { heading: u.text('#step-title'), open: [...document.querySelectorAll('[id^="done-go-"]')].map((each) => each.id) };
    }, null, { shot: 'k04-done' }),
    keys('the finished-build card: Tab to "Go to step N" and Enter', async () => {
      const m = await window.__m7Kit();
      return [...m.tabsTo('#done-go-' + m.boxStep), 'Enter'];
    }, null, { wait: 1000 }),
    check('"Go to step N" went to that step with the keyboard on the step', async () => {
      const g = window.__guide;
      const t = await window.__setup();
      const u = await window.__walkUi();
      const m = await window.__m7Kit();
      t.need(g.walk.player().n === m.boxStep, '"Go to step ' + m.boxStep + '" went to step ' + g.walk.player().n);
      u.onStep('after "Go to step ' + m.boxStep + '"');
      return { n: g.walk.player().n, focus: u.focusName(), keys: m.keysChecked('the finished-build card') };
    }, null, { shot: 'k05-go-to-step' }),
    keys('the N key back to the finished-build card, one step at a time', async () => {
      const g = window.__guide;
      const m = await window.__m7Kit();
      return Array.from({ length: m.count + 1 - g.walk.player().n }, () => 'n');
    }, null, { gap: 700, wait: 1200 }),
    check('the N key reached the finished-build card', async () => {
      const g = window.__guide;
      const t = await window.__setup();
      const m = await window.__m7Kit();
      t.need(g.walk.player().n === m.count + 1, 'the N key stopped at step ' + g.walk.player().n);
      return m.keysChecked('the N key to the end');
    }),
    keys('the finished-build card: Tab to "Print the steps" and Enter (the print page opens in the same tab)', async () => {
      const m = await window.__m7Kit();
      return [...m.tabsTo('#done-print'), 'Enter'];
    }, null, { wait: 4000 }),
    check('the print page is open; it says what it is drawing', async () => {
      const t = await window.__setup();
      const start = performance.now();
      while (!(window.__guide && window.__guide.print && window.__guide.print.state().done) && performance.now() - start < 60000) await t.sleep(200);
      const m = await window.__m7Kit();
      m.watchKeys();
      t.need(m.isPrint() && location.search.includes('print=1'), 'the print link did not open the print page: ' + location.href);
      t.need(!!window.__guide.print && window.__guide.print.state().done, 'the print page did not finish: ' + JSON.stringify(m.print()));
      // Print is pressed by key below: the browser's own print window is not wanted in a run, so the call is counted instead.
      window.__printed = 0;
      window.print = () => {
        window.__printed++;
      };
      return m.print();
    }, null, { shot: 'k06-print-page' }),
    keys('the print page: Tab to "Print" and Enter; Tab to "Pictures" and Space (off), Space (on); Tab to "Each step on a new page" and Space', async () => {
      const m = await window.__m7Kit();
      const toPrint = m.tabsTo('#print-now');
      // (The order of the bar: Print, then the two tick boxes; worked out here, not assumed.)
      const list = m.tabbable();
      const at = (id) => list.indexOf(document.getElementById(id));
      const steps = (a, b) => Array.from({ length: at(b) - at(a) }, () => 'Tab');
      if (!(at('print-now') < at('print-pictures') && at('print-pictures') < at('print-pages'))) throw new Error('the bar is not Print, Pictures, Each step on a new page, in that order');
      return [...toPrint, 'Enter', ...steps('print-now', 'print-pictures'), 'Space', 'Space', ...steps('print-pictures', 'print-pages'), 'Space'];
    }, null, { gap: 300, wait: 800 }),
    check('the print page: Print was called once, Pictures is on again, each step on a new page is on', async () => {
      const t = await window.__setup();
      const m = await window.__m7Kit();
      t.need(window.__printed === 1, 'Enter on Print called the print ' + window.__printed + ' time(s)');
      t.need(document.getElementById('print-pictures').checked && document.getElementById('print-pages').checked, 'the tick boxes are ' + document.getElementById('print-pictures').checked + ', ' + document.getElementById('print-pages').checked);
      t.need(document.activeElement && document.activeElement.id === 'print-pages', 'the keyboard is on ' + (document.activeElement && document.activeElement.id));
      return { printed: window.__printed, keys: m.keysChecked('the print page') };
    }, null, { shot: 'k07-print-controls' }),
    keys('the print page: Shift+Tab or Tab to "Back to the guide" and Enter', async () => {
      const m = await window.__m7Kit();
      const list = m.tabbable();
      const from = list.indexOf(document.activeElement);
      const to = list.indexOf(document.getElementById('print-back'));
      if (to < 0) throw new Error('"Back to the guide" cannot be reached by Tab');
      return [...Array.from({ length: Math.abs(from - to) }, () => (to < from ? 'Shift+Tab' : 'Tab')), 'Enter'];
    }, null, { gap: 200, wait: 4000 }),
    check('back in the app: the address has no print=1; the keys of the whole run left the keyboard in view', async () => {
      const g = window.__guide;
      const t = await window.__setup();
      await g.ready;
      await g.walk.ready;
      const m = await window.__m7Kit();
      t.need(!location.search.includes('print=1') && !m.isPrint() && !!document.getElementById('stage'), 'Back to the guide did not go back to the app: ' + location.href);
      t.need(Number(sessionStorage.getItem('m7:keyCount') || 0) >= 40, 'only ' + sessionStorage.getItem('m7:keyCount') + ' key presses were judged in the whole run');
      return { address: location.search + location.hash, judged: Number(sessionStorage.getItem('m7:keyCount')) };
    }, null, { shot: 'k08-back-in-app' }),
    { name: 'verdict', eval: js(verdict) },
  ];

  // =============================================================================================
  // m7-scan
  // =============================================================================================
  const LOOKS = ['studio', 'blueprint', 'night'];
  const scanAt = (size, name) => [
    { ...address(false), size },
    {
      name: name + ': a cold load',
      reload: true,
      eval: jm(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const m = await window.__m7Kit();
        await g.walk.ready;
        const start = performance.now();
        while (g.autoplay() !== 'finished' && g.autoplay() !== 'off' && g.autoplay() !== 'none' && performance.now() - start < 11000) await t.sleep(250);
        await m.rest();
        return g.autoplay();
      }),
    },
    ...LOOKS.flatMap((look) =>
      ['look-closed', 'look-open', 'start', 'warning', 'cable', 'done', 'steps', 'kit', 'find', 'more'].map((screen) => ({
        name: name + ', ' + look + ': the scan on ' + screen,
        eval: jm(
          async () => {
            const g = window.__guide;
            const t = await window.__setup();
            const m = await window.__m7Kit();
            const { look, screen, allowed } = window.__values;
            if (g.look() !== look) {
              await m.closeDialogs();
              g.setLook(look);
              await m.rest();
            }
            if (screen === 'warning') sessionStorage.removeItem('ag-acks:' + t.picks.guide);
            const there = await m.go(screen);
            if (!there) return screen === 'look-open' ? 'no sheet at this size' : (t.need(false, 'the screen "' + screen + '" could not be reached'), null);
            await t.sleep(200);
            const report = m.scan(screen, allowed);
            m.keepAllowed();
            return { counts: report.counts, h1: report.h1, over3d: report.over3d, inactive: report.inactive, unjudged: report.unjudged };
          },
          { look, screen, allowed: ALLOWED },
        ),
        wait: 100,
        ...(look === 'studio' || screen === 'warning' || screen === 'done' || screen === 'kit' ? { shot: `scan-${name}-${look}-${screen}` } : {}),
      })),
    ),
    address(true),
    { name: name + ': the print page', reload: true, eval: printReady },
    {
      name: name + ': the scan on the print page',
      eval: jm(async () => {
        const m = await window.__m7Kit();
        const report = m.scan('the print page', window.__values.allowed);
        m.keepAllowed();
        return { counts: report.counts, h1: report.h1, over3d: report.over3d, inactive: report.inactive, unjudged: report.unjudged };
      }, { allowed: ALLOWED }),
      shot: `scan-${name}-print`,
    },
  ];
  // The scan itself is tried first on a made-up panel with one fault of each kind, so a scan that finds
  // nothing on the page is known to be a scan that would have found them.
  const selfTest = {
    name: 'the scan finds a fault of each kind on a made-up panel, and nothing once it is gone',
    eval: jm(async () => {
      const t = await window.__setup();
      await window.__m7Kit();
      const before = window.__a11yScan();
      const panel = document.createElement('div');
      panel.id = 'm7-scan-test';
      panel.style.cssText = 'position:fixed;left:20px;top:20px;width:300px;padding:8px;background:#ffffff;z-index:99';
      panel.innerHTML = '<button type="button"></button><p style="color:#bbbbbb;font-size:14px">Faint words</p><p style="color:#767676;font-size:14px">Just enough</p><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="4" height="4"><span id="m7-scan-test"></span><h4>Too deep</h4><a href="#x" tabindex="3">Jump</a>';
      // A line with no opaque background of its own, straight over the 3D view.
      const line = document.createElement('p');
      line.textContent = 'On the picture';
      line.style.cssText = 'position:fixed;left:400px;top:30px;margin:0;color:#222;background:transparent;z-index:99';
      document.body.append(panel, line);
      const found = window.__a11yScan();
      panel.remove();
      line.remove();
      const after = window.__a11yScan();
      const has = (list, words) => list.some((sentence) => sentence.includes(words));
      const caught = {
        name: has(found.names, 'button') && found.names.length === before.names.length + 1,
        contrast: has(found.contrast, 'Faint words') && !has(found.contrast, 'Just enough'),
        alt: found.alts.length === before.alts.length + 1,
        id: has(found.ids, '#m7-scan-test'),
        heading: has(found.headings, 'Too deep'),
        tabindex: has(found.tabindex, 'tabindex="3"'),
        over3d: has(found.over3d, 'On the picture'),
      };
      t.need(Object.values(caught).every(Boolean), 'the scan missed a fault it was shown: ' + JSON.stringify(caught));
      t.need(JSON.stringify(after.names) === JSON.stringify(before.names) && after.ids.length === before.ids.length, 'the made-up panel left something behind');
      return caught;
    }),
  };
  const scan = [
    fresh,
    { ...address(false), size: [960, 540] },
    { ...selfTest, reload: true },
    ...scanAt([960, 540], '960x540'),
    ...scanAt([390, 844], '390x844'),
    {
      name: 'the findings set apart as deliberate',
      eval: js(async () => JSON.parse(sessionStorage.getItem('m7:allowed') || '[]')),
    },
    { name: 'verdict', eval: js(verdict) },
  ];

  // =============================================================================================
  // m7-print
  // =============================================================================================
  const print = [
    fresh,
    { ...address(true) },
    {
      name: 'the print page: it loads and draws every picture; the one live region stays and says that drawing began and that it is done',
      reload: true,
      eval: printReadyLive,
      shot: 'p01-print-top',
    },
    { name: 'the print page at 960 px: the table boxes take the keyboard only where they scroll', eval: scrollStops },
    check('the hook: ready, every step, every picture drawn and none failed; every picture on the page is not blank; every step is there in order', async () => {
      const t = await window.__setup();
      const k = await window.__walkKit();
      const m = await window.__m7Kit();
      const state = m.print();
      t.need(state.state === 'ready' && state.steps === k.count && state.pictures === true && state.done, 'the print page is not ready with every step: ' + JSON.stringify(state));
      t.need(state.wanted > k.count && state.drawn === state.wanted && state.failed === 0, 'not every picture was drawn: ' + JSON.stringify(state));
      // The pictures on the page: every step's (one per step) and the kit rows'.
      const stepImages = [...document.querySelectorAll('.print-step img')];
      const all = [...document.querySelectorAll('img')];
      const blank = [];
      const sizes = new Set();
      for (const image of all) {
        const seen = await m.colours(image);
        sizes.add(seen.w + 'x' + seen.h);
        if (!(seen.w > 0 && seen.h > 0) || seen.colours < 2) blank.push((image.closest('[id]')?.id || 'a picture') + ' ' + seen.w + 'x' + seen.h + ', ' + seen.colours + ' colour(s)');
      }
      t.need(all.length === state.drawn, 'the page shows ' + all.length + ' pictures; the hook says ' + state.drawn + ' were drawn');
      t.need(blank.length === 0, blank.length + ' picture(s) blank: ' + blank.join(' | '));
      t.need(all.every((image) => image.hasAttribute('alt')), 'a picture has no alt attribute');
      // Every step, in order, with "Step N of M" and its title.
      const heads = [...document.querySelectorAll('h3')].map((h) => h.textContent.replace(/\s+/g, ' ').trim());
      const missing = k.guide.steps.map((step, i) => ({ i, step })).filter(({ i, step }) => !heads.some((head) => head.includes('Step ' + (i + 1) + ' of ' + k.count) && head.includes(step.title))).map(({ i }) => i + 1);
      t.need(missing.length === 0, 'the print page has no heading "Step N of ' + k.count + '" with the title for step(s) ' + missing.join(', '));
      const order = k.guide.steps.map((step, i) => heads.findIndex((head) => head.includes('Step ' + (i + 1) + ' of ')));
      t.need(order.every((at, i) => i === 0 || at > order[i - 1]), 'the steps are not in order on the print page');
      t.need(document.querySelectorAll('h1').length === 1, 'the print page has ' + document.querySelectorAll('h1').length + ' h1 headings');
      // Each step's own picture is beside its heading (one per step).
      const perStep = k.guide.steps.map((step, i) => {
        const holder = document.querySelector('.print-step[data-step="' + (i + 1) + '"]');
        return holder ? holder.querySelectorAll('img').length : 0;
      });
      t.need(stepImages.length === k.count, stepImages.length + ' step pictures for ' + k.count + ' steps');
      t.need(perStep.every((n) => n >= 1), 'step(s) ' + perStep.map((n, i) => (n ? 0 : i + 1)).filter(Boolean).join(', ') + ' have no picture beside their heading');
      t.need(document.documentElement.scrollWidth <= innerWidth, 'the print page scrolls sideways');
      return { state, pictures: all.length, stepPictures: stepImages.length, sizes: [...sizes], perStep };
    }),
    check('on screen: a step part of the way down', async () => {
      const head = [...document.querySelectorAll('h3')].find((h) => h.textContent.includes('Step 4 of ')) || document.querySelectorAll('h3')[3];
      head.scrollIntoView({ block: 'start' });
      return Math.round(window.scrollY);
    }, null, { shot: 'p02-print-step-4' }),
    check('on screen: the kit table', async () => {
      const head = [...document.querySelectorAll('h2')].find((h) => h.textContent.startsWith('Kit'));
      head.scrollIntoView({ block: 'start' });
      return Math.round(window.scrollY);
    }, null, { shot: 'p03-print-kit' }),
    {
      name: 'as it prints: the bar is not printed, white paper, pictures no wider than the page',
      media: { type: 'print' },
      eval: jm(async () => {
        const t = await window.__setup();
        window.scrollTo(0, 0);
        await t.sleep(300);
        const bar = document.querySelector('.print-bar') || document.getElementById('print-now')?.closest('header, div, nav');
        t.need(!bar || getComputedStyle(bar).display === 'none' || !t.shown(bar), 'the bar is printed');
        const paper = getComputedStyle(document.body).backgroundColor;
        t.need(/rgba?\(255, 255, 255|rgba\(0, 0, 0, 0\)/.test(paper), 'the paper is ' + paper);
        const wide = [...document.querySelectorAll('img')].filter((image) => image.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5);
        t.need(wide.length === 0, wide.length + ' picture(s) run out of the page');
        const holder = document.querySelector('.print-step');
        t.need(!!holder && getComputedStyle(holder).breakInside === 'avoid', 'a step may be broken across two pages: break-inside is ' + (holder && getComputedStyle(holder).breakInside));
        return { paper, bar: bar ? getComputedStyle(bar).display : 'none' };
      }),
      wait: 300,
      shot: 'p04-paper-top',
    },
    check('as it prints, each step on a new page: a new page starts at each section (its heading above its first step) and at every other step', async () => {
      const t = await window.__setup();
      const box = document.getElementById('print-pages');
      if (!box.checked) box.click();
      await t.sleep(200);
      const before = (element) => getComputedStyle(element).breakBefore;
      const groups = [...document.querySelectorAll('.print-group')];
      const wrong = [];
      for (const group of groups) {
        if (before(group) !== 'page') wrong.push('section "' + group.querySelector('h2').textContent + '" does not start a page');
        group.querySelectorAll('.print-step').forEach((step, i) => {
          if (i === 0 && before(step) === 'page') wrong.push('step ' + step.dataset.step + ' breaks away from its section heading');
          if (i > 0 && before(step) !== 'page') wrong.push('step ' + step.dataset.step + ' does not start a page');
        });
      }
      box.click();
      await t.sleep(200);
      t.need(!box.checked, '"Each step on a new page" could not be unticked again');
      t.need(wrong.length === 0, wrong.join('; '));
      return { sections: groups.length, wrong };
    }),
    check('as it prints: step 8', async () => {
      const head = [...document.querySelectorAll('h3')].find((h) => h.textContent.includes('Step 8 of ')) || document.querySelectorAll('h3')[7];
      head.scrollIntoView({ block: 'start' });
      return Math.round(window.scrollY);
    }, null, { shot: 'p05-paper-step-8' }),
    check('as it prints: the torque values at the end', async () => {
      window.scrollTo(0, document.documentElement.scrollHeight);
      return Math.round(window.scrollY);
    }, null, { shot: 'p06-paper-end' }),
    // A browser that cannot draw 3D: the whole document in words, "Pictures" not usable and saying why.
    { name: 'a browser with no 3D: the print page loads again', media: {}, webgl: false, reload: 'nowait', wait: 3000 },
    check('a browser with no 3D: every step is there in words, no picture; "Pictures" says why it cannot be ticked', async () => {
      const t = await window.__setup();
      const start = performance.now();
      while (!(window.__guide && window.__guide.print && window.__guide.print.state().done) && performance.now() - start < 30000) await t.sleep(200);
      const state = window.__guide.print ? window.__guide.print.state() : null;
      const count = window.__values.count;
      t.need(!!state && state.state === 'ready' && state.steps === count && state.wanted === 0 && state.done, 'with no 3D the print page is not ready with every step: ' + JSON.stringify(state));
      t.need(!document.createElement('canvas').getContext('webgl2'), 'the run did not take 3D away');
      t.need(document.querySelectorAll('.print-step').length === count, document.querySelectorAll('.print-step').length + ' steps on the page for ' + count);
      t.need(document.querySelectorAll('img').length === 0, 'with no 3D the page shows ' + document.querySelectorAll('img').length + ' pictures');
      const box = document.getElementById('print-pictures');
      t.need(!!box && box.getAttribute('aria-disabled') === 'true' && !box.checked && !box.disabled, '"Pictures" is not shown as not usable (still focusable): ' + (box ? box.outerHTML : 'missing'));
      if (box) box.click();
      t.need(!!box && !box.checked, 'with no 3D, "Pictures" could be ticked');
      const line = document.getElementById('print-progress')?.textContent ?? '';
      t.need(line.includes('cannot draw 3D'), 'the line beside Print does not say why there are no pictures: "' + line + '"');
      return { state, line };
    }, { count }, { shot: 'p07-no-3d' }),
    { name: '3D back: the print page loads again', webgl: true, reload: true, eval: printReady },
    { name: 'verdict', media: {}, eval: js(verdict) },
  ];

  return { 'm7-touch': touch, 'm7-keys': keysRun, 'm7-scan': scan, 'm7-print': print };
}
