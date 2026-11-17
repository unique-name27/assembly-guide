// Step lists for what the second check of "Write the steps" still found (they use the helpers of
// tools/shots/write-steps.mjs, which hands them over: see writeRuns there).
//
//   write-second   960 x 540 unless a step says otherwise, low tier. One promise after the other:
//                  - entered from More while a step of the walkthrough is on, the address ends in
//                    "/write" and stays so; "Back to the model" leaves, with the keyboard on something
//                    that is in view, from the start screen, from the review with a draft open, and on
//                    a phone;
//                  - a marked piece whose middle is behind another part has a dashed mark, and only
//                    such a piece (what the camera sees first at the middle of every mark is asked of the
//                    picture itself); the sentence says how many there are; "Show in the picture" from a
//                    side that hides most of a row's pieces takes the side that shows the most;
//                  - no ring is wider than 48 px, and the sentence speaks of marks, not of rings;
//                  - "Part 2 of 8": the piece on show has the heavier ring and its number, the page says
//                    where it is, and "Previous part" from part 2 shows part 1 alone;
//                  - a parts-list draft: "Steps", the lists of steps to move to, "To do" and "Finish"
//                    name a step that has no instruction by its first row, no two alike; "To do" draws
//                    together what repeats from step to step; "Steps" writes "Needs you: 1" as a card does;
//                  - a tie between two parts of one name says what tells them apart, in the sentence and
//                    on its answers; a line of "To do" does not say its subject twice;
//                  - "Finish", ready: the keyboard starts on "Save the finished guide";
//                  - the title that rests at the top of the card shows no cut line under it, and goes
//                    back into its place once the card is scrolled by hand;
//                  - "What we found": the choice of one is drawn as circles; a column that says "Please
//                    check" stands in a block of its own under the summary, met with the title in view;
//                  - on a phone the picture keeps about 200 px while "Choose the part" or "Which ones"
//                    is open, with the middle of every mark inside it; wherever T lands, the lines of the
//                    file, the question and every answer are in view;
//                  - in a window that is not tall the head of the review says "Write the steps" and
//                    that the draft is kept, beside the state, and the card keeps its room.
//
// Nothing expected is a count typed in by hand: the numbers come from the draft and the page; the
// sentences are typed here from the rules that word them.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The seeded quantity slip of steps-messy.xlsx, as the page words it (specification 1.12). */
const QTY_SLIP = 'Your file says 8. In the model, 9 of these hold down the mainboard.';
/** A sheet with a column the tool cannot be sure of: with an instruction and a part name, "Description" could be either. */
const UNSURE_CSV = 'Step,Instruction,Part name,Description,Quantity\n1,Fit the mainboard,Mainboard,The big board,1\n2,Close the lid,Lid,The top cover,1\n';
/** No ring among several marks is wider than this (its radius, CSS pixels): src/ui/write/rings.ts. */
const RING_MOST = 48;

// ---------------------------------------------------------------------------------------------
// Helpers installed in the page beside the others (window.__setup, window.__walkUi, window.__writeKit).
// ---------------------------------------------------------------------------------------------
const secondKit = async () => {
  if (window.__sk) return window.__sk;
  const t = await window.__setup();
  const u = await window.__walkUi();
  const k = await window.__writeKit();
  const g = window.__guide;
  const w = g.write;
  const s = {};
  s.clean = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  s.card = () => document.getElementById('write-card');
  s.marked = () => s.clean(document.getElementById('write-marked')?.innerText).replace(/^◯\s*/, '');
  s.b64 = (text) => {
    const bytes = new TextEncoder().encode(text);
    let out = '';
    for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(out);
  };
  s.needSeen = (label, ids) => {
    for (const id of ids) {
      const element = document.getElementById(id);
      const fault = element ? u.unseen(element) : 'not in the page';
      t.need(fault === null, label + ': #' + id + ' is ' + fault);
    }
  };
  // "Continue" on "What we found" (pressed as a person would), and the review is there.
  s.toReview = async () => {
    await k.wait(() => w.screen() === 'found', '"What we found"', 20000);
    await t.sleep(200);
    await k.press('found-continue', 300);
    await k.wait(() => w.screen() === 'review', 'the review', 20000);
    await w.settled();
    return w.state();
  };
  // The picture has come to rest, and the look at what is behind what (which waits a moment after it) is over.
  s.rest = async () => {
    await t.settle(8000, 500);
    await t.sleep(350);
  };
  // The marks that are drawn: their piece, middle, radius, whether they are drawn dashed (as "behind"), heavier (as "on show"), and how.
  s.rings = () => {
    const root = document.getElementById('mark-rings');
    if (!root || root.hidden) return [];
    return [...root.querySelectorAll('g[data-ring]')]
      .filter((group) => group.style.display !== 'none')
      .map((group) => {
        const ring = group.querySelector('.marker-ring');
        const style = getComputedStyle(ring);
        return {
          id: group.dataset.part,
          kind: group.dataset.kind,
          x: Number(ring.getAttribute('cx')),
          y: Number(ring.getAttribute('cy')),
          r: Number(ring.getAttribute('r')),
          // (Pieces that stand closer together than a mark is wide share one mark, which says how many it stands for.)
          count: Number(group.dataset.count ?? 1),
          behind: group.dataset.behind === 'true',
          now: group.dataset.now === 'true',
          dashed: style.strokeDasharray !== 'none' && style.strokeDasharray !== '',
          width: parseFloat(style.strokeWidth),
        };
      });
  };
  // The numbers beside the marks (not the count beside the one mark of a group).
  s.tags = () =>
    [...document.querySelectorAll('#mark-rings span[data-ring-number]')]
      .filter((tag) => !tag.hidden && !document.getElementById('mark-rings').hidden && (tag.dataset.count ?? '') === '')
      .map((tag) => ({ id: tag.dataset.part, text: s.clean(tag.textContent), now: tag.dataset.now === 'true', height: tag.getBoundingClientRect().height }));
  // For each mark: is the part the camera sees first at its middle one of the marked parts (the piece itself, or a neighbour
  // of the same row)? Asked of the picture itself: a line of sight through that point. A mark that sits on a part that is
  // not marked would seem to say the piece is in that part.
  s.sightOf = (rings, pieces) => {
    const marked = new Set(pieces.flat());
    return rings.map((ring) => {
      const seen = g.seenAt(ring.x, ring.y);
      return { ...ring, seen, inSight: seen !== null && marked.has(seen) };
    });
  };
  // What the sentence must say about the marks that are dashed: nothing, or how many are behind other parts; and, where the
  // camera went to them and found no side that shows them, that the parts in front of them are drawn faint (`faint`).
  // (`marks`: how many dashed marks are drawn for them. Pieces that stand closer together than a mark is wide share one mark with
  // their count beside it, and the sentence counts the marks as they are drawn; left out: one mark each.)
  s.behindWords = (behind, pieces, ringsMost = 24, faint = false, marks = behind) => {
    if (behind === 0) return '';
    const tail = faint ? ' The parts in front of ' + (behind === 1 ? 'it' : 'them') + ' are drawn faint.' : '';
    if (pieces === 1) return ' It is behind other parts (a dashed mark).' + tail;
    const drawn = marks >= 1 && marks < behind ? (marks === 1 ? 'one dashed mark, with ×' + behind + ' beside it' : marks + ' dashed marks, with counts beside them') : behind === 1 ? 'a dashed mark' : 'dashed marks';
    if (behind >= Math.min(pieces, ringsMost) && pieces <= ringsMost) return ' ' + (pieces === 2 ? 'Both' : 'All ' + pieces) + ' are behind other parts (' + drawn + ').' + tail;
    return ' ' + behind + (pieces > ringsMost ? ' of those' : '') + (behind === 1 ? ' is' : ' are') + ' behind other parts (' + drawn + ').' + tail;
  };
  // A dashed mark is on a piece whose middle is behind another part, and on no other piece; the sentence says how many.
  s.dashedRight = (label, pieces, { solidPieces = false } = {}) => {
    const rings = s.sightOf(s.rings(), pieces);
    for (const ring of rings) {
      t.need(ring.dashed === ring.behind, label + ': the mark of ' + ring.id + ' is ' + (ring.behind ? '' : 'not ') + 'told as behind and is drawn ' + (ring.dashed ? 'dashed' : 'solid'));
      // A dashed mark never stands where the camera sees a marked part. (The one mark of a group stands between its pieces, not on one of them.)
      if (ring.behind && ring.count === 1) t.need(!ring.inSight, label + ': the mark of ' + ring.id + ' is dashed, and what is seen at its middle is a marked part (' + ring.seen + ')');
      // (For small solid pieces, such as screws, the other way round holds too: what is seen at the middle of a solid mark is the piece.)
      else if (!ring.behind && ring.count === 1 && solidPieces) t.need(ring.inSight, label + ': the mark of ' + ring.id + ' is solid, and at its middle the camera sees ' + (ring.seen ?? 'nothing') + ' first, which is not marked');
      // (A dashed mark is small, whatever the size of the piece: a ring round its outline would be drawn on the part in front.)
      if (ring.behind) t.need(ring.r <= 18.5, label + ': the dashed mark of ' + ring.id + ' is a ' + ring.kind + ' of ' + ring.r + ' px');
    }
    // (Counted by the pieces the dashed marks stand for.)
    const behind = rings.filter((ring) => ring.behind).reduce((sum, ring) => sum + ring.count, 0);
    t.need(w.marks().behind === behind, label + ': the dashed marks stand for ' + behind + ' pieces and the page counts ' + w.marks().behind + ' behind other parts');
    const said = s.marked();
    const tail = s.behindWords(behind, pieces.length, 24, w.marks().faint === true, rings.filter((ring) => ring.behind).length);
    if (behind > 0) t.need(said.endsWith(tail.trim()), label + ': ' + behind + ' of ' + pieces.length + ' marks are dashed and the sentence reads "' + said + '"');
    else t.need(!/behind other parts/.test(said), label + ': no mark is dashed and the sentence reads "' + said + '"');
    return { marks: rings.length, behind, inSight: rings.filter((ring) => ring.inSight).length, said };
  };
  // Where the keyboard is, as the id of what has it.
  s.on = () => u.focusName();
  // The keys that take the keyboard to a control and press it.
  s.keysTo = (id) => [...k.to(id), 'Enter'];
  window.__sk = s;
  return s;
};

export function secondRuns({ js, jw: jwBase, verdict, fresh, ready, file, fixtures }) {
  const KIT = `window.__secondKit = window.__secondKit || (${secondKit.toString()});`;
  const jw = (fn, values) => KIT + ' ' + jwBase(fn, values);
  const read = (name) => readFileSync(join(fixtures, name), 'utf8');
  const MESSY = file('steps-messy.xlsx');
  const messyDecisions = JSON.parse(read('expected/steps-messy.decisions.json'));
  const chooseMessy = { name: 'the harness puts steps-messy.xlsx into the file control', files: { selector: '#write-file', paths: [MESSY] }, wait: 600 };
  const toReview = {
    name: '"Continue": the review opens',
    eval: jw(async () => {
      const s = await window.__secondKit();
      return s.toReview();
    }),
  };
  const size = (width, height) => ({ name: `the window is ${width} x ${height}`, size: [width, height], wait: 600 });

  // ---- R1: entered from More while a step is on ----
  /** A step of the walkthrough is on, by its link; then More, and the way in, by real keys. */
  const stepOn = (n, label) => [
    {
      name: label + ': step ' + n + ' of the walkthrough is on (by its link)',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const g = window.__guide;
        location.hash = '#/g/' + t.picks.guide + '?s=' + window.__values.n;
        await g.walk.ready;
        await k.wait(() => g.walk.player().mode === 'build' && g.walk.player().n === window.__values.n, 'step ' + window.__values.n + ' on screen');
        await g.walk.settled();
        return { address: location.hash, player: g.walk.player() };
      }, { n }),
    },
    {
      name: label + ': Tab to "More" (or "Menu"), Enter',
      keys: jw(async () => {
        const s = await window.__secondKit();
        return s.keysTo('more-open');
      }),
      wait: 500,
    },
    {
      name: label + ': in it, Tab to "Write or change the steps", Enter',
      keys: jw(async () => {
        const t = await window.__setup();
        const s = await window.__secondKit();
        if (!t.need(document.querySelector('dialog[open]')?.id === 'more-dialog', 'Enter on "More" opened ' + (document.querySelector('dialog[open]')?.id ?? 'nothing'))) return [];
        return s.keysTo('write-open');
      }),
      wait: 1500,
    },
  ];
  /** The mode is on, and its address is that of "Write the steps": at once, and still a moment later. */
  const inWriting = (label) => ({
    name: label + ': "Write the steps" is on, and the address ends in "/write" and stays so',
    eval: jw(async () => {
      const t = await window.__setup();
      const u = await window.__walkUi();
      const k = await window.__writeKit();
      const w = window.__guide.write;
      const label = window.__values.label;
      const want = '#/g/' + t.picks.guide + '/write';
      await k.wait(() => w.screen() === 'start' || w.screen() === 'review', label + ': "Write the steps"', 20000);
      t.need(document.documentElement.dataset.mode === 'write', label + ': the page is in "' + document.documentElement.dataset.mode + '"');
      const first = location.hash;
      t.need(first === want, label + ': the address is ' + first + ' as the mode opens, not ' + want);
      await t.settle(8000, 500);
      await t.sleep(1200);
      t.need(location.hash === want, label + ': a moment later the address is ' + location.hash + ', not ' + want);
      t.need(window.__guide.walk.player().mode === 'look', label + ': the walkthrough is still on');
      u.keyboard(label + ', as the mode opens');
      return { screen: w.screen(), address: location.hash, on: u.focusName() };
    }, { label }),
  });
  /** After "Back to the model": Look around, its own address, the keyboard on something that is in view. `way`: the id it must be on, when the page has the way in. */
  const leftIt = (label, { way = true } = {}) => ({
    name: label + ': "Back to the model" left the mode: "Look around", the guide\'s own address, the keyboard on something in view',
    eval: jw(async () => {
      const t = await window.__setup();
      const u = await window.__walkUi();
      const k = await window.__writeKit();
      const w = window.__guide.write;
      const label = window.__values.label;
      await k.wait(() => w.screen() === 'off' && document.documentElement.dataset.mode === 'look', label + ': "Look around" after "Back to the model"', 6000);
      await t.settle(8000, 500);
      t.need(location.hash === '#/g/' + t.picks.guide, label + ': after "Back to the model" the address is ' + location.hash);
      t.need(!document.querySelector('dialog[open]'), label + ': a dialog is still open');
      const on = u.keyboard(label + ', after "Back to the model"');
      if (window.__values.way) t.need(on === 'write-open', label + ': the keyboard is on ' + on + ', not on the button that leads back in');
      const said = (document.getElementById('guide-live')?.textContent ?? '').trim();
      t.need(said === 'Look around.', label + ': the page said "' + said + '"');
      return { on, said, address: location.hash };
    }, { label, way }),
  });

  const run = [
    ...fresh('?q=low#/g/GUIDE', 'a fresh visit: no draft kept; "Look around"'),
    {
      name: 'the page is up; the writing tools are loaded (set-up), and "now" is fixed',
      eval: jw(async () => {
        const t = await window.__setup();
        const g = window.__guide;
        await g.ready;
        await g.walk.ready;
        await t.settle(12000, 600);
        return { mode: document.documentElement.dataset.mode };
      }),
    },
    ...stepOn(2, 'from a step'),
    inWriting('from a step'),
    {
      name: 'from a step, the start screen: Tab to "Back to the model", Enter',
      keys: jw(async () => {
        const s = await window.__secondKit();
        return s.keysTo('write-leave');
      }),
      wait: 1200,
      shot: 'second-01-left-from-a-step',
    },
    leftIt('from a step, the start screen'),

    // The same with a draft open: "Back to the model" is in More there.
    ...stepOn(3, 'from a step, with a draft'),
    inWriting('from a step, with a draft'),
    {
      name: 'from a step, with a draft: the example step spreadsheet is opened and "Continue" pressed; the address still ends in "/write"',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__secondKit();
        const w = window.__guide.write;
        await w.ready();
        await k.press('write-sample-steps', 400);
        const state = await s.toReview();
        t.need(location.hash === '#/g/' + t.picks.guide + '/write', 'with a draft open the address is ' + location.hash);
        document.getElementById('card-title').focus();
        return state;
      }),
    },
    {
      name: 'from a step, with a draft: Tab to "More", Enter',
      keys: jw(async () => {
        const s = await window.__secondKit();
        return s.keysTo('write-more');
      }),
      wait: 500,
    },
    {
      name: 'from a step, with a draft: in it, Tab to "Back to the model", Enter',
      keys: jw(async () => {
        const t = await window.__setup();
        const s = await window.__secondKit();
        if (!t.need(document.querySelector('dialog[open]')?.id === 'write-more-dialog', '"More" of the mode did not open')) return [];
        return s.keysTo('write-leave');
      }),
      wait: 1200,
    },
    leftIt('from a step, with a draft open'),

    // On a phone the way in is in the steps' own "Menu", and "Look around" has no button that leads back in.
    size(375, 812),
    ...stepOn(2, 'from a step, on a phone'),
    inWriting('from a step, on a phone'),
    {
      name: 'from a step, on a phone: the draft is back; Tab to "Menu", Enter',
      keys: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__secondKit();
        const w = window.__guide.write;
        // (The draft this tab had open comes back on the card it was on.)
        await k.wait(() => w.screen() === 'review', 'the draft of this tab');
        await t.settle(6000, 400);
        return s.keysTo('write-menu');
      }),
      wait: 500,
    },
    {
      name: 'from a step, on a phone: in it, Tab to "Back to the model", Enter',
      keys: jw(async () => {
        const t = await window.__setup();
        const s = await window.__secondKit();
        if (!t.need(document.querySelector('dialog[open]')?.id === 'write-more-dialog', '"Menu" of the mode did not open')) return [];
        return s.keysTo('write-leave');
      }),
      wait: 1200,
      shot: 'second-02-left-on-a-phone',
    },
    leftIt('from a step, on a phone', { way: false }),
    size(960, 540),

    // ---- the messy step sheet: the picture ----
    ...fresh('?q=low#/g/GUIDE/write', 'the messy step sheet: a fresh visit, straight into "Write the steps"'),
    ready,
    chooseMessy,
    {
      name: '"What we found": the choice of one ("This file is") is drawn as circles with a dot, the tick box under it as a square',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        await k.wait(() => w.screen() === 'found', '"What we found"');
        await t.sleep(300);
        const radios = ['found-kind-steps', 'found-kind-bom'].map((id) => document.getElementById(id));
        const out = [];
        for (const radio of radios) {
          if (!t.need(!!radio && radio.type === 'radio', 'there is no choice of one on "What we found"')) continue;
          const style = getComputedStyle(radio);
          const box = radio.getBoundingClientRect();
          const round = parseFloat(style.borderTopLeftRadius) >= (style.borderTopLeftRadius.endsWith('%') ? 50 : box.width / 2 - 0.5);
          t.need(round, '#' + radio.id + ' is drawn with corners of ' + style.borderTopLeftRadius + ' on a box ' + Math.round(box.width) + ' px wide: not a circle');
          const dot = getComputedStyle(radio, '::before');
          const dotRound = parseFloat(dot.borderTopLeftRadius) >= (dot.borderTopLeftRadius.endsWith('%') ? 50 : parseFloat(dot.width) / 2 - 0.5);
          t.need(dotRound && Math.abs(parseFloat(dot.width) - parseFloat(dot.height)) < 0.6, 'the mark inside #' + radio.id + ' is ' + dot.width + ' x ' + dot.height + ' with corners of ' + dot.borderTopLeftRadius + ': not a dot');
          t.need((dot.visibility === 'visible') === radio.checked, '#' + radio.id + ' is ' + (radio.checked ? '' : 'not ') + 'chosen and its dot is ' + dot.visibility);
          out.push({ id: radio.id, corners: style.borderTopLeftRadius, dot: dot.width, chosen: radio.checked });
        }
        const tick = document.getElementById('found-hidden');
        if (tick) t.need(parseFloat(getComputedStyle(tick).borderTopLeftRadius) < 8 && !getComputedStyle(tick).borderTopLeftRadius.endsWith('%'), 'the tick box under it is drawn round too');
        else t.skip('the tick box "Read the hidden rows too" beside the choice of one: steps-messy.xlsx shows none');
        return out;
      }),
      wait: 200,
      shot: 'second-03-found-circles',
    },
    toReview,
    {
      name: 'the review at 960 x 540: one soft line says "Write the steps" and that the draft is kept, beside the state; the card keeps its room',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const s = await window.__secondKit();
        const label = 'review (' + innerWidth + ' x ' + innerHeight + ')';
        document.getElementById('card-title').focus();
        await t.sleep(200);
        const line = document.getElementById('write-short');
        if (!t.need(!!line && u.unseen(line) === null, label + ': the line that says which mode this is and where the draft is kept is ' + (line ? u.unseen(line) : 'not in the page'))) return null;
        t.need(s.clean(line.innerText) === 'Write the steps · draft kept in this browser', label + ': the line reads "' + s.clean(line.innerText) + '"');
        const state = document.getElementById('write-state');
        t.need(u.unseen(state) === null, label + ': the state is ' + u.unseen(state));
        const a = line.getBoundingClientRect();
        const b = state.getBoundingClientRect();
        t.need(b.top < a.bottom && b.bottom > a.top && b.left >= a.right - 1, label + ': the state does not stand beside the line, on its row (the line ' + Math.round(a.top) + ' to ' + Math.round(a.bottom) + ', ends at x ' + Math.round(a.right) + '; the state ' + Math.round(b.top) + ' to ' + Math.round(b.bottom) + ', starts at x ' + Math.round(b.left) + ')');
        s.needSeen(label, ['write-steps', 'write-todo', 'write-preview', 'write-undo', 'write-finish', 'write-more']);
        const head = document.querySelector('.write-panel .w-head').getBoundingClientRect().height;
        const card = s.card().getBoundingClientRect().height;
        const panel = document.querySelector('.write-panel').getBoundingClientRect().height;
        t.need(card >= panel * 0.6, label + ': the card has ' + Math.round(card) + ' px of the panel\'s ' + Math.round(panel) + ' (the head ' + Math.round(head) + ')');
        await k.state(label);
        return { head: Math.round(head), card: Math.round(card), panel: Math.round(panel), line: s.clean(line.innerText) };
      }),
      wait: 200,
      shot: 'second-04-review-head',
    },
    size(960, 720),
    {
      name: 'the review at 960 x 720: the head has its name and its line about the draft, and the soft line is not drawn',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__secondKit();
        await t.sleep(300);
        t.need(!t.shown(document.getElementById('write-short')), 'in a tall window the soft line is drawn as well as the name and the line about the draft');
        s.needSeen('review (960 x 720)', ['write-title', 'write-saved', 'write-state']);
        return { title: s.clean(document.getElementById('write-title').innerText) };
      }),
    },
    size(960, 540),

    {
      name: '"Next thing that needs you" until the keyboard is on the row "Your file says 8 ... 9 of these hold down the mainboard": a mark is dashed where the screw is behind another part, and only there; the sentence says how many',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__secondKit();
        const g = window.__guide;
        const w = g.write;
        const question = w.questions().find((each) => each.message === window.__values.slip);
        if (!t.need(!!question, 'the seeded quantity slip is not among the open items')) return null;
        window.__slipRow = question.row;
        await k.goCard(0);
        document.getElementById('card-title').focus();
        const onRow = () => document.activeElement?.closest?.('.w-rowblock')?.dataset.row === question.row;
        for (let n = 0; n < 40 && !onRow(); n++) await k.press('write-needs', 350);
        if (!t.need(onRow(), '"Next thing that needs you" did not reach the row of the 9 screws')) return null;
        await s.rest();
        const marks = w.marksOf(question.row);
        t.need(marks.pieces.length === 9, 'the row marks ' + marks.pieces.length + ' pieces, not the 9 screws');
        t.need(s.rings().length === 9, s.rings().length + ' of the 9 screws have a mark on the canvas');
        const out = s.dashedRight('9 screws, as "Next thing that needs you" lands on them', marks.pieces, { solidPieces: true });
        await t.idle('9 screws marked');
        return { ...out, sides: g.markSides() };
      }, { slip: QTY_SLIP }),
      wait: 200,
      shot: 'second-05-landed-on-the-screws',
    },
    {
      name: 'the same row seen from the side that hides the most of the 9: the marks of those are dashed, and the sentence counts them',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__secondKit();
        const g = window.__guide;
        const w = g.write;
        const marks = w.marksOf(window.__slipRow);
        // A few places to stand: low in front, low at the rear, low at each side and at the corners. The one from which the fewest screws are in plain sight is kept.
        let worst = null;
        for (const [turn, tilt] of [[0, 14], [180, 14], [90, 12], [-90, 12], [45, 10], [-45, 10], [135, 10], [-135, 10]]) {
          g.lookFrom(turn, tilt);
          await s.rest();
          const rings = s.sightOf(s.rings(), marks.pieces);
          const inSight = rings.filter((ring) => ring.inSight).length;
          if (rings.length === 9 && (worst === null || inSight < worst.inSight)) worst = { turn, tilt, inSight };
        }
        if (!t.need(worst !== null, 'from none of eight places are all 9 screws on the canvas')) return null;
        g.lookFrom(worst.turn, worst.tilt);
        await s.rest();
        const out = s.dashedRight('9 screws, from the side that hides the most', marks.pieces, { solidPieces: true });
        t.need(out.behind >= 5, 'from the side that hides the most of them, ' + out.behind + ' of the 9 screws are told as behind another part');
        window.__worst = { ...worst, behind: out.behind };
        await t.idle('9 screws marked, most of them dashed');
        return { ...out, from: worst };
      }),
      wait: 200,
      shot: 'second-06-most-are-behind',
    },
    {
      name: '"Show in the picture" on that row, from that side: the camera takes the side that shows the most of the 9; more of them are in plain sight than before, and the dashed marks and the sentence follow',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__secondKit();
        const g = window.__guide;
        const w = g.write;
        const row = window.__slipRow;
        const marks = w.marksOf(row);
        const before = s.sightOf(s.rings(), marks.pieces).filter((ring) => ring.inSight).length;
        const block = document.querySelector('[data-row="' + CSS.escape(row) + '"]');
        const show = block.querySelector('button[id$="-show"]');
        await k.press(show.id, 300);
        await s.rest();
        const out = s.dashedRight('9 screws, after "Show in the picture"', marks.pieces, { solidPieces: true });
        const sides = g.markSides();
        t.need(sides.length > 1, 'going to the 9 screws from a side that hides most of them, the camera tried ' + sides.length + ' side(s)');
        const chosen = sides.find((side) => side.chosen);
        // The side with the most in plain sight: of those that were counted in full, and no fewer than any other shows at a
        // quick look. (The rule of the third round: the most pieces, the author's own side winning ties; how much stands in
        // front is then a matter of how far back the camera stands.)
        const most = Math.max(...sides.map((side) => side.plain));
        t.need(!!chosen && chosen.plain === most, 'the side taken shows ' + chosen?.plain + ' of the 9 and another shows ' + most + ': ' + JSON.stringify(sides));
        t.need(!!chosen && chosen.plain > (sides[0]?.plain ?? 9), 'the camera stayed on a side that shows ' + sides[0]?.plain + ' of the 9 although another shows ' + most);
        t.need(out.inSight > before, 'after "Show in the picture" ' + out.inSight + ' of the 9 screws are in plain sight (' + before + ' before)');
        // What stands in front of all nine does not fill the picture from where the camera then stands.
        const stand = g.markStand();
        t.need(stand.frontThen < 0.34, 'from where the camera stands ' + Math.round(stand.frontThen * 100) + '% of the free area shows parts that stand in front of all nine (' + JSON.stringify(stand) + ')');
        // Every mark has its middle inside the free area.
        const free = t.free();
        const out2 = s.rings().filter((ring) => ring.x < free.left || ring.x > free.right || ring.y < free.top || ring.y > free.bottom);
        t.need(s.rings().length === 9 && out2.length === 0, out2.length + ' of ' + s.rings().length + ' marks have their middle outside the free area after "Show in the picture"');
        await t.idle('after "Show in the picture"');
        return { before, ...out, sides };
      }),
      wait: 200,
      shot: 'second-07-show-takes-the-best-side',
    },
    {
      name: 'the card\'s own marks (the keyboard on its title): no ring is wider than 48 px, a dashed mark is small, and none stands round a place where the camera sees another part first',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__secondKit();
        const g = window.__guide;
        const w = g.write;
        const draft = w.draft();
        const rows = w.rows();
        const seen = [];
        for (const card of [0, 1, 2, 3, 4, 5]) {
          await k.goCard(card);
          document.getElementById('card-title').focus();
          await s.rest();
          const keys = card === 0 ? draft.fitted : draft.steps[card - 1].rows;
          const pieces = keys.flatMap((key) => ((rows.find((row) => row.key === key)?.pieces ?? 0) > 0 ? w.marksOf(key).pieces : []));
          if (pieces.length === 0) continue;
          const label = 'card ' + card + ', ' + pieces.length + ' pieces';
          const out = s.dashedRight(label, pieces);
          const rings = s.sightOf(s.rings(), pieces);
          const wide = rings.filter((ring) => ring.kind === 'ring' && ring.r > window.__values.most + 0.5);
          t.need(wide.length === 0, label + ': ' + wide.length + ' rings are wider than ' + window.__values.most + ' px (the widest ' + Math.round(Math.max(0, ...wide.map((ring) => ring.r))) + ')');
          // A ring (not a pin, not a dashed mark) stands round a piece that is what the camera sees at its middle.
          const empty = rings.filter((ring) => ring.kind === 'ring' && !ring.behind && !ring.inSight && ring.seen !== null);
          t.need(empty.length === 0, label + ': ' + empty.length + ' solid rings stand where the camera sees another part first (' + empty.map((ring) => ring.id + ' over ' + ring.seen).join(', ') + ')');
          seen.push({ card, ...out, rings: rings.filter((ring) => ring.kind === 'ring' && !ring.behind).length, pins: rings.filter((ring) => ring.kind === 'pin').length });
        }
        t.need(seen.length >= 3, 'only ' + seen.length + ' of the first six cards mark anything');
        return seen;
      }, { most: RING_MOST }),
      wait: 200,
      shot: 'second-07b-card-marks',
    },
    {
      name: 'a row asked about more parts than get a mark: the sentence speaks of marks, not of rings',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__secondKit();
        const w = window.__guide.write;
        const rows = w.rows();
        const row = rows.map((each) => ({ row: each, marks: w.marksOf(each.key) })).find((each) => each.marks.pieces.length > 24);
        if (!row) return t.skip('"Marks are on the first 24": no row of steps-messy.xlsx marks more than 24 pieces'), null;
        await k.showRow(row.row.key);
        await s.rest();
        const said = s.marked();
        t.need(said.includes(' Marks are on the first 24.') && !/\bRings?\b/i.test(said), 'with ' + row.marks.pieces.length + ' pieces marked the sentence reads "' + said + '"');
        t.need(s.rings().length <= 24, s.rings().length + ' marks are drawn');
        s.dashedRight(row.marks.pieces.length + ' pieces, 24 marks', row.marks.pieces);
        return { pieces: row.marks.pieces.length, said };
      }),
    },

    // ---- R5: the piece on show ----
    {
      name: 'a row of several pieces, "Show in the picture": "Part 1 of N", the first piece has the heavier ring and the number 1, and the page says where it is',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__secondKit();
        const g = window.__guide;
        const w = g.write;
        const rows = w.rows().filter((row) => row.pieces > 1 && row.pieces <= 24 && row.parts > row.pieces && !row.numbered).sort((a, b) => b.pieces - a.pieces);
        const row = rows.find((each) => !w.marksOf(each.key).asked);
        if (!t.need(!!row, 'steps-messy.xlsx has no settled row of several ready-built pieces')) return null;
        window.__pieceRow = row.key;
        const heading = await k.showRow(row.key);
        const p = heading.id.replace(/-title$/, '');
        window.__pieceP = p;
        const name = w.draft().rows.find((each) => each.key === row.key).name;
        const marks = w.marksOf(row.key);
        await k.press(p + '-show', 300);
        await s.rest();
        const check = (n, label) => {
          const rings = s.rings();
          const now = rings.filter((ring) => ring.now);
          const want = marks.pieces[n - 1][0];
          t.need(now.length === 1 && now[0].id === want, label + ': ' + now.length + ' marks are the heavier one (' + now.map((ring) => ring.id).join(', ') + '), and part ' + n + ' is ' + want);
          const others = rings.filter((ring) => !ring.now);
          if (now[0]) {
            // A ring big enough to stand out where it has the room; among close neighbours it shrinks, or is a bigger pin, so
            // that it never holds or crosses another piece's mark (the third round: its ring used to swallow a neighbour's pin).
            const room = Math.min(Infinity, ...others.map((ring) => Math.hypot(ring.x - now[0].x, ring.y - now[0].y) - ring.r - 2));
            if (room >= 18) t.need(now[0].kind === 'ring' && now[0].r >= 17.5, label + ': the mark of the part on show is a ' + now[0].kind + ' of ' + now[0].r + ' px, with ' + Math.round(room) + ' px of room');
            else t.need(now[0].r >= 10.5 && now[0].r <= Math.max(11, room) + 0.6, label + ': the mark of the part on show is a ' + now[0].kind + ' of ' + now[0].r + ' px, with ' + Math.round(room) + ' px of room');
            t.need(others.every((ring) => Math.hypot(ring.x - now[0].x, ring.y - now[0].y) >= now[0].r), label + ': another mark has its middle inside the mark of the part on show');
            t.need(others.every((ring) => now[0].width >= ring.width + 1.5), label + ': the ring of the part on show is drawn ' + now[0].width + ' px thick and another ' + Math.max(0, ...others.map((ring) => ring.width)) + ' px');
          }
          const tags = s.tags();
          const tag = tags.filter((each) => each.now);
          t.need(tag.length === 1 && tag[0].id === want && tag[0].text === String(n), label + ': the number beside the part on show is ' + JSON.stringify(tag));
          t.need(tags.length === 1, label + ': ' + tags.length + ' marks carry a number (the row is in no set order)');
          t.need(k.text('#' + p + '-part') === 'Part ' + n + ' of ' + row.pieces, label + ': the row says "' + k.text('#' + p + '-part') + '"');
          const said = w.said().at(-1);
          const sentence = new RegExp('^Showing part ' + n + ' of ' + row.pieces + ': ' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\. Where it is: [a-z][^.]*\\. Its mark is the heavier one, with the number ' + n + '\\.$');
          t.need(sentence.test(said), label + ': the page said "' + said + '"');
          t.need(JSON.stringify(w.marks().shown) === JSON.stringify({ id: want, number: n }), label + ': the page holds ' + JSON.stringify(w.marks().shown) + ' as the part on show');
          return said;
        };
        window.__checkPiece = check;
        const said = check(1, '"Show in the picture"');
        t.need(s.rings().reduce((sum, ring) => sum + ring.count, 0) === row.pieces, 'the marks stand for ' + s.rings().reduce((sum, ring) => sum + ring.count, 0) + ' of the ' + row.pieces + ' pieces of "' + name + '"');
        window.__allAway = g.viewpoint().distance;
        window.__allView = g.viewpoint();
        await t.idle('a piece on show');
        return { row: name, pieces: row.pieces, said, away: Math.round(window.__allAway) };
      }),
      wait: 200,
      shot: 'second-08-part-1-of-n',
    },
    {
      name: '"Next part": "Part 2 of N", the second piece has the heavier ring and the number 2; the keyboard moving inside the row keeps it',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__secondKit();
        const g = window.__guide;
        const p = window.__pieceP;
        await k.press(p + '-next', 300);
        await s.rest();
        const said = window.__checkPiece(2, '"Next part"');
        window.__oneAway = g.viewpoint().distance;
        document.getElementById(p + '-prev').focus();
        await t.sleep(300);
        window.__checkPiece(2, 'the keyboard on "Previous part"');
        return { said, away: Math.round(window.__oneAway) };
      }),
      wait: 200,
      shot: 'second-09-part-2-of-n',
    },
    {
      name: '"Previous part" from part 2 puts part 1 on show and keeps the side and the distance the row is shown from (part 1 is in sight from there); on the card\'s title no piece is on show',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__secondKit();
        const g = window.__guide;
        const w = g.write;
        const p = window.__pieceP;
        await k.press(p + '-prev', 300);
        await s.rest();
        const said = window.__checkPiece(1, '"Previous part" from part 2');
        const away = g.viewpoint().distance;
        // The third round's promise, in place of "part 1 alone, from nearer": stepping between neighbours no longer swings the
        // camera to another side or changes its distance. While the piece on show is in sight from where the row is shown, the
        // camera stays there; the heavier mark and the line under the card say which piece it is.
        const view = g.viewpoint();
        const was = window.__allView;
        const turned = Math.abs(((view.turnDeg - was.turnDeg + 540) % 360) - 180);
        const behind = s.rings().find((ring) => ring.now)?.behind === true;
        if (!behind) t.need(turned < 1 && Math.abs(view.tiltDeg - was.tiltDeg) < 1 && Math.abs(away - window.__allAway) < window.__allAway * 0.02, 'after "Previous part" the camera is at ' + Math.round(view.turnDeg) + '/' + Math.round(view.tiltDeg) + ', ' + Math.round(away) + ' mm; the row was shown from ' + Math.round(was.turnDeg) + '/' + Math.round(was.tiltDeg) + ', ' + Math.round(window.__allAway) + ' mm');
        t.need(Math.abs(away - window.__oneAway) < window.__oneAway * 0.02 || behind, 'part 2 was shown from ' + Math.round(window.__oneAway) + ' mm and part 1 from ' + Math.round(away));
        document.getElementById('card-title').focus();
        await s.rest();
        t.need(s.rings().every((ring) => !ring.now) && s.tags().every((tag) => !tag.now) && w.marks().shown === null, 'with the keyboard on the card\'s title a piece is still drawn as the one on show');
        return { said, away: Math.round(away) };
      }),
    },

    // ---- R6: the title that rests at the top of the card ----
    {
      name: 'T by real keys, the first landing (the keyboard starts on the first card\'s title)',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        await k.goCard(0);
        document.getElementById('card-title').focus();
        window.__rested = { landings: 0, resting: 0, cut: [] };
        await t.sleep(200);
        return { open: window.__guide.write.questions().length };
      }),
      key: ['t'],
      wait: 500,
    },
  ];

  // Every open item of the messy sheet by T: where the title rests, nothing shows cut under it.
  const landing = (last) => ({
    name: 'T landed: where the row\'s title rests at the top of the card, no cut line shows under it' + (last ? '' : '; T again'),
    eval: jw(async () => {
      const t = await window.__setup();
      const u = await window.__walkUi();
      const s = await window.__secondKit();
      await t.sleep(150);
      const heading = document.activeElement;
      const block = heading?.closest?.('.w-rowblock, .w-own');
      const seen = window.__rested;
      seen.landings += 1;
      if (!block || heading.tagName !== 'H3') return { on: u.focusName() };
      const card = s.card().getBoundingClientRect();
      const h = heading.getBoundingClientRect();
      const resting = h.top - block.getBoundingClientRect().top > 12;
      if (resting) {
        seen.resting += 1;
        window.__restingHeading = { card: window.__guide.write.state().card, id: heading.id };
        // Under the heading, down to the next whole line of the row: whatever is on top there is the heading's own foot, or a line that starts under the heading.
        for (const child of block.children) {
          if (child === heading) continue;
          const box = child.getBoundingClientRect();
          if (!(box.top < h.bottom - 0.5 && box.bottom > h.bottom + 0.5)) continue;
          for (let y = h.bottom + 1; y < Math.min(box.bottom, card.bottom) - 0.5; y += 2) {
            const top = document.elementFromPoint(box.left + 12, y);
            if (top && (top === child || child.contains(top))) {
              seen.cut.push(heading.id + ': a cut line of "' + s.clean(child.innerText).slice(0, 40) + '" shows ' + Math.round(y - h.bottom) + ' px under the resting title');
              break;
            }
          }
        }
      }
      t.need(seen.cut.length === 0, seen.cut[seen.cut.length - 1] ?? '');
      return { on: heading.id, resting, cut: seen.cut.length };
    }),
    ...(last ? {} : { key: ['t'] }),
    wait: 350,
  });
  for (let n = 0; n < 24; n++) run.push(landing(n === 23));
  run.push(
    {
      name: 'of those landings some had the title resting (the check was made), and none showed a cut line; T to an item whose title rests: its marks have the edge they keep, also while the camera is still on its way',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const seen = window.__rested;
        t.need(seen.resting > 0, 'in ' + seen.landings + ' landings of T the title never rested at the top of the card: the cut line could not be looked for');
        t.need(seen.cut.length === 0, seen.cut.length + ' landings showed a cut line under the resting title: ' + seen.cut.join(' | '));
        // Back to an item whose title rests: T until the keyboard is on it.
        const want = window.__restingHeading;
        const w = window.__guide.write;
        const there = () => !!want && w.state().card === want.card && document.activeElement?.id === want.id;
        for (let n = 0; n < 60 && want && !there(); n++) await k.press('write-needs', 350);
        t.need(there(), '"Next thing that needs you" did not come back to the item whose title rested');
        // The camera may still be on its way to this card: the marks already have the edge they will have when it gets there, and do not change after it.
        const s = await window.__secondKit();
        const dashed = () => s.rings().filter((ring) => ring.behind).map((ring) => ring.id).sort().join(' ');
        const early = dashed();
        const saidEarly = s.marked();
        await s.rest();
        t.need(dashed() === early && s.marked() === saidEarly, 'the marks changed after the camera had arrived: dashed on the way "' + early + '", at rest "' + dashed() + '"; the sentence was "' + saidEarly + '" and is "' + s.marked() + '"');
        const row = w.marks().row;
        if (row !== null) s.dashedRight('the item whose title rests', w.marksOf(row).pieces);
        return { landings: seen.landings, resting: seen.resting, on: document.activeElement?.id, card: w.state().card, dashed: early === '' ? 0 : early.split(' ').length };
      }),
      wait: 200,
      shot: 'second-10-title-rests-no-cut-line',
    },
    {
      name: 'with the keyboard on a resting title, the card is scrolled by hand (Arrow Down, three times)',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__secondKit();
        const heading = document.activeElement;
        const block = heading?.closest?.('.w-rowblock, .w-own');
        if (!t.need(!!block && heading.tagName === 'H3' && heading.getBoundingClientRect().top - block.getBoundingClientRect().top > 12, 'the keyboard is not on a resting title (' + (heading?.id ?? 'nothing') + ')')) return null;
        t.need(getComputedStyle(heading).position === 'sticky', 'the resting title is drawn "' + getComputedStyle(heading).position + '"');
        window.__handTop = s.card().scrollTop;
        return { on: heading.id, scrolled: window.__handTop };
      }),
      key: ['ArrowDown', 'ArrowDown', 'ArrowDown'],
      wait: 700,
    },
    {
      name: 'scrolled by hand: the title is back in its place in the row and lies over none of the row\'s controls; the card stays where it was put',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__secondKit();
        const card = s.card();
        const heading = document.activeElement;
        const block = heading?.closest?.('.w-rowblock, .w-own');
        if (!t.need(!!block && heading.tagName === 'H3', 'the keyboard left the title (' + (heading?.id ?? 'nothing') + ')')) return null;
        let moved = card.scrollTop - window.__handTop;
        if (Math.abs(moved) < 8) {
          // (The arrow keys did not scroll this card in this browser: the same by the wheel's own way, a scroll of the card that no script of the page asked for.)
          card.scrollBy(0, 90);
          await t.sleep(400);
          moved = card.scrollTop - window.__handTop;
        }
        if (!t.need(Math.abs(moved) >= 8, 'the card could not be scrolled by hand (it moved ' + moved + ' px)')) return null;
        t.need(getComputedStyle(heading).position !== 'sticky', 'after the card was scrolled by hand the title still rests at its top');
        const frame = card.getBoundingClientRect();
        const under = [...block.querySelectorAll('button, input, select, summary')].filter((control) => {
          const r = control.getBoundingClientRect();
          if (r.height === 0 || r.bottom < frame.top + 4 || r.top > frame.bottom - 4) return false;
          const top = document.elementFromPoint(r.left + r.width / 2, Math.max(r.top + 3, frame.top + 3));
          return top === heading || heading.contains(top);
        });
        t.need(under.length === 0, under.length + ' controls of the row lie under its title after the card was scrolled by hand (' + under.map((control) => control.id).join(', ') + ')');
        const at = card.scrollTop;
        await t.sleep(900);
        t.need(Math.abs(card.scrollTop - at) < 2, 'the card went back by itself after it was scrolled by hand (' + at + ' to ' + card.scrollTop + ')');
        return { moved: Math.round(moved), position: getComputedStyle(heading).position };
      }),
      wait: 200,
      shot: 'second-11-scrolled-by-hand',
    },

    // ---- R4: Finish, ready ----
    {
      name: 'every decision of the fixture is made (set-up): the guide is ready, and the big button at the foot reads "Finish"; Tab to it, Enter',
      keys: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__secondKit();
        const w = window.__guide.write;
        k.decide(window.__values.decisions);
        await t.sleep(400);
        t.need(w.state().ready && w.questions().length === 0, 'after the fixture\'s decisions the guide is not ready: ' + w.questions().length + ' open');
        await k.goCard(1);
        document.getElementById('card-title').focus();
        await t.sleep(200);
        t.need(k.text('#write-needs') === 'Finish', 'with nothing open the big button reads "' + k.text('#write-needs') + '"');
        window.__savedBefore = w.saved().length;
        return s.keysTo('write-needs');
      }, { decisions: messyDecisions }),
      wait: 600,
    },
    {
      name: '"Finish" opened with the keyboard on "Save the finished guide"; Enter saves the guide',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const dialog = document.querySelector('dialog[open]');
        if (!t.need(dialog?.id === 'write-finish-dialog', '"Finish" did not open')) return null;
        t.need(document.activeElement?.id === 'finish-save-guide', '"Finish" opened with the keyboard on ' + u.focusName() + ', not on "Save the finished guide"');
        u.keyboard('"Finish", ready');
        u.faults('"Finish", ready');
        return { on: u.focusName() };
      }),
      key: ['Enter'],
      wait: 500,
      shot: 'second-12-finish-ready',
    },
    {
      name: 'the guide was saved by that one Enter; Escape closes "Finish"',
      eval: jw(async () => {
        const t = await window.__setup();
        const w = window.__guide.write;
        const saved = w.saved();
        t.need(saved.length === window.__savedBefore + 1 && /guide/.test(saved.at(-1)?.name ?? ''), 'Enter on "Save the finished guide" saved ' + (saved.length - window.__savedBefore) + ' file(s): ' + (saved.at(-1)?.name ?? 'none'));
        return { saved: saved.at(-1)?.name };
      }),
      key: ['Escape'],
      wait: 300,
    },

    // ---- R8: a column that says "Please check" ----
    ...fresh('?q=low#/g/GUIDE/write', 'a column to check: a fresh visit'),
    ready,
  );
  const toCheck = (label) => ({
    name: 'a sheet with a column the tool is not sure of (' + label + '): that column stands in a block of its own under the summary; the screen is met at its top with the keyboard on it',
    eval: jw(async () => {
      const t = await window.__setup();
      const u = await window.__walkUi();
      const k = await window.__writeKit();
      const s = await window.__secondKit();
      const w = window.__guide.write;
      const label = '"What we found", a column to check (' + innerWidth + ' x ' + innerHeight + ')';
      if (w.screen() === 'found') {
        await k.press('found-back', 400);
        await k.wait(() => w.screen() === 'start', 'the start screen');
      }
      await w.open('unsure.csv', s.b64(window.__values.csv));
      await k.wait(() => w.screen() === 'found', '"What we found"');
      await t.sleep(450);
      const card = s.card();
      const block = document.getElementById('found-tocheck');
      if (!t.need(!!block, label + ': the columns to check have no block of their own')) return null;
      const marked = [...document.querySelectorAll('.w-column')].filter((each) => each.querySelector('.w-check'));
      t.need(marked.length === 1 && marked.every((each) => block.contains(each)), label + ': ' + marked.length + ' columns say "Please check", ' + marked.filter((each) => block.contains(each)).length + ' of them in the block');
      t.need(block.querySelectorAll('.w-column').length === marked.length, label + ': the block holds ' + block.querySelectorAll('.w-column').length + ' columns');
      // Directly under the summary, above the kind of file and the section of the other columns.
      const after = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      t.need(after(document.getElementById('found-summary'), block) && after(block, document.getElementById('found-kind')) && after(block, document.getElementById('found-columns')), label + ': the block does not stand between the summary and the rest of the screen');
      t.need(card.scrollTop === 0, label + ': the screen is scrolled by ' + card.scrollTop + ' px on arrival');
      const select = marked[0]?.querySelector('select');
      t.need(!!select && document.activeElement === select, label + ': the keyboard starts on ' + u.focusName() + ', not on the column that says "Please check"');
      s.needSeen(label + ', on arrival', ['found-title', 'found-sentence', 'found-summary', 'found-tocheck-title', select?.id ?? 'found-col-D', 'found-continue']);
      u.keyboard(label);
      // The others are one folded section, and it says so.
      const columns = document.getElementById('found-columns');
      const others = marked.length > 0 ? s.clean(document.getElementById('found-columns-summary')?.innerText) : '';
      t.need(columns?.open === false && /^The other columns: \d+\. None needs checking\.$/.test(others), label + ': the section of the other columns is ' + (columns?.open ? 'open' : 'folded') + ' and headed "' + others + '"');
      // The tag stands clear of the sentence before it.
      const tag = marked[0]?.querySelector('.w-check');
      if (tag) {
        const words = tag.previousSibling;
        const range = document.createRange();
        let gap = null;
        for (let node = words; node && gap === null; node = node.previousSibling) {
          if (node.nodeType !== Node.TEXT_NODE || node.textContent.trim() === '') continue;
          const end = node.textContent.replace(/\s+$/, '').length;
          range.setStart(node, end - 1);
          range.setEnd(node, end);
          const last = range.getBoundingClientRect();
          const box = tag.getBoundingClientRect();
          gap = Math.abs(last.top - box.top) < last.height ? box.left - last.right : 99;
        }
        t.need(gap !== null && gap >= 2.5, label + ': the tag "Please check" stands ' + (gap === null ? '?' : Math.round(gap * 10) / 10) + ' px after the sentence before it');
      }
      u.faults(label);
      return { scrolled: card.scrollTop, on: u.focusName(), others };
    }, { csv: UNSURE_CSV }),
    wait: 200,
    shot: 'second-13-please-check-' + label,
  });
  run.push(toCheck('960x540'), size(375, 812), toCheck('375x812'), size(960, 540));

  // ---- R3 and R10: a parts list ----
  run.push(
    {
      name: 'the example parts list: a draft of suggested steps with no instruction',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__secondKit();
        const w = window.__guide.write;
        await k.press('found-back', 400);
        await k.wait(() => w.screen() === 'start', 'the start screen');
        await k.press('write-sample-bom', 400);
        const state = await s.toReview();
        const draft = w.draft();
        t.need(draft.steps.length > 3 && draft.steps.every((step) => step.title.trim() === ''), 'the parts list did not give steps with no instruction');
        // What each step is called in a list: its first row.
        window.__firstOf = draft.steps.map((step) => draft.rows.find((row) => row.key === step.rows[0])?.name ?? '');
        t.need(window.__firstOf.every((name) => name !== '') && new Set(window.__firstOf).size === window.__firstOf.length, 'the first rows of the steps do not all have a name of their own: ' + JSON.stringify(window.__firstOf));
        return state;
      }),
    },
    {
      name: '"Steps" for the parts-list draft: each step is named by its first row, no two alike, and how many are open is written as on a card ("Needs you: 1")',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const s = await window.__secondKit();
        const w = window.__guide.write;
        await k.press('write-steps', 500);
        const dialog = document.querySelector('dialog[open]');
        if (!t.need(dialog?.id === 'write-outline-dialog', '"Steps" did not open')) return null;
        const draft = w.draft();
        const rows = [...dialog.querySelectorAll('.pick-row')];
        const titles = rows.map((row) => s.clean(row.querySelector('.pick-title').innerText)).slice(1, draft.steps.length + 1);
        titles.forEach((title, index) => t.need(title === index + 1 + '. ' + window.__firstOf[index] + ' (no instruction yet)', 'the row of step ' + (index + 1) + ' is titled "' + title + '"'));
        t.need(new Set(titles.map((title) => title.replace(/^\d+\. /, ''))).size === titles.length, 'two steps have the same title in "Steps"');
        const notes = rows.map((row) => s.clean(row.querySelector('.pick-status')?.innerText)).slice(1, draft.steps.length + 1);
        t.need(notes.every((note) => /Suggested, not confirmed\. Needs you: \d+$/.test(note)), 'a row of "Steps" reads "' + notes.find((note) => !/Suggested, not confirmed\. Needs you: \d+$/.test(note)) + '"');
        // The same count as the step's own card writes it.
        await u.faults('"Steps", a parts list');
        return { first: titles[0], second: titles[1], note: notes[0] };
      }),
      wait: 200,
      shot: 'second-14-steps-named',
    },
    { name: 'Escape closes "Steps"', key: ['Escape'], wait: 300 },
    {
      name: 'the lists of steps to move to: on a row ("Move to step") and on the last card ("Or add it to a step") a step is named by its first row',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__secondKit();
        const w = window.__guide.write;
        const draft = w.draft();
        await k.goCard(1);
        const more = document.getElementById('row-1-more');
        more.open = true;
        await t.sleep(200);
        const options = [...document.getElementById('row-1-to').options].map((option) => s.clean(option.textContent)).filter((text) => text.startsWith('Step '));
        // (The row's own step is not offered.)
        t.need(options.length === draft.steps.length - 1, '"Move to step" offers ' + options.length + ' steps of ' + draft.steps.length);
        options.forEach((text) => {
          const n = Number(/^Step (\d+):/.exec(text)?.[1]);
          t.need(text === 'Step ' + n + ': ' + window.__firstOf[n - 1] + ' (no instruction yet)', '"Move to step" offers "' + text + '"');
        });
        t.need(new Set(options.map((text) => text.replace(/^Step \d+: /, ''))).size === options.length, 'two steps read the same in "Move to step"');
        const card = document.getElementById('card-title');
        t.need(s.clean(card.innerText).startsWith('Step 1 of ' + draft.steps.length + ': no instruction yet'), 'the card of step 1 is titled "' + s.clean(card.innerText) + '"');
        return { offered: options.slice(0, 3) };
      }),
    },
    {
      name: '"To do" for the parts-list draft: what repeats from step to step is one line each, with how many and the first of them; Enter on it goes to that step',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const s = await window.__secondKit();
        const w = window.__guide.write;
        await k.press('write-todo', 500);
        const dialog = document.querySelector('dialog[open]');
        if (!t.need(dialog?.id === 'write-todo-dialog', '"To do" did not open')) return null;
        const draft = w.draft();
        const open = w.questions();
        const steps = draft.steps.length;
        const count = (code) => open.filter((each) => each.code === code).length;
        const rows = [...dialog.querySelectorAll('#write-todo-list .pick-row')].map((row) => ({ title: s.clean(row.querySelector('.pick-title').innerText), note: s.clean(row.querySelector('.pick-status')?.innerText), id: row.id }));
        const none = rows.filter((row) => row.title === count('STEP_NO_INSTRUCTION') + ' steps have no instruction yet');
        const suggested = rows.filter((row) => row.title === count('STEP_SUGGESTED') + ' steps were suggested by the tool and are not confirmed');
        t.need(count('STEP_NO_INSTRUCTION') === steps && none.length === 1, '"To do" has ' + none.length + ' lines for the ' + steps + ' steps with no instruction');
        t.need(suggested.length === 1, '"To do" has ' + suggested.length + ' lines for the ' + count('STEP_SUGGESTED') + ' steps that are not confirmed');
        t.need(none[0]?.note === 'The first: Step 1 – ' + window.__firstOf[0] + ': no instruction yet. Enter goes there; "Finish" lists them all.', 'under the line for the steps with no instruction: "' + none[0]?.note + '"');
        // No step is listed one by one for those two any more.
        const single = rows.filter((row) => /^Step \d+ – .*(no instruction yet|suggested by the tool, not confirmed)$/.test(row.title));
        t.need(single.length === 0, single.length + ' lines of "To do" still list a step with no instruction, or one not confirmed, by itself');
        const worth = w.worth().length;
        const others = open.length - count('STEP_NO_INSTRUCTION') - count('STEP_SUGGESTED');
        t.need(rows.length === others + 2 + worth, '"To do" has ' + rows.length + ' lines for ' + open.length + ' open things (' + others + ' that do not repeat) and ' + worth + ' worth checking');
        t.need(s.clean(dialog.querySelector('.pick-heading')?.innerText) === 'Needs you: ' + open.length + ' things, in ' + (others + 2) + ' lines', 'the list is headed "' + s.clean(dialog.querySelector('.pick-heading')?.innerText) + '"');
        u.faults('"To do", a parts list');
        u.keyboard('"To do", a parts list');
        // The keyboard goes to the line of the steps with no instruction (as an arrow key would take it), for Enter.
        document.getElementById(none[0]?.id)?.focus();
        return { lines: rows.length, open: open.length, first: rows.slice(0, 3) };
      }),
      key: ['Enter'],
      wait: 700,
      shot: 'second-15-todo-drawn-together',
    },
    {
      name: 'Enter on the line that stands for the steps with no instruction went to the first of them, the keyboard on its heading',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const w = window.__guide.write;
        t.need(!document.querySelector('dialog[open]'), '"To do" is still open');
        t.need(w.state().card === 1, 'the card on show is ' + w.state().card + ', not step 1');
        const on = u.keyboard('after Enter on a line of "To do" that stands for many steps');
        t.need(/^ask-\d+-title$/.test(on) || on === 'card-title', 'the keyboard is on ' + on);
        return { card: w.state().card, on };
      }),
    },
    {
      name: '"Finish" for the parts-list draft: opened, the lines of the steps with no instruction name each step by its first row',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__secondKit();
        await k.press('write-finish', 500);
        const dialog = document.querySelector('dialog[open]');
        if (!t.need(dialog?.id === 'write-finish-dialog', '"Finish" did not open')) return null;
        const group = document.getElementById('finish-group-step-no-instruction');
        if (!t.need(!!group, '"Finish" has no line for the steps with no instruction')) return null;
        group.open = true;
        await t.sleep(200);
        const items = [...group.querySelectorAll('.pick-title')].map((item) => s.clean(item.innerText));
        items.forEach((text, index) => t.need(text === 'Step ' + (index + 1) + ' – ' + window.__firstOf[index] + ': no instruction yet', 'a line of "Finish" reads "' + text + '"'));
        const confirm = document.getElementById('finish-group-step-suggested');
        confirm.open = true;
        await t.sleep(200);
        const second = [...confirm.querySelectorAll('.pick-title')].map((item) => s.clean(item.innerText));
        second.forEach((text, index) => t.need(text === 'Step ' + (index + 1) + ' – ' + window.__firstOf[index] + ' (no instruction yet): suggested by the tool, not confirmed', 'a line of "Finish" reads "' + text + '"'));
        return { first: items[0], second: second[0] };
      }),
      wait: 200,
      shot: 'second-16-finish-named',
    },
    { name: 'Escape closes "Finish"', key: ['Escape'], wait: 300 },

    ...fresh('?q=low#/g/GUIDE/write', 'the messy parts list: a fresh visit'),
    ready,
    { name: 'the harness puts bom-messy.csv into the file control', files: { selector: '#write-file', paths: [file('bom-messy.csv')] }, wait: 600 },
    toReview,
    {
      name: 'a tie between two parts of one name: the sentence and both answers say what tells them apart; in "To do" no line of a row says the row\'s name twice',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const s = await window.__secondKit();
        const w = window.__guide.write;
        const ties = w.answers().filter((each) => each.code === 'ROW_UNSURE' && / could be /.test(each.message));
        const twins = ties.filter((each) => {
          const names = [...each.message.matchAll(/(?:could be|\) or) ([^()]+) \(/g)].map((match) => match[1].trim());
          return names.length === 2 && names[0] === names[1];
        });
        if (!t.need(twins.length > 0, 'bom-messy.csv gives no tie between two parts of one name (' + ties.length + ' ties)')) return null;
        const seen = [];
        for (const tie of twins) {
          const told = [...tie.message.matchAll(/\((\d+) in the model, ([^()]+)\)/g)].map((match) => match[2]);
          t.need(told.length === 2 && told[0] !== told[1], 'the tie reads "' + tie.message + '": it does not say what tells the two apart');
          const labels = tie.answers.filter((answer) => answer.id.startsWith('use-')).map((answer) => answer.label);
          t.need(labels.length === 2 && labels[0] !== labels[1] && labels.every((label, index) => label.endsWith(', ' + told[index])), 'the answers of the tie read ' + JSON.stringify(labels));
          // On its card: the sentence and the two buttons, as written.
          const heading = await k.showRow(tie.row);
          const block = heading.closest('.w-rowblock');
          t.need(s.clean(block.querySelector('.w-sentence')?.innerText) === tie.message, 'the card says "' + s.clean(block.querySelector('.w-sentence')?.innerText) + '"');
          const buttons = [...block.querySelectorAll('.w-answers button')].map((button) => s.clean(button.innerText));
          t.need(labels.every((label) => buttons.includes(label)), 'the buttons of the tie read ' + JSON.stringify(buttons));
          seen.push({ message: tie.message, labels });
        }
        await k.press('write-todo', 500);
        const dialog = document.querySelector('dialog[open]');
        if (!t.need(dialog?.id === 'write-todo-dialog', '"To do" did not open')) return seen;
        const draft = w.draft();
        const lines = [...dialog.querySelectorAll('#write-todo-list .pick-title')].map((line) => s.clean(line.innerText));
        let looked = 0;
        for (const question of w.questions()) {
          if (question.row === undefined || !['ROW_NO_MATCH', 'ROW_UNSURE', 'ROW_PN_NAME_DISAGREE', 'ROW_INSIDE_BUILT'].includes(question.code)) continue;
          const name = draft.rows.find((row) => row.key === question.row)?.name ?? '';
          if (name === '' || !question.message.includes('"' + name + '"')) continue;
          const line = lines.find((each) => each.includes(' – ' + name + ': '));
          if (!t.need(!!line, 'the line of "' + name + '" (' + question.code + ') is not in "To do"')) continue;
          looked += 1;
          t.need(line.split(name).length - 1 === 1, 'a line of "To do" says its subject twice: "' + line + '"');
          t.need(/: (This name |Nothing in the model matches this name\.|The part number )/.test(line), 'a line of "To do" reads "' + line + '"');
        }
        t.need(looked > 0, 'no line of "To do" was about a row whose sentence quotes its own name');
        u.faults('"To do", the messy parts list');
        return { ties: seen, looked };
      }),
      wait: 200,
      shot: 'second-17-tie-and-lines',
    },
    { name: 'Escape closes "To do"', key: ['Escape'], wait: 300 },

    // ---- R11: a phone ----
    ...fresh('?q=low#/g/GUIDE/write', 'a phone: a fresh visit'),
    ready,
    size(375, 812),
    chooseMessy,
    toReview,
    {
      name: 'a phone, T by real keys: the first landing',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        await k.goCard(0);
        document.getElementById('card-title').focus();
        window.__phone = { landings: 0, cut: [], grown: 0 };
        await t.sleep(300);
        return { open: window.__guide.write.questions().length, layout: document.documentElement.dataset.steps };
      }),
      key: ['t'],
      wait: 700,
    },
  );
  const phoneLanding = (last) => ({
    name: 'a phone, T landed: the lines of the file, the question and every answer are in view, and the picture keeps its strip' + (last ? '' : '; T again'),
    eval: jw(async () => {
      const t = await window.__setup();
      const u = await window.__walkUi();
      const s = await window.__secondKit();
      await t.sleep(250);
      const heading = document.activeElement;
      const block = heading?.closest?.('.w-rowblock, .w-own');
      const seen = window.__phone;
      seen.landings += 1;
      if (!block || heading.tagName !== 'H3') return { on: u.focusName() };
      const label = 'T on a phone, ' + heading.id + ' "' + s.clean(heading.innerText).slice(0, 30) + '"';
      const parts = [heading, ...block.querySelectorAll(':scope > .w-from, :scope > .w-matched, :scope > .w-ask .w-sentence, :scope > .w-ask .w-answers button')];
      for (const part of parts) {
        const fault = u.unseen(part);
        if (fault !== null) seen.cut.push(label + ': ' + (part.id || part.className) + ' is ' + fault);
      }
      t.need(seen.cut.length === 0 || !seen.cut[seen.cut.length - 1].startsWith(label), seen.cut.filter((each) => each.startsWith(label)).join(' | '));
      const picture = u.picture();
      if (document.querySelector('.write-panel')?.dataset.item === 'on') seen.grown += 1;
      t.need(picture.height >= Math.min(195, innerHeight * 0.29), label + ': the picture is ' + picture.height + ' px tall');
      u.keyboard(label);
      return { on: heading.id, answers: parts.length - 4, picture: picture.height };
    }),
    ...(last ? {} : { key: ['t'] }),
    wait: 450,
  });
  for (let n = 0; n < 23; n++) run.push(phoneLanding(n === 22));
  run.push(
    {
      name: 'a phone: in all of those landings nothing of an item was cut; with the keyboard back on the card\'s title the panel gives the height back',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const seen = window.__phone;
        t.need(seen.cut.length === 0, seen.cut.length + ' things were cut in ' + seen.landings + ' landings: ' + seen.cut.slice(0, 4).join(' | '));
        t.need(seen.grown > 0, 'the panel never took more height for an item');
        const tall = document.querySelector('.write-panel').getBoundingClientRect().height;
        await k.state('a phone, an item with the keyboard');
        document.getElementById('card-title').focus();
        await t.sleep(600);
        const back = document.querySelector('.write-panel').getBoundingClientRect().height;
        t.need(document.querySelector('.write-panel').dataset.item !== 'on' && back <= innerHeight * 0.63, 'with the keyboard on the card\'s title the panel is ' + Math.round(back) + ' px tall (' + Math.round(tall) + ' while an item had it)');
        return { landings: seen.landings, grown: seen.grown, tall: Math.round(tall), back: Math.round(back), picture: u.picture().height };
      }),
      wait: 200,
      shot: 'second-18-phone-item',
    },
    {
      name: 'a phone, "Choose the part": the picture keeps about 200 px, and every mark has its middle inside it',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const s = await window.__secondKit();
        const w = window.__guide.write;
        const open = w.answers().find((each) => each.row !== undefined && each.answers.some((answer) => answer.opens === 'chooser'));
        if (!t.need(!!open, 'no open row offers "Choose a part"')) return null;
        const heading = await k.showRow(open.row);
        const p = heading.id.replace(/-title$/, '');
        const more = document.getElementById(p + '-more');
        more.open = true;
        await t.sleep(150);
        await k.press(p + '-choose', 500);
        await s.rest();
        t.need(document.querySelector('.write-panel').dataset.sub === 'choose', '"Choose the part" did not open');
        const picture = u.picture();
        t.need(picture.height >= 195, 'with "Choose the part" open the picture is ' + picture.height + ' px tall');
        const rings = s.rings();
        t.need(rings.length > 0, 'no mark is in the picture as "Choose the part" opens: "' + s.marked() + '"');
        // Every mark has its middle inside the picture, and none is cut by more than half of itself.
        const cut = rings.filter((ring) => ring.y < 4 || ring.y > picture.height - 4 || ring.x < 4 || ring.x > innerWidth - 4);
        t.need(cut.length === 0, cut.length + ' of ' + rings.length + ' marks have their middle outside the picture (' + JSON.stringify(cut[0] ?? null) + ')');
        const whole = rings.filter((ring) => ring.y - ring.r >= 0 && ring.y + ring.r <= picture.height && ring.x - ring.r >= 0 && ring.x + ring.r <= innerWidth).length;
        t.need(whole >= rings.length * 0.75, 'only ' + whole + ' of ' + rings.length + ' marks are whole inside the picture');
        u.keyboard('a phone, "Choose the part"');
        u.faults('a phone, "Choose the part"');
        await t.idle('a phone, "Choose the part"');
        return { picture: picture.height, marks: rings.length, said: s.marked() };
      }),
      wait: 200,
      shot: 'second-19-phone-choose',
    },
    {
      name: 'a phone, "Which ones": the same',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const s = await window.__secondKit();
        const w = window.__guide.write;
        await k.press('choose-cancel', 400);
        const open = w.answers().find((each) => each.row !== undefined && each.answers.some((answer) => answer.opens === 'which'));
        if (!t.need(!!open, 'no open row offers "Choose which"')) return null;
        const heading = await k.showRow(open.row);
        const block = heading.closest('.w-rowblock');
        const answer = open.answers.find((each) => each.opens === 'which');
        const button = [...block.querySelectorAll('.w-answers button')].find((each) => s.clean(each.innerText).startsWith(answer.label));
        if (!t.need(!!button, 'the answer "' + answer.label + '" is not on the card')) return null;
        await k.press(button.id, 500);
        await s.rest();
        t.need(document.querySelector('.write-panel').dataset.sub === 'which', '"Which ones" did not open');
        const picture = u.picture();
        t.need(picture.height >= 195, 'with "Which ones" open the picture is ' + picture.height + ' px tall');
        const rings = s.rings();
        t.need(rings.length > 0, 'no mark is in the picture as "Which ones" opens: "' + s.marked() + '"');
        // Every mark has its middle inside the picture, and none is cut by more than half of itself.
        const cut = rings.filter((ring) => ring.y < 4 || ring.y > picture.height - 4 || ring.x < 4 || ring.x > innerWidth - 4);
        t.need(cut.length === 0, cut.length + ' of ' + rings.length + ' marks have their middle outside the picture (' + JSON.stringify(cut[0] ?? null) + ')');
        const whole = rings.filter((ring) => ring.y - ring.r >= 0 && ring.y + ring.r <= picture.height && ring.x - ring.r >= 0 && ring.x + ring.r <= innerWidth).length;
        t.need(whole >= rings.length * 0.75, 'only ' + whole + ' of ' + rings.length + ' marks are whole inside the picture');
        u.keyboard('a phone, "Which ones"');
        u.faults('a phone, "Which ones"');
        await t.idle('a phone, "Which ones"');
        return { picture: picture.height, marks: rings.length, said: s.marked() };
      }),
      wait: 200,
      shot: 'second-20-phone-which',
    },
    size(960, 540),
    { name: 'verdict', eval: js(verdict) },
  );

  return { 'write-second': run };
}
