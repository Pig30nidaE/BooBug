---
inclusion: manual
---

# Desktop toolchain

The packaged app runs on Apple Silicon macOS. Use Node.js 24, npm and Xcode Command Line Tools with Clang, LLDB and lldb-dap. The workbench bundles the BooBug extension into VSCodium and uses Monaco in its custom editor.

Use `npm ci`, `npm run package:mac`, then `npm start` for a clean build. Use `npm run verify:desktop` against the packaged app. For the worker breakpoint regression, set `BOOBUG_TEST_WORKER=1`.

Edit sprites in `art/`. Run `npm run art` to export the Pixelbolt PNG and frame atlas together. The running app draws those checked-in assets locally.
