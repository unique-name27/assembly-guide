// Renders the print page's content from the stand-in guide (and the small made-up kit) and checks that
// everything the player says about each step is on the paper too.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { h, type VNode } from 'preact';
import { describe, expect, it } from 'vitest';
import type { StepPictureResult } from '../../engine/pictures';
import { compileGuide } from '../../guide/compile';
import { torqueRows } from '../../guide/summary';
import { standin } from '../../guide/testfiles';
import { kitGuide, kitParts } from '../../guide/testkit';
import { kitRows, trayRows } from '../../guide/tray';
import { torqueWords } from '../../guide/words';
import { kitStepWords, LEVEL_WORD, PRIVATE_NOTE } from '../wording';
import { PrintDocument, shapedRows, stepGroups, stepPictureAlt, type PrintProps } from './PrintDocument';

interface Element {
  type: string;
  props: Record<string, unknown>;
}

/**
 * Draws a tree of components the way the page would, without a page: every component here is a
 * plain function of its props (no hooks), so it is called. Gives the text, with a space between
 * elements, and every element with its props.
 */
function draw(node: unknown, elements: Element[] = []): { text: string; elements: Element[] } {
  const walk = (value: unknown): string => {
    if (value === null || value === undefined || typeof value === 'boolean') return '';
    if (typeof value === 'string' || typeof value === 'number') return String(value);
    if (Array.isArray(value)) return value.map(walk).join('');
    const vnode = value as VNode<Record<string, unknown>>;
    if (typeof vnode.type === 'function') return walk((vnode.type as (props: unknown) => unknown)(vnode.props));
    elements.push({ type: vnode.type as string, props: vnode.props });
    return ` ${walk(vnode.props.children)} `;
  };
  const text = walk(node).replace(/\s+/g, ' ');
  return { text, elements };
}

const base = (): Omit<PrintProps, 'plan' | 'file'> => ({
  where: { kind: 'link', address: 'https://example.test/guide/#/g/standin-4u', code: { d: 'M4 4h1v1h-1z', size: 9 }, local: false },
  pictures: false,
  stepShots: [],
  partShots: {},
  newPages: false,
});

describe('the print page, from the stand-in guide', () => {
  const { guide, parts } = standin();
  const plan = compileGuide(guide, parts);
  const { text, elements } = draw(h(PrintDocument, { plan, file: parts, ...base() }));

  it('has the title, the facts and the intro', () => {
    expect(text).toContain(guide.title);
    expect(text).toContain(`Steps ${guide.steps.length}`);
    if (guide.meta.intro) expect(text).toContain(guide.meta.intro);
  });

  it('has every step, as "Step N of M" and its title', () => {
    guide.steps.forEach((step, index) => {
      expect(text).toContain(`Step ${index + 1} of ${guide.steps.length}`);
      expect(text).toContain(step.title);
      if (step.text) expect(text).toContain(step.text);
      if (step.way) expect(text).toContain(step.way);
    });
  });

  it('has every callout text, each starting with its word', () => {
    for (const step of guide.steps) {
      for (const key of step.before ?? []) {
        const callout = guide.callouts[key]!;
        expect(text).toContain(`${LEVEL_WORD[callout.level]}: ${callout.text}`);
      }
    }
  });

  it('has every torque, in the step and again in the table at the end', () => {
    const rows = torqueRows(plan);
    expect(rows.length).toBeGreaterThan(0);
    for (const step of guide.steps) {
      for (const torque of step.torque ?? []) {
        const words = torqueWords(torque);
        expect(text).toContain(`${words.main} (${words.other})`);
        if (torque.note) expect(text).toContain(torque.note);
      }
    }
    const end = text.slice(text.lastIndexOf('Torque values'));
    for (const row of rows) expect(end).toContain(`${row.n}. ${row.title} ${row.what} ${row.main} (${row.other})`);
  });

  it('has every tick-box text, each with an empty square', () => {
    let boxes = 0;
    for (const step of guide.steps) {
      for (const check of step.checks ?? []) expect(text).toContain(check);
      boxes += step.checks?.length ?? 0;
    }
    const squares = elements.filter((element) => element.props.class === 'print-box').length;
    expect(squares).toBe(boxes + kitRows(plan).length);
  });

  it('has every tool name, in the list and in its steps', () => {
    for (const tool of Object.values(guide.meta.tools)) {
      expect(text).toContain(tool.name);
      if (tool.note) expect(text).toContain(tool.note);
    }
  });

  it('has both connector labels of every cable', () => {
    let cables = 0;
    guide.steps.forEach((_step, index) => {
      for (const row of trayRows(plan, index)) {
        if (!row.cable) continue;
        cables += 1;
        expect(text).toContain(`${row.cable.fromName}, ${row.cable.fromLabel}`);
        expect(text).toContain(`${row.cable.toName}, ${row.cable.toLabel}`);
      }
    });
    expect(cables).toBeGreaterThan(0);
  });

  it('has every kit row: how many, the name, the part number, where it is found and which step fits it', () => {
    const kit = text.slice(text.indexOf('Kit: what is in the box'), text.indexOf('Step 1 of'));
    for (const row of kitRows(plan)) {
      const cells = [row.unit ? `${row.qty} ${row.unit}` : String(row.qty), row.name, row.pn ?? '', row.found ?? '', kitStepWords(plan, row)].filter((cell) => cell !== '').join(' ');
      expect(kit).toContain(cells);
    }
  });

  it('has one h1, an h2 per part and per section of the guide, an h3 per step, and no id twice', () => {
    const count = (type: string) => elements.filter((element) => element.type === type).length;
    expect(count('h1')).toBe(1);
    expect(count('h3')).toBe(guide.steps.length);
    const sections = stepGroups(guide.steps).length;
    // Where to find it, tools, kit, the sections, the torque values.
    expect(count('h2')).toBe(3 + sections + 1);
    const ids = elements.map((element) => element.props.id).filter((id): id is string => typeof id === 'string');
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('shows the web address and its code for a published guide, and only the private line for a private one', () => {
    expect(text).toContain('https://example.test/guide/#/g/standin-4u');
    expect(elements.some((element) => element.type === 'svg' && element.props.class === 'print-code')).toBe(true);
    const own = draw(h(PrintDocument, { plan, file: parts, ...base(), where: { kind: 'private' } }));
    expect(own.text).toContain(PRIVATE_NOTE);
    expect(own.text).not.toContain('example.test');
    expect(own.text).not.toContain('Where to find this guide');
    expect(own.elements.some((element) => element.props.class === 'print-code')).toBe(false);
  });

  it('says why there is no code when the page is open from this computer only', () => {
    const local = draw(h(PrintDocument, { plan, file: parts, ...base(), where: { kind: 'link', address: 'http://localhost:8840/#/g/standin-4u', code: null, local: true } }));
    expect(local.text).toContain('a phone cannot open the address');
    expect(local.elements.some((element) => element.props.class === 'print-code')).toBe(false);
  });

  it('draws a step picture with its marks, a line where one could not be drawn, and the kit pictures in fixed boxes', () => {
    const picture: StepPictureResult = {
      image: 'data:image/jpeg;base64,AAAA',
      width: 1280,
      height: 800,
      scale: 2,
      marks: [
        { kind: 'number', label: '1', x: 0.4, y: 0.5, state: 'now', covered: false },
        { kind: 'number', label: '2', x: 0.5, y: 0.5, state: 'todo', covered: true },
        { kind: 'end', label: 'B', x: 0.6, y: 0.4, state: 'b', covered: false, spotX: 0.7, spotY: 0.45 },
      ],
      front: { x: 0.9, y: 0.1, angleDeg: 90, rear: true },
    };
    const rows = shapedRows(plan, parts);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row.ids.length).toBeGreaterThan(0);
    const shots = guide.steps.map((_step, index) => (index === 0 ? picture : index === 1 ? null : undefined));
    const drawn = draw(h(PrintDocument, { plan, file: parts, ...base(), pictures: true, stepShots: shots, partShots: { [rows[0]!.key]: 'data:image/png;base64,AAAA' } }));
    const images = drawn.elements.filter((element) => element.type === 'img');
    // One step picture with words, and one kit picture with an empty alt (its name is beside it).
    expect(images.map((image) => typeof image.props.alt)).toEqual(['string', 'string']);
    expect(images.filter((image) => image.props.alt === '')).toHaveLength(1);
    expect(images.find((image) => image.props.alt !== '')?.props.width).toBe(640);
    expect(drawn.elements.filter((element) => element.props.class === 'pmk' || element.props.class === 'pmk-here')).toHaveLength(3);
    expect(drawn.text).toContain('FRONT');
    expect(drawn.text).toContain('Seen from the rear');
    expect(drawn.text).toContain('The picture of this step could not be drawn');
    expect(drawn.text).toContain('The picture is still being drawn');
    // The dashed number is said in words, as the card says it.
    expect(drawn.text).toContain('Number 2 is behind another part');
    // A fixed box for every kit row, drawn or not.
    expect(drawn.elements.filter((element) => element.props.class === 'print-part-pic')).toHaveLength(kitRows(plan).length);
  });

  it('says in each picture’s alt only what that picture shows', () => {
    const here = [{ kind: 'here', label: 'Here', x: 0.5, y: 0.5, state: 'here', covered: false }];
    plan.steps.forEach((step, index) => {
      const alt = stepPictureAlt(plan, index, step.movers.length === 0 && step.cables.length === 0 ? here : []);
      expect(alt.startsWith(`Step ${index + 1}`)).toBe(true);
      const slides = step.movers.some((mover) => mover.how === 'slide');
      expect(alt.includes('held out'), `step ${index + 1}: ${alt}`).toBe(slides);
      expect(alt.includes('before anything moves'), `step ${index + 1}: ${alt}`).toBe(step.durationMs > 0);
      expect(alt.includes('dashed'), `step ${index + 1}: ${alt}`).toBe(step.cables.length > 0);
    });
    // The stand-in has a step where nothing moves (the paste), and cable runs.
    expect(plan.steps.some((step) => step.durationMs === 0)).toBe(true);
    expect(plan.steps.some((step) => step.cables.length > 0 && !step.movers.some((mover) => mover.how === 'slide'))).toBe(true);
  });

  it('gives the table boxes no keyboard stop of their own (the page adds one only where a box really scrolls)', () => {
    const boxes = elements.filter((element) => element.props.class === 'print-scroll');
    expect(boxes.length).toBe(2);
    for (const box of boxes) expect(box.props.tabIndex).toBeUndefined();
  });

  it('starts a new page at a section, not between a section heading and its first step', () => {
    const css = readFileSync(resolve(process.cwd(), 'src', 'ui', 'print', 'print.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, , body]) => /break-before:\s*page/.test(body ?? '')).flatMap(([, selectors]) => (selectors ?? '').split(',').map((one) => one.trim()));
    const each = rules.filter((selector) => selector.includes("[data-pages='each']"));
    expect(each).toContain(".print-doc[data-pages='each'] .print-group");
    expect(each).toContain(".print-doc[data-pages='each'] .print-step + .print-step");
    // A bare step selector would break between every section heading and its first step.
    expect(each).not.toContain(".print-doc[data-pages='each'] .print-step");
  });

  it('marks the document for "each step on a new page"', () => {
    const paged = draw(h(PrintDocument, { plan, file: parts, ...base(), newPages: true }));
    expect(paged.elements.find((element) => element.props.class === 'print-doc')?.props['data-pages']).toBe('each');
    expect(elements.find((element) => element.props.class === 'print-doc')?.props['data-pages']).toBe('flow');
  });
});

describe('the print page, from the made-up kit', () => {
  const plan = compileGuide(kitGuide(), kitParts());
  const { text } = draw(h(PrintDocument, { plan, file: kitParts(), ...base() }));

  it('puts steps before the first heading under "Steps", and each section under its own heading', () => {
    expect(stepGroups(plan.guide.steps).map((group) => [group.heading, group.steps])).toEqual([
      ['Board', [0, 1, 2]],
      ['Cables', [3, 4]],
      ['Close up', [5]],
    ]);
    const guide = kitGuide();
    delete guide.steps[0]!.section;
    expect(stepGroups(guide.steps)[0]).toEqual({ heading: 'Steps', steps: [0, 1, 2] });
  });

  it('says what each step needs in the player’s words, the order of numbered pieces, and something with no shape', () => {
    expect(text).toContain('3 x Screw');
    expect(text).toContain('Bag A');
    expect(text).toContain('Right, then left, then the rear.');
    expect(text).toContain('1 tube of Paste');
    expect(text).toContain('Used in step 3');
    expect(text).toContain('Already fitted');
    expect(text).toContain('Comes in From the front; from the rear');
  });
});
