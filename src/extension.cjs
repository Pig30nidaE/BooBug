const vscode = require('vscode');
const path = require('node:path');
const fs = require('node:fs/promises');
const crypto = require('node:crypto');
const { analyze } = require('./analyze.cjs');
const { trace, openDebugger } = require('./run.cjs');
const atlas = require('../media/lantern-crypt.atlas.json');

function activate(context) {
  let panel,
    doc,
    model,
    selected,
    run,
    timer,
    generation = 0;
  const editRequests = new vscode.EventEmitter();
  const post = (msg) => panel?.webview.postMessage(msg);
  function sourceRange(room) {
    return new vscode.Range(
      room.start - 1,
      room.startColumn,
      room.end - 1,
      room.endColumn,
    );
  }
  function selection() {
    const room = model?.rooms.find((r) => r.name === selected);
    if (!doc || !room || model.version !== doc.version) return;
    const range = sourceRange(room);
    return {
      uri: doc.uri.toString(),
      version: doc.version,
      fn: room.name,
      range: [
        range.start.line,
        range.start.character,
        range.end.line,
        range.end.character,
      ],
      source: doc.getText(range),
    };
  }
  async function refresh() {
    const sourceDoc = doc,
      version = doc.version,
      source = doc.getText();
    const data = await analyze(source);
    if (doc !== sourceDoc || doc.version !== version || !panel) return;
    model = { ...data, version, filename: path.basename(doc.fileName) };
    if (!model.rooms.some((r) => r.name === selected))
      selected = model.rooms[0]?.name;
    await post({ type: 'map', model, selected });
  }
  async function locate(fn, requestedLine) {
    const room = model?.rooms.find((r) => r.name === fn);
    if (!room || model.version !== doc.version) return;
    selected = fn;
    const line =
      Number.isInteger(requestedLine) &&
      requestedLine >= room.start &&
      requestedLine <= room.end
        ? requestedLine
        : room.start;
    const editor = await vscode.window.showTextDocument(doc, {
      viewColumn: vscode.ViewColumn.One,
      preserveFocus: true,
      preview: false,
    });
    editor.selection = new vscode.Selection(
      line - 1,
      0,
      line - 1,
      doc.lineAt(line - 1).text.length,
    );
    editor.revealRange(
      editor.selection,
      vscode.TextEditorRevealType.InCenterIfOutsideViewport,
    );
    await post({ type: 'selected', name: fn });
  }
  function invalidate() {
    ++generation;
    run?.abort();
    run = undefined;
    model = undefined;
    clearTimeout(timer);
    post({ type: 'reset' });
  }
  async function execute() {
    if (run || !doc || !model || model.version !== doc.version) return;
    if (!vscode.workspace.isTrusted)
      throw Error('Trust this workspace to execute local C code.');
    const id = ++generation;
    const controller = new AbortController();
    run = controller;
    await post({ type: 'begin' });
    try {
      await trace({
        source: doc.getText(),
        filename: doc.fileName,
        signal: controller.signal,
        onMessage: (msg) => {
          if (id === generation) post(msg);
        },
      });
    } catch (e) {
      if (id === generation) await post({ type: 'failure', text: e.message });
    } finally {
      if (id === generation) run = undefined;
    }
  }
  async function handle(msg) {
    if (msg.type === 'ready') {
      await post({ type: 'atlas', atlas });
      await refresh();
    }
    if (msg.type === 'locate') await locate(msg.fn, msg.line);
    if (msg.type === 'run') await execute();
    if (msg.type === 'stop') run?.abort();
    if (msg.type === 'debug') {
      if (!vscode.workspace.isTrusted)
        throw Error('Trust this workspace to open LLDB.');
      const build = await openDebugger(doc.getText(), doc.fileName);
      const terminal = vscode.window.createTerminal({
        name: 'BooBug · LLDB',
        cwd: path.dirname(doc.fileName),
        shellPath: 'lldb',
        shellArgs: [
          '--no-lldbinit',
          build.binary,
          '-o',
          'breakpoint set --name main',
        ],
      });
      const close = vscode.window.onDidCloseTerminal((t) => {
        if (t === terminal) {
          close.dispose();
          build.clean();
        }
      });
      terminal.show();
    }
    if (msg.type === 'handoff') {
      const packet = selection();
      if (!packet) return;
      editRequests.fire(packet);
      await vscode.env.clipboard.writeText(JSON.stringify(packet, null, 2));
      await post({ type: 'copied' });
    }
  }
  async function open(sourceDoc) {
    if (
      !sourceDoc ||
      sourceDoc.languageId !== 'c' ||
      sourceDoc.uri.scheme !== 'file'
    ) {
      vscode.window.showInformationMessage(
        'Open a local C file or run “BooBug: Open three-worker demo”.',
      );
      return;
    }
    if (doc !== sourceDoc) {
      invalidate();
      doc = sourceDoc;
    }
    if (panel) {
      panel.reveal(vscode.ViewColumn.Two, true);
      await refresh();
      return;
    }
    const media = vscode.Uri.joinPath(context.extensionUri, 'media');
    panel = vscode.window.createWebviewPanel(
      'boobug.dungeon',
      'BooBug · Dungeon',
      vscode.ViewColumn.Two,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [media],
      },
    );
    panel.onDidDispose(() => {
      panel = undefined;
      invalidate();
    });
    panel.webview.onDidReceiveMessage((msg) =>
      handle(msg).catch((error) =>
        post({ type: 'failure', text: error.message }),
      ),
    );
    const web = panel.webview;
    let html = await fs.readFile(
      vscode.Uri.joinPath(media, 'world.html').fsPath,
      'utf8',
    );
    for (const file of ['map.js', 'world.js', 'world.css', 'lantern-crypt.png'])
      html = html.replaceAll(
        '{{' + file + '}}',
        web.asWebviewUri(vscode.Uri.joinPath(media, file)).toString(),
      );
    web.html = html
      .replaceAll('{{policy}}', web.cspSource)
      .replaceAll('{{nonce}}', crypto.randomBytes(16).toString('hex'));
  }
  async function demo() {
    const file = vscode.Uri.joinPath(
      context.extensionUri,
      'examples',
      'lantern.c',
    );
    const d = await vscode.workspace.openTextDocument(file);
    await vscode.window.showTextDocument(d, {
      viewColumn: vscode.ViewColumn.One,
      preview: false,
    });
    await open(d);
  }
  context.subscriptions.push(
    editRequests,
    vscode.commands.registerCommand('boobug.open', () =>
      open(vscode.window.activeTextEditor?.document),
    ),
    vscode.commands.registerCommand('boobug.demo', demo),
    vscode.workspace.onDidChangeTextDocument((e) => {
      if (!panel || e.document !== doc || !e.contentChanges.length) return;
      invalidate();
      timer = setTimeout(
        () =>
          refresh().catch((error) =>
            post({ type: 'failure', text: error.message }),
          ),
        150,
      );
    }),
    {
      dispose() {
        invalidate();
        panel?.dispose();
      },
    },
  );
  const active = vscode.window.activeTextEditor?.document;
  if (
    context.extensionMode === vscode.ExtensionMode.Development &&
    active?.fileName ===
      path.join(context.extensionPath, 'examples', 'lantern.c')
  )
    open(active);
  return {
    onDidRequestEdit: editRequests.event,
    getSelection: selection,
    async applyRoomEdit({ uri, version, fn, source }, replacement) {
      if (
        !vscode.workspace.isTrusted ||
        !doc ||
        typeof replacement !== 'string' ||
        uri !== doc.uri.toString() ||
        doc.version !== version ||
        model?.version !== version
      )
        return false;
      const room = model.rooms.find((r) => r.name === fn);
      if (!room || doc.getText(sourceRange(room)) !== source) return false;
      const edit = new vscode.WorkspaceEdit();
      edit.replace(doc.uri, sourceRange(room), replacement);
      return vscode.workspace.applyEdit(edit);
    },
  };
}
module.exports = { activate };
