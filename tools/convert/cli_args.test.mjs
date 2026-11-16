import { describe, expect, it } from 'vitest';
import { parseArgs } from './cli_args.mjs';

const OPTIONS = ['id', 'out', 'max-seconds', 'up', 'front'];

describe('parseArgs', () => {
  it('accepts option values that start with a dash or plus', () => {
    const { positionals, options } = parseArgs(['model.step', '--id', 'demo', '--up', '+Y', '--front', '-Y'], OPTIONS);
    expect(positionals).toEqual(['model.step']);
    expect(options).toEqual({ id: 'demo', up: '+Y', front: '-Y' });
  });

  it('accepts --name=value and positionals in any position', () => {
    const { positionals, options } = parseArgs(['--max-seconds=30', 'a.step', '--front=-X'], OPTIONS);
    expect(positionals).toEqual(['a.step']);
    expect(options).toEqual({ 'max-seconds': '30', front: '-X' });
  });

  it('takes a flag that stands alone without eating the argument after it', () => {
    const { positionals, options } = parseArgs(['--strict', 'bundle', '--parts', '9'], ['parts'], ['strict']);
    expect(positionals).toEqual(['bundle']);
    expect(options).toEqual({ strict: true, parts: '9' });
    expect(parseArgs(['bundle'], ['parts'], ['strict']).options.strict).toBe(undefined);
    expect(() => parseArgs(['--strict=yes'], ['parts'], ['strict'])).toThrow('Option --strict does not take a value');
    expect(() => parseArgs(['--strict'], ['parts'])).toThrow('Unknown option --strict');
  });

  it('rejects unknown options and missing values', () => {
    expect(() => parseArgs(['--colour', 'red'], OPTIONS)).toThrow('Unknown option --colour');
    expect(() => parseArgs(['a.step', '--id'], OPTIONS)).toThrow('Option --id needs a value');
  });
});
