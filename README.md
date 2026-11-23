# BooBug

A game that moves through code. First language: **C**.

- Code is the game map. Functions become **rooms**, processes and threads become **inhabitants**.
- Running code makes inhabitants travel between rooms; `malloc`, `fork`, and `lock` trigger visible events.
- The code editor and the game map stay **in sync**, both ways.

BooBug runs in two forms.

| Form | Description |
|---|---|
| **A — VSCodium extension** | A `boobug-studio` extension that runs inside VSCodium (Code-OSS). Uses the editor, file tree, and debug panel as-is. |
| **B — standalone Electron app** | A standalone app driven by `desktop/main.cjs`. Runs with Electron alone, no VSCodium required. |

Both forms share the `src/` core (analysis, build, debug) and the dungeon renderer (`desktop/`).

> **Requirements**
> - macOS Apple Silicon (arm64) only.
> - Xcode Command Line Tools required: `clang`, `lldb`, `lldb-dap`.
> - Project code runs locally under your user account.

## Bidirectional sync

| Direction | Action | A | B |
|---|---|---|---|
| Editor → Game | Edit C source | Same VS Code document updates; map rebuilt from source. Active debug session stops and recording is invalidated → rebuild. | Map rebuilt from source. Active debug session stops and recording is invalidated → rebuild. |
| Run → Game | Build then debug | Both layouts share one LLDB session. Paused frame is gold, recorded execution is purple. Replay available after exit. | Same LLDB session. Paused frame is gold, recorded execution is purple. Replay available after exit. |
| Game → Editor | Select a room, write an instruction, apply | `applyRoomEdit` — patches the VS Code document (only when file and version match). | In progress (task 2.2). |
| Game → Run | In-map action that changes only current state | Not yet. Applying to a live LLDB session is under review (2.2). | Not yet. Under review (2.2). |

### A — VSCodium extension

The single source of truth is the **VS Code document** (TextDocument) held by the extension host. BooBug IDE's Monaco editor and VS Code Style's native editor both read and write this document, so edits from either layout always touch the same code.

Two layouts are available, switched by `workbench/layout.cjs` via the `boobug.layout` setting (`dungeon` / `code`):

| Layout | Appearance |
|---|---|
| BooBug IDE | 2.5D dungeon and Monaco source editor in one webview |
| VS Code Style | Standard VS Code workbench with dungeon in a separate panel |

Both layouts share the same VS Code document, the same LLDB debug session, and the same recording.

### B — standalone Electron app

The source of truth is the C file read directly by `desktop/main.cjs` via `fs.readFile`, stored as `doc = { file, text }`. Editing, saving, and debugging are handled through Electron IPC (`ipcMain.handle('ide', ...)`). Monaco and the dungeon are fixed in one window with no layout switching.

## What you learn

Bugs like zombie processes, memory leaks, and deadlocks become visible inside the game — and you fix them there.

| Bug | How it looks in the game | How to fix |
|---|---|---|
| Zombie process | An inhabitant that stays in the room after finishing | Attach a `waitpid` scroll |
| Memory leak | Objects piling up with no owner | Clean up now (`free`) or attach a `free(p);` scroll |
| Deadlock | Inhabitants frozen waiting for each other | Reorder the locks |

## Architecture

```mermaid
flowchart LR
  subgraph A[A — VSCodium extension]
    WV[webview<br/>dungeon + Monaco] <-- messages --> EXT[boobug-studio<br/>extension host]
  end
  subgraph B[B — standalone Electron app]
    UI2[BrowserWindow<br/>dungeon + Monaco] <-- IPC --> EMAIN[desktop/main.cjs]
  end
  EXT --> CORE[core src/<br/>analyze · build · debug]
  EMAIN --> CORE
  CORE --> CLANG[clang · leaks]
  CORE --> DAP[lldb-dap]
  CORE --> NATIVE[native/<br/>trace code]
```

| Part | Role | Files |
|---|---|---|
| webview (A) | Render dungeon, Monaco editor, file tree, replay | `workbench/map.js` (entry) + dungeon renderer |
| A extension host | Layout switching, VS Code document, breakpoints, edit requests | `workbench/extension.cjs`, `layout.cjs`, `source-host.cjs`, `model.cjs`, `trace.cjs` |
| B Electron main | File open/save, build/debug, memory check | `desktop/main.cjs`, `desktop/preload.cjs` |
| B renderer | Dungeon rendering, Monaco editor | `desktop/ui.js`, `desktop/index.html` |
| Core | tree-sitter analysis, project discovery, clang build, LLDB session, macOS `leaks` | `src/analyze.cjs`, `project.cjs`, `build.cjs`, `session.cjs`, `dap.cjs`, `leaks.cjs` |
| Dungeon renderer | 2.5D map drawing (shared by A and B) | `desktop/dungeon.js`, `room-layout.js`, `room-design.js`, `graveyard.js`, `night-backdrop.js` |
| Trace code | Linked into the executable; records call, pthread, and heap events | `native/trace.c`, `hooks.h`, `line_table.py` |

## Tech stack

| Area | Choice | Notes |
|---|---|---|
| A app | VSCodium 1.143.17232 (darwin-arm64, pinned) | `workbench/package.mjs` downloads the zip and builds BooBug.app |
| B app | Electron 45.4.1 | `desktop/main.cjs` opens a BrowserWindow; IPC calls into the core |
| Game | 2.5D dungeon renderer (Pixelbolt sprites) | `desktop/dungeon.js` etc.; shared by A and B |
| Editor | monaco-editor 0.52.2 | A: embedded in webview. B: embedded in BrowserWindow |
| Parser | web-tree-sitter 0.26.3 + tree-sitter-c 0.24.1 | `src/analyze.cjs` — extracts rooms, variables, and branches from source |
| Build/run | clang (`execFile`, no shell) + lldb-dap | `src/build.cjs`, `src/session.cjs`, `src/dap.cjs` |
| Recording/replay | Events from `native/trace.c` (up to 20,000) | Replayable after the run ends |
| Memory check | macOS `leaks` | `src/leaks.cjs` — matches leak addresses to the recording |
| Bundler | esbuild 0.28.2 | A: `workbench/map.js` + Monaco worker. B: `desktop/ui.js` + Monaco worker |
| Test (A) | Playwright (CDP) against the packaged app | `scripts/workbench-acceptance.cjs` (`npm run verify:desktop`) |
| Test (B) | Playwright `_electron` against the standalone app | `scripts/acceptance.cjs` (under review) |
| Format/lint | Biome 2.6.8 | `biome.json` not yet written — currently inactive |
| Type check | tsc (`allowJs` + `checkJs`) | tsconfig not yet written |
| Package | npm | `package-lock.json` |

Execution uses a real clang build and real LLDB debugging — no interpreter.
Replay replays the recorded execution; it does not re-run the program.
Code is JavaScript. New files and contracts are written in TypeScript or `.d.ts` (S1).
One package, no monorepo. Folder boundaries are enforced by collaboration rules A1–A4.

### Versions

| Tool | Version |
|---|---|
| macOS | Apple Silicon (arm64) |
| Node | 24 LTS |
| Electron | 45.4.1 |
| VSCodium | 1.143.17232 (darwin-arm64, pinned) |
| VS Code engine | `^1.99.0` |
| monaco-editor | 0.52.2 |
| web-tree-sitter / tree-sitter-c | 0.26.3 / 0.24.1 |
| Biome | 2.6.8 |
| esbuild | 0.28.2 |
| playwright-core | 1.65.1 |
| Xcode Command Line Tools | `clang`, `lldb`, `lldb-dap` |

## Getting started

Requires Node.js 24 LTS and Xcode Command Line Tools.

### A — Run as VSCodium extension

```sh
npm ci
npm start
```

- `npm start` runs `npm run package:mac` first if no bundle exists.
- You can also open `release/BooBug-darwin-arm64/BooBug.app` directly.
- Packaging downloads a pinned ARM64 VSCodium zip and caches it under `release/.cache`. Pass an existing zip via `BOOBUG_CODIUM_ZIP`.
- After editing extension or UI code, re-run `npm run package:mac`.

The packaged Electron window starts hidden. Code-OSS resolves the window's layout setting. VS Code Style presents the ready workbench. BooBug IDE mounts its webview, applies the saved split and inspector state, then presents the window after the shell has painted. Project discovery runs in parallel. Both modes keep the same Code-OSS extension host, documents and debugger. macOS provides the native title bar.

Run `npm run verify:startup` after packaging to check cold starts, a warm start with an unsaved edit, first-frame chrome, split, inspector and resizing. Set `BOOBUG_CAPTURE_DIR` to save the first window captures. The build adapter in `workbench/window-startup.mjs` targets the pinned VSCodium archive. Review its window and renderer integration points when updating VSCodium.

Run `npm run verify:open` to check opening a project with workspace trust and native dialogs enabled.

### B — Run as standalone Electron app

Under review. The bundle flow exists (`desktop/build.mjs` → `desktop/package.mjs`), but no npm script for standalone launch has been added yet.

## License

MIT — see [LICENSE](LICENSE).

Third-party notices: 8 of the 10 color theme files in `workbench/themes/` (`dark_modern.json` etc.) are copied from VS Code theme-defaults (MIT). The remaining 2 (`2026-dark.json`, `2026-light.json`) are original. Full notice: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

---

For collaboration rules, Korean documentation, and full architecture details, see [README.ko.md](README.ko.md).
