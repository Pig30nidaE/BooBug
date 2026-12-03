import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CHARACTER_DEFAULTS, CHARACTERS, createWardrobeDocument, DEFAULT_CHARACTER_STYLE,
  parseWardrobeDocument, PLAGUE_DOCTOR_STYLE,
} from '../state/character-style.ts';
import {
  LEGACY_WARDROBE_STORAGE_KEY, readWardrobeDocument, saveWardrobeDocument, WARDROBE_STORAGE_KEY,
} from './character-storage.ts';
import type { WardrobeStorage } from './character-storage.ts';

function memoryStorage(): WardrobeStorage {
  const values = new Map<string, string>();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value); },
  };
}

test('missing wardrobe storage opens the existing keeper outfit', () => {
  assert.deepEqual(readWardrobeDocument(memoryStorage()),
    createWardrobeDocument(DEFAULT_CHARACTER_STYLE));
});

test('v2 save and reload preserve doctor choices and named looks', () => {
  const storage = memoryStorage();
  const style = { ...PLAGUE_DOCTOR_STYLE, lantern: false };
  const document = { ...createWardrobeDocument(style),
    looks: [{ id: 'first-look', name: 'Night physician', style }],
  };
  assert.equal(saveWardrobeDocument(document, storage), true);
  assert.deepEqual(readWardrobeDocument(storage), document);
});

test('legacy migration preserves preferences without overwriting the legacy save', () => {
  const storage = memoryStorage();
  const legacy = JSON.stringify({ palette: 'moss', hat: 'hood', lantern: false });
  storage.setItem(LEGACY_WARDROBE_STORAGE_KEY, legacy);
  const migrated = readWardrobeDocument(storage);
  assert.deepEqual(migrated.active, {
    ...DEFAULT_CHARACTER_STYLE, palette: 'moss', hat: 'hood', lantern: false,
  });
  assert.equal(storage.getItem(WARDROBE_STORAGE_KEY), null, 'Reading never writes');
  assert(saveWardrobeDocument(migrated, storage));
  assert.equal(storage.getItem(LEGACY_WARDROBE_STORAGE_KEY), legacy);
});

test('corrupt and unsupported v2 saves fall back to the intact legacy save', () => {
  const storage = memoryStorage();
  storage.setItem(LEGACY_WARDROBE_STORAGE_KEY, JSON.stringify({ palette: 'ember' }));
  for (const invalid of ['{', 'null', '[]', '{"version":2}',
    '{"version":3,"active":{}}', '{"version":2,"active":[]}']) {
    storage.setItem(WARDROBE_STORAGE_KEY, invalid);
    assert.equal(readWardrobeDocument(storage).active.palette, 'ember');
  }
});

test('valid v2 takes precedence and repairs individual invalid fields', () => {
  const storage = memoryStorage();
  storage.setItem(LEGACY_WARDROBE_STORAGE_KEY, JSON.stringify({ palette: 'ember' }));
  storage.setItem(WARDROBE_STORAGE_KEY, JSON.stringify({ version: 2,
    active: { character: 'plague-doctor', palette: 'unknown', lantern: false },
  }));
  assert.deepEqual(readWardrobeDocument(storage).active,
    { ...PLAGUE_DOCTOR_STYLE, lantern: false });
});

test('blocked reads and writes fail safely without mutating an applied appearance', () => {
  const blocked: WardrobeStorage = {
    getItem: () => { throw new Error('Blocked'); },
    setItem: () => { throw new Error('Quota'); },
  };
  const document = createWardrobeDocument(PLAGUE_DOCTOR_STYLE);
  const before = JSON.stringify(document);
  assert.deepEqual(readWardrobeDocument(blocked), createWardrobeDocument(DEFAULT_CHARACTER_STYLE));
  assert.equal(saveWardrobeDocument(document, blocked), false);
  assert.equal(JSON.stringify(document), before);
});

test('full collection choices, favorites and saved looks survive storage round trips', () => {
  const storage = memoryStorage();
  const document = parseWardrobeDocument({
    ...createWardrobeDocument({ ...CHARACTER_DEFAULTS['swamp-collector'], skin: 'teal-scale' }),
    outfits: { ...CHARACTER_DEFAULTS,
      bigfoot: { ...CHARACTER_DEFAULTS.bigfoot, skin: 'snow-fur', coat: 'none', lantern: false },
      'clockwork-doll': { ...CHARACTER_DEFAULTS['clockwork-doll'], skin: 'carved-wood' },
    },
    favorites: ['bigfoot', 'swamp-collector', 'clockwork-doll'],
    looks: [{ id: 'snow-walk', name: 'Snow walk',
      style: { ...CHARACTER_DEFAULTS.bigfoot, skin: 'snow-fur', coat: 'none' } }],
  });
  assert(saveWardrobeDocument(document, storage));
  assert.deepEqual(readWardrobeDocument(storage), document);
  assert.equal(Object.keys(readWardrobeDocument(storage).outfits).length, CHARACTERS.length);
});

test('old v2 storage expands the wardrobe without rewriting the stored document', () => {
  const storage = memoryStorage();
  const oldDocument = JSON.stringify({ version: 2, active: {
    ...PLAGUE_DOCTOR_STYLE, hat: 'top-hat', skin: 'umber', palette: 'wine',
  }, outfits: { 'lantern-keeper': { ...DEFAULT_CHARACTER_STYLE, coat: 'physician' } }, looks: [] });
  storage.setItem(WARDROBE_STORAGE_KEY, oldDocument);
  const document = readWardrobeDocument(storage);
  assert.equal(document.active.hat, 'top-hat');
  assert.equal(document.active.skin, 'umber');
  assert.equal(document.active.palette, 'wine');
  assert.equal(document.outfits['lantern-keeper'].coat, 'physician');
  assert.deepEqual(document.outfits['ghost-keeper'], CHARACTER_DEFAULTS['ghost-keeper']);
  assert.deepEqual(document.favorites, []);
  assert.equal(storage.getItem(WARDROBE_STORAGE_KEY), oldDocument);
});


test('applied browser looks survive blocked persistence and view remounts', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const storage = memoryStorage();
  const original = createWardrobeDocument(DEFAULT_CHARACTER_STYLE);
  storage.setItem(WARDROBE_STORAGE_KEY, JSON.stringify(original));
  const browser: WardrobeStorage = {
    getItem: storage.getItem,
    setItem: () => { throw new Error('Quota exceeded'); },
  };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: browser });
  try {
    const doctor = createWardrobeDocument(PLAGUE_DOCTOR_STYLE);
    assert.deepEqual(readWardrobeDocument(), original);
    assert.equal(saveWardrobeDocument(doctor), false);
    const remounted = readWardrobeDocument();
    assert.deepEqual(remounted, doctor);
    assert.notEqual(remounted, doctor);
    assert.notEqual(remounted.active, doctor.active);
    assert.deepEqual(JSON.parse(storage.getItem(WARDROBE_STORAGE_KEY) ?? 'null'), original);
    assert.deepEqual(readWardrobeDocument(memoryStorage()), original,
      'Injected backends do not read browser session memory');
    assert(saveWardrobeDocument(original, storage));
    assert.deepEqual(readWardrobeDocument(), doctor,
      'Injected backend writes do not replace the browser session');
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
    const updated = createWardrobeDocument({ ...PLAGUE_DOCTOR_STYLE, palette: 'wine' });
    assert(saveWardrobeDocument(updated));
    assert.deepEqual(readWardrobeDocument(), updated);
    assert.deepEqual(JSON.parse(storage.getItem(WARDROBE_STORAGE_KEY) ?? 'null'), updated);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});
