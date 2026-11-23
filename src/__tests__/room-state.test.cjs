const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRoomStateEngine } = require('../room-state.cjs');
const { createFileStore } = require('../execution/cache.cjs');

const FILE = '/p/main.c';
const room = (fn) => FILE + '::' + fn;
const SUMMARY = { returns: 'int', params: [], effects: [], mayReturnNull: false };

/** Fake provider: answers every ASK id and records what it was asked. */
function fakeModel(summaryFor = () => SUMMARY) {
  const asked = [];
  return {
    asked,
    async complete({ blocks }) {
      const q = blocks.at(-1).text;
      const fn = /^FUNCTION: (\S+)/m.exec(q)[1];
      const ask = JSON.parse(/^ASK: (.*)$/m.exec(q)[1]);
      const known = /^KNOWN: (.*)$/m.exec(q);
      const previous = /^PREVIOUS SUMMARY: (.*)$/m.exec(q);
      asked.push({ fn, ask, known: known ? Object.keys(JSON.parse(known[1])) : [], previous: !!previous, blocks, workspace: arguments[0].workspace });
      const states = Object.fromEntries(ask.map((id) => [id, { vars: { at: id }, heap: [] }]));
      return '```json\n' + JSON.stringify({ summary: summaryFor(fn, blocks), states }) + '\n```';
    },
  };
}

const BASE = `#define LIMIT 3
typedef struct item { int v; } item_t;
static int total = 0;

static int bump(int x)
{
	total += x;
	return total;
}

int main(void)
{
	item_t it = { 1 };
	int r = bump(it.v);
	for (int i = 0; i < LIMIT; i++)
		r += bump(i);
	return r;
}
`;
const project = (text) => [{ file: FILE, text }];

test('first visit asks the room and its callees, the second visit asks nothing', async () => {
  const model = fakeModel();
  const engine = createRoomStateEngine({ model, modelId: 'fake' });
  const first = await engine.stateFor(project(BASE), room('main'), 'r1');
  assert.equal(first.status, 'ready');
  assert.equal(first.source, 'llm');
  assert.equal(first.cached, false);
  assert.deepEqual(model.asked.map((a) => a.fn), ['bump', 'main']);
  assert.deepEqual(first.statements.map((s) => [s.id, s.line]), [['0', 13], ['1', 14], ['2', 15], ['2.0', 15], ['2.1', 16], ['3', 17]]);
  assert.deepEqual(first.statements[1].state, { vars: { at: '1' }, heap: [] });

  const second = await engine.stateFor(project(BASE), room('main'), 'r1');
  assert.equal(second.cached, true);
  assert.equal(model.asked.length, 2);
});

test('comments, whitespace and shifted lines do not call the model again', async () => {
  const model = fakeModel();
  const engine = createRoomStateEngine({ model });
  await engine.stateFor(project(BASE), room('main'));
  const moved = '/* new comment */\n\n\n' + BASE.replace('int r = bump(it.v);', 'int   r =  bump( it.v ); // note');
  const state = await engine.stateFor(project(moved), room('main'));
  assert.equal(state.cached, true);
  assert.equal(model.asked.length, 2);
  // Lines follow the new text even though the result is reused.
  assert.equal(state.statements[1].line, 17);
});

test('a callee edit that keeps its summary stops there (early cutoff)', async () => {
  const model = fakeModel();
  const engine = createRoomStateEngine({ model });
  await engine.stateFor(project(BASE), room('main'));
  const edited = BASE.replace('\ttotal += x;', '\ttotal = total + x;');
  const state = await engine.stateFor(project(edited), room('main'));
  assert.equal(state.cached, false);
  assert.deepEqual(model.asked.slice(2).map((a) => a.fn), ['bump']);
  assert.equal(model.asked[2].previous, true, 'the old summary is offered back');
});

test('a callee edit that changes its summary re-asks the caller', async () => {
  let returns = 'int';
  const model = fakeModel((fn) => ({ ...SUMMARY, returns: fn === 'bump' ? returns : 'int' }));
  const engine = createRoomStateEngine({ model });
  await engine.stateFor(project(BASE), room('main'));
  returns = 'int, never negative';
  await engine.stateFor(project(BASE.replace('\ttotal += x;', '\ttotal += x < 0 ? 0 : x;')), room('main'));
  assert.deepEqual(model.asked.slice(2).map((a) => a.fn), ['bump', 'main']);
});

test('an edit late in a function reuses the states before it', async () => {
  const model = fakeModel();
  const engine = createRoomStateEngine({ model });
  await engine.stateFor(project(BASE), room('main'));
  await engine.stateFor(project(BASE.replace('\treturn r;', '\treturn r - 1;')), room('main'));
  const last = model.asked.at(-1);
  assert.equal(last.fn, 'main');
  assert.deepEqual(last.known, ['0', '1', '2', '2.0', '2.1']);
  assert.deepEqual(last.ask, ['3']);
});

test('an edit inside a loop asks the whole loop again', async () => {
  const model = fakeModel();
  const engine = createRoomStateEngine({ model });
  await engine.stateFor(project(BASE), room('main'));
  await engine.stateFor(project(BASE.replace('\t\tr += bump(i);', '\t\tr -= bump(i);')), room('main'));
  const last = model.asked.at(-1);
  assert.deepEqual(last.known, ['0', '1']);
  assert.deepEqual(last.ask, ['2', '2.0', '2.1', '3']);
});

test('type, global and macro changes are part of the key', async () => {
  // Only the function that uses the changed name is asked again.
  for (const [from, to, fns] of [
    ['{ int v; }', '{ int v; int w; }', ['main']],
    ['static int total = 0;', 'static long total = 0;', ['bump']],
    ['#define LIMIT 3', '#define LIMIT 4', ['main']],
  ]) {
    const model = fakeModel();
    const engine = createRoomStateEngine({ model });
    await engine.stateFor(project(BASE), room('main'));
    const before = model.asked.length;
    await engine.stateFor(project(BASE.replace(from, to)), room('main'));
    assert.deepEqual(model.asked.slice(before).map((a) => a.fn), fns, to);
  }
});

test('the prompt puts stable blocks first and marks where caching can stop', async () => {
  const model = fakeModel();
  await createRoomStateEngine({ model }).stateFor(project(BASE), room('main'));
  const blocks = model.asked[1].blocks;
  assert.deepEqual(
    blocks.map((b) => b.text.split('\n')[0].split(':')[0]),
    ['You explain what a C function looks like inside, statement by statement, for a learning game.', 'TYPES', 'GLOBALS AND MACROS', 'CALLEES', 'FUNCTION SOURCE', 'WORKSPACE', 'FUNCTION'],
  );
  assert.equal(blocks[0].cache, true);
  assert.equal(blocks[3].cache, true);
  assert.match(blocks[3].text, /bump\(\): \{"effects"/);
});

test('a wrong answer is an error and is not cached', async () => {
  let reply = 'not json';
  const model = { calls: 0, async complete() { this.calls++; return reply; } };
  const engine = createRoomStateEngine({ model });
  const one = '/p/main.c';
  const text = 'int one(void)\n{\n\treturn 1;\n}\n';
  const bad = await engine.stateFor([{ file: one, text }], one + '::one');
  assert.equal(bad.status, 'error');
  reply = JSON.stringify({ summary: SUMMARY, states: { 0: { vars: { x: 1 }, heap: [{ name: 'p', status: 'gone' }] } } });
  const good = await engine.stateFor([{ file: one, text }], one + '::one');
  assert.equal(model.calls, 2);
  assert.equal(good.status, 'ready');
  // Numbers become text, unknown heap statuses are dropped.
  assert.deepEqual(good.statements[0].state, { vars: { x: '1' }, heap: [] });
});

test('two visits at the same time make one call', async () => {
  const model = fakeModel();
  const engine = createRoomStateEngine({ model });
  const text = 'int one(void)\n{\n\treturn 1;\n}\n';
  await Promise.all([1, 2, 3].map(() => engine.stateFor([{ file: FILE, text }], room('one'))));
  assert.equal(model.asked.length, 1);
});

test('mutual recursion depends on bodies, not summaries', async () => {
  const text = 'int even(int n);\nint odd(int n)\n{\n\treturn n ? even(n - 1) : 0;\n}\nint even(int n)\n{\n\treturn n ? odd(n - 1) : 1;\n}\n';
  const model = fakeModel();
  const engine = createRoomStateEngine({ model });
  const state = await engine.stateFor([{ file: FILE, text }], room('even'));
  assert.equal(state.status, 'ready');
  assert.deepEqual(model.asked.map((a) => a.fn).sort(), ['even', 'odd']);
  await engine.stateFor([{ file: FILE, text: text.replace(': 0;', ': 2;') }], room('even'));
  assert.deepEqual(model.asked.slice(2).map((a) => a.fn).sort(), ['even', 'odd']);
});

test('an unknown room is an error without a model call', async () => {
  const model = fakeModel();
  const state = await createRoomStateEngine({ model }).stateFor(project(BASE), room('nope'));
  assert.equal(state.status, 'error');
  assert.equal(model.asked.length, 0);
});

test('the file cache carries results to a new engine: no model calls on reopen', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-cache-'));
  const first = fakeModel();
  await createRoomStateEngine({ model: first, store: createFileStore(dir) }).stateFor(project(BASE), room('main'));
  assert.equal(first.asked.length, 2);
  const second = fakeModel();
  const reopened = createRoomStateEngine({ model: second, store: createFileStore(dir) });
  const state = await reopened.stateFor(project(BASE), room('main'));
  assert.equal(state.cached, true);
  assert.equal(second.asked.length, 0);
  assert.ok(fs.existsSync(path.join(dir, 'index.json')));
});

test('files are readable only on the first analysis of a function', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-cache-'));
  const model = fakeModel();
  await createRoomStateEngine({ model, store: createFileStore(dir) }).stateFor(project(BASE), room('main'));
  for (const a of model.asked) {
    assert.deepEqual(a.workspace.files.map((f) => f.path), ['main.c'], a.fn);
    assert.ok(a.blocks.some((b) => b.text.startsWith('WORKSPACE:')), a.fn);
  }
  // A later edit of main, with a new engine and the same cache: no file access, earlier states reused.
  const later = fakeModel();
  await createRoomStateEngine({ model: later, store: createFileStore(dir) }).stateFor(
    project(BASE.replace('\treturn r;', '\treturn r - 1;')),
    room('main'),
  );
  assert.deepEqual(later.asked.map((a) => a.fn), ['main']);
  assert.equal(later.asked[0].workspace, undefined);
  assert.ok(!later.asked[0].blocks.some((b) => b.text.startsWith('WORKSPACE:')));
  assert.deepEqual(later.asked[0].ask, ['3']);
});

const READER = `#include <stdio.h>
static int parse(int c)
{
	return c - '0';
}
static void rare(void)
{
	puts("rare");
}
int main(void)
{
	int c = getchar();
	int v = parse(c);
	if (v > 8)
		rare();
	return v;
}
`;

test('the input goes only to functions that read it, and is part of their cache key', async () => {
  const model = fakeModel();
  const engine = createRoomStateEngine({ model });
  await engine.stateFor(project(READER), room('main'), 'r', { input: '3' });
  const withInput = model.asked.filter((a) => a.blocks.some((b) => b.text.startsWith('PROGRAM INPUT')));
  assert.deepEqual(withInput.map((a) => a.fn), ['main']);
  // A new input asks main again but not parse, whose code does not read input.
  const before = model.asked.length;
  await engine.stateFor(project(READER), room('main'), 'r', { input: '9' });
  assert.deepEqual(model.asked.slice(before).map((a) => a.fn), ['main']);
  // Without an input nothing about input reaches the prompt.
  const plain = fakeModel();
  await createRoomStateEngine({ model: plain }).stateFor(project(READER), room('main'));
  assert.ok(!plain.asked.some((a) => a.blocks.some((b) => b.text.startsWith('PROGRAM INPUT'))));
});

test('a long input is cut in the prompt', async () => {
  const model = fakeModel();
  await createRoomStateEngine({ model }).stateFor(project(READER), room('main'), 'r', { input: 'x'.repeat(5000) });
  const block = model.asked.at(-1).blocks.find((b) => b.text.startsWith('PROGRAM INPUT'));
  assert.match(block.text, /\[\.\.\. 904 more characters\]$/);
});

test('wake and input from the answer are kept; missing ones become null', async () => {
  const text = 'void f(void)\n{\n}\n';
  const answer = (extra) => ({ async complete() { return JSON.stringify({ summary: SUMMARY, states: {}, ...extra }); } });
  const woke = await createRoomStateEngine({ model: answer({ wake: ' Call f() from main. ', input: 'none' }) }).stateFor([{ file: FILE, text }], room('f'));
  assert.equal(woke.wake, 'Call f() from main.');
  assert.equal(woke.input, 'none');
  const bare = await createRoomStateEngine({ model: answer({ wake: 7 }) }).stateFor([{ file: FILE, text }], room('f'));
  assert.equal(bare.wake, null);
  assert.equal(bare.input, null);
});
