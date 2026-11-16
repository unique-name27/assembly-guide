// Makes the instruction fixtures of milestone 5 ("Write the steps") for the stand-in.
//
//   npm run fixtures:instructions
//
// Run by hand, never by the tests. It reads the hand-written guide (the copy under fixtures/) and
// the stand-in's parts.json, and writes everything into fixtures/standin-4u/instructions/:
//
//   sources/steps-clean.table.csv     the clean step table, readable: review it against the guide
//   sources/bom-clean.table.csv       the clean parts list, readable
//   sources/procedure-clean.txt       the clean procedure, readable
//   sources/<name>.mess.json          for each messy file: the messes applied, in order, and what each touched
//   steps-clean.csv, steps-clean.xlsx, steps-messy.xlsx
//   bom-clean.xlsx, bom-messy.csv
//   procedure-clean.docx, procedure-messy.docx, procedure-messy.txt
//
// and src/author/samples.ts (the three clean sources as text, for "Try the example").
//
// Each clean input is one model in memory (rows of a table, or the blocks of a document). The
// readable source and the binary file are both written from that one model, and readers.test.ts
// proves that the binary decodes to what the source says. Each mess is one named function that
// changes a copy of the clean model and says what it touched.
//
// Nothing here names a person: workbooks are written with the author "fixture", Word files by
// tools/fixtures/docx.mjs with the creator "fixture". Nothing is ever written under public/.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as XLSX from 'xlsx';
import { makeDocx } from './docx.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const outDir = resolve(root, 'fixtures', 'standin-4u', 'instructions');
const guide = JSON.parse(readFileSync(resolve(root, 'fixtures', 'standin-4u', 'guide.handwritten.json'), 'utf8'));
const parts = JSON.parse(readFileSync(resolve(root, 'public', 'guides', 'standin-4u', 'parts.json'), 'utf8'));
if (guide.id !== parts.id) throw new Error('The hand-written guide and parts.json are for different models.');

const write = (name, data) => {
  const file = resolve(outDir, name);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data);
  console.log(`wrote ${name} (${typeof data === 'string' ? Buffer.byteLength(data) : data.length} bytes)`);
};

// ---- the guide, as rows ----

const binding = (key) => {
  const found = guide.bindings[key];
  if (!found) throw new Error(`The guide has no binding "${key}".`);
  return found;
};
const qtyOf = (key) => (binding(key).pieces ? binding(key).pieces.length : binding(key).noShape.qty);
const calloutsOf = (step, level) => (step.before ?? []).map((key) => guide.callouts[key]).filter((callout) => callout.level === level).map((callout) => callout.text);
const unitText = { Nm: 'Nm', cNm: 'cNm', 'in-lb': 'in-lb', 'ft-lb': 'ft-lb', 'kgf-cm': 'kgf-cm' };

// The headings of the clean step table: the template's 20, then the "more columns" the guide needs.
const STEP_HEADINGS = [
  'Step', 'Section', 'Instruction', 'Details', 'Which way round', 'Part number', 'Part name', 'Quantity', 'Found in', 'Tool', 'Torque', 'Tightening order', 'Warning', 'Caution',
  'Note', 'Check', 'Cable from part', 'Cable from label', 'Cable to part', 'Cable to label', 'Torque note', 'Comes in from', 'Goes on', 'Not in the 3D model',
];

/** The clean step table: { about, rows }. A row is an object keyed by heading, with an `id` that says what it is. */
function cleanStepTable() {
  const rows = [];
  for (const key of guide.base) {
    const b = binding(key);
    rows.push({ id: `fitted:${key}`, Step: 'fitted', 'Part number': b.pn ?? '', 'Part name': b.name, Quantity: qtyOf(key), 'Found in': b.found ?? '' });
  }
  let section = '';
  guide.steps.forEach((step, index) => {
    if (step.section) section = step.section;
    if (!step.items.length) throw new Error(`Step ${index + 1} has no item: a step table cannot state it.`);
    step.items.forEach((item, position) => {
      const b = binding(item.use);
      const row = { id: `step:${step.id}:${item.use}`, 'Part number': b.pn ?? '', 'Part name': b.name, Quantity: item.qty ?? '', 'Found in': b.found ?? '' };
      if (position === 0) {
        Object.assign(row, {
          Step: index + 1,
          Section: section,
          Instruction: step.title,
          Details: step.text ?? '',
          'Which way round': step.way ?? '',
          Tool: (step.tools ?? []).map((key) => guide.meta.tools[key].name).join('; '),
          Warning: calloutsOf(step, 'warning').join('\n'),
          Caution: calloutsOf(step, 'caution').join('\n'),
          Note: calloutsOf(step, 'note').join('\n'),
          Check: (step.checks ?? []).join('\n'),
          'Goes on': (step.at ?? []).map((key) => binding(key).name).join('; '),
        });
      }
      const torque = (step.torque ?? []).find((entry) => entry.on === item.use);
      if (torque) {
        row.Torque = `${torque.value} ${unitText[torque.unit]}`;
        row['Torque note'] = torque.note ?? '';
      }
      if (item.order) row['Tightening order'] = item.order;
      if (item.move?.from) row['Comes in from'] = item.move.from;
      if (item.cable) {
        row['Cable from part'] = binding(item.cable.from.on).name;
        row['Cable from label'] = item.cable.from.label;
        row['Cable to part'] = binding(item.cable.to.on).name;
        row['Cable to label'] = item.cable.to.label;
      }
      if (b.noShape) row['Not in the 3D model'] = b.noShape.unit ?? 'yes';
      rows.push(row);
    });
    for (const torque of step.torque ?? []) {
      if (!torque.on) throw new Error(`Step ${index + 1} has a torque for the whole step: add a row for it to this script.`);
    }
  });
  const about = [
    ['Title', guide.title],
    ['Minutes', guide.meta.minutes ?? ''],
    ['People', guide.meta.people ?? ''],
    ['Intro', guide.meta.intro ?? ''],
  ].filter(([, value]) => value !== '');
  return { headings: [...STEP_HEADINGS], rows, about, above: [], merges: [], hidden: [], foot: [] };
}

/** The clean parts list: one row per different part number and name of the guide, quantities added. */
function cleanBom() {
  const rows = [];
  for (const [key, b] of Object.entries(guide.bindings)) {
    const same = rows.find((row) => row['Part number'] === (b.pn ?? '') && row.Description === b.name);
    if (same) {
      same.Qty += qtyOf(key);
      same.id += `+${key}`;
    } else rows.push({ id: `kit:${key}`, 'Part number': b.pn ?? '', Description: b.name, Qty: qtyOf(key) });
  }
  rows.forEach((row, index) => {
    row.Item = index + 1;
  });
  return { headings: ['Item', 'Part number', 'Description', 'Qty'], rows, about: [], above: [], merges: [], hidden: [], foot: [] };
}

// ---- tables to CSV and to workbooks ----

const csvCell = (value, delimiter) => {
  const text = String(value ?? '');
  return text.includes('"') || text.includes(delimiter) || /[\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** Every line of a table as arrays of cells: the lines above the headings, the headings, the rows, the foot. */
function tableLines(table, { aboutAsPreamble }) {
  const lines = [];
  if (aboutAsPreamble) {
    for (const [field, value] of table.about) lines.push([`${field}: ${value}`]);
    if (table.about.length) lines.push([]);
  }
  for (const line of table.above) lines.push(line);
  lines.push(table.headings);
  for (const row of table.rows) lines.push(table.headings.map((heading) => row[heading] ?? ''));
  for (const line of table.foot) lines.push(line);
  return lines;
}

const toCsv = (lines, delimiter = ',') => lines.map((line) => line.map((cell) => csvCell(cell, delimiter)).join(delimiter)).join('\n') + '\n';

/** The spreadsheet's row number (from 1) of a table row, in a file written by tableLines. */
function sheetRowOf(table, id, { aboutAsPreamble }) {
  const before = (aboutAsPreamble && table.about.length ? table.about.length + 1 : 0) + table.above.length + 1;
  const index = table.rows.findIndex((row) => row.id === id || row.id.split('+').includes(id) || row.id.startsWith(`${id}+`));
  if (index < 0) throw new Error(`No row "${id}".`);
  return before + index + 1;
}

function toSheet(lines, { merges = [], hiddenRows = [] } = {}) {
  const sheet = {};
  let width = 0;
  lines.forEach((line, r) => {
    line.forEach((value, c) => {
      if (value === '' || value === null || value === undefined) return;
      width = Math.max(width, c + 1);
      sheet[XLSX.utils.encode_cell({ r, c })] = typeof value === 'number' ? { t: 'n', v: value } : typeof value === 'object' ? value : { t: 's', v: String(value) };
    });
  });
  sheet['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(lines.length - 1, 0), c: Math.max(width - 1, 0) } });
  if (merges.length) sheet['!merges'] = merges;
  if (hiddenRows.length) {
    sheet['!rows'] = [];
    for (const r of hiddenRows) sheet['!rows'][r] = { hidden: true };
  }
  return sheet;
}

function toWorkbook(sheets) {
  const book = XLSX.utils.book_new();
  for (const [name, sheet] of sheets) XLSX.utils.book_append_sheet(book, sheet, name);
  book.Props = { Author: 'fixture', LastAuthor: 'fixture', CreatedDate: new Date(Date.UTC(2026, 0, 1)), ModifiedDate: new Date(Date.UTC(2026, 0, 1)) };
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx', cellStyles: true, Props: book.Props });
}

const aboutSheet = (table) => toSheet([['Field', 'Value'], ...table.about]);

// ---- the messes of the step spreadsheet ----

const STEP_MESSES = {
  /** Two title rows and a revision line above the headings. */
  titleBlock(table) {
    table.above.push(['4U GPU server: assembly procedure'], ['For the pilot build'], ['Rev: C']);
    return { rows: 'the three rows above the headings' };
  },
  /** The headings people really use. "Description" is the part name here: the sheet has an "Action" column. */
  renameHeadings(table) {
    const names = { Step: 'Op', 'Part number': 'P/N', 'Part name': 'Description', Instruction: 'Action', Quantity: 'QTY', Torque: 'Torque (Nm)', Tool: 'Tooling', Warning: 'Safety' };
    table.headings = table.headings.map((heading) => names[heading] ?? heading);
    for (const row of table.rows) {
      for (const [from, to] of Object.entries(names)) {
        if (from in row) {
          row[to] = row[from];
          delete row[from];
        }
      }
    }
    return { headings: names };
  },
  /** The unit is in the heading now: the cells hold bare numbers, and one of them a decimal comma. */
  torqueUnderHeadingUnit(table) {
    const touched = [];
    for (const row of table.rows) {
      const torque = row['Torque (Nm)'];
      if (!torque) continue;
      const number = Number(String(torque).replace(/\s*Nm$/, ''));
      row['Torque (Nm)'] = row.id === 'step:fit-mainboard:mainboard-screws' ? String(number).replace('.', ',') : number;
      touched.push(row.id);
    }
    return { rows: touched, decimalComma: 'step:fit-mainboard:mainboard-screws' };
  },
  /** Three columns that must be dropped, and never kept. */
  addDroppedColumns(table) {
    table.headings.splice(table.headings.indexOf('QTY') + 1, 0, 'Unit price');
    table.headings.push('Supplier', 'Owner');
    const suppliers = ['Northfield Components', 'Brightwater Fasteners', 'Calder Cable Co'];
    table.rows.forEach((row, index) => {
      row['Unit price'] = (1.25 + ((index * 37) % 400) / 8).toFixed(2);
      row.Supplier = suppliers[index % suppliers.length];
      row.Owner = index % 2 === 0 ? 'Stores' : 'Line 2';
    });
    return { columns: ['Unit price', 'Supplier', 'Owner'] };
  },
  /** Step numbers start again at 1 in each section. */
  restartNumbers(table) {
    let section = null;
    let number = 0;
    const touched = [];
    for (const row of table.rows) {
      if (typeof row.Op !== 'number') continue;
      if (row.Section !== section) {
        section = row.Section;
        number = 0;
      }
      number += 1;
      row.Op = number;
      touched.push(row.id);
    }
    return { rows: touched };
  },
  /** One part number written loosely. */
  spellPartNumber(table) {
    const row = table.rows.find((candidate) => candidate.id === 'step:close-lid:lid-screws');
    row['P/N'] = 'ms 0304 zn';
    return { rows: [row.id] };
  },
  /** Quantities written the way people write them. */
  spellQuantities(table) {
    const lid = table.rows.find((candidate) => candidate.id === 'step:close-lid:lid-screws');
    lid.QTY = 'x16';
    const fan = table.rows.find((candidate) => candidate.id === 'fitted:fan-wall-screws');
    fan.QTY = '9 ea';
    return { rows: [lid.id, fan.id] };
  },
  /** One warning written twice in a step, with different spacing. */
  warningTwice(table) {
    const first = table.rows.find((candidate) => candidate.id === 'step:fit-mainboard:mainboard');
    const second = table.rows.find((candidate) => candidate.id === 'step:fit-mainboard:mainboard-screws');
    second.Safety = String(first.Safety).replace('. ', '.  ');
    return { rows: [second.id] };
  },
  /** A row somebody hid instead of deleting: an old screw that is no longer used. */
  hiddenRow(table) {
    const index = table.rows.findIndex((candidate) => candidate.id === 'step:close-lid:lid-screws');
    table.rows.splice(index + 1, 0, { id: 'hidden:old-lid-screws', 'P/N': 'MS-0306-ZN', Description: 'Screw M3 x 6 mm (old)', QTY: 16, 'Unit price': '0.04', Supplier: 'Brightwater Fasteners', Owner: 'Stores' });
    table.hidden.push('hidden:old-lid-screws');
    return { rows: ['hidden:old-lid-screws'] };
  },
  /** An empty row between two sections. */
  blankRow(table) {
    const index = table.rows.findIndex((candidate) => candidate.id === 'step:drive-data-cable:drive-data-cable');
    table.rows.splice(index, 0, { id: 'blank:before-cables' });
    return { rows: ['blank:before-cables'] };
  },
  /** A totals row at the foot. */
  totalsRow(table) {
    const total = table.rows.reduce((sum, row) => sum + (typeof row.QTY === 'number' ? row.QTY : 0), 0);
    const line = table.headings.map((heading) => (heading === 'Op' ? 'Total' : heading === 'QTY' ? total : heading === 'Unit price' ? '4812.75' : ''));
    table.foot.push(line);
    return { rows: 'the last row' };
  },
  /** The Step cell is merged over the rows of its step. (Applied last: it needs the final rows.) */
  mergeStepCells(table) {
    const groups = [];
    let start = -1;
    table.rows.forEach((row, index) => {
      const isStart = typeof row.Op === 'number';
      const isPart = !isStart && row.Op === undefined && row.id.startsWith('step:');
      if (isStart) {
        if (start >= 0 && index - 1 > start) groups.push([start, index - 1]);
        start = index;
      } else if (!isPart && !row.id.startsWith('hidden:')) {
        if (start >= 0 && index - 1 > start) groups.push([start, index - 1]);
        start = -1;
      }
    });
    if (start >= 0 && table.rows.length - 1 > start) groups.push([start, table.rows.length - 1]);
    table.merges = groups.map(([from, to]) => [table.rows[from].id, table.rows[to].id]);
    return { merged: table.merges };
  },
  // The three seeded errors: each must come out as its own plain sentence.
  /** (a) The memory's part number with its last letter wrong. */
  seedMemoryNumber(table) {
    const row = table.rows.find((candidate) => candidate.id === 'step:fit-memory:memory');
    row['P/N'] = 'M321R8GA0BB0-CQKZI';
    return { rows: [row.id], was: 'M321R8GA0BB0-CQKZJ' };
  },
  /** (b) Eight mainboard screws where the model has nine. */
  seedMainboardScrewQty(table) {
    const row = table.rows.find((candidate) => candidate.id === 'step:fit-mainboard:mainboard-screws');
    row.QTY = 8;
    return { rows: [row.id], was: 9 };
  },
  /** (c) The processor row carries the heatsink's number. */
  seedProcessorNumber(table) {
    const row = table.rows.find((candidate) => candidate.id === 'step:seat-processors:processors');
    const was = row['P/N'];
    row['P/N'] = binding('heatsinks').pn;
    return { rows: [row.id], was };
  },
};

// ---- the messes of the parts list ----

const BOM_MESSES = {
  /** A title and an issue line: the headings stand in row 3. */
  titleRows(table) {
    table.above.push(['Kit list: 4U GPU server'], ['Issue 4']);
    return { rows: 'the two rows above the headings' };
  },
  /** A column that must be dropped. */
  unitPriceColumn(table) {
    table.headings.push('Unit price');
    table.rows.forEach((row, index) => {
      row['Unit price'] = (2.5 + ((index * 53) % 900) / 4).toFixed(2);
    });
    return { columns: ['Unit price'] };
  },
  /** A quantity with "pcs". */
  pcsQuantity(table) {
    const row = table.rows.find((candidate) => candidate.id === 'kit:drives');
    row.Qty = `${row.Qty} pcs`;
    return { rows: [row.id] };
  },
  /** A part that is listed and not fitted. */
  dnpRow(table) {
    table.rows.push({ id: 'extra:blanking-plate', 'Part number': 'MCP-240-00177-0N', Description: 'Blanking plate', Qty: 'DNP', 'Unit price': '1.10' });
    return { rows: ['extra:blanking-plate'] };
  },
  /** The lid and the fans have no quantity. */
  noQuantityLidAndFans(table) {
    const lid = table.rows.find((candidate) => candidate.id === 'kit:lid');
    const fans = table.rows.find((candidate) => candidate.id === 'kit:fans');
    lid.Qty = '';
    fans.Qty = '';
    return { rows: [lid.id, fans.id] };
  },
  /** Two different brackets, both called "Bracket". */
  twoBracketRows(table) {
    const pair = table.rows.find((candidate) => candidate.id === 'kit:gpu-brackets');
    const single = table.rows.find((candidate) => candidate.id === 'kit:card-cradle');
    pair.Description = 'Bracket';
    single.Description = 'Bracket';
    return { rows: [pair.id, single.id] };
  },
  /** A rail kit that is not in the model. */
  railKit(table) {
    table.rows.push({ id: 'extra:rail-kit', 'Part number': 'MCP-290-00053-0N', Description: 'Rail kit', Qty: 1, 'Unit price': '38.00' });
    return { rows: ['extra:rail-kit'] };
  },
  /** A power cord, with a dash that is one byte in Windows-1252 and three in UTF-8. */
  powerCord(table) {
    table.rows.push({ id: 'extra:power-cord', 'Part number': '', Description: 'Power cord 2 m – C19', Qty: 4, 'Unit price': '6.20' });
    return { rows: ['extra:power-cord'] };
  },
  /** The paste comes as one syringe. */
  pasteSyringe(table) {
    const row = table.rows.find((candidate) => candidate.id === 'kit:thermal-paste');
    row.Qty = '1 syringe';
    return { rows: [row.id] };
  },
  /** The screws under three part numbers: 25, 12 and 7, where the model has 42 of one. */
  screwsUnderThreeNumbers(table) {
    const index = table.rows.findIndex((candidate) => candidate['Part number'] === 'MS-0304-ZN');
    const row = table.rows[index];
    row.Qty = 25;
    table.rows.splice(index + 1, 0, { id: 'extra:screws-m3x6', 'Part number': 'MS-0306-ZN', Description: 'Screw M3 x 6 mm', Qty: 12, 'Unit price': '0.04' }, { id: 'extra:screws-m4x8', 'Part number': 'MS-0408-ZN', Description: 'Screw M4 x 8 mm', Qty: 7, 'Unit price': '0.06' });
    return { rows: [row.id, 'extra:screws-m3x6', 'extra:screws-m4x8'] };
  },
  /** Item numbers again, top to bottom. */
  renumber(table) {
    table.rows.forEach((row, index) => {
      row.Item = index + 1;
    });
    return { rows: 'all' };
  },
  // The two seeded errors.
  /** (a) The front panel's number with a letter O where the model has a zero. */
  seedFrontPanelNumber(table) {
    const row = table.rows.find((candidate) => candidate.id === 'kit:front-panel');
    const was = row['Part number'];
    row['Part number'] = was.replace('MCP-210', 'MCP-21O');
    if (row['Part number'] === was) throw new Error('The front panel number has no "210" to seed.');
    return { rows: [row.id], was };
  },
  /** (b) Twelve memory modules where the model has sixteen. */
  seedMemoryQty(table) {
    const row = table.rows.find((candidate) => candidate.id === 'kit:memory');
    const was = row.Qty;
    row.Qty = 12;
    return { rows: [row.id], was };
  },
};

/** The comment written above a mess in this file: what it does, in one line. */
const ownSource = readFileSync(fileURLToPath(import.meta.url), 'utf8');
function whatOf(name) {
  const at = ownSource.indexOf(`\n  ${name}(`);
  const open = ownSource.lastIndexOf('/**', at);
  const close = ownSource.indexOf('*/', open);
  return at < 0 || open < 0 || close > at ? '' : ownSource.slice(open + 3, close).trim();
}

function applyMesses(model, messes, order) {
  const log = [];
  for (const name of order) {
    const mess = messes[name];
    if (!mess) throw new Error(`No mess called "${name}".`);
    log.push({ mess: name, what: whatOf(name), touched: mess(model) });
  }
  return log;
}

/** Windows-1252 bytes of a text that has nothing outside that code page but the en dash. */
function windows1252(text) {
  return Uint8Array.from([...text].map((char) => {
    if (char === '–') return 0x96;
    const code = char.charCodeAt(0);
    if (code > 0xff) throw new Error(`"${char}" is not in Windows-1252.`);
    return code;
  }));
}

// ---- the procedure ----

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const isFastener = (name) => /^(screw|bolt|nut|washer)\b/i.test(name);
/** "Mainboard" to "mainboard"; "GPU board" stays as it is. */
const lowerFirst = (text) => (/^[A-Z][A-Z]/.test(text) ? text : text.slice(0, 1).toLowerCase() + text.slice(1));
const fastenerPhrase = (name, qty) => {
  const [, word, rest] = /^(\S+)\s+(.*)$/.exec(name) ?? [];
  return `${rest} ${word.toLowerCase()}${qty === 1 ? '' : 's'}`;
};
const toolPhrase = (name) => {
  const text = /^(Phillips|Torx|Pozidriv|Allen)\b/.test(name) ? name : lowerFirst(name);
  return `${/^[aeiou]/i.test(text) ? 'an' : 'a'} ${text}`;
};
const unitWords = { Nm: 'N·m', cNm: 'cN·m', 'in-lb': 'in-lb', 'ft-lb': 'ft-lb', 'kgf-cm': 'kgf·cm' };

/** Puts "(P/N ...)" after the part's name in a title. Null when the title does not name the part. */
function withNumber(title, name, pn) {
  const low = title.toLowerCase();
  const base = name.toLowerCase();
  const forms = [`${base.replace(/y$/, 'ies')}`, `${base}es`, `${base}s`, base];
  for (const form of forms) {
    const at = low.indexOf(form);
    if (at < 0) continue;
    const end = at + form.length;
    if (/[a-z]/i.test(low[end] ?? '')) continue;
    return pn ? `${title.slice(0, end)} (P/N ${pn})${title.slice(end)}` : title;
  }
  return null;
}

/**
 * The clean procedure, as a list of things: { kind: 'title' | 'para' | 'tools' | 'section' | 'step' }.
 * A step holds its sentences one by one, each with what it is, so that a mess can change one of them.
 */
function cleanProcedure() {
  const doc = [{ kind: 'title', text: guide.title }];
  if (guide.meta.minutes) doc.push({ kind: 'para', text: `Estimated time: ${guide.meta.minutes} minutes` });
  if (guide.meta.people) doc.push({ kind: 'para', text: `People: ${guide.meta.people}` });
  doc.push({ kind: 'tools', items: Object.values(guide.meta.tools).map((tool) => tool.name) });
  guide.steps.forEach((step, index) => {
    if (step.section) doc.push({ kind: 'section', text: step.section });
    let title = step.title;
    const sentences = [];
    const after = [];
    for (const item of step.items) {
      const b = binding(item.use);
      if (item.cable) {
        const named = withNumber(title, b.name, b.pn);
        if (named) title = named;
        const cableName = `the ${lowerFirst(b.name)}${named || !b.pn ? '' : ` (P/N ${b.pn})`}`;
        after.push({ what: `cable:${item.use}`, text: `Connect ${cableName} from ${item.cable.from.label} on the ${lowerFirst(binding(item.cable.from.on).name)} to ${item.cable.to.label} on the ${lowerFirst(binding(item.cable.to.on).name)}.` });
        continue;
      }
      if (isFastener(b.name)) {
        const qty = item.qty ?? qtyOf(item.use);
        after.push({ what: `fastener:${item.use}`, text: `Secure with ${WORDS[qty] ?? qty} (${qty}) ${fastenerPhrase(b.name, qty)}${b.pn ? ` (P/N ${b.pn})` : ''}.` });
        if (item.order) after.push({ what: `order:${item.use}`, text: `Tighten them in this order: ${lowerFirst(item.order)}` });
        continue;
      }
      const named = withNumber(title, b.name, b.pn);
      if (named) title = named;
      else after.push({ what: `part:${item.use}`, text: `Fit the ${lowerFirst(b.name)}${b.pn ? ` (P/N ${b.pn})` : ''}.` });
    }
    sentences.push({ what: 'title', text: `${title}.` });
    if (step.text) sentences.push({ what: 'text', text: step.text });
    if (step.way) sentences.push({ what: 'way', text: step.way });
    sentences.push(...after);
    for (const torque of step.torque ?? []) {
      sentences.push({ what: `torque:${torque.on ?? ''}`, text: `Tighten to ${torque.value} ${unitWords[torque.unit]}.` });
      if (torque.note) sentences.push({ what: 'torque-note', text: torque.note });
    }
    for (const key of step.tools ?? []) sentences.push({ what: `tool:${key}`, text: `Use ${toolPhrase(guide.meta.tools[key].name)}.` });
    const callouts = (step.before ?? []).map((key) => ({ key, level: guide.callouts[key].level, text: guide.callouts[key].text, form: 'colon' }));
    if (callouts.length && !(step.checks ?? []).length) throw new Error(`Step ${index + 1} has a warning and no check: its last warning would read as standing between two steps.`);
    doc.push({ kind: 'step', id: step.id, sentences, callouts, checks: [...(step.checks ?? [])], subs: [], typed: null, before: [] });
  });
  return doc;
}

const SIGNAL = { warning: 'WARNING', caution: 'CAUTION', note: 'NOTE' };

/** The blocks of a document (the shape tools/fixtures/docx.mjs takes) from the procedure model. */
function procedureBlocks(doc, { restartPerSection = false } = {}) {
  const blocks = [];
  let list = 1;
  let stepList = 2;
  for (const node of doc) {
    if (node.kind === 'title') blocks.push({ kind: 'heading', level: 1, text: node.text });
    else if (node.kind === 'para') blocks.push({ kind: 'para', text: node.text, ...(node.runs ? { runs: node.runs } : {}) });
    else if (node.kind === 'heading') blocks.push({ kind: 'heading', level: 2, text: node.text });
    else if (node.kind === 'picture') blocks.push({ kind: 'picture' });
    else if (node.kind === 'table') blocks.push({ kind: 'table', rows: node.rows });
    else if (node.kind === 'tools') {
      blocks.push({ kind: 'heading', level: 2, text: 'Tools' });
      for (const item of node.items) blocks.push({ kind: 'item', list, ordered: false, depth: 0, text: item });
    } else if (node.kind === 'section') {
      blocks.push({ kind: 'heading', level: 2, text: node.text });
      if (restartPerSection) stepList += 1;
    } else if (node.kind === 'step') {
      for (const callout of node.before) blocks.push(calloutBlock(callout));
      const text = node.sentences.map((sentence) => sentence.text).join(' ');
      if (node.typed) blocks.push({ kind: 'para', text: `${node.typed} ${text}` });
      else blocks.push({ kind: 'item', list: stepList, ordered: true, depth: 0, text });
      for (const sub of node.subs) blocks.push({ kind: 'para', text: sub });
      for (const callout of node.callouts) blocks.push(calloutBlock(callout));
      for (const check of node.checks) blocks.push({ kind: 'para', text: `Check: ${check}` });
    }
  }
  return blocks;
}

function calloutBlock(callout) {
  const word = SIGNAL[callout.level];
  if (callout.form === 'bold') {
    // "Warning" in bold, not in capitals and with no colon: only the bold says what it is, and a paste loses it.
    const quiet = word.slice(0, 1) + word.slice(1).toLowerCase();
    return { kind: 'para', text: `${quiet} ${callout.text}`, runs: [{ text: quiet, bold: true }, { text: ` ${callout.text}` }] };
  }
  return { kind: 'para', text: `${word}: ${callout.text}` };
}

/** The same blocks as pasted text: numbered lines for a numbered list, dashes for a plain one, tabs between the cells of a table. Bold and pictures are lost, as they are in a paste. */
function blocksToText(blocks) {
  const lines = [];
  const counters = new Map();
  let last = null;
  for (const block of blocks) {
    if (block.kind === 'picture') continue;
    if (block.kind === 'heading') {
      if (lines.length) lines.push('');
      lines.push(block.text, '');
    } else if (block.kind === 'item') {
      if (block.ordered) {
        const n = (counters.get(block.list) ?? 0) + 1;
        counters.set(block.list, n);
        lines.push(`${n}. ${block.text}`);
      } else lines.push(`- ${block.text}`);
    } else if (block.kind === 'table') {
      if (last && last.kind !== 'heading') lines.push('');
      for (const row of block.rows) lines.push(row.join('\t'));
      lines.push('');
    } else {
      if (last?.kind === 'item' && !last.ordered) lines.push('');
      lines.push(block.text);
    }
    last = block;
  }
  return `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}

const stepOf = (doc, id) => {
  const step = doc.find((node) => node.kind === 'step' && node.id === id);
  if (!step) throw new Error(`The procedure has no step "${id}".`);
  return step;
};
const sentenceOf = (step, what) => {
  const sentence = step.sentences.find((candidate) => candidate.what === what || candidate.what.startsWith(`${what}:`));
  if (!sentence) throw new Error(`Step "${step.id}" has no sentence "${what}".`);
  return sentence;
};

const PROCEDURE_MESSES = {
  /** The numbered list starts again at 1 after each heading. */
  restartLists(doc) {
    doc.restartPerSection = true;
    return { steps: 'all' };
  },
  /** Two steps are plain paragraphs that start "Step 7:" and "Step 13:". */
  typedStepLines(doc) {
    const steps = doc.filter((node) => node.kind === 'step');
    const touched = [];
    for (const number of [7, 13]) {
      const step = steps[number - 1];
      step.typed = `Step ${number}:`;
      touched.push(step.id);
    }
    return { steps: touched };
  },
  /** The memory step gives its how as "a)" and "b)" sub-steps. */
  subSteps(doc) {
    const step = stepOf(doc, 'fit-memory');
    step.sentences = step.sentences.filter((sentence) => sentence.what !== 'text');
    step.subs.push('a) Open both latches of the slot.', 'b) Push the module straight down until both latches click shut.');
    return { steps: [step.id] };
  },
  /** A parts table before step 1. */
  partsTable(doc) {
    const rows = [['Item', 'Part number', 'Description', 'Qty']];
    ['mainboard', 'mainboard-screws', 'processors', 'heatsinks', 'memory'].forEach((key, index) => {
      rows.push([String(index + 1), binding(key).pn ?? '', binding(key).name, String(qtyOf(key))]);
    });
    const at = doc.findIndex((node) => node.kind === 'section');
    doc.splice(at, 0, { kind: 'heading', text: 'Parts' }, { kind: 'table', rows });
    return { rows: rows.length - 1 };
  },
  /** One warning is the word "Warning" in bold, with no colon and not in capitals. */
  boldWarningNoColon(doc) {
    const step = stepOf(doc, 'seat-processors');
    const callout = step.callouts.find((candidate) => candidate.level === 'warning');
    callout.form = 'bold';
    return { steps: [step.id], callout: callout.key };
  },
  /** One warning stands between two steps, before the step it is about. */
  warningBetweenSteps(doc) {
    const step = stepOf(doc, 'slide-in-power-supplies');
    const callout = step.callouts.find((candidate) => candidate.level === 'warning');
    step.callouts = step.callouts.filter((candidate) => candidate !== callout);
    step.before.push(callout);
    return { steps: [step.id], callout: callout.key };
  },
  /** A torque given in two units that agree. */
  twoUnits(doc) {
    const step = stepOf(doc, 'fit-mainboard');
    const sentence = sentenceOf(step, 'torque');
    sentence.text = 'Tighten to 0.6 N·m (5.3 in-lb).';
    return { steps: [step.id] };
  },
  /** A torque given as a range. */
  torqueRange(doc) {
    const step = stepOf(doc, 'close-lid');
    const sentence = sentenceOf(step, 'torque');
    sentence.text = 'Tighten to 0.5 to 0.7 Nm.';
    return { steps: [step.id], was: '0.6 N·m' };
  },
  /** Three steps give no part number. */
  noPartNumbers(doc) {
    const touched = [];
    for (const id of ['fit-heatsinks', 'slide-in-drives', 'slide-in-power-supplies']) {
      const step = stepOf(doc, id);
      const sentence = sentenceOf(step, 'title');
      sentence.text = sentence.text.replace(/ \(P\/N [^)]+\)/, '');
      touched.push(id);
    }
    return { steps: touched };
  },
  /** A sentence that points at doing something again. */
  repeatSentence(doc) {
    const step = stepOf(doc, 'seat-processors');
    step.sentences.push({ what: 'repeat', text: 'Repeat for the second processor.' });
    return { steps: [step.id] };
  },
  /** A safety sentence with no signal word: it must stay in the details. */
  plainSafetySentence(doc) {
    const step = stepOf(doc, 'slide-in-power-supplies');
    step.sentences.push({ what: 'plain-safety', text: 'Do not connect power yet.' });
    return { steps: [step.id] };
  },
  /** One picture (the Word file only: a paste carries none). */
  picture(doc) {
    const at = doc.findIndex((node) => node.kind === 'step' && node.id === 'seat-processors');
    doc.splice(at, 0, { kind: 'picture' });
    return { before: 'seat-processors' };
  },
  // The three seeded errors.
  /** (a) The memory's part number, in brackets, with its last letter wrong. */
  seedMemoryNumber(doc) {
    const sentence = sentenceOf(stepOf(doc, 'fit-memory'), 'title');
    const was = sentence.text;
    sentence.text = was.replace('M321R8GA0BB0-CQKZJ', 'M321R8GA0BB0-CQKZI');
    if (sentence.text === was) throw new Error('The memory step does not give its part number.');
    return { steps: ['fit-memory'] };
  },
  /** (b) "Push in the 12 memory modules" where the model has sixteen. */
  seedMemoryQty(doc) {
    const sentence = sentenceOf(stepOf(doc, 'fit-memory'), 'title');
    const was = sentence.text;
    sentence.text = was.replace('the 16 memory modules', 'the 12 memory modules');
    if (sentence.text === was) throw new Error('The memory step does not say "the 16 memory modules".');
    return { steps: ['fit-memory'] };
  },
  /** (c) "nine (8)" screws: the word and the figure disagree. */
  seedScrewCount(doc) {
    const sentence = sentenceOf(stepOf(doc, 'fit-mainboard'), 'fastener');
    const was = sentence.text;
    sentence.text = was.replace('nine (9)', 'nine (8)');
    if (sentence.text === was) throw new Error('The mainboard step does not say "nine (9)".');
    return { steps: ['fit-mainboard'] };
  },
};

function procedureFiles(doc) {
  const blocks = procedureBlocks(doc, { restartPerSection: doc.restartPerSection === true });
  return { blocks, text: blocksToText(blocks) };
}

// ---- write everything ----

// 1. The step spreadsheet.
const steps = cleanStepTable();
const stepsCsv = toCsv(tableLines(steps, { aboutAsPreamble: true }));
write('sources/steps-clean.table.csv', stepsCsv);
write('steps-clean.csv', stepsCsv);
write('steps-clean.xlsx', toWorkbook([['Steps', toSheet(tableLines(steps, { aboutAsPreamble: false }))], ['About', aboutSheet(steps)]]));

const messySteps = structuredClone(steps);
const stepsLog = applyMesses(messySteps, STEP_MESSES, [
  'titleBlock', 'renameHeadings', 'torqueUnderHeadingUnit', 'addDroppedColumns', 'restartNumbers', 'spellPartNumber', 'spellQuantities', 'warningTwice', 'hiddenRow', 'blankRow', 'totalsRow',
  'seedMemoryNumber', 'seedMainboardScrewQty', 'seedProcessorNumber', 'mergeStepCells',
]);
{
  const lines = tableLines(messySteps, { aboutAsPreamble: false });
  const rowIndex = (id) => sheetRowOf(messySteps, id, { aboutAsPreamble: false }) - 1;
  const stepColumn = messySteps.headings.indexOf('Op');
  const merges = messySteps.merges.map(([from, to]) => ({ s: { r: rowIndex(from), c: stepColumn }, e: { r: rowIndex(to), c: stepColumn } }));
  merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: 5 } });
  const hiddenRows = messySteps.hidden.map(rowIndex);
  write('steps-messy.xlsx', toWorkbook([['Steps', toSheet(lines, { merges, hiddenRows })], ['About', aboutSheet(messySteps)]]));
  const rowsOf = (touched) => (Array.isArray(touched?.rows) ? { ...touched, sheetRows: touched.rows.map((id) => rowIndex(id) + 1) } : touched);
  write('sources/steps-messy.mess.json', `${JSON.stringify({ from: 'sources/steps-clean.table.csv', file: 'steps-messy.xlsx', sheet: 'Steps', messes: stepsLog.map((entry) => ({ ...entry, touched: rowsOf(entry.touched) })) }, null, 2)}\n`);
}

// 2. The parts list.
const bom = cleanBom();
const bomCsv = toCsv(tableLines(bom, { aboutAsPreamble: false }));
write('sources/bom-clean.table.csv', bomCsv);
write('bom-clean.xlsx', toWorkbook([['BOM', toSheet(tableLines(bom, { aboutAsPreamble: false }))]]));

const messyBom = structuredClone(bom);
const bomLog = applyMesses(messyBom, BOM_MESSES, [
  'titleRows', 'unitPriceColumn', 'pcsQuantity', 'dnpRow', 'noQuantityLidAndFans', 'twoBracketRows', 'railKit', 'powerCord', 'pasteSyringe', 'screwsUnderThreeNumbers', 'renumber', 'seedFrontPanelNumber',
  'seedMemoryQty',
]);
{
  const text = toCsv(tableLines(messyBom, { aboutAsPreamble: false }), ';');
  write('bom-messy.csv', windows1252(text));
  const rowOf = (id) => sheetRowOf(messyBom, id, { aboutAsPreamble: false });
  const rowsOf = (touched) => (Array.isArray(touched?.rows) ? { ...touched, fileRows: touched.rows.map(rowOf) } : touched);
  write('sources/bom-messy.mess.json', `${JSON.stringify({ from: 'sources/bom-clean.table.csv', file: 'bom-messy.csv', encoding: 'windows-1252', delimiter: ';', messes: bomLog.map((entry) => ({ ...entry, touched: rowsOf(entry.touched) })) }, null, 2)}\n`);
}

// 3. The procedure.
const procedure = cleanProcedure();
const cleanFiles = procedureFiles(procedure);
write('sources/procedure-clean.txt', cleanFiles.text);
write('procedure-clean.docx', makeDocx(cleanFiles.blocks, { title: guide.title }));

const messyProcedure = structuredClone(procedure);
const procedureLog = applyMesses(messyProcedure, PROCEDURE_MESSES, [
  'restartLists', 'typedStepLines', 'subSteps', 'partsTable', 'boldWarningNoColon', 'warningBetweenSteps', 'twoUnits', 'torqueRange', 'noPartNumbers', 'repeatSentence', 'plainSafetySentence', 'picture',
  'seedMemoryNumber', 'seedMemoryQty', 'seedScrewCount',
]);
const messyFiles = procedureFiles(messyProcedure);
write('procedure-messy.txt', messyFiles.text);
write('procedure-messy.docx', makeDocx(messyFiles.blocks, { title: guide.title }));
write('sources/procedure-messy.mess.json', `${JSON.stringify({ from: 'sources/procedure-clean.txt', files: ['procedure-messy.docx', 'procedure-messy.txt'], onlyInWord: ['the bold of one warning', 'the picture'], messes: procedureLog }, null, 2)}\n`);

// 4. The three clean sources as text, for the page's "Try the example" buttons.
const sample = (text) => JSON.stringify(text);
const samples =
  `// Generated by tools/fixtures/make-instructions.mjs (npm run fixtures:instructions). Do not edit by hand.\n` +
  `// The three clean example inputs of "Write the steps", as text, by guide id.\n` +
  `export interface Samples {\n  /** The step spreadsheet, as CSV. */\n  steps: string;\n  /** The parts list, as CSV. */\n  bom: string;\n  /** The procedure, as pasted text. */\n  procedure: string;\n}\n\n` +
  `export const SAMPLES: Readonly<Record<string, Samples>> = {\n  ${JSON.stringify(guide.id)}: {\n    steps: ${sample(stepsCsv)},\n    bom: ${sample(bomCsv)},\n    procedure: ${sample(cleanFiles.text)},\n  },\n};\n`;
mkdirSync(resolve(root, 'src', 'author'), { recursive: true });
writeFileSync(resolve(root, 'src', 'author', 'samples.ts'), samples);
console.log(`wrote src/author/samples.ts (${Buffer.byteLength(samples)} bytes)`);
