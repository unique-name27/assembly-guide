// Step lists for what the third check of "Write the steps" still found (they use the helpers of
// tools/shots/write-steps.mjs, which hands them over: see writeRuns there).
//
//   write-third    960 x 540 unless a step says otherwise, low tier. One promise after the other:
//                  - "Show in the picture" brings hidden pieces into sight on the path an author
//                    takes: the row of the nine screws is reached by real T presses, the button by
//                    Tab and Enter; at most 1 of the 9 is then behind another part. The side taken is
//                    the one with the most pieces in plain sight of those that were counted, and the
//                    count it was chosen by is the count the marks are drawn by. For every row of
//                    several pieces of the messy sheet: no more are behind after the press than
//                    before, and none where a side shows them all;
//                  - arriving on a card uses the same rule; where a piece of a ROW stays behind other
//                    parts from the side taken for it, the parts in front are drawn faint while that
//                    row has the keyboard, the sentence says so, and they are solid again when it
//                    leaves (for the parts of a whole card nothing is drawn faint);
//                  - T and Tab inside a card do not move the camera; nothing is drawn at rest; with
//                    reduced motion the camera jumps;
//                  - a mark means the same in each look: a piece in plain sight has a whole line, a
//                    piece behind another part a dashed, hollow one (Studio, Blueprint, Night Lab);
//                  - no ring crosses another mark; the mark of the piece on show holds no other mark;
//                    a pin stands on a spot of its piece that is in sight; a pin is a filled plate;
//                    marks closer together than a pin is wide are one mark with their count;
//                  - "Next part" and "Previous part" keep the side and the distance of the row while
//                    the piece on show is in sight; the line under the card says which piece is on
//                    show and where it is;
//                  - the card scrolled by keys while a row's title has the keyboard: a line outside
//                    the card says where the keyboard is, for as long as the title is out of view;
//                  - on a small phone and a phone on its side, an item whose answers do not all fit
//                    says how many answers there are and how many are further down;
//                  - "Both are behind other parts"; "To do" says how many things and how many lines;
//                    the short head stays one row when the guide is ready; no empty band under a
//                    resting title.
//
// Nothing expected is a count typed in by hand: the numbers come from the draft and the page; the
// sentences are typed here from the rules that word them.
//
// The run has three parts, each starting with a fresh visit; the environment variable
// SHOTS_THIRD_PART (picture, small or list) runs one of them alone, for a short batch.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The seeded quantity slip of steps-messy.xlsx, as the page words it (specification 1.12). */
const QTY_SLIP = 'Your file says 8. In the model, 9 of these hold down the mainboard.';

// ---------------------------------------------------------------------------------------------
// Helpers installed in the page beside the others (window.__setup, window.__walkUi, window.__writeKit).
// ---------------------------------------------------------------------------------------------
const thirdKit = async () => {
  if (window.__tk) return window.__tk;
  const t = await window.__setup();
  const u = await window.__walkUi();
  const k = await window.__writeKit();
  const g = window.__guide;
  const w = g.write;
  const s = {};
  s.clean = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  s.card = () => document.getElementById('write-card');
  s.marked = () => s.clean(document.getElementById('write-marked')?.innerText).replace(/^◯\s*/, '');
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
  // The marks that are drawn: the piece (the first of the pieces a mark stands for), middle, radius, how many pieces it stands for,
  // whether it is told as behind, as the one on show, and how it is drawn.
  s.rings = () => {
    const root = document.getElementById('mark-rings');
    if (!root || root.hidden) return [];
    return [...root.querySelectorAll('g[data-ring]')]
      .filter((group) => group.style.display !== 'none')
      .map((group) => {
        const ring = group.querySelector('.marker-ring');
        const dot = group.querySelector('.marker-dot');
        const style = getComputedStyle(ring);
        return {
          id: group.dataset.part,
          kind: group.dataset.kind,
          x: Number(ring.getAttribute('cx')),
          y: Number(ring.getAttribute('cy')),
          r: Number(ring.getAttribute('r')),
          count: Number(group.dataset.count ?? 1),
          behind: group.dataset.behind === 'true',
          now: group.dataset.now === 'true',
          dashed: style.strokeDasharray !== 'none' && style.strokeDasharray !== '',
          dash: style.strokeDasharray,
          filled: style.fill !== 'none' && parseFloat(style.fillOpacity) > 0.5,
          dot: getComputedStyle(dot).display !== 'none',
          width: parseFloat(style.strokeWidth),
        };
      });
  };
  s.tags = () =>
    [...document.querySelectorAll('#mark-rings span[data-ring-number]')]
      .filter((tag) => !tag.hidden && !document.getElementById('mark-rings').hidden)
      .map((tag) => ({ id: tag.dataset.part, text: s.clean(tag.textContent), now: tag.dataset.now === 'true', count: tag.dataset.count ?? '' }));
  // How many pieces the marks stand for, and how many of those are behind another part.
  s.counts = () => {
    const rings = s.rings();
    return { marks: rings.length, pieces: rings.reduce((sum, ring) => sum + ring.count, 0), behind: rings.filter((ring) => ring.behind).reduce((sum, ring) => sum + ring.count, 0) };
  };
  // For each mark: is the part the camera sees first at its middle one of the marked parts (as the picture itself holds them:
  // on a card's title that is every part of the card, also of a row that is only asked about)? Asked of the picture itself.
  s.sightOf = (rings, pieces) => {
    const marked = new Set([...pieces.flat(), ...g.marked()]);
    return rings.map((ring) => {
      const seen = g.seenAt(ring.x, ring.y);
      // (A mark's place is drawn to a tenth of a pixel, and a piece may be seen through the gaps of a grille: a marked part within a pixel of the mark's middle counts.)
      const near = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => g.seenAt(ring.x + dx, ring.y + dy));
      return { ...ring, seen, inSight: near.some((each) => each !== null && marked.has(each)), allInSight: near.every((each) => each !== null && marked.has(each)) };
    });
  };
  // What the sentence must say about the pieces that are behind other parts (src/author/words.ts, marked).
  // (`marks`: how many dashed marks are drawn for them. Pieces that stand closer together than a mark is wide share one mark with
  // their count beside it, and the sentence counts the marks as they are drawn; left out: one mark each.)
  s.behindWords = (behind, pieces, faint, ringsMost = 24, marks = behind) => {
    if (behind === 0) return '';
    const tail = faint ? ' The parts in front of ' + (behind === 1 ? 'it' : 'them') + ' are drawn faint.' : '';
    if (pieces === 1) return ' It is behind other parts (a dashed mark).' + tail;
    const drawn = marks >= 1 && marks < behind ? (marks === 1 ? 'one dashed mark, with ×' + behind + ' beside it' : marks + ' dashed marks, with counts beside them') : behind === 1 ? 'a dashed mark' : 'dashed marks';
    if (behind >= Math.min(pieces, ringsMost) && pieces <= ringsMost) return ' ' + (pieces === 2 ? 'Both' : 'All ' + pieces) + ' are behind other parts (' + drawn + ').' + tail;
    return ' ' + behind + (pieces > ringsMost ? ' of those' : '') + (behind === 1 ? ' is' : ' are') + ' behind other parts (' + drawn + ').' + tail;
  };
  // A dashed mark is on pieces that are behind another part, and on no other; the page's count and the sentence say the same.
  // `solidPieces`: the pieces are small (screws), so what is seen at the middle of a whole-line mark of one piece is a marked part.
  s.marksRight = (label, pieces, { solidPieces = false } = {}) => {
    const rings = s.sightOf(s.rings(), pieces);
    for (const ring of rings) {
      t.need(ring.dashed === ring.behind, label + ': the mark of ' + ring.id + ' is ' + (ring.behind ? '' : 'not ') + 'told as behind and is drawn ' + (ring.dashed ? 'dashed' : 'with a whole line'));
      if (ring.behind && ring.count === 1) t.need(!ring.allInSight, label + ': the mark of ' + ring.id + ' is dashed, and what is seen at its middle and all round it is a marked part (' + ring.seen + ')');
      else if (!ring.behind && ring.count === 1 && (solidPieces || ring.kind === 'pin')) t.need(ring.inSight, label + ': the mark of ' + ring.id + ' (a ' + ring.kind + ') has a whole line, and at its middle the camera sees ' + (ring.seen ?? 'nothing') + ' first, which is not marked');
    }
    const { behind, pieces: stood } = s.counts();
    t.need(stood === Math.min(pieces.length, 24), label + ': the marks stand for ' + stood + ' pieces and ' + pieces.length + ' are marked');
    t.need(w.marks().behind === behind, label + ': the dashed marks stand for ' + behind + ' pieces and the page counts ' + w.marks().behind + ' behind other parts');
    const said = s.marked();
    const tail = s.behindWords(behind, pieces.length, w.marks().faint, 24, rings.filter((ring) => ring.behind).length);
    if (behind > 0) t.need(said.endsWith(tail.trim()), label + ': ' + behind + ' of ' + pieces.length + ' pieces are behind and the sentence reads "' + said + '", not "... ' + tail.trim() + '"');
    else t.need(!/behind other parts|drawn faint/.test(said), label + ': no piece is behind and the sentence reads "' + said + '"');
    return { marks: rings.length, behind, faint: w.marks().faint, said };
  };
  // No ring crosses another mark, and no mark has its middle inside the mark of the piece on show.
  s.noKnot = (label) => {
    const rings = s.rings();
    const faults = [];
    rings.forEach((a, i) => {
      rings.forEach((b, j) => {
        if (j <= i) return;
        const apart = Math.hypot(a.x - b.x, a.y - b.y);
        if ((a.kind === 'ring' || b.kind === 'ring') && apart < a.r + b.r - 0.6) faults.push(a.id + ' (' + a.kind + ' ' + a.r + ') and ' + b.id + ' (' + b.kind + ' ' + b.r + ') stand ' + Math.round(apart) + ' px apart: they cross');
        if (apart < 11.5 && a.behind === b.behind && !a.now && !b.now) faults.push(a.id + ' and ' + b.id + ' stand ' + Math.round(apart) + ' px apart and are two marks');
      });
    });
    t.need(faults.length === 0, label + ': ' + faults.length + ' pairs of marks cross or lie on one another: ' + faults.slice(0, 3).join('; '));
    const now = rings.find((ring) => ring.now);
    if (now) {
      const inside = rings.filter((ring) => ring !== now && Math.hypot(ring.x - now.x, ring.y - now.y) < now.r);
      t.need(inside.length === 0, label + ': the mark of the piece on show (a ' + now.kind + ' of ' + now.r + ' px) has ' + inside.length + ' other mark(s) inside it');
    }
    return faults.length;
  };
  s.view = () => {
    const v = g.viewpoint();
    return [Math.round(v.turnDeg), Math.round(v.tiltDeg), Math.round(v.distance)];
  };
  s.on = () => u.focusName();
  s.keysTo = (id) => [...k.to(id), 'Enter'];
  // The row the keyboard is on (null: none).
  s.keyRow = () => document.activeElement?.closest?.('.w-rowblock')?.dataset.row ?? null;
  // How much of an element (CSS pixels of its height) shows in the part of the card that is in view.
  s.inCard = (element) => {
    const card = s.card();
    const frame = card.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    return { shows: Math.max(0, Math.min(box.bottom, frame.top + card.clientHeight) - Math.max(box.top, frame.top)), height: box.height, above: box.top < frame.top };
  };
  // What a heading reads without its tag.
  s.titleOf = (heading) => {
    const copy = heading.cloneNode(true);
    for (const tag of copy.querySelectorAll('.w-tag')) tag.remove();
    return s.clean(copy.textContent);
  };
  // The keyboard is on something that can be seen: the thing itself shows in the card, or, when it has been scrolled out of the
  // card's view, a line outside the scrolling card says what the keyboard is on and where that is. Gives true when the line was needed.
  s.keyboardSeen = (label) => {
    const active = document.activeElement;
    const line = document.getElementById('write-keyon');
    if (!t.need(!!active && active !== document.body && s.card().contains(active), label + ': the keyboard is on ' + u.focusName() + ', not in the card')) return false;
    const { shows, height, above } = s.inCard(active);
    const out = shows < Math.min(height, 14);
    if (out) {
      const fault = line ? u.unseen(line) : 'not in the page';
      t.need(!!line && !line.hidden && fault === null, label + ': ' + u.focusName() + ' has the keyboard and is scrolled out of the card (' + Math.round(shows) + ' of ' + Math.round(height) + ' px show); the line that says where the keyboard is is ' + (line?.hidden ? 'not shown' : fault));
      const name = active.tagName === 'H3' ? s.titleOf(active) : s.clean(active.innerText);
      const want = 'The keyboard is on “' + name + '”, further ' + (above ? 'up' : 'down') + ' the card. Tab goes on from there.';
      t.need(s.clean(line?.textContent) === want, label + ': the line reads "' + s.clean(line?.textContent) + '", not "' + want + '"');
      // (It stands outside the scrolling card: nothing of the card lies under it or over it.)
      t.need(!!line && !s.card().contains(line), label + ': the line stands inside the scrolling card');
    } else t.need(!line || line.hidden, label + ': ' + u.focusName() + ' is in view and the line still reads "' + s.clean(line?.textContent) + '"');
    return out;
  };
  // An item the keyboard was brought to: when an answer is further down than the card shows, a line under the question says how
  // many answers there are and how many are further down; otherwise there is no such line.
  // (Fifth round: an answer counts as further down only when none of its controls, its button, field or list, is in the card's
  // view. Before, an answer whose last line was cut counted too, and the page said "2 answers. 2 are further down." with the
  // first answer's field in view.)
  s.answersSaid = (label) => {
    const heading = document.activeElement;
    const block = heading?.closest?.('.w-rowblock, .w-own');
    const answers = block?.querySelector('.w-ask .w-answers');
    if (!block || heading.tagName !== 'H3' || !answers) return null;
    const card = s.card();
    const frame = card.getBoundingClientRect();
    const foot = frame.top + card.clientHeight;
    const each = [...answers.children].filter((child) => child.getClientRects().length > 0);
    const seen = (control) => {
      const box = control.getBoundingClientRect();
      return box.height > 0 && Math.min(box.bottom, foot) - Math.max(box.top, frame.top) >= Math.min(box.height, 14);
    };
    const controlsOf = (answer) => (answer.matches('button, input, select, textarea') ? [answer] : [...answer.querySelectorAll('button, input, select, textarea')]);
    const below = each.filter((child) => !controlsOf(child).some(seen)).length;
    const line = block.querySelector('.w-ask .w-below');
    const name = s.titleOf(heading).slice(0, 40);
    if (below > 0) {
      const want = each.length === 1 ? '1 answer. It is further down.' : each.length + ' answers. ' + below + (below === 1 ? ' is' : ' are') + ' further down.';
      if (t.need(!!line, label + ', "' + name + '": ' + below + ' of ' + each.length + ' answers have no control in the card\'s view, and nothing under the question says so')) {
        t.need(s.clean(line.innerText) === want, label + ', "' + name + '": the line under the question reads "' + s.clean(line.innerText) + '", not "' + want + '"');
        const box = line.getBoundingClientRect();
        t.need(box.top >= frame.top - 1 && box.bottom <= foot + 1, label + ', "' + name + '": the line that counts the answers is itself out of view (' + Math.round(box.top) + ' to ' + Math.round(box.bottom) + ', the card shows ' + Math.round(frame.top) + ' to ' + Math.round(foot) + ')');
        // It stands between the question and the first answer.
        const sentence = block.querySelector('.w-ask .w-sentence');
        t.need(!!sentence && sentence.getBoundingClientRect().bottom <= box.top + 1 && box.bottom <= answers.getBoundingClientRect().top + 1, label + ', "' + name + '": the line does not stand under the question and above the answers');
      }
    } else t.need(!line, label + ', "' + name + '": every answer has a control in view, and a line reads "' + s.clean(line?.innerText) + '"');
    return { item: name, answers: each.length, below, line: line ? s.clean(line.innerText) : null };
  };
  // Under a title that rests at the top of the card: how tall the strip is that covers what is left of a cut line (0 when the title ends where a whole line starts).
  s.restBand = () => {
    const heading = document.activeElement;
    const block = heading?.closest?.('.w-rowblock, .w-own');
    if (!block || heading.tagName !== 'H3' || getComputedStyle(heading).position !== 'sticky') return null;
    if (!(heading.getBoundingClientRect().top - block.getBoundingClientRect().top > 12)) return null;
    const card = s.card();
    return { band: parseFloat(getComputedStyle(heading, '::after').height) || 0, atEnd: card.scrollTop >= card.scrollHeight - card.clientHeight - 1, on: heading.id };
  };
  window.__tk = s;
  return s;
};

export function thirdRuns({ js, jw: jwBase, verdict, fresh, ready, file, fixtures }) {
  const KIT = `window.__thirdKit = window.__thirdKit || (${thirdKit.toString()});`;
  const jw = (fn, values) => KIT + ' ' + jwBase(fn, values);
  const read = (name) => readFileSync(join(fixtures, name), 'utf8');
  const MESSY = file('steps-messy.xlsx');
  const messyDecisions = JSON.parse(read('expected/steps-messy.decisions.json'));
  const chooseMessy = { name: 'the harness puts steps-messy.xlsx into the file control', files: { selector: '#write-file', paths: [MESSY] }, wait: 600 };
  const toReview = {
    name: '"Continue": the review opens',
    eval: jw(async () => {
      const s = await window.__thirdKit();
      return s.toReview();
    }),
  };
  const size = (width, height) => ({ name: `the window is ${width} x ${height}`, size: [width, height], wait: 600 });
  const BOM = file('bom-messy.csv');
  /** T by real keys until the keyboard is on the row kept under `third:slip` (30 presses at most; a press that is not needed is left out). */
  const tToSlip = () =>
    Array.from({ length: 30 }, () => ({
      when: `(document.activeElement && document.activeElement.closest && document.activeElement.closest('.w-rowblock') ? document.activeElement.closest('.w-rowblock').dataset.row : null) !== sessionStorage.getItem('third:slip')`,
      name: 'T (a real key press): the next thing that needs you',
      key: ['t'],
      wait: 450,
    }));
  /** One landing of T on a small window: the answers are counted under the question where they do not all fit. */
  const landing = (label, last) => ({
    name: label + ', T landed: where not every answer fits the card, a line under the question says how many there are and how many are further down' + (last ? '' : '; T again'),
    eval: jw(async () => {
      const t = await window.__setup();
      const u = await window.__walkUi();
      const s = await window.__thirdKit();
      await t.sleep(250);
      const seen = (window.__landed = window.__landed ?? { landings: 0, cut: 0, bands: [] });
      const label = window.__values.label;
      const out = s.answersSaid(label);
      if (!out) return { on: u.focusName() };
      seen.landings += 1;
      if (out.below > 0) seen.cut += 1;
      u.keyboard(label + ', T landed');
      const band = s.restBand();
      if (band) seen.bands.push(band);
      return out;
    }, { label }),
    ...(last ? {} : { key: ['t'] }),
    wait: 400,
  });

  const run = [
    ...fresh('?q=low#/g/GUIDE/write', 'the messy step sheet: a fresh visit, straight into "Write the steps"'),
    ready,
    chooseMessy,
    toReview,

    // ---- U1: "Show in the picture" on the path an author takes ----
    {
      name: 'the keyboard starts on the first card\'s title; the row of the nine screws is looked up (not gone to)',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__thirdKit();
        const w = window.__guide.write;
        const question = w.questions().find((each) => each.message === window.__values.slip);
        if (!t.need(!!question, 'the seeded quantity slip is not among the open items')) return null;
        sessionStorage.setItem('third:slip', question.row);
        await k.goCard(0);
        document.getElementById('card-title').focus();
        await s.rest();
        return { row: question.row, view: s.view() };
      }, { slip: QTY_SLIP }),
    },
  ];
  // T by real keys until the keyboard is on that row.
  for (let n = 0; n < 30; n++) run.push({ when: `(document.activeElement && document.activeElement.closest && document.activeElement.closest('.w-rowblock') ? document.activeElement.closest('.w-rowblock').dataset.row : null) !== sessionStorage.getItem('third:slip')`, name: 'T (a real key press): the next thing that needs you', key: ['t'], wait: 450 });
  run.push(
    {
      name: 'T landed on "Your file says 8 ... 9 of these hold down the mainboard": nine marks, dashed where a screw is behind another part',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__thirdKit();
        const g = window.__guide;
        const w = g.write;
        const row = sessionStorage.getItem('third:slip');
        if (!t.need(s.keyRow() === row && document.activeElement.tagName === 'H3', 'T did not reach the row of the nine screws in 30 presses: the keyboard is on ' + s.on())) return null;
        await s.rest();
        const marks = w.marksOf(row);
        t.need(marks.pieces.length === 9, 'the row marks ' + marks.pieces.length + ' pieces, not the 9 screws');
        const out = s.marksRight('9 screws, as T lands on them', marks.pieces, { solidPieces: true });
        window.__third = { before: out.behind, view: s.view(), frames: g.frames() };
        await t.idle('9 screws marked, as T landed');
        return { ...out, view: s.view() };
      }),
      wait: 200,
      shot: 'third-01-before-show',
    },
    {
      name: 'Tab to "Show in the picture" of that row, and Enter (real keys)',
      keys: jw(async () => {
        const s = await window.__thirdKit();
        const block = document.querySelector('[data-row="' + CSS.escape(sessionStorage.getItem('third:slip')) + '"]');
        return s.keysTo(block.querySelector('button[id$="-show"]').id);
      }),
      wait: 300,
    },
    {
      name: '"Show in the picture" (by Tab and Enter) from where T left the author: at most 1 of the 9 screws is behind another part; the side taken shows the most of those counted, and its count is the count of the marks',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__thirdKit();
        const g = window.__guide;
        const w = g.write;
        const row = sessionStorage.getItem('third:slip');
        const marks = w.marksOf(row);
        t.need(/-show$/.test(document.activeElement?.id ?? ''), 'the keyboard is on ' + s.on() + ', not on "Show in the picture"');
        await s.rest();
        const out = s.marksRight('9 screws, after "Show in the picture"', marks.pieces, { solidPieces: true });
        const before = window.__third.before;
        t.need(out.behind <= 1, 'after "Show in the picture" ' + out.behind + ' of the 9 screws are behind other parts (' + before + ' before it)');
        t.need(out.behind <= before, 'more screws are behind after "Show in the picture" (' + out.behind + ') than before it (' + before + ')');
        const sides = g.markSides();
        const chosen = sides.find((side) => side.chosen);
        const counted = sides.filter((side) => side.whole !== false);
        const most = Math.max(...counted.map((side) => side.plain));
        t.need(!!chosen && chosen.plain === most, 'the side taken shows ' + chosen?.plain + ' of the 9 and another that was counted shows ' + most + ': ' + JSON.stringify(sides));
        // ONE count: what the side was chosen by is what the marks say (the camera may have stood back to a place that shows no fewer).
        t.need(!!chosen && 9 - out.behind >= chosen.plain, 'the side was taken for ' + chosen?.plain + ' screws in plain sight and the marks show ' + (9 - out.behind));
        // A side that was only looked at quickly never shows more at that quick look than the side taken shows in full.
        const quickMost = Math.max(0, ...sides.filter((side) => side.whole === false).map((side) => side.plain));
        t.need(!!chosen && quickMost <= chosen.plain, 'a side that was not counted in full shows ' + quickMost + ' at a quick look, more than the ' + chosen?.plain + ' of the side taken');
        const free = t.free();
        const outside = s.rings().filter((ring) => ring.x < free.left || ring.x > free.right || ring.y < free.top || ring.y > free.bottom);
        t.need(outside.length === 0, outside.length + ' marks have their middle outside the free area after "Show in the picture"');
        s.noKnot('9 screws, after "Show in the picture"');
        await t.idle('after "Show in the picture"');
        return { before, ...out, view: s.view(), was: window.__third.view, sides, stand: g.markStand() };
      }),
      wait: 200,
      shot: 'third-02-after-show',
    },
    {
      name: 'every row of several pieces of the messy sheet: after "Show in the picture" no more pieces are behind than before, and none where a side shows them all',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__thirdKit();
        const g = window.__guide;
        const w = g.write;
        const rows = w.rows().filter((row) => row.pieces > 1 && row.pieces <= 24);
        const out = [];
        for (const row of rows) {
          const marks = w.marksOf(row.key);
          if (marks.pieces.length < 2) continue;
          const heading = await k.showRow(row.key);
          if (!heading) continue;
          await s.rest();
          const name = s.clean(heading.innerText).slice(0, 40);
          const before = s.counts().behind;
          const p = heading.id.replace(/-title$/, '');
          await k.press(p + '-show', 300);
          await s.rest();
          const label = '"' + name + '" (' + marks.pieces.length + ' pieces)';
          const after = s.marksRight(label + ', after "Show in the picture"', marks.pieces);
          const sides = g.markSides();
          const all = sides.some((side) => side.plain >= marks.pieces.length);
          t.need(after.behind <= before, label + ': ' + after.behind + ' are behind after "Show in the picture" and ' + before + ' before it');
          if (all) t.need(after.behind === 0, label + ': a side shows all ' + marks.pieces.length + ' and ' + after.behind + ' are behind after "Show in the picture": ' + JSON.stringify(sides));
          // Where pieces stay behind from the best side, the parts in front of them are drawn faint, and the sentence says so.
          const faded = g.fadedParts().map((part) => part.id);
          if (after.behind > 0) {
            t.need(after.faint && faded.length > 0, label + ': ' + after.behind + ' stay behind other parts and ' + faded.length + ' parts are drawn faint; the sentence reads "' + after.said + '"');
            const marked = new Set(marks.ids);
            t.need(faded.every((id) => !marked.has(id)), label + ': a marked part is drawn faint');
          } else t.need(faded.length === 0 && !after.faint, label + ': nothing is behind and ' + faded.length + ' parts are drawn faint');
          s.noKnot(label);
          await t.idle(label + ', after "Show in the picture"');
          out.push({ row: name, pieces: marks.pieces.length, before, after: after.behind, faint: after.faint, faded: faded.length, view: s.view(), tried: sides.length, plain: sides.map((side) => (side.chosen ? '[' + side.plain + ']' : side.whole === false ? '~' + side.plain : side.plain)).join(' '), stand: g.markStand().stoodBack });
        }
        t.need(out.length >= 7, 'only ' + out.length + ' rows of several pieces were found in steps-messy.xlsx');
        return out;
      }),
      wait: 200,
      shot: 'third-03-last-row-shown',
    },

    // The same row met without the camera having gone to it: its card is reached by "Next" (the camera goes to the parts of the
    // whole card), then T by real keys lands on the row, which does not move the camera.
    {
      name: 'the card of the nine screws is reached by "Back" and "Next" (the camera goes to the parts of the whole card); the keyboard is on the card\'s title',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__thirdKit();
        const row = sessionStorage.getItem('third:slip');
        await k.goCard(0);
        await k.goCard(k.cardOfRow(row));
        document.getElementById('card-title').focus();
        await s.rest();
        window.__third = { arrived: window.__guide.viewpoint() };
        await t.idle('arrived on the card of the nine screws');
        return { card: window.__guide.write.state().card, view: s.view(), on: s.on() };
      }),
    },
    ...tToSlip(),
    {
      name: 'T landed on the row inside its card: the camera did not move for it; a screw that is behind another part has a dashed mark',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__thirdKit();
        const g = window.__guide;
        const w = g.write;
        const row = sessionStorage.getItem('third:slip');
        if (!t.need(s.keyRow() === row && document.activeElement.tagName === 'H3', 'T did not reach the row of the nine screws from its card\'s title: the keyboard is on ' + s.on())) return null;
        await s.rest();
        const was = window.__third.arrived;
        const now = g.viewpoint();
        t.need(Math.abs(now.turnDeg - was.turnDeg) < 0.5 && Math.abs(now.tiltDeg - was.tiltDeg) < 0.5 && Math.abs(now.distance - was.distance) < 1, 'T inside the card moved the camera: it was at ' + JSON.stringify(was) + ' and is at ' + JSON.stringify(now));
        const marks = w.marksOf(row);
        const out = s.marksRight('9 screws, as T lands on them inside their card', marks.pieces, { solidPieces: true });
        window.__third.before = out.behind;
        await t.idle('9 screws marked, as T landed inside the card');
        return { ...out, view: s.view() };
      }),
      wait: 200,
      shot: 'third-04-landed-inside-the-card',
    },
    {
      name: 'Tab to "Show in the picture" of that row, and Enter (real keys), from inside the card',
      keys: jw(async () => {
        const s = await window.__thirdKit();
        const block = document.querySelector('[data-row="' + CSS.escape(sessionStorage.getItem('third:slip')) + '"]');
        return s.keysTo(block.querySelector('button[id$="-show"]').id);
      }),
      wait: 300,
    },
    {
      name: '"Show in the picture" from there: at most 1 of the 9 screws is behind another part, and no more than before',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__thirdKit();
        const g = window.__guide;
        const w = g.write;
        const marks = w.marksOf(sessionStorage.getItem('third:slip'));
        await s.rest();
        const out = s.marksRight('9 screws, after "Show in the picture" (the row met inside its card)', marks.pieces, { solidPieces: true });
        const before = window.__third.before;
        t.need(out.behind <= 1, 'after "Show in the picture" ' + out.behind + ' of the 9 screws are behind other parts (' + before + ' before it)');
        t.need(out.behind <= before, 'more screws are behind after "Show in the picture" (' + out.behind + ') than before it (' + before + ')');
        const sides = g.markSides();
        const chosen = sides.find((side) => side.chosen);
        t.need(!!chosen && chosen.plain === Math.max(...sides.map((side) => side.plain)), 'the side taken shows ' + chosen?.plain + ' of the 9: ' + JSON.stringify(sides));
        await t.idle('after "Show in the picture" (the row met inside its card)');
        return { before, ...out, view: s.view(), tried: sides.length };
      }),
      wait: 200,
      shot: 'third-05-shown-from-inside-the-card',
    },

    // Where no side shows the pieces: with the machine closed, the nine screws are inside the case.
    {
      name: 'the machine is put together ("Assembled"), then "Show in the picture" on the nine screws: no side shows them, so the parts in front are drawn faint while the row has the keyboard, and the sentence says so',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__thirdKit();
        const g = window.__guide;
        const w = g.write;
        const row = sessionStorage.getItem('third:slip');
        const marks = w.marksOf(row);
        g.explode(0);
        await s.rest();
        const heading = await k.showRow(row);
        await k.press(heading.id.replace(/-title$/, '-show'), 300);
        await s.rest();
        const out = s.marksRight('9 screws in the closed machine, after "Show in the picture"', marks.pieces);
        const sides = g.markSides();
        if (!t.need(out.behind > 0, 'with the machine closed all nine screws are in plain sight from a side: nothing to draw faint (' + JSON.stringify(sides.map((side) => side.plain)) + ')')) return null;
        const faded = g.fadedParts();
        t.need(out.faint && faded.length > 0, out.behind + ' screws stay behind other parts from the best side, and ' + faded.length + ' parts are drawn faint; the sentence reads "' + out.said + '"');
        t.need(/ The parts in front of (it|them) are drawn faint\.$/.test(out.said), 'the sentence does not say that the parts in front are drawn faint: "' + out.said + '"');
        const marked = new Set(marks.ids);
        t.need(faded.every((part) => !marked.has(part.id)), 'a marked part is drawn faint');
        t.need(faded.every((part) => part.opacity < 0.9), 'a part that stands in front is drawn ' + Math.max(...faded.map((part) => part.opacity)) + ' solid');
        // The pieces are still told as behind (their marks dashed): the parts in front are faint, not gone.
        t.need(s.rings().some((ring) => ring.behind && ring.dashed), 'no mark is dashed although ' + out.behind + ' screws are behind other parts');
        window.__third = { faded: faded.length, behind: out.behind };
        await t.idle('parts in front drawn faint');
        return { ...out, faded: faded.map((part) => part.id.split('/').pop()), view: s.view(), tried: sides.length };
      }),
      wait: 200,
      shot: 'third-06-parts-in-front-faint',
    },
    {
      name: 'the keyboard leaves the row (to the card\'s title): what was faint is solid again; the machine is blown apart again',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__thirdKit();
        const g = window.__guide;
        document.getElementById('card-title').focus();
        await s.rest();
        t.need(g.fadedParts().length === 0, g.fadedParts().length + ' parts are still drawn faint with the keyboard on the card\'s title');
        t.need(!/drawn faint/.test(s.marked()) && !g.write.marks().faint, 'the sentence still reads "' + s.marked() + '"');
        await t.idle('faint parts solid again');
        g.explode(1);
        await s.rest();
        return { said: s.marked() };
      }),
    },

    // Reduced motion: the camera jumps.
    {
      name: 'the person asks for less motion; the picture is turned away by hand',
      media: { 'prefers-reduced-motion': 'reduce' },
      eval: jw(async () => {
        const s = await window.__thirdKit();
        const g = window.__guide;
        g.lookFrom(-20, 55);
        await s.rest();
        return { view: s.view() };
      }),
    },
    {
      name: 'with less motion asked for, "Show in the picture" jumps: the camera is there at once, and nothing is drawn after it',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__thirdKit();
        const g = window.__guide;
        const row = sessionStorage.getItem('third:slip');
        const heading = await k.showRow(row);
        await s.rest();
        const before = g.frames();
        const from = s.view();
        await k.press(heading.id.replace(/-title$/, '-show'), 60);
        await t.sleep(120);
        const at = s.view();
        const drawn = g.frames() - before;
        await s.rest();
        const then = s.view();
        t.need(JSON.stringify(at) === JSON.stringify(then), 'with less motion asked for the camera was at ' + JSON.stringify(at) + ' 180 ms after the press and at ' + JSON.stringify(then) + ' at rest: it did not jump');
        t.need(JSON.stringify(at) !== JSON.stringify(from), 'the camera did not move at all (' + JSON.stringify(from) + ')');
        t.need(drawn <= 4, 'with less motion asked for ' + drawn + ' frames were drawn in the 180 ms after the press');
        await t.idle('reduced motion, after "Show in the picture"');
        return { from, at, drawn };
      }),
    },
    { name: 'motion is as usual again', media: {}, wait: 200 },

    // ---- U2: a mark means the same in each look ----
    {
      name: 'the nine screws from a side that hides some of them; in each look (Studio, Blueprint, Night Lab) a screw in plain sight has a whole line and one behind another part a dashed, hollow mark',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__thirdKit();
        const g = window.__guide;
        const w = g.write;
        const row = sessionStorage.getItem('third:slip');
        const marks = w.marksOf(row);
        await k.showRow(row);
        // A place from which some of the nine are in plain sight and some are not (the first such of a few).
        let from = null;
        for (const [turn, tilt] of [[72, 40], [45, 10], [0, 14], [-45, 10], [90, 12], [135, 10], [180, 14]]) {
          g.lookFrom(turn, tilt);
          await s.rest();
          const rings = s.rings();
          const behind = rings.filter((ring) => ring.behind).length;
          if (rings.length === 9 && behind >= 2 && behind <= 7) {
            from = { turn, tilt, behind };
            break;
          }
        }
        if (!t.need(from !== null, 'from none of seven places are some of the nine screws behind other parts and some in plain sight')) return null;
        const out = {};
        for (const look of ['studio', 'blueprint', 'night']) {
          g.setLook(look);
          await s.rest();
          t.need(g.look() === look, 'the look is ' + g.look() + ', not ' + look);
          const rings = s.rings();
          const label = 'in the look ' + look;
          const plain = rings.filter((ring) => !ring.behind);
          const behind = rings.filter((ring) => ring.behind);
          t.need(plain.length > 0 && behind.length > 0, label + ': ' + plain.length + ' marks in plain sight and ' + behind.length + ' behind');
          for (const ring of plain) t.need(!ring.dashed, label + ': the mark of ' + ring.id + ', a piece in plain sight, is drawn dashed (' + ring.dash + ')');
          for (const ring of behind) {
            t.need(ring.dashed, label + ': the mark of ' + ring.id + ', a piece behind another part, has a whole line');
            t.need(!ring.filled && !ring.dot, label + ': the mark of ' + ring.id + ', a piece behind another part, is ' + (ring.filled ? 'filled' : 'drawn with a dot'));
          }
          for (const ring of plain.filter((each) => each.kind === 'pin')) t.need(ring.filled && ring.dot, label + ': the pin of ' + ring.id + ' is not a filled plate with a dot');
          s.marksRight(label, marks.pieces, { solidPieces: true });
          s.noKnot(label);
          await t.idle(label);
          out[look] = { plain: plain.length, behind: behind.length, dashOfPlain: plain[0]?.dash, dashOfBehind: behind[0]?.dash };
        }
        g.setLook('blueprint');
        await s.rest();
        return { from, ...out };
      }),
      wait: 300,
      shot: 'third-07-blueprint-behind-and-plain',
    },
    {
      name: 'a pin in Blueprint: a filled plate with a dot, on a spot of its part that is in sight (the first row of the sheet that is marked by a pin)',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__thirdKit();
        const g = window.__guide;
        const w = g.write;
        let found = null;
        for (const row of w.rows().filter((each) => each.pieces === 1)) {
          const marks = w.marksOf(row.key);
          if (marks.pieces.length !== 1) continue;
          await k.showRow(row.key);
          await s.rest();
          const rings = s.sightOf(s.rings(), marks.pieces);
          if (rings.length === 1 && rings[0].kind === 'pin' && !rings[0].behind) {
            found = { row: row.key, ring: rings[0], said: s.marked() };
            break;
          }
        }
        if (!found) return t.skip('a pin in Blueprint: no row of one piece of steps-messy.xlsx is marked by a pin in plain sight on arriving at it'), null;
        const ring = found.ring;
        t.need(ring.filled && ring.dot && !ring.dashed, 'in Blueprint the pin of ' + ring.id + ' is ' + (ring.filled ? '' : 'not ') + 'filled, ' + (ring.dot ? 'with' : 'without') + ' its dot, ' + (ring.dashed ? 'dashed' : 'with a whole line'));
        t.need(ring.inSight, 'the pin of ' + ring.id + ' stands where the camera sees ' + (ring.seen ?? 'nothing') + ' first, which is not the part it marks');
        return { ring, said: found.said };
      }),
      wait: 300,
      shot: 'third-08-blueprint-pin',
    },
    {
      name: 'Studio again; every row of the sheet that marks parts, on arriving at it: a whole-line pin stands on a marked part, a dashed mark where the camera sees another part first, and no two marks cross',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__thirdKit();
        const g = window.__guide;
        const w = g.write;
        g.setLook('studio');
        await s.rest();
        const out = [];
        for (const row of w.rows()) {
          const marks = w.marksOf(row.key);
          if (marks.pieces.length === 0 || marks.pieces.length > 24) continue;
          const heading = await k.showRow(row.key);
          if (!heading) continue;
          await s.rest();
          const label = '"' + s.titleOf(heading).slice(0, 36) + '"';
          const seen = s.marksRight(label, marks.pieces);
          s.noKnot(label);
          const rings = s.rings();
          out.push(s.titleOf(heading).slice(0, 24) + ': ' + rings.filter((ring) => ring.kind === 'ring' && !ring.behind).length + ' rings, ' + rings.filter((ring) => ring.kind === 'pin' && !ring.behind).length + ' pins, ' + seen.behind + ' behind' + (rings.some((ring) => ring.count > 1) ? ', groups ' + rings.filter((ring) => ring.count > 1).map((ring) => ring.count).join('+') : ''));
        }
        t.need(out.length >= 15, 'only ' + out.length + ' rows of steps-messy.xlsx mark parts');
        return out;
      }),
    },

    // ---- U4: "Next part" and "Previous part" keep the side and the distance of the row ----
    {
      name: 'a row of several ready-built pieces, "Show in the picture": part 1 is on show, and the line under the card says so and where it is',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__thirdKit();
        const g = window.__guide;
        const w = g.write;
        const row = w.rows().filter((each) => each.pieces > 1 && each.pieces <= 24 && each.parts > each.pieces && !each.numbered).sort((a, b) => b.pieces - a.pieces).find((each) => !w.marksOf(each.key).asked);
        if (!t.need(!!row, 'steps-messy.xlsx has no settled row of several ready-built pieces')) return null;
        const heading = await k.showRow(row.key);
        const p = heading.id.replace(/-title$/, '');
        const name = w.draft().rows.find((each) => each.key === row.key).name;
        window.__piece = { p, row: row.key, pieces: row.pieces, name };
        await k.press(p + '-show', 300);
        await s.rest();
        window.__piece.view = g.viewpoint();
        // The line a sighted author reads: which part is on show and where, not where the first is.
        window.__piece.line = (n) => new RegExp('^' + row.pieces + ' parts marked: ' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\. On show: part ' + n + ', [a-z][^.]*\\.');
        const said = s.marked();
        t.need(window.__piece.line(1).test(said), 'with part 1 on show the line under the card reads "' + said + '"');
        s.noKnot('"Show in the picture", part 1 of ' + row.pieces);
        await t.idle('part 1 on show');
        return { row: name, pieces: row.pieces, said, view: s.view() };
      }),
      wait: 200,
      shot: 'third-09-part-1-on-show',
    },
    {
      name: '"Next part" (Tab and Enter, real keys)',
      keys: jw(async () => {
        const s = await window.__thirdKit();
        return s.keysTo(window.__piece.p + '-next');
      }),
      wait: 900,
      shot: 'third-10-part-2-on-show',
    },
    {
      name: '"Next part": part 2 is on show from the same side and the same distance; the line under the card follows it; no other mark lies inside its mark',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__thirdKit();
        const g = window.__guide;
        const w = g.write;
        const piece = window.__piece;
        await s.rest();
        const marks = w.marksOf(piece.row);
        const check = (n, label) => {
          const rings = s.rings();
          const now = rings.find((ring) => ring.now);
          t.need(!!now && now.id === marks.pieces[n - 1][0], label + ': the heavier mark is on ' + (now?.id ?? 'nothing') + ', and part ' + n + ' is ' + marks.pieces[n - 1][0]);
          const view = g.viewpoint();
          const was = piece.view;
          const turned = Math.abs(((view.turnDeg - was.turnDeg + 540) % 360) - 180);
          // (The camera stays while the piece on show is in sight from where the row is shown.)
          if (now && !now.behind) t.need(turned < 1 && Math.abs(view.tiltDeg - was.tiltDeg) < 1 && Math.abs(view.distance - was.distance) < was.distance * 0.02, label + ': the camera went from ' + Math.round(was.turnDeg) + '/' + Math.round(was.tiltDeg) + ' at ' + Math.round(was.distance) + ' mm to ' + Math.round(view.turnDeg) + '/' + Math.round(view.tiltDeg) + ' at ' + Math.round(view.distance) + ' mm, although part ' + n + ' is in sight from where the row is shown');
          const said = s.marked();
          t.need(piece.line(n).test(said), label + ': the line under the card reads "' + said + '"');
          t.need(new RegExp('^Showing part ' + n + ' of ' + piece.pieces + ': ').test(w.said().at(-1)), label + ': the page said "' + w.said().at(-1) + '"');
          s.noKnot(label);
          return said;
        };
        window.__piece.check = check;
        const said = check(2, '"Next part"');
        const first = s.marked();
        // The two neighbours are not said to be at the same place.
        window.__piece.second = first.replace(/^.*On show: part 2, /, '');
        await t.idle('part 2 on show');
        return { said, view: s.view() };
      }),
      keys: jw(async () => {
        const s = await window.__thirdKit();
        return s.keysTo(window.__piece.p + '-prev');
      }),
      wait: 500,
    },
    {
      name: '"Previous part": part 1 is on show again, from the same side and distance, and the line says another place than for part 2',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__thirdKit();
        const piece = window.__piece;
        await s.rest();
        const said = piece.check(1, '"Previous part"');
        const place = said.replace(/^.*On show: part 1, /, '');
        t.need(place !== piece.second, 'parts 1 and 2 are both said to be "' + place + '"');
        await t.idle('part 1 on show again');
        return { said, view: s.view() };
      }),
    },

    // ---- U5: the card scrolled by keys while a title has the keyboard ----
    {
      name: 'the keyboard on the first card\'s title; T (a real key) to the first thing that needs you',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        await k.goCard(0);
        document.getElementById('card-title').focus();
        await t.sleep(200);
        window.__keys = { out: 0 };
        return { on: document.activeElement.id };
      }),
      key: ['t'],
      wait: 500,
    },
    {
      name: 'T landed on a title, in view; Space (a real key), which scrolls the card',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__thirdKit();
        const heading = document.activeElement;
        if (!t.need(heading?.tagName === 'H3' && s.card().contains(heading), 'T did not land on a title in the card: ' + s.on())) return null;
        window.__keys.title = heading.id;
        window.__keys.top = s.card().scrollTop;
        t.need(!s.keyboardSeen('as T landed'), 'the title T landed on is not in view');
        return { on: heading.id, scrolled: s.card().scrollTop, room: s.card().scrollHeight - s.card().clientHeight };
      }),
      key: [' '],
      wait: 500,
    },
    {
      name: 'after Space: the title still has the keyboard, and is in view, or a line outside the card says where the keyboard is; three times Arrow Down',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__thirdKit();
        t.need(document.activeElement?.id === window.__keys.title, 'Space moved the keyboard to ' + s.on());
        if (s.keyboardSeen('after Space')) window.__keys.out += 1;
        return { scrolled: s.card().scrollTop, title: s.inCard(document.activeElement), line: s.clean(document.getElementById('write-keyon')?.textContent) };
      }),
      key: ['ArrowDown', 'ArrowDown', 'ArrowDown'],
      wait: 500,
      shot: 'third-11-keyboard-scrolled-out',
    },
    {
      name: 'after three times Arrow Down: the same; End (to the end of the card)',
      eval: jw(async () => {
        const s = await window.__thirdKit();
        if (s.keyboardSeen('after three times Arrow Down')) window.__keys.out += 1;
        return { scrolled: s.card().scrollTop, line: s.clean(document.getElementById('write-keyon')?.textContent) };
      }),
      key: ['End'],
      wait: 500,
    },
    {
      name: 'after End: the same, and the card did move under the title in these presses; the card is scrolled back by hand until the title shows (Home, then Arrow Down)',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__thirdKit();
        if (s.keyboardSeen('after End')) window.__keys.out += 1;
        t.need(s.card().scrollTop - window.__keys.top > 40, 'Space, the arrows and End moved the card by ' + Math.round(s.card().scrollTop - window.__keys.top) + ' px: nothing was put to the test');
        t.need(window.__keys.out > 0, 'the title never left the view in these presses: the line could not be looked for');
        // The title is back in its place in the row: it does not lie over the row's controls.
        t.need(getComputedStyle(document.activeElement).position !== 'sticky', 'after the card was scrolled by hand the title rests at its top again');
        return { out: window.__keys.out, scrolled: s.card().scrollTop };
      }),
      key: ['Home'],
      wait: 500,
    },
    {
      name: 'the title shows again and the line is gone; the card is scrolled away once more (End), then Tab',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__thirdKit();
        const out = s.keyboardSeen('after Home');
        t.need(!out, 'after Home the title is still out of view (the card is at ' + Math.round(s.card().scrollTop) + ' px)');
        return { scrolled: s.card().scrollTop };
      }),
      key: ['End'],
      wait: 700,
    },
    {
      // (A step of its own: the browser glides to the end of the card for End, and a Tab sent 30 ms later would be overtaken by that glide.)
      name: 'the card is at its end and the title out of view again, with the line; Tab',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__thirdKit();
        t.need(s.keyboardSeen('after End, before Tab'), 'after End the title is in view: Tab from a title out of view could not be tried');
        return { scrolled: s.card().scrollTop };
      }),
      key: ['Tab'],
      wait: 500,
    },
    {
      name: 'Tab went on from the title to the row\'s first control, which is in view; the line is gone',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const s = await window.__thirdKit();
        const active = document.activeElement;
        const block = document.getElementById(window.__keys.title)?.closest('.w-rowblock, .w-own');
        t.need(!!block && block.contains(active) && active.tagName !== 'H3', 'Tab from the title went to ' + s.on());
        u.keyboard('after Tab from a title that was scrolled out of view');
        t.need(!s.keyboardSeen('after Tab'), 'the control Tab went to is out of view');
        await t.idle('after Tab');
        return { on: s.on() };
      }),
    },

    // ---- U7: the short head when the guide is ready ----
    {
      name: 'every decision of the fixture is made (set-up): the guide is ready; the short head is ONE row, "Write the steps · draft kept" beside "Ready to save as a guide"',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const s = await window.__thirdKit();
        const w = window.__guide.write;
        k.decide(window.__values.decisions);
        await t.sleep(400);
        if (!t.need(w.state().ready && w.questions().length === 0, 'after the fixture\'s decisions the guide is not ready: ' + w.questions().length + ' open')) return null;
        await k.goCard(1);
        document.getElementById('card-title').focus();
        await t.sleep(300);
        const line = document.getElementById('write-short');
        const state = document.getElementById('write-state');
        if (!t.need(t.shown(line) && t.shown(state), 'the short head is not drawn at ' + innerWidth + ' x ' + innerHeight)) return null;
        t.need(s.clean(state.innerText).endsWith('Ready to save as a guide'), 'the state reads "' + s.clean(state.innerText) + '"');
        t.need(u.unseen(state) === null && u.unseen(line) === null, 'the state is ' + u.unseen(state) + ', the line ' + u.unseen(line));
        const a = line.getBoundingClientRect();
        const b = state.getBoundingClientRect();
        t.need(b.top < a.bottom && b.bottom > a.top && b.left >= a.right - 1, 'with the guide ready the head is two rows: the line ' + Math.round(a.top) + ' to ' + Math.round(a.bottom) + ', the state ' + Math.round(b.top) + ' to ' + Math.round(b.bottom));
        t.need(s.clean(line.innerText) === 'Write the steps · draft kept', 'the line reads "' + s.clean(line.innerText) + '"');
        // (Nothing of the line is cut: its words fit the room the state leaves.)
        t.need(line.scrollWidth <= line.clientWidth + 1, 'the line is cut: its words need ' + line.scrollWidth + ' px and it has ' + line.clientWidth);
        const head = document.querySelector('.write-panel .w-head').getBoundingClientRect().height;
        await k.state('review, ready, short head');
        return { head: Math.round(head), line: s.clean(line.innerText), state: s.clean(state.innerText) };
      }, { decisions: messyDecisions }),
      wait: 200,
      shot: 'third-12-ready-head-one-row',
    },

    // ---- U6 and the rest of U7: small windows ----
    { part: 'small' },
    ...fresh('?q=low#/g/GUIDE/write', 'a small phone: a fresh visit, straight into "Write the steps"'),
    ready,
    chooseMessy,
    toReview,
    size(320, 568),
    {
      name: 'a small phone (320 x 568): the keyboard on the first card\'s title; T',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        await k.goCard(0);
        document.getElementById('card-title').focus();
        window.__landed = { landings: 0, cut: 0, bands: [] };
        await t.sleep(300);
        return { open: window.__guide.write.questions().length, window: [innerWidth, innerHeight] };
      }),
      key: ['t'],
      wait: 500,
    },
    ...Array.from({ length: 22 }, (_, n) => landing('a small phone', n === 21)),
    {
      name: 'a small phone: some of those landings had answers that did not fit (the line was looked for), and every one of them said so; still of one',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__thirdKit();
        const seen = window.__landed;
        t.need(seen.landings >= 15, 'T landed on a title only ' + seen.landings + ' times at 320 x 568');
        t.need(seen.cut > 0, 'in ' + seen.landings + ' landings at 320 x 568 every answer fitted the card: the line could not be looked for');
        // Back to the first item whose answers do not fit, for the still.
        await k.goCard(0);
        document.getElementById('card-title').focus();
        let out = null;
        for (let n = 0; n < 30; n++) {
          await k.press('write-needs', 400);
          out = s.answersSaid('a small phone, the still');
          if (out && out.below > 0) break;
        }
        return { ...seen, still: out };
      }),
      wait: 300,
      shot: 'third-13-small-phone-answers-counted',
    },
    {
      name: 'a small phone, the 16 memory modules: marks that would lie on one another are one mark with its count, and the counts add up to 16',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__thirdKit();
        const w = window.__guide.write;
        const row = w.rows().find((each) => w.marksOf(each.key).pieces.length === 16);
        if (!row) return t.skip('one mark for a group: no row of steps-messy.xlsx marks 16 pieces'), null;
        const marks = w.marksOf(row.key);
        await k.showRow(row.key);
        await s.rest();
        const out = s.marksRight('16 memory modules on a small phone', marks.pieces);
        s.noKnot('16 memory modules on a small phone');
        const rings = s.rings();
        const tags = s.tags().filter((tag) => tag.count !== '');
        for (const ring of rings.filter((each) => each.count > 1)) t.need(tags.some((tag) => tag.id === ring.id && tag.text === '×' + ring.count), 'the mark that stands for ' + ring.count + ' pieces does not say so beside it: ' + JSON.stringify(tags));
        return { ...out, marks: rings.map((ring) => (ring.behind ? 'behind ' : '') + ring.kind + (ring.count > 1 ? ' ×' + ring.count : '')), view: s.view() };
      }),
      wait: 300,
      shot: 'third-14-small-phone-16-modules',
    },
    size(812, 375),
    {
      name: 'a phone on its side (812 x 375): the keyboard on the first card\'s title; T',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        await k.goCard(0);
        document.getElementById('card-title').focus();
        window.__landed = { landings: 0, cut: 0, bands: [] };
        await t.sleep(300);
        return { window: [innerWidth, innerHeight] };
      }),
      key: ['t'],
      wait: 500,
    },
    ...Array.from({ length: 22 }, (_, n) => landing('a phone on its side', n === 21)),
    {
      name: 'a phone on its side: some landings had answers that did not fit, and every one of them said so; still of one',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__thirdKit();
        const seen = window.__landed;
        t.need(seen.landings >= 15, 'T landed on a title only ' + seen.landings + ' times at 812 x 375');
        t.need(seen.cut > 0, 'in ' + seen.landings + ' landings at 812 x 375 every answer fitted the card: the line could not be looked for');
        await k.goCard(0);
        document.getElementById('card-title').focus();
        let out = null;
        for (let n = 0; n < 30; n++) {
          await k.press('write-needs', 400);
          out = s.answersSaid('a phone on its side, the still');
          if (out && out.below > 0) break;
        }
        return { ...seen, still: out };
      }),
      wait: 300,
      shot: 'third-15-phone-on-its-side-answers-counted',
    },
    size(960, 540),
    {
      name: '960 x 540 again: T through every open item; under a title that rests at the top of the card there is no empty band (the title ends where a whole line starts)',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__thirdKit();
        await k.goCard(0);
        document.getElementById('card-title').focus();
        await t.sleep(300);
        const bands = [];
        let landings = 0;
        for (let n = 0; n < 24; n++) {
          await k.press('write-needs', 420);
          if (document.activeElement?.tagName !== 'H3') continue;
          landings += 1;
          s.answersSaid('960 x 540');
          const band = s.restBand();
          if (band) bands.push(band);
        }
        t.need(bands.length > 0, 'in ' + landings + ' landings no title rested at the top of the card: the band could not be looked for');
        // A few pixels at most, unless the card is at its end and cannot go on to the next whole line.
        const tall = bands.filter((band) => band.band > 8 && !band.atEnd);
        t.need(tall.length === 0, tall.length + ' resting titles have an empty band under them: ' + JSON.stringify(tall));
        return { landings, bands };
      }),
      wait: 200,
      shot: 'third-16-resting-title-no-band',
    },

    // ---- U1 on arriving: a parts list, one card after the other ----
    { part: 'list' },
    ...fresh('?q=low#/g/GUIDE/write', 'a parts list: a fresh visit, straight into "Write the steps"'),
    ready,
    { name: 'the harness puts bom-messy.csv into the file control', files: { selector: '#write-file', paths: [BOM] }, wait: 600 },
    toReview,
    {
      name: 'a parts list, arriving on its first cards by "Next": the same rule as "Show in the picture". The side taken shows the most pieces of those counted, and its count is the count of the marks; nothing is drawn faint for the parts of a whole card; a pin stands on its part',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const s = await window.__thirdKit();
        const g = window.__guide;
        const w = g.write;
        const draft = w.draft();
        const rows = w.rows();
        const out = [];
        const reframed = [];
        let behindSeen = 0;
        for (let card = 1; card <= Math.min(22, draft.steps.length); card++) {
          await k.goCard(card);
          document.getElementById('card-title').focus();
          await s.rest();
          const keys = draft.steps[card - 1].rows;
          const pieces = keys.flatMap((key) => ((rows.find((row) => row.key === key)?.pieces ?? 0) > 0 ? w.marksOf(key).pieces : []));
          if (pieces.length === 0 || pieces.length > 24) continue;
          const label = 'arriving on card ' + card + ' (' + pieces.length + ' pieces)';
          const seen = s.marksRight(label, pieces);
          s.noKnot(label);
          const sides = g.markSides();
          const chosen = sides.find((side) => side.chosen);
          const counted = sides.filter((side) => side.whole !== false);
          t.need(!!chosen && chosen.plain === Math.max(...counted.map((side) => side.plain)), label + ': the side taken shows ' + chosen?.plain + ' and another that was counted shows ' + Math.max(...counted.map((side) => side.plain)));
          // (Faint parts are for the row the author is on: with the keyboard on a card's title nothing is drawn faint.)
          const faded = g.fadedParts().length;
          if (seen.behind > 0) behindSeen += 1;
          t.need(faded === 0 && !seen.faint, label + ': with the keyboard on the card\'s title ' + faded + ' parts are drawn faint; the sentence reads "' + seen.said + '"');
          const stand = g.markStand();
          // ONE count: the pieces the camera counted in plain sight from where it went are the pieces whose marks have a whole line.
          // (Where the camera stands where it was sent. When the free area changed after that, the camera frames the same parts
          // again for it from the same side, and the marks are drawn by what is seen from there.)
          const where = g.viewpoint().distance;
          const moved = Math.abs(where - stand.away) > 1;
          if (moved) reframed.push('card ' + card + ': sent to ' + Math.round(stand.away) + ' mm, stands at ' + Math.round(where));
          else t.need(stand.plainThen === pieces.length - seen.behind, label + ': the camera went there for ' + stand.plainThen + ' of ' + pieces.length + ' in plain sight, and the marks show ' + (pieces.length - seen.behind));
          await t.idle(label);
          out.push('card ' + card + ': ' + pieces.length + ' pieces, ' + seen.behind + ' behind, ' + faded + ' faint, view ' + s.view().join('/') + ', sides ' + sides.length + ', front ' + stand.front.toFixed(2) + ' then ' + stand.frontThen.toFixed(2) + ' (back ' + stand.stoodBack + ')');
        }
        t.need(out.length >= 8, 'only ' + out.length + ' of the first 22 cards of the parts list mark parts');
        t.need(reframed.length <= out.length / 2, 'on ' + reframed.length + ' of ' + out.length + ' cards the camera does not stand where it was sent: ' + reframed.join('; '));
        return { cards: out, withPiecesBehind: behindSeen, framedAgain: reframed };
      }),
      wait: 200,
      shot: 'third-17-parts-list-card-on-arrival',
    },
    // Stills of three of those cards as an author meets them (no check of their own: the step above made them).
    ...[1, 3, 4].map((card) => ({
      name: 'still: the parts list, card ' + card + ' on arriving by "Back" and "Next"',
      eval: jw(async () => {
        const k = await window.__writeKit();
        const s = await window.__thirdKit();
        await k.goCard(window.__values.card);
        document.getElementById('card-title').focus();
        await s.rest();
        return { card: window.__values.card, said: s.marked(), view: s.view(), stand: window.__guide.markStand() };
      }, { card }),
      wait: 200,
      shot: 'third-18-parts-list-card-' + card,
    })),
  );

  // The run has three parts, each of which starts with a fresh visit: "picture" (the messy step sheet at 960 x 540), "small"
  // (small windows) and "list" (a parts list). SHOTS_THIRD_PART names one of them to run alone, for a short batch; left
  // out, all three run, in that order.
  const parts = { picture: [], small: [], list: [] };
  let into = parts.picture;
  for (const step of run) {
    if (step.part) into = parts[step.part];
    else into.push(step);
  }
  const only = process.env.SHOTS_THIRD_PART;
  if (only && !parts[only]) throw new Error('SHOTS_THIRD_PART is "' + only + '": the parts of write-third are picture, small and list');
  const steps = only ? parts[only] : [...parts.picture, ...parts.small, ...parts.list];
  return { 'write-third': [...steps, { name: 'verdict', eval: js(verdict) }] };
}
