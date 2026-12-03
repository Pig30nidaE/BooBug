import { leakedBlocks, peekNextLine, peekNextStmt } from '../interp/interpreter.ts';
import type { Frame, HeapBlock, ObservedValue, Program, Snapshot } from '../interp/types.ts';

export interface HeapChange {
  kind: 'allocate' | 'release';
  block: HeapBlock;
}

export interface ExecutionChange {
  readonly id: string;
  readonly kind: 'value' | 'memory' | 'allocate' | 'release' | 'call' | 'return' | 'output';
  readonly room: string;
  readonly frameId: string;
  readonly name: string;
  readonly before?: string;
  readonly after: string;
  readonly value?: ObservedValue;
  readonly blockId?: number;
}

export interface ExecutionBeat {
  readonly changes: readonly ExecutionChange[];
  readonly fromRoom: string;
  readonly toRoom: string;
  readonly step: number;
  kind: 'declare' | 'write' | 'allocate' | 'release' | 'call' | 'return' |
    'branch' | 'loop' | 'output' | 'exit' | 'fault' | 'line';
  room: string;
  file: string | undefined;
  line: number | null;
  title: string;
  detail: string;
  heap: readonly HeapChange[];
  breakpoint: boolean;
}

function heapChanges(previous: readonly HeapBlock[], next: readonly HeapBlock[]): HeapChange[] {
  if (previous === next) return [];
  const earlier = new Map(previous.map(block => [block.id, block]));
  const changes: HeapChange[] = [];
  for (const block of next) {
    const old = earlier.get(block.id);
    if (old === undefined) changes.push({ kind: 'allocate', block });
    if (block.freed && !old?.freed) changes.push({ kind: 'release', block });
  }
  return changes;
}

function variableChanges(previous: Frame, next: Frame) {
  const locals: string[] = [], writes: string[] = [];
  if (previous.fn !== next.fn || previous.file !== next.file) return { locals, writes };
  for (const [name, value] of Object.entries(next.vars)) {
    if (!Object.hasOwn(previous.vars, name)) locals.push(name + ' = ' + value);
    else if (previous.vars[name] !== value) writes.push(name + ' · ' + previous.vars[name] + ' → ' + value);
  }
  return { locals, writes };
}

function summarize(values: readonly string[]): string {
  const first = values.slice(0, 2).join('  /  ');
  return values.length > 2 ? first + '  +' + (values.length - 2) : first;
}

function primaryBeat(
  previous: Snapshot, next: Snapshot, program: Program, breakpoint = false,
): ExecutionBeat | null {
  if (next.step !== previous.step + 1 || previous.status !== 'running') return null;
  const from = previous.frames.at(-1), to = next.frames.at(-1);
  if (!from) return null;
  const position = peekNextLine(previous, program);
  const heap = heapChanges(previous.heap, next.heap);
  const base = {
    changes: [] as ExecutionChange[], fromRoom: from.fn, toRoom: to?.fn ?? from.fn,
    step: next.step, room: from.fn, file: from.file ?? previous.file,
    line: typeof position === 'number' ? position : null, heap, breakpoint,
  };
  const beat = (kind: ExecutionBeat['kind'], title: string, detail = ''): ExecutionBeat =>
    ({ ...base, kind, title, detail });
  if (next.status === 'error') {
    return {
      ...beat('fault', 'Execution stopped', next.error?.message),
      file: next.error?.file ?? base.file,
      line: next.error?.line ?? base.line,
    };
  }
  if (next.status === 'terminated') {
    const leaks = leakedBlocks(next).length;
    const detail = leaks ? leaks + (leaks === 1 ? ' live block left' : ' live blocks left') : 'No live blocks left';
    return beat('exit', 'Returned ' + next.returnValue, detail);
  }
  if (!to) return null;
  if (heap.length > 0) {
    const first = heap[0];
    const title = first.kind === 'allocate' ? 'Memory allocated' : 'Memory released';
    const changes = heap.map(({ kind, block }) =>
      'Block #' + block.id + ' · ' + block.size + ' B ' +
      (kind === 'allocate' ? 'reserved' : 'freed'),
    );
    return beat(first.kind, heap.length === 1 ? title : 'Heap updated', summarize(changes));
  }
  if (next.frames.length > previous.frames.length) {
    const name = to.fn + '()';
    const title = from.fn === to.fn && from.file === to.file
      ? name + ' calls itself' : 'Call to ' + name;
    return beat('call', title, summarize(
      Object.entries(to.vars).map(([name, value]) => name + ' = ' + value),
    ));
  }
  if (next.frames.length < previous.frames.length) {
    const caller = previous.frames[next.frames.length - 1];
    const changes = variableChanges(caller, to);
    return beat('return', 'Back to ' + to.fn + '()', summarize([...changes.locals, ...changes.writes]));
  }
  const changes = variableChanges(from, to);
  const printed = (next.stdout ?? '').slice((previous.stdout ?? '').length);
  if (printed.length) return beat('output', 'Program output', printed.trim().slice(0, 100));
  const statement = peekNextStmt(previous, program);
  if (statement?.kind === 'if' || statement?.kind === 'while') {
    const taken = to.cont.at(-1);
    const entered = taken?.kind === 'seq' && taken.owner.line === statement.line;
    if (statement.kind === 'while') return beat('loop', entered ? 'Loop continues' : 'Loop ends');
    return beat('branch', entered && taken.owner.branch === 'then' ? 'True branch' : 'False branch');
  }
  if (changes.locals.length) return beat('declare', previous.file === undefined ? 'Variable declared' : 'Local value appears', summarize(changes.locals));
  if (changes.writes.length) return beat('write', 'Value changed', summarize(changes.writes));
  if (statement?.kind === 'assign' && Object.hasOwn(to.vars, statement.name)) {
    return beat('write', 'Value assigned', statement.name + ' = ' + to.vars[statement.name]);
  }
  return beat('line', 'Line executed');
}

// Flatten only values actually captured by the backend. Pointer targets are never
// read speculatively; aggregate truncation stays explicit in the UI.
export function frameValues(frame: Frame): Readonly<Record<string, ObservedValue>> {
  if (frame.values) return frame.values;
  return Object.fromEntries(Object.entries(frame.vars).map(([name, value]) => [name, {
    kind: 'scalar' as const, type: 'int', text: String(value),
  }]));
}

export function valueLabel(value: ObservedValue): string {
  if (value.kind === 'pointer') {
    if (value.address === '0x0') return 'NULL';
    if (value.target) return 'Block #' + value.target.blockId +
      (value.target.offset ? ' + ' + value.target.offset + ' B' : '') +
      (value.target.freed ? ' · freed' : '');
    return value.address ? value.address + ' · target unobserved' : value.text;
  }
  return value.text + (value.truncated ? ' … (partial)' : '');
}

function leaves(values: Readonly<Record<string, ObservedValue>>, prefix = '') {
  const result: Record<string, ObservedValue> = {};
  for (const [name, value] of Object.entries(values)) {
    const path = prefix ? prefix + (name.startsWith('[') ? '' : '.') + name : name;
    if (value.children && Object.keys(value.children).length) Object.assign(result, leaves(value.children, path));
    else result[path] = value;
  }
  return result;
}

export function describeExecutionBeat(
  previous: Snapshot, next: Snapshot, program: Program, breakpoint = false,
): ExecutionBeat | null {
  const beat = primaryBeat(previous, next, program, breakpoint);
  if (!beat) return null;
  const changes: ExecutionChange[] = [];
  const add = (change: Omit<ExecutionChange, 'id'>) =>
    changes.push({ ...change, id: next.step + ':' + changes.length });
  for (const event of beat.heap) add({
    kind: event.kind, room: event.block.allocFn, frameId: '', blockId: event.block.id,
    name: 'Block #' + event.block.id, before: event.kind === 'release' ? 'Live' : undefined,
    after: event.kind === 'release' ? 'Freed' : event.block.size + ' B reserved',
  });
  for (const block of next.heap) {
    const old = previous.heap.find(item => item.id === block.id);
    if (!old?.bytes || !block.bytes || block.freed) continue;
    const changed = block.bytes.flatMap((byte, index) => old.bytes?.[index] !== undefined &&
      byte !== old.bytes[index] ? [index] : []);
    if (changed.length) add({ kind: 'memory', room: beat.room, frameId: '', blockId: block.id,
      name: 'Block #' + block.id + ' · bytes ' + changed.join(', '),
      before: changed.map(index => old.bytes![index].toString(16).padStart(2, '0')).join(' '),
      after: changed.map(index => block.bytes![index].toString(16).padStart(2, '0')).join(' '),
    });
  }
  for (const [depth, frame] of next.frames.entries()) {
    const prior = previous.frames[depth];
    const same = prior && (frame.id && prior.id ? frame.id === prior.id
      : frame.fn === prior.fn && frame.file === prior.file);
    const before = same ? leaves(frameValues(prior)) : {};
    const after = leaves(frameValues(frame));
    for (const [name, value] of Object.entries(after)) {
      const old = before[name];
      if (old && JSON.stringify(old) === JSON.stringify(value)) continue;
      add({ kind: 'value', room: frame.fn, frameId: frame.id ?? frame.fn + ':' + depth,
        name, before: old ? valueLabel(old) : undefined, after: valueLabel(value), value });
    }
    for (const [name, old] of Object.entries(before)) {
      if (Object.hasOwn(after, name)) continue;
      // A missing observation does not prove a zero value or that its storage was released.
      add({ kind: 'value', room: frame.fn, frameId: frame.id ?? frame.fn + ':' + depth,
        name, before: valueLabel(old), after: 'No longer observed' });
    }
  }
  if (next.frames.length > 0 && next.frames.length !== previous.frames.length) add({
    kind: next.frames.length > previous.frames.length ? 'call' : 'return',
    room: beat.toRoom, frameId: next.frames.at(-1)?.id ?? '',
    name: beat.fromRoom + '() → ' + beat.toRoom + '()', after: beat.title,
  });
  const printed = (next.stdout ?? '').slice((previous.stdout ?? '').length);
  if (printed) add({ kind: 'output', room: beat.room, frameId: '', name: 'stdout', after: printed.trimEnd() });
  if (beat.kind === 'line' && changes.some(change => change.kind === 'memory')) {
    return { ...beat, kind: 'write', title: 'Memory bytes changed', changes };
  }
  if (beat.kind === 'line' && changes.some(change => change.kind === 'value')) {
    return { ...beat, kind: 'write', title: 'Observed values changed', changes };
  }
  return { ...beat, changes };
}
