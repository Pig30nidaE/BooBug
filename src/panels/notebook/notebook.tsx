import { Fragment, useEffect, useRef, useState } from 'react';
import type { FocusEvent } from 'react';
import type { Frame, HeapBlock, ObservedValue, Snapshot } from '../../interp/types.ts';
import { heapRows } from '../../state/heap-ledger.ts';
import type { ManorWatch } from '../../state/manor-cue.ts';
import {
  buildAddressWrite,
  buildHeapWrite,
  byteRows,
  formatBytes,
  HEAP_READ_ONLY_TITLE,
  heapEditCheck,
  memoryEditCheck,
} from '../../state/mem-edit.ts';
import type { WriteMemoryCommand } from '../../state/mem-edit.ts';
import {
  buildSetValue,
  childPath,
  childRows,
  editCheck,
  editTargetOf,
  keepInspectedFrame,
  READ_ONLY_TITLE,
  variableRows,
} from '../../state/value-edit.ts';
import type {
  EditCheck,
  EditContext,
  EditTarget,
  SetValueCommand,
} from '../../state/value-edit.ts';

type Tab = 'variables' | 'stack' | 'heap';

// Used when the screen passes no edit context: every value is read-only.
const NO_EDIT_CONTEXT: EditContext = {
  live: 'none',
  selected: 0,
  tail: 0,
  tailStatus: 'terminated',
  busy: false,
};

// The open Value_Editor: which row, the typed text, whether the request runs, and its error.
interface ValueEditing {
  readonly frame: number;
  readonly path: string;
  readonly text: string;
  readonly busy: boolean;
  readonly error: string | null;
}

function sameRow(a: ValueEditing | null, frame: number, path: string): a is ValueEditing {
  return a !== null && a.frame === frame && a.path === path;
}

// The open Byte_Text input of a Heap_Byte_Grid: the selected byte range (from the anchor
// byte to the last clicked byte), the typed text, whether the write runs, and its error.
interface HeapEditing {
  readonly blockId: number;
  readonly anchor: number;
  readonly start: number;
  readonly end: number;
  readonly text: string;
  readonly busy: boolean;
  readonly error: string | null;
}

// The Memory_Editor fields in the Heap tab.
interface MemoryDraft {
  readonly address: string;
  readonly text: string;
  readonly busy: boolean;
  readonly error: string | null;
}

const EMPTY_MEMORY: MemoryDraft = { address: '', text: '', busy: false, error: null };

function hexByte(byte: number): string {
  return byte.toString(16).padStart(2, '0');
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

// The address a pointer holds, when it is not NULL (6.6).
function pointerAddress(value: ObservedValue | undefined): string | null {
  if (value?.kind !== 'pointer' || value.address === undefined) return null;
  return value.address === '0x0' ? null : value.address;
}

// The text a Value_Editor opens with. Pointers open with their address text, not a block number.
function editText(line: VarLine): string {
  if (line.value?.kind === 'pointer') return line.value.text;
  return line.text;
}

// One line of the Variables tab: a local (depth 0), a child of an expanded struct/array,
// or the "More not observed" marker under a truncated value.
interface VarLine {
  readonly key: string;
  readonly path: string;
  readonly label: string;
  readonly text: string;
  readonly depth: number;
  readonly expandable: boolean;
  readonly more: boolean;
  readonly value?: ObservedValue;
}

function isContainer(value: ObservedValue | undefined): boolean {
  return value !== undefined && value.kind === 'aggregate';
}

function pushChildren(
  out: VarLine[],
  value: ObservedValue,
  path: string,
  depth: number,
  expanded: ReadonlySet<string>,
): void {
  const { rows, more } = childRows(value);
  for (const row of rows) {
    const child = childPath(path, row.label);
    const expandable = isContainer(row.value);
    out.push({
      key: child, path: child, label: row.label, text: row.text, depth, expandable, more: false,
      value: row.value,
    });
    if (expandable && expanded.has(child)) pushChildren(out, row.value, child, depth + 1, expanded);
  }
  if (more) {
    out.push({
      key: `${path}#more`, path, label: 'More not observed', text: '', depth, expandable: false,
      more: true,
    });
  }
}

function toggleVerb(expanded: ReadonlySet<string>, path: string): string {
  return expanded.has(path) ? 'Collapse' : 'Expand';
}

function variableLines(frame: Frame, expanded: ReadonlySet<string>): VarLine[] {
  const out: VarLine[] = [];
  for (const row of variableRows(frame)) {
    const expandable = isContainer(row.value);
    out.push({
      key: row.name, path: row.name, label: row.name, text: row.text, depth: 0, expandable,
      more: false, value: row.value,
    });
    if (expandable && row.value !== undefined && expanded.has(row.name)) {
      pushChildren(out, row.value, row.name, 1, expanded);
    }
  }
  return out;
}

export interface NotebookProps {
  snapshot: Snapshot;
  nextLine: number | null;
  frameLines?: readonly (number | null)[];
  watch: ManorWatch | null;
  watchValue: number | undefined;
  onWatch: (name: string) => void;
  onSelectFrame?: (line: number, frameIndex: number) => void;
  onSelectHeap?: (blockId: number, allocLine: number) => void;
  onClose: () => void;
  // Absent: every value is read-only (tests, screens without live LLDB).
  editContext?: EditContext;
  // Resolve to null on success, or to the error message to show under the input.
  onSetValue?: (command: SetValueCommand) => Promise<string | null>;
  onWriteMemory?: (command: WriteMemoryCommand) => Promise<string | null>;
}

function statusLabel(s: Snapshot): string {
  if (s.status === 'terminated') return `exited (${s.returnValue})`;
  return s.status;
}

export function Notebook({
  snapshot, nextLine, frameLines = [], watch, watchValue, onWatch, onSelectFrame, onSelectHeap, onClose,
  editContext, onSetValue, onWriteMemory,
}: NotebookProps) {
  const [tab, setTab] = useState<Tab>('variables');
  const [editing, setEditing] = useState<ValueEditing | null>(null);
  const editorRef = useRef<HTMLInputElement | null>(null);
  const [openBlocks, setOpenBlocks] = useState<ReadonlySet<number>>(() => new Set());
  const [heapEditing, setHeapEditing] = useState<HeapEditing | null>(null);
  const heapInputRef = useRef<HTMLInputElement | null>(null);
  const [memory, setMemory] = useState<MemoryDraft>(EMPTY_MEMORY);
  const memoryBytesRef = useRef<HTMLInputElement | null>(null);
  const [memoryFocus, setMemoryFocus] = useState(0);
  const context = editContext !== undefined && onSetValue !== undefined
    ? editContext
    : NO_EDIT_CONTEXT;
  const memContext = editContext !== undefined && onWriteMemory !== undefined
    ? editContext
    : NO_EDIT_CONTEXT;
  const memCheck = memoryEditCheck(memContext);
  // Shown while writes are allowed, and kept (read-only) while LLDB is busy (6.1, 7.5).
  const memoryShown = memCheck.editable || memCheck.reason === 'busy';
  const memoryReadOnly = !memCheck.editable && memCheck.reason !== 'busy';
  // A new step closes the Value_Editor and the heap byte input and clears the
  // Memory_Editor error (7.7).
  useEffect(() => {
    setEditing(null);
    setHeapEditing(null);
    setMemory((prev) => (prev.error === null ? prev : { ...prev, error: null }));
  }, [snapshot]);
  // The session ended or the program finished: the same clean-up (7.7).
  useEffect(() => {
    if (!memoryReadOnly) return;
    setHeapEditing(null);
    setMemory((prev) => (prev.error === null ? prev : { ...prev, error: null }));
  }, [memoryReadOnly]);
  const [selectedFrame, setSelectedFrame] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const prevFrames = useRef<readonly Frame[]>(snapshot.frames);
  // When the snapshot changes, keep the inspected frame (and its expanded rows) if the stack
  // still holds the same frames up to it; otherwise go back to the top frame.
  useEffect(() => {
    const before = prevFrames.current;
    prevFrames.current = snapshot.frames;
    if (before === snapshot.frames) return;
    const index = selectedFrame ?? before.length - 1;
    const kept = keepInspectedFrame(before, snapshot.frames, index >= 0 ? index : null);
    if (kept === null) {
      setSelectedFrame(null);
      setExpanded(new Set());
    }
  }, [snapshot]);

  const toggleExpanded = (path: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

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

  const varLines =
    tab === 'variables' && inspected !== undefined && snapshot.status !== 'terminated'
      ? variableLines(inspected, expanded)
      : [];

  const targetOf = (path: string): EditTarget | null =>
    editTargetOf(snapshot, activeFrameIndex, path);
  const checkOf = (target: EditTarget | null): EditCheck =>
    target === null ? { editable: false, reason: 'unavailable' } : editCheck(context, target);

  // The open editor's row, read again on every render.
  const editingTarget =
    editing !== null && editing.frame === activeFrameIndex && tab === 'variables'
      ? targetOf(editing.path)
      : null;
  const editingCheck = editing === null ? null : checkOf(editingTarget);
  const editingKey = editing === null ? null : `${editing.frame}:${editing.path}`;
  // Close when the row turns read-only for a reason other than LLDB being busy (7.7).
  const closeForReadOnly =
    editingCheck !== null && !editingCheck.editable && editingCheck.reason !== 'busy';
  useEffect(() => {
    if (closeForReadOnly) setEditing(null);
  }, [closeForReadOnly]);
  // Opening puts the current value in the input with the text selected (2.2).
  useEffect(() => {
    if (editingKey === null) return;
    const input = editorRef.current;
    if (input === null) return;
    input.focus();
    input.select();
  }, [editingKey]);

  const openEditor = (line: VarLine) => {
    if (!checkOf(targetOf(line.path)).editable) return;
    setEditing({
      frame: activeFrameIndex, path: line.path, text: editText(line), busy: false, error: null,
    });
  };

  const submitEditor = () => {
    if (editing === null || editing.busy || onSetValue === undefined) return;
    const target = targetOf(editing.path);
    if (target === null || !checkOf(target).editable) return;
    const built = buildSetValue(target, editing.text);
    if (!built.ok) {
      setEditing({ ...editing, error: built.message });
      return;
    }
    const { frame, path } = editing;
    setEditing({ ...editing, busy: true, error: null });
    void onSetValue(built.command).then(
      (message) => {
        setEditing((prev) => {
          if (!sameRow(prev, frame, path)) return prev;
          return message === null ? null : { ...prev, busy: false, error: message };
        });
      },
      (err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        setEditing((prev) =>
          sameRow(prev, frame, path) ? { ...prev, busy: false, error: message } : prev,
        );
      },
    );
  };

  const blockOf = (id: number): HeapBlock | undefined =>
    snapshot.heap.find((block) => block.id === id);

  // The open heap input's block turned read-only for a reason other than LLDB being busy.
  const heapEditingBlock = heapEditing === null ? undefined : blockOf(heapEditing.blockId);
  const heapEditingCheck =
    heapEditing === null || heapEditingBlock === undefined
      ? null
      : heapEditCheck(memContext, heapEditingBlock);
  const closeHeapForReadOnly =
    heapEditing !== null &&
    (heapEditingCheck === null ||
      (!heapEditingCheck.editable && heapEditingCheck.reason !== 'busy'));
  useEffect(() => {
    if (closeHeapForReadOnly) setHeapEditing(null);
  }, [closeHeapForReadOnly]);
  const heapEditingKey =
    heapEditing === null ? null : `${heapEditing.blockId}:${heapEditing.start}:${heapEditing.end}`;
  // Selecting bytes puts them in the input with the text selected.
  useEffect(() => {
    if (heapEditingKey === null) return;
    const input = heapInputRef.current;
    if (input === null) return;
    input.focus();
    input.select();
  }, [heapEditingKey]);
  // `Write memory here` moves focus to the Memory_Editor bytes field.
  useEffect(() => {
    if (memoryFocus === 0) return;
    memoryBytesRef.current?.focus();
  }, [memoryFocus]);

  const toggleBlock = (id: number) => {
    setOpenBlocks((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setHeapEditing((prev) => (prev !== null && prev.blockId === id && !prev.busy ? null : prev));
  };

  // Click selects one byte; Shift+click extends the range from the first selected byte (5.3).
  const selectByte = (block: HeapBlock, offset: number, extend: boolean) => {
    if (!heapEditCheck(memContext, block).editable) return;
    const bytes = block.bytes ?? [];
    setHeapEditing((prev) => {
      if (prev?.busy) return prev;
      const anchor = extend && prev !== null && prev.blockId === block.id ? prev.anchor : offset;
      const start = Math.min(anchor, offset);
      const end = Math.max(anchor, offset);
      const text = formatBytes(bytes.slice(start, end + 1));
      return { blockId: block.id, anchor, start, end, text, busy: false, error: null };
    });
  };

  const submitHeap = () => {
    if (heapEditing === null || heapEditing.busy || onWriteMemory === undefined) return;
    const block = blockOf(heapEditing.blockId);
    if (block === undefined || !heapEditCheck(memContext, block).editable) return;
    const built = buildHeapWrite(block, heapEditing.start, heapEditing.text);
    if (!built.ok) {
      setHeapEditing({ ...heapEditing, error: built.message });
      return;
    }
    const { blockId, start } = heapEditing;
    const same = (prev: HeapEditing | null): prev is HeapEditing =>
      prev !== null && prev.blockId === blockId && prev.start === start;
    setHeapEditing({ ...heapEditing, busy: true, error: null });
    void onWriteMemory(built.command).then(
      (message) => {
        setHeapEditing((prev) => {
          if (!same(prev)) return prev;
          return message === null ? null : { ...prev, busy: false, error: message };
        });
      },
      (err: unknown) => {
        const message = errorText(err);
        setHeapEditing((prev) => (same(prev) ? { ...prev, busy: false, error: message } : prev));
      },
    );
  };

  // Keep the input open when focus moves to another byte of the same grid.
  const blurHeap = (e: FocusEvent<HTMLInputElement>) => {
    const next = e.relatedTarget;
    const grid = e.currentTarget.closest('.heap-bytes');
    if (next instanceof Node && grid !== null && grid.contains(next)) return;
    setHeapEditing((prev) => (prev === null || prev.busy ? prev : null));
  };

  const submitMemory = () => {
    if (memory.busy || onWriteMemory === undefined || !memCheck.editable) return;
    const built = buildAddressWrite(memory.address, memory.text);
    if (!built.ok) {
      setMemory({ ...memory, error: built.message });
      return;
    }
    setMemory({ ...memory, busy: true, error: null });
    void onWriteMemory(built.command).then(
      (message) => {
        setMemory((prev) => ({
          ...prev,
          busy: false,
          error: message,
          text: message === null ? '' : prev.text,
        }));
      },
      (err: unknown) => {
        const message = errorText(err);
        setMemory((prev) => ({ ...prev, busy: false, error: message }));
      },
    );
  };

  // Fill the Memory_Editor address with a pointer's address and open the Heap tab (6.6).
  const writeMemoryHere = (address: string) => {
    setTab('heap');
    setMemory((prev) => (prev.busy ? prev : { ...prev, address, error: null }));
    setMemoryFocus((n) => n + 1);
  };

  const renderWriteHere = (line: VarLine) => {
    const address = pointerAddress(line.value);
    if (address === null || !memCheck.editable) return null;
    return (
      <button
        type="button"
        className="var-edit"
        aria-label="Write memory here"
        title={`Write memory here (${address})`}
        onClick={() => writeMemoryHere(address)}
      >
        ⤓
      </button>
    );
  };

  const renderValue = (line: VarLine) => {
    if (sameRow(editing, activeFrameIndex, line.path)) {
      const errorId = `value-error-${activeFrameIndex}-${line.path}`;
      return (
        <span className="var-value var-editing">
          <input
            ref={editorRef}
            type="text"
            className="var-editor"
            aria-label={`Value of ${line.path}`}
            aria-busy={editing.busy}
            aria-invalid={editing.error !== null}
            aria-describedby={editing.error !== null ? errorId : undefined}
            readOnly={editing.busy}
            spellCheck={false}
            value={editing.text}
            onChange={(e) => {
              const text = e.target.value;
              setEditing((prev) => (prev === null || prev.busy ? prev : { ...prev, text }));
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                submitEditor();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                setEditing(null);
              }
            }}
            onBlur={() => {
              setEditing((prev) => (prev === null || prev.busy ? prev : null));
            }}
          />
          {editing.error !== null && (
            <p role="alert" id={errorId} className="var-error">
              {editing.error}
            </p>
          )}
        </span>
      );
    }
    const check = checkOf(targetOf(line.path));
    if (!check.editable) {
      return (
        <span className="var-value">
          <span title={READ_ONLY_TITLE[check.reason]}>{line.text}</span>
          {renderWriteHere(line)}
        </span>
      );
    }
    return (
      <span className="var-value">
        <span onDoubleClick={() => openEditor(line)}>{line.text}</span>
        <button
          type="button"
          className="var-edit"
          aria-label={`Edit ${line.path}`}
          title={`Edit ${line.path}`}
          onClick={() => openEditor(line)}
        >
          ✎
        </button>
        {renderWriteHere(line)}
      </span>
    );
  };

  const renderHeapInput = (block: HeapBlock, sel: HeapEditing) => {
    const errorId = `heap-error-${block.id}`;
    return (
      <div className="heap-input">
        <input
          ref={heapInputRef}
          type="text"
          className="var-editor"
          aria-label={`Bytes at offset ${sel.start} of block #${block.id}`}
          aria-busy={sel.busy}
          aria-invalid={sel.error !== null}
          aria-describedby={sel.error !== null ? errorId : undefined}
          readOnly={sel.busy}
          spellCheck={false}
          value={sel.text}
          onChange={(e) => {
            const text = e.target.value;
            setHeapEditing((prev) => (prev === null || prev.busy ? prev : { ...prev, text }));
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              submitHeap();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              setHeapEditing(null);
            }
          }}
          onBlur={blurHeap}
        />
        {sel.error !== null && (
          <p role="alert" id={errorId} className="var-error">
            {sel.error}
          </p>
        )}
      </div>
    );
  };

  // Heap_Byte_Grid: eight bytes per row labeled with the offset (5.1, 5.2, 5.6).
  const renderBytes = (block: HeapBlock) => {
    const bytes = block.bytes;
    if (bytes === undefined) {
      return (
        <div className="heap-bytes">
          <p className="heap-note">Bytes not observed.</p>
        </div>
      );
    }
    const check = heapEditCheck(memContext, block);
    const sel = heapEditing !== null && heapEditing.blockId === block.id ? heapEditing : null;
    return (
      <div className="heap-bytes">
        <table
          className="heap-grid"
          aria-label={`Bytes of block #${block.id}`}
          title={check.editable ? undefined : HEAP_READ_ONLY_TITLE[check.reason]}
        >
          <tbody>
            {byteRows(bytes).map((row) => (
              <tr key={row.offset}>
                <th scope="row">+{row.offset}</th>
                {row.bytes.map((byte, i) => {
                  const offset = row.offset + i;
                  const selected = sel !== null && offset >= sel.start && offset <= sel.end;
                  return (
                    <td key={offset}>
                      {check.editable ? (
                        <button
                          type="button"
                          className={selected ? 'heap-byte on' : 'heap-byte'}
                          aria-pressed={selected}
                          aria-label={`Byte ${offset} of block #${block.id}`}
                          title="Click to edit, Shift+click to extend"
                          onMouseDown={(e) => {
                            // Keep focus in the open input so Shift+click extends the range.
                            if (sel !== null) e.preventDefault();
                          }}
                          onClick={(e) => selectByte(block, offset, e.shiftKey)}
                        >
                          {hexByte(byte)}
                        </button>
                      ) : (
                        <span className="heap-byte">{hexByte(byte)}</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {bytes.length < block.size && (
          <p className="heap-note">
            Showing {bytes.length} of {block.size} bytes.
          </p>
        )}
        {sel !== null && renderHeapInput(block, sel)}
      </div>
    );
  };

  // Memory_Editor: address + Byte_Text (6.1, 6.2, 6.5).
  const renderMemoryEditor = () => {
    const waiting = !memCheck.editable && !memory.busy;
    const locked = memory.busy || waiting;
    const errorId = 'memory-editor-error';
    return (
      <form
        className="memory-editor"
        aria-label="Memory editor"
        aria-busy={memory.busy}
        title={waiting ? HEAP_READ_ONLY_TITLE.busy : undefined}
        onSubmit={(e) => {
          e.preventDefault();
          submitMemory();
        }}
      >
        <label>
          <span>Address</span>
          <input
            type="text"
            className="var-editor"
            placeholder="0x16fdff0a8"
            spellCheck={false}
            readOnly={locked}
            aria-invalid={memory.error !== null}
            aria-describedby={memory.error !== null ? errorId : undefined}
            value={memory.address}
            onChange={(e) => {
              const address = e.target.value;
              setMemory((prev) => (prev.busy ? prev : { ...prev, address }));
            }}
          />
        </label>
        <label>
          <span>Bytes</span>
          <input
            ref={memoryBytesRef}
            type="text"
            className="var-editor"
            placeholder="0x07 ff"
            spellCheck={false}
            readOnly={locked}
            aria-invalid={memory.error !== null}
            aria-describedby={memory.error !== null ? errorId : undefined}
            value={memory.text}
            onChange={(e) => {
              const text = e.target.value;
              setMemory((prev) => (prev.busy ? prev : { ...prev, text }));
            }}
          />
        </label>
        <button type="submit" className="memory-write" disabled={locked}>
          Write
        </button>
        {memory.error !== null && (
          <p role="alert" id={errorId} className="var-error">
            {memory.error}
          </p>
        )}
      </form>
    );
  };
  let rows: Row[] = [];
  if (tab === 'stack') {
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

  const renderHeapRow = (row: Row) => {
    const id = row.heapId!;
    const open = openBlocks.has(id);
    const block = open ? blockOf(id) : undefined;
    const verb = open ? 'Hide' : 'Show';
    return (
      <Fragment key={row.key}>
        <div>
          <span className="var-name">
            <button
              type="button"
              className="var-toggle"
              aria-expanded={open}
              aria-label={`${verb} bytes of block #${id}`}
              title={`${verb} bytes of block #${id}`}
              onClick={() => toggleBlock(id)}
            >
              {open ? '▾' : '▸'}
            </button>
            {onSelectHeap !== undefined ? (
              <button
                type="button"
                className={`heap-row-btn ${row.isLeak ? 'leak' : ''}`}
                title={`Inspect heap block #${id} (allocated on line ${row.allocLine})`}
                onClick={() => onSelectHeap(id, row.allocLine!)}
              >
                {row.label}
              </button>
            ) : (
              <span>{row.label}</span>
            )}
          </span>
          <span>{row.detail}</span>
        </div>
        {block !== undefined && renderBytes(block)}
      </Fragment>
    );
  };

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
          {tab === 'variables' ? (
            varLines.length === 0 ? (
              <div className="empty">nothing here</div>
            ) : (
              varLines.map((line) => (
                <div
                  key={line.key}
                  className={line.depth > 0 ? 'var-child' : undefined}
                  style={line.depth > 0 ? { paddingLeft: line.depth * 12 } : undefined}
                >
                  {line.more ? (
                    <span className="var-more">More not observed</span>
                  ) : (
                    <span className="var-name">
                      {line.expandable && (
                        <button
                          type="button"
                          className="var-toggle"
                          aria-expanded={expanded.has(line.path)}
                          aria-label={`${toggleVerb(expanded, line.path)} ${line.path}`}
                          title={`${toggleVerb(expanded, line.path)} ${line.path}`}
                          onClick={() => toggleExpanded(line.path)}
                        >
                          {expanded.has(line.path) ? '▾' : '▸'}
                        </button>
                      )}
                      {line.depth === 0 ? (
                        <button
                          type="button"
                          aria-label={`Watch ${line.label}`}
                          title={`Toggle watch for ${line.label}`}
                          aria-pressed={watch?.fn === top?.fn && watch?.name === line.label}
                          onClick={() => onWatch(line.label)}
                        >
                          {line.label}
                        </button>
                      ) : (
                        <span>{line.label}</span>
                      )}
                    </span>
                  )}
                  {!line.more && renderValue(line)}
                </div>
              ))
            )
          ) : rows.length === 0 ? (
            <div className="empty">nothing here</div>
          ) : tab === 'heap' ? (
            rows.map(renderHeapRow)
          ) : (
            rows.map((row) => (
              <div key={row.key}>
                {tab === 'stack' && row.frameLine !== null && row.frameLine !== undefined ? (
                  <button
                    type="button"
                    className={`stack-frame-btn ${row.frameIndex === activeFrameIndex ? 'active' : ''}`}
                    title={`Inspect frame & jump to line ${row.frameLine}`}
                    onClick={() => {
                      if (row.frameIndex !== activeFrameIndex) setExpanded(new Set());
                      setSelectedFrame(row.frameIndex!);
                      onSelectFrame?.(row.frameLine!, row.frameIndex!);
                    }}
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
        {tab === 'heap' && memoryShown && renderMemoryEditor()}
        {watch !== null && (
          <p className="hover-note" data-testid="watch">
            {watch.fn}().{watch.name} = {watchValue ?? 'out of scope'}
          </p>
        )}
        {leaks.length > 0 && (
          <div className="hover-note">
            {leaks.length} block(s) never freed.
          </div>
        )}
      </div>
    </div>
  );
}
