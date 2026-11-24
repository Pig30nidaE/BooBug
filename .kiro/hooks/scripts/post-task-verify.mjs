#!/usr/bin/env node
// Runs after a spec task: type check, unit tests, build, in order.
// Stops at the first failure and prints which step failed.
import { spawnSync } from 'node:child_process';

const STEPS = [
  ['type check', ['typecheck']],
  ['unit tests', ['test']],
  ['build', ['build']],
];

for (const [label, args] of STEPS) {
  console.log(`\n> ${label}: pnpm ${args.join(' ')}`);
  const result = spawnSync('pnpm', args, { stdio: 'inherit' });
  if (result.status !== 0) {
    console.error(`\nFAILED at step "${label}" (pnpm ${args.join(' ')}), exit ${result.status}`);
    process.exit(1);
  }
}
console.log('\nAll steps passed: type check, unit tests, build');
