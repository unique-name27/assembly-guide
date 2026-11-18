// Step lists for what the fifth check of "Write the steps" found on the screens (they use the helpers
// of tools/shots/write-steps.mjs, which hands them over, and the kit of tools/shots/write-fifth.mjs).
//
//   write-sixth    960 x 540, low tier. A procedure is pasted that holds one torque that reads plainly
//                  and four that are asked about, one of each sort:
//                    step 4   "Tighten the nuts a little at a time to 0.9 Nm."  the self check (read, and
//                             asked about with its own sentence alone: "Is that right?");
//                    step 9   "The thread strips at 1.2 Nm." and no other torque: could not be read, and
//                             may not be the torque to tighten to;
//                    step 12  "The thread strips at 1.2 Nm. Tighten the screws to 0.8 Nm.": ONE question,
//                             "check this torque", that quotes the odd sentence;
//                    step 13  "Tighten to 0.6 Nm for now.": could not be read, and is about tightening;
//                  and a paragraph after the last step that names a torque. One promise after the other:
//                  - the two question cards say what they are: "Check this torque" is short lines with
//                    the other sentence set apart and the question last, the self check has no third line
//                    and asks "Is that right?"; "A torque to type" ("A torque, or not?" for a sentence that
//                    may not be the torque to tighten to); "Text outside the steps" with the
//                    place the text stands at;
//                  - a sentence that may not be the torque to tighten to asks what the author must
//                    decide, puts "No torque from this sentence" first (the first Tab stop after the
//                    heading; Enter settles it) and chooses no unit; every torque that could not be read
//                    ends in "No torque from this sentence" and says that the sentence stays in the
//                    step's words (and the saved guide shows that it does);
//                  - what will be written stands straight under the value while it is typed, and under
//                    the button; the note is folded behind "Add a note (such as max)"; "Use this" has
//                    the main look once its answer is whole;
//                  - after each answer the card's title and the newest line that says it back are both
//                    whole in view;
//                  - "From your text" heads the author's words of a pasted text;
//                  then a step spreadsheet with a long torque note, a column that goes with the torque,
//                  a range and a dash: "Your file:", "this cell", the long note in the line under the
//                  button and not on it, one stop at the end of every sentence, "From your file".
//   write-sixth-small
//                  320 x 568 and 812 x 375, a visit each, the same pasted text: the head keeps the count
//                  and its words together; each of the four torque questions is answered by real keys
//                  (kept, "No torque from this sentence", another value typed, a value typed), and after
//                  every answer the card's title and the newest line that says it back are both whole
//                  inside the card; while a value is typed the line that says what the guide will show
//                  is whole inside the card with the field.
//   write-sixth-stills
//                  the stills of this round for the check of the design, at the best quality, each as
//                  an author meets it (reached by real T presses, typed by real keys, nothing scrolled by
//                  the harness): "What we found" for the pasted procedure; "check this torque", the self
//                  check, and the two sorts of "a torque to type" as T lands and with a value typed, at
//                  960 x 540 and at 320 x 568.
//
// Nothing expected is a count typed in by hand: the numbers come from the draft and the page; the
// sentences are typed here from the rules that word them.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fifthKit, NOT_ON_WANTED, STILL_OPEN } from './write-fifth.mjs';

// Helpers of this round, installed in the page beside the fifth round's (window.__fifthKit).
const sixthKit = async () => {
  if (window.__f6) return window.__f6;
  const t = await window.__setup();
  const u = await window.__walkUi();
  const s = await window.__fifthKit();
  const x = { after: [] };
  // Whole inside the card's own view (not only in the window), and on top at its own place.
  x.inCard = (element) => {
    const card = s.card();
    const frame = card.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    const top = frame.top;
    const foot = frame.top + card.clientHeight;
    const seen = Math.max(0, Math.min(box.bottom, foot) - Math.max(box.top, top));
    return { whole: box.height > 0 && box.top >= top - 0.5 && box.bottom <= foot + 0.5 && box.bottom <= innerHeight + 0.5, seen: Math.round(seen), height: Math.round(box.height), from: Math.round(box.top - top), card: Math.round(card.clientHeight) };
  };
  // After an answer: the card's title and the newest line that says the answer back are both whole in view, with the
  // keyboard on something that is in view; only the newest line says "Use Undo to change it."
  x.afterAnswer = (label, want) => {
    const at = label + ' (' + innerWidth + ' x ' + innerHeight + ')';
    const title = document.getElementById('card-title');
    const lines = s.saidLines();
    const newest = lines[lines.length - 1];
    if (!t.need(!!title && !!newest && newest.newest, at + ': the card shows no line that says the answer back: ' + JSON.stringify(lines.map((each) => each.text)))) return null;
    if (want !== undefined) t.need(newest.text === '✓ Done ' + want + ' Use Undo to change it.', at + ': the newest line reads "' + newest.text + '", not "✓ Done ' + want + ' Use Undo to change it."');
    t.need(!newest.text.includes('..'), at + ': the newest line has a doubled stop: "' + newest.text + '"');
    const older = lines.slice(0, -1).filter((each) => /Use Undo/.test(each.text) || /is now|now has/.test(each.text));
    t.need(older.length === 0, at + ': an older line is not worded in the past, or still says "Use Undo": ' + JSON.stringify(older.map((each) => each.text)));
    const a = x.inCard(title);
    const b = x.inCard(newest.line);
    t.need(a.whole, at + ': after the answer the card\'s title is not whole in view (' + a.seen + ' of ' + a.height + ' px, from ' + a.from + ' px in a card of ' + a.card + ' px); the keyboard is on ' + s.on());
    t.need(b.whole && newest.unseen === null, at + ': after the answer the newest line, "' + newest.text + '", is not whole in view (' + b.seen + ' of ' + b.height + ' px, from ' + b.from + ' px in a card of ' + b.card + ' px; ' + newest.unseen + '); the keyboard is on ' + s.on());
    u.keyboard(at + ', after the answer');
    const out = { label: at, on: s.on(), title: a, line: b, text: newest.text };
    x.after.push(out);
    return out;
  };
  // The one-row head: the count and its words stand together on one line.
  x.head = (label) => {
    const title = document.getElementById('write-title');
    const count = title?.querySelector('.w-count');
    if (!t.need(!!title && !!count, label + ': the head has no count')) return null;
    const range = document.createRange();
    range.selectNodeContents(count);
    const rows = [...new Set([...range.getClientRects()].map((box) => Math.round(box.top)))].length;
    const text = s.clean(title.innerText);
    t.need(rows === 1, label + ': the count and its words, "' + s.clean(count.innerText) + '", stand on ' + rows + ' lines');
    t.need(count.getBoundingClientRect().right <= title.getBoundingClientRect().right + 0.5 && count.scrollWidth <= count.clientWidth + 1, label + ': the count runs out of the head');
    return { text, rows, lines: Math.round(title.getBoundingClientRect().height / parseFloat(getComputedStyle(title).lineHeight)) };
  };
  window.__f6 = x;
  return x;
};

export function sixthRuns({ js, jw: jwBase, verdict, fresh, ready, fixtures }) {
  const KIT = `window.__fifthKit = window.__fifthKit || (${fifthKit.toString()}); window.__sixthKit = window.__sixthKit || (${sixthKit.toString()});`;
  const jw = (fn, values) => KIT + ' ' + jwBase(fn, values);
  const read = (name) => readFileSync(join(fixtures, name), 'utf8');
  const size = (width, height) => ({ name: `the window is ${width} x ${height}`, size: [width, height], wait: 600 });

  const OUTSIDE = 'All M3 screws: 0.6 Nm unless a step says otherwise';
  const ODD = 'The thread strips at 1.2 Nm';
  const swaps = [
    ['Tighten to 0.9 N·m. Four nuts on each heatsink, a little at a time, in the order 1 to 4 printed on it.', 'Tighten the nuts a little at a time to 0.9 Nm.'],
    ['Check: All eight nuts are tightened to 0.9 N·m.', 'Check: All eight nuts are tight.'],
    ['9. Fit the air cover over the processors and memory.', '9. Fit the air cover over the processors and memory. ' + ODD + '.'],
    ['(P/N MS-0304-ZN). Tighten to 0.6 N·m. Use a Phillips screwdriver, size 1, with a torque setting.\nCAUTION: Look inside', '(P/N MS-0304-ZN). ' + ODD + '. Tighten the screws to 0.8 Nm. Use a Phillips screwdriver, size 1, with a torque setting.\nCAUTION: Look inside'],
    ['Check: All 16 screws are in and tightened to 0.6 N·m.', 'Check: All 16 screws are in.'],
    ['The end with the gold connector goes in first.', 'The end with the gold connector goes in first. Tighten to 0.6 Nm for now.'],
  ];
  let procedure = read('sources/procedure-clean.txt');
  for (const [from, to] of swaps) {
    if (!procedure.includes(from)) throw new Error('write-sixth: fixtures/.../sources/procedure-clean.txt no longer holds "' + from.slice(0, 60) + '" (its sentences have changed)');
    procedure = procedure.replace(from, to);
  }
  procedure = procedure.replace(/\s*$/, '') + '\n\nAfter the build\n\n' + OUTSIDE + '.\n';
  const all = JSON.parse(read('expected/procedure-clean.decisions.json'));
  const confirms = all.filter((each) => each.type === 'confirm-step').map((each) => each.step);
  if (confirms.length !== 14) throw new Error('write-sixth: the fixture confirms ' + confirms.length + ' steps, not 14');
  // The four torque questions of this text, each by words that only its sentence holds; and the steps they stand in.
  const Q = {
    self: { quoted: 'Your text: "Tighten the nuts a little at a time to 0.9 Nm"', step: 'fit-both-heatsinks' },
    mayNot: { quoted: 'whether it is the one to tighten to: "' + ODD + '"', step: 'fit-air-cover-over' },
    check: { quoted: 'Your text: "Tighten the screws to 0.8 Nm"', step: 'close-lid-and-fit' },
    type: { quoted: '"Tighten to 0.6 Nm for now" could not be read', step: confirms[12] },
  };
  const PLAIN_STEP = 'lower-mainboard-onto-its';
  const ASKED_STEPS = Object.values(Q).map((each) => each.step);
  const decisions = all.filter((each) => each.type !== 'torque' && !(each.type === 'confirm-step' && ASKED_STEPS.includes(each.step)));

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
  const tToWanted = (most = 14) => Array.from({ length: most }, () => ({ when: NOT_ON_WANTED, name: 'T (a real key press): the next thing that needs you', key: ['t'], wait: 450 }));
  const want = (quoted, label) => ({
    name: label + ': the question is among the open items; the keyboard starts on the first card\'s title',
    eval: jw(async () => {
      const t = await window.__setup();
      const k = await window.__writeKit();
      const w = window.__guide.write;
      const question = w.answers().find((each) => each.message.includes(window.__values.quoted));
      if (!t.need(!!question, 'no open question says "' + window.__values.quoted + '": ' + JSON.stringify(w.answers().map((each) => each.code + ' ' + each.message.slice(0, 70))))) return null;
      sessionStorage.setItem('fifth:want', window.__values.quoted);
      await k.goCard(0);
      document.getElementById('card-title').focus();
      await t.sleep(250);
      return { code: question.code, message: question.message, unit: question.unit ?? null, step: question.step ?? null };
    }, { quoted }),
  });
  const land = (q, label, most) => [want(q.quoted, label), ...tToWanted(most)];
  /** Looks at the card as T landed on the question that quotes `q.quoted` (`check`, run in the page); then the real keys of `more.key` or `more.keys`. */
  const landed = (name, q, check, more = {}) => ({
    name,
    eval: jw(check, { q, ...(more.values ?? {}) }),
    ...(more.keys ? { keys: more.keys } : {}),
    ...(more.key ? { key: more.key } : {}),
    wait: more.wait ?? 400,
    ...(more.shot ? { shot: more.shot } : {}),
  });
  const UNIT_LABELS = ['Choose the unit', 'N·m', 'cN·m', 'in-lb (shown as lbf·in)', 'ft-lb (shown as lbf·ft)', 'kgf·cm'];

  // ---- what each card must show as T lands (run in the page) ----
  const selfCard = async () => {
    const t = await window.__setup();
    const u = await window.__walkUi();
    const s = await window.__fifthKit();
    const w = window.__guide.write;
    const item = s.landed(window.__values.q.quoted, 'the self check');
    if (!item) return null;
    await t.sleep(300);
    s.onTop('the self check, as T landed');
    t.need(s.headingOf(item) === 'Check this torque', 'the self check is headed "' + s.headingOf(item) + '"');
    const lines = s.checkLines(item);
    // Two lines and the question: what the text says, what was read, "Is that right?". No third line, and no empty quote.
    const wantLines = { yours: 'Your text: "Tighten the nuts a little at a time to 0.9 Nm"', read: 'Read as: Tighten to 0.9 N·m (8 lbf·in)', also: '', other: null, asks: 'Is that right?' };
    t.need(!!lines && Object.keys(wantLines).every((key) => lines[key] === wantLines[key]) && lines.paragraphs === 3, 'the self check asks ' + JSON.stringify(lines) + ', not ' + JSON.stringify(wantLines));
    t.need(!s.clean(item.sentence.innerText).includes('""'), 'the self check quotes an empty sentence: "' + s.clean(item.sentence.innerText) + '"');
    const question = s.asked(window.__values.q.quoted);
    t.need(question?.check?.self === true && question.check.other === '', 'the question is not the self check: ' + JSON.stringify(question?.check));
    t.need(question?.message === 'Your text: "Tighten the nuts a little at a time to 0.9 Nm". Read as: Tighten to 0.9 N·m (8 lbf·in). Is that right?', 'the question\'s own sentence is "' + question?.message + '"');
    const answers = s.answers(item.prefix);
    t.need(JSON.stringify(answers.map((each) => each.label)) === JSON.stringify(['Keep 0.9 N·m (8 lbf·in)', 'Use this value instead', 'No torque from this sentence']), 'the answers are ' + JSON.stringify(answers.map((each) => each.label)));
    t.need(answers[0] && !answers[0].form && answers[0].primary && answers[0].tells === 'The guide will show: Tighten to 0.9 N·m (8 lbf·in).', 'the first answer is ' + JSON.stringify({ form: answers[0]?.form, primary: answers[0]?.primary, tells: answers[0]?.tells }));
    t.need(s.torquesOf(window.__values.q.step).length === 0, 'the step already holds ' + JSON.stringify(s.torquesOf(window.__values.q.step)));
    u.keyboard('T landed on the self check');
    window.__sixth = { ...(window.__sixth ?? {}), prefix: item.prefix, open: w.questions().length };
    return { lines, answers: answers.map((each) => each.label) };
  };
  const mayNotCard = async () => {
    const t = await window.__setup();
    const u = await window.__walkUi();
    const k = await window.__writeKit();
    const s = await window.__fifthKit();
    const w = window.__guide.write;
    const item = s.landed(window.__values.q.quoted, 'the sentence that may not be the torque to tighten to');
    if (!item) return null;
    await t.sleep(300);
    s.onTop('the sentence that may not be the torque to tighten to, as T landed');
    // (Its first answer writes no torque: the heading does not say there is one to type.)
    t.need(s.headingOf(item) === 'A torque, or not?', 'the question is headed "' + s.headingOf(item) + '"');
    const copy = item.sentence.cloneNode(true);
    for (const place of copy.querySelectorAll('.w-place')) place.remove();
    const sentence = s.clean(copy.textContent);
    const wantSentence = 'This sentence names a torque, and the tool cannot tell whether it is the one to tighten to: "' + window.__values.odd + '". Should the guide show a torque from it?';
    t.need(sentence === wantSentence, 'the card asks "' + sentence + '", not "' + wantSentence + '"');
    const question = s.asked(window.__values.q.quoted);
    t.need(question?.code === 'STEP_TORQUE' && question.mayNotBeTorque === true && (question.unit ?? null) === null, 'the question is ' + JSON.stringify({ code: question?.code, mayNot: question?.mayNotBeTorque, unit: question?.unit }));
    // The safe answer first: a button of its own with the main look, the first Tab stop after the heading.
    const answers = s.answers(item.prefix);
    t.need(JSON.stringify(answers.map((each) => each.label)) === JSON.stringify(['No torque from this sentence', 'Use this']), 'the answers are ' + JSON.stringify(answers.map((each) => each.label)));
    t.need(answers[0] && !answers[0].form && !answers[0].off && answers[0].primary && answers[0].tells === 'The guide will show no torque from it.', 'the first answer is ' + JSON.stringify({ form: answers[0]?.form, off: answers[0]?.off, primary: answers[0]?.primary, tells: answers[0]?.tells }));
    const tabs = k.tabs(item.heading, answers[0].button);
    t.need(tabs.length === 1 && tabs[0] === 'Tab', 'from the heading, "No torque from this sentence" is ' + JSON.stringify(tabs) + ' away, not one Tab');
    // No unit is chosen from this sentence, and the page does not say it chose one.
    const form = s.form(item.prefix);
    if (!t.need(!!form.field && !!form.list && !!form.button, 'the second answer has no field, list of units and button')) return null;
    t.need(form.unit === '' && form.chosen === 'Choose the unit' && form.hint === '', 'the list of units is on "' + form.chosen + '" with the line "' + form.hint + '": no unit may be chosen from this sentence');
    t.need(JSON.stringify(form.labels) === JSON.stringify(window.__values.labels), 'the list of units reads ' + JSON.stringify(form.labels));
    t.need(form.note === null && form.addLabel === 'Add a note (such as max)', 'the note is ' + (form.note ? 'shown before it is asked for' : 'folded') + '; its button reads "' + form.addLabel + '"');
    const stays = s.clean(item.ask.querySelector('.w-stays')?.innerText);
    t.need(stays === 'The sentence stays in the step\'s words. Use Edit the words to change it.', 'the card says of the sentence itself: "' + stays + '"');
    t.need(s.torquesOf(window.__values.q.step).length === 0, 'the step already holds ' + JSON.stringify(s.torquesOf(window.__values.q.step)));
    u.keyboard('T landed on the sentence that may not be the torque');
    window.__sixth = { ...(window.__sixth ?? {}), prefix: item.prefix, open: w.questions().length };
    return { sentence, answers: answers.map((each) => each.label), unit: form.chosen };
  };
  const checkCard = async () => {
    const t = await window.__setup();
    const u = await window.__walkUi();
    const s = await window.__fifthKit();
    const w = window.__guide.write;
    const item = s.landed(window.__values.q.quoted, '"check this torque" beside an odd sentence');
    if (!item) return null;
    await t.sleep(300);
    s.onTop('"check this torque" beside an odd sentence, as T landed');
    t.need(s.headingOf(item) === 'Check this torque', 'the question is headed "' + s.headingOf(item) + '"');
    const lines = s.checkLines(item);
    const wantLines = { yours: 'Your text: "Tighten the screws to 0.8 Nm"', read: 'Read as: Tighten to 0.8 N·m (7.1 lbf·in)', also: 'The step also says:', other: window.__values.odd, asks: 'Does that change the torque?' };
    t.need(!!lines && Object.keys(wantLines).every((key) => lines[key] === wantLines[key]), 'the card asks ' + JSON.stringify(lines) + ', not ' + JSON.stringify(wantLines));
    t.need(!!lines && lines.paragraphs === 5 && lines.otherWeight <= 400 && lines.otherBar >= 3 && lines.asksWeight >= 600, 'the question is not drawn as short lines with the other sentence set apart: ' + JSON.stringify(lines));
    // One odd sentence, one question: the step asks nothing else about a torque.
    const ofStep = s.torqueQuestions().filter((each) => each.step === window.__values.q.step);
    t.need(ofStep.length === 1 && ofStep[0].code === 'STEP_TORQUE_CHECK', 'the step asks ' + JSON.stringify(ofStep.map((each) => [each.code, each.message.slice(0, 60)])) + ' about torque, not one question');
    const answers = s.answers(item.prefix);
    t.need(JSON.stringify(answers.map((each) => each.label)) === JSON.stringify(['Keep 0.8 N·m (7.1 lbf·in)', 'Use this value instead', 'No torque from this sentence']), 'the answers are ' + JSON.stringify(answers.map((each) => each.label)));
    const form = s.form(item.prefix);
    // Both quoted sentences name N·m and no other unit: "another value" starts on it, and says where it has that from.
    t.need(form.unit === 'Nm' && form.hint === 'Chosen because it is the only unit your text names.', 'the list of units is on "' + form.chosen + '" with the line "' + form.hint + '"');
    u.keyboard('T landed on "check this torque" beside an odd sentence');
    window.__sixth = { ...(window.__sixth ?? {}), prefix: item.prefix, open: w.questions().length };
    return { lines, answers: answers.map((each) => each.label) };
  };
  const typeCard = async () => {
    const t = await window.__setup();
    const u = await window.__walkUi();
    const s = await window.__fifthKit();
    const w = window.__guide.write;
    const item = s.landed(window.__values.q.quoted, 'a torque to type');
    if (!item) return null;
    await t.sleep(300);
    s.onTop('a torque to type, as T landed');
    t.need(s.headingOf(item) === 'A torque to type', 'the question is headed "' + s.headingOf(item) + '"');
    const question = s.asked(window.__values.q.quoted);
    t.need(question?.code === 'STEP_TORQUE' && question.mayNotBeTorque !== true, 'the question is ' + JSON.stringify({ code: question?.code, mayNot: question?.mayNotBeTorque }));
    // The typed value first (the sentence is about tightening); the last answer is called by what it does.
    const answers = s.answers(item.prefix);
    t.need(JSON.stringify(answers.map((each) => each.label)) === JSON.stringify(['Use this', 'No torque from this sentence']), 'the answers are ' + JSON.stringify(answers.map((each) => each.label)));
    t.need(answers[0]?.form === true && !answers[0].primary && answers[1]?.tells === 'The guide will show no torque from it.' && !answers[1].primary, 'the answers are drawn as ' + JSON.stringify(answers.map((each) => ({ form: each.form, primary: each.primary, tells: each.tells }))));
    const form = s.form(item.prefix);
    t.need(form.unit === 'Nm' && form.hint === 'Chosen because it is the only unit your text names.', 'the list of units is on "' + form.chosen + '" with the line "' + form.hint + '"');
    t.need(form.note === null && !!form.add, 'the note is not folded behind its button');
    t.need(form.fieldHint === 'Type the value first.', 'under the empty value the page says "' + form.fieldHint + '"');
    const stays = s.clean(item.ask.querySelector('.w-stays')?.innerText);
    t.need(stays === 'The sentence stays in the step\'s words. Use Edit the words to change it.', 'the card says of the sentence itself: "' + stays + '"');
    u.keyboard('T landed on a torque to type');
    window.__sixth = { ...(window.__sixth ?? {}), prefix: item.prefix, open: w.questions().length };
    return { answers: answers.map((each) => each.label), unit: form.chosen };
  };
  // ---- the keys that answer (worked out in the page) ----
  /** Tab from where the keyboard is to the field of the typed answer, then the digits. */
  const typeValue = (digits) =>
    jw(async () => {
      const k = await window.__writeKit();
      const s = await window.__fifthKit();
      return [...k.to(s.form(window.__sixth.prefix).field.id), ...window.__values.digits];
    }, { digits });
  const toTypedButton = async () => {
    const k = await window.__writeKit();
    const s = await window.__fifthKit();
    return [...k.to(s.form(window.__sixth.prefix).button.id), 'Enter'];
  };
  /** With a value typed: the line that says what the guide will show (or why not yet) stands under the value, whole inside the card with the field that has the keyboard. */
  const typedState = async () => {
    const t = await window.__setup();
    const s = await window.__fifthKit();
    const x = await window.__sixthKit();
    const v = window.__values;
    const at = v.label + ' (' + innerWidth + ' x ' + innerHeight + ')';
    const form = s.form(window.__sixth.prefix);
    t.need(document.activeElement === form.field && form.value === v.value, at + ': the keyboard is on ' + s.on() + ' and the field holds "' + form.value + '"');
    t.need(form.fieldHint === v.hint, at + ': under the value the page says "' + form.fieldHint + '", not "' + v.hint + '"');
    const hint = document.getElementById(form.field.id + '-hint');
    const seen = hint ? x.inCard(hint) : null;
    const field = x.inCard(form.field);
    t.need(!!seen && seen.whole && field.whole, at + ': while the value is typed the line under it is not whole inside the card with the field: ' + JSON.stringify({ line: seen, field }));
    if (v.whole) {
      t.need(!form.off && form.tells === v.hint && form.primary, at + ': "' + form.label + '" is ' + (form.off ? 'unavailable: "' + form.why + '"' : 'available') + ', says "' + form.tells + '", main look ' + form.primary);
    } else {
      t.need(form.off && form.why === v.hint && !form.primary, at + ': "' + form.label + '" is ' + (form.off ? 'unavailable: "' + form.why + '"' : 'available') + ', main look ' + form.primary);
      t.need(form.unit === '', at + ': a unit was chosen for the author: "' + form.chosen + '"');
    }
    // Exactly one answer has the main look, or none.
    const main = s.answers(window.__sixth.prefix).filter((each) => each.primary).map((each) => each.label);
    t.need(main.length === 1 && main[0] === v.main, at + ': the main look is on ' + JSON.stringify(main) + ', not on "' + v.main + '"');
    return { hint: form.fieldHint, line: seen, main };
  };
  const afterAnswer = async () => {
    const t = await window.__setup();
    const s = await window.__fifthKit();
    const x = await window.__sixthKit();
    const w = window.__guide.write;
    const v = window.__values;
    const held = s.torquesOf(v.q.step).map((each) => [each.value, each.unit, each.note]);
    t.need(JSON.stringify(held) === JSON.stringify(v.held), v.label + ': the step holds ' + JSON.stringify(held) + ', not ' + JSON.stringify(v.held));
    const number = s.stepNumber(v.q.step);
    const wantSaid = v.said.replace('N', String(number));
    const said = w.said().at(-1) ?? '';
    t.need(said === wantSaid, v.label + ': after the press the page said "' + said + '", not "' + wantSaid + '"');
    t.need(s.asked(v.q.quoted) === null && w.questions().length === window.__sixth.open - 1, v.label + ': the press settled ' + (window.__sixth.open - w.questions().length) + ' items; the question is ' + (s.asked(v.q.quoted) ? 'still open' : 'gone'));
    const seen = x.afterAnswer(v.label, wantSaid);
    return { held, said, ...(seen ?? {}) };
  };
  const SAID = {
    self: { held: [[0.9, 'Nm', null]], said: 'Step N: the torque is now 0.9 N·m (8 lbf·in).' },
    none: { held: [], said: 'Step N now has no torque.' },
    other: { held: [[0.7, 'Nm', null]], said: 'Step N: the torque is now 0.7 N·m (6.2 lbf·in).' },
    typed: { held: [[0.5, 'Nm', null]], said: 'Step N: the torque is now 0.5 N·m (4.4 lbf·in).' },
  };

  // =============================================================================================
  // write-sixth
  // =============================================================================================
  const main = [
    ...fresh('?q=low#/g/GUIDE/write', 'a procedure with one plain torque and one of each sort of torque question: a fresh visit, straight into "Write the steps"'),
    ready,
    paste,
    {
      name: '"What we found": two torques that could not be read and two that were read and need a look are counted, and the one that read plainly; none of them is listed again as a question under "Left out, and why"; the text outside every step is a line of its own with its place',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const s = await window.__fifthKit();
        const block = document.getElementById('found-torque');
        if (!t.need(!!block, '"What we found" has no block about torque')) return null;
        const count = s.clean(document.getElementById('found-torque-count')?.innerText);
        const want = '2 torques could not be read. 2 torques were read and need a look. None of them is in the guide until you have answered: you are asked about each one after "Continue".';
        t.need(count === want, 'the block reads "' + count + '", not "' + want + '"');
        const read = s.clean(document.getElementById('found-torque-read')?.innerText);
        t.need(read === '1 torque was read with nothing to ask.', 'of the torques that read plainly the block says "' + read + '"');
        // Something is asked: the block keeps the edge of what is to be looked at.
        t.need(block.dataset.plain === 'false' && block.classList.contains('w-tocheck'), 'a block that counts torque questions is drawn as a plain fact');
        const notes = [...document.querySelectorAll('#found-notes li')].map((li) => s.clean(li.innerText));
        const again = notes.filter((text) => /could not be read as a torque|names a torque|Read as:|Does that change the torque|Is that right|Should the guide show a torque/.test(text));
        t.need(again.length === 0, 'the torques the block has counted are listed again at the end of the screen: ' + JSON.stringify(again));
        const outside = [...block.querySelectorAll('#found-torque-lines li[data-code="TEXT_NAMES_TORQUE"]')].map((li) => s.clean(li.innerText));
        const place = /\((paragraph \d+)\)$/.exec(outside[0] ?? '')?.[1] ?? '';
        t.need(outside.length === 1 && place !== '' && outside[0].startsWith('This text names a torque and is not part of any step: "' + window.__values.outside + '".'), 'the text outside the steps is listed as ' + JSON.stringify(outside));
        t.need(u.unseen(document.getElementById('found-torque-count')) === null && document.activeElement?.id === 'found-continue', 'on arrival the count is ' + u.unseen(document.getElementById('found-torque-count')) + ' and the keyboard on ' + s.on());
        u.keyboard('"What we found", a pasted procedure');
        window.__sixth = { place };
        return { count, read, place, notes: notes.length };
      }, { outside: OUTSIDE }),
      wait: 200,
      shot: 'sixth-01-found',
    },
    toReview(true),
    {
      name: 'the review: four torque questions are open, one of each sort (two "could not be read", of which one may not be the torque to tighten to; two "check this torque", of which one is the self check); the plain torque is in its step; nothing asked is',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__fifthKit();
        const w = window.__guide.write;
        const asked = s.torqueQuestions();
        const sorts = asked.map((each) => each.code + (each.mayNotBeTorque ? ':may-not' : '') + (each.check?.self ? ':self' : '')).sort();
        t.need(JSON.stringify(sorts) === JSON.stringify(['STEP_TORQUE', 'STEP_TORQUE:may-not', 'STEP_TORQUE_CHECK', 'STEP_TORQUE_CHECK:self']), 'the torque questions are ' + JSON.stringify(sorts) + ': ' + JSON.stringify(asked.map((each) => each.message)));
        for (const [name, each] of Object.entries(window.__values.questions)) {
          const question = s.asked(each.quoted);
          t.need(!!question && question.step === each.step, 'the question "' + name + '" (' + each.quoted + ') is ' + (question ? 'in step ' + question.step : 'not asked'));
          t.need(s.torquesOf(each.step).length === 0, 'step ' + each.step + ' holds ' + JSON.stringify(s.torquesOf(each.step)) + ' before its question is answered');
        }
        t.need(s.torquesOf(window.__values.plain).length === 1, 'the plain torque of step 1 is ' + JSON.stringify(s.torquesOf(window.__values.plain)));
        return { sorts, open: w.questions().length };
      }, { questions: Q, plain: PLAIN_STEP }),
    },

    // ---- the self check, kept by Tab, Enter ----
    ...land(Q.self, 'step 4, the self check'),
    landed('T landed on the self check of step 4: "Check this torque" with what the text says, what was read, and "Is that right?"; the first answer keeps the reading. Tab, Enter (real keys)', Q.self, selfCard, { key: ['Tab', 'Enter'], shot: 'sixth-02-self-check' }),
    { name: 'the reading is kept: step 4 holds 0.9 N·m; the card\'s title and the line that says it back are both whole in view', eval: jw(afterAnswer, { q: Q.self, label: 'the self check, kept', ...SAID.self }), wait: 200 },

    // ---- a sentence that may not be the torque to tighten to ----
    ...land(Q.mayNot, 'step 9, a sentence that may not be the torque to tighten to'),
    landed('T landed on "' + ODD + '" of step 9: "A torque, or not?"; the card asks whether the guide should show a torque from it; the first answer is "No torque from this sentence", one Tab from the heading; no unit is chosen. Tab to the field, 1.2 typed (real keys)', Q.mayNot, mayNotCard, { values: { odd: ODD, labels: UNIT_LABELS, digits: ['1', '.', '2'] }, keys: typeValue(['1', '.', '2']), shot: 'sixth-03-may-not-be-the-torque' }),
    {
      name: '1.2 is typed and no unit is chosen: under the value the page says "Choose the unit first."; "Use this" has nothing to do and the main look stays on "No torque from this sentence". Shift+Tab to that button, Enter (real keys)',
      eval: jw(typedState, { label: 'the sentence that may not be the torque, 1.2 typed', value: '1.2', hint: 'Choose the unit first.', whole: false, main: 'No torque from this sentence' }),
      keys: jw(async () => {
        const k = await window.__writeKit();
        return [...k.to(window.__sixth.prefix + '-answer-1'), 'Enter'];
      }),
      wait: 450,
      shot: 'sixth-04-may-not-typed-no-unit',
    },
    { name: '"No torque from this sentence" settled it: step 9 holds no torque, and the 1.2 that was typed was not written; the title and the line that says so are both whole in view', eval: jw(afterAnswer, { q: Q.mayNot, label: 'no torque from this sentence', ...SAID.none }), wait: 200 },

    // ---- one odd sentence, one question: another value typed ----
    ...land(Q.check, 'step 12, "check this torque" beside an odd sentence'),
    landed('T landed on the one torque question of step 12: short lines, the odd sentence set apart with a bar, the question in bold; "another value" starts on N·m, the one unit both sentences name. Tab to the field, 0.7 typed (real keys)', Q.check, checkCard, { values: { odd: ODD, digits: ['0', '.', '7'] }, keys: typeValue(['0', '.', '7']), shot: 'sixth-05-check-this-torque' }),
    {
      name: '0.7 is typed: what the guide will show stands straight under the value, in view with it, and under the button; "Use this value instead" now has the main look and "Keep ..." no longer has. Tab to the button, Enter (real keys)',
      eval: jw(typedState, { label: 'another value, 0.7 typed', value: '0.7', hint: 'The guide will show: Tighten to 0.7 N·m (6.2 lbf·in).', whole: true, main: 'Use this value instead' }),
      keys: jw(toTypedButton),
      wait: 450,
      shot: 'sixth-06-another-value-typed',
    },
    { name: 'the typed value is written: step 12 holds 0.7 N·m and nothing from the odd sentence; the title and the line that says it back are both whole in view', eval: jw(afterAnswer, { q: Q.check, label: 'another value', ...SAID.other }), wait: 200 },

    // ---- a torque to type ----
    ...land(Q.type, 'step 13, a torque to type'),
    landed('T landed on "Tighten to 0.6 Nm for now" of step 13: "A torque to type", the typed value first with N·m chosen from the sentence, then "No torque from this sentence"; a line says that the sentence stays. Tab to the field, 0.5 typed (real keys)', Q.type, typeCard, { values: { digits: ['0', '.', '5'] }, keys: typeValue(['0', '.', '5']), shot: 'sixth-07-a-torque-to-type' }),
    {
      name: '0.5 is typed: what the guide will show stands under the value and under the button, and "Use this" has the main look. Tab to the button, Enter (real keys)',
      eval: jw(typedState, { label: 'a torque to type, 0.5 typed', value: '0.5', hint: 'The guide will show: Tighten to 0.5 N·m (4.4 lbf·in).', whole: true, main: 'Use this' }),
      keys: jw(toTypedButton),
      wait: 450,
      shot: 'sixth-08-a-torque-typed',
    },
    { name: 'the typed value is written: step 13 holds 0.5 N·m; the title and the line that says it back are both whole in view', eval: jw(afterAnswer, { q: Q.type, label: 'a value typed', ...SAID.typed }), wait: 200 },
    {
      name: 'the author\'s own words on the card are headed "From your text". D (a real key) opens "To do"',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__fifthKit();
        // (The words as they are written in the page: the stylesheet draws these headings in capitals.)
        const heads = [...document.querySelectorAll('#write-card h3.w-part')].map((h) => s.clean(h.textContent));
        t.need(heads.includes('From your text') && !heads.includes('From your file'), 'the author\'s words of a pasted text are headed ' + JSON.stringify(heads));
        const row = s.clean(document.querySelector('#write-card .w-rowblock .w-from')?.innerText);
        t.need(row === '' || row.startsWith('From your text: '), 'a row of the card says where it stood as "' + row.slice(0, 60) + '"');
        document.getElementById('card-title').focus();
        await t.sleep(150);
        return { heads };
      }),
      key: ['d'],
      wait: 400,
    },
    {
      name: '"To do" lists the text outside the steps. Arrow keys to it, Enter (real keys)',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__fifthKit();
        const dialog = document.querySelector('dialog[open]');
        if (!t.need(dialog?.id === 'write-todo-dialog', 'D did not open "To do": ' + (dialog?.id ?? 'no dialog'))) return null;
        const rows = [...dialog.querySelectorAll('#write-todo-list button.pick-row')].map((row) => s.clean(row.querySelector('.pick-title')?.innerText));
        const at = rows.findIndex((row) => row.startsWith('This text names a torque and is not part of any step: "' + window.__values.outside + '".'));
        t.need(at >= 0, '"To do" does not list the text outside the steps: ' + JSON.stringify(rows.filter((row) => /torque/i.test(row))));
        window.__sixth.outsideAt = at;
        return { rows: rows.length, at };
      }, { outside: OUTSIDE }),
      keys: jw(async () => {
        const stop = document.querySelector('dialog[open] #write-todo-list [tabindex="0"]');
        const from = Number(stop?.dataset.row ?? 0);
        const to = window.__sixth.outsideAt;
        return [...Array(Math.abs(to - from)).fill(to > from ? 'ArrowDown' : 'ArrowUp'), 'Enter'];
      }),
      wait: 500,
    },
    {
      name: 'the last card: the question about the text outside the steps is headed "Text outside the steps" (not "About this step"), and its sentence ends with the place "What we found" gave for it',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const s = await window.__fifthKit();
        const w = window.__guide.write;
        t.need(w.state().card === w.state().cards - 1, 'the card is ' + w.state().card + ', not the last');
        const item = s.landed('is not part of any step: "' + window.__values.outside + '"', 'Enter on the line of "To do"');
        if (!item) return null;
        s.onTop('the question about the text outside the steps');
        t.need(s.headingOf(item) === 'Text outside the steps', 'the question is headed "' + s.headingOf(item) + '"');
        const sentence = s.clean(item.sentence.innerText);
        t.need(window.__sixth.place !== '' && sentence.endsWith('(' + window.__sixth.place + ')'), 'the card does not say where the text stands ("' + window.__sixth.place + '"): "' + sentence + '"');
        const heads = [...document.querySelectorAll('#write-card .w-own h3')].map((h) => s.clean(h.innerText));
        t.need(!heads.some((text) => /About this step/.test(text)), 'a question of the last card is headed "About this step": ' + JSON.stringify(heads));
        u.keyboard('the text outside the steps');
        return { sentence, heads };
      }, { outside: OUTSIDE }),
      wait: 200,
      shot: 'sixth-09-text-outside-the-steps',
    },

    // ---- what is left, each by T, Tab, Enter; then the guide is saved ----
    ...Array.from({ length: 8 }, () => ({ when: STILL_OPEN, name: 'T, Tab, Enter (real keys): the next thing that needs you, and its one answer', key: ['t', 'Tab', 'Enter'], wait: 380 })),
    {
      name: 'nothing is open. Tab to "Finish", Enter (real keys)',
      eval: jw(async () => {
        const t = await window.__setup();
        const w = window.__guide.write;
        t.need(w.questions().length === 0 && w.state().ready, 'after every answer the guide is not ready: ' + w.questions().map((each) => each.code + ' ' + each.message.slice(0, 50)).join(' | '));
        return { ready: w.state().ready };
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
        t.need(document.querySelector('dialog[open]')?.id === 'write-finish-dialog' && document.activeElement?.id === 'finish-save-guide', '"Finish" is not open with the keyboard on its first button: ' + s.on());
        window.__sixth.saved = w.saved().length;
        return { on: s.on() };
      }),
      key: ['Enter'],
      wait: 500,
    },
    {
      name: 'the saved guide: step 1 its plain 0.6 Nm, step 4 the 0.9 Nm that was kept, step 12 the 0.7 Nm that was typed, step 13 the 0.5 Nm that was typed, step 9 none; no torque of 1.2 anywhere; and the sentences that were asked about do stay in the steps\' words, as the card said',
      eval: jw(async () => {
        const t = await window.__setup();
        const w = window.__guide.write;
        const saved = w.saved().slice(window.__sixth.saved);
        if (!t.need(saved.length === 1 && /\.guide\./.test(saved[0].name), 'Enter on "Save the finished guide" saved ' + JSON.stringify(saved.map((each) => each.name)))) return null;
        const guide = JSON.parse(saved[0].text);
        const torques = Object.fromEntries(guide.steps.filter((step) => (step.torque ?? []).length > 0).map((step) => [step.id, step.torque.map((torque) => [torque.value, torque.unit, torque.note ?? null])]));
        const q = window.__values.q;
        const want = { [window.__values.plain]: [[0.6, 'Nm', null]], [q.self.step]: [[0.9, 'Nm', null]], [q.check.step]: [[0.7, 'Nm', null]], [q.type.step]: [[0.5, 'Nm', null]] };
        const same = (a, b) => JSON.stringify(Object.keys(a).sort().map((key) => [key, a[key]])) === JSON.stringify(Object.keys(b).sort().map((key) => [key, b[key]]));
        t.need(same(torques, want), 'the saved guide holds the torques ' + JSON.stringify(torques) + ', not ' + JSON.stringify(want));
        t.need(!guide.steps.some((step) => (step.torque ?? []).some((torque) => torque.value === 1.2)), 'the saved guide holds a torque of 1.2');
        // "The sentence stays in the step's words": true of the guide that is saved.
        const words = (id) => JSON.stringify(guide.steps.find((step) => step.id === id) ?? {});
        t.need(words(q.mayNot.step).includes(window.__values.odd), 'the sentence "' + window.__values.odd + '" is not in the words of step 9 of the saved guide, although the card said it stays');
        t.need(words(q.type.step).includes('Tighten to 0.6 Nm for now'), 'the sentence "Tighten to 0.6 Nm for now" is not in the words of step 13 of the saved guide, although the card said it stays');
        document.querySelector('dialog[open]')?.close();
        await t.sleep(150);
        return { name: saved[0].name, torques };
      }, { q: Q, plain: PLAIN_STEP, odd: ODD }),
    },
  ];

  // ---- a step spreadsheet: a long torque note, a column that goes with the torque, a range, a dash ----
  const NOTE = 'Four nuts on each heatsink, in the order printed on it.';
  const SHEET = ['Step,Instruction,Part name,Quantity,Torque,Torque note,Angle', '1,Fit the heatsinks,Heatsink,2,8 in-lb,"' + NOTE + '",90°', '2,Fit the lid,Lid,1,-,,', '3,Fit the fan wall,Fan wall,1,5-7 in-lb,,', '4,Fit the air cover,Air cover,1,0.6 Nm,,', ''].join('\n');
  const SHEET_Q = { check: { quoted: 'Your file: "8 in-lb"' }, range: { quoted: '5-7 in-lb' } };
  const sheet = [
    ...fresh('?q=low#/g/GUIDE/write', 'a step spreadsheet with a long torque note beside an Angle column, a range and a dash: a fresh visit'),
    ready,
    {
      name: 'the spreadsheet is opened. "What we found": one torque that could not be read and one that needs a look are counted, and neither is listed again at the end; the row with a dash is a plain line',
      eval: jw(async () => {
        const t = await window.__setup();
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
        const count = s.clean(document.getElementById('found-torque-count')?.innerText);
        t.need(count.startsWith('1 torque could not be read. 1 torque was read and needs a look.'), 'the block reads "' + count + '"');
        t.need(s.clean(document.getElementById('found-torque-read')?.innerText) === '1 torque was read with nothing to ask.', 'of the torque that read plainly the block says "' + s.clean(document.getElementById('found-torque-read')?.innerText) + '"');
        const dash = [...document.querySelectorAll('#found-torque-lines li[data-code="NO_TORQUE_ROWS"]')].map((li) => s.clean(li.innerText));
        t.need(dash.length === 1 && dash[0] === '1 row gives no torque (a dash or n/a).', 'the row with a dash is listed as ' + JSON.stringify(dash));
        const again = [...document.querySelectorAll('#found-notes li')].map((li) => s.clean(li.innerText)).filter((text) => /in-lb|torque/i.test(text));
        t.need(again.length === 0, 'the torques the block has counted are listed again at the end: ' + JSON.stringify(again));
        return { count, dash };
      }, { text: SHEET }),
      wait: 200,
      shot: 'sixth-10-found-sheet',
    },
    toReview(false),
    ...land(SHEET_Q.check, 'the sheet, "check this torque" of row 1', 30),
    {
      name: 'T landed on "check this torque" of the sheet\'s step 1: "Your file:", the reading with its long note, the Angle cell set apart; the button stays value and unit, the long note is in the line under it, and no sentence ends in two stops. Tab, Enter (real keys)',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__fifthKit();
        const w = window.__guide.write;
        const item = s.landed(window.__values.q.quoted, 'the sheet, "check this torque"');
        if (!item) return null;
        await t.sleep(300);
        const note = window.__values.note.replace(/\.$/, '');
        const lines = s.checkLines(item);
        const wantLines = { yours: 'Your file: "8 in-lb"', read: 'Read as: Tighten to 8 lbf·in (0.9 N·m) ' + note, also: 'The step also says:', other: 'Angle: 90°', asks: 'Does that change the torque?' };
        t.need(!!lines && Object.keys(wantLines).every((key) => lines[key] === wantLines[key]), 'the card asks ' + JSON.stringify(lines) + ', not ' + JSON.stringify(wantLines));
        const answers = s.answers(item.prefix);
        t.need(answers[0]?.label === 'Keep 8 lbf·in (0.9 N·m)', 'the button that keeps the reading reads "' + answers[0]?.label + '": a long note belongs in the line under it');
        t.need(answers[0]?.tells === 'The guide will show: Tighten to 8 lbf·in (0.9 N·m) ' + note + '.', 'under it the page says "' + answers[0]?.tells + '"');
        t.need(!s.clean(item.ask.innerText).includes('..'), 'a sentence of the card ends in two stops: "' + s.clean(item.ask.innerText) + '"');
        const question = s.asked(window.__values.q.quoted);
        t.need(!!question && !question.message.includes('..') && question.check?.reading?.note === window.__values.note, 'the question is "' + question?.message + '" with the note ' + JSON.stringify(question?.check?.reading?.note));
        const form = s.form(item.prefix);
        // (The cell and the Angle cell together name in-lb only: the list says so in the words of a spreadsheet.)
        if (form.unit !== '') t.need(form.hint === 'Chosen because it is the only unit this cell names.', 'under the list of units the page says "' + form.hint + '"');
        t.need(item.ask.querySelector('.w-stays') === null, 'a spreadsheet\'s card says that a sentence stays in the step\'s words');
        const heads = [...document.querySelectorAll('#write-card h3.w-part')].map((h) => s.clean(h.textContent));
        t.need(heads.includes('From your file'), 'the row of the file is headed ' + JSON.stringify(heads));
        window.__sixth = { ...(window.__sixth ?? {}), prefix: item.prefix, open: w.questions().length, step: question?.step };
        return { lines, label: answers[0]?.label, tells: answers[0]?.tells, unit: form.chosen, hint: form.hint };
      }, { q: SHEET_Q.check, note: NOTE }),
      key: ['Tab', 'Enter'],
      wait: 450,
      shot: 'sixth-11-sheet-long-note',
    },
    {
      name: 'the reading is kept with its note as it was read; the line that says it back ends in one stop, and is whole in view with the card\'s title',
      eval: jw(async () => {
        const t = await window.__setup();
        const s = await window.__fifthKit();
        const x = await window.__sixthKit();
        const w = window.__guide.write;
        const held = s.torquesOf(window.__sixth.step).map((each) => [each.value, each.unit, each.note]);
        t.need(JSON.stringify(held) === JSON.stringify([[8, 'in-lb', window.__values.note]]), 'the step holds ' + JSON.stringify(held));
        const want = 'Step ' + s.stepNumber(window.__sixth.step) + ': the torque is now 8 lbf·in (0.9 N·m) ' + window.__values.note;
        t.need((w.said().at(-1) ?? '') === want, 'the page said "' + w.said().at(-1) + '", not "' + want + '"');
        const seen = x.afterAnswer('the sheet, a reading with a long note kept', want);
        return { held, ...(seen ?? {}) };
      }, { note: NOTE }),
      wait: 200,
    },
    ...land(SHEET_Q.range, 'the sheet, a range in a torque cell', 30),
    {
      name: 'T landed on the range of the sheet\'s step 3: "A torque to type"; the unit is the one the cell names, and the page says "this cell"; the last answer is "No torque from this cell"',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const s = await window.__fifthKit();
        const item = s.landed(window.__values.q.quoted, 'the sheet, a range');
        if (!item) return null;
        await t.sleep(300);
        t.need(s.headingOf(item) === 'A torque to type', 'the question is headed "' + s.headingOf(item) + '"');
        const answers = s.answers(item.prefix);
        t.need(JSON.stringify(answers.map((each) => each.label)) === JSON.stringify(['Use this', 'No torque from this cell']), 'the answers are ' + JSON.stringify(answers.map((each) => each.label)));
        const form = s.form(item.prefix);
        t.need(form.unit === 'in-lb' && form.hint === 'Chosen because it is the only unit this cell names.', 'the list of units is on "' + form.chosen + '" with the line "' + form.hint + '"');
        t.need(item.ask.querySelector('.w-stays') === null, 'a spreadsheet\'s card says that a sentence stays in the step\'s words');
        u.keyboard('the sheet, a range');
        return { answers: answers.map((each) => each.label), hint: form.hint };
      }, { q: SHEET_Q.range }),
      wait: 200,
      shot: 'sixth-12-sheet-this-cell',
    },
  ];

  // =============================================================================================
  // write-sixth-small: after every answer the title and the newest line are in view; the head.
  // =============================================================================================
  const smallVisit = (width, height) => {
    const at = width + ' x ' + height;
    return [
      ...fresh('?q=low#/g/GUIDE/write', at + ': a fresh visit, straight into "Write the steps"'),
      ready,
      paste,
      toReview(true),
      size(width, height),
      ...land(Q.self, at + ', the self check'),
      {
        name: at + ': T landed on the self check: the question and its first answer are in view; the head keeps the count and its words together. Tab, Enter (real keys)',
        eval: jw(async () => {
          const t = await window.__setup();
          const s = await window.__fifthKit();
          const x = await window.__sixthKit();
          const w = window.__guide.write;
          const label = window.__values.at + ', the self check';
          const item = s.landed(window.__values.q.quoted, label);
          if (!item) return null;
          await t.sleep(300);
          const top = s.onTop(label + ', as T landed');
          const first = document.getElementById(item.prefix + '-answer-1');
          t.need(!!first && x.inCard(first).seen >= 14, label + ': the first answer is not in view as T lands: ' + JSON.stringify(first ? x.inCard(first) : null));
          const head = x.head(label);
          const open = w.questions().length;
          t.need(!!head && new RegExp('^Step \\d+ of \\d+ · ' + open + ' open in all$').test(head.text), label + ': the head reads "' + head?.text + '" with ' + open + ' open');
          window.__sixth = { ...(window.__sixth ?? {}), prefix: item.prefix, open };
          return { ...top, head };
        }, { q: Q.self, at }),
        key: ['Tab', 'Enter'],
        wait: 450,
        shot: 'sixth-small-' + width + 'x' + height + '-self-check',
      },
      { name: at + ': the reading is kept: the card\'s title and the newest line are both whole inside the card', eval: jw(afterAnswer, { q: Q.self, label: at + ', the self check, kept', ...SAID.self }), wait: 200, shot: 'sixth-small-' + width + 'x' + height + '-after-keep' },

      ...land(Q.mayNot, at + ', a sentence that may not be the torque'),
      {
        name: at + ': T landed on the sentence that may not be the torque to tighten to: the question and "No torque from this sentence" are in view. Tab, Enter (real keys): one press settles it',
        eval: jw(async () => {
          const t = await window.__setup();
          const s = await window.__fifthKit();
          const x = await window.__sixthKit();
          const w = window.__guide.write;
          const label = window.__values.at + ', the sentence that may not be the torque';
          const item = s.landed(window.__values.q.quoted, label);
          if (!item) return null;
          await t.sleep(300);
          const top = s.onTop(label + ', as T landed');
          const first = document.getElementById(item.prefix + '-answer-1');
          t.need(s.clean(first?.innerText) === 'No torque from this sentence' && x.inCard(first).seen >= 14, label + ': the first answer, "' + s.clean(first?.innerText) + '", is not in view as T lands: ' + JSON.stringify(first ? x.inCard(first) : null));
          x.head(label);
          window.__sixth = { ...(window.__sixth ?? {}), prefix: item.prefix, open: w.questions().length };
          return { ...top };
        }, { q: Q.mayNot, at }),
        key: ['Tab', 'Enter'],
        wait: 450,
        shot: 'sixth-small-' + width + 'x' + height + '-may-not',
      },
      { name: at + ': no torque from that sentence: the card\'s title and the newest line are both whole inside the card', eval: jw(afterAnswer, { q: Q.mayNot, label: at + ', no torque from this sentence', ...SAID.none }), wait: 200 },

      ...land(Q.check, at + ', "check this torque" beside an odd sentence'),
      {
        name: at + ': T landed on "check this torque" of step 12. Tab to the field, 0.7 typed (real keys)',
        eval: jw(async () => {
          const t = await window.__setup();
          const s = await window.__fifthKit();
          const w = window.__guide.write;
          const label = window.__values.at + ', "check this torque"';
          const item = s.landed(window.__values.q.quoted, label);
          if (!item) return null;
          await t.sleep(300);
          const top = s.onTop(label + ', as T landed');
          window.__sixth = { ...(window.__sixth ?? {}), prefix: item.prefix, open: w.questions().length };
          return { ...top };
        }, { q: Q.check, at }),
        keys: typeValue(['0', '.', '7']),
        wait: 400,
        shot: 'sixth-small-' + width + 'x' + height + '-check-this-torque',
      },
      { name: at + ': 0.7 is typed: what the guide will show stands under the value, whole inside the card with the field. Tab to the button, Enter (real keys)', eval: jw(typedState, { label: at + ', another value, 0.7 typed', value: '0.7', hint: 'The guide will show: Tighten to 0.7 N·m (6.2 lbf·in).', whole: true, main: 'Use this value instead' }), keys: jw(toTypedButton), wait: 450, shot: 'sixth-small-' + width + 'x' + height + '-another-value-typed' },
      { name: at + ': the typed value is written: the card\'s title and the newest line are both whole inside the card', eval: jw(afterAnswer, { q: Q.check, label: at + ', another value', ...SAID.other }), wait: 200 },

      ...land(Q.type, at + ', a torque to type'),
      {
        name: at + ': T landed on "a torque to type" of step 13. Tab to the field, 0.5 typed (real keys)',
        eval: jw(async () => {
          const t = await window.__setup();
          const s = await window.__fifthKit();
          const w = window.__guide.write;
          const label = window.__values.at + ', a torque to type';
          const item = s.landed(window.__values.q.quoted, label);
          if (!item) return null;
          await t.sleep(300);
          const top = s.onTop(label + ', as T landed');
          window.__sixth = { ...(window.__sixth ?? {}), prefix: item.prefix, open: w.questions().length };
          return { ...top };
        }, { q: Q.type, at }),
        keys: typeValue(['0', '.', '5']),
        wait: 400,
      },
      { name: at + ': 0.5 is typed: what the guide will show stands under the value, whole inside the card with the field. Tab to the button, Enter (real keys)', eval: jw(typedState, { label: at + ', a torque to type, 0.5 typed', value: '0.5', hint: 'The guide will show: Tighten to 0.5 N·m (4.4 lbf·in).', whole: true, main: 'Use this' }), keys: jw(toTypedButton), wait: 450, shot: 'sixth-small-' + width + 'x' + height + '-a-torque-typed' },
      { name: at + ': the typed value is written: the card\'s title and the newest line are both whole inside the card', eval: jw(afterAnswer, { q: Q.type, label: at + ', a value typed', ...SAID.typed }), wait: 200, shot: 'sixth-small-' + width + 'x' + height + '-after-typed' },
      {
        name: at + ': four answers were given at this size, and after each the title and the newest line were looked at',
        eval: jw(async () => {
          const t = await window.__setup();
          const x = await window.__sixthKit();
          const mine = x.after.filter((each) => each.label.includes('(' + innerWidth + ' x ' + innerHeight + ')'));
          t.need(mine.length === 4, mine.length + ' answers were looked at at ' + innerWidth + ' x ' + innerHeight + ', not 4');
          const bad = mine.filter((each) => !each.title.whole || !each.line.whole);
          return { answers: mine.length, notWhole: bad.length, cards: [...new Set(mine.map((each) => each.line.card))], lines: mine.map((each) => each.line.from + '+' + each.line.height) };
        }),
      },
      size(960, 540),
    ];
  };
  const small = [...smallVisit(320, 568), ...smallVisit(812, 375)];

  // =============================================================================================
  // write-sixth-stills: the stills of this round, at the best quality.
  // =============================================================================================
  const still = (name, q, shot) => ({
    name: 'still: ' + name + ', straight after T landed (nothing touched)',
    eval: jw(async () => {
      const t = await window.__setup();
      const u = await window.__walkUi();
      const s = await window.__fifthKit();
      const at = window.__values.name + ' (' + innerWidth + ' x ' + innerHeight + ')';
      const item = s.landed(window.__values.q.quoted, at);
      if (!item) return null;
      await t.sleep(300);
      await s.rest();
      const top = s.onTop(at + ', as T landed');
      u.keyboard(at + ', T landed');
      window.__sixth = { ...(window.__sixth ?? {}), prefix: item.prefix };
      return { heading: s.headingOf(item), sentence: s.clean(item.sentence.innerText), answers: s.answers(item.prefix).map((each) => each.label), below: s.clean(item.ask.querySelector('.w-below')?.innerText), ...top, head: s.clean(document.getElementById('write-title')?.innerText) };
    }, { q, name }),
    wait: 300,
    shot,
  });
  const typedStill = (name, digits, values, shot) => [
    { name: 'still: ' + name + ': Tab to the field, ' + digits.join('') + ' typed (real keys)', eval: jw(async () => true, { digits }), keys: typeValue(digits), wait: 450 },
    { name: 'still: ' + name + ': the value is typed, and the line under it says what the guide will show, or why not yet', eval: jw(typedState, { label: name, ...values }), wait: 300, shot },
  ];
  const stillsAt = (tag, list) => list.flatMap(([name, q, typed]) => [...land(q, 'stills, ' + name), still(name, q, `verifier-${tag}-${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-after-t-lands`), ...(typed ? typedStill(name, typed.digits, typed.values, `verifier-${tag}-${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-value-typed`) : [])]);
  const TYPED = {
    mayNot: { digits: ['1', '.', '2'], values: { value: '1.2', hint: 'Choose the unit first.', whole: false, main: 'No torque from this sentence' } },
    type: { digits: ['0', '.', '5'], values: { value: '0.5', hint: 'The guide will show: Tighten to 0.5 N·m (4.4 lbf·in).', whole: true, main: 'Use this' } },
  };
  const LIST = [
    ['check this torque', Q.check, null],
    ['the self check', Q.self, null],
    ['a torque that may not be the one to tighten to', Q.mayNot, TYPED.mayNot],
    ['a torque to type', Q.type, TYPED.type],
  ];
  const foundStill = main.find((step) => step.shot === 'sixth-01-found');
  const stills = [
    ...fresh('?q=high#/g/GUIDE/write', 'stills of the sixth round at 960 x 540: a fresh visit, straight into "Write the steps"'),
    ready,
    paste,
    { ...foundStill, shot: 'verifier-960x540-what-we-found-pasted-procedure' },
    toReview(true),
    ...stillsAt('960x540', LIST),
    ...fresh('?q=high#/g/GUIDE/write', 'stills of the sixth round at 320 x 568: a fresh visit, straight into "Write the steps"'),
    ready,
    paste,
    toReview(true),
    size(320, 568),
    ...stillsAt('320x568', LIST),
    size(960, 540),
  ];

  return {
    'write-sixth': [...main, ...sheet, { name: 'verdict', eval: js(verdict) }],
    'write-sixth-small': [...small, { name: 'verdict', eval: js(verdict) }],
    'write-sixth-stills': [...stills, { name: 'verdict', eval: js(verdict) }],
  };
}
