const vscode = require('vscode');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { discover, symbolKey } = require('../src/project.cjs');
const { compile } = require('../src/build.cjs');
const { checkLeaks } = require('../src/leaks.cjs');
const { planMapEdit, planNewFile } = require('../src/map-edit.cjs');
const { world } = require('./model.cjs');
const { Trace } = require('./trace.cjs');
const { workspaceLayout } = require('./layout.cjs');
const { sourceHost } = require('./source-host.cjs');

function programArguments(text) {
  const args = [];
  let word = '', quote = '', started = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (!quote && /\s/.test(ch)) {
      if (started) args.push(word);
      word = '';
      started = false;
      continue;
    }
    started = true;
    if (quote && ch === quote) quote = '';
    else if (!quote && (ch === '"' || ch === "'")) quote = ch;
    else if (ch === '\\' && quote !== "'" && (!quote || ['"', '\\'].includes(text[i + 1]))) {
      if (++i === text.length) throw Error('Program arguments end with an unfinished escape.');
      word += text[i];
    } else word += ch;
  }
  if (quote) throw Error('Close the quote in Program arguments.');
  if (started) args.push(word);
  return args;
}

function activate(context) {
  const { window, workspace, commands, debug, Uri } = vscode;
  const out = window.createOutputChannel('BooBug');
  const editRequests = new vscode.EventEmitter();
  const keep = (...items) => context.subscriptions.push(...items);
  const tint = (color, edge) =>
    window.createTextEditorDecorationType({
      isWholeLine: true,
      backgroundColor: color,
      borderWidth: '0 0 0 2px',
      borderStyle: 'solid',
      borderColor: edge,
    });
  const marks = {
    live: tint('#4099ed29', '#75beff'),
    paused: tint('#e2bd7226', '#e2bd72'),
    replay: tint('#bc8fdd2e', '#bb96d9'),
    last: tint('#bc8fdd2e', '#bb96d9'),
  };
  const red = window.createTextEditorDecorationType({
    isWholeLine: true,
    backgroundColor: '#d658531e',
  });
  keep(out, editRequests, red, ...Object.values(marks));
  let panel,
    project,
    revision = '',
    rooms = [],
    selected,
    location,
    sequence = 0,
    timer,
    active,
    prepared,
    scan,
    pendingEdit;
  let state = 'ready',
    events = [],
    autoFollow = true,
    lastObserved,
    stopEpoch = 0;
  let captures = [],
    run = 0,
    selectedObject;
  let argumentText = '';
  let browsingRoot;
  const browsing = new Map(), folders = new Map();
  const layout = workspaceLayout(context, () => panel, (editor) => {
    if (source.inProject(editor?.document) || source.has(editor?.document)) return source.open(editor.document.uri, {
      line: editor.selection.active.line + 1, column: editor.selection.active.character + 1,
    });
    const room = rooms.find(r => r.label === 'main') || rooms[0];
    if (room) return source.open(Uri.file(room.file), { line: room.start, column: 1 });
  }, () => source.native(vscode.ViewColumn.One));
  keep(layout);
  const post = (msg) => panel?.webview.postMessage(msg);
  const source = sourceHost(post, rootFolder, async (file, line) => {
    await selectAnalysisFile(file);
    const room = rooms.find(r => !r.scope && r.file === file && r.start <= line && line <= r.end);
    if (room && room.name !== selected) {
      selected = room.name;
      post({ type: 'selection', fn: selected });
    }
  }, (doc) => project?.files.includes(doc.fileName));
  let consoleText = '';
  function output(text) {
    consoleText = (consoleText + text).slice(-32000);
    post({ type: 'output', text: consoleText });
  }
  const fail = (err) => {
    out.appendLine(String(err.stack || err));
    window.showErrorMessage(String(err.message || err));
  };
  const gate =
    (fn) =>
    (...args) =>
      Promise.resolve()
        .then(() => fn(...args))
        .catch(fail);
  const getRoom = (id) => rooms.find((r) => r.name === id);
  const docAt = (file) =>
    workspace.textDocuments.find(
      (d) => d.uri.scheme === 'file' && d.uri.fsPath === file,
    );
  const contents = (file) =>
    docAt(file)?.getText() ?? fs.readFile(file, 'utf8');
  let chosenSources,
    standaloneFile,
    preparing = false;
  function rootFolder() {
    const folder =
      workspace.getWorkspaceFolder(
        window.activeTextEditor?.document.uri || Uri.file('/'),
      ) || workspace.workspaceFolders?.[0];
    if (folder) return folder.uri.fsPath;
    const file = window.activeTextEditor?.document.uri;
    if (file?.scheme === 'file' && /\.[ch]$/.test(file.fsPath))
      return path.dirname(file.fsPath);
    return project?.root;
  }
  async function selectAnalysisFile(file) {
    if (typeof file !== 'string' || !file.endsWith('.c')) return;
    const next = workspace.getWorkspaceFolder(Uri.file(file)) ? undefined : file;
    if (next === standaloneFile) return;
    standaloneFile = next;
    chosenSources = undefined;
    clearTimeout(timer);
    scan?.abort();
    if (active) await debug.stopDebugging(active.session);
    await refresh();
    consoleText = '';
    output('');
    setState('ready');
  }
  function paint() {
    for (const editor of window.visibleTextEditors) {
      const file = editor.document.uri.fsPath;
      const rows = debug.breakpoints
        .filter((b) => b.enabled && b.location?.uri.fsPath === file)
        .map((b) => {
          const row = active?.verified
            ?.get(file)
            ?.get(b.location.range.start.line + 1);
          return row > 0 && row <= editor.document.lineCount
            ? editor.document.lineAt(row - 1).range
            : b.location.range;
        });
      editor.setDecorations(red, rows);
      for (const [mode, mark] of Object.entries(marks)) {
        const line = location?.line - 1;
        editor.setDecorations(
          mark,
          location?.mode === mode &&
            location.file === file &&
            line >= 0 &&
            line < editor.document.lineCount
            ? [editor.document.lineAt(line).range]
            : [],
        );
      }
    }
  }
  async function locate(room, line = room.start, focus = false) {
    if (layout.custom() && panel) return source.open(Uri.file(room.file), { line, column: 1 }, focus);
    const doc = await workspace.openTextDocument(Uri.file(room.file));
    const row = Math.max(0, Math.min(line - 1, doc.lineCount - 1));
    const editor = await window.showTextDocument(doc, {
      viewColumn: layout.codeColumn(),
      preserveFocus: !focus,
      preview: false,
    });
    editor.selection = new vscode.Selection(row, 0, row, 0);
    editor.revealRange(
      doc.lineAt(row).range,
      vscode.TextEditorRevealType.InCenterIfOutsideViewport,
    );
    paint();
  }
  function mark(event, mode) {
    const room = getRoom(event?.fn);
    location =
      room && event.line >= room.start && event.line <= room.end
        ? { ...event, mode }
        : null;
    paint();
    post({ type: 'location', location });
    if (!location || !autoFollow || mode === 'last') return;
    if (layout.custom()) {
      source.open(Uri.file(room.file), { line: event.line, column: 1 }).catch(fail);
      return;
    }
    const editor = window.visibleTextEditors.find(
      (e) => e.document.uri.fsPath === room.file,
    );
    if (editor && event.line <= editor.document.lineCount)
      editor.revealRange(
        editor.document.lineAt(event.line - 1).range,
        vscode.TextEditorRevealType.InCenterIfOutsideViewport,
      );
    else if (mode === 'live' || mode === 'replay') {
      // Avoid displaying an older asynchronously opened file after the thread moved.
      const expected = location;
      workspace
        .openTextDocument(Uri.file(room.file))
        .then(async (d) => {
          if (location !== expected || !autoFollow) return;
          const e = await window.showTextDocument(d, {
            viewColumn: layout.codeColumn(),
            preserveFocus: true,
            preview: true,
          });
          if (location === expected && event.line <= d.lineCount)
            e.revealRange(
              d.lineAt(event.line - 1).range,
              vscode.TextEditorRevealType.InCenterIfOutsideViewport,
            );
          paint();
        })
        .catch((err) => out.appendLine(err.message));
    }
  }
  function breakpoints() {
    return debug.breakpoints
      .filter((b) => b.enabled && b.location)
      .map((b) => ({
        file: b.location.uri.fsPath,
        line: b.location.range.start.line + 1,
      }));
  }
  function sync() {
    post({
      type: 'model',
      root: rootFolder(),
      sourceFile: standaloneFile,
      rooms,
      revision,
      selected,
      breakpoints: breakpoints(),
      events,
      captures,
      run,
      state,
      location,
    });
  }
  async function refresh(configured) {
    const single = standaloneFile ||
      (!workspace.workspaceFolders?.length && window.activeTextEditor?.document.fileName);
    const root = single?.endsWith?.('.c') ? path.dirname(single) : rootFolder();
    if (!root) return;
    const token = ++sequence;
    const requested =
      configured ||
      chosenSources ||
      workspace.getConfiguration('boobug', Uri.file(root)).get('sources');
    const next = await discover(
      root,
      single?.endsWith?.('.c')
        ? [single]
        : requested?.length ? requested : undefined,
    );
    const text = new Map(
      await Promise.all(next.files.map(async (f) => [f, await contents(f)])),
    );
    const digest = crypto.createHash('sha256');
    for (const [f, s] of text)
      digest.update(f).update('\0').update(s).update('\0');
    const hash = digest.digest('hex');
    if (token !== sequence) return;
    if (hash === revision) {
      project = next;
      return;
    }
    const model = await world(next, (file) => text.get(file));
    if (token !== sequence) return;
    if (active && active.revision !== hash) {
      debug.stopDebugging(active.session);
      post({
        type: 'notice',
        text: 'Source changed. Restart Debug to rebuild.',
      });
    }
    project = next;
    revision = hash;
    rooms = model;
    selectedObject = null;
    captures = [];
    run++;
    events = [];
    lastObserved = null;
    location = null;
    pendingEdit = null;
    if (!getRoom(selected)) selected = rooms[0]?.name;
    paint();
    sync();
  }
  function setState(value) {
    state = value;
    post({ type: 'state', state });
  }
  function trace(message) {
    if (message.type === 'limit') {
      out.appendLine('Recording reached 20,000 events.');
      return;
    }
    events.push(...message.events);
    post(message);
    const event = message.events.findLast(
      (e) =>
        e.returnTo?.line ||
        (e.line && !['exit', 'thread-exit'].includes(e.kind)),
    );
    if (event) {
      lastObserved = event.returnTo?.line
        ? { ...event, ...event.returnTo }
        : event;
      if (state === 'running') mark(lastObserved, 'live');
    }
  }
  function packet() {
    const r = getRoom(selected);
    if (!r || r.scope) return;
    const doc = docAt(r.file);
    if (!doc) return;
    const range = new vscode.Range(
      r.start - 1,
      r.startColumn,
      r.end - 1,
      r.endColumn,
    );
    return {
      file: r.file,
      element: selectedObject?.fn === r.name ? selectedObject : undefined,
      revision,
      node: r.name,
      fn: r.label,
      range: {
        startLineNumber: r.start,
        startColumn: r.startColumn + 1,
        endLineNumber: r.end,
        endColumn: r.endColumn + 1,
      },
      source: doc.getText(range),
    };
  }
  async function propose(p, replacement) {
    if (
      !p ||
      typeof replacement !== 'string' ||
      p.revision !== revision ||
      p.node !== selected
    )
      return false;
    const r = getRoom(selected),
      doc = await workspace.openTextDocument(Uri.file(r.file));
    const range = new vscode.Range(
      r.start - 1,
      r.startColumn,
      r.end - 1,
      r.endColumn,
    );
    if (doc.getText(range) !== p.source || doc.uri.fsPath !== p.file)
      return false;
    if (
      (await window.showInformationMessage(
        'Apply proposed change to ' + r.label + '()?',
        { modal: true },
        'Apply',
      )) !== 'Apply'
    )
      return false;
    if (
      p.revision !== revision ||
      doc.getText(range) !== p.source ||
      selected !== p.node
    )
      return false;
    const edit = new vscode.WorkspaceEdit();
    edit.replace(doc.uri, range, replacement);
    return workspace.applyEdit(edit);
  }
  // Map edit -> one WorkspaceEdit on the VS Code document (contracts/map-edit.d.ts).
  async function mapEdit(m) {
    const edit = m.edit;
    if (!edit || m.revision !== revision)
      return post({ type: 'notice', text: 'The map changed. Try again.' });
    if (edit.kind === 'addFile') return addFile(edit);
    const r = getRoom(edit.kind === 'addRoom' ? edit.after : edit.room);
    if (!r || r.scope)
      return post({ type: 'notice', text: 'Pick a function room first.' });
    let fileEdit;
    if (edit.kind === 'addRoom') {
      const name =
        typeof edit.name === 'string' && edit.name
          ? edit.name
          : await window.showInputBox({
              prompt: 'New room (function) after ' + r.label + '()',
              validateInput: (v) =>
                /^[A-Za-z_][A-Za-z0-9_]*$/.test(v.trim()) ? null : 'Use a C identifier.',
            });
      if (!name) return;
      fileEdit = { kind: 'addRoom', after: r.label, name: name.trim() };
    } else if (edit.kind === 'removeRoom') {
      fileEdit = { kind: 'removeRoom', fn: r.label };
    } else if (edit.kind === 'addStatement') {
      const text =
        typeof edit.text === 'string' && edit.text
          ? edit.text
          : await window.showInputBox({
              prompt: 'Statement to add in ' + r.label + '()',
              placeHolder: 'free(p);',
            });
      if (!text) return;
      let at = edit.at;
      if (at !== 'start' && at !== 'end') {
        const pick = await window.showQuickPick(
          [
            { label: 'End of function', at: 'end' },
            { label: 'Start of function', at: 'start' },
          ],
          { placeHolder: 'Where in ' + r.label + '()?' },
        );
        if (!pick) return;
        at = pick.at;
      }
      fileEdit = { kind: 'addStatement', fn: r.label, text, at };
    } else return;
    const doc = await workspace.openTextDocument(Uri.file(r.file));
    const version = doc.version;
    const plan = await planMapEdit(doc.getText(), r.file, fileEdit);
    if (!plan.ok) return window.showWarningMessage(plan.reason);
    if (fileEdit.kind === 'removeRoom') {
      const detail = plan.callers.length
        ? 'Still called by ' + plan.callers.map((c) => c + '()').join(', ') + '.'
        : undefined;
      const answer = await window.showWarningMessage(
        'Remove ' + r.label + '() from ' + path.basename(r.file) + '?',
        { modal: true, detail },
        'Remove',
      );
      if (answer !== 'Remove') return;
    }
    if (doc.isClosed || doc.version !== version)
      return window.showWarningMessage('The file changed. Try again.');
    const change = new vscode.WorkspaceEdit();
    change.replace(
      doc.uri,
      new vscode.Range(doc.positionAt(plan.start), doc.positionAt(plan.end)),
      plan.text,
    );
    if (!(await workspace.applyEdit(change))) return;
    if (fileEdit.kind === 'addRoom') selected = symbolKey(r.file, fileEdit.name);
  }
  // New source file next to the chosen room's file (or in the project folder).
  async function addFile(edit) {
    const near = edit.near ? getRoom(edit.near) : undefined;
    const dir = near && !near.scope ? path.dirname(near.file) : rootFolder();
    if (!dir)
      return window.showWarningMessage('Open a folder first.');
    const input =
      typeof edit.name === 'string' && edit.name
        ? edit.name
        : await window.showInputBox({
            prompt: 'New C file in ' + path.basename(dir),
            placeHolder: 'util.c',
          });
    if (!input) return;
    const existing = await fs.readdir(dir).catch(() => []);
    const taken = new Set(rooms.filter((x) => !x.scope).map((x) => x.label));
    const plan = planNewFile(input, existing, taken);
    if (!plan.ok) return window.showWarningMessage(plan.reason);
    const uri = Uri.file(path.join(dir, plan.name));
    const change = new vscode.WorkspaceEdit();
    change.createFile(uri, { ignoreIfExists: false });
    if (plan.text) change.insert(uri, new vscode.Position(0, 0), plan.text);
    if (!(await workspace.applyEdit(change))) return;
    const doc = await workspace.openTextDocument(uri);
    await doc.save();
    await source.open(uri, { line: 1, column: 1 }, true);
    if (plan.room) selected = symbolKey(uri.fsPath, plan.room);
  }
  async function requestEdit(text) {
    const r = getRoom(selected);
    if (!r || r.scope) return;
    await locate(r);
    const p = packet();
    if (!p) return;
    const instruction = typeof text === 'string' ? text.trim() : await window.showInputBox({
      prompt: 'Change requested for ' + r.label + '()',
    });
    if (!instruction) return;
    pendingEdit = { ...p, instruction };
    editRequests.fire(pendingEdit);
    await vscode.env.clipboard.writeText(JSON.stringify(pendingEdit, null, 2));
    post({
      type: 'notice',
      text: 'Edit request copied. A local module can return a proposal.',
    });
  }
  async function chooseSample(name) {
    const samples = {
      get_next_line: 'get_next_line/main.c',
      lantern: 'lantern.c',
      haunted_dungeon: 'haunted_dungeon/haunted_dungeon.c',
    };
    if (!name)
      name = await window.showQuickPick(Object.keys(samples), {
        title: 'Open BooBug sample project',
      });
    if (!Object.hasOwn(samples, name)) return;
    const dest = path.join(context.globalStorageUri.fsPath, 'samples', name);
    await fs.mkdir(dest, { recursive: true });
    const file = path.join(context.extensionPath, 'examples', samples[name]);
    if (name === 'lantern')
      await fs.cp(file, path.join(dest, 'lantern.c'), { force: false });
    else
      await fs.cp(path.dirname(file), dest, { recursive: true, force: false });
    await commands.executeCommand('vscode.openFolder', Uri.file(dest), false);
  }
  async function showMap(configured) {
    if (rootFolder()) {
      try { await refresh(Array.isArray(configured) ? configured : undefined); }
      catch (e) { if (!e.message.startsWith('No C sources in ')) throw e; }
    }
    if (panel) {
      panel.reveal(panel.viewColumn, true);
      return;
    }
    const base = Uri.joinPath(context.extensionUri, 'workbench'),
      media = Uri.joinPath(context.extensionUri, 'media');
    panel = window.createWebviewPanel(
      'boobug.dungeon',
      'BooBug IDE',
      vscode.ViewColumn.Two,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [base, media],
      },
    );
    const web = panel.webview,
      uri = (dir, name) => web.asWebviewUri(Uri.joinPath(dir, name)).toString();
    panel.iconPath = Uri.joinPath(base, 'portal-tab.png');
    panel.onDidDispose(() => {
      panel = undefined;
      layout.closed().catch(fail);
    });
    panel.webview.onDidReceiveMessage(gate(message));
    let html = await fs.readFile(
      path.join(context.extensionPath, 'workbench/map.html'),
      'utf8',
    );
    for (const [k, v] of Object.entries({
      CSP: web.cspSource,
      JS: uri(base, 'client.js'),
      EDITORCSS: uri(base, 'client.css'),
      WORKER: uri(base, 'editor.worker.js'),
      MARK: uri(base, 'portal.png'),
      ARCANE: uri(base, 'arcane.css'),
      CSS: uri(base, 'map.css'),
      PNG: uri(media, 'lantern-crypt.png'),
    }))
      html = html.replaceAll('{{' + k + '}}', v);
    web.html = html;
  }
  async function captureStop(session, thread, frame, epoch, inspection) {
    if (!frame.source?.path || !active || state !== 'paused') return;
    const fn = symbolKey(frame.source.path, frame.name),
      r = getRoom(fn);
    if (!r) return;
    const cursor = events.length,
      key = [cursor, thread, fn, frame.line].join('/'),
      current = active;
    if (current.captureKeys.has(key)) return;
    const scopes = await session.customRequest('scopes', { frameId: frame.id });
    const values = Object.create(null);
    for (const s of scopes.scopes.filter(
      (s) => !s.expensive && !/register/i.test(s.name),
    )) {
      const rows = await session.customRequest('variables', {
        variablesReference: s.variablesReference,
        count: 128,
      });
      for (const v of rows.variables)
        if (r.variables.some((x) => x.name === v.name))
          values[v.name] = v.value.slice(0, 512);
    }
    if (
      epoch !== stopEpoch ||
      current !== active ||
      state !== 'paused' ||
      current.captureKeys.has(key)
    )
      return;
    const previous = captures.findLast(
      (s) => s.thread === thread && s.fn === fn,
    );
    const sameCall =
      previous &&
      !events
        .slice(previous.cursor, cursor)
        .some(
          (e) =>
            e.thread === thread &&
            e.fn === fn &&
            ['exit', 'enter'].includes(e.kind),
        );
    const changed = sameCall
      ? Object.keys(values).filter(
          (n) =>
            Object.hasOwn(previous.values, n) &&
            previous.values[n] !== values[n],
        )
      : [];
    const capture = {
      cursor,
      inspection,
      fn,
      file: r.file,
      line: frame.line,
      thread,
      values,
      changed,
      breakpoint: current.stopReason === 'breakpoint',
    };
    current.captureKeys.add(key);
    captures.push(capture);
    post({ type: 'capture', capture });
  }
  async function inspect(thread, frameId) {
    if (!active) return;
    if (state === 'running') {
      active.wanted = thread;
      await active.session.customRequest('pause', { threadId: thread });
      return;
    }
    if (state !== 'paused') return;
    active.inspectedThread = thread;
    const epoch = ++stopEpoch,
      session = active.session;
    const reply = await session.customRequest('stackTrace', {
      threadId: thread,
      levels: 50,
    });
    if (epoch !== stopEpoch || state !== 'paused') return;
    const threads = await session.customRequest('threads');
    if (epoch !== stopEpoch || state !== 'paused') return;
    const inspection = {
      threads: threads.threads,
      stack: reply.stackFrames.map(f => ({
        name: f.name, line: f.line,
        fn: f.source?.path && symbolKey(f.source.path, f.name),
      })),
    };
    post({ type: 'inspection', ...inspection });
    const frame = frameId !== undefined ? reply.stackFrames.find(f => f.id === frameId) : reply.stackFrames.find(
      (f) => f.source?.path && getRoom(symbolKey(f.source.path, f.name)),
    );
    if (!frame?.source?.path || !getRoom(symbolKey(frame.source.path, frame.name))) {
      mark(null);
      return;
    }
    active.frame = frame;
    const id = symbolKey(frame.source.path, frame.name);
    selected = id;
    mark(
      { fn: id, file: frame.source.path, line: frame.line, thread },
      'paused',
    );
    post({ type: 'stopped', thread, fn: id, line: frame.line });
    if (frame === reply.stackFrames[0])
      await captureStop(session, thread, frame, epoch, inspection);
  }
  async function openExplorerFile(uri, picked = false) {
    if (layout.custom()) {
      try {
        await source.open(uri, undefined, true, picked);
        await selectAnalysisFile(uri.fsPath);
        return;
      } catch (err) {
        // Let the registered native editor handle binary formats.
        if (!/binary/i.test(err.message) && !/\.(png|jpe?g|gif|webp|pdf|ico)$/i.test(uri.path)) throw err;
      }
    }
    await commands.executeCommand('vscode.open', uri, {preview: false, viewColumn: layout.codeColumn()});
    await selectAnalysisFile(uri.fsPath);
  }
  async function pickExplorerFile(create, folder) {
    const root = rootFolder();
    const base = (root === browsingRoot && folders.get(folder)) || (root && Uri.file(root));
    const uri = create
      ? await window.showSaveDialog({title: 'New file', saveLabel: 'Create file', defaultUri: base ? Uri.joinPath(base, 'untitled.c') : undefined})
      : (await window.showOpenDialog({title: 'Open file', defaultUri: base, canSelectFiles: true, canSelectFolders: false, canSelectMany: false}))?.[0];
    if (!uri || uri.scheme !== 'file') return;
    if (create) {
      try {
        await fs.writeFile(uri.fsPath, '', {flag: 'wx'});
      } catch (err) {
        if (err.code === 'EEXIST') throw Error('A file with that name already exists.');
        throw err;
      }
    }
    await openExplorerFile(uri, true);
    if (create) changed(uri.fsPath);
    post({type: 'explorerPicked'});
  }
  async function listExplorer(m) {
    const root = rootFolder();
    if (root !== browsingRoot) {
      browsingRoot = root;
      browsing.clear();
      folders.clear();
      if (root) folders.set('', Uri.file(root));
    }
    const reply = {type: 'files', generation: m.generation, folder: m.folder, search: m.search};
    if (!root) return post({...reply, entries: []});
    const ignored = ['.git', 'node_modules', 'dist', 'release', 'build'];
    if (m.search) {
      const found = await workspace.findFiles(new vscode.RelativePattern(Uri.file(root), '**/*'),
        '**/{' + ignored.join(',') + '}/**', 2001);
      if (root !== browsingRoot) return;
      const entries = found.slice(0, 2000).map(uri => {
        const key = path.relative(root, uri.fsPath);
        browsing.set(key, uri);
        return key;
      });
      return post({...reply, entries, truncated: found.length > entries.length});
    }
    const parent = folders.get(m.folder);
    if (!parent) return post({...reply, entries: []});
    try {
      const items = await workspace.fs.readDirectory(parent);
      if (root !== browsingRoot) return;
      const entries = [];
      for (const [name, type] of items) {
        const directory = Boolean(type & vscode.FileType.Directory);
        if (directory && (ignored.includes(name) || type & vscode.FileType.SymbolicLink)) continue;
        if (!directory && !(type & vscode.FileType.File)) continue;
        const key = path.join(m.folder, name), uri = Uri.joinPath(parent, name);
        (directory ? folders : browsing).set(key, uri);
        entries.push({name, directory});
      }
      return post({...reply, entries});
    } catch (err) {
      return post({...reply, error: err.message});
    }
  }
  async function message(m) {
    if (m.type === 'programArgs' && typeof m.text === 'string') {
      argumentText = m.text;
      return;
    }
    if (m.type === 'ready') {
      post({ type: 'programArgs', text: argumentText });
      source.reset();
      await layout.apply();
      if (layout.custom()) await layout.source();
      post({ type: 'output', text: consoleText });
      post({
        type: 'atlas',
        atlas: require('../media/lantern-crypt.atlas.json'),
      });
      sync();
      return;
    }
    if (m.type === 'layoutChoice') return layout.choose(m.value);
    if (['editSource','sourceCursor','saveSource','closeSource','recoverSource','sourceBreakpoint'].includes(m.type)) return source.handle(m);
    if (m.type === 'preference') return layout.preference(m.key,m.value);
    if (m.type === 'action') {
      if (m.id === 'openSample') return chooseSample('lantern');
      if (m.id === 'newFile' || m.id === 'pickFile') return pickExplorerFile(m.id === 'newFile', m.folder);
      const stepCommands = { liveContinue: 'continue', liveOver: 'next', liveInto: 'stepIn', liveOut: 'stepOut' };
      if (layout.custom() && Object.hasOwn(stepCommands, m.id)) {
        if (state === 'paused' && Number.isInteger(active?.inspectedThread))
          return active.session.customRequest(stepCommands[m.id], { threadId: active.inspectedThread });
        return;
      }
      const actions = {
        buildProject:'boobug.build', checkMemory:'boobug.leaks',
        openProject:'workbench.action.files.openFolder', nativeSettings:'workbench.action.openSettings',
        livePause:'workbench.action.debug.pause', liveContinue:'workbench.action.debug.continue',
        liveStop:'workbench.action.debug.stop', liveInto:'workbench.action.debug.stepInto',
        liveOver:'workbench.action.debug.stepOver', liveOut:'workbench.action.debug.stepOut',
      };
      if (Object.hasOwn(actions,m.id)) return commands.executeCommand(actions[m.id]);
      return;
    }
    if (m.type === 'files') return listExplorer(m);
    if (m.type === 'openFile' && rootFolder() === browsingRoot && browsing.has(m.file))
      return openExplorerFile(browsing.get(m.file));
    if (m.type === 'object' && m.revision === revision && getRoom(m.fn)) {
      selected = m.fn;
      selectedObject = {
        fn: m.fn,
        file: getRoom(m.fn).file,
        revision,
        kind: m.kind,
        name: m.name,
        ptr: m.ptr,
        line: m.line || getRoom(m.fn).start,
      };
      return;
    }
    if (m.type === 'debug') return start();
    if (m.type === 'follow') {
      autoFollow = !!m.value;
      return;
    }
    if (m.type === 'replay') {
      if (active || scan || m.revision !== revision || m.run !== run) return;
      const stop =
        m.stop &&
        captures.findLast(
          (s) =>
            s.thread === m.thread &&
            s.cursor === m.cursor &&
            s.line === m.stopLine &&
            s.fn === m.stopFn,
        );
      const event = events[m.index];
      mark(
        stop ||
          (event?.returnTo?.file ? { ...event, ...event.returnTo } : event),
        'replay',
      );
      return;
    }
    if (m.type === 'thread') return inspect(m.thread);
    if (m.type === 'request') return requestEdit(m.instruction);
    if (m.type === 'mapEdit') return mapEdit(m);
    if (m.type === 'paste' && pendingEdit) {
      const replacement = await vscode.env.clipboard.readText();
      return propose(pendingEdit, replacement);
    }
    const r = getRoom(m.fn);
    if (!r) return;
    selected = r.name;
    if (m.type === 'breakpoint') {
      if (r.scope) return;
      const line = r.entry - 1;
      const existing = debug.breakpoints.filter(
        (b) =>
          b.location?.uri.fsPath === r.file &&
          b.location.range.start.line === line,
      );
      if (existing.length) debug.removeBreakpoints(existing);
      else
        debug.addBreakpoints([
          new vscode.SourceBreakpoint(
            new vscode.Location(Uri.file(r.file), new vscode.Position(line, 0)),
          ),
        ]);
      return;
    }
    await locate(r, m.line || r.start, m.type === 'definition');
    if (m.variable && active?.frame && state === 'paused') {
      const f = active.frame;
      if (f.source.path !== r.file || f.name !== r.label) return;
      const scopes = await active.session.customRequest('scopes', {
        frameId: f.id,
      });
      for (const scope of scopes.scopes.filter((s) => !s.expensive)) {
        const rows = await active.session.customRequest('variables', {
          variablesReference: scope.variablesReference,
        });
        const v = rows.variables.find((v) => v.name === m.variable);
        if (v && state === 'paused' && active?.frame === f) {
          post({
            type: 'value',
            fn: r.name,
            name: v.name,
            value: v.value,
            pointer: r.variables.find((x) => x.name === v.name)?.pointer,
          });
          return;
        }
      }
    }
  }
  async function forBuild(sources) {
    if (!workspace.isTrusted)
      throw Error('Trust the project before running local C code.');
    if (!(await workspace.saveAll(false)))
      throw Error('Save the project before debugging.');
    clearTimeout(timer);
    await refresh(sources);
    if (!project) throw Error('Open a C project folder.');
    return project;
  }
  async function start() {
    await showMap();
    const folder = workspace.workspaceFolders?.[0];
    return debug.startDebugging(folder, {
      type: 'boobug-lldb',
      request: 'launch',
      name: 'Debug C project',
      ...(layout.custom() && { internalConsoleOptions: 'neverOpen' }),
    }, layout.custom() ? { suppressDebugView: true, suppressDebugToolbar: true } : undefined);
  }
  const provider = {
    async resolveDebugConfiguration(folder, cfg) {
      if (active || scan || prepared || preparing)
        throw Error('Stop the current BooBug run first.');
      preparing = true;
      let build;
      try {
        const args = cfg.args ?? programArguments(argumentText);
        chosenSources = cfg.sources;
        const p = await forBuild(chosenSources);
        const savedRevision = revision;
        build = await compile(null, p.units[0], { project: p });
        if (!panel) await showMap(chosenSources);
        await refresh(chosenSources);
        if (savedRevision !== revision)
          throw Error('Source changed while compiling. Start Debug again.');
        prepared = { build, revision, project: p };
        return {
          ...cfg,
          type: 'boobug-lldb',
          request: 'launch',
          name: cfg.name || 'Debug C project',
          program: build.binary,
          cwd: p.root,
          args,
          env: {
            ...cfg.env,
            BOOBUG_TRACE: build.log,
            ASAN_OPTIONS: 'detect_leaks=0',
          },
          disableASLR: false,
          stopOnEntry: cfg.stopOnEntry ?? false,
          initCommands: [
            'settings set target.process.thread.step-avoid-regexp ^(__sanitizer|__asan|__cyg_profile|bb_)',
            ...(cfg.initCommands || []),
          ],
        };
      } catch (err) {
        await build?.clean();
        throw err;
      } finally {
        preparing = false;
      }
    },
  };
  keep(
    debug.registerDebugConfigurationProvider('boobug-lldb', provider),
    debug.registerDebugAdapterDescriptorFactory('boobug-lldb', {
      createDebugAdapterDescriptor(session) {
        const b =
          prepared?.build ||
          (active?.session.id === session.id && active.build);
        if (!b) throw Error('Build unavailable');
        return new vscode.DebugAdapterExecutable(b.adapter, []);
      },
    }),
    debug.registerDebugAdapterTrackerFactory('boobug-lldb', {
      createDebugAdapterTracker(session) {
        const build = prepared?.build;
        if (!build) return;
        const record = {
          session,
          build,
          revision: prepared.revision,
          verified: new Map(),
          captureKeys: new Set(),
        };
        const breakpointRequests = new Map();
        prepared = null;
        active = record;
        consoleText = '';
        output('');
        captures = [];
        run++;
        const valid = () => active === record && revision === record.revision;
        events = [];
        lastObserved = null;
        mark(null);
        setState('launching');
        sync();
        const stream = new Trace(build, (m) => {
          if (valid()) trace(m);
        });
        let closed = false;
        function end() {
          if (closed) return;
          closed = true;
          stream.close();
          if (active === record) {
            active = null;
            stopEpoch++;
            setState('ended');
            mark(revision === record.revision ? lastObserved : null, 'last');
          }
          build.clean().catch(fail);
        }
        record.end = end;
        return {
          onWillReceiveMessage(m) {
            if (m.type === 'request' && m.command === 'setBreakpoints')
              breakpointRequests.set(m.seq, m.arguments);
          },
          onDidSendMessage(m) {
            if (!valid()) return;
            if (m.type === 'event' && m.event === 'output' && typeof m.body?.output === 'string') output(m.body.output);
            if (m.type === 'response' && m.command === 'setBreakpoints') {
              const request = breakpointRequests.get(m.request_seq);
              breakpointRequests.delete(m.request_seq);
              if (request?.source.path) {
                const verified = new Map();
                (m.body?.breakpoints || []).forEach((bp, i) => {
                  if (bp.verified && bp.line && request.breakpoints?.[i])
                    verified.set(request.breakpoints[i].line, bp.line);
                });
                record.verified.set(request.source.path, verified);
                paint();
              }
            }
            if (m.type === 'event' && m.event === 'stopped') {
              // The dungeon reveals the stop in its own editor. Keep native focus where it is.
              if (panel && layout.custom()) m.body.preserveFocusHint = true;
              stream.read();
              record.stopReason = m.body.reason;
              setState('paused');
              const tid = record.wanted || m.body.threadId;
              record.wanted = null;
              inspect(tid).catch((e) => out.appendLine(e.message));
            } else if (
              (m.type === 'event' && m.event === 'continued') ||
              (m.type === 'response' &&
                m.success &&
                [
                  'launch',
                  'configurationDone',
                  'continue',
                  'next',
                  'stepIn',
                  'stepOut',
                ].includes(m.command) &&
                (state !== 'paused' ||
                  !['launch', 'configurationDone'].includes(m.command)))
            ) {
              stopEpoch++;
              record.frame = null;
              setState('running');
              mark(lastObserved, 'live');
            }
          },
          onExit: end,
          onError: (e) => {
            out.appendLine(e.message);
            end();
          },
        };
      },
    }),
    debug.onDidTerminateDebugSession((s) => {
      if (active?.session.id === s.id) active.end();
    }),
    debug.onDidChangeActiveStackItem((item) => {
      if (
        (panel && layout.custom()) ||
        state !== 'paused' ||
        !active ||
        item?.session?.id !== active.session.id ||
        !item.threadId
      )
        return;
      inspect(item.threadId, item.frameId).catch(e => out.appendLine(e.message));
    }),
    window.onDidChangeActiveTextEditor(gate(async (editor) => {
      if (!editor) return;
      if (state === 'paused' && active && layout.custom() && source.inProject(editor.document))
        await layout.showPausedWorld();
      if (!active && editor.document.uri.scheme === 'file')
        await selectAnalysisFile(editor.document.fileName);
    })),
  );
  async function leaks() {
    if (active || scan) throw Error('Stop the current run first.');
    const args = programArguments(argumentText);
    const p = await forBuild();
    await showMap();
    const controller = (scan = new AbortController());
    const initial = revision;
    captures = [];
    run++;
    events = [];
    lastObserved = null;
    mark(null);
    sync();
    if (workspace.getConfiguration('boobug').get('layout') !== 'dungeon')
      out.show(true);
    try {
      await checkLeaks(
        null,
        p.units[0],
        revision,
        (m) => {
          if (revision !== initial) return;
          if (m.type === 'state') setState(m.phase);
          if (m.type === 'output') { out.append(m.text); output(m.text); }
          if (m.type === 'trace')
            trace({
              ...m,
              events: m.events
                .filter((e) => e.file)
                .map((e) => ({
                  ...e,
                  fn: symbolKey(e.file, e.fn),
                  returnTo: e.returnTo?.file
                    ? {
                        ...e.returnTo,
                        fn: symbolKey(e.returnTo.file, e.returnTo.fn),
                      }
                    : undefined,
                })),
            });
        },
        controller.signal,
        p,
        args,
      );
    } finally {
      scan = null;
    }
  }
  const status = window.createStatusBarItem(vscode.StatusBarAlignment.Left, 80);
  status.text = '$(symbol-namespace) Dungeon';
  status.command = 'boobug.openMap';
  status.show();
  keep(status);
  const actions = {
    openMap: showMap,
    sample: chooseSample,
    debug: start,
    requestEdit,
    leaks,
    build: async () => {
      const p = await forBuild();
      const b = await compile(null, p.units[0], { project: p });
      out.appendLine(
        'Clang linked ' +
          b.units.map((f) => path.relative(p.root, f)).join(', '),
      );
      if (layout.custom()) output('Build complete.\n'); else out.show(true);
      await b.clean();
    },
  };
  for (const [id, fn] of Object.entries(actions))
    keep(commands.registerCommand('boobug.' + id, gate(fn)));
  function changed(file) {
    if (
      !/\.[ch]$/.test(file) ||
      !(file === standaloneFile || project?.files.includes(file) ||
        (rootFolder() && file.startsWith(rootFolder() + path.sep)))
    )
      return;
    if (scan) scan.abort();
    clearTimeout(timer);
    timer = setTimeout(() => refresh().catch(fail), 500);
  }
  keep(
    workspace.onDidChangeTextDocument((e) => {
      source.changed(e.document);
      if (!e.contentChanges.length) return;
      if (active && project?.files.includes(e.document.uri.fsPath)) {
        active.revision = '';
        lastObserved = null;
        mark(null);
        debug.stopDebugging(active.session);
      }
      changed(e.document.uri.fsPath);
    }),
    workspace.onDidSaveTextDocument(source.changed),
    workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('boobug.layout')) layout.apply().catch(fail);
      if (e.affectsConfiguration('boobug.sources')) {
        chosenSources = undefined;
        if (active) debug.stopDebugging(active.session);
        refresh().catch(fail);
      }
    }),
    debug.onDidChangeBreakpoints(() => {
      paint();
      post({ type: 'breaks', breakpoints: breakpoints() });
    }),
    window.onDidChangeVisibleTextEditors(paint),
    window.onDidChangeTextEditorSelection((e) => {
      if (!e.kind) return;
      const line = e.selections[0]?.active.line + 1;
      const r = rooms.find(
        (r) =>
          !r.scope &&
          r.file === e.textEditor.document.uri.fsPath &&
          line >= r.start &&
          line <= r.end,
      );
      if (r && selected !== r.name) {
        selected = r.name;
        post({ type: 'selection', fn: selected });
      }
    }),
    {
      dispose() {
        clearTimeout(timer);
        scan?.abort();
        active?.end();
        prepared?.build.clean();
        panel?.dispose();
      },
    },
  );
  const watcher = workspace.createFileSystemWatcher('**/*.{c,h}');
  keep(
    watcher,
    watcher.onDidCreate((u) => changed(u.fsPath)),
    watcher.onDidDelete((u) => changed(u.fsPath)),
    watcher.onDidChange((u) => {
      if (!docAt(u.fsPath)?.isDirty) changed(u.fsPath);
    }),
  );
  async function initial() {
    const doc = window.activeTextEditor?.document;
    if (doc?.uri.scheme === 'file' && doc.fileName.endsWith('.c') &&
        !workspace.getWorkspaceFolder(doc.uri)) standaloneFile = doc.fileName;
    if (!rootFolder()) return showMap();
    try { await refresh(); }
    catch (e) { if (!e.message.startsWith('No C sources in ')) throw e; }
    const main = rooms.find((r) => r.label === 'main') || rooms[0];
    if (main && !window.activeTextEditor) await locate(main);
    await showMap();
  }
  initial().catch((e) => out.appendLine(e.message));
  return {
    onDidRequestEdit: editRequests.event,
    getSelectedObject: () =>
      selectedObject?.revision === revision && selectedObject.fn === selected
        ? { ...selectedObject }
        : undefined,
    getSelection: packet,
    applyRoomEdit: propose,
  };
}
module.exports = { activate };
