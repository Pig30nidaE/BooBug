import type { SourceError } from '../interp/types.ts';

export type ManorHazard = {
  kind: 'null' | 'invalid-access' | 'double-free' | 'stack-overflow' | 'runtime';
  title: string;
  detail: string;
  pit: boolean;
};

export function manorHazard(error: SourceError | null): ManorHazard | null {
  if (!error) return null;
  const message = error.message;
  const access = /EXC_BAD_ACCESS|SIGSEGV|segmentation fault|access violation|invalid (?:read|write)|null pointer/i.test(message);
  // A zero variable is insufficient evidence. Require an actual access error and
  // an explicit NULL description or a reported fault address equal to zero.
  const address = /\b(?:address|addr)\s*[=:]\s*(0x[\da-f]+|\d+)/i.exec(message)?.[1];
  const nullAccess = access && (/null pointer/i.test(message) ||
    (address !== undefined && /^0(?:x0+|0*)$/i.test(address)));
  const kind = nullAccess ? 'null' : access ? 'invalid-access'
    : error.hazard === 'double-free' || /double free/i.test(message) ? 'double-free'
      : error.hazard === 'stack-overflow' ? 'stack-overflow' : 'runtime';
  const title = kind === 'null' ? 'NULL access · no memory here'
    : kind === 'invalid-access' ? 'Invalid memory access'
      : kind === 'double-free' ? 'Memory already released'
        : kind === 'stack-overflow' ? 'Call stack overflow' : 'Execution stopped';
  return { kind, title, detail: message, pit: kind === 'null' || kind === 'invalid-access' };
}

export const FALL_SECONDS = 1.25;
export const PIT_DEPTH = 2.8;

export function pitDescent(elapsed: number, reducedMotion: boolean): number {
  if (reducedMotion) return 0;
  const t = Math.max(0, Math.min(1, (elapsed - 0.25) / (FALL_SECONDS - 0.25)));
  return -PIT_DEPTH * t * t;
}

export function pitElapsedAtDepth(depth: number): number {
  if (depth >= 0) return 0;
  return 0.25 + Math.sqrt(Math.min(1, -depth / PIT_DEPTH)) * (FALL_SECONDS - 0.25);
}
