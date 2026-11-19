// Writes the step lists for the screenshot checks of the viewer (tools/shot.mjs runs them).
//
// HOW TO RUN (one at a time; this PC is unstable under sustained load)
//
//   npm run build                                   the checks run against the built site in dist
//   node tools/shots/run.mjs wide  <outDir>         960 x 540: the blow-up, selection, keyboard, tiers, the three looks
//   node tools/shots/run.mjs mid   <outDir>         768 x 900, then other widths from 320 to 1280: the dock always fits; then
//                                                   1280 x 720: the card of every part shows whole (the same check the wide run
//                                                   makes at 960 x 540; it is here because the wide run has no time to spare)
//   node tools/shots/run.mjs phone <outDir>         375 x 812: the phone layout from a cold load
//   node tools/shots/run.mjs looks <outDir>         960 x 540, high tier: only the framing, floor words, dashed lines and
//                                                   the three looks (the last part of "wide"), for a quick look at the pictures:
//                                                   the camera on the way up the slider (it never comes closer again), parts that
//                                                   are hard to see (the ends and the middle of a row, a part inside the closed
//                                                   machine), a screw lifted off with its lid, the view from straight above, then
//                                                   the same at 375 x 812 and the blown-apart view at 768 x 900
//   node tools/shots/run.mjs big   <outDir>         640 x 360: script time for one blow-up pose on the stand-in copied 20
//                                                   times (2,860 parts), a reported figure with a generous ceiling. The
//                                                   20-copy guide is written into a copy of the built site inside <outDir>
//                                                   (never into the repository), and that copy is what gets served.
//   node tools/shots/run.mjs walk-pose <outDir>     960 x 540, low tier: building step by step, driven through window.__guide.walk
//                                                   alone: every step of the guide at t = 0, 0.5 and 1 (what is drawn must be the
//                                                   pose the rule gives), one step played, step 7 reached three ways, and back to
//                                                   "Look around". Long: run it in batches of 6 with --from N --count 6.
//   node tools/shots/run.mjs walk-ui <outDir>       960 x 540, low tier: the step-by-step player by its own controls: the way in, a warning
//                                                   before anything moves, the whole guide by real key presses alone (Enter on Next, then
//                                                   the N key), the lists, "Show where it goes" in two actions. Long: batches of 6.
//   node tools/shots/run.mjs walk-links <outDir>    960 x 540: a link to a step, a link out of range, the code under "Share this step",
//                                                   resuming through "Continue", reduced motion
//   node tools/shots/run.mjs walk-phone <outDir>    375 x 812, then 812 x 375, 667 x 375, 700 x 490, 480 x 270, 768 x 900, 1280 x 720 and
//                                                   960 x 540: the card under the picture; no control ever outside the window, under a
//                                                   panel or smaller than 44 px
//   node tools/shots/run.mjs walk-faults <outDir>   960 x 540: a guide.json with one fault, and one cut short part of the way through, each
//                                                   in a scratch copy of the built site inside <outDir> (never in the repository): the model
//                                                   opens to look around, nothing leads into the steps, and "Guide check" says why
//   node tools/shots/run.mjs walk-cost <outDir>     640 x 360: script time for one frame of a step on the stand-in and on the
//                                                   stand-in copied 20 times (the same scratch copy as "big", with a guide.json)
//   node tools/shots/run.mjs walk-pictures <outDir> 960 x 540, low tier: the contact sheet. Every step at t = 0 and t = 1 (what the picture
//                                                   must show: the pieces in view, their seats in plain sight, the see-through copy,
//                                                   the dashed outline, numbers, A and B, "Here"), some steps in Blueprint and Night
//                                                   Lab, then every step on a phone (375 x 812). Long: batches of 12 (--from N --count 12).
//   node tools/shots/run.mjs walk-routes <outDir>   960 x 540: one step reached by Next, by Back, from the Steps list, by a cold link
//                                                   and by "Continue": the same pose, viewpoint and faded parts; the same for a step
//                                                   held by a warning, for one played after confirming, and with reduced motion
//   node tools/shots/run.mjs walk-big <outDir>      640 x 360: "walk-cost" with every mark of the picture on, and whether any piece
//                                                   passes through a fitted part on its way in (tools/shots/walk-pictures.mjs)
//   node tools/shots/run.mjs write-keys <outDir>    960 x 540, low tier: "Write the steps" by real key presses alone, from the way in to the
//                                                   saved guide, on the messy step spreadsheet of the fixtures (tools/shots/write-steps.mjs).
//                                                   Long: it can be run in batches (--from N --count M); steps before N are replayed.
//   node tools/shots/run.mjs write-wide <outDir>    960 x 540: a still of every state of "Write the steps", each with the texts it must show
//   node tools/shots/run.mjs write-draft <outDir>   960 x 540: a draft kept in the browser comes back after a reload, is saved as a file, deleted
//                                                   and opened again; a draft changed by another page; a browser that keeps nothing (idb=off)
//   node tools/shots/run.mjs write-preview <outDir> 960 x 540: a draft in the real player under the band that says it is a draft
//   node tools/shots/run.mjs write-fixes <outDir>   960 x 540 (some steps at 375 x 812 and 960 x 720): the keys and the layout of "Write the
//                                                   steps", promise by promise (tools/shots/write-fixes.mjs says which)
//   node tools/shots/run.mjs write-second <outDir>  960 x 540 (some steps at 375 x 812 and 960 x 720): what the second check of "Write the
//                                                   steps" still found, promise by promise (tools/shots/write-second.mjs says which)
//   node tools/shots/run.mjs write-third <outDir>   960 x 540 (some steps at 320 x 568, 812 x 375 and 375 x 812): what the third check of
//                                                   "Write the steps" still found (tools/shots/write-third.mjs says which)
//   node tools/shots/run.mjs write-fourth <outDir>  960 x 540 (some steps at 320 x 568): what the fourth check of "Write the steps" still
//                                                   found (tools/shots/write-fourth.mjs says which); and its second half, the picture:
//   node tools/shots/run.mjs write-fourth-picture <outDir>
//   node tools/shots/run.mjs write-fifth <outDir>   960 x 540: what the fifth check of "Write the steps" still found (tools/shots/write-fifth.mjs
//                                                   says which): the two sorts of torque question, by real keys to a saved guide; and
//   node tools/shots/run.mjs write-fifth-small <outDir>   its second half: short cards (812 x 375, 320 x 568), a card with nothing to mark, a step spreadsheet
//   node tools/shots/run.mjs write-sixth <outDir>   960 x 540: what the fifth check found on the screens (tools/shots/write-sixth.mjs says which):
//                                                   the two question cards by their sort, the safe answer first, what will be written in view; and
//   node tools/shots/run.mjs write-sixth-small <outDir>   after every answer at 320 x 568 and 812 x 375 the card's title and the newest line are in view
//   node tools/shots/run.mjs write-sixth-stills <outDir>  the stills of the sixth round for the check of the design
//   node tools/shots/run.mjs write-stills-torque <outDir>  the stills of the torque questions the design is judged by, of the fourth and the fifth
//                                                   round (a run beside write-stills, which with them took more time than one run may)
//   node tools/shots/run.mjs write-inputs | write-picture | write-phone | write-big | write-private | write-faults |
//                            write-stills | write-marks <outDir>
//                                                   the other runs of "Write the steps": every input file, the picture beside the
//                                                   review, a phone, a big model, the network switched off, a draft where a guide
//                                                   should be, and the stills (the header of tools/shots/write-more.mjs says what each holds)
//   node tools/shots/run.mjs own-lines <outDir>     960 x 540 and 320 x 568: the two heatsinks read as two pieces (their own lines,
//                                                   two seat frames, a line between them in the picture) in three looks, the
//                                                   memory modules as before, the print page, and "Write the steps": no two
//                                                   marks lie on one another (tools/shots/own-lines.mjs)
//   node tools/shots/run.mjs m7-touch <outDir>     a touch screen with a home bar at 390 x 844, 320 x 568, 844 x 390 and 768 x 1024: every
//                                                   control of every screen (dialogs and the print page too) 44 px, in the window, clear of the home bar
//   node tools/shots/run.mjs m7-keys <outDir>       960 x 540: the whole player and the print page by real keys alone; the keyboard always in view
//   node tools/shots/run.mjs m7-scan <outDir>       960 x 540 and 390 x 844, three looks: the accessibility scan (tools/shots/scan.mjs)
//   node tools/shots/run.mjs m7-print <outDir>      960 x 540: the print page: every picture drawn, none blank, every step; on screen and as printed
//                                                   (tools/shots/m7-steps.mjs says what each of the four holds)
//
// <outDir> is any folder outside the repository (screenshots, the step list and a _progress.json
// land there). run.mjs writes the step list itself, starts the preview server on port 8841, runs
// tools/shot.mjs once and always stops the server again. Exit code 0 means every check passed.
// To only write the lists without running anything:
//
//   node tools/shots/make-steps.mjs <outDir>        writes steps-wide.json, steps-mid.json, steps-phone.json, steps-looks.json, steps-big.json,
//                                                   steps-walk-pose.json, steps-walk-cost.json, steps-walk-ui.json, steps-walk-links.json,
//                                                   steps-walk-phone.json, steps-walk-faults.json, steps-walk-pictures.json, steps-walk-routes.json,
//                                                   steps-walk-big.json
//
// WHERE THE EXPECTED VALUES COME FROM
//
// Nothing here is a coordinate or a count typed in by hand. The parts the steps select are picked
// by rule from public/guides/standin-4u/parts.json when the list is written (a lid screw: the
// fastener that travels furthest; a part hidden inside: the CPU; a part of a unit; the lid), and
// every expected value is worked out in the page from the parts.json the site serves (where a part
// must be at full blow-up, how many dashed lines there must be, where the where-drawing must put
// its mark) or from what the page itself reports (the free area, the camera's whole-model view,
// the box the model takes up on the canvas, whether a part stands in front of a floor word).
// So a guide that was converted again, or a camera angle that was retuned, does not break the
// list; a real regression does.
//
// Each step's check adds a plain sentence to a list of problems (kept across reloads); the last
// step of each run fails the run when the list is not empty, and prints every sentence. A check
// that could not be made (a slowed-down load that still landed too early) is not a problem: it is
// listed as "not checked" by the last step, and the run still passes.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { walkPictureRuns } from './walk-pictures.mjs';
import { walkPlayerRuns, walkUi } from './walk-steps.mjs';
import { DRAFT_GUIDE } from './write-more.mjs';
import { writeRuns } from './write-steps.mjs';
import { m7Runs } from './m7-steps.mjs';

const projectDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const GUIDE = 'standin-4u';

/** The runs: the window each one starts at and the file its steps are written to. */
export const RUNS = {
  wide: { size: '960x540', file: 'steps-wide.json' },
  mid: { size: '768x900', file: 'steps-mid.json' },
  phone: { size: '375x812', file: 'steps-phone.json' },
  looks: { size: '960x540', file: 'steps-looks.json' },
  big: { size: '640x360', file: 'steps-big.json', big: true },
  'walk-pose': { size: '960x540', file: 'steps-walk-pose.json' },
  'walk-cost': { size: '640x360', file: 'steps-walk-cost.json', big: true },
  'walk-ui': { size: '960x540', file: 'steps-walk-ui.json' },
  'walk-links': { size: '960x540', file: 'steps-walk-links.json' },
  'walk-phone': { size: '375x812', file: 'steps-walk-phone.json' },
  'walk-faults': { size: '960x540', file: 'steps-walk-faults.json', faulty: true },
  'walk-pictures': { size: '960x540', file: 'steps-walk-pictures.json' },
  'walk-routes': { size: '960x540', file: 'steps-walk-routes.json' },
  'walk-big': { size: '640x360', file: 'steps-walk-big.json', big: true },
  // "Write the steps" (tools/shots/write-steps.mjs).
  'write-keys': { size: '960x540', file: 'steps-write-keys.json' },
  'write-wide': { size: '960x540', file: 'steps-write-wide.json' },
  'write-draft': { size: '960x540', file: 'steps-write-draft.json' },
  'write-preview': { size: '960x540', file: 'steps-write-preview.json' },
  // (tools/shots/write-fixes.mjs)
  'write-fixes': { size: '960x540', file: 'steps-write-fixes.json' },
  // (tools/shots/write-second.mjs)
  'write-second': { size: '960x540', file: 'steps-write-second.json' },
  // (tools/shots/write-third.mjs)
  'write-third': { size: '960x540', file: 'steps-write-third.json' },
  // (tools/shots/write-fourth.mjs)
  'write-fourth': { size: '960x540', file: 'steps-write-fourth.json' },
  'write-fourth-picture': { size: '960x540', file: 'steps-write-fourth-picture.json' },
  // (tools/shots/write-fifth.mjs)
  'write-fifth': { size: '960x540', file: 'steps-write-fifth.json' },
  'write-fifth-small': { size: '960x540', file: 'steps-write-fifth-small.json' },
  'write-stills-torque': { size: '960x540', file: 'steps-write-stills-torque.json' },
  // (tools/shots/write-sixth.mjs)
  'write-sixth': { size: '960x540', file: 'steps-write-sixth.json' },
  'write-sixth-small': { size: '960x540', file: 'steps-write-sixth-small.json' },
  'write-sixth-stills': { size: '960x540', file: 'steps-write-sixth-stills.json' },
  // (tools/shots/write-more.mjs)
  'write-inputs': { size: '960x540', file: 'steps-write-inputs.json' },
  'write-picture': { size: '960x540', file: 'steps-write-picture.json' },
  'write-phone': { size: '960x540', file: 'steps-write-phone.json' },
  'write-big': { size: '960x540', file: 'steps-write-big.json', big: true },
  'write-private': { size: '960x540', file: 'steps-write-private.json' },
  'write-faults': { size: '960x540', file: 'steps-write-faults.json', faulty: true },
  'write-stills': { size: '960x540', file: 'steps-write-stills.json' },
  'write-marks': { size: '960x540', file: 'steps-write-marks.json' },
  // Two pieces side by side read as two; marks never lie on one another (tools/shots/own-lines.mjs).
  'own-lines': { size: '960x540', file: 'steps-own-lines.json' },
  // M7: touch layout, keys only, the accessibility scan, the print page (tools/shots/m7-steps.mjs).
  'm7-touch': { size: '390x844', file: 'steps-m7-touch.json' },
  'm7-keys': { size: '960x540', file: 'steps-m7-keys.json' },
  'm7-scan': { size: '960x540', file: 'steps-m7-scan.json' },
  'm7-print': { size: '960x540', file: 'steps-m7-print.json' },
};

/**
 * The guides of the "walk-faults" run, written into a scratch copy of the built site: the stand-in
 * with one fault in its guide.json (`broken`: a field called `field` on step `step`, counted
 * from 0, which the checker must fail in one sentence), and the stand-in with its guide.json cut
 * short part of the way through (`cut`).
 */
export const FAULTY = { broken: 'standin-fault', cut: 'standin-cut', step: 1, field: 'torqe' };
/** The guide of the "big" run: the stand-in copied this many times, in rows of `columns`. */
export const BIG = { guide: 'standin-x20', copies: 20, columns: 5 };
/**
 * The most script time one blow-up pose may take in the "big" run, in milliseconds, and one look at
 * what is in the way of a selected part. Generous on purpose (several times what this PC measures,
 * see the run's log): they are there to catch work that grows with the part count coming back, as
 * it did once (5.96 and 2.06 ms a pose on 2,860 parts), not to time a machine.
 */
const BIG_CEILING = { holdingMs: 1.5, freeMs: 1, castMs: 20 };
const SMALL_CEILING = { holdingMs: 0.5, freeMs: 0.3, castMs: 10 };

/**
 * The late-load steps slow the download so that the viewer's script arrives about LATE_SCRIPT_MS
 * after the page started to load. The model then starts to come down the slow line, and arrives
 * as soon as the limit is lifted (measured: on screen 0.06 s after the lift). So the lift decides
 * when the model lands:
 *   LATE_SHORT_MS   it lands at about 8.8 s, when only a shortened blow-up still fits inside 10 s
 *   LATE_NONE_MS    it lands at about 9.4 s, when nothing fits: the model must be shown blown apart at once
 *
 * On a quicker or busier machine the script can get through the slow line early, and the model
 * with it, before the limit is lifted: the load then lands too early to check its case. That is
 * not a fault of the viewer, so the step does not fail. It is tried once more on a line slowed to
 * LATE_RETRY_SHARE of the speed, on which nothing can arrive before the lift. The script then
 * still has to arrive and start after the lift, so the model lands later after it (measured: 0.7 to
 * 0.9 s on this PC); the second try therefore lets go LATE_RETRY_EARLIER_MS sooner. If that load lands
 * too early as well, the case is reported as "not checked". So is a load meant to get a shortened
 * blow-up that lands so late that nothing is played at all: the viewer did the right thing, but the
 * shortened blow-up was never seen, and the run must not say it was.
 */
const LATE_SCRIPT_MS = 7300;
const LATE_RETRY_SHARE = 0.5;
const LATE_RETRY_EARLIER_MS = 800;
const LATE_SHORT_MS = 8700;
const LATE_NONE_MS = 9350;

// ---------------------------------------------------------------------------------------------
// Helpers installed in the page (again after every reload). Problems found by a step are kept in
// sessionStorage so they survive a reload.
// ---------------------------------------------------------------------------------------------
const setup = async () => {
  if (window.__t) return window.__t;
  const g = window.__guide;
  const t = { picks: window.__picks };
  t.sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  t.problems = () => JSON.parse(sessionStorage.getItem('shotProblems') || '[]');
  t.need = (ok, message) => {
    if (!ok) sessionStorage.setItem('shotProblems', JSON.stringify([...t.problems(), message]));
    return !!ok;
  };
  // Nothing may be drawn while nothing is happening.
  t.idle = async (label, ms = 1500) => {
    const before = g.frames();
    await t.sleep(ms);
    const drawn = g.frames() - before;
    t.need(drawn === 0, label + ': ' + drawn + ' frame(s) drawn in ' + ms + ' ms while nothing was happening');
    return drawn;
  };
  // Waits until nothing has been drawn for `quiet` ms (or gives up after `max`).
  t.settle = async (max = 8000, quiet = 500) => {
    const start = performance.now();
    let last = g.frames();
    let since = performance.now();
    while (performance.now() - start < max) {
      await t.sleep(100);
      const now = g.frames();
      if (now !== last) {
        last = now;
        since = performance.now();
      } else if (performance.now() - since >= quiet) return true;
    }
    return false;
  };
  t.round = (n) => Math.round(n * 10) / 10;
  t.rect = (selector) => {
    const element = typeof selector === 'string' ? document.querySelector(selector) : selector;
    if (!element) return null;
    const r = element.getBoundingClientRect();
    return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
  };
  t.shown = (element) => !!element && element.getClientRects().length > 0 && element.getBoundingClientRect().width > 0;
  t.button = (label, within = document) => [...within.querySelectorAll('button')].find((b) => b.innerText.trim().startsWith(label) && t.shown(b)) ?? null;
  t.centre = (element) => {
    const r = element.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };
  // What the page shows at a point: 'stage' for the 3D view, else the class of the panel on top.
  t.at = (p) => {
    const element = document.elementFromPoint(p.x, p.y);
    return element ? element.id || element.closest('[class]')?.className || element.tagName : null;
  };
  t.ring = () => {
    const marker = document.querySelector('.marker');
    const circle = document.querySelector('.marker-ring');
    if (!marker || marker.hidden || !circle) return null;
    return { cx: +circle.getAttribute('cx'), cy: +circle.getAttribute('cy'), r: +circle.getAttribute('r'), kind: marker.dataset.kind, label: document.querySelector('.marker-label')?.innerText };
  };
  // The part of the window no panel covers, as the camera has been told.
  t.free = () => {
    const i = g.insets();
    return { left: i.left, top: i.top, right: innerWidth - i.right, bottom: innerHeight - i.bottom };
  };
  t.freeShare = () => {
    const f = t.free();
    return ((f.right - f.left) * (f.bottom - f.top)) / (innerWidth * innerHeight);
  };
  t.inFree = (p) => {
    const f = t.free();
    return p.x >= f.left && p.x <= f.right && p.y >= f.top && p.y <= f.bottom;
  };
  // "Build it step by step": while a number of the step stays behind a part that is already fitted (its mark is the
  // fainter one with a dashed edge), a short note on the picture itself says so beside a copy of that mark. The card's
  // line "In the picture" is often below what the card shows when the step comes on screen, and a dashed number with
  // no words about it in sight is a riddle. `blocked`: the numbers that have a fitted part in front of their hole, as
  // the viewer was asked (not as the page says). The note names exactly those; it is a page element in the window,
  // in the part of it no panel covers and with nothing of the page over it; it lies over no mark (a number with its
  // ring, a cable end) and not over the tag that says which way the front is; its copies of the marks are drawn as
  // the marks are (a dashed edge, fainter). With no such number there is no note. Returns what the note says and where.
  // In a narrow picture (the part of the window no panel covers is under 340 px wide: a small phone) the note may take
  // its short form where the full words find no room: the same copies of the marks and the one word "behind". Nowhere else.
  t.behindNote = (label, blocked) => {
    const note = document.querySelector('.behind-note');
    const shown = !!note && !note.hidden && note.getClientRects().length > 0;
    if (blocked.length === 0) {
      t.need(!shown, label + ': no number stays behind a fitted part, and the picture has a note about one: "' + (note ? note.innerText.replace(/\s+/g, ' ').trim() : '') + '"');
      return 'no note';
    }
    if (!t.need(shown, label + ' (' + innerWidth + ' x ' + innerHeight + '): number(s) ' + blocked.join(', ') + ' are drawn fainter with a dashed edge, and no note on the picture says why (the card\'s line may be out of view)')) return 'missing';
    const r = note.getBoundingClientRect();
    const at = label + ' (' + innerWidth + ' x ' + innerHeight + '): the note at ' + [r.left, r.top, r.right, r.bottom].map(Math.round).join(', ');
    const copies = [...note.querySelectorAll('.behind-note-mark')];
    const words = (note.querySelector('.behind-note-words') || { textContent: '' }).textContent.trim();
    t.need(JSON.stringify(copies.map((copy) => Number(copy.textContent.trim()))) === JSON.stringify(blocked), at + ' shows the number(s) ' + copies.map((copy) => copy.textContent.trim()).join(', ') + '; behind a fitted part are ' + blocked.join(', '));
    const short = note.dataset.short === '1';
    const room = t.free();
    if (short) t.need(room.right - room.left < 340, at + ' is the short form ("' + words + '") in a picture ' + Math.round(room.right - room.left) + ' px wide: the short form is for a narrow picture only');
    t.need(words === (short ? 'behind' : blocked.length === 1 ? 'is behind another part' : 'are behind other parts'), at + ' says "' + words + '"' + (short ? ' in its short form' : ''));
    for (const copy of copies) {
      const style = getComputedStyle(copy);
      t.need(style.borderTopStyle === 'dashed' && parseFloat(style.opacity) < 0.99, at + ': its copy of the mark of number ' + copy.textContent.trim() + ' is drawn ' + style.borderTopStyle + ' at strength ' + style.opacity + ', not as the mark on the picture is');
    }
    t.need(parseFloat(getComputedStyle(note).fontSize) >= 12, at + ' has letters ' + getComputedStyle(note).fontSize + ' tall');
    // In the window, in the part of it no panel covers, and nothing of the page lies over it (the 3D view is what is under it).
    const f = t.free();
    t.need(r.left >= f.left - 0.5 && r.top >= f.top - 0.5 && r.right <= f.right + 0.5 && r.bottom <= f.bottom + 0.5, at + ' is not inside the part of the window no panel covers (' + [f.left, f.top, f.right, f.bottom].map(Math.round).join(', ') + ')');
    for (const [x, y] of [[r.left + 1, r.top + 1], [r.right - 1, r.top + 1], [r.left + 1, r.bottom - 1], [r.right - 1, r.bottom - 1], [r.left + r.width / 2, r.top + r.height / 2]]) {
      const top = document.elementFromPoint(x, y);
      t.need(!!top && top.id === 'stage', at + ' is under ' + (top ? top.id || String(top.className).split(' ')[0] || top.tagName : 'nothing') + ' at ' + Math.round(x) + ',' + Math.round(y));
    }
    // Over no mark, counted with the ring round it (the spread of its box shadow) and the dot on its spot; and not over the tag.
    const ringOf = (element) => {
      const shadow = getComputedStyle(element).boxShadow;
      const lengths = shadow && shadow !== 'none' ? (shadow.replace(/rgba?\([^)]*\)|color\([^)]*\)|#[0-9a-f]+/gi, '').match(/-?[\d.]+px/g) || []).map(parseFloat) : [];
      return lengths.length >= 4 ? Math.max(0, lengths[3]) : 0;
    };
    let least = Infinity;
    const things = [...document.querySelectorAll('.picture-marks .pm')].filter((element) => !element.hidden).flatMap((element) => {
      const ring = ringOf(element);
      const own = element.getBoundingClientRect();
      const name = element.dataset.kind === 'here' ? 'the frame "Here"' : 'the mark ' + (element.querySelector('.pm-text') || element).textContent.trim();
      const boxes = [{ name, left: own.left - ring, top: own.top - ring, right: own.right + ring, bottom: own.bottom + ring }];
      const dot = element.querySelector('.pm-dot');
      if (dot && !dot.hidden) {
        const d = dot.getBoundingClientRect();
        boxes.push({ name: 'the dot on the spot of ' + name, left: d.left, top: d.top, right: d.right, bottom: d.bottom });
      }
      return boxes;
    });
    const tag = document.querySelector('.bearing');
    if (tag && !tag.hidden) {
      const b = tag.getBoundingClientRect();
      things.push({ name: 'the tag "' + tag.innerText.replace(/\s+/g, ' ').trim() + '"', left: b.left, top: b.top, right: b.right, bottom: b.bottom });
    }
    for (const thing of things) {
      const gap = Math.max(thing.left - r.right, r.left - thing.right, thing.top - r.bottom, r.top - thing.bottom);
      least = Math.min(least, gap);
      t.need(gap >= 2, at + ' lies over ' + thing.name + ' (' + [thing.left, thing.top, thing.right, thing.bottom].map(Math.round).join(', ') + ')' + (gap >= 0 ? ': ' + gap.toFixed(1) + ' px between them' : ''));
    }
    return '"' + copies.map((copy) => copy.textContent.trim()).join(' ') + ' ' + words + '" at ' + [r.left, r.top].map(Math.round).join(',') + ', ' + Math.round(r.width) + ' x ' + Math.round(r.height) + ' px, on ' + (note.dataset.narrow === '1' ? 'two lines' : 'one line') + (short ? ', the short form' : '') + ', ' + (least === Infinity ? 'nothing near' : least.toFixed(0) + ' px from the nearest mark or tag');
  };

  // ---- the guide as the site serves it ----
  t.file = await (await fetch('guides/' + t.picks.guide + '/parts.json')).json();
  t.parts = t.file.parts;
  t.byId = Object.fromEntries(t.parts.map((p) => [p.id, p]));
  t.indexOf = (id) => t.parts.findIndex((p) => p.id === id);
  t.movable = t.parts.filter((p) => p.explode && p.explode.layer > 0 && p.explode.dist > 0);
  // One dashed line for each piece that moves: a part by itself, or every part that shares a unit.
  t.movers = new Set(t.movable.map((p) => p.explode.unit ?? p.id)).size;
  // Where a part must be at full blow-up, straight from the bundle: its box moved by axis * dist.
  t.fullBox = (id) => {
    const p = t.byId[id];
    const e = p.explode;
    const move = e ? e.axis.map((a) => a * e.dist) : [0, 0, 0];
    return [p.bbox[0].map((v, k) => v + move[k]), p.bbox[1].map((v, k) => v + move[k])];
  };
  t.same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  t.allBoxes = () => JSON.stringify(t.parts.map((p) => g.partBox(p.id)));
  // How many parts have left their seats and how many have arrived, at the blow-up amount on show.
  t.counts = () => {
    const left = t.movable.filter((p) => !t.same(g.partBox(p.id), p.bbox)).length;
    const arrived = t.movable.filter((p) => t.same(g.partBox(p.id), t.fullBox(p.id))).length;
    return { movable: t.movable.length, left, arrived, seated: t.movable.length - left };
  };
  // How far the parts have come on their way out, 0 (assembled) to 1 (fully blown apart): the
  // share of its own whole way each part that moves has gone, averaged over all of them. This is
  // what makes two pictures of the blow-up differ: a part that has only just left its seat, or is
  // about to arrive, changes the picture by very little, however it is counted.
  t.travelShare = () => {
    let sum = 0;
    for (const p of t.movable) {
      const whole = Math.hypot(...p.explode.axis.map((a) => a * p.explode.dist));
      sum += whole > 0 ? Math.min(1, Math.hypot(...t.moved(p.id)) / whole) : 0;
    }
    return t.movable.length ? sum / t.movable.length : 0;
  };
  // From the machine towards a camera `turn` degrees round from straight in front (to the viewer's right) and `tilt` degrees up, in the bundle's own frame.
  t.towards = (turn, tilt) => {
    const unit = (name) => {
      const { axis, sign } = t.axisOf(name);
      return [0, 1, 2].map((each) => (each === axis ? sign : 0));
    };
    const up = unit(t.file.up);
    const front = unit(t.file.front);
    const right = [up[1] * front[2] - up[2] * front[1], up[2] * front[0] - up[0] * front[2], up[0] * front[1] - up[1] * front[0]];
    const a = (turn * Math.PI) / 180;
    const b = (tilt * Math.PI) / 180;
    return [0, 1, 2].map((axis) => front[axis] * Math.cos(a) * Math.cos(b) + right[axis] * Math.sin(a) * Math.cos(b) + up[axis] * Math.sin(b));
  };
  // How much picture a part's box takes up seen from a side (flat, distance left aside), in square millimetres.
  t.shownArea = (id, view) => {
    const box = t.byId[id].bbox;
    const d = [0, 1, 2].map((axis) => box[1][axis] - box[0][axis]);
    const dir = t.towards(view.turnDeg, view.tiltDeg);
    return d[1] * d[2] * Math.abs(dir[0]) + d[0] * d[2] * Math.abs(dir[1]) + d[0] * d[1] * Math.abs(dir[2]);
  };
  // Choosing a part never takes the camera round to where the part is drawn smaller: a card seen
  // edge-on, with a clear line to every point of its edge, is a worse picture of a card than its
  // face seen through its neighbours. `before` is where the camera stood when the part was chosen.
  t.notSmaller = (id, before, label) => {
    const now = g.viewpoint();
    const was = t.shownArea(id, before);
    const is = t.shownArea(id, now);
    t.need(is >= was * 0.9, label + ': the camera went from ' + Math.round(before.turnDeg) + '/' + Math.round(before.tiltDeg) + ' to ' + Math.round(now.turnDeg) + '/' + Math.round(now.tiltDeg) + ', where the part shows ' + t.pct(is / was) + ' of the face it showed before (more of it is edge-on)');
    return t.pct(is / was) + ' of the face it showed from ' + Math.round(before.turnDeg) + '/' + Math.round(before.tiltDeg);
  };
  // ---- screws that ride with the part they hold down ----
  // Straight from the bundle: a fastener that names a host makes only its own share of the way by
  // itself (its travel less the host's) and the rest together with the host.
  t.riders = t.movable.filter((p) => typeof p.explode.host === 'string' && t.byId[p.explode.host]?.explode);
  t.moved = (id) => {
    const box = g.partBox(id);
    return box[0].map((v, k) => v - t.byId[id].bbox[0][k]);
  };
  t.ownShare = (p) => {
    const host = t.byId[p.explode.host].explode;
    return p.explode.axis.map((a, k) => a * p.explode.dist - host.axis[k] * host.dist);
  };
  // No such screw is ever further from its hole (in the part it rides with, where that part is now) than its own share of the way.
  t.ridersCheck = (label) => {
    let out = 0;
    let most = 0;
    let highest = 0;
    for (const p of t.riders) {
      const mine = t.moved(p.id);
      const hosts = t.moved(p.explode.host);
      const gap = Math.hypot(...mine.map((v, k) => v - hosts[k]));
      if (gap > Math.hypot(...t.ownShare(p)) + 1e-6) out += 1;
      most = Math.max(most, gap);
      highest = Math.max(highest, Math.hypot(...mine));
    }
    t.need(out === 0, label + ': ' + out + ' of the ' + t.riders.length + ' screws that ride with a part are further from their hole in it than their own share of the way');
    return { screwsRiding: t.riders.length, furthestFromItsHoleMm: t.round(most), furthestFromItsSeatMm: t.round(highest) };
  };
  // Controls that show but are outside the window. A control inside a list that scrolls is reached
  // by scrolling, so there it is the list itself that has to be inside the window.
  t.offWindow = () => {
    const inWindow = (r) => r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5;
    const scroller = (element) => {
      for (let up = element.parentElement; up; up = up.parentElement) {
        if (/(auto|scroll)/.test(getComputedStyle(up).overflowY) && up.scrollHeight > up.clientHeight + 1) return up;
      }
      return null;
    };
    return [...document.querySelectorAll('button, input, summary, select, a[href]')].filter(t.shown).flatMap((element) => {
      const box = (scroller(element) ?? element).getBoundingClientRect();
      const own = element.getBoundingClientRect();
      return inWindow(box) ? [] : [(element.innerText?.trim() || element.id || element.tagName).slice(0, 24) + ' at ' + Math.round(own.left) + ',' + Math.round(own.top)];
    });
  };
  // How many rows of the parts list show whole.
  t.wholeRows = () => {
    const list = document.querySelector('.part-list')?.getBoundingClientRect();
    if (!list) return 0;
    const top = Math.max(list.top, 0);
    const bottom = Math.min(list.bottom, innerHeight);
    return [...document.querySelectorAll('.part-row')].filter((row) => row.getBoundingClientRect().top >= top - 0.5 && row.getBoundingClientRect().bottom <= bottom + 0.5).length;
  };
  // A check that could not be made; listed by the last step, and not a failure.
  t.notChecked = () => JSON.parse(sessionStorage.getItem('shotNotChecked') || '[]');
  t.skip = (message) => sessionStorage.setItem('shotNotChecked', JSON.stringify([...t.notChecked(), message]));
  // Which way the machine lies: the number of the axis (0 x, 1 y, 2 z) and its sign for front and up.
  t.axisOf = (name) => ({ axis: 'XYZ'.indexOf(name[1]), sign: name[0] === '-' ? -1 : 1 });

  // The mark is on the part: its ring is centred where the engine says the part is, that point is
  // inside the area no panel covers, and the 3D view (not a panel) is what is there.
  t.markerOn = (id, label) => {
    const spot = g.screenPos(id);
    const ring = t.ring();
    t.need(!!ring, label + ': the mark on the selected part is not showing');
    t.need(!!spot && spot.visible, label + ': the part is off screen');
    if (!ring || !spot) return null;
    const off = Math.hypot(ring.cx - spot.x, ring.cy - spot.y);
    t.need(off <= 1.5, label + ': the mark is ' + t.round(off) + ' px from the part');
    t.need(t.inFree(spot), label + ': the part is at ' + Math.round(spot.x) + ',' + Math.round(spot.y) + ', outside the free area ' + JSON.stringify(t.free()));
    t.need(t.at(spot) === 'stage', label + ': a panel is over the part (' + t.at(spot) + ')');
    return { spot: { x: Math.round(spot.x), y: Math.round(spot.y), r: t.round(spot.radius) }, ring, free: t.free() };
  };
  // The leader line ends on the name tag: at one of its corners, or on its top or bottom edge.
  t.labelJoined = (label) => {
    const line = document.querySelector('.marker-line');
    const tag = document.querySelector('.marker-label');
    if (!line || !tag || !t.ring()) return t.need(false, label + ': no mark to check');
    const [x1, y1, x2, y2] = ['x1', 'y1', 'x2', 'y2'].map((name) => +line.getAttribute(name));
    const r = tag.getBoundingClientRect();
    const near = (a, b) => Math.abs(a - b) <= 2;
    const onEdge = near(y2, r.top) || near(y2, r.bottom);
    const diagonal = Math.abs(Math.abs(x2 - x1) - Math.abs(y2 - y1)) < 0.5;
    const joined = diagonal ? onEdge && (near(x2, r.left) || near(x2, r.right)) : onEdge && x2 >= r.left - 2 && x2 <= r.right + 2;
    t.need(joined, label + ': the leader line ends at ' + Math.round(x2) + ',' + Math.round(y2) + ', not on the name tag ' + JSON.stringify(t.rect(tag)));
    return { lineEnd: [Math.round(x2), Math.round(y2)], tag: t.rect(tag) };
  };

  // ---- fading ----
  // Once the picture is at rest: every part listed as in the way of the selected part is really
  // drawn see-through (well under half solid), and no other part is.
  t.ghostsDrawn = (label) => {
    const listed = g.ghosted();
    const faded = g.fadedParts();
    const solid = listed.filter((id) => !faded.some((each) => each.id === id && each.opacity < 0.5));
    t.need(solid.length === 0, label + ': ' + solid.length + ' of the ' + listed.length + ' parts in the way are not drawn faded: ' + solid.slice(0, 4).join(', '));
    const stray = faded.filter((each) => !listed.includes(each.id));
    t.need(stray.length === 0, label + ': ' + stray.length + ' part(s) are drawn faded although nothing lists them as in the way: ' + stray.slice(0, 4).map((each) => each.id).join(', '));
    return { listed: listed.length, drawnFaded: faded.length, window: t.windowOn(label) };
  };
  // The parts in the way are only see-through inside a window (an oval on the picture) round the
  // selected part: it is there exactly while something is faded, centred on the part, and holds
  // the whole part with room to spare.
  t.windowOn = (label) => {
    const id = g.selected();
    const seen = g.fadeWindow();
    if (!id || g.ghosted().length === 0) {
      t.need(seen === null, label + ': nothing is faded, yet there is a window through faded parts: ' + JSON.stringify(seen));
      return null;
    }
    // Seen from straight above (78 degrees or more) there is no window: what is in the way is
    // taken off the picture altogether. (From up there a window is a small hole in a big plate.)
    if (g.viewpoint().tiltDeg >= 78) {
      t.need(seen === null, label + ': seen from straight above there is still a window through the parts in the way: ' + JSON.stringify(seen));
      const drawn = g.fadedParts();
      const left = g.ghosted().filter((each) => !drawn.some((part) => part.id === each && part.opacity === 0));
      t.need(left.length === 0, label + ': seen from straight above, ' + left.length + ' of the ' + g.ghosted().length + ' parts in the way are still drawn: ' + left.slice(0, 4).join(', '));
      return null;
    }
    if (!t.need(!!seen, label + ': ' + g.ghosted().length + ' part(s) are faded, but there is no window round the selected part to see it through')) return null;
    const spot = g.screenPos(id);
    const span = g.partSpan(id);
    const off = Math.hypot(seen.x - spot.x, seen.y - spot.y);
    t.need(off <= 1.5, label + ': the window through the faded parts is centred ' + t.round(off) + ' px from the selected part');
    t.need(seen.halfWidth > span.width / 2 && seen.halfHeight > span.height / 2, label + ': the window through the faded parts (' + Math.round(seen.halfWidth * 2) + ' x ' + Math.round(seen.halfHeight * 2) + ' px) does not hold the selected part (' + Math.round(span.width) + ' x ' + Math.round(span.height) + ' px)');
    return { at: [Math.round(seen.x), Math.round(seen.y)], size: [Math.round(seen.halfWidth * 2), Math.round(seen.halfHeight * 2)], part: [Math.round(span.width), Math.round(span.height)] };
  };

  // ---- the dashed lines ----
  // The pieces that move: a part by itself, or every part that shares a unit. A piece gets a dashed
  // line back to its seat once it has moved; a piece made only of fasteners (a screw) gets one
  // only while it is the selected piece.
  const pieces = new Map();
  for (const p of t.movable) {
    const key = p.explode.unit ?? p.id;
    pieces.set(key, [...(pieces.get(key) ?? []), p]);
  }
  t.pieceOf = (id) => {
    const p = t.byId[id];
    return p?.explode ? (pieces.get(p.explode.unit ?? p.id) ?? null) : null;
  };
  t.isFastenerPiece = (members) => members.every((p) => p.class === 'fastener');
  // How many dashed lines there must be when the model is fully blown apart, with whatever is selected now.
  t.linesBlownApart = () => {
    const quiet = [...pieces.values()].filter((members) => !t.isFastenerPiece(members)).length;
    const chosen = g.selected() ? t.pieceOf(g.selected()) : null;
    return quiet + (chosen && t.isFastenerPiece(chosen) ? 1 : 0);
  };

  // ---- how the picture is framed ----
  t.pct = (share) => Math.round(share * 100) + '%';
  // How the whole model sits in the area no panel covers: the box round every part, and round the
  // FRONT and REAR words, as the camera sees them. For when the camera is holding the whole model.
  t.fill = (label) => {
    const box = g.modelBox();
    const f = t.free();
    if (!t.need(!!box, label + ': a part is behind the camera, so the model is not all in the picture')) return null;
    const width = f.right - f.left;
    const height = f.bottom - f.top;
    const words = box.labels;
    t.need(!!words, label + ': the FRONT and REAR words are not on show');
    const all = words ? { left: Math.min(box.left, words.left), right: Math.max(box.right, words.right), top: Math.min(box.top, words.top), bottom: Math.max(box.bottom, words.bottom) } : box;
    const inside = all.left >= f.left - 1 && all.right <= f.right + 1 && all.top >= f.top - 1 && all.bottom <= f.bottom + 1;
    t.need(inside, label + ': the model or a floor word runs out of the free area: ' + JSON.stringify([all.left, all.top, all.right, all.bottom].map(Math.round)) + ' in ' + JSON.stringify(f));
    const across = (all.right - all.left) / width;
    const up = (all.bottom - all.top) / height;
    // The camera leaves 4% of the free area empty on each side, so the model with its words spans 92% of it one way or the other.
    t.need(Math.max(across, up) >= 0.9, label + ': the model with its floor words spans only ' + t.pct(across) + ' of the width and ' + t.pct(up) + ' of the height of the free area, so it could be drawn bigger');
    const view = g.viewpoint();
    return {
      freeArea: [Math.round(width), Math.round(height)],
      modelBox: [Math.round(box.right - box.left), Math.round(box.bottom - box.top)],
      modelShareOfFreeArea: t.pct(((box.right - box.left) * (box.bottom - box.top)) / (width * height)),
      withWords: { across: t.pct(across), up: t.pct(up) },
      camera: { turn: Math.round(view.turnDeg), tilt: Math.round(view.tiltDeg), distance: Math.round(view.distance) },
    };
  };
  // Both floor words can be read: both are on show, and nothing stands in front of any part of either plate (measured on the parts' real surfaces).
  t.wordsRead = (label) => {
    const words = g.floorWords();
    t.need(words.length === 2, label + ': ' + words.length + ' floor words, not FRONT and REAR');
    for (const word of words) {
      t.need(word.shown, label + ': the word ' + word.name + ' is put away although the camera is on the whole model');
      t.need(word.hidden === 0, label + ': ' + t.pct(word.hidden) + ' of the word ' + word.name + ' is behind a part');
    }
    t.wordsWhole(label);
    t.wordsUpright(label);
    return words.map((word) => word.name + ': ' + t.pct(word.hidden) + ' hidden' + (word.faint ? ', faint copy drawn' : '') + (word.turned ? ', turned half a turn to read the right way up' : ''));
  };
  // Walks the slider in 40 steps with the camera holding the whole model, and says how the camera
  // follows. It keeps every part inside the free area. It only ever backs away as the model opens:
  // it never comes closer again by more than `slack` of its distance (the picture must not breathe
  // out and in). It does not jump. And the angled view swings round steadily, never back.
  //
  // "Steadily" was once "no more than 2 degrees in a fortieth of the slider", when the view swung
  // with the slider. It now swings with the height the model has gained (so the camera has arrived
  // when the model stops growing), and a lid lifts clear in a tenth of the slider: the view turns
  // faster there (4.8 degrees in one fortieth on the stand-in) and slower everywhere else. What
  // the old number guarded is therefore said in three parts: the view turns only as fast as the
  // model opens (in any fortieth, no more than the share of its height the model gains in it,
  // times the whole swing, with the easing's own steepness and half a degree to spare); inside
  // the steepest fortieth it is one smooth move, not a jump (no tenth of it carries more than a
  // quarter of it); and no fortieth turns the view more than `turnStep` degrees.
  //
  // `turnStep` is 5 in a wide window: just above what is measured (4.8 degrees at 960 x 540 and at
  // 768 x 900: it is the fortieth in which the lid lifts clear, a quarter of the 20-degree swing from
  // 52 to 72). On a phone (a window no wider than 720 px) the swing is 15 degrees, from 30 to 45, and
  // the same fortieth measures 3.6: the ceiling there is 4. It
  // stood at 6 with no measurement behind it. It is not back at 2 because the path was not changed
  // back: spreading the swing evenly over the slider is what once made the camera come closer again
  // while nothing grew (the check "never comes closer again" in this same walk), and smoothing the
  // swing ahead of the lid would turn the view while the model is not opening, which the second
  // check below forbids. So the ceiling says what the path does and no more; a faster turn than
  // today's fails it.
  t.sliderWalk = (label, { slack = 0.005, jump = 0.25, turnStep = window.innerWidth <= 720 ? 4 : 5 } = {}) => {
    const f = t.free();
    const upAxis = t.axisOf(t.file.up).axis;
    // How tall the model stands right now, from every part's box where it is.
    const tall = () => {
      let low = Infinity;
      let high = -Infinity;
      for (const p of t.parts) {
        const box = g.partBox(p.id);
        low = Math.min(low, box[0][upAxis]);
        high = Math.max(high, box[1][upAxis]);
      }
      return high - low;
    };
    const heights = [];
    const turns = [];
    let out = 0;
    let biggestStep = 0;
    let comesIn = 0;
    let furthest = 0;
    let biggestTurn = 0;
    let turnsBack = 0;
    const views = [];
    for (let i = 0; i <= 40; i++) {
      g.explode(i / 40);
      const box = g.modelBox();
      if (!(box && box.left >= f.left - 1 && box.right <= f.right + 1 && box.top >= f.top - 1 && box.bottom <= f.bottom + 1)) out += 1;
      const view = g.viewpoint();
      const before = views[views.length - 1];
      heights.push(tall());
      turns.push(before ? Math.max(Math.abs(view.turnDeg - before.turnDeg), Math.abs(view.tiltDeg - before.tiltDeg)) : 0);
      if (before) {
        biggestStep = Math.max(biggestStep, Math.abs(view.distance / before.distance - 1));
        biggestTurn = Math.max(biggestTurn, Math.abs(view.turnDeg - before.turnDeg), Math.abs(view.tiltDeg - before.tiltDeg));
        if (view.turnDeg < before.turnDeg - 0.01) turnsBack += 1;
      }
      comesIn = Math.max(comesIn, 1 - view.distance / Math.max(furthest, view.distance));
      furthest = Math.max(furthest, view.distance);
      views.push(view);
    }
    const eighths = views.filter((_, i) => i % 5 === 0).map((view) => Math.round(view.distance));
    t.need(out === 0, label + ': while the slider moves, the model leaves the free area at ' + out + ' of 41 positions');
    t.need(biggestStep < jump, label + ': while the slider moves, the camera jumps by ' + t.pct(biggestStep) + ' of its distance in one fortieth of the way');
    t.need(comesIn <= slack, label + ': as the model opens the camera comes closer again, by ' + (comesIn * 100).toFixed(1) + '% of its distance at some point: the picture breathes out and in. Its distance at each eighth of the way: ' + eighths.join(', '));
    t.need(turnsBack === 0, label + ': as the slider goes up the angled view turns back at some point: ' + JSON.stringify(views.map((view) => t.round(view.turnDeg))));
    // (The camera swings with the height the model has gained, and a lid lifts clear in a tenth of the slider: a few degrees in one fortieth, not a jump.)
    t.need(biggestTurn < turnStep, label + ': while the slider moves, the angled view turns by ' + t.round(biggestTurn) + ' degrees in one fortieth of the way');
    const swing = { turn: [t.round(views[0].turnDeg), t.round(views[40].turnDeg)], tilt: [t.round(views[0].tiltDeg), t.round(views[40].tiltDeg)] };
    // The view turns only as fast as the model opens. (A blow-up that gains little height swings with the slider instead.)
    const gain = heights[40] - heights[0];
    const withHeight = gain > heights[0] * 0.25;
    const whole = Math.max(Math.abs(views[40].turnDeg - views[0].turnDeg), Math.abs(views[40].tiltDeg - views[0].tiltDeg));
    let alone = 0;
    let worst = '';
    for (let i = 1; i <= 40; i++) {
      const opened = withHeight ? Math.abs(heights[i] - heights[i - 1]) / gain : 1 / 40;
      const most = whole * 1.6 * opened + 0.5;
      if (turns[i] > most) {
        alone += 1;
        worst = worst || 'from ' + t.pct((i - 1) / 40) + ' to ' + t.pct(i / 40) + ' it turns ' + t.round(turns[i]) + ' degrees while the model gains ' + t.pct(opened) + ' of its height (' + t.round(most) + ' at most)';
      }
    }
    t.need(alone === 0, label + ': the angled view turns faster than the model opens, in ' + alone + ' of 40 steps of the slider: ' + worst);
    // Inside the steepest fortieth: one smooth move.
    const steepest = turns.indexOf(Math.max(...turns));
    let biggestTenth = 0;
    if (steepest > 0 && turns[steepest] > 0.5) {
      let last = null;
      for (let j = 0; j <= 10; j++) {
        g.explode((steepest - 1 + j / 10) / 40);
        const view = g.viewpoint();
        if (last) biggestTenth = Math.max(biggestTenth, Math.abs(view.turnDeg - last.turnDeg), Math.abs(view.tiltDeg - last.tiltDeg));
        last = view;
      }
      t.need(biggestTenth <= turns[steepest] * 0.25 + 0.1, label + ': inside the fortieth of the slider where the view turns most (' + t.round(turns[steepest]) + ' degrees), one tenth of it turns the view ' + t.round(biggestTenth) + ' degrees: a jump');
      g.explode(1);
    }
    return { views, cameraDistanceFrom0To100InEighths: eighths, comesCloserAgainBy: (comesIn * 100).toFixed(2) + '%', biggestStepOfCamera: t.pct(biggestStep), angledViewFromAssembledToBlownApart: swing, biggestTurnInOneStepDeg: t.round(biggestTurn), biggestTurnInOneTenthOfThatStepDeg: t.round(biggestTenth), stepsWhereTheViewTurnsFasterThanTheModelOpens: alone };
  };
  // A floor word on show reads the right way up: on the picture, the line its letters stand on is
  // below their tops, and runs from left to right. (Seen from straight above, the word in front of
  // the machine used to be upside down.)
  t.wordsUpright = (label) => {
    const shown = Object.fromEntries(g.floorWords().map((word) => [word.name, word.shown]));
    return g.floorWordBoxes().map((word) => {
      const [baseLeft, baseRight, topRight, topLeft] = word.corners;
      if (!baseLeft || !baseRight || !topRight || !topLeft) return word.name + ': no plate';
      const lettersUp = (baseLeft.y + baseRight.y) / 2 - (topLeft.y + topRight.y) / 2;
      const leftToRight = baseRight.x - baseLeft.x;
      if (shown[word.name]) t.need(lettersUp > 0 && leftToRight > 0, label + ': the word ' + word.name + ' does not read the right way up: its letters stand ' + t.round(lettersUp) + ' px up the picture and it runs ' + t.round(leftToRight) + ' px from left to right');
      return word.name + ': letters ' + t.round(lettersUp) + ' px tall on the picture';
    });
  };
  // A floor word is shown whole or not at all: a word on show has every corner of its plate inside
  // the area no panel covers. (A slice of a plate sticking out from under a panel reads as "REA".)
  t.wordsWhole = (label) => {
    const f = t.free();
    const plates = Object.fromEntries(g.floorWordBoxes().map((word) => [word.name, word.corners]));
    return g.floorWords().map((word) => {
      const corners = plates[word.name] ?? [];
      const inside = corners.length === 4 && corners.every((c) => c.x >= f.left - 1 && c.x <= f.right + 1 && c.y >= f.top - 1 && c.y <= f.bottom + 1);
      if (word.shown) t.need(inside, label + ': the word ' + word.name + ' is on show although its plate is not wholly inside the free area: ' + JSON.stringify(corners.map((c) => [Math.round(c.x), Math.round(c.y)])) + ' in ' + JSON.stringify(f));
      return word.name + (word.shown ? ': on show' : ': put away') + (inside ? '' : ', its plate is not wholly in the free area');
    });
  };
  // While the camera is holding one part, both floor words are put away, faint copies included.
  t.wordsAway = (label) => {
    const left = g.floorWords().filter((word) => word.shown || word.faint).map((word) => word.name);
    t.need(left.length === 0, label + ': with the camera holding one part, ' + left.join(' and ') + ' is still drawn');
    return left.length === 0;
  };
  // The selected part's own dashed line: there once the part is out of its seat (a screw that rides
  // with the part it holds: out of its hole in that part), and it ends at the part.
  t.ownLine = (label) => {
    const id = g.selected();
    const line = g.selectedLine();
    const part = t.byId[id];
    if (!part?.explode) return null;
    const host = typeof part.explode.host === 'string' && t.byId[part.explode.host]?.explode ? part.explode.host : null;
    const mine = t.moved(id);
    const seat = host ? t.moved(host) : [0, 0, 0];
    const out = Math.hypot(...mine.map((v, k) => v - seat[k]));
    if (out < 0.5) {
      t.need(line === null, label + ': the selected part is in its seat, yet it has a dashed line of its own');
      return { outOfSeatMm: t.round(out), line: null };
    }
    if (!t.need(!!line, label + ': the selected part is ' + Math.round(out) + ' mm out of its seat but has no dashed line of its own')) return null;
    const spot = g.screenPos(id);
    const fromPart = Math.hypot(line.to.x - spot.x, line.to.y - spot.y);
    const length = Math.hypot(line.to.x - line.from.x, line.to.y - line.from.y);
    // It stops at the face of the piece (a part of a unit: of the whole unit), so it ends within the piece's own size of the part's middle.
    t.need(fromPart <= spot.radius * 2 + 12, label + ": the selected part's own line ends " + Math.round(fromPart) + ' px from the part, which is ' + Math.round(spot.radius * 2) + ' px across');
    t.need(length >= 4, label + ": the selected part's own line is only " + t.round(length) + ' px long on screen');
    // It is kept inside the area no panel covers: what is drawn of it starts and ends there, and
    // where its seat end had to be cut off it carries an arrowhead in place of the dot. Never a
    // line under the dock, or a dot in the gap between two cards.
    const f = t.free();
    const within = (p, margin) => p.x >= f.left + margin && p.x <= f.right - margin && p.y >= f.top + margin && p.y <= f.bottom - margin;
    const drawn = line.drawn;
    if (drawn) {
      t.need(within(drawn.from, -0.5) && within(drawn.to, -0.5), label + ": the selected part's own line is drawn outside the free area: from " + Math.round(drawn.from.x) + ',' + Math.round(drawn.from.y) + ' to ' + Math.round(drawn.to.x) + ',' + Math.round(drawn.to.y) + ' in ' + JSON.stringify(f));
      // The line stays 7 px inside the edge, so a seat nearer the edge than that (or beyond it) is cut off.
      const seatInside = within(line.from, 8);
      const seatOutside = !within(line.from, 6);
      if (seatInside) t.need(!drawn.cut, label + ': the seat of the selected part is inside the free area, yet its line is cut off short of it');
      if (seatOutside) t.need(drawn.cut, label + ': the seat of the selected part is at ' + Math.round(line.from.x) + ',' + Math.round(line.from.y) + ', outside the free area ' + JSON.stringify(f) + ', yet its line is not cut off there with an arrowhead');
    } else {
      t.need(!within(line.from, 8) && !within(line.to, 8), label + ": none of the selected part's own line is drawn although it runs through the free area");
    }
    return { outOfSeatMm: t.round(out), lengthPx: t.round(length), endsFromPartPx: t.round(fromPart), drawn: drawn ? { from: [Math.round(drawn.from.x), Math.round(drawn.from.y)], to: [Math.round(drawn.to.x), Math.round(drawn.to.y)], seatEnd: drawn.cut ? 'cut off at the edge of the free area, with an arrowhead' : 'the dot at the seat' } : null };
  };
  // A second part in the picture tells where the selected one is: its middle (or two spots of it)
  // inside the free area, drawn big enough to make out, with nothing in front of it. The part a
  // screw sits on does not count: a screw over a bare plate could be anywhere.
  t.landmarkOn = (label) => {
    const mark = g.landmark();
    if (!t.need(!!mark, label + ': nothing but the selected part (and the part it sits on) is in the picture, so the picture does not tell where on the machine it is')) return null;
    t.need(mark.id !== g.selected() && t.byId[mark.id] !== undefined, label + ': the part that should tell where the selected one is, is ' + mark.id);
    t.need(t.inFree(mark), label + ': the part that should tell where the selected one is (' + mark.id + ') is at ' + Math.round(mark.x) + ',' + Math.round(mark.y) + ', outside the free area ' + JSON.stringify(t.free()));
    t.need(mark.px >= 14, label + ': the part that should tell where the selected one is (' + mark.id + ') is drawn only ' + t.round(mark.px) + ' px across');
    return { part: mark.id.split('/').slice(-2).join('/'), name: t.byId[mark.id]?.name, at: [Math.round(mark.x), Math.round(mark.y)], px: Math.round(mark.px) };
  };
  // A selected part is never left mostly covered with nothing done about it: either at least half
  // of it is in plain sight, or the parts in its way are faded (see-through in a window round it;
  // taken off the picture when the view is from straight above).
  t.inSight = (label) => {
    const seen = g.sight();
    const faded = g.ghosted().length;
    if (!t.need(seen !== null, label + ': nothing is selected, or the selected part is not drawn')) return null;
    if (faded === 0) t.need(seen >= 0.5, label + ': only ' + t.pct(seen) + ' of the selected part is in sight, and nothing in its way is faded');
    return { inSight: t.pct(seen), partsFaded: faded, view: [Math.round(g.viewpoint().turnDeg), Math.round(g.viewpoint().tiltDeg)] };
  };
  // A selected part is shown with enough of the machine round it to tell where it is, and is not a speck.
  t.surroundings = (id, label) => {
    const scale = g.partScale(id);
    const span = g.partSpan(id);
    const f = t.free();
    if (!t.need(!!scale && !!span, label + ': the part is behind the camera')) return null;
    const shown = [(f.right - f.left) / scale, (f.bottom - f.top) / scale];
    const machine = Math.max(...t.file.bbox[1].map((high, k) => high - t.file.bbox[0][k]));
    // Both at once: the part is big enough to see what it is (a screw reads as a screw from about
    // 16 px; at 10 it is a dot), and the free area still shows a hand's width of the machine round
    // it each way, an eighth of the machine's longest side. (At 44 px there is only the screw.)
    t.need(Math.min(...shown) >= machine * 0.125, label + ': the free area shows only ' + Math.round(shown[0]) + ' x ' + Math.round(shown[1]) + ' mm round the part, of a machine ' + Math.round(machine) + ' mm long: not enough to tell where the part is');
    t.need(Math.max(span.width, span.height) >= 16, label + ': the part is drawn only ' + t.round(Math.max(span.width, span.height)) + ' px across: too small to see what it is');
    t.need(Math.max(span.width, span.height) <= Math.min(f.right - f.left, f.bottom - f.top) * 0.5 + 1, label + ': the part is drawn ' + t.round(Math.max(span.width, span.height)) + ' px across, more than half the short side of the free area');
    const ring = t.ring();
    t.need(!!ring && ring.r >= 13.5, label + ': the ring round the part is missing or smaller than 14 px: ' + JSON.stringify(ring));
    return { partPx: [t.round(span.width), t.round(span.height)], machineShownMm: shown.map(Math.round), pxPerMm: t.round(scale * 100) / 100 };
  };

  // ---- colours ----
  t.rgb = (text) => {
    const numbers = (text.match(/[\d.]+/g) || []).map(Number);
    return { r: numbers[0] ?? 0, g: numbers[1] ?? 0, b: numbers[2] ?? 0, a: numbers.length > 3 ? numbers[3] : 1 };
  };
  t.luminance = (c) => {
    const channel = (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : Math.pow((v / 255 + 0.055) / 1.055, 2.4));
    return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
  };
  t.contrast = (a, b) => {
    const [high, low] = [t.luminance(t.rgb(a)), t.luminance(t.rgb(b))].sort((x, y) => y - x);
    return (high + 0.05) / (low + 0.05);
  };
  // The colour a CSS custom property stands for, as the browser computes it.
  t.colourOf = (property) => {
    const probe = document.createElement('span');
    probe.style.color = 'var(' + property + ')';
    document.body.appendChild(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  };

  // ---- the dock ----
  // Every dock control is whole, inside the dock and the window, at least 44 px, and can be reached.
  t.dockFit = (label) => {
    const dock = document.querySelector('.dock');
    if (!t.need(!!dock, label + ': there is no dock')) return null;
    const d = dock.getBoundingClientRect();
    const bad = [];
    const controls = [...dock.querySelectorAll('button, input')].filter(t.shown);
    for (const element of controls) {
      const r = element.getBoundingClientRect();
      const inPad = !!element.closest('.view-pad');
      const faults = [];
      if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) faults.push('outside the window');
      if (!inPad && (r.left < d.left - 0.5 || r.right > d.right + 0.5 || r.top < d.top - 0.5 || r.bottom > d.bottom + 0.5)) faults.push('outside the dock');
      if (element.tagName === 'BUTTON' && element.scrollWidth > element.clientWidth + 1) faults.push('its words are cut off');
      if (r.width < 43.5 || r.height < 43.5) faults.push('smaller than 44 px');
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!(top && (top === element || element.contains(top)))) faults.push('covered by something else');
      if (faults.length) bad.push({ what: element.innerText?.trim() || element.id, faults, box: t.rect(element) });
    }
    t.need(bad.length === 0, label + ': dock controls that are not whole and reachable: ' + JSON.stringify(bad) + ' (dock ' + JSON.stringify(t.rect(dock)) + ', window ' + innerWidth + ' x ' + innerHeight + ')');
    t.need(d.left >= -0.5 && d.right <= innerWidth + 0.5 && d.top >= -0.5 && d.bottom <= innerHeight + 0.5, label + ': the dock itself runs outside the window: ' + JSON.stringify(t.rect(dock)));
    t.need(document.documentElement.scrollWidth <= innerWidth, label + ': the page scrolls sideways');
    // Tab goes through the dock the way the eye does: left to right along each row, top row first.
    const main = controls.filter((element) => !element.closest('.view-pad'));
    const drawn = [...main].sort((a, b) => {
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      return Math.abs(ra.bottom - rb.bottom) > 8 ? ra.bottom - rb.bottom : ra.left - rb.left;
    });
    const narrowDock = innerWidth <= 940;
    if (narrowDock) t.need(main.every((element, index) => element === drawn[index]), label + ': the Tab order in the dock is not the order drawn: ' + main.map((e) => e.innerText?.trim() || e.id).join(', ') + ' against ' + drawn.map((e) => e.innerText?.trim() || e.id).join(', '));
    const rows = new Set(main.map((element) => Math.round(element.getBoundingClientRect().bottom))).size;
    return { window: [innerWidth, innerHeight], dock: t.rect(dock), controls: controls.length, rows, bad: bad.length };
  };
  // The phone layout with nothing selected and the sheet put away.
  t.phoneStart = (label) => {
    t.need(t.freeShare() >= 0.7, label + ': the 3D view keeps only ' + Math.round(t.freeShare() * 100) + '% of the screen');
    const panel = t.rect('.panel');
    t.need(panel.h <= 70, label + ': the parts sheet is ' + panel.h + ' px tall, not collapsed to its handle');
    t.need(getComputedStyle(document.querySelector('.panel-body')).display === 'none', label + ': the parts list is showing although the sheet is put away');
    const slider = t.rect('#blow-apart');
    t.need(slider.w >= 240 && slider.h >= 44 && slider.y > innerHeight * 0.7, label + ': the slider is not a thumb-sized control in the lower part of the screen: ' + JSON.stringify(slider));
    const dock = t.dockFit(label);
    t.need(dock?.rows === 2, label + ': the dock takes ' + dock?.rows + ' rows, not two (the slider, then its four buttons)');
    const off = [...document.querySelectorAll('.stack *')].filter((element) => element.getBoundingClientRect().right > innerWidth + 0.5 || element.getBoundingClientRect().left < -0.5).length;
    t.need(off === 0, label + ': ' + off + ' element(s) run off the side of the screen');
    const edgeless = t.edgeless('.dock button, .sheet-toggle');
    t.need(edgeless.length === 0, label + ': buttons without an edge that shows: ' + JSON.stringify(edgeless));
    return { window: [innerWidth, innerHeight], free: t.free(), share: Math.round(t.freeShare() * 100) + '%', panel, dock, slider };
  };
  // The in-between layout: the panel is still the column at the side, and the slider has a row to itself.
  t.midStart = (label) => {
    const dock = t.dockFit(label);
    const panel = t.rect('.panel');
    t.need(panel.x < 40 && panel.h > innerHeight * 0.8 && getComputedStyle(document.querySelector('.sheet-toggle')).display === 'none', label + ': the parts panel is not the column at the side: ' + JSON.stringify(panel));
    const slider = document.getElementById('blow-apart').getBoundingClientRect();
    const buttons = [...document.querySelectorAll('.dock-main > button')].map((b) => b.getBoundingClientRect());
    t.need(buttons.every((b) => b.top >= slider.bottom - 1), label + ': the slider does not have a row to itself');
    t.need(slider.width >= 300, label + ': the slider is only ' + Math.round(slider.width) + ' px wide');
    const edgeless = t.edgeless('.dock button');
    t.need(edgeless.length === 0, label + ': buttons without an edge that shows: ' + JSON.stringify(edgeless));
    return { window: [innerWidth, innerHeight], dock, panel, slider: t.rect('#blow-apart'), buttons: [...document.querySelectorAll('.dock button')].filter(t.shown).map((b) => [b.innerText.trim(), t.rect(b).x, t.rect(b).y, t.rect(b).w]), free: t.free() };
  };
  // Buttons that do not have an edge a person can see (a solid line with 3 to 1 against the panel).
  t.edgeless = (selector) =>
    [...document.querySelectorAll(selector)].filter(t.shown).flatMap((button) => {
      const style = getComputedStyle(button);
      const panel = getComputedStyle(button.closest('.dock, .view-pad, .details, .panel') ?? document.body).backgroundColor;
      const ok = parseFloat(style.borderTopWidth) >= 1 && style.borderTopStyle === 'solid' && t.rgb(style.borderTopColor).a > 0.9 && t.contrast(style.borderTopColor, panel) >= 3;
      return ok ? [] : [{ what: button.innerText.trim(), edge: style.borderTopWidth + ' ' + style.borderTopStyle + ' ' + style.borderTopColor, contrast: t.round(t.contrast(style.borderTopColor, panel)) }];
    });

  // ---- looks and drawing cost ----
  t.css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  t.lookState = () => ({ look: g.look(), page: document.documentElement.dataset.look, radio: document.querySelector('.look-option input:checked')?.value ?? null, backdrop: t.css('--backdrop'), remembered: localStorage.getItem('ag-look') });
  t.expectLook = (name, label) => {
    const state = t.lookState();
    t.need(state.look === name && state.page === name && state.radio === name && state.remembered === name, label + ': the look is not "' + name + '" everywhere: ' + JSON.stringify(state));
    return state;
  };
  t.perf = () => {
    const p = g.perf();
    return { drawCalls: p.drawCalls, motion: p.motion && { frames: p.motion.frames, averageMs: t.round(p.motion.averageMs), worstMs: t.round(p.motion.worstMs) }, gpuMs: p.gpuMs === null ? null : t.round(p.gpuMs), idleFrames: p.idleFrames, textures: p.textures };
  };
  // The three panels of the page are in the page in the order they are drawn, top to bottom (narrow) or panel first (wide).
  t.pageOrder = () =>
    [...document.querySelector('.stack').children]
      .map((element) => ({ what: element.className.split(' ')[0], box: (element.firstElementChild ?? element).getBoundingClientRect() }))
      .filter((entry) => entry.box.width > 0 && entry.box.height > 0)
      .map((entry) => ({ what: entry.what, top: Math.round(entry.box.top), left: Math.round(entry.box.left) }));
  // The style rule that colours the hint in an empty text box, if the page has one for this box.
  t.hintRule = (input) =>
    [...document.styleSheets]
      .flatMap((sheet) => {
        try {
          return [...sheet.cssRules];
        } catch {
          return [];
        }
      })
      .find((rule) => rule.selectorText?.includes('::placeholder') && input.matches(rule.selectorText.split('::placeholder')[0])) ?? null;
  window.__t = t;
  return t;
};

// ---------------------------------------------------------------------------------------------
// The parts the steps use, picked by rule from parts.json.
// ---------------------------------------------------------------------------------------------
function pickParts(file) {
  const moves = (part) => part.explode && part.explode.layer > 0 && part.explode.dist > 0;
  const groupIds = new Set(file.groups.map((group) => group.id));
  const upAxis = 'XYZ'.indexOf(file.up[1]);
  const need = (value, what) => {
    if (!value) throw new Error(`parts.json has no ${what}; the steps cannot be written for this guide`);
    return value;
  };
  // A small fastener on the outside: the one that travels furthest (a lid screw on the stand-in).
  const screw = need(
    file.parts.filter((part) => part.class === 'fastener' && moves(part)).sort((a, b) => b.explode.dist - a.explode.dist)[0],
    'fastener that moves',
  );
  // A part buried inside the machine: the processor, else the module that comes off last.
  const hidden = need(
    file.parts.find((part) => /(^|[_-])CPU$/i.test(part.name ?? '') && moves(part)) ?? file.parts.filter((part) => part.class === 'module' && moves(part)).sort((a, b) => b.explode.layer - a.explode.layer)[0],
    'module inside the machine',
  );
  // A part that moves as one piece with others (a whole sub-assembly): the biggest part of the first such unit.
  const inGroupUnit = file.parts.filter((part) => moves(part) && part.explode.unit && groupIds.has(part.explode.unit));
  const volume = (part) => part.bbox[1].reduce((product, high, axis) => product * Math.max(high - part.bbox[0][axis], 1e-6), 1);
  const firstUnit = inGroupUnit[0]?.explode.unit;
  const unitPart = need(
    inGroupUnit.filter((part) => part.explode.unit === firstUnit).sort((a, b) => volume(b) - volume(a))[0],
    'part that moves as one piece with a sub-assembly',
  );
  // The part that ends up highest when blown apart, fasteners and cables aside: nothing is over it
  // from any camera above the floor, so a real click on its middle must select it (the lid).
  const top = (part) => part.bbox[1][upAxis] + (part.explode.axis[upAxis] ?? 0) * part.explode.dist;
  const lid = need(
    file.parts.filter((part) => moves(part) && part.class !== 'fastener' && part.class !== 'cable').sort((a, b) => top(b) - top(a))[0],
    'part that lifts off the top',
  );
  // The parts of a unit named after one of its own parts (a board with its soldered sockets), if the guide has one.
  const declaredKey = file.parts.find((part) => moves(part) && part.explode.unit && !groupIds.has(part.explode.unit))?.explode.unit ?? null;
  const declared = declaredKey ? file.parts.filter((part) => part.explode?.unit === declaredKey).map((part) => part.id) : [];
  // A part that, with everything blown apart, lies straight under the part on top and well inside
  // its outline: seen from straight above, the part on top is in its way, whatever else is. (From
  // the angled view nothing may be in the way of a part once the machine is blown apart, so the
  // check that fading still works then is made from above.) "Well inside" is a quarter of the
  // height between the two, on every side, which allows for the camera not being straight
  // overhead of this part. Null when the guide has no such part.
  const floorAxes = [0, 1, 2].filter((axis) => axis !== upAxis);
  const fullBox = (part) => {
    const move = part.explode.axis.map((a) => a * part.explode.dist);
    return [part.bbox[0].map((v, k) => v + move[k]), part.bbox[1].map((v, k) => v + move[k])];
  };
  const lidBox = fullBox(lid);
  const roomUnderLid = (part) => {
    const box = fullBox(part);
    const below = lidBox[0][upAxis] - box[1][upAxis];
    const inside = Math.min(...floorAxes.flatMap((axis) => [box[0][axis] - lidBox[0][axis], lidBox[1][axis] - box[1][axis]]));
    return below > 0 ? inside - below * 0.25 : -Infinity;
  };
  const covered = file.parts.filter((part) => moves(part) && part !== lid && part.class !== 'fastener' && part.class !== 'cable').sort((a, b) => roomUnderLid(b) - roomUnderLid(a))[0];
  // The part with the longest name: the one a narrow strip and a name tag cut short.
  const longName = need(
    file.parts.filter((part) => moves(part) && part.name).sort((a, b) => b.name.length - a.name.length)[0],
    'named part that moves',
  );
  // A row of sub-assemblies that are copies of one another (the cards of a server): the units made
  // of parts with the same names as the first unit's. The biggest part of the first and of the
  // last of them: one is at the far end of the row from wherever the camera stands, with all the
  // others in front of it. (unitPart is the first of the two.)
  const namesOf = (unit) => inGroupUnit.filter((part) => part.explode.unit === unit).map((part) => part.name ?? '').sort().join('|');
  const alike = [...new Set(inGroupUnit.map((part) => part.explode.unit))].filter((unit) => namesOf(unit) === namesOf(firstUnit));
  const lastUnit = alike[alike.length - 1];
  const rowLast = alike.length > 1 ? inGroupUnit.filter((part) => part.explode.unit === lastUnit).sort((a, b) => volume(b) - volume(a))[0] : null;
  // A part in the middle of a row of identical single parts (a memory module among its neighbours):
  // of the name that most parts that are not fasteners share, the copies in the order they stand
  // along the axis they are spread on, and the one a quarter of the way along (the middle of the
  // first bank, when there are two banks).
  const byName = new Map();
  for (const part of file.parts) {
    if (!moves(part) || part.class === 'fastener' || part.explode.unit || !part.name) continue;
    byName.set(part.name, [...(byName.get(part.name) ?? []), part]);
  }
  const copies = [...byName.values()].sort((a, b) => b.length - a.length)[0] ?? [];
  const middleOf = (part) => part.bbox[0].map((low, axis) => (low + part.bbox[1][axis]) / 2);
  const spread = [0, 1, 2].map((axis) => Math.max(...copies.map((part) => middleOf(part)[axis])) - Math.min(...copies.map((part) => middleOf(part)[axis])));
  const along = spread.indexOf(Math.max(...spread));
  const inRow = copies.length >= 4 ? [...copies].sort((a, b) => middleOf(a)[along] - middleOf(b)[along])[Math.floor(copies.length / 4)] : null;
  return {
    guide: file.id,
    screw: screw.id,
    hidden: hidden.id,
    unitPart: unitPart.id,
    rowLast: rowLast ? rowLast.id : null,
    inRow: inRow ? inRow.id : null,
    lid: lid.id,
    declared,
    longName: longName.id,
    covered: covered && roomUnderLid(covered) > 0 ? covered.id : null,
  };
}

// Waits for the page to come back after a reload that was not waited for.
const WAIT_FOR_PAGE = `(async () => {
  const started = Date.now();
  while (!window.__guide) {
    if (Date.now() - started > 60000) throw new Error('the page never came back');
    await new Promise((done) => setTimeout(done, 50));
  }
  await window.__guide.ready;
  return { readyAtMs: Math.round(performance.now()) };
})()`;

// The step that ends every run: fails it when any check found a problem.
const verdict = async () => {
  const t = await window.__setup();
  const problems = t.problems();
  const skipped = t.notChecked();
  // A late load that landed too early and was never tried again counts as not checked too.
  const untried = sessionStorage.getItem('shotLateRetry');
  if (untried) skipped.push('a slowed-down load landed too early and its second try did not run (' + untried + ')');
  const notChecked = skipped.length ? '; NOT CHECKED (' + skipped.length + '): ' + skipped.join(' | ') : '';
  if (problems.length) throw new Error(problems.length + ' problem(s):\n - ' + problems.join('\n - ') + notChecked);
  return 'all checks that could be made passed' + (notChecked || '; none had to be left out');
};

// One late load: the page is loaded again on a slowed-down connection that is let go `liftMs`
// after the load began, and the blow-up must still be over within 10 s of the page starting to load.
// When the load lands too early to check its case, it is tried once more on a slower line (see
// LATE_RETRY_SHARE); the steps of that second try are skipped when the first one could be checked.
function lateLoad(js, kbit, want) {
  const retryWanted = `sessionStorage.getItem('shotLateRetry') === '${want.constant}'`;
  const attempt = (speed, second) => {
    const when = second ? { when: retryWanted } : {};
    const again = second ? ' (second try, on a slower line)' : '';
    const liftMs = want.liftMs - (second ? LATE_RETRY_EARLIER_MS : 0);
    return [
      { ...when, name: 'normal motion; the page is loaded again on a connection slowed to ' + speed + ' kbit/s that is let go after ' + liftMs + ' ms; not waited for' + again, media: {}, throttle: speed, reload: 'nowait', wait: liftMs },
      { ...when, name: 'the connection is back to normal; wait for the guide' + again, throttle: 0, eval: WAIT_FOR_PAGE },
      {
        ...when,
        name: (want.atOnce ? 'a model that arrives with no time left: it is shown blown apart at once' : 'a model that arrives late: a shorter blow-up, still over within 10 s of the page starting to load') + again,
        eval: js(
          async () => {
            const g = window.__guide;
            const t = await window.__setup();
            const want = window.__values;
            const start = performance.now();
            while (g.autoplay() !== 'finished' && performance.now() - start < 6000) await t.sleep(50);
            const info = g.autoplayInfo();
            const ready = Math.round(info.readyAtMs);
            // Whatever the load did, the viewer must have ended up blown apart, and in time.
            t.need(info.state === 'finished' && g.exploded() === 1, 'late load: auto-play is "' + info.state + '" at ' + g.exploded());
            if (ready < 9900) t.need(info.endedAtMs < 10000, 'late load: the model was on screen at ' + ready + ' ms and the blow-up ended at ' + Math.round(info.endedAtMs) + ' ms, not within 10 s');
            if (ready <= want.readyAfterMs) {
              // The load got through the slow line before it was let go: this step's case did not happen.
              if (!want.second) {
                sessionStorage.setItem('shotLateRetry', want.constant);
                return { readyAtMs: ready, landedTooEarly: true, next: 'tried once more on a slower line' };
              }
              sessionStorage.removeItem('shotLateRetry');
              t.skip((want.atOnce ? 'a model that arrives with no time left' : 'a model that arrives late') + ': both slowed-down loads landed too early (the second at ' + ready + ' ms, needed later than ' + want.readyAfterMs + ' ms); see ' + want.constant + ' in tools/shots/make-steps.mjs');
              return { readyAtMs: ready, landedTooEarly: true, notChecked: true };
            }
            sessionStorage.removeItem('shotLateRetry');
            const played = Math.round(info.endedAtMs - info.startedAtMs);
            // Meant to get a shortened blow-up, but it landed with no time left and nothing was played: that case was not seen.
            const tooLate = !want.atOnce && played < 50;
            if (tooLate) t.skip('a model that arrives late: ' + (want.second ? 'the second try' : 'the load') + ' landed at ' + ready + ' ms, too late for a shortened blow-up, so the shortened blow-up was not seen; see ' + want.constant + ' and LATE_RETRY_EARLIER_MS in tools/shots/make-steps.mjs');
            if (want.atOnce) t.need(played < 50 && info.endedAtMs - info.readyAtMs < 100, 'the model was on screen at ' + ready + ' ms, with no time left for a blow-up, yet one of ' + played + ' ms was played');
            await t.settle();
            const wrong = t.parts.filter((p) => !t.same(g.partBox(p.id), t.fullBox(p.id))).length;
            t.need(wrong === 0, 'late load: ' + wrong + ' part(s) are not at their blown-apart place');
            t.need(g.stats().trailLines === t.linesBlownApart(), 'late load: ' + g.stats().trailLines + ' dashed lines, not ' + t.linesBlownApart());
            const drawn = await t.idle('late load, at rest');
            return { readyAtMs: ready, startedAtMs: Math.round(info.startedAtMs), endedAtMs: Math.round(info.endedAtMs), what: played < 50 ? 'shown blown apart at once' : 'a blow-up of ' + played + ' ms', ...(tooLate ? { notChecked: true } : {}), framesAtRest: drawn };
          },
          { ...want, second },
        ),
        wait: 200,
        shot: want.shot + (second ? '-second-try' : ''),
      },
    ];
  };
  return [...attempt(kbit, false), ...attempt(Math.max(4, Math.round(kbit * LATE_RETRY_SHARE)), true)];
}

// ---------------------------------------------------------------------------------------------
// Wide layout, 960 x 540
// ---------------------------------------------------------------------------------------------
// ---------------------------------------------------------------------------------------------
// The details card of every part: every fact, the line that says where the part goes, its button
// and both drawings ("from above" and "from the side") show whole, with nothing to scroll. One
// step for each entry of `specs`: a window size, the move buttons open or put away (open, they
// stand above the dock and take room from the card), and the looks to try; then a step that puts
// the page back. Used at 960 x 540 (the wide run), and in the mid run at 1280 x 720 and at the
// sizes of a short window with the move buttons open: 1366 x 657 (a 1366 x 768 laptop), 1280 x 650,
// 1280 x 600 and 960 x 540 (where the card stands beside the buttons, having no room above them).
// ---------------------------------------------------------------------------------------------
//
// An entry with `strip: true` is a window in which the card has too little height wherever it is
// placed (narrower than about 940 px, where the dock stands on three rows: 900 x 540, 800 x 500).
// The promise there is another one: the card is the short strip (name, "Show where it goes", "More",
// "Clear"), whole, with nothing to scroll and nothing cut, for every part; and "More" opens every
// fact and both drawings in a card that stops above the dock and the move buttons, and that can be
// scrolled to its end.
// ---------------------------------------------------------------------------------------------
function detailsStripStep(js, at) {
  return {
    name: 'the selected part at ' + at.size.join(' x ') + ' (the move buttons ' + at.pad + '), for every part: the card has too little height there, so it is the short strip, whole, with nothing cut and nothing to scroll; "More" opens every fact and both drawings',
    size: at.size,
    eval: js(async () => {
      const g = window.__guide;
      const t = await window.__setup();
      await g.walk.ready;
      g.select(null);
      await t.settle(12000, 600);
      const toggle = document.querySelector('.pad-toggle');
      const padWanted = window.__values.pad === 'open';
      if (toggle && (toggle.getAttribute('aria-expanded') === 'true') !== padWanted) toggle.click();
      await t.sleep(300);
      t.need(!toggle || (document.querySelector('.pad-toggle').getAttribute('aria-expanded') === 'true') === padWanted, 'the move buttons could not be ' + (padWanted ? 'opened' : 'put away') + ' for the check of the strip');
      window.__cardLook = window.__cardLook ?? g.look();
      const at = innerWidth + ' x ' + innerHeight + ' (the move buttons ' + (padWanted ? 'open' : 'put away') + ')';
      const steps = g.walk.steps().length > 0;
      const bad = [];
      const heights = new Set();
      const over = (a, b) => a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;
      for (const part of t.parts) {
        g.select(part.id);
        await t.sleep(70);
        const card = document.querySelector('.details');
        const name = part.id.split('/').slice(1).join('/');
        if (!card || g.selected() !== part.id) {
          bad.push(name + ' (no card)');
          continue;
        }
        const box = card.getBoundingClientRect();
        heights.add(Math.round(box.height));
        const buttons = [...card.querySelectorAll('button')].filter((b) => t.shown(b));
        const labels = buttons.map((b) => b.innerText.trim());
        const cut = [card.querySelector('h2'), ...buttons].filter((element) => {
          const r = element.getBoundingClientRect();
          return r.top < box.top - 0.5 || r.bottom > box.bottom + 0.5 || r.left < box.left - 0.5 || r.right > box.right + 0.5 || r.right > innerWidth || r.top < 0;
        }).length;
        const small = buttons.filter((b) => b.getBoundingClientRect().height < 43.5 || b.getBoundingClientRect().width < 43.5).length;
        const dock = document.querySelector('.dock').getBoundingClientRect();
        const pad = document.querySelector('.view-pad')?.getBoundingClientRect();
        const panel = document.querySelector('.panel').getBoundingClientRect();
        if (document.documentElement.dataset.card !== 'strip') bad.push(name + ' (the card is "' + document.documentElement.dataset.card + '", not the strip)');
        else if (card.dataset.more !== 'false' || t.shown(card.querySelector('.details-more'))) bad.push(name + ' (the strip starts with "More" open)');
        else if (card.scrollHeight > card.clientHeight + 1 || cut > 0) bad.push(name + ' (the strip holds ' + card.scrollHeight + ' px and shows ' + card.clientHeight + '; ' + cut + ' thing(s) cut off)');
        else if (!labels.includes('More') || !labels.includes('Clear') || (steps && !labels.some((l) => l.startsWith('Show where it goes')))) bad.push(name + ' (the strip has ' + JSON.stringify(labels) + ')');
        else if (small > 0) bad.push(name + ' (' + small + ' button(s) of the strip under 44 px)');
        else if (over(box, dock) || (pad && pad.height > 0 && over(box, pad)) || over(box, panel)) bad.push(name + ' (the strip lies over the dock, the move buttons or the panel)');
      }
      t.need(bad.length === 0, bad.length + ' of ' + t.parts.length + ' strips of the selected part are wrong at ' + at + ': ' + bad.slice(0, 8).join(' | '));
      t.need(heights.size === 1, 'the strip changes height from part to part at ' + at + ': ' + [...heights].join(', ') + ' px');
      // "More" on the part with the most to say: every fact and both drawings, in a card that stops above the dock and the buttons and scrolls to its end.
      const most = t.parts.find((part) => /MAINBOARD/i.test(part.id) && !/POST|SCREW/i.test(part.id)) ?? t.parts[0];
      g.select(most.id);
      await t.sleep(300);
      const more = t.button('More', document.querySelector('.details'));
      more?.focus();
      more?.click();
      await t.sleep(300);
      const card = document.querySelector('.details');
      const box = card.getBoundingClientRect();
      const dock = document.querySelector('.dock').getBoundingClientRect();
      const pad = document.querySelector('.view-pad')?.getBoundingClientRect();
      const facts = [...card.querySelectorAll('dt, dd')].filter((element) => t.shown(element));
      const map = card.querySelector('.where-map');
      t.need(t.button('Less', card)?.getAttribute('aria-expanded') === 'true', 'at ' + at + ' "More" did not open (its button does not read "Less", expanded)');
      t.need(facts.length === 12 && !!map && map.querySelectorAll('.machine').length === 2, 'at ' + at + ' "More" shows ' + facts.length + ' of 12 facts and ' + (map ? map.querySelectorAll('.machine').length : 0) + ' of 2 drawings');
      t.need(!over(box, dock) && !(pad && pad.height > 0 && over(box, pad)) && box.bottom <= innerHeight, 'at ' + at + ' the card with "More" open lies over the dock or the move buttons: ' + JSON.stringify(t.rect(card)));
      // What does not fit can be reached: the card scrolls, and at its end the last drawing is whole.
      const scrolls = card.scrollHeight > card.clientHeight + 1;
      t.need(!scrolls || getComputedStyle(card).overflowY === 'auto', 'at ' + at + ' the card with "More" open holds ' + card.scrollHeight + ' px, shows ' + card.clientHeight + ' and cannot be scrolled');
      card.scrollTop = card.scrollHeight;
      await t.sleep(100);
      const mapBox = map?.getBoundingClientRect();
      t.need(!!mapBox && mapBox.bottom <= card.getBoundingClientRect().bottom + 0.5, 'at ' + at + ' the last drawing cannot be brought into view by scrolling the card');
      card.scrollTop = 0;
      const opened = { holds: card.scrollHeight, shows: card.clientHeight, card: t.rect(card) };
      if (!window.__values.shot) {
        g.select(null);
        await t.sleep(300);
      }
      await t.settle(12000, 600);
      return { partsTried: t.parts.length, wrong: bad.length, stripHeights: [...heights], moveButtonsOpen: padWanted, layout: document.documentElement.dataset.card, moreOpened: opened, still: window.__values.shot ? most.id : null };
    }, { pad: at.pad, shot: at.shot }),
    wait: 200,
    ...(at.shot ? { shot: at.shot } : {}),
  };
}

function detailsCardSteps(js, specs, back) {
  return [
    ...specs.map((at) => at.strip ? detailsStripStep(js, at) : ({
      name: 'the details card at ' + at.size.join(' x ') + ' (the move buttons ' + at.pad + '), for every part in ' + (at.looks.length === 3 ? 'each of the three looks' : at.looks[0]) + ': every fact, the line that says where the part goes, its button and both drawings show whole, with nothing to scroll',
      size: at.size,
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        await g.walk.ready;
        g.select(null);
        await t.settle(12000, 600);
        // The move buttons, open or put away as this check wants them (at 1280 x 720 a fresh visit starts with them open).
        const toggle = document.querySelector('.pad-toggle');
        const padWas = toggle?.getAttribute('aria-expanded') === 'true';
        const padWanted = window.__values.pad === 'open' ? true : window.__values.pad === 'closed' ? false : padWas;
        if (toggle && padWas !== padWanted) toggle.click();
        await t.sleep(300);
        t.need(!toggle || (document.querySelector('.pad-toggle').getAttribute('aria-expanded') === 'true') === padWanted, 'the move buttons could not be ' + (padWanted ? 'opened' : 'put away') + ' for the check of the details card');
        // The look the page was in before the first of these checks: the last of them puts it back.
        window.__cardLook = window.__cardLook ?? g.look();
        const before = window.__cardLook;
        const sample = t.parts.map((part) => part.id);
        const cut = [];
        let tallest = 0;
        let tallestId = null;
        let room = 0;
        const widths = new Set();
        const steps = g.walk.steps().length > 0;
        for (const look of window.__values.looks) {
          g.setLook(look);
          await t.sleep(400);
          for (const id of sample) {
            g.select(id);
            // (The card is drawn at once; the camera's move to the part is not waited for.)
            await t.sleep(70);
            const card = document.querySelector('.details');
            const map = card?.querySelector('.where-map');
            const name = look + ' ' + id.split('/').slice(1).join('/');
            if (!card || !map || g.selected() !== id) {
              cut.push(name + ' (no card, or no drawing in it)');
              continue;
            }
            const box = card.getBoundingClientRect();
            if (card.scrollHeight > tallest) tallestId = id;
            tallest = Math.max(tallest, card.scrollHeight);
            room = Math.round(parseFloat(getComputedStyle(card).maxHeight));
            widths.add(Math.round(box.width));
            const facts = [...card.querySelectorAll('dt, dd')];
            const out = [...facts, ...map.querySelectorAll('.machine, .spot, .ring, text'), ...card.querySelectorAll('#where-line, #where-button')].filter((element) => element.getBoundingClientRect().bottom > box.bottom + 0.5 || element.getBoundingClientRect().top < box.top - 0.5).length;
            if (facts.length !== 12 || map.querySelectorAll('.machine').length !== 2 || out > 0 || card.scrollHeight > card.clientHeight + 1) cut.push(name + ' (the card holds ' + card.scrollHeight + ' px and shows ' + card.clientHeight + '; ' + out + ' thing(s) cut off)');
            else if (steps && !(card.querySelector('#where-line') && t.shown(card.querySelector('#where-button')))) cut.push(name + ' (no line that says where the part goes, or no "Show where it goes")');
          }
        }
        t.need(cut.length === 0, cut.length + ' of ' + sample.length * window.__values.looks.length + ' details cards cut something off at ' + innerWidth + ' x ' + innerHeight + ' (the move buttons ' + (padWanted ? 'open' : 'put away') + '): ' + cut.slice(0, 8).join(' | '));
        // The card keeps one shape from part to part: it is not wide for one part and narrow for the next.
        t.need(widths.size === 1, 'the details card changes width from part to part at ' + innerWidth + ' x ' + innerHeight + ': ' + [...widths].join(', ') + ' px');
        const dock = document.querySelector('.dock').getBoundingClientRect();
        const pad = document.querySelector('.view-pad')?.getBoundingClientRect();
        const last = document.querySelector('.details').getBoundingClientRect();
        t.need(last.bottom <= dock.top + 0.5 || last.left >= dock.right || last.right <= dock.left, 'the details card runs over the dock');
        t.need(!pad || !(pad.height > 0) || last.bottom <= pad.top + 0.5 || last.left >= pad.right || last.right <= pad.left, 'the details card runs over the move buttons');
        // The still: the tallest card of all (the one with the most to say), as it is drawn at this size.
        let still = null;
        if (window.__values.shot && tallestId) {
          still = tallestId;
          g.select(still);
          await t.sleep(1500);
          await t.settle(12000, 600);
          const card = document.querySelector('.details');
          const map = card.querySelector('.where-map');
          t.need(card.scrollHeight <= card.clientHeight + 1 && map.getBoundingClientRect().bottom <= card.getBoundingClientRect().bottom + 0.5, 'the tallest details card (' + still + ') does not show whole at ' + innerWidth + ' x ' + innerHeight);
        } else {
          g.select(null);
          g.setLook(before);
          await t.sleep(400);
          await t.settle(12000, 600);
        }
        return { partsTried: sample.length, looks: window.__values.looks.length, moveButtonsOpen: padWanted, cutOff: cut.length, tallestCardNeeds: tallest, cardHasRoomFor: room, cardWidths: [...widths], layout: document.documentElement.dataset.card, cardStands: document.documentElement.dataset.cardPlace === 'beside' ? 'beside the move buttons' : padWanted ? 'above the move buttons' : 'above the dock', still };
      }, { pad: at.pad, looks: at.looks, shot: at.shot }),
      wait: 200,
      ...(at.shot ? { shot: at.shot } : {}),
    })),
    {
      name: 'after the checks of the details card: nothing selected, the look as it was, the move buttons put away, back at ' + back.join(' x '),
      size: back,
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        g.select(null);
        if (window.__cardLook) g.setLook(window.__cardLook);
        const toggle = document.querySelector('.pad-toggle');
        if (toggle && toggle.getAttribute('aria-expanded') === 'true') toggle.click();
        await t.sleep(400);
        await t.settle(12000, 600);
        return { look: g.look(), moveButtonsOpen: document.querySelector('.pad-toggle')?.getAttribute('aria-expanded') === 'true' };
      }),
      wait: 200,
    },
  ];
}

function wideSteps(js, late, phone, mid, looks) {
  return [
    {
      name: 'cold load, no input: the blow-up plays by itself and is over within 10 s',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        sessionStorage.removeItem('shotProblems');
        sessionStorage.removeItem('shotNotChecked');
        const firstSeen = { atMs: Math.round(performance.now()), amount: g.exploded(), state: g.autoplay() };
        const samples = [];
        while (g.autoplay() !== 'finished' && performance.now() < 10500) {
          samples.push([Math.round(performance.now()), +g.exploded().toFixed(3), g.autoplay()]);
          await t.sleep(500);
        }
        const info = g.autoplayInfo();
        t.need(info.state === 'finished', 'cold load: auto-play is "' + info.state + '" at ' + Math.round(performance.now()) + ' ms, not finished');
        t.need(info.endedAtMs !== null && info.endedAtMs < 10000, 'cold load: the blow-up ended ' + info.endedAtMs + ' ms after the page started, not within 10 s');
        t.need(g.exploded() === 1, 'cold load: exploded() is ' + g.exploded() + ' after the blow-up, not 1');
        t.need(samples.every((s, i) => i === 0 || s[1] >= samples[i - 1][1]), 'cold load: the amount went backwards during the blow-up');
        t.need(t.parts.every((p) => p.explode), 'the bundle being tested has parts without blow-up data');
        const slider = document.getElementById('blow-apart');
        t.need(!!slider && slider.value === '100' && slider.getAttribute('aria-valuetext') === 'Blown apart', 'the slider does not say "Blown apart" to a screen reader after the blow-up: ' + slider?.value + ' / ' + slider?.getAttribute('aria-valuetext'));
        const shown = document.querySelector('.explode-amount')?.innerText;
        t.need(shown === '100% apart', 'the read-out beside the slider reads "' + shown + '" at full blow-up, not "100% apart"');
        return { firstSeen, info: { state: info.state, readyAtMs: Math.round(info.readyAtMs), startedAtMs: Math.round(info.startedAtMs), endedAtMs: Math.round(info.endedAtMs) }, samples, loadMs: g.stats().loadMs, picks: t.picks, quality: g.quality().tier };
      }),
      wait: 900,
      shot: '01-t1-default',
    },
    {
      name: 'at rest fully blown apart: no frames, every part at box + axis x dist, one dashed line per moving piece that is not a screw; dock and search box',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const drawn = await t.idle('at rest at t = 1');
        const wrong = t.parts.filter((p) => !t.same(g.partBox(p.id), t.fullBox(p.id))).map((p) => p.id);
        t.need(wrong.length === 0, 'at t = 1, ' + wrong.length + ' part(s) are not at box + axis x dist: ' + wrong.slice(0, 3).join(', '));
        const stats = g.stats();
        t.need(stats.trailLines === t.linesBlownApart(), 'dashed lines drawn: ' + stats.trailLines + '; there should be ' + t.linesBlownApart() + ', one for each of the ' + t.movers + ' pieces that moved and is not a screw');
        const dock = t.dockFit('960 x 540');
        t.need(document.querySelector('label[for="blow-apart"]')?.innerText.trim() === 'Blow apart', 'the slider has no visible "Blow apart" label');
        const edgeless = t.edgeless('.dock button');
        t.need(edgeless.length === 0, 'dock buttons without an edge that shows: ' + JSON.stringify(edgeless));
        // The search box: a name that shows, and a hint in the look's own quiet colour.
        const search = document.getElementById('part-search');
        const name = document.querySelector('label[for="part-search"]');
        const nameBox = t.rect(name);
        t.need(!!name && name.innerText.trim() === 'Search parts' && nameBox.w > 20 && nameBox.h >= 12 && getComputedStyle(name).clipPath === 'none', 'the search box has no name a sighted person can see: ' + JSON.stringify(nameBox));
        const rule = t.hintRule(search);
        t.need(!!rule && rule.style.color.includes('--ink-soft') && rule.style.opacity === '1', 'the hint in the search box is not given the look\'s quiet text colour at full strength: ' + (rule ? rule.cssText : 'no ::placeholder rule'));
        const hint = t.colourOf('--ink-soft');
        t.need(t.contrast(hint, getComputedStyle(search).backgroundColor) >= 4.5, 'the hint in the search box has only ' + t.round(t.contrast(hint, getComputedStyle(search).backgroundColor)) + ' to 1 against the box');
        // Wide layout: the page order is panel, details, dock.
        const order = t.pageOrder().map((entry) => entry.what);
        t.need(order.join() === 'panel,dock', 'wide layout with nothing selected: the page order is ' + order.join(', '));
        g.setView('rear');
        return { framesAtRest: drawn, trailLines: stats.trailLines, movers: t.movers, drawCalls: stats.drawCalls, dock, free: t.free(), searchHint: hint };
      }),
      wait: 1600,
      shot: '02-t1-rear',
    },
    {
      name: 'half way, reached from fully blown apart: no frames at rest, half way looks half way, layers in order, units move as one',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        g.setView('three-quarter');
        await t.sleep(1000);
        await t.settle();
        g.explode(0.5);
        await t.settle();
        t.need(g.exploded() === 0.5, 'exploded() is ' + g.exploded() + ' after explode(0.5)');
        t.halfFromOne = t.allBoxes();
        const drawn = await t.idle('at rest at t = 0.5');
        const counts = t.counts();
        // Half way must look half way: a good share of the parts still seated, a good share already out.
        t.need(counts.left >= counts.movable * 0.3, 'at t = 0.5 only ' + counts.left + ' of ' + counts.movable + ' parts have left their seats');
        t.need(counts.seated >= counts.movable * 0.1, 'at t = 0.5 only ' + counts.seated + ' parts are still seated: it looks the same as fully blown apart');
        t.need(counts.arrived <= counts.movable * 0.6, 'at t = 0.5 already ' + counts.arrived + ' of ' + counts.movable + ' parts have arrived: it looks the same as fully blown apart');
        // Layer order: no part of a later layer is further along its trip than the furthest part of the layer before.
        // (A screw that rides with a part is judged by its own share of the way: out of its hole in that part.
        // So is a part that leads others, a lid over what follows it: it goes its own share of the way in its
        // own time, the gap it ends up with over the one that follows it furthest, and from then on rises in
        // step with whichever of them has risen furthest. Which parts those are, the page says; how far
        // each has moved is measured here.)
        const leaders = [];
        // Which parts lead which, the page says (it is how the page paces them). Whether it may say so is
        // checked here from the bundle alone, so a page that called every part a leader would not pass:
        // a part can only lead one that leaves in a later layer, the same way, not as far, and that lies
        // wholly behind it along that way; and the parts led must lie under the parts that lead them, as
        // seen along that way (pieces that set off together, a handle and the panel it is on, lead together).
        const unitBox = (p) => {
          const members = p.explode.unit ? t.parts.filter((each) => each.explode && each.explode.unit === p.explode.unit) : [p];
          return [[0, 1, 2].map((i) => Math.min(...members.map((each) => each.bbox[0][i]))), [0, 1, 2].map((i) => Math.max(...members.map((each) => each.bbox[1][i])))];
        };
        const claims = new Map();
        const share = (p) => {
          const e = p.explode;
          const rides = t.riders.includes(p);
          const moved = t.moved(p.id);
          const led = rides ? [] : g.leads(p.id).map((id) => t.byId[id]).filter((each) => each?.explode);
          if (led.length) {
            const k = e.axis.reduce((best, v, i) => (Math.abs(v) > Math.abs(e.axis[best]) ? i : best), 0);
            const sign = Math.sign(e.axis[k]);
            const own = e.dist - Math.max(...led.map((each) => each.explode.dist));
            const carried = Math.max(...led.map((each) => t.moved(each.id)[k] * sign));
            const ownShare = (moved[k] * sign - carried) / own;
            leaders.push([p.id.split('/').pop(), led.length, Math.round(own), +ownShare.toFixed(2)]);
            t.need(own > 0, 'at t = 0.5 ' + p.id + ' leads parts that travel as far as it does');
            const mine = unitBox(p);
            for (const each of led) {
              const theirs = unitBox(each);
              const sameWay = each.explode.axis.every((v, i) => Math.abs(v - e.axis[i]) < 0.02);
              const behind = sign > 0 ? theirs[1][k] <= mine[0][k] + 1 : theirs[0][k] >= mine[1][k] - 1;
              t.need(sameWay && each.explode.layer > e.layer && each.explode.dist < e.dist && behind, 'the page says ' + p.id + ' leads ' + each.id + ', which the bundle does not bear out: same way ' + sameWay + ', layers ' + e.layer + ' then ' + each.explode.layer + ', travel ' + e.dist + ' then ' + each.explode.dist + ', wholly behind it ' + behind);
              const claim = claims.get(each.id) ?? { k, boxes: [], theirs };
              claim.boxes.push(mine);
              claims.set(each.id, claim);
            }
            t.need(moved[k] * sign >= carried - 1e-6, 'at t = 0.5 ' + p.id + ' is behind a part it leads: it has moved ' + t.round(moved[k] * sign) + ' mm, one of them ' + t.round(carried) + ' mm');
            return ownShare;
          }
          const base = rides ? t.moved(e.host) : [0, 0, 0];
          const whole = rides ? t.ownShare(p) : e.axis.map((a) => a * e.dist);
          const k = whole.reduce((best, v, i) => (Math.abs(v) > Math.abs(whole[best]) ? i : best), 0);
          return (moved[k] - base[k]) / whole[k];
        };
        const layers = [...new Set(t.movable.map((p) => p.explode.layer))].sort((a, b) => a - b);
        const byLayer = layers.map((layer) => {
          const shares = t.movable.filter((p) => p.explode.layer === layer).map(share);
          return [layer, +Math.min(...shares).toFixed(2), +Math.max(...shares).toFixed(2)];
        });
        t.need(byLayer.every((row, i) => i === 0 || row[2] <= byLayer[i - 1][2] + 1e-9), 'at t = 0.5 a later layer is further along than the layer before it: ' + JSON.stringify(byLayer));
        // Each part that is led lies under the parts that lead it, taken together, as seen along the way out.
        let notUnder = 0;
        for (const [id, claim] of claims) {
          const all = [[0, 1, 2].map((i) => Math.min(...claim.boxes.map((box) => box[0][i]))), [0, 1, 2].map((i) => Math.max(...claim.boxes.map((box) => box[1][i])))];
          const under = [0, 1, 2].filter((i) => i !== claim.k).every((i) => Math.min(all[1][i], claim.theirs[1][i]) - Math.max(all[0][i], claim.theirs[0][i]) > 0);
          if (!under) notUnder += 1;
          t.need(under, 'the page says ' + id + ' is led by parts it does not lie under, as seen along the way out');
        }
        // And only a few parts lead: the rest are judged by the plain rule above.
        t.need(leaders.length <= t.movable.length * 0.1, leaders.length + ' of ' + t.movable.length + ' parts are said to lead others: the order of the layers is hardly checked');
        // Parts that share a unit (a group id or a part id) have moved by exactly the same amount.
        const offset = (p) => JSON.stringify(g.partBox(p.id)[0].map((v, k) => +(v - p.bbox[0][k]).toFixed(6)));
        const units = [...new Set(t.movable.map((p) => p.explode.unit).filter(Boolean))];
        const apart = units.filter((unit) => new Set(t.movable.filter((p) => p.explode.unit === unit).map(offset)).size !== 1);
        t.need(apart.length === 0, 'at t = 0.5 the parts of a unit have come apart: ' + apart.join(', '));
        if (t.picks.declared.length) t.need(new Set(t.picks.declared.map((id) => offset(t.byId[id]))).size === 1, 'the unit named after one of its own parts does not move as one piece');
        const screws = t.ridersCheck('at t = 0.5');
        return { amount: g.exploded(), framesAtRest: drawn, counts, byLayerMinMaxShare: byLayer, partsThatLeadOthers: leaders, partsLed: claims.size, ledButNotUnder: notUnder, units: units.length, declaredUnitParts: t.picks.declared.length, screws, readOut: document.querySelector('.explode-amount')?.innerText, trailLines: g.stats().trailLines };
      }),
      wait: 300,
      shot: '03-t05-default',
    },
    {
      name: 'an eighth of the way: the screws are out of their holes and no further; how far back the camera is at five places on the slider',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        // The camera's distance while it holds the whole model, and how high the model reaches.
        const upAxis = t.axisOf(t.file.up).axis;
        const cameraDistance = {};
        const modelHeight = {};
        for (const amount of [0, 0.125, 0.25, 0.5, 1]) {
          g.explode(amount);
          const name = Math.round(amount * 1000) / 10 + '%';
          cameraDistance[name] = Math.round(g.viewpoint().distance);
          modelHeight[name] = Math.round(Math.max(...t.parts.map((p) => g.partBox(p.id)[1][upAxis])) - t.file.bbox[0][upAxis]);
        }
        g.explode(0.125);
        await t.settle();
        return { amount: g.exploded(), counts: t.counts(), screws: t.ridersCheck('at t = 0.125'), trailLines: g.stats().trailLines, cameraDistance, modelHeightMm: modelHeight };
      }),
      wait: 200,
      shot: '03a0-t0125-default',
    },
    {
      name: 'a quarter of the way: how many parts have left and arrived; the screws ride with the part they held',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        g.explode(0.25);
        await t.settle();
        return { amount: g.exploded(), counts: t.counts(), screws: t.ridersCheck('at t = 0.25'), trailLines: g.stats().trailLines };
      }),
      wait: 200,
      shot: '03a-t025-default',
    },
    {
      name: 'three quarters of the way: how many parts have left and arrived',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        g.explode(0.75);
        await t.settle();
        return { amount: g.exploded(), counts: t.counts(), screws: t.ridersCheck('at t = 0.75'), trailLines: g.stats().trailLines };
      }),
      wait: 200,
      shot: '03b-t075-default',
    },
    {
      name: 'assembled: no frames at rest, every part home, no dashed lines',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        g.explode(0);
        await t.settle();
        const drawn = await t.idle('at rest at t = 0');
        const away = t.parts.filter((p) => !t.same(g.partBox(p.id), p.bbox)).length;
        t.need(away === 0, 'at t = 0, ' + away + ' part(s) are not where parts.json puts them');
        t.need(g.stats().trailLines === 0, 'at t = 0 there are still ' + g.stats().trailLines + ' dashed lines');
        const shown = document.querySelector('.explode-amount')?.innerText;
        t.need(shown === '0% apart' && document.getElementById('blow-apart').getAttribute('aria-valuetext') === 'Assembled', 'assembled: the read-out reads "' + shown + '" and the slider says "' + document.getElementById('blow-apart').getAttribute('aria-valuetext') + '"');
        // The camera's own view of the whole assembled model, for later steps to compare with.
        window.__home = g.viewpoint();
        return { amount: g.exploded(), framesAtRest: drawn, shadowDraws: g.stats().shadowDraws, viewpoint: g.viewpoint() };
      }),
      wait: 300,
      shot: '04-t0-default',
    },
    {
      name: 'half way again, reached from assembled: every box identical to the first time',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        g.explode(0.5);
        await t.settle();
        const halfFromZero = t.allBoxes();
        t.need(halfFromZero === t.halfFromOne, 'explode(0.5) reached from 0 and from 1 gives different partBox values');
        g.explode(0);
        await t.settle();
        return { identical: halfFromZero === t.halfFromOne, boxesCompared: t.parts.length };
      }),
    },
    {
      name: 'assembled: a part hidden inside is selected and the parts in its way fade',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const id = t.picks.hidden;
        g.select(id);
        await t.sleep(1600);
        await t.settle();
        const ghosts = g.ghosted();
        t.need(ghosts.length > 0, 'hidden part selected while assembled: nothing was faded');
        t.need(ghosts.includes(t.picks.lid), 'hidden part selected while assembled: the part on top (' + t.picks.lid + ') was not faded');
        t.need(!ghosts.includes(id), 'the selected part itself was faded');
        const fading = t.ghostsDrawn('hidden part selected while assembled');
        t.wordsAway('hidden part selected while assembled');
        t.ownLine('hidden part selected while assembled');
        const marker = t.markerOn(id, 'hidden part');
        const drawn = await t.idle('hidden part selected, at rest');
        document.getElementById('stage').focus();
        return { selected: id, ghosted: ghosts.length, some: ghosts.slice(0, 6).map((each) => each.split('/').pop()), window: fading.window, marker, card: t.rect('.details'), span: g.partSpan(id), framesAtRest: drawn };
      }),
      wait: 200,
      shot: '05-hidden-part-ghosted',
    },
    { name: 'a real Escape key', key: 'Escape', wait: 1500 },
    {
      name: 'Escape cleared the selection: faded parts are back and the camera has flown back to the whole model',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        await t.settle();
        t.need(g.selected() === null, 'Escape did not clear the selection');
        t.need(g.ghosted().length === 0, 'after clearing the selection ' + g.ghosted().length + ' part(s) are still faded');
        t.ghostsDrawn('selection cleared');
        t.need(t.ring() === null, 'the mark still shows with nothing selected');
        const now = g.viewpoint();
        const home = window.__home;
        t.need(Math.abs(now.distance / home.distance - 1) < 0.01 && Math.abs(now.turnDeg - home.turnDeg) < 0.5 && Math.abs(now.tiltDeg - home.tiltDeg) < 0.5, 'after Escape the camera is not back on the whole model: ' + JSON.stringify(now) + ' against ' + JSON.stringify(home));
        // The floor words were put away while the camera held the part; they are back, whole.
        t.wordsRead('selection cleared');
        const drawn = await t.idle('selection cleared, at rest');
        return { selected: g.selected(), ghosted: g.ghosted().length, viewpoint: now, home, framesAtRest: drawn };
      }),
      wait: 100,
      shot: '06-cleared-back-to-whole-model',
    },
    {
      name: 'assembled: a lid screw selected; the details card shows every fact and the where-drawing, in words of 12 px or more',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const id = t.picks.screw;
        const part = t.byId[id];
        g.select(id);
        await t.sleep(1600);
        await t.settle();
        const marker = t.markerOn(id, 'screw while assembled');
        t.surroundings(id, 'screw while assembled');
        t.wordsAway('screw while assembled');
        t.ownLine('screw while assembled');
        const span = g.partSpan(id);
        t.need(t.same(g.partBox(id), part.bbox), 'assembled: the selected screw is not in its seat');
        const card = document.querySelector('.details');
        const cardBox = card.getBoundingClientRect();
        // Every fact is in view without scrolling; if anything is cut off, it is the drawing.
        const facts = [...card.querySelectorAll('dt, dd')];
        const cut = facts.filter((element) => element.getBoundingClientRect().bottom > cardBox.bottom + 0.5 || element.getBoundingClientRect().top < cardBox.top - 0.5).map((element) => element.innerText.slice(0, 24));
        t.need(facts.length === 12 && cut.length === 0, 'the details card cuts off ' + cut.length + ' of its ' + facts.length + ' facts at ' + innerWidth + ' x ' + innerHeight + ': ' + cut.join(' | '));
        const dock = document.querySelector('.dock').getBoundingClientRect();
        t.need(cardBox.bottom <= dock.top || cardBox.left >= dock.right || cardBox.right <= dock.left, 'the details card runs over the dock');
        const map = card.querySelector('.where-map');
        const mapBox = map?.getBoundingClientRect();
        t.need(!!map && mapBox.width > 60 && mapBox.height > 40 && mapBox.top < cardBox.bottom - 20, 'the where-drawing is missing from the details card: ' + JSON.stringify(t.rect(map)));
        t.need(map.getBoundingClientRect().top > card.querySelector('dl').getBoundingClientRect().bottom - 1, 'the where-drawing is not under the facts');
        // Whole, not just begun: both drawings (from above and from the side), their marks and their
        // words are inside the card without scrolling, under the line that says which step fits the
        // part and the button "Show where it goes" (when the model has step-by-step instructions).
        await g.walk.ready;
        const outside = [...map.querySelectorAll('.machine, .spot, .ring, text')].filter((element) => element.getBoundingClientRect().bottom > cardBox.bottom + 0.5 || element.getBoundingClientRect().top < cardBox.top - 0.5).length;
        t.need(map.querySelectorAll('.machine').length === 2 && outside === 0 && mapBox.bottom <= cardBox.bottom + 0.5 && card.scrollHeight <= card.clientHeight + 1, 'the where-drawing is cut off in the details card at ' + innerWidth + ' x ' + innerHeight + ': ' + outside + ' of its shapes and words are out of view; the card holds ' + card.scrollHeight + ' px and shows ' + card.clientHeight);
        if (g.walk.check().result !== 'none' && g.walk.steps().length > 0) {
          const line = card.querySelector('#where-line');
          const button = card.querySelector('#where-button');
          t.need(!!line && /^Goes in at step \d+: /.test(line.innerText.trim()) && t.shown(button) && button.innerText.trim().startsWith('Show where it goes'), 'the details card does not say which step fits the part, or has no "Show where it goes": ' + line?.innerText);
          t.need(!!line && line.getBoundingClientRect().bottom <= map.getBoundingClientRect().top && button.getBoundingClientRect().bottom <= map.getBoundingClientRect().top, 'the line that says where the part goes, or its button, is not above the drawing');
        }
        const words = [...map.querySelectorAll('text')].map((element) => [element.textContent.trim(), parseFloat(getComputedStyle(element).fontSize)]);
        t.need(words.length === 4 && words.every((word) => word[1] >= 12), 'words in the where-drawing smaller than 12 px: ' + JSON.stringify(words));
        // FRONT and REAR do not run into each other.
        const [front, rear] = [...map.querySelectorAll('text')].slice(0, 2).map((element) => element.getBoundingClientRect());
        t.need(front.right + 4 <= rear.left, 'FRONT and REAR touch in the where-drawing: ' + t.round(front.right) + ' against ' + t.round(rear.left));
        t.need(mapBox.right <= cardBox.right + 0.5 && [...map.querySelectorAll('text')].every((element) => element.getBoundingClientRect().right <= cardBox.right), 'the where-drawing or its words run out of the card');
        t.need(map.querySelectorAll('.ring').length === 2, 'the where-drawing does not ring the screw in both views');
        // The mark sits where parts.json says the screw is: along the machine from front to rear.
        const frontAxis = t.axisOf(t.file.front);
        const length = t.file.bbox[1][frontAxis.axis] - t.file.bbox[0][frontAxis.axis];
        const middle = (part.bbox[0][frontAxis.axis] + part.bbox[1][frontAxis.axis]) / 2;
        const fromFront = frontAxis.sign < 0 ? (middle - t.file.bbox[0][frontAxis.axis]) / length : (t.file.bbox[1][frontAxis.axis] - middle) / length;
        const outline = map.querySelector('.machine').getBoundingClientRect();
        const spot = map.querySelector('.spot').getBoundingClientRect();
        const drawnAt = (spot.left + spot.width / 2 - outline.left) / outline.width;
        t.need(Math.abs(drawnAt - fromFront) < 0.06, 'the where-drawing puts the screw ' + Math.round(drawnAt * 100) + '% of the way back; parts.json says ' + Math.round(fromFront * 100) + '%');
        // The drawing marks the part in the colour the part takes on in the 3D view, not in the blue of the page's controls; a dark edge carries it where colour cannot.
        const mark = getComputedStyle(map.querySelector('.spot'));
        t.need(t.contrast(mark.fill, t.colourOf('--selected')) < 1.02, 'the where-drawing marks the part in ' + mark.fill + ', not in the colour of the selected part, ' + t.colourOf('--selected'));
        t.need(t.contrast(t.colourOf('--selected'), t.colourOf('--accent')) > 1.3, 'the colour of the selected part (' + t.colourOf('--selected') + ') cannot be told from the colour of the page controls (' + t.colourOf('--accent') + ')');
        t.need(parseFloat(mark.strokeWidth) >= 1 && t.contrast(mark.stroke, getComputedStyle(map.querySelector('.machine')).fill) >= 4.5, 'the mark in the where-drawing has no dark edge: ' + mark.strokeWidth + ' ' + mark.stroke);
        // Wide layout with a part selected: the page order is panel, details, dock.
        const order = t.pageOrder().map((entry) => entry.what);
        t.need(order.join() === 'panel,details-live,dock', 'wide layout: the page order is ' + order.join(', ') + ', not panel, details, dock');
        const edgeless = t.edgeless('.details button, .look-option, .sheet-toggle');
        t.need(edgeless.length === 0, 'buttons without an edge that shows: ' + JSON.stringify(edgeless));
        const clear = t.button('Clear', card);
        clear.focus();
        return { marker, span: { w: t.round(span.width), h: t.round(span.height) }, card: t.rect(card), map: t.rect(map), words, fromFront: +fromFront.toFixed(3), drawnAt: +drawnAt.toFixed(3), ghosted: g.ghosted().length, focusOn: document.activeElement?.innerText, quietButtonsWithoutEdge: edgeless.map((each) => each.what) };
      }),
      wait: 200,
      shot: '07-screw-selected-assembled',
    },
    { name: 'a real Enter key on the Clear button', key: 'Enter', wait: 1500 },
    {
      name: 'Clear by keyboard: the keyboard is on that part\'s row in the list, and the camera is back on the whole model',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        await t.settle();
        t.need(g.selected() === null, 'Enter on Clear did not clear the selection');
        const active = document.activeElement;
        const wanted = String(t.indexOf(t.picks.screw));
        t.need(!!active && active.classList.contains('part-row') && active.dataset.row === wanted, 'after Clear the keyboard is on ' + (active === document.body ? 'nothing (the page body)' : active?.tagName + '.' + active?.className + ' row ' + active?.dataset?.row) + ', not on row ' + wanted + ' of the parts list');
        const now = g.viewpoint();
        const home = window.__home;
        t.need(Math.abs(now.distance / home.distance - 1) < 0.01, 'after Clear the camera is not back on the whole model: distance ' + Math.round(now.distance) + ' against ' + Math.round(home.distance));
        // The person moved the view after selecting: then Clear leaves the camera where they put it.
        g.select(t.picks.screw);
        await t.sleep(1500);
        await t.settle();
        g.nudge({ turn: 1 });
        await t.sleep(500);
        await t.settle();
        const moved = g.viewpoint();
        g.select(null);
        await t.sleep(400);
        await t.settle();
        const after = g.viewpoint();
        t.need(Math.abs(after.distance / moved.distance - 1) < 0.001 && Math.abs(after.turnDeg - moved.turnDeg) < 0.1, 'the person had turned the view, yet clearing the selection moved the camera: ' + JSON.stringify(moved) + ' to ' + JSON.stringify(after));
        g.setView('three-quarter');
        return { focusOn: active?.innerText?.replace(/\n+/g, ' | '), row: active?.dataset?.row, wantedRow: wanted, backHome: Math.round(now.distance), afterPersonMovedView: { before: Math.round(moved.distance), after: Math.round(after.distance) } };
      }),
      wait: 1200,
    },
    {
      name: 'blown apart: a part of a unit selected; the camera frames it where it is now',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const id = t.picks.unitPart;
        g.explode(1);
        await t.sleep(900);
        await t.settle();
        g.select(id);
        await t.sleep(1600);
        await t.settle();
        t.need(t.same(g.partBox(id), t.fullBox(id)), 'the selected part of a unit is not at its blown-apart place');
        const marker = t.markerOn(id, 'part of a unit while blown apart');
        // (Whether anything is in its way from here depends on how far the blow-up lifts the parts above it; what is listed must be what is drawn faded.)
        t.ghostsDrawn('part of a unit while blown apart');
        t.wordsAway('part of a unit while blown apart');
        const line = t.ownLine('part of a unit while blown apart');
        // A long part is not drawn from edge to edge: the machine round it stays in view.
        const span = g.partSpan(id);
        const f = t.free();
        t.need(Math.max(span.width, span.height) <= Math.min(f.right - f.left, f.bottom - f.top) * 0.5 + 1, 'the selected part is drawn ' + Math.round(Math.max(span.width, span.height)) + ' px across, more than half the short side of the free area ' + JSON.stringify(f));
        return { selected: id, marker, span, line, card: t.rect('.details'), ghosted: g.ghosted().length, viewpoint: g.viewpoint() };
      }),
      wait: 200,
      shot: '08-unit-part-selected-blown',
    },
    {
      name: 'blown apart, seen from straight above: a part that lies under the part on top is selected, and the part on top is taken off the picture; both floor words read the right way up',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const id = t.picks.covered;
        if (!id) {
          t.skip('fading while blown apart: this guide has no part that lies well inside the outline of the part on top');
          return { notChecked: true };
        }
        g.select(id);
        await t.sleep(1600);
        await t.settle();
        g.setView('top');
        await t.sleep(1300);
        await t.settle();
        t.need(t.same(g.partBox(id), t.fullBox(id)) && t.same(g.partBox(t.picks.lid), t.fullBox(t.picks.lid)), 'the parts are not at their blown-apart places for this step');
        const view = g.viewpoint();
        t.need(view.tiltDeg > 85, 'the view from above is tilted only ' + t.round(view.tiltDeg) + ' degrees');
        const ghosts = g.ghosted();
        t.need(ghosts.includes(t.picks.lid), 'blown apart and seen from straight above, ' + id + ' lies under ' + t.picks.lid + ', yet that part was not faded (' + ghosts.length + ' part(s) were)');
        t.need(!ghosts.includes(id), 'the selected part itself was faded');
        // From straight above the part on top is not given a window (a small hole in a big plate): it is not drawn at all.
        const fading = t.ghostsDrawn('a part under the part on top, blown apart, seen from above');
        const lidDrawn = g.fadedParts().find((each) => each.id === t.picks.lid);
        t.need(lidDrawn?.opacity === 0 && g.fadeWindow() === null, 'seen from straight above, the part on top is still drawn (' + JSON.stringify(lidDrawn) + ') or there is a window through it (' + JSON.stringify(g.fadeWindow()) + ')');
        t.markerOn(id, 'a part under the part on top, seen from above');
        // The camera was moved to another view by the person: the words follow the usual rule, whole or put away; and they read the right way up.
        const words = t.wordsWhole('a part under the part on top, seen from above');
        const upright = t.wordsUpright('a part under the part on top, seen from above');
        const drawn = await t.idle('a part under the part on top selected, seen from above, at rest');
        // Back at an angle the part on top is drawn again, with a window in it or out of the way.
        return { selected: id, under: t.picks.lid, ghosted: ghosts.length, some: ghosts.slice(0, 6).map((each) => each.split('/').pop()), partOnTopDrawnAt: lidDrawn?.opacity, window: fading.window, words, upright, tilt: Math.round(view.tiltDeg), framesAtRest: drawn };
      }),
      wait: 200,
      shot: '08b-part-under-the-lid-from-above',
    },
    {
      name: 'back to the angled view of the whole model',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        g.setView('three-quarter');
        await t.sleep(1300);
        await t.settle();
        // Seen at an angle again, nothing is taken off the picture any more: a part still in the way is see-through in a window.
        const gone = g.fadedParts().filter((each) => each.opacity === 0).map((each) => each.id);
        t.need(gone.length === 0, 'back at the angled view, ' + gone.length + ' part(s) are still taken off the picture: ' + gone.slice(0, 3).join(', '));
        const fading = t.ghostsDrawn('a part under the part on top, back at the angled view');
        return { viewpoint: g.viewpoint(), sight: t.inSight('a part under the part on top, back at the angled view'), window: fading.window };
      }),
    },
    {
      name: 'blown apart: a lid screw selected; the mark is on it where it is now, clear of every panel; a second part in the picture tells where it is',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const id = t.picks.screw;
        g.select(id);
        await t.sleep(1600);
        await t.settle();
        const box = g.partBox(id);
        t.need(t.same(box, t.fullBox(id)), 'the selected screw is at ' + JSON.stringify(box) + ', not at its blown-apart place ' + JSON.stringify(t.fullBox(id)));
        const marker = t.markerOn(id, 'screw while blown apart');
        const span = g.partSpan(id);
        t.need(marker?.ring.label === t.byId[id].name, 'the name tag reads "' + marker?.ring.label + '", not "' + t.byId[id].name + '"');
        t.labelJoined('screw while blown apart');
        t.need(g.stats().trailLines === t.linesBlownApart(), 'with a screw selected there are ' + g.stats().trailLines + ' dashed lines, not ' + t.linesBlownApart() + ' (the other pieces, and this screw)');
        t.surroundings(id, 'screw while blown apart');
        const tells = t.landmarkOn('screw while blown apart');
        t.wordsAway('screw while blown apart');
        const line = t.ownLine('screw while blown apart');
        const drawn = await t.idle('screw selected while blown apart, at rest');
        return { box, marker, span: { w: t.round(span.width), h: t.round(span.height) }, line, tellsWhere: tells, where: document.querySelector('.details dl')?.innerText.replace(/\n+/g, ' | '), framesAtRest: drawn };
      }),
      wait: 200,
      shot: '09-screw-selected-blown',
    },
    {
      name: 'a part selected while the slider is dragged: the fading is looked at again only now and then, and once more at rest',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const before = g.stats();
        const framesBefore = g.frames();
        const started = performance.now();
        // 24 slider steps, each one drawn before the next (what a drag does).
        for (let i = 1; i <= 24; i++) {
          g.explode(1 - i / 48);
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        }
        const dragMs = performance.now() - started;
        const during = g.stats().ghostCasts - before.ghostCasts;
        const frames = g.frames() - framesBefore;
        await t.settle();
        const total = g.stats().ghostCasts - before.ghostCasts;
        // At most one look every 120 ms while the drag lasts, and at least one once it is over.
        t.need(during <= Math.ceil(dragMs / 120) + 1, 'during a drag of ' + Math.round(dragMs) + ' ms the lines of sight were cast ' + during + ' times (one every 120 ms was the most wanted)');
        t.need(total >= 1 && total > during - 1, 'after the drag the fading was not looked at again: ' + total + ' in all, ' + during + ' during the drag');
        const drawn = await t.idle('after a drag with a part selected');
        g.explode(1);
        await t.settle();
        return { steps: 24, dragMs: Math.round(dragMs), framesDrawn: frames, castsDuringDrag: during, castsInAll: total, msPerCast: t.round((g.stats().ghostCastMs - before.ghostCastMs) / Math.max(1, total)), framesAtRest: drawn };
      }),
    },
    {
      name: 'blown apart, nothing selected: where the lifted-off part is, for a real click',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        g.select(null);
        g.setView('three-quarter');
        await t.sleep(1200);
        await t.settle();
        const spot = g.screenPos(t.picks.lid);
        t.need(!!spot && spot.visible && t.at(spot) === 'stage', 'the part to click is off screen or under a panel: ' + JSON.stringify(spot) + ' ' + (spot ? t.at(spot) : ''));
        return { clicking: t.picks.lid, at: spot && { x: Math.round(spot.x), y: Math.round(spot.y) } };
      }),
      click: 'window.__guide.screenPos(window.__t.picks.lid)',
      wait: 1500,
    },
    {
      name: 'the real click on a part that has moved selected that part',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        await t.settle();
        t.need(g.selected() === t.picks.lid, 'clicking the blown-out part selected ' + g.selected() + ', not ' + t.picks.lid);
        const marker = t.markerOn(t.picks.lid, 'clicked part');
        // No slice of FRONT or REAR sticks out from under the details card, the dock or the side panel.
        t.wordsAway('clicked part');
        return { selected: g.selected(), marker, line: t.ownLine('clicked part') };
      }),
      wait: 100,
      shot: '10-clicked-moved-part',
    },
    {
      name: 'nothing selected; where the "Assembled" button is, for a real click',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        g.select(null);
        await t.sleep(400);
        await t.settle();
        return { button: t.rect(t.button('Assembled')) };
      }),
      click: "window.__t.centre(window.__t.button('Assembled'))",
      wait: 400,
    },
    {
      name: '"Assembled" closes the model by itself and then rests; three real arrow keys on the slider',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const midway = g.exploded();
        t.need(midway > 0 && midway < 1, 'just after pressing "Assembled" the amount is ' + midway + ': it should be on its way, not there already');
        const start = performance.now();
        while (g.exploded() !== 0 && performance.now() - start < 6000) await t.sleep(100);
        const took = Math.round(performance.now() - start) + 400;
        t.need(g.exploded() === 0, '"Assembled" left the amount at ' + g.exploded());
        await t.settle();
        const drawn = await t.idle('after "Assembled", at rest', 800);
        document.getElementById('blow-apart').focus();
        return { midway: +midway.toFixed(2), tookMs: took, framesAtRest: drawn, focus: document.activeElement?.id };
      }),
      key: ['ArrowRight', 'ArrowRight', 'ArrowRight'],
      wait: 600,
    },
    {
      name: 'the slider by keyboard: 3% apart, focus ring inside its own box',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        t.need(g.exploded() === 0.03, 'three presses of the right arrow on the slider gave ' + g.exploded() + ', not 0.03');
        const shown = document.querySelector('.explode-amount')?.innerText;
        const input = document.getElementById('blow-apart');
        t.need(shown === '3% apart' && input.getAttribute('aria-valuetext') === '3% apart', 'at 3% the read-out reads "' + shown + '" and the slider says "' + input.getAttribute('aria-valuetext') + '"');
        const top = input.getBoundingClientRect().top;
        const above = [document.querySelector('label[for="blow-apart"]'), document.querySelector('.explode-amount')].map((element) => element.getBoundingClientRect().bottom);
        const offset = parseFloat(getComputedStyle(input).outlineOffset);
        t.need(document.activeElement === input && getComputedStyle(input).outlineStyle === 'solid', 'the slider shows no focus ring while it has the keyboard');
        t.need(offset < 0 && above.every((bottom) => bottom <= top + 0.5), 'the slider focus ring runs through the words above it: ring offset ' + offset + ', words end at ' + above.join(' and ') + ', slider starts at ' + top);
        return { afterThreeArrows: g.exploded(), shown, autoplay: g.autoplay(), ringOffset: offset };
      }),
      wait: 100,
      shot: '11-slider-by-keyboard',
    },
    { name: 'a real click on Replay', click: "window.__t.centre(window.__t.button('Replay'))", wait: 1200 },
    {
      name: 'Replay plays; a control pressed with a click alone (as assistive tech does) stops it; Replay pressed the same way plays again',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const during = { amount: +g.exploded().toFixed(3), state: g.autoplay() };
        t.need(during.state === 'playing', 'after a real click on Replay the state is ' + during.state);
        // No key and no pointer event: only "click", which is all a screen reader or a switch sends.
        t.button('Front').click();
        const stoppedAt = g.exploded();
        const stopped = { amount: +stoppedAt.toFixed(3), state: g.autoplay() };
        t.need(stopped.state === 'stopped' && stoppedAt > 0 && stoppedAt < 1, 'a view button pressed with a click alone did not stop the blow-up: ' + JSON.stringify(stopped));
        await t.sleep(700);
        t.need(g.exploded() === stoppedAt, 'the blow-up kept moving after it was stopped: ' + stoppedAt + ' to ' + g.exploded());
        t.button('Replay').click();
        const again = g.autoplay();
        t.need(again === 'playing', 'Replay pressed with a click alone left the state as ' + again);
        const start = performance.now();
        while (g.autoplay() === 'playing' && performance.now() - start < 9000) await t.sleep(200);
        t.need(g.autoplay() === 'finished' && g.exploded() === 1, 'Replay ended as ' + g.autoplay() + ' at ' + g.exploded());
        g.setView('three-quarter');
        await t.sleep(900);
        await t.settle();
        return { during, stoppedByClick: stopped, replayByClick: again, endedAs: g.autoplay(), amount: g.exploded(), playedMs: Math.round(g.autoplayInfo().endedAtMs - g.autoplayInfo().startedAtMs) };
      }),
    },
    {
      name: '"Move view" is closed; where it is, for a real click',
      eval: js(async () => {
        const t = await window.__setup();
        window.__freeBefore = t.free();
        t.need(document.querySelector('.view-pad') === null, 'the move buttons are open before "Move view" was pressed');
        return { toggle: t.rect(t.button('Move view')), expanded: t.button('Move view').getAttribute('aria-expanded') };
      }),
      click: "window.__t.centre(window.__t.button('Move view'))",
      wait: 1200,
    },
    {
      name: '"Move view" opened six move buttons with edges that show; they count as covered area; "Turn right" turns 15 degrees',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        await t.settle();
        const buttons = [...document.querySelectorAll('.view-pad .pad-moves button')].map((b) => ({ label: b.innerText.trim(), ...t.rect(b) }));
        t.need(buttons.length === 6, 'expected 6 move buttons, found ' + buttons.length);
        t.need(buttons.every((b) => b.w >= 44 && b.h >= 44), 'a move button is smaller than 44 px');
        t.need(t.button('Move view').getAttribute('aria-expanded') === 'true', '"Move view" does not say it is open');
        const edgeless = t.edgeless('.dock button, .view-pad button');
        t.need(edgeless.length === 0, 'buttons without an edge that shows: ' + JSON.stringify(edgeless));
        t.dockFit('960 x 540 with the move buttons open');
        const pad = t.rect('.view-pad');
        const free = t.free();
        const clear = free.right <= pad.x + 1 || free.bottom <= pad.y + 1 || free.left >= pad.x + pad.w - 1 || free.top >= pad.y + pad.h - 1;
        t.need(clear, 'the free area ' + JSON.stringify(free) + ' runs under the move buttons ' + JSON.stringify(pad));
        const before = g.viewpoint();
        t.button('Turn right').click();
        await t.sleep(600);
        await t.settle();
        const turned = t.round(g.viewpoint().turnDeg - before.turnDeg);
        t.need(Math.abs(turned - 15) < 0.5, '"Turn right" turned the view by ' + turned + ' degrees');
        // With a menu open and the view turned by the person, a floor word is whole or put away, never cut by a panel.
        const words = t.wordsWhole('"Move view" open, the view turned by the person');
        // Closer still, so that the words run out of the free area: they are put away, and come back when the whole model is framed again.
        g.nudge({ zoom: 3 });
        await t.sleep(700);
        await t.settle();
        const close = t.wordsWhole('"Move view" open, zoomed in by the person');
        g.nudge({ zoom: -3 });
        await t.sleep(700);
        await t.settle();
        return { pad, free, freeBefore: window.__freeBefore, labels: buttons.map((b) => b.label), turned, words, wordsZoomedIn: close };
      }),
      wait: 100,
      shot: '12-move-view-open',
    },
    {
      name: 'a report with a bad entry: the guide still opens and the page says the check is unavailable',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        t.button('Move view').click();
        const real = window.fetch;
        window.fetch = (input, init) => {
          const address = String(input instanceof Request ? input.url : input);
          if (!address.includes('guides/report-test/')) return real(input, init);
          if (address.endsWith('_report.json')) {
            const bad = { v: 1, id: 'report-test', result: 'warn', checks: [{ code: 'A', level: 'warn', message: 'fine' }, { code: 'B' }, null] };
            return Promise.resolve(new Response(JSON.stringify(bad), { status: 200, headers: { 'content-type': 'application/json' } }));
          }
          return real(address.replace('guides/report-test/', 'guides/' + t.picks.guide + '/'), init);
        };
        location.hash = '#/g/report-test';
        await t.sleep(400);
        await g.ready;
        await t.sleep(400);
        const summary = document.querySelector('.check summary')?.innerText.trim();
        const parts = g.stats().parts;
        t.need(summary === 'Model check unavailable', 'with a bad report entry the section reads "' + summary + '"');
        t.need(parts === t.parts.length, 'with a bad report the guide has ' + parts + ' parts on stage');
        window.fetch = real;
        location.hash = '#/g/' + t.picks.guide;
        await t.sleep(400);
        await g.ready;
        await t.sleep(400);
        const back = document.querySelector('.check summary')?.innerText.trim();
        t.need(/^Model check: /.test(back ?? ''), 'back on the real guide the section reads "' + back + '"');
        g.explode(0);
        return { withBadReport: summary, partsOnStage: parts, backOnRealGuide: back };
      }),
      wait: 600,
    },
    {
      name: 'cold load again; wait for the blow-up to be under way, then a real key',
      reload: true,
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const start = performance.now();
        while (!(g.autoplay() === 'playing' && g.exploded() > 0.12) && performance.now() - start < 9000) await t.sleep(50);
        return { state: g.autoplay(), amount: +g.exploded().toFixed(3), atMs: Math.round(performance.now()) };
      }),
      key: 'Escape',
      wait: 900,
    },
    {
      name: 'the key stopped the blow-up where it was; then a tier with a shadow and back: graphics memory is given back',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const amount = g.exploded();
        t.need(g.autoplay() === 'stopped', 'after a key press during the blow-up the state is ' + g.autoplay());
        t.need(amount > 0 && amount < 1, 'after a key press during the blow-up the amount is ' + amount);
        await t.settle();
        const drawn = await t.idle('blow-up stopped by a key, at rest');
        t.need(g.exploded() === amount, 'the amount moved after the blow-up was stopped: ' + amount + ' to ' + g.exploded());
        // Low has no shadow map and no extra passes. Medium has both. Back on low, all of it is given back.
        const start = g.quality();
        const low = g.perf().textures;
        let medium = null;
        let lowAgain = null;
        if (start.tier === 'low' && g.look() !== 'blueprint') {
          g.setQuality('medium');
          await t.settle(12000, 1200);
          const q = g.quality();
          medium = g.perf().textures;
          t.need(q.shadowMap > 0 && q.post, 'medium has no shadow map or no extra passes here: ' + JSON.stringify(q));
          g.setQuality('low');
          await t.settle(12000, 1200);
          lowAgain = g.perf().textures;
          t.need(medium > low, 'medium holds no more graphics memory than low (' + medium + ' against ' + low + ' textures and buffers): the check cannot tell anything');
          t.need(lowAgain === low, 'back on low, ' + (lowAgain - low) + ' texture(s) or buffer(s) made for the shadow and the extra passes are still held (' + low + ' before, ' + medium + ' on medium, ' + lowAgain + ' after)');
          g.setQuality(null);
          await t.settle();
        }
        return { state: g.autoplay(), stoppedAt: +amount.toFixed(3), framesAtRest: drawn, startTier: start.tier, texturesOnLow: low, texturesOnMedium: medium, texturesBackOnLow: lowAgain };
      }),
      wait: 100,
      shot: '13-stopped-by-key',
    },
    {
      name: 'a tier change in the middle of a camera move does not make the camera jump to the end',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        g.explode(0);
        g.setView('three-quarter');
        // The move is watched on the low tier, where frames are quick enough for the angles in
        // between to be seen; so it starts on another tier and changes to low as it sets off.
        g.setQuality('medium');
        await t.sleep(900);
        await t.settle(12000, 1200);
        const tierBefore = g.quality().tier;
        const from = g.viewpoint();
        const turnFrom = (v) => Math.abs((((v.turnDeg - from.turnDeg) % 360) + 540) % 360 - 180);
        const startedAt = performance.now();
        g.setView('rear');
        g.setQuality('low'); // a forced change of tier, right after the move began
        const justAfter = g.viewpoint();
        t.need(turnFrom(justAfter) < 20, 'the camera jumped ' + t.round(turnFrom(justAfter)) + ' degrees the moment the tier changed, instead of carrying on with its move');
        // Watch the move: it must pass through the angles in between and take about its usual time.
        let between = 0;
        let arrivedAt = null;
        const end = { turn: null };
        while (performance.now() - startedAt < 8000) {
          await t.sleep(40);
          const now = turnFrom(g.viewpoint());
          if (now > 25 && now < 110) between += 1;
          if (end.turn !== null && Math.abs(now - end.turn) < 0.01 && now > 110) {
            arrivedAt ??= performance.now();
            if (performance.now() - arrivedAt > 600) break;
          } else arrivedAt = null;
          end.turn = now;
        }
        await t.settle(12000, 1200);
        const final = turnFrom(g.viewpoint());
        t.need(final > 110, 'the move to the rear did not finish: the camera turned ' + t.round(final) + ' degrees');
        t.need(tierBefore === 'medium' && g.quality().tier === 'low', 'the tier did not change from medium to low for this step: ' + tierBefore + ' to ' + g.quality().tier);
        t.need(between >= 2, 'during the move to the rear the camera was seen at only ' + between + ' angle(s) between 25 and 110 degrees round (looked every 40 ms): it did not pass through the angles in between');
        t.need((arrivedAt ?? startedAt) - startedAt >= 400, 'the move to the rear was over ' + Math.round((arrivedAt ?? startedAt) - startedAt) + ' ms after it began: it was cut short');
        const tierDuring = g.quality().tier;
        // Left to choose for itself again, the device settles on a tier during the next move and remembers it.
        g.setQuality(null);
        g.setView('three-quarter');
        await t.sleep(900);
        await t.settle(12000, 1200);
        const after = g.quality();
        const remembered = localStorage.getItem('ag-tier');
        t.need(!after.forced && remembered === after.tier + (after.unsure ? '?' : ''), 'the tier the device settled on (' + after.tier + (after.unsure ? ', judged without graphics time' : '') + ') was not remembered: ' + remembered);
        return { turnedJustAfterTierChange: t.round(turnFrom(justAfter)), samplesInBetween: between, turnedInAll: t.round(final), moveTookMs: Math.round((arrivedAt ?? startedAt) - startedAt), tierBefore, tierDuring, tierAfter: after.tier, remembered };
      }),
    },
    {
      name: 'reduced motion: nothing plays by itself on a cold load, and the buttons jump',
      media: { 'prefers-reduced-motion': 'reduce' },
      reload: true,
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        await t.sleep(2500);
        t.need(matchMedia('(prefers-reduced-motion: reduce)').matches, 'reduced motion is not in force for this step');
        t.need(g.autoplay() === 'off', 'with reduced motion the auto-play state is ' + g.autoplay());
        t.need(g.exploded() === 0, 'with reduced motion the model blew apart by itself to ' + g.exploded());
        const drawn = await t.idle('reduced motion, after loading', 1000);
        t.button('Blown apart').click();
        const atOnce = g.exploded();
        t.need(atOnce === 1, 'with reduced motion "Blown apart" went to ' + atOnce + ' at once, not straight to 1');
        await t.settle();
        t.button('Assembled').click();
        const back = g.exploded();
        t.need(back === 0, 'with reduced motion "Assembled" went to ' + back + ' at once, not straight to 0');
        await t.settle();
        g.select(t.picks.hidden);
        const ghostsAtOnce = g.ghosted().length;
        await t.settle();
        g.select(null);
        await t.settle();
        const now = g.viewpoint();
        const idle = await t.idle('reduced motion, after clearing a selection', 800);
        // Nothing has animated, so no frames have been timed yet: the drag in this step must change that.
        window.__motionBefore = JSON.stringify(g.perf().motion);
        const f = t.free();
        const y = (f.top + f.bottom) / 2;
        window.__dragPath = Array.from({ length: 12 }, (_, i) => [Math.round(f.left + (f.right - f.left) * (0.3 + 0.035 * i)), Math.round(y)]);
        return { autoplay: g.autoplay(), framesAtRest: drawn, blownApartAtOnce: atOnce, assembledAtOnce: back, ghostsAtOnce, replayShown: !!t.button('Replay'), viewpoint: now, framesAfterClear: idle, motionBefore: window.__motionBefore };
      }),
      drag: 'window.__dragPath',
      wait: 600,
    },
    {
      name: 'reduced motion: dragging the view gives the quality check frames to time (it had none before)',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        await t.settle();
        const motion = g.perf().motion;
        t.need(!!motion && motion.frames >= 3 && JSON.stringify(motion) !== window.__motionBefore, 'with reduced motion a drag of the view was not timed: ' + JSON.stringify(motion) + ' (before the drag: ' + window.__motionBefore + ')');
        const drawn = await t.idle('reduced motion, after a drag', 800);
        g.setView('three-quarter');
        await t.settle();
        return { motionAfterDrag: motion, tier: g.quality().tier, framesAtRest: drawn };
      }),
      wait: 300,
      shot: '14-reduced-motion-assembled',
    },
    // Two loads that land late: the download is slowed, and let go 8.7 s and then 9.35 s after the page started.
    ...lateLoad(js, late.kbit, { liftMs: LATE_SHORT_MS, readyAfterMs: 8500, atOnce: false, constant: 'LATE_SHORT_MS', shot: '15-late-load-short-blow-up' }),
    ...lateLoad(js, late.kbit, { liftMs: LATE_NONE_MS, readyAfterMs: 9050, atOnce: true, constant: 'LATE_NONE_MS', shot: '15b-late-load-blown-apart-at-once' }),
    // The window changes size while the page is open, and the page follows: first to a phone...
    {
      name: 'the window shrinks to a phone while the page is open: the page follows',
      size: [375, 812],
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        await t.sleep(600);
        g.select(null);
        g.explode(0);
        g.setView('three-quarter');
        await t.sleep(900);
        await t.settle();
        return t.phoneStart('shrunk to 375 x 812');
      }),
      wait: 300,
      shot: '16-resized-to-phone',
    },
    // ...where everything the phone run checks after its cold load is checked again...
    ...phone.slice(1, -1),
    // ...then to an in-between width, where the panel is back at the side and the dock is narrow.
    {
      name: 'the window grows to 768 x 900 while the page is open: the side panel is back and the dock fits',
      size: [768, 900],
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        await t.sleep(700);
        if (document.querySelector('.view-pad')) t.button('Move view').click();
        g.select(null);
        g.explode(1);
        g.setView('three-quarter');
        await t.sleep(900);
        await t.settle();
        return t.midStart('grown to 768 x 900');
      }),
      wait: 300,
      shot: '16b-resized-to-768',
    },
    ...mid.slice(1, 3),
    ...mid.filter((step) => [900, 721, 320].includes(step.size?.[0]) && step.eval?.includes('with the move buttons open')).map((step) => ({ ...step, shot: undefined })),
    // The three looks: nothing is drawn at rest in any of them, on the tier the device chose and on high.
    {
      name: 'back to 960 x 540; Studio, blown apart, nothing selected: no frames at rest',
      size: [960, 540],
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        await t.sleep(600);
        g.setQuality(null);
        g.setLook('studio');
        g.select(null);
        g.setView('three-quarter');
        g.explode(1);
        await t.sleep(900);
        await t.settle(12000, 1200);
        const state = t.expectLook('studio', 'studio');
        const drawn = await t.idle('studio, blown apart');
        return { state, quality: g.quality().tier, framesAtRest: drawn, perf: t.perf() };
      }),
      wait: 200,
      shot: '17-look-studio',
    },
    {
      name: 'Studio with a part selected; then Blueprint chosen while it is selected: the name tag is measured again',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        g.select(t.picks.unitPart);
        await t.sleep(1600);
        await t.settle(12000, 1200);
        const tag = document.querySelector('.marker-label');
        const studioWidth = tag.offsetWidth;
        t.labelJoined('studio, part selected');
        t.ghostsDrawn('studio, part selected');
        g.setLook('blueprint');
        await t.settle(12000, 1200);
        const state = t.expectLook('blueprint', 'blueprint');
        const blueprintWidth = tag.offsetWidth;
        const joined = t.labelJoined('blueprint chosen with a part selected');
        t.markerOn(t.picks.unitPart, 'blueprint, part selected');
        const drawn = await t.idle('blueprint, part selected');
        return { state, nameTagWidth: { studio: studioWidth, blueprint: blueprintWidth }, joined, framesAtRest: drawn, perf: t.perf() };
      }),
      wait: 200,
      shot: '18-look-blueprint-selected',
    },
    {
      name: 'Blueprint, nothing selected: no frames at rest',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        g.select(null);
        await t.sleep(900);
        await t.settle(12000, 1200);
        const drawn = await t.idle('blueprint, blown apart');
        const edgeless = t.edgeless('.dock button, .look-option');
        t.need(edgeless.length === 0, 'blueprint: buttons without an edge that shows: ' + JSON.stringify(edgeless));
        return { framesAtRest: drawn, perf: t.perf() };
      }),
      wait: 200,
      shot: '19-look-blueprint',
    },
    {
      name: 'Night Lab, nothing selected, then with a part selected: no frames at rest',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        g.setLook('night');
        await t.settle(12000, 1200);
        const state = t.expectLook('night', 'night');
        const drawnPlain = await t.idle('night, blown apart');
        const edgeless = t.edgeless('.dock button, .look-option');
        t.need(edgeless.length === 0, 'night: buttons without an edge that shows: ' + JSON.stringify(edgeless));
        g.select(t.picks.unitPart);
        await t.sleep(1600);
        await t.settle(12000, 1200);
        t.markerOn(t.picks.unitPart, 'night, part selected');
        t.labelJoined('night, part selected');
        t.ghostsDrawn('night, part selected');
        const drawn = await t.idle('night, part selected');
        return { state, framesAtRestPlain: drawnPlain, framesAtRestSelected: drawn, perf: t.perf() };
      }),
      wait: 200,
      shot: '20-look-night-selected',
    },
    {
      name: 'Night Lab on the high tier (extra passes, shadow, soft shading): no frames at rest',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        g.select(null);
        g.setQuality('high');
        await t.sleep(900);
        await t.settle(20000, 1500);
        const q = g.quality();
        t.need(q.tier === 'high' && q.forced && q.post && q.shadowMap > 0, 'high was asked for and this is what is on: ' + JSON.stringify(q));
        const drawn = await t.idle('night on the high tier');
        const idleFrames = g.perf().idleFrames;
        t.need(idleFrames === 0, 'the read-out counts ' + idleFrames + ' frame(s) drawn while idle');
        history.replaceState(null, '', '?look=blueprint&q=medium&debug=1#/g/' + t.picks.guide);
        return { quality: q, framesAtRest: drawn, perf: t.perf() };
      }),
      wait: 200,
      shot: '21-look-night-high',
    },
    {
      name: 'a cold load with the look, the tier and the read-out asked for in the address',
      reload: true,
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const start = performance.now();
        while (g.autoplay() !== 'finished' && performance.now() - start < 20000) await t.sleep(250);
        await t.settle(12000, 1200);
        const q = g.quality();
        t.expectLook('blueprint', 'from the address');
        t.need(q.tier === 'medium' && q.forced, 'the tier in the address was not used: ' + JSON.stringify(q));
        const rows = Object.fromEntries([...document.querySelectorAll('.debug [data-row]')].map((element) => [element.dataset.row, element.querySelector('dd').innerText]));
        t.need(!!document.querySelector('.debug'), 'no read-out with ?debug=1 in the address');
        const wanted = ['Look', 'Quality', 'Pixel ratio', 'Shadow', 'Extra passes', 'Draw calls', 'Triangles', 'Last motion', 'Graphics time', 'Idle frames', 'Frames', 'Graphics device'];
        t.need(wanted.every((name) => rows[name]), 'the read-out is missing a row: ' + JSON.stringify(rows));
        t.need(/^0 /.test(rows['Idle frames'] || ''), 'the read-out counts idle frames: ' + rows['Idle frames']);
        t.need(/^medium/.test(rows['Quality'] || '') && /average/.test(rows['Last motion'] || ''), 'the read-out does not show the tier and the last motion: ' + JSON.stringify(rows));
        const drawn = await t.idle('with the read-out refreshing', 2000);
        return { rows, framesAtRest: drawn, autoplay: g.autoplayInfo() };
      }),
      wait: 200,
      shot: '22-debug-readout',
    },
    // (One look to a step, as in the mid run: all three in one step ran into the minute and a half a step has, on a busy PC.)
    ...detailsCardSteps(
      js,
      ['studio', 'blueprint', 'night'].map((look) => ({ size: [960, 540], pad: 'as it is', looks: [look], shot: null })),
      [960, 540],
    ),
    // How it looks, on the high tier: framing, floor words, dashed lines, a selected screw, the three looks, then a phone.
    ...looks,
    { name: 'verdict', eval: js(verdict) },
  ];
}

// ---------------------------------------------------------------------------------------------
// How it looks: the framing, the floor words, the dashed lines, a selected screw and the three
// looks, on the high tier asked for in the address (?q=high), at 960 x 540 and then at 375 x 812.
// These steps check what can be measured and take the stills a person has to judge.
// ---------------------------------------------------------------------------------------------
function lookSteps(js) {
  // One step that sets a blow-up amount in Studio and takes a still.
  const partWay = (amount, shot) => ({
    name: 'Studio, ' + Math.round(amount * 100) + '% apart: the whole model is still in the free area',
    eval: js(async () => {
      const g = window.__guide;
      const t = await window.__setup();
      const amount = window.__values.amount;
      g.explode(amount);
      await t.settle(20000, 1500);
      const counts = { ...t.counts(), travel: t.travelShare() };
      window.__quarters = { ...(window.__quarters ?? {}), [amount]: counts };
      return { amount: g.exploded(), counts, fill: t.fill(Math.round(amount * 100) + '% apart'), trailLines: g.stats().trailLines };
    }, { amount }),
    wait: 300,
    shot,
  });
  // One step that selects, in each of the three looks, the four parts that are hard to see: the
  // first and the last of a row of sub-assemblies (one of them is behind all the others from
  // wherever the camera stands), a part in the middle of a row of identical parts, all three with
  // the model blown apart, and a part buried inside the closed machine. Each time at least half
  // of the part must be in sight, or what is in its way must be see-through.
  const hardParts = (where) => ({
    name: where + ': the first and the last of a row, a part in the middle of a row and a part inside the closed machine, in each of the three looks: at least half of each is in sight, or what is in its way is see-through',
    eval: js(async () => {
      const g = window.__guide;
      const t = await window.__setup();
      const where = window.__values.where;
      const out = {};
      const parts = [
        ['first of the row', t.picks.unitPart, 1],
        ['last of the row', t.picks.rowLast, 1],
        ['middle of a row', t.picks.inRow, 1],
        ['inside the closed machine', t.picks.hidden, 0],
      ];
      for (const look of ['studio', 'blueprint', 'night']) {
        g.setLook(look);
        for (const [what, id, amount] of parts) {
          if (!id) {
            out[look + ': ' + what] = 'this guide has no such part';
            continue;
          }
          g.select(null);
          g.setView('three-quarter');
          g.explode(amount);
          await t.sleep(900);
          await t.settle(20000, 800);
          const before = g.viewpoint();
          g.select(id);
          await t.sleep(1600);
          await t.settle(20000, 800);
          const label = what + ', ' + look + ', ' + innerWidth + ' x ' + innerHeight;
          t.markerOn(id, label);
          t.ghostsDrawn(label);
          const sight = t.inSight(label);
          const face = t.notSmaller(id, before, label);
          out[look + ': ' + what] = sight ? sight.inSight + ' in sight' + (sight.partsFaded ? ', ' + sight.partsFaded + ' part(s) in its way see-through' : '') + ', seen from ' + sight.view.join('/') + ', ' + face : 'not checked';
        }
      }
      g.select(null);
      g.setLook('studio');
      g.setView('three-quarter');
      g.explode(1);
      await t.sleep(900);
      await t.settle(20000, 1500);
      t.need(g.fadedParts().length === 0, where + ': with nothing selected, ' + g.fadedParts().length + ' part(s) are still faded');
      return out;
    }, { where }),
  });
  return [
    {
      name: 'the address asks for the high tier, and Studio is the remembered look',
      eval: js(async () => {
        const t = await window.__setup();
        localStorage.setItem('ag-look', 'studio');
        history.replaceState(null, '', '?q=high#/g/' + t.picks.guide);
        return { address: location.search + location.hash };
      }),
    },
    {
      name: 'cold load on the high tier, Studio, blown apart: the model fills the free area, both floor words can be read, screws have no dashed line',
      reload: true,
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const start = performance.now();
        while (g.autoplay() !== 'finished' && performance.now() - start < 30000) await t.sleep(250);
        await t.settle(20000, 1500);
        const q = g.quality();
        t.need(q.tier === 'high' && q.forced && q.post && q.shadowMap > 0, 'the high tier asked for in the address is not on: ' + JSON.stringify(q));
        t.expectLook('studio', 'high tier, from the address');
        t.need(g.autoplay() === 'finished' && g.exploded() === 1, 'on the high tier the blow-up ended as ' + g.autoplay() + ' at ' + g.exploded());
        const fill = t.fill('blown apart, 960 x 540');
        const words = t.wordsRead('blown apart, Studio');
        const lines = g.stats().trailLines;
        t.need(lines === t.linesBlownApart(), 'blown apart with nothing selected there are ' + lines + ' dashed lines; there should be ' + t.linesBlownApart() + ' (one for each piece that is not a screw)');
        t.need(lines < t.movers, 'screws and other fasteners still have dashed lines of their own: ' + lines + ' lines for ' + t.movers + ' pieces');
        const drawn = await t.idle('Studio on the high tier, blown apart');
        return { quality: q.tier, fill, words, trailLines: lines, pieces: t.movers, framesAtRest: drawn };
      }),
      wait: 300,
      shot: 'look-studio-1',
    },
    partWay(0.75, 'studio-075'),
    partWay(0.5, 'studio-05'),
    partWay(0.25, 'studio-025'),
    partWay(0.125, 'studio-0125'),
    {
      name: 'Studio, assembled: fills the free area, both floor words can be read; each quarter of the slider is a different picture; the camera keeps the model in view all the way and never comes closer again',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        // Each quarter of the slider is clearly a different picture from the one before: more parts
        // have left their seats or reached their places. A part counts once when it leaves and once
        // when it arrives. (Arrivals alone no longer say it: between a quarter and a half of the way
        // the stack is rising under the lid, which stays just ahead of it, and nothing new has
        // arrived yet; the picture changes all the same.) And the last quarter still has work to do.
        const q = window.__quarters ?? {};
        const moved = (counts) => (counts ? counts.left + counts.arrived : NaN);
        const onTheWay = [0, moved(q[0.25]), moved(q[0.5]), moved(q[0.75]), t.movable.length * 2];
        const arrived = [0, q[0.25]?.arrived, q[0.5]?.arrived, q[0.75]?.arrived, t.movable.length];
        const step = t.movable.length * 2 * 0.08;
        t.need(onTheWay.every((count, i) => i === 0 || count >= onTheWay[i - 1] + step), 'parts that have left plus parts that have arrived, at 0, 25, 50, 75 and 100% apart: ' + onTheWay.join(', ') + ' of ' + t.movable.length * 2 + '; two neighbouring pictures are nearly the same');
        // That count alone would let a quarter pass in which the parts have only just left their seats. So
        // the distance is measured too: over each quarter of the slider the parts come at least 8% of their
        // whole way further, on average (the share the check asked of the arrivals before the lid waited for
        // the stack under it).
        const travel = [0, q[0.25]?.travel, q[0.5]?.travel, q[0.75]?.travel, 1];
        t.need(travel.every((share, i) => i === 0 || share >= travel[i - 1] + 0.08), 'how far the parts have come on their way out, at 0, 25, 50, 75 and 100% apart: ' + travel.map((share) => t.pct(share)).join(', ') + '; in one quarter of the slider they come less than 8% of their way, so two neighbouring pictures are nearly the same');
        t.need(arrived[3] <= t.movable.length * 0.85, 'at 75% apart ' + arrived[3] + ' of ' + t.movable.length + ' parts have already arrived: it looks the same as fully blown apart');
        // Walk the slider in 40 steps: the camera follows at once, nothing ever leaves the free area,
        // the camera only ever backs away, and the angled view swings round steadily.
        const walk = t.sliderWalk('960 x 540');
        const swing = walk.angledViewFromAssembledToBlownApart;
        t.need(swing.turn[1] - swing.turn[0] < 40 && swing.tilt[1] < 60, 'the angled view swings too far as the model opens: ' + JSON.stringify(swing));
        g.explode(0);
        await t.settle(20000, 1500);
        t.need(g.exploded() === 0 && g.stats().trailLines === 0, 'assembled: amount ' + g.exploded() + ', ' + g.stats().trailLines + ' dashed lines');
        const fill = t.fill('assembled, 960 x 540');
        const words = t.wordsRead('assembled, Studio');
        const back = g.viewpoint();
        t.need(Math.abs(back.turnDeg - walk.views[0].turnDeg) < 0.01 && Math.abs(back.tiltDeg - walk.views[0].tiltDeg) < 0.01 && Math.abs(back.distance / walk.views[0].distance - 1) < 1e-6, 'back at assembled the camera is not where it started: ' + JSON.stringify(back));
        const { views, ...camera } = walk;
        return { leftPlusArrivedAtEachQuarter: onTheWay, arrivedAtEachQuarter: arrived, shareOfTheWayAtEachQuarter: travel.map((share) => t.pct(share)), fill, words, ...camera };
      }),
      wait: 300,
      shot: 'look-studio-0',
    },
    {
      name: 'Studio, assembled, a part hidden inside selected: the parts in its way are see-through in a window round it and solid elsewhere',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const id = t.picks.hidden;
        g.select(id);
        await t.sleep(1600);
        await t.settle(20000, 1500);
        const marker = t.markerOn(id, 'hidden part selected, assembled, high tier');
        t.need(g.ghosted().length > 0 && g.ghosted().includes(t.picks.lid), 'hidden part selected, assembled, high tier: the part on top was not faded');
        const fading = t.ghostsDrawn('hidden part selected, assembled, high tier');
        // The window is a part of the picture, not all of it: the part on top is still there round it.
        const f = t.free();
        const share = fading.window ? (Math.PI * fading.window.size[0] * fading.window.size[1]) / 4 / ((f.right - f.left) * (f.bottom - f.top)) : 1;
        t.need(share < 0.5, 'hidden part selected, assembled: the window through the faded parts takes up ' + t.pct(share) + ' of the free area, so the parts in the way are a veil over the whole view again');
        t.wordsAway('hidden part selected, assembled, high tier');
        return { selected: id, marker: marker?.ring, ghosted: g.ghosted().length, sight: t.inSight('hidden part selected, assembled, high tier'), window: fading.window, windowShareOfFreeArea: t.pct(share) };
      }),
      wait: 300,
      shot: 'studio-cpu-assembled',
    },
    {
      name: 'Studio, assembled, a lid screw selected: enough of the machine is in view to tell where it is; the faint copies of the floor words are gone',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const id = t.picks.screw;
        g.select(id);
        await t.sleep(1600);
        await t.settle(20000, 1500);
        const marker = t.markerOn(id, 'screw selected, assembled, high tier');
        const around = t.surroundings(id, 'screw selected, assembled');
        t.wordsAway('screw selected, assembled, high tier');
        t.ghostsDrawn('screw selected, assembled, high tier');
        return { selected: id, around, marker: marker?.ring, ghosted: g.ghosted().length };
      }),
      wait: 300,
      shot: 'studio-screw-assembled',
    },
    {
      name: 'Studio, blown apart, the same screw selected: the camera followed it, a second part in the picture tells where it is, and its own dashed line is drawn',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const id = t.picks.screw;
        const before = g.stats().trailLines;
        g.explode(1);
        await t.sleep(600);
        await t.settle(20000, 1500);
        t.need(g.selected() === id && t.same(g.partBox(id), t.fullBox(id)), 'the selected screw is not at its blown-apart place');
        const marker = t.markerOn(id, 'screw selected, blown apart, high tier');
        const around = t.surroundings(id, 'screw selected, blown apart');
        // Lifted off with the part it held, the screw hangs over a bare plate with the machine far
        // below: "enough of the machine in view" says nothing here. What tells where it is, is a
        // second part in the picture (the next screw along the same edge, a part seen past the plate).
        const tells = t.landmarkOn('screw selected, blown apart');
        const lines = g.stats().trailLines;
        t.need(lines === t.linesBlownApart(), 'with a screw selected there are ' + lines + ' dashed lines; there should be ' + t.linesBlownApart() + ' (the other pieces, and this screw)');
        t.wordsAway('screw selected, blown apart, high tier');
        const line = t.ownLine('screw selected, blown apart, high tier');
        return { around, tellsWhere: tells, view: g.viewpoint(), marker: marker?.ring, line, linesWhileAssembled: before, linesBlownApart: lines };
      }),
      wait: 300,
      shot: 'studio-screw-blown',
    },
    {
      name: 'Studio, blown apart, a part of a GPU selected',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const id = t.picks.unitPart;
        const before = g.viewpoint();
        g.select(id);
        await t.sleep(1600);
        await t.settle(20000, 1500);
        const face = t.notSmaller(id, before, 'first of the row selected, Studio');
        const marker = t.markerOn(id, 'GPU part selected, Studio');
        t.labelJoined('GPU part selected, Studio');
        t.ghostsDrawn('GPU part selected, Studio');
        const lines = g.stats().trailLines;
        t.need(lines === t.linesBlownApart(), 'with a part of a unit selected there are ' + lines + ' dashed lines, not ' + t.linesBlownApart());
        t.wordsAway('GPU part selected, Studio');
        const line = t.ownLine('GPU part selected, Studio');
        return { selected: id, marker: marker?.ring, span: g.partSpan(id), sight: t.inSight('first of the row selected, Studio'), shows: face, line, ghosted: g.ghosted().length, trailLines: lines };
      }),
      wait: 300,
      shot: 'studio-gpu-first-selected',
    },
    { name: 'the same picture under the name earlier rounds gave it', shot: 'look-studio-selected' },
    {
      name: 'Studio, blown apart, the last of the same row selected: at least half of it is in sight, or what is in its way is see-through',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const id = t.picks.rowLast;
        if (!id) {
          t.skip('a part at the other end of a row: this guide has no row of sub-assemblies that are copies of one another');
          return { notChecked: true };
        }
        g.select(id);
        await t.sleep(1600);
        await t.settle(20000, 1500);
        const marker = t.markerOn(id, 'last of the row selected, Studio');
        const fading = t.ghostsDrawn('last of the row selected, Studio');
        t.wordsAway('last of the row selected, Studio');
        return { selected: id, marker: marker?.ring, sight: t.inSight('last of the row selected, Studio'), window: fading.window, line: t.ownLine('last of the row selected, Studio') };
      }),
      wait: 300,
      shot: 'studio-gpu-last-selected',
    },
    {
      name: 'Studio, blown apart, a part in the middle of a row of identical parts selected: at least half of it is in sight, or what is in its way is see-through',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const id = t.picks.inRow;
        if (!id) {
          t.skip('a part in the middle of a row: this guide has no row of four or more identical single parts');
          return { notChecked: true };
        }
        g.select(id);
        await t.sleep(1600);
        await t.settle(20000, 1500);
        const marker = t.markerOn(id, 'part in the middle of a row selected, Studio');
        const fading = t.ghostsDrawn('part in the middle of a row selected, Studio');
        return { selected: id, marker: marker?.ring, sight: t.inSight('part in the middle of a row selected, Studio'), window: fading.window, line: t.ownLine('part in the middle of a row selected, Studio') };
      }),
      wait: 300,
      shot: 'studio-row-part-selected',
    },
    {
      name: 'Studio, blown apart, seen from straight above with a part under the part on top selected: the part on top is taken off the picture, and both floor words read the right way up',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const id = t.picks.covered;
        if (!id) {
          t.skip('the view from above with a part under the part on top: this guide has no part that lies well inside the outline of the part on top');
          return { notChecked: true };
        }
        g.select(id);
        await t.sleep(1600);
        await t.settle(20000, 1500);
        g.setView('top');
        await t.sleep(1300);
        await t.settle(20000, 1500);
        const view = g.viewpoint();
        t.need(view.tiltDeg > 85, 'the view from above is tilted only ' + t.round(view.tiltDeg) + ' degrees');
        t.need(g.ghosted().includes(t.picks.lid), 'seen from straight above, ' + id + ' lies under ' + t.picks.lid + ', yet that part is not listed as in its way');
        const lidDrawn = g.fadedParts().find((each) => each.id === t.picks.lid);
        t.need(lidDrawn?.opacity === 0 && g.fadeWindow() === null, 'seen from straight above, the part on top is still drawn (' + JSON.stringify(lidDrawn) + ') or there is a window through it (' + JSON.stringify(g.fadeWindow()) + ')');
        t.ghostsDrawn('a part under the part on top, seen from above, high tier');
        const marker = t.markerOn(id, 'a part under the part on top, seen from above, high tier');
        const words = t.wordsRead('seen from straight above, Studio');
        const drawn = await t.idle('seen from straight above with a part selected, high tier');
        return { selected: id, marker: marker?.ring, partOnTopDrawnAt: lidDrawn?.opacity, words, upright: t.wordsUpright('seen from straight above'), framesAtRest: drawn };
      }),
      wait: 300,
      shot: 'studio-top-selected',
    },
    {
      name: 'back at the angled view, with the first of the row selected again',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        g.select(null);
        g.setView('three-quarter');
        await t.sleep(1300);
        await t.settle(20000, 1500);
        const gone = g.fadedParts().length;
        t.need(gone === 0, 'with nothing selected, ' + gone + ' part(s) are still faded or taken off the picture');
        g.select(t.picks.unitPart);
        await t.sleep(1600);
        await t.settle(20000, 1500);
        return { selected: g.selected(), view: g.viewpoint() };
      }),
    },
    {
      name: 'Blueprint, the same part selected',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        g.setLook('blueprint');
        await t.settle(20000, 1500);
        t.expectLook('blueprint', 'blueprint on the high tier');
        const marker = t.markerOn(t.picks.unitPart, 'GPU part selected, Blueprint');
        t.labelJoined('GPU part selected, Blueprint');
        t.ghostsDrawn('GPU part selected, Blueprint');
        t.wordsAway('GPU part selected, Blueprint');
        return { marker: marker?.ring, line: t.ownLine('GPU part selected, Blueprint'), quality: g.quality().tier };
      }),
      wait: 300,
      shot: 'look-blueprint-selected',
    },
    {
      name: 'Blueprint, blown apart, nothing selected: the camera is back on the whole model, both floor words can be read',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        g.select(null);
        await t.sleep(1200);
        await t.settle(20000, 1500);
        const fill = t.fill('blown apart, Blueprint');
        const words = t.wordsRead('blown apart, Blueprint');
        return { fill, words, trailLines: g.stats().trailLines };
      }),
      wait: 300,
      shot: 'look-blueprint-1',
    },
    {
      name: 'Blueprint, assembled: both floor words can be read',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        g.explode(0);
        await t.settle(20000, 1500);
        return { fill: t.fill('assembled, Blueprint'), words: t.wordsRead('assembled, Blueprint') };
      }),
      wait: 300,
      shot: 'look-blueprint-0',
    },
    {
      name: 'Night Lab, assembled: both floor words can be read',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        g.setLook('night');
        await t.settle(20000, 1500);
        t.expectLook('night', 'night on the high tier');
        return { fill: t.fill('assembled, Night Lab'), words: t.wordsRead('assembled, Night Lab') };
      }),
      wait: 300,
      shot: 'look-night-0',
    },
    {
      name: 'Night Lab, blown apart: both floor words can be read',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        g.explode(1);
        await t.settle(20000, 1500);
        return { fill: t.fill('blown apart, Night Lab'), words: t.wordsRead('blown apart, Night Lab'), trailLines: g.stats().trailLines };
      }),
      wait: 300,
      shot: 'look-night-1',
    },
    {
      name: 'Night Lab, blown apart, a part of a GPU selected',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        g.select(t.picks.unitPart);
        await t.sleep(1600);
        await t.settle(20000, 1500);
        const marker = t.markerOn(t.picks.unitPart, 'GPU part selected, Night Lab');
        t.labelJoined('GPU part selected, Night Lab');
        t.ghostsDrawn('GPU part selected, Night Lab');
        t.wordsAway('GPU part selected, Night Lab');
        return { marker: marker?.ring, sight: t.inSight('first of the row selected, Night Lab'), line: t.ownLine('GPU part selected, Night Lab'), ghosted: g.ghosted().length };
      }),
      wait: 300,
      shot: 'look-night-selected',
    },
    {
      name: 'Night Lab, blown apart, the last of the same row selected',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const id = t.picks.rowLast;
        if (!id) return { notChecked: true };
        g.select(id);
        await t.sleep(1600);
        await t.settle(20000, 1500);
        const marker = t.markerOn(id, 'last of the row selected, Night Lab');
        const fading = t.ghostsDrawn('last of the row selected, Night Lab');
        t.wordsAway('last of the row selected, Night Lab');
        return { marker: marker?.ring, sight: t.inSight('last of the row selected, Night Lab'), window: fading.window, line: t.ownLine('last of the row selected, Night Lab') };
      }),
      wait: 300,
      shot: 'night-gpu-last-selected',
    },
    hardParts('960 x 540'),
    {
      name: 'the window shrinks to a phone; Studio, assembled: the model fills the free area, both floor words can be read',
      size: [375, 812],
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        await t.sleep(700);
        g.setLook('studio');
        g.select(null);
        g.explode(0);
        g.setView('three-quarter');
        await t.sleep(1200);
        await t.settle(20000, 1500);
        window.__tallHome = g.viewpoint();
        return { window: [innerWidth, innerHeight], fill: t.fill('assembled, 375 x 812'), words: t.wordsRead('assembled, phone') };
      }),
      wait: 300,
      shot: 'phone-studio-0',
    },
    {
      name: 'phone, Studio, blown apart: the model fills the free area, both floor words can be read; a tall window has a blown-apart view of its own, and the camera swings to it with the slider',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        // On the way up the slider the camera keeps the model in view, only ever backs away, and
        // swings steadily. (On a phone the floor words at the two ends of the machine decide how
        // far back the camera stands. When the lifted lid passed in front of the far word, that
        // word used to slide out for a moment and back, and the camera with it, by up to 6% of its
        // distance; a word no longer moves out of the way of a part that is up in the air.)
        const walk = t.sliderWalk('375 x 812', { jump: 0.3 });
        await t.settle(20000, 1500);
        t.need(g.exploded() === 1, 'phone: the model is ' + g.exploded() + ' apart after the slider walk, not fully');
        // Blown apart, a tall window is looked at from further round to the side than assembled:
        // from in front the row of cards at the back is half under the lid.
        const home = window.__tallHome;
        const view = g.viewpoint();
        t.need(!!home && view.turnDeg >= home.turnDeg + 12, 'phone: blown apart the camera stands at ' + t.round(view.turnDeg) + ' degrees round, assembled at ' + t.round(home?.turnDeg) + ': a tall window has no blown-apart view of its own');
        const { views, ...camera } = walk;
        return { fill: t.fill('blown apart, 375 x 812'), words: t.wordsRead('blown apart, phone'), trailLines: g.stats().trailLines, ...camera };
      }),
      wait: 300,
      shot: 'phone-studio-1',
    },
    {
      name: 'phone, Studio, blown apart, a part of a GPU selected',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        g.select(t.picks.unitPart);
        await t.sleep(1800);
        await t.settle(20000, 1500);
        const marker = t.markerOn(t.picks.unitPart, 'GPU part selected, phone');
        const fading = t.ghostsDrawn('GPU part selected, phone');
        t.wordsAway('GPU part selected, phone');
        // On a phone a long part used to fill the view from edge to edge: now the machine round it stays in view.
        const span = g.partSpan(t.picks.unitPart);
        const f = t.free();
        t.need(Math.max(span.width, span.height) <= Math.min(f.right - f.left, f.bottom - f.top) * 0.5 + 1, 'phone: the selected part is drawn ' + Math.round(Math.max(span.width, span.height)) + ' px across, more than half the short side of the free area ' + JSON.stringify(f));
        return { marker: marker?.ring, span, sight: t.inSight('first of the row selected, phone'), line: t.ownLine('GPU part selected, phone'), strip: t.rect('.details'), ghosted: g.ghosted().length, window: fading.window };
      }),
      wait: 300,
      shot: 'phone-studio-selected',
    },
    {
      name: 'phone, Night Lab, the same part selected',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        g.setLook('night');
        await t.settle(20000, 1500);
        t.need(g.look() === 'night', 'on a phone the look is ' + g.look() + ', not night');
        const marker = t.markerOn(t.picks.unitPart, 'GPU part selected, Night Lab, phone');
        const fading = t.ghostsDrawn('GPU part selected, Night Lab, phone');
        return { marker: marker?.ring, ghosted: g.ghosted().length, window: fading.window };
      }),
      wait: 300,
      shot: 'phone-night-selected',
    },
    {
      name: 'phone, Studio, blown apart, the last of the same row selected',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        g.setLook('studio');
        const id = t.picks.rowLast;
        if (!id) return { notChecked: true };
        g.select(id);
        await t.sleep(1800);
        await t.settle(20000, 1500);
        const marker = t.markerOn(id, 'last of the row selected, phone');
        const fading = t.ghostsDrawn('last of the row selected, phone');
        return { marker: marker?.ring, sight: t.inSight('last of the row selected, phone'), window: fading.window, line: t.ownLine('last of the row selected, phone') };
      }),
      wait: 300,
      shot: 'phone-gpu-last-selected',
    },
    {
      name: 'phone, Studio, blown apart, a lid screw selected: a second part in the picture tells where it is',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        g.setLook('studio');
        g.select(t.picks.screw);
        await t.sleep(1800);
        await t.settle(20000, 1500);
        t.need(g.look() === 'studio', 'on a phone the look is ' + g.look() + ', not studio');
        t.markerOn(t.picks.screw, 'screw selected, blown apart, phone');
        t.ownLine('screw selected, blown apart, phone');
        return { around: t.surroundings(t.picks.screw, 'screw selected, blown apart, phone'), tellsWhere: t.landmarkOn('screw selected, blown apart, phone') };
      }),
      wait: 300,
      shot: 'phone-studio-screw-blown',
    },
    {
      name: 'phone, Studio, assembled, the same screw selected: enough of the machine is in view',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        g.explode(0);
        await t.sleep(600);
        await t.settle(20000, 1500);
        t.markerOn(t.picks.screw, 'screw selected, assembled, phone');
        return { around: t.surroundings(t.picks.screw, 'screw selected, assembled, phone') };
      }),
      wait: 300,
      shot: 'phone-studio-screw-assembled',
    },
    hardParts('375 x 812'),
    {
      name: 'the window grows to 768 x 900; Studio, blown apart, nothing selected: this tall window has a blown-apart view of its own too',
      size: [768, 900],
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        await t.sleep(700);
        g.select(null);
        g.setView('three-quarter');
        g.explode(0);
        await t.sleep(1200);
        await t.settle(20000, 1500);
        const home = g.viewpoint();
        const walk = t.sliderWalk('768 x 900', { jump: 0.3 });
        await t.settle(20000, 1500);
        const view = g.viewpoint();
        t.need(g.exploded() === 1 && view.turnDeg >= home.turnDeg + 12, '768 x 900: blown apart (' + g.exploded() + ') the camera stands at ' + t.round(view.turnDeg) + ' degrees round, assembled at ' + t.round(home.turnDeg) + ': this tall window has no blown-apart view of its own');
        const { views, ...camera } = walk;
        return { window: [innerWidth, innerHeight], fill: t.fill('blown apart, 768 x 900'), words: t.wordsRead('blown apart, 768 x 900'), ...camera };
      }),
      wait: 300,
      shot: 'mid-studio-1',
    },
    {
      name: 'back to 960 x 540 with nothing selected',
      size: [960, 540],
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        await t.sleep(700);
        g.select(null);
        g.explode(1);
        g.setView('three-quarter');
        await t.sleep(1200);
        await t.settle(20000, 1500);
        return { fill: t.fill('blown apart, back at 960 x 540'), words: t.wordsRead('blown apart, back at 960 x 540') };
      }),
    },
  ];
}

// ---------------------------------------------------------------------------------------------
// In-between width, 768 x 900 from a cold load, then other window sizes from 320 to 1280
// ---------------------------------------------------------------------------------------------
function midSteps(js) {
  const atSize = (size, shot) => ({
    name: `window ${size[0]} x ${size[1]}: every dock control is whole, inside the dock and the window`,
    size,
    eval: js(async () => {
      const g = window.__guide;
      const t = await window.__setup();
      await t.sleep(700);
      await t.settle();
      const label = innerWidth + ' x ' + innerHeight;
      const closed = t.dockFit(label);
      // The same with the move buttons open above the dock.
      t.button('Move view').click();
      await t.sleep(500);
      await t.settle();
      const open = t.dockFit(label + ' with the move buttons open');
      const padButtons = [...document.querySelectorAll('.view-pad button')].filter(t.shown).length;
      t.need(padButtons >= 6, label + ': only ' + padButtons + ' buttons behind "Move view"');
      const edgeless = t.edgeless('.dock button, .view-pad button');
      t.need(edgeless.length === 0, label + ': buttons without an edge that shows: ' + JSON.stringify(edgeless));
      const pad = t.rect('.view-pad');
      t.button('Move view').click();
      await t.sleep(400);
      await t.settle();
      const narrow = getComputedStyle(document.querySelector('.sheet-toggle')).display !== 'none';
      t.need(g.stats().parts === t.parts.length, label + ': the guide is gone');
      return { layout: narrow ? 'narrow (sheet)' : 'side panel', closed, rowsWithPadOpen: open?.rows, pad, free: t.free(), share: Math.round(t.freeShare() * 100) + '%' };
    }),
    wait: 200,
    ...(shot ? { shot } : {}),
  });
  // A short window (a phone held sideways) with a part selected: nothing is ever outside the
  // window, the parts list shows two whole rows when it is open, and the 3D view keeps a share.
  // `shares` is the least share of the window's height the 3D view must keep above the stack in the
  // narrow layout: with the list put away, and with it open (0 for a window too small to promise any).
  const shortWindow = (size, shot, shares = { closed: 0.3, open: 0.25 }) => ({
    name: `window ${size[0]} x ${size[1]} (a phone held sideways), a part selected: no control is outside the window; with the parts list open two whole rows show; the 3D view keeps a useful share`,
    size,
    eval: js(async () => {
      const g = window.__guide;
      const t = await window.__setup();
      const shares = window.__values;
      await t.sleep(700);
      await t.settle();
      const label = innerWidth + ' x ' + innerHeight;
      const narrow = getComputedStyle(document.querySelector('.sheet-toggle')).display !== 'none';
      const id = g.selected();
      t.need(!!id, label + ': no part is selected for this step');
      const stackTop = () => Math.round(Math.min(...[...document.querySelector('.stack').children].map((element) => (element.firstElementChild ?? element).getBoundingClientRect()).filter((r) => r.height > 0).map((r) => r.top)));
      // The 3D view that is left: above the stack in the narrow layout, else the area no panel covers.
      const view = () => {
        if (narrow) return { width: innerWidth, height: stackTop(), share: stackTop() / innerHeight };
        const f = t.free();
        return { width: Math.round(f.right - f.left), height: Math.round(f.bottom - f.top), share: t.freeShare() };
      };
      const said = (v) => v.width + ' x ' + v.height + ' px (' + Math.round(v.share * 100) + '% of the window)';
      // The list put away (narrow) or at the side: the strip or card, the dock and the panel.
      const closedOff = t.offWindow();
      t.need(closedOff.length === 0, label + ': controls outside the window: ' + closedOff.join(' | '));
      const closed = { top: stackTop(), view: view(), dock: t.dockFit(label) };
      if (narrow) t.need(closed.view.share >= shares.closed, label + ', a part selected: the 3D view keeps only ' + said(closed.view));
      else t.need(closed.view.width >= 96 && closed.view.height >= 96, label + ', a part selected: the area no panel covers is only ' + said(closed.view));
      if (id && closed.view.height >= 96) t.markerOn(id, label);
      closed.view = said(closed.view);
      let open = null;
      if (narrow) {
        t.button('Parts list').click();
        await t.sleep(700);
        await t.settle();
        const off = t.offWindow();
        t.need(off.length === 0, label + ' with the parts list open: controls outside the window: ' + off.join(' | '));
        const top = stackTop();
        t.need(top >= 0, label + ' with the parts list open: the stack starts ' + -top + ' px above the top of the window');
        const rows = t.wholeRows();
        t.need(rows >= 2, label + ' with the parts list open: only ' + rows + ' whole row(s) of the list show (' + Math.round(document.querySelector('.part-list').getBoundingClientRect().height) + ' px of list)');
        // Everything the sheet holds is there to be used: the search box, the three looks and the model check.
        const held = ['#part-search', '.look-option input', '.check summary'].map((selector) => [...document.querySelectorAll(selector)].filter(t.shown).length);
        t.need(held[0] === 1 && held[1] === 3 && held[2] === 1, label + ' with the parts list open: the sheet shows ' + held[0] + ' search box, ' + held[1] + ' looks and ' + held[2] + ' model check');
        const left = view();
        t.need(left.share >= shares.open, label + ' with the parts list open: the 3D view keeps only ' + said(left));
        open = { top, rows, list: t.rect('.part-list'), sheet: t.rect('.panel'), view: said(left), stripShown: t.shown(document.querySelector('.details')), dockShown: t.shown(document.querySelector('.dock')) };
        t.button('Hide parts').click();
        await t.sleep(700);
        await t.settle();
        t.need(t.shown(document.querySelector('.dock')) && t.shown(document.querySelector('.details')) && g.selected() === id, label + ': with the parts list put away again the dock or the selected part\'s strip is missing');
        t.dockFit(label + ', parts list put away again');
      } else {
        const rows = t.wholeRows();
        t.need(rows >= 2, label + ': only ' + rows + ' whole row(s) of the parts list show in the side panel');
        open = { rows, list: t.rect('.part-list') };
      }
      const drawn = await t.idle(label + ', at rest');
      return { layout: narrow ? 'narrow (sheet)' : 'side panel', listClosed: closed, listOpen: open, framesAtRest: drawn };
    }, shares),
    wait: 200,
    ...(shot ? { shot } : {}),
  });
  // The same with the list left open, for the still.
  const shortOpenStill = (size, shot) => ({
    name: `window ${size[0]} x ${size[1]}: the parts list open with a part selected (a still)`,
    size,
    eval: js(async () => {
      const t = await window.__setup();
      await t.sleep(500);
      if (t.button('Parts list')) t.button('Parts list').click();
      await t.sleep(700);
      await t.settle();
      return { sheet: t.rect('.panel'), list: t.rect('.part-list'), wholeRows: t.wholeRows(), outsideTheWindow: t.offWindow() };
    }),
    wait: 200,
    shot,
  });
  return [
    {
      name: 'cold load at 768 x 900: the blow-up plays and ends within 10 s; the side panel stays and the dock fits',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        sessionStorage.removeItem('shotProblems');
        sessionStorage.removeItem('shotNotChecked');
        while (g.autoplay() !== 'finished' && performance.now() < 10500) await t.sleep(250);
        const info = g.autoplayInfo();
        t.need(info.state === 'finished' && info.endedAtMs < 10000 && g.exploded() === 1, 'cold load at 768 x 900: auto-play ' + info.state + ', ended at ' + info.endedAtMs + ', amount ' + g.exploded());
        await t.settle();
        const layout = t.midStart('768 x 900 from a cold load');
        const drawn = await t.idle('768 x 900, blown apart');
        return { endedAtMs: Math.round(info.endedAtMs), ...layout, framesAtRest: drawn };
      }),
      wait: 300,
      shot: 'm01-768-blown-apart',
    },
    {
      name: '768 x 900: a lid screw selected; the card shows every fact, stays clear of the dock, and the mark is on the part',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const id = t.picks.screw;
        g.select(id);
        await t.sleep(1700);
        await t.settle();
        const marker = t.markerOn(id, '768 x 900, screw selected');
        const card = document.querySelector('.details').getBoundingClientRect();
        const dock = document.querySelector('.dock').getBoundingClientRect();
        t.need(card.bottom <= dock.top + 0.5 && card.right <= innerWidth && card.left >= 0, 'at 768 x 900 the details card runs over the dock or out of the window');
        const cut = [...document.querySelectorAll('.details dt, .details dd')].filter((element) => element.getBoundingClientRect().bottom > card.bottom + 0.5).length;
        t.need(cut === 0, 'at 768 x 900 the details card cuts off ' + cut + ' of its facts');
        const map = t.rect('.details .where-map');
        t.need(!!map && map.y + map.h <= card.bottom + 0.5, 'at 768 x 900 the where-drawing is cut off although there is room: ' + JSON.stringify(map));
        const order = t.pageOrder().map((entry) => entry.what);
        t.need(order.join() === 'panel,details-live,dock', 'at 768 x 900 the page order is ' + order.join(', '));
        return { marker, card: t.rect('.details'), map, order };
      }),
      wait: 200,
      shot: 'm02-768-screw-selected',
    },
    atSize([768, 900], 'm03-768-move-view-checked'),
    atSize([900, 700], 'm04-900x700'),
    atSize([940, 700]),
    atSize([941, 700]),
    atSize([721, 700], 'm05-721x700'),
    atSize([720, 700]),
    atSize([600, 800]),
    atSize([320, 640], 'm06-320x640'),
    shortWindow([667, 375], 'm08-667x375-part-selected'),
    shortOpenStill([667, 375], 'm08b-667x375-list-open-part-selected'),
    {
      name: '667 x 375: the parts list is put away again',
      eval: js(async () => {
        const t = await window.__setup();
        if (t.button('Hide parts')) t.button('Hide parts').click();
        await t.sleep(600);
        await t.settle();
        return { dock: t.shown(document.querySelector('.dock')), strip: t.shown(document.querySelector('.details')) };
      }),
    },
    shortWindow([640, 360]),
    shortWindow([568, 320], 'm08c-568x320-part-selected'),
    // Too small to promise the 3D view a share (the dock needs two rows here): nothing may be out of reach all the same.
    shortWindow([480, 320], 'm08d-480x320-part-selected', { closed: 0, open: 0 }),
    // A little taller than a phone held sideways: the strip and the dock still step aside for the open sheet,
    // because there is no room for all three (the rule is measured on the page, not a fixed window height).
    shortWindow([700, 490], 'm08e-700x490-part-selected'),
    shortOpenStill([700, 490], 'm08f-700x490-list-open-part-selected'),
    {
      name: '700 x 490: the parts list is put away again',
      eval: js(async () => {
        const t = await window.__setup();
        if (t.button('Hide parts')) t.button('Hide parts').click();
        await t.sleep(600);
        await t.settle();
        return { dock: t.shown(document.querySelector('.dock')), strip: t.shown(document.querySelector('.details')) };
      }),
    },
    shortWindow([844, 390], 'm09-844x390-part-selected'),
    {
      name: 'window 320 x 640, the part with the longest name selected: "More" shows the whole name',
      size: [320, 640],
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        await t.sleep(700);
        const id = t.picks.longName;
        const name = t.byId[id].name;
        g.select(id);
        await t.sleep(1700);
        await t.settle();
        const title = () => document.querySelector('.details h2');
        const cut = (element) => element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1;
        const inStrip = { text: title().innerText, cutShort: cut(title()), box: t.rect(title()) };
        t.button('More').click();
        await t.sleep(600);
        await t.settle();
        const open = { text: title().innerText, cutShort: cut(title()), box: t.rect(title()) };
        t.need(open.text === name && !open.cutShort, 'with "More" open the name of ' + name + ' is still cut short or not shown: ' + JSON.stringify(open));
        const card = document.querySelector('.details').getBoundingClientRect();
        const box = title().getBoundingClientRect();
        t.need(box.left >= card.left && box.right <= card.right + 0.5 && box.top >= card.top - 0.5, 'with "More" open the name runs out of the card: ' + JSON.stringify(open.box));
        const off = t.offWindow();
        t.need(off.length === 0, '320 x 640 with "More" open: controls outside the window: ' + off.join(' | '));
        t.need(!!t.button('Less') && !!t.button('Clear'), '320 x 640 with "More" open: "Less" or "Clear" is missing');
        t.markerOn(id, '320 x 640, the part with the longest name');
        return { name, letters: name.length, inStrip, withMoreOpen: open, card: t.rect('.details') };
      }),
      wait: 200,
      shot: 'm10-320x640-long-name-more-open',
    },
    atSize([1280, 720], 'm07-1280x720'),
    {
      name: 'back at 768 x 900 with the selection cleared: nothing is drawn at rest',
      size: [768, 900],
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        await t.sleep(700);
        g.select(null);
        await t.sleep(900);
        await t.settle();
        const drawn = await t.idle('768 x 900 after the window sizes');
        return { framesAtRest: drawn, dock: t.dockFit('768 x 900 again') };
      }),
    },
    // A wider, taller window on which a fresh visit starts with the move buttons open above the dock: the card of the
    // selected part then has less room than the window's height alone suggests, and gets its tighter layout.
    // (One look to a step: the bigger picture takes longer to draw, and a step has a minute and a half.)
    ...detailsCardSteps(
      js,
      [
        { size: [1280, 720], pad: 'open', looks: ['studio'], shot: 'card-1280x720-mainboard' },
        { size: [1280, 720], pad: 'open', looks: ['blueprint'], shot: null },
        { size: [1280, 720], pad: 'open', looks: ['night'], shot: null },
        { size: [1280, 720], pad: 'closed', looks: ['studio'], shot: null },
        // Shorter windows, with the move buttons opened by hand (a new visit starts with them put away there):
        // the card decides from the room it really has, and stands beside the buttons when it has none above them.
        { size: [1366, 657], pad: 'open', looks: ['studio'], shot: 'card-1366x657-pad-open-mainboard' },
        { size: [1366, 657], pad: 'closed', looks: ['studio'], shot: null },
        { size: [1280, 650], pad: 'open', looks: ['studio'], shot: null },
        { size: [1280, 600], pad: 'open', looks: ['studio'], shot: null },
        { size: [960, 540], pad: 'open', looks: ['studio'], shot: 'card-960x540-pad-open-mainboard' },
        // Narrower than about 940 px the dock is three rows tall and the card has too little height wherever it
        // stands, the buttons open or put away: it is the short strip there, with "More" for the rest.
        { size: [900, 540], pad: 'open', strip: true, shot: 'card-900x540-pad-open-strip-more' },
        { size: [900, 540], pad: 'closed', strip: true, shot: null },
        { size: [800, 500], pad: 'open', strip: true, shot: 'card-800x500-pad-open-strip-more' },
      ],
      [768, 900],
    ),
    // A new visit in a short, wide window starts with the move buttons put away; in a tall one, with them open.
    ...[
      { size: [1366, 657], open: false },
      { size: [1366, 900], open: true },
      { size: [768, 900], open: false },
    ].map((want) => ({
      name: 'a new visit at ' + want.size.join(' x ') + ' starts with the move buttons ' + (want.open ? 'open' : 'put away'),
      size: want.size,
      reload: true,
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        await g.ready;
        await t.settle(12000, 600);
        const toggle = document.querySelector('.pad-toggle');
        const open = !!toggle && toggle.getAttribute('aria-expanded') === 'true';
        t.need(!!toggle && open === window.__values.open && !!document.querySelector('.view-pad') === open, 'a new visit at ' + innerWidth + ' x ' + innerHeight + ' starts with the move buttons ' + (open ? 'open' : 'put away'));
        return { window: [innerWidth, innerHeight], moveButtonsOpen: open };
      }, want),
      wait: 200,
    })),
    { name: 'verdict', eval: js(verdict) },
  ];
}

// ---------------------------------------------------------------------------------------------
// Phone layout, 375 x 812, cold load
// ---------------------------------------------------------------------------------------------
function phoneSteps(js) {
  return [
    {
      name: 'cold load on a phone-sized screen: the blow-up plays, the 3D view keeps most of the screen',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        sessionStorage.removeItem('shotProblems');
        sessionStorage.removeItem('shotNotChecked');
        while (g.autoplay() !== 'finished' && performance.now() < 10500) await t.sleep(250);
        const info = g.autoplayInfo();
        t.need(info.state === 'finished' && info.endedAtMs < 10000 && g.exploded() === 1, 'phone cold load: auto-play ' + info.state + ', ended at ' + info.endedAtMs + ', amount ' + g.exploded());
        g.explode(0);
        await t.settle();
        const layout = t.phoneStart('phone, cold load');
        return { endedAtMs: Math.round(info.endedAtMs), ...layout, title: document.querySelector('.panel-head h1')?.innerText };
      }),
      wait: 300,
      shot: 'p01-phone-assembled',
    },
    {
      name: 'phone: script time for one blow-up pose; blown apart at rest',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        // How much work one step of the slider is, apart from drawing: 201 poses set one after another.
        const started = performance.now();
        for (let i = 0; i <= 200; i++) g.explode(i / 200);
        const perPose = (performance.now() - started) / 201;
        t.need(perPose < 4, 'setting one blow-up pose takes ' + perPose.toFixed(2) + ' ms of script time');
        g.explode(1);
        await t.settle();
        const drawn = await t.idle('phone, at rest at t = 1');
        return { amount: g.exploded(), framesAtRest: drawn, msPerPose: +perPose.toFixed(3), viewpoint: g.viewpoint() };
      }),
      wait: 200,
      shot: 'p02-phone-blown-apart',
    },
    {
      name: 'phone: where the sheet handle is, for a real tap',
      eval: js(async () => {
        const t = await window.__setup();
        return { handle: t.rect(t.button('Parts list')) };
      }),
      click: "window.__t.centre(window.__t.button('Parts list'))",
      wait: 900,
    },
    {
      name: 'phone: the sheet is open; at least four rows of the list show, the search box has its name, the look is one row under the list',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        await t.settle();
        const panel = t.rect('.panel');
        t.need(panel.h > 200, 'the parts sheet did not open: it is ' + panel.h + ' px tall');
        t.need(t.button('Hide parts')?.getAttribute('aria-expanded') === 'true', 'the sheet handle does not say it is open');
        const list = document.querySelector('.part-list').getBoundingClientRect();
        const whole = [...document.querySelectorAll('.part-row')].filter((row) => row.getBoundingClientRect().top >= list.top - 0.5 && row.getBoundingClientRect().bottom <= list.bottom + 0.5).length;
        t.need(whole >= 4, 'with the sheet open only ' + whole + ' whole row(s) of the parts list show (' + Math.round(list.height) + ' px of list)');
        const name = document.querySelector('label[for="part-search"]');
        t.need(t.shown(name) && name.innerText.trim() === 'Search parts', 'phone: the search box has no name that shows');
        const hint = document.querySelector('.search .count');
        t.need(!t.shown(hint), 'phone: the hint line under the search box still takes a row');
        // In the sheet, top to bottom: search, list, look, model check. The page order is the same.
        const blocks = ['.search', '.part-list', '.look-pick', '.check'].map((selector) => document.querySelector(selector));
        const tops = blocks.map((element) => Math.round(element.getBoundingClientRect().top));
        t.need(tops.every((top, i) => i === 0 || top > tops[i - 1]), 'phone sheet: search, list, look and model check are not drawn in that order: ' + tops.join(', '));
        t.need(blocks.every((element, i) => i === 0 || blocks[i - 1].compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING), 'phone sheet: the page order is not search, list, look, model check');
        const look = t.rect('.look-pick');
        t.need(look.h <= 56, 'phone: the Look control is ' + look.h + ' px tall, not one compact row');
        const options = [...document.querySelectorAll('.look-option')].map((element) => t.rect(element));
        t.need(options.length === 3 && options.every((box) => box.w >= 44 && box.h >= 44 && box.x >= 0 && box.x + box.w <= innerWidth), 'phone: a Look option is smaller than 44 px or off the screen: ' + JSON.stringify(options));
        const edgeless = t.edgeless('.look-option, .sheet-toggle');
        t.need(edgeless.length === 0, 'buttons without an edge that shows: ' + JSON.stringify(edgeless));
        // Put the keyboard on the row of the lid screw, as arrow keys would.
        const row = document.querySelector('.part-row[data-row="' + t.indexOf(t.picks.screw) + '"]');
        t.need(!!row, 'the lid screw is not in the list');
        row.scrollIntoView({ block: 'center' });
        row.focus();
        return { sheet: panel, listHeight: Math.round(list.height), wholeRows: whole, look, tops, focusOn: document.activeElement?.innerText?.replace(/\n+/g, ' | ') };
      }),
      wait: 300,
      shot: 'p03-phone-sheet-open',
    },
    { name: 'phone: a real Enter key on the row', key: 'Enter', wait: 1900 },
    {
      name: 'phone: Enter chose the part and closed the sheet; the keyboard is on the sheet handle; the strip leads with where the part goes',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        await t.settle();
        const id = t.picks.screw;
        const after = t.rect('.panel');
        t.need(after.h <= 70, 'choosing a part left the sheet open (' + after.h + ' px), covering the 3D view');
        t.need(g.selected() === id, 'the list selected ' + g.selected());
        const active = document.activeElement;
        t.need(active?.id === 'sheet-toggle', 'after Enter on a row the keyboard is on ' + (active === document.body ? 'nothing (the page body)' : active?.tagName + '#' + active?.id + '.' + active?.className) + ', not on the sheet handle');
        const marker = t.markerOn(id, 'phone, screw chosen from the list');
        const strip = t.rect('.details');
        t.need(strip.h <= 80, 'the details strip is ' + strip.h + ' px tall');
        const ring = t.ring();
        t.need(ring && ring.cy + ring.r < strip.y, 'the ring on the part reaches under the details strip');
        const tag = t.rect('.marker-label');
        t.need(tag.x >= 0 && tag.x + tag.w <= innerWidth && tag.y >= 0 && tag.y + tag.h <= strip.y, 'the name tag is cut off or under the strip: ' + JSON.stringify(tag));
        t.need(!t.shown(document.querySelector('.details .where-map')), 'the where-drawing shows in the compact strip');
        const where = document.querySelector('.details dd')?.textContent ?? '';
        const brief = document.querySelector('.details-brief')?.innerText ?? '';
        t.need(where.length > 3 && brief.startsWith(where), 'the strip does not lead with where the part goes ("' + where + '"): ' + brief);
        // Top to bottom on the screen and in the page: the strip, the dock, the sheet.
        const order = t.pageOrder();
        t.need(order.map((entry) => entry.what).join() === 'details-live,dock,panel' && order.every((entry, i) => i === 0 || entry.top > order[i - 1].top), 'phone: the page order does not match what is drawn: ' + JSON.stringify(order));
        t.dockFit('phone, part selected');
        return { sheetAfter: after.h, focusOn: active?.id, marker, strip, stripText: document.querySelector('.details-head')?.innerText.replace(/\n+/g, ' | '), order, share: Math.round(t.freeShare() * 100) + '%' };
      }),
      wait: 200,
      shot: 'p04-phone-screw-selected-blown',
    },
    {
      name: 'phone: "More" opens the facts and the where-drawing; the facts come first',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        t.button('More').click();
        await t.sleep(600);
        await t.settle();
        const card = document.querySelector('.details');
        const box = card.getBoundingClientRect();
        const text = card.querySelector('dl')?.innerText.replace(/\n+/g, ' | ');
        t.need(box.height > 120 && /Where/.test(text ?? ''), '"More" did not open the details');
        const cut = [...card.querySelectorAll('dt, dd')].filter((element) => element.getBoundingClientRect().bottom > box.bottom + 0.5).map((element) => element.innerText.slice(0, 20));
        t.need(cut.length === 0, 'phone: with "More" open the card cuts off facts: ' + cut.join(' | '));
        const map = card.querySelector('.where-map');
        const mapBox = map?.getBoundingClientRect();
        t.need(!!map && mapBox.height > 40 && mapBox.left >= box.left && mapBox.right <= box.right, 'phone: the where-drawing is missing or too wide under "More": ' + JSON.stringify(t.rect(map)));
        // The drawing is the last thing in the card: in view, or reached by scrolling the card.
        const reachable = mapBox.bottom <= box.bottom + 0.5 || card.scrollHeight > card.clientHeight;
        t.need(reachable, 'phone: the where-drawing is cut off and the card does not scroll');
        const words = [...map.querySelectorAll('text')].map((element) => parseFloat(getComputedStyle(element).fontSize));
        t.need(words.every((size) => size >= 12), 'phone: words in the where-drawing smaller than 12 px: ' + words.join(', '));
        const marker = t.markerOn(t.picks.screw, 'phone, details opened');
        t.button('Clear', card).focus();
        return { card: t.rect(card), text, map: t.rect(map), mapInViewWithoutScrolling: mapBox.bottom <= box.bottom + 0.5, marker, focusOn: document.activeElement?.innerText };
      }),
      wait: 200,
      shot: 'p05-phone-details-more',
    },
    { name: 'phone: a real Enter key on Clear', key: 'Enter', wait: 1500 },
    {
      name: 'phone: Clear by keyboard puts the keyboard on the 3D view (the list is put away); a part of a unit selected while assembled',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        await t.settle();
        t.need(g.selected() === null, 'phone: Enter on Clear did not clear the selection');
        const active = document.activeElement;
        t.need(active?.id === 'stage', 'phone: after Clear the keyboard is on ' + (active === document.body ? 'nothing (the page body)' : active?.tagName + '#' + active?.id) + ', not on the 3D view');
        g.explode(0);
        await t.settle();
        g.select(t.picks.unitPart);
        await t.sleep(1800);
        await t.settle();
        const marker = t.markerOn(t.picks.unitPart, 'phone, part of a unit selected while assembled');
        t.need(g.ghosted().length > 0, 'phone: nothing was faded for a part inside the machine');
        return { focusAfterClear: active?.id, marker, ghosted: g.ghosted().length, strip: t.rect('.details') };
      }),
      wait: 200,
      shot: 'p06-phone-unit-part-selected-assembled',
    },
    {
      name: 'phone: where "Move view" is, for a real tap',
      eval: js(async () => {
        const t = await window.__setup();
        window.__guide.select(null);
        await t.sleep(900);
        await t.settle();
        return { toggle: t.rect(t.button('Move view')) };
      }),
      click: "window.__t.centre(window.__t.button('Move view'))",
      wait: 1200,
    },
    {
      name: 'phone: "Move view" holds the seven views and six moves, all 44 px, all with an edge',
      eval: js(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        await t.settle();
        const pad = t.rect('.view-pad');
        const labels = [...document.querySelectorAll('.view-pad button')].filter(t.shown).map((b) => [b.innerText.trim(), t.rect(b).w, t.rect(b).h]);
        t.need(labels.length === 13, 'expected 7 view buttons and 6 move buttons behind "Move view", found ' + labels.length);
        t.need(labels.every((b) => b[1] >= 44 && b[2] >= 44), 'a button behind "Move view" is smaller than 44 px: ' + JSON.stringify(labels.filter((b) => b[1] < 44 || b[2] < 44)));
        t.need(pad.x >= 0 && pad.x + pad.w <= innerWidth && pad.y >= 0, 'the move buttons run off the screen: ' + JSON.stringify(pad));
        const edgeless = t.edgeless('.dock button, .view-pad button');
        t.need(edgeless.length === 0, 'buttons without an edge that shows: ' + JSON.stringify(edgeless));
        t.dockFit('phone with the move buttons open');
        t.button('Rear', document.querySelector('.view-pad')).click();
        await t.sleep(1200);
        await t.settle();
        const drawn = await t.idle('phone, after a view button');
        return { pad, labels: labels.map((b) => b[0]), viewpoint: g.viewpoint(), free: t.free(), framesAtRest: drawn };
      }),
      wait: 200,
      shot: 'p07-phone-move-view',
    },
    { name: 'verdict', eval: js(verdict) },
  ];
}

// ---------------------------------------------------------------------------------------------
// Script time for one blow-up pose, on a model of thousands of parts (640 x 360)
// ---------------------------------------------------------------------------------------------
function bigSteps(js, picks) {
  // One guide: how long setting a pose takes with the camera holding the model, with the camera
  // moved by the person, and a paced drag with a part selected. Reported; fails only over a generous ceiling.
  const measure = (guide, parts, ceiling, shot) => ({
    name: `script time for one blow-up pose on ${guide} (${parts} parts)`,
    eval: js(
      async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const want = window.__values;
        location.hash = '#/g/' + want.guide;
        const began = performance.now();
        while (g.stats().parts !== want.parts && performance.now() - began < 90000) await t.sleep(100);
        if (!t.need(g.stats().parts === want.parts, 'the guide ' + want.guide + ' did not open: ' + g.stats().parts + ' parts on the stage, not ' + want.parts)) return { opened: false };
        await g.ready;
        const settle = () => t.settle(60000, 900);
        // 101 poses set one after another with nothing drawn in between: script time alone.
        const loop = () => {
          const started = performance.now();
          for (let i = 0; i <= 100; i++) g.explode(i / 100);
          return +((performance.now() - started) / 101).toFixed(3);
        };
        const paced = async () => {
          const framesBefore = g.frames();
          const started = performance.now();
          for (let i = 1; i <= 12; i++) {
            g.explode(i / 24);
            await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
          }
          return { steps: 12, wallMsPerStep: +((performance.now() - started) / 12).toFixed(1), framesDrawn: g.frames() - framesBefore };
        };
        const out = { guide: want.guide, parts: g.stats().parts, loadMs: g.stats().loadMs, window: [innerWidth, innerHeight] };
        g.explode(0); // stops the blow-up that plays by itself
        await settle();
        out.msPerPose_cameraHoldingModel = loop();
        out.msPerPose_cameraHoldingModel_again = loop();
        g.explode(0);
        await settle();
        g.nudge({ turn: 1 });
        await t.sleep(600);
        await settle();
        out.msPerPose_cameraFree = loop();
        g.explode(0);
        await settle();
        // One drawn frame per step with the camera holding the model: script and drawing together.
        g.setView('three-quarter');
        await t.sleep(1500);
        await settle();
        out.dragHoldingModel = await paced();
        g.explode(0);
        await settle();
        // The same with a part selected: what is in its way is looked at again now and then.
        const id = g.partIds().includes(want.select) ? want.select : g.partIds()[0];
        g.select(id);
        await t.sleep(1500);
        await settle();
        const before = g.stats();
        out.dragPartSelected = await paced();
        await settle();
        const after = g.stats();
        const casts = after.ghostCasts - before.ghostCasts;
        out.ghost = { castsDuringDragAndSettle: casts, msPerCast: +((after.ghostCastMs - before.ghostCastMs) / Math.max(1, casts)).toFixed(2) };
        out.ghosted = g.ghosted().length;
        out.quality = g.quality().tier;
        g.select(null);
        g.explode(0);
        await settle();
        out.framesAtRest = await t.idle(want.guide + ', at rest after the timing', 1200);
        const worst = Math.max(out.msPerPose_cameraHoldingModel, out.msPerPose_cameraHoldingModel_again);
        const c = want.ceiling;
        t.need(worst <= c.holdingMs, want.guide + ' (' + want.parts + ' parts): one blow-up pose takes ' + worst + ' ms of script time while the camera holds the model; the ceiling is ' + c.holdingMs + ' ms');
        t.need(out.msPerPose_cameraFree <= c.freeMs, want.guide + ' (' + want.parts + ' parts): one blow-up pose takes ' + out.msPerPose_cameraFree + ' ms of script time with the camera moved by the person; the ceiling is ' + c.freeMs + ' ms');
        t.need(casts === 0 || out.ghost.msPerCast <= c.castMs, want.guide + ' (' + want.parts + ' parts): one look at what is in the way of the selected part takes ' + out.ghost.msPerCast + ' ms; the ceiling is ' + c.castMs + ' ms');
        out.ceiling = c;
        return out;
      },
      { guide, parts, ceiling, select: picks.unitPart },
    ),
    wait: 300,
    ...(shot ? { shot } : {}),
  });
  return [
    { name: 'cold load; a fresh list of problems', eval: js(async () => (await window.__setup(), sessionStorage.removeItem('shotProblems'), sessionStorage.removeItem('shotNotChecked'), 'ready')) },
    measure(BIG.guide, picks.parts * BIG.copies, BIG_CEILING, 'big-01-x20-assembled'),
    measure(GUIDE, picks.parts, SMALL_CEILING),
    { name: 'verdict', eval: js(verdict) },
  ];
}

// ---------------------------------------------------------------------------------------------
// Building step by step: the pose of every step (960 x 540, low tier)
// ---------------------------------------------------------------------------------------------

// Helpers for the walk runs, installed in the page beside the others: the guide file as the site
// serves it, and what it says each part belongs to, worked out here from the two files alone
// (never from the viewer's own plan), so the checks do not mark their own homework.
const walkKit = async () => {
  if (window.__k) return window.__k;
  const t = await window.__setup();
  const k = {};
  k.guide = await (await fetch('guides/' + t.picks.guide + '/guide.json')).json();
  const groupIds = new Set(t.file.groups.map((group) => group.id));
  // A piece is a part id, a group id (everything under it), or a list of part ids.
  const idsOf = (piece) => (Array.isArray(piece) ? piece : [piece]).flatMap((id) => (t.byId[id] ? [id] : groupIds.has(id) ? t.parts.filter((p) => p.id.startsWith(id + '/')).map((p) => p.id) : []));
  // Which step fits each part: 0 for a part that is there from the start.
  k.fit = Object.fromEntries(t.parts.map((p) => [p.id, 0]));
  k.stepParts = {};
  k.cableParts = {};
  k.guide.steps.forEach((step, index) => {
    const n = index + 1;
    k.stepParts[n] = [];
    k.cableParts[n] = [];
    for (const item of step.items) {
      const binding = k.guide.bindings[item.use];
      for (const piece of (binding && binding.pieces) || []) {
        for (const id of idsOf(piece)) {
          k.fit[id] = n;
          k.stepParts[n].push(id);
          if (item.cable) k.cableParts[n].push(id);
        }
      }
    }
  });
  k.count = k.guide.steps.length;
  // How many parts are in the picture at step n: everything fitted before it, and its own pieces.
  k.shownAt = (n) => t.parts.filter((p) => k.fit[p.id] <= n).length;
  // Where two pose texts first differ, in words.
  k.diff = (shown, wanted) => {
    const [a, cablesA] = shown.split('|');
    const [b, cablesB] = wanted.split('|');
    const partsA = a.split(' ');
    const partsB = b.split(' ');
    for (let i = 0; i < Math.max(partsA.length, partsB.length); i++) {
      if (partsA[i] !== partsB[i]) return 'first difference at ' + (t.parts[i] ? t.parts[i].id : 'part ' + i) + ': drawn as "' + partsA[i] + '", the rule gives "' + partsB[i] + '" (- not drawn, = in place, else offset in hundredths of a millimetre and how solid)';
    }
    return cablesA !== cablesB ? 'the cables differ: drawn ' + cablesA + ', the rule gives ' + cablesB : 'no difference';
  };
  window.__k = k;
  return k;
};

function walkPoseSteps(js, stepCount) {
  const KIT = `window.__walkKit = window.__walkKit || (${walkKit.toString()});`;
  const jw = (fn, values) => KIT + ' ' + js(fn, values);
  const two = (n) => String(n).padStart(2, '0');

  // One still: a step at a moment inside it.
  const still = (n, tt) => ({
    name: `step ${n} at t = ${tt}: what is drawn is the pose the rule gives; only this step's parts are written; nothing is drawn at rest`,
    eval: jw(
      async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const k = await window.__walkKit();
        const w = g.walk;
        const { n, tt } = window.__values;
        const label = 'step ' + n + ' at t = ' + tt;
        await w.ready;
        w.show(n, tt);
        await w.settled();
        await t.settle(8000, 400);
        const state = w.state();
        const row = w.steps()[n - 1];
        if (!t.need(!!row, label + ': the guide has no such step')) return { n, tt };
        t.need(state.mode === 'build' && state.n === n && !state.playing && !state.held, label + ': the viewer is not resting on that step: ' + JSON.stringify(state));
        t.need(state.moves ? state.t === tt : state.t === 1, label + ': the moment inside the step is ' + state.t);
        t.need(g.exploded() === 0 && !g.selected(), label + ': the blow-up is at ' + g.exploded() + ' and "' + g.selected() + '" is selected; building starts from the assembled model with nothing selected');
        const key = w.poseKey();
        const wanted = w.expectedPoseKey(n, tt);
        t.need(key === wanted, label + ': what is drawn is not the pose the rule gives; ' + k.diff(key, wanted));
        // How many parts are drawn, against the parts list and the guide file. A cable with a shape
        // is not there at the start of its step and is there at its end.
        const most = k.shownAt(n);
        const least = most - k.cableParts[n].length;
        const shown = w.shown();
        const wantShown = tt === 1 ? shown === most : tt === 0 ? shown === least : shown >= least && shown <= most;
        t.need(wantShown, label + ': ' + shown + ' parts are drawn; the parts list and the guide file give ' + (tt === 1 ? most : tt === 0 ? least : least + ' to ' + most));
        t.need(row.parts === k.stepParts[n].length, label + ': the viewer moves ' + row.parts + ' parts in this step; the guide file gives it ' + k.stepParts[n].length);
        // Every part fitted by an earlier step (or there from the start) is exactly in place.
        const wrong = t.parts.filter((p) => {
          const box = g.partBox(p.id);
          return k.fit[p.id] < n && !t.same(box, p.bbox);
        });
        t.need(wrong.length === 0, label + ': ' + wrong.length + ' part(s) fitted earlier are not in place, e.g. ' + (wrong[0] && wrong[0].id));
        // A move to another moment and back: no frame of it hands the store more than this step's
        // own parts, and it ends on the same picture.
        t.need(w.writes() === 0, label + ': ' + w.writes() + ' parts were written as if by a frame of a move, straight after a change of step');
        let writes = 0;
        if (state.moves) {
          w.seek(0.37);
          writes = Math.max(writes, w.writes());
          const mid = w.poseKey();
          const midWanted = w.expectedPoseKey(n, 0.37);
          t.need(mid === midWanted, label + ': after a seek to 0.37 what is drawn is not the pose the rule gives; ' + k.diff(mid, midWanted));
          w.seek(tt);
          writes = Math.max(writes, w.writes());
          await w.settled();
          await t.settle(8000, 400);
          t.need(w.poseKey() === key, label + ': seeking away and back did not give the same picture; ' + k.diff(w.poseKey(), key));
        }
        t.need(writes <= row.parts, label + ': one frame of the move handed ' + writes + ' parts to the store; the step has only ' + row.parts);
        const drawn = await t.idle(label, 1500);
        return { n, t: tt, shown, stepParts: row.parts, writesPerFrame: writes, framesAtRest: drawn };
      },
      { n, tt },
    ),
    wait: 200,
    shot: `walk-${two(n)}-t${String(tt).replace('.', '')}`,
  });

  // Step 7 at a moment in the middle of its move, reached one way; the pose text is kept (or compared with the one kept).
  const route = (name, how, reload) => ({
    name: 'step 7, ' + name + ': the same pose as by any other way',
    ...(reload ? { reload: true } : {}),
    eval: jw(
      async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const k = await window.__walkKit();
        const w = g.walk;
        const { how } = window.__values;
        await w.ready;
        if (how === 'cold') {
          const state = w.state();
          t.need(state.mode === 'look', 'after a cold load the viewer is already in build mode: ' + JSON.stringify(state));
        } else if (how === 'forwards') {
          for (let n = 1; n <= 6; n++) w.show(n);
        } else {
          w.show(k.count);
          for (let n = k.count - 1; n >= 8; n--) w.show(n);
        }
        w.show(7, 0.5);
        await w.settled();
        await t.settle(8000, 400);
        const key = w.poseKey();
        const wanted = w.expectedPoseKey(7, 0.5);
        t.need(key === wanted, 'step 7 reached ' + how + ': what is drawn is not the pose the rule gives; ' + k.diff(key, wanted));
        if (how === 'cold') sessionStorage.setItem('walkStep7', key);
        else t.need(key === sessionStorage.getItem('walkStep7'), 'step 7 reached ' + how + ' is not the picture it is from a cold load; ' + k.diff(key, sessionStorage.getItem('walkStep7') || '|'));
        const drawn = await t.idle('step 7 reached ' + how, 1500);
        return { how, shown: w.shown(), framesAtRest: drawn, autoplay: g.autoplay() };
      },
      { how },
    ),
    wait: 200,
    shot: 'walk-route-' + how,
  });

  const steps = [
    {
      name: 'the address asks for the low tier',
      eval: js(async () => {
        const t = await window.__setup();
        sessionStorage.removeItem('shotProblems');
        sessionStorage.removeItem('shotNotChecked');
        sessionStorage.removeItem('walkStep7');
        localStorage.setItem('ag-look', 'studio');
        history.replaceState(null, '', '?q=low#/g/' + t.picks.guide);
        return { address: location.search + location.hash };
      }),
    },
    {
      name: 'cold load on the low tier: the guide file is fetched, passes its check and gives one row per step',
      reload: true,
      eval: jw(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const k = await window.__walkKit();
        const w = g.walk;
        await w.ready;
        const check = w.check();
        t.need(check.result === 'pass', 'the guide file does not pass its check: ' + check.result + ' ' + JSON.stringify(check.problems.map((p) => p.message)));
        const rows = w.steps();
        t.need(rows.length === k.count, 'the viewer has ' + rows.length + ' steps; the guide file has ' + k.count);
        t.need(rows.every((row, i) => row.id === k.guide.steps[i].id && row.title === k.guide.steps[i].title), 'the steps are not those of the guide file, in its order');
        t.need(g.quality().tier === 'low', 'the low tier asked for in the address is not on: ' + g.quality().tier);
        const state = w.state();
        t.need(state.mode === 'look', 'the viewer opened in build mode: ' + JSON.stringify(state));
        // Every part goes by its step: none is left over, none is fitted by a step that is not there.
        const fromStart = t.parts.filter((p) => w.stepOf(p.id) === 0).length;
        const bySteps = t.parts.filter((p) => w.stepOf(p.id) > 0).length;
        t.need(fromStart + bySteps === t.parts.length, (t.parts.length - fromStart - bySteps) + ' parts are not accounted for by the guide');
        t.need(t.parts.every((p) => w.stepOf(p.id) === k.fit[p.id]), 'the viewer and the guide file disagree on which step fits a part, e.g. ' + (t.parts.find((p) => w.stepOf(p.id) !== k.fit[p.id]) || {}).id);
        t.need(w.stepOf('no-such-part') === null, 'an unknown part id is given a step');
        return { check: check.result, steps: rows.length, fromStart, bySteps, playMs: rows.map((row) => row.ms), gates: rows.filter((row) => row.gates.length).map((row) => row.n + ':' + row.gates.join('+')) };
      }),
    },
  ];
  for (let n = 1; n <= stepCount; n++) for (const tt of [0, 0.5, 1]) steps.push(still(n, tt));
  steps.push(
    {
      name: 'step 11 plays through by itself, at the speed the plan gives, and comes to rest in place',
      eval: jw(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const w = g.walk;
        await w.ready;
        w.show(11, 0);
        await w.settled();
        await t.settle(8000, 400);
        const row = w.steps()[10];
        const framesBefore = g.frames();
        const started = performance.now();
        w.play();
        t.need(w.state().playing, 'play() did not start the step: ' + JSON.stringify(w.state()));
        await t.sleep(Math.round(row.ms / 2));
        const half = w.state();
        const writesMidway = w.writes();
        await w.settled();
        const took = Math.round(performance.now() - started);
        const frames = g.frames() - framesBefore;
        const state = w.state();
        t.need(half.playing && half.t > 0.1 && half.t < 0.95, 'half way through its time the step is at t = ' + half.t + (half.playing ? '' : ' and no longer playing'));
        t.need(!state.playing && state.t === 1, 'after playing, the step rests at t = ' + state.t + (state.playing ? ' and is still playing' : ''));
        t.need(took >= row.ms * 0.9 && took <= row.ms + 2500, 'the step took ' + took + ' ms to play; the plan gives it ' + row.ms + ' ms');
        t.need(frames >= 3, 'only ' + frames + ' frame(s) were drawn while the step played');
        t.need(writesMidway === row.parts, 'a frame of the play handed ' + writesMidway + ' parts to the store; the step has ' + row.parts);
        t.need(w.poseKey() === w.expectedPoseKey(11, 1), 'after playing, what is drawn is not the step in place');
        // Playing again starts from the piece held out.
        w.play();
        const again = w.state();
        w.pause();
        t.need(again.playing && again.t === 0, 'playing a step that is in place does not start again from the start: ' + JSON.stringify(again));
        w.show(11, 1);
        await w.settled();
        await t.settle(8000, 400);
        const drawn = await t.idle('step 11 after playing', 1500);
        return { planMs: row.ms, tookMs: took, frames, writesPerFrame: writesMidway, framesAtRest: drawn };
      }),
      wait: 200,
      shot: 'walk-11-played',
    },
    route('straight after a cold load', 'cold', true),
    route('by way of steps 1 to 6', 'forwards', false),
    route('back down from the last step', 'backwards', false),
    {
      name: 'finished, then back to "Look around": the assembled model, every part where the parts list says',
      eval: jw(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const k = await window.__walkKit();
        const w = g.walk;
        await w.ready;
        w.show(k.count + 1);
        await w.settled();
        await t.settle(8000, 400);
        const finished = w.state();
        t.need(finished.mode === 'build' && finished.n === k.count + 1 && !finished.moves, 'past the last step the viewer is not "finished": ' + JSON.stringify(finished));
        t.need(w.shown() === t.parts.length, 'finished, ' + w.shown() + ' of ' + t.parts.length + ' parts are drawn');
        t.need(w.poseKey() === w.expectedPoseKey(k.count + 1, 1), 'finished is not the assembled model; ' + k.diff(w.poseKey(), w.expectedPoseKey(k.count + 1, 1)));
        const builtBoxes = t.allBoxes();
        w.leave();
        await w.settled();
        await t.settle(8000, 600);
        const state = w.state();
        t.need(state.mode === 'look', 'after leaving, the viewer is still in build mode');
        t.need(w.shown() === t.parts.length, 'after leaving, ' + w.shown() + ' of ' + t.parts.length + ' parts are drawn');
        const moved = t.parts.filter((p) => !t.same(g.partBox(p.id), p.bbox));
        t.need(moved.length === 0, 'after leaving, ' + moved.length + ' part(s) are not where the parts list says, e.g. ' + (moved[0] && moved[0].id));
        t.need(t.allBoxes() === builtBoxes, 'the finished model and the model after leaving are not the same picture');
        t.need(g.fadedParts().length === 0 && g.exploded() === 0 && !g.selected(), 'after leaving something is still faded, blown apart or selected');
        // "Look around" works as before: the blow-up moves parts again, and comes back.
        g.explode(1);
        await t.settle(8000, 500);
        const apart = t.counts();
        t.need(apart.arrived === apart.movable, 'after leaving, the blow-up no longer works: ' + JSON.stringify(apart));
        g.explode(0);
        await t.settle(8000, 500);
        t.need(t.counts().left === 0, 'after leaving, the model does not close again');
        const drawn = await t.idle('back in "Look around"', 1500);
        return { finishedShown: w.shown(), framesAtRest: drawn };
      }),
      wait: 300,
      shot: 'walk-finished-left',
    },
    {
      name: 'while building the blow-up cannot be moved; a part that is not fitted yet can be chosen, but is not ringed and fades nothing',
      eval: jw(async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const w = g.walk;
        w.show(3, 1);
        await w.settled();
        g.explode(0.5);
        g.explodeTo(1);
        g.replay();
        await t.settle(8000, 500);
        t.need(g.exploded() === 0, 'the blow-up was moved to ' + g.exploded() + ' while building');
        t.need(w.poseKey() === w.expectedPoseKey(3, 1), 'asking for a blow-up while building changed the picture');
        // A part that a later step fits can be chosen, but there is nothing to ring or to fade.
        const later = t.parts.find((p) => w.stepOf(p.id) > 3);
        g.select(later.id);
        await t.settle(8000, 500);
        t.need(g.selected() === later.id, 'a part not fitted yet cannot be chosen');
        t.need(g.fadedParts().length === 0 && t.ring() === null, 'a part that is not drawn has a ring round it, or parts faded for it');
        t.need(w.poseKey() === w.expectedPoseKey(3, 1), 'choosing a part that is not drawn changed the picture');
        g.select(null);
        w.leave();
        await w.settled();
        await t.settle(8000, 600);
        const drawn = await t.idle('after leaving again', 1200);
        return { chosen: later.id, framesAtRest: drawn };
      }),
      wait: 200,
    },
    { name: 'verdict', eval: js(verdict) },
  );
  return steps;
}

// ---------------------------------------------------------------------------------------------
// Building step by step: script time for one frame of a step, on the stand-in and on the
// stand-in copied 20 times (640 x 360). The same step moves the same 24 parts in both.
// ---------------------------------------------------------------------------------------------
/** The most script time one frame of a step may take, in milliseconds. Generous: it is there to catch work that grows with the part count. */
const WALK_CEILING_MS = 0.3;
function walkCostSteps(js, picks) {
  const measure = (guide, parts, shot) => ({
    name: `script time for one frame of step 11 on ${guide} (${parts} parts)`,
    eval: js(
      async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const w = g.walk;
        const want = window.__values;
        location.hash = '#/g/' + want.guide;
        const began = performance.now();
        while (g.stats().parts !== want.parts && performance.now() - began < 90000) await t.sleep(100);
        if (!t.need(g.stats().parts === want.parts, 'the guide ' + want.guide + ' did not open: ' + g.stats().parts + ' parts on the stage, not ' + want.parts)) return { opened: false };
        await g.ready;
        await w.ready;
        const settle = () => t.settle(60000, 900);
        const check = w.check();
        const rows = w.steps();
        if (!t.need(check.result !== 'fail' && check.result !== 'none' && rows.length >= 11, want.guide + ': its steps are not usable: ' + check.result + ' ' + JSON.stringify(check.problems.map((p) => p.message)))) return { opened: true, steps: false };
        const row = rows[10];
        const out = { guide: want.guide, parts: g.stats().parts, step: row.id, stepParts: row.parts, check: check.result, window: [innerWidth, innerHeight] };
        // Once per change of step: every part is looked at. Reported, not held to a ceiling.
        w.show(10, 1);
        await w.settled();
        await settle();
        let started = performance.now();
        for (let i = 0; i < 10; i++) {
          w.show(11, 0);
          w.show(10, 1);
        }
        out.msPerChangeOfStep = +((performance.now() - started) / 20).toFixed(3);
        w.show(11, 0);
        await w.settled();
        await settle();
        // 101 moments of the step set one after another with nothing drawn in between: script time alone.
        const loop = () => {
          const from = performance.now();
          for (let i = 0; i <= 100; i++) w.seek(i / 100);
          return +((performance.now() - from) / 101).toFixed(4);
        };
        out.msPerFrame = loop();
        out.msPerFrame_again = loop();
        out.msPerFrame_third = loop();
        out.writesPerFrame = w.writes();
        t.need(w.poseKey() === w.expectedPoseKey(11, 1), want.guide + ': after the timing the step is not in place');
        // One drawn frame per moment: script and drawing together.
        w.seek(0);
        await settle();
        const framesBefore = g.frames();
        started = performance.now();
        for (let i = 1; i <= 12; i++) {
          w.seek(i / 12);
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        }
        out.paced = { steps: 12, wallMsPerStep: +((performance.now() - started) / 12).toFixed(1), framesDrawn: g.frames() - framesBefore };
        // The real thing: the step plays by itself.
        w.show(11, 0);
        await w.settled();
        await settle();
        const playFrames = g.frames();
        started = performance.now();
        w.play();
        await w.settled();
        out.play = { planMs: row.ms, tookMs: Math.round(performance.now() - started), frames: g.frames() - playFrames };
        out.quality = g.quality().tier;
        await settle();
        out.framesAtRestBuilding = await t.idle(want.guide + ', at rest on step 11', 1200);
        w.leave();
        await w.settled();
        await settle();
        out.framesAtRest = await t.idle(want.guide + ', at rest after the timing', 1200);
        const worst = Math.max(out.msPerFrame, out.msPerFrame_again, out.msPerFrame_third);
        const best = Math.min(out.msPerFrame, out.msPerFrame_again, out.msPerFrame_third);
        t.need(best <= want.ceiling, want.guide + ' (' + want.parts + ' parts): one frame of step 11 takes ' + best + ' ms of script time at best (' + worst + ' at worst); the ceiling is ' + want.ceiling + ' ms');
        t.need(out.writesPerFrame === row.parts, want.guide + ': a frame of step 11 hands ' + out.writesPerFrame + ' parts to the store; the step has ' + row.parts);
        // The big model must cost what the small one does: the two are compared by the second measurement.
        const kept = JSON.parse(sessionStorage.getItem('walkCost') || '{}');
        kept[want.guide] = { parts: out.parts, best, worst, writes: out.writesPerFrame };
        sessionStorage.setItem('walkCost', JSON.stringify(kept));
        const others = Object.entries(kept).filter(([name]) => name !== want.guide);
        for (const [name, other] of others) {
          const [big, small] = other.parts > out.parts ? [other, kept[want.guide]] : [kept[want.guide], other];
          out.bigOverSmall = +(big.best / Math.max(small.best, 1e-4)).toFixed(2);
          t.need(big.writes === small.writes, 'a frame of step 11 writes ' + big.writes + ' parts on the big model and ' + small.writes + ' on the small one (' + name + ')');
          // Twenty times the parts must not cost anything like twenty times the time. (Timer noise on a step this short is large, hence the floor.)
          t.need(big.best <= Math.max(small.best * 3, 0.05), 'one frame of step 11 takes ' + big.best + ' ms on ' + big.parts + ' parts and ' + small.best + ' ms on ' + small.parts + ': the cost grows with the part count');
        }
        out.ceilingMs = want.ceiling;
        return out;
      },
      { guide, parts, ceiling: WALK_CEILING_MS },
    ),
    wait: 300,
    ...(shot ? { shot } : {}),
  });
  // The same for the step with the most marks over the picture (numbers on fasteners, A and B on cables):
  // one frame there also works out where each mark is, whether it is behind one of the step's own pieces,
  // and which marks stand off on leaders, and tells the page. That is done after a frame is drawn, so it is
  // asked for here by itself after every moment set (walk.marksAgain), and timed with it.
  const measureMarks = (guide, parts) => ({
    name: `script time for one frame, marks included, of the step with the most marks on ${guide} (${parts} parts)`,
    eval: js(
      async () => {
        const g = window.__guide;
        const t = await window.__setup();
        const w = g.walk;
        const want = window.__values;
        location.hash = '#/g/' + want.guide;
        const began = performance.now();
        while (g.stats().parts !== want.parts && performance.now() - began < 90000) await t.sleep(100);
        if (!t.need(g.stats().parts === want.parts, 'the guide ' + want.guide + ' did not open: ' + g.stats().parts + ' parts on the stage, not ' + want.parts)) return { opened: false };
        await g.ready;
        await w.ready;
        const settle = () => t.settle(60000, 900);
        const rows = w.steps();
        // The step with the most marks: a number for each numbered fastener, two letters for each cable.
        const row = [...rows].sort((a, b) => b.numbered + b.cables * 2 - (a.numbered + a.cables * 2))[0];
        if (!t.need(!!row && row.numbered + row.cables * 2 > 0, want.guide + ': no step has a mark over the picture, so the cost of the marks cannot be measured')) return { opened: true, marks: 0 };
        w.show(row.n, 0);
        await w.settled();
        await settle();
        const marks = w.marks().length;
        t.need(marks === row.numbered + row.cables * 2, want.guide + ': step ' + row.n + ' shows ' + marks + ' marks; it has ' + row.numbered + ' numbered fasteners and ' + row.cables + ' cables');
        // 101 moments of the step, each followed by the marks being worked out as after a drawn frame; nothing is drawn in between.
        const loop = () => {
          const from = performance.now();
          for (let i = 0; i <= 100; i++) {
            w.seek(i / 100);
            w.marksAgain();
          }
          return +((performance.now() - from) / 101).toFixed(4);
        };
        const times = [loop(), loop(), loop()];
        const best = Math.min(...times);
        const out = { guide: want.guide, parts: g.stats().parts, step: row.id, n: row.n, marks, stepParts: row.parts, msPerFrameWithMarks: times, writesPerFrame: w.writes(), ceilingMs: want.ceiling };
        t.need(w.poseKey() === w.expectedPoseKey(row.n, 1), want.guide + ': after the timing step ' + row.n + ' is not in place');
        t.need(best <= want.ceiling, want.guide + ' (' + want.parts + ' parts): one frame of step ' + row.n + ', marks included, takes ' + best + ' ms of script time at best (' + Math.max(...times) + ' at worst); the ceiling is ' + want.ceiling + ' ms');
        t.need(out.writesPerFrame === row.parts, want.guide + ': a frame of step ' + row.n + ' hands ' + out.writesPerFrame + ' parts to the store; the step has ' + row.parts);
        // The big model must cost what the small one does.
        const kept = JSON.parse(sessionStorage.getItem('walkCostMarks') || '{}');
        kept[want.guide] = { parts: out.parts, best, marks };
        sessionStorage.setItem('walkCostMarks', JSON.stringify(kept));
        for (const [name, other] of Object.entries(kept).filter(([each]) => each !== want.guide)) {
          const [big, small] = other.parts > out.parts ? [other, kept[want.guide]] : [kept[want.guide], other];
          out.bigOverSmall = +(big.best / Math.max(small.best, 1e-4)).toFixed(2);
          t.need(big.marks === small.marks, 'step ' + row.n + ' has ' + big.marks + ' marks on the big model and ' + small.marks + ' on the small one (' + name + ')');
          t.need(big.best <= Math.max(small.best * 3, 0.05), 'one frame of step ' + row.n + ', marks included, takes ' + big.best + ' ms on ' + big.parts + ' parts and ' + small.best + ' ms on ' + small.parts + ': the cost grows with the part count');
        }
        w.show(row.n, 1);
        await w.settled();
        await settle();
        out.framesAtRestBuilding = await t.idle(want.guide + ', at rest on step ' + row.n, 1000);
        w.leave();
        await w.settled();
        await settle();
        return out;
      },
      { guide, parts, ceiling: WALK_CEILING_MS },
    ),
    wait: 300,
  });
  return [
    { name: 'cold load; a fresh list of problems', eval: js(async () => (await window.__setup(), sessionStorage.removeItem('shotProblems'), sessionStorage.removeItem('shotNotChecked'), sessionStorage.removeItem('walkCost'), sessionStorage.removeItem('walkCostMarks'), 'ready')) },
    measure(BIG.guide, picks.parts * BIG.copies, 'walk-cost-x20'),
    measureMarks(BIG.guide, picks.parts * BIG.copies),
    measure(GUIDE, picks.parts, 'walk-cost-standin'),
    measureMarks(GUIDE, picks.parts),
    { name: 'verdict', eval: js(verdict) },
  ];
}

/**
 * Writes the guide of the "big" run (the stand-in copied BIG.copies times, side by side) into a
 * copy of the built site, and returns the folder of that copy, which is what the run then serves.
 * The copy goes into `outDir`, which must be outside the repository: nothing is ever written to
 * dist or to public.
 */
export function makeBigGuide(distDir, outDir) {
  const target = join(resolve(outDir), 'dist-big');
  if ((target + sep).startsWith(projectDir + sep)) throw new Error(`the scratch copy of the built site would land inside the repository (${target}): give an <outDir> outside it`);
  rmSync(target, { recursive: true, force: true });
  cpSync(distDir, target, { recursive: true });
  const from = join(target, 'guides', GUIDE);
  const to = join(target, 'guides', BIG.guide);
  mkdirSync(to, { recursive: true });
  const file = JSON.parse(readFileSync(join(from, 'parts.json'), 'utf8'));
  // Every id starts with the top-level name and "#0"; copy k gets "#k" there, in every id a part or a group carries.
  const rename = (id, k) => (typeof id === 'string' ? id.replace(/^([^/]*)#0(?=\/|$)/, `$1#${k}`) : id);
  // The copies stand side by side on the floor, twice the machine's own size apart.
  const up = 'XYZ'.indexOf(file.up[1]);
  const [across, along] = [0, 1, 2].filter((axis) => axis !== up);
  const pitch = [0, 1, 2].map((axis) => (file.bbox[1][axis] - file.bbox[0][axis]) * 2);
  const parts = [];
  const groups = [];
  const box = [
    [Infinity, Infinity, Infinity],
    [-Infinity, -Infinity, -Infinity],
  ];
  for (let k = 0; k < BIG.copies; k++) {
    const shift = [0, 0, 0];
    shift[across] = (k % BIG.columns) * pitch[across];
    shift[along] = Math.floor(k / BIG.columns) * pitch[along];
    for (const group of file.groups) groups.push({ ...group, id: rename(group.id, k), parent: rename(group.parent, k) });
    for (const part of file.parts) {
      const m = [...part.m];
      for (let axis = 0; axis < 3; axis++) m[axis * 4 + 3] += shift[axis];
      const bbox = part.bbox.map((corner) => corner.map((value, axis) => value + shift[axis]));
      for (let axis = 0; axis < 3; axis++) {
        box[0][axis] = Math.min(box[0][axis], bbox[0][axis]);
        box[1][axis] = Math.max(box[1][axis], bbox[1][axis]);
      }
      const explode = part.explode ? { ...part.explode, unit: rename(part.explode.unit, k), ...('host' in part.explode ? { host: rename(part.explode.host, k) } : {}) } : undefined;
      parts.push({ ...part, id: rename(part.id, k), parent: rename(part.parent, k), m, bbox, ...(explode ? { explode } : {}) });
    }
  }
  const totals = { ...file.totals, parts: parts.length, groups: groups.length, tris: file.totals.tris * BIG.copies, verts: file.totals.verts * BIG.copies };
  writeFileSync(join(to, 'parts.json'), JSON.stringify({ ...file, id: BIG.guide, bbox: box, totals, groups, parts }));
  cpSync(join(from, 'model.glb'), join(to, 'model.glb'));
  const report = JSON.parse(readFileSync(join(from, '_report.json'), 'utf8'));
  writeFileSync(join(to, '_report.json'), JSON.stringify({ ...report, id: BIG.guide }));
  // The step-by-step instructions go along: the first copy keeps its ids, so the same names find
  // the same parts, and every other copy counts as fitted from the start. The steps then move
  // exactly the parts they move on the stand-in, in a model twenty times the size.
  const stepsFile = join(from, 'guide.json');
  if (existsSync(stepsFile)) {
    const steps = JSON.parse(readFileSync(stepsFile, 'utf8'));
    writeFileSync(join(to, 'guide.json'), JSON.stringify({ ...steps, id: BIG.guide, builtFor: { ...steps.builtFor, parts: parts.length }, unlisted: 'fitted' }));
  }
  console.log(`[steps] wrote ${BIG.guide} (${parts.length} parts, ${groups.length} groups) into a scratch copy of the built site: ${target}`);
  return target;
}

/**
 * Writes the two guides of the "walk-faults" run into a copy of the built site, and returns the
 * folder of that copy, which is what the run then serves. Each is the stand-in under another name
 * (same model, same parts, same report), with a guide.json that must not be used: one has a
 * single fault written into it, the other is cut short so that it is no longer JSON. The copy
 * goes into `outDir`, which must be outside the repository: dist and public are never written to.
 */
export function makeFaultyGuides(distDir, outDir) {
  const target = join(resolve(outDir), 'dist-faults');
  if ((target + sep).startsWith(projectDir + sep)) throw new Error(`the scratch copy of the built site would land inside the repository (${target}): give an <outDir> outside it`);
  rmSync(target, { recursive: true, force: true });
  cpSync(distDir, target, { recursive: true });
  const from = join(target, 'guides', GUIDE);
  const stepsText = readFileSync(join(from, 'guide.json'), 'utf8');
  const copy = (id) => {
    const to = join(target, 'guides', id);
    mkdirSync(to, { recursive: true });
    const file = JSON.parse(readFileSync(join(from, 'parts.json'), 'utf8'));
    // Only the guide's own name changes: every part keeps its id, so every name of the guide.json still finds its parts.
    writeFileSync(join(to, 'parts.json'), JSON.stringify({ ...file, id }));
    cpSync(join(from, 'model.glb'), join(to, 'model.glb'));
    const report = JSON.parse(readFileSync(join(from, '_report.json'), 'utf8'));
    writeFileSync(join(to, '_report.json'), JSON.stringify({ ...report, id }));
    return to;
  };
  // One fault, and nothing else wrong: a field the viewer does not know, on one step.
  const steps = JSON.parse(stepsText);
  if (!steps.steps[FAULTY.step]) throw new Error(`the stand-in guide has no step ${FAULTY.step + 1} to write a fault into`);
  steps.steps[FAULTY.step] = { ...steps.steps[FAULTY.step], [FAULTY.field]: [] };
  writeFileSync(join(copy(FAULTY.broken), 'guide.json'), JSON.stringify({ ...steps, id: FAULTY.broken }, null, 2));
  // Cut short: the first half of the file, as a download that stopped or a save that failed leaves it.
  const whole = JSON.stringify({ ...JSON.parse(stepsText), id: FAULTY.cut }, null, 2);
  writeFileSync(join(copy(FAULTY.cut), 'guide.json'), whole.slice(0, Math.floor(whole.length / 2)));
  // A draft of "Write the steps" where a guide.json should be (the write-faults run): what a person
  // gets who saves the draft, not the finished guide, and puts that file in the model's folder.
  const draft = { kind: 'assembly-guide-draft', draftV: 1, id: 'draft-in-the-wrong-place', for: { id: DRAFT_GUIDE }, title: steps.title, rows: [], steps: [], fitted: [] };
  writeFileSync(join(copy(DRAFT_GUIDE), 'guide.json'), JSON.stringify(draft, null, 2));
  console.log(`[steps] wrote ${FAULTY.broken} (one fault in its guide.json), ${FAULTY.cut} (its guide.json cut short) and ${DRAFT_GUIDE} (a draft where its guide.json should be) into a scratch copy of the built site: ${target}`);
  return target;
}

/**
 * Writes the step lists into `outDir` and returns where each one is: { wide, mid, phone, looks, big }.
 * `distDir` is the built site the checks will run against (dist unless told otherwise).
 */
export function writeSteps(outDir, { distDir = join(projectDir, 'dist') } = {}) {
  const publicFile = join(projectDir, 'public', 'guides', GUIDE, 'parts.json');
  const servedFile = join(distDir, 'guides', GUIDE, 'parts.json');
  if (!existsSync(publicFile)) throw new Error(`${publicFile} is missing`);
  const text = readFileSync(publicFile, 'utf8');
  // The checks read the parts.json the site serves; make sure it is the one the parts were picked from.
  if (!existsSync(servedFile)) throw new Error(`${servedFile} is missing: run "npm run build" first`);
  if (readFileSync(servedFile, 'utf8') !== text) throw new Error(`the built site in ${distDir} serves an older ${GUIDE}/parts.json than public/guides: run "npm run build" again`);
  const parsed = JSON.parse(text);
  const picks = pickParts(parsed);
  // The walk runs take one still per step of the guide file, so they need to know how many it has.
  const publicSteps = join(projectDir, 'public', 'guides', GUIDE, 'guide.json');
  const servedSteps = join(distDir, 'guides', GUIDE, 'guide.json');
  let stepCount = 0;
  if (existsSync(publicSteps)) {
    const stepsText = readFileSync(publicSteps, 'utf8');
    if (!existsSync(servedSteps) || readFileSync(servedSteps, 'utf8') !== stepsText) throw new Error(`the built site in ${distDir} does not serve the ${GUIDE}/guide.json that is in public/guides: run "npm run build" again`);
    stepCount = JSON.parse(stepsText).steps.length;
  }

  // How slow the late-load step must make the download: the viewer's script and style sheet are
  // sent compressed, and should take LATE_SCRIPT_MS to arrive.
  let scriptBytes = 280000;
  try {
    const index = readFileSync(join(distDir, 'index.html'), 'utf8');
    const assets = [...index.matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+\.(?:js|css))"/g)].map((match) => match[1]);
    if (assets.length) scriptBytes = assets.reduce((sum, asset) => sum + gzipSync(readFileSync(join(distDir, asset))).length, Buffer.byteLength(index));
  } catch {
    // The usual size is close enough; the step itself says when the load landed too early.
  }
  const late = { kbit: Math.max(8, Math.round((scriptBytes * 8) / LATE_SCRIPT_MS)) };

  const SETUP = `window.__picks = ${JSON.stringify(picks)}; window.__setup = window.__setup || (${setup.toString()});`;
  // A step's check as text: the helpers, any values the check needs (as window.__values), then the check itself.
  const js = (fn, values) => `${SETUP}${values ? ` window.__values = ${JSON.stringify(values)};` : ''} (${fn.toString()})()`;
  const phone = phoneSteps(js);
  const mid = midSteps(js);
  const looks = lookSteps(js);
  // The "looks" run by itself: forget the problems of earlier runs first, as every run's first step does.
  const forget = { name: 'cold load; a fresh list of problems', eval: js(async () => (await window.__setup(), sessionStorage.removeItem('shotProblems'), 'ready')) };
  const lists = { wide: wideSteps(js, late, phone, mid, looks), mid, phone, looks: [forget, ...looks, { name: 'verdict', eval: js(verdict) }], big: bigSteps(js, { ...picks, parts: parsed.parts.length }) };
  // A guide with no guide.json has nothing to walk through: its walk runs say so and fail.
  const noSteps = [{ name: 'the stand-in has no guide.json', eval: js(async () => { throw new Error('public/guides/' + window.__picks.guide + '/guide.json is missing: there are no steps to walk through'); }) }];
  lists['walk-pose'] = stepCount > 0 ? walkPoseSteps(js, stepCount) : noSteps;
  lists['walk-cost'] = stepCount > 0 ? walkCostSteps(js, { ...picks, parts: parsed.parts.length }) : noSteps;
  // The player: the page's own controls, by real key presses and clicks (tools/shots/walk-steps.mjs).
  const player = stepCount > 0 ? walkPlayerRuns({ js, verdict, walkKit, guide: JSON.parse(readFileSync(publicSteps, 'utf8')), parts: parsed, faulty: FAULTY }) : { 'walk-ui': noSteps, 'walk-links': noSteps, 'walk-phone': noSteps, 'walk-faults': noSteps };
  Object.assign(lists, player);
  // The picture of each step: the contact sheet, the same step by several ways, and the cost with every mark on.
  if (stepCount > 0) {
    const { picked, ...pictures } = walkPictureRuns({ js, verdict, walkKit, guide: JSON.parse(readFileSync(publicSteps, 'utf8')), parts: parsed, costSteps: lists['walk-cost'] });
    Object.assign(lists, pictures);
    console.log(`[steps] walk-routes: step ${picked.route} by five ways, step ${picked.held} held by its warning, step ${picked.confirmed} after confirming; walk-pictures: steps ${picked.inLooks.join(', ')} in the other two looks`);
  } else Object.assign(lists, { 'walk-pictures': noSteps, 'walk-routes': noSteps, 'walk-big': noSteps });
  // "Write the steps": the keys-only authoring run, a still of every state, drafts, and the preview (tools/shots/write-steps.mjs).
  Object.assign(lists, writeRuns({ js, verdict, walkKit, walkUi, projectDir, outDir, big: BIG, faultGuide: DRAFT_GUIDE }));
  // M7: touch layout, keys only, the accessibility scan, the print page.
  const m7 = stepCount > 0 ? m7Runs({ js, verdict, walkKit, walkUi, guide: JSON.parse(readFileSync(publicSteps, 'utf8')) }) : { 'm7-touch': noSteps, 'm7-keys': noSteps, 'm7-scan': noSteps, 'm7-print': noSteps };
  Object.assign(lists, m7);
  mkdirSync(outDir, { recursive: true });
  const files = {};
  for (const [name, steps] of Object.entries(lists)) {
    files[name] = join(outDir, RUNS[name].file);
    writeFileSync(files[name], JSON.stringify(steps, null, 1));
  }
  console.log(`[steps] parts picked from parts.json: ${JSON.stringify(picks)}`);
  console.log(`[steps] late-load steps: downloads slowed to ${late.kbit} kbit/s (${scriptBytes} bytes of script and style), let go after ${LATE_SHORT_MS} ms and after ${LATE_NONE_MS} ms; a load that lands too early is tried once more at ${Math.max(4, Math.round(late.kbit * LATE_RETRY_SHARE))} kbit/s`);
  console.log(`[steps] wrote ${Object.entries(lists).map(([name, steps]) => `${steps.length} ${name}`).join(', ')} steps to ${outDir}`);
  return files;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const outDir = process.argv[2];
  if (!outDir || outDir.startsWith('--')) {
    console.error('usage: node tools/shots/make-steps.mjs <outDir>   (a folder outside the repository)');
    process.exit(2);
  }
  try {
    writeSteps(resolve(outDir));
  } catch (error) {
    console.error(`[steps] ${error.message}`);
    process.exit(2);
  }
}
