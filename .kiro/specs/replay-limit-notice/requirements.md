# Show when a recording ends early

As a C programmer replaying a long run, I want to know whether the last recorded event was also the end of execution.

1. **R1** When the native trace emits its `limit` marker, the dungeon shall display “Trace limit reached” beside the event count in both layouts.
2. **R2** While viewing that run, the notice shall persist across scrubbing, layout changes and reopening the map. A new run shall start with the notice cleared.
3. **R3** The marker shall add zero timeline events. Existing real debugger captures shall remain inspectable. Reaching the end of the trace shall leave live debugging available.
