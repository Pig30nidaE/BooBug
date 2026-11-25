// Group B editor shortcuts. Attached inside the editor only, so they run only with editor focus.
import { Prec } from '@codemirror/state';
import { type KeyBinding, keymap } from '@codemirror/view';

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

export function editorKeymap(commands: EditorCommands) {
  const bindings: KeyBinding[] = [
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
  return Prec.high(keymap.of(bindings));
}
