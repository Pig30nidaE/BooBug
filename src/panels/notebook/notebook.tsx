import { useEffect, useState } from 'react';
import type { Snapshot } from '../../interp/types.ts';
import { heapRows } from '../../state/heap-ledger.ts';
import type { ManorWatch } from '../../state/manor-cue.ts';

type Tab = 'variables' | 'stack' | 'heap';

export interface NotebookProps {
  snapshot: Snapshot;
  nextLine: number | null;
  frameLines?: readonly (number | null)[];
  hover: string | null;
  watch: ManorWatch | null;
  watchValue: number | undefined;
  onWatch: (name: string) => void;
  onSelectFrame?: (line: number, frameIndex: number) => void;
  onSelectHeap?: (blockId: number, allocLine: number) => void;
  onClose: () => void;
}

function statusLabel(s: Snapshot): string {
  if (s.status === 'terminated') return `exited (${s.returnValue})`;
  return s.status;
}

export function Notebook({
  snapshot, nextLine, frameLines = [], hover, watch, watchValue, onWatch, onSelectFrame, onSelectHeap, onClose,
}: NotebookProps) {
  const [tab, setTab] = useState<Tab>('variables');
  const [selectedFrame, setSelectedFrame] = useState<number | null>(null);
  // Reset inspected frame to the active top frame whenever the snapshot changes.
  useEffect(() => {
    setSelectedFrame(null);
  }, [snapshot]);

  const topIndex = snapshot.frames.length - 1;
  const activeFrameIndex =
    selectedFrame !== null && selectedFrame >= 0 && selectedFrame < snapshot.frames.length
      ? selectedFrame
      : topIndex;
  const inspected = snapshot.frames[activeFrameIndex];
  const top = snapshot.frames[topIndex];
  const room = snapshot.status === 'terminated' ? 'exit' : `${inspected?.fn ?? top?.fn ?? 'main'}()`;
  const ledger = heapRows(snapshot);
  const leaks = ledger.filter((b) => b.status === 'leak');

  interface Row {
    key: string;
    label: string;
    detail: string;
    frameIndex?: number;
    frameLine?: number | null;
    heapId?: number;
    allocLine?: number;
    isLeak?: boolean;
  }

  let rows: Row[] = [];
  if (tab === 'variables' && inspected !== undefined && snapshot.status !== 'terminated') {
    rows = Object.entries(inspected.vars).map(([name, value]) => ({
      key: name,
      label: name,
      detail: String(value),
    }));
  } else if (tab === 'stack') {
    const count = snapshot.frames.length;
    rows = [...snapshot.frames].reverse().map((frame, i) => {
      const frameIndex = count - 1 - i;
      const line = frameLines[frameIndex] ?? null;
      const varCount = Object.keys(frame.vars).length;
      const varsPart = varCount === 0 ? '—' : `${varCount} vars`;
      const loc =
        line === null
          ? varsPart
          : frame.file
            ? `${frame.file}:${line} · ${varsPart}`
            : `L${line} · ${varsPart}`;
      return {
        key: `${frameIndex}-${frame.fn}`,
        label: `#${i} ${frame.fn}()`,
        detail: loc,
        frameIndex,
        frameLine: line,
      };
    });
  } else if (tab === 'heap') {
    rows = ledger.map((b) => ({
      key: `heap-${b.id}`,
      label: `#${b.id} ${b.size} B · L${b.allocLine}`,
      detail: `${b.allocFn} · ${b.status === 'leak' ? 'LEAK' : b.status}`,
      heapId: b.id,
      allocLine: b.allocLine,
      isLeak: b.status === 'leak',
    }));
  }

  return (
    <div className="inspector" data-testid="inspector">
      <div className="insp-head">
        <span className="pixel">Inspector: {room}</span>
        <button type="button" className="btn-icon" title="Close inspector" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="insp-body">
        <div className="banner">
          <div>
            <small>Next line</small>
            <strong style={{ color: 'var(--green)' }}>{nextLine ?? '—'}</strong>
          </div>
          <div style={{ textAlign: 'right' }}>
            <small>Status</small>
            <strong
              style={{ color: snapshot.status === 'running' ? 'var(--text)' : 'var(--orange)' }}
            >
              {statusLabel(snapshot)}
            </strong>
          </div>
        </div>
        <div className="tabs">
          {(['variables', 'stack', 'heap'] as const).map((name) => (
            <button
              key={name}
              type="button"
              className={tab === name ? 'on' : ''}
              onClick={() => setTab(name)}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="kv" data-testid="frames">
          {rows.length === 0 ? (
            <div className="empty">nothing here</div>
          ) : (
            rows.map((row) => (
              <div key={row.key}>
                {tab === 'variables' ? (
                  <button
                    type="button"
                    aria-label={`Watch ${row.label}`}
                    title={`Toggle watch for ${row.label}`}
                    aria-pressed={watch?.fn === top?.fn && watch?.name === row.label}
                    onClick={() => onWatch(row.label)}
                  >
                    {row.label}
                  </button>
                ) : tab === 'stack' && row.frameLine !== null && row.frameLine !== undefined ? (
                  <button
                    type="button"
                    className={`stack-frame-btn ${row.frameIndex === activeFrameIndex ? 'active' : ''}`}
                    title={`Inspect frame & jump to line ${row.frameLine}`}
                    onClick={() => {
                      setSelectedFrame(row.frameIndex!);
                      onSelectFrame?.(row.frameLine!, row.frameIndex!);
                    }}
                  >
                    {row.label}
                  </button>
                ) : tab === 'heap' && row.heapId !== undefined && onSelectHeap !== undefined ? (
                  <button
                    type="button"
                    className={`heap-row-btn ${row.isLeak ? 'leak' : ''}`}
                    title={`Inspect heap block #${row.heapId} (allocated on line ${row.allocLine})`}
                    onClick={() => onSelectHeap(row.heapId!, row.allocLine!)}
                  >
                    {row.label}
                  </button>
                ) : (
                  <span>{row.label}</span>
                )}
                <span>{row.detail}</span>
              </div>
            ))
          )}
        </div>
        {watch !== null && (
          <p className="hover-note" data-testid="watch">
            {watch.fn}().{watch.name} = {watchValue ?? 'out of scope'}
          </p>
        )}
        {leaks.length > 0 && hover === null && (
          <div className="hover-note">
            {leaks.length} block(s) never freed. Hover a pile on the map for details.
          </div>
        )}
        {hover !== null && (
          <div className="hover-note" data-testid="hover">
            {hover}
          </div>
        )}
      </div>
    </div>
  );
}
