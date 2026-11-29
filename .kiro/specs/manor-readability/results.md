# Verification and file cleanup

Checked on 2026-11-29 in `feat/manor-playability`.
Application source: commit `c2b5f88`, followed by documentation and unused-file cleanup.

## File audit

- Followed imports from the app, asset gallery, bridge, tests and scripts: all 115 modules are reachable; no missing local imports.
- Matched all 39 prop model keys to callers. All 42 GLB files have valid headers and embedded image references.
- Checked the dynamic audio manifest: all 34 files are used by the gallery.
- Checked 80 local HTTP resources: all returned 200.
- Removed 18 tracked files: 15 superseded desktop spec documents, their disabled steering file, and the unused two-file lantern atlas.
- Removed 27 ignored local artifacts: old patches, screenshots and reports. Total removed size: 16,447,056 bytes.
- Preserved C examples, active source, art generators, asset manifests, licenses and active specs.
- Preserved only `release/manor-execution/c-feature-tour.mp4` as the project video. The ignored video is local, not uploaded to Git.
- Moved the current allocation screenshot into this spec for PR review. Old desktop history is recoverable through Git.

## Checks after cleanup

- `node --test --test-concurrency=1 'src/**/*.test.ts' 'server/**/*.test.ts'`: 178 passed; zero failures or skips.
- `./node_modules/.bin/tsc --noEmit`: passed.
- `./node_modules/.bin/vite build`: passed. Existing chunks above 500 kB remain.
- `git diff --check`: passed.
- Scripted Playwright with real Chrome and `http://127.0.0.1:5191/`: compound value changes, pause during travel, camera while paused, 1024px layout, return value 10, released heap, rewind, 100-room search, route cancellation and large-to-small map replacement passed.
- Call map and gallery opened; the 34-sound catalog loaded without HTTP or page errors.

Run the browser check with an existing Playwright installation:

```sh
BOOBUG_PLAYWRIGHT=/absolute/path/to/playwright/index.mjs KIROCREW_SCRATCH=/session/output node scripts/verify-manor-readability.mjs
```

Start the local Vite server on 127.0.0.1:5191 first. The check uses real sources; no execution events are fabricated.

![Allocation after cleanup](readability.png)

## Review limits

- Human comprehension trial remains unperformed. No 80% comprehension claim is made.
- Native execution is recorded first; replay pause does not pause a live C process. Typed values and memory bytes are bounded observations, not full memory instrumentation.
- G4: the accumulated manor implementation and retired documents exceed the 400-line guidance. Feature work and cleanup are separate commits for review.
- S10: existing and accumulated long source lines remain. Biome is not installed/configured; no formatting-pass claim is made.
- A separate live-LLDB branch also changes shared manor files; integration with that branch is not part of these checks.
