export const MANOR_ATLAS = 'manor';
export const MANOR_MOTION = 'manor-motion';
export const MANOR_ASSET_ROOT = 'assets/haunted-manor/';
export const EXPLORER_IDLE = 'explorer/idle/0';
export const MANOR_SOUNDS = [
  'lift', 'pry', 'door-open', 'door-close', 'success', 'failure', 'reconstruct', 'seal-reject',
] as const;

export type ManorSound = (typeof MANOR_SOUNDS)[number];
export type ManorClip = { frames: string[]; durationMs: number[]; loop: boolean };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseManorClips(
  value: unknown,
  hasFrame: (key: string) => boolean,
): { clips: Map<string, ManorClip>; torchTip: { x: number; y: number } } | null {
  if (!isRecord(value) || !isRecord(value.clips) || !isRecord(value.torchTips)) return null;
  const tip = value.torchTips[EXPLORER_IDLE];
  if (!Array.isArray(tip) || tip.length !== 2) return null;
  const [x, y]: unknown[] = tip;
  if (typeof x !== 'number' || typeof y !== 'number'
      || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  const clips = new Map<string, ManorClip>();
  for (const [key, clip] of Object.entries(value.clips)) {
    if (!isRecord(clip) || typeof clip.loop !== 'boolean') return null;
    const { frames, durationMs } = clip;
    if (!Array.isArray(frames) || !Array.isArray(durationMs)
        || frames.length === 0 || frames.length !== durationMs.length) return null;
    if (!frames.every((frame: unknown): frame is string =>
      typeof frame === 'string' && hasFrame(frame))
        || !durationMs.every((ms: unknown): ms is number => typeof ms === 'number'
            && Number.isFinite(ms) && ms > 0)) return null;
    clips.set(key, { frames, durationMs, loop: clip.loop });
  }
  return { clips, torchTip: { x, y } };
}
