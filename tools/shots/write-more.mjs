// More step lists for "Write the steps" (the picture, every input, a phone, a big model, the
// network switched off, a draft where a guide should be, and the stills of the mode). They use
// the helpers of tools/shots/write-steps.mjs, which hands them over (see writeRuns there).
//
//   write-inputs   every generated instruction file of the stand-in through the real page: the file
//                  into the file control (the .txt is pasted), "Continue"; the open questions are
//                  the ones written down for it; each seeded sentence is on the page as text, on the
//                  card of its row or step; "Save the finished guide" has nothing to do and says
//                  why; the written-down decisions; the guide that is built and the guide that is
//                  saved are the expected one. Also the template: both buttons save a file, and the
//                  saved workbook, opened again, maps onto itself with nothing unsure.
//   write-picture  arriving on cards marks the parts of their rows and rings them inside the free
//                  area; the rings are counted, one for each piece (a ready-built piece of several
//                  parts gets one, round all of it); the picture follows the keyboard: on a row's
//                  title, by a real Tab or a real T, it marks that row, and for a row with no part
//                  yet the part its first answer names, and says so; "Choose the part" marks the
//                  top row as it opens and after every change of the search text; moving through
//                  its list changes what is marked and not the view; "Show in the picture" moves
//                  the view once; "Pick it in the picture" by a real click; "Which ones" marks the
//                  first group (or what is chosen) as it opens and brings it into view, has its own
//                  "Show in the picture", and a ticked row is not drawn like the highlighted one; a
//                  click in "One by one" ticks a part; a click anywhere else selects, and the
//                  part's card says which row uses it; a card with nothing to mark goes back to the
//                  whole model; the camera never goes closer than about a quarter of the model;
//                  parts in a set order carry their numbers; under reduced motion the camera jumps;
//                  nothing is drawn at rest with parts marked.
//   write-phone    375 x 812, then 812 x 375 and 480 x 270: the states of write-wide; the same
//                  controls in the same Tab order as at 960 x 540; nothing scrolls sideways; every
//                  control 44 px or more; long answers wrap. At 375 x 400 (a phone with its
//                  keyboard up): the chooser's search box and first rows are in view.
//   write-big      the stand-in copied 20 times with a sheet of 300 rows: from "Continue" to the
//                  review, one answer to the page at rest, T through twenty items, a step moved
//                  from 50 to 5 in one action, "Which ones" for the 840 screws.
//   write-private  a whole flow from steps-clean.csv to a saved guide with the network switched
//                  off after the readers have loaded; nothing was asked of any other site.
//   write-faults   a draft file where a guide.json should be: "Guide check" says so and no steps run.
//   write-stills   the stills of the mode, at the best quality, in the three looks and on a phone; then the
//                  stills the design is judged by ("design-..."), each state as an author meets it: the start
//                  screen; "What we found" on arrival for a step spreadsheet and for a parts list; a "Check
//                  this" row with the part it is asked about marked; a "No match" row; the row of ready-built
//                  pieces; "Choose the part" as it opens and after typing; "Which ones" as it opens; a step of
//                  a parts list on arrival and the Steps list of that draft; a step of a Word procedure with
//                  nothing to mark; To do; Finish when it is not ready (both kinds of file) and when it is;
//                  the card after "Next thing that needs you" lands on a row; nine of them at 375 x 812; two
//                  in Blueprint and Night Lab.
//   write-marks    stills of what the picture marks beside the review, at the best quality: a row
//                  that is asked about a part, a row of ready-built pieces, "Which ones" as it
//                  opens, "Choose the part" after typing, a card with nothing to mark; the first
//                  two in the three looks.
//
// No count is typed in from a run: what is expected is read from the fixture files and from the
// model, or worked out in the page from the draft itself.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The guide of the write-faults run: the stand-in under another name, with a draft file where its guide.json should be. */
export const DRAFT_GUIDE = 'standin-draft';

/** The sentences each seeded error must put on the page, typed by hand from the rules that word them (specification 2.4). */
const NEAR_MEMORY = 'Part number M321R8GA0BB0-CQKZI is not in the model. M321R8GA0BB0-CQKZJ is, and one character is different. It may be the same part with a typing slip, or another part.';
const INPUTS = [
  { name: 'steps-clean', file: 'steps-clean.xlsx', seeded: [] },
  { name: 'steps-clean.csv', file: 'steps-clean.csv', seeded: [], still: 'inputs-csv-found' },
  {
    name: 'steps-messy',
    file: 'steps-messy.xlsx',
    seeded: [{ message: NEAR_MEMORY }, { message: 'Your file says 8. In the model, 9 of these hold down the mainboard.' }, { message: 'The part number SNK-P0088AP4 belongs to the heatsinks in the model, but the name "Processor" fits PK8071305072902_CPU.' }],
  },
  { name: 'bom-clean', file: 'bom-clean.xlsx', seeded: [], bom: true },
  {
    name: 'bom-messy',
    file: 'bom-messy.csv',
    bom: true,
    seeded: [
      { message: 'Part number MCP-21O-41808-0B is not in the model. MCP-210-41808-0B is, and differs only by a letter O where the model has a zero. It may be the same part with a typing slip, or another part.' },
      { message: 'Your file says 12. The model has 16 of these.' },
      { code: 'ROW_PN_NEAR', about: 'MS-0306-ZN' },
      { code: 'ROW_NO_MATCH', about: 'MS-0408-ZN' },
      { code: 'ROW_NO_MATCH', about: 'Power cord' },
      { code: 'ROW_QTY_MISSING', about: 'Fan' },
      { code: 'ROW_PN_NOT_FOUND', about: 'CBL-PWEX-1136' },
    ],
  },
  { name: 'procedure-clean', file: 'procedure-clean.docx', seeded: [], procedure: true },
  {
    name: 'procedure-messy',
    file: 'procedure-messy.docx',
    procedure: true,
    seeded: [{ message: NEAR_MEMORY }, { message: 'Your file says 12. The model has 16 of these.' }, { message: '"nine (8)" gives two quantities. Type the right one.' }, { code: 'STEP_TORQUE' }, { code: 'STEP_REFERS' }, { code: 'CALLOUT_PLACED' }],
  },
  {
    name: 'procedure-messy.txt',
    file: 'procedure-messy.txt',
    paste: true,
    procedure: true,
    seeded: [{ message: NEAR_MEMORY }, { message: 'Your file says 12. The model has 16 of these.' }, { message: '"nine (8)" gives two quantities. Type the right one.' }, { code: 'STEP_TORQUE' }, { code: 'STEP_REFERS' }, { code: 'CALLOUT_PLACED' }],
  },
];

// ---------------------------------------------------------------------------------------------
// Helpers installed in the page beside the others (window.__writeKit).
// ---------------------------------------------------------------------------------------------
const moreKit = async () => {
  if (window.__mk) return window.__mk;
  const t = await window.__setup();
  const u = await window.__walkUi();
  const k = await window.__writeKit();
  const g = window.__guide;
  const w = g.write;
  const m = {};
  m.cardText = () => (document.getElementById('write-card')?.innerText ?? '').replace(/\s+/g, ' ').trim();
  m.pageText = () => document.body.innerText.replace(/\s+/g, ' ');
  // "Continue" on "What we found", and the review is there with its draft kept.
  m.toReview = async (ms = 20000) => {
    await k.wait(() => w.screen() === 'found', '"What we found"', ms);
    await t.sleep(200);
    await k.press('found-continue', 300);
    await k.wait(() => w.screen() === 'review', 'the review', ms);
    await w.settled();
    return w.state();
  };
  // The card a question stands on is put on show; gives the card's text.
  m.showQuestion = async (question) => {
    const draft = w.draft();
    if (question.row !== undefined) await k.showRow(question.row);
    else if (question.step !== undefined) await k.goCard(draft.steps.findIndex((step) => step.id === question.step) + 1);
    else {
      for (const card of [0, draft.steps.length + 1]) {
        await k.goCard(card);
        if (m.cardText().includes(question.message.replace(/\s+/g, ' '))) break;
      }
    }
    await t.sleep(120);
    return m.cardText();
  };
  // The open question a seeded error gives: by its sentence, or by its code and a word of its row.
  m.seedQuestion = (seed) => {
    const open = w.questions();
    const rows = w.rows();
    return seed.message !== undefined
      ? open.find((each) => each.message === seed.message)
      : open.find((each) => each.code === seed.code && (seed.about === undefined || (rows.find((row) => row.key === each.row)?.text ?? '').includes(seed.about) || each.message.includes(seed.about)));
  };
  m.closeDialog = async () => {
    const dialog = document.querySelector('dialog[open]');
    if (dialog) dialog.close();
    await t.sleep(150);
  };
  // The rings that are drawn: their part, middle and radius.
  m.rings = () =>
    [...document.querySelectorAll('#mark-rings g[data-ring]')]
      .filter((group) => group.style.display !== 'none' && !document.getElementById('mark-rings').hidden)
      .map((group) => {
        const ring = group.querySelector('.marker-ring');
        return { id: group.dataset.part, kind: group.dataset.kind, x: Number(ring.getAttribute('cx')), y: Number(ring.getAttribute('cy')), r: Number(ring.getAttribute('r')), count: Number(group.dataset.count ?? 1) };
      });
  m.marked = () => document.getElementById('write-marked')?.innerText.replace(/\s+/g, ' ').replace(/^◯\s*/, '').trim() ?? '';
  // The numbers beside the rings (parts in a set order): the piece each belongs to, what it reads and where its middle is.
  m.tags = () =>
    [...document.querySelectorAll('#mark-rings span[data-ring-number]')]
      .filter((tag) => !tag.hidden && !document.getElementById('mark-rings').hidden)
      .map((tag) => {
        const r = tag.getBoundingClientRect();
        return { id: tag.dataset.part, text: (tag.textContent ?? '').trim(), x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
      });
  // Every ring has its middle inside the area the panel and the dock leave free.
  m.ringsInFree = (label, rings = m.rings()) => {
    const free = t.free();
    const outside = rings.filter((ring) => ring.x < free.left || ring.x > free.right || ring.y < free.top || ring.y > free.bottom);
    t.need(outside.length === 0, label + ': ' + outside.length + ' of ' + rings.length + ' rings have their middle outside the free area ' + JSON.stringify(free) + ', the first at ' + JSON.stringify(outside[0] ?? null));
    return outside.length === 0;
  };
  // No ring holds the middle of another one: pieces that stand close together get pins, not a pile of rings that cannot be counted.
  m.ringsApart = (label, rings = m.rings()) => {
    // (A pin is the smallest mark there is: two pieces whose middles all but coincide on the screen keep their two pins.)
    const covered = rings.filter((ring) => ring.kind === 'ring' && rings.some((other) => other !== ring && Math.hypot(other.x - ring.x, other.y - ring.y) < ring.r));
    t.need(covered.length === 0, label + ': ' + covered.length + ' of ' + rings.length + ' rings reach past the middle of another ring (radius ' + Math.round(covered[0]?.r ?? 0) + ' at ' + Math.round(covered[0]?.x ?? 0) + ',' + Math.round(covered[0]?.y ?? 0) + ')');
    return covered.length === 0;
  };
  // "N parts marked" as the sentence must start, counted by pieces.
  m.count = (n) => n + (n === 1 ? ' part marked' : ' parts marked');
  // What the picture must mark for where the keyboard is: the row's own marks, or (on the card) the parts of all its rows.
  m.followsKeyboard = (label) => {
    const active = document.activeElement;
    const block = active?.closest?.('#write-card .w-rowblock[data-row]');
    const key = block ? block.dataset.row : null;
    if (key !== null) {
      const marks = w.marksOf(key);
      t.need(w.marks().row === key, label + ': the keyboard is on the row ' + key + ' and the picture is about ' + (w.marks().row ?? 'the card'));
      t.need(m.sameSet(w.marked(), marks.ids), label + ': the keyboard is on the row ' + key + ', which marks ' + marks.ids.length + ' parts, and ' + w.marked().length + ' are marked');
      t.need(m.sameSet(g.marked(), w.marked()), label + ': the page says ' + w.marked().length + ' parts are marked and the engine holds ' + g.marked().length);
      const said = m.marked();
      if (marks.ids.length === 0) t.need(said === 'Nothing is marked in the picture.', label + ': nothing to mark for the row, and the page says "' + said + '"');
      else {
        t.need(said.startsWith(m.count(marks.pieces.length)), label + ': the row counts ' + marks.pieces.length + ' and the page says "' + said + '"');
        t.need(said.includes('asked about') === marks.asked, label + ': the row ' + (marks.asked ? 'has no part yet' : 'has its parts') + ' and the page says "' + said + '"');
      }
      return { on: active.id, row: key, pieces: marks.pieces.length, asked: marks.asked, said };
    }
    // On the card's title, or on a question about the card itself: the parts of all the card's rows.
    if (active?.id === 'card-title' || active?.closest?.('#write-card .w-own')) {
      const draft = w.draft();
      const rows = w.rows();
      const card = w.state().card;
      const keys = card === 0 ? draft.fitted : card <= draft.steps.length ? draft.steps[card - 1].rows : rows.filter((row) => row.step === null && row.band !== 'Left out').map((row) => row.key);
      const ids = keys.flatMap((key) => ((rows.find((row) => row.key === key)?.pieces ?? 0) > 0 ? w.marksOf(key).ids : []));
      t.need(w.marks().row === null, label + ': the keyboard is on the card (' + active.id + ') and the picture is about the row ' + w.marks().row);
      t.need(m.sameSet(w.marked(), ids), label + ': the keyboard is on the card (' + active.id + '), whose rows hold ' + ids.length + ' parts, and ' + w.marked().length + ' are marked');
      return { on: active.id, row: null, card, parts: ids.length, said: m.marked() };
    }
    return { on: active?.id ?? '', row: w.marks().row, said: m.marked() };
  };
  // The part ids of a row, from the draft and the model's own list of what is marked when the row is shown.
  m.sameSet = (a, b) => a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|');
  m.view = () => {
    const v = g.viewpoint();
    return v ? [v.turnDeg, v.tiltDeg, v.distance].map((n) => Math.round(n * 100) / 100).join(',') : 'none';
  };
  // Every control of the page that has an id and is on show, in Tab order (for comparing layouts).
  m.tabIds = () =>
    k
      .tabbables()
      .map((element) => element.id || '')
      .filter((id) => id !== '' && id !== 'stage');
  // Nothing on the page is wider than the window, and the page itself does not scroll sideways.
  m.noSideways = (label) => {
    const wide = [...document.querySelectorAll('.write-panel *, dialog[open] *')].filter((element) => {
      if (element.getClientRects().length === 0 || element.closest('.visually-hidden')) return false;
      const r = element.getBoundingClientRect();
      return r.right > innerWidth + 1 || r.left < -1;
    });
    t.need(document.documentElement.scrollWidth <= innerWidth + 1, label + ': the page scrolls sideways (' + document.documentElement.scrollWidth + ' px wide in a window of ' + innerWidth + ')');
    t.need(wide.length === 0, label + ': ' + wide.length + ' thing(s) run outside the window sideways, the first: ' + (wide[0] ? (wide[0].id || wide[0].className || wide[0].tagName) + ' "' + (wide[0].innerText ?? '').slice(0, 40) + '"' : ''));
    const scrollers = [...document.querySelectorAll('.write-panel .step-card, .write-panel .w-list, dialog[open] .w-dialog')].filter((element) => element.scrollWidth > element.clientWidth + 1);
    t.need(scrollers.length === 0, label + ': ' + scrollers.length + ' area(s) scroll sideways, the first: ' + (scrollers[0]?.id || scrollers[0]?.className || ''));
    return wide.length + scrollers.length;
  };
  m.b64 = (text) => {
    const bytes = new TextEncoder().encode(text);
    let out = '';
    for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(out);
  };
  // A file as if it had been chosen (set-up of the runs that are not about the file control), then "Continue".
  m.openText = async (name, text) => {
    await w.ready();
    await w.open(name, m.b64(text));
    return m.toReview();
  };
  window.__mk = m;
  return m;
};

export function moreRuns({ js, jw: jwBase, verdict, fresh, ready, file, fixtures, outDir, now, big, faultGuide }) {
  const KIT = `window.__moreKit = window.__moreKit || (${moreKit.toString()});`;
  const jw = (fn, values) => KIT + ' ' + jwBase(fn, values);
  const read = (name) => readFileSync(join(fixtures, name), 'utf8');
  const missing = INPUTS.flatMap((input) => [input.file, `expected/${input.name}.questions.json`, `expected/${input.name}.decisions.json`, `expected/${input.name}.guide.json`]).filter((name) => !existsSync(join(fixtures, name)));
  const none = [{ name: 'the instruction fixtures are missing', eval: js(async () => { throw new Error('fixtures/standin-4u/instructions is not complete: run "npm run fixtures:instructions" and "npm run fixtures:expected"'); }) }];
  if (missing.length > 0) return Object.fromEntries(['write-inputs', 'write-picture', 'write-phone', 'write-big', 'write-private', 'write-faults', 'write-stills', 'write-marks'].map((name) => [name, none]));
  const MESSY = file('steps-messy.xlsx');
  const messyDecisions = JSON.parse(read('expected/steps-messy.decisions.json'));
  const chooseMessy = { name: 'the harness puts steps-messy.xlsx into the file control', files: { selector: '#write-file', paths: [MESSY] }, wait: 600 };
  const toReview = {
    name: '"Continue": the review opens',
    eval: jw(async () => {
      const m = await window.__moreKit();
      return m.toReview();
    }),
  };

  // ============================================================================================
  // write-inputs
  // ============================================================================================
  const inputsRun = [];
  for (const input of INPUTS) {
    const values = {
      name: input.name,
      questions: JSON.parse(read(`expected/${input.name}.questions.json`)),
      decisions: JSON.parse(read(`expected/${input.name}.decisions.json`)),
      guide: read(`expected/${input.name}.guide.json`),
      seeded: input.seeded,
      bom: !!input.bom,
      procedure: !!input.procedure,
    };
    inputsRun.push(...fresh('?q=low#/g/GUIDE/write', `${input.name}: a fresh visit: no saved place, no draft kept`), ready);
    if (input.paste) {
      inputsRun.push({
        name: `${input.name}: the text is pasted into the box (typed in as a person's paste arrives) and "Read this text" is pressed`,
        eval: jw(async () => {
          const t = await window.__setup();
          const k = await window.__writeKit();
          const box = document.getElementById('write-paste');
          if (!t.need(!!box, 'there is no paste box')) return null;
          box.focus();
          // (What a paste does: the box's value changes and it says so.)
          const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
          set.call(box, window.__values.text);
          box.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
          await t.sleep(150);
          await k.press('write-use-text', 400);
          return { pasted: window.__values.text.length };
        }, { text: read(input.file) }),
        wait: 300,
      });
    } else inputsRun.push({ name: `${input.name}: the harness puts ${input.file} into the file control`, files: { selector: '#write-file', paths: [file(input.file)] }, wait: 700 });
    inputsRun.push({
      name: `${input.name}: "What we found" says what was read`,
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        await k.wait(() => w.screen() === 'found', '"What we found"', 20000);
        await t.sleep(250);
        const sentence = k.text('#found-sentence');
        const want = window.__values;
        if (want.procedure) t.need(/numbered steps?/.test(sentence) || /steps?/.test(sentence), 'the sentence about a procedure reads "' + sentence + '"');
        else if (want.bom) t.need(sentence.startsWith('This looks like a parts list'), 'the sentence about a parts list reads "' + sentence + '"');
        else t.need(sentence.startsWith('This looks like a step spreadsheet'), 'the sentence about a step spreadsheet reads "' + sentence + '"');
        await k.state(want.name + ': "What we found"', { keyboard: false });
        return { sentence };
      }, values),
      wait: 150,
      ...(input.still ? { shot: input.still } : {}),
    });
    inputsRun.push({
      name: `${input.name}: "Continue"; the open questions are the ones written down for this file`,
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const m = await window.__moreKit();
        const w = window.__guide.write;
        const want = window.__values;
        await m.toReview();
        const asked = w.questions();
        const same = k.same(asked, want.questions);
        if (!same) {
          const at = asked.findIndex((each, index) => !k.same(each, want.questions[index]));
          t.need(false, want.name + ': the page asks ' + asked.length + ' things and the file of expected questions has ' + want.questions.length + '; the first difference is at ' + at + ': page ' + JSON.stringify(asked[at] ?? null) + ', expected ' + JSON.stringify(want.questions[at] ?? null));
        }
        await k.state(want.name + ': the review as it opens', { keyboard: false });
        return { asked: asked.length, same };
      }, values),
    });
    if (input.seeded.length > 0) {
      inputsRun.push({
        name: `${input.name}: each seeded error that is asked at once is a sentence on the page, on the card of its row or step (one that is only asked after another answer is looked for then)`,
        eval: jw(async () => {
          const t = await window.__setup();
          const m = await window.__moreKit();
          const w = window.__guide.write;
          const want = window.__values;
          const k = await window.__writeKit();
          const out = [];
          const later = [];
          for (const seed of want.seeded) {
            const question = m.seedQuestion(seed);
            // Not asked yet: a row with two things wrong asks about the second once the first is answered.
            if (!question) {
              later.push(seed);
              continue;
            }
            const text = await m.showQuestion(question);
            const sentence = question.message.replace(/\s+/g, ' ');
            t.need(text.includes(sentence), want.name + ': the sentence is not on its card as text: "' + sentence + '"');
            out.push(question.code + (question.row ? ' ' + question.row : question.step ? ' ' + question.step : ''));
          }
          k.keep('laterSeeds', later);
          return { shown: out, askedLater: later.length };
        }, values),
      });
    }
    if (input.bom) {
      inputsRun.push({
        name: `${input.name}: every step is tagged "Suggested by the tool, not confirmed" and has no instruction until the author gives one`,
        eval: jw(async () => {
          const t = await window.__setup();
          const k = await window.__writeKit();
          const m = await window.__moreKit();
          const w = window.__guide.write;
          const draft = w.draft();
          t.need(draft.steps.length > 0 && draft.steps.every((step) => step.title.trim() === ''), 'a step made from a parts list already has an instruction: ' + draft.steps.filter((step) => step.title.trim() !== '').map((step) => step.title).join(' | '));
          // The first, a middle and the last step are looked at on the page.
          const cards = [...new Set([1, Math.ceil(draft.steps.length / 2), draft.steps.length])];
          for (const card of cards) {
            await k.goCard(card);
            const title = k.text('#card-title');
            t.need(title.includes('Suggested by the tool, not confirmed') || title.includes('Needs you'), 'step ' + card + ' is headed "' + title + '"');
            t.need(k.text('#step-confirm') === 'This step is right', 'step ' + card + ' has no "This step is right" button');
            t.need(m.cardText().includes('This step has no instruction yet. Type one, or use the part name.'), 'step ' + card + ' does not say that it has no instruction yet');
          }
          // The outline says "Suggested, not confirmed" or "Needs you" for every step: none reads "Done".
          await k.press('write-steps', 300);
          const notes = [...document.querySelectorAll('#write-outline-list .pick-row')].slice(1, -1).map((row) => row.innerText.replace(/\s+/g, ' '));
          t.need(notes.length === draft.steps.length && notes.every((note) => /Suggested, not confirmed|Needs you/.test(note) && /^\d+\. .+ \(no instruction yet\) /.test(note)), 'the list of steps reads: ' + notes.slice(0, 3).join(' | '));
          await m.closeDialog();
          await k.goCard(1);
          await k.state(window.__values.name + ': a suggested step', { keyboard: false });
          return { steps: draft.steps.length, looked: cards };
        }, values),
        wait: 200,
        shot: `inputs-${input.name}-suggested`,
      });
    }
    if (input.procedure) {
      inputsRun.push({
        name: `${input.name}: a step read from text shows its facts underlined, each with its word in brackets${input.seeded.length > 0 ? ', and the warning that was placed' : ''}`,
        eval: jw(async () => {
          const t = await window.__setup();
          const k = await window.__writeKit();
          const m = await window.__moreKit();
          const w = window.__guide.write;
          const draft = w.draft();
          const placed = w.questions().find((each) => each.code === 'CALLOUT_PLACED');
          // The step with the placed warning (the messy files), else the first step with a torque.
          let card = placed?.step ? draft.steps.findIndex((step) => step.id === placed.step) + 1 : draft.steps.findIndex((step) => (step.torque ?? []).length > 0) + 1;
          if (card < 1) card = 1;
          await k.goCard(card);
          const facts = [...document.querySelectorAll('#write-card .w-filewords .w-fact')].map((fact) => fact.innerText.trim());
          const underlined = document.querySelectorAll('#write-card .w-filewords u').length;
          t.need(facts.length > 0 && underlined === facts.length, 'step ' + card + ' shows ' + underlined + ' underlined facts and ' + facts.length + ' bracketed words');
          t.need(facts.every((fact) => /^\[(part(, \d+)?|part number|torque|tool|warning|caution|note|check)\]$/.test(fact)), 'a bracketed word is not one of the kinds of fact: ' + facts.join(' '));
          t.need(k.text('#card-title').includes('Read from your text, not confirmed') || k.text('#card-title').includes('Needs you'), 'the step is headed "' + k.text('#card-title') + '"');
          if (placed) t.need(m.cardText().includes(placed.message.replace(/\s+/g, ' ')), 'the sentence about the placed warning is not on its step');
          await k.state(window.__values.name + ': a step read from text', { keyboard: false });
          return { card, facts, placed: placed?.message ?? null };
        }, values),
        wait: 200,
        shot: `inputs-${input.name}-read`,
      });
    }
    inputsRun.push({
      name: `${input.name}: "Save the finished guide" has nothing to do yet and says why; then the written-down decisions; the guide built is the expected one`,
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const m = await window.__moreKit();
        const w = window.__guide.write;
        const want = window.__values;
        const open = w.questions().length;
        await k.press('write-finish', 350);
        const save = document.getElementById('finish-save-guide');
        if (t.need(!!save, 'the Finish dialog has no "Save the finished guide"')) {
          const why = k.text('#finish-save-guide-why');
          t.need(save.getAttribute('aria-disabled') === 'true', want.name + ': "Save the finished guide" is not marked unavailable with ' + open + ' things open');
          t.need((save.getAttribute('aria-describedby') ?? '').split(' ').includes('finish-save-guide-why') && why.includes(String(open)) && /needs? you first\.$/.test(why), want.name + ': its reason reads "' + why + '"');
          const before = w.saved().length;
          save.click();
          await t.sleep(150);
          t.need(w.saved().length === before, want.name + ': pressing it while unavailable saved a file');
        }
        await m.closeDialog();
        // The decisions, one after the other. A seeded error that was not asked at once is looked for after each: when it is asked, its sentence must be on its card.
        const later = want.seeded.length > 0 ? k.kept('laterSeeds', []) : [];
        const shownLater = [];
        for (const decision of want.decisions) {
          const said = w.act(decision);
          t.need(said !== 'Nothing was changed.' && said !== '', 'the decision ' + JSON.stringify(decision).slice(0, 120) + ' changed nothing');
          for (const seed of [...later]) {
            const question = m.seedQuestion(seed);
            if (!question) continue;
            const text = await m.showQuestion(question);
            t.need(text.includes(question.message.replace(/\s+/g, ' ')), want.name + ': the sentence is not on its card as text: "' + question.message + '"');
            shownLater.push(question.code + ' ' + (question.row ?? question.step ?? ''));
            later.splice(later.indexOf(seed), 1);
          }
        }
        t.need(later.length === 0, want.name + ': never asked, before or after any decision: ' + JSON.stringify(later));
        const left = w.questions().length;
        t.need(left === 0, want.name + ': after its decisions ' + left + ' things are still open: ' + w.questions().slice(0, 3).map((each) => each.code + ' ' + each.message).join(' | '));
        await w.settled();
        const built = w.built('final');
        const expected = JSON.parse(want.guide);
        t.need(k.same(built, expected), want.name + ': the guide the page builds is not the expected guide');
        return { openBefore: open, decisions: want.decisions.length, openAfter: left, steps: built?.steps?.length ?? null, seededShownAfterAnAnswer: shownLater };
      }, values),
    });
    inputsRun.push({
      name: `${input.name}: Finish is ready; "Save the finished guide" saves the expected guide, word for word`,
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const m = await window.__moreKit();
        const w = window.__guide.write;
        const want = window.__values;
        await k.press('write-finish', 350);
        const save = document.getElementById('finish-save-guide');
        t.need(!!save && save.getAttribute('aria-disabled') !== 'true', want.name + ': "Save the finished guide" is still unavailable: ' + k.text('#finish-save-guide-why'));
        const before = w.saved().length;
        save?.click();
        await t.sleep(250);
        const saved = w.saved().slice(before);
        t.need(saved.length === 1 && /\.guide\.\d{4}-\d{2}-\d{2}\.json$/.test(saved[0]?.name ?? ''), want.name + ': saved ' + JSON.stringify(saved.map((each) => each.name)));
        const text = saved[0]?.text ?? '';
        t.need(text === want.guide, want.name + ': the saved file is not the expected guide word for word (' + text.length + ' against ' + want.guide.length + ' characters)');
        t.need(w.offSite().length === 0, 'something was loaded from another site: ' + w.offSite().join(', '));
        await m.closeDialog();
        return { name: saved[0]?.name, bytes: saved[0]?.bytes, same: text === want.guide };
      }, values),
    });
  }
  // The templates.
  inputsRun.push(...fresh('?q=low#/g/GUIDE/write', 'the templates: a fresh visit'), ready, {
    name: 'the two template buttons each save a file; the saved workbook, opened again as a file, maps onto itself with nothing unsure',
    eval: jw(async () => {
      const t = await window.__setup();
      const k = await window.__writeKit();
      const w = window.__guide.write;
      await k.press('write-template-xlsx');
      await k.press('write-template-csv');
      const saved = w.saved();
      t.need(k.same(saved.map((each) => each.name), ['steps-template.xlsx', 'steps-template.csv']), 'the template buttons saved ' + JSON.stringify(saved.map((each) => each.name)));
      const book = saved[0];
      if (!t.need(!!book?.base64, 'the saved workbook cannot be read back')) return null;
      await w.open('steps-template.xlsx', book.base64);
      await k.wait(() => w.screen() === 'found', '"What we found" for the template');
      await t.sleep(250);
      // (The columns are one folded section; it is opened by its heading, as a person opens it.)
      t.need(await k.openColumns(), 'the section of columns did not open');
      const blocks = [...document.querySelectorAll('.w-column')];
      const unsure = document.querySelectorAll('.w-check').length;
      const unused = blocks.filter((block) => /^(|unused|none|-)$/.test(block.querySelector('select')?.value ?? '')).map((block) => block.innerText.replace(/\s+/g, ' ').slice(0, 50));
      // Every heading of the template is a column the reader knows: the headings are the first row of the CSV template.
      const headings = saved[1].text.replace(/^﻿/, '').split(/\r?\n/)[0].split(',').length;
      t.need(blocks.length === headings, 'the template has ' + headings + ' headings and "What we found" shows ' + blocks.length + ' columns');
      t.need(unsure === 0, unsure + ' column(s) of the template are marked "Please check"');
      t.need(unused.length === 0, 'column(s) of the template are not used: ' + unused.join(' | '));
      t.need(k.text('#found-unused') === 'Every column is used.', 'of the template\'s columns the page says: "' + k.text('#found-unused') + '"');
      return { sentence: k.text('#found-sentence'), columns: blocks.length, unsure, unused: unused.length };
    }),
    wait: 200,
    shot: 'inputs-template-found',
  });
  inputsRun.push({ name: 'verdict', eval: js(verdict) });

  // ============================================================================================
  // write-picture
  // ============================================================================================
  const messyOpen = (address = '?q=low#/g/GUIDE/write') => [...fresh(address), ready, chooseMessy, toReview];
  // A real click on a part may land on another part that stands in front of it, or in a hollow of
  // its own box. So each click is tried on up to TRIES parts, one after the other, and the check
  // that follows says what the click did; a later try is left out once one has done its job.
  const TRIES = 5;
  const pickSteps = [
    {
      name: '"Pick it in the picture" is switched on; the parts to click on are chosen from the model',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const m = await window.__moreKit();
        const g = window.__guide;
        // Back to the whole model, so that parts of other kinds are in the picture.
        g.walk.frame();
        await t.settle(8000, 500);
        const pick = document.getElementById('choose-pick');
        if (!t.need(!!pick && pick.innerText.trim() === 'Pick it in the picture', 'there is no "Pick it in the picture" button')) return null;
        t.need(pick.getAttribute('aria-pressed') === 'false', 'the button does not say that picking is off');
        await k.press('choose-pick', 250);
        t.need(pick.getAttribute('aria-pressed') === 'true', 'the button does not say that picking is on');
        // Parts in plain sight inside the free area that are not the screws, the biggest on the picture first (but none too big to have its middle on its own surface).
        const free = t.free();
        const tries = t.parts
          .filter((part) => part.pn && part.pn !== window.__pickFrom.pn && part.class !== 'fastener')
          .map((part) => ({ part, spot: g.screenPos(part.id) }))
          .filter((each) => each.spot?.visible && each.spot.radius < 90 && each.spot.x > free.left + 20 && each.spot.x < free.right - 20 && each.spot.y > free.top + 20 && each.spot.y < free.bottom - 20)
          .sort((x, y) => y.spot.radius - x.spot.radius)
          .map((each) => ({ id: each.part.id, x: each.spot.x, y: each.spot.y }));
        window.__pick = { tries, n: 0, done: false, last: '', before: { view: m.view(), focus: document.activeElement?.id ?? '', selected: g.selected() } };
        t.need(tries.length > 0, 'no part is in plain sight to click on');
        return { tries: tries.length, focus: window.__pick.before.focus };
      }),
      wait: 200,
    },
    ...Array.from({ length: TRIES }, (_, n) => [
      { when: 'window.__pick && !window.__pick.done && !!window.__pick.tries[window.__pick.n]', name: 'a real click on a part in the picture (try ' + (n + 1) + ')', click: 'window.__pick.tries[window.__pick.n]', wait: 500 },
      {
        when: 'window.__pick && !window.__pick.done && !!window.__pick.tries[window.__pick.n]',
        name: 'what the click did (try ' + (n + 1) + ')',
        eval: jw(async () => {
          const t = await window.__setup();
          const k = await window.__writeKit();
          const m = await window.__moreKit();
          const g = window.__guide;
          const w = g.write;
          const p = window.__pick;
          const at = p.tries[p.n];
          const picked = k.text('#choose-picked');
          p.last = picked;
          // The click never selects, never moves the view and never moves the keyboard, whatever it landed on.
          t.need(g.selected() === p.before.selected, 'the click selected ' + g.selected());
          t.need(m.view() === p.before.view, 'the click moved the view');
          t.need((document.activeElement?.id ?? '') === p.before.focus, 'the click moved the keyboard from ' + p.before.focus + ' to ' + (document.activeElement?.id || 'nothing'));
          if (!/^Picked: .+, \d+ in the model\./.test(picked)) {
            p.n += 1;
            return { try: p.n, said: picked, landedOn: 'nothing that can be picked' };
          }
          const current = document.querySelector('#choose-list .pick-row[aria-current="true"]');
          const title = current?.querySelector('.pick-title')?.innerText.trim() ?? '';
          t.need(!!current && picked.startsWith('Picked: ' + title + ', '), 'the highlight is on "' + title + '" and the page says "' + picked + '"');
          // The list would mark the same parts: what is marked now is that row's parts, as many as the sentence says, and one of them is under the click.
          const marked = w.marked();
          const said = Number(picked.match(/, (\d+) in the model/)[1]);
          const under = marked.some((id) => {
            const spot = g.screenPos(id);
            return spot && Math.hypot(spot.x - at.x, spot.y - at.y) <= Math.max(spot.radius, 30);
          });
          t.need(under, 'none of the ' + marked.length + ' parts now marked is under the place that was clicked');
          t.need(marked.length >= said, marked.length + ' parts are marked and the page says ' + said + ' in the model');
          const r = current.getBoundingClientRect();
          const list = document.getElementById('choose-list').getBoundingClientRect();
          t.need(r.top >= list.top - 1 && r.bottom <= list.bottom + 1, 'the row with the highlight is not in view in the list');
          t.need(k.text('#choose-use') === 'Use this part' && document.getElementById('choose-use').getAttribute('aria-disabled') !== 'true', '"Use this part" is not there to press');
          t.need(w.questions().some((each) => each.code === 'ROW_NO_MATCH'), 'the pick answered the row by itself');
          p.done = true;
          return { try: p.n + 1, picked, highlight: title, marked: marked.length };
        }),
      },
    ]).flat(),
    {
      name: 'one of the clicks picked a part; picking is switched off again and the chooser is left by "Cancel"',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const p = window.__pick;
        t.need(p.done, 'none of ' + p.n + ' clicks picked a part: the last time the page said "' + p.last + '"');
        await k.state('the chooser after a pick');
        const before = k.text('#choose-picked');
        await k.press('choose-pick', 200);
        t.need(document.getElementById('choose-pick').getAttribute('aria-pressed') === 'false', 'the button does not say that picking is off again');
        await k.press('choose-cancel', 300);
        t.need(!document.getElementById('choose-card'), '"Cancel" did not leave the chooser');
        return { tries: p.n + (p.done ? 1 : 0), said: before };
      }),
      wait: 200,
      shot: 'picture-4-picked',
    },
  ];
  const whichSteps = [
    {
      name: '"Which ones" with "One by one" open: the parts to click on are taken from its list',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const g = window.__guide;
        const w = g.write;
        const open = w.answers().find((each) => each.answers.some((answer) => answer.opens === 'which'));
        if (!t.need(!!open?.row, 'no open item opens "Which ones"')) return null;
        const heading = await k.showRow(open.row);
        await k.press(heading.id.replace('-title', '-answer-' + (open.answers.findIndex((answer) => answer.opens === 'which') + 1)), 400);
        if (!t.need(!!document.getElementById('which-card'), '"Which ones" did not open')) return null;
        document.querySelector('#which-one-by-one summary').click();
        await t.sleep(300);
        // Each row of the list marks its own part when it takes the highlight: that is how the part of a row is known here.
        const rows = [...document.querySelectorAll('#which-parts .pick-row:not([aria-disabled="true"])')].slice(0, 6);
        const tries = [];
        for (const row of [...rows.slice(1), rows[0]]) {
          if (!row) continue;
          row.focus();
          await t.sleep(80);
          const ids = w.marked();
          if (ids.length === 1) tries.push({ id: ids[0], name: row.querySelector('.pick-title').innerText.trim() });
        }
        t.need(tries.length > 0, 'no row of the list marked one part');
        window.__which = { tries, n: 0, done: false, last: '', focus: document.activeElement?.id ?? '' };
        return { tries: tries.map((each) => each.name) };
      }),
      wait: 200,
    },
    ...Array.from({ length: TRIES }, (_, n) => [
      {
        when: 'window.__which && !window.__which.done && !!window.__which.tries[window.__which.n]',
        name: 'the part is brought into view (set-up: the engine\'s own framing) and clicked (try ' + (n + 1) + ')',
        eval: jw(async () => {
          const t = await window.__setup();
          const g = window.__guide;
          const p = window.__which;
          const at = p.tries[p.n];
          g.show([at.id]);
          await t.settle(8000, 500);
          const spot = g.screenPos(at.id);
          const free = t.free();
          const inFree = !!spot?.visible && spot.x > free.left && spot.x < free.right && spot.y > free.top && spot.y < free.bottom;
          // (A part that cannot be reached is clicked nowhere: a corner of the free area, where no part is.)
          p.click = inFree ? { x: spot.x, y: spot.y } : { x: free.left + 3, y: free.top + 3 };
          p.before = document.getElementById('which-status').innerText.replace(/\s+/g, ' ').trim();
          return { part: at.name, inFree, spot };
        }),
        click: 'window.__which.click',
        wait: 400,
      },
      {
        when: 'window.__which && !window.__which.done && !!window.__which.tries[window.__which.n]',
        name: 'what the click did (try ' + (n + 1) + ')',
        eval: jw(async () => {
          const t = await window.__setup();
          const g = window.__guide;
          const p = window.__which;
          const at = p.tries[p.n];
          const said = document.getElementById('which-status').innerText.replace(/\s+/g, ' ').trim();
          p.last = said;
          t.need(g.selected() === null, 'the click selected ' + g.selected());
          t.need(!!document.activeElement?.closest('#which-card'), 'the click moved the keyboard out of the card, to ' + (document.activeElement?.id || 'nothing'));
          if (!said.includes('Added: ' + at.name + '.')) {
            p.n += 1;
            return { try: p.n, said };
          }
          t.need(/^(\d+) parts? chosen\. .*Added: .+\. \1( of \d+)? chosen\.$/.test(said), 'the line reads "' + said + '"');
          const row = [...document.querySelectorAll('#which-parts .pick-row')].find((each) => each.querySelector('.pick-title').innerText.trim() === at.name);
          t.need(row?.getAttribute('aria-selected') === 'true', 'the row of ' + at.name + ' is not ticked in the list');
          p.done = true;
          return { try: p.n + 1, said };
        }),
      },
    ]).flat(),
    {
      name: 'one of the clicks ticked its part, and the list shows it ticked; "Cancel" leaves',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const p = window.__which;
        if (!t.need(!!p, '"Which ones" was not opened')) return null;
        t.need(p.done, 'none of ' + p.n + ' clicks ticked its part: the last time the page said "' + p.last + '"');
        await k.press('which-cancel', 300);
        return { tries: p.n + (p.done ? 1 : 0), said: p.last };
      }),
      wait: 200,
      shot: 'picture-5-one-by-one',
    },
  ];
  const selectSteps = [
    {
      name: 'anywhere else in the review a click selects the part as usual: the parts to click on are those of the first card',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const g = window.__guide;
        const w = g.write;
        await k.goCard(0);
        // (The picture follows the keyboard, and the steps before this one left it on a row of this very card: the
        // keyboard is put on the card's title, so that what is marked is the parts of the card's rows, as this step takes it to be.)
        document.getElementById('card-title')?.focus();
        await t.sleep(200);
        t.need(w.marks().row === null, 'with the keyboard on the card\'s title the picture is about the row ' + w.marks().row);
        g.walk.frame();
        await t.settle(8000, 500);
        const free = t.free();
        const tries = w
          .marked()
          .map((id) => ({ id, spot: g.screenPos(id) }))
          .filter((each) => each.spot?.visible && each.spot.x > free.left + 10 && each.spot.x < free.right - 10 && each.spot.y > free.top + 10 && each.spot.y < free.bottom - 10)
          .sort((x, y) => y.spot.radius - x.spot.radius)
          .map((each) => ({ id: each.id, x: each.spot.x, y: each.spot.y }));
        t.need(tries.length > 0, 'none of the parts of the first card is in plain sight');
        window.__sel = { tries, n: 0, done: false, focus: document.activeElement?.id ?? '' };
        return { tries: tries.length };
      }),
      wait: 200,
    },
    ...Array.from({ length: TRIES }, (_, n) => [
      { when: 'window.__sel && !window.__sel.done && !!window.__sel.tries[window.__sel.n]', name: 'a real click on a part (try ' + (n + 1) + ')', click: 'window.__sel.tries[window.__sel.n]', wait: 900 },
      {
        when: 'window.__sel && !window.__sel.done && !!window.__sel.tries[window.__sel.n]',
        name: 'the click selected a part, and the keyboard stayed (try ' + (n + 1) + ')',
        eval: jw(async () => {
          const t = await window.__setup();
          const g = window.__guide;
          const p = window.__sel;
          t.need((document.activeElement?.id ?? '') === p.focus, 'the click moved the keyboard from ' + p.focus + ' to ' + (document.activeElement?.id || 'nothing'));
          if (g.selected() === null) p.n += 1;
          else p.done = true;
          return { try: p.n + (p.done ? 1 : 0), selected: g.selected() };
        }),
      },
    ]).flat(),
    {
      name: 'the part\'s card says which row uses it (or "Not in your file"), and "Go to that row" lands on that row\'s title',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const u = await window.__walkUi();
        const g = window.__guide;
        await t.settle(8000, 500);
        const id = g.selected();
        if (!t.need(id !== null, 'none of ' + window.__sel.n + ' clicks selected a part')) return null;
        let line = k.text('#details-used');
        t.need(/^(Used by step \d+: .+|Arrives fitted: .+|Not in your file|In a row that is left out: .+)$/.test(line), 'the card says "' + line + '"');
        let button = document.getElementById('details-goto-row');
        const clicked = { id, line };
        if (line === 'Not in your file') {
          t.need(!button, 'a part that is not in the file has "Go to that row"');
          // The click landed on a part no row uses. For the button, a part that a row of the first card does use is selected (set-up: the click has done its job).
          const used = g.write.marked().find((each) => each !== id) ?? window.__sel.tries.map((each) => each.id).find((each) => each !== id);
          if (!used) {
            t.skip('"Go to that row": the part that was clicked is not in the file and no other part of the card was in sight, so the button was not pressed');
            return clicked;
          }
          g.select(used);
          await t.sleep(400);
          await t.settle(8000, 500);
          line = k.text('#details-used');
          button = document.getElementById('details-goto-row');
          t.need(/^(Used by step \d+|Arrives fitted): .+$/.test(line), 'the card of a part that a row uses says "' + line + '"');
        }
        if (!t.need(!!button && button.innerText.trim() === 'Go to that row', 'the card has no "Go to that row" button')) return { id, line };
        const r = button.getBoundingClientRect();
        t.need(r.width >= 43.5 && r.height >= 43.5, '"Go to that row" is ' + Math.round(r.width) + ' x ' + Math.round(r.height));
        await k.state('a part selected by a click in the review', { keyboard: false });
        button.focus();
        button.click();
        await t.sleep(500);
        await t.settle(8000, 500);
        t.need(g.selected() === null, 'the part is still selected after going to its row');
        t.need(/^row-\d+-title$/.test(document.activeElement?.id ?? ''), 'the keyboard is on ' + (document.activeElement?.id || 'nothing') + ', not on the row\'s title');
        const name = line.replace(/^[^:]+: /, '');
        t.need((document.activeElement?.innerText ?? '').includes(name), 'the row with the keyboard is "' + (document.activeElement?.innerText ?? '').replace(/\s+/g, ' ') + '", not ' + name);
        u.keyboard('after "Go to that row"');
        return { clicked, line, on: document.activeElement?.id };
      }),
      wait: 200,
      shot: 'picture-6-goto-row',
    },
  ];
  // "Which ones" as it opens, its own "Show in the picture", and how a ticked row and the highlighted row are told apart.
  const whichOpening = [
    {
      name: '"Which ones" for a row with nothing chosen yet: as it opens the first group has the highlight, is what the picture marks, and has been brought into view once',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const m = await window.__moreKit();
        const g = window.__guide;
        const w = g.write;
        const rows = w.rows();
        const open = w.answers().find((each) => each.row !== undefined && each.answers.some((answer) => answer.opens === 'which') && rows.find((row) => row.key === each.row)?.pieces === 0);
        if (!t.need(!!open, 'no open item opens "Which ones" for a row with nothing chosen')) return null;
        const heading = await k.showRow(open.row);
        await t.settle(6000, 400);
        const before = m.view();
        await k.press(heading.id.replace('-title', '-answer-' + (open.answers.findIndex((answer) => answer.opens === 'which') + 1)), 400);
        if (!t.need(!!document.getElementById('which-card'), '"Which ones" did not open')) return null;
        await t.settle(8000, 500);
        const groups = [...document.querySelectorAll('#which-groups .pick-row')];
        const titleOf = (row) => row.querySelector('.pick-title').innerText.trim();
        if (!t.need(groups.length >= 2, 'the list of groups has ' + groups.length + ' rows')) return null;
        const first = groups[0];
        const n = Number((titleOf(first).match(/^(\d+)/) ?? [])[1]);
        t.need(first.getAttribute('aria-current') === 'true', 'as "Which ones" opens the first group does not have the highlight');
        t.need(document.querySelectorAll('#which-card .pick-row[aria-current="true"]').length === 1, document.querySelectorAll('#which-card .pick-row[aria-current="true"]').length + ' rows of the card have the highlight');
        t.need(m.marked().startsWith(m.count(n) + ': ' + titleOf(first) + '.'), 'the first group is "' + titleOf(first) + '" and the page says "' + m.marked() + '"');
        t.need(w.marks().pieces === n && w.marked().length === n, w.marks().pieces + ' pieces (' + w.marked().length + ' parts) are marked for a group of ' + n);
        const opened = m.view();
        t.need(opened !== before, 'opening "Which ones" did not bring the marked parts into view');
        const rings = m.rings();
        t.need(rings.length === Math.min(n, 24), rings.length + ' rings in view for ' + n + ' marked parts as "Which ones" opens');
        m.ringsInFree('"Which ones" as it opens', rings);
        await t.idle('"Which ones" as it opens');
        t.need(m.view() === opened, 'the view went on moving after "Which ones" opened');
        window.__whichOpen = { row: open.row, opened, first: titleOf(first) };
        return { heading: k.text('#which-title'), first: titleOf(first), marked: n, rings: rings.length, words: m.marked() };
      }),
      wait: 200,
      shot: 'picture-9-which-opening',
    },
    {
      when: '!!window.__whichOpen',
      name: '"Which ones": moving the highlight marks that group and leaves the view; "Show in the picture" brings the highlighted row\'s parts into view; a ticked row and the row with the highlight are told apart by more than colour',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const m = await window.__moreKit();
        const g = window.__guide;
        const w = g.write;
        const { opened } = window.__whichOpen;
        const groups = () => [...document.querySelectorAll('#which-groups .pick-row')];
        const titleOf = (row) => row.querySelector('.pick-title').innerText.trim();
        // The highlight goes to another group whose parts are not the first group's: the picture marks it, the view stays.
        const firstMarked = w.marked();
        let at = -1;
        for (let n = 1; n < groups().length && at < 0; n++) {
          groups()[n].focus();
          await t.sleep(150);
          if (!m.sameSet(w.marked(), firstMarked)) at = n;
        }
        if (!t.need(at > 0, 'no other group of the list marks other parts than the first')) return null;
        const second = groups()[at];
        const n = Number((titleOf(second).match(/^(\d+)/) ?? [])[1]);
        t.need(second.getAttribute('aria-current') === 'true' && groups()[0].getAttribute('aria-current') !== 'true', 'the highlight did not go to the row that took the keyboard');
        t.need(m.marked().startsWith(m.count(n) + ': ' + titleOf(second) + '.'), 'the highlight is on "' + titleOf(second) + '" and the page says "' + m.marked() + '"');
        await t.settle(4000, 300);
        t.need(m.view() === opened, 'moving the highlight moved the view');
        // "Show in the picture" acts on the row with the highlight.
        const show = document.getElementById('which-show');
        if (!t.need(!!show && show.innerText.trim() === 'Show in the picture', '"Which ones" has no "Show in the picture"')) return null;
        const r = show.getBoundingClientRect();
        t.need(r.width >= 43.5 && r.height >= 43.5, '"Show in the picture" is ' + Math.round(r.width) + ' x ' + Math.round(r.height));
        t.need(show.getAttribute('aria-disabled') !== 'true', '"Show in the picture" is not available with a group marked');
        const marked = w.marked();
        await k.press('which-show', 400);
        await t.settle(8000, 500);
        const shown = m.view();
        t.need(shown !== opened, '"Show in the picture" did not move the view');
        t.need(m.sameSet(w.marked(), marked), '"Show in the picture" changed what is marked');
        t.need(m.rings().length === Math.min(n, 24), m.rings().length + ' rings in view for the ' + n + ' parts of the highlighted group');
        m.ringsInFree('"Show in the picture" in "Which ones"');
        await t.idle('after "Show in the picture" in "Which ones"');
        t.need(m.view() === shown, 'the view went on moving');
        // A group is ticked, then the highlight goes to another row: ticked is a ticked box and the word; the highlight is a pointer, a bar and a fill.
        const free = groups().findIndex((row) => row.getAttribute('aria-disabled') !== 'true');
        if (!t.need(free >= 0, 'no group can be ticked')) return null;
        groups()[free].focus();
        groups()[free].click();
        await t.sleep(250);
        const other = groups().findIndex((row, index) => index !== free);
        groups()[other].focus();
        await t.sleep(250);
        const ticked = groups()[free];
        const lit = groups()[other];
        const here = (row) => (row.querySelector('.w-here')?.textContent ?? '').trim();
        const box = (row) => (row.querySelector('.w-box')?.textContent ?? '').trim();
        const status = (row) => (row.querySelector('.pick-status')?.innerText ?? '').trim();
        t.need(ticked.getAttribute('aria-selected') === 'true' && box(ticked) === '☑' && /^ticked\b/.test(status(ticked)), 'the ticked row does not say so: box "' + box(ticked) + '", "' + status(ticked) + '"');
        t.need(ticked.getAttribute('aria-current') !== 'true' && here(ticked) === '', 'the ticked row carries the marks of the highlight (pointer "' + here(ticked) + '")');
        t.need(lit.getAttribute('aria-current') === 'true' && here(lit) === '▸', 'the row with the highlight has no pointer before its box ("' + here(lit) + '")');
        t.need(lit.getAttribute('aria-selected') !== 'true' && box(lit) === '☐' && /^not ticked\b/.test(status(lit)), 'the row with the highlight reads as ticked: box "' + box(lit) + '", "' + status(lit) + '"');
        const drawn = (row) => {
          const style = getComputedStyle(row);
          return style.backgroundColor + ' | ' + style.borderLeftColor + ' ' + style.borderLeftStyle + ' | ' + getComputedStyle(row.querySelector('.pick-title')).fontWeight;
        };
        t.need(drawn(ticked) !== drawn(lit), 'a ticked row is drawn exactly like the row with the highlight: ' + drawn(ticked));
        // But for its box and its word, a ticked row is drawn like any other row that can be ticked.
        const plain = groups().find((row, index) => index !== free && index !== other && row.getAttribute('aria-selected') !== 'true' && row.getAttribute('aria-disabled') !== 'true');
        if (plain) t.need(drawn(ticked) === drawn(plain), 'a ticked row is drawn with a fill or a bar of its own: ' + drawn(ticked) + ' against ' + drawn(plain));
        u.faults('"Which ones" with a ticked row and the highlight on another');
        u.keyboard('"Which ones" with a ticked row and the highlight on another');
        const out = { highlighted: titleOf(lit), ticked: titleOf(ticked), tickedDrawn: drawn(ticked), highlightDrawn: drawn(lit), chosen: k.text('#which-status') };
        return out;
      }),
      wait: 200,
      shot: 'picture-9-which-ticked',
    },
    {
      when: '!!window.__whichOpen',
      name: '"Which ones" is left by "Cancel"; opened again for a row that already has parts chosen, it marks those, says so, and no row has the highlight until one takes the keyboard',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const m = await window.__moreKit();
        const g = window.__guide;
        const w = g.write;
        await k.press('which-cancel', 300);
        t.need(!document.getElementById('which-card'), '"Cancel" did not leave "Which ones"');
        const rows = w.rows();
        const open = w.answers().find((each) => each.row !== undefined && each.answers.some((answer) => answer.opens === 'which') && (rows.find((row) => row.key === each.row)?.pieces ?? 0) > 0);
        if (!open) {
          t.skip('"Which ones" opened for a row that already has parts chosen: no open item of steps-messy.xlsx offers parts and "Which ones" together');
          return null;
        }
        const row = rows.find((each) => each.key === open.row);
        const heading = await k.showRow(open.row);
        await t.settle(6000, 400);
        const own = w.marksOf(open.row).ids;
        await k.press(heading.id.replace('-title', '-answer-' + (open.answers.findIndex((answer) => answer.opens === 'which') + 1)), 400);
        if (!t.need(!!document.getElementById('which-card'), '"Which ones" did not open')) return null;
        await t.settle(8000, 500);
        t.need(k.text('#which-status').startsWith(row.pieces + (row.pieces === 1 ? ' part chosen.' : ' parts chosen.')), 'the card says "' + k.text('#which-status') + '" for a row with ' + row.pieces + ' chosen');
        t.need(m.marked().startsWith(m.count(row.pieces) + ': the parts chosen so far.'), 'with ' + row.pieces + ' parts chosen the page says "' + m.marked() + '"');
        t.need(m.sameSet(w.marked(), own), 'the parts marked as the card opens are not the ' + own.length + ' the row has chosen');
        t.need(document.querySelectorAll('#which-card .pick-row[aria-current="true"]').length === 0, 'a row has the highlight although the picture shows the chosen parts');
        const rings = m.rings();
        t.need(rings.length === Math.min(row.pieces, 24), rings.length + ' rings in view for the ' + row.pieces + ' chosen parts');
        m.ringsInFree('"Which ones" opened with parts chosen', rings);
        await t.idle('"Which ones" opened with parts chosen');
        const said = m.marked();
        await k.press('which-cancel', 300);
        return { row: row.text, chosen: row.pieces, words: said };
      }),
      wait: 200,
    },
  ];
  // The camera: a card with nothing to mark goes back to the whole model; a small part is never framed closer than about a quarter of the model.
  const cameraSteps = [
    {
      name: 'a card with nothing to mark goes back to the whole blown-apart model, and says that nothing is marked',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const m = await window.__moreKit();
        const g = window.__guide;
        const w = g.write;
        const draft = w.draft();
        const rows = w.rows();
        const keysOf = (card) => (card === 0 ? draft.fitted : card <= draft.steps.length ? draft.steps[card - 1].rows : rows.filter((row) => row.step === null && row.band !== 'Left out').map((row) => row.key));
        const count = (card) => keysOf(card).reduce((sum, key) => sum + (rows.find((row) => row.key === key)?.parts ?? 0), 0);
        const cards = [...Array(draft.steps.length + 2).keys()];
        const empty = cards.filter((card) => count(card) === 0).pop();
        if (empty === undefined) {
          t.skip('a card with nothing to mark: every card of steps-messy.xlsx has parts');
          return null;
        }
        // From a card that is framed close: the one with parts that stands nearest.
        const near = cards.filter((card) => count(card) > 0).sort((a, b) => Math.abs(a - empty) - Math.abs(b - empty))[0];
        await k.goCard(near);
        await t.settle(8000, 500);
        const close = g.viewpoint();
        const closeView = m.view();
        t.need(w.marked().length > 0, 'card ' + near + ' marks nothing');
        await k.goCard(empty);
        await t.settle(8000, 500);
        t.need(m.marked() === 'Nothing is marked in the picture.', 'card ' + empty + ' has nothing to mark and the page says "' + m.marked() + '"');
        t.need(w.marked().length === 0 && g.marked().length === 0 && m.rings().length === 0, 'card ' + empty + ': ' + w.marked().length + ' parts are marked and ' + m.rings().length + ' rings are drawn');
        const here = m.view();
        t.need(here !== closeView, 'the view stayed on the close-up of card ' + near);
        t.need(g.viewpoint().distance > close.distance, 'the camera is no further away (' + Math.round(g.viewpoint().distance) + ' mm) than on the close-up (' + Math.round(close.distance) + ' mm)');
        t.need(g.exploded() === 1, 'the model is not fully blown apart: ' + g.exploded());
        // The whole model is in the picture: every part's box is inside the window, and "the whole model" asked for again changes nothing.
        const box = g.modelBox();
        t.need(!!box && box.left >= -1 && box.top >= -1 && box.right <= innerWidth + 1 && box.bottom <= innerHeight + 1, 'the model is not whole in the window: ' + JSON.stringify(box));
        await t.idle('a card with nothing to mark');
        g.walk.frame();
        await t.settle(8000, 500);
        t.need(m.view() === here, 'the view a card with nothing to mark goes to (' + here + ') is not the whole model (' + m.view() + ')');
        return { from: near, card: empty, closeUp: closeView, whole: here, model: box && [box.left, box.top, box.right, box.bottom].map(Math.round) };
      }),
      wait: 300,
      shot: 'picture-10-nothing-to-mark',
    },
    {
      name: 'bringing parts into view never goes closer than about a quarter of the model, and keeps them inside the free area: the smallest part alone, two small parts, and a row of one small part through its own "Show in the picture"',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const m = await window.__moreKit();
        const g = window.__guide;
        const w = g.write;
        const span = (box) => Math.hypot(box[1][0] - box[0][0], box[1][1] - box[0][1], box[1][2] - box[0][2]);
        const model = span(t.file.bbox);
        const least = 0.25;
        const out = [];
        // How much of the model the short side of the free area shows across, at the distance of a part.
        const shows = (id) => {
          const free = t.free();
          const scale = g.partScale(id);
          return scale ? Math.min(free.right - free.left, free.bottom - free.top) / scale / model : 0;
        };
        const check = async (label, ids) => {
          await t.settle(8000, 500);
          const share = shows(ids[0]);
          // (A whisker under a quarter is rounding: the part's own middle is a little nearer or further than the point the camera looks at.)
          t.need(share >= least * 0.97, label + ': the free area shows ' + Math.round(share * 100) + '% of the model across; never less than about ' + least * 100 + '%');
          for (const id of ids) {
            const spot = g.screenPos(id);
            t.need(!!spot?.visible && t.inFree(spot), label + ': ' + id + ' is at ' + (spot ? Math.round(spot.x) + ',' + Math.round(spot.y) : 'nowhere') + ', outside the free area ' + JSON.stringify(t.free()));
          }
          out.push({ label, shows: Math.round(share * 100) + '%' });
        };
        const bySize = [...t.parts].sort((a, b) => span(a.bbox) - span(b.bbox));
        g.show([bySize[0].id]);
        await check('the smallest part of the model (' + bySize[0].name + ', ' + Math.round(span(bySize[0].bbox)) + ' mm)', [bySize[0].id]);
        // Two small parts that stand close together.
        const mid = (p) => p.bbox[0].map((v, n) => (v + p.bbox[1][n]) / 2);
        const near = bySize.slice(1, 40).sort((a, b) => Math.hypot(...mid(a).map((v, n) => v - mid(bySize[0])[n])) - Math.hypot(...mid(b).map((v, n) => v - mid(bySize[0])[n])))[0];
        g.show([bySize[0].id, near.id]);
        await check('two small parts close together', [bySize[0].id, near.id]);
        // Through the page: the row of one part whose part is the smallest.
        const rows = w.rows().filter((row) => row.pieces === 1 && row.parts === 1);
        const small = rows.map((row) => ({ row, id: w.marksOf(row.key).ids[0] })).sort((a, b) => span(t.byId[a.id].bbox) - span(t.byId[b.id].bbox))[0];
        if (small) {
          const heading = await k.showRow(small.row.key);
          await k.press(heading.id.replace('-title', '-show'), 400);
          await check('"Show in the picture" on the row "' + small.row.text + '" (' + Math.round(span(t.byId[small.id].bbox)) + ' mm)', [small.id]);
          m.ringsInFree('"Show in the picture" on a row of one small part');
          t.need(m.rings().length === 1, m.rings().length + ' rings for a row of one part');
          await t.idle('a small part on show');
        } else t.skip('"Show in the picture" on a row of one small part: steps-messy.xlsx has no settled row of one part as it opens');
        return out;
      }),
      wait: 200,
      shot: 'picture-11-not-too-close',
    },
  ];
  // Parts in a set order: the rings carry their numbers.
  const numberSteps = [
    {
      name: 'a row whose parts go in a set order: each ring carries its number, 1 for the first, beside its own ring; "Which ones" for that row shows the same numbers',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const m = await window.__moreKit();
        const g = window.__guide;
        const w = g.write;
        // The written-down decisions of the fixture hold one row put in order: its decisions are made through the page's own way of changing a draft.
        const ordered = window.__values.decisions.find((each) => each.type === 'pieces' && each.ordered === true);
        if (!t.need(!!ordered, 'the decisions of steps-messy.xlsx put no row in order')) return null;
        const mine = window.__values.decisions.filter((each) => each.row === ordered.row);
        for (const decision of mine.slice(0, mine.indexOf(ordered) + 1)) {
          const said = w.act(decision);
          t.need(said !== '' && said !== 'Nothing was changed.', 'the decision ' + JSON.stringify(decision).slice(0, 100) + ' changed nothing');
        }
        await w.settled();
        const row = w.rows().find((each) => each.key === ordered.row);
        t.need(row?.numbered === true && row.pieces === ordered.pieces.length, 'the row is not in a set order of ' + ordered.pieces.length + ': ' + JSON.stringify(row));
        const heading = await k.showRow(ordered.row);
        const p = heading.id.replace('-title', '');
        await k.press(p + '-show', 400);
        await t.settle(8000, 500);
        const check = (label) => {
          const rings = m.rings();
          const tags = m.tags();
          t.need(rings.length === ordered.pieces.length, label + ': ' + rings.length + ' rings for ' + ordered.pieces.length + ' parts in order');
          t.need(tags.length === ordered.pieces.length, label + ': ' + tags.length + ' numbers are on show for ' + ordered.pieces.length + ' parts in order');
          ordered.pieces.forEach((id, index) => {
            const tag = tags.find((each) => each.id === id);
            const ring = rings.find((each) => each.id === id);
            if (!t.need(!!tag && !!ring, label + ': part ' + (index + 1) + ' (' + id + ') has ' + (ring ? 'a ring' : 'no ring') + ' and ' + (tag ? 'a number' : 'no number'))) return;
            t.need(tag.text === String(index + 1), label + ': part ' + (index + 1) + ' in the order carries the number "' + tag.text + '"');
            // Beside its own ring, just outside it, at one of its four corners (the one furthest from the other marks), and nearer to its own ring than to any other.
            const away = Math.hypot(tag.x - ring.x, tag.y - ring.y);
            t.need(away >= ring.r * 0.6 && away <= ring.r + 40 && Math.abs(tag.x - ring.x) > 4 && Math.abs(tag.y - ring.y) > 4, label + ': the number ' + tag.text + ' is ' + Math.round(away) + ' px from the middle of its ring (radius ' + Math.round(ring.r) + ') at ' + Math.round(tag.x - ring.x) + ',' + Math.round(tag.y - ring.y));
            const nearer = rings.filter((other) => other !== ring && Math.hypot(tag.x - other.x, tag.y - other.y) - other.r < away - ring.r - 1);
            t.need(nearer.length === 0, label + ': the number ' + tag.text + ' stands nearer to the ring of ' + nearer.map((other) => other.id).join(', ') + ' than to its own');
            t.need(tag.w >= 16 && tag.h >= 16 && tag.x > 0 && tag.x < innerWidth && tag.y > 0 && tag.y < innerHeight, label + ': the number ' + tag.text + ' is ' + Math.round(tag.w) + ' x ' + Math.round(tag.h) + ' at ' + Math.round(tag.x) + ',' + Math.round(tag.y));
            // What is under the number's middle is the number itself (it can be read: nothing of the page lies over it).
            const top = document.elementFromPoint(tag.x, tag.y);
            t.need(!top || top.id === 'stage' || !!top.closest('#mark-rings'), label + ': the number ' + tag.text + ' lies under ' + (top?.id || top?.className || top?.tagName));
          });
          t.need(k.same(w.marks().numbers.map((each) => each.id), ordered.pieces), label + ': the order the page numbers by is not the order of the row');
          return { rings: rings.length, numbers: tags.map((tag) => tag.text).join(' ') };
        };
        const onRow = check('the row in a set order');
        m.ringsInFree('the row in a set order');
        await t.idle('numbers on the rings');
        window.__numbers = { row: ordered.row, p, pieces: ordered.pieces };
        return { row: row.text, ...onRow, words: m.marked() };
      }, { decisions: messyDecisions }),
      wait: 200,
      shot: 'picture-12-numbers',
    },
    {
      when: '!!window.__numbers',
      name: '"Which ones" for the row in a set order: the picture shows the chosen parts with their numbers; "Move down" on the first moves its number',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const m = await window.__moreKit();
        const g = window.__guide;
        const w = g.write;
        const { p, pieces } = window.__numbers;
        const more = document.getElementById(p + '-more');
        if (more && !more.open) more.querySelector('summary').click();
        await t.sleep(200);
        await k.press(p + '-which', 400);
        if (!t.need(!!document.getElementById('which-card'), '"Which ones" did not open from "More for this row"')) return null;
        await t.settle(8000, 500);
        t.need(document.getElementById('which-ordered').checked, '"These go in a set order" is not ticked for a row in a set order');
        t.need(m.marked().startsWith(m.count(pieces.length) + ': the chosen parts, in their order.'), 'the page says "' + m.marked() + '"');
        const before = m.tags();
        t.need(before.length === pieces.length && pieces.every((id, index) => before.find((tag) => tag.id === id)?.text === String(index + 1)), 'the numbers on show are ' + before.map((tag) => tag.text).join(' ') + ' for ' + pieces.length + ' parts in order');
        // The first part of the list gets the highlight and is moved down one place: it is number 2 now, and the picture says so.
        const first = document.querySelector('#which-parts .pick-row');
        first.focus();
        await t.sleep(200);
        await k.press('which-down', 300);
        await t.settle(4000, 300);
        const after = m.tags();
        t.need(after.find((tag) => tag.id === pieces[0])?.text === '2' && after.find((tag) => tag.id === pieces[1])?.text === '1', 'after "Move down" the first two parts carry ' + after.find((tag) => tag.id === pieces[0])?.text + ' and ' + after.find((tag) => tag.id === pieces[1])?.text);
        await t.idle('"Which ones" in a set order');
        await k.press('which-cancel', 300);
        t.need(!document.getElementById('which-card'), '"Cancel" did not leave "Which ones"');
        // Nothing was changed: on the row the numbers are as they were.
        await t.settle(4000, 300);
        const back = m.tags();
        t.need(back.length === pieces.length && back.find((tag) => tag.id === pieces[0])?.text === '1', 'after "Cancel" the first part carries "' + back.find((tag) => tag.id === pieces[0])?.text + '" of ' + back.length + ' numbers');
        return { before: before.map((tag) => tag.text).join(' '), afterMoveDown: after.map((tag) => tag.id.split('/').pop() + '=' + tag.text).join(' ') };
      }),
      wait: 200,
    },
  ];
  const pictureRun = [
    ...messyOpen(),
    {
      name: 'arriving on five cards: what is marked is the parts of the card\'s rows, each of the first 24 pieces has one ring, every ring is inside the free area, and the page says in words how many pieces',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const m = await window.__moreKit();
        const g = window.__guide;
        const w = g.write;
        const draft = w.draft();
        const rows = w.rows();
        // Five cards that have parts, spread over the draft: what arrives fitted, and four steps.
        const withParts = draft.steps.map((step, index) => ({ card: index + 1, parts: step.rows.reduce((sum, key) => sum + (rows.find((row) => row.key === key)?.parts ?? 0), 0) })).filter((each) => each.parts > 0);
        const cards = [0, ...[0, 1, 2, 3].map((n) => withParts[Math.floor((n * (withParts.length - 1)) / 3)]?.card).filter((card) => card !== undefined)];
        const out = [];
        for (const card of [...new Set(cards)]) {
          await k.goCard(card);
          await t.settle(6000, 400);
          const keys = card === 0 ? draft.fitted : draft.steps[card - 1].rows;
          // `count`: the parts of the model the rows hold (all of them are tinted). `pieces`: what the rows
          // count, a ready-built piece as one (each gets one ring, and the sentence gives this number).
          const count = keys.reduce((sum, key) => sum + (rows.find((row) => row.key === key)?.parts ?? 0), 0);
          const pieces = keys.reduce((sum, key) => sum + (rows.find((row) => row.key === key)?.pieces ?? 0), 0);
          const marked = w.marked();
          t.need(m.sameSet(marked, g.marked()), 'card ' + card + ': the page says ' + marked.length + ' parts are marked and the engine holds ' + g.marked().length);
          t.need(marked.length === count, 'card ' + card + ': ' + marked.length + ' parts are marked and its rows hold ' + count);
          t.need(w.marks().pieces === pieces && w.marks().row === null, 'card ' + card + ': the page counts ' + w.marks().pieces + ' marked pieces (row ' + w.marks().row + ') and its rows hold ' + pieces);
          const rings = m.rings();
          const wanted = Math.min(pieces, 24);
          const stood = rings.reduce((sum, ring) => sum + ring.count, 0);
          t.need(stood === wanted, 'card ' + card + ': ' + rings.length + ' marks are drawn, which stand for ' + stood + ' of the ' + pieces + ' marked pieces');
          t.need(rings.every((ring) => marked.includes(ring.id)) && new Set(rings.map((ring) => ring.id)).size === rings.length, 'card ' + card + ': a ring is on a part that is not marked, or two rings name the same piece');
          m.ringsInFree('card ' + card, rings);
          m.ringsApart('card ' + card, rings);
          const words = m.marked();
          if (count === 0) t.need(words === 'Nothing is marked in the picture.', 'card ' + card + ' says "' + words + '"');
          else t.need(words.startsWith(m.count(pieces)), 'card ' + card + ' says "' + words + '" for ' + pieces + ' marked pieces');
          await t.idle('card ' + card + ' with ' + count + ' parts marked');
          out.push({ card, marked: count, pieces, rings: rings.length, words });
        }
        return out;
      }),
      wait: 200,
      shot: 'picture-1-card',
    },
    {
      // (This step took the place of "a row of several parts: one ring each", which counted the parts of the model
      // inside each ready-built piece: 24 rings on 8 GPU modules. The promise is now the lead's: a row is counted,
      // stepped through and ringed by its pieces.)
      name: 'a row of ready-built pieces (the one with the most) is counted, stepped through and ringed by its pieces: "N parts marked", "Part 1 of N", one ring round the box of each piece; every part of the model inside them is tinted',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const m = await window.__moreKit();
        const g = window.__guide;
        const w = g.write;
        const rows = w.rows();
        const out = {};
        // A row that is ONE ready-built piece of several parts of the model: 1 part marked, one ring, nothing to step through.
        const single = rows.find((each) => each.pieces === 1 && each.parts > 1);
        if (single) {
          const name = w.draft().rows.find((each) => each.key === single.key).name;
          const heading = await k.showRow(single.key);
          const p = heading.id.replace('-title', '');
          await k.press(p + '-show', 400);
          await t.settle(6000, 400);
          t.need(m.marked().startsWith('1 part marked: ' + name + '. Where it is: '), 'a row of one ready-built piece (' + single.parts + ' parts of the model): the sentence reads "' + m.marked() + '"');
          t.need(m.rings().length === 1, m.rings().length + ' rings for the one piece of "' + name + '"');
          t.need(w.marked().length === single.parts, w.marked().length + ' parts are tinted for "' + name + '", which holds ' + single.parts);
          t.need(!document.getElementById(p + '-part') && !document.getElementById(p + '-next'), '"' + name + '" is one piece and has "Previous part" and "Next part"');
          t.need(w.said().at(-1) === 'Showing ' + name + '.', 'the page said "' + w.said().at(-1) + '"');
          out.single = { row: name, inModel: single.parts, words: m.marked() };
        } else t.skip('a row that is one ready-built piece of several model parts: steps-messy.xlsx has none settled as it opens (the "Check this" step sees one piece of several parts marked)');
        // The row with the most pieces that are each made of several parts of the model: 8 x GPU module.
        const row = rows.filter((each) => each.pieces > 1 && each.pieces <= 24 && each.parts > each.pieces).sort((a, b) => b.pieces - a.pieces)[0];
        if (!t.need(!!row, 'the sheet has no row of several ready-built pieces')) return null;
        const name = w.draft().rows.find((each) => each.key === row.key).name;
        const heading = await k.showRow(row.key);
        const p = heading.id.replace('-title', '');
        await t.sleep(200);
        // The keyboard on the row's title is enough to mark it: nothing has been pressed.
        const marks = w.marksOf(row.key);
        t.need(marks.pieces.length === row.pieces && marks.ids.length === row.parts && !marks.asked, '"' + name + '" marks ' + marks.pieces.length + ' pieces of ' + marks.ids.length + ' parts; the row holds ' + row.pieces + ' pieces of ' + row.parts + ' parts');
        t.need(m.sameSet(w.marked(), marks.ids), 'with the keyboard on the title of "' + name + '", ' + w.marked().length + ' parts are marked, not its ' + marks.ids.length);
        t.need(k.text('#' + p + '-part') === row.pieces + ' parts', 'beside "Show in the picture" the row says "' + k.text('#' + p + '-part') + '"');
        await k.press(p + '-show', 400);
        await t.settle(6000, 400);
        const rings = m.rings();
        t.need(rings.length === row.pieces, rings.length + ' rings for the ' + row.pieces + ' pieces of "' + name + '"');
        t.need(w.marked().length === row.parts, w.marked().length + ' parts are tinted for the row, which holds ' + row.parts + ' parts of the model');
        t.need(m.marked().startsWith(row.pieces + ' parts marked: ' + name + '. '), 'the sentence reads "' + m.marked() + '"');
        // (The third round's promise: with a part on show, the line under the card says which part that is and where, in place of where the first is.)
        t.need(/ On show: part 1, [a-z]/.test(m.marked()), 'the sentence does not say which part is on show and where it is: "' + m.marked() + '"');
        t.need(k.text('#' + p + '-part') === 'Part 1 of ' + row.pieces, 'the row says "' + k.text('#' + p + '-part') + '"');
        const showing = (n) => new RegExp('^Showing part ' + n + ' of ' + row.pieces + ': ' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\. Where it is: [a-z][^.]*\\. Its mark is the heavier one, with the number ' + n + '\\.$');
        t.need(showing(1).test(w.said().at(-1)), 'the page said "' + w.said().at(-1) + '"');
        // One ring per piece, named by the piece's first part, with its middle inside the piece as it is drawn (the box round all its parts).
        marks.pieces.forEach((piece, index) => {
          const ring = rings.find((each) => each.id === piece[0]);
          if (!t.need(!!ring, 'piece ' + (index + 1) + ' of "' + name + '" has no ring of its own')) return;
          const spots = piece.map((id) => g.screenPos(id)).filter((spot) => spot?.visible);
          const left = Math.min(...spots.map((spot) => spot.x - spot.radius));
          const right = Math.max(...spots.map((spot) => spot.x + spot.radius));
          const top = Math.min(...spots.map((spot) => spot.y - spot.radius));
          const bottom = Math.max(...spots.map((spot) => spot.y + spot.radius));
          t.need(ring.x >= left && ring.x <= right && ring.y >= top && ring.y <= bottom, 'the ring of piece ' + (index + 1) + ' is at ' + Math.round(ring.x) + ',' + Math.round(ring.y) + ', outside its piece (' + [left, top, right, bottom].map(Math.round).join(',') + ')');
          // Round the whole piece, not round one of its parts: no part of the piece is the ring's middle unless the piece is drawn round it.
          const middle = { x: (left + right) / 2, y: (top + bottom) / 2 };
          t.need(Math.hypot(ring.x - middle.x, ring.y - middle.y) <= Math.max(24, Math.hypot(right - left, bottom - top) * 0.35), 'the ring of piece ' + (index + 1) + ' is ' + Math.round(Math.hypot(ring.x - middle.x, ring.y - middle.y)) + ' px from the middle of its piece');
        });
        t.need(new Set(rings.map((ring) => ring.id)).size === rings.length, 'two rings name the same piece');
        m.ringsInFree('"' + name + '"', rings);
        // Eight boards side by side: eight marks that can be counted, none covering its neighbour.
        m.ringsApart('"' + name + '"', rings);
        await t.idle('a row of ready-built pieces marked');
        // "Next part" goes to the second piece and the count stays by pieces; then the whole row again, for the still.
        const view = m.view();
        await k.press(p + '-next', 400);
        await t.settle(8000, 500);
        t.need(k.text('#' + p + '-part') === 'Part 2 of ' + row.pieces, 'after "Next part" the row says "' + k.text('#' + p + '-part') + '"');
        t.need(showing(2).test(w.said().at(-1)), 'after "Next part" the page said "' + w.said().at(-1) + '"');
        // (The third round's promise, in place of "Next part moves the view": stepping between the pieces of a row keeps the side and
        // the distance the row is shown from while the piece on show is in sight from there; only a piece that is hidden moves the camera.)
        const onShow = document.querySelector('#mark-rings g[data-ring][data-now="true"]');
        t.need(!!onShow && onShow.style.display !== 'none', 'after "Next part" no mark is the heavier one');
        if (onShow && onShow.dataset.behind !== 'true') t.need(m.view() === view, '"Next part" moved the view from ' + view + ' to ' + m.view() + ', although part 2 is in sight from where the row is shown');
        t.need(/ On show: part 2, [a-z]/.test(m.marked()), 'after "Next part" the sentence reads "' + m.marked() + '"');
        t.need(m.rings().length <= row.pieces && w.marked().length === row.parts, 'after "Next part" ' + w.marked().length + ' parts are tinted');
        await k.press(p + '-show', 400);
        await t.settle(8000, 500);
        t.need(m.rings().length === row.pieces, m.rings().length + ' rings after "Show in the picture" again');
        await t.idle('the whole row on show again');
        return { ...out, row: name, pieces: row.pieces, inModel: row.parts, rings: rings.map((ring) => ring.kind + ' r' + Math.round(ring.r)), words: m.marked() };
      }),
      wait: 200,
      shot: 'picture-2-pieces',
    },
    {
      name: 'a "Check this" row: the keyboard on its title marks the part its "Yes, it is ..." button names and the sentence says so, without moving the view; "Show in the picture" is there and brings it into view',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const m = await window.__moreKit();
        const g = window.__guide;
        const w = g.write;
        const rows = w.rows();
        const open = w.answers().find((each) => each.row !== undefined && (each.answers[0]?.label ?? '').startsWith('Yes, it is ') && rows.find((row) => row.key === each.row)?.band === 'Check this' && rows.find((row) => row.key === each.row)?.pieces === 0);
        if (!t.need(!!open, 'no "Check this" row asks "Yes, it is ..."')) return null;
        const cad = open.answers[0].label.slice('Yes, it is '.length);
        await k.goCard(k.cardOfRow(open.row));
        await t.settle(6000, 400);
        const cardSaid = m.marked();
        const cardMarked = w.marked();
        const view = m.view();
        // The keyboard comes to the row's title (as "Next thing that needs you" leaves it).
        const heading = document.querySelector('[data-row="' + CSS.escape(open.row) + '"] h3');
        heading.focus();
        heading.scrollIntoView({ block: 'start' });
        await t.sleep(250);
        await t.settle(4000, 300);
        const p = heading.id.replace('-title', '');
        const marks = w.marksOf(open.row);
        const n = marks.pieces.length;
        const about = n === 1 ? 'part' : 'parts';
        t.need(marks.asked && marks.what === cad && n > 0, 'the row marks "' + marks.what + '" (asked about: ' + marks.asked + ', ' + n + ' pieces); its first answer names ' + cad);
        // Every marked part is that part of the model, by parts.json itself: it carries that CAD name, or it stands under a sub-assembly of that name.
        const under = t.file.groups.filter((group) => group.name === cad).map((group) => group.id + '/');
        const strangers = marks.ids.filter((id) => t.byId[id]?.name !== cad && !under.some((prefix) => id.startsWith(prefix)));
        t.need(strangers.length === 0, strangers.length + ' of the ' + marks.ids.length + ' marked parts are not ' + cad + ', the first: ' + strangers[0]);
        const follows = m.followsKeyboard('a "Check this" row');
        t.need(m.marked().startsWith(n + ' ' + about + ' marked: ' + cad + ', the ' + about + ' this row is asked about.'), 'the sentence under the card reads "' + m.marked() + '"');
        t.need(m.marked() !== cardSaid && !m.sameSet(w.marked(), cardMarked), 'what is marked did not change when the keyboard went from the card to the row');
        t.need(m.view() === view, 'the view moved when the keyboard came to the row: ' + view + ' then ' + m.view());
        t.need(m.rings().length <= Math.min(n, 24), m.rings().length + ' rings for ' + n + ' marked pieces');
        await t.idle('a row with the part it is asked about marked');
        const show = document.getElementById(p + '-show');
        if (!t.need(!!show && show.getAttribute('aria-disabled') !== 'true' && !document.getElementById(p + '-show-why'), '"Show in the picture" is not available on a row that is asked about a part' + (document.getElementById(p + '-show-why') ? ': "' + k.text('#' + p + '-show-why') + '"' : ''))) return follows;
        window.__check = { row: open.row, p, cad, n, view, cardMarked };
        return { ...follows, cad };
      }),
      wait: 200,
      shot: 'picture-7-check-arrived',
    },
    {
      when: '!!window.__check',
      name: '"Show in the picture" on that row brings the part it is asked about into view, once, with its ring inside the free area',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const m = await window.__moreKit();
        const g = window.__guide;
        const w = g.write;
        const { row, p, cad, n, view } = window.__check;
        await k.press(p + '-show', 400);
        await t.settle(8000, 500);
        const show = document.getElementById(p + '-show');
        t.need(show.getAttribute('aria-pressed') === 'true', 'the button does not say that the row is on show');
        const shown = m.view();
        t.need(shown !== view, '"Show in the picture" did not move the view');
        const rings = m.rings();
        t.need(rings.length === Math.min(n, 24), rings.length + ' rings for ' + n + ' marked pieces once they are in view');
        m.ringsInFree('the part a row is asked about, on show', rings);
        const about = n === 1 ? 'part' : 'parts';
        t.need(w.said().at(-1) === (n === 1 ? 'Showing ' + cad + ', the part this row is asked about.' : 'Showing ' + cad + ': the ' + n + ' parts this row is asked about.'), 'the page said "' + w.said().at(-1) + '"');
        t.need(m.marked().startsWith(n + ' ' + about + ' marked: ' + cad + ', the ' + about + ' this row is asked about.'), 'the sentence under the card reads "' + m.marked() + '"');
        t.need(m.sameSet(w.marked(), w.marksOf(row).ids), 'what is marked changed when the row was put on show');
        await t.idle('after "Show in the picture" on a row with no part yet');
        t.need(m.view() === shown, 'the view went on moving');
        return { rings: rings.map((ring) => ring.kind + ' ' + Math.round(ring.x) + ',' + Math.round(ring.y)), said: w.said().at(-1), words: m.marked() };
      }),
      wait: 200,
      shot: 'picture-7-check-shown',
    },
    {
      when: '!!window.__check',
      name: 'the keyboard goes back to the row\'s title (set-up for the Tab that follows)',
      eval: jw(async () => {
        const k = await window.__writeKit();
        document.getElementById(window.__check.p + '-title').focus();
        await new Promise((done) => setTimeout(done, 150));
        return k.check('on the row title');
      }),
      key: ['Tab'],
      wait: 300,
    },
    {
      when: '!!window.__check',
      name: 'a real Tab from the row\'s title lands on its first answer and the same part stays marked; on the card\'s title the parts of the whole card are marked again; nothing moved the view',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const m = await window.__moreKit();
        const w = window.__guide.write;
        const { row, p, cardMarked } = window.__check;
        t.need(document.activeElement?.id === p + '-answer-1', 'Tab from the row\'s title went to ' + (document.activeElement?.id || 'nothing') + ', not to its first answer');
        const onAnswer = m.followsKeyboard('on the first answer of the row');
        t.need(onAnswer.row === row, 'the picture is about ' + onAnswer.row + ' with the keyboard on the answer of ' + row);
        const view = m.view();
        const title = document.getElementById('card-title');
        if (!t.need(!!title, 'the card has no title to put the keyboard on')) return onAnswer;
        title.focus();
        await t.sleep(250);
        t.need(w.marks().row === null, 'with the keyboard on the card\'s title the picture is still about the row ' + w.marks().row);
        t.need(m.sameSet(w.marked(), cardMarked), 'with the keyboard on the card\'s title ' + w.marked().length + ' parts are marked; the card\'s rows hold ' + cardMarked.length);
        await t.settle(4000, 300);
        t.need(m.view() === view, 'the view moved when the keyboard went to the card\'s title');
        const onCard = m.marked();
        t.need(!onCard.includes('asked about'), 'with the keyboard on the card\'s title the page says "' + onCard + '"');
        // Back on the row for the T presses that follow.
        document.getElementById(p + '-title').focus();
        await t.sleep(200);
        window.__tPrev = null;
        return { onAnswer, onCard };
      }),
      wait: 200,
    },
    ...[1, 2, 3, 4].flatMap((n) => [
      { name: 'a real T (' + n + ')', key: ['t'], wait: 700 },
      {
        name: 'after T (' + n + '): the keyboard is on the title of an open item, and the picture marks what that row is about; on the same card the view did not move',
        eval: jw(async () => {
          const t = await window.__setup();
          const k = await window.__writeKit();
          const m = await window.__moreKit();
          const w = window.__guide.write;
          await t.settle(8000, 500);
          const on = document.activeElement?.id ?? '';
          t.need(/^(row-\d+-title|ask-\d+-title|card-title)$/.test(on), 'after T the keyboard is on ' + (on || 'nothing'));
          const follows = m.followsKeyboard('after T');
          const card = w.state().card;
          const prev = window.__tPrev;
          if (prev && prev.card === card) t.need(m.view() === prev.view, 'T to another item of the same card moved the view: ' + prev.view + ' then ' + m.view());
          window.__tPrev = { card, view: m.view() };
          await t.idle('after T, with ' + w.marked().length + ' parts marked');
          k.check('after T');
          return { ...follows, card };
        }),
      },
    ]),
    {
      name: 'on a question about the card itself (not about one of its rows) the picture marks the parts of all the card\'s rows again',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const m = await window.__moreKit();
        const w = window.__guide.write;
        const draft = w.draft();
        const rows = w.rows();
        const partsOn = (card) => (card === 0 ? draft.fitted : card <= draft.steps.length ? draft.steps[card - 1].rows : []).reduce((sum, key) => sum + (rows.find((row) => row.key === key)?.parts ?? 0), 0);
        // The open items that are about a step or the whole guide; one on a card that has parts, if there is one.
        const own = w.questions().filter((each) => each.row === undefined);
        const cardOf = (question) => (question.step !== undefined ? draft.steps.findIndex((step) => step.id === question.step) + 1 : question.code === 'FITTED_SUGGESTED' ? 0 : draft.steps.length + 1);
        let pick = own.find((each) => partsOn(cardOf(each)) > 0);
        let emptied = null;
        if (!pick) {
          // The sheet asks nothing about a step that has parts as it opens. One is made the way an author would make it:
          // the instruction of the step with the most parts is taken away, so the step asks for one (it is put back at the end).
          const at = draft.steps.map((step, index) => ({ step, parts: partsOn(index + 1) })).sort((a, b) => b.parts - a.parts)[0];
          if (at && at.parts > 0) {
            const said = w.act({ type: 'step-words', step: at.step.id, field: 'title', value: '' });
            if (said !== '' && said !== 'Nothing was changed.') emptied = { id: at.step.id, title: at.step.title };
            pick = w.questions().find((each) => each.row === undefined && each.step === at.step.id);
          }
        }
        pick = pick ?? own[0];
        if (!pick) {
          t.skip('a question about the card itself: steps-messy.xlsx asks none as it opens');
          return null;
        }
        window.__emptied = emptied;
        await k.goCard(cardOf(pick));
        await t.settle(6000, 400);
        // First a row of the card (when it has one), so that what is marked is a row's; then the question's own title, where T would put the keyboard.
        const rowTitle = document.querySelector('#write-card .w-rowblock h3');
        if (rowTitle) {
          rowTitle.focus();
          await t.sleep(200);
          m.followsKeyboard('on a row of the card');
        }
        const view = m.view();
        const title = [...document.querySelectorAll('#write-card .w-own h3')][0] ?? document.getElementById('card-title');
        if (!t.need(!!title, 'the card has no title of a question of its own')) return null;
        title.focus();
        await t.sleep(250);
        const follows = m.followsKeyboard('on a question about the card itself');
        t.need(follows.row === null, 'the picture is about the row ' + follows.row + ' with the keyboard on ' + title.id);
        await t.settle(4000, 300);
        t.need(m.view() === view, 'the view moved when the keyboard went to the card\'s own question');
        await t.idle('on a question about the card itself');
        t.need(partsOn(cardOf(pick)) === 0 || follows.parts > 0, 'the card of the question has parts and none are marked');
        if (window.__emptied) {
          const back = w.act({ type: 'step-words', step: window.__emptied.id, field: 'title', value: window.__emptied.title });
          t.need(back !== '' && back !== 'Nothing was changed.', 'the instruction of the step could not be put back');
          await w.settled();
        }
        return { code: pick.code, madeForThis: !!window.__emptied, ...follows };
      }),
      wait: 200,
    },
    {
      name: '"Choose the part" as it opens: the top row of the list has the highlight and is what the picture marks, counted as its row says; the view did not move (the keys that follow type into the search box)',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const m = await window.__moreKit();
        const g = window.__guide;
        const w = g.write;
        const row = w.rows().find((each) => each.band === 'No match');
        if (!t.need(!!row, 'no row without a match to open the chooser from')) return null;
        const heading = await k.showRow(row.key);
        await t.settle(6000, 400);
        const view = m.view();
        await k.press(heading.id.replace('-title', '-answer-1'), 400);
        if (!t.need(!!document.getElementById('choose-card'), 'the chooser did not open')) return null;
        await t.settle(6000, 400);
        // What the top row must mark: read from the row itself (its title, and "N in the model").
        window.__top = (label) => {
          const first = document.querySelector('#choose-list .pick-row');
          if (!t.need(!!first, label + ': nothing is listed')) return null;
          const title = first.querySelector('.pick-title').innerText.trim();
          const inModel = Number((first.querySelector('.pick-status')?.innerText.match(/(\d+) in the model/) ?? [])[1]);
          t.need(first.getAttribute('aria-current') === 'true', label + ': the top row, ' + title + ', does not have the highlight');
          const said = m.marked();
          t.need(said.startsWith(m.count(inModel) + ': ' + title + '.'), label + ': the top row is ' + title + ' (' + inModel + ' in the model) and the page says "' + said + '"');
          t.need(w.marks().pieces === inModel, label + ': ' + w.marks().pieces + ' pieces are marked for ' + title + ', ' + inModel + ' in the model');
          t.need(w.marked().length >= inModel && m.sameSet(w.marked(), g.marked()), label + ': ' + w.marked().length + ' parts are marked and the engine holds ' + g.marked().length);
          t.need(m.rings().length <= Math.min(inModel, 24), label + ': ' + m.rings().length + ' rings for ' + inModel + ' pieces');
          t.need(m.view() === view, label + ': the view moved, from ' + view + ' to ' + m.view());
          return { title, inModel, said };
        };
        const opening = window.__top('as the chooser opens');
        t.need(document.activeElement?.id === 'choose-search', 'the keyboard is on ' + (document.activeElement?.id || 'nothing') + ', not in the search box');
        window.__chooser = { view, opening };
        await t.idle('the chooser as it opens');
        return opening;
      }),
      key: ['h', 'e', 'a', 't', 's', 'i', 'n', 'k'],
      wait: 400,
    },
    {
      when: '!!window.__chooser',
      name: '"Choose the part" after typing: the top row of what is listed is marked after every change of the search text, the view never moves; with nothing listed nothing is marked and the page says so',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const m = await window.__moreKit();
        const g = window.__guide;
        const w = g.write;
        const { view, opening } = window.__chooser;
        const search = document.getElementById('choose-search');
        t.need(search.value === 'heatsink', 'the search box holds "' + search.value + '" after the keys h e a t s i n k');
        await t.settle(4000, 300);
        const typed = window.__top('after typing "heatsink"');
        t.need(!!typed && typed.title.toLowerCase().includes('heatsink'), 'the top row after typing "heatsink" is ' + typed?.title);
        t.need(!!typed && !!opening && typed.title !== opening.title, 'the search text did not change the top row (it was ' + opening?.title + ' as the chooser opened), so this step shows nothing');
        t.need(document.activeElement === search, 'typing moved the keyboard out of the search box');
        // Nothing is listed: nothing is marked, and the page says so.
        const type = async (text) => {
          const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
          set.call(search, text);
          search.dispatchEvent(new InputEvent('input', { bubbles: true }));
          await t.sleep(250);
        };
        await type('zzzz no such part');
        t.need(document.querySelectorAll('#choose-list .pick-row').length === 0, 'something is listed for "zzzz no such part"');
        t.need(m.marked() === 'Nothing is marked in the picture.', 'with nothing listed the page says "' + m.marked() + '"');
        t.need(w.marked().length === 0 && g.marked().length === 0 && m.rings().length === 0, 'with nothing listed ' + w.marked().length + ' parts are marked and ' + m.rings().length + ' rings are drawn');
        t.need(k.text('#choose-count').startsWith('No part of the model matches these words.'), 'the list says "' + k.text('#choose-count') + '"');
        t.need(m.view() === view, 'the view moved while the search text changed');
        // The text taken away letter by letter: the top row is marked after each change.
        const seen = new Set();
        for (const text of ['heatsin', 'heat', 'he', '']) {
          await type(text);
          const top = window.__top('with "' + text + '" in the search box');
          if (top) seen.add(top.title);
        }
        t.need(seen.has(opening?.title), 'with the search box empty again the top row is not ' + opening?.title);
        await type('heatsink');
        const again = window.__top('with "heatsink" typed again');
        t.need(again?.title === typed?.title, 'the same text gives another top row the second time: ' + again?.title);
        await t.idle('the chooser with the top row of the list marked');
        return { opening, typed, again, topRowsSeen: [...seen] };
      }),
      wait: 300,
      shot: 'picture-8-chooser-typed',
    },
    {
      when: '!!window.__chooser',
      name: 'the chooser is left by "Cancel" (the step after this opens it again for the screws)',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        await k.press('choose-cancel', 300);
        t.need(!document.getElementById('choose-card'), '"Cancel" did not leave the chooser');
        return k.check('after "Cancel"');
      }),
      wait: 200,
    },
    {
      name: 'the screws in the chooser: all of them are marked, rings are on the first 24, and the sentence says so; moving through the list changes what is marked and not the view',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const m = await window.__moreKit();
        const g = window.__guide;
        const w = g.write;
        const row = w.rows().find((each) => each.band === 'No match');
        if (!t.need(!!row, 'no row without a match to open the chooser from')) return null;
        const heading = await k.showRow(row.key);
        await k.press(heading.id.replace('-title', '-answer-1'), 400);
        if (!t.need(!!document.getElementById('choose-card'), 'the chooser did not open')) return null;
        await t.settle(6000, 400);
        const list = [...document.querySelectorAll('#choose-list .pick-row')];
        // The model's most numerous part number: the screws.
        const counts = {};
        for (const part of t.parts) if (part.pn) counts[part.pn] = (counts[part.pn] ?? 0) + 1;
        const [pn, many] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
        const at = list.findIndex((button) => button.innerText.includes(pn));
        if (!t.need(at >= 0 && many > 24, 'the list has no row for ' + pn + ' (' + many + ' in the model)')) return null;
        const view = m.view();
        const seen = [];
        // Down the list by its own keys' effect: each row takes the highlight in turn.
        for (let n = 0; n <= at; n++) {
          list[n].focus();
          await t.sleep(40);
          seen.push(w.marked().length);
        }
        await t.settle(6000, 400);
        t.need(new Set(seen).size > 1, 'what is marked did not change while moving through ' + (at + 1) + ' rows of the list');
        t.need(m.view() === view, 'moving through the list moved the view from ' + view + ' to ' + m.view());
        t.need(w.marked().length === many, w.marked().length + ' parts marked for ' + pn + ', which the model has ' + many + ' times');
        const rings = m.rings();
        const onCanvas = w.marked().slice(0, 24).filter((id) => g.screenPos(id)?.visible).length;
        t.need(rings.length === onCanvas && rings.length <= 24, rings.length + ' rings are drawn; ' + onCanvas + ' of the first 24 marked parts are on the canvas');
        const sentence = many + ' parts marked: ' + list[at].querySelector('.pick-title').innerText.trim() + '. Marks are on the first 24.';
        t.need(m.marked() === sentence || (m.marked().startsWith(sentence + ' ') && / \d+ of those (is|are) behind other parts \((a dashed mark|dashed marks|one dashed mark, with ×\d+ beside it|\d+ dashed marks, with counts beside them)\)\.$/.test(m.marked())), 'the sentence reads "' + m.marked() + '"');
        await t.idle(many + ' parts marked');
        // "Show in the picture" moves the view, once.
        await k.press('choose-show', 300);
        await t.settle(8000, 500);
        const shown = m.view();
        t.need(shown !== view, '"Show in the picture" did not move the view');
        await t.idle('after "Show in the picture"');
        t.need(m.view() === shown, 'the view went on moving after "Show in the picture"');
        const ringsShown = m.rings();
        const free = t.free();
        t.need(ringsShown.length > 0 && ringsShown.every((ring) => ring.x >= free.left && ring.x <= free.right && ring.y >= free.top && ring.y <= free.bottom), 'after "Show in the picture" a ring is outside the free area');
        window.__pickFrom = { at, pn, many };
        return { pn, many, rings: rings.length, ringsShown: ringsShown.length, words: m.marked(), viewBefore: view, viewAfter: shown };
      }),
      wait: 200,
      shot: 'picture-3-screws',
    },
    ...pickSteps,
    ...whichOpening,
    ...whichSteps,
    ...selectSteps,
    ...cameraSteps,
    ...numberSteps,
    {
      name: 'the 3D view describes itself for this mode',
      eval: jw(async () => {
        const t = await window.__setup();
        const canvas = document.getElementById('stage');
        const ids = (canvas.getAttribute('aria-describedby') ?? '').split(' ');
        const help = document.getElementById('stage-help-write')?.textContent ?? '';
        t.need(ids.includes('stage-help-write') && !ids.includes('stage-help'), 'the 3D view is described by ' + ids.join(' '));
        t.need(help === 'Arrow keys turn and tilt the view. Plus and minus zoom in and out. To choose a part for a row, use Choose another part in that row: its list does everything a click does.', 'the help reads "' + help + '"');
        return { ids };
      }),
    },
    { name: 'reduced motion from here on', media: { 'prefers-reduced-motion': 'reduce' }, wait: 300 },
    {
      name: 'under reduced motion the camera jumps: arriving on a card and "Show in the picture" each leave the view at rest at once',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const m = await window.__moreKit();
        const g = window.__guide;
        const w = g.write;
        const out = [];
        const draft = w.draft();
        const rows = w.rows();
        const card = draft.steps.findIndex((step) => step.rows.some((key) => (rows.find((row) => row.key === key)?.parts ?? 0) > 0)) + 1;
        const jump = async (label, act) => {
          const before = m.view();
          const frames = g.frames();
          await act();
          // One animation frame later the view is where it will stay.
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
          const at = m.view();
          await t.sleep(700);
          const after = m.view();
          t.need(at !== before, label + ': the view did not move');
          t.need(after === at, label + ': the view was still moving after the first frame (' + at + ' then ' + after + '): it glided');
          out.push({ label, frames: g.frames() - frames });
        };
        await k.goCard(0);
        await t.settle(6000, 400);
        await jump('arriving on a card', async () => {
          document.getElementById('write-next').click();
          for (let n = 1; n < card; n++) document.getElementById('write-next').click();
        });
        const show = document.querySelector('#write-card [id^="row-"][id$="-next"]') ?? document.querySelector('#write-card [id^="row-"][id$="-show"]');
        if (t.need(!!show, 'the card has no "Show in the picture"')) await jump('"' + show.innerText.trim() + '"', async () => show.click());
        await t.idle('reduced motion, parts marked');
        return out;
      }),
      wait: 200,
    },
    { name: 'normal motion again', media: {}, wait: 200 },
    { name: 'verdict', eval: js(verdict) },
  ];

  // ============================================================================================
  // write-phone
  // ============================================================================================
  // One list of states, set up through the page; at each: the ids in Tab order, nothing sideways, every control whole and 44 px.
  const STATES = ['start', 'found', 'done', 'check', 'nomatch', 'chooser', 'which', 'words', 'steps', 'todo', 'finish'];
  const stateSteps = (tag, { compare, still }) => {
    const steps = [];
    for (const state of STATES) {
      steps.push({
        name: `${tag}: ${state}`,
        eval: jw(async () => {
          const t = await window.__setup();
          const u = await window.__walkUi();
          const k = await window.__writeKit();
          const m = await window.__moreKit();
          const g = window.__guide;
          const w = g.write;
          const { state, tag, compare } = window.__values;
          await m.closeDialog();
          if (document.getElementById('choose-card')) await k.press('choose-cancel', 200);
          if (document.getElementById('which-card')) await k.press('which-cancel', 200);
          if (document.getElementById('words-cancel')) await k.press('words-cancel', 200);
          const rows = () => w.rows();
          const menu = async (id) => {
            // The head's buttons are in "Menu" where the head is one row ("Menu" is then what "More" is in the wide head).
            if (document.getElementById(id) && t.shown(document.getElementById(id))) return k.press(id, 350);
            await k.press('write-menu', 350);
            return id === 'write-more' ? true : k.press(id, 350);
          };
          if (state === 'start') {
            if (w.screen() !== 'start') {
              await menu('write-more');
              await k.press('more-start-again', 400);
            }
            await k.wait(() => w.screen() === 'start', 'the start screen');
          } else if (state === 'found') {
            if (w.screen() !== 'found') return t.need(false, 'the file was not put into the file control');
          } else if (w.screen() !== 'review') {
            await m.toReview();
          }
          if (state === 'done' || state === 'check' || state === 'nomatch') {
            const band = state === 'done' ? 'Sure' : state === 'check' ? 'Check this' : 'No match';
            const row = rows().find((each) => each.band === band && (state !== 'done' || each.parts > 0));
            if (!t.need(!!row, 'no row is "' + band + '"')) return null;
            await k.showRow(row.key);
          } else if (state === 'chooser') {
            const row = rows().find((each) => each.band === 'No match');
            const heading = await k.showRow(row.key);
            await k.press(heading.id.replace('-title', '-answer-1'), 400);
            t.need(!!document.getElementById('choose-card'), 'the chooser did not open');
          } else if (state === 'which') {
            const open = w.answers().find((each) => each.answers.some((answer) => answer.opens === 'which'));
            const heading = await k.showRow(open.row);
            await k.press(heading.id.replace('-title', '-answer-' + (open.answers.findIndex((answer) => answer.opens === 'which') + 1)), 400);
            t.need(!!document.getElementById('which-card'), '"Which ones" did not open');
          } else if (state === 'words') {
            const card = w.draft().steps.findIndex((step) => (step.title ?? '').trim() !== '') + 1;
            await k.goCard(card);
            await k.press('step-edit', 400);
            t.need(!!document.getElementById('words-done'), 'the words form did not open');
          } else if (state === 'steps') await menu('write-steps');
          else if (state === 'todo') await menu('write-todo');
          else if (state === 'finish') await menu('write-finish');
          await t.sleep(250);
          const label = tag + ', ' + state + ' (' + innerWidth + ' x ' + innerHeight + ')';
          await t.settle(6000, 400);
          if (state !== 'found' && state !== 'start') await t.idle(label, 800);
          u.faults(label);
          m.noSideways(label);
          // Long answers wrap inside the card: no button's words are cut.
          const cut = [...document.querySelectorAll('.write-panel button, dialog[open] button')].filter((button) => t.shown(button) && button.scrollWidth > button.clientWidth + 1);
          t.need(cut.length === 0, label + ': the words of ' + cut.length + ' button(s) are cut, the first: "' + (cut[0]?.innerText ?? '').replace(/\s+/g, ' ').slice(0, 50) + '"');
          const ids = m.tabIds();
          if (compare === 'keep') k.keep('tab:' + state, ids);
          else {
            const wide = k.kept('tab:' + state, null);
            if (!wide) t.skip(label + ': the Tab order at 960 x 540 was not kept to compare with');
            else {
              // The head is one row here: "Menu" stands for its six buttons, and "Move view" joins it.
              // (Not compared: the rows of the list of kept drafts, which grows as the run goes on; and the controls of the picture, which are the dock's at one width and "Move view" at another.)
              const fold = (list) => list.filter((id) => !['write-steps', 'write-todo', 'write-preview', 'write-undo', 'write-finish', 'write-more', 'write-menu', 'pad-toggle', 'view-pad-toggle'].includes(id) && !/^write-drafts-row-/.test(id) && !/^(explode|view|pad|dock|look|replay|blow|assembled|fit)/.test(id) && !document.getElementById(id)?.closest('.dock, .view-pad, .details'));
              const a = fold(wide);
              const b = fold(ids);
              const same = a.length === b.length && a.every((id, index) => id === b[index]);
              t.need(same, label + ': the controls in Tab order are not the ones at 960 x 540. Here: ' + b.filter((id) => !a.includes(id)).slice(0, 6).join(', ') + ' | only there: ' + a.filter((id) => !b.includes(id)).slice(0, 6).join(', ') + (a.length === b.length ? ' | same set, another order' : ''));
            }
          }
          return { state, controls: ids.length };
        }, { state, tag, compare }),
        wait: 150,
        ...(still ? { shot: `${still}-${state}` } : {}),
      });
      if (state === 'start') steps.push(chooseMessy);
    }
    return steps;
  };
  const phoneRun = [
    ...fresh('?q=low#/g/GUIDE/write'),
    ready,
    ...stateSteps('960 x 540', { compare: 'keep', still: null }),
    { name: 'a phone, upright: 375 x 812', size: [375, 812], wait: 500 },
    ...stateSteps('a phone upright', { compare: 'check', still: 'phone' }),
    { name: 'a phone on its side: 812 x 375', size: [812, 375], wait: 500 },
    ...stateSteps('a phone on its side', { compare: 'check', still: 'sideways' }),
    { name: 'a small window: 480 x 270', size: [480, 270], wait: 500 },
    ...stateSteps('480 x 270', { compare: 'check', still: 'small' }),
    { name: 'a phone with its keyboard up: 375 x 400', size: [375, 400], wait: 500 },
    {
      name: 'at 375 x 400 the chooser\'s search box and its first rows are in view (the picture may give way)',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const m = await window.__moreKit();
        const w = window.__guide.write;
        await m.closeDialog();
        const row = w.rows().find((each) => each.band === 'No match');
        const heading = await k.showRow(row.key);
        await k.press(heading.id.replace('-title', '-answer-1'), 500);
        await t.sleep(300);
        const search = document.getElementById('choose-search');
        if (!t.need(!!search, 'the chooser did not open')) return null;
        t.need(document.activeElement === search, 'the keyboard is on ' + (document.activeElement?.id || 'nothing') + ', not in the search box');
        const inView = (element) => {
          const r = element.getBoundingClientRect();
          const top = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 20));
          return r.top >= -0.5 && r.bottom <= innerHeight + 0.5 && !!top && (top === element || element.contains(top) || top.contains(element));
        };
        t.need(inView(search), 'the search box is not in view at 375 x 400: ' + JSON.stringify(t.rect('#choose-search')));
        const listed = [...document.querySelectorAll('#choose-list .pick-row')];
        const whole = listed.filter(inView).length;
        t.need(whole >= 2, 'only ' + whole + ' whole row(s) of the list are in view at 375 x 400');
        m.noSideways('375 x 400, the chooser');
        return { rowsInView: whole, search: t.rect('#choose-search') };
      }),
      wait: 200,
      shot: 'phone-keyboard-up-chooser',
    },
    { name: 'verdict', eval: js(verdict) },
  ];

  // ============================================================================================
  // write-big
  // ============================================================================================
  // The sheet of 300 rows in 60 steps: five rows a step (the screws, which the big model has 840 of;
  // a part taken whole or a name the tool is not sure of; three more by name). Written beside the steps.
  const STEPS = 60;
  const COPIES = big.copies;
  const WHOLE = [
    ['FAN-0218L4', 'Fan', 6],
    ['M321R8GA0BB0-CQKZJ', 'Memory module', 16],
    ['PK8071305072902', 'Processor', 2],
    ['SNK-P0088AP4', 'Heatsink', 2],
    ['MZWLO1T9HCJR-00A07', 'Drive', 8],
    ['PWS-3K01A-1R', 'Power supply', 4],
  ];
  const sheet = [['Step', 'Instruction', 'Part number', 'Part name', 'Quantity', 'Tool', 'Warning', 'Check']];
  for (let step = 1; step <= STEPS; step++) {
    sheet.push([String(step), `Fit group ${step} of the parts`, 'MS-0304-ZN', 'Screw M3 x 4 mm', '9', 'Phillips screwdriver size 1', 'Static can damage the boards.', `Group ${step} is in.`]);
    const whole = WHOLE[step - 1];
    sheet.push(whole ? ['', '', whole[0], whole[1], String(whole[2] * COPIES), '', '', ''] : ['', '', '', `Bracket for group ${step}`, '2', '', '', '']);
    sheet.push(['', '', '', 'Lid', '1', '', '', '']);
    sheet.push(['', '', '', 'Rack rail', '2', '', '', '']);
    sheet.push(['', '', '', 'Air cover', '1', '', '', '']);
  }
  mkdirSync(outDir, { recursive: true });
  const bigSheet = join(outDir, 'big-300-rows.csv').replace(/\\/g, '/');
  writeFileSync(bigSheet, sheet.map((row) => row.join(',')).join('\r\n') + '\r\n');
  const bigRun = [
    {
      name: `a fresh visit to the big model (${big.guide}: the stand-in copied ${COPIES} times); no draft kept`,
      eval: jw(async () => {
        const k = await window.__writeKit();
        sessionStorage.clear();
        localStorage.setItem('ag-look', 'studio');
        await k.clearDrafts();
        history.replaceState(null, '', '?q=low#/g/' + window.__values.guide + '/write');
        return location.search + location.hash;
      }, { guide: big.guide }),
    },
    { name: 'the page is loaded again from scratch', reload: true },
    {
      name: 'the big model is open in "Write the steps", and the readers have loaded',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const g = window.__guide;
        const w = g.write;
        const want = window.__values;
        const began = performance.now();
        while (g.stats().parts !== want.parts && performance.now() - began < 90000) await t.sleep(100);
        t.need(g.stats().parts === want.parts, 'the big model has ' + g.stats().parts + ' parts, not ' + want.parts);
        await w.ready();
        w.setNow(want.now);
        await k.wait(() => w.screen() === 'start', 'the start screen', 30000);
        await t.settle(15000, 600);
        return { parts: g.stats().parts, screen: w.screen() };
      }, { parts: 143 * COPIES, now }),
    },
    { name: `the harness puts the sheet of ${sheet.length - 1} rows into the file control`, files: { selector: '#write-file', paths: [bigSheet] }, wait: 900 },
    {
      name: 'from "Continue" to the review, on the clock',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const g = window.__guide;
        const w = g.write;
        const want = window.__values;
        await k.wait(() => w.screen() === 'found', '"What we found"', 20000);
        await t.sleep(300);
        const start = performance.now();
        document.getElementById('found-continue').focus();
        document.getElementById('found-continue').click();
        while (w.screen() !== 'review' && performance.now() - start < 30000) await t.sleep(16);
        // ...and the card is on the page.
        while (!document.getElementById('card-title') && performance.now() - start < 30000) await t.sleep(16);
        const took = Math.round(performance.now() - start);
        t.need(w.screen() === 'review', 'the review did not open');
        t.need(took < want.budget, 'from "Continue" to the review took ' + took + ' ms (budget ' + want.budget + ' ms)');
        await w.settled();
        await t.settle(15000, 600);
        const draft = w.draft();
        t.need(draft.steps.length === want.steps && draft.rows.length === want.rows, 'the draft has ' + draft.steps.length + ' steps and ' + draft.rows.length + ' rows');
        await t.idle('the review of the big model, at rest');
        return { ms: took, budget: want.budget, steps: draft.steps.length, rows: draft.rows.length, open: w.questions().length };
      }, { budget: 3000, steps: STEPS, rows: STEPS * 5 }),
      wait: 200,
      shot: 'big-1-review',
    },
    {
      name: 'one answer, from the press to the page at rest, on the clock',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const g = window.__guide;
        const w = g.write;
        const want = window.__values;
        // An item with an answer that is one press: taken through the page's own button.
        const open = w.answers().find((each) => each.row !== undefined && each.answers[0]?.action);
        if (!t.need(!!open, 'no open item has an answer that is one press')) return null;
        const heading = await k.showRow(open.row);
        await t.settle(15000, 600);
        const button = document.getElementById(heading.id.replace('-title', '-answer-1'));
        if (!t.need(!!button, 'the answer has no button')) return null;
        const before = w.questions().length;
        const rev = w.state().rev;
        button.focus();
        const start = performance.now();
        button.click();
        // At rest: the page has been drawn again and nothing more is drawn.
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        const drawn = Math.round(performance.now() - start);
        await w.settled();
        t.need(w.state().rev === rev + 1, 'the answer was ' + (w.state().rev - rev) + ' changes to the draft, not one');
        t.need(drawn < want.budget, 'one answer took ' + drawn + ' ms to the page drawn again (budget ' + want.budget + ' ms)');
        await w.settled();
        await t.settle(15000, 500);
        return { ms: drawn, budget: want.budget, code: open.code, openBefore: before, openAfter: w.questions().length };
      }, { budget: 500 }),
    },
    {
      name: 'T through twenty items: each lands on a heading of an open item, and no press takes long',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const g = window.__guide;
        const w = g.write;
        const seen = [];
        let worst = 0;
        for (let n = 0; n < 20; n++) {
          const start = performance.now();
          document.getElementById('write-needs').click();
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
          await t.sleep(30);
          worst = Math.max(worst, performance.now() - start - 30);
          const on = document.activeElement?.id ?? '';
          t.need(/^(row-\d+-title|ask-\d+-title|card-title)$/.test(on), 'press ' + (n + 1) + ': the keyboard is on "' + on + '"');
          seen.push(w.state().card + ':' + on);
        }
        t.need(new Set(seen).size === 20, 'twenty presses visited ' + new Set(seen).size + ' different items');
        t.need(worst < window.__values.budget, 'the slowest press took ' + Math.round(worst) + ' ms (budget ' + window.__values.budget + ' ms)');
        u.keyboard('after T twenty times');
        await t.settle(15000, 500);
        return { items: new Set(seen).size, worstMs: Math.round(worst), last: seen[seen.length - 1] };
      }, { budget: 500 }),
    },
    {
      name: 'in Steps, "Move to position" takes step 50 to position 5 in one action',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const m = await window.__moreKit();
        const w = window.__guide.write;
        const before = w.draft();
        const step = before.steps[49];
        const rev = w.state().rev;
        await k.press('write-steps', 400);
        const row = document.getElementById('write-outline-list-row-51');
        if (!t.need(!!row, 'the list of steps has no row for step 50')) return null;
        row.focus();
        await t.sleep(150);
        const select = document.getElementById('outline-position');
        select.value = '5';
        select.dispatchEvent(new Event('change', { bubbles: true }));
        await t.sleep(100);
        const start = performance.now();
        await k.press('outline-move', 0);
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        const took = Math.round(performance.now() - start);
        const after = w.draft();
        t.need(after.steps[4].id === step.id, 'step 50 is now at position ' + (after.steps.findIndex((each) => each.id === step.id) + 1));
        t.need(after.steps.length === before.steps.length && before.steps.filter((each) => each.id !== step.id).every((each, index) => after.steps.filter((other) => other.id !== step.id)[index].id === each.id), 'the other steps did not keep their order');
        await w.settled();
        t.need(w.state().rev === rev + 1, 'the move was ' + (w.state().rev - rev) + ' changes, not one');
        const said = w.said();
        t.need(said[said.length - 1].startsWith('Step 50 is now step 5:'), 'the page said "' + said[said.length - 1] + '"');
        await m.closeDialog();
        return { ms: took, said: said[said.length - 1] };
      }),
    },
    {
      name: `"Which ones" for the ${42 * COPIES} screws opens with the groups first, and "Take the nearest 9" works`,
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        const want = window.__values;
        const row = w.rows().find((each) => each.text.includes('MS-0304-ZN'));
        const heading = await k.showRow(row.key);
        // Through the row's own "Which ones" (in "More for this row"), whatever its question offers.
        const more = document.getElementById(heading.id.replace('-title', '-more'));
        more.open = true;
        await t.sleep(100);
        const start = performance.now();
        await k.press(heading.id.replace('-title', '-which'), 0);
        while (!document.getElementById('which-card') && performance.now() - start < 10000) await t.sleep(16);
        const opened = Math.round(performance.now() - start);
        if (!t.need(!!document.getElementById('which-card'), '"Which ones" did not open')) return null;
        await t.sleep(300);
        t.need(k.text('#which-title') === 'Which 9 of the ' + want.screws + '?', 'the heading reads "' + k.text('#which-title') + '"');
        const groups = document.getElementById('which-groups');
        const parts = document.getElementById('which-parts');
        t.need(!!groups && groups.querySelectorAll('.pick-row').length > 0, 'no groups are listed');
        t.need(!!parts && !!(groups.compareDocumentPosition(parts) & Node.DOCUMENT_POSITION_FOLLOWING), 'the groups are not first');
        t.need(document.getElementById('which-one-by-one').open === false, '"One by one" starts open with ' + want.screws + ' parts');
        document.querySelector('#which-one-by-one summary').click();
        await t.sleep(400);
        const near = performance.now();
        await k.press('which-nearest', 0);
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        const nearMs = Math.round(performance.now() - near);
        await t.sleep(200);
        t.need(k.text('#which-status').startsWith('9 parts chosen.'), 'after "Take the nearest 9" the line reads "' + k.text('#which-status') + '"');
        t.need(document.getElementById('which-use').getAttribute('aria-disabled') !== 'true' && k.text('#which-use') === 'Use these 9', '"Use these 9" is not there to press: ' + k.text('#which-use'));
        await k.press('which-use', 400);
        const after = w.rows().find((each) => each.key === row.key);
        t.need(after.parts === 9, 'the row holds ' + after.parts + ' parts');
        await w.settled();
        await t.settle(15000, 500);
        await t.idle('the big model after "Which ones"');
        return { openedMs: opened, nearestMs: nearMs, groups: groups.querySelectorAll('.pick-row').length, parts: after.parts };
      }, { screws: 42 * COPIES }),
      wait: 200,
      shot: 'big-2-which',
    },
    {
      name: 'script time per frame with parts marked does not depend on how many are marked (a paced drag of the view)',
      eval: jw(async () => {
        const t = await window.__setup();
        const g = window.__guide;
        // Nine parts marked, then every screw of the model: the same drag, and the frame cost is compared.
        const screws = t.parts.filter((part) => part.pn === 'MS-0304-ZN').map((part) => part.id);
        const all = g.partIds().filter((id) => /screw/i.test(id));
        const drag = async () => {
          const before = JSON.parse(JSON.stringify(g.perf()?.motion ?? null));
          for (let n = 0; n < 24; n++) {
            g.nudge({ turn: n % 2 ? 1 : -1 });
            await new Promise((done) => requestAnimationFrame(done));
          }
          await t.settle(8000, 400);
          return { before, after: g.perf()?.motion ?? null };
        };
        g.mark(screws.slice(0, 9));
        await t.settle(8000, 400);
        const few = await drag();
        g.mark(all.length > 24 ? all : screws);
        await t.settle(8000, 400);
        const many = await drag();
        await t.idle('every screw of the big model marked');
        const marked = g.marked().length;
        // Then every part of the model, as 24 ready-built pieces of over a hundred parts each: one ring round each piece, and the same cost per frame.
        const ids = g.partIds();
        const size = Math.ceil(ids.length / 24);
        const pieces = Array.from({ length: 24 }, (_, n) => ids.slice(n * size, (n + 1) * size)).filter((piece) => piece.length > 0);
        g.mark(ids, pieces);
        await t.settle(8000, 400);
        const whole = await drag();
        await t.idle('every part of the big model marked, in 24 pieces');
        const ringsOfPieces = [...document.querySelectorAll('#mark-rings g[data-ring]')].filter((group) => group.style.display !== 'none').length;
        const inPieces = g.marked().length;
        g.mark(null);
        await t.settle(8000, 400);
        t.need(g.marked().length === 0 && document.getElementById('mark-rings').hidden, 'clearing the marks left ' + g.marked().length + ' marked');
        // The time from one frame to the next while the view turns: with every screw marked it is what it is with nine (a fifth and 5 ms of slack for the timing itself).
        const a = few.after?.averageMs ?? 0;
        const b = many.after?.averageMs ?? 0;
        t.need(marked > 24 && a > 0 && b > 0, 'the frames of the two drags were not timed: ' + JSON.stringify({ marked, a, b }));
        t.need(b <= a * 1.2 + 5, 'a frame takes ' + Math.round(b) + ' ms with ' + marked + ' parts marked and ' + Math.round(a) + ' ms with 9');
        const c = whole.after?.averageMs ?? 0;
        t.need(inPieces === ids.length && ringsOfPieces > 0 && ringsOfPieces <= pieces.length, inPieces + ' parts are marked in ' + pieces.length + ' pieces, with ' + ringsOfPieces + ' rings');
        t.need(c > 0 && c <= a * 1.2 + 5, 'a frame takes ' + Math.round(c) + ' ms with ' + inPieces + ' parts marked in ' + pieces.length + ' pieces and ' + Math.round(a) + ' ms with 9 parts');
        return { markedMany: marked, frameMsWith9: Math.round(a * 10) / 10, frameMsWithAll: Math.round(b * 10) / 10, inPieces, pieces: pieces.length, ringsOfPieces, frameMsInPieces: Math.round(c * 10) / 10 };
      }),
    },
    { name: 'verdict', eval: js(verdict) },
  ];

  // ============================================================================================
  // write-private
  // ============================================================================================
  const cleanCsv = { decisions: JSON.parse(read('expected/steps-clean.csv.decisions.json')), guide: read('expected/steps-clean.csv.guide.json') };
  const privateRun = [
    ...fresh('?q=low#/g/GUIDE/write'),
    {
      name: 'the writing tools and both readers have loaded; the page says the network can be switched off; a listener notes anything the page\'s own policy stops',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const u = await window.__walkUi();
        const m = await window.__moreKit();
        const w = window.__guide.write;
        window.__stopped = [];
        document.addEventListener('securitypolicyviolation', (event) => window.__stopped.push(event.violatedDirective + ' ' + event.blockedURI));
        await w.ready();
        w.setNow(window.__values.now);
        await k.wait(() => w.screen() === 'start', 'the start screen');
        await k.wait(() => k.text('#write-readers') === 'Ready. You can switch off the network now; this page keeps working.', 'the line that says the network can be switched off');
        await t.settle(8000, 500);
        const policy = document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content ?? '';
        t.need(/connect-src 'self' blob: data:(;|$)/.test(policy) && /form-action 'none'/.test(policy) && /frame-src 'none'/.test(policy) && /object-src 'none'/.test(policy), 'the page\'s policy reads "' + policy + '"');
        t.need(!/script-src|default-src/.test(policy), 'the policy names scripts: "' + policy + '"');
        t.need(document.querySelector('meta[name="referrer"]')?.content === 'no-referrer', 'the page does not ask for no referrer');
        window.__entries = performance.getEntriesByType('resource').length;
        return { readers: k.text('#write-readers'), policy, resources: window.__entries, kits: [typeof u, typeof m] };
      }, { now }),
    },
    { name: 'the network is switched off', offline: true, wait: 300 },
    { name: 'the harness puts steps-clean.csv into the file control', files: { selector: '#write-file', paths: [file('steps-clean.csv')] }, wait: 700 },
    {
      name: 'with the network off: "What we found", "Continue", every decision, a preview and back, and the guide is saved: the expected one, word for word',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const m = await window.__moreKit();
        const g = window.__guide;
        const w = g.write;
        const want = window.__values;
        await m.toReview();
        const left = k.decide(want.decisions);
        t.need(left === 0, 'after the decisions ' + left + ' things are still open');
        await w.settled();
        // The template is made in the page, with the network off.
        // A preview and back: the player, the check and the compile all run with no network.
        await k.press('write-preview', 0);
        await k.wait(() => w.screen() === 'preview', 'the preview', 15000);
        await t.settle(10000, 500);
        t.need(g.walk.check().result !== 'fail', 'the preview\'s guide fails its check');
        await k.press('preview-back', 0);
        await k.wait(() => w.screen() === 'review', 'the review after the preview', 15000);
        await t.settle(10000, 500);
        await k.press('write-finish', 350);
        const before = w.saved().length;
        document.getElementById('finish-save-guide').click();
        await t.sleep(250);
        const saved = w.saved().slice(before);
        t.need(saved.length === 1 && saved[0].text === want.guide, 'the saved file is not the expected guide word for word');
        await m.closeDialog();
        return { name: saved[0]?.name, same: saved[0]?.text === want.guide, decisions: want.decisions.length };
      }, cleanCsv),
    },
    {
      name: 'still with the network off: the template is made in the page; the draft is saved as a file; a reload-free return to the start screen and an example file',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const m = await window.__moreKit();
        const w = window.__guide.write;
        await k.press('write-more', 350);
        await k.press('more-start-again', 400);
        await k.wait(() => w.screen() === 'start', 'the start screen');
        const before = w.saved().length;
        await k.press('write-template-xlsx');
        await k.press('write-template-csv');
        t.need(w.saved().length === before + 2, 'the template buttons saved ' + (w.saved().length - before) + ' files with the network off');
        // An example of the page's own (a chunk that was loaded with the mode).
        await k.press('write-sample-procedure', 600);
        await k.wait(() => w.screen() === 'found', '"What we found" for the example procedure', 15000);
        const sentence = k.text('#found-sentence');
        await m.toReview();
        return { saved: w.saved().map((each) => each.name), example: sentence, open: w.questions().length };
      }),
      wait: 200,
      shot: 'private-offline-review',
    },
    {
      name: 'nothing was asked of any other site, nothing was stopped by the policy, and every file the page loaded came from this site',
      eval: jw(async () => {
        const t = await window.__setup();
        const w = window.__guide.write;
        const entries = performance.getEntriesByType('resource').map((entry) => entry.name);
        const away = entries.filter((name) => new URL(name, location.href).origin !== location.origin);
        t.need(away.length === 0, away.length + ' file(s) came from another site: ' + away.slice(0, 3).join(', '));
        t.need(w.offSite().length === 0, 'the page\'s own list of what came from elsewhere is not empty: ' + w.offSite().join(', '));
        t.need(window.__stopped.length === 0, 'the page\'s policy stopped ' + window.__stopped.length + ' request(s): ' + window.__stopped.slice(0, 3).join(' | '));
        const sinceOffline = entries.length - window.__entries;
        return { files: entries.length, sinceTheNetworkWentOff: sinceOffline, fromElsewhere: away.length, stoppedByPolicy: window.__stopped.length };
      }),
    },
    { name: 'the network is back', offline: false, wait: 200 },
    { name: 'verdict', eval: js(verdict) },
  ];

  // ============================================================================================
  // write-faults
  // ============================================================================================
  const faultsRun = [
    {
      name: `a fresh visit to ${faultGuide}: the stand-in under another name, with a draft file where its guide.json should be`,
      eval: jw(async () => {
        sessionStorage.clear();
        for (const key of Object.keys(localStorage)) if (key.startsWith('ag-progress:')) localStorage.removeItem(key);
        history.replaceState(null, '', '?q=low#/g/' + window.__values.guide);
        return location.search + location.hash;
      }, { guide: faultGuide }),
    },
    { name: 'the page is loaded again from scratch', reload: true },
    {
      name: '"Guide check" says the file is a draft, in one sentence, and no steps run',
      eval: jw(async () => {
        const t = await window.__setup();
        const g = window.__guide;
        await g.walk.ready;
        await t.settle(10000, 500);
        const check = g.walk.check();
        const sentence = 'This file is a draft, not finished instructions. Open it in "Write the steps" to finish it.';
        t.need(check.result === 'fail', 'the check of a draft file is "' + check.result + '"');
        t.need(check.problems.length === 1 && check.problems[0].code === 'GUIDE_IS_DRAFT' && check.problems[0].message === sentence, 'the check says: ' + JSON.stringify(check.problems.slice(0, 3)));
        t.need(g.walk.steps().length === 0, 'the page has ' + g.walk.steps().length + ' steps from a draft file');
        const page = document.body.innerText.replace(/\s+/g, ' ');
        t.need(page.includes('Guide check'), 'the page has no "Guide check"');
        // The section is opened if it is closed, as a person would.
        const section = [...document.querySelectorAll('details, section')].find((element) => /Guide check/.test(element.querySelector('summary, h2, h3')?.innerText ?? ''));
        if (section && section.tagName === 'DETAILS' && !section.open) section.querySelector('summary').click();
        await t.sleep(300);
        t.need(document.body.innerText.replace(/\s+/g, ' ').includes(sentence), 'the sentence is not on the page as text');
        const build = [...document.querySelectorAll('button')].find((button) => /Build it step by step/.test(button.innerText));
        t.need(!build || build.getAttribute('aria-disabled') === 'true' || build.disabled, '"Build it step by step" can be pressed for a draft file');
        t.need(g.walk.player().mode === 'look', 'the player is in "' + g.walk.player().mode + '"');
        return { check: check.result, problem: check.problems[0]?.message, steps: g.walk.steps().length, buildButton: build ? (build.getAttribute('aria-disabled') ?? 'pressable') : 'absent' };
      }),
      wait: 300,
      shot: 'faults-draft-as-guide',
    },
    {
      name: 'the address of a step of that guide does not start the steps either',
      eval: jw(async () => {
        const t = await window.__setup();
        const g = window.__guide;
        location.hash = '#/g/' + window.__values.guide + '?s=2';
        await t.sleep(800);
        await t.settle(8000, 500);
        t.need(g.walk.player().mode === 'look', 'a step address put the player in "' + g.walk.player().mode + '"');
        return g.walk.player().mode;
      }, { guide: faultGuide }),
    },
    {
      name: '"Write the steps" still opens for that model, and "Start from the steps this model already has" is not offered',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        location.hash = '#/g/' + window.__values.guide + '/write';
        await w.ready();
        await k.wait(() => w.screen() === 'start', 'the start screen', 15000);
        const from = document.getElementById('write-from-published');
        t.need(!from || from.getAttribute('aria-disabled') === 'true', 'a draft file where the guide should be is offered as "the steps this model already has"');
        return { screen: w.screen(), fromPublished: from ? 'unavailable' : 'absent' };
      }, { guide: faultGuide }),
      wait: 200,
      shot: 'faults-write-start',
    },
    { name: 'verdict', eval: js(verdict) },
  ];

  // ============================================================================================
  // write-stills
  // ============================================================================================
  // One state per still, set up through the page as in write-phone; the address asks for the best quality.
  const still = (state, name) => ({
    name: `still: ${name}`,
    eval: jw(async () => {
      const t = await window.__setup();
      const k = await window.__writeKit();
      const m = await window.__moreKit();
      const g = window.__guide;
      const w = g.write;
      const { state } = window.__values;
      await m.closeDialog();
      for (const id of ['choose-cancel', 'which-cancel', 'words-cancel']) if (document.getElementById(id)) await k.press(id, 200);
      const menu = async (id) => {
        if (document.getElementById(id) && t.shown(document.getElementById(id))) return k.press(id, 350);
        await k.press('write-menu', 350);
        return k.press(id, 350);
      };
      const band = (name, needParts) => w.rows().find((each) => each.band === name && (!needParts || each.parts > 0));
      if (state === 'start') await k.wait(() => w.screen() === 'start', 'the start screen');
      else if (state === 'found') await k.wait(() => w.screen() === 'found', '"What we found"');
      else if (w.screen() === 'found') await m.toReview();
      if (state === 'review-done') {
        // A step whose rows are all settled by the tool.
        const draft = w.draft();
        const rows = w.rows();
        const card = draft.steps.findIndex((step) => step.rows.length > 0 && step.rows.every((key) => rows.find((row) => row.key === key)?.done) && step.rows.some((key) => (rows.find((row) => row.key === key)?.parts ?? 0) > 1)) + 1;
        await k.goCard(Math.max(1, card));
      } else if (state === 'review-check') await k.showRow(band('Check this').key);
      else if (state === 'review-nomatch') await k.showRow(band('No match').key);
      else if (state === 'chooser') {
        const heading = await k.showRow(band('No match').key);
        await k.press(heading.id.replace('-title', '-answer-1'), 400);
        const search = document.getElementById('choose-search');
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        set.call(search, 'chassis');
        search.dispatchEvent(new InputEvent('input', { bubbles: true }));
        await t.sleep(200);
        document.querySelector('#choose-list .pick-row')?.focus();
      } else if (state === 'which') {
        const open = w.answers().find((each) => each.answers.some((answer) => answer.opens === 'which'));
        const heading = await k.showRow(open.row);
        await k.press(heading.id.replace('-title', '-answer-' + (open.answers.findIndex((answer) => answer.opens === 'which') + 1)), 400);
        // The first group that can be ticked gets the highlight and a tick.
        const group = document.querySelector('#which-groups .pick-row:not([aria-disabled="true"])');
        group?.focus();
        group?.click();
      } else if (state === 'todo') await menu('write-todo');
      else if (state === 'finish-ready') {
        if (w.questions().length > 0) k.decide(window.__values.decisions);
        await w.settled();
        await menu('write-finish');
      } else if (state === 'preview') {
        if (w.questions().length > 0) k.decide(window.__values.decisions);
        await w.settled();
        await k.goCard(5);
        await menu('write-preview');
        await k.wait(() => w.screen() === 'preview', 'the preview', 15000);
      } else if (state === 'bom-suggested') await k.goCard(1);
      else if (state === 'procedure') {
        const placed = w.questions().find((each) => each.code === 'CALLOUT_PLACED');
        const draft = w.draft();
        await k.goCard(placed?.step ? draft.steps.findIndex((step) => step.id === placed.step) + 1 : 1);
      }
      await t.sleep(300);
      await t.settle(10000, 600);
      return { state, screen: w.screen(), marked: m.marked(), rings: m.rings().length };
    }, { state, decisions: messyDecisions }),
    wait: 400,
    shot: name,
  });
  const backToStart = {
    name: 'back to the start screen',
    eval: jw(async () => {
      const t = await window.__setup();
      const k = await window.__writeKit();
      const m = await window.__moreKit();
      const w = window.__guide.write;
      if (w.screen() === 'preview') {
        await k.press('preview-back', 0);
        await k.wait(() => w.screen() === 'review', 'the review', 15000);
      }
      await m.closeDialog();
      if (w.screen() === 'review') {
        if (document.getElementById('write-more') && t.shown(document.getElementById('write-more'))) await k.press('write-more', 350);
        else await k.press('write-menu', 350);
        await k.press('more-start-again', 400);
      }
      await k.wait(() => w.screen() === 'start', 'the start screen');
      return w.screen();
    }),
  };
  const fileStep = (name) => ({ name: `the harness puts ${name} into the file control`, files: { selector: '#write-file', paths: [file(name)] }, wait: 800 });

  /** The seeded quantity slip of steps-messy.xlsx, as the page words it, and a sheet with a column the tool cannot be sure of (the same two as tools/shots/write-second.mjs). */
  const DESIGN_QTY_SLIP = 'Your file says 8. In the model, 9 of these hold down the mainboard.';
  const DESIGN_UNSURE_CSV = 'Step,Instruction,Part name,Description,Quantity\n1,Fit the mainboard,Mainboard,The big board,1\n2,Close the lid,Lid,The top cover,1\n';
  // The stills a person judges the design by ("design-..."): each state as an author meets it. A screen "on
  // arrival" is not touched after it came on (nothing is scrolled, nothing is pressed); a row is reached by the
  // page's own controls. Each still says what is on show: where the keyboard is, what the picture marks, how
  // far the panel is scrolled. The promises themselves are checked in the other runs.
  const design = (state, name) => ({
    name: `design still: ${name}`,
    eval: jw(async () => {
      const t = await window.__setup();
      const k = await window.__writeKit();
      const m = await window.__moreKit();
      const g = window.__guide;
      const w = g.write;
      const { state } = window.__values;
      const arrival = state === 'start' || state === 'found' || state === 'found-check';
      if (!arrival) {
        await m.closeDialog();
        for (const id of ['choose-cancel', 'which-cancel', 'words-cancel']) if (document.getElementById(id)) await k.press(id, 200);
        // (A list the still before this one drew open is closed again.)
        for (const list of document.querySelectorAll('select[data-drawn-open]')) {
          list.removeAttribute('size');
          list.removeAttribute('data-drawn-open');
        }
      }
      const menu = async (id) => {
        if (document.getElementById(id) && t.shown(document.getElementById(id))) return k.press(id, 350);
        await k.press('write-menu', 350);
        return k.press(id, 350);
      };
      const onRow = () => document.activeElement?.closest?.('#write-card [data-row]')?.dataset.row ?? null;
      const band = (name) => w.rows().find((each) => each.band === name);
      if (state === 'start') await k.wait(() => w.screen() === 'start', 'the start screen');
      else if (state === 'found') await k.wait(() => w.screen() === 'found', '"What we found"');
      else if (state === 'found-check') {
        // A sheet with a column the tool cannot be sure of, as an author meets "What we found" for it: nothing is touched after it came on.
        await k.wait(() => w.screen() === 'start', 'the start screen');
        const bytes = new TextEncoder().encode(window.__values.unsure);
        await w.open('unsure.csv', btoa(String.fromCharCode(...bytes)));
        await k.wait(() => w.screen() === 'found', '"What we found"');
      }
      else if (w.screen() === 'found') await m.toReview();
      const rows = w.rows();
      const draft = w.draft();
      let how = '';
      // A row as an author comes to it: from the last card, "Next thing that needs you" until the keyboard is on its title.
      const byNeeds = async (key) => {
        await k.goCard(draft.steps.length + 1);
        let presses = 0;
        for (; presses < 60 && onRow() !== key; presses++) {
          await k.press('write-needs', 300);
          await t.settle(6000, 300);
        }
        t.need(onRow() === key, 'after ' + presses + ' presses of "Next thing that needs you" the keyboard is not on the row ' + key);
        how = presses + ' press(es) of "Next thing that needs you"';
      };
      if (state === 'check') {
        // A "Check this" row that is asked "Yes, it is ...": the keyboard on its title, so the picture marks the part it is asked about.
        const open = w.answers().find((each) => each.row !== undefined && (each.answers[0]?.label ?? '').startsWith('Yes, it is ') && rows.find((row) => row.key === each.row)?.band === 'Check this');
        await byNeeds(open ? open.row : band('Check this').key);
      } else if (state === 'nomatch') await byNeeds(band('No match').key);
      else if (state === 'pieces') {
        // The row of ready-built pieces with the most pieces (the GPU modules), and its own "Show in the picture".
        const row = rows.filter((each) => each.pieces > 1 && each.pieces <= 24 && each.parts > each.pieces).sort((a, b) => b.pieces - a.pieces)[0];
        const heading = await k.showRow(row.key);
        await k.press(heading.id.replace('-title', '-show'), 400);
        how = row.text;
      } else if (state === 'chooser-open' || state === 'chooser-typed') {
        const heading = await k.showRow(band('No match').key);
        await k.press(heading.id.replace('-title', '-answer-1'), 400);
        if (state === 'chooser-typed') {
          const search = document.getElementById('choose-search');
          const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
          set.call(search, 'chassis');
          search.dispatchEvent(new InputEvent('input', { bubbles: true }));
        }
      } else if (state === 'which-open') {
        const open = w.answers().find((each) => each.row !== undefined && each.answers.some((answer) => answer.opens === 'which') && rows.find((row) => row.key === each.row)?.pieces === 0) ?? w.answers().find((each) => each.row !== undefined && each.answers.some((answer) => answer.opens === 'which'));
        const heading = await k.showRow(open.row);
        await k.press(heading.id.replace('-title', '-answer-' + (open.answers.findIndex((answer) => answer.opens === 'which') + 1)), 400);
      } else if (state === 't-landed') {
        // From the card of the parts that arrive fitted, "Next thing that needs you" until the keyboard is on the title of a row of a step.
        await k.goCard(0);
        let presses = 0;
        for (; presses < 40 && (presses === 0 || onRow() === null || w.state().card < 1); presses++) {
          await k.press('write-needs', 350);
          await t.settle(6000, 300);
        }
        t.need(onRow() !== null && w.state().card >= 1, 'after ' + presses + ' presses of "Next thing that needs you" the keyboard is not on a row of a step');
        how = presses + ' press(es) of "Next thing that needs you"';
      } else if (state === 'slip-landed' || state === 'slip-shown') {
        // The row of the nine screws that hold down the mainboard (the file says 8), as "Next thing that needs you" lands
        // on it from the first card; then its own "Show in the picture".
        const question = w.questions().find((each) => each.message === window.__values.slip);
        if (t.need(!!question, 'the row "' + window.__values.slip + '" is not among the open items')) {
          await k.goCard(0);
          document.getElementById('card-title').focus();
          let presses = 0;
          for (; presses < 40 && onRow() !== question.row; presses++) {
            await k.press('write-needs', 350);
            await t.settle(6000, 300);
          }
          t.need(onRow() === question.row, 'after ' + presses + ' presses of "Next thing that needs you" the keyboard is not on the row of the nine screws');
          how = presses + ' press(es) of "Next thing that needs you"';
          if (state === 'slip-shown') {
            await k.press(document.activeElement.id.replace('-title', '-show'), 400);
            how += ', then "Show in the picture"';
          }
        }
      } else if (state === 'piece-2') {
        // The same row of ready-built pieces as 'pieces': "Show in the picture", then "Next part".
        const row = rows.filter((each) => each.pieces > 1 && each.pieces <= 24 && each.parts > each.pieces).sort((a, b) => b.pieces - a.pieces)[0];
        const heading = await k.showRow(row.key);
        await k.press(heading.id.replace('-title', '-show'), 400);
        await t.settle(8000, 400);
        await k.press(heading.id.replace('-title', '-next'), 400);
        how = row.text + ': "Show in the picture", then "Next part"';
      } else if (state === 'piece-3') {
        // The same row again: "Show in the picture", then "Next part" twice.
        const row = rows.filter((each) => each.pieces > 1 && each.pieces <= 24 && each.parts > each.pieces).sort((a, b) => b.pieces - a.pieces)[0];
        const heading = await k.showRow(row.key);
        await k.press(heading.id.replace('-title', '-show'), 400);
        await t.settle(8000, 400);
        await k.press(heading.id.replace('-title', '-next'), 400);
        await t.settle(8000, 400);
        await k.press(heading.id.replace('-title', '-next'), 400);
        how = row.text + ': "Show in the picture", then "Next part" twice';
      } else if (state === 'heatsinks-shown' || state === 'fan-cable-shown') {
        // A row by what the file calls it, with the keyboard on its title; then its own "Show in the picture".
        const wanted = state === 'heatsinks-shown' ? /heat ?sink/i : /fan cable/i;
        const row = rows.find((each) => each.parts > 0 && wanted.test(each.text)) ?? rows.find((each) => each.parts > 0 && wanted.test(document.querySelector('[data-row="' + CSS.escape(each.key) + '"] h3')?.innerText ?? ''));
        if (t.need(!!row, 'no row of this file with parts in the model is called ' + wanted)) {
          const heading = await k.showRow(row.key);
          await t.settle(8000, 400);
          await k.press(heading.id.replace('-title', '-show'), 400);
          how = row.text + ' (' + row.pieces + ' piece(s), ' + row.parts + ' part(s)): "Show in the picture"';
        }
      } else if (state === 'memory-landed') {
        // The row that marks 16 pieces (the memory modules), as an author comes to it: from the first card,
        // "Next thing that needs you" until the keyboard is on its title. The picture marks its parts.
        const row = rows.find((each) => w.marksOf(each.key).pieces.length === 16);
        if (t.need(!!row, 'no row of this file marks 16 pieces')) {
          await k.goCard(0);
          document.getElementById('card-title').focus();
          let presses = 0;
          for (; presses < 40 && onRow() !== row.key; presses++) {
            await k.press('write-needs', 350);
            await t.settle(6000, 300);
          }
          t.need(onRow() === row.key, 'after ' + presses + ' presses of "Next thing that needs you" the keyboard is not on the row of the 16 memory modules');
          how = row.text + ': ' + presses + ' press(es) of "Next thing that needs you"';
        }
      } else if (state === 'closed-faint') {
        // No side shows the pieces: the machine put together ("Assembled"), then "Show in the picture" on the nine screws,
        // which are inside the case. The parts in front are drawn faint while the row has the keyboard.
        const question = w.questions().find((each) => each.message === window.__values.slip);
        if (t.need(!!question, 'the row "' + window.__values.slip + '" is not among the open items')) {
          g.explode(0);
          await t.settle(8000, 500);
          const heading = await k.showRow(question.row);
          await k.press(heading.id.replace('-title', '-show'), 400);
          how = 'the machine put together, then "Show in the picture" on the row of the nine screws';
        }
      } else if (state === 'move-list') {
        // The list of steps a row can be moved to, on the first row of the first step. The browser draws an open list
        // in a window of its own, which a still cannot hold: the harness draws the same list open in the page (eight
        // lines of it), so that what each step is called in it can be read. The words are the page's own.
        await k.goCard(1);
        const more = document.getElementById('row-1-more');
        const list = document.getElementById('row-1-to');
        if (t.need(!!more && !!list, 'the first row of step 1 has no "Move to step" list')) {
          more.open = true;
          await t.sleep(200);
          list.setAttribute('size', '8');
          list.setAttribute('data-drawn-open', '1');
          list.focus();
          list.scrollIntoView({ block: 'nearest' });
          how = 'row 1 of step 1, "More for this row", the list drawn open by the harness (' + list.options.length + ' lines)';
        }
      } else if (state === 'tall-item') {
        // "Next thing that needs you" from the first card, over every landing once; then again to the item that is tallest.
        await k.goCard(0);
        document.getElementById('card-title').focus();
        const seen = [];
        for (let presses = 0; presses < 30; presses++) {
          await k.press('write-needs', 300);
          await t.settle(6000, 250);
          const key = onRow();
          if (key === null) continue;
          if (seen.some((each) => each.key === key)) break;
          const block = document.activeElement.closest('[data-row]');
          seen.push({ key, height: block.getBoundingClientRect().height, card: w.state().card });
        }
        const tallest = [...seen].sort((a, b) => b.height - a.height)[0];
        if (t.need(!!tallest, '"Next thing that needs you" landed on no row')) {
          await k.goCard(0);
          document.getElementById('card-title').focus();
          let presses = 0;
          for (; presses < 40 && onRow() !== tallest.key; presses++) {
            await k.press('write-needs', 350);
            await t.settle(6000, 300);
          }
          t.need(onRow() === tallest.key, 'the tallest item was not reached again');
          how = 'the tallest of ' + seen.length + ' items (' + Math.round(tallest.height) + ' px), after ' + presses + ' press(es) of "Next thing that needs you"';
        }
      } else if (state === 'todo') await menu('write-todo');
      else if (state === 'outline') await menu('write-steps');
      else if (state === 'finish-not-ready') {
        t.need(w.questions().length > 0, 'nothing is open in this draft: "Finish" would be ready');
        await menu('write-finish');
      } else if (state === 'finish-ready') {
        if (w.questions().length > 0) k.decide(window.__values.decisions);
        await w.settled();
        await menu('write-finish');
      } else if (state === 'first-step') {
        // A step as it is arrived at from the card before it, by "Next".
        await k.goCard(0);
        await k.goCard(1);
      } else if (state === 'first-step-again') {
        // The same first step reached again by "Back" and "Next", each once the picture has come to rest.
        await k.goCard(0);
        await t.settle(8000, 500);
        await k.goCard(1);
        how = 'the card before it ("Back"), then "Next"';
      } else if (state === 'processors-card') {
        // The card of the two processors (two pieces in the model), arrived at from the card before it, by "Next".
        const isIt = (key) => {
          const row = rows.find((each) => each.key === key);
          return !!row && row.pieces === 2 && /processor|cpu/i.test(row.text) && !/heat ?sink|cooler|socket|fan/i.test(row.text);
        };
        const at = draft.steps.findIndex((step) => step.rows.some(isIt));
        if (t.need(at >= 0, 'no step of this draft holds a row of two processors: ' + rows.filter((row) => row.pieces === 2).map((row) => row.text).join(' | '))) {
          await k.goCard(at);
          await t.settle(8000, 500);
          await k.goCard(at + 1);
          how = 'step ' + (at + 1) + ' ("' + rows.find((row) => draft.steps[at].rows.includes(row.key) && isIt(row.key)).text + '") after the card before it, by "Next"';
        }
      } else if (state === 'nothing') {
        // A step that has nothing to mark, arrived at from the nearest card that has.
        const keysOf = (card) => (card === 0 ? draft.fitted : card <= draft.steps.length ? draft.steps[card - 1].rows : rows.filter((row) => row.step === null && row.band !== 'Left out').map((row) => row.key));
        const count = (card) => keysOf(card).reduce((sum, key) => sum + (rows.find((row) => row.key === key)?.parts ?? 0), 0);
        const cards = [...Array(draft.steps.length).keys()].map((index) => index + 1);
        const empty = cards.filter((card) => count(card) === 0)[0];
        if (t.need(empty !== undefined, 'this draft has no step with nothing to mark')) {
          const near = [...Array(draft.steps.length + 2).keys()].filter((card) => count(card) > 0).sort((a, b) => Math.abs(a - empty) - Math.abs(b - empty))[0];
          await k.goCard(near);
          await t.settle(8000, 500);
          await k.goCard(empty);
          how = 'step ' + empty + ' after card ' + near;
        }
      }
      await t.sleep(300);
      await t.settle(10000, 600);
      const page = document.querySelector('.w-page, #write-card');
      const dialog = document.querySelector('dialog[open]');
      return { state, how, screen: w.screen(), look: g.look(), window: [innerWidth, innerHeight], keyboardOn: document.activeElement?.id || document.activeElement?.tagName || '', dialog: dialog ? dialog.id || 'open' : 'none', panelScrolled: page ? Math.round(page.scrollTop) : null, pageScrolled: Math.round(document.scrollingElement?.scrollTop ?? 0), open: w.questions().length, marked: m.marked(), rings: m.rings().length, blownApart: g.exploded(), view: [Math.round(g.viewpoint().turnDeg), Math.round(g.viewpoint().tiltDeg), Math.round(g.viewpoint().distance)], ...(state === 'slip-shown' ? { sidesTried: g.markSides(), stood: g.markStand() } : {}), ...(state === 'closed-faint' ? { drawnFaint: g.fadedParts().map((part) => part.id.split('/').pop()) } : {}) };
    }, { state, decisions: messyDecisions, slip: DESIGN_QTY_SLIP, unsure: DESIGN_UNSURE_CSV }),
    wait: 400,
    shot: name,
  });
  const inLookFresh = (look) =>
    fresh(`?q=high&look=${look}#/g/GUIDE/write`, `a fresh visit in the look "${look}"`).map((step, index) =>
      index === 0
        ? {
            ...step,
            eval: step.eval.replace("localStorage.setItem('ag-look', 'studio')", `localStorage.setItem('ag-look', '${look}')`),
          }
        : step,
    );
  const designStills = [
    // 960 x 540, Studio: the step spreadsheet (the messy one of the fixtures: it has every kind of row).
    ...fresh('?q=high#/g/GUIDE/write', 'a fresh visit for the design stills'),
    ready,
    design('start', 'design-01-start'),
    chooseMessy,
    design('found', 'design-02-found-step-spreadsheet-on-arrival'),
    design('check', 'design-04-check-this-row-candidate-marked'),
    design('nomatch', 'design-05-no-match-row'),
    design('pieces', 'design-06-gpu-module-row'),
    design('chooser-open', 'design-07-choose-the-part-on-opening'),
    design('chooser-typed', 'design-08-choose-the-part-after-typing'),
    design('which-open', 'design-09-which-ones-on-opening'),
    design('t-landed', 'design-17-review-card-after-t-lands-on-a-row'),
    design('slip-landed', 'design-18-nine-screws-row-after-t-lands'),
    design('slip-shown', 'design-19-nine-screws-row-after-show-in-the-picture'),
    design('piece-2', 'design-20-gpu-module-part-2-of-8'),
    design('piece-3', 'design-24-gpu-module-part-3-of-8'),
    design('heatsinks-shown', 'design-25-heatsinks-row-after-show-in-the-picture'),
    design('fan-cable-shown', 'design-26-fan-cable-row-after-show-in-the-picture'),
    design('closed-faint', 'design-27-nine-screws-no-side-shows-them-parts-in-front-faint'),
    {
      name: 'the machine is blown apart again, as an author has it',
      eval: jw(async () => {
        const t = await window.__setup();
        const g = window.__guide;
        document.getElementById('card-title')?.focus();
        g.explode(1);
        await t.settle(8000, 500);
        return { blownApart: g.exploded(), drawnFaint: g.fadedParts().length };
      }),
    },
    design('todo', 'design-13-to-do'),
    design('finish-not-ready', 'design-14-finish-not-ready-step-spreadsheet'),
    design('finish-ready', 'design-16-finish-ready'),
    // The parts list (the messy one), in a visit of its own: the picture is as a new author finds it.
    ...fresh('?q=high#/g/GUIDE/write', 'a fresh visit for the design stills of a parts list'),
    ready,
    fileStep('bom-messy.csv'),
    design('found', 'design-03-found-parts-list-on-arrival'),
    design('first-step', 'design-10-parts-list-step-on-arrival'),
    design('first-step-again', 'design-28-parts-list-first-step-after-back-and-next'),
    design('processors-card', 'design-29-parts-list-two-processors-card-on-arrival'),
    design('outline', 'design-11-parts-list-steps-list'),
    design('move-list', 'design-21-parts-list-move-to-step-list-drawn-open'),
    design('todo', 'design-22-parts-list-to-do'),
    design('finish-not-ready', 'design-15-finish-not-ready-parts-list'),
    // A sheet with a column the tool is not sure of ("Please check"), in a visit of its own.
    ...fresh('?q=high#/g/GUIDE/write', 'a fresh visit for the design still of a column to check'),
    ready,
    design('found-check', 'design-23-found-a-column-to-check-on-arrival'),
    // A Word procedure, in a visit of its own.
    ...fresh('?q=high#/g/GUIDE/write', 'a fresh visit for the design still of a Word procedure'),
    ready,
    fileStep('procedure-messy.docx'),
    design('nothing', 'design-12-word-procedure-step-nothing-to-mark'),
    // Blueprint and Night Lab: the "Check this" row and "Which ones".
    ...['blueprint', 'night'].flatMap((look) => [
      ...inLookFresh(look),
      ready,
      chooseMessy,
      design('check', `design-${look}-check-this-row`),
      design('which-open', `design-${look}-which-ones-on-opening`),
      design('slip-landed', `design-${look}-18-nine-screws-row-after-t-lands`),
      design('slip-shown', `design-${look}-19-nine-screws-row-after-show-in-the-picture`),
    ]),
    // A phone, upright: the nine most important.
    ...fresh('?q=high#/g/GUIDE/write', 'a fresh visit for the design stills on a phone'),
    { name: 'a phone, upright: 375 x 812', size: [375, 812], wait: 500 },
    ready,
    design('start', 'design-phone-01-start'),
    chooseMessy,
    design('found', 'design-phone-02-found-step-spreadsheet-on-arrival'),
    design('check', 'design-phone-04-check-this-row-candidate-marked'),
    design('chooser-open', 'design-phone-07-choose-the-part-on-opening'),
    design('chooser-typed', 'design-phone-08-choose-the-part-after-typing'),
    design('which-open', 'design-phone-09-which-ones-on-opening'),
    design('t-landed', 'design-phone-17-review-card-after-t-lands-on-a-row'),
    design('tall-item', 'design-phone-18-t-lands-on-a-tall-item'),
    design('memory-landed', 'design-phone-24-sixteen-memory-modules'),
    design('todo', 'design-phone-13-to-do'),
    design('finish-not-ready', 'design-phone-14-finish-not-ready-step-spreadsheet'),
    ...fresh('?q=high#/g/GUIDE/write', 'a fresh visit for the design still of a parts list on a phone'),
    ready,
    fileStep('bom-messy.csv'),
    design('found', 'design-phone-03-found-parts-list-on-arrival'),
    ...fresh('?q=high#/g/GUIDE/write', 'a fresh visit for the design still of a column to check on a phone'),
    ready,
    design('found-check', 'design-phone-23-found-a-column-to-check-on-arrival'),
    // A small phone (320 x 568, the smallest that is promised): T lands on the tallest item; the 16 memory modules.
    ...fresh('?q=high#/g/GUIDE/write', 'a fresh visit for the design stills on a small phone'),
    { name: 'a small phone, upright: 320 x 568', size: [320, 568], wait: 500 },
    ready,
    chooseMessy,
    design('tall-item', 'design-small-phone-18-t-lands-on-a-tall-item'),
    design('memory-landed', 'design-small-phone-24-sixteen-memory-modules'),
    { name: 'back to 960 x 540', size: [960, 540], wait: 300 },
  ];
  const stillsRun = [
    ...fresh('?q=high#/g/GUIDE/write'),
    ready,
    still('start', 'write-start'),
    chooseMessy,
    still('found', 'write-found'),
    still('review-done', 'write-review-done'),
    still('review-check', 'write-review-check'),
    still('review-nomatch', 'write-review-nomatch'),
    still('chooser', 'write-chooser'),
    still('which', 'write-which'),
    still('todo', 'write-todo'),
    still('finish-ready', 'write-finish-ready'),
    still('preview', 'write-preview'),
    backToStart,
    fileStep('bom-clean.xlsx'),
    still('bom-suggested', 'write-bom-suggested'),
    backToStart,
    fileStep('procedure-messy.docx'),
    still('procedure', 'write-procedure'),
    // The other two looks.
    ...['blueprint', 'night'].flatMap((look) => [
      ...fresh(`?q=high&look=${look}#/g/GUIDE/write`, `a fresh visit in the look "${look}"`).map((step, index) =>
        index === 0
          ? {
              ...step,
              eval: step.eval.replace("localStorage.setItem('ag-look', 'studio')", `localStorage.setItem('ag-look', '${look}')`),
            }
          : step,
      ),
      ready,
      chooseMessy,
      still('review-check', `${look}-write-review-check`),
      still('which', `${look}-write-which`),
      still('chooser', `${look}-write-chooser`),
      still('finish-ready', `${look}-write-finish-ready`),
    ]),
    // A phone.
    ...fresh('?q=high#/g/GUIDE/write', 'a fresh visit for the phone stills'),
    { name: 'a phone, upright: 375 x 812', size: [375, 812], wait: 500 },
    ready,
    still('start', 'phone-write-start'),
    chooseMessy,
    still('found', 'phone-write-found'),
    still('review-check', 'phone-write-review-check'),
    still('chooser', 'phone-write-chooser'),
    still('which', 'phone-write-which'),
    still('finish-ready', 'phone-write-finish-ready'),
    { name: 'back to 960 x 540', size: [960, 540], wait: 300 },
    // The stills the design is judged by (see `design` above).
    ...designStills,
    { name: 'verdict', eval: js(verdict) },
  ];

  // ============================================================================================
  // write-marks
  // ============================================================================================
  // Stills of what the picture marks beside the review, at the best quality: a "Check this" row with
  // the part it is asked about (as "Next thing that needs you" leaves the page, then after "Show in
  // the picture"), a row of ready-built pieces with one ring each, "Which ones" as it opens, "Choose
  // the part" after typing, and a card with nothing to mark; the first two also in the other looks.
  // The promises themselves are checked in write-picture: here each still only says what it shows.
  const markStill = (state, name) => ({
    name: `still: ${name}`,
    eval: jw(async () => {
      const t = await window.__setup();
      const k = await window.__writeKit();
      const m = await window.__moreKit();
      const g = window.__guide;
      const w = g.write;
      const { state } = window.__values;
      await m.closeDialog();
      for (const id of ['choose-cancel', 'which-cancel', 'words-cancel']) if (document.getElementById(id)) await k.press(id, 200);
      if (w.screen() === 'found') await m.toReview();
      const rows = w.rows();
      const draft = w.draft();
      const onRow = () => document.activeElement?.closest?.('#write-card [data-row]')?.dataset.row ?? null;
      let how = '';
      if (state === 'check-arrived') {
        // As an author meets it: from the last card, "Next thing that needs you" until the keyboard is on the title of a "Check this" row that is asked "Yes, it is ...".
        const open = w.answers().filter((each) => each.row !== undefined && (each.answers[0]?.label ?? '').startsWith('Yes, it is ') && rows.find((row) => row.key === each.row)?.band === 'Check this');
        await k.goCard(draft.steps.length + 1);
        let presses = 0;
        for (; presses < 30 && !open.some((each) => each.row === onRow()); presses++) {
          await k.press('write-needs', 350);
          await t.settle(6000, 300);
        }
        t.need(open.some((each) => each.row === onRow()), 'after ' + presses + ' presses of "Next thing that needs you" the keyboard is not on a "Check this" row');
        how = presses + ' presses of "Next thing that needs you"';
      } else if (state === 'check-shown') {
        // The same row as the still before last: its own "Show in the picture".
        const open = w.answers().find((each) => each.row !== undefined && (each.answers[0]?.label ?? '').startsWith('Yes, it is ') && rows.find((row) => row.key === each.row)?.band === 'Check this');
        const heading = await k.showRow(open.row);
        if (t.need(!!heading, 'the "Check this" row is not on its card')) await k.press(heading.id.replace('-title', '-show'), 400);
      } else if (state === 'pieces') {
        const row = rows.filter((each) => each.pieces > 1 && each.pieces <= 24 && each.parts > each.pieces).sort((a, b) => b.pieces - a.pieces)[0];
        const heading = await k.showRow(row.key);
        await k.press(heading.id.replace('-title', '-show'), 400);
      } else if (state === 'which-opening') {
        const open = w.answers().find((each) => each.row !== undefined && each.answers.some((answer) => answer.opens === 'which') && rows.find((row) => row.key === each.row)?.pieces === 0);
        const heading = await k.showRow(open.row);
        await k.press(heading.id.replace('-title', '-answer-' + (open.answers.findIndex((answer) => answer.opens === 'which') + 1)), 400);
      } else if (state === 'chooser-typed') {
        // From the card as it was arrived at (the still before this one): the row "Case", and "chassis" typed into the search box. The view is not moved.
        const heading = document.querySelector('[data-row="' + CSS.escape(rows.find((each) => each.band === 'No match').key) + '"] h3') ?? (await k.showRow(rows.find((each) => each.band === 'No match').key));
        heading.focus();
        heading.scrollIntoView({ block: 'start' });
        await t.sleep(150);
        await k.press(heading.id.replace('-title', '-answer-1'), 400);
        const search = document.getElementById('choose-search');
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        set.call(search, 'chassis');
        search.dispatchEvent(new InputEvent('input', { bubbles: true }));
      } else if (state === 'nothing') {
        const keysOf = (card) => (card === 0 ? draft.fitted : card <= draft.steps.length ? draft.steps[card - 1].rows : rows.filter((row) => row.step === null && row.band !== 'Left out').map((row) => row.key));
        const count = (card) => keysOf(card).reduce((sum, key) => sum + (rows.find((row) => row.key === key)?.parts ?? 0), 0);
        const cards = [...Array(draft.steps.length + 2).keys()];
        const empty = cards.filter((card) => count(card) === 0).pop();
        const near = cards.filter((card) => count(card) > 0).sort((a, b) => Math.abs(a - empty) - Math.abs(b - empty))[0];
        await k.goCard(near);
        await t.settle(8000, 500);
        await k.goCard(empty);
        how = 'card ' + empty + ' after card ' + near;
      }
      await t.sleep(300);
      await t.settle(10000, 600);
      const rings = m.rings();
      const free = t.free();
      return { state, how, on: document.activeElement?.id ?? '', marked: m.marked(), rings: rings.length, ringsInFree: rings.filter((ring) => ring.x >= free.left && ring.x <= free.right && ring.y >= free.top && ring.y <= free.bottom).length, look: g.look(), view: m.view() };
    }, { state }),
    wait: 400,
    shot: name,
  });
  const inLook = (look) =>
    fresh(`?q=high&look=${look}#/g/GUIDE/write`, `a fresh visit in the look "${look}"`).map((step, index) =>
      index === 0
        ? {
            ...step,
            eval: step.eval.replace("localStorage.setItem('ag-look', 'studio')", `localStorage.setItem('ag-look', '${look}')`),
          }
        : step,
    );
  const marksRun = [
    ...fresh('?q=high#/g/GUIDE/write'),
    ready,
    chooseMessy,
    markStill('check-arrived', 'marks-check-arrived'),
    markStill('chooser-typed', 'marks-chooser-typed'),
    markStill('check-shown', 'marks-check-shown'),
    markStill('pieces', 'marks-pieces'),
    markStill('which-opening', 'marks-which-opening'),
    markStill('nothing', 'marks-nothing-to-mark'),
    ...['blueprint', 'night'].flatMap((look) => [...inLook(look), ready, chooseMessy, markStill('check-arrived', `${look}-marks-check-arrived`), markStill('check-shown', `${look}-marks-check-shown`), markStill('pieces', `${look}-marks-pieces`)]),
    { name: 'verdict', eval: js(verdict) },
  ];

  return { 'write-inputs': inputsRun, 'write-picture': pictureRun, 'write-phone': phoneRun, 'write-big': bigRun, 'write-private': privateRun, 'write-faults': faultsRun, 'write-stills': stillsRun, 'write-marks': marksRun };
}
