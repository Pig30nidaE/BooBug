# Review and cleanup

Reviewed the complete coding-loop and character changes against base
`d0e77e4c3826a4addf74b8c27736e7aa07327505` on 2026-11-30.
The review stack ends at `feat/manor-coding-loop`. Each preceding branch is its next
branch's PR base. Review and merge in order; do not merge a later branch directly to main.
The stack keeps individual changes near the repository's 400-line review guideline.

## Fixed during review

- Applying or resetting a native run from a header tab now selects the project's C entry.
  Replacing an in-flight recording cannot leave the workspace stuck in `running`.
- Next change stops when a recorded value disappears. Absence is reported as
  `No longer observed`, never guessed as zero or released storage.
- Object-input warnings belong to their source revision. Editing code or discarding a
  draft no longer leaves a stale warning over a newer compile error.
- Verification scripts close Chrome even if setup or the first flow fails. Conflicting
  character-script options fail before Chrome starts. `BOOBUG_OUTPUT_DIR` works outside
  Kiro Crew; no new dependency is installed by the scripts.

## Refactoring and deletion

- `manor-actor.ts` owns character composition; `manor-models.ts` owns loading.
- `character-geometry.ts` owns cloth and hat geometry. `character-costume.ts` owns the
  enhanced outfit and secondary movement. Deleted the superseded `manor-costume.ts`.
- `manor-resources.ts` deduplicates geometry, material, texture and skeleton disposal.
  Live room rebuilds keep shared asset resources intact.
- Removed the obsolete `crossedContact` helper and its test. Actual contact and loop
  behavior is covered by the new CharacterMotion mixer tests.
- Removed unreachable execution-details JSX and its redundant conditional wrapper.
- Removed the unused animation-library rig from the final asset API. Its mesh resources
  are released after the animation clips have been read.
- Kept asset generation sources, license files and all three new browser scripts.
  They are referenced and have separate verification/recording roles. The earlier
  readability script still covers 100-room layouts and is also retained.

## Evidence

- Complete sequential Node suite: 252 passed, zero failed, skipped or cancelled.
- TypeScript strict check and whitespace check passed.
- Vite production build passed with 135 modules.
- Real Chrome coding loop: direct/object shared edits, warning reset, invalid-source
  preservation, rewind, native apply, helper files, cross-project selection, manual
  takeover, 600/900px layout and asset failure/retry passed.
- Real Chrome character flow: preview, actual walking/running, unchanged source,
  600px/reduced motion, Escape focus, persistence, blocked storage and rewind passed.
- Dedicated resource tests use actual Three meshes, textures and skeletons.
- Captures are committed with the spec results. Scripts reproduce further evidence.

The existing pnpm/corepack shim points to a missing cached `pnpm.cjs`, so validation used
the installed local binaries and the equivalent Node test command. No package or lockfile
was changed. The existing Vite warning for chunks above 500kB remains. Human comprehension
testing and a frame-rate benchmark have not been performed. No merge or deployment is part
of this review.
