# Design

References: Luigi's Mansion 3 (room landmarks), Diablo IV (effect hierarchy),
Baldur's Gate 3 (prepare/cast/target), Satisfactory (visible connections),
XCOM 2 (route preview), Captain Toad (camera), FFXIV (local/global maps).

Shared state owns typed observations and compound changes. Legacy numeric vars remain
for existing panels. Addresses stay strings. Frame identities distinguish recursive
calls. A bounded native aggregate capture reports truncation rather than inventing data.

Presentation phases: travel -> prepare -> apply -> result. The selected trace remains
truth; HUD explicitly names presentation phase. Seek replaces pending effects. Pause
freezes travel and effects. Native playback never claims to pause the original process.

Each room has input, work, memory and return anchors. Data targets and pointer links
use the same snapshot as the displayed result. Existing authored models carry tokens.
Walls are cut away for the actor AND target. User camera orbit remains available.

Local minimap fits one wing; full map searches all rooms. Both use the same layout.
Readable HUD reserves a top action strip, bottom transport and one optional detail pane.

Verification: pure state/route tests, real native runs, browser interactions/screenshots,
encoded c-feature-tour video. No fabricated comprehension or performance measurements.


Human trial protocol (not yet run): hide code with Focus game and play readable-flow.c.
At fixed pauses ask: current function, changed value, previous/new value, call destination,
and live/freed allocation. Repeat with code visible and collect per-question correctness
and response time. A participant passes at 4/5; report sample size and every answer.
Do not substitute screenshots, agent judgments or automated assertions for people.

Observation limits: source-derived room themes and call proximity are landmarks, not
executed branches. Native values can be uninitialized. Heap bytes are bounded observations,
not a complete memory model. Unknown pointer targets and reused-address ambiguity stay unknown.
