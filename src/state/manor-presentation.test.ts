import assert from 'node:assert/strict';
import { test } from 'node:test';
import { presentationPhase, PREPARE_SECONDS, APPLY_SECONDS, PRESENTATION_SECONDS } from './manor-presentation.ts';

test('travel takes precedence, then preparation, application, result and completion', () => {
  assert.equal(presentationPhase(true, 100), 'travel');
  assert.equal(presentationPhase(false, null), 'ready');
  assert.equal(presentationPhase(false, 0), 'prepare');
  assert.equal(presentationPhase(false, PREPARE_SECONDS), 'apply');
  assert.equal(presentationPhase(false, PREPARE_SECONDS + APPLY_SECONDS), 'result');
  assert.equal(presentationPhase(false, PRESENTATION_SECONDS), 'ready');
});
