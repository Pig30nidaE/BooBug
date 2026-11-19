const vscode = require('vscode');

function workspaceLayout(context, getPanel, openSource, restoreSource) {
  const { workspace, window, commands, ViewColumn } = vscode;
  const config = () => workspace.getConfiguration('boobug');
  const value = () => config().get('layout', 'code');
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
  const source = () => openSource(lastFile);
  function post() {
    getPanel()?.webview.postMessage({
      type: 'layout',
      value: value(),
      choose:
        !context.globalState.get('layoutChosen') &&
        !config().inspect('layout')?.globalValue &&
        !config().inspect('layout')?.workspaceValue,
      split: context.workspaceState.get('arcane.split', 60),
      font: context.globalState.get('arcane.font', 13),
      motion: context.globalState.get('arcane.motion', false),
    });
  }
  async function applyNow() {
    const panel = getPanel();
    if (!panel) return;
    const mode = value();
    if (mode === lastMode) return post();
    if (custom()) {
      panel.reveal(panel.viewColumn, false);
      if (window.tabGroups.all.length > 1) {
        await commands.executeCommand(
          'workbench.action.maximizeEditorHideSidebar',
        );
        maximized = true;
      }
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
      await context.globalState.update('layoutChosen', true);
      if (mode === value()) post();
      else
        await config().update(
          'layout',
          mode,
          config().inspect('layout')?.workspaceValue !== undefined
            ? vscode.ConfigurationTarget.Workspace
            : vscode.ConfigurationTarget.Global,
        );
    },
    dispose() {},
  };
}
module.exports = { workspaceLayout };
