---
inclusion: manual
---

# BooBug Dungeon IDE

BooBug helps C programmers follow one thread from a source line through a function call or heap allocation. Function rooms identify code, moving characters identify threads, and graveyard plots identify allocations.

Show which file, function and thread an observation belongs to. Live controls operate LLDB. Replay controls navigate captured events, including when the user scrubs backward. An occupied plot alone is insufficient evidence of a leak.

The custom map/editor layout and VS Code Style share the same open documents and debug session. A worker breakpoint should keep the map visible in the custom layout.
