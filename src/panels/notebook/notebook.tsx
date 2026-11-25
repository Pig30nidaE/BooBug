import { useState } from 'react';
import type { Snapshot } from '../../interp/types.ts';
import type { ManorWatch } from '../../state/manor-cue.ts';

type Tab = 'variables' | 'stack' | 'heap';

export interface NotebookProps {
  snapshot: Snapshot;
  nextLine: number | null;
  hover: string | null;
  watch: ManorWatch | null;
  watchValue: number | undefined;
  onWatch: (name: string) => void;
  onClose: () => void;
}

function statusLabel(s: Snapshot): string {
  if (s.status === 'terminated') return `exited (${s.returnValue})`;
  return s.status;
}

export function Notebook({
  snapshot, nextLine, hover, watch, watchValue, onWatch, onClose,
}: NotebookProps) {
  const [tab, setTab] = useState<Tab>('variables');
  const top = snapshot.frames[snapshot.frames.length - 1];
  const room = snapshot.status === 'terminated' ? 'exit' : `${top?.fn ?? 'main'}()`;
  const leaks = snapshot.status === 'terminated' ? snapshot.heap.filter((b) => !b.freed) : [];

  let rows: [string, string][] = [];
  if (tab === 'variables' && top !== undefined && snapshot.status !== 'terminated') {
    rows = Object.entries(top.vars).map(([name, value]) => [name, String(value)]);
  } else if (tab === 'stack') {
    rows = [...snapshot.frames].reverse().map((frame, i) => [
      `#${i} ${frame.fn}()`,
      Object.keys(frame.vars).length === 0 ? '—' : `${Object.keys(frame.vars).length} vars`,
    ]);
  } else if (tab === 'heap') {
    rows = snapshot.heap.map((b) => {
      const state = b.freed ? 'freed' : snapshot.status === 'terminated' ? 'LEAK' : 'live';
      return [`#${b.id} ${b.size} B · L${b.allocLine}`, `${b.allocFn} · ${state}`];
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
            rows.map(([k, v]) => (
              <div key={k}>
                {tab === 'variables' ? (
                  <button type="button" aria-label={`Watch ${k}`}
                    title={`Toggle watch for ${k}`}
                    aria-pressed={watch?.fn === top?.fn && watch?.name === k}
                    onClick={() => onWatch(k)}>
                    {k}
                  </button>
                ) : <span>{k}</span>}
                <span>{v}</span>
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
