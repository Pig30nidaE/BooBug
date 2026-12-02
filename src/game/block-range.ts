// Pure state of the block range picker: how many statements each body of a new block wraps.
// W/S (or the arrow keys) move the end of the active body by one statement, Enter moves on
// to the next body (else if / else) and confirms after the last one, Escape cancels.
import type { StatementUnit } from './code-patch.ts';

export interface RangeState {
  // Statements wrapped by each body, in order.
  readonly segments: readonly number[];
  // The body whose end moves.
  readonly active: number;
  // Statements available after the insertion point.
  readonly total: number;
}

export type RangeKey = 'up' | 'down' | 'next' | 'cancel';

export type RangeResult =
  | { readonly kind: 'editing'; readonly state: RangeState }
  | { readonly kind: 'confirm'; readonly state: RangeState }
  | { readonly kind: 'cancel' };

export function createRange(segmentCount: number, total: number): RangeState {
  return {
    segments: Array.from({ length: Math.max(1, segmentCount) }, () => 0),
    active: 0,
    total: Math.max(0, total),
  };
}

// The most statements the active body can wrap: what the other bodies leave.
function roomFor(state: RangeState, index: number): number {
  let others = 0;
  state.segments.forEach((count, i) => {
    if (i !== index) others += count;
  });
  return Math.max(0, state.total - others);
}

export function moveEnd(state: RangeState, delta: number): RangeState {
  const current = state.segments[state.active] ?? 0;
  const next = Math.max(0, Math.min(roomFor(state, state.active), current + delta));
  if (next === current) return state;
  return { ...state, segments: state.segments.map((count, i) => (i === state.active ? next : count)) };
}

// Moves to the next body, or null after the last one.
export function nextSegment(state: RangeState): RangeState | null {
  if (state.active >= state.segments.length - 1) return null;
  return { ...state, active: state.active + 1 };
}

export function rangeReducer(state: RangeState, key: RangeKey): RangeResult {
  if (key === 'cancel') return { kind: 'cancel' };
  if (key === 'next') {
    const next = nextSegment(state);
    return next === null ? { kind: 'confirm', state } : { kind: 'editing', state: next };
  }
  // Down (S) moves the end of the body down the code, so it wraps one statement more.
  return { kind: 'editing', state: moveEnd(state, key === 'down' ? 1 : -1) };
}

// Maps KeyboardEvent.code to a picker key.
export function rangeKeyFor(code: string): RangeKey | null {
  if (code === 'KeyW' || code === 'ArrowUp') return 'up';
  if (code === 'KeyS' || code === 'ArrowDown') return 'down';
  if (code === 'Enter' || code === 'NumpadEnter') return 'next';
  if (code === 'Escape') return 'cancel';
  return null;
}

// Source lines (1-based, inclusive) wrapped by each body, or null for an empty body.
export function segmentSpans(
  units: readonly StatementUnit[],
  state: RangeState,
): readonly ({ readonly startLine: number; readonly endLine: number } | null)[] {
  let used = 0;
  return state.segments.map((count) => {
    const take = Math.max(0, Math.min(count, units.length - used));
    if (take === 0) return null;
    const span = { startLine: units[used].startLine, endLine: units[used + take - 1].endLine };
    used += take;
    return span;
  });
}
