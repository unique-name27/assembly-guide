// Step lists for what the fifth check of "Write the steps" still found (they use the helpers of
// tools/shots/write-steps.mjs, which hands them over: see writeRuns there).
//
//   write-fifth    960 x 540 unless a step says otherwise, low tier. One promise after the other:
//                  - "check this torque" (a torque that was read, while something else in its step may
//                    bear on it). A procedure is pasted that holds one torque that reads plainly, three
//                    that were read and need a look, and one sentence that could not be read. "What we
//                    found" counts the two sorts apart, in words. Until they are answered no step holds
//                    one of them, the step cannot be confirmed, and "To do" names each. On the card: the
//                    whole sentence, what was read in the words the guide's own player prints, the other
//                    sentence, and three answers in this order: keep the reading (the button names value
//                    and unit), type another value with its unit, remove the torque. All three are given
//                    by real keys, the first by T, Tab, Enter sent with no pause; after each the page
//                    says back what the step now holds, aloud and in a line on the card;
//                  - one unit, one wording: the line under the button, the line said back, the card's
//                    own "Tighten to" line and the button that keeps a reading print a torque exactly
//                    as the player of the preview prints it, with the same torque in the second unit;
//                    the list of units says the guide's word beside the one authors type;
//                  - a note beside a typed torque ("max") in a field that starts empty, named in the
//                    line under the button, and saved with the torque;
//                  - a card with two torque questions keeps one line per answer, the newest in view,
//                    and the second says how many torques the step now has;
//                  - the guide saved by the page's own button, reached by real keys, holds exactly what
//                    was answered;
//                  - text outside every step that names a torque is a line of "What we found" and of
//                    "To do", with the text quoted, and a question of the last card;
//                  - the head of the review says what it counts ("8 open in all").
//   write-fifth-small
//                  812 x 375 and 320 x 568 (a phone on its side, a small phone):
//                  - Tab to the button of every torque answer of the run: the line under it (what will
//                    be written, or why it has nothing to do) is whole inside the card and on top at
//                    its own place;
//                  - the line "N answers. M are further down." counts an answer as further down only
//                    when none of its controls is in view;
//                  - the one-row head reads "Step 12 of 14 · 8 open in all";
//                  then at 960 x 540:
//                  - a card with nothing to mark: when the keyboard goes from a row that is asked about
//                    a part to a question of the card itself, the picture goes back to the whole machine;
//                  - a step spreadsheet with a column that reads as torques and is not used, and with
//                    torque cells that are a dash or "n/a": each is a plain line of "What we found" and
//                    of "To do"; the column stands with the columns to check, with the keyboard on its list;
//                    a dash asks nothing.
//
//   designStills   (not a run of its own: tools/shots/write-steps.mjs puts it into "write-stills-torque")
//                  the stills of this round the design is judged by, at the best quality (960 x 540,
//                  320 x 568 and 812 x 375): see the comment above its steps at the end of this file.
//
// Nothing expected is a count typed in by hand: the numbers come from the draft and the page; the
// sentences are typed here from the rules that word them, and the torques are written with the
// function the player uses (src/guide/words.ts), read from the page of the preview.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------------------------------------
// Helpers installed in the page beside the others (window.__setup, window.__walkUi, window.__writeKit).
// ---------------------------------------------------------------------------------------------
export const fifthKit = async () => {
  if (window.__f5) return window.__f5;
  const t = await window.__setup();
  const u = await window.__walkUi();
  const k = await window.__writeKit();
  const g = window.__guide;
  const w = g.write;
  const s = { landings: [] };
  s.clean = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  s.card = () => document.getElementById('write-card');
  s.on = () => u.focusName();
  s.toReview = async () => {
    await k.wait(() => w.screen() === 'found', '"What we found"', 20000);
    await t.sleep(200);
    await k.press('found-continue', 300);
    await k.wait(() => w.screen() === 'review', 'the review', 20000);
    await w.settled();
    return w.state();
  };
  // The picture has come to rest, the look at what is behind what (which waits a moment after it) is over, and what fades has faded.
  s.rest = async () => {
    await t.settle(8000, 500);
    await t.sleep(350);
    await t.settle(8000, 300);
  };
  s.sameView = (a, b) => {
    const turned = Math.abs(((a.turnDeg - b.turnDeg + 540) % 360) - 180);
    return turned < 1.5 && Math.abs(a.tiltDeg - b.tiltDeg) < 1.5 && Math.abs(a.distance - b.distance) <= Math.max(a.distance, b.distance) * 0.02;
  };
  s.viewWords = (v) => Math.round(v.turnDeg) + '/' + Math.round(v.tiltDeg) + ' at ' + Math.round(v.distance) + ' mm';
  // The open torque questions, of both sorts: "could not be read" (STEP_TORQUE) and "check this torque" (STEP_TORQUE_CHECK).
  s.torqueQuestions = () => w.answers().filter((each) => each.code === 'STEP_TORQUE' || each.code === 'STEP_TORQUE_CHECK');
  s.asked = (quoted) => s.torqueQuestions().find((each) => each.message.includes(quoted)) ?? null;
  s.stepNumber = (id) => w.draft().steps.findIndex((step) => step.id === id) + 1;
  s.torquesOf = (id) => (w.draft().steps.find((step) => step.id === id)?.torque ?? []).map((torque) => ({ value: torque.value, unit: torque.unit, note: torque.note ?? null, row: torque.row }));
  // The item the keyboard is on (its heading has the keyboard): its block, its question and its answers.
  s.item = () => {
    const heading = document.activeElement;
    const block = heading?.closest?.('.w-rowblock, .w-own');
    if (!block || heading.tagName !== 'H3') return null;
    const ask = block.querySelector('.w-ask');
    return { heading, block, ask, sentence: ask?.querySelector('.w-sentence') ?? null, prefix: heading.id.replace(/-title$/, '') };
  };
  // "Check this torque" as the card draws it: short lines, the other sentence set apart, the question last.
  s.checkLines = (item) => {
    const box = item?.ask?.querySelector('.w-sentence.w-tq');
    if (!box) return null;
    const line = (name) => s.clean(box.querySelector('[data-line="' + name + '"]')?.innerText);
    const other = box.querySelector('.w-tq-other');
    const asks = box.querySelector('.w-tq-asks');
    const weight = (element) => (element ? Number(getComputedStyle(element).fontWeight) : null);
    return { yours: line('yours'), read: line('read'), also: line('also'), other: other ? s.clean(other.innerText) : null, asks: s.clean(asks?.innerText), otherWeight: weight(other), otherBar: other ? parseFloat(getComputedStyle(other).borderLeftWidth) : 0, asksWeight: weight(asks), paragraphs: box.querySelectorAll('p, blockquote').length };
  };
  // The heading of the item the keyboard is on, without its tag.
  s.headingOf = (item) => {
    const copy = item.heading.cloneNode(true);
    for (const tag of copy.querySelectorAll('.w-tag')) tag.remove();
    return s.clean(copy.textContent);
  };
  s.landed = (quoted, label) => {
    const item = s.item();
    if (!t.need(!!item && !!item.sentence && s.clean(item.sentence.innerText).includes(quoted), label + ': T did not reach the question that says "' + quoted + '": the keyboard is on ' + s.on())) return null;
    return item;
  };
  // What is on top at the question's sentence and at each control of its answers that is in the card's view: that very thing.
  s.onTop = (label) => {
    const item = s.item();
    if (!t.need(!!item && !!item.ask && !!item.sentence, label + ': the keyboard is on ' + s.on() + ', not on the heading of an item with a question')) return null;
    const card = s.card();
    const frame = card.getBoundingClientRect();
    const foot = frame.top + card.clientHeight;
    const things = [item.sentence, ...item.ask.querySelectorAll('.w-below, .w-answers input, .w-answers select, .w-answers button')];
    const out = { card: Math.round(card.clientHeight), item: Math.round(item.block.getBoundingClientRect().height), looked: 0, covered: [] };
    const name = (element) => element.id || String(element.className).split(' ')[0] || element.tagName;
    for (const thing of things) {
      const box = thing.getBoundingClientRect();
      const top = Math.max(box.top, frame.top);
      const bottom = Math.min(box.bottom, foot);
      if (bottom - top < 6) continue;
      out.looked += 1;
      for (const y of [top + 3, (top + bottom) / 2, bottom - 3]) {
        const at = document.elementFromPoint(box.left + Math.min(box.width / 2, 60), y);
        if (!(at && (at === thing || thing.contains(at)))) {
          out.covered.push(name(thing) + ' at y ' + Math.round(y) + ' is under ' + (at ? name(at) : 'nothing'));
          break;
        }
      }
    }
    const sentenceBox = item.sentence.getBoundingClientRect();
    t.need(Math.min(sentenceBox.bottom, foot) - Math.max(sentenceBox.top, frame.top) >= Math.min(sentenceBox.height, 14), label + ': the question\'s sentence is not in the card\'s view');
    t.need(out.covered.length === 0, label + ': ' + out.covered.length + ' of ' + out.looked + ' things of the question that are in view are covered: ' + out.covered.join('; '));
    return out;
  };
  // The reason under a button that has nothing to do, as it is drawn: what the stylesheet writes in front of it, then its own words.
  s.shownWhy = (element) => {
    const before = getComputedStyle(element, '::before').content;
    const lead = before && before !== 'none' && before !== 'normal' ? before.replace(/^["']|["']$/g, '') : '';
    return s.clean(lead + element.innerText);
  };
  // The answers of an item as the page draws them, in order: a button alone, or a form (a value, a list of units, a note) with its button.
  s.answers = (prefix) => {
    const item = document.getElementById(prefix + '-title')?.closest('.w-rowblock, .w-own');
    const list = item?.querySelector('.w-ask .w-answers');
    return [...(list?.children ?? [])].map((child) => {
      const button = child.matches('button') ? child : child.querySelector('button');
      const tells = button ? document.getElementById(button.id + '-tells') : null;
      const why = button ? document.getElementById(button.id + '-why') : null;
      return { child, button, form: child.classList.contains('w-fields'), label: s.clean(button?.innerText), off: button?.getAttribute('aria-disabled') === 'true', tells: s.clean(tells?.innerText), why: s.clean(why?.innerText), primary: button?.classList.contains('primary') === true };
    });
  };
  // The form of a typed torque: the value, the list of units, the note, and its button.
  s.form = (prefix) => {
    const field = document.getElementById(prefix + '-torque');
    const list = document.getElementById(prefix + '-torque-unit');
    const note = document.getElementById(prefix + '-torque-note');
    // (The note is folded behind a small button until the author asks for it: the common answer is value, unit, button.)
    const add = document.getElementById(prefix + '-torque-note-add');
    const button = [...(field?.closest('.w-fields')?.querySelectorAll('button') ?? [])][0] ?? null;
    const labelOf = (control) => s.clean(control?.labels?.[0]?.innerText);
    return {
      field,
      list,
      note,
      add,
      addLabel: s.clean(add?.innerText),
      button,
      primary: button?.classList.contains('primary') === true,
      fieldHint: s.clean(field ? document.getElementById(field.id + '-hint')?.innerText : ''),
      fieldLabel: labelOf(field),
      noteLabel: labelOf(note),
      value: field?.value ?? null,
      noteValue: note?.value ?? '',
      unit: list?.value ?? null,
      chosen: list ? s.clean(list.selectedOptions[0]?.textContent) : null,
      labels: list ? [...list.options].map((option) => s.clean(option.textContent)) : [],
      label: s.clean(button?.innerText),
      off: button?.getAttribute('aria-disabled') === 'true',
      why: s.clean(button ? document.getElementById(button.id + '-why')?.innerText : ''),
      tells: s.clean(button ? document.getElementById(button.id + '-tells')?.innerText : ''),
      hint: s.clean(list ? document.getElementById(list.id + '-hint')?.innerText : ''),
    };
  };
  // The lines on the card that say back what a step holds after an answer, in the order they were written; the last is the newest.
  s.saidLines = () => [...document.querySelectorAll('#write-card .w-said')].map((line) => ({ line, id: line.id, text: s.clean(line.innerText), newest: line.dataset.newest === 'true', unseen: u.unseen(line) }));
  // The card's own "Tighten to" line: one entry for each torque of the step.
  s.tightenTo = () => {
    const row = [...document.querySelectorAll('#step-says > div')].find((each) => s.clean(each.querySelector('dt')?.innerText) === 'Tighten to');
    const dd = row?.querySelector('dd');
    if (!dd) return null;
    const items = [...dd.querySelectorAll('li')].map((li) => s.clean(li.innerText));
    const copy = dd.cloneNode(true);
    for (const extra of copy.querySelectorAll('.w-tag, .w-btn')) extra.remove();
    return items.length > 0 ? items : [s.clean(copy.textContent)];
  };
  // The line under a button that has the keyboard (what will be written, or why it has nothing to do): whole inside the card's view, inside the window, and on top at its own place.
  s.lineUnder = (button, label) => {
    const line = (button && (document.getElementById(button.id + '-tells') ?? document.getElementById(button.id + '-why'))) || null;
    if (!t.need(document.activeElement === button, label + ': the keyboard is on ' + s.on() + ', not on the button')) return null;
    if (!t.need(!!line && s.clean(line.innerText) !== '', label + ': the button "' + s.clean(button?.innerText) + '" has no line under it')) return null;
    const card = s.card();
    const frame = card.getBoundingClientRect();
    const top = frame.top;
    const foot = frame.top + card.clientHeight;
    const box = line.getBoundingClientRect();
    const own = button.getBoundingClientRect();
    const words = s.clean(line.innerText);
    const place = ' (the line runs from y ' + Math.round(box.top) + ' to ' + Math.round(box.bottom) + ', the button from ' + Math.round(own.top) + ' to ' + Math.round(own.bottom) + '; the card shows ' + Math.round(top) + ' to ' + Math.round(foot) + ')';
    const whole = box.top >= top - 0.5 && box.bottom <= foot + 0.5 && box.bottom <= innerHeight + 0.5 && box.left >= -0.5 && box.right <= innerWidth + 0.5;
    t.need(whole, label + ': with the keyboard on "' + s.clean(button.innerText) + '" the line under it, "' + words + '", is not whole inside the card' + place);
    t.need(own.top >= top - 0.5 && own.bottom <= foot + 0.5, label + ': the button that has the keyboard is not whole inside the card' + place);
    let covered = null;
    if (whole) {
      for (const y of [box.top + 2, (box.top + box.bottom) / 2, box.bottom - 2]) {
        const at = document.elementFromPoint(box.left + Math.min(box.width / 2, 40), y);
        if (!(at && (at === line || line.contains(at)))) covered = 'at y ' + Math.round(y) + ' it is under ' + (at ? at.id || String(at.className).split(' ')[0] || at.tagName : 'nothing');
      }
      t.need(covered === null, label + ': the line "' + words + '" is not on top at its own place: ' + covered);
    }
    const out = { button: s.clean(button.innerText), line: words, whole, covered, card: Math.round(card.clientHeight) };
    s.landings.push({ label, ...out });
    return out;
  };
  // How many answers of the item are further down than the card shows, counted here from the page: an answer of which no control is in view.
  s.furtherDown = (item) => {
    const card = s.card();
    const frame = card.getBoundingClientRect();
    const top = frame.top;
    const foot = frame.top + card.clientHeight;
    const seen = (control) => {
      const box = control.getBoundingClientRect();
      return box.height > 0 && Math.min(box.bottom, foot) - Math.max(box.top, top) >= Math.min(box.height, 14);
    };
    const answers = [...(item.ask.querySelector('.w-answers')?.children ?? [])].filter((child) => child.getClientRects().length > 0);
    const controls = (answer) => (answer.matches('button, input, select, textarea') ? [answer] : [...answer.querySelectorAll('button, input, select, textarea')]);
    return { total: answers.length, below: answers.filter((answer) => !controls(answer).some(seen)).length, firstInView: answers[0] ? controls(answers[0]).some(seen) : false };
  };
  // The line under the question that says how many answers there are and how many are further down: it counts as this run counts.
  s.belowLine = (label) => {
    const item = s.item();
    if (!item?.ask) return null;
    const count = s.furtherDown(item);
    const line = item.ask.querySelector('.w-below');
    const text = s.clean(line?.innerText);
    const want = count.below === 0 ? '' : count.total === 1 ? '1 answer. It is further down.' : count.total + ' answers. ' + count.below + ' ' + (count.below === 1 ? 'is' : 'are') + ' further down.';
    t.need(text === want, label + ': ' + count.below + ' of ' + count.total + ' answers have no control in the card\'s view, and under the question the page says "' + text + '", not "' + want + '"');
    if (count.firstInView) t.need(!new RegExp('^' + count.total + ' answers\\. ' + count.total + ' are further down').test(text), label + ': the first answer has a control in view and the page says "' + text + '"');
    return { ...count, text };
  };
  window.__f5 = s;
  return s;
};

/** True in the page while the keyboard is not on the heading of the item whose sentence holds the text kept under `fifth:want`. */
export const NOT_ON_WANTED = `(() => { const want = sessionStorage.getItem('fifth:want') ?? ''; const on = document.activeElement; const sentence = on && on.tagName === 'H3' && on.closest ? (on.closest('.w-own, .w-rowblock')?.querySelector('.w-sentence')?.innerText ?? '').replace(/\\s+/g, ' ') : ''; return want !== '' && !sentence.includes(want); })()`;
/** True in the page while something still needs the author. */
export const STILL_OPEN = `window.__guide.write.questions().length > 0`;

export function fifthRuns({ js, jw: jwBase, verdict, fresh, ready, fixtures }) {
  const KIT = `window.__fifthKit = window.__fifthKit || (${fifthKit.toString()});`;
  const jw = (fn, values) => KIT + ' ' + jwBase(fn, values);
  const read = (name) => readFileSync(join(fixtures, name), 'utf8');
  const size = (width, height) => ({ name: `the window is ${width} x ${height}`, size: [width, height], wait: 600 });

  // The clean procedure of the fixtures with its torques changed:
  //   step 1   "Tighten to 0.6 N·m." stays: it reads plainly, with no question;
  //   step 4   "Tighten to 8 in-lb." and then a sentence that does not begin as an instruction: read, and needs a look;
  //   step 9   "Tighten to 0.6 Nm. No more.": read, and a limit stands alone behind it: needs a look;
  //   step 12  "Tighten the nuts to 1.2 Nm for now." cannot be read (it is about tightening, so it is asked about by itself);
  //            "Tighten the screws to 0.8 Nm." can, and needs a look beside it;
  //            (a sentence that is not about tightening at all, "The thread strips at 1.2 Nm.", is one question, not two: see write-sixth.mjs)
  //   after the last step, a paragraph that names a torque and is part of no step.
  const OUTSIDE = 'All M3 screws: 0.6 Nm unless a step says otherwise';
  const swaps = [
    ['Tighten to 0.9 N·m. Four nuts on each heatsink', 'Tighten to 8 in-lb. Four nuts on each heatsink'],
    ['Check: All eight nuts are tightened to 0.9 N·m.', 'Check: All eight nuts are tight.'],
    ['9. Fit the air cover over the processors and memory.', '9. Fit the air cover over the processors and memory. Tighten to 0.6 Nm. No more.'],
    ['(P/N MS-0304-ZN). Tighten to 0.6 N·m. Use a Phillips screwdriver, size 1, with a torque setting.\nCAUTION: Look inside', '(P/N MS-0304-ZN). Tighten the nuts to 1.2 Nm for now. Tighten the screws to 0.8 Nm. Use a Phillips screwdriver, size 1, with a torque setting.\nCAUTION: Look inside'],
    ['Check: All 16 screws are in and tightened to 0.6 N·m.', 'Check: All 16 screws are in.'],
  ];
  let procedure = read('sources/procedure-clean.txt');
  for (const [from, to] of swaps) {
    if (!procedure.includes(from)) throw new Error('write-fifth: fixtures/.../sources/procedure-clean.txt no longer holds "' + from.slice(0, 60) + '" (its sentences have changed)');
    procedure = procedure.replace(from, to);
  }
  procedure = procedure.replace(/\s*$/, '') + '\n\nAfter the build\n\n' + OUTSIDE + '.\n';
  // The four torque questions of this text, each by words that only its sentence holds; and the steps they stand in.
  const Q = {
    other: { quoted: 'Your text: "Tighten to 8 in-lb"', step: 'fit-both-heatsinks' },
    remove: { quoted: 'Your text: "Tighten to 0.6 Nm"', step: 'fit-air-cover-over' },
    unread: { quoted: '"Tighten the nuts to 1.2 Nm for now" could not be read', step: 'close-lid-and-fit' },
    keep: { quoted: 'Your text: "Tighten the screws to 0.8 Nm"', step: 'close-lid-and-fit' },
  };
  const PLAIN_STEP = 'lower-mainboard-onto-its';
  const ASKED_STEPS = [...new Set(Object.values(Q).map((each) => each.step))];
  // Every decision of the fixture that is not about a torque and is not the confirmation of a step whose torque is still asked about (set-up).
  const decisions = JSON.parse(read('expected/procedure-clean.decisions.json')).filter((each) => each.type !== 'torque' && !(each.type === 'confirm-step' && ASKED_STEPS.includes(each.step)));
  const UNIT_LABELS = ['Choose the unit', 'N·m', 'cN·m', 'in-lb (shown as lbf·in)', 'ft-lb (shown as lbf·ft)', 'kgf·cm'];

  const paste = {
    name: 'the procedure is pasted into the box (as a person\'s paste arrives) and "Read this text" is pressed',
    eval: jw(async () => {
      const t = await window.__setup();
      const k = await window.__writeKit();
      const w = window.__guide.write;
      const box = document.getElementById('write-paste');
      if (!t.need(!!box, 'there is no paste box')) return null;
      box.focus();
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      set.call(box, window.__values.text);
      box.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
      await t.sleep(150);
      await k.press('write-use-text', 400);
      await k.wait(() => w.screen() === 'found', '"What we found"', 20000);
      await t.sleep(300);
      return { pasted: window.__values.text.length };
    }, { text: procedure }),
    wait: 300,
  };
  /** "Continue", then the set-up decisions: what is left open is the torque questions, the confirmations of their steps, and the text outside the steps. */
  const toReview = (setUp) => ({
    name: '"Continue": the review opens' + (setUp ? '; every decision of the fixture that is not about a torque is made (set-up)' : ''),
    eval: jw(async () => {
      const t = await window.__setup();
      const k = await window.__writeKit();
      const s = await window.__fifthKit();
      const w = window.__guide.write;
      const state = await s.toReview();
      if (window.__values.decisions) {
        k.decide(window.__values.decisions);
        await t.sleep(300);
      }
      await s.rest();
      return { state, open: w.questions().map((each) => each.code) };
    }, { decisions: setUp ? decisions : null }),
    wait: 200,
  });
  /** T by real keys until the keyboard is on the heading of the item whose sentence holds the text kept under `fifth:want` (a press that is not needed is left out). */
  const tToWanted = (most = 12) => Array.from({ length: most }, () => ({ when: NOT_ON_WANTED, name: 'T (a real key press): the next thing that needs you', key: ['t'], wait: 450 }));
  /** Keeps the words of a question as the ones T is to reach; the keyboard starts on the title of the first card. */
  const want = (quoted, label) => ({
    name: label + ': the question is among the open items; the keyboard starts on the first card\'s title',
    eval: jw(async () => {
      const t = await window.__setup();
      const k = await window.__writeKit();
      const w = window.__guide.write;
      const question = w.answers().find((each) => each.message.includes(window.__values.quoted));
      if (!t.need(!!question, 'no open question says "' + window.__values.quoted + '": ' + JSON.stringify(w.answers().map((each) => each.code + ' ' + each.message.slice(0, 60))))) return null;
      sessionStorage.setItem('fifth:want', window.__values.quoted);
      await k.goCard(0);
      document.getElementById('card-title').focus();
      await t.sleep(250);
      return { code: question.code, message: question.message, unit: question.unit ?? null, step: question.step ?? null };
    }, { quoted }),
  });

  // =============================================================================================
  // write-fifth: the two sorts of torque question, by real keys to a saved guide.
  // =============================================================================================
  const main = [
    ...fresh('?q=low#/g/GUIDE/write', 'a procedure with one plain torque, three that need a look and one that cannot be read: a fresh visit, straight into "Write the steps"'),
    ready,
    paste,
    {
      name: '"What we found": the torques that could not be read and the ones that were read and need a look are counted apart, in words; the text outside every step that names a torque is a line of its own, quoted; all of it in view on arrival, with the keyboard on "Continue"',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const s = await window.__fifthKit();
        const block = document.getElementById('found-torque');
        if (!t.need(!!block, '"What we found" has no block about torque')) return null;
        const count = s.clean(document.getElementById('found-torque-count')?.innerText);
        // By how this text was made: one sentence that cannot be read, three torques that were read and need a look.
        const want = '1 torque could not be read. 3 torques were read and need a look. None of them is in the guide until you have answered: you are asked about each one after "Continue".';
        t.need(count === want, 'the block reads "' + count + '", not "' + want + '"');
        const lines = [...block.querySelectorAll('#found-torque-lines li')].map((li) => ({ code: li.dataset.code, text: s.clean(li.innerText) }));
        const outside = lines.filter((each) => each.code === 'TEXT_NAMES_TORQUE');
        t.need(outside.length === 1 && outside[0].text.startsWith('This text names a torque and is not part of any step: "' + window.__values.outside + '". If it applies, add it to the steps it is for.'), 'the text outside the steps is listed as ' + JSON.stringify(outside.map((each) => each.text)));
        // Said once: not again in the list at the end of the screen.
        const again = [...document.querySelectorAll('#found-notes li')].map((li) => s.clean(li.innerText)).filter((text) => text.includes('names a torque'));
        t.need(again.length === 0, 'the text outside the steps is said a second time in the list at the end: ' + JSON.stringify(again));
        // The torques the block has counted are not listed a second time, as questions, in the list at the end of the screen.
        const notes = [...document.querySelectorAll('#found-notes li')].map((li) => s.clean(li.innerText));
        const asked = notes.filter((text) => /in-lb|\bNm\b|N·m|torque/i.test(text));
        t.need(asked.length === 0, 'the list at the end of "What we found" lists the torques the block has counted again: ' + JSON.stringify(asked));
        // The torque that read plainly is counted too: the author sees that it was read.
        const read = s.clean(document.getElementById('found-torque-read')?.innerText);
        t.need(read === '1 torque was read with nothing to ask.', 'the block says of the torques that read plainly: "' + read + '"');
        // The top of the screen is what the author sees on arrival.
        t.need(u.unseen(document.getElementById('found-title')) === null, 'on arrival the heading "What we found" is ' + u.unseen(document.getElementById('found-title')));
        t.need(u.unseen(document.getElementById('found-torque-count')) === null, 'on arrival the line that counts the torques is ' + u.unseen(document.getElementById('found-torque-count')));
        t.need(u.unseen(block.querySelector('li[data-code="TEXT_NAMES_TORQUE"]')) === null, 'on arrival the line about the text outside the steps is ' + u.unseen(block.querySelector('li[data-code="TEXT_NAMES_TORQUE"]')));
        t.need(document.activeElement?.id === 'found-continue', 'on arrival the keyboard is on ' + s.on() + ', not on "Continue"');
        u.keyboard('"What we found", a pasted procedure');
        window.__fifth = { found: count };
        return { count, lines };
      }, { outside: OUTSIDE }),
      wait: 200,
      shot: 'fifth-01-found-torque',
    },
    toReview(true),
    {
      name: 'the review: what is open is the four torque questions (one "could not be read", three "check this torque", as "What we found" counted), the confirmations of their three steps and the text outside the steps; none of the asked torques is in a step or in the built guide; the plain one is; the head says what it counts; "This step is right" waits. D (a real key) opens "To do"',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__fifthKit();
        const w = window.__guide.write;
        const open = w.answers();
        const unread = open.filter((each) => each.code === 'STEP_TORQUE');
        const toCheck = open.filter((each) => each.code === 'STEP_TORQUE_CHECK');
        t.need(unread.length === 1 && toCheck.length === 3, 'the review asks ' + unread.length + ' "could not be read" and ' + toCheck.length + ' "check this torque"; "What we found" said: ' + window.__fifth.found);
        const others = open.filter((each) => each.code !== 'STEP_TORQUE' && each.code !== 'STEP_TORQUE_CHECK').map((each) => each.code).sort();
        t.need(JSON.stringify(others) === JSON.stringify(['NOTE_CHECK', 'STEP_READ', 'STEP_READ', 'STEP_READ']), 'beside the torque questions these are open: ' + JSON.stringify(others));
        for (const [name, each] of Object.entries(window.__values.questions)) {
          const question = s.asked(each.quoted);
          t.need(!!question && question.step === each.step, 'the question "' + name + '" (' + each.quoted + ') is ' + (question ? 'in step ' + question.step : 'not asked'));
        }
        // Until they are answered: no torque in their steps, and none in the guide that would be built.
        const built = w.built('preview');
        for (const step of window.__values.asked) {
          t.need(s.torquesOf(step).length === 0, 'step ' + step + ' holds ' + JSON.stringify(s.torquesOf(step)) + ' before its torque question is answered');
          t.need((built.steps.find((each) => each.id === step)?.torque ?? []).length === 0, 'the built guide holds a torque for ' + step + ' before its question is answered');
        }
        t.need(JSON.stringify(s.torquesOf(window.__values.plain)) === JSON.stringify([{ value: 0.6, unit: 'Nm', note: null, row: s.torquesOf(window.__values.plain)[0]?.row ?? null }]), 'the plain torque of step 1 is ' + JSON.stringify(s.torquesOf(window.__values.plain)));
        t.need(!w.state().ready, 'the guide counts as ready with torque questions open');
        // The head counts the whole draft, and says so.
        const state = s.clean(document.getElementById('write-state').innerText);
        t.need(state.endsWith(open.length + ' open in all'), 'the head reads "' + state + '" with ' + open.length + ' open in the whole draft');
        // The step of a torque that is asked about cannot be confirmed.
        await k.goCard(s.stepNumber(window.__values.questions.other.step));
        const confirm = document.getElementById('step-confirm');
        t.need(!!confirm && confirm.getAttribute('aria-disabled') === 'true' && s.clean(document.getElementById('step-confirm-why')?.innerText) === '1 thing in this step still needs you.', '"This step is right" of the heatsinks is ' + (confirm?.getAttribute('aria-disabled') === 'true' ? 'unavailable' : 'available') + ': "' + s.clean(document.getElementById('step-confirm-why')?.innerText) + '"');
        document.getElementById('card-title').focus();
        await t.sleep(200);
        window.__fifth.open = open.length;
        return { open: open.map((each) => each.code), state };
      }, { questions: Q, asked: ASKED_STEPS, plain: PLAIN_STEP }),
      key: ['d'],
      wait: 400,
    },
    {
      name: '"To do" names each torque question by its step and its own sentence, and the text outside the steps with the text quoted; each is a row of the list (one Tab stop, the arrows move). End, Enter (real keys): the last of them',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const s = await window.__fifthKit();
        const w = window.__guide.write;
        const dialog = document.querySelector('dialog[open]');
        if (!t.need(dialog?.id === 'write-todo-dialog', 'D did not open "To do": ' + (dialog?.id ?? 'no dialog'))) return null;
        const rows = [...dialog.querySelectorAll('#write-todo-list button.pick-row')].map((row) => s.clean(row.querySelector('.pick-title')?.innerText));
        const draft = w.draft();
        for (const each of Object.values(window.__values.questions)) {
          const question = s.asked(each.quoted);
          const number = s.stepNumber(each.step);
          const line = 'Step ' + number + ' – ' + draft.steps[number - 1].title + ': ' + (question?.message ?? '');
          t.need(rows.includes(line), '"To do" has no line "' + line + '"');
        }
        const outside = rows.filter((row) => row.startsWith('This text names a torque and is not part of any step: "' + window.__values.outside + '".'));
        t.need(outside.length === 1, '"To do" lists the text outside the steps ' + outside.length + ' times: ' + JSON.stringify(rows.filter((row) => row.includes('names a torque'))));
        t.need(dialog.querySelector('#write-todo-list')?.contains(document.activeElement) === true, 'the keyboard is on ' + s.on() + ', not in the list of "To do"');
        u.keyboard('"To do" with torque questions');
        window.__fifth.todo = rows.length;
        // (The last line that needs the author is the text outside the steps: the last card's question. The lines after it are worth a look only.)
        window.__fifth.outsideAt = rows.findIndex((row) => row === outside[0]);
        return { rows: rows.filter((row) => /torque/i.test(row)) };
      }, { questions: Q, outside: OUTSIDE }),
      keys: jw(async () => {
        const list = document.querySelector('dialog[open] #write-todo-list');
        const stop = list?.querySelector('[tabindex="0"]');
        const from = Number(stop?.dataset.row ?? 0);
        const to = window.__fifth.outsideAt;
        return [...Array(Math.abs(to - from)).fill(to > from ? 'ArrowDown' : 'ArrowUp'), 'Enter'];
      }),
      wait: 500,
      shot: 'fifth-02-to-do',
    },
    {
      name: 'Enter on the line of the text outside the steps: the last card, with the keyboard on the heading of that question; its sentence quotes the text',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const s = await window.__fifthKit();
        const w = window.__guide.write;
        t.need(!document.querySelector('dialog[open]'), '"To do" is still open');
        t.need(w.state().card === w.state().cards - 1, 'the card is ' + w.state().card + ', not the last (' + (w.state().cards - 1) + ')');
        const item = s.landed('is not part of any step: "' + window.__values.outside + '"', 'Enter on the line of "To do"');
        if (item) s.onTop('the question about the text outside the steps');
        u.keyboard('after "To do" went to the text outside the steps');
        return { on: s.on(), sentence: s.clean(item?.sentence?.innerText) };
      }, { outside: OUTSIDE }),
      wait: 200,
    },

    // ---- "check this torque", answered by typing another value ----
    want(Q.other.quoted, 'step 4, "Tighten to 8 in-lb" (read, and needs a look)'),
    ...tToWanted(),
    {
      name: 'T landed on "check this torque" of step 4: the whole sentence, what was read in the guide\'s words, the other sentence; three answers in this order: "Keep 8 lbf·in (0.9 N·m)" (with what the guide will show under it), another value with its unit and a note that starts empty, "No torque from this sentence". Tab to the field, 7 is typed (real keys)',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const s = await window.__fifthKit();
        const w = window.__guide.write;
        const item = s.landed(window.__values.q.quoted, 'step 4');
        if (!item) return null;
        await t.sleep(300);
        const top = s.onTop('"check this torque" of step 4, as T landed');
        const sentence = s.clean(item.sentence.innerText);
        // Three short lines and a quote, not one paragraph: the author's words, what was read, the other sentence set apart, the question in bold.
        const lines = s.checkLines(item);
        const want = { yours: 'Your text: "Tighten to 8 in-lb"', read: 'Read as: Tighten to 8 lbf·in (0.9 N·m)', also: 'The step also says:', other: 'Four nuts on each heatsink, a little at a time, in the order 1 to 4 printed on it', asks: 'Does that change the torque?' };
        t.need(!!lines && Object.keys(want).every((key) => lines[key] === want[key]), 'the card asks ' + JSON.stringify(lines) + ', not ' + JSON.stringify(want));
        t.need(!!lines && lines.paragraphs === 5 && lines.otherWeight <= 400 && lines.otherBar >= 3 && lines.asksWeight >= 600, 'the question is not drawn as short lines with the other sentence set apart: ' + JSON.stringify(lines));
        t.need(s.headingOf(item) === 'Check this torque', 'the question is headed "' + s.headingOf(item) + '"');
        // The same words, as one sentence, are what "To do" and the live region say.
        t.need(s.asked(window.__values.q.quoted)?.message === 'Your text: "Tighten to 8 in-lb". Read as: Tighten to 8 lbf·in (0.9 N·m). The step also says: "Four nuts on each heatsink, a little at a time, in the order 1 to 4 printed on it". Does that change the torque?', 'the question\'s own sentence is "' + s.asked(window.__values.q.quoted)?.message + '"');
        const answers = s.answers(item.prefix);
        t.need(JSON.stringify(answers.map((each) => each.label)) === JSON.stringify(['Keep 8 lbf·in (0.9 N·m)', 'Use this value instead', 'No torque from this sentence']), 'the answers are ' + JSON.stringify(answers.map((each) => each.label)));
        t.need(answers[0] && !answers[0].form && !answers[0].off && answers[0].primary && answers[0].tells === 'The guide will show: Tighten to 8 lbf·in (0.9 N·m).', 'the first answer is ' + JSON.stringify({ form: answers[0]?.form, off: answers[0]?.off, primary: answers[0]?.primary, tells: answers[0]?.tells }));
        t.need(answers[1]?.form === true && answers[2]?.form === false, 'the second answer is not a form, or the third is one');
        const form = s.form(item.prefix);
        if (!t.need(!!form.field && !!form.list && !!form.button, 'the second answer has no field, list of units and button')) return null;
        t.need(form.fieldLabel === 'Another torque to show', 'the field is labelled "' + form.fieldLabel + '"');
        // The note is folded behind a small button that comes after "Use this value instead": value, unit, button.
        t.need(form.note === null && !!form.add && form.addLabel === 'Add a note (such as max)' && form.add.getBoundingClientRect().height >= 43.5, 'the note is ' + (form.note ? 'shown before it is asked for' : 'folded') + '; the button for it reads "' + form.addLabel + '", ' + Math.round(form.add?.getBoundingClientRect().height ?? 0) + ' px tall');
        t.need(!!form.add && !!(form.button.compareDocumentPosition(form.add) & Node.DOCUMENT_POSITION_FOLLOWING), 'the button that adds a note does not come after the button that writes the torque');
        t.need(form.fieldHint === 'Type the value first.' && !form.primary, 'under the empty field the page says "' + form.fieldHint + '"; the button has the main look: ' + form.primary);
        t.need(JSON.stringify(form.labels) === JSON.stringify(window.__values.labels), 'the list of units reads ' + JSON.stringify(form.labels));
        // The two quoted sentences together name one unit: the list starts on it, and says where it has that from.
        t.need(form.unit === 'in-lb' && form.hint === 'Chosen because it is the only unit your text names.', 'the list of units is on "' + form.chosen + '" with the line "' + form.hint + '"');
        t.need(form.off && form.why === 'Type the value first.' && form.tells === '', '"Use this value instead" is ' + (form.off ? 'unavailable' : 'available') + ': "' + form.why + '" / "' + form.tells + '"');
        t.need(s.torquesOf(window.__values.q.step).length === 0, 'the step already holds ' + JSON.stringify(s.torquesOf(window.__values.q.step)));
        u.keyboard('T landed on "check this torque"');
        window.__fifth.prefix = item.prefix;
        window.__fifth.open = w.questions().length;
        return { ...top, sentence, answers: answers.map((each) => each.label) };
      }, { q: Q.other, labels: UNIT_LABELS }),
      keys: jw(async () => {
        const k = await window.__writeKit();
        return [...k.to(window.__fifth.prefix + '-torque'), '7'];
      }),
      wait: 300,
      shot: 'fifth-03-check-this-torque',
    },
    {
      name: '7 is typed: under "Use this value instead" the page says what the guide will print, with the same torque in the second unit. Tab to the button, Enter (real keys)',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__fifthKit();
        const form = s.form(window.__fifth.prefix);
        t.need(document.activeElement === form.field && form.value === '7', 'the keyboard is on ' + s.on() + ' and the field holds "' + form.value + '"');
        t.need(!form.off && form.tells === 'The guide will show: Tighten to 7 lbf·in (0.79 N·m).', '"Use this value instead" is ' + (form.off ? 'unavailable: "' + form.why + '"' : 'available') + ' and the page says "' + form.tells + '"');
        // What will be written is in view while it is typed: the same line straight under the value, with the field that has the keyboard.
        t.need(form.fieldHint === form.tells, 'under the value the page says "' + form.fieldHint + '"');
        const hint = document.getElementById(form.field.id + '-hint');
        const card = s.card().getBoundingClientRect();
        const box = hint?.getBoundingClientRect();
        t.need(!!box && box.top >= card.top - 0.5 && box.bottom <= card.top + s.card().clientHeight + 0.5, 'while the value is typed the line that says what the guide will show is not whole inside the card (' + Math.round(box?.top ?? 0) + ' to ' + Math.round(box?.bottom ?? 0) + ')');
        // "Use this value instead" has the main look once its answer is whole, and the button that keeps the reading no longer has.
        const keep = document.getElementById(window.__fifth.prefix + '-answer-1');
        t.need(form.primary && !keep?.classList.contains('primary'), 'with a whole answer typed the main look is on ' + JSON.stringify({ typed: form.primary, keep: keep?.classList.contains('primary') }));
        return { tells: form.tells };
      }),
      keys: jw(async () => {
        const k = await window.__writeKit();
        const s = await window.__fifthKit();
        return [...k.to(s.form(window.__fifth.prefix).button.id), 'Enter'];
      }),
      wait: 450,
    },
    {
      name: 'after Enter: step 4 holds 7 in-lb and nothing else; the page says it back as the guide will print it, aloud and in a line on the card that is in view with nothing scrolled; the card\'s own "Tighten to" line says the same; the question is settled',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const s = await window.__fifthKit();
        const w = window.__guide.write;
        const held = s.torquesOf(window.__values.q.step);
        t.need(JSON.stringify(held) === JSON.stringify([{ value: 7, unit: 'in-lb', note: null, row: null }]), 'step 4 holds ' + JSON.stringify(held) + ': 7 was typed with in-lb chosen');
        const number = s.stepNumber(window.__values.q.step);
        const want = 'Step ' + number + ': the torque is now 7 lbf·in (0.79 N·m).';
        const said = w.said().at(-1) ?? '';
        t.need(said === want, 'after the press the page said "' + said + '", not "' + want + '"');
        t.need(s.clean(document.getElementById('write-live')?.textContent) === want, 'the live region reads "' + s.clean(document.getElementById('write-live')?.textContent) + '"');
        const lines = s.saidLines();
        t.need(lines.length === 1 && lines[0].text === '✓ Done ' + want + ' Use Undo to change it.', 'the card shows ' + JSON.stringify(lines.map((each) => each.text)));
        t.need(lines[0]?.unseen === null, 'the line that says the torque back is ' + lines[0]?.unseen + ' (nothing was scrolled by this run)');
        t.need(JSON.stringify(s.tightenTo()) === JSON.stringify(['7 lbf·in (0.79 N·m), the whole step']), 'the card\'s "Tighten to" line reads ' + JSON.stringify(s.tightenTo()));
        t.need(s.asked(window.__values.q.quoted) === null && w.questions().length === window.__fifth.open - 1, 'the press settled ' + (window.__fifth.open - w.questions().length) + ' items; the question is ' + (s.asked(window.__values.q.quoted) ? 'still open' : 'gone'));
        u.keyboard('after "Use this value instead"');
        return { held, said, on: s.on() };
      }, { q: Q.other }),
      wait: 200,
      shot: 'fifth-04-another-value-said-back',
    },

    // ---- "check this torque", answered by "No torque from this sentence" (kind A's name for the answer that writes none) ----
    want(Q.remove.quoted, 'step 9, "Tighten to 0.6 Nm. No more."'),
    ...tToWanted(),
    {
      name: 'T landed on "check this torque" of step 9, which quotes "No more". Tab to "No torque from this sentence", Enter (real keys)',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__fifthKit();
        const w = window.__guide.write;
        const item = s.landed(window.__values.q.quoted, 'step 9');
        if (!item) return null;
        await t.sleep(300);
        s.onTop('"check this torque" of step 9, as T landed');
        const sentence = s.clean(item.sentence.innerText);
        const lines = s.checkLines(item);
        const want = { yours: 'Your text: "Tighten to 0.6 Nm"', read: 'Read as: Tighten to 0.6 N·m (5.3 lbf·in)', also: 'The step also says:', other: 'No more', asks: 'Does that change the torque?' };
        t.need(!!lines && Object.keys(want).every((key) => lines[key] === want[key]), 'the card asks ' + JSON.stringify(lines) + ', not ' + JSON.stringify(want));
        const answers = s.answers(item.prefix);
        t.need(answers[2]?.tells === 'The guide will show no torque from it.', 'under "No torque from this sentence" the page says "' + answers[2]?.tells + '"');
        t.need(JSON.stringify(answers.map((each) => each.label)) === JSON.stringify(['Keep 0.6 N·m (5.3 lbf·in)', 'Use this value instead', 'No torque from this sentence']), 'the answers are ' + JSON.stringify(answers.map((each) => each.label)));
        window.__fifth.prefix = item.prefix;
        window.__fifth.open = w.questions().length;
        return { sentence };
      }, { q: Q.remove }),
      keys: jw(async () => {
        const k = await window.__writeKit();
        return [...k.to(window.__fifth.prefix + '-answer-3'), 'Enter'];
      }),
      wait: 450,
    },
    {
      name: 'after Enter: step 9 holds no torque, and the page says so, aloud and in a line on the card; the question is settled',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const s = await window.__fifthKit();
        const w = window.__guide.write;
        t.need(s.torquesOf(window.__values.q.step).length === 0, 'step 9 holds ' + JSON.stringify(s.torquesOf(window.__values.q.step)) + ' after "No torque from this sentence"');
        const want = 'Step ' + s.stepNumber(window.__values.q.step) + ' now has no torque.';
        const said = w.said().at(-1) ?? '';
        t.need(said === want, 'after the press the page said "' + said + '", not "' + want + '"');
        const lines = s.saidLines();
        t.need(lines.length === 1 && lines[0].text === '✓ Done ' + want + ' Use Undo to change it.' && lines[0].unseen === null, 'the card shows ' + JSON.stringify(lines.map((each) => [each.text, each.unseen])));
        t.need(JSON.stringify(s.tightenTo()) === JSON.stringify(['none']), 'the card\'s "Tighten to" line reads ' + JSON.stringify(s.tightenTo()));
        t.need(s.asked(window.__values.q.quoted) === null && w.questions().length === window.__fifth.open - 1, 'the press settled ' + (window.__fifth.open - w.questions().length) + ' items');
        u.keyboard('after "No torque from this sentence"');
        return { said };
      }, { q: Q.remove }),
      wait: 200,
    },

    // ---- a torque that could not be read, typed with a note; then "check this torque" kept by T, Tab, Enter with no pause ----
    want(Q.unread.quoted, 'step 12, "Tighten the nuts to 1.2 Nm for now." (could not be read)'),
    ...tToWanted(),
    {
      name: 'T landed on the torque of step 12 that could not be read ("A torque to type"): a value, the list of units (on N·m, the one unit the sentence names), and after the button a small one that adds a note; the last answer is "No torque from this sentence", and a line says that the sentence stays in the step\'s words. Tab to the field, 0.5 typed; Tab to "Add a note", Enter, "max" typed (real keys)',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__fifthKit();
        const w = window.__guide.write;
        const item = s.landed(window.__values.q.quoted, 'step 12');
        if (!item) return null;
        await t.sleep(300);
        s.onTop('the torque of step 12 that could not be read, as T landed');
        const answers = s.answers(item.prefix);
        t.need(JSON.stringify(answers.map((each) => each.label)) === JSON.stringify(['Use this', 'No torque from this sentence']), 'the answers are ' + JSON.stringify(answers.map((each) => each.label)));
        t.need(answers[1]?.tells === 'The guide will show no torque from it.', 'under "No torque from this sentence" the page says "' + answers[1]?.tells + '"');
        t.need(s.headingOf(item) === 'A torque to type', 'the question is headed "' + s.headingOf(item) + '"');
        const stays = s.clean(item.ask.querySelector('.w-stays')?.innerText);
        t.need(stays === 'The sentence stays in the step\'s words. Use Edit the words to change it.', 'the card says of the sentence itself: "' + stays + '"');
        const form = s.form(item.prefix);
        if (!t.need(!!form.field && !!form.list && !!form.add && !!form.button, 'the answer has no field, list of units, button and button for a note')) return null;
        t.need(form.note === null, 'the note is shown before it is asked for');
        t.need(form.fieldLabel === 'Torque to show', 'the field is labelled "' + form.fieldLabel + '"');
        t.need(form.unit === 'Nm' && form.hint === 'Chosen because it is the only unit your text names.', 'the list of units is on "' + form.chosen + '" with the line "' + form.hint + '"');
        window.__fifth.prefix = item.prefix;
        window.__fifth.open = w.questions().length;
        return { answers: answers.map((each) => each.label), unit: form.unit };
      }, { q: Q.unread }),
      keys: jw(async () => {
        const k = await window.__writeKit();
        const s = await window.__fifthKit();
        const form = s.form(window.__fifth.prefix);
        return [...k.to(form.field.id), '0', '.', '5', ...k.tabs(form.field, form.add), 'Enter', 'm', 'a', 'x'];
      }),
      wait: 300,
    },
    {
      name: '"Add a note" put the keyboard in the field for the note, which started empty; 0.5 and "max" are typed: under "Use this" the page names the note with the torque. Tab to "Use this", Enter (real keys)',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__fifthKit();
        const form = s.form(window.__fifth.prefix);
        t.need(!!form.note && document.activeElement === form.note && form.value === '0.5' && form.noteValue === 'max', 'the keyboard is on ' + s.on() + '; the field holds "' + form.value + '" and the note "' + form.noteValue + '"');
        t.need(form.noteLabel === 'A note with it (such as max)' && form.add === null, 'the note is labelled "' + form.noteLabel + '"; the button that added it is ' + (form.add ? 'still there' : 'gone'));
        t.need(!form.off && form.tells === 'The guide will show: Tighten to 0.5 N·m (4.4 lbf·in) max.' && form.fieldHint === form.tells, '"Use this" is ' + (form.off ? 'unavailable: "' + form.why + '"' : 'available') + ' and the page says "' + form.tells + '" / "' + form.fieldHint + '"');
        t.need(form.primary, '"Use this" has no main look although its answer is whole');
        return { tells: form.tells };
      }),
      keys: jw(async () => {
        const k = await window.__writeKit();
        const s = await window.__fifthKit();
        return [...k.to(s.form(window.__fifth.prefix).button.id), 'Enter'];
      }),
      wait: 450,
      shot: 'fifth-05-a-note-with-the-torque',
    },
    {
      name: 'after Enter: step 12 holds 0.5 N·m with the note "max"; the page says so; the line is in view together with the heading of the card\'s next question, which has the keyboard. Then T, Tab, Enter in one batch with no pause: the next thing that needs you is "check this torque" of the same step, and its first answer keeps the reading',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const s = await window.__fifthKit();
        const w = window.__guide.write;
        const held = s.torquesOf(window.__values.unread.step);
        t.need(JSON.stringify(held) === JSON.stringify([{ value: 0.5, unit: 'Nm', note: 'max', row: null }]), 'step 12 holds ' + JSON.stringify(held));
        const number = s.stepNumber(window.__values.unread.step);
        const want = 'Step ' + number + ': the torque is now 0.5 N·m (4.4 lbf·in) max.';
        const said = w.said().at(-1) ?? '';
        t.need(said === want, 'after the press the page said "' + said + '", not "' + want + '"');
        const lines = s.saidLines();
        t.need(lines.length === 1 && lines[0].text === '✓ Done ' + want + ' Use Undo to change it.', 'the card shows ' + JSON.stringify(lines.map((each) => each.text)));
        // (Nothing was scrolled by this run: the page keeps the line in view with whatever got the keyboard.)
        t.need(lines[0]?.unseen === null, 'the line that says the first torque back is ' + lines[0]?.unseen + ', with the keyboard on ' + s.on());
        u.keyboard('after the first of two torque answers on one card');
        t.need(s.asked(window.__values.unread.quoted) === null && w.questions().length === window.__fifth.open - 1, 'the press settled ' + (window.__fifth.open - w.questions().length) + ' items');
        const next = s.asked(window.__values.keep.quoted);
        t.need(!!next && next.code === 'STEP_TORQUE_CHECK' && next.answers[0]?.id === 'keep' && next.answers[0].label === 'Keep 0.8 N·m (7.1 lbf·in)', 'the other question of the step is ' + JSON.stringify(next ? [next.code, next.answers.map((each) => each.label)] : null));
        window.__fifth.keepRow = next?.answers[0]?.action?.value?.row ?? null;
        // The step will hold two torques once this reading is kept: the line under the button says which part this one is for, as
        // the line said back and the player will (the button itself stays value and unit).
        const keepName = w.rows().find((row) => row.key === window.__fifth.keepRow)?.text.replace(/^\d+ x /, '').replace(/ · .*$/, '') ?? '';
        const shownKeep = s.answers('ask-1')[0];
        t.need(keepName !== '' && shownKeep?.label === 'Keep 0.8 N·m (7.1 lbf·in)' && shownKeep.tells === 'The guide will show: Tighten to 0.8 N·m (7.1 lbf·in) for the ' + keepName + '.', 'with one torque in the step already, the button that keeps the second reads "' + shownKeep?.label + '" and the line under it "' + shownKeep?.tells + '" (the reading is for "' + keepName + '")');
        window.__fifth.open = w.questions().length;
        window.__fifth.paths = w.keyPath().length;
        // Where the keyboard is as each key goes down (for the log of a batch that did not settle its item).
        window.__fifth.trace = [];
        window.addEventListener('keydown', (event) => window.__fifth.trace.push(event.key + '>' + (document.activeElement === document.body ? 'BODY' : document.activeElement?.id || document.activeElement?.tagName)), true);
        return { held, said, on: s.on() };
      }, { unread: Q.unread, keep: Q.keep }),
      key: ['t', 'Tab', 'Enter'],
      gap: 0,
      wait: 500,
    },
    {
      name: 'T, Tab, Enter with no pause kept the reading: step 12 now holds 0.5 N·m (max) and 0.8 N·m, exactly as read; the page says "Step 12 now has 2 torques: ..."; the card keeps one line per answer and the newest is in view; three presses were counted',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const s = await window.__fifthKit();
        const w = window.__guide.write;
        const trace = window.__fifth.trace.slice(-3).join(', ');
        const held = s.torquesOf(window.__values.keep.step);
        // (The reading that is kept is for the row its sentence names, "the screws": the row the question's own answer carries.)
        const on = window.__fifth.keepRow;
        const rowName = w.rows().find((row) => row.key === on)?.text.replace(/^\d+ x /, '').replace(/ · .*$/, '') ?? '';
        t.need(on !== null && rowName !== '', 'the answer that keeps the reading names no row of the step: ' + JSON.stringify(on));
        t.need(JSON.stringify(held) === JSON.stringify([{ value: 0.5, unit: 'Nm', note: 'max', row: null }, { value: 0.8, unit: 'Nm', note: null, row: on }]), 'after T, Tab, Enter step 12 holds ' + JSON.stringify(held) + ' (the keys found the keyboard on ' + trace + ')');
        const number = s.stepNumber(window.__values.keep.step);
        // (A step with two torques: the player says what the second is for, and so does the page.)
        const second = '0.8 N·m (7.1 lbf·in) for the ' + rowName;
        const want = 'Step ' + number + ' now has 2 torques: 0.5 N·m (4.4 lbf·in) max and ' + second + '.';
        const said = w.said().at(-1) ?? '';
        t.need(said === want, 'after the batch the page said "' + said + '", not "' + want + '"');
        const lines = s.saidLines();
        t.need(lines.length === 2, 'the card keeps ' + lines.length + ' lines for two answers: ' + JSON.stringify(lines.map((each) => each.text)));
        // The older line is worded in the past and no longer says "Use Undo": Undo takes back the newest answer only.
        t.need(lines[0]?.text === '✓ Done Step ' + number + ': 0.5 N·m (4.4 lbf·in) max was added.', 'the first line reads "' + lines[0]?.text + '"');
        t.need(lines[1]?.text === '✓ Done ' + want + ' Use Undo to change it.' && lines[1]?.newest, 'the second line reads "' + lines[1]?.text + '"');
        t.need(lines[1]?.unseen === null, 'the newest line is ' + lines[1]?.unseen + ', with the keyboard on ' + s.on());
        t.need(JSON.stringify(s.tightenTo()) === JSON.stringify(['0.5 N·m (4.4 lbf·in) max, the whole step', '0.8 N·m (7.1 lbf·in), ' + rowName]), 'the card\'s "Tighten to" line reads ' + JSON.stringify(s.tightenTo()));
        t.need(s.torqueQuestions().length === 0 && w.questions().length === window.__fifth.open - 1, 'the batch settled ' + (window.__fifth.open - w.questions().length) + ' items; ' + s.torqueQuestions().length + ' torque questions are open (the keys found the keyboard on ' + trace + ')');
        const paths = w.keyPath().slice(window.__fifth.paths);
        t.need(paths.length === 1 && paths[0].code === 'STEP_TORQUE_CHECK' && paths[0].keys === 3, 'the presses counted between T and the answer are ' + JSON.stringify(paths));
        u.keyboard('after T, Tab, Enter on "check this torque"');
        window.__fifth.saidBack = ['0.5 N·m (4.4 lbf·in) max', second];
        return { held, said, lines: lines.map((each) => each.text), on: s.on() };
      }, { keep: Q.keep }),
      wait: 200,
      shot: 'fifth-06-two-torques-two-lines',
    },

    // ---- what is left: the three confirmations and the text outside the steps, each by T, Tab, Enter ----
    ...Array.from({ length: 6 }, () => ({ when: STILL_OPEN, name: 'T, Tab, Enter (real keys): the next thing that needs you, and its one answer', key: ['t', 'Tab', 'Enter'], wait: 380 })),
    {
      name: 'nothing is open; the guide is ready. One unit, one wording: the preview (P, a real key) of step 12',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__fifthKit();
        const w = window.__guide.write;
        if (!t.need(w.questions().length === 0 && w.state().ready, 'after every answer the guide is not ready: ' + w.questions().map((each) => each.code + ' ' + each.message.slice(0, 50)).join(' | '))) return null;
        t.need(s.clean(document.getElementById('write-state').innerText).endsWith('Ready to save as a guide'), 'the head reads "' + s.clean(document.getElementById('write-state').innerText) + '"');
        await k.goCard(s.stepNumber(window.__values.step));
        document.getElementById('card-title').focus();
        await t.sleep(250);
        return { card: w.state().card };
      }, { step: Q.keep.step }),
      key: ['p'],
      wait: 900,
    },
    {
      name: 'the preview of step 12: the player prints each torque exactly as the page said it would ("Tighten to" and the torque with its second unit and its note). "Back to writing"',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__fifthKit();
        const w = window.__guide.write;
        if (!(await k.wait(() => w.screen() === 'preview', 'the preview', 15000))) return null;
        await k.wait(() => !!document.querySelector('.fact[data-fact="torque"] li'), 'the torque of the step in the player', 10000);
        const fact = document.querySelector('.fact[data-fact="torque"]');
        const printed = [...(fact?.querySelectorAll('li') ?? [])].map((li) => s.clean(li.innerText));
        t.need(s.clean(fact?.querySelector('dt')?.innerText) === 'Tighten to', 'the player heads the torques with "' + s.clean(fact?.querySelector('dt')?.innerText) + '"');
        t.need(JSON.stringify(printed) === JSON.stringify(window.__fifth.saidBack), 'the player prints ' + JSON.stringify(printed) + '; the page said back ' + JSON.stringify(window.__fifth.saidBack));
        await k.press('preview-back', 500);
        await k.wait(() => w.screen() === 'review', 'the review after the preview', 15000);
        await t.sleep(400);
        return { printed };
      }),
      wait: 400,
      shot: 'fifth-07-after-the-preview',
    },
    {
      name: 'back in the review. Tab to "Finish" (the button that led to the next thing), Enter (real keys)',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const s = await window.__fifthKit();
        const w = window.__guide.write;
        t.need(w.screen() === 'review' && w.state().ready, 'after the preview the review is ' + w.screen() + ', ready ' + w.state().ready);
        u.keyboard('back from the preview');
        return { on: s.on() };
      }),
      keys: jw(async () => {
        const k = await window.__writeKit();
        return [...k.to('write-needs'), 'Enter'];
      }),
      wait: 450,
    },
    {
      name: '"Finish" is open with the keyboard on "Save the finished guide". Enter (a real key)',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__fifthKit();
        const w = window.__guide.write;
        const dialog = document.querySelector('dialog[open]');
        t.need(dialog?.id === 'write-finish-dialog', '"Finish" is not open: ' + (dialog?.id ?? 'no dialog'));
        t.need(document.activeElement?.id === 'finish-save-guide', 'the keyboard is on ' + s.on() + ', not on "Save the finished guide"');
        window.__fifth.saved = w.saved().length;
        return { on: s.on() };
      }),
      key: ['Enter'],
      wait: 500,
    },
    {
      name: 'the saved guide holds exactly what was answered: step 1 its plain 0.6 Nm; step 4 the 7 in-lb that was typed; step 9 no torque; step 12 the 0.5 Nm with its note "max" and the 0.8 Nm that was kept; no other step has a torque',
      eval: jw(async () => {
        const t = await window.__setup();
        const w = window.__guide.write;
        const saved = w.saved().slice(window.__fifth.saved);
        if (!t.need(saved.length === 1 && /\.guide\./.test(saved[0].name), 'Enter on "Save the finished guide" saved ' + JSON.stringify(saved.map((each) => each.name)))) return null;
        const guide = JSON.parse(saved[0].text);
        const torques = Object.fromEntries(guide.steps.filter((step) => (step.torque ?? []).length > 0).map((step) => [step.id, step.torque.map((torque) => [torque.value, torque.unit, torque.note ?? null])]));
        const want = { [window.__values.plain]: [[0.6, 'Nm', null]], [window.__values.q.other.step]: [[7, 'in-lb', null]], [window.__values.q.keep.step]: [[0.5, 'Nm', 'max'], [0.8, 'Nm', null]] };
        // The torque that was kept is for the screws its sentence names, the one that was typed for the whole step.
        const lid = guide.steps.find((step) => step.id === window.__values.q.keep.step)?.torque ?? [];
        t.need(lid[0]?.on === undefined && typeof lid[1]?.on === 'string', 'in the saved guide the two torques of the lid are for ' + JSON.stringify(lid.map((torque) => torque.on ?? 'the whole step')));
        const same = (a, b) => JSON.stringify(Object.keys(a).sort().map((key) => [key, a[key]])) === JSON.stringify(Object.keys(b).sort().map((key) => [key, b[key]]));
        t.need(same(torques, want), 'the saved guide holds the torques ' + JSON.stringify(torques) + ', not ' + JSON.stringify(want));
        // (The sentence that could not be read stays in the step's own words; no torque was made of it.)
        t.need(!guide.steps.some((step) => (step.torque ?? []).some((torque) => torque.value === 1.2)), 'the saved guide holds a torque of 1.2, from the sentence that could not be read');
        document.querySelector('dialog[open]')?.close();
        await t.sleep(150);
        return { name: saved[0].name, torques };
      }, { q: Q, plain: PLAIN_STEP }),
    },
  ];

  // =============================================================================================
  // write-fifth-small: the line under a button on short cards; the counts; a card with nothing to mark; a step spreadsheet.
  // =============================================================================================
  /** Every torque answer of one question, at the size the window has: Tab to each button that has a line under it. */
  const linesOf = (name, q, where) => [
    want(q.quoted, where + ', ' + name),
    ...tToWanted(),
    {
      name: where + ', ' + name + ': T landed; the line that counts the answers counts as the page shows them. Tab to the button of the typed answer, with nothing typed (real keys)',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const s = await window.__fifthKit();
        const w = window.__guide.write;
        const label = window.__values.where + ', ' + window.__values.name;
        const item = s.landed(window.__values.q.quoted, label);
        if (!item) return null;
        await t.sleep(300);
        const top = s.onTop(label + ', as T landed');
        const below = s.belowLine(label + ', as T landed');
        // The one-row head says what it counts.
        const head = s.clean(document.getElementById('write-title')?.innerText);
        const open = w.questions().length;
        t.need(new RegExp('^Step \\d+ of \\d+ · ' + open + ' open in all$').test(head), label + ': the head reads "' + head + '" with ' + open + ' open in the whole draft');
        u.keyboard(label + ', T landed');
        window.__fifth = { ...(window.__fifth ?? {}), prefix: item.prefix };
        return { ...top, below, head };
      }, { q, name, where }),
      keys: jw(async () => {
        const k = await window.__writeKit();
        const s = await window.__fifthKit();
        return k.to(s.form(window.__fifth.prefix).button.id);
      }),
      wait: 350,
    },
    {
      name: where + ', ' + name + ': the keyboard is on the button of the typed answer, which has nothing to do: the reason under it is whole inside the card and on top. Shift+Tab to the field, 6 typed, Tab back to the button (real keys)',
      eval: jw(async () => {
        const s = await window.__fifthKit();
        const label = window.__values.where + ', ' + window.__values.name + ', nothing typed';
        const form = s.form(window.__fifth.prefix);
        const line = s.lineUnder(form.button, label);
        s.belowLine(label);
        return { ...line, why: form.why };
      }, { name, where }),
      keys: jw(async () => {
        const k = await window.__writeKit();
        const s = await window.__fifthKit();
        const form = s.form(window.__fifth.prefix);
        return [...k.tabs(form.button, form.field), '6', ...k.tabs(form.field, form.button)];
      }),
      wait: 350,
    },
    {
      name: where + ', ' + name + ': 6 is typed and the keyboard is on the button again: the line that says what the guide will show is whole inside the card and on top' + (q === Q.unread ? '' : '. Shift+Tab to the button that keeps the reading (real keys)'),
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__fifthKit();
        const label = window.__values.where + ', ' + window.__values.name + ', 6 typed';
        const form = s.form(window.__fifth.prefix);
        t.need(form.value === '6' && !form.off && form.tells.startsWith('The guide will show: Tighten to 6 '), label + ': the field holds "' + form.value + '" and the page says "' + form.tells + '" / "' + form.why + '"');
        const line = s.lineUnder(form.button, label);
        s.belowLine(label);
        return { ...line };
      }, { name, where }),
      ...(q === Q.unread
        ? {}
        : {
            keys: jw(async () => {
              const k = await window.__writeKit();
              const s = await window.__fifthKit();
              return k.tabs(s.form(window.__fifth.prefix).button, document.getElementById(window.__fifth.prefix + '-answer-1'));
            }),
          }),
      wait: 350,
      shot: 'fifth-small-' + where.replace(/[^0-9x]+/g, '') + '-' + name.replace(/[^a-z0-9]+/gi, '-').toLowerCase(),
    },
    ...(q === Q.unread
      ? []
      : [
          {
            name: where + ', ' + name + ': the keyboard is on the button that keeps the reading: the line under it, which says what the guide will show, is whole inside the card and on top',
            eval: jw(async () => {
              const t = await window.__setup();
              const s = await window.__fifthKit();
              const label = window.__values.where + ', ' + window.__values.name + ', the button that keeps the reading';
              const button = document.getElementById(window.__fifth.prefix + '-answer-1');
              t.need(s.clean(button?.innerText).startsWith('Keep '), label + ': the first answer reads "' + s.clean(button?.innerText) + '"');
              const line = s.lineUnder(button, label);
              return { ...line };
            }, { name, where }),
            wait: 200,
          },
        ]),
  ];
  const allLines = (where) => [
    ...linesOf('step 4 (read, and needs a look)', Q.other, where),
    ...linesOf('step 9 (read, and needs a look)', Q.remove, where),
    ...linesOf('step 12 (could not be read)', Q.unread, where),
    ...linesOf('step 12 (read, and needs a look)', Q.keep, where),
    {
      name: where + ': the line under the button was looked at on every torque answer of the run (four questions; eleven landings of the keyboard on a button)',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__fifthKit();
        const mine = s.landings.filter((each) => each.label.startsWith(window.__values.where));
        // (Three for each torque that was read and needs a look: the typed answer with nothing typed and with 6 typed, and the button that keeps the reading. Two for the one that could not be read.)
        t.need(mine.length === 11, window.__values.where + ': ' + mine.length + ' landings were looked at, not 11: ' + JSON.stringify(mine.map((each) => each.label)));
        const bad = mine.filter((each) => !each.whole || each.covered !== null);
        t.need(s.torqueQuestions().length === 4, window.__values.where + ': ' + s.torqueQuestions().length + ' torque questions are open, not the 4 of this text');
        return { landings: mine.length, notWhole: bad.length, cards: [...new Set(mine.map((each) => each.card))] };
      }, { where }),
    },
  ];

  // A step spreadsheet: a torque column with a dash and "n/a", and a column that reads as torques and is not used.
  const SHEET = ['Step,Instruction,Part name,Quantity,Torque,Driver setting', '1,Fit the lid,Lid,1,-,0.6 Nm', '2,Fit the fan wall,Fan wall,1,n/a,5.3 in-lb', '3,Fit the air cover,Air cover,1,0.6 Nm,', ''].join('\n');

  const small = [
    ...fresh('?q=low#/g/GUIDE/write', 'a phone on its side and a small phone: a fresh visit, straight into "Write the steps"'),
    ready,
    paste,
    toReview(true),
    size(812, 375),
    ...allLines('812 x 375'),
    size(320, 568),
    ...allLines('320 x 568'),
    size(960, 540),

    // ---- a card with nothing to mark ----
    ...fresh('?q=low#/g/GUIDE/write', 'a card with nothing to mark: a fresh visit, straight into "Write the steps"'),
    ready,
    paste,
    toReview(false),
    {
      name: 'a card with nothing to mark: the row of step 9 has no part yet (it is asked about one), and the step has a question of its own',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__fifthKit();
        const w = window.__guide.write;
        const draft = w.draft();
        const step = draft.steps.find((each) => each.id === window.__values.step);
        const rows = w.rows().filter((row) => step?.rows.includes(row.key));
        if (!t.need(!!step && rows.length > 0 && rows.every((row) => row.parts === 0), 'the rows of step 9 already have parts: ' + JSON.stringify(rows.map((row) => [row.text, row.parts])))) return null;
        const asked = w.answers().find((each) => each.row !== undefined && step.rows.includes(each.row) && w.marksOf(each.row).asked);
        if (!t.need(!!asked, 'no row of step 9 is asked about a part of the model')) return null;
        sessionStorage.setItem('fifth:want', s.clean(asked.message));
        await k.goCard(0);
        document.getElementById('card-title').focus();
        await t.sleep(250);
        return { row: asked.row, message: asked.message };
      }, { step: Q.remove.step }),
    },
    ...tToWanted(30),
    {
      name: 'T landed on the row of step 9: the part it is asked about is marked, and the camera went to it. T again (a real key): the question of the step itself',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__fifthKit();
        const g = window.__guide;
        const item = s.item();
        if (!t.need(!!item && item.block.classList.contains('w-rowblock') && s.clean(item.sentence?.innerText).includes(sessionStorage.getItem('fifth:want')), 'T did not reach the row of step 9: the keyboard is on ' + s.on())) return null;
        await s.rest();
        const marked = s.clean(document.getElementById('write-marked')?.innerText);
        t.need(/the part this row is asked about/.test(marked), 'with the keyboard on the row the page says "' + marked + '"');
        window.__fifth = { ...(window.__fifth ?? {}), close: g.viewpoint() };
        return { marked, view: s.viewWords(g.viewpoint()) };
      }),
      key: ['t'],
      wait: 500,
    },
    {
      name: 'the keyboard is on the question of step 9 itself, and nothing is marked: the picture shows the whole machine again (where "Fit all" would put it), not the close-up of the part the row was asked about',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const s = await window.__fifthKit();
        const g = window.__guide;
        // (By the words of the other sentence alone, so that this step can be put to a build whose questions are worded otherwise.)
        const item = s.landed('No more', 'T after the row of step 9');
        if (!item) return null;
        t.need(item.block.classList.contains('w-own'), 'the keyboard is on ' + s.on() + ', not on a question of the card itself');
        await s.rest();
        const marked = s.clean(document.getElementById('write-marked')?.innerText);
        t.need(/Nothing is marked in the picture\./.test(marked), 'with the keyboard on the step\'s own question the page says "' + marked + '"');
        const now = g.viewpoint();
        // Where the whole machine is framed from this side: asked of the page itself.
        g.walk.frame();
        await s.rest();
        const whole = g.viewpoint();
        t.need(s.sameView(now, whole), 'with nothing marked the picture is seen from ' + s.viewWords(now) + '; the whole machine is ' + s.viewWords(whole) + ' (the close-up of the row was ' + s.viewWords(window.__fifth.close) + ')');
        t.need(now.distance > window.__fifth.close.distance * 1.15, 'the camera stands as close as it did for the row: ' + s.viewWords(now) + ' against ' + s.viewWords(window.__fifth.close));
        await t.idle('a card with nothing to mark, the whole machine in view');
        u.keyboard('a card with nothing to mark');
        return { now: s.viewWords(now), whole: s.viewWords(whole), close: s.viewWords(window.__fifth.close), marked };
      }, { quoted: Q.remove.quoted }),
      wait: 200,
      shot: 'fifth-08-nothing-to-mark-whole-machine',
    },

    // ---- a step spreadsheet: a column that reads as torques and is not used; cells that give no torque ----
    ...fresh('?q=low#/g/GUIDE/write', 'a step spreadsheet with a dash for "no torque" and a column that reads as torques: a fresh visit'),
    ready,
    {
      name: 'the spreadsheet is opened. "What we found": the column that reads as torques and was not read as torque is a plain line with its heading and a cell quoted, and stands with the columns to check, with the keyboard on its list; the rows that give no torque are counted once; nothing is asked about a dash',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const s = await window.__fifthKit();
        const w = window.__guide.write;
        await k.wait(() => w.screen() === 'start', 'the start screen');
        const bytes = new TextEncoder().encode(window.__values.text);
        let binary = '';
        for (const byte of bytes) binary += String.fromCharCode(byte);
        await w.open('steps.csv', btoa(binary));
        await k.wait(() => w.screen() === 'found', '"What we found"', 20000);
        await t.sleep(400);
        const block = document.getElementById('found-torque');
        if (!t.need(!!block, '"What we found" has no block about torque')) return null;
        const lines = [...block.querySelectorAll('#found-torque-lines li')].map((li) => ({ code: li.dataset.code, text: s.clean(li.innerText) }));
        // The column's own line stands with its list, among the columns to check: its heading and one of its cells quoted.
        const column = [...document.querySelectorAll('#found-tocheck .w-column p[data-code="COLUMN_LIKE_TORQUE_SHOWN"]')].map((p) => s.clean(p.innerText));
        t.need(column.length === 1 && column[0] === 'Column F, headed "Driver setting", was not read as the torque, but its cells read as torques, such as "0.6 Nm". Nothing was read from it. If it holds the torques, choose Torque for it. Please check', 'the column is listed as ' + JSON.stringify(column));
        const twice = [...document.querySelectorAll('#write-card li')].map((li) => s.clean(li.innerText)).filter((text) => /Column F/.test(text));
        t.need(twice.length === 0, 'the column is said a second time: ' + JSON.stringify(twice));
        const dashes = lines.filter((each) => each.code === 'NO_TORQUE_ROWS');
        t.need(dashes.length === 1 && dashes[0].text === '2 rows give no torque (a dash or n/a).', 'the rows that give no torque are listed as ' + JSON.stringify(dashes.map((each) => each.text)));
        t.need(!document.getElementById('found-torque-count'), 'the block counts torque questions although the file asks none: "' + s.clean(document.getElementById('found-torque-count')?.innerText) + '"');
        // A block that holds only this plain fact is not drawn like the columns to check: the same edge on every side, no heavier one at the left.
        const edge = getComputedStyle(block);
        const toCheck = getComputedStyle(document.getElementById('found-tocheck'));
        t.need(block.dataset.plain === 'true' && !block.classList.contains('w-tocheck') && edge.borderLeftWidth === edge.borderTopWidth && parseFloat(toCheck.borderLeftWidth) > parseFloat(edge.borderLeftWidth), 'the block that holds only "rows give no torque" is drawn as something to check: left edge ' + edge.borderLeftWidth + ', top edge ' + edge.borderTopWidth + ' (the columns to check: ' + toCheck.borderLeftWidth + ')');
        const again = [...document.querySelectorAll('#found-notes li')].map((li) => s.clean(li.innerText)).filter((text) => /torque/i.test(text));
        t.need(again.length === 0, 'the list at the end says it again: ' + JSON.stringify(again));
        // The column stands with the ones to check; its list has the keyboard, and "Torque" is one of its choices.
        const list = document.getElementById('found-col-F');
        t.need(!!list && !!list.closest('#found-tocheck'), 'the column "Driver setting" does not stand with the columns to check');
        t.need(document.activeElement === list, 'on arrival the keyboard is on ' + s.on() + ', not on the list of the column "Driver setting"');
        t.need(!!list && [...list.options].some((option) => s.clean(option.textContent) === 'Torque') && s.clean(list.selectedOptions[0]?.textContent) === 'Not used', 'the list of the column reads ' + JSON.stringify([...(list?.options ?? [])].map((option) => option.textContent)) + ', on "' + s.clean(list?.selectedOptions[0]?.textContent) + '"');
        t.need(s.clean(list?.closest('.w-column')?.innerText).includes('Please check'), 'the column is not marked "Please check"');
        const columnLine = document.querySelector('#found-tocheck .w-column p[data-code="COLUMN_LIKE_TORQUE_SHOWN"]');
        t.need(u.unseen(document.getElementById('found-title')) === null && u.unseen(columnLine) === null, 'on arrival the heading is ' + u.unseen(document.getElementById('found-title')) + ' and the line about the column ' + u.unseen(columnLine));
        t.need(u.unseen(block.querySelector('li[data-code="NO_TORQUE_ROWS"]')) === null, 'on arrival the line about the rows that give no torque is ' + u.unseen(block.querySelector('li[data-code="NO_TORQUE_ROWS"]')));
        u.keyboard('"What we found", a step spreadsheet');
        u.faults('"What we found", a step spreadsheet with a column to check');
        return { lines };
      }, { text: SHEET }),
      wait: 200,
      shot: 'fifth-09-found-column-and-dashes',
    },
    {
      name: '"Continue": the steps with a dash or "n/a" have no torque and no question; nothing came from the column that was not used; "To do" has the column as a line that needs the author and the rows with no torque as a plain fact under "Good to know", not under "Worth checking". Enter on that line (real keys)',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__fifthKit();
        const w = window.__guide.write;
        await s.toReview();
        const torques = w.draft().steps.map((step) => step.torque.map((torque) => torque.value + ' ' + torque.unit));
        t.need(JSON.stringify(torques) === JSON.stringify([[], [], ['0.6 Nm']]), 'the steps hold the torques ' + JSON.stringify(torques) + ': a dash and "n/a" give none, and nothing is read from the column that is not used');
        t.need(s.torqueQuestions().length === 0, 'a torque is asked about: ' + JSON.stringify(s.torqueQuestions().map((each) => each.message)));
        const column = w.answers().filter((each) => each.code === 'NOTE_CHECK' && each.message.startsWith('Column F is not used, and every filled cell in it reads as a torque.'));
        t.need(column.length === 1, 'the column that reads as torques is asked about ' + column.length + ' times: ' + JSON.stringify(w.answers().filter((each) => each.code === 'NOTE_CHECK').map((each) => each.message)));
        const worth = w.worth().filter((each) => each.code === 'NO_TORQUE_ROWS');
        t.need(worth.length === 1 && worth[0].message === '2 rows give no torque (a dash or n/a).', 'worth checking: ' + JSON.stringify(worth));
        await k.press('write-todo', 350);
        const rows = [...document.querySelectorAll('dialog[open] #write-todo-list button.pick-row')].map((row) => s.clean(row.querySelector('.pick-title')?.innerText));
        t.need(rows.filter((row) => row === column[0]?.message).length === 1, '"To do" does not list the column: ' + JSON.stringify(rows.filter((row) => /torque/i.test(row))));
        t.need(rows.filter((row) => row === '2 rows give no torque (a dash or n/a).').length === 1, '"To do" does not list the rows that give no torque: ' + JSON.stringify(rows.filter((row) => /torque/i.test(row))));
        // Filed as a plain fact: the heading over it is "Good to know (1)", and "Worth checking" does not count it.
        const list = document.querySelector('dialog[open] #write-todo-list');
        const fact = [...list.querySelectorAll('button.pick-row')].find((row) => s.clean(row.querySelector('.pick-title')?.innerText) === '2 rows give no torque (a dash or n/a).');
        let heading = '';
        for (const li of list.children) {
          if (li.classList.contains('pick-heading')) heading = s.clean(li.innerText);
          if (fact && li.contains(fact)) break;
        }
        t.need(heading === 'Good to know (1)', 'the line about the rows that give no torque stands under the heading "' + heading + '"');
        const worthHead = [...list.querySelectorAll('.pick-heading')].map((li) => s.clean(li.innerText)).find((text) => text.startsWith('Worth checking'));
        t.need(worthHead === undefined || worthHead.startsWith('Worth checking (' + (w.worth().length - 1) + ')'), 'the heading "' + worthHead + '" counts the plain fact (' + w.worth().length + ' lines with it)');
        window.__fifth = { ...(window.__fifth ?? {}), factAt: Number(fact?.dataset.row ?? -1) };
        return { torques, todo: rows.filter((row) => /torque/i.test(row)), heading };
      }),
      keys: jw(async () => {
        const stop = document.querySelector('dialog[open] #write-todo-list [tabindex="0"]');
        stop?.focus();
        const from = Number(stop?.dataset.row ?? 0);
        const to = window.__fifth.factAt;
        return [...Array(Math.abs(to - from)).fill(to > from ? 'ArrowDown' : 'ArrowUp'), 'Enter'];
      }),
      wait: 500,
    },
    {
      name: 'Enter on "2 rows give no torque (a dash or n/a)." in "To do": the last card, with the keyboard on the block "Good to know" and the line itself in view',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const s = await window.__fifthKit();
        const w = window.__guide.write;
        t.need(!document.querySelector('dialog[open]'), '"To do" is still open');
        t.need(w.state().card === w.state().cards - 1, 'the card is ' + w.state().card + ', not the last (' + (w.state().cards - 1) + ')');
        const block = document.getElementById('guide-facts');
        if (!t.need(!!block, 'the last card has no block "Good to know"')) return null;
        t.need(document.activeElement === block, 'the keyboard is on ' + s.on() + ', not on the block "Good to know"');
        const line = block.querySelector('li[data-code="NO_TORQUE_ROWS"]');
        t.need(s.clean(line?.innerText) === '2 rows give no torque (a dash or n/a).', 'the block reads "' + s.clean(block.innerText) + '"');
        t.need(!!line && u.unseen(line) === null, 'the line the author asked for is ' + (line ? u.unseen(line) : 'not on the card'));
        t.need(s.clean(block.querySelector('h3')?.innerText) === 'Good to know', 'the block is headed "' + s.clean(block.querySelector('h3')?.innerText) + '"');
        u.keyboard('after "To do" went to a plain fact');
        return { on: s.on(), line: s.clean(line?.innerText) };
      }),
      wait: 200,
      shot: 'fifth-10-good-to-know',
    },
  ];

  // =============================================================================================
  // The stills of this round the design is judged by. They are taken in the run "write-stills-torque"
  // (tools/shots/write-steps.mjs puts them there, behind the torque stills of the fourth round), at
  // the best quality, each state as an author meets it: reached by real T presses, every value typed
  // and every button reached by real keys, nothing scrolled by the harness. What each still must show
  // is checked in the step after it.
  //   960 x 540    "What we found" for the pasted procedure (one torque that could not be read, three
  //                that need a look, a torque outside the steps, one plain torque);
  //                "check this torque" straight after T lands, and after the press that keeps the reading;
  //                a torque that could not be read: as T lands, with a number typed (the unit chosen
  //                from the one unit its sentence names), with the keyboard on "Use this" (the line
  //                under it in the guide's words, with the second unit), with a note typed, and on
  //                "Use this" again; the same card after both of its torque questions are answered;
  //                a card with nothing to mark; "What we found" for a step spreadsheet with dash
  //                cells and a column that reads as torques.
  //   320 x 568 and 812 x 375, a visit each
  //                the head and "check this torque" as T lands; the keyboard on the button that keeps
  //                the reading; a torque that could not be read with a number typed and the keyboard on
  //                "Use this"; the same with a note typed. Each time the line under the button is whole
  //                inside the card.
  // =============================================================================================
  const stepWithShot = (list, shot, label) => {
    const at = list.findIndex((step) => step.shot === shot);
    if (at < 0) throw new Error('write-stills-torque: the step that takes "' + shot + '" (' + label + ') is no longer in its run');
    return at;
  };
  const renamed = (step, shot) => ({ ...step, shot });
  /** Straight after T landed on the question that quotes `q.quoted`: nothing is pressed or scrolled here. */
  const stillLanded = (q, label, shot) => ({
    name: 'design still: ' + label + ', straight after T landed (nothing touched)',
    eval: jw(async () => {
      const t = await window.__setup();
      const u = await window.__walkUi();
      const s = await window.__fifthKit();
      const w = window.__guide.write;
      const at = window.__values.label + ' (' + innerWidth + ' x ' + innerHeight + ')';
      const item = s.landed(window.__values.q.quoted, at);
      if (!item) return null;
      await t.sleep(300);
      await s.rest();
      const top = s.onTop(at + ', as T landed');
      u.keyboard(at + ', T landed');
      window.__fifth = { ...(window.__fifth ?? {}), prefix: item.prefix, open: w.questions().length };
      const answers = s.answers(item.prefix);
      const form = s.form(item.prefix);
      return { sentence: s.clean(item.sentence.innerText), ...top, below: s.clean(item.ask.querySelector('.w-below')?.innerText), answers: answers.map((each) => each.label), keepTells: answers[0]?.tells ?? '', unit: form.chosen, unitHint: form.hint, note: form.noteValue, head: s.clean(document.getElementById('write-title')?.innerText), keyboardOn: s.on() };
    }, { q, label }),
    wait: 300,
    shot,
  });
  /** Real keys from where the keyboard is, worked out in the page; then the still. `eval` looks at the page as it is BEFORE those keys. */
  const stillKeys = (name, check, keys, shot, values) => ({ name: 'design still: ' + name, eval: jw(check, values), keys: jw(keys, values), wait: 450, ...(shot ? { shot } : {}) });
  /** The keyboard is on a button of the torque answer: the line under it is whole inside the card and on top, and says `tells`. */
  const onButton = async () => {
    const t = await window.__setup();
    const s = await window.__fifthKit();
    const v = window.__values;
    const at = v.label + ' (' + innerWidth + ' x ' + innerHeight + ')';
    const form = s.form(window.__fifth.prefix);
    const button = v.keep ? document.getElementById(window.__fifth.prefix + '-answer-1') : form.button;
    const line = s.lineUnder(button, at);
    if (v.tells) t.need(line?.line === v.tells, at + ': under "' + s.clean(button?.innerText) + '" the page says "' + line?.line + '", not "' + v.tells + '"');
    if (v.value !== undefined) t.need(form.value === v.value && form.noteValue === (v.note ?? ''), at + ': the field holds "' + form.value + '" and the note "' + form.noteValue + '"');
    if (v.unit) t.need(form.unit === v.unit && form.hint === 'Chosen because it is the only unit your text names.', at + ': the list of units is on "' + form.chosen + '" with the line "' + form.hint + '"');
    return { ...line, field: form.value, unit: form.chosen, unitHint: form.hint, note: form.noteValue, head: s.clean(document.getElementById('write-title')?.innerText) };
  };
  const TELLS = { number: 'The guide will show: Tighten to 0.5 N·m (4.4 lbf·in).', note: 'The guide will show: Tighten to 0.5 N·m (4.4 lbf·in) max.', keep: 'The guide will show: Tighten to 8 lbf·in (0.9 N·m).' };
  const nothing = async () => {
    const s = await window.__fifthKit();
    return { keyboardOn: s.on() };
  };
  const toField = async () => {
    const k = await window.__writeKit();
    const s = await window.__fifthKit();
    return [...k.to(s.form(window.__fifth.prefix).field.id), '0', '.', '5'];
  };
  const fieldToButton = async () => {
    const k = await window.__writeKit();
    const s = await window.__fifthKit();
    const form = s.form(window.__fifth.prefix);
    return k.tabs(form.field, form.button);
  };
  const buttonToNote = async () => {
    const k = await window.__writeKit();
    const s = await window.__fifthKit();
    const form = s.form(window.__fifth.prefix);
    return [...k.tabs(form.button, form.add), 'Enter', 'm', 'a', 'x'];
  };
  const noteToButton = async () => {
    const k = await window.__writeKit();
    const s = await window.__fifthKit();
    const form = s.form(window.__fifth.prefix);
    return k.tabs(form.note, form.button);
  };
  const foundPasted = main[stepWithShot(main, 'fifth-01-found-torque', '"What we found" for the pasted procedure')];
  const nothingFrom = small.findIndex((step) => typeof step.name === 'string' && step.name.startsWith('a card with nothing to mark: the row of step 9'));
  const nothingTo = stepWithShot(small, 'fifth-08-nothing-to-mark-whole-machine', 'a card with nothing to mark');
  if (nothingFrom < 0 || nothingFrom > nothingTo) throw new Error('write-stills-torque: the steps of the card with nothing to mark are no longer in "write-fifth-small"');
  const nothingToMark = small.slice(nothingFrom, nothingTo + 1).map((step) => (step.shot ? renamed(step, 'design-44-card-with-nothing-to-mark-whole-machine') : step));
  const sheetFound = small[stepWithShot(small, 'fifth-09-found-column-and-dashes', '"What we found" for the step spreadsheet')];

  /** The stills of one small window, in a visit of its own (nothing is answered there). */
  const smallStills = (width, height, tag) => [
    ...fresh('?q=high#/g/GUIDE/write', 'design stills at ' + width + ' x ' + height + ': a fresh visit, straight into "Write the steps"'),
    ready,
    paste,
    toReview(true),
    size(width, height),
    want(Q.other.quoted, 'design stills at ' + width + ' x ' + height + ', "check this torque" of step 4'),
    ...tToWanted(),
    stillLanded(Q.other, '"check this torque" of step 4', `design-${tag}-35-head-and-check-this-torque-after-t-lands`),
    stillKeys('Tab to the button that keeps the reading (a real key)', async () => {
      const s = await window.__fifthKit();
      return { keyboardOn: s.on() };
    }, async () => {
      const k = await window.__writeKit();
      return k.to(window.__fifth.prefix + '-answer-1');
    }, `design-${tag}-36-check-this-torque-keyboard-on-keep`),
    { name: 'design still at ' + width + ' x ' + height + ': the keyboard is on "Keep 8 lbf·in (0.9 N·m)", and the line under it is whole inside the card', eval: jw(onButton, { label: '"check this torque" of step 4, the button that keeps the reading', keep: true, tells: TELLS.keep }) },
    want(Q.unread.quoted, 'design stills at ' + width + ' x ' + height + ', the torque of step 12 that could not be read'),
    ...tToWanted(),
    stillKeys('the torque of step 12 that could not be read: Tab to the field, 0.5 typed, Tab to "Use this" (real keys)', async () => {
      const t = await window.__setup();
      const s = await window.__fifthKit();
      const item = s.landed(window.__values.q.quoted, 'step 12 (' + innerWidth + ' x ' + innerHeight + ')');
      if (!item) return null;
      await t.sleep(300);
      window.__fifth = { ...(window.__fifth ?? {}), prefix: item.prefix };
      return { sentence: s.clean(item.sentence.innerText) };
    }, async () => {
      const k = await window.__writeKit();
      const s = await window.__fifthKit();
      const form = s.form(window.__fifth.prefix);
      return [...k.to(form.field.id), '0', '.', '5', ...k.tabs(form.field, form.button)];
    }, `design-${tag}-40-could-not-be-read-number-typed-keyboard-on-use-this`, { q: Q.unread }),
    stillKeys('0.5 is typed, the unit is the one the sentence names, and the line under "Use this" is whole inside the card. Tab to "Add a note", Enter, "max" typed, Tab to "Use this" (real keys)', onButton, async () => {
      const k = await window.__writeKit();
      const s = await window.__fifthKit();
      const form = s.form(window.__fifth.prefix);
      // ("Add a note" stands after "Use this"; Enter on it puts the keyboard in the note, and "Use this" is the next Tab stop from there.)
      return [...k.tabs(form.button, form.add), 'Enter', 'm', 'a', 'x', 'Tab'];
    }, `design-${tag}-42-could-not-be-read-note-typed-keyboard-on-use-this`, { label: 'step 12, 0.5 typed', tells: TELLS.number, value: '0.5', unit: 'Nm' }),
    { name: 'design still at ' + width + ' x ' + height + ': "max" is typed and the keyboard is on "Use this": the line under it names the note and is whole inside the card', eval: jw(onButton, { label: 'step 12, 0.5 and "max" typed', tells: TELLS.note, value: '0.5', note: 'max', unit: 'Nm' }) },
    size(960, 540),
  ];

  const designStills = [
    // ---- 960 x 540: "What we found", the two sorts of question, a card with both answered ----
    ...fresh('?q=high#/g/GUIDE/write', 'design stills of the fifth round: a fresh visit, straight into "Write the steps"'),
    ready,
    paste,
    renamed(foundPasted, 'design-35-found-pasted-procedure-torques'),
    toReview(true),
    want(Q.other.quoted, 'design stills, "check this torque" of step 4'),
    ...tToWanted(),
    stillLanded(Q.other, '"check this torque" of step 4', 'design-36-check-this-torque-after-t-lands'),
    stillKeys('Tab to "Keep 8 lbf·in (0.9 N·m)", Enter (real keys): the still shows the card after the press', nothing, async () => {
      const k = await window.__writeKit();
      return [...k.to(window.__fifth.prefix + '-answer-1'), 'Enter'];
    }, 'design-37-check-this-torque-after-the-press'),
    {
      name: 'design still: after the press step 4 holds the 8 in-lb that was read; the page says it back as the guide will print it, in a line on the card that is in view with nothing scrolled',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const s = await window.__fifthKit();
        const w = window.__guide.write;
        const held = s.torquesOf(window.__values.q.step);
        t.need(held.length === 1 && held[0].value === 8 && held[0].unit === 'in-lb' && held[0].note === null, 'after "Keep 8 lbf·in (0.9 N·m)" step 4 holds ' + JSON.stringify(held));
        const want = 'Step ' + s.stepNumber(window.__values.q.step) + ': the torque is now 8 lbf·in (0.9 N·m).';
        const said = w.said().at(-1) ?? '';
        t.need(said === want, 'after the press the page said "' + said + '", not "' + want + '"');
        const lines = s.saidLines();
        t.need(lines.length === 1 && lines[0].text === '✓ Done ' + want + ' Use Undo to change it.' && lines[0].unseen === null, 'the card shows ' + JSON.stringify(lines.map((each) => [each.text, each.unseen])));
        t.need(s.asked(window.__values.q.quoted) === null && w.questions().length === window.__fifth.open - 1, 'the press settled ' + (window.__fifth.open - w.questions().length) + ' items');
        u.keyboard('after the press that keeps a reading');
        return { held, said, tightenTo: s.tightenTo(), keyboardOn: s.on() };
      }, { q: Q.other }),
    },
    want(Q.unread.quoted, 'design stills, the torque of step 12 that could not be read'),
    ...tToWanted(),
    stillLanded(Q.unread, 'the torque of step 12 that could not be read', 'design-38-could-not-be-read-after-t-lands'),
    stillKeys('Tab to the field, 0.5 typed (real keys): the keyboard is in the field', nothing, toField, 'design-39-could-not-be-read-number-typed'),
    stillKeys('0.5 is typed; the list of units is on N·m, the one unit the sentence names. Tab to "Use this" (real keys)', async () => {
      const t = await window.__setup();
      const s = await window.__fifthKit();
      const form = s.form(window.__fifth.prefix);
      t.need(document.activeElement === form.field && form.value === '0.5', 'the keyboard is on ' + s.on() + '; the field holds "' + form.value + '"');
      t.need(form.note === null, 'the note is shown before it is asked for');
      t.need(form.unit === 'Nm' && form.hint === 'Chosen because it is the only unit your text names.', 'the list of units is on "' + form.chosen + '" with the line "' + form.hint + '"');
      t.need(!form.off && form.tells === window.__values.tells, '"Use this" is ' + (form.off ? 'unavailable: "' + form.why + '"' : 'available') + ' and the page says "' + form.tells + '"');
      return { tells: form.tells, unit: form.chosen, hint: form.hint };
    }, fieldToButton, 'design-40-could-not-be-read-number-typed-keyboard-on-use-this', { tells: TELLS.number }),
    stillKeys('the keyboard is on "Use this": the line under it, in the guide\'s words with the second unit, is whole inside the card. Tab to "Add a note", Enter, "max" typed (real keys)', onButton, buttonToNote, 'design-41-could-not-be-read-note-typed', { label: 'step 12, 0.5 typed', tells: TELLS.number, value: '0.5', unit: 'Nm' }),
    stillKeys('"max" is typed in the note. Tab to "Use this" (real keys)', async () => {
      const t = await window.__setup();
      const s = await window.__fifthKit();
      const form = s.form(window.__fifth.prefix);
      t.need(document.activeElement === form.note && form.noteValue === 'max' && form.tells === window.__values.tells, 'the keyboard is on ' + s.on() + '; the note holds "' + form.noteValue + '" and the page says "' + form.tells + '"');
      return { tells: form.tells };
    }, noteToButton, 'design-42-could-not-be-read-note-typed-keyboard-on-use-this', { tells: TELLS.note }),
    {
      name: 'design still: the keyboard is on "Use this" with 0.5 and "max" typed: the line under it names the note and is whole inside the card. Enter (a real key)',
      eval: jw(onButton, { label: 'step 12, 0.5 and "max" typed', tells: TELLS.note, value: '0.5', note: 'max', unit: 'Nm' }),
      key: ['Enter'],
      wait: 450,
    },
    {
      name: 'design still: step 12 holds 0.5 N·m with its note; the keyboard is on the heading of the card\'s other torque question. T, Tab, Enter with no pause (real keys) keep its reading: the still shows the card with both answered',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__fifthKit();
        const held = s.torquesOf(window.__values.unread.step);
        t.need(JSON.stringify(held) === JSON.stringify([{ value: 0.5, unit: 'Nm', note: 'max', row: null }]), 'step 12 holds ' + JSON.stringify(held));
        const next = s.asked(window.__values.keep.quoted);
        t.need(!!next && next.code === 'STEP_TORQUE_CHECK' && next.answers[0]?.id === 'keep', 'the other torque question of the step is ' + JSON.stringify(next ? [next.code, next.answers.map((each) => each.label)] : null));
        return { held, keyboardOn: s.on() };
      }, { unread: Q.unread, keep: Q.keep }),
      key: ['t', 'Tab', 'Enter'],
      gap: 0,
      wait: 600,
      shot: 'design-43-two-torque-questions-both-answered',
    },
    {
      name: 'design still: both torque questions of step 12 are answered: the card keeps one line for each, the newest in view with nothing scrolled, and no torque question is left on it',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const s = await window.__fifthKit();
        const held = s.torquesOf(window.__values.keep.step);
        t.need(held.length === 2 && held[0].value === 0.5 && held[0].note === 'max' && held[1].value === 0.8 && held[1].unit === 'Nm', 'step 12 holds ' + JSON.stringify(held));
        const lines = s.saidLines();
        t.need(lines.length === 2 && lines[1].newest && lines[1].unseen === null, 'the card keeps ' + JSON.stringify(lines.map((each) => [each.text, each.newest, each.unseen])));
        t.need(/^✓ Done Step \d+ now has 2 torques: 0\.5 N·m \(4\.4 lbf·in\) max and 0\.8 N·m \(7\.1 lbf·in\) for the /.test(lines[1]?.text ?? ''), 'the newest line reads "' + lines[1]?.text + '"');
        t.need(s.asked(window.__values.keep.quoted) === null && s.asked(window.__values.unread.quoted) === null, 'a torque question of step 12 is still open');
        u.keyboard('a card with two torque questions, both answered');
        return { held, lines: lines.map((each) => each.text), tightenTo: s.tightenTo(), keyboardOn: s.on() };
      }, { unread: Q.unread, keep: Q.keep }),
    },

    // ---- a card with nothing to mark ----
    ...fresh('?q=high#/g/GUIDE/write', 'design stills, a card with nothing to mark: a fresh visit'),
    ready,
    paste,
    toReview(false),
    ...nothingToMark,

    // ---- "What we found" for a step spreadsheet with dash cells and a column that reads as torques ----
    ...fresh('?q=high#/g/GUIDE/write', 'design stills, a step spreadsheet with a dash for "no torque" and a column that reads as torques: a fresh visit'),
    ready,
    renamed(sheetFound, 'design-45-found-step-sheet-dashes-and-a-column'),

    // ---- a small phone, and a phone on its side ----
    ...smallStills(320, 568, 'small-phone'),
    ...smallStills(812, 375, 'phone-on-its-side'),
  ];

  return { 'write-fifth': [...main, { name: 'verdict', eval: js(verdict) }], 'write-fifth-small': [...small, { name: 'verdict', eval: js(verdict) }], designStills };
}
