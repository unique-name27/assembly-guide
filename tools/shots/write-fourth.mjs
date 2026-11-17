// Step lists for what the fourth check of "Write the steps" still found (they use the helpers of
// tools/shots/write-steps.mjs, which hands them over: see writeRuns there).
//
//   write-fourth, write-fourth-picture
//                  960 x 540 unless a step says otherwise, low tier. One promise after the other:
//                  - the answer to a torque question never comes with a unit the tool had no ground
//                    for. A procedure is pasted whose torques are "5-7 in-lb" (a range in one known
//                    unit) and "0.6 Nm (9 in-lb)" (two units that do not agree). For the first the
//                    list of units starts on in-lb, for the second on "Choose the unit" and "Use
//                    this" has nothing to do ("Not now: Choose the unit first.", said once) until one is
//                    chosen; under the button the page says what will be written before the press,
//                    and says it back after it (aloud, and in a line where the question stood); the list reads N·m,
//                    cN·m, in-lb, ft-lb, kgf·cm; the guide saved by the page's own button holds
//                    6 in-lb. All of it by real keys: T, Tab, the digits, Arrow Down, Enter;
//                  - "Edit the words": a torque that is added starts on "Choose the unit", and "Done
//                    editing" has nothing to do until the unit is chosen;
//                  - T lands on a torque question that is taller than the card (960 x 540 and
//                    320 x 568): what is on top at the question's sentence and at every answer in
//                    view is that very thing, never the heading that rests above them or its foot;
//                  - the line outside the card that says where the keyboard is has role status, and
//                    is in the page (not taken out of it) while it is empty.
//
// Nothing expected is a count typed in by hand: the numbers come from the draft and the page; the
// sentences are typed here from the rules that word them.
//
//                  - arriving on a card: the first step after "Continue" is seen from the same side and
//                    distance as when the same card is reached by "Back" and "Next", and the same in
//                    two visits of one build; no card of the three examples of the start screen
//                    arrives with more than half its picture filled by solid parts that stand in
//                    front of what is marked;
//                  - "Show in the picture" does not stand back from a picture in which every piece is
//                    in plain sight and no two marks cross; a ring shrinks before it becomes a pin;
//                    pressed where the camera already stands it draws one frame;
//                  - two pieces are shown from a side from which both of their middles are in sight
//                    and their marks stand apart, where a side shows that; the camera does not stand
//                    back from a cable, and its pin is hollow; the plate of a mark stands clear of
//                    other marks;
//                  - the machine blown apart again with the slider while marked parts are framed: they
//                    are framed once more when it has come to rest;
//                  - wording: "On show: part 1 of 2, the left one."; the place along a row without
//                    the part of the machine; the tag of a card says what it counts.
//
// Two runs, each of a few minutes: "write-fourth" (the torque answers, the heading's foot, the line that
// says where the keyboard is) and "write-fourth-picture" (everything about the picture).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------------------------------------
// Helpers installed in the page beside the others (window.__setup, window.__walkUi, window.__writeKit).
// ---------------------------------------------------------------------------------------------
const fourthKit = async () => {
  if (window.__fk) return window.__fk;
  const t = await window.__setup();
  const u = await window.__walkUi();
  const k = await window.__writeKit();
  const g = window.__guide;
  const w = g.write;
  const s = {};
  s.clean = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  s.card = () => document.getElementById('write-card');
  s.marked = () => s.clean(document.getElementById('write-marked')?.innerText).replace(/^◯\s*/, '');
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
  s.view = () => {
    const v = g.viewpoint();
    return [Math.round(v.turnDeg), Math.round(v.tiltDeg), Math.round(v.distance)];
  };
  // The open torque question whose sentence quotes this text.
  s.torqueQuestion = (quoted) => w.answers().find((each) => each.code === 'STEP_TORQUE' && each.message.includes(quoted)) ?? null;
  // The item the keyboard is on (its heading has the keyboard): its block, its question and the things of its answer.
  s.item = () => {
    const heading = document.activeElement;
    const block = heading?.closest?.('.w-rowblock, .w-own');
    if (!block || heading.tagName !== 'H3') return null;
    const ask = block.querySelector('.w-ask');
    return { heading, block, ask, sentence: ask?.querySelector('.w-sentence') ?? null, prefix: heading.id.replace(/-title$/, '') };
  };
  // What is on top at the question's sentence and at each control of its answers that is in the card's view: that very thing.
  // Gives how tall the item is against the card, and what was looked at.
  s.onTop = (label) => {
    const item = s.item();
    if (!t.need(!!item && !!item.ask && !!item.sentence, label + ': the keyboard is on ' + s.on() + ', not on the heading of an item with a question')) return null;
    const card = s.card();
    const frame = card.getBoundingClientRect();
    const foot = frame.top + card.clientHeight;
    const things = [item.sentence, ...item.ask.querySelectorAll('.w-below, .w-answers input, .w-answers select, .w-answers button')];
    const out = { tall: item.block.getBoundingClientRect().height > card.clientHeight + 1, card: Math.round(card.clientHeight), item: Math.round(item.block.getBoundingClientRect().height), looked: 0, below: 0, covered: [] };
    const name = (element) => element.id || String(element.className).split(' ')[0] || element.tagName;
    for (const thing of things) {
      const box = thing.getBoundingClientRect();
      const top = Math.max(box.top, frame.top);
      const bottom = Math.min(box.bottom, foot);
      // (A thing of which less than 6 px shows is further down the card: Tab brings it into view.)
      if (bottom - top < 6) {
        out.below += 1;
        continue;
      }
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
    t.need(Math.min(sentenceBox.bottom, foot) - Math.max(sentenceBox.top, frame.top) >= Math.min(sentenceBox.height, 14), label + ': the question\'s sentence is not in the card\'s view (it runs from ' + Math.round(sentenceBox.top) + ' to ' + Math.round(sentenceBox.bottom) + ', the card shows ' + Math.round(frame.top) + ' to ' + Math.round(foot) + ')');
    t.need(out.covered.length === 0, label + ': ' + out.covered.length + ' of ' + out.looked + ' things of the question that are in view are covered: ' + out.covered.join('; '));
    // The foot of a heading that rests over its item never reaches past the top of the question.
    const head = item.heading.getBoundingClientRect();
    const band = parseFloat(getComputedStyle(item.heading, '::after').height) || 0;
    const resting = getComputedStyle(item.heading).position === 'sticky' && head.top - item.block.getBoundingClientRect().top > 1;
    if (resting) t.need(head.bottom + band <= item.ask.getBoundingClientRect().top + 1, label + ': the resting heading ends at ' + Math.round(head.bottom) + ' with a foot of ' + Math.round(band) + ' px, and the question starts at ' + Math.round(item.ask.getBoundingClientRect().top));
    out.resting = resting;
    out.band = Math.round(band);
    return out;
  };
  // The answer of a torque question, as the page shows it.
  // The reason under a button that has nothing to do, as it is drawn: what the stylesheet writes in front of it, then its own words.
  s.shownWhy = (element) => {
    const before = getComputedStyle(element, '::before').content;
    const lead = before && before !== 'none' && before !== 'normal' ? before.replace(/^["']|["']$/g, '') : '';
    return s.clean(lead + element.innerText);
  };
  s.torqueAnswer = (prefix) => {
    const field = document.getElementById(prefix + '-torque');
    const list = document.getElementById(prefix + '-torque-unit');
    const button = [...(field?.closest('.w-fields')?.querySelectorAll('button') ?? [])][0] ?? null;
    return {
      field,
      list,
      button,
      value: field?.value ?? null,
      unit: list?.value ?? null,
      chosen: list ? s.clean(list.selectedOptions[0]?.textContent) : null,
      labels: list ? [...list.options].map((option) => s.clean(option.textContent)) : [],
      off: button?.getAttribute('aria-disabled') === 'true',
      why: s.clean(button ? document.getElementById(button.id + '-why')?.innerText : ''),
      // The reason as a person reads it: with what the page writes in front of it ("Not now: ").
      whyShown: button && document.getElementById(button.id + '-why') ? s.shownWhy(document.getElementById(button.id + '-why')) : '',
      tells: s.clean(button ? document.getElementById(button.id + '-tells')?.innerText : ''),
      hint: s.clean(list ? document.getElementById(list.id + '-hint')?.innerText : ''),
    };
  };
  // The marks that are drawn: the piece, middle, radius, how many pieces a mark stands for, whether it is told as behind, as the one on show, and how it is drawn.
  s.rings = () => {
    const root = document.getElementById('mark-rings');
    if (!root || root.hidden) return [];
    return [...root.querySelectorAll('g[data-ring]')]
      .filter((group) => group.style.display !== 'none')
      .map((group) => {
        const ring = group.querySelector('.marker-ring');
        const style = getComputedStyle(ring);
        return { id: group.dataset.part, kind: group.dataset.kind, x: Number(ring.getAttribute('cx')), y: Number(ring.getAttribute('cy')), r: Number(ring.getAttribute('r')), count: Number(group.dataset.count ?? 1), behind: group.dataset.behind === 'true', now: group.dataset.now === 'true', filled: style.fill !== 'none' && parseFloat(style.fillOpacity) > 0.5 };
      });
  };
  // The plates beside the marks (a number, or how many pieces a mark stands for): what they read and where they are.
  s.plates = () =>
    [...document.querySelectorAll('#mark-rings span[data-ring-number]')]
      .filter((tag) => !tag.hidden && !document.getElementById('mark-rings').hidden)
      .map((tag) => {
        const box = tag.getBoundingClientRect();
        return { id: tag.dataset.part, text: s.clean(tag.textContent), now: tag.dataset.now === 'true', left: box.left, top: box.top, right: box.right, bottom: box.bottom, x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
      });
  // How far a plate is from a mark's circle (0 or less: it lies over it).
  s.plateToMark = (plate, ring) => {
    const dx = Math.max(plate.left - ring.x, 0, ring.x - plate.right);
    const dy = Math.max(plate.top - ring.y, 0, ring.y - plate.bottom);
    return Math.hypot(dx, dy) - ring.r;
  };
  // What the camera holds: side, height and distance, and how the same view differs from another.
  s.sameView = (a, b) => {
    const turned = Math.abs(((a.turnDeg - b.turnDeg + 540) % 360) - 180);
    return turned < 1.5 && Math.abs(a.tiltDeg - b.tiltDeg) < 1.5 && Math.abs(a.distance - b.distance) <= Math.max(a.distance, b.distance) * 0.02;
  };
  s.viewWords = (v) => Math.round(v.turnDeg) + '/' + Math.round(v.tiltDeg) + ' at ' + Math.round(v.distance) + ' mm';
  // The share of the free area filled, as the camera stands now, by solid parts that stand in front of all the marked pieces
  // (asked of the picture itself: the first thing seen at each of 24 spots).
  s.front = () => (g.markFront ? g.markFront().front : g.markStand().frontThen);
  // How much of a part is in sight round a point of the picture: the area (CSS pixels) of a square of `reach` px each way in which it is the first thing seen.
  s.areaSeen = (ids, x, y, reach = 90, step = 5) => {
    const mine = new Set(ids);
    let spots = 0;
    for (let dy = -reach; dy <= reach; dy += step) for (let dx = -reach; dx <= reach; dx += step) if (mine.has(g.seenAt(x + dx, y + dy))) spots += 1;
    return spots * step * step;
  };
  // Presses an example of the start screen and goes on to the review.
  s.example = async (which) => {
    await k.wait(() => !!document.getElementById('write-sample-' + which), 'the example "' + which + '" on the start screen', 15000);
    await k.press('write-sample-' + which, 300);
    return s.toReview();
  };
  // The pieces a card marks (the rows of the card that have parts), from the draft.
  s.cardPieces = (card) => {
    const draft = w.draft();
    const rows = w.rows();
    const keys = card === 0 ? draft.fitted : card <= draft.steps.length ? draft.steps[card - 1].rows : [];
    return keys.flatMap((key) => ((rows.find((row) => row.key === key)?.pieces ?? 0) > 0 ? w.marksOf(key).pieces : []));
  };
  // "Next thing that needs you" (the button) until the keyboard is on the heading of this row; true when it got there.
  s.needsTo = async (row, most = 40) => {
    for (let n = 0; n < most; n++) {
      const on = document.activeElement;
      if (on?.tagName === 'H3' && on.closest('.w-rowblock')?.dataset.row === row) return true;
      await k.press('write-needs', 420);
    }
    const on = document.activeElement;
    return on?.tagName === 'H3' && on.closest('.w-rowblock')?.dataset.row === row;
  };
  window.__fk = s;
  return s;
};

/** True in the page while the keyboard is not on the heading of the item whose sentence holds the text kept under `fourth:want`. */
const NOT_ON_WANTED = `(() => { const want = sessionStorage.getItem('fourth:want') ?? ''; const on = document.activeElement; const sentence = on && on.tagName === 'H3' && on.closest ? (on.closest('.w-own, .w-rowblock')?.querySelector('.w-sentence')?.innerText ?? '') : ''; return want !== '' && !sentence.includes(want); })()`;

export function fourthRuns({ js, jw: jwBase, verdict, fresh, ready, file, fixtures }) {
  const KIT = `window.__fourthKit = window.__fourthKit || (${fourthKit.toString()});`;
  const jw = (fn, values) => KIT + ' ' + jwBase(fn, values);
  const read = (name) => readFileSync(join(fixtures, name), 'utf8');
  const size = (width, height) => ({ name: `the window is ${width} x ${height}`, size: [width, height], wait: 600 });
  void file;

  // The clean procedure of the fixtures with two of its torques made unclear: a range in in-lb, and two units that do not agree.
  const RANGE = '5-7 in-lb';
  const TWO_UNITS = '0.6 Nm (9 in-lb)';
  // (The question about two units that do not agree names both values in its own words: "Your file says 0.6 N·m and 9 in-lb. Those are not the same ...".)
  const TWO_SAID = '0.6 N·m and 9 in-lb';
  const source = read('sources/procedure-clean.txt');
  const procedure = source.replace('Tighten to 0.9 N·m. Four nuts', 'Tighten to ' + RANGE + '. Four nuts').replace('(P/N MS-0304-ZN). Tighten to 0.6 N·m. Use a Phillips screwdriver, size 1, with a torque setting.\nCAUTION: Look inside', '(P/N MS-0304-ZN). Tighten to ' + TWO_UNITS + '. Use a Phillips screwdriver, size 1, with a torque setting.\nCAUTION: Look inside');
  if (!procedure.includes(RANGE) || !procedure.includes(TWO_UNITS)) throw new Error('write-fourth: the two torques of fixtures/.../sources/procedure-clean.txt could not be made unclear (its sentences have changed)');
  const decisions = JSON.parse(read('expected/procedure-clean.decisions.json'));

  const paste = {
    name: 'the procedure is pasted into the box (as a person\'s paste arrives) and "Read this text" is pressed',
    eval: jw(async () => {
      const t = await window.__setup();
      const k = await window.__writeKit();
      const box = document.getElementById('write-paste');
      if (!t.need(!!box, 'there is no paste box')) return null;
      box.focus();
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      set.call(box, window.__values.text);
      box.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
      await t.sleep(150);
      await k.press('write-use-text', 400);
      return { pasted: window.__values.text.length };
    }, { text: procedure }),
    wait: 300,
  };
  const toReview = {
    name: '"Continue": the review opens',
    eval: jw(async () => {
      const s = await window.__fourthKit();
      return s.toReview();
    }),
  };
  /** T by real keys until the keyboard is on the heading of the item whose sentence holds the text kept under `fourth:want` (a press that is not needed is left out). */
  const tToWanted = (most = 34) => Array.from({ length: most }, () => ({ when: NOT_ON_WANTED, name: 'T (a real key press): the next thing that needs you', key: ['t'], wait: 450 }));
  /** Looks up a torque question and keeps its text as the one T is to reach; the keyboard starts on the title of the first card. */
  const want = (quoted, label) => ({
    name: label + ': the question is among the open items; the keyboard starts on the first card\'s title',
    eval: jw(async () => {
      const t = await window.__setup();
      const k = await window.__writeKit();
      const s = await window.__fourthKit();
      const question = s.torqueQuestion(window.__values.quoted);
      if (!t.need(!!question, 'no open torque question quotes "' + window.__values.quoted + '": ' + JSON.stringify(window.__guide.write.answers().filter((each) => each.code === 'STEP_TORQUE').map((each) => each.message)))) return null;
      sessionStorage.setItem('fourth:want', window.__values.quoted);
      await k.goCard(0);
      document.getElementById('card-title').focus();
      await t.sleep(250);
      return { message: question.message, unit: question.unit ?? null, step: question.step };
    }, { quoted }),
  });

  const torque = [
    ...fresh('?q=low#/g/GUIDE/write', 'a procedure with two unclear torques: a fresh visit, straight into "Write the steps"'),
    ready,
    paste,
    toReview,

    // ---- B1 and B2: a range in in-lb ----
    want(RANGE, 'the range "' + RANGE + '"'),
    ...tToWanted(),
    {
      name: 'T landed on the question about "' + RANGE + '": its sentence and every answer in view are on top (not under the heading or its foot); the list of units is on in-lb, the one unit the text names; "Use this" waits for the value. Tab to the field, and 6 is typed (real keys)',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const s = await window.__fourthKit();
        const w = window.__guide.write;
        const item = s.item();
        if (!t.need(!!item && s.clean(item.sentence?.innerText).includes(window.__values.quoted), 'T did not reach the question about "' + window.__values.quoted + '": the keyboard is on ' + s.on())) return null;
        await t.sleep(300);
        const top = s.onTop('the question about "' + window.__values.quoted + '", as T landed (' + innerWidth + ' x ' + innerHeight + ')');
        window.__fourth = { prefix: item.prefix, tall: top?.tall ? 1 : 0, landings: 1, open: w.questions().length };
        const answer = s.torqueAnswer(item.prefix);
        if (!t.need(!!answer.field && !!answer.list && !!answer.button, 'the question has no field, list of units and button')) return null;
        t.need(JSON.stringify(answer.labels) === JSON.stringify(['Choose the unit', 'N·m', 'cN·m', 'in-lb (shown as lbf·in)', 'ft-lb (shown as lbf·ft)', 'kgf·cm']), 'the list of units reads ' + JSON.stringify(answer.labels));
        // (Fifth round: the list says the word the guide prints beside the one authors type, where the two differ.)
        t.need(answer.unit === 'in-lb' && answer.chosen === 'in-lb (shown as lbf·in)', 'the question quotes "' + window.__values.quoted + '" and the list of units is on "' + answer.chosen + '", not on in-lb');
        t.need(answer.hint === 'Chosen because it is the only unit your text names.', 'under the list of units the page says "' + answer.hint + '"');
        t.need(answer.off && answer.why === 'Type the value first.', 'with nothing typed "Use this" is ' + (answer.off ? 'unavailable' : 'available') + ' and says "' + answer.why + '"');
        t.need(answer.tells === '', 'with nothing typed the page already says "' + answer.tells + '"');
        u.keyboard('T landed on a torque question');
        return { ...top, unit: answer.unit, why: answer.why, on: s.on() };
      }, { quoted: RANGE }),
      keys: jw(async () => {
        const k = await window.__writeKit();
        return [...k.to(window.__fourth.prefix + '-torque'), '6'];
      }),
      wait: 300,
      shot: 'fourth-01-torque-range-in-lb',
    },
    {
      // (Fifth round: the line says what the guide's own player prints, with the same torque in the second unit.)
      name: '6 is typed: under "Use this" the page says "The guide will show: Tighten to 6 lbf·in (0.68 N·m)." before the press. Tab to "Use this", Enter (real keys)',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__fourthKit();
        const answer = s.torqueAnswer(window.__fourth.prefix);
        t.need(document.activeElement === answer.field && answer.value === '6', 'the keyboard is on ' + s.on() + ' and the field holds "' + answer.value + '"');
        t.need(!answer.off && answer.why === '', '"Use this" is ' + (answer.off ? 'unavailable: "' + answer.why + '"' : 'available'));
        t.need(answer.tells === 'The guide will show: Tighten to 6 lbf·in (0.68 N·m).', 'before the press the page says "' + answer.tells + '", not "The guide will show: Tighten to 6 lbf·in (0.68 N·m)."');
        return { tells: answer.tells, unit: answer.unit };
      }),
      keys: jw(async () => {
        const k = await window.__writeKit();
        const s = await window.__fourthKit();
        return [...k.to(s.torqueAnswer(window.__fourth.prefix).button.id), 'Enter'];
      }),
      wait: 400,
    },
    {
      name: 'after Enter: the step holds 6 in-lb (never 6 N·m); the page says it back with value and unit, aloud and in a line where the question stood; the question is settled',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const s = await window.__fourthKit();
        const w = window.__guide.write;
        const draft = w.draft();
        const step = draft.steps.find((each) => each.torque.some((torque) => torque.unit === 'in-lb' || torque.value === 6));
        const at = draft.steps.indexOf(step) + 1;
        if (!t.need(!!step, 'no step holds a torque of 6 or in in-lb: ' + JSON.stringify(draft.steps.map((each) => each.torque)))) return null;
        const mine = step.torque.find((torque) => torque.value === 6);
        t.need(!!mine && mine.unit === 'in-lb', 'the step holds ' + JSON.stringify(step.torque) + ': 6 was typed for "5-7 in-lb", and it must be 6 in-lb');
        const want = 'Step ' + at + ': the torque is now 6 lbf·in (0.68 N·m).';
        const said = w.said().at(-1) ?? '';
        t.need(said.startsWith(want), 'after the press the page said "' + said + '", not "' + want + '"');
        t.need(s.clean(document.getElementById('write-live')?.textContent).startsWith(want), 'the live region reads "' + s.clean(document.getElementById('write-live')?.textContent) + '"');
        // (A question of the card itself leaves the card once it is answered: the line stands where it stood.)
        const line = document.getElementById('step-said');
        t.need(!!line && s.clean(line.innerText) === '✓ Done ' + want + ' Use Undo to change it.', 'where the question stood the page shows "' + s.clean(line?.innerText) + '", not "✓ Done ' + want + ' Use Undo to change it."');
        if (line) {
          line.scrollIntoView({ block: 'nearest' });
          t.need(u.unseen(line) === null, 'the line that says the torque back is ' + u.unseen(line));
        }
        t.need(s.torqueQuestion(window.__values.quoted) === null, 'the question about "' + window.__values.quoted + '" is still open');
        t.need(w.questions().length === window.__fourth.open - 1, 'the press settled ' + (window.__fourth.open - w.questions().length) + ' items, not 1');
        u.keyboard('after "Use this" on a torque question');
        return { step: at, torque: step.torque, said };
      }, { quoted: RANGE }),
      wait: 200,
      shot: 'fourth-02-torque-said-back',
    },

    // ---- B1: two units that do not agree: the author chooses ----
    want(TWO_SAID, 'the torque "' + TWO_UNITS + '"'),
    ...tToWanted(),
    {
      name: 'T landed on the question about "' + TWO_UNITS + '": the list of units is on "Choose the unit" (the tool has no ground to choose). Tab to the field, 0.6 is typed, Tab to "Use this", Enter (real keys)',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__fourthKit();
        const w = window.__guide.write;
        const item = s.item();
        if (!t.need(!!item && s.clean(item.sentence?.innerText).includes(window.__values.quoted), 'T did not reach the question about "' + window.__values.quoted + '": the keyboard is on ' + s.on())) return null;
        await t.sleep(300);
        const top = s.onTop('the question about "' + window.__values.quoted + '", as T landed (' + innerWidth + ' x ' + innerHeight + ')');
        window.__fourth.prefix = item.prefix;
        window.__fourth.landings += 1;
        if (top?.tall) window.__fourth.tall += 1;
        window.__fourth.draft = JSON.stringify(w.draft().steps.map((step) => step.torque));
        window.__fourth.open = w.questions().length;
        const answer = s.torqueAnswer(item.prefix);
        t.need(answer.unit === '' && answer.chosen === 'Choose the unit', 'the question quotes two units and the list of units is on "' + answer.chosen + '", not on "Choose the unit"');
        t.need(answer.hint === '', 'under the list of units the page says "' + answer.hint + '" although it chose none');
        return { ...top, unit: answer.unit, chosen: answer.chosen };
      }, { quoted: TWO_SAID }),
      keys: jw(async () => {
        const k = await window.__writeKit();
        const s = await window.__fourthKit();
        // (The Tabs from the field to "Use this" are counted from the page: the list of units and the field for a note stand between.)
        return [...k.to(window.__fourth.prefix + '-torque'), '0', '.', '6', ...k.tabs(document.getElementById(window.__fourth.prefix + '-torque'), s.torqueAnswer(window.__fourth.prefix).button), 'Enter'];
      }),
      wait: 400,
    },
    {
      name: 'with 0.6 typed and no unit chosen "Use this" has nothing to do and reads "Not now: Choose the unit first." (the lead-in once, not twice); Enter on it wrote nothing. Shift+Tab back to the list of units, Arrow Down (real keys)',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const s = await window.__fourthKit();
        const w = window.__guide.write;
        const answer = s.torqueAnswer(window.__fourth.prefix);
        t.need(answer.value === '0.6', 'the field holds "' + answer.value + '"');
        t.need(document.activeElement === answer.button, 'the keyboard is on ' + s.on() + ', not on "Use this"');
        t.need(answer.off && answer.why === 'Choose the unit first.', 'with no unit chosen "Use this" is ' + (answer.off ? 'unavailable' : 'available') + ' and says "' + answer.why + '"');
        // As a person reads it, with the lead-in the page writes in front of every such reason: once.
        t.need(answer.whyShown === 'Not now: Choose the unit first.', 'under "Use this" the page reads "' + answer.whyShown + '", not "Not now: Choose the unit first."');
        t.need(answer.tells === '', 'with no unit chosen the page says "' + answer.tells + '"');
        t.need(JSON.stringify(w.draft().steps.map((step) => step.torque)) === window.__fourth.draft, 'Enter on "Use this" with no unit chosen changed the torques of the draft');
        t.need(w.questions().length === window.__fourth.open, 'Enter on "Use this" with no unit chosen settled something');
        if (answer.button) t.need(u.unseen(document.getElementById(answer.button.id + '-why')) === null, 'the reason under "Use this" is ' + u.unseen(document.getElementById(answer.button.id + '-why')));
        return { why: answer.why };
      }),
      keys: jw(async () => {
        const k = await window.__writeKit();
        const s = await window.__fourthKit();
        const answer = s.torqueAnswer(window.__fourth.prefix);
        return [...k.tabs(answer.button, answer.list), 'ArrowDown'];
      }),
      wait: 300,
      shot: 'fourth-03-torque-choose-the-unit',
    },
    {
      name: 'Arrow Down chose N·m: "The guide will show: Tighten to 0.6 N·m (5.3 lbf·in)." Tab to "Use this", Enter',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__fourthKit();
        const answer = s.torqueAnswer(window.__fourth.prefix);
        t.need(document.activeElement === answer.list, 'the keyboard is on ' + s.on() + ', not on the list of units');
        t.need(answer.unit === 'Nm' && answer.chosen === 'N·m', 'after Arrow Down the list of units is on "' + answer.chosen + '"');
        t.need(!answer.off && answer.tells === 'The guide will show: Tighten to 0.6 N·m (5.3 lbf·in).', '"Use this" is ' + (answer.off ? 'unavailable (' + answer.why + ')' : 'available') + ' and the page says "' + answer.tells + '"');
        return { tells: answer.tells };
      }),
      keys: jw(async () => {
        const k = await window.__writeKit();
        const s = await window.__fourthKit();
        const answer = s.torqueAnswer(window.__fourth.prefix);
        return [...k.tabs(answer.list, answer.button), 'Enter'];
      }),
      wait: 400,
    },
    {
      name: 'after Enter: the step holds 0.6 N·m, and the page says so. Then every decision of the fixture (set-up) and the guide saved by the page\'s own button: it holds 6 in-lb and 0.6 N·m',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__fourthKit();
        const w = window.__guide.write;
        const said = w.said().at(-1) ?? '';
        t.need(/^Step \d+: the torque is now 0\.6 N·m \(5\.3 lbf·in\)\./.test(said), 'after the press the page said "' + said + '"');
        t.need(s.torqueQuestion(window.__values.two) === null, 'the question about "' + window.__values.two + '" is still open');
        // The rest of the fixture's decisions, through the page's own way of changing a draft (a decision about something that is no longer asked changes nothing, and is left out).
        for (const decision of window.__values.decisions) if (decision.type !== 'torque') w.act(decision);
        await t.sleep(400);
        if (!t.need(w.state().ready, 'after the two torques and the fixture\'s decisions the guide is not ready: ' + w.questions().slice(0, 4).map((each) => each.code + ' ' + each.message).join(' | '))) return null;
        await w.settled();
        await k.press('write-finish', 350);
        const before = w.saved().length;
        document.getElementById('finish-save-guide').click();
        await t.sleep(250);
        const saved = w.saved().slice(before);
        if (!t.need(saved.length === 1 && /\.guide\./.test(saved[0].name), 'the guide was not saved: ' + JSON.stringify(saved.map((each) => each.name)))) return null;
        const guide = JSON.parse(saved[0].text);
        const torques = guide.steps.flatMap((step) => (step.torque ?? []).map((torque) => torque.value + ' ' + torque.unit));
        t.need(torques.includes('6 in-lb'), 'the saved guide holds the torques ' + JSON.stringify(torques) + ': 6 in-lb is not among them');
        t.need(!torques.includes('6 Nm'), 'the saved guide holds 6 Nm: ' + JSON.stringify(torques));
        t.need(torques.filter((each) => each === '0.6 Nm').length === 2, 'the saved guide holds the torques ' + JSON.stringify(torques) + ': 0.6 Nm is expected twice (the mainboard\'s, read from the text, and the lid\'s, typed)');
        document.querySelector('dialog[open]')?.close();
        await t.sleep(150);
        return { name: saved[0].name, torques };
      }, { two: TWO_SAID, decisions }),
    },

    // ---- B1: "Edit the words" ----
    {
      name: '"Edit the words" of a step with no torque, "Add a torque": the new line starts on "Choose the unit"; with 2.5 typed "Done editing" has nothing to do until the unit is chosen; then the step holds 2.5 ft-lb and the page says so',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__fourthKit();
        const w = window.__guide.write;
        const at = w.draft().steps.findIndex((step) => step.torque.length === 0);
        if (!t.need(at >= 0, 'every step of the draft has a torque')) return null;
        await k.goCard(at + 1);
        const edit = document.getElementById('step-edit');
        if (!t.need(!!edit, 'the card of step ' + (at + 1) + ' has no "Edit the words"')) return null;
        edit.scrollIntoView({ block: 'nearest' });
        edit.focus();
        edit.click();
        await k.wait(() => !!document.getElementById('words-form'), '"Edit the words"');
        await k.press('words-torque-add', 250);
        const field = document.getElementById('words-torque-1');
        const list = document.getElementById('words-torque-1-unit');
        if (!t.need(!!field && !!list, 'the new torque has no field and list of units')) return null;
        t.need(list.value === '' && s.clean(list.selectedOptions[0]?.textContent) === 'Choose the unit', 'the new torque\'s list of units is on "' + s.clean(list.selectedOptions[0]?.textContent) + '"');
        t.need(JSON.stringify([...list.options].map((option) => s.clean(option.textContent))) === JSON.stringify(['Choose the unit', 'N·m', 'cN·m', 'in-lb (shown as lbf·in)', 'ft-lb (shown as lbf·ft)', 'kgf·cm']), 'the list of units reads ' + JSON.stringify([...list.options].map((option) => option.textContent)));
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        set.call(field, '2.5');
        field.dispatchEvent(new InputEvent('input', { bubbles: true }));
        await t.sleep(150);
        const done = document.getElementById('words-done');
        const why = () => s.clean(document.getElementById('words-done-why')?.innerText);
        const whyShown = document.getElementById('words-done-why') ? s.shownWhy(document.getElementById('words-done-why')) : '';
        t.need(whyShown === 'Not now: Choose the unit of torque 1 first.', 'under "Done editing" the page reads "' + whyShown + '", not "Not now: Choose the unit of torque 1 first."');
        t.need(done.getAttribute('aria-disabled') === 'true' && why() === 'Choose the unit of torque 1 first.', 'with 2.5 typed and no unit "Done editing" is ' + (done.getAttribute('aria-disabled') === 'true' ? 'unavailable' : 'available') + ' and says "' + why() + '"');
        done.click();
        await t.sleep(150);
        t.need(!!document.getElementById('words-form') && w.draft().steps[at].torque.length === 0, '"Done editing" with no unit chosen closed the form or wrote a torque');
        list.value = 'ft-lb';
        list.dispatchEvent(new Event('change', { bubbles: true }));
        await t.sleep(150);
        t.need(done.getAttribute('aria-disabled') !== 'true', 'with the unit chosen "Done editing" is still unavailable: "' + why() + '"');
        t.need(s.clean(document.getElementById('words-torque-1-hint')?.innerText) === 'The guide will show: Tighten to 2.5 lbf·ft (3.4 N·m).', 'under the torque the page says "' + s.clean(document.getElementById('words-torque-1-hint')?.innerText) + '"');
        await k.press('words-done', 400);
        const torque = w.draft().steps[at].torque;
        t.need(torque.length === 1 && torque[0].value === 2.5 && torque[0].unit === 'ft-lb', 'the step holds ' + JSON.stringify(torque));
        const want = 'The words of step ' + (at + 1) + ' were changed. Step ' + (at + 1) + ': the torque is now 2.5 lbf·ft (3.4 N·m).';
        t.need((w.said().at(-1) ?? '') === want, 'the page said "' + w.said().at(-1) + '", not "' + want + '"');
        w.act({ type: 'torque', step: w.draft().steps[at].id, index: 0, value: null });
        return { step: at + 1, torque, said: w.said().at(-2) };
      }),
      wait: 200,
    },

    // ---- B10: the line that says where the keyboard is ----
    {
      name: 'the line outside the card that says where the keyboard is has role status, and is in the page while it is empty (so that its words are said when they come)',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__fourthKit();
        // The first card whose first row can be scrolled out of the card's view.
        let heading = null;
        for (let card = 1; card <= window.__guide.write.draft().steps.length; card++) {
          await k.goCard(card);
          heading = document.querySelector('#write-card .w-rowblock h3');
          if (heading && s.card().scrollHeight - s.card().clientHeight > heading.getBoundingClientRect().bottom - s.card().getBoundingClientRect().top + 8) break;
          heading = null;
        }
        if (!heading) return t.skip('the line that says where the keyboard is: no card of this draft is long enough to scroll its first row out of view at ' + innerWidth + ' x ' + innerHeight), null;
        heading.focus();
        await t.sleep(200);
        const line = document.getElementById('write-keyon');
        if (!t.need(!!line, 'there is no line for where the keyboard is')) return null;
        t.need(line.getAttribute('role') === 'status', 'the line has the role "' + line.getAttribute('role') + '", not status');
        const card = s.card();
        // While the heading is in view the line is empty; it is still in the page (drawn, taking no room), not taken out of it.
        t.need(line.hidden && s.clean(line.textContent) === '', 'with the heading in view the line reads "' + s.clean(line.textContent) + '"');
        t.need(getComputedStyle(line).display !== 'none' && getComputedStyle(line).visibility !== 'hidden', 'while it is empty the line is taken out of the page (display ' + getComputedStyle(line).display + '): words that arrive with the line are often not said');
        t.need(line.getBoundingClientRect().height <= 1.5, 'while it is empty the line takes ' + line.getBoundingClientRect().height + ' px');
        card.scrollTop = card.scrollHeight;
        const put = card.scrollTop;
        await t.sleep(300);
        const out = heading.getBoundingClientRect().bottom < card.getBoundingClientRect().top + 2;
        if (out) {
          t.need(!line.hidden && /^The keyboard is on “.+”, further up the card\. Tab goes on from there\.$/.test(s.clean(line.textContent)), 'with the heading scrolled out the line reads "' + s.clean(line.textContent) + '"');
          t.need(line.getBoundingClientRect().height > 10, 'with its words in it the line is ' + line.getBoundingClientRect().height + ' px tall');
        } else t.need(false, 'the card was scrolled to its end by hand (as a wheel does) and the row\'s heading, which has the keyboard, is still in view: the card was brought back');
        const said = s.clean(line.textContent);
        // (The card stayed where it was put: it was not brought back under the author's hand.)
        t.need(card.scrollTop >= put - 2, 'the card was scrolled by hand to ' + Math.round(put) + ' and now stands at ' + Math.round(card.scrollTop) + ': it was brought back');
        heading.scrollIntoView({ block: 'center' });
        await t.sleep(300);
        t.need(line.hidden && s.clean(line.textContent) === '', 'with the heading back in view the line still reads "' + s.clean(line.textContent) + '"');
        return { role: line.getAttribute('role'), said };
      }),
    },

    // ---- B2 on a small phone ----
    ...fresh('?q=low#/g/GUIDE/write', 'a small phone: a fresh visit, straight into "Write the steps"'),
    ready,
    paste,
    toReview,
    size(320, 568),
    want(RANGE, 'a small phone (320 x 568), the range "' + RANGE + '"'),
    ...tToWanted(),
    {
      name: 'a small phone: T landed on the question about "' + RANGE + '": its sentence and every answer in view are on top, not under the heading or its foot',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const s = await window.__fourthKit();
        const item = s.item();
        if (!t.need(!!item && s.clean(item.sentence?.innerText).includes(window.__values.quoted), 'T did not reach the question about "' + window.__values.quoted + '": the keyboard is on ' + s.on())) return null;
        await t.sleep(300);
        const top = s.onTop('the question about "' + window.__values.quoted + '", as T landed (' + innerWidth + ' x ' + innerHeight + ')');
        window.__fourthSmall = { tall: top?.tall ? 1 : 0, landings: 1 };
        u.keyboard('a small phone, T landed on a torque question');
        return top;
      }, { quoted: RANGE }),
      wait: 200,
      shot: 'fourth-04-small-phone-torque-question',
    },
    want(TWO_SAID, 'a small phone, the torque "' + TWO_UNITS + '"'),
    ...tToWanted(),
    {
      name: 'a small phone: T landed on the question about "' + TWO_UNITS + '": the same; and at each size at least one of the two questions was taller than the card (the heading rested over it)',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__fourthKit();
        const item = s.item();
        if (!t.need(!!item && s.clean(item.sentence?.innerText).includes(window.__values.quoted), 'T did not reach the question about "' + window.__values.quoted + '": the keyboard is on ' + s.on())) return null;
        await t.sleep(300);
        const top = s.onTop('the question about "' + window.__values.quoted + '", as T landed (' + innerWidth + ' x ' + innerHeight + ')');
        window.__fourthSmall.landings += 1;
        if (top?.tall) window.__fourthSmall.tall += 1;
        t.need(window.__fourthSmall.tall > 0, 'at 320 x 568 neither torque question was taller than the card: the heading\'s foot could not be put to the test');
        return { ...top, small: window.__fourthSmall };
      }, { quoted: TWO_SAID }),
    },
    size(960, 540),
    want(RANGE, '960 x 540 again, the range "' + RANGE + '"'),
    ...tToWanted(),
    {
      name: '960 x 540: T landed on the question about "' + RANGE + '", which is taller than the card: the heading rests at the top of the card, and the sentence and every answer in view are on top',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__fourthKit();
        const item = s.item();
        if (!t.need(!!item && s.clean(item.sentence?.innerText).includes(window.__values.quoted), 'T did not reach the question about "' + window.__values.quoted + '": the keyboard is on ' + s.on())) return null;
        await t.sleep(300);
        const top = s.onTop('the question about "' + window.__values.quoted + '", as T landed (' + innerWidth + ' x ' + innerHeight + ')');
        window.__fourthWide = { tall: top?.tall ? 1 : 0 };
        return top;
      }, { quoted: RANGE }),
      wait: 200,
      shot: 'fourth-05-torque-question-taller-than-the-card',
    },
    want(TWO_SAID, '960 x 540, the torque "' + TWO_UNITS + '"'),
    ...tToWanted(),
    {
      name: '960 x 540: T landed on the question about "' + TWO_UNITS + '": the same; at least one of the two questions was taller than the card',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__fourthKit();
        const item = s.item();
        if (!t.need(!!item && s.clean(item.sentence?.innerText).includes(window.__values.quoted), 'T did not reach the question about "' + window.__values.quoted + '": the keyboard is on ' + s.on())) return null;
        await t.sleep(300);
        const top = s.onTop('the question about "' + window.__values.quoted + '", as T landed (' + innerWidth + ' x ' + innerHeight + ')');
        if (top?.tall) window.__fourthWide.tall += 1;
        t.need(window.__fourthWide.tall > 0, 'at 960 x 540 neither torque question was taller than the card: the heading\'s foot could not be put to the test');
        return { ...top, wide: window.__fourthWide };
      }, { quoted: TWO_SAID }),
    },
  ];

  const QTY_SLIP = 'Your file says 8. In the model, 9 of these hold down the mainboard.';
  const MESSY = file('steps-messy.xlsx');
  const chooseMessy = { name: 'the harness puts steps-messy.xlsx into the file control', files: { selector: '#write-file', paths: [MESSY] }, wait: 600 };
  /**
   * One visit: the parts-list example, "Continue", and "Next" at once to the first step (as an author does); where the camera
   * comes to rest is kept under `name`. `settled` false: the example is pressed as soon as the page is ready, while the
   * blow-up that opens the model is still playing and the angled view is still swinging round with it; true: only once the
   * model has come to rest.
   */
  const firstCard = (name, label, settled) => [
    ...fresh('?q=low#/g/GUIDE/write', label + ': a fresh visit, straight into "Write the steps"'),
    ready,
    {
      name: label + ': the parts-list example, "Continue", and "Next" at once: where the camera comes to rest on the first step',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__fourthKit();
        const g = window.__guide;
        const w = g.write;
        if (window.__values.settled) await s.rest();
        const moving = g.exploded() < 1;
        const from = s.view();
        await s.example('bom');
        await k.press('write-next', 60);
        document.getElementById('card-title').focus();
        await s.rest();
        if (!t.need(w.state().card === 1, 'the first step is not on show: card ' + w.state().card)) return null;
        const pieces = s.cardPieces(1);
        const view = g.viewpoint();
        const out = { view, words: s.viewWords(view), stillOpening: moving, startedFrom: from.join('/'), stand: g.markStand(), front: s.front(), pieces: pieces.length, said: s.marked(), title: s.clean(document.getElementById('card-title').innerText) };
        localStorage.setItem('fourth:' + window.__values.name, JSON.stringify(out));
        await t.idle(window.__values.label + ': the first step after "Continue"');
        return out;
      }, { name, label, settled }),
      wait: 200,
    },
  ];

  const picture = [
    // ---- B3 and B6: the first card after "Continue", in two visits, and the same card by "Back" and "Next" ----
    ...firstCard('first-a', 'a parts list, the example pressed while the model is still being blown apart', false),
    {
      name: 'the same card reached again by "Back" and "Next": the same side and the same distance as straight after "Continue"; the card\'s tag says what it counts',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__fourthKit();
        const g = window.__guide;
        const first = JSON.parse(localStorage.getItem('fourth:first-a') ?? 'null');
        if (!t.need(!!first, 'the first visit kept no view')) return null;
        await k.goCard(0);
        document.getElementById('card-title').focus();
        await s.rest();
        await k.goCard(1);
        document.getElementById('card-title').focus();
        await s.rest();
        const again = g.viewpoint();
        t.need(s.sameView(first.view, again), 'the first step straight after "Continue" is seen from ' + first.words + ', and from ' + s.viewWords(again) + ' when the same card is reached by "Back" and "Next": one card, two pictures');
        // (B8: the head counts everything open in the whole draft; the tag of the card says that it counts this card.)
        const title = s.clean(document.getElementById('card-title').innerText);
        const open = window.__guide.write.questions().length;
        t.need(/ Needs you on this card: \d+$/.test(title), 'the card is headed "' + title + '": its tag does not say what it counts');
        t.need(s.clean(document.getElementById('write-state').innerText).includes(open + ' open in all'), 'the head reads "' + s.clean(document.getElementById('write-state').innerText) + '" with ' + open + ' open in the whole draft');
        await t.idle('the first step, reached by "Back" and "Next"');
        return { first: first.words, again: s.viewWords(again), front: s.front(), stand: g.markStand(), title };
      }),
      wait: 200,
      shot: 'fourth-10-first-step-of-a-parts-list',
    },
    ...firstCard('first-b', 'a parts list, the example pressed once the model has come to rest', true),
    {
      name: 'two visits of one build, one going on while the model is still being blown apart and one after it has come to rest: the first step after "Continue" is seen from the same side and distance both times (the author\'s own side is where the camera is going, not where it happens to be)',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__fourthKit();
        const a = JSON.parse(localStorage.getItem('fourth:first-a') ?? 'null');
        const b = JSON.parse(localStorage.getItem('fourth:first-b') ?? 'null');
        if (!t.need(!!a && !!b, 'a visit kept no view')) return null;
        t.need(a.stillOpening && !b.stillOpening, 'the two visits did not differ as meant: the model was ' + (a.stillOpening ? 'still opening' : 'at rest') + ' in the first and ' + (b.stillOpening ? 'still opening' : 'at rest') + ' in the second');
        t.need(s.sameView(a.view, b.view), 'the visit that went on while the model was still being blown apart (the camera then at ' + a.startedFrom + ') sees the first step from ' + a.words + '; the visit that waited (the camera at ' + b.startedFrom + ') from ' + b.words);
        localStorage.removeItem('fourth:first-a');
        localStorage.removeItem('fourth:first-b');
        return { first: a.words, second: b.words };
      }),
    },

    // ---- B3: no card of the three examples arrives with more than half its picture filled by what stands in front ----
    ...['bom', 'steps', 'procedure'].flatMap((which, at) => [
      ...(at === 0 ? [] : [...fresh('?q=low#/g/GUIDE/write', 'the example "' + which + '": a fresh visit, straight into "Write the steps"'), ready]),
      {
        name: 'the example "' + which + '", every card that marks parts, on arriving by "Next": not more than half the picture is filled by solid parts that stand in front of what is marked',
        eval: jw(async () => {
          const t = await window.__setup();
          const k = await window.__writeKit();
          const s = await window.__fourthKit();
          const g = window.__guide;
          const w = g.write;
          if (window.__values.at > 0) await s.example(window.__values.which);
          const steps = w.draft().steps.length;
          const out = [];
          const filled = [];
          await k.goCard(0);
          for (let card = 0; card <= steps; card++) {
            await k.goCard(card);
            document.getElementById('card-title').focus();
            const pieces = s.cardPieces(card);
            if (pieces.length === 0 || pieces.length > 24) continue;
            await s.rest();
            const front = s.front();
            const faded = g.fadedParts().length;
            const line = 'card ' + card + ': ' + pieces.length + ' pieces, view ' + s.view().join('/') + ', front ' + front.toFixed(2) + (faded > 0 ? ', ' + faded + ' parts faint' : '') + ', stood back ' + g.markStand().stoodBack;
            out.push(line);
            if (front > 0.5 + 1e-9) filled.push(line);
          }
          t.need(out.length >= 5, 'only ' + out.length + ' cards of the example "' + window.__values.which + '" mark parts');
          t.need(filled.length === 0, 'the example "' + window.__values.which + '": ' + filled.length + ' cards arrive with more than half the picture filled by solid parts in front of what is marked: ' + filled.join(' | '));
          return { cards: out, filled };
        }, { which, at }),
        wait: 200,
        shot: 'fourth-11-example-' + which + '-last-card',
      },
    ]),

    // ---- B4, B5, B7, B9: the messy step sheet ----
    ...fresh('?q=low#/g/GUIDE/write', 'the messy step sheet: a fresh visit, straight into "Write the steps"'),
    ready,
    chooseMessy,
    toReview,
    {
      name: 'T lands on the nine screws (all in plain sight, in whole rings); "Show in the picture" does not stand back from a picture that is good, and no screw ends up under a pin',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__fourthKit();
        const g = window.__guide;
        const w = g.write;
        const question = w.questions().find((each) => each.message === window.__values.slip);
        if (!t.need(!!question, 'the seeded quantity slip is not among the open items')) return null;
        sessionStorage.setItem('fourth:slip', question.row);
        await k.goCard(0);
        document.getElementById('card-title').focus();
        await s.rest();
        if (!t.need(await s.needsTo(question.row), '"Next thing that needs you" did not reach the row of the nine screws: the keyboard is on ' + s.on())) return null;
        await s.rest();
        const before = { view: g.viewpoint(), rings: s.rings() };
        const heading = document.activeElement;
        await k.press(heading.id.replace(/-title$/, '-show'), 300);
        await s.rest();
        const after = { view: g.viewpoint(), rings: s.rings(), stand: g.markStand(), sides: g.markSides() };
        const chosen = after.sides.find((side) => side.chosen);
        t.need(after.rings.length === 9 && after.rings.every((ring) => !ring.behind), 'after "Show in the picture" ' + after.rings.filter((ring) => ring.behind).length + ' of ' + after.rings.length + ' marks are behind other parts');
        // Every screw is in plain sight from the closer place and their marks do not cross there: the camera does not stand back.
        if (chosen && chosen.plain === 9 && after.stand.front <= 0.5) t.need(after.stand.stoodBack === 1 || after.rings.every((ring) => ring.kind === 'ring'), 'all nine screws are in plain sight from the closer place (' + Math.round(after.stand.front * 24) + ' of 24 spots filled) and the camera stood back ' + after.stand.stoodBack + ' times: ' + after.rings.filter((ring) => ring.kind === 'pin').length + ' screws are now under pins');
        const pins = after.rings.filter((ring) => ring.kind === 'pin' && ring.filled);
        t.need(pins.length === 0, pins.length + ' of the nine screws are under filled pins after "Show in the picture" (a ring shrinks before it becomes a pin)');
        for (const ring of after.rings.filter((each) => each.kind === 'ring')) t.need(ring.r >= 7.5, 'the ring of ' + ring.id + ' is ' + ring.r + ' px: too small to see');
        // Pressed again where the camera already stands: one frame for the marks, the camera stays.
        const frames = g.frames();
        await k.press(heading.id.replace(/-title$/, '-show'), 60);
        await t.sleep(700);
        const drawn = g.frames() - frames;
        t.need(drawn <= 3, '"Show in the picture" pressed again, with the camera where the rule puts it, drew ' + drawn + ' frames');
        t.need(s.sameView(after.view, g.viewpoint()), 'pressed again, the camera went from ' + s.viewWords(after.view) + ' to ' + s.viewWords(g.viewpoint()));
        await t.idle('nine screws, after "Show in the picture" twice');
        return { before: s.viewWords(before.view), after: s.viewWords(after.view), stand: after.stand, rings: after.rings.map((ring) => ring.kind + ' ' + ring.r), drawnAgain: drawn };
      }, { slip: QTY_SLIP }),
      wait: 200,
      shot: 'fourth-12-nine-screws-after-show',
    },
    {
      name: 'the two heatsinks, "Show in the picture": both middles are in sight and the two marks stand apart; the line reads "part 1 of 2, the ... one"; pressed again, one frame',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__fourthKit();
        const g = window.__guide;
        const w = g.write;
        const row = w.rows().find((each) => each.pieces === 2 && /heatsink/i.test(each.text) && !w.marksOf(each.key).asked);
        if (!row) return t.skip('two pieces that read as one: steps-messy.xlsx has no settled row of two heatsinks'), null;
        const heading = await k.showRow(row.key);
        await k.press(heading.id.replace(/-title$/, '-show'), 300);
        await s.rest();
        const sides = g.markSides();
        const chosen = sides.find((side) => side.chosen);
        const rings = s.rings();
        const pieces = w.marksOf(row.key).pieces;
        t.need(!!chosen && chosen.plain === 2, 'the side taken shows ' + chosen?.plain + ' of the two heatsinks: ' + JSON.stringify(sides));
        // Of the sides that were counted in full and show both, the one taken shows the most of their own middles
        // (a marked neighbour in front of a middle counts as in front), and more sides were counted to find one.
        const both = sides.filter((side) => side.whole !== false && side.plain === 2);
        const most = Math.max(0, ...both.map((side) => side.middles ?? 0));
        t.need(!!chosen && chosen.middles !== undefined, 'the sides were not asked how many of the two heatsinks\' own middles are in sight: ' + JSON.stringify(sides));
        t.need(!!chosen && (chosen.middles ?? 0) === most, 'the side taken shows ' + chosen?.middles + ' of the two heatsinks\' own middles and another side that was counted shows ' + most);
        if (t.need(rings.length === 2, 'the two heatsinks carry ' + rings.length + ' marks')) {
          const apart = Math.hypot(rings[0].x - rings[1].x, rings[0].y - rings[1].y);
          if (most === 2) {
            // Asked of the picture itself: at the middle of each mark the camera sees that very heatsink first, not the other one.
            rings.forEach((ring) => {
              const mine = pieces.find((piece) => piece[0] === ring.id) ?? [];
              const seen = [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].map(([dx, dy]) => g.seenAt(ring.x + dx, ring.y + dy));
              t.need(seen.some((id) => id !== null && mine.includes(id)), 'at the mark of ' + ring.id + ' the camera sees ' + (seen[0] ?? 'nothing') + ' first: the two heatsinks stand one behind the other and read as one part');
            });
            t.need(apart >= 40 || !both.some((side) => side.middles === 2 && (side.apart ?? 0) >= 60), 'the two marks stand ' + Math.round(apart) + ' px apart, and a side that shows both middles has them ' + Math.round(Math.max(...both.map((side) => side.apart ?? 0))) + ' px apart');
          } else t.skip('two pieces that read as one: of the ' + sides.length + ' sides looked at (' + both.length + ' counted in full show both heatsinks), none shows both of their own middles: on the stand-in the two heatsinks are seen one behind the other from every side that shows both');
        }
        const said = s.marked();
        t.need(/^2 parts marked: .+\. On show: part 1 of 2, the (left|right|front|rear|top|bottom) one\./.test(said), 'the line under the card reads "' + said + '"');
        const view = g.viewpoint();
        const frames = g.frames();
        await k.press(heading.id.replace(/-title$/, '-show'), 60);
        await t.sleep(700);
        const drawn = g.frames() - frames;
        t.need(drawn <= 3 && s.sameView(view, g.viewpoint()), '"Show in the picture" pressed again on the heatsinks drew ' + drawn + ' frames (the camera ' + (s.sameView(view, g.viewpoint()) ? 'stayed' : 'moved') + ')');
        await t.idle('two heatsinks, after "Show in the picture" twice');
        return { said, view: s.view(), apart: rings.length === 2 ? Math.round(Math.hypot(rings[0].x - rings[1].x, rings[0].y - rings[1].y)) : null, sides: sides.map((side) => (side.whole === false ? '~' + side.plain : (side.chosen ? '[' : '') + side.plain + '/' + side.middles + '/' + Math.round(side.apart ?? 0) + (side.chosen ? ']' : ''))).join(' '), drawnAgain: drawn };
      }),
      wait: 200,
      shot: 'fourth-13-two-heatsinks-after-show',
    },
    {
      name: 'a cable (one piece), "Show in the picture" from a side that shows little of it: the camera does not stand back from it (from further back a cable is gone), and its mark is not a filled plate over what is in sight of it',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__fourthKit();
        const g = window.__guide;
        const w = g.write;
        const row = w.rows().find((each) => each.pieces === 1 && /fan cable/i.test(each.text) && !w.marksOf(each.key).asked);
        if (!row) return t.skip('a cable of which little shows: steps-messy.xlsx has no settled row "Fan cable"'), null;
        const heading = await k.showRow(row.key);
        // (The side from which the third check saw only specks of it.)
        g.lookFrom(-120, 50);
        await s.rest();
        heading.focus();
        await s.rest();
        const ids = w.marksOf(row.key).ids;
        const was = s.rings();
        const before = was.length === 1 ? s.areaSeen(ids, was[0].x, was[0].y) : 0;
        await k.press(heading.id.replace(/-title$/, '-show'), 300);
        await s.rest();
        const sides = g.markSides().filter((side) => side.whole !== false);
        const chosen = sides.find((side) => side.chosen);
        const rings = s.rings();
        if (!t.need(rings.length === 1, 'the cable carries ' + rings.length + ' marks')) return null;
        // Asked of the picture itself: how much of the cable is the first thing seen round its mark.
        const area = s.areaSeen(ids, rings[0].x, rings[0].y);
        t.need(area >= 100, 'after "Show in the picture" ' + area + ' px² of the cable are in sight round its mark (' + s.view().join('/') + '): a few specks');
        t.need(g.markStand().stoodBack === 1, 'the camera stood back ' + g.markStand().stoodBack + ' times from a cable');
        t.need(!(rings[0].kind === 'pin' && rings[0].filled), 'the cable is marked by a filled pin: a plate that covers what is in sight of it');
        await t.idle('a cable, after "Show in the picture"');
        return { view: s.view(), areaBefore: before, area, seen: chosen?.seen ?? null, sides: sides.length, mark: rings.map((ring) => ring.kind + (ring.filled ? ' filled' : ' hollow')) };
      }),
      wait: 200,
      shot: 'fourth-14-fan-cable-after-show',
    },
    {
      name: 'a row of several ready-built pieces, "Show in the picture" and "Next part": the plate with the number of the piece on show lies over no other mark',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__fourthKit();
        const g = window.__guide;
        const w = g.write;
        const row = w.rows().filter((each) => each.pieces > 1 && each.pieces <= 24 && each.parts > each.pieces && !each.numbered).sort((a, b) => b.pieces - a.pieces).find((each) => !w.marksOf(each.key).asked);
        if (!t.need(!!row, 'steps-messy.xlsx has no settled row of several ready-built pieces')) return null;
        const heading = await k.showRow(row.key);
        const p = heading.id.replace(/-title$/, '');
        await k.press(p + '-show', 300);
        await s.rest();
        const out = [];
        for (let n = 1; n <= Math.min(4, row.pieces); n++) {
          const rings = s.rings();
          const plate = s.plates().find((each) => each.now);
          const mine = rings.find((ring) => ring.now);
          if (t.need(!!plate && !!mine, 'part ' + n + ' on show: there is no number plate or no heavier mark')) {
            t.need(plate.text === String(n), 'part ' + n + ' on show: its plate reads "' + plate.text + '"');
            const over = rings.filter((ring) => ring !== mine && s.plateToMark(plate, ring) < 0);
            t.need(over.length === 0, 'part ' + n + ' on show: its number plate lies over the mark of ' + over.map((ring) => ring.id).join(', '));
            // It stands at its own mark, not away from it.
            t.need(s.plateToMark(plate, mine) <= 8, 'part ' + n + ' on show: its plate stands ' + Math.round(s.plateToMark(plate, mine)) + ' px from its mark');
            t.need(plate.left >= 0 && plate.right <= innerWidth && plate.top >= 0 && plate.bottom <= innerHeight, 'part ' + n + ' on show: its plate is outside the window');
            out.push(n + ': plate at ' + Math.round(plate.x) + ',' + Math.round(plate.y) + ', mark at ' + Math.round(mine.x) + ',' + Math.round(mine.y));
          }
          if (n < Math.min(4, row.pieces)) {
            await k.press(p + '-next', 300);
            await s.rest();
          }
        }
        const said = s.marked();
        t.need(/ On show: part \d+, [a-z][^.,]*\.( |$)/.test(said), 'the line under the card reads "' + said + '": the place of the part on show is not said as one place');
        return { row: row.text, plates: out, said };
      }),
      wait: 200,
      shot: 'fourth-15-number-plate-clear-of-other-marks',
    },
    {
      name: 'the machine is put together, "Show in the picture" on the nine screws, then blown apart again with the slider: when it has come to rest the camera goes to the screws once more, by the same rule; one stretch of drawing, then nothing',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__fourthKit();
        const g = window.__guide;
        const w = g.write;
        const row = sessionStorage.getItem('fourth:slip');
        const heading = await k.showRow(row);
        g.explode(0);
        await s.rest();
        await k.press(heading.id.replace(/-title$/, '-show'), 300);
        await s.rest();
        const closed = { view: g.viewpoint(), said: s.marked(), behind: w.marks().behind };
        if (!t.need(closed.behind > 0, 'with the machine closed no screw is behind other parts: nothing to put to the test')) return null;
        // The slider, to fully blown apart.
        g.explode(1);
        await s.rest();
        const apart = { view: g.viewpoint(), said: s.marked(), behind: w.marks().behind, rings: s.rings() };
        t.need(!s.sameView(closed.view, apart.view), 'after the machine was blown apart again the camera still stands where it stood for the closed machine (' + s.viewWords(apart.view) + ')');
        await t.idle('after the machine was blown apart again');
        // What "Show in the picture" gives now is what the author already sees: the press changes nothing.
        const frames = g.frames();
        await k.press(heading.id.replace(/-title$/, '-show'), 60);
        await s.rest();
        const shown = { view: g.viewpoint(), behind: w.marks().behind };
        t.need(s.sameView(apart.view, shown.view), 'after the slider came to rest the camera stood at ' + s.viewWords(apart.view) + '; "Show in the picture" then took it to ' + s.viewWords(shown.view) + ': it had not been framed by the same rule');
        t.need(apart.behind === shown.behind, apart.behind + ' screws were behind other parts after the slider came to rest, ' + shown.behind + ' after "Show in the picture"');
        const free = t.free();
        const cut = apart.rings.filter((ring) => ring.x - ring.r < free.left - 1 || ring.x + ring.r > free.right + 1 || ring.y - ring.r < free.top - 1 || ring.y + ring.r > free.bottom + 1);
        t.need(cut.length === 0, cut.length + ' marks are cut by the edge of the free area after the machine was blown apart again');
        return { closed: s.viewWords(closed.view) + ', ' + closed.behind + ' behind', apart: s.viewWords(apart.view) + ', ' + apart.behind + ' behind', said: apart.said, framesOnShowAgain: g.frames() - frames };
      }),
      wait: 200,
      shot: 'fourth-16-blown-apart-again',
    },
    size(320, 568),
    {
      name: 'a small phone (320 x 568), the 16 memory modules: each plate with a count stands nearer to its own mark than to any other, and no two plates lie on one another',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__fourthKit();
        const w = window.__guide.write;
        const row = w.rows().find((each) => w.marksOf(each.key).pieces.length === 16);
        if (!row) return t.skip('plates of marks that stand for several pieces: no row of steps-messy.xlsx marks 16 pieces'), null;
        await k.showRow(row.key);
        await s.rest();
        const rings = s.rings();
        const plates = s.plates();
        const counts = plates.filter((plate) => /^×\d+$/.test(plate.text));
        if (counts.length === 0) return t.skip('plates of marks that stand for several pieces: at 320 x 568 the 16 memory modules are not drawn as marks with counts'), { marks: rings.length };
        for (const plate of counts) {
          const mine = rings.find((ring) => ring.id === plate.id);
          if (!t.need(!!mine, 'the plate "' + plate.text + '" belongs to no mark')) continue;
          const own = s.plateToMark(plate, mine);
          const others = rings.filter((ring) => ring !== mine).map((ring) => s.plateToMark(plate, ring));
          t.need(others.every((other) => other > own + 2), 'the plate "' + plate.text + '" stands ' + Math.round(own) + ' px from its own mark and ' + Math.round(Math.min(...others)) + ' px from another: it is not plain which mark it belongs to');
          t.need(others.every((other) => other >= 0), 'the plate "' + plate.text + '" lies over another mark');
        }
        for (let a = 0; a < plates.length; a++) for (let b = a + 1; b < plates.length; b++) t.need(plates[a].right <= plates[b].left || plates[b].right <= plates[a].left || plates[a].bottom <= plates[b].top || plates[b].bottom <= plates[a].top, 'the plates "' + plates[a].text + '" and "' + plates[b].text + '" lie on one another');
        return { marks: rings.map((ring) => (ring.behind ? 'behind ' : '') + ring.kind + (ring.count > 1 ? ' ×' + ring.count : '') + ' at ' + Math.round(ring.x) + ',' + Math.round(ring.y)), plates: plates.map((plate) => plate.text + ' at ' + Math.round(plate.x) + ',' + Math.round(plate.y)), said: s.marked() };
      }),
      wait: 300,
      shot: 'fourth-17-small-phone-count-plates',
    },
    size(960, 540),
  ];

  // ---------------------------------------------------------------------------------------------
  // The stills of a torque question the design is judged by. They are taken in the run "write-stills-torque"
  // (tools/shots/write-steps.mjs puts them at its start), at the best quality, each state as an author
  // meets it: reached by real T presses, the value typed by real keys, nothing scrolled by the harness.
  // A step spreadsheet (the clean one of the fixtures) with two of its torques made unclear: a range
  // in in-lb ("5-7 in-lb": the text names one known unit), and a bare number under the heading
  // "Torque" ("0.6": the text names no unit, so the author has to choose it).
  // ---------------------------------------------------------------------------------------------
  const NO_UNIT = '0.6';
  const NO_UNIT_SAID = 'The torque "0.6" has no unit';
  const sheetSource = read('steps-clean.csv');
  const sheet = sheetSource.replace('Screw bag B,,0.6 Nm,', 'Screw bag B,,' + RANGE + ',').replace('Screw bag A,,0.6 Nm,', 'Screw bag A,,' + NO_UNIT + ',');
  const sheetReady = sheet.includes('Screw bag B,,' + RANGE + ',') && sheet.includes('Screw bag A,,' + NO_UNIT + ',');
  const openSheet = {
    name: 'design stills: a step spreadsheet whose torques are "' + RANGE + '" and a bare "' + NO_UNIT + '" under the heading "Torque" is opened; "Continue": the review opens',
    eval: jw(async () => {
      const t = await window.__setup();
      const k = await window.__writeKit();
      const s = await window.__fourthKit();
      const w = window.__guide.write;
      await k.wait(() => w.screen() === 'start', 'the start screen');
      const bytes = new TextEncoder().encode(window.__values.text);
      let binary = '';
      for (const byte of bytes) binary += String.fromCharCode(byte);
      await w.open('steps.csv', btoa(binary));
      const state = await s.toReview();
      await s.rest();
      return { state, torqueQuestions: w.answers().filter((each) => each.code === 'STEP_TORQUE').map((each) => each.message + ' [unit: ' + (each.unit ?? 'none') + ']') };
    }, { text: sheet }),
    wait: 300,
  };
  /** Straight after T landed on the question that quotes `quoted`: what the card shows of it, and the still. Nothing is pressed or scrolled here. */
  const stillLanded = (quoted, name) => ({
    name: 'design still: ' + name + ' (straight after T landed; nothing touched)',
    eval: jw(async () => {
      const t = await window.__setup();
      const s = await window.__fourthKit();
      const item = s.item();
      if (!t.need(!!item && s.clean(item.sentence?.innerText).includes(window.__values.quoted), 'T did not reach the question about "' + window.__values.quoted + '": the keyboard is on ' + s.on())) return null;
      await t.sleep(300);
      await t.settle(8000, 500);
      const top = s.onTop('design still, the question about "' + window.__values.quoted + '" as T landed (' + innerWidth + ' x ' + innerHeight + ')');
      window.__fourth = { ...(window.__fourth ?? {}), prefix: item.prefix };
      const answer = s.torqueAnswer(item.prefix);
      return { sentence: s.clean(item.sentence.innerText), ...top, list: answer.chosen, hint: answer.hint, useThis: answer.off ? 'not available: "' + answer.why + '"' : 'available', tells: answer.tells, keyboardOn: s.on(), window: [innerWidth, innerHeight], view: s.view() };
    }, { quoted }),
    wait: 300,
    shot: name,
  });
  /** Tab to the value field and the digits typed, by real keys; the still shows what the page says will be written (or why "Use this" has nothing to do). */
  const stillTyped = (digits, name) => ({
    name: 'design still: ' + name + ' (Tab to the field, ' + digits.join('') + ' typed: real keys)',
    eval: jw(async () => {
      const s = await window.__fourthKit();
      return { keyboardOn: s.on() };
    }),
    keys: jw(async () => {
      const k = await window.__writeKit();
      return [...k.to(window.__fourth.prefix + '-torque'), ...window.__values.digits];
    }, { digits }),
    wait: 400,
    shot: name,
  });
  /** What the page says with the value typed; then, when `press`, Tab to "Use this" and Enter by real keys: the still shows the line after the press. */
  const stillPressed = (name, press) => ({
    name: 'design still: ' + name + (press ? ' (what the page said before the press; then Tab to "Use this" and Enter: real keys)' : ' (what the page says with the value typed)'),
    eval: jw(async () => {
      const u = await window.__walkUi();
      const s = await window.__fourthKit();
      const answer = s.torqueAnswer(window.__fourth.prefix);
      const tells = answer.button ? document.getElementById(answer.button.id + '-tells') : null;
      const why = answer.button ? document.getElementById(answer.button.id + '-why') : null;
      return { field: answer.value, list: answer.chosen, useThis: answer.off ? 'not available: "' + answer.why + '"' : 'available', tells: answer.tells, tellsInView: tells && answer.tells ? (u.unseen(tells) ?? 'in view') : 'nothing said', whyInView: why && answer.why ? (u.unseen(why) ?? 'in view') : 'nothing said', keyboardOn: s.on() };
    }),
    ...(press
      ? {
          keys: jw(async () => {
            const k = await window.__writeKit();
            const s = await window.__fourthKit();
            return [...k.to(s.torqueAnswer(window.__fourth.prefix).button.id), 'Enter'];
          }),
          wait: 500,
          shot: name,
        }
      : {}),
  });
  const stillAfter = {
    name: 'design stills: after the press, what the page said and shows (nothing scrolled by the harness)',
    eval: jw(async () => {
      const u = await window.__walkUi();
      const s = await window.__fourthKit();
      const w = window.__guide.write;
      const line = document.getElementById('step-said');
      return { said: w.said().at(-1) ?? '', line: s.clean(line?.innerText), lineInView: line ? (u.unseen(line) ?? 'in view') : 'no line', keyboardOn: s.on(), torques: w.draft().steps.map((step) => step.torque).filter((torque) => torque.length > 0) };
    }),
  };
  const designStills = sheetReady
    ? [
        ...fresh('?q=high#/g/GUIDE/write', 'a fresh visit for the design stills of the torque questions'),
        ready,
        openSheet,
        want(RANGE, 'design stills, the range "' + RANGE + '"'),
        ...tToWanted(),
        stillLanded(RANGE, 'design-30-torque-range-in-lb-after-t-lands'),
        stillTyped(['6'], 'design-31-torque-range-in-lb-number-typed'),
        stillPressed('design-32-torque-range-in-lb-after-the-press', true),
        stillAfter,
        want(NO_UNIT_SAID, 'design stills, the torque "' + NO_UNIT + '" with no unit'),
        ...tToWanted(),
        stillLanded(NO_UNIT_SAID, 'design-33-torque-no-unit-after-t-lands'),
        stillTyped(['0', '.', '6'], 'design-34-torque-no-unit-number-typed'),
        stillPressed('design-34-torque-no-unit-number-typed', false),
        // The same on a small phone (320 x 568), in a visit of its own: nothing is answered yet there.
        ...fresh('?q=high#/g/GUIDE/write', 'a fresh visit for the design stills of the torque questions on a small phone'),
        size(320, 568),
        ready,
        openSheet,
        want(RANGE, 'design stills on a small phone, the range "' + RANGE + '"'),
        ...tToWanted(),
        stillLanded(RANGE, 'design-small-phone-30-torque-range-in-lb-after-t-lands'),
        stillTyped(['6'], 'design-small-phone-31-torque-range-in-lb-number-typed'),
        stillPressed('design-small-phone-31-torque-range-in-lb-number-typed', false),
        want(NO_UNIT_SAID, 'design stills on a small phone, the torque "' + NO_UNIT + '" with no unit'),
        ...tToWanted(),
        stillLanded(NO_UNIT_SAID, 'design-small-phone-33-torque-no-unit-after-t-lands'),
        stillTyped(['0', '.', '6'], 'design-small-phone-34-torque-no-unit-number-typed'),
        stillPressed('design-small-phone-34-torque-no-unit-number-typed', false),
        size(960, 540),
      ]
    : [{ name: 'design stills of the torque questions', eval: js(async () => { throw new Error('the two torques of fixtures/.../steps-clean.csv could not be made unclear (its rows have changed): no stills of the torque questions'); }) }];

  // Two runs, each well inside the runner's time limit: the answers and the card (write-fourth), and the picture (write-fourth-picture).
  // `designStills` is not a run of its own: write-steps.mjs puts it at the start of "write-stills-torque".
  return { 'write-fourth': [...torque, { name: 'verdict', eval: js(verdict) }], 'write-fourth-picture': [...picture, { name: 'verdict', eval: js(verdict) }], designStills };
}
