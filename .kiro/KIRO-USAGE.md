# How we built BooBug with Kiro Crew

The team used Kiro Crew to turn debugger observations into map behavior. A developer reported that stopping inside Lantern’s pthread worker exposed the native editor over the dungeon. The agent reproduced the issue in the packaged app, kept focus in the custom editor on a stop, then exercised Step Over and Continue on the stopped thread. The same check opened the native debugger in VS Code Style. See [the historical regression test](https://github.com/Pig30nidaE/BooBug/blob/834c600/scripts/workbench-acceptance.cjs) and commit `834c600`.

The team asked for distinct Halloween landmarks so functions would be easier to recognize. The art source defines the sprites. The [historical exporter](https://github.com/Pig30nidaE/BooBug/blob/496eff2/art/render.mjs) sends the project to Pixelbolt’s local MCP server using `pixel_validate` and passes the returned revision to `pixel_render`. The [historical 159-frame atlas](https://github.com/Pig30nidaE/BooBug/blob/496eff2/media/lantern-crypt.atlas.json) lets the map reuse that artwork offline. Commits `44ef02d` and `496eff2` record the original dungeon and its subsequent art and replay changes.

These are examples of developer–agent collaboration. The records cited here do not identify individual subagent assignments. Git separately records the team’s live-sync Spec and hook definitions on the main branch (`2a60fb8`, `6cace37`).

The paragraphs above record earlier desktop work. The app now runs in a browser. Current design and verification are in [manor-readability](specs/manor-readability/design.md). Superseded desktop specifications and assets remain in Git history, not in the current working tree.
