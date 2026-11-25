// Which lines a run has executed, for dimming the rest (requirements 4.6, 4.7). Pure: reads the
// log, never runs the interpreter again.
import { peekNextLine } from '../interp/interpreter.ts';
import type { Program, Stmt } from '../interp/types.ts';
import type { Session } from './session.ts';

function collect(stmts: readonly Stmt[], into: Set<number>): void {
  for (const s of stmts) {
    into.add(s.line);
    if (s.kind === 'if') {
      collect(s.thenBlock, into);
      collect(s.elseBlock, into);
    } else if (s.kind === 'while') collect(s.body, into);
  }
}

// Lines that hold a statement. Only these are dimmed when not executed: braces, blank lines
// and comments keep their normal look.
export function statementLines(program: Program): Set<number> {
  const lines = new Set<number>();
  for (const fn of program.functions) collect(fn.body, lines);
  return lines;
}

// Lines run by steps 1..selected: step i runs the statement that step i-1 pointed at.
export function executedLines(session: Session, selected: number): Set<number> {
  const lines = new Set<number>();
  const last = Math.min(selected, session.log.length - 1);
  for (let i = 1; i <= last; i += 1) {
    const at = peekNextLine(session.log[i - 1], session.program);
    if (typeof at === 'number') lines.add(at);
  }
  return lines;
}

// Statement lines not executed yet at the selected step.
export function notExecutedLines(session: Session, selected: number): Set<number> {
  const ran = executedLines(session, selected);
  const out = new Set<number>();
  for (const line of statementLines(session.program)) if (!ran.has(line)) out.add(line);
  return out;
}

// The line range of the function that holds `line` (its header to the line before the next
// function), so line-end values only show inside the running function.
export function functionRange(
  program: Program,
  fnName: string,
  lastLine: number,
): { from: number; to: number } | null {
  const sorted = [...program.functions].sort((a, b) => a.line - b.line);
  const index = sorted.findIndex((f) => f.name === fnName);
  if (index < 0) return null;
  const next = sorted[index + 1];
  return { from: sorted[index].line, to: next === undefined ? lastLine : next.line - 1 };
}
