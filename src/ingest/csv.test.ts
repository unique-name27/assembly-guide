// The project's own reader of delimited text: nothing is changed on the way in.
import { describe, expect, it } from 'vitest';
import { csvToGrid, decodeText, sniffDelimiter } from './csv';

const texts = (text: string, delimiter?: ',' | ';' | '\t') => csvToGrid(text, delimiter).cells.map((row) => row.map((cell) => cell.text));

describe('csvToGrid', () => {
  it('reads plain cells, and trims them', () => {
    expect(texts('Step,Part name,Quantity\n1, Mainboard ,1\n')).toEqual([
      ['Step', 'Part name', 'Quantity'],
      ['1', 'Mainboard', '1'],
    ]);
  });

  it('reads a quoted cell with the delimiter inside', () => {
    expect(texts('Tool\n"Phillips screwdriver, size 1, with a torque setting"\n')).toEqual([['Tool'], ['Phillips screwdriver, size 1, with a torque setting']]);
  });

  it('reads a doubled quote as one quote', () => {
    expect(texts('Label\n"The plug marked ""PWR 1"", rear edge"\n')).toEqual([['Label'], ['The plug marked "PWR 1", rear edge']]);
  });

  it('keeps a line break inside a quoted cell, and counts the record as one row', () => {
    const grid = csvToGrid('Step,Check\n1,"First check.\nSecond check."\n2,Third\n');
    expect(grid.cells.map((row) => row.map((cell) => cell.text))).toEqual([
      ['Step', 'Check'],
      ['1', 'First check.\nSecond check.'],
      ['2', 'Third'],
    ]);
    expect(grid.firstRow).toBe(1);
  });

  it('reads Windows line ends, and a last line with no line end', () => {
    expect(texts('a,b\r\n1,2\r\n3,4')).toEqual([
      ['a', 'b'],
      ['1', '2'],
      ['3', '4'],
    ]);
  });

  it('reads semicolons and tabs, found by themselves', () => {
    expect(sniffDelimiter('Item;Part number;Qty\n1;MS-0304-ZN;42\n2;FAN-0218L4;6\n')).toBe(';');
    expect(texts('Item;Part number;Qty\n1;MS-0304-ZN;42\n')).toEqual([
      ['Item', 'Part number', 'Qty'],
      ['1', 'MS-0304-ZN', '42'],
    ]);
    expect(sniffDelimiter('Item\tPart number\tQty\n1\tMS-0304-ZN\t42\n')).toBe('\t');
    expect(texts('Item\tPart number\tQty\n1\tMS-0304-ZN\t42\n')).toEqual([
      ['Item', 'Part number', 'Qty'],
      ['1', 'MS-0304-ZN', '42'],
    ]);
    // A comma inside semicolon-separated cells is part of the cell.
    expect(texts('Name;Qty\nPhillips screwdriver, size 1;1\n')).toEqual([
      ['Name', 'Qty'],
      ['Phillips screwdriver, size 1', '1'],
    ]);
  });

  it('keeps 0304, 1-2, 1E10 and a long number exactly as written: every cell is text', () => {
    const grid = csvToGrid('Part number,Quantity,Other\n0304,1-2,1E10\n900210100040,007,3/4\n');
    expect(grid.cells.slice(1).map((row) => row.map((cell) => [cell.text, cell.type]))).toEqual([
      [['0304', 'text'], ['1-2', 'text'], ['1E10', 'text']],
      [['900210100040', 'text'], ['007', 'text'], ['3/4', 'text']],
    ]);
  });

  it('keeps empty rows in the middle (so row numbers stay true) and drops them at the end', () => {
    const grid = csvToGrid('a,b\n\n1,2\n\n\n');
    expect(grid.cells.map((row) => row.map((cell) => cell.text))).toEqual([
      ['a', 'b'],
      ['', ''],
      ['1', '2'],
    ]);
    expect(grid.cells[1]?.[0]?.type).toBe('empty');
  });

  it('makes every row as wide as the widest', () => {
    expect(texts('a,b,c\n1\n')).toEqual([
      ['a', 'b', 'c'],
      ['1', '', ''],
    ]);
  });

  it('drops a byte-order mark left in the text', () => {
    expect(texts('﻿Step,Qty\n1,2\n')[0]).toEqual(['Step', 'Qty']);
  });
});

describe('decodeText', () => {
  const utf8 = new TextEncoder().encode('Torque 0.6 N·m – done');

  it('reads UTF-8, with and without a byte-order mark', () => {
    expect(decodeText(utf8)).toEqual({ text: 'Torque 0.6 N·m – done', encoding: 'utf-8' });
    expect(decodeText(Uint8Array.from([0xef, 0xbb, 0xbf, ...utf8]))).toEqual({ text: 'Torque 0.6 N·m – done', encoding: 'utf-8' });
  });

  it('reads UTF-16, little and big end first, with a byte-order mark and without', () => {
    const text = 'Step,Qty\n1,2\n';
    const le: number[] = [];
    const be: number[] = [];
    for (const char of text) {
      const code = char.charCodeAt(0);
      le.push(code & 0xff, code >> 8);
      be.push(code >> 8, code & 0xff);
    }
    expect(decodeText(Uint8Array.from([0xff, 0xfe, ...le]))).toEqual({ text, encoding: 'utf-16le' });
    expect(decodeText(Uint8Array.from([0xfe, 0xff, ...be]))).toEqual({ text, encoding: 'utf-16be' });
    expect(decodeText(Uint8Array.from(le))).toEqual({ text, encoding: 'utf-16le' });
    expect(decodeText(Uint8Array.from(be))).toEqual({ text, encoding: 'utf-16be' });
  });

  it('reads Windows-1252 when the bytes are not UTF-8: an en dash is byte 0x96 there', () => {
    const bytes = Uint8Array.from([...'Power cord 2 m '].map((char) => char.charCodeAt(0)).concat([0x96], [...' C19'].map((char) => char.charCodeAt(0))));
    expect(decodeText(bytes)).toEqual({ text: 'Power cord 2 m – C19', encoding: 'windows-1252' });
  });
});
