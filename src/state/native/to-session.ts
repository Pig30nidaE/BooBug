// Turns a run recorded by the native bridge into a Session, so stepping, rewinding, the
// timeline, breakpoints (Continue), line-end values and the map work as with the TS
// interpreter. The whole run is recorded up front; stepping moves through it.
import type { Frame, FunctionDef, HeapBlock, Program, Snapshot } from '../../interp/types.ts';
import { blankBlockComments } from '../directives.ts';
import type { Session } from '../session.ts';
import type { NativeEnd, NativeFrame, NativeRunResult, NativeStep } from './protocol.ts';

type OkResult = Extract<NativeRunResult, { ok: true }>;

const KEYWORDS = new Set(['if', 'while', 'for', 'switch', 'return', 'sizeof', 'else', 'do']);

// Function definitions of a C file, for the map rooms: "name(...) {" at the start of a line
// (the brace may be on the next line). Bodies stay empty: the map only needs the names.
export function functionsOf(source: string): FunctionDef[] {
  const lines = blankBlockComments(source).split('\n');
  const found: FunctionDef[] = [];
  const head = /^[A-Za-z_][\w\s*]*?\b([A-Za-z_]\w*)\s*\(([^;{}]*)\)\s*(\{.*)?$/;
  lines.forEach((text, i) => {
    if (/^\s/.test(text) || text.trimStart().startsWith('#')) return;
    const m = head.exec(text.replace(/\/\/.*$/, '').trimEnd());
    if (m === null || KEYWORDS.has(m[1])) return;
    const opens = m[3] !== undefined || (lines[i + 1] ?? '').trim().startsWith('{');
    if (!opens) return;
    const params = m[2]
      .split(',')
      .map((p) => /([A-Za-z_]\w*)\s*(\[\s*\])?\s*$/.exec(p.trim())?.[1] ?? '')
      .filter((p) => p !== '' && p !== 'void');
    found.push({ name: m[1], params, line: i + 1, body: [] });
  });
  return found;
}

// The file and line a step is at: prefer the top frame's own file/line (multi-file project),
// falling back to mainPath when the top frame is outside the project.
function topLocation(frames: readonly NativeFrame[], mainPath: string): { file?: string; line?: number } {
  const top = frames[frames.length - 1];
  if (top !== undefined && top.file.length > 0) return { file: top.file, line: top.line };
  for (let i = frames.length - 1; i >= 0; i -= 1) {
    if (frames[i].file === mainPath) return { file: frames[i].file, line: frames[i].line };
  }
  return { line: top?.line };
}

interface HeapState {
  blocks: HeapBlock[];
  byPtr: Map<string, number>;
  nextId: number;
}

function applyHeap(heap: HeapState, step: NativeStep, fn: string): void {
  for (const e of step.heap) {
    if (e.kind === 'alloc') {
      const id = heap.nextId;
      heap.nextId += 1;
      heap.byPtr.set(e.ptr.toLowerCase(), id);
      heap.blocks = [...heap.blocks, { id, size: e.size, freed: false, allocLine: e.line, allocFn: fn }];
    } else {
      const id = heap.byPtr.get(e.ptr.toLowerCase());
      if (id === undefined) continue;
      heap.byPtr.delete(e.ptr.toLowerCase());
      heap.blocks = heap.blocks.map((b) => (b.id === id ? { ...b, freed: true } : b));
    }
  }
}

// Integer variables only (Frame.vars is numbers). A pointer to a heap block shows that
// block's number, like malloc in the TS interpreter, so the map can link them.
function frameOf(f: NativeFrame, byPtr: ReadonlyMap<string, number>): Frame {
  const vars: Record<string, number> = {};
  for (const [name, v] of Object.entries(f.vars)) {
    if (v.num === null) continue;
    const block = /^0x/i.test(v.text) ? byPtr.get(`0x${BigInt(v.text).toString(16)}`) : undefined;
    if (block !== undefined) vars[name] = block;
    else if (Number.isSafeInteger(v.num)) vars[name] = v.num;
  }
  return { fn: f.fn, vars, cont: [], pending: null, file: f.file, line: f.line };
}

export function nativeSession(source: string, mainPath: string, run: OkResult): Session {
  const functions = functionsOf(source);
  const program: Program = { functions };
  const heap: HeapState = { blocks: [], byPtr: new Map(), nextId: 1 };
  const log: Snapshot[] = [];
  let stdout = '';
  run.steps.forEach((step, i) => {
    const top = step.frames[step.frames.length - 1];
    applyHeap(heap, step, top?.fn ?? 'main');
    stdout += step.output.replace(/\r\n/g, '\n');
    const loc = topLocation(step.frames, mainPath);
    log.push({
      step: i,
      status: 'running',
      frames: step.frames.map((f) => frameOf(f, heap.byPtr)),
      heap: heap.blocks,
      nextBlockId: heap.nextId,
      returnValue: null,
      error: null,
      file: loc.file,
      line: loc.line,
      stdout,
    });
  });
  const last = log[log.length - 1];
  const end = run.end;
  log.push({
    step: log.length,
    status: end.status,
    frames: end.status === 'error' && last !== undefined ? last.frames : [],
    heap: heap.blocks,
    nextBlockId: heap.nextId,
    returnValue: end.status === 'terminated' ? end.exitCode : null,
    error:
      end.status === 'error'
        ? { line: end.line ?? last?.line ?? 1, message: end.message ?? 'The program stopped' }
        : null,
    line: end.status === 'error' ? (end.line ?? last?.line) : undefined,
    stdout,
  });
  // The map expects main among the functions.
  if (!functions.some((f) => f.name === 'main')) functions.push({ name: 'main', params: [], line: 1, body: [] });
  return { source, program, log, selected: 0, notice: null, native: true };
}

// Builds a native Session from a live interactive LLDB start (paused at the last recorded step).
export function liveNativeSession(
  source: string,
  mainPath: string,
  steps: readonly NativeStep[],
  end: NativeEnd | null,
): Session {
  const functions = functionsOf(source);
  if (!functions.some((f) => f.name === 'main')) {
    functions.push({ name: 'main', params: [], line: 1, body: [] });
  }
  const program: Program = { functions };
  const heap: HeapState = { blocks: [], byPtr: new Map(), nextId: 1 };
  const log: Snapshot[] = [];
  let stdout = '';
  steps.forEach((step, i) => {
    const top = step.frames[step.frames.length - 1];
    applyHeap(heap, step, top?.fn ?? 'main');
    stdout += step.output.replace(/\r\n/g, '\n');
    const loc = topLocation(step.frames, mainPath);
    log.push({
      step: i,
      status: 'running',
      frames: step.frames.map((f) => frameOf(f, heap.byPtr)),
      heap: heap.blocks,
      nextBlockId: heap.nextId,
      returnValue: null,
      error: null,
      file: loc.file,
      line: loc.line,
      stdout,
    });
  });
  if (end !== null) {
    const last = log[log.length - 1];
    log.push({
      step: log.length,
      status: end.status,
      frames: end.status === 'error' && last !== undefined ? last.frames : [],
      heap: heap.blocks,
      nextBlockId: heap.nextId,
      returnValue: end.status === 'terminated' ? end.exitCode : null,
      error:
        end.status === 'error'
          ? { line: end.line ?? last?.line ?? 1, message: end.message ?? 'The program stopped' }
          : null,
      line: end.status === 'error' ? (end.line ?? last?.line) : undefined,
      stdout,
    });
  }
  if (log.length === 0) {
    log.push({
      step: 0,
      status: 'running',
      frames: [{ fn: 'main', vars: {}, cont: [], pending: null }],
      heap: [],
      nextBlockId: 1,
      returnValue: null,
      error: null,
      stdout: '',
    });
  }
  return { source, program, log, selected: log.length - 1, notice: null, native: true };
}

// Appends new live LLDB step(s) (from jump, until, thread return, expr, step) onto a Session.
export function appendLiveSteps(
  session: Session,
  mainPath: string,
  steps: readonly NativeStep[],
  end: NativeEnd | null,
): Session {
  const prefix = session.log.slice(0, session.selected + 1);
  const last = prefix[prefix.length - 1];
  const heap: HeapState = {
    blocks: last ? [...last.heap] : [],
    byPtr: new Map(),
    nextId: last?.nextBlockId ?? 1,
  };
  let stdout = last?.stdout ?? '';
  const log = [...prefix];
  for (const step of steps) {
    const top = step.frames[step.frames.length - 1];
    applyHeap(heap, step, top?.fn ?? 'main');
    stdout += step.output.replace(/\r\n/g, '\n');
    const loc = topLocation(step.frames, mainPath);
    log.push({
      step: log.length,
      status: 'running',
      frames: step.frames.map((f) => frameOf(f, heap.byPtr)),
      heap: heap.blocks,
      nextBlockId: heap.nextId,
      returnValue: null,
      error: null,
      file: loc.file,
      line: loc.line,
      stdout,
    });
  }
  if (end !== null) {
    const prev = log[log.length - 1];
    log.push({
      step: log.length,
      status: end.status,
      frames: end.status === 'error' && prev !== undefined ? prev.frames : [],
      heap: heap.blocks,
      nextBlockId: heap.nextId,
      returnValue: end.status === 'terminated' ? end.exitCode : null,
      error:
        end.status === 'error'
          ? { line: end.line ?? prev?.line ?? 1, message: end.message ?? 'The program stopped' }
          : null,
      line: end.status === 'error' ? (end.line ?? prev?.line) : undefined,
      stdout,
    });
  }
  return { ...session, log, selected: log.length - 1, native: true };
}
