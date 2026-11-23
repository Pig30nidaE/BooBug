// Reachability probe: run a built program once under lldb-dap with temporary breakpoints
// and report which points were reached. A point is removed as soon as it is hit, so a point
// inside a loop stops once. `hitCondition` (DAP) picks which hit stops: "3" stops on the
// third time the line runs. Used after a code change to check what the new code reaches,
// and to compare two versions (regression).
const { Adapter } = require('../dap.cjs');

/**
 * @typedef {{ id: string, file: string, line: number, hitCondition?: number | string, capture?: boolean }} ReachPoint
 * @typedef {{ id: string, reached: boolean, line?: number, verified?: boolean, at?: number, thread?: number,
 *   fn?: string, vars?: Record<string, string> }} ReachResult
 */

/**
 * @param {{
 *   build: { binary: string, adapter: string, log?: string },
 *   points: ReachPoint[],
 *   cwd: string,
 *   stdinFile?: string,
 *   args?: string[],
 *   env?: Record<string, string>,
 *   timeoutMs?: number,
 * }} req
 * @returns {Promise<{ status: 'exited' | 'timeout' | 'crashed' | 'error', exitCode?: number, reason?: string,
 *   ms: number, stops: number, points: ReachResult[], output: string }>}
 */
async function probeReach({ build, points, cwd, stdinFile, args = [], env = {}, timeoutMs = 10000 }) {
  const started = Date.now();
  const a = new Adapter(build.adapter);
  const results = new Map(points.map((p) => [p.id, { id: p.id, reached: false }]));
  const armed = new Map(); // file -> points still waiting
  for (const p of points) {
    if (!armed.has(p.file)) armed.set(p.file, []);
    armed.get(p.file).push(p);
  }
  const byId = new Map(); // DAP breakpoint id -> point
  const output = [];
  let status = 'exited',
    exitCode,
    reason,
    stops = 0,
    finished;
  const done = new Promise((resolve) => (finished = resolve));

  /** Set the breakpoints still armed in one file. DAP replaces all breakpoints of the file. */
  async function arm(file) {
    const list = armed.get(file) || [];
    const res = await a.request('setBreakpoints', {
      source: { path: file },
      breakpoints: list.map((p) => (p.hitCondition ? { line: p.line, hitCondition: String(p.hitCondition) } : { line: p.line })),
    });
    (res.breakpoints || []).forEach((bp, i) => {
      const p = list[i];
      if (!p) return;
      if (bp.id != null) byId.set(bp.id, p);
      const r = results.get(p.id);
      if (!r.reached) Object.assign(r, { line: bp.line ?? p.line, verified: Boolean(bp.verified) });
    });
  }

  async function capture(threadId) {
    const { stackFrames } = await a.request('stackTrace', { threadId, levels: 1 });
    const frame = stackFrames[0];
    const vars = {};
    const { scopes } = await a.request('scopes', { frameId: frame.id });
    for (const s of scopes.filter((s) => !s.expensive && !/register/i.test(s.name))) {
      const { variables } = await a.request('variables', { variablesReference: s.variablesReference, count: 64 });
      for (const v of variables) vars[v.name] = String(v.value).slice(0, 512);
    }
    return { fn: frame.name, vars };
  }

  // Threads can hit breakpoints at nearly the same time; lldb-dap then sends one `stopped`
  // per thread. Handle stops one at a time and send a single `continue` per batch.
  const stopQueue = [];
  let draining = false;
  function onStopped(body) {
    stopQueue.push(body);
    if (!draining) return drain();
  }
  async function drain() {
    draining = true;
    try {
      while (stopQueue.length) {
        const batch = stopQueue.splice(0);
        const files = new Set();
        for (const body of batch) {
          stops++;
          if (body.reason !== 'breakpoint') {
            status = 'crashed';
            reason = body.description || body.text || body.reason;
            await a.request('disconnect', { terminateDebuggee: true }).catch(() => {});
            return finished();
          }
          for (const p of (body.hitBreakpointIds || []).map((id) => byId.get(id)).filter(Boolean)) {
            const r = results.get(p.id);
            if (r.reached) continue;
            Object.assign(r, { reached: true, at: Date.now() - started, thread: body.threadId });
            if (p.capture) Object.assign(r, await capture(body.threadId));
            // Temporary: take the point out so it never stops again.
            armed.set(p.file, armed.get(p.file).filter((q) => q !== p));
            files.add(p.file);
          }
        }
        for (const file of files) await arm(file);
        if (stopQueue.length) continue; // more stops arrived meanwhile: handle them before resuming
        await a.request('continue', { threadId: batch.at(-1).threadId }).catch((e) => {
          if (!/running|not stopped|invalid thread/i.test(e.message)) throw e;
        });
      }
    } finally {
      draining = false;
    }
  }

  a.on('event', (name, body) => {
    const step = (() => {
      if (name === 'initialized')
        return (async () => {
          for (const file of armed.keys()) await arm(file);
          await a.request('configurationDone');
        })();
      if (name === 'stopped') return onStopped(body);
      if (name === 'output' && !['console', 'telemetry', 'important'].includes(body.category)) output.push(body.output);
      if (name === 'exited') exitCode = body.exitCode;
      if (name === 'terminated') finished();
    })();
    step?.catch((e) => {
      status = 'error';
      reason = e.message;
      finished();
    });
  });
  a.on('closed', () => finished());

  const timer = setTimeout(() => {
    status = 'timeout';
    a.request('disconnect', { terminateDebuggee: true }).catch(() => {});
    setTimeout(finished, 1000).unref();
  }, timeoutMs);
  try {
    await a.request('initialize', {
      adapterID: 'lldb-dap',
      clientID: 'boobug-reach',
      pathFormat: 'path',
      linesStartAt1: true,
      columnsStartAt1: true,
      supportsRunInTerminalRequest: false,
    });
    const launch = a.request('launch', {
      program: build.binary,
      cwd,
      args,
      env: { ...(build.log ? { BOOBUG_TRACE: build.log } : {}), ASAN_OPTIONS: 'detect_leaks=0', ...env },
      stopOnEntry: false,
      // launch's `stdio` did not feed stdin with this lldb-dap (E0); the target setting does.
      initCommands: stdinFile ? [`settings set target.input-path ${JSON.stringify(stdinFile)}`] : [],
    });
    launch.catch((e) => {
      status = 'error';
      reason = e.message;
      finished();
    });
    await done;
  } catch (e) {
    status = 'error';
    reason = e.message;
  } finally {
    clearTimeout(timer);
    await a.request('disconnect', { terminateDebuggee: true }).catch(() => {});
    a.child.kill();
  }
  return { status, exitCode, reason, ms: Date.now() - started, stops, points: [...results.values()], output: output.join('') };
}

/** Points whose reachability differs between two probe results (same point ids). */
function compareReach(before, after) {
  const was = new Map(before.points.map((p) => [p.id, p.reached]));
  return after.points
    .filter((p) => was.has(p.id) && was.get(p.id) !== p.reached)
    .map((p) => ({ id: p.id, change: p.reached ? 'now reached' : 'no longer reached' }));
}

module.exports = { probeReach, compareReach };
