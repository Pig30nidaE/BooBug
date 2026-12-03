import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CHARACTER_CATALOG, CHARACTER_DEFAULTS, CHARACTER_SKINS, CHARACTERS,
  createWardrobeDocument, DEFAULT_CHARACTER_STYLE, MAX_SAVED_LOOKS,
  parseCharacterStyle, parseWardrobeDocument, PLAGUE_DOCTOR_STYLE, sameCharacterStyle,
} from './character-style.ts';
import type { CharacterStyle } from './character-style.ts';

test('missing or damaged wardrobe data restores the complete default outfit', () => {
  for (const value of [null, undefined, false, 0, 'plum', [], ['ember']]) {
    assert.deepEqual(parseCharacterStyle(value), DEFAULT_CHARACTER_STYLE);
  }
});

test('legacy choices migrate without losing disabled accessories', () => {
  const saved = { palette: 'moss', hat: 'none', scarf: false, satchel: false, lantern: false };
  assert.deepEqual(parseCharacterStyle(saved), { ...DEFAULT_CHARACTER_STYLE, ...saved });
  const document = parseWardrobeDocument(saved);
  assert.deepEqual(document.active, { ...DEFAULT_CHARACTER_STYLE, ...saved });
  assert.deepEqual(document.outfits['lantern-keeper'], document.active);
  assert.deepEqual(document.outfits['plague-doctor'], PLAGUE_DOCTOR_STYLE);
  assert.equal(document.version, 2);
});

test('invalid wardrobe fields reset independently without losing valid choices', () => {
  assert.deepEqual(parseCharacterStyle({
    palette: 'downloaded', hat: 'hood', scarf: 'false', satchel: false, lantern: 0,
  }), { ...DEFAULT_CHARACTER_STYLE, hat: 'hood', satchel: false });
  assert.deepEqual(parseCharacterStyle({ character: 'plague-doctor', hat: 'downloaded' }),
    PLAGUE_DOCTOR_STYLE);
});

test('doctor parts, body skin and cloth remain independently configurable', () => {
  const styled: CharacterStyle = {
    ...PLAGUE_DOCTOR_STYLE, mask: 'none', coat: 'keeper', skin: 'umber', hat: 'witch',
    palette: 'ivory', scarf: true, satchel: false, lantern: false,
  };
  assert.deepEqual(parseCharacterStyle(styled), styled);
  assert.deepEqual(parseCharacterStyle({ ...styled, mask: 'obsidian-beak', hat: 'top-hat' }), {
    ...styled, mask: 'obsidian-beak', hat: 'top-hat',
  });
  assert.deepEqual(parseCharacterStyle({ ...DEFAULT_CHARACTER_STYLE, mask: 'ivory-beak' }), {
    ...DEFAULT_CHARACTER_STYLE, mask: 'ivory-beak',
  });
});

test('wardrobe data cannot inject code, inherited choices or workspace settings', () => {
  const saved: unknown = JSON.parse(
    '{"palette":"ember","source":"changed","speed":99,"__proto__":{"hat":"none"}}',
  );
  const parsed = parseCharacterStyle(saved);
  assert.deepEqual(parsed, { ...DEFAULT_CHARACTER_STYLE, palette: 'ember' });
  assert.equal(Object.getPrototypeOf(parsed), Object.prototype);
  assert.equal('source' in parsed, false);
  assert.equal('speed' in parsed, false);
  assert.deepEqual(parseCharacterStyle(Object.create(PLAGUE_DOCTOR_STYLE)),
    DEFAULT_CHARACTER_STYLE);
});

test('parsing does not modify inputs or share mutable default objects', () => {
  const saved = Object.freeze({ palette: 'moss', extra: 7 });
  assert.equal(parseCharacterStyle(saved).palette, 'moss');
  assert.deepEqual(saved, { palette: 'moss', extra: 7 });
  const document = createWardrobeDocument(DEFAULT_CHARACTER_STYLE);
  assert.notEqual(document.active, DEFAULT_CHARACTER_STYLE);
  assert.notEqual(document.active, document.outfits['lantern-keeper']);
  assert.notEqual(document.outfits['plague-doctor'], PLAGUE_DOCTOR_STYLE);
  assert(Object.isFrozen(CHARACTER_DEFAULTS));
  assert(Object.isFrozen(PLAGUE_DOCTOR_STYLE));
});

test('style equality detects each cosmetic change', () => {
  const style = DEFAULT_CHARACTER_STYLE;
  assert(sameCharacterStyle(style, { ...style }));
  const changes: CharacterStyle[] = [
    { ...style, character: 'plague-doctor' }, { ...style, skin: 'porcelain' },
    { ...style, coat: 'physician' }, { ...style, mask: 'ivory-beak' },
    { ...style, palette: 'wine' }, { ...style, hat: 'wide-brim' },
    { ...style, scarf: false }, { ...style, satchel: false }, { ...style, lantern: false },
  ];
  for (const changed of changes) assert.equal(sameCharacterStyle(style, changed), false);
});

test('v2 preserves inactive outfits and makes active appearance authoritative', () => {
  const doctor = { ...PLAGUE_DOCTOR_STYLE, palette: 'wine' };
  const keeper = { ...DEFAULT_CHARACTER_STYLE, palette: 'moss', hat: 'hood' };
  const input = { version: 2, active: doctor, outfits: {
    'plague-doctor': { ...doctor, palette: 'ivory' },
    'lantern-keeper': keeper,
  }, looks: [] };
  const before = JSON.stringify(input);
  const document = parseWardrobeDocument(input);
  assert.deepEqual(document.active, doctor);
  assert.deepEqual(document.outfits['plague-doctor'], doctor);
  assert.deepEqual(document.outfits['lantern-keeper'], keeper);
  assert.equal(JSON.stringify(input), before);
});

test('outfit slots cannot change character identity', () => {
  const document = parseWardrobeDocument({ version: 2, active: PLAGUE_DOCTOR_STYLE,
    outfits: { 'lantern-keeper': { ...DEFAULT_CHARACTER_STYLE, character: 'plague-doctor' } },
  });
  assert.equal(document.outfits['lantern-keeper'].character, 'lantern-keeper');
  assert.deepEqual(document.outfits['plague-doctor'], PLAGUE_DOCTOR_STYLE);
});

test('saved looks trim names, reject invalid entries and deduplicate stable IDs', () => {
  const document = parseWardrobeDocument({ version: 2, active: PLAGUE_DOCTOR_STYLE, looks: [
    null, 4, { id: 'no-style', name: 'No style' },
    { id: 'bad id', name: 'Invalid id', style: DEFAULT_CHARACTER_STYLE },
    { id: 'empty', name: '   ', style: DEFAULT_CHARACTER_STYLE },
    { id: 'a'.repeat(65), name: 'Long id', style: DEFAULT_CHARACTER_STYLE },
    { id: 'look-1', name: '  Night physician  ', style: PLAGUE_DOCTOR_STYLE },
    { id: 'look-1', name: 'Duplicate', style: DEFAULT_CHARACTER_STYLE },
    { id: 'look_2', name: 'x'.repeat(80), style: DEFAULT_CHARACTER_STYLE },
  ] });
  assert.deepEqual(document.looks, [
    { id: 'look-1', name: 'Night physician', style: PLAGUE_DOCTOR_STYLE },
    { id: 'look_2', name: 'x'.repeat(40), style: DEFAULT_CHARACTER_STYLE },
  ]);
});

test('saved looks have a bounded count and round-trip without loss', () => {
  const document = parseWardrobeDocument({ version: 2, active: PLAGUE_DOCTOR_STYLE,
    looks: Array.from({ length: 20 }, (_, index) => ({
      id: 'look-' + index, name: 'Look ' + index, style: PLAGUE_DOCTOR_STYLE,
    })),
  });
  assert.equal(document.looks.length, MAX_SAVED_LOOKS);
  assert.equal(document.looks.at(-1)?.id, 'look-11');
  assert.deepEqual(parseWardrobeDocument(JSON.parse(JSON.stringify(document))), document);
});

test('malformed document containers restore a complete usable wardrobe', () => {
  for (const value of [null, false, [], { version: 2, active: false, outfits: [], looks: {} }]) {
    assert.deepEqual(parseWardrobeDocument(value), createWardrobeDocument(DEFAULT_CHARACTER_STYLE));
  }
});

test('all eleven identities have independent defaults and three fitted material skins', () => {
  const document = createWardrobeDocument(DEFAULT_CHARACTER_STYLE);
  assert.equal(CHARACTERS.length, 11);
  assert.equal(new Set(CHARACTERS.map(item => item.id)).size, 11);
  assert.equal(Object.keys(document.outfits).length, 11);
  for (const character of CHARACTERS) {
    const defaults = CHARACTER_DEFAULTS[character.id];
    assert.deepEqual(parseCharacterStyle({ character: character.id }), defaults);
    assert.deepEqual(document.outfits[character.id], defaults);
    assert.notEqual(document.outfits[character.id], defaults);
    assert.equal(character.skins.length, 3);
    assert(character.coats.includes('none'));
    assert(character.coats.length >= 3);
    assert.equal(new Set(character.skins.map(id => CHARACTER_SKINS[id].color)).size, 3);
    for (const skin of character.skins) {
      for (const coat of character.coats) {
        for (const hat of character.hats) {
          const style = { ...defaults, skin, coat, hat, lantern: false, satchel: false };
          assert.deepEqual(parseCharacterStyle(style), style);
        }
      }
    }
  }
  assert.notEqual(CHARACTER_SKINS['carved-wood'].roughness,
    CHARACTER_SKINS['glazed-porcelain'].roughness);
  assert(CHARACTER_SKINS['burnished-copper'].metalness > 0.5);
  assert(CHARACTER_SKINS['mint-spirit'].emissive > 0);
});

test('foreign clothes and skins normalize without resetting valid body choices', () => {
  const bigfoot = CHARACTER_DEFAULTS.bigfoot;
  assert.deepEqual(parseCharacterStyle({ ...bigfoot, skin: 'porcelain', coat: 'physician',
    mask: 'ivory-beak', hat: 'witch', palette: 'wine', lantern: false }), {
    ...bigfoot, palette: 'wine', lantern: false,
  });
  const clockwork = CHARACTER_DEFAULTS['clockwork-doll'];
  assert.deepEqual(parseCharacterStyle({ ...clockwork, skin: 'burnished-copper',
    coat: 'tailcoat', hat: 'top-hat', mask: 'obsidian-beak' }), {
    ...clockwork, skin: 'burnished-copper', coat: 'tailcoat', hat: 'top-hat',
  });
  const vampire = { ...CHARACTER_DEFAULTS['vampire-librarian'],
    skin: 'umber', coat: 'physician', hat: 'hood', mask: 'ivory-beak' };
  assert.deepEqual(parseCharacterStyle(vampire), vampire);
  for (const character of CHARACTERS) {
    const result = parseCharacterStyle({ ...CHARACTER_DEFAULTS[character.id],
      skin: 'downloaded', coat: 'downloaded', mask: 'downloaded', hat: 'downloaded' });
    assert(CHARACTER_CATALOG[character.id].skins.includes(result.skin));
    assert(CHARACTER_CATALOG[character.id].coats.includes(result.coat));
    assert(CHARACTER_CATALOG[character.id].masks.includes(result.mask));
    assert(CHARACTER_CATALOG[character.id].hats.includes(result.hat));
  }
});

test('old two-character v2 saves retain both outfits while filling the new identities', () => {
  const keeper = { ...DEFAULT_CHARACTER_STYLE, skin: 'umber', coat: 'physician',
    mask: 'obsidian-beak', hat: 'top-hat', palette: 'ivory', scarf: false };
  const doctor = { ...PLAGUE_DOCTOR_STYLE, skin: 'porcelain', coat: 'keeper',
    mask: 'none', hat: 'witch', palette: 'moss', lantern: false };
  const original = { version: 2, active: doctor, outfits: {
    'lantern-keeper': keeper, 'plague-doctor': doctor,
  }, looks: [{ id: 'old-look', name: 'Old keeper', style: keeper }] };
  const before = JSON.stringify(original);
  const parsed = parseWardrobeDocument(original);
  assert.deepEqual(parsed.active, doctor);
  assert.deepEqual(parsed.outfits['lantern-keeper'], keeper);
  assert.deepEqual(parsed.outfits['plague-doctor'], doctor);
  assert.deepEqual(parsed.looks[0]?.style, keeper);
  assert.deepEqual(parsed.favorites, []);
  for (const item of CHARACTERS.slice(2)) {
    assert.deepEqual(parsed.outfits[item.id], CHARACTER_DEFAULTS[item.id]);
  }
  assert.equal(JSON.stringify(original), before);
});

test('favorites accept only real identities once, preserve order and ignore inherited data', () => {
  const document = createWardrobeDocument(CHARACTER_DEFAULTS['ghost-keeper']);
  const saved = { ...document, favorites: ['bigfoot', null, 'bigfoot', '__proto__',
    'ghost-keeper', { id: 'clockwork-doll' }, 'clockwork-doll'] };
  const before = JSON.stringify(saved);
  const parsed = parseWardrobeDocument(saved);
  assert.deepEqual(parsed.favorites, ['bigfoot', 'ghost-keeper', 'clockwork-doll']);
  assert.deepEqual(parsed.active, document.active);
  assert.equal(JSON.stringify(saved), before);
  assert.deepEqual(parseWardrobeDocument({ ...document, favorites: 'bigfoot' }).favorites, []);
  const inherited = Object.assign(Object.create({ favorites: ['bigfoot'] }), document);
  delete inherited.favorites;
  assert.deepEqual(parseWardrobeDocument(inherited).favorites, []);
  assert.deepEqual(parseWardrobeDocument(JSON.parse(JSON.stringify(parsed))), parsed);
});

test('new saved looks keep body identity while repairing parts from another body', () => {
  const parsed = parseWardrobeDocument({ version: 2,
    active: CHARACTER_DEFAULTS['pumpkin-scarecrow'],
    looks: [{ id: 'doll-look', name: 'Copper evening', style: {
      character: 'clockwork-doll', skin: 'burnished-copper', coat: 'field-jacket',
      hat: 'wide-brim', mask: 'ivory-beak',
    } }],
    outfits: { bigfoot: { ...CHARACTER_DEFAULTS['ghost-keeper'], character: 'ghost-keeper' } },
  });
  assert.deepEqual(parsed.looks[0]?.style, {
    ...CHARACTER_DEFAULTS['clockwork-doll'], skin: 'burnished-copper', hat: 'wide-brim',
  });
  assert.equal(parsed.outfits.bigfoot.character, 'bigfoot');
  assert.equal(parsed.outfits.bigfoot.skin, 'brown-fur');
  assert.equal(parsed.outfits.bigfoot.coat, 'field-jacket');
});
