# Design and handoff

## Ownership

- state/character-catalog.ts: identity and slot types, compatible items and material skins.
- state/character-style.ts: pure cosmetic contract, defaults, saved looks, parser and migration.
- game/character-storage.ts: browser storage adapter, v2 key with v1 read fallback.
- game/character-wardrobe.tsx + css: draft editing and saved looks, accessible UI.
- game/character-costume.ts + plague-doctor-costume.ts: original geometry and fitting.
- game/manor-play.tsx: applied document and temporary preview integration.
- game/manor-world.ts: camera preview area and controls; no execution state changes.
- scripts/verify-manor-customization.mjs: real browser behavioral checks and motion evidence.

## First-delivery contract

Extend CharacterStyle with required fields:
character: 'lantern-keeper' | 'plague-doctor';
skin: 'warm' | 'umber' | 'porcelain';
coat: 'keeper' | 'physician';
mask: 'none' | 'ivory-beak' | 'obsidian-beak';
palette: existing plum/moss/ember plus ink/ivory/wine;
hat: existing witch/hood/none plus wide-brim/top-hat;
scarf, satchel, lantern remain booleans.

Character choice supplies a default outfit, not a permanently fused mask/coat. Body skin and
clothing remain independent. The first two characters share the existing humanoid skeleton.
Future broad/doll rigs need real fitted models, not scaled human clothes or placeholder IDs.

Export CharacterId, CharacterStyle, CharacterPreview, CHARACTER_PALETTES,
DEFAULT_CHARACTER_STYLE (existing keeper), PLAGUE_DOCTOR_STYLE, CHARACTER_DEFAULTS,
parseCharacterStyle(unknown), sameCharacterStyle(a,b).

WardrobeDocument: { version: 2, active: CharacterStyle,
  outfits: Record<CharacterId, CharacterStyle>, looks: readonly SavedLook[] }.
SavedLook: { id: string, name: string, style: CharacterStyle }.
Export parseWardrobeDocument(unknown), createWardrobeDocument(style), MAX_SAVED_LOOKS (12).
Parsing validates unknown fields, bounded look names/ids and malformed saves. Missing v2
fields migrate v1 choices into keeper defaults. Never modify parsed input or defaults.

Storage exports readWardrobeDocument(): WardrobeDocument and
saveWardrobeDocument(document): boolean. Key boobug.character-style.v2, fallback v1.
No browser APIs in state. Failed reads fall back safely; failed writes keep the applied
in-memory appearance and clearly state that reload persistence is unavailable.

Wardrobe props:
document: WardrobeDocument; preview: CharacterPreview;
onChange(style: CharacterStyle): void; onPreview(mode: CharacterPreview): void;
onApply(document: WardrobeDocument): boolean; onClose(): void;
onView?(yaw: number, pitch: number): void; onZoom?(delta: number): void.
The component owns its draft, per-character outfits and saved looks. Apply stays open and
updates baseline; Cancel/close/Escape use onClose. Parent restores its applied document.
Preset edits are draft changes too. A successful Apply becomes the next Cancel baseline.

## Rendering and resources

Use existing bones, geometry helpers, mixer and cloth updates. Keep costumes prebuilt and
change visibility/materials; do not rebuild meshes on every selection. Bone-mounted hats and
masks use normalized human coordinates. Long coat panels preserve stride clearance. Keep
spectral guide coloring distinct. Reuse or dispose resources according to existing ownership.
No per-frame allocation. Clothing and skin colors cannot mutate another actor's materials.

## Verification

Pure tests: legacy migration, hostile/malformed saves, independent fields, saved look bounds.
Geometry tests: visible part choices, no accumulation on repeated edits, spectral distinction.
Real browser: doctor and keeper, mask/hat/coat/color/skin, Cancel/Apply/reload, named looks,
keyboard focus, narrow screen, blocked storage, source preservation and trace pause/rewind.
Inspect front/side/back and walk/run video at large preview and actual play scale. Record
remaining roadmap tasks honestly; screenshots alone do not prove animation quality.

## Full roster delivery (authorized 2026-12-01)

All nine remaining characters are now in scope. Keep the completed doctor and keeper.
Each identity has its own silhouette, fitted clothing, material skins and motion accents.
Use the installed CC0 animation skeleton for common continuous travel, with original
bone-mounted creature/mannequin meshes. Do not disguise a human with only a new hat.
Body geometry changes do not alter source, execution state or navigation collision rules.

| Identity | Permanent shape | Clothing | Material skins |
| --- | --- | --- | --- |
| bigfoot | broad shoulders, long arms, large feet, muzzle, fur tufts | field-jacket / patchwork | brown / snow / charcoal fur |
| clockwork-doll | porcelain face, articulated limbs, exposed brass joints, winding key | waistcoat / tailcoat | porcelain / wood / copper |
| pumpkin-scarecrow | carved pumpkin head, twig limbs, straw cuffs | patchwork / apron | harvest / pale / moss pumpkin |
| stitched-doll | cloth head, button eyes, seam and patch shapes | patchwork / waistcoat | linen / indigo / rose cloth |
| skeleton-butler | open ribs, skull, bone limbs, articulated hands | tailcoat / waistcoat | aged / bleached / obsidian bone |
| vampire-librarian | widow's peak, pointed ears, fangs, upright posture | scholar / physician / keeper | human skin choices |
| werewolf-gardener | long muzzle, ears, mane, claws, tail | field-jacket / apron | ash / russet / midnight fur |
| swamp-collector | wide amphibian face, webbed hands, fins, moss growth | apron / field-jacket | moss / teal / ochre scales |
| ghost-keeper | luminous face, tapered floating hem, floating hands | ghost-shroud / scholar | mint / violet / blue spirit |

All body families offer an unclothed base without anatomy detail. Garments use fitted meshes
per body, not a single stretched human mesh. Unsupported face masks/headwear are filtered and
normalized at the save boundary. Current human saves remain valid. Catalog search/favorites,
studio/manor lighting and actual-game-scale preview complete the roster browsing workflow.

## Figure construction contract

`FigureRig` captures the original normalized skeleton transforms before animation. Lazy
creation uses these captured transforms, so selecting a new body midway through a gesture
cannot attach its parts in the wrong pose. `FigureKit` owns mounted meshes and materials.
A figure implements `setVisible(boolean)`, `setStyle(CharacterStyle)` and
`update(time, speed, reduced, acting)`. Construct once per visited identity, then reuse.
The actor owns shared locomotion/props. Every figure remains in the scene ownership tree for
normal disposal. No per-frame mesh, material, array or vector creation.

`FigureFit.headY` is the face center; optional `hatY` is the hat brim height. They are
different measurements. Reusing the top of the head as its center makes hats float.
Fit garments outside the full body depth, including the animated sleeves and split hem.
The ghost suppresses footstep contacts and dust while preserving normal navigation.

The expanded version 2 document adds optional favorites and fills missing per-character
outfits when reading earlier two-character saves. Each character exposes only compatible
slots. A material skin changes body colors, roughness, metalness and emission independently
of the cloth palette. It does not replace the skeleton or require a texture download.

Preview lighting is restored after each render. Game scale retains the gameplay camera's
pixels per world unit using the zoom captured on opening the wardrobe. Neither setting
changes the applied appearance. The roster runner checks all identities and records both
preview motion and actual keyboard travel in the manor.

Parent owns FigureRig/FigureKit, actor/costume integration, vampire, preview integration and
browser verification. Nature worker owns bigfoot, pumpkin, wolf and swamp figures. Crafted
worker owns clockwork, stitched doll, skeleton and ghost figures. Catalog worker owns pure
style/catalog/parser tests, wardrobe UI and favorites persistence. No overlapping writers.
