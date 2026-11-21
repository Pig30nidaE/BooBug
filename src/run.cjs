const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const readline = require('node:readline');
const native = path.resolve(__dirname, '../native');

async function invoke(tool, args, options, onLine) {
  return new Promise((resolve, reject) => {
    const child = spawn(tool, args, {
      ...options,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let diagnostic = '';
    function read(line) {
      if (!onLine?.(line))
        diagnostic = (diagnostic + line + '\n').slice(-12000);
    }
    for (const stream of [child.stdout, child.stderr])
      readline.createInterface({ input: stream }).on('line', read);
    child.once('error', reject);
    child.once('close', (code) =>
      code === 0
        ? resolve(diagnostic)
        : reject(new Error(diagnostic.trim() || tool + ' exited ' + code)),
    );
  });
}
async function trace({ source, filename, signal, onMessage }) {
  const work = await fs.mkdtemp(
    path.join(process.env.KIROCREW_SCRATCH || os.tmpdir(), 'boobug-'),
  );
  const directory = path.dirname(filename);
  const options = { cwd: work, signal };
  let result;
  try {
    const src = path.join(work, 'source.c');
    await fs.writeFile(src, source);
    await fs.writeFile(path.join(work, 'events'), '');
    await invoke(
      'clang',
      [
        '-g',
        '-O0',
        '-pthread',
        '-fno-omit-frame-pointer',
        '-fsanitize=address',
        '-fsanitize-coverage=trace-pc-guard',
        '-finstrument-functions',
        '-iquote',
        directory,
        '-include',
        path.join(native, 'hooks.h'),
        '-c',
        src,
        '-o',
        'source.o',
      ],
      options,
    );
    await invoke(
      'clang',
      ['-g', '-O0', '-c', path.join(native, 'trace.c'), '-o', 'hooks.o'],
      options,
    );
    const links = process.platform === 'linux' ? ['-ldl'] : [];
    await invoke(
      'clang',
      [
        '-g',
        '-pthread',
        '-fsanitize=address',
        'source.o',
        'hooks.o',
        ...links,
        '-o',
        'program',
      ],
      options,
    );
    onMessage({ type: 'phase', text: 'LLDB running' });
    const debug =
      'script import os, runpy; runpy.run_path(os.environ["BOOBUG_DRIVER"])["run"](lldb.debugger)';
    // The controller owns this launch and cleans up the inferior on cancel.
    const cancel = () =>
      fs.writeFile(path.join(work, 'cancel'), '').catch(() => {});
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) await cancel();
    try {
      const log = await invoke(
        'lldb',
        ['--no-lldbinit', '--batch', './program', '-o', debug, '-o', 'quit'],
        {
          cwd: work,
          env: {
            ...process.env,
            BOOBUG_WORK: work,
            BOOBUG_DRIVER: path.join(native, 'debug_world.py'),
            BOOBUG_CWD: directory,
          },
          timeout: 30000,
        },
        (line) => {
          if (!line.startsWith('BOOBUG ')) return false;
          const row = JSON.parse(line.slice(7));
          if (row.type === 'result') result = row;
          else onMessage(row);
          return true;
        },
      );
      if (!result)
        throw new Error(log.trim() || 'LLDB ended without a result.');
    } finally {
      signal?.removeEventListener('abort', cancel);
    }
    for (const name of ['stdout', 'stderr']) {
      const f = await fs.open(path.join(work, name), 'r').catch(() => null);
      if (!f) continue;
      try {
        const buffer = Buffer.alloc(16384);
        const { bytesRead } = await f.read(buffer);
        if (bytesRead)
          onMessage({
            type: 'output',
            stream: name,
            text: buffer.subarray(0, bytesRead).toString(),
          });
      } finally {
        await f.close();
      }
    }
    onMessage(result);
  } finally {
    await fs.rm(work, { recursive: true, force: true });
  }
}
async function openDebugger(source, filename) {
  const work = await fs.mkdtemp(
    path.join(process.env.KIROCREW_SCRATCH || os.tmpdir(), 'boobug-debug-'),
  );
  const binary = path.join(work, 'program'),
    snapshot = path.join(work, 'source.c');
  const clean = () => fs.rm(work, { recursive: true, force: true });
  try {
    await fs.writeFile(snapshot, source);
    await invoke(
      'clang',
      [
        '-g',
        '-O0',
        '-pthread',
        '-iquote',
        path.dirname(filename),
        snapshot,
        '-o',
        binary,
      ],
      { cwd: work },
    );
    return { binary, clean };
  } catch (error) {
    await clean();
    throw error;
  }
}
module.exports = { trace, openDebugger };
