# Manor integration design

The workbench keeps ownership of the session. A pure adapter maps a pair of snapshots into one cue for a single step. The workbench hands the chosen snapshot and optional cue to the Phaser view. Timeline selection, reset, and run-to-end supply a snapshot alone. Patch feedback comes from the result of the existing editor action.

The side-view scene loads the manor atlas and authored clip timings. It projects stable room positions from source order, plus block positions from allocation order. The heap retains freed blocks in snapshots, so the scene can draw their marks when seeking. Room visits come from the log prefix ending at the selected position.

The existing isometric scene ties its coordinates and frame names to the crypt atlas. Reusing the view lifecycle and replacing the projection keeps the workbench actions and benchmark callable without mixing the two projections.

The asset gallery is a separate Vite entry. It reads every frame, clip, and sound from the shipped manifest. Playback starts on request. The C example runs through the existing session and covers room visits, allocation, release, leaks, and exit outcomes. The gallery covers assets that require game or language features the workbench does not yet have.
