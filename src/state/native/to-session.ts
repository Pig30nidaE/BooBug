// Turns a run recorded by the native bridge into a Session, so stepping, rewinding, the
// timeline, breakpoints (Continue), line-end values and the map work as with the TS
// interpreter. The whole run is recorded up front; stepping moves through it.
import type { Frame, FunctionDef, HeapBlock, ObservedValue, Program, Snapshot } from '../../interp/types.ts';
import { blankBlockComments } from '../directives.ts';
import type { Session } from '../session.ts';
import type { NativeEnd, NativeFrame, NativeHeapEvent, NativeRunResult, NativeStep, NativeValue } from './protocol.ts';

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

function applyHeap(heap: HeapState, events: readonly NativeHeapEvent[], fn: string, file?: string): void {
  for (const e of events) {
    if (e.kind === 'alloc') {
      const id = heap.nextId;
      heap.nextId += 1;
      heap.byPtr.set(e.ptr.toLowerCase(), id);
      heap.blocks = [...heap.blocks, { id, size: e.size, freed: false, allocLine: e.line, allocFn: fn, allocFile: file, address: e.ptr.toLowerCase() }];
    } else {
      const id = heap.byPtr.get(e.ptr.toLowerCase());
      if (id === undefined) continue;
      heap.byPtr.delete(e.ptr.toLowerCase());
      heap.blocks = heap.blocks.map((b) => (b.id === id ? { ...b, freed: true } : b));
    }
  }
}

// Preserve display values even when the legacy numeric panels cannot represent them.
function observed(v: NativeValue, blocks: readonly HeapBlock[], old?: ObservedValue): ObservedValue {
  const pointer = v.type.includes('*') && !/\[\d*\]/.test(v.type);
  const match = pointer ? /^0x[0-9a-f]+/i.exec(v.text.trim()) : null;
  const address = match ? '0x' + BigInt(match[0]).toString(16)
    : pointer && /^(NULL|nullptr|0)$/.test(v.text) ? '0x0' : undefined;
  let target: ObservedValue['target'];
  if (address && address !== '0x0') {
    const value = BigInt(address);
    // A retained pointer keeps its allocation generation when an address is reused.
    const retained = old?.address === address && old.target
      ? blocks.find(block => block.id === old.target?.blockId) : undefined;
    const latest = blocks.findLast(block => block.address &&
      value >= BigInt(block.address) && value < BigInt(block.address) + BigInt(block.size));
    const reused = retained?.freed && latest && latest.id !== retained.id;
    const block = reused ? undefined : retained ?? latest;
    if (block?.address) target = {
      blockId: block.id, offset: Number(value - BigInt(block.address)), freed: block.freed,
    };
  }
  const children = v.children ? Object.fromEntries(Object.entries(v.children).map(([key, child]) =>
    [key, observed(child, blocks, old?.children?.[key])])) : undefined;
  return {
    kind: /unavailable|optimized out|not available/i.test(v.text) ? 'unavailable'
      : pointer ? 'pointer' : children || /\[|struct |union /.test(v.type) ? 'aggregate' : 'scalar',
    text: v.text, type: v.type, address, target, children, truncated: v.truncated,
  };
}

function frameOf(f: NativeFrame, heap: HeapState, id: string, previous?: Frame): Frame {
  const vars: Record<string, number> = {};
  const values: Record<string, ObservedValue> = {};
  for (const [name, v] of Object.entries(f.vars)) {
    values[name] = observed(v, heap.blocks, previous?.values?.[name]);
    if (v.num === null) continue;
    const block = values[name].target;
    if (block && !block.freed) vars[name] = block.blockId;
    else if (Number.isSafeInteger(v.num)) vars[name] = v.num;
  }
  return { id, fn: f.fn, vars, values, cont: [], pending: null, file: f.file, line: f.line };
}

// Running state while turning recorded steps into Snapshots: the heap, output so far, and
// the counter for frame ids. Shared by recorded runs and live LLDB sessions.
interface Builder {
  heap: HeapState;
  stdout: string;
  nextFrameId: number;
}

function stepSnapshot(b: Builder, step: NativeStep, index: number, before: readonly Frame[], mainPath: string): Snapshot {
  const top = step.frames[step.frames.length - 1];
  applyHeap(b.heap, step.heap, top?.fn ?? 'main', top?.file);
  b.heap.blocks = b.heap.blocks.map(block => {
    const bytes = block.address ? step.memory?.[block.address] : undefined;
    return { ...block, bytes: !block.freed ? bytes?.bytes : undefined,
      bytesTruncated: !block.freed ? bytes?.truncated : undefined };
  });
  b.stdout += step.output.replace(/\r\n/g, '\n');
  const loc = topLocation(step.frames, mainPath);
  // A frame keeps its id while the call stack below it is unchanged.
  let shared = true;
  const frames = step.frames.map((frame, depth) => {
    const old = before[depth];
    shared = shared && old?.fn === frame.fn && old?.file === frame.file;
    return frameOf(frame, b.heap, shared && old?.id ? old.id : 'native:' + b.nextFrameId++,
      shared ? old : undefined);
  });
  return {
    step: index,
    status: 'running',
    frames,
    heap: b.heap.blocks,
    nextBlockId: b.heap.nextId,
    returnValue: null,
    error: null,
    file: loc.file,
    line: loc.line,
    stdout: b.stdout,
  };
}

function endSnapshot(b: Builder, end: NativeEnd, index: number, last: Snapshot | undefined): Snapshot {
  if (end.heap !== undefined) {
    applyHeap(b.heap, end.heap, 'unknown');
    // The process ran without observation; earlier captured bytes may no longer be valid.
    b.heap.blocks = b.heap.blocks.map((block) => ({ ...block, bytes: undefined, bytesTruncated: undefined }));
  }
  b.stdout += (end.output ?? '').replace(/\r\n/g, '\n');
  return {
    step: index,
    status: end.status,
    frames: end.status === 'error' && last !== undefined ? last.frames : [],
    heap: b.heap.blocks,
    nextBlockId: b.heap.nextId,
    returnValue: end.status === 'terminated' ? end.exitCode : null,
    error:
      end.status === 'error'
        ? { file: last?.file, line: end.line ?? last?.line ?? 1,
          message: end.message ?? 'The program stopped' }
        : null,
    line: end.status === 'error' ? (end.line ?? last?.line) : undefined,
    file: end.status === 'error' ? last?.file : undefined,
    stdout: b.stdout,
  };
}

function programOf(source: string): Program {
  const functions = functionsOf(source);
  // The map expects main among the functions.
  if (!functions.some((f) => f.name === 'main')) functions.push({ name: 'main', params: [], line: 1, body: [] });
  return { functions };
}

function recorded(b: Builder, steps: readonly NativeStep[], log: Snapshot[], mainPath: string): void {
  for (const step of steps) log.push(stepSnapshot(b, step, log.length, log.at(-1)?.frames ?? [], mainPath));
}

export function nativeSession(source: string, mainPath: string, run: OkResult): Session {
  const b: Builder = { heap: { blocks: [], byPtr: new Map(), nextId: 1 }, stdout: '', nextFrameId: 0 };
  const log: Snapshot[] = [];
  recorded(b, run.steps, log, mainPath);
  log.push(endSnapshot(b, run.end, log.length, log.at(-1)));
  return { source, program: programOf(source), log, selected: 0, notice: null, native: true };
}

// Builds a native Session from a live interactive LLDB start (paused at the last recorded step).
export function liveNativeSession(
  source: string,
  mainPath: string,
  steps: readonly NativeStep[],
  end: NativeEnd | null,
): Session {
  const b: Builder = { heap: { blocks: [], byPtr: new Map(), nextId: 1 }, stdout: '', nextFrameId: 0 };
  const log: Snapshot[] = [];
  recorded(b, steps, log, mainPath);
  if (end !== null) log.push(endSnapshot(b, end, log.length, log.at(-1)));
  if (log.length === 0) {
    log.push({
      step: 0,
      status: 'running',
      frames: [{ id: 'native:0', fn: 'main', vars: {}, cont: [], pending: null }],
      heap: [],
      nextBlockId: 1,
      returnValue: null,
      error: null,
      stdout: '',
    });
  }
  return { source, program: programOf(source), log, selected: log.length - 1, notice: null, native: true };
}

// Appends new live LLDB step(s) (from jump, until, thread return, expr, step) onto a Session,
// dropping any recorded steps after the selected one.
export function appendLiveSteps(
  session: Session,
  mainPath: string,
  steps: readonly NativeStep[],
  end: NativeEnd | null,
): Session {
  const prefix = session.log.slice(0, session.selected + 1);
  const last = prefix[prefix.length - 1];
  const blocks = last ? [...last.heap] : [];
  // Live blocks by address, so a later free in a live step finds its block.
  const byPtr = new Map<string, number>();
  for (const block of blocks) if (!block.freed && block.address) byPtr.set(block.address, block.id);
  let nextFrameId = 0;
  for (const snap of session.log) {
    for (const frame of snap.frames) {
      const n = /^native:(\d+)$/.exec(frame.id ?? '')?.[1];
      if (n !== undefined) nextFrameId = Math.max(nextFrameId, Number(n) + 1);
    }
  }
  const b: Builder = {
    heap: { blocks, byPtr, nextId: last?.nextBlockId ?? 1 },
    stdout: last?.stdout ?? '',
    nextFrameId,
  };
  const log = [...prefix];
  recorded(b, steps, log, mainPath);
  if (end !== null) log.push(endSnapshot(b, end, log.length, log.at(-1)));
  return { ...session, log, selected: log.length - 1, native: true };
}
