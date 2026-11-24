// Times rewinds: select a snapshot and ask the map to draw it.
import type { Snapshot } from '../interp/types.ts';
import type { Controller, Session } from './session.ts';

export interface RewindBench {
  count: number;
  medianMs: number;
  minMs: number;
  maxMs: number;
  totalMs: number;
}

export function runRewindBench(
  ctrl: Controller,
  full: Session,
  show: (s: Snapshot) => void,
  count: number,
): RewindBench {
  const times: number[] = [];
  let s = full;
  for (let i = 0; i < count; i += 1) {
    const t0 = performance.now();
    s = ctrl.select(s, i % full.log.length);
    show(s.log[s.selected]);
    times.push(performance.now() - t0);
  }
  const sorted = [...times].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  return {
    count,
    medianMs: median,
    minMs: sorted[0],
    maxMs: sorted[sorted.length - 1],
    totalMs: times.reduce((a, b) => a + b, 0),
  };
}
