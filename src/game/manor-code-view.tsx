// The code of the room the explorer is in while editing: the aimed statement, the lines X
// deletes, and where new code from the hotbar goes.
import { useEffect, useMemo, useRef } from 'react';
import { deletionRange, insertionPoint } from './code-patch.ts';
import type { RoomSource } from './room-plan.ts';

interface Props {
  source: RoomSource;
  // File line the explorer aims at.
  line: number;
  deletable: boolean;
  collapsed: boolean;
  onToggle: () => void;
}

export function ManorCodeView({ source, line, deletable, collapsed, onToggle }: Props) {
  const local = line - source.startLine + 1;
  const { remove, insertAfter } = useMemo(() => {
    const range = deletable ? deletionRange(source.lines, local) : null;
    return { remove: range, insertAfter: insertionPoint(source.lines, local).index };
  }, [source.lines, local, deletable]);
  const aimed = useRef<HTMLLIElement>(null);
  useEffect(() => { aimed.current?.scrollIntoView({ block: 'nearest' }); }, [line, collapsed]);
  const span = remove === null ? '' : remove.startLine === remove.endLine
    ? `L${remove.startLine + source.startLine - 1}`
    : `L${remove.startLine + source.startLine - 1}–${remove.endLine + source.startLine - 1}`;
  const lines = remove === null ? 0 : remove.endLine - remove.startLine + 1;

  return (
    <section className="manor-code-view" aria-label={`Code of ${source.fn}()`} data-collapsed={collapsed}>
      <header>
        <strong>{source.fn}()</strong>
        {remove !== null && (
          <span className="manor-code-view-delete">
            <kbd>X</kbd> deletes {span}{lines > 1 ? ` · ${lines} lines` : ''}
          </span>
        )}
        <button type="button" aria-expanded={!collapsed} onClick={onToggle}>
          {collapsed ? 'Show code' : 'Hide'}
        </button>
      </header>
      {!collapsed && (
        <ol>
          {source.lines.map((text, i) => {
            const n = i + 1;
            const deleted = remove !== null && n >= remove.startLine && n <= remove.endLine;
            // A `} else …` line keeps its `}`, so only the rest of it is deleted.
            const keeps = deleted && remove.keepsClose && n === remove.startLine;
            return (
              <li
                key={n}
                ref={n === local ? aimed : undefined}
                data-delete={deleted || undefined}
                data-aim={n === local || undefined}
                data-insert-after={n === insertAfter || undefined}
              >
                <span className="manor-code-view-no">{source.startLine + i}</span>
                <code>{keeps ? <><span>{text.match(/^\s*\}/)?.[0]}</span><del>
                  {text.replace(/^\s*\}/, '')}</del></> : deleted ? <del>{text || ' '}</del> : text || ' '}</code>
              </li>
            );
          })}
        </ol>
      )}
      {!collapsed && (
        <footer>
          <span className="manor-code-view-key" data-kind="delete" /> X deletes
          <span className="manor-code-view-key" data-kind="insert" /> 1–7 insert below
        </footer>
      )}
    </section>
  );
}
