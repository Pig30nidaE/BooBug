// Compiles a C program (the main file plus the folder's .c files it needs) with clang and records its run under lldb-dap, one source line per step:
// the user's stack frames with their variables, heap events from the malloc shim, and output.
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  NativeCheckResult,
  NativeDiagnostic,
  NativeEnd,
  NativeFrame,
  NativeHeapEvent,
  NativeHealth,
  NativeRunRequest,
  NativeRunResult,
  NativeStep,
  NativeValue,
} from '../../src/state/native/protocol.ts';
import { DapClient } from './dap.ts';
import { HOOKS_C, HOOKS_H } from './heap-shim.ts';

const exec = promisify(execFile);
export const DEFAULT_MAX_STEPS = 3000;
const RUN_TIMEOUT_MS = 60_000;

async function which(cmd: string, args: string[]): Promise<string | null> {
  try {
    return (await exec(cmd, args, { timeout: 10_000 })).stdout.trim() || null;
  } catch {
    return null;
  }
}

let toolCache: Promise<NativeHealth> | null = null;
export function tools(): Promise<NativeHealth> {
  toolCache ??= (async () => {
    const clang = await which('clang', ['--version']);
    const lldbDap =
      (await which('xcrun', ['-f', 'lldb-dap'])) ?? (await which('which', ['lldb-dap']));
    return { clang: clang?.split('\n')[0] ?? null, lldbDap };
  })();
  return toolCache;
}

// A project path that stays inside the work folder.
function safePath(p: string): string | null {
  if (p.length === 0 || p.startsWith('/') || p.includes('\\')) return null;
  const parts = p.split('/');
  return parts.every((s) => s !== '' && s !== '.' && s !== '..') ? p : null;
}

// "main.c:4:12: error: use of undeclared identifier 'x'"
export function parseDiagnostics(stderr: string, file: string): NativeDiagnostic[] {
  const out: NativeDiagnostic[] = [];
  const re = /^(.+?):(\d+):(\d+): (error|warning|fatal error): (.*)$/gm;
  for (const m of stderr.matchAll(re)) {
    if (path.basename(m[1]) !== path.basename(file) && !m[1].endsWith(file)) continue;
    out.push({
      file,
      line: Number(m[2]),
      column: Number(m[3]),
      severity: m[4] === 'warning' ? 'warning' : 'error',
      message: m[5],
    });
  }
  return out;
}

// Parses diagnostics for any project file under `srcRoot`, preserving its relative path.
export function parseProjectDiagnostics(stderr: string, srcRoot: string): NativeDiagnostic[] {
  const prefix = `${srcRoot.replace(/\/$/, '')}/`;
  const out: NativeDiagnostic[] = [];
  const re = /^(.+?):(\d+):(\d+): (error|warning|fatal error): (.*)$/gm;
  for (const m of stderr.matchAll(re)) {
    const raw = m[1];
    const rel = raw.startsWith(prefix) ? raw.slice(prefix.length) : path.basename(raw);
    if (rel === 'boobug_hooks.h' || rel === 'boobug_hooks.c') continue;
    out.push({
      file: rel,
      line: Number(m[2]),
      column: Number(m[3]),
      severity: m[4] === 'warning' ? 'warning' : 'error',
      message: m[5],
    });
  }
  return out;
}

// lldb shows ints as "3", chars as "'a'" or "97 'a'", pointers as "0x0000600000c04000".
export function toValue(value: string, type: string): NativeValue {
  const text = value;
  let num: number | null = null;
  if (/^-?\d+$/.test(value)) num = Number(value);
  else if (/^0x[0-9a-f]+$/i.test(value)) num = Number.parseInt(value, 16);
  else {
    const ch = /^(-?\d+) '/.exec(value) ?? null;
    if (ch !== null) num = Number(ch[1]);
    else if (/^'(.|\\.)'$/.test(value)) num = value.length === 3 ? value.charCodeAt(1) : null;
  }
  return { text, num: num !== null && Number.isFinite(num) ? num : null, type };
}

interface DapFrame {
  id: number;
  name: string;
  line: number;
  source?: { path?: string };
}

interface DapVariable {
  name: string;
  value: string;
  type?: string;
  variablesReference?: number;
}

// A .c file with its own main() is another program (a test, a bonus driver), never linked in.
const DEFINES_MAIN = /^[ \t]*(?:int|void)[ \t]+main[ \t]*\(/m;

// "nm -g" lines: "0000000000000000 T _push" (defined) and "                 U _malloc".
export function objectSymbols(nmOutput: string): { defined: Set<string>; undefined: Set<string> } {
  const defined = new Set<string>();
  const undef = new Set<string>();
  for (const line of nmOutput.split('\n')) {
    const m = /^\s*(?:[0-9a-f]+\s+)?([A-Za-z])\s+(\S+)$/.exec(line);
    if (m === null) continue;
    if (m[1] === 'U') undef.add(m[2]);
    else if (m[1] !== m[1].toLowerCase() || m[1] === 'b' || m[1] === 'd') defined.add(m[2]);
  }
  return { defined, undefined: undef };
}

interface UnitSymbols {
  object: string;
  defined: Set<string>;
  undefined: Set<string>;
}

// The objects to link with main: start from main's undefined symbols and add, in order, the
// first object that defines one of them, unless it would define a symbol twice (a bonus copy
// of the same functions). Objects nothing asks for are left out.
export function pickObjects(main: UnitSymbols, candidates: readonly UnitSymbols[]): string[] {
  const defined = new Set(main.defined);
  const needed = new Set(main.undefined);
  const picked: string[] = [];
  const left = [...candidates];
  for (;;) {
    const i = left.findIndex(
      (c) =>
        [...c.defined].some((sym) => needed.has(sym) && !defined.has(sym)) &&
        ![...c.defined].some((sym) => defined.has(sym)),
    );
    if (i < 0) return picked;
    const [unit] = left.splice(i, 1);
    picked.push(unit.object);
    for (const sym of unit.defined) defined.add(sym);
    for (const sym of unit.undefined) needed.add(sym);
  }
}

async function symbolsOf(object: string, cwd: string): Promise<UnitSymbols> {
  const r = await exec('nm', ['-g', object], { cwd, maxBuffer: 4 * 2 ** 20 });
  return { object, ...objectSymbols(r.stdout) };
}

export async function compileProject(req: NativeRunRequest, work: string) {
  const mainPath = safePath(req.main.path);
  if (mainPath === null) throw new Error(`Bad file path "${req.main.path}"`);
  const others: string[] = [];
  for (const f of [...req.files, req.main]) {
    const p = safePath(f.path);
    if (p === null) continue;
    await mkdir(path.join(work, 'src', path.dirname(p)), { recursive: true });
    await writeFile(path.join(work, 'src', p), f.text);
    if (p !== mainPath && p.endsWith('.c') && !DEFINES_MAIN.test(f.text)) others.push(p);
  }
  await writeFile(path.join(work, 'boobug_hooks.h'), HOOKS_H);
  await writeFile(path.join(work, 'boobug_hooks.c'), HOOKS_C);
  const src = path.join(work, 'src', mainPath);
  const binary = path.join(work, 'program');
  const opts = { cwd: work, timeout: 30_000, maxBuffer: 4 * 2 ** 20 };
  const flags = (file: string) => [
    '-g', '-O0', '-fno-omit-frame-pointer', '-fno-color-diagnostics', '-Wall',
    '-iquote', path.join(work, 'src'), '-iquote', path.dirname(file),
    '-include', path.join(work, 'boobug_hooks.h'),
  ];
  let stderr = '';
  try {
    const r = await exec('clang', [...flags(src), '-c', src, '-o', 'main.o'], opts);
    stderr = r.stderr;
    await exec('clang', ['-O0', '-c', 'boobug_hooks.c', '-o', 'hooks.o'], opts);
  } catch (error) {
    const e = error as { stderr?: string; message: string };
    const text = e.stderr ?? e.message;
    return { ok: false as const, diagnostics: parseDiagnostics(text, mainPath), message: text.trim() };
  }
  // Other .c files of the folder: files next to main come first, then the rest by path. A file
  // that does not compile is skipped; if main needed it, the link error below says so.
  const dir = path.dirname(mainPath);
  // Plain code-point order, so "list.c" comes before "list_bonus.c".
  others.sort(
    (a, b) =>
      Number(path.dirname(b) === dir) - Number(path.dirname(a) === dir) || (a < b ? -1 : a > b ? 1 : 0),
  );
  const srcRoot = path.join(work, 'src');
  const units: UnitSymbols[] = [];
  const skipped: string[] = [];
  const siblingDiags: NativeDiagnostic[] = [];
  for (const [i, p] of others.entries()) {
    const file = path.join(srcRoot, p);
    const object = `unit${i}.o`;
    try {
      await exec('clang', [...flags(file), '-c', file, '-o', object], opts);
      units.push(await symbolsOf(object, work));
    } catch (error) {
      const e = error as { stderr?: string; message: string };
      const errText = e.stderr ?? e.message;
      siblingDiags.push(...parseProjectDiagnostics(errText, srcRoot));
      const firstErr = errText
        .split('\n')
        .find((l) => /: (?:fatal )?error:/.test(l));
      skipped.push(firstErr ? `${p} (${firstErr.replace(/^.*?:(\d+):\d+:\s*/, 'line $1: ')})` : p);
    }
  }
  try {
    const linked = units.length === 0 ? [] : pickObjects(await symbolsOf('main.o', work), units);
    await exec('clang', ['-g', 'main.o', ...linked, 'hooks.o', '-o', binary], opts);
  } catch (error) {
    const e = error as { stderr?: string; message: string };
    const text = (e.stderr ?? e.message).trim();
    const missing = [...text.matchAll(/^\s+"([^"]+)", referenced from:/gm)].map((m) => m[1]);
    let summary = text;
    if (missing.length > 0) {
      const list = missing.slice(0, 5).join(', ') + (missing.length > 5 ? ` (+${missing.length - 5} more)` : '');
      const note = skipped.length > 0 ? ` — failed to compile: ${skipped.slice(0, 3).join('; ')}` : '';
      summary = `Undefined symbols: ${list}${note}\n${text}`;
    }
    return {
      ok: false as const,
      diagnostics: [...parseProjectDiagnostics(text, srcRoot), ...siblingDiags],
      message: summary,
    };
  }
  return { ok: true as const, src, binary, warnings: parseProjectDiagnostics(stderr, srcRoot) };
}

// Syntax-only check of the request's main file with the same include paths and heap shim as
// a real run, so the editor shows clang's own errors and warnings for real C.
export async function checkNative(req: NativeRunRequest): Promise<NativeCheckResult> {
  const { clang } = await tools();
  if (clang === null) return { ok: false, message: 'clang was not found on this computer.' };
  const mainPath = safePath(req.main.path);
  if (mainPath === null) return { ok: false, message: `Bad file path "${req.main.path}"` };
  const work = await realpath(await mkdtemp(path.join(tmpdir(), 'boobug-check-')));
  try {
    for (const f of [...req.files, req.main]) {
      const p = safePath(f.path);
      if (p === null) continue;
      await mkdir(path.join(work, 'src', path.dirname(p)), { recursive: true });
      await writeFile(path.join(work, 'src', p), f.text);
    }
    await writeFile(path.join(work, 'boobug_hooks.h'), HOOKS_H);
    const srcRoot = path.join(work, 'src');
    const src = path.join(srcRoot, mainPath);
    const args = [
      '-fsyntax-only', '-fno-color-diagnostics', '-Wall',
      '-iquote', srcRoot, '-iquote', path.dirname(src),
      '-include', path.join(work, 'boobug_hooks.h'), src,
    ];
    let stderr = '';
    try {
      stderr = (await exec('clang', args, { cwd: work, timeout: 15_000, maxBuffer: 4 * 2 ** 20 })).stderr;
    } catch (error) {
      const e = error as { stderr?: string; message: string };
      if (e.stderr === undefined) return { ok: false, message: e.message };
      stderr = e.stderr;
    }
    return { ok: true, diagnostics: parseProjectDiagnostics(stderr, srcRoot) };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

export async function runNative(req: NativeRunRequest): Promise<NativeRunResult> {
  const started = Date.now();
  const { clang, lldbDap } = await tools();
  if (clang === null) return { ok: false, stage: 'bridge', message: 'clang was not found on this computer.' };
  if (lldbDap === null) return { ok: false, stage: 'bridge', message: 'lldb-dap was not found (install Xcode or LLVM).' };
  // realpath: on macOS /var is /private/var, and LLDB reports the resolved path.
  const work = await realpath(await mkdtemp(path.join(tmpdir(), 'boobug-run-')));
  try {
    const built = await compileProject(req, work);
    if (!built.ok) return { ok: false, stage: 'compile', diagnostics: built.diagnostics, message: built.message };
    const heapFile = path.join(work, 'heap.log');
    const stdinFile = path.join(work, 'stdin.txt');
    await writeFile(heapFile, '');
    await writeFile(stdinFile, req.stdin);
    const result = await trace(
      lldbDap,
      path.join(work, 'src'),
      built.binary,
      work,
      heapFile,
      stdinFile,
      req.args ?? [],
      req.maxSteps ?? DEFAULT_MAX_STEPS,
    );
    return { ok: true, ...result, warnings: built.warnings, ms: Date.now() - started };
  } catch (error) {
    return { ok: false, stage: 'bridge', message: error instanceof Error ? error.message : String(error) };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

async function trace(
  adapterPath: string,
  // Folder of the user's files: frames there are user code (main file and headers).
  srcRoot: string,
  binary: string,
  work: string,
  heapFile: string,
  stdinFile: string,
  args: readonly string[],
  maxSteps: number,
): Promise<{ steps: NativeStep[]; end: NativeEnd }> {
  const dap = new DapClient(adapterPath);
  const deadline = Date.now() + RUN_TIMEOUT_MS;
  let output = '';
  let exitCode: number | null = null;
  let heapOffset = 0;
  dap.on('event', (name: string, body: Record<string, unknown>) => {
    if (name === 'output' && (body.category === 'stdout' || body.category === 'stderr')) {
      output += String(body.output ?? '');
    }
    if (name === 'exited') exitCode = Number(body.exitCode);
  });
  async function newHeapEvents(): Promise<NativeHeapEvent[]> {
    const size = (await stat(heapFile)).size;
    if (size <= heapOffset) return [];
    const text = (await readFile(heapFile, 'utf8')).slice(heapOffset);
    heapOffset = size;
    return text
      .split('\n')
      .filter((r) => r.length > 0)
      .map((r) => {
        const [kind, ptr, bytes, line] = r.split(' ');
        return { kind: kind === 'free' ? 'free' : 'alloc', ptr: `0x${ptr}`, size: Number(bytes), line: Number(line) };
      });
  }
  try {
    const initialized = dap.waitFor(['initialized']);
    await dap.request('initialize', {
      adapterID: 'lldb-dap', clientID: 'boobug', pathFormat: 'path',
      linesStartAt1: true, columnsStartAt1: true, supportsRunInTerminalRequest: false,
    });
    const launch = dap.request('launch', {
      program: binary, cwd: work, args: [...args], env: { BOOBUG_HEAP: heapFile },
      stopOnEntry: false,
      stdio: [stdinFile, null, null],
      // This lldb-dap ignores `stdio`; target.input-path gives the program its stdin.
      initCommands: [
        'settings set target.process.thread.step-avoid-regexp ^(bb_|__)',
        `settings set target.input-path "${stdinFile}"`,
      ],
    });
    await initialized;
    await dap.request('setFunctionBreakpoints', { breakpoints: [{ name: 'main' }] });
    const firstStop = dap.waitFor(['stopped', 'exited', 'terminated']);
    await dap.request('configurationDone');
    await launch;
    let stop = await firstStop;
    const steps: NativeStep[] = [];
    let printed = 0;
    const liveMemory = new Map<string, number>();
    let end: NativeEnd | null = null;
    while (end === null) {
      if (stop.event !== 'stopped') {
        end = { status: 'terminated', exitCode, message: null, line: null };
        break;
      }
      const body = stop.body;
      const threadId = Number(body.threadId);
      const reason = String(body.reason ?? '');
      const { stackFrames } = await dap.request<{ stackFrames: DapFrame[] }>('stackTrace', { threadId, levels: 64 });
      const isUser = (f: DapFrame | undefined) => f?.source?.path?.startsWith(`${srcRoot}/`) === true;
      const user = stackFrames.filter(isUser);
      if (reason === 'exception' || reason === 'signal' || (reason !== 'step' && reason !== 'breakpoint' && reason !== 'function breakpoint' && reason !== 'entry')) {
        const top = user[0];
        const description = String(body.description ?? body.text ?? reason);
        steps.push(await snapshot(user));
        end = { status: 'error', exitCode: null, message: description, line: top?.line ?? null };
        break;
      }
      if (user.length === 0 || !isUser(stackFrames[0])) {
        // main returned (no user frame left): let the program finish. Inside a library
        // function called from user code: finish it and come back.
        const next = dap.waitFor(['stopped', 'exited', 'terminated']);
        const leave = user.length === 0 ? 'continue' : 'stepOut';
        await dap.request(leave, { threadId }).catch(() => dap.request('continue', { threadId }));
        stop = await next;
        continue;
      }
      steps.push(await snapshot(user));
      if (steps.length >= maxSteps || Date.now() > deadline) {
        end = { status: 'error', exitCode: null, message: `Step limit reached (${maxSteps} steps)`, line: user[0].line };
        break;
      }
      const next = dap.waitFor(['stopped', 'exited', 'terminated']);
      await dap.request('stepIn', { threadId, granularity: 'line' });
      stop = await next;
    }
    // Output and heap events after the last stop belong to the end.
    const tailHeap = await newHeapEvents();
    if (steps.length > 0 && (tailHeap.length > 0 || output.length > printed)) {
      const last = steps[steps.length - 1];
      steps[steps.length - 1] = { ...last, heap: [...last.heap, ...tailHeap], output: last.output + output.slice(printed) };
    }
    return { steps, end: end ?? { status: 'terminated', exitCode, message: null, line: null } };

    async function snapshot(user: DapFrame[]): Promise<NativeStep> {
      const frames: NativeFrame[] = [];
      for (const f of [...user].reverse()) {
        const vars: Record<string, NativeValue> = {};
        const { scopes } = await dap.request<{ scopes: { name: string; variablesReference: number }[] }>('scopes', { frameId: f.id });
        const locals = scopes.find((s) => /local/i.test(s.name));
        if (locals !== undefined && locals.variablesReference > 0) {
          const { variables } = await dap.request<{ variables: DapVariable[] }>('variables', { variablesReference: locals.variablesReference });
          let budget = 64;
          const readValue = async (v: DapVariable, depth: number): Promise<NativeValue> => {
            const value = toValue(v.value, v.type ?? '');
            // Do not dereference pointers just to decorate the scene.
            if (!v.variablesReference || /\*/.test(v.type ?? '') && !/\[/.test(v.type ?? '')) return value;
            if (depth >= 2 || budget <= 0) return { ...value, truncated: true };
            const result = await dap.request<{ variables: DapVariable[] }>('variables', {
              variablesReference: v.variablesReference, start: 0, count: Math.min(12, budget),
            });
            const children: Record<string, NativeValue> = {};
            for (const child of result.variables.slice(0, Math.min(12, budget))) {
              if (budget <= 0) break;
              budget -= 1;
              children[child.name] = await readValue(child, depth + 1);
            }
            return { ...value, children, truncated: result.variables.length >= 12 || budget <= 0 };
          };
          for (const v of variables) vars[v.name] = await readValue(v, 0);
        }
        const file = (f.source?.path ?? '').slice(srcRoot.length + 1);
        frames.push({ fn: f.name.replace(/\(.*$/, ''), file, line: f.line, vars });
      }
      const heap = await newHeapEvents();
      for (const event of heap) {
        if (event.kind === 'alloc') liveMemory.set(event.ptr, event.size);
        else liveMemory.delete(event.ptr);
      }
      const memory: Record<string, { bytes: number[]; truncated: boolean }> = {};
      for (const [address, size] of [...liveMemory].slice(-6)) {
        try {
          const count = Math.min(size, 32);
          const read = await dap.request<{ data?: string }>('readMemory', { memoryReference: address, count });
          if (read.data) {
            const bytes = [...Buffer.from(read.data, 'base64')];
            memory[address] = { bytes, truncated: bytes.length < size };
          }
        } catch { /* Unsupported/unreadable memory remains unknown; never synthesize bytes. */ }
      }
      const text = output.slice(printed);
      printed = output.length;
      return { frames, heap, output: text, memory };
    }
  } finally {
    dap.request('disconnect', { terminateDebuggee: true }, 2000).catch(() => {});
    setTimeout(() => dap.kill(), 500);
  }
}
