// Gray "// n = 3" at the end of lines inside the running function (4.8). Rebuilt when the
// step changes and on every edit, reading the line text as it is now.
import { type EditorState, type Extension, StateEffect, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, WidgetType } from '@codemirror/view';
import { formatLineValues, lineValues } from '../../../state/line-values.ts';

export interface ValueView {
  readonly vars: Readonly<Record<string, number>>;
  // Line range of the running function (1-based, inclusive).
  readonly from: number;
  readonly to: number;
}

export const setValueView = StateEffect.define<ValueView | null>();

class ValueWidget extends WidgetType {
  readonly text: string;
  constructor(text: string) {
    super();
    this.text = text;
  }
  override eq(other: ValueWidget): boolean {
    return other.text === this.text;
  }
  override toDOM(): HTMLElement {
    const span = document.createElement('span');
    span.className = 'cm-line-values';
    span.textContent = `// ${this.text}`;
    return span;
  }
}

interface Values {
  readonly view: ValueView | null;
  readonly decorations: DecorationSet;
}

function build(state: EditorState, view: ValueView | null): DecorationSet {
  if (view === null) return Decoration.none;
  const doc = state.doc;
  const ranges = [];
  for (let n = Math.max(1, view.from); n <= Math.min(view.to, doc.lines); n += 1) {
    const line = doc.line(n);
    const values = lineValues(line.text, view.vars);
    if (values.length === 0) continue;
    ranges.push(
      Decoration.widget({ widget: new ValueWidget(formatLineValues(values)), side: 2 }).range(line.to),
    );
  }
  return Decoration.set(ranges);
}

const field = StateField.define<Values>({
  create: () => ({ view: null, decorations: Decoration.none }),
  update(values, tr) {
    let view = values.view;
    let changed = tr.docChanged;
    for (const effect of tr.effects) {
      if (!effect.is(setValueView)) continue;
      view = effect.value;
      changed = true;
    }
    if (!changed) return values;
    // Keep the function range in place when lines above it are added or removed.
    if (view !== null && tr.docChanged && !tr.effects.some((e) => e.is(setValueView))) {
      const old = tr.startState.doc;
      const from = tr.changes.mapPos(old.line(Math.min(view.from, old.lines)).from);
      const to = tr.changes.mapPos(old.line(Math.min(view.to, old.lines)).from);
      view = { ...view, from: tr.state.doc.lineAt(from).number, to: tr.state.doc.lineAt(to).number };
    }
    return { view, decorations: build(tr.state, view) };
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.decorations),
});

export const valueWidgetsExtension: Extension = field;
