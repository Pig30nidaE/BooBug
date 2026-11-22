const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createFileStore } = require('../cache.cjs');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bb-store-'));
const RECORD = { headHash: 'h', depsHash: 'd', statements: [{ id: '0', hash: 's0' }] };

test('an inference survives a new store on the same folder', async () => {
  const dir = tmp();
  const ref = await createFileStore(dir).putInference('k1', '/p/a.c::f', { summary: { returns: 'int' } }, { provider: 'kiro-cli' }, RECORD);
  assert.match(ref, /^objects\/[0-9a-f]{2}\/[0-9a-f]{64}\.json$/);
  const again = createFileStore(dir);
  assert.deepEqual(await again.getInference('k1'), { summary: { returns: 'int' } });
  assert.deepEqual(await again.functionRecord('/p/a.c::f'), { key: 'k1', ...RECORD });
  assert.equal(await again.hasFunction('/p/a.c::f'), true);
  assert.equal(await again.hasFunction('/p/a.c::g'), false);
  assert.equal(await again.getInference('missing'), undefined);
});

test('objects are named by the hash of their content and no tmp files are left', async () => {
  const dir = tmp();
  const store = createFileStore(dir);
  const ref = await store.putInference('k', 'f', { a: 1 }, {}, RECORD);
  const body = fs.readFileSync(path.join(dir, ref), 'utf8');
  const hash = require('node:crypto').createHash('sha256').update(body).digest('hex');
  assert.equal(path.basename(ref, '.json'), hash);
  assert.equal(JSON.parse(body).kind, 'inference');
  assert.deepEqual(fs.readdirSync(path.join(dir, 'tmp')), []);
});

test('many writes at once all land in index.json', async () => {
  const dir = tmp();
  const store = createFileStore(dir);
  await Promise.all(Array.from({ length: 20 }, (_, i) => store.putInference('k' + i, 'f' + i, { i }, {}, RECORD)));
  const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
  assert.equal(Object.keys(index.inferences).length, 20);
  assert.equal(Object.keys(index.functions).length, 20);
});

test('a broken index.json is kept aside and a new one is started', async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'index.json'), '{ not json');
  const store = createFileStore(dir);
  assert.equal(await store.hasFunction('f'), false);
  await store.putInference('k', 'f', {}, {}, RECORD);
  assert.ok(fs.readdirSync(dir).some((n) => n.startsWith('index.json.broken-')));
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')).version, 1);
});

test('gc removes objects the index does not point to and leftover tmp files', async () => {
  const dir = tmp();
  const store = createFileStore(dir);
  const kept = await store.putInference('k', 'f', { v: 'new' }, {}, RECORD);
  // An object written before a crash, never added to the index:
  const orphan = path.join(dir, 'objects', 'ab', 'ab'.padEnd(64, '0') + '.json');
  fs.mkdirSync(path.dirname(orphan), { recursive: true });
  fs.writeFileSync(orphan, '{}');
  fs.writeFileSync(path.join(dir, 'tmp', 'left.tmp'), 'x');
  const { removed } = await store.gc();
  assert.equal(removed, 1);
  assert.ok(fs.existsSync(path.join(dir, kept)));
  assert.ok(!fs.existsSync(orphan));
  assert.deepEqual(fs.readdirSync(path.join(dir, 'tmp')), []);
});
