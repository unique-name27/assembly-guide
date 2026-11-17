// The publish guard of tools/deploy-pages.mjs, on made-up sites in the system's temporary folder:
// nothing an author brings to "Write the steps", and nothing unfinished, may be published.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { draftProblem, holdsDraftMark, isDraftText, publishProblems, readingsOf, startsLikeDraft } from './deploy-pages.mjs';

const made = [];
/** A site with one guide, "demo", that may be published; `extra` adds files (path -> text). */
function site(extra = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'assembly-guide-site-'));
  made.push(dir);
  const files = {
    'index.html': '<!doctype html><title>Assembly guide</title>',
    'guides/demo/model.glb': 'glb',
    'guides/demo/parts.json': '{"id":"demo"}',
    'guides/demo/_report.json': '{"result":"pass"}',
    ...extra,
  };
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(dir, name, '..'), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  return dir;
}
afterAll(() => {
  for (const dir of made) if (dir.startsWith(tmpdir())) rmSync(dir, { recursive: true, force: true });
});

describe('publishProblems', () => {
  it('a site with a model and no steps, and one with a hand-written guide, may be published', () => {
    expect(publishProblems(site(), ['demo'])).toEqual([]);
    expect(publishProblems(site({ 'guides/demo/guide.json': '{"v":1,"id":"demo","steps":[]}' }), ['demo'])).toEqual([]);
  });

  it('a finished guide from "Write the steps" may be published', () => {
    const guide = { v: 1, id: 'demo', steps: [], _review: { state: 'ready', open: 0 } };
    expect(publishProblems(site({ 'guides/demo/guide.json': JSON.stringify(guide) }), ['demo'])).toEqual([]);
  });

  it.each([
    ['steps.xlsx'],
    ['guides/demo/steps-messy.xlsm'],
    ['old.xls'],
    ['guides/demo/procedure.docx'],
    ['procedure.DOC'],
    ['assets/parts-list.csv'],
    ['bom.tsv'],
  ])('an instruction source file stops the publish: %s', (name) => {
    expect(publishProblems(site({ [name]: 'x' }), ['demo'])).toEqual([`${name} is an instruction source file.`]);
  });

  it.each([
    ['book.xlsb'],
    ['template.xltx'],
    ['template.XLTM'],
    ['guides/demo/procedure.docm'],
    ['procedure.dotx'],
    ['assets/parts.ods'],
    ['procedure.odt'],
    ['guides/demo/procedure.rtf'],
  ])('the further kinds of instruction file stop the publish too: %s', (name) => {
    expect(publishProblems(site({ [name]: 'x' }), ['demo'])).toEqual([`${name} is an instruction source file.`]);
  });

  it.each([['procedure-messy.txt'], ['guides/demo/procedure.pdf'], ['guides/demo/notes.TXT']])('a text file or a PDF outside the assets folder stops the publish: %s', (name) => {
    expect(publishProblems(site({ [name]: '1. Fit the lid.' }), ['demo'])).toEqual([`${name} is a text file or a PDF outside the assets folder. It may be an instruction source file.`]);
  });

  it('a text file inside the assets folder (a licence of a library the build put there) does not', () => {
    expect(publishProblems(site({ 'assets/vendor.LICENSE.txt': 'MIT' }), ['demo'])).toEqual([]);
  });

  it('a draft file anywhere stops the publish', () => {
    expect(publishProblems(site({ 'guides/demo/demo.draft.json': '{}' }), ['demo'])).toEqual(['guides/demo/demo.draft.json is a draft.']);
  });

  const draftText = JSON.stringify({ kind: 'assembly-guide-draft', draftV: 1, id: 'd1', name: 'ACME-falcon-steps.xlsx', title: 'Falcon', rows: [], steps: [] });
  it.each([['guides/demo/guide-old.json'], ['guides/demo/notes.json'], ['notes.json'], ['assets/data.json']])('a draft under any other name is told by what is in it, and stops the publish: %s', (name) => {
    expect(publishProblems(site({ [name]: draftText }), ['demo'])).toEqual([`${name} is a draft.`]);
  });

  it('so does a draft that says only its version, one that is cut short, and one held inside another file', () => {
    expect(publishProblems(site({ 'guides/demo/a.json': JSON.stringify({ draftV: 1, rows: [] }) }), ['demo'])).toEqual(['guides/demo/a.json is a draft.']);
    expect(publishProblems(site({ 'guides/demo/b.json': draftText.slice(0, 60) }), ['demo'])).toEqual(['guides/demo/b.json is a draft.']);
    expect(publishProblems(site({ 'guides/demo/c.json': '{"draftV": 1, "rows": [' }), ['demo'])).toEqual(['guides/demo/c.json is a draft.']);
    expect(publishProblems(site({ 'guides/demo/d.json': JSON.stringify({ kept: [JSON.parse(draftText)] }) }), ['demo'])).toEqual(['guides/demo/d.json is a draft.']);
    expect(isDraftText(draftText)).toBe(true);
    expect(isDraftText('{"v":1,"id":"demo","steps":[]}')).toBe(false);
    expect(isDraftText('not json at all')).toBe(false);
  });

  it('a draft named as a draft is said once, and other .json files of the site are let through', () => {
    expect(publishProblems(site({ 'guides/demo/demo.draft.json': draftText }), ['demo'])).toEqual(['guides/demo/demo.draft.json is a draft.']);
    expect(publishProblems(site({ 'guides/demo/extra.json': '{"notes":["a finished thing"]}', 'manifest.json': '{"name":"Assembly guide"}' }), ['demo'])).toEqual([]);
  });

  it('a draft where the guide.json should be stops the publish, and says how much is open when the file says', () => {
    const draft = { kind: 'assembly-guide-draft', draftV: 1, id: 'd1' };
    expect(publishProblems(site({ 'guides/demo/guide.json': JSON.stringify(draft) }), ['demo'])).toEqual(['The step-by-step instructions of "demo" are still a draft. Finish them in "Write the steps" and use "Save the finished guide".']);
  });

  it('a guide saved with something open, or not marked ready, stops the publish', () => {
    const open = { v: 1, id: 'demo', steps: [], _review: { state: 'ready', open: 3 } };
    expect(publishProblems(site({ 'guides/demo/guide.json': JSON.stringify(open) }), ['demo'])).toEqual(['The step-by-step instructions of "demo" are still a draft: 3 things are open.']);
    const one = { ...open, _review: { state: 'ready', open: 1 } };
    expect(draftProblem(one, 'demo')).toBe('The step-by-step instructions of "demo" are still a draft: 1 thing is open.');
    const notReady = { ...open, _review: { state: 'draft', open: 0 } };
    expect(draftProblem(notReady, 'demo')).toBe('The step-by-step instructions of "demo" are still a draft: they were saved before they were finished.');
    expect(draftProblem({ ...open, _review: 'ready' }, 'demo')).toBe('The step-by-step instructions of "demo" are still a draft: they were saved before they were finished.');
  });

  it('a hand-written guide has no review note and is not a draft', () => {
    expect(draftProblem({ v: 1, id: 'demo', steps: [] }, 'demo')).toBeNull();
  });
});

// ---- the second round: a draft that does not look like one at first sight ----

/** A draft as the page saves it: keys in alphabetical order, so `draftV` and `kind` stand far from the top, after the author's wording. */
const savedDraft = `${JSON.stringify(
  {
    about: { intro: 'Work on a clear bench. ACME internal, do not pass on.' },
    aliases: [],
    answered: {},
    callouts: { 'static-can-damage': { level: 'warning', text: 'Static can damage the boards. Supplier: Fans R Us, 12.50 each.', at: [] } },
    draftV: 1,
    fitted: [],
    id: 'd1',
    kind: 'assembly-guide-draft',
    name: 'ACME-falcon-steps.xlsx',
    rows: [],
    steps: [],
    title: 'Falcon',
  },
  null,
  1,
)}\n`;
const utf16 = (text, bigEndian = false, mark = true) => {
  const body = Buffer.from(text, 'utf16le');
  if (bigEndian) body.swap16();
  return mark ? Buffer.concat([Buffer.from(bigEndian ? [0xfe, 0xff] : [0xff, 0xfe]), body]) : body;
};

describe('publishProblems: a draft under any ending, in any writing, and a .json file that cannot be read', () => {
  it('the start of a real draft, cut short before it says what it is, is not let through', () => {
    const cut = savedDraft.slice(0, savedDraft.indexOf('"draftV"') - 4);
    expect(cut).toContain('ACME internal');
    expect(cut).not.toContain('draftV');
    expect(cut).not.toContain('assembly-guide-draft');
    expect(isDraftText(cut)).toBe(false);
    expect(publishProblems(site({ 'notes.json': cut }), ['demo'])).toEqual(['notes.json cannot be read as a .json file. It may be damaged, or a draft that was cut short.']);
    expect(publishProblems(site({ 'guides/demo/old.json': '{"steps": [' }), ['demo'])).toEqual(['guides/demo/old.json cannot be read as a .json file. It may be damaged, or a draft that was cut short.']);
    expect(publishProblems(site({ 'assets/data.json': '' }), ['demo'])).toEqual(['assets/data.json cannot be read as a .json file. It may be damaged, or a draft that was cut short.']);
  });

  it('a .json file that can be read and is no draft is let through, with a byte-order mark too', () => {
    expect(publishProblems(site({ 'manifest.json': '\uFEFF{"name":"Assembly guide"}', 'assets/list.json': '[1,2,3]', 'assets/null.json': 'null' }), ['demo'])).toEqual([]);
  });

  it.each([['assets/notes.txt'], ['assets/notes.js'], ['assets/notes.map'], ['notes'], ['guides/demo/notes.json.bak'], ['notes.jsonl'], ['assets/notes.html'], ['guides/demo/notes.dat']])('a draft saved under another ending is still a draft: %s', (name) => {
    expect(publishProblems(site({ [name]: savedDraft }), ['demo'])).toContain(`${name} is a draft.`);
  });

  it.each([
    ['UTF-16, little end first, with its mark', utf16(savedDraft)],
    ['UTF-16, big end first, with its mark', utf16(savedDraft, true)],
    ['UTF-16 with no mark', utf16(savedDraft, false, false)],
    ['UTF-8 with a mark', Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(savedDraft, 'utf8')])],
  ])('a draft saved as %s is still a draft, as .json and under another ending', (_how, bytes) => {
    expect(publishProblems(site({ 'guides/demo/notes.json': bytes }), ['demo'])).toEqual(['guides/demo/notes.json is a draft.']);
    expect(publishProblems(site({ 'assets/notes.bin': bytes }), ['demo'])).toEqual(['assets/notes.bin is a draft.']);
    expect(holdsDraftMark(bytes)).toBe(true);
  });

  it('the page\'s own code holds the two words, and is not a draft', () => {
    const code = 'var fi=`assembly-guide-draft`;if(e.kind===`assembly-guide-draft`||e.draftV!==void 0)return ii({kind:fi,draftV:1,id:n.id});const t="draftV"in e;';
    expect(holdsDraftMark(Buffer.from(code))).toBe(false);
    expect(publishProblems(site({ 'assets/WriteApp-abc.js': code, 'assets/index-abc.js': 'if(e.kind==="assembly-guide-draft")return 1' }), ['demo'])).toEqual([]);
    expect(holdsDraftMark(Buffer.from('glTF\u0002\u0000\u0000\u0000 binary'))).toBe(false);
  });

  it('a draft held inside the guide.json of a listed guide, under any key, stops the publish', () => {
    const guide = { v: 1, id: 'demo', steps: [], _review: { state: 'ready', open: 0 } };
    const inside = { ...guide, _notes: { kept: [JSON.parse(savedDraft)] } };
    expect(publishProblems(site({ 'guides/demo/guide.json': JSON.stringify(inside) }), ['demo'])).toEqual(['The step-by-step instructions of "demo" hold a draft inside them. Save the finished guide again from "Write the steps", and publish that file.']);
    // Also one that carries only a draft's version, deep down.
    const deep = { ...guide, meta: { tools: {}, extra: [{ a: { draftV: 1, rows: [] } }] } };
    expect(publishProblems(site({ 'guides/demo/guide.json': JSON.stringify(deep) }), ['demo'])).toEqual(['The step-by-step instructions of "demo" hold a draft inside them. Save the finished guide again from "Write the steps", and publish that file.']);
    expect(publishProblems(site({ 'guides/demo/guide.json': JSON.stringify(guide) }), ['demo'])).toEqual([]);
  });

  it('a draft inside another .json file, without the word that names it, is found by its version', () => {
    expect(publishProblems(site({ 'assets/data.json': JSON.stringify({ list: [{ deep: { draftV: 1, rows: [] } }] }) }), ['demo'])).toEqual(['assets/data.json is a draft.']);
  });

  it.each([['kit-list.xlt'], ['guides/demo/procedure.dot'], ['parts.fods'], ['assets/procedure.FODT']])('four more kinds of instruction file stop the publish: %s', (name) => {
    expect(publishProblems(site({ [name]: 'x' }), ['demo'])).toEqual([`${name} is an instruction source file.`]);
  });

  it('readingsOf gives the text as its mark says it is written', () => {
    expect(readingsOf(utf16('{"a":1}'))).toEqual(['{"a":1}']);
    expect(readingsOf(utf16('{"a":1}', true))).toEqual(['{"a":1}']);
    expect(readingsOf(Buffer.from('\uFEFF{"a":1}', 'utf8'))).toEqual(['{"a":1}']);
    expect(readingsOf(Buffer.from('{"a":1}', 'utf8'))).toEqual(['{"a":1}']);
  });
});

// ---- the third round: a draft held as text inside another file, and the start of a draft under any name ----

describe('publishProblems: a draft kept as text inside something else, and the start of a draft that was cut short', () => {
  const guide = { v: 1, id: 'demo', steps: [], _review: { state: 'ready', open: 0 } };
  /** The draft as a page keeps it in the browser's storage: its whole text as one string, so that every quote in it is written with a backslash. */
  const stored = JSON.stringify({ 'draft:1': savedDraft });
  /** The start of the draft, cut before it says what it is. */
  const cut = savedDraft.slice(0, savedDraft.indexOf('"draftV"') - 3);

  it('the texts made for this test are what they are meant to be', () => {
    expect(stored).not.toContain('"assembly-guide-draft"');
    expect(stored).toContain('assembly-guide-draft');
    expect(cut).not.toContain('draftV');
    expect(cut).not.toContain('assembly-guide-draft');
    expect(cut).toContain('ACME internal');
  });

  it('a draft held as a string inside a .json file stops the publish', () => {
    expect(publishProblems(site({ 'storage.json': stored }), ['demo'])).toEqual(['storage.json is a draft.']);
    expect(publishProblems(site({ 'assets/data.json': JSON.stringify({ list: [{ kept: savedDraft }] }) }), ['demo'])).toEqual(['assets/data.json is a draft.']);
    // Held twice over: the text of a text.
    expect(publishProblems(site({ 'assets/deep.json': JSON.stringify({ a: JSON.stringify({ b: savedDraft }) }) }), ['demo'])).toEqual(['assets/deep.json is a draft.']);
    expect(isDraftText(stored)).toBe(true);
  });

  it('so does one held as a string inside the guide.json of a listed guide', () => {
    expect(publishProblems(site({ 'guides/demo/guide.json': JSON.stringify({ ...guide, _backup: savedDraft }) }), ['demo'])).toEqual([
      'The step-by-step instructions of "demo" hold a draft inside them. Save the finished guide again from "Write the steps", and publish that file.',
    ]);
    expect(publishProblems(site({ 'guides/demo/guide.json': JSON.stringify({ ...guide, _notes: 'kept for later' }) }), ['demo'])).toEqual([]);
  });

  it('and one held as text in a file of any other ending, with its quotes written as \\" or as &quot;', () => {
    expect(publishProblems(site({ 'assets/storage.txt': stored }), ['demo'])).toEqual(['assets/storage.txt is a draft.']);
    expect(publishProblems(site({ 'assets/storage.js': `localStorage.setItem("draft:1", ${JSON.stringify(savedDraft)});` }), ['demo'])).toEqual(['assets/storage.js is a draft.']);
    const html = `<!doctype html><pre>${savedDraft.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}</pre>`;
    expect(html).not.toContain('"');
    expect(publishProblems(site({ 'assets/page.html': html }), ['demo'])).toEqual(['assets/page.html is a draft.']);
    expect(holdsDraftMark(Buffer.from(html.replace(/&quot;/g, '&#34;')))).toBe(true);
    // Written the way YAML writes it, with no quotes round the word and its value.
    expect(holdsDraftMark(Buffer.from('title: Falcon\nkind: assembly-guide-draft\ndraftV: 1\n'))).toBe(true);
  });

  it.each([['assets/notes.txt'], ['assets/notes.js'], ['assets/notes'], ['guides/demo/notes.bak'], ['notes.map']])('the start of a draft, cut short, under a name that does not end .json: %s', (name) => {
    expect(publishProblems(site({ [name]: cut }), ['demo'])).toEqual([`${name} is a draft.`]);
  });

  it('the start of a draft is told by its first keys, in every writing; other files that start with a brace are not drafts', () => {
    expect(startsLikeDraft(cut)).toBe(true);
    expect(startsLikeDraft(`\uFEFF${cut}`)).toBe(true);
    expect(startsLikeDraft('{\n "about": {\n  "intro": "Work on a clear be')).toBe(true);
    expect(holdsDraftMark(Buffer.from(cut, 'utf16le'))).toBe(true);
    expect(holdsDraftMark(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(cut, 'utf16le')]))).toBe(true);
    expect(startsLikeDraft('{"id":"demo","parts":[]}')).toBe(false);
    expect(startsLikeDraft('{"about":{"x":1}}')).toBe(false);
    expect(startsLikeDraft('{ about: 1 }')).toBe(false);
    expect(startsLikeDraft('var e={about:{},aliases:[]};')).toBe(false);
    expect(publishProblems(site({ 'assets/about.js': 'const page={about:{intro:"x"},answered:{}};export default page;', 'assets/licence.txt': '{"about": "a text file that happens to start with a brace"}' }), ['demo'])).toEqual([]);
  });

  it('the page\'s own code is still not a draft, and six more kinds of instruction file stop the publish', () => {
    const code = 'var fi=`assembly-guide-draft`;if(e.kind===`assembly-guide-draft`||e.draftV!==void 0)return ii({kind:fi,draftV:1,id:n.id});const t="draftV"in e;const u={kind:"guide",draftV:t};';
    expect(holdsDraftMark(Buffer.from(code))).toBe(false);
    expect(publishProblems(site({ 'assets/WriteApp-abc.js': code }), ['demo'])).toEqual([]);
    for (const name of ['kit.xla', 'kit.xlam', 'kit.slk', 'kit.ott', 'kit.ots', 'assets/kit.wps']) expect(publishProblems(site({ [name]: 'x' }), ['demo'])).toEqual([`${name} is an instruction source file.`]);
  });
});

// ---- the fourth round: the start of a draft behind something else, quotes in every spelling, and more kinds of procedure file ----

describe('publishProblems: what was left of the third round', () => {
  /** The start of the draft, cut before it says what it is. */
  const cut = savedDraft.slice(0, savedDraft.indexOf('"draftV"') - 3);
  /** The same, cut inside its very first field: no key but "about" is left. */
  const early = savedDraft.slice(0, savedDraft.indexOf('ACME internal') + 13);

  it('the texts made for this test are what they are meant to be', () => {
    expect(cut).not.toContain('draftV');
    expect(cut).not.toContain('assembly-guide-draft');
    expect(early).toContain('ACME internal');
    expect(early).not.toContain('aliases');
  });

  it.each([
    ['held as a string, every quote written with a backslash', (text) => JSON.stringify(text)],
    ['the same without the closing quote', (text) => JSON.stringify(text).slice(0, -1)],
    ['behind "var d = "', (text) => `var d = ${text}`],
    ['behind "export default "', (text) => `export default ${text}`],
    ['under a first line of other text', (text) => `Notes kept for later\n${text}`],
    ['under a first line of other text, as a string', (text) => `saved:\n${JSON.stringify(text)}`],
  ])('the start of a draft, cut short, %s, stops the publish', (_, wrap) => {
    for (const start of [cut, early]) {
      const text = wrap(start);
      expect(startsLikeDraft(text), text.slice(0, 60)).toBe(true);
      expect(publishProblems(site({ 'assets/notes.txt': text }), ['demo'])).toEqual(['assets/notes.txt is a draft.']);
      expect(publishProblems(site({ 'assets/notes.js': text }), ['demo'])).toEqual(['assets/notes.js is a draft.']);
    }
  });

  it.each([
    ['&#X22;', (text) => text.replace(/"/g, '&#X22;')],
    ['&#034;', (text) => text.replace(/"/g, '&#034;')],
    ['&QUOT;', (text) => text.replace(/"/g, '&QUOT;')],
    ['&Quot;', (text) => text.replace(/"/g, '&Quot;')],
    ['&#x0022;', (text) => text.replace(/"/g, '&#x0022;')],
    ['%22 (as in an address)', (text) => encodeURIComponent(text)],
    ['%22 with the colons left as they are', (text) => text.replace(/"/g, '%22')],
  ])('a whole draft with its quotes written as %s stops the publish', (_, write) => {
    const text = write(savedDraft);
    expect(text).not.toContain('"');
    expect(holdsDraftMark(Buffer.from(text))).toBe(true);
    expect(publishProblems(site({ 'assets/page.html': `<pre>${text}</pre>` }), ['demo'])).toEqual(['assets/page.html is a draft.']);
    // And the start of it, cut short, in the same writing.
    expect(startsLikeDraft(write(cut))).toBe(true);
  });

  it('files that only look a little like it are not drafts', () => {
    expect(startsLikeDraft('{"about":{"version":1}}')).toBe(false);
    expect(startsLikeDraft('var d = {"about":{"version":1}};')).toBe(false);
    expect(startsLikeDraft('var d = {about:{intro:"x"},aliases:[]};')).toBe(false);
    expect(startsLikeDraft('A page about the product.\nRead {"about" for more.')).toBe(false);
    expect(startsLikeDraft('first line\n  x = {"about":{"intro":"cut')).toBe(false);
    expect(
      publishProblems(
        site({
          'assets/about.js': 'const page={about:{intro:"x"},answered:{}};export default page;',
          'assets/app.js': 'const t=JSON.parse(\'{"about":{"version":1}}\');export{t};',
          'assets/licence.txt': 'This text is about {a thing} and "about": nothing else.',
          'assets/page.html': '<p>&quot;kind&quot; of thing, and a &#34;draft&#34; of a letter: 1</p>',
        }),
        ['demo'],
      ),
    ).toEqual([]);
  });

  it.each([['procedure.md'], ['procedure.MD'], ['guides/demo/procedure.htm'], ['procedure.mht'], ['guides/demo/steps.xml'], ['notes.markdown']])('a procedure as Markdown, a saved page or .xml outside the assets folder stops the publish: %s', (name) => {
    expect(publishProblems(site({ [name]: '1. Fit the lid.' }), ['demo'])).toEqual([`${name} is a text file or a PDF outside the assets folder. It may be an instruction source file.`]);
  });

  it.each([['procedure.pptx'], ['assets/procedure.ppt'], ['procedure.odp']])('and a procedure as slides stops it wherever it is: %s', (name) => {
    expect(publishProblems(site({ [name]: 'x' }), ['demo'])).toEqual([`${name} is an instruction source file.`]);
  });

  it('the one page of the site and what the build puts in its assets folder still go out', () => {
    expect(publishProblems(site({ 'assets/icons.xml': '<svg/>', 'assets/readme.md': 'A library says thanks.' }), ['demo'])).toEqual([]);
  });
});
