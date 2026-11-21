const vscode = require('vscode');
const path = require('node:path');

// Only documents opened by the host can be edited from the webview.
function sourceHost(post, root, onCursor, inAnalysis) {
  const docs = new Map(),
    cursors = new Map(),
    applying = new Set(),
    closing = new Set(),
    published = new Map();
  let current,
    opening = 0;
  const inProject = (doc) =>
    doc?.uri.scheme === 'file' &&
    root() &&
    doc.fileName.startsWith(root() + path.sep);
  function snapshot(doc, extra = {}) {
    published.set(doc.fileName, doc.version);
    post({
      type: 'source',
      file: doc.fileName,
      relative: inProject(doc) ? path.relative(root(), doc.fileName) : doc.fileName,
      language: doc.languageId,
      text: doc.getText(),
      version: doc.version,
      dirty: doc.isDirty,
      ...extra,
    });
  }
  async function open(uri, cursor, focus = false, picked = false) {
    const order = ++opening,
      doc = await vscode.workspace.openTextDocument(uri);
    if (order !== opening || (!inProject(doc) && !picked && !inAnalysis(doc) && !docs.has(doc.fileName))) return;
    docs.set(doc.fileName, doc);
    current = doc;
    if (cursor) cursors.set(doc.fileName, cursor);
    const position = {
      file: doc.fileName,
      cursor: cursors.get(doc.fileName),
      focus,
    };
    if (published.get(doc.fileName) === doc.version)
      post({ type: 'sourceLocation', ...position });
    else snapshot(doc, { activate: true, ...position });
  }
  async function native(column) {
    if (!current || current.isClosed) return;
    const editor = await vscode.window.showTextDocument(current, {
      viewColumn: column,
      preview: false,
    });
    const p = cursors.get(current.fileName);
    if (!p) return;
    const pos = current.validatePosition(
      new vscode.Position(p.line - 1, p.column - 1),
    );
    editor.selection = new vscode.Selection(pos, pos);
    editor.revealRange(
      new vscode.Range(pos, pos),
      vscode.TextEditorRevealType.InCenterIfOutsideViewport,
    );
  }
  async function handle(m) {
    const doc = docs.get(m.file);
    if (!doc || doc.isClosed) return;
    if (m.type === 'editSource') {
      if (m.version !== doc.version || typeof m.text !== 'string')
        return snapshot(doc, { ack: true, conflict: true });
      applying.add(doc.fileName);
      try {
        const edit = new vscode.WorkspaceEdit(),
          original = doc.getText();
        // Keep native breakpoints anchored outside the changed range.
        let start = 0,
          end = original.length,
          newEnd = m.text.length;
        while (
          start < end &&
          start < newEnd &&
          original[start] === m.text[start]
        )
          start++;
        while (
          end > start &&
          newEnd > start &&
          original[end - 1] === m.text[newEnd - 1]
        ) {
          end--;
          newEnd--;
        }
        edit.replace(
          doc.uri,
          new vscode.Range(doc.positionAt(start), doc.positionAt(end)),
          m.text.slice(start, newEnd),
        );
        const ok = await vscode.workspace.applyEdit(edit);
        snapshot(doc, { ack: true, conflict: !ok || doc.getText() !== m.text });
      } finally {
        applying.delete(doc.fileName);
      }
    } else if (m.type === 'closeSource') {
      if (closing.has(doc.fileName)) return;
      closing.add(doc.fileName);
      try {
        if (doc.isDirty) {
          const choice = await vscode.window.showWarningMessage(
            'Save changes to ' + path.basename(doc.fileName) + ' before closing?',
            { modal: true },
            { title: 'Save' },
            { title: 'Cancel', isCloseAffordance: true },
          );
          if (choice?.title !== 'Save' || !(await doc.save()) || doc.isDirty) return;
        }
        docs.delete(doc.fileName);
        cursors.delete(doc.fileName);
        published.delete(doc.fileName);
        if (current === doc) current = undefined;
        post({ type: 'sourceClosed', file: doc.fileName });
      } finally {
        closing.delete(doc.fileName);
      }
    } else if (m.type === 'sourceCursor') {
      if (![m.line, m.column].every((n) => Number.isSafeInteger(n) && n > 0))
        return;
      current = doc;
      cursors.set(doc.fileName, { line: m.line, column: m.column });
      await onCursor(doc.fileName, m.line);
    } else if (m.type === 'recoverSource' && typeof m.draft === 'string') {
      await vscode.env.clipboard.writeText(m.draft);
      snapshot(doc, { recovered: true });
    } else if (m.type === 'saveSource') {
      await doc.save();
      snapshot(doc);
    } else if (m.type === 'sourceBreakpoint') {
      if (!Number.isInteger(m.line) || m.line < 1 || m.line > doc.lineCount)
        return;
      const pos = new vscode.Position(m.line - 1, 0);
      const existing = vscode.debug.breakpoints.filter(
        (b) =>
          b.location?.uri.fsPath === doc.fileName &&
          b.location.range.start.line === pos.line,
      );
      if (existing.length) vscode.debug.removeBreakpoints(existing);
      else
        vscode.debug.addBreakpoints([
          new vscode.SourceBreakpoint(new vscode.Location(doc.uri, pos)),
        ]);
    }
  }
  function changed(doc) {
    if (docs.has(doc.fileName) && !applying.has(doc.fileName)) snapshot(doc);
  }
  return {
    open,
    native,
    handle,
    changed,
    inProject,
    has: (doc) => docs.has(doc?.fileName),
    reset: () => published.clear(),
  };
}
module.exports = { sourceHost };
