import { parseSource } from '../interp/parser.ts';
import type { Expr, SourceLiteral, Stmt } from '../interp/types.ts';
import { skipDirectives } from './directives.ts';
import type { WorkspaceFile } from './types.ts';

export interface CodingTarget {
  readonly kind: 'declaration' | 'comparison' | 'allocation';
  readonly name: string;
  readonly room: string;
  readonly line: number;
  readonly from: number;
  readonly to: number;
  readonly value: number;
  readonly fileId: string;
  readonly revision: string;
  readonly original: string;
}

export type CodingEditResult =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly reason: string };

const COMPARISONS = new Set(['<', '<=', '>', '>=', '==', '!=']);
const MAX_INTEGER = 2_147_483_647;

// Exact content identity, not a hash: source edits cannot collide or silently reuse a range.
export function sourceRevision(file: Pick<WorkspaceFile, 'id' | 'text'>): string {
  return JSON.stringify([file.id, file.text]);
}

export function listCodingTargets(file: WorkspaceFile): readonly CodingTarget[] {
  if (file.readOnly || file.kind !== 'c') return [];
  const parsed = parseSource(skipDirectives(file.text));
  if (!parsed.ok) return [];
  const revision = sourceRevision(file);
  const literals = new Map(parsed.value.literals.map(literal => [literal.expression, literal]));
  const targets: CodingTarget[] = [];

  function add(kind: CodingTarget['kind'], name: string, room: string, expr: Expr): void {
    if (expr.kind !== 'num') return;
    const literal: SourceLiteral | undefined = literals.get(expr);
    if (!literal || !/^(0|[1-9][0-9]*)$/.test(literal.text)) return;
    const value = Number(literal.text);
    if (!Number.isSafeInteger(value) || value > MAX_INTEGER) return;
    targets.push({ kind, name, room, line: expr.line, from: literal.from, to: literal.to,
      value, fileId: file.id, revision, original: literal.text });
  }

  function visit(statements: readonly Stmt[], room: string): void {
    for (const stmt of statements) {
      if (stmt.kind === 'decl' && stmt.init.kind === 'num') {
        add('declaration', stmt.name, room, stmt.init);
      }
      if (stmt.kind === 'decl' || stmt.kind === 'assign') {
        const value = stmt.kind === 'decl' ? stmt.init : stmt.value;
        if (value.kind === 'call' && value.callee === 'malloc' && value.args.length === 1) {
          add('allocation', stmt.name, room, value.args[0]);
        }
      }
      if (stmt.kind === 'if' || stmt.kind === 'while') {
        const cond = stmt.cond;
        if (cond.kind === 'bin' && COMPARISONS.has(cond.op)) {
          if (cond.left.kind === 'var') add('comparison', cond.left.name, room, cond.right);
          else if (cond.right.kind === 'var') add('comparison', cond.right.name, room, cond.left);
        }
        if (stmt.kind === 'if') {
          visit(stmt.thenBlock, room);
          visit(stmt.elseBlock, room);
        } else visit(stmt.body, room);
      }
    }
  }

  for (const fn of parsed.value.program.functions) visit(fn.body, fn.name);
  return targets;
}

export function replaceCodingTarget(
  file: WorkspaceFile, target: CodingTarget, value: number,
): CodingEditResult {
  if (file.readOnly) return { ok: false, reason: 'This file is read-only.' };
  if (target.fileId !== file.id || target.revision !== sourceRevision(file)) {
    return { ok: false, reason: 'The source changed. Select this object again.' };
  }
  if (!Number.isInteger(value) || value < 0 || value > MAX_INTEGER) {
    return { ok: false, reason: 'Enter a whole number from 0 to 2147483647.' };
  }
  const current = listCodingTargets(file).find(candidate => candidate.kind === target.kind &&
    candidate.name === target.name && candidate.room === target.room &&
    candidate.from === target.from && candidate.to === target.to &&
    candidate.original === target.original);
  if (!current || file.text.slice(target.from, target.to) !== target.original) {
    return { ok: false, reason: 'This source range is not an editable literal.' };
  }
  return { ok: true, text: file.text.slice(0, target.from) + value + file.text.slice(target.to) };
}
