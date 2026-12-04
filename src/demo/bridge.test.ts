import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bridgeRunner, sendLiveLldbCommand, startLiveLldb, stopLiveLldb } from './trace.ts';
import { DEMO_SOURCE, INSTALL_NOTICE } from './source.ts';
import type { NativeRunRequest } from '../state/native/protocol.ts';

const request = (text: string): NativeRunRequest => ({ main: { path: 'main.c', text }, files: [], stdin: '' });
const fixed = DEMO_SOURCE.replace('  coins = charge', '  free(cache);\n  coins = charge');
const loop = fixed.replace('  return coins;', '  while (coins < 9) { coins = coins + 1; }\n  return coins;');

test('recorded program models call, branch, heap and supported fixes', async () => {
  for (const [source, exit, kinds] of [
    [DEMO_SOURCE, 7, ['alloc']],
    [fixed, 7, ['alloc', 'free']],
    [loop, 9, ['alloc', 'free']],
    [DEMO_SOURCE.replace('  return coins;', '  free(cache);\n  return coins;'), 7, ['alloc', 'free']],
  ] as const) {
    const result = await bridgeRunner.run(request(source));
    assert.equal(result.ok, true);
    if (!result.ok) continue;
    assert.equal(result.end.exitCode, exit);
    assert.deepEqual(result.steps.flatMap(step => step.heap.map(event => event.kind)), kinds);
    assert.equal(result.steps.find(step => step.heap.some(event => event.kind === 'alloc'))?.heap[0].size, 16);
    assert.equal(result.steps.find(step => step.frames.at(-1)?.fn === 'charge')?.frames.at(-1)?.vars.n.num, 1);
    assert.equal(result.steps.at(-1)?.frames[0].vars.coins.num, exit);
  }
});

test('whitespace and comments are accepted but arbitrary edits are rejected', async () => {
  const accepted = loop.replace('int coins = 1;', 'int /* initial */ coins = 1;\n\n');
  assert.equal((await bridgeRunner.run(request(accepted))).ok, true);
  for (const source of [DEMO_SOURCE.replace('coins += 4', 'coins += 5'), fixed.replace('free(cache);', 'free(cache); free(cache);'), DEMO_SOURCE + '\nint other;']) {
    const result = await bridgeRunner.run(request(source));
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.message, new RegExp(INSTALL_NOTICE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
});

test('live stepping preserves heap events, honors breakpoints and supports reentry', async () => {
  const start = await startLiveLldb(request(loop));
  assert.equal(start.ok, true);
  if (!start.ok) return;
  const id = start.sessionId;
  const returnLine = loop.slice(0, loop.indexOf('return coins;')).split('\n').length;
  await sendLiveLldbCommand(id, { kind: 'breakpoints', breakpoints: { 'main.c': [returnLine] } });
  const paused = await sendLiveLldbCommand(id, { kind: 'step', mode: 'continue' });
  assert.equal(paused.ok, true);
  if (!paused.ok) return;
  assert.equal(paused.end, null);
  assert.equal(paused.steps.at(-1)?.frames.at(-1)?.line, returnLine);
  assert.equal(paused.steps.at(-1)?.frames[0].vars.coins.num, 9);
  assert.deepEqual(paused.steps.flatMap(step => step.heap.map(event => event.kind)), ['alloc', 'free']);
  assert.ok(paused.steps.some(step => step.frames.at(-1)?.fn === 'charge'));
  const end = await sendLiveLldbCommand(id, { kind: 'step', mode: 'continue' });
  assert.equal(end.ok && end.end?.exitCode, 9);
  const again = await startLiveLldb(request(loop), { target: { file: 'main.c', line: returnLine, hitCount: 1 } });
  assert.equal(again.ok, true);
  if (again.ok) {
    assert.equal(again.steps.at(-1)?.frames[0].vars.coins.num, 9);
    await stopLiveLldb(again.sessionId);
  }
});

test('step over, step in, until, and read-only expressions navigate a recording', async () => {
  const start = await startLiveLldb(request(loop));
  assert.equal(start.ok, true);
  if (!start.ok) return;
  const id = start.sessionId;
  const call = loop.slice(0, loop.indexOf('coins = charge')).split('\n').length;
  const until = await sendLiveLldbCommand(id, { kind: 'until', line: call });
  assert.equal(until.ok && until.steps.at(-1)?.frames[0].line, call);
  const into = await sendLiveLldbCommand(id, { kind: 'step', mode: 'in' });
  assert.equal(into.ok && into.steps.at(-1)?.frames.at(-1)?.fn, 'charge');
  const expr = await sendLiveLldbCommand(id, { kind: 'expr', expression: 'n' });
  assert.equal(expr.ok && expr.reply, '1');
  assert.equal((await sendLiveLldbCommand(id, { kind: 'expr', expression: 'n = 6' })).ok, false);
  const out = await sendLiveLldbCommand(id, { kind: 'step', mode: 'out' });
  assert.equal(out.ok && out.steps.at(-1)?.frames[0].vars.coins.num, 3);
  const over = await sendLiveLldbCommand(id, { kind: 'step', mode: 'over' });
  assert.equal(over.ok && over.steps.at(-1)?.frames.length, 1);
  await stopLiveLldb(id);
});
