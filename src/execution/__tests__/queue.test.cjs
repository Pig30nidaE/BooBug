const test = require('node:test');
const assert = require('node:assert/strict');
const { createQueue } = require('../queue.cjs');

const tick = () => new Promise((r) => setTimeout(r, 5));

test('lower priority numbers run first, equal priorities in the order added', async () => {
  const ran = [];
  const q = createQueue({ concurrency: 1 });
  // The first job starts at once; the rest wait and are sorted.
  q.add('a', 3, async () => ran.push('a'));
  q.add('b', 3, async () => ran.push('b'));
  q.add('c', 0, async () => ran.push('c'));
  q.add('d', 3, async () => ran.push('d'));
  await q.idle();
  assert.deepEqual(ran, ['a', 'c', 'b', 'd']);
});

test('the same waiting key is kept once with the higher priority and the latest run', async () => {
  const ran = [];
  const q = createQueue({ concurrency: 1 });
  q.add('first', 3, async () => { await tick(); ran.push('first'); });
  q.add('x', 3, async () => ran.push('x-old'));
  q.add('y', 2, async () => ran.push('y'));
  q.add('x', 0, async () => ran.push('x-new'));
  await q.idle();
  assert.deepEqual(ran, ['first', 'x-new', 'y']);
});

test('a running key can be queued again and runs twice', async () => {
  let runs = 0;
  const q = createQueue({ concurrency: 2 });
  q.add('k', 3, async () => { runs++; await tick(); });
  q.add('k', 3, async () => { runs++; });
  await q.idle();
  assert.equal(runs, 2);
});

test('prioritize and cancel change waiting jobs only', async () => {
  const ran = [];
  const q = createQueue({ concurrency: 1 });
  q.add('busy', 0, async () => { await tick(); ran.push('busy'); });
  q.add('a', 3, async () => ran.push('a'), { origin: 'open-1' });
  q.add('b', 3, async () => ran.push('b'), { origin: 'open-2' });
  q.add('c', 3, async () => ran.push('c'), { origin: 'open-1' });
  q.prioritize('c', 0);
  q.cancel((meta) => meta.origin === 'open-2');
  await q.idle();
  assert.deepEqual(ran, ['busy', 'c', 'a']);
});

test('no more than `concurrency` jobs run at once', async () => {
  let now = 0, peak = 0;
  const q = createQueue({ concurrency: 2 });
  for (let i = 0; i < 6; i++)
    q.add('j' + i, 3, async () => { peak = Math.max(peak, ++now); await tick(); now--; });
  await q.idle();
  assert.equal(peak, 2);
});

test('busy and idle are reported once per change; errors go to onError and the queue goes on', async () => {
  const events = [];
  const q = createQueue({
    concurrency: 1,
    onBusy: () => events.push('busy'),
    onIdle: () => events.push('idle'),
    onError: (e, meta) => events.push('error:' + e.message + ':' + meta.room),
  });
  q.add('a', 3, async () => { throw Error('boom'); }, { room: 'r1' });
  q.add('b', 3, async () => events.push('b'));
  await q.idle();
  assert.deepEqual(events, ['busy', 'error:boom:r1', 'b', 'idle']);
});
