// Publishes the built site (dist/) to GitHub Pages: the gh-pages branch of the repo named in
// package.json "pages.repo". Only the built site is pushed, never the source.
//
//   npm run deploy            build, check, publish
//   npm run deploy -- --dry   build and check only; prints what would be published
//
// Guard: the step-by-step instructions (guide.json) of every guide are checked against its
// bundle first (npm run check:guides); one with a failure stops the publish, in plain words.
// The stand-in must have a guide.json that passes (its walkthrough is the demo); any other guide
// may be published without steps by moving its guide.json out of public/guides.
//
// Guard: nothing of "Write the steps" that is not a finished guide goes out. An instruction source
// file (a spreadsheet, a Word file, a CSV, and a text file or a PDF outside assets/) or a draft
// anywhere in the built site stops the publish. A draft is told by what is in it, whatever the file
// is called and whatever its ending, written as UTF-8 or as UTF-16, and also when it is held as text
// inside another file (its quotes then stand as \" or as &quot;). So does a .json file that cannot
// be read (the start of a draft that was cut short is one), a file of any other name that starts as
// every draft starts, and a guide.json that is a draft, holds a draft inside it, or was saved with
// something still open.
//
// Guard: only the guides listed in package.json "pages.guides" are published. Real CAD lives in
// the gitignored guides-private/ folder and must never reach a public link, so every other guide
// folder is left out, and the publish stops if anything that looks private is found.
import { execSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const dry = process.argv.includes('--dry');
const run = (cmd, cwd = root) => execSync(cmd, { cwd, stdio: 'inherit' });

function stop(message) {
  console.error(`Not published. ${message}`);
  process.exit(1);
}

/** Every file under `dir`, as paths relative to it with forward slashes. */
export function listFiles(dir, base = dir) {
  const found = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) found.push(...listFiles(full, base));
    else found.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return found;
}

/** Text that must never appear in a published file: local paths and mail addresses. */
const PRIVATE_PATTERNS = [
  { what: 'a path on this computer', re: /[A-Za-z]:[\\/]{1,2}(Users|desktop|Documents)[\\/]/ },
  { what: 'the private guides folder', re: /guides-private/ },
  { what: 'an email address', re: /[A-Za-z0-9._%+-]+@(gmail|outlook|hotmail|yahoo|icloud)\.[a-z]{2,}/i },
];
const TEXT_FILE = /\.(html|js|mjs|css|json|svg|txt|map|webmanifest)$/i;
/** Files an author brings to "Write the steps". They are confidential and are never part of a site. */
const INSTRUCTION_FILE = /\.(xlsx|xlsm|xlsb|xltx|xltm|xlt|xls|xla|xlam|slk|ods|ots|fods|docx|docm|dotx|dotm|dot|doc|odt|ott|fodt|wps|rtf|csv|tsv|pptx|ppt|odp)$/i;
/**
 * A procedure may also be a text file, a PDF, a Markdown file, a page saved from a browser or from Word (.htm, .mht) or an .xml
 * file. The built site has none of its own outside its assets folder (its one page is index.html).
 */
const TEXT_OR_PDF = /\.(txt|pdf|md|markdown|htm|mht|mhtml|xml)$/i;
const DRAFT_FILE = /\.draft\.json$/i;

/** True when a value read from JSON holds a draft anywhere inside it, under any key: an object that says it is one (`kind`) or carries a draft's version (`draftV`). */
function holdsDraft(value, depth = 0) {
  // A draft kept as text inside something else (what a page keeps in the browser's storage looks like this): the text is read too.
  if (typeof value === 'string' && depth <= 200) {
    const text = value.trim();
    if (!text.startsWith('{') && !text.startsWith('[')) return false;
    try {
      return holdsDraft(JSON.parse(text), depth + 1);
    } catch {
      return DRAFT_MARK.test(text) || startsLikeDraft(text);
    }
  }
  if (typeof value !== 'object' || value === null || depth > 200) return false;
  if (!Array.isArray(value) && (value.kind === 'assembly-guide-draft' || Object.hasOwn(value, 'draftV'))) return true;
  for (const each of Array.isArray(value) ? value : Object.values(value)) if (holdsDraft(each, depth + 1)) return true;
  return false;
}

/**
 * True when the text of a .json file is a draft of "Write the steps", whatever the file is called:
 * it says so at its top (`kind`, `draftV`), or, in a file that is cut short or holds a draft inside
 * something else under any key, it carries the draft's own mark. A draft holds the author's wording
 * and the name of the author's file.
 */
export function isDraftText(text) {
  if (text.includes('"assembly-guide-draft"') || DRAFT_MARK.test(text)) return true;
  try {
    return holdsDraft(JSON.parse(text.replace(/^\uFEFF/, '')));
  } catch {
    return /"draftV"\s*:/.test(text);
  }
}

/**
 * A quote as it may stand in a file: plain, single, with backslashes in front of it (text held inside other text), as a character
 * reference in any of its spellings (`&quot;`, `&QUOT;`, `&#34;`, `&#034;`, `&#x22;`, `&#X22;`), or as `%22` in an address.
 */
const QUOTE = String.raw`(?:\\*["']|&[qQ][uU][oO][tT];|&#0*34;|&#[xX]0*22;|%22)`;
/** White space as it stands in a file, in text held inside other text (`\n`), or in an address (`%20`, `%0A`). */
const SPACE = String.raw`(?:\s|\\+[nrt]|%20|%0[aAdD]|%09)*`;
/** A colon, and the white space round it, as they stand in a file or in an address (`%3A`). */
const COLON = `${SPACE}(?::|%3[aA])${SPACE}`;
/** An opening brace, as it stands in a file or in an address (`%7B`). */
const OPEN = String.raw`(?:\{|%7[bB])`;
/**
 * What a draft file says of itself, as it stands in the file: `"kind": "assembly-guide-draft"` or `"draftV": 1`. The quotes may be
 * written in any of those ways, and round `kind` and its value they may be missing. (The page's own code holds the two words too, but
 * never written like this: it says `kind===...` and `draftV:1` with no quotes, and `"draftV"in`.)
 */
const DRAFT_MARK = new RegExp(`${QUOTE}?kind${QUOTE}?${COLON}${QUOTE}?assembly-guide-draft|${QUOTE}draftV${QUOTE}${COLON}\\d`);

/**
 * True when a text starts as every draft file starts: its first keys, in the order the page writes them (`about`, then `aliases`
 * or `answered`). The start of a draft that was cut short holds the author's wording and no mark of what it is.
 */
export function startsLikeDraft(text) {
  const whole = text.replace(/^\uFEFF/, '');
  const head = whole.slice(0, 20000);
  const start = new RegExp(`${OPEN}${SPACE}${QUOTE}about${QUOTE}${COLON}${OPEN}`, 'g');
  for (let match = start.exec(head); match; match = start.exec(head)) {
    // Where the draft may start: at the head of the text or of a line, straight or behind a quote (a draft held as a string:
    // `"{\"about\":...`), and on the first line behind anything at all (`var d = {"about":...`).
    const before = head.slice(0, match.index);
    const lineStart = before.lastIndexOf('\n') + 1;
    if (lineStart > 0 && !new RegExp(`^\\s*${QUOTE}?\\s*$`).test(before.slice(lineStart))) continue;
    if (new RegExp(`${QUOTE}(?:aliases|answered)${QUOTE}${COLON}`).test(head.slice(match.index))) return true;
    // Cut inside its first field: the brace it opens with is never closed.
    let depth = 0;
    let closed = false;
    const braces = /[{}]|%7[bBdD]/g;
    braces.lastIndex = match.index;
    for (let brace = braces.exec(whole); brace && !closed; brace = braces.exec(whole)) {
      if (brace[0] === '{' || /%7b/i.test(brace[0])) depth += 1;
      else {
        depth -= 1;
        closed = depth === 0;
      }
    }
    if (!closed) return true;
  }
  return false;
}

/**
 * The text of a file as its byte-order mark says it is written (UTF-8, or UTF-16 either way round),
 * and, for a file with no mark, also as UTF-16 when half of its bytes are zero: every reading a text
 * editor would give. A draft saved "as Unicode" is the same draft.
 */
export function readingsOf(bytes) {
  const swapped = () => {
    const copy = Buffer.from(bytes.subarray(0, bytes.length - (bytes.length % 2)));
    copy.swap16();
    return copy.toString('utf16le');
  };
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return [bytes.subarray(2).toString('utf16le')];
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return [swapped().slice(1)];
  const utf8 = bytes.toString('utf8').replace(/^\uFEFF/, '');
  let zeros = 0;
  const sample = bytes.subarray(0, 4000);
  for (const byte of sample) if (byte === 0) zeros += 1;
  return sample.length >= 4 && zeros > sample.length * 0.3 ? [utf8, bytes.toString('utf16le'), swapped()] : [utf8];
}

/**
 * True when a file of any name holds a draft: one of its readings carries what a draft file says of
 * itself. For a file that is not called .json (a draft saved as notes.txt, notes.js, notes.bak, or
 * with no ending at all).
 */
export function holdsDraftMark(bytes) {
  // (A quick look at the bytes first: the two words, as UTF-8 or as UTF-16.)
  const words = ['assembly-guide-draft', 'draftV'];
  const there = words.some((word) => bytes.includes(word) || bytes.includes(Buffer.from(word, 'utf16le')) || bytes.includes(Buffer.from(word, 'utf16le').swap16()));
  if (there && readingsOf(bytes).some((text) => DRAFT_MARK.test(text))) return true;
  // And the start of a draft that was cut short before it says what it is: wherever in the file it stands (behind a quote, behind
  // `var d = `, under a first line of other text). (A quick look at the bytes first: the word every draft starts with.)
  const about = bytes.includes('about') || bytes.includes(Buffer.from('about', 'utf16le')) || bytes.includes(Buffer.from('about', 'utf16le').swap16());
  return about && readingsOf(bytes).some((text) => startsLikeDraft(text));
}

/**
 * Why a guide.json may not be published as step-by-step instructions, in one sentence; null when
 * it may. (The same rule as src/author/publishGuard.ts, which the TypeScript side uses; a node
 * script cannot import that file.)
 */
export function draftProblem(guide, id) {
  if (typeof guide !== 'object' || guide === null || Array.isArray(guide)) return null;
  const many = (n) => `${n} ${n === 1 ? 'thing is' : 'things are'} open`;
  const review = guide._review;
  const isObj = typeof review === 'object' && review !== null && !Array.isArray(review);
  const open = isObj && typeof review.open === 'number' && Number.isFinite(review.open) && review.open > 0 ? review.open : 0;
  const head = `The step-by-step instructions of "${id}" are still a draft`;
  if (guide.kind === 'assembly-guide-draft' || guide.kind !== undefined || guide.draftV !== undefined) return `${head}${open > 0 ? `: ${many(open)}` : ''}. Finish them in "Write the steps" and use "Save the finished guide".`;
  if (review === undefined) return null;
  if (!isObj || review.state !== 'ready' || review.open !== 0) return `${head}: ${open > 0 ? many(open) : 'they were saved before they were finished'}.`;
  return null;
}

/** Plain-language problems that block publishing; an empty list means the folder is safe to publish. */
export function publishProblems(dir, allowedGuides) {
  const problems = [];
  const guidesDir = path.join(dir, 'guides');
  const guides = existsSync(guidesDir) ? readdirSync(guidesDir) : [];
  for (const g of guides)
    if (!allowedGuides.includes(g)) problems.push(`The guide "${g}" is not on the list of guides that may be public.`);
  for (const g of allowedGuides) {
    for (const f of ['model.glb', 'parts.json', '_report.json'])
      if (!existsSync(path.join(guidesDir, g, f))) problems.push(`The guide "${g}" is missing ${f}. Convert it first.`);
    // (The mark a conversion leaves when it is stopped while swapping the bundle files in: see writeBundle in tools/convert/pack.mjs.)
    if (existsSync(path.join(guidesDir, g, '_writing.json'))) problems.push(`The guide "${g}" is not complete: a conversion was stopped while it was writing the files. Convert it again.`);
    const reportPath = path.join(guidesDir, g, '_report.json');
    if (existsSync(reportPath) && JSON.parse(readFileSync(reportPath, 'utf8')).result === 'fail')
      problems.push(`The guide "${g}" failed its model check, so it cannot be published.`);
    // Step-by-step instructions are optional, but a file that cannot be read must not go out.
    const stepsPath = path.join(guidesDir, g, 'guide.json');
    if (existsSync(stepsPath)) {
      try {
        const value = JSON.parse(readingsOf(readFileSync(stepsPath))[0] ?? '');
        const problem = draftProblem(value, g);
        if (problem) problems.push(problem);
        // A finished guide that carries a draft inside it, under any key, would publish the author's wording with it.
        else if (holdsDraft(value) || DRAFT_MARK.test(readingsOf(readFileSync(stepsPath))[0] ?? '')) problems.push(`The step-by-step instructions of "${g}" hold a draft inside them. Save the finished guide again from "Write the steps", and publish that file.`);
      } catch {
        problems.push(`The step-by-step instructions of the guide "${g}" (guide.json) are damaged: the file cannot be read.`);
      }
    }
  }
  if (!existsSync(path.join(dir, 'index.html'))) problems.push('The built site has no index.html.');
  // The guide.json of a listed guide has been judged above, with a sentence of its own.
  const judged = new Set(allowedGuides.map((g) => `guides/${g}/guide.json`));
  for (const f of listFiles(dir)) {
    if (/\.(step|stp|iges|igs|sldprt|sldasm|x_t)$/i.test(f)) problems.push(`${f} is a CAD source file.`);
    if (INSTRUCTION_FILE.test(f)) problems.push(`${f} is an instruction source file.`);
    else if (TEXT_OR_PDF.test(f) && !f.startsWith('assets/')) problems.push(`${f} is a text file or a PDF outside the assets folder. It may be an instruction source file.`);
    const named = DRAFT_FILE.test(f);
    if (named) problems.push(`${f} is a draft.`);
    const bytes = readFileSync(path.join(dir, f));
    // A draft under any other name is still a draft: it is told by what is in it, in every file, whatever its ending
    // and however its text is written (UTF-8 or UTF-16).
    if (!named && !judged.has(f)) {
      if (/\.json$/i.test(f)) {
        const readings = readingsOf(bytes);
        if (readings.some(isDraftText)) problems.push(`${f} is a draft.`);
        else {
          // A .json file that cannot be read is not let through: the start of a draft that was cut short looks like this, and holds the author's wording.
          try {
            JSON.parse(readings[0] ?? '');
          } catch {
            problems.push(`${f} cannot be read as a .json file. It may be damaged, or a draft that was cut short.`);
          }
        }
      } else if (holdsDraftMark(bytes)) problems.push(`${f} is a draft.`);
    }
    if (!TEXT_FILE.test(f)) continue;
    const text = bytes.toString('utf8');
    for (const p of PRIVATE_PATTERNS) if (p.re.test(text)) problems.push(`${f} contains ${p.what}.`);
  }
  return problems;
}

async function main() {
  const repo = pkg.pages?.repo;
  const allowed = pkg.pages?.guides;
  if (!repo || !Array.isArray(allowed) || !allowed.length)
    stop('package.json needs "pages": { "repo": "<git url>", "guides": ["<guide id>"] }.');

  // Before anything is built: every guide.json must pass its check against the bundle beside it.
  // The check prints each problem in the sentence the page itself would show.
  try {
    run('npm run check:guides');
  } catch {
    // (What it says must be a way out that works: the check also insists that the stand-in has its
    // guide.json, because its walkthrough is the public demo, so "take the file out" is only true
    // for the other guides. See src/guide/published.test.ts.)
    stop(
      'The step-by-step instructions of a guide have a problem (each one is listed above, in plain words). Put it right, then publish again. ' +
        'A guide other than the stand-in may also go out with no steps: move its guide.json out of its folder under public/guides. ' +
        'The stand-in (standin-4u) may not: its step-by-step walkthrough is the public demo, so its guide.json has to be there and has to pass.',
    );
  }

  run('npm run build');
  const dist = path.join(root, 'dist');
  const dir = mkdtempSync(path.join(tmpdir(), 'assembly-guide-pages-'));
  try {
    cpSync(dist, dir, { recursive: true });
    // Leave out every guide that is not on the public list (test fixtures, anything private).
    const guidesDir = path.join(dir, 'guides');
    if (existsSync(guidesDir))
      for (const g of readdirSync(guidesDir))
        if (!allowed.includes(g)) rmSync(path.join(guidesDir, g), { recursive: true, force: true });
    // GitHub Pages skips files that start with "_" (such as _report.json) unless this file exists.
    writeFileSync(path.join(dir, '.nojekyll'), '');

    const problems = publishProblems(dir, allowed);
    if (problems.length) stop(problems.join('\n  '));

    const files = listFiles(dir);
    const bytes = files.reduce((n, f) => n + statSync(path.join(dir, f)).size, 0);
    console.log(`Ready: ${files.length} files, ${(bytes / 1024).toFixed(0)} KB, guides: ${allowed.join(', ')}.`);
    if (dry) {
      for (const f of files) console.log(`  ${f}`);
      console.log('Dry run: nothing was published.');
      return;
    }
    run('git init -q -b gh-pages', dir);
    run('git add -A', dir);
    run(
      'git commit -q -m "Publish the stand-in assembly guide demo" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"',
      dir,
    );
    run(`git push -q -f ${repo} gh-pages`, dir);
    console.log('Published. GitHub Pages updates in about a minute.');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
