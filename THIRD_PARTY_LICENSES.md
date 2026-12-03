# Third-party asset licenses

The 3D manor uses the free editions listed below. CC0 1.0 allows commercial
use, modification and redistribution of originals and derivatives without
required attribution. Original ZIP license files are kept byte-for-byte.
[CC0 1.0 legal code](https://creativecommons.org/publicdomain/zero/1.0/legalcode)

| Asset | Creator | Version | Source | License in the ZIP |
| --- | --- | --- | --- | --- |
| Universal Animation Library | Quaternius | 3.0 Standard | [itch.io](https://quaternius.itch.io/universal-animation-library) | [CC0 1.0](public/assets/manor-3d/licenses/ual1.txt) |
| Universal Animation Library 2 | Quaternius | 2.2 Standard | [itch.io](https://quaternius.itch.io/universal-animation-library-2) | [CC0 1.0](public/assets/manor-3d/licenses/ual2.txt) |
| Universal Base Characters | Quaternius | Standard, August 2025 release | [itch.io](https://quaternius.itch.io/universal-base-characters) | [CC0 1.0](public/assets/manor-3d/licenses/character.txt) |
| KayKit Dungeon Pack | Kay Lousberg | 1.1 Free | [itch.io](https://kaylousberg.itch.io/kaykit-dungeon-pack) | [CC0 1.0](public/assets/manor-3d/licenses/dungeon.txt) |
| KayKit Halloween Bits | Kay Lousberg | 1.0 Free | [itch.io](https://kaylousberg.itch.io/halloween-bits) | [CC0 1.0](public/assets/manor-3d/licenses/halloween.txt) |
| Graveyard Kit | Kenney | 5.0 | [Kenney](https://kenney.nl/assets/graveyard-kit), [creator upload](https://opengameart.org/content/graveyard-kit) | [CC0 1.0](public/assets/manor-3d/licenses/kenney.txt) |

Kay Lousberg asks people to avoid selling unchanged copies or claiming
authorship. BooBug preserves the original credits. EmaceArt's Haunted Grounds
is a paid listing with conflicting license information and is excluded.
[Haunted Grounds listing](https://emaceart.itch.io/freenecropoly)

## Files used by the app

- **Universal Animation Library.** The Unreal/Godot Standard no-root-motion
  GLB supplies a 65-joint rig and idle, walk, jog and interact clips.
  The execution resident also uses spell cast, spell exit, table pickup
  and chest-hit clips for local changes, memory and runtime faults.
- **Universal Animation Library 2.** The compatible Standard GLB supplies
  the lantern idle, carry walk and rail call clips, plus chest open, knockback,
  overhand throw, yes, no and folded-arms idle for opening value chests,
  runtime faults, freed blocks, branch results and breakpoint stops.
- **Universal Base Characters.** The Superhero Female FullBody Godot/UE glTF
  supplies the player mesh, 65-joint rig, and hair, eye and suit textures.
  Its scene file names the eye normal map differently from the shipped PNG.
  The importer uses the shipped name and limits large textures to 768 px.
- **KayKit.** Both archives ship glTF, FBX and OBJ. BooBug uses selected glTF
  meshes with their PNG atlases. Dungeon supplies walls, floors, the doorframe,
  furnishings, candles and stairs. Halloween supplies arches, pumpkins, trees,
  fences, a shrine and a coffin. The exploration update adds Dungeon's
  decorated tile, torch, chest and broken shield, and Halloween's crypt,
  yellow jack-o'-lantern, candle plaque, bench, standing lantern and orange pine.
- **Kenney.** The archive ships GLB, FBX and OBJ. BooBug uses GLB grave markers,
  grave plots, lanterns, iron railings and a ghost. The GLB texture URI is
  embedded alongside the mesh for local loading.
- **Three.js 0.187.0.** MIT. The built website includes the [original
  license](public/licenses/three.txt). See the [upstream notice](https://github.com/mrdoob/three.js/blob/r187/LICENSE).

## Rebuild the selection

The wardrobe's plague-doctor costume, eight creature/mannequin bodies, vampire details,
fitted garments and catalog portraits are original BooBug geometry and SVG code.
They reuse the installed Quaternius skeleton and animation clips credited above.
No additional downloaded model, image-generation service or paid asset is required.
Authored sources are `src/game/{character-garments,nature-figures,crafted-figures,
crafted-shapes,vampire-costume,plague-doctor-costume,character-wardrobe}.ts{,x}`.

Save the six upstream ZIPs as `ual1.zip`, `ual2.zip`, `character.zip`,
`dungeon.zip`, `halloween.zip` and `kenney.zip` in a local directory. From
the repository root, run `python3 scripts/prepare-manor-assets.py <directory>`.
The script uses FFmpeg for character texture sizing and prints the ZIP hashes.
The app ships only selected models and clips.
Pass pack names after the directory to regenerate only those packs.

| ZIP | SHA-256 |
| --- | --- |
| ual1 | `cc73fc4e495b82958207316596317a3f40b9fa38065bde1027937452da537724` |
| ual2 | `4008ea208a604773a2b2177d965f0f5d3195498b5bf838c3f5785d68e95f2a68` |
| character | `fdbf1804c90dfc1ea03e992bff7da2dfd1a79318e13270a660180f9308455f40` |
| dungeon | `6acb859d1aefae074f937d1e6f13656a7312b2bdb6d9f1232ebdade8d93d6a1c` |
| halloween | `a55598dab64af822c5819aa71b326fcba7448e52a6c2bcc13667168b69be1aa4` |
| kenney | `1a93613f2e5675f3310acf49ec9ef13ae7adeb756ac3b205bfb6cc9311a81062` |

The 2026-11-30 `ual2` rebuild used a local ZIP made from the unpacked upstream folder without its FBX, Blender and PNG files (SHA-256 `a621290e695d2d22384aa33911d04a465cf2d26c9b942c7027e822318fe9847c`). Its `License.txt` is byte-identical to the shipped `licenses/ual2.txt`.
