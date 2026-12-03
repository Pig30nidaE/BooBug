import { useEffect, useMemo, useRef, useState } from 'react';
import { listCodingTargets, replaceCodingTarget } from '../../state/coding-targets.ts';
import type { WorkspaceFile } from '../../state/types.ts';

interface Props {
  file: WorkspaceFile;
  room: string;
  selectedName?: string;
  baseline: string;
  native: boolean;
  busy: boolean;
  error: string | null;
  onEdit(text: string): void;
  onCode(line: number): void;
  onApply(): void;
  onCancel(): void;
  onClose(): void;
}

// Both the object controls and CodeMirror update the workspace's one source draft.
export function CodingWorkbench({
  file, room, selectedName, baseline, native, busy, error,
  onEdit, onCode, onApply, onCancel, onClose,
}: Props) {
  const targets = useMemo(() => listCodingTargets(file).filter(target =>
    target.room === room), [file, room]);
  const [notice, setNotice] = useState<{
    message: string; source: WorkspaceFile; baseline: string;
  } | null>(null);
  const currentNotice = notice?.source === file && notice.baseline === baseline
    ? notice.message : null;
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = panel.current;
    const first = element?.querySelector<HTMLElement>('[data-selected="true"] input') ??
      element?.querySelector<HTMLElement>('input') ??
      element?.querySelector<HTMLElement>('button');
    first?.focus({ preventScroll: true });
  }, []);
  const changed = file.text !== baseline;
  const changes = useMemo(() => {
    const before = baseline.split('\n');
    const after = file.text.split('\n');
    const rows: { line: number; before: string; after: string }[] = [];
    for (let i = 0; i < Math.max(before.length, after.length); i++) {
      if (before[i] !== after[i]) rows.push({
        line: i + 1, before: before[i] ?? '', after: after[i] ?? ''
      });
    }
    return rows;
  }, [baseline, file.text]);

  return (
    <section ref={panel} className="coding-workbench" aria-label="Coding workbench"
      onKeyDown={event => {
        if (event.key === 'Escape') { event.stopPropagation(); onClose(); }
      }}>
      <header>
        <div><span>Workbench</span><h2>{room}()</h2></div>
        <button type="button" aria-label="Close workbench" onClick={onClose}>×</button>
      </header>
      <p className="workbench-intro">Shape the code. Apply to see what changes.</p>
      <div className="workbench-tools">
        {targets.map(target => (
          <div className="workbench-control" key={target.from}
            data-selected={selectedName === target.name}>
            <label htmlFor={'coding-value-' + target.from}>
              <strong>{target.name}</strong>
              <span>{target.kind === 'declaration' ? 'Initial value' :
                target.kind === 'allocation' ? 'Allocation size' : 'Comparison value'}</span>
            </label>
            <input id={'coding-value-' + target.from} type="number" step="1"
              aria-label={target.name + ' ' + (target.kind === 'declaration' ? 'initial value' :
                target.kind === 'allocation' ? 'allocation size' : 'comparison value')}
              value={target.value} disabled={busy || file.readOnly}
              onChange={event => {
                if (event.currentTarget.value === '') return;
                const result = replaceCodingTarget(file, target, event.currentTarget.valueAsNumber);
                if (result.ok) { setNotice(null); onEdit(result.text); }
                else setNotice({ message: result.reason, source: file, baseline });
              }} />
            <button type="button" className="workbench-source" onClick={() => onCode(target.line)}>
              Edit line {target.line}
            </button>
          </div>
        ))}
        {targets.length === 0 && <p>This source needs direct code editing.</p>}
      </div>
      <button type="button" className="workbench-open-code"
        onClick={() => onCode(targets[0]?.line ?? 1)}>
        Open code editor
      </button>
      <div className="workbench-preview" aria-label="Source change preview">
        <strong>{changed ? 'Draft changes' : 'No draft changes'}</strong>
        {changes.slice(0, 12).map(row => <div className="workbench-diff" key={row.line}>
          <span>Line {row.line}</span>
          <del>{row.before || ' '}</del><ins>{row.after || ' '}</ins>
        </div>)}
        {changes.length > 12 && <p>{changes.length - 12} more changed lines in the editor.</p>}
        <small>Recorded values stay unchanged until you apply.</small>
      </div>
      {(error || currentNotice) && (
        <p className="workbench-error" role="alert">{error ?? currentNotice}</p>
      )}
      <footer>
        <p>{native ? 'Runs again from the start.' : 'Keeps earlier steps when possible.'}</p>
        <div>
          <button type="button" onClick={onCancel}
            disabled={!changed || busy}>Discard draft</button>
          <button type="button" className="workbench-apply" onClick={onApply}
            disabled={!changed || busy || file.readOnly}>
            {busy ? 'Recording…' : native ? 'Apply and run again' : 'Apply changes'}
          </button>
        </div>
      </footer>
    </section>
  );
}
