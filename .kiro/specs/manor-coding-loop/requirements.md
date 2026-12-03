# Manor coding loop

- R1: Keep the current interpreter, native bridge, CodeMirror, Three.js and Phaser.
- R2: Object controls and direct code input edit one workspace draft; execution changes only on apply.
- R3: Start with verified integer literals in declarations, conditions and allocation sizes. Unsupported source opens in the editor.
- R4: Bind edits to a source revision and exact range; reject stale proposals and stale native results.
- R5: Show source changes before apply; preserve drafts and the previous trace on invalid source.
- R6: Distinguish source undo from trace rewind, and interpreter resume from native re-recording.
- R7: Keep value slots stable; distinguish arrays, pointers, live/freed/leaked and unknown/partial observations.
- R8: Support playback rates and meaningful-change stepping without losing breakpoints or faults.
- R9: Hand off observation to manual movement in the same room; keep editing keyboard input isolated.
- R10: Provide a compact contextual workbench, keyboard access, click alternatives and narrow layouts.
- R11: Give entry, memory and control rooms recognizable work areas using existing CC0 assets.
- R12: Load essential assets first; decorative failures must not prevent coding. Show progress and retry.
- R13: Verify real browser editing, apply/cancel, rewind, native recording, asset failure and narrow layout.
- R14: Human trial: propose five participants, four completing the edit loop unaided; never claim without people.
