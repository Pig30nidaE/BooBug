import type { Snapshot } from '../interp/types.ts';

export type ManorCue =
  | { kind: 'allocate' | 'release'; blockId: number }
  | { kind: 'call' | 'return' | 'exit' | 'failed-exit' | 'fault' | 'patch' | 'patch-rejected' };

export interface ManorMapHandle {
  showSnapshot(snapshot: Snapshot): void;
  pan(delta: number): void;
  resetView(): void;
}

export function manorStepCue(previous: Snapshot, next: Snapshot): ManorCue | null {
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
  return null;
}
