// Pure matcher for the Inspector toggle shortcut (I). No DOM, so Node tests can call it.
import { KEY_CODE } from '../state/keys.ts';

// Some browsers send keyCode 229 for keys pressed while an IME composes.
const IME_PROCESS_KEY_CODE = 229;

// The KeyboardEvent fields the matcher reads. `key` is left out on purpose: the physical
// `code` works on any layout (a Korean layout sends `ㅑ` for KeyI).
export interface ShortcutKey {
  readonly code: string;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
  readonly repeat: boolean;
  readonly isComposing: boolean;
  readonly keyCode?: number;
}

// True only for a plain, first press of KeyI outside a text entry while the Inspector
// panel is available.
export function matchInspectorShortcut(
  e: ShortcutKey,
  inTextEntry: boolean,
  available: boolean,
): boolean {
  if (e.code !== KEY_CODE.KeyI) return false;
  if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return false;
  if (e.repeat || e.isComposing || e.keyCode === IME_PROCESS_KEY_CODE) return false;
  return !inTextEntry && available;
}
