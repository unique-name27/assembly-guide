// Step lists for what the review of "Write the steps" found wrong with its keys and its layout
// (they use the helpers of tools/shots/write-steps.mjs, which hands them over: see writeRuns there).
//
//   write-fixes    960 x 540 unless a step says otherwise, low tier. One promise after the other:
//                  - the start screen says in one sentence what the tool does, and the file control, both
//                    template buttons and the three examples are in the first view, before the paste box;
//                  - "What we found" is met at its top: the title, the sentence, the kind of file and the
//                    summary are in view with the keyboard on Continue, nothing scrolled, at 960 x 540 and
//                    at 375 x 812; Back, "Check these choices" and Continue rest at the foot; the columns
//                    are one folded section that opens by itself only when one says "Please check"; the
//                    unused columns are said once;
//                  - a parts list: "What we found" says it gives no order; every step card and every row of
//                    "Steps" keeps "Suggested by the tool" beside how many things are open;
//                  - "Finish" and "To do" start each line with what it is about, and "Finish" draws the
//                    lines that repeat from step to step together, each still a button that goes there;
//                  - in a window that is not tall the head gives up its two quiet lines (they are in More),
//                    "Back: this is the first card." shows only while Back has the keyboard, and a long row
//                    of the file is folded behind "Show all the row"; in a tall window none of that;
//                  - T by real keys: wherever it lands on a row, the title, the question and every answer
//                    are in view, and the title's edge is not cut by the head;
//                  - a row's title shows the file's own quantity until what the tool offers is accepted;
//                  - "Choose the part" heads its list "Every part of the model" when no candidate stands
//                    above; "One by one" does not say "0 mm away" on every row; buttons in a row line up
//                    by their tops;
//                  - "Steps": a step moved by Alt+Arrow Down stays in the list's visible area, every time;
//                  - when another row took the others, the row says the real numbers and who has them, and
//                    T, Tab, Enter sent with no pause takes the one that is left; the guide is the expected one;
//                  - with nothing open the big button at the foot reads "Finish" and opens it;
//                  - leaving the mode by "Back to the model" and by the browser's Back puts the keyboard on
//                    the button that leads back in, and the page says "Look around".
//
//   fastKeys       steps that tools/shots/write-steps.mjs adds to the end of write-keys: the 14
//                  confirmations of the Word procedure (one answer each), each settled by T, Tab, Enter
//                  in ONE batch of real keys sent 0 to 30 ms apart; 14 of 14, three times in a row.
//
// Nothing expected is a count typed in by hand: the numbers come from the draft and the fixture
// files; the sentences are typed here from the rules that word them.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The pauses between T, Tab and Enter, in ms: none at all first (a tool that sends keys), up to 30. */
const GAPS = [0, 0, 5, 0, 10, 20, 30];

/** The sentence "What we found" must show for a parts list (the lead's decision, typed here). */
const BOM_SENTENCE = 'A parts list gives no order, so the tool will suggest one step for each row; you check each one and write its instruction.';
/** The sentence under the title of the start screen. */
const DOES_SENTENCE = 'The tool matches each row of your file to a part of the 3D model, asks you about the ones it is not sure of, and saves a guide file.';
/** The seeded quantity slip of steps-messy.xlsx, as the page words it (specification 1.12). */
const QTY_SLIP = 'Your file says 8. In the model, 9 of these hold down the mainboard.';
/** A sheet with a column the tool cannot be sure of: with an instruction and a part name, "Description" could be either. */
const UNSURE_CSV = 'Step,Instruction,Part name,Description,Quantity\n1,Fit the mainboard,Mainboard,The big board,1\n2,Close the lid,Lid,The top cover,1\n';

// ---------------------------------------------------------------------------------------------
// Helpers installed in the page beside the others (window.__setup, window.__walkUi, window.__writeKit).
// ---------------------------------------------------------------------------------------------
const fixKit = async () => {
  if (window.__fk) return window.__fk;
  const t = await window.__setup();
  const u = await window.__walkUi();
  const k = await window.__writeKit();
  const w = window.__guide.write;
  const f = {};
  f.clean = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  f.card = () => document.getElementById('write-card');
  // In view: in the page, drawn, inside the window and every scrolling area that holds it, and on top there.
  f.unseen = (element) => u.unseen(element);
  f.needSeen = (label, ids) => {
    for (const id of ids) {
      const element = document.getElementById(id);
      const fault = element ? u.unseen(element) : 'not in the page';
      t.need(fault === null, label + ': #' + id + ' is ' + fault);
    }
  };
  f.b64 = (text) => {
    const bytes = new TextEncoder().encode(text);
    let out = '';
    for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(out);
  };
  // "Continue" on "What we found" (pressed as a person would), and the review is there.
  f.toReview = async () => {
    await k.wait(() => w.screen() === 'found', '"What we found"', 20000);
    await t.sleep(200);
    await k.press('found-continue', 300);
    await k.wait(() => w.screen() === 'review', 'the review', 20000);
    await w.settled();
    return w.state();
  };
  // How many things are open on a step's card: its rows that have a question, and its own questions without the confirmation.
  f.openOnStep = (step, answers) => {
    const rows = new Set(answers.filter((each) => each.row !== undefined && step.rows.includes(each.row)).map((each) => each.row)).size;
    const own = answers.filter((each) => each.step === step.id && each.row === undefined && each.code !== 'STEP_SUGGESTED' && each.code !== 'STEP_READ').length;
    return rows + own;
  };
  // The name of the first row of a step that has one (the rule of the lists, typed here).
  f.firstOf = (draft, at) => {
    for (const key of draft.steps[at].rows) {
      const row = draft.rows.find((each) => each.key === key);
      const name = (row?.name ?? '').trim() || row?.pn || '';
      if (name !== '') return name;
    }
    return '';
  };
  // What a step is called in a list: its instruction, or, while it has none, its first row.
  f.stepName = (draft, at, lead = false) => {
    if (draft.steps[at].title.trim() !== '') return draft.steps[at].title;
    const first = f.firstOf(draft, at);
    return first === '' ? (lead ? 'No instruction yet' : 'no instruction yet') : first + ' (no instruction yet)';
  };
  // The line a list shows for an open item about a row or about a step with no instruction (the rule of the lists, typed here).
  f.lineOf = (draft, question) => {
    if (question.row !== undefined) {
      const row = draft.rows.find((each) => each.key === question.row);
      const at = draft.steps.findIndex((step) => step.rows.includes(question.row));
      const where = draft.fitted.includes(question.row) ? 'Arrives fitted' : at >= 0 ? 'Step ' + (at + 1) : 'In no step';
      const name = row?.name || row?.pn || '';
      // The line starts with the row's name, so a sentence that quotes that name as what is matched says "this name" instead.
      const quoted = '"' + name + '"';
      let said = question.message;
      if (name !== '') {
        if ([' looks like ', ' could be ', ' matches ', ' found '].some((verb) => said.startsWith(quoted + verb))) said = 'This name' + said.slice(quoted.length);
        else if (said.includes('matches ' + quoted)) said = said.replace('matches ' + quoted, 'matches this name');
        else if (said.includes('the name ' + quoted)) said = said.replace('the name ' + quoted, 'this name');
      }
      return where + ' – ' + (name || 'a row with no name') + ': ' + said;
    }
    const at = draft.steps.findIndex((step) => step.id === question.step);
    if (at < 0) return question.message;
    const title = f.stepName(draft, at);
    if (question.code === 'STEP_NO_INSTRUCTION') return 'Step ' + (at + 1) + ' – ' + (f.firstOf(draft, at) === '' ? '' : f.firstOf(draft, at) + ': ') + 'no instruction yet';
    if (question.code === 'STEP_SUGGESTED') return 'Step ' + (at + 1) + ' – ' + title + ': suggested by the tool, not confirmed';
    if (question.code === 'STEP_READ') return 'Step ' + (at + 1) + ' – ' + title + ': read from your text, not confirmed';
    return 'Step ' + (at + 1) + ' – ' + title + ': ' + question.message;
  };
  // What "What we found" must be like as the author arrives on it.
  f.foundOnArrival = (label, { unsure = 0 } = {}) => {
    const card = f.card();
    if (unsure === 0) {
      t.need(card.scrollTop === 0, label + ': the screen is scrolled by ' + card.scrollTop + ' px on arrival');
      t.need(u.focusName() === 'found-continue', label + ': the keyboard starts on ' + u.focusName() + ', not on Continue');
      f.needSeen(label + ', on arrival', ['found-title', 'found-sentence', 'found-summary', 'found-kind-steps', 'found-kind-bom', 'found-back', 'found-check', 'found-continue']);
    }
    const foot = card.querySelector(':scope > .w-foot');
    t.need(!!foot && getComputedStyle(foot).position === 'sticky', label + ': the row of Back, "Check these choices" and Continue does not rest at the foot of the page');
    if (foot) t.need(Math.abs(foot.getBoundingClientRect().bottom - card.getBoundingClientRect().bottom) <= 12, label + ': the foot ends ' + Math.round(card.getBoundingClientRect().bottom - foot.getBoundingClientRect().bottom) + ' px above the foot of the page');
    const columns = document.getElementById('found-columns');
    t.need(columns?.tagName === 'DETAILS', label + ': the columns are not one section that folds');
    // Folded, the section shows its heading alone: no column block is drawn in it, and none could take the keyboard.
    // The columns that say "Please check" are not in it: they stand in a block of their own under the summary, always drawn.
    const drawn = [...document.querySelectorAll('.w-column')].filter(t.shown);
    const toCheck = document.getElementById('found-tocheck');
    t.need(columns?.open === false, label + ': the section of columns is open on arrival, with ' + unsure + ' column(s) to check');
    const summary = f.clean(document.getElementById('found-columns-summary')?.innerText);
    const said = unsure > 0 ? /^The other columns: (\d+)\. None needs checking\.$/.exec(summary) : /^Columns: (\d+)\. None needs checking\.$/.exec(summary);
    const count = said ? Number(said[1]) : 0;
    t.need(count > 0, label + ': the section is headed "' + summary + '" with ' + unsure + ' column(s) to check');
    t.need(drawn.length === unsure && drawn.every((block) => !!toCheck && toCheck.contains(block) && !!block.querySelector('.w-check')), label + ': ' + drawn.length + ' column blocks are drawn on arrival, and ' + unsure + ' say "Please check"');
    t.need((unsure > 0) === !!toCheck, label + ': the block of columns to check is ' + (toCheck ? 'there' : 'not there') + ' with ' + unsure + ' to check');
    if (unsure > 0) {
      // Met at its top: nothing scrolled, the title, the sentence and the summary in view with the column that has the keyboard.
      t.need(card.scrollTop === 0, label + ': the screen is scrolled by ' + card.scrollTop + ' px on arrival');
      f.needSeen(label + ', on arrival', ['found-title', 'found-sentence', 'found-summary', 'found-tocheck-title', 'found-back', 'found-check', 'found-continue']);
    }
    f.columns = count;
    const twice = (card.innerText.match(/not used and not kept/gi) ?? []).length;
    return { summary, columns: count, saysUnusedTimes: twice, focus: u.focusName(), scrollTop: card.scrollTop };
  };
  window.__fk = f;
  return f;
};

export function fixRuns({ js, jw: jwBase, verdict, fresh, ready, file, fixtures, now }) {
  const KIT = `window.__fixKit = window.__fixKit || (${fixKit.toString()});`;
  const jw = (fn, values) => KIT + ' ' + jwBase(fn, values);
  const read = (name) => readFileSync(join(fixtures, name), 'utf8');
  const MESSY = file('steps-messy.xlsx');
  const messyDecisions = JSON.parse(read('expected/steps-messy.decisions.json'));
  const messyGuide = read('expected/steps-messy.guide.json');
  const procedureDecisions = JSON.parse(read('expected/procedure-clean.decisions.json'));
  const chooseMessy = { name: 'the harness puts steps-messy.xlsx into the file control', files: { selector: '#write-file', paths: [MESSY] }, wait: 600 };
  const toReview = {
    name: '"Continue": the review opens',
    eval: jw(async () => {
      const f = await window.__fixKit();
      return f.toReview();
    }),
  };
  const size = (width, height) => ({ name: `the window is ${width} x ${height}`, size: [width, height], wait: 500 });

  // ============================================================================================
  // write-fixes
  // ============================================================================================
  const run = [
    ...fresh('?q=low#/g/GUIDE/write'),
    ready,
    {
      name: 'the start screen: one sentence says what the tool does; the file control, both templates and the three examples are in the first view, before the paste box',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const f = await window.__fixKit();
        const label = 'start screen (' + innerWidth + ' x ' + innerHeight + ')';
        const does = document.getElementById('write-does');
        t.need(f.clean(does?.innerText) === window.__values.does, label + ': the sentence under the title reads "' + f.clean(does?.innerText) + '"');
        t.need(does?.previousElementSibling?.id === 'write-title', label + ': the sentence does not stand straight under the title');
        t.need(f.card().scrollTop === 0, label + ': the screen is scrolled on arrival');
        f.needSeen(label + ', first view', ['write-title', 'write-does', 'write-file', 'write-template-xlsx', 'write-template-csv', 'write-sample-steps', 'write-sample-bom', 'write-sample-procedure']);
        const order = ['write-file', 'write-template-xlsx', 'write-template-csv', 'write-sample-steps', 'write-sample-bom', 'write-sample-procedure', 'write-paste', 'write-use-text'];
        const all = [...document.querySelectorAll('.write-panel [id]')].map((element) => element.id);
        const at = order.map((id) => all.indexOf(id));
        t.need(at.every((n, index) => n >= 0 && (index === 0 || n > at[index - 1])), label + ': the order is not the file, the templates, the examples, then the paste box: ' + JSON.stringify(at));
        // The template buttons stand side by side, their tops level.
        const tops = ['write-template-xlsx', 'write-template-csv'].map((id) => document.getElementById(id).getBoundingClientRect().top);
        t.need(Math.abs(tops[0] - tops[1]) <= 1, label + ': the two template buttons are not on one row: ' + tops.join(', '));
        await k.state('start screen', { keyboard: false });
        const last = document.getElementById('write-sample-procedure').getBoundingClientRect().bottom;
        return { examplesEndAt: Math.round(last), cardEndsAt: Math.round(f.card().getBoundingClientRect().bottom) };
      }, { does: DOES_SENTENCE }),
      wait: 200,
      shot: 'fixes-01-start',
    },
    chooseMessy,
    {
      name: '"What we found" at 960 x 540: met at its top, the keyboard on Continue, nothing scrolled; the foot rests; the columns are folded; the unused columns are said once',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const f = await window.__fixKit();
        const w = window.__guide.write;
        await k.wait(() => w.screen() === 'found', '"What we found"');
        await t.sleep(350);
        const out = f.foundOnArrival('"What we found" (960 x 540)');
        t.need(out.saysUnusedTimes === 1, '"What we found": the unused columns are said ' + out.saysUnusedTimes + ' times');
        t.need(k.text('#found-unused') === 'Not used and not kept: Unit price, Supplier, Owner.', 'what is not kept reads "' + k.text('#found-unused') + '"');
        await k.state('"What we found", on arrival');
        return out;
      }),
      wait: 200,
      shot: 'fixes-02-found',
    },
    {
      name: '"What we found": the section of columns is opened by the keyboard (Tab to it, Enter)',
      keys: jw(async () => {
        const k = await window.__writeKit();
        const summary = document.getElementById('found-columns-summary');
        return summary ? [...k.tabs(document.activeElement, summary), 'Enter'] : [];
      }),
      wait: 300,
    },
    {
      name: '"What we found": the last column\'s list takes the keyboard clear of the buttons at the foot',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const f = await window.__fixKit();
        const columns = document.getElementById('found-columns');
        if (!t.need(!!columns && columns.open === true, 'Enter on the section of columns did not open it')) return null;
        t.need(u.focusName() === 'found-columns-summary', 'after Enter the keyboard is on ' + u.focusName());
        const selects = [...columns.querySelectorAll('select')];
        t.need(selects.length === f.columns && columns.querySelectorAll('.w-column').length === f.columns, 'the open section holds ' + selects.length + ' columns, and its heading says ' + f.columns);
        const last = selects[selects.length - 1];
        if (!t.need(!!last, 'the open section holds no column')) return null;
        last.focus();
        await t.sleep(200);
        u.keyboard('"What we found", the last column');
        t.need(f.unseen(document.getElementById('found-continue')) === null, 'Continue is not in view while the last column has the keyboard');
        u.faults('"What we found", the columns open');
        return { columns: selects.length, on: u.focusName() };
      }),
    },
    size(375, 812),
    {
      name: 'Back to the start screen (on a phone the same things are in its first view)',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const f = await window.__fixKit();
        const w = window.__guide.write;
        await k.press('found-back', 400);
        await k.wait(() => w.screen() === 'start', 'the start screen');
        f.card().scrollTop = 0;
        await t.sleep(200);
        f.needSeen('start screen (375 x 812), first view', ['write-title', 'write-does', 'write-file', 'write-template-xlsx', 'write-template-csv', 'write-sample-steps', 'write-sample-bom', 'write-sample-procedure']);
        return { screen: w.screen() };
      }),
    },
    chooseMessy,
    {
      name: '"What we found" at 375 x 812: the same on arrival',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const f = await window.__fixKit();
        const w = window.__guide.write;
        await k.wait(() => w.screen() === 'found', '"What we found"');
        await t.sleep(350);
        const out = f.foundOnArrival('"What we found" (375 x 812)');
        t.need(out.saysUnusedTimes === 1, '"What we found" on a phone: the unused columns are said ' + out.saysUnusedTimes + ' times');
        u.faults('"What we found" on a phone');
        u.keyboard('"What we found" on a phone');
        return out;
      }),
      wait: 200,
      shot: 'fixes-03-found-phone',
    },
    size(960, 540),
    {
      name: 'a sheet with a column the tool is not sure of: that column stands in a block of its own under the summary, the keyboard starts on it, and the top of the screen is in view',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const f = await window.__fixKit();
        const w = window.__guide.write;
        await k.press('found-back', 400);
        await k.wait(() => w.screen() === 'start', 'the start screen');
        await w.open('unsure.csv', f.b64(window.__values.csv));
        await k.wait(() => w.screen() === 'found', '"What we found"');
        await t.sleep(400);
        const marked = [...document.querySelectorAll('.w-column')].filter((block) => block.querySelector('.w-check'));
        if (!t.need(marked.length === 1, 'the sheet typed here has ' + marked.length + ' columns marked "Please check", not one')) return null;
        const out = f.foundOnArrival('"What we found", a column to check', { unsure: marked.length });
        const select = marked[0].querySelector('select');
        t.need(document.activeElement === select, 'the keyboard starts on ' + u.focusName() + ', not on the column marked "Please check"');
        t.need(f.unseen(select) === null, 'the column that has the keyboard is ' + f.unseen(select));
        u.keyboard('"What we found", a column to check');
        t.need(f.unseen(document.getElementById('found-continue')) === null, 'Continue is not in view');
        return out;
      }, { csv: UNSURE_CSV }),
      wait: 200,
      shot: 'fixes-04-found-please-check',
    },
    {
      name: 'the example parts list: "What we found" says in one sentence that a parts list gives no order',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const f = await window.__fixKit();
        const w = window.__guide.write;
        await k.press('found-back', 400);
        await k.wait(() => w.screen() === 'start', 'the start screen');
        await k.press('write-sample-bom', 400);
        await k.wait(() => w.screen() === 'found', '"What we found"');
        await t.sleep(350);
        t.need(k.text('#found-sentence').startsWith('This looks like a parts list (BOM):'), 'the sentence reads "' + k.text('#found-sentence') + '"');
        t.need(k.text('#found-bom-note') === window.__values.sentence, 'what a parts list gives reads "' + k.text('#found-bom-note') + '"');
        f.needSeen('"What we found" for a parts list, on arrival', ['found-title', 'found-sentence', 'found-bom-note', 'found-continue']);
        await k.state('"What we found", a parts list');
        return { note: k.text('#found-bom-note') };
      }, { sentence: BOM_SENTENCE }),
      wait: 200,
      shot: 'fixes-05-found-parts-list',
    },
    {
      name: 'a parts-list draft: every step card keeps "Suggested by the tool, not confirmed" beside how many things are open',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const f = await window.__fixKit();
        const w = window.__guide.write;
        await f.toReview();
        const draft = w.draft();
        const answers = w.answers();
        t.need(draft.steps.length > 3 && draft.steps.every((step) => step.origin === 'suggested'), 'the parts list did not give suggested steps');
        const seen = [];
        const reasons = [];
        for (const card of [1, 2, draft.steps.length]) {
          await k.goCard(card);
          const step = draft.steps[card - 1];
          const open = f.openOnStep(step, answers);
          const title = f.clean(document.getElementById('card-title').innerText);
          const want = 'Step ' + card + ' of ' + draft.steps.length + ': ' + (step.title.trim() === '' ? 'no instruction yet' : step.title) + ' ◆ Suggested by the tool, not confirmed' + (open > 0 ? ' ? Needs you on this card: ' + open : '');
          t.need(open > 0, 'step ' + card + ' of the parts list has nothing open');
          t.need(title === want, 'the title of card ' + card + ' reads "' + title + '", not "' + want + '"');
          const tags = [...document.querySelectorAll('#card-title .w-tag')].map((tag) => tag.dataset.kind);
          t.need(tags.join(',') === 'suggested,check', 'the tags of card ' + card + ' are ' + tags.join(','));
          const said = w.said().slice(-1)[0] ?? '';
          t.need(said.endsWith('Suggested by the tool, not confirmed. Needs you: ' + open + '.'), 'arriving on card ' + card + ' the page said "' + said + '"');
          // The reason under "This step is right" counts what the tag counts: the rows, and whatever else about the step is open.
          const rows = new Set(answers.filter((each) => each.row !== undefined && step.rows.includes(each.row)).map((each) => each.row)).size;
          const others = open - rows;
          const why = [rows > 0 ? rows + (rows === 1 ? ' row' : ' rows') : null, others > 0 ? others + (rows > 0 ? ' other' : '') + (others === 1 ? ' thing' : ' things') : null].filter(Boolean).join(' and ') + ' in this step still ' + (open === 1 ? 'needs' : 'need') + ' you.';
          t.need(k.text('#step-confirm-why') === why, 'under "This step is right" on card ' + card + ' the reason reads "' + k.text('#step-confirm-why') + '", not "' + why + '" (the tag says ' + open + ')');
          reasons.push(k.text('#step-confirm-why'));
          seen.push(title);
        }
        await k.goCard(1);
        document.getElementById('card-title').focus();
        await k.state('a suggested step with things open');
        return { titles: seen, reasons };
      }),
      wait: 200,
      shot: 'fixes-06-parts-list-card',
    },
    {
      name: '"Steps" for the parts-list draft: every step says "Suggested, not confirmed" and how many things are open',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const f = await window.__fixKit();
        const w = window.__guide.write;
        await k.press('write-steps', 500);
        const dialog = document.querySelector('dialog[open]');
        if (!t.need(dialog?.id === 'write-outline-dialog', '"Steps" did not open')) return null;
        const draft = w.draft();
        const answers = w.answers();
        const rows = [...dialog.querySelectorAll('.pick-row')].map((row) => f.clean(row.innerText));
        draft.steps.forEach((step, index) => {
          const open = f.openOnStep(step, answers);
          const row = rows[index + 1] ?? '';
          t.need(row.endsWith('Suggested, not confirmed. Needs you: ' + open), 'the row of step ' + (index + 1) + ' reads "' + row + '"');
          // (A step with no instruction is named by its first row.)
          t.need(row.startsWith(index + 1 + '. ' + f.stepName(draft, index, true) + ' '), 'the row of step ' + (index + 1) + ' reads "' + row + '"');
        });
        u.faults('"Steps", a parts list');
        u.keyboard('"Steps", a parts list');
        return { second: rows[1], rows: rows.length };
      }),
      wait: 200,
      shot: 'fixes-07-parts-list-steps',
    },
    { name: 'Escape closes "Steps"', key: ['Escape'], wait: 300 },
    {
      name: '"Finish" for the parts-list draft: each line starts with what it is about; what repeats from step to step is one line',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const f = await window.__fixKit();
        const w = window.__guide.write;
        await k.press('write-finish', 500);
        const dialog = document.querySelector('dialog[open]');
        if (!t.need(dialog?.id === 'write-finish-dialog', '"Finish" did not open')) return null;
        const draft = w.draft();
        const open = w.questions();
        const count = (code) => open.filter((each) => each.code === code).length;
        const groups = {};
        for (const [code, words] of [['STEP_NO_INSTRUCTION', ' steps have no instruction yet'], ['STEP_SUGGESTED', ' steps were suggested by the tool and are not confirmed']]) {
          const group = document.getElementById('finish-group-' + code.toLowerCase().replace(/_/g, '-'));
          if (!t.need(!!group && group.tagName === 'DETAILS', '"Finish" has no line that draws together the steps with ' + code)) continue;
          const summary = f.clean(group.querySelector('summary').innerText);
          t.need(summary === count(code) + words, 'that line reads "' + summary + '" with ' + count(code) + ' such steps');
          t.need(group.querySelectorAll('button').length === count(code), 'under it ' + group.querySelectorAll('button').length + ' of the ' + count(code) + ' steps can be gone to');
          t.need(group.open === false, 'the line is open before it is asked for');
          groups[code] = summary;
        }
        // Every line about a row names where the row stands and the row itself, then says what is open.
        const texts = [...document.querySelectorAll('#finish-open .pick-title')].map((each) => f.clean(each.innerText));
        const rowLines = open.filter((each) => each.row !== undefined).map((each) => f.lineOf(draft, each));
        const missing = rowLines.filter((line) => !texts.includes(line));
        t.need(rowLines.length > 0 && missing.length === 0, '"Finish" does not name ' + missing.length + ' of ' + rowLines.length + ' rows, the first: "' + (missing[0] ?? '') + '"; it shows for example "' + (texts.find((text) => !/^Step \d+ – /.test(text)) ?? texts[0]) + '"');
        const lines = document.querySelectorAll('#finish-open > li').length;
        if (lines < 40) t.need(document.querySelectorAll('#finish-open button').length === open.length, '"Finish" has ' + document.querySelectorAll('#finish-open button').length + ' buttons for ' + open.length + ' open things');
        u.faults('"Finish", a parts list');
        u.keyboard('"Finish", a parts list');
        return { open: open.length, lines, groups, aRow: rowLines[0] };
      }),
      keys: jw(async () => {
        const k = await window.__writeKit();
        const summary = document.querySelector('#finish-group-step-no-instruction > summary');
        return summary ? [...k.tabs(document.activeElement, summary), 'Enter'] : [];
      }),
      wait: 400,
      shot: 'fixes-08-finish-drawn-together',
    },
    {
      name: '"Finish": the line opened by Enter lists each of its steps, and one of them goes there with the keyboard on its question',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const f = await window.__fixKit();
        const w = window.__guide.write;
        const group = document.getElementById('finish-group-step-no-instruction');
        if (!t.need(!!group && group.open, 'Enter on the line did not open it')) return null;
        const draft = w.draft();
        const buttons = [...group.querySelectorAll('button')].filter(t.shown);
        const wanted = w.questions().filter((each) => each.code === 'STEP_NO_INSTRUCTION').map((each) => f.lineOf(draft, each));
        t.need(k.same(buttons.map((button) => f.clean(button.innerText)), wanted), 'the steps listed under it are ' + JSON.stringify(buttons.slice(0, 3).map((button) => f.clean(button.innerText))) + ', expected ' + JSON.stringify(wanted.slice(0, 3)));
        u.faults('"Finish", the line opened');
        const third = buttons[2];
        const step = Number(/^Step (\d+)/.exec(f.clean(third.innerText))?.[1]);
        third.focus();
        third.click();
        await t.sleep(500);
        t.need(!document.querySelector('dialog[open]') && w.state().card === step, 'pressing "' + f.clean(third.innerText) + '" led to card ' + w.state().card);
        t.need(/^ask-\d+-title$/.test(u.focusName()), 'the keyboard is on ' + u.focusName() + ', not on the heading of the step\'s question');
        u.keyboard('after going to a step from "Finish"');
        return { listed: buttons.length, wentTo: step, on: u.focusName() };
      }),
    },
    {
      name: '"To do" for the parts-list draft: the same lines, each starting with what it is about, and what repeats from step to step drawn together as in "Finish"',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const f = await window.__fixKit();
        const w = window.__guide.write;
        await k.press('write-todo', 500);
        const dialog = document.querySelector('dialog[open]');
        if (!t.need(dialog?.id === 'write-todo-dialog', '"To do" did not open')) return null;
        const draft = w.draft();
        const open = w.questions();
        // What repeats from step to step (three or more of a sort) is one line, standing where the first of them stood; every other open item has its own line.
        const GROUPED = { STEP_NO_INSTRUCTION: ' steps have no instruction yet', STEP_SUGGESTED: ' steps were suggested by the tool and are not confirmed', STEP_READ: ' steps were read from your text and are not confirmed' };
        const many = (code) => open.filter((each) => each.code === code).length;
        const want = [];
        const done = new Set();
        for (const each of open) {
          if (GROUPED[each.code] !== undefined && many(each.code) >= 3) {
            if (!done.has(each.code)) want.push(many(each.code) + GROUPED[each.code]);
            done.add(each.code);
          } else want.push(each.row !== undefined || each.step !== undefined ? f.lineOf(draft, each) : null);
        }
        const texts = [...dialog.querySelectorAll('.pick-row .pick-title')].slice(0, want.length).map((each) => f.clean(each.innerText));
        const wrong = want.map((line, index) => [line, texts[index]]).filter(([line, got]) => line !== null && line !== got);
        t.need(wrong.length === 0, '"To do" words ' + wrong.length + ' of its lines otherwise, the first: "' + (wrong[0]?.[1] ?? '') + '", expected "' + (wrong[0]?.[0] ?? '') + '"');
        t.need(done.size > 0 && texts.length === want.length, '"To do" has ' + texts.length + ' lines for what needs the author, expected ' + want.length + ' (' + done.size + ' sorts drawn together)');
        u.faults('"To do", a parts list');
        return { lines: texts.length, first: texts.slice(0, 3) };
      }),
      wait: 200,
      shot: 'fixes-09-todo-lines',
    },
    { name: 'Escape closes "To do"', key: ['Escape'], wait: 300 },

    // ---- the messy step sheet ----
    ...fresh('?q=low#/g/GUIDE/write', 'the messy step sheet: a fresh visit'),
    ready,
    chooseMessy,
    toReview,
    {
      name: 'the review at 960 x 540: the head keeps its name, its state and its buttons; the two quiet lines are not drawn there; "Back: this is the first card." shows only while Back has the keyboard',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const f = await window.__fixKit();
        const label = 'review (' + innerWidth + ' x ' + innerHeight + ')';
        const title = document.getElementById('card-title');
        title.focus();
        await t.sleep(200);
        t.need(!t.shown(document.getElementById('write-saved')), label + ': the line that says where the draft is kept is still drawn in the head');
        t.need(!t.shown(document.getElementById('write-undo-what')), label + ': the line that says what Undo takes back is still drawn in the head');
        // (In a window that is not tall the name of the mode is the page's title, not a line of the head: an earlier rule of the step panel, see steps.css.)
        f.needSeen(label, ['write-state', 'write-steps', 'write-todo', 'write-preview', 'write-undo', 'write-finish', 'write-more']);
        t.need(document.title.startsWith('Write the steps'), label + ': the page is titled "' + document.title + '"');
        const undo = document.getElementById('write-undo');
        t.need(undo.getAttribute('aria-describedby') === 'write-undo-what' && k.text('#write-undo-what') === 'Nothing to undo yet.', label + ': Undo is no longer tied to the line that says what it takes back');
        const why = document.getElementById('write-why');
        t.need(k.text('#write-why') === 'Back: this is the first card.' && !t.shown(why), label + ': "Back: this is the first card." is drawn while the keyboard is on the card');
        const head = document.querySelector('.write-panel .w-head').getBoundingClientRect().height;
        const nav = document.querySelector('.write-panel .w-nav').getBoundingClientRect().height;
        const card = f.card().getBoundingClientRect().height;
        const panel = document.querySelector('.write-panel').getBoundingClientRect().height;
        t.need(card >= panel * 0.6, label + ': the card has ' + Math.round(card) + ' px of the panel\'s ' + Math.round(panel) + ' (the head ' + Math.round(head) + ', the foot ' + Math.round(nav) + ')');
        const back = document.getElementById('write-back');
        back.focus();
        await t.sleep(200);
        t.need(back.getAttribute('aria-describedby') === 'write-why' && f.unseen(why) === null, label + ': with the keyboard on Back its reason is ' + f.unseen(why));
        u.keyboard(label + ', Back');
        u.faults(label + ', Back');
        title.focus();
        await k.state(label);
        return { head: Math.round(head), card: Math.round(card), foot: Math.round(nav), panel: Math.round(panel) };
      }),
      wait: 200,
      shot: 'fixes-10-review-short-window',
    },
    {
      name: 'a step card at 960 x 540: a long row of the file is folded to two lines behind "Show all the row"',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const f = await window.__fixKit();
        await k.goCard(1);
        const words = document.getElementById('step-file');
        if (!t.need(!!words && words.dataset.long === 'true', 'the row of step 1 is not long enough to fold')) return null;
        const line = words.querySelector('.w-from');
        const height = parseFloat(getComputedStyle(line).lineHeight);
        const folded = line.getBoundingClientRect().height;
        t.need(folded <= height * 2 + 1.5, 'the row of the file takes ' + Math.round(folded) + ' px, more than two lines of ' + Math.round(height));
        t.need(line.scrollHeight > folded + 2, 'the row is not longer than what is shown, so there is nothing to show more of');
        const button = document.getElementById('step-file-all');
        button.scrollIntoView({ block: 'nearest' });
        t.need(t.shown(button) && f.clean(button.innerText) === 'Show all the row' && button.getAttribute('aria-expanded') === 'false', 'the button reads "' + f.clean(button?.innerText) + '" (expanded: ' + button?.getAttribute('aria-expanded') + ')');
        t.need(button.getBoundingClientRect().height >= 43.5, 'the button is ' + Math.round(button.getBoundingClientRect().height) + ' px high');
        button.focus();
        button.click();
        await t.sleep(200);
        const all = words.querySelector('.w-from').getBoundingClientRect().height;
        t.need(all > folded + height - 1 && button.getAttribute('aria-expanded') === 'true' && f.clean(button.innerText) === 'Show less of the row', 'after pressing it the row takes ' + Math.round(all) + ' px and the button reads "' + f.clean(button.innerText) + '"');
        t.need(document.activeElement === button, 'the keyboard left the button');
        u.keyboard('step card, the row shown whole');
        button.click();
        await t.sleep(150);
        const again = words.querySelector('.w-from').getBoundingClientRect().height;
        t.need(Math.abs(again - folded) < 1, 'pressing it again did not fold the row');
        document.getElementById('card-title').focus();
        await k.state('a step card, its row folded');
        return { foldedPx: Math.round(folded), wholePx: Math.round(all) };
      }),
      wait: 200,
      shot: 'fixes-11-step-row-folded',
    },
    {
      name: '"More" in the window that is not tall says where the draft is kept and what Undo takes back',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const f = await window.__fixKit();
        await k.goCard(0);
        await k.press('write-more', 500);
        const dialog = document.querySelector('dialog[open]');
        if (!t.need(dialog?.id === 'write-more-dialog', '"More" did not open')) return null;
        t.need(/^Draft\. Kept in this browser\. Saved \d\d:\d\d\.$/.test(k.text('#more-saved')), '"More" says about the draft: "' + k.text('#more-saved') + '"');
        t.need(k.text('#more-undo-what') === 'Nothing to undo yet.', '"More" says about Undo: "' + k.text('#more-undo-what') + '"');
        t.need(t.shown(document.getElementById('more-saved')) && t.shown(document.getElementById('more-undo-what')), 'the two lines are not drawn in "More"');
        u.faults('"More"');
        return { saved: k.text('#more-saved') };
      }),
    },
    { name: 'Escape closes "More"', key: ['Escape'], wait: 300 },
    size(960, 720),
    {
      name: 'the review at 960 x 720: both quiet lines stand in the head, the reason for Back is always shown, the row of the file is whole',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const f = await window.__fixKit();
        const label = 'review (' + innerWidth + ' x ' + innerHeight + ')';
        document.getElementById('card-title').focus();
        await t.sleep(300);
        t.need(t.shown(document.getElementById('write-saved')) && /^Draft\. Kept in this browser\. Saved \d\d:\d\d\.$/.test(k.text('#write-saved')), label + ': the head does not say where the draft is kept: "' + k.text('#write-saved') + '"');
        t.need(t.shown(document.getElementById('write-undo-what')), label + ': the head does not say what Undo takes back');
        t.need(t.shown(document.getElementById('write-why')), label + ': "Back: this is the first card." is not shown');
        await k.goCard(1);
        const words = document.getElementById('step-file') ?? document.querySelector('#write-card .w-filewords');
        const line = words?.querySelector('.w-from');
        if (!t.need(!!line, label + ': the step card does not show the row of the file')) return null;
        t.need(line.scrollHeight <= line.getBoundingClientRect().height + 1.5, label + ': the row of the file is cut');
        t.need(!t.shown(document.getElementById('step-file-all')), label + ': "Show all the row" is drawn where nothing is folded');
        await k.goCard(0);
        document.getElementById('card-title').focus();
        await k.state(label);
        return { rowPx: Math.round(line.getBoundingClientRect().height) };
      }),
      wait: 200,
      shot: 'fixes-12-review-tall-window',
    },
    size(960, 540),
    {
      name: 'T by real keys, the first press (the keyboard on the title of the first card)',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        document.getElementById('card-title').focus();
        await t.sleep(300);
        k.landed = [];
        return { open: window.__guide.write.questions().length };
      }),
      key: ['t'],
      wait: 500,
    },
  ];
  // Every landing of T is looked at, as many as there are open things in the messy sheet (and a few more, to see it come round).
  const landed = jw(async () => {
    const t = await window.__setup();
    const u = await window.__walkUi();
    const k = await window.__writeKit();
    const f = await window.__fixKit();
    const active = document.activeElement;
    const id = active?.id ?? '';
    const label = 'after T number ' + ((k.landed?.length ?? 0) + 1);
    u.keyboard(label);
    const block = active?.closest?.('.w-rowblock, .w-own');
    const out = { on: id };
    if (block && /^(row|ask)-\d+-title$/.test(id)) {
      const card = f.card();
      const ask = block.querySelector('.w-ask');
      const parts = ask ? [ask.querySelector('.w-sentence'), ...ask.querySelectorAll('.w-answers button, .w-answers input, .w-answers select, .w-answers textarea')] : [];
      const hidden = parts.filter((each) => each && f.unseen(each) !== null);
      const tall = (ask ?? block).getBoundingClientRect().bottom - active.getBoundingClientRect().top;
      out.item = f.clean(active.innerText).slice(0, 50);
      out.answers = parts.length - 1;
      out.tall = Math.round(tall);
      out.room = card.clientHeight;
      t.need(hidden.length === 0, label + ' on "' + out.item + '": ' + hidden.length + ' of its question and ' + (parts.length - 1) + ' answers are not in view (the item is ' + Math.round(tall) + ' px tall, the card shows ' + card.clientHeight + '), the first: "' + f.clean(hidden[0]?.innerText ?? hidden[0]?.id ?? '').slice(0, 40) + '" is ' + (hidden[0] ? f.unseen(hidden[0]) : ''));
      // The edge drawn round the title is not cut by the head: it is drawn inside the title's own box, or there is room for it above the title.
      const room = active.getBoundingClientRect().top - card.getBoundingClientRect().top;
      const style = getComputedStyle(active);
      const edge = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
      t.need(style.outlineStyle !== 'none' && room >= edge - 0.5, label + ' on "' + out.item + '": the title stands ' + Math.round(room * 10) / 10 + ' px under the head and its edge reaches ' + edge + ' px out (' + style.outlineStyle + '), so it is cut');
      // The title itself is whole and on top, also when it rests at the top of the card over a tall item.
      t.need(f.unseen(active) === null, label + ' on "' + out.item + '": the title is ' + f.unseen(active));
      out.under = Math.round(room);
    }
    (k.landed ??= []).push(out);
    return out;
  });
  const openMessy = JSON.parse(read('expected/steps-messy.questions.json')).length;
  for (let n = 0; n < openMessy + 2; n++) run.push({ name: `where T number ${n + 1} landed: the title, the question and every answer are in view; then T again`, eval: landed, key: ['t'], wait: 500, ...(n === 3 ? { shot: 'fixes-13-t-landed' } : {}) });
  run.push(
    {
      name: 'T landed on rows and on steps, and came round to the first again',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const rows = k.landed.filter((each) => /^row-/.test(each.on));
        const own = k.landed.filter((each) => /^ask-/.test(each.on));
        t.need(rows.length >= 5, 'T landed on ' + rows.length + ' rows only: ' + JSON.stringify(k.landed.map((each) => each.on)));
        t.need(k.landed.length > window.__values.open && k.landed[window.__values.open]?.item === k.landed[0]?.item, 'after as many presses as there are open things T did not come round to the first');
        const tallest = [...k.landed].filter((each) => each.tall).sort((a, b) => b.tall - a.tall)[0];
        return { rows: rows.length, ownQuestions: own.length, tallest };
      }, { open: openMessy }),
    },
    {
      name: 'a row the tool offers more for than the file says: its title shows the file\'s quantity until the offer is accepted',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const f = await window.__fixKit();
        const w = window.__guide.write;
        const question = w.answers().find((each) => each.message === window.__values.slip);
        if (!t.need(!!question, 'the messy sheet does not ask "' + window.__values.slip + '"')) return null;
        const row = w.draft().rows.find((each) => each.key === question.row);
        const offered = row.use.pieces.length;
        t.need(row.use.offered === true && row.want !== offered, 'the row is not one with an offer that differs from the file: file ' + row.want + ', offered ' + offered);
        const heading = await k.showRow(question.row);
        const before = f.clean(heading.innerText);
        t.need(before.startsWith(row.want + ' x '), 'the title reads "' + before + '" while the file says ' + row.want + ' and ' + offered + ' are only offered');
        const cells = f.clean(heading.closest('.w-rowblock').querySelector('.w-from').innerText);
        t.need(cells.includes('| ' + row.want), 'the file\'s own cells do not show ' + row.want + ': ' + cells);
        // The offer is accepted (through the page's own way of changing a draft), looked at, and taken back with Undo.
        w.act(question.answers[0].action);
        await t.sleep(300);
        const after = f.clean(document.querySelector('[data-row="' + CSS.escape(question.row) + '"] h3').innerText);
        t.need(after.startsWith(offered + ' x '), 'after "' + question.answers[0].label + '" the title reads "' + after + '"');
        document.getElementById('write-undo').click();
        await t.sleep(300);
        const back = f.clean(document.querySelector('[data-row="' + CSS.escape(question.row) + '"] h3').innerText);
        t.need(back === before, 'Undo did not put the row back: "' + back + '"');
        return { before, after };
      }, { slip: QTY_SLIP }),
      wait: 200,
      shot: 'fixes-14-title-quantity',
    },
    {
      name: '"Choose the part" for a row nothing looks like: the list is headed "Every part of the model"',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const f = await window.__fixKit();
        const w = window.__guide.write;
        // A row with a name nothing in the model looks like (added through the page's own way, and taken back afterwards).
        const before = new Set(w.draft().rows.map((row) => row.key));
        w.act({ type: 'add-row', step: 'fitted', name: 'Qzxv wqjk' });
        await t.sleep(300);
        const added = w.draft().rows.find((row) => !before.has(row.key));
        if (!t.need(!!added && added.match.candidates.length === 0, 'the row added for this has ' + (added?.match.candidates.length ?? 'no') + ' candidates')) return null;
        const heading = await k.showRow(added.key);
        const button = [...heading.closest('.w-rowblock').querySelectorAll('.w-answers button')].find((each) => /^Choose (a|another) part$/.test(each.innerText.trim()));
        await k.press(button.id, 400);
        const headings = [...document.querySelectorAll('#choose-list .pick-heading')].map((each) => f.clean(each.innerText));
        t.need(headings[0] === 'Every part of the model' && !headings.includes('Every other part of the model'), 'with no candidate above it the list is headed ' + JSON.stringify(headings));
        u.keyboard('"Choose the part", no candidates');
        return { headings };
      }),
      wait: 200,
      shot: 'fixes-15-chooser-every-part',
    },
    { name: 'Escape leaves "Choose the part"', key: ['Escape'], wait: 400 },
    {
      name: 'Undo takes the added row away; then "Which ones" for a row that arrives fitted: buttons in a row line up by their tops, and "One by one" does not say "0 mm away" on every row',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const f = await window.__fixKit();
        const w = window.__guide.write;
        t.need(!document.getElementById('choose-card'), 'Escape did not leave "Choose the part"');
        document.getElementById('write-undo').click();
        await t.sleep(300);
        t.need(!w.draft().rows.some((row) => row.name === 'Qzxv wqjk'), 'Undo did not take the added row away');
        const draft = w.draft();
        const question = w.answers().find((each) => each.row !== undefined && draft.fitted.includes(each.row) && each.answers.some((answer) => answer.opens === 'which' && answer.id !== 'in-order'));
        if (!t.need(!!question, 'no row that arrives fitted asks which ones')) return null;
        const heading = await k.showRow(question.row);
        await k.press(heading.id.replace('-title', '-answer-' + (question.answers.findIndex((answer) => answer.opens === 'which') + 1)), 500);
        if (!t.need(!!document.getElementById('which-card'), '"Which ones" did not open')) return null;
        const want = draft.rows.find((row) => row.key === question.row).want;
        // A group that holds another number than the row wants is ticked: "Use these" then has its reason under it, and "Change the row" stands beside it.
        const groups = [...document.querySelectorAll('#which-groups [data-key]')];
        const other = groups.find((row) => row.getAttribute('aria-disabled') !== 'true' && (row.dataset.key.split(':')[1] ?? '').split(',').filter(Boolean).length !== want);
        if (!t.need(!!other, 'no group holds another number of parts than the row wants')) return null;
        other.focus();
        other.click();
        await t.sleep(300);
        const ids = ['which-cancel', 'which-use', 'which-change'];
        const buttons = ids.map((id) => document.getElementById(id));
        if (t.need(buttons.every(t.shown), 'the three buttons at the foot of "Which ones" are not all there: ' + ids.filter((id, n) => !t.shown(buttons[n])).join(', '))) {
          t.need(!!document.getElementById('which-use-why') && t.shown(document.getElementById('which-use-why')), '"Use these" has no reason under it, so the row of buttons proves nothing');
          const tops = buttons.map((button) => Math.round(button.getBoundingClientRect().top * 10) / 10);
          t.need(Math.max(...tops) - Math.min(...tops) <= 1, 'Cancel, "Use these" and "Change the row" do not line up by their tops: ' + tops.join(', '));
        }
        const summary = document.querySelector('#which-one-by-one summary');
        summary.focus();
        summary.click();
        await t.sleep(300);
        const notes = [...document.querySelectorAll('#which-parts [data-key]:not([aria-disabled="true"]) .pick-status')].map((each) => f.clean(each.innerText));
        const away = notes.filter((note) => /\d+ mm away/.test(note));
        // (Measured from the other parts of the card, not from the case, which every part touches: only a part that does touch one of them is 0 mm away.)
        const zero = notes.filter((note) => /(^|[ ,])0 mm away/.test(note));
        const touching = notes.filter((note) => note.includes('touches another part of this card'));
        t.need(zero.length === 0, '"One by one" says "0 mm away" on ' + zero.length + ' of its ' + notes.length + ' rows');
        t.need(notes.length > 1 && touching.length < notes.length / 2 && away.length + touching.length === notes.length, '"One by one": ' + touching.length + ' of ' + notes.length + ' rows touch another part of the card, ' + away.length + ' say how far away they are');
        summary.scrollIntoView({ block: 'start' });
        u.faults('"Which ones", a group ticked that is not what the row wants');
        return { want, ticked: f.clean(other.innerText).slice(0, 50), firstNote: notes[0], rows: notes.length, saysAway: away.length, touching: touching.length, saysZero: zero.length };
      }),
      wait: 200,
      shot: 'fixes-16-which-buttons-level',
    },
    {
      name: 'Cancel leaves "Which ones", from an answer and from "More for this row": the keyboard goes back to the button that opened it; S opens "Steps"',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        await k.press('which-cancel', 400);
        t.need(!document.getElementById('which-card'), 'Cancel did not leave "Which ones"');
        t.need(/^row-\d+-answer-\d+$/.test(u.focusName()), 'after Cancel the keyboard is on ' + u.focusName() + ', not on the answer that opened "Which ones"');
        // The same from "More for this row": the card is drawn again with that section folded, and the keyboard still goes back to the button that opened "Which ones".
        const row = [...document.querySelectorAll('.w-rowblock')].find((block) => {
          const which = block.querySelector('[id$="-which"]');
          return which && which.getAttribute('aria-disabled') !== 'true';
        });
        if (t.need(!!row, 'no row of this card has "Which ones" under "More for this row"')) {
          const p = row.querySelector('h3').id.replace('-title', '');
          row.querySelector('#' + p + '-more > summary').click();
          await t.sleep(200);
          await k.press(p + '-which', 400);
          t.need(!!document.getElementById('which-card'), '"Which ones" did not open from "More for this row"');
          await k.press('which-cancel', 500);
          t.need(u.focusName() === p + '-which', 'after Cancel the keyboard is on ' + u.focusName() + ', not on "Which ones" under "More for this row"');
          t.need(document.getElementById(p + '-more')?.open === true, '"More for this row" is folded again, with the button that has the keyboard inside it');
          u.keyboard('after Cancel, back under "More for this row"');
        }
        await k.goCard(1);
        document.getElementById('card-title').focus();
        k.keep('order', w.draft().steps.map((step) => step.id));
        k.moves = 0;
        return { card: w.state().card };
      }),
      key: ['s'],
      wait: 500,
    },
    {
      name: 'in "Steps": to step 3 by the arrow keys, then Alt+Arrow Down',
      eval: jw(async () => {
        const t = await window.__setup();
        t.need(document.querySelector('dialog[open]')?.id === 'write-outline-dialog', '"Steps" did not open');
        return { rows: document.querySelectorAll('#write-outline-list .pick-row').length };
      }),
      keys: jw(async () => {
        const k = await window.__writeKit();
        const stop = document.querySelector('#write-outline-list [tabindex="0"]');
        return [...k.tabs(document.activeElement, stop), ...k.arrows(Number(stop.dataset.row), 3), 'Alt+ArrowDown'];
      }),
      wait: 400,
    },
  );
  // The step is moved later seven times: each time the row that moved has the keyboard and is inside the list's visible area.
  const moved = jw(async () => {
    const t = await window.__setup();
    const u = await window.__walkUi();
    const k = await window.__writeKit();
    const f = await window.__fixKit();
    const w = window.__guide.write;
    k.moves += 1;
    const want = 'write-outline-list-row-' + (3 + k.moves + 1);
    const active = document.activeElement;
    t.need(active?.id === want, 'after ' + k.moves + ' moves the keyboard is on ' + u.focusName() + ', not on the row of the step that moved (' + want + ')');
    t.need(active?.getAttribute('aria-current') === 'true', 'the row that moved does not have the highlight');
    const fault = f.unseen(active);
    t.need(fault === null, 'after ' + k.moves + ' moves the row that moved is ' + fault);
    const said = w.said().slice(-1)[0] ?? '';
    t.need(new RegExp('^Step ' + (2 + k.moves) + ' is now step ' + (3 + k.moves) + ': ').test(said), 'the page said "' + said + '"');
    const list = document.getElementById('write-outline-list').getBoundingClientRect();
    const row = active.getBoundingClientRect();
    return { moves: k.moves, row: [Math.round(row.top - list.top), Math.round(row.bottom - list.top)], listShows: Math.round(list.height) };
  });
  for (let n = 0; n < 6; n++) run.push({ name: `"Steps": the row that moved is in view (move ${n + 1}); Alt+Arrow Down again`, eval: moved, key: ['Alt+ArrowDown'], wait: 400, ...(n === 1 ? { shot: 'fixes-17-steps-after-move' } : {}) });
  run.push(
    { name: '"Steps": the row that moved is in view (move 7); Alt+Arrow Up seven times puts the step back', eval: moved, key: Array(7).fill('Alt+ArrowUp'), wait: 500 },
    {
      name: '"Steps": the step is back where it was, its row in view with the keyboard; Escape',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const f = await window.__fixKit();
        const w = window.__guide.write;
        t.need(k.same(w.draft().steps.map((step) => step.id), k.kept('order')), 'the steps are not back in their order');
        t.need(u.focusName() === 'write-outline-list-row-4', 'the keyboard is on ' + u.focusName());
        t.need(f.unseen(document.activeElement) === null, 'the row is ' + f.unseen(document.activeElement));
        return { on: u.focusName() };
      }),
      key: ['Escape'],
      wait: 300,
    },
    {
      name: 'every decision of the fixture but one (set-up): the second of two rows that share a part is left, and says the real numbers and who has the other',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const f = await window.__fixKit();
        const w = window.__guide.write;
        // (Undo cannot be used below this point for what was moved above: the moves were put back by keys.)
        let left = null;
        for (const decision of window.__values.decisions) {
          if (decision.type === 'tool-note') continue;
          if (left === null && decision.type === 'pieces') {
            const question = w.answers().find((each) => each.row === decision.row);
            if (question?.code === 'ROW_WHICH' && question.answers[0]?.action && k.same(question.answers[0].action, decision)) {
              left = { decision, question };
              continue;
            }
          }
          const said = w.act(decision);
          t.need(said !== 'Nothing was changed.' && said !== '', 'the decision ' + JSON.stringify(decision).slice(0, 120) + ' changed nothing');
        }
        if (!t.need(left !== null, 'no row of the messy sheet is left with exactly as many parts as it wants once the other rows have theirs')) return null;
        const note = window.__values.decisions.find((each) => each.type === 'tool-note');
        if (note) w.act(note);
        await t.sleep(300);
        const open = w.answers();
        // (The part that row will take is not in any row yet, so the guide still asks about one part the file does not mention: that goes with the row's answer.)
        t.need(open[0]?.row === left.decision.row && open.slice(1).every((each) => each.code === 'PARTS_NOT_MENTIONED'), 'what is open is not just that row: ' + JSON.stringify(open.map((each) => each.code + ' ' + (each.row ?? each.step ?? ''))));
        const draft = w.draft();
        const row = draft.rows.find((each) => each.key === left.decision.row);
        // Who has the others: the row that holds a part of the same sort.
        const other = draft.rows.find((each) => each.key !== row.key && each.use?.as === 'parts' && each.use.kind === row.use.kind && each.use.pieces.length > 0);
        const otherAt = draft.steps.findIndex((step) => step.rows.includes(other?.key));
        const total = other.use.pieces.length + left.decision.pieces.length;
        const taken = other.use.pieces.length;
        const sentence = 'This row needs ' + row.want + ' of the ' + total + ' in the model. ' + (taken === 1 ? 'One is' : taken + ' are') + ' used by "' + other.name + '" in step ' + (otherAt + 1) + ', so ' + left.decision.pieces.length + ' ' + (left.decision.pieces.length === 1 ? 'is' : 'are') + ' left.';
        const question = open[0];
        t.need(question.message === sentence, 'the row asks "' + question.message + '", not "' + sentence + '"');
        t.need(question.answers[0].label === (row.want === 1 ? 'Yes, the one that is left' : 'Yes, the ' + row.want + ' that are left') && question.answers[1]?.opens === 'which', 'its answers are ' + JSON.stringify(question.answers.map((answer) => answer.label)));
        await k.goCard(0);
        document.getElementById('card-title').focus();
        await t.sleep(300);
        t.need(k.text('#write-needs') === 'Next thing that needs you', 'with one thing open the button at the foot reads "' + k.text('#write-needs') + '"');
        k.keep('rev', w.state().rev);
        return { sentence: question.message, answers: question.answers.map((answer) => answer.label) };
      }, { decisions: messyDecisions }),
      // T, Tab, Enter in one batch, sent with no pause.
      key: ['t', 'Tab', 'Enter'],
      gap: 0,
      wait: 600,
    },
    {
      name: 'T, Tab, Enter (no pause) took the one that is left: nothing is open, the guide is the expected one, and the button at the foot now reads "Finish"',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const f = await window.__fixKit();
        const w = window.__guide.write;
        await w.settled();
        t.need(w.questions().length === 0, 'after T, Tab, Enter ' + w.questions().length + ' things are open: ' + JSON.stringify(w.questions().map((each) => each.message)) + '; the keyboard is on ' + u.focusName());
        t.need(w.state().rev === k.kept('rev') + 1, 'the three keys changed the draft ' + (w.state().rev - k.kept('rev')) + ' times');
        const path = w.keyPath().slice(-1)[0];
        t.need(path?.code === 'ROW_WHICH' && path.keys === 3, 'the item took ' + JSON.stringify(path) + ', not 3 presses');
        t.need(/^row-\d+-answer-1$/.test(u.focusName()), 'the keyboard is on ' + u.focusName() + ', not on the answer that was pressed');
        u.keyboard('after T, Tab, Enter on the row that takes what is left');
        t.need(k.same(w.built('final'), JSON.parse(window.__values.expected)), 'the guide the page builds is not the expected guide');
        const button = document.getElementById('write-needs');
        t.need(f.clean(button.innerText) === 'Finish', 'with nothing open the button at the foot reads "' + f.clean(button.innerText) + '"');
        t.need(k.text('#write-state').includes('Ready to save as a guide'), 'the head says "' + k.text('#write-state') + '"');
        return { path, button: f.clean(button.innerText) };
      }, { expected: messyGuide }),
    },
    {
      name: 'the case now arrives fitted, and every part touches the case: "One by one" for a row of that card measures from its other parts, and does not say "0 mm away" on row after row',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const f = await window.__fixKit();
        const w = window.__guide.write;
        await k.goCard(0);
        const row = [...document.querySelectorAll('.w-rowblock')].find((block) => {
          const which = block.querySelector('[id$="-which"]');
          return which && which.getAttribute('aria-disabled') !== 'true';
        });
        if (!t.need(!!row, 'no row that arrives fitted has "Which ones" under "More for this row"')) return null;
        const p = row.querySelector('h3').id.replace('-title', '');
        row.querySelector('#' + p + '-more > summary').click();
        await t.sleep(200);
        await k.press(p + '-which', 500);
        if (!t.need(!!document.getElementById('which-card'), '"Which ones" did not open')) return null;
        const section = document.getElementById('which-one-by-one');
        if (!section.open) {
          section.querySelector('summary').focus();
          section.querySelector('summary').click();
          await t.sleep(300);
        }
        const notes = [...document.querySelectorAll('#which-parts [data-key]:not([aria-disabled="true"]) .pick-status')].map((each) => f.clean(each.innerText));
        const away = notes.filter((note) => /\d+ mm away/.test(note));
        const zero = notes.filter((note) => /(^|[ ,])0 mm away/.test(note));
        const touching = notes.filter((note) => note.includes('touches another part of this card'));
        t.need(zero.length === 0, 'with the case on the card, "One by one" says "0 mm away" on ' + zero.length + ' of its ' + notes.length + ' rows');
        t.need(notes.length > 1 && touching.length < notes.length / 2, 'with the case on the card, ' + touching.length + ' of the ' + notes.length + ' rows of "One by one" are said to touch another part of the card');
        await k.press('which-cancel', 500);
        t.need(u.focusName() === p + '-which', 'after Cancel the keyboard is on ' + u.focusName());
        return { row: f.clean(row.querySelector('h3').innerText).slice(0, 40), rows: notes.length, saysAway: away.length, touching: touching.length, saysZero: zero.length, first: notes[0] };
      }),
      keys: jw(async () => {
        const k = await window.__writeKit();
        return [...k.to('write-needs'), 'Enter'];
      }),
      wait: 500,
    },
    {
      name: 'Enter on that button opened "Finish", ready to save',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        t.need(document.querySelector('dialog[open]')?.id === 'write-finish-dialog', 'the button at the foot did not open "Finish": ' + (document.querySelector('dialog[open]')?.id ?? 'no dialog'));
        t.need(document.getElementById('finish-save-guide')?.getAttribute('aria-disabled') !== 'true', '"Save the finished guide" is unavailable');
        u.faults('"Finish" from the button at the foot');
        u.keyboard('"Finish" from the button at the foot');
        return { summary: k.text('#finish-summary').slice(0, 60) };
      }),
      wait: 200,
      shot: 'fixes-18-foot-button-finish',
    },
    { name: 'Escape closes "Finish"', key: ['Escape'], wait: 300 },
    {
      name: 'the keyboard is back on the button at the foot; Tab to "More", Enter',
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        t.need(u.focusName() === 'write-needs', 'after Escape the keyboard is on ' + u.focusName());
        return { on: u.focusName() };
      }),
      keys: jw(async () => {
        const k = await window.__writeKit();
        return [...k.to('write-more'), 'Enter'];
      }),
      wait: 500,
    },
    {
      name: '"More": Tab to "Back to the model", Enter',
      eval: jw(async () => {
        const t = await window.__setup();
        t.need(document.querySelector('dialog[open]')?.id === 'write-more-dialog', '"More" did not open');
        return { leave: document.getElementById('write-leave')?.innerText.trim() };
      }),
      keys: jw(async () => {
        const k = await window.__writeKit();
        return [...k.to('write-leave'), 'Enter'];
      }),
      wait: 1200,
    },
  );
  // After the mode was left: where the keyboard is, and what the page said.
  const leftMode = (how) =>
    jw(async () => {
      const t = await window.__setup();
      const u = await window.__walkUi();
      const k = await window.__writeKit();
      const w = window.__guide.write;
      const how = window.__values.how;
      await k.wait(() => w.screen() === 'off' && document.documentElement.dataset.mode === 'look', '"Look around" after ' + how);
      await t.settle(8000, 500);
      t.need(location.hash === '#/g/' + t.picks.guide, 'after ' + how + ' the address is ' + location.hash);
      t.need(!document.querySelector('dialog[open]'), 'after ' + how + ' a dialog is still open');
      t.need(u.focusName() === 'write-open', 'after ' + how + ' the keyboard is on ' + u.focusName() + ', not on the button that leads back in');
      u.keyboard('after ' + how);
      const said = (document.getElementById('guide-live')?.textContent ?? '').trim();
      t.need(said === 'Look around.', 'after ' + how + ' the page said "' + said + '"');
      return { on: u.focusName(), said };
    }, { how });
  run.push(
    { name: 'left by "Back to the model": the keyboard is on the way back in, and the page said "Look around"; Enter goes in again', eval: leftMode('"Back to the model"'), key: ['Enter'], wait: 1200, shot: 'fixes-19-left-by-button' },
    {
      name: 'in "Write the steps" again (the draft is still there); the browser\'s Back button',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        await k.wait(() => w.screen() === 'review' || w.screen() === 'start', '"Write the steps" again');
        await t.settle(8000, 500);
        const screen = w.screen();
        // (Only from inside the mode: the Back button would otherwise leave the site.)
        if (t.need(location.hash === '#/g/' + t.picks.guide + '/write', 'the address is ' + location.hash + ', not that of "Write the steps"')) history.back();
        return { screen };
      }),
      wait: 1200,
    },
    { name: 'left by the browser\'s Back button: the keyboard is on the way back in, and the page said "Look around"; Enter goes in again', eval: leftMode('the browser\'s Back button'), key: ['Enter'], wait: 1200 },
    {
      name: 'in "Write the steps" once more; "More" is opened, and then the browser\'s Back button',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        if (!(await k.wait(() => w.screen() === 'review' || w.screen() === 'start', '"Write the steps" once more'))) return null;
        await t.settle(8000, 500);
        const opener = document.getElementById('write-more') ?? document.getElementById('write-menu');
        if (!t.need(!!opener, 'there is no "More" to open on ' + w.screen())) return null;
        await k.press(opener.id, 500);
        t.need(document.querySelector('dialog[open]')?.id === 'write-more-dialog', '"More" did not open');
        if (t.need(location.hash === '#/g/' + t.picks.guide + '/write', 'the address is ' + location.hash + ', not that of "Write the steps"')) history.back();
        return { screen: w.screen() };
      }),
      wait: 1200,
    },
    { name: 'left by the browser\'s Back button with "More" open: the dialog is closed, the keyboard is on the way back in, and the page said "Look around"', eval: leftMode('the browser\'s Back button with "More" open') },
    { name: 'verdict', eval: js(verdict) },
  );

  // ============================================================================================
  // The end of write-keys: T, Tab, Enter in one batch
  // ============================================================================================
  const confirmations = procedureDecisions.filter((each) => each.type === 'confirm-step').length;
  const ROUNDS = 3;
  const fastKeys = [
    ...fresh('?q=low#/g/GUIDE/write', 'T, Tab, Enter in one batch: a fresh visit, straight into "Write the steps"'),
    ready,
    { name: 'T, Tab, Enter in one batch: the harness puts procedure-clean.docx into the file control', files: { selector: '#write-file', paths: [file('procedure-clean.docx')] }, wait: 700 },
    {
      name: 'T, Tab, Enter in one batch: "Continue"; every decision of the fixture but the confirmations is made (set-up); what is left open is the confirmations, one answer each',
      eval: jw(async () => {
        const t = await window.__setup();
        const k = await window.__writeKit();
        const f = await window.__fixKit();
        const w = window.__guide.write;
        await f.toReview();
        k.decide(window.__values.decisions.filter((each) => each.type !== 'confirm-step'));
        await t.sleep(300);
        const open = w.answers();
        t.need(open.length === window.__values.confirmations && open.every((each) => each.code === 'STEP_READ' && each.answers.length === 1), 'what is open is not the ' + window.__values.confirmations + ' confirmations: ' + JSON.stringify(open.map((each) => each.code)));
        // Where the keyboard is as each key goes down (for the log of a batch that did not settle its item).
        k.trace = [];
        window.addEventListener('keydown', (event) => k.trace.push(event.key + '>' + (document.activeElement === document.body ? 'BODY' : document.activeElement?.id || document.activeElement?.tagName)), true);
        k.fast = { round: 1, settled: 0, failed: [], before: open.length, gap: null, paths: w.keyPath().length };
        await k.goCard(0);
        document.getElementById('card-title').focus();
        await t.sleep(300);
        return { open: open.length };
      }, { decisions: procedureDecisions, confirmations }),
    },
  ];
  let sent = 0;
  for (let round = 1; round <= ROUNDS; round++) {
    for (let n = 0; n < confirmations; n++) {
      const gap = GAPS[sent++ % GAPS.length];
      // (Its eval looks at what the batch before it did; then the three keys go out in one batch.)
      fastKeys.push({ name: `T, Tab, Enter in one batch, round ${round}, confirmation ${n + 1} of ${confirmations}: sent ${gap} ms apart`, eval: batchEval(gap), key: ['t', 'Tab', 'Enter'], gap, wait: 260 });
    }
    fastKeys.push({
      name: `T, Tab, Enter in one batch, round ${round}: ${confirmations} of ${confirmations} settled, three presses each${round < ROUNDS ? '; the confirmations are taken back (set-up) for the next round' : ''}`,
      eval: jw(async () => {
        const t = await window.__setup();
        const u = await window.__walkUi();
        const k = await window.__writeKit();
        const w = window.__guide.write;
        const fast = k.fast;
        const want = window.__values.confirmations;
        const open = w.questions().length;
        if (open === fast.before - 1) fast.settled += 1;
        else t.need(false, 'round ' + fast.round + ': the last batch (' + fast.gap + ' ms apart) did not settle its confirmation; the keys found the keyboard on ' + k.trace.slice(-3).join(', '));
        t.need(fast.settled === want && open === 0, 'round ' + fast.round + ': ' + fast.settled + ' of ' + want + ' confirmations were settled by T, Tab, Enter in one batch; ' + open + ' still open');
        const paths = w.keyPath().slice(fast.paths);
        t.need(paths.length === fast.settled && paths.every((path) => path.code === 'STEP_READ' && path.keys === 3), 'round ' + fast.round + ': the presses counted between T and the answer are ' + JSON.stringify(paths.map((path) => path.keys)));
        u.keyboard('round ' + fast.round + ', after the last batch');
        const out = { round: fast.round, settled: fast.settled, of: want, failed: fast.failed };
        if (window.__values.again) {
          // The confirmations are taken back through the page's own way of changing a draft, the last first, and the keyboard put on the first card.
          for (const step of [...w.draft().steps].reverse()) w.act({ type: 'confirm-step', step: step.id, value: false });
          await t.sleep(300);
          t.need(w.questions().length === want, 'taking the confirmations back left ' + w.questions().length + ' open');
          await k.goCard(0);
          document.getElementById('card-title').focus();
          await t.sleep(300);
          k.fast = { round: fast.round + 1, settled: 0, failed: [], before: w.questions().length, gap: null, paths: w.keyPath().length };
        }
        return out;
      }, { confirmations, again: round < ROUNDS }),
    });
  }
  /** What the batch before did (looked at before the next is sent), and the pause the next one is sent with. */
  function batchEval(gap) {
    return jw(async () => {
      const t = await window.__setup();
      const u = await window.__walkUi();
      const k = await window.__writeKit();
      const w = window.__guide.write;
      const fast = k.fast;
      if (fast.gap !== null) {
        const open = w.questions().length;
        const label = 'round ' + fast.round + ': T, Tab, Enter sent ' + fast.gap + ' ms apart';
        if (open === fast.before - 1) fast.settled += 1;
        else {
          fast.failed.push(label + ' (' + k.trace.slice(-3).join(', ') + ')');
          t.need(false, label + ' did not settle its confirmation: ' + open + ' open after it, ' + fast.before + ' before; the keys found the keyboard on ' + k.trace.slice(-3).join(', '));
        }
        u.keyboard(label);
        t.need(location.hash === '#/g/' + t.picks.guide + '/write', label + ': the address is ' + location.hash);
        fast.before = open;
      }
      fast.gap = window.__values.gap;
      return { round: fast.round, settled: fast.settled, open: fast.before, nextGap: fast.gap, on: u.focusName() };
    }, { gap });
  }

  return { 'write-fixes': run, fastKeys };
}
