// Eight plots per page keep the heap footprint independent of allocation count.
export const plotsPerPage = 8;
export function plot(slot, bytes) {
  const local = slot % plotsPerPage;
  const size = bytes < 32 ? 2 : bytes < 1024 ? 3 : 4;
  return {
    slot,
    page: Math.floor(slot / plotsPerPage),
    size,
    u: -7 - Math.floor(local / 4) * 5,
    v: (local % 4) * 4,
  };
}
export function wander(h, now) {
  const seconds = now / 1000 + h.number * 7.13;
  const phase = seconds % 8;
  // Walk between four inset corners, then linger beside a headstone.
  const corners = [
    [0, 0],
    [1, 0.3],
    [0.65, 1],
    [0, 0.7],
  ];
  const leg = Math.min(3, Math.floor(phase / 2));
  const t = Math.min(1, (phase % 2) / 1.4),
    ease = t * t * (3 - 2 * t);
  const [a, b] = [corners[leg], corners[(leg + 1) % 4]];
  return {
    u: h.u + 0.2 + (h.size - 1.4) * (a[0] + (b[0] - a[0]) * ease),
    v: h.v + 0.2 + 1.4 * (a[1] + (b[1] - a[1]) * ease),
    moving: t < 1,
  };
}
