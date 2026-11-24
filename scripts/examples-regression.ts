// Runs every examples/interp/*.c to the end with the interpreter, with no UI,
// and compares exit value, status, leak count and error to examples/interp/<name>.expected.json.
// A missing expected file is created from this run and reported.
// Usage: node scripts/examples-regression.ts
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { leakedBlocks, runLog } from '../src/interp/interpreter.ts';
import { parseProgram } from '../src/interp/parser.ts';

const DIR = join(import.meta.dirname, '..', 'examples', 'interp');

interface Observed {
  status: string;
  exitValue: number | null;
  leakCount: number;
  steps: number;
  error: string | null;
}

function observe(source: string): Observed {
  const parsed = parseProgram(source);
  if (!parsed.ok) {
    return {
      status: 'parse-error',
      exitValue: null,
      leakCount: 0,
      steps: 0,
      error: `line ${parsed.error.line}: ${parsed.error.message}`,
    };
  }
  const log = runLog(parsed.value);
  const last = log[log.length - 1];
  return {
    status: last.status,
    exitValue: last.returnValue,
    leakCount: leakedBlocks(last).length,
    steps: log.length - 1,
    error: last.error ? `line ${last.error.line}: ${last.error.message}` : null,
  };
}

const files = readdirSync(DIR)
  .filter((name) => name.endsWith('.c'))
  .sort();
let failed = 0;
let created = 0;

for (const file of files) {
  const actual = observe(readFileSync(join(DIR, file), 'utf8'));
  const expectedPath = join(DIR, file.replace(/\.c$/, '.expected.json'));
  if (!existsSync(expectedPath)) {
    writeFileSync(expectedPath, `${JSON.stringify(actual, null, 2)}\n`);
    created += 1;
    console.log(`CREATED ${file}: no expected file, wrote one from this run. Review it.`);
    console.log(`  ${JSON.stringify(actual)}`);
    continue;
  }
  const expected: unknown = JSON.parse(readFileSync(expectedPath, 'utf8'));
  const diffs = (Object.keys(actual) as (keyof Observed)[]).filter(
    (key) => JSON.stringify((expected as Record<string, unknown>)[key]) !== JSON.stringify(actual[key]),
  );
  if (diffs.length === 0) {
    console.log(`PASS ${file}`);
  } else {
    failed += 1;
    console.error(`FAIL ${file}`);
    for (const key of diffs) {
      console.error(
        `  ${key}: expected ${JSON.stringify((expected as Record<string, unknown>)[key])}, got ${JSON.stringify(actual[key])}`,
      );
    }
  }
}

console.log(`\n${files.length} examples, ${failed} failed, ${created} expected files created`);
process.exit(failed > 0 ? 1 : 0);
