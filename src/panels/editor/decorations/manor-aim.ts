// Marks the line the manor explorer aims at while editing: the lines X deletes, and the line
// new code from the hotbar goes below.
import { type Extension, StateEffect, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView } from '@codemirror/view';

export interface ManorAim {
  // The aimed (selected) line.
  readonly line: number;
  // Lines X deletes (1-based, inclusive), or null when nothing can be deleted here.
  readonly deleteFrom: number | null;
  readonly deleteTo: number | null;
  // Lines Shift+X removes (an if / while's own lines), or null when it is not a block.
  readonly unwrapLines: readonly number[] | null;
  // New code goes below this line.
  readonly insertAfter: number;
}

export const setManorAim = StateEffect.define<ManorAim | null>();

const remove = Decoration.line({ class: 'cm-manor-delete' });
const aimed = Decoration.line({ class: 'cm-manor-aim' });
const below = Decoration.line({ class: 'cm-manor-insert-after' });
const own = Decoration.line({ class: 'cm-manor-unwrap' });

const field = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    let next = value.map(tr.changes);
    for (const effect of tr.effects) {
      if (!effect.is(setManorAim)) continue;
      const aim = effect.value;
      const doc = tr.state.doc;
      if (aim === null) {
        next = Decoration.none;
        continue;
      }
      const marks: { line: number; deco: Decoration }[] = [];
      if (aim.deleteFrom !== null && aim.deleteTo !== null) {
        for (let l = aim.deleteFrom; l <= aim.deleteTo; l += 1) marks.push({ line: l, deco: remove });
      }
      for (const l of aim.unwrapLines ?? []) marks.push({ line: l, deco: own });
      marks.push({ line: aim.line, deco: aimed });
      if (aim.insertAfter >= 1) marks.push({ line: aim.insertAfter, deco: below });
      next = Decoration.set(
        marks
          .filter((m) => m.line >= 1 && m.line <= doc.lines)
          .map((m) => m.deco.range(doc.line(m.line).from)),
        true,
      );
    }
    return next;
  },
  provide: (f) => EditorView.decorations.from(f),
});

export const manorAimExtension: Extension = field;
