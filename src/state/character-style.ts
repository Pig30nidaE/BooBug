export interface CharacterStyle {
  readonly palette: 'plum' | 'moss' | 'ember';
  readonly hat: 'witch' | 'hood' | 'none';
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
};

export const DEFAULT_CHARACTER_STYLE: CharacterStyle = Object.freeze({
  palette: 'plum',
  hat: 'witch',
  scarf: true,
  satchel: true,
  lantern: true,
});

// Browser persistence crosses into the shared model only through validated cosmetic fields.
export function parseCharacterStyle(value: unknown): CharacterStyle {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { ...DEFAULT_CHARACTER_STYLE };
  }
  return {
    palette: 'palette' in value &&
      (value.palette === 'plum' || value.palette === 'moss' || value.palette === 'ember')
      ? value.palette : DEFAULT_CHARACTER_STYLE.palette,
    hat: 'hat' in value &&
      (value.hat === 'witch' || value.hat === 'hood' || value.hat === 'none')
      ? value.hat : DEFAULT_CHARACTER_STYLE.hat,
    scarf: 'scarf' in value && typeof value.scarf === 'boolean'
      ? value.scarf : DEFAULT_CHARACTER_STYLE.scarf,
    satchel: 'satchel' in value && typeof value.satchel === 'boolean'
      ? value.satchel : DEFAULT_CHARACTER_STYLE.satchel,
    lantern: 'lantern' in value && typeof value.lantern === 'boolean'
      ? value.lantern : DEFAULT_CHARACTER_STYLE.lantern,
  };
}
