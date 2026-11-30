import { useMemo, useState } from 'react';
import { buildExplorerGroups, type ExplorerEntry } from '../../state/files/explorer-model.ts';
import type { FileOpResult } from '../../state/files/file-ops.ts';
import { KEY } from '../../state/keys.ts';
import type { FolderSource, WorkspaceFile } from '../../state/types.ts';

export const READ_ONLY_FOLDER_LABEL = 'Read-only: edits are saved in this browser only';

interface ExplorerProps {
  files: readonly WorkspaceFile[];
  folders: readonly FolderSource[];
  openFileId: string | null;
  openTabs: readonly string[];
  onOpen(id: string): void;
  onCreate(): void;
  onRename(id: string, name: string): FileOpResult;
  onDelete(id: string): FileOpResult;
  onClose(): void;
  onOpenFiles(): void;
  onOpenFolder(): void;
  onCreateInFolder?(folderId: string, name: string): Promise<FileOpResult>;
  onDeleteInFolder?(folderId: string, relPath: string): Promise<FileOpResult>;
  onCloseFolder(id: string): void;
  onGrantAccess(id: string): void;
  onDownload(file: WorkspaceFile): void;
}

export function Explorer({
  files,
  folders,
  openFileId,
  openTabs,
  onOpen,
  onCreate,
  onRename,
  onDelete,
  onClose,
  onOpenFiles,
  onOpenFolder,
  onCreateInFolder,
  onDeleteInFolder,
  onCloseFolder,
  onGrantAccess,
  onDownload,
}: ExplorerProps) {
  const groups = useMemo(
    () => buildExplorerGroups(files, openFileId, folders, openTabs),
    [files, openFileId, folders, openTabs],
  );
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  function startRename(entry: ExplorerEntry): void {
    setRenamingId(entry.file.id);
    setDraft(entry.file.name);
    setProblem(null);
  }

  function stopRename(): void {
    setRenamingId(null);
    setProblem(null);
  }

  function commitRename(id: string): void {
    const result = onRename(id, draft);
    if (result.ok) stopRename();
    else setProblem(result.reason);
  }

  function confirmDelete(entry: ExplorerEntry): void {
    const local = entry.file.origin === 'local';
    const dirty = entry.file.text !== entry.file.savedText;
    const question = local
      ? dirty
        ? `Remove "${entry.file.name}" from the workspace? Its unsaved edits will be lost. The file on disk is not changed.`
        : null
      : `Delete "${entry.file.name}"? This cannot be undone.`;
    if (question !== null && !window.confirm(question)) return;
    const result = onDelete(entry.file.id);
    if (!result.ok) setProblem(result.reason);
  }

  return (
    <aside className="explorer" aria-label="Files">
      <div className="dock-head">
        <span className="pixel explorer-title">Files</span>
        <span className="ex-tools">
          <button type="button" className="btn-icon" title="New file" onClick={onCreate}>
            +
          </button>
          <button type="button" className="btn-icon" title="Open file…" onClick={onOpenFiles}>
            ⇪
          </button>
          <button
            type="button"
            className="btn-icon"
            title="Open folder… (Mod+Alt+O)"
            onClick={onOpenFolder}
          >
            ▣
          </button>
          <button type="button" className="btn-icon" title="Close files" onClick={onClose}>
            ×
          </button>
        </span>
      </div>
      <div className="explorer-body">
        {folders.length === 0 && (
          <div className="ex-project-cta" data-testid="open-project-cta">
            <div className="ex-project-cta-title">No project folder open</div>
            <p className="ex-project-cta-text">
              Open a local C project folder to explore and debug all its files together.
            </p>
            <div className="ex-project-cta-actions">
              <button type="button" className="btn-chip green" onClick={onOpenFolder}>
                Open folder…
              </button>
              <button type="button" className="btn-chip" onClick={onOpenFiles}>
                Open file…
              </button>
            </div>
          </div>
        )}
        {groups.map((group) => (
          <section key={group.id} className="ex-group">
            <div className="ex-group-head">
              <span title={group.label}>{group.label}</span>
              {group.folder?.access === 'prompt' && (
                <button
                  type="button"
                  className="btn-text ex-grant"
                  title="Allow BooBug to read and write this folder again"
                  onClick={() => onGrantAccess(group.folder?.id ?? '')}
                >
                  Grant access
                </button>
              )}
              {group.kind === 'folder' && (
                <>
                  {group.folder?.access === 'readwrite' && onCreateInFolder !== undefined && (
                    <button
                      type="button"
                      className="btn-icon"
                      title="New file in folder"
                      onClick={() => {
                        const name = window.prompt(`New file in "${group.folder!.name}" (e.g. helper.c or defs.h):`);
                        if (name === null) return;
                        void onCreateInFolder(group.folder!.id, name).then((r) => {
                          if (!r.ok) setProblem(r.reason);
                          else setProblem(null);
                        });
                      }}
                    >
                      +
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-icon"
                    title="Close folder"
                    onClick={() => {
                      const folder = group.folder;
                      if (folder === null) return;
                      const dirty = group.entries.filter((e) => e.dirty).length;
                      const ask =
                        dirty === 0 ||
                        window.confirm(
                          `Close folder "${folder.name}"? ${dirty} file(s) have edits not written to disk; they will be lost.`,
                        );
                      if (ask) onCloseFolder(folder.id);
                    }}
                  >
                    ×
                  </button>
                </>
              )}
              {group.kind === 'user' && (
                <button
                  type="button"
                  className="btn-icon"
                  title="New file"
                  disabled={!group.canCreate}
                  onClick={onCreate}
                >
                  +
                </button>
              )}
            </div>
            {group.folder?.access === 'readonly' && (
              <div className="ex-note ro">{READ_ONLY_FOLDER_LABEL}</div>
            )}
            {group.folder?.notice != null && <div className="ex-note">{group.folder.notice}</div>}
            {group.entries.length === 0 && <div className="ex-empty">No files</div>}
            {group.entries.map((entry) => (
              <div
                key={entry.file.id}
                className={`ex-row ${entry.open ? 'on' : ''} ${entry.inTab ? 'tabbed' : ''}`}
              >
                {renamingId === entry.file.id ? (
                  <input
                    className="ex-input"
                    value={draft}
                    // biome-ignore lint/a11y/noAutofocus: the input appears on a rename click
                    autoFocus
                    aria-label={`Rename ${entry.file.name}`}
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={stopRename}
                    onKeyDown={(e) => {
                      if (e.key === KEY.Enter) commitRename(entry.file.id);
                      else if (e.key === KEY.Escape) stopRename();
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    className="ex-name"
                    title={entry.file.path ?? entry.file.name}
                    onClick={() => onOpen(entry.file.id)}
                  >
                    <span className="ex-icon">
                      {entry.file.kind === 'h'
                        ? 'H'
                        : entry.file.kind === 'c'
                          ? 'C'
                          : /\.md$/i.test(entry.file.name) || /^readme/i.test(entry.file.name)
                            ? 'M'
                            : 'T'}
                    </span>
                    <span className="ex-label">
                      {entry.dir !== '' && <span className="ex-dir">{entry.dir}</span>}
                      {entry.file.name}
                    </span>
                    {entry.dirty && (
                      <span className="ex-dot" role="img" aria-label="Unsaved changes" />
                    )}
                  </button>
                )}
                {renamingId !== entry.file.id && (
                  <span className="ex-actions">
                    {entry.file.backing === 'download' && (
                      <button
                        type="button"
                        className="btn-icon"
                        title="Download"
                        onClick={() => onDownload(entry.file)}
                      >
                        ⤓
                      </button>
                    )}
                    {group.kind === 'local' ? (
                      <button
                        type="button"
                        className="btn-icon"
                        title="Remove from workspace"
                        onClick={() => confirmDelete(entry)}
                      >
                        ×
                      </button>
                    ) : group.kind === 'folder' &&
                      group.folder?.access === 'readwrite' &&
                      entry.file.path !== undefined &&
                      onDeleteInFolder !== undefined ? (
                      <button
                        type="button"
                        className="btn-icon"
                        title="Delete file on disk"
                        onClick={() => {
                          if (!window.confirm(`Delete "${entry.file.path}" from disk? This cannot be undone.`)) {
                            return;
                          }
                          void onDeleteInFolder(group.folder!.id, entry.file.path!).then((r) => {
                            if (!r.ok) setProblem(r.reason);
                            else setProblem(null);
                          });
                        }}
                      >
                        🗑
                      </button>
                    ) : (
                      group.kind !== 'folder' &&
                      group.kind !== 'examples' && (
                        <>
                          <button
                            type="button"
                            className="btn-icon"
                            title="Rename"
                            disabled={!entry.canRename}
                            onClick={() => startRename(entry)}
                          >
                            ✎
                          </button>
                          <button
                            type="button"
                            className="btn-icon"
                            title="Delete"
                            disabled={!entry.canDelete}
                            onClick={() => confirmDelete(entry)}
                          >
                            🗑
                          </button>
                        </>
                      )
                    )}
                  </span>
                )}
              </div>
            ))}
          </section>
        ))}
        {problem !== null && (
          <div className="toast error" role="alert" data-testid="explorer-error">
            {problem}
          </div>
        )}
      </div>
    </aside>
  );
}
