import type { Snapshot } from '../interp/types.ts';
import type { ExecutionBeat } from './manor-execution.ts';

export const PREPARE_SECONDS = 0.22;
export const APPLY_SECONDS = 0.64;
export const RESULT_SECONDS = 0.46;
export const PRESENTATION_SECONDS = PREPARE_SECONDS + APPLY_SECONDS + RESULT_SECONDS;
export type PresentationPhase = 'travel' | 'prepare' | 'apply' | 'result' | 'ready';
export const PLAYBACK_RATES = [0.5, 1, 2, 4] as const;
export type PlaybackRate = (typeof PLAYBACK_RATES)[number];

// History seeks and skipped observations are state selection, not continuous execution.
export function canAnimateTransition(previous: Snapshot | undefined, next: Snapshot,
  beat: ExecutionBeat | null, requested: boolean): boolean {
  return requested && previous?.status === 'running' &&
    next.step === previous.step + 1 && beat?.step === next.step;
}

// Only trace time changes speed. Camera and manual movement use wall-clock time.
export function traceDelta(wallDelta: number, rate: PlaybackRate, paused: boolean): number {
  return paused ? 0 : Math.max(0, Math.min(0.065, wallDelta)) * rate;
}

export function presentationPhase(travelling: boolean, age: number | null): PresentationPhase {
  if (travelling) return 'travel';
  if (age === null) return 'ready';
  if (age < PREPARE_SECONDS) return 'prepare';
  if (age < PREPARE_SECONDS + APPLY_SECONDS) return 'apply';
  if (age < PRESENTATION_SECONDS) return 'result';
  return 'ready';
}
