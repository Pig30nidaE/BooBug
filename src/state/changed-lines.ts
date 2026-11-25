// Helpers linking edits and cursor to the active run (requirements 4.21, 4.23, 4.24, 7.5).
import { peekNextLine } from '../interp/interpreter.ts';
import { findFunction } from '../interp/parser.ts';
import type { BlockRef, Program, Snapshot, Stmt } from '../interp/types.ts';
import { maskLine } from './diagnostics.ts';

const MAX_LCS_CELLS = 250_000;

// 1-based line numbers in `currentText` that differ from `runStartSource`.
// Trims matching prefix and suffix, then uses LCS on the middle so inserting a line
// marks only the added line instead of shifting every line below it.
export function changedLines(runStartSource: string, currentText: string): Set<number> {
  if (runStartSource === currentText) return new Set();
  const before = runStartSource.split('\n');
  const after = currentText.split('\n');

  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) {
    start += 1;
  }

  let endA = before.length - 1;
  let endB = after.length - 1;
  while (endA >= start && endB >= start && before[endA] === after[endB]) {
    endA -= 1;
    endB -= 1;
  }

  const out = new Set<number>();
  const lenA = endA - start + 1;
  const lenB = endB - start + 1;
  if (lenB <= 0) return out;
  if (lenA <= 0) {
    for (let j = start; j <= endB; j += 1) out.add(j + 1);
    return out;
  }

  // Fallback for very large diffs to keep typing instant.
  if (lenA * lenB > MAX_LCS_CELLS) {
    for (let k = 0; k < lenB; k += 1) {
      if (k >= lenA || before[start + k] !== after[start + k]) out.add(start + k + 1);
    }
    return out;
  }

  const width = lenB + 1;
  const dp = new Uint32Array((lenA + 1) * width);
  for (let i = lenA - 1; i >= 0; i -= 1) {
    for (let j = lenB - 1; j >= 0; j -= 1) {
      dp[i * width + j] =
        before[start + i] === after[start + j]
          ? dp[(i + 1) * width + (j + 1)] + 1
          : Math.max(dp[(i + 1) * width + j], dp[i * width + (j + 1)]);
    }
  }

  let i = 0;
  let j = 0;
  while (j < lenB) {
    if (i < lenA && before[start + i] === after[start + j]) {
      i += 1;
      j += 1;
    } else if (i < lenA && dp[(i + 1) * width + j] >= dp[i * width + (j + 1)]) {
      i += 1;
    } else {
      out.add(start + j + 1);
      j += 1;
    }
  }
  return out;
}

function findStmtAt(stmts: readonly Stmt[], line: number): Stmt | undefined {
  for (const stmt of stmts) {
    if (stmt.line === line) return stmt;
    if (stmt.kind === 'if') {
      const found = findStmtAt(stmt.thenBlock, line) ?? findStmtAt(stmt.elseBlock, line);
      if (found !== undefined) return found;
    } else if (stmt.kind === 'while') {
      const found = findStmtAt(stmt.body, line);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

function findBlock(program: Program, fnName: string, owner: BlockRef): readonly Stmt[] | undefined {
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

// 1-based line number of a call stack frame: the next line for the top frame, or the
// call statement line for a waiting caller frame. Falls back to the function header line.
export function frameLine(snapshot: Snapshot, program: Program, frameIndex: number): number | null {
  const frame = snapshot.frames[frameIndex];
  if (frame === undefined) return null;
  if (frame.line !== undefined) return frame.line;
  if (frameIndex === snapshot.frames.length - 1) {
    if (snapshot.line !== undefined) return snapshot.line;
    const next = peekNextLine(snapshot, program);
    if (typeof next === 'number') return next;
  } else {
    for (let i = frame.cont.length - 1; i >= 0; i -= 1) {
      const item = frame.cont[i];
      if (item.kind !== 'seq' || item.index <= 0) continue;
      const block = findBlock(program, frame.fn, item.owner);
      const stmt = block?.[item.index - 1];
      if (stmt !== undefined) return stmt.line;
    }
  }
  return findFunction(program, frame.fn)?.line ?? null;
}

// Returns the variable name under 0-based `col` on `lineText`, or null when the caret is not
// on a variable of the current frame (comments and strings are masked out).
export function variableAtColumn(
  lineText: string,
  col: number,
  vars: Readonly<Record<string, number>>,
): string | null {
  if (col < 0 || col > lineText.length) return null;
  const masked = maskLine(lineText);
  for (const match of masked.matchAll(/[A-Za-z_]\w*/g)) {
    const start = match.index;
    const end = start + match[0].length;
    if (col >= start && col <= end) {
      return Object.hasOwn(vars, match[0]) ? match[0] : null;
    }
    if (start > col) break;
  }
  return null;
}
