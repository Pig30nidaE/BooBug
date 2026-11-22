const test = require('node:test');
const assert = require('node:assert/strict');
const { extractJson } = require('../json.cjs');

test('plain JSON parses as is', () => {
  assert.deepEqual(extractJson(' {"x": 7} '), { x: 7 });
});

test('prose followed by a fenced block (seen from kiro-cli in E0)', () => {
  const raw = 'I read the file instead.\n```json\n{"done": false, "probe": "secret"}\n```';
  assert.deepEqual(extractJson(raw), { done: false, probe: 'secret' });
});

test('the last fenced block that parses wins', () => {
  const raw = '```json\n{"draft": true\n```\nFixed:\n```json\n{"draft": false}\n```';
  assert.deepEqual(extractJson(raw), { draft: false });
});

test('an object inside prose is found, braces inside strings do not confuse it', () => {
  const raw = 'Answer: {"note": "use { and } carefully", "n": [1, 2]} hope this helps';
  assert.deepEqual(extractJson(raw), { note: 'use { and } carefully', n: [1, 2] });
});

test('no JSON gives undefined', () => {
  assert.equal(extractJson('no json here {broken'), undefined);
  assert.equal(extractJson(''), undefined);
  assert.equal(extractJson(undefined), undefined);
});
