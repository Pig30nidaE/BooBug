// Problem marks without @codemirror/lint: a wavy underline at each problem, the reason at the
// end of its line, and a dot in a gutter column (red for errors, amber for warnings).
import { type EditorState, type Extension, RangeSet, StateEffect, StateField } from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  GutterMarker,
  gutter,
  WidgetType,
} from '@codemirror/view';
import type { Diagnostic } from '../../../state/types.ts';

export const setDiagnostics = StateEffect.define<readonly Diagnostic[]>();

type Severity = Diagnostic['severity'];

class DotMarker extends GutterMarker {
  readonly severity: Severity;
  readonly title: string;
  constructor(severity: Severity, title: string) {
    super();
    this.severity = severity;
    this.title = title;
  }
  override eq(other: DotMarker): boolean {
    return other.severity === this.severity && other.title === this.title;
  }
  override toDOM(): Node {
    const dot = document.createElement('span');
    dot.className = `cm-diag-dot ${this.severity}`;
    dot.title = this.title;
    return dot;
  }
}

class ReasonWidget extends WidgetType {
  readonly severity: Severity;
  readonly text: string;
  constructor(severity: Severity, text: string) {
    super();
    this.severity = severity;
    this.text = text;
  }
  override eq(other: ReasonWidget): boolean {
    return other.severity === this.severity && other.text === this.text;
  }
  override toDOM(): HTMLElement {
    const note = document.createElement('span');
    note.className = `cm-diag-reason ${this.severity}`;
    note.textContent = this.text;
    note.title = this.text;
    return note;
  }
  override ignoreEvent(): boolean {
    return false;
  }
}

interface Marks {
  readonly decorations: DecorationSet;
  readonly gutter: RangeSet<GutterMarker>;
}

const EMPTY: Marks = { decorations: Decoration.none, gutter: RangeSet.empty };

// Backticks in the reasons read as code in the help screen; in the editor they are noise.
function plain(message: string): string {
  return message.replace(/`/g, '');
}

function build(state: EditorState, diagnostics: readonly Diagnostic[]): Marks {
  const doc = state.doc;
  const byLine = new Map<number, Diagnostic[]>();
  for (const d of diagnostics) {
    if (d.line < 1 || d.line > doc.lines) continue;
    byLine.set(d.line, [...(byLine.get(d.line) ?? []), d]);
  }
  const ranges = [];
  const dots = [];
  for (const [lineNo, list] of [...byLine].sort((a, b) => a[0] - b[0])) {
    const line = doc.line(lineNo);
    const worst: Severity = list.some((d) => d.severity === 'error') ? 'error' : 'warning';
    for (const d of list) {
      const from = line.from + Math.min(d.from, line.length);
      const to = line.from + Math.min(Math.max(d.to, d.from + 1), line.length);
      if (to > from) {
        ranges.push(
          Decoration.mark({
            class: `cm-diag-${d.severity}`,
            attributes: { title: plain(d.message) },
          }).range(from, to),
        );
      }
    }
    // The worst problem first; more problems on the line are counted.
    const ordered = [...list].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1));
    const more = ordered.length > 1 ? `  (+${ordered.length - 1} more)` : '';
    ranges.push(
      Decoration.widget({
        widget: new ReasonWidget(worst, `${plain(ordered[0].message)}${more}`),
        side: 1,
      }).range(line.to),
    );
    dots.push(new DotMarker(worst, ordered.map((d) => plain(d.message)).join('\n')).range(line.from));
  }
  return {
    decorations: Decoration.set(ranges, true),
    gutter: RangeSet.of(dots, true),
  };
}

const field = StateField.define<Marks>({
  create: () => EMPTY,
  update(marks, tr) {
    let next: Marks = tr.docChanged
      ? { decorations: marks.decorations.map(tr.changes), gutter: marks.gutter.map(tr.changes) }
      : marks;
    for (const effect of tr.effects) {
      if (effect.is(setDiagnostics)) next = build(tr.state, effect.value);
    }
    return next;
  },
  provide: (f) => EditorView.decorations.from(f, (marks) => marks.decorations),
});

export const diagnosticsExtension: Extension = [
  field,
  gutter({
    class: 'cm-diag-gutter',
    markers: (view) => view.state.field(field).gutter,
  }),
];
