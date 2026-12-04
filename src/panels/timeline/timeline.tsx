import { useEffect, useRef, useState } from 'react';
import type { Snapshot } from '../../interp/types.ts';
import type { RewindBench } from '../../state/bench.ts';
import { type TimelineEvent, liveHeapBytes } from '../../state/timeline-events.ts';

// Rows rendered around the selected step; keeps long runs (up to 10,000 steps) cheap.
const LOG_WINDOW = 120;
const SPEEDS = [1, 2, 4] as const;

export interface TimelineProps {
  events: readonly TimelineEvent[];
  log: readonly Snapshot[];
  selected: number;
  // Line the next step will run (or the error line); falls back to the last event's line.
  pcLine: number | null;
  lastRewindMs: number | null;
  bench: RewindBench | null;
  onSelect: (step: number) => void;
  onBench: () => void;
  // Re-enter a live interactive LLDB session from the currently selected tape frame (§6-3).
  onReenter?: (step: number) => void;
  reentering?: boolean;
  // Panel height in px; the parent's resize handle changes it.
  height?: number;
  onClose?: () => void;
}

function pct(step: number, last: number): string {
  return `${last === 0 ? 0 : (step / last) * 100}%`;
}

function markerKind(e: TimelineEvent, log: readonly Snapshot[]): string | null {
  if (e.kind === 'exit') return log[e.step].heap.some((b) => !b.freed) ? 'leak' : null;
  if (e.kind === 'alloc' || e.kind === 'free' || e.kind === 'error' || e.kind === 'call') {
    return e.kind;
  }
  return null;
}

export function Timeline(props: TimelineProps) {
  const {
    events,
    log,
    selected,
    pcLine,
    lastRewindMs,
    bench,
    onSelect,
    onBench,
    onReenter,
    reentering = false,
    onClose,
  } = props;
  const last = log.length - 1;
  const current = log[selected];
  const listRef = useRef<HTMLDivElement>(null);
  const [replaying, setReplaying] = useState(false);
  const [speedIndex, setSpeedIndex] = useState(0);
  const speed = SPEEDS[speedIndex];
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  // VHS-style tape replay through recorded snapshots (§2-1, §6-3).
  useEffect(() => {
    if (!replaying) return undefined;
    const timer = window.setInterval(() => {
      if (selectedRef.current >= last) {
        setReplaying(false);
        return;
      }
      onSelect(selectedRef.current + 1);
    }, Math.round(420 / speed));
    return () => window.clearInterval(timer);
  }, [replaying, speed, last, onSelect]);

  const status =
    current.status === 'running'
      ? selected < last
        ? 'REWOUND'
        : 'PAUSED'
      : current.status === 'terminated'
        ? 'EXITED'
        : 'ERROR';
  const from = Math.max(0, selected - LOG_WINDOW / 2);
  const rows = events.slice(from, from + LOG_WINDOW);
  const firstAlloc = events.find((e) => e.kind === 'alloc');
  const hot = events.find((e) => e.kind === 'error' || markerKind(e, log) === 'leak');

  useEffect(() => {
    listRef.current
      ?.querySelector('.log-row.on')
      ?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  return (
    <section className="timeline" style={props.height === undefined ? undefined : { height: props.height }}>
      <div className="tl-head">
        <div className="group tl-summary">
          <span className="tl-title">
            <span className="tl-icon">◷</span>Execution timeline
          </span>
          <span className="step-count" data-testid="status">
            Step {selected} / {last} · {current.status}
            {current.status === 'terminated' ? ` · returned ${current.returnValue}` : ''}
          </span>
        </div>
        <div className="tl-controls" role="group" aria-label="Timeline controls" tabIndex={0}>
          <button
            type="button"
            className="btn-rewind"
            onClick={() => {
              setReplaying(false);
              onSelect(0);
            }}
          >
            ⏪ REWIND
          </button>
          <button
            type="button"
            className={`btn-chip ${replaying ? 'green' : ''}`}
            disabled={last === 0}
            title="Play or pause recorded tape replay"
            onClick={() => {
              if (!replaying && selected >= last) onSelect(0);
              setReplaying((v) => !v);
            }}
          >
            {replaying ? '⏸ PAUSE' : '▶ REPLAY'}
          </button>
          <button
            type="button"
            className="btn-chip"
            title="Tape replay speed"
            onClick={() => setSpeedIndex((i) => (i + 1) % SPEEDS.length)}
          >
            {speed}x
          </button>
          {onReenter !== undefined && (
            <button
              type="button"
              className="btn-chip"
              disabled={reentering}
              title={import.meta.env.MODE === 'demo'
                ? 'Resume the simulated trace from this recorded step'
                : 'Re-enter live LLDB from this tape step (allows jump, until, return, expr)'}
              onClick={() => {
                setReplaying(false);
                onReenter(selected);
              }}
            >
              {reentering ? 'Re-entering…' : '↻ Re-enter here'}
            </button>
          )}
          <button
            type="button"
            className="btn-icon"
            title="Step back"
            disabled={selected === 0}
            onClick={() => {
              setReplaying(false);
              onSelect(selected - 1);
            }}
          >
            ⏮
          </button>
          <button
            type="button"
            className="btn-icon"
            title="Step forward in history"
            disabled={selected === last}
            onClick={() => {
              setReplaying(false);
              onSelect(selected + 1);
            }}
          >
            ⏭
          </button>
          <div className="divider" />
          <span className="chip plain" data-testid="rewind">
            Last rewind: {lastRewindMs === null ? '-' : `${lastRewindMs.toFixed(3)} ms`}
          </span>
          <button type="button" className="chip plain" onClick={onBench}>
            Run 100 rewinds
          </button>
          {bench !== null && (
            <span className="chip" data-testid="bench">
              {bench.count} rewinds: median {bench.medianMs.toFixed(3)} ms, max{' '}
              {bench.maxMs.toFixed(3)} ms, total {bench.totalMs.toFixed(3)} ms
            </span>
          )}
          <span className="chip plain">Heap: {liveHeapBytes(current)} B live</span>
          <span
            className={`badge ${status === 'ERROR' || status === 'EXITED' ? 'orange' : 'gold'}`}
          >
            {status} // line {pcLine ?? events[selected]?.line ?? '—'}
          </span>
        </div>
        {onClose !== undefined && (
          <button type="button" className="btn-icon tl-close" title="Close timeline" onClick={onClose}>
            ×
          </button>
        )}
      </div>

      <div className="scrub">
        <div className="track">
          <div className="rail" />
          <div className="fill" style={{ width: pct(selected, last) }} />
          {events.map((e) => {
            const kind = markerKind(e, log);
            if (kind === null) return null;
            return (
              <button
                key={`m${e.step}`}
                type="button"
                className={`marker ${kind}`}
                style={{ left: pct(e.step, last) }}
                title={`Step ${e.step}: ${e.text}`}
                onClick={() => onSelect(e.step)}
              >
                {kind === 'leak' || kind === 'error' ? '!' : ''}
              </button>
            );
          })}
          <input
            id="timeline"
            type="range"
            min={0}
            max={last}
            value={selected}
            onChange={(ev) => onSelect(Number(ev.target.value))}
          />
          <div className="thumb" style={{ left: pct(selected, last) }} />
        </div>
        <div className="tl-legend">
          <span>Step 0 (main)</span>
          {firstAlloc !== undefined && <span>Step {firstAlloc.step} [first malloc]</span>}
          <span className="now">Step {selected} [current]</span>
          {hot !== undefined && (
            <span className="hot">
              Step {hot.step} [{hot.kind === 'error' ? 'error' : 'leak at exit'}]
            </span>
          )}
          <span>
            Step {last} ({current.status === 'running' && selected === last ? 'now' : 'end'})
          </span>
        </div>
      </div>

      <div className="log" ref={listRef}>
        {rows.map((e) => (
          <button
            key={e.step}
            type="button"
            className={`log-row ${e.step === selected ? 'on' : ''}`}
            onClick={() => onSelect(e.step)}
          >
            <span className="t">#{String(e.step).padStart(4, '0')}</span>
            <span className={`k ${e.kind}`}>[{e.kind.toUpperCase()}]</span>
            <span className="msg">
              {e.line === null ? '' : `L${e.line} `}
              {e.text}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
