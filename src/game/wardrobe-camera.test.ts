import assert from 'node:assert/strict';
import { test } from 'node:test';
import { wardrobeFrustum } from './wardrobe-camera.ts';

test('preview actor stays centered in wide and stacked wardrobe layouts', () => {
  for (const [width, height, area] of [
    [1280, 800, { x: 20, y: 90, width: 740, height: 580 }],
    [390, 740, { x: 12, y: 60, width: 366, height: 260 }],
  ] as const) {
    const f = wardrobeFrustum(width, height, area, 1);
    const x = -f.left / (f.right - f.left) * width;
    const y = f.top / (f.top - f.bottom) * height;
    assert(Math.abs(x - area.x - area.width / 2) < 0.001);
    assert(Math.abs(y - area.y - area.height / 2) < 0.001);
    assert(2.34 / (f.top - f.bottom) * height <= area.height + 0.001);
    assert(1.46 / (f.right - f.left) * width <= area.width + 0.001);
  }
});

test('zoom preserves preview center and empty measurement stays finite', () => {
  const area = { x: 0, y: 20, width: 350, height: 300 };
  const rest = wardrobeFrustum(600, 800, area, 1);
  const close = wardrobeFrustum(600, 800, area, 1.5);
  assert(Math.abs((rest.right - rest.left) / (close.right - close.left) - 1.5) < 0.001);
  assert.deepEqual(wardrobeFrustum(600, 800, null, 1),
    wardrobeFrustum(600, 800, { x: 0, y: 0, width: 600, height: 800 }, 1));
  for (const value of Object.values(wardrobeFrustum(600, 800,
    { x: 0, y: 0, width: 0, height: 0 }, 1))) assert(Number.isFinite(value));
});
test('game scale preserves the gameplay pixels per world unit in the preview area', () => {
  const camera = wardrobeFrustum(1200, 800, { x: 10, y: 80, width: 730, height: 600 }, 1, 5.15);
  assert.equal(camera.top - camera.bottom, 10.3);
  assert(Math.abs((camera.right - camera.left) / (camera.top - camera.bottom) - 1.5) < 1e-10);
});
