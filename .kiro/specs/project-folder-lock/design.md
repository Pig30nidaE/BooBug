# Design Document

## Overview

작업 공간을 **프로젝트 폴더 하나**로 고정한다. 요구사항은 `requirements.md`다.

바꾸는 것은 세 가지다.

1. 폴더 밖 파일(`origin: 'user'`, `'local'`)과 예제 사본(`copyOfId`)을 상태 계약에서 지운다. 예제는 읽기 전용이 된다(가정 P1).
2. 폴더를 열면 지금 프로젝트를 **바꾼다**. 더하지 않는다. `state.folders`는 항목이 0개 또는 1개인 배열로 남긴다(아래 "계약 결정").
3. 저장소에 남은 예전 기록(폴더 여러 개, 폴더 밖 파일, 그 핸들)을 시작할 때 한 번 정리한다.

새 라이브러리는 없다. 셸 터미널(`server/bridge/terminal.ts`, `plugin.ts`)은 코드를 바꾸지 않는다. `app.tsx`의 `workingFolder`(약 584–594줄)가 이미 `state.folders`에서 열린 파일의 폴더를 찾고 파일 이름과 크기만 보낸다. 폴더가 하나가 되면 셸 `cd`도 그 폴더를 따른다(요구사항 7). 확인만 한다.

### 계약 결정: `folders`는 배열로 둔다

| 안 | 바뀌는 곳 | 판단 |
|---|---|---|
| A. `folders: readonly FolderSource[]` 유지, 길이 ≤ 1을 불변식으로 | 쓰는 곳(`local-sources.ts`, `persistence.ts`, `explorer-model.ts`, `project.ts`, `platform/local-files.ts`의 루프 3곳, `app.tsx` 4곳, 테스트 픽스처)이 그대로 컴파일되고 그대로 맞다 | **고름** |
| B. `folder: FolderSource \| null`로 바꿈 | 필드 이름이 바뀌므로 C2에 따라 위의 모든 곳과 테스트 픽스처를 같은 PR에서 고쳐야 한다. 저장 형식(`folderSources`는 배열)과 모양이 달라 변환이 하나 더 생긴다 | 버림 |

A를 고른 이유:

- C2 범위가 작다. 필드를 지우거나 이름을 바꾸지 않으므로 쓰는 곳을 고칠 의무가 생기지 않는다. 고칠 곳은 "폴더를 더한다"는 동작 하나(`addFolderState`)와 복원(`mergeLoaded`)뿐이다.
- 저장 형식(`meta.folderSources` 배열)을 그대로 쓴다. 예전 저장 상태도 같은 모양으로 읽고 정리한다.
- 단점은 타입이 불변식을 막지 않는다는 것이다. 그래서 (1) 폴더를 넣는 곳을 `replaceProjectState`와 `mergeLoaded` 두 함수로 제한하고, (2) 읽는 쪽은 새 도우미 `projectFolder(state)`를 쓰며, (3) 속성 테스트(Property 1)로 확인한다.

B는 나중에 필요해지면 따로 계약 PR로 한다. 이 spec에서는 하지 않는다.

## Architecture

```mermaid
flowchart LR
  subgraph platform["src/platform/local-files.ts (DOM)"]
    PICK[openFolder<br/>showDirectoryPicker · webkitdirectory]
    DROP[openDropped<br/>폴더만 받음]
    SAME[isSameEntry 확인]
    ASK[window.confirm<br/>바꾸기 확인]
  end
  subgraph app["src/app.tsx"]
    HOOK[connectProjectSwitch<br/>leaveRun: live LLDB·flow 끝내기]
    NEWF[newProjectFile<br/>탭 +, Mod+Alt+N]
  end
  subgraph state["src/state/ (DOM 없음)"]
    SA[session-actions.ts<br/>openProject · refreshFolder · closeFolder]
    LS[files/local-sources.ts<br/>replaceProjectState · classifyDrop<br/>replaceBlockers · projectFolder]
    FO[files/file-ops.ts<br/>user·copy 코드 지움]
    PE[files/persistence.ts<br/>planRestore · purgeStale · autosave]
    IDB[files/idb-persistence.ts<br/>legacyFileIds]
  end
  PICK --> SAME
  DROP --> SAME
  SAME -- 다른 폴더 --> ASK
  ASK -- 확인 --> HOOK
  HOOK --> SA
  SAME -- 같은 폴더 --> SA
  SA --> LS
  LS --> FO
  PE --> IDB
  NEWF --> PICK2[createFileInFolder]
  PICK2 --> SA
```

경계:

- `src/state/`는 DOM, React를 import하지 않는다(A1). 끌어 놓은 항목 분류는 `'directory' | 'file'` 배열만 받는 순수 함수(`classifyDrop`)로 한다.
- `window.confirm`, `showDirectoryPicker`, `DataTransfer`는 `src/platform/local-files.ts`에서만 쓴다. 이미 `window.confirm`과 `window.prompt`를 쓰는 `explorer.tsx`의 "Close folder", "New file in folder"는 그대로 둔다.
- 라이브 LLDB 세션을 끝내는 코드는 `app.tsx`(`onStopDebug`, 약 1610줄)에 있다. 플랫폼 층은 `app.tsx`를 import하지 않고, `app.tsx`가 시작할 때 `connectProjectSwitch({ leaveRun })`로 넘긴 콜백을 부른다. `connectDisk`, `connectNative`와 같은 방식이다.
- `game/`과 `panels/`는 서로 import하지 않는다(A2). `panels/`는 `state/`의 `ExplorerGroup`만 읽는다.

## Components and Interfaces

### 1. `src/state/types.ts` (계약)

```ts
export interface WorkspaceFile {
  readonly id: string;
  readonly name: string;
  // 'example': bundled, read-only. `folder:<id>`: a file in the project folder.
  readonly origin: 'example' | `folder:${string}`;
  readonly kind: 'c' | 'h' | 'text';
  readonly text: string;
  readonly savedText: string;
  readonly readOnly: boolean;
  // copyOfId: removed (no example copies).
  readonly path?: string;
  readonly backing?: 'handle' | 'download';
}

export interface WorkspaceState {
  // ...
  // The project folder: at most one item (see projectFolder()). Opening another folder
  // replaces it.
  readonly folders: readonly FolderSource[];
}
```

`FolderSource`는 바뀌지 않는다.

### 2. `src/state/files/examples.ts`

`createExampleFiles`가 `readOnly: true`를 넣는다. `editOpenFileState`는 `readOnly`이면 이미 아무것도 하지 않으므로 사본이 생기지 않는다. 에디터는 `readOnly`로 잠기고, `app.tsx`의 탭 줄은 이미 `file.readOnly`일 때 "Read-only" 배지를 보인다(요구사항 4.7).

영향: 예제를 열었을 때 저택 핫바 넣기·지우기, 코딩 작업대(`coding-workbench.tsx`의 `disabled={... || file.readOnly}`)도 막힌다. 예제는 보고 실행만 한다. 이 동작은 가정 P1을 따른 것이고, 리뷰에서 사용자가 확정한다.

### 3. `src/state/files/file-ops.ts`

지우는 것:

| 이름 | 이유 |
|---|---|
| `nextUserId`, `USER_ID_PREFIX` | `user:<n>` id를 만들 일이 없다 |
| `newFileName`, `copyName`, `nameTaken` | `untitled-N.c`와 `(copy)` 이름은 `'user'` 파일에만 쓰였다 |
| `createUserFile` | 브라우저 전용 새 파일을 만들지 않는다(4.6) |
| `checkRename`, `renameFileState`, `resolveName` | `checkRename`은 `origin === 'user'`만 허용했다. 폴더 파일 이름 바꾸기는 만들지 않는다(가정 P3) |
| `checkDelete`, `deleteFileState` | `'user'`·`'local'`만 지울 수 있었다. 폴더 파일은 디스크에서 지우는 `deleteFileInFolder`(platform) 길만 남는다 |
| `editOpenFileState`의 예제 사본 분기 | 예제는 `readOnly`다 |
| `openFileById`의 사본 찾기(`copy` 변수) | 사본이 없다 |

`new-file-template.ts`는 `createUserFile`만 썼으므로 지운다. `createFileInFolder`의 첫 내용은 지금 플랫폼 코드에 있는 것을 그대로 쓴다.

`checkFileName`은 남기고, 새 파일 경로 검사를 순수 함수로 옮긴다.

```ts
// Path of a new file in the project, relative to the folder. Null when valid.
// A name without .c/.h gets .c (current createFileInFolder rule).
export function resolveNewFilePath(raw: string): { path: string } | { reason: string };
```

이유 문구는 지금 `createFileInFolder`의 것을 그대로 쓴다: `File name is empty.`, `Enter a valid relative .c or .h file path.` 검사는 `isSourcePath`가 `.c`·`.h`가 아닌 것을 거르고, `/`로 시작하거나 `..`을 담으면 거른다. 그 뒤 `isPathContained`도 통과해야 한다(6.4, 6.7). `platform/local-files.ts`의 `createFileInFolder`는 이 함수를 불러 결과만 쓴다.

### 4. `src/state/files/local-sources.ts`

지우는 것: `nextLocalId`, `AddLocalFile`, `addLocalFileState`.

새로 두는 것:

```ts
// The project folder, or null. state.folders has at most one item.
export function projectFolder(state: WorkspaceState): FolderSource | null;

// Dirty disk-backed files of the current project: what replacing it would lose (2.2).
export function replaceBlockers(state: WorkspaceState): readonly WorkspaceFile[];

// Makes `folder` the project. Replaces any current project: its files, tabs, parked runs
// and folder entry go; example tabs close; debug and flow end (mode 'edit').
// Then the entry file (entryFile) opens, as addFolderState does now.
export function replaceProjectState(
  state: WorkspaceState,
  ctrl: Controller,
  folder: AddFolder,
): WorkspaceState;

export type DropKind = 'directory' | 'file';
export interface DropPlan {
  // Index of the item to open as the project, or null when no folder was dropped.
  readonly open: number | null;
  // Notice to show, or null.
  readonly notice: string | null;
}
// Which dropped item becomes the project (2.6, 2.7, 4.3, 4.4). `name` is the opened folder's
// name for the multi-folder notice.
export function classifyDrop(kinds: readonly DropKind[], names: readonly string[]): DropPlan;
```

`replaceProjectState` 순서:

1. 지금 폴더가 있으면 `closeFolderState`로 그 파일, 탭, `parked`를 지운다. `closeFolderState`는 `removeFilesState` → `closeTabState`를 거쳐 `parked`를 지우고, 디버그 중이던 파일이면 `mode: 'edit'`로 돌린다.
2. 모드가 `'debug'`나 `'flow'`이면 `mode: 'edit'`, `debugFileId: null`, `flowResume: null`로 둔다(2.5). `flowResume`은 이전 폴더 파일 id를 가리키므로 지운다.
3. 예제 탭을 닫는다(5.6). 지금 `addFolderState`는 진입 파일이 있을 때만 닫는데, 새 규칙은 늘 닫는다.
4. 새 폴더 항목과 파일을 넣고 `entryFile`을 연다(1.3).

폴더 id는 `nextFolderId`를 **지우기 전** 상태로 구한다. 그래야 새 폴더가 이전 폴더 id를 다시 쓰지 않는다. 다시 쓰면 autosave의 `writtenHandles`에 같은 id가 남아 새 핸들을 저장하지 않고, 이전 파일 기록(`folder:f1/...`)과 새 파일 기록이 섞인다. 다시 불러온 뒤에는 남은 폴더 하나에서 다음 번호를 구하므로 id는 계속 커진다.

`addFolderState`는 `replaceProjectState`로 이름과 동작을 바꾼다. 쓰는 곳은 `session-actions.ts`의 `addFolder` 하나와 테스트다.

`classifyDrop` 규칙:

| 끌어 놓은 것 | `open` | `notice` |
|---|---|---|
| 폴더 1개 | 그 폴더 | null |
| 폴더 2개 이상 | 첫 폴더 | `Only one folder can be the project. Opened <name>.` |
| 파일만 | null | `Drop a folder to open it as the project. Single files cannot be opened.` |
| 폴더와 파일 | 첫 폴더 | 파일 거절 문구. 폴더도 2개 이상이면 두 문구를 한 칸 띄워 잇는다 |

### 5. `src/state/session-actions.ts` (계약)

| 바뀜 | 내용 |
|---|---|
| `createFile()` 지움 | 새 파일은 플랫폼의 `createFileInFolder`가 만든다 |
| `addLocalFile()`, `NewLocalFile` 지움 | 폴더 밖 파일 없음 |
| `renameFile()`, `deleteFile()` 지움 | 3절 표와 같은 이유 |
| `addFolder(folder, handle)` → `openProject(folder, handle)` | `replaceProjectState`를 부른다. 핸들 등록(`setHandle`)은 지금처럼 새 id로 한다 |
| `refreshFolder`, `closeFolder` | 그대로 |
| `flowResume`의 `copyOfId` 비교(약 350줄) | `file.id === resume.fileId`만 남김 |

`app-store.ts`는 `restored` 전에 막던 `createFile`, `deleteFile`, `renameFile` 감싸기를 지운다. `openProject`도 복원 전에는 막는다. 복원 중에 폴더를 바꾸면 `mergeLoaded`가 저장된 폴더를 다시 넣어 폴더가 2개가 될 수 있다. 막힌 동안에는 `RESTORING` 문구(`Restoring saved files. Try again in a moment.`)를 `setNotice`로 보인다.

### 6. `src/state/source-history.ts`

`copyOfId` 비교를 모두 지운다. `acceptedSource`는 `source.fileId === file.id`만, `hasUnappliedEdits`는 `copy` 변수 없이 `state.files.find(file => file.id === source.fileId)`만 본다. 동작은 같다. 사본이 없으면 `copy`는 늘 `undefined`였다.

### 7. `src/state/project.ts`

코드 변경은 없다. `projectFilesOf`와 `projectFileByPath`의 "폴더가 아니면 파일 하나" 분기는 이제 예제에만 걸린다. 예제를 열었을 때 방 목록이 그 파일 하나에서 나오는 동작이 그대로라는 점을 테스트(`project.test.ts`)의 픽스처를 `'user'`에서 `'example'`로 바꿔 확인한다. `state.folders.find(...)`는 길이 ≤ 1 배열에서도 맞다.

### 8. `src/state/files/explorer-model.ts` (계약)

- `ExplorerGroup.kind`: `'examples' | 'folder'`. `'user'`, `'local'`과 `LOCAL_LABEL`을 지운다.
- `ExplorerEntry.canRename`을 지운다(이름 바꾸기 없음). `canDelete`는 폴더 파일에만 쓴다.
- 폴더 묶음이 있으면 예제 묶음을 숨기는 규칙은 그대로다(1.4).

### 9. `src/state/files/persistence.ts`, `idb-persistence.ts`, `memory-persistence.ts`

`LoadedWorkspace`에 예전 기록의 id를 더한다.

```ts
export interface LoadedWorkspace {
  readonly files: readonly WorkspaceFile[];
  readonly openFileId: string | null;
  readonly openTabs?: readonly string[];
  readonly folderSources?: readonly StoredFolderSource[];
  readonly folders: readonly StoredFolder[];
  // Ids of stored records with origin 'user' or 'local' (older versions). Not loaded.
  readonly legacyFileIds?: readonly string[];
}

// Stored record of an older version: origin 'user' or 'local'. Returns its id, else null.
export function legacyFileId(value: unknown): string | null;

export interface RestorePlan {
  readonly kept: LoadedWorkspace;       // at most one folder source, project files only
  readonly dropFileIds: readonly string[];
  readonly dropHandleIds: readonly string[];
  // kept.folderSources / kept.openTabs differ from what is stored.
  readonly rewriteLayout: boolean;
}
export function planRestore(loaded: LoadedWorkspace): RestorePlan;
```

`planRestore` 규칙:

1. 남길 폴더(가정 P4): `openFileId`가 `folder:<id>/...` 파일이고 그 `<id>`가 `folderSources`에 있으면 그 폴더. 아니면 `folderSources`의 마지막 폴더. 없으면 폴더 없음.
2. `dropFileIds`: `legacyFileIds` 전부와, origin이 남길 폴더가 아닌 `folder:*` 파일.
3. `dropHandleIds`: 남길 폴더 id가 아닌 핸들 id 전부. 예전 로컬 파일 핸들(`local:<n>`)과 다른 폴더 핸들이 여기 든다.
4. `kept.openTabs`와 `kept.openFileId`에서 지운 파일 id를 뺀다.

`restoreWorkspace` 순서:

1. `loadAll()`. 실패하면 지금처럼 `LOAD_FAILED_NOTICE`를 두고 끝낸다(3.8).
2. `planRestore(loaded)`.
3. `mergeLoaded(state, ctrl, plan.kept)`. 핸들은 `kept.folders`만 레지스트리에 넣는다(3.7).
4. `purgeStale(persistence, plan)`: `deleteFile`, `deleteFolderHandle`을 부르고, `rewriteLayout`이면 `saveFolderSources`, `saveOpenTabs`, `saveOpenFileId`를 쓴다. 실패는 `console.warn`만 하고 앱은 연다. `planRestore`는 같은 입력에 같은 결과를 내므로, 지우지 못한 기록은 다음 시작에서 다시 지운다(Property 6).

autosave를 그대로 두면 안 되는 이유: autosave는 복원 직후 상태를 "이미 저장됨"으로 본다(`written = signatures(first)`). 상태에 들어오지 않은 기록은 `written`에 없으므로 autosave가 지우지 않는다. 그래서 4단계가 따로 있어야 한다.

`mergeLoaded`에서 바뀌는 것:

- `origin === 'local'` 분기와 예제 사본 분기를 지운다.
- 폴더를 하나만 받는다. `kept`를 받으므로 이미 하나지만, 지금 상태에 폴더가 있으면 저장된 폴더를 넣지 않는다(복원 전 `openProject`를 막으므로 생기지 않는 경우를 지킨다).
- 폴더가 들어오면 예제 탭을 닫고 `restoreTabs`를 부른다(5.6).

autosave에서 바뀌는 것:

- `savedByStorage`를 지운다. `'user'` 파일이 없으면 늘 `false`였다. `writePending`의 `stored` 계산과 `finish`의 `savedText` 갱신이 함께 빠지고, `finish`는 알림만 다룬다.
- `liveHandleIds(state)`는 `state.folders`의 id만 본다. 로컬 파일 핸들 줄을 지운다. 폴더를 바꾸면 이전 폴더 id가 `live`에서 빠지므로 autosave가 `deleteFolderHandle`과 `dropHandle`을 부른다. 이전 폴더 파일은 상태에서 빠졌으므로 `deleteFile`을 부르고, `folderSources`도 다시 쓴다(2.4). 새 코드는 없다.
- `parseStoredFile`의 `isOrigin`은 `folder:*`만 받는다. `disk`는 늘 참이므로 변수를 지우고 `backing`을 늘 정한다. `copyOfId` 읽기를 지운다.

`idb-persistence.ts`:

- `loadAll`이 레코드마다 `parseStoredFile`이 null이면 `legacyFileId`를 불러 `legacyFileIds`에 모은다.
- `saveFile`의 레코드에서 `copyOfId`를 뺀다.
- DB 버전(`DB_VERSION = 1`)과 object store는 그대로다. 레코드 모양이 줄기만 하므로 업그레이드가 필요 없다.

`memory-persistence.ts`: 테스트가 예전 레코드를 넣을 수 있도록 `legacy: Map<string, unknown>`을 더하고, `loadAll`이 그 키를 `legacyFileIds`로 돌려준다. `deleteFile`은 `legacy`에서도 지운다.

### 10. `src/state/shortcut-list.ts`

`{ group: 'B', action: 'New file', keys: 'Mod+Alt+N' }`을 `'New file in project folder'`로 바꾼다. `Open folder`는 그대로다(6.8).

### 11. `src/platform/local-files.ts`

지우는 것: `openFiles`, `openFileHandle`, `openPlainFiles`, `showOpenFilePicker` 타입, `fileHandleFor`의 `'local'` 분기, `ONLY_SOURCES` 문구(쓰는 곳이 없어짐).

새로 두는 것:

```ts
export interface ProjectSwitch {
  // Ends debug (live LLDB) or flow before the project changes.
  leaveRun(): void;
}
export function connectProjectSwitch(hooks: ProjectSwitch): void;
```

`openDirectoryHandle(handle)` 순서:

1. 지금 프로젝트 핸들과 `isSameEntry`이면 `reconnectFolder(id, false)`로 다시 읽고 진입 파일을 연다(2.3). 끝.
2. `replaceBlockers(state).length`가 0보다 크면 `window.confirm(replaceQuestion(...))`. 취소하면 끝(2.2).
3. 폴더를 읽는다(`scanDirectory`).
4. `hooks.leaveRun()`, 그 뒤 `actions.openProject(...)`.

확인을 읽기 전에 묻는 이유: 취소하면 큰 폴더를 읽을 필요가 없다. 모드를 읽은 뒤에 끝내는 이유: 읽는 동안 실패하면 디버그 세션을 유지한다.

업로드(`webkitdirectory`)와 핸들 없는 폴더 끌어 놓기는 `isSameEntry`가 없으므로 늘 바꾸기로 본다. 2–4단계는 같다.

`openDropped(transfer)`:

1. 지금처럼 이벤트 안에서 모든 항목의 핸들, entry를 먼저 요청한다.
2. 각 항목의 종류(`'directory' | 'file'`)와 이름을 모아 `classifyDrop`에 넘긴다.
3. `open`이 있으면 그 항목만 폴더로 연다. `notice`가 있으면 `actions.setNotice`.

`createFileInFolder`는 `resolveNewFilePath`로 경로를 검사한다. 나머지는 그대로다.

### 12. `src/app.tsx`, `src/panels/`

| 곳 | 바뀜 |
|---|---|
| `app.tsx` 빈 화면(약 307–313줄) | "+ New file", "Open file…"를 지우고 "Open folder…" 버튼과 안내 `Open a folder in Files, or drop a folder anywhere.` (5.3) |
| `app.tsx` 끌어 놓기 카드(약 206줄) | 제목 `Drop to open`은 그대로, 아래 줄을 `Drop a folder to open it as the project` (4.5) |
| `app.tsx` `Explorer` props(약 330–344줄) | `onCreate`, `onRename`, `onDelete`, `onOpenFiles` 지움 |
| `app.tsx` 탭 줄 `onNew`, 에디터 `onNewFile`(약 432, 482줄) | `newProjectFile()`로 바꿈. 프로젝트가 `readwrite`이면 지금 Explorer와 같은 `window.prompt` 문구로 이름을 받고 `createFileInFolder`를 부른다. 아니면 아무것도 안 한다 |
| `app.tsx` 에디터 `copyOfId` prop, 코딩 작업대의 `copyOfId` 비교(약 464, 972, 983줄) | 지움 |
| `app.tsx` 시작 | `connectProjectSwitch({ leaveRun })`. `leaveRun`은 `mode === 'debug'`이면 `onStopDebug()`, `'flow'`이면 `actions.stopFlow()` |
| `panels/editor/editor-tabs.tsx` | `canCreate` prop을 더해 "+"를 끄고, title을 `New file in project folder (Mod+Alt+N)` |
| `panels/editor/editor.tsx` | `copyOfId` prop과 그 분기(약 301–313줄) 지움 |
| `panels/editor/editor-keymap.ts` | 그대로. `newFile` 명령이 `newProjectFile`로 간다 |
| `panels/explorer/explorer.tsx` | 머리의 "New file", "Open file…" 아이콘, CTA의 "Open file…", `'user'`·`'local'` 묶음, 이름 바꾸기 입력, `confirmDelete`를 지운다. CTA 문구 `No project folder open`은 그대로(5.1) |

## Data Models

### 상태 불변식

| # | 불변식 |
|---|---|
| I1 | `state.folders.length <= 1` |
| I2 | 모든 `file.origin`은 `'example'`이거나 `folder:${state.folders[0].id}` |
| I3 | 폴더가 있으면 `openTabs`에 예제 id가 없다 |
| I4 | `openTabs`의 id는 모두 `files`에 있고, `openFileId`는 null이거나 `openTabs`에 있다 |
| I5 | `parked`의 키는 모두 `files`에 있다 |
| I6 | 예제 파일은 `readOnly: true`이고 `text === savedText` |

### 저장소(IndexedDB `boobug-workspace`)

| store | 키 | 이 spec 뒤 |
|---|---|---|
| `files` | 파일 id | `folder:<id>/<path>` 기록만. `copyOfId` 없음 |
| `folderHandles` | 폴더 id | 프로젝트 폴더 핸들 하나 |
| `meta.folderSources` | — | 길이 ≤ 1 배열 |
| `meta.openTabs`, `meta.openFileId` | — | 그대로 |

예전 기록(`origin: 'user' | 'local'`, `local:<n>` 핸들, 다른 폴더)은 `planRestore`가 지운다.

### 새 문구 (S9, 영어)

| 요구사항 | 문구 | 나오는 곳 |
|---|---|---|
| 2.2 | `Open "<new>" as the project? <n> file(s) in "<old>" have edits not written to disk; they will be lost.` | `window.confirm` (platform) |
| 2.7 | `Only one folder can be the project. Opened <name>.` | 상단 알림(`setNotice`) |
| 4.3, 4.4 | `Drop a folder to open it as the project. Single files cannot be opened.` | 상단 알림 |
| 4.5 | `Drop a folder to open it as the project` | 끌어 놓기 카드 둘째 줄 |
| 5.3 | `Open a folder in Files, or drop a folder anywhere.` | 빈 작업 공간 화면 |

2.2 문구는 지금 "Close folder" 확인(`Close folder "<name>"? <n> file(s) have edits not written to disk; they will be lost.`)과 같은 꼴로 맞췄다. `<old>`, `<new>`는 폴더 이름이다.

## Error Handling

| 상황 | 처리 |
|---|---|
| 폴더 선택 창을 닫음 | 지금처럼 `AbortError`를 무시한다(`guard`) |
| 바꾸기 확인을 취소 | 상태, 모드, 저장소 모두 그대로 |
| 새 폴더 읽기 실패 | `Could not open: <reason>`(지금 `guard`). 이전 프로젝트와 디버그 세션은 그대로 |
| 복원 중에 폴더 열기 | 막고 `Restoring saved files. Try again in a moment.` |
| 저장소 읽기 실패 | `LOAD_FAILED_NOTICE`, autosave 끔(지금 그대로) |
| 예전 기록 지우기 실패 | `console.warn`, 다음 시작에서 다시 시도 |
| 새 파일 경로가 틀림 | `resolveNewFilePath`의 이유를 Explorer 문제 줄에 보임 |
| 프로젝트 없이 `Mod+Alt+N` | 아무것도 안 함. 탭 줄 "+"는 꺼짐 |
| 예제 편집 시도 | 에디터가 거절, "Read-only" 배지 |

## Correctness Properties

*속성은 시스템이 올바르게 돌 때 모든 실행에서 참이어야 하는 성질이다. 사람이 읽는 요구사항과 기계가 확인하는 보장을 잇는다.*

모든 속성은 `src/state/`의 순수 함수나 `createMemoryPersistence` 위에서 돈다. DOM, IndexedDB가 필요 없다.

### Property 1: 프로젝트 폴더는 하나 이하

*For any* 동작 순서(`replaceProjectState`로 서로 다른 폴더 열기, 같은 폴더 `mergeFolderScan`, `closeFolderState`, `openFileById`, `closeTabState`, `editOpenFileState`)에 대해, 각 단계 뒤 상태는 불변식 I1–I5를 지킨다. 특히 폴더는 0개 또는 1개이고, 모든 파일의 origin은 `'example'`이거나 지금 폴더의 `folder:<id>`다.

**Validates: Requirements 1.1, 1.2, 4.6, 8.5**

### Property 2: 바꾸면 이전 프로젝트가 남지 않는다

*For any* 폴더 A가 프로젝트이고 모드가 edit/debug/flow 중 하나인 상태와 새 폴더 B(파일 목록 임의)에 대해, `replaceProjectState` 결과는 다음을 지킨다. A의 origin을 가진 파일, 탭, `parked` 키가 없다. 예제 탭이 없다. `mode === 'edit'`, `debugFileId === null`, `flowResume === null`. B의 id는 A의 id와 다르다. B에 `.c`가 있으면 `openFileId`는 `entryFile(B의 파일)`이다. `closeFolderState`도 A의 파일, 탭, `parked`를 남기지 않는다.

**Validates: Requirements 1.3, 1.6, 2.1, 2.5, 5.6**

### Property 3: 바꾸기 확인 개수

*For any* 상태에 대해, `replaceBlockers(state)`는 지금 프로젝트 폴더 파일 중 `text !== savedText`인 것과 정확히 같다. 예제 파일은 들어가지 않는다. 프로젝트가 없으면 빈 목록이다.

**Validates: Requirements 2.2**

### Property 4: 같은 폴더 다시 읽기는 편집을 지킨다

*For any* 프로젝트 상태와 새 스캔 결과에 대해, `mergeFolderScan`은 폴더 id를 바꾸지 않고, 편집 중인 파일의 `text`를 그대로 두며 `savedText`만 디스크 내용으로 바꾸고, 편집 없는 파일은 디스크 내용이 된다. 결과는 I1–I5를 지킨다.

**Validates: Requirements 2.3**

### Property 5: 저장 왕복

*For any* 프로젝트 폴더 하나(접근 `readwrite` 또는 `readonly`)와 그 파일 편집, 열린 탭에 대해, autosave로 메모리 저장소에 쓰고(`flush`) 새 초기 상태에 `restoreWorkspace`로 되살리면, 프로젝트 파일의 id, 이름, `path`, `text`가 같고, 폴더는 하나이며(`readwrite`는 `prompt`, `readonly`는 `readonly`), 남아 있던 탭 순서가 같다. 폴더를 바꾼 뒤 `flush`하면 저장소에 이전 폴더의 파일 기록, 핸들, 폴더 정보가 없다.

**Validates: Requirements 2.4, 3.1, 3.4, 3.9**

### Property 6: 예전 저장 상태 정리

*For any* 예전 형식의 `LoadedWorkspace`(폴더 0–4개, 폴더 파일, `legacyFileIds`, 로컬 파일 핸들, 아무 탭 목록)에 대해, `planRestore`는 다음을 지킨다.

- `kept.folderSources`는 0개 또는 1개이고, 가정 P4 규칙으로 고른 폴더다.
- `kept.files`는 모두 그 폴더의 파일이다. `legacyFileIds`의 id는 하나도 없다.
- `kept.files`의 id와 `dropFileIds`는 겹치지 않고, 합치면 저장된 모든 파일 id(레거시 포함)다.
- `kept.folders`(핸들)는 남긴 폴더 것뿐이고, 나머지 핸들 id는 모두 `dropHandleIds`에 있다.
- `kept.openTabs`, `kept.openFileId`는 `kept.files`의 id만 담는다.
- 멱등: `planRestore(plan.kept)`는 지울 것이 없고 `kept`가 같다.

그리고 `mergeLoaded(initial, ctrl, plan.kept)` 결과는 I1–I5를 지킨다.

**Validates: Requirements 3.5, 3.6, 3.7**

### Property 7: 예제는 바뀌지 않는다

*For any* 예제 파일과 임의 문자열에 대해, 그 예제를 열고 `editOpenFileState`를 부르면 상태가 바뀌지 않는다(같은 참조). 새 파일이 생기지 않는다.

**Validates: Requirements 4.6, 4.7**

### Property 8: 끌어 놓기 분류

*For any* `'directory' | 'file'` 배열과 이름에 대해, `classifyDrop`의 `open`은 첫 `'directory'`의 위치이고(없으면 null), `notice`는 폴더가 2개 이상이면 다중 폴더 문구를, 파일이 1개 이상이면 파일 거절 문구를 담으며, 폴더가 정확히 1개이고 파일이 없을 때만 null이다.

**Validates: Requirements 2.6, 2.7, 4.3, 4.4**

### Property 9: 새 파일 경로 검사

*For any* 문자열에 대해, `resolveNewFilePath`가 경로를 돌려주면 그 경로는 비어 있지 않고, `.c` 또는 `.h`로 끝나며, `/`로 시작하지 않고, `..`을 담지 않고, `isPathContained`가 참이다. 이 조건 중 하나라도 어기는 입력(확장자 없는 이름은 `.c`를 붙인 뒤 기준)은 이유와 함께 거절된다.

**Validates: Requirements 6.4, 6.7**

### Property 10: Explorer 묶음

*For any* 파일 목록과 폴더 0–1개에 대해, `buildExplorerGroups`는 폴더가 있으면 폴더 묶음 하나만, 없으면 예제 묶음만(예제가 있을 때) 돌려준다. `'user'`·`'local'` 묶음은 없다. 폴더 접근이 `readwrite`가 아니면 `canCreate`와 모든 항목의 `canDelete`가 거짓이다.

**Validates: Requirements 1.4, 4.8, 5.1, 5.2, 6.6**

### 속성으로 하지 않는 것

| 요구사항 | 확인 방법 |
|---|---|
| 1.5, 3.3, 4.1, 4.5, 5.3, 5.4, 6.2 화면 문구와 버튼 | 브라우저 확인, PR 캡처(G5) |
| 2.2 취소, 2.3 `isSameEntry`, 3.2 권한 유지, 6.1, 6.3, 6.5 디스크 쓰기 | Chrome에서 수동 확인. File System Access API는 Node에서 못 돈다 |
| 2.5 live LLDB 끝내기 | `pnpm dev`에서 디버그 중 폴더 바꾸기 수동 확인 |
| 3.8 읽기 실패 | 기존 예제 테스트(`persistence.test.ts`) 유지 |
| 5.5 예제 START DEBUG | 기존 `native-run.test.ts`, 수동 확인 |
| 6.8 도움말 | `shortcut-list.test.ts` 예제 단언 |
| 7.1–7.3 셸 cwd | 코드 변경 없음. `BOOBUG_SHELL=1 pnpm dev`에서 폴더를 바꿔 `pwd` 확인. 7.3은 기존 `terminal.test.ts` |
| 8.1, 8.6, 8.7 | PR 검토 |
| 8.2 | 기존 `boundaries.test.ts` |
| 8.3 | `pnpm typecheck && pnpm test && pnpm build` |

## Testing Strategy

- 속성 테스트는 fast-check 4.11.0, `node:test`. 속성마다 `numRuns: 100` 이상. 테스트 이름 앞에 `Feature: project-folder-lock, Property <n>: <제목>`을 단다.
- 생성기: 폴더 파일 경로(`src/a.c`, `lib/b.h`, `README.md`처럼 `isSourcePath`를 통과하는 것과, `../x.c`, `/x.c`처럼 거절될 것을 섞음), 폴더 id, 편집 문자열, 모드, 예전 `LoadedWorkspace`(폴더 여러 개, 레거시 id, 핸들 id `f<n>`·`local:<n>`).
- 단위 테스트(예제)는 줄인다. 남기는 것: 문구가 정확한지(2.7, 4.3), 도움말 목록(6.8), 저장 실패 알림(3.8).
- 기존 테스트 정리(Q1, Q4):

| 파일 | 할 일 |
|---|---|
| `file-ops.test.ts` | `createUserFile`, 이름 바꾸기, 예제 사본, `user:` id 테스트를 지운다. 예제 편집 거절(Property 7)과 `resolveNewFilePath`(Property 9)를 더한다 |
| `local-sources.test.ts` | `addLocalFileState` 테스트를 지운다. `addFolderState` 테스트를 `replaceProjectState`로 바꾸고 Property 1–4를 더한다 |
| `persistence.test.ts` | `'user'`·`'local'` 복원 테스트를 예전 기록 정리 테스트로 바꾼다. Property 5, 6을 더한다 |
| `explorer-model.test.ts` | `'local'` 묶음, `canRename` 단언을 지운다. Property 10을 더한다 |
| `store.test.ts`, `flow.test.ts`, `coding-targets.test.ts`, `native-run.test.ts`, `project.test.ts` | `'user'` 픽스처를 `'example'`(읽기만 하는 곳) 또는 `folder:f1`(편집하는 곳)로 바꾼다 |

- 브라우저 확인(PR 캡처): 폴더 열기 → 다른 폴더 열기(편집 있음 → 확인 창, 취소, 확인), 파일 끌어 놓기 거절, 폴더 두 개 끌어 놓기, 새로 고침 뒤 Grant access, 예제 Read-only, 디버그 중 폴더 바꾸기.

## PR 나누기 (G4)

`src/state/`를 바꾸는 PR은 모두 제목 앞에 `[계약]`을 붙이고, 설명에 바뀐 export와 영향받는 곳을 적는다(C1, C3). 지운 export의 쓰는 곳은 같은 PR에서 고친다(C2). 줄 수는 추정이며 테스트를 포함한다.

| 순서 | 브랜치 · 제목 | 담는 것 | 추정 |
|---|---|---|---|
| 1 | `refactor/drop-user-files` · `[계약] refactor(state): drop user files and example copies` | `'user'` origin, `copyOfId`, `createUserFile`·`nextUserId`·`newFileName`·`copyName`·이름 바꾸기·`checkDelete`, `new-file-template.ts`, 예제 `readOnly`, `source-history.ts`, `session-actions.ts`의 `createFile`·`renameFile`·`deleteFile`, `app-store.ts` 감싸기, `editor.tsx`의 `copyOfId`, `explorer.tsx`의 user 묶음·이름 바꾸기, `app.tsx`의 New file 진입점을 `newProjectFile`로, `editor-tabs.tsx` `canCreate`, `shortcut-list.ts`, `resolveNewFilePath` | 약 350 |
| 2 | `refactor/drop-local-files` · `[계약] refactor(state): drop files opened outside a folder` | `'local'` origin, `addLocalFile`·`nextLocalId`·`addLocalFileState`, `liveHandleIds`, `savedByStorage`, explorer local 묶음, platform `openFiles`·`openFileHandle`·`openPlainFiles`, `classifyDrop`과 `openDropped`, 빈 화면·끌어 놓기 문구 | 약 300 |
| 3 | `feat/one-project-folder` · `[계약] feat(state): replace the project when a folder opens` | `projectFolder`, `replaceBlockers`, `replaceProjectState`, `openProject`, 복원 중 막기, `connectProjectSwitch`, 바꾸기 확인, Property 1–4 | 약 300 |
| 4 | `fix/migrate-stored-workspace` · `[계약] fix(state): clean up stored files from older versions` | `legacyFileId`, `planRestore`, `purgeStale`, `mergeLoaded` 정리, idb·memory 저장소의 `legacyFileIds`, Property 5, 6 | 약 250 |
| 5 | `docs/one-project-folder` · `docs: describe the one project folder rule` | README.ko.md, README.md의 "Open file…", 파일 끌어 놓기, "My files" 설명, `workspace-tools` 요구사항에 대체 표시, `tasks.md` 상태(K2) | 약 80 |

순서 이유:

- 1, 2는 지우기만 해서 동작 변화가 작고 리뷰가 쉽다. 1이 먼저인 이유는 `'user'`가 `file-ops.ts`와 `persistence.ts`의 여러 분기에 걸쳐 있어 2의 `'local'` 정리가 그 위에서 단순해지기 때문이다.
- 1, 2가 들어간 뒤 4가 들어가기 전에는 예전 `'user'`·`'local'` 기록이 `parseStoredFile`에서 걸러져 **읽히지 않고 저장소에 남는다**. 해는 없고, 4가 지운다. 4를 1 앞에 두면 `planRestore`가 아직 있는 `'user'` 파일을 다뤄야 해서 같은 코드를 두 번 쓰게 된다.
- 3은 폴더 여러 개를 막는 핵심이다. 2 뒤에 두는 이유는 `replaceProjectState`가 예제 탭만 닫으면 되도록(로컬·사용자 파일 처리 없이) 하기 위해서다.
- 한 PR이 400줄을 넘으면 테스트를 같은 브랜치의 다음 PR로 나누지 않는다(Q1). 대신 1을 "예제 사본"과 "user 파일"로 다시 나눈다.

## 대체하는 `workspace-tools` 요구사항

이 spec이 들어가면 `workspace-tools` 요구사항 2.3–2.6(폴더 밖 파일, 예제 사본), 3.1, 3.12, 3.18(새 파일, 이름 바꾸기, 파일 열기), 4.31(`Mod+Alt+N`), 12.10은 이 spec을 따른다. PR 5에서 그 항목 옆에 "project-folder-lock이 대체"를 적는다. 요구사항 본문은 지우지 않는다.
