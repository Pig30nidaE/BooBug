import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  clampDockWidth,
  clampTimelineHeight,
  DEFAULT_LAYOUT,
  dockWidthForDebugView,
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
  assert.equal(clampDockWidth(900, 1000), 880);
  assert.equal(clampDockWidth(100, 1000), 120);
  // Narrow window (600 px) keeps both editor and map >= 120 px.
  assert.equal(clampDockWidth(550, 600), 480);
  assert.equal(clampDockWidth(400, 200), 120);
  assert.equal(clampTimelineHeight(600, 700), 520);
  assert.equal(clampTimelineHeight(20, 700), 110);
});

test('dockWidthForDebugView gives map >= 60% in play and editor >= 60% in explore', () => {
  const playDock = dockWidthForDebugView('play', 1000);
  const exploreDock = dockWidthForDebugView('explore', 1000);
  assert.ok(1000 - playDock >= 600, `expected map >= 600, got ${1000 - playDock}`);
  assert.ok(exploreDock >= 600, `expected editor >= 600, got ${exploreDock}`);
});

test('togglePanel flips one panel', () => {
  const closed = togglePanel(DEFAULT_LAYOUT, 'inspector');
  assert.equal(closed.inspector, false);
  assert.equal(closed.code, true);
  assert.equal(togglePanel(closed, 'inspector').inspector, true);
});
