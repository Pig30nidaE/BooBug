const test = require('node:test');
const assert = require('node:assert/strict');
const { planMapEdit, planNewFile, applyPlan } = require('../map-edit.cjs');
const { analyze } = require('../analyze.cjs');

const FILE = '/tmp/sample.c';
const SOURCE = [
  '#include <stdio.h>',
  '',
  '/* adds two numbers */',
  'static int add(int a, int b)',
  '{',
  '\treturn a + b;',
  '}',
  '',
  'int main(void)',
  '{',
  '\treturn add(1, 2);',
  '}',
  '',
].join('\n');

async function names(text) {
  return (await analyze(text, FILE)).rooms.map((r) => r.name).sort();
}

test('addRoom inserts an empty function after the chosen one', async () => {
  const plan = await planMapEdit(SOURCE, FILE, { kind: 'addRoom', after: 'add', name: 'helper' });
  assert.equal(plan.ok, true);
  const next = applyPlan(SOURCE, plan);
  assert.deepEqual(await names(next), ['add', 'helper', 'main']);
  assert.match(next, /return a \+ b;\n}\n\nvoid helper\(void\)\n{\n}\n\nint main/);
});

test('addRoom rejects bad, reserved and duplicate names', async () => {
  for (const name of ['2x', 'my fn', '', 'int', 'main', 'add']) {
    const plan = await planMapEdit(SOURCE, FILE, { kind: 'addRoom', after: 'add', name });
    assert.equal(plan.ok, false, name);
  }
});

test('addRoom keeps CRLF line endings', async () => {
  const crlf = SOURCE.replace(/\n/g, '\r\n');
  const plan = await planMapEdit(crlf, FILE, { kind: 'addRoom', after: 'main', name: 'tail' });
  assert.equal(plan.ok, true);
  assert.equal(plan.text, '\r\n\r\nvoid tail(void)\r\n{\r\n}');
});

test('removeRoom deletes the definition lines and one blank line', async () => {
  const plan = await planMapEdit(SOURCE, FILE, { kind: 'removeRoom', fn: 'add' });
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.callers, ['main']);
  const next = applyPlan(SOURCE, plan);
  assert.deepEqual(await names(next), ['main']);
  // The comment above the function stays.
  assert.equal(next, '#include <stdio.h>\n\n/* adds two numbers */\nint main(void)\n{\n\treturn add(1, 2);\n}\n');
});

test('removeRoom refuses a function that shares a line', async () => {
  const text = 'int a(void) { return 0; } int b(void) { return a(); }\n';
  const plan = await planMapEdit(text, FILE, { kind: 'removeRoom', fn: 'a' });
  assert.equal(plan.ok, false);
});

test('offsets stay right after multibyte text', async () => {
  const text = '// 한글 주석\nint one(void)\n{\n\treturn 1; // 하나\n}\n';
  const plan = await planMapEdit(text, FILE, { kind: 'addRoom', after: 'one', name: 'two' });
  assert.equal(plan.ok, true);
  assert.equal(applyPlan(text, plan), '// 한글 주석\nint one(void)\n{\n\treturn 1; // 하나\n}\n\nvoid two(void)\n{\n}\n');
});

test('rejects unknown functions, unknown edits and broken syntax', async () => {
  assert.equal((await planMapEdit(SOURCE, FILE, { kind: 'removeRoom', fn: 'nope' })).ok, false);
  assert.equal((await planMapEdit(SOURCE, FILE, { kind: 'rename' })).ok, false);
  const broken = 'int main(void) {\n\treturn (1;\n}\n';
  assert.equal((await planMapEdit(broken, FILE, { kind: 'removeRoom', fn: 'main' })).ok, false);
});

test('addStatement inserts before the closing brace with the body indent', async () => {
  const plan = await planMapEdit(SOURCE, FILE, { kind: 'addStatement', fn: 'add', text: 'puts("hi");' });
  assert.equal(plan.ok, true);
  assert.match(applyPlan(SOURCE, plan), /\treturn a \+ b;\n\tputs\("hi"\);\n}\n/);
});

test('addStatement at start inserts after the opening brace', async () => {
  const plan = await planMapEdit(SOURCE, FILE, { kind: 'addStatement', fn: 'add', text: 'int x = 0;', at: 'start' });
  assert.equal(plan.ok, true);
  assert.match(applyPlan(SOURCE, plan), /{\n\tint x = 0;\n\treturn a \+ b;/);
});

test('addStatement uses spaces when the body is indented with spaces', async () => {
  const text = 'void f(void)\n{\n    g();\n}\n';
  const plan = await planMapEdit(text, FILE, { kind: 'addStatement', fn: 'f', text: 'h();' });
  assert.equal(applyPlan(text, plan), 'void f(void)\n{\n    g();\n    h();\n}\n');
});

test('addStatement fills an empty body', async () => {
  const text = 'void f(void)\n{\n}\n';
  const plan = await planMapEdit(text, FILE, { kind: 'addStatement', fn: 'f', text: 'g();' });
  assert.equal(applyPlan(text, plan), 'void f(void)\n{\n    g();\n}\n');
});

test('addStatement rejects empty, multi-line, unterminated and unparsable text', async () => {
  for (const text of ['', '  ', 'a();\nb();', 'free(p)', 'if (']) {
    const plan = await planMapEdit(SOURCE, FILE, { kind: 'addStatement', fn: 'add', text });
    assert.equal(plan.ok, false, JSON.stringify(text));
  }
  assert.equal((await planMapEdit(SOURCE, FILE, { kind: 'addStatement', fn: 'nope', text: 'a();' })).ok, false);
});

test('addStatement refuses one-line bodies and shared brace lines', async () => {
  for (const text of ['void f(void) { g(); }\n', 'void f(void) { g();\n}\n']) {
    const plan = await planMapEdit(text, FILE, { kind: 'addStatement', fn: 'f', text: 'h();' });
    assert.equal(plan.ok, false, text);
  }
});

test('planNewFile adds .c, starts with a room named after the file', () => {
  const plan = planNewFile('util', ['main.c']);
  assert.deepEqual(plan, { ok: true, name: 'util.c', text: 'void util(void)\n{\n}\n', room: 'util' });
});

test('planNewFile skips the starter room when the name cannot be a function', () => {
  assert.equal(planNewFile('my-lib.c', []).text, '');
  assert.equal(planNewFile('main.c', []).text, '');
  assert.equal(planNewFile('util.c', [], new Set(['util'])).text, '');
  assert.equal(planNewFile('util.h', []).text, '');
});

test('planNewFile rejects paths, odd names and duplicates', () => {
  for (const name of ['', '../x.c', 'a/b.c', '.hidden.c', 'a b.c', 'x.py']) {
    assert.equal(planNewFile(name, []).ok, false, name);
  }
  assert.equal(planNewFile('Main.C', ['main.c']).ok, false);
});
