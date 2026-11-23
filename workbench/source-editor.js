import * as monaco from 'monaco-editor/esm/vs/editor/editor.api';
import 'monaco-editor/esm/vs/basic-languages/cpp/cpp.contribution';
import 'monaco-editor/esm/vs/editor/contrib/find/browser/findController';
import 'monaco-editor/esm/vs/editor/contrib/bracketMatching/browser/bracketMatching';

const $ = (id) => document.getElementById(id);
export function sourceEditor(send, onActiveFile) {
  const tabs = new Map(),
    idle = new Set();
  let editor,
    active,
    painting = false,
    breaks = [],
    point,
    decorations,
    font = 13,
    workerUrl;
  self.MonacoEnvironment = {
    async getWorker() {
      workerUrl ??= fetch($('codeEditor').dataset.worker).then(async (r) => {
        if (!r.ok) throw Error('Editor worker unavailable');
        return URL.createObjectURL(
          new Blob([await r.text()], { type: 'application/javascript' }),
        );
      });
      return new Worker(await workerUrl);
    },
  };
  function init() {
    if (editor) return;
    monaco.editor.defineTheme('arcane', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'keyword', foreground: 'DAB5DA' },
        { token: 'string', foreground: 'D9C59A' },
        { token: 'comment', foreground: 'A698AB' },
      ],
      colors: {
        'editor.background': '#17131D',
        'editor.foreground': '#F1E8DA',
        'editorLineNumber.foreground': '#9D90A4',
        'editorCursor.foreground': '#F6D191',
        'editor.selectionBackground': '#513E59',
        'editor.lineHighlightBorder': '#332B3A',
      },
    });
    editor = monaco.editor.create($('codeEditor'), {
      model: null,
      theme: 'arcane',
      glyphMargin: true,
      automaticLayout: true,
      minimap: { enabled: false },
      fontFamily: 'Menlo, Consolas, monospace',
      fontSize: font,
      lineHeight: 21,
      scrollBeyondLastLine: false,
      padding: { top: 9 },
      ariaLabel: 'Source editor',
    });
    decorations = editor.createDecorationsCollection();
    editor.onDidChangeCursorPosition(({ position }) => {
      if (!active) return;
      $('sourceCursor').textContent =
        'Ln ' + position.lineNumber + ', Col ' + position.column;
      if (!painting)
        send('sourceCursor', {
          file: active.file,
          line: position.lineNumber,
          column: position.column,
        });
    });
    const toggle = (line) =>
      active && send('sourceBreakpoint', { file: active.file, line });
    editor.onMouseDown((e) => {
      if (e.target.type === monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN)
        toggle(e.target.position.lineNumber);
    });
    editor.addCommand(monaco.KeyCode.F9, () =>
      toggle(editor.getPosition()?.lineNumber),
    );
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, save);
  }
  function decorate() {
    if (!active) return;
    const rows = breaks
      .filter((b) => b.file === active.file)
      .map((b) => ({
        range: new monaco.Range(b.line, 1, b.line, 1),
        options: { glyphMarginClassName: 'arcane-bp' },
      }));
    if (point?.file === active.file)
      rows.push({
        range: new monaco.Range(point.line, 1, point.line, 1),
        options: { isWholeLine: true, className: 'arcane-line' },
      });
    decorations.set(rows);
  }
  function close(tab = active) {
    if (tab) settled(() => send('closeSource', { file: tab.file }));
  }
  function draw() {
    onActiveFile(active?.file);
    $('sourceTabs').replaceChildren(
      ...Array.from(tabs.values(), (tab) => {
        const button = document.createElement('button');
        button.setAttribute('role', 'tab');
        button.setAttribute('aria-selected', String(tab === active));
        button.title = tab.relative;
        button.setAttribute('aria-label', tab.relative.split('/').pop());
        button.textContent =
          tab.relative.split('/').pop() +
          (tab.dirty || tab.pending ? ' •' : '');
        button.onclick = () => activate(tab, null, true);
        const item = document.createElement('div');
        item.className = 'source-tab';
        const dismiss = document.createElement('button');
        dismiss.className = 'source-close';
        dismiss.textContent = '×';
        dismiss.title = 'Close ' + tab.relative;
        dismiss.setAttribute('aria-label', 'Close ' + tab.relative);
        dismiss.onclick = () => close(tab);
        item.append(button, dismiss);
        return item;
      }),
    );
    $('codeEditor').hidden = !active;
    $('sourceEmpty').hidden = !!active;
    $('recoverSource').hidden = !active?.conflict;
    $('saveSource').hidden = !!active?.conflict;
    $('saveSource').disabled = !active;
    if (!active) {
      $('sourceCursor').textContent = 'No file open';
      $('sourceSync').textContent = '';
      return;
    }
    editor.layout();
    $('sourceSync').textContent = active.conflict
      ? 'File changed elsewhere'
      : active.pending
        ? 'Syncing…'
        : active.dirty
          ? 'Unsaved'
          : 'Saved';
  }
  function activate(tab, cursor, focus) {
    if (tab !== active) {
      if (active) active.view = editor.saveViewState();
      active = tab;
      editor.setModel(tab.model);
      if (tab.view) editor.restoreViewState(tab.view);
    }
    if (cursor) {
      const p = { lineNumber: cursor.line, column: cursor.column };
      editor.setPosition(p);
      editor.revealPositionInCenterIfOutsideViewport(p);
    }
    if (focus) editor.focus();
    const p = editor.getPosition();
    $('sourceCursor').textContent = 'Ln ' + p.lineNumber + ', Col ' + p.column;
    if (focus)
      send('sourceCursor', {
        file: tab.file,
        line: p.lineNumber,
        column: p.column,
      });
    decorate();
    draw();
  }
  function pump(tab) {
    if (tab.pending || tab.conflict) return;
    const text = tab.model.getValue();
    if (text === tab.base) return;
    tab.pending = true;
    send('editSource', { file: tab.file, version: tab.version, text });
    draw();
  }
  function receive(m) {
    init();
    if (m.type === 'editFailed') {
      const tab = tabs.get(m.file);
      if (tab) {
        tab.pending = false;
        tab.conflict = true;
        activate(tab, null, true);
        drain();
      }
      return;
    }
    if (m.type === 'sourceClosed') {
      const tab = tabs.get(m.file);
      if (!tab) return;
      const index = [...tabs.keys()].indexOf(m.file);
      tabs.delete(m.file);
      if (active === tab) {
        editor.setModel(null);
        active = undefined;
        const remaining = [...tabs.values()];
        const next = remaining[Math.min(index, remaining.length - 1)];
        if (next) activate(next, null, true);
        else decorations.clear();
      }
      tab.model.dispose();
      draw();
      drain();
      return;
    }
    let tab = tabs.get(m.file);
    if (m.type === 'sourceLocation') {
      if (tab) activate(tab, m.cursor, m.focus);
      return;
    }
    if (!tab) {
      const model = monaco.editor.createModel(
        m.text,
        m.language,
        monaco.Uri.file(m.file),
      );
      tab = { file: m.file, relative: m.relative, model, base: m.text };
      tabs.set(m.file, tab);
      model.onDidChangeContent(() => {
        if (!painting) pump(tab);
      });
    }
    if (!m.reopened && !m.recovered && m.version < tab.version) {
      if (m.ack && tab.pending) {
        tab.pending = false;
        tab.conflict = true;
        draw();
        drain();
      }
      return;
    }
    tab.version = m.version;
    tab.dirty = m.dirty;
    if (m.ack || m.recovered) {
      tab.pending = false;
      tab.conflict = !!m.conflict;
    }
    painting = true;
    try {
      if (
        !m.ack &&
        !tab.pending &&
        !tab.conflict &&
        tab.model.getValue() !== m.text
      )
        tab.model.setValue(m.text);
      tab.base = m.text;
      if (m.activate) activate(tab, m.cursor, m.focus);
    } finally {
      painting = false;
    }
    if (m.ack) pump(tab);
    draw();
    drain();
  }
  function drain() {
    if (![...tabs.values()].some((t) => t.pending)) {
      const callbacks = [...idle];
      idle.clear();
      callbacks.forEach(fn => settled(fn));
    }
  }
  function settled(fn) {
    const conflict = [...tabs.values()].find(tab => tab.conflict);
    if (conflict) {
      activate(conflict, null, true);
      $('recoverSource').focus();
      $('sourceSync').textContent = 'Recover this edit before continuing';
      return;
    }
    if ([...tabs.values()].some((t) => t.pending)) idle.add(fn);
    else fn();
  }
  function save() {
    const file = active?.file;
    if (file) settled(() => send('saveSource', { file }));
  }
  $('saveSource').onclick = save;
  $('recoverSource').onclick = () => {
    if (active?.conflict)
      send('recoverSource', {
        file: active.file,
        draft: active.model.getValue(),
      });
  };
  return {
    receive,
    settled,
    save,
    close,
    get relative() {
      return active?.relative;
    },
    font(size) {
      font = size;
      editor?.updateOptions({ fontSize: size });
    },
    mark(location) {
      point = location;
      decorate();
    },
    breaks(items) {
      breaks = items;
      decorate();
    },
  };
}
