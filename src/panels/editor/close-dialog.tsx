// Asked when a tab with edits not written to disk closes: save, discard or keep it open.
import { useEffect, useRef } from 'react';
import { KEY } from '../../state/keys.ts';
import type { WorkspaceFile } from '../../state/types.ts';

interface CloseDialogProps {
  file: WorkspaceFile;
  onSave(): void;
  onDiscard(): void;
  onCancel(): void;
}

export function CloseDialog({ file, onSave, onDiscard, onCancel }: CloseDialogProps) {
  const saveButton = useRef<HTMLButtonElement>(null);
  const download = file.backing === 'download';

  useEffect(() => {
    saveButton.current?.focus();
    function onKey(e: KeyboardEvent): void {
      if (e.key === KEY.Escape) {
        e.preventDefault();
        onCancel();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div className="modal-back" onMouseDown={onCancel}>
      <div
        className="modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="close-dialog-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div id="close-dialog-title" className="modal-title">
          Save changes to {file.name}?
        </div>
        <p className="modal-text">
          {import.meta.env.MODE === 'demo'
            ? 'Saving keeps your edits in the demo workspace until you reload the page.'
            : download
              ? 'This file has no write access, so saving downloads a copy.'
              : 'Your edits have not been written to disk yet.'}{' '}
          Discarding throws the edits away.
        </p>
        <div className="modal-actions">
          <button type="button" className="btn-text" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="btn-text orange" onClick={onDiscard}>
            Discard
          </button>
          <button type="button" className="btn-text green" ref={saveButton} onClick={onSave}>
            {download ? 'Download' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}
