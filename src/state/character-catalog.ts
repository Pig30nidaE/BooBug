export type CharacterId = 'lantern-keeper' | 'plague-doctor' | 'bigfoot' | 'clockwork-doll' |
  'pumpkin-scarecrow' | 'stitched-doll' | 'skeleton-butler' | 'vampire-librarian' |
  'werewolf-gardener' | 'swamp-collector' | 'ghost-keeper';
export type CoatId = 'keeper' | 'physician' | 'none' | 'field-jacket' | 'patchwork' |
  'waistcoat' | 'tailcoat' | 'apron' | 'scholar' | 'ghost-shroud';
export type HatId = 'witch' | 'hood' | 'none' | 'wide-brim' | 'top-hat';
export type MaskId = 'none' | 'ivory-beak' | 'obsidian-beak';

export interface CharacterSkin {
  readonly label: string;
  readonly color: number;
  readonly secondary: number;
  readonly roughness: number;
  readonly metalness: number;
  readonly emissive: number;
}

export const CHARACTER_SKINS = {
  warm: { label: 'Warm', color: 0xc9997e, secondary: 0x80513f,
    roughness: 0.88, metalness: 0, emissive: 0 },
  umber: { label: 'Umber', color: 0x81533e, secondary: 0x4a3027,
    roughness: 0.88, metalness: 0, emissive: 0 },
  porcelain: { label: 'Porcelain', color: 0xdbcbbd, secondary: 0x9a7e76,
    roughness: 0.88, metalness: 0, emissive: 0 },
  'brown-fur': { label: 'Chestnut fur', color: 0x76513a, secondary: 0x352c28,
    roughness: 1, metalness: 0, emissive: 0 },
  'snow-fur': { label: 'Snow fur', color: 0xc6c7bd, secondary: 0x6d7a7b,
    roughness: 0.95, metalness: 0, emissive: 0 },
  'charcoal-fur': { label: 'Charcoal fur', color: 0x42434a, secondary: 0x22252c,
    roughness: 1, metalness: 0, emissive: 0 },
  'glazed-porcelain': { label: 'Glazed porcelain', color: 0xddd2bd, secondary: 0xa3816a,
    roughness: 0.24, metalness: 0.05, emissive: 0 },
  'carved-wood': { label: 'Carved wood', color: 0x956746, secondary: 0x4c3027,
    roughness: 0.78, metalness: 0, emissive: 0 },
  'burnished-copper': { label: 'Burnished copper', color: 0xae6c4d, secondary: 0x476d61,
    roughness: 0.36, metalness: 0.8, emissive: 0 },
  'harvest-pumpkin': { label: 'Harvest pumpkin', color: 0xc47b36, secondary: 0x674b2c,
    roughness: 0.76, metalness: 0, emissive: 0 },
  'pale-pumpkin': { label: 'Pale pumpkin', color: 0xd2c9a5, secondary: 0x757149,
    roughness: 0.83, metalness: 0, emissive: 0 },
  'moss-pumpkin': { label: 'Moss pumpkin', color: 0x778253, secondary: 0x3b5037,
    roughness: 0.93, metalness: 0, emissive: 0 },
  'linen-cloth': { label: 'Linen cloth', color: 0xb7a583, secondary: 0x66564a,
    roughness: 1, metalness: 0, emissive: 0 },
  'indigo-cloth': { label: 'Indigo cloth', color: 0x59657c, secondary: 0x2d374f,
    roughness: 1, metalness: 0, emissive: 0 },
  'rose-cloth': { label: 'Rose cloth', color: 0xa3737b, secondary: 0x64404e,
    roughness: 1, metalness: 0, emissive: 0 },
  'aged-bone': { label: 'Aged bone', color: 0xc4b78d, secondary: 0x6f6246,
    roughness: 0.82, metalness: 0, emissive: 0 },
  'bleached-bone': { label: 'Bleached bone', color: 0xe0ded0, secondary: 0x9d9a87,
    roughness: 0.6, metalness: 0, emissive: 0 },
  'obsidian-bone': { label: 'Obsidian bone', color: 0x41414c, secondary: 0x9394a0,
    roughness: 0.26, metalness: 0.16, emissive: 0 },
  'ash-fur': { label: 'Ash fur', color: 0x818181, secondary: 0x41414a,
    roughness: 1, metalness: 0, emissive: 0 },
  'russet-fur': { label: 'Russet fur', color: 0x995d41, secondary: 0x513a31,
    roughness: 0.98, metalness: 0, emissive: 0 },
  'midnight-fur': { label: 'Midnight fur', color: 0x343d52, secondary: 0x717783,
    roughness: 0.95, metalness: 0, emissive: 0 },
  'moss-scale': { label: 'Moss scales', color: 0x718251, secondary: 0xb2ae7d,
    roughness: 0.72, metalness: 0, emissive: 0 },
  'teal-scale': { label: 'Teal scales', color: 0x427d77, secondary: 0x8bb8a6,
    roughness: 0.4, metalness: 0.04, emissive: 0 },
  'ochre-scale': { label: 'Ochre scales', color: 0xa48b49, secondary: 0xd0bd7c,
    roughness: 0.64, metalness: 0, emissive: 0 },
  'mint-spirit': { label: 'Mint spirit', color: 0xb0d8c9, secondary: 0x5b9e99,
    roughness: 0.64, metalness: 0, emissive: 0x274d44 },
  'violet-spirit': { label: 'Violet spirit', color: 0xb9acd5, secondary: 0x7d6ca8,
    roughness: 0.64, metalness: 0, emissive: 0x413351 },
  'blue-spirit': { label: 'Blue spirit', color: 0xa7c8df, secondary: 0x587dba,
    roughness: 0.64, metalness: 0, emissive: 0x28475c },
} satisfies Readonly<Record<string, CharacterSkin>>;
export type SkinId = keyof typeof CHARACTER_SKINS;

export interface CharacterDefinition {
  readonly id: CharacterId;
  readonly name: string;
  readonly description: string;
  readonly skins: readonly SkinId[];
  readonly coats: readonly CoatId[];
  readonly hats: readonly HatId[];
  readonly masks: readonly MaskId[];
}

const HUMAN_SKINS: readonly SkinId[] = ['warm', 'umber', 'porcelain'];
const HUMAN_HATS: readonly HatId[] = ['wide-brim', 'top-hat', 'witch', 'hood', 'none'];
const HUMAN_MASKS: readonly MaskId[] = ['ivory-beak', 'obsidian-beak', 'none'];

export const CHARACTER_CATALOG: Readonly<Record<CharacterId, CharacterDefinition>> = {
  'lantern-keeper': {
    id: 'lantern-keeper', name: 'Lantern keeper', description: 'A light through the manor',
    skins: HUMAN_SKINS, coats: ['keeper', 'physician', 'none'],
    hats: HUMAN_HATS, masks: HUMAN_MASKS,
  },
  'plague-doctor': {
    id: 'plague-doctor', name: 'Plague doctor', description: 'The midnight physician',
    skins: HUMAN_SKINS, coats: ['physician', 'keeper', 'none'],
    hats: HUMAN_HATS, masks: HUMAN_MASKS,
  },
  bigfoot: {
    id: 'bigfoot', name: 'Bigfoot', description: 'Quiet steps beneath the pines',
    skins: ['brown-fur', 'snow-fur', 'charcoal-fur'], coats: ['field-jacket', 'patchwork', 'none'],
    hats: ['wide-brim', 'none'], masks: ['none'],
  },
  'clockwork-doll': {
    id: 'clockwork-doll', name: 'Clockwork doll', description: 'A heart wound by hand',
    skins: ['glazed-porcelain', 'carved-wood', 'burnished-copper'],
    coats: ['waistcoat', 'tailcoat', 'none'],
    hats: ['top-hat', 'wide-brim', 'none'], masks: ['none'],
  },
  'pumpkin-scarecrow': {
    id: 'pumpkin-scarecrow', name: 'Pumpkin scarecrow', description: 'The last harvest watch',
    skins: ['harvest-pumpkin', 'pale-pumpkin', 'moss-pumpkin'],
    coats: ['patchwork', 'apron', 'none'], hats: ['witch', 'wide-brim', 'none'], masks: ['none'],
  },
  'stitched-doll': {
    id: 'stitched-doll', name: 'Stitched doll', description: 'Small seams, long stories',
    skins: ['linen-cloth', 'indigo-cloth', 'rose-cloth'],
    coats: ['patchwork', 'waistcoat', 'none'], hats: ['hood', 'witch', 'none'], masks: ['none'],
  },
  'skeleton-butler': {
    id: 'skeleton-butler', name: 'Skeleton butler', description: 'Service beyond midnight',
    skins: ['aged-bone', 'bleached-bone', 'obsidian-bone'],
    coats: ['tailcoat', 'waistcoat', 'none'], hats: ['top-hat', 'none'], masks: ['none'],
  },
  'vampire-librarian': {
    id: 'vampire-librarian', name: 'Vampire librarian', description: 'Keeper of unread chapters',
    skins: HUMAN_SKINS, coats: ['scholar', 'physician', 'keeper', 'none'],
    hats: HUMAN_HATS, masks: HUMAN_MASKS,
  },
  'werewolf-gardener': {
    id: 'werewolf-gardener', name: 'Werewolf gardener', description: 'Thorns under a full moon',
    skins: ['ash-fur', 'russet-fur', 'midnight-fur'], coats: ['field-jacket', 'apron', 'none'],
    hats: ['wide-brim', 'none'], masks: ['none'],
  },
  'swamp-collector': {
    id: 'swamp-collector', name: 'Swamp collector', description: 'Treasures from the reeds',
    skins: ['moss-scale', 'teal-scale', 'ochre-scale'], coats: ['apron', 'field-jacket', 'none'],
    hats: ['wide-brim', 'none'], masks: ['none'],
  },
  'ghost-keeper': {
    id: 'ghost-keeper', name: 'Ghost keeper', description: 'A familiar face in the mist',
    skins: ['mint-spirit', 'violet-spirit', 'blue-spirit'],
    coats: ['ghost-shroud', 'scholar', 'none'],
    hats: ['hood', 'witch', 'none'], masks: ['none'],
  },
};
export const CHARACTERS: readonly CharacterDefinition[] = Object.values(CHARACTER_CATALOG);
