export interface WardrobeViewport {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

// Project the actor into the measured empty space, including stacked narrow layouts.
export function wardrobeFrustum(
  width: number, height: number, viewport: WardrobeViewport | null, zoom: number,
  gameHalf?: number,
) {
  const area = viewport ?? { x: 0, y: 0, width, height };
  const half = (gameHalf ?? Math.max(
    1.17 * height / Math.max(1, area.height),
    0.73 * height / Math.max(1, area.width),
  )) / zoom;
  const span = half * width / height;
  const offsetX = span * (1 - 2 * (area.x + area.width / 2) / width);
  const offsetY = half * (2 * (area.y + area.height / 2) / height - 1);
  return {
    left: -span + offsetX, right: span + offsetX,
    top: half + offsetY, bottom: -half + offsetY,
  };
}
