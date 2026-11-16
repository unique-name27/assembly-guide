// Writes the expectation files of the instruction fixtures:
//
//   npm run fixtures:expected
//
// For each generated input of fixtures/standin-4u/instructions it writes, into expected/:
//   <name>.questions.json   what the tool asks before any decision
//   <name>.decisions.json   what an author presses (the scripts of src/author/fixtureDecisions.ts)
//   <name>.guide.json       the guide that is then built
// The work is done by src/author/fixtures.test.ts, run by vitest with M5_WRITE_EXPECTED=1, because
// a node script cannot import the TypeScript. Run by hand, never by the tests; read the files it
// changes before keeping them. (expected/bom-clean.order.json is typed by hand and never written here.)
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const vitest = resolve(root, 'node_modules', 'vitest', 'vitest.mjs');
const run = spawnSync(process.execPath, [vitest, 'run', 'src/author/fixtures.test.ts', '--no-file-parallelism'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, M5_WRITE_EXPECTED: '1' },
});
process.exit(run.status ?? 1);
