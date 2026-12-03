import type { Session } from './session.ts';
import type { WorkspaceFile, WorkspaceState } from './types.ts';

function debugSession(state: WorkspaceState): Session | null {
  if (state.mode !== 'debug' || state.debugFileId === null) return null;
  return state.debugFileId === state.openFileId ? state.session
    : state.parked.get(state.debugFileId)?.session ?? null;
}

// A project's trace may be parked under its entry while another source tab is edited.
export function acceptedSource(state: WorkspaceState, file: WorkspaceFile): string | null {
  const debug = debugSession(state);
  const recorded = debug?.sourceFiles?.find(source =>
    source.fileId === file.id || source.fileId === file.copyOfId);
  if (recorded) return recorded.text;
  const own = file.id === state.openFileId ? state.session
    : state.parked.get(file.id)?.session ?? null;
  if (own?.sourceFiles)
    return own.sourceFiles.find(source => source.fileId === file.id ||
      source.fileId === file.copyOfId)?.text ?? null;
  return own?.source ?? null;
}

export function hasUnappliedEdits(state: WorkspaceState, session: Session | null): boolean {
  if (session === null) return false;
  if (session.sourceFiles) {
    const accepted = session.sourceFiles;
    if (accepted.some(source => {
      const copy = state.files.find(file => file.id === state.debugFileId &&
        file.copyOfId === source.fileId);
      const file = copy ?? state.files.find(file => file.id === source.fileId);
      return file === undefined || file.text !== source.text ||
        (copy === undefined && (file.path ?? file.name) !== source.path);
    })) return true;
    const entry = state.files.find(file => file.id === session.entryFileId);
    return entry !== undefined && entry.origin.startsWith('folder:') && state.files.some(file =>
      file.origin === entry.origin && file.path !== undefined &&
      (file.kind === 'c' || file.kind === 'h') &&
      !accepted.some(source => source.fileId === file.id));
  }
  const owner = state.files.find(file => file.id ===
    (state.mode === 'debug' ? state.debugFileId : state.openFileId));
  return owner !== undefined && owner.text !== session.source;
}
