# Design

> 2026-12-04 (#46): the eye-level camera and the separately owned interior shell were removed. Debugging uses the orbit camera; closed empty rooms are hidden by fog.

Reuse the Three.js world, actor routes, room props and presentation clock. Keep pending and displayed snapshots/events separate; commit both at the apply phase. Only adjacent observed steps animate. History seeks apply immediately. The perspective camera tracks the next route waypoint, then the observed changed token or idle workbench. Exploration takes over at the viewed position and pauses playback; the camera status distinguishes manual look from free movement.

Build a separately owned interior shell visible only at eye level. Keep the orbit cutaways and wardrobe intact. The wardrobe suspends trace time.

Render the world directly with Three.js in every camera mode, preserving original materials, lighting, shadows and occlusion. Keep meaningful projected changes, a compact expandable call path and one debugger dock in HTML. Separate the last event, observed effects and next accepted source location. Focus execution resets the camera without progressing the trace; Skip animation settles only the selected snapshot. Secondary tools are disclosed on request. Accent faults from recorded status, not inferred program behavior.

Verify adjacent call/write/return playback, recursion, pauses at every speed, history seeks, faults, exploration, editor focus, wardrobe handoff, narrow layouts and reduced motion. Use focused state/camera/route tests and real browser interaction.
