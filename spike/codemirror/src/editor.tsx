import { cpp } from '@codemirror/lang-cpp';
import { type Extension, StateEffect, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { useEffect, useRef } from 'react';

const setHighlight = StateEffect.define<number | null>();
const HIGHLIGHT = Decoration.line({ class: 'cm-next-line' });

const highlightField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    let next = value.map(tr.changes);
    for (const effect of tr.effects) {
      if (!effect.is(setHighlight)) continue;
      const line = effect.value;
      next =
        line === null || line < 1 || line > tr.state.doc.lines
          ? Decoration.none
          : Decoration.set([HIGHLIGHT.range(tr.state.doc.line(line).from)]);
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

const THEME: Extension = EditorView.theme({
  '&': { height: '100%', fontSize: '13px' },
  '.cm-scroller': { fontFamily: 'ui-monospace, Menlo, monospace' },
  '.cm-next-line': { backgroundColor: 'rgba(255, 196, 0, 0.25)' },
});

export interface EditorProps {
  initialText: string;
  highlightLine: number | null;
  onChange: (text: string) => void;
}

export function Editor({ initialText, highlightLine, onChange }: EditorProps) {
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
        highlightField,
        THEME,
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
    current.dispatch({ effects: setHighlight.of(highlightLine) });
    if (highlightLine !== null && highlightLine <= current.state.doc.lines) {
      const pos = current.state.doc.line(highlightLine).from;
      current.dispatch({ effects: EditorView.scrollIntoView(pos, { y: 'nearest' }) });
    }
  }, [highlightLine]);

  return <div className="editor" ref={host} />;
}
