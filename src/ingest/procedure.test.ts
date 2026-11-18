// The procedure reader. Each rule has a table: what is written, what is found, and the rule; and a
// table of sentences it must leave alone ("deliberately not").
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { htmlToBlocks, textToBlocks } from './blocks';
import type { Intake, IntakeStep, Said } from './intake';
import {
  findCable, findCheck, findCondition, findCounts, findFitted, findMentions, findMeta, findOrderWords, findPartNumbers, findPlaces, findRefers, findSide, findStepStart, findSubStep, findTools,
  findTorques, looksEnglish, readProcedure, singularOf, tokenKey, type ReadOptions,
} from './procedure';

const file = { name: 'Pasted text', type: 'text' } as const;
const readText = (text: string, options?: ReadOptions): Intake => readProcedure(textToBlocks(text), file, options);
const readHtml = (html: string, options?: ReadOptions): Intake => readProcedure(htmlToBlocks(html), { name: 'p.docx', type: 'docx' }, options);
const rows = (intake: Intake, step?: IntakeStep) =>
  intake.lines.filter((line) => !step || line.step === step.key).map((line) => ({ ...(line.pn ? { pn: line.pn.value } : {}), ...(line.name ? { name: line.name.value } : {}), ...(line.qty ? { qty: line.qty.value } : {}) }));
const said = (text: string, fact: Said<unknown>) => text.slice(fact.at.from ?? 0, fact.at.to ?? text.length);

describe('where a step starts', () => {
  const typed: [string, string][] = [
    ['1. Lower the lid.', '1'],
    ['2) Fit the screws.', '2'],
    ['Step 3: Connect the fan cable.', '3'],
    ['Step 4 - Close the lid.', '4'],
    ['Step 5a. Fit the bracket.', '5a'],
    ['4.2 Fit the fan.', '4.2'],
    ['012. Tighten.', '12'],
  ];
  for (const [text, label] of typed) {
    it(`"${text}" starts step ${label} (step.typed)`, () => {
      expect(findStepStart({ kind: 'para', text, bold: [], style: null, n: 1 })).toMatchObject({ label, rule: 'step.typed' });
    });
  }
  const not = ['Lower the lid.', '4.2 mm of travel is normal.', '2023 was a good year.', 'Steps 3 and 4 are done twice.', 'a) Open both latches.', '0.6 Nm is the torque.'];
  for (const text of not) {
    it(`"${text}" does not start a step`, () => {
      expect(findStepStart({ kind: 'para', text, bold: [], style: null, n: 1 })).toBeNull();
    });
  }

  it('an entry of a numbered list starts a step (step.list); a deeper entry and a plain-list entry do not', () => {
    expect(findStepStart({ kind: 'item', text: 'Lower the lid.', bold: [], ordered: true, depth: 0, list: 1, n: 1 })).toEqual({ label: '', rule: 'step.list', skip: 0 });
    expect(findStepStart({ kind: 'item', text: 'Lower the lid.', bold: [], ordered: true, depth: 0, list: 1, n: 1, label: '7' })).toMatchObject({ label: '7' });
    expect(findStepStart({ kind: 'item', text: 'Open both latches.', bold: [], ordered: true, depth: 1, list: 1, n: 2 })).toBeNull();
    expect(findStepStart({ kind: 'item', text: 'Wrist strap', bold: [], ordered: false, depth: 0, list: 1, n: 3 })).toBeNull();
  });

  for (const text of ['a) Open both latches.', '(b) Push down.', 'ii. Then the other side.', 'c. Close them.']) {
    it(`"${text}" is a typed sub-step (step.sub)`, () => {
      expect(findSubStep(text)).not.toBeNull();
    });
  }
  for (const text of ['i.e. the left one.', 'A bent pin cannot be repaired.', 'Close the lid.', 'e.g. a PH1 driver']) {
    it(`"${text}" is not a sub-step`, () => {
      expect(findSubStep(text)).toBeNull();
    });
  }
});

describe('check.word', () => {
  const table: [string, string, boolean][] = [
    ['Check: All nine posts show through their holes.', 'All nine posts show through their holes.', true],
    ['Check that the board does not rock.', 'Check that the board does not rock.', false],
    ['Verify the torque of each screw.', 'Verify the torque of each screw.', false],
    ['Make sure both latches have clicked.', 'Make sure both latches have clicked.', false],
    ['Ensure the cable lies flat.', 'Ensure the cable lies flat.', false],
    ['Confirm that the lid is level.', 'Confirm that the lid is level.', false],
    ['Inspect the pins for damage.', 'Inspect the pins for damage.', false],
  ];
  for (const [text, check, label] of table) {
    it(`"${text}" is a check`, () => {
      expect(findCheck(text)).toMatchObject({ text: check, label });
    });
  }
  for (const text of ['The check valve faces up.', 'Checking takes a minute.', 'Fit the inspection cover.', 'Do not check the box.']) {
    it(`"${text}" is not a check`, () => {
      expect(findCheck(text)).toBeNull();
    });
  }
});

describe('tool.noun and tool.mark', () => {
  const table: [string, [string, string][]][] = [
    ['Use a Phillips screwdriver, size 1, with a torque setting.', [['tool.noun', 'Phillips screwdriver']]],
    ['Use an anti-static wrist strap.', [['tool.noun', 'anti-static wrist strap']]],
    ['Tighten the nuts using a 7 mm socket wrench.', [['tool.noun', '7 mm socket wrench']]],
    ['Use the 2.5 mm hex key.', [['tool.noun', '2.5 mm hex key']]],
    ['Tighten it with a Torx T30 screwdriver.', [['tool.noun', 'Torx T30 screwdriver']]],
    ['Work on an anti-static mat using your flush cutters.', [['tool.noun', 'flush cutters']]],
    ['Tighten the screws (PH2).', [['tool.mark', 'PH2']]],
    ['Driver: PZ1 or Phillips #1.', [['tool.mark', 'PZ1'], ['tool.mark', 'Phillips #1']]],
    ['The T30 nuts need a 2.5 mm hex key too.', [['tool.mark', 'T30'], ['tool.mark', '2.5 mm hex key']]],
  ];
  for (const [text, tools] of table) {
    it(`finds ${tools.map(([, value]) => value).join(' and ')} in "${text}"`, () => {
      const found = findTools(text);
      expect(found.map((tool) => [tool.rule, tool.value])).toEqual(tools);
      for (const tool of found) expect(text.slice(tool.from, tool.to)).toBe(tool.value);
    });
  }
  const not = [
    'Push it in with a bit of force.',
    'The two blocks of memory slots run from front to rear, with the two processor sockets side by side between them.',
    'Fit the M3 x 4 mm screws.',
    'Lower the board into the socket.',
    'Use both hands.',
    'The key is to go slowly.',
    'Connect the cable to port T3A.',
  ];
  for (const text of not) {
    it(`finds no tool in "${text}"`, () => {
      expect(findTools(text)).toEqual([]);
    });
  }
});

describe('cable.from-to, cable.between, cable.into', () => {
  const ends = (text: string) => {
    const cable = findCable(text);
    return cable && { rule: cable.name.rule, name: cable.name.value, fromLabel: cable.fromLabel?.value, fromPart: cable.fromPart?.value, toLabel: cable.toLabel?.value, toPart: cable.toPart?.value, two: cable.two };
  };

  it('"Connect X from A on P to B on Q" gives both labels and both parts', () => {
    expect(ends('Connect the drive data cable from DATA 1, front edge, right-hand end on the mainboard to DATA, right-hand end, facing the side of the case on the drive board.')).toEqual({
      rule: 'cable.from-to', name: 'drive data cable', fromLabel: 'DATA 1, front edge, right-hand end', fromPart: 'mainboard', toLabel: 'DATA, right-hand end, facing the side of the case', toPart: 'drive board', two: false,
    });
  });

  it('a label may itself say "on": the part is what follows the last "on" of each side', () => {
    expect(ends('Connect the fan cable from FAN, front edge, left-hand end on the mainboard to FAN IN, on the back of the fan wall, left of the middle on the fan wall.')).toMatchObject({
      fromLabel: 'FAN, front edge, left-hand end', fromPart: 'mainboard', toLabel: 'FAN IN, on the back of the fan wall, left of the middle', toPart: 'fan wall',
    });
    expect(ends('Connect the mainboard power cable from MB PWR, left-hand end, on the side facing the front on the power board to PWR 1, rear edge, right of the middle on the mainboard.')).toMatchObject({
      fromLabel: 'MB PWR, left-hand end, on the side facing the front', fromPart: 'power board', toLabel: 'PWR 1, rear edge, right of the middle', toPart: 'mainboard',
    });
  });

  it('"from A to B" with no parts gives the two labels', () => {
    expect(ends('Run the sideband cable from J12 to "SIDEBAND 2".')).toEqual({ rule: 'cable.from-to', name: 'sideband cable', fromLabel: 'J12', fromPart: undefined, toLabel: 'SIDEBAND 2', toPart: undefined, two: false });
  });

  it('"Connect X between A and B": a side that reads like a marking is a label, any other is a part', () => {
    expect(ends('Connect the power cable between PWR 1 on the mainboard and the power board.')).toEqual({ rule: 'cable.between', name: 'power cable', fromLabel: 'PWR 1', fromPart: 'mainboard', toLabel: undefined, toPart: 'power board', two: false });
  });

  it('"Plug X into B on Q" gives the far end only', () => {
    expect(ends('Plug the fan harness into FAN IN on the fan wall.')).toEqual({ rule: 'cable.into', name: 'fan harness', fromLabel: undefined, fromPart: undefined, toLabel: 'FAN IN', toPart: 'fan wall', two: false });
    expect(ends('Plug the power cord into the socket marked AC 1.')).toMatchObject({ rule: 'cable.into', name: 'power cord', toLabel: 'AC 1' });
  });

  it('two cables in one sentence are flagged, and nothing else is read from it', () => {
    expect(ends('Connect the fan cable and the data cable from the mainboard to the drive board.')).toMatchObject({ two: true, fromLabel: undefined, toLabel: undefined });
    expect(ends('Connect both cables from the power board to the mainboard.')).toMatchObject({ two: true });
  });

  const not = [
    'Run the cable along the gap between the fan wall and the right-hand side of the case.',
    'Then run each power cable from the power board, forward under the board, up past its front edge and into the socket on top.',
    'Push each module straight down into its slot, working from left to right.',
    'Connect the fan cable.',
    'Lower the board from above onto its two side brackets.',
    'Move the lever from OPEN to LOCK.',
  ];
  for (const text of not) {
    it(`reads no cable ends in "${text}"`, () => {
      expect(findCable(text)).toBeNull();
    });
  }
});

describe('from.side', () => {
  const table: [string, string][] = [
    ['Slide in the eight drives from the front.', 'front'],
    ['Slide in the four power supplies from the rear.', 'rear'],
    ['Insert the card from the back.', 'rear'],
    ['Lower the heatsink from above.', 'above'],
    ['Fit the cover from the top.', 'above'],
    ['Push the tray in from the left.', 'left'],
    ['Fit the bracket from below.', 'below'],
  ];
  for (const [text, side] of table) {
    it(`"${text}" comes in from ${side}`, () => {
      const found = findSide(text);
      expect(found).toMatchObject({ value: side, rule: 'from.side' });
      expect(found && text.slice(found.from, found.to).startsWith('from')).toBe(true);
    });
  }
  const not = [
    'Push each module straight down into its slot, working from left to right.',
    'Push each drive into its bay through the opening in the front panel.',
    'Run the cable from the rear edge of the mainboard.',
    'The air comes in from the front.',
    'Seen from the rear, the handle is on the left.',
    'Slide the tray out from the front panel.',
  ];
  for (const text of not) {
    it(`reads no side in "${text}"`, () => {
      expect(findSide(text)).toBeNull();
    });
  }
});

describe('part.number', () => {
  const table: [string, string[]][] = [
    ['Lower the mainboard (P/N MBD-X13DEG-QT) onto its posts.', ['MBD-X13DEG-QT']],
    ['Fit the fan, PN FAN-0218L4.', ['FAN-0218L4']],
    ['Fit the screws (Part no. MS-0304-ZN).', ['MS-0304-ZN']],
    ['Use part number 900-21010-0040 here.', ['900-21010-0040']],
    ['Fit the heatsink (SNK-P0088AP4).', ['SNK-P0088AP4']],
    ['Fit SNK-P0088AP4 and MS-0304-ZN.', ['SNK-P0088AP4', 'MS-0304-ZN']],
    ['Part # 12345 goes in first.', ['12345']],
  ];
  for (const [text, numbers] of table) {
    it(`finds ${numbers.join(' and ')} in "${text}"`, () => {
      expect(findPartNumbers(text).map((number) => number.value)).toEqual(numbers);
      expect(findPartNumbers(text).every((number) => number.rule === 'part.number')).toBe(true);
    });
  }

  it('takes the brackets round a labelled number with it, so that a title can be cleaned of both', () => {
    const text = 'Lower the mainboard (P/N MBD-X13DEG-QT) onto its posts.';
    const [number] = findPartNumbers(text);
    expect(number && text.slice(number.from, number.to)).toBe('(P/N MBD-X13DEG-QT)');
  });

  const not = [
    'Seat the processor in CPU-SOCKET-LGA4677.',
    'Fit the STANDOFF-M3X8 posts.',
    'Use M3X8 screws.',
    'Tighten to 0.6 N·m (5.3 in-lb).',
    'The anti-static strap clips to the right-hand side.',
    'Revised 2026-11-14.',
    'Work from left-to-right in steps 3-5.',
    'Plug into PWR IN 1 or DATA 1.',
  ];
  for (const text of not) {
    it(`finds no part number in "${text}"`, () => {
      expect(findPartNumbers(text)).toEqual([]);
    });
  }

  it('finds a number that has no dash only when the vocabulary knows it: the same text with and without a vocabulary', () => {
    const text = 'Seat both PK8071305072902 processors, then fit ms0304zn screws and the lga4677 clip.';
    expect(findPartNumbers(text).map((number) => number.value)).toEqual([]);
    expect(findPartNumbers(text, { pnKeys: [] }).map((number) => number.value)).toEqual([]);
    expect(findPartNumbers(text, { pnKeys: ['PK8071305072902', 'MS0304ZN'] }).map((number) => number.value)).toEqual(['PK8071305072902', 'ms0304zn']);
  });

  it('compares numbers as letters and digits only', () => {
    expect(tokenKey('ms 0304-zn')).toBe('MS0304ZN');
    expect(tokenKey('MS-0304-ZN')).toBe('MS0304ZN');
  });
});

describe('part.count', () => {
  const table: [string, [string, number][]][] = [
    ['Push in the 16 memory modules.', [['memory modules', 16]]],
    ['Secure with nine screws.', [['screws', 9]]],
    ['Fit both heatsinks.', [['heatsinks', 2]]],
    ['Fit 4 x M3 screws.', [['M3 screws', 4]]],
    ['Secure with nine (9) M3 x 4 mm screws (P/N MS-0304-ZN).', [['M3 x 4 mm screws', 9]]],
    ['Close the lid and fit its 16 screws.', [['screws', 16]]],
    ['Insert a pair of retaining clips.', [['retaining clips', 2]]],
    ['Fasten with twenty rivets, then fit two brackets.', [['rivets', 20], ['brackets', 2]]],
    ['Fit the cover using four M4 nuts.', [['M4 nuts', 4]]],
    ['Screws (qty 9) go in bag A.', [['Screws', 9]]],
    ['Then fit the lid screws (qty: 16).', [['lid screws', 16]]],
  ];
  for (const [text, counts] of table) {
    it(`finds ${counts.map(([name, n]) => `${n} ${name}`).join(' and ')} in "${text}"`, () => {
      const found = findCounts(text);
      expect(found.map((mention) => [mention.name.value, mention.qty?.value])).toEqual(counts);
      for (const mention of found) {
        expect(text.slice(mention.name.from, mention.name.to)).toBe(mention.name.value);
        expect(mention.rule).toBe('part.count');
      }
    });
  }

  it('"nine (8)" is refused: the part is kept and its count is not', () => {
    const [mention] = findCounts('Secure with nine (8) M3 x 4 mm screws.');
    expect(mention?.name.value).toBe('M3 x 4 mm screws');
    expect(mention?.qty).toBeUndefined();
    expect(mention?.refused).toMatchObject({ code: 'QTY_TWO_VALUES', seen: 'nine (8)' });
  });

  const not = [
    'Wait 5 minutes.',
    'Hold for ten seconds.',
    'Give it two turns.',
    'Push until you hear two clicks.',
    'Press the four corners.',
    'Fit it with both hands.',
    'Lift it with two people.',
    'Lower the mainboard onto its nine posts.',
    'Line up the 16 holes.',
    'Open both latches.',
    'Leave a gap of 4 mm.',
    'Add 2 kg of ballast.',
    'Put one dot the size of a pea in the middle of each processor.',
    'The two blocks of memory slots run from front to rear.',
    'Both cables start at the rear edge of the mainboard.',
    'Four nuts on each heatsink, a little at a time, in the order 1 to 4 printed on it.',
    'Tighten to 0.6 N·m.',
    'All 16 screws are in.',
  ];
  for (const text of not) {
    it(`counts no part in "${text}"`, () => {
      expect(findCounts(text)).toEqual([]);
    });
  }
});

describe('part.verb', () => {
  const table: [string, string[]][] = [
    ['Install the air shroud.', ['air shroud']],
    ['Fit the air cover over the processors and memory.', ['air cover']],
    ['Insert the riser card into its slot.', ['riser card']],
    ['Seat the processor in its socket.', ['processor']],
    ['Mount the fan cage on its posts.', ['fan cage']],
    ['Attach the handle to the lid.', ['handle']],
    ['Place the gasket over the opening.', ['gasket']],
    ['Put thermal paste on both processors.', ['thermal paste']],
    ['Lower the mainboard onto its nine posts and screw it down.', ['mainboard']],
    ['Slide the drive cage in until it clicks.', ['drive cage']],
    ['Push the latch cover firmly down.', ['latch cover']],
    ['Connect the fan cable.', ['fan cable']],
    ['Plug in the power cord.', ['power cord']],
    ['Close the lid, then fit the bezel.', ['lid', 'bezel']],
    ['Apply the serial label to the rear.', ['serial label']],
    ['Secure with the captive screws.', ['captive screws']],
    ['Fasten with the two clips and fit the fan assembly.', ['clips', 'fan assembly']],
    ['Lower the GPU board and plug in its two power cables.', ['GPU board', 'power cables']],
    ['Push each power supply into its bay.', ['power supply']],
  ];
  for (const [text, names] of table) {
    it(`finds ${names.join(' and ')} in "${text}"`, () => {
      const found = findMentions(text);
      expect(found.map((mention) => mention.name.value)).toEqual(names);
      for (const mention of found) expect(text.slice(mention.name.from, mention.name.to)).toBe(mention.name.value);
    });
  }

  it('a name with no count has the rule part.verb', () => {
    expect(findFitted('Fit the air cover.').map((mention) => [mention.name.value, mention.rule])).toEqual([['air cover', 'part.verb']]);
    expect(findFitted('Fit both heatsinks.')).toEqual([]);
  });

  const not = [
    'Hold the board by its edges and lower it straight down.',
    'Do not press.',
    'Push them in.',
    'The lid closes with a click.',
    'A module fits only one way round.',
    'Before you push a module in, open the latches.',
    'Run the cable along the gap.',
    'Tighten the screws.',
    'Lower straight down.',
    'Each processor sits flat in its socket.',
    'Use a screwdriver to fit it.',
    'The plug on the fan wall is on its back.',
  ];
  for (const text of not) {
    it(`names no part in "${text}"`, () => {
      expect(findMentions(text)).toEqual([]);
    });
  }
});

describe('part.place', () => {
  const table: [string, [string, string][]][] = [
    ['Lower the mainboard onto its nine posts.', [['onto', 'its nine posts']]],
    ['Put thermal paste on both processors.', [['on', 'both processors']]],
    ['Push each drive into its bay.', [['into', 'its bay']]],
    ['Fit the cover over the memory.', [['over', 'the memory']]],
    ['Slide the tray under the fan cage.', [['under', 'the fan cage']]],
  ];
  for (const [text, places] of table) {
    it(`"${text}" has the place ${places.map(([word, value]) => `"${word} ${value}"`).join(', ')}`, () => {
      const found = findPlaces(text);
      expect(found.map((place) => [place.word, place.value])).toEqual(places);
      expect(found.every((place) => place.rule === 'part.place')).toBe(true);
    });
  }
});

describe('order.word, step.refers, step.condition, meta', () => {
  for (const text of ['Tighten them in this order: middle first.', 'Use a criss-cross pattern.', 'Tighten in a star sequence.', 'Work clockwise.', 'Tighten diagonally.']) {
    it(`"${text}" gives an order in words`, () => {
      expect(findOrderWords(text)).toBe(true);
    });
  }
  for (const text of ['Tighten them all.', 'Start every screw by hand.', 'The border is 4 mm wide.', 'Fit the starter kit.']) {
    it(`"${text}" gives no order`, () => {
      expect(findOrderWords(text)).toBe(false);
    });
  }

  const refers: [string, string][] = [
    ['Repeat steps 3 to 5 for the other side.', 'Repeat steps 3 to 5 for the other side'],
    ['Repeat for the second processor.', 'Repeat for the second processor'],
    ['Fit it as in step 2.', 'as in step 2'],
    ['For the torque, see step 4.', 'see step 4'],
  ];
  for (const [text, value] of refers) {
    it(`"${text}" points at other steps`, () => {
      expect(findRefers(text)).toMatchObject({ value, rule: 'step.refers' });
    });
  }
  for (const text of ['Do not repeat the click.', 'Take one step back.', 'See the label on the lid.']) {
    it(`"${text}" does not`, () => {
      expect(findRefers(text)).toBeNull();
    });
  }

  for (const text of ['Fit the riser, if fitted.', 'If your unit has a second fan, connect it too.', 'Model B only: fit the long bracket.']) {
    it(`"${text}" carries a condition`, () => {
      expect(findCondition(text)).toMatchObject({ rule: 'step.condition' });
    });
  }
  for (const text of ['If it stops early, pull it out.', 'Fit the model plate.', 'Only one way round.']) {
    it(`"${text}" carries none`, () => {
      expect(findCondition(text)).toBeNull();
    });
  }

  it('reads the time and the people of the whole guide', () => {
    expect(findMeta('Estimated time: 50 minutes')).toEqual({ field: 'minutes', value: 50, rule: 'meta.time' });
    expect(findMeta('Time: about 2 hours.')).toEqual({ field: 'minutes', value: 120, rule: 'meta.time' });
    expect(findMeta('People: 2')).toEqual({ field: 'people', value: 2, rule: 'meta.people' });
    expect(findMeta('Step 2 takes 5 minutes.')).toBeNull();
    expect(findMeta('Two people lift the case.')).toBeNull();
  });

  it('knows a plural from a singular, for comparing names', () => {
    const pairs: [string, string][] = [['screws', 'screw'], ['supplies', 'supply'], ['boxes', 'box'], ['latches', 'latch'], ['chassis', 'chassis'], ['glass', 'glass'], ['Processors', 'processor']];
    for (const [plural, one] of pairs) expect(singularOf(plural), plural).toBe(one);
  });
});

describe('readProcedure: steps', () => {
  it('numbers the entries of lists that start again 1 to N, in document order, and says so once', () => {
    const intake = readText('Server\n\nBoards\n\n1. Fit the mainboard.\n2. Fit the riser card.\n\nCables\n\n1. Connect the fan cable.\nStep 7: Close the lid.\n');
    expect(intake.steps.map((step) => [step.label, step.title?.value, step.section?.value ?? null, step.by])).toEqual([
      ['1', 'Fit the mainboard', 'Boards', 'read'],
      ['2', 'Fit the riser card', null, 'read'],
      ['1', 'Connect the fan cable', 'Cables', 'read'],
      ['7', 'Close the lid', null, 'read'],
    ]);
    expect(intake.notes.map((note) => [note.code, note.level, note.message])).toEqual([['STEPS_NUMBERED', 'info', 'The steps are numbered 1 to 4 here, in the order of your document.']]);
    // (The first heading is used as the name and marked: it is not a "Title:" line. The lead's decision on titles.)
    expect(intake.about.title).toMatchObject({ value: 'Server', rule: 'meta.title.other-label' });
  });

  it('says nothing about numbering when the steps are numbered 1 to N as written', () => {
    expect(readText('1. Fit the mainboard.\n2. Fit the lid.').notes).toEqual([]);
  });

  it('keys a step by its paragraph, and gives the place of every fact', () => {
    const text = 'Server\n\n1. Fit the lid. Tighten to 0.6 Nm.';
    const intake = readText(text);
    const step = intake.steps[0];
    expect(step?.key).toBe('s:p2');
    expect(step?.at).toEqual({ place: 'paragraph 2', para: 2, text: 'Fit the lid. Tighten to 0.6 Nm.' });
    expect(step?.torque[0]?.at).toMatchObject({ place: 'paragraph 2', para: 2 });
    expect(step?.torque[0] && said('Fit the lid. Tighten to 0.6 Nm.', step.torque[0])).toBe('0.6 Nm');
    expect(intake.lines[0]?.key).toBe('p:2#1');
  });

  it('the first sentence is the title (without its full stop and without a part number in brackets); the rest are details', () => {
    const intake = readText('1. Lower the mainboard (P/N MBD-X13DEG-QT) onto its nine posts and screw it down. Hold the board by its edges. Do not press.');
    const step = intake.steps[0];
    expect(step?.title).toMatchObject({ value: 'Lower the mainboard onto its nine posts and screw it down', rule: 'step.title' });
    expect(step?.details.map((detail) => detail.value)).toEqual(['Hold the board by its edges.', 'Do not press.']);
    expect(rows(intake)).toEqual([{ pn: 'MBD-X13DEG-QT', name: 'mainboard' }]);
  });

  it('typed sub-steps and deeper list entries join the step above, and their facts belong to it', () => {
    const typed = readText('1. Fit the memory modules.\na) Open both latches.\nb) Push in the 16 memory modules.\n2. Close the lid.');
    expect(typed.steps.map((step) => step.title?.value)).toEqual(['Fit the memory modules', 'Close the lid']);
    expect(typed.steps[0]?.details.map((detail) => [detail.value, detail.rule])).toEqual([
      ['Open both latches.', 'step.sub'],
      ['Push in the 16 memory modules.', 'step.sub'],
    ]);
    // The count in the sub-step belongs to the part the step already named: one row, not two.
    expect(rows(typed, typed.steps[0])).toEqual([{ name: 'memory modules', qty: 16 }]);

    const nested = readHtml('<ol><li>Fit the memory.<ol><li>Open both latches.</li><li>Push in the 16 memory modules.</li></ol></li><li>Close the lid.</li></ol>');
    expect(nested.steps.map((step) => step.title?.value)).toEqual(['Fit the memory', 'Close the lid']);
    expect(nested.steps[0]?.details.map((detail) => detail.value)).toEqual(['Open both latches.', 'Push in the 16 memory modules.']);
  });

  it('with no list and no typed number it finds no steps, and says how to put that right', () => {
    const intake = readText('Fit the mainboard.\nThen fit the lid.');
    expect(intake.steps).toEqual([]);
    expect(intake.notes[0]).toEqual({ code: 'NO_STEPS_FOUND', level: 'stop', message: 'No numbered steps were found. Number the steps (1., 2., 3.) or use a numbered list, then read it again.' });
  });

  it('treats every paragraph as a step only when the author asks for it', () => {
    const intake = readText('Fit the mainboard. Use the nine screws.\nThen fit the lid.', { everyParagraph: true });
    expect(intake.steps.map((step) => [step.title?.value, step.title?.rule])).toEqual([
      ['Fit the mainboard', 'step.every-paragraph'],
      ['Then fit the lid', 'step.every-paragraph'],
    ]);
    expect(intake.notes.some((note) => note.code === 'NO_STEPS_FOUND')).toBe(false);
  });

  it('reads the tools list under "Tools" before step 1, and gives a step the list\'s full name of a tool it mentions', () => {
    const intake = readText('Tools\n\n- Anti-static wrist strap\n- Phillips screwdriver, size 1, with a torque setting\n\n1. Fit the lid. Use a Phillips screwdriver. Use a T30 driver too.');
    expect(intake.about.tools.map((tool) => [tool.value, tool.rule])).toEqual([
      ['Anti-static wrist strap', 'tool.list'],
      ['Phillips screwdriver, size 1, with a torque setting', 'tool.list'],
    ]);
    expect(intake.steps[0]?.tools.map((tool) => [tool.value, tool.rule])).toEqual([
      ['Phillips screwdriver, size 1, with a torque setting', 'tool.listed'],
      ['T30 driver', 'tool.noun'],
    ]);
  });

  it('says which paragraphs it did not use', () => {
    const intake = readText('Server\n\nThis procedure is for trained staff only.\n\n1. Fit the lid.');
    expect(intake.notes.map((note) => [note.code, note.message])).toEqual([['TEXT_NOT_USED', '1 paragraph is not part of any step and was not used (paragraph 2).']]);
  });
});

describe('readProcedure: warnings, cautions and notes', () => {
  it('lifts a callout out of the step\'s words: inside a step it belongs to that step', () => {
    const intake = readText('1. Seat the processor.\nWARNING: Do not touch the gold pins. A bent pin cannot be repaired.\nCheck: The processor sits flat.\n2. Fit the heatsink.');
    const step = intake.steps[0];
    expect(step?.callouts.map((callout) => [callout.value, callout.rule])).toEqual([[{ level: 'warning', text: 'Do not touch the gold pins. A bent pin cannot be repaired.' }, 'callout.word']]);
    expect(step?.checks.map((check) => check.value)).toEqual(['The processor sits flat.']);
    expect(step?.details).toEqual([]);
  });

  it('a callout that starts in the middle of a step\'s own line runs to the end of that line', () => {
    const intake = readText('1. Seat the processor. Lower it straight down. CAUTION: Do not press. The pins bend.');
    expect(intake.steps[0]?.details.map((detail) => detail.value)).toEqual(['Lower it straight down.']);
    expect(intake.steps[0]?.callouts.map((callout) => callout.value)).toEqual([{ level: 'caution', text: 'Do not press. The pins bend.' }]);
  });

  it('a callout that stands between two steps goes to the step AFTER it, marked "between"', () => {
    const intake = readText('1. Slide in the drives.\nCheck: Every latch has clicked.\nWARNING: Do not plug in any power cord yet.\n2. Slide in the power supplies.');
    expect(intake.steps[0]?.callouts).toEqual([]);
    expect(intake.steps[1]?.callouts.map((callout) => callout.value)).toEqual([{ level: 'warning', text: 'Do not plug in any power cord yet.', placed: 'between' }]);
  });

  it('a callout before the first step goes to step 1, marked "first"', () => {
    const intake = readText('Server\n\nWARNING: Static can damage the boards.\n\n1. Fit the mainboard.\n2. Fit the lid.');
    expect(intake.steps[0]?.callouts.map((callout) => callout.value)).toEqual([{ level: 'warning', text: 'Static can damage the boards.', placed: 'first' }]);
    expect(intake.steps[1]?.callouts).toEqual([]);
  });

  it('a callout after the last step, with no step to follow, stays with the last step', () => {
    const intake = readText('1. Fit the lid.\nNOTE: Keep the spare screws.');
    expect(intake.steps[0]?.callouts.map((callout) => callout.value)).toEqual([{ level: 'note', text: 'Keep the spare screws.' }]);
  });

  it('reads a bold signal word with no colon (callout.bold) and a paragraph style (callout.style); pasted text carries neither', () => {
    const html = '<ol><li>Seat the processor.</li></ol><p><strong>Warning</strong> Do not touch the gold pins.</p><p class="caution">Lower it straight down.</p><p>Check: It sits flat.</p>';
    const word = readHtml(html).steps[0];
    expect(word?.callouts.map((callout) => [callout.value.level, callout.value.text, callout.rule])).toEqual([
      ['warning', 'Do not touch the gold pins.', 'callout.bold'],
      ['caution', 'Lower it straight down.', 'callout.style'],
    ]);
    const pasted = readText('1. Seat the processor.\nWarning Do not touch the gold pins.\nLower it straight down.\nCheck: It sits flat.').steps[0];
    expect(pasted?.callouts).toEqual([]);
    expect(pasted?.details.map((detail) => detail.value)).toEqual(['Warning Do not touch the gold pins.', 'Lower it straight down.']);
  });

  const not = ['Note the arrow on the label.', 'Warning lights show amber.', 'Do not connect power.', 'Important parts are in bag A.'];
  for (const sentence of not) {
    it(`"${sentence}" is not a callout: it stays in the details exactly as written`, () => {
      const intake = readText(`1. Fit the lid. ${sentence}`);
      expect(intake.steps[0]?.callouts).toEqual([]);
      expect(intake.steps[0]?.details.map((detail) => detail.value)).toEqual([sentence]);
    });
  }
});

describe('readProcedure: parts', () => {
  it('"onto its nine posts", "on both processors" and "the cable" make no row', () => {
    const intake = readText(
      '1. Lower the mainboard onto its nine posts and screw it down.\n2. Put thermal paste on both processors.\n3. Connect the drive data cable. Run the cable along the gap. Push the cable into its clip.',
    );
    expect(intake.steps.map((step) => rows(intake, step))).toEqual([[{ name: 'mainboard' }], [{ name: 'thermal paste' }], [{ name: 'drive data cable' }]]);
    expect(intake.steps[1]?.goesOn).toMatchObject({ value: 'both processors', rule: 'part.place' });
  });

  it('"each module", "the board" and the same name again mean the part already named in the step', () => {
    const intake = readText('1. Push in the 16 memory modules. Push each module straight down.\n2. Lower the GPU board. Lower the board straight down. Fit the GPU board again.');
    expect(intake.steps.map((step) => rows(intake, step))).toEqual([[{ name: 'memory modules', qty: 16 }], [{ name: 'GPU board' }]]);
  });

  it('a part number goes to the part named just before it; one with no part before it makes its own row', () => {
    const intake = readText('1. Fit both heatsinks (P/N SNK-P0088AP4). Secure with nine (9) M3 x 4 mm screws (P/N MS-0304-ZN).\n2. Now add FAN-0218L4.');
    expect(intake.steps.map((step) => rows(intake, step))).toEqual([
      [
        { pn: 'SNK-P0088AP4', name: 'heatsinks', qty: 2 },
        { pn: 'MS-0304-ZN', name: 'M3 x 4 mm screws', qty: 9 },
      ],
      [{ pn: 'FAN-0218L4' }],
    ]);
  });

  it('the same text with and without a vocabulary: a number with no dash is a part number only when the vocabulary knows it', () => {
    const text = '1. Seat both PK8071305072902 processors. Secure with nine ms0304zn screws.';
    // With no vocabulary nothing says these are numbers: they stay in the names, as written.
    expect(rows(readText(text))).toEqual([{ name: 'PK8071305072902 processors', qty: 2 }, { name: 'ms0304zn screws', qty: 9 }]);
    expect(rows(readText(text, { vocabulary: { pnKeys: [] } }))).toEqual(rows(readText(text)));
    expect(rows(readText(text, { vocabulary: { pnKeys: ['PK8071305072902', 'MS0304ZN'] } }))).toEqual([
      { pn: 'PK8071305072902', name: 'processors', qty: 2 },
      { pn: 'ms0304zn', name: 'screws', qty: 9 },
    ]);
  });

  it('a count that sums up the parts named after it is not a part of its own', () => {
    const cables = readText('1. Connect the two cables that run along the floor. Connect the power cable from PWR 1 on the mainboard to MB PWR on the power board. Connect the network cable from NIC on the mainboard to SIDEBAND on the network card.');
    expect(rows(cables)).toEqual([{ name: 'power cable' }, { name: 'network cable' }]);
    const screws = readText('1. Close the lid and fit its 16 screws. Secure with sixteen (16) M3 x 4 mm screws (P/N MS-0304-ZN).');
    expect(rows(screws)).toEqual([{ name: 'lid' }, { pn: 'MS-0304-ZN', name: 'M3 x 4 mm screws', qty: 16 }]);
    // Not when the counts do not add up: both stay, and the author decides.
    const differ = readText('1. Close the lid and fit its 12 screws. Secure with sixteen (16) M3 x 4 mm screws.');
    expect(rows(differ)).toEqual([{ name: 'lid' }, { name: 'screws', qty: 12 }, { name: 'M3 x 4 mm screws', qty: 16 }]);
  });

  it('gives a cable its two ends; two cables of the same name are two rows', () => {
    const intake = readText(
      '1. Lower the GPU board and plug in its two power cables. Connect the GPU power cable (P/N CBL-PWEX-1040) from GPU PWR 1 on the power board to PWR IN 1 on the GPU board. Connect the GPU power cable (P/N CBL-PWEX-1040) from GPU PWR 2 on the power board to PWR IN 2 on the GPU board.',
    );
    expect(intake.lines.map((line) => [line.name?.value, line.pn?.value ?? null, line.cable?.fromLabel?.value ?? null, line.cable?.fromPart?.value ?? null, line.cable?.toLabel?.value ?? null, line.cable?.toPart?.value ?? null])).toEqual([
      ['GPU board', null, null, null, null, null],
      ['GPU power cable', 'CBL-PWEX-1040', 'GPU PWR 1', 'power board', 'PWR IN 1', 'GPU board'],
      ['GPU power cable', 'CBL-PWEX-1040', 'GPU PWR 2', 'power board', 'PWR IN 2', 'GPU board'],
    ]);
    expect(intake.lines[1]?.cable?.fromLabel?.rule).toBe('cable.from-to');
  });

  it('flags two cables in one sentence and reads nothing else from it', () => {
    const intake = readText('1. Connect the fan cable and the data cable from the mainboard to the drive board.');
    expect(intake.steps[0]?.flags.map((flag) => flag.value)).toEqual(['two-cables']);
    expect(intake.lines).toEqual([]);
  });

  it('ties a torque to the fastener of its sentence, else to the step\'s only fastener, else to the step', () => {
    const same = readText('1. Fit the bracket. Secure with four M4 nuts and tighten to 2.5 Nm. Secure with two M3 screws.');
    expect(same.steps[0]?.torque.map((torque) => torque.value)).toEqual([{ value: 2.5, unit: 'Nm', line: 'p:1#2' }]);
    const only = readText('1. Close the lid. Secure with sixteen (16) M3 x 4 mm screws. Tighten to 0.6 N·m (5.3 in-lb).');
    expect(only.steps[0]?.torque.map((torque) => torque.value)).toEqual([{ value: 0.6, unit: 'Nm', line: 'p:1#2' }]);
    const none = readText('1. Fit both heatsinks. Tighten to 0.9 N·m.');
    expect(none.steps[0]?.torque.map((torque) => torque.value)).toEqual([{ value: 0.9, unit: 'Nm', line: null }]);
  });

  it('refuses a range and two units that disagree, with their sentences, and makes no torque of them', () => {
    const intake = readText('1. Close the lid. Secure with 16 screws. Tighten to 0.5 to 0.7 Nm.\n2. Fit the cover. Tighten to 0.6 N·m (6.3 in-lb).');
    expect(intake.steps.flatMap((step) => step.torque)).toEqual([]);
    expect(intake.notes.map((note) => [note.code, note.level, note.message, note.step, note.line ?? null])).toEqual([
      // (Fifth round, P4: the whole sentence is shown, never a stretch from inside it.)
      ['TORQUE_RANGE', 'check', '"Tighten to 0.5 to 0.7 Nm" gives a range. Type the one value to show, or choose no torque.', 's:p1', 'p:1#2'],
      // (Sixth round: pasted text is called "your text". Before: 'Your file says ...'.)
      ['TORQUE_UNITS_DISAGREE', 'check', 'Your text says 0.6 N·m and 6.3 in-lb. Those are not the same: 0.6 N·m is 5.3 in-lb. Type the one value to show and choose its unit, or choose no torque.', 's:p2', null],
    ]);
  });

  it('keeps the tightening order in words on the step\'s fastener, and numbers nothing', () => {
    const intake = readText('1. Fit the mainboard. Secure with nine (9) M3 x 4 mm screws. Tighten them in this order: start with the middle screw.');
    expect(intake.lines[1]?.order).toMatchObject({ value: 'Tighten them in this order: start with the middle screw.', rule: 'order.word' });
    const noFastener = readText('1. Fit both heatsinks. Tighten the nuts in the order 1 to 4 printed on it.');
    expect(noFastener.lines.every((line) => line.order === undefined)).toBe(true);
  });

  it('flags a sentence that points at other steps and one that carries a condition; neither is expanded', () => {
    const intake = readText('1. Seat the processor. Repeat for the second processor.\n2. Fit the riser card, if fitted.');
    expect(intake.steps.map((step) => step.flags.map((flag) => [flag.value, flag.rule]))).toEqual([[['refers', 'step.refers']], [['condition', 'step.condition']]]);
    expect(intake.steps).toHaveLength(2);
    expect(intake.steps[0]?.details.map((detail) => detail.value)).toEqual(['Repeat for the second processor.']);
  });

  it('"nine (8)" keeps the row, gives it no count, and says so in the sentence of the specification', () => {
    const intake = readText('1. Fit the mainboard. Secure with nine (8) M3 x 4 mm screws (P/N MS-0304-ZN).');
    expect(rows(intake)).toEqual([{ name: 'mainboard' }, { pn: 'MS-0304-ZN', name: 'M3 x 4 mm screws' }]);
    expect(intake.notes.map((note) => [note.code, note.level, note.message, note.line])).toEqual([['QTY_TWO_VALUES', 'check', '"nine (8)" gives two quantities. Type the right one.', 'p:1#2']]);
  });
});

describe('readProcedure: tables', () => {
  const partsTable = 'Item\tPart number\tDescription\tQty\n1\tMBD-X13DEG-QT\tMainboard\t1\n2\tPK8071305072902\tProcessor\t2\n';

  it('a parts table before step 1 is the document\'s own parts list: it makes no rows, and its numbers are known in the sentences', () => {
    const text = `Server\n\nParts\n\n${partsTable}\nBoards\n\n1. Seat both PK8071305072902 processors.\n2. Fit item 1.`;
    const intake = readText(text);
    expect(intake.steps.map((step) => [step.title?.value, step.section?.value ?? null])).toEqual([
      ['Seat both PK8071305072902 processors', 'Boards'],
      ['Fit item 1', null],
    ]);
    expect(intake.steps.map((step) => rows(intake, step))).toEqual([[{ pn: 'PK8071305072902', name: 'processors', qty: 2 }], [{ pn: 'MBD-X13DEG-QT', name: 'Mainboard' }]]);
    expect(intake.lines.every((line) => line.step !== null)).toBe(true);
  });

  it('a parts table inside a step gives that step\'s rows', () => {
    const intake = readText(`1. Fit these parts.\n\n${partsTable}\n2. Close the lid.`);
    expect(rows(intake, intake.steps[0])).toEqual([
      { pn: 'MBD-X13DEG-QT', name: 'Mainboard', qty: 1 },
      { pn: 'PK8071305072902', name: 'Processor', qty: 2 },
    ]);
    expect(intake.lines.map((line) => [line.key, line.at.place])).toEqual([
      ['p:2!2', 'paragraph 2, table row 2'],
      ['p:2!3', 'paragraph 2, table row 3'],
      ['p:3#1', 'paragraph 3'],
    ]);
  });

  it('a table whose first row maps as a step sheet is read as one', () => {
    const intake = readText('Server\n\nStep\tInstruction\tPart name\tQuantity\n1\tFit the mainboard\tMainboard\t1\n\tScrew\t9\n2\tClose the lid\tLid\t1\n');
    expect(intake.steps.map((step) => [step.key, step.label, step.title?.value, step.by])).toEqual([
      ['s:p2!2', '1', 'Fit the mainboard', 'file'],
      ['s:p2!4', '2', 'Close the lid', 'file'],
    ]);
  });

  it('any other table is read as plain paragraphs, and it is said', () => {
    const intake = readText('1. Set the jumpers.\n\nJumper\tPosition\nJ1\tclosed\nJ2\topen\n\n2. Close the lid.');
    expect(intake.notes.map((note) => [note.code, note.level, note.message])).toEqual([['TABLE_AS_TEXT', 'info', 'The table at paragraph 2 is not a parts list or a step table. It was read as plain paragraphs.']]);
    expect(intake.steps[0]?.details.map((detail) => detail.value)).toEqual(['Jumper Position', 'J1 closed', 'J2 open']);
  });
});

describe('readProcedure: other languages', () => {
  const german =
    '1. Setzen Sie die Hauptplatine vorsichtig auf die neun Abstandshalter und achten Sie darauf, dass jeder Abstandshalter durch seine Bohrung sichtbar bleibt. Befestigen Sie die Platine danach mit neun Schrauben und ziehen Sie diese gleichmäßig an.\n' +
    '2. Stecken Sie anschließend beide Prozessoren gerade in ihre Sockel, ohne dabei Druck auszuüben, und kontrollieren Sie den Sitz jedes Prozessors sorgfältig.';

  it('gives the steps as text with nothing picked out, and says so', () => {
    expect(looksEnglish(german)).toBe(false);
    const intake = readText(german);
    expect(intake.steps).toHaveLength(2);
    expect(intake.lines).toEqual([]);
    expect(intake.steps.every((step) => step.tools.length === 0 && step.torque.length === 0)).toBe(true);
    expect(intake.notes.map((note) => note.code)).toEqual(['NOT_ENGLISH']);
  });

  it('takes ordinary English for English, however short', () => {
    expect(looksEnglish('1. Fit the lid.')).toBe(true);
    expect(looksEnglish(readFileSync(resolve(process.cwd(), 'fixtures', 'standin-4u', 'instructions', 'sources', 'procedure-clean.txt'), 'utf8'))).toBe(true);
  });
});

describe('one stretch of text feeds one rule', () => {
  const dir = resolve(process.cwd(), 'fixtures', 'standin-4u', 'instructions');
  const texts: [string, string][] = [
    ['sources/procedure-clean.txt', readFileSync(resolve(dir, 'sources', 'procedure-clean.txt'), 'utf8')],
    ['procedure-messy.txt', readFileSync(resolve(dir, 'procedure-messy.txt'), 'utf8')],
    [
      'a made-up procedure',
      'Rack unit\n\n1. Fit the fan cage (P/N FAN-CAGE-0042) and secure with four (4) M4 nuts. Tighten to 2.5 Nm (22 in-lb) using a 7 mm socket wrench.\nWARNING: The blades are sharp.\n2. Slide in both drives from the front. Plug the data cable into SATA 1 on the backplane. Repeat for the second drive, if fitted.',
    ],
  ];

  /** Every fact picked out of the words, with the paragraph and the characters it was read from. */
  function spans(intake: Intake): { what: string; para: number; from: number; to: number }[] {
    const out: { what: string; para: number; from: number; to: number }[] = [];
    const add = (what: string, fact: Said<unknown> | undefined) => {
      if (fact && fact.at.para !== undefined && fact.at.from !== undefined && fact.at.to !== undefined && !fact.at.place.includes('table')) out.push({ what, para: fact.at.para, from: fact.at.from, to: fact.at.to });
    };
    for (const step of intake.steps) {
      for (const tool of step.tools) add('tool', tool);
      for (const torque of step.torque) add('torque', torque);
      add('goesOn', step.goesOn);
    }
    for (const line of intake.lines) {
      add('pn', line.pn);
      add('name', line.name);
      add('qty', line.qty);
      add('from', line.from);
      for (const end of Object.values(line.cable ?? {})) add('cable end', end);
    }
    return out;
  }

  for (const [name, text] of texts) {
    it(`${name}: no two facts were read from the same characters`, () => {
      const intake = readText(text);
      const found = spans(intake);
      expect(found.length).toBeGreaterThan(5);
      const overlaps: string[] = [];
      for (let i = 0; i < found.length; i += 1) {
        for (let k = i + 1; k < found.length; k += 1) {
          const [a, b] = [found[i], found[k]];
          if (a && b && a.para === b.para && a.from < b.to && b.from < a.to) overlaps.push(`paragraph ${a.para}: ${a.what} ${a.from}-${a.to} and ${b.what} ${b.from}-${b.to}`);
        }
      }
      expect(overlaps).toEqual([]);
    });

    it(`${name}: the title, the details, the callouts and the checks of a step do not overlap, and each is the text at its place`, () => {
      const intake = readText(text);
      for (const step of intake.steps) {
        const parts = [step.title, ...step.details, ...step.callouts, ...step.checks].filter((part): part is Said<never> => part !== undefined && part.at.from !== undefined && !part.at.place.includes('table'));
        for (let i = 0; i < parts.length; i += 1) {
          for (let k = i + 1; k < parts.length; k += 1) {
            const [a, b] = [parts[i], parts[k]];
            if (a && b && a.at.para === b.at.para) expect((a.at.from ?? 0) >= (b.at.to ?? 0) || (b.at.from ?? 0) >= (a.at.to ?? 0), `${step.key}: ${a.at.from}-${a.at.to} and ${b.at.from}-${b.at.to}`).toBe(true);
          }
        }
        for (const detail of step.details) expect(detail.at.text.slice(detail.at.from, detail.at.to)).toBe(detail.value);
      }
    });
  }
});
