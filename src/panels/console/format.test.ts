import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EXAMPLE_SOURCE } from '../../example-program.ts';
import { parseProgram } from '../../interp/parser.ts';
import { runLog } from '../../interp/interpreter.ts';
import { formatError, formatExit, formatLeakWarning } from './format.ts';

test('console formatters report exit, leaks, and runtime errors', () => {
  const parsed = parseProgram(EXAMPLE_SOURCE);
  assert.ok(parsed.ok);
  const log = runLog(parsed.value);
  const running = log[10];
  const ended = log[log.length - 1];

  assert.equal(formatExit(running), null);
  assert.equal(formatExit(ended), 'Program exited with value 4');

  const warn = formatLeakWarning(ended.heap);
  assert.ok(warn?.startsWith('1 block(s) were never freed:'));

  const err = formatError({ line: 12, message: 'Division by zero' });
  assert.deepEqual(err, { kind: 'Runtime error', line: 12, detail: 'Division by zero' });
});
