# BooBug

BooBug is a standalone Apple Silicon C IDE built on the Code-OSS desktop workbench. Explorer, editor tabs, Search, the terminal, Run and Debug, and the theme picker are native workbench views. The Dungeon opens beside the editor. It needs no account or hosted backend.

## Open a project

Open `release/BooBug-darwin-arm64/BooBug.app`. Choose **File → Open Folder…** and select `examples/get_next_line` or another C project. On first launch in an empty window, BooBug opens a writable copy of the included get_next_line example. **BooBug: Open Sample Project** also offers Lantern workers and Haunted Dungeon. Click **Dungeon** in the status bar to reopen the map.

**Preferences: Color Theme** opens the original theme picker. The default is Dark Modern. All ten stock theme JSON files are copied unchanged from the macOS VS Code installation's MIT-licensed theme-defaults extension.

## Build and debug

Install Xcode Command Line Tools providing `clang`, `lldb` and `lldb-dap`. Choose **BooBug: Build C Project**, or click **Start Debug** in the map. Debug saves open project edits before compiling. Project code runs locally with your user permissions. The program's working directory is the open project folder.

BooBug discovers C translation units under the folder, compiles them separately with debug information and links one executable. Clang's dependency output identifies C files included by another translation unit. The supplied get_next_line main includes both implementation files directly. Its three C files retain separate source locations. A normal main that includes only the header links the same implementations as separate objects.

If a directory contains several programs or alternative implementations, set **BooBug: Sources** in workspace settings to the desired translation units. Paths are relative to the folder. Automatic discovery prefers the regular implementation when a matching `_bonus.c` exists. Explicit source lists can select the bonus implementation. This build path supports C projects using the system toolchain; external link libraries, custom compiler flags and generated build steps require separate integration.

Double-click a room to open its source tab. Right-click to toggle its entry breakpoint, or use the editor gutter. Run and Debug shows LLDB's actual stack, threads and variable scopes. Use the stock debug toolbar for Pause, Continue and Step. Blue marks the last sampled source location, gold a paused frame, and purple recorded execution. Mutating project source during a session invalidates that recording and requires a fresh build.

The map uses reusable Pixelbolt sprites. A sluice marks an I/O function, a cauldron a memory function, and a coiled serpent a recursive function. An urn marks static storage, a scroll marks parameters, and an inkwell marks character buffers. The selected room's symbol list includes source lines, even for variables that exceed the space on its floor. The legend identifies branch, loop and switch markers. Replay reads the captured function, control-flow, pthread and heap events (up to 20,000). **BooBug: Check Memory at Exit** runs a separate macOS leaks check and matches confirmed addresses to that run.

[Debugger paused in the get_next_line project](examples/workbench-debug.png) · [Pixel asset legend](examples/c-symbols.png)

## Local edit integration

**Request edit** copies the selected source, file, revision, node identity, range and instruction. A local extension can subscribe to `onDidRequestEdit` on `vscode.extensions.getExtension('boobug.boobug-studio').exports`, then call `applyRoomEdit(packet, replacement)`. BooBug checks the same file, revision and original source and asks before applying the edit. A user can also copy a replacement and use **Apply from clipboard**. No AI provider is required.

## From source

With Node.js 24 and Apple's command line tools:

```sh
npm ci
npm run package:mac
npm start
```

Packaging verifies the pinned ARM64 VSCodium archive and caches it under `release/.cache`. An existing archive can be supplied with `BOOBUG_CODIUM_ZIP`. The packaged app and its built-in themes work offline. Run `npm run package:mac` after editing the extension or renderer. `npm run art` sends the pixel project to the local Pixelbolt MCP and exports the PNG and frame atlas.

`npm run verify:desktop` verifies navigation, breakpoints, LLDB variables, step, exit and replay in the packaged workbench using a disposable project copy. Set `BOOBUG_TEST_SEPARATE=1` to verify the same example linked from three independent objects. `BOOBUG_CAPTURE_DIR` saves a screenshot of the actual stopped debugger.
