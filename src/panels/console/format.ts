// Pure console message formatters (requirements 6.3, 6.4, 6.8, 6.9).
import type { HeapBlock, Snapshot, SourceError } from '../../interp/types.ts';

export function formatExit(snapshot: Snapshot): string | null {
  if (snapshot.status !== 'terminated') return null;
  return `Program exited with value ${snapshot.returnValue ?? 0}`;
}

export function formatError(error: SourceError): {
  kind: string;
  line: number;
  detail: string;
} {
  const kind =
    error.hazard === 'double-free'
      ? 'Double free'
      : error.hazard === 'stack-overflow'
        ? 'Stack overflow'
        : 'Runtime error';
  return {
    kind,
    line: error.line,
    detail: error.message,
  };
}

export function formatLeakWarning(blocks: readonly HeapBlock[]): string | null {
  const live = blocks.filter((b) => !b.freed);
  if (live.length === 0) return null;
  const lines = live.map((b) => `line ${b.allocLine} (#${b.id}, ${b.size} B)`).join(', ');
  return `${live.length} block(s) were never freed: ${lines}`;
}
