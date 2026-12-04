// Live interactive LLDB-DAP session for jump, until, thread return, expr (variable edits),
// and tape re-entry (boobug-game-concept.md §6-1, §6-2, §6-5).
import { execFile } from 'node:child_process';
import { type FileHandle, mkdtemp, open, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type {
  LiveCommand,
  LiveSessionResult,
  LiveStartRequest,
  NativeEnd,
  NativeFrame,
  NativeHeapEvent,
  NativeStep,
  NativeValue,
  WritableRange,
} from '../../src/state/native/protocol.ts';
import { insideOneRange, MAX_WRITE_BYTES, OUTSIDE_ERROR } from '../../src/state/mem-edit.ts';
import { FRAME_GONE_ERROR } from '../../src/state/value-edit.ts';
import { DapClient } from './dap.ts';
import { type DapFrame, type DapVariable, fnName, observeVariable, readLiveMemory } from './observe.ts';
import { TerminalHub } from './terminal.ts';
import { compileProject, tools } from './trace.ts';

// A FIFO for the program's stdin. The bridge holds it open read-write, so the program's open
// for reading does not wait and the program sees end of input only when the bridge closes it.
async function openStdinPipe(file: string, initial: string): Promise<FileHandle> {
  await new Promise<void>((resolve, reject) => {
    execFile('mkfifo', ['-m', '600', file], (error) => (error ? reject(error) : resolve()));
  });
  const handle = await open(file, 'r+');
  if (initial.length > 0) await handle.write(initial);
  return handle;
}

const HEX_PREFIX = /^0x[0-9a-f]+/i;
const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

// Where a variable lives and how many bytes it takes, as chosen in inspector-value-edit 3.6:
// the address is `memoryReference`, else the leading hex of `&<name>`; the size is always
// `sizeof(<name>)` in the watch context. Returns null when either one cannot be read, so the
// variable stays out of the Writable_Range list and writes to it are refused.
async function variableSlot(
  dap: DapClient,
  frameId: number,
  v: DapVariable,
): Promise<WritableRange | null> {
  if (!IDENTIFIER.test(v.name)) return null;
  const evaluate = async (expression: string): Promise<string | null> => {
    try {
      const res = await dap.request<{ result?: string }>('evaluate', {
        expression,
        frameId,
        context: 'watch',
      });
      return res.result?.trim() ?? null;
    } catch {
      return null;
    }
  };
  const address =
    HEX_PREFIX.exec(v.memoryReference ?? '')?.[0] ??
    HEX_PREFIX.exec((await evaluate(`&${v.name}`)) ?? '')?.[0];
  if (address === undefined) return null;
  const sizeText = /^\d+/.exec((await evaluate(`sizeof(${v.name})`)) ?? '')?.[0];
  const size = sizeText === undefined ? 0 : Number(sizeText);
  if (!Number.isSafeInteger(size) || size <= 0) return null;
  return { address: address.toLowerCase(), size };
}

interface ActiveSession {
  readonly id: string;
  readonly dap: DapClient;
  readonly work: string;
  readonly srcRoot: string;
  readonly heapFile: string;
  threadId: number;
  output: string;
  printed: number;
  heapOffset: number;
  exitCode: number | null;
  ended: NativeEnd | null;
  readonly termination: Promise<void>;
  signalTermination(): void;
  lastFrames: DapFrame[];
  // Live heap blocks (address -> size), kept from the alloc/free events of readHeap.
  readonly liveMemory: Map<string, number>;
  // Addresses and byte sizes of the variables seen in the last capture. Server-only: these
  // bound memory writes and are never sent to the browser.
  varSlots: WritableRange[];
  breakpointFiles: Set<string>;
  // The write end of the program's stdin, null after end of input.
  stdin: FileHandle | null;
}

// Where a memory write may go (D8): the variables seen in the last capture and the live heap
// blocks, each block only as far as the bytes the capture reads (MAX_WRITE_BYTES).
function writableRanges(s: ActiveSession): WritableRange[] {
  const ranges = [...s.varSlots];
  for (const [address, size] of s.liveMemory) {
    if (size > 0) ranges.push({ address, size: Math.min(size, MAX_WRITE_BYTES) });
  }
  return ranges;
}

const IDLE_MS = 10 * 60_000;

export class LiveLldbManager {
  private current: ActiveSession | null = null;
  // Output of the live program for the Program terminal; cleared when a session starts.
  readonly program = new TerminalHub();
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private counter = 0;

  private touch(): void {
    if (this.idleTimer !== null) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      void this.stop();
    }, IDLE_MS);
  }

  async stop(sessionId?: string): Promise<void> {
    if (this.current === null) return;
    if (sessionId !== undefined && this.current.id !== sessionId) return;
    const target = this.current;
    this.current = null;
    await target.stdin?.close().catch(() => {});
    target.stdin = null;
    if (this.idleTimer !== null) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    await target.dap.request('disconnect', { terminateDebuggee: true }, 2000).catch(() => {});
    target.dap.kill();
    await rm(target.work, { recursive: true, force: true }).catch(() => {});
  }

  private async readHeap(s: ActiveSession): Promise<NativeHeapEvent[]> {
    const size = (await stat(s.heapFile).catch(() => ({ size: s.heapOffset }))).size;
    if (size <= s.heapOffset) return [];
    const text = (await readFile(s.heapFile, 'utf8')).slice(s.heapOffset);
    s.heapOffset = size;
    const events = text
      .split('\n')
      .filter((r) => r.length > 0)
      .map((r): NativeHeapEvent => {
        const [kind, ptr, bytes, line] = r.split(' ');
        return { kind: kind === 'free' ? 'free' : 'alloc', ptr: `0x${ptr}`, size: Number(bytes), line: Number(line) };
      });
    for (const event of events) {
      if (event.kind === 'alloc') s.liveMemory.set(event.ptr, event.size);
      else s.liveMemory.delete(event.ptr);
    }
    return events;
  }

  private async capture(s: ActiveSession): Promise<NativeStep> {
    const { stackFrames } = await s.dap.request<{ stackFrames: DapFrame[] }>('stackTrace', {
      threadId: s.threadId,
      levels: 64,
    });
    const isUser = (f: DapFrame | undefined) => f?.source?.path?.startsWith(`${s.srcRoot}/`) === true;
    const user = stackFrames.filter(isUser);
    s.lastFrames = user;
    const frames: NativeFrame[] = [];
    const slots: WritableRange[] = [];
    for (const f of [...user].reverse()) {
      const vars: Record<string, NativeValue> = {};
      const { scopes } = await s.dap.request<{ scopes: { name: string; variablesReference: number }[] }>(
        'scopes',
        { frameId: f.id },
      );
      const locals = scopes.find((sc) => /local/i.test(sc.name));
      if (locals !== undefined && locals.variablesReference > 0) {
        const { variables } = await s.dap.request<{ variables: DapVariable[] }>('variables', {
          variablesReference: locals.variablesReference,
        });
        // Same limits as the recorded run (trace.ts): 64 children per frame.
        const budget = { n: 64 };
        for (const v of variables) {
          vars[v.name] = await observeVariable(s.dap, v, 0, budget);
          const slot = await variableSlot(s.dap, f.id, v);
          if (slot !== null) slots.push(slot);
        }
      }
      const file = (f.source?.path ?? '').slice(s.srcRoot.length + 1);
      frames.push({ fn: fnName(f), file, line: f.line, vars });
    }
    s.varSlots = slots;
    const heap = await this.readHeap(s);
    const memory = await readLiveMemory(s.dap, s.liveMemory);
    const out = s.output.slice(s.printed);
    s.printed = s.output.length;
    return { frames, heap, output: out, memory };
  }

  private async settleStop(
    s: ActiveSession,
    stop: { event: string; body: Record<string, unknown> },
  ): Promise<{ step: NativeStep | null; end: NativeEnd | null }> {
    let cur = stop;
    for (let guard = 0; guard < 16; guard += 1) {
      if (cur.event !== 'stopped') {
        if (cur.event === 'exited') await s.termination;
        const heap = await this.readHeap(s);
        const output = s.output.slice(s.printed);
        s.printed = s.output.length;
        const end: NativeEnd = { status: 'terminated', exitCode: s.exitCode, message: null, line: null, heap, output };
        s.ended = end;
        return { step: null, end };
      }
      s.threadId = Number(cur.body.threadId ?? s.threadId);
      const reason = String(cur.body.reason ?? '');
      const { stackFrames } = await s.dap.request<{ stackFrames: DapFrame[] }>('stackTrace', {
        threadId: s.threadId,
        levels: 64,
      });
      const isUser = (f: DapFrame | undefined) => f?.source?.path?.startsWith(`${s.srcRoot}/`) === true;
      const user = stackFrames.filter(isUser);
      if (
        reason === 'exception' ||
        reason === 'signal' ||
        (reason !== 'step' && reason !== 'breakpoint' && reason !== 'function breakpoint' && reason !== 'entry')
      ) {
        const snap = await this.capture(s);
        const end: NativeEnd = {
          status: 'error',
          exitCode: null,
          message: String(cur.body.description ?? cur.body.text ?? reason),
          line: user[0]?.line ?? null,
        };
        s.ended = end;
        return { step: snap, end };
      }
      if (user.length === 0 || !isUser(stackFrames[0])) {
        const next = s.dap.waitFor(['stopped', 'exited', 'terminated']);
        const leave = user.length === 0 ? 'continue' : 'stepOut';
        await s.dap.request(leave, { threadId: s.threadId }).catch(() =>
          s.dap.request('continue', { threadId: s.threadId }),
        );
        cur = await next;
        continue;
      }
      return { step: await this.capture(s), end: null };
    }
    return { step: await this.capture(s), end: null };
  }

  async start(req: LiveStartRequest): Promise<LiveSessionResult> {
    await this.stop();
    const { clang, lldbDap } = await tools();
    if (clang === null) return { ok: false, stage: 'bridge', message: 'clang was not found on this computer.' };
    if (lldbDap === null) return { ok: false, stage: 'bridge', message: 'lldb-dap was not found (install Xcode or LLVM).' };

    const work = await realpath(await mkdtemp(path.join(tmpdir(), 'boobug-live-')));
    const built = await compileProject(req.request, work);
    if (!built.ok) {
      await rm(work, { recursive: true, force: true }).catch(() => {});
      return { ok: false, stage: 'compile', diagnostics: built.diagnostics, message: built.message };
    }

    const heapFile = path.join(work, 'heap.log');
    const stdinFile = path.join(work, 'stdin.txt');
    await writeFile(heapFile, '');
    this.program.reset();
    let stdin: FileHandle;
    try {
      stdin = await openStdinPipe(stdinFile, req.request.stdin);
    } catch (error) {
      await rm(work, { recursive: true, force: true }).catch(() => {});
      return { ok: false, stage: 'bridge', message: `Could not make the stdin pipe: ${String(error)}` };
    }

    const dap = new DapClient(lldbDap);
    const id = `live-${++this.counter}`;
    let signalTermination!: () => void;
    const termination = new Promise<void>((resolve) => { signalTermination = resolve; });
    const session: ActiveSession = {
      id,
      dap,
      work,
      srcRoot: path.join(work, 'src'),
      heapFile,
      threadId: 1,
      output: '',
      printed: 0,
      heapOffset: 0,
      exitCode: null,
      ended: null,
      termination,
      signalTermination,
      lastFrames: [],
      liveMemory: new Map(),
      varSlots: [],
      breakpointFiles: new Set(),
      stdin,
    };
    dap.on('event', (name: string, body: Record<string, unknown>) => {
      if (name === 'output' && (body.category === 'stdout' || body.category === 'stderr')) {
        const text = String(body.output ?? '');
        session.output += text;
        if (this.current === session) this.program.write(text);
      }
      if (name === 'exited') {
        session.exitCode = Number(body.exitCode);
        if (this.current === session) this.program.exit(session.exitCode);
      }
      if (name === 'terminated') session.signalTermination();
    });
    this.current = session;
    this.touch();

    try {
      const initialized = dap.waitFor(['initialized']);
      await dap.request('initialize', {
        adapterID: 'lldb-dap',
        clientID: 'boobug',
        pathFormat: 'path',
        linesStartAt1: true,
        columnsStartAt1: true,
        supportsRunInTerminalRequest: false,
      });
      const launch = dap.request('launch', {
        program: built.binary,
        cwd: work,
        args: [...(req.request.args ?? [])],
        env: { BOOBUG_HEAP: heapFile },
        stopOnEntry: false,
        stdio: [stdinFile, null, null],
        // This lldb-dap ignores `stdio`; target.input-path gives the program its stdin.
        initCommands: [
          'settings set target.process.thread.step-avoid-regexp ^(bb_|__)',
          `settings set target.input-path "${stdinFile}"`,
        ],
      });
      await initialized;
      if (req.target !== undefined) {
        // Fast native-speed re-entry (§6-5): temporary breakpoint with hitCondition.
        await dap.request('setBreakpoints', {
          source: { path: path.join(session.srcRoot, req.target.file) },
          breakpoints: [{ line: req.target.line, hitCondition: String(Math.max(1, req.target.hitCount)) }],
        });
      } else {
        await dap.request('setFunctionBreakpoints', { breakpoints: [{ name: 'main' }] });
        if (req.breakpoints !== undefined) {
          await this.applyBreakpoints(session, req.breakpoints);
        }
      }
      const firstStop = dap.waitFor(['stopped', 'exited', 'terminated']);
      await dap.request('configurationDone');
      await launch;

      const steps: NativeStep[] = [];
      let settled = await this.settleStop(session, await firstStop);
      if (settled.step !== null) steps.push(settled.step);

      if (req.target !== undefined) {
        // Clear the temporary re-entry breakpoint and restore user breakpoints.
        await dap.request('setBreakpoints', {
          source: { path: path.join(session.srcRoot, req.target.file) },
          breakpoints: [],
        }).catch(() => {});
        if (req.breakpoints !== undefined) {
          await this.applyBreakpoints(session, req.breakpoints);
        }
      } else {
        const target = Math.max(0, req.targetStep ?? 0);
        while (settled.end === null && steps.length <= target) {
          const next = dap.waitFor(['stopped', 'exited', 'terminated']);
          await dap.request('stepIn', { threadId: session.threadId, granularity: 'line' });
          settled = await this.settleStop(session, await next);
          if (settled.step !== null) steps.push(settled.step);
        }
      }

      return { ok: true, sessionId: id, steps, end: settled.end };
    } catch (error) {
      await this.stop(id);
      return { ok: false, stage: 'bridge', message: error instanceof Error ? error.message : String(error) };
    }
  }

  // Keyboard input from the Program terminal. Not queued behind LLDB commands: a step may be
  // waiting for exactly this input.
  async input(data: string): Promise<{ ok: boolean; message?: string }> {
    const s = this.current;
    if (s === null || s.ended !== null) return { ok: false, message: 'No live program is running.' };
    if (s.stdin === null) return { ok: false, message: 'Input was already closed (Ctrl+D).' };
    this.touch();
    await s.stdin.write(data);
    return { ok: true };
  }

  // Ctrl+D: the program reads end of input.
  async endInput(): Promise<{ ok: boolean }> {
    const s = this.current;
    if (s === null || s.stdin === null) return { ok: false };
    const handle = s.stdin;
    s.stdin = null;
    await handle.close().catch(() => {});
    return { ok: true };
  }

  private async applyBreakpoints(
    s: ActiveSession,
    byFile: Readonly<Record<string, readonly number[]>>,
  ): Promise<void> {
    const allFiles = new Set([...s.breakpointFiles, ...Object.keys(byFile)]);
    for (const rel of allFiles) {
      const lines = byFile[rel] ?? [];
      await s.dap.request('setBreakpoints', {
        source: { path: path.join(s.srcRoot, rel) },
        breakpoints: lines.map((line) => ({ line })),
      });
      if (lines.length > 0) s.breakpointFiles.add(rel);
      else s.breakpointFiles.delete(rel);
    }
  }

  async command(sessionId: string, cmd: LiveCommand): Promise<LiveSessionResult> {
    const s = this.current;
    if (s === null || s.id !== sessionId) {
      return { ok: false, stage: 'command', message: 'No active live LLDB session. Re-enter or start live debug first.' };
    }
    if (s.ended !== null) {
      return { ok: false, stage: 'command', message: 'The live LLDB process has already ended.' };
    }
    this.touch();
    const frameId = s.lastFrames[0]?.id;

    try {
      if (cmd.kind === 'breakpoints') {
        await this.applyBreakpoints(s, cmd.breakpoints);
        return { ok: true, sessionId: s.id, steps: [], end: null };
      }

      if (cmd.kind === 'step') {
        const dapCmd =
          cmd.mode === 'in'
            ? 'stepIn'
            : cmd.mode === 'over'
              ? 'next'
              : cmd.mode === 'out'
                ? 'stepOut'
                : 'continue';
        const next = s.dap.waitFor(['stopped', 'exited', 'terminated']);
        await s.dap.request(dapCmd, {
          threadId: s.threadId,
          ...(dapCmd === 'continue' ? {} : { granularity: 'line' }),
        });
        const settled = await this.settleStop(s, await next);
        return {
          ok: true,
          sessionId: s.id,
          steps: settled.step === null ? [] : [settled.step],
          end: settled.end,
        };
      }

      if (cmd.kind === 'jump') {
        // thread jump --line N (same function only; lldb refuses cross-function jumps without --force).
        const res = await s.dap.request<{ result?: string }>('evaluate', {
          expression: `thread jump --line ${Math.max(1, Math.floor(cmd.line))}`,
          frameId,
          context: 'repl',
        });
        const snap = await this.capture(s);
        return {
          ok: true,
          sessionId: s.id,
          steps: [snap],
          end: null,
          reply: res.result?.trim() || `Jumped to line ${cmd.line}`,
        };
      }

      if (cmd.kind === 'until') {
        const next = s.dap.waitFor(['stopped', 'exited', 'terminated']);
        const res = await s.dap.request<{ result?: string }>('evaluate', {
          expression: `thread until ${Math.max(1, Math.floor(cmd.line))}`,
          frameId,
          context: 'repl',
        });
        const settled = await this.settleStop(s, await next);
        return {
          ok: true,
          sessionId: s.id,
          steps: settled.step === null ? [] : [settled.step],
          end: settled.end,
          reply: res.result?.trim() || `Ran until line ${cmd.line}`,
        };
      }

      if (cmd.kind === 'return') {
        const expr = cmd.value && cmd.value.trim().length > 0 ? `thread return ${cmd.value.trim()}` : 'thread return';
        const res = await s.dap.request<{ result?: string }>('evaluate', {
          expression: expr,
          frameId,
          context: 'repl',
        });
        const snap = await this.capture(s);
        return {
          ok: true,
          sessionId: s.id,
          steps: [snap],
          end: null,
          reply: res.result?.trim() || `Returned from function`,
        };
      }

      if (cmd.kind === 'setValue') {
        // lastFrames is top-first (user files only) from the last capture; the process has not
        // moved since. cmd.frame counts from the bottom (main = 0).
        const user = s.lastFrames;
        const f = user.length === cmd.frames ? user[user.length - 1 - cmd.frame] : undefined;
        if (f === undefined || fnName(f) !== cmd.fn) {
          return { ok: false, stage: 'command', message: FRAME_GONE_ERROR };
        }
        // path and value passed parseSetValue in plugin.ts. They go only in a DAP field (12.8).
        await s.dap.request('evaluate', {
          expression: `(${cmd.path}) = (${cmd.value})`,
          frameId: f.id,
          context: 'watch',
        });
        const snap = await this.capture(s);
        return { ok: true, sessionId: s.id, steps: [snap], end: null };
      }

      if (cmd.kind === 'writeMemory') {
        const start = BigInt(cmd.address);
        if (!insideOneRange(writableRanges(s), start, cmd.bytes.length)) {
          return { ok: false, stage: 'command', message: OUTSIDE_ERROR };
        }
        // The bytes go only in a DAP field (12.8).
        await s.dap.request('writeMemory', {
          memoryReference: `0x${start.toString(16)}`,
          offset: 0,
          data: Buffer.from(Uint8Array.from(cmd.bytes)).toString('base64'),
        });
        const snap = await this.capture(s);
        return { ok: true, sessionId: s.id, steps: [snap], end: null };
      }

      // expr: evaluate expression or mutate variable (e.g., `n = 5`, `free(p)`).
      const res = await s.dap.request<{ result?: string }>('evaluate', {
        expression: cmd.expression,
        frameId,
        context: 'repl',
      });
      const snap = await this.capture(s);
      return {
        ok: true,
        sessionId: s.id,
        steps: [snap],
        end: null,
        reply: res.result?.trim() || 'OK',
      };
    } catch (error) {
      return {
        ok: false,
        stage: 'command',
        message: error instanceof Error ? error.message : String(error),
      };
    }
  }
}
