// Editor shortcuts shown in the help screen. Mod is Ctrl on Windows/Linux and Cmd on macOS.
// Group A comes from CodeMirror basicSetup; group B is added by panels/editor/editor-keymap.ts.
// All of them work only while the editor has keyboard focus.

export interface ShortcutEntry {
  readonly group: 'A' | 'B';
  readonly action: string;
  readonly keys: string;
  readonly macKeys?: string;
}

export const EDITOR_SHORTCUTS: readonly ShortcutEntry[] = [
  { group: 'A', action: 'Undo', keys: 'Mod+Z' },
  { group: 'A', action: 'Redo', keys: 'Mod+Y', macKeys: 'Cmd+Shift+Z' },
  { group: 'A', action: 'Toggle line comment', keys: 'Mod+/' },
  { group: 'A', action: 'Toggle block comment', keys: 'Alt+Shift+A', macKeys: 'Ctrl+Shift+A' },
  { group: 'A', action: 'Find and replace', keys: 'Mod+F' },
  { group: 'A', action: 'Next match', keys: 'Mod+G or F3' },
  { group: 'A', action: 'Previous match', keys: 'Mod+Shift+G or Shift+F3' },
  { group: 'A', action: 'Select next occurrence', keys: 'Mod+D' },
  { group: 'A', action: 'Select all occurrences', keys: 'Mod+Shift+L' },
  { group: 'A', action: 'Go to line', keys: 'Mod+Alt+G' },
  { group: 'A', action: 'Move line up or down', keys: 'Alt+Up / Alt+Down' },
  { group: 'A', action: 'Copy line up or down', keys: 'Shift+Alt+Up / Shift+Alt+Down' },
  { group: 'A', action: 'Delete line', keys: 'Mod+Shift+K' },
  { group: 'A', action: 'Indent or outdent', keys: 'Tab, Mod+] / Mod+[' },
  { group: 'A', action: 'Go to matching bracket', keys: 'Mod+Shift+\\' },
  { group: 'A', action: 'Add cursor above or below', keys: 'Mod+Alt+Up / Mod+Alt+Down' },
  {
    group: 'A',
    action: 'Fold or unfold',
    keys: 'Ctrl+Shift+[ / Ctrl+Shift+]',
    macKeys: 'Cmd+Alt+[ / Cmd+Alt+]',
  },
  { group: 'A', action: 'Leave the editor', keys: 'Esc, then Tab' },
  { group: 'B', action: 'Save', keys: 'Mod+S' },
  { group: 'B', action: 'Toggle breakpoint on the caret line', keys: 'Mod+Alt+B' },
  { group: 'B', action: 'New file in project folder', keys: 'Mod+Alt+N' },
  { group: 'B', action: 'Close file', keys: 'Mod+Alt+W' },
  { group: 'B', action: 'Open folder', keys: 'Mod+Alt+O' },
];
