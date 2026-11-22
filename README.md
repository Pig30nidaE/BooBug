# BooBug

BooBug is a local C IDE for Apple Silicon built on Code-OSS. BooBug IDE puts a 2.5D dungeon and a Monaco source editor in one webview. VS Code Style uses native workbench views. Both layouts share the same project documents, LLDB session and recording.

## Open a project

Open `release/BooBug-darwin-arm64/BooBug.app`. Pick a layout on first launch. In an empty window, choose **Open folder…** for a local C project or **Try Lantern** for a writable example. The **Dungeon** status item reopens the map in VS Code Style.

Click the project name beside the portal icon to open the file tree over the map. Drag the divider, or focus it and use the arrow keys. The initial world/editor split is 60/40. Open the gear menu to change layout or reset the split. The inspector opens when execution pauses. Replay controls appear below the world when a recording is ready.

Opening a C file outside the workspace selects that file and its local includes for the map, Build and Debug. Selecting a C file in the workspace returns to the project. The file tree keeps the open folder. The map heading names the standalone file.

Close source tabs with **×** or **⌘W**. Unsaved files ask you to save or keep the tab open.

**Preferences: Color Theme** opens the original theme picker. The default is Dark Modern. All ten stock theme JSON files are copied unchanged from the macOS VS Code installation's MIT-licensed theme-defaults extension.

## Build and debug

Install Xcode Command Line Tools providing `clang`, `lldb` and `lldb-dap`. Open the project menu and choose **Build project** to compile. Click **Debug** or press **F5** to start debugging. Debug saves open project edits before compiling. Project code runs locally with your user permissions. The program's working directory is the open project folder.

BooBug discovers C translation units under the folder, compiles them separately with debug information and links one executable. Clang's dependency output identifies C files included by another translation unit. The supplied get_next_line main includes both implementation files directly. Its three C files retain separate source locations. A normal main that includes only the header links the same implementations as separate objects.

If a directory contains several programs or alternative implementations, set **BooBug: Sources** in workspace settings to the desired translation units. Paths are relative to the folder. Automatic discovery prefers the regular implementation when a matching `_bonus.c` exists. Explicit source lists can select the bonus implementation. This build path supports C projects using the system toolchain; external link libraries, custom compiler flags and generated build steps require separate integration.

Double-click a room to open its source tab. Right-click to toggle its entry breakpoint, or use the editor gutter. In BooBug IDE, pause or continue from the header. Use the inspector to step and inspect LLDB's stack, threads and variables. Gold marks a paused frame and purple marks recorded execution. VS Code Style provides the native Run and Debug view and toolbar. Changing project source during a session invalidates that recording and requires a fresh build.

The map uses reusable Pixelbolt sprites. A sluice marks an I/O function, a cauldron a memory function, and a coiled serpent a recursive function. An urn marks static storage, a scroll marks parameters, and an inkwell marks character buffers. The selected room's symbol list includes source lines, even for variables that exceed the space on its floor. The legend identifies branch, loop and switch markers. Replay reads the captured function, control-flow, pthread and heap events (up to 20,000). **BooBug: Check Memory at Exit** runs a separate macOS leaks check and matches confirmed addresses to that run.

After a run, drag the replay timeline or choose a tracked thread. Step controls follow recorded calls and return sites. Continue seeks a source breakpoint or a recorded debugger stop. Replay shows variable values captured at debugger stops. The clock displays observed elapsed time. Playback compresses long waits and spaces fast events for visibility. **Graveyard** focuses occupied allocation plots. **Optimize map** uses recorded call counts and keeps the entrance fixed.

[Dungeon workspace](examples/portal-workbench.png) · [Paused debugger](examples/portal-debugger.png) · [Pixel asset legend](examples/c-symbols.png)

## Local edit integration

Select a room or variable, enter an instruction, then choose **Copy edit request**. BooBug copies the source range, revision and instruction to your clipboard and emits `onDidRequestEdit`. A local extension can subscribe through `vscode.extensions.getExtension('boobug.boobug-studio').exports` and call `applyRoomEdit(packet, replacement)`. BooBug checks the original file and revision and asks before applying a proposed edit. **Apply from clipboard** accepts a replacement you copied yourself.

## From source

With Node.js 24 and Apple's command line tools:

```sh
npm ci
npm run package:mac
npm start
```

Packaging verifies the pinned ARM64 VSCodium archive and caches it under `release/.cache`. An existing archive can be supplied with `BOOBUG_CODIUM_ZIP`. The packaged app and its built-in themes work offline. Run `npm run package:mac` after editing the extension or renderer. `npm run art` sends the pixel project to the local Pixelbolt MCP and exports the PNG and frame atlas.

`npm run verify:desktop` verifies navigation, breakpoints, LLDB variables, step, exit and replay in the packaged workbench using a disposable project copy. Set `BOOBUG_TEST_SEPARATE=1` to verify the same example linked from three independent objects. `BOOBUG_CAPTURE_DIR` saves a screenshot of the actual stopped debugger.

Set `BOOBUG_TEST_SHELL=1` to check custom debugger controls, document edits across layouts, and the split. Set `BOOBUG_TEST_EMPTY=1` to open the bundled sample from the first-launch screen.

The packaged Electron window starts hidden. Code-OSS resolves the window's layout setting. VS Code Style presents the ready workbench. BooBug IDE mounts its webview, applies the saved split and inspector state, then presents the window after the shell has painted. Project discovery runs in parallel. Both modes keep the same Code-OSS extension host, documents and debugger. macOS provides the native title bar.

Run `npm run verify:startup` after packaging to check cold starts, a warm start with an unsaved edit, first-frame chrome, split, inspector and resizing. Set `BOOBUG_CAPTURE_DIR` to save the first window captures. The build adapter in `workbench/window-startup.mjs` targets the pinned VSCodium archive. Review its window and renderer integration points when updating VSCodium.
