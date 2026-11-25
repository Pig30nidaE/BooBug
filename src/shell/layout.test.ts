import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  clampDockWidth,
  clampTimelineHeight,
  DEFAULT_LAYOUT,
  parseLayout,
  togglePanel,
} from './layout.ts';

test('parseLayout keeps valid fields and defaults the rest', () => {
  assert.deepEqual(parseLayout(null), DEFAULT_LAYOUT);
  assert.deepEqual(parseLayout({ code: false, dockWidth: 500, timeline: 'yes', timelineHeight: -3 }), {
    ...DEFAULT_LAYOUT,
    code: false,
    dockWidth: 500,
  });
});

test('the code panel and timeline never squeeze the map or each other away', () => {
  assert.equal(clampDockWidth(900, 1000), 760);
  assert.equal(clampDockWidth(100, 1000), 280);
  // A window too small for both keeps the code panel minimum.
  assert.equal(clampDockWidth(400, 300), 280);
  assert.equal(clampTimelineHeight(600, 700), 500);
  assert.equal(clampTimelineHeight(20, 700), 110);
});

test('togglePanel flips one panel', () => {
  const closed = togglePanel(DEFAULT_LAYOUT, 'inspector');
  assert.equal(closed.inspector, false);
  assert.equal(closed.code, true);
  assert.equal(togglePanel(closed, 'inspector').inspector, true);
});
