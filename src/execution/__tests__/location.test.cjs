const test = require('node:test');
const assert = require('node:assert/strict');
const { scan } = require('../../room-state.cjs');
const { locationOf, resolveLocation, statementAtLine } = require('../location.cjs');

const FILE = '/p/main.c';
const BASE = `int count(int n)
{
	int total = 0;
	total++;
	for (int i = 0; i < n; i++)
		total++;
	total++;
	return total;
}
`;
const project = (text) => [{ file: FILE, text }];

async function locate(text, path) {
  const units = await scan(project(text));
  const unit = units.fns.get(FILE + '::count');
  return locationOf(unit, unit.statements.find((s) => s.id === path));
}

test('the same statement is found after lines shift and comments are added', async () => {
  // Ids: 0 int total, 1 total++, 2 for, 2.0 int i, 2.1 total++, 3 total++, 4 return.
  const loc = await locate(BASE, '4');
  const moved = '/* header */\n\n\n' + BASE.replace('\treturn total;', '\t// done\n\treturn total;');
  const r = resolveLocation(await scan(project(moved)), loc);
  assert.equal(r.match, 'exact');
  assert.equal(r.moved, false);
  assert.equal(r.stmt.text, 'return total;');
  assert.equal(r.stmt.line, 12);
});

test('repeated identical statements are told apart by ordinal', async () => {
  const units = await scan(project(BASE));
  const unit = units.fns.get(FILE + '::count');
  const bumps = unit.statements.filter((s) => s.text === 'total++;');
  assert.deepEqual(bumps.map((s) => [s.id, s.ordinal]), [['1', 0], ['2.1', 1], ['3', 2]]);
  const loc = locationOf(unit, bumps[2]);
  const r = resolveLocation(units, loc);
  assert.equal(r.stmt.id, '3');
});

test('when one copy is removed, the nearest copy with the same text is used', async () => {
  const loc = await locate(BASE, '3'); // the third "total++;"
  assert.equal(loc.stmt.ordinal, 2);
  const fewer = BASE.replace('\tint total = 0;\n\ttotal++;\n', '\tint total = 0;\n');
  const r = resolveLocation(await scan(project(fewer)), loc);
  assert.equal(r.match, 'hash');
  assert.equal(r.stmt.text, 'total++;');
  assert.equal(r.stmt.id, '2');
});

test('a rewritten statement falls back to the same path, then to the function', async () => {
  const loc = await locate(BASE, '4');
  const rewritten = BASE.replace('\treturn total;', '\treturn total + 1;');
  const byPath = resolveLocation(await scan(project(rewritten)), loc);
  assert.equal(byPath.match, 'path');
  assert.equal(byPath.moved, true);
  assert.equal(byPath.stmt.text, 'return total + 1;');

  const shorter = 'int count(int n)\n{\n\treturn n;\n}\n';
  const fallback = resolveLocation(await scan(project(shorter)), loc);
  assert.equal(fallback.match, 'function');
  assert.equal(fallback.stmt, null);
  assert.equal(fallback.moved, true);
});

test('a missing function resolves to null, a function location needs no statement', async () => {
  const units = await scan(project(BASE));
  assert.equal(resolveLocation(units, { file: FILE, fn: 'gone' }), null);
  assert.equal(resolveLocation(units, { file: FILE, fn: 'count' }).match, 'function');
});

test('project-relative paths map back to scan paths', async () => {
  const units = await scan(project(BASE));
  const unit = units.fns.get(FILE + '::count');
  const loc = locationOf(unit, unit.statements[0], (f) => f.replace('/p/', ''));
  assert.equal(loc.file, 'main.c');
  assert.equal(resolveLocation(units, loc, (f) => '/p/' + f).match, 'exact');
});

test('a line maps to the innermost statement that covers it', async () => {
  const units = await scan(project(BASE));
  const unit = units.fns.get(FILE + '::count');
  assert.equal(statementAtLine(unit, 6).id, '2.1');
  // Line 5 holds the for statement and its init declaration; the declaration is innermost.
  assert.equal(statementAtLine(unit, 5).id, '2.0');
  assert.equal(statementAtLine(unit, 7).id, '3');
  assert.equal(statementAtLine(unit, 1), null);
});
