# Manor integration design

The workbench keeps ownership of the session. A pure adapter maps a pair of snapshots into one cue for a single step. The workbench hands the chosen snapshot and optional cue to the Phaser view. Timeline selection, reset, and run-to-end supply a snapshot alone. Patch feedback comes from the result of the existing editor action.

The side-view scene loads the manor atlas and authored clip timings. It projects stable room positions from source order, plus block positions from allocation order. The heap retains freed blocks in snapshots, so the scene can draw their marks when seeking. Room visits come from the log prefix ending at the selected position.

The existing isometric scene ties its coordinates and frame names to the crypt atlas. Reusing the view lifecycle and replacing the projection keeps the workbench actions and benchmark callable without mixing the two projections.

The asset gallery is a separate Vite entry. It reads every frame, clip, and sound from the shipped manifest. Playback starts on request. The C example runs through the existing session and covers room visits, allocation, release, leaks, and exit outcomes. The gallery covers assets that require game or language features the workbench does not yet have.

A live call or return between rooms stages a visit at the destination doorway. The actor approaches, reaches for the door, and crosses the threshold. The door opens and plays its sound on contact. The lens anchor comes from each torch pose and mirrors with the sprite. The leaf draws behind the actor and the jamb in front. Selecting a snapshot or starting a new cue cancels the passage and redraws the selected state.

A heap cue temporarily covers one block sprite at the same anchor and scale. Its contact frame plays sound once. On completion the final snapshot sprite is revealed. Seeking, replacing a cue, and reduced motion draw the snapshot directly. A zero or nonzero exit gets its own doorway art and exit code. Each unfreed block at exit gets a leak marker regardless of that code. A runtime error gets a recoiling actor and a persistent room marker with the source line.

The scene keeps room slots by accepted function name. It can reuse empty slots for new functions. Walls, windows, stairs, floor and doors have independent art. The controller remains the owner of the accepted program. Drafts show a provisional seal, rejected edits show a rejected seal, and an accepted patch plays at its changed room.

Pause at the next watched source line using interpreter snapshots. A variable watch belongs to a function and reads its innermost active frame. Compare paired forward snapshots to play a change cue. Replaying history restores markers without replaying sound. Assets that need arrays, typed pointers or multiple threads remain labeled previews in the gallery.
