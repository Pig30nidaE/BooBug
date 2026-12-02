import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { TerminalEvent } from '../../src/state/native/protocol.ts';
import { LiveLldbManager } from './live-session.ts';
import { isFolderProbe, isLocalHost, ShellManager, shellEnabled, TerminalHub } from './terminal.ts';
import { tools } from './trace.ts';

test('a hub replays recent output to a new listener, then streams', () => {
  const hub = new TerminalHub(8);
  hub.write('hello ');
  hub.write('world');
  const seen: TerminalEvent[] = [];
  const stop = hub.subscribe((event) => seen.push(event));
  hub.write('!');
  hub.reset();
  hub.exit(0);
  stop();
  hub.write('after');
  assert.deepEqual(seen, [{ data: 'lo world' }, { data: '!' }, { reset: true }, { exit: 0 }]);
  assert.equal(hub.text, 'after');
});

test('terminal routes only answer a local Host, and the shell needs BOOBUG_SHELL=1', () => {
  assert.equal(isLocalHost('127.0.0.1:5173'), true);
  assert.equal(isLocalHost('localhost:5173'), true);
  assert.equal(isLocalHost('evil.example:5173'), false);
  assert.equal(isLocalHost(undefined), false);
  assert.equal(shellEnabled({ BOOBUG_SHELL: '1' }), true);
  assert.equal(shellEnabled({}), false);
});

function waitFor(hub: TerminalHub, pattern: RegExp, ms = 10_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no ${pattern} in ${JSON.stringify(hub.text)}`)), ms);
    const stop = hub.subscribe(() => {
      if (!pattern.test(hub.text)) return;
      clearTimeout(timer);
      queueMicrotask(stop);
      resolve(hub.text);
    });
  });
}

test('the shell runs typed commands in the project folder', { timeout: 20_000 }, async () => {
  const shell = new ShellManager(process.cwd());
  try {
    await shell.open(80, 24);
    assert.equal(shell.running, true);
    // Type after the shell has started printing (its prompt), as a person would.
    await waitFor(shell.hub, /\S/);
    shell.write('echo "boo$((1+1))bug"; pwd\r');
    const cwd = process.cwd().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const text = await waitFor(shell.hub, new RegExp(`boo2bug\\r?\\n${cwd}`));
    assert.ok(text.includes(process.cwd()), text);
    shell.resize(100, 30);
  } finally {
    shell.stop();
  }
});

test('a live program reads typed input from the Program terminal', { timeout: 60_000 }, async (t) => {
  const have = await tools();
  if (have.clang === null || have.lldbDap === null) {
    t.skip('clang or lldb-dap is not installed');
    return;
  }
  const source = [
    '#include <stdio.h>',
    'int main(void) {',
    '  int n = 0;',
    '  printf("n? ");',
    '  fflush(stdout);',
    '  if (scanf("%d", &n) != 1) return 1;',
    '  printf("twice %d\\n", n * 2);',
    '  return 0;',
    '}',
  ].join('\n');
  const mgr = new LiveLldbManager();
  try {
    const started = await mgr.start({ request: { main: { path: 'main.c', text: source }, files: [], stdin: '' } });
    assert.equal(started.ok, true, started.ok ? '' : started.message);
    if (!started.ok) return;
    const run = mgr.command(started.sessionId, { kind: 'step', mode: 'continue' });
    // The program waits for a number; it only finishes after the terminal sends one.
    assert.deepEqual(await mgr.input('21\n'), { ok: true });
    const done = await run;
    assert.equal(done.ok, true);
    if (!done.ok) return;
    assert.equal(done.end?.exitCode, 0);
    assert.match(mgr.program.text, /n\? [\s\S]*twice 42/);
  } finally {
    await mgr.stop();
  }
});

test('a folder probe must be a plain name and project-relative files', () => {
  assert.equal(isFolderProbe({ name: 'demo', files: [{ path: 'src/main.c', size: 10 }] }), true);
  assert.equal(isFolderProbe({ name: "x' || true", files: [] }), false);
  assert.equal(isFolderProbe({ name: 'demo', files: [{ path: '../etc/passwd', size: 1 }] }), false);
  assert.equal(isFolderProbe({ name: 'demo', files: [{ path: '/etc/passwd', size: 1 }] }), false);
});

test('the shell starts in the project folder and follows a new one with cd', { timeout: 20_000 }, async () => {
  const first = await mkdtemp(path.join(tmpdir(), 'boobug-a-'));
  const second = await mkdtemp(path.join(tmpdir(), "boobug-b'q-"));
  const shell = new ShellManager(process.cwd());
  try {
    await shell.open(80, 24, first);
    assert.equal(shell.folder, first);
    await waitFor(shell.hub, /\S/);
    await shell.open(80, 24, second);
    shell.write('pwd\r');
    await waitFor(shell.hub, new RegExp(path.basename(second).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\r?\\n'));
    assert.equal(shell.folder, second);
  } finally {
    shell.stop();
    await rm(first, { recursive: true, force: true });
    await rm(second, { recursive: true, force: true });
  }
});
