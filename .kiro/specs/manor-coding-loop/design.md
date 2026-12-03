# Design

Workspace source is the common draft. Structured controls propose exact source changes; CodeMirror remains the full editing route. The last accepted session remains the displayed execution until an explicit apply. A preview is a source diff, not a predicted runtime result.

The state layer owns source identity, revisions, edit targets and apply validation. Game and editor communicate through state contracts, never importing each other. Example edits reuse the existing user-copy path. Native requests carry the source/project version and request identity so late results cannot replace newer work.

The first workbench exposes verified declaration, comparison and malloc literals. Complex expressions and ambiguous source stay available through direct code editing. Source cancellation and execution rewind remain separate operations.

Room targets keep slots by frame and value path. Arrays use cells, pointers use known links, allocations use storage, freed blocks use empty bases, and leaks use ghosts. Unknown or partial observations retain explicit labels.

Presentation speed scales trace travel and phases, not manual camera control. Manual takeover retains the viewed location and pauses autoplay. A compact action strip and one contextual workbench leave the target visible.

Existing licensed assets remain authoritative. Required models load before interaction; optional decorations load later with procedural fallback and cancellation-safe disposal. No new paid tools or dependencies.

Verification uses readable-flow.c and native readable-memory.c, real browser interactions, snapshot equivalence, source conflict tests, failed optional downloads, keyboard and 600/900/1440px layouts. Save bounded screenshots and motion evidence under session scratch. Human comprehension is a separate unperformed check.
