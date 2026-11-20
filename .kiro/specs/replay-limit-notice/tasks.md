# Replay limit notice · planned work

- [ ] 1. Store and publish the per-recording limit flag with the existing model. Cover reset and webview resync. (R1, R2)
- [ ] 2. Render the persistent text beside the event count in both layouts. (R1, R2)
- [ ] 3. Drive a long C loop past the cap in the packaged app. Scrub to the last event, change layout, reopen the map and continue from a later live breakpoint. Verify the sentinel adds no event. (R1–R3)
- [ ] 4. Run the short Lantern sample next. Verify the notice clears and its worker breakpoint and replay still work. (R2, R3)
