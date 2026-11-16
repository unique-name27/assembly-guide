// Minimal command-line parsing for the convert tools. Node's util.parseArgs rejects option values
// that start with a dash, and "--front -Y" is a value people need to type.

/**
 * @param {string[]} argv            arguments after the script name
 * @param {string[]} valueOptions    option names (without "--") that take a value
 * @param {string[]} [flagOptions]   option names that stand alone, such as "--strict"; they come back as true
 * @returns {{ positionals: string[], options: Record<string, string | true> }}
 */
export function parseArgs(argv, valueOptions, flagOptions = []) {
  const positionals = [];
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) {
      positionals.push(arg);
      continue;
    }
    const eq = arg.indexOf('=');
    const name = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
    if (flagOptions.includes(name)) {
      if (eq !== -1) throw new Error(`Option --${name} does not take a value`);
      options[name] = true;
      continue;
    }
    if (!valueOptions.includes(name)) throw new Error(`Unknown option --${name}`);
    const value = eq === -1 ? argv[++i] : arg.slice(eq + 1);
    if (value === undefined) throw new Error(`Option --${name} needs a value`);
    options[name] = value;
  }
  return { positionals, options };
}
