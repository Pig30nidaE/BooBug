// Physical key codes (KeyboardEvent.code) the manor host handles in `manor-world.ts` keyDown.
// Pure string lists with no `three` import, so tests can check other shortcuts against them.
import { KEY_CODE } from '../state/keys.ts';

// Held to walk: W A S D, the arrow keys, Shift to run.
export const MANOR_MOVE_KEYS: readonly string[] = [
  KEY_CODE.KeyW, KEY_CODE.KeyA, KEY_CODE.KeyS, KEY_CODE.KeyD,
  KEY_CODE.ArrowUp, KEY_CODE.ArrowDown, KEY_CODE.ArrowLeft, KEY_CODE.ArrowRight,
  KEY_CODE.ShiftLeft, KEY_CODE.ShiftRight,
];

// Every code the manor host reacts to: movement, E interact, X delete (Shift+X unwrap),
// Q/R turn, F reset camera, 1-7 hotbar snippets, 8 new function, 9 add include, Escape cancels a walk,
// Ctrl/Cmd+Z undo and Ctrl/Cmd+Shift+Z or Ctrl+Y redo.
export const MANOR_KEY_CODES: readonly string[] = [
  ...MANOR_MOVE_KEYS,
  KEY_CODE.KeyE, 'KeyX', 'KeyQ', 'KeyR', 'KeyF',
  'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9',
  'Escape', 'KeyZ', 'KeyY',
];
