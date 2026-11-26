// Pure heap ledger rows and leak detection (requirements 7.6, 7.8, 7.9).
import type { HeapBlock, Snapshot } from '../interp/types.ts';

export interface HeapRow {
  readonly id: number;
  readonly size: number;
  readonly allocLine: number;
  readonly allocFn: string;
  readonly status: 'live' | 'freed' | 'leak';
}

// Today a block is a leak when the program has terminated and it was never freed (7.9).
// When interpreter-pointers adds pointer reachability (7.8), unreachable live blocks will
// also return true here.
export function isLeak(block: HeapBlock, snapshot: Snapshot): boolean {
  return !block.freed && snapshot.status === 'terminated';
}

export function heapRows(snapshot: Snapshot): HeapRow[] {
  return snapshot.heap.map((block) => ({
    id: block.id,
    size: block.size,
    allocLine: block.allocLine,
    allocFn: block.allocFn,
    status: block.freed ? 'freed' : isLeak(block, snapshot) ? 'leak' : 'live',
  }));
}
