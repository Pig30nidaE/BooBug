import { useMemo, useState } from 'react';
import { buildExplorerGroups } from '../../state/files/explorer-model.ts';
import type { FileOpResult } from '../../state/files/file-ops.ts';
import type { FolderSource, WorkspaceFile } from '../../state/types.ts';

const DEMO = import.meta.env.MODE === 'demo';

export const READ_ONLY_FOLDER_LABEL = 'Read-only: edits are saved in this browser only';

interface ExplorerProps {
  files: readonly WorkspaceFile[];
  folders: readonly FolderSource[];
  openFileId: string | null;
  openTabs: readonly string[];
  onOpen(id: string): void;
  onClose(): void;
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
  onClose,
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
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <aside className="explorer" aria-label="Files">
      <div className="dock-head">
        <span className="pixel explorer-title">Files</span>
        <span className="ex-tools">
          <button
            type="button"
            className="btn-icon"
            title={DEMO ? 'Open sample or install BooBug' : 'Open folder… (Mod+Alt+O)'}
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
              {DEMO ? 'Open the in-memory sample to explore or install BooBug for real C projects.' : 'Open a local C project folder to explore and debug all its files together.'}
            </p>
            <div className="ex-project-cta-actions">
              <button type="button" className="btn-chip green" onClick={onOpenFolder}>
                {DEMO ? 'Open sample…' : 'Open folder…'}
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
                          DEMO ? `Close "${folder.name}"? ${dirty} unsaved file(s) will be lost.`
                            : `Close folder "${folder.name}"? ${dirty} file(s) have edits not written to disk; they will be lost.`,
                        );
                      if (ask) onCloseFolder(folder.id);
                    }}
                  >
                    ×
                  </button>
                </>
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
                  {group.kind === 'folder' &&
                    group.folder?.access === 'readwrite' &&
                    entry.file.path !== undefined &&
                    onDeleteInFolder !== undefined ? (
                    <button
                      type="button"
                      className="btn-icon"
                      title={DEMO ? 'Delete sample file' : 'Delete file on disk'}
                      onClick={() => {
                        if (!window.confirm(DEMO ? `Delete "${entry.file.path}" from the sample?` : `Delete "${entry.file.path}" from disk? This cannot be undone.`)) {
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
                  ) : null}
                </span>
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
