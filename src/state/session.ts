// Pure session logic: stepping, rewinding and resuming after an edit.
import {
  initialSnapshot,
  peekNextLine,
  peekNextStmt,
  step,
  validateSnapshot,
} from '../interp/interpreter.ts';
import { findFunction, parseProgram } from '../interp/parser.ts';
import { skipDirectives } from './directives.ts';
import type { CallExpr, Program, Result, Snapshot, Stmt } from '../interp/types.ts';

export interface RecordedSource {
  readonly fileId: string;
  readonly path: string;
  readonly text: string;
}

export interface Session {
  readonly source: string;
  readonly program: Program;
  readonly log: readonly Snapshot[];
  readonly selected: number;
  readonly notice: string | null;
  // A run recorded by the native bridge (clang + lldb-dap): the log is the whole run, and
  // stepping only moves through it. Edits need a new recording (state/native/).
  readonly native?: true;
  // Sources accepted together by a native project recording.
  readonly entryFileId?: string;
  readonly sourceFiles?: readonly RecordedSource[];
}

export interface ResumeReport {
  firstChangedLine: number | null;
  kept: number;
  dropped: number;
  restarted: boolean;
  reason: string | null;
}

export interface Controller {
  createSession(source: string): Result<Session>;
  advance(s: Session): Session;
  runToEnd(s: Session): Session;
  runToBreakpoint(s: Session, line: number): Session;
  reset(s: Session, source: string): Result<Session>;
  select(s: Session, n: number): Session;
  resume(s: Session, newSource: string): Result<{ session: Session; report: ResumeReport }>;
}

type StepFn = (prev: Snapshot, program: Program) => Snapshot;

export function firstChangedLine(oldSource: string, newSource: string): number | null {
  if (oldSource === newSource) return null;
  const a = oldSource.split('\n');
  const b = newSource.split('\n');
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i += 1) {
    if (a[i] !== b[i]) return i + 1;
  }
  return length + 1;
}

function userCallOf(stmt: Stmt | undefined): CallExpr | undefined {
  if (stmt === undefined) return undefined;
  let call: CallExpr | undefined;
  if (stmt.kind === 'call') call = stmt.call;
  if (stmt.kind === 'decl' && stmt.init.kind === 'call') call = stmt.init;
  if (stmt.kind === 'assign' && stmt.value.kind === 'call') call = stmt.value;
  if (stmt.kind === 'return' && stmt.value.kind === 'call') call = stmt.value;
  if (call === undefined || call.callee === 'malloc' || call.callee === 'free') return undefined;
  return call;
}

// True if the call on the next step would start a different frame in the new program.
function calleeChanged(snap: Snapshot, oldProgram: Program, newProgram: Program): boolean {
  const call = userCallOf(peekNextStmt(snap, oldProgram));
  if (call === undefined) return false;
  const before = findFunction(oldProgram, call.callee);
  const after = findFunction(newProgram, call.callee);
  if (before === undefined || after === undefined) return true;
  return before.line !== after.line || before.params.join(',') !== after.params.join(',');
}

// What a step does with a statement. Nested blocks are compared later, when they run.
function stmtKey(stmt: Stmt | undefined): string {
  if (stmt === undefined) return '';
  if (stmt.kind === 'if' || stmt.kind === 'while') {
    return JSON.stringify({ kind: stmt.kind, line: stmt.line, cond: stmt.cond });
  }
  return JSON.stringify(stmt);
}

// The first step whose next statement differs under the new program, or null.
// This is narrower than "the first step that runs a line >= the changed line":
// unchanged statements after the edit (such as main at the end of the file) do not count.
export function findResumePoint(
  log: readonly Snapshot[],
  oldProgram: Program,
  newProgram: Program,
): number | null {
  for (let k = 0; k < log.length; k += 1) {
    const before = peekNextLine(log[k], oldProgram);
    const after = peekNextLine(log[k], newProgram);
    if (after === 'unresolvable' || before !== after) return k;
    if (stmtKey(peekNextStmt(log[k], oldProgram)) !== stmtKey(peekNextStmt(log[k], newProgram))) {
      return k;
    }
    if (calleeChanged(log[k], oldProgram, newProgram)) return k;
  }
  return null;
}

export function createController(stepFn: StepFn = step): Controller {
  function runFrom(log: Snapshot[], program: Program, stopAt?: number): Snapshot[] {
    let last = log[log.length - 1];
    while (last.status === 'running') {
      last = stepFn(last, program);
      log.push(last);
      if (stopAt !== undefined && peekNextLine(last, program) === stopAt) break;
    }
    return log;
  }

  function createSession(source: string): Result<Session> {
    const parsed = parseProgram(skipDirectives(source));
    if (!parsed.ok) return parsed;
    const program = parsed.value;
    return {
      ok: true,
      value: { source, program, log: [initialSnapshot(program)], selected: 0, notice: null },
    };
  }

  function advance(s: Session): Session {
    if (s.native) return s.selected >= s.log.length - 1 ? s : select(s, s.selected + 1);
    const current = s.log[s.selected];
    if (current.status !== 'running') return s;
    const log = [...s.log.slice(0, s.selected + 1), stepFn(current, s.program)];
    return { ...s, log, selected: log.length - 1, notice: null };
  }

  function run(s: Session, stopAt?: number): Session {
    if (s.native) return select(s, s.log.length - 1);
    if (s.log[s.selected].status !== 'running') return s;
    const log = runFrom(s.log.slice(0, s.selected + 1), s.program, stopAt);
    return { ...s, log, selected: log.length - 1, notice: null };
  }

  function select(s: Session, n: number): Session {
    const selected = Math.min(Math.max(Math.trunc(n), 0), s.log.length - 1);
    return { ...s, selected };
  }

  function resume(
    s: Session,
    newSource: string,
  ): Result<{ session: Session; report: ResumeReport }> {
    const changedLine = firstChangedLine(s.source, newSource);
    if (changedLine === null) {
      const report: ResumeReport = {
        firstChangedLine: null,
        kept: s.log.length,
        dropped: 0,
        restarted: false,
        reason: null,
      };
      return { ok: true, value: { session: { ...s, notice: 'No changes' }, report } };
    }
    const parsed = parseProgram(skipDirectives(newSource));
    if (!parsed.ok) return parsed;
    const program = parsed.value;
    const at = findResumePoint(s.log, s.program, program);

    let restartReason: string | null = null;
    if (at !== null) restartReason = validateSnapshot(s.log[at], program);
    if (at === 0 && restartReason === null) {
      restartReason = 'The first changed statement runs at step 0';
    }

    let log: Snapshot[];
    let report: ResumeReport;
    let selected: number;
    if (restartReason !== null) {
      log = runFrom([initialSnapshot(program)], program);
      selected = 0;
      report = {
        firstChangedLine: changedLine,
        kept: 0,
        dropped: s.log.length,
        restarted: true,
        reason: restartReason,
      };
    } else if (at === null) {
      log = runFrom([...s.log], program);
      selected = s.log.length - 1;
      report = {
        firstChangedLine: changedLine,
        kept: s.log.length,
        dropped: 0,
        restarted: false,
        reason: null,
      };
    } else {
      log = runFrom(s.log.slice(0, at + 1), program);
      selected = at;
      report = {
        firstChangedLine: changedLine,
        kept: at + 1,
        dropped: s.log.length - at - 1,
        restarted: false,
        reason: null,
      };
    }
    const notice = report.restarted
      ? `Restarted from step 0: ${report.reason}. Dropped ${report.dropped} snapshots.`
      : `Kept ${report.kept} snapshots, dropped ${report.dropped} ` +
        `(first changed line ${changedLine}).`;
    return {
      ok: true,
      value: { session: { source: newSource, program, log, selected, notice }, report },
    };
  }

  return {
    createSession,
    advance,
    runToEnd: (s) => run(s),
    runToBreakpoint: (s, line) => run(s, line),
    reset: (_s, source) => createSession(source),
    select,
    resume,
  };
}
