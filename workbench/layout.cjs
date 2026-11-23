const vscode = require('vscode');

const inspectorSections = ['variables', 'stack', 'threads', 'breakpoints', 'output'];

function workspaceLayout(context, getPanel, openSource, restoreSource) {
  const { workspace, window, commands, ViewColumn } = vscode;
  const config = () => workspace.getConfiguration('boobug');
  const value = () => config().get('layout', 'dungeon');
  const custom = () => value() === 'dungeon';
  let lastFile = window.activeTextEditor,
    lastMode,
    transition = Promise.resolve();
  let enteredZen = false,
    maximized = false;
  context.subscriptions.push(
    window.onDidChangeActiveTextEditor((editor) => {
      if (editor?.document.uri.scheme === 'file') lastFile = editor;
    }),
  );
  const source = () => openSource(lastFile, lastMode === 'code');
  function snapshot() {
    return {
      type: 'layout',
      value: value(),
      choose:
        !context.globalState.get('layoutChosen') &&
        !config().inspect('layout')?.globalValue &&
        !config().inspect('layout')?.workspaceValue,
      split: context.workspaceState.get('arcane.split', 60),
      font: context.globalState.get('arcane.font', 13),
      motion: context.globalState.get('arcane.motion', false),
      inspector: context.workspaceState.get('arcane.inspector'),
      sections: Object.fromEntries(inspectorSections.map(section => [
        section, context.workspaceState.get('arcane.inspector.' + section, section === 'variables'),
      ])),
    };
  }
  function post() {
    return getPanel()?.webview.postMessage(snapshot());
  }
  async function applyNow() {
    const panel = getPanel();
    if (!panel) return;
    const mode = value();
    if (mode === lastMode) return post();
    if (custom()) {
      panel.reveal(panel.viewColumn, false);
      await commands.executeCommand('workbench.action.maximizeEditorHideSidebar');
      maximized = window.tabGroups.all.length > 1;
      await commands.executeCommand('workbench.action.exitZenMode');
      await commands.executeCommand('workbench.action.toggleZenMode');
      enteredZen = true;
      await source();
    } else if (lastMode === 'dungeon') {
      await commands.executeCommand('workbench.action.exitZenMode');
      enteredZen = false;
      if (maximized) {
        panel.reveal(panel.viewColumn, false);
        await commands.executeCommand(
          'workbench.action.toggleMaximizeEditorGroup',
        );
        maximized = false;
      }
      await restoreSource();
      // Custom startup can use the only editor group. Once a native document
      // occupies it, place the existing panel alongside that document.
      if (panel.viewColumn === ViewColumn.One && window.activeTextEditor)
        panel.reveal(ViewColumn.Two, true);
      await commands.executeCommand(
        vscode.debug.activeDebugSession
          ? 'workbench.view.debug'
          : 'workbench.view.explorer',
      );
    }
    lastMode = mode;
    post();
  }
  function apply() {
    transition = transition.catch(() => {}).then(applyNow);
    return transition;
  }
  async function preference(key, value) {
    if (inspectorSections.includes(key) && typeof value === 'boolean') {
      const setting = 'arcane.inspector.' + key;
      if (context.workspaceState.get(setting, key === 'variables') !== value)
        await context.workspaceState.update(setting, value);
      return;
    }
    if (key === 'inspector' && typeof value === 'boolean')
      return context.workspaceState.update('arcane.inspector', value);
    if (key === 'split' && Number.isFinite(value) && value >= 35 && value <= 75)
      return context.workspaceState.update('arcane.split', value);
    if (
      (key === 'font' &&
        Number.isInteger(value) &&
        value >= 11 &&
        value <= 20) ||
      (key === 'motion' && typeof value === 'boolean')
    )
      return context.globalState.update('arcane.' + key, value);
  }
  async function closed() {
    if (enteredZen)
      await commands.executeCommand('workbench.action.exitZenMode');
    enteredZen = false;
    lastMode = undefined;
    maximized = false;
  }
  return {
    // Earlier versions recorded a first-run Code choice using only this flag.
    async migrate() {
      if (context.globalState.get('arcane.layoutMigrated')) return;
      const setting = config().inspect('layout');
      if (context.globalState.get('layoutChosen') && setting?.globalValue === undefined &&
          setting?.workspaceValue === undefined)
        await config().update('layout', 'code', vscode.ConfigurationTarget.Global);
      // A workspace override can mask the old implicit choice in other windows.
      if (setting?.workspaceValue === undefined || setting?.globalValue !== undefined)
        await context.globalState.update('arcane.layoutMigrated', true);
    },
    snapshot,
    apply,
    post,
    custom,
    source,
    async showPausedWorld() {
      const panel = getPanel();
      if (!panel || lastMode !== 'dungeon' || !custom()) return;
      panel.reveal(panel.viewColumn, false);
      await commands.executeCommand('workbench.action.maximizeEditorHideSidebar');
    },
    preference,
    closed,
    codeColumn: () => ViewColumn.One,
    async choose(mode) {
      if (!['code', 'dungeon'].includes(mode)) return;
      await config().update(
        'layout', mode,
        config().inspect('layout')?.workspaceValue !== undefined
          ? vscode.ConfigurationTarget.Workspace
          : vscode.ConfigurationTarget.Global,
      );
      await context.globalState.update('arcane.layoutMigrated', true);
      await context.globalState.update('layoutChosen', true);
      await apply();
    },
    dispose() {},
  };
}
module.exports = { workspaceLayout };
