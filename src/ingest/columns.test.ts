// The one table of spreadsheet columns: the parser, the template and the screen all read it.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COLUMNS, TEMPLATE_ROLES, columnDef, templateCsv, templateGrids, type Role } from './columns';
import { csvToGrid } from './csv';
import { gridFromRows } from './grid';
import { findHeader, mapColumns, normHeading, verifyColumns } from './headers';
import { readStepSheet } from './stepSheet';

const templateFile = resolve(process.cwd(), 'fixtures', 'standin-4u', 'instructions', 'template-steps.csv');

/** The role a single heading gets, alone on a sheet. */
function roleOf(heading: string, input: 'steps' | 'bom'): { role: Role | null; unsure: boolean } {
  const map = mapColumns(gridFromRows([[heading], ['x']]), { row: 1, rows: 1 }, input);
  const column = map.columns[0];
  return { role: column?.role ?? null, unsure: column?.unsure ?? false };
}

describe('the table of columns', () => {
  it('has one row per role, and every role has a heading and a line of help', () => {
    const roles = COLUMNS.map((def) => def.role);
    expect(new Set(roles).size).toBe(roles.length);
    for (const def of COLUMNS) {
      expect(def.heading.trim(), def.role).not.toBe('');
      expect(def.help.trim().endsWith('.'), `the help of ${def.role} is a whole sentence`).toBe(true);
    }
  });

  it('has the 20 template headings of the specification, in its order', () => {
    expect(TEMPLATE_ROLES.map((role) => columnDef(role).heading)).toEqual([
      'Step', 'Section', 'Instruction', 'Details', 'Which way round', 'Part number', 'Part name', 'Quantity', 'Found in', 'Tool', 'Torque', 'Tightening order', 'Warning', 'Caution',
      'Note', 'Check', 'Cable from part', 'Cable from label', 'Cable to part', 'Cable to label',
    ]);
  });

  for (const input of ['steps', 'bom'] as const) {
    const defs = COLUMNS.filter((def) => (input === 'steps' ? def.steps : def.bom));

    it(`${input}: no heading or synonym belongs to two roles`, () => {
      const owner = new Map<string, Role>();
      const twice: string[] = [];
      // In a parts list its own columns win ("#" and "item" are the line number there), so they are entered first.
      const ordered = input === 'bom' ? [...defs.filter((def) => def.on === 'bom'), ...defs.filter((def) => def.on !== 'bom')] : defs;
      for (const def of ordered) {
        for (const heading of [def.heading, ...def.also]) {
          const words = normHeading(heading).words;
          const had = owner.get(words);
          if (had !== undefined && had !== def.role && !(input === 'bom' && def.on !== 'bom')) twice.push(`${heading}: ${had} and ${def.role}`);
          if (had === undefined) owner.set(words, def.role);
        }
      }
      expect(twice).toEqual([]);
    });

    for (const def of defs) {
      // "Unit" is the torque's unit only straight after the Torque column: tested in headers.test.ts.
      // (And "Angle", "Limit" and their like go with the torque only beside its columns: tested in fifthRound.test.ts.)
      if (def.role === 'torqueUnit' || def.role === 'torqueWith') continue;
      it(`${input}: "${def.heading}" and its ${def.also.length} other headings are read as ${def.role}, and are not unsure`, () => {
        for (const heading of [def.heading, ...def.also]) {
          // In a parts list "#" and "Item" over text are names; here the cell under them is "x", so give them a number column.
          const got = def.role === 'line' ? mapColumns(gridFromRows([[heading], ['1'], ['2']]), { row: 1, rows: 1 }, input).columns[0] : roleOf(heading, input);
          const owned = input === 'bom' && def.on !== 'bom' && COLUMNS.some((other) => other.on === 'bom' && [other.heading, ...other.also].some((text) => normHeading(text).words === normHeading(heading).words));
          if (owned) continue; // a parts list's own column has this heading
          expect({ heading, role: got?.role, unsure: got?.unsure }).toEqual({ heading, role: def.role, unsure: false });
          // Case, spacing and punctuation do not matter.
          expect(roleOf(`  ${heading.toUpperCase()}: `, input).role, heading).toBe(def.role === 'line' ? roleOf(heading, input).role : def.role);
        }
      });
    }
  }

  it('gives no role to the headings that are left out on purpose, or to one that matches nothing', () => {
    for (const heading of ['Rev', 'Revision', 'Price', 'Unit price', 'Cost', 'Supplier', 'Vendor', 'Lead time', 'Weight', 'Picture', 'Image', 'Drawing', 'Initials', 'Sign-off', 'Date', 'Owner', 'Colour', 'Zzz']) {
      expect(roleOf(heading, 'steps'), heading).toEqual({ role: null, unsure: false });
      expect(roleOf(heading, 'bom'), heading).toEqual({ role: null, unsure: false });
    }
    for (const heading of ['Make/buy', 'Notes', 'Ref des', 'Manufacturer']) expect(roleOf(heading, 'bom'), heading).toEqual({ role: null, unsure: false });
  });
});

describe('the template', () => {
  it('as CSV is exactly the file fixtures/standin-4u/instructions/template-steps.csv', () => {
    expect(templateCsv()).toBe(readFileSync(templateFile, 'utf8'));
  });

  it('maps onto itself: every heading is its own role, and nothing is unsure', () => {
    const grid = csvToGrid(templateCsv());
    const header = findHeader(grid);
    expect(header).toEqual({ row: 1, rows: 1 });
    const map = mapColumns(grid, { row: 1, rows: 1 }, 'steps');
    expect(map.columns.map((column) => column.role)).toEqual(TEMPLATE_ROLES);
    expect(map.columns.filter((column) => column.unsure)).toEqual([]);
    expect(verifyColumns(grid, map)).toEqual([]);
  });

  it('reads its two rows as the worked step of the specification: one step, a mainboard and nine screws', () => {
    const grid = csvToGrid(templateCsv());
    const intake = readStepSheet(grid, mapColumns(grid, { row: 1, rows: 1 }, 'steps'), { name: 'template-steps.csv', type: 'csv' });
    expect(intake.notes).toEqual([]);
    expect(intake.steps).toHaveLength(1);
    const step = intake.steps[0];
    expect(step?.key).toBe('s:csv!2');
    expect(step?.label).toBe('1');
    expect(step?.by).toBe('file');
    expect(step?.section?.value).toBe('Mainboard');
    expect(step?.title?.value).toBe('Lower the mainboard onto its nine posts and screw it down');
    expect(step?.details.map((said) => said.value)).toEqual(['Hold the board by its edges and lower it straight down. Each of the nine posts must show through its hole before any screw goes in.']);
    expect(step?.way?.value).toBe('The two blocks of memory slots run from front to rear, with the two processor sockets side by side between them.');
    // A comma never splits a tool: "Phillips screwdriver, size 1, with a torque setting" is one.
    expect(step?.tools.map((said) => said.value)).toEqual(['Anti-static wrist strap', 'Phillips screwdriver, size 1, with a torque setting']);
    expect(step?.callouts.map((said) => said.value)).toEqual([
      { level: 'warning', text: 'Static can damage the boards. Put on the wrist strap and clip it to bare metal on the case before you touch any board.' },
      { level: 'caution', text: 'Fit all nine screws loosely first. Then tighten them in the same order.' },
    ]);
    expect(step?.checks.map((said) => said.value)).toEqual(['All nine posts show through their holes.', 'All nine screws are tightened to 0.6 N·m.']);
    expect(step?.torque.map((said) => said.value)).toEqual([{ value: 0.6, unit: 'Nm', line: 'r:csv!3' }]);

    expect(intake.lines.map((line) => [line.key, line.step, line.pn?.value, line.name?.value, line.qty?.value, line.found?.value])).toEqual([
      ['r:csv!2', 's:csv!2', 'MBD-X13DEG-QT', 'Mainboard', 1, 'Large flat box'],
      ['r:csv!3', 's:csv!2', 'MS-0304-ZN', 'Screw M3 x 4 mm', 9, 'Screw bag A'],
    ]);
    expect(intake.lines[1]?.order?.value).toBe('Start with the middle screw. Then left, right, front and rear. Then the four corners: front left, rear right, rear left, front right.');
    // Every fact says where it stood and which rule read it.
    expect(intake.lines[1]?.qty).toEqual({ value: 9, at: { place: 'row 3', row: 3, col: 'H', text: '9', from: 0, to: 1 }, rule: 'qty.number' });
  });

  it('as a workbook has four sheets, and its "Steps" sheet is the CSV', () => {
    const grids = templateGrids();
    expect(grids.map((grid) => grid.sheet)).toEqual(['Steps', 'How to fill this in', 'More columns', 'About']);
    expect(grids[0]?.cells.map((row) => row.map((cell) => cell.text))).toEqual(csvToGrid(templateCsv()).cells.map((row) => row.map((cell) => cell.text)));
    const how = (grids[1]?.cells ?? []).map((row) => row[0]?.text ?? '');
    expect(how[0]).toContain('Only Step, Instruction and a part number or a part name are needed');
    for (const role of TEMPLATE_ROLES) expect(how, columnDef(role).heading).toContain(columnDef(role).heading);
    const moreSheet = (grids[2]?.cells ?? []).map((row) => row[0]?.text ?? '');
    for (const def of COLUMNS.filter((column) => column.on === 'more')) expect(moreSheet, def.heading).toContain(def.heading);
    // The "More columns" are read when an author adds them to the Steps sheet.
    for (const def of COLUMNS.filter((column) => column.on === 'more' && column.role !== 'torqueUnit' && column.role !== 'torqueWith')) expect(roleOf(def.heading, 'steps').role).toBe(def.role);
  });
});
