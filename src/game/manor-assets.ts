export const MANOR_ATLAS = 'manor';
export const MANOR_MOTION = 'manor-motion';
export const MANOR_ASSET_ROOT = 'assets/haunted-manor/';
export const EXPLORER_IDLE = 'explorer/idle/0';
export const MANOR_SOUNDS = [
  'lift', 'pry', 'door-open', 'door-close', 'success', 'failure', 'seal-reject',
  'drop', 'seal-paper', 'build-room', 'saw', 'skid', 'watch-bell',
] as const;

export type ManorSound = (typeof MANOR_SOUNDS)[number];
export type ManorClip = { frames: string[]; durationMs: number[]; loop: boolean };
type ArtPoint = { x: number; y: number };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function artPoint(value: unknown): ArtPoint | null {
  if (!Array.isArray(value) || value.length !== 2) return null;
  const [x, y]: unknown[] = value;
  return typeof x === 'number' && typeof y === 'number'
    && Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 ? { x, y } : null;
}

export function parseManorClips(
  value: unknown,
  hasFrame: (key: string) => boolean,
): {
  clips: Map<string, ManorClip>;
  torchTips: Map<string, ArtPoint>;
  foot: ArtPoint;
  beam: ArtPoint;
} | null {
  if (!isRecord(value) || !isRecord(value.clips) || !isRecord(value.torchTips)
      || !isRecord(value.anchors)) return null;
  const foot = artPoint(value.anchors.ghost);
  const beam = artPoint(value.anchors.torch);
  if (foot === null || beam === null) return null;
  const torchTips = new Map<string, ArtPoint>();
  for (const [frame, point] of Object.entries(value.torchTips)) {
    const tip = artPoint(point);
    if (tip === null || !hasFrame(frame)) return null;
    torchTips.set(frame, tip);
  }
  if (!torchTips.has(EXPLORER_IDLE)) return null;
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
  return { clips, torchTips, foot, beam };
}
