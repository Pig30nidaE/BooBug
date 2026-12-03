import {
  createWardrobeDocument, DEFAULT_CHARACTER_STYLE, parseCharacterStyle, parseWardrobeDocument,
} from '../state/character-style.ts';
import type { WardrobeDocument } from '../state/character-style.ts';

export const WARDROBE_STORAGE_KEY = 'boobug.character-style.v2';
export const LEGACY_WARDROBE_STORAGE_KEY = 'boobug.character-style.v1';

// Applied looks survive view unmounts even when browser persistence is blocked.
let sessionDocument: WardrobeDocument | null = null;

export interface WardrobeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function readValue(storage: WardrobeStorage, key: string): unknown {
  try {
    const text = storage.getItem(key);
    return text === null ? null : JSON.parse(text);
  } catch {
    return null;
  }
}

export function readWardrobeDocument(storage?: WardrobeStorage): WardrobeDocument {
  try {
    if (storage === undefined && sessionDocument !== null) {
      return parseWardrobeDocument(sessionDocument);
    }
    const source = storage ?? localStorage;
    const saved = readValue(source, WARDROBE_STORAGE_KEY);
    if (typeof saved === 'object' && saved !== null && !Array.isArray(saved) &&
      Object.hasOwn(saved, 'version') && 'version' in saved && saved.version === 2 &&
      Object.hasOwn(saved, 'active') && 'active' in saved &&
      typeof saved.active === 'object' && saved.active !== null && !Array.isArray(saved.active)) {
      return parseWardrobeDocument(saved);
    }
    return createWardrobeDocument(parseCharacterStyle(readValue(source, LEGACY_WARDROBE_STORAGE_KEY)));
  } catch {
    return createWardrobeDocument(DEFAULT_CHARACTER_STYLE);
  }
}

export function saveWardrobeDocument(document: WardrobeDocument,
  storage?: WardrobeStorage): boolean {
  try {
    const normalized = parseWardrobeDocument(document);
    if (storage === undefined) sessionDocument = normalized;
    (storage ?? localStorage).setItem(WARDROBE_STORAGE_KEY, JSON.stringify(normalized));
    return true;
  } catch {
    return false;
  }
}
