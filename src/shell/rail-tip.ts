// Tooltip text of a left rail panel button. Pure, so Node tests can check it.

// `shortcut` is shown in parentheses after the label, e.g. 'Inspector (I) · hide'.
export function railTip(
  label: string,
  shortcut: string | undefined,
  available: boolean,
  on: boolean,
): string {
  const name = shortcut === undefined ? label : `${label} (${shortcut})`;
  if (!available) return `${name} · needs a running file`;
  return on ? `${name} · hide` : `${name} · show`;
}
