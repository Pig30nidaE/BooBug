// Map edit messages shared by the map (webview) and the hosts (A: extension, B: Electron main).
// The temporary editor buttons and the future map actions send the same message.

/** Room id used by the map: `symbolKey(file, fn)`, i.e. `<absolute file>::<function name>`. */
export type RoomId = string;

export interface AddRoomEdit {
  kind: 'addRoom';
  /** New function is inserted right after this room. */
  after: RoomId;
  /** C identifier. When missing, the host asks for one. */
  name?: string;
}

export interface RemoveRoomEdit {
  kind: 'removeRoom';
  room: RoomId;
}

export type MapEdit = AddRoomEdit | RemoveRoomEdit;

/** webview -> host */
export interface MapEditMessage {
  type: 'mapEdit';
  /** Map revision the edit was made against. Stale edits are rejected. */
  revision: string;
  edit: MapEdit;
}

/** Edits planned by `src/map-edit.cjs` against an edit that names one file and one function. */
export interface PlannedEdit {
  ok: true;
  /** UTF-16 offsets into the document text. */
  start: number;
  end: number;
  text: string;
  /** Functions in the same file that call the removed function. */
  callers: string[];
}

export interface RejectedEdit {
  ok: false;
  reason: string;
}

export type PlanResult = PlannedEdit | RejectedEdit;

/** Core edit after the host has turned room ids into a file and function names. */
export type FileEdit =
  | { kind: 'addRoom'; after: string; name: string }
  | { kind: 'removeRoom'; fn: string };
