// Explicit-stack interpreter. Each step returns a new frozen Snapshot.
import { findFunction } from './parser.ts';
import type {
  BlockRef,
  CallExpr,
  ContItem,
  Expr,
  Frame,
  HeapBlock,
  PendingTarget,
  Program,
  SourceError,
  Snapshot,
  Status,
  Stmt,
} from './types.ts';

export const MAX_STEPS = 10_000;
export const MAX_CALL_DEPTH = 100;

interface Draft {
  step: number;
  status: Status;
  frames: Frame[];
  heap: HeapBlock[];
  nextBlockId: number;
  returnValue: number | null;
  error: SourceError | null;
}

class RuntimeError extends Error {
  readonly line: number;
  readonly hazard: SourceError['hazard'];

  constructor(line: number, message: string, hazard?: SourceError['hazard']) {
    super(message);
    this.line = line;
    this.hazard = hazard;
  }
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

function findStmtAt(stmts: Stmt[], line: number): Stmt | undefined {
  for (const stmt of stmts) {
    if (stmt.line === line) return stmt;
    if (stmt.kind === 'if') {
      const found = findStmtAt(stmt.thenBlock, line) ?? findStmtAt(stmt.elseBlock, line);
      if (found !== undefined) return found;
    }
    if (stmt.kind === 'while') {
      const found = findStmtAt(stmt.body, line);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

function findBlock(program: Program, fnName: string, owner: BlockRef): Stmt[] | undefined {
  const fn = findFunction(program, fnName);
  if (fn === undefined) return undefined;
  if (owner.branch === 'body' && owner.line === fn.line) return fn.body;
  const stmt = findStmtAt(fn.body, owner.line);
  if (stmt === undefined) return undefined;
  if (stmt.kind === 'if' && owner.branch === 'then') return stmt.thenBlock;
  if (stmt.kind === 'if' && owner.branch === 'else') return stmt.elseBlock;
  if (stmt.kind === 'while' && owner.branch === 'body') return stmt.body;
  return undefined;
}

function findWhile(program: Program, fnName: string, line: number): Stmt | undefined {
  const fn = findFunction(program, fnName);
  if (fn === undefined) return undefined;
  const stmt = findStmtAt(fn.body, line);
  return stmt !== undefined && stmt.kind === 'while' ? stmt : undefined;
}

function bodyItem(line: number): ContItem {
  return { kind: 'seq', owner: { line, branch: 'body' }, index: 0 };
}

export function initialSnapshot(program: Program): Snapshot {
  const main = findFunction(program, 'main');
  if (main === undefined) throw new Error('Program has no main function');
  return deepFreeze({
    step: 0,
    status: 'running',
    frames: [{ id: 'frame:0', fn: 'main', vars: {}, cont: [bodyItem(main.line)], pending: null }],
    heap: [],
    nextBlockId: 1,
    returnValue: null,
    error: null,
  });
}

// Pops finished items and returns the next statement, mutating the frame.
function takeNext(frame: Frame, program: Program): Stmt {
  for (;;) {
    const top = frame.cont[frame.cont.length - 1];
    if (top === undefined) throw new Error(`No statement left in "${frame.fn}"`);
    if (top.kind === 'loop') {
      frame.cont.pop();
      const loop = findWhile(program, frame.fn, top.line);
      if (loop === undefined) throw new Error(`Missing while on line ${top.line}`);
      return loop;
    }
    const block = findBlock(program, frame.fn, top.owner);
    if (block === undefined) throw new Error(`Missing block on line ${top.owner.line}`);
    if (top.index < block.length) {
      const stmt = block[top.index];
      top.index += 1;
      return stmt;
    }
    frame.cont.pop();
  }
}

// The line of the statement the next step would run, computed from the program.
export function peekNextLine(s: Snapshot, program: Program): number | null | 'unresolvable' {
  if (s.status === 'terminated') return null;
  if (s.line !== undefined) return s.line; // recorded by the native bridge
  const frame = s.frames[s.frames.length - 1];
  if (frame === undefined) return 'unresolvable';
  for (let i = frame.cont.length - 1; i >= 0; i -= 1) {
    const item = frame.cont[i];
    if (item.kind === 'loop') {
      return findWhile(program, frame.fn, item.line) === undefined ? 'unresolvable' : item.line;
    }
    const block = findBlock(program, frame.fn, item.owner);
    if (block === undefined) return 'unresolvable';
    if (item.index < block.length) return block[item.index].line;
  }
  return 'unresolvable';
}

// The statement the next step would run, or undefined if it cannot be found.
export function peekNextStmt(s: Snapshot, program: Program): Stmt | undefined {
  if (s.status !== 'running') return undefined;
  const frame = s.frames[s.frames.length - 1];
  if (frame === undefined) return undefined;
  const copy: Frame = { ...frame, cont: frame.cont.map((item) => ({ ...item })) };
  try {
    return takeNext(copy, program);
  } catch {
    return undefined;
  }
}

// Returns an English reason if the snapshot cannot continue under the program.
export function validateSnapshot(s: Snapshot, program: Program): string | null {
  if (s.status === 'terminated') return null;
  for (const frame of s.frames) {
    if (findFunction(program, frame.fn) === undefined) {
      return `Function "${frame.fn}" no longer exists`;
    }
  }
  for (const frame of s.frames) {
    for (const item of frame.cont) {
      const ok =
        item.kind === 'loop'
          ? findWhile(program, frame.fn, item.line) !== undefined
          : findBlock(program, frame.fn, item.owner) !== undefined;
      if (!ok) {
        const line = item.kind === 'loop' ? item.line : item.owner.line;
        return `Line ${line} in "${frame.fn}" no longer holds the same block`;
      }
    }
  }
  if (peekNextLine(s, program) === 'unresolvable') {
    return 'Cannot find the next statement in the edited source';
  }
  return null;
}

function readVar(frame: Frame, name: string, line: number): number {
  if (!Object.hasOwn(frame.vars, name)) {
    throw new RuntimeError(line, `Unknown variable "${name}"`);
  }
  return frame.vars[name];
}

function evaluate(expr: Expr, frame: Frame): number {
  if (expr.kind === 'num') return expr.value;
  if (expr.kind === 'var') return readVar(frame, expr.name, expr.line);
  const a = evaluate(expr.left, frame);
  const b = evaluate(expr.right, frame);
  switch (expr.op) {
    case '+':
      return (a + b) | 0;
    case '-':
      return (a - b) | 0;
    case '*':
      return Math.imul(a, b);
    case '/':
      if (b === 0) throw new RuntimeError(expr.line, 'Division by zero');
      return Math.trunc(a / b) | 0;
    case '%':
      if (b === 0) throw new RuntimeError(expr.line, 'Division by zero');
      return a % b | 0;
    case '<':
      return a < b ? 1 : 0;
    case '<=':
      return a <= b ? 1 : 0;
    case '>':
      return a > b ? 1 : 0;
    case '>=':
      return a >= b ? 1 : 0;
    case '==':
      return a === b ? 1 : 0;
    case '!=':
      return a !== b ? 1 : 0;
  }
}

function writeVar(frame: Frame, target: PendingTarget, value: number, line: number): void {
  if (target.kind === 'decl') {
    frame.vars[target.name] = value;
  } else if (target.kind === 'assign') {
    readVar(frame, target.name, line);
    frame.vars[target.name] = value;
  }
}

function returnFrom(draft: Draft, value: number): void {
  draft.frames.pop();
  const caller = draft.frames[draft.frames.length - 1];
  if (caller === undefined) {
    draft.status = 'terminated';
    draft.returnValue = value;
    return;
  }
  const pending = caller.pending;
  caller.pending = null;
  if (pending === null) throw new Error(`Frame "${caller.fn}" has no pending call`);
  if (pending.kind === 'return') {
    returnFrom(draft, value);
    return;
  }
  writeVar(caller, pending, value, 0);
}

// Runs the right-hand side. Returns a value, or null when a user call was pushed.
function runRhs(
  draft: Draft,
  frame: Frame,
  rhs: Expr | CallExpr,
  target: PendingTarget,
  line: number,
  program: Program,
): number | null {
  if (rhs.kind !== 'call') return evaluate(rhs, frame);
  if (rhs.callee === 'malloc') {
    const size = evaluate(rhs.args[0], frame);
    if (size <= 0) throw new RuntimeError(line, 'malloc size must be positive');
    const id = draft.nextBlockId;
    draft.nextBlockId += 1;
    draft.heap.push({ id, size, freed: false, allocLine: line, allocFn: frame.fn });
    return id;
  }
  if (rhs.callee === 'free') {
    const id = evaluate(rhs.args[0], frame);
    const block = draft.heap.find((b) => b.id === id);
    if (block === undefined) throw new RuntimeError(line, `Invalid free of block #${id}`);
    if (block.freed) throw new RuntimeError(line, `Double free of block #${id}`, 'double-free');
    block.freed = true;
    return 0;
  }
  const callee = findFunction(program, rhs.callee);
  if (callee === undefined) throw new Error(`Unknown function "${rhs.callee}"`);
  if (draft.frames.length >= MAX_CALL_DEPTH) {
    throw new RuntimeError(line, `Call depth limit exceeded (${MAX_CALL_DEPTH})`, 'stack-overflow');
  }
  const vars: Record<string, number> = {};
  callee.params.forEach((param, i) => {
    vars[param] = evaluate(rhs.args[i], frame);
  });
  frame.pending = target;
  draft.frames.push({ id: `frame:${draft.step}`, fn: callee.name, vars, cont: [bodyItem(callee.line)], pending: null });
  return null;
}

function execute(draft: Draft, stmt: Stmt, program: Program): void {
  const frame = draft.frames[draft.frames.length - 1];
  switch (stmt.kind) {
    case 'decl': {
      if (Object.hasOwn(frame.vars, stmt.name)) {
        throw new RuntimeError(stmt.line, `Variable "${stmt.name}" is already declared`);
      }
      const target: PendingTarget = { kind: 'decl', name: stmt.name };
      const value = runRhs(draft, frame, stmt.init, target, stmt.line, program);
      if (value !== null) writeVar(frame, target, value, stmt.line);
      return;
    }
    case 'assign': {
      readVar(frame, stmt.name, stmt.line);
      const target: PendingTarget = { kind: 'assign', name: stmt.name };
      const value = runRhs(draft, frame, stmt.value, target, stmt.line, program);
      if (value !== null) writeVar(frame, target, value, stmt.line);
      return;
    }
    case 'call':
      runRhs(draft, frame, stmt.call, { kind: 'discard' }, stmt.line, program);
      return;
    case 'return': {
      const value = runRhs(draft, frame, stmt.value, { kind: 'return' }, stmt.line, program);
      if (value !== null) returnFrom(draft, value);
      return;
    }
    case 'if': {
      const branch = evaluate(stmt.cond, frame) !== 0 ? 'then' : 'else';
      frame.cont.push({ kind: 'seq', owner: { line: stmt.line, branch }, index: 0 });
      return;
    }
    case 'while':
      if (evaluate(stmt.cond, frame) !== 0) {
        frame.cont.push({ kind: 'loop', line: stmt.line });
        frame.cont.push({ kind: 'seq', owner: { line: stmt.line, branch: 'body' }, index: 0 });
      }
      return;
  }
}

function errorSnapshot(
  prev: Snapshot, line: number, message: string, hazard?: SourceError['hazard'],
): Snapshot {
  const draft = structuredClone(prev) as Draft;
  draft.step = prev.step + 1;
  draft.status = 'error';
  draft.error = { line, message, ...(hazard === undefined ? {} : { hazard }) };
  return deepFreeze(draft);
}

export function step(prev: Snapshot, program: Program): Snapshot {
  if (prev.status !== 'running') throw new Error(`Cannot step a ${prev.status} snapshot`);
  const nextLine = peekNextLine(prev, program);
  const line = typeof nextLine === 'number' ? nextLine : 1;
  if (prev.step + 1 >= MAX_STEPS) {
    return errorSnapshot(prev, line, `Step limit exceeded (${MAX_STEPS})`);
  }
  const draft = structuredClone(prev) as Draft;
  draft.step += 1;
  const frame = draft.frames[draft.frames.length - 1];
  const stmt = takeNext(frame, program);
  try {
    execute(draft, stmt, program);
  } catch (err) {
    if (err instanceof RuntimeError) return errorSnapshot(prev, err.line, err.message, err.hazard);
    throw err;
  }
  return deepFreeze(draft);
}

export function runLog(program: Program, from?: readonly Snapshot[]): Snapshot[] {
  const log = from === undefined ? [initialSnapshot(program)] : [...from];
  let last = log[log.length - 1];
  while (last.status === 'running') {
    last = step(last, program);
    log.push(last);
  }
  return log;
}

export function leakedBlocks(s: Snapshot): HeapBlock[] {
  return s.heap.filter((block) => !block.freed);
}
