import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  presentationPhase, PREPARE_SECONDS, APPLY_SECONDS, PRESENTATION_SECONDS,
  PLAYBACK_RATES, traceDelta,
} from './manor-presentation.ts';

test('travel takes precedence, then preparation, application, result and completion', () => {
  assert.equal(presentationPhase(true, 100), 'travel');
  assert.equal(presentationPhase(false, null), 'ready');
  assert.equal(presentationPhase(false, 0), 'prepare');
  assert.equal(presentationPhase(false, PREPARE_SECONDS), 'apply');
  assert.equal(presentationPhase(false, PREPARE_SECONDS + APPLY_SECONDS), 'result');
  assert.equal(presentationPhase(false, PRESENTATION_SECONDS), 'ready');
});

test('rates change elapsed presentation time without skipping presentation phases', () => {
  for (const rate of PLAYBACK_RATES) {
    let elapsed = 0;
    const seen = new Set<string>();
    for (let frame = 0; frame < Math.ceil(120 / rate); frame++) {
      seen.add(presentationPhase(false, elapsed));
      elapsed += traceDelta(1 / 60, rate, false);
    }
    assert.deepEqual([...seen], ['prepare', 'apply', 'result', 'ready']);
    assert.ok(Math.abs(elapsed - 2) < 0.07);
  }
});

test('pause freezes trace time at every speed and large frame gaps stay bounded', () => {
  for (const rate of PLAYBACK_RATES) {
    assert.equal(traceDelta(1, rate, true), 0);
    assert.equal(traceDelta(1, rate, false), 0.065 * rate);
    assert.equal(traceDelta(-1, rate, false), 0);
  }
});
