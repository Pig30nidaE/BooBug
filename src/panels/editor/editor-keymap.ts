// Group B editor shortcuts + Tab/Shift-Tab indentation (Esc then Tab still leaves the editor).
// Attached inside the editor only, so they run only with editor focus.
import { type ChangeSpec, EditorSelection, type Extension, Prec } from '@codemirror/state';
import { EditorView, type KeyBinding, keymap } from '@codemirror/view';
import { KEY, KEY_CODE } from '../../state/keys.ts';

const INDENT = '  ';

export interface EditorCommands {
  save(): void;
  newFile(): void;
  closeFile(): void;
  openFolder(): void;
  // Toggles the breakpoint on a line (the caret line for Mod+Alt+B).
  toggleBreakpoint(line: number): void;
}

// Returning true makes CodeMirror call preventDefault, so the browser action (save page, new
// window) does not run.
function bind(key: string, run: () => void): KeyBinding {
  return {
    key,
    run: () => {
      run();
      return true;
    },
  };
}

function indentLines(view: EditorView): boolean {
  const { state } = view;
  const changes: ChangeSpec[] = [];
  const ranges: { anchor: number; head: number }[] = [];
  for (const range of state.selection.ranges) {
    if (range.empty) {
      changes.push({ from: range.from, insert: INDENT });
      ranges.push({ anchor: range.from + INDENT.length, head: range.from + INDENT.length });
      continue;
    }
    const startLine = state.doc.lineAt(range.from).number;
    const endPos = range.to > range.from && state.doc.lineAt(range.to).from === range.to ? range.to - 1 : range.to;
    const endLine = state.doc.lineAt(endPos).number;
    let addedBeforeAnchor = 0;
    let addedBeforeHead = 0;
    for (let n = startLine; n <= endLine; n += 1) {
      const line = state.doc.line(n);
      changes.push({ from: line.from, insert: INDENT });
      if (line.from <= range.anchor) addedBeforeAnchor += INDENT.length;
      if (line.from <= range.head) addedBeforeHead += INDENT.length;
    }
    ranges.push({ anchor: range.anchor + addedBeforeAnchor, head: range.head + addedBeforeHead });
  }
  const tr = state.update({ changes });
  view.dispatch(
    state.update({
      changes,
      selection: EditorSelection.create(
        ranges.map((r) => EditorSelection.range(Math.min(r.anchor, tr.newDoc.length), Math.min(r.head, tr.newDoc.length))),
        state.selection.mainIndex,
      ),
    }),
  );
  return true;
}

function dedentLines(view: EditorView): boolean {
  const { state } = view;
  const changes: ChangeSpec[] = [];
  for (const range of state.selection.ranges) {
    const startLine = state.doc.lineAt(range.from).number;
    const endPos = range.to > range.from && state.doc.lineAt(range.to).from === range.to ? range.to - 1 : range.to;
    const endLine = state.doc.lineAt(endPos).number;
    for (let n = startLine; n <= endLine; n += 1) {
      const line = state.doc.line(n);
      if (line.text.startsWith(INDENT)) changes.push({ from: line.from, to: line.from + INDENT.length });
      else if (line.text.startsWith('\t') || line.text.startsWith(' ')) changes.push({ from: line.from, to: line.from + 1 });
    }
  }
  if (changes.length > 0) view.dispatch({ changes });
  return true;
}

export function editorKeymap(commands: EditorCommands): Extension {
  // Pressing Esc lets the very next Tab move focus out of the editor (requirement 4.28).
  let tabMovesFocus = false;
  const bindings: KeyBinding[] = [
    {
      key: KEY.Escape,
      run: () => {
        tabMovesFocus = true;
        return false;
      },
    },
    {
      key: KEY.Tab,
      run: (view) => {
        if (tabMovesFocus) {
          tabMovesFocus = false;
          return false;
        }
        return indentLines(view);
      },
    },
    {
      key: `Shift-${KEY.Tab}`,
      run: (view) => {
        if (tabMovesFocus) {
          tabMovesFocus = false;
          return false;
        }
        return dedentLines(view);
      },
    },
    bind('Mod-s', () => commands.save()),
    bind('Mod-Alt-n', () => commands.newFile()),
    bind('Mod-Alt-w', () => commands.closeFile()),
    bind('Mod-Alt-o', () => commands.openFolder()),
    {
      key: 'Mod-Alt-b',
      run: (view) => {
        commands.toggleBreakpoint(view.state.doc.lineAt(view.state.selection.main.head).number);
        return true;
      },
    },
  ];

  // Match group B shortcuts by physical key code as well, so preventDefault() still runs
  // when a non-Latin IME (such as Korean Hangul) is active inside the editor.
  const codeFallback = EditorView.domEventHandlers({
    keydown(e, view) {
      if (e.key !== KEY.Escape && e.key !== KEY.Tab) tabMovesFocus = false;
      const mod = e.metaKey || e.ctrlKey;
      if (!mod || e.shiftKey) return false;
      if (!e.altKey && e.code === KEY_CODE.KeyS) {
        e.preventDefault();
        commands.save();
        return true;
      }
      if (!e.altKey) return false;
      if (e.code === KEY_CODE.KeyN) {
        e.preventDefault();
        commands.newFile();
        return true;
      }
      if (e.code === KEY_CODE.KeyW) {
        e.preventDefault();
        commands.closeFile();
        return true;
      }
      if (e.code === KEY_CODE.KeyO) {
        e.preventDefault();
        commands.openFolder();
        return true;
      }
      if (e.code === KEY_CODE.KeyB) {
        e.preventDefault();
        commands.toggleBreakpoint(view.state.doc.lineAt(view.state.selection.main.head).number);
        return true;
      }
      return false;
    },
  });

  return [Prec.high(keymap.of(bindings)), codeFallback];
}
