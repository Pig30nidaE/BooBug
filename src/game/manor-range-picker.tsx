// Picks the statements a new block wraps. It takes the hotbar's place at the bottom of the
// manor: W/S or the arrow keys move the end of the active body one statement, Enter goes to
// the next body (else if / else) and places the block after the last one, Escape cancels.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createRange, rangeKeyFor, rangeReducer, type RangeKey, type RangeState } from './block-range.ts';
import { type BlockSpec, blockRows, statementUnits } from './code-patch.ts';

export interface RangeRequest {
  readonly room: string;
  // File line the block is placed after.
  readonly afterLine: number;
  // The function's source lines and the file line of the first one.
  readonly lines: readonly string[];
  readonly startLine: number;
  readonly headers: readonly string[];
  readonly labels: readonly string[];
  readonly closing: string;
}

interface Props {
  request: RangeRequest;
  onConfirm: (block: BlockSpec) => void;
  onCancel: () => void;
}

const CONTEXT_ROWS = 3;

export function ManorRangePicker({ request, onConfirm, onCancel }: Props) {
  const localAfter = request.afterLine - request.startLine + 1;
  const units = useMemo(() => statementUnits(request.lines, localAfter), [request.lines, localAfter]);
  const [range, setRange] = useState<RangeState>(() => createRange(request.headers.length, units.length));
  const box = useRef<HTMLDivElement>(null);
  const activeRow = useRef<HTMLLIElement>(null);
  const block = useMemo<BlockSpec>(() => ({
    segments: request.headers.map((header, i) => ({ header, count: range.segments[i] ?? 0 })),
    closing: request.closing,
  }), [request.headers, request.closing, range.segments]);
  const rows = useMemo(() => {
    let original = request.startLine - 1;
    return blockRows(request.lines, localAfter, block).rows.map(row => {
      const inserted = row.kind === 'header' || row.kind === 'closing';
      if (!inserted) original += 1;
      return { ...row, original: inserted ? null : original };
    });
  }, [request.lines, request.startLine, localAfter, block]);
  const first = rows.findIndex(row => row.kind === 'header');
  const last = rows.findIndex(row => row.kind === 'closing');
  const shown = rows.slice(Math.max(0, first - CONTEXT_ROWS), last + 1 + CONTEXT_ROWS);
  const activeHeader = rows.find(row => row.kind === 'header' && row.segment === range.active)?.line;
  const count = range.segments[range.active] ?? 0;
  const lastSegment = range.active === range.segments.length - 1;

  useEffect(() => { box.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => { activeRow.current?.scrollIntoView({ block: 'nearest' }); }, [range]);

  const press = (key: RangeKey) => {
    const result = rangeReducer(range, key);
    if (result.kind === 'cancel') onCancel();
    else if (result.kind === 'confirm') onConfirm(block);
    else setRange(result.state);
  };

  return (
    <div
      ref={box}
      className="manor-range"
      role="dialog"
      aria-label="Choose the statements the block wraps"
      tabIndex={0}
      onKeyDown={event => {
        const key = rangeKeyFor(event.code);
        if (key === null) return;
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat || key === 'up' || key === 'down') press(key);
      }}
    >
      <div className="manor-range-head">
        <strong data-segment={range.active % 4}>{request.labels[range.active] ?? 'body'}</strong>
        <span>{count === 0 ? 'Empty body' : `Wraps ${count} statement${count === 1 ? '' : 's'}`}
          {' · '}{range.total} after this line</span>
        {request.headers.length > 1 && (
          <span className="manor-range-steps">Body {range.active + 1} / {request.headers.length}</span>
        )}
      </div>
      <ol className="manor-range-code" aria-label="Code after placing the block">
        {shown.map(row => (
          <li
            key={row.line}
            ref={row.line === activeHeader ? activeRow : undefined}
            data-kind={row.kind}
            data-segment={row.segment === undefined ? undefined : row.segment % 4}
            data-active={row.segment === range.active}
          >
            <span className="manor-range-no">{row.original ?? '+'}</span>
            <code>{row.text === '' ? ' ' : row.text}</code>
          </li>
        ))}
      </ol>
      <div className="manor-range-foot">
        <span><kbd>W</kbd><kbd>S</kbd> Move end <kbd>Enter</kbd> {lastSegment ? 'Place' : 'Next body'}
          {' '}<kbd>Esc</kbd> Cancel</span>
        <div className="manor-composer-btns">
          <button type="button" aria-label="Wrap one statement less" disabled={count === 0}
            onClick={() => press('up')}>−</button>
          <button type="button" aria-label="Wrap one statement more" onClick={() => press('down')}>+</button>
          <button type="button" className="manor-code-save" onClick={() => press('next')}>
            {lastSegment ? 'Place' : 'Next'}
          </button>
          <button type="button" onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
