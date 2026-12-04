// Shared keyboard key (KeyboardEvent.key) and physical key code (KeyboardEvent.code) constants.
// Pure string constants so state/, panels/, game/ and shell/ never scatter raw key literals.

export const KEY = {
  Enter: 'Enter',
  Escape: 'Escape',
  Tab: 'Tab',
  Space: ' ',
  Delete: 'Delete',
  F1: 'F1',
  F2: 'F2',
  F5: 'F5',
  F10: 'F10',
  F11: 'F11',
  ArrowUp: 'ArrowUp',
  ArrowDown: 'ArrowDown',
  ArrowLeft: 'ArrowLeft',
  ArrowRight: 'ArrowRight',
  Home: 'Home',
  End: 'End',
} as const;

export type Key = (typeof KEY)[keyof typeof KEY];

export const KEY_CODE = {
  KeyA: 'KeyA',
  KeyB: 'KeyB',
  KeyD: 'KeyD',
  KeyE: 'KeyE',
  KeyI: 'KeyI',
  KeyN: 'KeyN',
  KeyO: 'KeyO',
  KeyS: 'KeyS',
  KeyW: 'KeyW',
  Space: 'Space',
  F1: 'F1',
  F2: 'F2',
  F5: 'F5',
  F10: 'F10',
  F11: 'F11',
  ArrowUp: 'ArrowUp',
  ArrowDown: 'ArrowDown',
  ArrowLeft: 'ArrowLeft',
  ArrowRight: 'ArrowRight',
  ShiftLeft: 'ShiftLeft',
  ShiftRight: 'ShiftRight',
} as const;

export type KeyCode = (typeof KEY_CODE)[keyof typeof KEY_CODE];
