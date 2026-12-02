# Verification — 2026-11-30

The review stack ends at `feat/manor-coding-loop` and includes subsequent character work.

## Delivered

1. Object controls and CodeMirror edit one workspace draft. Preview, Apply and Discard share the accepted source baseline, including toolbar apply and reopening the workbench.
2. Verified non-negative integer literals support declarations, simple comparisons and literal malloc sizes. Unsupported C remains available through CodeMirror.
3. Stable value slots, observed aggregate cells, pointer links and distinct live/freed/leaked memory props use existing licensed assets. Room work areas have purpose labels.
4. Playback supports 0.5/1/2/4 times speed and Next change. All intermediate records remain available; breakpoints, output and faults remain stops.
5. Manual takeover begins at the viewed position and pauses playback. Editor focus clears movement. HUD values follow the applied scene snapshot rather than the pending destination.
6. The contextual workbench and smaller action card support 600px, 900px and wide views. Floor-plan controls remain above playback controls.
7. Native recordings preserve accepted source per file and reject obsolete responses. Helper edits keep the entry-owned trace. Room editing resolves the displayed project's file, even with an unrelated tab open.
8. Essential models load first; optional decorations and extra motions load afterwards. Optional failures preserve coding, essential failure exposes retry, and disposal releases late arrivals.

## Checks

- Final review after character integration: 252 tests passed, typecheck and build passed;
  both browser scripts passed. See `review.md` for cleanup and regression fixes.
- `node --test --test-concurrency=1 'src/**/*.test.ts' 'server/**/*.test.ts'`: 213 passed, zero failed.
- `./node_modules/.bin/tsc --noEmit`: passed.
- `./node_modules/.bin/vite build --configLoader runner`: passed; existing large-chunk warning remains (main and call-map bundles approximately 1.38 MB each before gzip).
- `git diff --check`: passed.
- S10: new/changed TypeScript lines are within 100 characters. Final wrapping preserved the non-whitespace content of 24 files; the rebuilt bundle hashes are unchanged.
- `scripts/verify-manor-coding-loop.mjs`: real Chrome, real interpreter and clang/LLDB. Shared draft, cancel, invalid-source preservation, rewind, narrow layout, native apply, manual takeover, incomplete drafts, typed native observations, helper apply, toolbar apply and cross-project room selection checked. Optional model/motion failures and essential retry checked through intercepted requests.
- An initial suite run overlapped browser/native execution and hit an LLDB initialization timeout. The complete final suite passed after separating native runs.

## Reproduce

Start Vite bound to `127.0.0.1:5191` with `--configLoader runner`. Set `BOOBUG_PLAYWRIGHT` to an existing Playwright module and `BOOBUG_OUTPUT_DIR` to a writable output directory. `KIROCREW_SCRATCH` is also supported. Run `node scripts/verify-manor-coding-loop.mjs` or `node scripts/record-manor-coding-loop.mjs`.

Recording: `coding-loop.mp4`, 20.56 seconds, in the session's `manor-coding-loop` scratch directory. Actual UI upload of `examples/interp/readable-flow.c`, input 3 → 4, Apply, 4x playback and return 12. Sound muted. No simulated trace or mocked execution. Decoded MP4 frames were inspected.

Provenance: recorded from base `d0e77e4c3826a4addf74b8c27736e7aa07327505` plus uncommitted changes on `feat/manor-coding-loop`, local Vite server, real interpreter. The base SHA alone does not reproduce this working tree. No fresh before-change recording or load-speed benchmark was made.

## Limits

- Human comprehension testing with five participants has not happened (task 9).
- The scene shows at most four variables, two heap blocks and four observed aggregate cells. Omitted counts and partial/unknown labels remain visible; recorded details retain the underlying observations.
- Native observations do not prove initialization. Unknown pointer targets are not invented.
- Native edits rerun from the start; interpreter edits preserve a prefix when possible. Request invalidation ignores late results; it does not claim to terminate a running native process.
- The workbench does not implement arbitrary visual C rewriting, negative literal controls or an AI editing backend.
- The checked workbench screenshot is committed below; videos remain session artifacts.

![Verified coding workbench](workbench.png)

## Integration with main — 2026-12-02

Base: main at 491b853; coding loop and full wardrobe at 81a69bb. The merge kept
flow rooms, statement hotbar and undo/redo, live LLDB and re-entry, native diagnostics,
the coding workbench, accepted sources, change navigation, speed, all eleven characters,
and essential-first loading. C is executed by clang and LLDB only. Interpreter fixtures
remain for pure snapshot and history tests.

Live starts retain the accepted entry and source/header text, reject obsolete results,
and keep the old trace on compile failure. A helper or header tab does not own the run.
The coding workbench applies through the same live start path. The flow map remains based
on the accepted source during a debug draft. Station edits that would target stale lines
are refused until the draft is applied or discarded. Playback uses recorded snapshots
and advances the real debugger at the live tail. The wardrobe and hotbar do not cover
each other's controls.

Verification: TypeScript and Vite production build passed (152 modules; existing
large-chunk warning). The final full Node suite passed (356 tests, no failures or skips), including
the new entry-ownership regression. Real Chrome ran
`scripts/verify-manor-integration.mjs`: wardrobe apply, live start and step, draft
discard, native apply, Next change, and program exit value 7, with no page errors.

Use the same method as above with Vite on 127.0.0.1:5193 and run
`node scripts/verify-manor-integration.mjs`. The earlier interpreter-specific
coding-loop browser checks describe the historical pre-main implementation.

![Integrated wardrobe](integration-wardrobe.png)

![Integrated coding workbench](integration-workbench.png)
