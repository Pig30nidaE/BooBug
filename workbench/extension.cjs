const vscode = require('vscode');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { discover, symbolKey } = require('../src/project.cjs');
const { compile } = require('../src/build.cjs');
const { checkLeaks } = require('../src/leaks.cjs');
const { world } = require('./model.cjs');
const { Trace } = require('./trace.cjs');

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
  const post = (msg) => panel?.webview.postMessage(msg);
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
    const doc = await workspace.openTextDocument(Uri.file(room.file));
    const row = Math.max(0, Math.min(line - 1, doc.lineCount - 1));
    const editor = await window.showTextDocument(doc, {
      viewColumn: vscode.ViewColumn.One,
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
            viewColumn: vscode.ViewColumn.One,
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
      rooms,
      revision,
      selected,
      breakpoints: breakpoints(),
      events,
      state,
      location,
    });
  }
  async function refresh(configured) {
    const root = rootFolder();
    if (!root) return;
    const token = ++sequence;
    const single =
      !workspace.workspaceFolders?.length &&
      window.activeTextEditor?.document.fileName;
    const requested =
      configured ||
      chosenSources ||
      workspace.getConfiguration('boobug', Uri.file(root)).get('sources');
    const next = await discover(
      root,
      requested?.length
        ? requested
        : single?.endsWith?.('.c')
          ? [single]
          : undefined,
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
    const point = message.events.findLast(
      (e) => e.line && !['exit', 'thread-exit'].includes(e.kind),
    );
    if (point) {
      lastObserved = point;
      if (state === 'running') mark(point, 'live');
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
  async function requestEdit() {
    const r = getRoom(selected);
    if (!r || r.scope) return;
    await locate(r);
    const p = packet();
    if (!p) return;
    const instruction = await window.showInputBox({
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
    if (!rootFolder()) {
      await chooseSample('get_next_line');
      return;
    }
    await refresh(Array.isArray(configured) ? configured : undefined);
    if (panel) {
      panel.reveal(vscode.ViewColumn.Two, true);
      sync();
      return;
    }
    const base = Uri.joinPath(context.extensionUri, 'workbench'),
      media = Uri.joinPath(context.extensionUri, 'media');
    panel = window.createWebviewPanel(
      'boobug.dungeon',
      'Dungeon',
      vscode.ViewColumn.Two,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [base, media],
      },
    );
    const web = panel.webview,
      uri = (dir, name) => web.asWebviewUri(Uri.joinPath(dir, name)).toString();
    panel.onDidDispose(() => {
      panel = undefined;
    });
    panel.webview.onDidReceiveMessage(gate(message));
    let html = await fs.readFile(
      path.join(context.extensionPath, 'workbench/map.html'),
      'utf8',
    );
    for (const [k, v] of Object.entries({
      CSP: web.cspSource,
      JS: uri(base, 'map.js'),
      CSS: uri(base, 'map.css'),
      PNG: uri(media, 'lantern-crypt.png'),
    }))
      html = html.replaceAll('{{' + k + '}}', v);
    web.html = html;
  }
  async function inspect(thread) {
    if (!active) return;
    if (state === 'running') {
      active.wanted = thread;
      await active.session.customRequest('pause', { threadId: thread });
      return;
    }
    if (state !== 'paused') return;
    const epoch = ++stopEpoch,
      session = active.session;
    const reply = await session.customRequest('stackTrace', {
      threadId: thread,
      levels: 50,
    });
    if (epoch !== stopEpoch || state !== 'paused') return;
    const frame = reply.stackFrames.find(
      (f) => f.source?.path && getRoom(symbolKey(f.source.path, f.name)),
    );
    if (!frame) {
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
  }
  async function message(m) {
    if (m.type === 'ready') {
      post({
        type: 'atlas',
        atlas: require('../media/lantern-crypt.atlas.json'),
      });
      sync();
      return;
    }
    if (m.type === 'debug') return start();
    if (m.type === 'follow') {
      autoFollow = !!m.value;
      return;
    }
    if (m.type === 'replay') {
      if (active || scan || m.revision !== revision) return;
      mark(events[m.index], 'replay');
      return;
    }
    if (m.type === 'thread') return inspect(m.thread);
    if (m.type === 'request') return requestEdit();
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
        if (v) {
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
    });
  }
  const provider = {
    async resolveDebugConfiguration(folder, cfg) {
      if (active || scan || prepared || preparing)
        throw Error('Stop the current BooBug run first.');
      preparing = true;
      let build;
      try {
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
          args: cfg.args || [],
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
        };
        const breakpointRequests = new Map();
        prepared = null;
        active = record;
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
              stream.read();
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
        state !== 'paused' ||
        !active ||
        item?.session?.id !== active.session.id ||
        !item.threadId
      )
        return;
      if (item.frameId === undefined) {
        inspect(item.threadId).catch(() => {});
        return;
      }
      const epoch = ++stopEpoch;
      active.session
        .customRequest('stackTrace', { threadId: item.threadId, levels: 80 })
        .then(({ stackFrames }) => {
          if (epoch !== stopEpoch || state !== 'paused' || !active) return;
          const f = stackFrames.find((f) => f.id === item.frameId);
          active.frame = f;
          if (!f?.source?.path) {
            mark(null);
            return;
          }
          const fn = symbolKey(f.source.path, f.name);
          if (getRoom(fn)) {
            selected = fn;
            mark(
              { fn, file: f.source.path, line: f.line, thread: item.threadId },
              'paused',
            );
            post({ type: 'stopped', fn, thread: item.threadId, line: f.line });
          }
        })
        .catch(() => {});
    }),
  );
  async function leaks() {
    if (active || scan) throw Error('Stop the current run first.');
    const p = await forBuild();
    await showMap();
    const controller = (scan = new AbortController());
    const initial = revision;
    events = [];
    lastObserved = null;
    mark(null);
    sync();
    out.show(true);
    try {
      await checkLeaks(
        null,
        p.units[0],
        revision,
        (m) => {
          if (revision !== initial) return;
          if (m.type === 'state') setState(m.phase);
          if (m.type === 'output') out.append(m.text);
          if (m.type === 'trace')
            trace({
              ...m,
              events: m.events
                .filter((e) => e.file)
                .map((e) => ({ ...e, fn: symbolKey(e.file, e.fn) })),
            });
        },
        controller.signal,
        p,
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
      out.show(true);
      await b.clean();
    },
  };
  for (const [id, fn] of Object.entries(actions))
    keep(commands.registerCommand('boobug.' + id, gate(fn)));
  function changed(file) {
    if (
      !/\.[ch]$/.test(file) ||
      !project ||
      !file.startsWith(project.root + path.sep)
    )
      return;
    if (scan) scan.abort();
    clearTimeout(timer);
    timer = setTimeout(() => refresh().catch(fail), 150);
  }
  keep(
    workspace.onDidChangeTextDocument((e) => {
      if (!e.contentChanges.length) return;
      if (active && project?.files.includes(e.document.uri.fsPath)) {
        active.revision = '';
        lastObserved = null;
        mark(null);
        debug.stopDebugging(active.session);
      }
      changed(e.document.uri.fsPath);
    }),
    workspace.onDidChangeConfiguration((e) => {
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
    if (!rootFolder()) {
      if (!workspace.workspaceFolders?.length && !window.activeTextEditor)
        await chooseSample('get_next_line');
      return;
    }
    if (
      !(await workspace
        .findFiles('**/*.c', '**/{node_modules,build,dist,release}/**', 1)
        .then((x) => x.length)) &&
      !window.activeTextEditor?.document.fileName.endsWith('.c')
    )
      return;
    await refresh();
    const main = rooms.find((r) => r.label === 'main') || rooms[0];
    if (main && !window.activeTextEditor) await locate(main);
    await showMap();
  }
  initial().catch((e) => out.appendLine(e.message));
  return {
    onDidRequestEdit: editRequests.event,
    getSelection: packet,
    applyRoomEdit: propose,
  };
}
module.exports = { activate };
