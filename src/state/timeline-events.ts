// Pure: turns consecutive snapshots into one readable event per step for the timeline log.
import { leakedBlocks, peekNextLine } from '../interp/interpreter.ts';
import type { Program, Snapshot } from '../interp/types.ts';

export type EventKind = 'start' | 'line' | 'call' | 'return' | 'alloc' | 'free' | 'exit' | 'error';

export interface TimelineEvent {
  step: number;
  kind: EventKind;
  fn: string;
  line: number | null;
  text: string;
}

function topFn(s: Snapshot): string {
  return s.frames[s.frames.length - 1]?.fn ?? 'main';
}

function changedVars(prev: Snapshot, next: Snapshot): string {
  const a = prev.frames[prev.frames.length - 1];
  const b = next.frames[next.frames.length - 1];
  if (a === undefined || b === undefined || a.fn !== b.fn) return '';
  return Object.entries(b.vars)
    .filter(([name, value]) => a.vars[name] !== value)
    .map(([name, value]) => `${name} = ${value}`)
    .join(', ');
}

export function describeStep(prev: Snapshot, next: Snapshot, program: Program): TimelineEvent {
  const at = peekNextLine(prev, program);
  const line = typeof at === 'number' ? at : null;
  const fn = topFn(prev);
  const base = { step: next.step, fn, line };
  if (next.status === 'error' && next.error !== null) {
    return { ...base, kind: 'error', line: next.error.line, text: next.error.message };
  }
  if (next.status === 'terminated') {
    const leaks = leakedBlocks(next).length;
    const tail = leaks === 0 ? 'no leaks' : `${leaks} block(s) never freed`;
    return { ...base, kind: 'exit', text: `main returned ${next.returnValue} · ${tail}` };
  }
  if (next.frames.length > prev.frames.length) {
    const callee = next.frames[next.frames.length - 1];
    const args = Object.entries(callee.vars)
      .map(([name, value]) => `${name}=${value}`)
      .join(', ');
    return { ...base, kind: 'call', text: `${fn} calls ${callee.fn}(${args})` };
  }
  if (next.frames.length < prev.frames.length) {
    const changes = changedVars({ ...prev, frames: prev.frames.slice(0, -1) }, next);
    const into = topFn(next);
    return {
      ...base,
      kind: 'return',
      text: `${fn} returns to ${into}${changes === '' ? '' : ` · ${changes}`}`,
    };
  }
  if (next.heap.length > prev.heap.length) {
    const block = next.heap[next.heap.length - 1];
    return {
      ...base,
      kind: 'alloc',
      text: `malloc(${block.size}) → block #${block.id} in ${block.allocFn}`,
    };
  }
  const freed = next.heap.find((b, i) => b.freed && !prev.heap[i]?.freed);
  if (freed !== undefined) {
    return { ...base, kind: 'free', text: `free(block #${freed.id}) · ${freed.size} bytes back` };
  }
  const changes = changedVars(prev, next);
  // Native runs carry program output: show what this step printed.
  const printed = (next.stdout ?? '').slice((prev.stdout ?? '').length);
  if (printed !== '') {
    const shown = JSON.stringify(printed.length > 60 ? `${printed.slice(0, 60)}…` : printed);
    return { ...base, kind: 'line', text: `prints ${shown}${changes === '' ? '' : ` · ${changes}`}` };
  }
  return { ...base, kind: 'line', text: changes === '' ? `${fn}: line ${line}` : changes };
}

export function buildEvents(log: readonly Snapshot[], program: Program): TimelineEvent[] {
  const events: TimelineEvent[] = [
    { step: 0, kind: 'start', fn: 'main', line: null, text: 'Enter main' },
  ];
  for (let k = 1; k < log.length; k += 1) events.push(describeStep(log[k - 1], log[k], program));
  return events;
}

export function liveHeapBytes(s: Snapshot): number {
  return s.heap.filter((b) => !b.freed).reduce((sum, b) => sum + b.size, 0);
}
