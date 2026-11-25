// Group B editor shortcuts. Attached inside the editor only, so they run only with editor focus.
import { Prec } from '@codemirror/state';
import { type KeyBinding, keymap } from '@codemirror/view';

export interface EditorCommands {
  save(): void;
}

export function editorKeymap(commands: EditorCommands) {
  const bindings: KeyBinding[] = [
    {
      key: 'Mod-s',
      // Returning true makes CodeMirror call preventDefault, so the browser save page stays closed.
      run: () => {
        commands.save();
        return true;
      },
    },
  ];
  return Prec.high(keymap.of(bindings));
}
