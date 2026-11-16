// The suggested order for a parts list: the one thing the tool invents.
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { newDraft, type DraftFile } from '../author/draft';
import { draftOfFixture, expectedDir, fixturesDir, intakeOfFile, jsonOf, SEED, standinModel } from '../author/testkit';
import type { PartClass, PartsFile } from '../schema/parts';
import type { Intake } from './intake';
import { kindsOf, type Kind } from './kinds';
import { nameWords } from './names';
import { isFastenerRow, slotOf, suggestOrder } from './order';

const { parts, kinds } = standinModel();
const kind = (cad: string): Kind => {
  const found = kinds.find((each) => each.cad === cad && each.inside === null);
  if (!found) throw new Error(`no kind ${cad}`);
  return found;
};
const fake = (words: string[], layer: number, partClass: PartClass = 'other'): Kind => ({ id: 'k:fake', level: 'part', cad: 'FAKE', pn: null, names: [words], class: partClass, pieces: ['x'], partsOf: [[0]], inst: [null], inside: null, layer, shape: 'g0' });

describe('slotOf', () => {
  it.each([
    // The worked rows of the rule.
    ['Drive cage', null, 5], // cage is the last of its words with a slot
    ['Side bracket for the GPU board', null, 6], // gpu
    ['Fan wall', null, 7], // fan
    ['GPU power cable', null, 9], // a cable, whatever else it says
    ['Air cover', null, 8], // "cover" alone places nothing
    ['Mainboard post', null, 2], // mainboard
    ['Rack rail', null, 8], // no slot word, and no part yet
    // The rest of the table, one word each.
    ['Case', null, 1],
    ['Chassis', null, 1],
    ['Mainboard', null, 2],
    ['Processor', null, 3],
    ['CPU heat sink', null, 3],
    ['Thermal paste', null, 3],
    ['Memory module', null, 4],
    ['Riser', null, 5],
    ['Drive backplane', null, 5],
    ['GPU module', null, 6],
    ['Graphics accelerator', null, 6],
    ['Drive', null, 7],
    ['Power supply', null, 7],
    ['Fan', null, 7],
    ['Front panel', null, 8],
    ['Fan harness', null, 9], // "harness" is a cable
    ['Power cord', null, 9],
    ['Lid', null, 10],
    ['Top cover', null, 10],
    ['Top panel', null, 10],
  ] as [string, null, number][])('"%s" goes in slot %s', (name, _kind, slot) => {
    expect(slotOf(nameWords(name), null)).toBe(slot);
  });

  it('a row with no slot word takes the slot of the last such word of its part\'s CAD name', () => {
    expect(slotOf(nameWords('Rack rail'), kind('RAIL-BRACKET'))).toBe(5); // bracket
    expect(slotOf(nameWords('Network card'), kind('MCX623106AN-CDAT_NIC-CARD'))).toBe(8); // "network card" has none
    expect(slotOf(nameWords('Front panel'), kind('MCP-210-41808-0B_FRONT-BEZEL'))).toBe(8);
    expect(slotOf(nameWords('The big tray'), kind('CHASSIS-TUB'))).toBe(1); // tub
    // Its own words come first.
    expect(slotOf(nameWords('Fan wall'), kind('FAN-CAGE'))).toBe(7);
  });

  it('else from what kind of part it is: a cable is a cable, and a part that never moves in the blow-up is the chassis', () => {
    expect(slotOf(nameWords('Loom'), fake(['loom'], 3, 'cable'))).toBe(9);
    expect(slotOf(nameWords('Base'), fake(['base'], 0))).toBe(1);
    expect(slotOf(nameWords('Base'), fake(['base'], 2))).toBe(8);
  });

  it('a fastener is told by its own last word, or by the part it was matched to', () => {
    expect(isFastenerRow(nameWords('Screw M3 x 4 mm'), null)).toBe(true);
    expect(isFastenerRow(nameWords('Mainboard post'), null)).toBe(false);
    expect(isFastenerRow(nameWords('Mainboard post'), kind('STANDOFF-M3X8'))).toBe(true);
  });
});

describe('suggestOrder on the clean parts list', () => {
  let draft: DraftFile;
  let intake: Intake;
  beforeAll(async () => {
    ({ draft, intake } = await draftOfFixture('bom-clean.xlsx'));
  });
  const name = (key: string): string => draft.rows.find((row) => row.key === key)?.name ?? '';

  it('gives the order that was typed by hand from the rule, before this code existed', () => {
    const typedByHand = jsonOf(resolve(expectedDir, 'bom-clean.order.json')) as { fitted: string[]; steps: { slot: number; row: string }[] };
    const order = suggestOrder(draft.rows, kinds);
    expect(order.fitted.map(name)).toEqual(typedByHand.fitted);
    expect(order.steps.map((step) => ({ slot: step.slot, row: step.rows.map(name).join(' + ') }))).toEqual(typedByHand.steps.map((step) => ({ slot: step.slot, row: step.row })));
    // The draft is exactly that suggestion.
    expect(draft.fitted).toEqual(order.fitted);
    expect(draft.steps.map((step) => step.rows)).toEqual(order.steps.map((step) => step.rows));
    // Every row of the file is somewhere, once.
    expect([...order.fitted, ...order.steps.flatMap((step) => step.rows)].sort()).toEqual(intake.lines.map((line) => line.key).sort());
  });

  it('produces nothing but rows and their order: no instruction, section, text, tool, torque, callout or check', () => {
    const order = suggestOrder(draft.rows, kinds);
    expect(Object.keys(order).sort()).toEqual(['fitted', 'steps']);
    for (const step of order.steps) expect(Object.keys(step).sort()).toEqual(['rows', 'slot']);
    for (const step of draft.steps) {
      expect(step).toMatchObject({ origin: 'suggested', confirmed: false, title: '', from: null, at: [], before: [], tools: [], torque: [], checks: [] });
      expect('section' in step || 'text' in step || 'way' in step).toBe(false);
    }
    expect(draft.fittedConfirmed).toBe(false);
    expect(Object.keys(draft.tools)).toEqual([]);
    expect(Object.keys(draft.callouts)).toEqual([]);
    expect(draft.title).toBe('');
  });

  it('with no blow-up data there are no peel layers: inside a slot the order of the file holds', async () => {
    const bare: PartsFile = { ...parts, parts: parts.parts.map(({ explode: _explode, ...part }) => part) };
    const bareIntake = await intakeOfFile(resolve(fixturesDir, 'bom-clean.xlsx'), 'bom-clean.xlsx', kindsOf(bare));
    const plain = newDraft(bareIntake, bare, { ...SEED, name: 'bom-clean.xlsx' });
    const order = suggestOrder(plain.rows, kindsOf(bare));
    const place = new Map(bareIntake.lines.map((line, at) => [line.key, at]));
    for (let slot = 2; slot <= 10; slot++) {
      const inSlot = order.steps.filter((step) => step.slot === slot).map((step) => place.get(step.rows[0] ?? '') ?? -1);
      // (Slot 3 has its own order: processor, heatsink, paste.)
      if (slot !== 3) expect(inSlot, `slot ${slot}`).toEqual([...inSlot].sort((a, b) => a - b));
    }
    const rowName = (key: string): string => plain.rows.find((row) => row.key === key)?.name ?? '';
    expect(order.steps.filter((step) => step.slot === 7).map((step) => rowName(step.rows[0] ?? ''))).toEqual(['Power board', 'Drive board', 'Fan wall', 'Fan', 'Drive', 'Power supply']);
    expect(order.steps.filter((step) => step.slot === 3).map((step) => rowName(step.rows[0] ?? ''))).toEqual(['Processor', 'Heatsink', 'Thermal paste']);
  });
});
