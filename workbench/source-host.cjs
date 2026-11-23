const vscode = require('vscode');
const path = require('node:path');
const { sourcePath } = require('../src/project.cjs');

// Only documents opened by the host can be edited from the webview.
function sourceHost(post, root, onCursor, inAnalysis, docAt) {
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
    sourcePath(doc.fileName).startsWith(root() + path.sep);
  function snapshot(doc, extra = {}) {
    const file = sourcePath(doc.fileName);
    published.set(file, doc.version);
    post({
      type: 'source',
      file,
      relative: inProject(doc) ? path.relative(root(), file) : file,
      language: doc.languageId,
      text: doc.getText(),
      version: doc.version,
      dirty: doc.isDirty,
      ...extra,
    });
  }
  async function open(uri, cursor, focus = false, picked = false) {
    const order = ++opening,
      doc = docAt(uri.fsPath) || await vscode.workspace.openTextDocument(uri),
      file = sourcePath(doc.fileName);
    if (order !== opening || (!inProject(doc) && !picked && !inAnalysis(doc) && !docs.has(file))) return;
    const reopened = docs.has(file) && docs.get(file) !== doc;
    if (reopened) published.delete(file);
    docs.set(file, doc);
    current = doc;
    if (cursor) cursors.set(file, cursor);
    const position = {
      file,
      cursor: cursors.get(file),
      focus,
    };
    if (published.get(file) === doc.version)
      post({ type: 'sourceLocation', ...position });
    else snapshot(doc, { activate: true, reopened, ...position });
    return doc;
  }
  async function native(column) {
    if (!current || current.isClosed) return;
    const editor = await vscode.window.showTextDocument(current, {
      viewColumn: column,
      preview: false,
    });
    const p = cursors.get(sourcePath(current.fileName));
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
    const file = m.file;
    let doc = docs.get(file);
    if (!doc) return;
    if (m.type === 'recoverSource' && typeof m.draft === 'string')
      await vscode.env.clipboard.writeText(m.draft);
    if (doc.isClosed && m.type !== 'closeSource') {
      try {
        const reopened = await vscode.workspace.openTextDocument(doc.uri);
        if (current === doc) current = reopened;
        docs.set(file, reopened);
        doc = reopened;
        if (m.type === 'editSource') return snapshot(doc, {ack: true, conflict: true, reopened: true});
      } catch (error) {
        if (m.type === 'recoverSource' && typeof m.draft === 'string') {
          forget(file);
          post({type: 'notice', text: 'The file is unavailable. Your edit was copied to the clipboard.'});
          return;
        }
        if (m.type === 'editSource') post({type: 'editFailed', file});
        throw error;
      }
    }
    if (m.type === 'editSource') {
      if (m.version !== doc.version || typeof m.text !== 'string')
        return snapshot(doc, { ack: true, conflict: true });
      applying.add(file);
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
      } catch (error) {
        snapshot(doc, {ack: true, conflict: true});
        throw error;
      } finally {
        applying.delete(file);
      }
    } else if (m.type === 'closeSource') {
      if (closing.has(file)) return;
      closing.add(file);
      try {
        if (doc.isDirty) {
          const choice = await vscode.window.showWarningMessage(
            'Save changes to ' + path.basename(file) + ' before closing?',
            { modal: true },
            { title: 'Save' },
            { title: 'Cancel', isCloseAffordance: true },
          );
          if (choice?.title !== 'Save' || !(await doc.save()) || doc.isDirty) return;
        }
        forget(file);
        return doc;
      } finally {
        closing.delete(file);
      }
    } else if (m.type === 'sourceCursor') {
      if (![m.line, m.column].every((n) => Number.isSafeInteger(n) && n > 0))
        return;
      current = doc;
      cursors.set(file, { line: m.line, column: m.column });
      await onCursor(file, m.line);
    } else if (m.type === 'recoverSource' && typeof m.draft === 'string') {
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
          sourcePath(b.location?.uri.fsPath) === file &&
          b.location.range.start.line === pos.line,
      );
      if (existing.length) vscode.debug.removeBreakpoints(existing);
      else
        vscode.debug.addBreakpoints([
          new vscode.SourceBreakpoint(new vscode.Location(doc.uri, pos)),
        ]);
    }
  }
  function forget(file) {
    if (!docs.delete(file)) return;
    cursors.delete(file);
    published.delete(file);
    if (sourcePath(current?.fileName) === file) current = undefined;
    post({ type: 'sourceClosed', file });
  }
  function changed(doc) {
    const file = sourcePath(doc.fileName);
    if (docs.get(file) === doc && !applying.has(file)) snapshot(doc);
  }
  return {
    open,
    native,
    handle,
    forget,
    changed,
    inProject,
    restoreCurrent() {
      if (!current || current.isClosed) return false;
      const file = sourcePath(current.fileName);
      if (!published.has(file))
        snapshot(current, {activate: true, file, cursor: cursors.get(file)});
      return true;
    },
    has: (doc) => docs.has(sourcePath(doc?.fileName)),
    reset: () => published.clear(),
  };
}
module.exports = { sourceHost };
