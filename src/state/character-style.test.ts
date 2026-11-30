import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_CHARACTER_STYLE, parseCharacterStyle } from './character-style.ts';

test('missing or damaged wardrobe data restores the complete default outfit', () => {
  for (const value of [null, undefined, false, 0, 'plum', [], ['ember']]) {
    assert.deepEqual(parseCharacterStyle(value), DEFAULT_CHARACTER_STYLE);
  }
});

test('wardrobe parser preserves valid choices including disabled accessories', () => {
  const saved = {
    palette: 'moss', hat: 'none', scarf: false, satchel: false, lantern: false,
  };
  assert.deepEqual(parseCharacterStyle(saved), saved);
  assert.deepEqual(parseCharacterStyle({ ...saved, palette: 'ember', hat: 'hood' }), {
    ...saved, palette: 'ember', hat: 'hood',
  });
});

test('invalid wardrobe fields reset independently without losing valid choices', () => {
  assert.deepEqual(parseCharacterStyle({
    palette: 'downloaded', hat: 'hood', scarf: 'false', satchel: false, lantern: 0,
  }), {
    ...DEFAULT_CHARACTER_STYLE, hat: 'hood', satchel: false,
  });
});

test('wardrobe data cannot inject code or other workspace settings', () => {
  const saved: unknown = JSON.parse(
    '{"palette":"ember","source":"changed","speed":99,"__proto__":{"hat":"none"}}',
  );
  const parsed = parseCharacterStyle(saved);
  assert.deepEqual(parsed, { ...DEFAULT_CHARACTER_STYLE, palette: 'ember' });
  assert.equal(Object.getPrototypeOf(parsed), Object.prototype);
  assert.equal('source' in parsed, false);
  assert.equal('speed' in parsed, false);
});

test('parsing does not modify the saved object or share the default object', () => {
  const saved = Object.freeze({ palette: 'moss', extra: 7 });
  const parsed = parseCharacterStyle(saved);
  assert.equal(parsed.palette, 'moss');
  assert.deepEqual(saved, { palette: 'moss', extra: 7 });
  assert.notEqual(parseCharacterStyle(null), DEFAULT_CHARACTER_STYLE);
  assert.equal(DEFAULT_CHARACTER_STYLE.palette, 'plum');
});
