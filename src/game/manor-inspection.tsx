import { useEffect, useRef } from 'react';
import type { ObservedValue, Snapshot } from '../interp/types.ts';
import type { NextInstruction } from '../state/manor-debug.ts';
import { frameValues, valueLabel } from '../state/manor-execution.ts';
import type { ExecutionBeat } from '../state/manor-execution.ts';
import type { ManorInspection } from './manor-stage-model.ts';

interface Props {
  snapshot: Snapshot;
  execution: ExecutionBeat | null;
  selection: ManorInspection;
  source: NextInstruction | null;
  onSelect: (selection: ManorInspection) => void;
  onClose: () => void;
  onSource: (room: string, line?: number, file?: string) => void;
  onEdit: (room: string, name?: string, file?: string) => void;
}

function RecordedValue({ value }: { value: ObservedValue }) {
  return <>
    <span>{value.kind === 'unavailable' ? 'Not observed' : valueLabel(value)}</span>
    {value.kind === 'aggregate' && value.children && <details>
      <summary>Recorded members</summary>
      <dl>{Object.entries(value.children).map(([name, child]) => <div key={name}>
        <dt><code>{name}: {child.type}</code></dt>
        <dd><RecordedValue value={child} /></dd>
      </div>)}</dl>
    </details>}
  </>;
}

export function ManorInspectionPanel({ snapshot, execution, selection, source,
  onSelect, onClose, onSource, onEdit }: Props) {
  const panel = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { closeButton.current?.focus({ preventScroll: true }); }, []);
  const frame = snapshot.frames[selection.frameIndex];
  const values = frame ? Object.entries(frameValues(frame)) : [];
  const liveHeap = snapshot.heap.filter(block => !block.freed);
  useEffect(() => {
    panel.current?.querySelector('[data-inspected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [selection, snapshot]);

  return <section ref={panel} id="manor-inspection" className="manor-journal"
    aria-label="Recorded state inspector" data-expanded="true">
    <header className="manor-journal-step">
      <strong>Inspect recorded state</strong>
      <button ref={closeButton} type="button" aria-label="Close execution details" onClick={onClose}>Close</button>
    </header>
    <small>Step {snapshot.step} · Read only · Execution stays in {snapshot.frames.at(-1)?.fn ?? 'the finished program'}</small>
    {snapshot.frames.length > 0 && <label className="manor-frame-picker">Call frame
      <select value={selection.frameIndex} onChange={event => onSelect({ frameIndex: Number(event.currentTarget.value) })}>
        {snapshot.frames.map((item, index) => <option key={item.id ?? index} value={index}>
          {index + 1} · {item.fn}() · {item.id ?? `Depth ${index + 1}`}{index === snapshot.frames.length - 1 ? ' · Executing' : ''}
        </option>)}
      </select>
    </label>}
    {frame && <>
      <div className="manor-inspected-source">
        <strong>{frame.fn}() · {frame.id ?? `Depth ${selection.frameIndex + 1}`}</strong>
        {source ? <>
          <button type="button" onClick={() => onSource(source.room, source.line, source.file)}>
            {source.file ? `${source.file}:` : 'Line '}{source.line} · Open source
          </button>
          {source.source !== undefined ? <pre><code>{source.source}</code></pre>
            : <span>Accepted source text is unavailable.</span>}
        </> : <span>Recorded source location is unavailable.</span>}
      </div>
      <section className="manor-inspection-values" aria-label="Frame values">
        {values.length === 0 ? <p>No values recorded in this frame.</p> : values.map(([name, value]) =>
          <div key={name} data-inspected={selection.name === name && selection.blockId === undefined}>
            <strong><code>{name}</code></strong><small>{value.type}</small>
            <div><RecordedValue value={value} /></div>
            {value.target && <button type="button" onClick={() => onSelect({ frameIndex: selection.frameIndex, name, blockId: value.target!.blockId })}>
              Inspect block #{value.target.blockId}
            </button>}
            <button type="button" onClick={() => onEdit(frame.fn, name, frame.file)}>Edit {name} in source</button>
          </div>)}
      </section>
      <button type="button" onClick={() => onEdit(frame.fn, undefined, frame.file)}>Edit function source</button>
    </>}
    <section className="manor-inspection-heap" aria-label="Recorded heap">
      <h3>Heap · {liveHeap.length} live · {liveHeap.reduce((bytes, block) => bytes + block.size, 0)} B · {snapshot.heap.length - liveHeap.length} freed</h3>
      {selection.blockId !== undefined && !snapshot.heap.some(block => block.id === selection.blockId) &&
        <p>Block #{selection.blockId} was not recorded in this snapshot.</p>}
      {snapshot.heap.length === 0 ? <p>No heap blocks recorded.</p> : snapshot.heap.map(block =>
        <div key={block.id} data-inspected={selection.blockId === block.id}>
          <strong>Block #{block.id} · {block.size} B · {block.freed ? 'Freed' : snapshot.status === 'terminated' ? 'Live at exit · Leak' : 'Live'}</strong>
          {block.address && <code>{block.address}</code>}
          <span>{block.freed ? 'Storage released' : block.bytes
            ? `Recorded bytes: ${block.bytes.map(byte => byte.toString(16).padStart(2, '0')).join(' ')}${block.bytesTruncated ? ' … (partial)' : ''}`
            : 'Contents not observed'}</span>
          <button type="button" onClick={() => onSource(block.allocFn, block.allocLine, block.allocFile)}>
            Open allocation · {block.allocFile ?? block.allocFn}:{block.allocLine}
          </button>
        </div>)}
    </section>
    {snapshot.stdout && <details className="manor-journal-output"><summary>Recorded output</summary>
      <pre>{snapshot.stdout}</pre></details>}
    {execution && execution.changes.length > 0 && <details open className="manor-inspection-changes">
      <summary>All {execution.changes.length} observed changes</summary>
      <ol className="manor-change-list">{execution.changes.map(change => <li key={change.id}>
        <strong>{change.name}</strong><span>{change.before ?? 'First observed'} → {change.after}</span>
        <small>{change.room}() · {change.frameId || change.kind}</small>
      </li>)}</ol>
    </details>}
  </section>;
}
