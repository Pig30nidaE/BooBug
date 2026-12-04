# BooBug

A game that moves through code. First language: **C**.

- Code is the game map. Functions become **rooms**, and the execution point is an **inhabitant**.
- Stepping through the code moves the inhabitant between rooms. `malloc` and `free` make objects appear and disappear.
- C is compiled by the **clang + LLDB bridge** in the local Vite server (`pnpm start`, `pnpm dev`) and run line by line under LLDB. The same screens rewind that recording.

> **Requirements**
> - Development needs Node.js 24 and pnpm (via corepack). The app is shown in a current web browser.
> - Running real C needs `clang` and `lldb-dap`. On macOS install the Xcode Command Line Tools (`xcrun -f lldb-dap`). Only macOS has been tested. Linux should work with LLVM on `PATH` but is untested; Windows is not supported. `pnpm build` then `pnpm start` runs the built app with the bridge, without hot reload; `pnpm dev` runs it with hot reload for development. The static `dist/` alone has no bridge. Details are in `.kiro/specs/native-bridge/`.
> - Without clang or lldb-dap, or in the static `pnpm build` output, C does not run. The screens and editor still open.
> - No Electron.

## Browser demo for Kiroween

**[Try BooBug online](https://boobug.is-a.software/)**

The public demo uses the original manor, editor, inspector and timeline with a simulated C trace.
It never compiles C, reads local projects or sends commands to a backend.

```bash
pnpm install
pnpm dev:demo
```

To check the static build:

```bash
pnpm build:demo
pnpm preview:demo
```

Start Debug and run to the end to see the leak. Add `free(cache);` after `malloc(16)`,
apply the edits and run again. Add `while (coins < 9) { coins += 1; }` before the return
to try the loop. The sample is reset on reload. Other programs need the local app.

The demo is deployed on GitHub Pages; see [public demo deployment](#public-demo-deployment).

## Editor and game

| Direction | Action | What happens |
|---|---|---|
| Editor → Run | Edit code, then **Resume with edits** | The history up to the first changed statement is kept and the new code continues from there. If it cannot continue, it restarts from the beginning |
| Run → Game | **Step**, **Run to end**, timeline | The editor (next-line highlight), inspector, timeline and map all read the same run history |
| Game → Editor | In the manor, aim at a statement and insert with hotbar 1–7 (`if` with `else if`/`else`; 7 is a bare `{ }` block). For a block, pick the statements to wrap with W/S or ↑/↓ and press Enter; Esc cancels (zero statements gives an empty block). X deletes (a whole block for a block), Shift+X removes only the `if`/`while`/`for`/`do`/`{ }` and keeps the body. Ctrl/Cmd+Z undoes | The editor text changes at once. Preview then confirm is planned |
| Game → Editor | In edit mode, E on a `return` line (including `return f(x);`) | A form edits only the return value without leaving the room or entering the call. A void function takes no value; others need one |
| Game → Editor | In hotbar 5 (**Portal**), type part of a name in the function field to search project functions; pick with ↑/↓ and Enter or a click | The signature and file show, and the argument field fills with parameter names. Enter again inserts the call |
| Game → Editor | Hotbar 9 (**Include**) lists the file's `#include` lines (× removes one) and searches system headers on clang's include path and project headers; an unlisted `.h` can be added as typed | Headers missing for calls in use show first as suggested; included headers are not added twice. The line goes after the last `#include` of the same kind. Without the bridge only built-in standard headers are searched |
| Game → Editor | Hotbar 8 (**Function**) opens a form for return type, name, parameters, file and position (before or after a function, end of file); **Create**. Prototype also adds a declaration above the first function | The function is added to that file and the explorer walks to its new room. During debugging the room appears after Apply |
| Game → Run | An in-map action that changes only the current state | Planned |

```mermaid
flowchart LR
  ED[panels/<br/>CodeMirror 6 editor<br/>console · notebook · timeline] <-- read · request --> ST[(state/<br/>shared state<br/>source · run history · selection)]
  GM[game/<br/>Three.js 3D manor] <-- read · request --> ST
  ST -- parse · run one step --> IN[interp/<br/>TS C interpreter]
  IN -- state per step --> ST
  ST -- run request · live commands --> BR[server/bridge/<br/>clang + lldb-dap]
  BR -- recording per line --> ST
```

## Exploring the manor

Click the manor to give it keyboard focus. Walk with WASD or the arrow keys,
run with Shift, and use E to interact. A workbench opens its C function in
the editor. Follow execution tracks the resident as calls enter and return.

Drag to rotate and tilt the camera. **View tools** contains the camera buttons,
minimap, floor plan and wardrobe. Scroll to zoom.
Q and R turn the camera, and F restores its angle without moving the explorer.
Open **Floor plan** to see the connected wings and choose a room to walk to.
Amber marks your room, and teal marks the running function. Esc cancels a route.

Debug mode follows execution with the orbit camera and focuses the scene. **Restore panels** brings
back the editor and other panels; stopping debug restores the previous layout.
Opening, switching or closing editor tabs never starts, pauses or stops the
debug session or flow. Even with all tabs closed, the scene, breakpoints and
execution controls remain available. Use **Files** to reopen source explicitly.
Use **Step in**, **Step over**, or **Step out** in the compact manor toolbar;
manual steps apply immediately, even during playback. **Play trace** animates
calls through doorways. Select the current step to open **Trace details**, which
separates the last event, observed changes and next code to execute.
**Pause scene / Resume scene** and **Skip animation** are in that panel when a
step is being presented; skipping shows the selected step without executing another.
The camera status identifies the viewed function and free exploration.
**Focus execution** returns to the execution view without advancing or playing.
Expand the call path and select a frame to inspect its accepted source and values,
including recursive calls, without moving execution. **Inspect values** or clicking
a value or heap object opens read-only inspection; source editing is a separate
explicit action. Playback stops at breakpoints; walking manually pauses it and
switches the global mode to exploration. Additional tools are in **View tools**.
Walking changes to exploration without opening, resizing or rearranging the code panel.
Only the explicit **Explore / Play** toggle (F2) changes the source editor's width.
Call stack, trace details, values and view tools open on request. Editing and
exploration show a compact code hotbar by default; toggle it with **Code tools**
or use keys 1–7 to configure a statement. The source editor, room workbench and
statement forms overlay the scene without resizing it. Entering or leaving rooms
keeps the 3D canvas size unchanged. Closed, empty rooms are darkened by mist;
opening a door reveals its interior.

The manor uses original 3D materials, lighting and shadows in both edit and debug
modes. Both use the orbit camera; the wardrobe keeps its 3D preview.
Labels, source and controls remain readable text. Rewind restores the selected
state without replaying movement; reduced motion omits travel between recorded
steps.
Try **manor-asset-tour.c** or **readable-flow.c** to see calls and memory events.

Use **Inspect values** to see heap blocks, their allocation locations, sizes and
live or freed states. Blocks still live at exit are marked as leaks. Rewind
shows the heap at the selected step.

## What you learn

See bugs such as memory leaks, and fix them inside the game.

| Bug | How it looks | How to fix | Status |
|---|---|---|---|
| Memory leak | A live block marked as a leak in the inspector at exit | A `free(p);` scroll | Visible now. Scroll planned |
| NULL or invalid memory access | A pit under the execution guide | **Rewind before fault**, **Open failing line** | NULL access works (`manor-hazards`). Use-after-free and double-free detection planned |
| Zombie process | An inhabitant left in a room after finishing | A `waitpid` scroll | Out of scope (needs `fork`) |
| Deadlock | Inhabitants frozen waiting for each other | Reorder the locks | Out of scope (needs threads) |

## Architecture

| Part | Role | Folder |
|---|---|---|
| Interpreter | Parses a subset of C and runs one statement at a time. Produces an immutable state per step (call stack, variables, heap) | `src/interp/` |
| Bridge | Vite server plugin (`pnpm dev`, `pnpm start`). Compiles with `clang -g -O0`, runs line by line under `lldb-dap` and records frames, variables, `malloc`/`free` and output. Also opens live LLDB sessions | `server/bridge/` |
| Browser demo | Simulated execution and in-memory workspace, without the native bridge or local file access | `src/demo/` |
| Shared state | Holds the source, run history, selected step, breakpoints and output. Does rewind and resume. The game attaches here. Turns bridge recordings into the same session format (`native/`) | `src/state/` |
| Panels | Editor (CodeMirror 6), toolbar, inspector (notebook), timeline, console, terminal (xterm), help | `src/panels/` |
| Game | 3D manor with rooms, inhabitant and recorded-state inspector | `src/game/` |
| Examples | C example files | `examples/` |
| Assets | 3D models, motions and audio | `public/assets/manor-3d/` |
| Asset sources | Original sound recipes and archived 2D art sources | `media/haunted-manor/` |

### Two kinds of game action

| Action | Example | Source code | Run state |
|---|---|---|---|
| **Patch** | Attach a scroll | Preview, then changes on confirm | Kept up to the changed statement, then resumed |
| **Runtime action** | free, kill, reap, close | Unchanged | Only the current state changes. Planned |

## Core principles

1. **One source of truth.** The source text and run history live in the shared state (`src/state/`). The editor, panels and game read it and send requests to change it.
2. **Patches and runtime actions are separate.** Changing code and changing only the current state take different paths.
3. **Snapshot-based rewind.** The interpreter saves the state at every step. Rewind only reads saved state and never re-runs. After an edit, history is kept up to the changed statement and the run continues.
4. **Stable IDs.** The same function or statement keeps its ID across edits so the view does not flicker. Line numbers are used today; an edit that shifts lines restarts the run. Stable IDs are planned.
5. **The interpreter and state know nothing about the screen.** `interp/` and `state/` are tested in Node without React, Three.js, CodeMirror or the DOM (A1).

## Tech stack

| Area | Choice | Notes |
|---|---|---|
| App | React 19 + Vite 8 in the browser | Repository root. `pnpm build` produces static files in `dist/` |
| Game | Three.js 0.187.0 | 3D manor. See [asset licenses](THIRD_PARTY_LICENSES.md) |
| Editor | CodeMirror 6 (`@codemirror/lang-cpp`) | `src/panels/editor/`. Syntax colors, line numbers, current-line highlight |
| Execution | Hand-written TypeScript C interpreter (recursive-descent parser, explicit call stack) | `src/interp/`. Frozen state per step |
| Real C execution | clang + `lldb-dap` (Debug Adapter Protocol) | `server/bridge/`. Runs under `pnpm dev` and `pnpm start`. Serves only same-origin requests with the `X-BooBug` header. Records up to 3,000 steps |
| Rewind and resume | Snapshot history | `src/state/`. Up to 10,000 steps |
| Language | TypeScript 7 strict | `tsconfig.json` |
| Tests | Node `node:test` + fast-check properties | `src/**/*.test.ts`, `server/**/*.test.ts`, `pnpm test`. Bridge tests are skipped without clang or lldb-dap |
| Checks | tsc (`pnpm typecheck`) + PRoof model checker | no separate format/lint tool (2026-12-05) |
| Package | pnpm 12.23.0 (corepack) | `pnpm-lock.yaml` |

One package at the repository root, no monorepo. Folder boundaries are enforced by collaboration rules A1–A4.

### Versions

| Tool | Version |
|---|---|
| Node | 24 LTS |
| pnpm | 12.23.0 |
| TypeScript | 7.0.2 |
| Vite | 8.3.8 (`@vitejs/plugin-react` 6.3.0) |
| React / react-dom | 19.3.1 |
| CodeMirror | `codemirror` 6.0.2, `@codemirror/view` 6.43.15, `@codemirror/state` 6.7.6, `@codemirror/language` 6.13.1, `@codemirror/lang-cpp` 6.0.3 |
| fast-check | 4.11.0 |
| clang, lldb-dap | Installed version (Xcode Command Line Tools on macOS) |

## Language

C runs as clang compiles it (since 2026-11-29 the interpreter no longer runs C). The table below is the scope of the `src/interp/` interpreter, now only used by tests to build recordings.

| Supported | Details |
|---|---|
| Functions | `int` functions, `int` parameters, calls, `return` |
| Variables | `int` declaration and assignment (function scope) |
| Expressions | Integers, `+ - * / %`, `< <= > >= == !=`, parentheses (32-bit) |
| Control | `if` / `else`, `while` |
| Memory | Mock `malloc(n)` / `free(p)` (returns a block number as an int) |
| Comments | `//` |

Limits: a call must be the whole right-hand side of an assignment or `return`, one statement per line, every function ends with `return`, at most 10,000 steps, call depth 100.

The interpreter scope will not grow (2026-11-29). Pointers, arrays, `printf` and error detection are handled by the clang + LLDB run. There is no `interpreter-pointers` spec.

Out of scope: `char` strings, structs, globals, threads, `fork`, multiple files and headers.

## Getting started

The app lives at the repository root. It was moved from the prototype (`spike/codemirror/` on `feat/codemirror-spike`), which stays on that branch as the comparison record.

Install Node.js 24 and the local clang + LLDB tools listed in [Requirements](#boobug) first.

```sh
git clone https://github.com/Pig30nidaE/BooBug.git
cd BooBug
corepack enable pnpm
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

`corepack enable pnpm` uses pnpm 12.23.0 from `package.json`. `pnpm build` builds the app into `dist/`, and `pnpm start` serves `dist/` with the bridge at `http://127.0.0.1:5173/`. Press Ctrl+C to stop it.

Open `http://127.0.0.1:5173/`, choose **Open folder** in Files, and select your local C project.
Use **Start Debug** to compile and explore your own code.

## Usage

Only features that work today are listed. Others are marked planned.

Use **Focus game** to expand the scene and **Restore panels** to restore the editor layout.
Execution presents travel, preparation, application and result in order. Old values remain
visible until arrival. **Pause trace** freezes presentation while camera controls remain usable;
it does not pause a native process that has already finished recording.

**Trace details** shows changes; **All changes / Inspect values** retains the full
observed change set. Typed value chests connect pointer aliases to the same observed allocation.
The minimap shows one wing; **Locate** restores following. **Floor plan** searches complete
function names. Initial placement follows known source calls; existing rooms retain their slots.

Native observations do not establish initialization. Aggregate capture is bounded to depth 2,
12 children per node and 64 children per frame. At most six recent live allocations are sampled,
up to 32 bytes each. Missing data remains unobserved; truncated aggregates say `partial`.
Try `examples/interp/readable-flow.c` or `examples/native/readable-memory.c`.

The 3D manor has a live **Minimap**: gold marks the explorer, cyan marks execution,
and `!` marks a fault. Select a room to walk there. Source features select entry,
memory, control, output or study furnishings. Workbenches display recorded locals,
call depth and live heap blocks. Observed branches select TRUE/FALSE signs; loops
turn a floor dial. Native steps without a recorded branch outcome do not guess one.
The same toolbar and on-demand panes work in narrow game views.
The inspector has its own panel beside the manor; at narrow widths it stacks below.
The code hotbar and timeline controls scroll horizontally when needed.

An actual NULL or invalid-memory access opens a pit beneath the execution guide.
**Rewind before fault** restores the floor; **Open failing line** opens the source.
Try `examples/native/null-access.c` with the local server's (`pnpm start`, `pnpm dev`) clang +
LLDB bridge. This example intentionally crashes. Zero-valued variables and
`free(NULL)` do not trigger a pit. Reduced motion disables falling and rotation.

### Project folder

The workspace has one project folder.

- A folder opened with **Open folder** (`Mod+Alt+O`) or by dropping it becomes the project. A single file cannot be opened on its own.
- Opening another folder replaces the project, after a confirmation if there are edits not written to disk. Opening the same folder again re-reads the disk and keeps your edits.
- The project survives a reload. If access was revoked, press **Grant access**.
- Examples are read-only and shown only when no folder is open. Their game editing controls are disabled; open a project folder to edit.
- **New file** (`Mod+Alt+N`) works only inside a writable project folder. Existing files are never replaced by the new-file command.
- The shell terminal starts in the project folder.

- **Step** runs one statement. **Run to end** runs until exit or an error. Both are disabled after the run ends. **Reset** restarts with the code in the editor.
- The next line to run has a green band; a line with a runtime error has an orange band.
- With the bridge available, **Start Debug** on a C file starts a live LLDB session. Step in, Step over, Step out, Continue and breakpoints go to LLDB. The console accepts `c`, `n`, `s`, `finish`, `jump`, `until`, `return` and `expr`.
- Reset and Resume with edits compile and run again from the start.
- After an edit, "Editor has unapplied edits" appears. **Resume with edits** keeps history up to the changed statement and continues, then reports, for example, "Kept 10 snapshots, dropped 21 (first changed line 13)." A syntax error is shown and the history stays as it is.
- Drag the timeline, or click an event marker (malloc purple, free green, error or leak at exit orange `!`) or a log row, to jump to that step without re-running. **Step** from a rewound point drops the later history. A bridge run rewinds its recorded tape, and you can re-enter live LLDB at a tape step (a temporary breakpoint with `hitCondition` runs to it).
- On the map, the running room has a green label and floor. The inhabitant walks the corridor on each call. Use **Inspect values** to see each recorded allocation, including blocks still live at exit.
- The left icon bar shows or hides the code panel, inspector and timeline.
- Focus an editor tab and use Left/Right to switch tabs, or Home/End to select the first/last tab.

Planned (workspace-tools): stacking overlapping timeline event markers (task 11). Nice-to-have features such as variable hover, patch preview and a watch list (task 15) wait for a human go-ahead.

## Build from source

```sh
corepack enable pnpm
pnpm install --frozen-lockfile
pnpm dev
```

`pnpm dev` runs the development server with hot reload and the bridge at `http://127.0.0.1:5173/`.

Real C execution needs `clang` and `lldb-dap`. On macOS, run `xcode-select --install`. On Linux (not yet verified), install LLVM and check that `clang --version` and `lldb-dap` are found on `PATH`. Windows is not supported. Without them, C does not run. Details are in `.kiro/specs/native-bridge/`.

Checks:

| Command | What it does |
|---|---|
| `pnpm start` | Serves the `pnpm build` output in `dist/` with the bridge at `http://127.0.0.1:5173/`. No hot reload |
| `pnpm dev` | Development server with hot reload and the bridge, at the same `http://127.0.0.1:5173/` |
| `pnpm build` | Static build into `dist/`. The static files alone have no bridge |
| `pnpm dev:demo` | Browser demo dev server, no bridge. Default address `http://127.0.0.1:5173/` |
| `pnpm build:demo` | Static demo build into `dist-demo/` |
| `pnpm preview:demo` | Serves `dist-demo/` at `http://127.0.0.1:4173/` |
| `pnpm test` | `node --test` over `src/` and `server/`, fast-check properties, no watch mode. Bridge tests are skipped without clang or lldb-dap |
| `pnpm typecheck` (`pnpm exec tsc --noEmit`) | Strict type check |
| `pnpm test:e2e` | Builds the app and the demo and checks them in a browser. See below |
| `pnpm hooks:install` | Sets `.githooks/` as the Git hooks folder. After that, `git push` runs `pnpm typecheck` and `pnpm test:e2e` |

Ports: `pnpm start`, `pnpm dev` and `pnpm dev:demo` all use 5173, so run one at a time. `pnpm preview:demo` uses 4173 (the Vite default). If a port is busy, Vite moves to the next free port and prints that address; open the printed address.

`pnpm test:e2e` runs `pnpm build` and `pnpm build:demo`, serves the app with `pnpm start` on 5173 and the demo with `pnpm preview:demo` on 4173, checks them with ego-browser and stops the servers. Both servers start with `--strictPort`. Both ports must be free; if one is busy, the run shows the listening process and fails. Stop `pnpm dev` or `pnpm start` first. At start it clears browser storage for the two origins (`http://127.0.0.1:5173`, `http://127.0.0.1:4173`) in the default ego-browser profile, so a BooBug workspace you kept in that browser (open folder, tabs, edits not written to disk) is wiped. The app check covers edit mode, the editor, panels and help; the demo check covers the memory leak flow. Without ego-browser it prints SKIPPED and exits 0; with `REQUIRE_E2E=1` it fails. If `/bridge/health` reports that clang or lldb-dap is missing, it reports the real C debug check as skipped and runs the rest; with `REQUIRE_E2E=1` that also fails. It takes about 7 seconds plus build time. After `pnpm hooks:install`, `git push` runs it together with `pnpm typecheck`; `SKIP_E2E=1 git push` skips it.

## License

MIT — see [LICENSE](LICENSE).

---

Collaboration rules (rule IDs A, S, C, Q, G, K) and the folder layout are in [README.ko.md](README.ko.md#협업-규칙).

## Public demo deployment

1. In **Settings → Pages → Build and deployment**, use **GitHub Actions**.
2. Run the **Deploy browser demo** workflow manually on `main`. It uploads `dist-demo/` only.
3. The custom domain `boobug.is-a.software` is managed through [is-a.software](https://is-a.software/).
   Its CNAME points to `pig30nidae.github.io`. Keep the GitHub Pages ownership TXT record in place.
4. Confirm HTTPS is enforced in **Settings → Pages** and check [the deployed demo](https://boobug.is-a.software/).
