// Debugger & Play/Explore mode shortcuts (O6: F-key bindings + console commands).
// Pure matcher with zero DOM dependency; never collides with EDITOR_SHORTCUTS (lists A & B).
import { KEY_CODE, type KeyCode } from '../../state/keys.ts';

export type DebuggerAction = 'continue' | 'stepOver' | 'stepIn' | 'stepOut' | 'toggleView';

export interface DebuggerShortcut {
  readonly code: KeyCode;
  readonly shift: boolean;
  readonly action: DebuggerAction;
  readonly keys: string;
  readonly label: string;
}

export const DEBUGGER_SHORTCUTS: readonly DebuggerShortcut[] = [
  { code: KEY_CODE.F5, shift: false, action: 'continue', keys: 'F5', label: 'Continue / Run' },
  { code: KEY_CODE.F10, shift: false, action: 'stepOver', keys: 'F10', label: 'Step over' },
  { code: KEY_CODE.F11, shift: false, action: 'stepIn', keys: 'F11', label: 'Step in' },
  { code: KEY_CODE.F11, shift: true, action: 'stepOut', keys: 'Shift+F11', label: 'Step out' },
  { code: KEY_CODE.F2, shift: false, action: 'toggleView', keys: 'F2', label: 'Play / Explore view' },
];

export interface KeyLike {
  readonly code: string;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
}

export function matchDebuggerShortcut(e: KeyLike): DebuggerAction | null {
  if (e.metaKey || e.ctrlKey || e.altKey) return null;
  const hit = DEBUGGER_SHORTCUTS.find((s) => s.code === e.code && s.shift === e.shiftKey);
  return hit === undefined ? null : hit.action;
}
