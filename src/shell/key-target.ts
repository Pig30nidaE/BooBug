// Whether a key event lands in a place that takes typed text. Browser only (reads the DOM).
// Covers CodeMirror (contenteditable), xterm (hidden textarea), the console input, the
// Value_Editor and Memory_Editor inputs, the manor code input and the wardrobe search.

const TEXT_ENTRY_SELECTOR =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

export function isTextEntryTarget(target: EventTarget | null): boolean {
  if (typeof Element === 'undefined' || !(target instanceof Element)) return false;
  if (target.closest(TEXT_ENTRY_SELECTOR) !== null) return true;
  return target instanceof HTMLElement && target.isContentEditable;
}
