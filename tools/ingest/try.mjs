// Tries one instruction file against one converted model, before any screen exists:
//
//   npm run ingest:try -- <file> <guide id> [--private]
//
// It prints, per row of the file: the place, the words, the rule that matched, how sure the match
// is, the first three candidates with their scores, and how "which ones" ended. `--private` reads
// the model from guides-private/<id>/ instead of public/guides/<id>/.
//
// Nothing is written and nothing leaves this PC. The work is done by src/ingest/try.test.ts, run
// by vitest, because a node script cannot import the TypeScript.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const isPrivate = args.includes('--private');
const [file, guideId] = args.filter((arg) => !arg.startsWith('--'));

if (!file || !guideId) {
  console.error('Say which file and which model:  npm run ingest:try -- <file> <guide id> [--private]');
  process.exit(2);
}
const path = resolve(process.cwd(), file);
if (!existsSync(path)) {
  console.error(`There is no file at ${path}.`);
  process.exit(2);
}

const vitest = resolve(root, 'node_modules', 'vitest', 'vitest.mjs');
const run = spawnSync(process.execPath, [vitest, 'run', 'src/ingest/try.test.ts', '--no-file-parallelism', '--reporter=dot'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, INGEST_TRY_FILE: path, INGEST_TRY_GUIDE: guideId, INGEST_TRY_PRIVATE: isPrivate ? '1' : '0' },
});
process.exit(run.status ?? 1);
