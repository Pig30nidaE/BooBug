import { peekNextLine, peekNextStmt } from '../interp/interpreter.ts';
import type { Program, Snapshot } from '../interp/types.ts';

export type ManorCue =
  | { kind: 'allocate' | 'release'; blockId: number }
  | { kind: 'patch'; room: string; change: 'add' | 'remove' | 'edit' }
  | { kind: 'call' | 'return' | 'exit' | 'failed-exit' | 'fault' | 'patch-rejected'
    | 'start' | 'branch' | 'loop' | 'breakpoint' | 'watch' };

export type ManorWatch = { fn: string; name: string };

export function watchedValue(snapshot: Snapshot, watch: ManorWatch | null): number | undefined {
  if (watch === null) return undefined;
  const frame = snapshot.frames.findLast((frame) => frame.fn === watch.fn);
  return frame !== undefined && Object.hasOwn(frame.vars, watch.name)
    ? frame.vars[watch.name]
    : undefined;
}

export interface ManorMapHandle {
  showSnapshot(snapshot: Snapshot): void;
  pan(delta: number): void;
  resetView(): void;
}

export function manorStepCue(
  previous: Snapshot, next: Snapshot, program?: Program, watch: ManorWatch | null = null,
): ManorCue | null {
  if (next.step !== previous.step + 1) return null;
  if (next.status === 'error') return { kind: 'fault' };
  if (next.status === 'terminated') {
    return { kind: next.returnValue === 0 ? 'exit' : 'failed-exit' };
  }
  const allocated = next.heap[previous.heap.length];
  if (allocated !== undefined) return { kind: 'allocate', blockId: allocated.id };
  const released = next.heap.find((block, i) => block.freed && !previous.heap[i]?.freed);
  if (released !== undefined) return { kind: 'release', blockId: released.id };
  if (next.frames.length > previous.frames.length) return { kind: 'call' };
  if (next.frames.length < previous.frames.length) return { kind: 'return' };
  const oldValue = watchedValue(previous, watch);
  if (oldValue !== undefined && oldValue !== watchedValue(next, watch)) return { kind: 'watch' };
  if (program === undefined) return null;
  const statement = peekNextStmt(previous, program);
  const line = peekNextLine(next, program);
  if (statement !== undefined && typeof line === 'number') {
    if (line <= statement.line) return { kind: 'loop' };
    if (statement.kind === 'if' || statement.kind === 'while') return { kind: 'branch' };
  }
  if (previous.step === 0) return { kind: 'start' };
  return null;
}

export function manorPatchCue(before: Program, after: Program, line: number, fallback: string) {
  const added = after.functions.find((fn) => !before.functions.some((old) => old.name === fn.name));
  if (added !== undefined) {
    return { kind: 'patch', room: added.name, change: 'add' } satisfies ManorCue;
  }
  const removed = before.functions.find((fn) => !after.functions.some((next) => next.name === fn.name));
  if (removed !== undefined) {
    return { kind: 'patch', room: removed.name, change: 'remove' } satisfies ManorCue;
  }
  const room = after.functions.findLast((fn) => fn.line <= line)?.name ?? fallback;
  return { kind: 'patch', room, change: 'edit' } satisfies ManorCue;
}
