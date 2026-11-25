import { useState } from 'react';
import type { Snapshot } from '../../interp/types.ts';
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
  onClose: () => void;
}

function statusLabel(s: Snapshot): string {
  if (s.status === 'terminated') return `exited (${s.returnValue})`;
  return s.status;
}

export function Notebook({
  snapshot, nextLine, frameLines = [], hover, watch, watchValue, onWatch, onSelectFrame, onClose,
}: NotebookProps) {
  const [tab, setTab] = useState<Tab>('variables');
  const top = snapshot.frames[snapshot.frames.length - 1];
  const room = snapshot.status === 'terminated' ? 'exit' : `${top?.fn ?? 'main'}()`;
  const leaks = snapshot.status === 'terminated' ? snapshot.heap.filter((b) => !b.freed) : [];

  interface Row {
    key: string;
    label: string;
    detail: string;
    frameIndex?: number;
    frameLine?: number | null;
  }

  let rows: Row[] = [];
  if (tab === 'variables' && top !== undefined && snapshot.status !== 'terminated') {
    rows = Object.entries(top.vars).map(([name, value]) => ({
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
      return {
        key: `${frameIndex}-${frame.fn}`,
        label: `#${i} ${frame.fn}()`,
        detail: line === null ? varsPart : `L${line} · ${varsPart}`,
        frameIndex,
        frameLine: line,
      };
    });
  } else if (tab === 'heap') {
    rows = snapshot.heap.map((b) => {
      const state = b.freed ? 'freed' : snapshot.status === 'terminated' ? 'LEAK' : 'live';
      return {
        key: `heap-${b.id}`,
        label: `#${b.id} ${b.size} B · L${b.allocLine}`,
        detail: `${b.allocFn} · ${state}`,
      };
    });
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
                ) : tab === 'stack' && row.frameLine !== null && row.frameLine !== undefined && onSelectFrame !== undefined ? (
                  <button
                    type="button"
                    className="stack-frame-btn"
                    title={`Jump to line ${row.frameLine}`}
                    onClick={() => onSelectFrame(row.frameLine!, row.frameIndex!)}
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
