// The statement the explorer aims at while editing: its code, and what X deletes. The code
// panel marks the same lines.
import { useMemo } from 'react';
import { deletionRange, unwrapPlan } from './code-patch.ts';
import type { RoomSource } from './room-plan.ts';

interface Props {
  source: RoomSource;
  // File line the explorer aims at.
  line: number;
  deletable: boolean;
}

export function ManorCodeView({ source, line, deletable }: Props) {
  const local = line - source.startLine + 1;
  const remove = useMemo(
    () => (deletable ? deletionRange(source.lines, local) : null),
    [source.lines, local, deletable],
  );
  const unwrap = useMemo(
    () => (deletable ? unwrapPlan(source.lines, local) : null),
    [source.lines, local, deletable],
  );
  const code = (source.lines[local - 1] ?? '').trim();
  const lines = remove === null ? 0 : remove.endLine - remove.startLine + 1;
  const what = lines > 1 ? `selected block · ${lines} lines` : 'selected line';

  return (
    <section className="manor-code-view" aria-label="Selected line">
      <span className="manor-code-view-label">Selected line</span>
      <code>{code || ' '}</code>
      <div className="manor-code-view-keys">
        {remove !== null && <span data-kind="delete"><kbd>X</kbd> Delete {what}</span>}
        {unwrap !== null && (
          <span data-kind="unwrap">
            <kbd>⇧X</kbd> Remove {unwrap.kind === 'block' ? '{ }' : unwrap.kind} only, keep{' '}
            {unwrap.kept} statement{unwrap.kept === 1 ? '' : 's'}
          </span>
        )}
        <span data-kind="insert"><kbd>1–7</kbd> Insert below</span>
      </div>
    </section>
  );
}
