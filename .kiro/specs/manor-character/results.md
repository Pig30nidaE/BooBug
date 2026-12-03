# Character results

Verified on 2026-11-30 in the local `feat/manor-coding-loop` working tree.
Base commit: `d0e77e4c3826a4addf74b8c27736e7aa07327505`.
The review stack includes the preceding coding-loop work and subsequent cleanup.

## Appearance and motion

- Original lantern-keeper costume on the existing Quaternius humanoid rig. Hat, hair,
  mantle, scarf, tunic, belt, gloves, boots, notebook satchel and hanging lantern are built
  in code. The explorer is warm; the execution guide uses cool spectral materials.
- Blinking, gaze, turn lean, cloth sway and lantern follow-through complement the rig clips.
  Reduced motion disables decorative movement while retaining essential locomotion.
- Idle, walk and run blend from measured speed with shared stride phase. Collisions stop
  footsteps. Timed actions recover to locomotion; optional clips fade in when loaded.
- Footprints, dust and action glows use fixed pools. Pause freezes guide motion and effects.
  Rewind clears transient presentation. Disposal releases owned geometry and materials.
- Room signs fade when projected over a character. Existing routing, camera controls,
  source editing and execution environments remain connected.

## Wardrobe

The top-right Wardrobe button opens a close view of the actual explorer. Three cloth
palettes, three headwear choices and scarf, satchel and lantern toggles are available.
Rest, Walk, Run, Reach, Cast and React preview the real actor in place.

The panel pauses trace playback and manual movement, restores the camera on close and
returns keyboard focus. Playback resumes only through Play trace. Cosmetic choices persist
in browser storage. When storage is blocked, the current session still accepts changes and
shows a notice. Clothing changes leave source files and execution history untouched.

## Verification

| Check | Result |
| --- | --- |
| TypeScript, `tsc --noEmit` | Passed |
| Node test suite, concurrency 1 | 252 passed, 0 failed, 0 skipped |
| Vite production build | Passed, 135 modules |
| Existing coding-loop browser script | Passed |
| Character preview and actual keyboard movement | Passed |
| 600px viewport and reduced motion | Passed |
| Escape focus, persistence and blocked storage | Passed |
| Trace pause, close and rewind | Passed |
| Git whitespace check | Passed |

The additional tests cover motion transitions, bounded effects, style validation and the
actual GLB costume/rig. The GLB tests omit image decoding but retain skinning and animation.
The existing browser flow also checks native Clang/LLDB editing, code/object shared drafts,
invalid drafts, manual takeover, memory display and asset failure recovery.

Browser verification found a Floor plan button overlap after adding Wardrobe. Wardrobe now
has a separate top-right button, and the existing browser script passed afterward. The new
script also waits for the scheduled focus return before asserting Escape behavior. The
selected preview button keeps its light background despite shared manor button styles.

Reproduce with the installed Playwright package path in `BOOBUG_PLAYWRIGHT`:

```sh
./node_modules/.bin/tsc --noEmit
node --test --test-concurrency=1 'src/**/*.test.ts' 'server/**/*.test.ts'
./node_modules/.bin/vite build --configLoader runner
./node_modules/.bin/vite --host 127.0.0.1 --port 5191 --strictPort --configLoader runner
BOOBUG_PLAYWRIGHT=/absolute/path/to/playwright/index.mjs node scripts/verify-manor-character.mjs
BOOBUG_PLAYWRIGHT=/absolute/path/to/playwright/index.mjs node scripts/verify-manor-coding-loop.mjs
```

The Vite command occupies its terminal; run browser checks in another terminal.
The character script supports `--checks-only` for narrow-screen and state-preservation checks.

## Visual evidence

![Verified wardrobe](preview.png)

Set `BOOBUG_OUTPUT_DIR` to a writable directory. Evidence is written into its
`manor-character/` subdirectory; `KIROCREW_SCRATCH` remains a supported fallback.

- `before.png`: the preceding character in the real app.
- `wardrobe.png`: completed costume and wardrobe preview.
- `uncovered.png`: alternate palette and uncovered hair.
- `narrow-reduced.png`: 600px layout with reduced motion.
- `play.png`: character in the manor after manual movement.
- `lantern-keeper.mp4`: 10.44-second, 1280x800, muted H.264 recording of the actual app.

The video shows outfit and motion preview followed by real keyboard walking and running.
The preview deliberately holds the actor root in place; gameplay movement changes its world
position. Source preservation and position changes are asserted by the browser script.
The original video includes the character working changes, not the base commit alone. It uses the real app
and its sample C source without mocked character frames or fixture playback. Decoded frames
from the final MP4 were inspected at preview and gameplay moments.

## Sources and limits

- [Three.js AnimationAction](https://threejs.org/docs/pages/AnimationAction.html) and
  [skinning blend example](https://threejs.org/examples/webgl_animation_skinning_blending.html)
  informed weight, phase and crossfade handling.
- [Quaternius animation library](https://quaternius.com/packs/universalanimationlibrary.html)
  and [base characters](https://quaternius.com/packs/universalbasecharacters.html) are the
  existing compatible CC0 sources. Only the 11 installed clips are used, not an entire pack.
- [Luigi's Mansion 3](https://www.nintendo.com/au/games/nintendo-switch/luigis-mansion-3/)
  informed the idea of readable tools and gestures. The lantern-keeper costume is original.

No new library, paid asset or external service was added. The underlying humanoid mesh and
rig remain the existing assets. Cloth and lantern motion are procedural; there is no full
cloth simulation or terrain foot IK. No frame-rate benchmark or human playtest was run.
The build still warns about existing bundles above 500kB. Scratch evidence is session-owned
and temporary. The checked screenshot above, source and scripts remain in the repository.
