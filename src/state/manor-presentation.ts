export const PREPARE_SECONDS = 0.22;
export const APPLY_SECONDS = 0.64;
export const RESULT_SECONDS = 0.46;
export const PRESENTATION_SECONDS = PREPARE_SECONDS + APPLY_SECONDS + RESULT_SECONDS;
export type PresentationPhase = 'travel' | 'prepare' | 'apply' | 'result' | 'ready';

export function presentationPhase(travelling: boolean, age: number | null): PresentationPhase {
  if (travelling) return 'travel';
  if (age === null) return 'ready';
  if (age < PREPARE_SECONDS) return 'prepare';
  if (age < PREPARE_SECONDS + APPLY_SECONDS) return 'apply';
  if (age < PRESENTATION_SECONDS) return 'result';
  return 'ready';
}
