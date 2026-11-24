---
inclusion: manual
---

# Where to make a change

| Concern | Owner |
| --- | --- |
| C files and function rooms | `src/project.cjs` discovers translation units. `src/analyze.cjs` parses C with tree-sitter. `workbench/model.cjs` resolves room identities using file and function name. |
| Live debugging | `src/build.cjs` compiles and links the program. `native/trace.c` records runtime events. `workbench/extension.cjs` owns the LLDB session and exchanges messages with the webview. |
| Replay and map | `workbench/replay.js` indexes recorded calls per thread. `workbench/transport.js` moves the cursor and restores state. `desktop/dungeon.js` draws the isometric world. |
| Source edits | `workbench/source-host.cjs` owns document updates. `workbench/source-editor.js` reflects them in Monaco. Check the document version before applying an edit. |

Preserve event order when changing animation speed. Test cross-file changes with `examples/get_next_line/` and thread changes with `examples/lantern.c`. Edit source files and rebuild the bundle under `release/`.
