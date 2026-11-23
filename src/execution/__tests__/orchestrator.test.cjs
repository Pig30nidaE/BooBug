const test = require('node:test');
const assert = require('node:assert/strict');
const { PassThrough } = require('node:stream');
const { createOrchestrator } = require('../orchestrator.cjs');
const { startServer } = require('../main.cjs');
const { createRoomStateEngine } = require('../../room-state.cjs');

const ROOT = '/proj';
const room = (fn) => ROOT + '/main.c::' + fn;
const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));

/** Fake model: answers every ASK id. `returns` tells which version of the code it saw. */
function fakeModel({ delay = 0 } = {}) {
  const asked = [];
  return {
    asked,
    async complete({ blocks }) {
      const q = blocks.at(-1).text;
      const fn = /^FUNCTION: (\S+)/m.exec(q)[1];
      const ask = JSON.parse(/^ASK: (.*)$/m.exec(q)[1]);
      const source = blocks.find((b) => b.text.startsWith('FUNCTION SOURCE')).text;
      asked.push(fn);
      if (delay) await tick(delay);
      const version = /return 2/.test(source) ? 'v2' : 'v1';
      const states = Object.fromEntries(ask.map((id) => [id, { vars: { x: '1' }, heap: [], note: fn }]));
      return JSON.stringify({ summary: { returns: version, params: [], effects: [], mayReturnNull: false }, states, wake: fn === 'c' ? 'never called' : null });
    },
  };
}

function harness({ model = fakeModel(), concurrency = 2, engine } = {}) {
  const out = [];
  const orc = createOrchestrator({
    send: (m) => out.push(m),
    makeEngine: async () => engine ?? createRoomStateEngine({ model }),
    concurrency,
  });
  const views = (fn) => out.filter((m) => m.type === 'room.view' && (!fn || m.payload.room === room(fn)));
  return { orc, out, model, views };
}

const THREE = 'int a(void)\n{\n\treturn 1;\n}\nint b(void)\n{\n\treturn 1;\n}\nint c(void)\n{\n\treturn 1;\n}\n';
const open = (text, revision = 'r1', extra = {}) => ({
  v: 1, type: 'project.open', id: 'open-1', revision,
  payload: { root: ROOT, files: [{ path: 'main.c', text }], input: '', settings: {}, ...extra },
});

test('project.open sends a code-only view per room, then an inferred view per room', async () => {
  const h = harness();
  await h.orc.handle(open(THREE));
  await h.orc.idle();
  const types = h.out.map((m) => m.type);
  assert.deepEqual(types.slice(0, 4), ['room.view', 'room.view', 'room.view', 'run.status']);
  assert.deepEqual(h.out.filter((m) => m.type === 'run.status').map((m) => m.payload.phase), ['inferring', 'idle']);
  const last = h.views('a').at(-1).payload;
  assert.equal(last.kind, 'sleeping');
  assert.equal(last.verification.status, 'pending');
  assert.deepEqual(last.statements[0].vars.x, { text: '1', source: 'estimated', check: 'pending' });
  assert.deepEqual(last.statements[0].location, { file: 'main.c', fn: 'a', stmt: { hash: last.statements[0].location.stmt.hash, path: '0', ordinal: 0 } });
  assert.equal(h.views('c').at(-1).payload.wake.hint, 'never called');
  assert.ok(h.out.every((m) => m.v === 1 && m.revision === 'r1'));
});

test('the room the player is in is inferred first', async () => {
  const h = harness({ model: fakeModel({ delay: 20 }), concurrency: 1 });
  await h.orc.handle(open(THREE));
  await h.orc.handle({ v: 1, type: 'room.entered', id: 'e', revision: 'r1', payload: { room: room('c') } });
  await h.orc.idle();
  // a was already running; c jumps ahead of b.
  assert.deepEqual(h.model.asked, ['a', 'c', 'b']);
});

test('a message for an older revision is ignored', async () => {
  const h = harness({ model: fakeModel({ delay: 20 }), concurrency: 1 });
  await h.orc.handle(open(THREE));
  await h.orc.handle({ v: 1, type: 'room.entered', id: 'e', revision: 'old', payload: { room: room('c') } });
  await h.orc.idle();
  assert.deepEqual(h.model.asked, ['a', 'b', 'c']);
});

test('code.changed marks the edited room pending, resends it, and leaves the others alone', async () => {
  const h = harness();
  await h.orc.handle(open(THREE));
  await h.orc.idle();
  const before = h.out.length;
  const edited = THREE.replace('int b(void)\n{\n\treturn 1;', 'int b(void)\n{\n\treturn 2;');
  await h.orc.handle({ v: 1, type: 'code.changed', id: 'c1', revision: 'r2', payload: { files: [{ path: 'main.c', text: edited }] } });
  await h.orc.idle();
  const after = h.out.slice(before);
  assert.deepEqual(after.filter((m) => m.type === 'room.pending').map((m) => m.payload), [{ room: room('b'), reason: 'edited' }]);
  const resent = after.filter((m) => m.type === 'room.view').map((m) => m.payload.room);
  assert.deepEqual(resent, [room('b')]);
  assert.equal(h.views('b').at(-1).payload.summary.returns, 'v2');
  assert.equal(h.views('b').at(-1).revision, 'r2');
});

test('a result for code that changed meanwhile is dropped', async () => {
  const h = harness({ model: fakeModel({ delay: 30 }), concurrency: 3 });
  const one = 'int f(void)\n{\n\treturn 1;\n}\n';
  await h.orc.handle(open(one));
  await tick(5); // f is being inferred for r1
  await h.orc.handle({ v: 1, type: 'code.changed', id: 'c1', revision: 'r2', payload: { files: [{ path: 'main.c', text: one.replace('return 1', 'return 2') }] } });
  await h.orc.idle();
  const inferred = h.views('f').filter((m) => m.payload.summary);
  assert.ok(inferred.length >= 1);
  assert.ok(inferred.every((m) => m.payload.summary.returns === 'v2'), 'no view from the old code');
});

test('without a model the rooms still get code-only views and a notice explains why', async () => {
  const out = [];
  const orc = createOrchestrator({ send: (m) => out.push(m), makeEngine: async () => ({ error: 'kiro-cli is not logged in.' }) });
  await orc.handle(open(THREE));
  await orc.idle();
  assert.deepEqual(out.filter((m) => m.type === 'run.notice').map((m) => m.payload.text), ['kiro-cli is not logged in.']);
  assert.equal(out.filter((m) => m.type === 'room.view').length, 3);
  assert.ok(out.filter((m) => m.type === 'room.view').every((m) => !m.payload.summary));
});

test('files outside the project root are ignored', async () => {
  const h = harness();
  await h.orc.handle({ ...open(THREE), payload: { root: ROOT, files: [{ path: 'main.c', text: THREE }, { path: '../etc/x.c', text: 'int x(void)\n{\n}\n' }], settings: {} } });
  await h.orc.idle();
  assert.ok(!h.out.some((m) => m.type === 'room.view' && m.payload.room.includes('x.c')));
});

test('the process speaks JSON Lines: one envelope per line each way', async () => {
  const input = new PassThrough(), output = new PassThrough();
  let text = '';
  output.on('data', (d) => (text += d));
  const server = startServer({ input, output, makeEngine: async () => createRoomStateEngine({ model: fakeModel() }) });
  input.write('not json\n');
  input.write(JSON.stringify(open('int f(void)\n{\n\treturn 1;\n}\n')) + '\n');
  input.end();
  await server.closed;
  await server.settled();
  await server.orchestrator.idle();
  const lines = text.trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(lines[0].type, 'run.notice');
  assert.match(lines[0].payload.text, /not valid JSON/);
  assert.ok(lines.some((m) => m.type === 'room.view' && m.payload.summary?.returns === 'v1'));
});
