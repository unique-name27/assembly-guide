// The step lists for the checks of "Write the steps" (tools/shots/make-steps.mjs writes them out;
// tools/shots/run.mjs runs them). All at 960 x 540, low tier, one at a time:
//
//   write-keys     the keys-only authoring run. Real key presses only, from the way in to the saved
//                  guide; the one thing the harness does that a keyboard cannot is put the file
//                  steps-messy.xlsx into the file control. Tab and Enter to "Write the steps"; the
//                  file; on "What we found" the "Description" column is changed with the arrow keys
//                  (and put back), "Check these choices", "Continue"; then every open item: T, and
//                  the keys of fixtures/.../expected/steps-messy.decisions.json (a button; the chooser
//                  by typing in its search box, Arrow Down, Enter; "Which ones" by arrows and Space;
//                  "Put them in order" by Move up); a step moved by Alt+Arrow Down and back by
//                  Alt+Arrow Up; P, N three times, Tab to "Back to writing"; Tab to "Finish"; Enter on
//                  "Save the finished guide". The keys are worked out in the page as it is (how
//                  many Tabs lead to a button is counted from the page's own controls) and then
//                  pressed for real. After every batch of keys the keyboard is on something in the
//                  page, and the address is ".../write".
//                  Then, on the Word procedure: each of its confirmations (one answer each) settled by
//                  T, Tab, Enter sent in ONE batch, 0 to 30 ms apart, three times over (the steps are
//                  in tools/shots/write-fixes.mjs).
//   write-fixes    the keys and the layout of the mode, promise by promise (tools/shots/write-fixes.mjs)
//   write-second   what the second check of the mode still found, promise by promise (tools/shots/write-second.mjs)
//   write-third    what the third check of the mode still found, promise by promise (tools/shots/write-third.mjs)
//   write-fourth, write-fourth-picture
//                  what the fourth check of the mode still found, promise by promise (tools/shots/write-fourth.mjs)
//   write-fifth, write-fifth-small
//                  what the fifth check of the mode still found, promise by promise (tools/shots/write-fifth.mjs)
//   write-sixth, write-sixth-small, write-sixth-stills
//                  what the fifth check found on the screens, promise by promise, and the stills of that round (tools/shots/write-sixth.mjs)
//   write-stills-torque
//                  the stills of the torque questions, for the design check: those of the fourth round (the end of
//                  tools/shots/write-fourth.mjs), then those of the fifth (the end of tools/shots/write-fifth.mjs)
//   own-lines      two pieces side by side in the step's colour read as two (their own lines, their own seat frames), in
//                  the player, on the print page and here, and no two marks lie on one another (tools/shots/own-lines.mjs)
//   write-wide     a still of every state, each with the texts the screens must show
//   write-draft    two decisions, a reload (the same card, both decisions), the draft in the list,
//                  saved as a file, deleted, opened again from the file; a draft changed by another
//                  page; then with "?idb=off" (the browser keeps nothing): the standing sentence, and
//                  the flow still ends in a saved guide
//   write-preview  the draft in the real player: the band, no change of address, "Share" unavailable,
//                  a tick in the preview that the published guide does not get, Escape pauses and
//                  does not leave, "Back to writing" lands on the step's title, a reload during a
//                  preview opens the review
//
// Every run also checks, on each screen: nothing drawn while nothing happens, no control outside
// the window, under a panel or smaller than 44 px, and the keyboard never on the page itself.
//
// Nothing expected is a count typed in by hand: the decisions and the expected guide are read
// from the fixture files; the three sentences of the seeded errors are typed here from the rules
// that word them (specification 1.12), not copied from a run.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fifthRuns } from './write-fifth.mjs';
import { sixthRuns } from './write-sixth.mjs';
import { fixRuns } from './write-fixes.mjs';
import { fourthRuns } from './write-fourth.mjs';
import { moreRuns } from './write-more.mjs';
import { ownLineRuns } from './own-lines.mjs';
import { secondRuns } from './write-second.mjs';
import { thirdRuns } from './write-third.mjs';

/** The time the runs take as "now", so that a saved guide is the same file on any day: the day the expected files were written for. */
const NOW = '2026-11-14T09:00:00.000Z';

/** The three seeded errors of steps-messy.xlsx, as the page must word them. */
const SEEDED = [
  'Part number M321R8GA0BB0-CQKZI is not in the model. M321R8GA0BB0-CQKZJ is, and one character is different. It may be the same part with a typing slip, or another part.',
  'Your file says 8. In the model, 9 of these hold down the mainboard.',
  'The part number SNK-P0088AP4 belongs to the heatsinks in the model, but the name "Processor" fits PK8071305072902_CPU.',
];

// ---------------------------------------------------------------------------------------------
// Helpers installed in the page beside the others (window.__setup, window.__walkUi).
// ---------------------------------------------------------------------------------------------
const writeKit = async () => {
  if (window.__wk) return window.__wk;
  const t = await window.__setup();
  const u = await window.__walkUi();
  const g = window.__guide;
  const w = g.write;
  const k = { used: new Set(), pending: null, phase: 't', oneAnswer: [], seen: {}, addresses: new Set(), stills: {}, data: null };
  const keep = (name, value) => sessionStorage.setItem('writeKit:' + name, JSON.stringify(value));
  const kept = (name, fallback = null) => JSON.parse(sessionStorage.getItem('writeKit:' + name) ?? JSON.stringify(fallback));
  k.keep = keep;
  k.kept = kept;
  k.text = (selector) => (document.querySelector(selector)?.innerText ?? '').replace(/\s+/g, ' ').trim();
  k.wait = async (test, label, ms = 8000) => {
    const start = performance.now();
    while (performance.now() - start < ms) {
      if (test()) return true;
      await t.sleep(60);
    }
    return t.need(false, label + ': waited ' + ms + ' ms and it did not happen');
  };
  // ---- what Tab reaches, in order ----
  k.tabbables = () => {
    const open = document.querySelector('dialog[open]');
    const all = [...(open ?? document).querySelectorAll('a[href], button, input, select, textarea, summary, canvas, [tabindex]')];
    // What stands inside a folded section (a <details> that is not open) cannot be reached by Tab, although this
    // browser still gives it a place on the page when asked; only the section's own heading can.
    const folded = (el) => {
      for (let section = el.closest('details:not([open])'); section; section = section.parentElement?.closest('details:not([open])') ?? null) {
        if (!(el.tagName === 'SUMMARY' && el.parentElement === section)) return true;
      }
      return false;
    };
    return all.filter((el) => {
      if (el.tabIndex < 0 || el.disabled || el.getClientRects().length === 0 || folded(el)) return false;
      if (el.type === 'radio') {
        const group = [...document.querySelectorAll('input[type="radio"][name="' + el.name + '"]')];
        const stop = group.find((each) => each.checked) ?? group[0];
        if (stop !== el) return false;
      }
      return true;
    });
  };
  // The Tab (or Shift+Tab) presses that take the keyboard from one element to another.
  k.tabs = (from, to) => {
    const list = k.tabbables();
    const b = list.indexOf(to);
    if (b < 0) throw new Error('Tab cannot reach "' + (to ? to.id || to.tagName : 'nothing') + '": it is not a control that is on the page');
    const a = list.indexOf(from);
    if (a >= 0) return a <= b ? Array(b - a).fill('Tab') : Array(a - b).fill('Shift+Tab');
    if (!from || from === document.body || from === document.documentElement) return Array(b + 1).fill('Tab');
    // The keyboard is on a heading (it takes the keyboard but is not a Tab stop): Tab goes to the next control after it.
    let next = list.findIndex((el) => from.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
    if (next < 0) next = list.length;
    return b >= next ? Array(b - next + 1).fill('Tab') : Array(next - b).fill('Shift+Tab');
  };
  k.to = (id) => {
    const element = document.getElementById(id);
    if (!element) throw new Error('there is no #' + id + ' on the page');
    return k.tabs(document.activeElement, element);
  };
  k.arrows = (from, to) => Array(Math.abs(to - from)).fill(to > from ? 'ArrowDown' : 'ArrowUp');
  const stable = (value) => JSON.stringify(value, (key, each) => (each && typeof each === 'object' && !Array.isArray(each) ? Object.fromEntries(Object.keys(each).sort().map((name) => [name, each[name]])) : each));
  k.same = (a, b) => stable(a) === stable(b);

  // ---- checks made after every batch of keys ----
  k.check = (label) => {
    k.addresses.add(location.hash);
    u.keyboard(label);
    const open = w.questions().map((question) => question.message);
    const card = document.getElementById('write-card')?.innerText.replace(/\s+/g, ' ') ?? '';
    for (const sentence of k.data?.seeded ?? []) if (!k.seen[sentence] && open.includes(sentence) && card.includes(sentence)) k.seen[sentence] = true;
    return { screen: w.screen(), open: open.length, on: u.focusName() };
  };
  // A still that is due once: true the first time its moment has come.
  k.still = (name) => {
    if (k.stills[name]) return false;
    const card = document.getElementById('write-card')?.innerText.replace(/\s+/g, ' ') ?? '';
    const due =
      name === 'seeded'
        ? (k.data?.seeded ?? []).some((sentence) => card.includes(sentence)) && /^row-\d+-title$/.test(document.activeElement?.id ?? '')
        : name === 'chooser'
          ? !!document.getElementById('choose-card') && (document.getElementById('choose-search')?.value ?? '') !== ''
          : name === 'which'
            ? !!document.getElementById('which-card') && k.text('#which-title') === 'Which 9 of the 42?'
            : false;
    if (due) k.stills[name] = true;
    return due;
  };
  k.done = () => {
    if (!k.data) return false;
    if (w.screen() !== 'review' || document.querySelector('dialog[open]') || document.getElementById('choose-card') || document.getElementById('which-card')) return false;
    const note = k.data.decisions.find((each) => each.type === 'tool-note');
    const noted = !note || (w.draft()?.tools[note.key]?.note ?? '') === note.note;
    return noted && w.questions().length === 0;
  };

  // ---- the next keys of the keys-only run ----
  k.next = () => {
    const d = k.data;
    const active = document.activeElement;
    const dialog = document.querySelector('dialog[open]');
    const draft = w.draft();
    const note = d.decisions.find((each) => each.type === 'tool-note');
    const noteNow = note ? (draft.tools[note.key]?.note ?? '') : '';
    if (dialog) {
      if (dialog.id === 'write-more-dialog' && note) {
        const field = document.getElementById('about-tool-' + (Object.keys(draft.tools).indexOf(note.key) + 1));
        if (!field) throw new Error('"More" has no field for the tool ' + note.key);
        if (noteNow === note.note) return ['Escape'];
        if (field.value !== note.note) {
          if (!note.note.startsWith(field.value)) return [...k.tabs(active, field), ...Array(field.value.length).fill('Backspace')];
          return [...k.tabs(active, field), ...note.note.slice(field.value.length)];
        }
        return [...k.tabs(active, document.getElementById('about-use')), 'Enter'];
      }
      return ['Escape'];
    }
    const choose = document.getElementById('choose-card');
    if (choose) {
      const p = k.pending;
      if (!p) throw new Error('"Choose the part" is open and no decision asked for it');
      const id = p.decision.type === 'bind-group' ? (p.decision.group.startsWith('g:') ? p.decision.group : 'g:' + p.decision.group) : p.decision.kind;
      const search = document.getElementById('choose-search');
      const subs = document.getElementById('choose-subs');
      if (p.decision.type === 'bind-group' && !subs.checked) return [...k.tabs(active, subs), 'Space'];
      const rows = [...choose.querySelectorAll('#choose-list [data-key]')];
      const at = rows.findIndex((row) => row.dataset.key === id);
      if (at < 0) {
        if (search.value !== '') return [...k.tabs(active, search), ...Array(search.value.length).fill('Backspace')];
        throw new Error('"Choose the part" does not list ' + id);
      }
      // The search box is used once per choice, with the first word of the part's CAD name.
      const word = (rows[at].querySelector('.pick-title')?.innerText ?? '').split(/[^A-Za-z0-9]+/).filter(Boolean)[0] ?? '';
      if (p.decision.type === 'bind' && !p.typed && search.value === '' && word.length >= 3) {
        p.typed = true;
        return [...k.tabs(active, search), ...word.toLowerCase()];
      }
      const stop = choose.querySelector('#choose-list [tabindex="0"]');
      const from = Number(stop?.dataset.row ?? 0);
      const into = active === search ? ['ArrowDown'] : active?.closest('#choose-list') ? [] : [...k.tabs(active, search), 'ArrowDown'];
      return [...into, ...k.arrows(from, at), 'Enter'];
    }
    const which = document.getElementById('which-card');
    if (which) {
      const p = k.pending;
      if (!p) throw new Error('"Which ones" is open and no decision asked for it');
      const rows = [...which.querySelectorAll('#which-parts [data-key]')];
      const nameOf = (row) => (row.querySelector('.pick-title')?.innerText ?? '').replace(/^\d+\.\s*/, '').trim();
      const wanted = p.decision.pieces.map((piece) => String(piece).split('/').pop().replace(/#\d+$/, ''));
      const use = document.getElementById('which-use');
      if (p.decision.ordered) {
        if (!document.getElementById('which-ordered').checked) throw new Error('"These go in a set order" is not ticked');
        const now = rows.map(nameOf);
        const i = wanted.findIndex((name, index) => now[index] !== name);
        if (i < 0 && now.length === wanted.length) return [...k.tabs(active, use), 'Enter'];
        const j = now.indexOf(wanted[i]);
        if (j < i) throw new Error('"Which ones" does not hold ' + wanted[i] + ' to put in place ' + (i + 1));
        const stop = which.querySelector('#which-parts [tabindex="0"]');
        return [...k.tabs(active, stop), ...k.arrows(Number(stop.dataset.row), j), ...k.tabs(stop, document.getElementById('which-up')), ...Array(j - i).fill('Enter')];
      }
      const ticked = rows.filter((row) => row.getAttribute('aria-selected') === 'true').map(nameOf);
      if (ticked.length === wanted.length && wanted.every((name) => ticked.includes(name))) return [...k.tabs(active, use), 'Enter'];
      const pieceOf = Object.fromEntries(rows.map((row) => [nameOf(row), row.dataset.key.slice(1)]));
      const wantedPieces = wanted.map((name) => pieceOf[name]).sort().join(',');
      const groups = [...which.querySelectorAll('#which-groups [data-key]')];
      const group = groups.findIndex((row) => row.getAttribute('aria-disabled') !== 'true' && (row.dataset.key.split(':')[1] ?? '').split(',').sort().join(',') === wantedPieces);
      if (group >= 0 && ticked.length === 0) {
        const stop = which.querySelector('#which-groups [tabindex="0"]');
        return [...k.tabs(active, stop), ...k.arrows(Number(stop.dataset.row), group), 'Space'];
      }
      const details = document.getElementById('which-one-by-one');
      if (!details.open) return [...k.tabs(active, details.querySelector('summary')), 'Enter'];
      const extra = ticked.find((name) => !wanted.includes(name));
      const name = extra ?? wanted.find((each) => !ticked.includes(each));
      const at = rows.findIndex((row) => nameOf(row) === name);
      const stop = which.querySelector('#which-parts [tabindex="0"]');
      return [...k.tabs(active, stop), ...k.arrows(Number(stop.dataset.row), at), 'Space'];
    }
    // The extra line for a tool is typed in "More".
    if (note && noteNow !== note.note) return [...k.to('write-more'), 'Enter'];
    if (k.phase === 't') {
      k.phase = 'answer';
      return ['t'];
    }
    // The keyboard is on the heading of an open item: find the item, and the decision for it.
    const heading = active && /^(row-\d+-title|ask-\d+-title|card-title)$/.test(active.id) ? active : null;
    if (!heading) return ['t'];
    const open = w.answers();
    let question = null;
    let prefix = heading.id.replace(/-title$/, '');
    if (heading.id === 'card-title') {
      const step = draft.steps[w.state().card - 1];
      question = open.find((each) => (each.code === 'STEP_SUGGESTED' || each.code === 'STEP_READ') && each.step === step?.id) ?? null;
    } else if (prefix.startsWith('row-')) {
      const key = heading.closest('[data-row]')?.dataset.row;
      question = open.find((each) => each.row === key) ?? null;
    } else {
      const sentence = (heading.parentElement?.querySelector('.w-sentence')?.innerText ?? '').replace(/\s+/g, ' ').trim();
      question = open.find((each) => each.row === undefined && each.message.replace(/\s+/g, ' ').trim() === sentence) ?? null;
    }
    if (!question) return ['t'];
    for (let n = 0; n < d.decisions.length; n++) {
      const decision = d.decisions[n];
      if (k.used.has(n) || decision.type === 'tool-note') continue;
      const mine = decision.row !== undefined ? decision.row === question.row : decision.type === 'answer' ? decision.code === question.code && decision.about === question.about : decision.step !== undefined && decision.step === question.step && question.row === undefined;
      if (!mine) continue;
      let at = question.answers.findIndex((answer) => answer.action && k.same(answer.action, decision));
      const direct = at >= 0;
      if (at < 0 && (decision.type === 'bind' || decision.type === 'bind-group')) at = question.answers.findIndex((answer) => answer.opens === 'chooser');
      if (at < 0 && decision.type === 'pieces') at = question.answers.findIndex((answer) => answer.opens === 'which' && (answer.id === 'in-order') === (decision.ordered === true));
      if (at < 0) continue;
      const button = document.getElementById(heading.id === 'card-title' ? 'step-confirm' : prefix + '-answer-' + (at + 1));
      if (!button) throw new Error('the answer "' + question.answers[at].label + '" has no button');
      k.used.add(n);
      if (!direct) k.pending = { decision };
      else if (question.answers.length === 1) k.oneAnswer.push(question.code);
      k.phase = 't';
      return [...k.tabs(heading, button), 'Enter'];
    }
    // Nothing can be done with this item yet (it waits for another): on to the next one.
    return ['t'];
  };

  // ---- for the runs that set the page up through its buttons ----
  // "What we found": the columns are one folded section (open already when one of them says "Please check"). Opens it by its own heading; true when it is open.
  k.openColumns = async () => {
    const section = document.getElementById('found-columns');
    if (section && !section.open) {
      const summary = section.querySelector('summary');
      summary.scrollIntoView({ block: 'nearest' });
      summary.focus();
      summary.click();
      await t.sleep(250);
    }
    return !!section?.open;
  };
  // Presses a control as a person would: it takes the keyboard, then it is pressed.
  k.press = async (id, ms = 250) => {
    const element = document.getElementById(id);
    if (!t.need(!!element && t.shown(element), 'there is no #' + id + ' to press')) return false;
    element.scrollIntoView({ block: 'nearest' });
    element.focus();
    element.click();
    await t.sleep(ms);
    return true;
  };
  // Every decision of the fixture, through the page's own way of changing a draft.
  k.decide = (decisions) => {
    for (const decision of decisions) {
      const said = w.act(decision);
      t.need(said !== 'Nothing was changed.' && said !== '', 'the decision ' + JSON.stringify(decision).slice(0, 120) + ' changed nothing');
    }
    return w.questions().length;
  };
  // Goes to a card by "Back" and "Next".
  k.goCard = async (card) => {
    for (let n = 0; n < 60 && w.state().card !== card; n++) await k.press(w.state().card < card ? 'write-next' : 'write-back', 60);
    await t.sleep(200);
    return t.need(w.state().card === card, 'card ' + card + ' could not be reached: on ' + w.state().card);
  };
  // The card a row is on (0: arrives fitted), from the draft.
  k.cardOfRow = (key) => {
    const draft = w.draft();
    if (draft.fitted.includes(key)) return 0;
    const at = draft.steps.findIndex((step) => step.rows.includes(key));
    return at >= 0 ? at + 1 : draft.steps.length + 1;
  };
  // Puts a row's block on show with the keyboard on its title.
  k.showRow = async (key) => {
    await k.goCard(k.cardOfRow(key));
    const heading = document.querySelector('[data-row="' + CSS.escape(key) + '"] h3');
    if (!t.need(!!heading, 'the row ' + key + ' is not on its card')) return null;
    heading.focus();
    heading.scrollIntoView({ block: 'start' });
    await t.sleep(150);
    return heading;
  };
  // What every state is checked for: nothing drawn at rest, every control whole and big enough, the keyboard on something.
  k.state = async (label, { keyboard = true } = {}) => {
    await t.settle(6000, 400);
    await t.idle(label);
    u.faults(label);
    if (keyboard) u.keyboard(label);
    return label;
  };
  k.clearDrafts = () =>
    new Promise((done) => {
      const request = indexedDB.deleteDatabase('assembly-guide');
      request.onsuccess = request.onerror = request.onblocked = () => done(true);
    });
  window.__wk = k;
  return k;
};

export function writeRuns({ js, verdict, walkKit, walkUi, projectDir, outDir, big, faultGuide }) {
  const KIT = `window.__walkKit = window.__walkKit || (${walkKit.toString()}); window.__walkUi = window.__walkUi || (${walkUi.toString()}); window.__writeKit = window.__writeKit || (${writeKit.toString()});`;
  const jw = (fn, values) => KIT + ' ' + js(fn, values);
  const fixtures = join(projectDir, 'fixtures', 'standin-4u', 'instructions');
  const file = (name) => join(fixtures, name).replace(/\\/g, '/');
  const noFixtures = [{ name: 'the instruction fixtures are missing', eval: js(async () => { throw new Error('fixtures/standin-4u/instructions has no steps-messy.xlsx and its expected files: run "npm run fixtures:instructions" and "npm run fixtures:expected"'); }) }];
  const needed = ['steps-messy.xlsx', 'expected/steps-messy.decisions.json', 'expected/steps-messy.guide.json'];
  if (!needed.every((name) => existsSync(join(fixtures, name)))) return { 'write-keys': noFixtures, 'write-wide': noFixtures, 'write-draft': noFixtures, 'write-preview': noFixtures, 'write-fixes': noFixtures, 'write-second': noFixtures, 'write-third': noFixtures, 'write-fourth': noFixtures, 'write-fourth-picture': noFixtures, 'write-fifth': noFixtures, 'write-fifth-small': noFixtures, 'write-sixth': noFixtures, 'write-sixth-small': noFixtures, 'write-sixth-stills': noFixtures, 'write-stills-torque': noFixtures };
  const decisions = JSON.parse(readFileSync(join(fixtures, 'expected', 'steps-messy.decisions.json'), 'utf8'));
  const expected = readFileSync(join(fixtures, 'expected', 'steps-messy.guide.json'), 'utf8');
  const MESSY = file('steps-messy.xlsx');

  // A fresh visit: nothing saved, no draft kept, the page's own settings as they start; the address asks for the low tier.
  const fresh = (address, name) => [
    {
      name: name ?? 'a fresh visit: no saved place, no draft kept; the address asks for the low tier',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        // (What the run has found so far, and what it could not check, are kept: a run may start afresh more than once.)
        const found = ['shotProblems', 'shotNotChecked'].map((name) => [name, sessionStorage.getItem(name)]);
        sessionStorage.clear();
        for (const [name, value] of found) if (value !== null) sessionStorage.setItem(name, value);
        for (const key of Object.keys(localStorage)) if (key.startsWith('ag-progress:') || key === 'ag-reduce-motion' || key === 'ag-single-keys') localStorage.removeItem(key);
        localStorage.setItem('ag-look', 'studio');
        await k.clearDrafts();
        history.replaceState(null, '', window.__values.address.replace('GUIDE', t.picks.guide));
        return { address: location.search + location.hash };
      }, { address }),
    },
    { name: 'the page is loaded again from scratch', reload: true },
  ];
  // The mode's code and both readers have loaded; the run's clock is set (set-up only: see NOW).
  const ready = {
    name: 'the writing tools and both readers have loaded; "now" is fixed for this run',
    eval: jw(async () => {
      const t = await window.__setup();
      const k = await window.__writeKit();
      const w = window.__guide.write;
      await w.ready();
      w.setNow(window.__values.now);
      await k.wait(() => w.screen() === 'start', 'the start screen');
      await k.wait(() => k.text('#write-readers').startsWith('Ready.'), 'the line that says the readers have loaded');
      return { screen: w.screen(), readers: k.text('#write-readers') };
    }, { now: NOW }),
  };
  const chooseFile = { name: 'the harness puts steps-messy.xlsx into the file control (the one thing a keyboard cannot do here)', files: { selector: '#write-file', paths: [MESSY] }, wait: 600 };
  const found = {
    name: '"What we found" is on screen',
    eval: jw(async () => {
      const k = await window.__writeKit();
      const w = window.__guide.write;
      await k.wait(() => w.screen() === 'found', '"What we found"');
      return { screen: w.screen(), sentence: k.text('#found-sentence') };
    }),
  };
  const toReview = {
    name: '"Continue": the review opens',
    eval: jw(async () => {
      const t = await window.__setup();
      const k = await window.__writeKit();
      const w = window.__guide.write;
      await k.press('found-continue', 400);
      await k.wait(() => w.screen() === 'review', 'the review');
      await w.settled();
      return { screen: w.screen(), state: w.state() };
    }),
  };

  // What the review of the mode found wrong with its keys and its layout: a run of its own, and the batches of T, Tab, Enter that end write-keys (write-fixes.mjs).
  const fixable = ['procedure-clean.docx', 'expected/procedure-clean.decisions.json', 'expected/steps-messy.questions.json'].every((name) => existsSync(join(fixtures, name)));
  const fixes = fixable ? fixRuns({ js, jw, verdict, fresh, ready, file, fixtures, now: NOW }) : { 'write-fixes': noFixtures, fastKeys: noFixtures };

  // ============================================================================================
  // write-keys
  // ============================================================================================
  const loop = [];
  // (Enough rounds for every decision: each needs at most a dozen batches of keys; a round that has nothing to do is left out.)
  const ROUNDS = decisions.length * 6 + 30;
  const going = 'window.__wk ? !window.__wk.done() : false';
  for (let n = 0; n < ROUNDS; n++) {
    loop.push({ when: going, name: 'the next keys', eval: `window.__wk.check('keys-only run, batch ${n + 1}')`, keys: 'window.__wk.next()', wait: 140 });
    {
      loop.push({ when: `window.__wk && window.__wk.still('seeded')`, name: 'still: the first seeded row, with the keyboard on its title', wait: 200, shot: 'keys-3-seeded-row' });
      loop.push({ when: `window.__wk && window.__wk.still('chooser')`, name: 'still: "Choose the part"', wait: 200, shot: 'keys-4-chooser' });
      loop.push({ when: `window.__wk && window.__wk.still('which')`, name: 'still: "Which ones" at 9 of 42', wait: 200, shot: 'keys-5-which-9-of-42' });
    }
  }
  const keysRun = [
    ...fresh('?q=low#/g/GUIDE'),
    {
      name: 'the writing tools are loaded ahead (set-up) and "now" is fixed; then Tab to "Write or change the steps" and Enter',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        await w.ready();
        w.setNow(window.__values.now);
        k.data = { decisions: window.__values.decisions, seeded: window.__values.seeded };
        await t.settle(8000, 500);
        t.need(w.screen() === 'off' && document.documentElement.dataset.mode === 'look', 'the page did not open in "Look around": ' + w.screen());
        t.need(!!document.getElementById('write-open') && k.text('#write-open') === 'Write or change the steps', 'the way in is not there: "' + k.text('#write-open') + '"');
        return { way: k.text('#write-open') };
      }, { now: NOW, decisions, seeded: SEEDED }),
      keys: jw(async () => {
        const k = await window.__writeKit();
        return [...k.to('write-open'), 'Enter'];
      }),
      wait: 900,
    },
    {
      name: 'the start screen: the address is ".../write", the keyboard is on the heading, the model is blown apart',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const g = window.__guide;
        const w = g.write;
        await k.wait(() => w.screen() === 'start', 'the start screen');
        await k.wait(() => k.text('#write-readers').startsWith('Ready.'), 'the readers line');
        await t.settle(8000, 500);
        t.need(location.hash === '#/g/' + t.picks.guide + '/write', 'the address is ' + location.hash);
        t.need(u.focusName() === 'write-title', 'the keyboard is on ' + u.focusName() + ', not on the heading of the start screen');
        t.need(g.exploded() === 1, 'the model is not blown apart: ' + g.exploded());
        t.need(k.text('#write-title').startsWith('Write the steps for '), 'the heading reads "' + k.text('#write-title') + '"');
        t.need(document.body.innerText.includes('Your file is read here, on this computer. Nothing is sent anywhere.'), 'the sentence that nothing is sent is missing');
        t.need(k.text('#write-readers') === 'Ready. You can switch off the network now; this page keeps working.', 'the readers line reads "' + k.text('#write-readers') + '"');
        await k.state('start screen');
        return { title: k.text('#write-title'), exploded: g.exploded() };
      }),
      wait: 200,
      shot: 'keys-1-start',
    },
    chooseFile,
    {
      name: '"What we found": the sentence, what is not kept; the "Description" column is changed with the arrow keys and put back',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        await k.wait(() => w.screen() === 'found', '"What we found"');
        await t.sleep(300);
        t.need(k.text('#found-title') === 'What we found', 'the heading reads "' + k.text('#found-title') + '"');
        t.need(k.text('#found-sentence').startsWith('This looks like a step spreadsheet:') && k.text('#found-sentence').includes('on sheet "Steps"'), 'the sentence reads "' + k.text('#found-sentence') + '"');
        t.need(k.text('#found-unused') === 'Not used and not kept: Unit price, Supplier, Owner.', 'what is not kept reads "' + k.text('#found-unused') + '"');
        t.need(['found-continue'].includes(u.focusName()) || /^found-col-/.test(u.focusName()), 'the keyboard starts on ' + u.focusName());
        // The screen is met at its top: the keyboard is on Continue, which rests at the foot, and the heading and the sentence are in view.
        t.need(u.unseen(document.getElementById('found-title')) === null && u.unseen(document.getElementById('found-sentence')) === null, 'on arrival the top of "What we found" is not in view: the heading is ' + u.unseen(document.getElementById('found-title')));
        await k.state('"What we found"');
        return { sentence: k.text('#found-sentence'), unused: k.text('#found-unused'), on: u.focusName() };
      }),
      // The columns are one folded section (it is open already when one of them says "Please check"): Tab to it and Enter open it.
      keys: jw(async () => {
        const k = await window.__writeKit();
        const section = document.getElementById('found-columns');
        return section && !section.open ? [...k.tabs(document.activeElement, section.querySelector('summary')), 'Enter'] : [];
      }),
      wait: 300,
      shot: 'keys-2-found',
    },
    {
      name: 'the section of columns is open; Tab to the list of the "Description" column, Arrow Down',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        t.need(document.getElementById('found-columns')?.open === true, 'the section of columns did not open');
        const column = [...document.querySelectorAll('.w-column')].find((block) => block.innerText.includes('headed "Description"'));
        t.need(!!column, 'no column is headed "Description"');
        k.description = column?.querySelector('select') ?? null;
        k.keep('description', k.description?.value ?? null);
        t.need(!!k.description && k.description.getClientRects().length > 0, 'the list of the "Description" column is not on show');
        return { open: document.getElementById('found-columns')?.open, description: k.description?.value };
      }),
      keys: jw(async () => {
        const k = await window.__writeKit();
        return [...k.tabs(document.activeElement, k.description), 'ArrowDown'];
      }),
      wait: 200,
    },
    {
      name: 'the arrow key changed the choice; Arrow Up puts it back; Tab to "Check these choices", Enter',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        t.need(document.activeElement === k.description, 'the keyboard is not on the list of the "Description" column');
        t.need(k.description.value !== k.kept('description'), 'Arrow Down did not change the choice for the "Description" column');
        return { now: k.description.value, was: k.kept('description') };
      }),
      keys: jw(async () => {
        const k = await window.__writeKit();
        return ['ArrowUp', ...k.tabs(k.description, document.getElementById('found-check')), 'Enter'];
      }),
      wait: 700,
    },
    {
      name: 'the file was read again with the same choices; the keyboard stayed on the button; Tab to "Continue", Enter',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        t.need(w.said().includes('The file was read again with these choices.'), 'the page did not say that the file was read again: ' + JSON.stringify(w.said().slice(-2)));
        t.need(u.focusName() === 'found-check', 'after "Check these choices" the keyboard is on ' + u.focusName());
        t.need(k.description.isConnected && k.description.value === k.kept('description'), 'the "Description" column is not back as it was');
        return { said: w.said().slice(-1) };
      }),
      keys: jw(async () => {
        const k = await window.__writeKit();
        return [...k.to('found-continue'), 'Enter'];
      }),
      wait: 900,
    },
    {
      name: 'the review: the keyboard is on the card\'s title; D opens "To do"',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        await k.wait(() => w.screen() === 'review', 'the review');
        await w.settled();
        t.need(u.focusName() === 'card-title', 'the keyboard is on ' + u.focusName() + ', not on the title of the first card');
        t.need(w.questions().length > 0 && !w.state().ready, 'a messy file has nothing open');
        t.need(k.text('#write-state').includes(w.questions().length + ' open in all'), 'the head says "' + k.text('#write-state') + '" with ' + w.questions().length + ' open');
        t.need(/^Draft\. Kept in this browser\. Saved \d\d:\d\d\.$/.test(k.text('#write-saved')), 'the line about the draft reads "' + k.text('#write-saved') + '"');
        await k.state('review, first card');
        k.keep('open', w.questions().length);
        return { open: w.questions().length, saved: k.text('#write-saved') };
      }),
      key: ['d'],
      wait: 500,
    },
    {
      name: '"To do" lists what needs the author, then what is worth checking',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        const dialog = document.querySelector('dialog[open]');
        t.need(dialog?.id === 'write-todo-dialog', '"To do" did not open: ' + dialog?.id);
        const headings = [...(dialog?.querySelectorAll('.pick-heading') ?? [])].map((each) => each.innerText.trim());
        t.need(headings[0] === 'Needs you (' + w.questions().length + ')', 'the first heading reads "' + headings[0] + '"');
        t.need(headings.length === 2 && headings[1].startsWith('Worth checking (' + w.worth().length + ')'), 'the headings are ' + JSON.stringify(headings));
        t.need(dialog.querySelectorAll('.pick-row').length === w.questions().length + w.worth().length + 0, 'the list does not hold every item');
        u.faults('"To do"');
        u.keyboard('"To do"');
        return { headings };
      }),
      wait: 200,
      shot: 'keys-6-todo',
    },
    { name: 'Escape closes "To do"', key: ['Escape'], wait: 300 },
    ...loop,
    {
      name: 'every item is settled; S opens "Steps"',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        k.check('after the last decision');
        t.need(w.questions().length === 0, w.questions().length + ' things are still open: ' + JSON.stringify(w.questions().slice(0, 3)));
        t.need(w.state().ready, 'the draft is not ready to save');
        t.need(k.used.size === k.data.decisions.filter((each) => each.type !== 'tool-note').length, 'only ' + k.used.size + ' of the decisions were made by keys');
        for (const sentence of k.data.seeded) t.need(k.seen[sentence] === true, 'this seeded sentence was never on the page as text while it was open: ' + sentence);
        // Three presses for every item with one answer: T, Tab, Enter.
        const paths = w.keyPath();
        const ones = paths.filter((path) => k.oneAnswer.includes(path.code));
        t.need(k.oneAnswer.length > 0 && ones.length >= k.oneAnswer.length, 'no item with one answer was settled by keys: ' + JSON.stringify(paths));
        t.need(ones.every((path) => path.keys === 3), 'an item with one answer took other than 3 presses: ' + JSON.stringify(ones));
        t.need(k.text('#write-state').includes('Ready to save as a guide'), 'the head says "' + k.text('#write-state') + '"');
        await k.state('review, everything settled');
        return { decisions: k.used.size, oneAnswer: ones, paths: paths.length };
      }),
      key: ['s'],
      wait: 500,
    },
    {
      name: 'in "Steps": to a step in the middle, then Alt+Arrow Down moves it later',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        t.need(document.querySelector('dialog[open]')?.id === 'write-outline-dialog', '"Steps" did not open');
        return { rows: document.querySelectorAll('#write-outline-list .pick-row').length };
      }),
      keys: jw(async () => {
        const k = await window.__writeKit();
        const stop = document.querySelector('#write-outline-list [tabindex="0"]');
        // Row 0 is "arrives fitted"; row 3 is step 3.
        return [...k.tabs(document.activeElement, stop), ...k.arrows(Number(stop.dataset.row), 3), 'Alt+ArrowDown'];
      }),
      wait: 400,
    },
    {
      name: 'the page said the move; the keyboard followed the step; Alt+Arrow Up moves it back',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const w = window.__guide.write;
        const said = w.said().slice(-1)[0] ?? '';
        t.need(/^Step 3 is now step 4: /.test(said), 'after Alt+Arrow Down the page said "' + said + '"');
        t.need(u.focusName() === 'write-outline-list-row-5', 'the keyboard is on ' + u.focusName() + ', not on the step that moved');
        return { said };
      }),
      key: ['Alt+ArrowUp'],
      wait: 400,
    },
    {
      name: 'the page said the move back; Escape closes "Steps"',
      eval: jw(async () => {
        const t = await window.__setup();
        const w = window.__guide.write;
        const said = w.said().slice(-1)[0] ?? '';
        t.need(/^Step 4 is now step 3: /.test(said), 'after Alt+Arrow Up the page said "' + said + '"');
        return { said };
      }),
      key: ['Escape'],
      wait: 300,
    },
    { name: 'P: the preview', eval: `window.__wk.check('before the preview')`, key: ['p'], wait: 2500 },
    {
      name: 'the preview: the band, the real player, and the address is still ".../write"; N three times',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const g = window.__guide;
        const w = g.write;
        await k.wait(() => w.screen() === 'preview' && g.walk.player().mode === 'build', 'the preview');
        await t.settle(8000, 500);
        t.need(k.text('#preview-words') === 'Draft. Only in this browser. Not published.', 'the band reads "' + k.text('#preview-words') + '"');
        t.need(location.hash === '#/g/' + t.picks.guide + '/write', 'the address changed to ' + location.hash);
        t.need(g.walk.check().result !== 'fail', 'the preview failed the guide check');
        u.faults('preview');
        k.check('preview');
        return { band: k.text('#preview-words'), player: g.walk.player() };
      }),
      wait: 200,
      shot: 'keys-7-preview-band',
    },
    { name: 'N', key: ['n'], wait: 700 },
    { name: 'N', eval: `window.__wk.check('preview, after N')`, key: ['n'], wait: 700 },
    { name: 'N', eval: `window.__wk.check('preview, after N')`, key: ['n'], wait: 700 },
    {
      name: 'Tab to "Back to writing", Enter',
      eval: `window.__wk.check('preview, after N')`,
      keys: jw(async () => {
        const k = await window.__writeKit();
        return [...k.to('preview-back'), 'Enter'];
      }),
      wait: 2000,
    },
    {
      name: 'back in the review, on the card it left, the keyboard on its title; Tab to "Finish", Enter',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const g = window.__guide;
        const w = g.write;
        await k.wait(() => w.screen() === 'review' && g.walk.player().mode === 'look', 'the review after the preview');
        await t.settle(8000, 500);
        t.need(u.focusName() === 'card-title', 'the keyboard is on ' + u.focusName() + ', not on the card\'s title');
        t.need(g.exploded() === 1, 'the model is not blown apart again: ' + g.exploded());
        k.check('after the preview');
        return { card: w.state().card };
      }),
      keys: jw(async () => {
        const k = await window.__writeKit();
        return [...k.to('write-finish'), 'Enter'];
      }),
      wait: 500,
    },
    {
      name: '"Finish", ready: what the guide holds, the tick box off, the save button available; Tab to it, Enter',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        t.need(document.querySelector('dialog[open]')?.id === 'write-finish-dialog', '"Finish" did not open');
        const summary = k.text('#finish-summary');
        const draft = w.draft();
        t.need(summary.startsWith(draft.steps.length + ' steps. '), 'the summary reads "' + summary + '"');
        t.need(/Matched by number: \d+ rows?\. Matched by name: \d+ rows?\. Chosen by you: \d+ rows?\.$/.test(summary), 'the summary does not say how the rows were matched: "' + summary + '"');
        t.need(document.getElementById('finish-wording')?.checked === false, 'the tick box for the original wording is not off');
        t.need(document.getElementById('finish-save-guide')?.getAttribute('aria-disabled') !== 'true', '"Save the finished guide" is unavailable');
        t.need(k.text('#finish-note') === 'This file is the guide. Nothing has been published. Whoever looks after the site puts it in this model\'s folder.', 'the note reads "' + k.text('#finish-note') + '"');
        u.faults('"Finish", ready');
        u.keyboard('"Finish", ready');
        return { summary };
      }),
      keys: jw(async () => {
        const k = await window.__writeKit();
        return [...k.to('finish-save-guide'), 'Enter'];
      }),
      wait: 500,
      shot: 'keys-8-finish-ready',
    },
    {
      name: 'one guide file was saved, and it is the expected guide, word for word; the address never left ".../write"',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        const saved = w.saved();
        const guides = saved.filter((file) => /\.guide\./.test(file.name));
        t.need(guides.length === 1, guides.length + ' guide files were saved: ' + JSON.stringify(saved.map((file) => file.name)));
        t.need(guides[0]?.name === t.picks.guide + '.guide.' + window.__values.now.slice(0, 10) + '.json', 'the file is called ' + guides[0]?.name);
        const same = guides[0]?.text === window.__values.expected;
        if (!same) {
          const a = guides[0]?.text ?? '';
          const b = window.__values.expected;
          let at = 0;
          while (at < a.length && at < b.length && a[at] === b[at]) at++;
          t.need(false, 'the saved guide is not the expected one. They first differ at character ' + at + ': saved "' + a.slice(Math.max(0, at - 60), at + 60).replace(/\s+/g, ' ') + '" expected "' + b.slice(Math.max(0, at - 60), at + 60).replace(/\s+/g, ' ') + '"');
        }
        t.need(!guides[0]?.text.includes('steps-messy'), 'the saved guide carries the name of the author\'s file');
        const addresses = [...k.addresses];
        t.need(addresses.length === 1 && addresses[0] === '#/g/' + t.picks.guide + '/write', 'the address showed ' + JSON.stringify(addresses));
        u.keyboard('after saving');
        t.need(u.focusName() === 'finish-save-guide', 'after saving the keyboard is on ' + u.focusName());
        return { file: guides[0]?.name, bytes: guides[0]?.bytes, same, addresses };
      }, { now: NOW, expected }),
    },
    // T, Tab, Enter sent in ONE batch, 0 to 30 ms apart, settles an item with one answer: the confirmations of the Word procedure, three times over (write-fixes.mjs).
    ...fixes.fastKeys,
    { name: 'verdict', eval: js(verdict) },
  ];

  // ============================================================================================
  // write-wide
  // ============================================================================================
  const wideRun = [
    ...fresh('?q=low#/g/GUIDE/write'),
    ready,
    {
      name: 'the start screen: every control of the list, in order, with its words',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        // (The template and the examples stand straight under the file control, in the first view; the box for pasted text comes after them.)
        const ids = ['write-file', 'write-template-xlsx', 'write-template-csv', 'write-sample-steps', 'write-sample-bom', 'write-sample-procedure', 'write-paste', 'write-use-text', 'write-drafts', 'draft-open', 'draft-save', 'draft-delete', 'write-open-draft', 'write-from-published', 'write-leave'];
        const all = [...document.querySelectorAll('.write-panel [id]')].map((element) => element.id);
        const order = ids.map((id) => all.indexOf(id));
        t.need(order.every((at) => at >= 0), 'missing on the start screen: ' + ids.filter((id, n) => order[n] < 0).join(', '));
        t.need(order.every((at, n) => n === 0 || at > order[n - 1]), 'the controls of the start screen are not in the order of the list');
        t.need(k.text('label[for="write-file"]') === 'Choose your file: a step spreadsheet, a parts list (BOM) or a Word procedure', 'the file control is labelled "' + k.text('label[for="write-file"]') + '"');
        t.need(document.getElementById('write-file').accept === '.xlsx,.csv,.tsv,.txt,.docx', 'the file control takes ' + document.getElementById('write-file').accept);
        t.need(document.getElementById('write-file').getBoundingClientRect().height >= 48, 'the file control is lower than 48 px');
        t.need(k.text('label[for="write-paste"]') === 'Or paste the procedure as text', 'the paste box is labelled "' + k.text('label[for="write-paste"]') + '"');
        t.need(document.getElementById('write-use-text').getAttribute('aria-disabled') === 'true' && k.text('#write-use-text-why').includes('Paste some text first.'), '"Read this text" does not say why it has nothing to do');
        t.need(k.text('#write-template-xlsx') === 'Get the step spreadsheet template (Excel)' && k.text('#write-template-xlsx-tells') === 'Saves steps-template.xlsx to your computer.', 'the template button reads "' + k.text('#write-template-xlsx') + '"');
        t.need(k.text('#write-what summary') === 'What can I bring?', 'the help is headed "' + k.text('#write-what summary') + '"');
        t.need(k.text('#write-sample-steps') === 'Try the example step spreadsheet' && k.text('#write-sample-bom') === 'Try the example parts list' && k.text('#write-sample-procedure') === 'Try the example procedure', 'the example buttons read otherwise');
        t.need(document.body.innerText.includes('Drafts are kept in this browser. A browser can clear them; save a draft as a file to be safe.'), 'the sentence about drafts is missing');
        t.need(k.text('label[for="write-open-draft"]') === 'Open a draft file, or a finished guide file, to carry on', 'the draft file control is labelled "' + k.text('label[for="write-open-draft"]') + '"');
        t.need(k.text('#write-from-published') === 'Start from the steps this model already has' && k.text('#write-leave') === 'Back to the model', 'the last two buttons read otherwise');
        await k.state('start screen', { keyboard: false });
        return { controls: ids.length };
      }),
      wait: 200,
      shot: 'wide-01-start',
    },
    {
      name: 'the template: both buttons save a file, and nothing is fetched for it',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        await k.press('write-template-xlsx');
        await k.press('write-template-csv');
        const names = w.saved().map((file) => file.name);
        t.need(k.same(names, ['steps-template.xlsx', 'steps-template.csv']), 'the template buttons saved ' + JSON.stringify(names));
        t.need(w.saved()[0].bytes > 2000, 'the Excel template is only ' + w.saved()[0].bytes + ' bytes');
        t.need(w.saved()[1].text.includes('Step,Section,Instruction,Details'), 'the CSV template does not start with the headings');
        t.need(w.offSite().length === 0, 'something was loaded from another site: ' + w.offSite().join(', '));
        return { names, bytes: w.saved().map((file) => file.bytes) };
      }),
    },
    chooseFile,
    {
      name: '"What we found": the sentence, the choices, what is left out and why',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        await k.wait(() => w.screen() === 'found', '"What we found"');
        await t.sleep(300);
        t.need(k.text('#found-title') === 'What we found', 'the heading reads "' + k.text('#found-title') + '"');
        t.need(/^This looks like a step spreadsheet: \d+ part rows on sheet "Steps", headings on row \d+\.$/.test(k.text('#found-sentence')), 'the sentence reads "' + k.text('#found-sentence') + '"');
        t.need(k.text('label[for="found-kind-steps"], #found-kind').includes('A step spreadsheet') && k.text('#found-kind').includes('A parts list (BOM)'), 'the two kinds of file are not offered');
        t.need(!!document.getElementById('found-header-row') && k.text('label[for="found-header-row"]') === 'Row that holds the headings', 'the list of heading rows is missing');
        t.need(!!document.getElementById('found-hidden') && /^Read the \d+ hidden rows? too$/.test(document.getElementById('found-hidden').closest('label').innerText.trim()), 'the tick box for the hidden rows reads "' + (document.getElementById('found-hidden')?.closest('label').innerText.trim() ?? 'nothing') + '"');
        t.need(document.getElementById('found-hidden')?.checked === false, 'the hidden rows are read without being asked for');
        // (The columns are one folded section; it is opened by its heading, as a person opens it.)
        t.need(await k.openColumns(), 'the section of columns did not open');
        const blocks = [...document.querySelectorAll('.w-column')];
        t.need(blocks.length > 5 && blocks.every((block) => /^Column [A-Z]+, headed ".*"\./.test(block.innerText.trim()) && !!block.querySelector('select')), 'a column block is not "Column C, headed ...": ' + blocks.map((block) => block.innerText.slice(0, 30)).join(' | '));
        t.need(blocks.every((block) => block.querySelector('label').innerText.trim() === 'Used as'), 'a column\'s list is not labelled "Used as"');
        t.need(k.text('#found-unused') === 'Not used and not kept: Unit price, Supplier, Owner.', 'what is not kept reads "' + k.text('#found-unused') + '"');
        t.need(document.querySelectorAll('#found-notes li').length > 0, 'nothing is listed under "Left out, and why"');
        t.need(k.text('#found-back') === 'Back' && k.text('#found-check') === 'Check these choices' && k.text('#found-continue') === 'Continue', 'the three buttons read otherwise');
        const unsure = document.querySelectorAll('.w-check').length;
        await k.state('"What we found"');
        return { sentence: k.text('#found-sentence'), columns: blocks.length, pleaseCheck: unsure, notes: document.querySelectorAll('#found-notes li').length };
      }),
      wait: 200,
      shot: 'wide-02-found',
    },
    toReview,
    {
      name: 'a "No match" row: the file\'s own words, "Not matched to anything yet.", the question and its answers',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        const row = w.rows().find((each) => each.band === 'No match');
        if (!t.need(!!row, 'the messy sheet has no row with no match')) return null;
        const heading = await k.showRow(row.key);
        const block = heading.closest('.w-rowblock');
        const text = block.innerText.replace(/\s+/g, ' ');
        t.need(heading.innerText.replace(/\s+/g, ' ').endsWith('! No match'), 'the row\'s tag reads "' + heading.innerText.replace(/\s+/g, ' ') + '"');
        t.need(/From your file: sheet "Steps", row \d+: /.test(text), 'the row does not say where it stood in the file: ' + text.slice(0, 160));
        t.need(text.includes('Not matched to anything yet.'), 'the row does not say it is not matched');
        const answers = [...block.querySelectorAll('.w-answers button')].map((button) => button.innerText.trim());
        t.need(k.same(answers, ['Choose a part', 'It is not in the 3D model', 'Leave this row out']), 'the answers are ' + JSON.stringify(answers));
        t.need(k.text('#' + heading.id.replace('-title', '-show') + '-why').includes('This row has no part yet.'), '"Show in the picture" does not say why it has nothing to do');
        await k.state('a "No match" row');
        return { row: row.text, answers };
      }),
      wait: 200,
      shot: 'wide-04-no-match',
    },
    {
      name: 'a "Check this" row: what it looks like, why, and the answers',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        const open = w.answers().filter((each) => each.code === 'ROW_UNSURE' || each.code === 'ROW_INSIDE_BUILT');
        const question = open.find((each) => each.answers.some((answer) => answer.opens === 'chooser'));
        if (!t.need(!!question, 'the messy sheet has no "Check this" row')) return null;
        const heading = await k.showRow(question.row);
        const block = heading.closest('.w-rowblock');
        t.need(heading.innerText.replace(/\s+/g, ' ').endsWith('? Check this'), 'the row\'s tag reads "' + heading.innerText.replace(/\s+/g, ' ') + '"');
        t.need(block.querySelector('.w-sentence').innerText.trim() === question.message, 'the question on the page is not the one that is open');
        k.keep('checkRow', question.row);
        await k.state('a "Check this" row');
        return { row: question.row, message: question.message };
      }),
      wait: 200,
      shot: 'wide-05-check-this',
    },
    {
      name: '"Choose the part" opens in the card, the keyboard in its search box',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const block = document.querySelector('[data-row="' + CSS.escape(k.kept('checkRow')) + '"]');
        const button = [...block.querySelectorAll('.w-answers button')].find((each) => /^Choose (a|another) part$/.test(each.innerText.trim()));
        await k.press(button.id, 400);
        t.need(!!document.getElementById('choose-card') && k.text('#choose-title').startsWith('Choose the part for: '), '"Choose the part" did not open: "' + k.text('#choose-title') + '"');
        t.need(u.focusName() === 'choose-search', 'the keyboard is on ' + u.focusName() + ', not in the search box');
        t.need(k.text('label[for="choose-search"]') === 'Name, number or what it is called in the CAD file', 'the search box is labelled "' + k.text('label[for="choose-search"]') + '"');
        const headings = [...document.querySelectorAll('#choose-list .pick-heading')].map((each) => each.innerText.trim());
        t.need(headings[0] === 'Close' && headings.includes('Every other part of the model'), 'the list is headed ' + JSON.stringify(headings));
        k.keep('viewpoint', window.__guide.viewpoint());
        return { title: k.text('#choose-title'), headings };
      }),
      key: ['ArrowDown', 'ArrowDown', 'ArrowDown'],
      wait: 400,
    },
    {
      name: 'the chooser on its third candidate: the part is marked, the camera has not moved',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const g = window.__guide;
        t.need(u.focusName() === 'choose-list-row-3', 'three Arrow Downs put the keyboard on ' + u.focusName());
        const row = document.getElementById('choose-list-row-3');
        t.need(/\d+ in the model/.test(row.innerText), 'the row does not say how many the model has: ' + row.innerText.replace(/\s+/g, ' '));
        t.need(g.write.marked().length > 0 && g.write.marked().every((id) => g.partIds().includes(id)), 'moving through the list marked nothing in the picture');
        t.need(k.same(g.viewpoint(), k.kept('viewpoint')), 'moving through the list moved the camera');
        for (const id of ['choose-subs', 'choose-show', 'choose-goto', 'choose-cancel', 'choose-use']) t.need(!!document.getElementById(id), '#' + id + ' is missing');
        await k.state('"Choose the part"');
        return { on: row.innerText.replace(/\s+/g, ' ').slice(0, 90), marked: g.write.marked().length };
      }),
      wait: 200,
      shot: 'wide-06-chooser',
    },
    {
      name: 'Escape leaves "Choose the part" without changing anything, the keyboard back on the button that opened it',
      eval: jw(async () => {
        const k = await window.__writeKit();
        k.keep('rev', window.__guide.write.state().rev);
        return 'ok';
      }),
      key: ['Escape'],
      wait: 400,
    },
    {
      name: 'back on the card; then "Which ones" for a row that needs some of many',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        t.need(!document.getElementById('choose-card'), 'Escape did not leave "Choose the part"');
        t.need(/^row-\d+-answer-\d+$/.test(u.focusName()), 'after Escape the keyboard is on ' + u.focusName());
        t.need(w.state().rev === k.kept('rev'), 'Escape changed the draft');
        const question = w.answers().find((each) => each.answers.some((answer) => answer.opens === 'which' && answer.id !== 'in-order') && (each.code === 'ROW_WHICH' || each.code === 'ROW_QTY_DIFFERS' || each.code === 'ROW_WHICH_OFFER'));
        if (!t.need(!!question, 'no row asks which ones')) return null;
        const heading = await k.showRow(question.row);
        const block = heading.closest('.w-rowblock');
        const at = question.answers.findIndex((answer) => answer.opens === 'which');
        await k.press(heading.id.replace('-title', '-answer-' + (at + 1)), 400);
        t.need(!!document.getElementById('which-card') && /^Which (\d+ )?of the \d+\?$/.test(k.text('#which-title')), '"Which ones" did not open: "' + k.text('#which-title') + '"');
        t.need(u.focusName() === 'which-title', 'the keyboard is on ' + u.focusName());
        const groups = [...document.querySelectorAll('#which-groups [data-key]')];
        t.need(groups.length > 1, '"Which ones" lists ' + groups.length + ' groups');
        const free = groups.findIndex((row) => row.getAttribute('aria-disabled') !== 'true');
        const stop = document.querySelector('#which-groups [tabindex="0"]');
        k.whichKeys = [...k.tabs(document.activeElement, stop), ...k.arrows(Number(stop.dataset.row), free), 'Space'];
        return { title: k.text('#which-title'), groups: groups.map((row) => row.innerText.replace(/\s+/g, ' ').slice(0, 60)) };
      }),
      keys: `window.__wk.whichKeys`,
      wait: 400,
    },
    {
      name: '"Which ones" with a group ticked: the count in words, and the group marked in the picture',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const g = window.__guide;
        const ticked = [...document.querySelectorAll('#which-groups [aria-selected="true"]')];
        t.need(ticked.length === 1, ticked.length + ' groups are ticked after Space');
        t.need(ticked[0]?.innerText.includes('ticked') && ticked[0]?.querySelector('.w-box')?.innerText === '☑', 'the ticked group does not say so in words and with a ticked box');
        t.need(/^\d+ parts? chosen\. Your file (says \d+|gives no quantity)\./.test(k.text('#which-status')), 'the count reads "' + k.text('#which-status') + '"');
        t.need(g.write.marked().length > 0, 'the group with the highlight is not marked in the picture');
        for (const id of ['which-ordered', 'which-cancel', 'which-use']) t.need(!!document.getElementById(id), '#' + id + ' is missing');
        await k.state('"Which ones", a group ticked');
        return { status: k.text('#which-status'), use: k.text('#which-use'), why: k.text('#which-use-why') };
      }),
      wait: 200,
      shot: 'wide-07-which-group',
    },
    {
      name: '"One by one" open: every part, the nearest first, each saying whether it is ticked',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const summary = document.querySelector('#which-one-by-one summary');
        summary.focus();
        summary.click();
        await t.sleep(300);
        const rows = [...document.querySelectorAll('#which-parts [data-key]')].filter(t.shown);
        t.need(rows.length > 1, '"One by one" shows ' + rows.length + ' parts');
        t.need(rows.every((row) => /(^| )(ticked|not ticked)( |$)/.test(row.innerText.replace(/\s+/g, ' '))), 'a part does not say whether it is ticked');
        t.need(rows.some((row) => row.getAttribute('aria-selected') === 'true'), 'the parts of the ticked group are not ticked one by one');
        summary.scrollIntoView({ block: 'start' });
        await k.state('"Which ones", one by one');
        return { parts: rows.length, first: rows[0].innerText.replace(/\s+/g, ' ') };
      }),
      wait: 200,
      shot: 'wide-08-which-one-by-one',
    },
    {
      name: 'Cancel leaves "Which ones"; then the words of a step as a form',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        await k.press('which-cancel', 400);
        t.need(!document.getElementById('which-card') && w.state().rev === k.kept('rev'), 'Cancel did not leave "Which ones" unchanged');
        await k.goCard(1);
        t.need(/^Step 1 of \d+: /.test(k.text('#card-title')), 'the first step\'s title reads "' + k.text('#card-title') + '"');
        const says = [...document.querySelectorAll('#step-says dt')].map((each) => each.innerText.trim());
        t.need(k.same(says, ['Instruction', 'Details', 'Which way round', 'Section heading', 'Tools', 'Tighten to', 'Warnings', 'Cautions', 'Notes', 'Checks', 'Picture looks at']), '"What it says" lists ' + JSON.stringify(says));
        for (const id of ['step-play', 'step-earlier', 'step-later', 'step-position', 'step-move', 'step-join', 'step-add-row', 'step-add-after', 'step-remove', 'step-edit']) t.need(!!document.getElementById(id), '#' + id + ' is missing on a step card');
        await k.press('step-edit', 400);
        t.need(!!document.getElementById('words-form') && u.focusName() === 'words-title', 'the words form did not open with the keyboard on its title: ' + u.focusName());
        for (const id of ['words-instruction', 'words-details', 'words-way', 'words-section', 'words-tool-add', 'words-torque-add', 'words-callout-add', 'words-check-add', 'words-cancel', 'words-done']) t.need(!!document.getElementById(id), '#' + id + ' is missing in the words form');
        t.need(document.getElementById('words-instruction').value === w.draft().steps[0].title, 'the form does not start with the step\'s own instruction');
        await k.state('the words form');
        return { says: says.length, instruction: document.getElementById('words-instruction').value };
      }),
      wait: 200,
      shot: 'wide-09-words',
    },
    {
      name: 'Cancel drops the form; "Steps"',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        await k.press('words-cancel', 300);
        t.need(!document.getElementById('words-form') && w.state().rev === k.kept('rev'), 'Cancel did not drop the form unchanged');
        await k.press('write-steps', 500);
        const dialog = document.querySelector('dialog[open]');
        t.need(dialog?.id === 'write-outline-dialog', '"Steps" did not open');
        const rows = [...dialog.querySelectorAll('.pick-row')].map((row) => row.innerText.replace(/\s+/g, ' '));
        const draft = w.draft();
        t.need(rows.length === draft.steps.length + 2, '"Steps" lists ' + rows.length + ' rows for ' + draft.steps.length + ' steps');
        t.need(rows[0].startsWith('Before step 1: arrives fitted ' + draft.fitted.length + ' rows.'), 'the first row reads "' + rows[0] + '"');
        t.need(rows[rows.length - 1].startsWith('The whole guide'), 'the last row reads "' + rows[rows.length - 1] + '"');
        t.need(rows.slice(1, -1).every((row, n) => row.startsWith(n + 1 + '. ') && /(Done|Needs you: \d+|Suggested, not confirmed|Read from your text, not confirmed)$/.test(row)), 'a step row does not say its state: ' + rows.slice(1, 4).join(' | '));
        for (const id of ['outline-go', 'outline-earlier', 'outline-later', 'outline-position', 'outline-move']) t.need(!!document.getElementById(id), '#' + id + ' is missing in "Steps"');
        await t.idle('"Steps"');
        u.faults('"Steps"');
        u.keyboard('"Steps"');
        return { rows: rows.length, second: rows[1] };
      }),
      wait: 200,
      shot: 'wide-10-steps',
    },
    { name: 'Escape closes "Steps"', key: ['Escape'], wait: 300 },
    {
      name: '"Finish" while things are open: each is a button that goes there, and the save button says why it has nothing to do',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        await k.press('write-finish', 500);
        const open = w.questions().length;
        t.need(document.querySelector('dialog[open]')?.id === 'write-finish-dialog', '"Finish" did not open');
        t.need(k.text('#finish-summary') === 'Not ready yet. ' + open + ' things need you.', 'the summary reads "' + k.text('#finish-summary') + '"');
        t.need(document.querySelectorAll('#finish-open button').length === Math.min(open, 40), 'not every open item is a button');
        const save = document.getElementById('finish-save-guide');
        t.need(save.getAttribute('aria-disabled') === 'true' && k.text('#finish-save-guide-why').includes(open + ' things need you first.'), '"Save the finished guide" does not name its reason: "' + k.text('#finish-save-guide-why') + '"');
        save.click();
        t.need(w.saved().filter((file) => /\.guide\./.test(file.name)).length === 0, 'a guide was saved while things were open');
        await t.idle('"Finish", not ready');
        u.faults('"Finish", not ready');
        u.keyboard('"Finish", not ready');
        return { open, why: k.text('#finish-save-guide-why') };
      }),
      wait: 200,
      shot: 'wide-11-finish-not-ready',
    },
    { name: 'Escape closes "Finish"', key: ['Escape'], wait: 300 },
    {
      name: 'every decision of the fixture; then a done step',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        const left = k.decide(window.__values.decisions);
        t.need(left === 0 && w.state().ready, 'after the decisions ' + left + ' things are open');
        await k.goCard(2);
        const title = k.text('#card-title');
        t.need(/^Step 2 of \d+: .* ✓ Done$/.test(title), 'a done step\'s title reads "' + title + '"');
        const tags = [...document.querySelectorAll('.w-rowblock h3 .w-tag')].map((tag) => tag.innerText.replace(/\s+/g, ' ').trim());
        t.need(tags.length > 0 && tags.every((tag) => tag === '✓ Sure' || tag === '■ Done by you'), 'the rows of a done step are tagged ' + JSON.stringify(tags));
        t.need(/^Matched to: .* in the CAD file, .* in the model\. Why: /.test(k.text('.w-rowblock .w-matched')), 'a done row reads "' + k.text('.w-rowblock .w-matched') + '"');
        t.need(k.text('#write-state').includes('Ready to save as a guide'), 'the head says "' + k.text('#write-state') + '"');
        document.getElementById('card-title').focus();
        await k.state('a done step');
        return { title, tags };
      }, { decisions }),
      wait: 200,
      shot: 'wide-03-done-step',
    },
    {
      name: 'Alt+Arrow Down on the title of the step moves the step later: the card follows it, the keyboard stays on the title',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        t.need(u.focusName() === 'card-title' && w.state().card === 2, 'the keyboard is not on the title of step 2: ' + u.focusName());
        k.keep('order', w.draft().steps.map((step) => step.id));
        return { on: u.focusName() };
      }),
      key: ['Alt+ArrowDown'],
      wait: 500,
    },
    {
      name: 'the step moved, the page said so; Ctrl+Z takes it back',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        const before = k.kept('order');
        const now = w.draft().steps.map((step) => step.id);
        t.need(now[2] === before[1] && now[1] === before[2], 'Alt+Arrow Down did not move step 2 to place 3');
        t.need(/^Step 2 is now step 3: /.test(w.said().slice(-1)[0] ?? ''), 'the page said "' + w.said().slice(-1)[0] + '"');
        t.need(w.state().card === 3 && /^Step 3 of [0-9]+: /.test(k.text('#card-title')), 'the card did not follow the step: card ' + w.state().card);
        t.need(u.focusName() === 'card-title', 'after the move the keyboard is on ' + u.focusName());
        t.need(k.text('#write-undo-what').startsWith('Undo takes back: Step 2 is now step 3'), 'the line under Undo reads "' + k.text('#write-undo-what') + '"');
        return { said: w.said().slice(-1)[0] };
      }),
      key: ['Control+z'],
      wait: 500,
    },
    {
      name: 'Undo put the step back, said what it took back, and the keyboard is on something',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        t.need(k.same(w.draft().steps.map((step) => step.id), k.kept('order')), 'Ctrl+Z did not put the step back');
        t.need(/^Undone: Step 2 is now step 3: /.test(w.said().slice(-1)[0] ?? ''), 'the page said "' + w.said().slice(-1)[0] + '"');
        t.need(w.state().ready && w.questions().length === 0, 'the draft is not ready any more after the undo');
        u.keyboard('after Ctrl+Z');
        return { said: w.said().slice(-1)[0], on: u.focusName(), card: w.state().card };
      }),
    },
    {
      name: '"To do" with nothing open: only what is worth checking',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        await k.press('write-todo', 500);
        const dialog = document.querySelector('dialog[open]');
        t.need(dialog?.id === 'write-todo-dialog' && k.text('#todo-none').startsWith('Nothing needs you.'), '"To do" does not say that nothing needs the author');
        const headings = [...dialog.querySelectorAll('.pick-heading')].map((each) => each.innerText.trim());
        t.need(headings.length === 1 && headings[0].startsWith('Worth checking (' + w.worth().length + ')'), 'the headings are ' + JSON.stringify(headings));
        await t.idle('"To do"');
        u.faults('"To do"');
        u.keyboard('"To do"');
        return { headings };
      }),
      wait: 200,
      shot: 'wide-12-todo',
    },
    { name: 'Escape closes "To do"', key: ['Escape'], wait: 300 },
    {
      name: '"Finish", ready',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        await k.press('write-finish', 500);
        const summary = k.text('#finish-summary');
        t.need(/^\d+ steps\. \d+ parts are fitted by the steps, \d+ arrive fitted\. \d+ tools\. \d+ warnings?\. Matched by number: \d+ rows?\. Matched by name: \d+ rows?\. Chosen by you: \d+ rows?\.$/.test(summary), 'the summary reads "' + summary + '"');
        t.need(document.getElementById('finish-save-guide').getAttribute('aria-disabled') !== 'true', '"Save the finished guide" is unavailable when nothing is open');
        t.need(/^Saves .*\.guide\.\d{4}-\d\d-\d\d\.json to your computer\.$/.test(k.text('#finish-save-guide-tells')), 'under the save button: "' + k.text('#finish-save-guide-tells') + '"');
        t.need(k.text('#finish-save-draft-tells').includes('It holds the wording of your instructions. Treat it like the original.'), 'under the draft button: "' + k.text('#finish-save-draft-tells') + '"');
        await t.idle('"Finish", ready');
        u.faults('"Finish", ready');
        u.keyboard('"Finish", ready');
        return { summary };
      }),
      wait: 200,
      shot: 'wide-13-finish-ready',
    },
    { name: 'verdict', eval: js(verdict) },
  ];

  // ============================================================================================
  // write-draft
  // ============================================================================================
  const draftRun = [
    ...fresh('?q=low#/g/GUIDE/write'),
    ready,
    chooseFile,
    found,
    toReview,
    {
      name: 'two decisions, and on to the third card: the draft is kept after each',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        const before = w.state().rev;
        k.decide(window.__values.decisions.slice(0, 2));
        await k.goCard(3);
        await w.settled();
        t.need(w.state().rev > before, 'the revision did not rise: ' + before + ' then ' + w.state().rev);
        t.need(w.state().kept === 'browser', 'the draft is kept in ' + w.state().kept);
        const drafts = await w.drafts();
        t.need(drafts.length === 1 && drafts[0].rev === w.state().rev && drafts[0].open === w.questions().length, 'the list of drafts holds ' + JSON.stringify(drafts));
        k.keep('before', { id: w.draft().id, rev: w.state().rev, open: w.questions().length, rows: w.rows().filter((row) => window.__values.decisions.slice(0, 2).some((each) => each.row === row.key)) });
        return k.kept('before');
      }, { decisions }),
    },
    { name: 'the page is loaded again', reload: true },
    {
      name: 'the review is back on the same card with both decisions',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        await k.wait(() => w.screen() === 'review', 'the review after a reload', 12000);
        w.setNow(window.__values.now);
        const before = k.kept('before');
        t.need(w.state().card === 3, 'after the reload the card is ' + w.state().card);
        t.need(w.draft().id === before.id && w.state().rev === before.rev, 'another draft, or another revision, came back: ' + w.draft().id + ' rev ' + w.state().rev);
        t.need(w.questions().length === before.open, w.questions().length + ' things are open, ' + before.open + ' before the reload');
        const rows = w.rows().filter((row) => before.rows.some((each) => each.key === row.key));
        t.need(k.same(rows, before.rows) && rows.length === 2 && rows.every((row) => row.done), 'the two decisions did not come back: ' + JSON.stringify(rows));
        t.need(/^Step 3 of \d+: /.test(k.text('#card-title')), 'the card on show is "' + k.text('#card-title') + '"');
        await k.state('review after a reload', { keyboard: false });
        return { card: w.state().card, rev: w.state().rev };
      }, { now: NOW }),
      wait: 200,
      shot: 'draft-1-after-reload',
    },
    {
      name: '"Start again with another file": the draft is in the list, with what still needs the author',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        await k.press('write-more', 500);
        await k.press('more-start-again', 600);
        await k.wait(() => w.screen() === 'start', 'the start screen');
        t.need(u.focusName() === 'write-title', 'the keyboard is on ' + u.focusName());
        const before = k.kept('before');
        const row = k.text('#write-drafts .pick-row');
        t.need(new RegExp('^steps-messy\\.xlsx saved \\d+ \\w{3} \\d\\d:\\d\\d, ' + before.open + ' things need you$').test(row), 'the draft is listed as "' + row + '"');
        await k.state('the start screen with a draft');
        return { row };
      }),
      wait: 200,
      shot: 'draft-2-listed',
    },
    {
      name: '"Save as a file", "Delete…" (the dialog names the draft), then the file is opened: the same draft',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        const before = k.kept('before');
        await k.press('draft-save', 500);
        const file = w.saved().find((each) => each.name === t.picks.guide + '.draft.json');
        if (!t.need(!!file, 'no draft file was saved: ' + JSON.stringify(w.saved().map((each) => each.name)))) return null;
        const kept = JSON.parse(file.text);
        t.need(kept.kind === 'assembly-guide-draft' && kept.v === undefined && kept.id === before.id, 'the saved file is not this draft');
        await k.press('draft-delete', 500);
        t.need(document.querySelector('dialog[open]')?.id === 'write-delete-dialog', 'the delete dialog did not open');
        t.need(k.text('#delete-question') === 'Delete "steps-messy.xlsx" from this browser? It cannot be brought back.', 'the dialog asks "' + k.text('#delete-question') + '"');
        t.need(k.same([...document.querySelectorAll('#write-delete-dialog .w-dialog button')].map((button) => button.innerText.trim()), ['Save it as a file first', 'Delete', 'Keep it']), 'the dialog\'s buttons read otherwise');
        u.faults('the delete dialog');
        await k.press('delete-yes', 700);
        t.need((await w.drafts()).length === 0, 'the draft is still in the browser');
        t.need(u.focusName() === 'write-drafts-title', 'after deleting the keyboard is on ' + u.focusName());
        // The file is chosen in the draft file control (a file made here from the saved text stands in for the one on disk).
        const input = document.getElementById('write-open-draft');
        const files = new DataTransfer();
        files.items.add(new File([file.text], file.name, { type: 'application/json' }));
        input.files = files.files;
        input.focus();
        input.dispatchEvent(new Event('change', { bubbles: true }));
        await k.wait(() => w.screen() === 'review', 'the review after opening the draft file');
        await w.settled();
        const now = w.draft();
        const strip = (draft) => JSON.stringify({ ...draft, rev: 0, savedAt: '' });
        t.need(strip(now) === strip(kept), 'the draft that was opened is not the draft that was saved');
        t.need(w.questions().length === before.open, 'the opened draft has ' + w.questions().length + ' things open, not ' + before.open);
        t.need((await w.drafts()).length === 1, 'the opened draft is not kept in the browser again');
        return { file: file.name, bytes: file.bytes, open: w.questions().length };
      }),
    },
    {
      name: 'another page changes the same draft (a write to the browser\'s store with a newer revision); the next change here is not written over it, and the page says so',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        const id = w.draft().id;
        // What a second tab would do: the same record, a newer revision.
        const other = await new Promise((done, fail) => {
          const open = indexedDB.open('assembly-guide', 1);
          open.onerror = () => fail(open.error);
          open.onsuccess = () => {
            const store = open.result.transaction('drafts', 'readwrite').objectStore('drafts');
            const get = store.get(id);
            get.onsuccess = () => {
              const record = get.result;
              const rev = record.info.rev + 3;
              const changed = { info: { ...record.info, rev, name: 'changed in another tab' }, draft: { ...record.draft, rev, name: 'changed in another tab' } };
              const put = store.put(changed, id);
              put.onsuccess = () => (open.result.close(), done(changed));
              put.onerror = () => fail(put.error);
            };
            get.onerror = () => fail(get.error);
          };
        });
        const mine = window.__values.decisions[2];
        w.act(mine);
        await w.settled();
        await t.sleep(300);
        t.need(k.text('#write-saved').startsWith('This draft was changed in another tab or window.'), 'the head says "' + k.text('#write-saved') + '"');
        t.need(!!document.getElementById('write-load-newer') && !!document.getElementById('write-keep-copy'), 'the two ways on are not offered');
        const kept = (await w.drafts()).find((each) => each.id === id);
        t.need(kept?.name === 'changed in another tab' && kept.rev === other.info.rev, 'the other page\'s work was written over: ' + JSON.stringify(kept));
        t.need(w.rows().find((row) => row.key === mine.row)?.done === true, 'this page lost its own change');
        await k.state('changed in another tab', { keyboard: false });
        k.keep('other', { id, rev: other.info.rev });
        return { line: k.text('#write-saved') };
      }, { decisions }),
      wait: 200,
      shot: 'draft-3-other-tab',
    },
    {
      name: '"Keep mine as a copy": two drafts, nothing lost',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        await k.press('write-keep-copy', 500);
        await w.settled();
        const drafts = await w.drafts();
        const other = k.kept('other');
        t.need(drafts.length === 2, drafts.length + ' drafts are kept after "Keep mine as a copy"');
        t.need(drafts.some((each) => each.id === other.id && each.rev === other.rev) && drafts.some((each) => each.id === w.draft().id && each.id !== other.id), 'the two drafts are not the other page\'s and this page\'s copy: ' + JSON.stringify(drafts));
        t.need(/^Draft\. Kept in this browser\. Saved \d\d:\d\d\.$/.test(k.text('#write-saved')), 'the head says "' + k.text('#write-saved') + '"');
        return { drafts: drafts.map((each) => each.name) };
      }),
    },
    {
      name: 'a browser that keeps nothing (the address says idb=off)',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        sessionStorage.clear();
        await k.clearDrafts();
        history.replaceState(null, '', '?q=low&idb=off#/g/' + t.picks.guide + '/write');
        return location.search + location.hash;
      }),
    },
    { name: 'the page is loaded again', reload: true },
    ready,
    chooseFile,
    found,
    {
      name: '"Continue": the standing sentence is on the page, and the draft lives in memory',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        await k.press('found-continue', 400);
        await k.wait(() => w.screen() === 'review', 'the review');
        await w.settled();
        await t.sleep(200);
        t.need(k.text('#write-saved') === 'This browser will not keep drafts. Save the draft as a file before you close this page.', 'the head says "' + k.text('#write-saved') + '"');
        t.need(w.state().kept === 'memory', 'the draft is kept in ' + w.state().kept);
        await k.state('a browser that keeps nothing', { keyboard: false });
        return { line: k.text('#write-saved'), kept: w.state().kept };
      }),
      wait: 200,
      shot: 'draft-4-idb-off',
    },
    {
      name: 'the flow still completes: every decision, then the finished guide is saved',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        t.need(k.decide(window.__values.decisions) === 0 && w.state().ready, 'the draft is not ready after the decisions');
        await k.press('write-finish', 500);
        await k.press('finish-save-guide', 400);
        const guides = w.saved().filter((file) => /\.guide\./.test(file.name));
        t.need(guides.length === 1 && guides[0].text === window.__values.expected, 'the guide saved from memory is not the expected one');
        return { file: guides[0]?.name, kept: w.state().kept };
      }, { decisions, expected }),
    },
    { name: 'verdict', eval: js(verdict) },
  ];

  // ============================================================================================
  // write-preview
  // ============================================================================================
  const previewRun = [
    ...fresh('?q=low#/g/GUIDE'),
    {
      name: 'a reader\'s place in the published guide: step 3, with a tick',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const g = window.__guide;
        await g.walk.ready;
        g.walk.start(3);
        await t.settle(8000, 500);
        const box = document.querySelector('.step-card input[type="checkbox"]');
        if (box && !box.checked) box.click();
        document.getElementById('more-open')?.click();
        await t.sleep(300);
        document.getElementById('leave-steps')?.click();
        await t.settle(8000, 500);
        const place = localStorage.getItem('ag-progress:' + t.picks.guide);
        t.need(!!place && JSON.parse(place).n === 2, 'the published guide has no saved place at step 3: ' + place);
        k.keep('place', place);
        k.keep('acks', sessionStorage.getItem('ag-acks:' + t.picks.guide));
        location.hash = '#/g/' + t.picks.guide + '/write';
        return { place: JSON.parse(place) };
      }),
      wait: 800,
    },
    ready,
    chooseFile,
    found,
    toReview,
    {
      name: 'every decision; then step 5\'s card',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        t.need(k.decide(window.__values.decisions) === 0, 'things are still open after the decisions');
        await k.goCard(5);
        await w.settled();
        document.getElementById('card-title').focus();
        k.keep('viewAddress', location.hash);
        k.keep('step', w.draft().steps[4].id);
        return { card: k.text('#card-title') };
      }, { decisions }),
    },
    { name: 'P', key: ['p'], wait: 2500 },
    {
      name: 'the preview: the band above everything, the real player at step 5, the same address, the guide check passes',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const g = window.__guide;
        const w = g.write;
        await k.wait(() => w.screen() === 'preview' && g.walk.player().mode === 'build', 'the preview');
        await t.settle(8000, 500);
        const band = document.getElementById('preview-band');
        t.need(!!band && k.text('#preview-words') === 'Draft. Only in this browser. Not published.', 'the band reads "' + k.text('#preview-words') + '"');
        t.need(!band.querySelector('button:not(#preview-back)') && k.text('#preview-back') === 'Back to writing', 'the band has another button than "Back to writing"');
        const panel = document.querySelector('.step-panel').getBoundingClientRect();
        t.need(band.getBoundingClientRect().bottom <= panel.top + 0.5, 'the band is not above the step panel');
        t.need(location.hash === k.kept('viewAddress'), 'the address changed to ' + location.hash);
        t.need(g.walk.check().result !== 'fail', 'the guide check failed in the preview: ' + JSON.stringify(g.walk.check().problems.slice(0, 2)));
        t.need(g.walk.player().n === 5, 'the player shows step ' + g.walk.player().n + ', not step 5');
        t.need(k.text('.step-guide') === w.draft().title, 'the player shows "' + k.text('.step-guide') + '", not the draft');
        u.faults('preview');
        return { band: k.text('#preview-words'), showing: g.walk.player().n };
      }),
      wait: 200,
      shot: 'preview-1-band',
    },
    {
      name: '"Share this step" stays in place, unavailable: a draft has no link',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        document.getElementById('more-open').focus();
        document.getElementById('more-open').click();
        await t.sleep(400);
        const share = document.getElementById('share-open');
        t.need(!!share && share.getAttribute('aria-disabled') === 'true', '"Share this step" is not unavailable in a preview');
        t.need(k.text('#share-draft') === 'A draft has no link yet.' && share.getAttribute('aria-describedby') === 'share-draft', 'the reason reads "' + k.text('#share-draft') + '"');
        share.click();
        await t.sleep(100);
        t.need(!document.getElementById('share-box'), 'pressing it opened the link all the same');
        t.need(!document.querySelector('#more-dialog #write-open'), 'the way into "Write the steps" is offered inside a preview');
        u.faults('"More" in a preview');
        return { reason: k.text('#share-draft') };
      }),
      wait: 200,
      shot: 'preview-2-share',
    },
    { name: 'Escape closes "More"', key: ['Escape'], wait: 300 },
    {
      name: 'a tick box is ticked in the preview; then R plays the step',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const box = document.querySelector('.step-card input[type="checkbox"]');
        if (!t.need(!!box, 'step 5 has no tick box in the preview')) return null;
        box.focus();
        box.click();
        await t.sleep(200);
        t.need(box.checked, 'the tick box did not take the tick');
        document.getElementById('step-title')?.focus();
        return { ticked: box.checked };
      }),
      key: ['r'],
      wait: 350,
    },
    {
      name: 'Escape pauses the step and does not leave the preview',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        k.keep('playing', window.__guide.walk.player().playing);
        return window.__guide.walk.player();
      }),
      key: ['Escape'],
      wait: 500,
    },
    {
      name: 'still in the preview, paused; then "Back to writing"',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const g = window.__guide;
        const w = g.write;
        if (k.kept('playing') !== true) t.skip('the step was not playing when Escape was pressed, so whether Escape pauses it was not seen');
        t.need(g.walk.player().playing === false, 'Escape did not pause the step');
        t.need(w.screen() === 'preview' && g.walk.player().mode === 'build' && !!document.getElementById('preview-band'), 'Escape left the preview: ' + w.screen());
        await k.press('preview-back', 300);
        await k.wait(() => w.screen() === 'review' && g.walk.player().mode === 'look', 'the review after the preview');
        await t.settle(8000, 500);
        t.need(u.focusName() === 'card-title' && /^Step 5 of \d+: /.test(k.text('#card-title')), 'the keyboard is on ' + u.focusName() + ' of "' + k.text('#card-title') + '"');
        t.need(!document.getElementById('preview-band'), 'the band is still there');
        t.need(location.hash === k.kept('viewAddress'), 'the address is ' + location.hash);
        // The reader's place and tick in the published guide are as they were; the preview's own are under the draft.
        t.need(localStorage.getItem('ag-progress:' + t.picks.guide) === k.kept('place'), 'the published guide\'s saved place or ticks changed: ' + localStorage.getItem('ag-progress:' + t.picks.guide));
        t.need(sessionStorage.getItem('ag-acks:' + t.picks.guide) === k.kept('acks'), 'the warnings confirmed in the published guide changed');
        const own = localStorage.getItem('ag-progress:draft:' + w.draft().id);
        t.need(!!own && (JSON.parse(own).checks[k.kept('step')] ?? [])[0] === true, 'the tick made in the preview is not kept under the draft: ' + own);
        t.need(g.walk.check().result !== 'fail' && g.walk.steps().length > 0, 'the published guide is not back');
        await k.state('review after the preview');
        return { card: k.text('#card-title'), draftPlace: JSON.parse(own).n };
      }),
      wait: 200,
      shot: 'preview-3-back',
    },
    { name: 'P again', key: ['p'], wait: 2500 },
    {
      name: 'in the preview again',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        await k.wait(() => w.screen() === 'preview', 'the preview');
        await w.settled();
        return w.screen();
      }),
    },
    { name: 'the page is loaded again during the preview', reload: true },
    {
      name: 'a reload during a preview opens the review, on the same card; the published guide is the one the player has',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const g = window.__guide;
        const w = g.write;
        await k.wait(() => w.screen() === 'review', 'the review after a reload', 12000);
        await t.settle(8000, 500);
        t.need(w.state().card === 5, 'the card is ' + w.state().card);
        t.need(!document.getElementById('preview-band') && g.walk.player().mode === 'look', 'the page came back in a preview');
        t.need(location.hash === k.kept('viewAddress'), 'the address is ' + location.hash);
        t.need(localStorage.getItem('ag-progress:' + t.picks.guide) === k.kept('place'), 'the published guide\'s saved place changed');
        await k.state('review after a reload during a preview', { keyboard: false });
        return { card: w.state().card, screen: w.screen() };
      }),
      wait: 200,
      shot: 'preview-4-after-reload',
    },
    { name: 'verdict', eval: js(verdict) },
  ];

  // The picture, every input, a phone, a big model, the network off, a draft where a guide should be, the stills (write-more.mjs).
  const more = moreRuns({ js, jw, verdict, fresh, ready, file, fixtures, outDir, now: NOW, big, faultGuide });
  // What the second check still found: a run of its own (write-second.mjs).
  const second = fixable && existsSync(join(fixtures, 'bom-messy.csv')) ? secondRuns({ js, jw, verdict, fresh, ready, file, fixtures }) : { 'write-second': noFixtures };
  // What the third check still found: a run of its own (write-third.mjs).
  const third = fixable && existsSync(join(fixtures, 'bom-messy.csv')) ? thirdRuns({ js, jw, verdict, fresh, ready, file, fixtures }) : { 'write-third': noFixtures };
  // What the fourth check still found: a run of its own (write-fourth.mjs).
  const fourth = fixable && existsSync(join(fixtures, 'bom-messy.csv')) && existsSync(join(fixtures, 'sources', 'procedure-clean.txt')) ? fourthRuns({ js, jw, verdict, fresh, ready, file, fixtures }) : { 'write-fourth': noFixtures, 'write-fourth-picture': noFixtures };
  // The stills of the torque questions are a run of their own, "write-stills-torque": those of the fourth round (write-fourth.mjs has
  // the helpers for them), then those of the fifth (write-fifth.mjs). At the end of "write-stills" they made it longer than one run may take.
  const { designStills: torqueStills = [], ...fourthNamed } = fourth;
  // What the fifth check still found: two runs of their own, and a run of stills for the design check (write-fifth.mjs).
  const fifth = fixable && existsSync(join(fixtures, 'sources', 'procedure-clean.txt')) && existsSync(join(fixtures, 'expected', 'procedure-clean.decisions.json')) ? fifthRuns({ js, jw, verdict, fresh, ready, file, fixtures }) : { 'write-fifth': noFixtures, 'write-fifth-small': noFixtures };
  const { designStills: fifthStills = [], ...fifthNamed } = fifth;
  const torqueRun = torqueStills.length + fifthStills.length > 0 ? [...torqueStills, ...fifthStills, { name: 'verdict', eval: js(verdict) }] : noFixtures;
  // What the fifth check found on the screens: two runs, and the stills of the round (write-sixth.mjs).
  const sixth = fixable && existsSync(join(fixtures, 'sources', 'procedure-clean.txt')) && existsSync(join(fixtures, 'expected', 'procedure-clean.decisions.json')) ? sixthRuns({ js, jw, verdict, fresh, ready, file, fixtures }) : { 'write-sixth': noFixtures, 'write-sixth-small': noFixtures, 'write-sixth-stills': noFixtures };
  // Two pieces side by side read as two, in the player, on the print page and here; and no two marks lie on one another (own-lines.mjs).
  const ownLines = existsSync(join(fixtures, 'steps-messy.xlsx')) ? ownLineRuns({ js, jw, verdict, fresh, ready, file }) : { 'own-lines': noFixtures };
  return { 'write-keys': keysRun, 'write-wide': wideRun, 'write-draft': draftRun, 'write-preview': previewRun, 'write-fixes': fixes['write-fixes'], ...second, ...third, ...fourthNamed, ...fifthNamed, ...sixth, 'write-stills-torque': torqueRun, ...more, ...ownLines };
}
