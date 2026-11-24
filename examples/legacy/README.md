# Legacy C examples

새 해석기가 아직 지원하지 않는 예제. interpreter-pointers 이후 다시 살릴 후보.

These were written for the removed clang + LLDB app. They use `#include`, `char`, pointers, structs, `printf` and other features the TypeScript interpreter does not support yet, so they do not parse today.

| Example | Files |
|---|---|
| `lantern.c` | single file |
| `memory_leaks.c` | single file |
| `haunted_dungeon/` | `haunted_dungeon.c` |
| `stack_tower/` | `tower.c` |
| `lantern_route/` | `main.c`, `lantern.c`, `crypt.c`, `lantern.h` |
| `get_next_line/` | `main.c`, `get_next_line*.c`, `get_next_line*.h`, `test*.txt` |

Examples that run on the interpreter today are in `examples/interp/`.
