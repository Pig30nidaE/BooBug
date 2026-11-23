# How we built BooBug with Kiro Crew

The team used Kiro Crew to turn debugger observations into map behavior. A developer reported that stopping inside Lantern’s pthread worker exposed the native editor over the dungeon. The agent reproduced the issue in the packaged app, kept focus in the custom editor on a stop, then exercised Step Over and Continue on the stopped thread. The same check opened the native debugger in VS Code Style. See [the fix and regression test](../scripts/workbench-acceptance.cjs) and commit `834c600`.

The team asked for distinct Halloween landmarks so functions would be easier to recognize. The art source defines the sprites. The [exporter](../art/render.mjs) sends the project to Pixelbolt’s local MCP server using `pixel_validate` and passes the returned revision to `pixel_render`. The [159-frame atlas](../media/lantern-crypt.atlas.json) lets the map reuse that artwork offline. Commits `44ef02d` and `496eff2` record the original dungeon and its subsequent art and replay changes.

These are examples of developer–agent collaboration. The records cited here do not identify individual subagent assignments. Git separately records the team’s live-sync Spec and hook definitions on the main branch (`2a60fb8`, `6cace37`).

The steering documents in this branch describe the shipped desktop implementation. The [replay limit Spec](specs/replay-limit-notice/requirements.md) was written during submission preparation for future work.
