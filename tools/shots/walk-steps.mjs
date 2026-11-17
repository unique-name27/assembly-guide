// The step lists for the checks of the step-by-step player (tools/shots/make-steps.mjs writes them
// out; tools/shots/run.mjs runs them):
//
//   walk-ui     960 x 540: the way in, a warning before anything moves, the whole guide walked by
//               real key presses alone (once with Enter on Next, once with the N key), the lists,
//               "Show where it goes" in two actions, and nothing drawn at rest on any step.
//               After EVERY key press of both walks the keyboard is on something that is in the
//               page and in view (never on the page itself): a recorder in the page notes where
//               the keyboard is when the next key goes down, and each step reads its notes.
//               "Skip this step" is pressed by keys, and a step is changed with the keyboard on a
//               control that the change takes away
//   walk-links  960 x 540: a link straight to a step, a link out of range, a link by step name, the
//               browser's Back button (also with Steps, Kit, Find or More open: the dialog closes
//               with the steps), the code under "Share this step", resuming through "Continue",
//               reduced motion ("Show in place" and "Show out" are said), a pause by Escape is said
//   walk-phone  375 x 812, then other window sizes: the card under the picture, every control at
//               least 44 px and never outside the window or under a panel
//   walk-faults 960 x 540, on a scratch copy of the built site that holds two more guides: the
//               stand-in with ONE fault written into its guide.json, and the stand-in with its
//               guide.json cut short. Both open as a model to look around, with no way into the
//               steps and the reason on screen under "Guide check"; the sound stand-in beside
//               them still offers the steps
//
// Long runs: use them in batches (--from N --count 6); steps before N are replayed.
//
// As everywhere in this suite, nothing expected is typed in by hand: which steps hold for a
// warning, how many tick boxes a step has (so how many Tab presses lead to Next), which part is a
// screw and which arrives fitted all come from the guide.json and parts.json the site serves.

// ---------------------------------------------------------------------------------------------
// Helpers installed in the page beside the others (window.__setup and window.__walkKit).
// ---------------------------------------------------------------------------------------------
const walkUi = async () => {
  if (window.__u) return window.__u;
  const t = await window.__setup();
  const k = await window.__walkKit();
  const g = window.__guide;
  const w = g.walk;
  const u = {};
  u.card = () => document.getElementById('step-card');
  u.panel = () => document.querySelector('.step-panel');
  u.text = (selector) => (document.querySelector(selector)?.innerText ?? '').replace(/\s+/g, ' ').trim();
  u.focusName = () => {
    const active = document.activeElement;
    return !active || active === document.body ? 'nothing' : active.id || active.className || active.tagName;
  };
  // Every control that is drawn. While a dialog is open, only its own count: the rest of the page cannot be used.
  u.controls = () => {
    const open = document.querySelector('dialog[open]');
    return [...(open ?? document).querySelectorAll('button, input, summary, select, a[href]')].filter(t.shown);
  };
  // A tick box or a radio button is pressed by its whole row.
  u.target = (element) => (element.type === 'checkbox' || element.type === 'radio' ? (element.closest('label') ?? element) : element);
  u.scroller = (element) => {
    for (let up = element.parentElement; up; up = up.parentElement) {
      if (/(auto|scroll)/.test(getComputedStyle(up).overflowY) && up.scrollHeight > up.clientHeight + 1) return up;
    }
    return null;
  };
  u.nameOf = (element) => (element.innerText?.trim() || element.getAttribute('aria-label') || element.id || element.tagName).replace(/\s+/g, ' ').slice(0, 30);
  u.inWindow = (r) => r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5;
  // What is wrong with one control as it is drawn now: outside the window, smaller than 44 px, or under something else.
  // A control inside a scrolling area that is scrolled out of sight is not a fault (it is reached by scrolling).
  u.faultsOf = (element) => {
    const own = u.target(element);
    const r = own.getBoundingClientRect();
    const faults = [];
    if (r.width < 43.5 || r.height < 43.5) faults.push('smaller than 44 px (' + Math.round(r.width) + ' x ' + Math.round(r.height) + ')');
    const scroller = u.scroller(element);
    if (scroller) {
      const s = scroller.getBoundingClientRect();
      if (!u.inWindow(s) && !u.scroller(scroller)) faults.push('its scrolling area runs outside the window');
      if (r.bottom > s.bottom + 0.5 || r.top < s.top - 0.5) return faults;
      // The same for every scrolling area that holds that one (a list that scrolls inside a card that scrolls):
      // a control that an outer area has scrolled out of view is reached by scrolling too.
      for (let outer = u.scroller(scroller); outer; outer = u.scroller(outer)) {
        const o = outer.getBoundingClientRect();
        if (r.bottom > o.bottom + 0.5 || r.top < o.top - 0.5) return faults;
      }
    } else if (!u.inWindow(r)) faults.push('outside the window at ' + Math.round(r.left) + ',' + Math.round(r.top) + ' (' + Math.round(r.width) + ' x ' + Math.round(r.height) + ')');
    if (u.inWindow(r)) {
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      // Under something of its own scrolling area (the band with the tool and the torque, resting at the foot of the card): reached by scrolling, like anything below the fold.
      // (Its own scrolling area, or one that holds that one: the buttons that rest at the foot of a card are over the last rows of a list in the card.)
      let sameArea = false;
      for (let area = scroller; area && top && !sameArea; area = u.scroller(area)) sameArea = area.contains(top);
      if (!(top && (top === own || own.contains(top))) && !sameArea) faults.push('under ' + (top ? top.id || String(top.className).split(' ')[0] || top.tagName : 'nothing'));
    }
    return faults;
  };
  u.faults = (label) => {
    const bad = u.controls().flatMap((element) => {
      const faults = u.faultsOf(element);
      return faults.length ? ['"' + u.nameOf(element) + '" ' + faults.join(', ')] : [];
    });
    t.need(bad.length === 0, label + ' (' + innerWidth + ' x ' + innerHeight + '): ' + bad.length + ' control(s) outside the window, under something or too small: ' + bad.join(' | '));
    t.need(document.documentElement.scrollWidth <= innerWidth, label + ' (' + innerWidth + ' x ' + innerHeight + '): the page scrolls sideways');
    return bad.length;
  };
  // Every control can be given the keyboard, and is then inside the window and under nothing.
  u.reachAll = (label) => {
    const before = document.activeElement;
    const bad = [];
    const all = u.controls();
    for (const element of all) {
      element.focus();
      if (document.activeElement !== element) {
        bad.push('"' + u.nameOf(element) + '" does not take the keyboard');
        continue;
      }
      const r = u.target(element).getBoundingClientRect();
      const top = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)));
      const own = u.target(element);
      if (!u.inWindow(r)) bad.push('"' + u.nameOf(element) + '" is outside the window when it has the keyboard (' + Math.round(r.left) + ',' + Math.round(r.top) + ')');
      else if (!(top && (top === own || own.contains(top)))) bad.push('"' + u.nameOf(element) + '" is under ' + (top ? top.id || String(top.className).split(' ')[0] || top.tagName : 'nothing') + ' when it has the keyboard');
    }
    if (before instanceof HTMLElement) before.focus();
    t.need(bad.length === 0, label + ' (' + innerWidth + ' x ' + innerHeight + '): ' + bad.join(' | '));
    return { controls: all.length, bad: bad.length };
  };
  // The warning (with its button), the tool and the torque show without scrolling the card, and nothing lies over them.
  u.keyFacts = (label) => {
    const card = u.card();
    if (!t.need(!!card, label + ': there is no step card')) return null;
    u.cardAtStart(label);
    // Where the card starts, what shows above the band (or above its own bottom edge) ends on a whole line or a whole notice.
    u.bandCutsNoLine(label);
    const c = card.getBoundingClientRect();
    const seen = {};
    for (const [what, selector] of [
      ['warning', '.callout[data-level="warning"]'],
      ['tool', '[data-fact="tool"]'],
      ['torque', '[data-fact="torque"]'],
    ]) {
      const all = [...card.querySelectorAll(selector)];
      seen[what] = all.length;
      for (const element of all) {
        const r = element.getBoundingClientRect();
        const inside = r.top >= c.top - 0.5 && r.bottom <= c.bottom + 0.5;
        t.need(inside, label + ' (' + innerWidth + ' x ' + innerHeight + '): the ' + what + ' is not wholly in view without scrolling (it runs from ' + Math.round(r.top - c.top) + ' to ' + Math.round(r.bottom - c.top) + ' px in a card ' + Math.round(c.height) + ' px tall)');
        if (!inside) continue;
        // Its first and its last line are what is on top there.
        for (const y of [r.top + 6, r.bottom - 6]) {
          const top = document.elementFromPoint(r.left + 14, y);
          t.need(!!top && (top === element || element.contains(top)), label + ': the ' + what + ' is under ' + (top ? top.id || String(top.className).split(' ')[0] || top.tagName : 'nothing'));
        }
      }
    }
    return seen;
  };
  // On arrival the card is where it starts. That is its top: the title is the first line and the
  // warnings come straight under it. Only when the title, the warnings and the band with the tool and
  // the torque cannot all show at once (worked out here from their own heights and the card's) may the
  // card start further down, and then exactly at its first warning: the warning is the first thing
  // seen, the title is one line up, and no line of the title is left half in view.
  // (This replaces "the card is not scrolled at all on arrival", which was written when the warnings
  // were the first thing in the card. The promise is the same: a warning is never below the fold.)
  u.cardAtStart = (label) => {
    const card = u.card();
    const title = document.getElementById('step-title');
    if (!card || !title) return null;
    const c = card.getBoundingClientRect();
    const warnings = [...card.querySelectorAll('.callout[data-level="warning"]')].map((element) => element.getBoundingClientRect());
    const band = card.querySelector('.facts-key')?.getBoundingClientRect() ?? null;
    const head = title.getBoundingClientRect();
    // What the title, the warnings and the band need, top to bottom, as they are laid out (the band resting 4 px under the last warning).
    const from = head.top;
    const lastWarning = warnings.length ? Math.max(...warnings.map((r) => r.bottom)) : head.bottom;
    const needed = lastWarning - from + (band ? 4 + band.height : 0) + (parseFloat(getComputedStyle(card).paddingTop) || 0);
    const fits = needed <= card.clientHeight + 0.5;
    if (fits || warnings.length === 0) {
      t.need(card.scrollTop === 0, label + ' (' + innerWidth + ' x ' + innerHeight + '): the card is scrolled down by ' + card.scrollTop + ' px on arrival although its title, its warnings, the tool and the torque fit it together (' + Math.round(needed) + ' px in ' + card.clientHeight + ')');
      t.need(head.top >= c.top - 0.5 && head.bottom <= c.bottom + 0.5, label + ' (' + innerWidth + ' x ' + innerHeight + '): the title is not whole in view on arrival (it runs from ' + Math.round(head.top - c.top) + ' to ' + Math.round(head.bottom - c.top) + ' px in a card ' + Math.round(c.height) + ' px tall)');
      return { start: 'top', needed: Math.round(needed), room: card.clientHeight };
    }
    // The title cannot show with the rest: the card starts at its first warning.
    const first = Math.min(...warnings.map((r) => r.top));
    t.need(first >= c.top - 0.5 && first <= c.top + 12, label + ' (' + innerWidth + ' x ' + innerHeight + '): the title, the warnings and the band need ' + Math.round(needed) + ' px and the card has ' + card.clientHeight + ', so the card should start at its first warning; that warning is ' + Math.round(first - c.top) + ' px from the top of the card');
    t.need(head.bottom <= c.top + 0.5, label + ' (' + innerWidth + ' x ' + innerHeight + '): the card starts at its first warning and ' + Math.round(head.bottom - c.top) + ' px of the title still show above it: a line cut in half');
    return { start: 'first warning', needed: Math.round(needed), room: card.clientHeight };
  };
  // A numbered piece that stays behind a part which is already fitted, in the picture the step opens with, cannot be
  // shown in plain sight; the card says which in one plain line, and the 3D view's description for a screen reader
  // points at that line. Worked out here apart from the line itself: for each number on the picture the viewer is asked
  // which fitted parts stand between the camera and its hole on their real surfaces (g.walk.markBlockers); the line
  // must name exactly the numbers that have one, and there is no line when none has. Only while the camera is where
  // the step put it. Returns what the line says.
  u.behindLine = (label) => {
    const g = window.__guide;
    const blocked = g.walk.markBlockers().filter((mark) => mark.kind === 'number' && mark.behind.length > 0).map((mark) => Number(mark.label)).sort((a, b) => a - b);
    const told = g.walk.behind();
    t.need(JSON.stringify(told) === JSON.stringify(blocked), label + ': a fitted part stands in front of the hole of number(s) ' + (blocked.join(', ') || 'none') + ' from here; the viewer says ' + (told.join(', ') || 'none') + ' stay behind a part');
    const line = document.getElementById('step-behind');
    const described = (document.getElementById('stage').getAttribute('aria-describedby') || '').split(/\s+/);
    // The same in sight on the picture itself, whatever the card shows of its line: a short note beside a copy of the mark (see t.behindNote).
    const note = t.behindNote(label, blocked);
    if (blocked.length === 0) {
      t.need(!line && !described.includes('step-behind'), label + ': every number is in plain sight or behind the piece in hand only, and the card has a line about numbers behind a part' + (line ? ': "' + line.textContent.trim() + '"' : ' named in the description of the 3D view'));
      return 'no line; ' + note;
    }
    const last = blocked[blocked.length - 1];
    const wanted = blocked.length === 1 ? 'Number ' + last + ' is behind another part. Its mark is fainter, with a dashed edge.' : 'Numbers ' + blocked.slice(0, -1).join(', ') + ' and ' + last + ' are behind other parts. Their marks are fainter, with a dashed edge.';
    if (!t.need(!!line && u.card().contains(line), label + ': number(s) ' + blocked.join(', ') + ' stay behind a fitted part in this picture and the card has no line that says so')) return 'missing';
    const said = line.textContent.replace(/\s+/g, ' ').trim();
    t.need(said === wanted, label + ': the card says "' + said + '"; it should say "' + wanted + '"');
    // Real text of the card, read out with it; and part of what the 3D view says about itself.
    t.need(!line.closest('[aria-hidden="true"]') && line.getClientRects().length > 0 && parseFloat(getComputedStyle(line).fontSize) >= 12, label + ': the line about numbers behind a part is hidden from a screen reader, not drawn, or smaller than 12 px');
    t.need(described.includes('step-behind') && described.includes('stage-seen'), label + ': the description of the 3D view for a screen reader does not point at the line (' + described.join(' ') + ')');
    // What it says of the marks is true: each such number is drawn fainter with a dashed edge.
    for (const number of blocked) {
      const element = [...document.querySelectorAll('.picture-marks .pm[data-kind="number"]')].find((each) => each.querySelector('.pm-text').textContent.trim() === String(number));
      if (!element || element.hidden) continue;
      const style = getComputedStyle(element);
      t.need(style.borderTopStyle === 'dashed' && parseFloat(style.opacity) < 0.99, label + ': the card says the mark of number ' + number + ' is fainter with a dashed edge; it is drawn ' + style.borderTopStyle + ' at strength ' + style.opacity);
    }
    // Where the line stands: directly under "You need" and above the tool and the torque, so it is read with the first
    // facts of the card and not after everything else. (It explains a mark that is on the picture from the start.)
    const fact = line.closest('.fact');
    const need = u.card().querySelector('.fact[data-fact="need"]');
    const band = u.card().querySelector('.facts-key');
    t.need(!!fact && !!need && need.nextElementSibling === fact, label + ': the line about numbers behind a part does not stand directly under "You need" (before it comes ' + (fact && fact.previousElementSibling ? '"' + (fact.previousElementSibling.querySelector('dt') || fact.previousElementSibling).textContent.trim() + '"' : 'nothing') + ')');
    t.need(!band || !fact || !!(fact.compareDocumentPosition(band) & Node.DOCUMENT_POSITION_FOLLOWING), label + ': the line about numbers behind a part comes after the tool and the torque in the card');
    // What was said on arriving at the step ends with the same line, led by its name on the card; and that is what the live region holds.
    const arrival = g.walk.said().filter((each) => /Step \d+ of \d+\./.test(each)).slice(-1)[0] || '';
    t.need(arrival.endsWith(' In the picture: ' + wanted), label + ': on arrival the page said "...' + arrival.slice(-130) + '"; it should end with "In the picture: ' + wanted + '"');
    t.need(g.walk.said().every((each) => !each.includes('behind another part') && !each.includes('behind other parts') || /Step \d+ of \d+\./.test(each)), label + ': the line about numbers behind a part was said by itself as well, apart from the sentence of a step');
    const live = (document.getElementById('player-live') || { textContent: '' }).textContent.trim();
    if (g.walk.said().slice(-1)[0] === arrival) t.need(live === arrival.trim(), label + ': the live region does not hold the sentence of the step with its line: "...' + live.slice(-90) + '"');
    const c = u.card().getBoundingClientRect();
    const r = fact ? fact.getBoundingClientRect() : null;
    const inView = !!r && r.top >= c.top - 0.5 && r.bottom <= c.bottom + 0.5 && u.unseen(line) === null;
    return said + (inView ? ' [whole in view on arrival]' : ' [not whole in view on arrival: ' + (r ? 'its fact runs from ' + Math.round(r.top) + ' to ' + Math.round(r.bottom) + ' px, the card from ' + Math.round(c.top) + ' to ' + Math.round(c.bottom) + (u.unseen(line) ? ', ' + u.unseen(line) : '') : 'no fact') + ']') + '; on the picture: ' + note;
  };
  // The same after arrival: while the step plays, paused part-way, and in place. The camera stands where the step put
  // it, so the same numbers stay behind a fitted part; each of them is still drawn fainter with a dashed edge, and the
  // note on the picture still says why (t.behindNote: on show, naming exactly those numbers, clear of every mark and of
  // the tag). The card's line may be scrolled out of view by then; the note is what is in sight. Returns what it found.
  u.behindStill = (label) => {
    const g = window.__guide;
    const told = g.walk.behind();
    const blocked = g.walk.markBlockers().filter((mark) => mark.kind === 'number' && mark.behind.length > 0).map((mark) => Number(mark.label)).sort((a, b) => a - b);
    t.need(JSON.stringify(told) === JSON.stringify(blocked), label + ': a fitted part stands in front of the hole of number(s) ' + (blocked.join(', ') || 'none') + ' from here; the viewer says ' + (told.join(', ') || 'none') + ' stay behind a part');
    const dashed = [...document.querySelectorAll('.picture-marks .pm[data-kind="number"]')].filter((element) => !element.hidden && getComputedStyle(element).borderTopStyle === 'dashed').map((element) => Number(element.querySelector('.pm-text').textContent.trim())).sort((a, b) => a - b);
    t.need(told.every((number) => dashed.includes(number)), label + ': number(s) ' + told.join(', ') + ' stay behind a fitted part; drawn with a dashed edge are ' + (dashed.join(', ') || 'none'));
    const line = document.getElementById('step-behind');
    const c = u.card().getBoundingClientRect();
    const r = line ? line.getBoundingClientRect() : null;
    const lineInView = !!r && r.top >= c.top - 0.5 && r.bottom <= c.bottom + 0.5;
    const state = g.walk.player();
    return { t: +state.t.toFixed(2), playing: state.playing, behind: told.join(' '), dashed: dashed.join(' '), note: t.behindNote(label, told), cardLine: line ? (lineInView ? 'in view' : 'out of view (' + Math.round(r.top) + ' to ' + Math.round(r.bottom) + ' px, the card ends at ' + Math.round(c.bottom) + ')') : 'no line' };
  };
  // How much room is left between the rings of the two numbers that are closest together on the picture, as they are drawn now.
  u.ringsLeastApart = () => {
    const badges = [...document.querySelectorAll('.picture-marks .pm[data-kind="number"]')].filter((element) => !element.hidden).map((element) => {
      const r = element.getBoundingClientRect();
      return { label: element.querySelector('.pm-text').textContent.trim(), state: element.dataset.state, x: r.left + r.width / 2, y: r.top + r.height / 2, width: r.width, drawn: u.drawnWidth(element), inside: element.scrollWidth <= element.clientWidth + 0.5 };
    });
    let closest = null;
    for (let a = 0; a < badges.length; a++) {
      for (let b = a + 1; b < badges.length; b++) {
        const gap = Math.hypot(badges[a].x - badges[b].x, badges[a].y - badges[b].y) - (badges[a].drawn + badges[b].drawn) / 2;
        if (!closest || gap < closest.gap) closest = { gap, pair: badges[a].label + ' and ' + badges[b].label, widths: +badges[a].drawn.toFixed(1) + ' and ' + +badges[b].drawn.toFixed(1), apart: Math.hypot(badges[a].x - badges[b].x, badges[a].y - badges[b].y) };
      }
    }
    return { badges, closest };
  };
  // How wide a number is drawn with its ring: its box and the ring round it (the spread of its box shadow), both sides.
  u.drawnWidth = (element) => {
    const shadow = getComputedStyle(element).boxShadow;
    const lengths = shadow && shadow !== 'none' ? (shadow.replace(/rgba?\([^)]*\)|color\([^)]*\)|#[0-9a-f]+/gi, '').match(/-?[\d.]+px/g) || []).map(parseFloat) : [];
    // (offset-x, offset-y, blur, spread)
    const ring = lengths.length >= 4 ? Math.max(0, lengths[3]) : 0;
    return element.getBoundingClientRect().width + 2 * ring;
  };
  // The title is never cut: every line of it is in view, or none is.
  u.titleWhole = (label) => {
    const card = u.card();
    const title = document.getElementById('step-title');
    if (!card || !title) return null;
    const c = card.getBoundingClientRect();
    const r = title.getBoundingClientRect();
    const whole = r.top >= c.top - 0.5 && r.bottom <= c.bottom + 0.5;
    const out = r.bottom <= c.top + 0.5 || r.top >= c.bottom - 0.5;
    t.need(whole || out, label + ' (' + innerWidth + ' x ' + innerHeight + '): the title is cut off (it runs from ' + Math.round(r.top - c.top) + ' to ' + Math.round(r.bottom - c.top) + ' px in a card ' + Math.round(c.height) + ' px tall)');
    if (whole) {
      // ...and nothing lies over it (the band with the tool and the torque resting at the foot of the card).
      for (const y of [r.top + 3, r.bottom - 3]) {
        const top = document.elementFromPoint(r.left + 14, y);
        t.need(!!top && (top === title || title.contains(top)), label + ' (' + innerWidth + ' x ' + innerHeight + '): the title is under ' + (top ? top.id || String(top.className).split(' ')[0] || top.tagName : 'nothing'));
      }
    }
    // While the title is out of sight above the card (a short card starts at its first warning), the head of the
    // panel shows it on one line beside the step count, where the panel stands at the side of the picture: what the
    // step is can still be read at a glance. While the title is in view the head does not repeat it. (Under the
    // picture the head is one row with two buttons in it and has no room for it.)
    const inHead = document.getElementById('step-head-title');
    const headShown = !!inHead && t.shown(inHead);
    const above = r.bottom <= c.top + 0.5;
    let head = '';
    if (above && document.documentElement.dataset.steps === 'side') {
      const count = document.getElementById('step-count');
      if (t.need(headShown && !!count, label + ' (' + innerWidth + ' x ' + innerHeight + '): the title is out of sight above the card and the head of the panel says only "' + (document.querySelector('.step-head')?.innerText ?? '').replace(/\s+/g, ' ').trim() + '"')) {
        const h = inHead.getBoundingClientRect();
        const n = count.getBoundingClientRect();
        const at = label + ' (' + innerWidth + ' x ' + innerHeight + '): the title in the head ';
        t.need(inHead.textContent.trim() === title.textContent.trim(), at + 'reads "' + inHead.textContent.trim() + '", the card\'s title "' + title.textContent.trim() + '"');
        t.need(h.height <= 26 && h.left >= n.right && Math.abs((h.top + h.bottom) / 2 - (n.top + n.bottom) / 2) <= 3 && getComputedStyle(inHead).whiteSpace === 'nowrap', at + 'is not one line beside the step count: ' + JSON.stringify(t.rect(inHead)) + ' beside ' + JSON.stringify(t.rect(count)));
        t.need(h.width >= 120, at + 'has only ' + Math.round(h.width) + ' px: too little to read what the step is');
        t.need(u.unseen(inHead) === null && h.right <= u.panel().getBoundingClientRect().right + 0.5, at + 'is ' + u.unseen(inHead) + ', or runs out of the panel');
        // It is for the eye: the card is still named by its own title, which a screen reader finds one line up.
        t.need(inHead.getAttribute('aria-hidden') === 'true' && card.getAttribute('aria-labelledby') === 'step-title', at + 'is read out a second time, or the card is no longer named by its own title');
        head = ', and in the head on one line (' + Math.round(h.width) + ' px of ' + inHead.scrollWidth + ')';
      }
    } else t.need(!headShown, label + ' (' + innerWidth + ' x ' + innerHeight + '): the head of the panel shows the title ("' + (inHead ? inHead.textContent.trim() : '') + '") although ' + (above ? 'the panel is under the picture, where the head has no room for it' : 'the card shows it'));
    return (whole ? 'whole' : 'out of view') + head;
  };
  // How much of the window is left to the picture: above the card where the card is under the picture, else the area no panel covers.
  // What shows above the resting band (the tool and the torque along the bottom of the card) ends on a whole
  // line: no line of letters and no button is cut through the middle by the band or by anything of it. Judged by
  // what is on top just inside the top and just inside the bottom of every line of the card (the band's own lines
  // left out): a line is whole when both are the line itself, covered when both are the band, cut when they differ.
  // "Just inside" is where the letters are: a fifth of the way into the line's box from its top (the air above the
  // letters is not the line) and 2 px in from its bottom (the room for tails counts as the line); 3 px in, for a
  // button; under a pixel in, for a tick box. "The line itself" is anything of the card that is not the band.
  // The same at the card's own bottom edge when no band rests there (a caution that runs on below the slider): a
  // line that runs out under that edge shows nothing of itself (it is covered), so no half line of letters is seen.
  u.bandCutsNoLine = (label) => {
    const card = u.card();
    if (!card) return 'no card';
    const c = card.getBoundingClientRect();
    const facts = card.querySelector('.facts-key');
    // (The band rests when it is at the foot of the card; in its own place higher up it is a piece of the card like any other.)
    const resting = facts && card.dataset.pin === 'true' && facts.getBoundingClientRect().bottom >= c.bottom - 1.5 ? facts : null;
    const foot = card.querySelector('.step-card-foot');
    const band = resting || foot;
    if (!band) return 'the card has nothing at its foot';
    const range = document.createRange();
    const lines = [];
    const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (band.contains(node) || !node.textContent.trim()) continue;
      range.selectNodeContents(node);
      for (const box of range.getClientRects()) lines.push({ box, words: node.textContent.trim().slice(0, 40) });
    }
    for (const button of card.querySelectorAll('button')) if (!band.contains(button)) lines.push({ box: button.getBoundingClientRect(), words: 'the button "' + button.innerText.trim() + '"', button: true });
    // A tick box is a line too: two pixels of the next one at the foot of the card are a sliver of its top edge.
    for (const box of card.querySelectorAll('input')) if (!band.contains(box)) lines.push({ box: box.getBoundingClientRect(), words: 'the tick box of "' + (box.closest('label')?.innerText.trim().slice(0, 30) ?? '') + '"', tick: true });
    const underBand = (x, y) => {
      const top = document.elementFromPoint(x, y);
      return !!top && (top === band || band.contains(top));
    };
    // What is on top at a point is the card's own (a line, a notice, a tick box) and not the band or its cover.
    // Anything else on top there (the block of the slider under the card, lying over the card's last pixels)
    // hides the line just as the band does: so a line whose head shows and whose foot is under anything that
    // is not the card is cut. (This check used to ask only whether the BAND was on top, and so missed a line
    // shaved by something else.)
    const shows = (x, y) => {
      if (y <= c.top + 0.5 || y >= c.bottom - 0.5) return false;
      const top = document.elementFromPoint(x, y);
      return !!top && card.contains(top) && !(top === band || band.contains(top));
    };
    const cut = [];
    let covered = 0;
    for (const { box, words, button, tick } of lines) {
      if (!(box.height > 4)) continue;
      // The head: a fifth of the way into a line of letters (the air above them is not the line); just inside a tick box (it is drawn to its edge).
      const headY = box.top + (tick ? 0.75 : button ? 3 : Math.max(3, box.height * 0.2));
      // The foot: the room for tails is part of the line (a line with the tails of its p and its comma shaved reads as trimmed).
      // (2 px in: what is on top is asked for whole pixels, and a band whose edge lies in the last pixel of the line's box hides air, not tails.)
      const footY = box.bottom - (tick ? 0.75 : button ? 3 : 2);
      // (A line whose letters start above the card, or under its bottom edge, is not in what the card shows.)
      if (headY <= c.top + 0.5 || headY >= c.bottom - 0.5) continue;
      const x = Math.min(c.right - 2, Math.max(c.left + 2, box.left + Math.min(4, box.width / 2)));
      const head = shows(x, headY);
      const foot = shows(x, footY);
      if (!head && !foot) covered += 1;
      else if (head !== foot) {
        const over = document.elementFromPoint(x, head ? footY : headY);
        cut.push('"' + words + '" (' + Math.round(box.top - c.top) + ' to ' + Math.round(box.bottom - c.top) + ' px; ' + (band === resting ? 'the band starts at ' + Math.round(band.getBoundingClientRect().top - c.top) : 'the card shows ' + Math.round(c.height) + ' px') + '; on top at its ' + (head ? 'foot' : 'head') + ': ' + (over ? over.id || String(over.className).split(' ')[0] || over.tagName : 'nothing') + ')');
      }
    }
    t.need(cut.length === 0, label + ' (' + innerWidth + ' x ' + innerHeight + '): ' + (band === resting ? 'the band with the tool and the torque' : 'the bottom edge of the card') + ' cuts ' + cut.length + ' line(s) through the middle: ' + cut.slice(0, 3).join('; '));
    // No notice shows as a strip of its edge with none of its words: its top edge is in view only when its first line is.
    const strips = [...card.querySelectorAll('.callout')].filter((notice) => {
      if (band.contains(notice)) return false;
      const box = notice.getBoundingClientRect();
      if (box.top + 1.5 <= c.top || box.top + 1.5 >= c.bottom) return false;
      const edgeShows = !underBand(box.left + 12, box.top + 1.5);
      const heading = notice.querySelector('.callout-heading');
      const h = heading ? heading.getBoundingClientRect() : box;
      const wordsY = h.top + h.height / 2;
      return edgeShows && (wordsY >= c.bottom - 0.5 || underBand(h.left + 30, wordsY));
    });
    t.need(strips.length === 0, label + ' (' + innerWidth + ' x ' + innerHeight + '): ' + strips.length + ' notice(s) show the strip of their top edge and none of their words above ' + (band === resting ? 'the band' : 'the foot of the card'));
    return 'no line cut by ' + (band === resting ? 'the band' : 'the foot of the card') + '; ' + covered + ' line(s) wholly covered; cover ' + (getComputedStyle(card).getPropertyValue(band === resting ? '--band-lift' : '--foot-lift').trim() || '0px');
  };
  u.picture = () => {
    if (document.documentElement.dataset.steps === 'stacked') {
      const tops = [...document.querySelector('.build').children].map((element) => (element.firstElementChild ?? element).getBoundingClientRect()).filter((r) => r.height > 0).map((r) => r.top);
      const top = Math.max(0, Math.min(...tops));
      return { layout: 'stacked', height: Math.round(top), share: top / innerHeight };
    }
    const f = t.free();
    return { layout: document.documentElement.dataset.steps, width: Math.round(f.right - f.left), height: Math.round(f.bottom - f.top), share: t.freeShare() };
  };
  // Why an element cannot be seen, or null when it can: not drawn, outside the window, scrolled out of
  // (or clipped by) an area that holds it, or under something else. Worked out here from the page as
  // it is drawn, not asked of the viewer. The 3D view lies behind every panel on purpose: it only has to be drawn.
  u.unseen = (element) => {
    if (!element || !element.isConnected) return 'not in the page';
    const own = u.target(element);
    const r = own.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0) || own.getClientRects().length === 0) return 'not drawn';
    if (element.id === 'stage') return null;
    if (!u.inWindow(r)) return 'outside the window at ' + Math.round(r.left) + ',' + Math.round(r.top);
    for (let up = own.parentElement; up && up !== document.body && up !== document.documentElement; up = up.parentElement) {
      const style = getComputedStyle(up);
      if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
      const b = up.getBoundingClientRect();
      if (r.top < b.top - 1.5 || r.bottom > b.bottom + 1.5 || r.left < b.left - 1.5 || r.right > b.right + 1.5) return 'scrolled out of ' + (up.id || String(up.className).split(' ')[0] || up.tagName) + ' (it runs from ' + Math.round(r.top - b.top) + ' to ' + Math.round(r.bottom - b.top) + ' px in ' + Math.round(b.height) + ' px)';
    }
    // Its first and its last line, and its middle, are what is on top there.
    for (const y of [r.top + Math.min(4, r.height / 2), r.top + r.height / 2, r.bottom - Math.min(4, r.height / 2)]) {
      const top = document.elementFromPoint(r.left + r.width / 2, y);
      if (!(top && (top === own || own.contains(top)))) return 'under ' + (top ? top.id || String(top.className).split(' ')[0] || top.tagName : 'nothing');
    }
    return null;
  };
  // Where the keyboard is right now, and what is wrong with that: on nothing (the page itself), or on something that cannot be seen.
  u.keyboardNow = () => {
    const active = document.activeElement;
    const nowhere = !active || active === document.body || active === document.documentElement;
    return { on: u.focusName(), fault: nowhere ? 'on nothing (the page itself)' : u.unseen(active) };
  };
  // The keyboard is on something that is in the page and in view.
  u.keyboard = (label) => {
    const now = u.keyboardNow();
    t.need(now.fault === null, label + ': the keyboard is on ' + now.on + ', which is ' + now.fault);
    return now.on;
  };
  // The keyboard is on the step: on its title when the title can be seen, else on the card itself
  // (which is always in view and is named by the title). Never on a title that cannot be seen.
  u.onStep = (label) => {
    const title = document.getElementById('step-title');
    const hidden = u.unseen(title);
    const want = hidden === null ? 'step-title' : 'step-card';
    t.need(u.focusName() === want, label + ': the keyboard is on ' + u.focusName() + ', not on ' + (hidden === null ? 'the step\'s title' : 'the step card (its title is ' + hidden + ')'));
    if (want === 'step-card') {
      const card = u.card();
      t.need(card.getAttribute('aria-labelledby') === 'step-title' && card.tabIndex === 0, label + ': the card that has the keyboard is not named by the step\'s title');
    }
    u.keyboard(label);
    return want;
  };
  // After a change of step made with a key (N, B): the keyboard is on the step (its title or its
  // card), or still on a control that was there before the change and is there now (Back, the play
  // button, Next, a warning's button that both steps show). Whichever it is, it can be seen.
  u.onStepOrKept = (label) => {
    const on = u.focusName();
    const kept = ['step-next', 'step-back', 'step-play'].includes(on) || !!document.activeElement?.id.startsWith('step-ack-');
    t.need(on === 'step-title' || on === 'step-card' || kept, label + ': the keyboard is on ' + on + ', which is neither the step (its title or its card) nor a control both steps have');
    u.keyboard(label);
    return on;
  };
  // Notes where the keyboard is after every key press. A press is judged when the NEXT key goes down
  // (before the page sees that key), so the page has had all the time it gets between two presses;
  // the last press of a step is judged by the step that follows (u.keysChecked). A held key counts once.
  u.watchKeys = () => {
    if (window.__keys) return;
    window.__keys = { notes: [], last: null };
    const note = () => {
      const keys = window.__keys;
      if (keys.last === null) return;
      const player = w.player();
      keys.notes.push({ after: keys.last, step: player.n, mode: player.mode, dialog: document.querySelector('dialog[open]')?.id ?? null, ...u.keyboardNow() });
      keys.last = null;
    };
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.repeat) return;
        note();
        window.__keys.last = event.key === ' ' ? 'Space' : event.key;
      },
      true,
    );
    window.__keys.note = note;
  };
  // Every key pressed since the last call left the keyboard on something in the page and in view
  // (while building; a dialog keeps the keyboard to itself and is checked where it is opened).
  // `least`: how many presses must have been seen, so a walk that pressed nothing cannot pass.
  u.keysChecked = (label, least = 1) => {
    const keys = window.__keys;
    if (!t.need(!!keys, label + ': the key presses were not being noted')) return [];
    keys.note();
    const notes = keys.notes;
    keys.notes = [];
    t.need(notes.length >= least, label + ': ' + notes.length + ' key press(es) were noted; at least ' + least + ' were made');
    const bad = notes.filter((each) => each.mode === 'build' && each.fault !== null);
    t.need(bad.length === 0, label + ': after ' + bad.length + ' of ' + notes.length + ' key presses the keyboard was nowhere to be seen: ' + bad.map((each) => 'after ' + each.after + ' on step ' + each.step + ' it was on ' + each.on + ', ' + each.fault).join(' | '));
    return notes.map((each) => each.after + '>' + each.on);
  };
  // Back, the play button and Next: where they are, as one text.
  u.navBoxes = () => ['step-back', 'step-play', 'step-next'].map((id) => JSON.stringify(t.rect('#' + id))).join(' ');
  u.keep = (name, value) => sessionStorage.setItem('walkUi:' + name, JSON.stringify(value));
  u.kept = (name, fallback = null) => JSON.parse(sessionStorage.getItem('walkUi:' + name) ?? JSON.stringify(fallback));
  // Which steps hold for a warning when the guide is walked forwards from step 1 in a fresh visit (counted from 1).
  u.heldForwards = () => {
    const read = new Set();
    const held = [];
    k.guide.steps.forEach((step, index) => {
      const gates = (step.before ?? []).filter((key) => k.guide.callouts[key]?.level === 'warning');
      if (gates.some((key) => !read.has(key))) held.push(index + 1);
      gates.forEach((key) => read.add(key));
    });
    return held;
  };
  // What must be true on arriving at step n (counted from 1) with nothing unusual going on.
  u.arrived = (n, label, { held = null, focus = null } = {}) => {
    const now = w.player();
    t.need(now.mode === 'build' && now.n === n, label + ': the player is at ' + now.mode + ' step ' + now.n + ', not at step ' + n);
    if (held !== null) t.need(now.held === held, label + ': step ' + n + (held ? ' is not held although its warning has not been confirmed' : ' is held although nothing on it is left to confirm'));
    if (focus === 'step') u.onStep(label);
    else if (focus !== null) t.need(u.focusName() === focus, label + ': the keyboard is on ' + u.focusName() + ', not on ' + focus);
    // Whatever way the step was reached: the keyboard is on something in the page and in view.
    if (!document.querySelector('dialog[open]')) u.keyboard(label);
    const count = k.count;
    const words = n > count ? 'All ' + count + ' steps done' : 'Step ' + n + ' of ' + count;
    t.need(u.text('#step-count') === words, label + ': the panel says "' + u.text('#step-count') + '", not "' + words + '"');
    if (n <= count) t.need(u.text('#step-title') === k.guide.steps[n - 1].title, label + ': the card is titled "' + u.text('#step-title') + '"');
    t.need(g.exploded() === 0, label + ': the blow-up is at ' + g.exploded() + ' while building');
    return now;
  };
  window.__u = u;
  return u;
};

/** How many warnings hold which steps when walking forwards, and how many tick boxes each step has: worked out from the guide file when the lists are written. */
function guideFacts(guide) {
  const read = new Set();
  return guide.steps.map((step, index) => {
    const gates = (step.before ?? []).filter((key) => guide.callouts[key]?.level === 'warning');
    const held = gates.some((key) => !read.has(key));
    gates.forEach((key) => read.add(key));
    return { n: index + 1, id: step.id, held, gates, checks: (step.checks ?? []).length, cables: step.items.filter((item) => item.cable).length };
  });
}

const firstId = (piece) => (Array.isArray(piece) ? piece[0] : piece);
const repeat = (key, times) => Array.from({ length: times }, () => key);

/**
 * `js` wraps a check for the page (see make-steps.mjs), `verdict` is the step that ends a run,
 * `walkKit` the page helper that reads the guide file, `guide` and `parts` the two files as published.
 */
// (The same helpers serve the checks of "Write the steps": tools/shots/write-steps.mjs.)
export { walkUi };

export function walkPlayerRuns({ js, verdict, walkKit, guide, parts, faulty }) {
  const KIT = `window.__walkKit = window.__walkKit || (${walkKit.toString()}); window.__walkUi = window.__walkUi || (${walkUi.toString()});`;
  const ju = (fn, values) => KIT + ' ' + js(fn, values);
  const facts = guideFacts(guide);
  const count = facts.length;
  const partIds = new Set(parts.parts.map((part) => part.id));
  const groupIds = new Set(parts.groups.map((group) => group.id));
  const partsOf = (piece) => (Array.isArray(piece) ? piece : [piece]).flatMap((id) => (partIds.has(id) ? [id] : groupIds.has(id) ? parts.parts.filter((part) => part.id.startsWith(id + '/')).map((part) => part.id) : []));
  // A screw: the first piece of the first numbered item of the guide (else of the first item whose parts are all fasteners).
  const classOf = Object.fromEntries(parts.parts.map((part) => [part.id, part.class]));
  const allItems = guide.steps.flatMap((step, index) => step.items.map((item) => ({ item, n: index + 1 })));
  const screwItem = allItems.find(({ item }) => item.numbered) ?? allItems.find(({ item }) => (guide.bindings[item.use]?.pieces ?? []).length > 0 && guide.bindings[item.use].pieces.every((piece) => partsOf(piece).every((id) => classOf[id] === 'fastener')));
  // A part that arrives fitted: the first piece of the base name with the most pieces.
  const baseKey = [...guide.base].sort((a, b) => (guide.bindings[b]?.pieces?.length ?? 0) - (guide.bindings[a]?.pieces?.length ?? 0))[0];
  // A part fitted late, by a step that fits one piece: for "not fitted yet".
  const lateStep = [...facts].reverse().find((step) => guide.steps[step.n - 1].items.some((item) => (guide.bindings[item.use]?.pieces ?? []).length === 1 && !item.cable));
  const lateItem = lateStep && guide.steps[lateStep.n - 1].items.find((item) => (guide.bindings[item.use]?.pieces ?? []).length === 1 && !item.cable);
  // The step that brings in the most parts with no cable among them: its pieces wait in plain sight at t = 0, to be clicked.
  const partsIn = (step) => guide.steps[step.n - 1].items.reduce((sum, item) => sum + (guide.bindings[item.use]?.pieces ?? []).reduce((many, piece) => many + partsOf(piece).length, 0), 0);
  const clickStep = [...facts].filter((step) => step.cables === 0 && step.n > 1).sort((a, b) => partsIn(b) - partsIn(a))[0];
  const picks = {
    screw: screwItem ? partsOf(guide.bindings[screwItem.item.use].pieces[0])[0] : null,
    screwStep: screwItem ? screwItem.n : 0,
    base: baseKey ? partsOf(guide.bindings[baseKey].pieces[0])[0] : null,
    late: lateItem ? partsOf(guide.bindings[lateItem.use].pieces[0])[0] : null,
    lateStep: lateStep ? lateStep.n : 0,
    clickStep: clickStep ? clickStep.n : 0,
    kitKeys: Object.keys(guide.bindings).filter((key) => !key.startsWith('_')),
  };
  if (!picks.screw || !picks.base || !picks.late || !picks.clickStep) throw new Error('the guide has no screw, no part that arrives fitted, no part fitted late or no step to click a piece of: the walk runs cannot be written for it');
  const lastKit = picks.kitKeys[picks.kitKeys.length - 1];
  const firstKit = picks.kitKeys[0];
  /** Tab presses from a warning's button to Next: the step's tick boxes, Back and the play button come first. */
  const tabsToNext = (n) => (facts[n - 1]?.checks ?? 0) + 3;
  /** Tab presses from the step's title to Next: the title is the first line of the card, so the button of each of the step's warnings comes first, then the same. */
  const tabsFromTitle = (n) => (facts[n - 1]?.gates.length ?? 0) + tabsToNext(n);
  const PLACE = Math.min(7, count); // where the place is put for the checks of the lists
  const PEEK = Math.min(9, count);

  const fresh = (query) => ({
    name: 'a fresh visit: no saved place, no warning read, the page\'s own settings as they start; the address asks for the low tier',
    eval: js(async () => {
      const t = await window.__setup();
      sessionStorage.clear();
      for (const key of ['ag-progress:' + t.picks.guide, 'ag-reduce-motion', 'ag-single-keys']) localStorage.removeItem(key);
      localStorage.setItem('ag-look', 'studio');
      history.replaceState(null, '', window.__values.query + '#/g/' + t.picks.guide + window.__values.step);
      return { address: location.search + location.hash };
    }, query),
  });

  // =============================================================================================
  // walk-ui
  // =============================================================================================
  const ui = [
    fresh({ query: '?q=low', step: '' }),
    {
      name: 'cold load: "Look around" shows "Build it step by step"; real keys (Tab, Tab, Enter) open the start card',
      reload: true,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        await g.walk.ready;
        const check = g.walk.check();
        t.need(check.result === 'pass', 'the guide file does not pass its check: ' + JSON.stringify(check.problems.map((p) => p.message)));
        t.need(g.walk.player().mode === 'look', 'the page did not open in "Look around": ' + JSON.stringify(g.walk.player()));
        const button = document.getElementById('build-open');
        t.need(t.shown(button) && button.innerText.trim() === 'Build it step by step', 'the panel has no button "Build it step by step": ' + (button ? button.innerText : 'none'));
        t.need(u.focusName() === 'nothing', 'something has the keyboard straight after loading: ' + u.focusName());
        t.need(location.hash.indexOf('?s=') < 0, 'the address names a step before any was started: ' + location.hash);
        u.keep('history', history.length);
        u.faults('Look around with the new button');
        return { button: t.rect(button), check: check.result, steps: g.walk.steps().length };
      }),
      key: ['Tab', 'Tab', 'Enter'],
      wait: 700,
      shot: 'u01-start-card',
    },
    {
      name: 'the start card: time, people, three tools, what arrives fitted; the keyboard is on "Start at step 1"; Enter starts',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__walkKit();
        const dialog = document.querySelector('dialog[open]');
        if (!t.need(!!dialog && dialog.id === 'start-dialog', 'Tab, Tab, Enter did not open the start card (the keyboard is on ' + u.focusName() + ')')) return null;
        const tools = Object.keys(k.guide.meta.tools).length;
        t.need(dialog.querySelectorAll('.start-tools li').length === tools, 'the start card lists ' + dialog.querySelectorAll('.start-tools li').length + ' tools; the guide has ' + tools);
        const words = dialog.innerText;
        t.need(words.includes(k.guide.title) && words.includes('About ' + k.guide.meta.minutes + ' minutes') && words.includes('One person'), 'the start card does not say what is built, how long and how many people: ' + words.slice(0, 200));
        t.need(!!dialog.querySelector('.start-fitted summary') && dialog.querySelector('.start-fitted summary').innerText.includes(String(k.guide.base.length)), 'the start card does not say what arrives fitted');
        t.need(u.focusName() === 'start-first' && !document.getElementById('start-continue'), 'the keyboard is on ' + u.focusName() + ', not on "Start at step 1" (and no "Continue" is offered in a fresh visit)');
        u.faults('the start card');
        // From now on: note the moment the warning of step 1 is in the page, and what the step is doing at that moment.
        const text = k.guide.callouts[k.guide.steps[0].before.find((key) => k.guide.callouts[key].level === 'warning')].text;
        window.__seen = null;
        new MutationObserver((list, observer) => {
          const found = [...document.querySelectorAll('.callout-text')].some((p) => p.innerText.trim() === text);
          if (!found) return;
          window.__seen = { ...g.walk.state(), frames: g.frames() };
          observer.disconnect();
        }).observe(document.body, { childList: true, subtree: true, characterData: true });
        return { tools, focus: u.focusName() };
      }),
      key: 'Enter',
      wait: 900,
      shot: 'u02-step-1-held',
    },
    {
      name: 'step 1 is on screen at t = 0 and held; its warning was in the page before anything moved; warning, tool and torque show without scrolling',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const w = g.walk;
        const now = u.arrived(1, 'after "Start at step 1"', { held: true, focus: 'step' });
        // At this size the title of step 1 is in view, so the Tab presses below start from it.
        t.need(u.focusName() === 'step-title', 'after "Start at step 1" the keyboard is on ' + u.focusName() + '; the key presses of this run were written for the title');
        u.watchKeys();
        t.need(now.t === 0 && !now.playing && now.place === 1 && !now.peek, 'step 1 is not waiting at t = 0 as the saved place: ' + JSON.stringify(now));
        const seen = window.__seen;
        t.need(!!seen && seen.t === 0 && seen.held && !seen.playing, 'when the warning came into the page the step was already moving, or not held: ' + JSON.stringify(seen));
        t.need(location.hash.endsWith('?s=1'), 'the address does not name step 1: ' + location.hash);
        t.need(history.length === u.kept('history') + 1, 'entering the steps added ' + (history.length - u.kept('history')) + ' history entries, not one');
        t.need(!document.querySelector('dialog[open]'), 'the start card is still open');
        t.need(!document.getElementById('blow-apart') && !!document.getElementById('step-scrub'), 'the dock still has the blow-up control, or has no slider "This step"');
        for (const [id, why] of [['step-back', 'This is the first step.'], ['step-play', 'Read the warning first.']]) {
          const button = document.getElementById(id);
          const told = (button.getAttribute('aria-describedby') || '').split(' ').map((ref) => document.getElementById(ref)?.innerText.trim()).join(' ');
          t.need(button.getAttribute('aria-disabled') === 'true' && told.includes(why) && t.shown(document.getElementById(button.getAttribute('aria-describedby'))), '#' + id + ' is not marked unavailable with its reason in sight: "' + told + '"');
        }
        const slider = document.getElementById('step-scrub');
        t.need(slider.getAttribute('aria-disabled') === 'true' && slider.value === '0', 'the slider is not held at the start: ' + slider.value);
        u.faults('step 1, held');
        const facts = u.keyFacts('step 1, held');
        u.keep('boxes', { 1: u.navBoxes() });
        const drawn = await t.idle('step 1, held', 1000);
        return { player: now, whenTheWarningCameIn: seen, facts, picture: u.picture(), framesAtRest: drawn, said: w.said().slice(-1)[0].slice(0, 120) };
      }),
      key: repeat('Tab', tabsFromTitle(1)),
      wait: 200,
    },
    {
      name: 'Tab reached Next; a real Enter, held down so that it repeats, is pressed on it',
      eval: ju(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        t.need(u.focusName() === 'step-next', 'after ' + window.__values.tabs + ' Tab presses from the title the keyboard is on ' + u.focusName() + ', not on Next');
        const keys = u.keysChecked('Tab from the title of step 1 to Next', window.__values.tabs);
        return { focus: u.focusName(), keys };
      }, { tabs: tabsFromTitle(1) }),
      key: 'Enter (held)',
      wait: 400,
      shot: 'u03-next-at-a-warning',
    },
    {
      name: 'Next did not advance: still step 1 at t = 0, the keyboard is on the warning\'s heading, the sentence and "Skip this step" show; the held key did nothing more',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const w = g.walk;
        const now = u.arrived(1, 'after Enter on Next at a warning', { held: true });
        t.need(now.nudged && now.t === 0 && !now.playing, 'the step moved, or the warning was not pointed at: ' + JSON.stringify(now));
        const active = document.activeElement;
        t.need(!!active && active.classList.contains('callout-heading') && active.innerText.includes('Warning') && active.closest('.callout')?.dataset.level === 'warning', 'the keyboard is on ' + u.focusName() + ', not on the heading of the warning');
        t.need(u.text('#step-nudge') === 'Read the warning before you go on. If you are not doing this step, choose Skip this step.', 'the sentence in the warning box reads "' + u.text('#step-nudge') + '"');
        t.need(t.shown(document.getElementById('step-skip')) && document.getElementById('step-skip').innerText.trim() === 'Skip this step', '"Skip this step" is not showing');
        const said = w.said().filter((line) => line === 'Read the warning first.').length;
        t.need(said === 1, 'a held Enter on Next was taken ' + said + ' times, not once');
        u.faults('step 1, after Next at the warning');
        // The sentence and "Skip this step" are with Back, the play button and Next, not in the card:
        // the card is as it was, so the warning (with its button), the tool and the torque are still
        // in view without scrolling, and the three buttons have not moved.
        const skip = document.getElementById('step-skip');
        t.need(!!skip && !u.card().contains(skip) && !u.card().contains(document.getElementById('step-nudge')), 'the sentence or "Skip this step" is inside the step card, which then grows and pushes the tool and the torque out of view');
        t.need(u.unseen(skip) === null && u.unseen(document.getElementById('step-nudge')) === null, '"Skip this step" is ' + u.unseen(skip) + '; the sentence is ' + u.unseen(document.getElementById('step-nudge')));
        const facts = u.keyFacts('step 1, after Next at the warning');
        t.need(!!facts && facts.warning >= 1 && facts.tool === 1 && facts.torque === 1, 'step 1 after Next at the warning: the card does not hold a warning, the tool and the torque: ' + JSON.stringify(facts));
        t.need(u.kept('boxes')[1] === u.navBoxes(), 'Back, the play button or Next moved when Next was pressed at the warning: ' + u.navBoxes() + ' against ' + u.kept('boxes')[1]);
        const box = active?.closest('.callout');
        t.need(!!box && box.dataset.nudged === 'true' && parseFloat(getComputedStyle(box).outlineWidth) >= 2, 'the warning that was pointed at is not marked (a second edge round its box)');
        const ack = box?.querySelector('button');
        t.need(!!ack && ack.getAttribute('aria-describedby') === 'step-nudge' && document.getElementById('step-next').getAttribute('aria-describedby') === 'step-nudge', '"I have read this" and Next are not tied to the sentence');
        const keys = u.keysChecked('Enter on Next at the warning');
        return { player: now, heading: active?.id, saidOnce: said === 1, facts, picture: u.picture(), keys };
      }),
      key: 'Tab',
      wait: 200,
    },
    {
      name: 'Tab went to "I have read this"; Enter confirms',
      eval: ju(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const active = document.activeElement;
        t.need(!!active && active.id.startsWith('step-ack-') && active.innerText.trim() === 'I have read this', 'one Tab from the heading put the keyboard on ' + u.focusName() + ', not on "I have read this"');
        u.keysChecked('Tab from the warning\'s heading');
        return { focus: u.focusName(), frames: window.__guide.frames() };
      }),
      key: 'Enter',
      wait: 400,
    },
    {
      name: 'the move plays; the button is still there, reads "You have read this", and still has the keyboard',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const w = g.walk;
        const early = w.player();
        t.need(!early.held && (early.playing || early.t > 0), 'confirming the warning did not start the move: ' + JSON.stringify(early));
        await w.settled();
        await t.settle(8000, 400);
        const now = u.arrived(1, 'after confirming the warning', { held: false });
        t.need(now.t === 1 && !now.playing && !now.nudged, 'the step did not play to its end: ' + JSON.stringify(now));
        const active = document.activeElement;
        t.need(!!active && active.id.startsWith('step-ack-'), 'the keyboard left the button: it is on ' + u.focusName());
        t.need(active.innerText.trim() === 'You have read this' && active.getAttribute('aria-disabled') === 'true', 'the button reads "' + active.innerText.trim() + '" and is ' + (active.getAttribute('aria-disabled') === 'true' ? '' : 'not ') + 'marked unavailable');
        t.need(!document.getElementById('step-skip') && !document.getElementById('step-nudge'), '"Skip this step" is still showing after the warning was confirmed');
        t.need(document.getElementById('step-play').innerText.trim() === 'Replay' && document.getElementById('step-play').getAttribute('aria-disabled') !== 'true', 'the play button reads "' + document.getElementById('step-play').innerText.trim() + '" with the step in place');
        t.need(w.said().slice(-2).join(' | ') === 'Warning read. | Step 1 is in place.', 'the page said: ' + w.said().slice(-2).join(' | '));
        t.need(u.kept('boxes')[1] === u.navBoxes(), 'Back, the play button or Next moved when the warning was confirmed: ' + u.navBoxes() + ' against ' + u.kept('boxes')[1]);
        u.faults('step 1, in place');
        u.keyFacts('step 1, in place');
        u.keysChecked('Enter on "I have read this"');
        const drawn = await t.idle('step 1, in place', 1000);
        return { player: now, button: active.innerText.trim(), framesAtRest: drawn };
      }),
      key: repeat('Tab', tabsToNext(1)),
      wait: 200,
      shot: 'u04-step-1-in-place',
    },
  ];

  // The whole guide by real key presses: Enter on Next, confirming each warning on the way.
  // What is pressed on each step: at a warning, Enter (Next points at it), Tab, Enter ("I have read
  // this"), Tab past the tick boxes, Back and the play button, Enter (Next); else just Enter.
  // One step without a warning is left with a held Enter: it must go on by one step, not several.
  const heldOnce = facts.find((step) => step.n > 1 && !step.held && step.n < count)?.n ?? 0;
  const enterKeys = (n) => (n === 1 ? ['Enter'] : facts[n - 1].held ? ['Enter', 'Tab', 'Enter', ...repeat('Tab', tabsToNext(n)), 'Enter'] : [n === heldOnce ? 'Enter (held)' : 'Enter']);
  for (let n = 1; n <= count; n++) {
    ui.push({
      name: `by keys: step ${n} is on screen with the keyboard on Next; pressed: ${enterKeys(n).join(', ')}`,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const { n, held } = window.__values;
        const label = 'walking with Enter, step ' + n;
        const now = u.arrived(n, label, { held: n === 1 ? false : held, focus: 'step-next' });
        t.need(now.place === n && !now.peek, label + ': the saved place is ' + now.place + (now.peek ? ' and the page says it is only looking' : ''));
        t.need(location.hash.endsWith('?s=' + n), label + ': the address is ' + location.hash);
        const boxes = u.kept('boxes', {});
        boxes[n] = u.navBoxes();
        u.keep('boxes', boxes);
        u.faults(label);
        // (Step 1 was checked on arrival; the Tab presses that led to Next went through its tick boxes, which scrolled its card.)
        const facts = n === 1 ? null : u.keyFacts(label);
        // After every key pressed to get here the keyboard was on something in the page and in view.
        const keys = u.keysChecked(label, window.__values.pressed);
        return { n, held: now.held, playing: now.playing, facts, picture: u.picture().share.toFixed(2), keys: keys.join(' ') };
      }, { n, held: facts[n - 1].held, pressed: n === 1 ? tabsToNext(1) : enterKeys(n - 1).length }),
      key: enterKeys(n),
      wait: 250,
      ...(n === 4 || n === 8 || n === 13 ? { shot: 'u05-by-enter-after-step-' + String(n).padStart(2, '0') } : {}),
    });
  }
  ui.push({
    name: `by keys: after the last step the card says all ${count} steps are done; Back, the play button and Next were at the same place on every step`,
    eval: ju(async () => {
      const g = window.__guide;
      const t = await window.__setup();
      const u = await window.__walkUi();
      const k = await window.__walkKit();
      const w = g.walk;
      await w.settled();
      await t.settle(8000, 400);
      const now = u.arrived(k.count + 1, 'after Enter on Finish', { focus: 'step-next' });
      u.keysChecked('after Enter on Finish');
      t.need(u.text('#step-title') === 'All ' + k.count + ' steps are done.', 'the finished card is titled "' + u.text('#step-title') + '"');
      t.need(w.said().slice(-1)[0] === 'All ' + k.count + ' steps are done.', 'the page said "' + w.said().slice(-1)[0] + '" at the end');
      t.need(location.hash.endsWith('?s=done'), 'the address at the end is ' + location.hash);
      const saved = w.resume();
      t.need(!!saved && saved.n === k.count + 1, 'the saved place at the end is ' + JSON.stringify(saved));
      t.need(w.shown() === t.parts.length && w.poseKey() === w.expectedPoseKey(k.count + 1, 1), 'the finished picture is not the assembled model: ' + w.shown() + ' of ' + t.parts.length + ' parts drawn');
      const next = document.getElementById('step-next');
      t.need(next.getAttribute('aria-disabled') === 'true' && u.text('#' + next.getAttribute('aria-describedby')) === 'The guide is finished.', 'Next on the finished card is not marked unavailable with its reason');
      // The same three buttons at the same place and size on every step, and on the finished card.
      const boxes = u.kept('boxes', {});
      boxes[k.count + 1] = u.navBoxes();
      const kinds = [...new Set(Object.values(boxes))];
      t.need(Object.keys(boxes).length === k.count + 1 && kinds.length === 1, 'Back, the play button and Next are not at one place on all ' + k.count + ' steps: ' + JSON.stringify(boxes));
      // Every step was announced once, in order.
      const announced = w.said().map((line) => /Step (\d+) of \d+\./.exec(line)?.[1]).filter(Boolean).map(Number);
      t.need(announced.join() === Array.from({ length: k.count }, (_, i) => i + 1).join(), 'the steps were announced in this order: ' + announced.join(', '));
      u.faults('the finished card');
      const drawn = await t.idle('the finished card', 1000);
      return { player: now, navAt: kinds[0], announced: announced.length, framesAtRest: drawn };
    }),
    wait: 200,
    shot: 'u06-all-steps-done',
  });

  // The same again with the N key, after a reload in which no warning counts as read.
  // At a warning: N (points at it), Tab, Enter ("I have read this"), N; else N.
  const nKeys = (n) => (facts[n - 1].held ? [n === 1 ? 'n (held)' : 'n', 'Tab', 'Enter', 'n'] : ['n']);
  ui.push(
    {
      name: 'the warnings read in this visit are forgotten (as in a new tab); the saved place stays',
      eval: ju(async () => {
        const t = await window.__setup();
        sessionStorage.removeItem('ag-acks:' + t.picks.guide);
        history.replaceState(null, '', '?q=low#/g/' + t.picks.guide);
        return { place: window.__guide.walk.resume() };
      }),
    },
    {
      name: 'reload: "Look around" again, the button now offers to go over the steps; keys Tab, Tab, Enter, Tab, Enter choose "Start at step 1"',
      reload: true,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        await g.walk.ready;
        t.need(g.walk.player().mode === 'look', 'after a reload the page is not in "Look around": ' + JSON.stringify(g.walk.player()));
        t.need(u.text('#build-open') === 'Go over the steps again', 'with the guide finished the button reads "' + u.text('#build-open') + '"');
        return { button: u.text('#build-open'), place: g.walk.player().place };
      }),
      key: ['Tab', 'Tab', 'Enter', 'Tab', 'Enter'],
      wait: 800,
    },
  );
  for (let n = 1; n <= count; n++) {
    ui.push({
      name: `by keys: step ${n}; pressed: ${nKeys(n).join(', ')}`,
      eval: ju(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const { n, held } = window.__values;
        const label = 'walking with N, step ' + n;
        const now = u.arrived(n, label, { held });
        t.need(now.place === n && !now.peek && !now.nudged, label + ': ' + JSON.stringify(now));
        if (n === 1) {
          u.onStep(label + ', after "Start at step 1"');
          u.watchKeys();
          window.__keys.notes = [];
        } else {
          // After EVERY key pressed on the step before (N at its warning, Tab, Enter on "I have read
          // this", N) the keyboard was on something in the page and in view; and it is now.
          const keys = u.keysChecked(label, window.__values.pressed);
          // The last press was N, which changed the step. A warning's button that had the keyboard
          // has gone with the old step: the keyboard is then on the new step (its title or its card).
          // (Or it is still on a control that both steps have: a warning's button that is there again.)
          u.onStepOrKept(label + ', after N');
          return { n, held: now.held, focus: u.focusName(), keys: keys.join(' ') };
        }
        return { n, held: now.held, focus: u.focusName() };
      }, { n, held: facts[n - 1].held, pressed: n === 1 ? 0 : nKeys(n - 1).length }),
      key: nKeys(n),
      wait: 250,
    });
  }
  ui.push({
    name: `by keys: N walked all ${count} steps; a held N at the first warning was taken once`,
    eval: ju(async () => {
      const g = window.__guide;
      const t = await window.__setup();
      const u = await window.__walkUi();
      const k = await window.__walkKit();
      const w = g.walk;
      await w.settled();
      await t.settle(8000, 400);
      const now = u.arrived(k.count + 1, 'after N on the last step');
      u.keysChecked('after N on the last step');
      u.onStepOrKept('after N on the last step');
      const said = w.said();
      t.need(said.filter((line) => line === 'Read the warning first.').length === u.heldForwards().length, 'N was stopped at a warning ' + said.filter((line) => line === 'Read the warning first.').length + ' times; the guide holds ' + u.heldForwards().length + ' steps (' + u.heldForwards().join(', ') + ')');
      const announced = said.map((line) => /Step (\d+) of \d+\./.exec(line)?.[1]).filter(Boolean).map(Number);
      t.need(announced.join() === Array.from({ length: k.count }, (_, i) => i + 1).join(), 'with N the steps were announced in this order: ' + announced.join(', '));
      return { player: now, heldSteps: u.heldForwards() };
    }),
    wait: 200,
  });

  // ---- "Skip this step" by real keys, and a change of step that takes away the control that has the keyboard ----
  // From the heading of the warning (where Next puts the keyboard): its button(s), the tick boxes of the card, then "Skip this step".
  const tabsToSkip = facts[0].gates.length + facts[0].checks + 1;
  ui.push(
    {
      name: 'the warnings read in this visit are forgotten once more (as in a new tab)',
      eval: ju(async () => {
        const t = await window.__setup();
        sessionStorage.removeItem('ag-acks:' + t.picks.guide);
        history.replaceState(null, '', '?q=low#/g/' + t.picks.guide);
        return { place: window.__guide.walk.resume() };
      }),
    },
    {
      name: 'reload; keys Tab, Tab, Enter, Tab, Enter choose "Start at step 1" again',
      reload: true,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        await window.__walkUi();
        await g.walk.ready;
        t.need(g.walk.player().mode === 'look', 'after a reload the page is not in "Look around": ' + JSON.stringify(g.walk.player()));
        return { place: g.walk.player().place };
      }),
      key: ['Tab', 'Tab', 'Enter', 'Tab', 'Enter'],
      wait: 800,
    },
    {
      name: `"Skip this step" by keys: step 1 is held again; pressed: n (points at the warning), Tab x ${tabsToSkip} (to "Skip this step"), Enter`,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const now = u.arrived(1, 'before "Skip this step"', { held: true, focus: 'step' });
        t.need(!now.nudged && !document.getElementById('step-skip'), '"Skip this step" is offered before Next was pressed at the warning');
        u.watchKeys();
        window.__keys.notes = [];
        u.keep('saidBefore', g.walk.said().length);
        return { player: now, focus: u.focusName() };
      }),
      key: ['n', ...repeat('Tab', tabsToSkip), 'Enter'],
      wait: 500,
      shot: 'u16-after-skip',
    },
    {
      name: 'Skip went on to step 2 and confirmed nothing; after every one of those presses, and now, the keyboard is on something in view (now: on step 2 itself); B goes back',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__walkKit();
        const label = 'after Enter on "Skip this step"';
        const now = u.arrived(2, label);
        t.need(now.place === 2 && !now.peek && !now.nudged, label + ': ' + JSON.stringify(now));
        const keys = u.keysChecked(label, window.__values.pressed);
        // The key before Enter was the Tab that reached "Skip this step".
        t.need(keys.length >= 2 && keys[keys.length - 2].endsWith('>step-skip'), label + ': the Tab presses did not end on "Skip this step": ' + keys.join(' '));
        // The button that had the keyboard went with step 1: the keyboard is on step 2 (its title, or its card).
        u.onStep(label);
        t.need(!document.getElementById('step-skip') && !document.getElementById('step-nudge'), label + ': "Skip this step" is still showing on step 2');
        const read = JSON.parse(sessionStorage.getItem('ag-acks:' + t.picks.guide) ?? '[]');
        const gates = k.guide.steps[0].before.filter((key) => k.guide.callouts[key].level === 'warning');
        t.need(gates.every((key) => !read.includes(key)), label + ': skipping confirmed a warning of step 1: ' + JSON.stringify(read));
        const said = g.walk.said().slice(u.kept('saidBefore'));
        t.need(said[0] === 'Read the warning first.' && /Step 2 of \d+\./.test(said[said.length - 1]), label + ': the page said: ' + said.join(' | ').slice(0, 300));
        return { player: now, keys: keys.join(' '), focus: u.focusName() };
      }, { pressed: tabsToSkip + 2 }),
      key: 'b',
      wait: 500,
    },
    {
      name: 'B went back to step 1, whose warning holds again; it is confirmed, a piece of step 1 is selected and the keyboard put on "Show where it goes"; N',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__walkKit();
        const label = 'after B from the skipped-to step';
        const now = u.arrived(1, label, { held: true });
        t.need(!now.nudged, label + ': the sentence of Next is showing although Next was not pressed here');
        u.keysChecked(label);
        u.onStepOrKept(label);
        g.walk.ack();
        await g.walk.settled();
        await t.settle(8000, 400);
        g.select(k.stepParts[1][0]);
        await t.sleep(500);
        await t.settle(8000, 400);
        const button = document.getElementById('where-button');
        if (!t.need(t.shown(button), label + ': the card of the selected part has no "Show where it goes"')) return null;
        button.focus();
        t.need(u.focusName() === 'where-button', label + ': the keyboard is on ' + u.focusName());
        return { player: g.walk.player(), selected: g.selected(), focus: u.focusName() };
      }),
      key: 'n',
      wait: 500,
    },
    {
      name: 'N with the keyboard on "Show where it goes": step 2 is on screen, nothing is selected, the card of the part has gone, and the keyboard is on step 2; the same again with B',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__walkKit();
        const label = 'N with the keyboard on "Show where it goes"';
        u.arrived(2, label);
        t.need(g.selected() === null && !document.querySelector('.details'), label + ': a part is still selected: ' + g.selected());
        u.keysChecked(label);
        u.onStep(label);
        g.walk.ack();
        await g.walk.settled();
        await t.settle(8000, 400);
        g.select(k.stepParts[1][0]);
        await t.sleep(500);
        await t.settle(8000, 400);
        const button = document.getElementById('where-button');
        if (!t.need(t.shown(button), label + ': the card of the selected part has no "Show where it goes"')) return null;
        button.focus();
        return { player: g.walk.player(), focus: u.focusName() };
      }),
      key: 'b',
      wait: 500,
    },
    {
      name: 'B with the keyboard on "Show where it goes": step 1 is on screen and the keyboard is on step 1',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const label = 'B with the keyboard on "Show where it goes"';
        const now = u.arrived(1, label, { held: false });
        t.need(g.selected() === null && !document.querySelector('.details'), label + ': a part is still selected: ' + g.selected());
        u.keysChecked(label);
        u.onStep(label);
        await g.walk.settled();
        return { player: now, focus: u.focusName() };
      }),
      wait: 200,
    },
    {
      name: `every step reached from the list, with the place at step ${PLACE}: the keyboard is on the step's title when the title can be seen, else on the card; the same after "Continue from here" and after "Return"`,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__walkKit();
        const { place } = window.__values;
        await g.walk.start(place);
        u.onStep('Start at step ' + place);
        const where = {};
        for (let n = 1; n <= k.count + 1; n++) {
          // (Not waited for: where the keyboard goes is settled as soon as the card is drawn, not when the step has played.)
          void g.walk.goTo(n);
          await t.sleep(250);
          where[n] = u.onStep('step ' + n + ' chosen from the list' + (n === place ? '' : ', as a look'));
        }
        // The steps whose title is out of view when they are looked at: the banner's two buttons from there.
        const hidden = Object.keys(where).map(Number).filter((n) => where[n] === 'step-card' && n !== place);
        for (const n of hidden.slice(0, 2)) {
          void g.walk.goTo(n);
          await t.sleep(250);
          document.getElementById('peek-adopt').click();
          await t.sleep(250);
          t.need(g.walk.player().place === n && !g.walk.player().peek, '"Continue from here" on step ' + n + ' did not move the place: ' + JSON.stringify(g.walk.player()));
          u.onStep('"Continue from here" on step ' + n);
          void g.walk.goTo(n === 1 ? 2 : n - 1);
          await t.sleep(250);
          document.getElementById('peek-return').click();
          await t.sleep(250);
          t.need(g.walk.player().n === n, '"Return" did not go back to step ' + n);
          u.onStep('"Return" to step ' + n);
        }
        if (hidden.length === 0) t.skip('at ' + innerWidth + ' x ' + innerHeight + ' every step shows its title when looked at, so the keyboard going to the card instead was not seen here');
        await g.walk.start(place);
        await g.walk.settled();
        // For the still: the last of those steps, looked at, with the keyboard on its card.
        if (hidden.length > 0) {
          void g.walk.goTo(hidden[hidden.length - 1]);
          await t.sleep(400);
        }
        return { where, titleOutOfView: hidden };
      }, { place: PLACE }),
      wait: 200,
      shot: 'u17-keyboard-on-the-card',
    },
  );

  // ---- The lists ----
  ui.push(
    {
      name: `the place is put at step ${PLACE}; the S key opens Steps`,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        await g.walk.start(window.__values.place);
        await t.settle(8000, 400);
        u.arrived(window.__values.place, 'Start at step ' + window.__values.place);
        u.keep('resume', g.walk.resume());
        document.getElementById('step-next').focus();
        return { resume: g.walk.resume() };
      }, { place: PLACE }),
      key: 's',
      wait: 500,
      shot: 'u07-steps-list',
    },
    {
      name: `Steps: one Tab stop, the row on screen has the keyboard, each row says its state in words; arrows to step ${PEEK}, Enter`,
      eval: ju(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__walkKit();
        const { place } = window.__values;
        const dialog = document.querySelector('dialog[open]');
        if (!t.need(!!dialog && dialog.id === 'steps-dialog', 'the S key did not open Steps')) return null;
        const rows = [...dialog.querySelectorAll('.pick-row')];
        t.need(rows.length === k.count, 'Steps lists ' + rows.length + ' rows; the guide has ' + k.count + ' steps');
        t.need(rows.filter((row) => row.tabIndex === 0).length === 1, 'the list has ' + rows.filter((row) => row.tabIndex === 0).length + ' Tab stops, not one');
        t.need(u.focusName() === 'steps-row-' + place, 'the keyboard is on ' + u.focusName() + ', not on the row of the step on screen');
        const status = rows.map((row) => row.querySelector('.pick-status')?.innerText.trim() ?? '');
        t.need(status[place - 1] === 'on screen, your place', 'the row of step ' + place + ' says "' + status[place - 1] + '"');
        t.need(status.slice(0, place - 1).every((words) => words === 'done' || words === 'warning not read') && status.slice(place).every((words) => words === ''), 'the rows say: ' + JSON.stringify(status));
        const sections = [...dialog.querySelectorAll('.pick-heading')].map((heading) => heading.innerText.trim());
        t.need(sections.join('|') === k.guide.steps.map((step) => step.section).filter(Boolean).join('|'), 'the headings in Steps are ' + sections.join(', '));
        const active = document.activeElement.getBoundingClientRect();
        const body = dialog.querySelector('.pick-list').getBoundingClientRect();
        t.need(active.top >= body.top - 1 && active.bottom <= body.bottom + 1, 'the row on screen is not scrolled into view');
        u.faults('Steps');
        return { rows: rows.length, status };
      }, { place: PLACE }),
      key: [...repeat(PEEK > PLACE ? 'ArrowDown' : 'ArrowUp', Math.abs(PEEK - PLACE)), 'Enter'],
      wait: 600,
      shot: 'u08-looking-at-another-step',
    },
    {
      name: `step ${PEEK} is on screen as a look: the banner says the place is still step ${PLACE}, nothing was saved, the keyboard is on the title; Shift+Tab to "Return", Enter`,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const { place, peek } = window.__values;
        const now = u.arrived(peek, 'a step chosen in Steps', { focus: 'step' });
        t.need(u.focusName() === 'step-title', 'a step chosen in Steps: the keyboard is on ' + u.focusName() + '; the Shift+Tab presses that follow were written for the title');
        t.need(!document.querySelector('dialog[open]'), 'Steps is still open');
        t.need(now.peek && now.place === place, 'choosing a step in the list moved the place: ' + JSON.stringify(now));
        t.need(u.text('.peek-words') === 'You are looking at step ' + peek + '. Your place is step ' + place + '.', 'the banner reads "' + u.text('.peek-words') + '"');
        t.need(JSON.stringify(g.walk.resume()) === JSON.stringify(u.kept('resume')), 'looking at a step changed the saved place: ' + JSON.stringify(g.walk.resume()));
        t.need(u.text('#peek-return') === 'Return to step ' + place && u.text('#peek-adopt') === 'Continue from here', 'the banner offers "' + u.text('#peek-return') + '" and "' + u.text('#peek-adopt') + '"');
        t.need(location.hash.endsWith('?s=' + peek), 'the address is ' + location.hash);
        u.faults('looking at another step');
        u.keyFacts('looking at another step');
        // From the title, backwards: anything in the card above it that takes the keyboard, the card itself, then the banner's two buttons.
        const before = [...u.card().querySelectorAll('button, input')].filter((element) => t.shown(element) && element.compareDocumentPosition(document.getElementById('step-title')) & Node.DOCUMENT_POSITION_FOLLOWING).length;
        t.need(before === window.__values.above, 'the card of step ' + peek + ' has ' + before + ' control(s) above its title; the key presses were written for ' + window.__values.above);
        return { player: now, banner: u.text('.peek-words') };
      }, { place: PLACE, peek: PEEK, above: facts[PEEK - 1].gates.length }),
      key: [...repeat('Shift+Tab', facts[PEEK - 1].gates.length + 3), 'Enter'],
      wait: 600,
    },
    {
      name: `"Return" went back to step ${PLACE}; the / key opens Find`,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        await g.walk.settled();
        const now = u.arrived(window.__values.place, 'after "Return"', { focus: 'step' });
        t.need(!now.peek && !document.querySelector('.peek'), 'the banner is still showing after "Return"');
        return { player: now };
      }, { place: PLACE }),
      key: '/',
      wait: 500,
    },
    {
      name: 'search, action 1: the screw is looked up (its row says which step fits it); Enter chooses it',
      eval: ju(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const { screw, screwStep } = window.__values;
        const dialog = document.querySelector('dialog[open]');
        if (!t.need(!!dialog && dialog.id === 'find-dialog' && u.focusName() === 'part-search', 'the / key did not open Find with the keyboard in the search box (it is on ' + u.focusName() + ')')) return null;
        const box = document.getElementById('part-search');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(box, screw);
        box.dispatchEvent(new Event('input', { bubbles: true }));
        await t.sleep(300);
        const rows = [...dialog.querySelectorAll('.part-row')];
        t.need(rows.length >= 1 && rows[0].dataset.part === screw, 'searching for the screw\'s id gives ' + rows.length + ' rows, the first being ' + rows[0]?.dataset.part);
        t.need(rows[0].innerText.includes('Step ' + screwStep), 'the row does not say which step fits the screw: ' + rows[0].innerText.replace(/\n/g, ' | '));
        u.faults('Find');
        return { rows: rows.length, row: rows[0]?.innerText.replace(/\n/g, ' | ') };
      }, picks),
      key: 'Enter',
      wait: 700,
      shot: 'u09-screw-chosen-in-find',
    },
    {
      name: 'the screw is selected, Find is closed, the keyboard is on "Show where it goes"; action 2: Enter',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const { screw, screwStep, place } = window.__values;
        t.need(!document.querySelector('dialog[open]'), 'Find is still open');
        t.need(g.selected() === screw, 'Enter in the search box selected ' + g.selected());
        t.need(u.focusName() === 'where-button', 'the keyboard is on ' + u.focusName() + ', not on "Show where it goes"');
        const line = u.text('#where-line');
        t.need(line.startsWith(screwStep < place ? 'Fitted in step ' + screwStep + ':' : 'Not fitted yet. Goes in at step ' + screwStep + ':'), 'the card says "' + line + '"');
        t.need(!!t.ring() === screwStep <= place, 'the ring on the screw is ' + (t.ring() ? '' : 'not ') + 'showing although the screw is ' + (screwStep <= place ? '' : 'not ') + 'in the picture');
        u.faults('a screw selected while building');
        return { selected: g.selected(), line };
      }, { ...picks, place: PLACE }),
      key: 'Enter',
      wait: 700,
    },
    {
      name: 'two actions from search: the step that fits the screw is on screen as a look, the screw is selected and ringed; / opens Find again',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const { screw, screwStep, place } = window.__values;
        await g.walk.settled();
        await t.settle(8000, 400);
        const now = u.arrived(screwStep, '"Show where it goes" for a screw', { focus: 'step' });
        t.need(now.peek === (screwStep !== place) && now.place === place, 'the saved place moved: ' + JSON.stringify(now));
        t.need(g.selected() === screw, 'the screw is no longer selected: ' + g.selected());
        t.markerOn(screw, 'the screw, where it goes');
        t.need(u.text('#where-line').startsWith('Goes in at step ' + screwStep + ':'), 'on its own step the card says "' + u.text('#where-line') + '"');
        u.faults('"Show where it goes" for a screw');
        return { player: now, line: u.text('#where-line') };
      }, { ...picks, place: PLACE }),
      key: '/',
      wait: 500,
      shot: 'u10-where-the-screw-goes',
    },
    {
      name: 'search, action 1, for a part that arrives fitted; Enter chooses it',
      eval: ju(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const { base } = window.__values;
        const dialog = document.querySelector('dialog[open]');
        if (!t.need(!!dialog && dialog.id === 'find-dialog', 'the / key did not open Find again')) return null;
        const box = document.getElementById('part-search');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(box, base);
        box.dispatchEvent(new Event('input', { bubbles: true }));
        await t.sleep(300);
        const rows = [...dialog.querySelectorAll('.part-row')];
        t.need(rows.length >= 1 && rows[0].dataset.part === base && rows[0].innerText.includes('Fitted from the start'), 'the row of a part that arrives fitted reads ' + rows[0]?.innerText.replace(/\n/g, ' | '));
        u.keep('view', window.__guide.walk.player());
        return { row: rows[0]?.innerText.replace(/\n/g, ' | ') };
      }, picks),
      key: ['Enter', 'Enter'],
      wait: 900,
    },
    {
      name: 'two actions from search for a part that arrives fitted: it is selected and framed where it sits; the step does not change',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const { base } = window.__values;
        await t.settle(8000, 400);
        const before = u.kept('view');
        const now = g.walk.player();
        t.need(now.n === before.n && now.place === before.place, 'showing where a part that arrives fitted goes changed the step: ' + JSON.stringify(now));
        t.need(g.selected() === base, 'the part is not selected: ' + g.selected());
        t.need(u.text('#where-line') === 'Already fitted when the kit arrives.', 'the card says "' + u.text('#where-line') + '"');
        t.need(g.walk.said().slice(-1)[0].endsWith('is already fitted when the kit arrives.'), 'the page said "' + g.walk.said().slice(-1)[0] + '"');
        t.markerOn(base, 'a part that arrives fitted');
        g.select(null);
        await t.settle(8000, 400);
        return { player: now, said: g.walk.said().slice(-1)[0] };
      }, picks),
      wait: 200,
    },
    {
      name: `a real click, action 1: step ${picks.clickStep} with its pieces waiting above the machine; one of them is clicked`,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__walkKit();
        const { clickStep } = window.__values;
        await g.walk.goTo(clickStep);
        g.walk.ack();
        await g.walk.settled();
        g.walk.seek(0);
        await t.settle(8000, 500);
        // The piece of this step that is highest on the picture: nothing of the machine is in front of it.
        const spots = k.stepParts[clickStep].map((id) => ({ id, spot: g.screenPos(id) })).filter((each) => each.spot && each.spot.visible && t.inFree(each.spot));
        spots.sort((a, b) => a.spot.y - b.spot.y);
        if (!t.need(spots.length > 0, 'no piece of step ' + clickStep + ' is in the picture at t = 0')) return null;
        window.__clickAt = { x: spots[0].spot.x, y: spots[0].spot.y };
        u.keep('clicked', spots[0].id);
        return { step: clickStep, piece: spots[0].id, at: window.__clickAt };
      }, picks),
      click: 'window.__clickAt',
      wait: 900,
    },
    {
      name: 'the click selected a piece of that step; action 2: a real click on "Show where it goes"',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const { clickStep } = window.__values;
        const selected = g.selected();
        t.need(!!selected && g.walk.stepOf(selected) === clickStep, 'the click selected ' + selected + ' (fitted by step ' + (selected ? g.walk.stepOf(selected) : 'none') + '), not a piece of step ' + clickStep);
        const button = document.getElementById('where-button');
        if (!t.need(t.shown(button), 'the selected-part card has no "Show where it goes"')) return null;
        t.need(u.faultsOf(button).length === 0, '"Show where it goes": ' + u.faultsOf(button).join(', '));
        u.keep('clicked', selected);
        window.__clickAt = t.centre(button);
        return { selected, card: u.text('.details-head').slice(0, 160) };
      }, picks),
      click: 'window.__clickAt',
      wait: 900,
      shot: 'u11-where-a-clicked-piece-goes',
    },
    {
      name: 'two actions from a click: its step is on screen with the piece still selected; the K key opens Kit',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const { clickStep } = window.__values;
        await g.walk.settled();
        await t.settle(8000, 400);
        const now = u.arrived(clickStep, '"Show where it goes" for a clicked piece');
        t.need(g.selected() === u.kept('clicked'), 'the clicked piece is no longer selected: ' + g.selected());
        g.select(null);
        await t.settle(8000, 300);
        document.getElementById('step-next').focus();
        return { player: now };
      }, picks),
      key: 'k',
      wait: 500,
    },
    {
      name: 'Kit: one Tab stop; nothing chosen, so "Show where it goes" is unavailable with its reason; End, Enter (action 1), Tab, Enter (action 2)',
      eval: ju(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__walkKit();
        const dialog = document.querySelector('dialog[open]');
        if (!t.need(!!dialog && dialog.id === 'kit-dialog', 'the K key did not open Kit')) return null;
        const rows = [...dialog.querySelectorAll('.pick-row')];
        const names = Object.keys(k.guide.bindings).filter((key) => !key.startsWith('_'));
        t.need(rows.length === names.length && rows.every((row, i) => row.dataset.kit === names[i]), 'Kit lists ' + rows.length + ' rows; the guide has ' + names.length + ' names');
        t.need(rows.filter((row) => row.tabIndex === 0).length === 1, 'the kit list has ' + rows.filter((row) => row.tabIndex === 0).length + ' Tab stops, not one');
        const where = document.getElementById('kit-where');
        t.need(where.getAttribute('aria-disabled') === 'true' && u.text('#' + where.getAttribute('aria-describedby')) === 'Choose a row first.', 'with no row chosen the button is not marked unavailable with "Choose a row first."');
        // What each row says, against the guide file: how many, the name, the part number, the step, and the total for a shared part number.
        const totals = {};
        for (const key of names) if (k.guide.bindings[key].pn) totals[k.guide.bindings[key].pn] = (totals[k.guide.bindings[key].pn] ?? 0) + (k.guide.bindings[key].pieces?.length ?? k.guide.bindings[key].noShape.qty);
        const wrong = rows.filter((row, i) => {
          const binding = k.guide.bindings[names[i]];
          const qty = binding.pieces?.length ?? binding.noShape.qty;
          const text = row.innerText;
          return !text.includes(binding.name) || !text.includes(String(qty)) || (binding.pn && !text.includes(binding.pn)) || (binding.pn && totals[binding.pn] > qty && !text.includes(totals[binding.pn] + ' in all')) || !/(Step \d+|Already fitted|Used in step \d+)/.test(text);
        });
        t.need(wrong.length === 0, 'kit rows that do not say how many, what, which part number and which step: ' + wrong.map((row) => row.innerText.replace(/\n/g, ' | ')).join(' || '));
        u.faults('Kit');
        return { rows: rows.length, last: rows[rows.length - 1].innerText.replace(/\n/g, ' | ') };
      }),
      key: ['End', 'Enter', 'Tab', 'Enter'],
      wait: 800,
      shot: 'u12-from-the-kit-list',
    },
    {
      name: 'two actions from Kit: the step that fits the last row of the kit is on screen; K, Home, Enter, Tab, Enter does the same for a row that arrives fitted',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__walkKit();
        const { lastKit } = window.__values;
        await g.walk.settled();
        await t.settle(8000, 400);
        t.need(!document.querySelector('dialog[open]'), 'Kit is still open');
        const step = k.guide.steps.findIndex((each) => each.items.some((item) => item.use === lastKit)) + 1;
        const now = u.arrived(step, '"Show where it goes" from Kit', { focus: 'step' });
        const selected = g.selected();
        t.need(!!selected && g.walk.stepOf(selected) === step, 'the piece selected from Kit is ' + selected);
        u.keep('view', now);
        return { row: lastKit, player: now, selected };
      }, { lastKit }),
      key: ['k', 'Home', 'Enter', 'Tab', 'Enter'],
      wait: 900,
    },
    {
      name: 'from Kit, a row that arrives fitted: its part is selected and framed where it sits, the step does not change',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const { firstKit } = window.__values;
        await t.settle(8000, 400);
        t.need(!document.querySelector('dialog[open]'), 'Kit is still open');
        const before = u.kept('view');
        const now = g.walk.player();
        t.need(now.n === before.n, 'the step changed: ' + JSON.stringify(now));
        const selected = g.selected();
        t.need(!!selected && g.walk.stepOf(selected) === 0, 'the part selected from the row "' + firstKit + '" is ' + selected);
        t.need(u.text('#where-line') === 'Already fitted when the kit arrives.', 'the card says "' + u.text('#where-line') + '"');
        g.select(null);
        await t.settle(8000, 300);
        return { row: firstKit, selected };
      }, { firstKit }),
      wait: 200,
    },
    {
      name: `a part that is not in the picture yet (fitted by step ${picks.lateStep}), chosen in Find on an earlier step: no ring, the view does not move, the card says where it goes`,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const { late, lateStep } = window.__values;
        const at = Math.max(1, Math.min(3, lateStep - 1));
        await g.walk.goTo(at);
        g.walk.ack();
        await g.walk.settled();
        await t.settle(8000, 500);
        const view = JSON.stringify(g.viewpoint());
        document.getElementById('find-open').click();
        await t.sleep(400);
        const box = document.getElementById('part-search');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(box, late);
        box.dispatchEvent(new Event('input', { bubbles: true }));
        await t.sleep(300);
        const row = document.querySelector('dialog[open] .part-row');
        t.need(!!row && row.dataset.part === late, 'Find does not list the part: ' + row?.dataset.part);
        row.click();
        await t.sleep(500);
        await t.settle(8000, 400);
        t.need(g.selected() === late, 'the part is not selected: ' + g.selected());
        t.need(t.ring() === null, 'a part that is not drawn yet has a ring: ' + JSON.stringify(t.ring()));
        t.need(JSON.stringify(g.viewpoint()) === view, 'selecting a part that is not drawn moved the view from ' + view + ' to ' + JSON.stringify(g.viewpoint()));
        t.need(g.ghosted().length === 0, g.ghosted().length + ' parts are faded for a part that is not drawn');
        t.need(u.text('#where-line').startsWith('Not fitted yet. Goes in at step ' + lateStep + ':'), 'the card says "' + u.text('#where-line') + '"');
        t.need(document.querySelector('.details').dataset.waiting === 'true' && t.shown(document.getElementById('where-button')), 'the card has no "Show where it goes" for a part that is not fitted yet');
        t.need(u.focusName() === 'where-button', 'the keyboard is on ' + u.focusName());
        u.faults('a part that is not fitted yet, selected');
        const drawn = await t.idle('a part that is not fitted yet, selected', 1000);
        return { on: at, selected: g.selected(), line: u.text('#where-line'), framesAtRest: drawn };
      }, picks),
      wait: 200,
      shot: 'u13-not-fitted-yet',
    },
    {
      name: 'every cable step names both connectors in the card, in different words, with the A and B marks',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__walkKit();
        g.select(null);
        const rows = [];
        for (let n = 1; n <= k.count; n++) {
          const cables = k.guide.steps[n - 1].items.filter((item) => item.cable);
          if (cables.length === 0) continue;
          await g.walk.goTo(n);
          g.walk.ack();
          const from = [...u.card().querySelectorAll('[data-end="from"]')].map((dd) => dd.innerText.trim());
          const to = [...u.card().querySelectorAll('[data-end="to"]')].map((dd) => dd.innerText.trim());
          t.need(from.length === cables.length && to.length === cables.length, 'step ' + n + ' has ' + cables.length + ' cable(s) and its card ' + from.length + ' "From" and ' + to.length + ' "To" lines');
          cables.forEach((item, i) => {
            const wantFrom = k.guide.bindings[item.cable.from.on].name + ', ' + item.cable.from.label;
            const wantTo = k.guide.bindings[item.cable.to.on].name + ', ' + item.cable.to.label;
            t.need(from[i] === wantFrom && to[i] === wantTo && from[i] !== to[i], 'step ' + n + ', cable ' + (i + 1) + ': the card says "' + from[i] + '" and "' + to[i] + '"; the guide file gives "' + wantFrom + '" and "' + wantTo + '"');
          });
          t.need(u.card().querySelectorAll('.end-mark[data-end="a"]').length === cables.length && u.card().querySelectorAll('.end-mark[data-end="b"]').length === cables.length, 'step ' + n + ': the A and B marks are missing from the card');
          rows.push({ n, from, to });
        }
        t.need(rows.length > 0, 'the guide has no cable step to check');
        return rows;
      }),
      wait: 200,
      shot: 'u14-a-cable-step',
    },
  );
  // When the page says it is at rest (walk.settled()), nothing more is drawn. A second look at what
  // stands in the way of a selected part, or of the step's pieces, is made a moment after the picture
  // stops, and fades parts: settled() has to wait for that look and for what it starts.
  ui.push({
    name: 'at rest means at rest: once settled() answers nothing more is drawn (a part selected while building, "Show where it goes" with a part selected, a step chosen with a part selected)',
    eval: ju(async () => {
      const g = window.__guide;
      const t = await window.__setup();
      const k = await window.__walkKit();
      const { late, lateStep, screw, screwStep, place } = window.__values;
      const rows = [];
      const rest = async (label) => {
        await g.walk.settled();
        const before = g.frames();
        await t.sleep(1200);
        const drawn = g.frames() - before;
        t.need(drawn === 0, label + ': ' + drawn + ' frame(s) were drawn in the 1.2 s after settled() said the page was at rest');
        rows.push(label + ': ' + drawn);
      };
      g.select(null);
      await g.walk.start(place);
      g.walk.ack();
      await rest('Start at step ' + place);
      // A part selected while building: the camera goes to it, and what stands in its way fades.
      for (const id of [k.stepParts[place][0], screw]) {
        g.select(id);
        await rest('a part selected while building (' + id.split('/').pop() + ')');
      }
      // "Show where it goes" with a part selected: to a late step, and back to an early one.
      await g.walk.where(late);
      await rest('"Show where it goes" to step ' + lateStep + ' with its part selected');
      await g.walk.where(screw);
      await rest('"Show where it goes" to step ' + screwStep + ' with its part selected');
      // A step chosen in the list while a part is selected (the selection is cleared by the change of step).
      await g.walk.goTo(lateStep);
      await rest('step ' + lateStep + ' chosen from the list');
      g.select(k.stepParts[lateStep][0]);
      await rest('a piece of step ' + lateStep + ' selected');
      g.select(null);
      await rest('the selection cleared');
      await g.walk.start(place);
      await g.walk.settled();
      return rows;
    }, { ...picks, place: PLACE }),
    wait: 200,
  });
  // Nothing is drawn while nothing is happening, on every step (in two halves, to keep each check short).
  for (const [from, to] of [[1, Math.ceil(count / 2)], [Math.ceil(count / 2) + 1, count + 1]]) {
    ui.push({
      name: `steps ${from} to ${to > count ? 'the finished card' : to}: nothing is drawn at rest`,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const drawn = {};
        for (let n = window.__values.from; n <= window.__values.to; n++) {
          await g.walk.goTo(n);
          g.walk.ack();
          await g.walk.settled();
          await t.settle(8000, 400);
          drawn[n] = await t.idle('step ' + n + ', at rest in the player', 700);
        }
        return drawn;
      }, { from, to }),
      wait: 100,
    });
  }
  ui.push(
    {
      name: 'the move buttons are opened and one of them is given the keyboard; a real Escape puts them away',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__walkKit();
        g.select(null);
        await g.walk.goTo(Math.min(5, k.count));
        await g.walk.settled();
        const toggle = document.querySelector('.pad-toggle');
        if (!t.need(t.shown(toggle), 'there is no "Move view" button while building')) return null;
        if (toggle.getAttribute('aria-expanded') !== 'true') toggle.click();
        await t.sleep(400);
        const move = t.button('Turn left', document.querySelector('.view-pad'));
        if (!t.need(t.shown(move), '"Move view" did not open the move buttons')) return null;
        move.focus();
        t.need(document.activeElement === move, 'a move button does not take the keyboard');
        u.watchKeys();
        window.__keys.notes = [];
        return { focus: u.nameOf(document.activeElement) };
      }),
      key: 'Escape',
      wait: 400,
    },
    {
      name: 'Escape put the move buttons away; the button that had the keyboard went with them, and the keyboard is on "Move view"',
      eval: ju(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        t.need(!document.querySelector('.view-pad'), 'Escape did not put the move buttons away');
        const active = document.activeElement;
        t.need(!!active && active.classList.contains('pad-toggle') && active.getAttribute('aria-expanded') === 'false', 'after Escape the keyboard is on ' + u.focusName() + ', not on "Move view"');
        u.keysChecked('Escape with the keyboard on a move button');
        await t.settle(8000, 400);
        return { focus: u.nameOf(active) };
      }),
      wait: 200,
    },
    {
      name: '"Leave the steps" (in More) goes back to "Look around": every part drawn, the button to continue has the keyboard, the address names no step',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__walkKit();
        await g.walk.goTo(Math.min(5, k.count));
        await g.walk.settled();
        document.getElementById('more-open').click();
        await t.sleep(400);
        t.need(document.querySelector('dialog[open]')?.id === 'more-dialog', 'More did not open');
        u.faults('More');
        document.getElementById('leave-steps').click();
        await t.sleep(600);
        await g.walk.settled();
        await t.settle(8000, 500);
        const now = g.walk.player();
        t.need(now.mode === 'look' && g.walk.state().mode === 'look', 'the page is still building: ' + JSON.stringify(now));
        t.need(g.walk.shown() === t.parts.length, 'after leaving, ' + g.walk.shown() + ' of ' + t.parts.length + ' parts are drawn');
        t.need(location.hash.indexOf('?s=') < 0, 'the address still names a step: ' + location.hash);
        t.need(u.focusName() === 'build-open' && /^Continue at step \d+$/.test(u.text('#build-open')), 'the keyboard is on ' + u.focusName() + ' and the button reads "' + u.text('#build-open') + '"');
        t.need(!!document.getElementById('blow-apart') && !document.getElementById('step-scrub'), 'the blow-up control is not back in the dock');
        const drawn = await t.idle('after leaving the steps', 1000);
        return { player: now, button: u.text('#build-open'), framesAtRest: drawn };
      }),
      wait: 200,
      shot: 'u15-left-the-steps',
    },
    { name: 'verdict', eval: js(verdict) },
  );

  // =============================================================================================
  // walk-links
  // =============================================================================================
  const LINK = Math.min(7, count);
  const NAMED = Math.min(5, count);
  const links = [
    fresh({ query: '?q=low', step: '?s=' + LINK }),
    {
      name: `a cold link to step ${LINK}: the page opens straight at it, with no blow-up; with no place saved, the link sets the place`,
      reload: true,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__walkKit();
        const { n } = window.__values;
        await g.walk.ready;
        t.need(g.autoplay() === 'off' && g.exploded() === 0, 'a link to a step still let the blow-up play: auto-play is "' + g.autoplay() + '" at ' + g.exploded());
        const early = g.walk.player();
        t.need(early.mode === 'build' && early.n === n, 'the page did not open at step ' + n + ': ' + JSON.stringify(early));
        await g.walk.settled();
        await t.settle(8000, 500);
        const now = u.arrived(n, 'a cold link to step ' + n, { held: false });
        t.need(now.place === n && !now.peek && now.notice === null, 'the link did not become the place: ' + JSON.stringify(now));
        t.need(now.t === 1 && g.walk.poseKey() === g.walk.expectedPoseKey(n, 1), 'the step did not play to its end, or the picture is not the pose of step ' + n + ' in place');
        t.need(g.walk.shown() === k.shownAt(n), g.walk.shown() + ' parts are drawn; step ' + n + ' shows ' + k.shownAt(n));
        t.need(location.hash.endsWith('?s=' + n) && JSON.stringify(g.walk.resume()) === JSON.stringify({ stepId: k.guide.steps[n - 1].id, n }), 'the address is ' + location.hash + ' and the saved place ' + JSON.stringify(g.walk.resume()));
        t.need(!document.querySelector('.peek'), 'a banner is showing: ' + u.text('.peek'));
        u.faults('a cold link');
        const drawn = await t.idle('a cold link, at rest', 1000);
        return { player: now, autoplay: g.autoplay(), shown: g.walk.shown(), framesAtRest: drawn };
      }, { n: LINK }),
      wait: 200,
      shot: 'l01-cold-link',
    },
    {
      name: 'the address is changed to a step number that does not exist',
      eval: js(async () => {
        const t = await window.__setup();
        history.replaceState(null, '', '?q=low#/g/' + t.picks.guide + '?s=40');
        return location.hash;
      }),
    },
    {
      name: `a link to step 40 shows the last step and says so; the place saved before stays (it is a look)`,
      reload: true,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__walkKit();
        await g.walk.ready;
        await g.walk.settled();
        await t.settle(8000, 500);
        const now = u.arrived(k.count, 'a link to step 40');
        const notice = 'This guide has ' + k.count + ' steps, so there is no step 40. This is step ' + k.count + ', the last one.';
        t.need(now.notice === notice && u.text('.peek-notice') === notice, 'the page says "' + u.text('.peek-notice') + '"');
        t.need(now.peek && now.place === window.__values.place && g.walk.resume().n === window.__values.place, 'the link moved the saved place: ' + JSON.stringify(now));
        t.need(location.hash.endsWith('?s=' + k.count), 'the address was not put right: ' + location.hash);
        u.faults('a link out of range');
        return { player: now };
      }, { place: LINK }),
      wait: 200,
      shot: 'l02-link-out-of-range',
    },
    {
      name: `the address is changed by hand to "?s=${facts[NAMED - 1].id}", with no reload: the step changes and the model is not loaded again`,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const { id, n } = window.__values;
        window.__sameVisit = true;
        const loadMs = g.stats().loadMs;
        location.hash = '#/g/' + t.picks.guide + '?s=' + id;
        await t.sleep(400);
        g.walk.ack();
        await g.walk.settled();
        await t.settle(8000, 500);
        const now = u.arrived(n, 'a link by step name');
        t.need(window.__sameVisit === true && g.stats().loadMs === loadMs, 'changing the step in the address loaded the page or the model again');
        t.need(now.notice === null && now.peek, 'a link by name: ' + JSON.stringify(now));
        t.need(location.hash.endsWith('?s=' + n), 'the address was not rewritten with the step number: ' + location.hash);
        // A name that is not in the guide: step 1, and the page says so.
        location.hash = '#/g/' + t.picks.guide + '?s=no-such-step';
        await t.sleep(400);
        const lost = g.walk.player();
        t.need(lost.n === 1 && lost.notice === 'The link names a step ("no-such-step") that is not in this guide. This is step 1.', 'an unknown step name: ' + JSON.stringify(lost));
        // "done" is the finished card.
        location.hash = '#/g/' + t.picks.guide + '?s=done';
        await t.sleep(400);
        const done = g.walk.player();
        t.need(done.n === window.__values.count + 1, '"?s=done": ' + JSON.stringify(done));
        return { byName: now, unknown: lost.notice, done: done.n };
      }, { id: facts[NAMED - 1].id, n: NAMED, count }),
      wait: 200,
    },
    {
      name: 'the browser\'s Back button leaves the steps (entering them added one history entry)',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        g.walk.leave();
        await t.sleep(500);
        t.need(g.walk.player().mode === 'look' && location.hash.indexOf('?s=') < 0, 'leaving did not clear the address: ' + location.hash);
        const before = history.length;
        document.getElementById('build-open').click();
        await t.sleep(300);
        document.getElementById('start-first').click();
        await t.sleep(600);
        t.need(g.walk.player().mode === 'build' && history.length === before + 1, 'starting added ' + (history.length - before) + ' history entries');
        history.back();
        await t.sleep(800);
        const now = g.walk.player();
        t.need(now.mode === 'look' && location.hash.indexOf('?s=') < 0, 'the Back button did not leave the steps: ' + JSON.stringify(now) + ' ' + location.hash);
        t.need(u.focusName() === 'build-open', 'after the Back button the keyboard is on ' + u.focusName() + ', not on the button that leads back into the steps');
        // The same with one of the lists open. Steps, Kit, Find and More belong to the steps: when the
        // page leaves the steps they close with them, and do not stay open over "Look around".
        const closed = {};
        for (const id of ['steps-open', 'kit-open', 'find-open', 'more-open']) {
          document.getElementById('build-open').click();
          await t.sleep(300);
          document.getElementById('start-first').click();
          await t.sleep(600);
          if (!t.need(g.walk.player().mode === 'build' && !!document.getElementById(id), 'the steps could not be started again to open #' + id)) continue;
          document.getElementById(id).click();
          await t.sleep(400);
          const open = document.querySelector('dialog[open]')?.id ?? null;
          if (!t.need(!!open && open !== 'start-dialog', '#' + id + ' opened no dialog')) continue;
          history.back();
          await t.sleep(800);
          const after = g.walk.player();
          const still = [...document.querySelectorAll('dialog[open]')].map((dialog) => dialog.id);
          t.need(after.mode === 'look' && location.hash.indexOf('?s=') < 0, 'the Back button with ' + open + ' open did not leave the steps: ' + JSON.stringify(after) + ' ' + location.hash);
          t.need(still.length === 0, 'the Back button left the steps but ' + still.join(', ') + ' is still open over "Look around"');
          t.need(u.focusName() === 'build-open', 'after the Back button with ' + open + ' open the keyboard is on ' + u.focusName() + ', not on the button that leads back into the steps');
          closed[open] = still.length === 0;
        }
        t.need(Object.keys(closed).length === 4, 'the Back button was tried with ' + Object.keys(closed).length + ' of the 4 dialogs open');
        await t.settle(8000, 500);
        u.faults('Look around, after the Back button with a list open');
        return { player: now, address: location.hash, closedWithTheSteps: closed };
      }),
      wait: 200,
    },
    {
      name: `"Share this step" on step ${LINK}: the link in a box that can be selected; opened from this computer, no code is drawn and the page says why`,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const { n } = window.__values;
        await g.walk.start(n);
        await t.settle(8000, 400);
        document.getElementById('more-open').click();
        await t.sleep(400);
        document.getElementById('share-open').click();
        await t.sleep(700);
        const box = document.getElementById('share-link');
        t.need(!!box && box.readOnly && box.value === g.walk.link(n) && box.value.endsWith('#/g/' + t.picks.guide + '?s=' + n), 'the link in the box is ' + box?.value);
        t.need(document.querySelector('label[for="share-link"]')?.innerText.trim() === 'Link to step ' + n, 'the box is not named "Link to step ' + n + '"');
        t.need(u.text('#share-local') === 'This page is open from this computer only, so a phone cannot open the link.', 'opened from localhost the page says "' + u.text('#share-local') + '"');
        t.need(!document.querySelector('.share-code'), 'a code is drawn although the page is open from this computer only');
        t.need(t.shown(document.getElementById('share-copy')), 'there is no "Copy link" button');
        u.faults('Share this step');
        return { link: box?.value, local: u.text('#share-local') };
      }, { n: LINK }),
      wait: 200,
      shot: 'l03-share-from-this-computer',
    },
    {
      name: 'the address asks for the code to be drawn all the same (code=1, for checking how it looks)',
      eval: js(async () => {
        const t = await window.__setup();
        history.replaceState(null, '', '?q=low&code=1#/g/' + t.picks.guide + '?s=' + window.__values.n);
        return location.search + location.hash;
      }, { n: LINK }),
    },
  ];
  for (const [index, look] of ['studio', 'blueprint', 'night'].entries()) {
    links.push({
      name: `the code under "Share this step" in ${look}: black on white, a clear margin of 4 squares, at least 4 px a square, with its words`,
      ...(index === 0 ? { reload: true } : {}),
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const { n, look } = window.__values;
        await g.walk.ready;
        await g.walk.settled();
        if (document.querySelector('dialog[open]')) document.querySelector('dialog[open] .dialog-head button').click();
        g.setLook(look);
        await t.sleep(500);
        document.getElementById('more-open').click();
        await t.sleep(400);
        if (!document.getElementById('share-box')) document.getElementById('share-open').click();
        const start = performance.now();
        while (!document.querySelector('.share-code') && performance.now() - start < 5000) await t.sleep(100);
        const code = document.querySelector('.share-code');
        if (!t.need(!!code, look + ': no code is drawn under "Share this step"')) return null;
        const size = Number(code.getAttribute('viewBox').split(' ')[2]);
        const r = code.getBoundingClientRect();
        t.need((size - 8 - 21) % 4 === 0 && size - 8 >= 21, look + ': the code is ' + (size - 8) + ' squares across, which no code is');
        t.need(Math.abs(r.width - r.height) < 0.5 && r.width / size >= 3.999, look + ': the code is drawn ' + t.round(r.width) + ' x ' + t.round(r.height) + ' px, ' + t.round(r.width / size) + ' px a square');
        const paper = getComputedStyle(code.querySelector('rect')).fill;
        const ink = getComputedStyle(code.querySelector('path')).fill;
        t.need(paper === 'rgb(255, 255, 255)' && ink === 'rgb(0, 0, 0)', look + ': the code is drawn in ' + ink + ' on ' + paper + ', not black on white');
        // Every dark square is inside the clear margin of 4 squares.
        const runs = [...code.querySelector('path').getAttribute('d').matchAll(/M(\d+) (\d+)h(\d+)/g)].map((m) => ({ x: +m[1], y: +m[2], w: +m[3] }));
        t.need(runs.length > 20 && runs.every((run) => run.x >= 4 && run.y >= 4 && run.x + run.w <= size - 4 && run.y + 1 <= size - 4), look + ': dark squares reach into the clear margin');
        // The three corner marks: a 7 x 7 ring starting at the margin.
        t.need(runs.some((run) => run.x === 4 && run.y === 4 && run.w === 7) && runs.some((run) => run.x === size - 11 && run.y === 4 && run.w === 7) && runs.some((run) => run.x === 4 && run.y === size - 11 && run.w === 7), look + ': the corner marks of the code are not where they belong');
        t.need(code.getAttribute('role') === 'img' && code.getAttribute('aria-label') === 'Code for step ' + n + '. The same link is in the box.', look + ': the code is described as "' + code.getAttribute('aria-label') + '"');
        t.need(document.getElementById('share-link').value.indexOf('code=1') < 0 && document.getElementById('share-link').value.endsWith('?s=' + n), look + ': the link in the box is ' + document.getElementById('share-link').value);
        t.need(!document.getElementById('share-local'), look + ': the page still says the link cannot be opened');
        code.scrollIntoView({ block: 'center' });
        const box = code.getBoundingClientRect();
        t.need(u.inWindow(box), look + ': the code does not fit in the window: ' + JSON.stringify(t.rect(code)));
        u.faults('Share this step, ' + look);
        return { look: g.look(), squares: size - 8, px: t.round(r.width), paper, ink };
      }, { n: LINK, look }),
      wait: 300,
      shot: 'l04-code-' + look,
    });
  }
  links.push(
    {
      name: 'back to the Studio look and an address with no step',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        if (document.querySelector('dialog[open]')) document.querySelector('dialog[open] .dialog-head button').click();
        g.setLook('studio');
        await t.sleep(300);
        // A box is ticked on the step that is the place: it must be there again after the reload.
        const box = document.querySelector('.step-checks input');
        if (box && !box.checked) box.click();
        await t.sleep(200);
        history.replaceState(null, '', '?q=low#/g/' + t.picks.guide);
        return { place: g.walk.resume(), ticked: !!box && box.checked };
      }),
    },
    {
      name: `reload with no step in the address: "Look around", and the button reads "Continue at step ${LINK}"; real keys Tab, Tab, Enter, Enter`,
      reload: true,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        await g.walk.ready;
        const now = g.walk.player();
        t.need(now.mode === 'look' && now.place === window.__values.n, 'after a reload the page is at ' + JSON.stringify(now) + ': it must never jump to the saved place by itself');
        t.need(u.text('#build-open') === 'Continue at step ' + window.__values.n, 'the button reads "' + u.text('#build-open') + '"');
        return { player: now, button: u.text('#build-open') };
      }, { n: LINK }),
      key: ['Tab', 'Tab', 'Enter'],
      wait: 600,
      shot: 'l05-continue',
    },
    {
      name: `the start card offers "Continue at step ${LINK}" with the step's title, and has the keyboard on it; Enter continues`,
      eval: ju(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__walkKit();
        const { n } = window.__values;
        t.need(document.querySelector('dialog[open]')?.id === 'start-dialog', 'the start card did not open');
        t.need(u.focusName() === 'start-continue' && u.text('#start-continue') === 'Continue at step ' + n + ': ' + k.guide.steps[n - 1].title, 'the keyboard is on ' + u.focusName() + ', which reads "' + u.text('#' + u.focusName()) + '"');
        t.need(t.shown(document.getElementById('start-first')), '"Start at step 1" is not offered beside "Continue"');
        u.faults('the start card with "Continue"');
        return { focus: u.focusName(), words: u.text('#start-continue') };
      }, { n: LINK }),
      key: 'Enter',
      wait: 800,
    },
    {
      name: `resumed at step ${LINK}; the tick box ticked before the reload is still ticked`,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        await g.walk.settled();
        await t.settle(8000, 400);
        const now = u.arrived(window.__values.n, 'after "Continue"', { focus: 'step' });
        t.need(now.place === window.__values.n && !now.peek, 'after "Continue": ' + JSON.stringify(now));
        const boxes = [...document.querySelectorAll('.step-checks input')].map((box) => box.checked);
        t.need(boxes.length === 0 || boxes[0] === true, 'the tick box was not remembered: ' + JSON.stringify(boxes));
        return { player: now, ticked: boxes };
      }, { n: LINK }),
      wait: 200,
    },
    {
      name: 'the device asks for reduced motion: Next draws a handful of frames, the step rests at t = 0 and the play button reads "Show in place"',
      media: { 'prefers-reduced-motion': 'reduce' },
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__walkKit();
        await t.sleep(300);
        await t.settle(8000, 400);
        // A step ahead that moves and has no warning left to read.
        const read = new Set(JSON.parse(sessionStorage.getItem('ag-acks:' + t.picks.guide) ?? '[]'));
        let n = g.walk.player().n;
        const frames = g.frames();
        await g.walk.next();
        n += 1;
        await t.settle(8000, 400);
        const drawn = g.frames() - frames;
        const row = g.walk.steps()[n - 1];
        const held = row.gates.some((key) => !read.has(key));
        const now = u.arrived(n, 'Next under reduced motion', { held });
        t.need(drawn > 0 && drawn <= 12, 'Next under reduced motion drew ' + drawn + ' frames; a handful is expected (a jump, not a flight)');
        if (row.ms > 0 && !held) {
          t.need(now.t === 0 && !now.playing, 'under reduced motion the step did not rest at t = 0: ' + JSON.stringify(now));
          t.need(u.text('#step-play') === 'Show in place', 'the play button reads "' + u.text('#step-play') + '"');
          t.need(g.walk.poseKey() === g.walk.expectedPoseKey(n, 0), 'the picture is not the step with its pieces out');
          document.getElementById('step-play').click();
          await t.sleep(300);
          await t.settle(8000, 400);
          const shown = g.walk.player();
          t.need(shown.t === 1 && u.text('#step-play') === 'Show out' && g.walk.poseKey() === g.walk.expectedPoseKey(n, 1), '"Show in place" did not put the pieces in place: ' + JSON.stringify(shown) + ', the button reads "' + u.text('#step-play') + '"');
          // Nothing played, so nothing else tells a screen reader that the picture changed: it is said.
          const live = () => document.getElementById('player-live').textContent.trim();
          const last = () => g.walk.said().slice(-1)[0];
          t.need(last() === 'Step ' + n + ' is in place.' && live() === last(), 'after "Show in place" the page said "' + last() + '" and the live region reads "' + live() + '"');
          document.getElementById('step-play').click();
          await t.sleep(300);
          t.need(g.walk.player().t === 0 && u.text('#step-play') === 'Show in place', '"Show out" did not take the pieces out again');
          t.need(last() === 'Step ' + n + ' is shown with its parts out.' && live() === last(), 'after "Show out" the page said "' + last() + '" and the live region reads "' + live() + '"');
        } else t.skip('reduced motion: step ' + n + ' does not move or is held, so "Show in place" was not seen there');
        const idle = await t.idle('reduced motion, at rest', 800);
        return { n, framesForNext: drawn, player: g.walk.player(), button: u.text('#step-play'), framesAtRest: idle };
      }),
      wait: 200,
      shot: 'l06-reduced-motion',
    },
    {
      name: 'normal motion again; the page\'s own "Reduce motion" (in More) does the same, and is remembered',
      media: {},
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        await t.sleep(300);
        // With the device's setting off again, Next plays.
        await g.walk.next();
        await t.settle(8000, 400);
        let now = g.walk.player();
        const moved = g.walk.steps()[now.n - 1].ms > 0;
        if (moved && !now.held) t.need(now.t === 1 && u.text('#step-play') === 'Replay', 'with normal motion the step did not play to its end: ' + JSON.stringify(now));
        document.getElementById('more-open').click();
        await t.sleep(400);
        const box = document.getElementById('reduce-motion');
        t.need(!!box && !box.checked && box.closest('label').innerText.includes('Reduce motion'), 'More has no "Reduce motion" tick box, or it is already ticked');
        box.click();
        await t.sleep(200);
        t.need(localStorage.getItem('ag-reduce-motion') === '1', '"Reduce motion" was not remembered');
        document.querySelector('dialog[open] .dialog-head button').click();
        await t.sleep(300);
        const frames = g.frames();
        await g.walk.back();
        await t.settle(8000, 400);
        const drawn = g.frames() - frames;
        now = g.walk.player();
        const row = g.walk.steps()[now.n - 1];
        t.need(drawn > 0 && drawn <= 12, 'Back with "Reduce motion" on drew ' + drawn + ' frames');
        if (row.ms > 0 && !now.held) t.need(now.t === 0 && !now.playing && u.text('#step-play') === 'Show in place', 'with "Reduce motion" on: ' + JSON.stringify(now) + ', the play button reads "' + u.text('#step-play') + '"');
        // Switched off again, for whoever uses this browser profile next.
        document.getElementById('more-open').click();
        await t.sleep(400);
        document.getElementById('reduce-motion').click();
        await t.sleep(200);
        t.need(localStorage.getItem('ag-reduce-motion') === '0', '"Reduce motion" could not be switched off again');
        document.querySelector('dialog[open] .dialog-head button').click();
        await t.sleep(300);
        return { framesForBack: drawn, player: now, button: u.text('#step-play') };
      }),
      wait: 200,
    },
    {
      name: 'with normal motion: the step that takes longest is played again from the start; while it plays, a real Escape',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const rows = g.walk.steps();
        const n = rows.reduce((best, row) => (row.ms > rows[best - 1].ms ? row.n : best), 1);
        await g.walk.goTo(n);
        g.walk.ack();
        await g.walk.settled();
        await t.settle(8000, 400);
        t.need(g.walk.player().t === 1 && u.text('#step-play') === 'Replay', 'step ' + n + ' did not play to its end: ' + JSON.stringify(g.walk.player()));
        document.getElementById('step-play').focus();
        u.keep('paused', { n, said: g.walk.said().length });
        g.walk.toggle();
        await t.sleep(250);
        t.need(g.walk.player().playing && u.text('#step-play') === 'Pause', 'Replay did not start step ' + n + ' playing: ' + JSON.stringify(g.walk.player()));
        return { n, ms: rows[n - 1].ms };
      }),
      key: 'Escape',
      wait: 400,
    },
    {
      name: 'Escape stopped the step part of the way and the page said so; the play button pauses too, and says so',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const { n, said } = u.kept('paused');
        const live = () => document.getElementById('player-live').textContent.trim();
        const now = g.walk.player();
        t.need(now.n === n && !now.playing && now.t > 0 && now.t < 1, 'Escape did not stop the step part of the way: ' + JSON.stringify(now));
        t.need(u.text('#step-play') === 'Play', 'paused, the play button reads "' + u.text('#step-play') + '"');
        const words = g.walk.said().slice(said);
        t.need(words.length === 1 && words[0] === 'Step ' + n + ' is paused.' && live() === words[0], 'pausing with Escape: the page said ' + JSON.stringify(words) + ' and the live region reads "' + live() + '"');
        u.keyboard('after Escape while a step plays');
        // The play button: plays on from there, pressed again it pauses, and that is said as well.
        document.getElementById('step-play').click();
        await t.sleep(250);
        t.need(g.walk.player().playing, 'the play button did not play on from the pause');
        document.getElementById('step-play').click();
        await t.sleep(250);
        const again = g.walk.said().slice(said);
        t.need(!g.walk.player().playing && again.length === 2 && again[1] === 'Step ' + n + ' is paused.', 'pausing with the play button: the page said ' + JSON.stringify(again));
        // The same sentence twice in a row is still read twice: the live region's text differs by a space.
        t.need(live() === again[1] && document.getElementById('player-live').textContent !== words[0], 'the second "paused" would not be read again: the live region did not change');
        await g.walk.settled();
        const drawn = await t.idle('paused part of the way', 800);
        return { n, t: g.walk.player().t, said: again, framesAtRest: drawn };
      }),
      wait: 200,
    },
    {
      name: 'single keys can be switched off in More: N then does nothing; switched on again',
      eval: ju(async () => {
        const t = await window.__setup();
        document.getElementById('more-open').click();
        await t.sleep(400);
        const box = document.getElementById('single-keys');
        t.need(!!box && box.checked, 'More has no "Single-key shortcuts" tick box, or it starts switched off');
        box.click();
        await t.sleep(200);
        document.querySelector('dialog[open] .dialog-head button').click();
        await t.sleep(300);
        document.getElementById('step-back').focus();
        window.__before = window.__guide.walk.player().n;
        return { before: window.__before };
      }),
      key: ['n', 's', 'k'],
      wait: 300,
    },
    {
      name: 'with the single keys off, N, S and K did nothing; Tab and Enter still work',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        t.need(g.walk.player().n === window.__before && !document.querySelector('dialog[open]'), 'a single key still worked with the shortcuts switched off: step ' + g.walk.player().n + ', dialog ' + document.querySelector('dialog[open]')?.id);
        document.getElementById('more-open').click();
        await t.sleep(400);
        document.getElementById('single-keys').click();
        await t.sleep(200);
        document.querySelector('dialog[open] .dialog-head button').click();
        await t.sleep(300);
        t.need(localStorage.getItem('ag-single-keys') === '1', 'the single keys could not be switched on again');
        g.walk.leave();
        await t.settle(8000, 500);
        return { step: g.walk.player().n };
      }),
      wait: 200,
    },
    { name: 'verdict', eval: js(verdict) },
  );

  // =============================================================================================
  // walk-phone
  // =============================================================================================
  // At 375 x 812 the picture keeps at least half of the window, except on a step that has a
  // warning to read and a tool or a torque to keep in view: its card may take more, as much as
  // shows its warnings and the band with the tool and the torque, and the picture still keeps at
  // least 45% of the window. (Only while the sentence of Next at a warning shows, with "Skip this
  // step", may the card take up to 60%: see the step that taps Next there.)
  const tall = (n) => facts[n - 1].gates.length > 0 && ((guide.steps[n - 1].tools ?? []).length > 0 || (guide.steps[n - 1].torque ?? []).length > 0);
  const phoneStep = (from, to) => ({
    name: `phone: steps ${from} to ${to}: the picture keeps its share, every control is at least 44 px and inside the window, the warning, tool and torque show without scrolling, the way round and both connectors are in the card`,
    eval: ju(async () => {
      const g = window.__guide;
      const t = await window.__setup();
      const u = await window.__walkUi();
      const k = await window.__walkKit();
      const rows = [];
      for (let n = window.__values.from; n <= window.__values.to; n++) {
        if (g.walk.player().n !== n) await g.walk.next();
        await t.sleep(150);
        const label = 'phone, step ' + n;
        const step = k.guide.steps[n - 1];
        const now = u.arrived(n, label);
        const picture = u.picture();
        const least = window.__values.tall.includes(n) ? 0.45 : 0.5;
        t.need(picture.layout === 'stacked' && picture.share >= least, label + ': the picture keeps ' + Math.round(picture.share * 100) + '% of the window; at least ' + least * 100 + '% is expected');
        u.faults(label + (now.held ? ', held' : ''));
        const facts = u.keyFacts(label + (now.held ? ', held' : ''));
        const card = u.card();
        if (step.way) t.need(card.querySelector('[data-fact="way"] dd')?.innerText.trim() === step.way, label + ': "Which way round" is not in the card');
        const cables = step.items.filter((item) => item.cable).length;
        t.need(card.querySelectorAll('[data-end="from"]').length === cables && card.querySelectorAll('[data-end="to"]').length === cables, label + ': the card does not name both connectors of its ' + cables + ' cable(s)');
        t.need((step.checks ?? []).length === card.querySelectorAll('.step-checks input').length, label + ': the card has ' + card.querySelectorAll('.step-checks input').length + ' tick boxes; the guide has ' + (step.checks ?? []).length);
        rows.push([n, now.held ? 'held' : 'free', Math.round(picture.share * 100) + '%', JSON.stringify(facts)].join(' '));
        if (now.held) {
          g.walk.ack();
          await g.walk.settled();
          u.faults(label + ', after the warning');
          u.keyFacts(label + ', after the warning');
        }
      }
      return rows;
    }, { from, to, tall: facts.filter((step) => tall(step.n)).map((step) => step.n) }),
    wait: 200,
    shot: 'p-walk-step-' + String(to).padStart(2, '0'),
  });
  // A window size, the player on a step that is held for a warning when there is one left to read:
  // nothing is outside the window, under a panel or too small; with a part selected as well.
  const atSize = (size, shot, { reach = false, press = false } = {}) => ({
    name: `window ${size[0]} x ${size[1]}: no control of the player is outside the window, under another panel or smaller than 44 px; the same with a part selected${reach ? '; every control takes the keyboard and is then in sight' : ''}`,
    size,
    eval: ju(async () => {
      const g = window.__guide;
      const t = await window.__setup();
      const u = await window.__walkUi();
      const k = await window.__walkKit();
      await t.sleep(600);
      await t.settle(8000, 400);
      const label = 'the player';
      // The window has just changed shape (as when a phone is turned): the keyboard is still on
      // something in the page and in view, whatever the new layout did to the control that had it.
      const kept = u.keyboard(label + ', straight after the window changed to this size');
      g.select(null);
      // A step whose warning has not been read in this visit, if there is one left; else the first step.
      const read = new Set(JSON.parse(sessionStorage.getItem('ag-acks:' + t.picks.guide) ?? '[]'));
      const heldAt = k.guide.steps.findIndex((step) => (step.before ?? []).some((key) => k.guide.callouts[key].level === 'warning' && !read.has(key))) + 1;
      await g.walk.goTo(heldAt || 1);
      await t.sleep(300);
      await t.settle(8000, 400);
      const now = g.walk.player();
      const out = { step: now.n, held: now.held, layout: document.documentElement.dataset.steps, picture: u.picture(), keyboardAfterResize: kept };
      // Reached from the list: the keyboard is on the step's title when that can be seen, else on the card.
      out.keyboard = u.onStep(label + ' on step ' + now.n + ', reached from the list');
      out.keyboardOn = u.focusName();
      out.title = t.rect('#step-title');
      out.card = t.rect(u.card());
      u.faults(label + ' on step ' + now.n + (now.held ? ', held' : ''));
      if (innerHeight >= 360) out.cardStart = u.cardAtStart(label + ' on step ' + now.n);
      // The move buttons open: still nothing outside the window or under anything.
      const pad = [...document.querySelectorAll('button')].find((b) => b.classList.contains('pad-toggle') && t.shown(b));
      if (pad) {
        if (pad.getAttribute('aria-expanded') !== 'true') pad.click();
        await t.sleep(400);
        u.faults(label + ' with the move buttons open');
        out.pad = t.rect('.view-pad');
        document.querySelector('.pad-toggle').click();
        await t.sleep(300);
      } else t.need(false, label + ': there is no "Move view" button at ' + innerWidth + ' x ' + innerHeight);
      // A part of this step selected: the strip or card of the part joins the page.
      const piece = k.stepParts[now.n][0] ?? t.picks.lid;
      g.select(piece);
      await t.sleep(700);
      await t.settle(8000, 400);
      u.faults(label + ' with a part selected');
      t.need(t.shown(document.getElementById('where-button')), label + ' with a part selected: there is no "Show where it goes"');
      out.details = t.rect('.details');
      out.pictureWithPart = u.picture();
      if (window.__values.reach) out.reach = u.reachAll(label + ' with a part selected');
      g.select(null);
      await t.sleep(400);
      if (window.__values.reach) out.reachAgain = u.reachAll(label);
      // Each dialog in turn.
      for (const id of ['more-open']) {
        document.getElementById(id).click();
        await t.sleep(400);
        const dialog = document.querySelector('dialog[open]');
        if (t.need(!!dialog, label + ': #' + id + ' opened nothing')) {
          t.need(u.inWindow(dialog.getBoundingClientRect()), label + ': the dialog runs outside the window: ' + JSON.stringify(t.rect(dialog)));
          u.faults(label + ', ' + dialog.id);
          if (window.__values.reach) out.reachDialog = u.reachAll(label + ', ' + dialog.id);
          dialog.querySelector('.dialog-head button').click();
          await t.sleep(300);
        }
      }
      await t.settle(8000, 400);
      out.framesAtRest = await t.idle(label + ' at ' + innerWidth + ' x ' + innerHeight, 800);
      if (window.__values.press) {
        // The next thing is a real Enter on Next.
        document.getElementById('step-next').focus();
        u.keep('pressedFrom', g.walk.player());
      }
      return out;
    }, { reach, press }),
    ...(press ? { key: 'Enter' } : {}),
    wait: 400,
    ...(shot ? { shot } : {}),
  });
  // A short window with the panel at the side: the first step with a warning, a tool and a torque, as a
  // person first meets it. On arrival, and again after Next at the warning, the warning (with its button),
  // the tool and the torque are in view without scrolling; the keyboard is on the step.
  const firstTall = facts.find((step) => step.held && tall(step.n))?.n ?? 0;
  const warningAt = (size, shot) =>
    firstTall === 0
      ? []
      : [
          {
            name: 'the warnings read in this visit are forgotten; the address names no step',
            eval: js(async () => {
              const t = await window.__setup();
              sessionStorage.removeItem('ag-acks:' + t.picks.guide);
              history.replaceState(null, '', '?q=low#/g/' + t.picks.guide);
              return location.search + location.hash;
            }),
          },
          {
            name: `window ${size[0]} x ${size[1]}, a new load: step ${firstTall} on arrival, its warning unread: the warning with its button, the tool and the torque are in view without scrolling`,
            size,
            reload: true,
            eval: ju(async () => {
              const g = window.__guide;
              const t = await window.__setup();
              const u = await window.__walkUi();
              const n = window.__values.n;
              await g.walk.ready;
              await t.settle(8000, 500);
              await g.walk.start(n);
              await t.settle(8000, 400);
              const label = 'step ' + n + ' on arrival';
              const now = u.arrived(n, label, { held: true });
              t.need(document.documentElement.dataset.steps === 'side', label + ' (' + innerWidth + ' x ' + innerHeight + '): the panel is not at the side');
              const facts = u.keyFacts(label);
              t.need(!!facts && facts.warning >= 1 && facts.tool === 1 && facts.torque === 1, label + ': the card does not hold a warning, the tool and the torque: ' + JSON.stringify(facts));
              const button = u.card().querySelector('.callout[data-level="warning"] button');
              t.need(!!button && u.unseen(button) === null, label + ' (' + innerWidth + ' x ' + innerHeight + '): the button of the warning is ' + (button ? u.unseen(button) : 'not there'));
              const on = u.onStep(label);
              u.faults(label);
              // A phone held sideways: the dock is one row (the slider, "Frame this step" and "Move view" side by side), so the picture keeps its height.
              const dock = document.querySelector('.dock');
              const rows = new Set([...document.querySelectorAll('.dock button, .dock input')].filter(t.shown).map((element) => Math.round(element.getBoundingClientRect().bottom))).size;
              if (innerHeight <= 480) t.need(!!dock && rows === 1 && dock.getBoundingClientRect().height <= 72, label + ' (' + innerWidth + ' x ' + innerHeight + '): the dock takes ' + rows + ' row(s) and is ' + (dock ? Math.round(dock.getBoundingClientRect().height) : 0) + ' px tall; one row is expected in a short window');
              return { player: now, facts, keyboard: on, title: u.titleWhole(label), card: t.rect(u.card()), picture: u.picture(), dock: dock ? rows + ' row(s), ' + Math.round(dock.getBoundingClientRect().height) + ' px tall' : 'none', band: u.bandCutsNoLine(label) };
            }, { n: firstTall }),
            wait: 300,
            ...(shot ? { shot } : {}),
          },
          {
            name: `window ${size[0]} x ${size[1]}: step ${firstTall} after Next at the warning: the warning with its button, the tool and the torque are still in view, with the sentence and "Skip this step"`,
            eval: ju(async () => {
              const g = window.__guide;
              const t = await window.__setup();
              const u = await window.__walkUi();
              const n = window.__values.n;
              await g.walk.next();
              await t.settle(8000, 400);
              const label = 'step ' + n + ' after Next at the warning';
              const now = g.walk.player();
              t.need(now.n === n && now.nudged && now.held && now.t === 0, label + ' (' + innerWidth + ' x ' + innerHeight + '): ' + JSON.stringify(now));
              const facts = u.keyFacts(label);
              t.need(!!facts && facts.warning >= 1 && facts.tool === 1 && facts.torque === 1, label + ': the card does not hold a warning, the tool and the torque: ' + JSON.stringify(facts));
              const button = u.card().querySelector('.callout[data-level="warning"] button');
              t.need(!!button && u.unseen(button) === null, label + ' (' + innerWidth + ' x ' + innerHeight + '): the button of the warning is ' + (button ? u.unseen(button) : 'not there'));
              const skip = document.getElementById('step-skip');
              t.need(!!skip && u.unseen(skip) === null && u.unseen(document.getElementById('step-nudge')) === null, label + ' (' + innerWidth + ' x ' + innerHeight + '): "Skip this step" is ' + (skip ? u.unseen(skip) : 'not there') + '; the sentence is ' + u.unseen(document.getElementById('step-nudge')));
              t.need(document.activeElement?.classList.contains('callout-heading'), label + ': the keyboard is on ' + u.focusName() + ', not on the heading of the warning');
              u.keyboard(label);
              u.faults(label);
              return { player: now, facts, title: u.titleWhole(label), card: t.rect(u.card()), band: u.bandCutsNoLine(label) };
            }, { n: firstTall }),
            wait: 300,
            ...(shot ? { shot: shot + '-after-next' } : {}),
          },
          {
            // (A step of its own, after the still: the still above shows the page as Next left it.)
            name: `window ${size[0]} x ${size[1]}: step ${firstTall} is put back as it was before Next was pressed, for the checks that follow`,
            eval: ju(async () => {
              const g = window.__guide;
              const n = window.__values.n;
              await g.walk.goTo(n);
              const now = g.walk.player();
              return { player: now };
            }, { n: firstTall }),
            wait: 200,
          },
        ];
  // A small phone, down to 320 x 568 (the smallest that is promised), as a person first meets it: a new load
  // at that size, nothing read. On arrival at every step (by "Start") the whole title is in view as the first
  // line of the card, the card is not scrolled, and every warning with its button, the tool and the torque are
  // in view without scrolling. Every step is then looked at from the list, where the banner is on show as well:
  // the warnings, the tool and the torque are still all in view, and the title is whole or one line up, never
  // cut. The picture keeps a strip above the card (at least 80 px); how much it keeps is reported.
  const smallPhone = (size, shot) => [
    {
      name: 'the warnings read in this visit are forgotten; the address names no step',
      eval: js(async () => {
        const t = await window.__setup();
        sessionStorage.removeItem('ag-acks:' + t.picks.guide);
        history.replaceState(null, '', '?q=low#/g/' + t.picks.guide);
        return location.search + location.hash;
      }),
    },
    {
      name: `a small phone, ${size[0]} x ${size[1]}, a new load: step 1 on arrival by "Start", nothing read: the title, the warning with its button, the tool and the torque are in view`,
      size,
      reload: true,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        await g.walk.ready;
        await t.settle(8000, 500);
        await g.walk.start(1);
        await t.settle(8000, 400);
        const label = 'a small phone, step 1 on arrival';
        t.need(document.documentElement.dataset.steps === 'stacked', label + ' (' + innerWidth + ' x ' + innerHeight + '): the card is not under the picture');
        const now = u.arrived(1, label, { held: true });
        const facts = u.keyFacts(label);
        const title = u.titleWhole(label);
        const card = u.card();
        t.need(card.scrollTop === 0, label + ' (' + innerWidth + ' x ' + innerHeight + '): the card is scrolled down by ' + card.scrollTop + ' px on arrival');
        const button = card.querySelector('.callout[data-level="warning"] button');
        t.need(!!button && u.unseen(button) === null, label + ' (' + innerWidth + ' x ' + innerHeight + '): the button of the warning is ' + (button ? u.unseen(button) : 'not there'));
        t.need(document.activeElement && document.activeElement.id === 'step-title', label + ' (' + innerWidth + ' x ' + innerHeight + '): the keyboard is on ' + u.focusName() + ', not on the title');
        u.faults(label);
        const picture = u.picture();
        t.need(picture.height >= 80, label + ' (' + innerWidth + ' x ' + innerHeight + '): the picture keeps only ' + picture.height + ' px above the card');
        // The strip of picture can still be read. The tag that says the machine is seen from the rear is one line
        // of words when the picture is under 200 px tall, and does not lie over the board in hand; and no number
        // lies over another (numbers closer together than their own width stand off their holes on leaders).
        const at = label + ' (' + innerWidth + ' x ' + innerHeight + ')';
        const tag = document.querySelector('.bearing');
        const bearing = g.walk.bearing();
        let tagSays = null;
        if (t.need(!!bearing && bearing.end === 'rear' && !!tag && !tag.hidden, at + ': step 1 is seen from the rear and the tag that says so is not on show')) {
          const box = tag.getBoundingClientRect();
          tagSays = tag.innerText.trim().replace(/\s+/g, ' ') + ' (' + Math.round(box.width) + ' x ' + Math.round(box.height) + ' px)';
          if (picture.height < 200) t.need(box.height <= 30 && !t.shown(tag.querySelector('.bearing-way')) && tag.innerText.trim() === 'Seen from the rear', at + ': in a picture ' + picture.height + ' px tall the rear tag is ' + tagSays + ', not the one line "Seen from the rear"');
          // The board in hand on the picture: the middle of each of its parts (the board itself, its sockets, its rows
          // of memory slots), as the viewer reports them. The tag lies over none of them. (Not the outline of the board's
          // box on the canvas: seen at an angle its corners are empty, and in a strip those corners are the room there is.)
          const under = t.picks.declared.filter((id) => {
            const spot = g.screenPos(id);
            return !!spot && spot.x > box.left && spot.x < box.right && spot.y > box.top && spot.y < box.bottom;
          });
          if (picture.height < 200) t.need(under.length === 0, at + ': the rear tag (' + [box.left, box.top, box.right, box.bottom].map(Math.round).join(', ') + ') lies over the board in hand: over the middle of ' + under.map((id) => id.split('/').pop()).join(', '));
          tagSays += under.length > 0 ? ', over the board in hand' : ', clear of the middles of the board in hand and its parts';
          // ...and judged by the outline of the pieces in hand on the canvas, not by their middles: nowhere under the tag
          // (looked at every 2 px) is a piece of this step (the board, its parts, a screw waiting over its hole) the first
          // thing the camera sees. A tag over the corner of the board covers no middle and still lies over the board.
          const own = new Set(g.partIds().filter((id) => g.walk.stepOf(id) === 1));
          const over = {};
          for (let x = box.left; x <= box.right; x += 2) {
            for (let y = box.top; y <= box.bottom; y += 2) {
              const seen = g.seenAt(x, y);
              if (seen && own.has(seen)) over[seen.split('/').pop()] = (over[seen.split('/').pop()] || 0) + 1;
            }
          }
          if (picture.height < 200) t.need(Object.keys(over).length === 0, at + ': the rear tag (' + [box.left, box.top, box.right, box.bottom].map(Math.round).join(', ') + ') lies over the pieces in hand as they are drawn: ' + Object.entries(over).map(([name, spots]) => name + ' at ' + spots + ' spot(s)').join(', '));
          tagSays += Object.keys(over).length > 0 ? ', over the outline of ' + Object.keys(over).join(', ') : ', clear of the outline of every piece in hand';
        }
        const numbers = g.walk.marks().filter((mark) => mark.kind === 'number' && mark.visible);
        let least = Infinity;
        for (let a = 0; a < numbers.length; a++) for (let b = a + 1; b < numbers.length; b++) least = Math.min(least, Math.hypot(numbers[a].x - numbers[b].x, numbers[a].y - numbers[b].y));
        t.need(numbers.length < 2 || least >= 22, at + ': two of the ' + numbers.length + ' numbers are ' + Math.round(least) + ' px apart on the picture: one lies over the other');
        // As they are drawn: no number touches another. Each is a badge with a ring round it, so two of them need more
        // than the mean of their widths and 3 px between their middles; and counted with the rings as they are really
        // drawn (the one going in has a ring of 3 px at the usual size), 2 px are still left between them. In a picture
        // under 240 px tall the numbers are the small ones (22 px across at most before anything is in), and their
        // digits can still be read (10 px tall at least).
        const badges = [...document.querySelectorAll('.picture-marks .pm[data-kind="number"]')].filter((element) => !element.hidden).map((element) => {
          const r = element.getBoundingClientRect();
          return { label: element.querySelector('.pm-text').textContent.trim(), x: r.left + r.width / 2, y: r.top + r.height / 2, width: r.width, height: r.height, drawn: u.drawnWidth(element), small: element.dataset.small === '1', letters: parseFloat(getComputedStyle(element).fontSize) };
        });
        t.need(badges.length === numbers.length, at + ': ' + badges.length + ' numbers are drawn; the step has ' + numbers.length + ' on the picture');
        let closest = null;
        for (let a = 0; a < badges.length; a++) {
          for (let b = a + 1; b < badges.length; b++) {
            const gap = Math.hypot(badges[a].x - badges[b].x, badges[a].y - badges[b].y) - (badges[a].width + badges[b].width) / 2;
            if (!closest || gap < closest.gap) closest = { gap, pair: badges[a].label + ' and ' + badges[b].label, widths: Math.round(badges[a].width) + ' and ' + Math.round(badges[b].width) };
          }
        }
        t.need(!closest || closest.gap >= 3, at + ': the numbers ' + (closest ? closest.pair + ' (' + closest.widths + ' px wide) have ' + closest.gap.toFixed(1) : '') + ' px between their edges: with their rings they touch');
        let closestRings = null;
        for (let a = 0; a < badges.length; a++) {
          for (let b = a + 1; b < badges.length; b++) {
            const gap = Math.hypot(badges[a].x - badges[b].x, badges[a].y - badges[b].y) - (badges[a].drawn + badges[b].drawn) / 2;
            if (!closestRings || gap < closestRings.gap) closestRings = { gap, pair: badges[a].label + ' and ' + badges[b].label, widths: +badges[a].drawn.toFixed(1) + ' and ' + +badges[b].drawn.toFixed(1) };
          }
        }
        t.need(!closestRings || closestRings.gap >= 2, at + ': the numbers ' + (closestRings ? closestRings.pair + ' (' + closestRings.widths + ' px across with their rings) have ' + closestRings.gap.toFixed(1) : '') + ' px between their rings: they touch, or all but touch');
        if (picture.height < 240) {
          const big = badges.filter((badge) => !badge.small || badge.width > 22.5 || badge.height > 22.5);
          t.need(big.length === 0, at + ': in a picture ' + picture.height + ' px tall the numbers ' + big.map((badge) => badge.label + ' (' + Math.round(badge.width) + ' x ' + Math.round(badge.height) + ')').join(', ') + ' are not the small ones');
          t.need(badges.every((badge) => badge.letters >= 10), at + ': the digits of the small numbers are ' + Math.min(...badges.map((badge) => badge.letters)) + ' px tall');
        } else t.need(badges.every((badge) => !badge.small), at + ': in a picture ' + picture.height + ' px tall the numbers are drawn small');
        // The numbers the picture cannot show in plain sight are named in one line on the card (see u.behindLine).
        const behind = u.behindLine(at);
        return { player: now, facts, title, picture, pictureShare: Math.round(picture.share * 100) + '% of the window', band: u.bandCutsNoLine(label), tag: tagSays, numbersLeastApart: Math.round(least), numbersLeastBetweenEdges: closest ? +closest.gap.toFixed(1) : null, numbersLeastBetweenRings: closestRings ? +closestRings.gap.toFixed(1) : null, numbersSmall: badges.every((badge) => badge.small), numbersOnLeaders: numbers.filter((mark) => mark.spotX !== undefined).map((mark) => mark.label).join(' '), behind, view: Math.round(g.viewpoint().turnDeg) + '/' + Math.round(g.viewpoint().tiltDeg) + ' at ' + Math.round(g.viewpoint().distance) + ' mm' };
      }),
      wait: 300,
      ...(shot ? { shot } : {}),
    },
    {
      name: `a small phone, ${size[0]} x ${size[1]}: every step on arrival by "Start": the whole title is the first line of the card, the card is not scrolled, and every warning, the tool and the torque are in view; the same looked at from the list, where the title may be one line up`,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__walkKit();
        const rows = [];
        let least = 1;
        for (const how of ['by "Start"', 'chosen from the list']) {
          for (let n = 1; n <= k.count; n++) {
            if (how === 'by "Start"') void g.walk.start(n);
            else {
              void g.walk.start(n === 1 ? 2 : 1);
              await t.sleep(150);
              void g.walk.goTo(n);
            }
            await t.sleep(300);
            const label = 'a small phone (' + innerWidth + ' x ' + innerHeight + '), step ' + n + ' ' + how;
            const card = u.card();
            const title = document.getElementById('step-title');
            const c = card.getBoundingClientRect();
            const r = title.getBoundingClientRect();
            // On arrival at a step the title is whole in view and the card is at its top. Looked at from the list, the
            // banner "You are looking at step 3" stands above the card as well: the card then keeps to its own rule (at
            // its top when the title, the warnings and the band fit, else at its first warning with the title one line
            // up, never half a title: u.keyFacts and u.titleWhole below), so that a strip of picture is still left.
            if (how === 'by "Start"') {
              t.need(u.unseen(title) === null && r.top >= c.top - 0.5 && r.bottom <= c.bottom + 0.5, label + ': the title is not whole in view on arrival: it is ' + u.unseen(title) + ' (it runs from ' + Math.round(r.top - c.top) + ' to ' + Math.round(r.bottom - c.top) + ' px in a card ' + Math.round(c.height) + ' px tall)');
              t.need(card.scrollTop === 0, label + ': the card is scrolled down by ' + card.scrollTop + ' px on arrival');
            } else u.titleWhole(label);
            const notices = [...card.querySelectorAll('.callout')].map((element) => element.getBoundingClientRect().top);
            t.need(card.firstElementChild === title && notices.every((top) => top >= r.bottom - 0.5), label + ': the title is not the first line of the card, above the notices');
            // Every warning (with its button), the tool and the torque: wholly in view, and on top there.
            const facts = u.keyFacts(label);
            for (const button of card.querySelectorAll('.callout[data-level="warning"] button')) t.need(u.unseen(button) === null, label + ': the button of a warning is ' + u.unseen(button));
            const picture = u.picture();
            least = Math.min(least, picture.share);
            t.need(picture.height >= 80, label + ': the picture keeps only ' + picture.height + ' px above the card');
            u.onStep(label);
            rows.push([n, how, 'title ' + Math.round(r.top - c.top) + '..' + Math.round(r.bottom - c.top) + ' of ' + Math.round(c.height), 'picture ' + picture.height + ' px, ' + Math.round(picture.share * 100) + '%', JSON.stringify(facts), u.bandCutsNoLine(label)].join(' '));
          }
        }
        void g.walk.start(k.count);
        await t.sleep(300);
        g.walk.ack();
        await g.walk.settled();
        return { leastPictureShare: Math.round(least * 100) + '%', rows };
      }),
      wait: 200,
    },
    // Confirming the warning does not move the picture to another place. The card of a step keeps the room it was
    // given on arrival, so the free area is the same before and after, and the place the step is seen from (chosen
    // per free area by its numbered holes) is not chosen again: the camera stands where it stood, the numbers are
    // where they were, and the card's line names the same numbers. "I have read this" is pressed for real (Enter).
    {
      name: `a small phone, ${size[0]} x ${size[1]}: step 1 again, nothing read: the keyboard goes to "I have read this", and Enter is pressed`,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        await g.walk.start(1);
        await t.settle(8000, 400);
        const label = 'a small phone (' + innerWidth + ' x ' + innerHeight + '), step 1 on arrival, before "I have read this"';
        u.arrived(1, label, { held: true });
        // Where the camera stands, how much room the picture has, the place taken for the holes, what the card says of numbers behind a part.
        const stand = g.walk.holeStands().find((each) => each.chosen) || null;
        const line = document.getElementById('step-behind');
        u.keep('beforeAck', { view: g.viewpoint(), picture: u.picture().height, stand: stand ? [stand.turn, stand.tilt] : null, behind: line ? line.textContent.replace(/\s+/g, ' ').trim() : 'no line' });
        const button = u.card().querySelector('.callout[data-level="warning"][data-unread="true"] button');
        if (!button) throw new Error('step 1 has no unread warning with a button');
        button.focus();
        return { on: u.focusName(), before: u.kept('beforeAck') };
      }),
      key: 'Enter',
      wait: 900,
    },
    {
      name: `a small phone, ${size[0]} x ${size[1]}: confirming the warning of step 1 leaves the picture where it was: the same place, the same room, the same numbers behind a part`,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const label = 'a small phone (' + innerWidth + ' x ' + innerHeight + '), step 1 after "I have read this"';
        const before = u.kept('beforeAck');
        const state = g.walk.player();
        t.need(state.n === 1 && !state.held, label + ': the warning is not confirmed (step ' + state.n + ', held ' + state.held + ')');
        const view = g.viewpoint();
        const picture = u.picture();
        const turned = Math.abs(((view.turnDeg - before.view.turnDeg + 540) % 360) - 180);
        const far = Math.abs(view.distance / before.view.distance - 1);
        t.need(turned <= 0.5 && Math.abs(view.tiltDeg - before.view.tiltDeg) <= 0.5 && far <= 0.01, label + ': the camera stood at ' + Math.round(before.view.turnDeg) + '/' + Math.round(before.view.tiltDeg) + ', ' + Math.round(before.view.distance) + ' mm away on arrival; after the warning was confirmed it stands at ' + Math.round(view.turnDeg) + '/' + Math.round(view.tiltDeg) + ', ' + Math.round(view.distance) + ' mm away: the picture jumped');
        t.need(picture.height === before.picture, label + ': the picture was ' + before.picture + ' px tall on arrival and is ' + picture.height + ' px tall now');
        const stand = g.walk.holeStands().find((each) => each.chosen) || null;
        t.need(JSON.stringify(stand ? [stand.turn, stand.tilt] : null) === JSON.stringify(before.stand), label + ': the place taken for the numbered holes was ' + JSON.stringify(before.stand) + ' and is now ' + JSON.stringify(stand ? [stand.turn, stand.tilt] : null));
        const line = document.getElementById('step-behind');
        const says = line ? line.textContent.replace(/\s+/g, ' ').trim() : 'no line';
        t.need(before.behind === says, label + ': the card said "' + before.behind + '" on arrival and says "' + says + '" now');
        // The warning still shows whole, with its button (which now says it was read), and the tool and the torque are in view.
        const facts = u.keyFacts(label);
        const button = u.card().querySelector('.callout[data-level="warning"] button');
        t.need(!!button && u.unseen(button) === null && /You have read this/.test(button.textContent), label + ': the button of the warning is ' + (button ? (u.unseen(button) || 'in view') + ' and says "' + button.textContent.trim() + '"' : 'not there'));
        u.faults(label);
        // The dashed numbers still have their words on the picture, while the step plays or once it has played.
        const onPicture = u.behindStill(label + (state.playing ? ', playing' : ', played'));
        return { view: Math.round(view.turnDeg) + '/' + Math.round(view.tiltDeg) + ' at ' + Math.round(view.distance) + ' mm (on arrival ' + Math.round(before.view.turnDeg) + '/' + Math.round(before.view.tiltDeg) + ' at ' + Math.round(before.view.distance) + ' mm)', picture: picture.height + ' px (on arrival ' + before.picture + ')', behind: says, facts, playing: state.playing, t: +state.t.toFixed(2), onPicture };
      }),
      wait: 200,
      ...(shot ? { shot: shot + '-warning-read' } : {}),
    },
    // The step played to its end by the page's own play button (the warning is read), then paused part-way at several
    // moments: at each, the numbers behind a fitted part are still dashed and the note on the picture still says why.
    // (At 320 x 568 the note was gone as soon as the board had come down: the tag had moved to where the note stood,
    // the full words found no room, and three dashed numbers stood there with the card's line out of view.)
    {
      name: `a small phone, ${size[0]} x ${size[1]}: step 1 played to its end, and then paused part-way at five moments: the dashed numbers keep their note on the picture each time`,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const at = 'a small phone (' + innerWidth + ' x ' + innerHeight + '), step 1';
        // Played: whatever is still playing runs out; a step that had stopped is played once more by the play button.
        if (!g.walk.player().playing && g.walk.player().t < 0.999) g.walk.toggle();
        for (let i = 0; i < 80 && g.walk.player().playing; i++) await t.sleep(250);
        await g.walk.settled();
        await t.settle(8000, 400);
        const end = g.walk.player();
        t.need(!end.playing && end.t > 0.999, at + ': the step has not played to its end (t ' + end.t.toFixed(2) + ', playing ' + end.playing + ')');
        const played = u.behindStill(at + ' played to its end');
        // Paused part-way: five moments of the slider, the last one the still.
        const paused = [];
        for (const moment of [0.15, 0.35, 0.65, 0.85, 0.5]) {
          g.walk.show(1, moment);
          await g.walk.settled();
          await t.settle(8000, 300);
          paused.push(u.behindStill(at + ' paused at ' + moment));
        }
        return { played, paused };
      }),
      wait: 200,
      ...(shot ? { shot: shot + '-paused-part-way' } : {}),
    },
    // For the still only: the card scrolled by hand to the line "In the picture", which stands directly under "You need".
    {
      name: `a small phone, ${size[0]} x ${size[1]}: the card of step 1 scrolled to the line "In the picture" (a still; the step is paused first)`,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        if (g.walk.player().playing) g.walk.toggle();
        await t.sleep(200);
        const line = document.getElementById('step-behind');
        if (!line) return 'no line on this card';
        const fact = line.closest('.fact');
        const need = u.card().querySelector('.fact[data-fact="need"]');
        u.card().scrollTo(0, Math.max(0, need.offsetTop - 8));
        await t.sleep(200);
        const c = u.card().getBoundingClientRect();
        const r = fact.getBoundingClientRect();
        return { scrolled: Math.round(u.card().scrollTop), line: line.textContent.trim(), runs: Math.round(r.top) + ' to ' + Math.round(r.bottom) + ' px; the card ' + Math.round(c.top) + ' to ' + Math.round(c.bottom) + ' px', under: need.nextElementSibling === fact ? '"You need"' : 'something else', onPicture: u.behindStill('a small phone (' + innerWidth + ' x ' + innerHeight + '), step 1 paused, the card scrolled to its line') };
      }),
      wait: 200,
      ...(shot ? { shot: shot + '-line-in-the-picture' } : {}),
    },
    // Once the step has played every number is a plate with its number and a tick. A plate is no wider than the number
    // going in was (the tick stands inside it), and the numbers stand where they stood: so two that are both in still
    // have room between their rings. (At 320 x 568 the numbers 1 and 5 had 1.2 px there: their holes are 27.2 px apart,
    // each would have moved less than a pixel to make it 28, so both stayed put, and a ticked plate was 26 px wide.)
    {
      name: `a small phone, ${size[0]} x ${size[1]}: step 1 played to its end: every number has its tick, the tick is inside its plate, and no two plates all but touch (their rings are about 4 px apart)`,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const label = 'a small phone (' + innerWidth + ' x ' + innerHeight + '), step 1 in place';
        const before = u.ringsLeastApart().badges.map((badge) => [badge.label, Math.round(badge.x), Math.round(badge.y)]);
        g.walk.show(1, 1);
        await g.walk.settled();
        await t.settle(8000, 400);
        const { badges, closest } = u.ringsLeastApart();
        t.need(badges.length >= 2 && badges.every((badge) => badge.state === 'done'), label + ': the numbers are ' + badges.map((badge) => badge.label + ' ' + badge.state).join(', ') + ', not all in');
        const wide = badges.filter((badge) => badge.drawn > 24.5 || !badge.inside);
        t.need(wide.length === 0, label + ': the ticked numbers ' + wide.map((badge) => badge.label + ' (' + badge.drawn.toFixed(1) + ' px with its ring' + (badge.inside ? '' : ', its tick runs out of the plate') + ')').join(', ') + ' are wider than the number going in was (24 px with its ring)');
        t.need(!!closest && closest.gap >= 3.5, label + ': the ticked numbers ' + (closest ? closest.pair + ' (' + closest.widths + ' px across with their rings, middles ' + closest.apart.toFixed(1) + ' px apart) have ' + closest.gap.toFixed(1) : '') + ' px between their rings: they read as touching');
        // Where each number stood before the step was put in place: within a pixel of where it stands now.
        const moved = badges.filter((badge) => {
          const was = before.find((each) => each[0] === badge.label);
          return !was || Math.hypot(was[1] - badge.x, was[2] - badge.y) > 1.5;
        });
        t.need(moved.length === 0, label + ': the numbers ' + moved.map((badge) => badge.label).join(', ') + ' moved when the step was put in place');
        const letters = Math.min(...[...document.querySelectorAll('.picture-marks .pm[data-kind="number"] .pm-tick')].map((tick) => parseFloat(getComputedStyle(tick).fontSize)));
        return { numbers: badges.map((badge) => badge.label + ' ' + badge.drawn.toFixed(0) + ' px').join(', '), closest: closest ? closest.pair + ': ' + closest.gap.toFixed(1) + ' px between rings, middles ' + closest.apart.toFixed(1) + ' px apart' : null, tickLetters: letters, onPicture: u.behindStill(label) };
      }),
      wait: 200,
      ...(shot ? { shot: shot + '-all-in' } : {}),
    },
  ];
  // A window too short for a card under a picture: the page is one scrolling column under a strip of
  // picture. Everything the card says stays inside its panel, and no mark of the picture lies over the column.
  const column = (size, shot) => ({
    name: `window ${size[0]} x ${size[1]}: the step card's words stay inside its panel, and the picture's marks stay in the strip of picture above the column`,
    size,
    eval: ju(async () => {
      const g = window.__guide;
      const t = await window.__setup();
      const u = await window.__walkUi();
      const k = await window.__walkKit();
      await t.sleep(500);
      const out = [];
      // The first step (a warning, numbers on the picture) and the step with the most cables (A and B on the picture).
      const most = [...k.guide.steps.keys()].sort((a, b) => k.guide.steps[b].items.filter((item) => item.cable).length - k.guide.steps[a].items.filter((item) => item.cable).length)[0] + 1;
      for (const n of [...new Set([1, most])]) {
        void g.walk.start(n);
        await t.sleep(400);
        g.walk.ack();
        await g.walk.settled();
        g.walk.show(n, 0);
        await g.walk.settled();
        await t.settle(8000, 400);
        const label = 'step ' + n + ' at ' + innerWidth + ' x ' + innerHeight;
        const panel = u.panel().getBoundingClientRect();
        const spilled = [...u.card().querySelectorAll('.step-title, .callout, .step-facts, .step-text, .step-checks')].filter((element) => {
          const r = element.getBoundingClientRect();
          return r.height > 0 && (r.top < panel.top - 0.5 || r.bottom > panel.bottom + 0.5 || r.left < panel.left - 0.5 || r.right > panel.right + 0.5);
        });
        t.need(spilled.length === 0, label + ': ' + spilled.length + ' piece(s) of the card run out of its panel, e.g. ' + (spilled[0] ? (spilled[0].className || spilled[0].id) + ' ' + JSON.stringify(t.rect(spilled[0])) + ' in ' + JSON.stringify(t.rect(u.panel())) : ''));
        // The column under the strip, and the marks of the picture as they are drawn.
        const strip = document.querySelector('.build').getBoundingClientRect().top;
        const layer = document.querySelector('.picture-marks').getBoundingClientRect();
        const marks = [...document.querySelectorAll('.picture-marks .pm')].filter((element) => !element.hidden);
        t.need(layer.bottom <= strip + 0.5 && getComputedStyle(document.querySelector('.picture-marks')).overflow === 'hidden', label + ': the layer of marks (down to ' + Math.round(layer.bottom) + ' px) is not held to the strip of picture, which ends at ' + Math.round(strip));
        const tag = document.querySelector('.bearing');
        if (tag && !tag.hidden) {
          const r = tag.getBoundingClientRect();
          t.need(r.bottom <= strip + 0.5 && r.top >= -0.5, label + ': the FRONT tag (' + Math.round(r.top) + ' to ' + Math.round(r.bottom) + ') lies over the column, which starts at ' + Math.round(strip));
        }
        // What the camera was told is free is the strip, so the picture is drawn there.
        const free = t.free();
        t.need(free.bottom <= strip + 1, label + ': the picture is framed for an area that reaches down to ' + Math.round(free.bottom) + ' px, under the column that starts at ' + Math.round(strip));
        out.push({ n, panel: t.rect(u.panel()), strip: Math.round(strip), marks: marks.length, free });
      }
      void g.walk.start(1);
      await t.sleep(400);
      g.walk.ack();
      await g.walk.settled();
      g.walk.show(1, 0);
      await g.walk.settled();
      await t.settle(8000, 400);
      document.querySelector('.build').scrollTop = 0;
      return out;
    }),
    wait: 300,
    ...(shot ? { shot } : {}),
  });
  const pressed = (what) => ({
    name: `${what}: a real Enter on Next was taken (it points at the warning, or goes on a step)`,
    eval: ju(async () => {
      const g = window.__guide;
      const t = await window.__setup();
      const u = await window.__walkUi();
      const now = g.walk.player();
      const before = u.kept('pressedFrom');
      const label = window.__values.what + ', Enter on Next';
      if (before.held) {
        t.need(now.n === before.n && now.nudged && now.t === 0, label + ' at a warning: ' + JSON.stringify(now));
        t.need(document.activeElement?.classList.contains('callout-heading'), label + ' at a warning: the keyboard is on ' + u.focusName());
        const heading = document.activeElement.getBoundingClientRect();
        t.need(u.inWindow(heading), label + ': the warning that was pointed at is not in the window: ' + JSON.stringify(t.rect(document.activeElement)));
        t.need(t.shown(document.getElementById('step-skip')) && u.faultsOf(document.getElementById('step-skip')).length === 0, label + ': "Skip this step": ' + (document.getElementById('step-skip') ? u.faultsOf(document.getElementById('step-skip')).join(', ') : 'not there'));
        g.walk.ack();
      } else t.need(now.n === before.n + 1, label + ' did not go on a step: ' + JSON.stringify(now));
      await g.walk.settled();
      await t.settle(8000, 400);
      return { before: { n: before.n, held: before.held }, after: g.walk.player() };
    }, { what }),
    wait: 200,
  });

  const phone = [
    fresh({ query: '?q=low', step: '' }),
    {
      name: 'phone, cold load: "Look around" with the button into the steps beside the sheet\'s handle; a real tap on it',
      reload: true,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        await g.walk.ready;
        const start = performance.now();
        while (g.autoplay() !== 'finished' && performance.now() - start < 11000) await t.sleep(250);
        await t.settle(8000, 500);
        const button = document.getElementById('build-open');
        if (!t.need(t.shown(button), 'the phone layout has no button into the steps')) return null;
        t.need(u.text('#build-open') === 'Build it step by step', 'the button reads "' + u.text('#build-open') + '"');
        t.need(button.scrollWidth <= button.clientWidth + 1, 'the words of the button are cut off');
        u.faults('phone, Look around');
        t.need(t.rect('.panel').h <= 70, 'the parts sheet is ' + t.rect('.panel').h + ' px tall with the new button in its head');
        window.__clickAt = t.centre(button);
        return { button: t.rect(button), panel: t.rect('.panel'), free: Math.round(t.freeShare() * 100) + '%' };
      }),
      click: 'window.__clickAt',
      wait: 600,
      shot: 'p01-phone-start-card',
    },
    {
      name: 'phone: the start card fits the window; a real tap on "Start at step 1"',
      eval: ju(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const dialog = document.querySelector('dialog[open]');
        if (!t.need(!!dialog && dialog.id === 'start-dialog', 'the tap did not open the start card')) return null;
        t.need(u.inWindow(dialog.getBoundingClientRect()), 'the start card runs outside the window: ' + JSON.stringify(t.rect(dialog)));
        u.faults('phone, the start card');
        const button = document.getElementById('start-first');
        button.scrollIntoView({ block: 'nearest' });
        window.__clickAt = t.centre(button);
        return { dialog: t.rect(dialog) };
      }),
      click: 'window.__clickAt',
      wait: 900,
      shot: 'p02-phone-step-1-held',
    },
    {
      name: 'phone: step 1, held: the card is under the picture with "Move view" and "Menu" in its head; the slider and Back, the play button and Next are at its foot',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const now = u.arrived(1, 'phone, after "Start at step 1"', { held: true });
        t.need(document.documentElement.dataset.steps === 'stacked', 'the phone does not have the card under the picture: ' + document.documentElement.dataset.steps);
        const panel = u.panel().getBoundingClientRect();
        const order = ['.step-head', '#step-card', '#step-scrub', '.step-nav-row'].map((selector) => document.querySelector(selector).getBoundingClientRect().top);
        t.need(order.every((top, i) => i === 0 || top > order[i - 1]), 'the card is not head, text, slider, buttons from top to bottom: ' + order.map(Math.round).join(', '));
        t.need(t.shown(t.button('Move view')) && u.text('#more-open') === 'Menu' && !document.getElementById('steps-open'), 'the head of the card does not hold "Move view" and "Menu" alone');
        const nav = ['step-back', 'step-play', 'step-next'].map((id) => t.rect('#' + id));
        t.need(nav[0].w === 88 && nav[1].w === 116 && nav.every((box) => box.h === 48 && box.y === nav[0].y) && nav[2].w > 116, 'Back, the play button and Next are not 88, 116 and the rest wide, 48 px high, in one row: ' + JSON.stringify(nav));
        t.need(t.rect('#step-scrub').h >= 44, 'the slider is ' + t.rect('#step-scrub').h + ' px high');
        for (const [id, why] of [['step-back', 'This is the first step.'], ['step-play', 'Read the warning first.']]) {
          const told = document.getElementById(document.getElementById(id).getAttribute('aria-describedby'));
          t.need(!!told && t.shown(told) && told.innerText.trim() === why, '#' + id + ' has no reason in sight: ' + told?.innerText);
        }
        u.keep('boxes', { 1: u.navBoxes() });
        u.keep('phonePicture', u.picture().share);
        // On arrival the keyboard is on the step: its title when that can be seen, else the card.
        u.onStep('phone, after "Start at step 1"');
        // The numbers the picture cannot show in plain sight: named in the card's line, and in a note on the picture itself (see u.behindLine).
        await t.settle(8000, 400);
        const behind = u.behindLine('phone, after "Start at step 1"');
        window.__clickAt = t.centre(document.getElementById('step-next'));
        return { player: now, panel: t.rect(u.panel()), picture: u.picture(), nav, behind };
      }),
      click: 'window.__clickAt',
      wait: 400,
      shot: 'p02b-phone-next-at-a-warning',
    },
    {
      name: 'phone: a real tap on Next at the unread warning: the sentence and "Skip this step" show above the buttons, the card still shows the warning, the tool and the torque, the buttons have not moved',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const label = 'phone, step 1 after Next at the warning';
        const now = u.arrived(1, label, { held: true });
        t.need(now.nudged && now.t === 0 && !now.playing, label + ': the step moved, or the warning was not pointed at: ' + JSON.stringify(now));
        const active = document.activeElement;
        t.need(!!active && active.classList.contains('callout-heading'), label + ': the keyboard is on ' + u.focusName() + ', not on the heading of the warning');
        const skip = document.getElementById('step-skip');
        t.need(t.shown(skip) && !u.card().contains(skip) && u.unseen(skip) === null && u.unseen(document.getElementById('step-nudge')) === null, label + ': "Skip this step" is ' + (skip ? (u.card().contains(skip) ? 'inside the card' : u.unseen(skip)) : 'not there') + '; the sentence is ' + u.unseen(document.getElementById('step-nudge')));
        u.faults(label);
        const facts = u.keyFacts(label);
        t.need(!!facts && facts.warning >= 1 && facts.tool === 1 && facts.torque === 1, label + ': the card does not hold a warning, the tool and the torque: ' + JSON.stringify(facts));
        t.need(u.kept('boxes')[1] === u.navBoxes(), label + ': Back, the play button or Next moved: ' + u.navBoxes() + ' against ' + u.kept('boxes')[1]);
        const picture = u.picture();
        t.need(picture.share >= 0.38, label + ': the picture keeps ' + Math.round(picture.share * 100) + '% of the window; while the sentence shows at least 38% is expected');
        // Looked at again from the list: the same step, as it was before Next was pressed.
        await g.walk.goTo(1);
        await t.sleep(200);
        const again = g.walk.player();
        t.need(again.n === 1 && again.held && !again.nudged && !again.peek && !document.getElementById('step-skip'), label + ': choosing the step again did not take the sentence away: ' + JSON.stringify(again));
        t.need(Math.abs(u.picture().share - u.kept('phonePicture')) < 0.005, label + ': the picture does not get its room back when the sentence goes: ' + u.picture().share.toFixed(3) + ' against ' + u.kept('phonePicture').toFixed(3));
        return { nudged: now, facts, pictureWhileTheSentenceShows: Math.round(picture.share * 100) + '%', pictureAfter: Math.round(u.picture().share * 100) + '%' };
      }),
      wait: 200,
    },
    phoneStep(1, Math.min(5, count)),
    ...(count > 5 ? [phoneStep(6, Math.min(10, count))] : []),
    ...(count > 10 ? [phoneStep(11, count)] : []),
    {
      name: 'phone: every step by "Start" and from the list: the keyboard is on the step\'s title when the title can be seen, else on the card; never on something out of view',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__walkKit();
        const asPlace = {};
        const asLook = {};
        for (let n = 1; n <= k.count; n++) {
          // (Not waited for: where the keyboard goes is settled as soon as the card is drawn.)
          void g.walk.start(n);
          await t.sleep(250);
          asPlace[n] = u.onStep('phone, step ' + n + ' by "Start"');
        }
        for (let n = 1; n <= k.count + 1; n++) {
          void g.walk.goTo(n);
          await t.sleep(250);
          asLook[n] = u.onStep('phone, step ' + n + ' chosen from the list' + (n === k.count ? '' : ', as a look'));
        }
        const cards = [...Object.values(asPlace), ...Object.values(asLook)].filter((on) => on === 'step-card').length;
        if (cards === 0) t.skip('phone: every step shows its title on arrival, so the keyboard going to the card instead was not seen at ' + innerWidth + ' x ' + innerHeight);
        await g.walk.start(k.count);
        await g.walk.settled();
        return { asPlace, asLook, timesOnTheCard: cards };
      }),
      wait: 200,
      shot: 'p02c-phone-keyboard-on-the-card',
    },
    {
      name: 'phone: at the start of every step the whole title is in view as the first line of the card, above the notices; on a step with a warning, a tool and a torque all three show with it, and the picture keeps at least 43% of the window',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__walkKit();
        const rows = [];
        for (const how of ['by "Start"', 'chosen from the list']) {
          for (let n = 1; n <= k.count; n++) {
            // (Not waited for: a step with nothing left to read plays, and the card is drawn before anything moves.
            // A warning that was read earlier in this visit keeps its box and its button: the card is laid out the same.)
            if (how === 'by "Start"') void g.walk.start(n);
            else {
              void g.walk.start(n === 1 ? 2 : 1);
              await t.sleep(150);
              void g.walk.goTo(n);
            }
            await t.sleep(300);
            const label = 'phone, step ' + n + ' ' + how;
            const card = u.card();
            const title = document.getElementById('step-title');
            const c = card.getBoundingClientRect();
            const r = title.getBoundingClientRect();
            t.need(u.unseen(title) === null && r.top >= c.top - 0.5 && r.bottom <= c.bottom + 0.5, label + ': the title is not whole in view on arrival: it is ' + u.unseen(title) + ' (it runs from ' + Math.round(r.top - c.top) + ' to ' + Math.round(r.bottom - c.top) + ' px in a card ' + Math.round(c.height) + ' px tall)');
            t.need(card.scrollTop === 0, label + ': the card is scrolled down by ' + card.scrollTop + ' px on arrival');
            // The title is the first line: nothing of the card comes before it, and every notice is under it.
            const first = card.firstElementChild;
            const notices = [...card.querySelectorAll('.callout')].map((element) => element.getBoundingClientRect().top);
            t.need(first === title && notices.every((top) => top >= r.bottom - 0.5), label + ': the title is not the first line of the card, above the notices');
            const facts = u.keyFacts(label);
            const picture = u.picture();
            const step = k.guide.steps[n - 1];
            const tall = (step.before ?? []).some((key) => k.guide.callouts[key].level === 'warning') && ((step.tools ?? []).length > 0 || (step.torque ?? []).length > 0);
            if (tall && how === 'by "Start"') t.need(picture.share >= 0.43, label + ': the picture keeps ' + Math.round(picture.share * 100) + '% of the window; at least 43% is expected on a step with a warning, a tool and a torque');
            u.onStep(label);
            rows.push([n, how, 'title ' + Math.round(r.top - c.top) + '..' + Math.round(r.bottom - c.top) + ' of ' + Math.round(c.height), Math.round(picture.share * 100) + '%', JSON.stringify(facts), u.bandCutsNoLine(label)].join(' '));
          }
        }
        void g.walk.start(k.count);
        await t.sleep(300);
        g.walk.ack();
        await g.walk.settled();
        return rows;
      }),
      wait: 200,
    },
    {
      name: 'phone: the slider is moved by real arrow keys while the picture is in view',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__walkKit();
        // A step that moves, with nothing left to read.
        const n = g.walk.steps().find((row) => row.ms > 0 && row.movers > 1).n;
        await g.walk.goTo(n);
        g.walk.ack();
        await g.walk.settled();
        await t.settle(8000, 400);
        const slider = document.getElementById('step-scrub');
        t.need(slider.value === '100' && slider.getAttribute('aria-valuetext') === 'In place' && slider.getAttribute('aria-disabled') !== 'true', 'the slider of a step in place is at ' + slider.value + ' ("' + slider.getAttribute('aria-valuetext') + '")');
        slider.focus();
        u.keep('scrub', { n, frames: g.frames() });
        return { n, value: slider.value };
      }),
      key: repeat('ArrowLeft', 5),
      wait: 500,
      shot: 'p03-phone-slider-moved',
    },
    {
      name: 'phone: five presses of Arrow Left took the step back by 5 in a hundred; the picture shows it and is still in view; Home and End go to the ends',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const { n } = u.kept('scrub');
        const slider = document.getElementById('step-scrub');
        const now = g.walk.player();
        t.need(slider.value === '95' && Math.abs(now.t - 0.95) < 1e-9, 'after five presses of Arrow Left the slider is at ' + slider.value + ' and the step at ' + now.t);
        t.need(g.walk.poseKey() === g.walk.expectedPoseKey(n, 0.95), 'the picture is not the step at 0.95');
        t.need(u.focusName() === 'step-scrub', 'the keyboard left the slider: ' + u.focusName());
        t.need(u.picture().share >= 0.38 && u.faultsOf(slider).length === 0, 'with the slider in use the picture keeps ' + Math.round(u.picture().share * 100) + '%; the slider: ' + u.faultsOf(slider).join(', '));
        t.need(u.text('#step-play') === 'Play', 'part of the way in, the play button reads "' + u.text('#step-play') + '"');
        return { value: slider.value, words: slider.getAttribute('aria-valuetext'), t: now.t };
      }),
      key: ['Home'],
      wait: 400,
    },
    {
      name: 'phone: Home put the pieces out ("Parts out"); End puts them in place again',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const slider = document.getElementById('step-scrub');
        t.need(slider.value === '0' && g.walk.player().t === 0 && slider.getAttribute('aria-valuetext') === 'Parts out', 'after Home the slider is at ' + slider.value + ' ("' + slider.getAttribute('aria-valuetext') + '")');
        return { value: slider.value };
      }),
      key: ['End'],
      wait: 400,
    },
    {
      name: 'phone: "Menu" holds Steps, Kit and Find; Steps opens from it',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        t.need(g.walk.player().t === 1, 'after End the step is at ' + g.walk.player().t);
        document.getElementById('more-open').click();
        await t.sleep(400);
        const dialog = document.querySelector('dialog[open]');
        t.need(!!dialog && dialog.id === 'more-dialog' && dialog.querySelector('h2').innerText.trim() === 'Menu', 'Menu did not open');
        t.need(['steps-open', 'kit-open', 'find-open'].every((id) => t.shown(document.getElementById(id))), 'Menu does not hold Steps, Kit and Find');
        t.need(u.focusName() === 'steps-open', 'in Menu the keyboard starts on ' + u.focusName());
        u.faults('phone, Menu');
        document.getElementById('steps-open').click();
        await t.sleep(500);
        const steps = document.querySelector('dialog[open]');
        t.need(!!steps && steps.id === 'steps-dialog' && document.querySelectorAll('dialog[open]').length === 1, 'Steps did not open from Menu, or Menu is still open beside it');
        t.need(u.inWindow(steps.getBoundingClientRect()), 'Steps runs outside the window: ' + JSON.stringify(t.rect(steps)));
        u.faults('phone, Steps');
        return { dialog: t.rect(steps), focus: u.focusName() };
      }),
      wait: 300,
      shot: 'p04-phone-steps',
    },
    {
      name: 'phone: a part selected while building: its strip is above the card and names where it goes; "Move view" opens the move buttons as a block of their own',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__walkKit();
        document.querySelector('dialog[open] .dialog-head button').click();
        await t.sleep(300);
        const n = g.walk.player().n;
        g.select(k.stepParts[n][0]);
        await t.sleep(900);
        await t.settle(8000, 400);
        const strip = document.querySelector('.details').getBoundingClientRect();
        const panel = u.panel().getBoundingClientRect();
        t.need(strip.bottom <= panel.top + 0.5, 'the strip of the selected part lies over the card');
        t.need(t.shown(document.getElementById('where-button')) && u.text('#where-button') === 'Show where it goes: step ' + n, 'the strip\'s button reads "' + u.text('#where-button') + '"');
        u.faults('phone, a part selected while building');
        t.markerOn(k.stepParts[n][0], 'phone, a part selected while building');
        t.button('Move view').click();
        await t.sleep(500);
        await t.settle(8000, 400);
        const pad = document.querySelector('.view-pad').getBoundingClientRect();
        const stripNow = document.querySelector('.details').getBoundingClientRect();
        const panelNow = u.panel().getBoundingClientRect();
        t.need(pad.bottom <= panelNow.top + 0.5 && pad.top >= stripNow.bottom - 0.5, 'the move buttons lie over the strip or the card: ' + JSON.stringify([t.rect('.details'), t.rect('.view-pad'), t.rect(u.panel())]));
        t.need(u.picture().share >= 0.2, 'with a part selected and the move buttons open the picture keeps only ' + Math.round(u.picture().share * 100) + '% of the window');
        t.need(t.shown(document.getElementById('step-frame')), '"Frame this step" is not with the move buttons');
        u.faults('phone, a part selected and the move buttons open');
        return { strip: t.rect('.details'), pad: t.rect('.view-pad'), picture: u.picture() };
      }),
      wait: 300,
      shot: 'p05-phone-part-and-move-view',
    },
    {
      name: 'phone: the move buttons are put away and the selection cleared; the warnings read are forgotten for the checks of other window sizes',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        t.button('Move view').click();
        g.select(null);
        await t.sleep(400);
        sessionStorage.removeItem('ag-acks:' + t.picks.guide);
        history.replaceState(null, '', '?q=low#/g/' + t.picks.guide + '?s=1');
        return { address: location.hash };
      }),
    },
    {
      name: '812 x 375 (a phone held sideways), a cold link to step 1: the panel is at the side, the step is held',
      size: [812, 375],
      reload: true,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        await g.walk.ready;
        await t.settle(8000, 500);
        const now = u.arrived(1, '812 x 375, a cold link', { held: true });
        t.need(document.documentElement.dataset.steps === 'side', 'at 812 x 375 the panel is not at the side');
        t.need(!t.shown(document.querySelector('.step-guide')) || document.querySelector('.step-guide').getBoundingClientRect().width <= 1, 'the title line was not dropped on a short window');
        const rows = new Set([...document.querySelectorAll('.dock button, .dock input')].filter(t.shown).map((element) => Math.round(element.getBoundingClientRect().bottom))).size;
        t.need(rows === 1, 'the dock takes ' + rows + ' rows on a short window, not one');
        return { player: now, picture: u.picture(), dock: t.rect('.dock') };
      }),
      wait: 300,
    },
    ...smallPhone([360, 640], 'phone-360x640-step-01'),
    ...smallPhone([320, 568], 'phone-320x568-step-01'),
    atSize([812, 375], 'p06-812x375', { reach: true, press: true }),
    pressed('812 x 375'),
    atSize([667, 375], 'p07-667x375', { reach: true }),
    ...warningAt([667, 375], 'step-01-667x375'),
    atSize([700, 490], 'p08-700x490'),
    ...warningAt([700, 490], 'step-01-700x490'),
    ...warningAt([812, 375], null),
    // A smaller phone held sideways: the dock has 312 px beside the panel and is still one row (the rule follows
    // the room the dock has, not a width of the window), and after Next the tool and the torque are still in view.
    ...warningAt([640, 360], 'step-01-640x360'),
    atSize([480, 270], 'p09-480x270', { reach: true, press: true }),
    pressed('480 x 270'),
    column([480, 270], 'step-01-480x270'),
    atSize([768, 900], 'p10-768x900'),
    atSize([1280, 720], 'p11-1280x720'),
    atSize([960, 540], null),
    atSize([375, 812], 'p12-phone-held-with-part', { reach: true }),
    {
      name: 'back to "Look around" on the phone: the sheet, the dock and the blow-up are as before',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        g.walk.leave();
        await t.sleep(600);
        await t.settle(8000, 500);
        t.need(g.walk.player().mode === 'look' && !!document.getElementById('blow-apart') && t.shown(document.getElementById('sheet-toggle')), 'the phone is not back in "Look around"');
        u.faults('phone, back in Look around');
        const drawn = await t.idle('phone, back in Look around', 1000);
        return { framesAtRest: drawn };
      }),
      wait: 200,
    },
    { name: 'verdict', eval: js(verdict) },
  ];

  // =============================================================================================
  // walk-faults
  // =============================================================================================
  // What the checker must say about the one fault that was written into the copy (see makeFaultyGuides in make-steps.mjs).
  const faultStep = guide.steps[faulty.step];
  const faultSentence = `Step ${faulty.step + 1} ("${faultStep.id}") has a field this viewer does not know: "${faulty.field}". Check the spelling, or start the name with an underscore to keep it as a note.`;
  const CUT_SENTENCE = 'The step-by-step instructions file is damaged: it cannot be read.';
  const openGuide = (id) => ({
    name: `the address is changed to the guide "${id}"`,
    eval: js(async () => {
      await window.__setup();
      for (const key of Object.keys(localStorage)) if (key.startsWith('ag-progress:')) localStorage.removeItem(key);
      history.replaceState(null, '', '?q=low#/g/' + window.__values.id);
      return location.search + location.hash;
    }, { id }),
  });
  // What both faulty guides have in common: the model is there to look around, and nothing leads into the steps.
  const modelOnly = async (label, id) => {
    const g = window.__guide;
    const t = await window.__setup();
    const u = await window.__walkUi();
    t.need(location.hash === '#/g/' + id, label + ': the address is ' + location.hash);
    // The model: every part drawn, the blow-up plays, a part can be selected.
    const start = performance.now();
    while (g.autoplay() !== 'finished' && performance.now() - start < 12000) await t.sleep(250);
    await t.settle(8000, 500);
    t.need(g.stats().parts === t.parts.length && g.partIds().length === t.parts.length, label + ': the model has ' + g.stats().parts + ' parts drawn; the stand-in has ' + t.parts.length);
    t.need(g.autoplay() === 'finished' && g.exploded() === 1, label + ': the blow-up did not play: auto-play is "' + g.autoplay() + '" at ' + g.exploded());
    t.need(!t.shown(document.querySelector('.status-card')), label + ': the page shows a message instead of the model: ' + (document.querySelector('.status-card')?.innerText ?? '').slice(0, 160));
    // "Look around" is all there: the blow-up control, the looks, the search box of the parts list.
    // The list itself keeps its rows while "Guide check" stands open under it: two whole rows are in view (the open section scrolls inside what is left).
    t.need(!!document.getElementById('blow-apart') && t.shown(document.getElementById('part-search')) && document.querySelectorAll('.look-option, .look-pick input').length >= 3 && document.querySelectorAll('.part-list .part-row').length > 0, label + ': "Look around" is not all there (the blow-up control, the three looks, the search box and the list of parts)');
    window.__rowsInView = t.wholeRows();
    t.need(window.__rowsInView >= 2, label + ': with "Guide check" open, ' + window.__rowsInView + ' whole row(s) of the parts list are in view at ' + innerWidth + ' x ' + innerHeight + '; the list keeps two');
    // Every heading of the panel is still whole and in view: the list's floor did not push a section out.
    // (With each section scrolled back to its top: the check before this one scrolled "Guide check" to its sentence.)
    for (const section of document.querySelectorAll('.panel .check')) section.scrollTop = 0;
    for (const summary of document.querySelectorAll('.panel .check summary')) t.need(u.unseen(summary) === null, label + ': the heading "' + summary.innerText.replace(/\s+/g, ' ').trim().slice(0, 40) + '" is ' + u.unseen(summary));
    const body = document.querySelector('.panel .panel-body');
    t.need(body.scrollHeight <= body.clientHeight + 1, label + ': the panel itself has to be scrolled (' + body.scrollHeight + ' px in ' + body.clientHeight + ') at ' + innerWidth + ' x ' + innerHeight);
    // Nothing leads into the steps.
    t.need(g.walk.steps().length === 0 && g.walk.player().mode === 'look', label + ': the page offers ' + g.walk.steps().length + ' steps, or is building: ' + JSON.stringify(g.walk.player()));
    t.need(!document.getElementById('build-open'), label + ': the button "' + u.text('#build-open') + '" into the steps is on the page');
    g.explode(0);
    await t.settle(8000, 500);
    g.select(t.picks.screw);
    await t.sleep(1200);
    await t.settle(8000, 400);
    t.need(g.selected() === t.picks.screw && t.shown(document.querySelector('.details')) && !!t.ring(), label + ': a part cannot be selected');
    t.need(!document.getElementById('where-button') && !document.getElementById('where-line'), label + ': the card of the selected part offers "Show where it goes" although there are no steps');
    // A link to a step, and the single keys of the steps, do nothing here.
    location.hash = '#/g/' + id + '?s=3';
    await t.sleep(500);
    t.need(g.walk.player().mode === 'look' && !document.querySelector('.step-panel') && !document.querySelector('dialog[open]'), label + ': a link to step 3 opened something: ' + JSON.stringify(g.walk.player()));
    g.select(null);
    await t.settle(8000, 400);
    u.faults(label);
    return t.idle(label + ', at rest', 1000);
  };
  // The section "Guide check": on screen, open, and saying what is wrong in the sentence expected.
  const guideCheckSays = async (label, heading, sentences) => {
    const t = await window.__setup();
    const u = await window.__walkUi();
    const section = document.querySelector('.guide-check');
    if (!t.need(!!section && t.shown(section), label + ': there is no "Guide check" section on the page')) return null;
    t.need(section.open === true, label + ': the "Guide check" section is closed, so the reason is not on screen');
    const summary = section.querySelector('summary');
    t.need(summary.innerText.replace(/\s+/g, ' ').trim().startsWith(heading) && summary.innerText.includes('Must fix'), label + ': the section is headed "' + summary.innerText.replace(/\s+/g, ' ').trim() + '"');
    const words = section.innerText.replace(/\s+/g, ' ');
    for (const sentence of sentences) t.need(words.includes(sentence), label + ': "Guide check" does not say: ' + sentence + ' It says: ' + words.slice(0, 400));
    // In view: inside the window, and its sentence is what is on top there. As the page opens, with nothing
    // scrolled: the sentence that names the fault comes straight under the heading, before the general paragraph.
    const said = [...section.querySelectorAll('li, p')].find((element) => element.innerText.includes(sentences[0]));
    if (t.need(!!said, label + ': no line of "Guide check" holds the sentence')) {
      section.scrollTop = 0;
      const general = [...section.querySelectorAll('p')].find((element) => element !== said && sentences.slice(1).some((sentence) => element.innerText.includes(sentence)));
      t.need(!!general && !!(said.compareDocumentPosition(general) & Node.DOCUMENT_POSITION_FOLLOWING) && said.getBoundingClientRect().bottom <= general.getBoundingClientRect().top + 0.5, label + ': the sentence that names the fault does not come before the general paragraph of "Guide check"');
      t.need(u.unseen(said) === null, label + ' (' + innerWidth + ' x ' + innerHeight + '): as the page opens, with nothing scrolled, the sentence that names the fault is ' + u.unseen(said) + ' (the section shows ' + section.clientHeight + ' px of ' + section.scrollHeight + ')');
      // The heading stays in place while the section scrolls under it: scrolled to its end (as the arrow keys do
      // with the keyboard on the heading), the heading is still whole, in view, on top, and where it was.
      const before = summary.getBoundingClientRect().top;
      section.scrollTop = section.scrollHeight;
      const scrolled = section.scrollTop;
      t.need(u.unseen(summary) === null && Math.abs(summary.getBoundingClientRect().top - before) <= 0.5, label + ': with "Guide check" scrolled by ' + scrolled + ' px its heading is ' + (u.unseen(summary) ?? 'in view') + ', ' + Math.round(summary.getBoundingClientRect().top - before) + ' px from where it was');
      // ...and nothing of the section's words shows through or above the heading.
      const top = document.elementFromPoint(summary.getBoundingClientRect().left + 30, summary.getBoundingClientRect().top + 8);
      t.need(!!top && (top === summary || summary.contains(top)), label + ': with "Guide check" scrolled, its heading is under ' + (top ? top.tagName : 'nothing'));
      said.scrollIntoView({ block: 'nearest' });
      t.need(u.unseen(said) === null, label + ': the sentence of "Guide check" is ' + u.unseen(said) + ' after being scrolled to');
      section.scrollTop = 0;
      // A section marked "Must fix" keeps its room when another section is opened beside it: "Model check" opened by
      // its heading gives way first (it may be left with its heading only), and the fault can still be read.
      const other = [...document.querySelectorAll('.panel .check')].find((each) => each !== section);
      if (other && !other.open) {
        const had = section.getBoundingClientRect().height;
        // (Opened as the browser opens it, without a press on the page: a press would stop the blow-up that is playing.)
        other.open = true;
        await t.sleep(300);
        const has = section.getBoundingClientRect().height;
        t.need(other.open && has >= had - 0.5, label + ': with "' + other.querySelector('summary').innerText.replace(/\s+/g, ' ').trim().slice(0, 30) + '" opened as well, "Guide check" (Must fix) is left ' + Math.round(has) + ' px; it had ' + Math.round(had));
        t.need(u.unseen(summary) === null && u.unseen(said) === null, label + ': with both sections open the heading of "Guide check" is ' + (u.unseen(summary) ?? 'in view') + ' and its sentence is ' + (u.unseen(said) ?? 'in view'));
        for (const each of document.querySelectorAll('.panel .check summary')) t.need(u.unseen(each) === null, label + ': with both sections open the heading "' + each.innerText.replace(/\s+/g, ' ').trim().slice(0, 40) + '" is ' + u.unseen(each));
        // ...and the section that was opened shows something: at least one whole line of it is in view under its heading.
        // (A line of text, not a whole paragraph: each line box of the section's words, taken from the page's own layout.
        // Whole means: under the section's heading, inside the section, inside the panel's body and the window, and on top there.)
        const heading = other.querySelector('summary').getBoundingClientRect();
        const box = other.getBoundingClientRect();
        const body = other.closest('.panel-body').getBoundingClientRect();
        let whole = 0;
        for (const words of other.querySelectorAll('p, li')) {
          const range = document.createRange();
          range.selectNodeContents(words);
          const seenTops = new Set();
          for (const line of range.getClientRects()) {
            if (line.width < 20 || seenTops.has(Math.round(line.top))) continue;
            seenTops.add(Math.round(line.top));
            if (line.top < heading.bottom - 0.5 || line.bottom > Math.min(box.bottom, body.bottom, innerHeight) + 0.5 || line.top < body.top - 0.5) continue;
            const top = document.elementFromPoint(line.left + Math.min(line.width / 2, 40), (line.top + line.bottom) / 2);
            if (top && other.contains(top) && !top.closest('summary')) whole += 1;
          }
        }
        t.need(whole >= 1, label + ': with both sections open no whole line of "' + other.querySelector('summary').innerText.replace(/\s+/g, ' ').trim().slice(0, 30) + '" is in view (the section is ' + Math.round(box.height) + ' px tall and holds ' + other.scrollHeight + ')');
        window.__bothOpen = { wholeLines: whole, height: Math.round(box.height) };
        other.open = false;
        await t.sleep(300);
        t.need(!other.open, label + ': the other section could not be closed again');
      }
    }
    return words.slice(0, 300) + (window.__bothOpen ? ' [with "Model check" opened too: ' + window.__bothOpen.wholeLines + ' whole line(s) of it in view, in ' + window.__bothOpen.height + ' px]' : '');
  };
  // The two helpers above go into the page beside the others.
  const jf = (fn, values) => 'window.__modelOnly = window.__modelOnly || (' + modelOnly.toString() + '); window.__guideCheckSays = window.__guideCheckSays || (' + guideCheckSays.toString() + '); ' + ju(fn, values);
  const faults = [
    {
      name: 'a fresh visit: no saved place, no warning read; the address names the guide with one fault in its guide.json',
      eval: js(async () => {
        await window.__setup();
        sessionStorage.clear();
        for (const key of Object.keys(localStorage)) if (key.startsWith('ag-')) localStorage.removeItem(key);
        localStorage.setItem('ag-look', 'studio');
        history.replaceState(null, '', '?q=low#/g/' + window.__values.id);
        return location.search + location.hash;
      }, { id: faulty.broken }),
    },
    {
      name: `a guide.json with one fault (a field called "${faulty.field}" on step ${faulty.step + 1}): the model opens to look around, there is no way into the steps, and "Guide check" says why`,
      reload: true,
      eval: jf(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const { id, sentence } = window.__values;
        const label = 'a guide.json with one fault';
        await g.walk.ready;
        const check = g.walk.check();
        const fails = check.problems.filter((problem) => problem.level === 'fail');
        t.need(check.result === 'fail' && fails.length === 1 && fails[0].code === 'FIELD_UNKNOWN' && fails[0].message === sentence, label + ': the check gives ' + check.result + ': ' + JSON.stringify(check.problems.map((problem) => problem.level + ' ' + problem.code + ': ' + problem.message)));
        const said = await window.__guideCheckSays(label, 'Guide check: 1 to fix', [sentence, 'The step-by-step instructions have problems, so they are switched off. The model still opens.']);
        const drawn = await window.__modelOnly(label, id);
        return { check: check.result, problems: check.problems.length, guideCheck: said, parts: g.stats().parts, rowsOfThePartsListInView: window.__rowsInView, framesAtRest: drawn };
      }, { id: faulty.broken, sentence: faultSentence }),
      wait: 300,
      shot: 'f01-guide-with-one-fault',
    },
    { name: 'a phone, upright: 375 x 812 (the guide with one fault is still open)', size: [375, 812], wait: 700 },
    {
      name: 'on a phone one visible line by the title says that the steps are switched off, and where to read why',
      eval: jf(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        await t.settle(8000, 500);
        const line = document.getElementById('steps-off');
        if (!t.need(!!line && t.shown(line), 'a phone, a guide that fails its check: nothing on the page says that the steps are switched off')) return null;
        const words = line.innerText.replace(/\s+/g, ' ').trim();
        t.need(words === '! Steps switched off. Guide check, under the parts list, says why.', 'the line reads "' + words + '"');
        t.need(u.unseen(line) === null, 'the line is ' + u.unseen(line));
        const title = document.querySelector('.panel-head h1').getBoundingClientRect();
        const box = line.getBoundingClientRect();
        t.need(box.top >= title.top - 1 && box.top - title.bottom < 40, 'the line is not by the title: it starts ' + Math.round(box.top - title.bottom) + ' px under it');
        t.need(document.documentElement.scrollWidth <= innerWidth + 1, 'the page scrolls sideways');
        u.faults('a phone, a guide that fails its check');
        // "Guide check" is where the line says it is: under the parts list, once the sheet is pulled up.
        const toggle = document.querySelector('.sheet-toggle');
        toggle.click();
        await t.sleep(500);
        const section = document.querySelector('.guide-check');
        const list = document.querySelector('.part-list');
        t.need(!!section && t.shown(section) && !!list && !!(list.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING), '"Guide check" is not under the parts list in the sheet');
        toggle.click();
        await t.sleep(400);
        return { words, box: [Math.round(box.left), Math.round(box.top), Math.round(box.width), Math.round(box.height)] };
      }),
      wait: 200,
      shot: 'f01b-phone-steps-off',
    },
    { name: 'back to 960 x 540', size: [960, 540], wait: 700 },
    openGuide(faulty.cut),
    {
      name: 'a guide.json cut short part of the way through: the model opens to look around, there is no way into the steps, and "Guide check" says the file is damaged',
      reload: true,
      eval: jf(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const { id, sentence } = window.__values;
        const label = 'a guide.json cut short';
        await g.walk.ready;
        const check = g.walk.check();
        t.need(check.result === 'fail' && check.problems.length === 1 && check.problems[0].code === 'GUIDE_UNREADABLE' && check.problems[0].message === sentence, label + ': the check gives ' + check.result + ': ' + JSON.stringify(check.problems));
        const said = await window.__guideCheckSays(label, 'Guide check: the steps could not be read', [sentence, 'The model still opens. The step-by-step instructions are switched off until this is put right.']);
        const drawn = await window.__modelOnly(label, id);
        return { check: check.result, guideCheck: said, parts: g.stats().parts, rowsOfThePartsListInView: window.__rowsInView, framesAtRest: drawn };
      }, { id: faulty.cut, sentence: CUT_SENTENCE }),
      wait: 300,
      shot: 'f02-guide-cut-short',
    },
    openGuide('standin-4u'),
    {
      name: 'the sound stand-in, served from the same copy: its check passes, the button into the steps is there, and no "Guide check" is shown (so the two checks above can tell the difference)',
      reload: true,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const u = await window.__walkUi();
        await g.walk.ready;
        const check = g.walk.check();
        t.need(check.result === 'pass' && g.walk.steps().length === window.__values.count, 'the sound stand-in: its check gives ' + check.result + ' and ' + g.walk.steps().length + ' steps');
        t.need(t.shown(document.getElementById('build-open')) && u.text('#build-open') === 'Build it step by step', 'the sound stand-in has no button "Build it step by step": ' + u.text('#build-open'));
        t.need(!document.querySelector('.guide-check'), 'the sound stand-in shows a "Guide check" section: ' + u.text('.guide-check').slice(0, 200));
        return { check: check.result, steps: g.walk.steps().length, button: u.text('#build-open') };
      }, { count }),
      wait: 300,
      shot: 'f03-sound-guide-beside-them',
    },
    {
      name: 'the address always names the guide on screen, and the keyboard is never left on the page body: while the stand-in is being built the guide is changed by its address and by a link to a step, to a guide with no steps, to a faulty one, to one that does not exist, and back (also by the browser\'s Back)',
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const { sound, broken, cut, other } = window.__values;
        const seen = [];
        // The keyboard: what has it, by name; and whether it is on nothing (the page body).
        const onBody = () => !document.activeElement || document.activeElement === document.body || document.activeElement === document.documentElement;
        const holder = () => {
          const active = document.activeElement;
          if (onBody()) return 'the page body';
          return active.id ? '#' + active.id : active.tagName.toLowerCase() + (active.className ? '.' + String(active.className).split(' ')[0] : '') + (active.parentElement && active.parentElement.className ? ' in .' + String(active.parentElement.className).split(' ')[0] : '');
        };
        // How often the keyboard was found on the page body while a new guide was on its way (looked at every 100 ms).
        let lostOnTheWay = 0;
        // Waits until the guide named is on screen (or 20 s have passed), its instructions are read and the page is at rest.
        const opened = async (id) => {
          const start = performance.now();
          await t.sleep(80);
          while (g.guideOpen() !== id && performance.now() - start < 20000) {
            if (onBody()) lostOnTheWay += 1;
            await t.sleep(100);
          }
          await g.walk.ready;
          await g.walk.settled();
          // A guide opened with no step named plays its blow-up; that is waited for too.
          while (['waiting', 'playing'].includes(g.autoplay()) && performance.now() - start < 32000) await t.sleep(250);
          await t.settle(8000, 500);
        };
        // The guide on screen is the one the address names; a step in the address is the step on screen.
        const agree = (label, id, step) => {
          const hash = location.hash;
          const named = decodeURIComponent((/^#\/g\/([^/?#]+)/.exec(hash) || [])[1] || '');
          const player = g.walk.player();
          t.need(g.guideOpen() === id, label + ': the page shows the guide "' + g.guideOpen() + '", not "' + id + '"');
          t.need(named === g.guideOpen(), label + ': the page shows the guide "' + g.guideOpen() + '" and the address names "' + named + '" (' + hash + ')');
          if (step) t.need(player.mode === 'build' && player.n === step && g.walk.state().mode === 'build' && hash === '#/g/' + id + '?s=' + step, label + ': step ' + step + ' is not on screen under its own address: ' + hash + ' ' + JSON.stringify(player));
          else t.need(player.mode === 'look' && g.walk.state().mode === 'look' && !document.querySelector('.step-panel'), label + ': the page is not in "Look around": ' + JSON.stringify(player));
          seen.push(label + ' -> on screen "' + g.guideOpen() + '", address ' + hash + ', keyboard on ' + holder());
        };
        // After a change of guide the keyboard is on the new page: never on the body, on something in view, and
        // where it belongs (`where` names the place: the step, the page's heading, "Guide check", the problem card).
        // A screen reader was told which guide is shown: the live region names the title the page's heading shows.
        const keyboard = (label, where) => {
          const active = document.activeElement;
          if (!t.need(!onBody(), label + ': the keyboard is on the page body')) return;
          const r = active.getBoundingClientRect();
          t.need(r.width > 0 && r.height > 0 && r.top >= -0.5 && r.left >= -0.5 && r.bottom <= innerHeight + 0.5 && r.right <= innerWidth + 0.5, label + ': the keyboard is on ' + holder() + ', which is not in view: ' + JSON.stringify(t.rect(active)));
          const places = {
            step: () => active.id === 'step-title' || active.id === 'step-card',
            heading: () => active.id === 'guide-title' && active.tagName === 'H1',
            check: () => active.tagName === 'SUMMARY' && !!active.closest('.guide-check'),
            problem: () => active.id === 'problem-title' && !!active.closest('.status-card'),
          };
          t.need(places[where](), label + ': the keyboard is on ' + holder() + '; it belongs on ' + { step: 'the step', heading: 'the page\'s main heading', check: 'the heading of "Guide check"', problem: 'the heading of the card that says what went wrong' }[where]);
          // The ring shows: a heading that was given the keyboard has an outline however it got it.
          if (where === 'heading' || where === 'problem') t.need(parseFloat(getComputedStyle(active).outlineWidth) >= 2 && getComputedStyle(active).outlineStyle !== 'none', label + ': the heading that has the keyboard shows no ring');
          const live = document.getElementById('guide-live');
          const said = live ? live.textContent.trim() : '(no live region)';
          const wanted = where === 'problem' ? active.textContent.trim() : (document.getElementById('guide-title') || document.querySelector('.step-panel h1, .step-panel .step-guide') || { textContent: g.guideOpen() || '' }).textContent.trim();
          t.need(!!live && live.getAttribute('aria-live') === 'polite' && (where === 'step' ? said.startsWith('Now showing: ') : said.includes(wanted)), label + ': a screen reader was told "' + said + '"; the page shows "' + wanted + '"');
        };
        const hasOther = (await fetch('guides/' + other + '/parts.json')).ok;
        if (!hasOther) t.skip('the built site has no guide "' + other + '" (one with no steps): changing to it and back was not checked');

        await g.walk.start(4);
        agree('building the stand-in at step 4', sound, 4);
        if (hasOther) {
          // By the address alone, to a guide that has no steps.
          location.hash = '#/g/' + other;
          await opened(other);
          agree('from step 4 of the stand-in, the address is changed to "' + other + '"', other, null);
          keyboard('from step 4 of the stand-in, the address is changed to "' + other + '"', 'heading');
          t.need(g.walk.steps().length === 0 && !document.getElementById('build-open'), 'the guide "' + other + '" offers steps: this check was written for a guide with none');
          // Back by a link straight to a step.
          location.hash = '#/g/' + sound + '?s=3';
          await opened(sound);
          agree('from "' + other + '", a link to step 3 of the stand-in', sound, 3);
          keyboard('from "' + other + '", a link to step 3 of the stand-in', 'step');
          // While building: a link to a step of the other guide (which has none).
          location.hash = '#/g/' + other + '?s=2';
          await opened(other);
          agree('from step 3 of the stand-in, a link to step 2 of "' + other + '"', other, null);
          keyboard('from step 3 of the stand-in, a link to step 2 of "' + other + '"', 'heading');
          // The browser's Back button: the stand-in again, at the step that was left.
          history.back();
          await opened(sound);
          agree('the browser\'s Back button, from "' + other + '"', sound, 3);
          keyboard('the browser\'s Back button, from "' + other + '"', 'step');
        } else {
          await g.walk.goTo(3);
        }
        // While building: a link to a step of the guide whose guide.json has a fault.
        location.hash = '#/g/' + broken + '?s=3';
        await opened(broken);
        agree('from step 3 of the stand-in, a link to step 3 of the guide with one fault', broken, null);
        t.need(t.shown(document.querySelector('.guide-check')) && g.walk.check().result === 'fail', 'the guide with one fault is on screen without its "Guide check"');
        keyboard('from step 3 of the stand-in, a link to step 3 of the guide with one fault', 'check');
        // From a faulty guide to a step of the sound one, then away again by the address alone, to the one cut short.
        location.hash = '#/g/' + sound + '?s=5';
        await opened(sound);
        agree('from the guide with one fault, a link to step 5 of the stand-in', sound, 5);
        keyboard('from the guide with one fault, a link to step 5 of the stand-in', 'step');
        // With the Steps list open: the list goes with the guide, and the keyboard with it.
        document.getElementById('steps-open')?.click();
        await t.sleep(400);
        const listOpen = !!document.querySelector('dialog[open]');
        if (!listOpen) t.skip('the Steps list did not open by its button, so a change of guide with it open was not checked');
        // To a guide that does not exist: the card that says so has the keyboard on its heading.
        location.hash = '#/g/nope';
        {
          const start = performance.now();
          await t.sleep(80);
          while (!document.querySelector('.status-card[role="alert"]') && performance.now() - start < 20000) {
            if (onBody()) lostOnTheWay += 1;
            await t.sleep(100);
          }
          await t.settle(6000, 500);
        }
        t.need(!!document.querySelector('.status-card[role="alert"]') && location.hash === '#/g/nope' && !document.querySelector('dialog[open]'), 'the address names a guide that does not exist: the page shows ' + (document.querySelector('.status-card') ? '"' + document.querySelector('.status-card').innerText.slice(0, 80) + '"' : 'no card') + ' under ' + location.hash + (document.querySelector('dialog[open]') ? ', with a dialog still open' : ''));
        seen.push('the address names a guide that does not exist' + (listOpen ? ' (the Steps list was open)' : '') + ' -> ' + location.hash + ', keyboard on ' + holder());
        keyboard('the address names a guide that does not exist', 'problem');
        // Back: the stand-in at the step that was left.
        history.back();
        await opened(sound);
        agree('the browser\'s Back button, from the guide that does not exist', sound, 5);
        keyboard('the browser\'s Back button, from the guide that does not exist', 'step');
        location.hash = '#/g/' + cut;
        await opened(cut);
        agree('from step 5 of the stand-in, the address is changed to the guide cut short', cut, null);
        keyboard('from step 5 of the stand-in, the address is changed to the guide cut short', 'check');
        t.need(lostOnTheWay === 0, 'while a new guide was on its way the keyboard was found on the page body ' + lostOnTheWay + ' time(s) (looked at every 100 ms)');
        seen.push('keyboard found on the page body while a guide was on its way: ' + lostOnTheWay + ' time(s)');
        sessionStorage.setItem('shotGuideWanted', cut);
        return seen;
      }, { sound: 'standin-4u', broken: faulty.broken, cut: faulty.cut, other: 'spike' }),
      wait: 300,
      shot: 'f04-guide-changed-while-building',
    },
    {
      name: 'loaded again from the address as it now stands: the same guide opens (a reload, a bookmark or a copied link goes where the page was)',
      reload: true,
      eval: ju(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        await g.ready.catch(() => {});
        await g.walk.ready;
        const wanted = sessionStorage.getItem('shotGuideWanted');
        const named = decodeURIComponent((/^#\/g\/([^/?#]+)/.exec(location.hash) || [])[1] || '');
        t.need(!!wanted && g.guideOpen() === wanted && named === wanted, 'after loading the page again the guide on screen is "' + g.guideOpen() + '" and the address names "' + named + '"; before it the page showed "' + wanted + '"');
        return { onScreen: g.guideOpen(), address: location.hash };
      }),
      wait: 300,
    },
    { name: 'verdict', eval: js(verdict) },
  ];

  return { 'walk-ui': ui, 'walk-links': links, 'walk-phone': phone, 'walk-faults': faults };
}
