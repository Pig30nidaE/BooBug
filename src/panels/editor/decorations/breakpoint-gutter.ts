// Breakpoint dots left of the line numbers (4.10). The store owns the breakpoints; a click only
// reports the line. Edits move the dots at once; the store's own mapping then confirms them.
import { type Extension, RangeSet, StateEffect, StateField } from '@codemirror/state';
import { type EditorView, GutterMarker, gutter } from '@codemirror/view';

export const setBreakpoints = StateEffect.define<ReadonlySet<number>>();

class BreakpointMarker extends GutterMarker {
  override toDOM(): Node {
    const dot = document.createElement('span');
    dot.className = 'cm-bp-dot';
    return dot;
  }
}

const marker = new BreakpointMarker();

const field = StateField.define<RangeSet<GutterMarker>>({
  create: () => RangeSet.empty,
  update(value, tr) {
    let next = value.map(tr.changes);
    for (const effect of tr.effects) {
      if (!effect.is(setBreakpoints)) continue;
      const doc = tr.state.doc;
      next = RangeSet.of(
        [...effect.value]
          .filter((l) => l >= 1 && l <= doc.lines)
          .sort((a, b) => a - b)
          .map((l) => marker.range(doc.line(l).from)),
      );
    }
    return next;
  },
});

// `onToggle` is read on each click, so the caller can pass a ref-backed function.
export function breakpointGutter(onToggle: (line: number) => void): Extension {
  return [
    field,
    gutter({
      class: 'cm-bp-gutter',
      markers: (view) => view.state.field(field),
      initialSpacer: () => marker,
      domEventHandlers: {
        mousedown(view: EditorView, block) {
          onToggle(view.state.doc.lineAt(block.from).number);
          return true;
        },
      },
    }),
  ];
}
