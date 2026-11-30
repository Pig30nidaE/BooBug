import { CHARACTER_CATALOG, CHARACTERS } from './character-catalog.ts';
import type { CharacterId, CoatId, HatId, MaskId, SkinId } from './character-catalog.ts';
export { CHARACTER_CATALOG, CHARACTERS, CHARACTER_SKINS } from './character-catalog.ts';
export type { CharacterDefinition, CharacterId, CharacterSkin, CoatId, HatId, MaskId, SkinId }
  from './character-catalog.ts';

export interface CharacterStyle {
  readonly character: CharacterId;
  readonly skin: SkinId;
  readonly coat: CoatId;
  readonly mask: MaskId;
  readonly palette: 'plum' | 'moss' | 'ember' | 'ink' | 'ivory' | 'wine';
  readonly hat: HatId;
  readonly scarf: boolean;
  readonly satchel: boolean;
  readonly lantern: boolean;
}

export type CharacterPreview = 'idle' | 'walk' | 'run' | 'interact' | 'inscribe' | 'flinch';

interface CharacterPalette {
  readonly coat: number;
  readonly lining: number;
  readonly scarf: number;
  readonly leather: number;
  readonly brass: number;
}

export const CHARACTER_PALETTES: Readonly<Record<CharacterStyle['palette'], CharacterPalette>> = {
  plum: { coat: 0x48305e, lining: 0x84638d, scarf: 0xd99a59, leather: 0x47333c, brass: 0xd9af64 },
  moss: { coat: 0x344e48, lining: 0x77958b, scarf: 0xd3b277, leather: 0x403a31, brass: 0xc6ac72 },
  ember: { coat: 0x703d3c, lining: 0xae7970, scarf: 0x8db9b2, leather: 0x49322f, brass: 0xe1b475 },
  ink: { coat: 0x242932, lining: 0x566575, scarf: 0x8c514d, leather: 0x342c2b, brass: 0xb69b62 },
  ivory: { coat: 0xbcb098, lining: 0x6e746b, scarf: 0x664646, leather: 0x493b31, brass: 0xa48b56 },
  wine: { coat: 0x542d3c, lining: 0x92717e, scarf: 0xb4a383, leather: 0x332b32, brass: 0xbda06c },
};

export const DEFAULT_CHARACTER_STYLE: CharacterStyle = Object.freeze({
  character: 'lantern-keeper', skin: 'warm', coat: 'keeper', mask: 'none',
  palette: 'plum', hat: 'witch', scarf: true, satchel: true, lantern: true,
});

export const PLAGUE_DOCTOR_STYLE: CharacterStyle = Object.freeze({
  character: 'plague-doctor', skin: 'warm', coat: 'physician', mask: 'ivory-beak',
  palette: 'ink', hat: 'wide-brim', scarf: false, satchel: true, lantern: true,
});

function creatureStyle(character: CharacterId, skin: SkinId, coat: CoatId,
  palette: CharacterStyle['palette']): CharacterStyle {
  return Object.freeze({
    ...DEFAULT_CHARACTER_STYLE, character, skin, coat, palette, hat: 'none', scarf: false,
  });
}

export const CHARACTER_DEFAULTS: Readonly<Record<CharacterId, CharacterStyle>> = Object.freeze({
  'lantern-keeper': DEFAULT_CHARACTER_STYLE,
  'plague-doctor': PLAGUE_DOCTOR_STYLE,
  bigfoot: creatureStyle('bigfoot', 'brown-fur', 'field-jacket', 'moss'),
  'clockwork-doll': creatureStyle('clockwork-doll', 'glazed-porcelain', 'waistcoat', 'wine'),
  'pumpkin-scarecrow': creatureStyle('pumpkin-scarecrow', 'harvest-pumpkin', 'patchwork', 'moss'),
  'stitched-doll': creatureStyle('stitched-doll', 'linen-cloth', 'patchwork', 'plum'),
  'skeleton-butler': creatureStyle('skeleton-butler', 'aged-bone', 'tailcoat', 'ink'),
  'vampire-librarian': creatureStyle('vampire-librarian', 'porcelain', 'scholar', 'wine'),
  'werewolf-gardener': creatureStyle('werewolf-gardener', 'ash-fur', 'field-jacket', 'moss'),
  'swamp-collector': creatureStyle('swamp-collector', 'moss-scale', 'apron', 'ivory'),
  'ghost-keeper': creatureStyle('ghost-keeper', 'mint-spirit', 'ghost-shroud', 'ivory'),
});

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function field(value: Record<string, unknown>, key: string): unknown {
  return Object.hasOwn(value, key) ? value[key] : undefined;
}

function choice<T extends string>(value: unknown, choices: readonly T[], fallback: T): T {
  return choices.find(candidate => candidate === value) ?? fallback;
}

// Only validated cosmetic fields cross the persistence boundary.
export function parseCharacterStyle(value: unknown): CharacterStyle {
  if (!record(value)) return { ...DEFAULT_CHARACTER_STYLE };
  const character = CHARACTERS.find(item => item.id === field(value, 'character'))?.id
    ?? 'lantern-keeper';
  const catalog = CHARACTER_CATALOG[character];
  const defaults = CHARACTER_DEFAULTS[character];
  const boolean = (key: 'scarf' | 'satchel' | 'lantern') => {
    const saved = field(value, key);
    return typeof saved === 'boolean' ? saved : defaults[key];
  };
  return {
    character,
    skin: choice(field(value, 'skin'), catalog.skins, defaults.skin),
    coat: choice(field(value, 'coat'), catalog.coats, defaults.coat),
    mask: choice(field(value, 'mask'), catalog.masks, defaults.mask),
    palette: choice(field(value, 'palette'),
      ['plum', 'moss', 'ember', 'ink', 'ivory', 'wine'], defaults.palette),
    hat: choice(field(value, 'hat'), catalog.hats, defaults.hat),
    scarf: boolean('scarf'), satchel: boolean('satchel'), lantern: boolean('lantern'),
  };
}

export function sameCharacterStyle(left: CharacterStyle, right: CharacterStyle): boolean {
  return left.character === right.character && left.skin === right.skin &&
    left.coat === right.coat && left.mask === right.mask && left.palette === right.palette &&
    left.hat === right.hat && left.scarf === right.scarf && left.satchel === right.satchel &&
    left.lantern === right.lantern;
}

export interface SavedLook {
  readonly id: string;
  readonly name: string;
  readonly style: CharacterStyle;
}

export interface WardrobeDocument {
  readonly version: 2;
  readonly active: CharacterStyle;
  readonly outfits: Readonly<Record<CharacterId, CharacterStyle>>;
  readonly looks: readonly SavedLook[];
  readonly favorites?: readonly CharacterId[];
}

export const MAX_SAVED_LOOKS = 12;
export const MAX_LOOK_NAME_LENGTH = 40;

export function createWardrobeDocument(style: CharacterStyle): WardrobeDocument {
  const active = parseCharacterStyle(style);
  const outfits = { ...CHARACTER_DEFAULTS };
  for (const item of CHARACTERS) outfits[item.id] = { ...CHARACTER_DEFAULTS[item.id] };
  outfits[active.character] = { ...active };
  return { version: 2, active, outfits, looks: [], favorites: [] };
}

export function parseWardrobeDocument(value: unknown): WardrobeDocument {
  if (!record(value) || field(value, 'version') !== 2) {
    return createWardrobeDocument(parseCharacterStyle(value));
  }
  const active = parseCharacterStyle(field(value, 'active'));
  const savedOutfits = field(value, 'outfits');
  const outfit = (character: CharacterId): CharacterStyle => {
    const saved = record(savedOutfits) ? field(savedOutfits, character) : undefined;
    return parseCharacterStyle({ ...(record(saved) ? saved : {}), character });
  };
  const looks: SavedLook[] = [];
  const ids = new Set<string>();
  const savedLooks = field(value, 'looks');
  if (Array.isArray(savedLooks)) {
    for (const entry of savedLooks) {
      if (looks.length === MAX_SAVED_LOOKS) break;
      if (!record(entry)) continue;
      const id = field(entry, 'id');
      const name = field(entry, 'name');
      const style = field(entry, 'style');
      if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id) || ids.has(id) ||
        typeof name !== 'string' || name.trim().length === 0 || !record(style)) continue;
      ids.add(id);
      looks.push({ id, name: name.trim().slice(0, MAX_LOOK_NAME_LENGTH),
        style: parseCharacterStyle(style) });
    }
  }
  const outfits = { ...CHARACTER_DEFAULTS };
  for (const item of CHARACTERS) outfits[item.id] = outfit(item.id);
  outfits[active.character] = { ...active };
  const favorites: CharacterId[] = [];
  const savedFavorites = field(value, 'favorites');
  if (Array.isArray(savedFavorites)) {
    for (const saved of savedFavorites) {
      const id = CHARACTERS.find(item => item.id === saved)?.id;
      if (id && !favorites.includes(id)) favorites.push(id);
      if (favorites.length === CHARACTERS.length) break;
    }
  }
  return { version: 2, active, outfits, looks, favorites };
}
