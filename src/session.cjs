const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Adapter } = require('./dap.cjs');
const { compile } = require('./build.cjs');
const { observation } = require('./store-observations.cjs');

class DebugSession {
  constructor(source, filename, revision, notify) {
    this.id = randomUUID();
    this.source = source;
    this.filename = filename;
    this.revision = revision;
    this.notify = notify;
    this.phase = 'building';
    this.epoch = 0;
    this.thread = 0;
    this.offset = 0;
    this.tail = '';
    this.events = [];
    this.ended = false;
  }
  send(type, body = {}) {
    this.notify({ session: this.id, revision: this.revision, type, ...body });
  }
  state(phase, detail) {
    this.phase = phase;
    this.send('state', { phase, detail });
  }
  async start(lines) {
    this.requestedLines = lines;
    this.state('building', 'Clang · debug build');
    try {
      const build = await compile(this.source, this.filename);
      if (this.ended) {
        await build.clean();
        return;
      }
      this.build = build;
      this.fd = fs.openSync(build.log, 'r');
      const a = (this.adapter = new Adapter(build.adapter));
      let initialized;
      const configured = new Promise((resolve) => (initialized = resolve));
      a.on('event', (name, body) => {
        if (this.ended) return;
        if (name === 'initialized') initialized();
        else if (name === 'output')
          this.send('output', { text: body.output, category: body.category });
        else if (name === 'stopped') {
          if (this.phase === 'paused' && body.preserveFocusHint) return;
          this.drain();
          this.epoch++;
          this.thread = body.threadId || this.thread;
          this.state('paused', body.description || body.reason);
          this.inspect(this.thread).catch((err) => {
            if (this.phase === 'paused')
              this.send('output', { text: err.message + '\n' });
          });
        } else if (name === 'continued') this.resume();
        else if (name === 'breakpoint')
          this.send('breakpoint', { breakpoint: body.breakpoint });
        else if (name === 'exited') {
          this.exitCode = body.exitCode;
          this.drain();
        } else if (name === 'terminated') this.finish('ended').catch(() => {});
      });
      a.on('diagnostic', (text) => this.send('output', { text }));
      a.on('closed', (err) => {
        if (!this.ended) this.finish('ended', err.message).catch(() => {});
      });
      this.capabilities = await a.request('initialize', {
        adapterID: 'lldb-dap',
        clientID: 'boobug',
        pathFormat: 'path',
        linesStartAt1: true,
        columnsStartAt1: true,
        supportsRunInTerminalRequest: false,
      });
      this.state('launching', 'LLDB-DAP');
      const launch = a.request('launch', {
        name: path.basename(this.filename),
        program: build.binary,
        cwd: path.dirname(this.filename),
        args: [],
        env: { BOOBUG_TRACE: build.log, ASAN_OPTIONS: 'detect_leaks=0' },
        disableASLR: false,
        stopOnEntry: false,
        initCommands: [
          'settings set target.process.thread.step-avoid-regexp ^(__sanitizer|__asan|__cyg_profile|bb_)',
        ],
      });
      let timer;
      try {
        await Promise.race([
          configured,
          launch.then(() => configured),
          new Promise(
            (_, reject) =>
              (timer = setTimeout(
                () => reject(Error('LLDB initialization timed out')),
                20000,
              )),
          ),
        ]);
      } finally {
        clearTimeout(timer);
      }
      this.canSetBreakpoints = true;
      await this.breakpoints(this.requestedLines);
      this.poll = setInterval(() => this.drain(), 40);
      await a.request('configurationDone');
      await launch;
      if (this.phase === 'launching') this.state('running');
    } catch (err) {
      if (!this.ended) {
        await this.finish('error', err.message);
        throw err;
      }
    }
  }
  resume() {
    if (this.ended) return;
    this.epoch++;
    this.state('running');
  }
  drain() {
    if (this.fd === undefined) return;
    const size = fs.fstatSync(this.fd).size - this.offset;
    if (!size) return;
    const buf = Buffer.alloc(size);
    const n = fs.readSync(this.fd, buf, 0, size, this.offset);
    this.offset += n;
    const rows = (this.tail + buf.toString('ascii', 0, n)).split('\n');
    this.tail = rows.pop();
    const events = [];
    for (const row of rows) {
      const [kind, tid, pc, ptr, length, stamp, value, from] = row.split(' ');
      if (kind === 'limit') {
        this.send('output', {
          text: 'Trace recording reached 20,000 events.\n',
        });
        continue;
      }
      const event = {
        ...observation(kind,length,value,from,this.build.sites),
        timeUs: stamp ? Number(stamp) : undefined,
        thread: parseInt(tid, 16),
        ...this.build.location(parseInt(pc, 16)),
        ptr: '0x' + ptr,
        bytes: Number(length),
      };
      events.push(event);
    }
    this.events.push(...events);
    if (events.length) this.send('trace', { events });
  }
  async breakpoints(lines) {
    this.requestedLines = [...lines];
    if (!this.canSetBreakpoints) return [];
    const result = await this.adapter.request('setBreakpoints', {
      source: { name: path.basename(this.filename), path: this.build.src },
      breakpoints: lines.map((line) => ({ line })),
    });
    if (lines.join(',') === this.requestedLines.join(','))
      this.send('breakpoints', {
        items: result.breakpoints.map((b, i) => ({
          ...b,
          requested: lines[i],
        })),
      });
    return result.breakpoints;
  }
  async inspect(threadId, frameId) {
    if (this.phase !== 'paused') throw Error('Pause to inspect the process.');
    const epoch = ++this.epoch;
    let { threads } = await this.adapter.request('threads');
    // Apple LLDB sometimes publishes the stop before its thread list refreshes.
    for (
      let i = 0;
      threadId && !threads.some((t) => t.id === threadId) && i < 8;
      i++
    ) {
      if (this.epoch !== epoch || this.ended) return;
      await new Promise((resolve) => setTimeout(resolve, 25));
      ({ threads } = await this.adapter.request('threads'));
    }
    const thread = threadId
      ? threads.find((t) => t.id === threadId) || {
          id: threadId,
          name: 'Thread ' + threadId,
        }
      : threads[0];
    if (thread && !threads.some((t) => t.id === thread.id))
      threads.push(thread);
    if (!thread) return;
    const { stackFrames } = await this.adapter.request('stackTrace', {
      threadId: thread.id,
      startFrame: 0,
      levels: 80,
    });
    const frames = stackFrames.map((f) => ({
      ...f,
      local: f.source?.path === this.build.src,
    }));
    const frame = frames.find((f) => f.id === frameId) || frames[0];
    const scopes = frame
      ? (await this.adapter.request('scopes', { frameId: frame.id })).scopes
      : [];
    const groups = await Promise.all(
      scopes.map(async (s) => ({
        ...s,
        values:
          s.expensive || /register/i.test(s.name)
            ? []
            : (
                await this.adapter.request('variables', {
                  variablesReference: s.variablesReference,
                  start: 0,
                  count: 100,
                })
              ).variables,
      })),
    );
    if (this.phase !== 'paused' || this.epoch !== epoch) return;
    this.thread = thread.id;
    this.send('inspection', {
      epoch,
      thread: thread.id,
      threads,
      frames,
      frame: frame?.id,
      groups,
    });
  }
  async children(ref, epoch) {
    if (this.phase !== 'paused' || epoch !== this.epoch)
      throw Error('Frame has expired.');
    return (
      await this.adapter.request('variables', {
        variablesReference: ref,
        start: 0,
        count: 100,
      })
    ).variables;
  }
  async command(name) {
    if (name === 'pause') {
      if (this.phase !== 'running') return;
      // LLDB rejects a threads request while the target is running.
      const id = this.thread || this.events.at(-1)?.thread || 0;
      await this.adapter.request('pause', { threadId: id });
      return;
    }
    if (
      !['continue', 'stepIn', 'stepOut', 'next'].includes(name) ||
      this.phase !== 'paused'
    )
      return;
    const epoch = this.epoch;
    await this.adapter.request(name, {
      threadId: this.thread,
      singleThread: false,
      granularity: 'statement',
    });
    if (this.phase === 'paused' && epoch === this.epoch) this.resume();
  }
  async finish(phase, detail) {
    if (this.ended) return;
    this.ended = true;
    this.epoch++;
    clearInterval(this.poll);
    const a = this.adapter;
    if (a && !a.closed) {
      try {
        await a.request('disconnect', { terminateDebuggee: true });
      } catch {}
      a.child.kill();
    }
    this.drain();
    if (this.fd !== undefined) {
      fs.closeSync(this.fd);
      this.fd = undefined;
    }
    this.state(
      phase,
      detail ??
        (this.exitCode === undefined ? 'Stopped' : 'Exit ' + this.exitCode),
    );
    if (this.build) await this.build.clean();
  }
}
module.exports = { DebugSession };
