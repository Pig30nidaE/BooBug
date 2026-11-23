const path = require('node:path');
const fs = require('node:fs/promises');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { compile } = require('./build.cjs');
const { observation } = require('./store-observations.cjs');
function scanner(args, options) {
  return new Promise((resolve, reject) => {
    options.signal.throwIfAborted();
    const child = spawn('/usr/bin/leaks', args, {
      cwd: options.cwd,
      env: options.env,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '',
      err = '',
      failure;
    function cancel(reason) {
      failure = Error(reason);
      if (child.pid) {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {}
      }
    }
    const abort = () => cancel('Memory check stopped.');
    const timer = setTimeout(
      () => cancel('Memory check exceeded 20 seconds.'),
      options.timeout,
    );
    options.signal.addEventListener('abort', abort, { once: true });
    child.stdout.on('data', (chunk) => {
      out += chunk;
      if (out.length > 4 * 1024 * 1024) cancel('Memory report exceeded 4 MiB.');
    });
    child.stderr.on('data', (chunk) => {
      err = (err + chunk).slice(-12000);
    });
    child.on('error', (e) => {
      failure = e;
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      options.signal.removeEventListener('abort', abort);
      if (failure || ![0, 1].includes(code))
        reject(failure || Error(err || 'leaks exited ' + code));
      else resolve(out);
    });
  });
}
async function checkLeaks(source, file, revision, notify, signal, project, args = []) {
  const session = randomUUID();
  const send = (type, body) => notify({ type, revision, session, ...body });
  send('state', { phase: 'building', detail: 'Compiling for macOS leaks' });
  let build;
  try {
    build = await compile(source, file, { sanitize: false, project });
    signal.throwIfAborted();
    send('state', {
      phase: 'scanning',
      detail: 'Separate run · checking memory at exit',
    });
    const graph = path.join(build.work, 'termination.memgraph');
    const options = {
      cwd: project?.root || path.dirname(file),
      env: { ...process.env, BOOBUG_TRACE: build.log },
      signal,
      timeout: 20000,
    };
    const stdout = await scanner(
      ['--noContent', '--outputGraph=' + graph, '--atExit', '--', build.binary, ...args],
      options,
    );
    send('output', { text: stdout });
    // Read the analyzer's saved graph separately from the program's own output.
    const report = await scanner(['--list', '--noContent', graph], options);
    const summary = /Process \d+: (\d+) leaks? for [^\n]+/.exec(report);
    if (!summary) throw Error('macOS leaks did not return a completed report.');
    let truncated = false;
    const events = [],
      live = new Map();
    for (const row of (await fs.readFile(build.log, 'ascii'))
      .trim()
      .split('\n')) {
      if (!row) continue;
      const [kind, id, pc, ptr, length, stamp, value, from] = row.split(' ');
      if (kind === 'limit') {
        truncated = true;
        continue;
      }
      const event = {
        ...observation(kind,length,value,from,build.sites),
        returnTo:
          kind === 'exit' && parseInt(ptr, 16)
            ? build.location(parseInt(ptr, 16))
            : undefined,
        thread: parseInt(id, 16),
        ...build.location(parseInt(pc, 16)),
        ptr: '0x' + ptr,
        bytes: Number(length),
        timeUs: stamp ? Number(stamp) : undefined,
      };
      if (kind === 'alloc') live.set(event.ptr, event);
      if (kind === 'free') live.delete(event.ptr);
      events.push(event);
    }
    for (const match of report.matchAll(/^Leak:\s*(0x[0-9a-f]+)/gim)) {
      const address = '0x' + BigInt(match[1]).toString(16),
        allocation = live.get(address);
      if (allocation && !truncated)
        events.push({ ...allocation, kind: 'leak', timeUs: undefined });
    }
    send('trace', { events });
    send('output', { text: report.slice(report.indexOf(summary[0])) });
    send('state', {
      phase: 'ended',
      truncated,
      detail: summary[1] + ' confirmed leaks · at exit',
    });
  } catch (err) {
    send('state', { phase: 'error', detail: err.message });
    throw err;
  } finally {
    await build?.clean();
  }
}
module.exports = { checkLeaks };
