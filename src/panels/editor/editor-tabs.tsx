// Open-file tabs above the editor: click to switch, × or middle click to close, drag to reorder.
// A dot marks unsaved edits; it turns into × on hover.
import { useEffect, useRef, useState } from 'react';
import { KEY } from '../../state/keys.ts';
import type { WorkspaceFile } from '../../state/types.ts';

const TAB_DRAG_TYPE = 'application/x-boobug-tab';

interface EditorTabsProps {
  files: readonly WorkspaceFile[];
  openTabs: readonly string[];
  activeId: string | null;
  onSelect(id: string): void;
  onClose(id: string): void;
  onMove(id: string, to: number): void;
  onNew(): void;
  // False when there is no writable project folder: the "+" button is disabled.
  canCreate: boolean;
}

// Where a file lives, shown when two tabs have the same name ("lab/lib", "My files").
function placeOf(file: WorkspaceFile, folderName: (origin: string) => string): string {
  if (file.origin === 'example') return 'Examples';
  const dir = file.path?.includes('/') ? `/${file.path.slice(0, file.path.lastIndexOf('/'))}` : '';
  return `${folderName(file.origin)}${dir}`;
}

export function isTabDrag(types: readonly string[]): boolean {
  return types.includes(TAB_DRAG_TYPE);
}

export function EditorTabs(props: EditorTabsProps & { folderName(origin: string): string }) {
  const { files, openTabs, activeId, onSelect, onClose, onMove, onNew, canCreate, folderName } = props;
  const strip = useRef<HTMLDivElement>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const tabs = openTabs
    .map((id) => files.find((f) => f.id === id))
    .filter((f): f is WorkspaceFile => f !== undefined);

  useEffect(() => {
    strip.current
      ?.querySelector<HTMLElement>('.etab.on')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activeId, openTabs]);

  return (
    <div
      className="etabs"
      ref={strip}
      role="tablist"
      aria-label="Open files"
      onWheel={(e) => {
        // A vertical wheel scrolls the tab strip sideways.
        if (strip.current !== null && e.deltaY !== 0) strip.current.scrollLeft += e.deltaY;
      }}
    >
      {tabs.map((file, index) => {
        const dirty = file.text !== file.savedText;
        const twin = tabs.some((t) => t !== file && t.name === file.name);
        const active = file.id === activeId;
        return (
          <div
            key={file.id}
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            className={`etab ${active ? 'on' : ''} ${dirty ? 'dirty' : ''} ${
              dropAt === index ? 'drop-before' : ''
            }`}
            title={file.path ?? file.name}
            draggable
            onClick={() => onSelect(file.id)}
            onAuxClick={(e) => {
              if (e.button === 1) onClose(file.id);
            }}
            onMouseDown={(e) => {
              if (e.button === 1) e.preventDefault(); // no autoscroll on middle click
            }}
            onKeyDown={(e) => {
              if (e.target !== e.currentTarget) return;
              const next = e.key === KEY.ArrowRight ? (index + 1) % tabs.length
                : e.key === KEY.ArrowLeft ? (index + tabs.length - 1) % tabs.length
                  : e.key === KEY.Home ? 0 : e.key === KEY.End ? tabs.length - 1 : null;
              if (next !== null) {
                e.preventDefault();
                onSelect(tabs[next].id);
                strip.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
                return;
              }
              if (e.key === KEY.Enter || e.key === KEY.Space) {
                e.preventDefault();
                onSelect(file.id);
              } else if (e.key === KEY.Delete) {
                e.preventDefault();
                onClose(file.id);
              }
            }}
            onDragStart={(e) => {
              e.dataTransfer.setData(TAB_DRAG_TYPE, file.id);
              e.dataTransfer.effectAllowed = 'move';
            }}
            onDragOver={(e) => {
              if (!isTabDrag([...e.dataTransfer.types])) return;
              e.preventDefault();
              const box = e.currentTarget.getBoundingClientRect();
              setDropAt(e.clientX < box.left + box.width / 2 ? index : index + 1);
            }}
            onDragLeave={() => setDropAt(null)}
            onDrop={(e) => {
              const id = e.dataTransfer.getData(TAB_DRAG_TYPE);
              if (id === '' || dropAt === null) return;
              e.preventDefault();
              e.stopPropagation();
              const from = openTabs.indexOf(id);
              onMove(id, from < dropAt ? dropAt - 1 : dropAt);
              setDropAt(null);
            }}
            onDragEnd={() => setDropAt(null)}
          >
            <span className={`etab-icon ${file.kind}`}>
              {file.kind === 'h'
                ? 'H'
                : file.kind === 'c'
                  ? 'C'
                  : /\.md$/i.test(file.name) || /^readme/i.test(file.name)
                    ? 'M'
                    : 'T'}
            </span>
            <span className="etab-name">{file.name}</span>
            {twin && <span className="etab-place">{placeOf(file, folderName)}</span>}
            <button
              type="button"
              className="etab-close"
              tabIndex={active ? 0 : -1}
              title={dirty ? 'Close (unsaved edits)' : 'Close'}
              aria-label={`Close ${file.name}`}
              onClick={(e) => {
                e.stopPropagation();
                onClose(file.id);
              }}
            >
              <span className="etab-dot" aria-hidden />
              <span className="etab-x" aria-hidden>
                ×
              </span>
            </button>
          </div>
        );
      })}
      <button
        type="button"
        className="etab-new"
        title="New file in project folder (Mod+Alt+N)"
        disabled={!canCreate}
        onClick={onNew}
      >
        +
      </button>
    </div>
  );
}
