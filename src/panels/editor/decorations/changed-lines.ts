// Marks lines changed since the current run started (requirement 4.21).
import { type Extension, StateEffect, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView } from '@codemirror/view';

export const setChangedLines = StateEffect.define<ReadonlySet<number> | null>();

const mark = Decoration.line({ class: 'cm-changed-since-run' });

const field = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    let next = value.map(tr.changes);
    for (const effect of tr.effects) {
      if (!effect.is(setChangedLines)) continue;
      const lines = effect.value;
      if (lines === null || lines.size === 0) {
        next = Decoration.none;
        continue;
      }
      const doc = tr.state.doc;
      const ranges = [...lines]
        .filter((l) => l >= 1 && l <= doc.lines)
        .sort((a, b) => a - b)
        .map((l) => mark.range(doc.line(l).from));
      next = Decoration.set(ranges);
    }
    return next;
  },
  provide: (f) => EditorView.decorations.from(f),
});

export const changedLinesExtension: Extension = field;
