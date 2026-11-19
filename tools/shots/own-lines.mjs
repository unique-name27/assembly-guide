// The step list of the run "own-lines" (tools/shots/write-steps.mjs hands it the helpers: see writeRuns there).
//
//   own-lines      960 x 540 and 320 x 568 (390 x 844 for one still), low tier. Two pieces side by side in the step's
//                  colour must read as two pieces, and the marks of "Write the steps" never lie on one another:
//                  - the step that fits both heatsinks, at t = 0, 0.5 and 1, at 960 x 540 and 320 x 568, in all three
//                    looks: both heatsinks have their own line on show (window.__guide.ownLines), there are two seat
//                    frames (one each), and the picture itself shows a line between them: along the stretch of the
//                    canvas from the middle of one to the middle of the other, where the first thing seen changes from
//                    one heatsink to the other, a pixel clearly darker or lighter than the tint on both sides;
//                  - the step of the memory modules: no piece has its own line, and the modules share frames (fewer
//                    frames than pieces), as before;
//                  - the print page: the picture of the heatsink step shows a line inside the blue (a row of the picture
//                    that runs from tint through something clearly darker back into tint), and drawing that step's
//                    picture leaves both heatsinks with their own line;
//                  - the step of the power supplies (four that touch), Studio, 960 x 540, t = 0 and 1: each has its own
//                    line and its own frame (stills for a person to judge that the line lies on the body);
//                  - "Write the steps", the row "2 x Heatsink", "Show in the picture", at 960 x 540, 390 x 844 and
//                    320 x 568: both lines on show, no two marks drawn closer than MARK_CLEAR (2 px) line to line as
//                    the page draws them (the computed stroke width: half of it lies outside the circle), and the
//                    sentence's "the left one" (or what it says is so "in the picture") is the mark drawn on the left;
//                    then at 320 x 568 every row of steps-messy.xlsx that marks parts, as the keyboard arrives on it
//                    and after "Show in the picture": no two marks lie on one another or touch, and where the sentence
//                    counts the piece on show from the left, its mark stands there;
//                  - nothing drawn while idle after each.
//                  Screenshots of each go to the out folder, for a person to judge.
//
// Nothing expected is a count typed in by hand: the steps are found by their titles in guide.json, the pieces from the
// guide's own bindings, the rows from the page.

/** No two marks drawn come nearer than this to each other, line to line as drawn (src/ui/write/rings.ts: MARK_CLEAR). */
const MARK_CLEAR = 2;
/** The page writes the middles of the marks to 0.1 px: the check allows for that rounding. */
const ROUNDING = 0.15;
/** A pixel on the stretch between the two pieces must stand out this much from the tint on both sides (a contrast ratio). */
const STANDS_OUT = 1.5;
/** At 320 x 568 every row of the spreadsheet is visited, this many rows a step (the run's steps stay short). */
const ROWS_A_STEP = 4;
const ROW_STEPS = 6;

// ---------------------------------------------------------------------------------------------
// Helpers installed in the page beside the others (window.__setup, window.__walkKit, window.__writeKit).
// ---------------------------------------------------------------------------------------------
const ownLineKit = async () => {
  if (window.__ol) return window.__ol;
  const t = await window.__setup();
  const k = await window.__walkKit();
  const g = window.__guide;
  const w = g.walk;
  const o = {};
  o.stepNamed = (pattern) => (k.guide.steps.findIndex((step) => pattern.test(step.title)) + 1);
  o.rest = async () => {
    await w.settled();
    await t.settle(9000, 450);
    await w.settled();
  };
  // Step n on screen through the player, then at the moment tt with nothing held.
  o.still = async (n, tt) => {
    await w.ready;
    if (w.player().n !== n || w.player().mode !== 'build') await w.start(n);
    w.show(n, tt);
    await o.rest();
  };
  // Relative luminance (sRGB) and the contrast ratio of two colours given as [r, g, b] from 0 to 255.
  o.lum = (rgb) => {
    const [r, gg, b] = rgb.map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * gg + 0.0722 * b;
  };
  o.ratio = (a, b) => {
    const x = o.lum(a);
    const y = o.lum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  o.median = (colours) => {
    const ok = colours.filter((c) => c && c.length === 3);
    if (ok.length === 0) return null;
    return [0, 1, 2].map((at) => {
      const values = ok.map((c) => c[at]).sort((p, q) => p - q);
      return values[Math.floor(values.length / 2)];
    });
  };
  /**
   * The stretch of the canvas from the middle of piece a to the middle of piece b: where the first thing seen changes from
   * a to b, and whether a pixel there stands out from the tint of each (the colour a few pixels into each piece).
   */
  // The stretch between the middles, and four beside it (3 and 6 px to each side): where the pieces are in place their line
  // lies under the dashed seat frame, whose light dashes can be as light as the tint (Night Lab), so one stretch may cross the
  // boundary on a light dash. The boundary shows when any of them meets a pixel that stands out.
  o.between = (a, b) => {
    const A = g.screenPos(a);
    const B = g.screenPos(b);
    if (!A || !B || !A.visible || !B.visible) return { ok: false, why: 'a piece is off the picture' };
    const length = Math.hypot(B.x - A.x, B.y - A.y) || 1;
    const across = { x: -(B.y - A.y) / length, y: (B.x - A.x) / length };
    const tries = [0, -3, 3, -6, 6].map((off) => ({ off, ...o.stretch(a, b, { x: A.x + across.x * off, y: A.y + across.y * off }, { x: B.x + across.x * off, y: B.y + across.y * off }) }));
    const hit = tries.find((each) => each.ok);
    return { ok: !!hit, stretch: hit ?? tries[0], scores: tries.map((each) => each.off + ': ' + (each.best ? each.best.score : each.why)) };
  };
  o.stretch = (a, b, A, B) => {
    const steps = Math.max(2, Math.ceil(Math.hypot(B.x - A.x, B.y - A.y)));
    const points = Array.from({ length: steps + 1 }, (_, i) => ({ x: A.x + ((B.x - A.x) * i) / steps, y: A.y + ((B.y - A.y) * i) / steps }));
    const seen = points.map((p) => g.seenAt(p.x, p.y));
    const firstB = seen.findIndex((id) => id === b);
    let lastA = -1;
    for (let i = 0; i < (firstB < 0 ? seen.length : firstB); i++) if (seen[i] === a) lastA = i;
    if (lastA < 0 || firstB < 0) return { ok: false, why: 'along the stretch the camera does not see one piece and then the other (' + [...new Set(seen.map((id) => id ?? 'nothing'))].join(', ') + ')' };
    const colours = g.pixelsAt(points);
    const tintA = o.median(colours.slice(Math.max(0, lastA - 10), Math.max(1, lastA - 3)));
    const tintB = o.median(colours.slice(Math.min(colours.length - 1, firstB + 4), Math.min(colours.length, firstB + 11)));
    if (!tintA || !tintB) return { ok: false, why: 'the canvas could not be read' };
    let best = null;
    for (let i = Math.max(0, lastA - 3); i <= Math.min(colours.length - 1, firstB + 3); i++) {
      const colour = colours[i];
      if (!colour || colour.length !== 3) continue;
      const score = Math.min(o.ratio(colour, tintA), o.ratio(colour, tintB));
      if (!best || score > best.score) best = { at: i, colour, score: Math.round(score * 100) / 100 };
    }
    return { ok: !!best && best.score >= o.standsOut, from: lastA, to: firstB, length: steps, tintA, tintB, best };
  };
  /** Everything a still of the heatsink step must show. */
  o.heatsinks = async (label, tt) => {
    const n = o.stepNamed(/heatsink/i);
    if (!t.need(n > 0, 'the guide has no step that fits the heatsinks')) return null;
    await o.still(n, tt);
    const own = k.stepParts[n];
    const heats = own.filter((id) => /heatsink/i.test(id));
    const lines = g.ownLines();
    t.need(heats.length === 2, label + ': the step has ' + heats.length + ' heatsinks, not 2: ' + own.join(', '));
    t.need(heats.every((id) => lines.includes(id)), label + ': the heatsinks with their own line are ' + JSON.stringify(lines) + ', not both of ' + JSON.stringify(heats));
    t.need(lines.every((id) => own.includes(id)), label + ': a part that is not of this step has its own line: ' + JSON.stringify(lines));
    const frames = w.outlinesDrawn().length;
    const marks = w.seatMarks();
    t.need(frames === heats.length, label + ': ' + frames + ' dashed seat frames, not one for each of the ' + heats.length + ' heatsinks');
    t.need(marks.outlines === heats.length, label + ': ' + marks.outlines + ' pieces have their seat frame on show, not ' + heats.length);
    const framesAtRest = await t.idle(label, 800);
    // (Read last: it draws one frame.)
    const between = heats.length === 2 ? o.between(heats[0], heats[1]) : { ok: false, why: 'no two heatsinks' };
    t.need(between.ok, label + ': between the two heatsinks the picture shows no line: ' + JSON.stringify(between));
    return { look: g.look(), window: [innerWidth, innerHeight], t: w.state().t, lines, frames, seatMarks: marks, framesAtRest, between };
  };
  /** The step of the memory modules: no piece has its own line, and the modules share frames. */
  o.memory = async (label, tt) => {
    const n = o.stepNamed(/memory/i);
    if (!t.need(n > 0, 'the guide has no step that fits the memory modules')) return null;
    await o.still(n, tt);
    const lines = g.ownLines();
    const pieces = k.stepParts[n].length;
    const frames = w.outlinesDrawn().length;
    t.need(lines.length === 0, label + ': ' + lines.length + ' memory modules have their own line: ' + JSON.stringify(lines.slice(0, 4)));
    t.need(frames >= 1 && frames < pieces, label + ': ' + frames + ' seat frames for ' + pieces + ' memory modules (a row shares one)');
    const framesAtRest = await t.idle(label, 800);
    return { lines: lines.length, pieces, frames, seatMarks: w.seatMarks(), framesAtRest };
  };
  /** The step of the power supplies (four side by side, touching): each has its own line, and its own frame. */
  o.supplies = async (label, tt) => {
    const n = o.stepNamed(/power suppl/i);
    if (!t.need(n > 0, 'the guide has no step that fits the power supplies')) return null;
    await o.still(n, tt);
    const own = k.stepParts[n];
    const lines = g.ownLines();
    t.need(own.length >= 2 && own.every((id) => lines.includes(id)), label + ': the parts with their own line are ' + JSON.stringify(lines) + ', not all of ' + JSON.stringify(own));
    t.need(lines.every((id) => own.includes(id)), label + ': a part that is not of this step has its own line: ' + JSON.stringify(lines));
    const frames = w.outlinesDrawn().length;
    t.need(frames === own.length, label + ': ' + frames + ' dashed seat frames, not one for each of the ' + own.length + ' power supplies');
    const framesAtRest = await t.idle(label, 800);
    return { t: w.state().t, lines: lines.length, frames, framesAtRest };
  };
  o.standsOut = 1.5;
  window.__ol = o;
  return o;
};

/** The marks of "Write the steps" as the page draws them, and the pairs that lie on one another (in the page). */
const markKit = async () => {
  if (window.__mk) return window.__mk;
  const t = await window.__setup();
  const m = {};
  m.marks = () => {
    const root = document.getElementById('mark-rings');
    if (!root || root.hidden) return [];
    return [...root.querySelectorAll('g[data-ring]')]
      .filter((group) => group.style.display !== 'none')
      .map((group) => {
        const ring = group.querySelector('.marker-ring');
        const r = Number(ring.getAttribute('r'));
        // The line of the mark as drawn: half of its width lies outside the circle.
        const line = parseFloat(getComputedStyle(ring).strokeWidth) || 0;
        return { id: group.dataset.part, kind: group.dataset.kind, x: Number(ring.getAttribute('cx')), y: Number(ring.getAttribute('cy')), r, rim: r + line / 2, line, count: Number(group.dataset.count ?? 1), behind: group.dataset.behind === 'true', now: group.dataset.now === 'true' };
      });
  };
  // Two marks touch when their LINES, as the page draws them, come nearer than MARK_CLEAR: by the radius alone the dark
  // rims of two pins 2 px "apart" meet.
  m.touching = (marks) => {
    const out = [];
    for (let a = 0; a < marks.length; a++) {
      for (let b = a + 1; b < marks.length; b++) {
        const one = marks[a];
        const other = marks[b];
        const apart = Math.hypot(one.x - other.x, one.y - other.y);
        if (apart < one.rim + other.rim + window.__values.clear - window.__values.rounding) out.push(one.kind + ' ' + one.r + ' (line ' + one.line + ') of ' + one.id + ' and ' + other.kind + ' ' + other.r + ' (line ' + other.line + ') of ' + other.id + ': ' + apart.toFixed(1) + ' px apart, lines ' + (apart - one.rim - other.rim).toFixed(1) + ' px apart');
      }
    }
    return out;
  };
  const ORDINALS = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
  /**
   * Whether the sentence's place of the piece on show from the left ("the left one", "second from the left", or what it says
   * is "in the picture") is where its mark is drawn among the marks, counted from the left of the page. Null when it holds or
   * cannot be told (no piece on show, marks that stand for several pieces, a piece of the row with no mark of its own, a row
   * that is not counted from the left). `pieces`: how many pieces the row has.
   */
  m.sideWrong = (marks, said, pieces) => {
    const now = marks.find((mark) => mark.now);
    if (!now || marks.length !== pieces || marks.some((mark) => mark.count > 1)) return null;
    const inPicture = /\(([^()]*) in the picture\)/.exec(said);
    const words = inPicture ? inPicture[1] : (/On show: part \d+(?: of 2)?, ([^.]*)\./.exec(said)?.[1] ?? '');
    let place = null;
    if (/^the left one/.test(words)) place = 1;
    else if (/^the right one/.test(words)) place = 2;
    else {
      const counted = /^(\w+) from the left/.exec(words);
      if (counted) place = ORDINALS.indexOf(counted[1]);
    }
    if (place === null || place < 1) return null;
    const drawn = marks.filter((mark) => mark.x < now.x - 0.5).length + 1;
    return drawn === place ? null : 'the sentence "' + said + '" puts the piece on show ' + words + ', but its mark is number ' + drawn + ' of ' + marks.length + ' from the left of the picture (x ' + marks.map((mark) => mark.x.toFixed(1) + (mark.now ? ' on show' : '')).join(', ') + ')';
  };
  m.rest = async () => {
    await t.settle(8000, 500);
    await t.sleep(350);
    await t.settle(8000, 300);
  };
  window.__mk = m;
  return m;
};

export function ownLineRuns({ js, jw: jwBase, verdict, fresh, ready, file }) {
  const KIT = `window.__ownLineKit = window.__ownLineKit || (${ownLineKit.toString()}); window.__markKit = window.__markKit || (${markKit.toString()});`;
  const jw = (fn, values) => KIT + ' ' + jwBase(fn, { clear: MARK_CLEAR, rounding: ROUNDING, ...(values ?? {}) });
  const size = (width, height) => ({ name: `the window is ${width} x ${height}`, size: [width, height], wait: 600, eval: jw(async () => (await window.__setup()).settle(6000, 500)) });
  const look = (name) => ({
    name: `the look is ${name}`,
    eval: jw(
      async () => {
        const t = await window.__setup();
        const g = window.__guide;
        g.setLook(window.__values.name);
        await t.settle(6000, 400);
        t.need(g.look() === window.__values.name, 'the look is ' + g.look() + ', not ' + window.__values.name);
        return g.look();
      },
      { name },
    ),
  });
  const heatsinks = (tt, label, shot) => ({
    name: label + ': both heatsinks have their own line, two seat frames, and a line between them in the picture; nothing drawn at rest',
    eval: jw(
      async () => {
        const o = await window.__ownLineKit();
        o.standsOut = window.__values.standsOut;
        return o.heatsinks(window.__values.label, window.__values.tt);
      },
      { tt, label, standsOut: STANDS_OUT },
    ),
    wait: 150,
    shot,
  });
  const supplies = (tt, label, shot) => ({
    name: label + ': each power supply has its own line and its own seat frame; nothing drawn at rest (the still is for a person to judge that the line lies on the body, not out round the handles)',
    eval: jw(
      async () => {
        const o = await window.__ownLineKit();
        return o.supplies(window.__values.label, window.__values.tt);
      },
      { tt, label },
    ),
    wait: 150,
    shot,
  });
  const memory = (tt, label, shot) => ({
    name: label + ': no memory module has its own line, and they share their seat frames as before',
    eval: jw(
      async () => {
        const o = await window.__ownLineKit();
        return o.memory(window.__values.label, window.__values.tt);
      },
      { tt, label },
    ),
    wait: 150,
    shot,
  });

  // ---- the player ----
  const [freshPlayer, reload] = fresh('?q=low#/g/GUIDE', 'the player: a fresh visit; the device asks for reduced motion, so a still is not kept waiting for a step to play');
  const player = [{ ...freshPlayer, media: { 'prefers-reduced-motion': 'reduce' } }, reload];
  for (const [width, height] of [[960, 540], [320, 568]]) {
    player.push(size(width, height));
    for (const name of ['studio', 'night', 'blueprint']) {
      player.push(look(name));
      for (const tt of [0, 0.5, 1]) player.push(heatsinks(tt, `${width} x ${height}, ${name}, the heatsinks at t = ${tt}`, `ol-${width}x${height}-${name}-heatsinks-t${String(tt).replace('.', '')}`));
    }
    player.push(look('studio'));
    for (const tt of [0, 1]) player.push(memory(tt, `${width} x ${height}, studio, the memory modules at t = ${tt}`, `ol-${width}x${height}-studio-memory-t${tt}`));
    if (width === 960) for (const tt of [0, 1]) player.push(supplies(tt, `${width} x ${height}, studio, the power supplies at t = ${tt}`, `ol-${width}x${height}-studio-supplies-t${tt}`));
  }
  player.push(size(960, 540));

  // ---- the print page ----
  const print = [
    {
      name: 'the print page: its address',
      eval: jw(async () => {
        const t = await window.__setup();
        history.replaceState(null, '', '?print=1#/g/' + t.picks.guide);
        return location.search + location.hash;
      }),
    },
    {
      name: 'the print page has drawn every picture; the picture of the heatsink step shows a line inside the blue; drawing that picture again leaves both heatsinks with their own line',
      reload: true,
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__walkKit();
        const o = await window.__ownLineKit();
        const g = window.__guide;
        const start = performance.now();
        let state = null;
        while (performance.now() - start < 60000) {
          state = g.print ? g.print.state() : null;
          if (state && state.state !== 'loading' && state.done) break;
          await t.sleep(200);
        }
        if (!t.need(!!state && state.done, 'the print page did not finish drawing within 60 s: ' + JSON.stringify(state))) return null;
        const n = o.stepNamed(/heatsink/i);
        const holder = document.querySelector('.print-step[data-step="' + n + '"]');
        const image = holder?.querySelector('img');
        if (!t.need(!!image, 'the print page has no picture for step ' + n)) return null;
        holder.scrollIntoView({ block: 'start' });
        await image.decode().catch(() => null);
        // Each row and each column of the picture: a run of tint, then 1 to 8 pixels of which one is clearly darker than
        // the tint, then tint again. (Tint: the blue of the step's colour; Studio is the look of every picture.)
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const paint = canvas.getContext('2d', { willReadFrequently: true });
        paint.drawImage(image, 0, 0);
        const data = paint.getImageData(0, 0, canvas.width, canvas.height).data;
        const rgbAt = (x, y) => {
          const at = (y * canvas.width + x) * 4;
          return [data[at], data[at + 1], data[at + 2]];
        };
        const tint = (c) => c[2] - c[0] > 60 && c[2] > 120 && c[2] >= c[1];
        const crossings = (length, at) => {
          let found = 0;
          let run = 0;
          for (let i = 0; i < length; i++) {
            if (!tint(at(i))) {
              run = 0;
              continue;
            }
            run += 1;
            if (run < 3) continue;
            // A run of tint ends here: what follows, up to 8 pixels, then tint again for 3.
            let j = i + 1;
            let dark = false;
            let lit = null;
            while (j < length && j - i <= 8 && !tint(at(j))) {
              const c = at(j);
              if (!lit) lit = at(i);
              if (o.ratio(c, lit) >= window.__values.standsOut && o.lum(c) < o.lum(lit)) dark = true;
              j += 1;
            }
            if (j > i + 1 && j - i <= 9 && dark && j + 2 < length && tint(at(j)) && tint(at(j + 1)) && tint(at(j + 2))) {
              found += 1;
              i = j - 1;
              run = 0;
            }
          }
          return found;
        };
        let rows = 0;
        let columns = 0;
        for (let y = 0; y < canvas.height; y++) if (crossings(canvas.width, (x) => rgbAt(x, y)) > 0) rows += 1;
        for (let x = 0; x < canvas.width; x++) if (crossings(canvas.height, (y) => rgbAt(x, y)) > 0) columns += 1;
        t.need(rows + columns >= 6, 'the print picture of step ' + n + ': only ' + rows + ' rows and ' + columns + ' columns run from the blue through something clearly darker back into the blue: no line shows between the heatsinks');
        // Drawing the picture of the step again (as the print page does) leaves the pose of that step: both heatsinks have their line.
        const picture = await g.pictures.step(n, 640, 360);
        const heats = k.stepParts[n].filter((id) => /heatsink/i.test(id));
        const lines = g.ownLines();
        t.need(!!picture && heats.length === 2 && heats.every((id) => lines.includes(id)), 'after the picture of step ' + n + ' was drawn the parts with their own line are ' + JSON.stringify(lines));
        await t.settle(6000, 400);
        const framesAtRest = await t.idle('the print page', 800);
        return { state, step: n, picture: [image.naturalWidth, image.naturalHeight], rows, columns, lines, framesAtRest };
      }, { standsOut: STANDS_OUT }),
      wait: 300,
      shot: 'ol-print-heatsink-step',
    },
  ];

  // ---- "Write the steps" ----
  const MESSY = file('steps-messy.xlsx');
  const heatsinkRow = (label, shot) => ({
    name: label + ': the row "2 x Heatsink", "Show in the picture": both heatsinks have their own line, and no two marks lie on one another; nothing drawn at rest',
    eval: jw(
      async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const m = await window.__markKit();
        const g = window.__guide;
        const w = g.write;
        const row = w.rows().find((each) => each.pieces === 2 && /heatsink/i.test(each.text) && !w.marksOf(each.key).asked);
        if (!t.need(!!row, 'steps-messy.xlsx has no settled row of two heatsinks')) return null;
        const heading = await k.showRow(row.key);
        if (!heading) return null;
        await k.press(heading.id.replace(/-title$/, '-show'), 300);
        await m.rest();
        const ids = w.marksOf(row.key).ids;
        const lines = g.ownLines();
        const marks = m.marks();
        const label = window.__values.label;
        t.need(ids.length === 2 && ids.every((id) => lines.includes(id)), label + ': the parts with their own line are ' + JSON.stringify(lines) + ', not the two heatsinks ' + JSON.stringify(ids));
        t.need(marks.reduce((sum, mark) => sum + mark.count, 0) === 2, label + ': the marks stand for ' + marks.reduce((sum, mark) => sum + mark.count, 0) + ' pieces, not 2');
        const touching = m.touching(marks);
        t.need(touching.length === 0, label + ': marks lie on one another: ' + touching.join('; '));
        const said = (document.getElementById('write-marked')?.innerText ?? '').replace(/\s+/g, ' ').trim();
        // "On show: part 1 of 2, the left one": the piece the sentence names is the one drawn there.
        t.need(/On show: part 1 of 2, the (left|right) one/.test(said), label + ': the sentence does not say which heatsink is on show: "' + said + '"');
        const side = m.sideWrong(marks, said, 2);
        t.need(marks.length === 2 && marks.some((mark) => mark.now), label + ': not two marks, one of them on show: ' + JSON.stringify(marks));
        t.need(!side, label + ': ' + side);
        const framesAtRest = await t.idle(label, 800);
        return { window: [innerWidth, innerHeight], lines, marks: marks.map((mark) => mark.kind + ' ' + mark.r + (mark.now ? ' on show' : '') + (mark.count > 1 ? ' x' + mark.count : '') + ' at ' + mark.x.toFixed(1) + ',' + mark.y.toFixed(1)), said, framesAtRest };
      },
      { label },
    ),
    wait: 200,
    shot,
  });
  /** Rows `from` to `from + ROWS_A_STEP - 1` of those that mark parts: as the keyboard arrives on each, and after "Show in the picture". */
  const everyRow = (batch) => ({
    name: `320 x 568, every row that marks parts, batch ${batch + 1}: as the keyboard arrives and after "Show in the picture", no two marks lie on one another; nothing drawn at rest`,
    eval: jw(
      async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const m = await window.__markKit();
        const w = window.__guide.write;
        const rows = w.rows().filter((row) => row.pieces > 0 && w.marksOf(row.key).ids.length > 0);
        const from = window.__values.batch * window.__values.many;
        const mine = rows.slice(from, from + window.__values.many);
        const out = [];
        for (const row of mine) {
          const heading = await k.showRow(row.key);
          if (!heading) continue;
          await m.rest();
          const arrived = m.marks();
          const touchingFirst = m.touching(arrived);
          t.need(touchingFirst.length === 0, 'the row "' + row.text + '" as the keyboard arrived (' + innerWidth + ' x ' + innerHeight + '): marks lie on one another: ' + touchingFirst.join('; '));
          await k.press(heading.id.replace(/-title$/, '-show'), 300);
          await m.rest();
          const shown = m.marks();
          const touching = m.touching(shown);
          t.need(touching.length === 0, 'the row "' + row.text + '" after "Show in the picture" (' + innerWidth + ' x ' + innerHeight + '): marks lie on one another: ' + touching.join('; '));
          const side = m.sideWrong(shown, (document.getElementById('write-marked')?.innerText ?? '').replace(/\s+/g, ' ').trim(), row.pieces);
          t.need(!side, 'the row "' + row.text + '" after "Show in the picture" (' + innerWidth + ' x ' + innerHeight + '): ' + side);
          await t.idle('the row "' + row.text + '" after "Show in the picture"', 600);
          out.push(row.text.slice(0, 40) + ': ' + arrived.length + ' marks, then ' + shown.length + ' (' + shown.filter((mark) => mark.kind === 'pin').length + ' pins, ' + shown.filter((mark) => mark.count > 1).length + ' counts)');
        }
        const seen = Number(sessionStorage.getItem('ol:rows') ?? '0') + mine.length;
        sessionStorage.setItem('ol:rows', String(seen));
        return { rows: rows.length, visited: seen, out };
      },
      { batch, many: ROWS_A_STEP },
    ),
    wait: 200,
    shot: `ol-write-320x568-rows-batch-${batch + 1}`,
  });
  const write = [
    ...fresh('?q=low#/g/GUIDE/write', '"Write the steps": a fresh visit'),
    ready,
    { name: 'the harness puts steps-messy.xlsx into the file control', files: { selector: '#write-file', paths: [MESSY] }, wait: 600 },
    {
      name: '"Continue": the review opens',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        await k.wait(() => w.screen() === 'found', '"What we found"', 20000);
        await t.sleep(200);
        await k.press('found-continue', 300);
        await k.wait(() => w.screen() === 'review', 'the review', 20000);
        await w.settled();
        sessionStorage.setItem('ol:rows', '0');
        return w.state();
      }),
    },
    heatsinkRow('960 x 540', 'ol-write-960x540-heatsinks-after-show'),
    size(390, 844),
    heatsinkRow('390 x 844', 'ol-write-390x844-heatsinks-after-show'),
    size(320, 568),
    heatsinkRow('320 x 568', 'ol-write-320x568-heatsinks-after-show'),
    ...Array.from({ length: ROW_STEPS }, (_, batch) => everyRow(batch)),
    {
      name: 'every row that marks parts was visited',
      eval: jw(async () => {
        const t = await window.__setup();
        const w = window.__guide.write;
        const rows = w.rows().filter((row) => row.pieces > 0 && w.marksOf(row.key).ids.length > 0).length;
        const seen = Number(sessionStorage.getItem('ol:rows') ?? '0');
        t.need(seen >= rows, 'only ' + seen + ' of the ' + rows + ' rows that mark parts were visited at 320 x 568: the run needs more batches');
        return { rows, seen };
      }),
    },
    size(960, 540),
  ];

  return { 'own-lines': [...player, ...print, ...write, { name: 'verdict', eval: js(verdict) }] };
}
