const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createKiroCliProvider, findKiroCli } = require('../providers/kiro-cli.cjs');

// A stand-in kiro-cli: records what it was given and answers like the real CLI did in E0.
function fakeCli(behaviour = 'answer') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-fake-kiro-'));
  const log = path.join(dir, 'calls.jsonl');
  const bin = path.join(dir, 'kiro-cli');
  fs.writeFileSync(
    bin,
    `#!${process.execPath}
const fs = require('fs'), path = require('path');
const args = process.argv.slice(2);
if (args[0] === 'whoami') process.exit(${behaviour === 'loggedOut' ? 1 : 0});
let stdin = '';
process.stdin.on('data', (d) => (stdin += d)).on('end', () => {
  const name = args[args.indexOf('--agent') + 1];
  const agentFile = path.join(process.cwd(), '.kiro', 'agents', name + '.json');
  const agent = fs.existsSync(agentFile) ? JSON.parse(fs.readFileSync(agentFile, 'utf8')) : null;
  const list = (d, p = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? list(path.join(d, e.name), p + e.name + '/') : [p + e.name]);
  fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ args, cwd: process.cwd(), entries: fs.readdirSync(process.cwd()), files: list(process.cwd()), agent, stdin }) + '\\n');
  process.stderr.write('[INFO] [KRS] <-- done\\n');
  if (${JSON.stringify(behaviour)} === 'hang') return setTimeout(() => {}, 60000);
  if (${JSON.stringify(behaviour)} === 'fail') { process.stderr.write('[INFO] noise\\nquota exceeded\\n'); process.exit(3); }
  process.stdout.write('Here you go.\\n\`\`\`json\\n{"ok": true}\\n\`\`\`\\n');
});
`,
  );
  fs.chmodSync(bin, 0o755);
  const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map(JSON.parse) : []);
  return { bin, dir, calls };
}

const BLOCKS = [
  { role: 'system', text: 'SYSTEM RULES' },
  { role: 'user', text: 'FUNCTION SOURCE:\nint main(void) { return 0; }' },
];

test('runs in an empty temp folder with a no-tool agent, prompt on stdin, no shell', async () => {
  const fake = fakeCli();
  const provider = createKiroCliProvider({ binary: fake.bin });
  const res = await provider.complete({ task: 'infer', blocks: BLOCKS });
  assert.match(res.text, /"ok": true/);
  const [call] = fake.calls();
  assert.deepEqual(call.args, ['chat', '--v3', '--no-interactive', '--agent', 'boobug-infer']);
  assert.equal(call.stdin, 'SYSTEM RULES\n\nFUNCTION SOURCE:\nint main(void) { return 0; }');
  assert.deepEqual(call.entries, ['.kiro'], 'only the agent config is in the folder');
  assert.deepEqual(call.agent.tools, []);
  assert.deepEqual(call.agent.permissions.rules, [{ capability: 'fs_read', match: ['**'], effect: 'deny' }]);
  assert.ok(call.cwd.includes('boobug-kiro-'));
  assert.equal(fs.existsSync(call.cwd), false, 'the temp folder is removed afterwards');
});

test('a model id is passed with --model', async () => {
  const fake = fakeCli();
  await createKiroCliProvider({ binary: fake.bin, model: 'claude-x' }).complete({ task: 'infer', blocks: BLOCKS });
  assert.deepEqual(fake.calls()[0].args.slice(-2), ['--model', 'claude-x']);
});

test('a non-zero exit is an error that shows stderr without [INFO] lines', async () => {
  const fake = fakeCli('fail');
  await assert.rejects(
    createKiroCliProvider({ binary: fake.bin }).complete({ task: 'infer', blocks: BLOCKS }),
    (e) => /exited with 3: quota exceeded/.test(e.message) && !/INFO/.test(e.message),
  );
});

test('a call that does not answer in time is stopped', async () => {
  const fake = fakeCli('hang');
  const started = Date.now();
  await assert.rejects(
    createKiroCliProvider({ binary: fake.bin, timeoutMs: 500 }).complete({ task: 'infer', blocks: BLOCKS }),
    /did not answer within/,
  );
  assert.ok(Date.now() - started < 5000);
});

test('an abort signal cancels the call', async () => {
  const fake = fakeCli('hang');
  const ac = new AbortController();
  const call = createKiroCliProvider({ binary: fake.bin }).complete({ task: 'infer', blocks: BLOCKS, signal: ac.signal });
  setTimeout(() => ac.abort(), 200);
  await assert.rejects(call, (e) => e.name === 'AbortError');
});

test('capabilities report a missing binary and a logged-out CLI', async () => {
  const missing = await createKiroCliProvider({ binary: null }).capabilities();
  assert.equal(missing.available, false);
  assert.match(missing.reason, /not found/);
  const out = await createKiroCliProvider({ binary: fakeCli('loggedOut').bin }).capabilities();
  assert.equal(out.available, false);
  assert.match(out.reason, /not logged in/);
  const ok = await createKiroCliProvider({ binary: fakeCli().bin }).capabilities();
  assert.equal(ok.available, true);
  assert.equal(ok.promptCache, 'none');
});

test('findKiroCli prefers BOOBUG_KIRO_CLI, then PATH', () => {
  const fake = fakeCli();
  assert.equal(findKiroCli({ BOOBUG_KIRO_CLI: fake.bin, PATH: '' }), fake.bin);
  assert.equal(findKiroCli({ PATH: fake.dir }), fake.bin);
});

test('first analysis: only the given files are written, and the agent may read only there', async () => {
  const fake = fakeCli();
  const workspace = { files: [{ path: 'src/main.c', text: 'int main(void) { return 0; }' }, { path: 'include/a.h', text: '#define A 1' }] };
  await createKiroCliProvider({ binary: fake.bin }).complete({ task: 'infer', blocks: BLOCKS, workspace });
  const [call] = fake.calls();
  assert.equal(call.args.at(-1), 'boobug-explore');
  assert.deepEqual(call.files.sort(), ['.kiro/agents/boobug-explore.json', 'include/a.h', 'src/main.c']);
  assert.deepEqual(call.agent.tools, ['read']);
  const rules = call.agent.permissions.rules;
  assert.deepEqual(rules[0], { capability: 'fs_read', match: ['./**'], effect: 'allow' });
  assert.ok(rules.some((r) => r.effect === 'deny' && r.match.includes('**') && r.exclude?.includes('./**')), 'reads outside the folder are denied');
  assert.ok(rules.some((r) => r.effect === 'deny' && r.match.includes('**/.env')), 'secret files are denied');
  assert.equal(fs.existsSync(call.cwd), false);
});

test('workspace paths that leave the folder are refused before anything runs', async () => {
  const fake = fakeCli();
  const provider = createKiroCliProvider({ binary: fake.bin });
  for (const bad of ['../x.c', '/etc/hosts', 'a/../../b.c']) {
    await assert.rejects(provider.complete({ task: 'infer', blocks: BLOCKS, workspace: { files: [{ path: bad, text: '' }] } }), /must stay inside/);
  }
  assert.equal(fake.calls().length, 0);
});
