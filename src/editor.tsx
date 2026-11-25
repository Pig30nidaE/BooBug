import { cpp } from '@codemirror/lang-cpp';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { type Extension, StateEffect, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { basicSetup } from 'codemirror';
import { useEffect, useRef } from 'react';

export type HighlightKind = 'next' | 'error';

interface Highlight {
  line: number | null;
  kind: HighlightKind;
}

const setHighlight = StateEffect.define<Highlight>();
const setBreakpoint = StateEffect.define<number | null>();
const breakpointField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    for (const effect of tr.effects) {
      if (!effect.is(setBreakpoint)) continue;
      const line = effect.value;
      return line === null || line > tr.state.doc.lines
        ? Decoration.none
        : Decoration.set([
          Decoration.line({ class: 'cm-breakpoint' }).range(tr.state.doc.line(line).from),
        ]);
    }
    return value.map(tr.changes);
  },
  provide: (field) => EditorView.decorations.from(field),
});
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
  { tag: [tags.keyword, tags.controlKeyword], color: '#a855f7', fontWeight: '700' },
  { tag: [tags.typeName, tags.standard(tags.typeName)], color: '#c084fc' },
  { tag: tags.function(tags.variableName), color: '#00ff87', fontWeight: '700' },
  { tag: tags.definition(tags.variableName), color: '#e0e6f5' },
  { tag: tags.number, color: '#c084fc' },
  { tag: tags.string, color: '#eab308' },
  { tag: tags.comment, color: '#4b5875', fontStyle: 'italic' },
  { tag: [tags.operator, tags.punctuation, tags.bracket], color: '#94a3b8' },
  { tag: tags.variableName, color: '#e0e6f5' },
]);

const CRYPT_THEME: Extension = EditorView.theme(
  {
    '&': {
      height: '100%',
      fontSize: '12.5px',
      backgroundColor: '#070a10',
      color: '#e0e6f5',
    },
    '.cm-scroller': { fontFamily: "'JetBrains Mono', ui-monospace, Menlo, monospace" },
    '.cm-content': { caretColor: '#00ff87' },
    '.cm-cursor': { borderLeftColor: '#00ff87' },
    '.cm-gutters': { backgroundColor: '#070a10', color: '#3b455b', border: 'none' },
    '.cm-activeLineGutter': { backgroundColor: 'transparent', color: '#94a3b8' },
    '.cm-activeLine': { backgroundColor: 'rgba(19, 24, 36, 0.6)' },
    '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': {
      backgroundColor: '#242d42 !important',
    },
    '.cm-foldGutter span': { color: '#3b455b' },
    '.cm-next-line': {
      backgroundColor: 'rgba(0, 255, 135, 0.13)',
      boxShadow: 'inset 3px 0 0 #00ff87',
    },
    '.cm-error-line': {
      backgroundColor: 'rgba(249, 115, 22, 0.14)',
      boxShadow: 'inset 3px 0 0 #f97316',
    },
    '.cm-breakpoint': { borderRight: '4px solid #ffe0a0' },
  },
  { dark: true },
);

export interface EditorProps {
  initialText: string;
  highlightLine: number | null;
  highlightKind: HighlightKind;
  sourceLine?: number;
  sourceRequest?: number;
  breakpoint: number | null;
  onChange: (text: string) => void;
}

export function Editor({
  initialText, highlightLine, highlightKind, breakpoint, sourceLine, sourceRequest, onChange,
}: EditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (host.current === null) return undefined;
    const created = new EditorView({
      parent: host.current,
      doc: initialText,
      extensions: [
        basicSetup,
        cpp(),
        syntaxHighlighting(CRYPT_HIGHLIGHT),
        highlightField,
        breakpointField,
        CRYPT_THEME,
        EditorView.updateListener.of((update) => {
          if (update.docChanged) onChangeRef.current(update.state.doc.toString());
        }),
      ],
    });
    view.current = created;
    return () => {
      created.destroy();
      view.current = null;
    };
    // The editor owns its text after the first render, so initialText is read once.
  }, []);

  useEffect(() => {
    const current = view.current;
    if (current === null) return;
    current.dispatch({
      effects: [
        setHighlight.of({ line: highlightLine, kind: highlightKind }),
        setBreakpoint.of(breakpoint),
      ],
    });
    if (highlightLine !== null && highlightLine <= current.state.doc.lines) {
      const pos = current.state.doc.line(highlightLine).from;
      current.dispatch({ effects: EditorView.scrollIntoView(pos, { y: 'nearest' }) });
    }
  }, [highlightLine, highlightKind, breakpoint]);

  useEffect(() => {
    const current = view.current;
    if (!current || sourceLine === undefined || sourceLine > current.state.doc.lines) return;
    const anchor = current.state.doc.line(sourceLine).from;
    current.dispatch({ selection: { anchor }, effects: EditorView.scrollIntoView(anchor, { y: 'center' }) });
    current.focus();
  }, [sourceLine, sourceRequest]);

  return <div className="editor" ref={host} />;
}
