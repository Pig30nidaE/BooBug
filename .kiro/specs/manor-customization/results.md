# Character customization results

## Full roster delivery — 2026-12-01

All eleven planned characters are implemented: Lantern Keeper, plague doctor, Bigfoot,
clockwork doll, pumpkin scarecrow, stitched doll, skeleton butler, vampire librarian,
werewolf gardener, swamp collector and ghost keeper. The nine additions are playable
identities, not disabled catalog entries. Eight have original nonhuman bodies; the vampire
adds original face details and fitted clothing to the installed humanoid.

Each body has compatible clothing/headwear and three material skin choices. There are
27 distinct skin definitions; the three humanoid identities share three of them. Cloth
colors and carried props remain independent. Search, favorites, studio/manor lighting and
game-scale preview are implemented. Apply, Cancel, named looks and old saves are preserved.
No approved roster item remains deferred.

### Final checks

| Check | Result |
| --- | --- |
| Full Node suite, concurrency 1 | 297 passed, 0 failed, 0 skipped |
| TypeScript | Passed |
| Production build | Passed, 145 modules; existing >500 kB chunk warning remains |
| Real GLB roster, lazy bind pose, attachments and resource reuse | Passed |
| Ghost footstep suppression and return to grounded movement | Passed |
| Chrome all 11 bodies, skins, coats, hats and keyboard travel | Passed |
| Search, favorites, reload, lighting, game scale, 600px/reduced motion, focus | Passed |
| Existing draft/cancel/apply, blocked storage/remount, context recovery and rewind | Passed |
| Encoded preview walk/run and actual manor movement | Decoded frames inspected |

Visual review corrected garment depth and sleeves, Bigfoot limb/foot proportions, the
vampire eye line and doll/skeleton/ghost hat heights. Parts follow the installed skeleton
and clips, with body-specific posture, cloth, winding-key and appendage motion. Revisiting
the collection reuses its objects; one actor's style does not recolor another actor.

Browser checks used scripted Playwright with installed headless Chrome against the real
Vite server at `http://127.0.0.1:5192/`, real GLB assets and the uncommitted working tree on
`feat/plague-doctor`, based on `3276d7f48a60fa843453b3d143175f27a645f3c4`.
No fixture application, mocked model, commit, push or pull request was used.

Use the shared test/typecheck/build/server commands below. Set `BOOBUG_PLAYWRIGHT` to an
installed Playwright module and `BOOBUG_OUTPUT_DIR` to a writable evidence directory:

```sh
node scripts/verify-manor-roster.mjs
node scripts/verify-manor-customization.mjs --checks-only
node scripts/verify-manor-roster.mjs --record
node scripts/verify-manor-roster.mjs --play
```

The default roster run checks the collection; the customization runner retains failure
recovery and execution regressions. `--record` captures preview walk/run. `--play` captures
applied characters moving with keyboard input in the manor. Recordings supplement the
assertions in the default run.

The roster runner writes this evidence to `BOOBUG_OUTPUT_DIR`:

- Eleven character PNGs, two hat views, `narrow.png`, `game-scale.png` and `checks.json`.
- `roster-preview.mp4`: H.264, 1280x800, 23.48 seconds, muted.
- `roster-play.mp4`: H.264, 1280x800, 19 seconds, muted.
- `preview-motion-sheet.png` and `play-motion-sheet.png`: decoded review frames.

The source, plan and reproducible runners remain in this repository; scratch evidence may
be reclaimed. The doctor screenshots below are historical milestone evidence. No measured
frame-rate benchmark or human playtest was performed. Garment compatibility is per body;
not every garment is offered on every creature.

Reused the installed Quaternius CC0 body, skeleton and clips. New creature geometry,
garment parts, vampire details and catalog portraits are original repository source.
No extra asset download, image generation, paid service, package or lockfile change was
needed. Attribution is in `THIRD_PARTY_LICENSES.md`.

The completed roadmap is in `tasks.md`; contracts are in `design.md`. Runtime memory tools
failed, so these documents and the customization steering file preserve the handoff.

## Earlier plague doctor milestone

Verified 2026-12-01 on local `feat/plague-doctor`, based on `3276d7f`.
No commit, push or pull request was created in this implementation task.

## Delivered
- Plague doctor and Lantern Keeper share the existing CC0 humanoid and actual animation clips.
- Original hooked mask, round lenses, leather straps, two hats and split physician coat.
- Independent mask, headwear, coat, skin color, six cloth palettes and carried props.
- Draft preview, Apply, Cancel/Escape, character-specific outfits and up to 12 named looks.
- Responsive wardrobe, rotation/zoom buttons, motion preview and keyboard focus containment.
- Version 2 browser storage reads version 1 without deleting it. Failed writes keep the
  applied appearance during this visit, including view remounts, and show a warning.
- Context-loss recovery discards unapplied changes. Sources and execution history remain separate.

## Checks
| Check | Result |
| --- | --- |
| Full Node suite, concurrency 1 | 272 passed, 0 failed, 0 skipped |
| TypeScript | Passed |
| Production build | Passed, 138 modules; existing >500 kB chunk warning remains |
| Chrome desktop and 600px reduced-motion layout | Passed |
| Parts, draft/cancel/apply, saved look, reload and source preservation | Passed |
| Focus, blocked storage/remount, context recovery and trace pause/rewind | Passed |
| Real GLB cheeks, attachments, independent materials and repeated part changes | Passed |
| Final encoded walk/run video and front/side screenshots | Inspected |

Browser inspection found cheeks and lenses inside the first mask shell. A fitted lathe shell,
forward lenses and straps corrected it. Four rays against the shipped mesh guard face coverage.
The recovery screen now covers the lost canvas with readable text. Browser checks wait for
scheduled focus restoration after Escape, rather than asserting before the next frame.

## Evidence and reproduction
![Wardrobe](preview.png)
![Compact wardrobe](compact.png)

Run the existing installed binaries from the repository root:

```sh
./node_modules/.bin/tsc --noEmit
node --test --test-concurrency=1 'src/**/*.test.ts' 'server/**/*.test.ts'
./node_modules/.bin/vite build --configLoader runner
./node_modules/.bin/vite --host 127.0.0.1 --port 5192 --strictPort --configLoader runner
```

In another terminal, set `BOOBUG_PLAYWRIGHT` to an installed Playwright module and
`BOOBUG_OUTPUT_DIR` to a writable evidence directory, then run
`node scripts/verify-manor-customization.mjs`. Chrome must be installed.
`--checks-only` skips video; `verify-manor-character.mjs` forwards to this maintained runner.
Corepack's configured pnpm executable was missing, so no package installation or lockfile change
was made. The same underlying test, typecheck and build programs were run directly.

The final H.264 recording was 1280x800, muted and 10.64 seconds long.
Run the customization runner without `--checks-only` to capture the same flow as WebM.
Decoded frames were inspected for preview walk/run and actual keyboard movement in the manor.
Scratch video is temporary; the checked screenshots, implementation and runner stay in this repo.

## Assets and remaining plan
The installed licenses in `public/assets/manor-3d/licenses/character.txt` and `ual1.txt`
confirm CC0. No new library, downloaded asset, paid tool or service was required.
The new costume is authored as geometry. It uses the existing procedural cloth movement.
Skin options in this milestone are colors, not new body shapes or material textures.
No frame-rate benchmark or human playtest was performed.

The later roster and wardrobe refinements are now complete; their verification is
recorded at the top of this file.
