# First-person debugging

> 2026-12-04 (#46): eye-level debugging was replaced by the orbit (bird's-eye) camera in every mode. `manor-first-person.ts` and `manor-interior.ts` were removed; closed empty rooms are hidden by fog instead of an interior shell. Requirements about the call path, Trace details, Focus execution, Skip animation, colors and reduced motion still apply. Requirements that name the eye-level view or enclosed interiors no longer do.

- Debug play and exploration use an eye-level view. Editing retains the orbit camera; the wardrobe retains original 3D rendering and pauses execution.
- Render the manor and characters with original 3D materials, lighting, shadows and occlusion in every view. Source, labels, controls and recorded values remain readable text.
- During trace playback, recorded adjacent calls and returns travel through doorways. Manual steps, history selection and skipped observations restore state immediately without invented intermediate travel. Local writes frame observed changed values, including values and heap blocks outside the previously displayed slots.
- Keep a compact call path visible; expand it to inspect recursive frame identities and select a frame's recorded source and values without moving execution. Distinguish the displayed frame from a pending destination; the event strip, values, errors and source location belong to the displayed snapshot.
- Keep the call path, camera status, Focus execution, one debugger dock and View tools visible by default. Secondary tools remain opt-in. Debug entry focuses the scene and exit restores the previous panel layout.
- Separate the last event and observed effects from the next instruction. Preview only accepted source belonging to the selected location, and hide the next instruction until the current presentation finishes. Never substitute another file's code.
- Focus execution restores the execution view without advancing or playing. Manual stepping can interrupt presentation. Skip animation settles the selected step without executing another step; scene pause/resume remains available during movement. Inspecting objects is read-only; editing requires an explicit separate action.
- Use cyan for observed changes, amber for calls and lighting, and coral for faults. Architectural stone and timber retain distinct cool and warm colors. Missing native observations remain explicitly unavailable.
- Enclose the eye-level rooms and passages without obstructing doors, workbenches, cross-wing paths or garden stairs. Reduce camera travel when reduced motion is requested.
