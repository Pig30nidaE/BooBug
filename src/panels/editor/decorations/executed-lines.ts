// Dims statement lines the run has not executed yet at the selected step (4.6, 4.7).
// The app sends new lines when the step changes; edits map them with the document.
import { type Extension, StateEffect, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView } from '@codemirror/view';

export const setNotExecuted = StateEffect.define<ReadonlySet<number> | null>();

const dim = Decoration.line({ class: 'cm-not-executed' });

const field = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    let next = value.map(tr.changes);
    for (const effect of tr.effects) {
      if (!effect.is(setNotExecuted)) continue;
      const lines = effect.value;
      if (lines === null) {
        next = Decoration.none;
        continue;
      }
      const doc = tr.state.doc;
      const ranges = [...lines]
        .filter((l) => l >= 1 && l <= doc.lines)
        .sort((a, b) => a - b)
        .map((l) => dim.range(doc.line(l).from));
      next = Decoration.set(ranges);
    }
    return next;
  },
  provide: (f) => EditorView.decorations.from(f),
});

export const executedLinesExtension: Extension = field;
