import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildProjectIndex, projectFileByPath, symbolAtCursor, symbolByRoom } from './project.ts';
import { createStore, initialWorkspace } from './store.ts';
import { createSessionActions } from './session-actions.ts';

test('buildProjectIndex indexes all .c files in an opened folder and disambiguates duplicate names', () => {
  const store = createStore(initialWorkspace());
  const actions = createSessionActions(store);
  actions.openProject(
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

test('symbolAtCursor returns null on global variable declarations outside function bodies', () => {
  const store = createStore(initialWorkspace());
  const actions = createSessionActions(store);
  actions.openProject(
    {
      name: 'guard-test',
      access: 'readwrite',
      notice: null,
      entries: [
        {
          path: 'guard.c',
          text: [
            '#include <stddef.h>',
            'static const char *guard_default[] = {',
            '  "rm -rf", "sudo ", NULL',
            '};',
            '',
            'int first_fn() {',
            '  return 1;',
            '}',
            '',
            'static int between_global = 42;',
            '',
            'int main() {',
            '  return first_fn();',
            '}',
            '',
          ].join('\n'),
        },
      ],
    },
    null,
  );
  const state = store.getState();
  const guardFile = state.files.find((f) => f.name === 'guard.c')!;
  const index = buildProjectIndex(state, guardFile);

  // Global array above first function -> null
  assert.equal(symbolAtCursor(index, guardFile.id, 2), null);
  assert.equal(symbolAtCursor(index, guardFile.id, 3), null);
  // Inside first_fn (lines 6..8)
  assert.equal(symbolAtCursor(index, guardFile.id, 6)?.room, 'first_fn');
  assert.equal(symbolAtCursor(index, guardFile.id, 7)?.room, 'first_fn');
  // Global variable between functions (line 10) -> null
  assert.equal(symbolAtCursor(index, guardFile.id, 10), null);
  // Inside main (lines 12..14)
  assert.equal(symbolAtCursor(index, guardFile.id, 13)?.room, 'main');
});


test('initial room order follows known calls and ignores calls in comments and strings', async () => {
  const { orderProjectRooms } = await import('./manor-rooms.ts');
  const store = createStore(initialWorkspace());
  createSessionActions(store).openProject({ name: 'routes', access: 'readwrite', notice: null,
    entries: [{ path: 'main.c', text: [
      'int ignored() { return 0; }', 'int leaf() { return 1; }',
      'int worker() { return leaf(); }',
      'int main() { /* ignored(); */ const char *label = "ignored()"; return worker(); }',
    ].join('\n') }] }, null);
  const state = store.getState();
  const file = state.files.find(file => file.name === 'main.c')!;
  const project = buildProjectIndex(state, file);
  assert.deepEqual(orderProjectRooms(project, state.files), ['main', 'worker', 'leaf', 'ignored']);
});


test('same-named runtime frames map to their file rooms without mutating execution state', async () => {
  const { manorPresentation } = await import('./manor-rooms.ts');
  const { nativeSession } = await import('./native/to-session.ts');
  const { describeExecutionBeat } = await import('./manor-execution.ts');
  const store = createStore(initialWorkspace());
  createSessionActions(store).openProject({ name: 'twins', access: 'readwrite', notice: null,
    entries: ['a', 'b'].map(name => ({ path: name + '.c', text: 'int helper() { return 1; }' })),
  }, null);
  const state = store.getState();
  const project = buildProjectIndex(state, state.files.find(file => file.name === 'a.c')!);
  const frames = ['a', 'b'].map(name => ({ fn: 'helper', file: name + '.c', line: 1, vars: {} }));
  const session = nativeSession('int main(void) { return 0; }', 'main.c', {
    ok: true, ms: 1, warnings: [], steps: [
      { frames: [frames[0]], heap: [], output: '' },
      { frames, heap: [], output: '' },
    ], end: { status: 'terminated', exitCode: 0, message: null, line: null },
  });
  const beat = describeExecutionBeat(session.log[0], session.log[1], session.program);
  const shown = manorPresentation(project, session.log[1], beat);
  assert.deepEqual(shown.snapshot.frames.map(frame => frame.fn), ['a.c:helper', 'b.c:helper']);
  assert.equal(shown.beat?.fromRoom, 'a.c:helper');
  assert.equal(shown.beat?.toRoom, 'b.c:helper');
  assert.deepEqual(session.log[1].frames.map(frame => frame.fn), ['helper', 'helper']);
});
test('an opened example is a one-file project whose rooms come from that file', () => {
  const source = 'int helper() {\n  return 1;\n}\nint main() {\n  return helper();\n}\n';
  const store = createStore(initialWorkspace([{ name: 'one.c', text: source }]));
  const state = store.getState();
  const file = state.files[0];
  const index = buildProjectIndex(state, file);
  assert.equal(index.isFolder, false);
  assert.equal(index.entryFileId, file.id);
  assert.deepEqual(index.symbols.map((s) => s.fileId), [file.id, file.id]);
  assert.deepEqual(index.rooms, ['helper', 'main']);
});
