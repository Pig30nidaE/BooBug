import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildProjectIndex, projectFileByPath, symbolAtCursor, symbolByRoom } from './project.ts';
import { createStore, initialWorkspace } from './store.ts';
import { createSessionActions } from './session-actions.ts';

test('buildProjectIndex indexes all .c files in an opened folder and disambiguates duplicate names', () => {
  const store = createStore(initialWorkspace());
  const actions = createSessionActions(store);
  actions.addFolder(
    {
      name: 'demo',
      access: 'readwrite',
      notice: null,
      entries: [
        {
          path: 'main.c',
          text: 'int helper() {\n  return 1;\n}\nint main() {\n  return helper();\n}\n',
        },
        {
          path: 'agents.c',
          text: 'static int helper() {\n  return 2;\n}\nint agent_run() {\n  return helper();\n}\n',
        },
        { path: 'defs.h', text: 'int agent_run(void);\n' },
      ],
    },
    null,
  );
  const state = store.getState();
  const mainFile = state.files.find((f) => f.name === 'main.c')!;
  const agentsFile = state.files.find((f) => f.name === 'agents.c')!;

  const index = buildProjectIndex(state, agentsFile);
  assert.equal(index.name, 'demo');
  assert.equal(index.isFolder, true);
  assert.equal(index.entryFileId, mainFile.id);
  assert.deepEqual(index.rooms, ['main.c:helper', 'main', 'agents.c:helper', 'agent_run']);

  assert.equal(symbolAtCursor(index, agentsFile.id, 1)?.room, 'agents.c:helper');
  assert.equal(symbolAtCursor(index, agentsFile.id, 5)?.room, 'agent_run');
  assert.equal(symbolByRoom(index, 'agent_run')?.fileId, agentsFile.id);
  assert.equal(symbolByRoom(index, 'main')?.fileId, mainFile.id);
  assert.equal(projectFileByPath(state, mainFile, 'agents.c')?.id, agentsFile.id);
});
