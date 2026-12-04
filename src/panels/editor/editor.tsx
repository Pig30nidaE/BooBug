import { cpp } from '@codemirror/lang-cpp';
import { HighlightStyle, indentUnit, syntaxHighlighting } from '@codemirror/language';
import {
  type ChangeSet,
  Compartment,
  EditorState,
  type Extension,
  StateEffect,
  StateField,
  type Text,
} from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { basicSetup } from 'codemirror';
import { useEffect, useRef } from 'react';
import type { Diagnostic, SelectionTarget } from '../../state/types.ts';
import type { LineEdit } from '../../state/breakpoints.ts';
import { variableAtColumn } from '../../state/changed-lines.ts';
import { breakpointGutter, setBreakpoints } from './decorations/breakpoint-gutter.ts';
import { changedLinesExtension, setChangedLines } from './decorations/changed-lines.ts';
import { type ManorAim, manorAimExtension, setManorAim } from './decorations/manor-aim.ts';

export type { ManorAim };
import { diagnosticsExtension, setDiagnostics } from './decorations/diagnostics-field.ts';
import { executedLinesExtension, setNotExecuted } from './decorations/executed-lines.ts';
import { setValueView, type ValueView, valueWidgetsExtension } from './decorations/value-widgets.ts';
import { type EditorCommands, editorKeymap } from './editor-keymap.ts';

export type HighlightKind = 'next' | 'error';

interface Highlight {
  line: number | null;
  kind: HighlightKind;
}

const setHighlight = StateEffect.define<Highlight>();
const MARKS: Record<HighlightKind, Decoration> = {
  next: Decoration.line({ class: 'cm-next-line' }),
  error: Decoration.line({ class: 'cm-error-line' }),
};

const highlightField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    let next = value.map(tr.changes);
    for (const effect of tr.effects) {
      if (!effect.is(setHighlight)) continue;
      const { line, kind } = effect.value;
      next =
        line === null || line < 1 || line > tr.state.doc.lines
          ? Decoration.none
          : Decoration.set([MARKS[kind].range(tr.state.doc.line(line).from)]);
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

const CRYPT_HIGHLIGHT = HighlightStyle.define([
  { tag: [tags.keyword, tags.controlKeyword], color: '#b57edc', fontWeight: '600' },
  { tag: [tags.typeName, tags.standard(tags.typeName)], color: '#b57edc' },
  { tag: tags.function(tags.variableName), color: '#00ff87', fontWeight: '600' },
  { tag: tags.definition(tags.variableName), color: '#e2e8f0' },
  { tag: tags.number, color: '#b57edc' },
  { tag: tags.string, color: '#fcd34d' },
  { tag: [tags.processingInstruction, tags.meta], color: '#b57edc', fontWeight: '600' },
  { tag: tags.comment, color: '#64748b', fontStyle: 'italic' },
  { tag: [tags.operator, tags.punctuation, tags.bracket], color: '#94a3b8' },
  { tag: tags.variableName, color: '#e2e8f0' },
]);

const CRYPT_THEME: Extension = EditorView.theme(
  {
    '&': {
      height: '100%',
      fontSize: '12px',
      backgroundColor: '#0a0e18',
      color: '#cbd5e1',
    },
    '.cm-scroller': {
      fontFamily: "'JetBrains Mono', ui-monospace, Menlo, monospace",
      lineHeight: '20px',
    },
    '.cm-content': { caretColor: '#00ff87', padding: '8px 0' },
    '.cm-cursor': { borderLeftColor: '#00ff87' },
    '.cm-gutters': { backgroundColor: '#0a0e18', color: '#475569', border: 'none' },
    '.cm-lineNumbers .cm-gutterElement': { padding: '0 10px 0 8px', fontSize: '11px' },
    '.cm-activeLineGutter': { backgroundColor: 'transparent', color: '#94a3b8' },
    '.cm-activeLine': { backgroundColor: 'rgba(23, 27, 38, 0.5)' },
    '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': {
      backgroundColor: '#283042 !important',
    },
    '.cm-foldGutter span': { color: '#475569' },
    '.cm-next-line': {
      backgroundColor: 'rgba(0, 255, 135, 0.1)',
      boxShadow: 'inset 2px 0 0 #00ff87, inset 0 0 12px rgba(0, 255, 135, 0.06)',
    },
    '.cm-error-line': {
      backgroundColor: 'rgba(248, 113, 113, 0.1)',
      boxShadow: 'inset 2px 0 0 #f87171',
    },
    '.cm-panels': {
      backgroundColor: '#111623',
      color: '#cbd5e1',
      borderColor: '#242b3d',
    },
    '.cm-panels.cm-panels-bottom': { borderTop: '1px solid #242b3d' },
    '.cm-panels.cm-panels-top': { borderBottom: '1px solid #242b3d' },
    '.cm-search': {
      display: 'flex',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: '4px 6px',
      padding: '6px 8px',
      fontSize: '12px',
    },
    '.cm-textfield': {
      backgroundColor: '#0a0e18',
      color: '#e2e8f0',
      border: '1px solid #334155',
      borderRadius: '4px',
      padding: '2px 6px',
      outline: 'none',
    },
    '.cm-textfield:focus': { borderColor: '#00ff87' },
    '.cm-button': {
      backgroundImage: 'none',
      backgroundColor: '#1e2536',
      color: '#e2e8f0',
      border: '1px solid #334155',
      borderRadius: '4px',
      padding: '2px 8px',
      cursor: 'pointer',
    },
    '.cm-button:hover': { backgroundColor: '#283042', borderColor: '#475569' },
    '.cm-search label': { color: '#94a3b8', fontSize: '11px' },
    '.cm-panel.cm-search [name=close]': { color: '#94a3b8', cursor: 'pointer' },
  },
  { dark: true },
);

function lineEdits(changes: ChangeSet, doc: Text): LineEdit[] {
  const edits: LineEdit[] = [];
  changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
    const from = doc.lineAt(fromA);
    const to = doc.lineAt(toA);
    edits.push({
      fromLine: from.number,
      toLine: to.number,
      fromAtLineStart: fromA === from.from,
      toAtLineStart: toA === to.from,
      addedLines: inserted.lines - 1,
    });
  });
  return edits;
}

// Read-only files (headers) refuse every edit: readOnly blocks transactions, editable turns off
// the contenteditable caret. Reconfigured on every file switch.
const lock = new Compartment();
function lockFor(readOnly: boolean): Extension {
  return [EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)];
}

export interface EditorStatus {
  readonly line: number;
  readonly col: number;
  readonly selected: number;
  readonly lines: number;
}

export interface EditorProps {
  fileId: string;
  readOnly: boolean;
  // Set when this file is a user copy of an example: the editor keeps the example's view state.
  text: string;
  highlightLine: number | null;
  highlightKind: HighlightKind;
  // Problems of the current text (requirements 4.3, 4.4, 4.19).
  diagnostics: readonly Diagnostic[];
  // Run view: statement lines not executed yet (null: no run), breakpoints, line-end values.
  notExecuted: ReadonlySet<number> | null;
  changedLines?: ReadonlySet<number> | null;
  breakpoints: ReadonlySet<number>;
  values: ValueView | null;
  // A request to put the cursor on a line and focus the editor (stack frame or manor click).
  // A new request number moves there again even when the line is the same.
  jumpTo?: { line: number; request: number } | null;
  // Passive scroll/cursor sync when walking in the 3D manor: moves without stealing focus.
  followLine?: { line: number; request: number } | null;
  // The line the manor explorer aims at while editing, and what X would delete.
  manorAim?: ManorAim | null;
  onCursor?: (line: number, selection: SelectionTarget | null) => void;
  onStatus?: (status: EditorStatus) => void;
  onToggleBreakpoint: (line: number) => void;
  // Line-level summary of each edit, so the store can move breakpoints (A1: no CM types).
  onLineEdits: (edits: LineEdit[]) => void;
  onChange: (text: string) => void;
  onSave: () => void;
  onNewFile: () => void;
  onCloseFile: () => void;
  onOpenFolder: () => void;
}

export function Editor(props: EditorProps) {
  const { fileId, readOnly, text, highlightLine, highlightKind, diagnostics } = props;
  const { notExecuted, changedLines = null, breakpoints, values, onChange } = props;
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const lastJump = useRef<number | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  // Latest callbacks, read by the keymap built once.
  const propsRef = useRef(props);
  propsRef.current = props;
  // Scroll position per file, restored when its tab is shown again.
  const scrolls = useRef(new Map<string, number>());
  // One EditorState per file keeps the undo history of each file. Built once per editor.
  const states = useRef(new Map<string, EditorState>());
  const extensions = useRef<Extension[] | null>(null);
  const shownId = useRef(fileId);

  useEffect(() => {
    if (host.current === null) return undefined;
    const commands: EditorCommands = {
      save: () => propsRef.current.onSave(),
      newFile: () => propsRef.current.onNewFile(),
      closeFile: () => propsRef.current.onCloseFile(),
      openFolder: () => propsRef.current.onOpenFolder(),
      toggleBreakpoint: (line) => propsRef.current.onToggleBreakpoint(line),
    };
    extensions.current = [
      editorKeymap(commands),
      // Before basicSetup, so the dots sit left of the line numbers.
      breakpointGutter((line) => propsRef.current.onToggleBreakpoint(line)),
      basicSetup,
      indentUnit.of('  '),
      EditorState.tabSize.of(2),
      cpp(),
      syntaxHighlighting(CRYPT_HIGHLIGHT),
      highlightField,
      diagnosticsExtension,
      executedLinesExtension,
      changedLinesExtension,
      manorAimExtension,
      valueWidgetsExtension,
      CRYPT_THEME,
      lock.of(lockFor(false)),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          propsRef.current.onLineEdits(lineEdits(update.changes, update.startState.doc));
          onChangeRef.current(update.state.doc.toString());
        }
        if (update.selectionSet || update.docChanged) {
          const sel = update.state.selection.main;
          const head = sel.head;
          const line = update.state.doc.lineAt(head);
          propsRef.current.onStatus?.({
            line: line.number,
            col: head - line.from + 1,
            selected: Math.abs(sel.to - sel.from),
            lines: update.state.doc.lines,
          });
          const v = propsRef.current.values;
          const varName =
            v !== null && line.number >= v.from && line.number <= v.to
              ? variableAtColumn(line.text, head - line.from, v.vars)
              : null;
          propsRef.current.onCursor?.(
            line.number,
            varName === null ? null : { kind: 'variable', name: varName },
          );
        }
      }),
    ];
    const created = new EditorView({
      parent: host.current,
      state: EditorState.create({ doc: text, extensions: extensions.current }),
    });
    created.dispatch({ effects: lock.reconfigure(lockFor(propsRef.current.readOnly)) });
    view.current = created;
    return () => {
      created.destroy();
      view.current = null;
      // A recreated view has not consumed the navigation request (including StrictMode remounts).
      lastJump.current = null;
    };
    // The editor owns its text after the first render, so text is read once here.
  }, []);

  // Swap the state when another file opens. Declared before the highlight effect so the
  // highlight is applied to the new state.
  useEffect(() => {
    const current = view.current;
    const loaded = extensions.current;
    if (current === null || loaded === null || shownId.current === fileId) return;
    const previousId = shownId.current;
    shownId.current = fileId;
    const stored = states.current.get(fileId);
    states.current.set(previousId, current.state);
    scrolls.current.set(previousId, current.scrollDOM.scrollTop);
    const reusable = stored !== undefined && stored.doc.toString() === text;
    current.setState(
      reusable ? stored : EditorState.create({ doc: text, extensions: loaded }),
    );
    const top = scrolls.current.get(fileId) ?? 0;
    requestAnimationFrame(() => {
      if (shownId.current === fileId) current.scrollDOM.scrollTop = top;
    });
  }, [fileId, text]);

  // The store changed the text from outside the editor (revert, a folder re-read): show it.
  // Typing never lands here, because the store text then already equals the document.
  useEffect(() => {
    const current = view.current;
    if (current === null || shownId.current !== fileId) return;
    const doc = current.state.doc;
    const old = doc.toString();
    if (old === text) return;
    // Replace only the changed middle, so the caret stays where it was instead of jumping to
    // line 1 (which would also walk the manor explorer to the file's first room).
    let from = 0;
    const max = Math.min(old.length, text.length);
    while (from < max && old.charCodeAt(from) === text.charCodeAt(from)) from += 1;
    let tail = 0;
    while (tail < max - from &&
      old.charCodeAt(old.length - 1 - tail) === text.charCodeAt(text.length - 1 - tail)) tail += 1;
    current.dispatch({
      changes: { from, to: old.length - tail, insert: text.slice(from, text.length - tail) },
    });
  }, [fileId, text]);

  useEffect(() => {
    view.current?.dispatch({ effects: lock.reconfigure(lockFor(readOnly)) });
  }, [fileId, readOnly]);

  // Declared after the text sync above, so the marks are built on the current document.
  useEffect(() => {
    view.current?.dispatch({ effects: setDiagnostics.of(diagnostics) });
  }, [fileId, diagnostics]);

  useEffect(() => {
    view.current?.dispatch({ effects: setNotExecuted.of(notExecuted) });
  }, [fileId, notExecuted]);

  useEffect(() => {
    view.current?.dispatch({ effects: setChangedLines.of(changedLines) });
  }, [fileId, changedLines]);

  useEffect(() => {
    view.current?.dispatch({ effects: setBreakpoints.of(breakpoints) });
  }, [fileId, breakpoints]);
  const manorAim = props.manorAim ?? null;
  useEffect(() => {
    const current = view.current;
    if (current === null) return;
    current.dispatch({ effects: setManorAim.of(manorAim) });
    if (manorAim !== null && manorAim.line <= current.state.doc.lines) {
      const pos = current.state.doc.line(manorAim.line).from;
      current.dispatch({ effects: EditorView.scrollIntoView(pos, { y: 'nearest' }) });
    }
  }, [fileId, manorAim]);

  useEffect(() => {
    view.current?.dispatch({ effects: setValueView.of(values) });
  }, [fileId, values]);

  useEffect(() => {
    const current = view.current;
    if (current === null) return;
    current.dispatch({ effects: setHighlight.of({ line: highlightLine, kind: highlightKind }) });
    if (highlightLine !== null && highlightLine <= current.state.doc.lines) {
      const pos = current.state.doc.line(highlightLine).from;
      current.dispatch({ effects: EditorView.scrollIntoView(pos, { y: 'nearest' }) });
    }
  }, [fileId, highlightLine, highlightKind]);

  const jumpTo = props.jumpTo ?? null;
  useEffect(() => {
    const current = view.current;
    if (
      current === null ||
      jumpTo === null ||
      jumpTo.request === lastJump.current ||
      jumpTo.line < 1 ||
      jumpTo.line > current.state.doc.lines
    ) {
      return;
    }
    lastJump.current = jumpTo.request;
    const anchor = current.state.doc.line(jumpTo.line).from;
    current.dispatch({ selection: { anchor }, effects: EditorView.scrollIntoView(anchor, { y: 'center' }) });
    current.focus();
  }, [fileId, jumpTo]);

  const followLine = props.followLine ?? null;
  const lastFollow = useRef<number | null>(null);
  useEffect(() => {
    const current = view.current;
    if (
      current === null ||
      followLine === null ||
      followLine.request === lastFollow.current ||
      followLine.line < 1 ||
      followLine.line > current.state.doc.lines
    ) {
      return;
    }
    lastFollow.current = followLine.request;
    const anchor = current.state.doc.line(followLine.line).from;
    current.dispatch({ selection: { anchor }, effects: EditorView.scrollIntoView(anchor, { y: 'center' }) });
  }, [fileId, followLine]);

  return <div className="editor" ref={host} />;
}
