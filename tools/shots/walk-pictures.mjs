// The step lists for the PICTURE of a step (tools/shots/make-steps.mjs writes them out):
//
//   walk-pictures   the contact sheet. Every step of the guide at t = 0 and t = 1 at 960 x 540 (and the
//                   first numbered step at t = 0.5), four or five steps in Blueprint and in Night Lab, then
//                   every step at t = 0 on a phone (375 x 812). Each still checks what the picture must
//                   show: the step's pieces inside the free area, enough of their seats in plain sight,
//                   a see-through copy and a dashed outline for each piece that waits, no copy once it is
//                   in, a number on every numbered fastener (with a shape for each state), A and B on
//                   every cable at two different places, "Here" on a step with no shape, nothing of the
//                   step's own faded, and nothing drawn at rest. Also, at the start of every step: the
//                   place the pieces go is in sight past the piece in hand as well as past what is built;
//                   a mark behind one of the step's own pieces is drawn as behind (worked out here from the
//                   parts' boxes and the camera's angles); cable ends are numbered when a step has several
//                   cables, on the picture and on the card alike, and stand off on leaders when they are
//                   close together; frames of "Here" do not cross; a floor word on show is whole and in
//                   plain sight, and when neither is on show the FRONT tag is, pointing the right way; a
//                   step seen from the rear says so in words on that tag ("Seen from the rear"), in the
//                   description of the 3D view and in the sentence said on arrival, and one seen from the
//                   front says none of it (the camera's own angle decides, and the rule agrees with it); no
//                   number is drawn at full strength while something solid stands in front of its hole
//                   (every fitted part is tried on its real surface); no outline of a seat is drawn through
//                   a solid part; and the view from straight above takes in the machine from side to side.
//                   Long: run it in batches (--from N --count 12).
//   walk-routes     the same step reached by Next, by Back, from the Steps list, by a cold link and by
//                   "Continue": the same pose, the same viewpoint and the same faded parts each time; the
//                   same for a step held by a warning, for one played after confirming, and with reduced motion.
//   walk-big        (640 x 360, the stand-in copied 20 times) script time for one frame of a step with every
//                   mark on, on the big copy and on the stand-in; and whether any piece passes through a
//                   fitted part on its way in.
//
// Nothing here is typed in by hand: which step is numbered, has cables, has no shape, slides in
// from a side or is held by a warning is read from guide.json when the list is written, and every
// expected value is worked out in the page from the files the site serves.

/**
 * At the start of a step, at least this share of the place its pieces go must be in sight, counting
 * the piece in hand as in the way (see Engine.stepPlaceSight: spots spread evenly over the
 * surface of each seat, the underside included, so even a piece in full view scores well under 1).
 * Measured on the stand-in at 960 x 540 when this was written: 0.50 to 0.97 for the fourteen steps.
 * From where the camera stood before it counted the piece in hand, the GPU board (step 10) scored
 * 0.26 and the GPU modules (step 11) 0.35.
 */
const PLACE_BAR = 0.45;

/** What the steps of a guide are, from the guide file and the parts list. */
function stepFacts(guide, parts) {
  const callouts = guide.callouts ?? {};
  const partIds = new Set(parts.parts.map((part) => part.id));
  // A piece that is a ready-built unit: a group of the model, or a list of several parts.
  const isUnit = (piece) => (Array.isArray(piece) ? piece.length > 1 : !partIds.has(piece));
  return guide.steps.map((step, index) => {
    const items = step.items.map((item) => ({ item, binding: guide.bindings[item.use] }));
    const shaped = items.filter(({ binding }) => binding && Array.isArray(binding.pieces) && binding.pieces.length > 0);
    return {
      n: index + 1,
      id: step.id,
      gates: (step.before ?? []).filter((key) => callouts[key]?.level === 'warning'),
      numbered: items.some(({ item }) => item.numbered),
      // The view the guide file asks for, when it asks for one.
      view: (step.camera && step.camera.view) || null,
      // Per cable of the step, in order: where its two ends are (the first and last point of its route), when the guide gives a route.
      cableEnds: items.filter(({ item }) => item.cable).map(({ item }) => (Array.isArray(item.cable.route) && item.cable.route.length >= 2 ? [item.cable.route[0], item.cable.route[item.cable.route.length - 1]] : null)),
      // The pieces of each numbered item, in the order they go in (the order of the binding's pieces).
      numberedPieces: items.filter(({ item }) => item.numbered).flatMap(({ binding }) => (binding && Array.isArray(binding.pieces) ? binding.pieces : [])),
      // The step's own pieces that can hide a mark: everything with a shape that is not a cable.
      solidPieces: shaped.filter(({ item }) => !item.cable).flatMap(({ binding }) => binding.pieces),
      cables: items.filter(({ item }) => item.cable).length,
      // Cables that have a shape of their own in the model and a route in the guide: marked by the route, not by an outline.
      routedShapes: items.filter(({ item, binding }) => item.cable && item.cable.route && binding && Array.isArray(binding.pieces) && binding.pieces.length > 0).length,
      shapedCables: items.filter(({ item, binding }) => item.cable && binding && Array.isArray(binding.pieces) && binding.pieces.length > 0).length,
      noShape: shaped.length === 0 && !items.some(({ item }) => item.cable),
      sideEntry: items.some(({ item }) => item.move && item.move.from && item.move.from !== 'above' && item.move.from !== 'below'),
      units: shaped.reduce((sum, { binding }) => sum + binding.pieces.filter(isUnit).length, 0),
      moves: shaped.length > 0 || items.some(({ item }) => item.cable),
    };
  });
}

// Helpers in the page for the picture checks.
const pictureKit = async () => {
  if (window.__p) return window.__p;
  const g = window.__guide;
  const t = await window.__setup();
  const k = await window.__walkKit();
  const w = g.walk;
  const p = {};
  // ---- for working out, apart from the viewer, whether a spot is behind one of the step's own pieces ----
  const groupIds = new Set(t.file.groups.map((group) => group.id));
  // The parts of a piece: a part id, a group id (everything under it), or a list of part ids.
  p.idsOf = (piece) => (Array.isArray(piece) ? piece : [piece]).flatMap((id) => (t.byId[id] ? [id] : groupIds.has(id) ? t.parts.filter((part) => part.id.startsWith(id + '/')).map((part) => part.id) : []));
  // The box round a piece where it is drawn right now.
  p.boxNow = (piece) => {
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    for (const id of p.idsOf(piece)) {
      const box = g.partBox(id);
      if (!box) continue;
      for (let axis = 0; axis < 3; axis++) {
        low[axis] = Math.min(low[axis], box[0][axis]);
        high[axis] = Math.max(high[axis], box[1][axis]);
      }
    }
    return low[0] <= high[0] ? [low, high] : null;
  };
  // The middle of a piece where it sits when fitted (from the bundle).
  p.seatMiddle = (piece) => {
    const ids = p.idsOf(piece);
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    for (const id of ids) {
      for (let axis = 0; axis < 3; axis++) {
        low[axis] = Math.min(low[axis], t.byId[id].bbox[0][axis]);
        high[axis] = Math.max(high[axis], t.byId[id].bbox[1][axis]);
      }
    }
    return ids.length ? low.map((v, axis) => (v + high[axis]) / 2) : null;
  };
  const vec = (name) => {
    const { axis, sign } = t.axisOf(name);
    return [0, 1, 2].map((each) => (each === axis ? sign : 0));
  };
  const up = vec(t.file.up);
  const front = vec(t.file.front);
  const right = [up[1] * front[2] - up[2] * front[1], up[2] * front[0] - up[0] * front[2], up[0] * front[1] - up[1] * front[0]];
  // From the machine towards a camera `turn` degrees round from straight in front (to the viewer's right) and `tilt` degrees up.
  p.towards = (turn, tilt) => {
    const a = (turn * Math.PI) / 180;
    const b = (tilt * Math.PI) / 180;
    return [0, 1, 2].map((axis) => front[axis] * Math.cos(a) * Math.cos(b) + right[axis] * Math.sin(a) * Math.cos(b) + up[axis] * Math.sin(b));
  };
  // True when the line from `spot` along `dir` passes through `box`.
  p.through = (spot, dir, box) => {
    let enter = 0;
    let leave = Infinity;
    for (let axis = 0; axis < 3; axis++) {
      if (Math.abs(dir[axis]) < 1e-9) {
        if (spot[axis] < box[0][axis] || spot[axis] > box[1][axis]) return false;
        continue;
      }
      const a = (box[0][axis] - spot[axis]) / dir[axis];
      const b = (box[1][axis] - spot[axis]) / dir[axis];
      enter = Math.max(enter, Math.min(a, b));
      leave = Math.min(leave, Math.max(a, b));
      if (enter > leave) return false;
    }
    return true;
  };
  // Is a spot behind one of these boxes, for a camera at about these angles? The viewer judges it
  // from exactly where the camera stands; here the lines of sight are taken as parallel, so the
  // answer is tried for the angles a little either way as well: 'yes' or 'no' only when they all
  // agree, else 'close' (too near an edge of a piece to call from here).
  p.behind = (spot, boxes, view) => {
    let hits = 0;
    let tries = 0;
    for (const turn of [-9, 0, 9]) {
      for (const tilt of [-7, 0, 7]) {
        const dir = p.towards(view.turnDeg + turn, Math.min(89, Math.max(1, view.tiltDeg + tilt)));
        tries += 1;
        if (boxes.some((box) => !(spot.every((v, axis) => v >= box[0][axis] - 2 && v <= box[1][axis] + 2)) && p.through(spot, dir, box))) hits += 1;
      }
    }
    return hits === tries ? 'yes' : hits === 0 ? 'no' : 'close';
  };
  // A tick box that is not ticked is an empty box: a clear fill, and an edge that stands out on the
  // card (3 to 1 or better). (In a dark look the browser's own box is a filled dark square, which
  // reads as ticked or switched off.)
  p.tickBox = (label) => {
    const box = [...document.querySelectorAll('.step-card .check-row input[type="checkbox"]')].find((input) => !input.checked);
    if (!box) return 'no empty tick box on show';
    const style = getComputedStyle(box);
    const card = getComputedStyle(document.querySelector('.step-card')).backgroundColor;
    const panel = t.rgb(card).a > 0.5 ? card : t.colourOf('--surface');
    const fill = t.rgb(style.backgroundColor);
    t.need(fill.a <= 0.05, label + ': an empty tick box is filled with ' + style.backgroundColor);
    t.need(parseFloat(style.borderTopWidth) >= 2 && style.borderTopStyle === 'solid' && t.contrast(style.borderTopColor, panel) >= 3, label + ': the edge of an empty tick box is ' + style.borderTopWidth + ' ' + style.borderTopStyle + ' ' + style.borderTopColor + ', ' + t.round(t.contrast(style.borderTopColor, panel)) + ' to 1 against the card');
    const size = box.getBoundingClientRect();
    t.need(size.width >= 20 && size.height >= 20, label + ': a tick box is drawn ' + Math.round(size.width) + ' x ' + Math.round(size.height) + ' px');
    return { fill: style.backgroundColor, edge: style.borderTopColor, edgeAgainstCard: t.round(t.contrast(style.borderTopColor, panel)) };
  };
  p.rest = async () => {
    await w.settled();
    await t.settle(9000, 450);
    await w.settled();
  };
  // Puts step n on screen through the player (so the card is the step's own), then at the moment tt with nothing held.
  p.still = async (n, tt, first) => {
    await w.ready;
    if (first || w.player().n !== n || w.player().mode !== 'build') await w.start(n);
    w.show(n, tt);
    await p.rest();
  };
  // Everything a still must show. `facts` is the step as the guide file describes it.
  p.check = (label, facts, tt) => {
    const n = facts.n;
    const state = w.state();
    const row = w.steps()[n - 1];
    if (!t.need(!!row, label + ': the guide has no such step')) return {};
    t.need(state.mode === 'build' && state.n === n && !state.playing, label + ': the viewer is not resting on that step: ' + JSON.stringify(state));
    t.need(state.moves ? state.t === tt : state.t === 1, label + ': the moment inside the step is ' + state.t);
    const key = w.poseKey();
    t.need(key === w.expectedPoseKey(n, state.moves ? tt : 1), label + ': what is drawn is not the pose the rule gives; ' + k.diff(key, w.expectedPoseKey(n, state.moves ? tt : 1)));
    // The step's pieces (where they are now) and its marks are inside the area the panels leave free.
    const own = k.stepParts[n];
    const outside = own.filter((id) => {
      const spot = g.screenPos(id);
      return !spot || !spot.visible || !t.inFree(spot);
    });
    t.need(outside.length <= Math.floor(own.length * 0.1), label + ': ' + outside.length + ' of this step\'s ' + own.length + ' parts are outside the free area or off the picture, e.g. ' + outside[0]);
    const marks = w.marks();
    const offMarks = marks.filter((mark) => !mark.visible || !t.inFree(mark));
    t.need(offMarks.length === 0, label + ': ' + offMarks.length + ' mark(s) are outside the free area: ' + offMarks.map((mark) => mark.label).join(' '));
    // Enough of where the pieces go is in plain sight (a faded part counts as out of the way).
    const sight = w.sight();
    t.need(sight >= 0.6, label + ': only ' + Math.round(sight * 100) + '% of the lines of sight to where the pieces go are clear');
    // Nothing of the step's own is faded, and nothing that is not fitted yet.
    const faded = w.faded();
    const wrong = faded.filter((id) => !(k.fit[id] < n));
    t.need(wrong.length === 0, label + ': faded for the step, though it is this step\'s own or not fitted yet: ' + wrong.join(', '));
    // The marks at the seats: a see-through copy for each piece that waits, a dashed outline round every seat.
    const seat = w.seatMarks();
    const travel = row.movers - facts.shapedCables;
    const outlined = row.movers - facts.routedShapes;
    if (state.moves && tt === 0) {
      t.need(seat.ghosts === travel, label + ': ' + seat.ghosts + ' see-through copies at the seats; ' + travel + ' piece(s) are waiting');
      t.need(travel === 0 || seat.trails >= 1, label + ': no dashed line from a waiting piece to its seat');
    }
    if (tt === 1) t.need(seat.ghosts === 0 && seat.trails === 0, label + ': with everything in place there are still ' + seat.ghosts + ' see-through copies and ' + seat.trails + ' dashed lines');
    t.need(seat.outlines === outlined, label + ': ' + seat.outlines + ' piece(s) have a dashed outline round their seat; ' + outlined + ' should');
    // Numbers on numbered fasteners.
    const numbers = marks.filter((mark) => mark.kind === 'number');
    t.need(numbers.length === row.numbered, label + ': ' + numbers.length + ' number(s) on the picture; the step has ' + row.numbered + ' numbered fastener(s)');
    if (row.numbered > 0) {
      const states = numbers.map((mark) => mark.state).join(' ');
      if (tt === 0) t.need(numbers[0].state === 'now' && numbers.slice(1).every((mark) => mark.state === 'todo'), label + ': before anything moves the numbers say: ' + states);
      if (tt === 1) t.need(numbers.every((mark) => mark.state === 'done'), label + ': with everything in place the numbers say: ' + states);
      if (tt > 0 && tt < 1) t.need(['todo', 'now', 'done'].every((each) => numbers.some((mark) => mark.state === each)), label + ': part of the way in, the numbers do not show all three states: ' + states);
    }
    // No number lies over another: numbers closer together than their own width stand off their holes on leaders.
    {
      const shown = numbers.filter((mark) => mark.visible);
      let least = Infinity;
      for (let a = 0; a < shown.length; a++) for (let b = a + 1; b < shown.length; b++) least = Math.min(least, Math.hypot(shown[a].x - shown[b].x, shown[a].y - shown[b].y));
      t.need(shown.length < 2 || least >= 22, label + ': two of the numbers are ' + Math.round(least) + ' px apart on the picture: one lies over the other');
    }
    // A step with numbered pieces is seen from the place, among those allowed at the end the rule chose, from which
    // most of its holes are in plain sight. Before anything moves: the camera stands at the place the viewer says it
    // took; no other place it tried shows more holes (unless it shows clearly less of where the piece in hand goes);
    // every place tried is at the same end; and the holes the page draws as in plain sight are as many as the viewer
    // counted from that place (the checks further down say, apart from the viewer, that each of those marks is honest).
    let holes = null;
    if (row.numbered > 0 && tt === 0) {
      const stands = w.holeStands();
      const taken = stands.find((each) => each.chosen);
      if (stands.length > 0 && t.need(!!taken, label + ': the step has numbered pieces and ' + stands.length + ' places were tried, but none is marked as taken')) {
        const here = g.viewpoint();
        const off = Math.abs(((here.turnDeg - taken.turn + 540) % 360) - 180);
        t.need(off <= 1 && Math.abs(here.tiltDeg - taken.tilt) <= 1, label + ': the place taken for the numbered holes is ' + Math.round(taken.turn) + ' degrees round, ' + Math.round(taken.tilt) + ' up; the camera stands at ' + Math.round(here.turnDeg) + ', ' + Math.round(here.tiltDeg));
        const rear = (turn) => Math.abs(((((turn + 180) % 360) + 360) % 360) - 180) > 90;
        t.need(stands.every((each) => rear(each.turn) === rear(stands[0].turn)), label + ': a place at the other end of the machine was tried for the numbered holes: ' + stands.map((each) => Math.round(each.turn)).join(', '));
        const better = stands.filter((each) => each.plain > taken.plain && each.place >= stands[0].place - 0.05);
        t.need(better.length === 0, label + ': ' + taken.plain + ' of ' + row.numbered + ' holes are in plain sight from the place taken; ' + better.map((each) => each.plain + ' from ' + Math.round(each.turn) + '/' + Math.round(each.tilt)).join(', ') + ' would show more');
        const plainNow = numbers.filter((mark) => mark.visible && !mark.covered).length;
        t.need(plainNow === taken.plain, label + ': the viewer counted ' + taken.plain + ' holes in plain sight from the place taken; the page draws ' + plainNow + ' numbers as in plain sight');
        holes = taken.plain + ' of ' + row.numbered + ' in plain sight from ' + Math.round(taken.turn) + '/' + Math.round(taken.tilt) + ' (the rule alone: ' + stands[0].plain + ' from ' + Math.round(stands[0].turn) + '/' + Math.round(stands[0].tilt) + ')';
      }
    }
    // A numbered piece that stays behind a part which is already fitted cannot be shown in plain sight from the place
    // taken; the card then says which, in one plain line, and the description of the 3D view for a screen reader points
    // at that line. Apart from the line itself: the viewer is asked, for each number, which fitted parts stand between
    // the camera and its hole on their real surfaces; the line names exactly the numbers that have one, and a step with
    // none has no such line. Before anything moves, with the camera where the step put it.
    let behindLine = null;
    let behindPlace = '';
    let behindNote = null;
    if (tt === 0) {
      const blocked = w.markBlockers().filter((mark) => mark.kind === 'number' && mark.behind.length > 0).map((mark) => Number(mark.label)).sort((a, b) => a - b);
      const told = w.behind();
      t.need(JSON.stringify(told) === JSON.stringify(blocked), label + ': a fitted part stands in front of the hole of number(s) ' + (blocked.join(', ') || 'none') + ' from here; the viewer says ' + (told.join(', ') || 'none') + ' stay behind a part');
      // In sight on the picture itself as well: a short note beside a copy of each such mark, over no number and not over the tag (see t.behindNote).
      behindNote = t.behindNote(label, blocked);
      const line = document.getElementById('step-behind');
      const pointsAt = (document.getElementById('stage').getAttribute('aria-describedby') || '').split(/\s+/).includes('step-behind');
      if (blocked.length === 0) t.need(!line && !pointsAt, label + ': no number stays behind a fitted part, and the card has a line about it' + (line ? ': "' + line.textContent.trim() + '"' : ' named in the description of the 3D view'));
      else {
        const last = blocked[blocked.length - 1];
        const wanted = blocked.length === 1 ? 'Number ' + last + ' is behind another part. Its mark is fainter, with a dashed edge.' : 'Numbers ' + blocked.slice(0, -1).join(', ') + ' and ' + last + ' are behind other parts. Their marks are fainter, with a dashed edge.';
        behindLine = line ? line.textContent.replace(/\s+/g, ' ').trim() : '(no line)';
        t.need(!!line && !!line.closest('.step-card') && !line.closest('[aria-hidden="true"]') && behindLine === wanted, label + ': number(s) ' + blocked.join(', ') + ' stay behind a fitted part; the card says "' + behindLine + '", it should say "' + wanted + '"');
        t.need(pointsAt, label + ': the description of the 3D view for a screen reader does not point at the line about numbers behind a part');
        // The line stands directly under "You need", above the tool and the torque. Whether it shows without scrolling is reported, not asked:
        // on a card too short for its title, its warnings, the tool and the torque together with the list of what is needed, it is one scroll away.
        const fact = line ? line.closest('.fact') : null;
        const card = line ? line.closest('.step-card') : null;
        const band = card ? card.querySelector('.facts-key') : null;
        t.need(!!fact && !!fact.previousElementSibling && fact.previousElementSibling.dataset.fact === 'need', label + ': the line about numbers behind a part does not stand directly under "You need"');
        t.need(!band || !fact || !!(fact.compareDocumentPosition(band) & Node.DOCUMENT_POSITION_FOLLOWING), label + ': the line about numbers behind a part comes after the tool and the torque in the card');
        if (fact && card) {
          const r = fact.getBoundingClientRect();
          const c = card.getBoundingClientRect();
          const foot = band && card.dataset.pin === 'true' ? Math.min(c.bottom, band.getBoundingClientRect().top) : c.bottom;
          behindPlace = r.top >= c.top - 0.5 && r.bottom <= foot + 0.5 ? ' [whole in view on arrival]' : ' [on arrival it runs from ' + Math.round(r.top) + ' to ' + Math.round(r.bottom) + ' px; the card shows ' + Math.round(c.top) + ' to ' + Math.round(foot) + ' px]';
        }
        for (const mark of numbers.filter((each) => blocked.includes(Number(each.label)) && each.visible)) t.need(mark.covered, label + ': the card says the mark of number ' + mark.label + ' is fainter with a dashed edge, and it is drawn as in plain sight');
      }
    }
    // A and B on every cable, at two different places; numbered (1A, 1B, 2A, 2B) when the step has more than one cable.
    const ends = marks.filter((mark) => mark.kind === 'end');
    t.need(ends.length === row.cables * 2, label + ': ' + ends.length + ' cable end mark(s); the step has ' + row.cables + ' cable(s)');
    // Where a mark's spot is: the mark itself, or (when it stands off on a leader) the far end of its leader.
    const spotOf = (mark) => ({ x: mark.spotX === undefined ? mark.x : mark.spotX, y: mark.spotY === undefined ? mark.y : mark.spotY });
    const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    for (let at = 0; at + 1 < ends.length; at += 2) {
      const a = ends[at];
      const b = ends[at + 1];
      const number = row.cables > 1 ? String(at / 2 + 1) : '';
      t.need(a.label === number + 'A' && b.label === number + 'B' && apart(a, b) >= 20, label + ': the two ends of a cable are marked ' + a.label + ' and ' + b.label + ', ' + Math.round(apart(a, b)) + ' px apart; they should read ' + number + 'A and ' + number + 'B');
      // The two marks do not cover the cable that runs between them: a stretch of it at least as long as a
      // fingertip shows between the two badges (28 px across), or both stand off their spots on leaders.
      const between = apart(spotOf(a), spotOf(b));
      t.need(between >= 28 + 44 || (a.spotX !== undefined && b.spotX !== undefined), label + ': the ends of cable ' + (at / 2 + 1) + ' are ' + Math.round(between) + ' px apart on the picture and their marks sit on them: the marks cover the cable');
    }
    // Any two ends close together on the picture (under 120 px apart) stand off their spots, away from each other; no other mark has a leader.
    ends.forEach((mark, index) => {
      const near = ends.some((other, at) => at !== index && apart(spotOf(mark), spotOf(other)) < 120);
      t.need(near === (mark.spotX !== undefined), label + ': the end ' + mark.label + (near ? ' is close to another end and does not stand off it' : ' stands off its spot though no other end is near'));
      if (mark.spotX !== undefined) t.need(apart(mark, spotOf(mark)) >= 24 && t.inFree(spotOf(mark)), label + ': the end ' + mark.label + ' stands only ' + Math.round(apart(mark, spotOf(mark))) + ' px off its spot, or its spot is outside the free area');
    });
    // The card names the ends as the picture does.
    const onCard = [...document.querySelectorAll('.step-card .end-mark')].map((element) => element.textContent.trim()).join(' ');
    t.need(onCard === ends.map((mark) => mark.label).join(' '), label + ': the card marks the cable ends "' + onCard + '", the picture "' + ends.map((mark) => mark.label).join(' ') + '"');
    const cables = w.cables();
    t.need(cables.length === row.cables && cables.every((cable) => (tt === 1 ? cable.drawn === 1 : tt === 0 ? cable.drawn === 0 : true)), label + ': the cables are drawn ' + JSON.stringify(cables));
    // The dashed route of each cable is drawn twice, and the two are not alike: the stretch in plain sight
    // (drawn only where nothing stands in front of it), and the stretch behind something (drawn over
    // everything, later, thinner and much quieter), so a covered stretch reads as behind and not as lying on top.
    // Read from what is drawn (the lines' own width, strength and depth test), for every cable that has a route.
    const passes = w.routePasses();
    const routed = cables.filter((cable) => cable.route).length;
    t.need(passes.length === routed, label + ': ' + passes.length + ' cable route(s) are drawn in two passes; the step has ' + routed + ' cable(s) with a route');
    for (const each of passes) {
      const { inSight, behind } = each;
      const where = label + ', the route of cable ' + (passes.indexOf(each) + 1);
      t.need(inSight.shown && behind.shown, where + ': the stretch in plain sight is ' + (inSight.shown ? 'drawn' : 'not drawn') + ' and the stretch behind something is ' + (behind.shown ? 'drawn' : 'not drawn'));
      t.need(inSight.testsDepth && !behind.testsDepth, where + ': the pass for the stretch in plain sight ' + (inSight.testsDepth ? 'stops' : 'does not stop') + ' where something stands in front; the pass for the covered stretch ' + (behind.testsDepth ? 'stops there too, so nothing shows behind a part' : 'goes on'));
      t.need(behind.widthPx < inSight.widthPx - 0.4, where + ': the covered stretch is drawn ' + behind.widthPx + ' px wide and the stretch in plain sight ' + inSight.widthPx + ': it should be thinner');
      t.need(inSight.strength > 0.05 && behind.strength > 0.01 && behind.strength <= inSight.strength * 0.5 + 1e-6, where + ': the covered stretch is drawn at strength ' + behind.strength.toFixed(3) + ' and the stretch in plain sight at ' + inSight.strength.toFixed(3) + ': it should show, at no more than half of that');
      t.need(behind.order > inSight.order, where + ': the covered stretch is not drawn after the parts in front of it (order ' + behind.order + ' against ' + inSight.order + ')');
    }
    // No outline of a seat is drawn through a solid part. (For one round the outline of a piece that slides
    // in from a side was drawn a second time through the case, to show its bay; it read as a rectangle lying
    // across the wall and was taken out again. The promise now: every outline stops where something solid
    // stands in front of it, so a line never seems to lie on a wall it is behind.) Read from what is drawn.
    const outlines = w.outlinesDrawn();
    const throughWalls = outlines.filter((each) => each.shown && !each.testsDepth).length;
    t.need(throughWalls === 0, label + ': ' + throughWalls + ' of the ' + outlines.length + ' outline(s) round a seat are drawn through whatever stands in front of them');
    // "Here" on a step with no shape.
    const here = marks.filter((mark) => mark.kind === 'here');
    t.need(facts.noShape ? here.length >= 1 : here.length === 0, label + ': ' + here.length + ' "Here" mark(s) on a step that ' + (facts.noShape ? 'has no shape' : 'has pieces of its own'));
    // The page draws exactly these marks.
    const drawn = [...document.querySelectorAll('.picture-marks .pm')].filter((element) => !element.hidden);
    t.need(drawn.length === marks.length, label + ': the page draws ' + drawn.length + ' mark(s); the viewer reports ' + marks.length);
    const said = drawn.map((element) => (element.querySelector('.pm-text, .pm-word') || {}).textContent).join(' ');
    t.need(said === marks.map((mark) => mark.label).join(' '), label + ': the marks on the page read "' + said + '"');

    // ---- The piece in hand ----
    // At the start of a step the place its pieces go is in sight: past what is built, and past the piece in hand.
    const place = w.placeSight();
    if (state.moves && tt === 0) t.need(place >= window.__values.placeBar, label + ': only ' + Math.round(place * 100) + '% of the place the pieces go can be seen: the piece in hand (or something built) is in front of the rest');

    // ---- A mark behind one of the step's own pieces reads as behind ----
    // Worked out here, apart from the viewer: the boxes of the step's own pieces where they are now, the
    // camera's angles, and where each mark's spot is (a fastener's hole, a cable's end) from the files.
    const view = g.viewpoint();
    const ownBoxes = facts.solidPieces.map((piece) => p.boxNow(piece)).filter(Boolean);
    const spots3d = [...facts.numberedPieces.map((piece) => p.seatMiddle(piece)), ...facts.cableEnds.flatMap((pair) => pair || [null, null])];
    const called = { behind: 0, clear: 0, close: 0 };
    // What really stands in front of each mark's spot: every fitted, solid part, tried on its real surface
    // from where the camera is (the marks themselves only try the step's own pieces and the body of the machine).
    const blockers = w.markBlockers();
    const inFrontOf = (mark) => (blockers.find((each) => each.kind === mark.kind && each.label === mark.label) || { behind: [] }).behind;
    [...numbers, ...ends].forEach((mark, index) => {
      const spot = spots3d[index];
      if (!spot) return;
      const expected = p.behind(spot, ownBoxes, view);
      called[expected === 'yes' ? 'behind' : expected === 'no' ? 'clear' : 'close'] += 1;
      if (expected === 'yes') t.need(mark.covered, label + ': the mark ' + mark.label + ' is behind one of this step\'s own pieces, and is drawn as if it lay on top of it');
      if (expected === 'no' && inFrontOf(mark).length === 0) t.need(!mark.covered, label + ': the mark ' + mark.label + ' is in plain sight, and is drawn as if it were behind a piece');
    });
    // No number is drawn at full strength while something solid stands in front of its hole (a case wall):
    // it would read as a screw that goes into the outside of that part.
    t.need(blockers.length === numbers.length + ends.length, label + ': the viewer looked in front of ' + blockers.length + ' mark(s); the step has ' + (numbers.length + ends.length));
    const onWalls = numbers.filter((mark) => mark.visible && !mark.covered && inFrontOf(mark).length > 0);
    t.need(onWalls.length === 0, label + ': ' + onWalls.length + ' number(s) are drawn at full strength though something solid stands in front of their hole: ' + onWalls.map((mark) => mark.label + ' behind ' + inFrontOf(mark).map((id) => id.split('/').pop()).join(', ')).join('; '));
    const behindBody = [...numbers, ...ends].filter((mark) => mark.covered && inFrontOf(mark).length > 0).map((mark) => mark.label).join(' ');
    // On the page: a covered mark is quieter and has a dashed edge; a leader is drawn for each mark that stands off.
    marks.forEach((mark, index) => {
      const element = drawn[index];
      if (!element || mark.kind === 'here') return;
      const style = getComputedStyle(element);
      t.need((element.dataset.covered === '1') === mark.covered, label + ': the mark ' + mark.label + ' on the page does not say whether it is behind a piece as the viewer does');
      if (mark.covered) t.need(parseFloat(style.opacity) <= 0.8 && style.borderTopStyle === 'dashed', label + ': the mark ' + mark.label + ' is behind a piece and is drawn at strength ' + style.opacity + ' with a ' + style.borderTopStyle + ' edge');
      else t.need(parseFloat(style.opacity) >= 0.99, label + ': the mark ' + mark.label + ' is in plain sight and is drawn at strength ' + style.opacity);
      // A number that is behind a piece is quiet, but its digit can still be read: 3 to 1 or better against its own
      // plate, whatever lies under the mark. Worked out from the colours the page gives it, as they are drawn: the whole
      // mark at its strength over black, over mid grey and over white (the digit over the plate; the plate over the picture).
      if (mark.covered && mark.kind === 'number') {
        const strength = parseFloat(style.opacity);
        const plate = t.rgb(style.backgroundColor);
        const ink = t.rgb(style.color);
        const mixed = (colour, share, under) => ({ r: colour.r * share + under * (1 - share), g: colour.g * share + under * (1 - share), b: colour.b * share + under * (1 - share) });
        const ratios = [0, 128, 255].map((under) => {
          const plateDrawn = mixed(plate, plate.a * strength, under);
          // The digit is solid inside the mark: over the plate where the plate is solid, and the mark as a whole is at its strength.
          const inside = mixed(ink, ink.a, plate.a >= 0.999 ? 0 : under);
          const digitDrawn = mixed(inside, strength, under);
          const [high, low] = [t.luminance(plateDrawn), t.luminance(digitDrawn)].sort((x, y) => y - x);
          return (high + 0.05) / (low + 0.05);
        });
        const least = Math.min(...ratios);
        t.need(least >= 3, label + ': the digit of the number ' + mark.label + ', which is behind a piece, is ' + t.round(least) + ' to 1 against its plate at worst (over black, grey, white: ' + ratios.map((ratio) => t.round(ratio)).join(', ') + '); it must be 3 to 1 or better');
        window.__behindDigit = Math.min(window.__behindDigit ?? Infinity, least);
      }
      const leader = element.querySelector('.pm-leader');
      const dot = element.querySelector('.pm-dot');
      t.need(!!leader && !!dot && (mark.spotX !== undefined) === !leader.hidden && (mark.spotX !== undefined) === !dot.hidden, label + ': the mark ' + mark.label + (mark.spotX !== undefined ? ' stands off its spot with no leader and dot drawn' : ' has a leader drawn though it sits on its spot'));
    });

    // ---- Frames of "Here" do not cross ----
    const frames = drawn.filter((element) => element.dataset.kind === 'here').map((element) => element.getBoundingClientRect());
    const crossing = frames.filter((a, i) => frames.some((b, j) => j > i && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)).length;
    t.need(crossing === 0, label + ': ' + crossing + ' frame(s) of "Here" cross another');

    // ---- Which way round the machine is ----
    // A floor word on show is whole, inside the free area, and (before anything moves) nothing stands in front of it.
    const words = g.floorWords();
    t.wordsWhole(label);
    if (tt === 0) for (const word of words) if (word.shown) t.need(word.hidden === 0, label + ': ' + Math.round(word.hidden * 100) + '% of the floor word ' + word.name + ' is behind a part or the piece in hand');
    // With neither on show, the FRONT tag is: at the edge of the free area on the side the front is, pointing that way.
    // And whenever the machine is seen from the rear the tag is on show whatever else is, and says so in words.
    const bearing = w.bearing();
    const tag = document.querySelector('.bearing');
    const anyWord = words.some((word) => word.shown);
    // Which end the camera is at, from its own angle alone: more than a quarter turn round from straight in front is the rear.
    const round = ((((view.turnDeg + 180) % 360) + 360) % 360) - 180;
    const cameraEnd = Math.abs(round) > 90 ? 'rear' : 'front';
    t.need(w.seenFrom(n) === cameraEnd, label + ': the rule says this step is seen from the ' + w.seenFrom(n) + '; the camera stands at the ' + cameraEnd + ' (' + Math.round(view.turnDeg) + ' degrees round)');
    t.need(!!bearing === (!anyWord || cameraEnd === 'rear'), label + ': ' + (bearing ? 'a floor word is on show, the machine is seen from the front, and the FRONT tag is on show as well' : cameraEnd === 'rear' ? 'the machine is seen from the rear, and the FRONT tag that says so is not on show' : 'neither floor word is on show, and the FRONT tag is not either'));
    t.need(!!tag && tag.hidden === !bearing && tag.getAttribute('aria-hidden') === 'true', label + ': the FRONT tag on the page is ' + (tag ? (tag.hidden ? 'hidden' : 'shown') + ', aria-hidden ' + tag.getAttribute('aria-hidden') : 'missing'));
    // The words: on the tag (text a person reads, not the arrow alone), in the description of the 3D view, and in what was said on arriving at the step.
    const seenWords = tag ? tag.querySelector('.bearing-seen') : null;
    const tagSays = seenWords && !seenWords.hidden && seenWords.getClientRects().length > 0 ? seenWords.textContent.trim() : '';
    const wantedWords = cameraEnd !== 'rear' ? '' : view.tiltDeg >= 78 ? 'Rear at the bottom' : 'Seen from the rear';
    t.need(tagSays === wantedWords, label + ': the camera is at the ' + cameraEnd + ' of the machine and the tag says "' + tagSays + '"' + (wantedWords ? '; it should say "' + wantedWords + '"' : '; it should say nothing about the rear'));
    const canvas = document.getElementById('stage');
    const described = (canvas.getAttribute('aria-describedby') || '').split(/\s+/).includes('stage-seen') ? (document.getElementById('stage-seen') || { textContent: '(missing)' }).textContent.trim() : '(the 3D view is not described by it)';
    const rearSentence = 'The picture shows the machine from the rear: left and right are the other way round in it.';
    t.need(described === (cameraEnd === 'rear' ? rearSentence : ''), label + ': the camera is at the ' + cameraEnd + ' and the description of the 3D view for a screen reader reads "' + described + '"');
    // (A step with numbers behind a part ends its sentence with the card's line about them, after the words about the rear: see below.)
    const arrivalWhole = w.said().filter((line) => /Step \d+ of \d+\./.test(line)).slice(-1)[0] || '';
    const lineAt = arrivalWhole.indexOf(' In the picture: ');
    const arrival = lineAt >= 0 ? arrivalWhole.slice(0, lineAt) : arrivalWhole;
    // Before anything moves, with the camera where the step put it: what was said on arrival ends with the card's line, word for word, or has none when the card has none.
    if (tt === 0 && new RegExp('Step ' + n + ' of \\d+\\.').test(arrival)) {
      const saidLine = lineAt >= 0 ? arrivalWhole.slice(lineAt + ' In the picture: '.length).trim() : null;
      t.need(saidLine === behindLine, label + ': the card ' + (behindLine ? 'says "' + behindLine + '"' : 'has no line about numbers behind a part') + ' and on arrival the page ' + (saidLine ? 'said "In the picture: ' + saidLine + '"' : 'said nothing about them'));
    }
    if (new RegExp('Step ' + n + ' of \\d+\\.').test(arrival)) t.need(arrival.endsWith(rearSentence) === (cameraEnd === 'rear'), label + ': the camera is at the ' + cameraEnd + ' and on arrival the page said: "...' + arrival.slice(-110) + '"');
    else t.need(false, label + ': the last step the page announced is not this one: "' + arrival.slice(0, 60) + '"');
    let pointing = null;
    if (bearing && tag) {
      const f = t.free();
      const box = tag.getBoundingClientRect();
      const word = tag.querySelector('.bearing-word');
      t.need(!!word && word.textContent.trim() === 'FRONT' && tag.textContent.trim() === 'FRONT' + wantedWords && !!tag.querySelector('svg') && bearing.end === cameraEnd, label + ': the FRONT tag reads "' + tag.textContent.trim() + '"' + (tag.querySelector('svg') ? '' : ' and has no arrow') + '; the viewer reports the ' + bearing.end);
      // The words can be read: at least 11 px tall letters, and 4.5 to 1 against the tag.
      if (wantedWords) {
        const style = getComputedStyle(seenWords);
        const plate = getComputedStyle(tag).backgroundColor;
        t.need(parseFloat(style.fontSize) >= 11 && t.contrast(style.color, plate) >= 4.5, label + ': "' + wantedWords + '" is written ' + style.fontSize + ' tall at ' + t.round(t.contrast(style.color, plate)) + ' to 1 against the tag');
      }
      t.need(box.left >= f.left - 1 && box.right <= f.right + 1 && box.top >= f.top - 1 && box.bottom <= f.bottom + 1, label + ': the FRONT tag is not wholly inside the free area: ' + JSON.stringify([box.left, box.top, box.right, box.bottom].map(Math.round)) + ' in ' + JSON.stringify(f));
      // Which way the front is on the picture, from the camera's angles alone: to the viewer's left when the camera is round to the right, and down the picture when the camera is in front.
      const a = (view.turnDeg * Math.PI) / 180;
      const wanted = (Math.atan2(Math.cos(a) * Math.sin((view.tiltDeg * Math.PI) / 180), -Math.sin(a)) * 180) / Math.PI;
      const off = Math.abs(((bearing.angleDeg - wanted + 540) % 360) - 180);
      t.need(off <= 20, label + ': the FRONT tag points ' + Math.round(bearing.angleDeg) + ' degrees round; from this camera the front is at about ' + Math.round(wanted));
      // At the edge, on the side it points to.
      const mid = { x: (f.left + f.right) / 2, y: (f.top + f.bottom) / 2 };
      const edge = Math.min(box.left - f.left, f.right - box.right, box.top - f.top, f.bottom - box.bottom);
      const along = (bearing.x - mid.x) * Math.cos((bearing.angleDeg * Math.PI) / 180) + (bearing.y - mid.y) * Math.sin((bearing.angleDeg * Math.PI) / 180);
      t.need(edge <= 24 && along > 0, label + ': the FRONT tag is ' + Math.round(edge) + ' px from the nearest edge of the free area' + (along > 0 ? '' : ', on the side away from the front'));
      // It does not lie over a mark.
      const over = drawn.filter((element) => !element.hidden).filter((element) => {
        const r = element.getBoundingClientRect();
        return r.left < box.right && box.left < r.right && r.top < box.bottom && box.top < r.bottom;
      }).length;
      t.need(over === 0, label + ': the FRONT tag lies over ' + over + ' mark(s)');
      pointing = Math.round(bearing.angleDeg);
    }

    // ---- Seen from straight above, the picture takes in the machine from side to side ----
    if (facts.view === 'top') {
      const f = t.free();
      const box = g.modelBox();
      t.need(!!box && box.left >= f.left - 1 && box.right <= f.right + 1, label + ': seen from above, the machine runs out of the free area at a side: ' + (box ? Math.round(box.left) + ' to ' + Math.round(box.right) : 'no box') + ' in ' + f.left + ' to ' + f.right);
    }
    return { n, t: state.t, behindLine: behindLine === null ? null : behindLine + behindPlace, behindNote, outlinesThroughWalls: throughWalls, routePasses: passes.map((each) => 'in sight ' + each.inSight.widthPx + ' px at ' + each.inSight.strength.toFixed(2) + ', behind ' + each.behind.widthPx + ' px at ' + each.behind.strength.toFixed(2)).join(' | '), view: w.viewKey().split('|').slice(0, 3).join(' '), sight: +sight.toFixed(2), place: +place.toFixed(2), faded: faded.map((id) => id.split('/').pop()), seat, marks: marks.length, behind: marks.filter((mark) => mark.covered).map((mark) => mark.label).join(' '), calledHere: called, leaders: marks.filter((mark) => mark.spotX !== undefined).map((mark) => mark.label).join(' '), behindTheBody: behindBody, front: anyWord && !bearing ? 'floor word' : pointing, end: cameraEnd, tagSays, holes };
  };
  window.__p = p;
  return p;
};

export function walkPictureRuns({ js, verdict, walkKit, guide, parts, costSteps }) {
  const KIT = `window.__walkKit = window.__walkKit || (${walkKit.toString()}); window.__pictureKit = window.__pictureKit || (${pictureKit.toString()});`;
  const jp = (fn, values) => KIT + ' ' + js(fn, values);
  const facts = stepFacts(guide, parts);
  const count = facts.length;
  const two = (n) => String(n).padStart(2, '0');
  const fresh = (media) => ({
    name: 'cold load; a fresh list of problems; nothing saved from an earlier visit' + (media ? '; the device asks for reduced motion, so a still is not kept waiting for a step to play' : ''),
    ...(media ? { media } : {}),
    eval: jp(async () => {
      const t = await window.__setup();
      sessionStorage.clear();
      for (const key of ['ag-progress:' + t.picks.guide, 'ag-reduce-motion', 'ag-single-keys']) localStorage.removeItem(key);
      history.replaceState(null, '', '?q=low#/g/' + t.picks.guide);
      return 'ready';
    }),
  });
  const reloaded = {
    name: 'the page is loaded again on the low tier',
    reload: true,
    eval: jp(async () => {
      const g = window.__guide;
      await window.__setup();
      await g.walk.ready;
      return { tier: g.quality().tier, check: g.walk.check().result, steps: g.walk.steps().length };
    }),
  };

  // ---- walk-pictures ----
  const still = (step, tt, prefix, first) => ({
    name: `step ${step.n} at t = ${tt}${prefix ? ' (' + prefix + ')' : ''}: the picture shows what the step needs`,
    eval: jp(
      async () => {
        const t = await window.__setup();
        const p = await window.__pictureKit();
        const { facts, tt, first, label } = window.__values;
        await p.still(facts.n, tt, first);
        const out = p.check(label, facts, tt);
        out.framesAtRest = await t.idle(label, 800);
        return out;
      },
      { facts: step, tt, first, placeBar: PLACE_BAR, label: (prefix ? prefix + ', ' : '') + 'step ' + step.n + ' at t = ' + tt },
    ),
    wait: 150,
    shot: `${prefix ? prefix + '-' : ''}step-${two(step.n)}-${tt === 0 ? 'ready' : tt === 1 ? 'placed' : 'part-way'}`,
  });
  const lookStep = (name) => ({
    name: `the look is ${name}`,
    eval: jp(
      async () => {
        const g = window.__guide;
        const t = await window.__setup();
        g.setLook(window.__values.name);
        await t.settle(6000, 400);
        t.need(g.look() === window.__values.name, 'the look is ' + g.look() + ', not ' + window.__values.name);
        const p = await window.__pictureKit();
        return { look: g.look(), tickBox: p.tickBox('the look ' + window.__values.name) };
      },
      { name },
    ),
  });
  const numbered = facts.find((step) => step.numbered);
  const firstCable = facts.find((step) => step.cables > 0 && step.shapedCables > 0);
  const routeOnly = facts.find((step) => step.cables > 0 && step.shapedCables === 0);
  // The step that brings in the most ready-built units.
  const many = [...facts].sort((a, b) => b.units - a.units)[0];
  const side = facts.find((step) => step.sideEntry);
  // In the other two looks: the first step, a cable with a shape, cables drawn from their route alone, a step of ready-built units, a side entry.
  const inLooks = [...new Set([facts[0], firstCable, routeOnly, many && many.units > 0 ? many : null, side].filter(Boolean))].sort((a, b) => a.n - b.n);
  const pictures = [fresh({ 'prefers-reduced-motion': 'reduce' }), reloaded];
  facts.forEach((step) => {
    pictures.push(still(step, 0, '', true));
    if (step === numbered) pictures.push(still(step, 0.5, '', false));
    pictures.push(still(step, 1, '', false));
  });
  for (const name of ['blueprint', 'night']) {
    pictures.push(lookStep(name));
    for (const step of inLooks) pictures.push(still(step, 0, name, true));
  }
  pictures.push(lookStep('studio'));
  pictures.push({
    name: 'a phone: 375 x 812',
    size: [375, 812],
    eval: jp(async () => {
      const t = await window.__setup();
      await t.settle(6000, 500);
      return { window: [innerWidth, innerHeight] };
    }),
  });
  facts.forEach((step) => pictures.push(still(step, 0, 'phone', true)));
  pictures.push({ name: 'the window and the motion setting are put back', size: [960, 540], media: {}, eval: jp(async () => (await window.__setup()).settle(6000, 500)) });
  pictures.push({ name: 'verdict', eval: js(verdict) });

  // ---- walk-routes ----
  const ok = (step) => step && step.gates.length === 0 && step.moves;
  // A step with a cable and no warning, whose neighbours have no warning either: reached five ways.
  const route = facts.find((step) => step.n > 2 && step.n < count && ok(step) && step.cables > 0 && ok(facts[step.n - 2]) && ok(facts[step.n])) ?? facts.find((step) => step.n > 2 && step.n < count && ok(step) && ok(facts[step.n - 2]) && ok(facts[step.n]));
  const held = facts.find((step) => step.gates.length > 0 && step.n < count);
  // A step with a warning, later than that one, whose step before has none.
  const confirmed = facts.find((step) => held && step.n > held.n + 1 && step.gates.length > 0 && facts[step.n - 2].gates.length === 0);
  const keep = (name, how, fn, extra = {}) => ({
    name,
    ...(extra.reload ? { reload: true } : {}),
    eval: jp(
      async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const p = await window.__pictureKit();
        const w = g.walk;
        const want = window.__values;
        await w.ready;
        await eval('(' + want.fn + ')')(w, want, t);
        await p.rest();
        const state = w.state();
        const label = 'step ' + want.n + ', ' + want.how;
        t.need(state.mode === 'build' && state.n === want.n && !state.playing && state.t === want.t && state.held === want.held, label + ': the viewer rests at ' + JSON.stringify(state) + ', not on step ' + want.n + ' at t = ' + want.t + (want.held ? ', held' : ''));
        const now = { pose: w.poseKey(), view: w.viewKey() };
        t.need(now.pose === w.expectedPoseKey(want.n, want.t), label + ': what is drawn is not the pose the rule gives');
        t.need(now.view !== '', label + ': the viewer reports no viewpoint');
        const all = JSON.parse(sessionStorage.getItem('walkRoutes') || '{}');
        const first = all[want.group];
        if (!first) all[want.group] = { how: want.how, ...now };
        else {
          t.need(first.pose === now.pose, label + ': the pose is not the one reached ' + first.how);
          t.need(first.view === now.view, label + ': the viewpoint or the faded parts are not those reached ' + first.how + ': ' + now.view + ' against ' + first.view);
        }
        // The viewpoint (not the pose) is also the same whatever the moment inside the step.
        if (want.sameViewAs && all[want.sameViewAs]) t.need(all[want.sameViewAs].view === now.view, label + ': the viewpoint or the faded parts differ from those of the same step at rest in place: ' + now.view + ' against ' + all[want.sameViewAs].view);
        sessionStorage.setItem('walkRoutes', JSON.stringify(all));
        const drawn = await t.idle(label, 800);
        return { how: want.how, view: now.view, framesAtRest: drawn };
      },
      { fn: fn.toString(), how, ...extra.values },
    ),
    wait: 150,
    ...(extra.shot ? { shot: extra.shot } : {}),
  });
  const address = (name, step) => ({
    name,
    eval: jp(
      async () => {
        const t = await window.__setup();
        const want = window.__values;
        if (want.place) await window.__guide.walk.start(want.place);
        if (want.forget) sessionStorage.removeItem('ag-acks:' + t.picks.guide);
        history.replaceState(null, '', '?q=low#/g/' + t.picks.guide + (want.step ? '?s=' + want.step : ''));
        return location.search + location.hash;
      },
      step,
    ),
  });
  const routes = [fresh(null), reloaded];
  if (route) {
    const at = { n: route.n, t: 1, held: false, group: 'rest' };
    routes.push(keep(`step ${route.n} by Next from step ${route.n - 1}`, 'by Next', async (w, want) => (await w.start(want.n - 1), await w.next()), { values: at, shot: 'route-next' }));
    routes.push(keep(`step ${route.n} by Back from step ${route.n + 1}: the same pose, viewpoint and faded parts`, 'by Back', async (w, want) => (await w.start(want.n + 1), await w.back()), { values: at, shot: 'route-back' }));
    routes.push(keep(`step ${route.n} from the Steps list: the same`, 'from the Steps list', async (w, want) => (await w.start(2), await w.goTo(want.n)), { values: at }));
    routes.push(address(`the address names step ${route.n}`, { step: route.n }));
    routes.push(keep(`step ${route.n} by a cold link: the same`, 'by a cold link', async () => {}, { values: at, reload: true, shot: 'route-link' }));
    routes.push(address(`the place is step ${route.n}; the address names no step`, { place: route.n }));
    routes.push(keep(`step ${route.n} by "Continue" after a new load: the same`, 'by Continue', async (w, want, t) => (t.need((w.resume() || {}).n === want.n, 'the saved place is ' + JSON.stringify(w.resume())), await w.start((w.resume() || { n: want.n }).n)), { values: at, reload: true }));
  }
  if (held) {
    const at = { n: held.n, t: 0, held: true, group: 'held' };
    routes.push(address('the warnings read in this visit are forgotten; the address names no step', { forget: true }));
    routes.push(keep(`step ${held.n}, held by its warning, from the start card`, 'from the start card', async (w, want) => w.start(want.n), { values: at, reload: true, shot: 'route-held' }));
    routes.push(keep(`step ${held.n}, held, by Back from step ${held.n + 1}: the same`, 'by Back', async (w, want) => (await w.start(want.n + 1), await w.back()), { values: at }));
    routes.push(address(`the address names step ${held.n}`, { step: held.n }));
    routes.push(keep(`step ${held.n}, held, by a cold link: the same`, 'by a cold link', async () => {}, { values: at, reload: true }));
  }
  if (confirmed) {
    const at = { n: confirmed.n, t: 1, held: false, group: 'confirmed' };
    routes.push(keep(`step ${confirmed.n}: its warning is confirmed, the step plays and rests in place`, 'after confirming', async (w, want) => (await w.start(want.n), w.ack(), await w.settled()), { values: at, shot: 'route-confirmed' }));
    routes.push(keep(`step ${confirmed.n} by Next from step ${confirmed.n - 1}, its warning already read: the same`, 'by Next', async (w, want) => (await w.start(want.n - 1), await w.next()), { values: at }));
  }
  if (route) {
    const at = { n: route.n, t: 0, held: false, group: 'reduced', sameViewAs: 'rest' };
    routes.push({ name: 'the device asks for reduced motion', media: { 'prefers-reduced-motion': 'reduce' }, eval: jp(async () => matchMedia('(prefers-reduced-motion: reduce)').matches) });
    routes.push(keep(`reduced motion: step ${route.n} by Next rests with its pieces out, from the same viewpoint`, 'by Next with reduced motion', async (w, want) => (await w.start(want.n - 1), await w.next()), { values: at, shot: 'route-reduced' }));
    routes.push(keep(`reduced motion: step ${route.n} from the Steps list: the same`, 'from the Steps list with reduced motion', async (w, want) => (await w.start(2), await w.goTo(want.n)), { values: at }));
    routes.push({ name: 'normal motion again', media: {}, eval: jp(async () => matchMedia('(prefers-reduced-motion: reduce)').matches) });
  }
  routes.push({ name: 'verdict', eval: js(verdict) });

  // ---- walk-big: the cost run, then the way in of every piece ----
  const clash = {
    name: 'no piece passes through a fitted part on its way in (real surfaces, five places along each way)',
    eval: jp(async () => {
      const g = window.__guide;
      const t = await window.__setup();
      const w = g.walk;
      await w.ready;
      const out = {};
      const began = performance.now();
      for (const row of w.steps()) {
        const found = w.clash(row.n);
        if (found.length) out[row.n] = found.map((each) => each.piece.split('/').pop() + ' through ' + each.hits.map((id) => id.split('/').pop()).join(', '));
        await t.sleep(0);
      }
      const steps = Object.keys(out);
      // Reported, and held against the list of what is known to touch on this model (see the report).
      window.__values.known.forEach((n) => delete out[n]);
      t.need(Object.keys(out).length === 0, 'a piece passes through a fitted part on its way in: ' + JSON.stringify(out));
      return { ms: Math.round(performance.now() - began), stepsWithContact: steps, unexpected: out };
    }, { known: [] }),
  };
  const big = costSteps ? [...costSteps.slice(0, -1), clash, { name: 'verdict', eval: js(verdict) }] : [];
  return { 'walk-pictures': pictures, 'walk-routes': routes, 'walk-big': big, picked: { route: route?.n ?? null, held: held?.n ?? null, confirmed: confirmed?.n ?? null, inLooks: inLooks.map((step) => step.n) } };
}
