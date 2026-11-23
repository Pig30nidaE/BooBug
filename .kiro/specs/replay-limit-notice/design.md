# Carry the trace limit into the replay view

Today `native/trace.c` writes a sentinel on the first record beyond the 20,000-record budget. `workbench/trace.cjs` recognizes it. The debug host writes a line to its output channel, but the replay counter cannot tell users that the trace ended early.

Keep one flag with the current debug recording in `workbench/extension.cjs`. Set it on the existing limit notification, include it in model sync, and clear it wherever that recording is discarded. A new webview can then recover the flag from the host.

Render the notice beside the shared count in `workbench/map.html` and `workbench/map.js`. Keep it separate from the count text rewritten by the replay transport. Use the explicit marker as evidence because unmapped trace rows can make the displayed count smaller than the native limit. Keep LLDB stop captures and their cursor positions intact.
